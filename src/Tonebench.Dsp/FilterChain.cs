namespace Tonebench.Dsp;

/// <summary>
/// One wire of a patch, naming its two ends by <b>index into <see cref="FilterChainSpec.Blocks"/></b>
/// — or <see cref="FilterChainSpec.Terminal"/> at either end, which is the source where it is a
/// <see cref="From"/> and the sink where it is a <see cref="To"/>.
///
/// <para><b>By index rather than by an id on the block</b>, which is the decision that made the
/// canvas a change to this one record rather than to every record and reader below it: a block
/// needed no new field, so <see cref="FilterBlockSpec"/>, <see cref="Biquad.Sections"/>, the stored
/// shape and the agreement fixture are all untouched. The index <i>is</i> the node's identity in
/// this record; the editor's own numeric ids are its bookkeeping and are mapped to indices on the
/// way out, exactly as its lowercase kind names are mapped to the enum's.</para>
///
/// <para>One value stands for both terminals because an edge says which it meant by where it sits:
/// <c>(Terminal, 0)</c> is the source into the first block, <c>(2, Terminal)</c> is the third block
/// into the sink, and <c>(Terminal, Terminal)</c> is a legal wire straight across — the dry half of
/// a dry/wet blend.</para>
/// </summary>
public sealed record FilterEdge(int From, int To);

/// <summary>
/// Where a node sits on the canvas, parallel to <see cref="FilterChainSpec.Blocks"/> by index.
///
/// <para>Stored, because a patch that rearranged itself on reload would be broken — and kept apart
/// from the block it positions because it is the only thing here that no arithmetic reads. A null
/// layout, or one of the wrong length, means "lay it out", which is what every chain stored before
/// the canvas existed gets.</para>
/// </summary>
public sealed record FilterNodeLayout(double X, double Y);

