using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The broadband runs' warning line: what goes on it, when it goes, and when it is shown. Found by
/// the 2026-12-05 review -- a raised start was only logged on the impulse and impedance screens, a
/// cleared chart kept its old line, and a continuous run's line reached the screen only after STOP.
/// </summary>
public class RunWarningTests
{
    private const double FloorHz = 10.0;

    private static async Task<(DeviceSessionService Session, SpectrumPipeline Pipeline, SpectrumBroadcastHub Hub)> SessionAsync()
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var inner = new SimulatedDevice(randomSeed: 1);
        inner.SignalProfile = inner.SignalProfile with { HarmonicsEnabled = false, NoiseEnabled = false, HumEnabled = false };
        var device = new SweepFaultDevice(inner) { MinStimulusFrequencyHz = FloorHz };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (session, pipeline, hub);
    }

    private static async Task AwaitAsync(Func<bool> running, int timeoutSeconds = 90)
    {
        var deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
        while (running())
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException("The measurement did not finish.");
            await Task.Delay(25);
        }
    }

    [Fact]
    public void TheFloorWarning_ForNoise_NamesNoSweep()
    {
        (_, string? sweep) = StimulusFloor.Clamp(2.0, FloorHz);
        (_, string? noise) = StimulusFloor.Clamp(2.0, FloorHz, sweep: false);

        Assert.Contains("sweep", sweep, StringComparison.Ordinal);
        Assert.DoesNotContain("sweep", noise, StringComparison.Ordinal);
        Assert.DoesNotContain("2 Hz", noise, StringComparison.Ordinal);
        Assert.Contains("10 Hz", noise, StringComparison.Ordinal);
    }

    [Fact]
    public void JoinWarnings_KeepsBothLines_AndDropsTheBlankOnes()
    {
        Assert.Equal("a b", ResponseCaptureSupport.JoinWarnings("a", "b"));
        Assert.Equal("a", ResponseCaptureSupport.JoinWarnings("a", null));
        Assert.Equal("b", ResponseCaptureSupport.JoinWarnings("   ", "b"));
        Assert.Null(ResponseCaptureSupport.JoinWarnings(null, " "));
    }

    [Fact]
    public async Task AnImpulseRun_ThatRaisedItsStart_SaysSoAfterThePass()
    {
        // The pass rewrites the line with its own broken-records sentence, which overwrote the start's.
        var (session, pipeline, _) = await SessionAsync();
        var runner = new ImpulseResponseRunner(session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance);

        await runner.StartAsync(
            new ImpulseResponseRequest(24_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 0, 1,
                ImpulseReferenceMode.None, null, ImpulseResponseRequest.DefaultGatePreMs, ImpulseResponseRequest.DefaultGatePostMs,
                WindowType.Rectangular, ExtractHarmonics: false, MaxHarmonicOrder: 5, Continuous: false, ChirpStartHz: 2.0),
            CancellationToken.None);
        await AwaitAsync(() => runner.Running);

        var status = runner.Status;
        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        Assert.Contains("10 Hz", status.Warning, StringComparison.Ordinal);

        Assert.Null(runner.Clear().Warning);
    }

    [Fact]
    public async Task AFrequencyResponseCleared_KeepsNoWarningFromTheRunItCleared()
    {
        var (session, pipeline, hub) = await SessionAsync();
        var runner = new FrequencyResponseRunner(session, pipeline, hub, NullLogger<FrequencyResponseRunner>.Instance);

        await runner.StartAsync(
            new FrequencyResponseRequest(24_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv,
                RightChannelIsReference: false, SmoothingDenominator: 0, AverageCount: 1, ChirpStartHz: 2.0),
            CancellationToken.None);
        await AwaitAsync(() => runner.Running);
        Assert.Contains("10 Hz", runner.Status.Warning, StringComparison.Ordinal);

        Assert.Null(runner.Clear().Warning);
    }

    private static ImpedanceRequest Impedance(ImpedanceStimulus stimulus) =>
        new(ImpedanceMethod.ReferenceResistor, stimulus, 100.0,
            RightChannelIsReference: false, 24_000.0, ResolutionMultiplier: 1,
            LevelValue: -20.0, LevelUnit: ThdSweepLevelUnit.Dbv, 0, 1, false, 2.0,
            ImpedanceCalTarget.None, ImpedanceCableMode.None, FixedCableOhms: 0.0, FixedCableMillihenry: 0.0,
            AnalyzerInputOhms: null, ApplySweepGate: false, null, null);

    [Theory]
    [InlineData(ImpedanceStimulus.Chirp, true)]
    [InlineData(ImpedanceStimulus.PinkNoise, false)]
    public async Task AnImpedanceRun_SaysItsStartWasRaised_OnlyWhereAChirpIsPlayed(ImpedanceStimulus stimulus, bool warned)
    {
        var (session, pipeline, hub) = await SessionAsync();
        var runner = new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance);

        await runner.StartAsync(Impedance(stimulus), CancellationToken.None);
        string? warning = runner.Status.Warning;
        await runner.CancelAsync();

        if (warned)
            Assert.Contains("10 Hz", warning, StringComparison.Ordinal);
        else
            Assert.Null(warning);
    }

    [Fact]
    public void TheWarningBroadcast_SaysChangedOncePerChange()
    {
        var broadcast = new ResponseCaptureSupport.WarningBroadcast();

        Assert.False(broadcast.Changed(null));
        Assert.True(broadcast.Changed("a"));
        Assert.False(broadcast.Changed("a"));
        Assert.True(broadcast.Changed("a b"));
        Assert.True(broadcast.Changed(null));

        broadcast.Changed("a");
        broadcast.Reset();
        Assert.True(broadcast.Changed("a"));
    }

    [Fact]
    public void AProgressFrame_CarriesTheWarningChangedBit_BesideItsOrigin()
    {
        var plain = StreamFrame.DecodeHeader(StreamFrame.EncodeFrequencyResponseProgress(1, 2, FrequencyResponsePhase.Measuring, -20.0));
        var changed = StreamFrame.DecodeHeader(StreamFrame.EncodeFrequencyResponseProgress(
            1, 2, FrequencyResponsePhase.Measuring, -20.0, StreamFlags.SteppedResponse, warningChanged: true));
        var impedance = StreamFrame.DecodeHeader(StreamFrame.EncodeImpedanceProgress(
            1, 2, FrequencyResponsePhase.Measuring, -20.0, StreamFlags.None, warningChanged: true));

        Assert.Equal(StreamFlags.None, plain.Flags);
        Assert.Equal(StreamFlags.SteppedResponse | StreamFlags.WarningChanged, changed.Flags);
        Assert.Equal(StreamFlags.WarningChanged, impedance.Flags);
    }
}
