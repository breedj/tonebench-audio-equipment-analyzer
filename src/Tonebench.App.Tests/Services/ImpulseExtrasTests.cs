using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The impulse screen's step response and energy decay, end to end: a chirp played through the
/// simulator's own DUT models, deconvolved by the runner, and read by the analyses — against figures
/// that need no modelling to predict.
/// </summary>
public class ImpulseExtrasTests
{
    private static ImpulseResponseRequest Request() =>
        new(24_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 0, 1,
            ImpulseReferenceMode.None, null,
            ImpulseResponseRequest.DefaultGatePreMs, ImpulseResponseRequest.DefaultGatePostMs,
            WindowType.Rectangular, false, 5, false);

    private static async Task<ImpulseResponseRunner> MeasureAsync(SimulatedDutModel dut)
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with
        {
            HarmonicsEnabled = false,
            NoiseEnabled = false,
            HumEnabled = false,
            Dut = dut,
        };

        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        var runner = new ImpulseResponseRunner(session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance);

        await runner.StartAsync(Request(), CancellationToken.None);
        var deadline = DateTime.UtcNow.AddSeconds(90);
        while (runner.Running)
        {
            if (DateTime.UtcNow > deadline) throw new TimeoutException($"Still {runner.Status.Phase}.");
            await Task.Delay(25);
        }

        Assert.True(runner.Status.Phase == FrequencyResponsePhase.Finished, runner.Status.Error ?? runner.Status.Phase.ToString());
        return runner;
    }

    [Fact]
    public async Task BeforeAnythingIsMeasured_BothAnalysesSaySo()
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(new SimulatedDevice(randomSeed: 1), pipeline, NullLogger<DeviceSessionService>.Instance);
        var runner = new ImpulseResponseRunner(session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance);

        await Assert.ThrowsAsync<InvalidOperationException>(() => runner.ComputeStepResponseAsync(CancellationToken.None));
        await Assert.ThrowsAsync<InvalidOperationException>(() => runner.ComputeEnergyDecayAsync(CancellationToken.None));
    }

    [Fact]
    public async Task AFifthOrderButterworth_StepsToUnity_WithItsTextbookOvershoot()
    {
        var runner = await MeasureAsync(SimulatedDutModel.ButterworthLowPass);
        var step = await runner.ComputeStepResponseAsync(CancellationToken.None);

        Assert.InRange(step.SettledLevel!.Value, 0.98, 1.02);
        // A fifth-order Butterworth overshoots its step by 12.8 % — a property of the alignment,
        // so the corner and the sample rate do not move it.
        Assert.InRange(step.OvershootPercent!.Value, 11.8, 13.8);
        Assert.NotNull(step.RiseTimeS);
        Assert.NotNull(step.SettlingTimeS);
    }

    [Fact]
    public async Task AResonanceOfQ20At1kHz_ReadsTheReverberationTimeItsPoleImplies()
    {
        var runner = await MeasureAsync(SimulatedDutModel.BandpassFilter);
        var decay = await runner.ComputeEnergyDecayAsync(CancellationToken.None);

        // The model is one band-pass section at 1 kHz, Q 20 (SimulatedDut.BandpassCentreHz and
        // BandpassQ, internal to the device). Its envelope falls as e^(−π f0 t / Q): 1364 dB a
        // second, so 60 dB in 44.0 ms.
        const double f0 = 1000.0, q = 20.0;
        double expected = 60.0 / (20.0 * Math.Log10(Math.E) * Math.PI * f0 / q);
        Assert.InRange(decay.Broadband.T30!.TimeS, expected * 0.97, expected * 1.03);
        var octave = decay.Octaves.Single(o => o.CentreHz == 1000.0);
        Assert.InRange(octave.T30!.TimeS, expected * 0.97, expected * 1.03);
    }

    [Fact]
    public async Task BothResults_SerializeThroughTheAppsOwnOptions_WithNothingNonFinite()
    {
        var runner = await MeasureAsync(SimulatedDutModel.BandpassFilter);
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.TypeInfoResolverChain.Insert(0, AppJsonContext.Default);

        // System.Text.Json throws part way through on a NaN or an infinity, which is the failure
        // this guards: a 200 with a truncated body.
        string step = JsonSerializer.Serialize(await runner.ComputeStepResponseAsync(CancellationToken.None), options);
        string decay = JsonSerializer.Serialize(await runner.ComputeEnergyDecayAsync(CancellationToken.None), options);
        Assert.Contains("\"settledLevel\"", step);
        Assert.Contains("\"broadband\"", decay);
    }
}
