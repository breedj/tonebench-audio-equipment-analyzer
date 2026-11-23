namespace Tonebench.Dsp;

/// <summary>
/// The oscilloscope's trigger coupling: what the <i>scanner</i> is allowed to see, which is not
/// what the record holds.
///
/// <para><b>The gap this closes is the one thing a display filter cannot.</b> A filter on the trace
/// quietens the picture and the trigger goes on scanning the raw samples, so a signal riding on hum
/// still fires on the hum and a noisy one still fires on its noise — with hysteresis the only lever,
/// and hysteresis is a level rather than a frequency. Every bench scope answers this with two
/// switches on the trigger path, and so does this.</para>
///
/// <list type="bullet">
/// <item><b>LF reject</b> is a high-pass: it takes mains hum and a drifting baseline out of the
/// scanner's view, so the trigger fires on the signal rather than on what the signal is sitting
/// on.</item>
/// <item><b>HF reject</b> is a low-pass: it takes hiss and switching noise out, so a slow waveform
/// triggers once a cycle rather than on every noise excursion through the level.</item>
/// </list>
///
/// <para><b>First order, and that is fixed rather than a default.</b> A single pole is 6 dB an
/// octave with the least group delay any causal filter of that slope can have, and a trigger reject
/// has no use for a sharp skirt: what it is for is making one feature of the signal the loudest
/// thing the scanner sees, which a gentle slope does as well as a steep one. An order control would
/// buy a sharper corner and pay for it in exactly the quantity the next paragraph is about.</para>
///
/// <para><b>It shifts the trigger point by its own group delay, and that is reported rather than
/// corrected.</b> A causal filter delays, so the crossing the scanner finds is later than the one
/// in the samples — by <c>1/(2*pi*fc)</c> at the far side of the corner, falling toward zero on the
/// other. There is no single figure to correct by: a one-pole high-pass delays by that much near DC
/// and by nothing well above its corner, so the right shift depends on the signal's own frequency,
/// which the engine does not know. On a repetitive waveform it is a constant offset and harmless —
/// the trace stands still, just not where an unfiltered trigger would have put it. On a single shot
/// t = 0 moves, and the panel and the manual say so.</para>
///
/// <para>Set sensibly the figure is small: an LF reject at 50 Hz shifts a 1 kHz signal by 8 us, and
/// an HF reject at 20 kHz shifts anything below it by 8 us. It is worth knowing about when a reject
/// is set close to the signal — an HF reject at 1 kHz delays a 100 Hz waveform by 159 us.</para>
/// </summary>
/// <param name="LfReject">Whether the high-pass is in the scanner's path.</param>
/// <param name="LfHz">Its corner.</param>
/// <param name="HfReject">Whether the low-pass is in the scanner's path.</param>
/// <param name="HfHz">Its corner.</param>
public readonly record struct ScopeTriggerReject(
    bool LfReject = false,
    // The literals rather than the constants beside them: a positional parameter's default cannot
    // name a constant declared in the record's own body. ScopeTriggerRejectTests pins the two.
    double LfHz = 100.0,
    bool HfReject = false,
    double HfHz = 20000.0)
{
    /// <summary>
    /// Where the high-pass starts, which is above mains and its first few harmonics.
    ///
    /// <para>100 Hz rather than 50 or 60: a one-pole corner <i>at</i> the hum only halves it, and
    /// what makes a trigger ignore hum is getting it well down rather than just inside the skirt.
    /// At 100 Hz a 50 Hz component is <b>6.99 dB</b> down and a 30 Hz drift <b>10.83 dB</b>, while
    /// a 1 kHz signal loses 0.04 dB. What it does <i>not</i> do much about is the hum's own
    /// harmonics — 150 Hz is only 1.6 dB down — so a bench fighting those wants the corner
    /// higher.</para>
    /// </summary>
    public const double DefaultLfHz = 100.0;

    /// <summary>
    /// Where the low-pass starts: the top of the audio band, so hiss and switching noise are cut
    /// and nothing a reader is looking at is.
    /// </summary>
    public const double DefaultHfHz = 20000.0;

    /// <summary>The lowest corner either leg may be set to.</summary>
    public const double MinHz = 1.0;

    /// <summary>
    /// The highest, before <see cref="Biquad.MaxFrequencyHz"/> has its say at the rate in force.
    ///
    /// <para>Bounded here as well as there because this is checked where no rate is known — the
    /// endpoint — and a corner above the ceiling answers an empty cascade, which is <i>unity</i>:
    /// a reject that is on, drawn as on, and doing nothing.</para>
    /// </summary>
    public const double MaxHz = 100000.0;

    /// <summary>Neither leg on, which is what every capture starts as.</summary>
    public static ScopeTriggerReject None { get; } = new();

    /// <summary>Whether anything is in the scanner's path at all.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsActive => LfReject || HfReject;

    /// <summary>
    /// The corner, with an unstated one read as the default rather than as zero.
    ///
    /// <para>This project's <c>ResolveDutyPercent</c> rule: the app's serializer is
    /// source-generated, and that resolver leaves a positional parameter the document does not
    /// mention at the type's <i>default</i> — zero — rather than at the value its initializer gives
    /// it. A corner of zero answers an empty cascade, so a reject stored before this field existed
    /// would come back switched on and doing nothing.</para>
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public double ResolvedLfHz => LfHz > 0.0 && double.IsFinite(LfHz) ? LfHz : DefaultLfHz;

    /// <inheritdoc cref="ResolvedLfHz"/>
    [System.Text.Json.Serialization.JsonIgnore]
    public double ResolvedHfHz => HfHz > 0.0 && double.IsFinite(HfHz) ? HfHz : DefaultHfHz;

    /// <summary>
    /// The sections the scanner's samples pass through, in order, or empty where nothing is in the
    /// path.
    ///
    /// <para><b>Built through <see cref="Biquad.Sections"/> rather than written out</b>, so the
    /// trigger's reject is the same arithmetic as a first-order block on the filter canvas and a
    /// reader comparing the two is comparing one filter. A leg whose corner this rate cannot
    /// realise contributes nothing, which is <see cref="Biquad.Sections"/>' own answer and is why
    /// the endpoint bounds the corner before it gets here.</para>
    /// </summary>
    public BiquadSection[] Sections(double sampleRateHz)
    {
        if (!IsActive)
            return [];

        var sections = new List<BiquadSection>(2);
        if (LfReject)
            sections.AddRange(Biquad.Sections(new FilterBlockSpec(FilterKind.HighPass, ResolvedLfHz, Order: 1), sampleRateHz));
        if (HfReject)
            sections.AddRange(Biquad.Sections(new FilterBlockSpec(FilterKind.LowPass, ResolvedHfHz, Order: 1), sampleRateHz));

        return [.. sections];
    }

    /// <summary>
    /// Roughly how long the trigger point moves by, in seconds — the group delay at DC, which is
    /// the worst case for either leg.
    ///
    /// <para><b>Worst case rather than exact, deliberately.</b> The true figure depends on the
    /// signal's frequency, which nothing here knows; what a reader needs is a bound, so that is
    /// what the panel shows. For a one-pole filter of either sense the delay at DC is
    /// <c>1/(2*pi*fc)</c>, and the two legs add.</para>
    /// </summary>
    public double WorstCaseDelaySeconds()
    {
        double delay = 0.0;
        if (LfReject)
            delay += 1.0 / (2.0 * Math.PI * ResolvedLfHz);
        if (HfReject)
            delay += 1.0 / (2.0 * Math.PI * ResolvedHfHz);

        return delay;
    }
}
