namespace Tonebench.Dsp;

/// <summary>What a filter block is, matching the editor's palette.</summary>
public enum FilterKind
{
    LowPass,
    HighPass,
    Peaking,
    Notch,

    /// <summary>
    /// A bank of peaking sections at fixed band centres — a graphic equaliser.
    ///
    /// <para>Reads <see cref="FilterBlockSpec.Equaliser"/> and nothing else on the block. It is
    /// biquads like the four above, so it is minimum phase and costs nothing extra; what it saves
    /// is the canvas, where the same thing drawn as ten peaking blocks in a line is ten
    /// cards.</para>
    /// </summary>
    GraphicEq,

    /// <summary>
    /// A linear-phase FIR designed from a wanted magnitude response.
    ///
    /// <para>Reads <see cref="FilterBlockSpec.Response"/>. The one kind here that is not a biquad
    /// at all: it has no sections, it is convolved rather than recursed, and it delays every
    /// frequency by the same amount — which is the thing none of the others can do.</para>
    /// </summary>
    Response,

    /// <summary>
    /// A measured impulse response, convolved with the signal.
    ///
    /// <para>Reads <see cref="FilterBlockSpec.Convolution"/>. Convolved like
    /// <see cref="Response"/> and unlike it in the one way that matters: the kernel is
    /// <b>whatever was measured</b>, so its phase is the measured phase rather than linear, and
    /// the block carries no description of a response at all — only where the file is and what to
    /// do with it.</para>
    ///
    /// <para><b>Its taps arrive on the spec rather than being designed from it</b>, because
    /// reading a file is I/O and this assembly does none: the App layer fills
    /// <see cref="ConvolutionSettings.Taps"/>, exactly as it fills
    /// <c>ArbitrarySettings.Table</c>. A block whose taps have not been filled is <i>unity</i> and
    /// says nothing — which is why the endpoint loads the file before accepting the chain, so the
    /// refusal reaches somebody who can act on it.</para>
    /// </summary>
    Convolution,

    /// <summary>
    /// A level, and optionally a polarity flip. Reads <see cref="FilterBlockSpec.GainDb"/> and
    /// <see cref="FilterBlockSpec.Invert"/> and nothing else.
    ///
    /// <para><b>What it is for is the summing junction, not the level.</b> A patch's junction adds
    /// — that is what <see cref="FilterChainSpec"/>'s own remarks mean by "there is no Sum block" —
    /// so without something that can scale a branch, two branches can only ever be mixed equally,
    /// and without something that can <i>invert</i> one they can only ever be added. Inverting is
    /// what makes a difference: dry minus wet is a notch out of a band-pass, a shelf out of a
    /// low-pass, and a residual out of a reference. A level on its own is the other half of a
    /// blend.</para>
    ///
    /// <para>It is <b>one <see cref="BiquadSection"/> with only a <c>b0</c></b>, so it costs one
    /// multiply, stays on the cascade fast path, and is exact at every frequency. A gain of 0 dB
    /// that does not invert is <i>no section at all</i>, the rule a flat equaliser band already
    /// follows.</para>
    /// </summary>
    Gain,

    /// <summary>
    /// A pure delay. Reads <see cref="FilterBlockSpec.DelaySeconds"/> and nothing else.
    ///
    /// <para><b>The one kind here whose magnitude is flat, which is why it needs a kind of its own
    /// rather than being a <see cref="Response"/> block.</b> A FIR designed to delay is a kernel as
    /// long as the delay — 12 ms at 192 kS/s is 2304 taps — and <see cref="FirStage"/> would then
    /// transform 32768 points per block to produce it, where a ring buffer and a 32-tap
    /// interpolator do the same thing for nothing. See <see cref="DelayStage"/>, where the
    /// realisation and its one limitation are.</para>
    ///
    /// <para><b>Three things it buys.</b> Aligning a reference leg against a DUT that has real
    /// latency, so the measured phase is the DUT's excess phase rather than its transport delay.
    /// Building a comb or a reflection, by summing a delayed branch with a dry one — which is what
    /// the simulator's loudspeaker model does in hardware terms. And giving the group-delay reading
    /// a figure that is known exactly rather than measured.</para>
    /// </summary>
    Delay,
}

