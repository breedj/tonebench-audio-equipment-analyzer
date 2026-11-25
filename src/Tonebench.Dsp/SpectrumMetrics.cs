namespace Tonebench.Dsp;

/// <summary>
/// THD, THD+N, SNR, SINAD and band-limited noise floor, built on top of <see cref="Harmonic"/>
/// results (amplitude domain) and <see cref="PsdSpectrum"/> (power domain, for full-band
/// integration). THD+N notches the fundamental's bins out of the PSD sum rather than
/// subtracting V1² in the frequency domain — subtraction can go negative from rounding and
/// silently hides bugs; notching only ever removes bins that are actually there.
/// </summary>
public static class SpectrumMetrics
{
    /// <summary>
    /// Half-width of the fundamental's THD+N/SNR notch, in octaves — the notch spans
    /// [f0/2^n, f0·2^n]. Matches QuantAsylum's own PyQa40x (<c>compute_thdn_linear</c>'s
    /// <c>notch_octaves=0.5</c>).
    ///
    /// Deliberately octave-based rather than a fixed bin count. A tone's window skirts spread
    /// far past its main lobe when it doesn't land exactly on a bin, so the notch has to be much
    /// wider than the lobe used to *measure* it — qa40x-rs uses ±6 bins to measure and ±24 to
    /// exclude for the same reason. But a fixed bin count doesn't scale: ±24 bins is ±35 Hz at a
    /// 128k FFT and ±1125 Hz at a 4k one, where it would reach past H2 and notch real distortion
    /// out of THD+N. Half an octave is 0.71·f0 to 1.41·f0 at every FFT size, always clear of H2.
    /// </summary>
    public const double DefaultNotchOctaves = 0.5;

    public static double BinSizeHz(double sampleRateHz, int fftSize) => sampleRateHz / fftSize;

    public static int BinOfFrequency(double frequencyHz, double binSizeHz) =>
        (int)Math.Round(frequencyHz / binSizeHz);

    /// <summary>
    /// The bin range notched out around the fundamental for THD+N/SNR. Never narrower than
    /// <paramref name="minHalfWidthBins"/>, so a very low fundamental (where half an octave is
    /// only a bin or two) still has its whole lobe removed.
    /// </summary>
    public static BinRange FundamentalNotch(
        PsdSpectrum psd,
        Harmonic fundamental,
        double notchOctaves = DefaultNotchOctaves,
        int minHalfWidthBins = HarmonicAnalyzer.DefaultSkirtHalfWidthBins)
    {
        double centerHz = fundamental.Bin * psd.BinSizeHz;
        double factor = Math.Pow(2.0, Math.Max(0.0, notchOctaves));

        int lo = Math.Min(psd.BinOfFrequency(centerHz / factor), fundamental.Bin - minHalfWidthBins);
        int hi = Math.Max(psd.BinOfFrequency(centerHz * factor), fundamental.Bin + minHalfWidthBins);
        return new BinRange(lo, hi);
    }

    /// <summary>THD = sqrt(Σ V_h² for h=2..H) / V1. <paramref name="harmonics"/> must start with order 1 (the fundamental).</summary>
    public static double Thd(ReadOnlySpan<Harmonic> harmonics) => PartialThd(harmonics, fromOrder: 2);

    /// <summary>
    /// sqrt(Σ V_h² for h &gt;= <paramref name="fromOrder"/>) / V1 — <see cref="Thd"/> restricted to
    /// the harmonics at or above one order. <c>PartialThd(h, 2)</c> is THD itself.
    ///
    /// Exists for the "D6+" roll-up a THD-vs-frequency sweep plots: the individual 2nd..5th
    /// harmonics get their own traces, and everything from the 6th up is power-summed into one, so
    /// a chart doesn't carry eleven near-identical lines down in the grass. Power-summed rather
    /// than "the largest of them" because that is what makes the buckets add back up to THD:
    /// Thd² == PartialThd(2..5)² + PartialThd(6..)².
    ///
    /// Orders are read off <see cref="Harmonic.Order"/>, not from the span's indices, so a caller
    /// that trimmed the list still gets the right bucket.
    /// </summary>
    public static double PartialThd(ReadOnlySpan<Harmonic> harmonics, int fromOrder)
    {
        RequireFundamentalFirst(harmonics);
        if (fromOrder < 2)
            throw new ArgumentOutOfRangeException(nameof(fromOrder), fromOrder, "The fundamental is the reference, so a partial THD starts at order 2 or above.");

        double v1 = harmonics[0].AmplitudeVrms;
        double sumSquares = 0.0;
        for (int i = 1; i < harmonics.Length; i++)
        {
            if (harmonics[i].Order < fromOrder)
                continue;

            sumSquares += harmonics[i].AmplitudeVrms * harmonics[i].AmplitudeVrms;
        }

        return Math.Sqrt(sumSquares) / v1;
    }

    public static double ThdDb(ReadOnlySpan<Harmonic> harmonics) => 20.0 * Math.Log10(Thd(harmonics));

