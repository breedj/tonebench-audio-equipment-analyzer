using Tonebench.App.Streaming;
using Tonebench.Dsp;
using Tonebench.Dsp.Fft;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// <see cref="SpectrumPipelineOptions.MainsExclusion"/> through the analyzer: that the option
/// reaches all four noise figures, that the frame reports what was <i>done</i> rather than what was
/// asked for, and — the half that is easiest to break and hardest to notice — that the hum stays
/// measured, so it is still drawn and still listed under Other peaks.
///
/// <para>Built on <see cref="SpectrumRecordAnalyzer.Analyze"/> directly rather than on the
/// streaming harness beside it: what is being tested is the seam from options to figures, and a
/// record this long takes the better part of a second to arrive over a simulated stream.</para>
/// </summary>
public class MainsExclusionAnalysisTests
{
    private const double SampleRateHz = 48_000.0;
    private const int FftSize = 32768;          // 1.46 Hz bins, so 50 Hz lines are 34 bins apart
    private const double MainsHz = 50.0;
    private const double ToneHz = 997.0;        // clear of every mains harmonic

    private static SpectrumPipelineOptions Options(bool excludeMains, double frequencyHz = MainsHz) =>
        new()
        {
            FftSize = FftSize,
            Window = WindowType.Hann,
            Averaging = AveragingMode.Off,
            MeasurementLoFreqHz = 20.0,
            MeasurementHiFreqHz = 20_000.0,
            MainsExclusion = excludeMains ? new MainsExclusionSpec(true, frequencyHz) : null,
        };

    /// <summary>A tone, a white floor and 50 Hz hum with three harmonics — the simulator's own shape.</summary>
    private static double[] Samples(bool withHum = true, double humDbv = -60.0, double toneHz = ToneHz)
    {
        var samples = new double[FftSize];
        var random = new Random(4242);
        double sigma = 0.0001;
        for (int n = 0; n < FftSize; n++)
        {
            // Box-Muller, enough of a floor for the density to be a real number.
            double u1 = 1.0 - random.NextDouble();
            double u2 = random.NextDouble();
            samples[n] = sigma * Math.Sqrt(-2.0 * Math.Log(u1)) * Math.Cos(2.0 * Math.PI * u2);
            samples[n] += 0.1 * Math.Cos(2.0 * Math.PI * toneHz * n / SampleRateHz);
        }

        if (withHum)
        {
            double peak = Math.Pow(10.0, humDbv / 20.0) * Math.Sqrt(2.0);
            for (int harmonic = 1; harmonic <= 4; harmonic++)
            {
                double amplitude = peak * Math.Pow(10.0, -6.0 * (harmonic - 1) / 20.0);
                for (int n = 0; n < FftSize; n++)
                    samples[n] += amplitude * Math.Cos(2.0 * Math.PI * harmonic * MainsHz * n / SampleRateHz);
            }
        }

        return samples;
    }

    private static RecordAnalysis Analyze(double[] samples, SpectrumPipelineOptions options) =>
        SpectrumRecordAnalyzer.Analyze(samples, SampleRateHz, options, new FftFlatBackend());

