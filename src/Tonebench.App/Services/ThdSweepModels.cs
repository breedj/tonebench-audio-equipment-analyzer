using Tonebench.App.Streaming;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// Which quantity a sweep steps. The two axes share one runner, one wire format and one chart --
/// only the variable moving between points differs, and every hard rule about a stimulus change
/// (flush, discard the in-flight DAC audio, single-shot re-arm) is identical for both.
/// </summary>
public enum SweepAxis
{
    /// <summary>Frequency steps, drive level held constant -- the classic THD-vs-frequency sweep.</summary>
    Frequency,

    /// <summary>Generator amplitude steps at a fixed frequency -- THD vs amplitude.</summary>
    Amplitude,
}

/// <summary>
/// How the drive level for a THD-vs-frequency sweep is specified. Ported from the previous app's
/// <c>E_GeneratorType</c>: the generator's own amplitude is the direct case, but for an amplifier
/// the interesting question is almost always "what is the distortion at 1 W into 8 Ω", which needs
/// the generator level to be *solved for* rather than set.
/// </summary>
public enum ThdSweepLevelMode
{
    /// <summary>The generator amplitude is given directly and held constant across the sweep.</summary>
    GeneratorVoltage,

    /// <summary>A target voltage at the DUT's output; the generator level is found by probing.</summary>
    OutputVoltage,

    /// <summary>A target power into <see cref="ThdSweepRequest.LoadOhms"/>; V = sqrt(P·R), then as above.</summary>
    OutputPower,
}

/// <summary>
/// The unit a level is expressed in. The two power units are only meaningful for
/// <see cref="ThdSweepLevelMode.OutputPower"/>, and the three voltage units only for the other two
/// modes — <c>ThdSweepLevelUnits.IsPower</c> is the predicate every validation asks that with, so a
/// unit added here lands on the right side of all of them at once.
/// </summary>
public enum ThdSweepLevelUnit
{
    Dbv,
    Volt,
    MilliVolt,
    Watt,

    /// <summary>
    /// Milliwatts, for the output-power mode. A headphone amplifier or a line stage is quoted in
    /// mW, and typing 0.001 W for it is how a decimal point gets lost; the figure is stored in the
    /// unit it was typed in so the panel reloads showing the same number.
    /// </summary>
    MilliWatt,
}

/// <summary>
/// What every level unit means, in one place.
///
/// <para>Six measurement kinds carry a <c>LevelUnit</c> and each had its own copy of this switch
/// and its own <c>== Watt</c> comparisons. A unit added to the enum then has to be found in six
/// files, and the one that reads a power unit as a voltage does not fail — it drives the DUT at
/// sqrt(P·R) volts fewer or more than asked. Hence one conversion and one predicate.</para>
/// </summary>
public static class ThdSweepLevelUnits
{
    /// <summary>
    /// A unit naming power rather than voltage, i.e. one that needs the load to mean anything.
    /// This is the question every <c>Validate</c> asks — never <c>== Watt</c>, which was true of
    /// exactly one of the two power units.
    /// </summary>
    public static bool IsPower(this ThdSweepLevelUnit unit) =>
        unit is ThdSweepLevelUnit.Watt or ThdSweepLevelUnit.MilliWatt;

    /// <summary>
    /// The level in dBV. A power converts through the load — P = V²/R, so the voltage to aim for is
    /// sqrt(P·R) — which is the only arithmetic the power mode adds over OutputVoltage: everything
    /// downstream sees a target voltage and cannot tell which mode named it.
    ///
    /// <para>Floored at 1e-12 V (−240 dBV) rather than returning −∞ for a zero level: every caller
    /// rejects a non-positive non-dBV level before this is read, so the floor is only ever reached
    /// by a path that is about to fail anyway, and an infinity in a generator config is worse than
    /// a silly number.</para>
    /// </summary>
    public static double ToDbv(this ThdSweepLevelUnit unit, double value, double loadOhms) => unit switch
    {
        ThdSweepLevelUnit.Dbv => value,
        ThdSweepLevelUnit.Volt => VoltToDbv(value),
        ThdSweepLevelUnit.MilliVolt => VoltToDbv(value / 1000.0),
        ThdSweepLevelUnit.Watt => VoltToDbv(Math.Sqrt(Math.Max(value, 0.0) * loadOhms)),
        ThdSweepLevelUnit.MilliWatt => VoltToDbv(Math.Sqrt(Math.Max(value / 1000.0, 0.0) * loadOhms)),
        _ => throw new ArgumentOutOfRangeException(nameof(unit), unit, "Unknown drive level unit."),
    };

    /// <summary>The unit as it is written in a message or a label — "0.5 mW", not "0.5 MilliWatt".</summary>
    public static string Label(this ThdSweepLevelUnit unit) => unit switch
    {
        ThdSweepLevelUnit.Dbv => "dBV",
        ThdSweepLevelUnit.Volt => "V",
        ThdSweepLevelUnit.MilliVolt => "mV",
        ThdSweepLevelUnit.Watt => "W",
        ThdSweepLevelUnit.MilliWatt => "mW",
        _ => unit.ToString(),
    };

