using System.Text.RegularExpressions;
using Tonebench.App.Services;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// Creating a measurement refuses a kind this build has no screen for. The create endpoint stored
/// any string it was handed, so a measurement made through the API as <c>FftSpectrum</c> -- one
/// letter's case away from <c>FFTSpectrum</c> -- had its results saved and listed and drawn by
/// nothing, every screen asking for its own kind exactly (found 2026-12-05). The list is pinned to
/// the client's, which is the other half of "a kind this build knows".
/// </summary>
public class MeasurementKindTests
{
    [Fact]
    public void TheServersKinds_AreExactlyTheClients()
    {
        string kindsTs = File.ReadAllText(Path.Combine(WebSrc(), "measurements", "kinds.ts"));
        var clientKinds = Regex.Matches(kindsTs, @"export const \w+_KIND = '(\w+)'")
            .Select(m => m.Groups[1].Value)
            .Order(StringComparer.Ordinal)
            .ToArray();

        Assert.NotEmpty(clientKinds);
        Assert.Equal(clientKinds, MeasurementSaveService.KnownKinds.Order(StringComparer.Ordinal).ToArray());
    }

    [Fact]
    public void EveryKnownKind_MayBeCreated()
    {
        foreach (string kind in MeasurementSaveService.KnownKinds)
            Assert.Null(MeasurementSaveService.UnknownKindMessage(kind));
    }

    [Theory]
    [InlineData("FftSpectrum")]
    [InlineData("fftspectrum")]
    [InlineData("FFTSpectrum ")]
    [InlineData("NoSuchKind")]
    [InlineData("")]
    [InlineData(null)]
    public void AnythingElse_IsRefusedWithTheListOfKinds(string? kind)
    {
        string? message = MeasurementSaveService.UnknownKindMessage(kind);

        Assert.NotNull(message);
        Assert.Contains("is not a measurement kind", message);
        Assert.Contains(MeasurementSaveService.FftSpectrumKind, message);
    }

    private static string WebSrc()
    {
        // Walk up from the test binary to the repository root, as UdevRulesTests does.
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "web", "src", "measurements")))
            dir = dir.Parent;

        Assert.NotNull(dir);
        return Path.Combine(dir!.FullName, "web", "src");
    }
}
