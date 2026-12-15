namespace Tonebench.App.Services;

/// <summary>
/// Keeps the open project from being switched while the browser works through a run list.
///
/// <para>The run list is sequenced in the browser, which builds every start request from the
/// measurement's own panel. Between two of its measurements no runner is <c>Running</c>, so
/// <see cref="ProjectSessionService"/>'s busy check -- which asks the runners -- would let a second
/// window open another project there, and the list's next save would then land on whatever type
/// id N names in that other file. The list holds this while it runs and the session refuses a
/// switch under it.</para>
///
/// <para>A lease rather than a flag: a browser that is closed mid-list never sends its release,
/// and a flag would then refuse every project switch until a restart. The list renews it well
/// inside <see cref="Lease"/>; a hold nobody renews lapses on its own.</para>
///
/// <para>Deliberately not an <see cref="IMeasurementRun"/>: the run guard refuses a start while
/// any of those is running, and the list's own starts would then be refused.</para>
/// </summary>
public sealed class RunListHold(TimeProvider? time = null)
{
    /// <summary>How long a hold lasts unrenewed. The client renews every ten seconds.</summary>
    public static readonly TimeSpan Lease = TimeSpan.FromSeconds(30);

    private readonly TimeProvider _time = time ?? TimeProvider.System;
    private readonly Lock _gate = new();
    private DateTimeOffset? _until;

    public bool Active
    {
        get
        {
            lock (_gate) return _until is { } until && _time.GetUtcNow() < until;
        }
    }

    /// <summary>Takes or renews the hold. True when it was not already held, for the log.</summary>
    public bool Renew()
    {
        lock (_gate)
        {
            bool wasActive = _until is { } until && _time.GetUtcNow() < until;
            _until = _time.GetUtcNow() + Lease;
            return !wasActive;
        }
    }

    /// <summary>Lets go. True when it was held, for the log.</summary>
    public bool Release()
    {
        lock (_gate)
        {
            bool wasActive = _until is { } until && _time.GetUtcNow() < until;
            _until = null;
            return wasActive;
        }
    }
}