    private static double VoltToDbv(double volts) => 20.0 * Math.Log10(Math.Max(volts, 1e-12));
}

/// <summary>
/// What each harmonic is divided by. <see cref="Conventional"/> is the textbook figure: every
/// harmonic over the fundamental at the stimulus frequency. <see cref="FrequencyNormalized"/> is
/// Temme's (Listen Inc.) normalized distortion: harmonic n over the fundamental the same sweep
/// measured <em>at n·f</em>, so the DUT's own frequency response cancels out of the reading and
/// what is left is the nonlinearity — see <see cref="Tonebench.Dsp.FrequencyNormalizedDistortion"/>.
/// Frequency axis only: an amplitude sweep has one frequency and no response to normalize against.
/// </summary>
public enum ThdMethod
{
    Conventional,
    FrequencyNormalized,
}

/// <summary>Where a running sweep is, for the status endpoint and the progress frames.</summary>
public enum ThdSweepPhase
{
    Idle,

    /// <summary>Probing at 1 kHz to solve for the generator amplitude — output-referred modes only.</summary>
    DeterminingLevel,

    /// <summary>Generator off, capturing the residual noise the distortion traces are referenced against.</summary>
    NoiseFloor,

    Sweeping,
    Finished,
    Cancelled,
    Failed,

    /// <summary>
    /// Probing for the input range the DUT's output needs, from the least sensitive one — output-referred
    /// modes only, and only while the runner owns the range. Appended with an explicit ordinal rather
    /// than slotted in next to <see cref="DeterminingLevel"/>, exactly as
    /// <see cref="FrequencyResponsePhase.DeterminingRange"/> is and for the same reason: the ordinal
    /// rides in the progress frame's <c>seq</c> field, so renumbering the existing members would make
    /// an older browser mislabel every phase.
    /// </summary>
    DeterminingRange = 7,

    /// <summary>
    /// Generator silenced between two points of a level sweep with a rest set
    /// (<see cref="ThdSweepRequest.RestSeconds"/>), so the DUT and its load cool. Appended with an
    /// explicit ordinal for <see cref="DeterminingRange"/>'s reason.
    /// </summary>
    Resting = 8,
}

