using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// The retained snapshot is what a save stores and what every runner reads its capture from, and it
/// holds one record per channel. Each channel of a tick is analysed in turn, so publishing a channel
/// the moment it was analysed put the left channel of a tick on show for a whole channel's analysis
/// before the right one -- and a reader in that gap got this tick's left beside the previous tick's
/// right. The FFT save is such a reader: the session clears its acquiring flag before it awaits the
/// pipeline's stop, so a save can pass its "stopped" check while the last tick is still being
/// retained. These pin that a read returns one tick's pair, never one of each.
/// </summary>
public class RetainedPairTests
{
    private const double SampleRateHz = 48000;

    [Fact]
    public async Task LatestSnapshots_WhileTicksAreBeingRetained_NeverPairsTwoTicks()
    {
        // 192 kHz, so the live display's hop floor (a quarter record) still allows about twelve ticks
        // a second at this record length; at 48 kHz it allows three.
        const double rateHz = 192000;
        var device = new SimulatedDevice(randomSeed: 1);
        await device.ConnectAsync(CancellationToken.None);
        var tone = new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -10.0)]);
        await device.ConfigureGeneratorAsync(new GeneratorConfig(tone, tone), CancellationToken.None);

        var hub = new SpectrumBroadcastHub(capacityPerClient: 64);
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            // A long record, so one channel's analysis takes milliseconds and the gap between the two
            // channels' retention is wide enough for a reader to land in it many times over; a fast
            // tick and an overlapping hop, so there are many ticks to land between.
            Options = new SpectrumPipelineOptions
            {
                FftSize = 65536, TargetFrameRateHz = 40, DisplayColumns = 200,
                ProcessLeft = true, ProcessRight = true,
            },
        };

        // A client attached, so ProcessChannel goes on to encode frames after it has retained the
        // record -- which is the production path, and the one that widens the gap.
        var (_, reader) = hub.Subscribe();
        using var drainFramesCts = new CancellationTokenSource();
        var frameDrain = Task.Run(async () =>
        {
            try
            {
                await foreach (var _ in reader.ReadAllAsync(drainFramesCts.Token)) { }
            }
            catch (OperationCanceledException) { }
        });

        pipeline.Start(rateHz, channelCount: 2);
        var config = new AcquisitionConfig(SampleRateHz: rateHz, ChannelCount: 2, BlockFrameCount: 2048);
        using var streamCts = new CancellationTokenSource();
        var drain = Task.Run(async () =>
        {
            try
            {
                await foreach (var block in device.StreamAsync(config, streamCts.Token).WithCancellation(streamCts.Token))
                    pipeline.Enqueue(block);
            }
            catch (OperationCanceledException) { }
        });

        int reads = 0, pairs = 0, torn = 0;
        var seqsSeen = new HashSet<uint>();
        string? firstTorn = null;
        try
        {
            var until = DateTime.UtcNow + TimeSpan.FromSeconds(6);
            while (DateTime.UtcNow < until)
            {
                var snapshots = pipeline.LatestSnapshots();
                reads++;
                var left = snapshots.FirstOrDefault(s => s.Channel == StreamChannel.Left);
                var right = snapshots.FirstOrDefault(s => s.Channel == StreamChannel.Right);
                if (left is null || right is null)
                    continue;

                pairs++;
                seqsSeen.Add(left.Seq);
                if (left.Seq != right.Seq)
                {
                    torn++;
                    firstTorn ??= $"left seq {left.Seq} beside right seq {right.Seq}";
                }
            }
        }
        finally
        {
            streamCts.Cancel();
            await drain;
            await pipeline.StopAsync();
            drainFramesCts.Cancel();
            await frameDrain;
        }

        // Guards that the race was actually given its chance: many reads, of many ticks.
        Assert.True(pairs > 1000, $"only {pairs} paired reads in {reads} -- the test is not exercising the race.");
        Assert.True(seqsSeen.Count > 20, $"only {seqsSeen.Count} ticks were seen -- the test is not exercising the race.");
        Assert.True(torn == 0, $"{torn} of {pairs} reads paired two different ticks, the first {firstTorn}.");
    }

    [Fact]
    public async Task AfterStop_TheRetainedPairIsOneTick()
    {
        var device = new SimulatedDevice(randomSeed: 2);
        await device.ConnectAsync(CancellationToken.None);
        var tone = new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -10.0)]);
        await device.ConfigureGeneratorAsync(new GeneratorConfig(tone, tone), CancellationToken.None);

        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions
            {
                FftSize = 16384, TargetFrameRateHz = 40, DisplayColumns = 200,
                ProcessLeft = true, ProcessRight = true,
            },
        };

        pipeline.Start(SampleRateHz, channelCount: 2);
        var config = new AcquisitionConfig(SampleRateHz: SampleRateHz, ChannelCount: 2, BlockFrameCount: 512);
        using var streamCts = new CancellationTokenSource();
        var drain = Task.Run(async () =>
        {
            try
            {
                await foreach (var block in device.StreamAsync(config, streamCts.Token).WithCancellation(streamCts.Token))
                    pipeline.Enqueue(block);
            }
            catch (OperationCanceledException) { }
        });

        await Task.Delay(1500);
        streamCts.Cancel();
        await drain;
        await pipeline.StopAsync();

        var snapshots = pipeline.LatestSnapshots();
        Assert.Equal(2, snapshots.Length);
        Assert.Equal(snapshots[0].Seq, snapshots[1].Seq);
    }
}
