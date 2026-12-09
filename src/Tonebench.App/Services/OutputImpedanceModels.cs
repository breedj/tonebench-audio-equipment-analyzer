using System.Numerics;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// One output-impedance (damping factor) run: the DUT's gain measured with a stepped sine at a
/// fixed output level into two different loads, and the output impedance solved from the two —
/// <see cref="OutputImpedanceMath.Solve"/> — against frequency. The tutorial's <i>PWR Output
/// Impedance</i> uses a load and then no load; here the second pass is another load by default
/// (8 Ω then 4 Ω), because an output transformer with signal on it and nothing across its secondary
/// is how tube amplifiers are killed, and "open" is the explicit option for the amplifiers that can
/// take it. The acquisition half is the stepped sweep — the same grid, level modes and adaptive
/// resolution as <see cref="SteppedResponseRequest"/> — which is why this runs on
/// <see cref="SteppedCaptureSupport"/> like the crosstalk measurement does.
///
/// <para>Three resistances, on purpose. <see cref="LoadOhms"/> is the resistor connected for the
/// first pass, and what a power target converts through; <see cref="SecondLoadOhms"/> the one for
/// the second (null = open); <see cref="NominalOhms"/> is what the damping factor is quoted
/// against, because a specification sheet always says 8 Ω whatever tap the amplifier was measured
/// on, while a tube amplifier's 4 Ω tap is measured with 4 Ω.</para>
///
/// <para><see cref="RightChannelIsReference"/> decides what the ratio is. Off, each pass reads the
/// tone's <em>level</em> on the left input and the ratio is a ratio of magnitudes — the QA40x's
/// figure, which assumes Zout is in phase with the load. A reactive Zout then reads wrong in both
/// directions: <b>low</b> while it is small against the loads (an output coil's j0.19 Ω into 8 Ω
/// moves the level by 0.03 dB, as if it were 0.03 Ω), and <b>high, climbing steeply</b> once it is
/// comparable with them — with two loads the solve's denominator runs to zero, so a tube amplifier's
/// 2 Ω + 0.3 mH reads 47 Ω at 10 kHz and 180 Ω at 20 kHz against a true 19 and 38 (2026-12-09). See
/// <see cref="OutputImpedanceMath.MagnitudeOnlyLimitOhms"/> for the warning that marks it. On, the right output
/// is looped to the right input in both passes so each gain is a complex value and the ratio is
/// complex too: Zout comes out with its phase and the coil is recovered.</para>
/// </summary>
public sealed record OutputImpedanceRequest(
    double StartFreqHz,
    double EndFreqHz,
    int StepsPerOctave,
    ThdSweepLevelMode LevelMode,
    double LevelValue,
    ThdSweepLevelUnit LevelUnit,
    double LoadOhms,
    double? SecondLoadOhms,
    double NominalOhms,
    bool RightChannelIsReference,
    int FftSize,
    WindowType Window,
    int AverageCount,
    double SampleRateHz,
    bool AdaptiveResolution)
{
    public const int DefaultFftSize = SteppedResponseRequest.DefaultFftSize;

    public const double DefaultSampleRateHz = SteppedResponseRequest.DefaultSampleRateHz;

    public const int MinFundamentalBins = SteppedResponseRequest.MinFundamentalBins;

    public const double MaxFrequencyNyquistFraction = SteppedResponseRequest.MaxFrequencyNyquistFraction;

    public const int MinAverageCount = SteppedResponseRequest.MinAverageCount;

    public const int MaxAverageCount = SteppedResponseRequest.MaxAverageCount;

    /// <summary>The passes a run makes, in order: the first load (the level target is defined into it), then the second load or open.</summary>
    public const int PassCount = 2;

    /// <summary>True when the second pass is taken with nothing on the output — the tutorial's arrangement.</summary>
    public bool SecondPassIsOpen => SecondLoadOhms is null;

    /// <summary>The requested drive level in dBV, whatever unit it was entered in. Watts convert through the load: V = sqrt(P·R).</summary>
    public double LevelDbv => LevelUnit.ToDbv(LevelValue, LoadOhms);

    /// <summary>True when the generator amplitude has to be found by probing the DUT's output at 1 kHz, in the loaded pass.</summary>
    public bool SolvesGeneratorLevel => LevelMode != ThdSweepLevelMode.GeneratorVoltage;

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
    /// The bench's generator ceiling in dBV, stamped by the runner before <c>Validate()</c> reads it --
    /// see <see cref="GeneratorCeiling"/>. Null where it is not known, which refuses nothing.
    /// </summary>
    public double? MaxGeneratorDbv { get; init; }

    /// <summary>
    /// This request with its fixed analysis on the bench's ladder: unchanged under adaptive
    /// resolution and wherever the preferred rate is available; otherwise the same bin width at a
    /// rate the bench has -- see <see cref="SweepResolution.FixedAnalysisFor"/>. Called by the runner
    /// once the ladder is stamped and before <c>Validate()</c>.
    /// </summary>
    public OutputImpedanceRequest ResolveFixedAnalysis()
    {
        if (AdaptiveResolution)
            return this;

        var (rateHz, fftSize) = SweepResolution.FixedAnalysisFor(SampleRateHz, FftSize, AvailableSampleRatesHz);
        return rateHz == SampleRateHz && fftSize == FftSize ? this : this with { SampleRateHz = rateHz, FftSize = fftSize };
    }

   public double EffectiveSampleRateHz => AdaptiveResolution
        ? SweepResolution.SampleRateFor(
                EndFreqHz, harmonicOrder: 1, nyquistFraction: MaxFrequencyNyquistFraction,
                supportedRatesHz: AvailableSampleRatesHz)
        : SampleRateHz;

    public double MaxFrequencyHz => MaxFrequencyNyquistFraction * EffectiveSampleRateHz / 2.0;

    public int StandardFftCeiling => SweepResolution.BoundsFor(EffectiveSampleRateHz).Ceiling;

    public double StandardLowestHz =>
        SweepResolution.LowestToneHz(EffectiveSampleRateHz, StandardFftCeiling, MinFundamentalBins);

    public int FftCeiling => StartFreqHz < StandardLowestHz ? ExtendedFftCeiling : StandardFftCeiling;

    public int ExtendedFftCeiling => SweepResolution.ExtendedCeilingFor(EffectiveSampleRateHz);

    public double LowestMeasurableHz => SweepResolution.LowestToneHz(
        EffectiveSampleRateHz, AdaptiveResolution ? FftCeiling : FftSize, MinFundamentalBins);

    public int FftSizeAt(double freqHz) => AdaptiveResolution
        ? SweepResolution.FftSizeAt(freqHz, EffectiveSampleRateHz, FftCeiling)
        : FftSize;

    /// <summary>Throws <see cref="ArgumentOutOfRangeException"/> for anything the runner cannot act on.</summary>
    public void Validate()
    {
        if (StartFreqHz <= 0.0)
            throw new ArgumentOutOfRangeException(nameof(StartFreqHz), StartFreqHz, "Start frequency must be greater than 0 Hz.");
        if (EndFreqHz <= StartFreqHz)
            throw new ArgumentOutOfRangeException(nameof(EndFreqHz), EndFreqHz, "End frequency must be above the start frequency.");
        if (StepsPerOctave is < 1 or > 48)
            throw new ArgumentOutOfRangeException(nameof(StepsPerOctave), StepsPerOctave, "Steps per octave must be between 1 and 48.");
        if (FftSize <= 0 || (FftSize & (FftSize - 1)) != 0)
            throw new ArgumentOutOfRangeException(nameof(FftSize), FftSize, "FFT size must be a power of two.");

        if (AverageCount is < MinAverageCount or > MaxAverageCount)
        {
            throw new ArgumentOutOfRangeException(
                nameof(AverageCount), AverageCount,
                $"Averages must be between {MinAverageCount} and {MaxAverageCount}.");
        }

        if (SampleRateHz <= 0.0)
            throw new ArgumentOutOfRangeException(nameof(SampleRateHz), SampleRateHz, "Sample rate must be positive.");

        // Both resistances are read at every point, not only under the power mode: the load is the
        // R in Zout = R·(ratio − 1) and the nominal is the numerator of the damping factor.
        if (!(LoadOhms > 0.0) || double.IsInfinity(LoadOhms))
            throw new ArgumentOutOfRangeException(nameof(LoadOhms), LoadOhms, "The first load must be a positive resistance in ohms.");
        if (SecondLoadOhms is { } second)
        {
            if (!(second > 0.0) || double.IsInfinity(second))
                throw new ArgumentOutOfRangeException(nameof(SecondLoadOhms), second, "The second load must be a positive resistance in ohms, or open.");
            // Two equal loads measure the same divider twice and solve for nothing — the formula's
            // denominator is zero at every point.
            if (Math.Abs(second - LoadOhms) < 1e-6 * Math.Max(1.0, LoadOhms))
                throw new ArgumentOutOfRangeException(nameof(SecondLoadOhms), second, "The two loads must differ; two passes into the same load say nothing about the output impedance.");
        }
        if (!(NominalOhms > 0.0) || double.IsInfinity(NominalOhms))
            throw new ArgumentOutOfRangeException(nameof(NominalOhms), NominalOhms, "The nominal impedance the damping factor is quoted against must be positive.");

        if (LevelMode is not (ThdSweepLevelMode.GeneratorVoltage or ThdSweepLevelMode.OutputVoltage or ThdSweepLevelMode.OutputPower))
        {
            throw new ArgumentOutOfRangeException(
                nameof(LevelMode), LevelMode,
                "An output-impedance run is driven by generator (input) voltage, DUT output voltage or DUT output power.");
        }

        if (LevelUnit.IsPower() && LevelMode != ThdSweepLevelMode.OutputPower)
            throw new ArgumentOutOfRangeException(nameof(LevelUnit), LevelUnit, "Watts only make sense for the output-power level mode.");

        if (LevelMode == ThdSweepLevelMode.OutputPower && !LevelUnit.IsPower())
            throw new ArgumentOutOfRangeException(nameof(LevelUnit), LevelUnit, "An output-power level is specified in watts or milliwatts.");

        if (double.IsNaN(LevelValue) || double.IsInfinity(LevelValue))
            throw new ArgumentOutOfRangeException(nameof(LevelValue), LevelValue, "Amplitude must be a finite number.");

        if (LevelUnit != ThdSweepLevelUnit.Dbv && LevelValue <= 0.0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(LevelValue), LevelValue,
                LevelUnit.IsPower() ? "A target power must be positive." : "A voltage amplitude must be positive.");
        }

        // A generator voltage is what will be played, so it is judged against what this bench can
        // play. An output-referred target is the probe's to reach and is not -- see GeneratorCeiling.
        if (LevelMode == ThdSweepLevelMode.GeneratorVoltage)
            GeneratorCeiling.Require(LevelDbv, MaxGeneratorDbv, nameof(LevelValue), "The generator level");

        RequireResolvableTone();
    }

    private void RequireResolvableTone()
    {
        double sampleRateHz = EffectiveSampleRateHz;
        int fftSize = FftSizeAt(StartFreqHz);
        double binSizeHz = sampleRateHz / fftSize;

        if (StartFreqHz >= MinFundamentalBins * binSizeHz)
            return;

        string advice = AdaptiveResolution
            ? $"Start above {LowestMeasurableHz:0.##} Hz."
            : $"Turn on adaptive resolution, which sizes the low points for the frequency asked for (down to "
                + $"{MinFundamentalBins * sampleRateHz / ExtendedFftCeiling:0.##} Hz), "
                + $"or start above {MinFundamentalBins * binSizeHz:0.##} Hz.";

        throw new ArgumentOutOfRangeException(
            nameof(StartFreqHz),
            StartFreqHz,
            $"{StartFreqHz:0.##} Hz is only {StartFreqHz / binSizeHz:0.#} bins up at {sampleRateHz / 1000:0.##} kHz / {fftSize} " +
            $"({binSizeHz:0.###} Hz per bin); reading a level needs at least {MinFundamentalBins}. " +
            advice);
    }

}

