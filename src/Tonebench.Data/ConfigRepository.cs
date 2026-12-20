using Dapper;
using Tonebench.Dsp;

namespace Tonebench.Data;

/// <summary>
/// The impedance fixture as the application remembers it: the reference resistor, the level
/// calibration runs drive at, and the two captured standards.
///
/// <para><b>Stored as one document, and that is deliberate.</b> The four fields are only meaningful
/// together — a calibration belongs to the resistor it was taken through (see
/// <paramref name="ReferenceOhms"/>), so writing them separately would allow a half-updated fixture
/// to be applied to a measurement, which is worse than having none.</para>
/// </summary>
/// <param name="ReferenceOhms">
/// The series resistor the standards were captured through, and the default a new impedance
/// measurement starts from.
///
/// <para><b>The calibration is only valid at this resistance.</b> Both standards are stored as the
/// measured channel ratio, and both depend on R: an open reads <c>a·Z_in/(R + Z_in)</c> and a short
/// reads <c>a·Z_lead/(R + Z_lead)</c>. Applying them at a different R silently mis-corrects every
/// reading, so a measurement that uses this fixture takes this resistance with it rather than its
/// own.</para>
/// </param>
/// <param name="CapturedLowHz">The band the standards actually cover. Outside it a calibration curve is held flat, which is an extrapolation and has to be reported rather than assumed.</param>
/// <param name="CapturedUtc">When the standards were taken, so a stale calibration can be recognised as one.</param>
public sealed record ImpedanceFixtureConfig(
    double ReferenceOhms,
    double CalibrationLevelValue,
    string LevelUnit,
    ImpedanceCalibration? OpenCal = null,
    ImpedanceCalibration? ShortCal = null,
    double CapturedLowHz = 0.0,
    double CapturedHighHz = 0.0,
    string? CapturedUtc = null)
{
    /// <summary>What a machine with no stored fixture starts from. 100 ohms is what a typical bench fixture is built with.</summary>
    public static ImpedanceFixtureConfig Default { get; } = new(
        ReferenceOhms: 100.0,
        CalibrationLevelValue: 0.0,
        LevelUnit: "Dbv");

    /// <summary>Whether there is anything here worth applying. An open alone is useful; a short alone is not, since the open is what the short is corrected against.</summary>
    public bool HasCalibration => OpenCal is { IsUsable: true };
}

/// <summary>
/// How the window is laid out: the preferences that describe this screen rather than any measurement.
///
/// <para>Stored server-side rather than in the browser's <c>localStorage</c>, so the layout reads the
/// same in every tab and survives a browser cache clear. It sits in the configuration database
/// and not the measurement history for the usual reason — a project file copied to another machine
/// must not carry this screen's layout with it.</para>
/// </summary>
/// <param name="SidebarPinned">
/// Whether the measurement sidebar stays open at its full width. Unpinned, it collapses to a rail of
/// icons and floats open over the content while hovered, which is the extra chart width a small
/// screen needs. Pinned is the default because it is what the app always did.
/// </param>
/// <remarks>Until 2026-12-09 it also carried whether the two fixed rails of the old measurement
/// layout were collapsed; that layout is gone, and a stored document still naming them reads back
/// with the extra fields ignored.</remarks>
public sealed record UiLayoutConfig(bool SidebarPinned = true)
{
    public static UiLayoutConfig Default { get; } = new();
}

/// <summary>
/// Where the file browser was last pointed, keyed by what it was being used for — <c>project</c>,
/// <c>simulation</c>, and so on.
///
/// <para>Per purpose rather than one folder for everything: a bench's projects and its LTspice runs
/// live nowhere near each other, and a single remembered folder would send each dialog to the other
/// one's. The keys are the callers' own strings, so a new browse site needs no change here.</para>
///
/// <para>A missing or unreadable document is an empty map, which is the same as never having
/// browsed: the dialog then starts where it always did.</para>
/// </summary>
public sealed record LastDirectoriesConfig(IReadOnlyDictionary<string, string> Directories)
{
    public static LastDirectoriesConfig Default { get; } = new(new Dictionary<string, string>());

    /// <summary>The folder remembered for <paramref name="key"/>, or null.</summary>
    public string? For(string key) =>
        Directories.TryGetValue(key, out string? path) && !string.IsNullOrWhiteSpace(path) ? path : null;

    /// <summary>This document with one purpose's folder replaced.</summary>
    public LastDirectoriesConfig With(string key, string path)
    {
        var next = new Dictionary<string, string>(Directories, StringComparer.Ordinal) { [key] = path };
        return new LastDirectoriesConfig(next);
    }
}

/// <summary>
/// One project file the user opened, for the welcome screen's recent list. <paramref name="Name"/>
/// is a copy of the project's name at the time, so the list can be drawn without opening ten
/// databases — and so a file that has since gone missing can still be listed by name.
/// </summary>
public sealed record RecentProjectEntry(string Path, string Name, DateTimeOffset LastOpenedUtc);

/// <summary>The recent-projects list, most recent first — see <see cref="RecentProjects"/> for its rules.</summary>
public sealed record RecentProjectsConfig(IReadOnlyList<RecentProjectEntry> Entries)
{
    public static RecentProjectsConfig Default { get; } = new([]);
}

/// <summary>
/// Whether the app starts on the welcome screen. Unchecked, the last opened project is opened at
/// startup instead — if its file still exists; a missing file falls back to the welcome screen
/// rather than an error, since there is nothing to show an error on yet.
/// </summary>
public sealed record StartupConfig(bool ShowWelcomeOnStartup = true)
{
    public static StartupConfig Default { get; } = new();
}

/// <summary>
/// Whether a measurement's settings are written the moment they change, instead of waiting for its
/// Save button. On by default (since 2026-09-19): a setting left unsaved is the commoner mistake,
/// and the explicit Save is still there for a bench that would rather turn this off.
/// </summary>
public sealed record AutosaveConfig(bool Enabled = true)
{
    public static AutosaveConfig Default { get; } = new();
}

/// <summary>
/// Configuration ▸ Acquisition ▸ "Allow 384 kHz sample rate (experimental)": whether the QA403
/// reports 384 kHz as a capture rate — see <c>DeviceCapabilities.Qa403Experimental</c>, which
/// records what was measured there and why the generator is refused at that rate.
///
/// <para>Off by default, and that is the whole point of it being a setting: 384 kHz is undocumented
/// by QuantAsylum and is <i>input-only</i> — the DAC emits rubbish there and cycles the analyzer's
/// own output protection relay, so a voiced generator above 192 kHz is refused outright. (It does
/// buy real reach on the input, to about 180 kHz, measured with an external source; an earlier note
/// here said it bought none, which was a loopback measuring the generator's reconstruction filter.)
/// Nobody should meet the rate without having asked for it.</para>
/// </summary>
public sealed record Experimental384kConfig(bool Enabled = false)
{
    public static Experimental384kConfig Default { get; } = new();
}

/// <summary>
/// QA403 settings ▸ "Auto-range step-down delay": how long a peak must stay under-range before the
/// input range steps down to a more sensitive one, in milliseconds.
///
/// <para>A device register rather than something the app computes, so this document is only the
/// <i>durable</i> copy of it — <c>AutoRangeStepDownDelaySetting</c> is the live one, and
/// <c>AnalyzerDeviceFactory</c> writes it into every device it builds, which is what carries it
/// across a restart and across an analyzer switch. It was neither until 2026-10-06: the value went
/// straight into the ranger and went back to 1000 ms the next time the app started, which is a
/// setting that cannot be used for anything that matters.</para>
///
/// <para>The default is <c>Qa40xAutoRanger.DefaultStepDownDelayMs</c>, repeated here because
/// <c>Tonebench.Data</c> does not reference <c>Tonebench.Device</c> — the two are pinned against
/// each other by <c>AutoRangeStepDownDelayTests</c> rather than by the compiler. The ceiling is a
/// minute: the ranger's own hysteresis is what rides out a beating multitone, and a step-down that
/// takes longer than most sweeps is indistinguishable from step-down turned off.</para>
/// </summary>
public sealed record AutoRangeStepDownDelayConfig(double DelayMs = 1000.0)
{
    public const double MaxDelayMs = 60_000.0;

    public static AutoRangeStepDownDelayConfig Default { get; } = new();

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid => double.IsFinite(DelayMs) && DelayMs >= 0.0 && DelayMs <= MaxDelayMs;
}

/// <summary>
/// Whether the log file carries the detailed record a fault report needs: every API request with
/// its status and timing, and the Debug-level lines the ordinary Information floor drops.
///
/// <para><b>On by default</b> (since 2026-10-03), which is a deliberate reversal. The setting was
/// written for a tester who is <i>told</i> to switch it on before reproducing a problem -- and that
/// only works for a fault anyone knew to expect. The faults this app actually has are intermittent
/// (a dropped RX chunk, a stalled pump, a GC pause), so the first report of one arrives after the
/// run that showed it, and a log written at the Information floor cannot answer for it. Paying for
/// the detail always is cheaper than asking a user to reproduce something that happens once an hour.
/// Still a switch rather than a constant, and still persisted, so a bench that would rather not
/// write a request line per call can turn it off and have that survive a restart.</para>
/// </summary>
public sealed record DiagnosticLoggingConfig(bool Enabled = true)
{
    public static DiagnosticLoggingConfig Default { get; } = new();
}