/// <summary>
/// One filter block, as a specification rather than as coefficients: what a user set, before any
/// sample rate is known.
///
/// <para>A spec rather than a <see cref="BiquadSection"/> list because the coefficients depend on
/// the rate and the rate is not a property of the filter — the same 1 kHz corner is a different set
/// of numbers at 48 and 192 kS/s, and a stored chain has to mean the same filter whichever rate it
/// is played at. <see cref="Biquad.Sections"/> is the one place that turns one into the other.</para>
/// </summary>
/// <param name="Kind">Which shape.</param>
/// <param name="FrequencyHz">The corner, the centre, or the notch, depending on the kind.</param>
/// <param name="Q">Read by <see cref="FilterKind.Peaking"/> and <see cref="FilterKind.Notch"/>.</param>
/// <param name="GainDb">Read by <see cref="FilterKind.Peaking"/> and <see cref="FilterKind.Gain"/>.</param>
/// <param name="Order">Read by the two pass kinds: 6 dB an octave per order.</param>
/// <param name="Bypassed">Kept in the chain and contributing nothing, so it can be switched back on.</param>
/// <param name="Equaliser">Read by <see cref="FilterKind.GraphicEq"/> and nothing else.</param>
/// <param name="Response">Read by <see cref="FilterKind.Response"/> and nothing else.</param>
/// <param name="Convolution">Read by <see cref="FilterKind.Convolution"/> and nothing else.</param>
/// <param name="Invert">
/// A polarity flip, read by <see cref="FilterKind.Gain"/> and nothing else. Its own field rather
/// than a negative <paramref name="GainDb"/>, because a level in decibels cannot carry a sign —
/// and it is on the block beside <paramref name="GainDb"/> rather than in a settings record of its
/// own for the same reason <paramref name="Q"/> is: it is one scalar, not a shape.
/// </param>
/// <param name="DelaySeconds">
/// Read by <see cref="FilterKind.Delay"/> and nothing else.
///
/// <para>Seconds, not frames, which is this project's own rule — a time means the same thing at
/// every sample rate where a frame count does not, so a stored patch is the same filter whichever
/// rate it is replayed at. <b>A non-positive delay is unity</b>, which is why the endpoint refuses
/// one by name rather than letting the block sit in the patch doing nothing.</para>
/// </param>
public sealed record FilterBlockSpec(
    FilterKind Kind,
    double FrequencyHz,
    double Q = 0.707,
    double GainDb = 0.0,
    int Order = 2,
    bool Bypassed = false,
    GraphicEqSettings? Equaliser = null,
    ResponseFilterSettings? Response = null,
    ConvolutionSettings? Convolution = null,
    bool Invert = false,
    double DelaySeconds = 0.0)
{
    /// <summary>
    /// Whether this block is a cascade of biquad sections, which every kind but the two convolved
    /// ones and <see cref="FilterKind.Delay"/> is.
    ///
    /// <para>What tells apart the blocks <see cref="FilterChainSpec.Sections"/> can answer for from
    /// the ones it cannot. A graphic equaliser is several sections rather than one and is still a
    /// cascade, and a <see cref="FilterKind.Gain"/> is one section with only a <c>b0</c>; a FIR is
    /// not a cascade at any length, and nor is a delay line.</para>
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsCascade =>
        Kind is not (FilterKind.Response or FilterKind.Convolution or FilterKind.Delay);
}

/// <summary>
/// A graphic equaliser: one level per band, at centres a fixed fraction of an octave apart.
///
/// <para><b>The Q is derived from the band spacing rather than stored</b>, because a graphic
/// equaliser's bands are meant to meet: <c>Q = √(2^b) / (2^b − 1)</c> for a band <c>b</c> octaves
/// wide gives 1.414 at one band per octave and 4.318 at three, which is what the classic
/// instrument uses. A stored Q would be a second way to say the same thing and a way for the two
/// to disagree.</para>
///
/// <para><b>A band at 0 dB is left out of the cascade, which is exact rather than an
/// approximation</b>: a peaking section at unity gain has a numerator equal to its denominator, so
/// it really is unity, and a flat equaliser therefore costs nothing at all.</para>
/// </summary>
/// <param name="GainsDb">One per band, from <paramref name="StartHz"/> upwards. Its count is the band count.</param>
/// <param name="StartHz">The lowest band's centre.</param>
/// <param name="BandsPerOctave">1 for the ten-band octave set, 3 for the thirty-one-band third-octave set.</param>
public sealed record GraphicEqSettings(
    IReadOnlyList<double> GainsDb,
    // The literal rather than DefaultStartHz beside it: a positional parameter's default cannot
    // name a constant declared in the record's own body. FirTests pins the two against each other.
    double StartHz = 31.25,
    int BandsPerOctave = 1)
{
    /// <summary>The ten-band set's lowest centre, five octaves below 1 kHz.</summary>
    public const double DefaultStartHz = 31.25;

    /// <summary>The widest cut or boost a band is offered, which the endpoint checks against.</summary>
    public const double MaxGainDb = 18.0;

    /// <summary>What <paramref name="BandsPerOctave"/> may be.</summary>
    public static bool IsBandSpacing(int bandsPerOctave) => bandsPerOctave is 1 or 3;

    /// <summary>
    /// The lowest centre, with an unstated one read as the default.
    ///
    /// <para><b>Resolved rather than read, which is this project's `ResolveDutyPercent` rule.</b>
    /// The app's serializer is source-generated, and that resolver leaves a positional parameter
    /// the document does not mention at the type's <i>default</i> — zero — rather than at the value
    /// its initializer gives it. A start of zero puts every band at DC, which
    /// <see cref="Biquad.Sections"/> answers empty for, so an equaliser stored before this field
    /// existed would have come back silently flat.</para>
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public double ResolvedStartHz => StartHz > 0.0 && double.IsFinite(StartHz) ? StartHz : DefaultStartHz;

    /// <summary>The band spacing, with anything unstated or unknown read as one per octave.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public int ResolvedBandsPerOctave => IsBandSpacing(BandsPerOctave) ? BandsPerOctave : 1;

    /// <summary>The centre of band <paramref name="index"/>, counted from 0.</summary>
    public double CentreHz(int index) =>
        ResolvedStartHz * Math.Pow(2.0, (double)index / ResolvedBandsPerOctave);

    /// <summary>
    /// Element-wise over the gains, where a record would compare the list by reference — see
    /// <see cref="FilterSpecEquality"/>, which is where that fault and what it cost are written
    /// down.
    /// </summary>
    public bool Equals(GraphicEqSettings? other) =>
        other is not null
        && StartHz.Equals(other.StartHz)
        && BandsPerOctave == other.BandsPerOctave
        && FilterSpecEquality.Sequence(GainsDb, other.GainsDb);

    public override int GetHashCode() =>
        HashCode.Combine(StartHz, BandsPerOctave, FilterSpecEquality.Hash(GainsDb));

    /// <summary>
    /// The Q every band is given: the one that makes bands of this spacing meet at their −3 dB
    /// points.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public double Q
    {
        get
        {
            double ratio = Math.Pow(2.0, 1.0 / ResolvedBandsPerOctave);
            return Math.Sqrt(ratio) / (ratio - 1.0);
        }
    }
}

