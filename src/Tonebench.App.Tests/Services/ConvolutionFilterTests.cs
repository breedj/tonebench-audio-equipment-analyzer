using System.Buffers.Binary;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The three seams a loaded impulse response passes through, and what each of them is for.
///
/// <para><c>Tonebench.Dsp</c> does no I/O, so a convolution block arrives at the filter carrying
/// taps somebody else read. Which somebody is the whole design: <b>Prepare</b> runs at the endpoint
/// that accepts a chain, so a file that cannot be read is refused to the person who just chose it;
/// <b>ForStorage</b> runs where the chain is kept, so a project folder stays portable; and
/// <b>Resolve</b> runs at the point of use, so the kernel is built at the rate it will run at.
/// Getting any one of those in the wrong place is a filter that is quietly not the filter.</para>
/// </summary>
public class ConvolutionFilterTests : IDisposable
{
    private readonly List<string> _files = [];
    private readonly List<string> _folders = [];

    public void Dispose()
    {
        foreach (string path in _files)
        {
            try
            {
                File.Delete(path);
            }
            catch (IOException)
            {
            }
        }

        foreach (string folder in _folders)
        {
            try
            {
                Directory.Delete(folder, recursive: true);
            }
            catch (IOException)
            {
            }
        }

        GC.SuppressFinalize(this);
    }

    /// <summary>A 32-bit float mono WAV holding exactly these taps.</summary>
    private string WriteKernel(double[] taps, int sampleRateHz = 48_000, string? folder = null)
    {
        string path = Path.Combine(
            folder ?? Path.GetTempPath(), $"tonebench-ir-{Guid.NewGuid():N}.wav");
        _files.Add(path);

        var data = new byte[taps.Length * 4];
        for (int i = 0; i < taps.Length; i++)
            BinaryPrimitives.WriteSingleLittleEndian(data.AsSpan(i * 4), (float)taps[i]);

        using var stream = new MemoryStream();
        using var writer = new BinaryWriter(stream);
        writer.Write("RIFF"u8.ToArray());
        writer.Write(36 + data.Length);
        writer.Write("WAVE"u8.ToArray());
        writer.Write("fmt "u8.ToArray());
        writer.Write(16);
        writer.Write((short)3);
        writer.Write((short)1);
        writer.Write(sampleRateHz);
        writer.Write(sampleRateHz * 4);
        writer.Write((short)4);
        writer.Write((short)32);
        writer.Write("data"u8.ToArray());
        writer.Write(data.Length);
        writer.Write(data);
        writer.Flush();

        File.WriteAllBytes(path, stream.ToArray());
        return path;
    }

    private string NewFolder()
    {
        string folder = Path.Combine(Path.GetTempPath(), $"tonebench-irproj-{Guid.NewGuid():N}");
        Directory.CreateDirectory(folder);
        _folders.Add(folder);
        return folder;
    }

    private static FilterChainSpec Chain(string path, bool bypassed = false) =>
        new([new FilterBlockSpec(
            FilterKind.Convolution,
            0.0,
            Bypassed: bypassed,
            Convolution: new ConvolutionSettings(path, ConvolutionChannel.Left, 2048, Normalise: false))]);

    private static ConvolutionSettings? Settings(FilterChainSpec? chain) =>
        chain?.Blocks[0].Convolution;

    // ----------------------------------------------------------------- Resolve

    /// <summary>
    /// Resolving fills the taps, and the filter then does what the file says — which is the whole
    /// of what this kind is.
    /// </summary>
    [Fact]
    public void Resolve_FillsTheTaps_AndTheChainThenHasTheFilesResponse()
    {
        ImpulseKernelLoader.ClearCache();
        // Half amplitude at every frequency: a one-tap kernel is a plain gain, so the chain's
        // response is a figure arithmetic can state rather than one this test has to record.
        string path = WriteKernel([0.5, 0.0]);

        var resolved = ImpulseKernelLoader.Resolve(Chain(path), 48000.0, null);

        Assert.NotNull(Settings(resolved)?.Taps);
        foreach (double f in new[] { 20.0, 1000.0, 15000.0 })
            Assert.Equal(-6.0206, resolved!.ResponseAt(f, 48000.0).MagnitudeDb, 3);
    }

