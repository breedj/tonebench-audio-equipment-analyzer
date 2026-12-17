using System.Buffers;
using System.Numerics;
using System.Threading.Channels;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// The microphone correction in the analysis path: what it reaches, what it leaves alone, and that
/// a stopped capture can have its microphone exchanged without being measured again.
///
/// <para><b>The first case is the one that fails if the correction is put where the weighting
/// is.</b> The weighting is applied to a copy that only the noise integrals read, so the fundamental
/// keeps its unweighted level; a calibration has to move the fundamental itself, or a microphone
/// reading 6 dB hot at 1 kHz would go on reporting 6 dB too much there.</para>
/// </summary>
public class MicrophoneCorrectionPipelineTests
{
    private const int FftSize = 16384;
    private const double SampleRateHz = 48000.0;
    private const double BinHz = SampleRateHz / FftSize;

    // On bin centres, so the tone and its second harmonic are coherent and the readings exact.
    private const double ToneHz = 342 * BinHz;
    private const double H2Hz = 2 * ToneHz;

    private static MicrophoneEntry Mic(string name, params MicCalPoint[] points) => new(name, points);

    /// <summary>
    /// A microphone reading 6 dB hot at the tone and flat at its second harmonic -- flat across each
    /// one's window skirt, because a level is summed over the bins either side of its peak and a
    /// slope under the skirt would move it by a few thousandths of a decibel more than the centre.
    /// </summary>
    private static readonly MicrophoneEntry HotAtTheTone = Mic(
        "Hot at the tone",
        new MicCalPoint(ToneHz - (8 * BinHz), 6.0, null), new MicCalPoint(ToneHz + (8 * BinHz), 6.0, null),
        new MicCalPoint(H2Hz - (8 * BinHz), 0.0, null), new MicCalPoint(H2Hz + (8 * BinHz), 0.0, null));

    private static SpectrumPipeline NewPipeline(
        SpectrumBroadcastHub hub, MicrophoneSetting? microphones, bool retainComplex = false) =>
        new(hub, NullLogger<SpectrumPipeline>.Instance, microphones: microphones)
        {
            Options = new SpectrumPipelineOptions
            {
                FftSize = FftSize,
                TargetFrameRateHz = 100,
                DisplayColumns = 200,
                DisplayLoFreqHz = 10.0,
                MeasurementLoFreqHz = 20.0,
                MeasurementHiFreqHz = 20000.0,
                Window = WindowType.Hann,
                RetainComplexSpectrum = retainComplex,
            },
        };

    private static MicrophoneSetting Assigned(MicrophoneEntry? left)
    {
        var setting = new MicrophoneSetting();
        setting.Set(enabled: true, left, right: null);
        return setting;
    }

    /// <summary>A 0.5 V peak tone with 1 % second harmonic on a quiet floor.</summary>
    private static void EnqueueTone(SpectrumPipeline pipeline)
    {
        float[] buffer = ArrayPool<float>.Shared.Rent(FftSize);
        var rng = new Random(1217);
        for (int i = 0; i < FftSize; i++)
        {
            double t = i / SampleRateHz;
            buffer[i] = (float)(0.5 * Math.Sin(2.0 * Math.PI * ToneHz * t)
                                + 0.005 * Math.Sin(2.0 * Math.PI * H2Hz * t)
                                + 1e-6 * (rng.NextDouble() - 0.5));
        }

        pipeline.Enqueue(new PcmBlock(buffer, FftSize, SampleRateHz, channelCount: 1, sequenceNumber: 0, timestampTicks: 0));
    }

    private static async Task<SpectrumSnapshot> CaptureAsync(SpectrumPipeline pipeline, SpectrumBroadcastHub hub)
    {
        var (_, reader) = hub.Subscribe();
        pipeline.Start(SampleRateHz, channelCount: 1);
        EnqueueTone(pipeline);
        await ReadAsync(reader, StreamMsgType.Spectrum);
        await pipeline.StopAsync();
        return pipeline.LatestSnapshots().Single();
    }

