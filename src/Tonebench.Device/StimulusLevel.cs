namespace Tonebench.Device;

/// <summary>
/// Which reading answers "what level is the DUT putting out" for a given stimulus.
///
/// <para>Two, and the existence of two is the hazard this type exists to contain: a figure in volts
/// that means the fundamental on one stimulus and the whole band's rms on the next reads plausibly
/// and is wrong. <see cref="StimulusLevel.ReadingFor"/> is the single place that decides, every
/// caller names the reading it got beside the figure, and a stimulus kind added without an arm
/// throws rather than defaulting to either.</para>
/// </summary>
public enum StimulusLevelReading
{
    /// <summary>
    /// The level of the one tone's own bin — what every sweep's level probe reads
    /// (<c>ResponseCaptureSupport.LevelAt</c>), so a single-tone target on the FFT screen and the
    /// same target on the THD sweep settle the generator in the same place.
    /// </summary>
    Fundamental,

    /// <summary>
    /// The rms of everything in the measurement band (<c>SpectrumSnapshot.Noise.BandRmsDbv</c>),
    /// for every stimulus that has no single line to read. Note what this includes: a DUT's hum and
    /// noise count toward it, so a hum-heavy DUT is driven slightly soft under this reading, which
    /// is why the figure is reported rather than merely acted on.
    /// </summary>
    BandRms,
}

/// <summary>
/// Scaling a staged stimulus, and deciding what "the DUT's output level" means for it.
///
/// <para>Both halves serve the FFT screen's output-referred level modes: a level probe plays the
/// user's own staged stimulus at a trial generator level and reads the DUT's output back, where
/// every sweep's probe plays a tone of its own at 1 kHz and reads one bin. So the stimulus has to
/// be scalable in place — preserving its shape, its tone spacing and its crest factor — and the
/// reading has to be defined per kind.</para>
/// </summary>
public static class StimulusLevel
{
    /// <summary>
    /// Which reading answers for this channel's stimulus, or null where the stimulus has no
    /// measurable output level at all and an output-referred target has to be refused.
    ///
    /// <para>Three kinds answer null, each for its own reason. <see cref="GeneratorKind.Off"/>
    /// plays nothing. <see cref="GeneratorKind.DcLevel"/> is refused because both analyzer inputs
    /// are AC-coupled: a DC reading is the analyzer's own standing offset and never the DUT's, so
    /// no DC figure may be labelled as the DUT's output — and its level is a signed voltage rather
    /// than an rms in dBV, which the dBV arithmetic here could not carry anyway.
    /// <see cref="GeneratorKind.Passthrough"/> is refused because it plays no stimulus of its own:
    /// what comes out is what went in, which is why <see cref="PassthroughSettings"/> deliberately
    /// has no level field to scale.</para>
    ///
    /// <para><b>The single-tone test is on the kind as well as the count.</b> Every wave kind and
    /// the burst carry exactly one entry in <see cref="ChannelGeneratorConfig.Tones"/> too — their
    /// fundamental line, derived by <c>DeviceSessionService.ResolveWaves</c> as a *reading* of the
    /// stimulus — so a bare <c>Tones.Count == 1</c> would read a square's target against its
    /// fundamental while the level the user typed is the waveform's total rms, which is 2.1 dB
    /// apart on a square and 5.3 dB on a 10 % pulse.</para>
    /// </summary>
    public static StimulusLevelReading? ReadingFor(ChannelGeneratorConfig channel)
    {
        ArgumentNullException.ThrowIfNull(channel);

        return channel.Kind switch
        {
            GeneratorKind.Off or GeneratorKind.DcLevel or GeneratorKind.Passthrough => null,

            // The one stimulus with a single line to read. Several tones -- an IMD pair, a DIM
            // square's composite -- fall through to the band rms deliberately: the target then
            // names the total output in the band, which is a figure a user can check against a
            // meter, where "the fundamental" of a two-tone stimulus names neither tone.
            GeneratorKind.Tones => channel.Tones.Count == 1
                ? StimulusLevelReading.Fundamental
                : StimulusLevelReading.BandRms,

            GeneratorKind.Multitone
                or GeneratorKind.WhiteNoise or GeneratorKind.PinkNoise
                or GeneratorKind.EchoChirp
                or GeneratorKind.Square or GeneratorKind.Triangle
                or GeneratorKind.Sawtooth or GeneratorKind.Pulse
                or GeneratorKind.ToneBurst
                or GeneratorKind.Arbitrary => StimulusLevelReading.BandRms,

            _ => throw new ArgumentOutOfRangeException(
                nameof(channel),
                channel.Kind,
                $"{channel.Kind} does not say which reading answers for its output level. Add an arm "
                    + "here and to StimulusLevel.Offset: a kind that falls through would be measured "
                    + "against the wrong quantity with nothing on screen contradicting it."),
        };
    }

