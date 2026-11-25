using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// Applies a generator filter chain to a stimulus, before it ever reaches the DAC.
///
/// <para><b>Here, in the App layer, because this is the only place that can see both a
/// <see cref="ChannelGeneratorConfig"/> and <c>Tonebench.Dsp</c>'s biquads</b> — the same division
/// <c>ArbitraryWaveformLoader</c> already makes for a <c>.wav</c> file, and for the same reason:
/// the device assembly references nothing, so anything needing both layers belongs above them.</para>
///
/// <para><b>Three answers, and which one a stimulus gets is a property of the stimulus rather than
/// a policy.</b></para>
/// <list type="number">
/// <item><b>Closed form</b> — a tone list or a DC level. A filter acting on a sum of sinusoids
/// scales each by |H| and advances it by arg H, so the answer is exact and no sample is ever
/// computed. This is the cheapest and the most accurate of the three, which is a pleasant
/// coincidence rather than a design.</item>
/// <item><b>A pre-filtered table</b> — everything that repeats over a whole number of frames: the
/// chirp, the four hard-switched shapes, a tone burst, a periodic noise sequence, an arbitrary
/// waveform. One period is synthesized, filtered <i>circularly</i> and played on a loop, so the
/// transfer loop does no filtering at all.</item>
/// <item><b>Refused</b> — continuous white and pink noise, which have no repeat and so no period to
/// filter. A streaming cascade would serve them and is deliberately not built: it is the only part
/// of this that would put per-sample work in the TX path.</item>
/// </list>
///
/// <para><b>The filter's effect is not normalised away.</b> A chain that takes 6 dB out of the band
/// leaves the stimulus 6 dB quieter, and the level the user set keeps meaning "before the filter".
/// Restoring it afterwards would make the filter's own response unmeasurable through a loopback —
/// the first check anybody makes — and would silently change how hard the DUT is driven whenever a
/// block was switched on.</para>
/// </summary>
public static class StimulusFilter
{
    /// <summary>
    /// What a stimulus with no repeat is refused with. Named rather than inline because the message
    /// is the whole of what a user can act on, and because its wording is asserted by a test.
    /// </summary>
    public const string ContinuousNoiseRefusal =
        "Continuous noise cannot be filtered on the generator: it has no repeat, so there is no " +
        "period to filter. Every other stimulus can be — including the periodic noise a " +
        "measurement composes for itself.";

    /// <summary>
    /// The pair applied, channel by channel. A null or empty <paramref name="filter"/> hands the
    /// config straight back, so an unfiltered session does no work at all and is byte-identical to
    /// one built before any of this existed.
    /// </summary>
    public static GeneratorConfig Apply(
        GeneratorConfig config,
        ChannelFilterSpec? filter,
        double sampleRateHz)
    {
        ArgumentNullException.ThrowIfNull(config);

        // Even with nothing to apply the tables are cleared, not left: a chain switched off has to
        // stop being played, and the config carried here may be one a previous configure filtered.
        if (filter is null || filter.IsEmpty || sampleRateHz <= 0.0)
            return Unfiltered(config);

        return config with
        {
            Left = ApplyChannel(config.Left, filter.Left, sampleRateHz),
            Right = ApplyChannel(config.Right, filter.Right, sampleRateHz),
        };
    }

    private static GeneratorConfig Unfiltered(GeneratorConfig config) =>
        config.Left.FilteredTable is null && config.Right.FilteredTable is null
            ? config
            : config with
            {
                Left = config.Left with { FilteredTable = null },
                Right = config.Right with { FilteredTable = null },
            };