/// <summary>
/// Everything a sweep needs. Deliberately a flat record rather than a reference to the live
/// pipeline options: a sweep runs for minutes and must not change shape underneath itself because
/// someone moved a slider in another browser tab.
/// </summary>
public sealed record ThdSweepRequest(
    double StartFreqHz,
    double EndFreqHz,
    int StepsPerOctave,
    ThdSweepLevelMode LevelMode,
    double LevelValue,
    ThdSweepLevelUnit LevelUnit,
    double LoadOhms,
    bool ProcessLeft,
    bool ProcessRight,
    int FftSize,
    WindowType Window,
    int AverageCount,
    double SampleRateHz,
    bool MeasureNoiseFloor,
    /// <summary>
    /// Size the FFT per point and pick the sample rate from the sweep's own range, instead of
    /// holding <see cref="FftSize"/> and <see cref="SampleRateHz"/> fixed across every point.
    ///
    /// <para>A fixed size is chosen for the bottom of the sweep and then paid at every point above
    /// it, where the record is orders of magnitude longer than the measurement needs — see
    /// <see cref="SweepResolution"/>. When this is on, <see cref="FftSize"/> and
    /// <see cref="SampleRateHz"/> are ignored in favour of
    /// <see cref="EffectiveSampleRateHz"/>/<see cref="FftSizeAt"/>; when it is off both are used
    /// exactly as given, which is what makes the fixed mode a reproducible reference.</para>
    /// </summary>
    bool AdaptiveResolution = false,

    /// <summary>Which quantity this sweep steps. See <see cref="SweepAxis"/>.</summary>
    SweepAxis Axis = SweepAxis.Frequency,

    /// <summary>
    /// The one frequency an <see cref="SweepAxis.Amplitude"/> sweep measures at. Ignored on the
    /// frequency axis, where the tone is what moves.
    /// </summary>
    double FixedFreqHz = 1000.0,

    /// <summary>Lowest generator amplitude of an amplitude sweep, in volts RMS.</summary>
    double StartAmplitudeVolt = 0.001,

    /// <summary>Highest generator amplitude of an amplitude sweep, in volts RMS.</summary>
    double EndAmplitudeVolt = 1.0,

    /// <summary>
    /// How the harmonics are referenced — see <see cref="Services.ThdMethod"/>. Under
    /// <see cref="ThdMethod.FrequencyNormalized"/> the runner keeps stepping the fundamental past
    /// <see cref="EndFreqHz"/> (to <see cref="ReferenceEndFreqHz"/>) so every harmonic of every
    /// requested point has a fundamental to be divided by.
    /// </summary>
    ThdMethod ThdMethod = ThdMethod.Conventional,

    /// <summary>
    /// Amplitude axis only: end the sweep early once any measured channel's THD exceeds this many
    /// percent. The point that crossed it is kept -- it is the informative one -- and the run
    /// finishes as <see cref="ThdSweepPhase.Finished"/> with <see cref="ThdSweepStatus.StopReason"/>
    /// saying why. Null means sweep to the end. A DUT is driven one step past the threshold by
    /// construction; the check needs the point to exist.
    /// </summary>
    double? StopThdPercent = null,
    /// <summary>
    /// The band this sweep's noise figures are read over: the noise-floor pass
    /// (<see cref="SweepCaptureSupport.MeanBandBinVrms"/>, which is the figure the chart draws)
    /// and the THD+N and SNR recorded on every point.
    ///
    /// <para>It deliberately does <b>not</b> bound the harmonics. <c>BuildSweepOptions</c> sets
    /// <see cref="Streaming.SpectrumPipelineOptions.HarmonicMaxFreqHz"/> to Nyquist instead:
    /// bounded at a 20 kHz band, every harmonic of a point above ~7 kHz is out of band and THD
    /// reads exactly 0, so the top third of a sweep would plot as a cliff into the floor. That
    /// property's own remarks carry the reasoning.</para>
    ///
    /// <para>The sweep's own setting: until 2026-10-14 a sweep simply inherited whatever band the
    /// live pipeline held, i.e. whichever FFT measurement happened to be open last, which no
    /// stored result could say afterwards.</para>
    /// </summary>
    double MeasurementLoFreqHz = 20.0,
    double MeasurementHiFreqHz = 20000.0,
    /// <summary>
    /// Amplitude axis only, and only with an output-referred <see cref="LevelMode"/>: the first and
    /// last target at the DUT's output, in <see cref="LevelUnit"/> -- "10 mW to 2 W". The ladder is
    /// spaced per octave of that quantity and each point's generator level is solved for on the
    /// measured output (<see cref="SweepPointEngine.MeasureAtOutputLevelAsync"/>). Ignored in
    /// generator mode, where <see cref="StartAmplitudeVolt"/>/<see cref="EndAmplitudeVolt"/> are the
    /// ladder; and on the frequency axis, where <see cref="LevelValue"/> is the one level.
    /// </summary>
    double StartLevelValue = 0.0,
    double EndLevelValue = 0.0,
    /// <summary>
    /// Amplitude axis only: the stop threshold (<see cref="StopThdPercent"/>) is tested only at
    /// points whose ladder level is at or above this one -- in the ladder's own quantity, so
    /// generator volts in generator mode and <see cref="LevelUnit"/> at the DUT's output otherwise.
    /// Below it a noise-limited THD reading is not a DUT giving up. Null tests every point.
    /// </summary>
    double? StopFromLevel = null,
    /// <summary>
    /// Amplitude axis only: seconds the generator is silenced before every point after the first,
    /// so an amplifier and its load cool between levels. The capture delay then applies as it does
    /// after any stimulus change. 0 is no rest.
    /// </summary>
    double RestSeconds = 0.0)
{
    /// <summary>Whether this is a level sweep whose ladder is specified at the DUT's output rather than at the generator.</summary>
    public bool OutputReferredLadder => Axis == SweepAxis.Amplitude && LevelMode != ThdSweepLevelMode.GeneratorVoltage;

    /// <summary><see cref="StopFromLevel"/> in dBV of the ladder's own level, or null when every point is tested.</summary>
    public double? StopFromLevelDbv => OutputLevelRange.StopFromLevelDbv(LevelMode, LevelUnit, StopFromLevel, LoadOhms);

    /// <summary>The level expressed in dBV. Watts are converted through the load: V = sqrt(P·R).</summary>
    public double LevelDbv => LevelUnit.ToDbv(LevelValue, LoadOhms);

    /// <summary>
    /// Bins the fundamental must be up before its harmonics can be measured at all.
    ///
    /// <see cref="Tonebench.Dsp.HarmonicAnalyzer"/> sums ±3 bins around each harmonic, and the window's
    /// own mainlobe occupies the fundamental's bin ±1. H2's skirt therefore clears the fundamental
    /// only when 2f − 3·Δf &gt; f + Δf, i.e. f &gt; 4·Δf. Below that the analyzer sums the
    /// fundamental into its own second harmonic and THD approaches 100 % — measured on the bench at
    /// 5.86 Hz bins: 17.6 Hz (bin 3) read 99.96 %, 29.3 Hz (bin 5) read 40.8 %, and 41 Hz (bin 7)
    /// read a correct 0.00024 %.
    ///
    /// This is the "that number is fabricated" line, not a quality bar. Clearing it by a bin or two
    /// still leaves the harmonics close to DC, where the 1/f floor is high and mains hum can land
    /// inside a harmonic's skirt; comfortable margin is more like 20 bins.
    /// </summary>
    public const int MinFundamentalBins = 5;

    /// <summary>
    /// The FFT size every amplitude sweep runs at. Fixed rather than offered, for the same reason a
    /// frequency sweep's is (see <c>SweepConfigPanel.vue</c>): the harmonic analysis needs the
    /// fundamental several bins up, and 192 kHz / 131072 gives 1.465 Hz bins and a 0.68 s record.
    /// </summary>
    public const int AmplitudeSweepFftSize = 131072;

    /// <summary>The sample rate every amplitude sweep runs at. See <see cref="AmplitudeSweepFftSize"/>.</summary>
    public const double AmplitudeSweepSampleRateHz = 192000.0;

    /// <summary>
    /// Lowest generator amplitude an amplitude sweep may ask for, in volts (1 mV). Below this the
    /// tone is under the analyzer's own residual at every input range and the point measures the
    /// noise floor rather than the DUT.
    /// </summary>
    public const double MinAmplitudeVolt = 0.001;

    /// <summary>
    /// Highest generator amplitude, in volts. 7.9 V is 17.96 dBV -- the ceiling of the 18 dBV output
    /// range, and so the most the DAC can produce without clipping against the attenuator itself.
    /// </summary>
    public const double MaxAmplitudeVolt = 7.9;

    /// <summary>
    /// The lowest tone this sweep will play: its start frequency, or -- on the amplitude axis, where
    /// the tone never moves -- that one fixed frequency. Only used to lower
    /// <see cref="Tonebench.App.Streaming.SpectrumPipelineOptions.FundamentalMinSearchHz"/> far enough
    /// that the pipeline can locate the sweep's own tone.
    /// </summary>
    public double SweepToneFreqHz => Axis == SweepAxis.Amplitude ? FixedFreqHz : StartFreqHz;

    /// <summary>Analysis resolution at the fixed <see cref="FftSize"/>, Hz per bin. See <see cref="BinSizeHzAt"/> for the adaptive-aware value.</summary>
    public double BinSizeHz => SampleRateHz / FftSize;

    /// <summary>
    /// The sample rate this sweep will actually run at: the requested one, or — under
    /// <see cref="AdaptiveResolution"/> — the lowest supported rate that still keeps
    /// <see cref="SweepResolution.HarmonicHeadroomOrder"/> harmonics of <see cref="EndFreqHz"/> in
    /// band. Note this does not change how long the sweep takes (see
    /// <see cref="SweepResolution.SampleRateFor"/>); it changes how many harmonics are measurable
    /// at the top of it, and how much USB and FFT load the sweep costs.
    /// </summary>
     /// <summary>
    /// The rates this run may choose among, or null for the DSP default ladder.
    ///
    /// <para>Filled by the endpoint from <c>DeviceSessionService.SweepSampleRatesHz</c> — the rates
    /// the connected analyzer can both capture and play — so a bench reaching 384 kHz can sweep
    /// past 94 kHz, which a fixed ladder stopped it doing. Null is the default so every caller that
    /// does not know (a test, a stored request replayed, a client that has not been updated) keeps
    /// the behaviour this had before.</para>
    ///
    /// <para><b>It is set before <c>Validate()</c> runs, not after</b>: the validation reads
    /// <c>MaxFrequencyHz</c>, which is derived from this, so filling it later would check the run
    /// against one ladder and perform it on another.</para>
    /// </summary>
    public IReadOnlyList<double>? AvailableSampleRatesHz { get; init; }

    /// <summary>
    /// The analyzer's highest output range in dBV, or null where none is known -- stamped by the
    /// runner beside <see cref="AvailableSampleRatesHz"/>, so the end-amplitude ceiling is the bench's
    /// own rather than the QA403's 18 dBV rung written as a constant. Not a constructor parameter, so
    /// the wire-mapping tests that count the record's fields stand.
    /// </summary>
    public double? MaxGeneratorDbv { get; init; }

    /// <summary>The highest generator amplitude this bench can play, in volts -- <see cref="MaxGeneratorDbv"/>, or <see cref="MaxAmplitudeVolt"/> where it is not known.</summary>
    public double MaxGeneratorVolt => MaxGeneratorDbv is { } dbv ? Math.Pow(10.0, dbv / 20.0) : MaxAmplitudeVolt;

    /// <summary>
    /// This request with its fixed analysis put on the bench's ladder -- see
    /// <see cref="SweepResolution.FixedAnalysisFor"/>. Unchanged under adaptive resolution, which picks
    /// its own rate, and wherever the preferred rate is available, i.e. on every QA403 bench.
    /// Called by the runner once the ladder is stamped and before <see cref="Validate"/>, so what is
    /// validated, run and saved is the analysis the bench actually performs.
    /// </summary>
    public ThdSweepRequest ResolveFixedAnalysis()
    {
        if (AdaptiveResolution)
            return this;

        var (rateHz, fftSize) = SweepResolution.FixedAnalysisFor(SampleRateHz, FftSize, AvailableSampleRatesHz);
        return rateHz == SampleRateHz && fftSize == FftSize ? this : this with { SampleRateHz = rateHz, FftSize = fftSize };
    }

   public double EffectiveSampleRateHz =>
        AdaptiveResolution ? SweepResolution.SampleRateFor(EndFreqHz, supportedRatesHz: AvailableSampleRatesHz) : SampleRateHz;

    /// <summary>The FFT size a given sweep point is analyzed at — constant unless <see cref="AdaptiveResolution"/> is on.</summary>
    public int FftSizeAt(double freqHz) =>
        AdaptiveResolution ? SweepResolution.FftSizeFor(freqHz, EffectiveSampleRateHz) : FftSize;

    /// <summary>Analysis resolution at a given sweep point, Hz per bin.</summary>
    public double BinSizeHzAt(double freqHz) => EffectiveSampleRateHz / FftSizeAt(freqHz);

    /// <summary>
    /// How far past <see cref="EndFreqHz"/> the fundamental is measured under
    /// <see cref="ThdMethod.FrequencyNormalized"/>: <see cref="SweepResolution.HarmonicHeadroomOrder"/>
    /// times the end (the D2..D5 the chart draws individually all have a reference), capped where
    /// the sweep itself is capped. Equal to <see cref="EndFreqHz"/> for a conventional sweep, so
    /// callers can always read this as "the highest tone the sweep will play".
    /// </summary>
    public double ReferenceEndFreqHz =>
        ThdMethod == ThdMethod.FrequencyNormalized
            ? Math.Min(SweepResolution.HarmonicHeadroomOrder * EndFreqHz, MaxSweepFreqHz)
            : EndFreqHz;

    /// <summary>The highest tone any frequency sweep plays: a little under Nyquist, matching the runner's own ceiling.</summary>
    public double MaxSweepFreqHz => MaxFrequencyNyquistFraction * EffectiveSampleRateHz / 2.0;

    /// <summary>
    /// Fraction of Nyquist a sweep tone may reach. At Nyquist itself a tone has no harmonics and
    /// sits on the half-weighted top bin; 98 % keeps the last point clear of both.
    /// </summary>
    public const double MaxFrequencyNyquistFraction = 0.98;

    /// <summary>Throws <see cref="ArgumentOutOfRangeException"/> for anything the runner cannot act on.</summary>
    public void Validate()
    {
        ValidateCommon();

        if (Axis == SweepAxis.Amplitude)
            ValidateAmplitudeSweep();
        else
            ValidateFrequencySweep();
    }

    /// <summary>The checks that mean the same thing on either axis -- grid density, analysis size, channels.</summary>
    private void ValidateCommon()
    {
        if (StepsPerOctave is < 1 or > 48)
            throw new ArgumentOutOfRangeException(nameof(StepsPerOctave), StepsPerOctave, "Steps per octave must be between 1 and 48.");
        if (FftSize <= 0 || (FftSize & (FftSize - 1)) != 0)
            throw new ArgumentOutOfRangeException(nameof(FftSize), FftSize, "FFT size must be a power of two.");
        if (AverageCount < 1)
            throw new ArgumentOutOfRangeException(nameof(AverageCount), AverageCount, "Average count must be at least 1.");
        if (SampleRateHz <= 0.0)
            throw new ArgumentOutOfRangeException(nameof(SampleRateHz), SampleRateHz, "Sample rate must be positive.");
        if (!ProcessLeft && !ProcessRight)
            throw new ArgumentOutOfRangeException(nameof(ProcessLeft), "At least one channel must be measured.");
        if (MeasurementLoFreqHz < 0.0 || MeasurementHiFreqHz <= MeasurementLoFreqHz)
            throw new ArgumentOutOfRangeException(nameof(MeasurementHiFreqHz), MeasurementHiFreqHz,
                "The measurement band's upper edge must be above its lower one, and neither may be negative.");
    }

    private void ValidateFrequencySweep()
    {
        if (StartFreqHz <= 0.0)
            throw new ArgumentOutOfRangeException(nameof(StartFreqHz), StartFreqHz, "Start frequency must be greater than 0 Hz.");
        if (EndFreqHz <= StartFreqHz)
            throw new ArgumentOutOfRangeException(nameof(EndFreqHz), EndFreqHz, "End frequency must be above the start frequency.");
        if (LevelMode != ThdSweepLevelMode.GeneratorVoltage && LoadOhms <= 0.0)
            throw new ArgumentOutOfRangeException(nameof(LoadOhms), LoadOhms, "An output-referred level needs a load above 0 Ω.");

        // Judged against the size and rate the sweep will actually use at its lowest point, which
        // under AdaptiveResolution is neither of the requested ones. The adaptive sizer already
        // reaches for the largest permitted FFT down there, so this can still fail -- it just means
        // the start frequency is genuinely too low to analyze at any size the sweep will use.
        RequireResolvableFundamental(StartFreqHz, nameof(StartFreqHz), FftSizeAt(StartFreqHz));

        if (LevelUnit.IsPower() && LevelMode != ThdSweepLevelMode.OutputPower)
            throw new ArgumentOutOfRangeException(nameof(LevelUnit), "Watts only make sense for the output-power level mode.");
        if (LevelMode == ThdSweepLevelMode.OutputPower && !LevelUnit.IsPower())
            throw new ArgumentOutOfRangeException(nameof(LevelUnit), "The output-power level mode needs its level in watts or milliwatts.");
        if (LevelMode == ThdSweepLevelMode.OutputPower && LevelValue <= 0.0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(LevelValue), LevelValue, $"A target power must be positive ({LevelUnit.Label()}).");
        }
        if (StopThdPercent is not null)
            throw new ArgumentOutOfRangeException(nameof(StopThdPercent), StopThdPercent, "A THD stop threshold only applies to an amplitude sweep.");
        if (StopFromLevel is not null)
            throw new ArgumentOutOfRangeException(nameof(StopFromLevel), StopFromLevel, "A stop-threshold floor only applies to an amplitude sweep.");
        if (RestSeconds != 0.0)
            throw new ArgumentOutOfRangeException(nameof(RestSeconds), RestSeconds, "A rest between points only applies to an amplitude sweep, which is the one that heats the DUT up.");
    }

    /// <summary>
    /// The amplitude axis rejects the settings that only mean something when the frequency moves,
    /// rather than quietly ignoring them: adaptive resolution sizes the FFT from the sweep's
    /// frequency range (there is only one frequency here). A level <em>mode</em> is allowed since
    /// 2026-12-04: an output-referred one names the ladder's two ends at the DUT's output
    /// (<see cref="StartLevelValue"/>, <see cref="EndLevelValue"/>).
    ///
    /// <para>The noise-floor pass is <em>not</em> one of them: a residual the distortion traces sit
    /// above is as useful against level as against frequency — arguably more so, since the bottom of
    /// a level sweep is where the DUT's own distortion disappears into it.</para>
    /// </summary>
    private void ValidateAmplitudeSweep()
    {
        // The generator ladder's own bounds apply to a generator-referred ladder only: an
        // output-referred one is solved per point, and stops at the generator's ceiling when the DUT
        // cannot reach its target -- see OutputLevelReach.
        if (!OutputReferredLadder)
        {
            if (StartAmplitudeVolt < MinAmplitudeVolt)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(StartAmplitudeVolt), StartAmplitudeVolt,
                    $"Start amplitude must be at least {MinAmplitudeVolt * 1000:0.###} mV.");
            }

            if (EndAmplitudeVolt <= StartAmplitudeVolt)
                throw new ArgumentOutOfRangeException(nameof(EndAmplitudeVolt), EndAmplitudeVolt, "End amplitude must be above the start amplitude.");

            if (EndAmplitudeVolt > MaxGeneratorVolt)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(EndAmplitudeVolt), EndAmplitudeVolt,
                    $"End amplitude must be at most {MaxGeneratorVolt:0.##} V ({20.0 * Math.Log10(MaxGeneratorVolt):0.##} dBV) -- the ceiling of the widest output range.");
            }
        }

        OutputLevelRange.Validate(LevelMode, LevelUnit, StartLevelValue, EndLevelValue, LoadOhms);

        // The tone has to fit under the analysis' own ceiling: nothing bounded it here, so a tone
        // past Nyquist reached the generator and failed there rather than on the request.
        if (FixedFreqHz > MaxSweepFreqHz)
        {
            throw new ArgumentOutOfRangeException(
                nameof(FixedFreqHz), FixedFreqHz,
                $"The tone must be below {MaxSweepFreqHz:0} Hz at {EffectiveSampleRateHz:0} Hz.");
        }

        // Unconditional here, unlike a frequency sweep: the chart can plot output *power* against
        // the swept level, and that needs a load whichever way the level was specified.
        if (LoadOhms <= 0.0)
            throw new ArgumentOutOfRangeException(nameof(LoadOhms), LoadOhms, "A load above 0 Ω is needed to report output power.");

        RequireResolvableFundamental(FixedFreqHz, nameof(FixedFreqHz), FftSize);

        if (AdaptiveResolution)
            throw new ArgumentOutOfRangeException(nameof(AdaptiveResolution), "An amplitude sweep measures one frequency, so there is nothing for adaptive resolution to adapt to.");
        if (ThdMethod != ThdMethod.Conventional)
            throw new ArgumentOutOfRangeException(nameof(ThdMethod), ThdMethod, "An amplitude sweep measures one frequency, so there is no frequency response to normalize the harmonics against.");
        if (StopThdPercent is { } stopThd && !(stopThd > 0.0))
            throw new ArgumentOutOfRangeException(nameof(StopThdPercent), StopThdPercent, "The THD stop threshold must be above 0 %.");
        OutputLevelRange.ValidateStopFromAndRest(LevelMode, LevelUnit, StopFromLevel, RestSeconds);
    }

    /// <summary>
    /// Rejects a tone too few bins up for its own harmonics to be separable -- see
    /// <see cref="MinFundamentalBins"/>. The message names the FFT size that would work, because
    /// that is the only thing the caller can actually change about it.
    /// </summary>
    private void RequireResolvableFundamental(double freqHz, string paramName, int effectiveFftSize)
    {
        double effectiveSampleRateHz = EffectiveSampleRateHz;
        double effectiveBinSizeHz = effectiveSampleRateHz / effectiveFftSize;

        if (freqHz >= MinFundamentalBins * effectiveBinSizeHz)
            return;

        int neededFftSize = 1;
        while (neededFftSize < effectiveFftSize || freqHz < MinFundamentalBins * (effectiveSampleRateHz / neededFftSize))
            neededFftSize *= 2;

        string sizeAdvice = AdaptiveResolution
            ? $"Start the sweep above {MinFundamentalBins * effectiveBinSizeHz:0.#} Hz, or turn off adaptive resolution and pick an FFT size of {neededFftSize} or more."
            : $"Use an FFT size of {neededFftSize} or more, or stay above {MinFundamentalBins * effectiveBinSizeHz:0.#} Hz.";

        throw new ArgumentOutOfRangeException(
            paramName,
            freqHz,
            $"{freqHz:0.##} Hz is only {freqHz / effectiveBinSizeHz:0.#} bins up at {effectiveSampleRateHz / 1000:0.##} kHz / {effectiveFftSize} " +
            $"({effectiveBinSizeHz:0.###} Hz per bin); the harmonic analysis needs at least {MinFundamentalBins}. " +
            sizeAdvice);
    }
}

