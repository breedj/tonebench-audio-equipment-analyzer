namespace Tonebench.Dsp;

/// <summary>
/// The stateful form of a patch: the one thing every caller that may be handed either a cascade or
/// a wired graph uses, so neither has to ask which it got.
///
/// <para><b>A cascade of biquads goes straight through to one <see cref="BiquadCascade"/>.</b> That
/// is not an optimisation but the guarantee: a linear chain's arithmetic is the same operation in
/// the same order as the day before the canvas existed, so every figure already measured through
/// one — and every one stored in a <c>params_json</c> — still means what it said. The general path
/// exists beside it and is reached by a patch that has wires, or by a chain that holds a block
/// which is not a cascade at all.</para>
///
/// <para><b>A graph is realised node by node in topological order, a BLOCK at a time.</b> Each
/// node's input block is the sum of what arrives at it — the input block where a wire comes from
/// the source, otherwise the predecessor's output block — and its stage filters that. Block rather
/// than sample by sample, and that is what made a convolution possible at all: an FFT-based stage
/// cannot answer one sample at a time without first buffering a block, and that buffering is
/// latency, which on one node of a patch misaligns it from every branch beside it. It costs the
/// biquads nothing: running a whole block through one node and then the next is the same arithmetic
/// in the same order, since each node's state depends only on its own input sequence.</para>
///
/// <para>A <b>bypassed</b> node has no stage and copies its input through, so it does not break the
/// line it sits in.</para>
/// </summary>
public sealed class FilterGraphProcessor
{
    /// <summary>
    /// The most frames <see cref="FilterPeriodic"/> will warm a patch up over, whatever the
    /// period's length.
    ///
    /// <para>Generous rather than tight, because the work is proportional to it and it is paid once
    /// per stimulus change rather than per sample: a million frames is about 10 ms here, and it
    /// covers the longest settling a legal patch can ask for — a 100 ms delay at 384 kS/s is 38400
    /// frames, a FIR's longest kernel 8192, and a very high-Q notch some hundreds of thousands.
    /// What it bounds is the pathological case that a lap count used to bound.</para>
    /// </summary>
    public const long MaxWarmupFrames = 1_000_000;

    /// <summary>The cascade, where this is a cascade of biquads. Null for anything else.</summary>
    private readonly BiquadCascade? _linear;

    private readonly IFilterStage?[] _stages;

    /// <summary>Node indices, every node after everything that feeds it.</summary>
    private readonly int[] _order;

    /// <summary>
    /// Per node, where its input comes from: <see cref="FilterChainSpec.Terminal"/> for the source,
    /// otherwise another node's index.
    /// </summary>
    private readonly int[][] _nodeInputs;

    private readonly int[] _sinkInputs;
    private readonly bool _sinkWired;

    /// <summary>Each node's output for the block being processed, and the sink's own sum.</summary>
    private double[][] _outputs;
    private double[] _sum;

    private FilterGraphProcessor(BiquadCascade linear, long settlingFrames)
    {
        _linear = linear;
        _stages = [];
        _order = [];
        _nodeInputs = [];
        _sinkInputs = [];
        _outputs = [];
        _sum = [];
        SettlingFrames = settlingFrames;
    }

    private FilterGraphProcessor(
        IFilterStage?[] stages,
        int[] order,
        int[][] nodeInputs,
        int[] sinkInputs,
        bool sinkWired,
        long settlingFrames)
    {
        _stages = stages;
        _order = order;
        _nodeInputs = nodeInputs;
        _sinkInputs = sinkInputs;
        _sinkWired = sinkWired;
        _outputs = new double[stages.Length][];
        for (int i = 0; i < stages.Length; i++)
            _outputs[i] = [];
        _sum = [];
        SettlingFrames = settlingFrames;
    }

    /// <summary>
    /// How many frames this patch's impulse response takes to fall to about −140 dB, from the
    /// slowest node in it.
    ///
    /// <para>The same rule <see cref="Biquad.SettlingFrames"/> applies to a cascade, one level up —
    /// and for a cascade of biquads it is the <i>same number</i>, since the slowest pole among
    /// every section is the slowest pole among every block. A FIR's is exact rather than estimated:
    /// an impulse response that is <c>taps</c> long is over after <c>taps − 1</c> samples.</para>
    /// </summary>
    public long SettlingFrames { get; }

