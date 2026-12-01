namespace Tonebench.Device.Hardware;

/// <summary>
/// Per-sample TX (DAC) waveform synthesis for a <see cref="ChannelGeneratorConfig"/>, in the same
/// peak-volts convention <see cref="Qa40xCalibration.VoltsToRaw"/> expects.
///
/// Deliberately independent from <c>Simulation.SignalSynthesizer</c> rather than reusing it:
/// that class's tone computation adds a DUT-simulation-only fake harmonic stack
/// (<c>SimulatedSignalProfile.HarmonicsEnabled</c>/<c>HarmonicDbc</c>) meant to make the
/// *simulated device's own analog stage* look realistic — real hardware must output exactly the
/// configured tones/comb/noise/chirp and nothing else, or every measurement taken against it
/// would be measuring software-added distortion instead of the DUT's. The actually-reusable
/// subset turns out small enough to re-derive standalone: <see cref="GeneratorKind.Tones"/> and
/// <see cref="GeneratorKind.Multitone"/> both reduce to "sum the configured tones" — see
/// <see cref="ChannelGeneratorConfig.Tones"/>'s own doc comment: it already holds the *effective*
/// list for both kinds (the derived comb, in the multitone case). The chirp phase formula is the
/// one piece of real math shared with the simulator, re-derived here rather than exposed
/// cross-namespace, to keep this file fully decoupled from <c>Simulation</c>. The 1/f shaping the
/// pink kind needs is the exception: it is a filter rather than a formula, so both implementations
/// hold an instance of <see cref="PinkNoiseShaper"/> instead of a copy of its coefficients. <c>Tonebench.Dsp.ExponentialChirp</c> holds a third copy —
/// the one the frequency-response analysis builds its reference spectrum from — and
/// <c>Tonebench.App.Tests.Services.ChirpFormulaAgreementTests</c> pins all three together sample for
/// sample. That test is not optional: a drift between the played sweep and the reference it is
/// deconvolved against does not fail loudly, it quietly reports the drift as DUT response.
/// </summary>
internal sealed class Qa40xGeneratorWaveform(Random random, double sampleRateHz)
{
    /// <summary>Matches <c>Simulation.SignalSynthesizer.EchoChirpFadeSeconds</c> and <c>Tonebench.Dsp.ExponentialChirp.DefaultFadeSeconds</c> — raised-cosine fade at each sweep-wrap boundary.</summary>
    private const double EchoChirpFadeSeconds = 0.005;

    /// <summary>
    /// One 1/f shaper per generator channel, indexed by the <c>channelIndex</c> argument.
    ///
    /// <para><b>Per channel, not one shared.</b> A single filter fed alternately from the two
    /// channels would see each channel's samples at half the rate its poles were designed for, and
    /// would hand back an interleaving of two half-rate streams rather than two pink ones — a
    /// spectrum that is neither channel's, and correlated between them.</para>
    ///
    /// <para>The two nevertheless produce <i>identical</i> audio from identical settings, because
    /// their input is <see cref="PinkNoiseShaper.WhiteAt"/> — see there for why a stimulus channel
    /// and its reference cannot be independent draws.</para>
    /// </summary>
    private readonly PinkNoiseShaper[] _pink =
        [new PinkNoiseShaper(sampleRateHz), new PinkNoiseShaper(sampleRateHz)];

