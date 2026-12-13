using Tonebench.Device.Simulation;

namespace Tonebench.Device.Tests;

/// <summary>
/// The simulated warming amplifier: its law as numbers, then the device applying it on the left
/// input sample for sample against the same stream through a straight wire.
/// </summary>
public class SimulatedWarmUpTests
{
    private const double SampleRateHz = 48_000.0;

    [Fact]
    public void TheLaw_StartsCold_AndClosesOnItsFinalValuesWithOneTimeConstant()
    {
        var w = SimulatedWarmUp.Default;

        Assert.Equal(-1.0, w.GainDbAt(0.0), 12);
        Assert.Equal(2.0, w.H2PercentAt(0.0), 12);
        // One time constant in, e^-1 of the departure is left.
        Assert.Equal(-Math.Exp(-1.0), w.GainDbAt(60.0), 12);
        Assert.Equal(0.2 + (1.8 * Math.Exp(-1.0)), w.H2PercentAt(60.0), 12);
        Assert.True(Math.Abs(w.GainDbAt(3600.0)) < 1e-20);
    }

    [Fact]
    public void TheSquareTerm_GivesTheStatedSecondHarmonic_AtTheReferenceLevel()
    {
        var w = SimulatedWarmUp.Default with { TimeConstantS = 1e9 };
        double peak = Math.Sqrt(2.0) * Math.Pow(10.0, w.ReferenceLevelDbv / 20.0);

        // One period of the reference tone through the law, then its second harmonic by DFT.
        const int n = 4800;
        double re1 = 0, im1 = 0, re2 = 0, im2 = 0;
        for (int i = 0; i < n; i++)
        {
            double phase = 2.0 * Math.PI * i / n;
            double y = w.Process(peak * Math.Cos(phase), 0.0);
            re1 += y * Math.Cos(phase);
            im1 += y * Math.Sin(phase);
            re2 += y * Math.Cos(2 * phase);
            im2 += y * Math.Sin(2 * phase);
        }

        double h2Percent = 100.0 * Math.Sqrt((re2 * re2) + (im2 * im2)) / Math.Sqrt((re1 * re1) + (im1 * im1));
        Assert.Equal(w.InitialH2Percent, h2Percent, 6);
    }

    [Fact]
    public void TheModel_IsNotADut()
    {
        Assert.True(SimulatedDutModel.WarmingAmplifier.IsWarmingAmplifier());
        Assert.Null(SimulatedDut.For(SimulatedDutModel.WarmingAmplifier, SampleRateHz));
        Assert.Equal(0, SimulatedDutModel.WarmingAmplifier.MeasuredChannel());
        foreach (var model in Enum.GetValues<SimulatedDutModel>().Where(m => m != SimulatedDutModel.WarmingAmplifier))
            Assert.False(model.IsWarmingAmplifier());
    }

    /// <summary>
    /// The device applies the law to the left input on the stream's own clock, and leaves the right
    /// alone. A tenth-of-a-second time constant so the whole warm-up is inside the capture.
    /// </summary>
    [Fact]
    public async Task TheDevice_WarmsTheLeftInputOnTheStreamsClock_AndLeavesTheRightAlone()
    {
        var fast = SimulatedWarmUp.Default with { TimeConstantS = 0.1 };
        var wire = await CaptureBothAsync(SimulatedDutModel.StraightWire, fast, 0.5);
        var warming = await CaptureBothAsync(SimulatedDutModel.WarmingAmplifier, fast, 0.5);

        int frames = Math.Min(wire.Left.Length, warming.Left.Length);
        double worstLeft = 0.0, worstRight = 0.0;
        for (int i = 0; i < frames; i++)
        {
            worstLeft = Math.Max(worstLeft, Math.Abs(warming.Left[i] - fast.Process(wire.Left[i], i / SampleRateHz)));
            worstRight = Math.Max(worstRight, Math.Abs(warming.Right[i] - wire.Right[i]));
        }

        Assert.True(worstLeft < 1e-6, $"left departs from the law by {worstLeft:E2} V");
        Assert.True(worstRight < 1e-9, $"the right input moved by {worstRight:E2} V");
    }

    /// <summary>
    /// The generator's additive harmonic stack is switched off under this model, as under the
    /// nonlinear ones: its H2 settles at -54 dBc, and a -46 dBc stack on top would be the reading.
    /// </summary>
    [Fact]
    public async Task TheGeneratorsHarmonicStack_IsOffUnderTheModel_AsUnderEveryModelThatDistortsOnItsOwn()
    {
        var fast = SimulatedWarmUp.Default with { TimeConstantS = 0.1 };
        var withStack = await CaptureBothAsync(SimulatedDutModel.WarmingAmplifier, fast, 0.2, harmonics: true);
        var without = await CaptureBothAsync(SimulatedDutModel.WarmingAmplifier, fast, 0.2, harmonics: false);

        int frames = Math.Min(withStack.Left.Length, without.Left.Length);
        double worst = 0.0;
        for (int i = 0; i < frames; i++)
            worst = Math.Max(worst, Math.Abs(withStack.Left[i] - without.Left[i]) + Math.Abs(withStack.Right[i] - without.Right[i]));

        Assert.True(worst < 1e-12, $"the stack reached the output: {worst:E2} V");
    }

    private static async Task<(double[] Left, double[] Right)> CaptureBothAsync(
        SimulatedDutModel model, SimulatedWarmUp warmUp, double seconds, bool harmonics = false)
    {
        var device = new SimulatedDevice(randomSeed: 7);
        await device.ConnectAsync(CancellationToken.None);

        var tone = new ChannelGeneratorConfig(Enabled: true, Tones: [new GeneratorTone(1000.0, -20.0)]);
        await device.ConfigureGeneratorAsync(new GeneratorConfig(tone, tone) { SnapToBin = false }, CancellationToken.None);

        device.SignalProfile = device.SignalProfile with
        {
            Dut = model,
            WarmUp = warmUp,
            NoiseEnabled = false,
            HumEnabled = false,
            HarmonicsEnabled = harmonics,
        };

        var config = new AcquisitionConfig(SampleRateHz, ChannelCount: 2, BlockFrameCount: 512);
        int wanted = (int)(seconds * SampleRateHz);
        var left = new List<double>(wanted);
        var right = new List<double>(wanted);

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        await foreach (var block in device.StreamAsync(config, cts.Token))
        {
            for (int frame = 0; frame * config.ChannelCount < block.SampleCount; frame++)
            {
                left.Add(block.Samples[frame * config.ChannelCount]);
                right.Add(block.Samples[(frame * config.ChannelCount) + 1]);
            }

            block.Dispose();
            if (left.Count >= wanted)
                break;
        }

        return ([.. left], [.. right]);
    }
}
