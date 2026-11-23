using Tonebench.Dsp;
using Tonebench.Dsp.Fft;

namespace Tonebench.App.Services;

/// <summary>
/// What a loaded impulse response came to, for the card that shows it and the refusals that name it.
/// </summary>
/// <param name="Taps">The kernel, at the target rate.</param>
/// <param name="SourceRateHz">The file's own rate.</param>
/// <param name="SourceFrames">How long the chosen channel was, in the file's own frames.</param>
/// <param name="Truncated">Whether the limit cut the response short.</param>
/// <param name="FadedTaps">How many taps at the end the truncation fade covers; 0 when nothing was cut.</param>
/// <param name="NormalisationDb">
/// What normalising applied, in dB — negative where the response was scaled down, which is every
/// case where it did anything at all. 0 where it was off.
/// </param>
/// <param name="PeakTapIndex">
/// Where the largest tap sits. Reported because a measured response routinely begins with the
/// propagation delay of whatever measured it, and that silence costs taps from the limit — see
/// <see cref="ImpulseKernelLoader"/>, which deliberately does not trim it.
/// </param>
public sealed record ImpulseKernel(
    double[] Taps,
    double SourceRateHz,
    int SourceFrames,
    bool Truncated,
    int FadedTaps,
    double NormalisationDb,
    int PeakTapIndex);

/// <summary>
/// Turns a <c>.wav</c> file into the kernel a <see cref="FilterKind.Convolution"/> block convolves
/// with: one channel of it, resampled to the rate the analyzer is running at, truncated to the
/// block's limit and optionally scaled so it only ever takes away.
///
/// <para><b>Here rather than in <c>Tonebench.Dsp</c> because reading a file is I/O</b>, which that
/// assembly does none of — the same division <c>ArbitraryWaveformLoader</c> makes for a stimulus
/// waveform, and this is that type's sibling rather than its cousin: the differences between them
/// are all consequences of one being a <i>loop</i> and the other a <i>record</i>.</para>
///
/// <list type="bullet">
/// <item><b>Resampled plainly, not circularly.</b> An impulse response has no joint to protect, so
/// <see cref="Resampler.Decimate"/>'s own edge renormalisation — which is what makes its DC gain
/// exactly one however the kernel is truncated — is the right answer at both ends. Wrapping the
/// ends onto each other, which that loader must do, would here splice the tail of the response onto
/// its own onset.</item>
/// <item><b>Normalised by its <i>response</i>, not by its rms.</b> A stimulus is normalised to unit
/// rms so two files drive a DUT equally hard; a filter is normalised so it does not change the
/// level of what passes through it, and the only reading of that which cannot surprise anybody is
/// "the loudest frequency becomes 0 dB", i.e. the filter only ever attenuates. Unit energy would
/// have a long tail quieten the direct sound; unit peak tap says nothing about gain at all.</item>
/// <item><b>Truncated and faded, where that loader refuses a file that is too long.</b> A stimulus
/// cut short is a different stimulus; a response cut short is the same filter with less of its tail,
/// which is an ordinary thing to want. What is not ordinary is cutting it with a step, so the last
/// few per cent are faded — see <see cref="Build"/>.</item>
/// </list>
///
/// <para><b>Cached, and the cache returns the same array instance</b>, which is load-bearing rather
/// than an optimisation: see <see cref="ConvolutionSettings.Taps"/>, where the reason is. Keyed by
/// the file's path, write time and length, the channel, the tap limit, the normalisation and the
/// target rate — so a file edited in place is re-read and a rate change rebuilds.</para>
/// </summary>
public static class ImpulseKernelLoader
{
    /// <summary>Kernels kept, least recently used evicted. Each is at most 64 kB, so this is cheap.</summary>
    private const int CacheSize = 8;

    /// <summary>
    /// How much of a truncated kernel the fade covers: a sixteenth of what is kept, and never fewer
    /// than this many taps.
    /// </summary>
    private const int MinFadeTaps = 16;

    /// <summary>
    /// The lowest frequency normalising looks at. See <see cref="Normalise"/>, where the reason it
    /// is a frequency rather than "not DC" is written down, and measured.
    /// </summary>
    private const double NormaliseFromHz = 10.0;

