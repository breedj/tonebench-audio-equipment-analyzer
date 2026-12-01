using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The oscilloscope runner against the simulator: that it takes the session, catches what it was
/// pointed at, hands the pipeline back, and parks its record under the measurement it belongs to.
/// </summary>
public class OscilloscopeRunnerTests
{
    private const double SampleRateHz = 48_000.0;

    private sealed class Bench
    {
        public required SimulatedDevice Device { get; init; }
        public required SpectrumPipeline Pipeline { get; init; }
        public required DeviceSessionService Session { get; init; }
        public required ScopeTriggerEngine Engine { get; init; }
        public required OscilloscopeRunner Runner { get; init; }
    }

    private static async Task<Bench> NewBenchAsync()
    {
        var device = new SimulatedDevice();
        var engine = new ScopeTriggerEngine(new ScopeCaptureBuffer(2, 8192));
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(
            device, pipeline, new CaptureDelaySetting { Ms = 0 },
            NullLogger<DeviceSessionService>.Instance, null, engine);

        await session.ConnectAsync(CancellationToken.None);

        return new Bench
        {
            Device = device,
            Pipeline = pipeline,
            Session = session,
            Engine = engine,
            Runner = new OscilloscopeRunner(session, pipeline, engine, NullLogger<OscilloscopeRunner>.Instance),
        };
    }

    private static OscilloscopeRequest Request(
        ScopeRunMode mode = ScopeRunMode.Single,
        double recordSeconds = 0.02,
        double preTriggerFraction = 0.25,
        double levelV = 0.0,
        double sampleRateHz = SampleRateHz) =>
        new(
            sampleRateHz,
            recordSeconds,
            preTriggerFraction,
            mode,
            TriggerKind.Edge,
            TriggerSource.ChannelA,
            TriggerSlope.Rising,
            levelV,
            Generator: new GeneratorConfig(
                new ChannelGeneratorConfig(true, [new GeneratorTone(1_000.0, -6.0)]),
                new ChannelGeneratorConfig(true, [new GeneratorTone(1_000.0, -6.0)])));

    private static async Task<bool> WaitForAsync(Func<bool> condition, int timeoutMs = 10_000)
    {
        for (int waited = 0; waited < timeoutMs; waited += 20)
        {
            if (condition())
                return true;

            await Task.Delay(20);
        }

        return condition();
    }