/// <summary>
/// A patch of filter blocks: what the editor composes, what a measurement stores, and what is
/// applied.
///
/// <para><b>A list and a graph in one record, told apart by whether <see cref="Edges"/> is
/// null.</b> Null means the blocks are a cascade in list order — which is what every chain stored
/// before the canvas existed says, so there is no migration and a stored chain reads back to the
/// sample. Non-null means the blocks are nodes and the edges are the wiring, and an <i>empty</i>
/// list is a real state: a patch with nothing wired. One field with two meanings is the hazard
/// this project has paid for before (<c>ResolveDutyPercent</c>), so it is spelled out in
/// <see cref="IsGraph"/> and nowhere assumed.</para>
///
/// <para><b>A node's input is the sum of every wire arriving at it, and that is why there is no Sum
/// block.</b> Summing at a junction is what a signal-flow graph means, so a split is many wires out
/// of one output and a sum is many wires into one input — and every node stays a <i>filter</i>,
/// which is what keeps <see cref="FilterKind"/>, <see cref="FilterBlockSpec"/>,
/// <see cref="Biquad.Sections"/> and the editor's own block card exactly as they were. An explicit
/// Sum node would have had to be a node with no filter in it, and then every reader of a block
/// would have needed an arm for a kind that has no frequency. The cost is the one thing a reader
/// has to be told rather than shown: two parallel branches of unity <b>sum to +6 dB</b>, which is
/// arithmetic rather than a fault, and the response curve draws it the instant the second wire
/// lands.</para>
///
/// <para><b>Whether a patch is applied at all is the caller's.</b> This record says what the filter
/// <i>is</i>; every runner runs with one bypassed and restores it afterwards, the rule
/// <c>Weighting</c> already follows, because an output-referred level probe that read a filtered
/// level would drive the DUT harder than asked and a filtered chirp played against an unfiltered
/// reference would report the filter as DUT response.</para>
/// </summary>
/// <param name="Blocks">
/// The nodes. In order from the source where <paramref name="Edges"/> is null; in no particular
/// order where it is not, the wiring deciding the order instead. An empty list is unity.
/// </param>
/// <param name="Bypassed">
/// The whole patch switched out of the path while every block keeps its settings — the editor's
/// "Bypass all". Separate from a block's own <see cref="FilterBlockSpec.Bypassed"/> so the two can
/// be undone independently.
/// </param>
/// <param name="Edges">Null for a cascade in list order; otherwise the wiring.</param>
/// <param name="Layout">Where each node sits, or null to lay it out.</param>
/// <param name="SourceAt">
/// Where the source terminal sits, or <b>null to derive it</b> — outside the blocks’ own extent, at
/// their vertical middle, which is what every chain stored before 2026-11-24 gets and what a fresh
/// patch opens with.
///
/// <para>Stored from the day the terminals became draggable (asked for: "can the input and output
/// block also get handles to move / drag them"). The pair is two fields rather than two more
/// entries in <paramref name="Layout"/>, which is parallel to <paramref name="Blocks"/> by index
/// and whose length is checked against it: a terminal is not a block, and appending one would make
/// that check mean two different things.</para>
/// </param>
/// <param name="SinkAt">Where the sink terminal sits, on the same terms as <paramref name="SourceAt"/>.</param>
/// <param name="Name">
/// Which entry of the bench's filter library this patch was loaded from, or null for one
/// composed here. <b>Provenance only</b>: nothing re-resolves it, the blocks above are what
/// is applied, and an entry somebody has since renamed or deleted costs a stored measurement
/// nothing. See <c>NamedFilterChain</c>, which is where that rule and the reason for it live.
///
/// <para><b>It is not part of <see cref="Equals(FilterChainSpec)"/></b>, which the remarks
/// there explain at some length. Renaming a chain must not read as a different filter.</para>
/// </param>
public sealed record FilterChainSpec(
    IReadOnlyList<FilterBlockSpec> Blocks,
    bool Bypassed = false,
    IReadOnlyList<FilterEdge>? Edges = null,
    IReadOnlyList<FilterNodeLayout>? Layout = null,
    FilterNodeLayout? SourceAt = null,
    FilterNodeLayout? SinkAt = null,
    string? Name = null)
{
    /// <summary>
    /// The source at an edge's <see cref="FilterEdge.From"/>, and the sink at its
    /// <see cref="FilterEdge.To"/>.
    /// </summary>
    public const int Terminal = -1;

    /// <summary>
    /// How long a <see cref="Name"/> may be: long enough for a sentence fragment, short enough to
    /// render in a dropdown.
    ///
    /// <para>Here rather than on the library's own record because this is the layer that owns the
    /// field, and because both seams that carry a name have to agree about what a usable one is --
    /// a name the library would refuse must not be carriable on a chain, and the reverse.</para>
    /// </summary>
    public const int MaxNameLength = 60;

    /// <summary>A chain that does nothing, which is what a null chain means everywhere.</summary>
    public static FilterChainSpec None { get; } = new([]);

    /// <summary>
    /// Element-wise over the blocks and the wires, where a record would compare both by reference
    /// — see <see cref="FilterSpecEquality"/>, which is where that fault and what it cost are
    /// written down.
    /// </summary>
    ///
    /// <remarks>
    /// <para><b>The three layout fields are deliberately left out, and that is a correction made
    /// 2026-11-24 rather than an omission.</b> <see cref="Layout"/> used to count, under a test
    /// called <c>TheLayoutCounts_SoMovingANodeIsAChange</c> — but the one consumer of this
    /// equality is <c>SpectrumPipeline</c>, which keys its cascades on it <i>precisely</i> so that a
    /// re-sent chain keeps its settled state. So dragging a node on the canvas made the analyzer
    /// rebuild its filters and put a settling transient into whatever record was being filled,
    /// which is the exact fault <see cref="FilterSpecEquality"/> itself was written for, arriving
    /// from the one field that had been let through.</para>
    ///
    /// <para>Where a node sits is not what the filter does. The client still marks the measurement
    /// dirty when a node moves — that is App.vue’s own watcher over the editor’s state, which sees
    /// the x and y — so a drag is still saved; it simply no longer counts as a different filter.</para>
    ///
    /// <para><b><see cref="Name"/> is left out for exactly the same reason</b>, and this list being
    /// a whitelist is what makes that true by construction rather than by anybody remembering: a
    /// field added to the record is excluded until somebody names it here. Renaming a library entry
    /// would otherwise rebuild the cascades mid-record, which is the fault the paragraph above is
    /// about. <c>FilterSpecEqualityTests</c> pins it, because "completing the equality" is a
    /// tidy-up somebody will reach for.</para>
    /// </remarks>
    public bool Equals(FilterChainSpec? other) =>
        other is not null
        && Bypassed == other.Bypassed
        && FilterSpecEquality.Sequence(Blocks, other.Blocks)
        && FilterSpecEquality.Sequence(Edges, other.Edges);

    public override int GetHashCode() => HashCode.Combine(
        Bypassed,
        FilterSpecEquality.Hash(Blocks),
        FilterSpecEquality.Hash(Edges));

    /// <summary>
    /// Whether the blocks are wired as a patch rather than run as a cascade in list order.
    ///
    /// <para>The one place the two meanings of <see cref="Edges"/> are told apart, so no reader
    /// decides it for itself.</para>
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsGraph => Edges is not null;

    /// <summary>
    /// Whether this is one cascade of biquad sections — no wiring, and every block a kind that is
    /// sections.
    ///
    /// <para>The gate on <see cref="Sections"/> and on the fast paths that read it, and the reason
    /// it is not simply <c>!IsGraph</c>: a <see cref="FilterKind.Response"/> block is a FIR, which
    /// is not a cascade at any length, so a straight list holding one has no section list either.
    /// What this guards is a guarantee rather than a speed: a chain of biquads takes the same
    /// operations in the same order it did before any of the rest of this existed.</para>
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsCascade => !IsGraph && Blocks.All(b => b.IsCascade);

    /// <summary>
    /// Whether this patch leaves the signal alone.
    ///
    /// <para>What the callers gate on, so that <b>an unfiltered session costs nothing and is
    /// byte-identical to one built before any of this existed</b>: the table is never built, the
    /// tones are never scaled, and the acquisition path never allocates a scratch buffer.</para>
    ///
    /// <para><b>Every block bypassed is unity for a cascade and is not for a patch</b>, which is
    /// the one place the two forms genuinely differ here. A bypassed node still passes its input
    /// through — it has to, or bypassing one in the middle of a line would break the line — so a
    /// patch that splits into two bypassed branches and sums them is ×2, not unity. What <i>is</i>
    /// unity whatever the blocks say is a patch with <b>nothing wired to the sink</b>, which also
    /// answers the question a deleted wire raises: the analyzer passes the signal through rather
    /// than going silent with nothing on screen saying why.</para>
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsEmpty => Bypassed
        || Blocks.Count == 0
        || (IsGraph ? !HasSinkWire() : Blocks.All(b => b.Bypassed));

    private bool HasSinkWire()
    {
        foreach (var edge in Edges!)
        {
            if (edge.To == Terminal)
                return true;
        }

        return false;
    }

    /// <summary>
    /// What is wrong with this patch, in a sentence a reader can act on, or null if nothing is.
    ///
    /// <para>A cascade cannot be invalid, so this only ever has anything to say about a graph. The
    /// three refusals are the three a patch can produce and none of them has a sensible reading:
    /// a <b>loop</b> has no response at all (the propagation would not terminate, and the filter it
    /// describes is a feedback network these sections cannot realise); a <b>duplicate wire</b>
    /// would double that branch, which is a drag that landed twice rather than anything anybody
    /// meant; and an <b>index out of range</b> is a patch that names a block that is not
    /// there.</para>
    ///
    /// <para>A node with no input is <i>not</i> refused and must not be: a block dropped on the
    /// canvas and not yet wired is the ordinary state while a patch is being built, and its output
    /// is zero, which adds nothing wherever it goes.</para>
    /// </summary>
    public string? Validate()
    {
        if (Edges is null)
            return null;

        if (Layout is not null && Layout.Count != Blocks.Count)
            return $"The patch has {Blocks.Count} block(s) and {Layout.Count} position(s).";

        var seen = new HashSet<(int, int)>();
        foreach (var edge in Edges)
        {
            if (!IsEndpoint(edge.From) || !IsEndpoint(edge.To))
                return $"A wire names block {Math.Max(edge.From, edge.To) + 1}, which is not in the patch.";

            if (edge.From != Terminal && edge.From == edge.To)
                return $"Block {edge.From + 1} is wired to itself.";

            if (!seen.Add((edge.From, edge.To)))
                return "Two wires join the same pair of blocks. Remove one.";
        }

        return TopologicalOrder() is null
            ? "The wires form a loop. A patch has to run from the source to the sink."
            : null;
    }

    private bool IsEndpoint(int index) => index == Terminal || (index >= 0 && index < Blocks.Count);

    /// <summary>
    /// The blocks in an order where every node comes after everything that feeds it, or null if the
    /// wires form a loop.
    ///
    /// <para>List order for a cascade, which is the same statement — a list is a patch whose only
    /// wires run from each block to the next. Kahn's algorithm over the block-to-block edges alone:
    /// nothing runs into the source and nothing runs out of the sink, so neither terminal can be
    /// part of a loop.</para>
    /// </summary>
    public int[]? TopologicalOrder()
    {
        int n = Blocks.Count;
        if (Edges is null)
        {
            var straight = new int[n];
            for (int i = 0; i < n; i++)
                straight[i] = i;
            return straight;
        }

        var indegree = new int[n];
        var successors = new List<int>[n];
        for (int i = 0; i < n; i++)
            successors[i] = [];

        foreach (var edge in Edges)
        {
            if (edge.From == Terminal || edge.To == Terminal)
                continue;
            if (edge.From < 0 || edge.From >= n || edge.To < 0 || edge.To >= n)
                continue;

            successors[edge.From].Add(edge.To);
            indegree[edge.To]++;
        }

        var order = new List<int>(n);
        var ready = new Queue<int>();
        for (int i = 0; i < n; i++)
        {
            if (indegree[i] == 0)
                ready.Enqueue(i);
        }

        while (ready.Count > 0)
        {
            int node = ready.Dequeue();
            order.Add(node);
            foreach (int next in successors[node])
            {
                if (--indegree[next] == 0)
                    ready.Enqueue(next);
            }
        }

        return order.Count == n ? [.. order] : null;
    }

    /// <summary>
    /// Every section this chain contributes at this rate, in order, bypassed blocks left out.
    ///
    /// <para><b>A cascade only.</b> A patch with a split has no single cascade — that is what makes
    /// it a patch — so this <b>throws</b> rather than answering for one path or concatenating them
    /// all, either of which would be applied as a filter nobody composed.
    /// <see cref="FilterGraphProcessor"/> is what every caller that may be handed either form uses,
    /// and it answers both; this stays because the cascade is the fast path and is what keeps a
    /// linear chain's arithmetic identical to the day before the canvas existed.</para>
    /// </summary>
    /// <exception cref="InvalidOperationException">If this is not a cascade of biquads.</exception>
    public BiquadSection[] Sections(double sampleRateHz)
    {
        if (!IsCascade)
            throw new InvalidOperationException(
                IsGraph
                    ? "A wired patch has no single cascade. Use FilterGraphProcessor, which answers for every form."
                    : "A chain holding a FIR block has no single cascade. Use FilterGraphProcessor.");

        if (IsEmpty)
            return [];

        var sections = new List<BiquadSection>();
        foreach (var block in Blocks)
            sections.AddRange(Biquad.Sections(block, sampleRateHz));
        return [.. sections];
    }

    /// <summary>
    /// The patch's response at one frequency, as a complex number.
    ///
    /// <para>For a cascade, the product of its sections. For a graph, <b>one complex value per node
    /// in topological order</b>: the source is 1, a node's input is the sum of its predecessors'
    /// outputs, its output is that times its own <c>H(f)</c>, and the sink sums whatever arrives.
    /// Exact for a network of linear time-invariant blocks and linear in the number of wires —
    /// where enumerating the paths from source to sink and adding their products is the same answer
    /// at exponential cost, a split-and-rejoin per stage doubling the count.</para>
    ///
    /// <para>A bypassed node is <c>H = 1</c> rather than absent, which is what
    /// <see cref="Biquad.Sections"/> already answers for one, so bypassing a node in a line leaves
    /// the line intact.</para>
    /// </summary>
    public (double Re, double Im) TransferAt(double freqHz, double sampleRateHz) =>
        TransferFunction(sampleRateHz)(freqHz);

    /// <summary>
    /// <see cref="TransferAt"/> with everything that does not depend on the frequency worked out
    /// once — every block designed, the order found, each node's inputs listed — for a caller that
    /// asks at many frequencies. The same arithmetic in the same order, so the same numbers to the
    /// last bit; <see cref="TransferAt"/> is this, asked once.
    ///
    /// <para><b>Why it exists.</b> <see cref="PeakGainDb"/> asks at some 250 frequencies, and each
    /// call used to design every block, find the order and walk every wire per node again. See
    /// <see cref="FilterStage.TransferFunction"/> for what that cost on a response block.</para>
    /// </summary>
    public Func<double, (double Re, double Im)> TransferFunction(double sampleRateHz)
    {
        if (Bypassed)
            return static _ => (1.0, 0.0);

        if (IsCascade)
        {
            var sections = Sections(sampleRateHz);
            return freqHz => Biquad.TransferAt(sections, freqHz, sampleRateHz);
        }

        var transfers = new Func<double, (double Re, double Im)>[Blocks.Count];
        for (int i = 0; i < transfers.Length; i++)
            transfers[i] = FilterStage.TransferFunction(Blocks[i], sampleRateHz);

        if (!IsGraph)
        {
            // A straight list holding something that is not a cascade: the product of each block's
            // own transfer, in list order, which is what a line of them is.
            return freqHz =>
            {
                double lr = 1.0;
                double li = 0.0;
                foreach (var transfer in transfers)
                {
                    var (br, bi) = transfer(freqHz);
                    (lr, li) = ((lr * br) - (li * bi), (lr * bi) + (li * br));
                }

                return (lr, li);
            };
        }

        int[]? order = TopologicalOrder();
        if (order is null)
            return static _ => (1.0, 0.0);

        int n = Blocks.Count;

        // Each node's inputs, and the sink's, in the order the wires list them -- the order the sums
        // below were always taken in, which is what keeps this bit-identical to the walk it
        // replaced. A wire from a block that is not there contributes nothing, as it did.
        var inputs = new List<int>[n];
        for (int i = 0; i < n; i++)
            inputs[i] = [];
        var sinkInputs = new List<int>();
        bool wired = false;
        foreach (var edge in Edges!)
        {
            bool fromOk = edge.From == Terminal || (edge.From >= 0 && edge.From < n);
            if (edge.To == Terminal)
            {
                wired = true;
                if (fromOk)
                    sinkInputs.Add(edge.From);
            }
            else if (edge.To >= 0 && edge.To < n && fromOk)
            {
                inputs[edge.To].Add(edge.From);
            }
        }

        // Nothing wired to the sink is pass-through, never silence: a deleted wire must not make
        // the analyzer go quiet with nothing on screen saying why.
        if (!wired)
            return static _ => (1.0, 0.0);

        return freqHz =>
        {
            var re = new double[n];
            var im = new double[n];
            foreach (int node in order)
            {
                double xr = 0.0;
                double xi = 0.0;
                foreach (int from in inputs[node])
                {
                    if (from == Terminal)
                    {
                        xr += 1.0;
                    }
                    else
                    {
                        xr += re[from];
                        xi += im[from];
                    }
                }

                var (hr, hi) = transfers[node](freqHz);
                re[node] = xr * hr - xi * hi;
                im[node] = xr * hi + xi * hr;
            }

            double sr = 0.0;
            double si = 0.0;
            foreach (int from in sinkInputs)
            {
                if (from == Terminal)
                {
                    sr += 1.0;
                }
                else
                {
                    sr += re[from];
                    si += im[from];
                }
            }

            return (sr, si);
        };
    }

    /// <summary>The patch's response at one frequency, in dB and degrees, for a reader.</summary>
    public FilterResponsePoint ResponseAt(double freqHz, double sampleRateHz) =>
        ResponsePointOf(TransferAt(freqHz, sampleRateHz));

    private static FilterResponsePoint ResponsePointOf((double Re, double Im) transfer)
    {
        var (re, im) = transfer;
        double magnitude = Math.Sqrt(re * re + im * im);
        double db = magnitude > 0.0
            ? Math.Max(20.0 * Math.Log10(magnitude), Biquad.MagnitudeFloorDb)
            : Biquad.MagnitudeFloorDb;

        // Through Biquad.PhaseDegOf rather than Atan2 directly, which is where the (-180, 180]
        // interval this record promises is actually enforced -- see that method, and the inverter
        // that is the one block here reaching half a turn exactly.
        return new FilterResponsePoint(db, Biquad.PhaseDegOf(re, im));
    }

    /// <summary>
    /// The linear gain and phase shift this patch applies to a steady sinusoid, which is the
    /// closed-form stimulus path's whole arithmetic.
    ///
    /// <para>Exact for a patch as well as for a cascade, and for the same reason: a network of
    /// linear blocks acting on a sinusoid scales it and shifts it, whatever the network's
    /// shape.</para>
    /// </summary>
    /// <para>A cascade is handed to <see cref="Biquad.GainAt"/> unchanged rather than recomputed
    /// here, which keeps the arithmetic bit-for-bit what it was before the canvas existed — and
    /// carries with it the one piece of behaviour that looks like rounding and is not: a magnitude
    /// that reaches <see cref="Biquad.MagnitudeFloorDb"/> answers a gain of <b>exactly zero</b>, so
    /// a tone sitting dead on a notch is <i>dropped</i> from the effective list rather than quoted
    /// at −340 dBV. The graph path applies the same floor for the same reason.</para>
    public (double Gain, double PhaseRad) GainAt(double freqHz, double sampleRateHz)
    {
        if (IsCascade)
            return Biquad.GainAt(Sections(sampleRateHz), freqHz, sampleRateHz);

        var point = ResponseAt(freqHz, sampleRateHz);
        double gain = point.MagnitudeDb <= Biquad.MagnitudeFloorDb
            ? 0.0
            : Math.Pow(10.0, point.MagnitudeDb / 20.0);
        return (gain, point.PhaseDeg * Math.PI / 180.0);
    }

    /// <summary>Points per decade on <see cref="PeakGainDb"/>'s grid.</summary>
    private const int PeakGainPointsPerDecade = 48;

    /// <summary>Where that grid starts. Below it no analyzer here excites anything and no DUT cares.</summary>
    private const double PeakGainMinHz = 1.0;

    /// <summary>
    /// The most this patch can amplify anything, in dB, anywhere in the band this rate can carry —
    /// never negative, so a patch that only attenuates answers 0.
    ///
    /// <para><b>What it is for.</b> A pass-through's output range cannot be derived from the
    /// generator configuration the way every synthesized stimulus' is, because the samples are the
    /// input's. The peak the DAC has to clear is the input range's full scale times the pass-through
    /// gain times <i>this</i> — so a chain with a resonance has to be allowed for before the first
    /// sample, not discovered by clipping. Clamped at zero because the range must never be chosen
    /// narrower than the signal already is: a chain that attenuates is free to, and the signal it is
    /// handed may well have no headroom to give back.</para>
    ///
    /// <para><b>A grid alone is not enough, and that is the one thing to keep.</b> A high-Q
    /// resonance is a few hertz wide and sits exactly on its own corner frequency, so a log grid —
    /// at any density anybody would pay for — steps over it and reports a peak gain of nothing where
    /// the filter has 20 dB. Every block's own frequency is therefore evaluated as well: its corner,
    /// each equaliser band's centre, and each point of a drawn response. 48 points per decade is
    /// then enough for the shapes in between, which are all gentle by construction.</para>
    ///
    /// <para>An exact answer is not available in general: a convolution block's response is whatever
    /// its kernel is, and a patch sums branches, so the maximum of a sum of transfer functions has no
    /// closed form. This is a sampled maximum, and it is the honest one — which is also why
    /// <c>OutputRangeSelector.HeadroomDb</c> still sits on top of it.</para>
    /// </summary>
    public double PeakGainDb(double sampleRateHz)
    {
        if (IsEmpty || !(sampleRateHz > 0.0))
            return 0.0;

        double maxHz = Biquad.MaxFrequencyHz(sampleRateHz);
        if (!(maxHz > PeakGainMinHz))
            return 0.0;

        double peakDb = 0.0;

        // One design for the whole grid -- see TransferFunction.
        var transfer = TransferFunction(sampleRateHz);

        int points = (int)Math.Ceiling(Math.Log10(maxHz / PeakGainMinHz) * PeakGainPointsPerDecade);
        for (int i = 0; i <= points; i++)
        {
            double freqHz = PeakGainMinHz * Math.Pow(maxHz / PeakGainMinHz, (double)i / points);
            peakDb = Math.Max(peakDb, ResponsePointOf(transfer(freqHz)).MagnitudeDb);
        }

        foreach (double freqHz in CriticalFrequencies())
        {
            if (freqHz > 0.0 && freqHz <= maxHz)
                peakDb = Math.Max(peakDb, ResponsePointOf(transfer(freqHz)).MagnitudeDb);
        }

        return peakDb;
    }

    /// <summary>
    /// The frequencies a grid must not be allowed to miss: every block's own corner, every
    /// equaliser band's centre and every point of a drawn response. A bypassed block is skipped,
    /// since it contributes nothing to the response being measured.
    /// </summary>
    private IEnumerable<double> CriticalFrequencies()
    {
        foreach (var block in Blocks)
        {
            if (block.Bypassed)
                continue;

            yield return block.FrequencyHz;

            if (block.Equaliser is { } eq)
            {
                for (int band = 0; band < eq.GainsDb.Count; band++)
                    yield return eq.CentreHz(band);
            }

            if (block.Response is { } response)
            {
                foreach (var point in response.Points)
                    yield return point.FreqHz;
            }
        }
    }
}

