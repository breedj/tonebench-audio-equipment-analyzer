using Tonebench.App.Streaming;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// The trigger coupling: what the scanner sees, against what the record holds.
///
/// <para><b>Two properties are what this is for, and they pull in opposite directions.</b> The
/// scanner has to see a <i>filtered</i> signal, or the reject does nothing; the record has to hold
/// the <i>raw</i> one, or the measurement is of a filter nobody asked to measure. Every case here
/// asserts one of the two, and the pair of them together is the whole feature.</para>
///
/// <para>The signals are built from figures rather than recorded: a tone on a hum at a stated ratio,
/// a tone under noise at a stated ratio. What is asserted is how many records a run commits, which
/// is the thing a reader actually meets — a trace that will not stand still is a run committing on
/// the wrong feature several times a cycle.</para>
/// </summary>
public class ScopeTriggerRejectTests
{
    private const double SampleRateHz = 192_000.0;
    private const int BlockFrames = 4096;

    /// <summary>
    /// A block of <paramref name="frames"/> stereo frames from a function of the absolute index.
    /// The right channel is the left, so a test that switches channel proves the channel rather
    /// than the signal.
    /// </summary>
    private static float[] Block(long firstIndex, int frames, Func<long, double> signal)
    {
        var block = new float[frames * 2];
        for (int f = 0; f < frames; f++)
        {
            float v = (float)signal(firstIndex + f);
            block[(f * 2) + 0] = v;
            block[(f * 2) + 1] = v;
        }

        return block;
    }

    private static ScopeCaptureSpec Spec(
        ScopeTriggerReject reject,
        ScopeRunMode mode = ScopeRunMode.Normal,
        int recordFrames = 2048,
        double levelV = 0.0,
        double hysteresisV = 0.0,
        TriggerSource source = TriggerSource.ChannelA) =>
        new(
            TriggerSpec.Edge(levelV, TriggerSlope.Rising, hysteresisV) with { Source = source },
            TriggerChannel: 0,
            RecordFrames: recordFrames,
            PreTriggerFrames: recordFrames / 2,
            Mode: mode,
            SampleRateHz: SampleRateHz,
            Reject: reject);

    private static (ScopeCaptureBuffer Buffer, ScopeTriggerEngine Engine) NewEngine()
    {
        var buffer = new ScopeCaptureBuffer(2, 16384);
        return (buffer, new ScopeTriggerEngine(buffer));
    }

    /// <summary>Feeds whole blocks and counts every record the engine commits.</summary>
    private static (int Records, List<ScopeRecord> Taken) Feed(
        ScopeTriggerEngine engine, int blocks, Func<long, double> signal, bool splice = false)
    {
        var taken = new List<ScopeRecord>();
        for (int b = 0; b < blocks; b++)
        {
            long at = (long)b * BlockFrames;
            engine.Write(
                Block(at, BlockFrames, signal), default,
                startsAfterDiscontinuity: splice && b == blocks / 2, droppedTotal: 0);
            if (engine.TakeRecord() is { } record)
                taken.Add(record);
        }

        return ((int)engine.RecordsCommitted, taken);
    }

    private static double Sine(long i, double freqHz, double amplitude = 1.0) =>
        amplitude * Math.Sin(2.0 * Math.PI * freqHz * i / SampleRateHz);

    /// <summary>
    /// How tightly a run's triggers lock to one feature of the signal: 1 is every record triggered
    /// at the same point of a <paramref name="freqHz"/> cycle, 0 is scattered over it.
    ///
    /// <para><b>This is the measurement, and counting records is not.</b> The engine commits at most
    /// one record per block whatever the trigger does, so a run firing on the wrong feature and one
    /// firing on the right one both saturate at the same count — which is what the first draft of
    /// these cases asserted, and why all three read 24 against 24. What a reader actually meets is
    /// whether the <b>trace stands still</b>: a trigger locked to a feature puts every record at the
    /// same phase of it, and one firing on something else scatters across it.</para>
    ///
    /// <para>The circular mean's resultant length rather than a spread in frames, because phase
    /// wraps: two triggers a hair either side of a cycle boundary are adjacent, and a plain
    /// standard deviation would call them a whole period apart. A constant <i>offset</i> counts as
    /// locked, which is right — the coupling delays the crossing it finds, and a fixed delay is a
    /// trace that stands still somewhere else.</para>
    /// </summary>
    private static double LockedTo(IReadOnlyList<ScopeRecord> records, double freqHz)
    {
        if (records.Count < 2)
            return 0.0;

        double period = SampleRateHz / freqHz;
        double re = 0.0;
        double im = 0.0;
        foreach (var record in records)
        {
            double angle = 2.0 * Math.PI * (record.TriggerPosition % period) / period;
            re += Math.Cos(angle);
            im += Math.Sin(angle);
        }

        return double.Hypot(re, im) / records.Count;
    }

