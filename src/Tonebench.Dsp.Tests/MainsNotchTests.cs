using System.Numerics;
using Tonebench.Dsp.Fft;

namespace Tonebench.Dsp.Tests;

/// <summary>
/// The mains notch: which bins it covers, when it refuses to exist, and what excluding it does to
/// the noise figures.
///
/// <para>Its own grid rather than <c>NoiseFigureMetricsTests</c>', because that class runs at 10 Hz
/// bins where 50 Hz lines sit five bins apart and <see cref="MainsNotch.TryCreate"/> rightly
/// refuses — which is itself one of the cases below.</para>
/// </summary>
public class MainsNotchTests
{
    private const int FftSize = 8192;
    private const double SampleRateHz = 8192.0;  // 1 Hz bins
    private const double BinSizeHz = SampleRateHz / FftSize;
    private const double MainsHz = 50.0;
    private const double BandLoHz = 20.0;
    private const double BandHiHz = 2000.0;

    private static WindowSums HannSums => Window.Get(WindowType.Hann, FftSize).Sums;

    private static PsdSpectrum Psd(double[] samples, double[] psdBuffer)
    {
        var w = Window.Get(WindowType.Hann, FftSize);
        var windowed = new double[FftSize];
        Window.Apply(samples, w, windowed);
        var spectrum = new Complex[FftSize / 2 + 1];
        new FftFlatBackend().Forward(windowed, spectrum);
        return PsdSpectrum.Compute(spectrum, SampleRateHz, w.Sums, psdBuffer);
    }

    private static MainsNotch Notch()
    {
        Assert.True(MainsNotch.TryCreate(MainsHz, BinSizeHz, HannSums, out var notch));
        return notch;
    }

    [Fact]
    public void Covers_TheLineAndItsLobe_AndNothingBetweenTheLines()
    {
        var notch = Notch();
        int halfWidth = notch.HalfWidthBins;

        // 1 Hz bins and a 50 Hz fundamental: lines land exactly on bins 50, 100, 150...
        foreach (int line in new[] { 50, 100, 150, 1000, 2000 })
        {
            Assert.True(notch.Covers(line));
            Assert.True(notch.Covers(line - halfWidth));
            Assert.True(notch.Covers(line + halfWidth));
            Assert.False(notch.Covers(line - halfWidth - 1));
            Assert.False(notch.Covers(line + halfWidth + 1));
        }

        // The middle of a gap is a long way from either neighbour.
        Assert.False(notch.Covers(75));
        Assert.False(notch.Covers(125));
    }

    [Fact]
    public void Covers_IsFalseForDcAndForTheBinsBelowTheFirstLine()
    {
        var notch = Notch();

        // Harmonic 0 is DC, not hum. The bins under it are the window's own leakage from a DC
        // offset, which BandOf's DcGuardBins already holds a band off; they are not this notch's.
        Assert.False(notch.Covers(0));
        Assert.False(notch.Covers(1));
        Assert.False(notch.Covers(20));
        Assert.False(notch.Covers((int)MainsHz - notch.HalfWidthBins - 1));
    }

    [Fact]
    public void None_CoversNothing_SoTheDefaultIsTheUnnotchedPath()
    {
        var none = MainsNotch.None;

        Assert.False(none.IsEnabled);
        Assert.Equal(default, none);
        for (int bin = 0; bin < 4096; bin++)
            Assert.False(none.Covers(bin));
    }

    [Fact]
    public void Covers_AtSixtyHertz_FollowsThatSpacingInstead()
    {
        Assert.True(MainsNotch.TryCreate(60.0, BinSizeHz, HannSums, out var notch));

        Assert.True(notch.Covers(60));
        Assert.True(notch.Covers(120));
        Assert.True(notch.Covers(600));
        Assert.False(notch.Covers(50));
        Assert.False(notch.Covers(90));
    }

