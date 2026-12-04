using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The THD and IMD level sweeps with their ladder given at the DUT's <b>output</b> -- "10 mW to 2 W
/// into 8 ohm" -- rather than at the generator. Each point's generator level is found on the measured
/// output (<see cref="SweepPointEngine.MeasureAtOutputLevelAsync"/>), so these run against a DUT
/// whose gain is not one: 26 dB and a soft clip, applied to the stream by the fake device where
/// nothing in the app knows about it. Near the clip the gain compresses, the prediction from the
/// previous point undershoots and the correction passes do the work -- which is the region the
/// feature exists for.
/// </summary>
public class OutputReferredLevelSweepTests
{
    private const int FftSize = 4096;
    private const double SampleRateHz = 48_000.0;
    private const double LoadOhms = 8.0;

    /// <summary>26 dB of gain into a tanh clip at 6 V peak: 3.6 W into 8 ohm at the most, driven hard.</summary>
    private static float AmplifierWithAClip(float volts) => (float)(6.0 * Math.Tanh(20.0 * volts / 6.0));

    private static async Task<(ThdSweepRunner Thd, ImdSweepRunner Imd, SweepFaultDevice Device)> RunnersAsync(Func<float, float> dut)
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { Dut = dut };
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = FftSize, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (
            new ThdSweepRunner(session, pipeline, hub, NullLogger<ThdSweepRunner>.Instance),
            new ImdSweepRunner(session, pipeline, hub, NullLogger<ImdSweepRunner>.Instance),
            device);
    }

    private static ThdSweepRequest ThdPowerSweep(double startWatt, double endWatt) =>
        new(StartFreqHz: 1000.0, EndFreqHz: 1000.0, StepsPerOctave: 1,
            LevelMode: ThdSweepLevelMode.OutputPower, LevelValue: 0.0, LevelUnit: ThdSweepLevelUnit.Watt, LoadOhms: LoadOhms,
            ProcessLeft: true, ProcessRight: false,
            FftSize: FftSize, Window: WindowType.Hann, AverageCount: 1, SampleRateHz: SampleRateHz,
            MeasureNoiseFloor: false, AdaptiveResolution: false,
            Axis: SweepAxis.Amplitude, FixedFreqHz: 1000.0, StartAmplitudeVolt: 0.001, EndAmplitudeVolt: 1.0,
            StartLevelValue: startWatt, EndLevelValue: endWatt);

    /// <summary>
    /// Every point lands within the loop's tolerance of its own target, in the target's own quantity,
    /// and the points near the clip are where the correction passes were spent.
    /// </summary>
    [Fact]
    public async Task AnOutputPowerSweep_LandsEveryPointOnItsTarget_ThroughAGainAndAClip()
    {
        var (thd, _, device) = await RunnersAsync(AmplifierWithAClip);

        var request = ThdPowerSweep(0.01, 2.0);
        var started = await thd.StartAsync(request, CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Null(status.StopReason);

        double[] targetsWatt = SweepPoints.LevelLadder(0.01, 2.0, 1);
        Assert.Equal(targetsWatt.Length, started.PointCount);
        Assert.Equal(targetsWatt.Length, status.Points.Count);

        var points = status.Points.OrderBy(p => p.GeneratorDbv).ToArray();
        for (int i = 0; i < points.Length; i++)
        {
            double errorDb = 10.0 * Math.Log10(points[i].PowerWatt / targetsWatt[i]);
            Assert.True(
                Math.Abs(errorDb) <= SweepPointEngine.LevelToleranceDb + 0.05,
                $"point {i}: {points[i].PowerWatt:0.####} W against {targetsWatt[i]} W ({errorDb:+0.00;-0.00} dB)");
        }

        // The gain the DUT is measured at falls by over a decibel at the top -- the clip -- and the
        // run spent more captures than it has points: the probe's, and the corrections near the clip.
        Assert.InRange(points[0].GainDb, 25.5, 26.5);
        Assert.True(points[^1].GainDb < 25.0, $"top point gain {points[^1].GainDb:0.##} dB: no compression to correct for");
        Assert.True(device.VoicedConfigures > points.Length + 2, $"{device.VoicedConfigures} captures for {points.Length} points");
    }

    /// <summary>
    /// A target the DUT cannot reach with the generator at its ceiling stops the sweep with the reach
    /// message, and the point that could not be reached is not kept -- it is not the level asked for.
    /// </summary>
    [Fact]
    public async Task ATargetTheDutCannotReach_StopsAtTheCeiling_AndIsNotKept()
    {
        var (thd, _, _) = await RunnersAsync(AmplifierWithAClip);

        await thd.StartAsync(ThdPowerSweep(0.5, 20.0), CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.NotNull(status.StopReason);
        Assert.StartsWith("The DUT reached only", status.StopReason);
        // 0.5, 1, 2 and 4 W: the DUT tops out near 3.6 W, which is within 80 % of 4 W, so that point
        // is kept short of its target -- its x value being the level measured. 8 W is not.
        Assert.Equal(4, status.Points.Count);
        Assert.All(status.Points, p => Assert.True(p.PowerWatt < 0.8 * 8.0, $"{p.PowerWatt:0.###} W kept"));
        Assert.InRange(status.Points.Max(p => p.PowerWatt), 0.8 * 4.0, 3.7);
    }

    /// <summary>
    /// A DUT with more gain than the target can measure is refused by name at the bottom of the
    /// generator, not driven at a level nobody could have typed.
    /// </summary>
    [Fact]
    public async Task ADutWithTooMuchGainForTheTarget_IsRefusedWithTheFloorMessage()
    {
        var (thd, _, _) = await RunnersAsync(v => 10_000.0f * v);

        await thd.StartAsync(
            ThdPowerSweep(0.0, 0.0) with
            {
                LevelMode = ThdSweepLevelMode.OutputVoltage,
                LevelUnit = ThdSweepLevelUnit.MilliVolt,
                StartLevelValue = 10.0,
                EndLevelValue = 40.0,
            },
            CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);

        Assert.Equal(ThdSweepPhase.Failed, status.Phase);
        Assert.Contains("would need the generator at or below", status.Error);
    }

    /// <summary>
    /// The IMD sweep's target is the pair's sine-equivalent level at the output -- what its generator
    /// side is in -- and it lands there the same way.
    /// </summary>
    [Fact]
    public async Task AnImdOutputVoltageSweep_LandsTheSineEquivalentOutputOnEachTarget()
    {
        var (_, imd, _) = await RunnersAsync(AmplifierWithAClip);

        var request = new ImdSweepRequest(
            IntermodulationPreset.Custom, 11 * SampleRateHz / FftSize, 601 * SampleRateHz / FftSize, 4.0,
            IntermodulationMethod.Smpte, 5, StartLevelVolt: 0.01, EndLevelVolt: 1.0, StepsPerOctave: 1, LoadOhms: LoadOhms,
            ProcessLeft: true, ProcessRight: false, AverageCount: 1, MeasureNoiseFloor: false,
            FftSize: FftSize, SampleRateHz: SampleRateHz,
            LevelMode: ThdSweepLevelMode.OutputVoltage, LevelUnit: ThdSweepLevelUnit.Volt,
            StartLevelValue: 0.2, EndLevelValue: 3.0);

        await imd.StartAsync(request, CancellationToken.None);
        var status = await AwaitAsync(() => imd.Running, () => imd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);

        double[] targetsVolt = SweepPoints.LevelLadder(0.2, 3.0, 1);
        var points = status.Points.OrderBy(p => p.GeneratorSineEquivalentDbv).ToArray();
        Assert.Equal(targetsVolt.Length, points.Length);
        for (int i = 0; i < points.Length; i++)
        {
            double errorDb = points[i].SineEquivalentDbv - 20.0 * Math.Log10(targetsVolt[i]);
            Assert.True(
                Math.Abs(errorDb) <= SweepPointEngine.LevelToleranceDb + 0.05,
                $"point {i}: {errorDb:+0.00;-0.00} dB from {targetsVolt[i]} V");
        }
    }

    [Theory]
    [InlineData(ThdSweepLevelMode.OutputPower, ThdSweepLevelUnit.Volt, 0.1, 1.0)]
    [InlineData(ThdSweepLevelMode.OutputVoltage, ThdSweepLevelUnit.Watt, 0.1, 1.0)]
    [InlineData(ThdSweepLevelMode.OutputPower, ThdSweepLevelUnit.Watt, 0.0, 1.0)]
    [InlineData(ThdSweepLevelMode.OutputVoltage, ThdSweepLevelUnit.Volt, 1.0, 1.0)]
    [InlineData(ThdSweepLevelMode.OutputVoltage, ThdSweepLevelUnit.Dbv, 0.0, -6.0)]
    public void AnOutputReferredLadderItCannotRun_IsRefused(ThdSweepLevelMode mode, ThdSweepLevelUnit unit, double start, double end)
    {
        var request = ThdPowerSweep(0.0, 0.0) with { LevelMode = mode, LevelUnit = unit, StartLevelValue = start, EndLevelValue = end };
        Assert.Throws<ArgumentOutOfRangeException>(request.Validate);
    }

    /// <summary>
    /// The generator's own ceiling bounds a generator-referred ladder only. An output-referred one
    /// asks for whatever the DUT needs, and its generator-referred pair is the generator mode's
    /// remembered setting rather than what will run, so neither may refuse it.
    /// </summary>
    [Fact]
    public void AnOutputReferredLadder_IsNotHeldToTheGeneratorLaddersBounds()
    {
        var request = ThdPowerSweep(0.01, 100.0) with { StartAmplitudeVolt = 5.0, EndAmplitudeVolt = 50.0 };
        request.Validate();

        // A voltage typed in dBV is spaced per octave of volts, like every other voltage unit.
        Assert.Equal(
            OutputLevelRange.LadderDbv(ThdSweepLevelUnit.Volt, 0.1, Math.Pow(10.0, -8.0 / 20.0), 1, LoadOhms).Select(d => Math.Round(d, 9)),
            OutputLevelRange.LadderDbv(ThdSweepLevelUnit.Dbv, -20.0, -8.0, 1, LoadOhms).Select(d => Math.Round(d, 9)));
        Assert.Equal(
            OutputLevelRange.LadderDbv(ThdSweepLevelUnit.Volt, 0.1, 0.4, 1, LoadOhms),
            OutputLevelRange.LadderDbv(ThdSweepLevelUnit.MilliVolt, 100.0, 400.0, 1, LoadOhms));
    }

    private static async Task<T> AwaitAsync<T>(Func<bool> running, Func<T> status)
    {
        var deadline = DateTime.UtcNow.AddSeconds(120);
        while (running())
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException("The sweep did not finish within 120 s.");
            await Task.Delay(25);
        }

        return status();
    }
}
