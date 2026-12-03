namespace Tonebench.Device.Tests;

/// <summary>
/// <see cref="StimulusLevel"/>: scaling a staged stimulus, and which reading answers for its output
/// level.
///
/// <para>The first test is the one that matters and the one a fifteenth stimulus kind has to fill
/// in. Every arm of the three switches in that type is keyed on <see cref="GeneratorKind"/>, and a
/// kind that fell through would be <i>played at the level it was already at while the probe
/// reported a settled one</i> — the missing-switch-arm fault this project has paid for three times
/// (<c>Biquad.Sections</c>, the stored filter kinds, <c>currentConfig</c>), and the reason all three
/// switches throw on <c>default:</c> rather than returning something plausible.</para>
/// </summary>
public class StimulusLevelTests
{
    /// <summary>One representative channel per kind, at a known level.</summary>
    private static ChannelGeneratorConfig Staged(GeneratorKind kind) => kind switch
    {
        GeneratorKind.Off => ChannelGeneratorConfig.Off,

        GeneratorKind.Tones => new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -6.0)])
        {
            Kind = GeneratorKind.Tones,
        },

        GeneratorKind.Multitone => new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -50.0)])
        {
            Kind = GeneratorKind.Multitone,
            Multitone = new MultitoneSettings { TotalRmsDbv = -50.0 },
        },

        GeneratorKind.WhiteNoise or GeneratorKind.PinkNoise => new ChannelGeneratorConfig(true, [])
        {
            Kind = kind,
            Noise = new WhiteNoiseSettings { LevelDbv = -20.0 },
        },

        GeneratorKind.EchoChirp => new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.EchoChirp,
            Chirp = new EchoChirpSettings { AmplitudeDbv = -20.0 },
        },

        GeneratorKind.Square or GeneratorKind.Triangle
            or GeneratorKind.Sawtooth or GeneratorKind.Pulse => new ChannelGeneratorConfig(
                true, [new GeneratorTone(1000.0, -22.1)])
        {
            Kind = kind,
            Wave = new PeriodicWaveSettings { FrequencyHz = 1000.0, LevelDbv = -20.0 },
        },

        GeneratorKind.ToneBurst => new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -26.0)])
        {
            Kind = GeneratorKind.ToneBurst,
            Burst = new ToneBurstSettings { FrequencyHz = 1000.0, LevelDbv = -20.0 },
        },

        GeneratorKind.Arbitrary => new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.Arbitrary,
            Arbitrary = new ArbitrarySettings { Path = "loop.wav", LevelDbv = -20.0 },
        },

        GeneratorKind.DcLevel => new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.DcLevel,
            Dc = new DcLevelSettings { Volts = 0.5 },
        },

        GeneratorKind.Passthrough => new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.Passthrough,
            Passthrough = new PassthroughSettings { GainDb = 0.0 },
        },

        _ => throw new ArgumentOutOfRangeException(
            nameof(kind), kind,
            "This kind has no representative stimulus here. Add one, and say in the three asserts "
                + "below whether it has a level, which reading answers for it, and what scaling it means."),
    };

    /// <summary>
    /// Every kind is either scalable with a reading and a level, or refused — never half of one.
    ///
    /// <para>Driven from <see cref="Enum.GetValues{TEnum}"/> rather than a hand-written list, so a
    /// kind added to the enum fails here the day it arrives instead of silently not being covered.</para>
    /// </summary>
    [Fact]
    public void EveryStimulusKind_EitherScalesWithAReading_OrIsRefusedByName()
    {
        foreach (GeneratorKind kind in Enum.GetValues<GeneratorKind>())
        {
            var channel = Staged(kind);
            var reading = StimulusLevel.ReadingFor(channel);

            if (reading is null)
            {
                // The three refusals. Off scales to itself (a silenced channel is a legitimate
                // state for the other channel's probe); the other two throw, because leaving them
                // at their old level while reporting a settled one is the silent-wrong-answer case.
                Assert.Contains(kind, new[] { GeneratorKind.Off, GeneratorKind.DcLevel, GeneratorKind.Passthrough });
                Assert.False(StimulusLevel.HasMeasurableLevel(channel));
                Assert.Null(StimulusLevel.NominalLevelDbv(channel));

                if (kind == GeneratorKind.Off)
                    Assert.Same(channel, StimulusLevel.Offset(channel, 6.0));
                else
                    Assert.Throws<ArgumentOutOfRangeException>(() => StimulusLevel.Offset(channel, 6.0));

                continue;
            }

            Assert.True(StimulusLevel.HasMeasurableLevel(channel));

            double? baseline = StimulusLevel.NominalLevelDbv(channel);
            Assert.NotNull(baseline);
            Assert.True(double.IsFinite(baseline!.Value), $"{kind} has no finite level.");

            // The whole point of the offset: the level it reports moves by exactly what was asked
            // for, so the probe's correction means what it says.
            var scaled = StimulusLevel.Offset(channel, 6.0);
            Assert.Equal(baseline.Value + 6.0, StimulusLevel.NominalLevelDbv(scaled)!.Value, 9);

            // And the kind is untouched -- scaling a stimulus must not turn it into another one.
            Assert.Equal(kind, scaled.Kind);
            Assert.Equal(reading, StimulusLevel.ReadingFor(scaled));
        }
    }

    /// <summary>
    /// A single tone reads its own level; two tones read the band. The test is on the <i>kind</i>
    /// as well as the count, which is what the wave kinds prove: they carry exactly one entry in
    /// the effective tone list — their fundamental line — so a bare <c>Tones.Count == 1</c> would
    /// read a square's target against its fundamental while the level the user typed is the
    /// waveform's total rms.
    /// </summary>
    [Fact]
    public void TheSingleToneReadingIsOnTheKindAsWellAsTheCount()
    {
        Assert.Equal(StimulusLevelReading.Fundamental, StimulusLevel.ReadingFor(Staged(GeneratorKind.Tones)));

        var pair = new ChannelGeneratorConfig(
            true, [new GeneratorTone(60.0, -6.0), new GeneratorTone(7000.0, -18.0)])
        {
            Kind = GeneratorKind.Tones,
        };
        Assert.Equal(StimulusLevelReading.BandRms, StimulusLevel.ReadingFor(pair));

        // One tone on the list, and still the band: the list is derived, not the stimulus.
        foreach (var kind in new[]
        {
            GeneratorKind.Square, GeneratorKind.Triangle, GeneratorKind.Sawtooth,
            GeneratorKind.Pulse, GeneratorKind.ToneBurst,
        })
        {
            var channel = Staged(kind);
            Assert.Single(channel.Tones);
            Assert.Equal(StimulusLevelReading.BandRms, StimulusLevel.ReadingFor(channel));
        }
    }

    /// <summary>
    /// Offsetting a multi-tone stimulus moves every tone by the same amount, so the shape it was
    /// composed as survives: an IMD pair keeps its frequencies and the level difference between its
    /// two tones, which is what the standard specifies and what the probe must not quietly change.
    /// </summary>
    [Fact]
    public void AnOffsetKeepsTheStimulusShape()
    {
        var smpte = new ChannelGeneratorConfig(
            true, [new GeneratorTone(60.0, -6.0), new GeneratorTone(7000.0, -18.0)])
        {
            Kind = GeneratorKind.Tones,
        };

        var scaled = StimulusLevel.Offset(smpte, -13.5);

        Assert.Equal(60.0, scaled.Tones[0].FrequencyHz);
        Assert.Equal(7000.0, scaled.Tones[1].FrequencyHz);
        Assert.Equal(-19.5, scaled.Tones[0].AmplitudeDbv, 9);
        Assert.Equal(-31.5, scaled.Tones[1].AmplitudeDbv, 9);

        // 12 dB apart before and after -- the ratio the standard names, the high tone being the
        // quieter of the two.
        Assert.Equal(-12.0, scaled.Tones[1].AmplitudeDbv - scaled.Tones[0].AmplitudeDbv, 9);

        // A pulse keeps its width, which is its shape in the same sense.
        var pulse = Staged(GeneratorKind.Pulse) with
        {
            Wave = new PeriodicWaveSettings { FrequencyHz = 1000.0, LevelDbv = -20.0, DutyPercent = 10.0 },
        };
        var scaledPulse = StimulusLevel.Offset(pulse, 4.0);
        Assert.Equal(10.0, scaledPulse.Wave!.DutyPercent);
        Assert.Equal(1000.0, scaledPulse.Wave!.FrequencyHz);
        Assert.Equal(-16.0, scaledPulse.Wave!.LevelDbv, 9);
    }

    /// <summary>
    /// Several tones' nominal level is their real total rms, not the loudest of them: two equal
    /// tones together are 3.01 dB above either one, and a probe that read one tone's level as the
    /// stimulus's would drive a two-tone test 3 dB hot.
    /// </summary>
    [Fact]
    public void SeveralTonesReportTheirCombinedRms()
    {
        var pair = new ChannelGeneratorConfig(
            true, [new GeneratorTone(1000.0, -6.0), new GeneratorTone(2000.0, -6.0)])
        {
            Kind = GeneratorKind.Tones,
        };

        Assert.Equal(-6.0 + (10.0 * Math.Log10(2.0)), StimulusLevel.NominalLevelDbv(pair)!.Value, 9);
    }

    /// <summary>
    /// A filtered stimulus is played from a table synthesized at the old level, so the table cannot
    /// come along: carried over it would play the previous level through the new settings, which is
    /// a probe that looks as though it simply does not converge.
    /// </summary>
    [Fact]
    public void AnOffsetDropsTheFilteredTable()
    {
        var channel = Staged(GeneratorKind.Square) with
        {
            FilteredTable = new FilteredStimulusTable([0.1f, -0.1f], 0.1, 0.0),
        };

        Assert.NotNull(channel.FilteredTable);
        Assert.Null(StimulusLevel.Offset(channel, 3.0).FilteredTable);
    }

    /// <summary>A zero offset is the identity, and a non-finite one is refused rather than played.</summary>
    [Fact]
    public void ZeroIsTheIdentityAndNonFiniteIsRefused()
    {
        var channel = Staged(GeneratorKind.Tones);

        Assert.Same(channel, StimulusLevel.Offset(channel, 0.0));
        Assert.Throws<ArgumentOutOfRangeException>(() => StimulusLevel.Offset(channel, double.NaN));
        Assert.Throws<ArgumentOutOfRangeException>(() => StimulusLevel.Offset(channel, double.PositiveInfinity));
    }

    /// <summary>Both channels move together, so a stereo stimulus keeps its balance.</summary>
    [Fact]
    public void BothChannelsMoveByTheSameOffset()
    {
        var config = new GeneratorConfig(
            new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -6.0)]) { Kind = GeneratorKind.Tones },
            new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -12.0)]) { Kind = GeneratorKind.Tones });

        var scaled = StimulusLevel.Offset(config, 2.5);

        Assert.Equal(-3.5, scaled.Left.Tones[0].AmplitudeDbv, 9);
        Assert.Equal(-9.5, scaled.Right.Tones[0].AmplitudeDbv, 9);
    }

    /// <summary>
    /// A kind whose settings block is missing is refused rather than left at its old level — the
    /// state a hand-built request can reach, and the one where scaling silently doing nothing would
    /// drive the DUT at whatever was already staged.
    /// </summary>
    [Fact]
    public void AKindWithNoSettingsBlockIsRefused()
    {
        var noNoise = new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.WhiteNoise };

        Assert.Throws<ArgumentOutOfRangeException>(() => StimulusLevel.Offset(noNoise, 3.0));
    }
}
