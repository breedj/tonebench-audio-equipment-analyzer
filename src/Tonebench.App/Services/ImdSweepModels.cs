using Tonebench.App.Streaming;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// What an IMD-vs-amplitude sweep is asked to do: play a two-tone pair at each of a log-spaced
/// ladder of <b>generator</b> levels and record the intermodulation at every step.
///
/// <para>The level ladder is in sine-equivalent volts — the level of a single sine whose peak
/// equals the pair's peak (<see cref="IntermodulationPresets.ToneLevelsDbv"/>). That is the
/// tutorial's convention for every IMD test and what an amplifier's rating is quoted against, so
/// "1 V" here means the same drive a 1 V single-tone THD sweep would apply at its peaks. The ladder
/// is at the generator by default, or at the DUT's output with an output-referred
/// <see cref="LevelMode"/>, in which case each point's generator level is found on the measured
/// output exactly as the THD level sweep's is.</para>
///
/// <para>The analysis preset is fixed (<see cref="FftSize"/>, <see cref="SampleRateHz"/>,
/// <see cref="Window"/>), as it is for the THD amplitude sweep and for the same reason: nothing
/// about the two frequencies changes across the run, and 131072 points at 192 kHz put SMPTE's 60 Hz
/// spacing 41 bins apart — far clear of <see cref="IntermodulationAnalyzer.MinToneSpacingBins"/>.</para>
/// </summary>
public sealed record ImdSweepRequest(
    /// <summary>The template the tones came from, kept for the record; <see cref="IntermodulationPreset.Custom"/> for a typed pair.</summary>
    IntermodulationPreset Preset,
    double ToneLowHz,
    double ToneHighHz,
    /// <summary>Amplitude ratio low:high — 4 for SMPTE/DIN, 1 for CCIF.</summary>
    double LowToHighRatio,
    IntermodulationMethod Method,
    int MaxOrder,
    /// <summary>First and last generator level, sine-equivalent volts.</summary>
    double StartLevelVolt,
    double EndLevelVolt,
    int StepsPerOctave,
    double LoadOhms,
    bool ProcessLeft,
    bool ProcessRight,
    int AverageCount,
    /// <summary>Capture one generator-off record before the sweep, for the residual the distortion traces sit above.</summary>
    bool MeasureNoiseFloor,
    /// <summary>Highest product frequency counted; null means the pipeline's measurement band (20 kHz) — in-band products only.</summary>
    double? MaxProductFreqHz = null,
    /// <summary>
    /// End the sweep early once any measured channel's IMD exceeds this many percent — the THD
    /// amplitude sweep's <see cref="ThdSweepRequest.StopThdPercent"/> on the figure this sweep
    /// measures. The point that crossed it is kept (it is the informative one) and the run finishes
    /// as <see cref="ThdSweepPhase.Finished"/> with <see cref="ImdSweepStatus.StopReason"/> saying
    /// why. Null means sweep to the end. A DUT is driven one step past the threshold by
    /// construction; the check needs the point to exist.
    /// </summary>
    double? StopImdPercent = null,
    /// <summary>Not offered on the wire (the endpoint fixes them); parameters so a test can run the fast preset.</summary>
    int FftSize = ThdSweepRequest.AmplitudeSweepFftSize,
    double SampleRateHz = ThdSweepRequest.AmplitudeSweepSampleRateHz,
    /// <summary>
    /// The band this sweep's noise figure is read over: the noise-floor pass
    /// (<see cref="SweepCaptureSupport.MeanBandBinVrms"/>, which is the figure the chart draws).
    ///
    /// <para>It does <b>not</b> bound the IMD products -- <see cref="MaxProductFreqHz"/> does,
    /// falling back to this band's upper edge only when it is null.</para>
    ///
    /// <para>The sweep's own setting: until 2026-10-14 a sweep simply inherited whatever band the
    /// live pipeline held, i.e. whichever FFT measurement happened to be open last, which no
    /// stored result could say afterwards.</para>
    /// </summary>
    double MeasurementLoFreqHz = 20.0,
    double MeasurementHiFreqHz = 20000.0,
    /// <summary>
    /// How the ladder's two ends are given -- at the generator (<see cref="StartLevelVolt"/>,
    /// <see cref="EndLevelVolt"/>) or at the DUT's output (<see cref="StartLevelValue"/>,
    /// <see cref="EndLevelValue"/> in <see cref="LevelUnit"/>). The THD level sweep's three modes;
    /// an output target is the pair's <b>sine-equivalent</b> level at the output, which is what the
    /// generator side is in, so "1 W" means the same peak drive on both screens.
    /// </summary>
    ThdSweepLevelMode LevelMode = ThdSweepLevelMode.GeneratorVoltage,
    ThdSweepLevelUnit LevelUnit = ThdSweepLevelUnit.Volt,
    double StartLevelValue = 0.0,
    double EndLevelValue = 0.0,
    /// <summary>
    /// The IMD stop threshold is tested only at points whose ladder level is at or above this one --
    /// sine-equivalent generator volts, or <see cref="LevelUnit"/> at the output. See
    /// <see cref="ThdSweepRequest.StopFromLevel"/>.
    /// </summary>
    double? StopFromLevel = null,
    /// <summary>Seconds of silence before every point after the first -- see <see cref="ThdSweepRequest.RestSeconds"/>.</summary>
    double RestSeconds = 0.0)
{
    public const WindowType Window = WindowType.Hann;

    /// <summary>Whether the ladder is specified at the DUT's output rather than at the generator.</summary>
    public bool OutputReferredLadder => LevelMode != ThdSweepLevelMode.GeneratorVoltage;

    /// <summary><see cref="StopFromLevel"/> in dBV of the ladder's own level, or null when every point is tested.</summary>
    public double? StopFromLevelDbv => OutputLevelRange.StopFromLevelDbv(LevelMode, LevelUnit, StopFromLevel, LoadOhms);

    public const int MinMaxOrder = 2;

    public const int MaxMaxOrder = 12;

    public double BinSizeHz => SampleRateHz / FftSize;

    /// <summary>
    /// The two tone levels for a sine-equivalent generator level — see
    /// <see cref="IntermodulationPresets.ToneLevelsDbv"/>. Under DIM the low one is the square's
    /// fundamental, the level the analysis reads back for the low tone.
    /// </summary>
    public (double LowDbv, double HighDbv) ToneLevelsDbv(double sineEquivalentDbv)
    {
        if (!IsDim)
            return IntermodulationPresets.ToneLevelsDbv(sineEquivalentDbv, LowToHighRatio);

        var comb = DimStimulus.Tones(ToneLowHz, ToneHighHz, LowToHighRatio, DimStimulus.SquareCornerHz, sineEquivalentDbv);
        return (comb[0].AmplitudeDbv, comb[^1].AmplitudeDbv);
    }

    /// <summary>The bench's sweep rates, stamped by the runner -- see <see cref="ThdSweepRequest.AvailableSampleRatesHz"/>.</summary>
    public IReadOnlyList<double>? AvailableSampleRatesHz { get; init; }

    /// <summary>The analyzer's highest output range in dBV, stamped by the runner -- see <see cref="ThdSweepRequest.MaxGeneratorDbv"/>.</summary>
    public double? MaxGeneratorDbv { get; init; }

    /// <summary>
    /// The highest sine-equivalent level this bench can play, in volts -- under DIM, the ceiling less
    /// <see cref="GeneratorHeadroomDb"/>, so the range selector never calls a comb that fits clipped.
    /// </summary>
    public double MaxGeneratorVolt =>
        (MaxGeneratorDbv is { } dbv ? Math.Pow(10.0, dbv / 20.0) : ThdSweepRequest.MaxAmplitudeVolt) / Math.Pow(10.0, GeneratorHeadroomDb / 20.0);

    /// <summary>Whether this sweep plays the DIM comb (<see cref="DimStimulus"/>) rather than a tone pair.</summary>
    public bool IsDim => Preset == IntermodulationPreset.Dim;

    /// <summary>How many odd square harmonics the DIM comb plays: five under DIM 30's corner.</summary>
    public int DimHarmonics => DimStimulus.SquareHarmonicCount(ToneLowHz, DimStimulus.SquareCornerHz);

    /// <summary>
    /// How far under the generator's ceiling the stimulus has to stay: 0 for a pair, 4.81 dB for the
    /// DIM comb, whose summed amplitudes -- what the output range is chosen from -- sit that far above
    /// its true peak. See <see cref="DimStimulus.AmplitudeSumFactor"/>.
    /// </summary>
    public double GeneratorHeadroomDb => IsDim ? 20.0 * Math.Log10(DimStimulus.AmplitudeSumFactor(LowToHighRatio, DimHarmonics)) : 0.0;

    /// <summary>
    /// The product band limit the analysis uses: <see cref="MaxProductFreqHz"/>, or under DIM the
    /// square's own corner when none was given -- the FFT screen's DIM preset pins 30 kHz, and a DIM
    /// sweep left at the measurement band would omit the upper products the square puts there.
    /// </summary>
    public double? EffectiveMaxProductFreqHz => IsDim ? MaxProductFreqHz ?? DimStimulus.SquareCornerHz : MaxProductFreqHz;

    /// <summary>
    /// The stimulus's sine-equivalent level read off a measurement: the pair's
    /// <c>20 log10(V1 + V2)</c>, or under DIM the comb's, from its square fundamental and its sine
    /// (<see cref="DimStimulus.SineEquivalentDbv"/>) -- the two-tone formula reading a DIM comb 0.52 dB high.
    /// </summary>
    public double MeasuredSineEquivalentDbv(IntermodulationResult imd) =>
        IsDim ? DimStimulus.SineEquivalentDbv(imd.ToneLowDbv, imd.ToneHighDbv, DimHarmonics) : imd.SineEquivalentDbv;

    /// <summary>
    /// This request with its analysis on the bench's ladder -- 192 kHz / 131072 where the bench has
    /// it, otherwise the same bin width at a rate it does have. See
    /// <see cref="SweepResolution.FixedAnalysisFor"/>; the THD sweep's own method says why.
    /// </summary>
    public ImdSweepRequest ResolveFixedAnalysis()
    {
        var (rateHz, fftSize) = SweepResolution.FixedAnalysisFor(SampleRateHz, FftSize, AvailableSampleRatesHz);
        return rateHz == SampleRateHz && fftSize == FftSize ? this : this with { SampleRateHz = rateHz, FftSize = fftSize };
    }

    public void Validate()
    {
        if (!(ToneLowHz > 0.0) || !double.IsFinite(ToneLowHz))
            throw new ArgumentOutOfRangeException(nameof(ToneLowHz), ToneLowHz, "The low tone must be a positive frequency.");

        if (!(ToneHighHz > ToneLowHz) || !double.IsFinite(ToneHighHz))
            throw new ArgumentOutOfRangeException(nameof(ToneHighHz), ToneHighHz, "The high tone must be above the low tone.");

        double maxHz = 0.98 * SampleRateHz / 2.0;
        if (ToneHighHz > maxHz)
            throw new ArgumentOutOfRangeException(nameof(ToneHighHz), ToneHighHz, $"The high tone must be below {maxHz:0} Hz at {SampleRateHz:0} Hz.");

        // The DIM comb plays the square's odd harmonics up to its 30 kHz corner (DimStimulus), so
        // its highest tone is the fifth harmonic, not the sine -- and it is read by the SMPTE rule,
        // the products sitting around the sine, as the FFT screen's DIM preset reads it.
        if (IsDim)
        {
            if (Method != IntermodulationMethod.Smpte)
                throw new ArgumentOutOfRangeException(nameof(Method), Method, "The DIM test is read by the SMPTE method: the products around the 15 kHz sine.");

            double highestHz = DimStimulus.HighestToneHz(ToneLowHz, ToneHighHz, DimStimulus.SquareCornerHz);
            if (highestHz > maxHz)
            {
                throw new ArgumentOutOfRangeException(nameof(SampleRateHz), SampleRateHz,
                    $"The DIM square is played to {DimStimulus.SquareCornerHz / 1000.0:0} kHz, so its highest harmonic ({highestHz:0} Hz) needs a sample rate above {highestHz / 0.49:0} Hz; this bench sweeps at {SampleRateHz:0} Hz.");
            }
        }

        if (FftSize <= 0 || (FftSize & (FftSize - 1)) != 0)
            throw new ArgumentOutOfRangeException(nameof(FftSize), FftSize, "FFT size must be a power of two.");
        if (MeasurementLoFreqHz < 0.0 || MeasurementHiFreqHz <= MeasurementLoFreqHz)
            throw new ArgumentOutOfRangeException(nameof(MeasurementHiFreqHz), MeasurementHiFreqHz,
                "The measurement band's upper edge must be above its lower one, and neither may be negative.");
        if (!(SampleRateHz > 0.0))
            throw new ArgumentOutOfRangeException(nameof(SampleRateHz), SampleRateHz, "Sample rate must be positive.");

        // The analyzer refuses tones it cannot separate (IntermodulationAnalyzer.MinToneSpacingBins);
        // better to say so before a run than to have every point come back empty.
        double minSpacingHz = IntermodulationAnalyzer.MinToneSpacingBins * BinSizeHz;
        if (ToneLowHz < minSpacingHz)
            throw new ArgumentOutOfRangeException(nameof(ToneLowHz), ToneLowHz, $"The low tone must be at least {minSpacingHz:0.#} Hz at this resolution.");
        if (ToneHighHz - ToneLowHz < minSpacingHz)
            throw new ArgumentOutOfRangeException(nameof(ToneHighHz), ToneHighHz, $"The tones must be at least {minSpacingHz:0.#} Hz apart at this resolution.");

        if (!(LowToHighRatio > 0.0) || !double.IsFinite(LowToHighRatio))
            throw new ArgumentOutOfRangeException(nameof(LowToHighRatio), LowToHighRatio, "The amplitude ratio must be positive.");

        if (MaxOrder < MinMaxOrder || MaxOrder > MaxMaxOrder)
            throw new ArgumentOutOfRangeException(nameof(MaxOrder), MaxOrder, $"Max order must be between {MinMaxOrder} and {MaxMaxOrder}.");

        // The generator ladder's own bounds apply to a generator-referred ladder only -- see the THD
        // level sweep's ValidateAmplitudeSweep.
        if (!OutputReferredLadder)
        {
            if (StartLevelVolt < ThdSweepRequest.MinAmplitudeVolt)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(StartLevelVolt), StartLevelVolt,
                    $"Start level must be at least {ThdSweepRequest.MinAmplitudeVolt * 1000:0.###} mV.");
            }

            if (EndLevelVolt <= StartLevelVolt)
                throw new ArgumentOutOfRangeException(nameof(EndLevelVolt), EndLevelVolt, "End level must be above the start level.");

            // The ceiling is on the pair's peak, i.e. on the sine-equivalent level, which is exactly what
            // the ladder is in — so the same bound as the THD amplitude sweep applies unchanged.
            if (EndLevelVolt > MaxGeneratorVolt)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(EndLevelVolt), EndLevelVolt,
                    IsDim
                        ? $"End level must be at most {MaxGeneratorVolt:0.##} V ({20.0 * Math.Log10(MaxGeneratorVolt):0.##} dBV) -- the ceiling of the widest output range, less the {GeneratorHeadroomDb:0.##} dB the DIM comb's summed amplitudes take."
                        : $"End level must be at most {MaxGeneratorVolt:0.##} V ({20.0 * Math.Log10(MaxGeneratorVolt):0.##} dBV) -- the ceiling of the widest output range.");
            }
        }

        OutputLevelRange.Validate(LevelMode, LevelUnit, StartLevelValue, EndLevelValue, LoadOhms);

        if (StepsPerOctave < 1)
            throw new ArgumentOutOfRangeException(nameof(StepsPerOctave), StepsPerOctave, "Steps per octave must be at least 1.");

        if (!(LoadOhms > 0.0))
            throw new ArgumentOutOfRangeException(nameof(LoadOhms), LoadOhms, "Load impedance must be positive.");

        if (!ProcessLeft && !ProcessRight)
            throw new ArgumentOutOfRangeException(nameof(ProcessLeft), "At least one channel must be measured.");

        if (AverageCount < 1)
            throw new ArgumentOutOfRangeException(nameof(AverageCount), AverageCount, "Average count must be at least 1.");

        if (MaxProductFreqHz is { } maxProduct && !(maxProduct > 0.0))
            throw new ArgumentOutOfRangeException(nameof(MaxProductFreqHz), maxProduct, "The product band limit must be positive.");

        if (StopImdPercent is { } stopImd && !(stopImd > 0.0))
            throw new ArgumentOutOfRangeException(nameof(StopImdPercent), StopImdPercent, "The IMD stop threshold must be above 0 %.");

        OutputLevelRange.ValidateStopFromAndRest(LevelMode, LevelUnit, StopFromLevel, RestSeconds);
    }
}

