using System.Buffers;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// Turns a <c>.wav</c> file into the loop <see cref="ArbitraryWave"/> plays: one channel of it,
/// resampled to the rate the generator is running at, normalised to unit rms.
///
/// <para><b>Here rather than in the device, for the reason the quantised shapes' frequency is
/// resolved here</b> — this is the only layer that knows both the file and the rate, and the only
/// one that can report a bad file to somebody who can act on it. <see cref="Tonebench.Device"/>
/// has no reference to <see cref="Tonebench.Dsp"/> either, so the resampling could not live
/// there.</para>
///
/// <para><b>Cached, because this runs on the thread that configures the generator.</b> Reading and
/// resampling a ten-second file is hundreds of milliseconds, and every stimulus change would pay it
/// again — including the per-point reconfigure of a sweep. The cache is keyed by the file's path,
/// its last-write time and its length, the channel and the target rate: so a file edited on disk is
/// re-read, and a rate change rebuilds rather than playing a table at the wrong speed. It is
/// bounded by <b>bytes</b> as well as by count — see <see cref="CacheBudgetBytes"/>.</para>
///
/// <para><b>The whole loop is resident, and that is forced rather than chosen.</b>
/// <see cref="ArbitraryWave.Sample"/> indexes the table per sample inside the TX transfer loop,
/// where this codebase allows nothing but transfer management — so there is no streaming answer
/// available, and the size of a table is what <see cref="MaxFrames"/> is really about.</para>
/// </summary>
public static class ArbitraryWaveformLoader
{
    /// <summary>
    /// The longest loop this will build, in frames at the <i>target</i> rate: <b>5 minutes at
    /// 192 kHz</b>, which is 10 at 96 and 20 at 48.
    ///
    /// <para><b>In frames rather than seconds, because frames are what costs anything.</b> The
    /// table is a <c>float[]</c> held for as long as the file is selected — 230 MB at this limit —
    /// and a cap in seconds would make that four times larger at the rate where memory is already
    /// tightest. One frame count means one bound on the table, the cache and the build time
    /// alike.</para>
    ///
    /// <para><b>A longer file is truncated to this and <i>said so</i>, not refused.</b> It used to
    /// be refused, on the reasoning that a stimulus silently cut short is the kind of wrong answer
    /// this path is written against — which is right about <i>silently</i> and not about cutting:
    /// the loop is still real audio from the chosen file, nothing downstream can be misled by a
    /// shorter period (the scope's stimulus trigger reads the table's own length), and refusing
    /// leaves somebody with a long file and nothing to do about it. So it is reported instead, on
    /// the table, in the status and on the panel.</para>
    /// </summary>
    public const int MaxFrames = 57_600_000;

    /// <summary>
    /// How much waveform the cache holds, over all entries. One table at <see cref="MaxFrames"/> is
    /// 230 MB, so a plain count of four would be most of a gigabyte — the budget is what keeps the
    /// bound on the limit above rather than on how many files happen to have been opened. The
    /// newest entry is always kept even if it alone exceeds this, or a single large table would be
    /// evicted the moment it was built and re-read on every stimulus change.
    /// </summary>
    public const long CacheBudgetBytes = 512L * 1024 * 1024;

    /// <summary>
    /// Tables kept, least recently used evicted. Still bounded by count as well as by
    /// <see cref="CacheBudgetBytes"/>, because the point of the cache is a handful of files being
    /// switched between and not a history of everything opened.
    /// </summary>
    private const int CacheSize = 4;

    /// <summary>
    /// How many output samples are resampled per call, so a long loop is built in pieces — see
    /// <see cref="Resampler.Decimate"/>'s <c>firstOutputIndex</c>. 2 MB of scratch, rented, against
    /// the 460 MB a 5-minute loop would need as one <c>double[]</c>; the per-chunk cost is
    /// rebuilding the kernel's window table, which is four orders of magnitude below the resampling
    /// itself.
    /// </summary>
    private const int ResampleChunkFrames = 1 << 18;

    /// <summary>
    /// How many chunks a build has to have before it is worth spreading over cores. Below this the
    /// loop is under a second's work and the pool is not disturbed for it — which matters because
    /// the one caller is the generator-configure path, and a short file is the ordinary case.
    /// </summary>
    private const int ParallelChunkThreshold = 4;

    /// <summary>
    /// How much of a build the resampling is, for the progress a caller reports. The rest is the
    /// normalising pass, which is one multiply per sample where the kernel is some 213 — so this is
    /// generous to the tail rather than measured, and exists only so the figure does not reach 100 %
    /// with a step still to run.
    /// </summary>
    private const double ResampleShare = 0.95;

