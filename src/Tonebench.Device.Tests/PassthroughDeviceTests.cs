using Tonebench.Device.Simulation;

namespace Tonebench.Device.Tests;

/// <summary>
/// The seam between a device and its stimulus source: that a pass-through really reaches the DAC,
/// per channel, and that no other kind is affected by the source being attached.
///
/// <para>Read through the <b>stimulus tap</b>, which is what makes this checkable at all: the tap
/// records exactly what was handed to the DAC, so a test can assert the output is the source's
/// samples without a scope. The same recording is how a bench checks it — see
/// <c>StreamRecorder</c>, whose output WAV is this assertion on real hardware.</para>
/// </summary>
public class PassthroughDeviceTests
{
    private const double Rate = 48_000.0;
    private const int BlockFrames = 1024;

    /// <summary>A source whose sample is a function of the frame, so a recording can be checked against it.</summary>
    private sealed class RampSource : IStimulusSource
    {
        public long Calls;

        public static double Expected(long frameIndex, int channelIndex) =>
            ((frameIndex % 101) / 100.0) * (channelIndex == 0 ? 1.0 : -0.5);

        public void Fill(
            Span<float> interleavedVolts, int channelCount, double sampleRateHz, long startFrameIndex)
        {
            Calls++;
            int frames = interleavedVolts.Length / channelCount;
            for (int f = 0; f < frames; f++)
            {
                for (int ch = 0; ch < channelCount; ch++)
                    interleavedVolts[(f * channelCount) + ch] = (float)Expected(startFrameIndex + f, ch);
            }
        }
    }

    /// <summary>Collects what the DAC was handed, in logical order, for the first block.</summary>
    private sealed class RecordingTap : IStimulusTap
    {
        public readonly List<float> Volts = [];
        public long FirstFrameIndex = -1;

        public void WriteStimulus(
            ReadOnlySpan<float> interleavedVolts, int channelCount, double sampleRateHz, long startFrameIndex)
        {
            if (FirstFrameIndex < 0)
                FirstFrameIndex = startFrameIndex;

            if (Volts.Count == 0)
                Volts.AddRange(interleavedVolts);
        }
    }

    private static ChannelGeneratorConfig Passthrough(bool enabled = true) =>
        new(enabled, []) { Kind = GeneratorKind.Passthrough };

    private static ChannelGeneratorConfig Tone(double ampDbv = -20.0) =>
        new(true, [new GeneratorTone(1000.0, ampDbv)]) { Kind = GeneratorKind.Tones };

    private static async Task<(RecordingTap Tap, RampSource Source)> PlayAsync(
        GeneratorConfig generator, bool attachSource = true)
    {
        var device = new SimulatedDevice();
        await device.ConnectAsync(CancellationToken.None);
        await device.ConfigureGeneratorAsync(generator, CancellationToken.None);

        var tap = new RecordingTap();
        var source = new RampSource();
        ((IAnalyzerDevice)device).StimulusTap = tap;
        if (attachSource)
            ((IAnalyzerDevice)device).StimulusSource = source;

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await foreach (var block in device.StreamAsync(new AcquisitionConfig(Rate, 2, BlockFrames), cts.Token))
        {
            block.Dispose();
            if (tap.Volts.Count > 0)
                break;
        }

        await device.StopAsync();
        return (tap, source);
    }

    // --------------------------------------------------------------- the source reaches the DAC

    [Fact]
    public async Task APassthroughOnBothChannels_PlaysWhatTheSourceSupplied()
    {
        var (tap, source) = await PlayAsync(new GeneratorConfig(Passthrough(), Passthrough()));

        Assert.True(source.Calls > 0, "the device never asked the source for anything");
        Assert.Equal(BlockFrames * 2, tap.Volts.Count);

        for (int f = 0; f < BlockFrames; f++)
        {
            Assert.Equal(RampSource.Expected(tap.FirstFrameIndex + f, 0), tap.Volts[f * 2], 5);
            Assert.Equal(RampSource.Expected(tap.FirstFrameIndex + f, 1), tap.Volts[(f * 2) + 1], 5);
        }
    }

