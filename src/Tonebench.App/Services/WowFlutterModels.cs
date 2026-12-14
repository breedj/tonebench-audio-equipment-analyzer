using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>Where the test tone comes from.</summary>
public enum WowFlutterSource
{
    /// <summary>A test record or tape: the generator stays off and the tone arrives on the input.</summary>
    Record = 0,

    /// <summary>The analyzer plays the tone, for a deck that records and plays back at once (three heads), or for checking the meter in loopback.</summary>
    PlayTone = 1,

    /// <summary>
    /// The analyzer plays a .wav on a loop -- the Arbitrary stimulus -- so a file whose deviation is
    /// known (a calibration tone frequency-modulated at 4 Hz) can be read back in loopback, or a
    /// test-tape transfer played into a deck. The carrier is the typed one: a file is not snapped.
    /// </summary>
    PlayFile = 2,
}

/// <summary>
/// A wow and flutter run: the nominal test-tone frequency, where the tone comes from, which inputs
/// to read, and for how long. See <see cref="WowFlutterRunner"/>.
/// </summary>
public sealed record WowFlutterRequest(
    double CarrierHz,
    WowFlutterSource Source,
    double LevelValue,
    ThdSweepLevelUnit LevelUnit,
    bool ReadLeft,
    bool ReadRight,
    double DurationS,
    double SampleRateHz)
{
    /// <summary>IEC 60386 / DIN 45507 / CCIR 409's tone. NAB and JIS use 3000 Hz.</summary>
    public const double DefaultCarrierHz = 3150.0;

    /// <summary>The level the tone is played at when the analyzer plays it.</summary>
    public const double DefaultLevelDbv = -10.0;

    /// <summary>Thirty seconds: six times the standards' minimum, and long enough for a 33⅓ rpm platter's wow to show as a line.</summary>
    public const double DefaultDurationS = 30.0;

    public const double DefaultSampleRateHz = 48_000.0;

    /// <summary>The standards ask for at least five seconds; the settle comes off the front of it.</summary>
    public const double MinDurationS = 5.0;

    /// <summary>Ten minutes, and the bound on an open-ended run: 900 000 deviation samples an input.</summary>
    public const double MaxDurationS = 600.0;

    public const double MinCarrierHz = 1000.0;

    public const double MaxCarrierHz = 10_000.0;

    public const double MinLevelDbv = -60.0;

    /// <summary>The record length the range probe and the pipeline's options use; nothing is read off an FFT record.</summary>
    public const int ProbeFftSize = 16384;

    /// <summary>The rates this run may choose among, stamped by the runner.</summary>
    public IReadOnlyList<double>? AvailableSampleRatesHz { get; init; }

    /// <summary>The bench's generator ceiling in dBV, stamped by the runner — see <see cref="GeneratorCeiling"/>.</summary>
    public double? MaxGeneratorDbv { get; init; }

    public double LevelDbv => LevelUnit.ToDbv(LevelValue, 8.0);

    public bool PlaysTone => Source == WowFlutterSource.PlayTone;

    /// <summary>The .wav the analyzer plays under <see cref="WowFlutterSource.PlayFile"/>; read when the run starts, like the FFT screen's Arbitrary stimulus.</summary>
    public string? FilePath { get; init; }

    public bool PlaysFile => Source == WowFlutterSource.PlayFile;

    /// <summary>Whether the analyzer drives its output during the run: a tone or a file.</summary>
    public bool Generates => PlaysTone || PlaysFile;

    /// <summary>How long the run keeps capturing: its duration, or the cap when it runs until stopped.</summary>
    public double CaptureSeconds => DurationS > 0.0 ? DurationS : MaxDurationS;

    /// <exception cref="ArgumentOutOfRangeException">Something about the request cannot be measured.</exception>
    public void Validate()
    {
        if (!double.IsFinite(SampleRateHz) || SampleRateHz < 8000.0)
            throw new ArgumentOutOfRangeException(nameof(SampleRateHz), SampleRateHz, "The sample rate must be at least 8 kHz.");

        if (!double.IsFinite(CarrierHz) || CarrierHz < MinCarrierHz || CarrierHz > MaxCarrierHz)
            throw new ArgumentOutOfRangeException(nameof(CarrierHz), CarrierHz, $"The test tone must be between {MinCarrierHz / 1000.0:0} and {MaxCarrierHz / 1000.0:0} kHz.");

        // The demodulator keeps ±600 Hz around the carrier and needs room above it for that band.
        if (CarrierHz * 1.2 >= SampleRateHz / 2.0)
            throw new ArgumentOutOfRangeException(nameof(CarrierHz), CarrierHz, $"A {CarrierHz:0} Hz tone is too close to the Nyquist frequency of {SampleRateHz / 2.0:0} Hz.");

        if (!ReadLeft && !ReadRight)
            throw new ArgumentOutOfRangeException(nameof(ReadLeft), ReadLeft, "Read at least one input.");

        if (!double.IsFinite(DurationS) || DurationS < 0.0 || DurationS > MaxDurationS)
            throw new ArgumentOutOfRangeException(nameof(DurationS), DurationS, $"The duration must be between {MinDurationS:0} s and {MaxDurationS / 60.0:0} minutes, or 0 to run until stopped.");

        if (DurationS > 0.0 && DurationS < MinDurationS)
            throw new ArgumentOutOfRangeException(nameof(DurationS), DurationS, $"The standards ask for at least {MinDurationS:0} s.");

        if (!Generates)
            return;

        if (PlaysFile && string.IsNullOrWhiteSpace(FilePath))
            throw new ArgumentOutOfRangeException(nameof(FilePath), FilePath, "Choose a .wav file to play.");

        if (LevelUnit.IsPower())
            throw new ArgumentOutOfRangeException(nameof(LevelUnit), LevelUnit, "The level is a generator voltage: dBV, V or mV.");

        if (!double.IsFinite(LevelDbv) || LevelDbv < MinLevelDbv)
            throw new ArgumentOutOfRangeException(nameof(LevelValue), LevelValue, $"The generator level must be at least {MinLevelDbv:0} dBV.");

        GeneratorCeiling.Require(LevelDbv, MaxGeneratorDbv, nameof(LevelValue), "The generator level");
    }
}

