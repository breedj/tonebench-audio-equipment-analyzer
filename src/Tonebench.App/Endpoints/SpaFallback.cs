using Microsoft.Extensions.FileProviders;

namespace Tonebench.App.Endpoints;

/// <summary>
/// The page fallback, and the one address space it must not answer for.
///
/// <para>The client is a single-page app, so any path that is not a file is answered with
/// <c>index.html</c> and the client's own router decides what it means. Until 2026-12-10 that was
/// true of <c>/api/...</c> too: an address no endpoint maps — a typo, a route a newer client asks an
/// older server for, an endpoint since removed — came back <b>200 with the app's HTML</b>, and the
/// caller then failed parsing it as JSON, with an error naming a stray <c>&lt;</c> rather than the
/// address. So an unmapped <c>/api/...</c> is a 404 carrying the method and the path, as plain text,
/// which the client's <c>request()</c> appends to the error it throws.</para>
///
/// <para>Both are fallbacks, so neither outranks a real endpoint; between the two, routing picks the
/// more specific <c>/api/{**path}</c>. One consequence is worth knowing: a fallback matches every
/// method, so a <b>known</b> API address asked with the wrong method is also answered here — a 404
/// naming that method, where a host with no fallback would say 405. Before this it was the page.</para>
/// </summary>
public static class SpaFallback
{
    public static void MapSpaFallback(this IEndpointRouteBuilder endpoints, IFileProvider wwwroot,
        Action<Microsoft.AspNetCore.StaticFiles.StaticFileResponseContext> onPrepareResponse)
    {
        endpoints.MapFallback("/api/{**path}", (HttpContext context) =>
            Results.Text($"No API endpoint answers {context.Request.Method} {context.Request.Path}.",
                "text/plain; charset=utf-8", statusCode: StatusCodes.Status404NotFound));

        endpoints.MapFallbackToFile("index.html",
            new StaticFileOptions { FileProvider = wwwroot, OnPrepareResponse = onPrepareResponse });
    }
}