    // ----------------------------------------------------------------- LF reject

    /// <summary>
    /// A signal riding on hum has its trigger point <b>displaced</b> by the hum, so the trace walks
    /// — and the reject puts it back.
    ///
    /// <para><b>What hum does to an edge trigger is worth stating, because the obvious model is
    /// wrong and the first draft of this case was written to it.</b> It does not make the trigger
    /// fire at the hum's rate: the last crossing before any point is almost always the fast
    /// component's, so the trigger lands on the signal either way. What the hum does is move
    /// <i>where</i> on the signal's cycle that crossing is — the sum crosses zero where
    /// <c>signal = −hum</c>, so the phase shifts by <c>arcsin(hum/amplitude)</c> and shifts again on
    /// the next record, because the hum has moved. That is exactly the complaint a reader brings:
    /// the trace will not stand still.</para>
    ///
    /// <para>So the hum here is comparable to the signal rather than far above it — 0.24 V against
    /// 0.25 — which puts the displacement at up to ±74° of the signal's own cycle.</para>
    /// </summary>
    [Fact]
    public void ASignalOnHum_HasItsTriggerDisplacedUntilTheLfRejectIsOn()
    {
        // 2 kHz at 0.25 V on 50 Hz at 0.24 V.
        double Signal(long i) => Sine(i, 50.0, 0.24) + Sine(i, 2000.0, 0.25);

        var (_, plain) = NewEngine();
        plain.Arm(Spec(ScopeTriggerReject.None), 0);
        var (_, withoutReject) = Feed(plain, 24, Signal);

        var (_, rejected) = NewEngine();
        rejected.Arm(Spec(new ScopeTriggerReject(LfReject: true, LfHz: 1000.0)), 0);
        var (_, withReject) = Feed(rejected, 24, Signal);

        Assert.True(withoutReject.Count >= 8 && withReject.Count >= 8, "not enough records to judge");

        double walking = LockedTo(withoutReject, 2000.0);
        double still = LockedTo(withReject, 2000.0);

        Assert.True(still > 0.98, $"with the reject the trace is still locked at {still:0.###}");
        Assert.True(walking < 0.9, $"without the reject the trace is already locked at {walking:0.###}");
    }

    /// <summary>
    /// And the records it takes are of the <b>unfiltered</b> signal, which is the other half: the
    /// hum is still in the samples, at the amplitude it was sent at.
    ///
    /// <para>Asserted against the figure the block was built with rather than against the
    /// unfiltered run's own record — a comparison between two runs would pass if both were
    /// filtered.</para>
    /// </summary>
    [Fact]
    public void TheRecordHoldsTheRawSignal_HumAndAll()
    {
        // The hum large this time, since what is being asserted is that it survives into the
        // record: 1 V of it against 0.25 V of signal.
        double Signal(long i) => Sine(i, 50.0, 1.0) + Sine(i, 2000.0, 0.25);

        var (_, engine) = NewEngine();
        engine.Arm(Spec(new ScopeTriggerReject(LfReject: true, LfHz: 1000.0)), 0);
        var (_, taken) = Feed(engine, 24, Signal);

        Assert.NotEmpty(taken);

        // A raw record reaches past 1 V somewhere in its 2048 frames (10.7 ms, half a hum cycle).
        // Filtered at 1 kHz the hum would be 26 dB down and nothing would come near it.
        double peak = 0.0;
        foreach (var record in taken)
        {
            foreach (double v in record.Channels[0])
                peak = Math.Max(peak, Math.Abs(v));
        }

        Assert.True(peak > 0.9, $"the records' peak is {peak:0.###} V, so the hum is not in them");
    }

    // ----------------------------------------------------------------- HF reject

