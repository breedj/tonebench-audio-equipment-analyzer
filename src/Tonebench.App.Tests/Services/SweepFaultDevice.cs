using System.Runtime.CompilerServices;
using Tonebench.Device;
using Tonebench.Device.Simulation;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The simulator, with the three faults a distortion-sweep point can be captured through put in on
/// demand -- for <see cref="Tonebench.App.Services.SweepPointTrust"/>'s tests.
///
/// <para>Faults are keyed on the <b>voiced</b> configure count (a configure that plays something),
/// 1-based, which is "the k-th time a tone was applied": the noise-floor pass configures silence and
/// does not count, and a retake re-issues the same configure, so it is the next number.</para>
///
/// <para>Carries its own ranging state for the reason <see cref="OnePoleLowPassDevice"/> does.</para>
/// </summary>
internal sealed class SweepFaultDevice(SimulatedDevice inner) : IAnalyzerDevice
{
    private long _extraDroppedChunks;
    private GeneratorConfig? _previousVoiced;
    private GeneratorConfig? _lastAsked;
    private int _activeVoiced;

    private static string Key(GeneratorConfig config) =>
        string.Join(";", config.Left.Tones.Concat(config.Right.Tones).Select(t => $"{t.FrequencyHz:R}@{t.AmplitudeDbv:R}"));

    /// <summary>Voiced configures during whose stimulus every streamed block reports an RX chunk dropped.</summary>
    public HashSet<int> DropDuringConfigure { get; } = [];

    /// <summary>Voiced configures that play the previous voiced configure instead -- a record of the old tone.</summary>
    public HashSet<int> PlayPreviousOnConfigure { get; } = [];

    /// <summary>
    /// Voiced configures during whose stimulus both inputs fall silent for 1 ms in every 20 ms --
    /// what the MOTU M4 did on a split bench (2026-12-19): samples replaced by silence on the
    /// device's own clock, so the tone comes back in its old phase and no counter moves.
    /// </summary>
    public HashSet<int> MuteDuringConfigure { get; } = [];

    // Frames streamed since the stream opened, for placing the mutes on a fixed grid.
    private long _framesStreamed;

    /// <summary>Silences the right output on every configure: the right input then reads no tone at all.</summary>
    public bool SilenceRight { get; set; }

    /// <summary>
    /// Silences the left output on the voiced configures it holds -- all of them when it is
    /// <see cref="SilenceLeftOnAll"/>: the left input then reads no tone, as with a DUT unplugged.
    /// </summary>
    public HashSet<int> SilenceLeftOnConfigures { get; } = [];

    /// <summary>Silences the left output on every voiced configure.</summary>
    public bool SilenceLeftOnAll { get; set; }

    public int VoicedConfigures { get; private set; }

    /// <summary>The input range in force at each voiced configure -- the range each point and probe was captured on.</summary>
    public List<double> RangesAtVoicedConfigures { get; } = [];

    /// <summary>Whether autorange step-down was live at each silent configure -- a noise-floor pass, or the run's teardown.</summary>
    public List<bool> StepDownAtSilentConfigures { get; } = [];

    /// <summary>
    /// The (input, output) range pair each configure ran on, in order, as "voiced@in/out" or
    /// "silent@in/out". Recorded when the configure is <i>over</i> -- at the next configure or
    /// input-range write, or when read -- because a session programs a narrower output range only
    /// after the new stimulus reaches the DAC, so the pair at the call is not yet the pair the
    /// capture runs on.
    /// </summary>
    public List<string> RangePairs
    {
        get
        {
            ClosePendingPair();
            return _rangePairs;
        }
    }

    private readonly List<string> _rangePairs = [];
    private string? _pendingPairKind;
    private double _outputRangeDbv = double.NaN;

    private void ClosePendingPair()
    {
        if (_pendingPairKind is { } kind)
            _rangePairs.Add($"{kind}@{inner.InputRangeDbv:0.#}/{_outputRangeDbv:0.#}");
        _pendingPairKind = null;
    }

