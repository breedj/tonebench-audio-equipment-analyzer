using System.Buffers;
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
/// chirp, the four hard-switched shapes, a tone burst, a periodic noise sequence. One period is
/// synthesized, filtered <i>circularly</i> and played on a loop, so the transfer loop does no
/// filtering at all.</item>
/// <item><b>An arbitrary waveform's own table, filtered in pieces</b> — the same answer as the one
/// above by another route, because its period is not a few thousand frames but the whole file: see
/// <see cref="ApplyArbitraryTable"/>.</item>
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
    /// What an arbitrary stimulus with nothing loaded is refused with. Unreachable from the app —
    /// the endpoint refuses a path-less Arbitrary channel by name and the session loads the file
    /// before this runs — so what it guards is an in-process caller that has not resolved one.
    /// </summary>
    public const string NoWaveformRefusal =
        "No waveform is loaded, so there is nothing to filter: choose a .wav file for the " +
        "Arbitrary stimulus.";

    /// <summary>
    /// The longest period <see cref="ApplyTable"/> will synthesize and filter as one
    /// <c>double[]</c> — 8 Mi frames, which is 44 s at 192 kS/s and 175 s at 48.
    ///
    /// <para><b>A bound on the memory, and the reason an arbitrary waveform does not use that
    /// path.</b> It synthesizes one period as doubles and
    /// <see cref="FilterGraphProcessor.FilterPeriodic"/> keeps two more arrays of the same length,
    /// so this is already 200 MB on the large object heap at a stimulus change. Every kind that
    /// <i>does</i> come through there has a period bounded by an FFT size — a chirp's repeat and a
    /// periodic noise sequence's are at most 1 Mi frames — so the one kind that can reach this
    /// bound is a tone burst, whose two cycle counts run to 100 000 each.</para>
    ///
    /// <para>An arbitrary waveform's period is the file, which the loader will build out to
    /// 57.6 M frames, so it is filtered from its own table instead — in pieces, with no array
    /// larger than the one being handed back. See <see cref="ApplyArbitraryTable"/>.</para>
    /// </summary>
    public const int MaxFilterableFrames = 8 * 1024 * 1024;

    /// <summary>
    /// How many frames <see cref="ApplyArbitraryTable"/> puts through the chain per call. 64 Ki of
    /// doubles is half a megabyte, rented; the per-chunk cost is a span and a loop bound, so this
    /// is only about keeping the scratch off the large object heap.
    /// </summary>
    private const int FilterChunkFrames = 1 << 16;

    /// <summary>
    /// The pair applied, channel by channel. A null or empty <paramref name="filter"/> hands the
    /// config straight back, so an unfiltered session does no work at all and is byte-identical to
    /// one built before any of this existed.
    /// </summary>
    /// <param name="onProgress">
    /// How far a <i>long</i> filter pass has got, 0 to 1 — only ever called for an arbitrary
    /// waveform, the one stimulus whose period is big enough to be worth reporting. See
    /// <see cref="StimulusPreparation"/>.
    /// </param>
    public static GeneratorConfig Apply(
        GeneratorConfig config,
        ChannelFilterSpec? filter,
        double sampleRateHz,
        Action<double>? onProgress = null)
    {
        ArgumentNullException.ThrowIfNull(config);

        // Even with nothing to apply the tables are cleared, not left: a chain switched off has to
        // stop being played, and the config carried here may be one a previous configure filtered.
        if (filter is null || filter.IsEmpty || sampleRateHz <= 0.0)
            return Unfiltered(config);

        return config with
        {
            Left = ApplyChannel(config.Left, filter.Left, sampleRateHz, onProgress),
            Right = ApplyChannel(config.Right, filter.Right, sampleRateHz, onProgress),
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
    /// <param name="onProgress">See <see cref="Apply"/>.</param>
    public static ChannelGeneratorConfig ApplyChannel(
        ChannelGeneratorConfig channel,
        FilterChainSpec? chain,
        double sampleRateHz,
        Action<double>? onProgress = null)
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

        // A live source is never pre-filtered, and the chain this method was handed is not the one
        // that applies to it. A pass-through's samples arrive one block at a time from the analyzer's
        // own input, so there is no period to filter circularly -- StimulusPeriod answers null for the
        // kind -- and PassthroughSource filters them on the way through, from the pass-through
        // position's own chain, which is a different chain from the generator position's.
        //
        // Returning the channel rather than throwing matters: without this the generic table path
        // would reach NoPeriodRefusal, so merely staging a generator chain while a pass-through plays
        // would refuse the configure -- and the configure is also what Stop uses to go silent.
        if (channel.Kind == GeneratorKind.Passthrough)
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

        // An arbitrary waveform is filtered from the table it is already playing rather than
        // through the generic synthesize-one-period path: its period is the whole file, which is
        // three orders of magnitude past what that path will hold. See ApplyArbitraryTable.
        if (channel.Kind == GeneratorKind.Arbitrary)
        {
            return channel.Arbitrary?.Table is { Frames: > 1 }
                ? ApplyArbitraryTable(channel, chain, sampleRateHz, onProgress)
                : throw new InvalidOperationException(NoWaveformRefusal);
        }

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
    /// What a stimulus with no repeat at all is refused with.
    ///
    /// <para>Continuous noise is the case anybody meets and has the only message worth spelling
    /// out, because it names the one thing a user can do about it. The rest is a backstop for a
    /// kind whose own settings have made it degenerate — a chirp with a repeat of one frame, a
    /// burst whose gate rounds to nothing — where naming the kind is the whole of what a reader
    /// can use.</para>
    /// </summary>
    private static string NoPeriodRefusal(GeneratorKind kind) => kind switch
    {
        GeneratorKind.WhiteNoise or GeneratorKind.PinkNoise => ContinuousNoiseRefusal,
        GeneratorKind.Arbitrary => NoWaveformRefusal,
        // Unreachable -- ApplyChannel returns a pass-through before it ever asks for a period -- and
        // spelled out anyway, because the generic sentence would tell a reader to go looking for a
        // repeat that this kind structurally does not have.
        GeneratorKind.Passthrough => "A pass-through plays live audio, which has no repeat. Put the "
            + "filter in the pass-through position instead, where it is applied on the way through.",
        _ => $"This {kind} stimulus has no repeat, so there is no period to filter on the generator.",
    };

    /// <summary>
    /// And one whose repeat will not fit — see <see cref="MaxFilterableFrames"/>, which is the
    /// bound.
    ///
    /// <para>In <b>seconds as well as frames</b>, because the frame count is a property of the rate
    /// while the seconds are the thing the user set: a burst of 50 000 cycles at 20 Hz is 2500 s
    /// whatever the analyzer is clocked at, and "480 000 000 frames" says nothing about which
    /// control is too big.</para>
    /// </summary>
    private static string TooLongRefusal(GeneratorKind kind, long frames, double sampleRateHz) =>
        $"This {kind} stimulus repeats every {frames:N0} frames "
        + $"({frames / Math.Max(sampleRateHz, 1.0):0.##} s), which is too long to filter on the "
        + "generator: one whole period has to be filtered in one piece. The longest this rate can "
        + $"carry is {MaxFilterableFrames / Math.Max(sampleRateHz, 1.0):0.##} s "
        + $"({MaxFilterableFrames:N0} frames). Shorten the repeat, or lower the capture rate.";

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
        // Asked before the synthesis rather than read off its null, because that null has two
        // causes and they want opposite messages. It had one: a stimulus with no repeat. A period
        // too long to hold then reported itself as continuous noise — which is what a 4.5-minute
        // .wav did on the bench, 2026-11-27, naming the one thing it was not.
        long frames = StimulusPeriod.Frames(channel, sampleRateHz)
            ?? throw new InvalidOperationException(NoPeriodRefusal(channel.Kind));

        if (frames > MaxFilterableFrames)
            throw new InvalidOperationException(TooLongRefusal(channel.Kind, frames, sampleRateHz));

        double[]? period = StimulusPeriod.Synthesize(channel, sampleRateHz, MaxFilterableFrames)
            ?? throw new InvalidOperationException(NoPeriodRefusal(channel.Kind));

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
    /// An arbitrary waveform: its own table, filtered <b>circularly and in pieces</b>.
    ///
    /// <para><b>Why this is not <see cref="ApplyTable"/>.</b> That path synthesizes one period as a
    /// <c>double[]</c> and hands it to <see cref="FilterGraphProcessor.FilterPeriodic"/>, which
    /// keeps two more arrays of the same length — fine for a period bounded by an FFT size, and
    /// 1.2 GB for a 4½-minute <c>.wav</c> at 192 kS/s. So a long file was refused, and refused with
    /// the message for continuous noise. It is filtered here instead: the samples are
    /// <i>already</i> in hand as a <c>float[]</c>, so the only array of that size is the one being
    /// handed back and the scratch is one rented chunk.</para>
    ///
    /// <para><b>The warm-up is a stretch of the table rather than whole laps</b>, which is the
    /// other half of what makes it affordable. <c>FilterPeriodic</c> runs <i>laps</i> because its
    /// periods are short; one lap of 51.8 M frames would double the work for a filter that has
    /// settled within the first few hundred. So the state is settled over the
    /// <see cref="FilterGraphProcessor.SettlingFrames"/> frames that <i>precede</i> frame 0 — read
    /// circularly, which wraps as many laps as a long delay block asks for — and then the table is
    /// filtered once. Where the period is longer than the settling that is not an approximation of
    /// the lap answer, it <b>is</b> the lap answer: a filter cannot tell the difference between a
    /// period that has been repeating for ever and one that has repeated long enough.</para>
    ///
    /// <para><b>The level goes into the table</b>, because a filtered table is played by
    /// <see cref="FilteredStimulus.Sample"/>, which returns volts and knows nothing about
    /// <c>ArbitrarySettings.LevelDbv</c> — where <c>ArbitraryWave.Sample</c> applies it. The
    /// unit-rms table itself is never written to: it is shared with the loader's cache, and the
    /// crest factor the output range reads is measured from it.</para>
    ///
    /// <para><b>The peak is measured from the filtered samples</b>, as it is in
    /// <see cref="ApplyTable"/> and for the same reason — a filter can raise a peak, and a range
    /// derived from the unfiltered one would clip the very stimulus the filter was added to clean
    /// up.</para>
    /// </summary>
    private static ChannelGeneratorConfig ApplyArbitraryTable(
        ChannelGeneratorConfig channel,
        FilterChainSpec chain,
        double sampleRateHz,
        Action<double>? onProgress)
    {
        var settings = channel.Arbitrary!;
        var table = settings.Table!;

        // Null is "nothing to do" -- an empty chain, or a patch whose wires form a loop, both of
        // which the arms above have already answered for every other kind. It leaves the stimulus
        // alone rather than building a table that is a copy of it.
        var processor = FilterGraphProcessor.For(chain, sampleRateHz);
        if (processor is null)
            return channel.FilteredTable is null ? channel : channel with { FilteredTable = null };

        float[] source = table.Samples;
        int frames = source.Length;
        double scale = Math.Pow(10.0, settings.LevelDbv / 20.0);

        // Capped the way FilterPeriodic caps its own warm-up and for the same reason: a pole on the
        // unit circle answers long.MaxValue, and a very high-Q notch hundreds of thousands.
        long settling = processor.SettlingFrames == long.MaxValue
            ? FilterGraphProcessor.MaxWarmupFrames
            : Math.Min(processor.SettlingFrames, FilterGraphProcessor.MaxWarmupFrames);

        var samples = new float[frames];
        int chunk = Math.Min(FilterChunkFrames, frames);
        double[] scratch = ArrayPool<double>.Shared.Rent(chunk);
        double peak = 0.0;
        try
        {
            long total = settling + frames;
            long done = 0;

            // The frames that come BEFORE frame 0, in order, ending at the last frame of the table:
            // indices (frames - settling) .. (frames - 1), taken modulo the length so a settling
            // longer than the loop simply wraps. Their output is thrown away -- all they are for is
            // the state they leave behind.
            for (long remaining = settling; remaining > 0;)
            {
                int count = (int)Math.Min(chunk, remaining);
                long from = frames - remaining;
                for (int i = 0; i < count; i++)
                {
                    long at = (from + i) % frames;
                    if (at < 0)
                        at += frames;
                    scratch[i] = source[(int)at] * scale;
                }

                processor.Process(scratch.AsSpan(0, count));
                remaining -= count;
                done += count;
                onProgress?.Invoke((double)done / total);
            }

            for (int start = 0; start < frames; start += chunk)
            {
                int count = Math.Min(chunk, frames - start);
                for (int i = 0; i < count; i++)
                    scratch[i] = source[start + i] * scale;

                processor.Process(scratch.AsSpan(0, count));

                for (int i = 0; i < count; i++)
                {
                    double v = scratch[i];
                    samples[start + i] = (float)v;
                    peak = Math.Max(peak, Math.Abs(v));
                }

                done += count;
                onProgress?.Invoke((double)done / total);
            }
        }
        finally
        {
            ArrayPool<double>.Shared.Return(scratch);
        }

        return channel with
        {
            FilteredTable = new FilteredStimulusTable(samples, peak, sampleRateHz),

            // Empty for this kind -- a recorded waveform has no single line to name, which is what
            // ResolveArbitrary decided -- so this is for the rule rather than for the list: the
            // reported stimulus follows the filter wherever there is one to follow. See ApplyTable.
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
