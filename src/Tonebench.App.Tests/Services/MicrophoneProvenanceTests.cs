using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The microphone a result was measured through, recorded with it -- and the two places allowed to
/// measure without one.
/// </summary>
public class MicrophoneProvenanceTests
{
    /// <summary>
    /// Every parameters record that records the external gain records the microphones too: both are
    /// a statement about what sat in front of the inputs, and CLAUDE.md's rule is that a field missing
    /// from one of these records is not an error but a silent default. A seventeenth kind must not be
    /// able to forget.
    /// </summary>
    [Fact]
    public void EveryKindThatRecordsTheExternalGain_AlsoRecordsTheMicrophones()
    {
        var carrying = typeof(FftSpectrumParameters).Assembly
            .GetTypes()
            .Where(t => t.GetProperty("ExternalGainLeftDb") is not null)
            .ToList();

        Assert.True(carrying.Count >= 16, $"only {carrying.Count} kinds record the external gain");

        foreach (Type type in carrying)
        {
            PropertyInfo? microphones = type.GetProperty("Microphones");
            Assert.True(microphones is not null, $"{type.Name} records the external gain but not the microphones.");
            Assert.Equal(typeof(MicrophoneProvenance), microphones!.PropertyType);
        }
    }

    [Fact]
    public void NoMicrophoneOnEitherInput_IsNoProvenanceAtAll()
    {
        Assert.Null(MicrophoneProvenance.Of(null, null));

        var mic = new MicrophoneEntry("UMIK-1", [new MicCalPoint(20, 0, null), new MicCalPoint(20000, 0, null)], 11.9);
        var provenance = MicrophoneProvenance.Of(mic, null)!;
        Assert.Equal(new MicrophoneUsed("UMIK-1", 11.9), provenance.Left);
        Assert.Null(provenance.Right);
    }

    /// <summary>
    /// Only the calibrations of the analyzer itself may measure without the microphone, and each one
    /// names why. Every runner inherits the live options with a <c>with</c>-expression, so a runner
    /// that "tidied up" by switching it off would quietly report an uncorrected acoustic measurement
    /// -- the opposite of the weighting, which every runner must switch off and
    /// <c>RunnerAnalysisFilterTests</c> pins the other way.
    /// </summary>
    [Fact]
    public void OnlyTheAnalyzersOwnCalibrations_SwitchTheMicrophoneOff()
    {
        string[] allowed = ["ImpulseResponseRunner.cs", "SoundCardCalibrationRunner.cs"];
        var sites = new List<string>();

        foreach (string path in Directory.EnumerateFiles(AppSourceDirectory(), "*.cs", SearchOption.AllDirectories))
        {
            if (path.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}", StringComparison.Ordinal)
                || path.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}", StringComparison.Ordinal))
                continue;

            if (Regex.IsMatch(File.ReadAllText(path), @"\bIgnoreMicrophone\s*="))
                sites.Add(Path.GetFileName(path));
        }