/// <summary>
/// Whether the oscilloscope shows its capture rate: how many records the trigger engine committed,
/// how many the run collected, and how many reached the chart, per second.
///
/// <para><b>Off by default</b>, and a switch rather than always on, because the three figures are a
/// bench diagnostic rather than a reading every session needs -- the chart header is otherwise kept
/// for things that change what a trace <i>means</i>. What it answers is why an intensity-graded
/// persistence picture builds at the speed it does: the haze accumulates per record drawn, which is
/// the last and smallest of the three.</para>
///
/// <para>Persisted, so a bench that is chasing this keeps it across a restart -- the half of the
/// detailed-logging reasoning that still applies to a figure nobody can reproduce on demand.</para>
/// </summary>
public sealed record CaptureRateConfig(bool Enabled = false)
{
    public static CaptureRateConfig Default { get; } = new();
}

/// <summary>
/// Whether every acquisition is recorded to disk as a pair of WAV files -- the input stream as the
/// analyzer digitized it and the stimulus as the DAC was told to play it -- and how large one of
/// those files may get before recording stops.
///
/// <para><b>Off by default, and that is about size rather than cost.</b> 192 kHz stereo float32 is
/// 1.5 MB/s per direction, so a continuous run left unattended would fill a disk; the recorder keeps
/// the ten newest recordings and stops each file at the cap. See <c>StreamRecorder</c> for what the
/// two files can and cannot be evidence of.</para>
/// </summary>
public sealed record StreamRecordingConfig(bool Enabled = false, int MaxFileMegabytes = 256)
{
    public static StreamRecordingConfig Default { get; } = new();
}

/// <summary>
/// How a date and time is written wherever the app puts one on paper -- the Screenshot's date
/// line, a report's "Taken" row and its "Generated" line. The vocabulary is the client's
/// (<c>web/src/dateTime.ts</c>): the server keeps the id and checks only that it is a non-empty
/// string, so a build that adds a format needs no server change, and an id this build's client
/// does not know falls back to the system locale on the way out.
/// </summary>
public sealed record DateTimeFormatConfig(string Format = "system")
{
    public static DateTimeFormatConfig Default { get; } = new();

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid => !string.IsNullOrWhiteSpace(Format) && Format.Length <= 64;
}

/// <summary>One kept screenshot caption and the measurement it was typed for, by name.</summary>
public sealed record ScreenshotCaption(string Measurement, string Title)
{
    public const int MaxLength = 500;

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        !string.IsNullOrWhiteSpace(Measurement) && Measurement.Length <= MaxLength
        && !string.IsNullOrWhiteSpace(Title) && Title.Length <= MaxLength;
}

/// <summary>
/// The Screenshot dialog's answers, kept so the next screenshot needs none of them asked again.
/// The size is a pixel width, the aspect ratio and destination are the client's own ids
/// (<c>web/src/screenshot.ts</c>), validated no further than "present", for the same reason as
/// <see cref="DateTimeFormatConfig"/>.
/// </summary>
/// <param name="Captions">
/// The kept captions, one per measurement, most recently used first. A caption is offered again
/// only on the measurement it was typed for; every other screenshot opens on its own name (see
/// ScreenshotDialog.vue).
///
/// <para>It was a single title plus the one measurement name it belonged to. That held the rule it
/// was written for, but only until a screenshot was taken of a different measurement, which
/// overwrote the slot and silently forgot the first caption — so "kept for that measurement" was
/// true of whichever one you had photographed last, and no other. One per measurement was asked for
/// on 2026-10-17; config migration 005 carries an existing pair into the list.</para>
///
/// <para>Capped at <see cref="MaxCaptions"/>, oldest dropped, because the list is keyed by a name
/// that is never cleaned up: a measurement renamed or deleted leaves its caption behind, and
/// nothing would ever shorten the list again. The client caps it identically
/// (<c>MAX_SCREENSHOT_CAPTIONS</c>); this is the backstop for a document that arrived some other
/// way.</para>
/// </param>
public sealed record ScreenshotSettingsConfig(
    bool SaveText = false,
    bool AddDate = false,
    int WidthPx = 1500,
    string AspectRatio = "3:2",
    string Destination = "file",
    bool Monochrome = false,
    IReadOnlyList<ScreenshotCaption>? Captions = null)
{
    public const int MinWidthPx = 500;
    public const int MaxWidthPx = 2000;

    /// <summary>Matches <c>MAX_SCREENSHOT_CAPTIONS</c> in <c>web/src/screenshot.ts</c>.</summary>
    public const int MaxCaptions = 50;

    public static ScreenshotSettingsConfig Default { get; } = new();

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        WidthPx >= MinWidthPx && WidthPx <= MaxWidthPx
        && !string.IsNullOrWhiteSpace(AspectRatio) && AspectRatio.Length <= 16
        && !string.IsNullOrWhiteSpace(Destination) && Destination.Length <= 32
        && (Captions is null || (Captions.Count <= MaxCaptions && Captions.All(c => c is { IsValid: true })));
}

/// <summary>
/// The project file that was open most recently — what <see cref="StartupConfig"/> reopens. Server-owned:
/// written by the project session on every open, never by the client, and distinct from the recent
/// list's head because Close leaves it alone (the user closed the project, not their preference for
/// it) while Delete clears it.
/// </summary>
public sealed record LastOpenedProjectConfig(string? Path)
{
    public static LastOpenedProjectConfig Default { get; } = new((string?)null);
}

/// <summary>
/// How long the DUT is given to settle after every stimulus change, before the analysis window
/// starts filling. Applied server-side, at the one place every generator change passes through
/// (<c>DeviceSessionService.ConfigureGeneratorAsync</c>), so it covers the live FFT screen and every
/// sweep point alike — not the browser's Run button, which is where it used to live.
///
/// <para>Stored here rather than in <c>localStorage</c> for the same reason as the fixture: the
/// runners execute on the server and cannot read a browser's storage, and a settle time describes
/// this bench (its amplifier's coupling caps, its external gear), which is what the configuration
/// database is for.</para>
/// </summary>
/// <param name="CaptureDelayMs">
/// Milliseconds of audio discarded after the stimulus latency, on every generator change and at
/// every acquisition start with the generator on. 0 disables it. Bounded by
/// <see cref="MaxCaptureDelayMs"/> — a settle time that is a sizeable fraction of a sweep point is a
/// mistake, not a preference.
/// </param>
public sealed record CaptureDelayConfig(double CaptureDelayMs = 0.0)
{
    public const double MaxCaptureDelayMs = 10_000.0;

    public static CaptureDelayConfig Default { get; } = new();

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid => double.IsFinite(CaptureDelayMs) && CaptureDelayMs >= 0.0 && CaptureDelayMs <= MaxCaptureDelayMs;
}

/// <summary>
/// The grid frequency this bench runs on, for the measurements that leave mains hum out of their
/// noise figures.
///
/// <para><b>A bench constant and therefore configuration, where the <i>switch</i> that uses it is
/// stored with each measurement.</b> That split is the point: the frequency belongs to the wall
/// socket, so a project file taken from a 60 Hz bench to a 50 Hz one reads correctly instead of
/// carrying the sender's grid, and nobody sets it twice. Whether a given measurement excludes the
/// hum is a property of that measurement — it changes what its figures mean — and lives in
/// <c>params_json</c> beside the weighting.</para>
///
/// <para>Only 50 and 60 Hz exist in practice, but this is stored as a number rather than an enum so
/// a bench on something unusual is not locked out, and because the analyzer wants a frequency
/// anyway.</para>
/// </summary>
/// <param name="MainsFrequencyHz">The mains fundamental in hertz. 50 where nothing has been stored.</param>
public sealed record MainsFrequencyConfig(double MainsFrequencyHz = 50.0)
{
    public const double MinMainsFrequencyHz = 10.0;
    public const double MaxMainsFrequencyHz = 1000.0;

    public static MainsFrequencyConfig Default { get; } = new();

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        double.IsFinite(MainsFrequencyHz)
        && MainsFrequencyHz >= MinMainsFrequencyHz
        && MainsFrequencyHz <= MaxMainsFrequencyHz;
}

/// <summary>
/// How long a deleted measurement or result stays in the trash before it is destroyed for real.
/// Applied by <c>TrashRepository.PurgeOlderThanAsync</c>, which runs when a project file is opened.
///
/// <para>Here rather than in the project file, like every other setting: it describes how this bench
/// wants to work, and a project copied to another machine must not carry one person's retention
/// policy with it. The trash itself <em>is</em> per project file — it is rows in that file — so the
/// same number governs whichever project is open.</para>
/// </summary>
/// <param name="Days">
/// Days, at least <see cref="MinDays"/>. There is deliberately no "keep forever": the trash is a
/// safety net for a misclick, and one that never empties is a second copy of the project file
/// growing inside it — the captures a sweep saves run to megabytes each.
/// </param>
// The literal 14 rather than DefaultDays: a primary constructor's default cannot name a const
// declared in its own body. The two are pinned together by TrashRetentionConfigTests.
public sealed record TrashRetentionConfig(int Days = 14)
{
    public const int DefaultDays = 14;
    public const int MinDays = 1;

    /// <summary>Ten years. A bound, not a recommendation — see the remarks on <c>Days</c>.</summary>
    public const int MaxDays = 3650;

    public static TrashRetentionConfig Default { get; } = new();

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid => Days >= MinDays && Days <= MaxDays;
}

