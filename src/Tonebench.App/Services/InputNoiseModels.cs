using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>Which part of an input-noise run is going on, or is being waited for.</summary>
public enum InputNoiseStage
{
    /// <summary>The stepped gain pass.</summary>
    Gain = 0,

    /// <summary>The DUT's output noise with its input shorted.</summary>
    Noise = 1,

    /// <summary>The analyzer's own floor, its inputs shorted, at the range the noise was read at.</summary>
    Floor = 2,
}

/// <summary>
/// An input-referred noise run: a stepped gain pass at a generator level, a pause while the DUT's
/// input is shorted, an averaged capture of its output noise with the generator off, and optionally
/// a second pause and the same capture of the analyzer's own floor. See <see cref="InputNoiseRunner"/>.
///
/// <para><b>The gain pass is driven at the generator</b> (dBV, V or mV), never output-referred: a
/// phono stage is specified at its input, and an output target would have a probe hunting a level
/// 40 dB up a RIAA slope. The default, −46 dBV, is 5 mV -- a moving-magnet cartridge's 1 kHz level.</para>
/// </summary>
public sealed record InputNoiseRequest(
    double StartFreqHz,
    double EndFreqHz,
    int StepsPerOctave,
    double LevelValue,
    ThdSweepLevelUnit LevelUnit,
    bool MeasureLeft,
    bool MeasureRight,
    int FftSize,
    int AverageCount,
    double SampleRateHz,
    bool AdaptiveResolution,
    int NoiseFftSize,
    int NoiseAverageCount,
    double BandLowHz,
    double BandHighHz,
    bool ExcludeMains,
    double NominalInputMv,
    bool MeasureAnalyzerFloor)
{
    public const double DefaultStartFreqHz = 20.0;
    public const double DefaultEndFreqHz = 20_000.0;
    public const int DefaultStepsPerOctave = 3;
    public const double DefaultLevelDbv = -46.0;
    public const int DefaultFftSize = SteppedResponseRequest.DefaultFftSize;
    public const int DefaultAverageCount = 1;
    public const double DefaultSampleRateHz = SteppedResponseRequest.DefaultSampleRateHz;
    public const int DefaultNoiseFftSize = 65_536;
    public const int DefaultNoiseAverageCount = 32;
    public const double DefaultNominalInputMv = 5.0;

    public const int MinNoiseFftSize = 8192;
    public const int MaxNoiseFftSize = 1_048_576;
    public const int MaxNoiseAverageCount = 256;

    /// <summary>Density columns to the octave -- fine enough to show a hum line's shoulders, coarse enough to average a bin's scatter.</summary>
    public const int ColumnsPerOctave = 12;

    /// <summary>A column within this of the analyzer's own floor is the floor as much as the DUT.</summary>
    public const double NearFloorDb = 6.0;

    /// <summary>The frequency the 1 kHz figures are read at.</summary>
    public const double ReferenceHz = 1000.0;

    public IReadOnlyList<double>? AvailableSampleRatesHz { get; init; }

    public double? MaxGeneratorDbv { get; init; }

    public double LevelDbv => LevelUnit.ToDbv(LevelValue, 8.0);

    public double NominalInputDbv => 20.0 * Math.Log10(NominalInputMv / 1000.0);

    /// <summary>The fixed mode's rate and record on this bench -- see <see cref="SweepResolution.FixedAnalysisFor"/>.</summary>
    public InputNoiseRequest ResolveFixedAnalysis()
    {
        if (AdaptiveResolution)
            return this;

        var (rateHz, fftSize) = SweepResolution.FixedAnalysisFor(SampleRateHz, FftSize, AvailableSampleRatesHz);
        return rateHz == SampleRateHz && fftSize == FftSize ? this : this with { SampleRateHz = rateHz, FftSize = fftSize };
    }

    /// <summary>
    /// One rate for the whole run -- the gain pass's, which the noise capture shares so the stream is
    /// not reopened between them (a QA403 re-locks its clock for 15–30 s after a rate change).
    /// </summary>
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

    /// <summary>The top of the gain pass: the end asked for, or as near Nyquist as a tone is read.</summary>
    public double GainTopHz => Math.Min(EndFreqHz, MaxFrequencyHz);

    /// <summary>How long the noise capture takes, s: its averages at half-record hops.</summary>
    public double NoiseSeconds =>
        (1.0 + ((NoiseAverageCount - 1) * SteppedCaptureSupport.AverageHopFraction)) * NoiseFftSize / EffectiveSampleRateHz;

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

        if (NoiseFftSize < MinNoiseFftSize || NoiseFftSize > MaxNoiseFftSize || (NoiseFftSize & (NoiseFftSize - 1)) != 0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(NoiseFftSize), NoiseFftSize,
                $"The noise record must be a power of two between {MinNoiseFftSize} and {MaxNoiseFftSize} points.");
        }

        if (NoiseAverageCount < 1 || NoiseAverageCount > MaxNoiseAverageCount)
            throw new ArgumentOutOfRangeException(nameof(NoiseAverageCount), NoiseAverageCount, $"Noise averages must be between 1 and {MaxNoiseAverageCount}.");

        // The integrals are input-referred, so the band has to lie inside what the gain pass measured.
        if (!(BandLowHz > 0.0) || !(BandHighHz > BandLowHz))
            throw new ArgumentOutOfRangeException(nameof(BandHighHz), BandHighHz, "The noise band must run upwards from above 0 Hz.");
        if (BandLowHz < StartFreqHz * (1.0 - 1e-9) || BandHighHz > GainTopHz * (1.0 + 1e-9))
        {
            throw new ArgumentOutOfRangeException(
                nameof(BandHighHz), BandHighHz,
                $"The noise band ({BandLowHz:0.##} Hz – {BandHighHz:0.##} Hz) must lie inside the gain pass "
                    + $"({StartFreqHz:0.##} Hz – {GainTopHz:0.##} Hz): an input-referred figure divides by the gain at every frequency it covers.");
        }

        if (!(NominalInputMv > 0.0) || !double.IsFinite(NominalInputMv))
            throw new ArgumentOutOfRangeException(nameof(NominalInputMv), NominalInputMv, "The nominal input level must be a positive voltage.");

        if (LevelUnit.IsPower())
            throw new ArgumentOutOfRangeException(nameof(LevelUnit), LevelUnit, "The gain pass is driven at the generator: dBV, V or mV.");

        if (!double.IsFinite(LevelValue) || (LevelUnit != ThdSweepLevelUnit.Dbv && LevelValue <= 0.0))
            throw new ArgumentOutOfRangeException(nameof(LevelValue), LevelValue, "The generator level must be a finite, positive voltage.");

        GeneratorCeiling.Require(LevelDbv, MaxGeneratorDbv, nameof(LevelValue), "The generator level");

        double binHz = EffectiveSampleRateHz / FftSizeAt(StartFreqHz);
        if (StartFreqHz < SteppedResponseRequest.MinFundamentalBins * binHz)
        {
            throw new ArgumentOutOfRangeException(
                nameof(StartFreqHz), StartFreqHz,
                $"{StartFreqHz:0.##} Hz is too low to read at {FftSizeAt(StartFreqHz)} points and {EffectiveSampleRateHz / 1000.0:0.##} kHz; "
                    + (AdaptiveResolution ? "start higher." : "turn on adaptive resolution or start higher."));
        }
    }
}

