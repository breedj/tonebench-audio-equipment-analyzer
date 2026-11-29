using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The pass-through where it meets the session: what gets attached, what gets handed back, what is
/// refused, and the two things that must not happen — autoranging stepping under a signal path, and
/// a source outliving the stream whose audio it holds.
/// </summary>
public class PassthroughStimulusTests
{
    private const double SampleRateHz = 48_000.0;

    private static async Task<DeviceSessionService> ConnectedSessionAsync(IAnalyzerDevice? device = null)
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(
            device ?? new SimulatedDevice(), pipeline, new CaptureDelaySetting(),
            NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return session;
    }

    private static ChannelGeneratorConfig Passthrough(double gainDb = 0.0, bool enabled = true) =>
        new(enabled, [])
        {
            Kind = GeneratorKind.Passthrough,
            Passthrough = new PassthroughSettings { GainDb = gainDb },
        };

    private static GeneratorConfig OnLeft(double gainDb = 0.0, bool enabled = true) =>
        new(Passthrough(gainDb, enabled), ChannelGeneratorConfig.Off) { SnapToBin = false };

    private static AcquisitionConfig Stream(double rateHz = SampleRateHz) =>
        new(rateHz, 2, 4096);

    // -------------------------------------------------------------- attach and detach

    [Fact]
    public async Task ConfiguringAPassthrough_AttachesASourceAndSaysSo()
    {
        var session = await ConnectedSessionAsync();

        await session.ConfigureGeneratorAsync(OnLeft(), CancellationToken.None, Stream());

        var status = session.GetStatus();
        Assert.True(status.PassthroughActive);
        Assert.Equal(GeneratorKind.Passthrough, status.GeneratorLeft.Kind);
    }

    [Fact]
    public async Task SilencingTheGenerator_DetachesIt()
    {
        var session = await ConnectedSessionAsync();
        await session.ConfigureGeneratorAsync(OnLeft(), CancellationToken.None, Stream());
        Assert.True(session.GetStatus().PassthroughActive);

        await session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None, Stream());

