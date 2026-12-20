using Tonebench.App.Diagnostics;
using System.Diagnostics;
using System.Text.Json;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Endpoints;

/// <summary>
/// Application configuration, which lives in its own database — see
/// <see cref="TonebenchConfigDatabaseOptions"/> for why it is not in the measurement history.
/// </summary>
public static class ConfigEndpoints
{
    private static UserWeightingSummary? Summarize(UserWeightingTable? table) =>
        table is null
            ? null
            : new UserWeightingSummary(
                table.Name, table.SourcePath, table.Points.Count,
                table.Points.Min(p => p.FreqHz), table.Points.Max(p => p.FreqHz), table.ImportedUtc);

    /// <summary>
    /// The stored capture delay, or the default when nothing has been stored or the document cannot
    /// be read -- the same contract as the fixture and the layout. Shared with <c>Program</c>, which
    /// loads it into <see cref="CaptureDelaySetting"/> at startup.
    /// </summary>
    public static async Task<CaptureDelayConfig> ReadCaptureDelayAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.CaptureDelayKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return CaptureDelayConfig.Default;

        try
        {
            var config = JsonSerializer.Deserialize(stored, AppJsonContext.Default.CaptureDelayConfig);
            return config is { IsValid: true } ? config : CaptureDelayConfig.Default;
        }
        catch (JsonException)
        {
            return CaptureDelayConfig.Default;
        }
    }

    /// <summary>
    /// The stored mains frequency, or 50 Hz when nothing has been stored or the document cannot be
    /// read — the capture delay's contract. Shared with <c>Program</c>, which loads it into
    /// <see cref="MainsFrequencySetting"/> at startup.
    /// </summary>
    public static async Task<MainsFrequencyConfig> ReadMainsFrequencyAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.MainsFrequencyKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return MainsFrequencyConfig.Default;

        try
        {
            var config = JsonSerializer.Deserialize(stored, AppJsonContext.Default.MainsFrequencyConfig);
            return config is { IsValid: true } ? config : MainsFrequencyConfig.Default;
        }
        catch (JsonException)
        {
            return MainsFrequencyConfig.Default;
        }
    }

    /// <summary>
    /// The stored trash retention, or 14 days when nothing has been stored or the document cannot be
    /// read -- the same contract as the capture delay. Shared with <c>ProjectSessionService</c>,
    /// which reads it when it opens a project file and purges against it.
    ///
    /// <para>Deliberately no in-memory settings singleton and no <c>StartupSettingsLoader</c> entry,
    /// unlike the capture delay: this is read once per project open rather than on a hot path, and
    /// the order in that loader is load-bearing enough not to be lengthened for a number nothing
    /// else depends on.</para>
    /// </summary>
    public static async Task<TrashRetentionConfig> ReadTrashRetentionAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.TrashRetentionKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return TrashRetentionConfig.Default;

        try
        {
            var config = JsonSerializer.Deserialize(stored, AppJsonContext.Default.TrashRetentionConfig);
            return config is { IsValid: true } ? config : TrashRetentionConfig.Default;
        }
        catch (JsonException)
        {
            return TrashRetentionConfig.Default;
        }
    }

    /// <summary>
    /// The automatic project backup setting, or the default when nothing valid is stored. Read once
    /// per project open, like the trash retention, so no singleton and no startup-loader entry.
    /// </summary>
    public static async Task<ProjectBackupConfig> ReadProjectBackupsAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.ProjectBackupsKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return ProjectBackupConfig.Default;

        try
        {
            var config = JsonSerializer.Deserialize(stored, AppJsonContext.Default.ProjectBackupConfig);
            return config is { IsValid: true } ? config : ProjectBackupConfig.Default;
        }
        catch (JsonException)
        {
            return ProjectBackupConfig.Default;
        }
    }

    /// <summary>
    /// The folders the file browser was last in, or an empty map when nothing has been stored or
    /// the document cannot be read — the same contract as the capture delay, and for the same
    /// reason: a browse location is a convenience, and failing to open a dialog over one would be
    /// worse than starting where the app always did.
    /// </summary>
    public static async Task<LastDirectoriesConfig> ReadLastDirectoriesAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.LastDirectoriesKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return LastDirectoriesConfig.Default;

        try
        {
            var config = JsonSerializer.Deserialize(stored, AppJsonContext.Default.LastDirectoriesConfig);
            return config?.Directories is null ? LastDirectoriesConfig.Default : config;
        }
        catch (JsonException)
        {
            return LastDirectoriesConfig.Default;
        }
    }

    /// <summary>
    /// The stored auto-ranging step-down delay, defaulting to the ranger's own 1000 ms for an
    /// absent, unreadable or out-of-range document — the same contract as the capture delay.
    /// Shared with <see cref="StartupSettingsLoader"/>, which loads it into
    /// <see cref="AutoRangeStepDownDelaySetting"/>, and written by
    /// <c>POST /api/device/auto-range-step-down-delay</c> rather than by a route of its own: that
    /// endpoint already owns applying it to the live device, and two write paths for one number is
    /// how the two copies come to disagree.
    /// </summary>
    public static async Task<AutoRangeStepDownDelayConfig> ReadAutoRangeStepDownDelayAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.AutoRangeStepDownDelayKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return AutoRangeStepDownDelayConfig.Default;

        try
        {
            var config = JsonSerializer.Deserialize(stored, AppJsonContext.Default.AutoRangeStepDownDelayConfig);
            return config is { IsValid: true } ? config : AutoRangeStepDownDelayConfig.Default;
        }
        catch (JsonException)
        {
            return AutoRangeStepDownDelayConfig.Default;
        }
    }

    /// <summary>
    /// The stored experimental 384 kHz opt-in, defaulting to off for an absent or unreadable
    /// document — the same contract as the capture delay. Shared with
    /// <see cref="StartupSettingsLoader"/>, which loads it into <see cref="Experimental384kSetting"/>.
    /// </summary>
    public static async Task<Experimental384kConfig> ReadExperimental384kAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.Experimental384kKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return Experimental384kConfig.Default;

        try
        {
            return JsonSerializer.Deserialize(stored, AppJsonContext.Default.Experimental384kConfig)
                   ?? Experimental384kConfig.Default;
        }
        catch (JsonException)
        {
            return Experimental384kConfig.Default;
        }
    }

    /// <summary>
    /// Opens a folder in the system file manager, so "send me the log" or "clear out the recordings"
    /// needs no path typed. The same shell launch <c>Program.LaunchBrowser</c> uses, pointed at a
    /// directory, and the directory is created first -- a folder nothing has written to yet is the
    /// commonest case for the recordings.
    ///
    /// <para>A failure is a 500 carrying its own message; the path is on screen beside the button
    /// either way, which is the fallback.</para>
    /// </summary>
    /// <summary>
    /// Raises the platform's file manager on a folder. Internal rather than private since the issue
    /// report offers the same thing for its own folder -- and a second copy of the three-platform
    /// branch would be a second place for a platform to be missed.
    /// </summary>
    internal static IResult OpenInFileManager(string directory)
    {
        Directory.CreateDirectory(directory);
        try
        {
            if (OperatingSystem.IsWindows())
                Process.Start(new ProcessStartInfo("explorer.exe", $"\"{directory}\"") { UseShellExecute = true });
            else if (OperatingSystem.IsLinux())
                Process.Start("xdg-open", directory);
            else if (OperatingSystem.IsMacOS())
                Process.Start("open", directory);
            else
                return Results.Problem("No file manager known for this platform.");

            return Results.NoContent();
        }
        catch (Exception ex)
        {
            return Results.Problem($"Could not open {directory}: {ex.Message}");
        }
    }

    /// <summary>
    /// The stored stream-recording switch and cap, or the default -- the same contract as the
    /// capture delay, including falling back rather than failing on a document this build cannot
    /// read. An out-of-range cap is clamped rather than rejected: a document written by hand is not
    /// a reason to refuse to start.
    /// </summary>
    public static async Task<StreamRecordingConfig> ReadStreamRecordingAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.StreamRecordingKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return StreamRecordingConfig.Default;

        try
        {
            var config = JsonSerializer.Deserialize(stored, AppJsonContext.Default.StreamRecordingConfig);
            return config is null
                ? StreamRecordingConfig.Default
                : config with { MaxFileMegabytes = ClampRecordingCap(config.MaxFileMegabytes) };
        }
        catch (JsonException)
        {
            return StreamRecordingConfig.Default;
        }
    }

    /// <summary>
    /// The cap's bounds. The floor is a file worth having at all (16 MB is ~10 s of 192 kHz stereo
    /// float32); the ceiling is what ten recordings of it come to on a disk -- 4 GB each, which is
    /// also where RIFF's own 32-bit size field runs out.
    /// </summary>
    public const int MinRecordingCapMegabytes = 16;

    /// <summary>See <see cref="MinRecordingCapMegabytes"/>.</summary>
    public const int MaxRecordingCapMegabytes = 4096;

    private static int ClampRecordingCap(int megabytes) =>
        Math.Clamp(megabytes, MinRecordingCapMegabytes, MaxRecordingCapMegabytes);

    /// <summary>The stored external input gain, or the default -- the same contract as the capture delay.</summary>
    /// <summary>
    /// Reads which analyzer was last selected, falling back to the QA403.
    ///
    /// <para>An unrecognised name falls back rather than failing: the document outlives the build
    /// that wrote it, and a kind that has been renamed or removed must not stop the app starting.
    /// </para>
    /// </summary>
    public static async Task<DeviceKind> ReadAnalyzerKindAsync(ConfigRepository repo, CancellationToken ct)
    {
        string? json = await repo.GetAsync(ConfigRepository.AnalyzerKindKey, ct);
        if (string.IsNullOrWhiteSpace(json))
            return DeviceKind.Hardware;

        try
        {
            AnalyzerKindConfig? config = JsonSerializer.Deserialize(json, AppJsonContext.Default.AnalyzerKindConfig);
            if (!Enum.TryParse(config?.Kind, ignoreCase: true, out DeviceKind kind) || !Enum.IsDefined(kind))
                return DeviceKind.Hardware;

            // The parsed value has to spell itself back, because Enum.TryParse also accepts a
            // *number*: "1" parses happily as Simulated. Storing a name rather than a number is
            // the whole point here, so a document holding a number is not a document this build
            // wrote and its number means nothing -- exactly the reinterpretation being avoided.
            return string.Equals(kind.ToString(), config!.Kind, StringComparison.OrdinalIgnoreCase)
                ? kind
                : DeviceKind.Hardware;
        }
        catch (JsonException)
        {
            return DeviceKind.Hardware;
        }
    }

    /// <summary>
    /// Reads every measured clock difference, and — exactly once per install — carries the sound
    /// card's own stored figure into the new document.
    ///
    /// <para><b>The carry-over is here rather than in a SQL migration</b>, which is where this
    /// project's config changes normally live, for one reason: the key a figure is stored against
    /// is <c>SoundCardCatalog.CardOf</c>'s stem rule, a C# string function that SQL cannot
    /// reproduce. A migration that guessed at it would write a key nothing matches, which does not
    /// fail — it silently orphans a figure that took thirty readings to measure.</para>
    ///
    /// <para>Once, because it runs only when the document is <i>absent</i>. A bench that has since
    /// re-measured, or deleted an entry, has a document and is left alone.</para>
    /// </summary>
    public static async Task<ClockDriftConfig> ReadClockDriftAsync(
        ConfigRepository repo, SoundCardConfig card, CancellationToken ct)
    {
        string? json = await repo.GetAsync(ConfigRepository.ClockDriftKey, ct);
        if (!string.IsNullOrWhiteSpace(json))
        {
            try
            {
                ClockDriftConfig? stored = JsonSerializer.Deserialize(json, AppJsonContext.Default.ClockDriftConfig);
                return stored is { IsValid: true } ? stored : ClockDriftConfig.Default;
            }
            catch (JsonException)
            {
                return ClockDriftConfig.Default;
            }
        }

        if (CarriedForward(card) is not { } carried)
            return ClockDriftConfig.Default;

        await repo.SetAsync(
            ConfigRepository.ClockDriftKey,
            JsonSerializer.Serialize(carried, AppJsonContext.Default.ClockDriftConfig),
            ct);

        return carried;
    }

    /// <summary>
    /// The sound card's own stamped figure as an entry, or null where there is nothing to carry.
    ///
    /// <para>Keyed from the <i>stamp</i> rather than the current selection, because the stamp is
    /// what names the pairing the figure was measured on — a bench that has swapped a card since
    /// should find the old figure under the old pairing and not under the new one. Built by handing
    /// <see cref="BenchClockKey"/> a config wearing the stamped names, so there is still exactly one
    /// function that decides what a key looks like.</para>
    /// </summary>
    private static ClockDriftConfig? CarriedForward(SoundCardConfig card)
    {
        if (card.ClockDriftPpm is not { } ppm || !double.IsFinite(ppm))
            return null;

        SoundCardConfig measured = string.IsNullOrWhiteSpace(card.ClockDriftInputDeviceName)
            ? card
            : card with
            {
                InputHostApi = card.ClockDriftInputHostApi,
                InputDeviceName = card.ClockDriftInputDeviceName,
                OutputHostApi = card.ClockDriftOutputHostApi,
                OutputDeviceName = card.ClockDriftOutputDeviceName,
            };

        if (!ClockDriftCorrection.UsesTwoCards(measured))
            return null;

        var entry = new ClockDriftEntry(
            BenchClockKey.For(DeviceKind.SoundCard, measured, asInput: false),
            BenchClockKey.For(DeviceKind.SoundCard, measured, asInput: true),
            BenchClockKey.LabelFor(DeviceKind.SoundCard, measured, asInput: false),
            BenchClockKey.LabelFor(DeviceKind.SoundCard, measured, asInput: true),
            ppm,
            card.ClockDriftSpreadPpm,
            card.ClockDriftSigmaPpm,
            card.ClockDriftToneMarginDb,
            card.ClockDriftMeasuredUtc ?? default);

        return entry.IsValid ? ClockDriftConfig.Default.With(entry) : null;
    }

    /// <summary>
    /// Reads the composite analyzer's document, falling back to the default on anything unreadable
    /// <i>or unbuildable</i> — the same rule every setting here follows, and load bearing twice over
    /// here: the session builds its first device in a field initializer, so a refusal would be a
    /// crash at startup rather than a message on the status bar.
    ///
    /// <para>"Unbuildable" is <see cref="SplitPairing.Resolve"/>'s question, not this one's: two
    /// sound cards cannot both be pumped, two QA40x analyzers are one device opened twice, and a
    /// composite cannot be half of a composite.</para>
    /// </summary>
    public static async Task<SplitDeviceConfig> ReadSplitDeviceAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? json = await repo.GetAsync(ConfigRepository.SplitDeviceKey, ct);
        if (string.IsNullOrWhiteSpace(json))
            return SplitDeviceConfig.Default;

        try
        {
            SplitDeviceConfig? config = JsonSerializer.Deserialize(json, AppJsonContext.Default.SplitDeviceConfig);
            return config is not null && SplitPairing.Resolve(config, out _) is not null
                ? config
                : SplitDeviceConfig.Default;
        }
        catch (JsonException)
        {
            return SplitDeviceConfig.Default;
        }
    }

    /// <summary>
    /// Reads the sound-card document, falling back to the default on anything unreadable — the same
    /// rule every setting here follows, because a configuration that will not parse must not stop
    /// the app starting.
    /// </summary>
    /// <summary>
    /// The card document with its two front-end gains replaced, or false and why not.
    ///
    /// <para><paramref name="request"/>'s unit is <b>display only</b> and optional: the stored
    /// figures are dB whatever it says, which is the thing a caller driving this from a script gets
    /// wrong first -- a 10:1 divider is -20, never 0.1. Null keeps whatever the card is already
    /// displaying in, so a gain write does not quietly change how the bench reads.</para>
    ///
    /// <para>Static and internal so a test pins it without an HTTP round trip, like
    /// <see cref="AcquisitionEndpoints.MergeMainsExclusion"/>.</para>
    /// </summary>
    internal static bool TryApplySoundCardGain(
        SoundCardConfig current, SoundCardGainConfig request, out SoundCardConfig merged, out string error)
    {
        merged = current;

        if (!double.IsFinite(request.LeftDb) || Math.Abs(request.LeftDb) > ExternalGainConfig.MaxAbsDb
            || !double.IsFinite(request.RightDb) || Math.Abs(request.RightDb) > ExternalGainConfig.MaxAbsDb)
        {
            error = $"A front-end gain must be within ±{ExternalGainConfig.MaxAbsDb:0} dB per input.";
            return false;
        }

        if (request.Unit is not null && !ExternalGainConfig.IsKnownUnit(request.Unit))
        {
            error = $"'{request.Unit}' is not a gain unit — use '{ExternalGainConfig.DefaultUnit}' or '{ExternalGainConfig.TimesUnit}'.";
            return false;
        }

        merged = current with
        {
            FrontEndGainLeftDb = request.LeftDb,
            FrontEndGainRightDb = request.RightDb,
            GainDisplayUnit = request.Unit ?? current.GainDisplayUnit,
        };

        error = string.Empty;
        return true;
    }

    public static async Task<SoundCardConfig> ReadSoundCardAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? json = await repo.GetAsync(ConfigRepository.SoundCardKey, ct);
        if (string.IsNullOrWhiteSpace(json))
            return SoundCardConfig.Default;

        try
        {
            SoundCardConfig? config = JsonSerializer.Deserialize(json, AppJsonContext.Default.SoundCardConfig);
            return config is { IsValid: true } ? config : SoundCardConfig.Default;
        }
        catch (JsonException)
        {
            return SoundCardConfig.Default;
        }
    }

    public static async Task<ExternalGainConfig> ReadExternalGainAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.ExternalGainKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return ExternalGainConfig.Default;

        try
        {
            var config = JsonSerializer.Deserialize(stored, AppJsonContext.Default.ExternalGainConfig);
            return config is { IsValid: true } ? config : ExternalGainConfig.Default;
        }
        catch (JsonException)
        {
            return ExternalGainConfig.Default;
        }
    }

    public static async Task<OutputConnectionConfig> ReadOutputConnectionAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.OutputConnectionKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return OutputConnectionConfig.Default;

        try
        {
            return JsonSerializer.Deserialize(stored, AppJsonContext.Default.OutputConnectionConfig)
                ?? OutputConnectionConfig.Default;
        }
        catch (JsonException)
        {
            return OutputConnectionConfig.Default;
        }
    }

    public static void MapConfigEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/config");

        // The impedance fixture: reference resistor, calibration drive level, and the two captured
        // standards. Returns the defaults rather than 404 when nothing has been stored, so a client
        // never has to special-case a machine that has not calibrated yet.
        group.MapGet("/impedance-fixture", async (
            ConfigRepository repo, CancellationToken ct) =>
        {
            string? stored = await repo.GetAsync(ConfigRepository.ImpedanceFixtureKey, ct);
            if (string.IsNullOrWhiteSpace(stored))
                return Results.Ok(ImpedanceFixtureConfig.Default);

            try
            {
                var fixture = JsonSerializer.Deserialize(stored, AppJsonContext.Default.ImpedanceFixtureConfig);
                return Results.Ok(fixture ?? ImpedanceFixtureConfig.Default);
            }
            catch (JsonException)
            {
                // A document this app can no longer read is not worth taking the screen down for —
                // the fixture is a convenience, and a measurement can always calibrate its own.
                return Results.Ok(ImpedanceFixtureConfig.Default);
            }
        });

        group.MapPut("/impedance-fixture", async (
            ImpedanceFixtureConfig fixture, ConfigRepository repo,
            CancellationToken ct) =>
        {
            if (!(fixture.ReferenceOhms >= ImpedanceRequest.MinReferenceOhms
                  && fixture.ReferenceOhms <= ImpedanceRequest.MaxReferenceOhms))
            {
                return Results.BadRequest(
                    $"The reference resistor must be between {ImpedanceRequest.MinReferenceOhms} and "
                        + $"{ImpedanceRequest.MaxReferenceOhms} ohms.");
            }

            if (!double.IsFinite(fixture.CalibrationLevelValue))
                return Results.BadRequest("The calibration level must be a finite number.");

            // Refused rather than stored: a standard that is present but unusable is worse than an
            // absent one, because the UI would offer it and the solver would quietly skip it.
            if (fixture.OpenCal is { } open && !open.IsUsable)
                return Results.BadRequest("The open calibration curve is empty or malformed.");
            if (fixture.ShortCal is { } shortCal && !shortCal.IsUsable)
                return Results.BadRequest("The short calibration curve is empty or malformed.");

            await repo.SetAsync(
                ConfigRepository.ImpedanceFixtureKey,
                JsonSerializer.Serialize(fixture, AppJsonContext.Default.ImpedanceFixtureConfig),
                ct);

            return Results.Ok(fixture);
        });

        group.MapDelete("/impedance-fixture", async (ConfigRepository repo, CancellationToken ct) =>
        {
            await repo.DeleteAsync(ConfigRepository.ImpedanceFixtureKey, ct);
            return Results.Ok(ImpedanceFixtureConfig.Default);
        });

        // The window layout — currently just whether the measurement sidebar is pinned. Same
        // contract as the fixture: defaults rather than 404, and an unreadable document is replaced
        // by them rather than surfaced, since nothing about a layout is worth an error.
        group.MapGet("/ui-layout", async (
            ConfigRepository repo, CancellationToken ct) =>
        {
            string? stored = await repo.GetAsync(ConfigRepository.UiLayoutKey, ct);
            if (string.IsNullOrWhiteSpace(stored))
                return Results.Ok(UiLayoutConfig.Default);

            try
            {
                var layout = JsonSerializer.Deserialize(stored, AppJsonContext.Default.UiLayoutConfig);
                return Results.Ok(layout ?? UiLayoutConfig.Default);
            }
            catch (JsonException)
            {
                return Results.Ok(UiLayoutConfig.Default);
            }
        });

        // The capture delay: how long the DUT is given to settle after every stimulus change. The
        // document is the durable copy; CaptureDelaySetting is the one the session reads, and a PUT
        // writes both so a sweep started a moment later already runs with the new value.
        group.MapGet("/capture-delay", async (
            ConfigRepository repo, CancellationToken ct) =>
            Results.Ok(await ReadCaptureDelayAsync(repo, ct)));

        group.MapPut("/capture-delay", async (
            CaptureDelayConfig config, ConfigRepository repo, CaptureDelaySetting setting,
            CancellationToken ct) =>
        {
            if (!config.IsValid)
            {
                return Results.BadRequest(
                    $"The capture delay must be between 0 and {CaptureDelayConfig.MaxCaptureDelayMs:0} ms.");
            }

            await repo.SetAsync(
                ConfigRepository.CaptureDelayKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.CaptureDelayConfig),
                ct);
            setting.Ms = config.CaptureDelayMs;

            return Results.Ok(config);
        });

        // This bench's grid frequency, for the measurements that exclude mains hum from their noise
        // figures. Same two-copy shape as the capture delay above.
        group.MapGet("/mains-frequency", async (
            ConfigRepository repo, CancellationToken ct) =>
            Results.Ok(await ReadMainsFrequencyAsync(repo, ct)));

        group.MapPut("/mains-frequency", async (
            MainsFrequencyConfig config, ConfigRepository repo, MainsFrequencySetting setting,
            SpectrumPipeline pipeline, CancellationToken ct) =>
        {
            if (!config.IsValid)
            {
                return Results.BadRequest(
                    $"The mains frequency must be between {MainsFrequencyConfig.MinMainsFrequencyHz:0} and "
                    + $"{MainsFrequencyConfig.MaxMainsFrequencyHz:0} Hz.");
            }

            await repo.SetAsync(
                ConfigRepository.MainsFrequencyKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.MainsFrequencyConfig),
                ct);
            setting.Hz = config.MainsFrequencyHz;

            // The Ripple tab reads its lines at the bench's grid, so a grid changed while the FFT
            // screen is open moves them at once -- and a stopped capture is read again at the new one.
            if (pipeline.Options.MainsLinesHz is not null)
            {
                pipeline.Options = pipeline.Options with { MainsLinesHz = config.MainsFrequencyHz };
                pipeline.ReanalyseRetained();
            }

            return Results.Ok(config);
        });

        // How long the trash keeps things. Written from the Trash view rather than from the
        // Configuration dialog, so the number sits beside what it governs and there is only one
        // write path for it. Nothing in memory to keep in step: ProjectSessionService reads the
        // document when it opens a project file, which is the only moment it is used.
        group.MapGet("/trash-retention", async (
            ConfigRepository repo, CancellationToken ct) =>
            Results.Ok(await ReadTrashRetentionAsync(repo, ct)));

        group.MapPut("/trash-retention", async (
            TrashRetentionConfig config, ConfigRepository repo, CancellationToken ct) =>
        {
            if (!config.IsValid)
            {
                return Results.BadRequest(
                    $"The trash retention must be between {TrashRetentionConfig.MinDays} and {TrashRetentionConfig.MaxDays} days.");
            }

            await repo.SetAsync(
                ConfigRepository.TrashRetentionKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.TrashRetentionConfig),
                ct);

            return Results.Ok(config);
        });

        // The automatic project backups: on or off, and how many copies of each project to keep.
        // Written from the Backups dialog, beside the copies it governs; ProjectSessionService reads
        // it when it opens a project, which is the only moment it is used.
        group.MapGet("/project-backups", async (
            ConfigRepository repo, CancellationToken ct) =>
            Results.Ok(await ReadProjectBackupsAsync(repo, ct)));

        group.MapPut("/project-backups", async (
            ProjectBackupConfig config, ConfigRepository repo, CancellationToken ct) =>
        {
            if (!config.IsValid)
            {
                return Results.BadRequest(
                    $"The number of backups to keep must be between {ProjectBackupConfig.MinKeep} and {ProjectBackupConfig.MaxKeep}.");
            }

            await repo.SetAsync(
                ConfigRepository.ProjectBackupsKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.ProjectBackupConfig),
                ct);

            return Results.Ok(config);
        });

        // Where the file browser was last pointed, per purpose. In the configuration database rather
        // than in the browser's own storage because it has to survive a relaunch -- see
        // ConfigRepository.LastDirectoriesKey. Written by the browser itself whenever it lists a
        // folder, so a new browse site gets the behaviour by passing a key and nothing else.
        group.MapGet("/last-directories", async (
            ConfigRepository repo, CancellationToken ct) =>
            Results.Ok(await ReadLastDirectoriesAsync(repo, ct)));

        group.MapPut("/last-directories/{key}", async (
            string key, LastDirectoryRequest request, ConfigRepository repo, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(key))
                return Results.BadRequest("A purpose is required.");
            if (string.IsNullOrWhiteSpace(request.Path))
                return Results.BadRequest("A folder is required.");

            var stored = await ReadLastDirectoriesAsync(repo, ct);
            var next = stored.With(key, request.Path);
            await repo.SetAsync(
                ConfigRepository.LastDirectoriesKey,
                JsonSerializer.Serialize(next, AppJsonContext.Default.LastDirectoriesConfig),
                ct);

            return Results.Ok(next);
        });

        // The experimental 384 kHz opt-in. No validation branch — a bool is always valid — and,
        // unlike /soundcard two blocks down, *no device reconnect*: the device reads this through a
        // Func (Qa40xUsbDevice.Allow384kHz), so the new rate list is reported by the already-open
        // device on the very next status poll. Rebuilding the device here would drop the USB
        // connection to change a number the open one is perfectly able to report.
        group.MapGet("/experimental-384k", async (
            ConfigRepository repo, CancellationToken ct) =>
            Results.Ok(await ReadExperimental384kAsync(repo, ct)));

        group.MapPut("/experimental-384k", async (
            Experimental384kConfig config, ConfigRepository repo, Experimental384kSetting setting,
            CancellationToken ct) =>
        {
            await repo.SetAsync(
                ConfigRepository.Experimental384kKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.Experimental384kConfig),
                ct);
            setting.Enabled = config.Enabled;

            return Results.Ok(config);
        });

        // The external input gain: what sits between the DUT and each input. The document is the
        // durable copy; ExternalGainSetting is what the pipeline divides by. The PUT flushes the
        // pipeline as well, because a scale step landing mid-record is a broadband smear across
        // one whole FFT -- the same cost as any other configuration change, and a re-arm for a
        // held single shot, like any bare flush.
        group.MapGet("/external-gain", async (
            ConfigRepository repo, CancellationToken ct) =>
            Results.Ok(await ReadExternalGainAsync(repo, ct)));

        group.MapPut("/external-gain", async (
            ExternalGainConfig config, ConfigRepository repo, DeviceSessionService session,
            SpectrumPipeline pipeline, CancellationToken ct) =>
        {
            if (!config.IsValid)
                return Results.BadRequest(
                    ExternalGainConfig.IsKnownUnit(config.Unit)
                        ? $"An external gain must be within ±{ExternalGainConfig.MaxAbsDb:0} dB per input."
                        : $"'{config.Unit}' is not a gain unit — use '{ExternalGainConfig.DefaultUnit}' or '{ExternalGainConfig.TimesUnit}'.");

            await repo.SetAsync(
                ConfigRepository.ExternalGainKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.ExternalGainConfig),
                ct);

            // Through the session rather than straight into ExternalGainSetting: this document
            // describes the QA403's bench, and the sound card keeps its own. The session remembers
            // this as the analyzer-independent value and re-applies whichever is effective, so
            // editing it while the sound card is selected does not silently swap the card's
            // divider for this one.
            session.SetSharedExternalGain(config.LeftDb, config.RightDb, config.Unit);
            pipeline.Flush(0);

            return Results.Ok(config);
        });

        // The generator output connection: single-ended or balanced. Refused while a measurement
        // runs -- its saved settings record one connection -- and, by the session, while the
        // generator is voiced, a flip under a playing tone being a 6 dB step into the DUT. The
        // document is written only once the session has taken it, so a refusal stores nothing.
        group.MapGet("/output-connection", async (
            ConfigRepository repo, CancellationToken ct) =>
            Results.Ok(await ReadOutputConnectionAsync(repo, ct)));

        group.MapPut("/output-connection", async (
            OutputConnectionConfig config, ConfigRepository repo, DeviceSessionService session,
            IEnumerable<IMeasurementRun> runs, CancellationToken ct) =>
        {
            if (MeasurementRunGuard.AnotherRunIsActive(session, runs))
                return Results.Conflict(MeasurementRunGuard.Message);

            try
            {
                await session.SetOutputBalancedAsync(config.Balanced, ct);
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }

            await repo.SetAsync(
                ConfigRepository.OutputConnectionKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.OutputConnectionConfig),
                ct);

            return Results.Ok(config);
        });

        // The sound card's front-end gain on its own, without the reopen that writing the whole
        // document costs. Asked for by a forum user building an Arduino-driven input attenuator:
        // his hardware steps, and the app has to be told the new ratio or every level it reports is
        // out by whatever the step was.
        //
        // The card's gain lives in SoundCardConfig rather than the external-gain document --
        // DeviceSessionService.ApplyEffectiveExternalGain reads the card's own figure and ignores
        // the shared one -- so PUT /external-gain cannot reach it, and PUT /soundcard reaches it
        // only by rebuilding the device. This is the middle: the document is written so the figure
        // survives a restart, and RefreshSoundCardGain re-applies it live, which is what that
        // method exists for.
        //
        // Flushed like every other scale change: the gain is a multiply at the pipeline's
        // door, and a step landing mid-record smears one whole FFT. Refused while another run owns
        // the session for the same reason the rest are -- a sweep whose external gain moved
        // half way through reports points referred to two different things, and records only the
        // last of them. A bare live acquisition is the session's own run and is *not* refused,
        // which is the case this endpoint is for.
        group.MapGet("/soundcard/gain", async (ConfigRepository repo, CancellationToken ct) =>
        {
            var card = await ReadSoundCardAsync(repo, ct);
            return Results.Ok(new SoundCardGainConfig(
                card.FrontEndGainLeftDb, card.FrontEndGainRightDb, card.GainDisplayUnit));
        });

        group.MapPut("/soundcard/gain", async (
            SoundCardGainConfig request, ConfigRepository repo, SoundCardSetting setting,
            DeviceSessionService session, SpectrumPipeline pipeline, IEnumerable<IMeasurementRun> runs,
            CancellationToken ct) =>
        {
            if (MeasurementRunGuard.AnotherRunIsActive(session, runs))
                return Results.Conflict(MeasurementRunGuard.Message);

            if (!TryApplySoundCardGain(setting.Config, request, out var merged, out string error))
                return Results.BadRequest(error);

            await repo.SetAsync(
                ConfigRepository.SoundCardKey,
                JsonSerializer.Serialize(merged, AppJsonContext.Default.SoundCardConfig),
                ct);

            setting.Config = merged;
            session.RefreshSoundCardGain();
            pipeline.Flush(0);

            return Results.Ok(new SoundCardGainConfig(
                merged.FrontEndGainLeftDb, merged.FrontEndGainRightDb, merged.GainDisplayUnit));
        });

        // The sound-card analyzer: which card, how it is wired, and where its full scale sits. One
        // document, because a calibration only means anything against the device and channel pair
        // it was taken on. The live copy is what AnalyzerDeviceFactory builds a device from, so a
        // write here is followed by a reconnect -- the two ranges are derived from the calibration,
        // and DeviceCapabilities is only read at connect.
        group.MapGet("/soundcard", async (
            ConfigRepository repo, CancellationToken ct) =>
            Results.Ok(await ReadSoundCardAsync(repo, ct)));

        group.MapPut("/soundcard", async (
            SoundCardConfig config, ConfigRepository repo, SoundCardSetting setting,
            DeviceSessionService session, IEnumerable<IMeasurementRun> runs, CancellationToken ct) =>
        {
            if (!config.IsValid)
                return Results.BadRequest("Those sound-card settings are out of range.");

            // Refused while a measurement owns the session, like every other device change: the
            // card is about to be reopened underneath it.
            if (MeasurementRunGuard.AnotherRunIsActive(session, runs))
                return Results.Conflict(MeasurementRunGuard.Message);

            await repo.SetAsync(
                ConfigRepository.SoundCardKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.SoundCardConfig),
                ct);
            setting.Config = config;
            session.RefreshSoundCardGain();

            if (session.UsesSoundCard)
            {
                // Rebuild the device so the new card, rate, channel pair and calibration are the
                // ones in use -- Capabilities is documented as valid only after ConnectAsync, and
                // the two range rungs come from the calibration. UsesSoundCard rather than
                // Kind == SoundCard: a split's card half is built from this same document, so a
                // card saved there reached the configuration and never the bench.
                try
                {
                    await session.ReopenAsync(ct);
                }
                catch (InvalidOperationException ex)
                {
                    return Results.Conflict(ex.Message);
                }
            }

            return Results.Ok(config);
        });

        // The clock difference measured on a pairing, which both device dialogs show and the drift
        // test writes. One endpoint rather than each dialog reading a document of its own: the figure
        // is keyed by the *pairing*, and BenchClockKey is the one thing that decides what a key looks
        // like.
        //
        // `generates` and `captures` name a pairing being *staged* rather than the one in use. The
        // split dialog applies its two dropdowns on Save, so without them its panel answers for the
        // bench being replaced -- a figure measured with the card generating stayed on screen after
        // the dropdowns were turned round (reported 2026-11-13). Both or neither; an unparseable one
        // is a client bug rather than user input, so it is refused rather than quietly falling back
        // to the session's own bench and answering about a different pairing.
        group.MapGet("/clock-drift", (
            DeviceSessionService session,
            ClockDriftSetting drift,
            SoundCardSetting soundCard,
            SplitDeviceSetting split,
            string? generates,
            string? captures,
            string? inputHostApi,
            string? inputDevice,
            string? outputHostApi,
            string? outputDevice) =>
        {
            // The cards a staged pairing is between, where a dialog names them -- the sound-card
            // dialog's are the two it has selected. Built by handing BenchClockKey a config wearing
            // those names, which is the idiom CarriedForward below already uses.
            SoundCardConfig card = inputDevice is null && outputDevice is null
                ? soundCard.Config
                : soundCard.Config with
                {
                    InputHostApi = inputHostApi ?? string.Empty,
                    InputDeviceName = inputDevice ?? string.Empty,
                    OutputHostApi = outputHostApi ?? string.Empty,
                    OutputDeviceName = outputDevice ?? string.Empty,
                };

            // And the two halves' kinds, where a dialog names those instead -- the split dialog's
            // two dropdowns. With neither given this is the session's own bench, since
            // DeviceSessionService.BenchClocks is this same call over this same card document.
            BenchClocks? pairing;
            if (generates is not null || captures is not null)
            {
                if (ParseHalfKind(generates) is not { } outputKind || ParseHalfKind(captures) is not { } inputKind)
                {
                    return Results.BadRequest(
                        "generates and captures must both name one half of a bench: Hardware, SoundCard or Simulated.");
                }

                pairing = BenchClocks.Between(outputKind, inputKind, card);
            }
            else
            {
                pairing = BenchClocks.For(session.Kind, card, split);
            }

            // One clock -- a single device, two simulators, or two halves that resolve to the same
            // card -- is the one answer that is not about a figure at all.
            if (pairing is not { } clocks)
                return Results.Ok(new BenchClockDriftResponse(null, null, null, null, null, null, null, false));

            ClockDriftEntry? entry = drift.Config.For(clocks.OutputKey, clocks.InputKey);

            return Results.Ok(new BenchClockDriftResponse(
                entry?.Ppm,
                entry?.SpreadPpm,
                entry?.SigmaPpm,
                entry?.ToneMarginDb,
                entry is { MeasuredUtc.Ticks: > 0 } ? entry.MeasuredUtc : null,
                clocks.OutputLabel,
                clocks.InputLabel,
                TwoClocks: true));
        });

        // One half of a bench as the split dialog names it. Split itself is deliberately refused:
        // BenchClockKey maps anything that is not a card or the simulator to "qa40x", so a composite
        // passed here would silently read as a QA40x rather than as the nonsense it is.
        static DeviceKind? ParseHalfKind(string? value) =>
            Enum.TryParse(value, ignoreCase: true, out DeviceKind kind) && kind != DeviceKind.Split
                ? kind
                : null;

        // The composite analyzer's two halves. Written by the split dialog, and followed by a
        // reconnect for the reason the sound card's is: the live copy is what AnalyzerDeviceFactory
        // builds from, and both halves plus the merged Capabilities are only read at connect.
        group.MapGet("/split-device", async (
            ConfigRepository repo, CancellationToken ct) =>
            Results.Ok(await ReadSplitDeviceAsync(repo, ct)));

        group.MapPut("/split-device", async (
            SplitDeviceConfig config, ConfigRepository repo, SplitDeviceSetting setting,
            DeviceSessionService session, IEnumerable<IMeasurementRun> runs, CancellationToken ct) =>
        {
            // Refused with the reason rather than silently defaulted: the reader falls back so the
            // app can always start, but a user who has just chosen two cards has to be told why
            // that pairing is not one.
            if (SplitPairing.Resolve(config, out string? problem) is null)
                return Results.BadRequest(problem);

            // Refused while a measurement owns the session, like every other device change: both
            // halves are about to be reopened underneath it.
            if (MeasurementRunGuard.AnotherRunIsActive(session, runs))
                return Results.Conflict(MeasurementRunGuard.Message);

            await repo.SetAsync(
                ConfigRepository.SplitDeviceKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.SplitDeviceConfig),
                ct);
            setting.Config = config;

            if (session.Kind == DeviceKind.Split)
            {
                try
                {
                    await session.ReopenAsync(ct);
                }
                catch (InvalidOperationException ex)
                {
                    return Results.Conflict(ex.Message);
                }
            }

            return Results.Ok(config);
        });

        // The two user weighting tables. The document is the durable copy and UserWeightingSetting
        // the one the pipeline reads; an import is a path because the browser cannot read a local
        // file, and the response is a summary rather than the points -- the panel only needs to say
        // what is loaded, the pipeline already has the table.
        group.MapGet("/weighting", (UserWeightingSetting setting) =>
            Results.Ok(new UserWeightingResponse(Summarize(setting.Get(1)), Summarize(setting.Get(2)))));

        group.MapPost("/weighting/{slot:int}/import", async (
            int slot, ImportWeightingRequest request, UserWeightingService service, UserWeightingSetting setting, CancellationToken ct) =>
        {
            if (slot is not (1 or 2))
                return Results.BadRequest("User weighting slots are 1 and 2.");
            try
            {
                await service.ImportAsync(slot, request.Path, ct);
            }
            catch (FileNotFoundException)
            {
                return Results.NotFound($"No file at {request.Path}.");
            }
            catch (Exception ex) when (ex is FormatException or ArgumentException or IOException or UnauthorizedAccessException)
            {
                return Results.BadRequest(ex.Message);
            }

            return Results.Ok(new UserWeightingResponse(Summarize(setting.Get(1)), Summarize(setting.Get(2))));
        });

        group.MapDelete("/weighting/{slot:int}", async (
            int slot, UserWeightingService service, UserWeightingSetting setting, CancellationToken ct) =>
        {
            if (slot is not (1 or 2))
                return Results.BadRequest("User weighting slots are 1 and 2.");
            await service.ClearAsync(slot, ct);
            return Results.Ok(new UserWeightingResponse(Summarize(setting.Get(1)), Summarize(setting.Get(2))));
        });

        // Whether to start on the welcome screen. Client-owned; the server-owned counterpart, which
        // project was open last, is written by ProjectSessionService and never by a PUT.
        group.MapGet("/startup", async (ProjectSessionService session, CancellationToken ct) =>
            Results.Ok(await session.ReadStartupAsync(ct)));

        group.MapPut("/startup", async (
            StartupConfig config, ConfigRepository repo, CancellationToken ct) =>
        {
            await repo.SetAsync(
                ConfigRepository.StartupKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.StartupConfig),
                ct);

            return Results.Ok(config);
        });

        // Whether measurement settings save themselves as they change. Client-owned like the
        // startup preference: the browser is what decides when to call Save, so it reads the flag
        // and the server only keeps it. Defaults rather than 404, and an unreadable document is the
        // default -- nothing about a preference is worth an error.
        group.MapGet("/autosave", async (
            ConfigRepository repo, CancellationToken ct) =>
        {
            string? stored = await repo.GetAsync(ConfigRepository.AutosaveKey, ct);
            if (string.IsNullOrWhiteSpace(stored))
                return Results.Ok(AutosaveConfig.Default);

            try
            {
                var config = JsonSerializer.Deserialize(stored, AppJsonContext.Default.AutosaveConfig);
                return Results.Ok(config ?? AutosaveConfig.Default);
            }
            catch (JsonException)
            {
                return Results.Ok(AutosaveConfig.Default);
            }
        });

        group.MapPut("/autosave", async (
            AutosaveConfig config, ConfigRepository repo, CancellationToken ct) =>
        {
            await repo.SetAsync(
                ConfigRepository.AutosaveKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.AutosaveConfig),
                ct);

            return Results.Ok(config);
        });

        // Detailed logging for a fault report -- see DiagnosticLoggingSetting. The GET carries the
        // log folder's path because the checkbox is only half of "enable logging and send me the
        // file": the other half is knowing where the file is.
        group.MapGet("/diagnostic-logging", (DiagnosticLoggingSetting setting) =>
            Results.Ok(new DiagnosticLoggingResponse(setting.Enabled, TonebenchAppData.LogsDirectory)));

        group.MapPut("/diagnostic-logging", async (
            DiagnosticLoggingConfig config, DiagnosticLoggingSetting setting, ConfigRepository repo,
            ILoggerFactory loggers, CancellationToken ct) =>
        {
            await repo.SetAsync(
                ConfigRepository.DiagnosticLoggingKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.DiagnosticLoggingConfig),
                ct);

            var logger = loggers.CreateLogger("Tonebench.App.Logging");
            if (config.Enabled && !setting.Enabled)
            {
                // Flip first, then announce, so the announcement is the first detailed line -- and it
                // names the build, since a log file sent in on its own has no other way of saying
                // which version wrote it.
                setting.Enabled = true;
                logger.LogInformation(
                    "Detailed logging enabled (app {Version}, {Os}, .NET {Runtime})",
                    UpdateCheckService.CurrentVersion, Environment.OSVersion, Environment.Version);
            }
            else if (!config.Enabled && setting.Enabled)
            {
                logger.LogInformation("Detailed logging disabled");
                setting.Enabled = false;
            }

            return Results.Ok(new DiagnosticLoggingResponse(setting.Enabled, TonebenchAppData.LogsDirectory));
        });

        // Opens the log folder in the system file manager, so "send me the log file" needs no path
        // typed. The same shell launch LaunchBrowser uses, pointed at a directory; a failure is a
        // 500 with its message, and the path is still on screen beside the button.
        group.MapPost("/diagnostic-logging/open-folder", () => OpenInFileManager(TonebenchAppData.LogsDirectory));

        // **The only recovery action this app offers, and the reason it exists is that there was
        // none.** The startup check has reported a damaged configuration database since it was
        // written, and what it told the user to do was "see the log" -- where the log's own advice
        // is addressed to whoever is working on the code, cites a file that is not shipped, and
        // amounts to "rebuild it by hand". Asked for 2026-11-15, after that message appeared on a
        // real bench and the honest answer to "what do I do about this" was "nothing, from in here".
        //
        // Refused while anything is measuring: the rebuild closes every pooled handle on the file
        // (SqliteConnectionFactory.CloseAllPools is process-wide) and then moves it, and a run that
        // writes a setting mid-move is the one way this can make things worse.
        group.MapPost("/repair-database", async (
            TonebenchConfigDatabaseOptions options, DatabaseHealth health, DeviceSessionService session,
            IEnumerable<IMeasurementRun> runs, ILoggerFactory loggers, CancellationToken ct) =>
        {
            if (session.Acquiring || MeasurementRunGuard.AnotherRunIsActive(session, runs))
                return Results.Conflict(MeasurementRunGuard.Message);

            var logger = loggers.CreateLogger("Tonebench.App.Database");
            DatabaseRepairResult result;
            try
            {
                result = await DatabaseRepair.RebuildAsync(options.Path, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // Nothing moved -- the rebuild happens in a staging file and the original is only
                // set aside once a complete one exists -- so the user is exactly where they were.
                logger.LogError(ex, "Rebuilding the configuration database at {Path} failed", options.Path);
                return Results.Conflict(
                    $"The configuration database could not be rebuilt ({ex.Message}). It has not been touched.");
            }

            bool repaired = result.RemainingProblem is null;
            string kept = Path.GetFileName(result.DamagedCopyPath);
            bool exact = result.Tables.All(t => !t.MayBeIncomplete);

            string summary = repaired
                ? result.AnythingLost
                    ? $"Rebuilt. {result.RowsCopied} rows recovered; {(exact ? string.Empty : "at least ")}"
                        + $"{result.RowsLost} could not be read and are gone. The damaged file is kept as {kept}. "
                        + "Restart Tonebench to load the recovered settings."
                    : $"Rebuilt, with all {result.RowsCopied} rows recovered. The damaged file is kept as {kept}. "
                        + "Restart Tonebench to load them."
                : $"The rebuilt file still fails its check ({result.RemainingProblem}). "
                    + $"The damaged original is kept as {kept} — send both in with a report.";

            if (repaired)
            {
                logger.LogInformation(
                    "Configuration database rebuilt: {Rows} rows recovered, {Lost} lost, damaged original kept at {Kept}",
                    result.RowsCopied, result.RowsLost, result.DamagedCopyPath);
                health.ConfigProblem = null;
            }
            else
            {
                logger.LogError(
                    "Configuration database rebuilt and is still damaged: {Problem}. Damaged original kept at {Kept}",
                    result.RemainingProblem, result.DamagedCopyPath);
                health.ConfigProblem =
                    $"configuration database is still damaged after a repair ({result.RemainingProblem}) — see the log.";
            }

            return Results.Ok(new DatabaseRepairResponse(
                repaired, result.DamagedCopyPath, result.RowsCopied, result.RowsLost, exact, summary));
        });

        // The stream recorder: one switch and one cap, applied live and persisted. The GET answers
        // with the recorder's own state as well as the setting -- what it is doing now, and what the
        // last recording came to -- because the panel's only other way of knowing is the log.
        group.MapGet("/stream-recording", (StreamRecorder recorder) => Results.Ok(recorder.Describe()));

        group.MapPut("/stream-recording", async (
            StreamRecordingConfig config, StreamRecorder recorder, ConfigRepository repo,
            ILoggerFactory loggers, CancellationToken ct) =>
        {
            if (config.MaxFileMegabytes != ClampRecordingCap(config.MaxFileMegabytes))
            {
                return Results.BadRequest(
                    $"The per-file cap must be between {MinRecordingCapMegabytes} and {MaxRecordingCapMegabytes} MB.");
            }

            await repo.SetAsync(
                ConfigRepository.StreamRecordingKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.StreamRecordingConfig),
                ct);

            bool wasEnabled = recorder.Enabled;
            recorder.Enabled = config.Enabled;
            recorder.MaxFileMegabytes = config.MaxFileMegabytes;

            // Logged, and at Information: a recording that was armed explains both the files in that
            // folder and any extra I/O a later report blames on the app. Disarming mid-acquisition
            // leaves the open recording to finish -- the tap and the file belong to the run that
            // started them, and truncating one on a setting change would produce a file whose end
            // means nothing.
            if (config.Enabled != wasEnabled)
            {
                loggers.CreateLogger("Tonebench.App.Diagnostics").LogInformation(
                    "Stream recording {State} (cap {CapMb} MB per file, keeping {Kept} recordings in {Directory})",
                    config.Enabled ? "armed" : "disarmed", config.MaxFileMegabytes,
                    StreamRecorder.KeptRecordings, recorder.Directory);
            }

            return Results.Ok(recorder.Describe());
        });

        // The recordings and the single-record captures share a folder button each, for the reason
        // the log folder has one: a path on screen is not the same as a folder a user can get to.
        group.MapPost("/stream-recording/open-folder", (StreamRecorder recorder) =>
            OpenInFileManager(recorder.Directory));

        group.MapPost("/diagnostics/open-folder", () =>
            OpenInFileManager(TonebenchAppData.DiagnosticsDirectory));

        // How dates are written on screenshots and reports. Client-owned vocabulary, like the report
        // settings: the server keeps an id and the client decides what it means.
        group.MapGet("/date-time-format", async (
            ConfigRepository repo, CancellationToken ct) =>
        {
            string? stored = await repo.GetAsync(ConfigRepository.DateTimeFormatKey, ct);
            if (string.IsNullOrWhiteSpace(stored))
                return Results.Ok(DateTimeFormatConfig.Default);

            try
            {
                var config = JsonSerializer.Deserialize(stored, AppJsonContext.Default.DateTimeFormatConfig);
                return Results.Ok(config is { IsValid: true } ? config : DateTimeFormatConfig.Default);
            }
            catch (JsonException)
            {
                return Results.Ok(DateTimeFormatConfig.Default);
            }
        });

        group.MapPut("/date-time-format", async (
            DateTimeFormatConfig config, ConfigRepository repo, CancellationToken ct) =>
        {
            if (!config.IsValid)
                return Results.BadRequest("A date/time format id must be a non-empty string.");

            await repo.SetAsync(
                ConfigRepository.DateTimeFormatKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.DateTimeFormatConfig),
                ct);

            return Results.Ok(config);
        });

        // The Screenshot dialog's remembered answers -- size, aspect ratio, destination, and the
        // title when the dialog was told to keep it. Same contract as the rest: defaults rather than
        // 404, and an unreadable document is the defaults.
        // The oscilloscope's capture-rate readout. Nothing on the server reads this -- it gates a
        // badge -- so it is persisted and handed back rather than kept in a Setting singleton the
        // way the detailed-logging switch is, which the host's own logger has to be told about.
        group.MapGet("/capture-rate", async (ConfigRepository repo, CancellationToken ct) =>
        {
            string? stored = await repo.GetAsync(ConfigRepository.CaptureRateKey, ct);
            if (string.IsNullOrWhiteSpace(stored))
                return Results.Ok(CaptureRateConfig.Default);

            try
            {
                var config = JsonSerializer.Deserialize(stored, AppJsonContext.Default.CaptureRateConfig);
                return Results.Ok(config ?? CaptureRateConfig.Default);
            }
            catch (JsonException)
            {
                // A hand-edited document costs the default rather than the Diagnostics tab.
                return Results.Ok(CaptureRateConfig.Default);
            }
        });

        group.MapPut("/capture-rate", async (
            CaptureRateConfig config, ConfigRepository repo, CancellationToken ct) =>
        {
            await repo.SetAsync(
                ConfigRepository.CaptureRateKey,
                JsonSerializer.Serialize(config, AppJsonContext.Default.CaptureRateConfig),
                ct);

            return Results.Ok(config);
        });

        group.MapGet("/screenshot-settings", async (
            ConfigRepository repo, CancellationToken ct) =>
        {
            string? stored = await repo.GetAsync(ConfigRepository.ScreenshotSettingsKey, ct);
            if (string.IsNullOrWhiteSpace(stored))
                return Results.Ok(ScreenshotSettingsConfig.Default);

            try
            {
                var settings = JsonSerializer.Deserialize(stored, AppJsonContext.Default.ScreenshotSettingsConfig);
                return Results.Ok(settings is { IsValid: true } ? settings : ScreenshotSettingsConfig.Default);
            }
            catch (JsonException)
            {
                return Results.Ok(ScreenshotSettingsConfig.Default);
            }
        });

        group.MapPut("/screenshot-settings", async (
            ScreenshotSettingsConfig settings, ConfigRepository repo, CancellationToken ct) =>
        {
            if (!settings.IsValid)
                return Results.BadRequest(
                    $"A screenshot width must be {ScreenshotSettingsConfig.MinWidthPx}-{ScreenshotSettingsConfig.MaxWidthPx} px, and the aspect ratio and destination must be named.");

            await repo.SetAsync(
                ConfigRepository.ScreenshotSettingsKey,
                JsonSerializer.Serialize(settings, AppJsonContext.Default.ScreenshotSettingsConfig),
                ct);

            return Results.Ok(settings);
        });

        group.MapPut("/ui-layout", async (
            UiLayoutConfig layout, ConfigRepository repo, CancellationToken ct) =>
        {
            await repo.SetAsync(
                ConfigRepository.UiLayoutKey,
                JsonSerializer.Serialize(layout, AppJsonContext.Default.UiLayoutConfig),
                ct);

            return Results.Ok(layout);
        });

        // Which elements a report includes, per measurement kind. Same contract as the layout: the
        // client owns the vocabulary, so a document this build cannot read is replaced by the
        // defaults (every element) rather than surfaced.
        group.MapGet("/report-settings", async (
            ConfigRepository repo, CancellationToken ct) =>
        {
            string? stored = await repo.GetAsync(ConfigRepository.ReportSettingsKey, ct);
            if (string.IsNullOrWhiteSpace(stored))
                return Results.Ok(ReportSettingsConfig.Default);

            try
            {
                var settings = JsonSerializer.Deserialize(stored, AppJsonContext.Default.ReportSettingsConfig);
                return Results.Ok(settings is { IsValid: true } ? settings : ReportSettingsConfig.Default);
            }
            catch (JsonException)
            {
                return Results.Ok(ReportSettingsConfig.Default);
            }
        });

        group.MapPut("/report-settings", async (
            ReportSettingsConfig settings, ConfigRepository repo, CancellationToken ct) =>
        {
            if (!settings.IsValid)
                return Results.BadRequest("Every report element must be a non-empty id under a non-empty kind.");

            await repo.SetAsync(
                ConfigRepository.ReportSettingsKey,
                JsonSerializer.Serialize(settings, AppJsonContext.Default.ReportSettingsConfig),
                ct);

            return Results.Ok(settings);
        });

        // Which icon-rail panels are pinned beside the chart, per kind, top first. The report settings'
        // contract exactly: the ids are the client's, and an unreadable document is replaced by the
        // default — nothing pinned, i.e. the chart at full width — which costs a pin and nothing else.
        group.MapGet("/rail-pins", async (
            ConfigRepository repo, CancellationToken ct) =>
        {
            string? stored = await repo.GetAsync(ConfigRepository.RailPinsKey, ct);
            if (string.IsNullOrWhiteSpace(stored))
                return Results.Ok(RailPinsConfig.Default);

            try
            {
                var pins = JsonSerializer.Deserialize(stored, AppJsonContext.Default.RailPinsConfig);
                return Results.Ok(pins is { IsValid: true } ? pins : RailPinsConfig.Default);
            }
            catch (JsonException)
            {
                return Results.Ok(RailPinsConfig.Default);
            }
        });

        group.MapPut("/rail-pins", async (
            RailPinsConfig pins, ConfigRepository repo, CancellationToken ct) =>
        {
            if (!pins.IsValid)
                return Results.BadRequest("Every pinned id must be a non-empty string under a non-empty kind.");

            await repo.SetAsync(
                ConfigRepository.RailPinsKey,
                JsonSerializer.Serialize(pins, AppJsonContext.Default.RailPinsConfig),
                ct);

            return Results.Ok(pins);
        });

        // The height each screen's chart was dragged to, per kind. Same contract again, and the
        // default — an empty document — means "fit the chart to the view", which is what every
        // chart did before this existed, so a document this build cannot read costs a dragged
        // height and nothing else.
        group.MapGet("/chart-height", async (
            ConfigRepository repo, CancellationToken ct) =>
        {
            string? stored = await repo.GetAsync(ConfigRepository.ChartHeightKey, ct);
            if (string.IsNullOrWhiteSpace(stored))
                return Results.Ok(ChartHeightConfig.Default);

            try
            {
                var heights = JsonSerializer.Deserialize(stored, AppJsonContext.Default.ChartHeightConfig);
                return Results.Ok(heights is { IsValid: true } ? heights : ChartHeightConfig.Default);
            }
            catch (JsonException)
            {
                return Results.Ok(ChartHeightConfig.Default);
            }
        });

        // The chart line styles (Configuration ▸ Chart lines). The chart height's contract: an
        // unreadable document is replaced by the default, which is the built-in colours.
        group.MapGet("/line-styles", async (
            ConfigRepository repo, CancellationToken ct) =>
        {
            string? stored = await repo.GetAsync(ConfigRepository.LineStylesKey, ct);
            if (string.IsNullOrWhiteSpace(stored))
                return Results.Ok(LineStylesConfig.Default);

            try
            {
                var styles = JsonSerializer.Deserialize(stored, AppJsonContext.Default.LineStylesConfig);
                return Results.Ok(styles is { IsValid: true } ? styles : LineStylesConfig.Default);
            }
            catch (JsonException)
            {
                return Results.Ok(LineStylesConfig.Default);
            }
        });

        group.MapPut("/line-styles", async (
            LineStylesConfig styles, ConfigRepository repo, CancellationToken ct) =>
        {
            if (!styles.IsValid)
            {
                return Results.BadRequest(
                    "Every line style needs a non-empty key; a colour is #rrggbb and a style one of "
                        + string.Join(", ", LineStylesConfig.Dashes) + ".");
            }

            await repo.SetAsync(
                ConfigRepository.LineStylesKey,
                JsonSerializer.Serialize(styles, AppJsonContext.Default.LineStylesConfig),
                ct);

            return Results.Ok(styles);
        });

        group.MapPut("/chart-height", async (
            ChartHeightConfig heights, ConfigRepository repo, CancellationToken ct) =>
        {
            if (!heights.IsValid)
            {
                return Results.BadRequest(
                    $"Every chart height must be between {ChartHeightConfig.MinHeightPx} and "
                        + $"{ChartHeightConfig.MaxHeightPx} pixels, under a non-empty key.");
            }

            await repo.SetAsync(
                ConfigRepository.ChartHeightKey,
                JsonSerializer.Serialize(heights, AppJsonContext.Default.ChartHeightConfig),
                ct);

            return Results.Ok(heights);
        });
    }
}

