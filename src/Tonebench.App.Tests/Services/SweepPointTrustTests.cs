using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// A distortion-sweep point that cannot be trusted is taken once more, and kept and flagged if it
/// still cannot -- see <see cref="SweepPointTrust"/>. Three faults are put in through
/// <see cref="SweepFaultDevice"/>: a dropped RX chunk while the record fills (a splice nothing
/// flushes), the previous point's tone where the new one should be (a stale record), and a channel
/// that has no tone at all (which must cost one retake for the whole sweep, not one per point).
/// </summary>
public class SweepPointTrustTests
{
    private const int FftSize = 4096;
    private const double SampleRateHz = 48_000.0;

    // ---- the arithmetic -------------------------------------------------------------------------

    /// <summary>
    /// What an averaged single shot cannot complete on less than: the discard the flush left owed,
    /// one record, and a hop of fresh audio per further average -- SpectrumPipeline.HasFreshSignal's
    /// own rule, so an honest capture always meets it.
    /// </summary>
    [Theory]
    [InlineData(4096, 1, 0.5, 4096)]
    [InlineData(4096, 4, 0.5, 4096 + (3 * 2048))]
    [InlineData(4096, 4, 0.0, 4096)]   // no hop: averages may overlap entirely
    [InlineData(4096, 0, 0.5, 4096)]   // "no averaging" is one record
    [InlineData(4096, 2, 1.0, 8192)]
    public void FramesAnAveragedCaptureNeeds_IsOneRecordPlusAHopPerFurtherAverage(int fft, int averages, double hop, long expected) =>
        Assert.Equal(expected, SweepCaptureSupport.FramesAnAveragedCaptureNeeds(fft, averages, hop));

    [Theory]
    [InlineData(28_800 + 4096 + (3 * 2048), true)]
    [InlineData(28_800 + 4096 + (3 * 2048) - 1, false)]
    [InlineData(4096 + (3 * 2048), false)]   // every average there, none of the discard
    public void ACapture_HeldItsOwnStimulus_OnlyOnceTheDiscardAndEveryAverageHaveArrived(long delivered, bool honest) =>
        Assert.Equal(honest, SweepCaptureSupport.CaptureHeldItsOwnStimulus(delivered, discardOwed: 28_800, FftSize, averages: 4, hopFraction: 0.5));

    [Theory]
    [InlineData(1000.0, 1000.0, 11.7, true)]
    [InlineData(1009.0, 1000.0, 1.46, true)]    // within 1 %
    [InlineData(1011.0, 1000.0, 1.46, false)]   // over 1 % and over two bins
    [InlineData(43.0, 20.0, 11.7, true)]        // within two coarse bins -- 2.3 % is legitimate rounding there
    [InlineData(1414.2, 2000.0, 11.7, false)]   // the previous point's tone
    [InlineData(50.0, 1000.0, 11.7, false)]     // mains hum on a quiet channel
    [InlineData(double.NaN, 1000.0, 11.7, false)]
    public void ToneIsWherePlayed_ToOnePercentOrTwoBins(double measuredHz, double playedHz, double binHz, bool expected) =>
        Assert.Equal(expected, SweepCaptureSupport.ToneIsWherePlayed(measuredHz, playedHz, binHz));

    /// <summary>
    /// A flagged point does not end a sweep on its own -- its figure may be the capture fault -- but
    /// two in a row do, the threshold being what stops a DUT being driven ever harder.
    /// </summary>
    [Fact]
    public void TheStopThreshold_IgnoresOneFlaggedPoint_ButNotTwoInARow()
    {
        var tracker = new StopThresholdTracker();
        Assert.Equal(StopDecision.Continue, tracker.Observe(cleanOver: false, flaggedOver: true));
        Assert.Equal(StopDecision.Continue, tracker.Observe(cleanOver: false, flaggedOver: false));
        Assert.Equal(StopDecision.Continue, tracker.Observe(cleanOver: false, flaggedOver: true));
        Assert.Equal(StopDecision.StopOnFlagged, tracker.Observe(cleanOver: false, flaggedOver: true));

        var clean = new StopThresholdTracker();
        Assert.Equal(StopDecision.Stop, clean.Observe(cleanOver: true, flaggedOver: false));
    }