    /// <summary>
    /// A test tone that lands <b>on</b> a mains multiple stays in the band RMS.
    ///
    /// <para>The bug this exists for, found by driving the running app on 2026-11-25 and not by any
    /// test, because every test here used <see cref="ToneHz"/> = 997 -- chosen, as its own comment
    /// says, to be clear of every mains harmonic. On a 50 Hz bench that is the unusual case: 100,
    /// 200, 500, 1k, 2k, 5k and 10k are all multiples of 50, so the tone almost anyone types lands
    /// on a line. 1 kHz is the <i>twentieth</i> harmonic, and the notch deleted it: a -6 dBV tone's
    /// band RMS read -100.6 dBV, which reads as a dead input.</para>
    ///
    /// <para>Asserted against the <i>unnotched</i> figure rather than a constant, because what the
    /// notch may do to the band RMS is take out the hum -- a decibel or so here -- and what it may
    /// not do is take out the tone.</para>
    /// </summary>
    [Fact]
    public void AToneSittingOnAMainsHarmonic_StaysInTheBandRms()
    {
        const double onGridToneHz = 1000.0;   // 50 Hz x 20
        var samples = Samples(withHum: true, toneHz: onGridToneHz);

        var plain = Analyze(samples, Options(excludeMains: false));
        var notched = Analyze(samples, Options(excludeMains: true));

        Assert.True(notched.Noise.MainsExcluded);
        Assert.True(
            notched.Noise.BandRmsDbv > plain.Noise.BandRmsDbv - 1.0,
            $"the tone was notched out: band RMS {plain.Noise.BandRmsDbv:F2} -> {notched.Noise.BandRmsDbv:F2} dBV");

        // And it is still the tone that is being reported, not a noise floor standing in for it.
        Assert.NotNull(notched.Meters);
        Assert.Equal(onGridToneHz, notched.Meters!.FundamentalFreqHz, 0);
    }

    /// <summary>
    /// Sparing the tone changes the <i>noise</i> figures by nothing at all, which is what makes it
    /// safe: THD+N, SNR and the density already take the fundamental out by their own notch or
    /// harmonic list, so there is nothing for this to put back.
    /// </summary>
    [Fact]
    public void SparingTheTone_LeavesTheNoiseFiguresWhereTheyWere()
    {
        var samples = Samples(withHum: true, toneHz: 1000.0);
        var notched = Analyze(samples, Options(excludeMains: true));

        // The same record with the tone one bin off the grid: its noise figures must agree, because
        // the only thing SignalBin can change is whether the tone itself was counted.
        double offGridHz = 1000.0 + (SampleRateHz / FftSize);
        var offGrid = Analyze(Samples(withHum: true, toneHz: offGridHz), Options(excludeMains: true));

        Assert.True(
            Math.Abs(notched.Noise.NoiseDensityDbvPerRootHz - offGrid.Noise.NoiseDensityDbvPerRootHz) < 1.0,
            $"density {notched.Noise.NoiseDensityDbvPerRootHz:F2} vs {offGrid.Noise.NoiseDensityDbvPerRootHz:F2} dBV/sqrt(Hz)");
        Assert.True(
            Math.Abs(notched.Meters!.SnrDb - offGrid.Meters!.SnrDb) < 1.0,
            $"SNR {notched.Meters.SnrDb:F2} vs {offGrid.Meters.SnrDb:F2} dB");
    }

    [Fact]
    public void WithTheExclusionOn_EveryNoiseFigureImproves_AndTheFrameSaysItWasDone()
    {
        var samples = Samples();
        var withHum = Analyze(samples, Options(excludeMains: false));
        var notched = Analyze(samples, Options(excludeMains: true));

        Assert.False(withHum.Noise.MainsExcluded);
        Assert.True(notched.Noise.MainsExcluded);
        Assert.Equal(50.0f, notched.Noise.MainsFrequencyHz);

        // The band RMS and the density both fall, the density by the most: it is a mean over what
        // is left, where the RMS still carries the tone.
        Assert.True(
            notched.Noise.NoiseDensityDbvPerRootHz < withHum.Noise.NoiseDensityDbvPerRootHz - 3.0,
            $"density {withHum.Noise.NoiseDensityDbvPerRootHz:F2} -> {notched.Noise.NoiseDensityDbvPerRootHz:F2} dBV/sqrt(Hz)");
        Assert.True(notched.Noise.BandRmsDbv <= withHum.Noise.BandRmsDbv);

        // And so do the two figures that live on the meters frame.
        Assert.NotNull(withHum.Meters);
        Assert.NotNull(notched.Meters);
        Assert.True(
            notched.Meters!.ThdNPercent < withHum.Meters!.ThdNPercent,
            $"THD+N {withHum.Meters.ThdNPercent:F6} -> {notched.Meters.ThdNPercent:F6} %");
        Assert.True(
            notched.Meters.SnrDb > withHum.Meters.SnrDb,
            $"SNR {withHum.Meters.SnrDb:F2} -> {notched.Meters.SnrDb:F2} dB");
    }

