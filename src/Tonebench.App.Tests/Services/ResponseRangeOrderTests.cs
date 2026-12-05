using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The order the broadband runs decide their input range in, now one copy in
/// <see cref="ResponseCaptureSupport"/>. The frequency response had it right; the impulse response
/// predicted the range from its target and never measured it, and the impulse and impedance
/// continuous paths stepped up one rung per pass from a peak that could be the range's own clip.
/// </summary>
public class ResponseRangeOrderTests
{
    private static readonly double[] Ladder = [0, 6, 12, 18, 24, 30, 36, 42];

    [Fact]
    public void ContinuousRange_GoesDownOnThePeak_AndProbesRatherThanStepsUp()
    {
        // -20 dBV peak on the 18 dBV rung: the peak fits, so it is the signal's.
        Assert.Equal(0.0, ResponseCaptureSupport.NextContinuousRange(Ladder, 18.0, -20.0));

        // A peak that wants a wider range may be the range's clip level: probe, do not step.
        Assert.Null(ResponseCaptureSupport.NextContinuousRange(Ladder, 0.0, 0.0));

        // Staying put is not a probe.
        double stay = InputRangeSelector.For(Ladder, -3.0);
        Assert.Equal(stay, ResponseCaptureSupport.NextContinuousRange(Ladder, stay, -3.0));
    }

    private sealed class Script
    {
        public readonly List<string> Calls = [];
        public double MeasuredRangeDbv;
        public double RangeAfterResettleDbv;
        public int Probes;

        public Task Apply(double rangeDbv, CancellationToken _)
        {
            Calls.Add($"range {rangeDbv}");
            return Task.CompletedTask;
        }

        public Task<double> Resolve(double startDbv, CancellationToken _)
        {
            Calls.Add($"level from {startDbv}");
            return Task.FromResult(startDbv + 10.0);
        }

        public Task<double> Probe(double levelDbv, CancellationToken _)
        {
            Calls.Add($"probe at {levelDbv}");
            return Task.FromResult(Probes++ == 0 ? MeasuredRangeDbv : RangeAfterResettleDbv);
        }
    }

    private static Task<double> Settle(Script script, bool owns, double predictedDbv = 6.0) =>
        ResponseCaptureSupport.SettleOutputReferredAsync(
            owns, predictedDbv, -40.0, script.Apply, script.Resolve, script.Probe,
            NullLogger.Instance, CancellationToken.None);

    [Fact]
    public async Task AFlatDut_IsPredictedSettledAndMeasuredOnce()
    {
        var script = new Script { MeasuredRangeDbv = 6.0 };
        double level = await Settle(script, owns: true);

        Assert.Equal(-30.0, level);
        Assert.Equal(["range 6", "level from -40", "probe at -30", "range 6"], script.Calls);
    }

    [Fact]
    public async Task ADutWhosePeakNeedsMoreRange_IsSettledAgainOnTheWiderRange()
    {
        // The level probe's captures were clipped on the predicted rung, so its answer is suspect:
        // settle again from where it got to, on the rung the DUT needs, and range once more there.
        var script = new Script { MeasuredRangeDbv = 24.0, RangeAfterResettleDbv = 18.0 };
        double level = await Settle(script, owns: true);

        Assert.Equal(-20.0, level);
        Assert.Equal(
            ["range 6", "level from -40", "probe at -30", "range 24", "level from -30", "probe at -20", "range 18"],
            script.Calls);
    }

    [Fact]
    public async Task WithoutTheRange_OnlyTheLevelIsSettled()
    {
        var script = new Script { MeasuredRangeDbv = 24.0 };
        Assert.Equal(-30.0, await Settle(script, owns: false));
        Assert.Equal(["level from -40"], script.Calls);
    }

    private static double RiaaDb(double freqHz)
    {
        static double Magnitude(double f)
        {
            var s = new System.Numerics.Complex(0.0, 2.0 * Math.PI * f);
            return ((1.0 + (s * 318e-6)) / ((1.0 + (s * 3180e-6)) * (1.0 + (s * 75e-6)))).Magnitude;
        }

        return 20.0 * Math.Log10(Magnitude(freqHz) / Magnitude(1000.0));
    }

    private static double MagnitudeAt(FrequencyResponseTrace trace, double freqHz)
    {
        int column = 0;
        for (int i = 1; i < trace.FreqHz.Length; i++)
        {
            if (Math.Abs(trace.FreqHz[i] - freqHz) < Math.Abs(trace.FreqHz[column] - freqHz))
                column = i;
        }

        return trace.MagnitudeMaxDb[column];
    }

    [Fact]
    public async Task AnImpulseResponse_OfADutWhosePeakSitsFarAboveItsLevel_IsRightOnTheFirstPass()
    {
        // The frequency response's own case, twinned: a phono stage at -5 dBV out needs the 18-30
        // dBV range at 20 Hz where its target predicts 0. Predicted and never measured, the run
        // started its measuring pass on the prediction and reached the right range only because
        // the clip backstop stepped it up mid-record -- on the simulator one jump, on a QA403 a
        // rung at a time, each a ~110 ms hole and a retaken record. So what is asserted is the
        // range the measuring pass was *configured* on, not only the range it ended on: against
        // the old order the end state was right and this was 0 dBV.
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with
        {
            HarmonicsEnabled = false,
            NoiseEnabled = false,
            HumEnabled = false,
            Dut = SimulatedDutModel.PhonoRiaa,
        };
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var recorder = new SweepFaultDevice(device);
        var session = new DeviceSessionService(recorder, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        var runner = new ImpulseResponseRunner(session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance);

        await runner.StartAsync(
            new ImpulseResponseRequest(24_000.0, 1, ThdSweepLevelMode.OutputVoltage, -5.0, ThdSweepLevelUnit.Dbv, 0, 1,
                ImpulseReferenceMode.None, null, ImpulseResponseRequest.DefaultGatePreMs, ImpulseResponseRequest.DefaultGatePostMs,
                WindowType.Rectangular, ExtractHarmonics: false, MaxHarmonicOrder: 5, Continuous: false),
            CancellationToken.None);

        var deadline = DateTime.UtcNow.AddSeconds(90);
        while (runner.Running)
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException("The measurement did not finish.");
            await Task.Delay(25);
        }

        var status = runner.Status;
        Assert.True(status.Phase == FrequencyResponsePhase.Finished, status.Error ?? status.Phase.ToString());
        Assert.InRange(session.InputRangeDbv, 18.0, 30.0);
        Assert.Equal(session.InputRangeDbv, recorder.RangesAtVoicedConfigures[^1]);

        // The shape is the RIAA curve rather than the clip level: a clipped pass reads nearly flat.
        var left = status.Traces.Single(t => t.Kind == FrequencyResponseTraceKind.Left);
        double reference = MagnitudeAt(left, 1000.0);
        foreach (double freqHz in new[] { 100.0, 10_000.0 })
            Assert.InRange(MagnitudeAt(left, freqHz) - reference, RiaaDb(freqHz) - 1.0, RiaaDb(freqHz) + 1.0);
    }
}
