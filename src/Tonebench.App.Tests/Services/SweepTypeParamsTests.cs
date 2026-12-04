using System.Text.Json;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using System.Text.Json.Serialization;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device.Simulation;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// What a measurement type's <c>params_json</c> becomes when the UI saves it — the decision
/// <see cref="MeasurementSaveService.ResolveTypeParamsJson"/> makes for both the create and the
/// update endpoint.
/// </summary>
public class SweepTypeParamsTests
{
    /// <summary>
    /// The bug this pins: a sweep type saved with no explicit params_json used to fall through to
    /// the live-state snapshot, which is an <c>FftSpectrumParameters</c> — silently replacing the
    /// sweep's own settings with a different measurement's, after which nothing could read them
    /// back. A sweep's configuration is not live server state, so there is nothing to snapshot.
    /// </summary>
    [Fact]
    public async Task SweepTypeWithNoExplicitParams_KeepsWhatItAlreadyHas()
    {
        await WithSaveServiceAsync(saveService =>
        {
            const string stored = """{"startFreqHz":10,"endFreqHz":20000,"stepsPerOctave":7}""";

            string resolved = saveService.ResolveTypeParamsJson(
                requestedJson: null,
                kind: MeasurementSaveService.ThdVsFrequencyKind,
                existingParamsJson: stored,
                staged: null);

            Assert.Equal(stored, resolved);
            return Task.CompletedTask;
        });
    }

    /// <summary>
    /// A new sweep type's seeded params have to come out in the same wire shape every other
    /// params_json does — camelCase keys, enums by name. Serializing with bare defaults instead of
    /// the app's own options wrote PascalCase and a numeric window, which the browser reads as an
    /// object with none of the fields it looks for: the type came up showing SweepConfigPanel's
    /// hard-coded defaults rather than its own stored settings, and looked like it had simply not
    /// saved. Asserted on the JSON rather than a round-trip, because a round-trip through the same
    /// options would pass either way.
    /// </summary>
    [Fact]
    public async Task NewSweepType_SeedsSweepParametersInTheApisOwnWireShape()
    {
        await WithSaveServiceAsync(saveService =>
        {
            string resolved = saveService.ResolveTypeParamsJson(
                requestedJson: null,
                kind: MeasurementSaveService.ThdVsFrequencyKind,
                existingParamsJson: null,
                staged: null);

            using var document = JsonDocument.Parse(resolved);
            var root = document.RootElement;

            Assert.True(root.TryGetProperty("startFreqHz", out var start), $"expected camelCase keys, got: {resolved}");
            Assert.True(start.GetDouble() > 0);
            Assert.True(root.GetProperty("endFreqHz").GetDouble() > start.GetDouble());
            Assert.True(root.GetProperty("stepsPerOctave").GetInt32() >= 1);
            Assert.True(root.GetProperty("processLeft").GetBoolean() || root.GetProperty("processRight").GetBoolean());
            Assert.Equal(JsonValueKind.String, root.GetProperty("window").ValueKind);
            Assert.Equal(JsonValueKind.String, root.GetProperty("levelMode").ValueKind);
        });
    }

    /// <summary>
    /// The amplitude axis has its own record and its own defaults, and the seeding branch has to
    /// pick the right one off the kind — seeding a level sweep with a frequency sweep's parameters
    /// deserializes to nothing the panel can read, the exact failure the test above documents.
    /// </summary>
    [Fact]
    public async Task NewAmplitudeSweepType_SeedsItsOwnParametersNotTheFrequencySweeps()
    {
        await WithSaveServiceAsync(saveService =>
        {
            string resolved = saveService.ResolveTypeParamsJson(
                requestedJson: null,
                kind: MeasurementSaveService.ThdVsAmplitudeKind,
                existingParamsJson: null,
                staged: null);

            using var document = JsonDocument.Parse(resolved);
            var root = document.RootElement;

            Assert.Equal(1000.0, root.GetProperty("fixedFreqHz").GetDouble());
            Assert.Equal(0.001, root.GetProperty("startAmplitudeVolt").GetDouble());
            Assert.Equal(1.0, root.GetProperty("endAmplitudeVolt").GetDouble());
            Assert.True(root.GetProperty("stepsPerOctave").GetInt32() >= 1);
            Assert.True(root.GetProperty("loadOhms").GetDouble() > 0);
            Assert.Equal(JsonValueKind.String, root.GetProperty("window").ValueKind);

            // Shared with the frequency sweep -- both axes offer the generator-off residual pass.
            Assert.True(root.GetProperty("measureNoiseFloor").GetBoolean());

            // The frequency sweep's own fields must not be here — that record is a different shape.
            Assert.False(root.TryGetProperty("startFreqHz", out _), $"amplitude params carry a frequency sweep's fields: {resolved}");
            Assert.False(root.TryGetProperty("levelValue", out _));

            // Its own level mode since 2026-12-04, naming where the ladder's ends are; a new type
            // starts at the generator, as every level sweep before it did.
            Assert.Equal("GeneratorVoltage", root.GetProperty("levelMode").GetString());
            Assert.Equal(JsonValueKind.Object, root.GetProperty("levelRangeByMode").ValueKind);
        });
    }

