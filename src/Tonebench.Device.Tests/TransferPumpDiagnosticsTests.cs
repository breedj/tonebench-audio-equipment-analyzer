using System.Reflection;
using Microsoft.Extensions.Logging;
using Tonebench.Device.Hardware;

namespace Tonebench.Device.Tests;

/// <summary>
/// What a single recorded pump event may and may not be read as.
///
/// <para>Every one of these was logged as <c>QA40x DAC starvation</c> at Warning until 2026-11-28,
/// including the ordinary case — a USB completion a few milliseconds late against a queue holding
/// 128 ms of audio, which the queue swallows whole. Reported from the field: a user reading their own
/// log finds the word and takes it for an error, and the figure on the same line (slack 123.9 of
/// 128.0) says the opposite. So the outcome is now classified and the headline and level follow it.</para>
///
/// <para>The classification is deliberately <b>local to one event</b>, and that is the half worth
/// keeping: the slack <i>level</i> cannot be judged, because host-vs-device clock drift walks it tens
/// of milliseconds down over a few minutes with nothing wrong (measured: floor 57.8 ms at 5.7 s,
/// 5.0 ms at 163 s, −40.8 ms at 310 s). An iteration's own length against the whole queue depth is
/// arithmetic and carries no drift, which is why that and nothing else decides
/// <see cref="PumpStallOutcome.Lost"/> for a late loop.</para>
/// </summary>
public class TransferPumpDiagnosticsTests
{
    private const double RateHz = 192_000.0;
    private const int ChunkFrames = 512;

    /// <summary>48 transfers of 512 frames at 192 kHz — the real pairing, i.e. a 128 ms queue.</summary>
    private const int QueueDepth = 48;

    private static readonly double ChunkMs = ChunkFrames * 1000.0 / RateHz;

    private static TransferPumpDiagnostics Create() => new(RateHz, QueueDepth, ChunkFrames);

    private static PumpStall Stall(PumpStallCause cause, double iterationMs, int missingBytes = 0) =>
        new(
            Iteration: 1,
            cause,
            iterationMs,
            ReadWaitMs: iterationMs,
            WriteWaitMs: 0,
            SubmitMs: 0,
            RegisterMs: 0,
            SlackMs: 0,
            GcPauseMs: 0,
            Gen0: 0,
            Gen1: 0,
            Gen2: 0,
            ThreadPoolThreads: 7,
            ThreadPoolPending: 0,
            missingBytes);

    [Fact]
    public void TheQueueIsTheOneThisDeviceReallyPrimes()
    {
        // Not decoration: every verdict below is this figure against an iteration's own length, so a
        // pairing that drifted from Qa40xUsbDevice's own would make the whole class answer about
        // nothing. 48 × 512 / 192000 = 128 ms.
        Assert.Equal(128.0, Create().PrimedSlackMs, 3);
    }

    [Fact]
    public void TheEventFromTheFieldReport_IsAbsorbed_NotStarvation()
    {
        // The line that prompted this: iteration 18.0 ms, read wait 17.4, slack 123.9 of 128.0. The
        // queue lost 15.3 ms of its 128 and the DAC never saw a late sample.
        var diagnostics = Create();

        Assert.Equal(PumpStallOutcome.Absorbed, diagnostics.Outcome(Stall(PumpStallCause.LoopLate, 18.0)));
        Assert.Equal(0.0, diagnostics.DryMs(Stall(PumpStallCause.LoopLate, 18.0)));
    }

    [Theory]
    [InlineData(7.0)]    // just past the 4 ms record threshold
    [InlineData(44.0)]   // the worst stall measured on this bench that glitched nothing
    [InlineData(125.3)]  // the worst ever measured here, against the 64 ms queue of the day
    public void AnIterationShorterThanTheWholeQueue_IsAbsorbed(double iterationMs)
    {
        Assert.Equal(PumpStallOutcome.Absorbed, Create().Outcome(Stall(PumpStallCause.LoopLate, iterationMs)));
    }