/// <summary>
/// One measured sweep point, for one channel. Percentages rather than ratios throughout because
/// that is the chart's default unit; dB is <c>20·log10(percent/100)</c> and is derived client-side.
///
/// <para>The same record serves both axes -- what varies between points is <see cref="FreqHz"/> on
/// a frequency sweep and <see cref="GeneratorDbv"/> on an amplitude one, and the chart's three
/// x-axis choices are all already here: the generator level, the measured
/// <see cref="FundamentalDbv"/> (the DUT's output) and <see cref="PowerWatt"/>.</para>
/// </summary>
public sealed record ThdSweepPoint(
    double FreqHz,
    int Channel,
    /// <summary>
    /// The fundamental the analyzer actually located, which is not necessarily
    /// <see cref="FreqHz"/>: the pipeline finds it by peak search, so if the tone never reached the
    /// DUT (or something louder sits in the band) this diverges from the frequency that was asked
    /// for. Worth carrying rather than assuming — it is the one number that tells a stale or
    /// mis-locked reading apart from a real one.
    /// </summary>
    double MeasuredFreqHz,
    double FundamentalDbv,
    double GainDb,
    double PowerWatt,
    double ThdPercent,
    double ThdNPercent,
    double SnrDb,
    /// <summary>D2..D5 as a percentage of the fundamental, index 0 = 2nd harmonic. Short if the upper harmonics fell outside the spectrum.</summary>
    IReadOnlyList<double> HarmonicPercent,
    /// <summary>The 6th harmonic and above, power-summed into one bucket — see <see cref="Tonebench.Dsp.SpectrumMetrics.PartialThd"/>.</summary>
    double D6PlusPercent,
    /// <summary>The generator-off residual noise as a percentage of this point's fundamental. 0 when the noise pass was skipped.</summary>
    double NoisePercent,
    /// <summary>
    /// The generator amplitude this point was measured at. Constant across a frequency sweep (it is
    /// the level the whole sweep ran at, solved by probing for the output-referred modes); the swept
    /// variable itself on an amplitude sweep, and there the chart's "input voltage" x axis.
    /// </summary>
    double GeneratorDbv,
    /// <summary>
    /// A small (at most <see cref="SpectrumPipeline.PreviewMaxColumns"/>-point) decimated spectrum
    /// and oscilloscope trace, captured at the same moment as this point's metrics -- the only
    /// moment the underlying samples exist, since the ring buffer moves on to the next frequency the
    /// instant this point is read. Null only if the pipeline was not asked to capture previews (see
    /// <see cref="Streaming.SpectrumPipelineOptions.CapturePreview"/>), which <see cref="ThdSweepRunner"/>
    /// always turns on -- so in practice these are populated for every sweep point.
    /// </summary>
    SweepPreviewSeries? PreviewFft,
    SweepPreviewSeries? PreviewScope,
    /// <summary>
    /// The frequency-normalized figures — each harmonic over the fundamental measured at its own
    /// frequency (see <see cref="ThdMethod.FrequencyNormalized"/>) — as a percentage. Null on a
    /// conventional sweep, and null on a normalized one wherever the fundamental at n·f has not
    /// been measured: every point until the sweep reaches 2f, and for good on the points near the
    /// top of the extended grid, above which nothing was swept. <b>Null, never NaN</b>: this record
    /// is serialized on the status endpoint, and a NaN truncates the whole response.
    /// </summary>
    double? NormalizedThdPercent = null,
    /// <summary>Normalized D2..D5, index 0 = second harmonic; always four entries, each null without a reference.</summary>
    IReadOnlyList<double?>? NormalizedHarmonicPercent = null,
    /// <summary>Normalized sixth harmonic and above, power-summed, like <see cref="D6PlusPercent"/>.</summary>
    double? NormalizedD6PlusPercent = null,
    /// <summary>
    /// Why this point cannot be fully trusted, as <see cref="SweepSuspect"/> bits; 0 for a point
    /// captured cleanly. Set when a retake did not cure what <see cref="SweepPointTrust"/> checks --
    /// a break in the stream, a capture shorter than its stimulus, or a reading of some other tone.
    /// </summary>
    int Suspect = SweepSuspect.None,
    /// <summary>
    /// The noise in each one-third-octave band with the tone and its harmonics cut out -- see
    /// <see cref="ThirdOctaveNoise"/>. Read on an amplitude sweep only, where comparing it across the
    /// levels is the noise-modulation reading; null on a frequency sweep and on a stored point that
    /// has no <c>nb*</c> rows.
    /// </summary>
    NoiseBands? NoiseBands = null,
    /// <summary>
    /// The input range the point's record was captured on, where the session reported one. Carried
    /// with the noise bands because the analyzer's own floor moves with the range: two points on
    /// different ranges differ in noise by the analyzer's step, not by anything the DUT did.
    /// </summary>
    double? InputRangeDbv = null);

