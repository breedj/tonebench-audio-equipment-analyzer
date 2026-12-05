using System.Text.RegularExpressions;

namespace Tonebench.App.Tests.Endpoints;

/// <summary>
/// Every route that starts a runner carries <see cref="Tonebench.App.Endpoints.MeasurementRunGuard"/>.
///
/// <para>An audit because the fault is an absence: the impulse screen's loopback-reference capture
/// runs through <c>ImpulseResponseRunner.StartAsync</c> like a measurement, and until 2026-12-05 its
/// route had no guard, so it could be started under a sweep running on another runner, or with the
/// ranges pinned by hand. Nothing fails when a route forgets it; the route simply works.</para>
/// </summary>
public partial class MeasurementRunGuardRouteTests
{
    private static string EndpointsPath()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "Tonebench.sln")))
            dir = dir.Parent;

        Assert.NotNull(dir);
        return Path.Combine(dir!.FullName, "src", "Tonebench.App", "Endpoints");
    }

    [GeneratedRegex(@"\.Map(Post|Put|Delete|Get)\(""([^""]*)""")]
    private static partial Regex Route();

    [GeneratedRegex(@"\bStartAsync\(|\bCaptureReferenceAsync\(")]
    private static partial Regex StartsARunner();

    [Fact]
    public void EveryRouteThatStartsARunner_CarriesTheRunGuard()
    {
        var checkedRoutes = new List<string>();
        var offenders = new List<string>();

        foreach (string path in Directory.EnumerateFiles(EndpointsPath(), "*.cs"))
        {
            string source = File.ReadAllText(path);
            var routes = Route().Matches(source);
            for (int i = 0; i < routes.Count; i++)
            {
                int start = routes[i].Index + routes[i].Length;
                int end = i + 1 < routes.Count ? routes[i + 1].Index : source.Length;
                string body = source[start..end];
                if (!StartsARunner().IsMatch(body))
                    continue;

                string name = $"{Path.GetFileNameWithoutExtension(path)} {routes[i].Groups[2].Value}";
                checkedRoutes.Add(name);
                if (!body.Contains("AddEndpointFilter<MeasurementRunGuard>()", StringComparison.Ordinal))
                    offenders.Add(name);
            }
        }

        // Guards the guard: an audit that matched nothing would pass whatever the routes said.
        Assert.Contains("ImpulseResponseEndpoints /reference/capture", checkedRoutes);
        Assert.Contains("ImpulseResponseEndpoints /start", checkedRoutes);
        Assert.True(
            offenders.Count == 0,
            $"These routes start a runner without the run guard: {string.Join(", ", offenders)}.");
    }
}
