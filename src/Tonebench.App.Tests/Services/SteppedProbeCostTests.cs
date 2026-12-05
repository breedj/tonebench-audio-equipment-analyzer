using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// What the stepped kinds' probes cost before the first point. The level probes ran at the
/// measurement's own record length -- 131072 points in fixed mode, two 0.68 s records per pass at
/// 192 kHz -- where the range probes had been capped at <see cref="SteppedCaptureSupport.MaxProbeFftSize"/>
/// all along; and a crosstalk run in both directions probed the input range twice from the widest
/// rung at the same generator level.
/// </summary>
public class SteppedProbeCostTests
{
    private static SimulatedDevice CleanDevice(bool crosstalk = false)
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with
        {
            HarmonicsEnabled = false,
            NoiseEnabled = true,
            HumEnabled = false,
            CrosstalkEnabled = crosstalk,
        };
        return device;
    }

    private static async Task<(DeviceSessionService Session, SpectrumPipeline Pipeline, SpectrumBroadcastHub Hub)> SessionAsync(IAnalyzerDevice device)
    {
        var hub = new SpectrumBroadcastHub(capacityPerClient: 100_000);
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (session, pipeline, hub);
    }

    [Fact]
    public async Task TheLevelProbe_NeverRunsLongerRecordsThanTheRangeProbe()
    {
        var (session, pipeline, hub) = await SessionAsync(CleanDevice());
        var runner = new SteppedResponseRunner(session, pipeline, hub, NullLogger<SteppedResponseRunner>.Instance);

        // Fixed resolution at 131072 points, and an output-referred level so the probe runs.
        await runner.StartAsync(
            new SteppedResponseRequest(1000.0, 2000.0, 1, ThdSweepLevelMode.OutputVoltage, -10.0, ThdSweepLevelUnit.Dbv, 8.0,
                GenerateLeft: true, GenerateRight: false, 131072, WindowType.Hann, 1, 48_000.0,
                AdaptiveResolution: false, RightChannelIsReference: false),
            CancellationToken.None);

        int largestWhileProbing = 0;
        bool sawTheProbe = false;
        var deadline = DateTime.UtcNow.AddSeconds(180);
        while (runner.Running)
        {
            Assert.True(DateTime.UtcNow < deadline, "the run did not finish");
            // What was captured, not what is configured: the options hold the run's own size until
            // the probe's first capture sets its own.
            if (runner.Status.Phase == FrequencyResponsePhase.DeterminingLevel)
            {
                foreach (var snapshot in pipeline.LatestSnapshots())
                {
                    sawTheProbe = true;
                    largestWhileProbing = Math.Max(largestWhileProbing, snapshot.FftSize);
                }
            }
            await Task.Delay(2);
        }

        Assert.True(runner.Status.Phase == FrequencyResponsePhase.Finished, runner.Status.Error);
        Assert.True(sawTheProbe, "the level probe was never seen running");
        Assert.InRange(largestWhileProbing, 1, SteppedCaptureSupport.MaxProbeFftSize);
    }

    [Fact]
    public async Task ACrosstalkRunInBothDirections_ProbesTheInputRangeOnce()
    {
        var (session, pipeline, hub) = await SessionAsync(CleanDevice(crosstalk: true));
        var (_, reader) = hub.Subscribe();
        var runner = new CrosstalkRunner(session, pipeline, hub, NullLogger<CrosstalkRunner>.Instance);

        await runner.StartAsync(
            new CrosstalkRequest(1000.0, 4000.0, 1, CrosstalkDirection.Both, ThdSweepLevelMode.GeneratorVoltage, -10.0, ThdSweepLevelUnit.Dbv, 8.0,
                16384, WindowType.Hann, 1, 48_000.0, AdaptiveResolution: true),
            CancellationToken.None);
        var deadline = DateTime.UtcNow.AddSeconds(180);
        while (runner.Running)
        {
            Assert.True(DateTime.UtcNow < deadline, "the run did not finish");
            await Task.Delay(25);
        }

        var status = runner.Status;
        Assert.True(status.Phase == FrequencyResponsePhase.Finished, status.Error);

        // The probe announces itself with one frame at (0 of 1) in its own phase.
        int rangeProbes = 0;
        while (reader.TryRead(out var frame))
        {
            var header = StreamFrame.DecodeHeader(frame);
            if (header.MsgType == StreamMsgType.FrequencyResponseProgress
                && header.Seq == (uint)FrequencyResponsePhase.DeterminingRange
                && header.NPoints == 0)
            {
                rangeProbes++;
            }
        }

        Assert.Equal(1, rangeProbes);

        // And the second direction still reads the simulator's coupling, not something the seed
        // put off by a range: both curves within a dB of each other at every point.
        var l2r = status.Traces.Single(t => t.Kind == FrequencyResponseTraceKind.CrosstalkLeftToRight);
        var r2l = status.Traces.Single(t => t.Kind == FrequencyResponseTraceKind.CrosstalkRightToLeft);
        for (int i = 0; i < l2r.MagnitudeMaxDb.Length; i++)
            Assert.InRange(r2l.MagnitudeMaxDb[i] - l2r.MagnitudeMaxDb[i], -1.0, 1.0);
    }
}
