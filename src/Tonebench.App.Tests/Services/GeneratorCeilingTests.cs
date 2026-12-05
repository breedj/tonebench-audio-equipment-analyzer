using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The broadband and stepped runners refuse a generator level above the bench's own ceiling, which they
/// read from the session rather than from the QA403's 18 dBV written as a constant -- see
/// <see cref="GeneratorCeiling"/>.
/// </summary>
public class GeneratorCeilingTests
{
    /// <summary>A bench whose widest output range is 8 dBV, a sound card's sort of figure.</summary>
    private static SweepFaultDevice EightDbvBench()
    {
        var inner = new SimulatedDevice(randomSeed: 1);
        return new SweepFaultDevice(inner)
        {
            CapabilitiesOverride = inner.Capabilities with { OutputRangesDbv = [-12.0, -2.0, 8.0] },
        };
    }

    private static async Task<(DeviceSessionService Session, SpectrumPipeline Pipeline, SpectrumBroadcastHub Hub)> SessionAsync()
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(EightDbvBench(), pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (session, pipeline, hub);
    }

    private static FrequencyResponseRequest Response(
        double levelValue, ThdSweepLevelMode mode = ThdSweepLevelMode.GeneratorVoltage,
        ThdSweepLevelUnit unit = ThdSweepLevelUnit.Dbv) =>
        new(24_000.0, 1, mode, levelValue, unit, RightChannelIsReference: false, SmoothingDenominator: 0, AverageCount: 1);

    private static ImpulseResponseRequest Impulse(double levelDbv) =>
        new(24_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, levelDbv, ThdSweepLevelUnit.Dbv, 0, 1,
            ImpulseReferenceMode.None, null, ImpulseResponseRequest.DefaultGatePreMs, ImpulseResponseRequest.DefaultGatePostMs,
            WindowType.Rectangular, ExtractHarmonics: false, MaxHarmonicOrder: 5, Continuous: false);

    private static ImpedanceRequest Impedance(double levelDbv, double calibrationLevelDbv = 0.0,
        ImpedanceCalTarget calTarget = ImpedanceCalTarget.None) =>
        new(ImpedanceMethod.ReferenceResistor, ImpedanceStimulus.Chirp, 100.0,
            RightChannelIsReference: false, 24_000.0, ResolutionMultiplier: 1,
            LevelValue: levelDbv, LevelUnit: ThdSweepLevelUnit.Dbv, 0, 1, false, 10.0,
            calTarget, ImpedanceCableMode.None, FixedCableOhms: 0.0, FixedCableMillihenry: 0.0,
            AnalyzerInputOhms: null, ApplySweepGate: false, null, null)
        {
            CalibrationLevelValue = calibrationLevelDbv,
        };

