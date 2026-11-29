using System.Diagnostics;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.Device.SoundCard;

namespace Tonebench.Device.Tests.SoundCard;

/// <summary>
/// One-direction streams — stage 1 of <c>docs/separate in out interfaces plan.md</c>.
///
/// <para>The case they exist for is two devices that are not one interface: a capture-only ADC
/// (an E1DA Cosmos has only a USB-C out), a playback-only USB DAC, or a QA403 capturing while a
/// sound card plays. Before this, <c>Pa_OpenStream</c> was always handed two parameter blocks and
/// the device refused to connect unless both sides were chosen, so a capture-only card appeared in
/// the picker and then threw — which <c>collapseToBestApi</c>'s own comment had predicted.</para>
///
/// <para>Note what is deliberately <b>not</b> asserted here: that two devices in one stream drift.
/// That is a property of two clocks rather than of this code, and the point of a one-direction
/// stream is that each one free-runs on its own device's clock instead of being read and written
/// in lockstep against two.</para>
/// </summary>
public class SoundCardOneDirectionStreamTests
{
    [Fact]
    public void ARequestWithNoDirection_CarriesBothDirections()
    {
        var request = new SoundCardStreamRequest(0, 2, 1, 2, 48_000.0, Exclusive: true);

        // The default matters: every caller that predates one-direction streams keeps duplex
        // without being edited, which is what made this change small.
        Assert.Equal(SoundCardStreamDirection.Duplex, request.Direction);
        Assert.True(request.HasInput);
        Assert.True(request.HasOutput);
    }

    [Theory]
    [InlineData(true, true, SoundCardStreamDirection.Duplex)]
    [InlineData(true, false, SoundCardStreamDirection.InputOnly)]
    [InlineData(false, true, SoundCardStreamDirection.OutputOnly)]
    public void TheDirection_FollowsWhichDevicesWereChosen(bool input, bool output, SoundCardStreamDirection expected)
    {
        var settings = new SoundCardSettings
        {
            InputHostApi = input ? "ASIO" : string.Empty,
            InputDeviceName = input ? "In" : string.Empty,
            OutputHostApi = output ? "ASIO" : string.Empty,
            OutputDeviceName = output ? "Out" : string.Empty,
        };

        Assert.Equal(expected, settings.Direction);
        Assert.Equal(input, settings.HasInput);
        Assert.Equal(output, settings.HasOutput);
        Assert.Equal(input && output, settings.IsConfigured);
        Assert.True(settings.IsUsable);
    }

    [Fact]
    public void WithNothingChosenAtAll_TheBenchIsStillNotUsable()
    {
        // IsUsable is "can a stream be opened", and neither direction cannot.
        Assert.False(new SoundCardSettings().IsUsable);
    }

    [Fact]
    public async Task ACaptureOnlyCard_Connects()
    {
        var (device, _) = BuildCaptureOnly();

        DeviceInfo info = await device.ConnectAsync(CancellationToken.None);

        // Only the device that exists is named. Naming an output as well would print an empty
        // string for a device that was never chosen.
        Assert.Contains("Cosmos ADC", info.ProductName);
        Assert.DoesNotContain("+", info.ProductName);
    }

    [Fact]
    public async Task APlaybackOnlyCard_Connects()
    {
        var (device, _) = BuildPlaybackOnly();

        DeviceInfo info = await device.ConnectAsync(CancellationToken.None);

        Assert.Contains("D50 III", info.ProductName);
        Assert.DoesNotContain("+", info.ProductName);
    }

    [Fact]
    public async Task WithNothingChosen_ConnectIsRefused()
    {
        var pa = new FakePortAudio();
        var device = new SoundCardDevice(
            new SoundCardSettings(), SoundCardCalibration.Uncalibrated,
            NullLogger<SoundCardDevice>.Instance, pa);

        await Assert.ThrowsAsync<SoundCardNotFoundException>(
            () => device.ConnectAsync(CancellationToken.None));
    }