    private static readonly Lock Gate = new();
    private static readonly List<(string Key, ImpulseKernel Kernel)> Cache = [];

    /// <summary>
    /// The kernel for <paramref name="settings"/> at <paramref name="targetRateHz"/>, read from disk
    /// the first time and from the cache after.
    /// </summary>
    /// <param name="projectFilePath">
    /// The open project, which a <b>relative</b> stored path is resolved against — see
    /// <see cref="ArbitraryPath"/>, whose rule this shares rather than restates.
    /// </param>
    /// <exception cref="WaveFileException">The file is missing, unreadable, or not one this can use.</exception>
    public static ImpulseKernel Load(
        ConvolutionSettings settings, double targetRateHz, string? projectFilePath = null)
    {
        ArgumentNullException.ThrowIfNull(settings);

        if (string.IsNullOrWhiteSpace(settings.Path))
            throw new WaveFileException("No impulse response file is chosen.");
        if (!(targetRateHz > 0.0))
            throw new WaveFileException($"The analyzer's sample rate is {targetRateHz} Hz.");

        string resolved = ArbitraryPath.ForLoading(settings.Path, projectFilePath);

        var info = new FileInfo(resolved);
        if (!info.Exists)
        {
            // Both forms where they differ: the stored path is what the measurement holds and what
            // a user would go and correct, and the resolved one is where it was looked for.
            throw new WaveFileException(
                resolved == settings.Path
                    ? $"The impulse response is no longer there: {settings.Path}"
                    : $"The impulse response is no longer there: {settings.Path} (looked in {resolved})");
        }

        string key = string.Join(
            '|',
            info.FullName,
            info.LastWriteTimeUtc.Ticks,
            info.Length,
            settings.Channel,
            settings.ResolvedMaxTaps,
            settings.Normalise,
            targetRateHz);

        lock (Gate)
        {
            int at = Cache.FindIndex(e => e.Key == key);
            if (at >= 0)
            {
                var hit = Cache[at];
                Cache.RemoveAt(at);
                Cache.Add(hit);
                return hit.Kernel;
            }
        }

        var built = Build(
            WaveFileReader.Read(resolved),
            settings.Channel,
            settings.ResolvedMaxTaps,
            settings.Normalise,
            targetRateHz);

        lock (Gate)
        {
            Cache.RemoveAll(e => e.Key == key);
            Cache.Add((key, built));
            while (Cache.Count > CacheSize)
                Cache.RemoveAt(0);
        }

        return built;
    }

    /// <summary>Throws away every cached kernel. For tests, and for a bench that wants a re-read.</summary>
    public static void ClearCache()
    {
        lock (Gate)
            Cache.Clear();
    }

    /// <summary>
    /// A pair of chains with every <see cref="FilterKind.Convolution"/> block's taps filled in, or
    /// <b>the very same instance</b> where there is no such block to fill.
    ///
    /// <para>This is the seam, and there is exactly one reason it is at the point of <i>use</i>
    /// rather than at the endpoint that accepted the chain: the kernel is resampled to the rate it
    /// will run at, so a chain accepted at 48 kS/s and started at 192 would otherwise filter with a
    /// kernel designed for the wrong clock — a wrong filter, silently. The endpoint still loads the
    /// file, because that is where a refusal reaches somebody who can act on it; this is what keeps
    /// the kernel in step with the rate afterwards.</para>
    ///
    /// <para><b>The early return matters more than it looks.</b> A chain with no convolution in it
    /// comes back as the object that went in, so every reader's "is this the chain I already have"
    /// test is unaffected and an unfiltered or biquad-only session pays one kind check per
    /// block.</para>
    /// </summary>
    /// <exception cref="WaveFileException">A file is missing, unreadable, or not one this can use.</exception>
    public static ChannelFilterSpec? Resolve(
        ChannelFilterSpec? pair, double rateHz, string? projectFilePath)
    {
        if (pair is null || !NeedsResolving(pair.Left) && !NeedsResolving(pair.Right))
            return pair;

        return new ChannelFilterSpec(
            Resolve(pair.Left, rateHz, projectFilePath),
            Resolve(pair.Right, rateHz, projectFilePath));
    }