    /// <summary>
    /// Every configure in order, as "voiced@range" or "silent@range" with the input range in force --
    /// the shape of a run, independent of what tone it played.
    /// </summary>
    public List<string> ConfigureSequence { get; } = [];

    /// <summary>
    /// Everything the run asked of the device, in order: each generator configure with the tones it
    /// asked for (not what was played), each input-range write and each change to autorange
    /// step-down -- the whole of what a runner drives, for the tests that pin one refactor's
    /// behaviour to the code it replaced.
    /// </summary>
    public List<string> DriveLog { get; } = [];

    private static string Tones(ChannelGeneratorConfig channel) =>
        channel.Enabled ? string.Join("+", channel.Tones.Select(t => $"{t.FrequencyHz:0.##}Hz@{t.AmplitudeDbv:0.0}")) : "off";

    /// <summary>A different bench's ladder and ranges -- a 96 kHz card, say. Null is the simulator's own.</summary>
    public DeviceCapabilities? CapabilitiesOverride { get; set; }

    /// <summary>
    /// A DUT between the simulator's output and what the runner reads: applied to every sample of
    /// every block, in volts. A gain and a clip here are what an output-referred level search has to
    /// find its way through, and unlike an external-gain setting nothing in the app knows about it.
    /// </summary>
    public Func<float, float>? Dut { get; set; }

    public DeviceCapabilities Capabilities => CapabilitiesOverride ?? inner.Capabilities;

    /// <summary>A sound card's AC-coupling corner, for the stimulus-floor tests. 0 is the simulator's: none.</summary>
    public double MinStimulusFrequencyHz { get; set; }

    public double InputRangeDbv => inner.InputRangeDbv;

    /// <summary>
    /// The simulator's count plus the faults put in -- and, while a faulted configure's stimulus is
    /// playing, one more on every <b>read</b> as well as on every streamed block.
    ///
    /// <para>The per-block count alone raced the bracket it exists to trip. A stepped point's record
    /// is one 4096-frame block, and the block is counted in <see cref="StreamAsync"/> <i>before</i>
    /// it is handed to the session: a pump thread descheduled between the two let the runner read
    /// its "before" figure and flush in that gap, after which that one block filled the whole
    /// measured record and the "after" figure matched -- the next block being 85 ms away. It failed
    /// once, on a loaded macOS Intel CI runner (2026-12-06). Counting on the read makes any bracket
    /// taken wholly inside a faulted configure see a break, which is what "every block of this
    /// stimulus lost audio" means, with no interleaving left to decide it.</para>
    /// </summary>
    public long DroppedRxChunks
    {
        get
        {
            if (DropDuringConfigure.Contains(Volatile.Read(ref _activeVoiced)))
                Interlocked.Increment(ref _extraDroppedChunks);
            return inner.DroppedRxChunks + Interlocked.Read(ref _extraDroppedChunks);
        }
    }

    public long DroppedBlocks => inner.DroppedBlocks;

    public bool AutoRangeEnabled { get; set; } = true;

    public bool AutoRangeStepDownEnabled
    {
        get => _autoRangeStepDownEnabled;
        set
        {
            if (value != _autoRangeStepDownEnabled)
                DriveLog.Add($"step-down {(value ? "on" : "off")}");
            _autoRangeStepDownEnabled = value;
        }
    }

    private bool _autoRangeStepDownEnabled = true;

    public double AutoRangeStepDownDelayMs
    {
        get => inner.AutoRangeStepDownDelayMs;
        set => inner.AutoRangeStepDownDelayMs = value;
    }

    public event EventHandler? DeviceLost
    {
        add => inner.DeviceLost += value;
        remove => inner.DeviceLost -= value;
    }

    public Task<DeviceInfo> ConnectAsync(CancellationToken ct) => inner.ConnectAsync(ct);

