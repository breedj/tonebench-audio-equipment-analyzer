using Tonebench.Device.Hardware;

namespace Tonebench.Device.Tests.Hardware;

/// <summary>TX per-sample synthesis — see Qa40xGeneratorWaveform's type remarks for why this is standalone from Simulation.SignalSynthesizer.</summary>
public class Qa40xGeneratorWaveformTests
{
    private const double SampleRateHz = 48_000.0;

    /// <summary>The frame that lands on <paramref name="t"/> seconds, since ComputeSample is indexed by frame.</summary>
    private static long Frame(double t) => (long)Math.Round(t * SampleRateHz);

    [Fact]
    public void ComputeSample_OffKind_IsSilent()
    {
        var waveform = new Qa40xGeneratorWaveform(new Random(1), SampleRateHz);
        var channel = new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, 0.0)]) { Kind = GeneratorKind.Off };

        Assert.Equal(0.0, waveform.ComputeSample(channel, Frame(0.1234)));
    }

    [Fact]
    public void ComputeSample_Disabled_IsSilentRegardlessOfKind()
    {
        var waveform = new Qa40xGeneratorWaveform(new Random(1), SampleRateHz);
        var channel = new ChannelGeneratorConfig(false, [new GeneratorTone(1000.0, 0.0)]);

        Assert.Equal(0.0, waveform.ComputeSample(channel, Frame(0.1234)));
    }

    [Fact]
    public void ComputeSample_Tones_IsABareCosineAtPeakVolts_NoAddedHarmonics()
    {
        var waveform = new Qa40xGeneratorWaveform(new Random(1), SampleRateHz);
        var channel = new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, 0.0)]);
        const long frame = 8;
        const double t = frame / SampleRateHz;

        double expected = Math.Sqrt(2.0) * Math.Cos(2.0 * Math.PI * 1000.0 * t);
        Assert.Equal(expected, waveform.ComputeSample(channel, frame), precision: 9);
    }

    [Fact]
    public void ComputeSample_Tones_SumsMultipleTones()
    {
        var waveform = new Qa40xGeneratorWaveform(new Random(1), SampleRateHz);
        GeneratorTone[] tones = [new(1000.0, 0.0), new(5000.0, -6.0)];
        var channel = new ChannelGeneratorConfig(true, tones);
        const long frame = 8;
        const double t = frame / SampleRateHz;

        double expected = Math.Sqrt(2.0) * Math.Cos(2.0 * Math.PI * 1000.0 * t)
            + Math.Sqrt(2.0) * Math.Pow(10.0, -6.0 / 20.0) * Math.Cos(2.0 * Math.PI * 5000.0 * t);
        Assert.Equal(expected, waveform.ComputeSample(channel, frame), precision: 9);
    }

    [Fact]
    public void ComputeSample_Multitone_SumsTheEffectiveToneListIdenticallyToTones()
    {
        // ChannelGeneratorConfig.Tones already holds the effective (derived) comb for Multitone —
        // both kinds reduce to the same "sum of configured tones" formula on real hardware.
        var waveform = new Qa40xGeneratorWaveform(new Random(1), SampleRateHz);
        GeneratorTone[] comb = [new(200.0, -10.0), new(2000.0, -14.0), new(9000.0, -18.0)];
        var channel = new ChannelGeneratorConfig(true, comb) { Kind = GeneratorKind.Multitone };
        const long frame = 149;
        const double t = frame / SampleRateHz;

        double expected = comb.Sum(tone => Math.Sqrt(2.0) * Math.Pow(10.0, tone.AmplitudeDbv / 20.0) * Math.Cos(2.0 * Math.PI * tone.FrequencyHz * t));
        Assert.Equal(expected, waveform.ComputeSample(channel, frame), precision: 9);
    }

    [Fact]
    public void ComputeSample_WhiteNoise_HasTheConfiguredBroadbandRms()
    {
        const double levelDbv = -20.0;
        var waveform = new Qa40xGeneratorWaveform(new Random(7), SampleRateHz);
        var channel = new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.WhiteNoise, Noise = new WhiteNoiseSettings { LevelDbv = levelDbv } };

        const int n = 20_000;
        double sumSquares = 0.0;
        for (int i = 0; i < n; i++)
        {
            double sample = waveform.ComputeSample(channel, i);
            sumSquares += sample * sample;
        }

        double rms = Math.Sqrt(sumSquares / n);
        double measuredDbv = 20.0 * Math.Log10(rms);
        Assert.True(Math.Abs(measuredDbv - levelDbv) < 1.0, $"Expected ~{levelDbv} dBV, measured {measuredDbv} dBV");
    }

    [Fact]
    public void ComputeSample_PinkNoise_HasTheSameConfiguredBroadbandRmsAsWhite()
    {
        // The whole point of normalising the shaper: switching kind changes the spectrum and not the
        // loudness, so OutputRangeSelector can go on deriving a range from the configured level.
        // A longer block than the white test's, because 1/f noise concentrates its power at the low
        // end and a short block is one draw of a slow random walk rather than an average.
        const double levelDbv = -20.0;
        var waveform = new Qa40xGeneratorWaveform(new Random(7), SampleRateHz);
        var channel = new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.PinkNoise, Noise = new WhiteNoiseSettings { LevelDbv = levelDbv } };

        const int n = 200_000;
        double sumSquares = 0.0;
        for (int i = 0; i < n; i++)
        {
            double sample = waveform.ComputeSample(channel, i);
            sumSquares += sample * sample;
        }

        double measuredDbv = 20.0 * Math.Log10(Math.Sqrt(sumSquares / n));
        Assert.True(Math.Abs(measuredDbv - levelDbv) < 1.0, $"Expected ~{levelDbv} dBV, measured {measuredDbv} dBV");
    }

    [Fact]
    public void ComputeSample_PinkNoise_IsIdenticalOnBothChannels()
    {
        // A stimulus and the reference it is measured against cannot be independent draws. The
        // impedance measurement's whole premise is that both input channels see the same drive, and
        // the simulator models its reference channel as the right generator — so two channels
        // pulling successive samples from one RNG would leave it measuring the ratio of two
        // unrelated noises. See PinkNoiseShaper.WhiteAt.
        var waveform = new Qa40xGeneratorWaveform(new Random(5), SampleRateHz);
        var channel = new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.PinkNoise, Noise = new WhiteNoiseSettings { LevelDbv = -20.0 } };

        for (long frame = 0; frame < 5_000; frame++)
        {
            double left = waveform.ComputeSample(channel, frame, channelIndex: 0);
            double right = waveform.ComputeSample(channel, frame, channelIndex: 1);
            Assert.Equal(left, right);
        }
    }

    [Fact]
    public void ComputeSample_PinkNoise_ShapesEachChannelOnItsOwnFilter()
    {
        // One shared filter fed alternately from the two channels would return an interleaving of
        // two half-rate streams: still noise, still roughly the right level, and neither channel's
        // spectrum. The tell is the sample-to-sample correlation, which 1/f shaping makes strongly
        // positive and interleaving destroys.
        var waveform = new Qa40xGeneratorWaveform(new Random(11), SampleRateHz);
        var channel = new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.PinkNoise, Noise = new WhiteNoiseSettings { LevelDbv = 0.0 } };

        const int n = 20_000;
        var left = new double[n];
        for (int i = 0; i < n; i++)
        {
            left[i] = waveform.ComputeSample(channel, i, channelIndex: 0);

            // The right channel is pulled in step, exactly as BuildTxChunk pulls it.
            waveform.ComputeSample(channel, i, channelIndex: 1);
        }

        double numerator = 0.0;
        double denominator = 0.0;
        for (int i = 1; i < n; i++)
        {
            numerator += left[i] * left[i - 1];
            denominator += left[i] * left[i];
        }

        double correlation = numerator / denominator;
        Assert.True(correlation > 0.5, $"Consecutive shaped samples correlated at {correlation:0.000}, which is not a pink stream.");
    }

    [Fact]
    public void ComputeSample_EchoChirp_StartsAtZeroAndSweepsUpward()
    {
        const double startHz = 100.0;
        const double endHz = 10_000.0;
        var waveform = new Qa40xGeneratorWaveform(new Random(1), SampleRateHz);
        var channel = new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.EchoChirp,
            Chirp = new EchoChirpSettings { AmplitudeDbv = 0.0, StartFrequencyHz = startHz, EndFrequencyHz = endHz },
        };

        Assert.Equal(0.0, waveform.ComputeSample(channel, 0L), precision: 9);

        var samples = new float[4096];
        for (int i = 0; i < samples.Length; i++)
            samples[i] = (float)waveform.ComputeSample(channel, i);

        Assert.Contains(samples, s => Math.Abs(s) > 0.1);

        int half = samples.Length / 2;
        double firstHalfHz = ZeroCrossingRateHz(samples[..half], SampleRateHz) / 2.0;
        double secondHalfHz = ZeroCrossingRateHz(samples[half..], SampleRateHz) / 2.0;
        Assert.True(secondHalfHz > firstHalfHz, $"Expected an upward sweep, got {firstHalfHz} Hz then {secondHalfHz} Hz");
    }

    /// <summary>
    /// One 512-frame chunk — what the QA403's pump asks for at a time — at three places in a stream:
    /// its start, an arbitrary point, and an hour in at 192 kHz, where <c>2πf·t</c> is of order 1e9
    /// and any regrouping of that product would show as a different sample.
    /// </summary>
    public static TheoryData<long> ChunkStarts => new() { 0L, 512L * 1_234, 192_000L * 3_600 };

    [Theory]
    [MemberData(nameof(ChunkStarts))]
    public void Fill_MatchesComputeSampleBitForBit(long startFrame)
    {
        // The whole contract of Fill, and the reason hoisting was allowed at all: the transfer loops
        // call it instead of ComputeSample, while StimulusPeriod, the filtered tables and the
        // simulator's agreement tests still go through ComputeSample. If the two ever differed in
        // one bit, what is played would no longer be what everything else believes is played --
        // and nothing downstream could tell, a tone 1e-16 out being a perfectly good tone.
        //
        // Bits, not a precision: Assert.Equal(double, double) is exact, and it is meant to be.
        const double rate = 192_000.0;
        var comb = MultitoneGenerator.Build(new MultitoneSettings { TonesPerOctave = 5, TotalRmsDbv = -30.0 });
        Assert.True(comb.Count > 30, "the comb this exists for has dozens of tones");

        ChannelGeneratorConfig[] channels =
        [
            new(true, [new GeneratorTone(1000.0, -20.0)]),
            new(true, [new GeneratorTone(19_000.0, -26.0), new GeneratorTone(20_000.0, -26.0)]),

            // A phase on every tone, which is what the generator's filter leaves behind and the one
            // term a careless hoist would fold into the wrong place.
            new(true, [new GeneratorTone(997.0, -12.0, 0.25), new GeneratorTone(7_001.5, -31.0, -2.5)]),
            new(true, comb) { Kind = GeneratorKind.Multitone },
        ];

        foreach (var channel in channels)
        {
            var perSample = new Qa40xGeneratorWaveform(new Random(1), rate);
            var perChunk = new Qa40xGeneratorWaveform(new Random(1), rate);

            double[] filled = new double[512];
            perChunk.Fill(channel, startFrame, filled);

            for (int i = 0; i < filled.Length; i++)
                Assert.Equal(perSample.ComputeSample(channel, startFrame + i), filled[i]);
        }
    }

    [Fact]
    public void Fill_OfEveryOtherKind_IsComputeSampleInFrameOrder()
    {
        // Nothing to hoist for these, so Fill asks ComputeSample per frame -- which is also what
        // keeps a new kind from being silently mishandled here: it has no arm of its own in Fill to
        // be missing from. Seeded identically, so the two noise kinds draw the same sequence.
        const double rate = 48_000.0;
        ChannelGeneratorConfig[] channels =
        [
            new(true, []) { Kind = GeneratorKind.EchoChirp, Chirp = new EchoChirpSettings { RepeatFrames = 4096 } },
            new(true, []) { Kind = GeneratorKind.Square, Wave = new PeriodicWaveSettings() },
            new(true, []) { Kind = GeneratorKind.WhiteNoise, Noise = new WhiteNoiseSettings() },
            new(true, []) { Kind = GeneratorKind.PinkNoise, Noise = new WhiteNoiseSettings() },
            new(true, []) { Kind = GeneratorKind.PinkNoise, Noise = new WhiteNoiseSettings { PeriodFrames = 4096 } },
            new(true, []) { Kind = GeneratorKind.DcLevel, Dc = new DcLevelSettings { Volts = -0.25 } },
            new(true, [new GeneratorTone(1000.0, 0.0)]) { Kind = GeneratorKind.Off },
        ];

        foreach (var channel in channels)
        {
            var perSample = new Qa40xGeneratorWaveform(new Random(3), rate);
            var perChunk = new Qa40xGeneratorWaveform(new Random(3), rate);

            // Two consecutive chunks, so a stateful kind has to carry its state across the seam.
            double[] filled = new double[1024];
            perChunk.Fill(channel, 0, filled.AsSpan(0, 512), channelIndex: 1);
            perChunk.Fill(channel, 512, filled.AsSpan(512, 512), channelIndex: 1);

            for (int i = 0; i < filled.Length; i++)
                Assert.Equal(perSample.ComputeSample(channel, i, channelIndex: 1), filled[i]);
        }
    }

    [Fact]
    public void Fill_OfADisabledChannel_IsSilence_AndOverwritesWhatWasThere()
    {
        // The buffer is the pump's own scratch and is never cleared between chunks, so "silent" has
        // to mean written with zeros rather than left alone -- or a channel switched off would go on
        // playing its last chunk for ever.
        var waveform = new Qa40xGeneratorWaveform(new Random(1), SampleRateHz);
        var channel = new ChannelGeneratorConfig(false, [new GeneratorTone(1000.0, 0.0)]);

        double[] filled = new double[64];
        Array.Fill(filled, 1.0);
        waveform.Fill(channel, 0, filled);

        Assert.All(filled, sample => Assert.Equal(0.0, sample));
    }

    [Fact]
    public void Fill_OfAFilteredToneChannel_PlaysTheTable_NotTheTones()
    {
        // The order of tests inside Fill matters: a filtered stimulus keeps its kind underneath, and
        // "Tones" is exactly the kind Fill has a fast path for. Taking that path would play the
        // unfiltered tone with the table sitting unused beside it.
        var samples = new float[64];
        for (int i = 0; i < samples.Length; i++)
            samples[i] = 0.1f * (i + 1);
        var table = new FilteredStimulusTable(samples, samples[^1], SampleRateHz);

        var channel = new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, 0.0)]) { FilteredTable = table };
        var waveform = new Qa40xGeneratorWaveform(new Random(1), SampleRateHz);

        double[] filled = new double[64];
        waveform.Fill(channel, 0, filled);

        for (int i = 0; i < filled.Length; i++)
            Assert.Equal(waveform.ComputeSample(channel, i), filled[i]);
        Assert.Equal(samples[5], filled[5], 6);
    }

    [Fact]
    public void PlayTheSameTones_IsTrueOnlyWhereOneFillServesBothChannels()
    {
        // The transfer loops synthesize once and copy when this says so, so a wrong "yes" is one
        // channel silently playing the other's stimulus -- every "no" below is a case where the two
        // channels really would differ.
        GeneratorTone[] tones = [new(1000.0, -20.0), new(7000.0, -26.0, 0.5)];
        var a = new ChannelGeneratorConfig(true, tones);

        // The same list, and an equal list that is a different object: whoever builds the
        // configuration decides whether the channels share one, and it must not matter.
        Assert.True(Qa40xGeneratorWaveform.PlayTheSameTones(a, a));
        Assert.True(Qa40xGeneratorWaveform.PlayTheSameTones(a, new ChannelGeneratorConfig(true, [.. tones])));
        Assert.True(Qa40xGeneratorWaveform.PlayTheSameTones(
            a, new ChannelGeneratorConfig(true, [.. tones]) { Kind = GeneratorKind.Multitone }));

        // One field of one tone, each in turn.
        Assert.False(Qa40xGeneratorWaveform.PlayTheSameTones(
            a, new ChannelGeneratorConfig(true, [new(1000.0, -20.0), new(7000.0, -26.0, 0.25)])));
        Assert.False(Qa40xGeneratorWaveform.PlayTheSameTones(
            a, new ChannelGeneratorConfig(true, [new(1000.0, -20.0), new(7000.0, -27.0, 0.5)])));
        Assert.False(Qa40xGeneratorWaveform.PlayTheSameTones(
            a, new ChannelGeneratorConfig(true, [new(1000.0, -20.0), new(7001.0, -26.0, 0.5)])));

        // A different length, and the same tones in another order: the sum is formed in list order,
        // so a reordered list is not bit-identical even though it is the same signal.
        Assert.False(Qa40xGeneratorWaveform.PlayTheSameTones(a, new ChannelGeneratorConfig(true, [tones[0]])));
        Assert.False(Qa40xGeneratorWaveform.PlayTheSameTones(a, new ChannelGeneratorConfig(true, [tones[1], tones[0]])));

        // And everything that does not take the tone path at all, whatever its tone list says.
        Assert.False(Qa40xGeneratorWaveform.PlayTheSameTones(a, a with { Enabled = false }));
        Assert.False(Qa40xGeneratorWaveform.PlayTheSameTones(a with { Enabled = false }, a with { Enabled = false }));
        Assert.False(Qa40xGeneratorWaveform.PlayTheSameTones(a, a with { Kind = GeneratorKind.WhiteNoise }));
        Assert.False(Qa40xGeneratorWaveform.PlayTheSameTones(
            a, a with { FilteredTable = new FilteredStimulusTable(new float[8], 0.0f, SampleRateHz) }));
    }

    [Fact]
    public void TwoWhiteNoiseChannels_AreNeverTreatedAsOneWaveform()
    {
        // Said on its own because it is the case a later "share every kind" tidy-up would break:
        // white noise on two channels is two independent draws, and playing one draw on both would
        // make a pair of uncorrelated sources perfectly correlated with nothing on screen to say so.
        var noise = new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.WhiteNoise, Noise = new WhiteNoiseSettings() };

        Assert.False(Qa40xGeneratorWaveform.PlayTheSameTones(noise, noise));
    }

    [Fact]
    public void Fill_AfterALargerComb_DoesNotPlayItsLeftoverTones()
    {
        // The per-tone constants live in buffers that grow and never shrink, so the tone count has
        // to come from the configuration in hand and not from the buffer's length.
        const double rate = 48_000.0;
        var waveform = new Qa40xGeneratorWaveform(new Random(1), rate);
        var comb = new ChannelGeneratorConfig(
            true, MultitoneGenerator.Build(new MultitoneSettings { TonesPerOctave = 3, TotalRmsDbv = -20.0 }))
        {
            Kind = GeneratorKind.Multitone,
        };
        var single = new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -20.0)]);

        double[] filled = new double[256];
        waveform.Fill(comb, 0, filled);
        waveform.Fill(single, 0, filled);

        for (int i = 0; i < filled.Length; i++)
            Assert.Equal(waveform.ComputeSample(single, i), filled[i]);
    }

    private static double ZeroCrossingRateHz(ReadOnlySpan<float> samples, double sampleRateHz)
    {
        int crossings = 0;
        for (int i = 1; i < samples.Length; i++)
        {
            if ((samples[i - 1] < 0.0f) != (samples[i] < 0.0f))
                crossings++;
        }

        return crossings * sampleRateHz / samples.Length;
    }
}