    /// <summary>One chain's worth. See the pair overload, where the reasoning is.</summary>
    /// <exception cref="WaveFileException">A file is missing, unreadable, or not one this can use.</exception>
    public static FilterChainSpec? Resolve(
        FilterChainSpec? chain, double rateHz, string? projectFilePath)
    {
        if (!NeedsResolving(chain))
            return chain;

        var blocks = new List<FilterBlockSpec>(chain!.Blocks.Count);
        foreach (var block in chain.Blocks)
        {
            if (block.Kind != FilterKind.Convolution || block.Convolution is not { } convolution)
            {
                blocks.Add(block);
                continue;
            }

            // A bypassed block is not loaded: its file may well be gone, and a chain that cannot be
            // applied because of a block that is switched off is the one answer nobody wants.
            if (block.Bypassed)
            {
                blocks.Add(convolution.Taps is null ? block : block with { Convolution = convolution with { Taps = null } });
                continue;
            }

            // The cache hands back the SAME array for the same file, channel, limit and rate, which
            // is what keeps two resolves of one chain equal -- see ConvolutionSettings.Taps.
            var kernel = Load(convolution, rateHz, projectFilePath);
            blocks.Add(block with { Convolution = convolution with { Taps = kernel.Taps } });
        }

        return chain with { Blocks = blocks };
    }

    /// <summary>
    /// A pair of chains with every convolution block's path rewritten to its <b>stored</b> form and
    /// every live one proved to load — what an endpoint does before it accepts a chain.
    ///
    /// <para><b>Two jobs in one pass because both need the open project and nothing else does.</b>
    /// The path goes to its stored form so a project folder stays portable (see
    /// <see cref="ForStorage"/>); and the file is read once here so a chain naming a file that
    /// cannot be read is refused <i>to the person who just chose it</i>, rather than accepted and
    /// then quietly doing nothing on the acquisition thread.</para>
    ///
    /// <para><b><paramref name="rateHz"/> is a rate to validate at, not the rate it will run
    /// at.</b> It only has to be a rate the file can be read for, because what this answers is "does
    /// this file load" — <see cref="Resolve"/> builds the kernel that is actually used, at the rate
    /// in force then, which is the whole reason that seam exists.</para>
    /// </summary>
    /// <exception cref="WaveFileException">A file is missing, unreadable, or not one this can use.</exception>
    public static ChannelFilterSpec? Prepare(
        ChannelFilterSpec? pair, double rateHz, string? projectFilePath)
    {
        if (pair is null || !NeedsResolving(pair.Left) && !NeedsResolving(pair.Right))
            return pair;

        pair = ForStorage(pair, projectFilePath)!;
        return new ChannelFilterSpec(
            Prepare(pair.Left, rateHz, projectFilePath),
            Prepare(pair.Right, rateHz, projectFilePath));
    }

    /// <summary>One chain's worth. See the pair overload, where the reasoning is.</summary>
    /// <exception cref="WaveFileException">A file is missing, unreadable, or not one this can use.</exception>
    public static FilterChainSpec? Prepare(
        FilterChainSpec? chain, double rateHz, string? projectFilePath)
    {
        if (!NeedsResolving(chain))
            return chain;

        var blocks = new List<FilterBlockSpec>(chain!.Blocks.Count);
        foreach (var block in chain.Blocks)
        {
            if (block.Kind != FilterKind.Convolution || block.Convolution is not { } convolution)
            {
                blocks.Add(block);
                continue;
            }

            // A bypassed block is not read. Its file may be gone, and a chain refused because of a
            // block that is switched off is the one answer nobody wants.
            if (!block.Bypassed)
                _ = Load(convolution, rateHz, projectFilePath);

            blocks.Add(block);
        }

        return chain with { Blocks = blocks };
    }