    /// <summary>
    /// Auto forces a record when nothing crossed the level, and that record is <b>shown, flagged,
    /// and not accumulated</b>.
    ///
    /// <para>Its trigger position is arithmetic rather than an event — the record is simply placed
    /// where the timeout ended — so position i of it is no particular point on the waveform. The
    /// runner left out spliced records for exactly that reason and folded these in: an Auto run on
    /// a level the signal never reaches averaged unrelated phases toward a flat line, widened an
    /// envelope to the whole signal, and reported a rising "averages taken" beside it.</para>
    /// </summary>
    [Theory]
    [InlineData(RecordAccumulation.Average)]
    [InlineData(RecordAccumulation.Envelope)]
    public async Task AForcedRecord_IsPublishedAsItIs_AndNeverFoldedIntoTheAccumulation(RecordAccumulation accumulation)
    {
        var bench = await NewBenchAsync();
        try
        {
            // 100 V: nothing the simulator plays reaches it, so every record is the timeout's.
            var request = Request(ScopeRunMode.Auto, levelV: 100.0) with
            {
                Accumulation = accumulation,
                AverageCount = 8,
                AutoTimeoutSeconds = 0.05,
            };
            await bench.Runner.StartAsync(request, CancellationToken.None);

            Assert.True(await WaitForAsync(() => bench.Runner.Status.RecordsTaken >= 4), "Auto never forced a record");

            var status = bench.Runner.Status;
            Assert.True(status.Forced);

            // One, not four: nothing has been combined. Against the old loop this counted up.
            Assert.Equal(1, status.AveragesTaken);

            // And the record on offer is a waveform, not a band built out of unrelated captures.
            var record = bench.Runner.Record;
            Assert.NotNull(record);
            Assert.True(record!.Forced);
            Assert.False(record.IsEnvelope, "forced records were folded into an envelope");
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// Moving the trigger starts the accumulation again, as changing the record length always has.
    ///
    /// <para>Position i of a record is measured from the trigger, so a different level is a
    /// different point on the waveform at every position. An average smeared the two together
    /// until the old records aged out of its ring; an envelope never forgets, so a trigger line
    /// dragged across the waveform left the band as wide as the drag for the rest of the run.</para>
    /// </summary>
    [Fact]
    public async Task MovingTheTriggerLevel_StartsTheAverageAgain()
    {
        var bench = await NewBenchAsync();
        try
        {
            var request = Request(ScopeRunMode.Normal) with
            {
                Accumulation = RecordAccumulation.Average,
                AverageCount = 64,
            };
            await bench.Runner.StartAsync(request, CancellationToken.None);
            Assert.True(await WaitForAsync(() => bench.Runner.Status.AveragesTaken >= 6), "the average never filled");

            // A retune that moves nothing the records are placed by leaves the count alone: three
            // or four more records land in this time, and the figure only ever goes up.
            int filled = bench.Runner.Status.AveragesTaken;
            bench.Runner.Retune(request with { AutoTimeoutSeconds = 0.3 });
            await Task.Delay(300);
            Assert.True(
                bench.Runner.Status.AveragesTaken >= filled,
                "a retune that moved nothing the records are placed by restarted the average");

            // One that moves the level starts it again. The status reports the count of the record
            // on offer, so the restart shows with the first record caught at the new level -- and
            // without it the figure never falls at all, which is what this waits to see.
            int before = bench.Runner.Status.AveragesTaken;
            bench.Runner.Retune(request with { TriggerLevelV = 0.1 });
            Assert.True(
                await WaitForAsync(() => bench.Runner.Status.AveragesTaken < before, timeoutMs: 3_000),
                $"the average went on from {before} across a moved trigger level");

            // And it fills again from there, at the new level.
            Assert.True(await WaitForAsync(() => bench.Runner.Status.AveragesTaken >= 4), "the average did not refill");
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// Force trigger through the runner: a Normal run that is waiting on a level nothing reaches
    /// gets one record, flagged, and goes on waiting; a stopped scope refuses rather than silently
    /// doing nothing.
    /// </summary>
    [Fact]
    public async Task ForcingATrigger_GivesAWaitingRunOneFlaggedRecord_AndAStoppedOneARefusal()
    {
        var bench = await NewBenchAsync();
        try
        {
            Assert.Throws<InvalidOperationException>(() => bench.Runner.ForceTrigger());

            await bench.Runner.StartAsync(Request(ScopeRunMode.Normal, levelV: 100.0), CancellationToken.None);
            await Task.Delay(400);
            Assert.Equal(0, bench.Runner.Status.RecordsTaken);

            Assert.True(bench.Runner.ForceTrigger());
            Assert.True(await WaitForAsync(() => bench.Runner.Status.RecordsTaken == 1), "the forced record never arrived");

            var status = bench.Runner.Status;
            Assert.True(status.Forced);
            Assert.True(status.HasRecord);
            // Not a trigger, so the badge's own fact stays unset.
            Assert.Null(status.MsSinceTrigger);

            // Still running, still one: the request was for a record, not for a mode.
            await Task.Delay(400);
            Assert.True(bench.Runner.Running);
            Assert.Equal(1, bench.Runner.Status.RecordsTaken);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    // -----------------------------------------------------------------------
    // What a waiting fetch rests on
    // -----------------------------------------------------------------------

    /// <summary>
    /// A wait completes the moment a record is published, and times out — as an answer, not as an
    /// exception — when nothing is.
    ///
    /// <para>This is what took the screen from eight updates a second to as many as it can draw:
    /// the browser used to ask for the status on a 120 ms timer and fetch a record when its counter
    /// had moved. One request held until there is news answers in the millisecond the record
    /// exists.</para>
    /// </summary>
    [Fact]
    public async Task AWait_CompletesWhenARecordIsPublished_AndTimesOutWhenNoneIs()
    {
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(ScopeRunMode.Normal), CancellationToken.None);
            Assert.True(await WaitForAsync(() => bench.Runner.Status.RecordsTaken >= 2));

            // A stamp that is already old answers at once...
            var seen = bench.Runner.Read(withRecord: false);
            Assert.True(await bench.Runner.WaitForChangeAsync(seen.Stamp - 1, seen.Status.RecordsTaken, TimeSpan.FromSeconds(5), CancellationToken.None));

            // ...and the current one waits for the next record, which at 48 kS/s is a block away.
            seen = bench.Runner.Read(withRecord: false);
            var clock = System.Diagnostics.Stopwatch.StartNew();
            bool changed = await bench.Runner.WaitForChangeAsync(seen.Stamp, seen.Status.RecordsTaken, TimeSpan.FromSeconds(5), CancellationToken.None);
            Assert.True(changed, "a triggering scope published nothing in five seconds");
            Assert.True(clock.Elapsed < TimeSpan.FromSeconds(2), $"the wait took {clock.ElapsedMilliseconds} ms to notice a record");

            var after = bench.Runner.Read(withRecord: true);
            Assert.True(after.Stamp > seen.Stamp);
            Assert.NotNull(after.Record);
            Assert.True(after.RecordStamp > seen.RecordStamp, "a new record was handed the stamp of the one before it");

            // And a level nothing reaches: the wait runs out and says so.
            bench.Runner.Retune(Request(ScopeRunMode.Normal, levelV: 100.0));
            await Task.Delay(300);
            seen = bench.Runner.Read(withRecord: false);
            clock.Restart();
            Assert.False(await bench.Runner.WaitForChangeAsync(seen.Stamp, seen.Status.RecordsTaken, TimeSpan.FromMilliseconds(150), CancellationToken.None));
            Assert.InRange(clock.ElapsedMilliseconds, 120, 1500);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// Stopping the run releases a parked wait with the final status, rather than leaving the
    /// screen to find out at its next timeout.
    /// </summary>
    [Fact]
    public async Task StoppingTheRun_ReleasesAWaitAtOnce()
    {
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(ScopeRunMode.Normal, levelV: 100.0), CancellationToken.None);
            await Task.Delay(200);

            var seen = bench.Runner.Read(withRecord: false);
            var wait = bench.Runner.WaitForChangeAsync(seen.Stamp, seen.Status.RecordsTaken, TimeSpan.FromSeconds(30), CancellationToken.None);
            await Task.Delay(100);
            Assert.False(wait.IsCompleted, "nothing had changed and the wait returned anyway");

            await bench.Runner.CancelAsync();

            Assert.True(await wait.WaitAsync(TimeSpan.FromSeconds(5)));
            Assert.Equal(FrequencyResponsePhase.Cancelled, bench.Runner.Read(withRecord: false).Status.Phase);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// The stamp a client hands back counts every change and <b>never restarts</b>, which is the
    /// whole reason it exists beside the record counter: that one goes back to zero on a start and
    /// a clear, so "anything newer than 12?" would be answered "no" for the first twelve records of
    /// the next run.
    /// </summary>
    [Fact]
    public async Task TheStamp_GoesOnCounting_WhereTheRecordCounterStartsAgain()
    {
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(), CancellationToken.None);
            Assert.True(await WaitForAsync(() => !bench.Runner.Running));
            var first = bench.Runner.Read(withRecord: false);
            Assert.Equal(1, first.Status.RecordsTaken);

            bench.Runner.Clear();
            var cleared = bench.Runner.Read(withRecord: false);
            Assert.Equal(0, cleared.Status.RecordsTaken);
            Assert.True(cleared.Stamp > first.Stamp);
            Assert.True(cleared.RecordStamp > first.RecordStamp, "a cleared record kept the stamp of the one it replaced");

            await bench.Runner.StartAsync(Request(), CancellationToken.None);
            Assert.True(await WaitForAsync(() => !bench.Runner.Running));
            var second = bench.Runner.Read(withRecord: false);

            // The same count as the first run, and a stamp that has only gone up.
            Assert.Equal(1, second.Status.RecordsTaken);
            Assert.True(second.Stamp > cleared.Stamp);
            Assert.True(second.RecordStamp > cleared.RecordStamp);
        }
        finally
        {
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// A change that is only about the status does not make the record a new one. A client that
    /// holds this record is told the news and not sent the picture again — which, on a scope
    /// waiting for a trigger while a knob is being turned, is every answer.
    /// </summary>
    [Fact]
    public async Task ARetune_MovesTheStamp_AndLeavesTheRecordsOwnStampAlone()
    {
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(ScopeRunMode.Normal, levelV: 100.0), CancellationToken.None);
            await Task.Delay(100);
            var before = bench.Runner.Read(withRecord: false);

            bench.Runner.Retune(Request(ScopeRunMode.Normal, levelV: 100.0) with { AutoTimeoutSeconds = 0.3 });
            var after = bench.Runner.Read(withRecord: false);

            Assert.True(after.Stamp > before.Stamp, "a retune changed the status and nothing waiting was told");
            Assert.Equal(before.RecordStamp, after.RecordStamp);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// The display path is applied once per record, however many fetches ask for it.
    ///
    /// <para>It copies the whole record per channel — 1.5 MB each at one second and 192 kS/s, on
    /// the large-object heap — and every request used to pay it: the window, the overview behind a
    /// zoom, and each cursor drag on a record that had not changed.</para>
    /// </summary>
    [Fact]
    public async Task TheDisplayPath_IsAppliedOncePerRecord()
    {
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(), CancellationToken.None);
            Assert.True(await WaitForAsync(() => !bench.Runner.Running));

            var raw = bench.Runner.Record;
            Assert.NotNull(raw);

            var first = bench.Runner.DisplayOf(raw!);
            Assert.Same(first, bench.Runner.DisplayOf(raw!));
            Assert.NotSame(raw, first);

            // A different record is a different answer, and asking for the first again is not
            // served from the entry the second replaced.
            var other = raw! with { Epoch = raw.Epoch + 1 };
            Assert.NotSame(first, bench.Runner.DisplayOf(other));
            Assert.NotSame(first, bench.Runner.DisplayOf(raw));

            // A Roll window is a new object on every read, so there is nothing to keep.
            var rolled = raw with { Rolled = true };
            Assert.NotSame(bench.Runner.DisplayOf(rolled), bench.Runner.DisplayOf(rolled));
        }
        finally
        {
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// The status says how long ago a trigger last caught a record — the fact the badge's Trig'd is
    /// read from, now that the status arrives with the record and so nearly always finds the engine
    /// re-armed. A forced record is not a trigger, and a stopped run has no "ago".
    /// </summary>
    [Fact]
    public async Task TheStatus_SaysHowLongAgoATriggerFired_AndOnlyForARealOne()
    {
        var bench = await NewBenchAsync();
        try
        {
            // Auto on a level nothing reaches: records arrive, none of them triggered.
            await bench.Runner.StartAsync(
                Request(ScopeRunMode.Auto, levelV: 100.0) with { AutoTimeoutSeconds = 0.05 }, CancellationToken.None);
            Assert.True(await WaitForAsync(() => bench.Runner.Status.RecordsTaken >= 2));
            Assert.Null(bench.Runner.Status.MsSinceTrigger);

            // The level brought back onto the signal: now there is a trigger, and it was recent.
            bench.Runner.Retune(Request(ScopeRunMode.Auto) with { AutoTimeoutSeconds = 0.05 });
            Assert.True(
                await WaitForAsync(() => bench.Runner.Status is { Forced: false, MsSinceTrigger: not null }),
                "a triggered record never set the trigger's age");
            Assert.InRange(bench.Runner.Status.MsSinceTrigger!.Value, 0.0, 2_000.0);

            await bench.Runner.CancelAsync();
            Assert.Null(bench.Runner.Status.MsSinceTrigger);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// Roll has no record to hold a stamp for and no event to wait on: every read builds a new
    /// window, and what tells a client there is one is a counter that is arithmetic on the
    /// buffer's clock. So the snapshot's record stamp is null, the "nothing new" read carries no
    /// record, and a wait is released by the counter moving.
    /// </summary>
    [Fact]
    public async Task InRoll_TheWaitFollowsTheWindowCounter_AndTheCheapReadBuildsNoWindow()
    {
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(ScopeRunMode.Roll), CancellationToken.None);
            Assert.True(await WaitForAsync(() => bench.Runner.Status.HasRecord), "Roll never had a window to offer");

            var seen = bench.Runner.Read(withRecord: false);
            Assert.Null(seen.RecordStamp);
            Assert.Null(seen.Record);

            Assert.True(
                await bench.Runner.WaitForChangeAsync(seen.Stamp, seen.Status.RecordsTaken, TimeSpan.FromSeconds(5), CancellationToken.None),
                "the roll counter moved and a wait on it was not released");

            var window = bench.Runner.Read(withRecord: true);
            Assert.NotNull(window.Record);
            Assert.True(window.Record!.Rolled);

            // Stopped, the window it ended on is a record a client can hold, and not the one from
            // before the run.
            await bench.Runner.CancelAsync();
            var stopped = bench.Runner.Read(withRecord: true);
            Assert.NotNull(stopped.RecordStamp);
            Assert.NotNull(stopped.Record);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task ASingleRun_CatchesOneRecordAndFinishes()
    {
        var bench = await NewBenchAsync();
        try
        {
            var started = await bench.Runner.StartAsync(Request(), CancellationToken.None);

            Assert.Equal(SampleRateHz, started.SampleRateHz, 6);
            Assert.Equal(960, started.RecordFrames);
            Assert.Equal(240, started.PreTriggerFrames);

            Assert.True(await WaitForAsync(() => !bench.Runner.Running));

            var status = bench.Runner.Status;
            Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
            Assert.Null(status.Error);
            Assert.True(status.HasRecord);
            Assert.Equal(1, status.RecordsTaken);
            Assert.False(status.Forced);

            // The engine cannot have committed fewer than the run collected -- every collected
            // record was committed first -- so this ordering is the invariant, not the equality.
            Assert.True(
                status.RecordsCommitted >= status.RecordsTaken,
                $"committed {status.RecordsCommitted} < collected {status.RecordsTaken}");

            // The readings the status carries are the record's own, and all finite.
            Assert.NotNull(status.TriggerOffsetS);
            Assert.NotNull(status.RecordFromS);
            Assert.True(status.RecordFromS < 0.0, "a record with pre-trigger starts before t = 0");

            var record = bench.Runner.Record;
            Assert.NotNull(record);
            Assert.Equal(960, record!.FrameCount);
            Assert.Equal(0.5, WaveformMeasure.Measure(record.Channels[0]).AcRmsV, 2);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// A run that ends leaves nothing playing — the rule every other runner follows, and the one
    /// this one did not.
    ///
    /// <para>Reported from a bench 2026-11-27: "when I play a sine wave and the scope is running it
    /// keeps playing after I stop the scope capture". The Stop button's own tooltip has said
    /// <i>"Stops the run and silences the generator"</i> since it was written, and
    /// <c>ThdSweepRunner</c> states the reason in as many words — a run that threw must not leave a
    /// tone playing into someone's amplifier.</para>
    ///
    /// <para>Both endings, because they are different code paths through the same
    /// <c>finally</c>: a Single that finishes on its own, and a Normal run cancelled while it is
    /// still waiting for a trigger that is never going to come.</para>
    /// </summary>
    [Fact]
    public async Task ARunThatEnds_SilencesTheGenerator()
    {
        var bench = await NewBenchAsync();
        try
        {
            // Cancelled first, because it is the half that can be seen playing: a level nothing
            // reaches leaves the run armed for as long as it is left, so the generator is
            // demonstrably on before Stop and demonstrably off after it. StartAsync returns once
            // the run has STARTED -- the stimulus is configured on its own task -- hence the wait.
            await bench.Runner.StartAsync(
                Request(mode: ScopeRunMode.Normal, levelV: 50.0), CancellationToken.None);
            Assert.True(
                await WaitForAsync(() => bench.Session.GetStatus().GeneratorLeft.Enabled),
                "the run never started playing, so this would pass against the bug");

            await bench.Runner.CancelAsync();
            Assert.False(bench.Session.GetStatus().GeneratorLeft.Enabled);
            Assert.False(bench.Session.GetStatus().GeneratorRight.Enabled);

            // And a Single, which catches its record and ends by itself -- a different path out of
            // the same finally, and the one nobody presses Stop on.
            await bench.Runner.StartAsync(Request(), CancellationToken.None);
            Assert.True(await WaitForAsync(() => !bench.Runner.Running));
            Assert.True(await WaitForAsync(() => !bench.Session.GetStatus().GeneratorLeft.Enabled));
            Assert.False(bench.Session.GetStatus().GeneratorRight.Enabled);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task TheRunIsBusyWhileItIsArmed()
    {
        // A level nothing reaches, so it stays armed. "Waiting for trigger" is a busy phase: the
        // run holds the session, the pipeline options and the input range the whole time.
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(mode: ScopeRunMode.Normal, levelV: 50.0), CancellationToken.None);

            Assert.True(await WaitForAsync(() => bench.Runner.Status.Phase == FrequencyResponsePhase.WaitingForTrigger));
            Assert.True(bench.Runner.Running);
            Assert.False(bench.Runner.Status.HasRecord);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task TheRunHandsThePipelineBackWhateverHappens()
    {
        // The SoundCardCalibrationRunner lesson: a run that leaves its own record length behind is
        // a setting the user never chose and cannot see.
        var bench = await NewBenchAsync();
        try
        {
            var before = bench.Pipeline.Options;
            await bench.Runner.StartAsync(Request(), CancellationToken.None);
            Assert.True(await WaitForAsync(() => !bench.Runner.Running));

            Assert.Equal(before.FftSize, bench.Pipeline.Options.FftSize);
            Assert.Equal(before.SingleShot, bench.Pipeline.Options.SingleShot);
            Assert.Equal(before.AverageCount, bench.Pipeline.Options.AverageCount);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task ACancelledRunSaysSo_AndStillHandsThePipelineBack()
    {
        var bench = await NewBenchAsync();
        try
        {
            var before = bench.Pipeline.Options;
            await bench.Runner.StartAsync(Request(mode: ScopeRunMode.Normal, levelV: 50.0), CancellationToken.None);
            Assert.True(await WaitForAsync(() => bench.Runner.Running));

            await bench.Runner.CancelAsync();

            Assert.Equal(FrequencyResponsePhase.Cancelled, bench.Runner.Status.Phase);
            Assert.False(bench.Runner.Running);
            Assert.Equal(before.FftSize, bench.Pipeline.Options.FftSize);
        }
        finally
        {
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task ASecondStartIsRefusedWhileOneRuns()
    {
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(mode: ScopeRunMode.Normal, levelV: 50.0), CancellationToken.None);
            Assert.True(await WaitForAsync(() => bench.Runner.Running));

            await Assert.ThrowsAsync<InvalidOperationException>(
                () => bench.Runner.StartAsync(Request(), CancellationToken.None));
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task ARateTheAnalyzerDoesNotHave_IsRefusedToTheCallerRatherThanOnTheRunTask()
    {
        // Synchronously with the request, so it is a 409 on the start rather than an exception on a
        // task nobody is awaiting -- which is a 200 followed by a run that never produces anything.
        var bench = await NewBenchAsync();
        try
        {
            var ex = await Assert.ThrowsAsync<InvalidOperationException>(
                () => bench.Runner.StartAsync(Request(sampleRateHz: 44_100.0), CancellationToken.None));
            Assert.Contains("44.1 kHz", ex.Message);

            Assert.False(bench.Runner.Running);
            Assert.Equal(FrequencyResponsePhase.Idle, bench.Runner.Status.Phase);
        }
        finally
        {
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task ARecordIsParkedUnderItsOwnMeasurement()
    {
        // Two scope measurements share this one runner, so without parking the second would show
        // the first's waveform -- and Save reads the server, so it would store it too.
        var bench = await NewBenchAsync();
        try
        {
            bench.Runner.SwitchOwner("project@1:1");
            await bench.Runner.StartAsync(Request(), CancellationToken.None);
            Assert.True(await WaitForAsync(() => !bench.Runner.Running));
            Assert.True(bench.Runner.Status.HasRecord);

            // Away to a measurement that has never run: its own slot is empty.
            var away = bench.Runner.SwitchOwner("project@1:2");
            Assert.False(away.HasRecord);
            Assert.Equal(0, away.RecordsTaken);

            // Including the capture-rate pair. Status mirrors a runner field rather than reading
            // the engine precisely so this is 0: the engine still holds the previous run's count,
            // and reporting it here would invent a gap on a measurement that has never run.
            Assert.Equal(0, away.RecordsCommitted);

            // And back: the first measurement's record is still its own.
            var back = bench.Runner.SwitchOwner("project@1:1");
            Assert.True(back.HasRecord);
            Assert.Equal(1, back.RecordsTaken);
            Assert.True(back.RecordsCommitted >= back.RecordsTaken);
            Assert.NotNull(bench.Runner.Record);
            Assert.NotNull(bench.Runner.LastRequest);
        }
        finally
        {
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task AClearedRecordStaysCleared()
    {
        // A Clear is a deliberate "throw this away" and must not be undone by switching measurement
        // and back -- which is what parking a null current does.
        var bench = await NewBenchAsync();
        try
        {
            bench.Runner.SwitchOwner("project@1:1");
            await bench.Runner.StartAsync(Request(), CancellationToken.None);
            Assert.True(await WaitForAsync(() => !bench.Runner.Running));

            bench.Runner.Clear();
            Assert.False(bench.Runner.Status.HasRecord);

            bench.Runner.SwitchOwner("project@1:2");
            Assert.False(bench.Runner.SwitchOwner("project@1:1").HasRecord);
        }
        finally
        {
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task ADestroyedMeasurementsRecordIsForgotten()
    {
        var bench = await NewBenchAsync();
        try
        {
            bench.Runner.SwitchOwner("project@1:1");
            await bench.Runner.StartAsync(Request(), CancellationToken.None);
            Assert.True(await WaitForAsync(() => !bench.Runner.Running));

            bench.Runner.ForgetOwner("project@1:1");

            Assert.False(bench.Runner.Status.HasRecord);
            Assert.Null(bench.Runner.Record);
            Assert.Equal(FrequencyResponsePhase.Idle, bench.Runner.Status.Phase);
        }
        finally
        {
            await bench.Session.ShutdownAsync();
        }
    }

    [Theory]
    [InlineData(0.0)]
    [InlineData(2.0)]
    [InlineData(-0.5)]
    public void ARecordLengthOutsideTheBounds_IsRefused(double recordSeconds)
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => Request(recordSeconds: recordSeconds).Validate());
    }

    [Fact]
    public void ATriggerOnAChannelThatIsNotBeingCaptured_IsRefused()
    {
        var request = Request() with { TriggerSource = TriggerSource.ChannelB, ProcessRight = false };

        Assert.Throws<ArgumentException>(() => request.Validate());
    }

    [Fact]
    public void NoChannelAtAll_IsRefused()
    {
        var request = Request() with { ProcessLeft = false, ProcessRight = false };

        Assert.Throws<ArgumentException>(() => request.Validate());
    }

    /// <summary>
    /// A coupling corner is bounded, and only the leg that is switched on is judged — a figure left
    /// behind by a reject that is now off is not in the path and refusing a run over it would be
    /// refusing a setting nothing reads.
    /// </summary>
    [Fact]
    public void ARejectCornerIsBounded_AndOnlyWhereItsLegIsOn()
    {
        var request = Request();

        // Off: anything at all, including nonsense, because nothing reads it.
        (request with { Reject = new ScopeTriggerReject(LfHz: 1e9, HfHz: -5.0) }).Validate();

        var ex = Assert.Throws<ArgumentOutOfRangeException>(
            () => (request with { Reject = new ScopeTriggerReject(LfReject: true, LfHz: 1e9) }).Validate());
        Assert.Contains("LF reject", ex.Message, StringComparison.Ordinal);

        ex = Assert.Throws<ArgumentOutOfRangeException>(
            () => (request with { Reject = new ScopeTriggerReject(HfReject: true, HfHz: 0.1) }).Validate());
        Assert.Contains("HF reject", ex.Message, StringComparison.Ordinal);

        // And inside the bounds it is accepted.
        (request with { Reject = new ScopeTriggerReject(true, 100.0, true, 20_000.0) }).Validate();
    }

    /// <summary>
    /// Both legs on with the high-pass above the low-pass is a band-<i>stop</i>, which leaves the
    /// scanner nothing but what is outside the gap — a trigger on noise, and silent without this.
    /// </summary>
    [Fact]
    public void BothRejectsTogetherMustLeaveABand()
    {
        var request = Request();

        var ex = Assert.Throws<ArgumentException>(
            () => (request with { Reject = new ScopeTriggerReject(true, 10_000.0, true, 1_000.0) }).Validate());
        Assert.Contains("no band", ex.Message, StringComparison.OrdinalIgnoreCase);

        // Equal corners are the same fault: a one-pole pair meeting at a point passes nothing.
        Assert.Throws<ArgumentException>(
            () => (request with { Reject = new ScopeTriggerReject(true, 1_000.0, true, 1_000.0) }).Validate());

        (request with { Reject = new ScopeTriggerReject(true, 1_000.0, true, 10_000.0) }).Validate();
    }

    /// <summary>
    /// The coupling is <b>not</b> refused alongside the stimulus source, although that source reads
    /// no samples: the setting belongs to the capture rather than to the source, so a reader who
    /// switches source does not have to switch the reject off and on again. The engine simply
    /// builds no filter for one.
    /// </summary>
    [Fact]
    public void TheCouplingIsNotRefusedUnderTheStimulusSource()
    {
        var request = Request() with
        {
            TriggerSource = TriggerSource.Stimulus,
            Reject = new ScopeTriggerReject(LfReject: true, LfHz: 100.0),
            Generator = new GeneratorConfig(
                new ChannelGeneratorConfig(true, [])
                {
                    Kind = GeneratorKind.Square,
                    Wave = new PeriodicWaveSettings { FrequencyHz = 1_000.0 },
                },
                new ChannelGeneratorConfig(false, [])),
        };

        request.Validate();
    }

    [Fact]
    public void AWindowTriggerNeedsTwoDifferentLevels()
    {
        // Two equal bounds are not a narrow window -- they are no window, and nothing can ever be
        // inside one. The message names the control rather than the field.
        var request = Request() with { TriggerKind = TriggerKind.Window, TriggerLevelV = 0.5, TriggerLevelLowV = 0.5 };

        var ex = Assert.Throws<ArgumentException>(() => request.Validate());
        Assert.Contains("two levels must differ", ex.Message, StringComparison.OrdinalIgnoreCase);

        (request with { TriggerLevelLowV = -0.5 }).Validate();
    }

    [Fact]
    public void ARuntTriggerNeedsTwoDifferentThresholds_AndSaysSoInItsOwnWords()
    {
        // The same two numbers read two ways, so they are checked together -- but a runt is a pulse
        // that reaches one threshold and not the other, which is not what a band is, and a message
        // about a "window" on the runt screen would send the reader looking for a control that is
        // not there.
        var request = Request() with { TriggerKind = TriggerKind.Runt, TriggerLevelV = 0.5, TriggerLevelLowV = 0.5 };

        var ex = Assert.Throws<ArgumentException>(() => request.Validate());
        Assert.Contains("runt", ex.Message, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("window", ex.Message, StringComparison.OrdinalIgnoreCase);

        (request with { TriggerLevelLowV = -0.5 }).Validate();
    }

    [Fact]
    public void ADropoutTriggerNeedsATimeout()
    {
        // Zero would fire on every sample on which no edge happened, which is almost all of them --
        // a trigger that fires constantly while claiming to report an absence.
        var request = Request() with { TriggerKind = TriggerKind.Dropout };

        var ex = Assert.Throws<ArgumentOutOfRangeException>(() => request.Validate());
        Assert.Contains("timeout above zero", ex.Message, StringComparison.OrdinalIgnoreCase);

        (request with { DropoutSeconds = 0.05 }).Validate();
    }

    [Fact]
    public void APulseWidthTriggerNeedsAWidthCondition()
    {
        // Neither bound set means every pulse qualifies, which is an edge trigger firing on
        // trailing edges instead -- and silent if it were allowed.
        var request = Request() with { TriggerKind = TriggerKind.PulseWidth };

        var ex = Assert.Throws<ArgumentException>(() => request.Validate());
        Assert.Contains("width condition", ex.Message, StringComparison.OrdinalIgnoreCase);

        // Either bound on its own is a condition.
        (request with { PulseWidthHiSeconds = 50e-6 }).Validate();
        (request with { PulseWidthLoSeconds = 50e-6 }).Validate();
    }

    [Fact]
    public void APulseWidthRangeTheWrongWayRound_IsRefused()
    {
        var request = Request() with
        {
            TriggerKind = TriggerKind.PulseWidth,
            PulseWidthLoSeconds = 120e-6,
            PulseWidthHiSeconds = 30e-6,
        };

        Assert.Throws<ArgumentException>(() => request.Validate());
    }

    [Fact]
    public async Task APulseWidthRun_CapturesARecord()
    {
        // The seam, end to end: the width in seconds on the request has to reach the scanner as
        // frames, which happens in two places -- the runner's BuildSpec and the engine's
        // BuildScanner -- and both are private. A run that commits a record is what proves they
        // agree; a request mapped into a spec that dropped the bounds would refuse at validation or
        // fire on every crossing, and neither shows up in a unit test of either half.
        //
        // The generator plays a 1 kHz tone, so the stretch above zero is 500 us: "longer than
        // 100 us" fires mid-pulse, which is also the branch no edge trigger has.
        var bench = await NewBenchAsync();
        try
        {
            var request = Request() with
            {
                TriggerKind = TriggerKind.PulseWidth,
                PulseWidthLoSeconds = 100e-6,
            };

            await bench.Runner.StartAsync(request, CancellationToken.None);

            Assert.True(await WaitForAsync(() => !bench.Runner.Running));

            var status = bench.Runner.Status;
            Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
            Assert.Null(status.Error);
            Assert.Equal(1, status.RecordsTaken);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public void TheStimulusSourceNeedsAGeneratorWhoseRepeatIsKnown()
    {
        // A plain tone has no whole-frame period -- fs/f is a whole number only for frequencies
        // nobody types -- and rounding it would walk the trace sideways a fraction of a sample per
        // cycle. It has a crossing to trigger on instead, which the message says.
        var tone = Request() with { TriggerSource = TriggerSource.Stimulus };

        var ex = Assert.Throws<ArgumentException>(() => tone.Validate());
        Assert.Contains("repeat is exact", ex.Message, StringComparison.OrdinalIgnoreCase);

        // A square is built to an exact frame count, so it is one this can lock to.
        var square = tone with
        {
            Generator = new GeneratorConfig(
                new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.Square, Wave = new PeriodicWaveSettings { FrequencyHz = 1_000.0 } },
                new ChannelGeneratorConfig(false, [])),
        };

        square.Validate();

        // 48 frames: a 1 kHz square at this bench's 48 kS/s, quantised to a whole even number of
        // samples the way PeriodicWave builds it -- which is the whole reason this stimulus has a
        // period to trigger on at all.
        Assert.Equal(48, square.StimulusPeriodFrames());
    }

    [Fact]
    public void TheStimulusSourceReplacesTheKindRatherThanQualifyingIt()
    {
        // There is no level, no slope and no width in a trigger that fires on the generator's own
        // repeat, so a kind beside it would be four controls doing nothing.
        var request = Request() with
        {
            TriggerSource = TriggerSource.Stimulus,
            TriggerKind = TriggerKind.Window,
            TriggerLevelV = 0.2,
            TriggerLevelLowV = -0.2,
            Generator = new GeneratorConfig(
                new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.Square, Wave = new PeriodicWaveSettings { FrequencyHz = 1_000.0 } },
                new ChannelGeneratorConfig(false, [])),
        };

        var ex = Assert.Throws<ArgumentException>(() => request.Validate());
        Assert.Contains("generator's own repeat", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task AStimulusTriggeredRun_CapturesARecordWithNoEdgeToFind()
    {
        // The seam, and the case the source exists for: periodic noise has no feature an edge
        // trigger could lock to, so a record at all is the thing to assert. The period reaches the
        // scanner through the spec, which BuildSpec fills from the staged generator -- two private
        // methods again, and a run that commits is what proves they agree.
        var bench = await NewBenchAsync();
        try
        {
            var request = Request() with
            {
                TriggerSource = TriggerSource.Stimulus,
                Generator = new GeneratorConfig(
                    new ChannelGeneratorConfig(true, [])
                    {
                        Kind = GeneratorKind.PinkNoise,
                        Noise = new WhiteNoiseSettings { LevelDbv = -20.0, PeriodFrames = 8192 },
                    },
                    new ChannelGeneratorConfig(false, [])),
            };

            Assert.Equal(8192, request.StimulusPeriodFrames());

            await bench.Runner.StartAsync(request, CancellationToken.None);

            Assert.True(await WaitForAsync(() => !bench.Runner.Running));

            var status = bench.Runner.Status;
            Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
            Assert.Null(status.Error);
            Assert.Equal(1, status.RecordsTaken);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task ADropoutRun_CapturesARecordOnAnInputThatIsNotMoving()
    {
        // The seam for the kind whose timeout rides on a field of its own: the request's
        // DropoutSeconds has to reach the scanner as the spec's WidthLoS, which BuildSpec picks
        // per kind. Sent at a level the generator's own tone never crosses, so there is no edge and
        // the timeout is what commits the record -- and it must not come back Forced, which is
        // Auto's own way of drawing something and a different thing entirely.
        var bench = await NewBenchAsync();
        try
        {
            var request = Request(mode: ScopeRunMode.Normal) with
            {
                TriggerKind = TriggerKind.Dropout,
                TriggerLevelV = 5.0,
                DropoutSeconds = 0.01,
            };

            await bench.Runner.StartAsync(request, CancellationToken.None);

            Assert.True(await WaitForAsync(() => bench.Runner.Status.RecordsTaken > 0));
            Assert.Null(bench.Runner.Status.Error);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task AWindowRun_CapturesARecord()
    {
        // The same seam for the other kind: both bounds have to reach the scanner, and a spec that
        // carried only one would make a band of (level, 0) and still capture something plausible.
        // The tone swings +/-0.5 V at -6 dBV, so a band of +/-0.1 V is entered twice a cycle.
        var bench = await NewBenchAsync();
        try
        {
            var request = Request() with
            {
                TriggerKind = TriggerKind.Window,
                TriggerLevelV = 0.1,
                TriggerLevelLowV = -0.1,
            };

            await bench.Runner.StartAsync(request, CancellationToken.None);

            Assert.True(await WaitForAsync(() => !bench.Runner.Running));

            var status = bench.Runner.Status;
            Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
            Assert.Null(status.Error);
            Assert.Equal(1, status.RecordsTaken);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public void TheRecordLengthIsTheSecondsAskedForAtTheRateUsed()
    {
        // Seconds and a fraction, not frame counts, so the same request means the same measurement
        // at every rate -- converted once, against the rate it will really stream at.
        var request = Request(recordSeconds: 0.01, preTriggerFraction: 0.5);

        Assert.Equal(480, request.RecordFramesAt(48_000.0));
        Assert.Equal(240, request.PreTriggerFramesAt(48_000.0));
        Assert.Equal(1920, request.RecordFramesAt(192_000.0));
        Assert.Equal(960, request.PreTriggerFramesAt(192_000.0));
    }
    /// <summary>
    /// The report this was written for, from the other end: turning a control while the scope runs
    /// must not need a stop and a start. A <c>/start</c> is refused by MeasurementRunGuard while
    /// this runner holds the session -- rightly -- so a level that could only be changed by one was
    /// a level that could not be changed at all.
    /// </summary>
    [Fact]
    public async Task ARetuneChangesASettingWithoutStoppingTheRun()
    {
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(mode: ScopeRunMode.Normal, levelV: 50.0), CancellationToken.None);
            Assert.True(await WaitForAsync(() => bench.Runner.Status.Phase == FrequencyResponsePhase.WaitingForTrigger));

            bench.Runner.Retune(Request(mode: ScopeRunMode.Normal, recordSeconds: 0.01, levelV: 0.0));

            // The run is the same run: no cancel, no restart, and the record counter is still this
            // run's own. What has moved is the record length and, once a block has carried the new
            // level, the trigger -- which was reaching nothing at 50 V.
            Assert.True(bench.Runner.Running);
            Assert.Equal(480, bench.Runner.Status.RecordFrames);
            Assert.True(await WaitForAsync(() => bench.Runner.Status.RecordsTaken > 0));
            Assert.True(bench.Runner.Running);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// A retune can move the mode, and the run loop has to read it rather than the mode its start
    /// request carried -- Normal to Single is an ordinary thing to do mid-capture.
    /// </summary>
    [Fact]
    public async Task ARetuneToSingleEndsTheRunOnTheNextRecord()
    {
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(mode: ScopeRunMode.Normal, levelV: 50.0), CancellationToken.None);
            Assert.True(await WaitForAsync(() => bench.Runner.Status.Phase == FrequencyResponsePhase.WaitingForTrigger));

            bench.Runner.Retune(Request(mode: ScopeRunMode.Single, levelV: 0.0));

            Assert.True(await WaitForAsync(() => !bench.Runner.Running));
            Assert.Equal(FrequencyResponsePhase.Finished, bench.Runner.Status.Phase);
            Assert.Equal(1, bench.Runner.Status.RecordsTaken);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// The sample rate is the one setting a running capture cannot take: it re-clocks the analyzer.
    /// Refused by name, so the screen can answer by restarting the run rather than by showing the
    /// user an error they did not cause.
    /// </summary>
    [Fact]
    public async Task ARetuneAtAnotherSampleRateIsRefusedByName()
    {
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(mode: ScopeRunMode.Normal, levelV: 50.0), CancellationToken.None);
            Assert.True(await WaitForAsync(() => bench.Runner.Status.Phase == FrequencyResponsePhase.WaitingForTrigger));

            var ex = Assert.Throws<InvalidOperationException>(
                () => bench.Runner.Retune(Request(mode: ScopeRunMode.Normal, sampleRateHz: 96_000.0)));

            Assert.Contains("sample rate", ex.Message, StringComparison.OrdinalIgnoreCase);
            Assert.True(bench.Runner.Running);
            Assert.Equal(SampleRateHz, bench.Runner.Status.SampleRateHz, 6);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    [Fact]
    public async Task ARetuneWithNothingRunningIsRefused()
    {
        var bench = await NewBenchAsync();
        try
        {
            Assert.Throws<InvalidOperationException>(() => bench.Runner.Retune(Request(mode: ScopeRunMode.Normal)));
        }
        finally
        {
            await bench.Session.ShutdownAsync();
        }
    }

    // -----------------------------------------------------------------------
    // The device block is a time
    // -----------------------------------------------------------------------

    /// <summary>
    /// The block the scope asks a device for is a length of time, so it holds fewer frames at a
    /// lower rate.
    ///
    /// <para>The engine commits at most one record per block. At a fixed 4096 frames a QA403
    /// captured 11.8 records a second at 48 kHz and 23.4 at 96 kHz against 46.9 at 192 kHz —
    /// measured, and exactly the block rate at each.</para>
    /// </summary>
    [Theory]
    [InlineData(44_100.0, 1024)]
    [InlineData(48_000.0, 1024)]
    [InlineData(88_200.0, 2048)]
    [InlineData(96_000.0, 2048)]
    [InlineData(176_400.0, 4096)]
    [InlineData(192_000.0, 4096)]
    [InlineData(384_000.0, 4096)]
    [InlineData(768_000.0, 4096)]
    public void TheScopeStreamsInBlocksOfATime_NotOfACount(double sampleRateHz, int expectedFrames)
    {
        int frames = OscilloscopeRequest.BlockFramesFor(sampleRateHz);

        Assert.Equal(expectedFrames, frames);

        // The three bounds, as properties rather than as the table above restated.
        Assert.True(frames >= DeviceSessionService.MinBlockFrameCount, "the session refuses a shorter block");
        Assert.True(frames <= AcquisitionConfig.DefaultBlockFrameCount, "never coarser than every other measurement");
        Assert.Equal(0, frames % 64);

        // At least the time, wherever the cap is not what decided it...
        if (frames < AcquisitionConfig.DefaultBlockFrameCount)
            Assert.True(frames / sampleRateHz >= OscilloscopeRequest.MinBlockSeconds);

        // ...and never more blocks a second than 192 kHz already delivers, up to that rate: every
        // queue downstream that is sized in blocks was sized against that figure.
        if (sampleRateHz <= 192_000.0)
            Assert.True(sampleRateHz / frames <= 192_000.0 / 4096 + 1e-9);

        // 192 kHz is left exactly where it was.
        Assert.Equal(AcquisitionConfig.DefaultBlockFrameCount, OscilloscopeRequest.BlockFramesFor(192_000.0));
    }

    /// <summary>
    /// A stream already up at the rate is taken as it is: asking for another block length would
    /// reopen it, and a reopen stops the DAC under whatever was playing.
    /// </summary>
    [Fact]
    public void AStreamAlreadyUpAtTheRate_KeepsItsOwnBlockLength()
    {
        var running = new AcquisitionConfig(48_000.0, 2, 4096, TxQueueSeconds: 0.03);

        var asked = OscilloscopeRequest.StreamConfigFor(48_000.0, running);

        Assert.Equal(4096, asked.BlockFrameCount);
        // The queue depth is not the scope's to carry over: the session decides it on every open.
        Assert.Null(asked.TxQueueSeconds);

        // Another rate is another stream whatever happens, so it gets the scope's own block...
        Assert.Equal(1024, OscilloscopeRequest.StreamConfigFor(48_000.0, running with { SampleRateHz = 96_000.0 }).BlockFrameCount);
        // ...and so does a bench with nothing running.
        Assert.Equal(1024, OscilloscopeRequest.StreamConfigFor(48_000.0, null).BlockFrameCount);
        Assert.Equal(2048, OscilloscopeRequest.StreamConfigFor(96_000.0, null).BlockFrameCount);
    }

    /// <summary>
    /// The runner really asks for it: a run at 48 kHz streams 1024-frame blocks, records still
    /// arrive whole, and nothing is left streaming afterwards for the next measurement to find at
    /// a block length it did not ask for.
    /// </summary>
    [Fact]
    public async Task ARunAt48k_StreamsInTheScopesOwnBlocks_AndLeavesNoStreamBehind()
    {
        var bench = await NewBenchAsync();
        try
        {
            await bench.Runner.StartAsync(Request(mode: ScopeRunMode.Normal), CancellationToken.None);
            Assert.True(await WaitForAsync(() => bench.Runner.Status.RecordsTaken >= 3), "no records at the shorter block");

            Assert.Equal(1024, bench.Session.StreamConfig?.BlockFrameCount);
            var record = bench.Runner.Record;
            Assert.NotNull(record);
            Assert.Equal((int)Math.Round(0.02 * SampleRateHz), record!.FrameCount);
            Assert.False(record.Spliced);

            await bench.Runner.CancelAsync();
            Assert.True(await WaitForAsync(() => bench.Session.StreamConfig is null), "the scope left its stream running");
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }

    /// <summary>
    /// And with a generator already playing at the rate, the run joins that stream rather than
    /// reopening it at a different block length.
    /// </summary>
    [Fact]
    public async Task ARunOverAStreamAlreadyPlaying_JoinsItRatherThanReopeningIt()
    {
        var bench = await NewBenchAsync();
        try
        {
            var tone = new GeneratorConfig(
                new ChannelGeneratorConfig(true, [new GeneratorTone(1_000.0, -6.0)]),
                new ChannelGeneratorConfig(true, [new GeneratorTone(1_000.0, -6.0)]));
            await bench.Session.ConfigureGeneratorAsync(tone, CancellationToken.None, new AcquisitionConfig(SampleRateHz, 2));
            Assert.Equal(4096, bench.Session.StreamConfig?.BlockFrameCount);

            await bench.Runner.StartAsync(Request(mode: ScopeRunMode.Normal), CancellationToken.None);
            Assert.True(await WaitForAsync(() => bench.Runner.Status.RecordsTaken >= 2));

            Assert.Equal(4096, bench.Session.StreamConfig?.BlockFrameCount);
        }
        finally
        {
            await bench.Runner.CancelAsync();
            await bench.Session.ShutdownAsync();
        }
    }
}
