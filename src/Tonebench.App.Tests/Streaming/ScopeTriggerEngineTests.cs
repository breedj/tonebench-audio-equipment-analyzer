using Tonebench.App.Streaming;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// The arm / trigger / fill / hold cycle. The two properties worth most here are the ones a search
/// inside an already-captured window could not have at all: the record carries samples from
/// <i>before</i> the event, and a record that spans a hole in the stream is thrown away rather than
/// drawn.
/// </summary>
public class ScopeTriggerEngineTests
{
    private const double SampleRateHz = 192_000.0;
    private const int BlockFrames = 4096;

    /// <summary>A square wave on both channels; the right channel is the left plus a constant.</summary>
    private static float[] Square(long firstIndex, int frames, int halfPeriod)
    {
        var block = new float[frames * 2];
        for (int f = 0; f < frames; f++)
        {
            long i = firstIndex + f;
            float v = (i / halfPeriod) % 2 == 0 ? -1f : 1f;
            block[f * 2] = v;
            block[f * 2 + 1] = v + 10f;
        }

        return block;
    }

    private static ScopeCaptureSpec Spec(
        int recordFrames = 2048,
        int preTriggerFrames = 1024,
        ScopeRunMode mode = ScopeRunMode.Single,
        long autoTimeoutFrames = 0,
        long discontinuityHoldoffFrames = 0,
        long settleFrames = 0,
        int holdoffFrames = 0) =>
        new(
            TriggerSpec.Edge(0.0) with { HoldoffFrames = holdoffFrames },
            TriggerChannel: 0,
            RecordFrames: recordFrames,
            PreTriggerFrames: preTriggerFrames,
            Mode: mode,
            SampleRateHz: SampleRateHz,
            AutoTimeoutFrames: autoTimeoutFrames,
            DiscontinuityHoldoffFrames: discontinuityHoldoffFrames,
            SettleFrames: settleFrames);

    private static (ScopeCaptureBuffer Buffer, ScopeTriggerEngine Engine) NewEngine()
    {
        var buffer = new ScopeCaptureBuffer(2, 8192);
        return (buffer, new ScopeTriggerEngine(buffer));
    }

    /// <summary>Feeds whole blocks of a square wave, returning every record the engine commits.</summary>
    private static List<ScopeRecord> Feed(
        ScopeTriggerEngine engine, int blocks, int halfPeriod = 512, long firstIndex = 0, long dropped = 0)
    {
        var records = new List<ScopeRecord>();
        for (int b = 0; b < blocks; b++)
        {
            long at = firstIndex + (long)b * BlockFrames;
            engine.Write(Square(at, BlockFrames, halfPeriod), default, startsAfterDiscontinuity: false, dropped);
            if (engine.TakeRecord() is { } record)
                records.Add(record);
        }

        return records;
    }

    [Fact]
    public void AHoldoffLongerThanTheRecord_SuppressesTheTriggersInsideIt()
    {
        // THE regression, and it was total: the holdoff did nothing at all, on any mode and any
        // trigger kind but Stimulus. ReArmScanner ran a plain Reset() after every committed
        // record, which cleared the scanner's own countdown -- and the engine re-arms the moment a
        // record has filled, so the countdown was thrown away before it had ever had anything to
        // suppress. The only thing that ever delayed the next trigger was the fill.
        //
        // A square wave of half-period 512 frames has a rising edge every 1024. The record is 1024
        // frames with 256 of pre-trigger, so the fill is over 768 frames after the event and the
        // next edge is free to fire; a 5000-frame holdoff has to swallow the four edges inside it.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 256, mode: ScopeRunMode.Normal), 0);

        var records = Feed(engine, blocks: 8, halfPeriod: 512);

        var (_, held) = NewEngine();
        held.Arm(
            Spec(recordFrames: 1024, preTriggerFrames: 256, mode: ScopeRunMode.Normal, holdoffFrames: 5000),
            0);

        var heldRecords = Feed(held, blocks: 8, halfPeriod: 512);

        Assert.True(records.Count > heldRecords.Count,
            $"the holdoff suppressed nothing: {records.Count} records without it, {heldRecords.Count} with.");

        // And what it does keep is spaced by the holdoff rather than by the fill: every pair of
        // successive triggers is at least the holdoff apart.
        for (int i = 1; i < heldRecords.Count; i++)
        {
            double gap = heldRecords[i].TriggerPosition - heldRecords[i - 1].TriggerPosition;
            Assert.True(gap >= 5000, $"records {i - 1} and {i} are {gap} frames apart, inside the 5000-frame holdoff.");
        }
    }

    [Fact]
    public void AHoldoffShorterThanTheFill_ChangesNothing()
    {
        // The bound a scope cannot beat, stated so it is not mistaken for the bug above: it cannot
        // re-trigger before it has finished acquiring, so a holdoff inside the post-trigger fill is
        // correctly invisible. 768 frames of fill here against a 300-frame holdoff.
        var (_, plain) = NewEngine();
        plain.Arm(Spec(recordFrames: 1024, preTriggerFrames: 256, mode: ScopeRunMode.Normal), 0);

        var (_, held) = NewEngine();
        held.Arm(
            Spec(recordFrames: 1024, preTriggerFrames: 256, mode: ScopeRunMode.Normal, holdoffFrames: 300),
            0);

        Assert.Equal(
            Feed(plain, blocks: 8, halfPeriod: 512).Select(r => r.TriggerPosition),
            Feed(held, blocks: 8, halfPeriod: 512).Select(r => r.TriggerPosition));
    }