    public Task<bool> PingAsync(CancellationToken ct) => inner.PingAsync(ct);

    public int StimulusLatencyFrames(double sampleRateHz) => inner.StimulusLatencyFrames(sampleRateHz);

    public Task SetInputRangeAsync(double dbv, CancellationToken ct)
    {
        DriveLog.Add($"range {dbv:0.#}");
        ClosePendingPair();
        return inner.SetInputRangeAsync(dbv, ct);
    }

    public Task SetOutputRangeAsync(double dbv, CancellationToken ct)
    {
        _outputRangeDbv = dbv;
        return inner.SetOutputRangeAsync(dbv, ct);
    }

    public Task ConfigureGeneratorAsync(GeneratorConfig config, CancellationToken ct)
    {
        bool voiced = config.Left.Enabled || config.Right.Enabled;
        ClosePendingPair();
        _pendingPairKind = voiced ? "voiced" : "silent";
        ConfigureSequence.Add($"{(voiced ? "voiced" : "silent")}@{inner.InputRangeDbv:0.#}");
        DriveLog.Add(voiced ? $"play L {Tones(config.Left)} R {Tones(config.Right)}" : "silence");
        if (!voiced)
        {
            Volatile.Write(ref _activeVoiced, 0);
            StepDownAtSilentConfigures.Add(AutoRangeStepDownEnabled);
            return inner.ConfigureGeneratorAsync(config, ct);
        }

        int k = ++VoicedConfigures;
        RangesAtVoicedConfigures.Add(inner.InputRangeDbv);
        Volatile.Write(ref _activeVoiced, k);

        // "The previous point" is the last *different* stimulus asked for, so a retake -- the same
        // stimulus asked for again -- is given the same stale tone, not the right one.
        if (_lastAsked is { } last && Key(last) != Key(config))
            _previousVoiced = last;
        _lastAsked = config;

        var played = PlayPreviousOnConfigure.Contains(k) && _previousVoiced is { } previous ? previous : config;

        if (SilenceRight)
            played = played with { Right = ChannelGeneratorConfig.Off };

        if (SilenceLeftOnAll || SilenceLeftOnConfigures.Contains(k))
            played = played with { Left = ChannelGeneratorConfig.Off };

        return inner.ConfigureGeneratorAsync(played, ct);
    }

    public Task StopAsync() => inner.StopAsync();

    public async IAsyncEnumerable<PcmBlock> StreamAsync(AcquisitionConfig config, [EnumeratorCancellation] CancellationToken ct)
    {
        await foreach (var block in inner.StreamAsync(config, ct).WithCancellation(ct))
        {
            // Every block streamed while a faulted configure's stimulus is playing reports a chunk
            // dropped: whatever window a runner brackets around its record -- the whole capture for
            // a distortion sweep, the measured record after the throwaway for a stepped one -- sees
            // the counter move, as it would if the hole had really landed in it.
            if (DropDuringConfigure.Contains(Volatile.Read(ref _activeVoiced)))
                Interlocked.Increment(ref _extraDroppedChunks);

            if (MuteDuringConfigure.Contains(Volatile.Read(ref _activeVoiced)))
            {
                int channels = block.ChannelCount;
                int frames = block.FrameCount;
                long period = (long)Math.Round(0.020 * block.SampleRateHz);
                long mute = (long)Math.Round(0.001 * block.SampleRateHz);
                var samples = block.Samples;
                for (int f = 0; f < frames; f++)
                {
                    if ((_framesStreamed + f) % period < mute)
                    {
                        for (int c = 0; c < channels; c++)
                            samples[(f * channels) + c] = 0f;
                    }
                }
            }

            _framesStreamed += block.FrameCount;

            if (Dut is { } dut)
            {
                var samples = block.Samples;
                for (int n = 0; n < samples.Length; n++)
                    samples[n] = dut(samples[n]);
            }

            yield return block;
        }
    }
}
