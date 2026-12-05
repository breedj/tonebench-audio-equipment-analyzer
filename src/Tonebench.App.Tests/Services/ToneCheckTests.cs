using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The stepped kinds' tone check: no stepped run looked for the tone it played, so with the DUT
/// unplugged a run in Generator voltage mode drew a smooth, plausible curve of the analyzer's own
/// noise floor. A point with no tone above the floor around its bin is now retaken once, named on the
/// warning line, and -- where the judged input is never a filter's output -- a run whose first three
/// points have none stops.
/// </summary>
public class ToneCheckTests
{
    // ---------------------------------------------------------------- the judge

    private const int N = 16384;

    private static readonly WindowSums HannSums = new(N / 2.0, 3.0 * N / 8.0, N);

    private static SpectrumSnapshot Snapshot(double[] dbv, StreamChannel channel = StreamChannel.Left) =>
        new(channel, 1, DateTimeOffset.UtcNow, 48_000.0, 48_000.0 / N, N, WindowType.Hann, HannSums, dbv, null);

    private static double[] Flat(double dbv) => Enumerable.Repeat(dbv, N / 2 + 1).ToArray();

    [Theory]
    [InlineData(-105.0, true)]
    [InlineData(-110.0, true)]
    [InlineData(-112.0, false)]
    [InlineData(-120.0, false)]
    public void ATone_IsThere_WhenItsBinIsTenDecibelsAboveTheFloorAroundIt(double toneDbv, bool present)
    {
        var dbv = Flat(-120.0);
        dbv[1000] = toneDbv;

        Assert.Equal(present, SteppedCaptureSupport.ToneIsPresent([Snapshot(dbv)], StreamChannel.Left, 1000));
    }

    [Fact]
    public void TheFloor_IsAMedian_SoHumLinesBesideTheToneCannotHideIt()
    {
        var dbv = Flat(-120.0);
        dbv[1000] = -100.0;
        foreach (int k in new[] { 980, 985, 990, 1010, 1015, 1020 })
            dbv[k] = -40.0;

        Assert.Equal(-120.0, SteppedCaptureSupport.LocalFloorDbv(Snapshot(dbv), 1000));
        Assert.True(SteppedCaptureSupport.ToneIsPresent([Snapshot(dbv)], StreamChannel.Left, 1000));
    }

    [Fact]
    public void TheMainLobe_IsNotPartOfTheFloor()
    {
        // Hann: ENBW 1.5 bins, so the claim is three bins either side.
        var dbv = Flat(-120.0);
        dbv[1000] = -20.0;
        dbv[999] = dbv[1001] = -26.0;
        dbv[998] = dbv[1002] = -40.0;
        dbv[997] = dbv[1003] = -60.0;

        Assert.Equal(-120.0, SteppedCaptureSupport.LocalFloorDbv(Snapshot(dbv), 1000));
    }

    [Fact]
    public void DigitalSilence_HasNoTone()
    {
        Assert.False(SteppedCaptureSupport.ToneIsPresent([Snapshot(Flat(double.NegativeInfinity))], StreamChannel.Left, 1000));
    }

    [Fact]
    public void AToneOnDigitalSilence_IsThere()
    {
        var dbv = Flat(double.NegativeInfinity);
        dbv[1000] = -60.0;

        Assert.True(SteppedCaptureSupport.ToneIsPresent([Snapshot(dbv)], StreamChannel.Left, 1000));
    }

    [Fact]
    public void WhereItCannotJudge_ItSaysTheToneIsThere()
    {
        var silent = Snapshot(Flat(double.NegativeInfinity));

        Assert.True(SteppedCaptureSupport.ToneIsPresent([silent], StreamChannel.Right, 1000));
        Assert.True(SteppedCaptureSupport.ToneIsPresent([], StreamChannel.Left, 1000));
        Assert.True(SteppedCaptureSupport.ToneIsPresent([silent], StreamChannel.Left, 0));
        Assert.True(SteppedCaptureSupport.ToneIsPresent([silent], StreamChannel.Left, N));
    }