    [Fact]
    public async Task ACaptureOnlyStream_HandsOutBlocksAndNeverWrites()
    {
        var (device, pa) = BuildCaptureOnly();
        pa.NextStream.InputSample = (_, _) => 0.5f;
        await device.ConnectAsync(CancellationToken.None);

        int blocks = 0;
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await foreach (PcmBlock block in device.StreamAsync(new AcquisitionConfig(48_000.0, 2), cts.Token))
        {
            block.Dispose();
            if (++blocks >= 3)
                break;
        }

        Assert.Equal(3, blocks);

        // The whole point: nothing was written. A zeroed output parameter block would have named
        // device 0 with 0 channels and PortAudio would have been asked to play to it.
        Assert.Equal(0, pa.NextStream.WriteCount);
        Assert.True(pa.NextStream.ReadCount >= 3);
        Assert.Equal(SoundCardStreamDirection.InputOnly, pa.OpenedWith!.Direction);
    }

    [Fact]
    public async Task APlaybackOnlyStream_PlaysAndHandsOutNoBlocks()
    {
        var (device, pa) = BuildPlaybackOnly();

        // The write is the only blocking call there is, so it has to pace the pump the way a real
        // driver's full ring does -- otherwise the loop spins as fast as the CPU allows.
        pa.NextStream.PaceWrites = true;
        await device.ConnectAsync(CancellationToken.None);

        var tone = new ChannelGeneratorConfig(Enabled: true, Tones: [new GeneratorTone(1_000.0, -6.0)]);
        await device.ConfigureGeneratorAsync(new GeneratorConfig(tone, tone), CancellationToken.None);

        int blocks = 0;
        using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(600));
        try
        {
            await foreach (PcmBlock block in device.StreamAsync(new AcquisitionConfig(48_000.0, 2), cts.Token))
            {
                block.Dispose();
                blocks++;
            }
        }
        catch (OperationCanceledException)
        {
            // Expected: an output-only stream never completes on its own, because nothing it does
            // produces a block to end on.
        }

