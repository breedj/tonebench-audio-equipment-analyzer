using System.Numerics;

namespace Tonebench.Dsp;

/// <summary>A bin range, both ends inclusive, used to notch/exclude bins from a PSD integration.</summary>
public readonly record struct BinRange(int LoBinInclusive, int HiBinInclusive)
{
    public bool Contains(int bin) => bin >= LoBinInclusive && bin <= HiBinInclusive;
}

/// <summary>
/// Power-spectral-density normalisation: S_xx(f_k) = 2|X_k|² / (fs·S2), in V²/Hz. DC and
/// Nyquist have no mirror image so they carry half the weight of interior bins.
///
/// Deliberately a distinct type from <see cref="AmplitudeSpectrum"/> — see that type's
/// remarks. A ref struct: it borrows the caller's destination buffer, never allocates.
/// </summary>
public readonly ref struct PsdSpectrum
{
    private PsdSpectrum(ReadOnlySpan<double> valuesV2PerHz, double sampleRateHz, double binSizeHz, WindowSums sums)
    {
        ValuesV2PerHz = valuesV2PerHz;
        SampleRateHz = sampleRateHz;
        BinSizeHz = binSizeHz;
        Sums = sums;
    }

    public ReadOnlySpan<double> ValuesV2PerHz { get; }

    public double SampleRateHz { get; }

    public double BinSizeHz { get; }

    public WindowSums Sums { get; }

    /// <summary>
    /// Computes the one-sided PSD into <paramref name="destination"/> (must be exactly
    /// <c>spectrum.Length</c> long, i.e. N/2+1 for the N-point transform) and returns a
    /// view over it. No allocation.
    /// </summary>
    public static PsdSpectrum Compute(ReadOnlySpan<Complex> spectrum, double sampleRateHz, WindowSums sums, Span<double> destination)
    {
        if (destination.Length != spectrum.Length)
            throw new ArgumentException("Destination must match spectrum length.", nameof(destination));

        int nyquist = spectrum.Length - 1;
        for (int k = 0; k < spectrum.Length; k++)
        {
            double scale = k == 0 || k == nyquist ? 1.0 : 2.0;
            double magnitude = spectrum[k].Magnitude;
            destination[k] = scale * magnitude * magnitude / (sampleRateHz * sums.S2);
        }

        double binSizeHz = sampleRateHz / (2 * nyquist);
        return new PsdSpectrum(destination, sampleRateHz, binSizeHz, sums);
    }

    /// <summary>
    /// The PSD of a trace already held in the <i>amplitude-power</i> normalisation -- that is
    /// <c>(2|X|/S1)^2</c>, what <see cref="AmplitudeSpectrum.Compute"/> produces once squared, and
    /// what the pipeline averages, weights and retains for the display.
    ///
    /// <para>The two normalisations differ by the constant <c>S1^2 / (2 * fs * S2)</c>, <b>halved at
    /// DC and Nyquist</b> where <see cref="Compute"/> takes no doubling. That asymmetry is the
    /// whole reason this is a method rather than a multiply at the call site: get it wrong and only
    /// two bins of several hundred thousand are affected, both of them outside every measurement
    /// band, so nothing on screen would say so.</para>
    ///
    /// <para>This is the only place the two normalisations are related in code. <see cref="Compute"/>
    /// is the definition, and PsdSpectrumTests pins this against it bin for bin -- a drift between
    /// them would silently rescale every noise figure taken from a re-analysed capture, which is
    /// the one caller this exists for (see SpectrumPipeline.ReanalyseRetained).</para>
    /// </summary>
    public static PsdSpectrum FromAmplitudePower(
        ReadOnlySpan<double> amplitudePower, double sampleRateHz, double binSizeHz, WindowSums sums, Span<double> destination)
    {
        if (destination.Length != amplitudePower.Length)
            throw new ArgumentException("Destination must match the amplitude-power length.", nameof(destination));
        if (amplitudePower.Length < 2)
            throw new ArgumentException("Need at least a DC and a Nyquist bin.", nameof(amplitudePower));

        int nyquist = amplitudePower.Length - 1;
        double scale = sums.S1 * sums.S1 / (2.0 * sampleRateHz * sums.S2);
        for (int k = 0; k < amplitudePower.Length; k++)
            destination[k] = amplitudePower[k] * (k == 0 || k == nyquist ? 0.5 * scale : scale);

        return new PsdSpectrum(destination, sampleRateHz, binSizeHz, sums);
    }

    /// <summary>
    /// Wraps an already-computed PSD — e.g. the output of averaging several <see cref="Compute"/>
    /// results across ticks — without recomputing anything from a complex spectrum.
    /// <paramref name="valuesV2PerHz"/> is used as-is, in V²/Hz.
    /// </summary>
    public static PsdSpectrum FromValues(ReadOnlySpan<double> valuesV2PerHz, double sampleRateHz, double binSizeHz, WindowSums sums) =>
        new(valuesV2PerHz, sampleRateHz, binSizeHz, sums);

    public int BinOfFrequency(double frequencyHz) => (int)Math.Round(frequencyHz / BinSizeHz);

    /// <summary>
    /// The inclusive bin window covering [<paramref name="frequencyLoHz"/>, <paramref name="frequencyHiHz"/>],
    /// clamped to the spectrum. A caller asking for 0 Hz gets DC; any other band starts at
    /// <see cref="WindowSums.DcGuardBins"/> at the earliest, because the offset sitting in bin 0 of
    /// a DC-coupled input is orders of magnitude larger than the noise being measured and the
    /// window smears it over its main lobe. That guard used to be a bare "not bin 0", which is
    /// enough only while the bins are fine enough for the requested edge to land past the lobe on
    /// its own -- see DcGuardBins for the 61 dB this cost on real hardware when they were not.
    ///
    /// <para>The upper edge is deliberately left rounding to nearest. The error there is at most
    /// half a bin past the requested edge, with nothing enormous waiting on the other side of it,
    /// so changing it would move every stored figure for no measured gain.</para>
    /// </summary>
    public BinRange BandOf(double frequencyLoHz, double frequencyHiHz) =>
        new(
            Math.Max(frequencyLoHz > 0.0 ? Sums.DcGuardBins : 0, BinOfFrequency(frequencyLoHz)),
            Math.Min(ValuesV2PerHz.Length - 1, BinOfFrequency(frequencyHiHz)));

    /// <summary>The whole spectrum including DC — only for callers that genuinely want everything.</summary>
    public BinRange FullBand => new(0, ValuesV2PerHz.Length - 1);

    /// <summary>
    /// How many bins <paramref name="band"/> covers once clamped to this spectrum — the count an
    /// unnotched <see cref="Integrate(BinRange)"/> would report. What a caller needs to scale a
    /// notched integral back up to the whole band's worth.
    /// </summary>
    public int BinCountOf(BinRange band)
    {
        int lo = Math.Max(0, band.LoBinInclusive);
        int hi = Math.Min(ValuesV2PerHz.Length - 1, band.HiBinInclusive);
        return hi >= lo ? hi - lo + 1 : 0;
    }

    /// <summary>Parseval: sqrt(Σ PSD·Δf) over every bin in the spectrum.</summary>
    public double IntegrateVrms() => IntegrateVrms(0, ValuesV2PerHz.Length - 1);

    /// <summary>sqrt(Σ PSD·Δf) over [loBinInclusive, hiBinInclusive], clamped to the spectrum.</summary>
    public double IntegrateVrms(int loBinInclusive, int hiBinInclusive)
    {
        loBinInclusive = Math.Max(0, loBinInclusive);
        hiBinInclusive = Math.Min(ValuesV2PerHz.Length - 1, hiBinInclusive);

        double power = 0.0;
        for (int k = loBinInclusive; k <= hiBinInclusive; k++)
            power += ValuesV2PerHz[k] * BinSizeHz;

        return Math.Sqrt(Math.Max(0.0, power));
    }

    /// <summary>Band-limited noise floor: sqrt(Σ PSD·Δf) over [fLoHz, fHiHz].</summary>
    public double IntegrateVrms(double frequencyLoHz, double frequencyHiHz) =>
        IntegrateVrms(BinOfFrequency(frequencyLoHz), BinOfFrequency(frequencyHiHz));

    /// <summary>
    /// sqrt(Σ PSD·Δf) over every bin of <paramref name="band"/> NOT covered by
    /// <paramref name="excludedRanges"/> — the "notch" used by THD+N (excludes the fundamental)
    /// and SNR (excludes fundamental + harmonics).
    ///
    /// <paramref name="band"/> is the measurement bandwidth and is not optional by design. An
    /// unbounded version of this integration silently summed bin 0, and a DC-coupled input's
    /// few-mV offset then swamped the actual noise floor — on the bench that read THD+N ~33 dB
    /// worse than it really was (a 4.6 mV offset alone gives THD+N = -46.8 dB against a 1 V
    /// fundamental, versus -76.8 dB for the same trace with DC excluded).
    /// </summary>
    public double IntegrateVrmsExcluding(ReadOnlySpan<BinRange> excludedRanges, BinRange band) =>
        IntegrateVrmsExcluding(excludedRanges, MainsNotch.None, band);

    /// <summary>
    /// <see cref="IntegrateVrmsExcluding(ReadOnlySpan{BinRange}, BinRange)"/> with the mains line
    /// and its harmonics left out as well — see <see cref="MainsNotch"/> for why that is a notch
    /// rather than another entry in <paramref name="excludedRanges"/>.
    /// </summary>
    public double IntegrateVrmsExcluding(ReadOnlySpan<BinRange> excludedRanges, MainsNotch mains, BinRange band) =>
        Math.Sqrt(Math.Max(0.0, IntegrateExcluding(excludedRanges, mains, band).PowerV2));

    /// <summary>Σ PSD·Δf over <paramref name="band"/>, with the number of bins that went into it.</summary>
    public BandIntegral Integrate(BinRange band) => IntegrateExcluding(ReadOnlySpan<BinRange>.Empty, band);

    /// <summary>
    /// <see cref="Integrate(BinRange)"/> with the mains line and its harmonics left out. The bin
    /// count comes back short by whatever the notch removed, which is exactly what a density wants.
    /// </summary>
    public BandIntegral Integrate(MainsNotch mains, BinRange band) =>
        IntegrateExcluding(ReadOnlySpan<BinRange>.Empty, mains, band);

    /// <summary>
    /// Σ PSD·Δf over every bin of <paramref name="band"/> not covered by <paramref name="excludedRanges"/>,
    /// with the count of bins summed — which is what a density needs: the mean PSD over the bins that
    /// were actually included is unbiased by the notch, where power over the band's nominal width is
    /// low by the notched fraction.
    /// </summary>
    public BandIntegral IntegrateExcluding(ReadOnlySpan<BinRange> excludedRanges, BinRange band) =>
        IntegrateExcluding(excludedRanges, MainsNotch.None, band);

    /// <summary>
    /// <see cref="IntegrateExcluding(ReadOnlySpan{BinRange}, BinRange)"/> with the mains line and
    /// every harmonic of it excluded as well.
    ///
    /// <para><paramref name="mains"/> is a <see cref="MainsNotch"/> rather than more entries in
    /// <paramref name="excludedRanges"/> because the loop below is a scan of those ranges per bin:
    /// a few ranges cost nothing and the several hundred lines a mains notch covers would cost
    /// millions of comparisons a tick. See that type's remarks. <see cref="MainsNotch.None"/> — the
    /// default — tests false for every bin, so the unnotched path is one branch per bin.</para>
    /// </summary>
    public BandIntegral IntegrateExcluding(ReadOnlySpan<BinRange> excludedRanges, MainsNotch mains, BinRange band)
    {
        int lo = Math.Max(0, band.LoBinInclusive);
        int hi = Math.Min(ValuesV2PerHz.Length - 1, band.HiBinInclusive);

        double power = 0.0;
        int count = 0;
        for (int k = lo; k <= hi; k++)
        {
            bool excluded = mains.Covers(k);
            for (int r = 0; !excluded && r < excludedRanges.Length; r++)
            {
                if (excludedRanges[r].Contains(k))
                    excluded = true;
            }

            if (!excluded)
            {
                power += ValuesV2PerHz[k] * BinSizeHz;
                count++;
            }
        }

        return new BandIntegral(power, count);
    }
}

/// <summary>A PSD integral: power in V² and how many bins were summed to get it.</summary>
public readonly record struct BandIntegral(double PowerV2, int BinCount);
