using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The distortion sweeps' stream-break rule on the sibling measurements: a point or record captured
/// across a dropped chunk is taken again once, and one that breaks on its retake too is named on the
/// run's warning line -- a curve stores no per-point flag. The bracket used to be only logged on the
/// stepped kinds and was not there at all on the chirp and noise records, which are analysed with a
/// Rectangular window on the premise that a record is one whole period.
/// </summary>
public class StreamBreakRetakeTests
{
    private static SimulatedDevice CleanDevice()
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with { HarmonicsEnabled = false, NoiseEnabled = false, HumEnabled = false };
        return device;
    }

    /// <summary>
    /// Autoranging off: a runner that owns the range probes it with a tone of its own, which would
    /// shift the configure count the faults are keyed on away from the point count.
    /// </summary>
    private static SweepFaultDevice FaultDevice() => new(CleanDevice()) { AutoRangeEnabled = false };

    /// <summary>
    /// Voiced configures before a stepped run's first point: its input-range probe plays a tone of
    /// its own. So point k is configure k + this, and an ordinary run makes points + this of them.
    /// </summary>
    private const int ConfiguresBeforeTheFirstPoint = 1;

    private static async Task<(DeviceSessionService Session, SpectrumPipeline Pipeline, SpectrumBroadcastHub Hub)> SessionAsync(IAnalyzerDevice device)
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (session, pipeline, hub);
    }

    private static SteppedResponseRequest SteppedRequest() =>
        new(1000.0, 4000.0, 2, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 8.0,
            true, true, 16384, WindowType.Hann, 1, 48_000.0, true, true);

    private static async Task<FrequencyResponseStatus> RunSteppedAsync(SweepFaultDevice device)
    {
        var (session, pipeline, hub) = await SessionAsync(device);
        var runner = new SteppedResponseRunner(session, pipeline, hub, NullLogger<SteppedResponseRunner>.Instance);
        await runner.StartAsync(SteppedRequest(), CancellationToken.None);
        var status = await AwaitAsync(() => runner.Running, () => runner.Status);
        Assert.True(status.Phase == FrequencyResponsePhase.Finished, status.Error);
        return status;
    }

    [Fact]
    public async Task AnOrdinaryStepedResponse_RetakesNothingAndWarnsOfNothing()
    {
        var device = FaultDevice();
        var status = await RunSteppedAsync(device);

        Assert.Null(status.Warning);
        Assert.Equal(status.PointCount + ConfiguresBeforeTheFirstPoint, device.VoicedConfigures);
    }

    [Fact]
    public async Task ASteppedPointCapturedAcrossADroppedChunk_IsRetaken_AndTheRunCarriesNoWarning()
    {
        var device = FaultDevice();
        device.DropDuringConfigure.Add(ConfiguresBeforeTheFirstPoint + 2);
        var status = await RunSteppedAsync(device);

        Assert.Null(status.Warning);
        Assert.Equal(status.PointCount + ConfiguresBeforeTheFirstPoint + 1, device.VoicedConfigures);
    }

    [Fact]
    public async Task ASteppedPointThatBreaksOnItsRetakeToo_IsNamedOnTheWarningLine()
    {
        var device = FaultDevice();
        device.DropDuringConfigure.UnionWith([ConfiguresBeforeTheFirstPoint + 2, ConfiguresBeforeTheFirstPoint + 3]);
        var status = await RunSteppedAsync(device);

        Assert.NotNull(status.Warning);
        Assert.Contains("The point at", status.Warning);
        Assert.Contains("break in the audio stream", status.Warning);
        Assert.Equal(status.PointCount + ConfiguresBeforeTheFirstPoint + 1, device.VoicedConfigures);
    }

    /// <summary>
    /// A tone that drops out inside a stepped point's measured record moves no counter, so only the
    /// record itself can say so -- see ToneBreakDetector. Retaken once like a stream break, and named
    /// on the warning line when the retake breaks too.
    /// </summary>
    [Fact]
    public async Task ASteppedPointWhoseToneDroppedOut_IsRetaken_AndTheRunCarriesNoWarning()
    {
        var device = FaultDevice();
        device.MuteDuringConfigure.Add(ConfiguresBeforeTheFirstPoint + 2);
        var status = await RunSteppedAsync(device);

        Assert.Null(status.Warning);
        Assert.Equal(status.PointCount + ConfiguresBeforeTheFirstPoint + 1, device.VoicedConfigures);
    }

    [Fact]
    public async Task ASteppedPointWhoseToneDropsOutOnItsRetakeToo_IsNamedOnTheWarningLine()
    {
        var device = FaultDevice();
        device.MuteDuringConfigure.UnionWith([ConfiguresBeforeTheFirstPoint + 2, ConfiguresBeforeTheFirstPoint + 3]);
        var status = await RunSteppedAsync(device);

        Assert.NotNull(status.Warning);
        Assert.Contains("dropped out part-way through the record", status.Warning);
    }

    /// <summary>
    /// A chirp plays one stimulus for every record, so with every voiced configure faulted each
    /// record and each retake breaks: every record is taken twice and every one is named.
    /// </summary>
    [Fact]
    public async Task ChirpRecordsThatBreakOnTheirRetakeToo_AreNamedOnTheWarningLine()
    {
        var device = FaultDevice();
        device.DropDuringConfigure.UnionWith(Enumerable.Range(1, 20));
        var (session, pipeline, hub) = await SessionAsync(device);
        var runner = new FrequencyResponseRunner(session, pipeline, hub, NullLogger<FrequencyResponseRunner>.Instance);

        var request = new FrequencyResponseRequest(
            24_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, true, 24, 2,
            false, FrequencyResponseRequest.DefaultChirpStartHz, 8.0, BandwidthReferenceMode.BandMedian,
            BandwidthReferenceSpec.DefaultLowHz, BandwidthReferenceSpec.DefaultHighHz, ResponseStimulus.Chirp, 5.0, 0.0);
        await runner.StartAsync(request, CancellationToken.None);
        var status = await AwaitAsync(() => runner.Running, () => runner.Status);

        Assert.True(status.Phase == FrequencyResponsePhase.Finished, status.Error);
        Assert.NotNull(status.Warning);
        Assert.Contains("Records 1, 2 of 2", status.Warning);
    }

    [Fact]
    public async Task AnOrdinaryChirp_WarnsOfNoBrokenRecord()
    {
        var (session, pipeline, hub) = await SessionAsync(FaultDevice());
        var runner = new FrequencyResponseRunner(session, pipeline, hub, NullLogger<FrequencyResponseRunner>.Instance);

        var request = new FrequencyResponseRequest(
            24_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, true, 24, 2,
            false, FrequencyResponseRequest.DefaultChirpStartHz, 8.0, BandwidthReferenceMode.BandMedian,
            BandwidthReferenceSpec.DefaultLowHz, BandwidthReferenceSpec.DefaultHighHz, ResponseStimulus.Chirp, 5.0, 0.0);
        await runner.StartAsync(request, CancellationToken.None);
        var status = await AwaitAsync(() => runner.Running, () => runner.Status);

        Assert.True(status.Phase == FrequencyResponsePhase.Finished, status.Error);
        Assert.DoesNotContain("break in the audio stream", status.Warning ?? "");
    }

    [Fact]
    public void BrokenRecordsWarning_NamesTheRecords()
    {
        Assert.Null(ResponseCaptureSupport.BrokenRecordsWarning([], 8));
        Assert.Equal(
            "Record 3 of 8 was captured across a break in the audio stream, and so was its retake; the curve includes it.",
            ResponseCaptureSupport.BrokenRecordsWarning([3], 8));
        Assert.StartsWith("Records 2, 5 of 8 were", ResponseCaptureSupport.BrokenRecordsWarning([2, 5], 8));
    }

    [Fact]
    public void FlaggedPointsWarning_NamesThePointsAndTheReasons()
    {
        Assert.Null(SteppedCaptureSupport.FlaggedPointsWarning([]));
        string one = SteppedCaptureSupport.FlaggedPointsWarning([(1260.0, SweepSuspect.StreamBreak)])!;
        Assert.StartsWith("The point at 1.26 kHz was retaken and is still not trustworthy", one);

        var many = Enumerable.Range(1, 8).Select(i => (100.0 * i, SweepSuspect.ShortCapture)).ToList();
        Assert.Contains("and 2 more", SteppedCaptureSupport.FlaggedPointsWarning(many));
    }

    [Fact]
    public void ACrosstalkRunOfBothDirections_NamesThePassOfEachFlaggedPoint()
    {
        // Both passes walk one grid, so "the point at 1 kHz" alone names two points.
        var both = new CrosstalkRequest(
            1000.0, 4000.0, 2, CrosstalkDirection.Both, ThdSweepLevelMode.GeneratorVoltage, -20.0,
            ThdSweepLevelUnit.Dbv, 8.0, 16384, Tonebench.Dsp.WindowType.Hann, 1, 48_000.0, AdaptiveResolution: true);
        var passes = both.Passes;

        string warning = CrosstalkRunner.FlaggedPointsWarning(
            both, [(passes[1], 2000.0, SweepSuspect.StreamBreak), (passes[0], 1000.0, SweepSuspect.StreamBreak)])!;

        Assert.Equal(
            "In the L→R pass, the point at 1 kHz was retaken and is still not trustworthy: "
                + $"{SweepSuspect.Describe(SweepSuspect.StreamBreak)}. In the R→L pass, the point at 2 kHz was retaken "
                + $"and is still not trustworthy: {SweepSuspect.Describe(SweepSuspect.StreamBreak)}.",
            warning);

        // One direction needs no name: there is only one point at each frequency.
        var one = both with { Direction = CrosstalkDirection.LeftToRight };
        Assert.StartsWith(
            "The point at 1 kHz",
            CrosstalkRunner.FlaggedPointsWarning(one, [(passes[0], 1000.0, SweepSuspect.StreamBreak)]));
    }

    [Fact]
    public void ThePredictedPeak_CarriesTheGeneratorLevelThePeakWasMeasuredAt()
    {
        // A probe that ran out of passes returns a level 4 dB above the one its last peak was read at.
        Assert.Equal(-6.0, SteppedCaptureSupport.PredictedPeakDbv(peakDbv: -10.0, peakAtGenDbv: -24.0, generatorDbv: -20.0), 9);
        Assert.Equal(-10.0, SteppedCaptureSupport.PredictedPeakDbv(-10.0, -20.0, -20.0), 9);
    }

    private static async Task<T> AwaitAsync<T>(Func<bool> running, Func<T> status)
    {
        var deadline = DateTime.UtcNow.AddSeconds(120);
        while (running())
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException("The run did not finish within 120 s.");
            await Task.Delay(25);
        }

        return status();
    }
}