    /// <summary>
    /// A record of noise and nothing else, as an unplugged DUT gives: a bin of noise reaches ten
    /// decibels over its neighbours' median about one time in a thousand, so three in a row -- what
    /// stops a run -- is out of reach, and an unplugged DUT is never read as a connected one for long.
    /// </summary>
    [Fact]
    public void NoiseAlone_IsAlmostNeverATone()
    {
        var random = new Random(1);
        var dbv = new double[N / 2 + 1];
        for (int k = 0; k < dbv.Length; k++)
        {
            double re = Gaussian(random), im = Gaussian(random);
            dbv[k] = 10.0 * Math.Log10(re * re + im * im) - 130.0;
        }

        var bins = Enumerable.Range(0, 400).Select(i => 50 + i * 20).ToArray();
        int falsePresent = bins.Count(b => SteppedCaptureSupport.ToneIsPresent([Snapshot(dbv)], StreamChannel.Left, b));

        Assert.True(falsePresent <= 4, $"{falsePresent} of {bins.Length} bins of noise were read as a tone");
    }

    private static double Gaussian(Random random) =>
        Math.Sqrt(-2.0 * Math.Log(1.0 - random.NextDouble())) * Math.Cos(2.0 * Math.PI * random.NextDouble());

    // ---------------------------------------------------------------- the watch and the warning

    [Fact]
    public void AMissingTone_IsRetakenOnlyWhenThePointBeforeHadOne()
    {
        var watch = new ToneWatch(StreamChannel.Left, stopsTheRun: false);

        Assert.True(watch.At(10).Retake);
        watch.Record(1000.0, SweepSuspect.NoTone);
        Assert.False(watch.At(11).Retake);
        watch.Record(1260.0, SweepSuspect.NoTone);
        Assert.False(watch.At(12).Retake);
        watch.Record(1590.0, SweepSuspect.None);
        Assert.True(watch.At(13).Retake);
    }

    [Fact]
    public void ARunThatStopsOnIt_StopsAtItsThirdLeadingTonelessPoint_NamingThem()
    {
        var watch = new ToneWatch(StreamChannel.Right, stopsTheRun: true);
        watch.Record(1000.0, SweepSuspect.NoTone);
        watch.Record(1260.0, SweepSuspect.NoTone);

        var ex = Assert.Throws<InvalidOperationException>(() => watch.Record(1590.0, SweepSuspect.NoTone));
        Assert.Equal(
            "No tone was found above the noise floor on the right input at the first 3 points (1 kHz, 1.26 kHz, 1.59 kHz). "
                + "Is the DUT connected and switched on?",
            ex.Message);
    }

    [Fact]
    public void ARunThatMostlyFoundItsTone_DoesNotStopOnAFewPointsWithout()
    {
        var watch = new ToneWatch(StreamChannel.Left, stopsTheRun: true);
        for (int i = 0; i < 4; i++)
            watch.Record(1000.0 + i, SweepSuspect.None);
        for (int i = 0; i < 4; i++)
            watch.Record(2000.0 + i, SweepSuspect.NoTone);
    }

    /// <summary>
    /// An unplugged input still carries hum, and a point on a mains harmonic reads it as the tone:
    /// 100 Hz, the first point of the impedance screen's default grid. Under "the first three points"
    /// that one point kept the run going to the end.
    /// </summary>
    [Fact]
    public void AHumLineReadAsTheToneAtOnePoint_DoesNotKeepAnUnpluggedRunGoing()
    {
        var watch = new ToneWatch(StreamChannel.Left, stopsTheRun: true);
        watch.Record(100.0, SweepSuspect.None);
        watch.Record(200.0, SweepSuspect.NoTone);
        watch.Record(400.0, SweepSuspect.NoTone);

        var ex = Assert.Throws<InvalidOperationException>(() => watch.Record(800.0, SweepSuspect.NoTone));
        Assert.StartsWith(
            "No tone was found above the noise floor on the left input at 3 of the first 4 points (200 Hz, 400 Hz, 800 Hz).",
            ex.Message);
    }