/// <summary>
/// The gain of whatever sits between the DUT and each analyzer input, in dB: a 10:1 divider in
/// front of the left input is <c>LeftDb = -20</c>. The pipeline divides every sample by it as it
/// arrives, so each level the app reports is the DUT's output rather than what reached the
/// analyzer. Per input, because a bench fixture rarely puts the divider on both -- an impedance or
/// response measurement that references the right channel has the DUT on one side only. 0 means
/// nothing in the path. Bounded at ±<see cref="MaxAbsDb"/>: a 60 dB divider brings +92 dBV down
/// to the analyzer's ceiling, and anything past that is a typo.
/// </summary>
/// <param name="Unit">
/// How the two figures are <i>read</i> -- "Db", or "Times" for a plain ratio, a 10:1 divider being
/// 0.1 rather than −20. A display preference and nothing else: the stored value is dB either way,
/// which is what <c>params_json</c> records and what the pipeline divides by, so a project measured
/// through a divider reads the same whichever way the bench happened to spell it.
///
/// <para>Stored <b>per bench</b>, beside the gain it describes, rather than as one app-wide
/// preference -- the sound card has carried its own <c>GainDisplayUnit</c> since it was written, and
/// a second, global unit would be a third thing to keep in step with the two gains. A document
/// written before this field existed has none, and the record's default makes that "Db".</para>
///
/// <para>A string rather than an enum for the reason <see cref="AnalyzerKindConfig.Kind"/> gives:
/// the number behind an enum member is an implementation detail a reordering would silently change
/// the meaning of.</para>
/// </param>
/// <summary>
/// How the DUT is cabled to the analyzer's generator outputs: <c>false</c> for single-ended (the
/// level is the voltage on OUT+), <c>true</c> for balanced (the level is the voltage between OUT+ and
/// OUT−, each leg carrying half). One switch for both channels. A bench setting rather than a
/// measurement's, like the external gain: it describes the cabling, and a measurement records the
/// figure it ran with as provenance only. Ignored by an analyzer that has no − outputs.
/// </summary>
public sealed record OutputConnectionConfig(bool Balanced = false)
{
    public static OutputConnectionConfig Default { get; } = new();
}

// The literal "Db" rather than DefaultUnit below: a record's primary-constructor default cannot
// name a const declared in its own body. The two are pinned together by ExternalGainConfigTests.
public sealed record ExternalGainConfig(double LeftDb = 0.0, double RightDb = 0.0, string Unit = "Db")
{
    public const double MaxAbsDb = 60.0;

    /// <summary>Read as dB — what a document written before the unit existed means.</summary>
    public const string DefaultUnit = "Db";

    /// <summary>Read as a plain ratio.</summary>
    public const string TimesUnit = "Times";

    public static ExternalGainConfig Default { get; } = new();

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        double.IsFinite(LeftDb) && Math.Abs(LeftDb) <= MaxAbsDb
        && double.IsFinite(RightDb) && Math.Abs(RightDb) <= MaxAbsDb
        && IsKnownUnit(Unit);

    /// <summary>True for a unit this app knows how to display.</summary>
    public static bool IsKnownUnit(string? unit) => unit is DefaultUnit or TimesUnit;

    /// <summary>The given unit if it is one we know, else dB — for reading a hand-edited document.</summary>
    public static string NormaliseUnit(string? unit) => IsKnownUnit(unit) ? unit! : DefaultUnit;
}

/// <summary>
/// Which analyzer the app came up on last, so it comes up on it again.
/// </summary>
/// <param name="Kind">
/// The <c>DeviceKind</c> name — "Hardware", "Simulated" or "SoundCard". Stored as a string rather
/// than the enum's number because the number is an implementation detail that a reordering would
/// silently change the meaning of, and because an unrecognised name can then fall back rather than
/// selecting whatever kind happens to sit at that index.
/// </param>
public sealed record AnalyzerKindConfig(string Kind = "Hardware")
{
    public static AnalyzerKindConfig Default { get; } = new();
}

/// <summary>
/// One measured clock difference, kept against the pair of devices it was measured between.
/// </summary>
/// <param name="OutputKey">
/// A stable identity for the device that played — see <c>BenchClockKey</c>, which is the only thing
/// that makes one. A <i>card</i> rather than an endpoint: one interface shows up as several
/// endpoints with different names, and a crystal belongs to the whole device.
/// </param>
/// <param name="InputKey">The same for the device that captured.</param>
/// <param name="OutputLabel">What to call the playing device on screen. Display only — never compared.</param>
/// <param name="InputLabel">The same for the capturing device.</param>
/// <param name="Ppm">How far the input's clock runs from the output's, in parts per million.</param>
public sealed record ClockDriftEntry(
    string OutputKey,
    string InputKey,
    string OutputLabel,
    string InputLabel,
    double Ppm,
    double? SpreadPpm = null,
    double? SigmaPpm = null,
    double? ToneMarginDb = null,
    DateTimeOffset MeasuredUtc = default)
{
    public bool IsValid =>
        !string.IsNullOrWhiteSpace(OutputKey)
        && !string.IsNullOrWhiteSpace(InputKey)
        && double.IsFinite(Ppm)
        && Math.Abs(Ppm) <= SoundCardConfig.MaxAbsClockDriftPpm;

    /// <summary>Whether this entry was measured between the two devices named.</summary>
    public bool Matches(string outputKey, string inputKey) =>
        string.Equals(OutputKey, outputKey, StringComparison.OrdinalIgnoreCase)
        && string.Equals(InputKey, inputKey, StringComparison.OrdinalIgnoreCase);
}

/// <summary>
/// Every clock difference this bench has measured, kept per pair of devices.
///
/// <para><b>A list rather than one slot</b>, because a figure is expensive to take — thirty
/// readings, a minute of tone — and a bench that swaps a card for an afternoon should not have to
/// re-measure both ways round. It is capped all the same: a pairing nobody has used for sixteen
/// pairings is one whose devices have probably moved anyway.</para>
///
/// <para>Its own document rather than a field on <c>SoundCardConfig</c>, where the figure lived
/// until 2026-11-13, because the quantity is a property of <i>two devices</i> and neither has to be
/// a sound card: a QA403 captuing while a USB DAC plays is two crystals exactly as much as two
/// cards are. The old fields are still there, unread, and were carried into here once.</para>
/// </summary>
public sealed record ClockDriftConfig(IReadOnlyList<ClockDriftEntry> Entries)
{
    public static ClockDriftConfig Default { get; } = new([]);

    /// <summary>Oldest dropped past this. A bench has a handful of pairings; sixteen is generous.</summary>
    public const int MaxEntries = 16;

    public bool IsValid => Entries is not null && Entries.All(e => e.IsValid);

    /// <summary>The figure measured between these two devices, or null.</summary>
    public ClockDriftEntry? For(string outputKey, string inputKey) =>
        Entries?.FirstOrDefault(e => e.Matches(outputKey, inputKey));

    /// <summary>
    /// This store with <paramref name="entry"/> in it, replacing any earlier reading of the same
    /// pairing and newest first — so the cap drops the pairing nobody has measured for longest.
    /// </summary>
    public ClockDriftConfig With(ClockDriftEntry entry)
    {
        var kept = (Entries ?? [])
            .Where(e => !e.Matches(entry.OutputKey, entry.InputKey))
            .Take(MaxEntries - 1);

        return new ClockDriftConfig([entry, .. kept]);
    }
}

/// <summary>
/// A composite analyzer: which device plays, which device captures, and the rate the generator runs
/// at. Read when the app comes up on <c>DeviceKind.Split</c>, and by the split dialog.
/// </summary>
/// <param name="InputKind">
/// The <c>DeviceKind</c> name of the capturing half -- "Hardware", "Simulated" or "SoundCard",
/// stored as a string for the reason <see cref="AnalyzerKindConfig"/> is. "Split" is not one of
/// them: a composite cannot be half of a composite.
/// </param>
/// <param name="OutputKind">The <c>DeviceKind</c> name of the generating half.</param>
/// <param name="GeneratorSampleRateHz">
/// The rate the generating half is streamed at, or <b>0</b> for "follow the analysis rate" -- which
/// is the default, and makes a split behave exactly like a single device.
///
/// <para>Stored rather than derived because it is a measurement decision: a DAC under test wants
/// its own rate, and a slow DAC against a fast ADC is the correct configuration for ultrasonic
/// residue rather than a compromise. Whether the pair is <i>usable</i> is checked when the
/// generator is configured, not here -- a document that refused its own values could not be
/// stored, and a figure a later hardware change invalidates has to be reportable rather than
/// unloadable.</para>
/// </param>
public sealed record SplitDeviceConfig(
    string InputKind = "Hardware",
    string OutputKind = "SoundCard",
    double GeneratorSampleRateHz = 0.0)
{
    /// <summary>A QA40x capturing while a sound card plays -- the bench this feature was asked for.</summary>
    public static SplitDeviceConfig Default { get; } = new();

    /// <summary>
    /// Past this a figure is a typo rather than a sample rate. Deliberately well above anything the
    /// app offers (192 kHz on a card, 384 experimental on a QA403 input): the ladder a half can
    /// actually play is the device's own answer, and checking membership here would make this
    /// document unloadable the day a card is replaced.
    /// </summary>
    public const double MaxGeneratorSampleRateHz = 768_000.0;

    public bool IsValid =>
        !string.IsNullOrWhiteSpace(InputKind)
        && !string.IsNullOrWhiteSpace(OutputKind)
        && double.IsFinite(GeneratorSampleRateHz)
        && GeneratorSampleRateHz >= 0.0
        && GeneratorSampleRateHz <= MaxGeneratorSampleRateHz;
}

/// <summary>
/// Which programmable load the app should look for, so a bench that has one comes up with it
/// connected and a bench that has not is never told about a device it does not own.
/// </summary>
/// <param name="Kind">
/// The <c>ProgrammableLoadKind</c> name — "None", "Qa451" or "Simulated". A string for the same
/// reason <see cref="AnalyzerKindConfig"/> stores one: an enum's numbers are an implementation
/// detail that a reordering would silently reinterpret.
/// </param>
public sealed record ProgrammableLoadConfig(string Kind = "None")
{
    public static ProgrammableLoadConfig Default { get; } = new();
}

