using System.Globalization;
using System.Numerics;
using System.Text.RegularExpressions;

namespace Tonebench.Dsp;

/// <summary>
/// One row of a microphone calibration file: the microphone's <b>own</b> response at
/// <paramref name="FreqHz"/>, in REW's convention — <paramref name="GainDb"/> is what the microphone
/// adds, so a microphone 3 dB hot at 5 kHz says <c>5000 3.0</c>, and the correction is its negation.
/// <paramref name="PhaseDeg"/> is the optional third column, the microphone's own phase in degrees.
/// </summary>
public readonly record struct MicCalPoint(double FreqHz, double GainDb, double? PhaseDeg = null);

/// <summary>
/// A parsed calibration file. <see cref="Points"/> are the data rows, strictly ascending in
/// frequency. The three sensitivity figures are <b>hints read off the file's text lines</b>, never
/// applied by the parser: <see cref="SensitivityDbfs"/> is REW's analog-microphone line
/// (<c>Sensitivity -12.34 dBFS</c>, the reading at 94 dB SPL on whatever interface and gain it was
/// taken with, so it means nothing on another bench); <see cref="SensFactorDb"/> is a USB
/// microphone's <c>Sens Factor =1.2345dB</c>, meaningful only to software that knows that
/// microphone's own input-volume law; <see cref="SensitivityMvPerPa"/> is a figure written in mV/Pa,
/// the one a bench with a volt-calibrated input can use directly. <see cref="TextLines"/> are the
/// lines that were not data, so a dialog can show what the file says about itself.
/// </summary>
public sealed record MicCalFile(
    IReadOnlyList<MicCalPoint> Points,
    bool HasPhase,
    double? SensitivityDbfs,
    double? SensFactorDb,
    double? SensitivityMvPerPa,
    string? Serial,
    IReadOnlyList<string> TextLines);

/// <summary>
/// Reads a microphone calibration file to REW's published rules (roomeqwizard.com, "Cal files"):
/// one <c>frequency gain [phase]</c> row per line, Hz, dB and degrees, separated by spaces, tabs or
/// commas; <b>only lines that begin with a number are loaded, every other line is ignored</b>; rows
/// strictly ascending in frequency; at least two of them.
///
/// <para>That skip rule is the opposite of <see cref="WeightingTableParser"/>'s, deliberately. A
/// vendor's file carries a header, a serial number and a sensitivity line, and REW skips all of
/// them wherever they sit, so a parser that refused text would refuse the files microphones ship
/// with. The weighting parser's strictness is left alone: it reads a different format, and its own
/// remark — a table with a silently dropped row is a different curve — still holds here, which is
/// why a line that <i>starts</i> like data and is not is refused rather than skipped (below).</para>
///
/// <para>Four refusals, each naming the line, each a file that would otherwise be read as a
/// plausible wrong curve. (1) <b>A decimal comma.</b> REW requires a space after a comma that
/// separates values, so a comma inside a token is a decimal comma — <c>20 -1,2</c> split at that
/// comma would read a gain of −1 and a phase of 2°, silently. (2) <b>A row that begins with a number
/// and is not a row</b>, once data has started; before the first row such a line is a header
/// (<c>94 dB SPL calibration</c>) and is skipped. (3) <b>Phase on some rows and not on others</b>,
/// which has no single meaning. (4) <b>Frequencies that are not strictly ascending</b>, which REW
/// also requires and which a log-frequency interpolation cannot read.</para>
/// </summary>
public static partial class MicCalFileParser
{
    /// <summary>How many text lines <see cref="MicCalFile.TextLines"/> keeps.</summary>
    public const int MaxTextLines = 20;

    // Commas are not here: a comma that separates is followed by whitespace and is turned into a
    // space first (CommaSeparator), so a comma left in a token is a decimal comma and is refused.
    private static readonly char[] FieldSeparators = [' ', '\t', ';'];

