namespace Tonebench.Dsp;

/// <summary>
/// The stateful form of a patch: the one thing every caller that may be handed either a cascade or
/// a wired graph uses, so neither has to ask which it got.
///
/// <para><b>A cascade goes straight through to one <see cref="BiquadCascade"/>.</b> That is not an
/// optimisation but the guarantee: a linear chain's arithmetic is the same operation in the same
/// order as the day before the canvas existed, so every figure already measured through one — and
/// every one stored in a <c>params_json</c> — still means what it said. The graph path exists
/// beside it and is reached only by a patch that has wires.</para>
///
/// <para><b>A graph is realised node by node in topological order, with one cascade and one value
/// per node.</b> Each sample: every node takes the sum of what arrives at it — the input sample
/// where a wire comes from the source, otherwise the predecessor's output for this sample — and
/// hands on its own cascade's answer. That is what a signal-flow graph is, and it is why there is
/// no Sum block: a junction sums. The cost is one cascade step per node per sample, against one per
/// section for a chain of the same length, which is the same work.</para>
///
/// <para>A <b>bypassed</b> node holds an empty cascade, so it passes its input through at no cost
/// rather than being skipped by every reader in turn — which is also what keeps bypassing a node in
/// the middle of a line from breaking the line.</para>
/// </summary>
public sealed class FilterGraphProcessor
{
    /// <summary>The cascade, where this is a cascade. Null for a graph.</summary>
    private readonly BiquadCascade? _linear;

    private readonly BiquadCascade[] _nodes;

    /// <summary>Node indices, every node after everything that feeds it.</summary>
    private readonly int[] _order;

    /// <summary>
    /// Per node, where its input comes from: <see cref="FilterChainSpec.Terminal"/> for the source,
    /// otherwise another node's index.
    ///
    /// <para>Precomputed rather than scanned out of the edge list per sample, which at 192 kS/s is
    /// the difference between a handful of adds and a scan of every wire per node per sample.</para>
    /// </summary>
    private readonly int[][] _nodeInputs;

    private readonly int[] _sinkInputs;
    private readonly bool _sinkWired;

    /// <summary>Each node's output for the sample being processed.</summary>
    private readonly double[] _values;

    private FilterGraphProcessor(BiquadCascade linear, long settlingFrames)
    {
        _linear = linear;
        _nodes = [];
        _order = [];
        _nodeInputs = [];
        _sinkInputs = [];
        _values = [];
        SettlingFrames = settlingFrames;
    }

    private FilterGraphProcessor(
        BiquadCascade[] nodes,
        int[] order,
        int[][] nodeInputs,
        int[] sinkInputs,
        bool sinkWired,
        long settlingFrames)
    {
        _nodes = nodes;
        _order = order;
        _nodeInputs = nodeInputs;
        _sinkInputs = sinkInputs;
        _sinkWired = sinkWired;
        _values = new double[nodes.Length];
        SettlingFrames = settlingFrames;
    }

    /// <summary>
    /// How many frames this patch's impulse response takes to fall to about −140 dB, from its
    /// slowest pole anywhere in it.
    ///
    /// <para>The same rule <see cref="Biquad.SettlingFrames"/> applies to a cascade, one level up —
    /// and for a cascade it is the <i>same number</i>, since the slowest pole among every section
    /// is the slowest pole among every block.</para>
    /// </summary>
    public long SettlingFrames { get; }

    /// <summary>
    /// A processor for this patch at this rate, or <b>null where there is nothing to do</b> — which
    /// is the gate every caller already had and is what keeps an unfiltered session from allocating
    /// anything at all.
    ///
    /// <para>Null for a patch whose wires form a <b>loop</b> too, which is the same answer
    /// <see cref="FilterChainSpec.TransferAt"/> gives one: a loop has no response these sections can
    /// realise, so the two agree that it is unity and the endpoint's own
    /// <see cref="FilterChainSpec.Validate"/> is what stops one being sent in the first
    /// place.</para>
    /// </summary>
    public static FilterGraphProcessor? For(FilterChainSpec? spec, double sampleRateHz)
    {
        if (spec is null || spec.IsEmpty)
            return null;

        if (!spec.IsGraph)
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
        var nodes = new BiquadCascade[n];
        long settling = 0;
        for (int i = 0; i < n; i++)
        {
            var sections = Biquad.Sections(spec.Blocks[i], sampleRateHz);
            nodes[i] = new BiquadCascade(sections);
            long own = Biquad.SettlingFrames(sections);
            settling = own == long.MaxValue ? long.MaxValue : Math.Max(settling, own);
        }

        var inputs = new List<int>[n];
        for (int i = 0; i < n; i++)
            inputs[i] = [];
        var sink = new List<int>();
        bool sinkWired = false;

        foreach (var edge in spec.Edges!)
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

        var nodeInputs = new int[n][];
        for (int i = 0; i < n; i++)
            nodeInputs[i] = [.. inputs[i]];

        return new FilterGraphProcessor(
            nodes, order, nodeInputs, [.. sink], sinkWired, settling);
    }

    /// <summary>
    /// Clears every node's state, so the next sample is filtered as if nothing had come before.
    ///
    /// <para>What every flush has to call. A cascade carrying state from before a stimulus change
    /// puts the <i>old</i> signal's ringing at the front of the new record — the same class of
    /// fault the capture delay exists for, arriving from inside the filter rather than from the
    /// DUT — which is why a flush both resets this and books
    /// <see cref="SettlingFrames"/> of discard.</para>
    /// </summary>
    public void Reset()
    {
        _linear?.Reset();
        foreach (var node in _nodes)
            node.Reset();
        Array.Clear(_values);
    }

    /// <summary>A block, in place.</summary>
    public void Process(Span<double> samples)
    {
        if (_linear is not null)
        {
            _linear.Process(samples);
            return;
        }

        for (int i = 0; i < samples.Length; i++)
            samples[i] = ProcessSample(samples[i]);
    }

    /// <summary>One sample through the whole patch.</summary>
    public double ProcessSample(double sample)
    {
        if (_linear is not null)
            return _linear.Process(sample);

        foreach (int node in _order)
        {
            double x = 0.0;
            foreach (int from in _nodeInputs[node])
                x += from == FilterChainSpec.Terminal ? sample : _values[from];
            _values[node] = _nodes[node].Process(x);
        }

        // Nothing wired to the sink is pass-through, never silence — the same answer
        // FilterChainSpec.TransferAt gives, so the curve and the filter agree about a patch whose
        // last wire has just been deleted.
        if (!_sinkWired)
            return sample;

        double y = 0.0;
        foreach (int from in _sinkInputs)
            y += from == FilterChainSpec.Terminal ? sample : _values[from];
        return y;
    }

    /// <summary>
    /// Filters one period of a periodic signal <b>circularly</b>, through either form: the answer
    /// is what the patch would be producing if that period had been repeating for ever.
    ///
    /// <para>A cascade is handed to <see cref="BiquadCascade.FilterPeriodic"/> unchanged, which is
    /// what keeps a linear chain's filtered table identical to the day before the canvas existed.
    /// A graph runs the same way — warm-up laps thrown away for the state they leave behind, then
    /// one output lap over the same samples with every node settled.</para>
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

        if (spec is not null && !spec.IsGraph)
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
        int laps = (int)Math.Clamp(wanted, 1, maxLaps);

        for (int lap = 0; lap < laps; lap++)
        {
            for (int i = 0; i < period.Length; i++)
                processor.ProcessSample(period[i]);
        }

        for (int i = 0; i < period.Length; i++)
            period[i] = processor.ProcessSample(period[i]);
    }
}
