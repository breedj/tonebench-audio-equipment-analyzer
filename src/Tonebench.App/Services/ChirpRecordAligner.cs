using System.Numerics;
using Tonebench.App.Streaming;
using Tonebench.Dsp;
using Tonebench.Dsp.Fft;

namespace Tonebench.App.Services;

/// <summary>
/// Starts each chirp record at the chirp's own wrap, on a bench whose generator and capture run on
/// two clocks.
///
/// <para><b>Why.</b> A chirp record is analysed with a Rectangular window on the premise that it
/// holds exactly one period of the stimulus, circularly rotated. On one clock that is exact. On a
/// split bench it is not: the captured period is the record length scaled by the drift, so at
/// -83 ppm a 131 072-frame record at 192 kHz holds 11 frames less than the 131 083 the period comes
/// back as, and every record has a seam where it starts. The seam reads as a narrow dip at the
/// chirp's frequency at that point -- measured on a MOTU M4 playing into a QA403, 2026-12-19: 3.6 kHz
/// -4 dB, 5.8 kHz -8 dB, 9.4 kHz -21 dB, nothing for a seam below 1 kHz -- at a different frequency
/// every run, because a record otherwise starts wherever the analysis tick finds the stream. The
/// clock-drift correction cannot remove it (it takes off the delay ramp, not the jump), and a
/// measured reference cancels it, which is why only traces against the synthesised chirp show it.</para>
///
/// <para><b>How.</b> The rotation a record is deconvolved with says where the chirp's sample 0 sits
/// in it, and <see cref="SpectrumPipeline.RetainedRecordStartFrame"/> says where the record sits in
/// the stream, so together they place the wrap on the stream. The next record is then armed to
/// start there (<see cref="SpectrumPipeline.FlushForRecordAt"/>), which puts the seam inside the
/// 5 ms fade the chirp has at both ends, where the stimulus is close to zero -- harmless whichever
/// way the clocks drift, a missing few frames being the fade-out's last and an extra few the
/// next fade-in's first. Each record's own rotation re-places the wrap, so the drift between records
/// is followed rather than accumulated.</para>
///
/// <para><b>Checked, not assumed.</b> A record is accepted when its start lies within half the fade
/// of a wrap. One that does not -- the first record of a run with nothing to place it from, or one
/// that a hole in the stream moved -- is retaken once by the caller, placed from its own rotation.</para>
/// </summary>
internal sealed class ChirpRecordAligner
{
    private readonly int _fftSize;
    private readonly int _toleranceFrames;
    private readonly FrequencyResponseEstimator _probe;
    private long? _wrapFrame;

    private ChirpRecordAligner(int fftSize, double sampleRateHz, IFftBackend fft)
    {
        _fftSize = fftSize;
        _toleranceFrames = Math.Max(1, (int)(ExponentialChirp.DefaultFadeSeconds * sampleRateHz / 2.0));

        // Ungated and uncorrected: only the position of the impulse peak is read off it, and neither
        // moves that.
        _probe = new FrequencyResponseEstimator(fftSize, fft);
    }

    /// <summary>
    /// An aligner where one is needed -- a chirp on a bench with two clocks -- and null otherwise,
    /// where a record's start costs nothing and the runner keeps the plain flush.
    /// </summary>
    public static ChirpRecordAligner? For(bool twoClocks, bool chirpStimulus, int fftSize, double sampleRateHz, IFftBackend fft) =>
        twoClocks && chirpStimulus ? new ChirpRecordAligner(fftSize, sampleRateHz, fft) : null;

    /// <summary>The frames either side of a wrap a record may start at and still be accepted.</summary>
    public int ToleranceFrames => _toleranceFrames;

    /// <summary>
    /// Empties the window and arms the next record at the placed wrap, or straight away when no wrap
    /// has been placed yet. Returns where that record will start.
    /// </summary>
    public long Arm(SpectrumPipeline pipeline) => pipeline.FlushForRecordAt(_wrapFrame, _fftSize);

    /// <summary>
    /// Places the wrap from a record that started at <paramref name="recordStartFrame"/>, and says
    /// whether that record itself started at one. The captured channel read is the louder of the two;
    /// <paramref name="reference"/> is the synthesised chirp's spectrum.
    /// </summary>
    public bool Observe(long recordStartFrame, ReadOnlySpan<Complex> reference, ReadOnlySpan<Complex> left, ReadOnlySpan<Complex> right) =>
        Observe(recordStartFrame, reference, Power(left) >= Power(right) ? left : right);

    /// <inheritdoc cref="Observe(long, ReadOnlySpan{Complex}, ReadOnlySpan{Complex}, ReadOnlySpan{Complex})"/>
    public bool Observe(long recordStartFrame, ReadOnlySpan<Complex> reference, ReadOnlySpan<Complex> response)
    {
        // The chirp's sample 0 sits at this index of the record (FrequencyResponseEstimator.Add's
        // convention), read in (-N/2, N/2].
        long rotation = (long)Math.Round(_probe.Add(reference, response));
        long offset = Mod(rotation, _fftSize);

        _wrapFrame = recordStartFrame + offset;

        // How far the record's start is from the nearest wrap, either side.
        long fromWrap = Math.Min(offset, _fftSize - offset);
        return fromWrap <= _toleranceFrames;
    }

    // The louder input carries the chirp more cleanly: the DUT's output where it has gain, the
    // loopback where the DUT is quiet or unplugged.
    private static double Power(ReadOnlySpan<Complex> spectrum)
    {
        double sum = 0.0;
        foreach (var bin in spectrum)
            sum += (bin * Complex.Conjugate(bin)).Real;
        return sum;
    }

    /// <summary>A non-negative remainder, which <c>%</c> is not for a negative value.</summary>
    internal static long Mod(long value, long modulus) => ((value % modulus) + modulus) % modulus;
}