    /// <summary>
    /// A slow signal under noise triggers on the <b>noise</b> without the reject: every excursion
    /// through the level is a crossing, so the run commits as fast as it can re-arm and the trace
    /// never stands still.
    ///
    /// <para>Hysteresis is the only lever without this control and it is a <i>level</i>: it can be
    /// set past the noise, but then it is also past a small signal. The reject is a frequency,
    /// which is the axis the two differ on.</para>
    /// </summary>
    [Fact]
    public void ASignalUnderNoise_HasItsTriggerDisplacedUntilTheHfRejectIsOn()
    {
        // 100 Hz at 1 V under a 40 kHz component at 0.9 V -- deterministic rather than random, so
        // the case is the same on every run, and well above the reject's corner.
        //
        // The displacement is the mirror of the hum case's and is the one hysteresis cannot help
        // with: the noise crosses the level every 2.4 frames, so the trigger takes whichever of
        // those crossings comes first, and that is up to 0.9 V / (2*pi*100 V/s) = 1.4 ms early --
        // a seventh of the 100 Hz cycle the reader is looking at.
        double Signal(long i) => Sine(i, 100.0, 1.0) + Sine(i, 40_000.0, 0.9);

        // Both runs carry the same hysteresis, and it is in the case rather than beside it: the two
        // controls answer different halves of this and a reader needs both. A one-pole reject at
        // 1 kHz leaves 40 kHz about 32 dB down -- 0.023 V, which is small but not nothing, and a
        // rising-edge trigger at 0 V still finds rising crossings in it at the FALLING edge of the
        // signal, where it passes through zero. Measured without hysteresis: the triggers lock to
        // two phases 964 frames apart, which is exactly the two crossings of the 100 Hz cycle.
        // Hysteresis past the residue removes the second; hysteresis ALONE cannot touch the
        // unfiltered case, where the noise is 0.9 V.
        const double Hysteresis = 0.1;

        var (_, plain) = NewEngine();
        plain.Arm(Spec(ScopeTriggerReject.None, recordFrames: 512, hysteresisV: Hysteresis), 0);
        var (_, withoutReject) = Feed(plain, 24, Signal);

        var (_, rejected) = NewEngine();
        rejected.Arm(
            Spec(
                new ScopeTriggerReject(HfReject: true, HfHz: 1000.0),
                recordFrames: 512,
                hysteresisV: Hysteresis),
            0);
        var (_, withReject) = Feed(rejected, 24, Signal);

        Assert.True(withoutReject.Count >= 8 && withReject.Count >= 8, "not enough records to judge");

        double still = LockedTo(withReject, 100.0);
        double walking = LockedTo(withoutReject, 100.0);

        Assert.True(still > 0.98, $"with the reject the trace is still locked at {still:0.###}");
        Assert.True(walking < 0.9, $"without the reject the trace is already locked at {walking:0.###}");
    }

    // ----------------------------------------------------------------- what it does not touch

    /// <summary>
    /// With neither leg on, the engine behaves exactly as it did before any of this existed — the
    /// same records, from the same samples.
    /// </summary>
    [Fact]
    public void WithNeitherLegOn_NothingChanges()
    {
        double Signal(long i) => Sine(i, 1000.0);

        var (_, before) = NewEngine();
        before.Arm(Spec(ScopeTriggerReject.None), 0);
        var (plainCount, plainTaken) = Feed(before, 12, Signal);

        var (_, after) = NewEngine();
        after.Arm(Spec(default), 0);
        var (defaultCount, defaultTaken) = Feed(after, 12, Signal);

        Assert.Equal(plainCount, defaultCount);
        Assert.Equal(plainTaken[0].TriggerPosition, defaultTaken[0].TriggerPosition);
        Assert.Equal(plainTaken[0].Channels[0], defaultTaken[0].Channels[0]);
    }

    /// <summary>
    /// A <see cref="TriggerSource.Stimulus"/> trigger reads no samples, so no filter is built for
    /// one however the reject is set — and the setting is kept rather than refused, so switching
    /// the source back brings it with it.
    /// </summary>
    [Fact]
    public void UnderTheStimulusSource_TheRejectIsNotInThePath()
    {
        double Signal(long i) => Sine(i, 1000.0);

        var spec = Spec(
            new ScopeTriggerReject(LfReject: true, LfHz: 5000.0),
            source: TriggerSource.Stimulus) with
        { StimulusPeriodFrames = 1920 };

        var (_, engine) = NewEngine();
        engine.Arm(spec, 0);
        var (records, taken) = Feed(engine, 12, Signal);

        // It still triggers -- on the stimulus repeat, which reads no samples at all -- and the
        // reject has had no part in it.
        Assert.True(records > 0);
        Assert.NotEmpty(taken);
        Assert.Equal(spec.Reject, engine.Spec.Reject);
    }

    // ----------------------------------------------------------------- the filter's own state