        Assert.False(session.GetStatus().PassthroughActive);
    }

    /// <summary>
    /// A channel left on the kind but disabled plays nothing, so nothing is attached — which is
    /// also what keeps Stop from leaving a live source on the DAC.
    /// </summary>
    [Fact]
    public async Task ADisabledPassthrough_AttachesNothing()
    {
        var session = await ConnectedSessionAsync();

        await session.ConfigureGeneratorAsync(OnLeft(enabled: false), CancellationToken.None, Stream());

        Assert.False(session.GetStatus().PassthroughActive);
    }

    /// <summary>
    /// The gain reaches the status, which is what the panel reads back — and 0 dB is reported as
    /// 0 dB rather than as an absent block.
    /// </summary>
    [Theory]
    [InlineData(0.0)]
    [InlineData(6.0)]
    [InlineData(-12.5)]
    public async Task TheGainIsReportedBack(double gainDb)
    {
        var session = await ConnectedSessionAsync();

        await session.ConfigureGeneratorAsync(OnLeft(gainDb), CancellationToken.None, Stream());

        Assert.Equal(gainDb, session.GetStatus().GeneratorLeft.Passthrough.GainDb, 6);
    }

    // -------------------------------------------------------------- the output range

    /// <summary>
    /// The range is derived from the input range's full scale times the chain's peak gain, not from
    /// the generator configuration — which holds no level for this kind at all. At the simulator's
    /// 12 dBV input range the input peaks at 5.64 V, so unity already needs the top rung.
    /// </summary>
    [Fact]
    public async Task TheOutputRangeIsDerivedFromTheInputRangeRatherThanFromTheConfig()
    {
        var session = await ConnectedSessionAsync();
        await session.SetInputRangeAsync(0.0, CancellationToken.None);

        await session.ConfigureGeneratorAsync(OnLeft(), CancellationToken.None, Stream());

        // 0 dBV input range is 1.414 V peak; x1.2589 of headroom needs 1.78 V, which is the 8 dBV
        // rung (3.548 V) rather than the -2 dBV one (1.122 V).
        Assert.Equal(8.0, session.OutputRangeDbv);
    }

    /// <summary>
    /// A chain with gain widens the range before the first sample, which is the whole reason
    /// <see cref="FilterChainSpec.PeakGainDb"/> exists: a resonance discovered by clipping is an
    /// audible fault on a signal path.
    /// </summary>
    [Fact]
    public async Task AChainWithGain_WidensTheRangeBeforeTheFirstSample()
    {
        var session = await ConnectedSessionAsync();
        await session.SetInputRangeAsync(0.0, CancellationToken.None);

        // Quiet enough on its own to sit on the bottom rung, so the chain is what moves it.
        await session.ConfigureGeneratorAsync(OnLeft(gainDb: -20.0), CancellationToken.None, Stream());
        double withoutChain = session.OutputRangeDbv;

        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.Peaking, 1000.0, 4.0, 18.0)]);
        await session.ConfigureGeneratorAsync(
            OnLeft(gainDb: -20.0), CancellationToken.None, Stream(),
            filter: null, passthroughFilter: new ChannelFilterSpec(chain, null));

        Assert.True(
            session.OutputRangeDbv > withoutChain,
            $"the chain's 18 dB of gain left the range at {session.OutputRangeDbv} dBV");
    }

    // -------------------------------------------------------------- the ranger

    /// <summary>
    /// Autoranging is held for the length of a pass-through and handed back afterwards. A range step
    /// is a drain and a re-prime of the DAC queue, which on a signal path is an audible gap.
    /// </summary>
    [Fact]
    public async Task AutorangingIsHeldWhileAPassthroughPlays_AndHandedBackAfterwards()
    {
        var device = Ranging();
        var session = await ConnectedSessionAsync(device);
        Assert.True(device.AutoRangeEnabled);

        await session.ConfigureGeneratorAsync(OnLeft(), CancellationToken.None, Stream());
        Assert.False(device.AutoRangeEnabled);

        await session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None, Stream());
        Assert.True(device.AutoRangeEnabled);
    }

    /// <summary>
    /// A device with no ranger of its own is left alone entirely — the simulator, whose
    /// <see cref="IAnalyzerDevice.AutoRangeEnabled"/> is not a ranger's switch.
    /// </summary>
    [Fact]
    public async Task OnADeviceWithNoRanger_NothingIsHeld()
    {
        var session = await ConnectedSessionAsync();

        await session.ConfigureGeneratorAsync(OnLeft(), CancellationToken.None, Stream());

        Assert.Null(session.AutoRangeEnabled);
    }

    // -------------------------------------------------------------- the refusals

    /// <summary>
    /// A device that cannot hand live samples to its DAC is refused the kind by name rather than
    /// playing silence, which is what a <see cref="IAnalyzerDevice.StimulusSource"/> setter that
    /// does nothing would produce.
    /// </summary>
    [Fact]
    public async Task OnADeviceThatCannotPassThrough_TheKindIsRefused()
    {
        var session = await ConnectedSessionAsync(new PassthroughTestDevice(new SimulatedDevice()) { SupportsPassthrough = false });

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(
            () => session.ConfigureGeneratorAsync(OnLeft(), CancellationToken.None, Stream()));

        Assert.Contains("pass-through", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Silencing the generator on such a device still succeeds, which is not optional: Stop and
    /// every measurement switch disable both channels unconditionally and must never fail.
    /// </summary>
    [Fact]
    public async Task OnADeviceThatCannotPassThrough_SilencingStillSucceeds()
    {
        var session = await ConnectedSessionAsync(new PassthroughTestDevice(new SimulatedDevice()) { SupportsPassthrough = false });

        await session.ConfigureGeneratorAsync(
            OnLeft(enabled: false), CancellationToken.None, Stream());

        Assert.False(session.GetStatus().PassthroughActive);
    }

    // -------------------------------------------------------------- what is stored

    /// <summary>
    /// The chain is kept beside the request so a save records it, and kept after the generator is
    /// silenced — a chain that vanished on Stop would be lost by the very gesture that precedes a
    /// save.
    /// </summary>
    [Fact]
    public async Task ThePassthroughChainIsKeptForTheSave_EvenAfterSilencing()
    {
        var session = await ConnectedSessionAsync();
        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 2000.0)]);

        await session.ConfigureGeneratorAsync(
            OnLeft(), CancellationToken.None, Stream(),
            filter: null, passthroughFilter: new ChannelFilterSpec(chain, null));

        Assert.NotNull(session.PassthroughFilter?.Left);

        await session.ConfigureGeneratorAsync(
            GeneratorConfig.Off, CancellationToken.None, Stream(),
            filter: null, passthroughFilter: new ChannelFilterSpec(chain, null));

        Assert.NotNull(session.PassthroughFilter?.Left);
    }

    /// <summary>
    /// The generator position's chain is <b>not</b> applied to a live source, and asking for one
    /// does not refuse the configure: the generic table path would reach "this stimulus has no
    /// repeat", which would make it impossible to stop the analyzer with a chain staged.
    /// </summary>
    [Fact]
    public async Task AGeneratorChainStagedOverAPassthrough_IsIgnoredRatherThanRefused()
    {
        var session = await ConnectedSessionAsync();
        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 2000.0)]);

        await session.ConfigureGeneratorAsync(
            OnLeft(), CancellationToken.None, Stream(),
            filter: new ChannelFilterSpec(chain, null));

        Assert.True(session.GetStatus().PassthroughActive);
    }

    // -------------------------------------------------------------- the rate pairing

    /// <summary>
    /// One frame in, one frame out — so the generator and the capture have to run at the same rate,
    /// which is stricter than the integer-ratio rule a periodic stimulus needs. A 4:1 pairing would
    /// transpose the audio two octaves and run it out four times as fast.
    /// </summary>
    [Fact]
    public async Task OnABenchWhoseTwoRatesDiffer_ThePassthroughIsRefusedByItsOwnMessage()
    {
        var session = await ConnectedSessionAsync(new PassthroughTestDevice(new SimulatedDevice()) { GeneratorSampleRateHz = 192_000.0 });

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(
            () => session.ConfigureGeneratorAsync(OnLeft(), CancellationToken.None, Stream(48_000.0)));

        Assert.Contains("same rate", ex.Message, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("integer ratio", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>A device with a ranger of its own, so the hold can be observed.</summary>
    private static PassthroughTestDevice Ranging() =>
        new(new SimulatedDevice()) { HasInputAutoRanging = true };
}