    public static MicCalFile Parse(string text)
    {
        ArgumentNullException.ThrowIfNull(text);

        var points = new List<MicCalPoint>();
        var textLines = new List<string>();
        double? sensitivityDbfs = null, sensFactorDb = null, sensitivityMvPerPa = null;
        string? serial = null;
        bool? hasPhase = null;
        // The first line that began like a row and was read as a header instead: if no row is ever
        // read, it is far likelier to be what is wrong with the file than a header, so it is named.
        string? firstRejectedRow = null;

        var lines = text.Split('\n');
        for (int i = 0; i < lines.Length; i++)
        {
            int lineNumber = i + 1;
            string line = lines[i].Trim().TrimStart('\uFEFF');
            if (line.Length == 0)
                continue;

            if (!BeginsWithNumber(line, out var fields))
            {
                if (textLines.Count < MaxTextLines)
                    textLines.Add(line.Trim('"'));
                ReadHints(line, ref sensitivityDbfs, ref sensFactorDb, ref sensitivityMvPerPa, ref serial);
                continue;
            }

            if (!TryReadRow(fields, out var point, out string? problem))
            {
                // A line that begins with a number before any data is a header ("94 dB SPL ...").
                if (points.Count == 0 && problem is not DecimalCommaProblem)
                {
                    firstRejectedRow ??= $"Line {lineNumber} begins like a calibration row but is not one: \"{line}\". {problem}";
                    if (textLines.Count < MaxTextLines)
                        textLines.Add(line.Trim('"'));
                    ReadHints(line, ref sensitivityDbfs, ref sensFactorDb, ref sensitivityMvPerPa, ref serial);
                    continue;
                }
                throw new FormatException($"Line {lineNumber} begins like a calibration row but is not one: \"{line}\". {problem}");
            }

            bool rowHasPhase = point.PhaseDeg is not null;
            if (hasPhase is null)
                hasPhase = rowHasPhase;
            else if (hasPhase != rowHasPhase)
                throw new FormatException(
                    $"Line {lineNumber} {(rowHasPhase ? "has" : "has no")} phase column where the rows before it "
                    + $"{(rowHasPhase ? "do not" : "do")}. A calibration file gives phase on every row or on none.");

            if (!(point.FreqHz > 0.0))
                throw new FormatException($"Line {lineNumber}: the frequency must be above 0 Hz, got {Format(point.FreqHz)}.");
            if (points.Count > 0 && !(point.FreqHz > points[^1].FreqHz))
                throw new FormatException(
                    $"Line {lineNumber}: {Format(point.FreqHz)} Hz does not follow {Format(points[^1].FreqHz)} Hz. "
                    + "The rows must be in strictly ascending frequency.");

            points.Add(point);
        }

        if (points.Count == 0 && firstRejectedRow is not null)
            throw new FormatException(firstRejectedRow);
        if (points.Count < 2)
            throw new FormatException(
                points.Count == 0
                    ? "There are no calibration rows in this file: no line begins with a frequency and a gain."
                    : "A calibration file needs at least two frequency and gain rows; this one has one.");

        return new MicCalFile(points, hasPhase == true, sensitivityDbfs, sensFactorDb, sensitivityMvPerPa, serial, textLines);
    }

    private const string DecimalCommaProblem =
        "A comma inside a number is a decimal comma, which is not read: separate values with spaces, "
        + "tabs, or a comma followed by a space, and write decimals with a point.";

    private static bool BeginsWithNumber(string line, out string[] fields)
    {
        // A comma followed by whitespace separates values; anything else keeps its comma, so a
        // decimal comma survives into its token and is caught in TryReadRow.
        string normalised = CommaSeparator().Replace(line, " ");
        fields = normalised.Split(FieldSeparators, StringSplitOptions.RemoveEmptyEntries);
        if (fields.Length == 0)
            return false;
        string first = fields[0].Trim('"');
        // "20,5" begins with a number too: REW's rule is about the start of the line.
        int comma = first.IndexOf(',');
        string head = comma >= 0 ? first[..comma] : first;
        return TryNumber(head, out _);
    }

    private static bool TryReadRow(string[] fields, out MicCalPoint point, out string? problem)
    {
        point = default;
        if (fields.Any(f => f.Contains(',')))
        {
            problem = DecimalCommaProblem;
            return false;
        }
        if (fields.Length < 2)
        {
            problem = "A row needs a frequency and a gain.";
            return false;
        }
        if (fields.Length > 3)
        {
            problem = "A row has at most three values: frequency, gain and phase.";
            return false;
        }
        if (!TryNumber(fields[0], out double freqHz) || !TryNumber(fields[1], out double gainDb))
        {
            problem = "The frequency and the gain must both be numbers.";
            return false;
        }
        double? phaseDeg = null;
        if (fields.Length == 3)
        {
            if (!TryNumber(fields[2], out double phase))
            {
                problem = "The third value, the phase, must be a number in degrees.";
                return false;
            }
            phaseDeg = phase;
        }
        if (!double.IsFinite(freqHz) || !double.IsFinite(gainDb) || (phaseDeg is { } p && !double.IsFinite(p)))
        {
            problem = "Every value must be a finite number.";
            return false;
        }
        point = new MicCalPoint(freqHz, gainDb, phaseDeg);
        problem = null;
        return true;
    }