    /// <summary>
    /// A chain with no convolution in it comes back as <b>the object that went in</b>, so every
    /// reader's "is this the chain I already have" test is unaffected and a biquad-only session pays
    /// one kind check per block.
    /// </summary>
    [Fact]
    public void Resolve_WithNothingToLoad_HandsBackTheSameInstance()
    {
        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 1000.0)]);
        var pair = new ChannelFilterSpec(chain, null);

        Assert.Same(chain, ImpulseKernelLoader.Resolve(chain, 48000.0, null));
        Assert.Same(pair, ImpulseKernelLoader.Resolve(pair, 48000.0, null));
        Assert.Null(ImpulseKernelLoader.Resolve((ChannelFilterSpec?)null, 48000.0, null));
    }

    /// <summary>
    /// Resolving the same chain twice gives two <b>equal</b> specs, and that is load-bearing rather
    /// than tidy: <c>SpectrumPipeline</c> keys its filter state on the spec being equal to the one
    /// it holds, so a fresh tap array per resolve would make every block of audio look like a new
    /// filter and reset the cascade's state — a transient per block, which is no filter at all.
    /// </summary>
    [Fact]
    public void Resolve_Twice_GivesEqualSpecs_SoSettledStateSurvives()
    {
        ImpulseKernelLoader.ClearCache();
        string path = WriteKernel([1.0, -0.5, 0.25]);

        var first = ImpulseKernelLoader.Resolve(new ChannelFilterSpec(Chain(path), null), 48000.0, null);
        var second = ImpulseKernelLoader.Resolve(new ChannelFilterSpec(Chain(path), null), 48000.0, null);

        Assert.Equal(first, second);
        // The same array instance, which is what the equality above rests on.
        Assert.Same(Settings(first!.Left)!.Taps, Settings(second!.Left)!.Taps);
    }

    /// <summary>A different rate is a different kernel, so it is not the same spec.</summary>
    [Fact]
    public void Resolve_AtAnotherRate_IsAnotherKernel()
    {
        ImpulseKernelLoader.ClearCache();
        string path = WriteKernel([1.0, -0.5, 0.25, 0.1]);

        var at48 = ImpulseKernelLoader.Resolve(Chain(path), 48000.0, null);
        var at192 = ImpulseKernelLoader.Resolve(Chain(path), 192000.0, null);

        Assert.NotEqual(at48, at192);
        Assert.NotEqual(Settings(at48)!.Taps!.Length, Settings(at192)!.Taps!.Length);
    }

    [Fact]
    public void Resolve_WithAFileThatIsGone_Throws()
    {
        string path = Path.Combine(Path.GetTempPath(), $"tonebench-gone-{Guid.NewGuid():N}.wav");

        var thrown = Assert.Throws<WaveFileException>(
            () => ImpulseKernelLoader.Resolve(Chain(path), 48000.0, null));

        Assert.Contains(path, thrown.Message);
        // An InvalidOperationException, which every caller of ConfigureGeneratorAsync already turns
        // into a refusal carrying its message -- the same route ResolveArbitrary's failure takes.
        Assert.IsAssignableFrom<InvalidOperationException>(thrown);
    }

    /// <summary>
    /// A <b>bypassed</b> block is not read, and that is not an optimisation: its file may well be
    /// gone, and a chain that cannot be applied because of a block that is switched off is the one
    /// answer nobody wants.
    /// </summary>
    [Fact]
    public void Resolve_WithABypassedBlockWhoseFileIsGone_StillAnswers()
    {
        string path = Path.Combine(Path.GetTempPath(), $"tonebench-gone-{Guid.NewGuid():N}.wav");

        var resolved = ImpulseKernelLoader.Resolve(Chain(path, bypassed: true), 48000.0, null);

        Assert.Null(Settings(resolved)?.Taps);
        Assert.Equal(0.0, resolved!.ResponseAt(1000.0, 48000.0).MagnitudeDb, 9);
    }

    // ----------------------------------------------------------------- ForStorage

    /// <summary>
    /// A file that lives with the project is stored relative to it, so the folder is portable — the
    /// rule <see cref="ArbitraryPath"/> owns, applied to a filter block.
    /// </summary>
    [Fact]
    public void ForStorage_MakesAPathInsideTheProjectFolderRelative()
    {
        string folder = NewFolder();
        string project = Path.Combine(folder, "bench.tbench");
        string path = WriteKernel([1.0, 0.0], folder: folder);

        var stored = ImpulseKernelLoader.ForStorage(Chain(path), project);

        Assert.Equal(Path.GetFileName(path), Settings(stored)!.Path);
        // And it resolves back, so the rewrite is lossless where the project stays put.
        var resolved = ImpulseKernelLoader.Resolve(stored, 48000.0, project);
        Assert.NotNull(Settings(resolved)?.Taps);
    }

    [Fact]
    public void ForStorage_LeavesAPathOutsideTheProjectFolderAlone()
    {
        string folder = NewFolder();
        string project = Path.Combine(folder, "bench.tbench");
        string path = WriteKernel([1.0, 0.0]);

        Assert.Equal(path, Settings(ImpulseKernelLoader.ForStorage(Chain(path), project))!.Path);
    }

    /// <summary>
    /// The taps are cleared with the rewrite, because a kernel is per rate and this chain is the one
    /// that gets kept — <c>params_json</c> is written from it.
    /// </summary>
    [Fact]
    public void ForStorage_ClearsTheTaps()
    {
        ImpulseKernelLoader.ClearCache();
        string path = WriteKernel([1.0, -0.5]);
        var resolved = ImpulseKernelLoader.Resolve(Chain(path), 48000.0, null);

        Assert.NotNull(Settings(resolved)?.Taps);
        Assert.Null(Settings(ImpulseKernelLoader.ForStorage(resolved, null))?.Taps);
    }

    /// <summary>It cannot fail, which is why it is separate from <c>Prepare</c>.</summary>
    [Fact]
    public void ForStorage_WithAFileThatIsGone_DoesNotThrow()
    {
        string path = Path.Combine(Path.GetTempPath(), $"tonebench-gone-{Guid.NewGuid():N}.wav");

        Assert.Equal(path, Settings(ImpulseKernelLoader.ForStorage(Chain(path), null))!.Path);
    }

    // ----------------------------------------------------------------- Prepare

    [Fact]
    public void Prepare_RewritesThePathAndProvesTheFileReads()
    {
        string folder = NewFolder();
        string project = Path.Combine(folder, "bench.tbench");
        string path = WriteKernel([1.0, 0.0], folder: folder);

        var prepared = ImpulseKernelLoader.Prepare(
            new ChannelFilterSpec(Chain(path), null), 48000.0, project);

        Assert.Equal(Path.GetFileName(path), Settings(prepared!.Left)!.Path);
    }

    [Fact]
    public void Prepare_WithAFileThatCannotBeRead_Throws()
    {
        string path = Path.Combine(Path.GetTempPath(), $"tonebench-gone-{Guid.NewGuid():N}.wav");

        Assert.Throws<WaveFileException>(() => ImpulseKernelLoader.Prepare(
            new ChannelFilterSpec(Chain(path), null), 48000.0, null));
    }

    [Fact]
    public void Prepare_WithABypassedBlock_DoesNotReadIt()
    {
        string path = Path.Combine(Path.GetTempPath(), $"tonebench-gone-{Guid.NewGuid():N}.wav");

        Assert.NotNull(ImpulseKernelLoader.Prepare(
            new ChannelFilterSpec(Chain(path, bypassed: true), null), 48000.0, null));
    }

    // ----------------------------------------------------------------- end to end, the generator

    /// <summary>
    /// The one test that proves the three seams agree: a tone played through a chain whose kernel is
    /// a known attenuation comes out at that level, through the real session and the real
    /// synthesizer.
    ///
    /// <para>A one-tap kernel is used on purpose — it is a flat gain, so what is asserted is a
    /// figure arithmetic states rather than one this test recorded from a previous run, and any
    /// mistake in the chain (taps not loaded, loaded at the wrong rate, loaded and then not applied)
    /// shows up as a level that is not −6.02 dB down.</para>
    /// </summary>
    [Fact]
    public async Task AToneThroughALoadedKernel_IsPlayedAtTheLevelTheKernelSaysAsync()
    {
        ImpulseKernelLoader.ClearCache();
        string path = WriteKernel([0.5, 0.0]);

        var session = await ConnectedSessionAsync();
        var config = new GeneratorConfig(
            new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -10.0)]),
            ChannelGeneratorConfig.Off) { SnapToBin = false };

        await session.ConfigureGeneratorAsync(
            config,
            CancellationToken.None,
            new AcquisitionConfig(48000.0, 2, 4096),
            new ChannelFilterSpec(Chain(path), null));

        var played = session.EffectiveGeneratorConfig.Left;
        Assert.Single(played.Tones);
        // -10 dBV through a half-amplitude kernel is -16.02 dBV. Closed form, because a tone list
        // is filtered exactly rather than through a table -- see StimulusFilter.
        Assert.Equal(-16.0206, played.Tones[0].AmplitudeDbv, 3);
    }

    /// <summary>
    /// And a generator chain whose file has gone refuses the configure with the file named, rather
    /// than playing an unfiltered stimulus — which is the <c>ResolveArbitrary</c> rule for a
    /// waveform, applied to a filter.
    /// </summary>
    [Fact]
    public async Task AGeneratorChainWhoseFileIsGone_RefusesTheConfigureAsync()
    {
        string path = Path.Combine(Path.GetTempPath(), $"tonebench-gone-{Guid.NewGuid():N}.wav");
        var session = await ConnectedSessionAsync();
        var config = new GeneratorConfig(
            new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -10.0)]),
            ChannelGeneratorConfig.Off) { SnapToBin = false };

        var thrown = await Assert.ThrowsAsync<WaveFileException>(() => session.ConfigureGeneratorAsync(
            config,
            CancellationToken.None,
            new AcquisitionConfig(48000.0, 2, 4096),
            new ChannelFilterSpec(Chain(path), null)));

        Assert.Contains(path, thrown.Message);
    }

    /// <summary>
    /// Silencing the generator always works, even with a chain whose file has gone: Stop and every
    /// measurement switch disable both channels unconditionally and must never fail.
    /// </summary>
    [Fact]
    public async Task SilencingTheGenerator_WorksWithAChainWhoseFileIsGoneAsync()
    {
        string path = Path.Combine(Path.GetTempPath(), $"tonebench-gone-{Guid.NewGuid():N}.wav");
        var session = await ConnectedSessionAsync();
        var config = new GeneratorConfig(ChannelGeneratorConfig.Off, ChannelGeneratorConfig.Off);

        await session.ConfigureGeneratorAsync(
            config,
            CancellationToken.None,
            new AcquisitionConfig(48000.0, 2, 4096),
            new ChannelFilterSpec(Chain(path), null));

        Assert.False(session.EffectiveGeneratorConfig.Left.Enabled);
    }

    /// <summary>
    /// The path the session <b>keeps</b> is the stored one, so <c>params_json</c> carries a portable
    /// path — and it is rewritten whether or not the channel is playing, because a measurement saved
    /// before its first Run must store the same thing as one saved after.
    /// </summary>
    [Fact]
    public async Task TheSessionKeepsTheStoredPath_EvenForASilencedChannelAsync()
    {
        string folder = NewFolder();
        string project = Path.Combine(folder, "bench.tbench");
        string path = WriteKernel([1.0, 0.0], folder: folder);

        var session = await ConnectedSessionAsync(project);
        var config = new GeneratorConfig(ChannelGeneratorConfig.Off, ChannelGeneratorConfig.Off);

        await session.ConfigureGeneratorAsync(
            config,
            CancellationToken.None,
            new AcquisitionConfig(48000.0, 2, 4096),
            new ChannelFilterSpec(Chain(path), null));

        Assert.Equal(Path.GetFileName(path), Settings(session.GeneratorFilter?.Left)!.Path);
    }

    private static async Task<DeviceSessionService> ConnectedSessionAsync(string? projectFile = null)
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(
            new SimulatedDevice(), pipeline, new CaptureDelaySetting(),
            NullLogger<DeviceSessionService>.Instance,
            projectFile: projectFile is null ? null : CurrentProjectFile.At(projectFile));
        await session.ConnectAsync(CancellationToken.None);
        return session;
    }
}