    /// <summary>
    /// The IMD sweep is a sweep kind (same result shape) but its parameters are its own: the SMPTE
    /// pair by default, the tutorial's order defaults, and none of the THD amplitude sweep's fields.
    /// The arm has to come before the generic sweep one, or a new IMD type would be seeded with a
    /// THD amplitude sweep's JSON and start with no tones at all.
    /// </summary>
    [Fact]
    public async Task NewImdSweepType_SeedsItsOwnParametersNotTheThdSweeps()
    {
        await WithSaveServiceAsync(saveService =>
        {
            string resolved = saveService.ResolveTypeParamsJson(
                requestedJson: null,
                kind: MeasurementSaveService.ImdVsAmplitudeKind,
                existingParamsJson: null,
                staged: null);

            using var document = JsonDocument.Parse(resolved);
            var root = document.RootElement;

            Assert.Equal("Smpte", root.GetProperty("preset").GetString());
            Assert.Equal("Smpte", root.GetProperty("method").GetString());
            Assert.Equal(60.0, root.GetProperty("toneLowHz").GetDouble());
            Assert.Equal(7000.0, root.GetProperty("toneHighHz").GetDouble());
            Assert.Equal(4.0, root.GetProperty("lowToHighRatio").GetDouble());
            Assert.Equal(5, root.GetProperty("maxOrder").GetInt32());
            Assert.Equal(0.001, root.GetProperty("startLevelVolt").GetDouble());
            Assert.Equal(1.0, root.GetProperty("endLevelVolt").GetDouble());
            Assert.Equal("Hann", root.GetProperty("window").GetString());
            Assert.False(root.GetProperty("chartAutofitOnDone").GetBoolean());
            Assert.Equal(JsonValueKind.Null, root.GetProperty("maxProductFreqHz").ValueKind);

            Assert.False(root.TryGetProperty("fixedFreqHz", out _), $"IMD params carry a THD amplitude sweep's fields: {resolved}");
            Assert.False(root.TryGetProperty("startAmplitudeVolt", out _));

            // And an existing IMD type keeps what it had.
            Assert.Equal("""{"preset":"Din"}""", saveService.ResolveTypeParamsJson(null, MeasurementSaveService.ImdVsAmplitudeKind, """{"preset":"Din"}""", null));
        });
    }

    [Fact]
    public async Task ExplicitParams_AreWrittenThroughUnchanged()
    {
        await WithSaveServiceAsync(saveService =>
        {
            const string requested = """{"startFreqHz":100}""";

            Assert.Equal(requested, saveService.ResolveTypeParamsJson(
                requested, MeasurementSaveService.ThdVsFrequencyKind, existingParamsJson: null, staged: null));
            Assert.Equal(requested, saveService.ResolveTypeParamsJson(
                requested, "FFTSpectrum", existingParamsJson: """{"fftSize":4096}""", staged: null));
            return Task.CompletedTask;
        });
    }

    /// <summary>
    /// An FFT type with nothing explicit still snapshots the live pipeline — the behaviour the
    /// sweep branch had to be carved out of, kept here so carving it out did not change it.
    /// </summary>
    [Fact]
    public async Task FftTypeWithNoExplicitParams_StillSnapshotsTheLiveState()
    {
        await WithSaveServiceAsync(saveService =>
        {
            string resolved = saveService.ResolveTypeParamsJson(
                requestedJson: null,
                kind: "FFTSpectrum",
                existingParamsJson: """{"fftSize":1024}""",
                staged: null);

            var readOptions = new JsonSerializerOptions(JsonSerializerDefaults.Web);
            readOptions.Converters.Add(new JsonStringEnumConverter());
            var parameters = JsonSerializer.Deserialize<FftSpectrumParameters>(resolved, readOptions);

            Assert.NotNull(parameters);
            Assert.NotEqual(1024, parameters!.FftSize); // the live pipeline's size, not the stored one
        });
    }

