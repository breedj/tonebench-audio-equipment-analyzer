namespace Tonebench.Device;

/// <summary>
/// Which stimuli repeat over a whole number of frames, and how many.
///
/// <para><b>One definition, because two things now depend on the same answer.</b> The scope's
/// stimulus trigger needs it — that trigger fires on the generator's own repeat, which is the one
/// trigger no bench scope has — and so does the generator's filter, which can only pre-filter a
/// stimulus it can filter <i>circularly</i>. Those are the same question, and a second copy of the
/// answer would be a filter that pre-filtered something the trigger thinks is not periodic, or the
/// reverse: a stimulus whose loop joint clicks once per repeat because one of the two was wrong
/// about its length.</para>
///
/// <para><b>A plain tone is deliberately absent</b>, which is the rule worth keeping in mind before
/// adding one: its period is <c>fs / f</c>, a whole number of frames only for frequencies nobody
/// types, and rounding it would walk the stimulus sideways a fraction of a sample per cycle. A tone
/// does not need either feature anyway — it has a clean crossing for the edge trigger, and the
/// filter handles it in closed form, which is exact rather than merely good.</para>
///
/// <para><b>A pass-through has no period and never will</b>, which is the one kind here whose
/// absence is structural rather than a property of its settings: its samples are live audio from the
/// analyzer's own input, so there is no repeat to find and nothing to pre-filter circularly. It is
/// filtered on the way through instead, once, on the real signal — see
/// <c>StimulusFilter.ApplyChannel</c>, which hands a pass-through channel back untouched for exactly
/// that reason, and <c>PassthroughSource</c>, which does the filtering.</para>
///
/// <para><b>Noise is two cases and only one of them repeats.</b> A periodic sequence carries
/// <see cref="WhiteNoiseSettings.PeriodFrames"/> and is set by the runners that build their own
/// configuration — the impedance measurement's pink noise. Noise staged from a panel carries a
/// level and no period, so it is the continuous kind and genuinely has no repeat.</para>
/// </summary>
public static class StimulusPeriod
{
    /// <summary>
    /// This channel's repeat in frames, or null where the stimulus does not repeat over a whole
    /// number of them.
    ///
    /// <para>An arbitrary waveform answers from its loaded table, because its period <i>is</i> the
    /// resampled table's own length and nothing else can know it. A caller holding an unloaded
    /// arbitrary channel gets null and has to load the file itself to do better — which is what
    /// <c>OscilloscopeRequest</c> does, since it runs inside a validation that has to name the file
    /// in its refusal.</para>
    /// </summary>
    public static long? Frames(ChannelGeneratorConfig? channel, double sampleRateHz)
    {
        if (channel is null || sampleRateHz <= 0.0)
            return null;

        if (PeriodicWave.IsWaveKind(channel.Kind))
        {
            int frames = PeriodicWave.PeriodFrames(channel.Wave?.FrequencyHz ?? 0.0, sampleRateHz);
            return frames > 1 ? frames : null;
        }

        return channel.Kind switch
        {
            GeneratorKind.Arbitrary => channel.Arbitrary?.Table is { Frames: > 1 } table ? table.Frames : null,
            GeneratorKind.EchoChirp when channel.Chirp is { RepeatFrames: > 1 } chirp => chirp.RepeatFrames,
            GeneratorKind.PinkNoise or GeneratorKind.WhiteNoise when channel.Noise is { PeriodFrames: > 1 } noise =>
                noise.PeriodFrames,
            GeneratorKind.ToneBurst when channel.Burst is not null =>
                ToneBurst.BurstPeriodFrames(channel.Burst, sampleRateHz) is > 1 and var burst ? burst : null,
            _ => null,
        };
    }

    /// <summary>
    /// One period of this channel's stimulus, in volts, from frame 0 — or null where it does not
    /// repeat or is longer than <paramref name="maxFrames"/>.
    ///
    /// <para><b>Through the device's own waveform synthesis, not a second copy of it.</b> What the
    /// App layer needs in order to pre-filter a stimulus is exactly what the DAC would have been
    /// handed, and a second implementation of the chirp phase, the pulse's width quantisation or
    /// the burst's gate would be a filtered stimulus that is not the stimulus. This is the one
    /// narrow door that exists so the filter can be built outside this assembly while the formula
    /// stays inside it.</para>
    ///
    /// <para>Every kind that answers a period here is a pure function of the frame index — the
    /// waves and the burst by modulo, the chirp by modulo, periodic noise from its own table, an
    /// arbitrary waveform from its loaded one — so one period from frame 0 is the whole signal, and
    /// the <c>Random</c> this constructs is unreachable. The one kind that is <i>not</i> a pure
    /// function of the index is continuous noise, which is also the one kind with no period:
    /// those are the same fact, which is why one check covers both.</para>
    ///
    /// <para>Any <see cref="ChannelGeneratorConfig.FilteredTable"/> already on the channel is
    /// ignored, so filtering twice is not possible: what is synthesized is always the stimulus
    /// itself.</para>
    /// </summary>
    /// <param name="maxFrames">
    /// A bound on the work and the memory. Generous — a chirp's longest repeat is the largest FFT
    /// size — and a stimulus past it answers null so the caller can refuse with a message rather
    /// than allocating hundreds of megabytes inside a configure.
    /// </param>
    public static double[]? Synthesize(
        ChannelGeneratorConfig? channel,
        double sampleRateHz,
        int maxFrames = 8 * 1024 * 1024)
    {
        if (channel is null)
            return null;

        long? period = Frames(channel, sampleRateHz);
        if (period is not { } frames || frames < 1 || frames > maxFrames)
            return null;

        var waveform = new Hardware.Qa40xGeneratorWaveform(new Random(0), sampleRateHz);
        var source = channel with { FilteredTable = null };
        var samples = new double[frames];
        for (long i = 0; i < frames; i++)
            samples[i] = waveform.ComputeSample(source, i);

        return samples;
    }

    /// <summary>
    /// Whether this kind's filtered form is a <i>closed form</i> rather than a table: a sum of
    /// sinusoids, or a constant, each of which a filter scales and shifts exactly without a sample
    /// being computed.
    ///
    /// <para>Separate from <see cref="Frames"/> because the two answers do not partition the kinds
    /// the same way: a plain tone has no whole-frame period and yet is the <em>easiest</em> thing
    /// there is to filter, while a chirp has a period and no closed form at all.</para>
    /// </summary>
    public static bool HasClosedFormFilter(GeneratorKind kind) => kind switch
    {
        GeneratorKind.Tones or GeneratorKind.Multitone or GeneratorKind.DcLevel => true,
        _ => false,
    };
}
