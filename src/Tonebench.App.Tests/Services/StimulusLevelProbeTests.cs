using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// <see cref="StimulusLevelProbe"/> — the FFT screen's output-referred level.
///
/// <para>The cases that matter are the two ends of the generator's range and the one in between:
/// a target the DUT reaches must settle silently, a target it cannot reach must stop and say why,
/// and a target below what the generator can produce must name the right lever. The first of those
/// is the regression that would hurt most — every runner carries its own
/// <c>ALevelTheDutReaches_…</c> case for the same reason: a stop-short rule that fires on a run
/// which converged normally is worse than no rule at all.</para>
/// </summary>
public class StimulusLevelProbeTests
{
    /// <summary>
    /// A straight wire: no fabricated harmonics, no noise, no hum. The simulator's default profile
    /// dirties the signal to make the FFT screen look realistic, which would put a floor under the
    /// level readings here.
    /// </summary>
    private static SimulatedDevice CleanDevice()
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with
        {
            HarmonicsEnabled = false,
            NoiseEnabled = false,
            HumEnabled = false,
        };

        return device;
    }

    private sealed record Harness(StimulusLevelProbe Probe, DeviceSessionService Session, SpectrumPipeline Pipeline);

    private static async Task<Harness> CreateAsync(IAnalyzerDevice? device = null)
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device ?? CleanDevice(), pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        return new Harness(
            new StimulusLevelProbe(session, pipeline, NullLogger<StimulusLevelProbe>.Instance),
            session,
            pipeline);
    }

    /// <summary>One tone on both outputs, at the level given.</summary>
    private static GeneratorConfig Tone(double ampDbv, double freqHz = 1000.0)
    {
        var channel = new ChannelGeneratorConfig(true, [new GeneratorTone(freqHz, ampDbv)])
        {
            Kind = GeneratorKind.Tones,
        };

        return new GeneratorConfig(channel, channel) { SnapToBin = true };
    }

    private static StimulusLevelRequest Request(
        GeneratorConfig? staged = null,
        ThdSweepLevelMode levelMode = ThdSweepLevelMode.OutputVoltage,
        double levelValue = -6.0,
        ThdSweepLevelUnit levelUnit = ThdSweepLevelUnit.Dbv,
        double loadOhms = 8.0,
        double sampleRateHz = 48_000.0,
        StreamChannel measuredChannel = StreamChannel.Left) =>
        new(staged ?? Tone(-20.0), measuredChannel, levelMode, levelValue, levelUnit, loadOhms, sampleRateHz);

    /// <summary>
    /// The ordinary case, and the regression that would hurt most: a level a plain loopback reaches
    /// settles without complaint, within the probe's own tolerance, and reports both figures.
    /// </summary>
    [Fact]
    public async Task ALevelTheDutReaches_SettlesWithoutComplaint()
    {
        var harness = await CreateAsync();

        var result = await harness.Probe.SettleAsync(Request(levelValue: -6.0), CancellationToken.None);

        // A unity DUT, so the stimulus has to end up at the target itself.
        Assert.Equal(-6.0, result.StimulusLevelDbv, 1);
        // Non-null: it converged, so the level it returned is the level it measured.
        Assert.NotNull(result.MeasuredDbv);
        Assert.Equal(-6.0, result.MeasuredDbv!.Value, 1);
        Assert.Equal(StimulusLevelReading.Fundamental, result.Reading);

        // And the offset really is the move from where the stimulus was staged.
        Assert.Equal(14.0, result.OffsetDb, 1);
        Assert.Equal(-6.0, result.Settled.Left.Tones[0].AmplitudeDbv, 1);
    }

    /// <summary>
    /// The same target as a power, which is the arithmetic the unit helper does: into 8 Ω,
    /// 0.5 V rms is 31.25 mW, and the probe must land on the same stimulus level either way.
    /// </summary>
    [Fact]
    public async Task APowerTarget_SettlesAtTheSameLevelAsItsVoltage()
    {
        var harness = await CreateAsync();

        var result = await harness.Probe.SettleAsync(
            Request(levelMode: ThdSweepLevelMode.OutputPower, levelValue: 31.25,
                levelUnit: ThdSweepLevelUnit.MilliWatt, loadOhms: 8.0),
            CancellationToken.None);

        // 0.5 Vrms = -6.02 dBV.
        Assert.Equal(-6.02, result.StimulusLevelDbv, 1);
        Assert.Equal(-6.02, result.MeasuredDbv!.Value, 1);
    }

    /// <summary>
    /// Above the generator's ceiling the run stops and says so, rather than measuring at the
    /// ceiling and reporting a complete, plausible measurement of something else. The message is
    /// <see cref="OutputLevelReach"/>'s, which is what keeps one wording across seven screens.
    /// </summary>
    [Fact]
    public async Task ATargetTheDutCannotReach_StopsAndSaysWhy()
    {
        var harness = await CreateAsync();

        double ceiling = harness.Session.Capabilities.OutputRangesDbv.Max();

        var error = await Assert.ThrowsAsync<InvalidOperationException>(
            () => harness.Probe.SettleAsync(Request(levelValue: ceiling + 40.0), CancellationToken.None));

        // The substance of OutputLevelReach.Message: what it reached, what was asked for, and the
        // ceiling it gave up at -- "could not reach the level" alone does not say which of the
        // three things worth checking is wrong.
        Assert.Contains("reached only", error.Message, StringComparison.Ordinal);
        Assert.Contains("ceiling", error.Message, StringComparison.Ordinal);
    }

    /// <summary>
    /// Below the probe's floor the message names the right lever — the fault here is too much DUT
    /// gain, not too little signal, and the four copies this replaced had drifted so far that one
    /// of them told the user to check that the DUT was connected and powered.
    /// </summary>
    [Fact]
    public async Task ATargetBelowTheGeneratorsFloor_NamesTheRightLever()
    {
        var harness = await CreateAsync();

        var error = await Assert.ThrowsAsync<InvalidOperationException>(
            () => harness.Probe.SettleAsync(Request(levelValue: -90.0), CancellationToken.None));

        Assert.Contains(OutputLevelReach.SweepGeneratorModeLabel, error.Message, StringComparison.Ordinal);
    }

    /// <summary>
    /// The generator-voltage mode has nothing to probe for, and is refused rather than quietly
    /// playing a probe that cannot change anything.
    /// </summary>
    [Fact]
    public async Task TheGeneratorVoltageMode_IsRefused()
    {
        var harness = await CreateAsync();

        var error = await Assert.ThrowsAsync<InvalidOperationException>(
            () => harness.Probe.SettleAsync(
                Request(levelMode: ThdSweepLevelMode.GeneratorVoltage), CancellationToken.None));

        Assert.Contains("nothing to probe", error.Message, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// A DC stimulus is refused by name and for the right reason: both analyzer inputs are
    /// AC-coupled, so what a DC reading measures is the analyzer's own standing offset.
    /// </summary>
    [Fact]
    public async Task ADcStimulus_IsRefusedBecauseTheInputsAreAcCoupled()
    {
        var harness = await CreateAsync();

        var dc = new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.DcLevel, Dc = new DcLevelSettings { Volts = 0.5 } };
        var error = await Assert.ThrowsAsync<InvalidOperationException>(
            () => harness.Probe.SettleAsync(Request(new GeneratorConfig(dc, dc)), CancellationToken.None));

        Assert.Contains("AC-coupled", error.Message, StringComparison.Ordinal);
    }

    /// <summary>A pass-through plays no stimulus of its own, so there is no level to set.</summary>
    [Fact]
    public async Task APassthroughStimulus_IsRefused()
    {
        var harness = await CreateAsync();

        var insert = new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.Passthrough,
            Passthrough = new PassthroughSettings { GainDb = 0.0 },
        };
        var error = await Assert.ThrowsAsync<InvalidOperationException>(
            () => harness.Probe.SettleAsync(Request(new GeneratorConfig(insert, insert)), CancellationToken.None));

        Assert.Contains("pass-through", error.Message, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Refused while the session is acquiring: the probe takes the pipeline options and the input
    /// range over, which would flush the record the user is reading.
    /// </summary>
    [Fact]
    public async Task WhileAcquiring_ItIsRefused()
    {
        var harness = await CreateAsync();
        await harness.Session.StartAcquisitionAsync(new AcquisitionConfig(48_000.0, 2), CancellationToken.None);
        try
        {
            var error = await Assert.ThrowsAsync<InvalidOperationException>(
                () => harness.Probe.SettleAsync(Request(), CancellationToken.None));

            Assert.Contains("Stop the measurement first", error.Message, StringComparison.Ordinal);
        }
        finally
        {
            await harness.Session.StopAcquisitionAsync();
        }
    }

    /// <summary>
    /// A silenced generator has no level to set, and says so rather than probing against silence
    /// and blaming the DUT for it.
    /// </summary>
    [Fact]
    public async Task WithNothingPlaying_ItIsRefused()
    {
        var harness = await CreateAsync();

        var error = await Assert.ThrowsAsync<InvalidOperationException>(
            () => harness.Probe.SettleAsync(Request(GeneratorConfig.Off), CancellationToken.None));

        Assert.Contains("no generator channel is playing", error.Message, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// A power mode without a power unit, and a power that is not positive: the two refusals the
    /// sweep family already had, because a figure a report would name has to be refused by name.
    /// </summary>
    [Fact]
    public async Task APowerTargetWithoutAPowerUnit_IsRefused()
    {
        var harness = await CreateAsync();

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => harness.Probe.SettleAsync(
                Request(levelMode: ThdSweepLevelMode.OutputPower, levelUnit: ThdSweepLevelUnit.Dbv),
                CancellationToken.None));

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => harness.Probe.SettleAsync(
                Request(levelMode: ThdSweepLevelMode.OutputPower, levelUnit: ThdSweepLevelUnit.Watt, levelValue: 0.0),
                CancellationToken.None));

        // And a voltage mode wearing a power unit, which is the same mismatch the other way.
        await Assert.ThrowsAsync<InvalidOperationException>(
            () => harness.Probe.SettleAsync(
                Request(levelMode: ThdSweepLevelMode.OutputVoltage, levelUnit: ThdSweepLevelUnit.Watt),
                CancellationToken.None));
    }

    /// <summary>
    /// A band passed with the request is the band a non-tone stimulus is read over, whatever the
    /// session's own measurement band says. The oscilloscope passes its whole captured band
    /// (2026-12-21), having none of its own; borrowed from the FFT screen, a square read over a band
    /// that holds only its fundamental is settled about 0.9 dB louder than its RMS reading says.
    /// </summary>
    [Fact]
    public async Task ABandPassedWithTheRequest_IsTheBandTheLevelIsReadOver()
    {
        var harness = await CreateAsync();
        // An FFT screen whose band stops below the square's third harmonic.
        harness.Pipeline.Options = harness.Pipeline.Options with { MeasurementLoFreqHz = 20.0, MeasurementHiFreqHz = 2_500.0 };
        var before = harness.Pipeline.Options;

        var square = new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.Square,
            Wave = new PeriodicWaveSettings { FrequencyHz = 1_000.0, LevelDbv = -20.0 },
        };
        var staged = new GeneratorConfig(square, square) { SnapToBin = true };

        var narrow = await harness.Probe.SettleAsync(Request(staged, levelValue: -6.0), CancellationToken.None);
        var whole = await harness.Probe.SettleAsync(
            Request(staged, levelValue: -6.0) with { BandLoHz = 10.0, BandHiHz = 23_040.0 },
            CancellationToken.None);

        Assert.Equal(StimulusLevelReading.BandRms, whole.Reading);
        // Read over everything, the square's own total RMS is the target.
        Assert.Equal(-6.0, whole.StimulusLevelDbv, 0.2);
        // Read over its fundamental alone, the total has to be about 0.9 dB louder to put that line
        // at the target -- the difference the band exists for.
        Assert.InRange(narrow.StimulusLevelDbv - whole.StimulusLevelDbv, 0.6, 1.2);
        // And the session's band is put back as it was.
        Assert.Equal(before, harness.Pipeline.Options);
    }

    [Theory]
    [InlineData(10.0, null)]
    [InlineData(null, 20_000.0)]
    [InlineData(1_000.0, 500.0)]
    [InlineData(10.0, 30_000.0)]
    public async Task ABandThatIsHalfStatedOrUpsideDownOrPastNyquist_IsRefused(double? loHz, double? hiHz)
    {
        var harness = await CreateAsync();

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => harness.Probe.SettleAsync(Request() with { BandLoHz = loHz, BandHiHz = hiHz }, CancellationToken.None));
    }

    /// <summary>
    /// The probe leaves the pipeline options and the acquisition exactly as it found them, and
    /// stops claiming to be running. It owns both for its duration like a runner, so a probe that
    /// did not put them back would change the measurement the user runs next.
    /// </summary>
    [Fact]
    public async Task ItRestoresTheOptionsAndTheAcquisitionItTookOver()
    {
        var harness = await CreateAsync();
        var before = harness.Pipeline.Options;

        await harness.Probe.SettleAsync(Request(), CancellationToken.None);

        Assert.Equal(before, harness.Pipeline.Options);
        Assert.False(harness.Session.Acquiring);
        Assert.False(harness.Probe.Running);
    }

    /// <summary>
    /// And it puts them back after a refusal taken mid-probe too — the ceiling exit is the one that
    /// throws from inside the loop, with the options already replaced and an acquisition already
    /// started.
    /// </summary>
    [Fact]
    public async Task AfterARefusal_ItStillRestoresWhatItTookOver()
    {
        var harness = await CreateAsync();
        var before = harness.Pipeline.Options;
        double ceiling = harness.Session.Capabilities.OutputRangesDbv.Max();

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => harness.Probe.SettleAsync(Request(levelValue: ceiling + 40.0), CancellationToken.None));

        Assert.Equal(before, harness.Pipeline.Options);
        Assert.False(harness.Session.Acquiring);
        Assert.False(harness.Probe.Running);
    }
}