    /// <summary>One channel. Throws <see cref="InvalidOperationException"/> where the stimulus cannot be filtered.</summary>
    public static ChannelGeneratorConfig ApplyChannel(
        ChannelGeneratorConfig channel,
        FilterChainSpec? chain,
        double sampleRateHz)
    {
        ArgumentNullException.ThrowIfNull(channel);

        if (chain is null || chain.IsEmpty)
            return channel.FilteredTable is null ? channel : channel with { FilteredTable = null };

        // A silenced channel is never filtered, and that is not an optimisation: Stop and every
        // measurement switch disable both channels unconditionally and must never fail, so a chain
        // that cannot be applied would otherwise make it impossible to stop the analyzer. The same
        // rule ResolveArbitrary follows for a file that has been moved.
        if (PlaysNothing(channel))
            return channel.FilteredTable is null ? channel : channel with { FilteredTable = null };

        RequireRealisable(chain, sampleRateHz);

        // A patch whose wires form a loop has no response these sections can realise, so it is
        // unity -- the same answer FilterChainSpec.TransferAt and FilterGraphProcessor.For both
        // give one, so the curve, the filter and this agree. It cannot arrive from the app, whose
        // endpoint refuses a loop by name; this is the backstop, and it leaves the stimulus alone
        // rather than building a table that is a copy of it.
        if (chain.IsGraph && chain.TopologicalOrder() is null)
            return channel.FilteredTable is null ? channel : channel with { FilteredTable = null };

        if (StimulusPeriod.HasClosedFormFilter(channel.Kind))
            return ApplyClosedForm(channel, chain, sampleRateHz);

        return ApplyTable(channel, chain, sampleRateHz);
    }

    /// <summary>
    /// Whether this channel is silent, and so whether anything about its filter may be allowed to
    /// fail.
    ///
    /// <para><b>Public and named once because two things read it</b>: this type, which leaves a
    /// silent channel unfiltered, and <c>DeviceSessionService</c>, which must not read an impulse
    /// response's file for one. They cannot be allowed to disagree — Stop and every measurement
    /// switch disable both channels unconditionally and must never fail, so a chain whose
    /// <c>.wav</c> has been deleted would otherwise make it impossible to stop the analyzer.
    /// Measured: it was, until a test asked.</para>
    /// </summary>
    public static bool PlaysNothing(ChannelGeneratorConfig channel)
    {
        ArgumentNullException.ThrowIfNull(channel);
        return !channel.Enabled || channel.Kind == GeneratorKind.Off;
    }

