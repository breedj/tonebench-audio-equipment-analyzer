namespace Tonebench.Device.Tests.Hardware;

/// <summary>
/// The pump-to-assembler channel completes its waiting reader <b>inline, on the transfer pump's own
/// thread</b> (<c>AllowSynchronousContinuations</c>), so that the assembler is not woken through the
/// thread pool it was given a dedicated thread to be independent of.
///
/// <para>That is safe for exactly one kind of reader: one that <i>blocks</i> on the wait, whose
/// "continuation" is an event being set. An <c>await</c> on that reader would run the rest of the
/// awaiting method on the pump thread, between one transfer completing and the next being
/// submitted — the one place this project's own rule says nothing but transfer management may go —
/// and nothing would fail: the stream would simply have calibration and block assembly back inside
/// the transfer loop, which is the fault the assembler thread was created to end (75 dropped RX
/// chunks in a 100 s sweep).</para>
///
/// <para>Read as <b>text</b>, like this project's other audits of the same shape: the pump is a
/// private nested class with no transport to fake, and the property that matters is one the
/// compiler cannot see — which <i>kind</i> of wait is used on which channel. (The assembler can be
/// driven without a device, and <c>Qa40xBlockAssemblerTests</c> does; what it cannot show is
/// which thread it was woken on.)</para>
/// </summary>
public class Qa40xRxHandOffTests
{
    private static string Source()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "Tonebench.Device")))
            dir = dir.Parent;

        Assert.NotNull(dir);
        return File.ReadAllText(
            Path.Combine(dir!.FullName, "src", "Tonebench.Device", "Hardware", "Qa40xUsbDevice.cs"));
    }

    /// <summary>The text of one member, from its declaration to its matching closing brace.</summary>
    private static string Member(string source, string signature)
    {
        int start = source.IndexOf(signature, StringComparison.Ordinal);
        Assert.True(start >= 0, $"'{signature}' was not found; this audit needs rewriting.");

        int open = source.IndexOf('{', start);
        int depth = 0;
        for (int i = open; i < source.Length; i++)
        {
            if (source[i] == '{')
            {
                depth++;
            }
            else if (source[i] == '}' && --depth == 0)
            {
                return source[start..(i + 1)];
            }
        }

        Assert.Fail($"the body of '{signature}' is unbalanced; this audit needs rewriting.");
        return string.Empty;
    }

    [Fact]
    public void OnlyThePumpsOwnChannel_CompletesItsReaderInline()
    {
        string source = Source();

        string rxChannel = Member(source, "private static (Channel<RxChunk>, DropCounter) CreateRxChannel()");
        Assert.Contains("AllowSynchronousContinuations = true", rxChannel);

        // Exactly one assignment in the file. The other channel -- assembler to StreamAsync -- is
        // read by an `await foreach`, so setting it there would run the consumer's code on the
        // assembler thread.
        int assignments = source.Split("AllowSynchronousContinuations = true").Length - 1;
        Assert.Equal(1, assignments);
    }

    [Fact]
    public void TheAssembler_BlocksOnThatChannel_AndNeverAwaitsIt()
    {
        string run = Member(Source(), "private void Run()");

        // The wait as it is written today. If this line is reworded the audit should be reworded
        // with it, deliberately -- it is the line the safety of the option above rests on.
        Assert.Contains("_source.WaitToReadAsync(_stop.Token).AsTask().GetAwaiter().GetResult()", run);

        Assert.DoesNotContain("await", StripComments(run));
        Assert.DoesNotContain("ReadAllAsync", StripComments(run));
        Assert.DoesNotContain("_source.ReadAsync", StripComments(run));
    }

    [Fact]
    public void NothingElseReadsThePumpsChannelAsynchronously()
    {
        // The only asynchronous read in the file is StreamAsync's, and it is of the *assembler's*
        // output. A second one appearing is how the pump's channel would acquire the reader it must
        // never have.
        string code = StripComments(Source());

        Assert.Equal(1, code.Split("ReadAllAsync(").Length - 1);
        Assert.Contains("assembler.Reader.ReadAllAsync()", code);
        Assert.DoesNotContain("pump.Reader.ReadAllAsync", code);
        Assert.DoesNotContain("await pump.Reader", code);
    }

    /// <summary>Line comments out, so a sentence *about* awaiting does not read as an await.</summary>
    private static string StripComments(string text) =>
        string.Join('\n', text.Split('\n').Select(line =>
        {
            int comment = line.IndexOf("//", StringComparison.Ordinal);
            return comment < 0 ? line : line[..comment];
        }));
}