    [Fact]
    public void AnIterationLongerThanTheWholeQueue_IsAGapAndReportsItsWidth()
    {
        // 200 ms of lateness against a 128 ms queue leaves the DAC with nothing for the difference,
        // whatever the queue held when it started — which is the whole reason this is the test.
        var diagnostics = Create();
        var stall = Stall(PumpStallCause.LoopLate, 200.0);

        Assert.Equal(PumpStallOutcome.Lost, diagnostics.Outcome(stall));
        Assert.Equal(200.0 - ChunkMs - 128.0, diagnostics.DryMs(stall), 3);
    }

    [Fact]
    public void TheBoundaryIsTheQueueDepthPlusTheIterationsOwnChunk()
    {
        // An iteration is paced by one chunk of RX, so that much of its length is not lateness at all.
        var diagnostics = Create();

        Assert.Equal(
            PumpStallOutcome.Absorbed,
            diagnostics.Outcome(Stall(PumpStallCause.LoopLate, 128.0 + ChunkMs - 0.1)));
        Assert.Equal(
            PumpStallOutcome.Lost,
            diagnostics.Outcome(Stall(PumpStallCause.LoopLate, 128.0 + ChunkMs + 0.1)));
    }

    [Fact]
    public void ARegisterWrite_IsByDesignHoweverLongItTook()
    {
        // The drain is how a mid-stream register write is made safe at all (no EP1 write with EP2
        // transfers in flight), and the record spanning it is discarded. Measured at ~110 ms, i.e.
        // comfortably past the point where a loop that ran that long would be called a gap.
        var diagnostics = Create();

        Assert.Equal(PumpStallOutcome.ByDesign, diagnostics.Outcome(Stall(PumpStallCause.RegisterWrite, 110.0)));
        Assert.Equal(PumpStallOutcome.ByDesign, diagnostics.Outcome(Stall(PumpStallCause.RegisterWrite, 400.0)));
        Assert.Equal(0.0, diagnostics.DryMs(Stall(PumpStallCause.RegisterWrite, 400.0)));
    }

    [Fact]
    public void BytesATransferDidNotMove_AreLostWhateverTheQueueHeld()
    {
        // Both are recorded with IterationMs 0 — they are not a lateness at all — so a classifier
        // built only on the length would call the two certain losses benign. (One Fact over both
        // rather than a Theory: the cause enum is internal, and an InlineData of one would make this
        // class's own signature less accessible than the test method.)
        var diagnostics = Create();

        Assert.Equal(
            PumpStallOutcome.Lost,
            diagnostics.Outcome(Stall(PumpStallCause.ShortWrite, iterationMs: 0.0, missingBytes: 2048)));
        Assert.Equal(
            PumpStallOutcome.Lost,
            diagnostics.Outcome(Stall(PumpStallCause.ShortRead, iterationMs: 0.0, missingBytes: 2048)));
    }

    [Fact]
    public void ShortBytes_HaveNoDryTime_BecauseNoneIsKnown()
    {
        // The gap is however much of the stimulus those bytes were, which this type cannot see; the
        // line reports the byte count instead. Only a late loop has a width this can derive.
        Assert.Equal(
            0.0,
            Create().DryMs(Stall(PumpStallCause.ShortWrite, iterationMs: 0.0, missingBytes: 2048)));
    }

    [Fact]
    public void NoHeadlineSaysStarvation_AndNoneCallsAnInputFaultADacOne()
    {
        // The report itself, as a test: the word is what a user takes for an error, and it was on
        // every one of these events including the ones that cost nothing. ShortRead is the second
        // half — a hole in the captured samples is not a generator fault and must not be named as one.
        var diagnostics = Create();

        string[] everyHeadline =
        [
            diagnostics.EventName(Stall(PumpStallCause.LoopLate, 18.0)),
            diagnostics.EventName(Stall(PumpStallCause.LoopLate, 400.0)),
            diagnostics.EventName(Stall(PumpStallCause.RegisterWrite, 110.0)),
            diagnostics.EventName(Stall(PumpStallCause.ShortWrite, 0.0, missingBytes: 2048)),
            diagnostics.EventName(Stall(PumpStallCause.ShortRead, 0.0, missingBytes: 2048)),
        ];

        Assert.All(everyHeadline, name => Assert.DoesNotContain("starv", name, StringComparison.OrdinalIgnoreCase));

        Assert.Equal("transfer ran late", diagnostics.EventName(Stall(PumpStallCause.LoopLate, 18.0)));
        Assert.Equal("captured samples lost", diagnostics.EventName(Stall(PumpStallCause.ShortRead, 0.0, 2048)));
        Assert.DoesNotContain("generator", diagnostics.EventName(Stall(PumpStallCause.ShortRead, 0.0, 2048)));
    }

