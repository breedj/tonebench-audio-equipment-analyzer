namespace Tonebench.App.Services;

/// <summary>
/// What the generator is busy turning into a stimulus, and how far it has got.
/// </summary>
/// <param name="What">
/// One short phrase for a reader at the bench — "Reading amp.wav", "Filtering the stimulus". Never
/// a path: the status bar has one line, and the file's own name is the part that identifies it.
/// </param>
/// <param name="Fraction">
/// How far through, 0 to 1, or <b>null where the step has no measurable length</b>. Null rather
/// than 0, because a bar sitting at nothing for ten seconds reads as a stall where a label with no
/// bar reads as work of unknown length — which is what it is.
/// </param>
public sealed record StimulusPreparationState(string What, double? Fraction);

/// <summary>
/// Whether the generator is preparing a stimulus, for the status poll to carry.
///
/// <para><b>This exists because one stimulus is not cheap to build, and nothing said so.</b> Every
/// other kind here is arithmetic on a handful of parameters; an arbitrary waveform is a file read
/// off disk, resampled onto the analyzer's grid and then filtered — 12 G multiply-accumulates for a
/// five-minute loop, which is tens of seconds in a Debug build. Reported from the bench
/// 2026-11-27: selecting a 4½-minute <c>.wav</c> and pressing RUN did nothing at all for a long
/// while and then suddenly played, with no indication that the app was working rather than
/// wedged.</para>
///
/// <para><b>It rides on <c>GET /api/device</c> rather than being pushed</b>, which is what makes it
/// free: that poll already runs every two seconds, it is excluded from the request log, and —
/// crucially — <c>DeviceSessionService.GetStatus</c> takes no lock, so it still answers while the
/// configure that is doing the work holds the session. A WebSocket frame would need a second path
/// through the hub for a figure that changes a few times a second at most.</para>
///
/// <para><b>The window and the reporting are separate, and that is what keeps a cache hit
/// silent.</b> <see cref="Begin"/> opens one window around a whole configure and clears on
/// dispose; nothing inside it reports unless it actually does work, so the ordinary case — a
/// stimulus whose table is already cached, or any of the nine kinds that are pure arithmetic —
/// leaves <see cref="Current"/> null and shows nothing. A badge that flickered on every generator
/// write would be worse than none.</para>
///
/// <para>One window at a time, which is the whole of the concurrency story: every writer is inside
/// <c>ConfigureGeneratorCoreAsync</c>, which holds the session lock, so the steps are strictly
/// sequential. What is concurrent is the <i>reader</i>, hence the volatile field and the immutable
/// record — a reader can never see half a state.</para>
/// </summary>
public sealed class StimulusPreparation
{
    private volatile StimulusPreparationState? _state;
    private int _open;

    /// <summary>What is being prepared, or null when nothing is.</summary>
    public StimulusPreparationState? Current => _state;

    /// <summary>
    /// Opens a window in which work may be reported, and clears whatever was reported when it
    /// closes. <c>using</c> it, or a label left behind by a refusal would sit in the status bar for
    /// the rest of the session.
    /// </summary>
    public Window Begin()
    {
        Interlocked.Increment(ref _open);
        return new Window(this);
    }

    /// <summary>
    /// What is happening now. Safe to call as often as a chunk completes: one small allocation, and
    /// the reader is a two-second poll.
    ///
    /// <para><b>A no-op outside a window</b>, rather than a report nothing will clear. The cost of
    /// getting that wrong is not a stale label for a moment — it is one for the life of the
    /// session, since nothing but a <see cref="Window"/> closing ever clears it.</para>
    /// </summary>
    public void Report(string what, double? fraction = null)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(what);
        if (Volatile.Read(ref _open) <= 0)
            return;

        _state = new StimulusPreparationState(
            what,
            fraction is { } f && double.IsFinite(f) ? Math.Clamp(f, 0.0, 1.0) : null);
    }

    /// <summary>
    /// One <see cref="Begin"/>. A struct so a configure with nothing to prepare — the common case —
    /// allocates nothing at all for the privilege of being able to report.
    /// </summary>
    public readonly struct Window(StimulusPreparation owner) : IDisposable
    {
        /// <summary>Reports against this window. See <see cref="StimulusPreparation.Report"/>.</summary>
        public void Report(string what, double? fraction = null) => owner.Report(what, fraction);

        /// <summary>
        /// Closes the window: nothing is being prepared any more. The state is cleared only when
        /// the last window closes, so a nested one cannot take the outer one's label away.
        /// </summary>
        public void Dispose()
        {
            if (Interlocked.Decrement(ref owner._open) <= 0)
                owner._state = null;
        }
    }
}
