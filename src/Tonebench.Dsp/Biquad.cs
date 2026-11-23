namespace Tonebench.Dsp;

/// <summary>What a filter block is. Four kinds, matching the editor's palette.</summary>
public enum FilterKind
{
    LowPass,
    HighPass,
    Peaking,
    Notch,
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
/// <param name="GainDb">Read by <see cref="FilterKind.Peaking"/>.</param>
/// <param name="Order">Read by the two pass kinds: 6 dB an octave per order.</param>
/// <param name="Bypassed">Kept in the chain and contributing nothing, so it can be switched back on.</param>
public sealed record FilterBlockSpec(
    FilterKind Kind,
    double FrequencyHz,
    double Q = 0.707,
    double GainDb = 0.0,
    int Order = 2,
    bool Bypassed = false);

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

            default:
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
        return new FilterResponsePoint(db, Math.Atan2(im, re) * 180.0 / Math.PI);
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

        // A pole at or outside the unit circle never settles. It cannot arise from the designs
        // above, so this is a backstop rather than a case: answer the cap and let the caller's
        // clamp bound the work.
        if (!(slowest > 0.0) || slowest >= 1.0)
            return long.MaxValue;

        return (long)Math.Ceiling(Math.Log(1e-7) / Math.Log(slowest));
    }
}