/// <summary>The arithmetic of the load-step measurement, on its own so it can be pinned.</summary>
public static class OutputImpedanceMath
{
    /// <summary>
    /// The output impedance behind two gains into two loads. With <c>q = G₂/G₁</c> (the second pass
    /// relative to the first; complex when both carry a phase, a plain magnitude ratio otherwise) and
    /// the amplifier a source behind <c>Z</c>: <c>G₁ = R₁/(R₁+Z)</c>, <c>G₂ = R₂/(R₂+Z)</c>, so
    /// <c>Z = R₁·R₂·(q − 1) / (R₂ − R₁·q)</c>. With the second pass open (<paramref name="secondLoadOhms"/>
    /// null) that is the tutorial's <c>Z = R₁·(q − 1)</c>.
    ///
    /// <para>A magnitude-only ratio assumes Z in phase with the loads, and a reactive Z reads low while
    /// it is small against them and high once it is not — see <see cref="OutputImpedanceRequest"/>. For any positive Z the denominator has the sign of
    /// <c>R₂ − R₁</c> (it is <c>R₂·(R₂ − R₁)/(R₂ + Z)</c>); a ratio that puts it at zero or the wrong
    /// side — which no positive Z produces, but noise on a very high damping factor can — is clamped
    /// to <see cref="ImpedanceMath.MaxOhms"/> rather than returned as a negative or infinite resistance.</para>
    /// </summary>
    public static Complex Solve(Complex ratioSecondOverFirst, double firstLoadOhms, double? secondLoadOhms)
    {
        var q = ratioSecondOverFirst;
        if (secondLoadOhms is not { } r2)
            return Bounded(firstLoadOhms * (q - Complex.One));

        var denominator = r2 - (firstLoadOhms * q);
        if (!(denominator.Real * (r2 - firstLoadOhms) > 0.0) && Math.Abs(denominator.Imaginary) < 1e-12)
            return new Complex(ImpedanceMath.MaxOhms, 0.0);

        return Bounded(firstLoadOhms * r2 * (q - Complex.One) / denominator);
    }

