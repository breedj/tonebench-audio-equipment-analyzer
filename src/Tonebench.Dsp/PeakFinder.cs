using System.Buffers;

namespace Tonebench.Dsp;

/// <summary>One spectral peak located by <see cref="PeakFinder.FindPeaks"/>.</summary>
public readonly record struct SpectralPeak(int Bin, double AmplitudeVrms, double AmplitudeDbv);

/// <summary>
/// Finds the strongest peaks in a spectrum that are NOT the fundamental or one of its harmonics —
/// mains hum, its own harmonics, and intermodulation/mixing products between multiple generator
/// tones (real ones: <c>SimulatedDevice</c>'s shared soft-clip is a genuine nonlinearity, so two
/// simultaneous tones produce real sum/difference-frequency products, not synthetic ones).
/// </summary>
public static class PeakFinder
{
    /// <summary>
    /// The strongest <paramref name="maxCount"/> peaks outside <paramref name="excludedRanges"/>,
    /// strongest first. Returns the number written to <paramref name="destination"/> (which must be
    /// at least <paramref name="maxCount"/> long) — fewer than asked for when the spectrum has no
    /// more peaks.
    ///
    /// <para><b>A peak is a local maximum</b>, a bin above its lower neighbour and not below its
    /// upper one. Until 2026-12-04 it was simply the largest bin left, which listed slopes as peaks:
    /// the first bin past a harmonic's excluded skirt, still on that harmonic's main lobe, or the
    /// shoulder of a spur's own lobe just past the claim around it. A Flat Top lobe is about ±5 bins
    /// wide against a ±3 claim, so a single tone listed as three peaks.</para>
    ///
    /// <para><b>Each pick claims its main lobe</b>, ±<paramref name="skirtHalfWidthBins"/> or the
    /// window's own lobe if that is wider — taken from the window's ENBW, about half the lobe's
    /// width in bins (1.5 for Hann against a ±2 lobe, 3.77 for Flat Top against ±5), so
    /// <c>2·ENBW</c> rounded up covers it with no window table to keep in step. Without that a
    /// wide window's sidelobe next to a strong spur, which is a local maximum, is a second peak.</para>
    ///
    /// <para><b>One pass, not one per peak.</b> The old search rescanned every bin for every pick:
    /// twenty picks over a 1 M-point spectrum is 10 M comparisons per channel per tick. Now the
    /// local maxima are scanned once into a bounded min-heap of the strongest candidates, which are
    /// then claimed greedily in order. A candidate can lose to a stronger one within its claim, so
    /// the heap holds four times the count asked for, and doubles and rescans in the rare case that
    /// still runs short.</para>
    /// </summary>
    public static int FindPeaks(
        PsdSpectrum psd,
        ReadOnlySpan<BinRange> excludedRanges,
        int maxCount,
        Span<SpectralPeak> destination,
        int minBin = 1,
        int skirtHalfWidthBins = HarmonicAnalyzer.DefaultSkirtHalfWidthBins)
    {
        if (maxCount < 0)
            throw new ArgumentOutOfRangeException(nameof(maxCount));
        if (destination.Length < maxCount)
            throw new ArgumentException("Destination too short for requested peak count.", nameof(destination));

        var values = psd.ValuesV2PerHz;
        int n = values.Length;
        if (minBin < 0 || minBin >= n)
            throw new ArgumentOutOfRangeException(nameof(minBin));
        if (maxCount == 0)
            return 0;

        int claimHalfWidth = ClaimHalfWidthBins(psd.Sums, skirtHalfWidthBins);

        bool[] excluded = ArrayPool<bool>.Shared.Rent(n);
        try
        {
            Array.Clear(excluded, 0, n);
            foreach (var range in excludedRanges)
            {
                int lo = Math.Max(minBin, range.LoBinInclusive);
                int hi = Math.Min(n - 1, range.HiBinInclusive);
                for (int b = lo; b <= hi; b++)
                    excluded[b] = true;
            }

            for (int capacity = maxCount * 4; ; capacity *= 2)
            {
                int candidates = StrongestLocalMaxima(values, excluded, minBin, capacity, out int[] bins);
                try
                {
                    int written = Claim(psd, bins.AsSpan(0, candidates), maxCount, claimHalfWidth, skirtHalfWidthBins, destination);
                    // Short of the count only because the heap was full and claims ate it: look
                    // further down. A heap that was not full held every peak there is.
                    if (written == maxCount || candidates < capacity)
                        return written;
                }
                finally
                {
                    ArrayPool<int>.Shared.Return(bins);
                }
            }
        }
        finally
        {
            ArrayPool<bool>.Shared.Return(excluded);
        }
    }