/// <summary>
/// A wanted magnitude response, as the points a reader put on it, and how long a kernel to build
/// from them. See <see cref="FirDesign"/>, which is where the design and its reasoning live.
/// </summary>
/// <param name="Points">In rising frequency. Outside them the nearest point's level is held.</param>
/// <param name="Taps">Rounded up to odd and clamped, by <see cref="FirDesign.ResolveTaps"/>.</param>
public sealed record ResponseFilterSettings(
    IReadOnlyList<ResponsePoint> Points,
    // The literal, for the reason GraphicEqSettings.StartHz carries; pinned against DefaultTaps.
    int Taps = 255)
{
    /// <summary>
    /// Long enough to shape anything above a few hundred hertz at every rate this analyzer runs,
    /// and short enough that the editor designs the same kernel in the browser without a pause.
    /// </summary>
    public const int DefaultTaps = 255;

    /// <summary>
    /// The tap count this comes to: odd, inside the bounds, and with an unstated one read as the
    /// default rather than as zero — see <see cref="GraphicEqSettings.ResolvedStartHz"/>, which is
    /// the same trap. Zero would otherwise clamp to the shortest kernel offered, which is a filter
    /// nobody asked for rather than the one they saved.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public int ResolvedTaps => FirDesign.ResolveTaps(Taps > 0 ? Taps : DefaultTaps);

    /// <summary>
    /// Element-wise over the points, where a record would compare the list by reference — see
    /// <see cref="FilterSpecEquality"/>, which is where that fault and what it cost are written
    /// down.
    /// </summary>
    public bool Equals(ResponseFilterSettings? other) =>
        other is not null && Taps == other.Taps && FilterSpecEquality.Sequence(Points, other.Points);

    public override int GetHashCode() => HashCode.Combine(Taps, FilterSpecEquality.Hash(Points));
}

/// <summary>
/// Which channel of a file an impulse response is read from.
///
/// <para><b>A second copy of <c>ArbitraryChannel</c>, which the assembly layering forces</b>: that
/// one lives in <c>Tonebench.Device</c>, this assembly is below it and references nothing, and the
/// settings record a filter block carries has to be here beside the block. The three values are the
/// same three and the App layer maps one onto the other in one line.</para>
/// </summary>
public enum ConvolutionChannel
{
    Left,
    Right,
    Mix,
}

