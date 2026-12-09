using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// A THD-vs-frequency run at several levels: one ordinary pass per level, each saved as its own
/// result named after its level -- see <see cref="ThdLevelSequence"/>.
/// </summary>
public class ThdLevelSequenceTests
{
    private const int FftSize = 4096;
    private const double SampleRateHz = 48_000.0;

    private static ThdSweepRequest Sweep(double levelDbv = -20.0) => new(
        1000.0, 2000.0, 1, ThdSweepLevelMode.GeneratorVoltage, levelDbv, ThdSweepLevelUnit.Dbv, 8.0,
        ProcessLeft: true, ProcessRight: false,
        FftSize, WindowType.Hann, AverageCount: 1, SampleRateHz, MeasureNoiseFloor: false);

    private static ThdLevelSequence SequenceOn(SweepSaveBench bench) =>
        new(bench.ThdRunner, bench.Save, new SpectrumBroadcastHub(), NullLogger<ThdLevelSequence>.Instance);

    [Fact]
    public async Task ATwoLevelRun_SavesTwoResults_EachNamedAfterAndMeasuredAtItsOwnLevel()
    {
        await using var bench = await SweepSaveBench.CreateAsync(FftSize);
        var sequence = SequenceOn(bench);
        long typeId = await bench.CreateTypeAsync(MeasurementSaveService.ThdVsFrequencyKind, bench.Save.DefaultSweepParametersJson());

        // Between the two passes the runner is idle and the list is not: whatever the runner says,
        // the status a client reads has to say Running for as long as the list does, or the gap
        // reads as the end of the run. Read at the gap itself rather than polled for: a poll on a
        // 15.6 ms timer missed a save that took less than that whenever the suite was busy.
        var gaps = new List<(bool RunnerRunning, bool ListRunning, bool DecoratedRunning)>();
        sequence.BetweenPasses = () =>
        {
            var runnerStatus = bench.ThdRunner.Status;
            gaps.Add((runnerStatus.Running, sequence.Running, sequence.Decorate(runnerStatus).Running));
            return Task.CompletedTask;
        };

        await sequence.StartAsync(Sweep(), [-20.0, -10.0], typeId, null, null, CancellationToken.None);
        await sequence.Completion;

        var gap = Assert.Single(gaps);
        Assert.False(gap.RunnerRunning);
        Assert.True(gap.ListRunning);
        Assert.True(gap.DecoratedRunning);
        Assert.False(sequence.Decorate(bench.ThdRunner.Status).Running);

        var status = sequence.Status!;
        Assert.False(status.Running);
        Assert.Null(status.Error);
        Assert.Equal(2, status.Pass);
        Assert.Equal(2, status.SavedResultIds.Count);

        double[] expectedDbv = [-20.0, -10.0];
        string[] expectedName = ["-20 dBV generator", "-10 dBV generator"];
        for (int i = 0; i < 2; i++)
        {
            var detail = (await bench.Measurements.GetResultAsync(status.SavedResultIds[i], CancellationToken.None))!;
            Assert.Equal(expectedName[i], detail.Name);
            Assert.Equal(typeId, detail.MeasurementTypeId);

            using var stored = JsonDocument.Parse(detail.ParamsJson);
            Assert.Equal(expectedDbv[i], stored.RootElement.GetProperty("levelValue").GetDouble(), 9);

            // And the points were measured there: on the simulator's straight wire the output is
            // the generator, so the fundamental sits at the pass's own level.
            var points = await bench.Measurements.GetSweepPointsAsync(status.SavedResultIds[i], CancellationToken.None);
            Assert.NotEmpty(points);
            Assert.All(points, p => Assert.Equal(expectedDbv[i], p.MetricsByChannel[0]["fundamental_dbv"], 0.5));
        }
    }

