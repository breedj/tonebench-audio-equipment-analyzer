using Tonebench.App.Services;
using Tonebench.Dsp;
using Xunit;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The display gate is bounded by the stimulus's own anti-distortion gate. Until 2026-12-05 that
/// bound was the chirp's for every stimulus, so a noise run -- which makes no harmonic packets and
/// whose gate is the whole period -- was refused a gate it could have had, in words about packets
/// it does not make. The client half is impulseGate.test.ts.
/// </summary>
public class ImpulseGateBoundsTests
{
    private static ImpulseResponseRequest Request(ResponseStimulus stimulus, double gatePreMs) =>
        new(24_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 0, 1,
            ImpulseReferenceMode.None, null, gatePreMs, ImpulseResponseRequest.DefaultGatePostMs,
            WindowType.Rectangular, ExtractHarmonics: true, MaxHarmonicOrder: 5, Continuous: false,
            Stimulus: stimulus);

    private static double ChirpPreBoundMs()
    {
        var chirp = Request(ResponseStimulus.Chirp, 1.0);
        return chirp.SweepGate.PreSamples * 1000.0 / chirp.SampleRateHz;
    }

    [Fact]
    public void AChirp_IsStillRefusedAGateThatReachesItsSecondHarmonicPacket()
    {
        var ex = Assert.Throws<ArgumentOutOfRangeException>(
            () => Request(ResponseStimulus.Chirp, ChirpPreBoundMs() * 2.0).Validate());

        Assert.Contains("harmonic distortion packets", ex.Message);
    }

    [Theory]
    [InlineData(ResponseStimulus.PinkNoise)]
    [InlineData(ResponseStimulus.WhiteNoise)]
    public void ANoiseRun_MayKeepTheWholeHalfPeriodInFrontOfTheImpulse(ResponseStimulus stimulus)
    {
        double wide = ChirpPreBoundMs() * 2.0;
        var request = Request(stimulus, wide);

        // Twice what a chirp may keep, and well inside half the record.
        Assert.True(wide < request.FftSize / 2.0 * 1000.0 / request.SampleRateHz);
        request.Validate();
    }

    [Fact]
    public void ANoiseRunPastHalfTheRecord_IsRefusedWithoutMentioningPackets()
    {
        var probe = Request(ResponseStimulus.PinkNoise, 1.0);
        double tooWide = probe.FftSize * 1000.0 / probe.SampleRateHz;

        var ex = Assert.Throws<ArgumentOutOfRangeException>(
            () => Request(ResponseStimulus.PinkNoise, tooWide).Validate());

        Assert.Contains("half the record", ex.Message);
        Assert.DoesNotContain("harmonic", ex.Message);
    }
}
