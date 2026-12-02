using System.Buffers;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// The analysis filter where it meets the pipeline: that it is applied once, at the door, so every
/// reading agrees about one trace — and that an unfiltered session is exactly what it was.
///
/// <para>The level is read back through <see cref="SpectrumMeters"/> rather than off the ring
/// buffer, deliberately: what has to be true is that the <i>measurement</i> changed, not that some
/// samples did. A filter applied anywhere but <c>Enqueue</c> would leave the spectrum and the
/// time-domain levels disagreeing, which is the one thing a single seam is for.</para>
/// </summary>
public class AnalysisFilterTests
{
    private const double SampleRateHz = 48_000.0;
    private const int FftSize = 4096;

    /// <summary>Bin 85 at 48 kHz / 4096 — coherent, so the skirt sum reads the tone's exact level.</summary>
    private const double ToneHz = 85 * SampleRateHz / FftSize;

    private static ChannelFilterSpec Both(params FilterBlockSpec[] blocks) =>
        new(new FilterChainSpec(blocks), new FilterChainSpec(blocks));

    /// <summary>
    /// The level the analyzer reads at the tone's own bin, per channel, after the given chain.
    ///
    /// <para>The spectrum rather than <see cref="SpectrumMeters"/>, and that is not a detail: a
    /// notch on the fundamental means there is no fundamental, so the meters are <c>null</c> and a
    /// helper that waited for them would wait for ever -- the test's own subject arriving as a
    /// hang. The bin is exact because the tone is coherent.</para>
    /// </summary>
    private static async Task<(double Left, double Right)> ToneDbvAsync(
        ChannelFilterSpec? filter,
        double toneHz = ToneHz)
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions
            {
                FftSize = FftSize,
                TargetFrameRateHz = 40,
                DisplayColumns = 200,
                ProcessLeft = true,
                ProcessRight = true,
                InputFilter = filter,
            },
        };

        var (_, reader) = hub.Subscribe();
        pipeline.Start(SampleRateHz, channelCount: 2);
        try
        {
            const int blockFrames = 512;
            long totalFrames = 0;

            // Four records' worth, so the cascade's own start-up is long behind the window that is
            // finally read: this measures the settled response, which is what a reading is.
            while (totalFrames < FftSize * 4)
            {
                float[] buffer = ArrayPool<float>.Shared.Rent(blockFrames * 2);
                for (int i = 0; i < blockFrames; i++)
                {
                    double t = (totalFrames + i) / SampleRateHz;
                    float v = (float)Math.Cos(2.0 * Math.PI * toneHz * t);
                    buffer[2 * i] = v;
                    buffer[(2 * i) + 1] = v;
                }

                pipeline.Enqueue(new PcmBlock(buffer, blockFrames * 2, SampleRateHz, channelCount: 2, sequenceNumber: totalFrames, timestampTicks: 0));
                totalFrames += blockFrames;
            }

            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            SpectrumSnapshot[] snapshots;
            do
            {
                await reader.ReadAsync(cts.Token);
                snapshots = pipeline.LatestSnapshots();
            }
            while (snapshots.Length < 2 || snapshots.Any(s => s.Dbv.Length == 0));

            int bin = (int)Math.Round(toneHz / snapshots[0].BinSizeHz);
            return (snapshots[0].Dbv[bin], snapshots[1].Dbv[bin]);
        }
        finally
        {
            await pipeline.StopAsync();
        }
    }

    [Fact]
    public async Task AToneReadsTheLevelTheChainPredictsForIt()
    {
        // The whole claim, against the closed form rather than against a figure from a previous
        // run: a steady sinusoid through a cascade comes out at |H| times its level, and |H| is
        // what the editor's curve draws at that frequency.
        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 500.0, Order: 4)]);
        var (unfilteredLeft, _) = await ToneDbvAsync(null);
        var (filteredLeft, filteredRight) = await ToneDbvAsync(new ChannelFilterSpec(chain, chain));

        double predictedDb = Biquad.ResponseAt(chain.Sections(SampleRateHz), ToneHz, SampleRateHz).MagnitudeDb;

        Assert.Equal(unfilteredLeft + predictedDb, filteredLeft, 2);
        Assert.Equal(unfilteredLeft + predictedDb, filteredRight, 2);

        // And it really is a filter rather than a scale factor: the tone is an octave above a
        // fourth-order corner, so this is tens of dB.
        Assert.True(predictedDb < -20.0, $"expected a real attenuation at {ToneHz:0} Hz, got {predictedDb:0.0} dB");
    }

    [Fact]
    public async Task ANotchOnTheToneTakesTheToneAway()
    {
        // The case that makes "this changes what the readings ARE" concrete: with the fundamental
        // notched out, the level the analyzer reports is whatever is left, which is nothing like
        // the signal the DUT is producing.
        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.Notch, ToneHz, Q: 2.0)]);
        var (unfiltered, _) = await ToneDbvAsync(null);
        var (notched, _) = await ToneDbvAsync(new ChannelFilterSpec(chain, chain));

        Assert.True(
            notched < unfiltered - 60.0,
            $"a notch on the tone should bury it; got {notched:0.0} against {unfiltered:0.0} dBV");
    }

    [Fact]
    public async Task EachChannelCarriesItsOwnChain()
    {
        // Two different chains, so a pipeline that applied one of them to both -- or applied the
        // left chain's cascade state to the right channel, which is the subtler way to get this
        // wrong -- fails.
        var low = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 500.0, Order: 4)]);
        var (left, right) = await ToneDbvAsync(new ChannelFilterSpec(low, null));
        var (unfiltered, _) = await ToneDbvAsync(null);

        double predictedDb = Biquad.ResponseAt(low.Sections(SampleRateHz), ToneHz, SampleRateHz).MagnitudeDb;
        Assert.Equal(unfiltered + predictedDb, left, 2);
        Assert.Equal(unfiltered, right, 2);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("empty")]
    [InlineData("bypassed")]
    public async Task AChainThatFiltersNothingLeavesTheReadingExactlyWhereItWas(string? kind)
    {
        // An unfiltered session has to be byte-identical to one built before any of this existed:
        // the same append, no scratch buffer, no cascade. Asserted to nine places rather than two,
        // because "about the same" is what a filter quietly doing nothing also looks like.
        ChannelFilterSpec? filter = kind switch
        {
            null => null,
            "empty" => new ChannelFilterSpec(FilterChainSpec.None, FilterChainSpec.None),
            _ => Both(new FilterBlockSpec(FilterKind.LowPass, 500.0, Bypassed: true)),
        };

        var (plain, _) = await ToneDbvAsync(null);
        var (through, _) = await ToneDbvAsync(filter);
        Assert.Equal(plain, through, 9);
    }

    [Fact]
    public async Task AFlushResetsTheCascadesAndBooksTheirSettling()
    {
        // Two halves of one rule. A cascade that kept its state would put the OLD stimulus's
        // ringing at the front of the new record; one reset without the extra discard would put its
        // own start-up transient there instead. Both are the fault the capture delay exists for,
        // arriving from inside the filter.
        //
        // Measured as the discard the pipeline books for itself: a Flush(0) -- an acquisition
        // restart, where no stimulus changed -- still has to leave the filter's settling booked.
        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.Notch, 50.0, Q: 20.0)]);
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions
            {
                FftSize = FftSize,
                InputFilter = new ChannelFilterSpec(chain, chain),
            },
        };

        pipeline.Start(SampleRateHz, channelCount: 2);
        try
        {
            // One block, so the cascades exist and the rate is known.
            float[] buffer = ArrayPool<float>.Shared.Rent(512 * 2);
            pipeline.Enqueue(new PcmBlock(buffer, 512 * 2, SampleRateHz, channelCount: 2, sequenceNumber: 0, timestampTicks: 0));

            pipeline.Flush();
            int booked = pipeline.PendingDiscardFrames;

            long settling = Biquad.SettlingFrames(chain.Sections(SampleRateHz));
            Assert.True(settling > 1000, $"a Q-20 notch at 50 Hz should ring for a while; got {settling} frames");
            Assert.Equal((int)Math.Min(settling, (long)SampleRateHz), booked);
        }
        finally
        {
            await pipeline.StopAsync();
        }
    }

    /// <summary>One silent block of <paramref name="frames"/> frames into <paramref name="pipeline"/>.</summary>
    private static void EnqueueSilence(SpectrumPipeline pipeline, int frames = 512)
    {
        float[] buffer = ArrayPool<float>.Shared.Rent(frames * 2);
        Array.Clear(buffer, 0, frames * 2);
        pipeline.Enqueue(new PcmBlock(buffer, frames * 2, SampleRateHz, channelCount: 2, sequenceNumber: 0, timestampTicks: 0));
    }

    [Fact]
    public async Task AChainChangedWhileRunning_FlushesAndBooksTheNewChainsSettling()
    {
        // Until 2026-12-02 the processors were rebuilt cold and the stream carried on, so the record
        // in flight was part old filter and part new, with the new one's start-up transient at the
        // join -- and an average kept the old filter for AverageCount records. Now the change is a
        // flush like any other discontinuity, booking the NEW chain's settling: measured here as the
        // discard left after the first block through it.
        var gentle = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 5000.0, Order: 2)]);
        var notch = new FilterChainSpec([new FilterBlockSpec(FilterKind.Notch, 50.0, Q: 20.0)]);

        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = FftSize, InputFilter = new ChannelFilterSpec(gentle, gentle) },
        };

        pipeline.Start(SampleRateHz, channelCount: 2);
        try
        {
            for (int i = 0; i < 4; i++)
                EnqueueSilence(pipeline);
            Assert.Equal(0, pipeline.PendingDiscardFrames);

            pipeline.Options = pipeline.Options with { InputFilter = new ChannelFilterSpec(notch, notch) };
            EnqueueSilence(pipeline);

            long settling = Math.Min(Biquad.SettlingFrames(notch.Sections(SampleRateHz)), (long)SampleRateHz);
            Assert.True(settling > 512, $"the notch should outlast one block; got {settling} frames");
            Assert.Equal((int)settling - 512, pipeline.PendingDiscardFrames);
        }
        finally
        {
            await pipeline.StopAsync();
        }
    }

    [Fact]
    public async Task TheSameChainSentAgain_DoesNotFlush()
    {
        // The FFT screen re-sends the chain on every spectrum-config write, and a chain that differs
        // only in where its node sits is the same filter -- neither may restart the average.
        var notch = new FilterChainSpec([new FilterBlockSpec(FilterKind.Notch, 50.0, Q: 20.0)]);
        var moved = notch with { Layout = [new FilterNodeLayout(300.0, 80.0)], Name = "Hum" };

        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = FftSize, InputFilter = new ChannelFilterSpec(notch, notch) },
        };

        pipeline.Start(SampleRateHz, channelCount: 2);
        try
        {
            // Past the first build's own discard, which is the notch's settling -- under a second.
            for (int i = 0; i < 16 && (i == 0 || pipeline.PendingDiscardFrames > 0); i++)
                EnqueueSilence(pipeline, 4096);
            Assert.Equal(0, pipeline.PendingDiscardFrames);

            pipeline.Options = pipeline.Options with { InputFilter = new ChannelFilterSpec(moved, moved) };
            EnqueueSilence(pipeline);

            Assert.Equal(0, pipeline.PendingDiscardFrames);
        }
        finally
        {
            await pipeline.StopAsync();
        }
    }

    [Fact]
    public async Task AnUnfilteredPipelineBooksNothingExtraOnAFlush()
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = FftSize },
        };

        pipeline.Start(SampleRateHz, channelCount: 2);
        try
        {
            float[] buffer = ArrayPool<float>.Shared.Rent(512 * 2);
            pipeline.Enqueue(new PcmBlock(buffer, 512 * 2, SampleRateHz, channelCount: 2, sequenceNumber: 0, timestampTicks: 0));

            pipeline.Flush();
            Assert.Equal(0, pipeline.PendingDiscardFrames);

            pipeline.Flush(discardFrames: 1234);
            Assert.Equal(1234, pipeline.PendingDiscardFrames);
        }
        finally
        {
            await pipeline.StopAsync();
        }
    }
}
