using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization.Metadata;

namespace Tonebench.App.Json;

/// <summary>
/// <c>JsonSerializer</c> through a <see cref="JsonSerializerOptions"/> without the trimmer's IL2026
/// warning — the same call, with the type's metadata asked for explicitly.
///
/// <para>The generic <c>Serialize&lt;T&gt;(value, options)</c> overloads carry
/// <c>RequiresUnreferencedCode</c> because, handed an arbitrary options instance, they may fall back
/// to reflection. This app never lets them: reflection is off
/// (<c>JsonSerializerIsReflectionEnabledByDefault</c> in the csproj) and the host's options resolve
/// every type from <see cref="AppJsonContext"/>, so those calls already did exactly what these do —
/// <see cref="JsonSerializerOptions.GetTypeInfo"/> for <c>T</c>. Asking for it here is what lets
/// the trimmer see that, and it keeps the options' naming policy and converters, which a bare
/// <c>AppJsonContext.Default.X</c> would not. A type missing from the context still throws
/// <see cref="NotSupportedException"/> at the call, as it did before — the context is where to add
/// it.</para>
/// </summary>
public static class AppJson
{
    public static JsonTypeInfo<T> TypeInfo<T>(JsonSerializerOptions options) =>
        (JsonTypeInfo<T>)options.GetTypeInfo(typeof(T));

    public static string Serialize<T>(T value, JsonSerializerOptions options) =>
        JsonSerializer.Serialize(value, TypeInfo<T>(options));

    public static T? Deserialize<T>(string json, JsonSerializerOptions options) =>
        JsonSerializer.Deserialize(json, TypeInfo<T>(options));

    public static JsonNode? SerializeToNode<T>(T value, JsonSerializerOptions options) =>
        JsonSerializer.SerializeToNode(value, TypeInfo<T>(options));
}