/// <summary>
/// A filter patch per channel — the pair, because both paths that carry one have two channels and
/// configure them together: the generator's stimulus before the DAC, and the analysis path before
/// the FFT.
///
/// <para>On the generator side it travels <i>beside</i> <c>ChannelGeneratorConfig</c> rather than
/// inside it, which is the natural-looking home and is not available: <c>Tonebench.Device</c>
/// references nothing, so a chain cannot live in a generator config without the spec being
/// duplicated into that assembly, and a data record defined twice is a field added to one of
/// them.</para>
///
/// <para><b>What makes a measurement unfiltered is different on each side, and both are worth
/// knowing.</b> On the generator it is <i>by construction</i>: a runner calls
/// <c>ConfigureGeneratorAsync</c> without a chain, so there is none to bypass and nothing to
/// restore. On the analysis side the chain rides on <c>SpectrumPipelineOptions</c>, which every
/// runner inherits with a <c>with</c>-expression — so each of them has to switch it off by hand,
/// exactly as each switches the weighting off, and <c>RunnerAnalysisFilterTests</c> is the audit
/// that a ninth runner cannot forget. It matters either way: an output-referred level probe that
/// read a filtered level would drive the DUT harder than asked, and a sweep measured through a
/// low-pass would report the filter's own roll-off as the DUT's.</para>
/// </summary>
public sealed record ChannelFilterSpec(FilterChainSpec? Left, FilterChainSpec? Right)
{
    /// <summary>Whether neither channel is filtered, which is what every caller gates on.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsEmpty => (Left is null || Left.IsEmpty) && (Right is null || Right.IsEmpty);

    /// <summary>This channel's patch, or null. 0 is left, 1 is right, as everywhere else here.</summary>
    public FilterChainSpec? For(int channelIndex) => channelIndex == 0 ? Left : Right;
}