    /// <summary>
    /// This channel's generator output at <paramref name="frameIndex"/> frames into the stream, in volts.
    ///
    /// <para>The frame index rather than a time in seconds, because
    /// <see cref="EchoChirpSettings.RepeatFrames"/> is a frame count and the whole
    /// frequency-response measurement depends on the wrap landing on exactly that frame. Deriving
    /// the frame back out of a <c>double</c> time would be one rounding away from a period that is
    /// off by a sample, which puts a slow drifting ripple on every measured trace.</para>
    /// </summary>
    /// <param name="channelIndex">
    /// Which generator channel this is: 0 = left, 1 = right. Only the stateful kinds read it, to keep
    /// their streams apart (see the pink shapers above); it defaults, so the deterministic kinds can
    /// still be asked for a sample without naming a channel.
    /// </param>
    public double ComputeSample(ChannelGeneratorConfig channel, long frameIndex, int channelIndex = 0)
    {
        if (!channel.Enabled)
            return 0.0;

        // A filtered stimulus is played from its own table, before the kind is looked at: the
        // chain was applied once, offline, to one period, and the kind underneath is left intact so
        // everything that reads it -- status, the stimulus trigger, the Gen tile -- goes on
        // answering what the stimulus is. See FilteredStimulusTable.
        if (channel.FilteredTable is { } filtered)
            return FilteredStimulus.Sample(filtered, frameIndex);

        double t = frameIndex / sampleRateHz;

        return channel.Kind switch
        {
            GeneratorKind.Off => 0.0,
            GeneratorKind.Tones => SumTones(channel.Tones, t),
            GeneratorKind.Multitone => SumTones(channel.Tones, t),
            GeneratorKind.WhiteNoise => ComputeWhiteNoise(channel.Noise),
            GeneratorKind.PinkNoise => ComputePinkNoise(channel.Noise, channelIndex, frameIndex),
            GeneratorKind.EchoChirp => ComputeEchoChirp(channel.Chirp, frameIndex),

            // Shared with the simulator rather than re-derived here, unlike the chirp: the period
            // quantisation and the per-shape peak are arithmetic a second copy could get subtly
            // wrong, and a simulator at a different level or a different frequency than the
            // hardware is a DUT that behaves differently under --simulate.
            GeneratorKind.Square or GeneratorKind.Triangle
                or GeneratorKind.Sawtooth or GeneratorKind.Pulse =>
                PeriodicWave.Sample(channel.Kind, channel.Wave, frameIndex, sampleRateHz),

            // Shared for the same reason, and with the same consequence if it were not: the gate
            // counts whole carrier cycles, so a simulator that quantised the carrier differently
            // would open its gate at a different place in the waveform.
            GeneratorKind.ToneBurst => ToneBurst.Sample(channel.Burst, frameIndex, sampleRateHz),

            // No arithmetic to share: a level is the level. Note nothing here stops a device whose
            // output is AC-coupled being asked for one -- see IAnalyzerDevice.MinStimulusFrequencyHz,
            // which is what says the stimulus will not survive the coupling, and the panel, which
            // says so where a user can act on it.
            GeneratorKind.DcLevel => channel.Dc?.Volts ?? 0.0,

            // A modulo and a multiply: everything that could be got wrong about a file happens
            // once, in the App layer, where it can be reported to somebody who can act on it.
            GeneratorKind.Arbitrary => ArbitraryWave.Sample(channel.Arbitrary, frameIndex),

            // Silence on purpose, and spelled out rather than left to the default arm: a
            // pass-through's samples are not a function of the frame index, so there is nothing for
            // this method to compute -- the caller fills them from
            // IAnalyzerDevice.StimulusSource before it ever asks, and silence is the right answer
            // for a device that has no source attached (see IStimulusSource on underruns).
            GeneratorKind.Passthrough => 0.0,

            _ => 0.0,
        };
    }

