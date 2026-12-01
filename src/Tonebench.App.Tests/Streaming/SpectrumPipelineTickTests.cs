using System.Threading.Channels;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// The analysis worker's tick: how often it comes round, and what it does when nobody is listening.
/// </summary>
public class SpectrumPipelineTickTests
{
    private const int FftSize = 4096;
    private const double SampleRateHz = 192_000.0;

    private static SpectrumPipelineOptions Options(int frameRateHz, bool singleShot = false) => new()
    {
        FftSize = FftSize,
        TargetFrameRateHz = frameRateHz,
        DisplayColumns = 200,
        Averaging = AveragingMode.Off,
        SingleShot = singleShot,
        ProcessLeft = true,
        ProcessRight = false,
    };

    /// <summary>Streams the simulator into the pipeline until the returned token source is cancelled.</summary>
    private static async Task<(CancellationTokenSource Stop, Task Drain, SimulatedDevice Device)> FeedAsync(SpectrumPipeline pipeline)
    {
        var device = new SimulatedDevice(randomSeed: 1);
        await device.ConnectAsync(CancellationToken.None);
        await device.ConfigureGeneratorAsync(
            new GeneratorConfig(new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -20.0)]), ChannelGeneratorConfig.Off),
            CancellationToken.None);

        pipeline.Start(SampleRateHz, channelCount: 1);

        var stop = new CancellationTokenSource();
        var config = new AcquisitionConfig(SampleRateHz, ChannelCount: 1, BlockFrameCount: 1024);
        var drain = Task.Run(async () =>
        {
            try
            {
                await foreach (var block in device.StreamAsync(config, stop.Token).WithCancellation(stop.Token))
                    pipeline.Enqueue(block);
            }
            catch (OperationCanceledException)
            {
                // Expected.
            }
        });

        return (stop, drain, device);
    }

    private static async Task<double> MetersPerSecondAsync(ChannelReader<byte[]> frames, TimeSpan window)
    {
        while (frames.TryRead(out _))
        {
        }

        int meters = 0;
        var started = DateTime.UtcNow;
        using var cts = new CancellationTokenSource(window);
        try
        {
            await foreach (byte[] frame in frames.ReadAllAsync(cts.Token))
            {
                if (StreamFrame.DecodeHeader(frame).MsgType == StreamMsgType.Meters)
                    meters++;
            }
        }
        catch (OperationCanceledException)
        {
            // The window closing.
        }

        return meters / (DateTime.UtcNow - started).TotalSeconds;
    }

    // Category=Timing: what it measures is the worker's pacing and this machine's, as an absolute
    // rate. Excluded from CI for the reason the other two tests in that category are.
    //
    // The band is wide on purpose and still tells the two behaviours apart: the old loop built a
    // new PeriodicTimer on every pass, so a cycle was a whole period after the previous tick's
    // work, rounded up to the system timer's 15.6 ms -- 62.5 ms at 20 Hz, i.e. 16 a second, and at
    // 5 Hz 203 ms, i.e. 4.9. So 20 Hz is the half that discriminates, and 5 Hz is there for the
    // other thing the loop must still do: take a new rate without a restart.
    [Fact]
    [Trait("Category", "Timing")]
    public async Task TheDisplayTicksAtTheRateItIsSetTo_AndTakesANewRateWhileRunning()
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance) { Options = Options(frameRateHz: 20) };
        var (_, frames) = hub.Subscribe();
        var (stop, drain, device) = await FeedAsync(pipeline);

        try
        {
            await Task.Delay(500);
            double at20 = await MetersPerSecondAsync(frames, TimeSpan.FromSeconds(4));
            Assert.InRange(at20, 18.0, 21.0);

            pipeline.Options = Options(frameRateHz: 5);
            await Task.Delay(500);
            double at5 = await MetersPerSecondAsync(frames, TimeSpan.FromSeconds(4));
            Assert.InRange(at5, 4.0, 6.0);
        }
        finally
        {
            stop.Cancel();
            await device.StopAsync();
            await drain;
            await pipeline.StopAsync();
        }
    }

    /// <summary>
    /// With no client connected a tick stops once the record is analysed, retained and held — and
    /// it must stop <i>after</i> those three, not before. A runner has no client of its own: it
    /// waits on <see cref="SpectrumPipeline.SingleShotComplete"/> and then reads
    /// <see cref="SpectrumPipeline.LatestSnapshots"/>, so a tick that returned early enough to skip
    /// either would leave every sweep waiting for ever with nothing on screen saying why.
    /// </summary>
    [Fact]
    public async Task ATickWithNobodyConnected_StillCompletesAndRetainsTheCapture()
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = Options(frameRateHz: 50, singleShot: true),
        };
        Assert.Equal(0, hub.ClientCount);
        var (stop, drain, device) = await FeedAsync(pipeline);

        try
        {
            var deadline = DateTime.UtcNow.AddSeconds(15);
            while (!pipeline.SingleShotComplete)
            {
                Assert.True(DateTime.UtcNow < deadline, "a capture with no client connected never completed");
                await Task.Delay(10);
            }

            var snapshot = Assert.Single(pipeline.LatestSnapshots());
            Assert.NotNull(snapshot.Meters);

            // Within a bin of the tone: 46.9 Hz at this size, and the meters report the bin.
            Assert.InRange(snapshot.Meters!.FundamentalFreqHz, 950.0, 1050.0);

            // And a client arriving afterwards is not left with nothing: the next capture reaches it.
            var (_, frames) = hub.Subscribe();
            pipeline.Flush();
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(15));
            bool sawMeters = false;
            while (!sawMeters)
            {
                byte[] frame = await frames.ReadAsync(cts.Token);
                sawMeters = StreamFrame.DecodeHeader(frame).MsgType == StreamMsgType.Meters;
            }

            Assert.True(sawMeters);
        }
        finally
        {
            stop.Cancel();
            await device.StopAsync();
            await drain;
            await pipeline.StopAsync();
        }
    }
}
