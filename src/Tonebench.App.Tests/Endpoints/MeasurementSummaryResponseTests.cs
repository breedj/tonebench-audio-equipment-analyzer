using System.Text.Json;
using Microsoft.AspNetCore.Http.Json;
using Tonebench.App.Endpoints;
using Tonebench.Data;

namespace Tonebench.App.Tests.Endpoints;

/// <summary>
/// The history list is <c>MeasurementSummary</c> mapped field by field onto the endpoint's own
/// <see cref="MeasurementSummaryResponse"/>, and a field threaded through the repository and left
/// out of that mapping is not an error but a default. That happened to <c>Source</c> once and to
/// <c>Suspect</c> on 2026-12-04: the save wrote the row, the repository OR-ed it, and the list
/// answered without it, so the suspect chip it was built for could never light -- found only by
/// saving a flagged capture in the running app. These compare the two records by name, so the next
/// field added to one is a failing test rather than a quiet zero.
/// </summary>
public class MeasurementSummaryResponseTests
{
    [Fact]
    public void EveryFieldOfTheSummary_IsOnTheResponse()
    {
        var responseNames = typeof(MeasurementSummaryResponse).GetProperties().Select(p => p.Name).ToHashSet();
        var missing = typeof(MeasurementSummary).GetProperties()
            .Select(p => p.Name)
            .Where(name => !responseNames.Contains(name))
            .ToArray();

        Assert.Empty(missing);
    }

    [Fact]
    public void TheMapping_CarriesEveryFieldsValue()
    {
        var summary = new MeasurementSummary(
            ResultId: 7,
            ProjectName: "bench check",
            MeasurementTypeName: "FFT analysis",
            Name: "over range",
            Notes: "a note",
            TimestampUtc: new DateTimeOffset(2026, 12, 4, 23, 9, 34, TimeSpan.Zero),
            SampleRateHz: 48000,
            FftSize: 65536,
            Channels: 1,
            ChannelHeadlines: new Dictionary<int, ChannelHeadline> { [0] = new(0.937, 0.94, 97.7) },
            Source: "simulation",
            AnnotationCount: 3,
            Suspect: 32);

        var response = MeasurementsEndpoints.ToSummaryResponse(summary);

        // Every property, by name: a value left at its default here is the fault this exists for.
        foreach (var property in typeof(MeasurementSummary).GetProperties())
        {
            object? expected = property.GetValue(summary);
            object? actual = typeof(MeasurementSummaryResponse).GetProperty(property.Name)!.GetValue(response);
            Assert.True(Equals(expected, actual), $"{property.Name}: expected {expected}, got {actual}");
        }
    }

    [Fact]
    public void TheSuspectBits_ReachTheWire()
    {
        var summary = new MeasurementSummary(
            7, "p", "t", "n", null, DateTimeOffset.UnixEpoch, 48000, 65536, 1,
            new Dictionary<int, ChannelHeadline>(), Suspect: 32);

        string json = JsonSerializer.Serialize(
            MeasurementsEndpoints.ToSummaryResponse(summary), new JsonOptions().SerializerOptions);

        using var parsed = JsonDocument.Parse(json);
        Assert.Equal(32, parsed.RootElement.GetProperty("suspect").GetInt32());
    }
}
