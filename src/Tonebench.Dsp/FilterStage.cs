using System.Numerics;
using Tonebench.Dsp.Fft;

namespace Tonebench.Dsp;

/// <summary>
/// One node of a patch in the time domain: something that filters a block of samples and carries
/// whatever state that needs.
///
/// <para><b>Block in, the same number of samples out, no latency.</b> That is the one property the
/// graph walk rests on: a node's output block must be the filtered version of <i>this</i> input
/// block, or two branches that rejoin would be summing two different moments. A convolution meets
/// it — overlap-save computes output for samples it has already consumed, so the only thing it
/// needs is history, not a delay — and a biquad cascade meets it trivially.</para>
///
/// <para>Block-oriented rather than per-sample, which is what made a convolution possible at all:
/// an FFT-based stage cannot answer one sample at a time without buffering a block first, and that
/// buffering <i>is</i> latency. It also costs nothing for the biquads, since running a whole block
/// through one node and then the next is the same arithmetic in the same order as interleaving them
/// — each node's state depends only on its own input sequence.</para>
/// </summary>
public interface IFilterStage
{
    /// <summary>
    /// Filters <paramref name="input"/> into <paramref name="output"/>, which must be the same
    /// length. The two may be the same span.
    /// </summary>
    void Process(ReadOnlySpan<double> input, Span<double> output);

    /// <summary>Clears the state, so the next sample is filtered as if nothing had come before.</summary>
    void Reset();

    /// <summary>
    /// How many frames this stage's impulse response takes to fall to about −140 dB — what a flush
    /// adds to its own discard.
    /// </summary>
    long SettlingFrames { get; }
}

/// <summary>A cascade of biquad sections. The stage every kind but the two FIR ones is.</summary>
public sealed class BiquadStage : IFilterStage
{
    private readonly BiquadCascade _cascade;

    public BiquadStage(ReadOnlySpan<BiquadSection> sections)
    {
        _cascade = new BiquadCascade(sections);
        SettlingFrames = Biquad.SettlingFrames(sections);
    }

    public long SettlingFrames { get; }

    public void Process(ReadOnlySpan<double> input, Span<double> output)
    {
        for (int i = 0; i < input.Length; i++)
            output[i] = _cascade.Process(input[i]);
    }

    public void Reset() => _cascade.Reset();
}

/// <summary>
/// A finite impulse response, convolved with the signal by <b>overlap-save</b>.
///
/// <para><b>Why not a direct convolution.</b> A 4096-tap kernel at 192 kS/s on two channels is
/// about 1.6 Gmac/s, which is most of a core and is the reason this was deferred when the rest of
/// the filter path was built. Overlap-save does the same job with two transforms and a multiply per
/// block: at the QA403's own 4096-frame blocks that is roughly <b>two samples of transform per
/// output sample</b> rather than four thousand multiplies.</para>
///
/// <para><b>Zero latency, which is not the same as zero history.</b> The output for a sample needs
/// the <c>taps − 1</c> samples before it, so this keeps that many and nothing else: every block
/// handed in comes straight back filtered. A buffering scheme that waited for a fixed segment
/// before answering would be a delay, and a delay on one node of a patch misaligns it from every
/// branch beside it — which is a sum of two different moments, and reads as a comb rather than as
/// a mistake.</para>
///
/// <para><b>The transform size follows the block, and its kernel spectrum is cached per size.</b>
/// A device delivers blocks of one length almost always, so after the first block there is one
/// entry; a second size costs one transform of the kernel. The cost of a <i>small</i> block against
/// a long kernel is the one thing this shape cannot avoid — 512 frames through 4096 taps transforms
/// 8192 points to produce 512 outputs — and the answer to that is a partitioned convolution, which
/// is a great deal more machinery for a case this analyzer does not have.</para>
/// </summary>
public sealed class FirStage : IFilterStage
{
    private readonly double[] _taps;
    private readonly double[] _history;
    private readonly IFftBackend _fft = new FftFlatBackend();

    /// <summary>The kernel's spectrum at each transform size it has been asked for.</summary>
    private readonly Dictionary<int, Complex[]> _kernelSpectra = [];

    private double[] _work = [];
    private Complex[] _spectrum = [];

    public FirStage(ReadOnlySpan<double> taps)
    {
        _taps = taps.ToArray();
        _history = new double[Math.Max(_taps.Length - 1, 0)];
        SettlingFrames = Math.Max(_taps.Length - 1, 0);
    }

    public int TapCount => _taps.Length;

    public long SettlingFrames { get; }

    public void Reset() => Array.Clear(_history);

