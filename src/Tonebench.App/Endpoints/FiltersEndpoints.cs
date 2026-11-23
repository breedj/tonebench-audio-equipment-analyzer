using Tonebench.App.Services;
using Tonebench.Dsp;

namespace Tonebench.App.Endpoints;

/// <summary>
/// What the filter editor cannot work out for itself.
///
/// <para>Every other block kind is arithmetic, so the editor designs its own curve and the
/// agreement fixture pins the two implementations together. A loaded impulse response is the one
/// kind whose coefficients are a <i>file</i>: the browser cannot read one off the bench, and a
/// curve the editor could not draw would leave the one kind with no visible response at all.</para>
///
/// <para><b>So this answers the taps themselves rather than a sampled response</b>, which is the
/// decision worth recording. A response sampled at a few hundred points would be a tenth of the
/// bytes and would make the editor's curve an <i>interpolation</i> of the filter rather than the
/// filter — and then the chain's own curve, which is the product of its blocks, would be a product
/// of one interpolated factor. Handing over the kernel keeps the rule the fixture states: the
/// client's curve is the server's. 2048 doubles is about 40 kB, fetched when the file is chosen and
/// not while anything is being dragged.</para>
/// </summary>
public static class FiltersEndpoints
{
    public static void MapFiltersEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/filters");

        group.MapPost("/impulse", (
            ImpulseKernelRequest request, DeviceSessionService session) =>
        {
            if (string.IsNullOrWhiteSpace(request.Path))
                return Results.BadRequest("An impulse response block needs a file.");

            if (!EnumParsing.TryParse(
                    request.Channel, ConvolutionChannel.Left, out ConvolutionChannel channel, out string error))
            {
                return Results.BadRequest(error);
            }

            int maxTaps = request.MaxTaps ?? ConvolutionSettings.DefaultMaxTaps;
            if (maxTaps < ConvolutionSettings.MinTapsLimit || maxTaps > ConvolutionSettings.MaxTapsLimit)
            {
                return Results.BadRequest(
                    $"The tap limit must be between {ConvolutionSettings.MinTapsLimit} and "
                    + $"{ConvolutionSettings.MaxTapsLimit}.");
            }

            // The rate the editor is previewing at, falling back to the bench's own: the kernel is
            // resampled, so a curve drawn at one rate is not the curve at another -- which is the
            // whole reason the preview names the rate it is drawn for.
            double rateHz = request.SampleRateHz is { } asked && asked > 0.0
                ? asked
                : session.GeneratorSampleRateHz > 0.0 ? session.GeneratorSampleRateHz : 48000.0;

            var settings = new ConvolutionSettings(
                request.Path, channel, maxTaps, request.Normalise ?? true);

            try
            {
                var kernel = ImpulseKernelLoader.Load(settings, rateHz, session.ProjectFilePath);

                return Results.Ok(new ImpulseKernelResponse(
                    // The stored form, so the editor holds the same path the measurement will.
                    ArbitraryPath.ForStorage(request.Path, session.ProjectFilePath),
                    kernel.Taps,
                    rateHz,
                    kernel.SourceRateHz,
                    kernel.SourceFrames,
                    kernel.Truncated,
                    kernel.FadedTaps,
                    kernel.NormalisationDb,
                    kernel.PeakTapIndex));
            }
            catch (Exception ex) when (ex is WaveFileException or IOException or UnauthorizedAccessException)
            {
                return Results.BadRequest(ex.Message);
            }
        });
    }
}

/// <summary>
/// Which file, read how. <paramref name="SampleRateHz"/> is the rate the editor is previewing at;
/// absent, the bench's own is used.
/// </summary>
public sealed record ImpulseKernelRequest(
    string? Path = null,
    string? Channel = null,
    int? MaxTaps = null,
    bool? Normalise = null,
    double? SampleRateHz = null);

/// <summary>
/// The kernel and what reading the file came to — every figure the card shows, so the card needs no
/// second request to describe what it loaded.
/// </summary>
public sealed record ImpulseKernelResponse(
    string Path,
    double[] Taps,
    double SampleRateHz,
    double SourceRateHz,
    int SourceFrames,
    bool Truncated,
    int FadedTaps,
    double NormalisationDb,
    int PeakTapIndex);
