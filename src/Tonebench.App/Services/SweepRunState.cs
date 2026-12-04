namespace Tonebench.App.Services;

/// <summary>
/// The live state of a distortion sweep -- what its status reports and what a measurement switch
/// parks -- shared by <see cref="ThdSweepRunner"/> and <see cref="ImdSweepRunner"/>, which used to
/// carry the same nine fields, the same park record and the same four ways of emptying them twice.
///
/// <para>Everything both kinds hold is a field here; what only one kind holds -- the THD sweep's axis,
/// tone and method, the IMD sweep's level and method -- is one record, <typeparamref name="TExtra"/>,
/// carried, parked and reset with the rest. All of it is read and written under one lock, so a status
/// read never sees a point list from one run beside a phase from another.</para>
/// </summary>
/// <typeparam name="TPoint">The kind's point record.</typeparam>
/// <typeparam name="TRequest">The kind's request -- the as-run parameters a save reads.</typeparam>
/// <typeparam name="TExtra">The kind's own status fields.</typeparam>
internal sealed class SweepRunState<TPoint, TRequest, TExtra>
    where TPoint : class
    where TRequest : class
{
    private readonly object _lock = new();
    private readonly Func<TExtra, TExtra> _emptied;

    private ThdSweepPhase _phase = ThdSweepPhase.Idle;
    private int _index;
    private int _total;
    private string? _error;
    private string? _stopReason;
    private int _pointsWithoutReading;
    private List<TPoint> _points = [];
    private TRequest? _lastRequest;
    private TExtra _extra;

    /// <summary>
    /// The sweeps of the measurements switched away from, so clicking one away and back does not
    /// throw a run away. Four rather than all of them, the same bound and the same reasoning as the
    /// retained spectrum's: a sweep's points carry a decimated FFT and oscilloscope preview each, so a
    /// long run is megabytes, and the fifth measurement back shows an empty chart on return.
    /// </summary>
    private readonly RunParking<Parked> _parking = new(capacity: 4);

    /// <param name="initial">The kind's own fields before anything has run.</param>
    /// <param name="emptied">
    /// What the kind's own fields become when the sweep on screen is emptied -- by Clear, or by a
    /// switch to a measurement with nothing parked. The THD sweep keeps its axis there; the IMD sweep
    /// keeps its method and order.
    /// </param>
    public SweepRunState(TExtra initial, Func<TExtra, TExtra> emptied)
    {
        _extra = initial;
        _emptied = emptied;
    }

    /// <summary>Busy phases: a sweep is between its start and its teardown.</summary>
    public bool Running
    {
        get { lock (_lock) return IsRunning(_phase); }
    }

    /// <summary>The request the most recent sweep ran with, or null if none has run.</summary>
    public TRequest? LastRequest
    {
        get { lock (_lock) return _lastRequest; }
    }

    /// <summary>Where the progress has got to -- what the terminal progress frame repeats.</summary>
    public (int Index, int Total) Progress
    {
        get { lock (_lock) return (_index, _total); }
    }

    /// <summary>The measurement the sweep on hand belongs to, or null -- see <see cref="SwitchOwner"/>.</summary>
    public string? Owner
    {
        get { lock (_lock) return _parking.Owner; }
    }

    /// <summary>Builds the kind's status from one consistent reading of every field.</summary>
    public TStatus Read<TStatus>(Func<View, TStatus> build)
    {
        lock (_lock)
        {
            return build(new View(
                IsRunning(_phase), _phase, _index, _total, _error, _stopReason, _pointsWithoutReading,
                [.. _points], _extra));
        }
    }

    /// <summary>Resets everything for a run that is starting, with its first phase, its point count and its own fields.</summary>
    public void Begin(ThdSweepPhase phase, int total, TExtra extra, TRequest request)
    {
        lock (_lock)
        {
            _phase = phase;
            _index = 0;
            _total = total;
            _error = null;
            _stopReason = null;
            _pointsWithoutReading = 0;
            _points = [];
            _extra = extra;
            _lastRequest = request;
        }
    }

    /// <summary>
    /// Discards the sweep on screen. The whole progress block goes with the points -- leaving
    /// <c>Finished · 50 points</c> next to an empty chart states something no longer true -- while the
    /// as-run request survives: the save is gated on the points, so it can never be saved against.
    /// </summary>
    /// <exception cref="InvalidOperationException">A sweep is running -- clearing would race the writer still appending.</exception>
    public void Clear()
    {
        lock (_lock)
        {
            if (IsRunning(_phase))
                throw new InvalidOperationException("Wait for the sweep to finish (or cancel it) before clearing.");

            EmptyLiveSlot();
        }
    }

    /// <summary>
    /// Points the state at the measurement now on screen: the sweep it holds is parked under the
    /// measurement it belongs to, and whatever that one had parked becomes the live sweep. See
    /// <see cref="RunParking{TState}"/> for why the server has to know this at all -- Save reads the
    /// status, so the points on screen and the points saved have to be one measurement's.
    ///
    /// <para>Ignored while a sweep is running: a switch is refused client-side while anything runs,
    /// and a park that raced the writer appending to the list would be worse than a no-op.</para>
    /// </summary>
    public void SwitchOwner(string? owner)
    {
        lock (_lock)
        {
            if (IsRunning(_phase))
                return;

            // Null means "nothing worth parking" -- an empty runner, or one just cleared. That drops
            // the outgoing owner's entry rather than leaving a stale one, so a Clear cannot be undone
            // by switching away and back.
            var current = _points.Count == 0
                ? null
                : new Parked(_phase, _index, _total, _error, _stopReason, _points, _lastRequest, _pointsWithoutReading, _extra);

            var outcome = _parking.Switch(owner, current);
            if (!outcome.Changed)
                return;

            if (outcome.Adopted is { } parked)
            {
                _phase = parked.Phase;
                _index = parked.Index;
                _total = parked.Total;
                _error = parked.Error;
                _stopReason = parked.StopReason;
                _points = parked.Points;
                _lastRequest = parked.LastRequest;
                _pointsWithoutReading = parked.PointsWithoutReading;
                _extra = parked.Extra;
            }
            else if (outcome.Cleared)
            {
                ResetLiveState();
            }
        }
    }

    /// <summary>
    /// Drops everything held for <paramref name="owner"/>, because that measurement has stopped
    /// existing. A run still going is left alone, owner and all -- nothing is parked under the live
    /// owner, and pulling the state out from under the pass still writing it would be worse than an
    /// owner the next switch replaces anyway.
    /// </summary>
    public void ForgetOwner(string owner)
    {
        lock (_lock)
        {
            if (IsRunning(_phase) && _parking.Owner == owner)
                return;

            if (_parking.Forget(owner))
                ResetLiveState();
        }
    }

    public void SetPhase(ThdSweepPhase phase, string? error = null)
    {
        lock (_lock)
        {
            _phase = phase;
            _error = error;
        }
    }

    /// <summary>Moves the progress to <paramref name="index"/> and updates the kind's own fields with it.</summary>
    public void SetProgress(int index, Func<TExtra, TExtra> update)
    {
        lock (_lock)
        {
            _index = index;
            _extra = update(_extra);
        }
    }

    /// <summary>Updates the kind's own fields alone.</summary>
    public void UpdateExtra(Func<TExtra, TExtra> update)
    {
        lock (_lock)
            _extra = update(_extra);
    }

    public void SetStopReason(string reason)
    {
        lock (_lock)
            _stopReason = reason;
    }

    public void AddPoint(TPoint point)
    {
        lock (_lock)
            _points.Add(point);
    }

    /// <summary>
    /// Replaces the first point <paramref name="match"/> finds with what <paramref name="update"/>
    /// makes of it, and returns the replacement -- or null where nothing matched or nothing changed.
    /// </summary>
    public TPoint? ReplacePoint(Predicate<TPoint> match, Func<TPoint, TPoint?> update)
    {
        lock (_lock)
        {
            int slot = _points.FindIndex(match);
            if (slot < 0 || update(_points[slot]) is not { } replacement)
                return null;

            _points[slot] = replacement;
            return replacement;
        }
    }

    /// <summary>Counts measured channels that made no point; returns nothing, the runner logs.</summary>
    public void CountPointsWithoutReading(int missing)
    {
        if (missing == 0)
            return;

        lock (_lock)
            _pointsWithoutReading += missing;
    }

    /// <summary>How many points of the run are flagged, and how many channels made none -- for the run's closing log line.</summary>
    public (int Flagged, int WithoutReading) Tally(Func<TPoint, bool> flagged)
    {
        lock (_lock)
            return (_points.Count(flagged), _pointsWithoutReading);
    }

    private static bool IsRunning(ThdSweepPhase phase) =>
        phase is ThdSweepPhase.DeterminingLevel or ThdSweepPhase.DeterminingRange
            or ThdSweepPhase.NoiseFloor or ThdSweepPhase.Sweeping or ThdSweepPhase.Resting;

    /// <summary>What Clear leaves: everything but the as-run request. Call under the lock.</summary>
    private void EmptyLiveSlot()
    {
        // A fresh list, never the parked one emptied: the park holds this very reference, and
        // AddPoint mutates in place.
        _points = [];
        _phase = ThdSweepPhase.Idle;
        _index = 0;
        _total = 0;
        _error = null;
        _stopReason = null;
        _pointsWithoutReading = 0;
        _extra = _emptied(_extra);
    }

    /// <summary>
    /// What a switch to a measurement with nothing parked, or a forgotten one, leaves: Clear's empty
    /// slot and the as-run request too -- a measurement that has never run must not read back the
    /// previous one's parameters. Call under the lock.
    /// </summary>
    private void ResetLiveState()
    {
        EmptyLiveSlot();
        _lastRequest = null;
    }

    /// <summary>One consistent reading of the state, for a status record.</summary>
    public readonly record struct View(
        bool Running, ThdSweepPhase Phase, int Index, int Total, string? Error, string? StopReason,
        int PointsWithoutReading, List<TPoint> Points, TExtra Extra);

    /// <summary>Everything a measurement switch has to carry -- the status's own fields plus the as-run request.</summary>
    private sealed record Parked(
        ThdSweepPhase Phase, int Index, int Total, string? Error, string? StopReason, List<TPoint> Points,
        TRequest? LastRequest, int PointsWithoutReading, TExtra Extra);
}