    private static readonly Lock Gate = new();
    private static readonly List<(string Key, ArbitraryWaveformTable Table)> Cache = [];

    /// <summary>
    /// The table for <paramref name="settings"/> at <paramref name="targetRateHz"/>, read from disk
    /// the first time and from the cache after.
    /// </summary>
    /// <param name="projectFilePath">
    /// The open project, which a <b>relative</b> stored path is resolved against — see
    /// <see cref="ArbitraryPath"/>. Null where no project is open, which leaves a relative path as
    /// it stands and lets the refusal below name it.
    /// </param>
    /// <param name="onProgress">
    /// How far the <i>build</i> has got, 0 to 1, called as each chunk lands. Not called at all for
    /// a cache hit, which is what lets the caller show a label only where there is really a wait —
    /// see <see cref="StimulusPreparation"/>. It may be called from several threads, since the
    /// resampling is spread over cores.
    /// </param>
    /// <exception cref="WaveFileException">The file is missing, unreadable, or not one this can play.</exception>
    public static ArbitraryWaveformTable Load(
        ArbitrarySettings settings, double targetRateHz, string? projectFilePath = null,
        Action<double>? onProgress = null)
    {
        ArgumentNullException.ThrowIfNull(settings);

        if (string.IsNullOrWhiteSpace(settings.Path))
            throw new WaveFileException("No file is chosen.");
        if (!(targetRateHz > 0.0))
            throw new WaveFileException($"The analyzer's sample rate is {targetRateHz} Hz.");

        string resolved = ArbitraryPath.ForLoading(settings.Path, projectFilePath);

        var info = new FileInfo(resolved);
        if (!info.Exists)
        {
            // Both forms where they differ: the stored path is what the measurement holds and what
            // a user would go and correct, and the resolved one is where it was actually looked for.
            throw new WaveFileException(
                resolved == settings.Path
                    ? $"The file is no longer there: {settings.Path}"
                    : $"The file is no longer there: {settings.Path} (looked in {resolved})");
        }

        // The write time and the length are in the key so a file edited in place is re-read. A path
        // alone would serve a stale table for the life of the process, which on a bench where the
        // waveform is being iterated on is exactly the wrong answer.
        string key = string.Join(
            '|', info.FullName, info.LastWriteTimeUtc.Ticks, info.Length, settings.Channel, targetRateHz);

        lock (Gate)
        {
            int at = Cache.FindIndex(e => e.Key == key);
            if (at >= 0)
            {
                var hit = Cache[at];
                Cache.RemoveAt(at);
                Cache.Add(hit);
                return hit.Table;
            }
        }

        // Only as much of the file as can be played is decoded. The cap is the loop's own limit
        // expressed at the file's end of the resampling, which is exactly MaxFrames / target — so
        // nothing that would be thrown away a step later is ever turned into samples.
        // Before the read, not after: decoding a 47 MB file is itself a second or two, and a
        // caller that only hears about this once the resampling starts shows nothing for that
        // whole time -- which is exactly the wait that was reported.
        onProgress?.Invoke(0.0);

        var built = Build(
            WaveFileReader.Read(resolved, maxSeconds: (MaxFrames + 1.0) / targetRateHz),
            settings.Channel,
            targetRateHz,
            onProgress: onProgress);

        lock (Gate)
        {
            Cache.RemoveAll(e => e.Key == key);
            Cache.Add((key, built));
            Evict();
        }

        return built;
    }

    /// <summary>Throws away every cached table. For tests, and for a bench that wants a re-read.</summary>
    public static void ClearCache()
    {
        lock (Gate)
            Cache.Clear();
    }

    /// <summary>
    /// Least recently used out until both bounds hold, never taking the newest — which is the entry
    /// the caller is about to play.
    /// </summary>
    private static void Evict()
    {
        while (Cache.Count > CacheSize)
            Cache.RemoveAt(0);

        long bytes = Cache.Sum(e => (long)e.Table.Samples.Length * sizeof(float));
        while (Cache.Count > 1 && bytes > CacheBudgetBytes)
        {
            bytes -= (long)Cache[0].Table.Samples.Length * sizeof(float);
            Cache.RemoveAt(0);
        }
    }

