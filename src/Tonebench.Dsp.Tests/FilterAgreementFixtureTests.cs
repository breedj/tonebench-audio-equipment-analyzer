using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using Tonebench.Dsp;

namespace Tonebench.Dsp.Tests;

/// <summary>
/// Writes <c>web/src/filters/agreement.fixture.json</c> from this assembly's own arithmetic, and
/// fails if what is on disk no longer matches — which is the whole of what keeps the browser's
/// filter curve and the filter the analyzer applies the same filter.
///
/// <para><b>This is the test the duplication rests on, and it is not optional.</b>
/// <c>web/src/filters/biquad.ts</c> designs and evaluates the same sections, because the editor's
/// curve has to redraw on every slider step and a round trip per step is not available. Two
/// implementations with nothing pinning them drift, and this one drifts <i>silently</i>: a preview
/// that is a little wrong looks exactly like a preview that is right, and a reader believes it.
/// The precedent is <c>ChirpFormulaAgreementTests</c>, which pins three copies of the chirp sample
/// for sample and whose own remarks say the same thing — a drift between the played sweep and the
/// reference it is deconvolved against is quietly reported as DUT response.</para>
///
/// <para><b>How it works, and what to do when it fails.</b> The fixture is a golden file: this test
/// recomputes it and compares. If the arithmetic here has changed on purpose, the test rewrites the
/// file and fails once with a message saying so — commit the new fixture and run the client tests,
/// which assert the browser's answers against it (<c>web/src/filters/agreement.test.ts</c>). If it
/// has changed by accident, the diff is the evidence. Either way the two sides cannot move apart
/// without somebody seeing it.</para>
///
/// <para>The kind names are the client's spelling rather than this enum's, so the TypeScript side
/// needs no mapping table of its own: one mapping, here, where a wrong entry fails this test rather
/// than quietly comparing the wrong filter.</para>
/// </summary>
public class FilterAgreementFixtureTests
{
    // camelCase and relaxed escaping, so the file reads as the TypeScript that consumes it would
    // have written it: an apostrophe in the note stays an apostrophe rather than ', and the
    // keys need no mapping on the client.
    private static readonly JsonSerializerOptions Options = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    };

    private sealed record FixtureEqualiser(
        IReadOnlyList<double> GainsDb,
        double StartHz,
        int BandsPerOctave);

    private sealed record FixtureResponsePoint(double FreqHz, double GainDb);

    private sealed record FixtureResponse(IReadOnlyList<FixtureResponsePoint> Points, int Taps);

    /// <summary>
    /// A loaded impulse response, with its <b>taps written out</b> — the one fixture entry that
    /// carries coefficients rather than settings, and it has to.
    ///
    /// <para>Every other kind is a design the client repeats: given a corner and a rate it builds
    /// the same sections, so the fixture need only say what was asked for. This kind's
    /// coefficients come from a file on the bench, which no fixture and no browser can read — so
    /// what there is to pin is the <i>evaluation</i>: that both sides turn one set of taps into the
    /// same complex response. That is a real risk rather than a formality, because the two
    /// convolved kinds are evaluated differently on purpose — a designed kernel is symmetric and
    /// half of it answers for all of it, where a measured one has whatever phase was measured and
    /// needs the plain sum over every tap.</para>
    /// </summary>
    private sealed record FixtureConvolution(
        string Path, string Channel, int MaxTaps, bool Normalise, IReadOnlyList<double> Taps);

    private sealed record FixtureBlock(
        string Kind,
        double FrequencyHz,
        double Q,
        double GainDb,
        int Order,
        bool Bypassed,
        /// <summary>Read by the graphic equaliser and null for every other kind.</summary>
        FixtureEqualiser? Equaliser,
        /// <summary>Read by the FIR and null for every other kind.</summary>
        FixtureResponse? Response,
        /// <summary>Read by the loaded impulse response and null for every other kind.</summary>
        FixtureConvolution? Convolution,
        /// <summary>Read by the level and false for every other kind.</summary>
        bool Invert,
        /// <summary>Read by the delay and zero for every other kind.</summary>
        double DelaySeconds);

    private sealed record FixturePoint(double FreqHz, double MagnitudeDb, double PhaseDeg);

    /// <summary>
    /// One wire, by index into the case's blocks, with −1 for a terminal — see
    /// <see cref="FilterEdge"/>, whose spelling this is.
    /// </summary>
    private sealed record FixtureEdge(int From, int To);

    private sealed record FixtureCase(
        string Name,
        double SampleRateHz,
        bool ChainBypassed,
        IReadOnlyList<FixtureBlock> Blocks,
        /// <summary>
        /// Null for a cascade in <see cref="Blocks"/> order, which is what the client must read an
        /// absent field as; present — empty included — for a wired patch.
        /// </summary>
        IReadOnlyList<FixtureEdge>? Edges,
        IReadOnlyList<FixturePoint> Points);

    private sealed record Fixture(string Note, IReadOnlyList<FixtureCase> Cases);

    /// <summary>
    /// How far a stored figure may sit from this assembly's, in dB or in degrees, before the
    /// fixture is called stale.
    ///
    /// <para><b>A tolerance rather than an exact text compare, and the reason is that the file is
    /// committed from one machine and checked on three.</b> .NET guarantees bit-identical results
    /// for the IEEE-754 basic operations and <c>Math.Sqrt</c>; it does <i>not</i> for the
    /// transcendentals, which come from the platform's own libm — and the filter design is built
    /// on <c>Tan</c>, <c>Sin</c>, <c>Cos</c>, <c>Atan2</c>, <c>Pow</c> and <c>Log10</c>. Measured
    /// 2026-11-30 by writing the fixture on Windows and again on Linux (WSL, same commit, same
    /// Release build): <b>489 of 5398 numbers differed, every one of them in the last one to three
    /// digits</b>, the worst by <b>6.3e-13</b> absolute. The CI run that found it was v0.11.0's,
    /// this being the filter work's first run on anything but a Windows bench.</para>
    ///
    /// <para><b>Absolute rather than relative</b>, because these are decibels and degrees — already
    /// logarithmic and angular — and because a relative test is meaningless exactly where the
    /// measurement says it would bite: the worst relative difference seen was 1.0e-5, on a
    /// magnitude of −8.5e-09 dB, which is a passband reading of zero arrived at by cancellation.
    /// Its absolute difference was 8.6e-14.</para>
    ///
    /// <para><b>1e-10 is 160× above that noise and 10× inside the guarantee</b>, which is what the
    /// figure is chosen from rather than taste: <c>agreement.test.ts</c> asserts the browser's own
    /// answers against this file to 1e-9 dB, so a drift the client could not see is one this test
    /// has no business failing on, while anything it <i>could</i> see fails here first.</para>
    /// </summary>
    private const double FixtureToleranceDb = 1e-10;

    [Fact]
    public void TheClientsFilterCurveIsPinnedToThisAssemblysArithmetic()
    {
        var fixture = Build();
        string json = JsonSerializer.Serialize(fixture, Options).ReplaceLineEndings("\n");
        string path = FixturePath();

        string? existing = File.Exists(path)
            ? File.ReadAllText(path).ReplaceLineEndings("\n")
            : null;

        // The fast path, and the ordinary one: written and checked on the same machine, the text is
        // identical and there is nothing to parse.
        if (existing == json)
            return;

        if (existing is not null && MatchesWithinTolerance(existing, json))
            return;

        File.WriteAllText(path, json);
        Assert.Fail(
            existing is null
                ? $"The filter agreement fixture did not exist and has been written to {path}. " +
                  "Commit it, and run the client tests so the browser's own answers are checked against it."
                : $"The filter agreement fixture at {path} no longer matches this assembly's arithmetic " +
                  $"to within {FixtureToleranceDb} dB, and has been rewritten. If that change was intended, " +
                  "commit the new fixture and run the client tests; if it was not, the diff is what changed.");
    }

    /// <summary>
    /// Whether two fixture documents are the same measurement: identical in shape and in every
    /// string, with their numbers within <see cref="FixtureToleranceDb"/>.
    ///
    /// <para>Anything structural — a case added, a kind renamed, a point list of a different
    /// length — is a mismatch whatever the numbers say, so a change to <i>what</i> is pinned still
    /// rewrites the file and fails.</para>
    /// </summary>
    private static bool MatchesWithinTolerance(string a, string b)
    {
        using var left = JsonDocument.Parse(a);
        using var right = JsonDocument.Parse(b);
        return Same(left.RootElement, right.RootElement);
    }

    private static bool Same(JsonElement a, JsonElement b)
    {
        if (a.ValueKind != b.ValueKind)
            return false;

        switch (a.ValueKind)
        {
            case JsonValueKind.Object:
                var bProperties = b.EnumerateObject().ToDictionary(p => p.Name, p => p.Value);
                int seen = 0;
                foreach (var property in a.EnumerateObject())
                {
                    if (!bProperties.TryGetValue(property.Name, out var other)) return false;
                    if (!Same(property.Value, other)) return false;
                    seen++;
                }
                return seen == bProperties.Count;

            case JsonValueKind.Array:
                if (a.GetArrayLength() != b.GetArrayLength()) return false;
                using (var ours = a.EnumerateArray())
                using (var theirs = b.EnumerateArray())
                {
                    while (ours.MoveNext() && theirs.MoveNext())
                        if (!Same(ours.Current, theirs.Current))
                            return false;
                }
                return true;

            case JsonValueKind.Number:
                double x = a.GetDouble();
                double y = b.GetDouble();
                // NaN and the infinities never reach the file -- System.Text.Json refuses to write
                // them -- so a plain subtraction is the whole test.
                return Math.Abs(x - y) <= FixtureToleranceDb;

            case JsonValueKind.String:
                return a.GetString() == b.GetString();

            default:
                return true; // true, false and null carry nothing beyond their kind.
        }
    }

    [Fact]
    public void TheFixtureComparisonAcceptsPlatformNoiseAndNothingLargerThanTheClientCouldSee()
    {
        // The guard on the guard: a comparison that returned true for everything would disable the
        // whole fixture silently, which is the one failure this file cannot afford. The figures are
        // the measured ones -- 6.3e-13 is the worst Windows-against-Linux difference seen over the
        // real fixture's 5398 numbers, and 1e-9 is what agreement.test.ts asserts.
        const string shape = """{"note":"n","cases":[{"points":[{"magnitudeDb":%,"phaseDeg":12.5}]}]}""";
        string at(double v) => shape.Replace("%", v.ToString("R", System.Globalization.CultureInfo.InvariantCulture));

        Assert.True(MatchesWithinTolerance(at(-9.154394564806744), at(-9.154394564806736)));
        Assert.True(MatchesWithinTolerance(at(-81.32178951034109), at(-81.32178951034172)));
        Assert.False(MatchesWithinTolerance(at(-9.1543945648), at(-9.1543945649)));
        Assert.False(MatchesWithinTolerance(at(-9.154394564), at(-9.154394565)));
    }

    [Fact]
    public void TheFixtureComparisonRefusesAChangeOfShape()
    {
        // A tolerance on the numbers must not become a tolerance on what is pinned: a case, a
        // point or a kind going missing has to rewrite the file and fail, whatever the rest says.
        const string one = """{"note":"n","cases":[{"kind":"lowpass","points":[{"magnitudeDb":-3.0}]}]}""";
        Assert.False(MatchesWithinTolerance(
            one, """{"note":"n","cases":[{"kind":"highpass","points":[{"magnitudeDb":-3.0}]}]}"""));
        Assert.False(MatchesWithinTolerance(
            one, """{"note":"n","cases":[{"kind":"lowpass","points":[]}]}"""));
        Assert.False(MatchesWithinTolerance(
            one, """{"note":"n","cases":[{"kind":"lowpass","points":[{"magnitudeDb":-3.0}]},{}]}"""));
        Assert.False(MatchesWithinTolerance(
            one, """{"note":"n","cases":[{"points":[{"magnitudeDb":-3.0}]}]}"""));
        Assert.True(MatchesWithinTolerance(one, one));
    }

    /// <summary>
    /// The cases, chosen to cover what the two implementations could disagree about rather than to
    /// be representative of anything: every kind, an odd and an even order (the Butterworth Q
    /// ladder's own fault line), a gain of each sign, a Q at each end, a chain of several blocks, a
    /// bypassed block inside a live chain, a wholly bypassed chain, and both sample rates — since
    /// the design depends on the rate and a mapping that dropped it would pass at one.
    ///
    /// <para>The <b>wired</b> cases are chosen the same way, against what a propagation could get
    /// wrong rather than against what a reader would patch: a split summed back together (an
    /// addition of two complex numbers, which a magnitude-only propagation fails), two bypassed
    /// branches summed (+6.02 dB, which an implementation that read "every block bypassed" as unity
    /// fails), a dry path straight across, an orphan node, a patch with nothing wired at all (which
    /// is unity rather than silence), a diamond (whose shared block must be applied once rather than
    /// once per path), and a line wired against its own list order — the four in the middle being
    /// the ones a reader of the block list rather than of the wires would fail.</para>
    ///
    /// <para><b>No point sits on a notch's own centre</b>, deliberately: the magnitude there is
    /// exactly the floor on both sides, but the phase is <c>atan2</c> of two numbers that are zero
    /// to within rounding, so its sign is arbitrary and would make this test flap. What the depth
    /// <i>is</i> at the centre is pinned by each side's own unit tests instead.</para>
    /// </summary>
    private static Fixture Build()
    {
        const int terminal = FilterChainSpec.Terminal;
        var chains = new (string Name, bool Bypassed, FilterBlockSpec[] Blocks, FilterEdge[]? Edges)[]
        {
            ("second-order low-pass", false, [new(FilterKind.LowPass, 1000.0)], null),
            ("first-order low-pass", false, [new(FilterKind.LowPass, 320.0, Order: 1)], null),
            ("third-order low-pass", false, [new(FilterKind.LowPass, 2500.0, Order: 3)], null),
            ("eighth-order low-pass", false, [new(FilterKind.LowPass, 7000.0, Order: 8)], null),
            ("fourth-order high-pass", false, [new(FilterKind.HighPass, 80.0, Order: 4)], null),
            ("first-order high-pass", false, [new(FilterKind.HighPass, 22.0, Order: 1)], null),
            ("peaking, boost, wide", false, [new(FilterKind.Peaking, 900.0, Q: 0.4, GainDb: 11.5)], null),
            ("peaking, cut, narrow", false, [new(FilterKind.Peaking, 3300.0, Q: 12.0, GainDb: -18.0)], null),
            ("notch", false, [new(FilterKind.Notch, 1500.0, Q: 4.0)], null),
            ("notch, very narrow", false, [new(FilterKind.Notch, 55.0, Q: 20.0)], null),
            ("a chain of four", false,
            [
                new(FilterKind.HighPass, 30.0, Order: 3),
                new(FilterKind.Peaking, 220.0, Q: 1.8, GainDb: 6.5),
                new(FilterKind.Notch, 1700.0, Q: 8.0),
                new(FilterKind.LowPass, 9000.0, Order: 4),
            ], null),
            ("a chain with a bypassed block in it", false,
            [
                new(FilterKind.HighPass, 120.0, Order: 2),
                new(FilterKind.Peaking, 800.0, Q: 2.0, GainDb: -9.0, Bypassed: true),
                new(FilterKind.LowPass, 6000.0, Order: 2),
            ], null),
            ("a wholly bypassed chain", true, [new(FilterKind.LowPass, 1000.0), new(FilterKind.Notch, 50.0, Q: 6.0)], null),
            ("an empty chain", false, [], null),
            ("a block above this rate's ceiling", false, [new(FilterKind.LowPass, 30000.0)], null),

            // ---- wired patches. Each one is something the propagation could get wrong on its own.
            ("a line of three, wired", false,
            [
                new(FilterKind.HighPass, 60.0, Order: 2),
                new(FilterKind.Peaking, 500.0, Q: 1.1, GainDb: 4.0),
                new(FilterKind.LowPass, 8000.0, Order: 3),
            ], [new(terminal, 0), new(0, 1), new(1, 2), new(2, terminal)]),

            // Wired against the list order. It does NOT catch an implementation that ignored the
            // edges and ran the list -- a cascade's response is a product, so the order cannot
            // change it, which is exactly what this pins: a topological sort that comes back in a
            // non-trivial order must change nothing. What catches a reader of the list rather than
            // of the wires is the sum, the dry path, the orphan and the unwired patch below.
            ("a line wired against the list order", false,
            [
                new(FilterKind.LowPass, 2000.0, Order: 4),
                new(FilterKind.Peaking, 300.0, Q: 3.0, GainDb: -7.0),
                new(FilterKind.HighPass, 90.0, Order: 3),
            ], [new(terminal, 2), new(2, 1), new(1, 0), new(0, terminal)]),

            // A crossover summed back together: the one case where the answer is an addition of two
            // complex numbers rather than a product, so a magnitude-only propagation fails it.
            ("a split summed back together", false,
            [
                new(FilterKind.LowPass, 1200.0, Order: 4),
                new(FilterKind.HighPass, 1200.0, Order: 4),
            ], [new(terminal, 0), new(terminal, 1), new(0, terminal), new(1, terminal)]),

            // Dry plus wet. The wire straight across is the only thing that expresses it.
            ("dry plus a notch", false,
            [
                new(FilterKind.Notch, 400.0, Q: 2.5),
            ], [new(terminal, 0), new(0, terminal), new(terminal, terminal)]),

            // Two pass-through branches summed: +6.02 dB flat. An implementation that read "every
            // block bypassed" as unity reads 0 dB here.
            ("two bypassed branches summed", false,
            [
                new(FilterKind.LowPass, 1000.0, Bypassed: true),
                new(FilterKind.LowPass, 1000.0, Bypassed: true),
            ], [new(terminal, 0), new(terminal, 1), new(0, terminal), new(1, terminal)]),

            // A block wired to the sink and not to the source: its output is zero, so the patch is
            // the line beside it.
            ("a line with an orphan node", false,
            [
                new(FilterKind.LowPass, 1500.0, Order: 2),
                new(FilterKind.HighPass, 700.0, Order: 2),
            ], [new(terminal, 0), new(0, terminal), new(1, terminal)]),

            // Nothing wired to the sink: pass-through, never silence.
            ("a patch with nothing wired", false,
            [
                new(FilterKind.LowPass, 1000.0),
            ], []),

            // A bypassed node inside a wired line still passes through, so this is the two live
            // blocks in series.
            ("a wired line with a bypassed node in it", false,
            [
                new(FilterKind.HighPass, 150.0, Order: 2),
                new(FilterKind.Notch, 900.0, Q: 6.0, Bypassed: true),
                new(FilterKind.LowPass, 5000.0, Order: 2),
            ], [new(terminal, 0), new(0, 1), new(1, 2), new(2, terminal)]),

            // A diamond: one block feeding two branches that rejoin. Four nodes, two paths, and the
            // shared block's response has to be applied once rather than once per path.
            // ---- the two kinds that are not one biquad. A graphic equaliser IS sections, so what
            // it tests is the band table and the derived Q; a FIR is a whole second design, which
            // the browser has to reproduce to draw.
            ("a graphic equaliser, octave bands", false,
            [
                new(FilterKind.GraphicEq, 0.0, Equaliser: new GraphicEqSettings(
                    [6.0, 3.0, 0.0, -4.5, -2.0, 0.0, 2.5, 5.0, 1.0, -3.0], 31.25)),
            ], null),

            ("a graphic equaliser, third-octave bands", false,
            [
                new(FilterKind.GraphicEq, 0.0, Equaliser: new GraphicEqSettings(
                    [.. Enumerable.Range(0, 31).Select(i => Math.Round(6.0 * Math.Sin(i * 0.7), 3))],
                    1000.0 / Math.Pow(2.0, 17.0 / 3.0),
                    3)),
            ], null),

            ("a linear-phase response filter", false,
            [
                new(FilterKind.Response, 0.0, Response: new ResponseFilterSettings(
                    [
                        new ResponsePoint(20.0, 0.0),
                        new ResponsePoint(1000.0, 0.0),
                        new ResponsePoint(4000.0, -12.0),
                        new ResponsePoint(20000.0, -12.0),
                    ],
                    255)),
            ], null),

            ("a short response filter, tilted", false,
            [
                new(FilterKind.Response, 0.0, Response: new ResponseFilterSettings(
                    [new ResponsePoint(30.0, 8.0), new ResponsePoint(15000.0, -8.0)],
                    127)),
            ], null),

            // A FIR beside a biquad in one chain, which is the path where a list is no longer a
            // cascade and the response becomes a product of each block's own transfer.
            ("a FIR in a chain with a biquad", false,
            [
                new(FilterKind.HighPass, 120.0, Order: 2),
                new(FilterKind.Response, 0.0, Response: new ResponseFilterSettings(
                    [new ResponsePoint(50.0, 4.0), new ResponsePoint(9000.0, -6.0)], 101)),
            ], null),

            // And a FIR wired into a patch that SUMS, which is both new things at once.
            ("a FIR summed with a dry path", false,
            [
                new(FilterKind.Response, 0.0, Response: new ResponseFilterSettings(
                    [new ResponsePoint(40.0, 0.0), new ResponsePoint(1200.0, 0.0), new ResponsePoint(5000.0, -18.0),
                     new ResponsePoint(20000.0, -18.0)],
                    151)),
            ], [new(terminal, 0), new(0, terminal), new(terminal, terminal)]),

            // A LOADED impulse response, whose taps are written into the fixture rather than
            // designed from it -- see FixtureConvolution. Deliberately NOT symmetric: a decaying
            // oscillation with a reflection behind it, i.e. what a measured response looks like, so
            // a client evaluating it with the symmetric shortcut gets a different phase and fails.
            ("a loaded impulse response", false,
            [
                new(FilterKind.Convolution, 0.0, Convolution: new ConvolutionSettings(
                    "cabinet.wav", ConvolutionChannel.Left, 2048, true)
                {
                    Taps = AsymmetricKernel(96),
                }),
            ], null),

            // And one in a chain beside a biquad, which is where its transfer has to be a factor of
            // a product rather than the whole answer.
            ("a loaded impulse response with a biquad", false,
            [
                new(FilterKind.Convolution, 0.0, Convolution: new ConvolutionSettings(
                    "cabinet.wav", ConvolutionChannel.Left, 2048, true)
                {
                    Taps = AsymmetricKernel(64),
                }),
                new(FilterKind.HighPass, 90.0, Order: 2),
            ], null),

            // ---- the two kinds that are not a shape. A LEVEL is one b0 and would hardly need
            // pinning on its magnitude; what it needs pinning on is its SIGN, since an inverter is
            // the one block here whose whole effect is a phase of 180 degrees and an
            // implementation that read Invert as a negative level would agree about every
            // magnitude.
            ("a level", false, [new(FilterKind.Gain, 0.0, GainDb: 6.0)], null),
            ("an inverted level", false, [new(FilterKind.Gain, 0.0, GainDb: -3.5, Invert: true)], null),
            ("a flat inverter", false, [new(FilterKind.Gain, 0.0, Invert: true)], null),

            // A DELAY is a second implementation of the interpolating kernel, which is the real
            // thing to pin -- and the three cases below are its three branches. 64/48000 s is a
            // whole number of samples at BOTH rates, so it is the exact e^{-jwD} path; the second
            // is fractional at both; and the third is 7.2 samples at 48 kS/s -- below the kernel's
            // own half-length, so rounded to 7 -- and 28.8 at 192, where it is not. One case
            // therefore exercises both branches, which is what makes the two rates worth having.
            ("a delay of a whole number of samples", false,
            [
                new(FilterKind.Delay, 0.0, DelaySeconds: 64.0 / 48000.0),
            ], null),

            ("a fractional delay", false,
            [
                new(FilterKind.Delay, 0.0, DelaySeconds: 0.0008441),
            ], null),

            ("a delay too short to carry a fraction at 48 kS/s", false,
            [
                new(FilterKind.Delay, 0.0, DelaySeconds: 0.00015),
            ], null),

            // The pair's whole point: a delayed branch summed with a dry one is a comb, which is
            // an addition of two complex numbers where one of them has a linear phase -- so a
            // client that drew a delay as a flat line would read 6.02 dB everywhere.
            ("a delay summed with a dry path", false,
            [
                new(FilterKind.Delay, 0.0, DelaySeconds: 0.0005),
            ], [new(terminal, 0), new(0, terminal), new(terminal, terminal)]),

            // And a level deciding how much of one branch arrives, which is the other half of a
            // blend and the one shape an inverter turns into a subtraction.
            ("a blend of a filtered branch at a level with a dry one", false,
            [
                new(FilterKind.LowPass, 800.0, Order: 2),
                new(FilterKind.Gain, 0.0, GainDb: -6.0, Invert: true),
            ], [new(terminal, 0), new(0, 1), new(1, terminal), new(terminal, terminal)]),

            ("a diamond", false,
            [
                new(FilterKind.HighPass, 40.0, Order: 2),
                new(FilterKind.LowPass, 800.0, Order: 2),
                new(FilterKind.Peaking, 2500.0, Q: 1.6, GainDb: 8.0),
                new(FilterKind.LowPass, 12000.0, Order: 2),
            ],
            [
                new(terminal, 0),
                new(0, 1),
                new(0, 2),
                new(1, 3),
                new(2, 3),
                new(3, terminal),
            ]),
        };

        // Three per decade from 10 Hz, plus a few awkward ones: none of them lands on a centre
        // frequency above, and the top one is inside 0.45 fs at 48 kS/s.
        double[] freqs =
        [
            10.0, 21.5, 46.4, 100.0, 215.0, 464.0, 1000.0, 2150.0, 4640.0,
            10000.0, 15000.0, 19000.0, 21.0, 63.0, 440.0, 3140.0, 7777.0,
        ];

        var cases = new List<FixtureCase>();
        foreach (double rate in new[] { 48000.0, 192000.0 })
        {
            foreach (var (name, bypassed, blocks, edges) in chains)
            {
                // The spec's own response, which answers for a cascade and for a patch -- and for a
                // cascade it is the same arithmetic in the same order Biquad.ResponseAt does, so
                // every case written before the canvas existed still produces the same figures.
                var spec = new FilterChainSpec(blocks, bypassed, edges);
                Assert.Null(spec.Validate());

                var points = freqs
                    .Select(f => spec.ResponseAt(f, rate))
                    .Zip(freqs, (r, f) => new FixturePoint(f, r.MagnitudeDb, r.PhaseDeg))
                    .ToList();

                cases.Add(new FixtureCase(
                    name,
                    rate,
                    bypassed,
                    [.. blocks.Select(b => new FixtureBlock(
                        ClientKindName(b.Kind),
                        b.FrequencyHz,
                        b.Q,
                        b.GainDb,
                        b.Order,
                        b.Bypassed,
                        b.Equaliser is null
                            ? null
                            : new FixtureEqualiser(
                                b.Equaliser.GainsDb, b.Equaliser.StartHz, b.Equaliser.BandsPerOctave),
                        b.Response is null
                            ? null
                            : new FixtureResponse(
                                [.. b.Response.Points.Select(p => new FixtureResponsePoint(p.FreqHz, p.GainDb))],
                                b.Response.Taps),
                        b.Convolution is null
                            ? null
                            : new FixtureConvolution(
                                b.Convolution.Path,
                                b.Convolution.Channel.ToString(),
                                b.Convolution.ResolvedMaxTaps,
                                b.Convolution.Normalise,
                                b.Convolution.Taps ?? []),
                        b.Invert,
                        b.DelaySeconds))],
                    edges is null ? null : [.. edges.Select(e => new FixtureEdge(e.From, e.To))],
                    points));
            }
        }

        return new Fixture(
            "Generated by Tonebench.Dsp.Tests.FilterAgreementFixtureTests. Do not edit by hand: " +
            "it is what pins web/src/filters/biquad.ts to Tonebench.Dsp's own arithmetic. " +
            "If this file changes, both sides' tests have to agree about why.",
            cases);
    }

    /// <summary>
    /// A kernel that is deliberately not symmetric: a 700 Hz oscillation decaying over about a
    /// millisecond with one reflection behind it, normalised to unit peak tap.
    ///
    /// <para>Asymmetry is the whole point of it. A symmetric kernel has linear phase, so the
    /// shortcut a designed FIR is evaluated with — half the taps answering for all of them — gives
    /// the right answer and the fixture would pass against a client that used it here. This one
    /// does not: its phase is whatever the taps say, which is what a measured response is.</para>
    ///
    /// <para>Written in terms of a <i>sample index</i> rather than a time, so one set of taps is
    /// one filter and the fixture's two rates exercise the same coefficients at two rates — which
    /// is exactly what a loaded kernel does, since the file is resampled rather than redesigned.</para>
    /// </summary>
    private static double[] AsymmetricKernel(int taps)
    {
        var kernel = new double[taps];
        for (int n = 0; n < taps; n++)
            kernel[n] = Math.Exp(-n / 18.0) * Math.Sin(2.0 * Math.PI * n / 11.0);

        kernel[Math.Min(taps - 1, 13)] += 0.6;

        double peak = 0.0;
        foreach (double v in kernel)
            peak = Math.Max(peak, Math.Abs(v));

        if (peak > 0.0)
        {
            for (int n = 0; n < taps; n++)
                kernel[n] /= peak;
        }

        return kernel;
    }

    /// <summary>The client's spelling of a kind — the one mapping between the two implementations.</summary>
    private static string ClientKindName(FilterKind kind) => kind switch
    {
        FilterKind.LowPass => "lowpass",
        FilterKind.HighPass => "highpass",
        FilterKind.Peaking => "peaking",
        FilterKind.Notch => "notch",
        FilterKind.GraphicEq => "graphiceq",
        FilterKind.Response => "response",
        FilterKind.Convolution => "convolution",
        FilterKind.Gain => "gain",
        FilterKind.Delay => "delay",
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, "No client spelling for this kind."),
    };

    private static string FixturePath()
    {
        // Walk up from the test binary to the repository root, as UdevRulesTests does.
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "web", "src", "filters")))
            dir = dir.Parent;

        Assert.NotNull(dir);
        return Path.Combine(dir!.FullName, "web", "src", "filters", "agreement.fixture.json");
    }
}