    /// <summary>
    /// This channel's output for <paramref name="destination"/>.Length consecutive frames starting at
    /// <paramref name="startFrameIndex"/> — <b>the same values <see cref="ComputeSample"/> returns
    /// for each of them, to the last bit</b>, and what a transfer loop calls instead of it.
    ///
    /// <para><b>Why a second entry point.</b> <see cref="ComputeSample"/> is asked for one sample and
    /// so can hoist nothing: for a sum of tones it recomputed every tone's amplitude — a
    /// <c>Math.Pow</c> and a <c>Math.Sqrt</c> — and its angular frequency on every sample, for
    /// numbers that are constants of the configuration. Both devices call this from the loop that
    /// keeps the DAC fed, so that cost was time between one transfer completing and the next being
    /// submitted. Measured on one 512-frame chunk with both channels playing, at 192 kHz, where a
    /// chunk lasts 2667 µs: the default 60-tone multitone took <b>1327 µs</b>, 144 tones
    /// <b>3261 µs</b> and 288 tones <b>6709 µs</b> — so at 12 tones per octave the pump could not
    /// build a chunk in the time the DAC took to play one, fell behind real time, and lost audio in
    /// both directions (1388 of 1408 blocks arrived over 33 s on a QA403; 61 input overflows and 42
    /// output underflows in 30 s on a MOTU M4). With the constants taken once per call those three
    /// are <b>494, 1231 and 2467 µs</b>: 2.7 times less, and half that again where both channels
    /// play the same tones (<see cref="PlayTheSameTones"/>). See
    /// <c>docs/usb-streaming-review.md</c>, finding 1 — whose own figure for this, five times, came
    /// from a prototype that synthesized one channel and used it for both, and is corrected
    /// there.</para>
    ///
    /// <para><b>What this does not do is remove the limit.</b> What is left is one
    /// <c>Math.Cos</c> per tone per sample, about 4 ns each, so two channels of 288 different tones
    /// still take 92 % of a chunk at 192 kHz and a larger comb still cannot be played there. A loop
    /// that falls behind now says so — <c>TransferPumpDiagnostics.OverrunIterations</c> — which it
    /// did not before.</para>
    ///
    /// <para><b>Bit-identical, and that is a constraint rather than a happy accident.</b> The
    /// per-sample cosine is kept — it is most of what is left — and every product and sum is formed
    /// in the order <see cref="SumTones"/> forms it, so a THD or IMD stimulus is the exact sequence it
    /// was before and <c>StimulusPeriod</c>, the filtered tables and the simulator, which all still go
    /// through <see cref="ComputeSample"/>, agree with what is played.
    /// <c>Fill_MatchesComputeSampleBitForBit</c> pins it. A phasor recurrence would be another 3–4×
    /// faster for a large comb and is deliberately not used here: it is not bit-identical, and that
    /// trade has not been decided.</para>
    ///
    /// <para>Only the two tone kinds have anything to hoist. Every other kind is filled by asking
    /// <see cref="ComputeSample"/> per frame, in frame order — which is also what keeps a stateful
    /// kind (the continuous pink shaper) stepping exactly as it did.</para>
    ///
    /// <para>Not reentrant: the per-tone constants live in buffers this instance owns, so one
    /// instance serves one loop, as it always has for the pink shapers' sake.</para>
    /// </summary>
    public void Fill(ChannelGeneratorConfig channel, long startFrameIndex, Span<double> destination, int channelIndex = 0)
    {
        if (!channel.Enabled)
        {
            destination.Clear();
            return;
        }

        // The same order of tests as ComputeSample: a filtered stimulus plays its table whatever the
        // kind underneath says.
        if (TakesTheTonePath(channel))
        {
            FillTones(channel.Tones, startFrameIndex, destination);
            return;
        }

        for (int i = 0; i < destination.Length; i++)
            destination[i] = ComputeSample(channel, startFrameIndex + i, channelIndex);
    }