    /// <summary>
    /// How far either side of a pick it claims: the skirt its level is integrated over, or the
    /// window's main lobe if wider — <c>⌈2·ENBW⌉</c> bins, see <see cref="FindPeaks"/>.
    /// </summary>
    public static int ClaimHalfWidthBins(WindowSums sums, int skirtHalfWidthBins)
    {
        double enbwBins = sums.S1 > 0.0 ? sums.EnbwBins : 1.0;
        int lobe = double.IsFinite(enbwBins) ? (int)Math.Ceiling(2.0 * enbwBins - 1e-9) : skirtHalfWidthBins;
        return Math.Max(skirtHalfWidthBins, lobe);
    }

    /// <summary>
    /// The bins of the strongest local maxima not excluded, strongest first, at most
    /// <paramref name="capacity"/> of them. The returned array is rented; the caller returns it.
    /// </summary>
    private static int StrongestLocalMaxima(
        ReadOnlySpan<double> values, bool[] excluded, int minBin, int capacity, out int[] bins)
    {
        // A min-heap on value: its root is the weakest candidate kept, which a stronger one replaces.
        bins = ArrayPool<int>.Shared.Rent(capacity);
        int count = 0;
        int n = values.Length;
        for (int b = minBin; b < n; b++)
        {
            if (excluded[b])
                continue;
            double v = values[b];
            // Above the lower neighbour, not below the upper: a two-bin plateau counts once, at its
            // first bin. The array's own ends compare against nothing beyond them.
            if (b > 0 && !(v > values[b - 1]))
                continue;
            if (b < n - 1 && v < values[b + 1])
                continue;

            if (count < capacity)
            {
                bins[count] = b;
                SiftUp(bins, values, count++);
            }
            else if (v > values[bins[0]])
            {
                bins[0] = b;
                SiftDown(bins, values, 0, count);
            }
        }

        // Heap order to strongest first: pop the minimum to the end, repeatedly.
        for (int end = count - 1; end > 0; end--)
        {
            (bins[0], bins[end]) = (bins[end], bins[0]);
            SiftDown(bins, values, 0, end);
        }

        return count;
    }

    private static int Claim(
        PsdSpectrum psd, ReadOnlySpan<int> candidates, int maxCount, int claimHalfWidth, int skirtHalfWidthBins,
        Span<SpectralPeak> destination)
    {
        int written = 0;
        foreach (int bin in candidates)
        {
            bool taken = false;
            for (int i = 0; i < written; i++)
            {
                if (Math.Abs(destination[i].Bin - bin) <= claimHalfWidth)
                {
                    taken = true;
                    break;
                }
            }

            if (taken)
                continue;

            double vrms = psd.IntegrateVrms(bin - skirtHalfWidthBins, bin + skirtHalfWidthBins);
            destination[written++] = new SpectralPeak(bin, vrms, 20.0 * Math.Log10(vrms));
            if (written == maxCount)
                break;
        }

        return written;
    }

    private static void SiftUp(int[] heap, ReadOnlySpan<double> values, int i)
    {
        while (i > 0)
        {
            int parent = (i - 1) >> 1;
            if (!(values[heap[i]] < values[heap[parent]]))
                return;
            (heap[i], heap[parent]) = (heap[parent], heap[i]);
            i = parent;
        }
    }

    private static void SiftDown(int[] heap, ReadOnlySpan<double> values, int i, int count)
    {
        while (true)
        {
            int left = 2 * i + 1;
            if (left >= count)
                return;
            int smallest = left;
            int right = left + 1;
            if (right < count && values[heap[right]] < values[heap[left]])
                smallest = right;
            if (!(values[heap[smallest]] < values[heap[i]]))
                return;
            (heap[i], heap[smallest]) = (heap[smallest], heap[i]);
            i = smallest;
        }
    }
}
