namespace Tonebench.Dsp.Tests;

/// <summary>
/// The tone-break check: a short dropout in a steady tone is found, and nothing a healthy record
/// holds -- distortion, noise, a DC offset, a frequency off by two clocks' drift -- is mistaken for
/// one. The second half is the half that matters: a check that fires on a good point retakes every
/// point of every sweep and changes no number.
/// </summary>
public class ToneBreakDetectorTests
{
    private static double[] Tone(
        int n, double fs, double freqHz, double ampPk, double h2 = 0.0, double h3 = 0.0,
        double noiseRms = 0.0, double offset = 0.0, int seed = 1)
    {
        var rng = new Random(seed);
        var x = new double[n];
        for (int i = 0; i < n; i++)
        {
            double t = i / fs;
            double w = 2.0 * Math.PI * freqHz * t + 0.4;
            x[i] = offset + ampPk * (Math.Cos(w) + h2 * Math.Cos(2.0 * w + 0.3) + h3 * Math.Cos(3.0 * w + 1.1));
            if (noiseRms > 0.0)
            {
                double u1 = 1.0 - rng.NextDouble(), u2 = rng.NextDouble();
                x[i] += noiseRms * Math.Sqrt(-2.0 * Math.Log(u1)) * Math.Cos(2.0 * Math.PI * u2);
            }
        }

        return x;
    }

    /// <summary>Silences the record from <paramref name="atSeconds"/> for <paramref name="lengthSeconds"/>, leaving the rest in its original phase -- what the M4 did.</summary>
    private static void Mute(double[] x, double fs, double atSeconds, double lengthSeconds)
    {
        int from = (int)(atSeconds * fs);
        int to = Math.Min(x.Length, from + (int)Math.Round(lengthSeconds * fs));
        for (int i = from; i < to; i++)
            x[i] = 0.0;
    }

    [Theory]
    [InlineData(192_000.0, 131_072, 1000.48828125)]
    [InlineData(192_000.0, 131_072, 20.0)]
    [InlineData(192_000.0, 131_072, 19_998.0)]
    [InlineData(48_000.0, 32_768, 1000.0)]
    [InlineData(48_000.0, 32_768, 19_000.0)]
    [InlineData(96_000.0, 4_096, 2_836.0)]
    public void ACleanDistortedTone_IsNotABreak(double fs, int n, double freqHz)
    {
        var x = Tone(n, fs, freqHz, 0.28, h2: 0.01, h3: 0.003, noiseRms: 1e-5, offset: -0.0045);

        var reading = ToneBreakDetector.Find(x, fs, freqHz);

        Assert.NotNull(reading);
        Assert.False(reading!.Value.IsBreak, $"deviation {reading.Value.Deviation:G4}");
        Assert.True(reading.Value.Deviation < 0.03, $"deviation {reading.Value.Deviation:G4}");
    }

    [Fact]
    public void ATonePlayedOnAnotherClock_IsNotABreak()
    {
        // The split bench: snapped to 1000.488 Hz on the capture's grid, arriving at 1000.40 Hz
        // through an 83 ppm slow DAC, over a whole 683 ms record.
        var x = Tone(131_072, 192_000.0, 1000.40, 0.28, h2: 1e-5);

        var reading = ToneBreakDetector.Find(x, 192_000.0, 1000.48828125);

        Assert.NotNull(reading);
        Assert.True(reading!.Value.Deviation < 0.01, $"deviation {reading.Value.Deviation:G4}");
    }

    [Theory]
    [InlineData(0.001)]
    [InlineData(0.005)]
    [InlineData(0.0005)]
    public void AShortDropout_IsABreak_AndSaysWhere(double lengthSeconds)
    {
        const double fs = 192_000.0;
        var x = Tone(131_072, fs, 1000.48828125, 0.28, h2: 1e-5, noiseRms: 1e-5);
        Mute(x, fs, 0.4211, lengthSeconds);

        var reading = ToneBreakDetector.Find(x, fs, 1000.48828125);

        Assert.NotNull(reading);
        Assert.True(reading!.Value.IsBreak, $"deviation {reading.Value.Deviation:G4} against {reading.Value.Threshold:G4}");
        Assert.InRange(reading.Value.AtSeconds, 0.4211 - 0.002, 0.4211 + lengthSeconds + 0.002);
    }

    [Fact]
    public void ADropoutOnAFortyEightKilohertzCard_IsABreak()
    {
        const double fs = 48_000.0;
        var x = Tone(32_768, fs, 997.0, 0.5, h3: 0.001, noiseRms: 3e-5);
        Mute(x, fs, 0.25, 0.001);

        Assert.True(ToneBreakDetector.Find(x, fs, 997.0)!.Value.IsBreak);
    }