    public void Process(ReadOnlySpan<double> input, Span<double> output)
    {
        if (_taps.Length == 0)
        {
            input.CopyTo(output);
            return;
        }

        if (_taps.Length == 1)
        {
            double gain = _taps[0];
            for (int i = 0; i < input.Length; i++)
                output[i] = input[i] * gain;
            return;
        }

        int overlap = _taps.Length - 1;
        int size = TransformSize(input.Length + overlap);
        var kernel = KernelSpectrumAt(size);

        EnsureScratch(size);
        var work = _work.AsSpan(0, size);

        // The window the transform sees: what we kept, then the block, then zeros. The zeros are
        // what make the circular convolution a linear one over the part we take out.
        work.Clear();
        _history.AsSpan(0, overlap).CopyTo(work);
        input.CopyTo(work[overlap..]);

        // Before the transform, because the graph walk hands the SAME span in and out: by the time
        // the output is written the input is gone, and a tail read then would be this block's
        // answer rather than this block's signal.
        RememberTail(input, overlap);

        var spectrum = _spectrum.AsSpan(0, (size / 2) + 1);
        _fft.Forward(work, spectrum);
        for (int i = 0; i < spectrum.Length; i++)
            spectrum[i] *= kernel[i];
        _fft.Inverse(spectrum, work);

        // The first `overlap` samples are the wrapped part and are discarded -- that is the "save"
        // in overlap-save, and it is why the history has to be exactly taps - 1 long.
        work.Slice(overlap, input.Length).CopyTo(output);
    }

    /// <summary>
    /// The last <paramref name="overlap"/> samples handed in, which the next block needs.
    ///
    /// <para>Taken from the input rather than from the window above, because the window is
    /// overwritten by the inverse transform — and because a block shorter than the overlap has to
    /// slide what is already there rather than replace it, which is the case a sound card with
    /// small buffers and a long kernel produces on every block.</para>
    /// </summary>
    private void RememberTail(ReadOnlySpan<double> input, int overlap)
    {
        if (input.Length >= overlap)
        {
            input[^overlap..].CopyTo(_history);
        }
        else
        {
            var kept = _history.AsSpan(0, overlap);
            kept[input.Length..].CopyTo(kept);
            input.CopyTo(kept[(overlap - input.Length)..]);
        }
    }

    private void EnsureScratch(int size)
    {
        if (_work.Length < size)
            _work = new double[size];
        if (_spectrum.Length < (size / 2) + 1)
            _spectrum = new Complex[(size / 2) + 1];
    }

    private Complex[] KernelSpectrumAt(int size)
    {
        if (_kernelSpectra.TryGetValue(size, out var cached))
            return cached;

        var padded = new double[size];
        _taps.AsSpan().CopyTo(padded);
        var spectrum = new Complex[(size / 2) + 1];
        _fft.Forward(padded, spectrum);
        _kernelSpectra[size] = spectrum;
        return spectrum;
    }

    private static int TransformSize(int wanted)
    {
        int size = 64;
        while (size < wanted)
            size *= 2;
        return size;
    }

    /// <summary>
    /// The kernel's response at one frequency: <c>Σ h[n] e^{-jωn}</c>.
    ///
    /// <para>Evaluated directly rather than from a transform, because the editor asks for it at a
    /// few hundred log-spaced columns rather than at linear bins — and because interpolating a long
    /// kernel's <i>phase</i> between grid points is not possible at all: 4096 taps at 48 kS/s is
    /// 85 ms, which at 10 kHz is eight hundred turns.</para>
    /// </summary>
    public static (double Re, double Im) TransferAt(
        ReadOnlySpan<double> taps,
        double freqHz,
        double sampleRateHz)
    {
        double w = 2.0 * Math.PI * freqHz / sampleRateHz;
        double re = 0.0;
        double im = 0.0;
        for (int n = 0; n < taps.Length; n++)
        {
            double angle = w * n;
            re += taps[n] * Math.Cos(angle);
            im -= taps[n] * Math.Sin(angle);
        }

        return (re, im);
    }
}