    [Fact]
    public void TheVerdictOnTheReportedEvent_SaysNothingWasLost()
    {
        // What a reader of that line needed and did not have. The figures beside it (18.0 ms, slack
        // 123.9 of 128.0) are no use to somebody who does not already know what the queue is for.
        Assert.Equal(
            "the queue covered it, so the generator output was not interrupted and nothing was lost",
            Create().Verdict(Stall(PumpStallCause.LoopLate, 18.0)));
    }

    [Fact]
    public void AGapsVerdict_QuotesHowLongTheOutputHeldStill()
    {
        // The one case where there is something to act on, so the figure is in the words rather than
        // left to be derived from the columns.
        string verdict = Create().Verdict(Stall(PumpStallCause.LoopLate, 200.0));

        Assert.Contains("held still", verdict);
        Assert.Contains($"{200.0 - ChunkMs - 128.0:0.0} ms", verdict);
    }

    [Fact]
    public void TheClassificationCarriesNoDrift_SoALongRunDoesNotTurnBenignEventsIntoGaps()
    {
        // The hazard this shape exists to avoid: judging an event by the slack level would make every
        // late iteration on a five-minute run read as a gap, because drift alone has taken slack
        // negative by then. The same iteration must classify the same whatever slack says.
        var diagnostics = Create();

        var early = Stall(PumpStallCause.LoopLate, 18.0) with { SlackMs = 123.9 };
        var late = Stall(PumpStallCause.LoopLate, 18.0) with { SlackMs = -40.8 };

        Assert.Equal(diagnostics.Outcome(early), diagnostics.Outcome(late));
        Assert.Equal(PumpStallOutcome.Absorbed, diagnostics.Outcome(late));
    }

    /// <summary>
    /// The whole line as it will be read, at the level it will carry. <c>Qa40xUsbDevice</c>'s
    /// constructor takes nothing but a logger, so the log path is reachable with no hardware and no
    /// transport — which is what makes the thing the report was actually about testable rather than
    /// reasoned about. Reflection because the method is private and should stay so.
    /// </summary>
    private static LogEntry RenderOneLine(TransferPumpDiagnostics diagnostics)
    {
        var logger = new CapturingLogger();
        var device = new Qa40xUsbDevice(logger);

        var log = typeof(Qa40xUsbDevice).GetMethod("LogPumpStalls", BindingFlags.NonPublic | BindingFlags.Instance)
            ?? throw new InvalidOperationException("LogPumpStalls has been renamed; this test renders nothing.");

        log.Invoke(device, [diagnostics]);

        return Assert.Single(logger.Entries);
    }

