using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.Device.Tests;

/// <summary>
/// The simulator's tape transport is the end-to-end oracle of the wow and flutter measurement: its
/// tone's frequency is a closed form, so the demodulator and the analysis have to read back exactly
/// the speed error and the two lines it was given.
/// </summary>
public class SimulatedTapeTransportTests
{
    [Fact]
    public void ThirtySecondsOfTheTransport_ReadsItsSpeedError_AndBothLinesAtTheirDepths()
    {
        const double fs = 48000.0;
        var source = new SimulatedExternalSource(SimulatedExternalSourceModel.TapeTransport, fs);
        var demod = new FrequencyDemodulator(fs, SimulatedExternalSource.TapeCarrierHz);
        var deviation = new List<float>();
        var block = new float[4096 * 2];
        long frame = 0;
        for (int b = 0; b < (int)(30.0 * fs / 4096); b++)
        {
            for (int i = 0; i < 4096; i++, frame++)
            {
                block[2 * i] = (float)source.Sample(frame, 0);
                block[(2 * i) + 1] = (float)source.Sample(frame, 1);
            }

            demod.Write(block, 2, 1, 1.0, false, deviation);
        }

        var a = WowFlutter.Analyse(deviation.ToArray(), demod.OutputRateHz, SimulatedExternalSource.TapeCarrierHz);

        Assert.Equal(0.300, a.Readings.SpeedErrorPercent!.Value, 0.002);
        var wow = a.Peaks.OrderBy(p => Math.Abs(p.FrequencyHz - SimulatedExternalSource.TapeWowHz)).First();
        var flutter = a.Peaks.OrderBy(p => Math.Abs(p.FrequencyHz - SimulatedExternalSource.TapeFlutterHz)).First();
        Assert.Equal(SimulatedExternalSource.TapeWowHz, wow.FrequencyHz, 0.01);
        Assert.Equal(0.100, wow.Percent, 0.002);
        Assert.Equal(9.6, flutter.FrequencyHz, 0.01);
        Assert.Equal(0.050, flutter.Percent, 0.001);

        // The weighted figure is the two lines through the weighting: 0.1 % at 0.556 Hz is 8.4 dB
        // down and 0.05 % at 9.6 Hz about 2 dB down, so the flutter line carries most of it.
        double expectedRms = Math.Sqrt(
            Math.Pow(0.100 / Math.Sqrt(2.0) * Math.Pow(10.0, WowFlutter.WeightingDb(SimulatedExternalSource.TapeWowHz) / 20.0), 2)
            + Math.Pow(0.050 / Math.Sqrt(2.0) * Math.Pow(10.0, WowFlutter.WeightingDb(9.6) / 20.0), 2));
        Assert.Equal(expectedRms, a.Readings.WeightedRmsPercent!.Value, expectedRms * 0.03);
    }

    [Fact]
    public void BothChannelsCarryTheSameTone()
    {
        var source = new SimulatedExternalSource(SimulatedExternalSourceModel.TapeTransport, 48000.0);
        for (long f = 0; f < 5000; f += 37)
            Assert.Equal(source.Sample(f, 0), source.Sample(f, 1));
    }
}