    /// <summary>
    /// Refuses a live block whose corner this rate cannot realise, rather than letting it do
    /// nothing.
    ///
    /// <para><b>This is the one validation that cannot live at the endpoint</b>, because the
    /// ceiling is 0.45 of the sample rate and a request may carry no rate at all. It matters
    /// because of how <see cref="Biquad.Sections"/> fails: an unrealisable corner answers an empty
    /// cascade and an empty cascade is <i>unity</i>, so the block would sit in the chain, draw on
    /// the editor's curve and pass the signal through untouched. A filter that is quietly not
    /// there is the worst answer available.</para>
    ///
    /// <para>Reachable from the UI by dropping the sample rate under a chain that was composed at
    /// a higher one — the editor's own slider is bounded by the rate it is previewing at, so the
    /// block was legal when it was made.</para>
    /// </summary>
    private static void RequireRealisable(FilterChainSpec chain, double sampleRateHz)
    {
        foreach (var block in chain.Blocks)
        {
            if (block.Bypassed)
                continue;

            switch (block.Kind)
            {
                // A FIR is designed from the wanted response across the whole band, so it has no
                // corner to put above the ceiling -- nothing to refuse.
                case FilterKind.Response:
                    continue;

                // A loaded impulse response has no corner either, but it does have the one failure
                // this method exists to catch: taps that were never filled in read as unity, so the
                // block would sit in the chain doing nothing. Unreachable from the app -- the
                // endpoint reads the file and DeviceSessionService resolves the kernel before this
                // -- which is exactly why it is worth refusing rather than assuming.
                case FilterKind.Convolution:
                    if (block.Convolution is { Taps.Length: > 0 })
                        continue;
                    throw new InvalidOperationException(
                        "An impulse response block has no kernel loaded"
                        + (block.Convolution is { Path.Length: > 0 } c ? $": {c.Path}" : ".")
                        + " The file could not be read, so the block would pass the signal through.");

                // An equaliser has a centre per band, and a band this rate cannot carry would be
                // silently skipped. Only a band that is DOING something is worth refusing: a flat
                // one is unity whatever the rate, which is why an empty cascade is not the test.
                case FilterKind.GraphicEq when block.Equaliser is { } eq:
                {
                    for (int i = 0; i < eq.GainsDb.Count; i++)
                    {
                        if (eq.GainsDb[i] == 0.0)
                            continue;
                        if (Biquad.Sections(
                                new FilterBlockSpec(FilterKind.Peaking, eq.CentreHz(i), eq.Q, eq.GainsDb[i]),
                                sampleRateHz).Length > 0)
                        {
                            continue;
                        }

                        throw Unrealisable(eq.CentreHz(i), sampleRateHz, $"the {eq.CentreHz(i):0.#} Hz band");
                    }

                    continue;
                }

                case FilterKind.GraphicEq:
                    continue;

                // A level has no corner, and a level of exactly 0 dB really is unity -- so unlike
                // every kind the default arm covers, an empty cascade here is what was asked for
                // rather than a block that has quietly stopped working. Without this arm a gain
                // block turned back to flat would be refused with a message about 0 Hz.
                case FilterKind.Gain:
                    continue;

                // A delay has no corner either. What it does have is the same failure the default
                // arm catches, by a different route: a delay that rounds to nothing is unity. The
                // endpoint refuses a non-positive delay by name, so what is left for this to catch
                // is one shorter than half a sample at THIS rate -- reachable by dropping the
                // capture rate under a patch composed at a higher one, which is exactly the case
                // this method exists for.
                case FilterKind.Delay:
                    if (DelayStage.RealisedSecondsFor(block.DelaySeconds, sampleRateHz) > 0.0)
                        continue;
                    throw new InvalidOperationException(
                        $"A delay of {block.DelaySeconds * 1e6:0.#} µs cannot be realised at "
                        + $"{sampleRateHz / 1000.0:0.#} kS/s: it is less than half a sample, so the "
                        + $"block would pass the signal through. The shortest delay this rate can "
                        + $"carry is {1e6 / sampleRateHz:0.##} µs. Lengthen the delay, raise the "
                        + "capture rate, or bypass the block.");

                default:
                    if (Biquad.Sections(block, sampleRateHz).Length > 0)
                        continue;
                    throw Unrealisable(block.FrequencyHz, sampleRateHz, "a filter block");
            }
        }
    }

    private static InvalidOperationException Unrealisable(double freqHz, double sampleRateHz, string what) =>
        new($"{what} at {freqHz:0.##} Hz cannot be realised at " +
            $"{sampleRateHz / 1000.0:0.#} kS/s: the highest corner this rate can carry is " +
            $"{Biquad.MaxFrequencyHz(sampleRateHz) / 1000.0:0.##} kHz. Lower the frequency, " +
            "raise the capture rate, or bypass the block.");