    [Fact]
    public void ARunThatDoesNotStopOnIt_GoesOnPastAnyNumberOfTonelessPoints()
    {
        var watch = new ToneWatch(StreamChannel.Left, stopsTheRun: false);
        for (int i = 0; i < 6; i++)
            watch.Record(20.0 + i, SweepSuspect.NoTone);
    }

    [Fact]
    public void TonelessPoints_GetASentenceOfTheirOwn_NotTheRetakenOne()
    {
        string one = SteppedCaptureSupport.FlaggedPointsWarning([(1260.0, SweepSuspect.NoTone)])!;
        Assert.Equal(
            "No tone was found above the noise floor on the left input at 1.26 kHz, so that reading is the floor rather than "
                + "the DUT's output: either the DUT is not connected, or its response there is below the floor.",
            one);

        string both = SteppedCaptureSupport.FlaggedPointsWarning(
            [(1000.0, SweepSuspect.StreamBreak | SweepSuspect.NoTone), (2000.0, SweepSuspect.NoTone)],
            "L→R", toneChannel: StreamChannel.Right)!;
        Assert.Contains("In the L→R pass, the point at 1 kHz was retaken and is still not trustworthy: captured across a break in the audio stream.", both);
        Assert.Contains("In the L→R pass, no tone was found above the noise floor on the right input at 1 kHz, 2 kHz, so those readings", both);
        Assert.DoesNotContain("no tone found", both);
    }

    // ---------------------------------------------------------------- the runners

    /// <summary>The simulator with its noise and hum on, so a missing tone is judged against a real floor.</summary>
    private static SweepFaultDevice NoisyDevice(SimulatedDutModel model = SimulatedDutModel.StraightWire)
    {
        var inner = new SimulatedDevice(randomSeed: 1);
        inner.SignalProfile = inner.SignalProfile with { Dut = model, HarmonicsEnabled = false, NoiseEnabled = true, HumEnabled = true };
        return new SweepFaultDevice(inner) { AutoRangeEnabled = false };
    }

