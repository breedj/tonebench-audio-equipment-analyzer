using System.Text.Json;
using Microsoft.AspNetCore.Http.Json;
using Tonebench.App.Endpoints;
using Tonebench.App.Json;
using Tonebench.Data;

namespace Tonebench.App.Tests.Endpoints;

/// <summary>
/// <c>PUT /api/config/soundcard/gain</c>: the card's front-end gain on its own, without the device
/// rebuild that writing the whole card document costs.
///
/// <para>Asked for by a forum user driving an Arduino input attenuator. His hardware steps and the
/// app has to be told the new ratio, or every level it reports is out by whatever the step was —
/// and the card's gain is not reachable through <c>/external-gain</c>, which belongs to the QA40x
/// bench (<c>DeviceSessionService.ApplyEffectiveExternalGain</c> reads the card's own figure and
/// ignores the shared one).</para>
/// </summary>
public class SoundCardGainConfigTests
{
    private static JsonSerializerOptions SerializerOptions
    {
        get
        {
            var options = new JsonOptions();
            options.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJsonContext.Default);
            return options.SerializerOptions;
        }
    }

    private static SoundCardConfig Card(
        double leftDb = 0.0, double rightDb = 0.0, string unit = "Db") =>
        new(
            InputHostApi: "ASIO",
            InputDeviceName: "A card",
            OutputHostApi: "ASIO",
            OutputDeviceName: "A card",
            FrontEndGainLeftDb: leftDb,
            FrontEndGainRightDb: rightDb,
            GainDisplayUnit: unit,
            InputFullScalePeakMvLeft: 8000.0,
            InputFullScalePeakMvRight: 8000.0);

    /// <summary>
    /// The request record has to be in the source-generated context, which is the failure that
    /// builds perfectly and only shows at run time — <c>Program</c> puts
    /// <see cref="AppJsonContext"/> first in the resolver chain, so a record it does not name has
    /// no metadata to bind from.
    /// </summary>
    [Fact]
    public void TheRequestRoundTripsThroughTheAppsOwnJsonOptions()
    {
        var request = new SoundCardGainConfig(LeftDb: -20.0, RightDb: -20.0, Unit: "Db");

        string json = JsonSerializer.Serialize(request, SerializerOptions);
        Assert.Contains("\"leftDb\":-20", json);
        Assert.Contains("\"rightDb\":-20", json);

        var back = JsonSerializer.Deserialize<SoundCardGainConfig>(json, SerializerOptions);
        Assert.Equal(request, back);
    }

    /// <summary>A caller that sends only the two figures gets the two figures changed.</summary>
    [Fact]
    public void AUnitlessRequest_IsLegal_AndKeepsHowTheBenchReads()
    {
        var back = JsonSerializer.Deserialize<SoundCardGainConfig>(
            "{\"leftDb\":-20,\"rightDb\":-20}", SerializerOptions);

        Assert.NotNull(back);
        Assert.Null(back.Unit);

        Assert.True(ConfigEndpoints.TryApplySoundCardGain(Card(unit: "Times"), back, out var merged, out _));
        Assert.Equal(-20.0, merged.FrontEndGainLeftDb);
        Assert.Equal(-20.0, merged.FrontEndGainRightDb);
        Assert.Equal("Times", merged.GainDisplayUnit);
    }

    /// <summary>
    /// The one thing a script driving this gets wrong first: the stored figures are dB whatever the
    /// display unit says, so a 10:1 divider is −20 and never 0.1. The unit changes how the app
    /// reads, not what the numbers mean.
    /// </summary>
    [Fact]
    public void TheUnit_ChangesTheDisplayAndNotTheStoredFigures()
    {
        var request = new SoundCardGainConfig(-20.0, -20.0, "Times");

        Assert.True(ConfigEndpoints.TryApplySoundCardGain(Card(unit: "Db"), request, out var merged, out _));
        Assert.Equal("Times", merged.GainDisplayUnit);
        Assert.Equal(-20.0, merged.FrontEndGainLeftDb);
        Assert.Equal(-20.0, merged.FrontEndGainRightDb);
    }

    /// <summary>Everything else about the card is left exactly alone — this is a gain write.</summary>
    [Fact]
    public void ItTouchesNothingButTheGain()
    {
        var card = Card() with { StreamStartSettleMs = 2000.0, CalibratedUtc = DateTimeOffset.UnixEpoch };

        Assert.True(ConfigEndpoints.TryApplySoundCardGain(card, new SoundCardGainConfig(6.0, -6.0), out var merged, out _));

        Assert.Equal(card with
        {
            FrontEndGainLeftDb = 6.0,
            FrontEndGainRightDb = -6.0,
        }, merged);
    }

    [Theory]
    [InlineData(60.1, 0.0)]
    [InlineData(0.0, -60.1)]
    [InlineData(double.NaN, 0.0)]
    [InlineData(0.0, double.PositiveInfinity)]
    public void AGainPastTheBound_IsRefused_AndLeavesTheCardAlone(double leftDb, double rightDb)
    {
        var card = Card(leftDb: 3.0, rightDb: 3.0);

        Assert.False(ConfigEndpoints.TryApplySoundCardGain(
            card, new SoundCardGainConfig(leftDb, rightDb), out var merged, out string error));

        Assert.Equal(card, merged);
        Assert.Contains("60", error);
    }

    [Fact]
    public void AUnitTheAppCannotDisplay_IsRefusedByName()
    {
        Assert.False(ConfigEndpoints.TryApplySoundCardGain(
            Card(), new SoundCardGainConfig(0.0, 0.0, "Nepers"), out _, out string error));

        Assert.Contains("Nepers", error);
    }

    /// <summary>
    /// The bound is <see cref="ExternalGainConfig.MaxAbsDb"/>'s, not a second number written out
    /// here — the two gains describe the same thing on two benches and must not drift apart.
    /// </summary>
    [Fact]
    public void TheBoundIsTheSameOneTheQa40xGainUses()
    {
        Assert.True(ConfigEndpoints.TryApplySoundCardGain(
            Card(), new SoundCardGainConfig(ExternalGainConfig.MaxAbsDb, -ExternalGainConfig.MaxAbsDb), out _, out _));

        Assert.False(ConfigEndpoints.TryApplySoundCardGain(
            Card(), new SoundCardGainConfig(ExternalGainConfig.MaxAbsDb + 0.1, 0.0), out _, out _));
    }
}