/// <summary>
/// One measured IMD sweep point for one channel. Levels are dBV; <see cref="OrderPercent"/> is
/// the per-order figure with index 0 = order 2, ending at the last order that had any product in
/// band (an absent order is absent, never zero). <see cref="PowerWatt"/> and <see cref="GainDb"/>
/// are on the sine-equivalent level — the pair's peak as a sine — so they are comparable with a
/// single-tone sweep's; <see cref="CombinedRmsDbv"/> is the pair's true RMS for anyone who wants
/// the voltmeter's number. Never NaN: a channel whose intermodulation could not be measured
/// produces no point at all.
/// </summary>
public sealed record ImdSweepPoint(
    int Channel,
    /// <summary>The generator's sine-equivalent level for this step — the sweep's x coordinate.</summary>
    double GeneratorSineEquivalentDbv,
    double ToneLowDbv,
    double ToneHighDbv,
    /// <summary>The measured output's sine-equivalent level, 20·log10(V1 + V2).</summary>
    double SineEquivalentDbv,
    double CombinedRmsDbv,
    double GainDb,
    double PowerWatt,
    double ImdPercent,
    IReadOnlyList<double> OrderPercent,
    double NoisePercent,
    double ToneLowHz,
    double ToneHighHz,
    SweepPreviewSeries? PreviewFft,
    SweepPreviewSeries? PreviewScope,
    /// <summary>Why this point cannot be fully trusted, as <see cref="SweepSuspect"/> bits -- see <see cref="ThdSweepPoint.Suspect"/>.</summary>
    int Suspect = SweepSuspect.None);

public sealed record ImdSweepStatus(
    bool Running,
    ThdSweepPhase Phase,
    int Index,
    int Total,
    /// <summary>The sine-equivalent generator level of the point being measured, in volts; 0 when not on a point.</summary>
    double CurrentLevelVolt,
    string? Error,
    IReadOnlyList<ImdSweepPoint> Points,
    IntermodulationMethod Method,
    int MaxOrder,
    /// <summary>
    /// Why a <see cref="ThdSweepPhase.Finished"/> sweep ended before its last planned point -- the
    /// IMD stop threshold, today. Null for a sweep that ran to the end. Not a phase of its own, so
    /// nothing that asks "is it over" has to learn about it. See <see cref="ThdSweepStatus.StopReason"/>.
    /// </summary>
    string? StopReason = null,
    /// <summary>Levels measured with no IMD reading on a measured channel (tones unresolved, no meters) -- see <see cref="ThdSweepStatus.PointsWithoutReading"/>.</summary>
    int PointsWithoutReading = 0);

public sealed record ImdSweepStarted(int PointCount, IReadOnlyList<double> LevelsVolt);