    /// <summary>Whether an output-referred level target can be measured for this stimulus at all.</summary>
    public static bool HasMeasurableLevel(ChannelGeneratorConfig channel) => ReadingFor(channel) is not null;

    /// <summary>
    /// What this stimulus is playing, as a total rms in dBV — or null where it has no such level
    /// (the three kinds <see cref="ReadingFor"/> refuses).
    ///
    /// <para>This is what makes a level probe over an arbitrary stimulus expressible in the same
    /// terms as a sweep's probe over a tone: the probe's trial level is the stimulus's own total
    /// rms, the offset handed to <see cref="Offset(ChannelGeneratorConfig, double)"/> is the
    /// difference from this, and the generator ceiling and floor the refusal messages quote mean
    /// the same thing on both paths.</para>
    ///
    /// <para><b>An rms, not a peak</b>, which is the convention every level field in this file uses
    /// — so the figure is comparable with the output-range ladder the way a tone's is, and the
    /// crest factor each kind adds on top is <c>OutputRangeSelector</c>'s business rather than this
    /// one's. Several tones combine as the root of the sum of squares, which is their real total
    /// rms whatever their phases; the coherent <i>peak</i> sum that picks an output range is a
    /// different question and lives in that selector.</para>
    /// </summary>
    public static double? NominalLevelDbv(ChannelGeneratorConfig channel)
    {
        ArgumentNullException.ThrowIfNull(channel);

        if (ReadingFor(channel) is null)
            return null;

        return channel.Kind switch
        {
            GeneratorKind.Tones => RmsOfTones(channel.Tones),

            // The comb's own total, which is what the field means; its tone list is derived from it.
            GeneratorKind.Multitone => channel.Multitone is { } multitone
                ? multitone.TotalRmsDbv
                : RmsOfTones(channel.Tones),

            GeneratorKind.WhiteNoise or GeneratorKind.PinkNoise => channel.Noise?.LevelDbv,
            GeneratorKind.EchoChirp => channel.Chirp?.AmplitudeDbv,
            GeneratorKind.Square or GeneratorKind.Triangle
                or GeneratorKind.Sawtooth or GeneratorKind.Pulse => channel.Wave?.LevelDbv,

            // The carrier's rms while it plays, not the gated average -- the level a continuous tone
            // at the same setting would have, so a burst and a tone target the same drive.
            GeneratorKind.ToneBurst => channel.Burst?.LevelDbv,
            GeneratorKind.Arbitrary => channel.Arbitrary?.LevelDbv,

            _ => throw new ArgumentOutOfRangeException(
                nameof(channel),
                channel.Kind,
                $"{channel.Kind} does not say what level it is playing. Add an arm here as well as to "
                    + "StimulusLevel.ReadingFor and StimulusLevel.Offset."),
        };

        static double? RmsOfTones(IReadOnlyList<GeneratorTone> tones)
        {
            if (tones.Count == 0)
                return null;

            double powerV2 = tones.Sum(t => Math.Pow(10.0, t.AmplitudeDbv / 10.0));
            return powerV2 > 0.0 ? 10.0 * Math.Log10(powerV2) : null;
        }
    }

    /// <summary>Both channels, by <see cref="Offset(ChannelGeneratorConfig, double)"/>.</summary>
    public static GeneratorConfig Offset(GeneratorConfig config, double offsetDb)
    {
        ArgumentNullException.ThrowIfNull(config);

        if (offsetDb == 0.0)
            return config;

        return config with { Left = Offset(config.Left, offsetDb), Right = Offset(config.Right, offsetDb) };
    }

