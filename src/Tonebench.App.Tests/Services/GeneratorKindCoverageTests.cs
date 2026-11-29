using Tonebench.Device;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// Every <see cref="GeneratorKind"/> is named in each of the three switches where a missing arm is
/// not a default but a fault: the two synthesizers, and the output-range derivation.
///
/// <para><b>Why this is an audit rather than a compiler job.</b> All three have a <c>_ =&gt;</c> arm,
/// so a kind added to the enum compiles clean and is then silently handled as something else — in
/// the synthesizers as <b>silence</b>, and in the range selector as <b>a silent channel</b>, which
/// derives the <i>smallest</i> output range and therefore clips. This project has paid for that
/// class three times: <c>ChirpStartHz</c> left out of a mapping (a field stored and not projected is
/// a default, not an error), a stimulus kind missing from the client's
/// <c>GeneratorChannelPanel.currentConfig</c> (it played the record's own level), and
/// <see cref="FilterKind"/>'s shared <c>default:</c> arm, which would have realised a new kind as a
/// fourth-order low-pass.</para>
///
/// <para><b>Three switches and not more</b>, deliberately. The others that key on the kind —
/// <c>StimulusPeriod.Frames</c>, <c>PlaysAPeriodicStimulus</c>, the two stimulus descriptions —
/// have defaults that are <i>answers</i> rather than accidents: no repeat, assume periodic, name the
/// kind. A kind missing from one of those is worse reporting or a stricter refusal, not a wrong
/// signal. Widening this audit to cover them would mean listing exemptions for most of the enum in
/// each, which is a list nobody reads.</para>
///
/// <para>Read as <b>text</b>: the question is whether the source names the kind, and a reflection
/// test over behaviour would have to decide what each kind is supposed to do — which is the thing
/// being written rather than the thing being checked. The anchors are full declaration signatures,
/// so a renamed or re-signatured method fails this audit by name rather than silently matching a
/// call site. <c>generatorKinds.test.ts</c> is the client's half of the same rule.</para>
/// </summary>
public class GeneratorKindCoverageTests
{
    private static readonly (string Project, string RelativePath, string Signature, string Cost)[] Switches =
    [
        ("Tonebench.Device", "Hardware/Qa40xGeneratorWaveform.cs",
            "public double ComputeSample(ChannelGeneratorConfig channel, long frameIndex, int channelIndex = 0)",
            "the QA40x's and the sound card's DACs would play silence for it"),
        ("Tonebench.Device", "Simulation/SignalSynthesizer.cs",
            "public double ComputeChannelSample(SimulatedSignalProfile profile, long frameIndex, int channelIndex)",
            "the simulator would play silence for it"),
        ("Tonebench.Device", "OutputRangeSelector.cs",
            "public static double RequiredPeakVolts(",
            "the output range would be derived as if the channel were silent, i.e. the smallest "
                + "range, which clips"),
    ];

    [Fact]
    public void EveryGeneratorKind_IsNamedInEverySwitchThatWouldOtherwiseMishandleIt()
    {
        var missing = new List<string>();

        foreach (var (project, relativePath, signature, cost) in Switches)
        {
            string body = MemberSource(project, relativePath, signature);

            foreach (string kind in Enum.GetNames<GeneratorKind>())
            {
                if (!body.Contains($"GeneratorKind.{kind}", StringComparison.Ordinal))
                    missing.Add($"{relativePath} does not name {kind} — {cost}");
            }
        }

        Assert.True(
            missing.Count == 0,
            "A generator kind missing from one of these switches is handled as something else, "
                + "silently:\n  " + string.Join("\n  ", missing));
    }

    /// <summary>
    /// The exemption this audit does <b>not</b> grant: <c>Off</c> is named in all three too. It
    /// would be tempting to excuse it as "silence is the default anyway", and that is exactly the
    /// reasoning that lets the next kind through.
    /// </summary>
    [Fact]
    public void TheAuditCoversOffAsWell() =>
        Assert.Contains(nameof(GeneratorKind.Off), Enum.GetNames<GeneratorKind>());

    /// <summary>
    /// From the declaration to the end of the method, found by brace balance so a nested switch
    /// expression or a local function does not cut it short.
    /// </summary>
    private static string MemberSource(string project, string relativePath, string signature)
    {
        string path = Path.Combine(SourceRoot(), project, relativePath.Replace('/', Path.DirectorySeparatorChar));
        string source = File.ReadAllText(path);

        int start = source.IndexOf(signature, StringComparison.Ordinal);
        Assert.True(start > 0, $"'{signature}' was not found in {path}; this audit needs rewriting.");

        int open = source.IndexOf('{', start);
        Assert.True(open > start, $"its body was not found in {path}; this audit needs rewriting.");

        int depth = 0;
        for (int i = open; i < source.Length; i++)
        {
            if (source[i] == '{')
            {
                depth++;
            }
            else if (source[i] == '}')
            {
                depth--;
                if (depth == 0)
                    return source[open..(i + 1)];
            }
        }

        Assert.Fail($"the body in {path} is unbalanced; this audit needs rewriting.");
        return string.Empty;
    }

    private static string SourceRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "Tonebench.Device")))
            dir = dir.Parent;

        Assert.NotNull(dir);
        return Path.Combine(dir!.FullName, "src");
    }
}
