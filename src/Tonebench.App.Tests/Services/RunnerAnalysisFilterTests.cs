using System.Text.RegularExpressions;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// That every runner measures <b>unfiltered</b>, which on the analysis side is a line each of them
/// has to write rather than something the type system gives.
///
/// <para>The generator side needed no audit: <c>ConfigureGeneratorAsync</c>'s chain parameter
/// defaults to null, so a runner that passes nothing is unfiltered by construction. The analysis
/// chain cannot work that way — it rides on <see cref="Streaming.SpectrumPipelineOptions"/>, which
/// every runner builds with a <c>with</c>-expression off the <i>live</i> options, so inheriting is
/// the default and switching off is the deliberate act. That is exactly how
/// <c>Weighting = WeightingSpec.None</c> already works, and it is why these two are audited
/// together: <b>wherever a runner forces the weighting off it must force the filter off</b>, since
/// both say the same thing — a measurement is measured over the plain band, through the plain
/// signal.</para>
///
/// <para>What it would cost is not subtle. A THD sweep run through a 2 kHz low-pass reports the
/// filter's own roll-off as the DUT's and its THD figures fall as the harmonics leave the
/// passband; a frequency response does the same across the whole curve. Nothing fails, and nothing
/// on screen says the trace is of a filtered capture.</para>
/// </summary>
public class RunnerAnalysisFilterTests
{
    [Fact]
    public void EveryRunnerThatForcesTheWeightingOffAlsoForcesTheAnalysisFilterOff()
    {
        var offenders = new List<string>();
        int sites = 0;

        foreach (string path in Directory.EnumerateFiles(AppSourceDirectory(), "*.cs", SearchOption.AllDirectories))
        {
            string name = Path.GetFileName(path);

            // The pipeline's own retention slot carries a WeightingSpec field initialiser, not a
            // runner's options -- see RetainedSpectrum.
            if (name == "SpectrumPipeline.cs")
                continue;

            string source = File.ReadAllText(path);
            foreach (Match match in Regex.Matches(source, @"Weighting\s*=\s*WeightingSpec\.None\s*,"))
            {
                sites++;

                // The two lines belong to the same object initialiser, so the filter has to appear
                // between this one and the closing brace of it. Looking only forward is deliberate:
                // writing it first would be just as correct, but every existing site writes the
                // weighting first and keeping one order makes a missing line obvious by eye too.
                int from = match.Index;
                int to = source.IndexOf("};", from, StringComparison.Ordinal);
                string initialiser = to > from ? source[from..to] : source[from..];

                if (!initialiser.Contains("InputFilter = null", StringComparison.Ordinal))
                    offenders.Add($"{name} at offset {from}");
            }
        }

        Assert.True(sites >= 8, $"expected at least the eight known runner sites, found {sites}");
        Assert.True(
            offenders.Count == 0,
            "These force the weighting off but not the analysis filter: " + string.Join(", ", offenders) +
            ". A runner that inherits the live chain reports the filter's own response as the DUT's.");
    }

    private static string AppSourceDirectory()
    {
        // Walk up from the test binary to the repository root, as UdevRulesTests does.
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "Tonebench.App", "Services")))
            dir = dir.Parent;

        Assert.NotNull(dir);
        return Path.Combine(dir!.FullName, "src", "Tonebench.App");
    }
}