/// <summary>
/// A measured impulse response used as a filter: where the file is, which channel of it, how much
/// of it to keep, and whether to take its own gain out.
///
/// <para><b>The path is stored and the taps are not</b>, which is <c>ArbitrarySettings.Table</c>'s
/// own arrangement and for its two reasons. An 8192-tap kernel in <c>params_json</c> is a hundred
/// kilobytes per saved measurement; and a path read at run time means a file edited on disk is
/// re-read, where a stored kernel would go on playing a year-old copy of something that has since
/// changed. What it costs is stated rather than hidden: a measurement whose file has moved opens
/// — so the path is on screen to be corrected — and cannot be run, naming the file.</para>
///
/// <para><b>It is not a reverb convolver, and <see cref="MaxTapsLimit"/> is where that is
/// said.</b> 8192 taps is 43 ms at 192 kS/s, which is a cabinet, a crossover, a transducer or a
/// headphone correction and is not a room. Past that the honest answer is a different feature: the
/// editor's curve evaluates the kernel exactly at every column it draws, and the overlap-save
/// convolver's cost per sample grows with the log of the kernel, so neither is free at a hundred
/// thousand taps.</para>
/// </summary>
/// <param name="Path">
/// The <c>.wav</c> file. Stored relative to the project where it sits at or below the project's own
/// folder, so a project folder is portable — see <c>ArbitraryPath</c>, which is the one place that
/// rule lives.
/// </param>
/// <param name="Channel">Which channel of the file is the impulse response.</param>
/// <param name="MaxTaps">
/// The longest kernel to keep. A file longer than this is truncated and faded — see the loader,
/// where the fade is — and a file shorter than it is kept whole rather than padded.
/// </param>
/// <param name="Normalise">
/// Whether to scale the kernel so its loudest frequency sits at 0 dB, i.e. so the filter only ever
/// takes away.
/// </param>
public sealed record ConvolutionSettings(
    string Path = "",
    ConvolutionChannel Channel = ConvolutionChannel.Left,
    // The literal, for the reason GraphicEqSettings.StartHz carries; pinned against DefaultMaxTaps.
    int MaxTaps = 2048,
    bool Normalise = true)
{
    /// <summary>
    /// Long enough for the measured responses this is for — a cabinet, a crossover, a transducer —
    /// and short enough that the editor draws its curve without a pause.
    /// </summary>
    public const int DefaultMaxTaps = 2048;

    /// <summary>The shortest kernel worth calling one.</summary>
    public const int MinTapsLimit = 16;

    /// <summary>The longest this will keep. See the type's own remarks for why it is here.</summary>
    public const int MaxTapsLimit = 8192;

    /// <summary>
    /// The kernel, at the rate it was loaded for — filled by the App layer, never serialized.
    ///
    /// <para>Null means <b>not loaded</b>, which every reader answers as unity: a chain that
    /// reaches the filter with this empty is one whose file could not be read, and the endpoint
    /// that accepted it has already refused that case by name.</para>
    ///
    /// <para><b>The loader returns the same array instance for the same file, channel, limit and
    /// rate</b>, and that is load-bearing rather than tidy: a record's generated equality compares
    /// an array by reference, and <c>SpectrumPipeline</c> keys its filter state on the spec being
    /// equal to the one it already has. A fresh array per resolve would make every re-send of an
    /// unchanged chain look like a new filter and throw the settled state away.</para>
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public double[]? Taps { get; init; }

    /// <summary>
    /// The tap limit this comes to: inside the bounds, and with an unstated one read as the default
    /// rather than as zero — see <see cref="GraphicEqSettings.ResolvedStartHz"/>, which is the same
    /// trap. Zero would clamp to the shortest kernel offered, which is a filter nobody asked for.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public int ResolvedMaxTaps =>
        Math.Clamp(MaxTaps > 0 ? MaxTaps : DefaultMaxTaps, MinTapsLimit, MaxTapsLimit);
}

/// <summary>
/// One second-order section, normalised so a0 is 1:
/// <c>H(z) = (b0 + b1 z⁻¹ + b2 z⁻²) / (1 + a1 z⁻¹ + a2 z⁻²)</c>.
///
/// <para>A one-pole section carries <c>b2 = a2 = 0</c> rather than being its own type, so a cascade
/// is one array whatever orders are in it — which is what lets <see cref="BiquadCascade"/> be a
/// single loop and <see cref="Biquad.ResponseAt"/> a single product.</para>
/// </summary>
public readonly record struct BiquadSection(double B0, double B1, double B2, double A1, double A2);

/// <summary>A cascade's response at one frequency.</summary>
/// <param name="MagnitudeDb">Floored at <see cref="Biquad.MagnitudeFloorDb"/> rather than −∞.</param>
/// <param name="PhaseDeg">Wrapped into (−180°, 180°], the convention every stored phase here uses.</param>
public readonly record struct FilterResponsePoint(double MagnitudeDb, double PhaseDeg);