    [Fact]
    public void Describe_NamesEveryReason()
    {
        Assert.Equal("", SweepSuspect.Describe(SweepSuspect.None));
        string all = SweepSuspect.Describe(SweepSuspect.StreamBreak | SweepSuspect.ShortCapture | SweepSuspect.ToneMismatch | SweepSuspect.ToneBreak);
        Assert.Contains("dropped out part-way through the record", all);
        Assert.Contains("break in the audio stream", all);
        Assert.Contains("before its own stimulus", all);
        Assert.Contains("not the tone played", all);
    }

    /// <summary>
    /// A range step's flush keeps a discard an earlier flush booked and zeroes the frame count, so
    /// the honesty check has to be asked against what is <i>still owed</i>. Against the full
    /// stimulus discard every point the clip backstop re-captured read as short and was taken again.
    /// </summary>
    [Fact]
    public void ARangeStepFlush_ReportsTheDiscardStillOwed()
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 1024 },
        };
        pipeline.Start(sampleRateHz: 48_000, channelCount: 2);

        pipeline.Flush(discardFrames: 4096);
        Assert.Equal((0L, 4096L), pipeline.CaptureProgress);

        // 512-frame blocks: a PcmBlock returns its array to the shared pool, which only takes its own sizes.
        for (int i = 0; i < 6; i++)
            pipeline.Enqueue(Block(512)); // 3072 of the 4096 consumed

        pipeline.FlushAfterRangeStep();
        Assert.Equal((0L, 1024L), pipeline.CaptureProgress);
        Assert.Equal(4096, pipeline.LastFlushDiscardFrames);
    }

    // ---- the runners ----------------------------------------------------------------------------

    /// <summary>
    /// The regression that costs most and shows least: a check that fires on a good point takes every
    /// point twice and changes no number on screen. So an ordinary run of each kind retakes nothing
    /// and flags nothing -- with averaging on, which is where the frame arithmetic has to be right.
    /// </summary>
    [Theory]
    [InlineData("frequency", 1)]
    [InlineData("frequency", 4)]
    [InlineData("amplitude", 4)]
    [InlineData("imd", 4)]
    public async Task AnOrdinarySweep_RetakesNothingAndFlagsNothing(string kind, int averages)
    {
        var bench = await Bench.CreateAsync(new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)));

        if (kind == "imd")
        {
            await bench.Imd.StartAsync(ImdRequest(averages), CancellationToken.None);
            var status = await AwaitAsync(() => bench.Imd.Running, () => bench.Imd.Status);
            Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
            Assert.Equal(0, bench.Imd.RetakesLastRun);
            Assert.All(status.Points, p => Assert.Equal(SweepSuspect.None, p.Suspect));
            Assert.Equal(0, status.PointsWithoutReading);
            return;
        }

        var request = kind == "amplitude" ? AmplitudeRequest(averages) : FrequencyRequest(averages);
        await bench.Thd.StartAsync(request, CancellationToken.None);
        var thd = await AwaitAsync(() => bench.Thd.Running, () => bench.Thd.Status);
        Assert.True(thd.Phase == ThdSweepPhase.Finished, thd.Error);
        Assert.Equal(0, bench.Thd.RetakesLastRun);
        Assert.All(thd.Points, p => Assert.Equal(SweepSuspect.None, p.Suspect));
        Assert.Equal(0, thd.PointsWithoutReading);
    }

    [Fact]
    public async Task APointCapturedAcrossADroppedChunk_IsRetakenOnce_AndComesBackClean()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { DropDuringConfigure = { 2 } };
        var bench = await Bench.CreateAsync(device);

        var started = await bench.Thd.StartAsync(FrequencyRequest(1), CancellationToken.None);
        var status = await AwaitAsync(() => bench.Thd.Running, () => bench.Thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal(1, bench.Thd.RetakesLastRun);
        Assert.Equal(started.PointCount + 1, device.VoicedConfigures);
        Assert.Equal(started.PointCount, status.Points.Count); // replaced, not added
        Assert.All(status.Points, p => Assert.Equal(SweepSuspect.None, p.Suspect));
    }

    [Fact]
    public async Task APointThatDropsOnItsRetakeToo_IsKeptAndFlagged()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { DropDuringConfigure = { 2, 3 } };
        var bench = await Bench.CreateAsync(device);

        var started = await bench.Thd.StartAsync(FrequencyRequest(1), CancellationToken.None);
        var status = await AwaitAsync(() => bench.Thd.Running, () => bench.Thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal(started.PointCount, status.Points.Count);
        var flagged = Assert.Single(status.Points, p => p.Suspect != SweepSuspect.None);
        Assert.Equal(SweepSuspect.StreamBreak, flagged.Suspect & SweepSuspect.StreamBreak);
        Assert.Equal(status.Points[1].FreqHz, flagged.FreqHz);
    }

    /// <summary>
    /// The stepped response's 2026-11-14 fault, in the shape a sweep would meet it: the record holds
    /// the previous point's tone. Every figure computed off it is plausible; the fundamental found is
    /// the one thing that says it is wrong.
    /// </summary>
    [Fact]
    public async Task APointWhoseToneNeverArrived_IsFlaggedAsAToneMismatch()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { PlayPreviousOnConfigure = { 3, 4 } };
        var bench = await Bench.CreateAsync(device);

        await bench.Thd.StartAsync(FrequencyRequest(1), CancellationToken.None);
        var status = await AwaitAsync(() => bench.Thd.Running, () => bench.Thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal(1, bench.Thd.RetakesLastRun);
        var flagged = Assert.Single(status.Points, p => p.Suspect != SweepSuspect.None);
        Assert.Equal(SweepSuspect.ToneMismatch, flagged.Suspect);
        Assert.NotEqual(flagged.FreqHz, flagged.MeasuredFreqHz, 0);
    }

    /// <summary>
    /// A channel with nothing on it reads no tone at every point. One retake is right -- the first
    /// time it could be a glitch -- but after that the channel is known, and retaking every point
    /// would double a sweep for a cable somebody forgot.
    /// </summary>
    [Fact]
    public async Task AChannelWithNoTone_CostsOneRetakeForTheWholeSweep()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { SilenceRight = true };
        var bench = await Bench.CreateAsync(device);

        var request = FrequencyRequest(1) with { ProcessLeft = false, ProcessRight = true };
        var started = await bench.Thd.StartAsync(request, CancellationToken.None);
        var status = await AwaitAsync(() => bench.Thd.Running, () => bench.Thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal(1, bench.Thd.RetakesLastRun);
        Assert.Equal(started.PointCount + 1, device.VoicedConfigures);

        // Every point either has no reading -- counted -- or read something that is not the tone.
        Assert.All(status.Points, p => Assert.Equal(SweepSuspect.ToneMismatch, p.Suspect & SweepSuspect.ToneMismatch));
        Assert.Equal(started.PointCount, status.Points.Count + status.PointsWithoutReading);
    }

    /// <summary>
    /// A tone that drops out inside the record and comes back in its old phase moves no counter --
    /// the split bench's M4, 2026-12-19. The record says so itself, and the point is retaken.
    /// </summary>
    [Fact]
    public async Task APointWhoseToneDroppedOut_IsRetakenOnce_AndComesBackClean()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { MuteDuringConfigure = { 2 } };
        var bench = await Bench.CreateAsync(device);

        var started = await bench.Thd.StartAsync(FrequencyRequest(1), CancellationToken.None);
        var status = await AwaitAsync(() => bench.Thd.Running, () => bench.Thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal(1, bench.Thd.RetakesLastRun);
        Assert.Equal(started.PointCount + 1, device.VoicedConfigures);
        Assert.Equal(started.PointCount, status.Points.Count);
        Assert.All(status.Points, p => Assert.Equal(SweepSuspect.None, p.Suspect));
    }

    [Fact]
    public async Task APointWhoseToneDropsOutOnItsRetakeToo_IsKeptAndFlagged()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { MuteDuringConfigure = { 2, 3 } };
        var bench = await Bench.CreateAsync(device);

        await bench.Thd.StartAsync(AmplitudeRequest(1), CancellationToken.None);
        var status = await AwaitAsync(() => bench.Thd.Running, () => bench.Thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal(1, bench.Thd.RetakesLastRun);
        var flagged = Assert.Single(status.Points, p => p.Suspect != SweepSuspect.None);
        Assert.Equal(SweepSuspect.ToneBreak, flagged.Suspect);
    }

    /// <summary>
    /// A DUT whose output really does move within every record -- here the tone drops out at every
    /// point -- costs one retake for the run, not one per point, by the no-tone latch's reasoning.
    /// </summary>
    [Fact]
    public async Task AToneThatBreaksAtEveryPoint_CostsOneRetakeForTheWholeSweep()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1));
        for (int k = 1; k <= 40; k++)
            device.MuteDuringConfigure.Add(k);
        var bench = await Bench.CreateAsync(device);

        var started = await bench.Thd.StartAsync(AmplitudeRequest(1), CancellationToken.None);
        var status = await AwaitAsync(() => bench.Thd.Running, () => bench.Thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal(1, bench.Thd.RetakesLastRun);
        Assert.Equal(started.PointCount, status.Points.Count);
        Assert.All(status.Points, p => Assert.Equal(SweepSuspect.ToneBreak, p.Suspect));
    }

    /// <summary>An IMD stimulus is two tones, which beat: it is never judged, so a dropout there is not this check's to find.</summary>
    [Fact]
    public async Task AnImdPoint_IsNeverJudgedForAToneBreak()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { MuteDuringConfigure = { 2 } };
        var bench = await Bench.CreateAsync(device);

        await bench.Imd.StartAsync(ImdRequest(1), CancellationToken.None);
        var status = await AwaitAsync(() => bench.Imd.Running, () => bench.Imd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.All(status.Points, p => Assert.Equal(0, p.Suspect & SweepSuspect.ToneBreak));
    }

    [Fact]
    public async Task AnImdPointCapturedAcrossADroppedChunk_IsRetakenOnce()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { DropDuringConfigure = { 2 } };
        var bench = await Bench.CreateAsync(device);

        var started = await bench.Imd.StartAsync(ImdRequest(1), CancellationToken.None);
        var status = await AwaitAsync(() => bench.Imd.Running, () => bench.Imd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal(1, bench.Imd.RetakesLastRun);
        Assert.Equal(started.PointCount, status.Points.Count);
        Assert.All(status.Points, p => Assert.Equal(SweepSuspect.None, p.Suspect));
    }

    // ---- harness --------------------------------------------------------------------------------

    private static ThdSweepRequest FrequencyRequest(int averages) =>
        new(1000.0, 4000.0, 2, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 8.0,
            ProcessLeft: true, ProcessRight: false,
            FftSize, WindowType.Hann, AverageCount: averages, SampleRateHz, MeasureNoiseFloor: true);

    private static ThdSweepRequest AmplitudeRequest(int averages) =>
        new(StartFreqHz: 1000.0, EndFreqHz: 1000.0, StepsPerOctave: 1,
            LevelMode: ThdSweepLevelMode.GeneratorVoltage, LevelValue: 0.0, LevelUnit: ThdSweepLevelUnit.Dbv, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false,
            FftSize: FftSize, Window: WindowType.Hann, AverageCount: averages, SampleRateHz: SampleRateHz,
            MeasureNoiseFloor: true, AdaptiveResolution: false,
            Axis: SweepAxis.Amplitude, FixedFreqHz: 1000.0, StartAmplitudeVolt: 0.05, EndAmplitudeVolt: 0.4);

    private static ImdSweepRequest ImdRequest(int averages) =>
        new(IntermodulationPreset.Custom, 11 * SampleRateHz / FftSize, 601 * SampleRateHz / FftSize, 4.0,
            IntermodulationMethod.Smpte, 5, StartLevelVolt: 0.05, EndLevelVolt: 0.4, StepsPerOctave: 1, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false, AverageCount: averages, MeasureNoiseFloor: true,
            FftSize: FftSize, SampleRateHz: SampleRateHz);

    private sealed record Bench(ThdSweepRunner Thd, ImdSweepRunner Imd)
    {
        public static async Task<Bench> CreateAsync(IAnalyzerDevice device)
        {
            var hub = new SpectrumBroadcastHub();
            var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
            {
                Options = new SpectrumPipelineOptions { FftSize = FftSize, TargetFrameRateHz = 100, DisplayColumns = 200 },
            };
            var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
            await session.ConnectAsync(CancellationToken.None);

            return new Bench(
                new ThdSweepRunner(session, pipeline, hub, NullLogger<ThdSweepRunner>.Instance),
                new ImdSweepRunner(session, pipeline, hub, NullLogger<ImdSweepRunner>.Instance));
        }
    }

    private static async Task<T> AwaitAsync<T>(Func<bool> running, Func<T> status)
    {
        var deadline = DateTime.UtcNow.AddSeconds(90);
        while (running())
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException("The sweep did not finish within 90 s.");
            await Task.Delay(25);
        }

        return status();
    }

    private static PcmBlock Block(int frames)
    {
        float[] samples = new float[frames * 2];
        return new PcmBlock(samples, samples.Length, sampleRateHz: 48_000, channelCount: 2, sequenceNumber: 0, timestampTicks: 0);
    }
}