    /// <summary>
    /// A pair of chains with every convolution block's path in its <b>stored</b> form, so a project
    /// folder stays portable — see <see cref="ArbitraryPath"/>, which is where that rule lives.
    ///
    /// <para><b>Separate from <see cref="Prepare"/> because it cannot fail</b>, and the one caller
    /// that needs it without the load check is the one that must never fail: the session rewrites
    /// the chain it is going to <i>store</i> on every configure, including the ones that silence the
    /// generator, and those must not be refused because a file has gone.</para>
    ///
    /// <para>The taps are cleared with the rewrite, because a kernel is per rate and this chain is
    /// the one that gets kept.</para>
    /// </summary>
    public static ChannelFilterSpec? ForStorage(ChannelFilterSpec? pair, string? projectFilePath)
    {
        if (pair is null || !NeedsResolving(pair.Left) && !NeedsResolving(pair.Right))
            return pair;

        return new ChannelFilterSpec(
            ForStorage(pair.Left, projectFilePath), ForStorage(pair.Right, projectFilePath));
    }

    /// <summary>One chain's worth. See the pair overload, where the reasoning is.</summary>
    public static FilterChainSpec? ForStorage(FilterChainSpec? chain, string? projectFilePath)
    {
        if (!NeedsResolving(chain))
            return chain;

        var blocks = new List<FilterBlockSpec>(chain!.Blocks.Count);
        foreach (var block in chain.Blocks)
        {
            if (block.Kind != FilterKind.Convolution || block.Convolution is not { } convolution)
            {
                blocks.Add(block);
                continue;
            }

            blocks.Add(block with
            {
                Convolution = convolution with
                {
                    Path = ArbitraryPath.ForStorage(convolution.Path, projectFilePath),
                    Taps = null,
                },
            });
        }

        return chain with { Blocks = blocks };
    }

    /// <summary>Whether this chain holds a live convolution block, i.e. whether there is any work to do.</summary>
    private static bool NeedsResolving(FilterChainSpec? chain)
    {
        if (chain is null)
            return false;

        foreach (var block in chain.Blocks)
        {
            if (block.Kind == FilterKind.Convolution)
                return true;
        }

        return false;
    }

    /// <summary>
    /// One channel of a file, resampled, truncated and normalised. Separate from <see cref="Load"/>
    /// so the arithmetic can be tested without a file on disk.
    ///
    /// <para><b>Leading silence is deliberately not trimmed.</b> A measured response usually begins
    /// with whatever delay the measurement had in it, and that delay is part of what was measured:
    /// trimming it would quietly change the filter's phase, and on a two-channel measurement it
    /// would change the two channels by different amounts. The cost is that the silence spends taps
    /// from the limit, so <see cref="ImpulseKernel.PeakTapIndex"/> is reported and the card shows
    /// it — a response whose peak sits a thousand taps in is one to trim in an editor.</para>
    /// </summary>
    public static ImpulseKernel Build(
        WaveFileContents file,
        ConvolutionChannel channel,
        int maxTaps,
        bool normalise,
        double targetRateHz)
    {
        ArgumentNullException.ThrowIfNull(file);
        if (!(targetRateHz > 0.0))
            throw new WaveFileException($"The analyzer's sample rate is {targetRateHz} Hz.");

        int limit = Math.Clamp(
            maxTaps > 0 ? maxTaps : ConvolutionSettings.DefaultMaxTaps,
            ConvolutionSettings.MinTapsLimit,
            ConvolutionSettings.MaxTapsLimit);

        double[] mono = TakeChannel(file, channel);
        if (mono.Length < 2)
            throw new WaveFileException("The file holds no audio.");

        double[] resampled = Resample(mono, file.SampleRateHz, targetRateHz, limit, out long wanted);

        // Against what the whole response WOULD have been at this rate, not against what Resample
        // handed back -- it stops at the limit, so comparing its length would never see a cut.
        bool truncated = wanted > limit;
        int kept = Math.Min(resampled.Length, limit);
        var taps = new double[kept];
        Array.Copy(resampled, taps, kept);

        // A hard cut puts a step at the end of the kernel, whose own spectrum is ripple across the
        // whole band -- ours rather than the response's. A raised-cosine fade over the last
        // sixteenth removes it, and over the whole kernel it costs a fraction of a decibel.
        int faded = 0;
        if (truncated)
        {
            faded = Math.Min(kept, Math.Max(MinFadeTaps, kept / 16));
            for (int i = 0; i < faded; i++)
            {
                double t = (double)(faded - 1 - i) / faded;
                taps[kept - faded + i] *= 0.5 * (1.0 - Math.Cos(Math.PI * t));
            }
        }

        double normalisationDb = 0.0;
        if (normalise)
            normalisationDb = Normalise(taps, targetRateHz);

        int peakAt = 0;
        double peak = 0.0;
        for (int i = 0; i < taps.Length; i++)
        {
            if (Math.Abs(taps[i]) > peak)
            {
                peak = Math.Abs(taps[i]);
                peakAt = i;
            }
        }

        if (!(peak > 0.0))
            throw new WaveFileException("The impulse response is digital silence — it would filter everything away.");

        return new ImpulseKernel(
            taps, file.SampleRateHz, mono.Length, truncated, faded, normalisationDb, peakAt);
    }

