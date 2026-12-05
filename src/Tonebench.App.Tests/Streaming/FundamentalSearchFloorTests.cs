using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// <see cref="SpectrumPipelineOptions.StimulusLowestToneHz"/> — the derived fact that lets the
/// fundamental peak search see a tone below the configured 200 Hz floor.
///
/// <para>Reported from a bench on 2026-12-05: "no stable THD reading below 200 Hz" on the live FFT
/// screen. The floor is there so 50/100 Hz hum is never mistaken for the fundamental, and the three
/// sweep runners had each lowered it for their own tone; the FFT screen was the one path left on
/// the bare default, so a tone under it was invisible to the search and the loudest bin that *was*
/// above 200 Hz became the fundamental — a harmonic of the tone, or on a clean loopback a noise
/// bin. Every harmonic figure was then measured against that line.</para>
/// </summary>
public class FundamentalSearchFloorTests
{
    private const double SampleRateHz = 192_000.0;
    private const int FftSize = 32768;

    /// <summary>
    /// 152.34375 Hz — bin 26 at this rate and size, so the tone is exactly coherent and its
    /// harmonics land on bins too. Well under the 200 Hz floor, which is the whole point.
    /// </summary>
    private const double FundamentalHz = 26.0 * SampleRateHz / FftSize;

    [Fact]
    public void TheEffectiveFloor_IsTheConfiguredOne_UntilAToneIsLowEnoughToNeedItLowered()
    {
        var options = new SpectrumPipelineOptions();
        Assert.Equal(200.0, options.FundamentalMinSearchHz);

        // Nothing tonal playing: the configured floor stands, hum protection intact.
        Assert.Equal(200.0, (options with { StimulusLowestToneHz = null }).EffectiveFundamentalMinSearchHz());

        // A tone the floor already clears does not move it either.
        Assert.Equal(200.0, (options with { StimulusLowestToneHz = 1000.0 }).EffectiveFundamentalMinSearchHz());

        // And one below it lowers the floor to half the tone, never to the tone itself: the search
        // has to have room on both sides of the line it is looking for.
        Assert.Equal(75.0, (options with { StimulusLowestToneHz = 150.0 }).EffectiveFundamentalMinSearchHz());
    }

    [Fact]
    public async Task AToneBelowTheFloor_IsFoundAsTheFundamental_AndItsThdIsTheDutsOwn()
    {
        var meters = await MetersForAsync(stimulusLowestToneHz: FundamentalHz);

        Assert.Equal(FundamentalHz, meters.FundamentalFreqHz, tolerance: 2.0);

        // The simulator synthesizes H2 at -46 dBc, i.e. 0.5%.
        Assert.InRange(meters.ThdPercent, 0.1f, 2.0f);
    }

    /// <summary>
    /// The regression, stated as such: this is what the bench saw, and it is what comes back the
    /// day somebody decides the derived floor is redundant.
    /// </summary>
    [Fact]
    public async Task WithoutTheStimulusTone_TheSearchLocksOntoAHarmonic_AndTheThdFigureIsOfTheWrongLine()
    {
        var meters = await MetersForAsync(stimulusLowestToneHz: null);

        // H2, the loudest thing above the 200 Hz floor -- not the tone that is playing.
        Assert.Equal(2.0 * FundamentalHz, meters.FundamentalFreqHz, tolerance: 2.0);

        // And every harmonic figure is then measured against it. Nothing about the DUT changed.
        Assert.True(
            meters.ThdPercent > 2.0f,
            $"expected the wrong-fundamental THD to be far above the DUT's own 0.5%, got {meters.ThdPercent}");
    }

