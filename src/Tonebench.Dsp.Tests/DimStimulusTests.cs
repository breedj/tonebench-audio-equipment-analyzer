using System.Text.Encodings.Web;
using System.Text.Json;
using Tonebench.Dsp;

namespace Tonebench.Dsp.Tests;

public class DimStimulusTests
{
    [Fact]
    public void TheStandardCombIsFiveSquareHarmonicsAndTheSine_AtMinus90AndZero()
    {
        var tones = DimStimulus.Tones(3150.0, 15000.0, 4.0, DimStimulus.SquareCornerHz, 0.0);

        Assert.Equal([3150.0, 9450.0, 15750.0, 22050.0, 28350.0, 15000.0], tones.Select(t => t.FrequencyHz));
        Assert.All(tones.Take(5), t => Assert.Equal(-Math.PI / 2.0, t.PhaseRad));
        Assert.Equal(0.0, tones[5].PhaseRad);

        // -1.29 dB for the fundamental and -13.98 dB for the sine at 4:1 -- the figures the
        // client's dimTones documents.
        Assert.Equal(-1.29, tones[0].AmplitudeDbv, 2);
        Assert.Equal(-13.98, tones[5].AmplitudeDbv, 2);
    }

    [Fact]
    public void TheCombsSampledPeak_IsItsSineEquivalentAmplitude()
    {
        // The whole level convention: at a sine-equivalent level S the comb's peak is the peak of a
        // sine at S. Sampled finely over one period of the common repeat (the square's period times
        // the sine's, via their gcd of 150 Hz); a coarse grid would under-read it.
        double levelDbv = -6.0;
        var tones = DimStimulus.Tones(3150.0, 15000.0, 4.0, DimStimulus.SquareCornerHz, levelDbv);
        double period = 1.0 / 150.0;
        const int samples = 400_000;
        double peak = 0.0;
        for (int i = 0; i < samples; i++)
        {
            double t = period * i / samples;
            double sum = 0.0;
            foreach (var tone in tones)
                sum += Math.Sqrt(2.0) * Math.Pow(10.0, tone.AmplitudeDbv / 20.0) * Math.Cos((2.0 * Math.PI * tone.FrequencyHz * t) + tone.PhaseRad);
            peak = Math.Max(peak, Math.Abs(sum));
        }

        double expected = Math.Sqrt(2.0) * Math.Pow(10.0, levelDbv / 20.0);
        Assert.Equal(expected, peak, expected * 2e-4);
    }

    [Fact]
    public void TheMeasuredInverse_ReturnsTheLevelTheCombWasBuiltAt()
    {
        var tones = DimStimulus.Tones(3150.0, 15000.0, 4.0, DimStimulus.SquareCornerHz, -3.7);
        Assert.Equal(-3.7, DimStimulus.SineEquivalentDbv(tones[0].AmplitudeDbv, tones[^1].AmplitudeDbv, 5), 9);

        // And the two-tone formula would have read it 0.52 dB high.
        Assert.Equal(-3.7 + 0.518, IntermodulationPresets.SineEquivalentDbv(tones[0].AmplitudeDbv, tones[^1].AmplitudeDbv), 2);
    }

    [Fact]
    public void TheAmplitudeSum_Is4Point81DbAboveTheCombsPeak()
    {
        double factor = DimStimulus.AmplitudeSumFactor(4.0, 5);
        Assert.Equal(1.7398, factor, 4);
        Assert.Equal(4.81, 20.0 * Math.Log10(factor), 2);
    }

    [Theory]
    [InlineData(1, 1.0)]
    [InlineData(5, 0.928598)]
    [InlineData(8, 0.926993)]
    public void TheSquarePeakFactor_MatchesItsDocumentedValues(int harmonics, double expected) =>
        Assert.Equal(expected, DimStimulus.SquarePeakFactor(harmonics), 6);

    [Theory]
    [InlineData(3150.0, 30000.0, 5)]
    [InlineData(3150.0, 100000.0, 16)]
    [InlineData(3150.0, 3000.0, 1)]
    [InlineData(0.0, 30000.0, 1)]
    public void TheHarmonicCount_IsTheOddHarmonicsUnderTheCorner(double lowHz, double cornerHz, int expected) =>
        Assert.Equal(expected, DimStimulus.SquareHarmonicCount(lowHz, cornerHz));
}