/// <summary>
/// Biquad design and evaluation: the Audio EQ Cookbook's sections, the Butterworth cascade, and the
/// response of a list of them.
///
/// <para><b>This is the authority, and <c>web/src/filters/biquad.ts</c> is a second implementation
/// of it on purpose.</b> The editor's curve has to redraw on every slider step, which a round trip
/// per step cannot do, so the design lives twice — exactly as the chirp formula lives three times
/// because <c>Tonebench.Device</c> cannot see this assembly, and exactly as
/// <c>web/src/manual/sim/filters.ts</c> duplicates <c>FilterPrototype</c>'s scipy table.
/// In every one of those cases an agreement test is what makes the duplication honest:
/// <c>FilterAgreementFixtureTests</c> writes <c>web/src/filters/agreement.fixture.json</c> from
/// this file and <c>agreement.test.ts</c> asserts the browser's answers against it. <b>That test is
/// not optional</b> — a preview that has drifted from the filter is worse than no preview, because
/// a reader believes it.</para>
///
/// <para>Recovered from <c>git show 8d71ed73^:src/Tonebench.Dsp/WaveformFilters.cs</c>, the
/// oscilloscope's removed display filter, with two changes. Its zero-phase forward/backward pair
/// and its mirror padding are gone: nothing here filters a finished record, so there is no edge to
/// pad and no reason to pay the doubled magnitude. And its Butterworth Q is corrected — see
/// <see cref="ButterworthQs"/>, which is the one place this is not a straight recovery.</para>
/// </summary>
public static class Biquad
{
    /// <summary>
    /// The highest corner a section can be designed at, as a fraction of the sample rate.
    ///
    /// <para>0.45, the same clamp <c>SimulatedDut</c>'s own <c>Biquad.Prepare</c> applies, so the
    /// editor, the filter and the DUT models agree about where a corner stops being realisable.
    /// Above it the bilinear transform's warping is severe enough that the sampled filter is not
    /// the one asked for, and at Nyquist <c>sin(w0)</c> is zero and the section degenerates.</para>
    /// </summary>
    public const double MaxFrequencyFraction = 0.45;

    /// <summary>What a magnitude is reported at rather than −∞, so a notch is a number.</summary>
    public const double MagnitudeFloorDb = -240.0;

    /// <summary>The highest corner this rate can realise.</summary>
    public static double MaxFrequencyHz(double sampleRateHz) => sampleRateHz * MaxFrequencyFraction;

    /// <summary>
    /// The pole Qs of a Butterworth alignment of the given order: <c>1 / (2 sin((2k+1)π / 2n))</c>
    /// for each conjugate pair, and nothing for an odd order's real pole, which has no Q.
    ///
    /// <para><b>A cascade of n/2 identical 0.707 sections is a different filter</b> — twice the
    /// corner attenuation and a rounded knee — which is the warning the removed file carried and
    /// the reason this is computed rather than tabulated.</para>
    ///
    /// <para><b>It is sine, and the removed file used cosine.</b> For an <i>even</i> order those are
    /// the same set of numbers: cosine walks the same angles in the opposite order, so the product
    /// is identical and nothing downstream could tell. They part company on an <b>odd</b> order — at
    /// order 3 sine gives the pair Q = 1 a third-order Butterworth really has, where cosine gives
    /// 0.577 and the cascade reads <b>−7.8 dB at its own corner instead of −3</b>. The closed form
    /// settles it: a Butterworth of any order is 1/√2 at its corner, so the pair Qs times an odd
    /// order's one-pole must come to 0.7071, which sine satisfies at every order and cosine only at
    /// the even ones. Pinned by its own test, so this cannot be written back the other way.</para>
    /// </summary>
    public static double[] ButterworthQs(int order)
    {
        int pairs = order / 2;
        var qs = new double[pairs];
        for (int k = 0; k < pairs; k++)
            qs[k] = 1.0 / (2.0 * Math.Sin((2 * k + 1) * Math.PI / (2.0 * order)));
        return qs;
    }

