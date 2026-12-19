using System.Buffers;
using System.Numerics;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;
using Tonebench.Dsp.Fft;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// A chirp on two clocks: the captured period is not the record length, so a record has a seam where
/// it starts, and <see cref="ChirpRecordAligner"/> starts each record at the chirp's wrap to put that
/// seam in the fade. Found on a MOTU M4 playing into a QA403, 2026-12-19, as a 3-21 dB dip at a
/// different frequency every run.
/// </summary>
public class ChirpRecordAlignmentTests
{
    private const double SampleRateHz = 48_000.0;
    private const int FftSize = 16_384;
    private const double StartHz = 20.0;
    private const double EndHz = 20_000.0;

    // The capture's view of one played period: 11 frames longer than the record, -670 ppm -- eight
    // times the bench's drift, so the seam is unmissable at this short record.
    private const int CapturedPeriod = FftSize + 11;

    [Fact]
    public void AHeldRecord_IsTheFirstSamplesAfterTheDiscard_NotTheNewest()
    {
        var buffer = new SampleRingBuffer(4);
        buffer.Reset(discardSamples: 2, holdWhenFull: true);
        buffer.Append([1, 2, 3, 4, 5, 6, 7, 8, 9]);

        var record = new double[4];
        buffer.SnapshotLatest(record);
        Assert.Equal([3.0, 4.0, 5.0, 6.0], record);
        Assert.Equal(4, buffer.SamplesWritten);

        // And the next ordinary reset lets go of the hold.
        buffer.Reset();
        buffer.Append([1, 2, 3, 4, 5, 6]);
        buffer.SnapshotLatest(record);
        Assert.Equal([3.0, 4.0, 5.0, 6.0], record);
    }

    [Fact]
    public async Task ARecordArmedFromTheLastOne_StartsAtTheChirpsWrap_AndHasNoDip()
    {
        await using var h = await Harness.StartAsync();
        var aligner = ChirpRecordAligner.For(twoClocks: true, chirpStimulus: true, FftSize, SampleRateHz, h.Fft)!;

        // The first record has nothing to be placed from, so it starts wherever it starts; it is what
        // places the second.
        long first = await h.CaptureAsync(() => aligner.Arm(h.Pipeline));
        aligner.Observe(first, h.Reference, h.Left, h.Right);

        long second = await h.CaptureAsync(() => aligner.Arm(h.Pipeline));
        Assert.Equal(second, h.Pipeline.RetainedRecordStartFrame);
        Assert.True(aligner.Observe(second, h.Reference, h.Left, h.Right), "the placed record was judged as not at a wrap");

        // Against the stream itself, which the test knows: the record starts within half the fade
        // of a played period's first frame.
        long fromWrap = ChirpRecordAligner.Mod(second, CapturedPeriod);
        fromWrap = Math.Min(fromWrap, CapturedPeriod - fromWrap);
        Assert.InRange(fromWrap, 0, aligner.ToleranceFrames);

        Assert.InRange(h.WorstDipDb(), -0.5, 0.5);
    }

    [Fact]
    public async Task ARecordStartedMidSweep_HasTheDip_WhichIsWhatTheAlignmentIsFor()
    {
        await using var h = await Harness.StartAsync();

        // 80 % of the way through a period, where this chirp is at 5 kHz.
        long start = await h.CaptureAsync(() => h.Pipeline.FlushForRecordAt(CapturedPeriod * 8L / 10, CapturedPeriod));
        Assert.Equal(start, h.Pipeline.RetainedRecordStartFrame);

        var aligner = ChirpRecordAligner.For(twoClocks: true, chirpStimulus: true, FftSize, SampleRateHz, h.Fft)!;
        Assert.False(aligner.Observe(start, h.Reference, h.Left, h.Right));
        Assert.True(h.WorstDipDb() < -2.0, $"no dip on a record with its seam mid-sweep: {h.WorstDipDb():0.00} dB");
    }

    [Fact]
    public void OnOneClock_OrForNoise_ThereIsNoAligner()
    {
        var fft = new FftFlatBackend();
        Assert.Null(ChirpRecordAligner.For(twoClocks: false, chirpStimulus: true, FftSize, SampleRateHz, fft));
        Assert.Null(ChirpRecordAligner.For(twoClocks: true, chirpStimulus: false, FftSize, SampleRateHz, fft));
    }

