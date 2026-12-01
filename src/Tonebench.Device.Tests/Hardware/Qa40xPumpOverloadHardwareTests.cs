using System.Diagnostics;
using Microsoft.Extensions.Logging;
using Tonebench.Device.Hardware;

namespace Tonebench.Device.Tests.Hardware;

/// <summary>
/// A transfer loop that is slower than the analyzer has to say so, and one that is not has to stay
/// quiet — the two halves of <see cref="TransferPumpDiagnostics.OverrunIterations"/>, on the real
/// device because <c>TransferPump</c> has no transport to fake.
///
/// <para><b>What it reproduces.</b> Measured on serial 1077527945 (fw 60) on 2026-12-01 at 192 kHz
/// with a 144-tone multitone, which at the time took 2.70 ms to synthesize per 2.67 ms chunk: over
/// 33 s only 1388 of 1408 blocks arrived and the DAC ended 335 ms behind, while the device reported
/// 0 dropped RX chunks, 0 dropped blocks, 0 short transfers and <i>"nothing was lost on this
/// run"</i>. Nothing on the host overflowed; the loop was simply slow, so the <i>device</i> ran out
/// of room for its input and of output to play. See <c>docs/usb-streaming-review.md</c>, findings 1
/// and 2.</para>
///
/// <para>The synthesis has since been made about five times cheaper, so 144 tones no longer does it
/// and the overload here is manufactured: a comb of <see cref="OverloadToneCount"/> tones, far past
/// anything the panel produces, chosen so the loop is many times too slow on any plausible machine
/// rather than marginally too slow on this one.</para>
///
/// <para>Any loopback or none: nothing is measured off the captured signal, only whether it all
/// arrived. The comb is played at a low level and its phases are spread, so the starved DAC this
/// test deliberately produces is a few tens of millivolts holding still.</para>
/// </summary>
[Trait("Category", "Hardware")]
[Collection(nameof(Qa403HardwareCollection))]
public class Qa40xPumpOverloadHardwareTests
{
    private const double SampleRateHz = 192_000.0;
    private const int BlockFrames = 4096;

    /// <summary>
    /// Enough tones that one 512-frame chunk costs several times the 2.67 ms it lasts to build — a
    /// cosine per tone per frame at about 4 ns each, so some 12 ms here.
    ///
    /// <para>Not more than it needs to be, because an overloaded stream runs slow in <i>every</i>
    /// respect: the device discards its opening settle by counting frames, about 1.4 s of them after
    /// a connect, and frames arriving six times too slowly take six times as long to count. At
    /// 20 000 tones the first block took 33 s to appear. The limit itself was measured between 870
    /// tones (keeps up, nothing lost) and 900 (loses 0.6 s in 40) on the bench this was written on,
    /// so 6 000 leaves a factor of six for a faster machine.</para>
    /// </summary>
    private const int OverloadToneCount = 6_000;

    private static readonly AcquisitionConfig Config = new(SampleRateHz, ChannelCount: 2, BlockFrames);

    [Fact]
    public async Task AStimulusTheLoopCannotBuildInRealTime_IsCountedAndReported()
    {
        var logger = new CapturingLogger();
        using var device = new Qa40xUsbDevice(logger);
        await device.ConnectAsync(CancellationToken.None);
        device.AutoRangeEnabled = false;
        await device.SetInputRangeAsync(18.0, CancellationToken.None);
        await device.SetOutputRangeAsync(8.0, CancellationToken.None);

        // -90 dBV a tone, 6 000 of them: about -52 dBV in total. The phases are spread so the comb
        // has no instant at which every cosine is at its peak.
        var tones = new GeneratorTone[OverloadToneCount];
        for (int i = 0; i < tones.Length; i++)
            tones[i] = new GeneratorTone(100.0 + (i * 19_900.0 / tones.Length), -90.0, PhaseRad: i * 2.399963);

        await device.ConfigureGeneratorAsync(
            new GeneratorConfig(new ChannelGeneratorConfig(true, tones), ChannelGeneratorConfig.Off),
            CancellationToken.None);

        long droppedWhileStreaming = 0;
        int blocks = 0;
        var clock = Stopwatch.StartNew();
        try
        {
            await foreach (var block in device.StreamAsync(Config, CancellationToken.None))
            {
                block.Dispose();

                // Read while the stream is up, not only after it: this is the figure the status bar
                // and every sweep runner's per-point check see, and they see it live.
                droppedWhileStreaming = device.DroppedRxChunks;

                // A few blocks is all it takes -- by the first one the loop has been too slow for
                // hundreds of transfers -- and the clock is only there so a regression cannot hang
                // the run.
                if (++blocks >= 4 || clock.Elapsed > TimeSpan.FromSeconds(60))
                    break;
            }
        }
        finally
        {
            await device.StopAsync();
            await device.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None);
        }