    /// <summary>
    /// One channel of a file, resampled and normalised. Separate from <see cref="Load"/> so the
    /// arithmetic can be tested without a file on disk.
    /// </summary>
    /// <param name="file">What the reader made of the <c>.wav</c>.</param>
    /// <param name="channel">Which channel of it to play.</param>
    /// <param name="targetRateHz">The rate the generator will run at.</param>
    /// <param name="maxFrames">
    /// The longest loop to build, <see cref="MaxFrames"/> in the app. A parameter so the truncation
    /// can be tested without building a 230 MB table.
    /// </param>
    /// <param name="onProgress">See <see cref="Load"/>. Null does no reporting and costs nothing.</param>
    public static ArbitraryWaveformTable Build(
        WaveFileContents file, ArbitraryChannel channel, double targetRateHz, int maxFrames = MaxFrames,
        Action<double>? onProgress = null)
    {
        ArgumentNullException.ThrowIfNull(file);
        if (maxFrames < 2)
            throw new ArgumentOutOfRangeException(nameof(maxFrames));
        if (!(targetRateHz > 0.0))
            throw new WaveFileException($"The analyzer's sample rate is {targetRateHz} Hz.");

        double[] mono = TakeChannel(file, channel);
        if (mono.Length < 2)
            throw new WaveFileException("The file holds no audio.");

        // The loop's period is rounded to a whole frame, so it is off the file's true length by at
        // most half a source sample. That is the same quantisation PeriodicWave makes and for the
        // same reason: a period that is not a whole number of frames is not periodic in the sampled
        // domain at all.
        double ratio = file.SampleRateHz / targetRateHz;
        long wanted = (long)Math.Round(mono.Length / ratio);
        if (wanted < 2)
        {
            throw new WaveFileException(
                $"At {targetRateHz / 1000:0.###} kHz the file is {wanted} frames long — too short to play.");
        }

        // Truncation, where it happens, is applied to the *source*: the loop then wraps at the cut
        // rather than at the file's end, which is what makes the joint the resampler's business in
        // the ordinary way instead of a special case.
        int frames = (int)Math.Min(wanted, maxFrames);
        int sourceFrames = frames < wanted
            ? (int)Math.Max(2, Math.Min(mono.Length, Math.Round(frames * ratio)))
            : mono.Length;

        // A length rather than Array.Resize: resizing allocates a second array and copies the whole
        // of it, which on the file this limit exists for is another 138 MB and a large-object
        // collection — to throw samples away.
        BuildSamples(
            mono,
            sourceFrames,
            file.SampleRateHz,
            targetRateHz,
            frames,
            onProgress,
            out float[] samples,
            out double peakOfUnitRms);

        return new ArbitraryWaveformTable(
            samples,
            peakOfUnitRms,
            targetRateHz,
            sourceFrames,
            file.SampleRateHz,
            // What the file holds, not what was decoded: the reader may already have stopped short
            // of the end, and a truncation reported as the length it was cut to says nothing.
            Math.Max(file.FramesInFile, sourceFrames));
    }

    /// <summary>
    /// The channel to play, as doubles.
    ///
    /// <para><see cref="ArbitraryChannel.Right"/> falls back to the first channel on a mono file
    /// rather than refusing: a stereo setting left behind when the file was swapped must not stop
    /// the new one playing, and there is no second channel to be wrong about.</para>
    /// </summary>
    private static double[] TakeChannel(WaveFileContents file, ArbitraryChannel channel)
    {
        int channels = Math.Max(1, file.ChannelCount);
        int frames = file.Samples.Length / channels;
        var mono = new double[frames];

        if (channel == ArbitraryChannel.Mix && channels > 1)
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

        int take = channel == ArbitraryChannel.Right && channels > 1 ? 1 : 0;
        for (int i = 0; i < frames; i++)
            mono[i] = file.Samples[(i * channels) + take];

        return mono;
    }