    /// <summary>
    /// The sections one block comes to at this rate.
    ///
    /// <para><b>An unrealisable frequency answers an empty cascade, and an empty cascade is
    /// unity</b> — so a caller must not offer a frequency this rate cannot reach, or the block will
    /// silently do nothing. <see cref="MaxFrequencyHz"/> is what the editor's slider is bounded by
    /// for exactly that reason; this is the backstop rather than the rule. A bypassed block is
    /// empty here too, which is what makes a bypass cost nothing rather than being skipped by every
    /// caller in turn.</para>
    /// </summary>
    public static BiquadSection[] Sections(FilterBlockSpec spec, double sampleRateHz)
    {
        ArgumentNullException.ThrowIfNull(spec);

        if (spec.Bypassed)
            return [];

        // The two kinds that carry no corner of their own come FIRST, before the frequency guard
        // below: both leave FrequencyHz at zero, which that guard reads as unrealisable and answers
        // empty for -- so an equaliser asked for here would have come back silently unity, which is
        // the exact failure RequireRealisable exists to prevent arriving from the other direction.
        switch (spec.Kind)
        {
            // Neither convolved kind has sections at any length, and nor does a delay line -- the
            // caller has to build a stage, which FilterStage.For does. Empty here is the same
            // answer a bypassed block gives, which is right in the one place it is reachable: a
            // reader of SECTIONS has nothing to add.
            case FilterKind.Response:
            case FilterKind.Convolution:
            case FilterKind.Delay:
                return [];

            // A level, and a polarity flip, as one section with only a b0: exact at every
            // frequency, one multiply, and on the cascade fast path. Here rather than below the
            // frequency guard because a gain block has no corner -- it leaves FrequencyHz at zero,
            // which that guard reads as unrealisable, so asking for one there would have come back
            // silently unity. The same trap GraphicEq is above the guard for.
            case FilterKind.Gain:
            {
                double linear = Math.Pow(10.0, spec.GainDb / 20.0) * (spec.Invert ? -1.0 : 1.0);
                if (!double.IsFinite(linear))
                    return [];

                // Unity and not inverting is exactly nothing, so it is no section at all rather
                // than a multiply by one -- the rule a 0 dB equaliser band already follows, and
                // what keeps a gain block somebody has turned back to flat costing nothing.
                return linear == 1.0 ? [] : [new BiquadSection(linear, 0.0, 0.0, 0.0, 0.0)];
            }

            case FilterKind.GraphicEq:
            {
                if (spec.Equaliser is not { GainsDb.Count: > 0 } eq)
                    return [];

                double q = eq.Q;
                var bands = new List<BiquadSection>(eq.GainsDb.Count);
                for (int i = 0; i < eq.GainsDb.Count; i++)
                {
                    // A band at 0 dB is exactly unity, so leaving it out is not an approximation --
                    // it is what makes a flat equaliser cost nothing.
                    if (eq.GainsDb[i] == 0.0)
                        continue;

                    bands.AddRange(Sections(
                        new FilterBlockSpec(FilterKind.Peaking, eq.CentreHz(i), q, eq.GainsDb[i]),
                        sampleRateHz));
                }

                return [.. bands];
            }
        }

        double w0 = 2.0 * Math.PI * spec.FrequencyHz / sampleRateHz;
        if (!(w0 > 0.0) || w0 >= Math.PI || !double.IsFinite(w0))
            return [];

        double cosW = Math.Cos(w0);
        double sinW = Math.Sin(w0);

        switch (spec.Kind)
        {
            case FilterKind.Peaking:
            {
                // A is the square root of the linear gain, because a peaking section's numerator
                // and denominator each carry it once — which is what makes the response reach
                // exactly GainDb at FrequencyHz whatever Q is.
                double a = Math.Pow(10.0, spec.GainDb / 40.0);
                double alpha = sinW / (2.0 * spec.Q);
                double a0 = 1.0 + alpha / a;
                return
                [
                    new BiquadSection(
                        (1.0 + alpha * a) / a0,
                        -2.0 * cosW / a0,
                        (1.0 - alpha * a) / a0,
                        -2.0 * cosW / a0,
                        (1.0 - alpha / a) / a0),
                ];
            }

            case FilterKind.Notch:
            {
                double alpha = sinW / (2.0 * spec.Q);
                double a0 = 1.0 + alpha;
                return
                [
                    new BiquadSection(
                        1.0 / a0,
                        -2.0 * cosW / a0,
                        1.0 / a0,
                        -2.0 * cosW / a0,
                        (1.0 - alpha) / a0),
                ];
            }

            // Named rather than left to the default arm, which THROWS. A kind added to the enum
            // without an arm here used to fall through to this one and be applied as a LOW-PASS --
            // silently, since a low-pass of plausible order is a filter rather than an error, and
            // the client's evaluator has the same tail, so the agreement fixture would have agreed
            // about being wrong. That is the missing-switch-arm fault this project has paid for
            // twice (ChirpStartHz, GeneratorChannelPanel.currentConfig), and EveryFilterKind_IsRealisable
            // is the audit that now fails the day a member is added.
            //
            // Unreachable from any client: both seams map a kind through EnumParsing.TryParse, so
            // an unknown NAME is a 400 naming the block, and a stored chain reaches the device only
            // by being written back through those same seams. So this throw costs the acquisition
            // thread nothing -- EnsureInputProcessors builds the cascade inside Enqueue -- and
            // guards only an in-process caller and a future kind.
            case FilterKind.LowPass:
            case FilterKind.HighPass:
            {
                bool highPass = spec.Kind == FilterKind.HighPass;
                double[] qs = ButterworthQs(spec.Order);
                var sections = new List<BiquadSection>(qs.Length + 1);
                foreach (double q in qs)
                {
                    double alpha = sinW / (2.0 * q);
                    sections.Add(highPass ? HighPassPair(cosW, alpha) : LowPassPair(cosW, alpha));
                }

                if (spec.Order % 2 == 1)
                    sections.Add(OnePole(w0, highPass));

                return [.. sections];
            }

            default:
                throw new ArgumentOutOfRangeException(
                    nameof(spec),
                    spec.Kind,
                    $"No sections are defined for filter kind {spec.Kind}. Add an arm to "
                        + "Biquad.Sections, and a stage to FilterStage.For if it is not biquads.");
        }
    }

