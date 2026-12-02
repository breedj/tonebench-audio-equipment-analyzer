using Microsoft.Data.Sqlite;
using System.Text.Json;
using Microsoft.AspNetCore.Http.Json;
using Tonebench.App.Endpoints;
using Tonebench.App.Json;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Endpoints;

/// <summary>
/// The bench's library of named filter chains: its document, its upsert, and the one rule the whole
/// feature rests on.
///
/// <para><b>The library is a palette, never a reference.</b> A measurement stores the whole chain in
/// its own <c>params_json</c> and keeps the name only as provenance, so an entry somebody has since
/// renamed or deleted costs a stored measurement nothing. The alternative — storing an id the run
/// looks up — is what <c>ImpulseResponseParameters.ReferenceCalibrationId</c> has to be documented
/// around, and <c>NothingInTheMeasurementPath_ReadsTheLibrary</c> below is what keeps it from being
/// "optimised" back into one.</para>
/// </summary>
public sealed class FilterLibraryTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), $"tonebench-filterlib-{Guid.NewGuid():N}");
    private readonly string _configPath;

    public FilterLibraryTests()
    {
        Directory.CreateDirectory(_dir);
        _configPath = Path.Combine(_dir, "config.db");
        using var connection = SqliteConnectionFactory
            .OpenAtAsync(_configPath, create: true, CancellationToken.None).GetAwaiter().GetResult();
        new MigrationRunner(MigrationRunner.ConfigResourcePrefix)
            .RunAsync(connection, CancellationToken.None).GetAwaiter().GetResult();
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        Directory.Delete(_dir, recursive: true);
    }

    private ConfigRepository Repository() =>
        new(new ConfigConnectionFactory(new TonebenchConfigDatabaseOptions { Path = _configPath }));

    private static JsonSerializerOptions SerializerOptions
    {
        get
        {
            var options = new JsonOptions();
            options.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJsonContext.Default);
            return options.SerializerOptions;
        }
    }

    private static NamedFilterChain Entry(string name, double freqHz = 1000.0) => new(
        name,
        new FilterChainSpec(
            [new FilterBlockSpec(FilterKind.LowPass, freqHz, Q: 0.9, Order: 3)],
            Edges: [new FilterEdge(FilterChainSpec.Terminal, 0), new FilterEdge(0, FilterChainSpec.Terminal)],
            Name: name),
        DateTimeOffset.UnixEpoch);

    /// <summary>
    /// A patch survives the document whole — every field a block carries, through the app's own
    /// source-generated options rather than a plain serializer, since that resolver is the one with
    /// the unset-init-property trap <see cref="NamedFilterChain.IsValid"/> guards against.
    /// </summary>
    [Fact]
    public void RoundTrip()
    {
        var library = FilterLibraryConfig.Default.With(Entry("Hum notch", 50.0));

        string json = JsonSerializer.Serialize(library, SerializerOptions);
        var back = JsonSerializer.Deserialize<FilterLibraryConfig>(json, SerializerOptions);

        Assert.NotNull(back);
        Assert.True(back.IsValid);

        var entry = Assert.Single(back.Entries);
        Assert.Equal("Hum notch", entry.Name);
        Assert.Equal("Hum notch", entry.Chain.Name);

        var block = Assert.Single(entry.Chain.Blocks);
        Assert.Equal(FilterKind.LowPass, block.Kind);
        Assert.Equal(50.0, block.FrequencyHz);
        Assert.Equal(0.9, block.Q);
        Assert.Equal(3, block.Order);

        // The wiring too, and an empty edge list is not the same thing as none — the distinction
        // FilterChainSpec.IsGraph is the one place for.
        Assert.Equal(2, entry.Chain.Edges!.Count);
        Assert.True(entry.Chain.IsGraph);
    }

    [Fact]
    public async Task AnEmptyOrUnreadableDocument_ReadsAsAnEmptyLibrary()
    {
        var repo = Repository();

        Assert.Empty((await FiltersEndpoints.ReadLibraryAsync(repo, CancellationToken.None)).Entries);

        await repo.SetAsync(ConfigRepository.FilterLibraryKey, "{ not json", CancellationToken.None);
        Assert.Empty((await FiltersEndpoints.ReadLibraryAsync(repo, CancellationToken.None)).Entries);

        // And one that parses but says something unusable: a library nobody can open is a worse
        // answer than one that looks empty and can be written again.
        await repo.SetAsync(
            ConfigRepository.FilterLibraryKey,
            """{"entries":[{"name":"   ","chain":{"blocks":[]}}]}""",
            CancellationToken.None);
        Assert.Empty((await FiltersEndpoints.ReadLibraryAsync(repo, CancellationToken.None)).Entries);
    }

    /// <summary>
    /// One entry that will not read costs that entry its place in the list and nothing else.
    ///
    /// <para>Until 2026-12-02 the document was validated as a whole, so one bad entry — a hand edit,
    /// a block kind from a newer build — made the whole library read as empty, and the next save
    /// wrote that empty library plus one new entry over the document. Now the bad entry is kept
    /// verbatim, named, and written back by the save.</para>
    /// </summary>
    [Fact]
    public async Task OneEntryThatWillNotRead_IsKeptAndTheRestStillLoad()
    {
        var repo = Repository();
        string good = JsonSerializer.Serialize(Entry("Hum notch", 50.0), SerializerOptions);
        const string fromANewerBuild =
            """{"name":"Shelf","chain":{"blocks":[{"kind":"LowShelf","frequencyHz":100}]},"futureField":7}""";
        await repo.SetAsync(
            ConfigRepository.FilterLibraryKey, $$"""{"entries":[{{good}},{{fromANewerBuild}}]}""", CancellationToken.None);

        var document = await FiltersEndpoints.ReadDocumentAsync(repo, CancellationToken.None);
        Assert.False(document.Unparseable);
        Assert.Equal("Hum notch", Assert.Single(document.Library.Entries).Name);
        Assert.Equal(["Shelf"], document.UnreadableNames);

        // A save writes the new entry, keeps the good one -- and puts the unreadable one back exactly
        // as it was, its unknown field included.
        var updated = document with { Library = document.Library.With(Entry("Tweeter guard", 3000.0)) };
        await FiltersEndpoints.WriteDocumentAsync(repo, updated, CancellationToken.None);

        var reread = await FiltersEndpoints.ReadDocumentAsync(repo, CancellationToken.None);
        Assert.Equal(["Tweeter guard", "Hum notch"], reread.Library.Entries.Select(e => e.Name));
        Assert.Equal(["Shelf"], reread.UnreadableNames);

        string stored = (await repo.GetAsync(ConfigRepository.FilterLibraryKey, CancellationToken.None))!;
        Assert.Contains("\"futureField\":7", stored, StringComparison.Ordinal);
        Assert.Contains("LowShelf", stored, StringComparison.Ordinal);

        // And the cap counts it, since it still takes a place in the document.
        Assert.Equal(3, reread.Count);
    }

    [Fact]
    public async Task ADocumentThatWillNotParse_IsReportedRatherThanReadAsEmpty()
    {
        // Read as empty so the editor still opens, and flagged so every write refuses: with no way to
        // separate one entry from another, the only safe save is none.
        var repo = Repository();
        await repo.SetAsync(ConfigRepository.FilterLibraryKey, "{ not json", CancellationToken.None);

        var document = await FiltersEndpoints.ReadDocumentAsync(repo, CancellationToken.None);
        Assert.True(document.Unparseable);
        Assert.Empty(document.Library.Entries);
        Assert.True(document.ToResponse().DocumentUnreadable);

        // An empty document is not that: nothing has been saved yet, and saving is what it is for.
        await repo.SetAsync(ConfigRepository.FilterLibraryKey, "", CancellationToken.None);
        Assert.False((await FiltersEndpoints.ReadDocumentAsync(repo, CancellationToken.None)).Unparseable);
    }

    [Fact]
    public void AnEntryWhosePatchHasALoop_IsNotAUsableEntry()
    {
        // TryMapFilter refuses a loop on the way in; the floor did not, so a hand edit could hold a
        // patch no endpoint would ever have accepted.
        var looped = new NamedFilterChain(
            "Loop",
            new FilterChainSpec(
                [new FilterBlockSpec(FilterKind.LowPass, 1000.0), new FilterBlockSpec(FilterKind.HighPass, 100.0)],
                Edges: [new FilterEdge(0, 1), new FilterEdge(1, 0), new FilterEdge(1, FilterChainSpec.Terminal)]));
        Assert.False(looped.IsValid);
    }

    /// <summary>
    /// A stored block that omits a field takes its <b>constructor</b> default, so one with no
    /// <c>q</c> reads back as 0.707 as written.
    ///
    /// <para><b>This is the opposite of what it was first written to assert</b>, and the correction
    /// is the point of keeping it. The <c>ResolveDutyPercent</c> trap — the source-generated
    /// resolver leaving an unset member at the type's <c>default</c> rather than at its initialiser
    /// — applies to an <c>init</c> <b>property</b>, not to a positional record's parameters, and
    /// <see cref="FilterBlockSpec"/> is wholly positional. Measured here before it was believed: Q
    /// came back 0.707, not 0.</para>
    ///
    /// <para>So this pins the shape rather than the hazard. A field added to that record as an
    /// <c>init</c> property instead of a parameter would fail this, which is when
    /// <c>NamedFilterChain</c>'s buildable-block floor stops being belt and braces.</para>
    /// </summary>
    [Fact]
    public void ABlockWithNoQ_KeepsItsConstructorDefault()
    {
        var back = JsonSerializer.Deserialize<FilterLibraryConfig>(
            """{"entries":[{"name":"Half a patch","chain":{"blocks":[{"kind":"LowPass","frequencyHz":1000}]}}]}""",
            SerializerOptions);

        Assert.NotNull(back);
        var block = Assert.Single(back.Entries).Chain.Blocks[0];
        Assert.Equal(0.707, block.Q);
        Assert.Equal(2, block.Order);
        Assert.True(back.IsValid);

        // The floor still refuses what it is for: a figure no mapping would have produced.
        Assert.False(
            new NamedFilterChain(
                "Unbuildable",
                new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 1000.0, Q: 0.0)])).IsValid);
        Assert.False(
            new NamedFilterChain(
                "Unbuildable",
                new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, double.NaN)])).IsValid);
    }

    [Fact]
    public void SavingOverAName_ReplacesThatEntryAndLeavesTheRest()
    {
        var library = FilterLibraryConfig.Default
            .With(Entry("Hum notch", 50.0))
            .With(Entry("Tweeter guard", 3000.0))
            .With(Entry("Hum notch", 60.0));

        Assert.Equal(2, library.Entries.Count);
        Assert.Equal(60.0, library.For("Hum notch")!.Chain.Blocks[0].FrequencyHz);
        Assert.Equal(3000.0, library.For("Tweeter guard")!.Chain.Blocks[0].FrequencyHz);

        // Newest first, so the list reads most-recently-saved downwards.
        Assert.Equal("Hum notch", library.Entries[0].Name);
    }

    [Fact]
    public void ANameIsOneName_WhateverItsCase()
    {
        var library = FilterLibraryConfig.Default.With(Entry("Hum notch")).With(Entry("HUM NOTCH"));

        Assert.Single(library.Entries);
        Assert.NotNull(library.For("hum NOTCH"));
        Assert.Empty(library.Without("HuM nOtCh").Entries);
        Assert.Null(library.Without("hum notch").For("Hum notch"));
    }

    /// <summary>
    /// <b>The cap refuses rather than evicting</b>, which is the one place this record departs from
    /// <c>ClockDriftConfig</c>, whose shape it otherwise follows. A drift figure is cheap to
    /// re-measure; a named chain is somebody's design work, and dropping one to make room would be
    /// silent data loss.
    /// </summary>
    [Fact]
    public void TheCap_IsReportedRatherThanEnforcedByDroppingSomebodysWork()
    {
        var library = FilterLibraryConfig.Default;
        for (int i = 0; i < FilterLibraryConfig.MaxEntries; i++)
            library = library.With(Entry($"Chain {i}"));

        Assert.True(library.IsFull);
        Assert.True(library.IsValid);
        Assert.Equal(FilterLibraryConfig.MaxEntries, library.Entries.Count);

        // Saving over an existing name always has somewhere to go, full or not.
        var replaced = library.With(Entry("Chain 0", 7000.0));
        Assert.Equal(FilterLibraryConfig.MaxEntries, replaced.Entries.Count);
        Assert.Equal(7000.0, replaced.For("Chain 0")!.Chain.Blocks[0].FrequencyHz);

        // And a document past the cap is not a valid one, so a hand edit cannot grow it either.
        Assert.False(library.With(Entry("One too many")).IsValid);
    }

    [Fact]
    public void ANameTooLongForAChain_IsNotAUsableEntry()
    {
        Assert.True(Entry(new string('x', FilterChainSpec.MaxNameLength)).IsValid);
        Assert.False(Entry(new string('x', FilterChainSpec.MaxNameLength + 1)).IsValid);
        Assert.False(Entry("  ").IsValid);
    }

    /// <summary>
    /// <b>The rule the feature rests on.</b> Nothing that applies, runs or saves a measurement may
    /// read the library: the chain travels by value inside the measurement, and a path that looked
    /// a name up would make an imported measurement depend on the receiving bench's library --
    /// going stale against a deleted entry, and naming a different chain after a transfer, which
    /// are the two faults <c>ImpulseResponseParameters.ReferenceCalibrationId</c> is documented
    /// around.
    ///
    /// <para>A source audit rather than a behavioural one, for <c>RunnerAnalysisFilterTests</c>'
    /// reason: what must not happen is a <i>call</i> appearing, and the way it would appear is
    /// somebody "removing the duplication" of a chain stored beside its own name.</para>
    /// </summary>
    [Fact]
    public void NothingInTheMeasurementPath_ReadsTheLibrary()
    {
        string root = RepositoryRoot();
        string[] readers = ["ReadLibraryAsync", "FilterLibraryKey", "FilterLibraryConfig"];

        var offenders = new List<string>();
        foreach (string path in Directory.EnumerateFiles(
            Path.Combine(root, "src", "Tonebench.App"), "*.cs", SearchOption.AllDirectories))
        {
            string name = Path.GetFileName(path);

            // The three places that are allowed to know: the document, the routes that serve it,
            // and the serializer's own list of types.
            if (name is "FiltersEndpoints.cs" or "AppJsonContext.cs")
                continue;

            string text = File.ReadAllText(path);
            if (readers.Any(text.Contains))
                offenders.Add(name);
        }

        Assert.True(
            offenders.Count == 0,
            "The filter library is a palette, not a reference: a measurement stores its chain by "
            + "value and keeps the name only as provenance. These files reach for the library "
            + $"instead: {string.Join(", ", offenders)}");
    }

    private static string RepositoryRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "Tonebench.App")))
            dir = dir.Parent;

        Assert.NotNull(dir);
        return dir!.FullName;
    }

    [Fact]
    public void ARefusedSave_NamesTheChain_RatherThanAChannelItDoesNotHave()
    {
        // The library's route passes "Saved chain" where the generator's passes "Left channel",
        // because a library entry belongs to no end of the analyzer until it is loaded into a
        // position. It read "Saved channel, filter block 1: ..." until 2026-11-26, which names a
        // thing that does not exist and sends the reader looking for a control that is not there.
        var request = new FilterChainRequest(
            Blocks: [new FilterBlockRequest("NotAFilterKind", 1_000.0)]);

        Assert.False(GeneratorEndpoints.TryMapFilter(request, "Saved chain", out _, out string error));
        Assert.StartsWith("Saved chain, filter block 1:", error, StringComparison.Ordinal);
        Assert.DoesNotContain("channel", error, StringComparison.OrdinalIgnoreCase);

        // And the generator's own still reads as a channel, which is what its callers mean.
        Assert.False(GeneratorEndpoints.TryMapFilter(request, "Left channel", out _, out error));
        Assert.StartsWith("Left channel, filter block 1:", error, StringComparison.Ordinal);
    }

}
