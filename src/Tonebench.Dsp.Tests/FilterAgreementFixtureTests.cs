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

    private sealed record FixtureBlock(
        string Kind,
        double FrequencyHz,
        double Q,
        double GainDb,
        int Order,
        bool Bypassed);

    private sealed record FixturePoint(double FreqHz, double MagnitudeDb, double PhaseDeg);

    private sealed record FixtureCase(
        string Name,
        double SampleRateHz,
        bool ChainBypassed,
        IReadOnlyList<FixtureBlock> Blocks,
        IReadOnlyList<FixturePoint> Points);

    private sealed record Fixture(string Note, IReadOnlyList<FixtureCase> Cases);

    [Fact]
    public void TheClientsFilterCurveIsPinnedToThisAssemblysArithmetic()
    {
        var fixture = Build();
        string json = JsonSerializer.Serialize(fixture, Options).ReplaceLineEndings("\n");
        string path = FixturePath();

        string? existing = File.Exists(path)
            ? File.ReadAllText(path).ReplaceLineEndings("\n")
            : null;

        if (existing == json)
            return;

        File.WriteAllText(path, json);
        Assert.Fail(
            existing is null
                ? $"The filter agreement fixture did not exist and has been written to {path}. " +
                  "Commit it, and run the client tests so the browser's own answers are checked against it."
                : $"The filter agreement fixture at {path} no longer matches this assembly's arithmetic, " +
                  "and has been rewritten. If that change was intended, commit the new fixture and run the " +
                  "client tests; if it was not, the diff is what changed.");
    }

    /// <summary>
    /// The cases, chosen to cover what the two implementations could disagree about rather than to
    /// be representative of anything: every kind, an odd and an even order (the Butterworth Q
    /// ladder's own fault line), a gain of each sign, a Q at each end, a chain of several blocks, a
    /// bypassed block inside a live chain, a wholly bypassed chain, and both sample rates — since
    /// the design depends on the rate and a mapping that dropped it would pass at one.
    ///
    /// <para><b>No point sits on a notch's own centre</b>, deliberately: the magnitude there is
    /// exactly the floor on both sides, but the phase is <c>atan2</c> of two numbers that are zero
    /// to within rounding, so its sign is arbitrary and would make this test flap. What the depth
    /// <i>is</i> at the centre is pinned by each side's own unit tests instead.</para>
    /// </summary>
    private static Fixture Build()
    {
        var chains = new (string Name, bool Bypassed, FilterBlockSpec[] Blocks)[]
        {
            ("second-order low-pass", false, [new(FilterKind.LowPass, 1000.0)]),
            ("first-order low-pass", false, [new(FilterKind.LowPass, 320.0, Order: 1)]),
            ("third-order low-pass", false, [new(FilterKind.LowPass, 2500.0, Order: 3)]),
            ("eighth-order low-pass", false, [new(FilterKind.LowPass, 7000.0, Order: 8)]),
            ("fourth-order high-pass", false, [new(FilterKind.HighPass, 80.0, Order: 4)]),
            ("first-order high-pass", false, [new(FilterKind.HighPass, 22.0, Order: 1)]),
            ("peaking, boost, wide", false, [new(FilterKind.Peaking, 900.0, Q: 0.4, GainDb: 11.5)]),
            ("peaking, cut, narrow", false, [new(FilterKind.Peaking, 3300.0, Q: 12.0, GainDb: -18.0)]),
            ("notch", false, [new(FilterKind.Notch, 1500.0, Q: 4.0)]),
            ("notch, very narrow", false, [new(FilterKind.Notch, 55.0, Q: 20.0)]),
            ("a chain of four", false,
            [
                new(FilterKind.HighPass, 30.0, Order: 3),
                new(FilterKind.Peaking, 220.0, Q: 1.8, GainDb: 6.5),
                new(FilterKind.Notch, 1700.0, Q: 8.0),
                new(FilterKind.LowPass, 9000.0, Order: 4),
            ]),
            ("a chain with a bypassed block in it", false,
            [
                new(FilterKind.HighPass, 120.0, Order: 2),
                new(FilterKind.Peaking, 800.0, Q: 2.0, GainDb: -9.0, Bypassed: true),
                new(FilterKind.LowPass, 6000.0, Order: 2),
            ]),
            ("a wholly bypassed chain", true, [new(FilterKind.LowPass, 1000.0), new(FilterKind.Notch, 50.0, Q: 6.0)]),
            ("an empty chain", false, []),
            ("a block above this rate's ceiling", false, [new(FilterKind.LowPass, 30000.0)]),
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
            foreach (var (name, bypassed, blocks) in chains)
            {
                var spec = new FilterChainSpec(blocks, bypassed);
                var sections = spec.Sections(rate);
                var points = freqs
                    .Select(f => Biquad.ResponseAt(sections, f, rate))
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
                        b.Bypassed))],
                    points));
            }
        }

        return new Fixture(
            "Generated by Tonebench.Dsp.Tests.FilterAgreementFixtureTests. Do not edit by hand: " +
            "it is what pins web/src/filters/biquad.ts to Tonebench.Dsp's own arithmetic. " +
            "If this file changes, both sides' tests have to agree about why.",
            cases);
    }

    /// <summary>The client's spelling of a kind — the one mapping between the two implementations.</summary>
    private static string ClientKindName(FilterKind kind) => kind switch
    {
        FilterKind.LowPass => "lowpass",
        FilterKind.HighPass => "highpass",
        FilterKind.Peaking => "peaking",
        FilterKind.Notch => "notch",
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
