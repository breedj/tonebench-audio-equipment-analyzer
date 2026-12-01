using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Json;
using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Endpoints;

/// <summary>
/// The answer a fetch is built from, now that it is a function a test can call, and the shape the
/// long-poll sends it in.
///
/// <para>Until 2026-12-01 all of this was the body of a route lambda, so nothing exercised it except
/// a running app. It became a function when a second route needed the same answer twice in one
/// response — the window, and the whole record the zoom strip is drawn from — and these are the
/// properties that pairing rests on.</para>
/// </summary>
public class ScopePollTests
{
    private const double Fs = 48_000.0;
    private const int Frames = 9_600;

    /// <summary>The app's own HTTP JSON options, so this tests the writer the endpoint really uses.</summary>
    private static JsonSerializerOptions SerializerOptions
    {
        get
        {
            var options = new JsonOptions();
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
            return options.SerializerOptions;
        }
    }

    /// <summary>A 1 kHz tone on the left and a 3 kHz one on the right, triggered a quarter of the way in.</summary>
    private static ScopeRecord Record()
    {
        var left = new double[Frames];
        var right = new double[Frames];
        for (int i = 0; i < Frames; i++)
        {
            left[i] = 0.5 * Math.Sin(2.0 * Math.PI * 1_000.0 * i / Fs);
            right[i] = 0.2 * Math.Sin(2.0 * Math.PI * 3_000.0 * i / Fs);
        }

        return new ScopeRecord(
            [left, right], Fs, FirstIndex: 0, TriggerPosition: Frames / 4, Epoch: 0, Spliced: false, Forced: false);
    }

    private static OscilloscopeEndpoints.RecordQuery Window(double fromS, double toS, int columns = 400) =>
        OscilloscopeEndpoints.RecordQuery.Overview(columns) with { FromS = fromS, ToS = toS };

    /// <summary>
    /// The window and the overview behind it, built from one record in one answer, agree about the
    /// record and differ only in the stretch they cover. This is the pair <c>/poll</c> sends when
    /// the chart is zoomed — it used to be two requests, each reading "the record on hand" for
    /// itself, so on a running scope the strip and the plot could be of different captures.
    /// </summary>
    [Fact]
    public void AWindowAndItsOverview_AreOfOneRecord_AndDifferOnlyInTheStretch()
    {
        var record = ScopeSignalPath.Apply(Record());

        var window = OscilloscopeEndpoints.BuildRecordResponse(record, lastRequest: null, Window(0.0, 0.002));
        var overview = OscilloscopeEndpoints.BuildRecordResponse(
            record, lastRequest: null, OscilloscopeEndpoints.RecordQuery.Overview(400));

        // The record's own facts are the same on both.
        Assert.Equal(overview.FrameCount, window.FrameCount);
        Assert.Equal(overview.FromS, window.FromS, 12);
        Assert.Equal(overview.ToS, window.ToS, 12);
        Assert.Equal(overview.TriggerOffsetS, window.TriggerOffsetS, 12);

        // The overview covers all of it, as columns; 2 ms at 48 kS/s is 96 samples, which is few
        // enough to come back as the waveform itself.
        var whole = overview.Channels[0];
        Assert.False(whole.Raw);
        Assert.Equal(overview.FromS, whole.X0, 9);
        Assert.Equal(400, whole.Max!.Length);

        var cut = window.Channels[0];
        Assert.True(cut.Raw, "a window of 96 samples was summarised into columns");
        Assert.Equal(0.0, cut.X0, 4);
        Assert.InRange(cut.Samples!.Length, 95, 97);
    }

    /// <summary>
    /// The overview carries nothing the zoom strip does not draw: no gate, no math, no residual —
    /// the residual alone is a least-squares sine fit per channel.
    /// </summary>
    [Fact]
    public void TheOverviewQuery_AsksForTheWaveformAndNothingElse()
    {
        var query = OscilloscopeEndpoints.RecordQuery.Overview(1600);

        Assert.Null(query.FromS);
        Assert.Null(query.ToS);
        Assert.Null(query.GateFromS);
        Assert.False(query.Residual);
        Assert.Null(query.Math1);
        Assert.Null(query.Math2);
        Assert.False(query.Xy);
        Assert.False(query.Eye);
        Assert.Equal(0, query.Margin);
        Assert.Equal(1600, query.Columns);

        var overview = OscilloscopeEndpoints.BuildRecordResponse(ScopeSignalPath.Apply(Record()), lastRequest: null, query);
        Assert.All(overview.Channels, slice => Assert.Null(slice.Gated));
        Assert.All(overview.Channels, slice => Assert.Null(slice.Residual));
        Assert.Empty(overview.Maths!);
        Assert.Null(overview.Xy);
        Assert.Null(overview.Eye);
    }

    /// <summary>The captured-channel filter still applies, now that the request reaches the builder as an argument.</summary>
    [Fact]
    public void OnlyTheChannelsTheRunCaptured_AreAnsweredFor()
    {
        var leftOnly = new OscilloscopeRequest(
            Fs, 0.2, 0.25, ScopeRunMode.Normal, TriggerKind.Edge, TriggerSource.ChannelA, TriggerSlope.Rising, 0.0,
            ProcessLeft: true, ProcessRight: false);

        var response = OscilloscopeEndpoints.BuildRecordResponse(
            ScopeSignalPath.Apply(Record()), leftOnly, OscilloscopeEndpoints.RecordQuery.Overview(400));

        var slice = Assert.Single(response.Channels);
        Assert.Equal(0, slice.Channel);
    }