/// <summary>What <c>POST /api/wow-flutter/start</c> answers with.</summary>
public sealed record WowFlutterStarted(double SampleRateHz, double CarrierHz, double DurationS);

/// <summary>
/// One input's analysis, as the screen draws it: the readings, the carrier's level, the deviation
/// against time as min / max columns (unweighted and weighted, %, null where a column held no
/// reading), and the flutter spectrum with its largest lines. Absent is null, never NaN.
/// </summary>
public sealed record WowFlutterChannelResult(
    WowFlutterReadings Readings,
    double? CarrierLevelDbv,
    double[] TimeS,
    double?[] UnweightedMin,
    double?[] UnweightedMax,
    double?[] WeightedMin,
    double?[] WeightedMax,
    double[] SpectrumHz,
    double[] SpectrumPercent,
    IReadOnlyList<WowFlutterLine> Peaks,
    double SpectrumResolutionHz)
{
    /// <summary>How many columns the deviation against time is reduced to.</summary>
    public const int TimeColumns = 1200;

    /// <summary>The screen's view of an analysis: the series reduced to <see cref="TimeColumns"/>.</summary>
    public static WowFlutterChannelResult From(WowFlutterAnalysis analysis, double rateHz, double? carrierPeakV)
    {
        int n = analysis.Unweighted.Length;
        int columns = Math.Min(TimeColumns, Math.Max(n, 0));
        var time = new double[columns];
        var uMin = new double?[columns];
        var uMax = new double?[columns];
        var wMin = new double?[columns];
        var wMax = new double?[columns];
        for (int c = 0; c < columns; c++)
        {
            int a = (int)((long)c * n / columns), b = (int)((long)(c + 1) * n / columns);
            time[c] = (a + b) / 2.0 / rateHz;
            (uMin[c], uMax[c]) = Range(analysis.Unweighted, a, b);
            (wMin[c], wMax[c]) = Range(analysis.Weighted, a, b);
        }

        double? levelDbv = carrierPeakV is > 0.0 and var peak ? 20.0 * Math.Log10(peak / Math.Sqrt(2.0)) : null;
        return new WowFlutterChannelResult(
            analysis.Readings, levelDbv, time, uMin, uMax, wMin, wMax,
            analysis.SpectrumHz, analysis.SpectrumPercent, analysis.Peaks, analysis.SpectrumResolutionHz);
    }

    private static (double?, double?) Range(double[] x, int a, int b)
    {
        double lo = double.PositiveInfinity, hi = double.NegativeInfinity;
        for (int i = a; i < b; i++)
        {
            if (double.IsNaN(x[i]))
                continue;
            lo = Math.Min(lo, x[i]);
            hi = Math.Max(hi, x[i]);
        }

        return double.IsInfinity(lo) ? (null, null) : (lo, hi);
    }
}

/// <summary>The wow and flutter runner's state. Absent is null, never NaN.</summary>
public sealed record WowFlutterStatus(
    bool Running,
    FrequencyResponsePhase Phase,
    string? Error,
    string? Warning,
    WowFlutterSource Source,
    double CarrierHz,
    double SampleRateHz,
    double DurationS,
    double ElapsedS,
    double? InputRangeDbv,
    double GeneratorAmpDbv,
    /// <summary>Changes whenever the run's analysis is replaced rather than extended -- a new run, a clear, another measurement's run handed back.</summary>
    long Generation,
    WowFlutterChannelResult? Left,
    WowFlutterChannelResult? Right);

/// <summary>What <c>GET /api/wow-flutter/poll</c> answers with.</summary>
public sealed record WowFlutterPollResponse(long Stamp, WowFlutterStatus Status);

/// <summary>A stored wow and flutter result, re-analysed from its stored deviation signal.</summary>
public sealed record WowFlutterStoredResult(
    double CarrierHz,
    WowFlutterSource Source,
    double DurationS,
    WowFlutterChannelResult? Left,
    WowFlutterChannelResult? Right,
    string? Warning);
