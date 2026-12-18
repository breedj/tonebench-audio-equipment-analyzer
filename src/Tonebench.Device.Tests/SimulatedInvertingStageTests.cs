using Tonebench.Device.Simulation;

namespace Tonebench.Device.Tests;

/// <summary>
/// The simulated inverting stage: gain -1 above its coupling corner, a step that comes out
/// negative, and the left input only. What the impulse screen's polarity reading is checked against.
/// </summary>
public class SimulatedInvertingStageTests
{
    private const double SampleRateHz = 48_000.0;

    [Theory]
    [InlineData(1_000.0)]
    [InlineData(10_000.0)]
    public void InThePassband_TheGainIsMinusOne(double freqHz)
    {
        var h = SimulatedDut.InvertingGain(freqHz, SampleRateHz);

        Assert.Equal(1.0, h.Magnitude, 3);
        Assert.Equal(180.0, Math.Abs(h.Phase) * 180.0 / Math.PI, 0);
    }

    [Fact]
    public void AtItsCouplingCorner_ItIsThreeDecibelsDown()
    {
        var h = SimulatedDut.InvertingGain(SimulatedDut.InvertingCouplingHz, SampleRateHz);

        Assert.Equal(-3.01, 20.0 * Math.Log10(h.Magnitude), 2);
    }

    [Fact]
    public void AStepIn_ComesOutNegative()
    {
        var dut = SimulatedDut.For(SimulatedDutModel.InvertingStage, SampleRateHz)!;

        // A positive step: the first sample out is the inverted edge, and the output stays negative
        // while the coupling capacitor charges, decaying toward zero rather than crossing it.
        double first = dut.Process(1.0);
        Assert.True(first < -0.99, $"first sample {first}");
        for (int i = 1; i < 480; i++)
            Assert.True(dut.Process(1.0) < 0.0);
    }

    [Fact]
    public void TheModel_IsOnTheLeftInput_AndDistortsNothing()
    {
        var dut = SimulatedDut.For(SimulatedDutModel.InvertingStage, SampleRateHz)!;

        Assert.Equal(0, SimulatedDutModel.InvertingStage.MeasuredChannel());
        Assert.False(dut.SuppliesOwnDistortion);
    }
}
