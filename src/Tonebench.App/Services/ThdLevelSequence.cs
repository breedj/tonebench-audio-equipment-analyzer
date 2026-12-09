using System.Globalization;
using System.Text.Json;
using Tonebench.App.Streaming;

namespace Tonebench.App.Services;

/// <summary>
/// A THD-vs-frequency run at several levels: one ordinary pass per level, each saved as its own
/// result named after its level, one after the other.
///
/// <para><b>A list is a sequence of ordinary runs, and that is the design rather than a shortcut.</b>
/// Each pass is a whole <see cref="ThdSweepRunner"/> run of the one request with its level replaced,
/// and each is saved by <see cref="MeasurementSaveService.SaveSweepAsync"/> exactly as Save sweep
/// result saves one -- so there is no new storage shape, no new frame on the wire, and the results
/// are drawn together by the overlay mechanism that already draws several results of one
/// measurement. It is also what makes a stopped list keep the passes it finished: they are already
/// saved, and the one in flight stays on screen like any cancelled sweep, to be saved by hand.</para>
///
/// <para><b>Sequenced here and not in the browser</b>, because the runner is idle between two
/// passes. Driven from a page, that gap is where a project switch, a second window's run or a closed
/// tab gets in, and a list that loses its sequencer half way says nothing about it. This service is
/// an <see cref="IMeasurementRun"/> that is <see cref="Running"/> from the first pass's start to the
/// last pass's save, gaps included, so everything that refuses while a measurement runs -- the run
/// guard, a project switch, the sweep owner -- refuses across the whole list.</para>
///
/// <para>Its own class rather than part of the runner because the save service already depends on
/// the runner: the runner saving its own passes would be a dependency cycle.</para>
/// </summary>
public sealed class ThdLevelSequence(
    ThdSweepRunner runner,
    MeasurementSaveService saveService,
    SpectrumBroadcastHub hub,
    ILogger<ThdLevelSequence> logger) : IMeasurementRun
{
    /// <summary>
    /// The fewest and most levels one list may hold. One level is an ordinary run. Four came from
    /// the chart's arithmetic when a chart showed at most three history items of a kind: every pass
    /// but the last is checked on as a history item and the last stays on screen live. That cap is
    /// gone (2026-12-06) and this limit was left where it was.
    /// </summary>
    public const int MinLevels = 2;
    public const int MaxLevels = 4;

    private readonly Lock _lock = new();
    private readonly SemaphoreSlim _gate = new(1, 1);

    private ThdLevelSequenceStatus? _status;
    private CancellationTokenSource? _cts;
    private Task? _task;

    public bool Running
    {
        get { lock (_lock) return _status?.Running == true; }
    }

    /// <summary>The list running now, or the last one; null when none has run since the app started.</summary>
    public ThdLevelSequenceStatus? Status
    {
        get { lock (_lock) return _status; }
    }

    /// <summary>For tests: the task the list runs on, completing once its last pass is saved or it stopped.</summary>
    internal Task Completion => _task ?? Task.CompletedTask;

    /// <summary>
    /// For tests: awaited in the gap between two passes -- after a pass is saved and before the next
    /// one starts, i.e. exactly while the runner is idle and the list is not. A test that polled for
    /// that gap instead missed it under a loaded suite, the save being shorter than one timer tick.
    /// </summary>
    internal Func<Task>? BetweenPasses { get; set; }

    /// <summary>
    /// The runner's status with the list put on it: <c>Running</c> stays true between passes, which
    /// is what keeps a client from reading the gap after a pass as the end of the run.
    /// </summary>
    public ThdSweepStatus Decorate(ThdSweepStatus status)
    {
        var sequence = Status;
        return sequence is null
            ? status
            : status with { Running = status.Running || sequence.Running, LevelSequence = sequence };
    }

    /// <summary>
    /// Validates every level of the list against this bench, then starts the first pass and returns
    /// what it returned; the rest run in the background.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">A level the sweep would refuse, or a list of the wrong length.</exception>
    /// <exception cref="InvalidOperationException">A sweep or a list is already running, or no device is connected.</exception>
    public async Task<ThdSweepStarted> StartAsync(
        ThdSweepRequest request, IReadOnlyList<double> levelValues, long measurementTypeId,
        string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        if (request.Axis != SweepAxis.Frequency)
            throw new ArgumentOutOfRangeException(nameof(request), "A list of levels is a frequency sweep's; a level sweep steps the level already.");

        // In the order given, the user's order being the one the passes are named and drawn in, with
        // repeats dropped: two passes at one level would be two results with one name.
        double[] levels = [.. levelValues.Distinct()];
        if (levels.Length < MinLevels || levels.Length > MaxLevels)
            throw new ArgumentOutOfRangeException(nameof(levelValues), levels.Length, $"A list of levels holds {MinLevels} to {MaxLevels} different levels.");

        // Every level checked before the first pass plays anything: a list refused at its third
        // level would otherwise have driven the DUT through two passes and saved them first.
        var passes = levels.Select(level => runner.Prepare(request with { LevelValue = level })).ToArray();

        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (Running)
                throw new InvalidOperationException("A list of levels is already running.");

            var started = await runner.StartAsync(passes[0], ct).ConfigureAwait(false);

            lock (_lock)
                _status = new ThdLevelSequenceStatus(true, 1, levels, request.LevelUnit.ToString(), measurementTypeId, [], null);

            logger.LogInformation(
                "THD-vs-frequency level list starting: {Count} passes at {Levels} {Unit} ({Mode})",
                levels.Length, string.Join(", ", levels.Select(l => l.ToString("G6", CultureInfo.InvariantCulture))),
                request.LevelUnit.Label(), request.LevelMode);

            // Not linked to the request's token: the list outlives the HTTP request that started it.
            var cts = new CancellationTokenSource();
            _cts = cts;
            _task = Task.Run(() => RunAsync(request, passes, measurementTypeId, notes, annotations, cts.Token), CancellationToken.None);
            return started;
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    /// Stops the list: no further pass is started, and the one in flight is cancelled like any
    /// sweep, its points kept on screen. Passes already saved stay saved.
    /// </summary>
    public async Task CancelAsync()
    {
        var cts = _cts;
        var task = _task;
        if (cts is not null)
            await cts.CancelAsync().ConfigureAwait(false);

        await runner.CancelAsync().ConfigureAwait(false);

        if (task is not null)
            await task.ConfigureAwait(false);
    }

    /// <summary>The name a pass's result is saved under: its level, and where that level is taken.</summary>
    public static string PassName(ThdSweepRequest request, double levelValue)
    {
        string level = $"{levelValue.ToString("G4", CultureInfo.InvariantCulture)} {request.LevelUnit.Label()}";
        return request.LevelMode switch
        {
            // A power is only ever the DUT's output, so the unit already says where it is.
            ThdSweepLevelMode.OutputPower => level,
            ThdSweepLevelMode.OutputVoltage => $"{level} out",
            ThdSweepLevelMode.GeneratorVoltage => $"{level} generator",
            _ => throw new ArgumentOutOfRangeException(nameof(request), request.LevelMode, null),
        };
    }

    private async Task RunAsync(
        ThdSweepRequest request, ThdSweepRequest[] passes, long measurementTypeId,
        string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        string? error = null;
        try
        {
            for (int i = 0; i < passes.Length; i++)
            {
                if (i > 0)
                {
                    if (BetweenPasses is { } betweenPasses)
                        await betweenPasses().ConfigureAwait(false);
                    ct.ThrowIfCancellationRequested();
                    SetPass(i + 1);
                    await runner.StartAsync(passes[i], ct).ConfigureAwait(false);
                }

                await runner.Completion.ConfigureAwait(false);

                var status = runner.Status;
                if (status.Phase == ThdSweepPhase.Cancelled)
                    return;
                if (status.Phase != ThdSweepPhase.Finished)
                {
                    error = $"The pass at {PassName(request, passes[i].LevelValue)} failed: {status.Error ?? status.Phase.ToString()}";
                    return;
                }
                if (status.Points.Count == 0)
                {
                    error = $"The pass at {PassName(request, passes[i].LevelValue)} measured nothing, so the list stopped there.";
                    return;
                }

                // Not cancellable: a pass that finished is kept, even when Stop lands during its save.
                long id = await saveService.SaveSweepAsync(
                    measurementTypeId, PassName(request, passes[i].LevelValue), notes, annotations, CancellationToken.None).ConfigureAwait(false);
                AddSaved(id);
                logger.LogInformation("Level list pass {Pass}/{Count} saved as result {Id}", i + 1, passes.Length, id);
            }
        }
        catch (OperationCanceledException)
        {
            // Stopped between two passes; the passes already saved stay.
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "THD-vs-frequency level list failed");
            error = ex.Message;
        }
        finally
        {
            lock (_lock)
                _status = _status! with { Running = false, Error = error };

            // The runner announced its own end when the last pass finished, while this list was still
            // saving it -- so a client that asked then read a list still running, and nothing else
            // would tell it otherwise. Said again now that the list is over.
            var (index, total, phase) = (runner.Status.Index, runner.Status.Total, runner.Status.Phase);
            hub.Broadcast(StreamFrame.EncodeSweepProgress(index, total, 0.0, phase));
        }
    }

    private void SetPass(int pass)
    {
        lock (_lock)
            _status = _status! with { Pass = pass };
    }

    private void AddSaved(long id)
    {
        lock (_lock)
            _status = _status! with { SavedResultIds = [.. _status.SavedResultIds, id] };
    }
}
