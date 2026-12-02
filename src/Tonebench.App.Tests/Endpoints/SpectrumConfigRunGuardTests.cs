using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Endpoints;

/// <summary>
/// <c>/spectrum-config</c> is refused while a measurement runner runs, because what it writes back
/// is built from the runner's own pipeline options and lands on the run.
///
/// <para>Until 2026-12-02 it was accepted: a second window's FFT screen could put an analysis chain
/// back in force under a sweep (every later point measured through a filter, breaking "no
/// measurement is ever filtered"), change the FFT size and re-snap the generator mid-sweep — and
/// then lose the edit when the run restored its saved options.</para>
/// </summary>
public class SpectrumConfigRunGuardTests
{
    private sealed class FakeRun(bool running) : IMeasurementRun
    {
        public bool Running { get; } = running;
        public Task CancelAsync() => Task.CompletedTask;
    }

    private static readonly FilterChainRequest LowPass =
        new(Blocks: [new FilterBlockRequest("LowPass", 1_000.0)]);

    private static async Task<(SpectrumPipeline Pipeline, DeviceSessionService Session)> SessionAsync()
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(new SimulatedDevice(randomSeed: 1), pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (pipeline, session);
    }

    private static SpectrumConfigRequest ChainAndSize(int fftSize) => new(
        FftSize: fftSize, Window: null, Averaging: null, AverageCount: null, TargetFrameRateHz: null,
        OtherPeaksCount: null, ProcessLeft: null, ProcessRight: null,
        AnalysisFilter: new AnalysisFilterRequest(Left: LowPass));

    [Fact]
    public async Task WhileASweepRuns_ItIsRefused_AndTheRunsOptionsAreLeftAlone()
    {
        var (pipeline, session) = await SessionAsync();

        // What a runner leaves in force: no analysis chain, its own FFT size.
        pipeline.Options = pipeline.Options with { InputFilter = null, FftSize = 16_384 };
        var before = pipeline.Options;

        var result = await AcquisitionEndpoints.ApplySpectrumConfigAsync(
            ChainAndSize(65_536), pipeline, session, new MainsFrequencySetting(),
            [session, new FakeRun(running: true)], CancellationToken.None);

        var conflict = Assert.IsType<Conflict<string>>(result);
        Assert.Equal(MeasurementRunGuard.Message, conflict.Value);
        Assert.Same(before, pipeline.Options);
        Assert.Null(pipeline.Options.InputFilter);
        Assert.Equal(16_384, pipeline.Options.FftSize);
    }

    [Fact]
    public async Task WithNoRunnerRunning_ItIsApplied_EvenWhileTheFftScreenAcquires()
    {
        // The FFT screen's own Run is the session's acquisition, not a runner: the screen that
        // writes this endpoint must go on being able to while it runs.
        var (pipeline, session) = await SessionAsync();
        await session.StartAcquisitionAsync(new AcquisitionConfig(48_000, 2, 1024), CancellationToken.None);
        try
        {
            var result = await AcquisitionEndpoints.ApplySpectrumConfigAsync(
                ChainAndSize(8_192), pipeline, session, new MainsFrequencySetting(),
                [session, new FakeRun(running: false)], CancellationToken.None);

            Assert.IsNotType<Conflict<string>>(result);
            Assert.NotNull(pipeline.Options.InputFilter);
            Assert.Equal(8_192, pipeline.Options.FftSize);
        }
        finally
        {
            await session.StopAcquisitionAsync();
        }
    }
}
