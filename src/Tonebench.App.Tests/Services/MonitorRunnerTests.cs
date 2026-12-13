using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The monitor runner end to end against the simulator's warming amplifier, whose law is the
/// oracle: the gain's departure from its final value decays as e^(−t/τ), so between any two
/// readings it shrinks by e^(−Δt/τ) whatever the unknown offset between the stream's clock and
/// the run's.
/// </summary>
public class MonitorRunnerTests
{
    private const double TimeConstantS = 2.0;

    private static MonitorRequest Request(
        MonitorStimulus stimulus = MonitorStimulus.Tone, double intervalS = 1.0, double durationS = 4.0, int averages = 2) =>
        new(stimulus, 1000.0, -20.0, ThdSweepLevelUnit.Dbv, GenerateLeft: true, GenerateRight: true,
            intervalS, durationS, FftSize: 4096, SampleRateHz: 48_000.0, AverageCount: averages);

    private sealed record Harness(MonitorRunner Runner, DeviceSessionService Session, SpectrumPipeline Pipeline);

    private static async Task<Harness> CreateAsync(SimulatedDutModel dut = SimulatedDutModel.WarmingAmplifier, bool noise = false)
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with
        {
            Dut = dut,
            WarmUp = SimulatedWarmUp.Default with { TimeConstantS = TimeConstantS },
            HarmonicsEnabled = false,
            NoiseEnabled = noise,
            HumEnabled = false,
        };

        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        return new Harness(new MonitorRunner(session, pipeline, NullLogger<MonitorRunner>.Instance), session, pipeline);
    }

    private static async Task<MonitorStatus> AwaitEndAsync(MonitorRunner runner, int timeoutSeconds = 60)
    {
        var deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
        while (runner.Running)
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException($"The run did not end within {timeoutSeconds} s.");

            await Task.Delay(25);
        }

        return runner.Status;
    }

    private static async Task<MonitorStatus> WaitForPointsAsync(MonitorRunner runner, int count, int timeoutSeconds = 60)
    {
        var deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
        while (true)
        {
            var status = runner.Status;
            if (status.PointCount >= count)
                return status;
            if (!status.Running && status.Phase != FrequencyResponsePhase.Idle)
                throw new InvalidOperationException($"The run ended in {status.Phase}: {status.Error ?? "(no message)"}");
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException($"{count} readings did not arrive within {timeoutSeconds} s.");

            await Task.Delay(25);
        }
    }

    private static JsonSerializerOptions SerializerOptions
    {
        get
        {
            var options = new JsonOptions();
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
            return options.SerializerOptions;
        }
    }

    [Fact]
    public async Task TheWarmUp_IsRecoveredFromTheReadings_GainAndSecondHarmonicAlike()
    {
        var harness = await CreateAsync();
        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        var status = await AwaitEndAsync(harness.Runner);

        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        Assert.Equal(5, status.PointCount);

        var points = status.Points;
        var levels = points.Select(p => p.Left!.LevelDbv!.Value).ToArray();

        // Rising toward the settled −20 dBV, never past it.
        for (int i = 1; i < levels.Length; i++)
            Assert.True(levels[i] > levels[i - 1], $"reading {i} did not rise: {levels[i - 1]:F4} -> {levels[i]:F4}");
        Assert.All(levels, level => Assert.True(level < -20.0 + 0.002));

        // The departure shrinks by e^(−Δt/τ) between the first and the last reading.
        double first = -20.0 - levels[0];
        double last = -20.0 - levels[^1];
        double expected = Math.Exp(-(points[^1].ElapsedS - points[0].ElapsedS) / TimeConstantS);
        Assert.InRange(last / first, expected * 0.85, expected * 1.15);

        // The second harmonic falls with it, from near 2 % toward 0.2 %.
        var h2 = points.Select(p => p.Left!.H2Dbc!.Value).ToArray();
        Assert.True(h2[^1] < h2[0] - 6.0, $"H2 went from {h2[0]:F1} to {h2[^1]:F1} dBc");
        Assert.InRange(h2[0], 20 * Math.Log10(0.002), 20 * Math.Log10(0.02) + 0.5);

        // The right input is a straight wire: flat, and no second harmonic worth the name.
        var right = points.Select(p => p.Right!.LevelDbv!.Value).ToArray();
        Assert.True(right.Max() - right.Min() < 0.01, $"the right input moved {right.Max() - right.Min():F4} dB");
        Assert.All(points, p => Assert.Equal(status.FrequencyHz, p.Left!.FrequencyHz!.Value, 0.01));
    }

    [Fact]
    public async Task ReadingsAreTakenOnTheIntervalsClock_NotBackToBack()
    {
        var harness = await CreateAsync();
        await harness.Runner.StartAsync(Request(durationS: 3.0), CancellationToken.None);
        var status = await AwaitEndAsync(harness.Runner);

        var times = status.Points.Select(p => p.ElapsedS).ToArray();
        Assert.Equal(4, times.Length);
        for (int i = 1; i < times.Length; i++)
            Assert.True(times[i] - times[i - 1] > 0.5, $"readings {i - 1} and {i} only {times[i] - times[i - 1]:F2} s apart");
    }

    [Fact]
    public async Task WithTheGeneratorOff_TheLevelIsTheBandRms_AndTheToneFiguresAreAbsent()
    {
        var harness = await CreateAsync(SimulatedDutModel.StraightWire, noise: true);
        await harness.Runner.StartAsync(Request(MonitorStimulus.Off, durationS: 1.0), CancellationToken.None);
        var status = await AwaitEndAsync(harness.Runner);

        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        var reading = status.Points[0].Left!;
        Assert.NotNull(reading.LevelDbv);
        Assert.True(reading.LevelDbv < -60.0, $"an idle input read {reading.LevelDbv:F1} dBV");
        Assert.NotNull(reading.NoiseDbvPerRootHz);
        Assert.Null(reading.FrequencyHz);
        Assert.Null(reading.ThdPercent);
        Assert.Null(reading.H2Dbc);
        Assert.Equal(0.0, status.GeneratorAmpDbv);
    }

    [Fact]
    public async Task AStop_KeepsWhatWasRead_AndEndsAsFinished_AndLeavesTheGeneratorSilent()
    {
        var harness = await CreateAsync();
        await harness.Runner.StartAsync(Request(durationS: 0.0), CancellationToken.None);
        await WaitForPointsAsync(harness.Runner, 2);

        await harness.Runner.CancelAsync();
        var status = harness.Runner.Status;

        Assert.False(status.Running);
        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        Assert.True(status.PointCount >= 2);
        Assert.NotNull(harness.Runner.RunRecord);
        Assert.False(harness.Session.EffectiveGeneratorConfig.Left.Enabled);
        Assert.False(harness.Session.EffectiveGeneratorConfig.Right.Enabled);
    }

    [Fact]
    public async Task APoll_SendsOnlyTheReadingsTheClientHasNotSeen()
    {
        var harness = await CreateAsync();
        await harness.Runner.StartAsync(Request(durationS: 2.0), CancellationToken.None);
        await AwaitEndAsync(harness.Runner);

        var all = harness.Runner.Read(0).Status;
        var tail = harness.Runner.Read(2).Status;

        Assert.Equal(3, all.PointCount);
        Assert.Equal(3, all.Points.Count);
        Assert.Equal(3, tail.PointCount);
        Assert.Equal(2, tail.FirstPointIndex);
        Assert.Equal(all.Points[2], Assert.Single(tail.Points));

        // Past the end is an empty list, never an exception.
        Assert.Empty(harness.Runner.Read(99).Status.Points);
    }

    [Fact]
    public async Task TheStatus_SerializesWithNothingMeasured_AndWithReadings()
    {
        var harness = await CreateAsync();
        string idle = JsonSerializer.Serialize(harness.Runner.Status, SerializerOptions);
        Assert.Contains("\"points\":[]", idle);

        await harness.Runner.StartAsync(Request(MonitorStimulus.Off, durationS: 1.0), CancellationToken.None);
        await AwaitEndAsync(harness.Runner);
        string json = JsonSerializer.Serialize(harness.Runner.Status, SerializerOptions);
        Assert.DoesNotContain("NaN", json);
        Assert.Contains("\"thdPercent\":null", json);
    }

    [Theory]
    [InlineData(0.5, 4.0, "interval")]
    [InlineData(1.0, 4.0, "takes")]
    [InlineData(5.0, 2.0, "at least one interval")]
    public void ARequestThatCannotBeKept_IsRefused(double intervalS, double durationS, string message)
    {
        // The second case: 8 averages of 8192 points is 1.4 s a reading, longer than the interval.
        var request = Request(intervalS: intervalS, durationS: durationS) with { FftSize = intervalS == 1.0 ? 8192 : 4096, AverageCount = intervalS == 1.0 ? 8 : 2 };
        var ex = Assert.Throws<ArgumentOutOfRangeException>(request.Validate);
        Assert.Contains(message, ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task ASecondStart_WhileRunning_IsRefused()
    {
        var harness = await CreateAsync();
        await harness.Runner.StartAsync(Request(durationS: 0.0), CancellationToken.None);
        try
        {
            await Assert.ThrowsAsync<InvalidOperationException>(() => harness.Runner.StartAsync(Request(), CancellationToken.None));
        }
        finally
        {
            await harness.Runner.CancelAsync();
        }
    }

    [Fact]
    public void TheStartRequest_MapsEveryField()
    {
        var wire = new MonitorStartRequest("Off", 997.0, 0.25, "Volt", false, true, 7.0, 600.0, 16384, 96_000.0, 3);
        Assert.True(wire.TryToMeasurement(out var request, out _));
        Assert.Equal(
            new MonitorRequest(MonitorStimulus.Off, 997.0, 0.25, ThdSweepLevelUnit.Volt, false, true, 7.0, 600.0, 16384, 96_000.0, 3),
            request);

        // A parameter added to either record and not the other fails here rather than defaulting.
        Assert.Equal(
            typeof(MonitorRequest).GetConstructors().Single().GetParameters().Length,
            typeof(MonitorStartRequest).GetConstructors().Single().GetParameters().Length);
    }
}