    /// <summary>
    /// Whether two channels would be filled with the very same samples by the tone path of
    /// <see cref="Fill"/> — both enabled, both a sum of tones with no filtered table, and the same
    /// tones in the same order. A caller that finds so fills one and copies it.
    ///
    /// <para>What is left after the hoisting is one cosine per tone per sample, and that cannot be
    /// made cheaper without changing a bit of the result; but computing it twice for two channels
    /// that are playing the same thing can simply not be done. Measured: the default 60-tone
    /// multitone on both channels, 494 µs per chunk synthesized twice against about half that
    /// synthesized once.</para>
    ///
    /// <para><b>Only the tone kinds, and that is not an omission.</b> White noise on two channels
    /// is two independent draws and has a test saying so; the continuous pink kind is one shaper per
    /// channel, each of which has to be stepped; and the rest are cheap enough not to matter. A sum
    /// of tones is a pure function of the frame index and the list, so two equal lists are one
    /// waveform by construction. Compared by content rather than by reference, so it does not
    /// depend on whether whoever built the configuration happened to hand both channels one
    /// list.</para>
    /// </summary>
    public static bool PlayTheSameTones(ChannelGeneratorConfig a, ChannelGeneratorConfig b)
    {
        if (!TakesTheTonePath(a) || !TakesTheTonePath(b))
            return false;

        var first = a.Tones;
        var second = b.Tones;
        if (ReferenceEquals(first, second))
            return true;
        if (first.Count != second.Count)
            return false;

        for (int i = 0; i < first.Count; i++)
        {
            if (first[i] != second[i])
                return false;
        }

        return true;
    }

    /// <summary>The one definition of which channels <see cref="FillTones"/> serves — read by <see cref="Fill"/> and by <see cref="PlayTheSameTones"/>, so the two cannot disagree.</summary>
    private static bool TakesTheTonePath(ChannelGeneratorConfig channel) =>
        channel.Enabled
        && channel.FilteredTable is null
        && channel.Kind is GeneratorKind.Tones or GeneratorKind.Multitone;

    private double[] _toneAmplitudes = [];
    private double[] _toneOmegas = [];
    private double[] _tonePhases = [];

    /// <summary>
    /// <see cref="SumTones"/> over a run of frames, with each tone's amplitude and angular frequency
    /// computed once for the run instead of once per sample.
    ///
    /// <para>Recomputed on every call rather than cached against the tone list: that costs one
    /// <c>Pow</c> per tone per chunk against 512 cosines per tone per chunk, and it means there is no
    /// cache to go stale when a configuration is replaced.</para>
    /// </summary>
    private void FillTones(IReadOnlyList<GeneratorTone> tones, long startFrameIndex, Span<double> destination)
    {
        int toneCount = tones.Count;
        if (_toneAmplitudes.Length < toneCount)
        {
            // Grows on the first chunk of a larger comb and never shrinks; the common stimuli are
            // one or two tones, so this is normally a single allocation for the life of the stream.
            _toneAmplitudes = new double[toneCount];
            _toneOmegas = new double[toneCount];
            _tonePhases = new double[toneCount];
        }

        double[] amplitudes = _toneAmplitudes;
        double[] omegas = _toneOmegas;
        double[] phases = _tonePhases;
        for (int i = 0; i < toneCount; i++)
        {
            var tone = tones[i];
            amplitudes[i] = PeakVolts(tone.AmplitudeDbv);

            // Grouped exactly as SumTones' own "2.0 * Math.PI * tone.FrequencyHz * t" evaluates,
            // i.e. ((2π)·f)·t — regrouping it is a different rounding and a different sample.
            omegas[i] = 2.0 * Math.PI * tone.FrequencyHz;
            phases[i] = tone.PhaseRad;
        }

        for (int frame = 0; frame < destination.Length; frame++)
        {
            double t = (startFrameIndex + frame) / sampleRateHz;
            double sum = 0.0;
            for (int i = 0; i < toneCount; i++)
                sum += amplitudes[i] * Math.Cos((omegas[i] * t) + phases[i]);

            destination[frame] = sum;
        }
    }

    /// <summary>Bare sum of cosines at each tone's own peak volts — no added harmonics (see type remarks).</summary>
    private static double SumTones(IReadOnlyList<GeneratorTone> tones, double t)
    {
        double sum = 0.0;
        for (int i = 0; i < tones.Count; i++)
        {
            var tone = tones[i];
            // The phase is zero for everything that composes a stimulus and non-zero only where
            // the generator's filter has shifted a tone -- see GeneratorTone.PhaseRad.
            sum += PeakVolts(tone.AmplitudeDbv) * Math.Cos((2.0 * Math.PI * tone.FrequencyHz * t) + tone.PhaseRad);
        }

        return sum;
    }

