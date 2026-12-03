using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Json;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// A flagged sweep point has to say so everywhere it is read -- the live frame, the status a reload
/// fetches, the saved metric rows, and the CSV. A flag the runner sets and one reader drops is a
/// point that looks clean in exactly the place somebody quotes it from.
/// </summary>
public class SweepSuspectFlowTests
{
    private static ThdSweepPoint ThdPoint(int suspect) => new(
        FreqHz: 1000.0, Channel: 1, MeasuredFreqHz: 1414.2, FundamentalDbv: -20.0, GainDb: 0.0,
        PowerWatt: 0.00125, ThdPercent: 0.05, ThdNPercent: 0.06, SnrDb: 90.0,
        HarmonicPercent: [0.03, 0.01], D6PlusPercent: 0.002, NoisePercent: 0.001,
        GeneratorDbv: -20.0, PreviewFft: null, PreviewScope: null, Suspect: suspect);

    private static ImdSweepPoint ImdPoint(int suspect) => new(
        Channel: 0, GeneratorSineEquivalentDbv: -20.0, ToneLowDbv: -21.94, ToneHighDbv: -33.98,
        SineEquivalentDbv: -19.98, CombinedRmsDbv: -22.26, GainDb: 0.02, PowerWatt: 0.00125,
        ImdPercent: 0.02, OrderPercent: [0.015, 0.013], NoisePercent: 0.001,
        ToneLowHz: 58.59, ToneHighHz: 7001.95, PreviewFft: null, PreviewScope: null, Suspect: suspect);

    [Fact]
    public void TheSweepPointFrame_CarriesTheFlag()
    {
        int bits = SweepSuspect.StreamBreak | SweepSuspect.ToneMismatch;
        Assert.Equal(bits, StreamFrame.DecodeSweepPoint(StreamFrame.EncodeSweepPoint(ThdPoint(bits), 3)).Suspect);
        Assert.Equal(0, StreamFrame.DecodeSweepPoint(StreamFrame.EncodeSweepPoint(ThdPoint(0), 3)).Suspect);
    }

    [Fact]
    public void TheImdSweepPointFrame_CarriesTheFlag()
    {
        Assert.Equal(
            SweepSuspect.ShortCapture,
            StreamFrame.DecodeImdSweepPoint(StreamFrame.EncodeImdSweepPoint(ImdPoint(SweepSuspect.ShortCapture), 2)).Suspect);
    }

    /// <summary>A frame without the trailing field -- an older server -- decodes as a clean point, not as a read past the end.</summary>
    [Fact]
    public void AFrameWithoutTheFlag_DecodesAsClean()
    {
        byte[] full = StreamFrame.EncodeSweepPoint(ThdPoint(SweepSuspect.StreamBreak), 1);
        Assert.Equal(0, StreamFrame.DecodeSweepPoint(full.AsSpan(0, full.Length - 4)).Suspect);

        byte[] imd = StreamFrame.EncodeImdSweepPoint(ImdPoint(SweepSuspect.StreamBreak), 1);
        Assert.Equal(0, StreamFrame.DecodeImdSweepPoint(imd.AsSpan(0, imd.Length - 4)).Suspect);
    }

    /// <summary>
    /// Written as a metric row only when something was wrong: an absent row is a clean point, which
    /// is also every point a sweep saved before the check existed.
    /// </summary>
    [Fact]
    public void TheSavedMetrics_CarryTheFlagOnlyWhenThereIsOne()
    {
        var flagged = MeasurementSaveService.BuildSweepMetrics([ThdPoint(SweepSuspect.ToneMismatch)]);
        Assert.Equal(SweepSuspect.ToneMismatch, Assert.Single(flagged, m => m.Name == MeasurementSaveService.SuspectMetric).Value);

        var clean = MeasurementSaveService.BuildSweepMetrics([ThdPoint(0)]);
        Assert.DoesNotContain(clean, m => m.Name == MeasurementSaveService.SuspectMetric);
    }

    [Fact]
    public void TheCsv_HasASuspectColumn_OnlyWhenAPointIsFlagged()
    {
        var detail = new MeasurementDetail(
            ResultId: 1, MeasurementTypeId: 1, ProjectName: "p", MeasurementTypeName: "t", Kind: "ThdVsFrequency",
            Name: "r", Notes: null, TimestampUtc: DateTimeOffset.UnixEpoch,
            ParamsJson: "{}", CaptureId: 1, SampleRateHz: 48000, FftSize: 4096, Channels: 1,
            InRangeDbv: 0, OutRangeDbv: 0, GenJson: null,
            AvailableChannels: [0], MetricsByChannel: new Dictionary<int, IReadOnlyDictionary<string, double>>());

        StoredSweepPoint Point(int seq, double hz, double? suspect)
        {
            var metrics = new Dictionary<string, double> { ["gain_db"] = 0.0, ["thd_percent"] = 0.01 };
            if (suspect is { } s)
                metrics["suspect"] = s;
            return new StoredSweepPoint(seq, hz, new Dictionary<int, IReadOnlyDictionary<string, double>> { [0] = metrics });
        }

        string flagged = CsvExporter.ExportSweep(detail, [Point(0, 100.0, null), Point(1, 1000.0, SweepSuspect.StreamBreak)]);
        var lines = flagged.Split('\n', StringSplitOptions.RemoveEmptyEntries).Where(l => !l.StartsWith('#')).ToArray();
        Assert.EndsWith(",ch0_suspect", lines[0]);
        Assert.EndsWith(",", lines[1]);    // clean: empty, the row being absent
        Assert.EndsWith(",1", lines[2]);   // an integer, not 1.000000

        string clean = CsvExporter.ExportSweep(detail, [Point(0, 100.0, null)]);
        Assert.DoesNotContain("suspect", clean.Split('\n').First(l => !l.StartsWith('#')));
    }

    /// <summary>The count of points with no reading reaches a reload through the status JSON, NaN-free.</summary>
    [Fact]
    public void TheStatus_CarriesTheFlagAndTheCountOfPointsWithoutAReading()
    {
        var options = new JsonOptions();
        options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());

        var status = new ThdSweepStatus(
            Running: false, ThdSweepPhase.Finished, Index: 2, Total: 2, CurrentFreqHz: 0, GeneratorAmpDbv: -20.0,
            Error: null, Points: [ThdPoint(SweepSuspect.ToneMismatch)], PointsWithoutReading: 3);

        using var parsed = JsonDocument.Parse(JsonSerializer.Serialize(status, options.SerializerOptions));
        Assert.Equal(3, parsed.RootElement.GetProperty("pointsWithoutReading").GetInt32());
        Assert.Equal(SweepSuspect.ToneMismatch, parsed.RootElement.GetProperty("points")[0].GetProperty("suspect").GetInt32());
    }
}