    private static BiquadSection LowPassPair(double cosW, double alpha)
    {
        double a0 = 1.0 + alpha;
        return new BiquadSection(
            (1.0 - cosW) / 2.0 / a0,
            (1.0 - cosW) / a0,
            (1.0 - cosW) / 2.0 / a0,
            -2.0 * cosW / a0,
            (1.0 - alpha) / a0);
    }

    private static BiquadSection HighPassPair(double cosW, double alpha)
    {
        double a0 = 1.0 + alpha;
        return new BiquadSection(
            (1.0 + cosW) / 2.0 / a0,
            -(1.0 + cosW) / a0,
            (1.0 + cosW) / 2.0 / a0,
            -2.0 * cosW / a0,
            (1.0 - alpha) / a0);
    }

    /// <summary>
    /// An odd order's single real pole, by the bilinear transform with <c>k = tan(w0/2)</c>.
    ///
    /// <para>The cookbook has no first-order forms, so this is the one piece of arithmetic here
    /// that is not its. Needed because orders 1 and 3 are offered, and a reader who picks order 1
    /// wants 6 dB an octave rather than the nearest even answer.</para>
    /// </summary>
    private static BiquadSection OnePole(double w0, bool highPass)
    {
        double k = Math.Tan(w0 / 2.0);
        double d = 1.0 + k;
        return highPass
            ? new BiquadSection(1.0 / d, -1.0 / d, 0.0, (k - 1.0) / d, 0.0)
            : new BiquadSection(k / d, k / d, 0.0, (k - 1.0) / d, 0.0);
    }

    /// <summary>
    /// The cascade's response at one frequency: the product of each section's own <c>H(e^jw)</c>.
    ///
    /// <para>Evaluated from the coefficients rather than from the design parameters, so it answers
    /// for whatever is in the list — which is what lets one function serve a whole chain, one block
    /// alone, and a cascade read back from anywhere else.</para>
    /// </summary>
    public static FilterResponsePoint ResponseAt(
        ReadOnlySpan<BiquadSection> sections,
        double freqHz,
        double sampleRateHz)
    {
        var (re, im) = TransferAt(sections, freqHz, sampleRateHz);
        double magnitude = Math.Sqrt(re * re + im * im);
        double db = magnitude > 0.0
            ? Math.Max(20.0 * Math.Log10(magnitude), MagnitudeFloorDb)
            : MagnitudeFloorDb;
        return new FilterResponsePoint(db, PhaseDegOf(re, im));
    }

    /// <summary>
    /// The phase of a transfer, in the interval <see cref="FilterResponsePoint.PhaseDeg"/> promises
    /// — <c>(−180°, 180°]</c>, closed at the top.
    ///
    /// <para><b>Which is not quite what <c>Atan2</c> gives</b>, and an inverter is the first block
    /// here to reach the difference exactly. <c>Atan2</c>'s range is the <i>closed</i>
    /// <c>[−180°, 180°]</c>, and which end a phase of half a turn lands on is decided by the
    /// <b>sign of a zero</b>: a negative real part with <c>im = -0.0</c> answers −180° and the same
    /// transfer with <c>im = +0.0</c> answers +180°. Every other kind reaches half a turn only
    /// approximately, where the imaginary part has a real sign; a <see cref="FilterKind.Gain"/>
    /// block that inverts has an imaginary part of <i>exactly</i> zero at every frequency, and
    /// whether it is signed depends on the order of two multiplications.</para>
    ///
    /// <para>It cost the agreement fixture, which is how it was found: the C# answered −180° and
    /// the browser +180° for the same flat inverter, so the two sides disagreed by a whole turn
    /// about a block whose entire effect is that turn. Normalising here rather than widening the
    /// test's tolerance, because the interval is <i>documented</i> and −180° was outside it — and
    /// because a reader comparing a phase curve against the convention every stored phase in this
    /// app uses should not meet the one value that breaks it.</para>
    /// </summary>
    public static double PhaseDegOf(double re, double im)
    {
        double deg = Math.Atan2(im, re) * 180.0 / Math.PI;
        return deg <= -180.0 ? 180.0 : deg;
    }

