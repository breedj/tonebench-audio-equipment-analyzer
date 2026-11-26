using System.Text.Json;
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
/// The generator's filter where it meets the stimulus: the two ways a chain is applied, the one it
/// is refused, and the three things that must <b>not</b> happen — a measurement running filtered, a
/// silenced channel failing to silence, and the output range reading the unfiltered peak.
/// </summary>
public class StimulusFilterTests
{
    private const double Rate = 48_000.0;

    private static FilterChainSpec Chain(params FilterBlockSpec[] blocks) => new(blocks);

    private static ChannelGeneratorConfig Tone(double freqHz = 1000.0, double dbv = -10.0) =>
        new(true, [new GeneratorTone(freqHz, dbv)]);

    private static ChannelGeneratorConfig Square(double freqHz = 1000.0, double dbv = -10.0) =>
        new(true, [])
        {
            Kind = GeneratorKind.Square,
            Wave = new PeriodicWaveSettings { FrequencyHz = freqHz, LevelDbv = dbv, DutyPercent = 50.0 },
        };

    // ---------------------------------------------------------------- the closed-form path ----

    [Fact]
    public void AToneIsScaledAndShiftedByTheChainsOwnResponseAtItsFrequency()
    {
        // The closed form stated as what it is: |H| in dB added to the level, arg H added to the
        // phase. Exact -- no table, no sample computed, and no resolution to lose.
        var chain = Chain(new FilterBlockSpec(FilterKind.Peaking, 1000.0, Q: 2.0, GainDb: 6.0));
        var filtered = StimulusFilter.ApplyChannel(Tone(1000.0, -10.0), chain, Rate);

        var expected = Biquad.GainAt(chain.Sections(Rate), 1000.0, Rate);
        var tone = Assert.Single(filtered.Tones);
        Assert.Equal(-10.0 + (20.0 * Math.Log10(expected.Gain)), tone.AmplitudeDbv, 9);
        Assert.Equal(expected.PhaseRad, tone.PhaseRad, 12);
        Assert.Null(filtered.FilteredTable);

        // And at its own centre a peaking block reaches exactly its gain, so this is +6 dB.
        Assert.Equal(-4.0, tone.AmplitudeDbv, 6);
    }