/// <summary>
/// Which sound card the analyzer is, how it is wired, and where its full scale sits in volts.
///
/// <para><b>One document, not several.</b> A calibration only means anything against the device,
/// the channel pair and the rate it was taken on; splitting them lets a card be swapped while its
/// predecessor's millivolts survive, which is a wrong answer that looks like a right one. Same
/// reasoning as <see cref="ImpedanceFixtureConfig"/>.</para>
///
/// <para><b>Devices are named, never indexed.</b> PortAudio's indices renumber whenever anything is
/// plugged in or a driver updates, and an index that silently resolves to a different card is a
/// calibration quietly applied to the wrong hardware.</para>
///
/// <para>It lives in the configuration database rather than a project file: the card is a property
/// of this bench, and a project copied to another machine must not carry it.</para>
/// </summary>
/// <param name="OutputFullScalePeakMv">
/// Peak millivolts at digital full scale on the output, or null before that step has been run. Null
/// is not zero and not a guess: an uncalibrated card reports its levels as dBFS and says so.
/// </param>
/// <param name="GainDisplayUnit">
/// Whether the status bar shows the two front-end gains in dB or as a plain ratio. Display only --
/// the stored value is always dB, which is what every measurement's parameters record.
/// </param>
public sealed record SoundCardConfig(
    string InputHostApi = "",
    string InputDeviceName = "",
    string OutputHostApi = "",
    string OutputDeviceName = "",
    int InputChannelOffset = 0,
    int OutputChannelOffset = 0,
    // Kept in step with SoundCardStreamSettle.DefaultMs by hand -- Tonebench.Data has no reference
    // to Tonebench.Device, and this is the default a *stored* document gets when the field is
    // absent, so the two must agree or a fresh install and a reopened one settle differently.
    double StreamStartSettleMs = 2000.0,
    double? OutputFullScalePeakMv = null,
    double? InputFullScalePeakMvLeft = null,
    double? InputFullScalePeakMvRight = null,
    DateTimeOffset? CalibratedUtc = null,
    double FrontEndGainLeftDb = 0.0,
    double FrontEndGainRightDb = 0.0,
    string GainDisplayUnit = "Db",
    double MinStimulusFrequencyHz = 20.0,
    // **Which hardware each full scale was measured on.** A full scale is a property of one device
    // and one channel pair, so changing either leaves a stored figure describing something that is
    // no longer in the path -- and the figure is what turns samples into volts, so every reading
    // afterwards is wrong by whatever the two cards differ by, with nothing on screen saying so.
    // Only CalibratedUtc was recorded before, which says *when* and not *what*.
    //
    // Empty means "not recorded", which is every document written before 2026-11-11 and is NOT the
    // same as "differs" -- a bench that calibrated last year must not be told its calibration is
    // stale merely because this build cannot tell. The client treats unknown as no complaint.
    string OutputCalibratedHostApi = "",
    string OutputCalibratedDeviceName = "",
    int OutputCalibratedChannelOffset = 0,
    string InputCalibratedHostApi = "",
    string InputCalibratedDeviceName = "",
    int InputCalibratedChannelOffset = 0,
    // **How far the input's clock runs from the output's, in ppm** -- what the Clock drift test
    // measured, remembered so the chirp correction can use it without re-measuring. Null means
    // never measured, which is every bench that has not run the test.
    //
    // It is kept with the sound card's settings because that is what it is a property of: two
    // crystals, one per device. It is *not* a property of a DUT, so it is deliberately not stored
    // in a project -- a result records the figure it was corrected with (see
    // ImpulseResponseParameters.ClockDriftPpm), which is provenance rather than a setting to
    // restore.
    double? ClockDriftPpm = null,
    /// <summary>The spread of the readings it was averaged from, in ppm; null from a single reading.</summary>
    double? ClockDriftSpreadPpm = null,
    // **The two figures that say whether the stored drift is worth believing**, kept beside it for
    // the reason the stamp below is: a number with no quality beside it cannot be re-judged later,
    // and this one goes on to *change* every chirp measurement. The dialog that measured them shows
    // all four; without these two, reopening the sound-card dialog a week later shows a bare ppm
    // figure and no way to tell a settled run from a scattered one.
    //
    // Sigma is the robust scatter of one reading (ClockDriftStatus.SigmaPpm) and is what the
    // stability verdict keys on; the spread above is raw max-minus-min and is the only thing that
    // reveals an outlier at all. Read together they separate "one bad record" from "genuinely
    // unsettled" -- which is why both are stored and neither replaces the other.
    double? ClockDriftSigmaPpm = null,
    /// <summary>
    /// The <b>weakest</b> record's tone-against-everything-else margin over the run, in dB — not
    /// the best and not the mean. A run whose worst record was marginal is a run where a cable was
    /// half out for part of it, which is exactly the fault a summary of the good records hides.
    /// Matches what the drift dialog shows while measuring.
    /// </summary>
    double? ClockDriftToneMarginDb = null,
    DateTimeOffset? ClockDriftMeasuredUtc = null,
    // **Which two devices it was measured between**, for the same reason the full scales carry
    // theirs: a figure measured between one pair says nothing about another, and this one is used
    // to *change* a measurement, so a stale one corrects a response by the wrong ramp and leaves no
    // trace of having done so.
    //
    // Unlike the calibration stamps there is no channel offset here, and that is a real
    // distinction rather than an omission: a full scale is a property of one channel pair, where a
    // crystal is a property of the whole device -- so moving to another channel pair of the same
    // card leaves this figure true.
    string ClockDriftInputHostApi = "",
    string ClockDriftInputDeviceName = "",
    string ClockDriftOutputHostApi = "",
    string ClockDriftOutputDeviceName = "")
{
    /// <summary>The same bound the external gain uses, and for the same reason: past it, it is a typo rather than a fixture.</summary>
    public const double MaxAbsGainDb = ExternalGainConfig.MaxAbsDb;

    /// <summary>A card's full scale outside this is a mis-entered voltmeter reading, not a card.</summary>
    public const double MinFullScaleMv = 0.1;

    public const double MaxFullScaleMv = 1_000_000.0;

    /// <summary>
    /// Past this a figure is not a clock difference at all. Two independent crystals differ by at
    /// most a few hundred ppm; the large readings are a card running at a rate it was not asked for
    /// -- 44.1 kHz against 48 kHz is 81 250 ppm, which is a real and diagnosable fault and so has
    /// to be storable. Ten per cent is past every such pair and short of anything a clock can do.
    /// </summary>
    public const double MaxAbsClockDriftPpm = 100_000.0;

    public static SoundCardConfig Default { get; } = new();

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(InputDeviceName) && !string.IsNullOrWhiteSpace(OutputDeviceName);

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        InputChannelOffset >= 0 && InputChannelOffset <= 64
        && OutputChannelOffset >= 0 && OutputChannelOffset <= 64
        && double.IsFinite(StreamStartSettleMs) && StreamStartSettleMs >= 0.0 && StreamStartSettleMs <= 10_000.0
        && double.IsFinite(FrontEndGainLeftDb) && Math.Abs(FrontEndGainLeftDb) <= MaxAbsGainDb
        && double.IsFinite(FrontEndGainRightDb) && Math.Abs(FrontEndGainRightDb) <= MaxAbsGainDb
        && double.IsFinite(MinStimulusFrequencyHz) && MinStimulusFrequencyHz >= 0.0 && MinStimulusFrequencyHz <= 1_000.0
        && (GainDisplayUnit == "Db" || GainDisplayUnit == "Times")
        && IsFullScaleValid(OutputFullScalePeakMv)
        && IsFullScaleValid(InputFullScalePeakMvLeft)
        && IsFullScaleValid(InputFullScalePeakMvRight)
        && (ClockDriftPpm is null
            || (double.IsFinite(ClockDriftPpm.Value) && Math.Abs(ClockDriftPpm.Value) <= MaxAbsClockDriftPpm));

    private static bool IsFullScaleValid(double? mv) =>
        mv is null || (double.IsFinite(mv.Value) && mv.Value >= MinFullScaleMv && mv.Value <= MaxFullScaleMv);

    /// <summary>
    /// Records that the output full scale now in this configuration was measured on the output it
    /// currently names. Called by the calibration runner at the moment it stores the figure, so the
    /// two can never disagree — a stamp applied anywhere later would be a claim rather than a fact.
    /// </summary>
    public SoundCardConfig StampOutputCalibration() => this with
    {
        OutputCalibratedHostApi = OutputHostApi,
        OutputCalibratedDeviceName = OutputDeviceName,
        OutputCalibratedChannelOffset = OutputChannelOffset,
    };

    /// <summary>
    /// The input's counterpart. Note the loopback source calibrates the input <i>through</i> this
    /// card's output, so an input figure taken that way also depends on the output's — which the
    /// dialog already says, and which is why the output's own drift is reported separately rather
    /// than folded into this one.
    /// </summary>
    public SoundCardConfig StampInputCalibration() => this with
    {
        InputCalibratedHostApi = InputHostApi,
        InputCalibratedDeviceName = InputDeviceName,
        InputCalibratedChannelOffset = InputChannelOffset,
    };

    /// <summary>
    /// Records a measured clock difference against the pair it was measured between. Called by
    /// <c>ClockDriftRunner</c> at the moment the run ends, for the reason the two stamps above are
    /// applied where their figures are produced: a stamp written anywhere later is a claim rather
    /// than a fact.
    /// </summary>
    public SoundCardConfig StampClockDrift(
        double ppm,
        double? spreadPpm,
        double? sigmaPpm,
        double? toneMarginDb,
        DateTimeOffset measuredUtc) => this with
    {
        ClockDriftPpm = ppm,
        ClockDriftSpreadPpm = spreadPpm,
        ClockDriftSigmaPpm = sigmaPpm,
        ClockDriftToneMarginDb = toneMarginDb,
        ClockDriftMeasuredUtc = measuredUtc,
        ClockDriftInputHostApi = InputHostApi,
        ClockDriftInputDeviceName = InputDeviceName,
        ClockDriftOutputHostApi = OutputHostApi,
        ClockDriftOutputDeviceName = OutputDeviceName,
    };

    /// <summary>
    /// Whether the stored drift figure was measured between the two devices now selected.
    ///
    /// <para><b>An unstamped figure is treated as applying</b>, which is the opposite of what the
    /// calibration notices do with an unstamped full scale -- and for the opposite reason. There,
    /// unknown provenance means "cannot tell", and a bench is not told its year-old calibration is
    /// stale merely because this build cannot say. Here there is no such history: the stamp was
    /// written the same day as the field, so a figure with no stamp cannot exist except by hand
    /// editing, and reading one as applicable is both harmless and the simpler rule.</para>
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool ClockDriftMatchesPairing =>
        string.IsNullOrEmpty(ClockDriftInputDeviceName)
        || (ClockDriftInputHostApi == InputHostApi
            && ClockDriftInputDeviceName == InputDeviceName
            && ClockDriftOutputHostApi == OutputHostApi
            && ClockDriftOutputDeviceName == OutputDeviceName);
}

