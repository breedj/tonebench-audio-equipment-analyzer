using System.Globalization;

namespace Tonebench.Data;

/// <summary>
/// Reads the step labels of a <c>.step</c>ped run out of the simulator's log file, which is the only
/// place they exist.
///
/// <para><b>They are not in the <c>.raw</c>.</b> Measured 2026-10-11 on four generated stepped runs:
/// the header says <c>stepped</c> and nothing more, so a file alone can say how many sweeps it holds
/// and never what distinguishes them. LTspice writes one line per step into the sibling
/// <c>.log</c> — <c>.step freq=1000</c>, <c>.step freq=2000</c>, in order — and that is what this
/// reads. QSpice prints the same thing to the console and writes no log file at all, so a QSpice
/// run yields nothing here and its sweeps are numbered instead.</para>
///
/// <para>Purely a label: nothing numeric is taken from it, and a missing, truncated or unreadable
/// log costs the user a name and not an import. Hence no exceptions out of here at all — a log that
/// cannot be read is the same as a log that is not there.</para>
/// </summary>
public static class SpiceStepLog
{
    /// <summary>The <c>.log</c> beside a <c>.raw</c>/<c>.qraw</c>, whether or not it exists.</summary>
    public static string LogPathFor(string rawPath) =>
        Path.ChangeExtension(rawPath, ".log");

    /// <summary>
    /// Each step's label, in the order the simulator ran them, or an empty list when there is no log
    /// to read. A label is the text after <c>.step </c>, e.g. <c>freq=1000</c>.
    /// </summary>
    public static IReadOnlyList<string> ReadLabels(string rawPath)
    {
        try
        {
            string logPath = LogPathFor(rawPath);
            if (!File.Exists(logPath))
                return [];

            var labels = new List<string>();
            foreach (string line in File.ReadLines(logPath))
            {
                string trimmed = line.Trim();
                if (!trimmed.StartsWith(".step ", StringComparison.OrdinalIgnoreCase))
                    continue;

                string label = trimmed[".step ".Length..].Trim();

                // The directive itself, not a result line: `.step param freq 1k 3k 1k` is what the
                // schematic asked for, where `.step freq=1000` is one run of it. LTspice's log holds
                // only the latter, but a netlist echoed into a log would hold the former, and
                // labelling three sweeps "param freq 1k 3k 1k" is worse than numbering them.
                if (label.Length > 0 && label.Contains('=', StringComparison.Ordinal))
                    labels.Add(label);
            }

            return Tidy(labels);
        }
        catch (IOException)
        {
            return [];
        }
        catch (UnauthorizedAccessException)
        {
            return [];
        }
    }

    /// <summary>The significant figures a step value is written to in a label.</summary>
    public const int LabelSignificantDigits = 6;

    /// <summary>
    /// Each label with its numbers written to <see cref="LabelSignificantDigits"/> significant
    /// figures — unless that makes two labels the same, when the list comes back as the log wrote it.
    ///
    /// <para>LTspice writes a step value at full double precision, so a <c>.step oct param freq</c>
    /// run logs <c>freq=11.4869835499704</c> and, a few steps later, <c>freq=640.000000000002</c>,
    /// which then names a result in History. Six figures is <c>freq=11.487</c> and <c>freq=640</c>,
    /// and still tells apart steps 0.01 % apart. The fallback is for the case where it does not: two
    /// results with one name is worse than two long ones.</para>
    /// </summary>
    internal static IReadOnlyList<string> Tidy(IReadOnlyList<string> labels)
    {
        var tidy = labels.Select(TidyLabel).ToList();
        return tidy.Distinct(StringComparer.Ordinal).Count() == labels.Distinct(StringComparer.Ordinal).Count()
            ? tidy
            : labels;
    }

    /// <summary>One label, each <c>name=number</c> in it rounded; anything else left alone.</summary>
    internal static string TidyLabel(string label) =>
        string.Join(' ', label.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(TidyAssignment));

    private static string TidyAssignment(string token)
    {
        int eq = token.IndexOf('=', StringComparison.Ordinal);
        if (eq <= 0 || eq == token.Length - 1)
            return token;

        string text = token[(eq + 1)..];
        if (!double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out double value)
            || !double.IsFinite(value))
            return token;

        string rounded = value.ToString("G" + LabelSignificantDigits, CultureInfo.InvariantCulture)
            .Replace("E", "e", StringComparison.Ordinal);
        return token[..(eq + 1)] + rounded;
    }
}