    [Fact]
    public void AToneTheChainRemovesIsDroppedFromTheList_NotLeftAtALevelNothingCanHear()
    {
        // Tones is the EFFECTIVE list -- what the scope's stimulus trigger, the Gen tile and the
        // status readout all read as the lines being played. A notch sitting on a tone has to take
        // that line off the list rather than quote it at -240 dBV: there is nothing left to play
        // and nothing left to name.
        var chain = Chain(new FilterBlockSpec(FilterKind.Notch, 1000.0, Q: 4.0));
        var channel = new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -10.0), new GeneratorTone(3000.0, -10.0)]);

        var filtered = StimulusFilter.ApplyChannel(channel, chain, Rate);

        var survivor = Assert.Single(filtered.Tones);
        Assert.Equal(3000.0, survivor.FrequencyHz);
    }

    [Fact]
    public void ADcLevelTakesTheSignedResponseAtZeroHertz_SoAHighPassRemovesIt()
    {
        var channel = new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.DcLevel, Dc = new DcLevelSettings { Volts = 0.4 } };

        // A high-pass is zero at DC, which is the whole of what it is for.
        var removed = StimulusFilter.ApplyChannel(channel, Chain(new FilterBlockSpec(FilterKind.HighPass, 50.0)), Rate);
        Assert.Equal(0.0, removed.Dc!.Volts, 9);

        // A peaking block at 1 kHz leaves DC alone to within its own skirt.
        var kept = StimulusFilter.ApplyChannel(channel, Chain(new FilterBlockSpec(FilterKind.Peaking, 1000.0, Q: 4.0, GainDb: 6.0)), Rate);
        Assert.Equal(0.4, kept.Dc!.Volts, 3);

        // And a low-pass passes it entirely.
        var passed = StimulusFilter.ApplyChannel(channel, Chain(new FilterBlockSpec(FilterKind.LowPass, 2000.0)), Rate);
        Assert.Equal(0.4, passed.Dc!.Volts, 9);
    }

    [Fact]
    public void AMultitoneCombIsFilteredToneByTone()
    {
        var comb = new ChannelGeneratorConfig(true, [.. Enumerable.Range(1, 8).Select(i => new GeneratorTone(i * 500.0, -26.0))])
        {
            Kind = GeneratorKind.Multitone,
        };
        var chain = Chain(new FilterBlockSpec(FilterKind.LowPass, 1500.0, Order: 4));

        var filtered = StimulusFilter.ApplyChannel(comb, chain, Rate);

        Assert.Equal(comb.Tones.Count, filtered.Tones.Count);
        var sections = chain.Sections(Rate);
        foreach (var tone in filtered.Tones)
        {
            double gainDb = Biquad.ResponseAt(sections, tone.FrequencyHz, Rate).MagnitudeDb;
            Assert.Equal(-26.0 + gainDb, tone.AmplitudeDbv, 9);
        }
    }

    // --------------------------------------------------------------------- the table path ----

    [Fact]
    public void APeriodicShapeGetsATableOfExactlyOnePeriod_AndTheKindUnderneathIsLeftIntact()
    {
        var channel = Square(1000.0);
        var filtered = StimulusFilter.ApplyChannel(channel, Chain(new FilterBlockSpec(FilterKind.LowPass, 3000.0, Order: 4)), Rate);

        Assert.NotNull(filtered.FilteredTable);
        var table = filtered.FilteredTable!;
        Assert.Equal(PeriodicWave.PeriodFrames(1000.0, Rate), table.Frames);
        Assert.Equal(Rate, table.SampleRateHz);

        // The kind and its settings survive, so everything that reads what the stimulus IS goes on
        // answering: status, the stimulus trigger, the Gen tile, the Save path.
        Assert.Equal(GeneratorKind.Square, filtered.Kind);
        Assert.Equal(1000.0, filtered.Wave!.FrequencyHz);
    }

    [Fact]
    public void TheReportedFundamentalFollowsTheFilterToo()
    {
        // For a wave kind the tone list is a derived READING of the stimulus -- ResolveWaves writes
        // it so that what the device synthesizes from and what status reports are one number -- so
        // a filter has to move it. Found by running it: a 1 kHz square under a 300 Hz low-pass went
        // on reporting its unfiltered fundamental while playing one some 20 dB below.
        var channel = Square(1000.0, dbv: 0.0) with
        {
            Tones = [new GeneratorTone(1000.0, PeriodicWave.FundamentalDbv(GeneratorKind.Square, 0.0, 48, 24))],
        };
        var chain = Chain(new FilterBlockSpec(FilterKind.LowPass, 300.0, Order: 4));

        var filtered = StimulusFilter.ApplyChannel(channel, chain, Rate);

        double gainDb = Biquad.ResponseAt(chain.Sections(Rate), 1000.0, Rate).MagnitudeDb;
        Assert.Equal(channel.Tones[0].AmplitudeDbv + gainDb, Assert.Single(filtered.Tones).AmplitudeDbv, 9);
        Assert.True(gainDb < -20.0, $"a 300 Hz fourth-order low-pass should bury a 1 kHz line; got {gainDb:0.0} dB");

        // No phase on it: this list is read, not played.
        Assert.Equal(0.0, filtered.Tones[0].PhaseRad);
    }

    [Fact]
    public void TheTableIsTheStimulusFilteredCircularly_NotFilteredFromSilence()
    {
        // Stated as the property rather than as a tolerance: what is played has to be what a filter
        // that had been running for ever would be producing. A one-pass implementation differs by
        // the whole start-up transient at the front of every loop.
        var channel = Square(500.0);
        var chain = Chain(new FilterBlockSpec(FilterKind.LowPass, 2000.0, Order: 2));

        var filtered = StimulusFilter.ApplyChannel(channel, chain, Rate);

        double[] expected = StimulusPeriod.Synthesize(channel, Rate)!;
        BiquadCascade.FilterPeriodic(expected, chain.Sections(Rate));

        var table = filtered.FilteredTable!;
        for (int i = 0; i < expected.Length; i++)
            Assert.Equal((float)expected[i], table.Samples[i]);
    }

    [Fact]
    public void BandLimitingASquareRaisesItsPeak_AndTheTableCarriesTheMeasuredFigure()
    {
        // Gibbs overshoot, and the reason the peak is measured rather than derived: a range taken
        // from the unfiltered level would clip the very stimulus the filter was added to clean up,
        // with nothing on screen saying so.
        var channel = Square(1000.0, dbv: 0.0);
        double unfilteredPeak = OutputRangeSelector.RequiredPeakVolts(channel, Rate);

        var filtered = StimulusFilter.ApplyChannel(channel, Chain(new FilterBlockSpec(FilterKind.LowPass, 4000.0, Order: 4)), Rate);
        double filteredPeak = OutputRangeSelector.RequiredPeakVolts(filtered, Rate);

        Assert.Equal(filtered.FilteredTable!.PeakVolts, filteredPeak, 9);
        Assert.True(
            filteredPeak > unfilteredPeak * 1.02,
            $"band-limiting a square should raise its peak; got {filteredPeak:G4} against {unfilteredPeak:G4}");
    }

    [Fact]
    public void AnAttenuatingChainBuysAQuieterRange()
    {
        var channel = Square(8000.0, dbv: 0.0);
        var filtered = StimulusFilter.ApplyChannel(channel, Chain(new FilterBlockSpec(FilterKind.LowPass, 300.0, Order: 4)), Rate);

        Assert.True(
            OutputRangeSelector.RequiredPeakVolts(filtered, Rate)
                < OutputRangeSelector.RequiredPeakVolts(channel, Rate) * 0.5);
    }

    [Theory]
    [InlineData(GeneratorKind.EchoChirp)]
    [InlineData(GeneratorKind.Square)]
    [InlineData(GeneratorKind.Triangle)]
    [InlineData(GeneratorKind.Sawtooth)]
    [InlineData(GeneratorKind.Pulse)]
    [InlineData(GeneratorKind.ToneBurst)]
    public void EveryPeriodicStimulusCanBeFiltered(GeneratorKind kind)
    {
        var channel = new ChannelGeneratorConfig(true, [])
        {
            Kind = kind,
            Wave = new PeriodicWaveSettings { FrequencyHz = 1000.0, LevelDbv = -10.0, DutyPercent = 25.0 },
            Chirp = new EchoChirpSettings { StartFrequencyHz = 20.0, EndFrequencyHz = 20000.0, RepeatFrames = 8192, AmplitudeDbv = -10.0 },
            Burst = new ToneBurstSettings { FrequencyHz = 1000.0, LevelDbv = -10.0, CyclesOn = 3, CyclesOff = 7 },
        };

        var filtered = StimulusFilter.ApplyChannel(channel, Chain(new FilterBlockSpec(FilterKind.LowPass, 3000.0)), Rate);

        Assert.NotNull(filtered.FilteredTable);
        Assert.True(filtered.FilteredTable!.Frames > 1);
    }

    [Fact]
    public void APeriodicNoiseSequenceCanBeFiltered_AndAContinuousOneIsRefusedByName()
    {
        var periodic = new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.PinkNoise,
            Noise = new WhiteNoiseSettings { LevelDbv = -20.0, PeriodFrames = 8192 },
        };
        Assert.NotNull(StimulusFilter.ApplyChannel(periodic, Chain(new FilterBlockSpec(FilterKind.LowPass, 3000.0)), Rate).FilteredTable);

        var continuous = periodic with { Noise = new WhiteNoiseSettings { LevelDbv = -20.0 } };
        var refusal = Assert.Throws<InvalidOperationException>(
            () => StimulusFilter.ApplyChannel(continuous, Chain(new FilterBlockSpec(FilterKind.LowPass, 3000.0)), Rate));
        Assert.Equal(StimulusFilter.ContinuousNoiseRefusal, refusal.Message);

        var white = continuous with { Kind = GeneratorKind.WhiteNoise };
        Assert.Throws<InvalidOperationException>(
            () => StimulusFilter.ApplyChannel(white, Chain(new FilterBlockSpec(FilterKind.LowPass, 3000.0)), Rate));
    }

    // ------------------------------------------------------------------------ the refusals ----

    [Fact]
    public void ACornerThisRateCannotRealiseIsRefusedByName_RatherThanDoingNothing()
    {
        // Biquad.Sections answers an empty cascade above 0.45 fs, and an empty cascade is unity --
        // so without this the block would sit in the chain, draw on the editor's curve, and pass
        // the signal through untouched. Reachable by dropping the sample rate under a chain that
        // was composed at a higher one.
        var chain = Chain(new FilterBlockSpec(FilterKind.LowPass, 30_000.0));
        var refusal = Assert.Throws<InvalidOperationException>(() => StimulusFilter.ApplyChannel(Tone(), chain, Rate));
        Assert.Contains("30000", refusal.Message, StringComparison.Ordinal);
        Assert.Contains("21.6 kHz", refusal.Message, StringComparison.Ordinal);

        // The same block at a rate that can carry it is fine, and bypassed it is fine anywhere.
        Assert.NotNull(StimulusFilter.ApplyChannel(Tone(), chain, 192_000.0));
        var bypassed = Chain(new FilterBlockSpec(FilterKind.LowPass, 30_000.0, Bypassed: true));
        Assert.Equal(Tone().Tones.Count, StimulusFilter.ApplyChannel(Tone(), bypassed, Rate).Tones.Count);
    }

    [Fact]
    public void ASilencedChannelIsNeverFiltered_WhateverTheChainWouldDo()
    {
        // Stop and every measurement switch disable both channels unconditionally and must never
        // fail. A chain that cannot be applied -- an unrealisable corner, a continuous noise
        // stimulus -- would otherwise make it impossible to stop the analyzer.
        var silenced = Square() with { Enabled = false };
        var impossible = Chain(new FilterBlockSpec(FilterKind.LowPass, 30_000.0));

        var filtered = StimulusFilter.ApplyChannel(silenced, impossible, Rate);
        Assert.Null(filtered.FilteredTable);

        var off = new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.Off };
        Assert.Null(StimulusFilter.ApplyChannel(off, impossible, Rate).FilteredTable);
    }

    [Fact]
    public void AnEmptyOrBypassedChainLeavesEverythingExactlyWhereItWas()
    {
        var channel = Square();
        foreach (var chain in new FilterChainSpec?[]
        {
            null,
            FilterChainSpec.None,
            new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 1000.0)], Bypassed: true),
            new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 1000.0, Bypassed: true)]),
        })
        {
            var filtered = StimulusFilter.ApplyChannel(channel, chain, Rate);
            Assert.Same(channel, filtered);
        }
    }

    [Fact]
    public void ApplyingNothingToAPreviouslyFilteredConfigClearsTheTable()
    {
        // A chain switched off has to stop being played. The config carried into a configure may be
        // one a previous configure filtered, so "no chain" means clear rather than leave.
        var filtered = StimulusFilter.ApplyChannel(Square(), Chain(new FilterBlockSpec(FilterKind.LowPass, 3000.0)), Rate);
        Assert.NotNull(filtered.FilteredTable);

        var config = new GeneratorConfig(filtered, filtered);
        Assert.Null(StimulusFilter.Apply(config, null, Rate).Left.FilteredTable);
        Assert.Null(StimulusFilter.Apply(config, new ChannelFilterSpec(null, null), Rate).Right.FilteredTable);
    }

    // --------------------------------------------------------------- the session's boundary ----

    [Fact]
    public async Task ARunnersGeneratorIsUnfiltered_BecauseItNeverPassesAChain()
    {
        // The boundary, stated as what it is rather than as a bypass somebody has to remember:
        // ConfigureGeneratorAsync's filter parameter defaults to null, so every runner's call is
        // unfiltered by construction. An output-referred level probe that read a filtered level
        // would drive the DUT harder than asked, and a filtered chirp deconvolved against an
        // unfiltered reference would report the filter as DUT response.
        var session = await ConnectedSessionAsync();

        var chain = Chain(new FilterBlockSpec(FilterKind.LowPass, 2000.0, Order: 4));
        await session.ConfigureGeneratorAsync(
            new GeneratorConfig(Square(), ChannelGeneratorConfig.Off),
            CancellationToken.None,
            filter: new ChannelFilterSpec(chain, null));
        Assert.NotNull(session.EffectiveGeneratorConfig.Left.FilteredTable);

        // What a runner does: the same call, with no chain.
        await session.ConfigureGeneratorAsync(
            new GeneratorConfig(Square(), ChannelGeneratorConfig.Off), CancellationToken.None);
        Assert.Null(session.EffectiveGeneratorConfig.Left.FilteredTable);
        Assert.Null(session.GeneratorFilter);
    }

    [Fact]
    public async Task AFilteredToneReachesTheDeviceScaledAndShifted()
    {
        // The rate is pinned through the stream hint rather than left to the session's default,
        // because the gain depends on it: the bilinear transform warps, so the same block is a
        // (slightly) different filter at 48 and 192 kS/s. A test that assumed the wrong one here
        // passed by luck, the two answers at 1 kHz being 1e-7 dB apart.
        var session = await ConnectedSessionAsync();
        var chain = Chain(new FilterBlockSpec(FilterKind.Peaking, 1000.0, Q: 2.0, GainDb: -12.0));

        await session.ConfigureGeneratorAsync(
            new GeneratorConfig(Tone(1000.0, -6.0), ChannelGeneratorConfig.Off),
            CancellationToken.None,
            new AcquisitionConfig(Rate, 2, 4096),
            new ChannelFilterSpec(chain, null));

        var tone = Assert.Single(session.EffectiveGeneratorConfig.Left.Tones);

        // Snapped to a coherent bin first, and then filtered -- so the gain applied is the one at
        // the frequency that is really played, not at the one that was asked for.
        Assert.NotEqual(1000.0, tone.FrequencyHz);

        var expected = Biquad.GainAt(chain.Sections(Rate), tone.FrequencyHz, Rate);
        Assert.Equal(-6.0 + (20.0 * Math.Log10(expected.Gain)), tone.AmplitudeDbv, 9);
        Assert.Equal(expected.PhaseRad, tone.PhaseRad, 12);

        // And it really is about 12 dB down, which is what the block says it does.
        Assert.Equal(-18.0, tone.AmplitudeDbv, 3);
    }

    // ------------------------------------------------------------------------ the wire ----

    /// <summary>
    /// The two terminal positions survive the wire, and an absent one stays absent.
    ///
    /// <para>Null is a real state and the ordinary one: a terminal nobody has dragged is
    /// <b>derived</b> from the blocks’ extent on the canvas, so it follows the patch as it grows.
    /// Mapping an absent position to the origin would pin both terminals on top of the first block
    /// the day somebody opened a patch stored before they were draggable.</para>
    /// </summary>
    [Fact]
    public void TheTerminalPositions_SurviveTheWire_AndAnAbsentOneStaysAbsent()
    {
        Assert.True(GeneratorEndpoints.TryMapFilter(Request(), "Left channel", out var plain, out _));
        Assert.Null(plain!.SourceAt);
        Assert.Null(plain.SinkAt);

        var placed = Request() with
        {
            SourceAt = new FilterNodeLayoutRequest(-220.0, 64.0),
            SinkAt = new FilterNodeLayoutRequest(880.0, 64.0),
        };
        Assert.True(GeneratorEndpoints.TryMapFilter(placed, "Left channel", out var mapped, out _));
        Assert.Equal(new FilterNodeLayout(-220.0, 64.0), mapped!.SourceAt);
        Assert.Equal(new FilterNodeLayout(880.0, 64.0), mapped.SinkAt);

        // A coordinate that is not a number reads as the origin rather than refusing the patch: a
        // position is not part of the filter, and a chain that would not open because a node was
        // somewhere silly is the worse answer.
        var silly = Request() with { SourceAt = new FilterNodeLayoutRequest(double.NaN, 64.0) };
        Assert.True(GeneratorEndpoints.TryMapFilter(silly, "Left channel", out var held, out _));
        Assert.Equal(new FilterNodeLayout(0.0, 64.0), held!.SourceAt);
    }

    [Fact]
    public void TheWireMappingRefusesWhatWouldBeAFilterRatherThanAnError()
    {
        // Every bound here produces a filter rather than an exception if it is not checked: a Q of
        // zero fills the coefficients with NaN (which reaches the DAC as silence), and an order of
        // zero gives a cascade with no sections (which is unity -- a block on screen doing nothing).
        Assert.False(GeneratorEndpoints.TryMapFilter(Request(q: 0.0), "Left channel", out _, out string error));
        Assert.Contains("Q must be", error, StringComparison.Ordinal);

        Assert.False(GeneratorEndpoints.TryMapFilter(Request(order: 0), "Left channel", out _, out error));
        Assert.Contains("order must be", error, StringComparison.Ordinal);

        Assert.False(GeneratorEndpoints.TryMapFilter(Request(freqHz: 0.0), "Left channel", out _, out error));
        Assert.Contains("frequency must be", error, StringComparison.Ordinal);

        Assert.False(GeneratorEndpoints.TryMapFilter(Request(gainDb: 99.0), "Left channel", out _, out error));
        Assert.Contains("gain must be", error, StringComparison.Ordinal);

        Assert.False(GeneratorEndpoints.TryMapFilter(Request(kind: "bandpass"), "Left channel", out _, out error));
        Assert.Contains("Left channel, filter block 1", error, StringComparison.Ordinal);

        Assert.True(GeneratorEndpoints.TryMapFilter(Request(), "Left channel", out var chain, out _));
        Assert.Equal(FilterKind.Notch, Assert.Single(chain!.Blocks).Kind);
    }

    [Fact]
    public void AnAbsentOrEmptyChainMapsToNothingAtAll()
    {
        Assert.True(GeneratorEndpoints.TryMapFilter(null, "Left channel", out var none, out _));
        Assert.Null(none);
        Assert.True(GeneratorEndpoints.TryMapFilter(new FilterChainRequest(), "Left channel", out none, out _));
        Assert.Null(none);
    }

    [Fact]
    public void AChainRoundTripsThroughParamsJsonUnderTheAppsOwnSerializer()
    {
        // Through the app's options rather than a bare JsonSerializer, which is the one that
        // matters: params_json is written with the source-generated context, and an enum it has no
        // converter for comes back as a default -- the trap StoredWaveformFacts already paid for.
        var contextType = typeof(FrequencyResponseStartRequest).Assembly
            .GetTypes()
            .Single(t => t.Name == "AppJsonContext");
        var context = (System.Text.Json.Serialization.JsonSerializerContext)contextType
            .GetProperty("Default", System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Static)!
            .GetValue(null)!;
        var options = new JsonSerializerOptions { TypeInfoResolver = context };
        var chain = new FilterChainSpec(
            [
                new FilterBlockSpec(FilterKind.HighPass, 30.0, Order: 3),
                new FilterBlockSpec(FilterKind.Notch, 50.0, Q: 12.0, Bypassed: true),
            ],
            Bypassed: false);

        string json = JsonSerializer.Serialize(new ChannelFilterSpec(chain, null), options);
        Assert.Contains("HighPass", json, StringComparison.Ordinal);

        var back = JsonSerializer.Deserialize<ChannelFilterSpec>(json, options);
        Assert.NotNull(back);
        Assert.Null(back!.Right);
        Assert.Equal(2, back.Left!.Blocks.Count);
        Assert.Equal(FilterKind.HighPass, back.Left.Blocks[0].Kind);
        Assert.Equal(3, back.Left.Blocks[0].Order);
        Assert.Equal(FilterKind.Notch, back.Left.Blocks[1].Kind);
        Assert.Equal(12.0, back.Left.Blocks[1].Q);
        Assert.True(back.Left.Blocks[1].Bypassed);

        // And on the parameters record it belongs to, which is how it is really stored.
        var parameters = Minimal() with { GeneratorFilter = new ChannelFilterSpec(chain, null) };
        var restored = JsonSerializer.Deserialize<FftSpectrumParameters>(
            JsonSerializer.Serialize(parameters, options), options);
        Assert.Equal(FilterKind.HighPass, restored!.GeneratorFilter!.Left!.Blocks[0].Kind);

        // A document written before this existed reads back as no filter, which is what it was.
        var older = JsonSerializer.Deserialize<FftSpectrumParameters>(
            JsonSerializer.Serialize(Minimal(), options), options);
        Assert.Null(older!.GeneratorFilter);
    }

    private static FilterChainRequest Request(
        string kind = "Notch",
        double freqHz = 50.0,
        double q = 8.0,
        double gainDb = 0.0,
        int order = 2) =>
        new([new FilterBlockRequest(kind, freqHz, q, gainDb, order)]);


    /// <summary>
    /// A level and a delay across the wire, and the two refusals a non-shape block can produce.
    ///
    /// <para>Both kinds leave <c>FrequencyHz</c> at zero, which the frequency check reads as a
    /// block nobody filled in — so each needs an arm of its own above it, and getting that wrong
    /// refuses a legal block by a message about hertz it does not have.</para>
    /// </summary>
    [Fact]
    public void ALevelAndADelay_CrossTheWireWithTheFieldsOnlyTheyRead()
    {
        var level = new FilterChainRequest(
            [new FilterBlockRequest("gain", 0.0, GainDb: -6.0, Invert: true)]);
        Assert.True(GeneratorEndpoints.TryMapFilter(level, "Left channel", out var mappedLevel, out _));
        Assert.Equal(-6.0, mappedLevel!.Blocks[0].GainDb);
        Assert.True(mappedLevel.Blocks[0].Invert);

        // 0 dB and not inverting is a block somebody turned back to flat, not an error -- the same
        // state a flat equaliser band is in, and the one case the frequency check would have
        // refused if this kind had no arm of its own.
        var flat = new FilterChainRequest([new FilterBlockRequest("gain", 0.0)]);
        Assert.True(GeneratorEndpoints.TryMapFilter(flat, "Left channel", out _, out _));

        var delay = new FilterChainRequest(
            [new FilterBlockRequest("delay", 0.0, DelaySeconds: 0.0025)]);
        Assert.True(GeneratorEndpoints.TryMapFilter(delay, "Left channel", out var mappedDelay, out _));
        Assert.Equal(0.0025, mappedDelay!.Blocks[0].DelaySeconds);
    }

    [Fact]
    public void ADelayOfNothing_IsRefusedRatherThanReadAsUnity()
    {
        // The frequency check's own rule one field along: a delay of zero is indistinguishable from
        // a field nobody filled in, and what either produces is a block sitting in the patch doing
        // nothing -- the worst answer available.
        foreach (double asked in new[] { 0.0, -0.001, double.NaN })
        {
            var request = new FilterChainRequest(
                [new FilterBlockRequest("delay", 0.0, DelaySeconds: asked)]);
            Assert.False(GeneratorEndpoints.TryMapFilter(request, "Left channel", out _, out string error));
            Assert.Contains("delay must be a positive", error, StringComparison.Ordinal);
        }

        var tooLong = new FilterChainRequest(
            [new FilterBlockRequest("delay", 0.0, DelaySeconds: 1.0)]);
        Assert.False(GeneratorEndpoints.TryMapFilter(tooLong, "Left channel", out _, out string bound));
        Assert.Contains("longest delay", bound, StringComparison.Ordinal);

        var tooLoud = new FilterChainRequest(
            [new FilterBlockRequest("gain", 0.0, GainDb: 99.0)]);
        Assert.False(GeneratorEndpoints.TryMapFilter(tooLoud, "Left channel", out _, out string level));
        Assert.Contains("level must be between", level, StringComparison.Ordinal);
    }

    /// <summary>
    /// A delay this rate cannot place is refused where it reaches the stimulus, which is the one
    /// validation that cannot live at the endpoint — the floor is half a sample and a request may
    /// carry no rate at all.
    ///
    /// <para>Reachable by dropping the capture rate under a patch composed at a higher one, exactly
    /// as an unrealisable corner is: 3 µs is six samples at 2 MS/s and a tenth of one at 48 kS/s.
    /// A level is the mirror case and must <i>not</i> be refused, because an empty cascade there is
    /// what was asked for rather than a block that has quietly stopped working.</para>
    /// </summary>
    [Fact]
    public void ADelayShorterThanHalfASample_IsRefusedWhereALevelAtZeroIsNot()
    {
        var chain = new FilterChainSpec(
            [new FilterBlockSpec(FilterKind.Delay, 0.0, DelaySeconds: 3e-6)]);

        var ex = Assert.Throws<InvalidOperationException>(
            () => StimulusFilter.ApplyChannel(Tone(), chain, Rate));
        Assert.Contains("less than half a sample", ex.Message, StringComparison.Ordinal);
        Assert.Contains("shortest delay this rate can carry", ex.Message, StringComparison.Ordinal);

        // The same delay at a rate that can place it goes through.
        StimulusFilter.ApplyChannel(Tone(), chain, 2_000_000.0);

        // And a level of exactly 0 dB is unity on purpose, so it is never refused.
        var flat = new FilterChainSpec([new FilterBlockSpec(FilterKind.Gain, 0.0)]);
        StimulusFilter.ApplyChannel(Tone(), flat, Rate);
    }

    /// <summary>
    /// A delay reaches a tone as a phase advance and nothing else — the closed-form path, where no
    /// sample is computed at all.
    /// </summary>
    [Fact]
    public void ADelayOnATone_IsAPhaseAdvanceAtTheSameLevel()
    {
        const double FreqHz = 1000.0;
        const double DelaySeconds = 0.00025;
        var chain = new FilterChainSpec(
            [new FilterBlockSpec(FilterKind.Delay, 0.0, DelaySeconds: DelaySeconds)]);

        var applied = StimulusFilter.ApplyChannel(Tone(FreqHz), chain, Rate);
        var tone = Assert.Single(applied.Tones);

        // The level is untouched -- a delay takes nothing away.
        Assert.Equal(-10.0, tone.AmplitudeDbv, 6);

        double expected = -2.0 * Math.PI * FreqHz * DelaySeconds;
        double wrapped = Math.Atan2(Math.Sin(expected), Math.Cos(expected));
        Assert.Equal(wrapped, Math.Atan2(Math.Sin(tone.PhaseRad), Math.Cos(tone.PhaseRad)), 6);

        // And nothing is pre-rendered: a tone list never needs a table.
        Assert.Null(applied.FilteredTable);
    }

    /// <summary>
    /// An inverting level flips a DC level's sign, which is the one path that reads the
    /// <i>signed</i> response rather than the magnitude.
    /// </summary>
    [Fact]
    public void AnInvertingLevel_FlipsADcLevel()
    {
        var chain = new FilterChainSpec(
            [new FilterBlockSpec(FilterKind.Gain, 0.0, GainDb: 0.0, Invert: true)]);

        var dc = new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.DcLevel,
            Dc = new DcLevelSettings { Volts = 0.4 },
        };

        var applied = StimulusFilter.ApplyChannel(dc, chain, Rate);
        Assert.Equal(-0.4, applied.Dc!.Volts, 9);
    }

    private static FftSpectrumParameters Minimal() => new(
        65536, WindowType.Hann, AveragingMode.Linear, 8, 20.0, 20000.0, 0.5, 12, 20.0, 8,
        true, true, Rate, 2, 4096, 0.0, -12.0, null, GeneratorConfig.Off);

    private static async Task<DeviceSessionService> ConnectedSessionAsync()
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(
            new SimulatedDevice(), pipeline, new CaptureDelaySetting(),
            NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return session;
    }
}