    /// <summary>
    /// THD+N = V(noise+distortion) / V1, where V(noise+distortion) is the PSD integrated across
    /// <paramref name="band"/> except the fundamental's ±skirtHalfWidthBins (the "notch").
    ///
    /// <paramref name="band"/> is the measurement bandwidth — see
    /// <see cref="PsdSpectrum.IntegrateVrmsExcluding"/> for why it is mandatory rather than
    /// defaulting to the whole spectrum.
    ///
    /// <para><paramref name="mains"/> additionally leaves the mains line and its harmonics out.
    /// That makes this a hum-excluded THD+N rather than a THD+N, which is why every reading taken
    /// through it is qualified on screen — and note the noise that sat <i>under</i> those lobes goes
    /// with them, exactly as it already does under the fundamental's much wider notch. See
    /// <see cref="MainsNotch"/>.</para>
    /// </summary>
    public static double ThdPlusN(PsdSpectrum psd, Harmonic fundamental, BinRange band, double notchOctaves = DefaultNotchOctaves, MainsNotch mains = default)
    {
        Span<BinRange> notch = [FundamentalNotch(psd, fundamental, notchOctaves)];
        double vNoiseAndDistortion = psd.IntegrateVrmsExcluding(notch, mains, band);
        return vNoiseAndDistortion / fundamental.AmplitudeVrms;
    }

    public static double ThdPlusNDb(PsdSpectrum psd, Harmonic fundamental, BinRange band, double notchOctaves = DefaultNotchOctaves, MainsNotch mains = default) =>
        20.0 * Math.Log10(ThdPlusN(psd, fundamental, band, notchOctaves, mains));

    /// <summary>SINAD = V1 / V(noise+distortion) = 1 / THD+N.</summary>
    public static double Sinad(PsdSpectrum psd, Harmonic fundamental, BinRange band, double notchOctaves = DefaultNotchOctaves, MainsNotch mains = default) =>
        1.0 / ThdPlusN(psd, fundamental, band, notchOctaves, mains);

    public static double SinadDb(PsdSpectrum psd, Harmonic fundamental, BinRange band, double notchOctaves = DefaultNotchOctaves, MainsNotch mains = default) =>
        -ThdPlusNDb(psd, fundamental, band, notchOctaves, mains);

    /// <summary>
    /// SNR = V1 / Vnoise, where Vnoise is the PSD integrated across <paramref name="band"/> except
    /// the fundamental AND harmonics 2..H (distortion is excluded from "noise", unlike THD+N).
    ///
    /// The fundamental gets the wide octave notch; the harmonics only get their own lobe removed.
    /// Widening the harmonic exclusions to match would start eating real noise bins for no gain —
    /// the point of excluding a harmonic here is just to keep its energy out of "noise".
    /// </summary>
    public static double Snr(
        PsdSpectrum psd,
        ReadOnlySpan<Harmonic> harmonics,
        BinRange band,
        double notchOctaves = DefaultNotchOctaves,
        int harmonicHalfWidthBins = HarmonicAnalyzer.DefaultSkirtHalfWidthBins,
        MainsNotch mains = default)
    {
        RequireFundamentalFirst(harmonics);

        Span<BinRange> excluded = harmonics.Length <= 32 ? stackalloc BinRange[harmonics.Length] : new BinRange[harmonics.Length];
        excluded[0] = FundamentalNotch(psd, harmonics[0], notchOctaves, harmonicHalfWidthBins);
        for (int i = 1; i < harmonics.Length; i++)
            excluded[i] = new BinRange(harmonics[i].Bin - harmonicHalfWidthBins, harmonics[i].Bin + harmonicHalfWidthBins);

        double vNoise = psd.IntegrateVrmsExcluding(excluded, mains, band);
        return harmonics[0].AmplitudeVrms / vNoise;
    }

    public static double SnrDb(
        PsdSpectrum psd,
        ReadOnlySpan<Harmonic> harmonics,
        BinRange band,
        double notchOctaves = DefaultNotchOctaves,
        int harmonicHalfWidthBins = HarmonicAnalyzer.DefaultSkirtHalfWidthBins,
        MainsNotch mains = default) =>
        20.0 * Math.Log10(Snr(psd, harmonics, band, notchOctaves, harmonicHalfWidthBins, mains));

    /// <summary>Band-limited noise floor: sqrt(Σ PSD·Δf) over [frequencyLoHz, frequencyHiHz].</summary>
    public static double BandNoiseFloorVrms(PsdSpectrum psd, double frequencyLoHz, double frequencyHiHz) =>
        psd.IntegrateVrms(frequencyLoHz, frequencyHiHz);

