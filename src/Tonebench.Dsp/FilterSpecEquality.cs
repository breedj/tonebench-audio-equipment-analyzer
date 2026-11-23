namespace Tonebench.Dsp;

/// <summary>
/// Sequence equality for the lists a filter specification is made of — the one thing a record's
/// generated equality does not give.
///
/// <para><b>Why this exists, measured rather than reasoned.</b> A record compares each member with
/// <c>EqualityComparer&lt;T&gt;.Default</c>, and for an <see cref="IReadOnlyList{T}"/> that is
/// <i>reference</i> equality — so two chains carrying blocks with identical settings compare
/// unequal, while the blocks themselves (all scalars) compare equal. Probed 2026-11-23: a
/// <c>FilterBlockSpec</c> pair came back <c>True</c> and the <c>FilterChainSpec</c> pair holding
/// them <c>False</c>.</para>
///
/// <para><b>What that cost is a filter transient, and it is the kind that says nothing.</b>
/// <c>SpectrumPipeline</c> keys its analysis filters on the chain being equal to the one it already
/// holds, precisely so re-sending an unchanged chain — which the FFT screen does on every
/// <c>spectrum-config</c> write — does not throw the settled state away. With reference equality
/// that test was always false: every write rebuilt the cascades from zero state, putting the
/// filter's own settling transient into whatever record was being filled, with nothing on screen
/// saying so. The comment there described the behaviour this file makes true.</para>
///
/// <para><b>One array is deliberately left comparing by reference</b>:
/// <see cref="ConvolutionSettings.Taps"/>, whose loader guarantees the same instance for the same
/// file, channel, limit and rate. Comparing eight thousand doubles on every equality check would be
/// the most expensive thing about a filter that is not running.</para>
/// </summary>
internal static class FilterSpecEquality
{
    /// <summary>Element-wise, with null equal only to null.</summary>
    public static bool Sequence<T>(IReadOnlyList<T>? a, IReadOnlyList<T>? b)
    {
        if (ReferenceEquals(a, b))
            return true;
        if (a is null || b is null || a.Count != b.Count)
            return false;

        var comparer = EqualityComparer<T>.Default;
        for (int i = 0; i < a.Count; i++)
        {
            if (!comparer.Equals(a[i], b[i]))
                return false;
        }

        return true;
    }

    /// <summary>
    /// A hash over the elements, so it agrees with <see cref="Sequence{T}"/>.
    ///
    /// <para>Every element rather than a sample of them: these lists are at most a few dozen long
    /// (thirty-one equaliser bands, thirty-two response points, a handful of blocks), and a hash
    /// that ignored the middle would put every chain of the same shape in one bucket.</para>
    /// </summary>
    public static int Hash<T>(IReadOnlyList<T>? list)
    {
        if (list is null)
            return 0;

        var hash = new HashCode();
        hash.Add(list.Count);
        for (int i = 0; i < list.Count; i++)
            hash.Add(list[i]);

        return hash.ToHashCode();
    }
}