    /// <summary>
    /// A retune that leaves the coupling alone <b>keeps the filter's state</b>, which is what stops
    /// every turn of a knob putting the filter's own settling step in front of the scanner.
    ///
    /// <para>Asserted as a comparison between a run that is retuned mid-way and one that is not: a
    /// filter restarted on the retune reads its own step as signal and commits a record the
    /// untouched run does not. A trigger level is <i>set</i> by dragging it, so this would fire
    /// throughout the drag.</para>
    /// </summary>
    [Fact]
    public void ARetuneThatLeavesTheCouplingAlone_DoesNotRestartTheFilter()
    {
        // A steady DC offset with a small tone on it: with the LF reject on, the offset is filtered
        // away and the scanner sees the tone about zero -- unless the filter is restarted, when the
        // offset reappears as a step and crosses the level.
        double Signal(long i) => 5.0 + Sine(i, 2000.0, 0.05);

        var reject = new ScopeTriggerReject(LfReject: true, LfHz: 200.0);

        var (_, steady) = NewEngine();
        steady.Arm(Spec(reject, levelV: 1.0, recordFrames: 512), 0);
        var (untouched, _) = Feed(steady, 16, Signal);

        var (_, retuned) = NewEngine();
        retuned.Arm(Spec(reject, levelV: 1.0, recordFrames: 512), 0);
        for (int b = 0; b < 16; b++)
        {
            // A knob turned on every block, changing nothing about the coupling.
            if (b > 2)
                retuned.Retune(Spec(reject, levelV: 1.0, recordFrames: 512));

            retuned.Write(Block((long)b * BlockFrames, BlockFrames, Signal), default, false, 0);
            retuned.TakeRecord();
        }

        Assert.Equal(0, untouched);
        Assert.Equal(0, (int)retuned.RecordsCommitted);
    }

    /// <summary>
    /// A retune that <i>changes</i> the coupling rebuilds it, so a reject switched on mid-run takes
    /// effect — which is the whole point of the controls being retunable.
    /// </summary>
    [Fact]
    public void ARetuneThatChangesTheCoupling_TakesEffect()
    {
        double Signal(long i) => Sine(i, 50.0, 0.24) + Sine(i, 2000.0, 0.25);

        var (_, engine) = NewEngine();
        engine.Arm(Spec(ScopeTriggerReject.None), 0);

        var before = new List<ScopeRecord>();
        var after = new List<ScopeRecord>();
        for (int b = 0; b < 24; b++)
        {
            // Switched on half way, which is the gesture: a reader turns it on while watching.
            if (b == 12)
                engine.Retune(Spec(new ScopeTriggerReject(LfReject: true, LfHz: 1000.0)));

            engine.Write(Block((long)b * BlockFrames, BlockFrames, Signal), default, false, 0);
            if (engine.TakeRecord() is { } record)
                (b < 12 ? before : after).Add(record);
        }

        Assert.True(before.Count >= 6 && after.Count >= 6, "not enough records to judge");

        // The FIRST record after the switch is left out, and that is a property rather than a
        // tolerance: a coupling switched on has no state to carry, so its filter starts from zero
        // and reads the signal's instantaneous level as a step -- a transient of about 1/(2*pi*fc),
        // 159 us at this corner, which is long enough to displace one crossing. There is nothing to
        // be done about it (there is no earlier state to have kept) and nothing to hide: it is one
        // record, on a deliberate press, and the records after it stand still.
        var settled = after.Skip(1).ToList();

        Assert.True(LockedTo(before, 2000.0) < 0.9, $"before: already locked at {LockedTo(before, 2000.0):0.###}");
        Assert.True(LockedTo(settled, 2000.0) > 0.98, $"after: locked at {LockedTo(settled, 2000.0):0.###}");
    }

    /// <summary>
    /// A splice resets the filter, for the reason the scanner is reset on one: the samples either
    /// side are not adjacent, so running state across the join is a transient the filter invented.
    ///
    /// <para>What makes it safe is that the discontinuity holdoff — a whole record — keeps the
    /// settling that follows out of a trigger decision. Asserted as the records being no more
    /// numerous with a splice than without, so a filter restart cannot smuggle one in.</para>
    /// </summary>
    [Fact]
    public void ASpliceResetsTheFilter_WithoutCommittingOnItsOwnTransient()
    {
        double Signal(long i) => 5.0 + Sine(i, 2000.0, 0.05);

        var reject = new ScopeTriggerReject(LfReject: true, LfHz: 200.0);
        var spec = Spec(reject, levelV: 1.0, recordFrames: 512) with
        { DiscontinuityHoldoffFrames = 512 };

        var (_, engine) = NewEngine();
        engine.Arm(spec, 0);
        var (records, _) = Feed(engine, 16, Signal, splice: true);

        Assert.Equal(0, records);
    }
}