    /// <summary>
    /// A processor for this patch at this rate, or <b>null where there is nothing to do</b> — which
    /// is the gate every caller already had and is what keeps an unfiltered session from allocating
    /// anything at all.
    ///
    /// <para>Null for a patch whose wires form a <b>loop</b> too, which is the same answer
    /// <see cref="FilterChainSpec.TransferAt"/> gives one: a loop has no response these stages can
    /// realise, so the two agree that it is unity and the endpoint's own
    /// <see cref="FilterChainSpec.Validate"/> is what stops one being sent in the first
    /// place.</para>
    /// </summary>
    public static FilterGraphProcessor? For(FilterChainSpec? spec, double sampleRateHz)
    {
        if (spec is null || spec.IsEmpty)
            return null;

        if (spec.IsCascade)
        {
            var sections = spec.Sections(sampleRateHz);
            return sections.Length == 0
                ? null
                : new FilterGraphProcessor(new BiquadCascade(sections), Biquad.SettlingFrames(sections));
        }

        int[]? order = spec.TopologicalOrder();
        if (order is null)
            return null;

        int n = spec.Blocks.Count;
        var stages = new IFilterStage?[n];
        long settling = 0;
        for (int i = 0; i < n; i++)
        {
            var stage = FilterStage.For(spec.Blocks[i], sampleRateHz);
            stages[i] = stage;
            if (stage is null)
                continue;

            settling = stage.SettlingFrames == long.MaxValue
                ? long.MaxValue
                : Math.Max(settling, stage.SettlingFrames);
        }

        var inputs = new List<int>[n];
        for (int i = 0; i < n; i++)
            inputs[i] = [];
        var sink = new List<int>();
        bool sinkWired = false;

        foreach (var edge in Wires(spec))
        {
            bool fromOk = edge.From == FilterChainSpec.Terminal || (edge.From >= 0 && edge.From < n);
            if (!fromOk)
                continue;

            if (edge.To == FilterChainSpec.Terminal)
            {
                sinkWired = true;
                sink.Add(edge.From);
            }
            else if (edge.To >= 0 && edge.To < n)
            {
                inputs[edge.To].Add(edge.From);
            }
        }

        // A patch with every stage bypassed is NOT answered null here, and that is deliberate: it
        // is a filter that does nothing rather than no filter, so it still walks. Reading it as
        // "nothing to do" needs a test for whether the signal reaches the sink exactly once AND
        // from the source -- and a cheaper test that skipped the second half would call a sink fed
        // only by an orphan a pass-through where TransferAt calls it silence, which is the one
        // thing the curve and the filter may not disagree about.
        var nodeInputs = new int[n][];
        for (int i = 0; i < n; i++)
            nodeInputs[i] = [.. inputs[i]];

        return new FilterGraphProcessor(
            stages, order, nodeInputs, [.. sink], sinkWired, settling);
    }

    /// <summary>The wires, which for a chain with no wiring of its own are the line it is.</summary>
    private static IEnumerable<FilterEdge> Wires(FilterChainSpec spec)
    {
        if (spec.Edges is not null)
            return spec.Edges;

        var line = new List<FilterEdge>(spec.Blocks.Count + 1);
        for (int i = 0; i < spec.Blocks.Count; i++)
            line.Add(new FilterEdge(i == 0 ? FilterChainSpec.Terminal : i - 1, i));
        line.Add(new FilterEdge(spec.Blocks.Count - 1, FilterChainSpec.Terminal));
        return line;
    }

    /// <summary>
    /// Clears every node's state, so the next sample is filtered as if nothing had come before.
    ///
    /// <para>What every flush has to call. A stage carrying state from before a stimulus change
    /// puts the <i>old</i> signal's ringing at the front of the new record — the same class of
    /// fault the capture delay exists for, arriving from inside the filter rather than from the
    /// DUT — which is why a flush both resets this and books <see cref="SettlingFrames"/> of
    /// discard.</para>
    /// </summary>
    public void Reset()
    {
        _linear?.Reset();
        foreach (var stage in _stages)
            stage?.Reset();
    }

