using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The level sweeps' fixed analysis on a bench without 192 kHz. THD vs amplitude and IMD vs amplitude
/// were hard-coded to 192 kHz / 131072, so on a 96 kHz sound card or a split bench with no shared
/// 192 kHz they were refused outright. They now run at the same 1.465 Hz bin on a rate the bench has
/// (<see cref="SweepResolution.FixedAnalysisFor"/>), and validate the end level against the bench's
/// own output ceiling rather than the QA403's written as a constant.
/// </summary>
public class FixedAnalysisBenchTests
{
    /// <summary>A bench capturing and playing at 48 and 96 kHz only, with a 8 dBV top output range.</summary>
    private static SweepFaultDevice NinetySixKilohertzBench()
    {
        var inner = new SimulatedDevice(randomSeed: 1);
        return new SweepFaultDevice(inner)
        {
            AutoRangeEnabled = false,
            CapabilitiesOverride = inner.Capabilities with
            {
                SampleRatesHz = [48_000.0, 96_000.0],
                OutputRangesDbv = [-12.0, -2.0, 8.0],
                DeclaredOutputSampleRatesHz = null,
            },
        };
    }

    private static async Task<(ThdSweepRunner Thd, ImdSweepRunner Imd)> RunnersAsync(IAnalyzerDevice device)
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (
            new ThdSweepRunner(session, pipeline, hub, NullLogger<ThdSweepRunner>.Instance),
            new ImdSweepRunner(session, pipeline, hub, NullLogger<ImdSweepRunner>.Instance));
    }

    /// <summary>The endpoint's own request: everything this axis fixes, filled in as the endpoint does.</summary>
    private static ThdSweepRequest AmplitudeRequest(double endVolt = 0.4) =>
        new Tonebench.App.Endpoints.ThdAmplitudeSweepStartRequest(1000.0, 0.1, endVolt, 1, 8.0, true, false, 1, MeasureNoiseFloor: false)
            .ToMeasurement(ThdSweepLevelMode.GeneratorVoltage, ThdSweepLevelUnit.Dbv);

    [Fact]
    public async Task AnAmplitudeSweep_OnABenchWithout192kHz_RunsAt96kHzWithTheSameBin()
    {
        var (thd, _) = await RunnersAsync(NinetySixKilohertzBench());

        await thd.StartAsync(AmplitudeRequest(), CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal(96_000.0, thd.LastRequest!.SampleRateHz);
        Assert.Equal(65_536, thd.LastRequest.FftSize);
        Assert.NotEmpty(status.Points);
    }

    [Fact]
    public async Task AnImdSweep_OnABenchWithout192kHz_RunsAt96kHzWithTheSameBin()
    {
        var (_, imd) = await RunnersAsync(NinetySixKilohertzBench());

        var request = new ImdSweepRequest(
            IntermodulationPreset.Smpte, 60.0, 7000.0, 4.0, IntermodulationMethod.Smpte, 5,
            StartLevelVolt: 0.1, EndLevelVolt: 0.4, StepsPerOctave: 1, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false, AverageCount: 1, MeasureNoiseFloor: false);
        await imd.StartAsync(request, CancellationToken.None);
        var status = await AwaitAsync(() => imd.Running, () => imd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal(96_000.0, imd.LastRequest!.SampleRateHz);
        Assert.Equal(65_536, imd.LastRequest.FftSize);
        Assert.NotEmpty(status.Points);
    }

    /// <summary>
    /// The same fallback for every stepped sweep's fixed mode -- adaptive resolution off, which those
    /// panels fixed at 192 kHz / 131072 too.
    /// </summary>
    [Fact]
    public async Task AFixedResolutionThdFrequencySweep_OnABenchWithout192kHz_RunsAt96kHz()
    {
        var (thd, _) = await RunnersAsync(NinetySixKilohertzBench());

        var request = new ThdSweepRequest(
            1000.0, 2000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 8.0,
            ProcessLeft: true, ProcessRight: false,
            FftSize: 131072, Window: WindowType.Hann, AverageCount: 1, SampleRateHz: 192_000.0,
            MeasureNoiseFloor: false, AdaptiveResolution: false);
        await thd.StartAsync(request, CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal((96_000.0, 65_536), (thd.LastRequest!.SampleRateHz, thd.LastRequest.FftSize));
    }

    [Fact]
    public async Task AFixedResolutionSteppedResponse_OnABenchWithout192kHz_RunsAt96kHz()
    {
        var device = NinetySixKilohertzBench();
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        var runner = new SteppedResponseRunner(session, pipeline, hub, NullLogger<SteppedResponseRunner>.Instance);

        var request = new SteppedResponseRequest(1000.0, 2000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 8.0,
            true, true, 131072, WindowType.Hann, 1, 192_000.0, false, true);
        await runner.StartAsync(request, CancellationToken.None);
        var status = await AwaitAsync(() => runner.Running, () => runner.Status);

        Assert.True(status.Phase == FrequencyResponsePhase.Finished, status.Error);
        Assert.Equal((96_000.0, 65_536), (runner.LastRequest!.SampleRateHz, runner.LastRequest.FftSize));
    }

    /// <summary>The end level is the bench's own ceiling: 8 dBV here is 2.51 V, where the constant said 7.9.</summary>
    [Fact]
    public async Task TheEndLevel_IsCheckedAgainstTheBenchsOwnOutputCeiling()
    {
        var (thd, _) = await RunnersAsync(NinetySixKilohertzBench());

        var ex = await Assert.ThrowsAsync<ArgumentOutOfRangeException>(() => thd.StartAsync(AmplitudeRequest(endVolt: 3.0), CancellationToken.None));
        Assert.Contains("2.51 V", ex.Message);
    }

    [Fact]
    public void OnABenchWith192kHz_NothingChanges_AndWithNoCeilingKnownTheConstantStands()
    {
        var request = AmplitudeRequest() with { AvailableSampleRatesHz = [48_000.0, 96_000.0, 192_000.0] };
        Assert.Same(request, request.ResolveFixedAnalysis());

        Assert.Equal(ThdSweepRequest.MaxAmplitudeVolt, AmplitudeRequest().MaxGeneratorVolt);
        AmplitudeRequest(endVolt: 7.5).Validate();
        Assert.Throws<ArgumentOutOfRangeException>(() => (AmplitudeRequest(endVolt: 2.5) with { MaxGeneratorDbv = 6.0 }).Validate());
    }

    /// <summary>Nothing bounded the tone of a level sweep, so one past Nyquist reached the generator and failed there.</summary>
    [Fact]
    public void AnAmplitudeSweep_RefusesAToneAboveTheUsableBand()
    {
        var request = AmplitudeRequest() with { StartFreqHz = 95_000.0, EndFreqHz = 95_000.0, FixedFreqHz = 95_000.0 };
        var ex = Assert.Throws<ArgumentOutOfRangeException>(request.Validate);
        Assert.Equal(nameof(ThdSweepRequest.FixedFreqHz), ex.ParamName);
    }

    private static async Task<T> AwaitAsync<T>(Func<bool> running, Func<T> status)
    {
        var deadline = DateTime.UtcNow.AddSeconds(120);
        while (running())
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException("The sweep did not finish within 120 s.");
            await Task.Delay(25);
        }

        return status();
    }
}
