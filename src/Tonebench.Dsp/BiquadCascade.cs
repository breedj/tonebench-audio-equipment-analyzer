namespace Tonebench.Dsp;

/// <summary>
/// The stateful form of a cascade: direct-form II transposed, one pair of state variables per
/// section.
///
/// <para>Transposed rather than the plain direct form II, which is the usual choice for a float
/// cascade and the one <c>SimulatedDut</c>'s own biquad already makes: it has the better rounding
/// behaviour at low corner frequencies, where the plain form's internal state grows by the inverse
/// of the corner's fraction of the rate and a 20 Hz corner at 192 kS/s is already four orders.</para>
///
/// <para>State laid out as a flat <c>[section*2 + n]</c> array rather than one object per section,
/// for the same reason <c>SimulatedDut</c>'s is: this runs per sample on the acquisition
/// path, and a pointer chase per section per sample is the one cost that would be felt.</para>
/// </summary>
public sealed class BiquadCascade
{
    private readonly BiquadSection[] _sections;
    private readonly double[] _state;

    public BiquadCascade(ReadOnlySpan<BiquadSection> sections)
    {
        _sections = sections.ToArray();
        _state = new double[_sections.Length * 2];
    }

    /// <summary>How many sections this cascade holds. Zero is unity, and <see cref="Process"/> is a no-op.</summary>
    public int SectionCount => _sections.Length;

    /// <summary>
    /// Clears the state, so the next sample is filtered as if nothing had come before.
    ///
    /// <para>What every flush has to call. A cascade carrying state from before a stimulus change
    /// puts the <i>old</i> signal's ringing at the front of the new record — which is the same
    /// class of fault the capture delay exists for, arriving from inside the filter rather than
    /// from the DUT.</para>
    /// </summary>
    public void Reset() => Array.Clear(_state);

    /// <summary>One sample through every section, in order.</summary>
    public double Process(double x)
    {
        for (int i = 0; i < _sections.Length; i++)
        {
            var s = _sections[i];
            int b = i * 2;
            double y = s.B0 * x + _state[b];
            _state[b] = s.B1 * x - s.A1 * y + _state[b + 1];
            _state[b + 1] = s.B2 * x - s.A2 * y;
            x = y;
        }

        return x;
    }

    /// <summary>A block, in place.</summary>
    public void Process(Span<double> samples)
    {
        if (_sections.Length == 0)
            return;

        for (int i = 0; i < samples.Length; i++)
            samples[i] = Process(samples[i]);
    }

    /// <summary>
    /// Filters one period of a periodic signal <b>circularly</b>: the answer is what the filter
    /// would be producing if that period had been repeating for ever.
    ///
    /// <para><b>This is the whole reason the stimulus side of filtering is cheap.</b> Every
    /// stimulus that gets a table here is periodic over a whole number of frames — the chirp's own
    /// rule — so one period can be filtered once, offline, where time is free, and then played on a
    /// loop. There is no per-sample filtering in the transfer loop at all, which is what keeps the
    /// one place this project refuses to put work out of this entirely.</para>
    ///
    /// <para><b>Circular, because a loop has no edges.</b> Filtering the period as if it began at
    /// sample 0 leaves the cascade's start-up transient at the front of every repeat — a click once
    /// per loop, ours rather than the signal's, and at a low corner a large one. Running the buffer
    /// round several times and keeping the last lap settles the state into the one a for-ever
    /// signal would have produced, so the end runs into the beginning exactly. It is the same
    /// answer <c>ArbitraryWaveformLoader.Resample</c> reaches by wrapping its kernel, and the
    /// reverse of the removed display filter's problem, which was a <i>record</i> with genuinely
    /// nothing outside it.</para>
    ///
    /// <para>The lap count comes from <see cref="Biquad.SettlingFrames"/> rather than being
    /// chosen: a gentle corner settles in a fraction of one lap and a high-Q notch at the bottom of
    /// the band can want thousands of them.</para>
    ///
    /// <para><b>The bound is in frames, not laps</b> — <see cref="MaxWarmupFrames"/>, or
    /// <paramref name="maxLaps"/> laps where that is more. It was 64 laps until 2026-12-02, which
    /// meant something different at every period: a 19.2 kHz square at 192 kS/s is ten frames, so
    /// 64 laps was 3.3 ms of warm-up under a 20 Hz high-pass whose time constant is 8 ms, and the
    /// looped table kept the start-up transient as a standing error of 0.0016 of full scale (−56 dB),
    /// played for ever. The patch path had already moved to a frame cap for a delay block's sake;
    /// this is the same rule for a plain cascade. The work is the same arithmetic spread over more,
    /// shorter laps, so it is no more expensive where a long period needed few laps anyway.</para>
    /// </summary>
    /// <param name="period">One period, filtered in place.</param>
    /// <param name="sections">The cascade. Empty leaves the buffer alone.</param>
    /// <param name="maxLaps">A floor under the warm-up's bound, in laps of <paramref name="period"/>.</param>
    public static void FilterPeriodic(
        Span<double> period,
        ReadOnlySpan<BiquadSection> sections,
        int maxLaps = 64)
    {
        if (sections.Length == 0 || period.Length == 0)
            return;

        var cascade = new BiquadCascade(sections);

        long settling = Biquad.SettlingFrames(sections);
        int laps = WarmupLaps(settling, period.Length, maxLaps);

        // The warm-up laps are thrown away: all they are for is the state they leave behind.
        for (int lap = 0; lap < laps; lap++)
        {
            for (int i = 0; i < period.Length; i++)
                cascade.Process(period[i]);
        }

        // And the output lap reads the same samples again, now with a settled cascade — which is
        // what makes the result periodic: the state at the end of this lap is the state it started
        // with, to within the settling tolerance.
        for (int i = 0; i < period.Length; i++)
            period[i] = cascade.Process(period[i]);
    }

    /// <summary>
    /// The most frames a periodic warm-up runs, whatever the period's length — one figure for both
    /// <see cref="FilterPeriodic"/> and <see cref="FilterGraphProcessor.FilterPeriodic"/>, so a
    /// cascade and a patch holding the same blocks are warmed up the same way.
    ///
    /// <para>Generous rather than tight, because the work is proportional to it and it is paid once
    /// per stimulus change rather than per sample: a million frames is about 10 ms here, and it
    /// covers the longest settling a legal patch can ask for — a 100 ms delay at 384 kS/s is 38400
    /// frames, a FIR's longest kernel 8192, and a very high-Q notch some hundreds of thousands.</para>
    /// </summary>
    public const long MaxWarmupFrames = 1_000_000;

    /// <summary>
    /// How many warm-up laps of a <paramref name="periodFrames"/>-frame period settle a filter that
    /// takes <paramref name="settlingFrames"/> to settle: enough laps to cover it, at least one, and
    /// never more than <see cref="MaxWarmupFrames"/> worth (or <paramref name="minCapLaps"/> laps,
    /// where that is more). An unbounded settling — a pole on the unit circle — answers the cap.
    /// </summary>
    internal static int WarmupLaps(long settlingFrames, int periodFrames, int minCapLaps)
    {
        long capFrames = Math.Max((long)minCapLaps * periodFrames, MaxWarmupFrames);
        long capLaps = Math.Max(1L, capFrames / periodFrames);

        long wanted = settlingFrames == long.MaxValue
            ? capLaps
            : (settlingFrames + periodFrames - 1) / periodFrames;

        return (int)Math.Clamp(wanted, 1L, Math.Min(capLaps, int.MaxValue));
    }
}