    /// <summary>
    /// A connected simulated session, a migrated temp database, and a MeasurementSaveService over
    /// both. No acquisition is started — none of these paths read a capture.
    /// </summary>
    private static async Task WithSaveServiceAsync(Func<MeasurementSaveService, Task> body)
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(new SimulatedDevice(), pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        string path = Path.Combine(Path.GetTempPath(), $"tonebench-test-{Guid.NewGuid():N}.db");
        try
        {
            var factory = new SqliteConnectionFactory(new TonebenchDatabaseOptions { Path = path });
            await using (var connection = await factory.OpenAsync(CancellationToken.None))
                await new MigrationRunner().RunAsync(connection, CancellationToken.None);

            // The two settings AppJsonContext carries that params_json actually depends on:
            // camelCase (already the JsonOptions default, via JsonSerializerDefaults.Web) and enums
            // by name. Reproduced rather than referenced because AppJsonContext is internal, and its
            // source-generated resolver only matters for the trimmed publish — under test the
            // reflection resolver produces the same JSON. A bare JsonOptions writes enums as
            // numbers, which is exactly the class of bug these tests exist to catch.
            var jsonOptions = new JsonOptions();
            jsonOptions.SerializerOptions.Converters.Add(new JsonStringEnumConverter());

            var sweepRunner = new ThdSweepRunner(
                session, pipeline, new SpectrumBroadcastHub(), NullLogger<ThdSweepRunner>.Instance);
            var responseRunner = new FrequencyResponseRunner(
                session, pipeline, new SpectrumBroadcastHub(), NullLogger<FrequencyResponseRunner>.Instance);
            var steppedRunner = new SteppedResponseRunner(
                session, pipeline, new SpectrumBroadcastHub(), NullLogger<SteppedResponseRunner>.Instance);
            var saveService = new MeasurementSaveService(
                session, pipeline, sweepRunner,
                new ImdSweepRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<ImdSweepRunner>.Instance),
                responseRunner, steppedRunner,
                new CrosstalkRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<CrosstalkRunner>.Instance),
                new OutputImpedanceRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<OutputImpedanceRunner>.Instance),
                new ImpulseResponseRunner(
                    session, pipeline, new InMemoryLoopbackReferenceStore(),
                    NullLogger<ImpulseResponseRunner>.Instance),
                new ImpedanceRunner(
                    session, pipeline, new SpectrumBroadcastHub(), NullLogger<ImpedanceRunner>.Instance),
                new ProjectRepository(factory), new MeasurementRepository(factory),
                Options.Create(jsonOptions));

            await body(saveService);
        }
        finally
        {
            await pipeline.StopAsync();

            SqliteConnection.ClearAllPools();
            foreach (string candidate in new[] { path, path + "-wal", path + "-shm" })
            {
                if (File.Exists(candidate))
                    File.Delete(candidate);
            }
        }
    }

    private static Task WithSaveServiceAsync(Action<MeasurementSaveService> body) =>
        WithSaveServiceAsync(saveService =>
        {
            body(saveService);
            return Task.CompletedTask;
        });

    /// <summary>
    /// A brand-new impedance measurement starts on the global fixture calibration when one exists.
    ///
    /// <para>The alternative is a measurement with no calibration at all, which reads a plausible
    /// impedance that is wrong by the two ADC channels' mismatch and by the test leads — 8.000 ohms
    /// reading 8.303 at 4.3 degrees for a mismatch well inside what two channels can differ by. The
    /// flag is passed in rather than read inside <c>ResolveTypeParamsJson</c>, which is synchronous
    /// while the configuration database is not.</para>
    /// </summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ANewImpedanceType_AdoptsTheGlobalCalibrationOnlyWhenThereIsOne(bool available) =>
        await WithSaveServiceAsync(saveService =>
        {
            string resolved = saveService.ResolveTypeParamsJson(
                requestedJson: null,
                kind: MeasurementSaveService.ImpedanceKind,
                existingParamsJson: null,
                staged: null,
                globalCalibrationAvailable: available);

            var parameters = JsonSerializer.Deserialize<ImpedanceParameters>(
                resolved, JsonSerializerOptions.Web);

            Assert.NotNull(parameters);
            Assert.Equal(available, parameters!.UseGlobalFixture);
        });

    /// <summary>
    /// A new impedance measurement subtracts the leads when the stored calibration holds a
    /// <b>short</b>, and never merely because it holds a calibration.
    ///
    /// <para>Asked for 2026-10-21: on a sub-ohm DUT the test leads are most of the reading, so a
    /// bench that has captured a short wants it subtracted and the old <c>None</c> default is the
    /// one that silently reads high.</para>
    ///
    /// <para><b>The gate is the trap.</b> <c>ImpedanceFixtureConfig.HasCalibration</c> is true for an
    /// open on its own — its own remark says "an open alone is useful; a short alone is not" — while
    /// <c>ImpedanceConfigPanel</c> refuses to run with Measured selected and no short to subtract.
    /// Keyed on the calibration, a bench with an open and no short would get new measurements that
    /// cannot be started until the dropdown is put back, i.e. a default that is an error. The
    /// third case below is that bench.</para>
    /// </summary>
    [Theory]
    [InlineData(true, true, nameof(ImpedanceCableMode.Measured))]
    [InlineData(true, false, nameof(ImpedanceCableMode.None))]
    [InlineData(false, false, nameof(ImpedanceCableMode.None))]
    public async Task ANewImpedanceType_SubtractsTheLeadsOnlyWhenAShortIsStored(
        bool calibration, bool shortStandard, string expectedCableMode) =>
        await WithSaveServiceAsync(saveService =>
        {
            var parameters = JsonSerializer.Deserialize<ImpedanceParameters>(
                saveService.DefaultImpedanceParametersJson(
                    useGlobalFixture: calibration, globalShortAvailable: shortStandard),
                JsonSerializerOptions.Web);

            Assert.NotNull(parameters);
            Assert.Equal(expectedCableMode, parameters!.CableMode);

            // And the checkbox beside it follows the calibration, which is what it has always done.
            Assert.Equal(calibration, parameters.UseGlobalFixture);
        });

    /// <summary>
    /// A new impedance measurement's own level and averaging are the selected stimulus's slot, and
    /// every stimulus starts at the figures <c>impedance/stimulusSettings.ts</c> holds.
    ///
    /// <para><b>The fault this pins is a default written twice.</b> The authoritative
    /// <c>LevelValue</c>/<c>AverageCount</c> pair and the <c>ByStimulus</c> map both describe the
    /// stimulus that is selected, so a figure typed into one and not the other makes a brand-new
    /// measurement whose panel disagrees with its own memory the first time the stimulus dropdown is
    /// turned and back. Both now come from <see cref="ImpedanceStimulusDefaults.ForNewMeasurement"/>,
    /// and this is what says so.</para>
    ///
    /// <para>The figures themselves were measured on a QA403 against a sub-ohm fixture on 2026-10-21
    /// and asked for that day: 6 dBV for the chirp and pink noise, -20 dBV for the stepped sine,
    /// which reads the same coherence some 30 dB quieter because it puts all of its energy on one bin
    /// at a time. They are duplicated in the TypeScript table, which is why they are asserted here as
    /// values rather than against themselves.</para>
    /// </summary>
    [Fact]
    public async Task ANewImpedanceType_SeedsItsLevelAndAveragingFromTheSelectedStimulusSlot() =>
        await WithSaveServiceAsync(saveService =>
        {
            var parameters = JsonSerializer.Deserialize<ImpedanceParameters>(
                saveService.DefaultImpedanceParametersJson(useGlobalFixture: false),
                JsonSerializerOptions.Web);

            Assert.NotNull(parameters);

            // The slot the selected stimulus is stored under, whichever stimulus that is.
            ImpedanceStimulusSlot? selected = parameters!.Stimulus switch
            {
                nameof(ImpedanceStimulus.Chirp) => parameters.ByStimulus?.Chirp,
                nameof(ImpedanceStimulus.PinkNoise) => parameters.ByStimulus?.PinkNoise,
                nameof(ImpedanceStimulus.SteppedSine) => parameters.ByStimulus?.SteppedSine,
                _ => null,
            };

            Assert.NotNull(selected);
            Assert.Equal(selected!.LevelValue, parameters.LevelValue);
            Assert.Equal(selected.LevelUnit, parameters.LevelUnit);
            Assert.Equal(selected.AverageCount, parameters.AverageCount);
            Assert.Equal(selected.SmoothingDenominator, parameters.SmoothingDenominator);

            // And the table itself, so a stimulus cannot quietly lose its own level.
            Assert.Equal(6.0, parameters.ByStimulus!.Chirp!.LevelValue);
            Assert.Equal(6.0, parameters.ByStimulus.PinkNoise!.LevelValue);
            Assert.Equal(-20.0, parameters.ByStimulus.SteppedSine!.LevelValue);

            // Every one of them in dBV: a negative level is only legal in that unit, and the
            // request refuses a non-positive volt or millivolt amplitude outright.
            foreach (ImpedanceStimulusSlot slot in
                     new[] { parameters.ByStimulus.Chirp, parameters.ByStimulus.PinkNoise, parameters.ByStimulus.SteppedSine })
            {
                Assert.Equal(nameof(ThdSweepLevelUnit.Dbv), slot.LevelUnit);
            }
        });

    /// <summary>
    /// And an existing type keeps whatever it was saved with — the default only ever applies to a
    /// type being created, or the user's own choice would be overwritten every time the settings
    /// were re-resolved.
    /// </summary>
    [Fact]
    public async Task AnExistingImpedanceType_KeepsItsOwnChoice() =>
        await WithSaveServiceAsync(saveService =>
        {
            string existing = saveService.DefaultImpedanceParametersJson(useGlobalFixture: false);
            string resolved = saveService.ResolveTypeParamsJson(
                requestedJson: null,
                kind: MeasurementSaveService.ImpedanceKind,
                existingParamsJson: existing,
                staged: null,
                globalCalibrationAvailable: true);

            Assert.Equal(existing, resolved);
        });
}
