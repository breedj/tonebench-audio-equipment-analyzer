using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// <see cref="SpectrumPipelineOptions.MainsLinesHz"/> end to end: the pipeline measures every mains
/// line on both channels, sends them on their own frame and keeps them on the retained snapshot for
/// a save. Against the simulator's supply-ripple bench the ratio of the two channels at each ripple
/// line is the bench's own PSRR, which <see cref="SimulatedSupplyRipple.CouplingGain"/> gives exactly.
/// </summary>
public class MainsLinesTests
{
    private const double SampleRateHz = 48_000.0;
    private const int FftSize = 65_536;

    [Fact]
    public void TheFrame_RoundTrips()
    {
        var result = new MainsLineResult(50.0, 0.73, true, 50.0 / 32,
            [new MainsLine(1, 50.0, 68, 1e-5, 1e-7), new MainsLine(2, 100.0, 137, 0.01, 1e-7)]);

        var decoded = StreamFrame.DecodeMainsLines(StreamFrame.EncodeMainsLines(StreamChannel.Right, 9, result, held: true));

        Assert.Equal(50.0f, decoded.MainsHz);
        Assert.Equal(0.73f, decoded.BinSizeHz);
        Assert.True(decoded.Resolved);
        Assert.True(decoded.Held);
        Assert.Equal(2, decoded.Lines.Length);
        Assert.Equal(2, decoded.Lines[1].Order);
        Assert.Equal(100.0f, decoded.Lines[1].FreqHz);
        Assert.Equal(-40.0f, decoded.Lines[1].Dbv, 3);
        Assert.Equal(-140.0f, decoded.Lines[1].FloorDbv, 3);

        var unresolved = StreamFrame.DecodeMainsLines(StreamFrame.EncodeMainsLines(
            StreamChannel.Left, 1, new MainsLineResult(60.0, 11.7, false, 60.0 / 32, []), held: false));
        Assert.False(unresolved.Resolved);
        Assert.Empty(unresolved.Lines);
        Assert.Equal(1.875f, unresolved.RequiredBinHz);
    }

    [Fact]
    public async Task AgainstTheSupplyRippleBench_EachRippleLinesRatioIsTheBenchsPsrr()
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with { Dut = SimulatedDutModel.SupplyRipple, HumEnabled = false };
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions
            {
                FftSize = FftSize, TargetFrameRateHz = 40, DisplayColumns = 200,
                Averaging = AveragingMode.Off, ProcessLeft = true, ProcessRight = true,
                MainsLinesHz = 50.0,
            },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        var acquisition = new AcquisitionConfig(SampleRateHz, ChannelCount: 2, BlockFrameCount: 4096);

        var (_, reader) = hub.Subscribe();
        try
        {
            // The generator off, as a hum measurement is taken.
            await session.ConfigureGeneratorAsync(
                new GeneratorConfig(ChannelGeneratorConfig.Off, ChannelGeneratorConfig.Off), CancellationToken.None, acquisition);
            await session.StartAcquisitionAsync(acquisition, CancellationToken.None);

            // Past the first two ticks, which may hold the decoupling filter starting from rest.
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
            var bySeq = new Dictionary<uint, Dictionary<StreamChannel, DecodedMainsLines>>();
            Dictionary<StreamChannel, DecodedMainsLines>? settled = null;
            int complete = 0;
            while (settled is null)
            {
                byte[] frame = await reader.ReadAsync(timeout.Token);
                var header = StreamFrame.DecodeHeader(frame);
                if (header.MsgType != StreamMsgType.MainsLines)
                    continue;
                if (!bySeq.TryGetValue(header.Seq, out var tick))
                    bySeq[header.Seq] = tick = [];
                tick[header.Channel] = StreamFrame.DecodeMainsLines(frame);
                if (tick.Count == 2 && ++complete >= 3)
                    settled = tick;
            }

            var output = settled[StreamChannel.Left];
            var rail = settled[StreamChannel.Right];
            Assert.True(output.Resolved);
            Assert.Equal(MainsLineAnalyzer.LineCount, output.Lines.Length);
            Assert.Equal(50.0f, output.MainsHz);

            double probeDb = 20.0 * Math.Log10(SimulatedSupplyRipple.ProbeRatio);
            for (int i = 0; i < output.Lines.Length; i++)
            {
                var outLine = output.Lines[i];
                var railLine = rail.Lines[i];
                if (outLine.Order % 2 == 1)
                {
                    // A full-wave ripple has no odd line: both channels read under their floor.
                    Assert.True(railLine.Dbv < railLine.FloorDbv, $"rail {outLine.FreqHz} Hz read {railLine.Dbv:0.#} over {railLine.FloorDbv:0.#}");
                    continue;
                }

                int k = outLine.Order / 2;
                Assert.InRange(railLine.Dbv + probeDb - SimulatedSupplyRipple.RailLineDbv(k), -0.05, 0.05);

                double psrrDb = railLine.Dbv + probeDb - outLine.Dbv;
                double expectedDb = -20.0 * Math.Log10(SimulatedSupplyRipple.CouplingGain(outLine.FreqHz, SampleRateHz));
                Assert.InRange(psrrDb - expectedDb, -0.1, 0.1);
            }

            // The retained snapshot carries them, which is what a save reads.
            var snapshot = pipeline.LatestSnapshots().Single(s => s.Channel == StreamChannel.Left);
            Assert.NotNull(snapshot.Noise?.MainsLines);
            var rows = MeasurementSaveService.MainsLineMetrics(0, snapshot.Noise.MainsLines).ToList();
            Assert.Contains(rows, r => r.Name == "mains_hz" && r.Value == 50.0);
            Assert.Contains(rows, r => r.Name == "mains_l2_dbv");
            Assert.Contains(rows, r => r.Name == "mains_l10_floor_dbv");
            Assert.All(rows, r => Assert.True(double.IsFinite(r.Value), $"{r.Name} is not finite"));
        }
        finally
        {
            await session.ShutdownAsync();
        }
    }

    [Fact]
    public void WithoutAFrequency_NoLinesAreRead()
    {
        var noise = new NoiseFigures(-90f, -150f, 1.5f, 20f, 20_000f, WeightingSpec.None);
        Assert.Null(SpectrumRecordAnalyzer.WithMainsLines(noise, default, new SpectrumPipelineOptions()).MainsLines);
    }
}
