namespace Tonebench.App.Tests.Services;

/// <summary>
/// Every measured record a runner takes goes through a capture that notices a break in the audio
/// stream -- <see cref="Tonebench.App.Services.ResponseCaptureSupport"/>'s
/// <c>FlushAndCaptureAsync</c>, <see cref="Tonebench.App.Services.SteppedCaptureSupport"/>'s
/// checked capture, or the distortion sweeps' <c>SweepPointTrust</c>.
///
/// <para>An audit for the reason <see cref="RunnerSampleRateCoverageTests"/> is one: the fault is an
/// <i>absence</i>. A runner that empties the window with a bare <c>pipeline.Flush(0)</c> and waits
/// works perfectly on every bench that drops nothing -- every bench the suite builds -- and on one
/// that does, splices its record with nothing on screen to say so. The record loops of four
/// measurements were exactly that until 2026-12-03. So the one direct <c>Flush(0)</c> a runner may
/// still make is the stepped impedance's, which brackets each record itself, and it is named.</para>
/// </summary>
public class RunnerStreamBreakCoverageTests
{
    /// <summary>The runner files allowed a direct <c>pipeline.Flush(0)</c>, and why.</summary>
    private static readonly Dictionary<string, string> Allowed = new()
    {
        // Each stepped-impedance record is its own capture behind its own flush and is bracketed
        // in place, with a retake; it averages cross-spectra, which no shared helper does.
        ["ImpedanceRunner"] = "brackets its stepped records in CaptureStepAsync",
    };

    private static string ServicesPath()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "Tonebench.sln")))
            dir = dir.Parent;

        Assert.NotNull(dir);
        return Path.Combine(dir!.FullName, "src", "Tonebench.App", "Services");
    }

    [Fact]
    public void NoRunner_TakesARecordWithoutNoticingABreakInTheStream()
    {
        var offenders = new List<string>();

        foreach (string path in Directory.EnumerateFiles(ServicesPath(), "*Runner.cs"))
        {
            string name = Path.GetFileNameWithoutExtension(path);
            var lines = File.ReadAllLines(path)
                .Where(l => !l.TrimStart().StartsWith("//", StringComparison.Ordinal))
                .Where(l => l.Contains("pipeline.Flush(0)", StringComparison.Ordinal))
                .ToList();

            if (lines.Count == 0)
                continue;

            if (!Allowed.ContainsKey(name))
            {
                offenders.Add(name);
                continue;
            }

            // The allowed one has to keep its bracket beside the flush, or the exemption is a lie.
            string source = File.ReadAllText(path);
            Assert.Contains("(session.DroppedRxChunks, session.DroppedBlocks)", source);
        }

        Assert.True(
            offenders.Count == 0,
            $"These runners empty the window with a bare pipeline.Flush(0): {string.Join(", ", offenders)}. "
                + "Take the record through ResponseCaptureSupport.FlushAndCaptureAsync (or a checked capture) instead.");
    }

    /// <summary>
    /// The probes too: a level or range probe reads one short record and corrects the generator or
    /// picks the range from it, so a splice there is a wrong level or a wrong range for the whole
    /// run. Each broadband runner's probes go through
    /// <c>ResponseCaptureSupport.ConfigureAndCaptureProbeAsync</c>; a probe that configures and
    /// waits on its own is the shape this audit exists to find.
    /// </summary>
    [Theory]
    [InlineData("FrequencyResponseRunner")]
    [InlineData("ImpulseResponseRunner")]
    [InlineData("ImpedanceRunner")]
    public void NoBroadbandProbe_TakesItsRecordWithoutNoticingABreak(string runner)
    {
        var bare = File.ReadAllLines(Path.Combine(ServicesPath(), runner + ".cs"))
            .Where(l => !l.TrimStart().StartsWith("//", StringComparison.Ordinal))
            .Where(l => l.Contains("await WaitForCaptureAsync(request, probeFftSize", StringComparison.Ordinal))
            .ToList();

        Assert.True(bare.Count == 0, $"{runner} takes a probe record bare: {string.Join(" | ", bare.Select(l => l.Trim()))}");
        Assert.Contains("ConfigureAndCaptureProbeAsync", File.ReadAllText(Path.Combine(ServicesPath(), runner + ".cs")));
    }

    [Fact]
    public void TheSharedHelpers_BracketTheMeasuredRecord()
    {
        string response = File.ReadAllText(Path.Combine(ServicesPath(), "ResponseCaptureSupport.cs"));
        string stepped = File.ReadAllText(Path.Combine(ServicesPath(), "SteppedCaptureSupport.cs"));

        Assert.Contains("(session.DroppedRxChunks, session.DroppedBlocks)", response);
        Assert.Contains("(session.DroppedRxChunks, session.DroppedBlocks)", stepped);
    }
}
