using Tonebench.App.Services;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// On a split bench whose generator is the slower half, a broadband stimulus stops where the
/// generator can still play -- <see cref="FrequencyResponseRequest.StimulusCeilingFor"/>. The
/// frequency response applied it; the impedance request and a stored impulse result's gate did not
/// until 2026-12-05, so an impedance chirp ran to 0.98 of the capture's Nyquist through a 48 kHz DAC.
/// </summary>
public class StimulusCeilingTests
{
    private static ImpedanceRequest Impedance(
        ImpedanceStimulus stimulus = ImpedanceStimulus.Chirp, double generatorSampleRateHz = 0.0,
        double chirpStartHz = 10.0) =>
        new(ImpedanceMethod.ReferenceResistor, stimulus, 100.0,
            RightChannelIsReference: false, 96_000.0, ResolutionMultiplier: 1,
            LevelValue: -20.0, LevelUnit: ThdSweepLevelUnit.Dbv, 0, 1, false, chirpStartHz,
            ImpedanceCalTarget.None, ImpedanceCableMode.None, FixedCableOhms: 0.0, FixedCableMillihenry: 0.0,
            AnalyzerInputOhms: null, ApplySweepGate: false, null, null)
        {
            GeneratorSampleRateHz = generatorSampleRateHz,
        };

    private static FrequencyResponseRequest Response(
        ResponseStimulus stimulus = ResponseStimulus.Chirp, double generatorSampleRateHz = 0.0) =>
        new(96_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv,
            RightChannelIsReference: false, SmoothingDenominator: 0, AverageCount: 1,
            Stimulus: stimulus, GeneratorSampleRateHz: generatorSampleRateHz);

    [Fact]
    public void AnImpedanceChirp_ThroughASlowerGenerator_EndsWhereTheFrequencyResponsesDoes()
    {
        var impedance = Impedance(generatorSampleRateHz: 48_000.0);
        var response = Response(generatorSampleRateHz: 48_000.0);

        Assert.Equal(19_200.0, impedance.ChirpEndHz, 9);
        Assert.Equal(response.ChirpEndHz, impedance.ChirpEndHz, 9);
        Assert.Equal(response.AnalysisHighHz, impedance.AnalysisHighHz, 9);
    }

    [Fact]
    public void ImpedanceNoise_ThroughASlowerGenerator_AnalysesOnlyTheBandItPlayed()
    {
        var impedance = Impedance(ImpedanceStimulus.PinkNoise, generatorSampleRateHz: 48_000.0);
        var response = Response(ResponseStimulus.PinkNoise, generatorSampleRateHz: 48_000.0);

        Assert.Equal(22_800.0, impedance.AnalysisHighHz, 9);
        Assert.Equal(response.AnalysisHighHz, impedance.AnalysisHighHz, 9);
    }

    [Fact]
    public void OnOneRate_NothingMoves()
    {
        var impedance = Impedance();

        Assert.Equal(0.98 * 96_000.0, impedance.ChirpEndHz, 9);
        Assert.Equal(0.95 * 96_000.0, impedance.AnalysisHighHz, 9);
        Assert.Equal(double.PositiveInfinity, impedance.StimulusCeilingHz);
    }

    [Fact]
    public void AnImpedanceChirpStart_IsJudgedAgainstWhereTheSweepReallyEnds()
    {
        // 2.5 kHz is a decade below 94 kHz and not below 19.2 kHz.
        Impedance(chirpStartHz: 1000.0).Validate();
        Impedance(chirpStartHz: 1000.0, generatorSampleRateHz: 48_000.0).Validate();
        Assert.Throws<ArgumentOutOfRangeException>(
            () => Impedance(chirpStartHz: 2_500.0, generatorSampleRateHz: 48_000.0).Validate());
    }

    private static ImpulseResponseParameters StoredParameters(double? generatorSampleRateHz) =>
        new(96_000.0, 1, "GeneratorVoltage", -20.0, "Dbv", 0, 1, "None", null,
            ImpulseResponseRequest.DefaultGatePreMs, ImpulseResponseRequest.DefaultGatePostMs,
            "Rectangular", ExtractHarmonics: true, MaxHarmonicOrder: 5,
            ChirpStartHz: 10.0, Stimulus: "Chirp", GeneratorSampleRateHz: generatorSampleRateHz);

    private static ImpulseResponseRequest LiveRequest(double generatorSampleRateHz) =>
        new(96_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 0, 1,
            ImpulseReferenceMode.None, null, ImpulseResponseRequest.DefaultGatePreMs,
            ImpulseResponseRequest.DefaultGatePostMs, WindowType.Rectangular,
            ExtractHarmonics: true, MaxHarmonicOrder: 5, Continuous: false, ChirpStartHz: 10.0,
            GeneratorSampleRateHz: generatorSampleRateHz);

    [Fact]
    public void AStoredImpulsesGate_IsTheGateTheRunUsed_OnASplitBenchToo()
    {
        Assert.Equal(LiveRequest(48_000.0).SweepGate, ImpulseResponseRunner.StoredSweepGate(StoredParameters(48_000.0)));
        Assert.Equal(LiveRequest(0.0).SweepGate, ImpulseResponseRunner.StoredSweepGate(StoredParameters(null)));

        // Guards the guard: the two benches' gates have to differ, or the first assertion proves nothing.
        Assert.NotEqual(LiveRequest(48_000.0).SweepGate, LiveRequest(0.0).SweepGate);
    }
}