/// <summary>
/// One user weighting table, stored parsed: the QA40x-style "frequency, dB" file's rows, with the
/// file's sign convention (positive = attenuation, see <see cref="Tonebench.Dsp.WeightingPoint"/>).
/// Stored as its points and not as a path, because the file is the user's and may move; the
/// name and source path are for the panel to say where the table came from.
/// </summary>
/// <param name="Name">What the panel shows beside the slot — the file name without its extension.</param>
/// <param name="SourcePath">Where it was imported from, informational only.</param>
/// <param name="Points">The table itself, at least two rows.</param>
/// <param name="ImportedUtc">When it was imported.</param>
public sealed record UserWeightingTable(string Name, string? SourcePath, IReadOnlyList<Tonebench.Dsp.WeightingPoint> Points, DateTimeOffset ImportedUtc)
{
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        !string.IsNullOrWhiteSpace(Name)
        && Points is { Count: >= 2 }
        && Points.All(p => double.IsFinite(p.FreqHz) && p.FreqHz > 0.0 && double.IsFinite(p.AttenuationDb));
}

/// <summary>
/// One named filter chain in the bench's library: a patch somebody composed and wants to reach for
/// again.
///
/// <para><b>The library is a palette, never a reference.</b> A measurement goes on storing the
/// whole chain in its own <c>params_json</c> and records this name only as provenance — nothing
/// re-resolves it at read time. That is <c>impulse_result.reference_name</c>'s arrangement, and it
/// is what keeps an imported measurement correct on a bench whose library is empty. Storing an id
/// or a name the run had to look up would reproduce both faults
/// <c>ImpulseResponseParameters.ReferenceCalibrationId</c> has to be documented around: going stale
/// against an entry somebody deleted, and naming a different chain after a transfer.</para>
/// </summary>
/// <param name="Name">
/// What to call it. Compared case-insensitively, so one patch cannot be saved twice under spellings
/// that look identical in the list — unlike <c>measurement_type.name</c>, whose SQLite index is a
/// binary compare, this is a JSON document and nothing indexes it.
/// </param>
/// <param name="Chain">
/// The patch itself. Note a chain holding an <c>Impulse</c> block carries a <i>project-relative</i>
/// <c>.wav</c> path (<c>ImpulseKernelLoader.ForStorage</c>), so loading that entry into a different
/// project may not resolve the file — which <c>Resolve</c> already reports by name, naming both the
/// stored form and where it looked.
/// </param>
/// <param name="SavedUtc">When it was saved, so the list can show the newest first.</param>
public sealed record NamedFilterChain(string Name, FilterChainSpec Chain, DateTimeOffset SavedUtc = default)
{
    /// <summary>
    /// A name, and a patch whose blocks could be built.
    ///
    /// <para><b>The block checks are a floor, not the validation</b> — <c>TryMapFilter</c> is the
    /// authority and answers in the user's own words, and every entry this app writes has been
    /// through it. What the floor is for is a document that did not come from there: one edited by
    /// hand, and one a later build widens with a member this one does not know.</para>
    ///
    /// <para><b>It is deliberately not a guard against the <c>ResolveDutyPercent</c> trap</b>, and
    /// that was measured rather than assumed. That trap is about an unset <c>init</c> <i>member</i>,
    /// which the source-generated resolver leaves at the type's <c>default</c> instead of at its
    /// initialiser; <see cref="FilterBlockSpec"/> is wholly positional, so an omitted field takes
    /// its <b>constructor</b> default and a stored block with no <c>q</c> reads back as 0.707 as
    /// written. <c>FilterLibraryTests.ABlockWithNoQ_KeepsItsConstructorDefault</c> pins that, so a
    /// member added to that record as an <c>init</c> property rather than a parameter would fail
    /// there — which is the only way this floor becomes load-bearing.</para>
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        !string.IsNullOrWhiteSpace(Name)
        && Name.Length <= FilterChainSpec.MaxNameLength
        && Chain is { Blocks: not null }
        && Chain.Blocks.All(IsBuildable)
        // The patch's own refusals as well -- a loop, a duplicate wire, a wire naming a block that is
        // not there -- which TryMapFilter applies on the way in and this floor did not, so a
        // hand-edited entry could carry a patch no endpoint would have accepted. 2026-12-02.
        && Chain.Validate() is null;

    private static bool IsBuildable(FilterBlockSpec block) =>
        double.IsFinite(block.FrequencyHz)
        && block.FrequencyHz >= 0.0
        && double.IsFinite(block.Q)
        && block.Q > 0.0
        && double.IsFinite(block.GainDb)
        && block.Order is >= 1 and <= 8;

    /// <summary>Whether this is the entry called <paramref name="name"/>.</summary>
    public bool Matches(string name) => string.Equals(Name, name, StringComparison.OrdinalIgnoreCase);
}

/// <summary>
/// The filter chains this bench has saved by name.
///
/// <para><b>Per bench rather than per project</b>, like the loopback references and the impedance
/// fixture: a named patch is something somebody designed and wants on every project, where a
/// <c>.tbench</c> holds that project's own measurements. Portability costs nothing either way,
/// because the chain travels by value inside the measurement — see <see cref="NamedFilterChain"/>.
/// </para>
///
/// <para><b>One document rather than a table.</b> <c>LoopbackReferenceRepository</c> earned its own
/// migration because it keeps an impulse-response <i>blob</i> keyed by name and rate; a chain is a
/// few kilobytes of JSON, so the key/value store this file is built on is the lighter answer.</para>
///
/// <para><b>Nothing in the acquisition path reads this.</b> The chain reaches the device by value
/// through the generator and <c>spectrum-config</c> seams exactly as it does today, so there is no
/// <c>*Setting</c> singleton and no <c>StartupSettingsLoader</c> line — which is worth stating,
/// because every other bench-wide setting needs one and that method's order is load-bearing.</para>
/// </summary>
public sealed record FilterLibraryConfig(IReadOnlyList<NamedFilterChain> Entries)
{
    public static FilterLibraryConfig Default { get; } = new([]);

    /// <summary>
    /// How many named patches a bench may keep. Fifty is far more than anyone composes.
    ///
    /// <para><b>Reaching it refuses the save rather than evicting the oldest</b>, which is the one
    /// place this record departs from <see cref="ClockDriftConfig"/>, whose shape it otherwise
    /// follows. A drift figure is cheap to re-measure and a pairing nobody has used has probably
    /// moved anyway; a named chain is somebody's design work, and dropping one to make room for
    /// another would be silent data loss. The endpoint refuses by name and says which; this type
    /// only reports the state through <see cref="IsFull"/>.</para>
    /// </summary>
    public const int MaxEntries = 50;

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        Entries is not null && Entries.Count <= MaxEntries && Entries.All(e => e.IsValid);

    /// <summary>Whether a <i>new</i> name has nowhere to go. Saving over an existing one always does.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsFull => (Entries?.Count ?? 0) >= MaxEntries;

    /// <summary>The entry of that name, or null.</summary>
    public NamedFilterChain? For(string name) => Entries?.FirstOrDefault(e => e.Matches(name));

    /// <summary>
    /// This library with <paramref name="entry"/> in it, replacing any entry of the same name and
    /// newest first, so the list reads most-recently-saved downwards. It does not evict — see
    /// <see cref="MaxEntries"/>.
    /// </summary>
    public FilterLibraryConfig With(NamedFilterChain entry) =>
        new([entry, .. (Entries ?? []).Where(e => !e.Matches(entry.Name))]);

    /// <summary>This library without the entry of that name. Absent is not an error — the caller reports that.</summary>
    public FilterLibraryConfig Without(string name) =>
        new((Entries ?? []).Where(e => !e.Matches(name)).ToList());
}