        Assert.True(
            droppedWhileStreaming > 0,
            "the loop was many times too slow for the device and DroppedRxChunks still read 0 while it ran");
        Assert.True(device.DroppedRxChunks >= droppedWhileStreaming, "the count went backwards when the stream ended");
        Assert.Equal(0, device.DroppedBlocks);

        var cannotKeepUp = logger.Entries.Where(e => e.Message.Contains("transfer loop cannot keep up")).ToList();
        Assert.NotEmpty(cannotKeepUp);
        Assert.All(cannotKeepUp, entry => Assert.Equal(LogLevel.Warning, entry.Level));
        Assert.Contains("building the generator output", cannotKeepUp[0].Message);

        var summary = Assert.Single(logger.Entries, e => e.Message.Contains("QA40x transfer summary"));
        Assert.Equal(LogLevel.Warning, summary.Level);
        Assert.Contains("audio was lost on this run", summary.Message);
        Assert.DoesNotContain("nothing was lost", summary.Message);
    }

    /// <summary>
    /// The other half, and the one that decides whether the detector can be believed: an ordinary
    /// stream, with the stimulus that used to be the most expensive one the panel offers by default,
    /// must report nothing. What it would take for this to fail is the newest queued read being
    /// found complete at the top of an iteration on a healthy stream — which is the one assumption
    /// the detector makes about the hardware.
    /// </summary>
    [Theory]
    [InlineData(48_000.0)]
    [InlineData(192_000.0)]
    public async Task TheDefaultMultitone_PlaysWithNothingLostAndNothingSaid(double sampleRateHz)
    {
        var logger = new CapturingLogger();
        using var device = new Qa40xUsbDevice(logger);
        await device.ConnectAsync(CancellationToken.None);
        device.AutoRangeEnabled = false;
        await device.SetInputRangeAsync(18.0, CancellationToken.None);

        var settings = new MultitoneSettings { TotalRmsDbv = -30.0 };
        var comb = new ChannelGeneratorConfig(true, MultitoneGenerator.Build(settings))
        {
            Kind = GeneratorKind.Multitone,
            Multitone = settings,
        };
        var generator = new GeneratorConfig(comb, comb);
        await device.SetOutputRangeAsync(OutputRangeSelector.Select(generator, device.Capabilities.OutputRangesDbv), CancellationToken.None);
        await device.ConfigureGeneratorAsync(generator, CancellationToken.None);

        var clock = Stopwatch.StartNew();
        try
        {
            await foreach (var block in device.StreamAsync(new AcquisitionConfig(sampleRateHz, ChannelCount: 2, BlockFrames), CancellationToken.None))
            {
                block.Dispose();
                if (clock.Elapsed > TimeSpan.FromSeconds(20))
                    break;
            }
        }
        finally
        {
            await device.StopAsync();
            await device.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None);
        }

        Assert.Equal(0, device.DroppedRxChunks);
        Assert.Equal(0, device.DroppedBlocks);
        Assert.DoesNotContain(logger.Entries, e => e.Message.Contains("cannot keep up"));

        var summary = Assert.Single(logger.Entries, e => e.Message.Contains("QA40x transfer summary"));
        Assert.Contains("0 transfers the loop was too slow for", summary.Message);
        Assert.Contains("nothing was lost on this run", summary.Message);
    }

    private sealed record LogEntry(LogLevel Level, string Message);

    private sealed class CapturingLogger : ILogger<Qa40xUsbDevice>
    {
        private readonly List<LogEntry> _entries = [];

        public IReadOnlyList<LogEntry> Entries
        {
            get
            {
                lock (_entries)
                    return [.. _entries];
            }
        }

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            lock (_entries)
                _entries.Add(new LogEntry(logLevel, formatter(state, exception)));
        }
    }
}
