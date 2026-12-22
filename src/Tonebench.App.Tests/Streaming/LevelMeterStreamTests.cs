using System.Buffers;
using System.Threading.Channels;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// The level meters on the stream: who gets them, and which volts each of them reads. The
/// ballistics themselves are <c>LevelMeterTests</c>' business.
/// </summary>
public class LevelMeterStreamTests
{
    private const double RateHz = 48_000.0;
    private const int BlockFrames = 1024;
    private const double ToneHz = 1000.0;

    private sealed class Bench : IAsyncDisposable
    {
        public Bench(SpectrumPipelineOptions? options = null, ExternalGainSetting? gain = null)
        {
            Pipeline = new SpectrumPipeline(Hub, NullLogger<SpectrumPipeline>.Instance, externalGain: gain)
            {
                Options = options ?? new SpectrumPipelineOptions { FftSize = 4096, ProcessLeft = true, ProcessRight = true },
            };
            Pipeline.Start(RateHz, channelCount: 2);
        }

        /// <summary>
        /// Deep enough for everything a test plays before it reads. At a client's own 64 frames the
        /// spectrum frames of a busy machine push the first meter frames out of the queue.
        /// </summary>
        public SpectrumBroadcastHub Hub { get; } = new(capacityPerClient: 4096);

        public SpectrumPipeline Pipeline { get; }

        private long _frame;

        /// <summary>Plays a sine of <paramref name="peakV"/> on both inputs.</summary>
        public void Play(double seconds, double peakV, double fullScaleDbv = 0.0, bool broke = false)
        {
            for (int left = (int)(seconds * RateHz); left > 0; left -= BlockFrames)
            {
                float[] buffer = ArrayPool<float>.Shared.Rent(BlockFrames * 2);
                for (int i = 0; i < BlockFrames; i++, _frame++)
                    buffer[2 * i] = buffer[(2 * i) + 1] = (float)(peakV * Math.Sin(2.0 * Math.PI * ToneHz * _frame / RateHz));
                Pipeline.Enqueue(
                    new PcmBlock(buffer, BlockFrames * 2, RateHz, 2, 0, 0), [fullScaleDbv, fullScaleDbv], broke);
                broke = false;
            }
        }

        public ValueTask DisposeAsync() => new(Pipeline.StopAsync());
    }

    private static List<(StreamChannel Channel, LevelMeterFigures Figures)> Drain(ChannelReader<byte[]> reader)
    {
        var frames = new List<(StreamChannel, LevelMeterFigures)>();
        while (reader.TryRead(out var frame))
            if (StreamFrame.DecodeHeader(frame) is { MsgType: StreamMsgType.LevelMeters } header)
                frames.Add((header.Channel, StreamFrame.DecodeLevelMeters(frame)));
        return frames;
    }

    [Fact]
    public async Task OnlyAClientWithTheMetersOnScreen_IsSentThem()
    {
        await using var bench = new Bench();
        var (_, plain) = bench.Hub.Subscribe();
        var (id, metering) = bench.Hub.Subscribe();

        bench.Play(1.0, 1.0);
        Assert.Empty(Drain(metering));
        Assert.False(bench.Hub.AnyClientShowsMeters);

        bench.Hub.SetMetersShown(id, true);
        bench.Play(1.0, 1.0);

        Assert.NotEmpty(Drain(metering));
        Assert.Empty(Drain(plain));

        bench.Hub.SetMetersShown(id, false);
        bench.Play(1.0, 1.0);
        Assert.Empty(Drain(metering));
    }

    [Fact]
    public async Task ASteadySine_ReadsItsLevel_AndItsDistanceFromFullScale()
    {
        await using var bench = new Bench();
        var (id, reader) = bench.Hub.Subscribe();
        bench.Hub.SetMetersShown(id, true);

        // 1 V rms on a range whose converter runs out at 6 dBV.
        bench.Play(3.0, Math.Sqrt(2.0), fullScaleDbv: 6.0);
        var frames = Drain(reader);

        foreach (var channel in new[] { StreamChannel.Left, StreamChannel.Right })
        {
            var last = frames.Last(f => f.Channel == channel).Figures;
            Assert.Equal(6.0, last.FullScaleDbv, 3);
            Assert.InRange(last.PeakDbfs, -6.05, -5.95);
            Assert.False(last.Over);
            Assert.InRange(last.Levels.RmsFastDbv, -0.05, 0.05);
            Assert.InRange(last.Levels.VuDbv, -0.05, 0.05);
            Assert.InRange(last.Levels.PpmTypeIDbv, -0.05, 0.05);
            Assert.InRange(last.Levels.PpmTypeIIDbv, -0.05, 0.05);
            Assert.InRange(last.IntervalS, 0.035, 0.06);
        }
    }

    [Fact]
    public async Task ASampleAtFullScale_IsAnOver()
    {
        await using var bench = new Bench();
        var (id, reader) = bench.Hub.Subscribe();
        bench.Hub.SetMetersShown(id, true);

        bench.Play(2.0, Math.Sqrt(2.0), fullScaleDbv: 0.0);

        Assert.Contains(Drain(reader), f => f.Figures.Over);
    }