    private static async Task<(DeviceSessionService Session, SpectrumPipeline Pipeline, SpectrumBroadcastHub Hub)> SessionAsync(IAnalyzerDevice device)
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (session, pipeline, hub);
    }

    private static async Task<T> AwaitAsync<T>(Func<bool> running, Func<T> status, int timeoutSeconds = 180)
    {
        var deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
        while (running())
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException($"The run did not finish within {timeoutSeconds} s.");
            await Task.Delay(25);
        }

        return status();
    }

    private static SteppedResponseRequest SteppedRequest(double startHz = 1000.0, double endHz = 8000.0, int stepsPerOctave = 2) =>
        new(startHz, endHz, stepsPerOctave, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 8.0,
            GenerateLeft: true, GenerateRight: false, 16384, WindowType.Hann, 1, 48_000.0,
            AdaptiveResolution: true, RightChannelIsReference: false);

    private static async Task<FrequencyResponseStatus> RunSteppedAsync(SweepFaultDevice device, SteppedResponseRequest? request = null)
    {
        var (session, pipeline, hub) = await SessionAsync(device);
        var runner = new SteppedResponseRunner(session, pipeline, hub, NullLogger<SteppedResponseRunner>.Instance);
        await runner.StartAsync(request ?? SteppedRequest(), CancellationToken.None);
        return await AwaitAsync(() => runner.Running, () => runner.Status);
    }

    [Fact]
    public async Task ASteppedResponseIntoNothing_GoesOn_NamesEveryPoint_AndRetakesOnlyTheFirst()
    {
        var ordinary = NoisyDevice();
        var ordinaryStatus = await RunSteppedAsync(ordinary);
        Assert.True(ordinaryStatus.Phase == FrequencyResponsePhase.Finished, ordinaryStatus.Error);
        Assert.Null(ordinaryStatus.Warning);

        var unplugged = NoisyDevice();
        unplugged.SilenceLeftOnAll = true;
        var status = await RunSteppedAsync(unplugged);

        // A high-pass whose sweep starts in its stopband reads like this too, so the run goes on.
        Assert.True(status.Phase == FrequencyResponsePhase.Finished, status.Error);
        Assert.Equal(status.PointCount, status.PointsMeasured);
        Assert.NotNull(status.Warning);
        Assert.StartsWith("No tone was found above the noise floor on the left input at 996.1 Hz, 1.42 kHz, 1.99 kHz", status.Warning);
        Assert.Equal(ordinary.VoicedConfigures + 1, unplugged.VoicedConfigures);
    }

    [Fact]
    public async Task ASteppedPointWhoseToneWasMissingOnce_IsRetaken_AndTheRetakeCuresIt()
    {
        var ordinary = NoisyDevice();
        var ordinaryStatus = await RunSteppedAsync(ordinary);
        int beforeTheFirstPoint = ordinary.VoicedConfigures - ordinaryStatus.PointCount;

        // The second point's first attempt plays nothing; its retake plays the tone.
        var device = NoisyDevice();
        device.SilenceLeftOnConfigures.Add(beforeTheFirstPoint + 2);
        var status = await RunSteppedAsync(device);

        Assert.True(status.Phase == FrequencyResponsePhase.Finished, status.Error);
        Assert.Null(status.Warning);
        Assert.Equal(ordinary.VoicedConfigures + 1, device.VoicedConfigures);
    }

    [Fact]
    public async Task ACrosstalkRunIntoNothing_StopsAtItsFirstThreePoints()
    {
        var device = NoisyDevice();
        device.SilenceLeftOnAll = true;
        var (session, pipeline, hub) = await SessionAsync(device);
        var runner = new CrosstalkRunner(session, pipeline, hub, NullLogger<CrosstalkRunner>.Instance);

        await runner.StartAsync(
            new CrosstalkRequest(1000.0, 8000.0, 2, CrosstalkDirection.LeftToRight, ThdSweepLevelMode.GeneratorVoltage, -20.0,
                ThdSweepLevelUnit.Dbv, 8.0, 16384, WindowType.Hann, 1, 48_000.0, true),
            CancellationToken.None);
        var status = await AwaitAsync(() => runner.Running, () => runner.Status);

        Assert.True(status.Phase == FrequencyResponsePhase.Failed, status.Error);
        Assert.StartsWith(
            "No tone was found above the noise floor on the left input at the first 3 points (996.1 Hz, 1.42 kHz, ",
            status.Error);
        Assert.EndsWith("Is the DUT connected and switched on?", status.Error);
    }

    [Fact]
    public async Task AnOutputImpedanceRunIntoNothing_StopsInItsFirstPass()
    {
        var device = NoisyDevice();
        device.SilenceLeftOnAll = true;
        var (session, pipeline, hub) = await SessionAsync(device);
        var runner = new OutputImpedanceRunner(session, pipeline, hub, NullLogger<OutputImpedanceRunner>.Instance);

        await runner.StartAsync(
            new OutputImpedanceRequest(1000.0, 8000.0, 2, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 8.0, null, 8.0,
                false, 16384, WindowType.Hann, 1, 48_000.0, true),
            CancellationToken.None);
        var status = await AwaitAsync(() => runner.Running, () => runner.Status);

        Assert.True(status.Phase == FrequencyResponsePhase.Failed, status.Error);
        Assert.StartsWith("No tone was found above the noise floor on the left input at the first 3 points", status.Error);
        Assert.Equal(0, status.PassesCompleted);
    }

    [Fact]
    public async Task ASteppedImpedanceRunWhoseFixtureHearsNothing_StopsAtItsFirstThreePoints()
    {
        // Both outputs: the fixture's reference side is fed by the generator whichever it is wired to.
        var device = NoisyDevice(SimulatedDutModel.ImpedanceResistive);
        device.SilenceLeftOnAll = true;
        device.SilenceRight = true;
        var (session, pipeline, hub) = await SessionAsync(device);
        var runner = new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance);

        var request = new ImpedanceRequest(ImpedanceMethod.ReferenceResistor, ImpedanceStimulus.SteppedSine, SimulatedImpedanceFixture.ReferenceOhms,
            RightChannelIsReference: false, 24_000.0, ResolutionMultiplier: 1, LevelValue: -20.0, LevelUnit: ThdSweepLevelUnit.Dbv,
            0, 1, false, 10.0, ImpedanceCalTarget.None, ImpedanceCableMode.None, FixedCableOhms: 0.0, FixedCableMillihenry: 0.0,
            AnalyzerInputOhms: null, ApplySweepGate: false, null, null)
        {
            StartFreqHz = 100.0,
            EndFreqHz = 10_000.0,
            StepsPerOctave = 1,
            AdaptiveResolution = true,
        };
        await runner.StartAsync(request, CancellationToken.None);
        var status = await AwaitAsync(() => runner.Running, () => runner.Status);

        Assert.True(status.Phase == FrequencyResponsePhase.Failed, status.Error);
        // 100 Hz is a mains harmonic, and the simulator's hum is read there as the tone.
        Assert.StartsWith("No tone was found above the noise floor on the left input at 3 of the first 4 points", status.Error);
    }

    /// <summary>
    /// The regression this check must never become: a point with a tone judged as having none costs a
    /// retake and a false line on the warning. Every DUT model a stepped response is run against, with
    /// the simulator's noise and hum on, over the audio band.
    ///
    /// <para>The three fifth-order low-passes at 2 kHz are about 100 dB down at 20 kHz, which at a
    /// -20 dBV tone is the simulator's floor: that point reads the floor, and saying so is right. So
    /// for those a point at or above <paramref name="floorFromHz"/> may be named; no other may.</para>
    /// </summary>
    [Theory]
    [InlineData(SimulatedDutModel.StraightWire)]
    [InlineData(SimulatedDutModel.TubeAmplifier)]
    [InlineData(SimulatedDutModel.Loudspeaker)]
    [InlineData(SimulatedDutModel.BandpassFilter)]
    [InlineData(SimulatedDutModel.TriodeSingleEnded)]
    [InlineData(SimulatedDutModel.ClassAbCrossover)]
    [InlineData(SimulatedDutModel.SolidStateClipping)]
    [InlineData(SimulatedDutModel.TransformerCoreSaturation)]
    [InlineData(SimulatedDutModel.PhonoRiaa)]
    [InlineData(SimulatedDutModel.DigitalProcessor)]
    [InlineData(SimulatedDutModel.ButterworthLowPass, 16_000.0)]
    [InlineData(SimulatedDutModel.ChebyshevLowPass, 16_000.0)]
    [InlineData(SimulatedDutModel.BesselLowPass, 16_000.0)]
    [InlineData(SimulatedDutModel.EllipticLowPass)]
    [InlineData(SimulatedDutModel.FirstOrderLowPass)]
    [InlineData(SimulatedDutModel.SecondOrderLowPass)]
    [InlineData(SimulatedDutModel.SlewRateLimited)]
    [InlineData(SimulatedDutModel.QuantisedOutput)]
    [InlineData(SimulatedDutModel.Compressor)]
    [InlineData(SimulatedDutModel.SampleAndHold)]
    public async Task AnOrdinarySteppedResponse_FindsItsToneAtEveryPoint(SimulatedDutModel model, double? floorFromHz = null)
    {
        var status = await RunSteppedAsync(NoisyDevice(model), SteppedRequest(20.0, 20_000.0, 1));

        Assert.True(status.Phase == FrequencyResponsePhase.Finished, status.Error);
        Assert.DoesNotContain("retaken", status.Warning ?? "");
        if (floorFromHz is null)
        {
            Assert.DoesNotContain("No tone", status.Warning ?? "");
            return;
        }

        // Only the top of the band, where the stopband is the floor.
        if (status.Warning is { } warning)
            Assert.StartsWith("No tone was found above the noise floor on the left input at 20.02 kHz, so that reading", warning);
    }
}