    /// <summary>
    /// The RMS of everything in <paramref name="band"/> — tone, distortion and noise alike — by
    /// Parseval over the PSD. The band-limited counterpart of the time-domain total RMS, and the
    /// figure a weighted PSD turns into "weighted RMS".
    ///
    /// <para><paramref name="mains"/> leaves the mains line and its harmonics out, and
    /// <paramref name="fillDensityV2PerHz"/> is what the removed bins are then <b>filled back in
    /// with</b> — normally <see cref="NoiseDensityV2PerHz(PsdSpectrum, ReadOnlySpan{Harmonic},
    /// BinRange, double, int, MainsNotch)"/>'s own answer for the same record.</para>
    ///
    /// <para><b>Filling is not optional dressing, and the figure that proves it was measured.</b>
    /// A mains notch takes out every line's lobe and the lines are dense: against the simulator at
    /// 1.46 Hz bins, 50 Hz up to 20 kHz is 400 lines of 11 bins each — <b>a third of the band</b> —
    /// so leaving the holes empty read <b>1.66 dB below</b> the same bench's hum-free RMS, which is
    /// 10·log10(0.68) exactly. A bias on a number somebody is about to publish, not a rounding, and
    /// one that moves with the bin size and the mains frequency so a reader cannot correct for it.
    /// </para>
    ///
    /// <para><b>Why a supplied density rather than this band's own mean.</b> Scaling the integral by
    /// bins/included-bins is the same arithmetic <i>only</i> when the band is noise: it multiplies
    /// up whatever is there, so a tone in the band is inflated by the notch too (measured: a tone
    /// read 0.0800 V against its true 0.0707 with 22 % of the bins excluded). The density passed in
    /// has already had the fundamental and the harmonics taken out of it, so it is a noise level
    /// rather than a level, and filling with it leaves a tone's own power exactly where it was.
    /// Null fills nothing, which is the honest answer for a caller that has no noise estimate.</para>
    ///
    /// <para>Deliberately <i>not</i> done for <see cref="ThdPlusN"/> and <see cref="Snr"/>: those
    /// have excluded the fundamental's half-octave notch without compensation since they were
    /// written, and filling only the mains part of their exclusion would make one figure two
    /// conventions at once.</para>
    /// </summary>
    public static double BandRmsVrms(
        PsdSpectrum psd, BinRange band, MainsNotch mains = default, double? fillDensityV2PerHz = null)
    {
        var integral = psd.Integrate(mains, band);
        double powerV2 = Math.Max(0.0, integral.PowerV2);

        if (mains.IsEnabled && fillDensityV2PerHz is { } density && density > 0.0)
        {
            int removed = psd.BinCountOf(band) - integral.BinCount;
            if (removed > 0)
                powerV2 += removed * density * psd.BinSizeHz;
        }

        return Math.Sqrt(powerV2);
    }

    /// <summary>
    /// Noise density in V²/Hz: the mean PSD over the bins of <paramref name="band"/> that SNR's
    /// exclusions leave in — the fundamental's octave notch and each harmonic's lobe removed, exactly
    /// <see cref="Snr"/>'s set. A mean over the included bins rather than power over the band's
    /// nominal width, because the notch is a sizeable fraction of a narrow band and the pipeline
    /// finds a "fundamental" in every record, generator on or off. Zero when nothing was included.
    ///
    /// <para><paramref name="mains"/> leaves the mains line and its harmonics out as well, and
    /// <b>being a mean this is the one figure the exclusion costs nothing</b>: the hum's bins leave
    /// the numerator and the denominator together, so what comes back is the mean density of the
    /// bins that are left — which is the answer somebody quoting a noise figure wanted in the first
    /// place. See <see cref="MainsNotch"/>.</para>
    /// </summary>
    public static double NoiseDensityV2PerHz(
        PsdSpectrum psd,
        ReadOnlySpan<Harmonic> harmonics,
        BinRange band,
        double notchOctaves = DefaultNotchOctaves,
        int harmonicHalfWidthBins = HarmonicAnalyzer.DefaultSkirtHalfWidthBins,
        MainsNotch mains = default)
    {
        RequireFundamentalFirst(harmonics);

        Span<BinRange> excluded = harmonics.Length <= 32 ? stackalloc BinRange[harmonics.Length] : new BinRange[harmonics.Length];
        excluded[0] = FundamentalNotch(psd, harmonics[0], notchOctaves, harmonicHalfWidthBins);
        for (int i = 1; i < harmonics.Length; i++)
            excluded[i] = new BinRange(harmonics[i].Bin - harmonicHalfWidthBins, harmonics[i].Bin + harmonicHalfWidthBins);

        return DensityOf(psd.IntegrateExcluding(excluded, mains, band), psd.BinSizeHz);
    }

    /// <summary>Noise density over the whole of <paramref name="band"/>, for a record with no fundamental to notch.</summary>
    public static double NoiseDensityV2PerHz(PsdSpectrum psd, BinRange band, MainsNotch mains = default) =>
        DensityOf(psd.Integrate(mains, band), psd.BinSizeHz);

    private static double DensityOf(BandIntegral integral, double binSizeHz) =>
        integral.BinCount == 0 ? 0.0 : Math.Max(0.0, integral.PowerV2) / (integral.BinCount * binSizeHz);

    private static void RequireFundamentalFirst(ReadOnlySpan<Harmonic> harmonics)
    {
        if (harmonics.Length < 1)
            throw new ArgumentException("At least the fundamental (order 1) is required.", nameof(harmonics));
        if (harmonics[0].Order != 1)
            throw new ArgumentException("harmonics[0] must be order 1 (the fundamental).", nameof(harmonics));
    }
}
