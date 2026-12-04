using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device.Simulation;

namespace Tonebench.App.Tests.Endpoints;

/// <summary>
/// <c>/spectrum-config</c> checked only that the FFT size was a power of two and the band was
/// ordered, so an FFT size of 2, an average count of 0 or a frame rate of 0 went straight into the
/// pipeline -- the last a <c>PeriodicTimer</c> of an infinite period, a worker that never ticks.
/// The bounds are what every screen offers; a value outside them is refused and nothing is changed.
/// </summary>
public class SpectrumConfigBoundsTests
{
    private static async Task<(SpectrumPipeline Pipeline, DeviceSessionService Session)> SessionAsync()
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(new SimulatedDevice(randomSeed: 1), pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (pipeline, session);
    }

    private static SpectrumConfigRequest Request(int? fftSize = null, int? averageCount = null, int? frameRate = null, int? otherPeaks = null) => new(
        FftSize: fftSize, Window: null, Averaging: null, AverageCount: averageCount, TargetFrameRateHz: frameRate,
        OtherPeaksCount: otherPeaks, ProcessLeft: null, ProcessRight: null);

    public static TheoryData<SpectrumConfigRequest> OutOfBounds() => new()
    {
        Request(fftSize: 512),
        Request(fftSize: 1 << 21),
        Request(averageCount: 0),
        Request(averageCount: -3),
        Request(averageCount: SpectrumConfigBounds.MaxAverageCount + 1),
        Request(frameRate: 0),
        Request(frameRate: SpectrumConfigBounds.MaxFrameRateHz + 1),
        Request(otherPeaks: -1),
        Request(otherPeaks: SpectrumConfigBounds.MaxOtherPeaks + 1),
    };

    [Theory]
    [MemberData(nameof(OutOfBounds))]
    public async Task AValueOutsideTheBounds_IsRefused_AndNothingChanges(SpectrumConfigRequest request)
    {
        var (pipeline, session) = await SessionAsync();
        var before = pipeline.Options;

        var result = await AcquisitionEndpoints.ApplySpectrumConfigAsync(
            request, pipeline, session, new MainsFrequencySetting(), [session], CancellationToken.None);

        Assert.IsType<BadRequest<string>>(result);
        Assert.Same(before, pipeline.Options);
    }

    [Fact]
    public async Task TheEndsOfEveryRange_AreAccepted()
    {
        var (pipeline, session) = await SessionAsync();
        foreach (var request in new[]
                 {
                     Request(fftSize: SpectrumConfigBounds.MinFftSize, averageCount: 1, frameRate: 1, otherPeaks: 0),
                     Request(fftSize: SpectrumConfigBounds.MaxFftSize, averageCount: SpectrumConfigBounds.MaxAverageCount,
                         frameRate: SpectrumConfigBounds.MaxFrameRateHz, otherPeaks: SpectrumConfigBounds.MaxOtherPeaks),
                 })
        {
            var result = await AcquisitionEndpoints.ApplySpectrumConfigAsync(
                request, pipeline, session, new MainsFrequencySetting(), [session], CancellationToken.None);
            Assert.IsNotType<BadRequest<string>>(result);
        }

        Assert.Equal(SpectrumConfigBounds.MaxFftSize, pipeline.Options.FftSize);
    }
}