    [Fact]
    public void ABreakInTheStream_ClearsTheHoldoffRatherThanCarryingItOver()
    {
        // The other side of keepHoldoff, and why the discontinuity path does not pass it: across a
        // hole the sample index has advanced by fewer frames than the wall clock has, so a holdoff
        // carried over one would hold for longer than it was set to. The stream state goes with it,
        // which is what Reset has always been for.
        var (buffer, engine) = NewEngine();
        engine.Arm(
            Spec(recordFrames: 1024, preTriggerFrames: 256, mode: ScopeRunMode.Normal, holdoffFrames: 5000),
            0);

        Feed(engine, blocks: 2, halfPeriod: 512);

        // A block flagged as following a break: the scanner is fully reset, holdoff included.
        engine.Write(Square(2L * BlockFrames, BlockFrames, 512), default, startsAfterDiscontinuity: true, 0);
        _ = buffer;

        // The first record after the break is taken on the next edge rather than waiting out the
        // rest of a holdoff booked before it.
        var after = Feed(engine, blocks: 3, halfPeriod: 512, firstIndex: 3L * BlockFrames);
        Assert.NotEmpty(after);
    }

    [Fact]
    public void AnEventEarlyInABlockFarLongerThanTheRecord_IsStillCaught()
    {
        // THE regression, and it had been there since the engine was written. The capture buffer
        // was sized at twice the record, which with a 4 ms record at 192 kS/s is 1536 frames --
        // shorter than the 4096-frame block the device delivers. So by the time a block had been
        // written, the oldest of its own samples were already gone: `Oldest` sat two thirds of the
        // way into the block just delivered, and a hit before that point was refused for want of
        // pre-trigger history it could never have had.
        //
        // On an ordinary waveform nothing looks wrong -- a 1 kHz tone has a crossing in the
        // scannable part every time -- so what it cost was a ONE-SHOT event landing in the other
        // three fifths of the stream, which is the one thing Single exists for. The dropout
        // trigger is what exposed it: its event is a deadline rather than a feature of the signal,
        // so it lands wherever the arithmetic puts it.
        //
        // Here the signal is flat except for one rising step 100 frames into the second block --
        // the only crossing in the whole stream, and far too early in its block to survive the old
        // depth.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 768, preTriggerFrames: 384), droppedTotal: 0);

        var records = new List<ScopeRecord>();
        for (int b = 0; b < 4; b++)
        {
            var block = new float[BlockFrames * 2];
            for (int f = 0; f < BlockFrames; f++)
            {
                long i = ((long)b * BlockFrames) + f;
                float v = i >= BlockFrames + 100 ? 1f : -1f;
                block[f * 2] = v;
                block[(f * 2) + 1] = v;
            }

            engine.Write(block, default, startsAfterDiscontinuity: false, 0);
            if (engine.TakeRecord() is { } record)
                records.Add(record);
        }

        var caught = Assert.Single(records);
        Assert.Equal(768, caught.FrameCount);

        // Placed on the step: the pre-trigger half is the flat low stretch before it.
        Assert.Equal(-1.0, caught.Channels[0][0], 6);
        Assert.Equal(-1.0, caught.Channels[0][383], 6);
        Assert.Equal(1.0, caught.Channels[0][384], 6);
    }

    [Fact]
    public void ARecordCarriesTheSamplesFromBeforeItsTrigger()
    {
        // The property the whole design exists for. The square is -1 before each rising edge and
        // +1 after, so a correctly placed record is negative throughout its pre-trigger half and
        // positive at the trigger.
        // 256 frames of pre-trigger against a 512-frame half period, so the whole pre-trigger
        // window sits inside the low half and any misplacement shows as a sign.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 2048, preTriggerFrames: 256), droppedTotal: 0);

        var records = Feed(engine, blocks: 3);

        var record = Assert.Single(records);
        Assert.Equal(2048, record.FrameCount);
        Assert.Equal(2, record.ChannelCount);

        Assert.Equal(-1.0, record.Channels[0][0], 6);
        Assert.Equal(-1.0, record.Channels[0][255], 6);
        Assert.Equal(1.0, record.Channels[0][256], 6);

        // t = 0 is the trigger, and everything before it is negative in time.
        Assert.True(record.TimeAt(0) < 0.0);
        Assert.Equal(-255.5 / SampleRateHz, record.TimeAt(0), 9);
    }