    [Fact]
    public void TheExclusionLeavesTheHumMeasured_SoItIsStillDrawnAndStillListed()
    {
        // The half that is easy to break: only the *integrals* change. The trace, the harmonics and
        // the other-peaks list are all read off the unweighted, unnotched PSD, so a reader can still
        // see the hum they have chosen to leave out of the figures.
        var samples = Samples();
        var notched = Analyze(samples, Options(excludeMains: true));
        var plain = Analyze(samples, Options(excludeMains: false));

        int humBin = (int)Math.Round(MainsHz / (SampleRateHz / FftSize));
        Assert.Equal(plain.Dbv[humBin], notched.Dbv[humBin], 9);
        Assert.True(notched.Dbv[humBin] > -80.0, $"the hum should still be on the trace, it reads {notched.Dbv[humBin]:F1} dBV");

        // Other peaks is where hum surfaces by name, and it is unchanged.
        Assert.NotNull(notched.Meters);
        Assert.NotNull(plain.Meters);
        Assert.Equal(plain.Meters!.OtherPeaks.Length, notched.Meters!.OtherPeaks.Length);
        Assert.Contains(notched.Meters.OtherPeaks, p => Math.Abs(p.FreqHz - MainsHz) < 2.0);

        // THD is an amplitude-domain figure off the same unnotched PSD, so it must not move at all.
        Assert.Equal(plain.Meters.ThdPercent, notched.Meters.ThdPercent, 6);
    }

    [Fact]
    public void WithNoHumToExclude_TheFiguresAreUnchanged()
    {
        var samples = Samples(withHum: false);

        var plain = Analyze(samples, Options(excludeMains: false));
        var notched = Analyze(samples, Options(excludeMains: true));

        // Not bit-identical -- the notch really does drop those bins' own floor -- but the density
        // is a mean, so taking a few per cent of the bins out of it changes nothing a reader sees.
        Assert.Equal(plain.Noise.NoiseDensityDbvPerRootHz, notched.Noise.NoiseDensityDbvPerRootHz, 1);
    }

    [Fact]
    public void AtAFrequencyTheRecordCannotResolve_TheFrameReportsItWasNotDone()
    {
        // 1.46 Hz bins resolve 50 Hz lines comfortably; 2 Hz lines are 1.4 bins apart against a
        // 5-bin lobe, so every bin in the band would be inside some lobe. MainsNotch.TryCreate
        // refuses, and the frame has to say so rather than claiming a notch.
        var notched = Analyze(Samples(), Options(excludeMains: true, frequencyHz: 2.0));

        Assert.False(notched.Noise.MainsExcluded);
        Assert.Equal(0.0f, notched.Noise.MainsFrequencyHz);

        var plain = Analyze(Samples(), Options(excludeMains: false));
        Assert.Equal(plain.Noise.NoiseDensityDbvPerRootHz, notched.Noise.NoiseDensityDbvPerRootHz, 6);
    }

    [Fact]
    public void WithNoExclusionAsked_TheFiguresAreExactlyWhatTheyWereBefore()
    {
        // MainsExclusion = null is the path every measurement saved before this feature takes, and
        // it must be the unnotched arithmetic to the last bit.
        var samples = Samples();
        var withNull = Analyze(samples, Options(excludeMains: false));
        var withDisabledSpec = Analyze(samples, Options(excludeMains: false) with
        {
            MainsExclusion = new MainsExclusionSpec(false, MainsHz),
        });

        Assert.Equal(withNull.Noise.BandRmsDbv, withDisabledSpec.Noise.BandRmsDbv);
        Assert.Equal(withNull.Noise.NoiseDensityDbvPerRootHz, withDisabledSpec.Noise.NoiseDensityDbvPerRootHz);
        Assert.False(withDisabledSpec.Noise.MainsExcluded);
    }
}