    /// <summary>Gaussian white noise at the configured broadband RMS (see <see cref="WhiteNoiseSettings.LevelDbv"/>'s own doc comment: a level, not a spectral density — sigma is the level itself).</summary>
    private double ComputeWhiteNoise(WhiteNoiseSettings? settings)
    {
        if (settings is null)
            return 0.0;

        double sigma = Math.Pow(10.0, settings.LevelDbv / 20.0);
        return sigma * NextGaussian();
    }

    /// <summary>
    /// The same noise shaped to 1/f, renormalised so <see cref="WhiteNoiseSettings.LevelDbv"/> still
    /// names the broadband RMS it names for white — which is exactly what
    /// <see cref="OutputRangeSelector.RequiredPeakVolts"/> assumes when it derives an output range
    /// from the configured level instead of from a measurement.
    /// </summary>
    private double ComputePinkNoise(WhiteNoiseSettings? settings, int channelIndex, long frameIndex)
    {
        if (settings is null)
            return 0.0;

        double sigma = Math.Pow(10.0, settings.LevelDbv / 20.0);

        // Periodic when a measurement asked for it: a pure function of the frame index, so both
        // channels play the same sequence and a re-primed queue rebuilds it. The filtered-white form
        // below is recursive and therefore cannot do either on its own -- it relies on being called
        // once per frame in order.
        if (settings.PeriodFrames > 1)
            return sigma * PeriodicNoise.For(settings.PeriodFrames, sampleRateHz, settings.CutoffHz, settings.Shape).Sample(frameIndex);

        var shaper = _pink[Math.Clamp(channelIndex, 0, _pink.Length - 1)];
        return sigma * shaper.NextStimulus(PinkNoiseShaper.WhiteAt(frameIndex));
    }

    /// <summary>Same closed-form exponential sweep as <c>Simulation.SignalSynthesizer.ComputeEchoChirp</c> — see that method's doc comment for the derivation.</summary>
    private double ComputeEchoChirp(EchoChirpSettings? settings, long frameIndex)
    {
        if (settings is null)
            return 0.0;

        double startHz = settings.StartFrequencyHz;
        double endHz = settings.EndFrequencyHz;
        if (startHz <= 0.0 || endHz <= startHz || settings.RepeatFrames < 1)
            return 0.0;

        // Integer modulo on the frame index, so the wrap lands on exactly the requested frame no
        // matter how long the stream has been running.
        long frameInPeriod = frameIndex % settings.RepeatFrames;
        if (frameInPeriod < 0)
            frameInPeriod += settings.RepeatFrames;

        double periodSeconds = settings.RepeatFrames / sampleRateHz;
        double tau = frameInPeriod / sampleRateHz;

        double k = Math.Log(endHz / startHz);
        double phase = 2.0 * Math.PI * startHz * periodSeconds / k
            * (Math.Exp(k * tau / periodSeconds) - 1.0);

        return PeakVolts(settings.AmplitudeDbv) * Math.Sin(phase) * EchoChirpFade(tau, periodSeconds);
    }

    private static double EchoChirpFade(double tau, double periodSeconds)
    {
        double fromEdge = Math.Min(tau, periodSeconds - tau);
        if (fromEdge >= EchoChirpFadeSeconds)
            return 1.0;

        return 0.5 * (1.0 - Math.Cos(Math.PI * fromEdge / EchoChirpFadeSeconds));
    }

    private static double PeakVolts(double dbv) => Math.Sqrt(2.0) * Math.Pow(10.0, dbv / 20.0);

    private double NextGaussian()
    {
        double u1 = 1.0 - random.NextDouble();
        double u2 = random.NextDouble();
        return Math.Sqrt(-2.0 * Math.Log(u1)) * Math.Cos(2.0 * Math.PI * u2);
    }
}
