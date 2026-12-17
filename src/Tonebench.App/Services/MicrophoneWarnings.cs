namespace Tonebench.App.Services;

/// <summary>
/// What the three measurements that compare the two inputs say when a microphone correction does
/// not cancel between them.
///
/// <para>A microphone's correction is per input (phase 3). Where a measurement is a <b>ratio or a
/// difference of the two inputs at the same moment</b>, a correction on one input and not the other
/// -- or two different microphones -- goes straight into the answer: impedance divides one input by
/// the other, crosstalk subtracts them, and pot tracking without a reference is left minus right.
/// Nothing on screen would contradict it, every curve still being smooth and plausible. It is not
/// refused, because the case the feature exists for -- a microphone on the left, an electrical
/// reference on the right -- is the same shape on the response screens, where it is right. It is
/// named on the run's own warning line instead, which reaches the screen, the CSV and the report.</para>
///
/// <para>Not on output impedance or CMRR: both are a ratio of two <i>passes</i> on the same input,
/// so a fixed per-input correction cancels. Not on clock drift or wow &amp; flutter, which read a
/// frequency. And the same microphone on both inputs cancels too, which is why the test is whether
/// the two inputs carry the <b>same</b> microphone rather than whether either carries one.</para>
/// </summary>
public static class MicrophoneWarnings
{
    /// <summary>
    /// The warning for a measurement that compares the two inputs, or null when the corrections
    /// cancel: correction off, or the same microphone on both inputs. <paramref name="what"/> is the
    /// figure that suffers, e.g. "the impedance", and <paramref name="how"/> how it is formed.
    /// </summary>
    public static string? Mismatched(MicrophoneSetting? microphones, string what, string how)
    {
        if (microphones is null)
            return null;
        string? left = microphones.ActiveEntryFor(0)?.Name;
        string? right = microphones.ActiveEntryFor(1)?.Name;
        if (left is null && right is null)
            return null;
        if (left is not null && right is not null && string.Equals(left, right, StringComparison.OrdinalIgnoreCase))
            return null;

        return $"Microphone correction is on with {Describe(left)} on the left input and {Describe(right)} on the right: "
            + $"{what} is {how}, so it includes the difference between the two corrections. "
            + "Switch microphone correction off for this measurement, or put the same microphone on both inputs.";
    }

    /// <summary>
    /// The warning for an impedance calibration standard captured while a microphone is in force on
    /// either input: a fixture has no microphone in it, and the standard is stored corrected, so
    /// every impedance measured against it afterwards carries the correction. Said at capture time,
    /// which is the last moment it can be undone by capturing again.
    /// </summary>
    public static string? FixtureStandard(MicrophoneSetting? microphones)
    {
        if (microphones is null)
            return null;
        string? left = microphones.ActiveEntryFor(0)?.Name;
        string? right = microphones.ActiveEntryFor(1)?.Name;
        if (left is null && right is null)
            return null;

        return $"This calibration standard was captured with microphone correction on ({Describe(left)} on the left input, "
            + $"{Describe(right)} on the right). A fixture has no microphone in it, and every impedance corrected with this "
            + "standard will carry that correction. Switch microphone correction off and capture the standard again.";
    }

    private static string Describe(string? name) => name is null ? "no microphone" : $"“{name}”";
}