    private static bool TryNumber(string token, out double value) =>
        double.TryParse(token.Trim('"'), NumberStyles.Float, CultureInfo.InvariantCulture, out value);

    private static void ReadHints(
        string line, ref double? sensitivityDbfs, ref double? sensFactorDb, ref double? sensitivityMvPerPa, ref string? serial)
    {
        if (sensitivityDbfs is null && SensitivityDbfsLine().Match(line) is { Success: true } s && TryNumber(s.Groups[1].Value, out double dbfs))
            sensitivityDbfs = dbfs;
        if (sensFactorDb is null && SensFactorLine().Match(line) is { Success: true } f && TryNumber(f.Groups[1].Value, out double factor))
            sensFactorDb = factor;
        if (sensitivityMvPerPa is null && MvPerPa().Match(line) is { Success: true } m && TryNumber(m.Groups[1].Value, out double mv) && mv > 0.0)
            sensitivityMvPerPa = mv;
        if (serial is null && SerialNumber().Match(line) is { Success: true } n)
            serial = n.Groups[1].Value.Trim('"', ',', ';');
    }

    private static string Format(double value) => value.ToString("0.###", CultureInfo.InvariantCulture);

    [GeneratedRegex(@",(?=\s|$)")]
    private static partial Regex CommaSeparator();

    [GeneratedRegex(@"Sensitivity\s*[:=]?\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*dBFS", RegexOptions.IgnoreCase)]
    private static partial Regex SensitivityDbfsLine();

    [GeneratedRegex(@"Sens\s*Factor\s*[:=]?\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*dB", RegexOptions.IgnoreCase)]
    private static partial Regex SensFactorLine();

    [GeneratedRegex(@"([+-]?(?:\d+\.?\d*|\.\d+))\s*mV\s*/\s*Pa", RegexOptions.IgnoreCase)]
    private static partial Regex MvPerPa();

    [GeneratedRegex(@"(?:SERNO|S/N|Serial(?:\s*(?:No\.?|Number))?)\s*[:=#]?\s*((?=[A-Za-z0-9_\-]*\d)[A-Za-z0-9][A-Za-z0-9_\-]*)", RegexOptions.IgnoreCase)]
    private static partial Regex SerialNumber();
}

/// <summary>
/// The correction a calibration file asks for: the negation of the microphone's own response,
/// as a per-bin complex multiplier <c>10^(−G(f)/20) · e^(−jφ(f))</c> on a one-sided DFT.
///
/// <para><b>Magnitude</b> is interpolated exactly as a user weighting table is — linearly in dB over
/// log frequency, held at the end values outside the file's range — by handing the rows to
/// <see cref="TabulatedWeighting"/> with the file's gain as its <c>AttenuationDb</c>. That works
/// because the two conventions negate the same way: a weighting file's value is an attenuation, so
/// the curve's gain is its negation, and a calibration file's value is the microphone's own gain, so
/// the correction is its negation too. Two different meanings reaching the same arithmetic is a
/// coincidence, which is why <c>MicrophoneCalibrationTests</c> pins the sign rather than trusting it.</para>
///
/// <para><b>Phase</b>, where the file has it, is unwrapped first and then interpolated the same way,
/// so a file whose phase is written wrapped into ±180° does not sweep a whole turn between two rows
/// that straddle the wrap. It is held at the end values like the magnitude. A file with no phase
/// column has a real correction.</para>
///
/// <para><b>DC and Nyquist stay real</b> in <see cref="FillCorrection"/>: a real signal's DFT is real
/// at both, and the inverse transform the impulse response is built with assumes it.</para>
/// </summary>
public sealed class MicrophoneCorrection
{
    private readonly TabulatedWeighting _magnitude;
    private readonly double[]? _logFreq;
    private readonly double[]? _phaseDeg;

