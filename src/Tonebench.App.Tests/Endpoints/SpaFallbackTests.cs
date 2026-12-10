using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging;
using Tonebench.App.Endpoints;

namespace Tonebench.App.Tests.Endpoints;

/// <summary>
/// An unmapped <c>/api/...</c> address is a 404 naming itself, never the app's page — which is what it
/// was until 2026-12-10, so a caller of a removed endpoint failed parsing HTML as JSON. Run against a
/// real loopback host, routing precedence between two fallbacks being the thing under test.
/// </summary>
public sealed class SpaFallbackTests : IAsyncLifetime
{
    private const string Page = "<!DOCTYPE html><title>Tonebench</title>";
    private readonly string _root = Path.Combine(Path.GetTempPath(), "tonebench-spa-" + Guid.NewGuid().ToString("N"));
    private WebApplication? _app;
    private HttpClient? _client;

    public async Task InitializeAsync()
    {
        Directory.CreateDirectory(_root);
        await File.WriteAllTextAsync(Path.Combine(_root, "index.html"), Page);

        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();
        _app = builder.Build();
        _app.MapGet("/api/known", () => Results.Text("known"));
        _app.MapSpaFallback(new PhysicalFileProvider(_root), _ => { });
        await _app.StartAsync();

        string address = _app.Services.GetRequiredService<IServer>()
            .Features.Get<IServerAddressesFeature>()!.Addresses.Single();
        _client = new HttpClient { BaseAddress = new Uri(address) };
    }

    public async Task DisposeAsync()
    {
        _client?.Dispose();
        if (_app is not null) await _app.DisposeAsync();
        try { Directory.Delete(_root, recursive: true); } catch (IOException) { }
    }

    [Theory]
    [InlineData("/api/no-such-thing")]
    [InlineData("/api/config/panel-order")]
    [InlineData("/api/a/b/c")]
    public async Task AnUnmappedApiAddress_IsA404NamingIt_NotThePage(string path)
    {
        using var response = await _client!.GetAsync(path);
        string body = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("text/plain", response.Content.Headers.ContentType?.MediaType);
        Assert.Contains($"GET {path}", body);
        Assert.DoesNotContain("<!DOCTYPE", body);
    }

    [Fact]
    public async Task AMappedApiAddress_IsStillAnswered()
    {
        Assert.Equal("known", await _client!.GetStringAsync("/api/known"));
    }

    [Fact]
    public async Task AKnownApiAddressAskedWithTheWrongMethod_IsA404NotThePage()
    {
        using var response = await _client!.PostAsync("/api/known", content: null);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Contains("POST /api/known", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/some/client/route")]
    [InlineData("/apidocs")]
    public async Task AnyOtherPath_IsStillThePage(string path)
    {
        using var response = await _client!.GetAsync(path);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(Page, await response.Content.ReadAsStringAsync());
    }

    /// <summary>
    /// No host here can catch the fault this guards: a trimmed publish turns on the Request Delegate
    /// Generator, whose interceptor for <c>MapFallback(pattern, Delegate)</c> maps the handler under
    /// <c>{*path:nonfile}</c> and drops the pattern — so the installed 0.13.0 answered every page with
    /// the API 404, while every test passed. A fallback with a pattern must be a
    /// <see cref="RequestDelegate"/>, which the generator leaves alone; this reads the app's sources
    /// for one that is not.
    /// </summary>
    [Fact]
    public void EveryFallbackWithAPattern_IsARequestDelegate_WhichTheTrimmedBuildDoesNotRewrite()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "Tonebench.App", "Endpoints")))
            dir = dir.Parent;
        Assert.NotNull(dir);
        string appDir = Path.Combine(dir!.FullName, "src", "Tonebench.App");

        var offenders = new List<string>();
        int found = 0;
        foreach (string file in Directory.EnumerateFiles(appDir, "*.cs", SearchOption.AllDirectories))
        {
            if (file.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}")) continue;
            string text = File.ReadAllText(file);
            foreach (System.Text.RegularExpressions.Match m in
                System.Text.RegularExpressions.Regex.Matches(text, @"MapFallback\(\s*""[^""]*""\s*,\s*([^\r\n]*)"))
            {
                found++;
                if (!m.Groups[1].Value.StartsWith("(RequestDelegate)", StringComparison.Ordinal))
                    offenders.Add($"{Path.GetFileName(file)}: {m.Value.Trim()}");
            }
        }

        Assert.True(found > 0, "Found no MapFallback with a pattern at all; the audit is no longer reading the sources.");
        Assert.Empty(offenders);
    }
}