    /// <summary>
    /// The smallest difference between the two passes' gains this measurement claims to resolve. A
    /// point whose gains differ by less is noise on top of an output impedance too small to read: an
    /// amplifier with a damping factor of 286 into 8 Ω moves its level by 0.03 dB between 8 Ω and
    /// 4 Ω, so a few thousandths of a decibel is already well past what a datasheet quotes, and below
    /// it the solve is reading the two passes' own scatter.
    /// </summary>
    public const double ResolutionDb = 0.005;

    /// <summary>
    /// The output impedance a gain difference of exactly <see cref="ResolutionDb"/> solves to for
    /// these two loads -- the floor under every Zout this run can report. A point that solves below
    /// it is quoted as "below" this figure and its damping factor as "above" the one it implies,
    /// rather than as the figure the noise happened to give. The ratio is taken the way a real
    /// source moves it: up into a lighter second load (or an open one), down into a heavier.
    /// </summary>
    public static double ResolutionOhms(double firstLoadOhms, double? secondLoadOhms)
    {
        double step = Math.Pow(10.0, ResolutionDb / 20.0);
        double q = secondLoadOhms is { } r2 && r2 < firstLoadOhms ? 1.0 / step : step;
        return Solve(new Complex(q, 0.0), firstLoadOhms, secondLoadOhms).Magnitude;
    }