    /// <summary>
    /// Every level is checked before the first pass plays anything. Refused at its second level, a
    /// list would otherwise have driven the DUT through a whole pass and saved it first.
    /// </summary>
    [Fact]
    public async Task ALevelTheSweepWouldRefuse_RefusesTheWholeList_BeforeAnythingIsPlayed()
    {
        await using var bench = await SweepSaveBench.CreateAsync(FftSize);
        var sequence = SequenceOn(bench);

        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(() =>
            sequence.StartAsync(
                Sweep() with { LevelMode = ThdSweepLevelMode.OutputPower, LevelUnit = ThdSweepLevelUnit.Watt },
                [0.1, 0.0], 1, null, null, CancellationToken.None));

        Assert.Equal(ThdSweepPhase.Idle, bench.ThdRunner.Status.Phase);
        Assert.False(sequence.Running);
        Assert.Null(sequence.Status);
    }

    [Theory]
    [InlineData(new[] { -20.0 })]
    [InlineData(new[] { -20.0, -20.0 })]
    [InlineData(new[] { -40.0, -32.0, -24.0, -16.0, -8.0 })]
    public async Task AListOfOneLevel_OrOfMoreThanFour_IsRefused(double[] levels)
    {
        await using var bench = await SweepSaveBench.CreateAsync(FftSize);
        var sequence = SequenceOn(bench);

        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(() =>
            sequence.StartAsync(Sweep(), levels, 1, null, null, CancellationToken.None));
        Assert.Equal(ThdSweepPhase.Idle, bench.ThdRunner.Status.Phase);
    }

    /// <summary>
    /// A stopped list keeps the passes it finished and starts no other: the first pass is saved,
    /// the second is cancelled like any sweep, and nothing is saved for it.
    /// </summary>
    [Fact]
    public async Task Cancelling_DuringTheSecondPass_KeepsTheFirst_AndSavesNothingMore()
    {
        await using var bench = await SweepSaveBench.CreateAsync(FftSize);
        var sequence = SequenceOn(bench);
        long typeId = await bench.CreateTypeAsync(MeasurementSaveService.ThdVsFrequencyKind, bench.Save.DefaultSweepParametersJson());

        await sequence.StartAsync(Sweep(), [-20.0, -15.0, -10.0], typeId, null, null, CancellationToken.None);

        var deadline = DateTime.UtcNow.AddSeconds(60);
        while (sequence.Status!.SavedResultIds.Count == 0)
        {
            Assert.True(DateTime.UtcNow < deadline, "the first pass never saved");
            await Task.Delay(10);
        }

        await sequence.CancelAsync();

        var status = sequence.Status!;
        Assert.False(status.Running);
        Assert.Null(status.Error);
        Assert.Single(status.SavedResultIds);
        Assert.False(bench.ThdRunner.Running);
    }

    /// <summary>An ordinary run's status is passed through untouched when no list has run.</summary>
    [Fact]
    public void Decorate_WithNoListRun_LeavesTheStatusAlone()
    {
        var idle = new ThdSweepStatus(false, ThdSweepPhase.Finished, 3, 3, 0.0, -20.0, null, []);

        Assert.Same(idle, NoList().Decorate(idle));
    }

    private static ThdLevelSequence NoList() =>
        new(null!, null!, new SpectrumBroadcastHub(), NullLogger<ThdLevelSequence>.Instance);

    [Theory]
    [InlineData(ThdSweepLevelMode.OutputPower, ThdSweepLevelUnit.Watt, 0.1, "0.1 W")]
    [InlineData(ThdSweepLevelMode.OutputPower, ThdSweepLevelUnit.MilliWatt, 500.0, "500 mW")]
    [InlineData(ThdSweepLevelMode.OutputVoltage, ThdSweepLevelUnit.Volt, 2.83, "2.83 V out")]
    [InlineData(ThdSweepLevelMode.GeneratorVoltage, ThdSweepLevelUnit.Dbv, -12.5, "-12.5 dBV generator")]
    public void APassIsNamedAfterItsLevel_AndWhereThatLevelIsTaken(ThdSweepLevelMode mode, ThdSweepLevelUnit unit, double value, string expected)
    {
        var request = Sweep() with { LevelMode = mode, LevelUnit = unit };
        Assert.Equal(expected, ThdLevelSequence.PassName(request, value));
    }
}
