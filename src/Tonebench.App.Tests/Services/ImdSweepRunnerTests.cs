using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

public class ImdSweepRunnerTests
{
    /// <summary>
    /// 4096 points at 48 kHz: 11.7 Hz bins, so the tones below are chosen at whole multiples of
    /// that (well over the 8-bin spacing the analyzer demands) and a point completes in a fraction
    /// of a second. The maths under test does not depend on the size.
    /// </summary>
    private const int FastFftSize = 4096;

    private const double SampleRateHz = 48_000.0;

    /// <summary>A 4:1 pair 129 Hz + 7043 Hz — bins 11 and 601, odd so the coherent snap leaves them alone — i.e. SMPTE scaled onto the fast grid.</summary>
    private const double LowHz = 11 * SampleRateHz / FastFftSize;

    private const double HighHz = 601 * SampleRateHz / FastFftSize;

    private static ImdSweepRequest Request(
        double startVolt = 0.01,
        double endVolt = 1.0,
        int stepsPerOctave = 1,
        IntermodulationMethod method = IntermodulationMethod.Smpte,
        double ratio = 4.0,
        int maxOrder = 5,
        bool measureNoiseFloor = false,
        double lowHz = LowHz,
        double highHz = HighHz,
        int fftSize = FastFftSize) =>
        new(
            IntermodulationPreset.Custom, lowHz, highHz, ratio, method, maxOrder,
            startVolt, endVolt, stepsPerOctave, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false, AverageCount: 1, MeasureNoiseFloor: measureNoiseFloor,
            FftSize: fftSize, SampleRateHz: SampleRateHz);

    private sealed record Harness(ImdSweepRunner Runner, DeviceSessionService Session, SpectrumPipeline Pipeline);