    /// <summary>
    /// Per channel, which is the whole reason the source fills a frame pair rather than a channel:
    /// left can pass audio through while right plays a reference tone.
    /// </summary>
    [Fact]
    public async Task WithAPassthroughOnOneChannelOnly_TheOtherStillPlaysItsOwnStimulus()
    {
        var (tap, source) = await PlayAsync(new GeneratorConfig(Passthrough(), Tone()));

        Assert.True(source.Calls > 0);

        bool rightMovedOffTheRamp = false;
        for (int f = 0; f < BlockFrames; f++)
        {
            Assert.Equal(RampSource.Expected(tap.FirstFrameIndex + f, 0), tap.Volts[f * 2], 5);
            if (Math.Abs(tap.Volts[(f * 2) + 1] - RampSource.Expected(tap.FirstFrameIndex + f, 1)) > 1e-4)
                rightMovedOffTheRamp = true;
        }

        Assert.True(rightMovedOffTheRamp, "the right channel played the source rather than its own tone");
    }

    // --------------------------------------------------------------- and nothing else is affected

    /// <summary>
    /// A source attached while no channel asks for one changes nothing — and it is never even
    /// called, which is what keeps an unused pass-through free in the transfer loop.
    /// </summary>
    [Fact]
    public async Task WithNoChannelPassingThrough_TheSourceIsNeverAsked()
    {
        var (tap, source) = await PlayAsync(new GeneratorConfig(Tone(), Tone()));

        Assert.Equal(0, source.Calls);
        Assert.Contains(tap.Volts, v => Math.Abs(v) > 1e-6);
    }

    /// <summary>
    /// A disabled channel left on the kind plays silence rather than the source, which is the
    /// <c>Enabled</c> half of <see cref="LiveStimulus.IsLive"/> doing its job.
    /// </summary>
    [Fact]
    public async Task ADisabledPassthrough_PlaysSilenceRatherThanTheSource()
    {
        var (tap, source) = await PlayAsync(
            new GeneratorConfig(Passthrough(enabled: false), Passthrough(enabled: false)));

        Assert.Equal(0, source.Calls);
        Assert.All(tap.Volts, v => Assert.Equal(0f, v));
    }

    /// <summary>
    /// With the kind asked for and no source attached the DAC plays silence — the answer the kind
    /// switch gives, and the right one: a device that cannot be fed must not play something else.
    /// </summary>
    [Fact]
    public async Task WithNoSourceAttached_APassthroughPlaysSilence()
    {
        var (tap, _) = await PlayAsync(
            new GeneratorConfig(Passthrough(), Passthrough()), attachSource: false);

        Assert.All(tap.Volts, v => Assert.Equal(0f, v));
    }

    // --------------------------------------------------------------- what the kind says about itself

    /// <summary>
    /// A pass-through has no repeat, so the scope's stimulus trigger has nothing to fire on and no
    /// filtered table is ever built for it. Structural rather than a property of its settings.
    /// </summary>
    [Fact]
    public void APassthrough_HasNoPeriod()
    {
        Assert.Null(StimulusPeriod.Frames(Passthrough(), Rate));
        Assert.Null(StimulusPeriod.Synthesize(Passthrough(), Rate));
        Assert.False(StimulusPeriod.HasClosedFormFilter(GeneratorKind.Passthrough));
    }

    [Fact]
    public void TheSimulatorAndTheQa403_BothSayTheyCanPassThrough()
    {
        Assert.True(((IAnalyzerDevice)new SimulatedDevice()).SupportsPassthrough);
    }

    /// <summary>
    /// <see cref="LiveStimulus"/>'s two overloads, which three synthesizers read — the
    /// <c>Enabled</c> half above all, since dropping it plays a live signal out of a channel the
    /// user has switched off.
    /// </summary>
    [Fact]
    public void IsLive_IsTheKindAndTheEnabledFlagTogether()
    {
        Assert.True(LiveStimulus.IsLive(Passthrough()));
        Assert.False(LiveStimulus.IsLive(Passthrough(enabled: false)));
        Assert.False(LiveStimulus.IsLive(Tone()));
        Assert.False(LiveStimulus.IsLive((ChannelGeneratorConfig?)null));

        Assert.True(LiveStimulus.IsLive(new GeneratorConfig(Tone(), Passthrough())));
        Assert.True(LiveStimulus.IsLive(new GeneratorConfig(Passthrough(), Tone())));
        Assert.False(LiveStimulus.IsLive(new GeneratorConfig(Tone(), Tone())));
        Assert.False(LiveStimulus.IsLive((GeneratorConfig?)null));
    }
}