    /// <summary>A block, in place.</summary>
    public void Process(Span<double> samples)
    {
        if (_linear is not null)
        {
            _linear.Process(samples);
            return;
        }

        if (samples.Length == 0)
            return;

        EnsureBuffers(samples.Length);

        foreach (int node in _order)
        {
            var buffer = _outputs[node].AsSpan(0, samples.Length);
            Gather(_nodeInputs[node], samples, buffer);
            _stages[node]?.Process(buffer, buffer);
        }

        // Nothing wired to the sink is pass-through, never silence -- the same answer
        // FilterChainSpec.TransferAt gives, so the curve and the filter agree about a patch whose
        // last wire has just been deleted.
        if (!_sinkWired)
            return;

        var sum = _sum.AsSpan(0, samples.Length);
        Gather(_sinkInputs, samples, sum);
        sum.CopyTo(samples);
    }

    /// <summary>
    /// Sums what arrives from <paramref name="from"/> into <paramref name="into"/>, which it
    /// overwrites. The source's own block is <paramref name="samples"/>.
    /// </summary>
    private void Gather(int[] from, ReadOnlySpan<double> samples, Span<double> into)
    {
        if (from.Length == 0)
        {
            into.Clear();
            return;
        }

        var first = from[0] == FilterChainSpec.Terminal
            ? samples
            : _outputs[from[0]].AsSpan(0, into.Length);
        first.CopyTo(into);

        for (int i = 1; i < from.Length; i++)
        {
            var next = from[i] == FilterChainSpec.Terminal
                ? samples
                : _outputs[from[i]].AsSpan(0, into.Length);
            for (int j = 0; j < into.Length; j++)
                into[j] += next[j];
        }
    }

    private void EnsureBuffers(int length)
    {
        if (_sum.Length < length)
            _sum = new double[length];

        for (int i = 0; i < _outputs.Length; i++)
        {
            if (_outputs[i].Length < length)
                _outputs[i] = new double[length];
        }
    }

    /// <summary>
    /// Filters one period of a periodic signal <b>circularly</b>, through either form: the answer
    /// is what the patch would be producing if that period had been repeating for ever.
    ///
    /// <para>A cascade of biquads is handed to <see cref="BiquadCascade.FilterPeriodic"/> unchanged,
    /// which is what keeps a linear chain's filtered table identical to the day before the canvas
    /// existed. Anything else runs the same way — warm-up laps thrown away for the state they leave
    /// behind, then one output lap over the same samples with every node settled.</para>
    ///
    /// <para>See <see cref="BiquadCascade.FilterPeriodic"/> for why this is circular and where the
    /// lap count comes from; both are the same reasoning, and <paramref name="maxLaps"/> bounds the
    /// work the same way.</para>
    /// </summary>
    public static void FilterPeriodic(
        FilterChainSpec? spec,
        double sampleRateHz,
        Span<double> period,
        int maxLaps = 64)
    {
        if (period.Length == 0)
            return;

        if (spec is not null && spec.IsCascade)
        {
            if (spec.IsEmpty)
                return;
            BiquadCascade.FilterPeriodic(period, spec.Sections(sampleRateHz), maxLaps);
            return;
        }

        var processor = For(spec, sampleRateHz);
        if (processor is null)
            return;

        long settling = processor.SettlingFrames;
        long wanted = settling == long.MaxValue
            ? maxLaps
            : (settling + period.Length - 1) / period.Length;

        // The cap is on the FRAMES warmed rather than on the laps, and that is what a delay block
        // forced. A biquad's settling is an exponential decay to a soft target, so a short warm-up
        // leaves a small error; a DELAY's is a hard length, so a short one leaves literal zeros in
        // the ring and therefore in the table. 64 laps of a 20 kHz square is 640 frames against a
        // 100 ms delay's 19200, which would have come back five sixths silent -- so the bound has
        // to mean the same thing at every period, which a lap count cannot. The work is
        // proportional to the frames either way, which is why this is not more expensive: it is
        // the same arithmetic spread over more, shorter laps.
        long capFrames = Math.Max((long)maxLaps * period.Length, MaxWarmupFrames);
        long capLaps = Math.Max(1L, capFrames / period.Length);
        int laps = (int)Math.Clamp(wanted, 1L, Math.Min(capLaps, int.MaxValue));

        // Every lap has to see the SAME samples, so the period is kept and copied in each time --
        // the warm-up laps are only ever for the state they leave behind.
        var original = period.ToArray();
        var lap = new double[period.Length];
        for (int i = 0; i < laps; i++)
        {
            original.CopyTo(lap, 0);
            processor.Process(lap);
        }

        original.CopyTo(lap, 0);
        processor.Process(lap);
        lap.CopyTo(period);
    }
}