    /// <summary>
    /// The poll's answer goes through the app's source-generated JSON context like every other
    /// response, and a type that context does not name builds perfectly and fails when a request
    /// arrives. Both shapes: with a record and its overview, and the "nothing new" answer that
    /// carries neither — where every optional reading on the status is absent as well.
    /// </summary>
    [Fact]
    public void ThePollResponse_SerializesInBothItsShapes()
    {
        var status = new OscilloscopeStatus(
            FrequencyResponsePhase.WaitingForTrigger, Error: null, Fs, Frames, Frames / 4,
            RecordsTaken: 0, HasRecord: false, Spliced: false, Forced: false,
            TriggerOffsetS: null, RecordFromS: null, RecordToS: null);

        string idle = JsonSerializer.Serialize(
            new ScopePollResponse(Stamp: 41, RecordStamp: null, Changed: false, status, Record: null, Overview: null),
            Tonebench.App.Json.AppJsonContext.Default.ScopePollResponse);

        using (var parsed = JsonDocument.Parse(idle))
        {
            Assert.Equal(41, parsed.RootElement.GetProperty("stamp").GetInt64());
            Assert.False(parsed.RootElement.GetProperty("changed").GetBoolean());
            Assert.Equal(JsonValueKind.Null, parsed.RootElement.GetProperty("record").ValueKind);
            Assert.Equal(JsonValueKind.Null, parsed.RootElement.GetProperty("recordStamp").ValueKind);
            Assert.Equal(JsonValueKind.Null, parsed.RootElement.GetProperty("status").GetProperty("msSinceTrigger").ValueKind);
        }

        var display = ScopeSignalPath.Apply(Record());
        var record = OscilloscopeEndpoints.BuildRecordResponse(display, lastRequest: null, Window(0.0, 0.05));
        var overview = OscilloscopeEndpoints.BuildRecordResponse(display, lastRequest: null, OscilloscopeEndpoints.RecordQuery.Overview(400));

        string full = JsonSerializer.Serialize(
            new ScopePollResponse(42, 40, true, status with { HasRecord = true, RecordsTaken = 7, MsSinceTrigger = 12.5 }, record, overview),
            SerializerOptions);

        using var whole = JsonDocument.Parse(full);
        Assert.Equal(40, whole.RootElement.GetProperty("recordStamp").GetInt64());
        Assert.Equal(12.5, whole.RootElement.GetProperty("status").GetProperty("msSinceTrigger").GetDouble(), 6);
        Assert.Equal(2, whole.RootElement.GetProperty("record").GetProperty("channels").GetArrayLength());
        Assert.Equal(2, whole.RootElement.GetProperty("overview").GetProperty("channels").GetArrayLength());
    }

    /// <summary>
    /// Every slice of a record carries what the display path took off its channel, and it is the
    /// record's figure whatever window was asked for — a client reads it off whichever slice it
    /// holds to place the trigger level against the trace.
    /// </summary>
    [Fact]
    public void EverySliceOfARecord_CarriesTheMeanRemovedFromItsChannel()
    {
        var raw = Record();
        for (int i = 0; i < Frames; i++)
        {
            raw.Channels[0][i] -= 0.00457;
            raw.Channels[1][i] -= 0.00656;
        }

        var record = ScopeSignalPath.Apply(raw);

        var window = OscilloscopeEndpoints.BuildRecordResponse(record, lastRequest: null, Window(0.0, 0.002));
        var overview = OscilloscopeEndpoints.BuildRecordResponse(
            record, lastRequest: null, OscilloscopeEndpoints.RecordQuery.Overview(400));

        foreach (var response in new[] { window, overview })
        {
            Assert.Equal(-0.00457, response.Channels.Single(c => c.Channel == 0).RemovedMeanV, 9);
            Assert.Equal(-0.00656, response.Channels.Single(c => c.Channel == 1).RemovedMeanV, 9);
        }

        // Under the name the client reads.
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(window, SerializerOptions));
        Assert.Equal(
            -0.00457,
            json.RootElement.GetProperty("channels")[0].GetProperty("removedMeanV").GetDouble(),
            9);
    }

    /// <summary>
    /// A record that has not been through the display path says zero, and so does one whose mean
    /// is not a number: a NaN here would truncate the whole response part way through writing.
    /// </summary>
    [Fact]
    public void ARemovedMeanThatIsAbsentOrNotANumber_IsZeroOnTheWire()
    {
        var raw = Record();
        Assert.Equal(0.0, OscilloscopeEndpoints.RemovedMeanOf(raw, 0));

        var broken = raw with { RemovedMeanV = [double.NaN, double.PositiveInfinity] };
        Assert.Equal(0.0, OscilloscopeEndpoints.RemovedMeanOf(broken, 0));
        Assert.Equal(0.0, OscilloscopeEndpoints.RemovedMeanOf(broken, 1));
        // A channel the record does not hold.
        Assert.Equal(0.0, OscilloscopeEndpoints.RemovedMeanOf(ScopeSignalPath.Apply(raw), 5));

        var response = OscilloscopeEndpoints.BuildRecordResponse(
            broken, lastRequest: null, OscilloscopeEndpoints.RecordQuery.Overview(200));
        var text = JsonSerializer.Serialize(response, SerializerOptions);
        using var json = JsonDocument.Parse(text);
        Assert.Equal(0.0, json.RootElement.GetProperty("channels")[0].GetProperty("removedMeanV").GetDouble());
    }
}