/// <summary>A running or finished sweep, as the status endpoint reports it.</summary>
public sealed record ThdSweepStatus(
    bool Running,
    ThdSweepPhase Phase,
    int Index,
    int Total,
    double CurrentFreqHz,
    /// <summary>The generator amplitude actually used — solved by probing for the output-referred modes.</summary>
    double GeneratorAmpDbv,
    string? Error,
    IReadOnlyList<ThdSweepPoint> Points,
    /// <summary>Which quantity the sweep steps, so a reattaching client knows how to read the progress fields.</summary>
    SweepAxis Axis = SweepAxis.Frequency,
    /// <summary>The generator amplitude of the point being measured, in volts. Only moves on the amplitude axis.</summary>
    double CurrentAmplitudeVolt = 0.0,
    /// <summary>How the points' harmonics are referenced, so a client knows which of a point's two sets of figures the run is about.</summary>
    ThdMethod ThdMethod = ThdMethod.Conventional,
    /// <summary>
    /// Why a <see cref="ThdSweepPhase.Finished"/> sweep ended before its last planned point -- the
    /// THD stop threshold, today. Null for a sweep that ran to the end. Not a phase of its own, so
    /// nothing that asks "is it over" has to learn about it.
    /// </summary>
    string? StopReason = null,
    /// <summary>
    /// Points the sweep measured and got no reading from -- no fundamental found on a measured
    /// channel -- so no point was made. They used to leave a gap in the chart and nothing else.
    /// </summary>
    int PointsWithoutReading = 0,
    /// <summary>
    /// The level list this run is one pass of, or the last one's; null when no list has run since
    /// the app started. Put on by the endpoints (<see cref="ThdLevelSequence.Decorate"/>), never by
    /// the runner, which knows nothing of the passes around the one it is running.
    /// </summary>
    ThdLevelSequenceStatus? LevelSequence = null);

