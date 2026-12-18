namespace Tonebench.Dsp;

/// <summary>
/// One mains line of one channel: the level at <c>Order</c> times the mains frequency, measured as a
/// harmonic is (<see cref="HarmonicAnalyzer.MeasureTone"/>), and the level the local noise alone
/// would read over the same skirt -- what the line has to clear to be a line at all.
/// </summary>
public readonly record struct MainsLine(int Order, double FrequencyHz, int Bin, double AmplitudeVrms, double FloorVrms)
{
    public double AmplitudeDbv => 20.0 * Math.Log10(Math.Max(AmplitudeVrms, double.Epsilon));

    public double FloorDbv => 20.0 * Math.Log10(Math.Max(FloorVrms, double.Epsilon));
}

/// <summary>
/// Every mains line of one channel's record. <see cref="Resolved"/> false means the record's bins
/// are too wide to separate one line from the next, and <see cref="Lines"/> is then empty;
/// <see cref="RequiredBinHz"/> is the widest bin that would.
/// </summary>
public sealed record MainsLineResult(double MainsHz, double BinSizeHz, bool Resolved, double RequiredBinHz, IReadOnlyList<MainsLine> Lines);

/// <summary>
/// The levels of the mains frequency and its multiples on one channel: what a power-supply rejection
/// reading compares between an amplifier's output and its supply rail.
///
/// <para><b>Every line from the fundamental up, not only the ripple's.</b> A full-wave rectifier
/// ripples at twice the mains frequency, so on a healthy supply the even lines carry the ripple; but a
/// half-wave or single-ended stage, a heater circuit or a ground loop puts the odd ones there too, and
/// which of them a DUT rejects is the question. The reading at each line is the ratio of the two
/// channels at that line, so it needs no knowledge of which of them is the ripple.</para>
///
/// <para><b>Measured exactly as a harmonic is</b> -- the same peak search, skirt sum and local-floor
/// subtraction -- so a mains line listed here and the same line in the harmonics table are one number.
/// The floor is the local noise density over the skirt's own bandwidth: a line within a few dB of it
/// is mostly noise, and a ratio taken against it is a bound rather than a reading.</para>
///
/// <para><b>Refused rather than smeared</b> when the bins are too wide: the floor is taken from the
/// bins flanking each line, out to <see cref="HarmonicAnalyzer.DefaultNoiseWindowBins"/> past its
/// guard, and with lines closer than <see cref="MinSpacingBins"/> the next line's skirt sits in that
/// window and its own skirt overlaps the line being measured.</para>
/// </summary>
public static class MainsLineAnalyzer
{
    /// <summary>How many lines are read: the mains frequency and its multiples to the tenth, 500 or 600 Hz.</summary>
    public const int LineCount = 10;

    /// <summary>
    /// The closest two lines may sit, in bins: the skirt, the guard and most of the noise window of one
    /// line clear of the next. A 50 Hz grid needs bins of 1.56 Hz or narrower.
    /// </summary>
    public const int MinSpacingBins = 32;

    public static MainsLineResult Analyze(PsdSpectrum psd, double mainsHz, int lineCount = LineCount)
    {
        double requiredBinHz = mainsHz / MinSpacingBins;
        if (!(mainsHz > 0.0) || !(psd.BinSizeHz > 0.0) || mainsHz / psd.BinSizeHz < MinSpacingBins)
            return new MainsLineResult(mainsHz, psd.BinSizeHz, false, requiredBinHz, []);

        int skirt = HarmonicAnalyzer.DefaultSkirtHalfWidthBins;
        int skirtBins = (2 * skirt) + 1;
        int lastBin = psd.ValuesV2PerHz.Length - 1 - skirt;

        var lines = new List<MainsLine>(lineCount);
        for (int order = 1; order <= lineCount; order++)
        {
            double freqHz = order * mainsHz;
            int expectedBin = psd.BinOfFrequency(freqHz);
            if (expectedBin > lastBin)
                break;

            var tone = HarmonicAnalyzer.MeasureTone(psd, expectedBin);
            double floorVrms = Math.Sqrt(tone.NoiseDensityV2PerHz * skirtBins * psd.BinSizeHz);
            lines.Add(new MainsLine(order, freqHz, tone.Bin, tone.AmplitudeVrms, floorVrms));
        }

        return new MainsLineResult(mainsHz, psd.BinSizeHz, true, requiredBinHz, lines);
    }
}
