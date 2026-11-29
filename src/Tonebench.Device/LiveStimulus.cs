namespace Tonebench.Device;

/// <summary>
/// Which channels of a generator configuration are playing live audio rather than a synthesized
/// stimulus — one definition, read by all three synthesizers.
///
/// <para>It is two lines, and it is a type anyway for the reason <c>StimulusPeriod</c> is: the
/// QA403's pump, the sound card's <c>Synthesize</c> and the simulator each have to decide the same
/// thing about the same channel, and three copies of
/// <c>channel.Enabled &amp;&amp; channel.Kind == Passthrough</c> is three chances for one of them to
/// drop the <c>Enabled</c> half — which plays the live signal out of a channel the user has switched
/// off, i.e. the one fault a disabled channel exists to prevent.</para>
/// </summary>
public static class LiveStimulus
{
    /// <summary>
    /// Whether this channel's DAC samples come from <see cref="IAnalyzerDevice.StimulusSource"/>
    /// instead of being synthesized. Null, disabled or any other kind: false.
    /// </summary>
    public static bool IsLive(ChannelGeneratorConfig? channel) =>
        channel is { Enabled: true, Kind: GeneratorKind.Passthrough };

    /// <summary>Whether either channel is. What a device asks before it rents a buffer and calls <c>Fill</c>.</summary>
    public static bool IsLive(GeneratorConfig? config) =>
        config is not null && (IsLive(config.Left) || IsLive(config.Right));
}
