using System.Buffers;
using System.Threading.Channels;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// A stopped capture is analysed again when the options that decide what its figures <i>mean</i>
/// change, so a weighting, a measurement bandwidth or the mains notch takes visible effect without
/// running the measurement again.
///
/// <para>Reported from the bench on 2026-11-25: ticking <b>Exclude mains hum</b> while stopped
/// changed nothing on screen — not the tiles, and not even the qualifier that says which of them
/// applied — because the figures had been computed when the record was analysed and nothing ever
/// recomputed them. The weighting had behaved that way since it was written.</para>
/// </summary>
public class ReanalyseRetainedTests
{
    private const int FftSize = 16384;
    private const double SampleRateHz = 48000.0;
    private const double MainsHz = 50.0;

    private static SpectrumPipeline NewPipeline(SpectrumBroadcastHub hub) =>
        new(hub, NullLogger<SpectrumPipeline>.Instance)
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
            },
        };

    /// <summary>A 1 kHz tone on a white floor, with mains lines on top of it.</summary>
    private static void EnqueueToneWithHum(SpectrumPipeline pipeline, bool hum = true)
    {
        float[] buffer = ArrayPool<float>.Shared.Rent(FftSize);
        var rng = new Random(1125);
        for (int i = 0; i < FftSize; i++)
        {
            double t = i / SampleRateHz;
            double v = 0.2 * Math.Sin(2.0 * Math.PI * 1000.0 * t)
                       + 1e-4 * (rng.NextDouble() - 0.5);

            if (hum)
            {
                // Loud enough, and in enough lines, that removing them has to move a band figure.
                for (int harmonic = 1; harmonic <= 40; harmonic++)
                    v += 2e-3 * Math.Sin(2.0 * Math.PI * MainsHz * harmonic * t + harmonic);
            }

            buffer[i] = (float)v;
        }

        pipeline.Enqueue(new PcmBlock(buffer, FftSize, SampleRateHz, channelCount: 1, sequenceNumber: 0, timestampTicks: 0));
    }

    private static async Task<SpectrumPipeline> CapturedAndStoppedAsync(
        SpectrumBroadcastHub hub, ChannelReader<byte[]> reader, bool hum = true)
    {
        var pipeline = NewPipeline(hub);
        pipeline.Start(SampleRateHz, channelCount: 1);
        EnqueueToneWithHum(pipeline, hum);
        await ReadAsync(reader, StreamMsgType.Spectrum);
        await pipeline.StopAsync();
        Drain(reader);
        return pipeline;
    }

    private static async Task<byte[]> ReadAsync(ChannelReader<byte[]> reader, StreamMsgType wanted)
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        while (true)
        {
            byte[] frame = await reader.ReadAsync(cts.Token);
            if (StreamFrame.DecodeHeader(frame).MsgType == wanted)
                return frame;
        }
    }

    private static void Drain(ChannelReader<byte[]> reader)
    {
        while (reader.TryRead(out _))
        {
        }
    }

    private static double[] RetainedDbv(SpectrumPipeline pipeline) =>
        pipeline.LatestSnapshots().Single().Dbv;

    /// <summary>
    /// The report, stated: tick the notch on a stopped capture and the figures move, with no second
    /// record taken. Both halves matter -- the tag says the exclusion applied, the density says it
    /// did something.
    /// </summary>
    [Fact]
    public async Task TheMainsNotch_TakesEffectOnAStoppedCapture()
    {
        var hub = new SpectrumBroadcastHub();
        var (_, reader) = hub.Subscribe();
        var pipeline = await CapturedAndStoppedAsync(hub, reader);

        var before = StreamFrame.DecodeNoiseFigures(await FiguresAfterReanalyse(pipeline, reader, excludeMains: false));
        var after = StreamFrame.DecodeNoiseFigures(await FiguresAfterReanalyse(pipeline, reader, excludeMains: true));

        Assert.False(before.MainsExcluded);
        Assert.True(after.MainsExcluded);
        Assert.Equal(MainsHz, after.MainsFrequencyHz, 3);

        // Forty lines of hum taken out of the band: the floor it leaves has to read quieter.
        Assert.True(
            after.NoiseDensityDbvPerRootHz < before.NoiseDensityDbvPerRootHz - 1.0,
            $"density {before.NoiseDensityDbvPerRootHz:F2} -> {after.NoiseDensityDbvPerRootHz:F2} dBV/rootHz");
    }

    private static async Task<byte[]> FiguresAfterReanalyse(
        SpectrumPipeline pipeline, ChannelReader<byte[]> reader, bool excludeMains)
    {
        pipeline.Options = pipeline.Options with
        {
            MainsExclusion = new MainsExclusionSpec(excludeMains, MainsHz),
        };
        pipeline.ReanalyseRetained();
        return await ReadAsync(reader, StreamMsgType.NoiseFigures);
    }

    /// <summary>
    /// The notch changes what the figures mean and nothing about the picture -- the hum stays drawn,
    /// which is what lets anyone see what they have chosen to leave out.
    /// </summary>
    [Fact]
    public async Task TheMainsNotch_LeavesTheTraceExactlyWhereItWas()
    {
        var hub = new SpectrumBroadcastHub();
        var (_, reader) = hub.Subscribe();
        var pipeline = await CapturedAndStoppedAsync(hub, reader);

        double[] before = RetainedDbv(pipeline);

        pipeline.Options = pipeline.Options with { MainsExclusion = new MainsExclusionSpec(true, MainsHz) };
        pipeline.ReanalyseRetained();

        double[] after = RetainedDbv(pipeline);
        Assert.Equal(before.Length, after.Length);
        for (int i = 0; i < before.Length; i++)
            Assert.Equal(before[i], after[i], 12);
    }

    /// <summary>
    /// The one that pins the arithmetic: the retained trace carries the weighting it was captured
    /// with, so re-analysing divides that back out. Weight it, unweight it, and every bin has to
    /// come back where it started -- a scale error in either direction shows here and nowhere else,
    /// because a constant factor on a noise floor looks exactly like a noise floor.
    /// </summary>
    [Fact]
    public async Task AWeightingAppliedAndTakenOffAgain_LeavesTheTraceWhereItStarted()
    {
        var hub = new SpectrumBroadcastHub();
        var (_, reader) = hub.Subscribe();
        var pipeline = await CapturedAndStoppedAsync(hub, reader);

        double[] unweighted = RetainedDbv(pipeline);

        pipeline.Options = pipeline.Options with { Weighting = new WeightingSpec(WeightingStandard.A, false, false) };
        pipeline.ReanalyseRetained();
        double[] weighted = RetainedDbv(pipeline);

        pipeline.Options = pipeline.Options with { Weighting = WeightingSpec.None };
        pipeline.ReanalyseRetained();
        double[] restored = RetainedDbv(pipeline);

        // It really did something on the way out: A-weighting is about -30 dB at 50 Hz.
        int bin50 = (int)Math.Round(MainsHz / (SampleRateHz / FftSize));
        Assert.True(
            weighted[bin50] < unweighted[bin50] - 20.0,
            $"bin {bin50}: {unweighted[bin50]:F2} -> {weighted[bin50]:F2} dBV");

        // From bin 1: A-weighting's power gain is *exactly* zero at DC (the formula has f^4 on top),
        // so bin 0 cannot come back and is deliberately left at zero. It is below the first drawn
        // bin and below every measurement band, so nothing reads it.
        for (int i = 1; i < unweighted.Length; i++)
            Assert.Equal(unweighted[i], restored[i], 9);
    }

    /// <summary>
    /// A running pipeline analyses under the new options on its next tick, so this must keep its
    /// hands off the slots the worker is writing.
    /// </summary>
    [Fact]
    public void WhileRunning_ItDoesNothing()
    {
        var hub = new SpectrumBroadcastHub();
        var (_, reader) = hub.Subscribe();
        var pipeline = NewPipeline(hub);

        pipeline.Start(SampleRateHz, channelCount: 1);
        pipeline.ReanalyseRetained();

        Assert.False(reader.TryRead(out _));
    }

    /// <summary>Nothing captured yet is nothing to re-analyse, and nothing to broadcast about.</summary>
    [Fact]
    public async Task WithNothingCaptured_ItBroadcastsNothing()
    {
        var hub = new SpectrumBroadcastHub();
        var (_, reader) = hub.Subscribe();
        var pipeline = NewPipeline(hub);

        pipeline.Start(SampleRateHz, channelCount: 1);
        await pipeline.StopAsync();
        Drain(reader);

        pipeline.ReanalyseRetained();

        Assert.False(reader.TryRead(out _));
    }

    /// <summary>
    /// The trace, the figures and the meters all come back, in the tick's own order -- noise before
    /// spectrum, because the client stamps each spectrum frame with the most recent noise frame's
    /// ENBW and that is what converts it to dBV/rootHz.
    /// </summary>
    [Fact]
    public async Task ItBroadcastsTheWholeSnapshot_NoiseBeforeSpectrum()
    {
        var hub = new SpectrumBroadcastHub();
        var (_, reader) = hub.Subscribe();
        var pipeline = await CapturedAndStoppedAsync(hub, reader);

        pipeline.Options = pipeline.Options with { MainsExclusion = new MainsExclusionSpec(true, MainsHz) };
        pipeline.ReanalyseRetained();

        var sent = new List<StreamMsgType>();
        while (reader.TryRead(out byte[]? frame))
            sent.Add(StreamFrame.DecodeHeader(frame).MsgType);

        Assert.Contains(StreamMsgType.NoiseFigures, sent);
        Assert.Contains(StreamMsgType.Spectrum, sent);
        Assert.Contains(StreamMsgType.Meters, sent);
        Assert.True(
            sent.IndexOf(StreamMsgType.NoiseFigures) < sent.IndexOf(StreamMsgType.Spectrum),
            $"order was {string.Join(", ", sent)}");
    }
}