/// <summary>
/// One microphone on this bench: a name, the rows of its calibration file, and what is known of
/// its sensitivity.
///
/// <para><b>The rows are stored, not the path</b>, for <see cref="UserWeightingTable"/>'s reason:
/// the file is the user's and may move. <see cref="SourcePath"/> is where it was read from, kept so
/// the library can say so, and is never read again.</para>
///
/// <para><see cref="SensitivityMvPerPa"/> is the figure the app uses for a dB SPL reading: a
/// property of the microphone, meaningful against this app's own volt calibration. It is the one
/// field the user types, and it starts as whatever the file wrote in mV/Pa, if anything.
/// <see cref="FileSensitivityDbfs"/> and <see cref="FileSensFactorDb"/> are what the file said in
/// REW's two other spellings, kept only to be shown: a dBFS figure is a reading on whatever
/// interface and gain it was taken with, and a USB microphone's factor means something only to
/// software that knows that microphone's input-volume law.</para>
/// </summary>
public sealed record MicrophoneEntry(
    string Name,
    IReadOnlyList<Tonebench.Dsp.MicCalPoint> Points,
    double? SensitivityMvPerPa = null,
    string? Serial = null,
    string? Notes = null,
    string? SourcePath = null,
    DateTimeOffset ImportedUtc = default,
    double? FileSensitivityDbfs = null,
    double? FileSensFactorDb = null)
{
    public const int MaxNameLength = 80;

    public const int MaxNotesLength = 2000;

    /// <summary>
    /// The widest sensitivity accepted, in mV/Pa. Measurement microphones run from about 1 to about
    /// 100 mV/Pa; a figure a thousand times outside that is a unit typed wrong (V/Pa, or µV/Pa) and
    /// would put every dB SPL reading 60 dB out.
    /// </summary>
    public const double MinSensitivityMvPerPa = 0.01;

    public const double MaxSensitivityMvPerPa = 10_000.0;

    /// <summary>
    /// A name, at least two rows, every value finite, frequencies positive and strictly ascending,
    /// phase on every row or none, and a sensitivity in range or absent. The parser enforces all of
    /// it on the way in; this is the floor for a document that did not come from there.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid
    {
        get
        {
            if (string.IsNullOrWhiteSpace(Name) || Name.Length > MaxNameLength)
                return false;
            if (Notes is { Length: > MaxNotesLength })
                return false;
            if (SensitivityMvPerPa is { } mv && !IsSensitivityInRange(mv))
                return false;
            if (Points is not { Count: >= 2 })
                return false;
            int withPhase = 0;
            for (int i = 0; i < Points.Count; i++)
            {
                var p = Points[i];
                if (!double.IsFinite(p.FreqHz) || !(p.FreqHz > 0.0) || !double.IsFinite(p.GainDb))
                    return false;
                if (p.PhaseDeg is { } phase)
                {
                    if (!double.IsFinite(phase))
                        return false;
                    withPhase++;
                }
                if (i > 0 && !(p.FreqHz > Points[i - 1].FreqHz))
                    return false;
            }
            return withPhase == 0 || withPhase == Points.Count;
        }
    }

    public static bool IsSensitivityInRange(double mvPerPa) =>
        double.IsFinite(mvPerPa) && mvPerPa >= MinSensitivityMvPerPa && mvPerPa <= MaxSensitivityMvPerPa;

    /// <summary>Whether this is the entry called <paramref name="name"/>, case ignored like the filter library.</summary>
    public bool Matches(string? name) => string.Equals(Name, name?.Trim(), StringComparison.OrdinalIgnoreCase);
}

/// <summary>
/// The microphones this bench owns, by name.
///
/// <para><b>Per bench rather than per project</b>: a microphone is hardware on the bench. A
/// measurement records the <i>name</i> of the microphone it was taken through and the sensitivity
/// it used, as provenance — never the rows and never an id — so nothing re-resolves an entry
/// later, and deleting or renaming one costs a stored measurement nothing. That is
/// <c>impulse_result.reference_name</c>'s arrangement, and it avoids both documented faults of
/// <c>ImpulseResponseParameters.ReferenceCalibrationId</c>.</para>
///
/// <para><b>Reaching <see cref="MaxEntries"/> refuses an import rather than evicting</b>, the
/// filter library's rule: a calibration file is somebody's paid-for data, not a figure that is cheap
/// to measure again.</para>
/// </summary>
public sealed record MicrophoneLibraryConfig(IReadOnlyList<MicrophoneEntry> Entries)
{
    public static MicrophoneLibraryConfig Default { get; } = new([]);

    public const int MaxEntries = 50;

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsFull => (Entries?.Count ?? 0) >= MaxEntries;

    /// <summary>The entry of that name, or null.</summary>
    public MicrophoneEntry? For(string? name) =>
        string.IsNullOrWhiteSpace(name) ? null : Entries?.FirstOrDefault(e => e.Matches(name));

    /// <summary>
    /// This library with <paramref name="entry"/> in it. An entry of the same name is replaced
    /// <b>where it stands</b> rather than moved to the front, so editing a sensitivity does not
    /// reorder the list under the reader; a new name goes on the end.
    /// </summary>
    public MicrophoneLibraryConfig With(MicrophoneEntry entry)
    {
        var entries = (Entries ?? []).ToList();
        int index = entries.FindIndex(e => e.Matches(entry.Name));
        if (index >= 0)
            entries[index] = entry;
        else
            entries.Add(entry);
        return new MicrophoneLibraryConfig(entries);
    }

    /// <summary>
    /// This library with the entry called <paramref name="oldName"/> replaced by
    /// <paramref name="entry"/> in the same place — a rename keeps the order too.
    /// </summary>
    public MicrophoneLibraryConfig Replacing(string oldName, MicrophoneEntry entry)
    {
        var entries = (Entries ?? []).ToList();
        int index = entries.FindIndex(e => e.Matches(oldName));
        if (index >= 0)
            entries[index] = entry;
        else
            entries.Add(entry);
        return new MicrophoneLibraryConfig(entries);
    }

    /// <summary>This library without the entry of that name. Absent is not an error — the caller reports that.</summary>
    public MicrophoneLibraryConfig Without(string name) =>
        new((Entries ?? []).Where(e => !e.Matches(name)).ToList());
}

/// <summary>
/// Which microphone is on which input, by name, and whether the correction is on.
///
/// <para><see cref="Enabled"/> is the Configuration ▸ Acquisition switch, and it is what keeps the
/// status bar and the pipeline exactly as they were on a bench that has no microphone. Turning it
/// off keeps the assignment, so turning it on again puts back what was there; with it off, nothing
/// is corrected whatever the two names say.</para>
///
/// <para>An assignment naming a microphone the library no longer holds reads as no microphone on
/// that input. The library's own routes keep the two documents in step on a rename or a delete, so
/// that state is reachable only by editing the database by hand.</para>
/// </summary>
public sealed record MicrophoneInputsConfig(bool Enabled = false, string? Left = null, string? Right = null)
{
    public static MicrophoneInputsConfig Default { get; } = new();
}

/// <summary>
/// Which elements a PDF report of a measurement includes, remembered per measurement kind — the
/// vocabulary (<c>chart</c>, <c>description</c>, <c>settings</c>, <c>measurements</c>, ...) is the
/// client's, and it only ever uses what it recognises, so the server stores the strings and checks
/// nothing but that they are strings. A kind with no entry gets every element it offers.
/// </summary>
/// <param name="Elements">The element ids to include, in the client's own order.</param>
/// <param name="Views">Which of the kind's chart views to include (the client's ids); null on a document written before views were chosen.</param>
/// <param name="Mode">How several measurements share a report: <c>combined</c> (one chart) or <c>individual</c> (a chart each); null before it existed.</param>
/// <param name="Offered">
/// The element ids the Report dialog offered when this choice was made. It is what tells an element
/// the user <i>declined</i> from one that did not exist yet: the client includes an element its
/// stored choice was never offered, so a newly added one reaches a bench that has already saved a
/// choice, and an untick after that sticks. Null on a document written before it was recorded, which
/// reads as "offered nothing", i.e. every element is new exactly once.
/// </param>
public sealed record ReportKindSettings(
    string[] Elements,
    string[]? Views = null,
    string? Mode = null,
    string[]? Offered = null);

/// <summary>
/// The report settings document, one entry per measurement kind. Lives here rather than in the
/// project database because it describes how this user likes a report, not what a measurement was.
/// </summary>
/// <param name="Kinds">The per-kind choices.</param>
/// <param name="ChartsMonochrome">Whether report charts are rendered in black and white. One flag for every kind — a project report spans kinds and prints as one document; null on a document written before it existed.</param>
public sealed record ReportSettingsConfig(Dictionary<string, ReportKindSettings> Kinds, bool? ChartsMonochrome = null)
{
    public static ReportSettingsConfig Default { get; } = new(new Dictionary<string, ReportKindSettings>());

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        Kinds is not null
        && Kinds.All(kind => !string.IsNullOrWhiteSpace(kind.Key)
                             && kind.Value?.Elements is { } elements
                             && elements.All(e => !string.IsNullOrWhiteSpace(e))
                             && (kind.Value.Views is null || kind.Value.Views.All(v => !string.IsNullOrWhiteSpace(v)))
                             && (kind.Value.Offered is null || kind.Value.Offered.All(e => !string.IsNullOrWhiteSpace(e)))
                             && kind.Value.Mode is null or "combined" or "individual");
}