    /// <summary>
    /// The same answer as a complex number: <c>H(e^jw)</c>, the product of every section's own.
    ///
    /// <para>The more fundamental of the two, and <see cref="ResponseAt"/> is the reader-facing
    /// wrapper over it. <b>A graph needs this one and cannot use the other</b>: propagating a
    /// response through a patch means adding transfers where wires meet, and dB and degrees cannot
    /// be added — nor could a floored magnitude be un-floored afterwards, so a notch deep enough to
    /// reach <see cref="MagnitudeFloorDb"/> on one branch would come back as a real level on the
    /// branch beside it.</para>
    /// </summary>
    public static (double Re, double Im) TransferAt(
        ReadOnlySpan<BiquadSection> sections,
        double freqHz,
        double sampleRateHz)
    {
        double w = 2.0 * Math.PI * freqHz / sampleRateHz;
        double cos1 = Math.Cos(w);
        double sin1 = Math.Sin(w);
        double cos2 = Math.Cos(2.0 * w);
        double sin2 = Math.Sin(2.0 * w);

        double re = 1.0;
        double im = 0.0;
        foreach (var s in sections)
        {
            // z⁻¹ = e^-jw, so the imaginary parts carry the minus sign.
            double nr = s.B0 + s.B1 * cos1 + s.B2 * cos2;
            double ni = -(s.B1 * sin1 + s.B2 * sin2);
            double dr = 1.0 + s.A1 * cos1 + s.A2 * cos2;
            double di = -(s.A1 * sin1 + s.A2 * sin2);
            double dd = Math.Max(dr * dr + di * di, 1e-300);
            double hr = (nr * dr + ni * di) / dd;
            double hi = (ni * dr - nr * di) / dd;
            double pr = re * hr - im * hi;
            double pi = re * hi + im * hr;
            re = pr;
            im = pi;
        }

        return (re, im);
    }

    /// <summary>
    /// The linear gain and phase shift a cascade applies to a steady sinusoid at one frequency.
    ///
    /// <para>The closed-form path's whole arithmetic: a filter acting on a sum of sinusoids scales
    /// each by |H| and advances it by arg H, so a tone list can be filtered exactly without a
    /// sample ever being computed. Separate from <see cref="ResponseAt"/> because that one answers
    /// in dB and degrees for a reader, and this answers in the units the synthesis needs.</para>
    /// </summary>
    public static (double Gain, double PhaseRad) GainAt(
        ReadOnlySpan<BiquadSection> sections,
        double freqHz,
        double sampleRateHz)
    {
        var point = ResponseAt(sections, freqHz, sampleRateHz);
        double gain = point.MagnitudeDb <= MagnitudeFloorDb
            ? 0.0
            : Math.Pow(10.0, point.MagnitudeDb / 20.0);
        return (gain, point.PhaseDeg * Math.PI / 180.0);
    }

    /// <summary>
    /// How many frames a cascade's impulse response takes to fall to about −140 dB, from its slowest
    /// pole.
    ///
    /// <para>What <see cref="BiquadCascade.FilterPeriodic"/> uses to decide how many laps of a
    /// periodic buffer to run before the output lap: the state has to be the one a signal that had
    /// been playing for ever would have produced, and this is how long that takes. Derived from the
    /// pole radius rather than guessed, because a high-Q notch at the bottom of the band rings for
    /// orders of magnitude longer than a gentle corner does — a fixed lap count would be wasteful
    /// for one and wrong for the other.</para>
    /// </summary>
    public static long SettlingFrames(ReadOnlySpan<BiquadSection> sections)
    {
        double slowest = 0.0;
        foreach (var s in sections)
        {
            // Poles are the roots of z² + a1 z + a2. A one-pole section carries a2 = 0, so its
            // single root is -a1.
            double radius;
            if (s.A2 == 0.0)
            {
                radius = Math.Abs(s.A1);
            }
            else
            {
                double disc = s.A1 * s.A1 - 4.0 * s.A2;
                radius = disc < 0.0
                    ? Math.Sqrt(Math.Abs(s.A2))
                    : Math.Max(
                        Math.Abs((-s.A1 + Math.Sqrt(disc)) / 2.0),
                        Math.Abs((-s.A1 - Math.Sqrt(disc)) / 2.0));
            }

            slowest = Math.Max(slowest, radius);
        }

        // No poles at all settles in nothing, and that is a real case rather than a degenerate
        // one: a FilterKind.Gain section carries only a b0, so a chain of nothing but levels has
        // no state to settle. It was folded in with the unstable case below until gain blocks
        // existed, which would have made a plain level book a one-second flush discard and 64
        // warm-up laps of a periodic table -- the opposite of the truth about it.
        if (slowest == 0.0)
            return 0;

        // A pole at or outside the unit circle never settles. It cannot arise from the designs
        // above, so this is a backstop rather than a case: answer the cap and let the caller's
        // clamp bound the work.
        if (!(slowest > 0.0) || slowest >= 1.0)
            return long.MaxValue;

        return (long)Math.Ceiling(Math.Log(1e-7) / Math.Log(slowest));
    }
}
