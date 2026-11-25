namespace Tonebench.Dsp;

/// <summary>
/// The mains line and every harmonic of it, as a constant-time membership test over bin indices —
/// so THD+N, SNR, the band RMS and the noise density can leave hum out of their integrals.
///
/// <para><b>Arithmetic rather than a list, and that is what makes the feature affordable.</b>
/// <see cref="PsdSpectrum.IntegrateExcluding"/> scans its exclusion ranges once <i>per bin</i>,
/// which is fine for the dozen-odd ranges a fundamental notch and its harmonics come to and
/// ruinous here: 60 Hz up to 20 kHz is 333 lines, and against the ~27 000 bins of a 20 Hz - 20 kHz
/// band at 1.46 Hz that is nine million membership tests per figure, per channel, per tick. The
/// lines sit at every integer multiple of one frequency, so membership is one rounding and one
/// comparison and no list exists at all.</para>
///
/// <para><b>What is excluded and not substituted.</b> The bins are dropped from the integral
/// rather than replaced with an estimate of the broadband noise that was underneath them, which is
/// exactly what the fundamental's own half-octave notch already does. It falls out differently for
/// the two kinds of figure and both callers' doc comments say so: a <i>density</i> is a mean over
/// the bins that were included (<see cref="BandIntegral.BinCount"/>), so dropping the hum is
/// unbiased - the answer is simply the mean of what is left - while the <i>total power</i> figures
/// also lose the noise that sat under the lobes. That second cost is already paid, and far more
/// heavily, by the fundamental's notch, which is wider than every hum lobe put together.</para>
///
/// <para><b>A hum-excluded figure is not a standard figure</b> and every reading taken through one
/// is qualified on screen and on paper. This type does not know that; it is recorded here because
/// it is the reason the setting is per measurement and defaults to off.</para>
/// </summary>
/// <param name="FrequencyHz">The mains fundamental - 50 or 60 Hz on a real bench.</param>
/// <param name="BinSizeHz">The spectrum's bin size, so <see cref="Covers"/> can work in bins.</param>
/// <param name="HalfWidthBins">
/// How far either side of a line counts as part of it. Always from
/// <see cref="HalfWidthBinsFor(WindowSums)"/> in production - see its remarks.
/// </param>
/// <param name="SignalBin">
/// The bin of the measured tone, which is never treated as hum however close it lands to a line;
/// -1 for none.
///
/// <para><b>The common case, not an edge one.</b> Every round test frequency on a 50 Hz bench is a
/// multiple of 50 -- 100, 200, 500, 1k, 2k, 5k, 10k -- so a 1 kHz tone sits on the <i>twentieth</i>
/// mains harmonic and, at 1.46 Hz bins, 0.34 of a bin from its centre: well inside a 5-bin lobe.
/// Without this the notch deletes the tone, and <see cref="SpectrumMetrics.BandRmsVrms"/> -- the one
/// figure with no fundamental notch of its own, meant to carry tone, distortion and noise alike --
/// read <b>-100.6 dBV for a -6 dBV tone</b> on the bench: a 94 dB error that looks exactly like a
/// dead input. Found by driving the running app on 2026-11-25; no synthetic test had put a tone on
/// a mains multiple.</para>
///
/// <para>It changes nothing for the noise figures, and that asymmetry is the point: THD+N, SNR and
/// the density already exclude the fundamental by their own notch or harmonic list, so sparing it
/// here puts nothing back into them. Only the band RMS moves, which is exactly where the tone
/// belongs.</para>
///
/// <para>The fundamental alone, deliberately -- its own harmonics land on mains multiples too, but
/// a harmonic is by definition below the tone and contributes nothing a band RMS can see.</para>
///
/// <para>Note <c>default</c> leaves this 0 rather than -1, which is harmless: bin 0 is DC, and
/// <see cref="Covers"/> never covers harmonic 0 anyway.</para>
/// </param>
public readonly record struct MainsNotch(
    double FrequencyHz, double BinSizeHz, int HalfWidthBins, int SignalBin = -1)
{
    /// <summary>
    /// The disabled value, whose <see cref="Covers"/> is false for every bin. This is
    /// <c>default</c> on purpose: it lets every <see cref="SpectrumMetrics"/> overload take
    /// <c>MainsNotch mains = default</c> and leaves every existing caller and test untouched.
    /// </summary>
    public static MainsNotch None => default;

    /// <summary>Whether this notch excludes anything at all. False for <see cref="None"/>.</summary>
    public bool IsEnabled => FrequencyHz > 0.0 && BinSizeHz > 0.0 && HalfWidthBins >= 0;

    /// <summary>The spacing between neighbouring lines, in bins. Zero when disabled.</summary>
    public double LineSpacingBins => IsEnabled ? FrequencyHz / BinSizeHz : 0.0;

    /// <summary>
    /// Whether <paramref name="bin"/> falls within <see cref="HalfWidthBins"/> of a mains line.
    ///
    /// <para>Harmonic 0 is DC and is never covered: bin 0 is not hum, and a band that starts near
    /// it is already held off by <see cref="WindowSums.DcGuardBins"/>. That also means the bins
    /// below the first line are left alone, which is right - their content is DC leakage rather
    /// than mains.</para>
    /// </summary>
    public bool Covers(int bin)
    {
        if (!IsEnabled)
            return false;

        // The measured tone is signal, whatever it happens to coincide with -- see SignalBin. Its
        // whole lobe is spared, not just its centre bin, or the notch would eat the skirts of the
        // very tone the band RMS exists to report.
        if (SignalBin >= 0 && Math.Abs(bin - SignalBin) <= HalfWidthBins)
            return false;

        double spacing = FrequencyHz / BinSizeHz;
        double harmonic = Math.Round(bin / spacing);
        if (harmonic < 1.0)
            return false;

        return Math.Abs(bin - harmonic * spacing) <= HalfWidthBins;
    }

    /// <summary>
    /// How wide one line's lobe is, in bins, for a given window.
    ///
    /// <para>Deliberately <see cref="WindowSums.DcGuardBins"/>' own expression
    /// (<c>round(2*ENBW) + 2</c>) rather than <see cref="HarmonicAnalyzer.DefaultSkirtHalfWidthBins"/>'
    /// fixed 3. That guard is <i>defined</i> as how far from a line the window's leakage has died
    /// away, and its doc comment carries the 61 dB that cost on real hardware when it was a bare
    /// "not bin 0" - which is the same quantity a notch around a line needs, and window-aware for
    /// free: 5 bins under Hann, 7 under Kaiser 7, 10 under Flat Top, where a fixed 3 would leave a
    /// Kaiser-windowed line's skirts inside the band.</para>
    ///
    /// <para>A line's lobe is a property of the window and not of the FFT size, which is why this
    /// is in bins and the same figure at every record length.</para>
    /// </summary>
    public static int HalfWidthBinsFor(WindowSums sums) => sums.DcGuardBins;

    /// <summary>
    /// Builds the notch for a spectrum, or answers false when this record is too short to resolve
    /// the lines at all.
    ///
    /// <para><b>The refusal is the point.</b> A line's lobe is a fixed number of bins while the
    /// spacing between lines is not: at 11.7 Hz bins (16384 points at 192 kHz) 50 Hz harmonics sit
    /// 4.3 bins apart against a 5-bin lobe, so every bin in the band is within a lobe of
    /// <i>something</i> and a notch would delete the whole measurement - silently, and reading as a
    /// noise floor tens of decibels too good. So the lines must be at least their own lobes apart
    /// (<c>spacing >= 2*halfWidth + 1</c>) before the notch is built, and the caller reports what it
    /// actually did rather than what it was asked to do.</para>
    ///
    /// <para>At the record lengths a noise measurement is taken with this never bites: 50 Hz at
    /// 1.46 Hz bins is 34 bins apart against an 11-bin requirement.</para>
    /// </summary>
    public static bool TryCreate(
        double frequencyHz, double binSizeHz, WindowSums sums, out MainsNotch notch, int signalBin = -1)
    {
        notch = None;
        if (!(frequencyHz > 0.0) || !(binSizeHz > 0.0))
            return false;

        int halfWidth = HalfWidthBinsFor(sums);
        double spacing = frequencyHz / binSizeHz;
        if (spacing < 2.0 * halfWidth + 1.0)
            return false;

        notch = new MainsNotch(frequencyHz, binSizeHz, halfWidth, signalBin);
        return true;
    }
}