    private static Task<Harness> CreateAsync(SimulatedDutModel dut = SimulatedDutModel.StraightWire)
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with { Dut = dut };
        return CreateAsync(device);
    }

    private static async Task<Harness> CreateAsync(IAnalyzerDevice device)
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = FastFftSize, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        return new Harness(new ImdSweepRunner(session, pipeline, hub, NullLogger<ImdSweepRunner>.Instance), session, pipeline);
    }

    private static async Task<ImdSweepStatus> AwaitCompletionAsync(ImdSweepRunner runner, int timeoutSeconds = 60)
    {
        var deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
        while (runner.Running)
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException($"Sweep did not finish within {timeoutSeconds} s (phase {runner.Status.Phase}, {runner.Status.Index}/{runner.Status.Total}).");

            await Task.Delay(25);
        }

        return runner.Status;
    }

    private static void AssertFinished(ImdSweepStatus status) =>
        Assert.True(status.Phase == ThdSweepPhase.Finished, $"sweep ended in {status.Phase}: {status.Error ?? "(no message)"}");

    [Fact]
    public async Task Sweep_StepsTheSineEquivalentLevel_AndPlaysTwoTonesAtThePresetRatio()
    {
        var harness = await CreateAsync();

        var started = await harness.Runner.StartAsync(Request(startVolt: 0.01, endVolt: 0.08, stepsPerOctave: 1), CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        Assert.Equal(4, started.PointCount);
        Assert.Equal([0.01, 0.02, 0.04, 0.08], started.LevelsVolt.Select(v => Math.Round(v, 6)));
        Assert.Equal(4, status.Points.Count);

        // Ascending in level, one point per step on the one enabled channel, the pair at 4:1.
        Assert.Equal(started.LevelsVolt.Select(v => Math.Round(20.0 * Math.Log10(v), 4)), status.Points.Select(p => Math.Round(p.GeneratorSineEquivalentDbv, 4)));
        Assert.All(status.Points, p => Assert.Equal(0, p.Channel));
        Assert.All(status.Points, p => Assert.Equal(20.0 * Math.Log10(4.0), p.ToneLowDbv - p.ToneHighDbv, 1));
        Assert.All(status.Points, p => Assert.Equal(LowHz, p.ToneLowHz, 3));
        Assert.All(status.Points, p => Assert.Equal(HighHz, p.ToneHighHz, 3));

        // A straight wire: the output's sine-equivalent level is the generator's, i.e. unity gain.
        Assert.All(status.Points, p => Assert.Equal(0.0, p.GainDb, 1));
        Assert.All(status.Points, p => Assert.Equal(Math.Pow(10.0, p.SineEquivalentDbv / 20.0) is var v ? v * v / 8.0 : 0.0, p.PowerWatt, 6));
        Assert.Equal(IntermodulationMethod.Smpte, status.Method);
        Assert.Equal(5, status.MaxOrder);
    }

    [Fact]
    public async Task Sweep_AgainstACrossoverDut_ReadsNonZeroImdThatChangesWithLevel()
    {
        var harness = await CreateAsync(SimulatedDutModel.ClassAbCrossover);

        await harness.Runner.StartAsync(Request(startVolt: 0.01, endVolt: 1.0, stepsPerOctave: 1), CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        Assert.All(status.Points, p => Assert.True(p.ImdPercent > 0.0));
        Assert.All(status.Points, p => Assert.NotEmpty(p.OrderPercent));

        double first = status.Points[0].ImdPercent;
        double last = status.Points[^1].ImdPercent;
        Assert.True(Math.Abs(20.0 * Math.Log10(last / first)) > 6.0, $"expected IMD to move with level, got {first} % .. {last} %");
    }

    [Fact]
    public async Task Sweep_AgainstTheStraightWire_ReadsImdBelowTheNoise()
    {
        var harness = await CreateAsync();

        await harness.Runner.StartAsync(Request(startVolt: 0.1, endVolt: 0.4, stepsPerOctave: 1), CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        Assert.All(status.Points, p => Assert.True(20.0 * Math.Log10(p.ImdPercent / 100.0) < -80.0, $"IMD {p.ImdPercent} % at {p.GeneratorSineEquivalentDbv:0.#} dBV"));
    }

    [Fact]
    public async Task Sweep_EveryPoint_CarriesTheFftAndScopePreview()
    {
        var harness = await CreateAsync();

        await harness.Runner.StartAsync(Request(startVolt: 0.1, endVolt: 0.2), CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        Assert.All(status.Points, p =>
        {
            Assert.NotNull(p.PreviewFft);
            Assert.NotNull(p.PreviewScope);
            Assert.NotEmpty(p.PreviewFft.X);
            Assert.NotEmpty(p.PreviewScope.X);
        });
    }

    [Fact]
    public async Task Sweep_WithTheNoiseFloorPass_ReportsANoisePercentPerPoint()
    {
        var harness = await CreateAsync();

        await harness.Runner.StartAsync(Request(startVolt: 0.1, endVolt: 0.2, measureNoiseFloor: true), CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        Assert.All(status.Points, p => Assert.True(p.NoisePercent > 0.0 && p.NoisePercent < 1.0, $"noise {p.NoisePercent} %"));
    }

    [Fact]
    public async Task Sweep_Cancelled_SilencesTheGeneratorAndKeepsThePoints()
    {
        var harness = await CreateAsync();

        await harness.Runner.StartAsync(Request(startVolt: 0.001, endVolt: 1.0, stepsPerOctave: 4), CancellationToken.None);
        var deadline = DateTime.UtcNow.AddSeconds(30);
        while (harness.Runner.Status.Points.Count < 2 && DateTime.UtcNow < deadline)
            await Task.Delay(25);

        await harness.Runner.CancelAsync();
        var status = harness.Runner.Status;

        Assert.Equal(ThdSweepPhase.Cancelled, status.Phase);
        Assert.False(status.Running);
        Assert.True(status.Points.Count >= 2);
        Assert.False(harness.Session.EffectiveGeneratorConfig.Left.Enabled);
        Assert.False(harness.Session.Acquiring);
    }

    [Fact]
    public async Task Sweep_RestoresThePipelineOptionsIncludingTheIntermodulationSpec()
    {
        var harness = await CreateAsync();
        var before = harness.Pipeline.Options with
        {
            Intermodulation = new IntermodulationSpec(60.0, 7000.0, IntermodulationMethod.Ccif, 3, 12_000.0),
        };
        harness.Pipeline.Options = before;

        await harness.Runner.StartAsync(Request(startVolt: 0.1, endVolt: 0.2), CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        Assert.Equal(before, harness.Pipeline.Options);
    }

    /// <summary>
    /// Records what a sweep does to the input range. Wraps the simulator through
    /// <see cref="FakeAnalyzerDevice"/> for the reason <c>ThdSweepRunnerTests</c> does: the bare
    /// simulator reports no ranger of its own, which the sweep reads as "the user is driving the
    /// range by hand" and leaves it alone.
    /// </summary>
    private sealed class RangeRecordingDevice : FakeAnalyzerDevice
    {
        public List<double> InputRangeWrites { get; } = [];

        public List<bool> StepDownWrites { get; } = [];

        public override bool AutoRangeStepDownEnabled
        {
            get => base.AutoRangeStepDownEnabled;
            set
            {
                StepDownWrites.Add(value);
                base.AutoRangeStepDownEnabled = value;
            }
        }

        public override Task SetInputRangeAsync(double dbv, CancellationToken ct)
        {
            InputRangeWrites.Add(dbv);
            return base.SetInputRangeAsync(dbv, ct);
        }
    }

    /// <summary>
    /// Feed-forward ranging, as the THD amplitude sweep does it: each point's range comes from the
    /// previous point's measured peak plus the generator step, and only ever moves up within one
    /// sweep. The pair's peak is the sine-equivalent level, so the prediction carries over unchanged.
    /// </summary>
    [Fact]
    public async Task Sweep_PredictsTheInputRangePerPointAndNeverRangesBackDown()
    {
        var device = new RangeRecordingDevice();
        var harness = await CreateAsync(device);
        device.InputRangeWrites.Clear();

        await harness.Runner.StartAsync(Request(startVolt: 0.01, endVolt: 1.0, stepsPerOctave: 1), CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        Assert.NotEmpty(device.InputRangeWrites);
        for (int i = 1; i < device.InputRangeWrites.Count; i++)
        {
            Assert.True(
                device.InputRangeWrites[i] > device.InputRangeWrites[i - 1],
                $"input range went {device.InputRangeWrites[i - 1]} -> {device.InputRangeWrites[i]} dBV: an amplitude sweep must never range back down");
        }

        // A 1 V sine-equivalent pair peaks like a 0 dBV tone, which needs the 6 dBV range with the
        // 5 dB of headroom added.
        Assert.True(harness.Session.InputRangeDbv >= 6.0, $"ended on the {harness.Session.InputRangeDbv} dBV range");
        Assert.Equal([false, true], device.StepDownWrites);
        Assert.True(device.AutoRangeStepDownEnabled);
    }

    [Fact]
    public async Task Running_IsTrueForExactlyTheBusyPhases()
    {
        var harness = await CreateAsync();
        Assert.False(harness.Runner.Running);

        await harness.Runner.StartAsync(Request(startVolt: 0.1, endVolt: 0.2), CancellationToken.None);
        Assert.True(harness.Runner.Running);
        Assert.Contains(harness.Runner.Status.Phase, new[] { ThdSweepPhase.DeterminingLevel, ThdSweepPhase.NoiseFloor, ThdSweepPhase.Sweeping });

        var status = await AwaitCompletionAsync(harness.Runner);
        AssertFinished(status);
        Assert.False(harness.Runner.Running);

        harness.Runner.Clear();
        Assert.Equal(ThdSweepPhase.Idle, harness.Runner.Status.Phase);
        Assert.Empty(harness.Runner.Status.Points);
    }

    [Fact]
    public async Task StartAsync_WhileRunning_IsRefused()
    {
        var harness = await CreateAsync();
        await harness.Runner.StartAsync(Request(startVolt: 0.001, endVolt: 1.0, stepsPerOctave: 4), CancellationToken.None);

        await Assert.ThrowsAsync<InvalidOperationException>(() => harness.Runner.StartAsync(Request(), CancellationToken.None));

        await harness.Runner.CancelAsync();
    }

    [Fact]
    public void Validate_RejectsTonesCloserThanEightBins()
    {
        // 4096 at 48 kHz: 11.7 Hz bins, 8 bins = 93.75 Hz. SMPTE's own 60 Hz is under that here.
        Assert.Throws<ArgumentOutOfRangeException>(() => Request(lowHz: 60.0, highHz: 7000.0).Validate());
        Assert.Throws<ArgumentOutOfRangeException>(() => Request(lowHz: 19_000.0, highHz: 19_050.0).Validate());
        // And at the real preset both pairs pass comfortably.
        new ImdSweepRequest(IntermodulationPreset.Smpte, 60.0, 7000.0, 4.0, IntermodulationMethod.Smpte, 5, 0.001, 1.0, 5, 8.0, true, false, 1, true).Validate();
        new ImdSweepRequest(IntermodulationPreset.CcifItu, 19_000.0, 20_000.0, 1.0, IntermodulationMethod.Ccif, 3, 0.001, 1.0, 5, 8.0, true, false, 1, true).Validate();
    }

    [Fact]
    public void Validate_RejectsAnEndLevelAboveTheOutputCeiling()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => Request(startVolt: 0.1, endVolt: 8.0).Validate());
        Assert.Throws<ArgumentOutOfRangeException>(() => Request(startVolt: 0.5, endVolt: 0.25).Validate());
    }

    // ---- DIM: a 3.15 kHz square plus a 15 kHz sine, played as DimStimulus's comb ----

    private const double DimRateHz = 192_000.0;

    private const int DimFftSize = 16384;

    /// <summary>DIM on the fast grid at 192 kHz: bins 269 and 1281 (3152.3 Hz + 15011.7 Hz), odd so the snap leaves them alone.</summary>
    private const double DimLowHz = 269 * DimRateHz / DimFftSize;

    private const double DimHighHz = 1281 * DimRateHz / DimFftSize;

    private static ImdSweepRequest DimRequest(double startVolt, double endVolt, int stepsPerOctave = 1) =>
        new(
            IntermodulationPreset.Dim, DimLowHz, DimHighHz, 4.0, IntermodulationMethod.Smpte, 5,
            startVolt, endVolt, stepsPerOctave, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false, AverageCount: 1, MeasureNoiseFloor: false,
            FftSize: DimFftSize, SampleRateHz: DimRateHz);

    /// <summary>Records every generator configuration a run writes.</summary>
    private sealed class GeneratorRecordingDevice : FakeAnalyzerDevice
    {
        public List<GeneratorConfig> Configs { get; } = [];

        public override Task ConfigureGeneratorAsync(GeneratorConfig config, CancellationToken ct)
        {
            Configs.Add(config);
            return base.ConfigureGeneratorAsync(config, ct);
        }
    }

    /// <summary>
    /// The sweep plays the comb <see cref="DimStimulus"/> builds -- the one definition the FFT
    /// screen's copy is pinned to -- at each sine-equivalent level, and reads the comb back as a comb:
    /// on a straight wire the measured level is the generator's, where the two-tone formula would
    /// have read it 0.52 dB high.
    /// </summary>
    [Fact]
    public async Task ADimSweep_PlaysTheDimStimulusComb_AtEveryLevel_AndReadsItBackAtUnityGain()
    {
        var device = new GeneratorRecordingDevice();
        var harness = await CreateAsync(device);

        var started = await harness.Runner.StartAsync(DimRequest(0.05, 0.2), CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        Assert.Equal(3, started.PointCount);

        var played = device.Configs.Where(c => c.Left.Enabled).Select(c => c.Left).ToList();
        Assert.NotEmpty(played);
        foreach (var channel in played)
        {
            Assert.Equal(GeneratorKind.Tones, channel.Kind);
            double sineEqDbv = DimStimulus.SineEquivalentDbv(channel.Tones[0].AmplitudeDbv, channel.Tones[^1].AmplitudeDbv, 5);
            var expected = DimStimulus.Tones(DimLowHz, DimHighHz, 4.0, DimStimulus.SquareCornerHz, sineEqDbv);
            Assert.Equal(expected.Select(t => t.FrequencyHz), channel.Tones.Select(t => t.FrequencyHz));
            Assert.Equal(expected.Select(t => Math.Round(t.AmplitudeDbv, 9)), channel.Tones.Select(t => Math.Round(t.AmplitudeDbv, 9)));
            Assert.Equal(expected.Select(t => t.PhaseRad), channel.Tones.Select(t => t.PhaseRad));
        }

        // Every level of the ladder was played as a comb at that level.
        foreach (double volt in started.LevelsVolt)
        {
            double dbv = 20.0 * Math.Log10(volt);
            Assert.Contains(played, c => Math.Abs(DimStimulus.SineEquivalentDbv(c.Tones[0].AmplitudeDbv, c.Tones[^1].AmplitudeDbv, 5) - dbv) < 1e-9);
        }

        Assert.All(status.Points, p => Assert.Equal(0.0, p.GainDb, 1));
        Assert.All(status.Points, p => Assert.Equal(DimLowHz, p.ToneLowHz, 3));
        Assert.All(status.Points, p => Assert.Equal(DimHighHz, p.ToneHighHz, 3));
    }

    /// <summary>
    /// The DIM figure rises toward clipping: on the simulator's solid-state stage -- clean below its
    /// 1 V peak rail, a wall above it -- the comb is undistorted while its peak is under the rail and
    /// the products climb once it reaches it. The comb's peak is the sine-equivalent peak, so the
    /// rail is at 0.707 V on this ladder.
    /// </summary>
    [Fact]
    public async Task ADimSweep_OnTheClippingModel_ReadsDimRisingTowardTheRail()
    {
        var harness = await CreateAsync(ClippingDut());

        await harness.Runner.StartAsync(DimRequest(0.05, 1.6), CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        Assert.Equal(6, status.Points.Count);
        var belowRail = status.Points.Where(p => p.GeneratorSineEquivalentDbv < 20.0 * Math.Log10(0.6)).ToList();
        var pastRail = status.Points[^1];
        Assert.NotEmpty(belowRail);
        Assert.All(belowRail, p => Assert.True(p.ImdPercent < 0.01, $"{p.ImdPercent:0.#####} % at {p.GeneratorSineEquivalentDbv:0.#} dBV, under the rail"));
        Assert.True(pastRail.ImdPercent > 1.0, $"{pastRail.ImdPercent:0.###} % past the rail");
        Assert.True(status.Points[^1].ImdPercent > status.Points[^2].ImdPercent, "the figure should still be rising at the top");
    }

    /// <summary>
    /// On the crossover model the DIM figure moves the way that model's THD does -- down as the level
    /// rises, the notch being a fixed width a larger signal spends less of its cycle in. The model has
    /// no rail, so there is no clipping for it to rise toward.
    /// </summary>
    [Fact]
    public async Task ADimSweep_OnTheCrossoverModel_ReadsDimFallingAsTheLevelRises()
    {
        var harness = await CreateAsync(SimulatedDutModel.ClassAbCrossover);

        await harness.Runner.StartAsync(DimRequest(0.05, 1.6), CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        double first = status.Points[0].ImdPercent;
        double last = status.Points[^1].ImdPercent;
        Assert.True(first > 0.0 && last > 0.0);
        Assert.True(20.0 * Math.Log10(first / last) > 6.0, $"expected DIM to fall with level, got {first:0.####} % .. {last:0.####} %");
    }

    [Fact]
    public void Validate_ADimSweep_NeedsARateAboveItsHighestSquareHarmonic()
    {
        DimRequest(0.05, 1.0).Validate();

        // At 48 kHz the fifth harmonic (5 x 3152 = 15762 Hz is fine, 9 x 3152 = 28371 Hz is not).
        var ex = Assert.Throws<ArgumentOutOfRangeException>(() => (DimRequest(0.05, 1.0) with { SampleRateHz = 48_000.0, FftSize = 4096 }).Validate());
        Assert.Contains("highest harmonic", ex.Message);
    }

    [Fact]
    public void Validate_ADimSweep_IsReadByTheSmpteMethod()
    {
        var ex = Assert.Throws<ArgumentOutOfRangeException>(() => (DimRequest(0.05, 1.0) with { Method = IntermodulationMethod.Ccif }).Validate());
        Assert.Contains("SMPTE", ex.Message);
    }

    /// <summary>
    /// The output range is chosen from the tones' summed amplitudes, which for the comb sit 4.81 dB
    /// above its peak, so a DIM end level stops that far under the ceiling -- or the session would
    /// call a stimulus that fits clipped.
    /// </summary>
    [Fact]
    public void Validate_ADimEndLevel_StopsTheCombsHeadroomUnderTheCeiling()
    {
        var request = DimRequest(0.05, 1.0) with { MaxGeneratorDbv = 18.0 };
        Assert.Equal(4.81, request.GeneratorHeadroomDb, 2);
        Assert.Equal(Math.Pow(10.0, (18.0 - 4.81) / 20.0), request.MaxGeneratorVolt, 2);

        (request with { EndLevelVolt = 4.5 }).Validate();
        var ex = Assert.Throws<ArgumentOutOfRangeException>(() => (request with { EndLevelVolt = 5.0 }).Validate());
        Assert.Contains("DIM comb", ex.Message);

        // A pair has no such headroom.
        Assert.Equal(0.0, (Request() with { MaxGeneratorDbv = 18.0 }).GeneratorHeadroomDb);
    }

    [Fact]
    public void ADimSweep_CountsProductsToTheSquaresCorner_UnlessToldOtherwise()
    {
        Assert.Equal(DimStimulus.SquareCornerHz, DimRequest(0.05, 1.0).EffectiveMaxProductFreqHz);
        Assert.Equal(25_000.0, (DimRequest(0.05, 1.0) with { MaxProductFreqHz = 25_000.0 }).EffectiveMaxProductFreqHz);
        Assert.Null(Request().EffectiveMaxProductFreqHz);
    }

    [Fact]
    public void Validate_RejectsAMaxOrderBelowTwo()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => Request(maxOrder: 1).Validate());
        Assert.Throws<ArgumentOutOfRangeException>(() => Request(maxOrder: 13).Validate());
        Assert.Throws<ArgumentOutOfRangeException>(() => Request(ratio: 0.0).Validate());
    }

    /// <summary>
    /// The simulator's solid-state model, noise and hum off: distortionless below its 1 V peak rail
    /// and a wall above it, so a sweep past ~0.7 Vrms crosses any sensible threshold at a known
    /// point. <see cref="ThdSweepRunnerTests"/>' own clipping DUT.
    /// </summary>
    private static SimulatedDevice ClippingDut()
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with
        {
            Dut = SimulatedDutModel.SolidStateClipping,
            NoiseEnabled = false,
            HumEnabled = false,
        };

        return device;
    }

    [Fact]
    public async Task Sweep_WithAnImdStopThreshold_EndsAtTheFirstPointOverIt_AndKeepsThatPoint()
    {
        var harness = await CreateAsync(ClippingDut());
        var request = Request(startVolt: 0.01, endVolt: 3.0, stepsPerOctave: 1) with { StopImdPercent = 1.0 };

        var started = await harness.Runner.StartAsync(request, CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        Assert.True(status.Points.Count < started.PointCount, $"expected fewer than {started.PointCount} points, got {status.Points.Count}");
        Assert.True(status.Points[^1].ImdPercent > 1.0, $"the last point should be the one over the threshold, read {status.Points[^1].ImdPercent:0.###} %");
        Assert.All(status.Points.SkipLast(1), p => Assert.True(p.ImdPercent <= 1.0, $"a point before the stop read {p.ImdPercent:0.###} %"));
        Assert.NotNull(status.StopReason);
        Assert.Contains("exceeded 1 %", status.StopReason);
        Assert.Equal(started.PointCount, status.Total);

        // And the reason is parked with the sweep: a measurement switch and back must not leave a
        // curve that stops short with nothing on screen saying why.
        harness.Runner.SwitchOwner("1:1");
        harness.Runner.SwitchOwner("1:2");
        Assert.Equal(status.StopReason, harness.Runner.SwitchOwner("1:1").StopReason);
    }

    [Fact]
    public async Task Sweep_WithoutAnImdStopThreshold_RunsToTheEnd()
    {
        var harness = await CreateAsync(ClippingDut());
        var request = Request(startVolt: 0.01, endVolt: 3.0, stepsPerOctave: 1);

        var started = await harness.Runner.StartAsync(request, CancellationToken.None);
        var status = await AwaitCompletionAsync(harness.Runner);

        AssertFinished(status);
        Assert.Equal(started.PointCount, status.Points.Count);
        Assert.Null(status.StopReason);
        Assert.True(status.Points[^1].ImdPercent > 1.0, "the clipping model should be well over 1 % at 3 Vrms");
    }

    [Fact]
    public void Validate_RejectsAnImdStopThresholdAtOrBelowZero()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => (Request() with { StopImdPercent = 0.0 }).Validate());
        Assert.Throws<ArgumentOutOfRangeException>(() => (Request() with { StopImdPercent = -1.0 }).Validate());
    }
}