/// <summary>
/// A pure delay: a ring of past samples read at a fractional offset.
///
/// <para><b>Not a <see cref="FirStage"/>, and that is the whole reason this kind exists.</b> A FIR
/// that delays is a kernel as long as the delay — 12 ms at 192 kS/s is 2304 taps — and overlap-save
/// would then transform 32768 points per block to produce it, where a ring and a 32-tap
/// interpolator do the same thing for nothing. Its response is closed form as well
/// (<see cref="TransferAt"/>), so the editor draws it at 32 terms a column instead of two
/// thousand.</para>
///
/// <para><b>The delay is whole samples plus, where there is room for it, a fraction — and the one
/// limitation is at the short end.</b> Any windowed-sinc interpolator is centred, so its weights
/// reach <see cref="FractionalDelay.Taps"/> samples <i>ahead</i> of the point being read: a total
/// delay shorter than that cannot carry a fraction without the kernel reaching into the future.
/// So below <see cref="FractionalDelay.Taps"/> samples — 83 µs at 192 kS/s, 333 µs at 48 — the
/// delay is <b>rounded to the nearest whole sample</b>, which is at most half a sample of error
/// (2.6 µs, i.e. 19° of phase at 20 kHz at the top rate). Above it the delay is exact to a
/// thousandth of a sample.</para>
///
/// <para><b>What is realised is reported rather than hidden</b> —
/// <see cref="RealisedSeconds"/> — which is this project's own rule for a setting the hardware
/// quantises: a hard-switched square's frequency is rewritten to the one the DAC will play rather
/// than the one that was asked for, so the Gen tile and the scope's trigger name the same figure.
/// Here the editor's curve is drawn from the realised delay too, so the quantisation is visible on
/// the chart instead of being a discrepancy between it and the filter.</para>
///
/// <para><b>Why it is bounded.</b> <see cref="MaxDelaySeconds"/> is 100 ms, which is 38400 frames
/// at 384 kS/s — one array of about 300 kB per node per channel. The same reasoning
/// <see cref="ConvolutionSettings.MaxTapsLimit"/> carries: this is for aligning a reference leg,
/// for a reflection or a comb, and for giving the group-delay reading a known figure. It is not a
/// reverb, and past about this length the honest answer is a different feature.</para>
/// </summary>
public sealed class DelayStage : IFilterStage
{
    /// <summary>
    /// The longest delay this will realise. See the type's own remarks for why it is here.
    ///
    /// <para>100 ms is 1.7 times the lowest period a 20 Hz measurement works with and about thirty
    /// times the longest reflection the simulator's loudspeaker model has, so nothing this analyzer
    /// measures wants more.</para>
    /// </summary>
    public const double MaxDelaySeconds = 0.1;

    /// <summary>What a kernel costs at the fast end, below which a fraction cannot be carried.</summary>
    private readonly double[] _kernel;

    /// <summary>Whole samples the ring delays by, ahead of the kernel's own delay.</summary>
    private readonly int _ringSamples;

    /// <summary>How many past input samples an output sample can reach.</summary>
    private readonly int _need;

    private readonly double[] _history;
    private double[] _work = [];

    public DelayStage(double delaySeconds, double sampleRateHz)
    {
        (_ringSamples, _kernel, RealisedSeconds) = Resolve(delaySeconds, sampleRateHz);
        _need = _ringSamples + _kernel.Length - 1;
        _history = new double[_need];
        SettlingFrames = _need;
    }

    /// <summary>
    /// The delay this stage really applies, in seconds — the figure the panel prints and the
    /// response is drawn from, which is not the figure that was asked for below
    /// <see cref="FractionalDelay.Taps"/> samples.
    /// </summary>
    public double RealisedSeconds { get; }

    /// <summary>Exact rather than estimated: after this many samples the ring holds only signal.</summary>
    public long SettlingFrames { get; }

    public void Reset() => Array.Clear(_history);

    public void Process(ReadOnlySpan<double> input, Span<double> output)
    {
        if (_need == 0)
        {
            input.CopyTo(output);
            return;
        }

        int size = _need + input.Length;
        if (_work.Length < size)
            _work = new double[size];

        var work = _work.AsSpan(0, size);
        _history.CopyTo(work);
        input.CopyTo(work[_need..]);

        // Before the output is written, because the graph walk hands the SAME span in and out: by
        // then the input is gone, and a tail read afterwards would be this block's answer rather
        // than this block's signal. FirStage keeps its history for the same reason at the same
        // point.
        work[^_need..].CopyTo(_history);

        if (_kernel.Length == 1)
        {
            // A whole-sample delay is a copy, not a convolution -- which is what keeps the
            // commonest setting exact in the last bits rather than a sum that should come to it.
            work.Slice(_need - _ringSamples, input.Length).CopyTo(output);
            return;
        }

        for (int i = 0; i < input.Length; i++)
        {
            double sum = 0.0;
            int at = _need + i - _ringSamples;
            for (int k = 0; k < _kernel.Length; k++)
                sum += _kernel[k] * work[at - k];
            output[i] = sum;
        }
    }