    [Fact]
    public void Covers_OnAGridWhereLinesDoNotLandOnBins_StillFindsThem()
    {
        // 1.46 Hz bins, the app's own 131072 points at 192 kHz: 50 Hz is bin 34.13, so no line
        // after the first sits on an integer bin and the rounding is what has to be right.
        const double binSizeHz = 192000.0 / 131072.0;
        Assert.True(MainsNotch.TryCreate(MainsHz, binSizeHz, HannSums, out var notch));

        for (int harmonic = 1; harmonic <= 20; harmonic++)
        {
            int nearest = (int)Math.Round(harmonic * MainsHz / binSizeHz);
            Assert.True(notch.Covers(nearest));
        }

        Assert.InRange(notch.LineSpacingBins, 34.0, 34.2);
    }

    [Fact]
    public void HalfWidthBinsFor_IsTheDcGuardsOwnArithmetic_AndFollowsTheWindow()
    {
        // The same expression DcGuardBins uses, so a line's lobe and a band's distance from DC
        // cannot come to disagree about how far a window leaks.
        foreach (var windowType in new[] { WindowType.Hann, WindowType.Kaiser7, WindowType.FlatTop })
        {
            var sums = Window.Get(windowType, FftSize).Sums;
            Assert.Equal(sums.DcGuardBins, MainsNotch.HalfWidthBinsFor(sums));
        }

        // And it really does widen with the window rather than being a constant.
        Assert.True(MainsNotch.HalfWidthBinsFor(Window.Get(WindowType.FlatTop, FftSize).Sums)
            > MainsNotch.HalfWidthBinsFor(Window.Get(WindowType.Hann, FftSize).Sums));
    }

    [Fact]
    public void TryCreate_OnARecordTooShortToResolveTheLines_Refuses()
    {
        // 10 Hz bins: 50 Hz lines are 5 bins apart against a 5-bin lobe, so every bin in the band
        // would be inside some line's lobe and the notch would delete the whole measurement.
        Assert.False(MainsNotch.TryCreate(MainsHz, 10.0, HannSums, out var notch));
        Assert.Equal(MainsNotch.None, notch);

        // One that is comfortably resolvable is accepted.
        Assert.True(MainsNotch.TryCreate(MainsHz, 1.0, HannSums, out _));
    }

    [Fact]
    public void TryCreate_RefusesANonPositiveFrequencyOrBinSize()
    {
        Assert.False(MainsNotch.TryCreate(0.0, BinSizeHz, HannSums, out _));
        Assert.False(MainsNotch.TryCreate(-50.0, BinSizeHz, HannSums, out _));
        Assert.False(MainsNotch.TryCreate(MainsHz, 0.0, HannSums, out _));
    }