/// <summary>
/// Which icon-rail panels are pinned open beside the chart, per measurement <i>kind</i>, top first.
///
/// <para>The icon rail (the 2026-12 narrow-design frame) opens a panel as a fly-out over the chart,
/// or pins it into a docked column that the chart makes room for. Several can be pinned at once and
/// they stack in the order of this list, which is also the order they were dragged into — so one
/// list is both "which" and "in what order", and there is nothing to keep in step.</para>
///
/// <para>Per kind rather than per measurement, and in the configuration database rather than in a
/// project file, for <see cref="UiLayoutConfig"/>'s reasons: a pinned panel is a habit of the
/// person at the bench, not a property of what was measured. The ids are the client's own rail item
/// ids and the server checks nothing but that they are strings — an id this build does not render is
/// dropped by the client, not refused here.</para>
/// </summary>
/// <param name="Kinds">The pinned item ids per kind, keyed by the client's measurement-kind name.</param>
/// <param name="ShortcutModifier">
/// The key held with a digit to open the n-th rail button — Configuration ▸ General ▸ "Panel
/// shortcuts". The client's vocabulary (<c>Alt</c> or <c>Ctrl</c>, see <c>web/src/layout/iconRail.ts</c>);
/// null means the client's default, Alt, which is what a document written before the setting
/// existed reads as. Checked here for length only, like <see cref="DateTimeFormatConfig"/>, so a
/// value this build does not know falls back to the default on the client rather than making the
/// whole document — and every pin in it — unreadable.
/// </param>
/// <param name="Drawers">
/// The results drawer under the chart, per kind: which tab, whether it is open, and the height it
/// was dragged to (narrow design step 3, 2026-12-09). On this document rather than one of its own
/// because it is the same frame's per-kind layout, read at the same moment by the same component.
/// Null on a document written before the drawer existed. Checked as leniently as the modifier, and
/// for the same reason: the client clamps the height and drops a tab it does not render, so nothing
/// a newer or older build wrote here may cost the pins beside it.
/// </param>
/// <param name="Readouts">
/// The Readouts tab's tiles, per kind, in drawing order (2026-12-11, forum post #90): which reading
/// each tile shows, on which input, how big, and the range of its bar. On this document for the
/// drawer's reason — how somebody arranges their bench's readouts is this bench's, and a project
/// file sent elsewhere must not carry it. Null on a document written before the tab existed, which
/// the client reads as "open the default tiles"; an empty list is a bench that removed them all.
/// Checked for shape only: a reading this build does not know is the client's to drop.
/// </param>
/// <param name="Docks">
/// Per kind, the results-drawer tabs taken out of the drawer and where to (2026-12-11): above the
/// chart, between it and the drawer, below the drawer, or a window of their own, keyed
/// <c>tab:&lt;id&gt;</c>. A panel with no entry is in the drawer. This bench's layout for the
/// drawer's reason. Checked for shape only; the client drops a key or a zone it does not draw.
/// </param>
public sealed record RailPinsConfig(
    Dictionary<string, string[]> Kinds,
    string? ShortcutModifier = null,
    Dictionary<string, ResultsDrawerState>? Drawers = null,
    Dictionary<string, ReadoutWidgetState[]>? Readouts = null,
    Dictionary<string, Dictionary<string, DockPlacement>>? Docks = null)
{
    public static RailPinsConfig Default { get; } = new(new Dictionary<string, string[]>());

    /// <summary>More tiles than any bench could read; the client caps its own list lower.</summary>
    public const int MaxReadoutsPerKind = 64;

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        Kinds is not null
        && Kinds.All(kind => !string.IsNullOrWhiteSpace(kind.Key)
                             && kind.Value is not null
                             && kind.Value.All(id => !string.IsNullOrWhiteSpace(id)))
        && (ShortcutModifier is null || (!string.IsNullOrWhiteSpace(ShortcutModifier) && ShortcutModifier.Length <= 16))
        && (Drawers is null || Drawers.All(drawer => !string.IsNullOrWhiteSpace(drawer.Key)
                                                     && drawer.Value is not null
                                                     && (drawer.Value.Tab is null || drawer.Value.Tab.Length <= 64)
                                                     && (drawer.Value.Order is null
                                                         || (drawer.Value.Order.Length <= 64
                                                             && drawer.Value.Order.All(id => !string.IsNullOrWhiteSpace(id) && id.Length <= 64)))))
        && (Readouts is null || Readouts.All(kind => !string.IsNullOrWhiteSpace(kind.Key)
                                                     && kind.Value is not null
                                                     && kind.Value.Length <= MaxReadoutsPerKind
                                                     && kind.Value.All(widget => widget is not null)))
        && (Docks is null || Docks.All(kind => !string.IsNullOrWhiteSpace(kind.Key)
                                               && kind.Value is not null
                                               && kind.Value.All(panel => !string.IsNullOrWhiteSpace(panel.Key)
                                                                          && panel.Key.Length <= 64
                                                                          && panel.Value is not null)));
}

/// <summary>Where one panel is drawn outside its home — see <see cref="RailPinsConfig.Docks"/>.</summary>
/// <param name="Zone">The client's zone name (<c>center-top</c>, <c>center-mid</c>, <c>center-bottom</c>,
/// <c>window</c>); one this build does not know sends the panel home on the client.</param>
/// <param name="Order">Place within the zone, top first.</param>
public sealed record DockPlacement(string? Zone, int Order);

/// <summary>One Readouts tile — see <see cref="RailPinsConfig.Readouts"/>. Every field is the client's
/// vocabulary and is normalised there (web/src/readouts/widgets.ts); nothing here is refused but a
/// missing entry.</summary>
/// <param name="Id">The tile's id within its kind's list.</param>
/// <param name="Metric">The reading's label, as the client's metrics list spells it ("THD+N %").</param>
/// <param name="Secondary">A second reading printed small under the first, or null.</param>
/// <param name="Channel">"L" or "R".</param>
/// <param name="Cols">Width in grid columns.</param>
/// <param name="Rows">Height in grid rows.</param>
/// <param name="Bar">The bar's range in the reading's bar unit, or null for no bar.</param>
/// <param name="Spark">Whether the tile draws a sparkline (2026-12-11); false on a tile stored before.</param>
/// <param name="X">The tile's first grid column, 0-based (2026-12-11); null on a tile stored before,
/// which the client lays out in order as the grid used to flow it.</param>
/// <param name="Y">The tile's first grid row, 0-based; null with <paramref name="X"/>.</param>
public sealed record ReadoutWidgetState(
    string? Id,
    string? Metric,
    string? Secondary,
    string? Channel,
    int Cols,
    int Rows,
    ReadoutBarRange? Bar,
    bool Spark = false,
    int? X = null,
    int? Y = null);

/// <summary>A Readouts tile's bar range, in the reading's own bar unit (dB, dBV…).</summary>
public sealed record ReadoutBarRange(double Min, double Max);

/// <summary>One kind's results drawer — see <see cref="RailPinsConfig.Drawers"/>.</summary>
/// <param name="Tab">The tab last opened; kept while the drawer is closed, so the next open returns to it.</param>
/// <param name="Open">False when only the tab strip shows.</param>
/// <param name="HeightPx">The height last dragged to, in CSS pixels; 0 or less means the client's default.</param>
/// <param name="Order">The order the tabs were dragged into, by the client's tab ids (2026-12-11); null
/// or absent is the screen's own order. An id this build does not render is the client's to skip.</param>
public sealed record ResultsDrawerState(string? Tab, bool Open, int HeightPx, string[]? Order = null);

/// <summary>
/// The height each measurement screen's chart was dragged to, in CSS pixels, keyed by the client's
/// own composed key (the measurement kind, and for a screen that shows two fitted charts at once
/// the chart as well — see the client's <c>chartHeightKey</c>).
///
/// <para>Here rather than in the project database for <see cref="UiLayoutConfig"/>'s and
/// <see cref="RailPinsConfig"/>'s reason: how tall somebody likes their chart describes this
/// bench's screen, not what a measurement was, and a project file copied to another machine must
/// not carry one window's layout with it. A key with no entry means "fit the chart to the view",
/// which is what every chart did before this existed and what a reset writes back.</para>
///
/// <para>The <b>bounds are the client's, repeated</b>, and that duplication is deliberate: the
/// client clamps so a drag cannot run away, and the server clamps because this document is also
/// reachable by hand and is read on every startup. Neither check is the other's backstop — they
/// answer a drag and a file. The figures must stay in step with
/// <c>MIN_RESULT_CHART_HEIGHT_PX</c>/<c>MAX_RESULT_CHART_HEIGHT_PX</c>, which is what
/// <c>ChartHeightConfigTests</c> pins.</para>
/// </summary>
/// <param name="Charts">The per-chart heights, keyed by the client's composed key.</param>
public sealed record ChartHeightConfig(Dictionary<string, int> Charts)
{
    /// <summary>The floor a chart will not be dragged below — the client's MIN_RESULT_CHART_HEIGHT_PX.</summary>
    public const int MinHeightPx = 320;

    /// <summary>The ceiling a chart will not be dragged past — the client's MAX_RESULT_CHART_HEIGHT_PX.</summary>
    public const int MaxHeightPx = 4000;

    public static ChartHeightConfig Default { get; } = new(new Dictionary<string, int>());

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        Charts is not null
        && Charts.All(chart => !string.IsNullOrWhiteSpace(chart.Key)
                               && chart.Value >= MinHeightPx
                               && chart.Value <= MaxHeightPx);
}

/// <summary>
/// One chart line's global colour and style — see the client's <c>charts/lineStyles.ts</c>. Each
/// field left null follows the built-in default.
/// </summary>
public sealed record LineStyleSetting(string? Light = null, string? Dark = null, string? Dash = null);

/// <summary>
/// The bench's chart line styles (Configuration ▸ Chart lines), keyed by the client's role id.
///
/// <para>The roles are the client's, so they are not checked against a list here: a role this
/// build does not know is kept and ignored, as a rail pin's id is. What is checked is what would
/// reach a canvas or a style attribute — a colour is <c>#rrggbb</c> and a style one of the four
/// names — so a hand-edited document cannot put anything else on screen.</para>
/// </summary>
public sealed record LineStylesConfig(Dictionary<string, LineStyleSetting> Lines)
{
    public static readonly string[] Dashes = ["solid", "dashed", "dotted", "dashdot"];

    /// <summary>More than every role there will ever be, and few enough to bound a document.</summary>
    public const int MaxLines = 1000;

