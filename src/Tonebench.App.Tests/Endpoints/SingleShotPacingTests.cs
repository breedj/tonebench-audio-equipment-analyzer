using Tonebench.App.Endpoints;
using Tonebench.App.Streaming;

namespace Tonebench.App.Tests.Endpoints;

/// <summary>
/// The FFT screen's SINGLE paces its averages half a record apart, as every runner does; RUN does
/// not, and a RUN after a SINGLE must not inherit the SINGLE's hop.
/// </summary>
public class SingleShotPacingTests
{
    [Fact]
    public void Single_PacesItsAveragesHalfARecordApart()
    {
        var options = AcquisitionEndpoints.OptionsForStart(new SpectrumPipelineOptions(), singleShot: true);

        Assert.True(options.SingleShot);
        Assert.Equal(0.5, options.AverageHopFraction);
        Assert.Equal(0.5, SpectrumPipeline.EffectiveHopFraction(options));
    }

    [Fact]
    public void Run_AfterASingle_GoesBackToTheDisplaysOwnPacing()
    {
        var afterSingle = AcquisitionEndpoints.OptionsForStart(new SpectrumPipelineOptions(), singleShot: true);
        var run = AcquisitionEndpoints.OptionsForStart(afterSingle, singleShot: false);

        Assert.False(run.SingleShot);
        Assert.Equal(0.0, run.AverageHopFraction);
        // The display's own floor still applies to RUN, unchanged.
        Assert.Equal(0.25, SpectrumPipeline.EffectiveHopFraction(run));
    }
}
