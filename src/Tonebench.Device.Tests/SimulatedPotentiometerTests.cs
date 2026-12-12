using Tonebench.Device.Simulation;

namespace Tonebench.Device.Tests;

/// <summary>
/// The simulated stereo pot: its schedule and its law as numbers, then the device applying them —
/// the one model on both inputs, checked sample for sample against the same stream through a
/// straight wire.
/// </summary>
public class SimulatedPotentiometerTests
{
    private const double SampleRateHz = 48_000.0;

    [Fact]
    public void TheDefaultSchedule_RestsTurnsDownRestsAndTurnsBackUp()
    {
        var pot = SimulatedPotentiometer.Default;

        Assert.Equal(24.0, pot.StrokeSeconds, 9);
        Assert.Equal(56.0, pot.PeriodSeconds, 9);

        // The rest at the top is where a run takes its reference.
        Assert.Equal(0.0, pot.LeftAttenuationDbAt(0.0));
        Assert.Equal(0.0, pot.LeftAttenuationDbAt(5.999));

        // 4 dB a second down to the end stop...
        Assert.Equal(-4.0, pot.LeftAttenuationDbAt(7.0), 9);
        Assert.Equal(-48.0, pot.LeftAttenuationDbAt(18.0), 9);
        Assert.Equal(-96.0, pot.LeftAttenuationDbAt(30.0), 9);

        // ...two seconds there, and back up at the same rate.
        Assert.Equal(-96.0, pot.LeftAttenuationDbAt(31.5), 9);
        Assert.Equal(-56.0, pot.LeftAttenuationDbAt(42.0), 9);
        Assert.Equal(0.0, pot.LeftAttenuationDbAt(55.9999), 3);

        // And round again, so a long run strokes the pot more than once.
        Assert.Equal(pot.LeftAttenuationDbAt(18.0), pot.LeftAttenuationDbAt(18.0 + pot.PeriodSeconds), 9);
    }

    [Fact]
    public void TheTrackingError_IsNothingAtTheTop_OneDbAtTheOnset_AndGrowsBelowIt()
    {
        var pot = SimulatedPotentiometer.Default;

        Assert.Equal(0.0, pot.TrackingErrorDb(0.0), 12);
        Assert.True(pot.TrackingErrorDb(-20.0) < 0.1);
        Assert.Equal(1.0, pot.TrackingErrorDb(-50.0), 12);
        Assert.True(pot.TrackingErrorDb(-60.0) > 1.0, "the default tolerance of ±1 dB down to −60 dB has to be exceeded");

        double previous = 0.0;
        for (double db = -1.0; db >= -96.0; db -= 1.0)
        {
            double error = pot.TrackingErrorDb(db);
            Assert.True(error > previous, $"not growing at {db} dB");
            previous = error;
        }
    }

    [Fact]
    public void TheRightGang_IsTheLeftPlusTheMismatchLessTheError()
    {
        var pot = SimulatedPotentiometer.Default;

        // At the top only the mismatch separates them: what a reference taken there removes.
        Assert.Equal(0.3, pot.RightAttenuationDb(0.0), 12);

        // Below, left minus right less the mismatch is the tracking error exactly.
        foreach (double left in new[] { -10.0, -40.0, -50.0, -80.0 })
            Assert.Equal(pot.TrackingErrorDb(left), left - pot.RightAttenuationDb(left) + pot.MismatchDb, 12);

        var (gainLeft, gainRight) = pot.GainsAt(18.0);
        Assert.Equal(-48.0, 20.0 * Math.Log10(gainLeft), 9);
        Assert.Equal(pot.RightAttenuationDb(-48.0), 20.0 * Math.Log10(gainRight), 9);
    }

    [Fact]
    public void ASchedule_ThatCannotBeTurned_IsRefusedRatherThanDividingByZero()
    {
        Assert.Throws<InvalidOperationException>(() => (SimulatedPotentiometer.Default with { RateDbPerSecond = 0.0 }).LeftAttenuationDbAt(1.0));
        Assert.Throws<InvalidOperationException>(() => (SimulatedPotentiometer.Default with { EndStopDb = 0.0 }).LeftAttenuationDbAt(1.0));
    }

    [Fact]
    public void TheModel_IsNotADut_AndIsTheOnlyOneOnBothChannels()
    {
        Assert.True(SimulatedDutModel.StereoPotentiometer.IsStereoPotentiometer());
        Assert.Null(SimulatedDut.For(SimulatedDutModel.StereoPotentiometer, SampleRateHz));
        Assert.False(SimulatedDutModel.StereoPotentiometer.IsImpedanceFixture());

        foreach (var model in Enum.GetValues<SimulatedDutModel>().Where(m => m != SimulatedDutModel.StereoPotentiometer))
            Assert.False(model.IsStereoPotentiometer());
    }

    /// <summary>
    /// The device applies the schedule to both channels, sample for sample: the same stream through
    /// a straight wire, scaled by each gang's gain at that frame, is what comes back. A fast schedule
    /// — down 40 dB and back up inside a third of a second — so the whole stroke is inside the
    /// capture; noise, hum and harmonics off so the two streams are otherwise identical.
    /// </summary>
    [Fact]
    public async Task TheDevice_ScalesEachChannelByItsOwnGang_AtEveryFrame()
    {
        var fast = new SimulatedPotentiometer
        {
            HoldTopSeconds = 0.02,
            RateDbPerSecond = 300.0,
            EndStopDb = -40.0,
            HoldBottomSeconds = 0.02,
            MismatchDb = 0.3,
            ErrorOnsetDb = -20.0,
        };

        double seconds = fast.PeriodSeconds + 0.05;
        var wire = await CaptureBothAsync(SimulatedDutModel.StraightWire, fast, seconds);
        var turned = await CaptureBothAsync(SimulatedDutModel.StereoPotentiometer, fast, seconds);

        int frames = Math.Min(wire.Left.Length, turned.Left.Length);
        double worstLeft = 0.0, worstRight = 0.0, deepest = 0.0;
        for (int i = 0; i < frames; i++)
        {
            var (gainLeft, gainRight) = fast.GainsAt(i / SampleRateHz);
            worstLeft = Math.Max(worstLeft, Math.Abs(turned.Left[i] - (wire.Left[i] * gainLeft)));
            worstRight = Math.Max(worstRight, Math.Abs(turned.Right[i] - (wire.Right[i] * gainRight)));
            deepest = Math.Min(deepest, fast.LeftAttenuationDbAt(i / SampleRateHz));
        }

        Assert.Equal(-40.0, deepest, 6);

        // A float's rounding of a 0.14 V peak tone: about 1e-8, against 0.14 V of signal.
        Assert.True(worstLeft < 1e-6, $"left departs from the schedule by {worstLeft:E2} V");
        Assert.True(worstRight < 1e-6, $"right departs from the schedule by {worstRight:E2} V");
    }

    private static async Task<(double[] Left, double[] Right)> CaptureBothAsync(
        SimulatedDutModel model, SimulatedPotentiometer pot, double seconds)
    {
        var device = new SimulatedDevice(randomSeed: 7);
        await device.ConnectAsync(CancellationToken.None);

        var tone = new ChannelGeneratorConfig(Enabled: true, Tones: [new GeneratorTone(1000.0, -10.0)]);
        await device.ConfigureGeneratorAsync(new GeneratorConfig(tone, tone) { SnapToBin = false }, CancellationToken.None);

        device.SignalProfile = device.SignalProfile with
        {
            Dut = model,
            Potentiometer = pot,
            NoiseEnabled = false,
            HumEnabled = false,
            HarmonicsEnabled = false,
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