    /// <summary>
    /// The channel to read, as doubles.
    ///
    /// <para><see cref="ConvolutionChannel.Right"/> falls back to the first channel on a mono file
    /// rather than refusing, for <c>ArbitraryWaveformLoader</c>'s own reason: a stereo setting left
    /// behind when the file was swapped must not stop the new one loading, and there is no second
    /// channel to be wrong about.</para>
    /// </summary>
    private static double[] TakeChannel(WaveFileContents file, ConvolutionChannel channel)
    {
        int channels = Math.Max(1, file.ChannelCount);
        int frames = file.Samples.Length / channels;
        var mono = new double[frames];

        if (channel == ConvolutionChannel.Mix && channels > 1)
        {
            for (int i = 0; i < frames; i++)
            {
                double sum = 0.0;
                for (int c = 0; c < channels; c++)
                    sum += file.Samples[(i * channels) + c];
                mono[i] = sum / channels;
            }

            return mono;
        }

        int take = channel == ConvolutionChannel.Right && channels > 1 ? 1 : 0;
        for (int i = 0; i < frames; i++)
            mono[i] = file.Samples[(i * channels) + take];

        return mono;
    }

    /// <summary>
    /// Onto the analyzer's grid, as a record rather than as a loop.
    ///
    /// <para>No more than <paramref name="limit"/> output samples are asked for, which is what keeps
    /// a half-second file at 192 kHz from being resampled in full and then thrown away: the cost is
    /// about <c>128 × sourceSamples</c> either way, so the saving is in the source range read rather
    /// than in the output length — hence the source is cut to what those outputs can reach, plus the
    /// kernel's own half-length.</para>
    /// </summary>
    private static double[] Resample(
        double[] mono, double sourceRateHz, double targetRateHz, int limit, out long wanted)
    {
        if (Math.Abs(sourceRateHz - targetRateHz) < 1e-9)
        {
            wanted = mono.Length;
            return mono;
        }

        double ratio = sourceRateHz / targetRateHz;

        wanted = (long)Math.Round(mono.Length / ratio);
        if (wanted < 2)
        {
            throw new WaveFileException(
                $"At {targetRateHz / 1000:0.###} kHz the response is {wanted} taps long — too short to use.");
        }

        int frames = (int)Math.Min(wanted, limit);

        // Enough source to cover those outputs plus the resampler's own reach. Generous rather than
        // exact: this only avoids reading a long file in full, and being a few hundred samples out
        // would cost the last output sample its accuracy.
        long need = (long)Math.Ceiling(frames * ratio) + 4096;
        var source = mono;
        if (need < mono.Length)
        {
            source = new double[(int)need];
            Array.Copy(mono, source, source.Length);
        }

        var result = new double[frames];
        Resampler.Decimate(source, sourceRateHz, targetRateHz, result);

        // And SCALED BY THE RATE RATIO, which is the difference between resampling a signal and
        // resampling a filter kernel -- and the one thing about this that is wrong by default.
        //
        // Resampler.Decimate has a DC gain of exactly one because it is an interpolator: what comes
        // out is the same waveform on a new grid. A kernel is not a waveform. Convolution stands in
        // for the integral `y(t) = INTEGRAL h(tau) x(t-tau) dtau`, so the discrete taps that mean
        // one continuous filter are `h(n/fs) / fs` -- four times as many taps at four times the
        // rate, each contributing to the same sum, so the gain comes out four times too large.
        // Measured before this line existed: a response read at 48 kS/s and at 192 reported 18.9
        // and 30.9 dB at 100 Hz, which is 12.04 dB, which is exactly the factor of four.
        //
        // Note `normalise` would hide it, since that rescales whatever it is given -- which is why
        // the test that found it reads the kernel unnormalised.
        double scale = sourceRateHz / targetRateHz;
        for (int i = 0; i < result.Length; i++)
            result[i] *= scale;

        return result;
    }