/// <summary>
/// A THD-vs-frequency run at several levels -- see <see cref="ThdLevelSequence"/>.
/// </summary>
/// <param name="Running">True from the first pass's start to the last pass's save, gaps included.</param>
/// <param name="Pass">The pass being measured, from 1; the last one once the list has ended.</param>
/// <param name="Levels">Every level of the list, in the order they are measured, in the request's own unit.</param>
/// <param name="SavedResultIds">One per pass that finished and was saved, in order.</param>
/// <param name="Error">Why the list ended early -- a pass that failed or a save that was refused. Null otherwise, and null when it was cancelled.</param>
public sealed record ThdLevelSequenceStatus(
    bool Running,
    int Pass,
    IReadOnlyList<double> Levels,
    string LevelUnit,
    long MeasurementTypeId,
    IReadOnlyList<long> SavedResultIds,
    string? Error);

/// <summary>The immediate reply to a start request: the sweep itself runs in the background.</summary>
/// <param name="PointCount">How many points the sweep will measure.</param>
/// <param name="FrequenciesHz">The grid a frequency sweep steps. One repeated value on the amplitude axis.</param>
/// <param name="AmplitudesVolt">The grid an amplitude sweep steps, in volts. Empty on the frequency axis.</param>
public sealed record ThdSweepStarted(
    int PointCount,
    IReadOnlyList<double> FrequenciesHz,
    IReadOnlyList<double>? AmplitudesVolt = null);