    [Fact]
    public void ARecordCarriesSixteenSamplesOfContextEitherSide_AndTheyAreTheStreamsOwn()
    {
        // The sin(x)/x kernel reaches 16 samples either side of every point it draws; with nothing
        // past the record's ends it renormalised, and the first and last 16 samples of every record
        // drawn whole wobbled by a few percent. A square of 16-sample halves makes any misplacement
        // of the context by up to fifteen samples show as a sign; rising edges at 16, 48, 80..., so
        // with 20 of pre-trigger the first record starts at 28 and has all its context behind it.
        const int halfPeriod = 16;
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 20), droppedTotal: 0);

        var record = Assert.Single(Feed(engine, blocks: 3, halfPeriod: halfPeriod));

        static double Expected(long i, int channel) => ((i / halfPeriod) % 2 == 0 ? -1.0 : 1.0) + (channel * 10.0);

        for (int ch = 0; ch < 2; ch++)
        {
            var before = record.ContextBefore![ch];
            var after = record.ContextAfter![ch];
            Assert.Equal(ScopeRecord.ContextFrames, before.Length);
            Assert.Equal(ScopeRecord.ContextFrames, after.Length);

            for (int k = 0; k < before.Length; k++)
                Assert.Equal(Expected(record.FirstIndex - before.Length + k, ch), before[k], 6);
            for (int k = 0; k < after.Length; k++)
                Assert.Equal(Expected(record.FirstIndex + record.FrameCount + k, ch), after[k], 6);
        }
    }

    [Fact]
    public void AForcedRecord_IsPlacedSoItStillHasContextAfterIt()
    {
        // Auto used to end a forced record on the newest sample, leaving nothing after it -- and an
        // untriggered input is exactly where somebody looks at the raw waveform.
        var (_, engine) = NewEngine();
        var spec = Spec(recordFrames: 2048, preTriggerFrames: 1024, mode: ScopeRunMode.Auto, autoTimeoutFrames: 4096)
            with { Trigger = TriggerSpec.Edge(5.0) };
        engine.Arm(spec, droppedTotal: 0);

        var records = Feed(engine, blocks: 6);

        Assert.NotEmpty(records);
        Assert.All(records, r =>
        {
            Assert.True(r.Forced);
            Assert.Equal(ScopeRecord.ContextFrames, r.ContextAfter![0].Length);
        });
    }

    [Fact]
    public void ARecordAtTheVeryStartOfTheStream_HasNoContextBefore_AndIsStillTaken()
    {
        // The context is a drawing nicety and never a reason to refuse a record: a trigger whose
        // pre-trigger starts on the stream's first sample is taken with nothing before it.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 512), droppedTotal: 0);

        var record = Assert.Single(Feed(engine, blocks: 2));

        Assert.Equal(0, record.FirstIndex);
        Assert.Null(record.ContextBefore);
        Assert.NotNull(record.ContextAfter);
    }

    [Fact]
    public void TheTriggerSitsBetweenTwoSamples_NotOnOne()
    {
        // A step from -1 to +1 crosses zero half way between the two samples that straddle it, and
        // that half sample is carried into the record rather than rounded away. So the frame the
        // record is anchored on is within half a sample of t = 0, and never further.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 2048, preTriggerFrames: 256), droppedTotal: 0);

        var record = Assert.Single(Feed(engine, blocks: 3));

        Assert.Equal(0.5 / SampleRateHz, record.TimeAt(256), 12);
        Assert.InRange(Math.Abs(record.TimeAt(256)), 0.0, 0.5 / SampleRateHz);
        Assert.Equal(255.5 / SampleRateHz, record.TriggerOffsetS, 9);
    }

    [Fact]
    public void AllPreTrigger_EndsTheRecordAtTheTrigger()
    {
        // 100 % pre-trigger: everything drawn happened before the event. Free here because the
        // buffer already holds the history; on a scope that captures forward from its trigger it
        // is not available at all.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 1024), droppedTotal: 0);

        var record = Assert.Single(Feed(engine, blocks: 3));

        Assert.True(record.TimeAt(record.FrameCount - 1) <= 0.0);
        Assert.Equal(-1.0, record.Channels[0][^1], 6);
    }

    [Fact]
    public void NoPreTrigger_StartsTheRecordAtTheTrigger()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 0), droppedTotal: 0);

        var record = Assert.Single(Feed(engine, blocks: 3));

        // Anchored on the first sample at or above the level; t = 0 is the interpolated crossing
        // half a sample before it.
        Assert.Equal(1.0, record.Channels[0][0], 6);
        Assert.Equal(0.5 / SampleRateHz, record.TimeAt(0), 12);
    }

    [Fact]
    public void Single_DeliversOnceAndHolds()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(mode: ScopeRunMode.Single), droppedTotal: 0);

        var records = Feed(engine, blocks: 8);

        Assert.Single(records);
        Assert.Equal(ScopeEngineState.Held, engine.State);
    }

    [Fact]
    public void Normal_KeepsDelivering()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal), droppedTotal: 0);

        var records = Feed(engine, blocks: 8);

        Assert.True(records.Count >= 4, $"expected a record most blocks, got {records.Count}");
        Assert.Equal(ScopeEngineState.Waiting, engine.State);
        foreach (var record in records)
            Assert.False(record.Forced);
    }

    [Fact]
    public void ARecordIsNeverHandedOverTwice()
    {
        // A consumer polling TakeRecord must not be able to draw one capture twice and count it as
        // two, which is what a statistics accumulator would do with it.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(), droppedTotal: 0);
        Feed(engine, blocks: 3);

        Assert.Null(engine.TakeRecord());
    }

    [Fact]
    public void Auto_TakesARecordWhenNothingQualifies_AndSaysSo()
    {
        // A level nothing reaches. Without the timeout the screen stays blank and a mis-set level
        // is indistinguishable from a dead input; with it, the flag is what stops the forced trace
        // passing for a triggered one.
        var (_, engine) = NewEngine();
        var spec = Spec(recordFrames: 2048, preTriggerFrames: 1024, mode: ScopeRunMode.Auto, autoTimeoutFrames: 4096)
            with { Trigger = TriggerSpec.Edge(5.0) };
        engine.Arm(spec, droppedTotal: 0);

        var records = Feed(engine, blocks: 6);

        Assert.NotEmpty(records);
        Assert.All(records, r => Assert.True(r.Forced));
    }

    [Fact]
    public void Auto_PrefersARealTriggerOverItsTimeout()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Auto, autoTimeoutFrames: 4096), droppedTotal: 0);

        var records = Feed(engine, blocks: 6);

        Assert.NotEmpty(records);
        Assert.All(records, r => Assert.False(r.Forced));
    }

    [Fact]
    public void ABreakWhileTheRecordIsFilling_ThrowsTheRecordAway()
    {
        // The two halves either side of an input-range step were never adjacent, so a record drawn
        // across them shows a step the DUT never made.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 4096, preTriggerFrames: 2048), droppedTotal: 0);

        // One block to trigger in, then the break lands before the record is whole.
        engine.Write(Square(0, BlockFrames, 512), default, startsAfterDiscontinuity: false, 0);
        Assert.Null(engine.TakeRecord());
        Assert.Equal(ScopeEngineState.Filling, engine.State);

        engine.Write(Square(BlockFrames, BlockFrames, 512), default, startsAfterDiscontinuity: true, 0);

        Assert.Null(engine.TakeRecord());
        Assert.Equal(ScopeEngineState.Waiting, engine.State);
    }

    [Fact]
    public void AfterABreak_NothingIsTriggeredUntilTheHoldoffHasPassed()
    {
        // The 24 dB attenuator release: ~1.05 s of samples reading exactly 24 dB low, of which
        // ONLY THE FIRST block carries the discontinuity flag. The flag bounds the splice; this
        // holdoff is what bounds the wrong levels after it.
        var (_, engine) = NewEngine();
        engine.Arm(
            Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal, discontinuityHoldoffFrames: 3 * BlockFrames),
            droppedTotal: 0);

        engine.Write(Square(0, BlockFrames, 512), default, startsAfterDiscontinuity: true, 0);
        var during = new List<ScopeRecord>();
        for (int b = 1; b <= 3; b++)
        {
            engine.Write(Square((long)b * BlockFrames, BlockFrames, 512), default, startsAfterDiscontinuity: false, 0);
            if (engine.TakeRecord() is { } r)
                during.Add(r);
        }

        Assert.Empty(during);

        var after = Feed(engine, blocks: 3, firstIndex: 4L * BlockFrames);
        Assert.NotEmpty(after);
    }

    [Fact]
    public void ADroppedBlockDuringTheRecord_MarksItSpliced()
    {
        // Counted by movement, never by the absolute value -- the device's counters are
        // per-acquisition and a stale total would read exactly like a fresh fault.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 4096, preTriggerFrames: 2048), droppedTotal: 7);

        engine.Write(Square(0, BlockFrames, 512), default, startsAfterDiscontinuity: false, 7);
        engine.Write(Square(BlockFrames, BlockFrames, 512), default, startsAfterDiscontinuity: false, 9);

        var record = engine.TakeRecord();
        Assert.NotNull(record);
        Assert.True(record!.Spliced);
    }

    [Fact]
    public void AnUndisturbedRecord_IsNotMarkedSpliced()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(), droppedTotal: 7);

        var record = Assert.Single(Feed(engine, blocks: 3, dropped: 7));

        Assert.False(record.Spliced);
        Assert.False(record.Forced);
    }

    [Fact]
    public void BothChannelsComeFromTheSameInstant()
    {
        // The right channel is the left plus ten, so any slip between them shows as that constant
        // changing -- the set rule carried all the way through to a committed record.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(), droppedTotal: 0);

        var record = Assert.Single(Feed(engine, blocks: 3));

        for (int i = 0; i < record.FrameCount; i++)
            Assert.Equal(10.0, record.Channels[1][i] - record.Channels[0][i], 5);
    }

    [Fact]
    public void TheSamplesAreQuantisedToWhatWillBeStored()
    {
        // What is drawn and measured must be what lands in capture.pcm, or re-opening a saved
        // result shows a different Vpp for no reason a user could see.
        var (buffer, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 512), droppedTotal: 0);

        // A value with more precision than f32 can hold, on a signal that still triggers.
        var block = new float[BlockFrames * 2];
        for (int f = 0; f < BlockFrames; f++)
        {
            float v = (f / 512) % 2 == 0 ? -1f : 1f;
            block[f * 2] = v;
            block[f * 2 + 1] = v;
        }

        double[] scale = [1.0 / 3.0, 1.0 / 3.0];
        engine.Write(block, scale, startsAfterDiscontinuity: false, 0);
        engine.Write(block, scale, startsAfterDiscontinuity: false, 0);

        var record = engine.TakeRecord();
        Assert.NotNull(record);
        foreach (double v in record!.Channels[0])
            Assert.Equal((double)(float)v, v, 15);

        Assert.True(buffer.Newest > 0);
    }

    [Fact]
    public void Disarming_StopsCapturing()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(mode: ScopeRunMode.Normal), droppedTotal: 0);
        engine.Disarm();

        Assert.Equal(ScopeEngineState.Idle, engine.State);
        Assert.Empty(Feed(engine, blocks: 4));
    }

    /// <summary>
    /// Roll arms into its own state and commits nothing through the triggered hand-off — its
    /// record is the newest window, built when it is asked for. See <c>ScopeRollModeTests</c> for
    /// what it does do; this is only the half that says it does not scan.
    ///
    /// <para>It read <see cref="ScopeEngineState.Idle"/> here until 2026-11-18, which is what the
    /// mode actually did: idle means nothing is coming, so a Roll run produced no record ever.</para>
    /// </summary>
    [Fact]
    public void Roll_NeverScansForATrigger()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(mode: ScopeRunMode.Roll), droppedTotal: 0);

        Assert.Equal(ScopeEngineState.Rolling, engine.State);
        Assert.Empty(Feed(engine, blocks: 4));
    }

    [Fact]
    public void AKindTheEngineCannotBuild_IsRefusedAtArmingRatherThanIgnored()
    {
        // Every kind the enum names is implemented now, so this needs a value from outside it --
        // which is the case the default arm of BuildScanner is really for: a kind added to the enum
        // and not to the factory. What it must not do is throw on the pump thread at the top of the
        // next block, where it would take the stream down rather than the request that asked for it.
        var (_, engine) = NewEngine();
        var spec = Spec() with { Trigger = TriggerSpec.Edge(0.0) with { Kind = (TriggerKind)99 } };

        Assert.Throws<NotSupportedException>(() => engine.Arm(spec, droppedTotal: 0));
    }

    [Fact]
    public void ASettingAScannerRefuses_IsAlsoRefusedAtArming()
    {
        // The same rule one layer in: a dropout trigger with no timeout is refused by its own
        // constructor, and because the engine builds the scanner on the caller's thread that
        // refusal comes back to whoever asked rather than arriving on the stream.
        var (_, engine) = NewEngine();
        var spec = Spec() with
        {
            Trigger = new TriggerSpec(TriggerKind.Dropout, TriggerSource.ChannelA, TriggerSlope.Rising, 0.0),
        };

        Assert.Throws<ArgumentOutOfRangeException>(() => engine.Arm(spec, droppedTotal: 0));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2049)]
    public void ANonsensePreTrigger_IsRefused(int preTriggerFrames)
    {
        var (_, engine) = NewEngine();

        if (preTriggerFrames is 0 or 1)
        {
            // Legal: a record may be entirely post-trigger.
            engine.Arm(Spec(recordFrames: 2048, preTriggerFrames: preTriggerFrames), droppedTotal: 0);
            return;
        }

        Assert.Throws<ArgumentOutOfRangeException>(
            () => engine.Arm(Spec(recordFrames: 2048, preTriggerFrames: preTriggerFrames), droppedTotal: 0));
    }
    /// <summary>
    /// The report this was written for: in Normal, a level moved past the signal must stop the
    /// trace. It did not, because the level never reached the engine -- the only way to change it
    /// was a restart, and a restart is refused while the run that owns the session is going.
    /// </summary>
    [Fact]
    public void ARetunedLevelStopsACaptureThatWasTriggeringHappily()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal), droppedTotal: 0);

        Assert.NotEmpty(Feed(engine, blocks: 4));

        // Past the square's own +1, so nothing can cross it.
        engine.Retune(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal) with
        {
            Trigger = TriggerSpec.Edge(5.0),
        });

        Assert.Empty(Feed(engine, blocks: 4, firstIndex: 4L * BlockFrames));
        Assert.Equal(ScopeEngineState.Waiting, engine.State);
    }

    /// <summary>
    /// And the other way about, which is what makes it a retune rather than a stop: a level moved
    /// back onto the signal starts catching records again, with no arm in between.
    /// </summary>
    [Fact]
    public void ARetunedLevelStartsCatchingAgainWithoutBeingRearmed()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal) with
        {
            Trigger = TriggerSpec.Edge(5.0),
        }, droppedTotal: 0);

        Assert.Empty(Feed(engine, blocks: 4));

        engine.Retune(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal));

        Assert.NotEmpty(Feed(engine, blocks: 4, firstIndex: 4L * BlockFrames));
    }

    /// <summary>
    /// A retune is taken up on the stream's own thread, at the top of the next block -- it is built
    /// on the caller's, which is an HTTP thread, and that one may not touch the scan state.
    /// </summary>
    [Fact]
    public void ARetuneIsTakenUpOnTheNextBlockAndNotBefore()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal), droppedTotal: 0);

        var retuned = Spec(recordFrames: 2048, preTriggerFrames: 512, mode: ScopeRunMode.Normal);
        engine.Retune(retuned);

        Assert.Equal(1024, engine.Spec.RecordFrames);

        Feed(engine, blocks: 1);

        Assert.Equal(2048, engine.Spec.RecordFrames);
    }

    /// <summary>
    /// A fill in progress is abandoned: the record it was filling was triggered on settings the
    /// user has just replaced, so committing it would draw the old trigger under the new readout.
    /// </summary>
    [Fact]
    public void ARetuneAbandonsAFillInProgress()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 4096, preTriggerFrames: 2048, mode: ScopeRunMode.Normal), droppedTotal: 0);

        Feed(engine, blocks: 1);
        Assert.Equal(ScopeEngineState.Filling, engine.State);

        engine.Retune(Spec(recordFrames: 4096, preTriggerFrames: 2048, mode: ScopeRunMode.Normal) with
        {
            Trigger = TriggerSpec.Edge(5.0),
        });
        Feed(engine, blocks: 1, firstIndex: BlockFrames);

        Assert.Equal(ScopeEngineState.Waiting, engine.State);
    }

    /// <summary>
    /// What a retune must <i>not</i> throw away: the record already on screen. A level moved past
    /// the signal is exactly when the last capture has to stay -- a blank chart would read as the
    /// scope having broken rather than as the trigger having been set where nothing crosses it.
    /// </summary>
    [Fact]
    public void ARetuneKeepsTheRecordAlreadyCommitted()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal), droppedTotal: 0);

        // Fed without taking what it commits, so there is an uncollected record to lose.
        for (int b = 0; b < 2; b++)
            engine.Write(Square(b * BlockFrames, BlockFrames, 512), default, startsAfterDiscontinuity: false, 0);

        engine.Retune(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal) with
        {
            Trigger = TriggerSpec.Edge(5.0),
        });
        engine.Write(Square(2 * BlockFrames, BlockFrames, 512), default, startsAfterDiscontinuity: false, 0);

        Assert.NotNull(engine.TakeRecord());
    }

    /// <summary>
    /// A retune queued <i>before</i> the arm is honoured, which is not the obvious reading and is
    /// the one the runner needs: <c>StartAsync</c> sets its phase and spawns the run task, so the
    /// runner is Running -- and therefore retunable -- a moment before the task reaches
    /// <c>Arm</c>. A control turned in that moment reaches Retune first, and dropping the pending
    /// retune at the arm would lose it silently: a knob that did nothing.
    /// </summary>
    [Fact]
    public void ARetuneQueuedBeforeTheArmSurvivesIt()
    {
        var (_, engine) = NewEngine();
        engine.Retune(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal));
        engine.Arm(Spec(recordFrames: 2048, preTriggerFrames: 1024, mode: ScopeRunMode.Normal), droppedTotal: 0);

        Feed(engine, blocks: 1);

        Assert.Equal(1024, engine.Spec.RecordFrames);
    }

    /// <summary>
    /// Every record says which arm or retune caught it, and <c>Retune</c> hands back the number its
    /// own settings will carry.
    ///
    /// <para>A retune is taken up at the top of the next block, so the engine goes on committing
    /// under the settings just replaced for up to a block after the call returned. The runner
    /// starts an average again when the trigger moves, and without this stamp it has no way to
    /// tell a record caught at the old level from one caught at the new — so the first thing folded
    /// into the fresh average was routinely the last record of the old one.</para>
    /// </summary>
    [Fact]
    public void ARecordCarriesTheGenerationOfTheSettingsThatCaughtIt()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal), droppedTotal: 0);

        var before = Feed(engine, blocks: 3);
        Assert.NotEmpty(before);
        long armed = before[^1].SettingsGeneration;
        Assert.All(before, r => Assert.Equal(armed, r.SettingsGeneration));

        long retuned = engine.Retune(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal));
        Assert.True(retuned > armed, "a retune was handed a generation no newer than the arm it follows");

        // Nothing has been written since, so the engine has not taken the retune up yet: this is
        // the window the stamp exists for.
        var after = Feed(engine, blocks: 3, firstIndex: 3L * BlockFrames);
        Assert.NotEmpty(after);
        Assert.All(after, r => Assert.Equal(retuned, r.SettingsGeneration));

        // And a second one is newer again, so "at least this generation" is a usable test.
        Assert.True(engine.Retune(Spec(mode: ScopeRunMode.Normal)) > retuned);
    }

    // -----------------------------------------------------------------------
    // Force trigger
    // -----------------------------------------------------------------------

    /// <summary>A level the square wave never reaches, so nothing triggers unless it is forced.</summary>
    private static ScopeCaptureSpec Unreachable(int recordFrames = 1024, ScopeRunMode mode = ScopeRunMode.Normal) =>
        Spec(recordFrames: recordFrames, preTriggerFrames: recordFrames / 2, mode: mode) with { Trigger = TriggerSpec.Edge(100.0) };

    /// <summary>
    /// A Normal run on a level nothing crosses shows nothing at all, for as long as it is left — no
    /// trace to read a level off, nothing for 50 % or Autoset to measure. A forced record is Auto's
    /// own answer to that, given once and on request: placed to end just short of the newest sample, and
    /// flagged so nothing mistakes it for a triggered one.
    /// </summary>
    [Fact]
    public void AForcedTrigger_CommitsOneUntriggeredRecord_AndTheRunGoesOnWaiting()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Unreachable(), droppedTotal: 0);

        Assert.Empty(Feed(engine, blocks: 3));
        Assert.Equal(ScopeEngineState.Waiting, engine.State);

        Assert.True(engine.ForceTrigger());
        var forced = Feed(engine, blocks: 1, firstIndex: 3L * BlockFrames);

        var record = Assert.Single(forced);
        Assert.True(record.Forced);
        Assert.Equal(1024, record.FrameCount);
        // Ends the context short of the newest sample (the end of the fourth block), so there are
        // real samples after it for the reconstruction to reach into.
        Assert.Equal(4L * BlockFrames - 1024 - ScopeRecord.ContextFrames, record.FirstIndex);

        // Once: the request is spent, and Normal goes back to waiting for a real trigger.
        Assert.Empty(Feed(engine, blocks: 3, firstIndex: 4L * BlockFrames));
        Assert.Equal(ScopeEngineState.Waiting, engine.State);
    }

    /// <summary>A Single that is forced has its record and is finished, like any other Single.</summary>
    [Fact]
    public void AForcedSingle_IsHeld()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Unreachable(mode: ScopeRunMode.Single), droppedTotal: 0);
        Feed(engine, blocks: 1);

        engine.ForceTrigger();
        var record = Assert.Single(Feed(engine, blocks: 1, firstIndex: BlockFrames));

        Assert.True(record.Forced);
        Assert.Equal(ScopeEngineState.Held, engine.State);
    }

    /// <summary>
    /// A record needs its own length of contiguous samples behind it, which just after an arm it
    /// does not have. The request waits for them rather than being dropped — a press that did
    /// nothing because it came 40 ms too early is a button that does not work.
    /// </summary>
    [Fact]
    public void AForceAskedForBeforeARecordsWorthHasArrived_IsHonouredWhenItHas()
    {
        var (_, engine) = NewEngine();
        // Longer than one block, so the first block cannot hold it.
        engine.Arm(Unreachable(recordFrames: 6000), droppedTotal: 0);
        Assert.True(engine.ForceTrigger());

        Assert.Empty(Feed(engine, blocks: 1));

        var record = Assert.Single(Feed(engine, blocks: 1, firstIndex: BlockFrames));
        Assert.True(record.Forced);
        Assert.Equal(2L * BlockFrames - 6000 - ScopeRecord.ContextFrames, record.FirstIndex);
    }

    /// <summary>
    /// A real trigger that arrives while a force is outstanding answers it: a record is what was
    /// asked for, and one a trigger caught is the better record. The forced one is then not taken
    /// as well.
    /// </summary>
    [Fact]
    public void ARealTrigger_AnswersAnOutstandingForce()
    {
        var (_, engine) = NewEngine();
        // The square wave crosses this one every period.
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal), droppedTotal: 0);
        Assert.True(engine.ForceTrigger());

        var records = Feed(engine, blocks: 4);

        Assert.NotEmpty(records);
        Assert.All(records, r => Assert.False(r.Forced, "a force was taken although a trigger had already supplied the record"));
    }

    /// <summary>
    /// Nothing to force where the engine is not waiting for a trigger: Roll has none, an idle
    /// engine is not running, and a held Single is finished. The request is refused rather than
    /// left to fire on some later run.
    /// </summary>
    [Fact]
    public void AForce_IsRefusedWhereNothingIsWaitingForATrigger_AndDoesNotOutliveTheRun()
    {
        var (_, engine) = NewEngine();
        Assert.False(engine.ForceTrigger());

        engine.Arm(Unreachable(mode: ScopeRunMode.Roll) with { RollStepFrames = 512 }, droppedTotal: 0);
        Assert.False(engine.ForceTrigger());
        engine.Disarm();

        // Asked for, then the run ends before it could be honoured: the next run starts clean.
        engine.Arm(Unreachable(recordFrames: 6000), droppedTotal: 0);
        Assert.True(engine.ForceTrigger());
        engine.Disarm();

        engine.Arm(Unreachable(), droppedTotal: 0);
        Assert.Empty(Feed(engine, blocks: 4));
    }

    /// <summary>A retune that arrived as the run was ending must not re-arm a disarmed engine.</summary>
    [Fact]
    public void DisarmDropsARetuneThatHasNotBeenTakenUp()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal), droppedTotal: 0);

        engine.Retune(Spec(recordFrames: 1024, preTriggerFrames: 512, mode: ScopeRunMode.Normal));
        engine.Disarm();
        Feed(engine, blocks: 2);

        Assert.Equal(ScopeEngineState.Idle, engine.State);
    }

    /// <summary>
    /// A setting the engine cannot honour is an error on the request that asked for it, not an
    /// exception thrown later on the stream -- which is why the spec is validated and its scanner
    /// built on the caller's thread rather than at the top of the next block.
    /// </summary>
    [Fact]
    public void ARetuneToATriggerTheEngineRefusesIsRefusedOnTheCallersThread()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(mode: ScopeRunMode.Normal), droppedTotal: 0);

        // A runt with one threshold rather than two: a setting its own scanner refuses, which is
        // what a retune can realistically carry now that every kind is implemented.
        var spec = Spec(mode: ScopeRunMode.Normal) with
        {
            Trigger = new TriggerSpec(TriggerKind.Runt, TriggerSource.ChannelA, TriggerSlope.Rising, 0.0),
        };

        Assert.Throws<ArgumentOutOfRangeException>(() => engine.Retune(spec));

        // And the capture it was armed with is untouched.
        Assert.NotEmpty(Feed(engine, blocks: 3));
    }

    // -----------------------------------------------------------------------------------------
    // The stimulus settle -- the scope's own, because the pipeline's flush does not reach it
    // -----------------------------------------------------------------------------------------

    [Fact]
    public void ASettle_KeepsTheFirstRecordOffTheSamplesThatFollowAStimulusChange()
    {
        // The capture buffer is fed by a call of its own in PumpAsync, before the pipeline takes
        // the block -- so FlushAfterStimulusChange's discard never reaches it, and a scope armed
        // the instant a generator was configured triggers on audio that is still the old stimulus.
        var (buffer, engine) = NewEngine();
        engine.Arm(Spec(settleFrames: BlockFrames * 2), droppedTotal: 0);

        var records = Feed(engine, blocks: 6);

        Assert.Single(records);
        // Every sample of it, pre-trigger included, from after the settle.
        Assert.True(
            records[0].FirstIndex >= BlockFrames * 2,
            $"the record started at {records[0].FirstIndex}, inside the settle");
        Assert.Equal(BlockFrames * 2L, buffer.ContiguousFrom);
    }

    [Fact]
    public void WithNoSettle_TheFirstCrossingIsTaken()
    {
        // The control: the same feed with nothing booked triggers on the first crossing that has a
        // pre-trigger window behind it, which is what every run with no generator of its own wants.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(), droppedTotal: 0);

        var records = Feed(engine, blocks: 6);

        Assert.Single(records);
        Assert.True(records[0].FirstIndex < BlockFrames * 2, $"the record started at {records[0].FirstIndex}");
    }

    [Fact]
    public void ARetune_BooksNoSettleOfItsOwn()
    {
        // A retune changes no stimulus -- the endpoint refuses a generator on one -- so booking a
        // settle there would make every turn of a knob cost a few hundred milliseconds of stream.
        // The spec a retune carries has SettleFrames at its default for the same reason.
        var (buffer, engine) = NewEngine();
        engine.Arm(Spec(settleFrames: BlockFrames), droppedTotal: 0);
        Feed(engine, blocks: 2);

        long afterArm = buffer.ContiguousFrom;
        engine.Retune(Spec(settleFrames: BlockFrames));
        Feed(engine, blocks: 2);

        Assert.Equal(afterArm, buffer.ContiguousFrom);
    }

    [Fact]
    public void EveryCommittedRecord_IsCounted()
    {
        var (_, engine) = NewEngine();
        engine.Arm(Spec(mode: ScopeRunMode.Normal), droppedTotal: 0);

        var records = Feed(engine, blocks: 6);

        Assert.True(records.Count > 1, "the feed has to commit more than once for the count to mean anything");
        Assert.Equal(records.Count, engine.RecordsCommitted);
    }

    [Fact]
    public void TheCommitCount_AdvancesWhileNothingTakesTheRecords()
    {
        // The property the whole capture-rate diagnostic exists to show, pinned here rather than
        // inferred from a rate on screen. `_record` is ONE slot and FillIfReady overwrites it, so a
        // consumer slower than the commit rate silently loses the ones in between -- and until this
        // counter existed, nothing downstream could tell that from a device that had simply not
        // triggered. Note the deliberate absence of TakeRecord in the loop: that is the point.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(mode: ScopeRunMode.Normal), droppedTotal: 0);

        for (int b = 0; b < 6; b++)
            engine.Write(Square(b * BlockFrames, BlockFrames, halfPeriod: 512), default, startsAfterDiscontinuity: false, 0);

        Assert.True(engine.RecordsCommitted > 1, $"expected several commits, got {engine.RecordsCommitted}");

        // And exactly one survives to be collected, however many were committed.
        Assert.NotNull(engine.TakeRecord());
        Assert.Null(engine.TakeRecord());
    }

    [Fact]
    public void Arming_ZeroesTheCommitCount()
    {
        // Per acquisition, for the reason the drop counters are: a stale count reads exactly like
        // one that just happened, and this one's whole job is to be compared against another.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(mode: ScopeRunMode.Normal), droppedTotal: 0);
        Feed(engine, blocks: 4);
        Assert.True(engine.RecordsCommitted > 0);

        engine.Arm(Spec(mode: ScopeRunMode.Normal), droppedTotal: 0);

        Assert.Equal(0, engine.RecordsCommitted);
    }

    [Fact]
    public void Retuning_DoesNotZeroTheCommitCount()
    {
        // The trap. Retune lands in ApplyPending, which calls Take -- and Take is also the last
        // thing Arm does, so zeroing in Take would look right and would reset the count on every
        // turn of a knob. A trigger level is SET by dragging it, so the figure would be wrong
        // precisely while somebody is watching it. Fails against that implementation.
        var (_, engine) = NewEngine();
        engine.Arm(Spec(mode: ScopeRunMode.Normal), droppedTotal: 0);
        Feed(engine, blocks: 4);

        long before = engine.RecordsCommitted;
        Assert.True(before > 0, "the feed has to commit before a retune can be shown to keep the count");

        engine.Retune(Spec(mode: ScopeRunMode.Normal, preTriggerFrames: 512));
        Feed(engine, blocks: 2);

        Assert.True(
            engine.RecordsCommitted >= before,
            $"a retune must carry the count, not restart it: {before} before, {engine.RecordsCommitted} after");
    }
}