/// <summary>
/// Writes <c>web/src/imd/dim.fixture.json</c> from <see cref="DimStimulus"/> and fails if what is
/// on disk no longer matches -- the same golden-file arrangement as
/// <see cref="FilterAgreementFixtureTests"/>, for the same reason. The FFT screen builds the DIM
/// comb in the browser (<c>dimComb</c> in <c>web/src/imd/presets.ts</c>) and the IMD sweep builds it
/// here, so without this the two screens could play two different DIM stimuli under one name, and
/// nothing on either would say so. The client half is <c>web/src/imd/dim.test.ts</c>.
/// </summary>
public class DimStimulusFixtureTests
{
    private const double FixtureTolerance = 1e-10;

    private static readonly JsonSerializerOptions Options = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private sealed record FixtureTone(double FreqHz, double AmpDbv, double PhaseRad);

    private sealed record FixtureCase(
        double LowHz, double HighHz, double Ratio, double CornerHz, double SineEquivalentDbv,
        int Harmonics, double PeakFactor, IReadOnlyList<FixtureTone> Tones);

    private sealed record Fixture(string Note, IReadOnlyList<FixtureCase> Cases);

    private static Fixture Build()
    {
        (double Low, double High, double Ratio, double Corner, double Level)[] cases =
        [
            (3150.0, 15000.0, 4.0, DimStimulus.SquareCornerHz, 0.0),
            (3150.0, 15000.0, 4.0, DimStimulus.SquareCornerHz, -20.0),
            (3150.0, 15000.0, 4.0, 100_000.0, 6.0),
            // Snapped as the sweep snaps them, at 192 kHz / 131072.
            (3149.4140625, 14999.4140625, 4.0, DimStimulus.SquareCornerHz, -6.02),
            (1000.0, 12000.0, 1.0, 10_000.0, -10.0),
        ];

        return new Fixture(
            "Written by Tonebench.Dsp.Tests.DimStimulusFixtureTests from DimStimulus; read by web/src/imd/dim.test.ts. Do not edit by hand.",
            [.. cases.Select(c =>
            {
                int harmonics = DimStimulus.SquareHarmonicCount(c.Low, c.Corner);
                return new FixtureCase(
                    c.Low, c.High, c.Ratio, c.Corner, c.Level, harmonics, DimStimulus.SquarePeakFactor(harmonics),
                    [.. DimStimulus.Tones(c.Low, c.High, c.Ratio, c.Corner, c.Level).Select(t => new FixtureTone(t.FrequencyHz, t.AmplitudeDbv, t.PhaseRad))]);
            })]);
    }

    [Fact]
    public void TheClientsDimCombIsPinnedToThisAssemblysComb()
    {
        string json = JsonSerializer.Serialize(Build(), Options).ReplaceLineEndings("\n");
        string path = FixturePath();
        string? existing = File.Exists(path) ? File.ReadAllText(path).ReplaceLineEndings("\n") : null;

        if (existing == json)
            return;
        if (existing is not null && Same(JsonDocument.Parse(existing).RootElement, JsonDocument.Parse(json).RootElement))
            return;

        File.WriteAllText(path, json);
        Assert.Fail(
            existing is null
                ? $"The DIM fixture did not exist and has been written to {path}. Commit it and run the client tests."
                : $"The DIM fixture at {path} no longer matches DimStimulus and has been rewritten. If that was intended, " +
                  "commit it and run the client tests; if not, the diff is what changed.");
    }

    private static bool Same(JsonElement a, JsonElement b)
    {
        if (a.ValueKind != b.ValueKind)
            return false;

        switch (a.ValueKind)
        {
            case JsonValueKind.Object:
                var others = b.EnumerateObject().ToDictionary(p => p.Name, p => p.Value);
                int seen = 0;
                foreach (var property in a.EnumerateObject())
                {
                    if (!others.TryGetValue(property.Name, out var other) || !Same(property.Value, other))
                        return false;
                    seen++;
                }

                return seen == others.Count;
            case JsonValueKind.Array:
                return a.GetArrayLength() == b.GetArrayLength()
                    && a.EnumerateArray().Zip(b.EnumerateArray()).All(pair => Same(pair.First, pair.Second));
            case JsonValueKind.Number:
                return Math.Abs(a.GetDouble() - b.GetDouble()) <= FixtureTolerance;
            case JsonValueKind.String:
                return a.GetString() == b.GetString();
            default:
                return true;
        }
    }

    private static string FixturePath()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "web", "src", "imd")))
            dir = dir.Parent;

        Assert.NotNull(dir);
        return Path.Combine(dir!.FullName, "web", "src", "imd", "dim.fixture.json");
    }
}
