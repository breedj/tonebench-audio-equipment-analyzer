using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// <see cref="SpectrumPipeline.Flush"/> against a tick that is already running.
///
/// The tick worker snapshots the ring buffer, then spends real time on a windowed FFT, harmonic
/// analysis and encoding before it commits. A Flush landing inside that gap used to be invisible to
/// it: the tick would go on to set the single-shot hold and overwrite the retained snapshot with a
/// record describing the *previous* stimulus. On a THD-vs-frequency sweep that meant every point
/// after the first reported the first point's spectrum, and the caller saw a completed capture
/// immediately instead of waiting for real post-change audio.
///
/// Found on hardware, not here — the end-to-end sweep tests all passed throughout, because they
/// asserted on the requested frequency list rather than on what the analyzer actually located.
/// </summary>
public class SpectrumPipelineFlushRaceTests
{
    /// <summary>Big enough that a tick's FFT takes long enough for a flush to land mid-flight.</summary>
    private const int FftSize = 131072;

    private const double SampleRateHz = 48_000.0;

    [Fact]
    public async Task Flush_LandingWhileATickIsInFlight_NeverLeavesThePipelineHeldOnPreFlushAudio()
    {
        var device = new SimulatedDevice(randomSeed: 1);
        await device.ConnectAsync(CancellationToken.None);
        await device.ConfigureGeneratorAsync(
            new GeneratorConfig(new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -20.0)]), ChannelGeneratorConfig.Off),
            CancellationToken.None);

        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions
            {
                FftSize = FftSize,
                TargetFrameRateHz = 60,
                DisplayColumns = 200,
                Averaging = AveragingMode.Off,
                SingleShot = true,
                ProcessLeft = true,
                ProcessRight = false,
            },
        };

        pipeline.Start(SampleRateHz, channelCount: 1);

        var config = new AcquisitionConfig(SampleRateHz, ChannelCount: 1, BlockFrameCount: 4096);
        using var streamCts = new CancellationTokenSource();
        var drainTask = Task.Run(async () =>
        {
            await foreach (var block in device.StreamAsync(config, streamCts.Token).WithCancellation(streamCts.Token))
                pipeline.Enqueue(block);
        });

        try
        {
            // Keep flushing. Every tick therefore starts in one generation and commits in another,
            // which is exactly the situation a sweep creates once per point — so no capture may ever
            // be reported complete. Without the generation guard a tick commits anyway and this
            // observes `held`.
            var deadline = DateTime.UtcNow.AddSeconds(4);
            var flusher = Task.Run(async () =>
            {
                while (DateTime.UtcNow < deadline)
                {
                    pipeline.Flush(discardFrames: 0);
                    await Task.Delay(15);
                }
            });

            while (DateTime.UtcNow < deadline)
            {
                Assert.False(
                    pipeline.SingleShotComplete,
                    "a capture was reported complete even though a Flush invalidated every record that could have produced it");
                await Task.Delay(1);
            }

            await flusher;

            // And once the flushing stops, a capture must still be able to complete — the guard
            // must reject stale records, not wedge the pipeline permanently.
            var completeBy = DateTime.UtcNow.AddSeconds(30);
            while (!pipeline.SingleShotComplete)
            {
                Assert.True(DateTime.UtcNow < completeBy, "the pipeline never completed a capture after flushing stopped");
                await Task.Delay(20);
            }

            Assert.NotEmpty(pipeline.LatestSnapshots());
        }
        finally
        {
            streamCts.Cancel();
            await device.StopAsync();
            try
            {
                await drainTask;
            }
            catch (OperationCanceledException)
            {
                // Expected.
            }

            await pipeline.StopAsync();
        }
    }

    /// <summary>
    /// <see cref="SpectrumPipeline.Flush"/> against a resize on another thread: whichever lands
    /// first, the discard the flush booked is still owed afterwards.
    ///
    /// <para>The resize carries a pending discard across to the buffers it swaps in, which covers a
    /// flush that came before it. A flush that came <i>during</i> it was lost: the flush picked the
    /// outgoing set up, the resize read the discard off that set — not yet booked — and swapped,
    /// and the flush then booked its discard on buffers nothing would append to again. The record
    /// that follows then refills with pre-change audio, which is the fault the discard exists for:
    /// a fundamental several dB low on the first record after the change. One thread changing the
    /// size and then flushing — which is what a sweep does — never meets it; two requests at once
    /// do, and an adaptive sweep beside a client pushing its own spectrum settings is two.</para>
    ///
    /// <para>A stress test, because the window is a handful of instructions wide. It is still a
    /// fair one: both orders are legal, both must end with the discard owed, and against the old
    /// code it lost the discard within the first 2 500 of its 20 000 rounds on each of three runs
    /// (rounds 980, 2312 and 1102).</para>
    /// </summary>
    [Fact]
    public void AFlushRacingAResize_NeverLosesTheDiscardItBooked()
    {
        const int Discard = 4321;
        const int Rounds = 20_000;

        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 256 },
        };

        // Buffers exist from here on, without a worker: nothing below needs a tick.
        pipeline.Enqueue(SilentBlock());

        // One long-lived second thread rather than a task per round: the two have to start
        // together, round after round, and a barrier at each end is what makes them.
        using var go = new Barrier(2);
        using var done = new Barrier(2);
        int nextSize = 0;
        bool finished = false;
        int lost = 0;

        var resizer = new Thread(() =>
        {
            while (true)
            {
                go.SignalAndWait();
                if (Volatile.Read(ref finished))
                    return;

                pipeline.Options = pipeline.Options with { FftSize = Volatile.Read(ref nextSize) };
                done.SignalAndWait();
            }
        })
        {
            IsBackground = true,
        };
        resizer.Start();

        for (int round = 0; round < Rounds && lost == 0; round++)
        {
            // Start each round owing nothing, at one size; the two threads then move to the other.
            Volatile.Write(ref nextSize, (round & 1) == 0 ? 512 : 256);
            pipeline.Flush(discardFrames: 0);

            go.SignalAndWait();
            pipeline.Flush(Discard);
            done.SignalAndWait();

            if (pipeline.PendingDiscardFrames != Discard)
                lost = round + 1;
        }

        Volatile.Write(ref finished, true);
        go.SignalAndWait();
        resizer.Join();

        Assert.True(lost == 0, $"round {lost}: a flush that raced a resize left {pipeline.PendingDiscardFrames} frames owed instead of {Discard}");
    }

    private static PcmBlock SilentBlock()
    {
        float[] buffer = System.Buffers.ArrayPool<float>.Shared.Rent(64);
        Array.Clear(buffer, 0, 64);
        return new PcmBlock(buffer, 64, SampleRateHz, channelCount: 1, sequenceNumber: 0, timestampTicks: 0);
    }
}
