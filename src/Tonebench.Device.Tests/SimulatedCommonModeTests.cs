using Tonebench.Device.Simulation;

namespace Tonebench.Device.Tests;

/// <summary>
/// The simulated balanced input with its hot and cold tied: its one section as numbers, then the
/// device applying it to the left input against the same stream through a straight wire. The CMRR
/// a run against it reads is <c>-20 log10</c> of <see cref="SimulatedDut.CommonModeGain"/>.
/// </summary>
public class SimulatedCommonModeTests
{
    [Theory]
    [InlineData(48_000.0)]
    [InlineData(192_000.0)]
    public void TheSection_Is70DbDown_ThreeDbUpAtItsZero_AndRisesAnOctaveAtATime(double sampleRateHz)
    {
        static double Db(double gain) => 20.0 * Math.Log10(gain);

        Assert.Equal(SimulatedDut.CommonModeGainDb, Db(SimulatedDut.CommonModeGain(20.0, sampleRateHz)), 1);
        // Prewarped at the zero, so the corner is where it is said to be at any rate.
        Assert.Equal(SimulatedDut.CommonModeGainDb + 3.01, Db(SimulatedDut.CommonModeGain(SimulatedDut.CommonModeZeroHz, sampleRateHz)), 1);

        // Well above the zero and below the warping, an octave is 6 dB.
        double octave = Db(SimulatedDut.CommonModeGain(8_000.0, sampleRateHz)) - Db(SimulatedDut.CommonModeGain(4_000.0, sampleRateHz));
        Assert.InRange(octave, 5.8, 6.6);
    }

    [Fact]
    public void TheModel_IsADutOnTheLeft()
    {
        Assert.NotNull(SimulatedDut.For(SimulatedDutModel.BalancedInputCommonMode, 48_000.0));
        Assert.Equal(0, SimulatedDutModel.BalancedInputCommonMode.MeasuredChannel());
        Assert.False(SimulatedDutModel.BalancedInputCommonMode.IsImpedanceFixture());
    }

    /// <summary>
    /// The device puts the section on the left input and leaves the right alone. Read by a DFT at the
    /// tone over a whole number of its periods, past the section's own start-up.
    /// </summary>
    [Theory]
    [InlineData(1_000.0)]
    [InlineData(10_000.0)]
    public async Task TheDevice_AttenuatesTheLeftInputByTheSectionsGain_AndLeavesTheRightAlone(double toneHz)
    {
        const double sampleRateHz = 48_000.0;
        var wire = await CaptureBothAsync(SimulatedDutModel.StraightWire, toneHz, sampleRateHz);
        var tied = await CaptureBothAsync(SimulatedDutModel.BalancedInputCommonMode, toneHz, sampleRateHz);

        double expected = SimulatedDut.CommonModeGain(toneHz, sampleRateHz);
        double leftRatio = Amplitude(tied.Left, toneHz, sampleRateHz) / Amplitude(wire.Left, toneHz, sampleRateHz);
        double rightRatio = Amplitude(tied.Right, toneHz, sampleRateHz) / Amplitude(wire.Right, toneHz, sampleRateHz);

        Assert.InRange(20.0 * Math.Log10(leftRatio / expected), -0.05, 0.05);
        Assert.InRange(rightRatio, 0.999999, 1.000001);
    }

    /// <summary>The tone's amplitude by a single-bin DFT over the last 0.25 s, a whole number of periods at both test tones.</summary>
    private static double Amplitude(double[] samples, double toneHz, double sampleRateHz)
    {
        int n = (int)(0.25 * sampleRateHz);
        int start = samples.Length - n;
        double re = 0.0, im = 0.0;
        for (int i = 0; i < n; i++)
        {
            double phase = 2.0 * Math.PI * toneHz * i / sampleRateHz;
            re += samples[start + i] * Math.Cos(phase);
            im += samples[start + i] * Math.Sin(phase);
        }

        return 2.0 * Math.Sqrt((re * re) + (im * im)) / n;
    }

    private static async Task<(double[] Left, double[] Right)> CaptureBothAsync(SimulatedDutModel model, double toneHz, double sampleRateHz)
    {
        var device = new SimulatedDevice(randomSeed: 7);
        await device.ConnectAsync(CancellationToken.None);

        var tone = new ChannelGeneratorConfig(Enabled: true, Tones: [new GeneratorTone(toneHz, -10.0)]);
        await device.ConfigureGeneratorAsync(new GeneratorConfig(tone, tone) { SnapToBin = false }, CancellationToken.None);

        device.SignalProfile = device.SignalProfile with
        {
            Dut = model,
            NoiseEnabled = false,
            HumEnabled = false,
            HarmonicsEnabled = false,
        };

        var config = new AcquisitionConfig(sampleRateHz, ChannelCount: 2, BlockFrameCount: 512);
        int wanted = (int)(0.5 * sampleRateHz);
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