    /// <summary>
    /// The feature, stated as the pair of readings a user takes. A calibrated white floor plus hum:
    /// with the notch the density comes back to the floor's own figure, and without it the density
    /// reads high. <b>Both directions matter</b> — a notch that quietly did nothing would pass the
    /// first assertion on its own.
    /// </summary>
    [Fact]
    public void NoiseDensity_WithTheMainsExcluded_ReturnsToTheFloorUnderTheHum()
    {
        const double sigma = 0.001;
        const int records = 32;
        int specLen = FftSize / 2 + 1;

        double[] MeanPsd(bool withHum)
        {
            var mean = new double[specLen];
            for (int r = 0; r < records; r++)
            {
                var samples = TestSignals.GaussianWhiteNoise(FftSize, sigma, seed: 500 + r);
                if (withHum)
                {
                    // 50 Hz at 5 mV with harmonics 6 dB apart, the simulator's own hum shape. Well
                    // clear of this floor on purpose: the hum lobes are only ~4 % of the band's
                    // bins, so a hum merely comparable with the floor lifts the density by a few
                    // decibels and the test would be asserting against its own arithmetic rather
                    // than against something a reader would notice.
                    for (int harmonic = 1; harmonic <= 8; harmonic++)
                    {
                        double amplitude = 0.005 * Math.Pow(10.0, -6.0 * (harmonic - 1) / 20.0);
                        int bin = (int)Math.Round(harmonic * MainsHz / BinSizeHz);
                        for (int n = 0; n < FftSize; n++)
                            samples[n] += amplitude * Math.Cos(2.0 * Math.PI * bin * n / FftSize);
                    }
                }

                var psd = Psd(samples, new double[specLen]);
                for (int k = 0; k < specLen; k++)
                    mean[k] += psd.ValuesV2PerHz[k] / records;
            }

            return mean;
        }

        var sums = HannSums;
        var clean = PsdSpectrum.FromValues(MeanPsd(withHum: false), SampleRateHz, BinSizeHz, sums);
        var hummy = PsdSpectrum.FromValues(MeanPsd(withHum: true), SampleRateHz, BinSizeHz, sums);
        var band = clean.BandOf(BandLoHz, BandHiHz);
        var notch = Notch();

        double cleanDensity = SpectrumMetrics.NoiseDensityV2PerHz(clean, band);
        double hummyDensity = SpectrumMetrics.NoiseDensityV2PerHz(hummy, band);
        double notchedDensity = SpectrumMetrics.NoiseDensityV2PerHz(hummy, band, notch);

        // Without the notch the hum lifts the density well clear of the floor.
        double liftDb = 10.0 * Math.Log10(hummyDensity / cleanDensity);
        Assert.True(liftDb > 10.0, $"the hum should lift the density, but it moved {liftDb:F2} dB");

        // With it, the answer is the floor's own density again.
        double errorDb = 10.0 * Math.Log10(notchedDensity / cleanDensity);
        Assert.InRange(errorDb, -0.3, 0.3);
    }

    [Fact]
    public void BandRms_WithTheMainsExcluded_DropsTheHumAndKeepsNearlyAllOfTheBand()
    {
        // A tone plus 50 Hz hum. 525 Hz sits half way between the 500 and 550 Hz lines -- 25 bins
        // from either on this grid, well clear of the 5-bin lobe -- so the two are separable and
        // the tone's own power must survive the notch untouched.
        int toneBin = (int)Math.Round(525.0 / BinSizeHz);
        int humBin = (int)Math.Round(MainsHz / BinSizeHz);
        var samples = TestSignals.CoherentTone(FftSize, (0.1, toneBin), (0.05, humBin));
        var psd = Psd(samples, new double[FftSize / 2 + 1]);
        var band = psd.BandOf(BandLoHz, BandHiHz);

        double all = SpectrumMetrics.BandRmsVrms(psd, band);
        double withoutHum = SpectrumMetrics.BandRmsVrms(psd, band, Notch());

        // Everything: both tones by Parseval. Without the hum: the 525 Hz tone alone. Nothing is
        // filled back in here because no noise density was supplied, which is the no-estimate path.
        Assert.Equal(Math.Sqrt((0.1 * 0.1 + 0.05 * 0.05) / 2.0), all, 4);
        Assert.Equal(0.1 / Math.Sqrt(2.0), withoutHum, 4);
    }