/// <summary>What the FFT settings panel shows for a user weighting slot: the table's name and extent, not its rows.</summary>
public sealed record UserWeightingSummary(string Name, string? SourcePath, int PointCount, double MinFreqHz, double MaxFreqHz, DateTimeOffset ImportedUtc);

/// <summary>Both user weighting slots; a null slot is empty.</summary>
public sealed record UserWeightingResponse(UserWeightingSummary? User1, UserWeightingSummary? User2);

/// <summary>The file to import into a user weighting slot -- a path on the server's machine, from the in-app file listing.</summary>
public sealed record ImportWeightingRequest(string Path);

/// <summary>The folder to remember for one browse purpose.</summary>
public sealed record LastDirectoryRequest(string Path);

/// <summary>
/// The clock difference measured on the bench as it stands, for the two device dialogs.
///
/// <para><see cref="TwoClocks"/> is the distinction a null <see cref="Ppm"/> cannot make on its own:
/// a bench with one device has no such quantity at all, where one with two has simply never
/// measured it. The first wants no drift panel; the second wants one, with a button.</para>
/// </summary>
public sealed record BenchClockDriftResponse(
    double? Ppm,
    double? SpreadPpm,
    double? SigmaPpm,
    double? ToneMarginDb,
    DateTimeOffset? MeasuredUtc,
    string? OutputLabel,
    string? InputLabel,
    bool TwoClocks);

/// <summary>
/// The sound card's front-end gain, the one part of <see cref="SoundCardConfig"/> that can be
/// written without rebuilding the device.
/// </summary>
/// <param name="LeftDb">The gain ahead of the left input, in dB. A 10:1 divider is -20.</param>
/// <param name="RightDb">The same for the right input.</param>
/// <param name="Unit">
/// How the app should <i>display</i> these, "Db" or "Times"; null keeps the current setting. It
/// never changes what the two figures mean -- they are dB either way.
/// </param>
public sealed record SoundCardGainConfig(double LeftDb, double RightDb, string? Unit = null);