    [Theory]
    // One tone, the ordinary case.
    [InlineData(GeneratorKind.Tones, new[] { 150.0 }, true)]
    // Two tones: the lower one is what the floor has to clear.
    [InlineData(GeneratorKind.Tones, new[] { 7000.0, 150.0 }, true)]
    // A comb has no single fundamental, so it is deliberately left out.
    [InlineData(GeneratorKind.Multitone, new[] { 150.0 }, false)]
    // No tone list at all.
    [InlineData(GeneratorKind.WhiteNoise, new double[0], false)]
    public async Task TheSessionWritesWhatIsReallyPlaying(GeneratorKind kind, double[] toneHz, bool expectATone)
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(new SimulatedDevice(), pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        var channel = new ChannelGeneratorConfig(true, [.. toneHz.Select(hz => new GeneratorTone(hz, -6.0))]) { Kind = kind };
        await session.ConfigureGeneratorAsync(new GeneratorConfig(channel, ChannelGeneratorConfig.Off), CancellationToken.None);

        if (!expectATone)
        {
            Assert.Null(pipeline.Options.StimulusLowestToneHz);
            return;
        }

        // The snapped frequency, not the requested one -- the line the analyzer will really read.
        Assert.NotNull(pipeline.Options.StimulusLowestToneHz);
        Assert.Equal(150.0, pipeline.Options.StimulusLowestToneHz!.Value, tolerance: 10.0);
    }

    [Fact]
    public async Task SilencingTheGenerator_PutsTheConfiguredFloorBack()
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(new SimulatedDevice(), pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        await session.ConfigureGeneratorAsync(
            new GeneratorConfig(new ChannelGeneratorConfig(true, [new GeneratorTone(150.0, -6.0)]), ChannelGeneratorConfig.Off),
            CancellationToken.None);
        Assert.NotNull(pipeline.Options.StimulusLowestToneHz);

        // Or the floor would ratchet down and stay there, and a later quiet 1 kHz tone could be
        // beaten by hum -- which is the fault the floor exists to prevent.
        await session.ConfigureGeneratorAsync(
            new GeneratorConfig(ChannelGeneratorConfig.Off, ChannelGeneratorConfig.Off), CancellationToken.None);
        Assert.Null(pipeline.Options.StimulusLowestToneHz);
        Assert.Equal(200.0, pipeline.Options.EffectiveFundamentalMinSearchHz());
    }

    private static async Task<DecodedMeters> MetersForAsync(double? stimulusLowestToneHz)
    {
        var device = new SimulatedDevice(randomSeed: 1);
        await device.ConnectAsync(CancellationToken.None);
        await device.ConfigureGeneratorAsync(
            new GeneratorConfig(new ChannelGeneratorConfig(true, [new GeneratorTone(FundamentalHz, -6.0)]), ChannelGeneratorConfig.Off),
            CancellationToken.None);

        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions
            {
                FftSize = FftSize,
                TargetFrameRateHz = 40,
                DisplayColumns = 200,
                Averaging = Tonebench.Dsp.AveragingMode.Off,
                StimulusLowestToneHz = stimulusLowestToneHz,
            },
        };

        var (_, reader) = hub.Subscribe();
        pipeline.Start(SampleRateHz, channelCount: 1);

        var config = new AcquisitionConfig(SampleRateHz, ChannelCount: 1, BlockFrameCount: 4096);
        using var streamCts = new CancellationTokenSource();
        var drainTask = Task.Run(async () =>
        {
            await foreach (var block in device.StreamAsync(config, streamCts.Token).WithCancellation(streamCts.Token))
                pipeline.Enqueue(block);
        });

        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
            while (true)
            {
                byte[] frame = await reader.ReadAsync(timeout.Token);
                if (StreamFrame.DecodeHeader(frame).MsgType == StreamMsgType.Meters)
                    return StreamFrame.DecodeMeters(frame);
            }
        }
        finally
        {
            streamCts.Cancel();
            await device.StopAsync();
            try
            {
                await drainTask;
            }
            catch (OperationCanceledException)
            {
                // Expected.
            }

            await pipeline.StopAsync();
        }
    }
}