    /// <summary>
    /// The fill is what keeps a hum-excluded band RMS a figure <i>of that band</i>, and it must add
    /// only the missing bins' worth -- never scale up what is already there, which would multiply a
    /// tone in the band along with the noise.
    /// </summary>
    [Fact]
    public void BandRms_FillsTheNotchedBins_WithoutInflatingAToneInTheBand()
    {
        int toneBin = (int)Math.Round(525.0 / BinSizeHz);
        var samples = TestSignals.CoherentTone(FftSize, (0.1, toneBin));
        var psd = Psd(samples, new double[FftSize / 2 + 1]);
        var band = psd.BandOf(BandLoHz, BandHiHz);
        var notch = Notch();

        // A noise floor far below the tone: filling with it must move the tone's own RMS by nothing.
        double quietDensity = 1e-18;
        double filled = SpectrumMetrics.BandRmsVrms(psd, band, notch, quietDensity);
        Assert.Equal(0.1 / Math.Sqrt(2.0), filled, 4);

        // Scaling the integral instead -- the arithmetic that looks equivalent -- reads the tone
        // high by exactly the share of the band the notch removed. That is the case this guards.
        int removed = psd.BinCountOf(band) - psd.Integrate(notch, band).BinCount;
        Assert.True(removed > 0);
        double wouldHaveBeen = SpectrumMetrics.BandRmsVrms(psd, band, notch)
            * Math.Sqrt((double)psd.BinCountOf(band) / psd.Integrate(notch, band).BinCount);
        Assert.True(wouldHaveBeen > filled * 1.05,
            $"scaling should visibly inflate the tone, it gave {wouldHaveBeen:F4} against {filled:F4}");
    }

    /// <summary>
    /// The notched-out bins are filled back in at the noise density, so the band RMS stays a figure
    /// <i>of that band</i> rather than of whatever fraction of it the notch left behind.
    ///
    /// <para>A real bias and not a rounding, which is why it is asserted against the hum-free bench
    /// rather than against a tolerance: a mains notch takes out every line's lobe and the lines are
    /// dense. Found by running it -- at 1.46 Hz bins the lobes are a third of a 20 Hz - 20 kHz band,
    /// and leaving the holes empty read 1.66 dB below the same bench measured with no hum at
    /// all.</para>
    /// </summary>
    [Fact]
    public void BandRms_WithTheMainsExcluded_StillReadsTheWholeBandsWorthOfNoise()
    {
        const double sigma = 0.0005;
        const int records = 24;
        int specLen = FftSize / 2 + 1;

        var mean = new double[specLen];
        for (int r = 0; r < records; r++)
        {
            var psdOne = Psd(TestSignals.GaussianWhiteNoise(FftSize, sigma, seed: 900 + r), new double[specLen]);
            for (int k = 0; k < specLen; k++)
                mean[k] += psdOne.ValuesV2PerHz[k] / records;
        }

        var psd = PsdSpectrum.FromValues(mean, SampleRateHz, BinSizeHz, HannSums);
        var band = psd.BandOf(BandLoHz, BandHiHz);
        var notch = Notch();

        // The notch really does take a large share of the band out at this line spacing -- the
        // premise of the whole test.
        int bandBins = psd.BinCountOf(band);
        int includedBins = psd.Integrate(notch, band).BinCount;
        Assert.True(bandBins - includedBins > bandBins / 10,
            $"the notch should remove a sizeable share of the band, it removed {bandBins - includedBins} of {bandBins}");

        // And yet the figure is the same band RMS, because what was removed is filled back in at the
        // density of what was left. Against a flat floor with no hum in it at all, the two agree.
        double density = SpectrumMetrics.NoiseDensityV2PerHz(psd, band, notch);
        double plain = SpectrumMetrics.BandRmsVrms(psd, band);
        double notched = SpectrumMetrics.BandRmsVrms(psd, band, notch, density);
        double errorDb = 20.0 * Math.Log10(notched / plain);
        Assert.InRange(errorDb, -0.3, 0.3);

        // And without the fill it reads low by the share of the band that was removed -- the bug
        // this test exists for, stated so a future simplification cannot quietly reintroduce it.
        double unfilled = SpectrumMetrics.BandRmsVrms(psd, band, notch);
        double shortfallDb = 20.0 * Math.Log10(unfilled / plain);
        Assert.True(shortfallDb < -0.5, $"expected a visible shortfall without the fill, got {shortfallDb:F2} dB");
    }