    /// <summary>
    /// A tone list or a DC level, scaled and shifted exactly.
    ///
    /// <para><b>A tone the chain removes is dropped from the list rather than left at a level
    /// nothing can hear.</b> <see cref="ChannelGeneratorConfig.Tones"/> is the <i>effective</i>
    /// list — what the scope's stimulus trigger, the Gen tile and the status readout all read as
    /// the lines being played — so a notch sitting exactly on a tone has to take that line off the
    /// list, not quote it at −240 dBV. There is nothing left to play and nothing left to name.</para>
    /// </summary>
    private static ChannelGeneratorConfig ApplyClosedForm(
        ChannelGeneratorConfig channel,
        FilterChainSpec chain,
        double sampleRateHz)
    {
        if (channel.Kind == GeneratorKind.DcLevel)
        {
            if (channel.Dc is not { } dc)
                return channel;

            // DC needs the SIGNED response, not the magnitude: H(0) is real, and a chain that
            // inverts reads as a phase of 180 degrees rather than as a negative gain. A high-pass
            // answers 0 here, which is the right answer -- it removes DC, which is what it is for.
            var (gain, phaseRad) = chain.GainAt(0.0, sampleRateHz);
            double signed = gain * Math.Cos(phaseRad);
            return channel with { Dc = dc with { Volts = dc.Volts * signed }, FilteredTable = null };
        }

        var tones = new List<GeneratorTone>(channel.Tones.Count);
        foreach (var tone in channel.Tones)
        {
            var (gain, phaseRad) = chain.GainAt(tone.FrequencyHz, sampleRateHz);
            if (gain <= 0.0)
                continue;

            tones.Add(new GeneratorTone(
                tone.FrequencyHz,
                tone.AmplitudeDbv + (20.0 * Math.Log10(gain)),
                tone.PhaseRad + phaseRad));
        }

        return channel with { Tones = tones, FilteredTable = null };
    }

    /// <summary>
    /// Everything that repeats: one period, filtered circularly, played on a loop.
    ///
    /// <para>The peak is <b>measured</b> from the filtered samples and carried on the table, which
    /// is what keeps the output range right: band-limiting a square raises its peak, so a range
    /// derived from the unfiltered level would clip the very stimulus the filter was added to clean
    /// up. See <see cref="FilteredStimulusTable"/>.</para>
    /// </summary>
    private static ChannelGeneratorConfig ApplyTable(
        ChannelGeneratorConfig channel,
        FilterChainSpec chain,
        double sampleRateHz)
    {
        double[]? period = StimulusPeriod.Synthesize(channel, sampleRateHz)
            ?? throw new InvalidOperationException(ContinuousNoiseRefusal);

        FilterGraphProcessor.FilterPeriodic(chain, sampleRateHz, period);

        var samples = new float[period.Length];
        double peak = 0.0;
        for (int i = 0; i < period.Length; i++)
        {
            samples[i] = (float)period[i];
            peak = Math.Max(peak, Math.Abs(period[i]));
        }

        return channel with
        {
            FilteredTable = new FilteredStimulusTable(samples, peak, sampleRateHz),

            // The reported line follows the filter too. For these kinds `Tones` is not a synthesis
            // input -- the synthesizers read the settings block and ignore it -- it is a derived
            // READING of the stimulus, written by ResolveWaves so that "the figure the device
            // synthesizes from and the figure status reports are one number". A filter breaks that
            // unless the reading moves with it: measured through the running app, a 1 kHz square
            // under a 300 Hz low-pass went on reporting its unfiltered -0.906 dBV fundamental while
            // playing one some 20 dB below, which the Gen tile, the status bar and the scope's
            // trigger would all have believed.
            Tones = ScaleReportedTones(channel.Tones, chain, sampleRateHz),
        };
    }

    /// <summary>
    /// The effective tone list through the chain — amplitudes only.
    ///
    /// <para>No phase, deliberately: for a kind that gets a table this list is a <i>reading</i>
    /// rather than something that is played, so a phase on it would be a number nothing uses and
    /// something a later reader could mistake for the closed-form path. A line the chain removes
    /// is dropped, for the same reason it is dropped there.</para>
    /// </summary>
    private static IReadOnlyList<GeneratorTone> ScaleReportedTones(
        IReadOnlyList<GeneratorTone> tones,
        FilterChainSpec chain,
        double sampleRateHz)
    {
        if (tones.Count == 0)
            return tones;

        var scaled = new List<GeneratorTone>(tones.Count);
        foreach (var tone in tones)
        {
            double gain = chain.GainAt(tone.FrequencyHz, sampleRateHz).Gain;
            if (gain <= 0.0)
                continue;

            scaled.Add(tone with { AmplitudeDbv = tone.AmplitudeDbv + (20.0 * Math.Log10(gain)) });
        }

        return scaled;
    }
}
