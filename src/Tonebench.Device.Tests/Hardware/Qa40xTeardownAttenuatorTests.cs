using Tonebench.Device.Hardware;

namespace Tonebench.Device.Tests.Hardware;

/// <summary>
/// The QA40x is left with its input attenuator <b>engaged</b> when this app lets go of it, the way
/// QuantAsylum's own software leaves it. The input range is device state that outlives the process,
/// so a session that ended on 0 dBV left the front end at full gain with nothing running — and the
/// front panel's attenuator light is what a user checks before patching in an amplifier output
/// (reported 2026-12-14).
///
/// <para>Read as <b>text</b>, like <see cref="Qa40xRxHandOffTests"/>: <c>Dispose</c> talks to a
/// libusb transport this suite has no fake for, and the properties that matter are an order — after
/// the StreamingStop, so nothing is in flight on EP2; before the handle is released — and a guard,
/// none of which a compiler checks. The relay itself is verified on the bench.</para>
/// </summary>
public class Qa40xTeardownAttenuatorTests
{
    private static string DisposeBody()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "Tonebench.Device")))
            dir = dir.Parent;
        Assert.NotNull(dir);
        string source = File.ReadAllText(
            Path.Combine(dir!.FullName, "src", "Tonebench.Device", "Hardware", "Qa40xUsbDevice.cs"));

        const string signature = "public void Dispose()";
        int start = source.IndexOf(signature, StringComparison.Ordinal);
        Assert.True(start >= 0, "Qa40xUsbDevice.Dispose was not found; this audit needs rewriting.");
        int open = source.IndexOf('{', start);
        int depth = 0;
        for (int i = open; i < source.Length; i++)
        {
            if (source[i] == '{') depth++;
            else if (source[i] == '}' && --depth == 0)
                return source[open..(i + 1)];
        }
        throw new InvalidOperationException("Unbalanced braces in Dispose.");
    }

    [Fact]
    public void Dispose_ParksTheInputOnTheWidestRange_AfterTheStreamStopsAndBeforeTheHandleGoes()
    {
        string body = DisposeBody();

        int streamingStop = body.IndexOf("Qa40xRegisters.StreamingStop", StringComparison.Ordinal);
        int inputRange = body.IndexOf("Qa40xRegisters.InputRange,", StringComparison.Ordinal);
        int release = body.IndexOf("transport.Dispose()", StringComparison.Ordinal);

        Assert.True(streamingStop >= 0, "Dispose no longer writes StreamingStop.");
        Assert.True(inputRange >= 0, "Dispose no longer engages the input attenuator on the way out.");
        Assert.True(release >= 0, "Dispose no longer releases the transport.");
        Assert.True(streamingStop < inputRange, "The range write must follow StreamingStop: a register write with EP2 transfers in flight wedges the device.");
        Assert.True(inputRange < release, "The range write must come before the handle is released.");

        Assert.Contains("InputRangesDbv[^1]", body);
        Assert.Contains("if (stopped)", body);
    }

    [Fact]
    public void TheWidestInputRange_IsOneTheAttenuatorIsEngagedOn()
    {
        Assert.True(Qa40xRegisters.InputRangesDbv[^1] >= Qa40xAutoRanger.AttenuatedRangeFloorDbv);
        Assert.Equal(7, Qa40xRegisters.InputRangeDbvToRegister(Qa40xRegisters.InputRangesDbv[^1]));
    }
}
