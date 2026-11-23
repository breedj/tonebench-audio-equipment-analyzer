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
        double sampleRateHz)
    {
        ArgumentNullException.ThrowIfNull(spec);

        if (spec.Bypassed)
            return (1.0, 0.0);

        if (spec.Kind is FilterKind.Response or FilterKind.Convolution)
        {
            var taps = Kernel(spec, sampleRateHz);
            return taps.Length == 0 ? (1.0, 0.0) : FirStage.TransferAt(taps, freqHz, sampleRateHz);
        }

        return Biquad.TransferAt(Biquad.Sections(spec, sampleRateHz), freqHz, sampleRateHz);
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