    /// <summary>A pipeline fed a periodic chirp whose period is <see cref="CapturedPeriod"/> frames.</summary>
    private sealed class Harness : IAsyncDisposable
    {
        private readonly CancellationTokenSource _stop = new();
        private Task _feeder = Task.CompletedTask;

        public IFftBackend Fft { get; } = new FftFlatBackend();
        public SpectrumPipeline Pipeline { get; } = new(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions
            {
                FftSize = FftSize,
                TargetFrameRateHz = 50,
                Window = WindowType.Rectangular,
                Averaging = AveragingMode.Off,
                AverageCount = 1,
                ProcessLeft = true,
                ProcessRight = true,
                SingleShot = true,
                RetainComplexSpectrum = true,
            },
        };

        public Complex[] Reference { get; private set; } = [];
        public Complex[] Left { get; private set; } = [];
        public Complex[] Right { get; private set; } = [];

        public static async Task<Harness> StartAsync()
        {
            var h = new Harness();
            var chirp = new double[FftSize];
            ExponentialChirp.Fill(chirp, StartHz, EndHz, SampleRateHz, 1.0);
            h.Reference = new Complex[(FftSize / 2) + 1];
            h.Fft.Forward(chirp, h.Reference);

            h.Pipeline.Start(SampleRateHz, channelCount: 2);
            h._feeder = Task.Run(() => h.Feed(h._stop.Token));
            await Task.Yield();
            return h;
        }

        // The played chirp as the capture clock sees it: one period stretched over CapturedPeriod
        // frames. Paced at about four times real time so a record is never far ahead of a tick.
        private void Feed(CancellationToken ct)
        {
            const int blockFrames = 1024;
            double periodSeconds = FftSize / SampleRateHz;
            long frame = 0;

            while (!ct.IsCancellationRequested)
            {
                float[] buffer = ArrayPool<float>.Shared.Rent(blockFrames * 2);
                for (int i = 0; i < blockFrames; i++)
                {
                    long inPeriod = (frame + i) % CapturedPeriod;
                    double tau = inPeriod * periodSeconds / CapturedPeriod;
                    float v = (float)(Math.Sin(ExponentialChirp.PhaseAt(tau, StartHz, EndHz, periodSeconds))
                        * ExponentialChirp.Fade(tau, periodSeconds, ExponentialChirp.DefaultFadeSeconds));
                    buffer[2 * i] = v;
                    buffer[(2 * i) + 1] = v;
                }

                Pipeline.Enqueue(new PcmBlock(buffer, blockFrames * 2, SampleRateHz, channelCount: 2, sequenceNumber: frame, timestampTicks: 0));
                frame += blockFrames;
                Thread.Sleep((int)(blockFrames / SampleRateHz * 1000.0 / 4.0));
            }
        }

        /// <summary>Arms a record, waits for it, keeps its spectra and returns where it started.</summary>
        public async Task<long> CaptureAsync(Func<long> arm)
        {
            long start = arm();
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
            while (!Pipeline.SingleShotComplete)
                await Task.Delay(5, timeout.Token);

            foreach (var snapshot in Pipeline.LatestSnapshots())
            {
                if (snapshot.Channel == StreamChannel.Left)
                    Left = snapshot.Complex!;
                else
                    Right = snapshot.Complex!;
            }

            return start;
        }

        /// <summary>
        /// The deepest dip of |record / chirp| below its own median over 200 Hz - 15 kHz, smoothed
        /// over 9 bins as a display column would be.
        /// </summary>
        public double WorstDipDb()
        {
            double binHz = SampleRateHz / FftSize;
            int lo = (int)(200 / binHz), hi = (int)(15_000 / binHz);
            var db = new double[hi - lo];
            for (int k = lo; k < hi; k++)
                db[k - lo] = 20.0 * Math.Log10(Left[k].Magnitude / Reference[k].Magnitude);

            var smooth = new double[db.Length - 8];
            for (int i = 0; i < smooth.Length; i++)
                smooth[i] = db.Skip(i).Take(9).Average();

            double median = smooth.Order().ElementAt(smooth.Length / 2);
            return smooth.Min() - median;
        }

        public async ValueTask DisposeAsync()
        {
            _stop.Cancel();
            await _feeder;
            await Pipeline.StopAsync();
        }
    }
}
