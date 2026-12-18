using Tonebench.Device.Simulation;

namespace Tonebench.Device.Tests;

/// <summary>
/// The simulated supply-ripple bench: the coupling section as numbers, then the device putting the
/// probed rail on the right input and the rejected ripple on the left. The PSRR the FFT screen's
/// Ripple tab reads against it is <c>-20 log10</c> of <see cref="SimulatedSupplyRipple.CouplingGain"/>.
/// </summary>
public class SimulatedSupplyRippleTests
{
    private static double Db(double gain) => 20.0 * Math.Log10(gain);

    /// <summary>A tone on no ripple line of either mains frequency.</summary>
    private const double ToneHz = 1_030.0;

    [Theory]
    [InlineData(48_000.0)]
    [InlineData(192_000.0)]
    public void TheCoupling_IsThirtyDbDown_ThreeMoreAtItsCorner_AndFallsAnOctaveAtATime(double sampleRateHz)
    {
        Assert.Equal(SimulatedSupplyRipple.RejectionDb, Db(SimulatedSupplyRipple.CouplingGain(0.5, sampleRateHz)), 1);
        Assert.Equal(SimulatedSupplyRipple.RejectionDb - 3.01, Db(SimulatedSupplyRipple.CouplingGain(SimulatedSupplyRipple.DecouplingCornerHz, sampleRateHz)), 1);

        double octave = Db(SimulatedSupplyRipple.CouplingGain(800.0, sampleRateHz)) - Db(SimulatedSupplyRipple.CouplingGain(400.0, sampleRateHz));
        Assert.InRange(octave, -6.1, -5.9);

        // The figure the DUT list quotes: 44.2 dB at 100 Hz.
        Assert.InRange(Db(SimulatedSupplyRipple.CouplingGain(100.0, sampleRateHz)), -44.2, -44.1);
    }

    [Fact]
    public void TheRailsLines_AreASawtooths()
    {
        // 2 V peak to peak: Vpp / pi peak on the first line, -6.93 dBV RMS, and 1/k after it.
        Assert.Equal(-6.93, SimulatedSupplyRipple.RailLineDbv(1), 2);
        Assert.Equal(SimulatedSupplyRipple.RailLineDbv(1) - Db(3.0), SimulatedSupplyRipple.RailLineDbv(3), 9);
    }

    /// <summary>
    /// The right input is the rail through the probe, whatever the generator plays, and the left is
    /// the generator plus the rail through the coupling: each ripple line on the left is the same line
    /// on the right, times the probe ratio, times the coupling gain at its frequency.
    /// </summary>
    [Theory]
    [InlineData(50.0)]
    [InlineData(60.0)]
    public async Task TheDevice_ProbesTheRailOnTheRight_AndCouplesItOntoTheLeft(double mainsHz)
    {
        const double sampleRateHz = 48_000.0;
        var (left, right) = await CaptureBothAsync(mainsHz, sampleRateHz);

        for (int k = 1; k <= 4; k++)
        {
            double freqHz = k * 2.0 * mainsHz;
            double rail = Amplitude(right, freqHz, sampleRateHz) * SimulatedSupplyRipple.ProbeRatio;
            double output = Amplitude(left, freqHz, sampleRateHz);

            double expectedRailDbv = SimulatedSupplyRipple.RailLineDbv(k);
            Assert.InRange(Db(rail / Math.Sqrt(2.0)) - expectedRailDbv, -0.01, 0.01);

            double psrrDb = Db(rail / output);
            double expectedPsrrDb = -Db(SimulatedSupplyRipple.CouplingGain(freqHz, sampleRateHz));
            Assert.InRange(psrrDb - expectedPsrrDb, -0.01, 0.01);
        }

        // The generator's tone reaches the left and not the right: the right is the probe. Not 1 kHz,
        // which is the tenth ripple line on a 50 Hz bench and so is on the right input too.
        Assert.InRange(Db(Amplitude(left, ToneHz, sampleRateHz) / Math.Sqrt(2.0)), -10.01, -9.99);
        Assert.True(Amplitude(right, ToneHz, sampleRateHz) < 1e-9);
    }

    /// <summary>A line's amplitude by a single-bin DFT over the last second, a whole number of periods at every line used.</summary>
    private static double Amplitude(double[] samples, double freqHz, double sampleRateHz)
    {
        int n = (int)sampleRateHz;
        int start = samples.Length - n;
        double re = 0.0, im = 0.0;
        for (int i = 0; i < n; i++)
        {
            double phase = 2.0 * Math.PI * freqHz * i / sampleRateHz;
            re += samples[start + i] * Math.Cos(phase);
            im += samples[start + i] * Math.Sin(phase);
        }

        return 2.0 * Math.Sqrt((re * re) + (im * im)) / n;
    }

    private static async Task<(double[] Left, double[] Right)> CaptureBothAsync(double mainsHz, double sampleRateHz)
    {
        var device = new SimulatedDevice(randomSeed: 7);
        await device.ConnectAsync(CancellationToken.None);

        var tone = new ChannelGeneratorConfig(Enabled: true, Tones: [new GeneratorTone(ToneHz, -10.0)]);
        await device.ConfigureGeneratorAsync(new GeneratorConfig(tone, tone) { SnapToBin = false }, CancellationToken.None);

        device.SignalProfile = device.SignalProfile with
        {
            Dut = SimulatedDutModel.SupplyRipple,
            HumFundamentalHz = mainsHz,
            NoiseEnabled = false,
            HumEnabled = false,
            HarmonicsEnabled = false,
        };

        var config = new AcquisitionConfig(sampleRateHz, ChannelCount: 2, BlockFrameCount: 512);
        int wanted = (int)(1.5 * sampleRateHz);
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
