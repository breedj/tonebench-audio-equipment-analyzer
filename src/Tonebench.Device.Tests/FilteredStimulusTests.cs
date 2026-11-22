using Tonebench.Device;
using Tonebench.Device.Hardware;
using Tonebench.Device.Simulation;

namespace Tonebench.Device.Tests;

/// <summary>
/// The device half of the generator's filter: that a filtered stimulus is played from its table by
/// <b>both</b> synthesizers, that the kind underneath is left intact, and that the output range
/// reads the table's own measured peak.
///
/// <para>Both synthesizers for the reason <see cref="ChirpFormulaAgreementTests"/> exists: a
/// simulator that played the unfiltered stimulus while the hardware played the filtered one would
/// be a DUT that behaves differently under <c>--simulate</c>, and nothing on screen would say so.
/// The table itself is built in the App layer, which is the only place that can see both a config
/// and <c>Tonebench.Dsp</c>; what is pinned here is that the device plays it.</para>
/// </summary>
public class FilteredStimulusTests
{
    private const double Rate = 48_000.0;

    /// <summary>A table that is obviously not any stimulus, so playing the kind underneath cannot pass.</summary>
    private static FilteredStimulusTable Table(int frames = 64)
    {
        var samples = new float[frames];
        for (int i = 0; i < frames; i++)
            samples[i] = 0.1f * (i + 1);
        return new FilteredStimulusTable(samples, samples[^1], Rate);
    }

    private static ChannelGeneratorConfig Square(FilteredStimulusTable? table = null) =>
        new(true, [])
        {
            Kind = GeneratorKind.Square,
            Wave = new PeriodicWaveSettings { FrequencyHz = 1000.0, LevelDbv = 0.0, DutyPercent = 50.0 },
            FilteredTable = table,
        };

    [Fact]
    public void TheHardwareSynthesizerPlaysTheTableRatherThanTheKindUnderneath()
    {
        var table = Table();
        var channel = Square(table);
        var waveform = new Qa40xGeneratorWaveform(new Random(1), Rate);

        for (int i = 0; i < table.Frames; i++)
            Assert.Equal(table.Samples[i], waveform.ComputeSample(channel, i), 6);

        // And it loops on the frame index, so the repeat lands on exactly the same frame however
        // long the stream has been running.
        Assert.Equal(table.Samples[0], waveform.ComputeSample(channel, table.Frames), 6);
        Assert.Equal(table.Samples[3], waveform.ComputeSample(channel, (table.Frames * 1000L) + 3), 6);
    }

    [Fact]
    public void TheSimulatorPlaysTheSameTable()
    {
        var table = Table();
        var channel = Square(table);
        var synthesizer = new SignalSynthesizer(new Random(1), Rate);
        var profile = new SimulatedSignalProfile { GeneratorLeft = channel, NoiseEnabled = false };

        for (int i = 0; i < table.Frames; i++)
            Assert.Equal(table.Samples[i], synthesizer.ComputeChannelSample(profile, i, 0), 6);
    }

    [Fact]
    public void ASilencedChannelPlaysSilenceEvenWithATableOnIt()
    {
        var channel = Square(Table()) with { Enabled = false };
        Assert.Equal(0.0, new Qa40xGeneratorWaveform(new Random(1), Rate).ComputeSample(channel, 5));
    }

    [Fact]
    public void TheKindAndItsSettingsSurviveUnderneath_SoEverythingThatReadsThemStillWorks()
    {
        // Status, the scope's stimulus trigger, the Gen tile and the Save path all read what the
        // stimulus IS. A filtered channel has to go on answering them.
        var channel = Square(Table());
        Assert.Equal(GeneratorKind.Square, channel.Kind);
        Assert.Equal(1000.0, channel.Wave!.FrequencyHz);
        Assert.Equal(PeriodicWave.PeriodFrames(1000.0, Rate), StimulusPeriod.Frames(channel, Rate));
    }

