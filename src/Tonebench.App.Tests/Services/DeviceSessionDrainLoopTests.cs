using System.Buffers;
using System.Runtime.CompilerServices;
using System.Threading.Channels;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The loop that drains the device's stream and hands each block to the pass-through, the recorder,
/// the oscilloscope and the analysis pipeline — and what it does when one of those, or the stream
/// itself, fails.
///
/// <para>Until 2026-12-01 nothing stood between that loop and anything a consumer threw. The
/// exception left the loop, was logged once as "Device stream faulted", and the stream was gone:
/// the generator's output with it on a QA403, the block's rented buffer never returned, and
/// <c>_isAcquiring</c> still set — so the screen went on saying Running over a chart that would
/// never move again, and a runner waited out its whole timeout for a record that could not come.
/// Nothing on screen named any of it.</para>
/// </summary>
public class DeviceSessionDrainLoopTests
{
    private static readonly AcquisitionConfig Config = new(SampleRateHz: 48_000, ChannelCount: 2, BlockFrameCount: 4096);

    private static async Task<(DeviceSessionService Session, SpectrumPipeline Pipeline, ListLogger Log)> StartAsync(
        ScriptedDevice device)
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var log = new ListLogger();
        var session = new DeviceSessionService(device, pipeline, log);
        await session.ConnectAsync(CancellationToken.None);
        await session.StartAcquisitionAsync(Config, CancellationToken.None);
        return (session, pipeline, log);
    }

    private static async Task<bool> UntilAsync(Func<bool> condition)
    {
        for (int i = 0; i < 1000 && !condition(); i++)
            await Task.Delay(5);

        return condition();
    }

    /// <summary>
    /// One block whose consumers throw costs that block. The stream stays up, the acquisition is
    /// still an acquisition, the loss is counted where a missing block is already reported, and the
    /// window is flushed — a record with a block missing from the middle of it is spliced, exactly
    /// as it would be had the device dropped it.
    /// </summary>
    [Fact]
    public async Task ABlockItsConsumersThrowOn_CostsThatBlockAndNotTheStream()
    {
        var device = new ScriptedDevice();
        var (session, pipeline, log) = await StartAsync(device);

        device.PushBlock();
        Assert.True(await UntilAsync(() => pipeline.FramesSinceFlush == 4096), "the first block never arrived");

        // Already disposed, so the first consumer to read its samples throws.
        device.PushPoisonedBlock();
        Assert.True(
            await UntilAsync(() => session.DroppedBlocks == 1),
            "a block that could not be analysed was not counted as dropped");

        device.PushBlock();
        device.PushBlock();

        // Two blocks' worth and not three: the first block after the lost one flushed the window,
        // so what it holds starts after the hole. Against the old loop this never moves from 4096,
        // because the stream ended at the poisoned block.
        Assert.True(
            await UntilAsync(() => pipeline.FramesSinceFlush == 8192),
            $"the stream did not carry on cleanly after the lost block: {pipeline.FramesSinceFlush} frames since the flush");

        Assert.True(session.Acquiring);
        Assert.Equal(0, device.StreamEndCount);
        Assert.Equal(1, session.GetStatus().DroppedBlocks);
        Assert.Contains(log.Snapshot(), line => line.Contains("could not be handed on for analysis"));

        await session.ShutdownAsync();
    }

    /// <summary>
    /// A consumer that throws on every block must not turn the log into its own stack trace: the
    /// first few in full, the rest as a count at the end of the stream.
    /// </summary>
    [Fact]
    public async Task ARunOfFailingBlocks_IsLoggedInFullOnlyAFewTimes_AndCountedInTotal()
    {
        var device = new ScriptedDevice();
        var (session, _, log) = await StartAsync(device);

        for (int i = 0; i < 20; i++)
            device.PushPoisonedBlock();

        Assert.True(await UntilAsync(() => session.DroppedBlocks == 20));
        await session.ShutdownAsync();

        string[] lines = log.Snapshot();
        Assert.Equal(3, lines.Count(line => line.Contains("could not be handed on for analysis")));
        Assert.Contains(lines, line => line.StartsWith("20 captured blocks were not analysed", StringComparison.Ordinal));
    }

    /// <summary>
    /// When it is the stream itself that fails, the session says so: not acquiring, and the stream's
    /// bookkeeping cleared so the next Run opens a fresh one rather than finding a finished task.
    /// It used to log one line and leave everything as it was.
    /// </summary>
    [Fact]
    public async Task AStreamThatFaults_LeavesTheSessionStopped_NotRunningOverNothing()
    {
        var device = new ScriptedDevice();
        var (session, pipeline, _) = await StartAsync(device);

        device.PushBlock();
        Assert.True(await UntilAsync(() => pipeline.FramesSinceFlush == 4096));

        device.FailStream(new InvalidOperationException("the driver went away"));

        Assert.True(
            await UntilAsync(() => !session.Acquiring),
            "the stream had faulted and the session still reported an acquisition in progress");
        Assert.False(session.GetStatus().Acquiring);
        Assert.Equal(1, device.StreamEndCount);

        // And the next start really starts: a fresh stream, not the dead one's bookkeeping.
        device.Reopen();
        await session.StartAcquisitionAsync(Config, CancellationToken.None);
        device.PushBlock();
        Assert.True(await UntilAsync(() => pipeline.FramesSinceFlush == 4096), "a start after a faulted stream streamed nothing");
        Assert.Equal(2, device.StreamStartCount);

        await session.ShutdownAsync();
    }

    /// <summary>
    /// A break in the stream is called a range step only when the range moved. The flag says the
    /// stream broke and nothing else; a short USB read raises it with the range exactly where it
    /// was, and "Input range stepped to 6 dBV by autoranging" for that sends a log reader after a
    /// ranger that did nothing.
    ///
    /// <para>The second half is why the comparison is against the range at the previous
    /// <i>break</i>: the device's own figure moves at the register write, tens of milliseconds
    /// before the flagged block arrives, and the unflagged blocks still in the pipe would use the
    /// change up if they were what it was compared with.</para>
    /// </summary>
    [Fact]
    public async Task ABreakInTheStream_IsCalledARangeStepOnlyWhenTheRangeMoved()
    {
        var device = new ScriptedDevice();
        var (session, pipeline, log) = await StartAsync(device);

        // So the loop is certainly running, and has read the range it starts from.
        device.PushBlock();
        Assert.True(await UntilAsync(() => pipeline.FramesSinceFlush == 4096));

        // A break with the range where it was.
        device.PushBlock(startsAfterDiscontinuity: true);
        Assert.True(await UntilAsync(() => log.Snapshot().Any(l => l.StartsWith("Discontinuity reported", StringComparison.Ordinal))));
        Assert.DoesNotContain(log.Snapshot(), line => line.Contains("by autoranging"));

        // The ranger steps inside the device; a block captured before the step is still on its
        // way, and only then does the flagged one arrive.
        device.StepRangeInsideTheDevice(18.0);
        device.PushBlock();
        device.PushBlock(startsAfterDiscontinuity: true);

        Assert.True(
            await UntilAsync(() => log.Snapshot().Any(l => l.StartsWith("Input range stepped to 18 dBV by autoranging", StringComparison.Ordinal))),
            "a real range step was not reported as one");

        await session.ShutdownAsync();
    }

    private sealed class ListLogger : ILogger<DeviceSessionService>
    {
        private readonly List<string> _lines = [];

        public string[] Snapshot()
        {
            lock (_lines)
                return [.. _lines];
        }

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            lock (_lines)
                _lines.Add(formatter(state, exception));
        }
    }

    /// <summary>A device whose stream yields exactly the blocks a test pushes, and can be made to fail.</summary>
    private sealed class ScriptedDevice : IAnalyzerDevice
    {
        private Channel<PcmBlock> _blocks = Channel.CreateUnbounded<PcmBlock>();
        private double _inputRangeDbv;

        public event EventHandler? DeviceLost { add { } remove { } }

        public DeviceCapabilities Capabilities => DeviceCapabilities.Qa403;

        public int StreamStartCount { get; private set; }

        public int StreamEndCount { get; private set; }

        public int StimulusLatencyFrames(double sampleRateHz) => 0;

        public Task<DeviceInfo> ConnectAsync(CancellationToken ct) =>
            Task.FromResult(new DeviceInfo("QA403", "HW-0001", "1.0", IsSimulated: false));

        public Task<bool> PingAsync(CancellationToken ct) => Task.FromResult(true);

        public double InputRangeDbv => Volatile.Read(ref _inputRangeDbv);

        public long DroppedRxChunks => 0;

        public long DroppedBlocks => 0;

        public bool AutoRangeEnabled { get; set; }

        public double AutoRangeStepDownDelayMs { get; set; }

        public bool AutoRangeStepDownEnabled { get; set; } = true;

        public Task SetInputRangeAsync(double dbv, CancellationToken ct)
        {
            Volatile.Write(ref _inputRangeDbv, dbv);
            return Task.CompletedTask;
        }

        public Task SetOutputRangeAsync(double dbv, CancellationToken ct) => Task.CompletedTask;

        public Task ConfigureGeneratorAsync(GeneratorConfig config, CancellationToken ct) => Task.CompletedTask;

        public Task StopAsync() => Task.CompletedTask;

        /// <summary>What a hardware ranger does: the device's own figure moves, and nothing tells the session.</summary>
        public void StepRangeInsideTheDevice(double dbv) => Volatile.Write(ref _inputRangeDbv, dbv);

        public void PushBlock(bool startsAfterDiscontinuity = false) =>
            _blocks.Writer.TryWrite(NewBlock(startsAfterDiscontinuity));

        /// <summary>A block that has already been disposed: reading its samples throws, as a consumer's own bug would.</summary>
        public void PushPoisonedBlock()
        {
            PcmBlock block = NewBlock(startsAfterDiscontinuity: false);
            block.Dispose();
            _blocks.Writer.TryWrite(block);
        }

        public void FailStream(Exception ex) => _blocks.Writer.TryComplete(ex);

        /// <summary>A fresh queue, so a stream opened after <see cref="FailStream"/> has something to read.</summary>
        public void Reopen() => _blocks = Channel.CreateUnbounded<PcmBlock>();

        private static PcmBlock NewBlock(bool startsAfterDiscontinuity)
        {
            int sampleCount = Config.BlockFrameCount * Config.ChannelCount;
            float[] buffer = ArrayPool<float>.Shared.Rent(sampleCount);
            Array.Clear(buffer, 0, sampleCount);
            return new PcmBlock(
                buffer, sampleCount, Config.SampleRateHz, Config.ChannelCount, 0, 0, startsAfterDiscontinuity);
        }

        public async IAsyncEnumerable<PcmBlock> StreamAsync(
            AcquisitionConfig config, [EnumeratorCancellation] CancellationToken ct)
        {
            StreamStartCount++;
            ChannelReader<PcmBlock> reader = _blocks.Reader;
            try
            {
                while (await reader.WaitToReadAsync(ct))
                {
                    while (reader.TryRead(out PcmBlock? block))
                        yield return block;
                }
            }
            finally
            {
                StreamEndCount++;
            }
        }
    }
}