    /// <summary>
    /// Onto the analyzer's grid and to unit rms, in <b>one pass</b> over the output.
    ///
    /// <para><b>Circularly</b>, through <see cref="Resampler.Decimate"/>'s own circular mode: the
    /// kernel reaches a few hundred samples either side of each output sample, and at the ends of a
    /// buffer it has nothing to reach into — which is right for a record and wrong for a loop,
    /// where the samples before the first really are the ones after the last. Left alone it puts an
    /// artefact at the joint once per period, a click that is ours rather than the file's. What is
    /// left there is the file's own step from its last sample to its first, which is the file's to
    /// fix, and is sometimes the point.</para>
    ///
    /// <para><b>One pass, because the alternative is three large arrays.</b> This used to pad a
    /// copy of the source, resample into a buffer wider than the output and copy the middle out,
    /// then convert: four arrays of which three were the size of the output or bigger — 460 MB
    /// apiece at the five-minute limit, every one of them on the large object heap, at a stimulus
    /// change. Now the resampling writes chunks of a rented scratch, each chunk is converted to
    /// float as it lands, and the only array the size of the output is the one handed back. The
    /// statistics are accumulated in the same pass, so the second pass over the data is the scaling
    /// and nothing else.</para>
    ///
    /// <para>rms rather than peak, because the level means an rms for every other kind here — so
    /// two files at one setting deliver the same power into the same load, and swapping one for the
    /// other does not change how hard the DUT is driven. The peak that falls out is the file's own
    /// crest factor, which the output range reads: it is the one stimulus whose crest is measured
    /// rather than assumed.</para>
    ///
    /// <para>Digital silence is refused here rather than divided by: a file of zeros would
    /// otherwise normalise to NaN and play as a silent stimulus that reports a level.</para>
    /// </summary>
    private static void BuildSamples(
        double[] mono,
        int monoFrames,
        double sourceRateHz,
        double targetRateHz,
        int frames,
        Action<double>? onProgress,
        out float[] samples,
        out double peakOfUnitRms)
    {
        samples = new float[frames];
        double sumSquares = 0.0;
        double peak = 0.0;

        if (Math.Abs(sourceRateHz - targetRateHz) < 1e-9)
        {
            // Nothing to resample: the file is already on the analyzer's grid, and frames is its
            // own length. Worth knowing on a bench — a file already at the analyzer's rate loads
            // in the time it takes to read, where one that has to be resampled does not.
            for (int i = 0; i < frames; i++)
            {
                double v = mono[i];
                sumSquares += v * v;
                peak = Math.Max(peak, Math.Abs(v));
                samples[i] = (float)v;
            }
        }
        else
        {
            int chunk = Math.Min(ResampleChunkFrames, frames);
            int chunks = (frames + chunk - 1) / chunk;
            float[] destination = samples;

            // One slot per chunk rather than one running total, so the partial sums are added back
            // in *chunk order* whatever order the chunks were computed in. Floating-point addition
            // is not associative, so combining them as they land would make the table — and the
            // crest factor the output range is chosen from — depend on thread scheduling: the same
            // file would not quite give the same answer twice.
            var squaresOf = new double[chunks];
            var peakOf = new double[chunks];

            // Counted rather than derived from the index, because the chunks may land in any
            // order: what a reader wants to know is how much is done, not which piece just was.
            int completed = 0;

            void Fill(int index)
            {
                int start = index * chunk;
                int count = Math.Min(chunk, frames - start);
                double[] scratch = ArrayPool<double>.Shared.Rent(count);
                try
                {
                    Resampler.Decimate(
                        mono.AsSpan(0, monoFrames),
                        sourceRateHz,
                        targetRateHz,
                        scratch.AsSpan(0, count),
                        firstOutputIndex: start,
                        circular: true);

                    double squares = 0.0;
                    double localPeak = 0.0;
                    for (int i = 0; i < count; i++)
                    {
                        double v = scratch[i];
                        squares += v * v;
                        localPeak = Math.Max(localPeak, Math.Abs(v));
                        destination[start + i] = (float)v;
                    }

                    squaresOf[index] = squares;
                    peakOf[index] = localPeak;
                }
                finally
                {
                    ArrayPool<double>.Shared.Return(scratch);
                }

                // The scaling pass below is the remaining fraction: it is one multiply per sample
                // against the kernel's ~213, so reporting the resampling as the whole of the work
                // would sit at 100 % through a step that is a per cent of it.
                onProgress?.Invoke(ResampleShare * Interlocked.Increment(ref completed) / chunks);
            }

            if (chunks < ParallelChunkThreshold)
            {
                for (int index = 0; index < chunks; index++)
                    Fill(index);
            }
            else
            {
                // A chunk depends on nothing but the source, so they are independent — which is
                // what makes this worth doing at all, and it only became available when the pass
                // was broken into chunks. It is the difference between a five-minute loop being
                // usable and not: the kernel is ~213 taps, so the whole build is some 12 G
                // multiply-accumulates.
                //
                // Bounded below the core count on purpose: this runs on the thread that configures
                // the generator, which can be reached while a stream is running, and saturating the
                // pool there is this project's documented cause of dropped sound-card chunks. Two
                // cores are left — one for the acquisition and one for everything else.
                var options = new ParallelOptions
                {
                    MaxDegreeOfParallelism = Math.Max(1, Environment.ProcessorCount - 2),
                };

                Parallel.For(0, chunks, options, Fill);
            }

            for (int index = 0; index < chunks; index++)
            {
                sumSquares += squaresOf[index];
                peak = Math.Max(peak, peakOf[index]);
            }
        }

        onProgress?.Invoke(ResampleShare);

        double rms = Math.Sqrt(sumSquares / frames);
        if (!(rms > 0.0) || !double.IsFinite(rms))
            throw new WaveFileException("The file is digital silence — there is nothing to play.");

        for (int i = 0; i < frames; i++)
            samples[i] = (float)(samples[i] / rms);

        onProgress?.Invoke(1.0);
        peakOfUnitRms = peak / rms;
    }
}
