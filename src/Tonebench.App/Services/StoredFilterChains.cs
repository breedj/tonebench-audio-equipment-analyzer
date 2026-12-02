using System.Text.Json.Nodes;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// Reads the filter chains a stored measurement carries, tolerating a block kind this build does not
/// know.
///
/// <para><b>Why there is a pass before the deserializer.</b> <see cref="FilterKind"/> is read as a
/// string enum, and an unknown name is a <c>JsonException</c> — not for that block, for the whole
/// document. So a measurement whose patch held one block from a newer build (a <c>.tbench</c> made
/// to be exported and imported is exactly how one arrives) could not be <i>opened</i>: selecting it
/// answered a 500, before the editor's own "this block is not known" path was ever reached.
/// Measured 2026-12-02 — <c>ApplyAsync</c> threw on <c>$.generatorFilter.left.blocks[1].kind</c>.
/// This removes such a block, re-indexes the wires and the layout around it, and says which kinds
/// went, so the rest of the measurement opens and the rail can say what is missing.</para>
///
/// <para><b>Dropping is the documented limitation, not a fix to it</b>: the next save stores the
/// chain without the block. Carrying it through verbatim needs a kind the DSP and the editor both
/// treat as opaque, which is a design of its own.</para>
/// </summary>
public static class StoredFilterChains
{
    /// <summary>The root fields of a measurement's parameters that hold a pair of chains.</summary>
    private static readonly string[] PairFields = ["generatorFilter", "analysisFilter", "passthroughFilter"];

    /// <summary>
    /// Removes every block whose kind this build does not know from the chains in
    /// <paramref name="parameters"/>, in place, and answers the kind names removed — in the order
    /// met, without repeats. Empty, and the document untouched, in the ordinary case.
    /// </summary>
    public static IReadOnlyList<string> DropUnknownKinds(JsonObject parameters)
    {
        ArgumentNullException.ThrowIfNull(parameters);

        var dropped = new List<string>();
        foreach (string field in PairFields)
        {
            if (parameters[field] is not JsonObject pair)
                continue;

            foreach (string channel in new[] { "left", "right" })
            {
                if (pair[channel] is JsonObject chain)
                    DropFromChain(chain, dropped);
            }
        }

        return dropped;
    }

    /// <summary>
    /// <see cref="DropUnknownKinds(JsonObject)"/> on a document given as text: the text back, with
    /// the blocks removed, and the names. Text that is not a JSON object comes back as it was, for the
    /// deserializer to refuse as it always has.
    /// </summary>
    public static string DropUnknownKinds(string parametersJson, out IReadOnlyList<string> dropped)
    {
        dropped = [];
        JsonObject? root;
        try
        {
            root = JsonNode.Parse(parametersJson) as JsonObject;
        }
        catch (System.Text.Json.JsonException)
        {
            return parametersJson;
        }

        if (root is null)
            return parametersJson;

        dropped = DropUnknownKinds(root);
        return dropped.Count == 0 ? parametersJson : root.ToJsonString();
    }

    private static void DropFromChain(JsonObject chain, List<string> dropped)
    {
        if (chain["blocks"] is not JsonArray blocks)
            return;

        // Which stored indices survive, and where each lands.
        var newIndex = new int?[blocks.Count];
        int kept = 0;
        for (int i = 0; i < blocks.Count; i++)
        {
            string? kind = (blocks[i] as JsonObject)?["kind"] is JsonValue value && value.TryGetValue(out string? text)
                ? text
                : null;

            if (kind is not null && !IsKnown(kind))
            {
                if (!dropped.Contains(kind))
                    dropped.Add(kind);
                continue;
            }

            newIndex[i] = kept++;
        }

        if (kept == blocks.Count)
            return;

        // Removed from the end so the indices still to visit do not move under the loop.
        for (int i = blocks.Count - 1; i >= 0; i--)
        {
            if (newIndex[i] is null)
                blocks.RemoveAt(i);
        }

        if (chain["layout"] is JsonArray layout && layout.Count == newIndex.Length)
        {
            for (int i = layout.Count - 1; i >= 0; i--)
            {
                if (newIndex[i] is null)
                    layout.RemoveAt(i);
            }
        }

        // A wire to or from a removed block goes with it, which is the client's own rule for the
        // same case (fromStoredChain); the rest are renumbered. A wire whose ends cannot be read is
        // left for the endpoint's validation to name.
        if (chain["edges"] is JsonArray edges)
        {
            for (int i = edges.Count - 1; i >= 0; i--)
            {
                if (edges[i] is not JsonObject edge
                    || !TryEnd(edge["from"], out int from)
                    || !TryEnd(edge["to"], out int to))
                {
                    continue;
                }

                int? mappedFrom = Map(from, newIndex);
                int? mappedTo = Map(to, newIndex);
                if (mappedFrom is null || mappedTo is null)
                {
                    edges.RemoveAt(i);
                    continue;
                }

                edge["from"] = mappedFrom.Value;
                edge["to"] = mappedTo.Value;
            }
        }
    }

    private static bool IsKnown(string kind) =>
        Enum.TryParse<FilterKind>(kind, ignoreCase: true, out var parsed) && Enum.IsDefined(parsed)
        // A number is not a kind name anybody wrote, and Enum.TryParse accepts one.
        && !int.TryParse(kind, out _);

    private static bool TryEnd(JsonNode? node, out int end)
    {
        end = 0;
        return node is JsonValue value && value.TryGetValue(out end);
    }

    private static int? Map(int end, int?[] newIndex) =>
        end == FilterChainSpec.Terminal
            ? FilterChainSpec.Terminal
            : end >= 0 && end < newIndex.Length ? newIndex[end] : end;
}