    /// <summary>
    /// The same stimulus, every level raised by <paramref name="offsetDb"/> decibels — shape, tone
    /// spacing, duty, rolloff and crest factor all untouched.
    ///
    /// <para><b>Both the kind's own settings and the effective tone list are offset</b>, because
    /// which of the two is played depends on the kind:
    /// <see cref="GeneratorKind.Tones"/> and <see cref="GeneratorKind.Multitone"/> are synthesized
    /// from <see cref="ChannelGeneratorConfig.Tones"/> (the comb is built into it by the generator
    /// endpoint), while the wave kinds, the burst, the noise, the chirp and the arbitrary loop are
    /// synthesized from their own settings block and carry a tone list that is only a derived
    /// reading. Offsetting both leaves no copy behind at the old level — and for the kinds whose
    /// list is derived, <c>DeviceSessionService.ResolveWaves</c> rebuilds it from the offset
    /// settings when the generator is configured, so the two cannot disagree.</para>
    ///
    /// <para><see cref="ChannelGeneratorConfig.FilteredTable"/> is <b>cleared</b>. A filtered
    /// stimulus is played from that table, which was synthesized at the old level, so carrying it
    /// over would play the previous level through the new settings — the one failure here that
    /// would look like a probe that simply does not converge. Clearing it makes the session rebuild
    /// it at the new level when the generator is configured.</para>
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">
    /// For a kind with no scalable level — see <see cref="ReadingFor"/> for why each is refused —
    /// and for a kind that has no arm here at all.
    /// </exception>
    public static ChannelGeneratorConfig Offset(ChannelGeneratorConfig channel, double offsetDb)
    {
        ArgumentNullException.ThrowIfNull(channel);

        if (offsetDb == 0.0)
            return channel;

        if (!double.IsFinite(offsetDb))
            throw new ArgumentOutOfRangeException(nameof(offsetDb), offsetDb, "The level offset must be finite.");

        // Nothing to scale, and no error either: a silenced channel is a legitimate state for the
        // other channel's probe to run against.
        if (channel.Kind == GeneratorKind.Off)
            return channel;

        var scaled = channel.Kind switch
        {
            GeneratorKind.Tones or GeneratorKind.Multitone => channel with
            {
                Multitone = channel.Multitone is { } multitone
                    ? multitone with { TotalRmsDbv = multitone.TotalRmsDbv + offsetDb }
                    : null,
            },

            GeneratorKind.WhiteNoise or GeneratorKind.PinkNoise => channel with
            {
                Noise = Required(channel.Noise, channel.Kind) with
                {
                    LevelDbv = channel.Noise!.LevelDbv + offsetDb,
                },
            },

            GeneratorKind.EchoChirp => channel with
            {
                Chirp = Required(channel.Chirp, channel.Kind) with
                {
                    AmplitudeDbv = channel.Chirp!.AmplitudeDbv + offsetDb,
                },
            },

            GeneratorKind.Square or GeneratorKind.Triangle
                or GeneratorKind.Sawtooth or GeneratorKind.Pulse => channel with
            {
                Wave = Required(channel.Wave, channel.Kind) with
                {
                    LevelDbv = channel.Wave!.LevelDbv + offsetDb,
                },
            },

            GeneratorKind.ToneBurst => channel with
            {
                Burst = Required(channel.Burst, channel.Kind) with
                {
                    LevelDbv = channel.Burst!.LevelDbv + offsetDb,
                },
            },

            // The table carries the shape and the level carries the loudness, so the loop itself is
            // untouched -- which is also what keeps a long file from being re-read per probe pass.
            GeneratorKind.Arbitrary => channel with
            {
                Arbitrary = Required(channel.Arbitrary, channel.Kind) with
                {
                    LevelDbv = channel.Arbitrary!.LevelDbv + offsetDb,
                },
            },

            GeneratorKind.DcLevel => throw new ArgumentOutOfRangeException(
                nameof(channel),
                channel.Kind,
                "A DC level cannot be set from the DUT's output: both analyzer inputs are AC-coupled, "
                    + "so a DC reading is the analyzer's own offset rather than the DUT's."),

            GeneratorKind.Passthrough => throw new ArgumentOutOfRangeException(
                nameof(channel),
                channel.Kind,
                "A pass-through has no level of its own to set -- what comes out is what went in."),

            _ => throw new ArgumentOutOfRangeException(
                nameof(channel),
                channel.Kind,
                $"{channel.Kind} has no level to offset here. Add an arm, and one to "
                    + "StimulusLevel.ReadingFor: a kind that fell through would be played at the "
                    + "level it was already at while the probe reported a settled one."),
        };

        // The effective list, after the settings: see this method's own remarks for why both.
        var tones = channel.Tones.Count == 0
            ? channel.Tones
            : channel.Tones.Select(t => t with { AmplitudeDbv = t.AmplitudeDbv + offsetDb }).ToArray();

        return scaled with { Tones = tones, FilteredTable = null };

        static T Required<T>(T? settings, GeneratorKind kind)
            where T : class
            => settings ?? throw new ArgumentOutOfRangeException(
                nameof(settings),
                $"A {kind} stimulus carries no {typeof(T).Name}, so its level cannot be set from the DUT's output.");
    }
}
