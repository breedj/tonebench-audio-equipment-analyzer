using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>Which pass of a CMRR run is going on, or is being waited for.</summary>
public enum CmrrStage
{
    /// <summary>The DUT wired as it is used, driven differentially.</summary>
    Differential = 0,

    /// <summary>Its hot and cold tied together and driven from OUT+.</summary>
    CommonMode = 1,
}

/// <summary>
/// A common-mode rejection run: a stepped sine into the DUT's balanced input wired as it is used, a
/// pause while its hot and cold are tied together, and the same grid again driving the tied pair.
/// CMRR is the differential gain less the common-mode gain. See <see cref="CmrrRunner"/>.
///
/// <para><b>Two levels, both at the generator.</b> The common-mode pass has its own, louder by
/// default: its output sits 40–100 dB under the differential pass's, and every decibel of drive is a
/// decibel more of rejection that can be read above the floor. Neither is output-referred -- the
/// figure is a ratio of two gains, and each gain is the output over what was played.</para>
/// </summary>
public sealed record CmrrRequest(
    double StartFreqHz,
    double EndFreqHz,
    int StepsPerOctave,
    double DifferentialLevelValue,
    ThdSweepLevelUnit DifferentialLevelUnit,
    double CommonModeLevelValue,
    ThdSweepLevelUnit CommonModeLevelUnit,
    bool MeasureLeft,
    bool MeasureRight,
    int FftSize,
    int AverageCount,
    double SampleRateHz,
    bool AdaptiveResolution)
{
    public const double DefaultStartFreqHz = 20.0;
    public const double DefaultEndFreqHz = 20_000.0;
    public const int DefaultStepsPerOctave = 3;
    public const double DefaultDifferentialLevelDbv = -20.0;
    public const double DefaultCommonModeLevelDbv = 0.0;
    public const int DefaultFftSize = SteppedResponseRequest.DefaultFftSize;
    public const int DefaultAverageCount = 1;
    public const double DefaultSampleRateHz = SteppedResponseRequest.DefaultSampleRateHz;

    /// <summary>
    /// A channel whose median CMRR comes back under this was most likely not re-cabled: driving the
    /// same wiring twice reads 0 dB with an unbalanced output and -6 dB with a balanced one.
    /// </summary>
    public const double NotRecabledDb = 6.0;

    public IReadOnlyList<double>? AvailableSampleRatesHz { get; init; }

    public double? MaxGeneratorDbv { get; init; }

    public double DifferentialLevelDbv => DifferentialLevelUnit.ToDbv(DifferentialLevelValue, 8.0);

    public double CommonModeLevelDbv => CommonModeLevelUnit.ToDbv(CommonModeLevelValue, 8.0);

    /// <summary>
    /// The voltage on the tied hot and cold during the common-mode pass, dBV: the level played, less
    /// <see cref="OutputConnection.BalancedGainDb"/> where the output is balanced -- OUT+ then carries
    /// half the level the generator names, the other half being OUT-'s.
    /// </summary>
    public double CommonModeDriveDbv(bool outputBalanced) =>
        CommonModeLevelDbv - (outputBalanced ? OutputConnection.BalancedGainDb : 0.0);

    public CmrrRequest ResolveFixedAnalysis()
    {
        if (AdaptiveResolution)
            return this;

        var (rateHz, fftSize) = SweepResolution.FixedAnalysisFor(SampleRateHz, FftSize, AvailableSampleRatesHz);
        return rateHz == SampleRateHz && fftSize == FftSize ? this : this with { SampleRateHz = rateHz, FftSize = fftSize };
    }

    /// <summary>One rate for both passes, so the stream is not reopened in the pause.</summary>
    public double EffectiveSampleRateHz => AdaptiveResolution
        ? SweepResolution.SampleRateFor(
                EndFreqHz, harmonicOrder: 1, nyquistFraction: SteppedResponseRequest.MaxFrequencyNyquistFraction,
                supportedRatesHz: AvailableSampleRatesHz)
        : SampleRateHz;

    public double MaxFrequencyHz => SteppedResponseRequest.MaxFrequencyNyquistFraction * EffectiveSampleRateHz / 2.0;

    public int StandardFftCeiling => SweepResolution.BoundsFor(EffectiveSampleRateHz).Ceiling;

    public double StandardLowestHz =>
        SweepResolution.LowestToneHz(EffectiveSampleRateHz, StandardFftCeiling, SteppedResponseRequest.MinFundamentalBins);

    public int FftCeiling => StartFreqHz < StandardLowestHz ? SweepResolution.ExtendedCeilingFor(EffectiveSampleRateHz) : StandardFftCeiling;

    public int FftSizeAt(double freqHz) => AdaptiveResolution
        ? SweepResolution.FftSizeAt(freqHz, EffectiveSampleRateHz, FftCeiling)
        : FftSize;

    public void Validate()
    {
        if (!(StartFreqHz > 0.0))
            throw new ArgumentOutOfRangeException(nameof(StartFreqHz), StartFreqHz, "Start frequency must be greater than 0 Hz.");
        if (!(EndFreqHz > StartFreqHz))
            throw new ArgumentOutOfRangeException(nameof(EndFreqHz), EndFreqHz, "End frequency must be above the start frequency.");
        if (StepsPerOctave is < 1 or > 48)
            throw new ArgumentOutOfRangeException(nameof(StepsPerOctave), StepsPerOctave, "Steps per octave must be between 1 and 48.");
        if (FftSize <= 0 || (FftSize & (FftSize - 1)) != 0)
            throw new ArgumentOutOfRangeException(nameof(FftSize), FftSize, "FFT size must be a power of two.");
        if (AverageCount is < SteppedResponseRequest.MinAverageCount or > SteppedResponseRequest.MaxAverageCount)
        {
            throw new ArgumentOutOfRangeException(
                nameof(AverageCount), AverageCount,
                $"Averages per point must be between {SteppedResponseRequest.MinAverageCount} and {SteppedResponseRequest.MaxAverageCount}.");
        }

        if (!(SampleRateHz > 0.0) || !double.IsFinite(SampleRateHz))
            throw new ArgumentOutOfRangeException(nameof(SampleRateHz), SampleRateHz, "Sample rate must be positive.");

        if (!MeasureLeft && !MeasureRight)
            throw new ArgumentOutOfRangeException(nameof(MeasureLeft), MeasureLeft, "Measure at least one input.");

        RequireLevel(DifferentialLevelValue, DifferentialLevelUnit, DifferentialLevelDbv, nameof(DifferentialLevelValue), "The differential level");
        RequireLevel(CommonModeLevelValue, CommonModeLevelUnit, CommonModeLevelDbv, nameof(CommonModeLevelValue), "The common-mode level");

        double binHz = EffectiveSampleRateHz / FftSizeAt(StartFreqHz);
        if (StartFreqHz < SteppedResponseRequest.MinFundamentalBins * binHz)
        {
            throw new ArgumentOutOfRangeException(
                nameof(StartFreqHz), StartFreqHz,
                $"{StartFreqHz:0.##} Hz is too low to read at {FftSizeAt(StartFreqHz)} points and {EffectiveSampleRateHz / 1000.0:0.##} kHz; "
                    + (AdaptiveResolution ? "start higher." : "turn on adaptive resolution or start higher."));
        }
    }

    private void RequireLevel(double value, ThdSweepLevelUnit unit, double dbv, string name, string what)
    {
        if (unit.IsPower())
            throw new ArgumentOutOfRangeException(name, unit, $"{what} is a generator voltage: dBV, V or mV.");
        if (!double.IsFinite(value) || (unit != ThdSweepLevelUnit.Dbv && value <= 0.0))
            throw new ArgumentOutOfRangeException(name, value, $"{what} must be a finite, positive voltage.");
        GeneratorCeiling.Require(dbv, MaxGeneratorDbv, name, what);
    }
}

