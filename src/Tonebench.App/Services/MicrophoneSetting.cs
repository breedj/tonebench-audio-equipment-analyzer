using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// The live microphone assignment: which entry is on each input, its prebuilt correction, and
/// whether the correction is on. The durable copy is the two config documents
/// (<see cref="ConfigRepository.MicrophoneInputsKey"/>, <see cref="ConfigRepository.MicrophoneLibraryKey"/>),
/// which <see cref="MicrophoneLibraryService"/> keeps in step with this.
///
/// <para>A singleton in memory for <see cref="UserWeightingSetting"/>'s reason: the reader is the
/// spectrum pipeline, on its worker thread, which must neither do database I/O nor parse. The
/// correction is built here, on the writer's thread, and <see cref="Version"/> is bumped on every
/// change so a cache keyed on it notices a re-import under the same name.</para>
///
/// <para><b>Off means no correction whatever is assigned.</b> <see cref="CorrectionFor"/> answers
/// null while <see cref="Enabled"/> is false, so the switch can be turned off and on again without
/// losing the assignment, and a bench that has never turned it on runs exactly as before.</para>
/// </summary>
public sealed class MicrophoneSetting
{
    private readonly object _lock = new();
    private readonly MicrophoneEntry?[] _entries = new MicrophoneEntry?[2];
    private readonly MicrophoneCorrection?[] _corrections = new MicrophoneCorrection?[2];
    private bool _enabled;
    private int _version;

    /// <summary>Bumped on every <see cref="Set"/>.</summary>
    public int Version => Volatile.Read(ref _version);

    /// <summary>Whether the correction is switched on.</summary>
    public bool Enabled
    {
        get
        {
            lock (_lock)
                return _enabled;
        }
    }

    /// <summary>The microphone assigned to <paramref name="channel"/> (0 left, 1 right), whether or not the correction is on.</summary>
    public MicrophoneEntry? EntryFor(int channel)
    {
        lock (_lock)
            return channel is 0 or 1 ? _entries[channel] : null;
    }

    /// <summary>
    /// The microphone whose correction is <b>in force</b> on <paramref name="channel"/>: null when
    /// the switch is off or nothing is assigned. This is what a measurement records and what the
    /// status bar shows.
    /// </summary>
    public MicrophoneEntry? ActiveEntryFor(int channel)
    {
        lock (_lock)
            return _enabled && channel is 0 or 1 ? _entries[channel] : null;
    }

    /// <summary>The correction to apply on <paramref name="channel"/>, or null for none — see the class remarks.</summary>
    public MicrophoneCorrection? CorrectionFor(int channel)
    {
        lock (_lock)
            return _enabled && channel is 0 or 1 ? _corrections[channel] : null;
    }

    /// <summary>
    /// Replaces the whole assignment. The corrections are built before the lock is taken, so a
    /// reader never waits on the arithmetic; an entry that cannot be built is refused by
    /// <see cref="MicrophoneCorrection"/>'s own exception, before anything is changed.
    /// </summary>
    public void Set(bool enabled, MicrophoneEntry? left, MicrophoneEntry? right)
    {
        var leftCorrection = left is null ? null : new MicrophoneCorrection(left.Points);
        var rightCorrection = right is null ? null : new MicrophoneCorrection(right.Points);
        lock (_lock)
        {
            _enabled = enabled;
            _entries[0] = left;
            _entries[1] = right;
            _corrections[0] = leftCorrection;
            _corrections[1] = rightCorrection;
            Interlocked.Increment(ref _version);
        }
    }
}