    [Fact]
    public void ADropoutAtALowFrequency_IsFoundWhenItLastsAPeriod()
    {
        const double fs = 192_000.0;
        var x = Tone(262_144, fs, 50.0, 0.28);
        Mute(x, fs, 0.6, 0.02);

        Assert.True(ToneBreakDetector.Find(x, fs, 50.0)!.Value.IsBreak);
    }

    [Fact]
    public void ALevelStepPartWayThroughTheRecord_IsABreak()
    {
        // Not the fault this was written for, but the same kind of thing: a record that is part one
        // level and part another is not a record of one tone.
        const double fs = 96_000.0;
        var x = Tone(65_536, fs, 1000.0, 0.28);
        for (int i = 40_000; i < x.Length; i++)
            x[i] *= 0.5;

        Assert.True(ToneBreakDetector.Find(x, fs, 1000.0)!.Value.IsBreak);
    }

    [Fact]
    public void AOneSampleClick_IsNotABreak()
    {
        const double fs = 192_000.0;
        var x = Tone(131_072, fs, 1000.48828125, 0.28);
        x[60_000] += 0.28;

        Assert.False(ToneBreakDetector.Find(x, fs, 1000.48828125)!.Value.IsBreak);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(5)]
    public void AToneJustAboveTheNoise_NeverReadsItsOwnNoiseAsABreak(int seed)
    {
        // 6 dB of broadband SNR: the envelope is noisy, and the threshold has to follow it.
        const double fs = 192_000.0;
        var x = Tone(131_072, fs, 1000.48828125, 0.01, noiseRms: 0.01 / Math.Sqrt(2.0) / 2.0, seed: seed);

        var reading = ToneBreakDetector.Find(x, fs, 1000.48828125);

        Assert.False(reading is { IsBreak: true }, $"deviation {reading?.Deviation:G4} against {reading?.Threshold:G4}");
    }

    [Fact]
    public void ARecordThatIsMostlyNoise_IsNotJudged()
    {
        const double fs = 192_000.0;
        var x = Tone(131_072, fs, 1000.48828125, 1e-4, noiseRms: 1e-3);

        Assert.Null(ToneBreakDetector.Find(x, fs, 1000.48828125));
    }

    [Fact]
    public void ARecordThatIsMostlyHum_IsNotJudged()
    {
        // A crosstalk victim: the tone 40 dB under mains hum.
        const double fs = 192_000.0;
        var x = Tone(131_072, fs, 1000.48828125, 1e-5);
        for (int i = 0; i < x.Length; i++)
            x[i] += 1e-3 * Math.Sin(2.0 * Math.PI * 50.0 * i / fs);

        Assert.Null(ToneBreakDetector.Find(x, fs, 1000.48828125));
    }

    [Fact]
    public void ARecordShorterThanFourAveragingLengths_IsNotJudged()
    {
        // 20 Hz at 4096 points and 192 kHz: 21 ms against a 50 ms period.
        var x = Tone(4096, 192_000.0, 20.0, 0.28);

        Assert.Null(ToneBreakDetector.Find(x, 192_000.0, 20.0));
    }

    [Theory]
    [InlineData(0.0)]
    [InlineData(-5.0)]
    [InlineData(96_000.0)]
    [InlineData(double.NaN)]
    public void AFrequencyThatIsNoTone_IsNotJudged(double toneHz)
    {
        var x = Tone(8192, 192_000.0, 1000.0, 0.28);

        Assert.Null(ToneBreakDetector.Find(x, 192_000.0, toneHz));
    }

    [Theory]
    [InlineData(192_000.0, 1000.48828125)]
    [InlineData(192_000.0, 20_000.0)]
    [InlineData(48_000.0, 19_000.0)]
    [InlineData(44_100.0, 1000.0)]
    public void TheAveragingLength_IsAtLeastHalfAMillisecondAndAPeriod(double fs, double toneHz)
    {
        int length = ToneBreakDetector.AveragingLength(fs, toneHz);

        Assert.True(length >= fs * ToneBreakDetector.MinAveragingSeconds - 1, $"{length} samples");
        Assert.True(length >= fs / toneHz - 0.5, $"{length} samples");
        double periods = length * toneHz / fs;
        Assert.True(Math.Abs(periods - Math.Round(periods)) < 0.02, $"{periods} periods");
    }
}
