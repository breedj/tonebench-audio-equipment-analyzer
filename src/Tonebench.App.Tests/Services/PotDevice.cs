using System.Runtime.CompilerServices;
using Tonebench.Device;
using Tonebench.Device.Simulation;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// A stereo volume control the test turns: each input is scaled by its own gang's gain, set in dB
/// and read once per block, so a change lands on a block boundary — or, with <see cref="RampDbPerSecond"/>,
/// both gangs move a little every block, the way a hand turns a shaft. The simulator's own
/// <see cref="SimulatedPotentiometer"/> follows a fixed schedule; this one is driven by the test,
/// which is what a test of a refusal or a reference needs.
///
/// <para><b>It scales the simulator's noise along with the tone</b>, being applied to the samples
/// the simulator has already finished, so turning it down keeps full volume's signal-to-noise ratio
/// however far it goes. A test about the floor uses the simulator's own pot, which adds its noise
/// after the pot as an amplifier does.</para>
/// </summary>
internal sealed class PotDevice(SimulatedDevice inner) : IAnalyzerDevice
{
    private double _leftDb;
    private double _rightDb;

    /// <summary>The left gang's gain, dB.</summary>
    public double LeftDb
    {
        get => Volatile.Read(ref _leftDb);
        set => Volatile.Write(ref _leftDb, value);
    }

    /// <summary>The right gang's gain, dB.</summary>
    public double RightDb
    {
        get => Volatile.Read(ref _rightDb);
        set => Volatile.Write(ref _rightDb, value);
    }

    /// <summary>When non-zero, both gangs move by this many dB a second, block by block.</summary>
    public double RampDbPerSecond { get; set; }

    public DeviceCapabilities Capabilities => inner.Capabilities;

    public double InputRangeDbv => inner.InputRangeDbv;

    public long DroppedRxChunks => inner.DroppedRxChunks;

    public long DroppedBlocks => inner.DroppedBlocks;

    public bool AutoRangeEnabled { get; set; } = true;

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

    public Task ConfigureGeneratorAsync(GeneratorConfig config, CancellationToken ct) => inner.ConfigureGeneratorAsync(config, ct);

    public Task StopAsync() => inner.StopAsync();

    public async IAsyncEnumerable<PcmBlock> StreamAsync(
        AcquisitionConfig config,
        [EnumeratorCancellation] CancellationToken ct)
    {
        await foreach (var block in inner.StreamAsync(config, ct).WithCancellation(ct))
        {
            double ramp = RampDbPerSecond * (block.SampleCount / block.ChannelCount) / config.SampleRateHz;
            if (ramp != 0.0)
            {
                LeftDb += ramp;
                RightDb += ramp;
            }

            float left = (float)Math.Pow(10.0, LeftDb / 20.0);
            float right = (float)Math.Pow(10.0, RightDb / 20.0);
            for (int i = 0; i + 1 < block.SampleCount; i += block.ChannelCount)
            {
                block.Samples[i] *= left;
                if (block.ChannelCount > 1)
                    block.Samples[i + 1] *= right;
            }

            yield return block;
        }
    }
}