    /// <summary>
    /// The solved |Zout| at and above which a <em>magnitude-only</em> point is flagged: the smaller of
    /// the two loads, or the one load when the second pass is open.
    ///
    /// <para>A magnitude ratio cannot tell resistance from reactance, and the method assumes the first.
    /// While Zout is small against the loads that costs little and reads a reactive Zout low; once it
    /// is comparable with them the error is tens of percent either way — a pure reactance equal to a
    /// 4 Ω second load reads 2.9 Ω with 8 Ω first, and one equal to 8 Ω reads 11.1 Ω — and beyond, with
    /// two loads, it runs away: <c>R₂ − R₁·q</c> is <c>R₂(R₂ − R₁)/(R₂ + Z)</c> for a resistive Z, at
    /// half its low-Zout value at this limit and heading for zero, so every point past it is mostly the
    /// method's assumption and the passes' noise. Found on the simulator's tube model, which read
    /// 1457.5 Ω at 20 kHz for a source of 107.5 Ω (2026-12-09). A referenced run solves the complex
    /// ratio and is exact there, so it is never flagged.</para>
    /// </summary>
    public static double MagnitudeOnlyLimitOhms(double firstLoadOhms, double? secondLoadOhms) =>
        secondLoadOhms is { } r2 ? Math.Min(firstLoadOhms, r2) : firstLoadOhms;

