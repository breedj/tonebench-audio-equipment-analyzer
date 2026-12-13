using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>What a monitor run plays while it watches.</summary>
public enum MonitorStimulus
{
    /// <summary>One tone, held on for the whole run: the DUT warms up under signal, as it will be used.</summary>
    Tone = 0,

    /// <summary>Nothing: the run watches the DUT's noise and hum settle.</summary>
    Off = 1,
}

/// <summary>
/// A monitor run: one tone (or none) held for minutes or hours, and a reading every interval of
/// what the FFT screen's own figures say — level, frequency, THD, THD+N, SNR, H2, H3, noise — so a
/// warm-up, a bias drift or a thermal effect can be read off as a curve against time. See
/// <see cref="MonitorRunner"/>.
///
/// <para>Generator voltage only, no level mode: the point is to hold the stimulus constant and watch
/// the DUT move, and a level solved against the DUT's output would chase exactly what is being
/// watched.</para>
/// </summary>
public sealed record MonitorRequest(
    MonitorStimulus Stimulus,
    double FrequencyHz,
    double LevelValue,
    ThdSweepLevelUnit LevelUnit,
    bool GenerateLeft,
    bool GenerateRight,
    double IntervalS,
    double DurationS,
    int FftSize,
    double SampleRateHz,
    int AverageCount)
{
    public const double DefaultFrequencyHz = 1000.0;

    public const double DefaultLevelDbv = -20.0;

    /// <summary>One reading every five seconds: 360 an half-hour, which is a curve and not a cloud.</summary>
    public const double DefaultIntervalS = 5.0;

    /// <summary>Half an hour, a valve amplifier's warm-up and then some. Zero runs until Stop.</summary>
    public const double DefaultDurationS = 1800.0;

    public const int DefaultFftSize = 32768;

    public const double DefaultSampleRateHz = 48_000.0;

    /// <summary>Four records a reading: a steadier curve than one, and still well inside the default interval.</summary>
    public const int DefaultAverageCount = 4;

    public const double MinIntervalS = 1.0;

    public const double MaxIntervalS = 600.0;

    /// <summary>A day. Longer than that is a logger's job, and the point cap would end it first anyway.</summary>
    public const double MaxDurationS = 86_400.0;

    public const int MinFftSize = 4096;

    public const int MaxFftSize = 262_144;

    public const int MaxAverages = 64;

    public const double MinFrequencyHz = 20.0;

    public const double MaxFrequencyHz = 20_000.0;

    public const double MinLevelDbv = -80.0;

    /// <summary>The most readings one run keeps: 50 000 is 69 hours at the default interval, and a bound on what a run left going holds and saves.</summary>
    public const int MaxPoints = 50_000;

    /// <summary>The rates this run may choose among — stamped by the runner, see <see cref="CrosstalkRequest.AvailableSampleRatesHz"/>.</summary>
    public IReadOnlyList<double>? AvailableSampleRatesHz { get; init; }

    /// <summary>The bench's generator ceiling in dBV, stamped by the runner — see <see cref="GeneratorCeiling"/>.</summary>
    public double? MaxGeneratorDbv { get; init; }

    public double LevelDbv => LevelUnit.ToDbv(LevelValue, 8.0);

    public bool PlaysTone => Stimulus == MonitorStimulus.Tone;

    /// <summary>This request at a rate the bench has, keeping the bin width — see <see cref="SweepResolution.FixedAnalysisFor"/>.</summary>
    public MonitorRequest ResolveFixedAnalysis()
    {
        var (rateHz, fftSize) = SweepResolution.FixedAnalysisFor(SampleRateHz, FftSize, AvailableSampleRatesHz);
        return rateHz == SampleRateHz && fftSize == FftSize ? this : this with { SampleRateHz = rateHz, FftSize = fftSize };
    }

    public double EffectiveSampleRateHz => SampleRateHz;

    /// <summary>The tone as played, snapped onto a bin.</summary>
    public CoherentTone Tone => CoherentFrequency.Nearest(FrequencyHz, SampleRateHz, FftSize);

    /// <summary>How long one reading takes to capture: the averaged records, back to back.</summary>
    public double ReadingSeconds => AverageCount * (double)FftSize / SampleRateHz;

    /// <exception cref="ArgumentOutOfRangeException">Something about the request cannot be measured.</exception>
    public void Validate()
    {
        if (!double.IsFinite(SampleRateHz) || SampleRateHz <= 0.0)
            throw new ArgumentOutOfRangeException(nameof(SampleRateHz), SampleRateHz, "The sample rate must be positive.");

        if (FftSize < MinFftSize || FftSize > MaxFftSize || (FftSize & (FftSize - 1)) != 0)
            throw new ArgumentOutOfRangeException(nameof(FftSize), FftSize, $"The record length must be a power of two between {MinFftSize} and {MaxFftSize} points.");

        if (AverageCount < 1 || AverageCount > MaxAverages)
            throw new ArgumentOutOfRangeException(nameof(AverageCount), AverageCount, $"Averages must be between 1 and {MaxAverages}.");

        if (!double.IsFinite(IntervalS) || IntervalS < MinIntervalS || IntervalS > MaxIntervalS)
            throw new ArgumentOutOfRangeException(nameof(IntervalS), IntervalS, $"The interval must be between {MinIntervalS:0} s and {MaxIntervalS / 60:0} minutes.");

        // A reading cannot be taken faster than it can be captured; the interval is the time between
        // the starts of two readings, so it has to hold one with room for the analysis.
        if (ReadingSeconds > IntervalS)
        {
            throw new ArgumentOutOfRangeException(
                nameof(IntervalS), IntervalS,
                $"One reading takes {ReadingSeconds:0.#} s to capture ({AverageCount} × {FftSize} points), longer than the {IntervalS:0.#} s interval. Lengthen the interval or shorten the record.");
        }

        if (!double.IsFinite(DurationS) || DurationS < 0.0 || DurationS > MaxDurationS)
            throw new ArgumentOutOfRangeException(nameof(DurationS), DurationS, "The duration must be between 0 (until stopped) and 24 hours.");

        if (DurationS > 0.0 && DurationS < IntervalS)
            throw new ArgumentOutOfRangeException(nameof(DurationS), DurationS, "The duration must hold at least one interval.");

        if (!PlaysTone)
            return;

        if (!GenerateLeft && !GenerateRight)
            throw new ArgumentOutOfRangeException(nameof(GenerateLeft), GenerateLeft, "A tone has to be played on at least one output.");

        if (!double.IsFinite(FrequencyHz) || FrequencyHz < MinFrequencyHz || FrequencyHz > MaxFrequencyHz)
            throw new ArgumentOutOfRangeException(nameof(FrequencyHz), FrequencyHz, $"The tone must be between {MinFrequencyHz:0} Hz and {MaxFrequencyHz / 1000.0:0} kHz.");

        if (FrequencyHz > 0.45 * SampleRateHz)
            throw new ArgumentOutOfRangeException(nameof(FrequencyHz), FrequencyHz, $"A {FrequencyHz:0} Hz tone is too close to the Nyquist frequency of {SampleRateHz / 2.0:0} Hz.");

        if (Tone.Bin < SteppedResponseRequest.MinFundamentalBins)
            throw new ArgumentOutOfRangeException(nameof(FrequencyHz), FrequencyHz, $"A {FrequencyHz:0} Hz tone is too low to read at {FftSize} points; use a longer record or a higher tone.");

        if (LevelUnit.IsPower())
            throw new ArgumentOutOfRangeException(nameof(LevelUnit), LevelUnit, "The level is a generator voltage: dBV, V or mV.");

        if (!double.IsFinite(LevelDbv) || LevelDbv < MinLevelDbv)
            throw new ArgumentOutOfRangeException(nameof(LevelValue), LevelValue, $"The generator level must be at least {MinLevelDbv:0} dBV.");

        GeneratorCeiling.Require(LevelDbv, MaxGeneratorDbv, nameof(LevelValue), "The generator level");
    }
}