        // A generator wearing an IAnalyzerDevice's interface -- which is exactly what the split
        // device will need of it.
        Assert.Equal(0, blocks);
        Assert.Equal(0, pa.NextStream.ReadCount);
        Assert.True(
            pa.NextStream.WriteCount > 0,
            "an output-only stream that writes nothing is not playing anything");
        Assert.Equal(SoundCardStreamDirection.OutputOnly, pa.OpenedWith!.Direction);
    }

    /// <summary>
    /// <b>A playback-only stream counts the holes it puts in the stimulus, because its own flag has
    /// nowhere to ride.</b>
    ///
    /// <para>A duplex card answers an output underflow by flagging the <i>next input block</i>, and
    /// the pipeline throws that record away. This stream produces no input blocks at all, so on a
    /// split bench the gap reached nobody: the capturing half is a different device. The counter is
    /// what <c>SplitAnalyzerDevice</c> watches instead — see
    /// <see cref="IAnalyzerDevice.StimulusDiscontinuities"/>.</para>
    /// </summary>
    [Fact]
    public async Task APlaybackOnlyStream_CountsTheHolesItPutsInTheStimulus()
    {
        var (device, pa) = BuildPlaybackOnly();
        pa.NextStream.PaceWrites = true;
        await device.ConnectAsync(CancellationToken.None);

        var tone = new ChannelGeneratorConfig(Enabled: true, Tones: [new GeneratorTone(1_000.0, -6.0)]);
        await device.ConfigureGeneratorAsync(new GeneratorConfig(tone, tone), CancellationToken.None);

        Assert.Equal(0, device.StimulusDiscontinuities);

        // Every write from the first loop iteration on, so this cannot depend on how many the
        // priming made — the underflow-flags-the-next-block test's own reasoning. Generously wide
        // because a paced output-only loop makes far fewer writes per second than a duplex one.
        for (int i = 1; i <= 200; i++)
            pa.NextStream.UnderflowOnWrite.Add(i);

        // Cancelled as soon as the count moves rather than after a fixed wait: this loop is paced
        // by its own writes, so a wall-clock budget large enough to be reliable is a slow test.
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        Task streaming = Task.Run(
            async () =>
            {
                try
                {
                    await foreach (PcmBlock block in device.StreamAsync(new AcquisitionConfig(48_000.0, 2), cts.Token))
                        block.Dispose();
                }
                catch (OperationCanceledException)
                {
                }
            },
            CancellationToken.None);

        var clock = Stopwatch.StartNew();
        while (device.StimulusDiscontinuities == 0 && clock.Elapsed < TimeSpan.FromSeconds(8))
            await Task.Delay(10);

        await cts.CancelAsync();
        await streaming;

        Assert.True(
            device.StimulusDiscontinuities > 0,
            "an output-only stream that underflowed reported no gap at all, so a split bench cannot be told");
    }

    [Fact]
    public void TheRateProbe_ForACaptureOnlyCard_AsksForCaptureOnly()
    {
        var pa = new FakePortAudio();
        var api = pa.AddHostApi("WASAPI", SoundCardHostApiKind.Wasapi);
        SoundCardDeviceDescriptor input = pa.AddDevice(api, "Cosmos ADC", inputs: 2, outputs: 0);

        var seen = new List<SoundCardStreamRequest>();
        pa.FormatSupported = r =>
        {
            seen.Add(r);
            return r.SampleRateHz == 192_000.0;
        };

        var rates = new SoundCardEnumerator(pa).SupportedRatesHz(input, output: null, exclusive: true);

        Assert.Equal([192_000.0], rates);
        Assert.NotEmpty(seen);
        Assert.All(seen, r =>
        {
            Assert.Equal(SoundCardStreamDirection.InputOnly, r.Direction);
            Assert.False(r.HasOutput);
            Assert.Equal(input.Index, r.InputDevice);
        });
    }

    [Fact]
    public void TheRateProbe_WithNeitherDirection_IsRefused()
    {
        // Answering with the full candidate list would report a bench that cannot stream at all as
        // able to stream at every rate.
        var pa = new FakePortAudio();

        Assert.Throws<ArgumentException>(
            () => new SoundCardEnumerator(pa).SupportedRatesHz(input: null, output: null, exclusive: true));
    }

    [Fact]
    public async Task APlaybackOnlyStreams_MarginLine_ReportsWhatIsKnownRatherThanZeros()
    {
        // Reported 2026-11-28 from a split bench whose generating half was a sound card. The line
        // read "margin over 0 blocks ... worst iteration 0.0 ms -- read wait 0.0, our work 0.0,
        // write wait 0.0 ... and 0.0 ms of input ring" -- every figure zero, because NoteIteration
        // is armed on the capture path only and this loop never takes it. A measurement that was
        // never taken must read as absent rather than as zero; the DAC in that report really was
        // glitching, and this is the line a reader would have gone to for the output-side margin.
        var log = new RecordingLogger<SoundCardDevice>();
        var (device, pa) = BuildPlaybackOnly(log);
        pa.NextStream.PaceWrites = true;
        await device.ConnectAsync(CancellationToken.None);

        using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(400));
        try
        {
            await foreach (PcmBlock block in device.StreamAsync(new AcquisitionConfig(48_000.0, 2), cts.Token))
                block.Dispose();
        }
        catch (OperationCanceledException)
        {
        }

        string margin = Assert.Single(log.Messages, m => m.Contains("stream margin", StringComparison.Ordinal));

        Assert.Contains("playback only", margin);
        Assert.Contains("write-paced", margin);
        Assert.Contains("primed ahead of the DAC", margin);

        // None of the duplex breakdown, because none of it was measured.
        Assert.DoesNotContain("over 0 blocks", margin);
        Assert.DoesNotContain("read wait", margin);
        Assert.DoesNotContain("input ring", margin);

        // And it names where the answer actually is on this kind of stream.
        Assert.Contains("output underflows", margin);
    }

    [Fact]
    public async Task ACaptureOnlyStream_KeepsTheDuplexBreakdown()
    {
        // The other side of the same rule: a stream that does take NoteIteration still reports the
        // three segments, so this did not quietly remove the figure everywhere.
        var log = new RecordingLogger<SoundCardDevice>();
        var (device, pa) = BuildCaptureOnly(log);
        pa.NextStream.InputSample = (_, _) => 0.5f;
        await device.ConnectAsync(CancellationToken.None);

        using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(400));
        try
        {
            await foreach (PcmBlock block in device.StreamAsync(new AcquisitionConfig(48_000.0, 2), cts.Token))
                block.Dispose();
        }
        catch (OperationCanceledException)
        {
        }

        string margin = Assert.Single(log.Messages, m => m.Contains("stream margin", StringComparison.Ordinal));

        Assert.Contains("read wait", margin);
        Assert.Contains("our work", margin);
        Assert.Contains("write wait", margin);
        Assert.DoesNotContain("playback only", margin);
    }

    private static (SoundCardDevice Device, FakePortAudio Pa) BuildCaptureOnly(
        RecordingLogger<SoundCardDevice>? log = null)
    {
        var pa = new FakePortAudio();
        var api = pa.AddHostApi("WASAPI", SoundCardHostApiKind.Wasapi);
        pa.AddDevice(api, "Cosmos ADC", inputs: 2, outputs: 0);

        var settings = new SoundCardSettings
        {
            InputHostApi = "WASAPI",
            InputDeviceName = "Cosmos ADC",

            // No settle, for the reason SoundCardDeviceTests' own helper defaults it to 0: the
            // withheld frames are still *read*, and FakePortAudioStream paces a read at the rate it
            // claims -- so the default 2 s costs 94 sleeps of 21 ms at 48 kHz before the first block
            // can reach the consumer. That is ~2 s of a 10 s budget spent on a discard none of these
            // tests is about, and it is what made ACaptureOnlyStream_HandsOutBlocksAndNeverWrites
            // fail on the macos-15-intel runner and nowhere else: a machine three times slower than
            // this one runs out the clock. The settle has its own test
            // (SoundCardDeviceTests.StreamAsync_AfterAReClock_WithholdsTheSettleAndThenMeasures),
            // so nothing here is paying for coverage it provides.
            StreamStartSettleMs = 0,
        };

        return (new SoundCardDevice(
            settings, SoundCardCalibration.Uncalibrated,
            (ILogger<SoundCardDevice>?)log ?? NullLogger<SoundCardDevice>.Instance, pa), pa);
    }

    private static (SoundCardDevice Device, FakePortAudio Pa) BuildPlaybackOnly(
        RecordingLogger<SoundCardDevice>? log = null)
    {
        var pa = new FakePortAudio();
        var api = pa.AddHostApi("WASAPI", SoundCardHostApiKind.Wasapi);
        pa.AddDevice(api, "D50 III", inputs: 0, outputs: 2);

        var settings = new SoundCardSettings
        {
            OutputHostApi = "WASAPI",
            OutputDeviceName = "D50 III",

            // The same, for the same reason -- a playback-only stream withholds nothing, but it
            // still opens through the re-clock path, and the two builders disagreeing about it
            // would be the next person's puzzle.
            StreamStartSettleMs = 0,
        };

        return (new SoundCardDevice(
            settings, SoundCardCalibration.Uncalibrated,
            (ILogger<SoundCardDevice>?)log ?? NullLogger<SoundCardDevice>.Instance, pa), pa);
    }
}