    /// <summary>
    /// <paramref name="z"/>, or <see cref="ImpedanceMath.MaxOhms"/> where it is past it or not a
    /// number at all. Both forms of the solve go through it: the open one returned its arithmetic as
    /// it came until 2026-12-05, so a first pass that read nothing -- an output shorted, a cable
    /// in the wrong socket -- solved to 3.6e161 ohm, and an exactly silent one to infinity, which
    /// truncates the status's JSON part way through.
    /// </summary>
    private static Complex Bounded(Complex z) =>
        double.IsFinite(z.Real) && double.IsFinite(z.Imaginary) && z.Magnitude <= ImpedanceMath.MaxOhms
            ? z
            : new Complex(ImpedanceMath.MaxOhms, 0.0);
}

/// <summary>
/// The immediate answer to a start request. <see cref="PointCount"/> is per pass; the status's
/// <c>PointCount</c> is the total over both passes, and <see cref="EstimatedSeconds"/> covers both
/// (not the wait between them, which is the user's).
/// </summary>
public sealed record OutputImpedanceStarted(
    int PassCount,
    int PointCount,
    IReadOnlyList<double> FrequenciesHz,
    double SampleRateHz,
    int AverageCount,
    double EstimatedSeconds);

/// <summary>
/// Where the output-impedance measurement is and what it has found.
///
/// <para>The point counters run over both passes so the progress line stays monotone; the phase
/// says which pass is being measured (<see cref="FrequencyResponsePhase.WaitingForLoadChange"/>
/// between them). <see cref="Trace"/> is the Zout curve, an impedance trace in every respect, and
/// is null until the open pass has completed at least two points. Every reading below it is
/// <b>null when absent, never NaN</b> — <c>System.Text.Json</c> refuses a NaN part way through the
/// body, and the client then sees a 200 with a truncated document and nothing to say why.</para>
/// </summary>
/// <param name="InputRangeDbv">The one input range both passes were read at — the first pass picks it and the second holds it.</param>
/// <param name="SecondLoadOhms">The second pass's load; null when it was taken open.</param>
/// <param name="Warning">Set when the range moved between the passes at some point (a step-up firing as the clip backstop), which puts that point's ratio in doubt; when points fell below <paramref name="ResolutionOhms"/> or solved to no impedance a source can have; and for the checked capture's flagged points.</param>
/// <param name="ResolutionOhms">The Zout a gain difference of <see cref="OutputImpedanceMath.ResolutionDb"/> solves to for these loads; null until the curve exists.</param>
/// <param name="UnresolvedHz">The points whose Zout solved below <paramref name="ResolutionOhms"/> — quoted as "below" it, and their damping factor as "above". Null when there are none.</param>
public sealed record OutputImpedanceStatus(
    bool Running,
    FrequencyResponsePhase Phase,
    int PassesCompleted,
    int PointsMeasured,
    int PointCount,
    double GeneratorAmpDbv,
    double? InputRangeDbv,
    double BinHz,
    double SampleRateHz,
    int FftSize,
    double LoadOhms,
    double? SecondLoadOhms,
    double NominalOhms,
    bool RightChannelIsReference,
    string? Error,
    string? Warning,
    ImpedanceTrace? Trace,
    double? MedianOhms,
    double? ZoutAt1kOhms,
    double? DampingFactorAt1k,
    double? FirstGainAt1kDb,
    double? SecondGainAt1kDb,
    double? ResolutionOhms = null,
    IReadOnlyList<double>? UnresolvedHz = null);