public sealed record InputNoiseStarted(int PointCount, IReadOnlyList<double> FrequenciesHz, double SampleRateHz, double EstimatedGainSeconds, double NoiseSeconds);

/// <summary>
/// The run as it stands. <see cref="Curves"/> fills in as it goes: the gain points during the gain
/// pass, the densities and <see cref="InputNoiseChannel.Readings"/> once the noise is solved.
/// <b>Absent is null, never NaN</b> -- see <c>ImpedanceStatusJsonTests</c> for what a NaN does to a
/// response.
/// </summary>
/// <param name="Stage">The pass going on, or, while waiting, the one about to start.</param>
/// <param name="FloorMeasured">Whether the analyzer's own floor is in <see cref="Curves"/>.</param>
public sealed record InputNoiseStatus(
    bool Running,
    FrequencyResponsePhase Phase,
    InputNoiseStage Stage,
    string? Error,
    string? Warning,
    int PointsMeasured,
    int PointCount,
    double SampleRateHz,
    double GeneratorAmpDbv,
    double? InputRangeDbv,
    double? NoiseInputRangeDbv,
    double BandLowHz,
    double BandHighHz,
    double NominalInputMv,
    double? MainsFrequencyHz,
    bool FloorMeasured,
    long Generation,
    InputNoiseCurves? Curves);

public sealed record InputNoisePollResponse(long Stamp, InputNoiseStatus Status);

/// <summary>A stored run: its curves with their readings, and the band and nominal level they were quoted over.</summary>
public sealed record InputNoiseStoredResult(
    double BandLowHz, double BandHighHz, double NominalInputMv, bool FloorMeasured, InputNoiseCurves Curves,
    string? Warning = null);

/// <summary>What a save needs of the run on hand.</summary>
public sealed record InputNoiseRunRecord(
    InputNoiseRequest Request,
    InputNoiseCurves Curves,
    double GeneratorAmpDbv,
    double? InputRangeDbv,
    double? NoiseInputRangeDbv,
    double? MainsFrequencyHz,
    bool FloorMeasured,
    string? Warning);
