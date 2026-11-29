using System.Runtime.CompilerServices;
using Tonebench.Device;
using Tonebench.Device.Simulation;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// A <see cref="SimulatedDevice"/> wearing three switches a pass-through test needs and the
/// simulator does not have: whether its DAC can be fed from outside, whether it rangers itself, and
/// whether its generator runs at a rate of its own.
///
/// <para>A delegating wrapper rather than a subclass, which is forced: re-declaring
/// <see cref="IAnalyzerDevice"/> on a subclass makes every default interface member abstract again,
/// so a subclass has to implement the whole surface anyway. <see cref="OnePoleLowPassDevice"/> is
/// the same shape and for the same reason.</para>
/// </summary>
internal sealed class PassthroughTestDevice(SimulatedDevice inner) : IAnalyzerDevice
{
    /// <summary>Whether a pass-through may be configured at all. True, like the real devices.</summary>
    public bool SupportsPassthrough { get; init; } = true;

    /// <summary>
    /// Whether this device rangers itself. The simulator says no, which is right for it and leaves
    /// the "hold the ranger while a pass-through plays" path unreachable — so it is a switch here.
    /// </summary>
    public bool HasInputAutoRanging { get; init; }

    /// <summary>Its own ranging flag, so the hold and the hand-back can both be observed.</summary>
    public bool AutoRangeEnabled { get; set; } = true;

    /// <summary>Non-null for a composite bench, whose generator runs at its own rate.</summary>
    public double? GeneratorSampleRateHz { get; init; }

    public IStimulusSource? StimulusSource
    {
        get => inner.StimulusSource;
        set => inner.StimulusSource = value;
    }

    public DeviceCapabilities Capabilities => inner.Capabilities;

    public double InputRangeDbv => inner.InputRangeDbv;

    public long DroppedRxChunks => inner.DroppedRxChunks;

    public long DroppedBlocks => inner.DroppedBlocks;

    public bool AutoRangeStepDownEnabled { get; set; } = true;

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

    public Task SetInputRangeAsync(double dbv, CancellationToken ct) => inner.SetInputRangeAsync(dbv, ct);

    public Task SetOutputRangeAsync(double dbv, CancellationToken ct) => inner.SetOutputRangeAsync(dbv, ct);

    public Task ConfigureGeneratorAsync(GeneratorConfig config, CancellationToken ct) =>
        inner.ConfigureGeneratorAsync(config, ct);

    public Task StopAsync() => inner.StopAsync();

    public IAsyncEnumerable<PcmBlock> StreamAsync(AcquisitionConfig config, CancellationToken ct) =>
        inner.StreamAsync(config, ct);
}