    [Fact]
    public void TheReportedLine_ReadsAsInformationAndSaysNothingWasLost()
    {
        // 2026-11-28, verbatim from the user's log:
        //   [WRN] QA40x DAC starvation ["LoopLate"] iter 861: iteration 18.0 ms (read wait 17.4,
        //   write wait 0.0, submit 0.5, register+prime 0.0), TX slack now 123.9 ms of 128.0; ...
        var diagnostics = Create();
        diagnostics.EndIteration(
            framesSubmitted: 0,
            iterationMs: 18.0,
            readWaitMs: 17.4,
            writeWaitMs: 0.0,
            submitMs: 0.5,
            registerMs: 0.0,
            quiesced: false);

        var entry = RenderOneLine(diagnostics);

        Assert.Equal(LogLevel.Information, entry.Level);
        Assert.DoesNotContain("starv", entry.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("QA40x transfer ran late [LoopLate]", entry.Message);
        Assert.Contains("the generator output was not interrupted and nothing was lost", entry.Message);

        // The diagnostic columns a bench reading still needs are all still there and still named the
        // same, so a reader who knows the old line loses nothing by the rewording.
        Assert.Contains("iteration 18.0 ms", entry.Message);
        Assert.Contains("read wait 17.4", entry.Message);
        Assert.Contains("TX slack now", entry.Message);
        Assert.Contains("GC pause", entry.Message);
        Assert.Contains("pool", entry.Message);
    }

    [Fact]
    public void ARealGap_IsStillAWarning_AtTheLevelTheAppShipsAt()
    {
        // The half that must not be softened: a gap visible only under Debug is a gap nobody sees,
        // which is why every event was Warning to begin with.
        var diagnostics = Create();
        diagnostics.EndIteration(
            framesSubmitted: 0,
            iterationMs: 200.0,
            readWaitMs: 199.0,
            writeWaitMs: 0.0,
            submitMs: 0.5,
            registerMs: 0.0,
            quiesced: false);

        var entry = RenderOneLine(diagnostics);

        Assert.Equal(LogLevel.Warning, entry.Level);
        Assert.Contains("QA40x generator output gap [LoopLate]", entry.Message);
        Assert.Contains("held still for about", entry.Message);
    }

    /// <summary>The end-of-stream summary as it will be read, at the level it will carry.</summary>
    private static LogEntry RenderSummary(TransferPumpDiagnostics diagnostics)
    {
        var logger = new CapturingLogger();
        var device = new Qa40xUsbDevice(logger);

        var log = typeof(Qa40xUsbDevice).GetMethod("LogPumpSummary", BindingFlags.NonPublic | BindingFlags.Instance)
            ?? throw new InvalidOperationException("LogPumpSummary has been renamed; this test renders nothing.");

        log.Invoke(device, [diagnostics, RateHz]);

        return Assert.Single(logger.Entries);
    }

    /// <summary>
    /// A run whose queue low-water mark is the whole depth below where it started, with nothing
    /// actually lost. The clock is never started, so elapsed is zero and
    /// <c>SlackMs(0)</c> is exactly 0 — a 128 ms shortfall against the primed depth, with no wall
    /// clock involved and therefore nothing for this to be flaky about.
    /// </summary>
    private static TransferPumpDiagnostics CleanRunWithADeepLowWaterMark()
    {
        var diagnostics = Create();
        for (int i = 0; i < 4; i++)
        {
            diagnostics.EndIteration(
                framesSubmitted: 0,
                iterationMs: 18.0,
                readWaitMs: 17.4,
                writeWaitMs: 0.0,
                submitMs: 0.5,
                registerMs: 0.0,
                quiesced: false);
        }

        return diagnostics;
    }

    [Fact]
    public void TheSummary_DoesNotCallTheQueuesLowWaterMarkALoss()
    {
        // The 2026-11-28 correction. This line read "TX slack floor 94.1 ms of 128.0 (≈33.9 ms of
        // DAC time lost)" at Warning on five field runs where every loss counter was zero -- the
        // shortfall being host-against-device clock drift, which the slack metric carries by
        // construction. Here the shortfall is the whole 128 ms and still nothing was lost.
        var diagnostics = CleanRunWithADeepLowWaterMark();
        Assert.Equal(0.0, diagnostics.MinSlackMs, 3);
        Assert.Equal(128.0, diagnostics.PrimedSlackMs, 3);

        var entry = RenderSummary(diagnostics);

        Assert.Equal(LogLevel.Information, entry.Level);
        Assert.DoesNotContain("DAC time lost", entry.Message);
        Assert.Contains("nothing was lost on this run", entry.Message);

        // The figure itself is still reported -- it is the headroom question, which is worth having.
        Assert.Contains("low-water mark 0.0 ms of 128.0", entry.Message);
        Assert.Contains("clock drift", entry.Message);
    }

    [Fact]
    public void TheSummarysLevel_IgnoresTheSlackFloorEntirely()
    {
        // Said as the property rather than as a case: two runs with the same worst iteration and
        // the same (zero) loss counters must read the same however far their low-water marks differ,
        // or a long run starts reporting itself as a fault purely for having been long.
        var deep = CleanRunWithADeepLowWaterMark();

        var shallow = Create();
        shallow.EndIteration(
            framesSubmitted: (long)(RateHz * 10.0),   // ten seconds of audio submitted, clock at zero
            iterationMs: 18.0,
            readWaitMs: 17.4,
            writeWaitMs: 0.0,
            submitMs: 0.5,
            registerMs: 0.0,
            quiesced: false);

        Assert.True(shallow.MinSlackMs > deep.MinSlackMs + 1000.0, "the two low-water marks differ hugely");
        Assert.Equal(RenderSummary(shallow).Level, RenderSummary(deep).Level);
        Assert.Equal(LogLevel.Information, RenderSummary(deep).Level);
    }

    [Fact]
    public void TheSummary_OfARunWithAnIterationPastTheWholeQueue_IsAWarning()
    {
        // The half that must not be softened. 200 ms against a 128 ms queue plus one chunk period
        // emptied it by arithmetic, which is the same drift-free test every event is judged on.
        var diagnostics = Create();
        diagnostics.EndIteration(
            framesSubmitted: 0,
            iterationMs: 200.0,
            readWaitMs: 199.0,
            writeWaitMs: 0.0,
            submitMs: 0.5,
            registerMs: 0.0,
            quiesced: false);

        Assert.True(diagnostics.WorstIterationEmptiedTheQueue);

        var entry = RenderSummary(diagnostics);
        Assert.Equal(LogLevel.Warning, entry.Level);
        Assert.Contains("audio was lost on this run", entry.Message);
    }

    [Fact]
    public void TheSummary_OfARunWithShortTransfers_IsAWarning()
    {
        // Bytes a transfer was handed and did not move are gone whatever the queue held -- the one
        // thing in this line that was always sound evidence of loss.
        var diagnostics = CleanRunWithADeepLowWaterMark();
        diagnostics.RecordShortWrite(framesSubmitted: 0, expectedBytes: 1024, actualBytes: 512);

        var entry = RenderSummary(diagnostics);
        Assert.Equal(LogLevel.Warning, entry.Level);
        Assert.Contains("audio was lost on this run", entry.Message);
    }

    [Fact]
    public void WorstIterationEmptiedTheQueue_IsTheSameBoundaryEveryEventIsJudgedOn()
    {
        // One rule, asked of the worst iteration instead of each one, so the summary and the events
        // above it can never disagree about whether a run lost anything.
        var under = Create();
        under.EndIteration(0, 128.0 + ChunkMs - 0.1, 0, 0, 0, 0, false);
        Assert.False(under.WorstIterationEmptiedTheQueue);

        var over = Create();
        over.EndIteration(0, 128.0 + ChunkMs + 0.1, 0, 0, 0, 0, false);
        Assert.True(over.WorstIterationEmptiedTheQueue);
    }

    // ---- A loop that is too slow, as opposed to one that ran late (2026-12-01) -----------------
    //
    // Measured on a QA403 at 192 kHz with a 144-tone multitone: building each chunk took 2.70 ms
    // against the 2.67 ms a chunk lasts, 1388 of 1408 blocks arrived over 33 s, the DAC ended
    // 335 ms behind -- and the run reported zero on every counter and "nothing was lost on this
    // run". No iteration is late by the 4 ms that records an event, none is longer than the queue,
    // and no host-side queue overflows: the *device* runs out, of room and of output. What says so
    // is that every read the loop had queued is already filled each time it comes back.

    /// <summary>One iteration with nothing special about it but its length and whether the queue was empty when it began.</summary>
    private static void Iterate(
        TransferPumpDiagnostics diagnostics, double iterationMs, bool readQueueWasEmpty, bool quiesced = false, double submitMs = 0.0) =>
        diagnostics.EndIteration(
            framesSubmitted: 0,
            iterationMs,
            readWaitMs: 0.0,
            writeWaitMs: 0.0,
            submitMs,
            registerMs: 0.0,
            quiesced,
            readQueueWasEmpty);

    [Fact]
    public void ALoopOnePercentTooSlow_IsLosingAudio_AndSaysSo()
    {
        // The measured case. One percent per iteration is 35 µs: three orders of magnitude under
        // the late-iteration threshold, which is why nothing saw it.
        var diagnostics = Create();
        const double iterationMs = 2.702;

        for (int i = 0; i < 12_000; i++)   // ~32 s
            Iterate(diagnostics, iterationMs, readQueueWasEmpty: true, submitMs: 2.60);

        Assert.True(diagnostics.OverrunIterations > 11_000, $"only {diagnostics.OverrunIterations} of 12000 counted");

        // 12 000 × 35 µs, less the one chunk the analyzer's own FIFO is allowed to hold.
        double expectedLostMs = (12_000 * (iterationMs - ChunkMs)) - ChunkMs;
        Assert.Equal(expectedLostMs, diagnostics.OverrunLostMs, 1);
        Assert.InRange(diagnostics.OverrunLostMs, 300.0, 500.0);   // the run measured 335-427 ms

        var summary = RenderSummary(diagnostics);
        Assert.Equal(LogLevel.Warning, summary.Level);
        Assert.Contains("audio was lost on this run", summary.Message);
        Assert.DoesNotContain("nothing was lost", summary.Message);
        Assert.Contains("transfers the loop was too slow for", summary.Message);
    }

    [Fact]
    public void TheLineForIt_IsAWarning_NamesTheCause_AndQuotesWhatTheLoopNeeded()
    {
        var logger = new CapturingLogger();
        var device = new Qa40xUsbDevice(logger);
        var log = typeof(Qa40xUsbDevice).GetMethod("LogPumpStalls", BindingFlags.NonPublic | BindingFlags.Instance)
            ?? throw new InvalidOperationException("LogPumpStalls has been renamed; this test renders nothing.");

        // Twice too slow: 5.3 ms a chunk, nearly all of it spent building the output.
        var diagnostics = Create();
        for (int i = 0; i < 100; i++)
            Iterate(diagnostics, 5.30, readQueueWasEmpty: true, submitMs: 5.20);

        log.Invoke(device, [diagnostics]);

        // One line for a hundred lossy iterations, not a hundred: the first is prompt and the rest
        // are rationed, or a loop that stays slow writes several hundred lines a second.
        var entry = Assert.Single(logger.Entries);
        Assert.Equal(LogLevel.Warning, entry.Level);
        Assert.Contains("QA40x transfer loop cannot keep up [CannotKeepUp]", entry.Message);
        Assert.DoesNotContain("starv", entry.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("needed 5.30 ms for every 2.67 ms of audio", entry.Message);
        Assert.Contains("5.20 ms of that building the generator output", entry.Message);
        Assert.Contains("never arrived", entry.Message);
        Assert.DoesNotContain("nothing was lost", entry.Message);
    }

    [Fact]
    public void ALoopThatStaysSlow_IsReportedEveryFewSeconds_NotOncePerTransfer()
    {
        var diagnostics = Create();
        for (int i = 0; i < 6_000; i++)   // ~32 s at 5.3 ms each
            Iterate(diagnostics, 5.30, readQueueWasEmpty: true);

        Assert.True(diagnostics.TryDrain(out var stalls));
        Assert.InRange(stalls.Length, 4, 10);
        Assert.All(stalls.ToArray(), stall => Assert.Equal(PumpStallCause.CannotKeepUp, stall.Cause));
        Assert.Equal(0, diagnostics.SuppressedStalls);

        // Between them the lines account for (nearly) all of it: only the tail since the last one
        // is unreported, and the summary carries the total regardless.
        double reportedMs = 0.0;
        foreach (var stall in stalls)
            reportedMs += stall.LostMs;
        Assert.InRange(reportedMs, diagnostics.OverrunLostMs * 0.8, diagnostics.OverrunLostMs);
    }

    [Fact]
    public void CatchingUpAfterAStall_IsNotALoopThatCannotKeepUp()
    {
        // The case that must not trip it. A stall as long as the queue leaves every read filled, so
        // the iterations that follow all begin with the queue empty -- but they are the loop working
        // through the backlog at many times real time, each a fraction of a chunk long. Empty queue
        // alone is not the evidence; empty queue *and* slower than the device is.
        var diagnostics = Create();
        Iterate(diagnostics, 120.0, readQueueWasEmpty: false);          // the stall itself
        for (int i = 0; i < QueueDepth + 4; i++)
            Iterate(diagnostics, 0.06, readQueueWasEmpty: true);        // the backlog, at ~40x real time
        for (int i = 0; i < 1_000; i++)
            Iterate(diagnostics, ChunkMs, readQueueWasEmpty: false);    // paced by the device again

        Assert.Equal(0, diagnostics.OverrunIterations);
        Assert.Equal(0.0, diagnostics.OverrunLostMs);
        Assert.Contains("nothing was lost on this run", RenderSummary(diagnostics).Message);
    }

    [Fact]
    public void AnOrdinaryPacedStream_NeverCountsAnOverrun_HoweverLongItsIterations()
    {
        // Every healthy iteration is one chunk long, because the read it waits for paces it -- so
        // "at least a chunk long" describes all of them. What separates them from the measured
        // fault is the queue, which is why that and not the length is the precondition.
        var diagnostics = Create();
        for (int i = 0; i < 50_000; i++)
            Iterate(diagnostics, ChunkMs + ((i % 7) * 0.4), readQueueWasEmpty: false);

        Assert.Equal(0, diagnostics.OverrunIterations);
    }

    [Fact]
    public void TheAnalyzersOwnFifo_IsAllowedForOnce_NotOncePerIteration()
    {
        // A level, not a per-iteration tolerance: three quarters of a chunk of excess is inside the
        // one chunk the device may hold, and so is the first of two such iterations -- but not the
        // second, by which time the device is holding a chunk and a half.
        var diagnostics = Create();

        Iterate(diagnostics, ChunkMs * 1.75, readQueueWasEmpty: true);
        Assert.Equal(0, diagnostics.OverrunIterations);

        Iterate(diagnostics, ChunkMs * 1.75, readQueueWasEmpty: true);
        Assert.Equal(1, diagnostics.OverrunIterations);
        Assert.Equal(ChunkMs * 0.5, diagnostics.OverrunLostMs, 6);
    }

    [Fact]
    public void ShortIterationsDrainTheBacklogAgain_SoALoopHoveringAtTheLimitLosesNothing()
    {
        // Alternately a little over and a little under a chunk, queue empty throughout: on average
        // exactly as fast as the device. The excess never accumulates, so nothing is lost -- which
        // a per-iteration threshold would get wrong in one direction or the other.
        var diagnostics = Create();
        for (int i = 0; i < 10_000; i++)
            Iterate(diagnostics, i % 2 == 0 ? ChunkMs * 1.2 : ChunkMs * 0.8, readQueueWasEmpty: true);

        Assert.Equal(0, diagnostics.OverrunIterations);
    }

    [Fact]
    public void ARangeChange_StartsTheCountAgain_BecauseItRebuildsTheQueue()
    {
        // A quiesce drains every transfer and re-primes, so whatever the device was holding has been
        // collected and the queue is full again when the iteration ends. Its own length -- about
        // 110 ms, forty chunks -- must not be read as forty chunks of backlog.
        var diagnostics = Create();
        Iterate(diagnostics, ChunkMs * 1.75, readQueueWasEmpty: true);
        Iterate(diagnostics, 110.0, readQueueWasEmpty: true, quiesced: true);
        Iterate(diagnostics, ChunkMs * 1.75, readQueueWasEmpty: true);

        Assert.Equal(0, diagnostics.OverrunIterations);
    }

    [Fact]
    public void AnIterationThatBeganWithNothingQueued_IsNeverReportedAsAbsorbedByTheQueue()
    {
        // 20 ms late would ordinarily be "transfer ran late ... the queue covered it". With the
        // queue empty there was nothing to cover it, and the line must not say there was.
        var diagnostics = Create();
        Iterate(diagnostics, 20.0, readQueueWasEmpty: true);

        Assert.True(diagnostics.TryDrain(out var stalls));
        var stall = Assert.Single(stalls.ToArray());
        Assert.Equal(PumpStallCause.CannotKeepUp, stall.Cause);
        Assert.Equal(PumpStallOutcome.Lost, diagnostics.Outcome(stall));
        Assert.DoesNotContain("covered it", diagnostics.Verdict(stall));
        Assert.Equal(0.0, diagnostics.DryMs(stall));
    }

    private sealed record LogEntry(LogLevel Level, string Message);

    private sealed class CapturingLogger : ILogger<Qa40xUsbDevice>
    {
        private readonly List<LogEntry> _entries = [];

        public IReadOnlyList<LogEntry> Entries => _entries;

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            _entries.Add(new LogEntry(logLevel, formatter(state, exception)));
    }
}
