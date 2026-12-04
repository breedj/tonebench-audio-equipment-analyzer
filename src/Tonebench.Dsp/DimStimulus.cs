namespace Tonebench.Dsp;

/// <summary>One tone of a <see cref="DimStimulus"/> comb: the generator's own tone triple.</summary>
public readonly record struct DimTone(double FrequencyHz, double AmplitudeDbv, double PhaseRad);

/// <summary>
/// The DIM stimulus (IEC 60268-3): a 3.15 kHz square, band-limited, plus a 15 kHz sine, square
/// peak : sine peak = 4 : 1 -- played as a tone comb, the square's own odd harmonics up to the
/// band-limiting corner with the sine last.
///
/// <para><b>This is the one definition of that comb, and the client's <c>dimComb</c> in
/// <c>web/src/imd/presets.ts</c> is pinned to it by a fixture</b>
/// (<c>DimStimulusFixtureTests</c> writes <c>web/src/imd/dim.fixture.json</c>). The FFT screen
/// composes the comb in the browser, as a tone list the user can see and edit, and the IMD sweep
/// composes it here at every point; two builders with nothing between them would be two DIM
/// stimuli, and an IMD figure is a figure about the stimulus as much as about the DUT.</para>
///
/// <para><b>Every square harmonic carries a -90 degree phase.</b> A square is a sum of
/// <i>sines</i> and the generator sums <c>cos(2 pi f t + phi)</c>, so at phase 0 the same
/// amplitudes make a spike train: the spectrum is identical and the crest factor 5.69 dB worse.</para>
///
/// <para><b>The level is the comb's sine-equivalent peak</b>, the IMD convention every other preset
/// follows: the truncated square's peak is <see cref="SquarePeakFactor"/> times its fundamental, and
/// the composite peak is the square's plus the sine's exactly, whatever their relative phase, the
/// square's flat top guaranteeing the sine reaches its own peak somewhere on it. So the sine is
/// <c>S/(r+1)</c> and the square's fundamental <c>r S/((r+1) peakFactor)</c> -- -13.98 dB and
/// -1.29 dB at 4:1 with five harmonics.</para>
/// </summary>
public static class DimStimulus
{
    /// <summary>
    /// The band-limiting corner the square is played to: DIM 30's. Five odd harmonics of 3.15 kHz
    /// fit under it, the fifth at 28.35 kHz.
    /// </summary>
    public const double SquareCornerHz = 30_000.0;

    /// <summary>
    /// The peak of a square's Fourier series truncated to <paramref name="harmonics"/> odd terms, per
    /// unit fundamental amplitude: the partial sum of <c>sin(n x)/n</c> over odd n has its first
    /// maximum exactly at <c>x = pi/2m</c>. Five terms give 0.928598.
    /// </summary>
    public static double SquarePeakFactor(int harmonics)
    {
        double sum = 0.0;
        for (int k = 0; k < harmonics; k++)
        {
            int n = (2 * k) + 1;
            sum += Math.Sin(n * Math.PI / (2.0 * harmonics)) / n;
        }

        return sum;
    }

    /// <summary>How many odd harmonics of <paramref name="lowHz"/> fit at or under <paramref name="cornerHz"/>; at least one.</summary>
    public static int SquareHarmonicCount(double lowHz, double cornerHz)
    {
        if (!(lowHz > 0.0) || !(cornerHz >= lowHz))
            return 1;
        return (int)Math.Floor(((cornerHz / lowHz) + 1.0) / 2.0);
    }

    /// <summary>The highest frequency the comb plays: the last odd harmonic under the corner, or the sine if that is higher.</summary>
    public static double HighestToneHz(double lowHz, double highHz, double cornerHz) =>
        Math.Max(highHz, lowHz * ((2 * SquareHarmonicCount(lowHz, cornerHz)) - 1));

    /// <summary>
    /// The comb at sine-equivalent level <paramref name="sineEquivalentDbv"/>: the square's odd
    /// harmonics of <paramref name="lowHz"/> first, at -90 degrees, then the sine at
    /// <paramref name="highHz"/> at phase 0. Unrounded; the client rounds its copy to 0.01 dB for
    /// the level boxes.
    /// </summary>
    public static IReadOnlyList<DimTone> Tones(
        double lowHz, double highHz, double lowToHighRatio, double cornerHz, double sineEquivalentDbv)
    {
        if (!(lowToHighRatio > 0.0) || !double.IsFinite(lowToHighRatio))
            throw new ArgumentOutOfRangeException(nameof(lowToHighRatio), lowToHighRatio, "The amplitude ratio must be positive.");

        int harmonics = SquareHarmonicCount(lowHz, cornerHz);
        double sineShare = 1.0 / (lowToHighRatio + 1.0);
        double fundamentalShare = lowToHighRatio * sineShare / SquarePeakFactor(harmonics);

        var tones = new DimTone[harmonics + 1];
        for (int k = 0; k < harmonics; k++)
        {
            int n = (2 * k) + 1;
            tones[k] = new DimTone(lowHz * n, sineEquivalentDbv + (20.0 * Math.Log10(fundamentalShare / n)), -Math.PI / 2.0);
        }

        tones[harmonics] = new DimTone(highHz, sineEquivalentDbv + (20.0 * Math.Log10(sineShare)), 0.0);
        return tones;
    }

    /// <summary>
    /// The inverse, read off a measurement: the comb's sine-equivalent level from its square
    /// fundamental's level and the sine's, <c>20 log10(peakFactor V1 + V2)</c>. The two-tone
    /// formula (<see cref="IntermodulationPresets.SineEquivalentDbv"/>) would read the square as its
    /// fundamental alone -- which is larger than the truncated square's peak -- and report the comb
    /// 0.52 dB high at 4:1.
    /// </summary>
    public static double SineEquivalentDbv(double fundamentalDbv, double sineDbv, int harmonics) =>
        20.0 * Math.Log10((SquarePeakFactor(harmonics) * Math.Pow(10.0, fundamentalDbv / 20.0)) + Math.Pow(10.0, sineDbv / 20.0));

    /// <summary>
    /// The comb's amplitude sum over its sine-equivalent amplitude: what a range chosen from the
    /// tones' summed amplitudes (<c>OutputRangeSelector</c>, which knows nothing of phases) reads the
    /// comb as. 1.7398 at 4:1 with five harmonics, i.e. 4.81 dB above the comb's true peak, so the
    /// highest level a bench can play without its range selector calling the stimulus clipped is
    /// its ceiling divided by this.
    /// </summary>
    public static double AmplitudeSumFactor(double lowToHighRatio, int harmonics)
    {
        double sineShare = 1.0 / (lowToHighRatio + 1.0);
        double fundamentalShare = lowToHighRatio * sineShare / SquarePeakFactor(harmonics);
        double sum = sineShare;
        for (int k = 0; k < harmonics; k++)
            sum += fundamentalShare / ((2 * k) + 1);
        return sum;
    }
}