    [Fact]
    public void BandRms_AndTheDensity_AgreeOverTheBand_NotchedOrNot()
    {
        // band RMS = density + 10*log10(bandwidth), which is what makes the two quotable together.
        // The scaling above is what keeps that true once bins have been excluded.
        const double sigma = 0.0005;
        int specLen = FftSize / 2 + 1;
        var mean = new double[specLen];
        for (int r = 0; r < 24; r++)
        {
            var psdOne = Psd(TestSignals.GaussianWhiteNoise(FftSize, sigma, seed: 1300 + r), new double[specLen]);
            for (int k = 0; k < specLen; k++)
                mean[k] += psdOne.ValuesV2PerHz[k] / 24;
        }

        var psd = PsdSpectrum.FromValues(mean, SampleRateHz, BinSizeHz, HannSums);
        var band = psd.BandOf(BandLoHz, BandHiHz);
        double bandwidthHz = psd.BinCountOf(band) * BinSizeHz;

        foreach (var notch in new[] { MainsNotch.None, Notch() })
        {
            double density = SpectrumMetrics.NoiseDensityV2PerHz(psd, band, notch);
            double rmsDb = 20.0 * Math.Log10(SpectrumMetrics.BandRmsVrms(psd, band, notch, density));
            double densityDb = 10.0 * Math.Log10(density);
            Assert.InRange(rmsDb - (densityDb + 10.0 * Math.Log10(bandwidthHz)), -0.05, 0.05);
        }
    }

    [Fact]
    public void TheNotchedIntegralsAgreeWithTheUnnotchedOnes_WhenNothingIsExcluded()
    {
        // MainsNotch.None must be exactly the path that existed before it, to the last bit --
        // every overload added here defaults to it.
        var samples = TestSignals.CoherentTone(FftSize, (0.5, 1000));
        var psd = Psd(samples, new double[FftSize / 2 + 1]);
        var band = psd.BandOf(BandLoHz, BandHiHz);

        Assert.Equal(SpectrumMetrics.BandRmsVrms(psd, band), SpectrumMetrics.BandRmsVrms(psd, band, MainsNotch.None));
        Assert.Equal(SpectrumMetrics.NoiseDensityV2PerHz(psd, band), SpectrumMetrics.NoiseDensityV2PerHz(psd, band, MainsNotch.None));
        Assert.Equal(psd.Integrate(band), psd.Integrate(MainsNotch.None, band));
    }
    /// <summary>
    /// The measured tone is never hum, however exactly it lands on a line -- see
    /// <see cref="MainsNotch.SignalBin"/>. Its whole lobe is spared, not just its centre bin.
    /// </summary>
    [Fact]
    public void TheSignalBin_AndItsWholeLobe_AreNeverCovered()
    {
        // 1 kHz on 50 Hz lines at 1.46 Hz bins: harmonic 20, dead on a line.
        const double binSizeHz = 1.46484375;
        int halfWidth = 5;
        int toneBin = (int)Math.Round(1000.0 / binSizeHz);

        var unprotected = new MainsNotch(50.0, binSizeHz, halfWidth);
        var spared = new MainsNotch(50.0, binSizeHz, halfWidth, toneBin);

        Assert.True(unprotected.Covers(toneBin), "the tone really does land on a line");
        Assert.False(spared.Covers(toneBin));

        // The lobe either side of it, which is what carries the tone's own skirts.
        for (int offset = -halfWidth; offset <= halfWidth; offset++)
            Assert.False(spared.Covers(toneBin + offset), $"offset {offset} should be spared");

        // And nothing else moves: the line below it is still hum.
        int lineBelow = (int)Math.Round(950.0 / binSizeHz);
        Assert.True(spared.Covers(lineBelow));
    }

    /// <summary>A negative signal bin means "no tone to spare", which is the default.</summary>
    [Fact]
    public void WithNoSignalBin_EveryLineIsStillCovered()
    {
        const double binSizeHz = 1.46484375;
        var notch = new MainsNotch(50.0, binSizeHz, 5, -1);
        Assert.True(notch.Covers((int)Math.Round(1000.0 / binSizeHz)));
    }

}