/// <summary>What <c>POST /api/monitor/start</c> answers with.</summary>
public sealed record MonitorStarted(double SampleRateHz, int FftSize, double IntervalS, double DurationS, double ReadingSeconds);

/// <summary>The monitor runner's state. Absent is null, never NaN.</summary>
public sealed record MonitorStatus(
    bool Running,
    FrequencyResponsePhase Phase,
    string? Error,
    string? Warning,
    MonitorStimulus Stimulus,
    double FrequencyHz,
    double SampleRateHz,
    int FftSize,
    double IntervalS,
    double DurationS,
    double GeneratorAmpDbv,
    double? InputRangeDbv,
    double ElapsedS,
    /// <summary>How many readings the run holds in all.</summary>
    int PointCount,
    /// <summary>
    /// The index of <see cref="Points"/>' first entry: 0 on <c>/status</c>, which sends them all, and
    /// the client's own count on <c>/poll</c>, which sends only what it has not seen — an hour at a
    /// reading every second is 3600 of them, resent on every one otherwise.
    /// </summary>
    int FirstPointIndex,
    /// <summary>
    /// Changes whenever the run's readings are replaced rather than added to — a new run, a clear,
    /// another measurement's run handed back. A client holding readings of another generation
    /// throws them away and asks from the start, or it would splice two runs together.
    /// </summary>
    long Generation,
    IReadOnlyList<MonitorPoint> Points,
    int RangeSteps,
    int DiscardedReadings);

/// <summary>What <c>GET /api/monitor/poll</c> answers with: the change stamp to send next time, and the status as of it.</summary>
public sealed record MonitorPollResponse(long Stamp, MonitorStatus Status);

/// <summary>A stored monitor result read back: its readings, as the status carries them.</summary>
public sealed record MonitorStoredResult(MonitorStimulus Stimulus, double IntervalS, IReadOnlyList<MonitorPoint> Points);