    /// <summary>
    /// What a delay of this length comes to: the ring's whole samples, the interpolating kernel,
    /// and the delay the two together really apply.
    ///
    /// <para>The one place the short-end rule above is decided, so
    /// <see cref="TransferAt(double, double, double)"/> and <see cref="Process"/> cannot disagree
    /// about what is being applied.</para>
    /// </summary>
    private static (int RingSamples, double[] Kernel, double RealisedSeconds) Resolve(
        double delaySeconds,
        double sampleRateHz)
    {
        if (!double.IsFinite(delaySeconds) || delaySeconds <= 0.0 || !(sampleRateHz > 0.0))
            return (0, [1.0], 0.0);

        double samples = Math.Min(delaySeconds, MaxDelaySeconds) * sampleRateHz;

        // Below the kernel's own half-length there is nowhere to centre it, so the delay is whole
        // samples. Rounded rather than floored: half a sample either way beats always being early.
        if (samples < FractionalDelay.Taps)
        {
            int rounded = (int)Math.Round(samples);
            return (rounded, [1.0], rounded / sampleRateHz);
        }

        int whole = (int)Math.Floor(samples);
        double fraction = samples - whole;
        var kernel = FractionalDelay.Kernel(fraction);

        // Kernel() answers a single tap for a fraction at either end of its range, and at the TOP
        // end that tap is one sample later than `whole` -- so the two have to move together or a
        // delay of 20.9999 samples would be realised as 20.
        if (kernel.Length == 1)
        {
            int rounded = (int)Math.Round(samples);
            return (rounded, kernel, rounded / sampleRateHz);
        }

        return (
            whole - FractionalDelay.Taps + 1,
            kernel,
            (whole + fraction) / sampleRateHz);
    }

    /// <summary>
    /// What a delay of this length does to a steady sinusoid, as a complex number.
    ///
    /// <para>The ring is <c>e^{-jωr}</c> exactly, and the kernel is its own 32-term sum — so this
    /// is the <b>realised</b> response rather than the ideal <c>e^{-jωτ}</c>, which is what makes
    /// the editor's curve the filter: it shows the short end's rounding and the kernel's own droop
    /// near Nyquist instead of claiming a flat magnitude the stage does not quite have.</para>
    /// </summary>
    public static (double Re, double Im) TransferAt(
        double delaySeconds,
        double freqHz,
        double sampleRateHz) =>
        TransferFunction(delaySeconds, sampleRateHz)(freqHz);

    /// <summary>
    /// <see cref="TransferAt(double, double, double)"/> with the kernel resolved once, for a caller
    /// that asks at many frequencies — the same arithmetic, so the same numbers.
    /// </summary>
    public static Func<double, (double Re, double Im)> TransferFunction(double delaySeconds, double sampleRateHz)
    {
        var (ring, kernel, _) = Resolve(delaySeconds, sampleRateHz);
        return freqHz => TransferAt(ring, kernel, freqHz, sampleRateHz);
    }

    private static (double Re, double Im) TransferAt(
        int ring,
        double[] kernel,
        double freqHz,
        double sampleRateHz)
    {
        double w = 2.0 * Math.PI * freqHz / sampleRateHz;

        double kr = 0.0;
        double ki = 0.0;
        for (int k = 0; k < kernel.Length; k++)
        {
            double angle = w * k;
            kr += kernel[k] * Math.Cos(angle);
            ki -= kernel[k] * Math.Sin(angle);
        }

        double rr = Math.Cos(w * ring);
        double ri = -Math.Sin(w * ring);
        return ((rr * kr) - (ri * ki), (rr * ki) + (ri * kr));
    }

    /// <summary>The delay this length comes to at this rate, for a reader. See <see cref="RealisedSeconds"/>.</summary>
    public static double RealisedSecondsFor(double delaySeconds, double sampleRateHz) =>
        Resolve(delaySeconds, sampleRateHz).RealisedSeconds;
}

