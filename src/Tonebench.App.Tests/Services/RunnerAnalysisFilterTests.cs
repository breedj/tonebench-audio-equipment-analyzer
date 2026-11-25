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
/// <c>Weighting = WeightingSpec.None</c> already works, and it is why these are audited
/// together: <b>wherever a runner forces the weighting off it must force the filter and the mains
/// exclusion off too</b>, since all three say the same thing — a measurement is measured over the
/// plain band, through the plain signal, with nothing left out of it.</para>
///
/// <para>What it would cost is not subtle. A THD sweep run through a 2 kHz low-pass reports the
/// filter's own roll-off as the DUT's and its THD figures fall as the harmonics leave the
/// passband; a frequency response does the same across the whole curve. A sweep that inherited the
/// mains exclusion would report a hum-notched THD+N at every point, which is a figure nobody asked
/// for. Nothing fails in either case, and nothing on screen says so.</para>
/// </summary>
public class RunnerAnalysisFilterTests
{
    /// <summary>
    /// The lines a runner's options initialiser must carry alongside <c>Weighting</c>. Each is the
    /// off state of something that changes what the readings are.
    /// </summary>
    private static readonly string[] RequiredOffSwitches = ["InputFilter = null", "MainsExclusion = null"];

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

                // The lines belong to the same object initialiser, so each has to appear between
                // this one and the closing brace of it. Looking only forward is deliberate:
                // writing them first would be just as correct, but every existing site writes the
                // weighting first and keeping one order makes a missing line obvious by eye too.
                int from = match.Index;
                int to = source.IndexOf("};", from, StringComparison.Ordinal);
                string initialiser = to > from ? source[from..to] : source[from..];

                foreach (string required in RequiredOffSwitches)
                {
                    if (!initialiser.Contains(required, StringComparison.Ordinal))
                        offenders.Add($"{name} at offset {from}: missing `{required}`");
                }
            }
        }

        Assert.True(sites >= 9, $"expected at least the nine known runner sites, found {sites}");
        Assert.True(
            offenders.Count == 0,
            "These force the weighting off but not everything that goes with it: " + string.Join(", ", offenders) +
            ". A runner that inherits the live chain reports the filter's own response as the DUT's; " +
            "one that inherits the mains exclusion reports a hum-notched THD+N at every point.");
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
