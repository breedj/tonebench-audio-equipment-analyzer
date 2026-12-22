using System.Buffers;
using System.Threading.Channels;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Streaming;

/// <summary>The goniometer on the stream: who gets it, and that it is told both inputs' own volts. The picture itself is <c>GoniometerTests</c>' business.</summary>
public class GoniometerStreamTests
{
    private const double RateHz = 48_000.0;
    private const int BlockFrames = 1024;

    private sealed class Bench : IAsyncDisposable
    {
        public Bench(SpectrumPipelineOptions? options = null, ExternalGainSetting? gain = null, int channelCount = 2)
        {
            _channelCount = channelCount;
            Pipeline = new SpectrumPipeline(Hub, NullLogger<SpectrumPipeline>.Instance, externalGain: gain)
            {
                Options = options ?? new SpectrumPipelineOptions { FftSize = 4096, ProcessLeft = true, ProcessRight = true },
            };
            Pipeline.Start(RateHz, channelCount);
            (Id, Reader) = Hub.Subscribe();
        }

        private readonly int _channelCount;
        private long _frame;

        public SpectrumBroadcastHub Hub { get; } = new(capacityPerClient: 4096);
        public SpectrumPipeline Pipeline { get; }
        public Guid Id { get; }
        public ChannelReader<byte[]> Reader { get; }

        /// <summary>Plays one sine on each input, at the peaks given.</summary>
        public void Play(double seconds, double leftV, double rightV)
        {
            for (int left = (int)(seconds * RateHz); left > 0; left -= BlockFrames)
            {
                float[] buffer = ArrayPool<float>.Shared.Rent(BlockFrames * _channelCount);
                for (int i = 0; i < BlockFrames; i++, _frame++)
                {
                    double x = Math.Sin(2.0 * Math.PI * 1000.0 * _frame / RateHz);
                    buffer[_channelCount * i] = (float)(leftV * x);
                    if (_channelCount > 1)
                        buffer[(_channelCount * i) + 1] = (float)(rightV * x);
                }

                Pipeline.Enqueue(new PcmBlock(buffer, BlockFrames * _channelCount, RateHz, _channelCount, 0, 0));
            }
        }

        public List<(StreamFrameHeader Header, GoniometerReading Reading)> Drain()
        {
            var frames = new List<(StreamFrameHeader, GoniometerReading)>();
            while (Reader.TryRead(out var frame))
                if (StreamFrame.DecodeHeader(frame) is { MsgType: StreamMsgType.Goniometer } header)
                    frames.Add((header, StreamFrame.DecodeGoniometer(frame)));
            return frames;
        }

        public ValueTask DisposeAsync() => new(Pipeline.StopAsync());
    }

    private static int Loudest(GoniometerReading reading) => Array.IndexOf(reading.DirectionsDbv, reading.DirectionsDbv.Max());

    [Fact]
    public async Task OnlyAClientWithTheGoniometerOnScreen_IsSentIt()
    {
        await using var bench = new Bench();
        var (_, plain) = bench.Hub.Subscribe();

        // The Meters tab is another tab: asking for that is not asking for this.
        bench.Hub.SetMetersShown(bench.Id, true);
        bench.Play(1.0, 1.0, 1.0);
        Assert.Empty(bench.Drain());

        bench.Hub.SetGoniometerShown(bench.Id, true);
        bench.Play(1.5, 1.0, 1.0);
        Assert.NotEmpty(bench.Drain());

        bench.Hub.SetGoniometerShown(bench.Id, false);
        bench.Play(1.0, 1.0, 1.0);
        Assert.Empty(bench.Drain());

        while (plain.TryRead(out var frame))
            Assert.NotEqual(StreamMsgType.Goniometer, StreamFrame.DecodeHeader(frame).MsgType);
    }

    [Fact]
    public async Task AFrameCarriesTheDirectionTheLevelsAndTheCorrelation()
    {
        await using var bench = new Bench();
        bench.Hub.SetGoniometerShown(bench.Id, true);
        bench.Play(3.0, Math.Sqrt(2.0), -Math.Sqrt(2.0));
        var (header, reading) = bench.Drain()[^1];

        Assert.Equal((uint)Goniometer.DirectionCount, header.NPoints);
        Assert.InRange(header.Dx, 0.035, 0.06);
        Assert.Equal(Goniometer.DirectionCount / 2, Loudest(reading));
        Assert.Equal(-1.0, reading.Correlation!.Value, 4);
        Assert.InRange(reading.LeftDbv, -0.05, 0.05);
        Assert.InRange(reading.SideDbv, -0.05, 0.05);
    }

    /// <summary>A new measurement analyses the left input alone, and one input has no direction.</summary>
    [Fact]
    public async Task BothInputsAreRead_WhicheverAreAnalysed()
    {
        await using var bench = new Bench(new SpectrumPipelineOptions { FftSize = 4096, ProcessLeft = true, ProcessRight = false });
        bench.Hub.SetGoniometerShown(bench.Id, true);
        bench.Play(1.5, 0.0, 1.0);

        Assert.Equal(Goniometer.DirectionCount / 4, Loudest(bench.Drain()[^1].Reading));
    }

    /// <summary>A 10:1 probe on one input, declared: the picture is the DUT's and stands on mono.</summary>
    [Fact]
    public async Task TheExternalGain_IsTakenOffFirst()
    {
        await using var bench = new Bench(gain: new ExternalGainSetting { LeftDb = -20.0 });
        bench.Hub.SetGoniometerShown(bench.Id, true);
        bench.Play(1.5, 0.1, 1.0);

        Assert.Equal(0, Loudest(bench.Drain()[^1].Reading));
    }

    [Fact]
    public async Task ADeviceWithOneInput_HasNoGoniometer()
    {
        await using var bench = new Bench(channelCount: 1);
        bench.Hub.SetGoniometerShown(bench.Id, true);
        bench.Play(1.5, 1.0, 0.0);

        Assert.Empty(bench.Drain());
    }
}