    /// <summary>
    /// Scales the kernel so its loudest frequency <b>in band</b> sits at 0 dB, and answers what
    /// that cost in dB.
    ///
    /// <para><b>The promise is "nothing above 0 dB from <see cref="NormaliseFromHz"/> up", and it
    /// is worth stating in exactly those words</b> — a looser reading of it was written here first
    /// and is wrong. Below that frequency a normalised kernel may well read above unity, because
    /// the scaling never looked there.</para>
    ///
    /// <para><b>What the lower bound does NOT do is rescue a response with a standing offset in
    /// it</b>, and that was the claim this code shipped with for an hour. The reasoning was that
    /// such an offset's gain is an artefact and should not decide the scaling; the arithmetic says
    /// otherwise. An offset spread over N taps is a rectangle whose transform is a sinc with its
    /// first null at <c>fs/N</c>, so for its DC gain to be large the kernel must be long, and a long
    /// rectangle's sinc is still most of the way up at 10 Hz. Measured on 4096 taps all offset by
    /// 0.25 at 48 kS/s (a null at 11.7 Hz): excluding bin 0 alone left DC only <b>0.93 dB</b> above
    /// the band, and excluding everything under 10 Hz left it <b>13.5 dB</b> above — with the 900 Hz
    /// resonance scaled <b>18 dB down</b> either way. That gain at 10 Hz is <i>real</i>: the kernel
    /// does have it, so scaling by it is what the promise requires. The answer to an offset is to
    /// trim the file, which is why <see cref="ImpulseKernel.PeakTapIndex"/> is reported.</para>
    ///
    /// <para>So the bound is a narrow, principled thing and nothing more: a frequency neither input
    /// can read — both are AC-coupled, and this app's own measurement band starts at 20 Hz — does
    /// not get to decide the scaling. Its cost is the mirror of its benefit: a kernel whose response
    /// genuinely peaks below 10 Hz, a subwoofer's say, is scaled to its 10 Hz value instead.</para>
    ///
    /// <para>The transform is four times the kernel's length so the maximum is found between the
    /// kernel's own bins rather than only on them, which on a resonant response is a few tenths of
    /// a decibel. What is left is the search grid's own residue: measured at 0.0011 dB, so "only
    /// ever takes away" is true to about a hundredth of a decibel rather than exactly.</para>
    /// </summary>
    private static double Normalise(double[] taps, double sampleRateHz)
    {
        int size = 1024;
        while (size < taps.Length * 4)
            size *= 2;

        var work = new double[size];
        Array.Copy(taps, work, taps.Length);

        var spectrum = new System.Numerics.Complex[(size / 2) + 1];
        new FftFlatBackend().Forward(work, spectrum);

        // FLOOR rather than ceiling, so the first bin searched sits at or BELOW the bound: on a
        // falling response the bin above it reads lower, and scaling by that leaves 10 Hz itself
        // over unity -- measured at 0.163 dB on the offset kernel the tests use, against the 0.001
        // the grid's own residue costs. Never bin 0, and never past the end either: a kernel short
        // enough that 10 Hz is above its last bin is a handful of taps, and normalising that to
        // nothing would be worse than normalising it to its own top bin.
        double binHz = sampleRateHz / size;
        int first = Math.Clamp((int)Math.Floor(NormaliseFromHz / binHz), 1, spectrum.Length - 1);

        double peak = 0.0;
        for (int bin = first; bin < spectrum.Length; bin++)
            peak = Math.Max(peak, spectrum[bin].Magnitude);

        if (!(peak > 0.0) || !double.IsFinite(peak))
            return 0.0;

        for (int i = 0; i < taps.Length; i++)
            taps[i] /= peak;

        return -20.0 * Math.Log10(peak);
    }
}