    private static async Task ReadAsync(ChannelReader<byte[]> reader, StreamMsgType wanted)
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        while (StreamFrame.DecodeHeader(await reader.ReadAsync(cts.Token)).MsgType != wanted)
        {
        }
    }

    private static async Task<SpectrumSnapshot> CaptureWith(MicrophoneSetting? microphones, bool retainComplex = false)
    {
        var hub = new SpectrumBroadcastHub();
        return await CaptureAsync(NewPipeline(hub, microphones, retainComplex), hub);
    }

    private static double HarmonicDbc(SpectrumSnapshot snapshot, int order) =>
        snapshot.Meters!.Harmonics.Single(h => h.Order == order).Dbc;

    [Fact]
    public async Task TheFundamentalItself_IsCorrected()
    {
        var plain = await CaptureWith(null);
        var corrected = await CaptureWith(Assigned(HotAtTheTone));

        Assert.Equal(plain.Meters!.FundamentalDbv - 6.0, corrected.Meters!.FundamentalDbv, 2);

        // And the trace drawn and saved, which is a different array from the one the meters read.
        Assert.Equal(plain.Dbv[342] - 6.0, corrected.Dbv[342], 6);
        Assert.Same(HotAtTheTone, corrected.Microphone);
        Assert.Null(plain.Microphone);
    }

    /// <summary>
    /// The harmonic sits where the microphone is flat, so it keeps its level while the fundamental
    /// loses 6 dB: H2 climbs 6 dB relative to it, and THD doubles. That is the correction reaching
    /// every bin on its own frequency rather than shifting the whole trace.
    /// </summary>
    [Fact]
    public async Task EachBin_IsCorrectedAtItsOwnFrequency()
    {
        var plain = await CaptureWith(null);
        var corrected = await CaptureWith(Assigned(HotAtTheTone));

        Assert.Equal(HarmonicDbc(plain, 2) + 6.0, HarmonicDbc(corrected, 2), 2);
        Assert.Equal(plain.Meters!.ThdPercent * 2.0, corrected.Meters!.ThdPercent, 0.01 * plain.Meters.ThdPercent);
    }

    /// <summary>
    /// The peak is a time-domain reading the correction cannot reach, and it is also what the input
    /// ranging is read from -- which protects the ADC from the real signal, so it must stay raw.
    /// </summary>
    [Fact]
    public async Task ThePeak_ThatRangingReads_IsLeftAlone()
    {
        var plain = await CaptureWith(null);
        var corrected = await CaptureWith(Assigned(HotAtTheTone));

        Assert.Equal(plain.Meters!.PeakDbv, corrected.Meters!.PeakDbv);
        Assert.Equal(plain.Meters.AnalyzerPeakDbv, corrected.Meters.AnalyzerPeakDbv);
    }

    /// <summary>
    /// An unused setting costs nothing: switched off, or switched on with nothing assigned, the trace
    /// is the one a pipeline with no setting at all produces -- "about the same" being also what a
    /// correction quietly doing something looks like.
    /// </summary>
    [Fact]
    public async Task NothingInForce_IsTheUncorrectedPathExactly()
    {
        var plain = await CaptureWith(null);

        var switchedOff = new MicrophoneSetting();
        switchedOff.Set(enabled: false, HotAtTheTone, null);
        var onButEmpty = new MicrophoneSetting();
        onButEmpty.Set(enabled: true, null, null);

        foreach (var setting in new[] { switchedOff, onButEmpty })
        {
            var other = await CaptureWith(setting);
            Assert.Null(other.Microphone);
            Assert.Equal(plain.Dbv.Length, other.Dbv.Length);
            for (int i = 0; i < plain.Dbv.Length; i++)
                Assert.Equal(plain.Dbv[i], other.Dbv[i], 9);
        }
    }

    /// <summary>A flat file at 0 dB is a correction of exactly one.</summary>
    [Fact]
    public async Task AFlatZeroFile_ChangesNothing()
    {
        var plain = await CaptureWith(null);
        var flat = await CaptureWith(Assigned(Mic("Flat", new MicCalPoint(20, 0, null), new MicCalPoint(20000, 0, null))));

        for (int i = 0; i < plain.Dbv.Length; i++)
            Assert.Equal(plain.Dbv[i], flat.Dbv[i], 9);
    }

    /// <summary>
    /// The calibrations of the analyzer itself run with the correction off -- the one opt-out, and
    /// the reason it exists.
    /// </summary>
    [Fact]
    public async Task IgnoreMicrophone_LeavesTheTraceUncorrected()
    {
        var plain = await CaptureWith(null);

        var hub = new SpectrumBroadcastHub();
        var pipeline = NewPipeline(hub, Assigned(HotAtTheTone));
        pipeline.Options = pipeline.Options with { IgnoreMicrophone = true };
        var ignored = await CaptureAsync(pipeline, hub);

        Assert.Null(ignored.Microphone);
        Assert.Equal(plain.Meters!.FundamentalDbv, ignored.Meters!.FundamentalDbv, 6);
    }

    /// <summary>
    /// The response runners divide the retained DFT, so the correction has to reach it, phase and
    /// all -- the check that a frequency response measured with a microphone is corrected at all.
    /// </summary>
    [Fact]
    public async Task TheRetainedDft_IsCorrectedInMagnitudeAndPhase()
    {
        var withPhase = Mic("With phase", new MicCalPoint(ToneHz, 6.0, 30.0), new MicCalPoint(H2Hz, 6.0, 30.0));

        var plain = await CaptureWith(null, retainComplex: true);
        var corrected = await CaptureWith(Assigned(withPhase), retainComplex: true);

        Complex before = plain.Complex![342];
        Complex after = corrected.Complex![342];
        Assert.Equal(-6.0, 20.0 * Math.Log10(after.Magnitude / before.Magnitude), 6);

        double rotationDeg = (after.Phase - before.Phase) * 180.0 / Math.PI;
        rotationDeg = ((rotationDeg + 540.0) % 360.0) - 180.0;
        Assert.Equal(-30.0, rotationDeg, 6);
    }

    /// <summary>
    /// A microphone assigned, then unassigned, on a stopped capture: the trace moves and comes back
    /// to the last digit, and the snapshot names the microphone each time. Exact because the retained
    /// slot carries the entry that was applied, so the re-analysis divides out precisely that.
    /// </summary>
    [Fact]
    public async Task AStoppedCapture_TakesAMicrophoneOnAndOffWithoutBeingMeasuredAgain()
    {
        var hub = new SpectrumBroadcastHub();
        var microphones = new MicrophoneSetting();
        var pipeline = NewPipeline(hub, microphones);
        var plain = await CaptureAsync(pipeline, hub);

        microphones.Set(enabled: true, HotAtTheTone, null);
        pipeline.ReanalyseRetained();
        var corrected = pipeline.LatestSnapshots().Single();
        Assert.Same(HotAtTheTone, corrected.Microphone);
        Assert.Equal(plain.Meters!.FundamentalDbv - 6.0, corrected.Meters!.FundamentalDbv, 2);

        var other = Mic("Hot everywhere", new MicCalPoint(20, 3.0, null), new MicCalPoint(20000, 3.0, null));
        microphones.Set(enabled: true, other, null);
        pipeline.ReanalyseRetained();
        var exchanged = pipeline.LatestSnapshots().Single();
        Assert.Same(other, exchanged.Microphone);
        Assert.Equal(plain.Meters.FundamentalDbv - 3.0, exchanged.Meters!.FundamentalDbv, 2);

        microphones.Set(enabled: false, other, null);
        pipeline.ReanalyseRetained();
        var restored = pipeline.LatestSnapshots().Single();
        Assert.Null(restored.Microphone);
        for (int i = 0; i < plain.Dbv.Length; i++)
            Assert.Equal(plain.Dbv[i], restored.Dbv[i], 9);
    }

    /// <summary>
    /// The version moves only when a correction in force changes, so editing a note does not make the
    /// pipeline rebuild its tables or the endpoint re-analyse a stopped capture.
    /// </summary>
    [Fact]
    public void TheVersion_MovesOnlyWithTheCorrection()
    {
        var setting = new MicrophoneSetting();
        setting.Set(true, HotAtTheTone, null);
        int version = setting.Version;

        setting.Set(true, HotAtTheTone with { Notes = "edited", SensitivityMvPerPa = 12.0 }, null);
        Assert.Equal(version, setting.Version);

        setting.Set(true, HotAtTheTone with { Name = "Renamed" }, null);
        Assert.Equal(version, setting.Version);

        setting.Set(false, HotAtTheTone, null);
        Assert.NotEqual(version, setting.Version);
    }
}