    [Fact]
    public void AGeneratorLevelAboveAKnownCeiling_IsRefused_AndNamesTheCeiling()
    {
        var request = Response(10.0) with { MaxGeneratorDbv = 8.0 };

        var failure = Assert.Throws<ArgumentOutOfRangeException>(request.Validate);
        Assert.Contains("8 dBV", failure.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void AGeneratorLevelAtTheCeiling_TypedInVolts_IsAccepted()
    {
        // 2.512 V is 8.0006 dBV: a level typed at the ceiling in the other unit must not be refused
        // over the rounding of its conversion.
        (Response(2.512, unit: ThdSweepLevelUnit.Volt) with { MaxGeneratorDbv = 8.0 }).Validate();
    }

    [Fact]
    public void AnUnknownCeiling_RefusesNothing()
    {
        (Response(24.0) with { MaxGeneratorDbv = null }).Validate();
        Assert.Equal(GeneratorCeiling.DefaultDbv, Response(0.0).GeneratorCeilingDbv);
    }

    [Fact]
    public void AnOutputReferredTarget_IsTheProbesToReach_NotRefusedByTheCeiling()
    {
        // A 10 dBV output from an amplifier with gain needs far less than 10 dBV of generator.
        (Response(10.0, ThdSweepLevelMode.OutputVoltage) with { MaxGeneratorDbv = 8.0 }).Validate();
    }

    [Fact]
    public void TheImpulseRequest_CarriesItsCeilingIntoTheAcquisitionItIsValidatedAs()
    {
        var request = Impulse(10.0) with { MaxGeneratorDbv = 8.0 };

        Assert.Equal(8.0, request.AsAcquisition().MaxGeneratorDbv);
        Assert.Equal(8.0, request.GeneratorCeilingDbv);
        Assert.Throws<ArgumentOutOfRangeException>(request.Validate);
    }

    [Fact]
    public void AnImpedanceCalibrationLevelAboveTheCeiling_DoesNotRefuseAMeasurement_ButRefusesTheCalibration()
    {
        // Only the level a run plays is judged: a loud calibration level stored on the type is a
        // fact about this bench, not a reason to refuse a measurement that never plays it.
        (Impedance(-20.0, calibrationLevelDbv: 10.0) with { MaxGeneratorDbv = 8.0 }).Validate();

        var calibration = Impedance(-20.0, calibrationLevelDbv: 10.0, calTarget: ImpedanceCalTarget.Open)
            with { MaxGeneratorDbv = 8.0 };
        var failure = Assert.Throws<ArgumentOutOfRangeException>(calibration.Validate);
        Assert.Equal("CalibrationLevelValue", failure.ParamName);
    }

    [Fact]
    public async Task TheFrequencyResponseRunner_ReadsTheCeilingFromTheBench()
    {
        var (session, pipeline, hub) = await SessionAsync();
        var runner = new FrequencyResponseRunner(session, pipeline, hub, NullLogger<FrequencyResponseRunner>.Instance);

        // 10 dBV is under the QA403's 18 and was accepted against the constant.
        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(
            () => runner.StartAsync(Response(10.0), CancellationToken.None));
        Assert.False(runner.Running);
    }

    [Fact]
    public async Task TheImpulseRunner_ReadsTheCeilingFromTheBench()
    {
        var (session, pipeline, _) = await SessionAsync();
        var runner = new ImpulseResponseRunner(
            session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance);

        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(
            () => runner.StartAsync(Impulse(10.0), CancellationToken.None));
        Assert.False(runner.Running);
    }

    [Fact]
    public async Task TheImpedanceRunner_ReadsTheCeilingFromTheBench()
    {
        var (session, pipeline, hub) = await SessionAsync();
        var runner = new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance);

        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(
            () => runner.StartAsync(Impedance(10.0), CancellationToken.None));
        Assert.False(runner.Running);
    }

    private static SteppedResponseRequest Stepped(double levelDbv, ThdSweepLevelMode mode = ThdSweepLevelMode.GeneratorVoltage) =>
        new(1000.0, 4000.0, 2, mode, levelDbv, ThdSweepLevelUnit.Dbv, 8.0, GenerateLeft: true, GenerateRight: true,
            16384, WindowType.Hann, 1, 48_000.0, AdaptiveResolution: true, RightChannelIsReference: false);

    private static CrosstalkRequest Crosstalk(double levelDbv) =>
        new(1000.0, 4000.0, 2, CrosstalkDirection.LeftToRight, ThdSweepLevelMode.GeneratorVoltage, levelDbv,
            ThdSweepLevelUnit.Dbv, 8.0, 16384, WindowType.Hann, 1, 48_000.0, AdaptiveResolution: true);

    private static OutputImpedanceRequest OutputImpedance(double levelDbv) =>
        new(1000.0, 4000.0, 2, ThdSweepLevelMode.GeneratorVoltage, levelDbv, ThdSweepLevelUnit.Dbv, 8.0, 4.0, 8.0,
            RightChannelIsReference: false, 16384, WindowType.Hann, 1, 48_000.0, AdaptiveResolution: true);

    [Fact]
    public void TheSteppedRequests_RefuseAGeneratorLevelAboveTheirCeiling_AndNotAnOutputTarget()
    {
        Assert.Throws<ArgumentOutOfRangeException>((Stepped(10.0) with { MaxGeneratorDbv = 8.0 }).Validate);
        Assert.Throws<ArgumentOutOfRangeException>((Crosstalk(10.0) with { MaxGeneratorDbv = 8.0 }).Validate);
        Assert.Throws<ArgumentOutOfRangeException>((OutputImpedance(10.0) with { MaxGeneratorDbv = 8.0 }).Validate);

        (Stepped(10.0, ThdSweepLevelMode.OutputVoltage) with { MaxGeneratorDbv = 8.0 }).Validate();
        (Stepped(8.0) with { MaxGeneratorDbv = 8.0 }).Validate();
    }

    [Fact]
    public async Task TheSteppedRunners_ReadTheCeilingFromTheBench()
    {
        // 10 dBV is under the QA403's 18, and until 2026-12-05 nothing on these three paths judged
        // a level against the bench at all: a sound card played it clipped.
        var (session, pipeline, hub) = await SessionAsync();

        var stepped = new SteppedResponseRunner(session, pipeline, hub, NullLogger<SteppedResponseRunner>.Instance);
        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(() => stepped.StartAsync(Stepped(10.0), CancellationToken.None));
        Assert.False(stepped.Running);

        var crosstalk = new CrosstalkRunner(session, pipeline, hub, NullLogger<CrosstalkRunner>.Instance);
        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(() => crosstalk.StartAsync(Crosstalk(10.0), CancellationToken.None));
        Assert.False(crosstalk.Running);

        var outputImpedance = new OutputImpedanceRunner(session, pipeline, hub, NullLogger<OutputImpedanceRunner>.Instance);
        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(() => outputImpedance.StartAsync(OutputImpedance(10.0), CancellationToken.None));
        Assert.False(outputImpedance.Running);
    }
}