    /// <summary>
    /// A frame spans more than one block, so the range can change inside it. The overload that
    /// caused the change is an overload of the range it happened on: measured against the wider
    /// range that followed, it read −6 dBFS and no over at all.
    /// </summary>
    [Fact]
    public async Task AnOverloadThatChangesTheRange_IsStillAnOver()
    {
        await using var bench = new Bench();
        var (id, reader) = bench.Hub.Subscribe();
        bench.Hub.SetMetersShown(id, true);
        bench.Play(1.0, 0.1);
        Drain(reader);

        bench.Play(BlockFrames / RateHz, Math.Sqrt(2.0), fullScaleDbv: 0.0);
        bench.Play(1.0, Math.Sqrt(2.0), fullScaleDbv: 18.0);
        var frames = Drain(reader);

        Assert.Contains(frames, f => f.Figures.Over);
        Assert.Equal(0.0, frames.Max(f => f.Figures.PeakDbfs), 1);
        Assert.False(frames[^1].Figures.Over);
    }

    /// <summary>
    /// The same through the session, on a device it ranges itself: the ranger moves the range on the
    /// strength of the block that overloaded it, and the meters have to be told the one it was
    /// captured on. Read after the ranger, that block came out at −8 dBFS.
    /// </summary>
    [Fact]
    public async Task TheBlockTheSessionRangesUpOn_IsMeteredOnTheRangeItWasCapturedOn()
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(
            new SimulatedDevice(randomSeed: 1), pipeline, NullLogger<DeviceSessionService>.Instance);
        var config = new AcquisitionConfig(SampleRateHz: 48_000, ChannelCount: 2, BlockFrameCount: 4096);
        Task PlayAsync(double levelDbv) => session.ConfigureGeneratorAsync(
            new GeneratorConfig(new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, levelDbv)]), ChannelGeneratorConfig.Off),
            CancellationToken.None,
            config);

        await session.ConnectAsync(CancellationToken.None);
        await session.SetInputRangeAsync(0.0, CancellationToken.None);
        var (id, reader) = hub.Subscribe();
        hub.SetMetersShown(id, true);
        await PlayAsync(-20.0);
        await session.StartAcquisitionAsync(config, CancellationToken.None);
        try
        {
            var frames = new List<LevelMeterFigures>();
            async Task<bool> SeeAsync(Func<LevelMeterFigures, bool> wanted)
            {
                for (int i = 0; i < 500; i++)
                {
                    frames.AddRange(Drain(reader).Where(f => f.Channel == StreamChannel.Left).Select(f => f.Figures));
                    if (frames.Any(wanted))
                        return true;
                    await Task.Delay(10);
                }

                return false;
            }

            Assert.True(await SeeAsync(f => f.PeakDbfs is > -21.0 and < -19.0), "the quiet tone was never metered");
            frames.Clear();
            await PlayAsync(10.0);

            Assert.True(await SeeAsync(f => f.FullScaleDbv > 10.0), "the range never stepped up");
            Assert.Contains(frames, f => f.Over);
        }
        finally
        {
            await session.ShutdownAsync();
        }
    }

    /// <summary>
    /// dBV reads the DUT's volts through the analysis filter, as the rest of the screen does; dBFS
    /// reads the converter, which neither a declared gain nor a filter moves.
    /// </summary>
    [Fact]
    public async Task TheAnalysisFilter_MovesDbv_AndNotDbfs()
    {
        var block = new FilterChainSpec([new FilterBlockSpec(FilterKind.Gain, 0.0, GainDb: -20.0)]);
        await using var bench = new Bench(new SpectrumPipelineOptions
        {
            FftSize = 4096, ProcessLeft = true, ProcessRight = true, InputFilter = new ChannelFilterSpec(block, null),
        });
        var (id, reader) = bench.Hub.Subscribe();
        bench.Hub.SetMetersShown(id, true);

        bench.Play(3.0, Math.Sqrt(2.0), fullScaleDbv: 6.0);
        var frames = Drain(reader);
        var left = frames.Last(f => f.Channel == StreamChannel.Left).Figures;
        var right = frames.Last(f => f.Channel == StreamChannel.Right).Figures;

        Assert.InRange(left.Levels.RmsFastDbv, -20.05, -19.95);
        Assert.InRange(right.Levels.RmsFastDbv, -0.05, 0.05);
        Assert.InRange(left.PeakDbfs, -6.05, -5.95);
        Assert.InRange(right.PeakDbfs, -6.05, -5.95);
    }

    [Fact]
    public async Task AnInputNotAnalysed_HasNoMeters()
    {
        await using var bench = new Bench(new SpectrumPipelineOptions { FftSize = 4096, ProcessLeft = true, ProcessRight = false });
        var (id, reader) = bench.Hub.Subscribe();
        bench.Hub.SetMetersShown(id, true);

        bench.Play(1.0, 1.0);
        var frames = Drain(reader);

        Assert.NotEmpty(frames);
        Assert.All(frames, f => Assert.Equal(StreamChannel.Left, f.Channel));
    }

    /// <summary>A new acquisition starts from rest: the last one's level is not this one's.</summary>
    [Fact]
    public async Task ANewAcquisition_StartsTheMetersFromRest()
    {
        await using var bench = new Bench();
        var (id, reader) = bench.Hub.Subscribe();
        bench.Hub.SetMetersShown(id, true);
        bench.Play(2.0, 1.0);
        Drain(reader);

        await bench.Pipeline.StopAsync();
        bench.Pipeline.Start(RateHz, channelCount: 2);
        bench.Play(1.0, 0.0);

        var after = Drain(reader);
        Assert.NotEmpty(after);
        Assert.All(after, f => Assert.Equal(LevelMeter.FloorDbv, f.Figures.Levels.PpmTypeIIDbv, 1));
    }
}