public sealed record CmrrStarted(int PointCount, IReadOnlyList<double> FrequenciesHz, double SampleRateHz, double EstimatedSecondsPerPass);

/// <summary>
/// The run as it stands. <see cref="Curves"/> fills in as it goes. <b>Absent is null, never NaN.</b>
/// </summary>
/// <param name="Stage">The pass going on, or, while waiting, the one about to start.</param>
/// <param name="CommonModeDriveDbv">The voltage on the tied hot and cold in the common-mode pass -- see <see cref="CmrrRequest.CommonModeDriveDbv"/>.</param>
/// <param name="OutputBalanced">Whether the generator's output was balanced, read once at the start; it decides the line above.</param>
public sealed record CmrrStatus(
    bool Running,
    FrequencyResponsePhase Phase,
    CmrrStage Stage,
    string? Error,
    string? Warning,
    int PointsMeasured,
    int PointCount,
    double SampleRateHz,
    double DifferentialGeneratorDbv,
    double CommonModeGeneratorDbv,
    double CommonModeDriveDbv,
    bool OutputBalanced,
    double? DifferentialInputRangeDbv,
    double? CommonModeInputRangeDbv,
    long Generation,
    CmrrCurves? Curves);

public sealed record CmrrPollResponse(long Stamp, CmrrStatus Status);

/// <summary>A stored run: its curves, and what the common-mode drive was.</summary>
public sealed record CmrrStoredResult(
    double DifferentialGeneratorDbv, double CommonModeDriveDbv, bool OutputBalanced, CmrrCurves Curves, string? Warning = null);

/// <summary>What a save needs of the run on hand.</summary>
public sealed record CmrrRunRecord(
    CmrrRequest Request,
    CmrrCurves Curves,
    double DifferentialGeneratorDbv,
    double CommonModeGeneratorDbv,
    double CommonModeDriveDbv,
    bool OutputBalanced,
    double? DifferentialInputRangeDbv,
    double? CommonModeInputRangeDbv,
    string? Warning);