    public static LineStylesConfig Default { get; } = new(new Dictionary<string, LineStyleSetting>());

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid =>
        Lines is not null
        && Lines.Count <= MaxLines
        && Lines.All(line => !string.IsNullOrWhiteSpace(line.Key)
                             && line.Key.Length <= 80
                             && line.Value is not null
                             && IsColor(line.Value.Light)
                             && IsColor(line.Value.Dark)
                             && (line.Value.Dash is null || Dashes.Contains(line.Value.Dash)));

    private static bool IsColor(string? value) =>
        value is null
        || (value.Length == 7 && value[0] == '#' && value.Skip(1).All(Uri.IsHexDigit));
}

/// <summary>
/// Reads and writes the configuration database's key/value documents.
///
/// <para>Deliberately takes <see cref="ConfigConnectionFactory"/> and not
/// <see cref="SqliteConnectionFactory"/>: the two databases are different files with different
/// lifetimes, and the type system is what keeps this out of the measurement history.</para>
/// </summary>
public sealed class ConfigRepository(ConfigConnectionFactory factory)
{
    /// <summary>The impedance fixture's key. One document, see <see cref="ImpedanceFixtureConfig"/>.</summary>
    public const string ImpedanceFixtureKey = "impedance.fixture";

    /// <summary>The window layout's key. One document, see <see cref="UiLayoutConfig"/>.</summary>
    public const string UiLayoutKey = "ui.layout";

    /// <summary>The capture delay's key. One document, see <see cref="CaptureDelayConfig"/>.</summary>
    public const string CaptureDelayKey = "acquisition.captureDelay";

    /// <summary>This bench's grid frequency. One document, see <see cref="MainsFrequencyConfig"/>.</summary>
    public const string MainsFrequencyKey = "acquisition.mainsFrequency";

    /// <summary>The trash retention's key. One document, see <see cref="TrashRetentionConfig"/>.</summary>
    public const string TrashRetentionKey = "trash.retention";

    /// <summary>The automatic project backups' key. One document, see <c>Tonebench.App.Services.ProjectBackupConfig</c>.</summary>
    public const string ProjectBackupsKey = "project.backups";

    /// <summary>
    /// The folders the file browser was last in, one per purpose — see
    /// <see cref="LastDirectoriesConfig"/>.
    ///
    /// <para>In the configuration database rather than in browser storage, because "the folder my
    /// simulations are in" has to survive a relaunch, a second browser window and a cleared cache:
    /// per-viewer storage is for a remembered tab or an unsent draft, not for something the bench
    /// knows about itself.</para>
    /// </summary>
    public const string LastDirectoriesKey = "files.lastDirectories";

    /// <summary>The experimental 384 kHz opt-in. One document, see <see cref="Experimental384kConfig"/>.</summary>
    public const string Experimental384kKey = "acquisition.experimental384k";

    /// <summary>The external input gain's key. One document, see <see cref="ExternalGainConfig"/>.</summary>
    public const string ExternalGainKey = "acquisition.externalGain";

    /// <summary>The generator output connection's key. One document, see <see cref="OutputConnectionConfig"/>.</summary>
    public const string OutputConnectionKey = "acquisition.outputConnection";

    /// <summary>The auto-ranging step-down delay's key. One document, see <see cref="AutoRangeStepDownDelayConfig"/>.</summary>
    public const string AutoRangeStepDownDelayKey = "acquisition.autoRangeStepDownDelay";

    /// <summary>The sound-card analyzer's key. One document, see <see cref="SoundCardConfig"/>.</summary>
    public const string SoundCardKey = "soundcard.settings";

    /// <summary>Which analyzer was last selected. One document, see <see cref="AnalyzerKindConfig"/>.</summary>
    public const string AnalyzerKindKey = "device.analyzer";

    /// <summary>Which programmable load to look for. One document, see <see cref="ProgrammableLoadConfig"/>.</summary>
    public const string ProgrammableLoadKey = "device.load";

    /// <summary>The composite analyzer's two halves and generator rate. One document, see <see cref="SplitDeviceConfig"/>.</summary>
    public const string SplitDeviceKey = "device.split";

    /// <summary>Measured clock differences, per device pairing. One document, see <see cref="ClockDriftConfig"/>.</summary>
    public const string ClockDriftKey = "device.clockDrift";

    /// <summary>The named filter chains this bench has saved. One document, see <see cref="FilterLibraryConfig"/>.</summary>
    public const string FilterLibraryKey = "filters.library";

    /// <summary>The bench's microphones and their calibration files. One document, see <see cref="MicrophoneLibraryConfig"/>.</summary>
    public const string MicrophoneLibraryKey = "microphone.library";

    /// <summary>Which microphone is on which input, and whether the correction is on at all. See <see cref="MicrophoneInputsConfig"/>.</summary>
    public const string MicrophoneInputsKey = "microphone.inputs";

    /// <summary>A user weighting table's key, one document per slot (1 or 2) — see <see cref="UserWeightingTable"/>.</summary>
    public static string UserWeightingKey(int slot)
    {
        if (slot is not (1 or 2))
            throw new ArgumentOutOfRangeException(nameof(slot), slot, "User weighting slots are 1 and 2.");
        return $"measurement.weighting.user{slot}";
    }

    /// <summary>The report settings' key. One document, see <see cref="ReportSettingsConfig"/>.</summary>
    public const string ReportSettingsKey = "report.settings";

    /// <summary>The pinned icon-rail panels' key. One document, see <see cref="RailPinsConfig"/>.</summary>
    public const string RailPinsKey = "ui.railPins";

    /// <summary>The dragged chart heights' key. One document, see <see cref="ChartHeightConfig"/>.</summary>
    public const string ChartHeightKey = "ui.chartHeight";

    /// <summary>The chart line styles' key. One document, see <see cref="LineStylesConfig"/>.</summary>
    public const string LineStylesKey = "ui.lineStyles";

    /// <summary>The recent-projects list's key. One document, see <see cref="RecentProjectsConfig"/>.</summary>
    public const string RecentProjectsKey = "projects.recent";

    /// <summary>The startup behaviour's key. One document, see <see cref="StartupConfig"/>.</summary>
    public const string StartupKey = "projects.showWelcomeOnStartup";

    /// <summary>The autosave preference's key. One document, see <see cref="AutosaveConfig"/>.</summary>
    public const string AutosaveKey = "projects.autosave";

    /// <summary>The detailed-logging switch's key. One document, see <see cref="DiagnosticLoggingConfig"/>.</summary>
    public const string DiagnosticLoggingKey = "logging.diagnostic";

    /// <summary>The stream recorder's key. One document, see <see cref="StreamRecordingConfig"/>.</summary>
    public const string StreamRecordingKey = "diagnostics.streamRecording";

    /// <summary>The capture-rate readout's key. One document, see <see cref="CaptureRateConfig"/>.</summary>
    public const string CaptureRateKey = "diagnostics.captureRate";

    /// <summary>The date/time format's key. One document, see <see cref="DateTimeFormatConfig"/>.</summary>
    public const string DateTimeFormatKey = "ui.dateTimeFormat";

    /// <summary>The Screenshot dialog's remembered answers. One document, see <see cref="ScreenshotSettingsConfig"/>.</summary>
    public const string ScreenshotSettingsKey = "screenshot.settings";

    /// <summary>The last opened project's key. One document, see <see cref="LastOpenedProjectConfig"/>.</summary>
    public const string LastOpenedProjectKey = "projects.lastOpened";

    public async Task<string?> GetAsync(string key, CancellationToken ct)
    {
        await using var connection = await factory.OpenAsync(ct);
        return await connection.QuerySingleOrDefaultAsync<string?>(
            "SELECT value FROM app_setting WHERE key = @Key;", new { Key = key });
    }

    /// <summary>Writes a document, replacing whatever was there. Upsert rather than update, so a first write needs no special case.</summary>
    public async Task SetAsync(string key, string value, CancellationToken ct)
    {
        await using var connection = await factory.OpenAsync(ct);
        await connection.ExecuteAsync(
            """
            INSERT INTO app_setting (key, value, updated_utc) VALUES (@Key, @Value, @UpdatedUtc)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_utc = excluded.updated_utc;
            """,
            new { Key = key, Value = value, UpdatedUtc = DateTimeOffset.UtcNow.ToString("O") });
    }

    public async Task DeleteAsync(string key, CancellationToken ct)
    {
        await using var connection = await factory.OpenAsync(ct);
        await connection.ExecuteAsync("DELETE FROM app_setting WHERE key = @Key;", new { Key = key });
    }

    /// <summary>
    /// Every stored document, key and raw JSON, for the issue report.
    ///
    /// <para>All of them rather than the keys this build knows about: a document written by a
    /// <i>newer</i> build, or one left behind by an older one, is exactly the kind of thing that
    /// explains a fault and exactly the kind of thing a hand-written list of keys leaves out. The
    /// values come back unparsed — the report writes them through as raw JSON, so it cannot fail on
    /// a document this build could not deserialize, which is again the interesting case.</para>
    /// </summary>
    public async Task<IReadOnlyList<StoredSetting>> ListAllAsync(CancellationToken ct)
    {
        await using var connection = await factory.OpenAsync(ct);
        var rows = await connection.QueryAsync<StoredSetting>(
            "SELECT key AS Key, value AS Value, updated_utc AS UpdatedUtc FROM app_setting ORDER BY key;");
        return [.. rows];
    }
}

/// <summary>One stored configuration document, as <see cref="ConfigRepository.ListAllAsync"/> hands it out.</summary>
public sealed record StoredSetting(string Key, string Value, string UpdatedUtc);
