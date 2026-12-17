using System.Text.RegularExpressions;
using Tonebench.App.Services;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The measurements that compare the two inputs say when a microphone correction does not cancel
/// between them -- see <see cref="MicrophoneWarnings"/>.
/// </summary>
public class MicrophoneWarningsTests
{
    private static MicrophoneEntry Mic(string name) =>
        new(name, [new MicCalPoint(20, 1.0, null), new MicCalPoint(20000, 1.0, null)], 12.6);

    private static MicrophoneSetting Setting(bool enabled, MicrophoneEntry? left, MicrophoneEntry? right)
    {
        var setting = new MicrophoneSetting();
        setting.Set(enabled, left, right);
        return setting;
    }

    [Fact]
    public void AMicrophoneOnOneInputOnly_IsNamed_WithBothInputs()
    {
        string? warning = MicrophoneWarnings.Mismatched(Setting(true, Mic("UMIK"), null), "the impedance", "the ratio of the two inputs");

        Assert.NotNull(warning);
        Assert.Contains("“UMIK” on the left input", warning);
        Assert.Contains("no microphone on the right", warning);
        Assert.Contains("the impedance is the ratio of the two inputs", warning);
    }

    [Fact]
    public void TwoDifferentMicrophones_DoNotCancel()
    {
        Assert.NotNull(MicrophoneWarnings.Mismatched(Setting(true, Mic("UMIK"), Mic("ECM8000")), "crosstalk", "a difference"));
    }

    [Fact]
    public void TheSameMicrophoneOnBothInputs_Cancels_AndSaysNothing()
    {
        // Case-insensitive, the library's own comparison.
        Assert.Null(MicrophoneWarnings.Mismatched(Setting(true, Mic("UMIK"), Mic("umik")), "crosstalk", "a difference"));
    }

    [Fact]
    public void CorrectionOffOrNothingAssigned_SaysNothing()
    {
        Assert.Null(MicrophoneWarnings.Mismatched(Setting(false, Mic("UMIK"), null), "crosstalk", "a difference"));
        Assert.Null(MicrophoneWarnings.Mismatched(Setting(true, null, null), "crosstalk", "a difference"));
        Assert.Null(MicrophoneWarnings.Mismatched(null, "crosstalk", "a difference"));
    }

    /// <summary>
    /// A fixture has no microphone in it: a standard captured through any correction -- even the
    /// same microphone on both inputs, which cancels in a measurement -- is stored corrected.
    /// </summary>
    [Fact]
    public void AFixtureStandard_IsWarnedAboutWheneverAnyMicrophoneIsInForce()
    {
        Assert.NotNull(MicrophoneWarnings.FixtureStandard(Setting(true, Mic("UMIK"), Mic("UMIK"))));
        Assert.NotNull(MicrophoneWarnings.FixtureStandard(Setting(true, null, Mic("UMIK"))));
        Assert.Null(MicrophoneWarnings.FixtureStandard(Setting(false, Mic("UMIK"), Mic("UMIK"))));
        Assert.Null(MicrophoneWarnings.FixtureStandard(Setting(true, null, null)));
    }

    /// <summary>
    /// Exactly the three measurements that compare the two inputs at one moment carry the warning,
    /// and are handed the setting it is read from. Output impedance and CMRR are each a ratio of two
    /// <i>passes</i> on the same input, where a fixed correction cancels; adding the warning there
    /// would cry wolf on every acoustic bench.
    /// </summary>
    [Fact]
    public void OnlyTheMeasurementsThatCompareTheTwoInputs_CarryTheWarning()
    {
        string[] expected = ["CrosstalkRunner.cs", "ImpedanceRunner.cs", "PotTrackingRunner.cs"];
        var sites = new List<string>();
        foreach (string path in Directory.EnumerateFiles(ServicesDirectory(), "*Runner.cs"))
        {
            string text = File.ReadAllText(path);
            if (!Regex.IsMatch(text, @"\bMicrophoneWarnings\.(Mismatched|FixtureStandard)\("))
                continue;
            sites.Add(Path.GetFileName(path));
            // The setting it reads has to reach the runner, or the warning is a constant null.
            Assert.Matches(@"MicrophoneSetting\?\s+microphones\s*=\s*null\)\s*:\s*IMeasurementRun", text);
        }

        Assert.Equal(expected, sites.Order());
    }

    private static string ServicesDirectory()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "Tonebench.App", "Services")))
            dir = dir.Parent;
        return Path.Combine(dir?.FullName ?? throw new InvalidOperationException("No source tree above the test binaries."), "src", "Tonebench.App", "Services");
    }
}