    [Fact]
    public void TheOutputRangeReadsTheTablesOwnMeasuredPeak()
    {
        // The figure the DAC has to clear is the filtered one, and it is measured rather than
        // derived -- band-limiting a square raises its peak, so a range taken from the unfiltered
        // level would clip the very stimulus the filter was added to clean up.
        var table = new FilteredStimulusTable(new float[] { 0.1f, -1.75f, 0.2f }, 1.75, Rate);
        Assert.Equal(1.75, OutputRangeSelector.RequiredPeakVolts(Square(table), Rate), 9);

        // Without one, the kind's own rule: a square's peak is its rms.
        Assert.Equal(
            PeriodicWave.PeakVolts(GeneratorKind.Square, 0.0),
            OutputRangeSelector.RequiredPeakVolts(Square(), Rate),
            9);
    }

    [Fact]
    public void AToneCarriesItsPhaseIntoBothSynthesizers()
    {
        // The closed-form half of the filter: a tone list is filtered by scaling each tone and
        // advancing its phase, so both synthesizers have to read the phase or the simulator plays a
        // different stimulus from the hardware.
        var channel = new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, 0.0, Math.PI / 2.0)]);

        var hardware = new Qa40xGeneratorWaveform(new Random(1), Rate);
        var synthesizer = new SignalSynthesizer(new Random(1), Rate);
        var profile = new SimulatedSignalProfile
        {
            GeneratorLeft = channel,
            NoiseEnabled = false,
            HarmonicsEnabled = false,
        };

        // cos(0 + pi/2) = 0, where an unshifted tone would start at its own peak.
        Assert.Equal(0.0, hardware.ComputeSample(channel, 0), 9);
        Assert.Equal(0.0, synthesizer.ComputeChannelSample(profile, 0, 0), 9);

        for (int i = 0; i < 64; i++)
            Assert.Equal(hardware.ComputeSample(channel, i), synthesizer.ComputeChannelSample(profile, i, 0), 9);
    }

    [Fact]
    public void StimulusPeriodSynthesizesThroughTheDevicesOwnWaveform()
    {
        // The narrow door the App layer uses to pre-filter: what it gets back has to be exactly
        // what the DAC would have been handed, or the filtered stimulus is not the stimulus.
        var channel = Square();
        double[] period = Assert.IsType<double[]>(StimulusPeriod.Synthesize(channel, Rate));

        var waveform = new Qa40xGeneratorWaveform(new Random(1), Rate);
        Assert.Equal(PeriodicWave.PeriodFrames(1000.0, Rate), period.Length);
        for (int i = 0; i < period.Length; i++)
            Assert.Equal(waveform.ComputeSample(channel, i), period[i], 12);
    }

    [Fact]
    public void StimulusPeriodIgnoresATableAlreadyOnTheChannel_SoFilteringTwiceIsNotPossible()
    {
        var plain = StimulusPeriod.Synthesize(Square(), Rate)!;
        var withTable = StimulusPeriod.Synthesize(Square(Table()), Rate)!;
        Assert.Equal(plain, withTable);
    }

    [Fact]
    public void StimulusPeriodAnswersNothingForAStimulusWithNoRepeat()
    {
        var continuous = new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.WhiteNoise,
            Noise = new WhiteNoiseSettings { LevelDbv = -20.0 },
        };
        Assert.Null(StimulusPeriod.Synthesize(continuous, Rate));
        Assert.Null(StimulusPeriod.Frames(continuous, Rate));

        // A plain tone has no whole-frame period either, and does not need one: the filter handles
        // it in closed form, which is exact rather than merely good.
        var tone = new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -10.0)]);
        Assert.Null(StimulusPeriod.Frames(tone, Rate));
        Assert.True(StimulusPeriod.HasClosedFormFilter(tone.Kind));
    }

    [Fact]
    public void StimulusPeriodRefusesAPeriodLongerThanItsBound()
    {
        var chirp = new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.EchoChirp,
            Chirp = new EchoChirpSettings
            {
                StartFrequencyHz = 20.0,
                EndFrequencyHz = 20000.0,
                RepeatFrames = 1 << 20,
                AmplitudeDbv = -10.0,
            },
        };

        Assert.NotNull(StimulusPeriod.Synthesize(chirp, Rate));
        Assert.Null(StimulusPeriod.Synthesize(chirp, Rate, maxFrames: 1000));
    }
}
