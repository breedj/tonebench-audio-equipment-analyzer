using System.Text.Json;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Device.Simulation;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The balanced output setting, session side: on a balanced output a level is the voltage between
/// OUT+ and OUT−, so the ceiling every runner validates against rises by 6.02 dB, the range is the
/// one half the peak needs, clipping is judged against the doubled full scale -- and the switch is
/// refused while it would step the DUT's drive. See <see cref="OutputConnection"/>.
/// </summary>
public class OutputConnectionTests
{
    private static GeneratorConfig Tone(double ampDbv) => new(
        new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, ampDbv)]), ChannelGeneratorConfig.Off);

    private static readonly GeneratorConfig Silent = new(ChannelGeneratorConfig.Off, ChannelGeneratorConfig.Off);

    private static async Task<(DeviceSessionService Session, SimulatedDevice Device)> ConnectedAsync()
    {
        var device = new SimulatedDevice(randomSeed: 1);
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (session, device);
    }

    [Fact]
    public async Task Balanced_RaisesTheCeiling_AndTellsTheDevice()
    {
        var (session, device) = await ConnectedAsync();
        Assert.Equal(18.0, session.MaxGeneratorDbv);
        Assert.False(device.OutputBalanced);

        Assert.True(await session.SetOutputBalancedAsync(true, CancellationToken.None));

        Assert.True(device.OutputBalanced);
        Assert.Equal(18.0 + OutputConnection.BalancedGainDb, session.MaxGeneratorDbv!.Value, 9);
        var status = session.GetStatus();
        Assert.True(status.OutputBalanced);
        Assert.True(status.SupportsBalancedOutput);
        Assert.Equal(session.MaxGeneratorDbv, status.MaxGeneratorDbv);
        Assert.True(session.OutputBalancedStamp);
    }

    [Fact]
    public async Task ATwentyDbvTone_ClipsUnbalanced_AndFitsTheTopRungBalanced()
    {
        var (session, _) = await ConnectedAsync();

        await session.ConfigureGeneratorAsync(Tone(20.0), CancellationToken.None);
        Assert.Equal(18.0, session.OutputRangeDbv);
        Assert.True(session.OutputRangeClipping);

        await session.ConfigureGeneratorAsync(Silent, CancellationToken.None);
        await session.SetOutputBalancedAsync(true, CancellationToken.None);
        await session.ConfigureGeneratorAsync(Tone(20.0), CancellationToken.None);

        Assert.Equal(18.0, session.OutputRangeDbv);
        Assert.False(session.OutputRangeClipping);
    }

    [Fact]
    public async Task Balanced_PicksTheRungHalfThePeakNeeds()
    {
        // 0 dBV single-ended needs the 8 dBV rung; split over two legs each needs -6 dBV, i.e. -2.
        var (session, _) = await ConnectedAsync();
        await session.ConfigureGeneratorAsync(Tone(0.0), CancellationToken.None);
        Assert.Equal(8.0, session.OutputRangeDbv);

        await session.ConfigureGeneratorAsync(Silent, CancellationToken.None);
        await session.SetOutputBalancedAsync(true, CancellationToken.None);
        await session.ConfigureGeneratorAsync(Tone(0.0), CancellationToken.None);
        Assert.Equal(-2.0, session.OutputRangeDbv);
    }

    [Fact]
    public async Task TheSwitch_IsRefusedWhileTheGeneratorPlays()
    {
        var (session, device) = await ConnectedAsync();
        await session.ConfigureGeneratorAsync(Tone(-10.0), CancellationToken.None);

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(
            () => session.SetOutputBalancedAsync(true, CancellationToken.None));
        Assert.Contains("generator off", ex.Message);
        Assert.False(device.OutputBalanced);
        Assert.False(session.OutputBalanced);
    }

    [Fact]
    public async Task AnAnalyzerWithNoMinusOutputs_ReadsUnbalanced_WhateverIsStored()
    {
        var device = new FakeAnalyzerDevice();
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        double? ceiling = session.MaxGeneratorDbv;

        session.InitialiseOutputBalanced(true);

        Assert.False(session.OutputBalanced);
        Assert.False(session.SupportsBalancedOutput);
        Assert.Null(session.OutputBalancedStamp);
        Assert.Equal(ceiling, session.MaxGeneratorDbv);
        Assert.False(await session.SetOutputBalancedAsync(true, CancellationToken.None));
    }

    [Fact]
    public async Task TheStartupSeed_ReachesTheDeviceBeforeAnythingPlays()
    {
        var device = new SimulatedDevice(randomSeed: 1);
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);

        session.InitialiseOutputBalanced(true);
        await session.ConnectAsync(CancellationToken.None);

        Assert.True(device.OutputBalanced);
        Assert.True(session.GetStatus().OutputBalanced);
    }

    [Fact]
    public async Task TheCaptureContext_RecordsTheConnection()
    {
        var (session, _) = await ConnectedAsync();
        Assert.False(session.CaptureSaveContext().OutputBalanced);

        await session.SetOutputBalancedAsync(true, CancellationToken.None);
        Assert.True(session.CaptureSaveContext().OutputBalanced);
    }

    private static JsonSerializerOptions SerializerOptions
    {
        get
        {
            var options = new JsonOptions();
            options.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJsonContext.Default);
            return options.SerializerOptions;
        }
    }

    /// <summary>
    /// First, because a record the JSON context does not name builds perfectly and fails only when a
    /// request arrives.
    /// </summary>
    [Fact]
    public void TheConfigDocument_RoundTripsThroughTheAppsOwnJson()
    {
        string json = JsonSerializer.Serialize(new OutputConnectionConfig(Balanced: true), SerializerOptions);
        Assert.Equal("{\"balanced\":true}", json);
        Assert.Equal(new OutputConnectionConfig(true), JsonSerializer.Deserialize<OutputConnectionConfig>(json, SerializerOptions));
        Assert.Equal(OutputConnectionConfig.Default, JsonSerializer.Deserialize<OutputConnectionConfig>("{}", SerializerOptions));
        Assert.False(OutputConnectionConfig.Default.Balanced);
    }

    /// <summary>
    /// Every parameters record that records the engaged load records the connection too: both are
    /// bench provenance stamped at save time, and a kind that carries one and not the other is a kind
    /// whose stored levels cannot say what they were across.
    /// </summary>
    [Fact]
    public void EveryKindThatRecordsTheLoad_AlsoRecordsTheOutputConnection()
    {
        var carrying = typeof(FftSpectrumParameters).Assembly
            .GetTypes()
            .Where(t => t.GetProperty("ProgrammableLoadOhms") is not null)
            .ToList();

        Assert.NotEmpty(carrying);
        foreach (Type type in carrying)
        {
            var property = type.GetProperty("OutputBalanced");
            Assert.True(property is not null, $"{type.Name} records the load but not the output connection.");
            Assert.Equal(typeof(bool?), property!.PropertyType);
        }
    }
}