        Assert.Equal(allowed.Order(), sites.Distinct().Order());
    }

    /// <summary>
    /// A saved FFT capture names the microphone stamped on its own snapshot -- not the one assigned
    /// at the moment Save is pressed, which may have been changed since.
    /// </summary>
    [Fact]
    public async Task AnFftSave_RecordsTheMicrophoneItsTraceWasCorrectedThrough()
    {
        var mic = new MicrophoneEntry("Desk UMIK", [new MicCalPoint(20, 1.0, null), new MicCalPoint(20000, 1.0, null)], 11.9);
        var microphones = new MicrophoneSetting();
        microphones.Set(enabled: true, mic, null);

        var pipeline = new SpectrumPipeline(
            new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance, microphones: microphones);
        var session = new DeviceSessionService(new SimulatedDevice(randomSeed: 1), pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        string path = Path.Combine(Path.GetTempPath(), $"tonebench-test-{Guid.NewGuid():N}.db");
        try
        {
            var factory = new SqliteConnectionFactory(new TonebenchDatabaseOptions { Path = path });
            await using (var connection = await factory.OpenAsync(CancellationToken.None))
                await new MigrationRunner().RunAsync(connection, CancellationToken.None);

            var jsonOptions = new JsonOptions();
            jsonOptions.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
            var projects = new ProjectRepository(factory);
            var measurements = new MeasurementRepository(factory);
            var saveService = new MeasurementSaveService(
                session, pipeline,
                new ThdSweepRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<ThdSweepRunner>.Instance),
                new ImdSweepRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<ImdSweepRunner>.Instance),
                new FrequencyResponseRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<FrequencyResponseRunner>.Instance),
                new SteppedResponseRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<SteppedResponseRunner>.Instance),
                new CrosstalkRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<CrosstalkRunner>.Instance),
                new OutputImpedanceRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<OutputImpedanceRunner>.Instance),
                new ImpulseResponseRunner(session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance),
                new ImpedanceRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<ImpedanceRunner>.Instance),
                projects, measurements, Options.Create(jsonOptions), microphones: microphones);

            var staged = new StagedMeasurementConfig(
                48_000.0, 1, 0.0, true,
                new GeneratorChannelRequest(true, [new GeneratorToneRequest(1000.0, -10.0)]),
                new GeneratorChannelRequest(false, []),
                true);
            long projectId = await projects.CreateProjectAsync("mic", null, CancellationToken.None);
            long typeId = await projects.CreateTypeAsync(
                projectId, "FFT", "fft", null, saveService.BuildCurrentParametersJson(staged), CancellationToken.None);

            pipeline.Options = pipeline.Options with { FftSize = 8192, Averaging = AveragingMode.Off, SingleShot = true };
            await session.StartAcquisitionAsync(
                new AcquisitionConfig(48_000.0, ChannelCount: 1, BlockFrameCount: DeviceSessionService.MinBlockFrameCount),
                CancellationToken.None);
            try
            {
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                while (!pipeline.SingleShotComplete)
                    await Task.Delay(20, timeout.Token);
            }
            finally
            {
                await session.StopAcquisitionAsync();
            }

            // Changed after the capture, without a re-analysis: the save must still name the
            // microphone that is *in* the trace.
            microphones.Set(enabled: false, mic, null);

            long resultId = await saveService.SaveAsync(typeId, "capture", null, null, CancellationToken.None);
            var detail = await measurements.GetResultAsync(resultId, CancellationToken.None);

            var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
            options.Converters.Add(new JsonStringEnumConverter());
            var parameters = JsonSerializer.Deserialize<FftSpectrumParameters>(detail!.ParamsJson, options)!;

            Assert.Equal(new MicrophoneUsed("Desk UMIK", 11.9), parameters.Microphones?.Left);
            Assert.Null(parameters.Microphones?.Right);

            // The sensitivity is a declared scalar applied nowhere in the pipeline: edited on the
            // same microphone after the capture, it changes no correction and re-analyses nothing,
            // and the dB SPL axis converts the screen with the edited figure -- so the save records
            // that one. The 2026-12-17 check stored 12.6 beside a screen drawn at 25.2, 6 dB apart.
            microphones.Set(enabled: true, mic with { SensitivityMvPerPa = 23.8 }, null);
            long edited = await saveService.SaveAsync(typeId, "edited sensitivity", null, null, CancellationToken.None);
            var editedParameters = JsonSerializer.Deserialize<FftSpectrumParameters>(
                (await measurements.GetResultAsync(edited, CancellationToken.None))!.ParamsJson, options)!;
            Assert.Equal(new MicrophoneUsed("Desk UMIK", 23.8), editedParameters.Microphones?.Left);

            // A different microphone in force now is not the one in the trace: the stamp stands.
            microphones.Set(enabled: true, mic with { Name = "Other mic", SensitivityMvPerPa = 50.0 }, null);
            long swapped = await saveService.SaveAsync(typeId, "other microphone", null, null, CancellationToken.None);
            var swappedParameters = JsonSerializer.Deserialize<FftSpectrumParameters>(
                (await measurements.GetResultAsync(swapped, CancellationToken.None))!.ParamsJson, options)!;
            Assert.Equal(new MicrophoneUsed("Desk UMIK", 11.9), swappedParameters.Microphones?.Left);

            // And a type's own params_json is a template, never a record of a run.
            var template = JsonSerializer.Deserialize<FftSpectrumParameters>(
                saveService.BuildCurrentParametersJson(staged), options)!;
            Assert.Null(template.Microphones);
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

    /// <summary>
    /// The status bar's chip reads the polled device status, never the library document, so the
    /// assignment has to ride on it -- including the switch, which is what decides whether the chip
    /// is drawn at all.
    /// </summary>
    [Fact]
    public void TheDeviceStatus_CarriesTheSwitchAndEachInputsMicrophone()
    {
        var mic = new MicrophoneEntry("UMIK-1", [new MicCalPoint(20, 0, null), new MicCalPoint(20000, 0, null)]);
        var microphones = new MicrophoneSetting();
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        using var session = new DeviceSessionService(
            AnalyzerDeviceFactory.Pinned(new SimulatedDevice(randomSeed: 1)), pipeline, new CaptureDelaySetting(),
            NullLogger<DeviceSessionService>.Instance, microphones: microphones);

        var off = session.GetStatus();
        Assert.False(off.MicrophonesEnabled);
        Assert.Null(off.MicrophoneLeft);

        microphones.Set(enabled: true, null, mic);
        var on = session.GetStatus();
        Assert.True(on.MicrophonesEnabled);
        Assert.Null(on.MicrophoneLeft);
        Assert.Equal("UMIK-1", on.MicrophoneRight);

        // Switched off, the assignment is kept and still reported: the chip is hidden by the switch.
        microphones.Set(enabled: false, null, mic);
        Assert.Equal("UMIK-1", session.GetStatus().MicrophoneRight);
    }

    private static string AppSourceDirectory()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "Tonebench.App", "Services")))
            dir = dir.Parent;

        Assert.NotNull(dir);
        return Path.Combine(dir!.FullName, "src", "Tonebench.App");
    }
}
