using System.Reflection;
using Tonebench.App.Endpoints;
using Tonebench.Data;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// That <c>MeasurementSaveService.ToAppliedResponse</c> carries every field it shares a name with
/// on <see cref="FftSpectrumParameters"/>.
///
/// <para><b>A field stored and not projected is not an error, it is a default</b> — which is the
/// <c>ChirpStartHz</c> fault this project has already paid for once, and which the generator's
/// filter chain reproduced exactly: the chain was written to <c>params_json</c> correctly, read
/// back correctly, applied to the device correctly, and never reached the editor, because the one
/// hand-written projection between them did not mention it. Nothing failed; the editor simply came
/// up empty, which reads as "the filter was not saved".</para>
///
/// <para>A text audit rather than a round trip, on <c>UdevRulesTests</c>' terms: the projection is
/// a positional constructor call forty arguments long, so what is worth asserting is that each
/// shared name appears in it at all. The alternative — calling <c>ApplyAsync</c> with a repository
/// and comparing — would pin the values but needs the whole service built, and would still say
/// nothing about the forty-first field somebody adds next.</para>
/// </summary>
public class AppliedResponseProjectionTests
{
    /// <summary>
    /// Names that are deliberately not projected, with the reason each one is not.
    ///
    /// <para>Kept as a list rather than left out of the comparison, so adding a field here is a
    /// decision somebody writes down rather than an omission nobody notices.</para>
    /// </summary>
    private static readonly Dictionary<string, string> NotProjected = new()
    {
        // The response spells the generator out as two channels plus the snap flag (see its own
        // GeneratorLeft/GeneratorRight/SnapToBin), because that is the shape the panel stages.
        ["Generator"] = "spelled out as GeneratorLeft/GeneratorRight/SnapToBin",
    };

    [Fact]
    public void EveryFieldTheAppliedResponseSharesWithTheStoredParametersIsProjected()
    {
        string source = ProjectionSource();

        var stored = typeof(FftSpectrumParameters)
            .GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Select(p => p.Name)
            .ToHashSet(StringComparer.Ordinal);

        var missing = new List<string>();
        foreach (var property in typeof(MeasurementTypeAppliedResponse)
            .GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            if (!stored.Contains(property.Name) || NotProjected.ContainsKey(property.Name))
                continue;

            if (!source.Contains($"parameters.{property.Name}", StringComparison.Ordinal))
                missing.Add(property.Name);
        }

        Assert.True(
            missing.Count == 0,
            "MeasurementSaveService.ToAppliedResponse does not carry: " + string.Join(", ", missing) +
            ". A field stored and not projected reads back on the client as a default, with nothing failing.");
    }

    [Fact]
    public void TheGeneratorFilterIsOneOfThem()
    {
        // The case that found the audit, named so a later reader can see what it is guarding.
        Assert.Contains("parameters.GeneratorFilter", ProjectionSource(), StringComparison.Ordinal);
        Assert.Contains(
            nameof(MeasurementTypeAppliedResponse.GeneratorFilter),
            typeof(MeasurementTypeAppliedResponse)
                .GetProperties()
                .Select(p => p.Name));
    }

    [Fact]
    public void EveryDeliberateOmissionNamesAFieldThatReallyExists()
    {
        // So the exemption list cannot keep excusing a field that has since been renamed away.
        var stored = typeof(FftSpectrumParameters).GetProperties().Select(p => p.Name).ToHashSet(StringComparer.Ordinal);
        foreach (string name in NotProjected.Keys)
            Assert.Contains(name, stored);
    }

    private static string ProjectionSource()
    {
        string path = Path.Combine(ServicesDirectory(), "MeasurementSaveService.cs");
        string source = File.ReadAllText(path);
        int start = source.IndexOf("ToAppliedResponse(FftSpectrumParameters parameters)", StringComparison.Ordinal);
        Assert.True(start > 0, $"ToAppliedResponse was not found in {path}; this audit needs rewriting.");
        int end = source.IndexOf(");", start, StringComparison.Ordinal);
        Assert.True(end > start, "ToAppliedResponse's call was not found; this audit needs rewriting.");
        return source[start..end];
    }

    private static string ServicesDirectory()
    {
        // Walk up from the test binary to the repository root, as UdevRulesTests does.
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "Tonebench.App", "Services")))
            dir = dir.Parent;

        Assert.NotNull(dir);
        return Path.Combine(dir!.FullName, "src", "Tonebench.App", "Services");
    }
}