    public MicrophoneCorrection(IReadOnlyList<MicCalPoint> points)
    {
        ArgumentNullException.ThrowIfNull(points);
        if (points.Count < 2)
            throw new ArgumentException("A microphone calibration needs at least two points.", nameof(points));

        int withPhase = points.Count(p => p.PhaseDeg is not null);
        if (withPhase != 0 && withPhase != points.Count)
            throw new ArgumentException("A microphone calibration gives phase on every point or on none.", nameof(points));

        // The file's gain is the microphone's own; TabulatedWeighting negates its AttenuationDb, which
        // is exactly the correction. See the class remarks.
        _magnitude = new TabulatedWeighting(points.Select(p => new WeightingPoint(p.FreqHz, p.GainDb)).ToArray());

        if (withPhase == 0)
            return;

        var sorted = points.OrderBy(p => p.FreqHz).ToArray();
        _logFreq = new double[sorted.Length];
        _phaseDeg = new double[sorted.Length];
        for (int i = 0; i < sorted.Length; i++)
        {
            double phase = sorted[i].PhaseDeg!.Value;
            if (!double.IsFinite(phase))
                throw new ArgumentException($"The phase at {sorted[i].FreqHz} Hz is not finite.", nameof(points));
            if (i > 0)
            {
                double previous = _phaseDeg[i - 1];
                phase = previous + Math.IEEERemainder(phase - previous, 360.0);
            }
            _logFreq[i] = Math.Log10(sorted[i].FreqHz);
            _phaseDeg[i] = phase;
        }
    }

    /// <summary>Whether the file gave phase, i.e. whether the correction is complex.</summary>
    public bool HasPhase => _phaseDeg is not null;

    /// <summary>The correction's magnitude at <paramref name="freqHz"/>: the negated microphone gain.</summary>
    public double CorrectionDb(double freqHz) => _magnitude.GainDb(freqHz);

    /// <summary>The correction's phase at <paramref name="freqHz"/>, degrees: the negated microphone phase, 0 without a phase column.</summary>
    public double CorrectionPhaseDeg(double freqHz)
    {
        if (_logFreq is null || _phaseDeg is null)
            return 0.0;
        if (!(freqHz > 0.0))
            return -_phaseDeg[0];
        double x = Math.Log10(freqHz);
        if (x <= _logFreq[0])
            return -_phaseDeg[0];
        int last = _logFreq.Length - 1;
        if (x >= _logFreq[last])
            return -_phaseDeg[last];

        int hi = Array.BinarySearch(_logFreq, x);
        if (hi >= 0)
            return -_phaseDeg[hi];
        hi = ~hi;
        int lo = hi - 1;
        double t = (x - _logFreq[lo]) / (_logFreq[hi] - _logFreq[lo]);
        return -(_phaseDeg[lo] + t * (_phaseDeg[hi] - _phaseDeg[lo]));
    }

    /// <summary>The complex multiplier that corrects a bin at <paramref name="freqHz"/>.</summary>
    public Complex CorrectionAt(double freqHz)
    {
        double magnitude = Math.Pow(10.0, CorrectionDb(freqHz) / 20.0);
        return HasPhase
            ? Complex.FromPolarCoordinates(magnitude, CorrectionPhaseDeg(freqHz) * Math.PI / 180.0)
            : new Complex(magnitude, 0.0);
    }

    /// <summary>
    /// Fills <paramref name="correction"/> with the multiplier for every bin of a one-sided spectrum:
    /// bin <c>k</c> is at <c>k · binSizeHz</c>, bin 0 is DC and the last bin is Nyquist, and both of
    /// those are kept real (see the class remarks).
    /// </summary>
    public void FillCorrection(double binSizeHz, Span<Complex> correction)
    {
        if (!(binSizeHz > 0.0) || !double.IsFinite(binSizeHz))
            throw new ArgumentOutOfRangeException(nameof(binSizeHz), binSizeHz, "The bin size must be a positive frequency.");
        int last = correction.Length - 1;
        for (int k = 0; k < correction.Length; k++)
        {
            double freqHz = k * binSizeHz;
            correction[k] = k == 0 || k == last
                ? new Complex(Math.Pow(10.0, CorrectionDb(freqHz) / 20.0), 0.0)
                : CorrectionAt(freqHz);
        }
    }
}