/// <summary>
/// One block to the thing that filters for it, and one block to its own response.
///
/// <para>The seam every kind passes through, so a reader of a patch never asks what kind a node is:
/// a biquad kind comes back a <see cref="BiquadStage"/> over the sections
/// <see cref="Biquad.Sections"/> designs, and <see cref="FilterKind.Response"/> comes back a
/// <see cref="FirStage"/> over the kernel <see cref="FirDesign"/> builds.</para>
///
/// <para><b>A FIR kernel is designed here rather than cached on the block</b>, which is a decision
/// about where staleness can live. A design is one inverse transform of twice the tap count —
/// tens of microseconds — and the paths that ask for one ask tens of times per configure, never per
/// sample: <see cref="For"/> is called once when a processor is built, and
/// <see cref="TransferAt"/> once per tone. Caching it on the record would buy that back and add a
/// field that can disagree with the points beside it, which is the fault this project has paid for
/// in two other places.</para>
/// </summary>
public static class FilterStage
{
    /// <summary>
    /// The stage this block is at this rate, or <b>null where it does nothing</b> — which is what
    /// every caller gates on, and is what keeps an unfiltered session from allocating anything.
    /// </summary>
    public static IFilterStage? For(FilterBlockSpec spec, double sampleRateHz)
    {
        ArgumentNullException.ThrowIfNull(spec);

        if (spec.Bypassed)
            return null;

        if (spec.Kind is FilterKind.Response or FilterKind.Convolution)
        {
            var taps = Kernel(spec, sampleRateHz);
            return taps.Length == 0 ? null : new FirStage(taps);
        }

        if (spec.Kind == FilterKind.Delay)
        {
            // Null where the delay rounds to nothing, which is the gate every caller already has:
            // a stage that copied its input through would allocate a ring and cost a block copy to
            // do what no stage at all does for free.
            var delay = new DelayStage(spec.DelaySeconds, sampleRateHz);
            return delay.SettlingFrames == 0 ? null : delay;
        }

        var sections = Biquad.Sections(spec, sampleRateHz);
        return sections.Length == 0 ? null : new BiquadStage(sections);
    }

    /// <summary>
    /// What this block does to a steady sinusoid at one frequency, as a complex number.
    ///
    /// <para>A bypassed block is 1, as is one whose settings this rate cannot realise — the same
    /// answer <see cref="Biquad.Sections"/> gives by coming back empty, and the reason
    /// <c>StimulusFilter</c> refuses an unrealisable corner before it gets this far rather than
    /// letting a block sit in the patch doing nothing.</para>
    /// </summary>
    public static (double Re, double Im) TransferAt(
        FilterBlockSpec spec,
        double freqHz,
        double sampleRateHz) =>
        TransferFunction(spec, sampleRateHz)(freqHz);

    /// <summary>
    /// <see cref="TransferAt(FilterBlockSpec, double, double)"/> with the design done once — the
    /// sections, the FIR kernel or the delay's interpolator — for a caller that asks at many
    /// frequencies. The same arithmetic, so the same numbers to the last bit.
    ///
    /// <para><b>Why it exists.</b> <see cref="FilterChainSpec.PeakGainDb"/> evaluates a patch at
    /// some 250 frequencies, and every one of those used to design every block again: a response
    /// block is an inverse transform of twice its tap count, so a pass-through's range derivation
    /// was 250 FIR designs per generator write. Measured 2026-12-02.</para>
    /// </summary>
    public static Func<double, (double Re, double Im)> TransferFunction(FilterBlockSpec spec, double sampleRateHz)
    {
        ArgumentNullException.ThrowIfNull(spec);

        if (spec.Bypassed)
            return static _ => (1.0, 0.0);

        if (spec.Kind is FilterKind.Response or FilterKind.Convolution)
        {
            var taps = Kernel(spec, sampleRateHz);
            return taps.Length == 0
                ? static _ => (1.0, 0.0)
                : freqHz => FirStage.TransferAt(taps, freqHz, sampleRateHz);
        }

        if (spec.Kind == FilterKind.Delay)
            return DelayStage.TransferFunction(spec.DelaySeconds, sampleRateHz);

        var sections = Biquad.Sections(spec, sampleRateHz);
        return freqHz => Biquad.TransferAt(sections, freqHz, sampleRateHz);
    }

    /// <summary>
    /// The kernel a convolved block comes to, or nothing.
    ///
    /// <para>The two convolved kinds reach their taps in opposite directions and that asymmetry is
    /// the whole difference between them. A <see cref="FilterKind.Response"/> block is
    /// <b>designed</b> here, from the points and this rate, because the design is one inverse
    /// transform and nothing about it can go stale. A <see cref="FilterKind.Convolution"/> block is
    /// <b>handed</b> its taps, because designing one means reading a file — which this assembly
    /// does not do, and which can fail in ways somebody has to be told about.</para>
    /// </summary>
    public static double[] Kernel(FilterBlockSpec spec, double sampleRateHz)
    {
        ArgumentNullException.ThrowIfNull(spec);

        if (spec.Kind == FilterKind.Convolution)
            return spec.Convolution?.Taps ?? [];

        if (spec.Kind != FilterKind.Response || spec.Response is not { Points.Count: > 0 } response)
            return [];

        return FirDesign.LinearPhase(response.Points, response.ResolvedTaps, sampleRateHz);
    }
}
