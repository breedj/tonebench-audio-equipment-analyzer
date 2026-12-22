using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using Tonebench.App.Endpoints;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Dsp;
using Tonebench.App.Json;

namespace Tonebench.App.Services;

/// <summary>
/// Orchestrates "save current capture" and "apply a measurement-type's parameters back to the live
/// app". Kept out of the endpoint file so it is testable without a host, matching
/// <c>GeneratorEndpoints.TryMapChannel</c>.
/// </summary>
public sealed class MeasurementSaveService(
    DeviceSessionService session,
    SpectrumPipeline spectrumPipeline,
    ThdSweepRunner sweepRunner,
    ImdSweepRunner imdSweepRunner,
    FrequencyResponseRunner responseRunner,
    SteppedResponseRunner steppedResponseRunner,
    CrosstalkRunner crosstalkRunner,
    OutputImpedanceRunner outputImpedanceRunner,
    ImpulseResponseRunner impulseRunner,
    ImpedanceRunner impedanceRunner,
    ProjectRepository projectRepository,
    MeasurementRepository measurementRepository,
    IOptions<JsonOptions> jsonOptions,
    UserWeightingSetting? userWeighting = null,
    // Optional and last, like the weighting above it: dozens of tests construct this service
    // directly, and a load is not something a save needs in order to work. DI fills it in the app.
    LoadSessionService? load = null,
    // The bench's grid frequency, for restoring a measurement that excludes mains hum. Optional for
    // the same reason, and null reads as the 50 Hz default rather than refusing the restore.
    MainsFrequencySetting? mainsFrequency = null,
    // Optional and last for the same reason as the two above: the tests that build this service
    // by hand do not save a potentiometer-tracking run, and DI fills it in the app.
    PotTrackingRunner? potTrackingRunner = null,
    MonitorRunner? monitorRunner = null,
    InputNoiseRunner? inputNoiseRunner = null,
    CmrrRunner? cmrrRunner = null,
    WowFlutterRunner? wowFlutterRunner = null,
    // The microphone in force on each input, recorded as provenance. Optional and last for the
    // runners' reason above; null reads as no microphone, which is what every test bench has.
    MicrophoneSetting? microphones = null)
{
    // Reuses the app's own HTTP JSON options (JsonStringEnumConverter etc, configured once in
    // Program.cs) rather than a second, independently-drifting JsonSerializerOptions instance —
    // params_json round-trips WindowType/AveragingMode/GeneratorKind the same way the REST API does.
    private JsonSerializerOptions SerializerOptions => jsonOptions.Value.SerializerOptions;

    /// <summary>
    /// The <c>measurement_type.kind</c> value for the live FFT spectrum screen. Mirrors
    /// web/src/measurements/kinds.ts.
    ///
    /// <para>The one kind with no predicate of its own, because it is what every <c>Is*Kind</c>
    /// below says no to -- see <see cref="HasNoLiveConfiguration"/>. Named here all the same, for
    /// the one place that has to ask the question positively rather than by elimination
    /// (<see cref="SetResultAnnotationsAsync"/>): a future kind must be refused there, not treated
    /// as an FFT result.</para>
    /// </summary>
    public const string FftSpectrumKind = "FFTSpectrum";

    /// <summary>The <c>measurement_type.kind</c> value for a THD-vs-frequency sweep. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string ThdVsFrequencyKind = "ThdVsFrequency";

    /// <summary>The <c>measurement_type.kind</c> value for a THD-vs-amplitude sweep. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string ThdVsAmplitudeKind = "ThdVsAmplitude";

    /// <summary>The <c>measurement_type.kind</c> value for an IMD-vs-amplitude sweep. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string ImdVsAmplitudeKind = "ImdVsAmplitude";

    /// <summary>
    /// Whether a kind's result is a run of sweep points rather than a single spectrum. The
    /// distinction, not the individual kind, is what every branch here actually cares about: a
    /// sweep type has no live server state to snapshot, its params_json is not an
    /// <see cref="FftSpectrumParameters"/>, and its result rows carry no spectra.
    /// </summary>
    public static bool IsSweepKind(string kind) => kind is ThdVsFrequencyKind or ThdVsAmplitudeKind or ImdVsAmplitudeKind;

    /// <summary>The <c>measurement_type.kind</c> value for a chirp frequency response. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string FrequencyResponseKind = "FrequencyResponse";

    /// <summary>The <c>measurement_type.kind</c> value for a stepped-sine Bode plot. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string SteppedResponseKind = "SteppedResponse";

    /// <summary>
    /// Whether a kind's result is a set of frequency-response curves. Its own predicate rather than
    /// a third arm of <see cref="IsSweepKind"/>: a response shares with a sweep only the property
    /// that it has no live state to snapshot. Its result rows are curves, not points, so every path
    /// that reads a result has to tell the two apart, and a kind that answered true to "is a sweep"
    /// would be read back through <c>GetSweepPointsAsync</c> and come out empty.
    ///
    /// <para>Both response kinds answer true, and that is the point of the predicate rather than an
    /// oversight: a chirp and a stepped sine are acquired completely differently but produce the
    /// same curves, save into the same <c>response_trace</c> rows, and are read back, exported and
    /// overlaid by exactly the same code. Everything downstream branches on <em>this</em>, not on
    /// the individual kind. Only <see cref="ResolveTypeParamsJson"/> and the save methods, which
    /// deal in each kind's own settings record, have to tell them apart.</para>
    /// </summary>
    public static bool IsFrequencyResponseKind(string kind) => kind is FrequencyResponseKind or SteppedResponseKind;

    /// <summary>The <c>measurement_type.kind</c> value for a crosstalk measurement. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string CrosstalkKind = "Crosstalk";

    /// <summary>An amplifier's output impedance and damping factor by the load-step method — <see cref="OutputImpedanceRunner"/>.</summary>
    public const string OutputImpedanceKind = "OutputImpedance";

    /// <summary>
    /// Whether a kind's result is a crosstalk curve. Its own predicate rather than a third arm of
    /// <see cref="IsFrequencyResponseKind"/>, for the impedance reason: it stores its curves in the
    /// <c>response_trace</c> rows, but the start endpoint, the settings record and the report
    /// sections are its own. What it shares is the storage and the chart.
    /// </summary>
    public static bool IsCrosstalkKind(string kind) => kind is CrosstalkKind;

    /// <summary>
    /// Its own predicate, like <see cref="IsImpedanceKind"/>: the result's Zout row is an impedance
    /// curve (ohms in dB) and its gain rows are response curves, so it needs its own arm wherever
    /// either family branches.
    /// </summary>
    public static bool IsOutputImpedanceKind(string kind) => kind is OutputImpedanceKind;

    /// <summary>An oscilloscope capture — <see cref="OscilloscopeRunner"/>. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string OscilloscopeKind = "Oscilloscope";

    /// <summary>
    /// Whether a kind's result is a captured waveform. Its own predicate like every other, and
    /// emphatically not an arm of one of the curve families: a scope result stores time-domain
    /// samples in <c>capture.pcm</c> and no <c>response_trace</c> row at all, so a kind that
    /// answered true to <see cref="IsFrequencyResponseKind"/> would be read back through a table it
    /// has nothing in and come out empty.
    /// </summary>
    public static bool IsOscilloscopeKind(string kind) => kind is OscilloscopeKind;

    /// <summary>The <c>measurement_type.kind</c> value for a swept-sine impulse response. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string ImpulseResponseKind = "ImpulseResponse";

    /// <summary>
    /// Whether a kind's result is an impulse response.
    ///
    /// <para>Deliberately <b>not</b> a third arm of <see cref="IsFrequencyResponseKind"/>, even
    /// though an impulse-response result does store gated magnitude and phase curves in the same
    /// <c>response_trace</c> rows. That predicate decides which start endpoint the UI drives and
    /// which reader a stored result goes through, and an impulse response has more to read back than
    /// curves — the impulse itself and the harmonic curves — so a kind that answered true to it
    /// would load half a measurement and show no sign of the rest.</para>
    /// </summary>
    public static bool IsImpulseResponseKind(string kind) => kind is ImpulseResponseKind;

    /// <summary>The <c>measurement_type.kind</c> value for an impedance measurement. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string ImpedanceKind = "Impedance";

    /// <summary>
    /// Whether a kind's result is an impedance curve.
    ///
    /// <para>Its own predicate rather than a third arm of <see cref="IsFrequencyResponseKind"/>, for
    /// the same reason <see cref="IsImpulseResponseKind"/> is: impedance does store its curves in the
    /// <c>response_trace</c> rows, but that predicate also decides which start endpoint the UI drives,
    /// which settings record <see cref="ResolveTypeParamsJson"/> writes and how a result is exported —
    /// and impedance differs in all three. What it shares is the storage, nothing else.</para>
    /// </summary>
    public static bool IsImpedanceKind(string kind) => kind is ImpedanceKind;

    /// <summary>A stereo volume control's tracking error, read while it is turned by hand — <see cref="PotTrackingRunner"/>. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string PotTrackingKind = "PotTracking";

    /// <summary>
    /// Whether a kind's result is a potentiometer-tracking run. Its own predicate and no family's:
    /// its result is neither a curve against frequency nor a run of sweep points but a list of
    /// records against time, stored as <c>capture_preview</c> rows on one capture, so every reader
    /// of either family would find nothing in it.
    /// </summary>
    public static bool IsPotTrackingKind(string kind) => kind is PotTrackingKind;

    /// <summary>A DUT's figures logged against time while it warms up or drifts — <see cref="MonitorRunner"/>. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string MonitorKind = "Monitor";

    /// <summary>
    /// Whether a kind's result is a monitor run. Its own predicate for pot tracking's reason: a list
    /// of readings against time, as <c>capture_preview</c> rows, that no other family's reader can use.
    /// </summary>
    public static bool IsMonitorKind(string kind) => kind is MonitorKind;

    /// <summary>A DUT's noise referred to its input through its measured gain — <see cref="InputNoiseRunner"/>. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string InputNoiseKind = "InputNoise";

    /// <summary>
    /// Whether a kind's result is an input-noise run. Its own predicate: curves against frequency, but
    /// densities and a gain on two different grids, stored as <c>capture_preview</c> rows -- no
    /// response reader can draw them.
    /// </summary>
    public static bool IsInputNoiseKind(string kind) => kind is InputNoiseKind;

    /// <summary>A balanced input's common-mode rejection against frequency -- <see cref="CmrrRunner"/>. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string CmrrKind = "Cmrr";

    /// <summary>
    /// Whether a kind's result is a CMRR run. Its own predicate: two gains and a floor mark per point,
    /// stored as <c>capture_preview</c> rows -- no response reader can draw them.
    /// </summary>
    public static bool IsCmrrKind(string kind) => kind is CmrrKind;

    /// <summary>A test tone's speed error, wow and flutter -- <see cref="WowFlutterRunner"/>. Mirrors web/src/measurements/kinds.ts.</summary>
    public const string WowFlutterKind = "WowFlutter";

    /// <summary>
    /// Whether a kind's result is a wow and flutter run. Its own predicate: the deviation signal is in
    /// <c>capture.pcm</c>, like a waveform, but it is a frequency and not volts, and only the wow and
    /// flutter analysis can read it.
    /// </summary>
    public static bool IsWowFlutterKind(string kind) => kind is WowFlutterKind;

    /// <summary>Whether a kind's configuration lives only in its panel, with nothing live to snapshot — see <see cref="ResolveTypeParamsJson"/>.</summary>
    public static bool HasNoLiveConfiguration(string kind) =>
        IsSweepKind(kind) || IsFrequencyResponseKind(kind) || IsImpulseResponseKind(kind) || IsImpedanceKind(kind) || IsCrosstalkKind(kind)
        || IsOutputImpedanceKind(kind) || IsOscilloscopeKind(kind) || IsPotTrackingKind(kind) || IsMonitorKind(kind)
        || IsInputNoiseKind(kind) || IsCmrrKind(kind) || IsWowFlutterKind(kind);

    /// <summary>
    /// Every kind this build has a screen for, i.e. every <c>*Kind</c> constant above -- the same set
    /// as web/src/measurements/kinds.ts, which <c>MeasurementKindTests</c> reads to keep the two
    /// lists one.
    /// </summary>
    public static readonly IReadOnlyList<string> KnownKinds =
    [
        FftSpectrumKind, ThdVsFrequencyKind, ThdVsAmplitudeKind, ImdVsAmplitudeKind, FrequencyResponseKind,
        SteppedResponseKind, CrosstalkKind, OutputImpedanceKind, OscilloscopeKind, ImpulseResponseKind, ImpedanceKind,
        PotTrackingKind, MonitorKind, InputNoiseKind, CmrrKind, WowFlutterKind,
    ];

    /// <summary>
    /// Why a new measurement may not be created with <paramref name="kind"/>, or null when it may.
    ///
    /// <para>The create endpoint stored any string it was given, so <c>FftSpectrum</c> -- one
    /// letter's case away from <c>FFTSpectrum</c> -- became a measurement every screen ignored: its
    /// results saved, listed and drew nothing, with nothing to say why (found 2026-12-05, building
    /// test data through the API). Compared exactly, the kind being a key and not a name. Only
    /// creating is checked: an import copies a project's kinds verbatim, a file written by a newer
    /// build being allowed to hold one this build does not know.</para>
    /// </summary>
    public static string? UnknownKindMessage(string? kind) =>
        kind is not null && KnownKinds.Contains(kind, StringComparer.Ordinal)
            ? null
            : $"'{kind}' is not a measurement kind. The kinds are: {string.Join(", ", KnownKinds)}.";

    /// <summary>
    /// A brand-new sweep type's <c>params_json</c>. Unlike an FFT type there is nothing live to
    /// snapshot — a configured sweep exists only as SweepConfigPanel's form — so a new one starts
    /// from that panel's own defaults, kept in step with it. The fixed analysis settings
    /// (192 kHz / 131072 / Hann) are not offered as choices in either place; see the panel's
    /// remarks on why.
    ///
    /// Serialized through <see cref="SerializerOptions"/> like every other params_json, not with a
    /// bare <c>JsonSerializer.Serialize</c>: the default options write PascalCase keys and a
    /// numeric <c>Window</c>, which the browser reads as an object with none of the fields it wants
    /// and a window it cannot name — a new sweep type silently came up with the panel's hard-coded
    /// defaults instead of its own stored ones.
    /// </summary>
    public string DefaultSweepParametersJson() =>
        AppJson.Serialize(new ThdVsFrequencyParameters(
            StartFreqHz: 20.0,
            EndFreqHz: 20000.0,
            StepsPerOctave: 5,
            LevelMode: nameof(ThdSweepLevelMode.GeneratorVoltage),
            LevelValue: -20.0,
            LevelUnit: nameof(ThdSweepLevelUnit.Dbv),
            LoadOhms: 8.0,
            ProcessLeft: true,
            ProcessRight: false,
            FftSize: 131072,
            Window: WindowType.Hann,
            AverageCount: 4,
            SampleRateHz: 192000.0,
            MeasureNoiseFloor: true,
            AdaptiveResolution: true,
            ThdMethod: nameof(Services.ThdMethod.Conventional),
            // The band a new sweep starts on, matching the panels' own default -- see
            // BandwidthField.vue. Written rather than left null: a *configured* type does have
            // a band, and null is reserved for a row that predates the setting.
            MeasurementLoFreqHz: 20.0,
            MeasurementHiFreqHz: 20000.0,
            // Off, and written rather than left null so the stored type says so: a chart that
            // refits its own axes the moment a run ends moves the window out from under whoever
            // set it, which is Joost's call, 2026-10-17. The checkbox is still there.
            ChartAutofitOnDone: false), SerializerOptions);

    /// <summary>
    /// A brand-new THD-vs-amplitude type's <c>params_json</c>, on the same terms as
    /// <see cref="DefaultSweepParametersJson"/> and kept in step with
    /// <c>AmplitudeSweepConfigPanel.vue</c>'s own defaults.
    /// </summary>
    public string DefaultAmplitudeSweepParametersJson() =>
        AppJson.Serialize(new ThdVsAmplitudeParameters(
            FixedFreqHz: 1000.0,
            StartAmplitudeVolt: 0.001,
            EndAmplitudeVolt: 1.0,
            StepsPerOctave: 5,
            LoadOhms: 8.0,
            ProcessLeft: true,
            ProcessRight: false,
            FftSize: ThdSweepRequest.AmplitudeSweepFftSize,
            Window: WindowType.Hann,
            AverageCount: 4,
            SampleRateHz: ThdSweepRequest.AmplitudeSweepSampleRateHz,
            MeasureNoiseFloor: true,
            // The band a new sweep starts on, matching the panels' own default -- see
            // BandwidthField.vue. Written rather than left null: a *configured* type does have
            // a band, and null is reserved for a row that predates the setting.
            MeasurementLoFreqHz: 20.0,
            MeasurementHiFreqHz: 20000.0,
            LevelMode: nameof(ThdSweepLevelMode.GeneratorVoltage),
            LevelUnit: nameof(ThdSweepLevelUnit.Volt),
            StartLevelValue: 0.01,
            EndLevelValue: 10.0,
            LevelRangeByMode: DefaultLevelRangeByMode,
            ChartAutofitOnDone: false), SerializerOptions);

    /// <summary>
    /// What a new level sweep's two output-referred modes start on -- 10 mV to 10 V, and 10 mW to
    /// 2 W -- kept in step with <c>web/src/sweep/levelRange.ts</c>.
    /// </summary>
    private static readonly PerModeLevelRanges DefaultLevelRangeByMode = new(
        0.01, 10.0, nameof(ThdSweepLevelUnit.Volt), 0.01, 2.0, nameof(ThdSweepLevelUnit.Watt));

    /// <summary>
    /// A brand-new IMD-vs-amplitude type's <c>params_json</c>, on the same terms as
    /// <see cref="DefaultAmplitudeSweepParametersJson"/> and kept in step with
    /// <c>ImdSweepConfigPanel.vue</c>'s own defaults: the SMPTE pair, the QA40x's order default.
    /// </summary>
    public string DefaultImdSweepParametersJson()
    {
        var smpte = IntermodulationPresets.Resolve(IntermodulationPreset.Smpte);
        return AppJson.Serialize(new ImdVsAmplitudeParameters(
            Preset: nameof(IntermodulationPreset.Smpte),
            ToneLowHz: smpte.LowHz,
            ToneHighHz: smpte.HighHz,
            LowToHighRatio: smpte.LowToHighRatio,
            Method: smpte.Method.ToString(),
            MaxOrder: smpte.DefaultMaxOrder,
            StartLevelVolt: 0.001,
            EndLevelVolt: 1.0,
            StepsPerOctave: 5,
            LoadOhms: 8.0,
            ProcessLeft: true,
            ProcessRight: false,
            FftSize: ThdSweepRequest.AmplitudeSweepFftSize,
            Window: ImdSweepRequest.Window,
            AverageCount: 4,
            SampleRateHz: ThdSweepRequest.AmplitudeSweepSampleRateHz,
            MeasureNoiseFloor: true,
            // The band a new sweep starts on, matching the panels' own default -- see
            // BandwidthField.vue. Written rather than left null: a *configured* type does have
            // a band, and null is reserved for a row that predates the setting.
            MeasurementLoFreqHz: 20.0,
            MeasurementHiFreqHz: 20000.0,
            LevelMode: nameof(ThdSweepLevelMode.GeneratorVoltage),
            LevelUnit: nameof(ThdSweepLevelUnit.Volt),
            StartLevelValue: 0.01,
            EndLevelValue: 10.0,
            LevelRangeByMode: DefaultLevelRangeByMode,
            ChartAutofitOnDone: false), SerializerOptions);
    }

    /// <summary>
    /// A brand-new frequency-response type's <c>params_json</c>, on the same terms as
    /// <see cref="DefaultSweepParametersJson"/> and kept in step with
    /// <c>FrequencyResponseConfigPanel.vue</c>'s own defaults. Those defaults are the previous
    /// app's: 96 kHz span, 1.46 Hz bins, 0 dBV of DUT output, 1/24 octave, one average, and the
    /// right input as the reference.
    /// </summary>
    public string DefaultFrequencyResponseParametersJson() =>
        AppJson.Serialize(new FrequencyResponseParameters(
            FrequencySpanHz: 96000.0,
            ResolutionMultiplier: 1,
            LevelMode: nameof(ThdSweepLevelMode.OutputVoltage),
            LevelValue: 0.0,
            LevelUnit: nameof(ThdSweepLevelUnit.Dbv),
            RightChannelIsReference: true,
            SmoothingDenominator: 24,
            AverageCount: 1,
            LoadOhms: 8.0,
            BandwidthReference: nameof(BandwidthReferenceMode.BandMedian),
            BandwidthReferenceLowHz: BandwidthReferenceSpec.DefaultLowHz,
            BandwidthReferenceHighHz: BandwidthReferenceSpec.DefaultHighHz,
            Stimulus: nameof(ResponseStimulus.Chirp),
            NoiseCutoffHz: PeriodicNoise.DefaultCutoffHz,
            // Stated rather than left null, on the "a configured type should say what it does"
            // reading the sweeps' ChartAutofitOnDone already follows -- the client reads an absent
            // field the same way, so this is belt and braces, and it is also what a reader of the
            // stored JSON sees.
            CorrectClockDrift: true), SerializerOptions);

    /// <summary>
    /// A brand-new impulse-response type's <c>params_json</c>, on the same terms as
    /// <see cref="DefaultFrequencyResponseParametersJson"/> and kept in step with
    /// <c>ImpulseResponseConfigPanel.vue</c>'s own defaults.
    ///
    /// <para>No reference by default: a stored loopback has to be captured before it can be picked,
    /// and defaulting to the right channel would silently require the user to have wired it.</para>
    /// </summary>
    public string DefaultImpulseResponseParametersJson() =>
        AppJson.Serialize(new ImpulseResponseParameters(
            // Pink noise, the widest span, 0.73 Hz bins and four averages. Kept in step with
            // ImpulseResponseConfigPanel.vue, which carries the note about what the span means for
            // the decay charts' own defaults.
            FrequencySpanHz: 96000.0,
            ResolutionMultiplier: 2,
            LevelMode: nameof(ThdSweepLevelMode.OutputVoltage),
            LevelValue: 0.0,
            LevelUnit: nameof(ThdSweepLevelUnit.Dbv),
            SmoothingDenominator: 24,
            AverageCount: 4,
            ReferenceMode: nameof(ImpulseReferenceMode.None),
            ReferenceCalibrationId: null,
            GatePreMs: ImpulseResponseRequest.DefaultGatePreMs,
            GatePostMs: ImpulseResponseRequest.DefaultGatePostMs,
            GateWindow: nameof(WindowType.Hann),
            ExtractHarmonics: true,
            MaxHarmonicOrder: ImpulseResponseRequest.DefaultMaxHarmonicOrder,
            ChirpStartHz: FrequencyResponseRequest.DefaultChirpStartHz,
            LoadOhms: 8.0,
            Stimulus: nameof(ResponseStimulus.PinkNoise),
            NoiseCutoffHz: PeriodicNoise.DefaultCutoffHz,
            // Stated rather than left null, on the "a configured type should say what it does"
            // reading the sweeps' ChartAutofitOnDone already follows -- the client reads an absent
            // field the same way, so this is belt and braces, and it is also what a reader of the
            // stored JSON sees.
            CorrectClockDrift: true), SerializerOptions);

    /// <summary>
    /// A brand-new stepped-sine response type's <c>params_json</c>, on the same terms as
    /// <see cref="DefaultSweepParametersJson"/> and kept in step with
    /// <c>SteppedResponseConfigPanel.vue</c>'s own defaults.
    ///
    /// <para>The grid defaults match the THD sweep's (20 Hz–20 kHz, 5 per octave), since that is the
    /// stimulus this measurement borrows. <c>AdaptiveResolution</c> defaults <b>on</b>, unlike the
    /// THD sweep's — see <see cref="SteppedResponseRequest.EffectiveSampleRateHz"/>: with no
    /// harmonics to keep in band it costs nothing and saves three quarters of the run's USB and FFT
    /// load.</para>
    /// </summary>
    public string DefaultSteppedResponseParametersJson() =>
        AppJson.Serialize(new SteppedResponseParameters(
            StartFreqHz: 20.0,
            EndFreqHz: 20000.0,
            StepsPerOctave: 5,
            LevelMode: nameof(ThdSweepLevelMode.GeneratorVoltage),
            LevelValue: -20.0,
            LevelUnit: nameof(ThdSweepLevelUnit.Dbv),
            LoadOhms: 8.0,
            GenerateLeft: true,
            GenerateRight: true,
            FftSize: SteppedResponseRequest.DefaultFftSize,
            Window: WindowType.Hann,
            AverageCount: 1,
            SampleRateHz: SteppedResponseRequest.DefaultSampleRateHz,
            AdaptiveResolution: true,
            RightChannelIsReference: true,
            BandwidthReference: nameof(BandwidthReferenceMode.BandMedian),
            BandwidthReferenceLowHz: BandwidthReferenceSpec.DefaultLowHz,
            BandwidthReferenceHighHz: BandwidthReferenceSpec.DefaultHighHz), SerializerOptions);

    /// <summary>
    /// A brand-new output-impedance type's <c>params_json</c>, kept in step with
    /// <c>OutputImpedanceConfigPanel.vue</c>'s own defaults: the tutorial's run — 20 Hz–20 kHz at 3
    /// points per octave, 1 W into 8 Ω, the damping factor against 8 Ω — with 4 Ω as the second load
    /// rather than the tutorial's open circuit (safe for a tube amplifier), and magnitude only, since
    /// the referenced method needs a second cable the bench may not have.
    /// </summary>
    public string DefaultOutputImpedanceParametersJson() =>
        AppJson.Serialize(new OutputImpedanceParameters(
            StartFreqHz: 20.0,
            EndFreqHz: 20000.0,
            StepsPerOctave: 3,
            LevelMode: nameof(ThdSweepLevelMode.OutputPower),
            LevelValue: 1.0,
            LevelUnit: nameof(ThdSweepLevelUnit.Watt),
            LoadOhms: 8.0,
            SecondLoadOhms: 4.0,
            NominalOhms: 8.0,
            RightChannelIsReference: false,
            FftSize: OutputImpedanceRequest.DefaultFftSize,
            Window: WindowType.Hann,
            AverageCount: 1,
            SampleRateHz: OutputImpedanceRequest.DefaultSampleRateHz,
            AdaptiveResolution: true), SerializerOptions);

    /// <summary>
    /// A brand-new potentiometer-tracking type's <c>params_json</c>: 1 kHz at −20 dBV on both
    /// outputs, 8192 points at 48 kHz (about five points a second), referenced to the levels at
    /// Run, and judged ±1 dB down to −60 dB — the example the forum reply gave, until the user who
    /// asked for the measurement says what a pot is usually held to.
    /// </summary>
    public string DefaultMonitorParametersJson() =>
        AppJson.Serialize(new MonitorParameters(
            Stimulus: nameof(MonitorStimulus.Tone),
            FrequencyHz: MonitorRequest.DefaultFrequencyHz,
            LevelValue: MonitorRequest.DefaultLevelDbv,
            LevelUnit: nameof(ThdSweepLevelUnit.Dbv),
            GenerateLeft: true,
            GenerateRight: true,
            IntervalS: MonitorRequest.DefaultIntervalS,
            DurationS: MonitorRequest.DefaultDurationS,
            FftSize: MonitorRequest.DefaultFftSize,
            SampleRateHz: MonitorRequest.DefaultSampleRateHz,
            AverageCount: MonitorRequest.DefaultAverageCount), SerializerOptions);

    /// <summary>
    /// A brand-new input-noise type's <c>params_json</c>: a moving-magnet phono stage's bench --
    /// 20 Hz–20 kHz at three points an octave, driven at 5 mV, both inputs; 65536 points × 32
    /// averages of noise over 20 Hz–20 kHz, mains lines kept, S/N quoted against 5 mV, no floor pass.
    /// </summary>
    public string DefaultInputNoiseParametersJson() =>
        AppJson.Serialize(new InputNoiseParameters(
            StartFreqHz: InputNoiseRequest.DefaultStartFreqHz,
            EndFreqHz: InputNoiseRequest.DefaultEndFreqHz,
            StepsPerOctave: InputNoiseRequest.DefaultStepsPerOctave,
            LevelValue: InputNoiseRequest.DefaultLevelDbv,
            LevelUnit: nameof(ThdSweepLevelUnit.Dbv),
            MeasureLeft: true,
            MeasureRight: true,
            FftSize: InputNoiseRequest.DefaultFftSize,
            AverageCount: InputNoiseRequest.DefaultAverageCount,
            SampleRateHz: InputNoiseRequest.DefaultSampleRateHz,
            AdaptiveResolution: true,
            NoiseFftSize: InputNoiseRequest.DefaultNoiseFftSize,
            NoiseAverageCount: InputNoiseRequest.DefaultNoiseAverageCount,
            BandLowHz: InputNoiseRequest.DefaultStartFreqHz,
            BandHighHz: InputNoiseRequest.DefaultEndFreqHz,
            ExcludeMains: false,
            NominalInputMv: InputNoiseRequest.DefaultNominalInputMv,
            MeasureAnalyzerFloor: false), SerializerOptions);

    /// <summary>
    /// A brand-new wow and flutter type's <c>params_json</c>: a 3150 Hz test record on the left
    /// input, thirty seconds at 48 kHz.
    /// </summary>
    public string DefaultWowFlutterParametersJson() =>
        AppJson.Serialize(new WowFlutterParameters(
            CarrierHz: WowFlutterRequest.DefaultCarrierHz,
            Source: nameof(WowFlutterSource.Record),
            LevelValue: WowFlutterRequest.DefaultLevelDbv,
            LevelUnit: nameof(ThdSweepLevelUnit.Dbv),
            ReadLeft: true,
            ReadRight: false,
            DurationS: WowFlutterRequest.DefaultDurationS,
            SampleRateHz: WowFlutterRequest.DefaultSampleRateHz), SerializerOptions);

    /// <summary>
    /// A brand-new CMRR type's <c>params_json</c>: 20 Hz–20 kHz at three points an octave, the
    /// differential pass at -20 dBV and the common-mode pass 20 dB louder, the left input.
    /// </summary>
    public string DefaultCmrrParametersJson() =>
        AppJson.Serialize(new CmrrParameters(
            StartFreqHz: CmrrRequest.DefaultStartFreqHz,
            EndFreqHz: CmrrRequest.DefaultEndFreqHz,
            StepsPerOctave: CmrrRequest.DefaultStepsPerOctave,
            DifferentialLevelValue: CmrrRequest.DefaultDifferentialLevelDbv,
            DifferentialLevelUnit: nameof(ThdSweepLevelUnit.Dbv),
            CommonModeLevelValue: CmrrRequest.DefaultCommonModeLevelDbv,
            CommonModeLevelUnit: nameof(ThdSweepLevelUnit.Dbv),
            MeasureLeft: true,
            MeasureRight: false,
            FftSize: CmrrRequest.DefaultFftSize,
            AverageCount: CmrrRequest.DefaultAverageCount,
            SampleRateHz: CmrrRequest.DefaultSampleRateHz,
            AdaptiveResolution: true), SerializerOptions);
    public string DefaultPotTrackingParametersJson() =>
        AppJson.Serialize(new PotTrackingParameters(
            FrequencyHz: PotTrackingRequest.DefaultFrequencyHz,
            LevelValue: PotTrackingRequest.DefaultLevelDbv,
            LevelUnit: nameof(ThdSweepLevelUnit.Dbv),
            FftSize: PotTrackingRequest.DefaultFftSize,
            SampleRateHz: PotTrackingRequest.DefaultSampleRateHz,
            ReferenceMode: nameof(PotTrackingReferenceMode.AtStart),
            StoredReferenceLeftGainDb: null,
            StoredReferenceRightGainDb: null,
            FloorMarginDb: PotTracking.DefaultFloorMarginDb,
            BinWidthDb: PotTracking.DefaultBinWidthDb,
            ToleranceDb: PotTrackingRequest.DefaultToleranceDb,
            ToleranceDownToDb: PotTrackingRequest.DefaultToleranceDownToDb), SerializerOptions);

    /// <summary>
    /// A brand-new crosstalk type's <c>params_json</c>, kept in step with
    /// <c>CrosstalkConfigPanel.vue</c>'s own defaults: the tutorial's grid (log steps, 20 Hz–20 kHz),
    /// both directions, and a generator level rather than an output-referred one — the safe
    /// default against an amplifier whose gain is not yet known.
    /// </summary>
    public string DefaultCrosstalkParametersJson() =>
        AppJson.Serialize(new CrosstalkParameters(
            StartFreqHz: 20.0,
            EndFreqHz: 20000.0,
            StepsPerOctave: 5,
            Direction: nameof(CrosstalkDirection.Both),
            LevelMode: nameof(ThdSweepLevelMode.GeneratorVoltage),
            LevelValue: -20.0,
            LevelUnit: nameof(ThdSweepLevelUnit.Dbv),
            LoadOhms: 8.0,
            FftSize: CrosstalkRequest.DefaultFftSize,
            Window: WindowType.Hann,
            AverageCount: 1,
            SampleRateHz: CrosstalkRequest.DefaultSampleRateHz,
            AdaptiveResolution: true), SerializerOptions);

    /// <summary>
    /// A brand-new oscilloscope type's <c>params_json</c>, kept in step with
    /// <c>ScopeConfigPanel.vue</c>'s own defaults.
    ///
    /// <para>A 20 ms record with a quarter of it before the trigger: twenty cycles of a 1 kHz tone
    /// at a timebase that shows mains hum whole, which is what a scope is pointed at first. Auto
    /// rather than Normal, so a level nobody has set yet still draws something — a blank screen and
    /// a mis-set trigger are indistinguishable, and Auto is the mode that tells them apart.
    /// Rising through zero, which is where a symmetric waveform crosses.</para>
    /// </summary>
    public string DefaultOscilloscopeParametersJson() =>
        AppJson.Serialize(new OscilloscopeParameters(
            SampleRateHz: 192_000.0,
            RecordSeconds: 0.02,
            PreTriggerFraction: 0.25,
            Mode: nameof(ScopeRunMode.Auto),
            TriggerKind: nameof(Dsp.TriggerKind.Edge),
            TriggerSource: nameof(Dsp.TriggerSource.ChannelA),
            TriggerSlope: nameof(Dsp.TriggerSlope.Rising),
            TriggerLevelV: 0.0,
            TriggerHysteresisV: 0.0,
            HoldoffSeconds: 0.0,
            ProcessLeft: true,
            ProcessRight: false), SerializerOptions);

    /// <summary>
    /// A brand-new impedance type's <c>params_json</c>, kept in step with
    /// <c>ImpedanceConfigPanel.vue</c>'s own defaults.
    ///
    /// <para>100 ohms is what a typical bench fixture is built with, and the left channel as
    /// reference is how one is normally wired — note that <c>--simulate</c> needs the opposite, since
    /// its fixture models sit on the left channel. The sweep starts at 10 Hz rather than the
    /// frequency response's 2 Hz: a driver's resonance is the point of this measurement and 10 Hz is
    /// below any of them, while a decade lower costs signal-to-noise for nothing. No calibration is
    /// stored until the user captures one.</para>
    ///
    /// <para><b>Pink noise, ten records, 1/12 octave</b> (Joost, 2026-10-20). Noise is the default
    /// stimulus because it is the one whose averaging keeps paying: its records are independent
    /// draws, so the noise in H falls with the count, where a chirp's are repeats of one
    /// deterministic sweep — and a divider measurement is noise-limited by construction, with the
    /// DUT channel tens of dB below the reference. The old 2 records at 1/48 octave were chosen so a
    /// high-Q resonance peak would not be blunted, and they are kept for the <i>stepped</i> stimulus,
    /// which measures one tone at a time and pays its averages at every point of its grid. The
    /// per-stimulus map below is what lets the three differ; see
    /// <c>web/src/impedance/stimulusSettings.ts</c>, which holds the same table.</para>
    ///
    /// <para>The calibration stays a <b>chirp</b> whatever the measurement plays: a standard is a
    /// curve in frequency, so the fast stimulus captures it and the slow one need never be used for
    /// it. The stepped grid's defaults are there so switching the dropdown lands on something
    /// sensible rather than on zeros — 20 Hz to 20 kHz at 5 points per octave, the same shape the
    /// stepped-sine response starts from.</para>
    /// </summary>
    /// <param name="useGlobalFixture">
    /// Whether to start the new measurement on the globally stored fixture calibration. True
    /// whenever one exists, because that is nearly always what is wanted: the alternative is a
    /// measurement with no calibration at all, which reads a plausible impedance that is wrong by
    /// the two ADC channels' mismatch and by the test leads. A user who wants this measurement's own
    /// standards unticks it and captures them, and that choice is then stored on the type.
    /// </param>
    public string DefaultImpedanceParametersJson(bool useGlobalFixture = false, bool globalShortAvailable = false) =>
        AppJson.Serialize(new ImpedanceParameters(
            Method: nameof(ImpedanceMethod.ReferenceResistor),
            Stimulus: nameof(ImpedanceStimulus.PinkNoise),
            ReferenceOhms: 100.0,
            RightChannelIsReference: false,
            FrequencySpanHz: 24000.0,
            ResolutionMultiplier: 1,
            ChirpStartHz: 10.0,
            // All four from the one slot, never typed here beside it: the authoritative fields and
            // the map have to agree about the stimulus that is selected, and the way they come to
            // disagree is a default written in two places. Pinned by
            // ANewImpedanceType_SeedsItsLevelAndAveragingFromTheSelectedStimulusSlot.
            LevelValue: ImpedanceStimulusDefaults.ForNewMeasurement.LevelValue ?? -20.0,
            LevelUnit: ImpedanceStimulusDefaults.ForNewMeasurement.LevelUnit ?? nameof(ThdSweepLevelUnit.Dbv),
            SmoothingDenominator: ImpedanceStimulusDefaults.ForNewMeasurement.SmoothingDenominator ?? 12,
            AverageCount: ImpedanceStimulusDefaults.ForNewMeasurement.AverageCount ?? 10,
            CalibrationLevelValue: ImpedanceRequest.DefaultCalibrationLevelDbv,
            // **Measured short wherever one is stored** (asked 2026-10-21): the leads between the
            // fixture and the DUT are in series with everything measured, and on a sub-ohm DUT they
            // are most of the reading — so a bench that has captured a short wants it subtracted,
            // and the default that leaves it out is the one that silently reads high.
            //
            // Gated on the **short** rather than on `useGlobalFixture`, which is the trap here:
            // `ImpedanceFixtureConfig.HasCalibration` is true for an open alone ("an open alone is
            // useful; a short alone is not"), and this panel refuses to run with Measured selected
            // and no short to subtract. Keyed on the calibration instead, a bench with an open and
            // no short would get new measurements that cannot be started until the dropdown is put
            // back — a default that is an error.
            CableMode: useGlobalFixture && globalShortAvailable
                ? nameof(ImpedanceCableMode.Measured)
                : nameof(ImpedanceCableMode.None),
            FixedCableOhms: 0.0,
            FixedCableMillihenry: 0.0,
            CalibrationStimulus: nameof(ImpedanceStimulus.Chirp),
            StartFreqHz: 20.0,
            EndFreqHz: 20000.0,
            StepsPerOctave: 5,
            AdaptiveResolution: true,
            UseGlobalFixture: useGlobalFixture)
        {
            ByStimulus = ImpedanceStimulusDefaults.All,
            NoiseCutoffHz = PeriodicNoise.DefaultCutoffHz,

            // **Stated rather than left null**, which is the only way a new measurement reliably
            // opens on +/-90. An absent display field keeps whatever is on screen -- App.vue
            // restores over `currentImpedanceDisplay()` on purpose -- so a type that said nothing
            // inherited the *previous* measurement's phase window, and after an Autofit that is
            // whatever the last DUT happened to need. Same reasoning as the sweep kinds writing
            // `ChartAutofitOnDone` outright: a configured type should state what it does.
            //
            // +/-90 because a passive one-port cannot leave it: a reading outside that range is a
            // fixture or a calibration that is wrong, and the axis showing it is how that is seen.
            ChartPhaseTopDeg = 90.0,
            ChartPhaseBottomDeg = -90.0,
        }, SerializerOptions);

    /// <summary>
    /// What a create-or-update of a measurement type should write to <c>params_json</c>.
    ///
    /// The interesting case is an omitted <paramref name="requestedJson"/>, which means "snapshot
    /// whatever is configured right now". For an FFT type that is the live pipeline/device state,
    /// which the host can build on its own. For a sweep it is not: a configured sweep exists only
    /// as SweepConfigPanel's form, and <see cref="BuildCurrentParametersJson"/> would hand back an
    /// <see cref="FftSpectrumParameters"/> — replacing the type's sweep settings with something
    /// <see cref="ApplyAsync"/> cannot read back. So a sweep keeps <paramref name="existingParamsJson"/>
    /// instead, or starts from the panel's defaults when there is none.
    /// </summary>
    /// <param name="existingParamsJson">The type's current stored params, or null when creating one.</param>
    /// <param name="globalCalibrationAvailable">
    /// Whether a global impedance fixture calibration is stored, which is what a brand-new impedance
    /// type starts on. Passed in rather than read here because this method is synchronous and the
    /// configuration database is not; both callers are already in async handlers. Defaults to false,
    /// so every other kind and every existing test call site is unaffected.
    /// </param>
    /// <param name="globalShortAvailable">
    /// Whether that calibration also holds a usable <b>short</b>, which is what decides whether a
    /// new measurement starts with the leads subtracted. Separate from the flag above because
    /// <c>HasCalibration</c> is satisfied by the open alone — see <c>CableMode</c> in
    /// <see cref="DefaultImpedanceParametersJson"/>.
    /// </param>
    public string ResolveTypeParamsJson(
        string? requestedJson,
        string kind,
        string? existingParamsJson,
        StagedMeasurementConfig? staged,
        bool globalCalibrationAvailable = false,
        bool globalShortAvailable = false)
    {
        if (!string.IsNullOrWhiteSpace(requestedJson))
            return requestedJson;

        // Before the broad predicate below, which both response kinds answer true to: a new stepped
        // type seeded from the chirp panel's defaults would come up configured for a measurement it
        // cannot run.
        if (kind == SteppedResponseKind)
            return existingParamsJson ?? DefaultSteppedResponseParametersJson();

        if (IsCrosstalkKind(kind))
            return existingParamsJson ?? DefaultCrosstalkParametersJson();

        if (IsOutputImpedanceKind(kind))
            return existingParamsJson ?? DefaultOutputImpedanceParametersJson();

        if (IsOscilloscopeKind(kind))
            return existingParamsJson ?? DefaultOscilloscopeParametersJson();

        if (IsPotTrackingKind(kind))
            return existingParamsJson ?? DefaultPotTrackingParametersJson();

        if (IsMonitorKind(kind))
            return existingParamsJson ?? DefaultMonitorParametersJson();

        if (IsInputNoiseKind(kind))
            return existingParamsJson ?? DefaultInputNoiseParametersJson();

        if (IsCmrrKind(kind))
            return existingParamsJson ?? DefaultCmrrParametersJson();

        if (IsWowFlutterKind(kind))
            return existingParamsJson ?? DefaultWowFlutterParametersJson();

        if (IsImpedanceKind(kind))
            return existingParamsJson ?? DefaultImpedanceParametersJson(globalCalibrationAvailable, globalShortAvailable);

        if (IsImpulseResponseKind(kind))
            return existingParamsJson ?? DefaultImpulseResponseParametersJson();

        if (IsFrequencyResponseKind(kind))
            return existingParamsJson ?? DefaultFrequencyResponseParametersJson();

        // Before the generic sweep arm: it is a sweep kind (same result shape), but its defaults are
        // its own, and the THD amplitude sweep's JSON would deserialize into a request with no tones.
        if (kind == ImdVsAmplitudeKind)
            return existingParamsJson ?? DefaultImdSweepParametersJson();

        if (IsSweepKind(kind))
        {
            return existingParamsJson
                ?? (kind == ThdVsAmplitudeKind ? DefaultAmplitudeSweepParametersJson() : DefaultSweepParametersJson());
        }

        // Creating (no stored params yet) with nothing staged: seed from the live state, but with a
        // generator channel switched on so the new type has something to Run.
        if (existingParamsJson is null && staged is null)
            return BuildDefaultParametersJsonForNewType();

        return BuildCurrentParametersJson(staged);
    }

    /// <summary>
    /// Saves the pipeline's currently retained snapshot(s) as one measurement result. Throws
    /// <see cref="InvalidOperationException"/> while acquiring (the snapshot is meant to be a
    /// stable, stopped trace — see docs on why streaming data itself is never persisted) or when
    /// nothing has been captured yet; the endpoint layer turns both into a 409.
    /// </summary>
    public async Task<long> SaveAsync(
        long measurementTypeId,
        string name,
        string? notes,
        IReadOnlyList<JsonElement>? annotations,
        CancellationToken ct)
    {
        if (session.Acquiring)
            throw new InvalidOperationException("Stop acquisition before saving a measurement — only a stopped, stable trace is saved.");

        var snapshots = spectrumPipeline.LatestSnapshots();
        if (snapshots.Length == 0)
            throw new InvalidOperationException("No spectrum has been captured yet.");

        // The settle time is a run record, set here and not in BuildParameters: that method also
        // writes a type's own params_json, where the field has to stay null.
        var parameters = BuildParameters() with
        {
            CaptureDelayMs = session.LastAppliedCaptureDelayMs,
            ExternalGainLeftDb = session.ExternalGainLeftDb,
            ExternalGainRightDb = session.ExternalGainRightDb,
            ProgrammableLoadKind = LoadKindStamp,
            ProgrammableLoadOhms = LoadOhmsStamp,
            OutputBalanced = session.OutputBalancedStamp,
        };

        // What the capture was taken under, from the capture rather than from the session: by the
        // time anything can be saved the app's Stop has closed the stream and silenced the
        // generator, so the live state is the aftermath -- see CaptureContext. The analysis half is
        // the snapshot's own for the same reason: an FFT size, window or averaging changed while
        // stopped has re-analysed nothing. (The band, the harmonics, the weighting and the notch
        // *are* re-analysed on change -- ReanalyseRetained -- so the live options describe them.)
        var captured = snapshots[0];
        parameters = parameters with
        {
            SampleRateHz = captured.SampleRateHz,
            FftSize = captured.FftSize,
            Window = captured.Window,
            Averaging = captured.Averaging,
            AverageCount = captured.AverageCount,
        };
        if (captured.Capture is { } capture)
        {
            parameters = parameters with
            {
                ChannelCount = capture.ChannelCount,
                BlockFrameCount = capture.BlockFrameCount,
                InputRangeDbv = capture.InputRangeDbv,
                OutputRangeDbv = capture.OutputRangeDbv,
                AutoRangeEnabled = capture.AutoRangeEnabled,
                Generator = capture.Generator,
                // The connection the capture was played through, not whatever it is by Save.
                OutputBalanced = capture.OutputBalanced,
            };
        }
        // The pipeline knows the tones it measured with but not which template put them there;
        // the type does. Carried over only when the type's stored pair is the one that ran.
        parameters = parameters with { ImdPreset = await ResolveImdPresetNameAsync(measurementTypeId, parameters, ct) };
        // The DUT gain, the chart unit and the generator panel's level unit are client-staged and
        // reach the server only when the type is saved, so a result takes them from its type: the
        // "Noise in nV/sqrt(Hz)" row a report recomputes needs the gain that was on screen, and the
        // type's is the best record of it.
        //
        // The chart's annotations are client-staged in exactly the same way, but they are *sent with
        // the save* rather than only read back from the type, and the difference matters: nobody
        // edits the DUT gain in the minute before pressing Save, whereas a user annotates a trace in
        // order to save it, so the type's stored copy would routinely be one edit stale and the
        // result would print yesterday's notes. The type's copy is the fallback for a save path that
        // sends none (an older client, or a call from a test) -- so null means "not sent" and an
        // empty list means "none", which is the same distinction PUT /api/measurements/{id} makes.
        parameters = parameters with { DutGainDb = null, ChartUnit = null, GeneratorLevelUnit = null, ChartAnnotations = annotations };
        if (await ReadStoredTypeParametersAsync(measurementTypeId, ct) is { } typeParameters)
            parameters = parameters with
            {
                DutGainDb = typeParameters.DutGainDb,
                ChartUnit = typeParameters.ChartUnit,
                GeneratorLevelUnit = typeParameters.GeneratorLevelUnit,
                ChartAnnotations = annotations ?? typeParameters.ChartAnnotations,
                // The load the Pk/RMS Pwr figures were divided by. Without it a report of this
                // result recomputed them against whatever load was set the day it was printed.
                LoadOhms = typeParameters.LoadOhms,
            };

        // The weighting a result records is the one the saved trace was produced under -- the
        // snapshot's, not the live options', which may have changed since the capture. One
        // weighting for both channels: the pipeline applies one spec to every channel of a tick.
        if (snapshots[0].Weighting is { } snapshotWeighting)
            parameters = parameters with
            {
                Weighting = snapshotWeighting.Standard.ToString(),
                WeightingUser1 = snapshotWeighting.User1,
                WeightingUser2 = snapshotWeighting.User2,
            };

        // And the mains exclusion, for the same reason and from the same place: the figures stored
        // beside this trace were integrated with the hum either in or out, and a switch flicked
        // while acquisition was stopped must not relabel them. The snapshot's flag is what was
        // *done*, so a measurement that asked for a notch this record was too short to resolve
        // records false here rather than claiming one.
        // And the microphones, from the same place for the same reason: the trace was corrected
        // through the ones stamped on it, and an assignment changed while stopped re-analyses the
        // trace and re-stamps it with the new one, so the two cannot disagree.
        parameters = parameters with
        {
            Microphones = MicrophoneProvenance.Of(
                CapturedMicrophone(snapshots.FirstOrDefault(s => ChannelIndex(s.Channel) == 0)?.Microphone, 0),
                CapturedMicrophone(snapshots.FirstOrDefault(s => ChannelIndex(s.Channel) == 1)?.Microphone, 1)),
        };

        if (snapshots[0].Noise is { } snapshotNoise)
            parameters = parameters with
            {
                MainsExcluded = snapshotNoise.MainsExcluded,
                MainsFrequencyHz = snapshotNoise.MainsExcluded
                    ? snapshotNoise.MainsFrequencyHz
                    : parameters.MainsFrequencyHz,
            };
        string paramsJson = AppJson.Serialize(parameters, SerializerOptions);
        string? genJson = AppJson.Serialize(parameters.Generator, SerializerOptions);

        var spectra = snapshots
            .Select(s => new StoredSpectrumInput(
                ChannelIndex(s.Channel), s.Window, s.Sums, s.SampleRateHz, s.BinSizeHz, SpectrumNorm.Amplitude, s.Dbv))
            .ToList();

        int suspect = CaptureSuspect(captured);
        var metrics = new List<MeasurementMetric>();
        foreach (var snapshot in snapshots)
        {
            int channel = ChannelIndex(snapshot.Channel);
            AppendChannelMetrics(metrics, channel, snapshot.Meters, snapshot.Noise, snapshot.BinSizeHz);
            metrics.Add(new MeasurementMetric(channel, "averages_taken", snapshot.AveragesTaken, "count"));
            if (suspect != SweepSuspect.None)
                metrics.Add(new MeasurementMetric(channel, SuspectMetric, suspect, "flags"));
        }

        var info = session.Info;
        var request = new MeasurementSaveRequest(
            measurementTypeId, name, notes, paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            parameters.SampleRateHz, parameters.FftSize, snapshots.Length,
            parameters.InputRangeDbv, parameters.OutputRangeDbv, genJson,
            spectra, metrics);

        return await measurementRepository.SaveResultAsync(request, ct);
    }

    /// <summary>
    /// Why an FFT capture cannot be fully trusted, as <see cref="SweepSuspect"/> bits: audio lost
    /// during the acquisition, a clipped generator, fewer averages than were asked for, or a tone
    /// that dropped out part-way through the record. Zero for a
    /// clean capture, and for one retained with no session behind it.
    ///
    /// <para>The drop counters are the acquisition's, read when the trace was retained, so a drop
    /// anywhere in a long RUN marks the result even where the final record came after it -- a
    /// conservative reading, and the one the counters can support: nothing records which record a
    /// dropped chunk landed in.</para>
    /// </summary>
    internal static int CaptureSuspect(SpectrumSnapshot snapshot)
    {
        int bits = SweepSuspect.None;
        if (snapshot.Capture is { } capture)
        {
            if (capture.DroppedRxChunks + capture.DroppedBlocks > 0)
                bits |= SweepSuspect.StreamBreak;
            if (capture.OutputClipped)
                bits |= SweepSuspect.Clipped;
        }
        if (snapshot.Averaging != AveragingMode.Off && snapshot.AverageCount > 1 && snapshot.AveragesTaken < snapshot.AverageCount)
            bits |= SweepSuspect.ShortAverage;
        if (snapshot.InputOverRange)
            bits |= SweepSuspect.InputOverRange;
        // Judged only on a single-shot capture of one steady tone -- the FFT screen's SINGLE -- so a
        // RUN or any other stimulus leaves it unset rather than claiming the record was clean.
        if (snapshot.ToneBreak is { IsBreak: true })
            bits |= SweepSuspect.ToneBreak;
        return bits;
    }

    /// <summary>
    /// The metric rows one analysed channel contributes. Shared with the simulation import
    /// (<see cref="SimulationImportService"/>) rather than reimplemented there, and that is
    /// load-bearing rather than tidy: the names are a contract several readers depend on, and
    /// <c>thd_percent</c>, <c>thd_n_percent</c> and <c>snr_db</c> in particular are what the
    /// history list quotes as a result's headline while <c>fundamental_hz</c> is what
    /// <c>SelectHeadlineCapture</c> picks a capture by. A second copy that drifted would leave an
    /// imported result looking blank in the list for no visible reason.
    /// </summary>
    internal static void AppendChannelMetrics(
        List<MeasurementMetric> metrics, int channel, SpectrumMeters? meters, NoiseFigures? noise, double binSizeHz)
    {
        int first = metrics.Count;
        AppendChannelMetricsCore(metrics, channel, meters, noise, binSizeHz);
        // A figure the analysis could not give is left out rather than stored as an infinity or a
        // NaN: System.Text.Json refuses both part way through writing the result's detail, after the
        // 200 has gone out. A measurement band with no noise bins in it (inside the tone's notch, or
        // above Nyquist) is the case that reaches here: SNR is signal over nothing. An absent row is
        // what a reader already shows as "no reading".
        for (int i = metrics.Count - 1; i >= first; i--)
        {
            if (!double.IsFinite(metrics[i].Value))
                metrics.RemoveAt(i);
        }
    }

    private static void AppendChannelMetricsCore(
        List<MeasurementMetric> metrics, int channel, SpectrumMeters? meters, NoiseFigures? noise, double binSizeHz)
    {
        // Ahead of the fundamental check: these two need none, and a noise measurement with
        // the generator off is exactly the case where there is none.
        if (noise is { } n)
        {
            metrics.Add(new MeasurementMetric(channel, "band_rms_dbv", n.BandRmsDbv, "dBV"));
            metrics.Add(new MeasurementMetric(channel, "noise_density_dbv_per_root_hz", n.NoiseDensityDbvPerRootHz, "dBV/√Hz"));
            if (n.MainsLines is { } lines)
                metrics.AddRange(MainsLineMetrics(channel, lines));
        }

        // No fundamental found in band for this channel this tick -- its spectrum is still
        // saved, just with no derived metric rows to go with it. See SpectrumSnapshot.Meters.
        if (meters is not { } m)
            return;

        metrics.Add(new MeasurementMetric(channel, "thd_percent", m.ThdPercent, "%"));
        metrics.Add(new MeasurementMetric(channel, "thd_n_percent", m.ThdNPercent, "%"));
        metrics.Add(new MeasurementMetric(channel, "snr_db", m.SnrDb, "dB"));
        metrics.Add(new MeasurementMetric(channel, "fundamental_hz", m.FundamentalFreqHz, "Hz"));
        metrics.Add(new MeasurementMetric(channel, "fundamental_dbv", m.FundamentalDbv, "dBV"));
        metrics.Add(new MeasurementMetric(channel, "noise_floor_dbv", m.NoiseFloorDbv, "dBV"));
        metrics.Add(new MeasurementMetric(channel, "peak_dbv", m.PeakDbv, "dBV"));
        metrics.Add(new MeasurementMetric(channel, "total_rms_dbv", m.TotalRmsDbv, "dBV"));

        foreach (var harmonic in m.Harmonics)
        {
            metrics.Add(new MeasurementMetric(channel, $"h{harmonic.Order}_hz", harmonic.Bin * binSizeHz, "Hz"));
            metrics.Add(new MeasurementMetric(channel, $"h{harmonic.Order}_dbc", harmonic.Dbc, "dBc"));
        }

        // The Other peaks table, strongest first, numbered from 1 in that order. Stored so a report
        // of a saved result can print the table the screen showed; it printed an empty one.
        for (int k = 0; k < m.OtherPeaks.Length; k++)
        {
            metrics.Add(new MeasurementMetric(channel, $"other_peak_{k + 1}_hz", m.OtherPeaks[k].FreqHz, "Hz"));
            metrics.Add(new MeasurementMetric(channel, $"other_peak_{k + 1}_dbc", m.OtherPeaks[k].Dbc, "dBc"));
        }

        if (m.Intermodulation is { } imd)
            metrics.AddRange(IntermodulationMetrics(channel, imd));
        if (m.Multitone is { } multitone)
            metrics.AddRange(MultitoneMetrics(channel, multitone));
    }

    /// <summary>
    /// The Ripple tab's lines as metric rows: <c>mains_hz</c> (the grid they were read at),
    /// <c>mains_bin_hz</c>, and per line <c>mains_l{k}_hz</c>, <c>mains_l{k}_dbv</c> and
    /// <c>mains_l{k}_floor_dbv</c>. A record too coarse to resolve them writes the first two and no
    /// lines, which is how a stored result says why its tab is empty; the client's
    /// <c>storedMainsLineFrames</c> reads these names back.
    /// </summary>
    internal static IEnumerable<MeasurementMetric> MainsLineMetrics(int channel, MainsLineResult lines)
    {
        yield return new MeasurementMetric(channel, "mains_hz", lines.MainsHz, "Hz");
        yield return new MeasurementMetric(channel, "mains_bin_hz", lines.BinSizeHz, "Hz");
        foreach (var line in lines.Lines)
        {
            yield return new MeasurementMetric(channel, $"mains_l{line.Order}_hz", line.FrequencyHz, "Hz");
            yield return new MeasurementMetric(channel, $"mains_l{line.Order}_dbv", line.AmplitudeDbv, "dBV");
            yield return new MeasurementMetric(channel, $"mains_l{line.Order}_floor_dbv", line.FloorDbv, "dBV");
        }
    }

    /// <summary>
    /// Saves the last completed sweep as one measurement result with one capture per frequency.
    ///
    /// Reads <see cref="ThdSweepRunner.Status"/> rather than taking the points as an argument, for
    /// the same reason <see cref="SaveAsync"/> reads the pipeline's retained snapshot: what gets
    /// saved must be exactly what is on screen, not a separately-supplied copy that could differ.
    /// A cancelled sweep is saveable -- a partial sweep still measured the part it covered.
    /// </summary>
    public async Task<long> SaveSweepAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var status = sweepRunner.Status;
        if (status.Running)
            throw new InvalidOperationException("Wait for the sweep to finish (or cancel it) before saving.");
        if (status.Points.Count == 0)
            throw new InvalidOperationException("No sweep has been run yet.");

        var request = sweepRunner.LastRequest
            ?? throw new InvalidOperationException("No sweep has been run yet.");

        bool amplitudeAxis = request.Axis == SweepAxis.Amplitude;

        string paramsJson = amplitudeAxis
            ? AppJson.Serialize(
                new ThdVsAmplitudeParameters(
                    request.FixedFreqHz, request.StartAmplitudeVolt, request.EndAmplitudeVolt,
                    request.StepsPerOctave, request.LoadOhms, request.ProcessLeft, request.ProcessRight,
                    request.FftSize, request.Window, request.AverageCount, request.SampleRateHz,
                    request.MeasureNoiseFloor,
                    CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                    StopThdPercent: request.StopThdPercent,
                    MeasurementLoFreqHz: request.MeasurementLoFreqHz,
                    MeasurementHiFreqHz: request.MeasurementHiFreqHz,
                    ChartAnnotations: annotations,
                    LevelMode: request.LevelMode.ToString(),
                    LevelUnit: request.LevelUnit.ToString(),
                    StartLevelValue: request.StartLevelValue,
                    EndLevelValue: request.EndLevelValue,
                    StopFromLevel: request.StopFromLevel,
                    RestSeconds: request.RestSeconds),
                SerializerOptions)
            : AppJson.Serialize(
                new ThdVsFrequencyParameters(
                    request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave,
                    request.LevelMode.ToString(), request.LevelValue, request.LevelUnit.ToString(),
                    request.LoadOhms, request.ProcessLeft, request.ProcessRight,
                    request.FftSize, request.Window, request.AverageCount, request.SampleRateHz,
                    request.MeasureNoiseFloor, status.GeneratorAmpDbv,
                    request.AdaptiveResolution, request.ThdMethod.ToString(),
                    CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                    MeasurementLoFreqHz: request.MeasurementLoFreqHz,
                    MeasurementHiFreqHz: request.MeasurementHiFreqHz,
                    ChartAnnotations: annotations),
                SerializerOptions);

        // One capture per sweep point, in sweep order. Points arrive per channel, so group them back
        // together first -- both channels of one point share a capture row. The grouping key is the
        // sweep's own axis: grouping an amplitude sweep by frequency would collapse all fifty of its
        // points into a single capture, since they all play the same tone.
        var captures = (amplitudeAxis
                ? status.Points.GroupBy(p => p.GeneratorDbv)
                : status.Points.GroupBy(p => p.FreqHz))
            .OrderBy(g => g.Key)
            .Select((group, index) => new SweepCaptureInput(
                index,
                // capture.freq_hz stays the tone that was played, on either axis -- for an amplitude
                // sweep that is the one fixed frequency, which is true and keeps
                // GetSweepPointsAsync's fundamental_hz recovery working unchanged.
                group.First().FreqHz,
                BuildSweepMetrics(group),
                BuildSweepPreviews(group)))
            .ToList();

        // What the run analysed at, not what the request nominally carried: with adaptive resolution
        // the rate is picked from the bench's ladder and every point has its own FFT size, so the
        // request's 192 kHz / 131072 is a default nobody ran. The result row is what the CSV header
        // reports, so it takes the effective rate and the largest size any point could have used.
        // params_json keeps the request, which is what restores the panel.
        double analysedRateHz = request.EffectiveSampleRateHz;
        int analysedFftSize = request.AdaptiveResolution
            ? SweepResolution.BoundsFor(analysedRateHz).Ceiling
            : request.FftSize;

        var info = session.Info;
        var saveRequest = new SweepSaveRequest(
            measurementTypeId, name, notes,
            paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            analysedRateHz, analysedFftSize,
            (request.ProcessLeft ? 1 : 0) + (request.ProcessRight ? 1 : 0),
            session.InputRangeDbv, session.OutputRangeDbv,
            captures);

        return await measurementRepository.SaveSweepResultAsync(saveRequest, ct);
    }

    /// <summary>
    /// Saves the IMD sweep currently on screen as one measurement result -- <see cref="SaveSweepAsync"/>'s
    /// shape (one capture per level, metric rows per channel, the previews) so the stored result reads
    /// back through the same <c>GetSweepPointsAsync</c> path. Reads <see cref="ImdSweepRunner.Status"/>
    /// for the same reason that method reads its runner's.
    /// </summary>
    public async Task<long> SaveImdSweepAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var status = imdSweepRunner.Status;
        if (status.Running)
            throw new InvalidOperationException("Wait for the sweep to finish (or cancel it) before saving.");
        if (status.Points.Count == 0)
            throw new InvalidOperationException("No IMD sweep has been run yet.");

        var request = imdSweepRunner.LastRequest
            ?? throw new InvalidOperationException("No IMD sweep has been run yet.");

        string paramsJson = AppJson.Serialize(
            new ImdVsAmplitudeParameters(
                request.Preset.ToString(), request.ToneLowHz, request.ToneHighHz, request.LowToHighRatio,
                request.Method.ToString(), request.MaxOrder,
                request.StartLevelVolt, request.EndLevelVolt, request.StepsPerOctave, request.LoadOhms,
                request.ProcessLeft, request.ProcessRight,
                request.FftSize, ImdSweepRequest.Window, request.AverageCount, request.SampleRateHz,
                request.MeasureNoiseFloor, request.MaxProductFreqHz,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                StopImdPercent: request.StopImdPercent,
                MeasurementLoFreqHz: request.MeasurementLoFreqHz,
                MeasurementHiFreqHz: request.MeasurementHiFreqHz,
                ChartAnnotations: annotations,
                LevelMode: request.LevelMode.ToString(),
                LevelUnit: request.LevelUnit.ToString(),
                StartLevelValue: request.StartLevelValue,
                EndLevelValue: request.EndLevelValue,
                StopFromLevel: request.StopFromLevel,
                RestSeconds: request.RestSeconds),
            SerializerOptions);

        // Grouped by the level, which is the axis; capture.freq_hz carries the low tone, which is
        // true and keeps GetSweepPointsAsync's fundamental_hz recovery working unchanged.
        var captures = status.Points
            .GroupBy(p => p.GeneratorSineEquivalentDbv)
            .OrderBy(g => g.Key)
            .Select((group, index) => new SweepCaptureInput(
                index,
                group.First().ToneLowHz,
                BuildImdSweepMetrics(group),
                BuildImdSweepPreviews(group)))
            .ToList();

        var info = session.Info;
        var saveRequest = new SweepSaveRequest(
            measurementTypeId, name, notes,
            paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            request.SampleRateHz, request.FftSize,
            (request.ProcessLeft ? 1 : 0) + (request.ProcessRight ? 1 : 0),
            session.InputRangeDbv, session.OutputRangeDbv,
            captures);

        return await measurementRepository.SaveSweepResultAsync(saveRequest, ct);
    }

    /// <summary>
    /// One level's metrics, per channel. <c>fundamental_hz</c> (the low tone) keeps
    /// <c>GetSweepPointsAsync</c>'s frequency recovery working; <c>generator_dbv</c>/<c>generator_volt</c>
    /// vary from point to point, which is what marks the result level-stepped for the CSV exporter and
    /// the headline picker; <c>fundamental_dbv</c> is the sine-equivalent output so the history headline
    /// reads a level. Deliberately no <c>thd_percent</c>: nothing must mistake this for a THD result.
    /// </summary>
    private static List<MeasurementMetric> BuildImdSweepMetrics(IEnumerable<ImdSweepPoint> pointsAtOneLevel)
    {
        var metrics = new List<MeasurementMetric>();
        foreach (var point in pointsAtOneLevel)
        {
            int ch = point.Channel;
            metrics.Add(new MeasurementMetric(ch, "fundamental_hz", point.ToneLowHz, "Hz"));
            metrics.Add(new MeasurementMetric(ch, "fundamental_dbv", point.SineEquivalentDbv, "dBV"));
            metrics.Add(new MeasurementMetric(ch, "gain_db", point.GainDb, "dB"));
            metrics.Add(new MeasurementMetric(ch, "power_watt", point.PowerWatt, "W"));
            metrics.Add(new MeasurementMetric(ch, "noise_percent", point.NoisePercent, "%"));
            metrics.Add(new MeasurementMetric(ch, "generator_dbv", point.GeneratorSineEquivalentDbv, "dBV"));
            metrics.Add(new MeasurementMetric(ch, "generator_volt", Math.Pow(10.0, point.GeneratorSineEquivalentDbv / 20.0), "V"));
            metrics.Add(new MeasurementMetric(ch, "imd_percent", point.ImdPercent, "%"));
            metrics.Add(new MeasurementMetric(ch, "imd_tone_low_hz", point.ToneLowHz, "Hz"));
            metrics.Add(new MeasurementMetric(ch, "imd_tone_high_hz", point.ToneHighHz, "Hz"));
            metrics.Add(new MeasurementMetric(ch, "imd_tone_low_dbv", point.ToneLowDbv, "dBV"));
            metrics.Add(new MeasurementMetric(ch, "imd_tone_high_dbv", point.ToneHighDbv, "dBV"));
            metrics.Add(new MeasurementMetric(ch, "imd_sine_equivalent_dbv", point.SineEquivalentDbv, "dBV"));
            metrics.Add(new MeasurementMetric(ch, "imd_combined_rms_dbv", point.CombinedRmsDbv, "dBV"));

            for (int i = 0; i < point.OrderPercent.Count; i++)
                metrics.Add(new MeasurementMetric(ch, $"im{i + 2}_percent", point.OrderPercent[i], "%"));

            if (point.Suspect != SweepSuspect.None)
                metrics.Add(new MeasurementMetric(ch, SuspectMetric, point.Suspect, "flags"));
        }

        return metrics;
    }

    private static List<CapturePreviewInput> BuildImdSweepPreviews(IEnumerable<ImdSweepPoint> pointsAtOneLevel)
    {
        var previews = new List<CapturePreviewInput>();
        foreach (var point in pointsAtOneLevel)
        {
            if (point.PreviewFft is { } fft)
                previews.Add(new CapturePreviewInput(point.Channel, CapturePreviewKind.Fft, fft.X, fft.Min, fft.Max));
            if (point.PreviewScope is { } scope)
                previews.Add(new CapturePreviewInput(point.Channel, CapturePreviewKind.Scope, scope.X, scope.Min, scope.Max));
        }

        // Same guard as BuildSweepPreviews: one point per channel per level, or the UNIQUE constraint
        // on capture_preview would phrase the runner's bug as a 500.
        var duplicate = previews.GroupBy(p => (p.Channel, p.Kind)).FirstOrDefault(g => g.Count() > 1);
        if (duplicate is not null)
        {
            var first = pointsAtOneLevel.FirstOrDefault();
            throw new InvalidOperationException(
                $"The IMD sweep produced {duplicate.Count()} '{duplicate.Key.Kind}' previews for channel {duplicate.Key.Channel} "
                + $"at {first?.GeneratorSineEquivalentDbv ?? double.NaN:0.##} dBV, but a sweep point may only be measured once per channel. "
                + "Re-run the sweep before saving; if this repeats, restart the app and report it.");
        }

        return previews;
    }

    /// <summary>
    /// Saves the frequency-response curves currently on screen as one measurement result.
    ///
    /// <para>Reads <see cref="FrequencyResponseRunner.Status"/> rather than taking the traces as an
    /// argument, for the same reason <see cref="SaveSweepAsync"/> reads the runner's: what is saved
    /// must be exactly what is displayed, not a separately-supplied copy that could differ.</para>
    /// </summary>
    public async Task<long> SaveFrequencyResponseAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var status = responseRunner.Status;
        if (status.Running)
            throw new InvalidOperationException("Wait for the measurement to finish (or cancel it) before saving.");
        if (status.Traces.Count == 0)
            throw new InvalidOperationException("No frequency response has been measured yet.");

        var request = responseRunner.LastRequest
            ?? throw new InvalidOperationException("No frequency response has been measured yet.");

        string paramsJson = AppJson.Serialize(
            new FrequencyResponseParameters(
                request.FrequencySpanHz, request.ResolutionMultiplier,
                request.LevelMode.ToString(), request.LevelValue, request.LevelUnit.ToString(),
                request.RightChannelIsReference, request.SmoothingDenominator, request.AverageCount,
                status.GeneratorAmpDbv,
                ChirpStartHz: request.ChirpStartHz,
                LoadOhms: request.LoadOhms,
                BandwidthReference: request.BandwidthReference.ToString(),
                BandwidthReferenceLowHz: request.BandwidthReferenceLowHz,
                BandwidthReferenceHighHz: request.BandwidthReferenceHighHz,
                Stimulus: request.Stimulus.ToString(),
                NoiseCutoffHz: request.UsesNoise ? request.NoiseCutoffHz : null,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                ChartAnnotations: annotations,
                // 0 means the run was not corrected, which is a null here rather than a zero:
                // a stored 0 ppm would read as "measured, and found to be nothing".
                ClockDriftPpm: request.ClockDriftPpm == 0 ? null : request.ClockDriftPpm,
                // And null on a bench with one clock, so a figure here means the two halves really
                // were running at different rates -- which is what the curve's top end reflects.
                GeneratorSampleRateHz: request.GeneratorSampleRateHz == 0 ? null : request.GeneratorSampleRateHz,
                // What the run said about itself, kept with the curve it qualifies.
                Warning: string.IsNullOrWhiteSpace(status.Warning) ? null : status.Warning),
            SerializerOptions);

        var info = session.Info;
        var saveRequest = new ResponseSaveRequest(
            measurementTypeId, name, notes,
            paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            request.SampleRateHz, request.FftSize,
            Channels: 2,
            session.InputRangeDbv, session.OutputRangeDbv,
            [.. status.Traces.Select(ToTraceInput)]);

        return await measurementRepository.SaveResponseResultAsync(saveRequest, ct);
    }

    /// <summary>
    /// Stores the oscilloscope's record on hand, samples and all.
    ///
    /// <para>The waveform goes into <c>capture.pcm</c> rather than a decimated preview, which is
    /// what makes a stored scope result re-measurable: the readings, the cursors and any later
    /// filtering are all computed from the samples, so a result that kept only a 200-column curve
    /// could be looked at and never read again.</para>
    /// </summary>
    /// <summary>
    /// Saves the wow and flutter run on hand: the deviation signal itself in <c>capture.pcm</c>, one
    /// channel per input read, so the stored result is re-analysed by the same code and reads the
    /// same figures -- re-weighted, its spectrum redrawn, its CSV written -- with nothing derived
    /// stored beside it to disagree.
    /// </summary>
    public async Task<long> SaveWowFlutterAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var runner = wowFlutterRunner
            ?? throw new InvalidOperationException("Wow and flutter is not available.");
        if (runner.Running)
            throw new InvalidOperationException("Wait for the measurement to finish before saving it.");

        var run = runner.RunRecord
            ?? throw new InvalidOperationException("No wow and flutter has been measured yet.");
        var request = run.Request;

        var channels = new List<string>();
        var samples = new List<double[]>();
        foreach (var (input, deviation) in new[] { ("Left", run.Left), ("Right", run.Right) })
        {
            if (deviation is null)
                continue;
            channels.Add(input);
            samples.Add(Array.ConvertAll(deviation, v => (double)v));
        }

        if (samples.Count == 0 || samples[0].Length == 0)
            throw new InvalidOperationException("No wow and flutter has been measured yet.");

        // Both inputs are demodulated from the same blocks, so they are the same length; a stop
        // between the two writes of one block is the one way they could differ by a sample.
        int frames = samples.Min(c => c.Length);
        for (int i = 0; i < samples.Count; i++)
            if (samples[i].Length != frames)
                samples[i] = samples[i][..frames];

        string paramsJson = AppJson.Serialize(
            new WowFlutterParameters(
                request.CarrierHz, request.Source.ToString(), request.LevelValue, request.LevelUnit.ToString(),
                request.ReadLeft, request.ReadRight, request.DurationS, request.SampleRateHz,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp,
                OutputBalanced: session.OutputBalancedStamp,
                ChartAnnotations: annotations)
            {
                DeviationRateHz = run.DeviationRateHz,
                Channels = channels,
                LeftCarrierLevelDbv = run.LeftCarrierLevelDbv,
                RightCarrierLevelDbv = run.RightCarrierLevelDbv,
                InputRangeDbv = run.InputRangeDbv,
                GeneratorDbv = request.Generates ? run.GeneratorAmpDbv : null,
                Warning = run.Warning,
                FilePath = request.PlaysFile ? request.FilePath : null,
            },
            SerializerOptions);

        var info = session.Info;
        return await measurementRepository.SaveWaveformResultAsync(
            new WaveformSaveRequest(
                measurementTypeId, name, notes, paramsJson,
                run.DeviationRateHz,
                samples,
                run.InputRangeDbv,
                session.OutputRangeDbv,
                GenJson: null,
                info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false),
            ct);
    }

    public async Task<long> SaveOscilloscopeAsync(
        long measurementTypeId,
        string name,
        string? notes,
        ScopeRecord record,
        OscilloscopeRequest request,
        IReadOnlyList<JsonElement>? annotations,
        CancellationToken ct)
    {
        string paramsJson = AppJson.Serialize(
            new OscilloscopeParameters(
                SampleRateHz: record.SampleRateHz,
                RecordSeconds: record.FrameCount / record.SampleRateHz,
                // The record's own offset rather than the request's fraction, so the document
                // says where t = 0 actually is. The two agree to a rounding on a triggered
                // capture; on a rolled one they do not agree at all -- there the trigger is the
                // record's right-hand edge whatever the staged fraction says, and storing the
                // staged 0.25 would reopen the capture with t = 0 a quarter of the way in.
                PreTriggerFraction: record.FrameCount > 0
                    ? Math.Clamp(record.TriggerOffsetS * record.SampleRateHz / record.FrameCount, 0.0, 1.0)
                    : request.PreTriggerFraction,
                Mode: request.Mode.ToString(),
                TriggerKind: request.TriggerKind.ToString(),
                TriggerSource: request.TriggerSource.ToString(),
                TriggerSlope: request.TriggerSlope.ToString(),
                TriggerLevelV: request.TriggerLevelV,
                TriggerHysteresisV: request.TriggerHysteresisV,
                HoldoffSeconds: request.HoldoffSeconds,

                // Only the kind that reads each one, so the document carries no figure that had no
                // part in the capture -- a stored window level on an edge-triggered record would
                // reopen showing a band the trigger never had.
                TriggerLevelLowV: request.TriggerKind is Dsp.TriggerKind.Window or Dsp.TriggerKind.Runt
                    ? request.TriggerLevelLowV
                    : null,
                PulseWidthLoSeconds: request.TriggerKind == Dsp.TriggerKind.PulseWidth ? request.PulseWidthLoSeconds : null,
                PulseWidthHiSeconds: request.TriggerKind == Dsp.TriggerKind.PulseWidth ? request.PulseWidthHiSeconds : null,
                DropoutSeconds: request.TriggerKind == Dsp.TriggerKind.Dropout ? request.DropoutSeconds : null,

                // The coupling as it was applied: each corner RESOLVED, so the document says the
                // figure that was actually in the path rather than the zero an unstated one would
                // have been, and a leg that was off carries its corner too -- unlike the per-kind
                // trigger figures above. The difference is that those name a setting of a kind the
                // capture was not using at all, where this is one control's two halves and a
                // reader who switches the reject on expects the corner they left there.
                Reject: request.Reject with
                {
                    LfHz = request.Reject.ResolvedLfHz,
                    HfHz = request.Reject.ResolvedHfHz,
                },
                ProcessLeft: request.ProcessLeft,
                ProcessRight: request.ProcessRight,
                Spliced: record.Spliced,
                Forced: record.Forced,
                Rolled: record.Rolled,
                Accumulation: request.Accumulation.ToString(),
                AverageCount: request.Accumulation == RecordAccumulation.Normal ? null : request.AverageCount,
                Generator: request.Generator,
                GeneratorFilter: request.GeneratorFilter,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb,
                ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp,
                ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                ChartAnnotations: annotations),
            SerializerOptions);

        var info = session.Info;
        return await measurementRepository.SaveWaveformResultAsync(
            new WaveformSaveRequest(
                measurementTypeId, name, notes, paramsJson,
                record.SampleRateHz,
                record.Channels,
                session.InputRangeDbv,
                session.OutputRangeDbv,
                GenJson: null,
                info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false),
            ct);
    }

    /// <summary>
    /// The stepped run's per-point captures as capture rows, one per point, both inputs together.
    ///
    /// <para>Grouped by frequency because that is what a point is — the two inputs are measured from
    /// one record — and because <c>capture_preview</c> is UNIQUE on (capture, channel, kind), so two
    /// points of one channel landing in one capture would reach SQLite as a raw constraint
    /// violation. A grid cannot produce the same frequency twice, so a duplicate here would be a
    /// runner fault; it is dropped rather than failing the save, since the previews are an aid to
    /// reading the result and the curves are the result.</para>
    /// </summary>
    /// <summary>The smallest and largest FFT a stepped grid's points use -- equal unless the run was adaptive.</summary>
    private static (int Min, int Max) FftSizeRange(SteppedStepPlan[] steps) =>
        (steps.Min(s => s.FftSize), steps.Max(s => s.FftSize));

    private static List<ResponsePreviewCaptureInput> BuildResponsePointPreviews(
        IReadOnlyList<ResponsePointPreview>? previews)
    {
        var captures = new List<ResponsePreviewCaptureInput>();
        if (previews is null)
            return captures;

        int seqIndex = 1; // 0 is the curves' own capture.
        foreach (var group in previews.GroupBy(p => p.FreqHz).OrderBy(g => g.Key))
        {
            var rows = new List<CapturePreviewInput>();
            foreach (var preview in group.GroupBy(p => p.Channel).Select(g => g.First()))
            {
                if (preview.Fft is { } fft)
                    rows.Add(new CapturePreviewInput(preview.Channel, CapturePreviewKind.Fft, fft.X, fft.Min, fft.Max));
                if (preview.Scope is { } scope)
                    rows.Add(new CapturePreviewInput(preview.Channel, CapturePreviewKind.Scope, scope.X, scope.Min, scope.Max));
            }

            if (rows.Count > 0)
                captures.Add(new ResponsePreviewCaptureInput(seqIndex++, group.Key, rows));
        }

        return captures;
    }

    /// <summary>
    /// Saves the crosstalk traces the runner holds — one <c>response_trace</c> row per direction
    /// measured, with the as-run generator level of each pass in <c>params_json</c>.
    /// </summary>
    public async Task<long> SaveCrosstalkAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var status = crosstalkRunner.Status;
        if (status.Running)
            throw new InvalidOperationException("Wait for the measurement to finish (or cancel it) before saving.");
        if (status.Traces.Count == 0)
            throw new InvalidOperationException("No crosstalk has been measured yet.");

        var request = crosstalkRunner.LastRequest
            ?? throw new InvalidOperationException("No crosstalk has been measured yet.");
        var levels = crosstalkRunner.GeneratorAmpDbvByKind;
        var sizes = FftSizeRange(CrosstalkRunner.BuildSteps(request));
        double? inputRangeDbv = crosstalkRunner.AsRunInputRangeDbv;

        string paramsJson = AppJson.Serialize(
            new CrosstalkParameters(
                request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave,
                request.Direction.ToString(),
                request.LevelMode.ToString(), request.LevelValue, request.LevelUnit.ToString(),
                request.LoadOhms,
                request.FftSize, request.Window, request.AverageCount, request.SampleRateHz,
                request.AdaptiveResolution,
                GeneratorAmpDbvLeftToRight: levels.TryGetValue(FrequencyResponseTraceKind.CrosstalkLeftToRight, out double l2r) ? l2r : null,
                GeneratorAmpDbvRightToLeft: levels.TryGetValue(FrequencyResponseTraceKind.CrosstalkRightToLeft, out double r2l) ? r2l : null,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                ChartAnnotations: annotations)
            {
                EffectiveSampleRateHz = request.EffectiveSampleRateHz,
                FftSizeMin = sizes.Min,
                FftSizeMax = sizes.Max,
                InputRangeDbv = inputRangeDbv,
                Floored = status.Floored,
                Warning = status.Warning,
            },
            SerializerOptions);

        var info = session.Info;
        var saveRequest = new ResponseSaveRequest(
            measurementTypeId, name, notes,
            paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            status.SampleRateHz, status.FftSize,
            Channels: 2,
            inputRangeDbv ?? session.InputRangeDbv, session.OutputRangeDbv,
            [.. status.Traces.Select(ToTraceInput)]);

        return await measurementRepository.SaveResponseResultAsync(saveRequest, ct);
    }

    /// <summary>
    /// Saves the potentiometer-tracking run on hand: every record as taken, the reference its
    /// attenuations are measured from and the margin that decided which records count. The curve is
    /// not stored — it is binned from the records on the way out, so a stored result can be read
    /// at another bin width without being measured again.
    /// </summary>
    /// <summary>
    /// Saves the monitor run on hand: every reading as taken, both inputs, the range each was taken
    /// on. A run that was stopped is a finished run here -- an open-ended log ends that way.
    /// </summary>
    public async Task<long> SaveMonitorAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var runner = monitorRunner
            ?? throw new InvalidOperationException("The monitor is not available.");
        if (runner.Running)
            throw new InvalidOperationException("Stop the monitor before saving it.");

        var run = runner.RunRecord
            ?? throw new InvalidOperationException("Nothing has been monitored yet.");
        var request = run.Request;

        string paramsJson = AppJson.Serialize(
            new MonitorParameters(
                request.Stimulus.ToString(), request.FrequencyHz, request.LevelValue, request.LevelUnit.ToString(),
                request.GenerateLeft, request.GenerateRight, request.IntervalS, request.DurationS,
                request.FftSize, request.SampleRateHz, request.AverageCount,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                ChartAnnotations: annotations)
            {
                EffectiveFrequencyHz = request.PlaysTone ? request.Tone.FrequencyHz : null,
                EffectiveSampleRateHz = request.EffectiveSampleRateHz,
                GeneratorAmpDbv = request.PlaysTone ? run.GeneratorAmpDbv : null,
                InputRangeDbv = run.Points[0].InputRangeDbv,
                ElapsedS = run.Points[^1].ElapsedS,
                RangeSteps = run.RangeSteps,
                DiscardedReadings = run.DiscardedReadings,
                Warning = run.Warning,
            },
            SerializerOptions);

        var info = session.Info;
        var saveRequest = new MonitorSaveRequest(
            measurementTypeId, name, notes, paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            request.EffectiveSampleRateHz, request.FftSize,
            run.InputRangeDbv ?? session.InputRangeDbv, session.OutputRangeDbv,
            run.Points);

        return await measurementRepository.SaveMonitorResultAsync(saveRequest, ct);
    }

    /// <summary>
    /// Saves the input-noise run on hand: the gain points and the three density curves per input, and
    /// the integrated readings in the parameters -- they are integrals of a full-resolution spectrum
    /// that is not stored, so they cannot be worked out again from the curves.
    /// </summary>
    public async Task<long> SaveInputNoiseAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var runner = inputNoiseRunner
            ?? throw new InvalidOperationException("Input-referred noise is not available.");
        if (runner.Running)
            throw new InvalidOperationException("Wait for the measurement to finish before saving it.");

        var run = runner.RunRecord
            ?? throw new InvalidOperationException("No input noise has been measured yet.");
        var request = run.Request;

        string paramsJson = AppJson.Serialize(
            new InputNoiseParameters(
                request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave, request.LevelValue, request.LevelUnit.ToString(),
                request.MeasureLeft, request.MeasureRight, request.FftSize, request.AverageCount, request.SampleRateHz,
                request.AdaptiveResolution, request.NoiseFftSize, request.NoiseAverageCount, request.BandLowHz, request.BandHighHz,
                request.ExcludeMains, request.NominalInputMv, request.MeasureAnalyzerFloor,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                ChartAnnotations: annotations)
            {
                EffectiveSampleRateHz = request.EffectiveSampleRateHz,
                GeneratorAmpDbv = run.GeneratorAmpDbv,
                NoiseInputRangeDbv = run.NoiseInputRangeDbv,
                MainsFrequencyHz = run.MainsFrequencyHz,
                FloorMeasured = run.FloorMeasured,
                LeftReadings = run.Curves.Left?.Readings,
                RightReadings = run.Curves.Right?.Readings,
                Warning = run.Warning,
            },
            SerializerOptions);

        var info = session.Info;
        var saveRequest = new InputNoiseSaveRequest(
            measurementTypeId, name, notes, paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            request.EffectiveSampleRateHz, request.NoiseFftSize,
            run.NoiseInputRangeDbv ?? session.InputRangeDbv, session.OutputRangeDbv,
            run.Curves);

        return await measurementRepository.SaveInputNoiseResultAsync(saveRequest, ct);
    }

    /// <summary>
    /// Saves the CMRR run on hand: per input the two gains and the floor marks, and in the parameters
    /// what the tied pair was driven at -- without it a stored common-mode gain cannot say what it
    /// was a gain from.
    /// </summary>
    public async Task<long> SaveCmrrAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var runner = cmrrRunner
            ?? throw new InvalidOperationException("CMRR is not available.");
        if (runner.Running)
            throw new InvalidOperationException("Wait for the measurement to finish before saving it.");

        var run = runner.RunRecord
            ?? throw new InvalidOperationException("No common-mode gain has been measured yet.");
        var request = run.Request;

        string paramsJson = AppJson.Serialize(
            new CmrrParameters(
                request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave,
                request.DifferentialLevelValue, request.DifferentialLevelUnit.ToString(),
                request.CommonModeLevelValue, request.CommonModeLevelUnit.ToString(),
                request.MeasureLeft, request.MeasureRight, request.FftSize, request.AverageCount, request.SampleRateHz,
                request.AdaptiveResolution,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp,
                // The run's own reading of the connection, not the session's now: it decided the drive.
                OutputBalanced: session.OutputBalancedStamp is null ? null : run.OutputBalanced,
                ChartAnnotations: annotations)
            {
                EffectiveSampleRateHz = request.EffectiveSampleRateHz,
                DifferentialGeneratorDbv = run.DifferentialGeneratorDbv,
                CommonModeGeneratorDbv = run.CommonModeGeneratorDbv,
                CommonModeDriveDbv = run.CommonModeDriveDbv,
                DifferentialInputRangeDbv = run.DifferentialInputRangeDbv,
                CommonModeInputRangeDbv = run.CommonModeInputRangeDbv,
                Warning = run.Warning,
            },
            SerializerOptions);

        var info = session.Info;
        var saveRequest = new CmrrSaveRequest(
            measurementTypeId, name, notes, paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            request.EffectiveSampleRateHz, request.FftSize,
            run.CommonModeInputRangeDbv ?? session.InputRangeDbv, session.OutputRangeDbv,
            run.Curves);

        return await measurementRepository.SaveCmrrResultAsync(saveRequest, ct);
    }
    public async Task<long> SavePotTrackingAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var runner = potTrackingRunner
            ?? throw new InvalidOperationException("Potentiometer tracking is not available.");
        if (runner.Running)
            throw new InvalidOperationException("Stop the measurement before saving it.");

        var run = runner.RunRecord
            ?? throw new InvalidOperationException("No potentiometer tracking has been measured yet.");
        var request = run.Request;

        string paramsJson = AppJson.Serialize(
            new PotTrackingParameters(
                request.FrequencyHz, request.LevelValue, request.LevelUnit.ToString(), request.FftSize, request.SampleRateHz,
                request.ReferenceMode.ToString(),
                request.StoredReference?.LeftGainDb, request.StoredReference?.RightGainDb,
                request.FloorMarginDb, request.BinWidthDb, request.ToleranceDb, request.ToleranceDownToDb,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                ChartAnnotations: annotations)
            {
                EffectiveFrequencyHz = request.Tone.FrequencyHz,
                EffectiveSampleRateHz = request.EffectiveSampleRateHz,
                GeneratorAmpDbv = run.GeneratorAmpDbv,
                ReferenceLeftDbv = run.Reference.LeftDbv,
                ReferenceRightDbv = run.Reference.RightDbv,
                ReferenceLeftGainDb = run.Reference.LeftGainDb,
                ReferenceRightGainDb = run.Reference.RightGainDb,
                InputRangeDbv = run.InputRangeDbv,
                DiscardedRecords = run.DiscardedRecords,
                Warning = run.Warning,
            },
            SerializerOptions);

        var info = session.Info;
        var saveRequest = new PotTrackingSaveRequest(
            measurementTypeId, name, notes, paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            request.EffectiveSampleRateHz, request.FftSize,
            run.InputRangeDbv ?? session.InputRangeDbv, session.OutputRangeDbv,
            [.. run.Samples.Select(s => new PotTrackingSampleRow(
                s.ElapsedSeconds, s.Point.LeftDbv, s.Point.RightDbv, s.Point.LeftFloorDbv, s.Point.RightFloorDbv))]);

        return await measurementRepository.SavePotTrackingResultAsync(saveRequest, ct);
    }

    /// <summary>
    /// Saves the output-impedance run on screen as one measurement result: the Zout curve as a
    /// <c>zout</c> row in the impedance units, and the two gain passes it was derived from as
    /// <c>gain_load1</c> / <c>gain_load2</c> rows in plain dB — so a stored result can still say what
    /// the two gains were, and the range both were read at is on its parameters.
    /// </summary>
    public async Task<long> SaveOutputImpedanceAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var status = outputImpedanceRunner.Status;
        if (status.Running)
            throw new InvalidOperationException("Wait for the measurement to finish (or cancel it) before saving.");
        if (status.Trace is null)
            throw new InvalidOperationException("No output impedance has been measured yet.");

        var request = outputImpedanceRunner.LastRequest
            ?? throw new InvalidOperationException("No output impedance has been measured yet.");
        var (firstGain, secondGain) = outputImpedanceRunner.GainTraces;
        var sizes = FftSizeRange(OutputImpedanceRunner.BuildSteps(request));

        string paramsJson = AppJson.Serialize(
            new OutputImpedanceParameters(
                request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave,
                request.LevelMode.ToString(), request.LevelValue, request.LevelUnit.ToString(),
                request.LoadOhms, request.SecondLoadOhms, request.NominalOhms, request.RightChannelIsReference,
                request.FftSize, request.Window, request.AverageCount, request.SampleRateHz,
                request.AdaptiveResolution,
                GeneratorAmpDbv: status.GeneratorAmpDbv,
                InputRangeDbv: status.InputRangeDbv,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                ChartAnnotations: annotations)
            {
                EffectiveSampleRateHz = request.EffectiveSampleRateHz,
                FftSizeMin = sizes.Min,
                FftSizeMax = sizes.Max,
                ResolutionOhms = status.ResolutionOhms,
                UnresolvedHz = status.UnresolvedHz,
                Warning = status.Warning,
            },
            SerializerOptions);

        var traces = new List<ResponseTraceInput> { ToImpedanceTraceInput(status.Trace, ResponseTraceKind.OutputImpedance) };
        if (firstGain is not null)
            traces.Add(ToTraceInput(firstGain));
        if (secondGain is not null)
            traces.Add(ToTraceInput(secondGain));

        var info = session.Info;
        var saveRequest = new ResponseSaveRequest(
            measurementTypeId, name, notes,
            paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            status.SampleRateHz, status.FftSize,
            Channels: 2,
            status.InputRangeDbv ?? session.InputRangeDbv, session.OutputRangeDbv,
            traces);

        return await measurementRepository.SaveResponseResultAsync(saveRequest, ct);
    }

    /// <summary>
    /// Saves the stepped-sine curves currently on screen as one measurement result.
    ///
    /// <para>Everything below the parameters record is shared with
    /// <see cref="SaveFrequencyResponseAsync"/> — same <see cref="ResponseSaveRequest"/>, same
    /// <c>response_trace</c> rows, same reader on the way back out. Only the settings differ, and
    /// only because the two are configured differently.</para>
    ///
    /// <para>Reads <see cref="SteppedResponseRunner.Status"/> rather than taking the traces as an
    /// argument, for the same reason the other two save methods read their runner's: what is saved
    /// must be exactly what is displayed, not a separately-supplied copy that could differ.</para>
    /// </summary>
    public async Task<long> SaveSteppedResponseAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var status = steppedResponseRunner.Status;
        if (status.Running)
            throw new InvalidOperationException("Wait for the measurement to finish (or cancel it) before saving.");
        if (status.Traces.Count == 0)
            throw new InvalidOperationException("No stepped response has been measured yet.");

        var request = steppedResponseRunner.LastRequest
            ?? throw new InvalidOperationException("No stepped response has been measured yet.");
        var sizes = FftSizeRange(SteppedResponseRunner.BuildSteps(request));
        double? inputRangeDbv = steppedResponseRunner.AsRunInputRangeDbv;

        string paramsJson = AppJson.Serialize(
            new SteppedResponseParameters(
                request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave,
                request.LevelMode.ToString(), request.LevelValue, request.LevelUnit.ToString(),
                request.LoadOhms, request.GenerateLeft, request.GenerateRight,
                request.FftSize, request.Window, request.AverageCount, request.SampleRateHz,
                request.AdaptiveResolution, request.RightChannelIsReference,
                status.GeneratorAmpDbv,
                BandwidthReference: request.BandwidthReference.ToString(),
                BandwidthReferenceLowHz: request.BandwidthReferenceLowHz,
                BandwidthReferenceHighHz: request.BandwidthReferenceHighHz,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                ChartAnnotations: annotations)
            {
                EffectiveSampleRateHz = request.EffectiveSampleRateHz,
                FftSizeMin = sizes.Min,
                FftSizeMax = sizes.Max,
                InputRangeDbv = inputRangeDbv,
                Warning = status.Warning,
            },
            SerializerOptions);

        var info = session.Info;
        var saveRequest = new ResponseSaveRequest(
            measurementTypeId, name, notes,
            paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            // The as-run rate and size, which under adaptive resolution are neither of the requested
            // ones -- and the size is the one the *first* point used, since it varies across the run.
            status.SampleRateHz, status.FftSize,
            Channels: 2,
            inputRangeDbv ?? session.InputRangeDbv, session.OutputRangeDbv,
            [.. status.Traces.Select(ToTraceInput)],
            // The only measurement that takes these: a chirp has no points, and the two stepped
            // runners that are not this one (crosstalk, output impedance) do not capture them.
            BuildResponsePointPreviews(status.PointPreviews));

        return await measurementRepository.SaveResponseResultAsync(saveRequest, ct);
    }


    /// <summary>
    /// Saves the impulse response currently on screen as one measurement result.
    ///
    /// <para>The gated magnitude and phase curves go into the same <c>response_trace</c> rows a
    /// frequency response uses, because they are the same curves; only the impulse responses and the
    /// harmonic curves need tables of their own.</para>
    ///
    /// <para>The impulse is written at <b>full resolution</b>, not as the decimated display columns
    /// the status carries — a decimated impulse response cannot be re-gated or re-transformed, which
    /// is the only reason to keep one. It is truncated around the peak to
    /// <see cref="MaxStoredIrSamples"/> so a row is bounded at every sample rate.</para>
    /// </summary>
    public async Task<long> SaveImpulseResponseAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var status = impulseRunner.Status;
        if (status.Running)
            throw new InvalidOperationException("Wait for the measurement to finish (or cancel it) before saving.");
        if (status.Impulses.Count == 0)
            throw new InvalidOperationException("No impulse response has been measured yet.");

        var request = impulseRunner.LastRequest
            ?? throw new InvalidOperationException("No impulse response has been measured yet.");

        var impulse = impulseRunner.LastImpulse
            ?? throw new InvalidOperationException("No impulse response has been measured yet.");

        string paramsJson = AppJson.Serialize(
            new ImpulseResponseParameters(
                request.FrequencySpanHz, request.ResolutionMultiplier,
                request.LevelMode.ToString(), request.LevelValue, request.LevelUnit.ToString(),
                request.SmoothingDenominator, request.AverageCount,
                request.ReferenceMode.ToString(), request.ReferenceCalibrationId,
                request.GatePreMs, request.GatePostMs, request.GateWindow.ToString(),
                request.ExtractHarmonics, request.MaxHarmonicOrder,
                status.GeneratorAmpDbv, request.ChirpStartHz, request.LoadOhms,
                Stimulus: request.Stimulus.ToString(),
                NoiseCutoffHz: request.Stimulus == ResponseStimulus.Chirp ? null : request.NoiseCutoffHz,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                ChartAnnotations: annotations,
                // Null rather than 0 where the two ends share a clock, so a stored result reads
                // "never corrected" rather than "corrected by nothing".
                ClockDriftPpm: request.ClockDriftPpm == 0 ? null : request.ClockDriftPpm,
                // Null on a bench with one clock, for the same reason: a figure here means the two
                // halves really were running at different rates, which is what the curve's own top
                // end then reflects.
                GeneratorSampleRateHz: request.GeneratorSampleRateHz == 0 ? null : request.GeneratorSampleRateHz,
                Warning: string.IsNullOrWhiteSpace(status.Warning) ? null : status.Warning),
            SerializerOptions);

        var info = session.Info;
        var saveRequest = new ImpulseSaveRequest(
            measurementTypeId, name, notes,
            paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            request.SampleRateHz, request.FftSize,
            Channels: 2,
            session.InputRangeDbv, session.OutputRangeDbv,
            [.. status.Traces.Select(ToTraceInput)],
            [ToImpulseInput(request, status, impulse)],
            [.. status.Harmonics.Select(ToHarmonicInput)]);

        return await measurementRepository.SaveImpulseResultAsync(saveRequest, ct);
    }

    /// <summary>
    /// How much of the gated impulse response is stored, either side of its peak. At the finest
    /// resolution the gated span is 1.45 s of which everything past a few hundred milliseconds is
    /// analyzer noise floor, so this bounds a row at every sample rate while keeping far more than
    /// any display gate or decay analysis reads.
    /// </summary>
    public const int MaxStoredIrSamples = 131072;

    private static ImpulseTraceInput ToImpulseInput(
        ImpulseResponseRequest request, ImpulseResponseStatus status, ImpulseResponseResult impulse)
    {
        var displayed = status.Impulses.First(i => i.Kind == FrequencyResponseTraceKind.Left);

        // Centred on the peak and read circularly, because the impulse response of a periodic sweep
        // is a circular record: a peak near index 0 has its pre-impulse ringing at the far end of the
        // array, and a linear read would replace that half with the record's own tail.
        int keep = Math.Min(MaxStoredIrSamples, impulse.Gated.Length);
        int before = keep / 2;

        var ir = new float[keep];
        for (int j = 0; j < keep; j++)
        {
            int index = impulse.PeakIndex - before + j;
            ir[j] = (float)impulse.Gated[((index % impulse.Gated.Length) + impulse.Gated.Length) % impulse.Gated.Length];
        }

        return new ImpulseTraceInput(
            ImpulseTraceKind.Left,
            request.SampleRateHz,
            PeakIndex: before,
            displayed.PeakVolts,
            request.GatePreMs,
            request.GatePostMs,
            request.GateWindow.ToString(),
            displayed.ResolutionLimitHz,
            request.ReferenceMode.ToString(),
            status.ReferenceCalibrationName,
            status.LatencySamples,
            ir);
    }

    private static HarmonicCurveInput ToHarmonicInput(HarmonicCurve curve) =>
        new(curve.Order, curve.UpperValidHz, curve.FundamentalHz, curve.LevelDbc);

    /// <summary>
    /// Saves the impedance curves currently on screen. Reads the runner's own status rather than
    /// taking the data as an argument, so what is stored is exactly what is displayed.
    /// </summary>
    public async Task<long> SaveImpedanceAsync(long measurementTypeId, string name, string? notes, IReadOnlyList<JsonElement>? annotations, CancellationToken ct)
    {
        var status = impedanceRunner.Status;
        if (status.Running)
            throw new InvalidOperationException("Wait for the measurement to finish (or cancel it) before saving.");
        if (status.Traces.Count == 0)
            throw new InvalidOperationException("No impedance has been measured yet.");

        var request = impedanceRunner.LastRequest
            ?? throw new InvalidOperationException("No impedance has been measured yet.");

        // A captured standard is a ratio, not an impedance: it is kept with the measurement as its
        // calibration, and saved as a result it would sit in History as a curve in dB that the
        // impedance chart, the readings and the report all take for ohms.
        if (request.IsCalibration)
            throw new InvalidOperationException(
                "The curve on screen is a calibration standard, which is kept with the measurement rather than saved as a result. "
                    + "Measure the DUT, then save that.");

        // The calibrations are stored with the result too, not just on the type: a saved measurement
        // that cannot say which fixture calibration produced it is not reproducible.
        string paramsJson = AppJson.Serialize(
            new ImpedanceParameters(
                request.Method.ToString(),
                request.Stimulus.ToString(),
                request.ReferenceOhms,
                request.RightChannelIsReference,
                request.FrequencySpanHz,
                request.ResolutionMultiplier,
                request.ChirpStartHz,
                request.LevelValue,
                request.LevelUnit.ToString(),
                request.SmoothingDenominator,
                request.AverageCount,
                request.CableMode.ToString(),
                request.FixedCableOhms,
                request.FixedCableMillihenry,
                // Named from here on: this record has a run of defaulted parameters, and a positional
                // call silently shifts every one of them the next time a field is inserted.
                CalibrationLevelValue: request.CalibrationLevelValue,
                AnalyzerInputOhms: request.AnalyzerInputOhms,
                ApplySweepGate: request.ApplySweepGate,
                OpenCal: request.OpenCal,
                ShortCal: request.ShortCal,
                GeneratorAmpDbv: status.GeneratorAmpDbv,
                CalibrationStimulus: request.CalibrationStimulus.ToString(),
                StartFreqHz: request.StartFreqHz,
                EndFreqHz: request.EndFreqHz,
                StepsPerOctave: request.StepsPerOctave,
                AdaptiveResolution: request.AdaptiveResolution,
                CaptureDelayMs: session.LastAppliedCaptureDelayMs,
                Microphones: MicrophonesStamp, ExternalGainLeftDb: session.ExternalGainLeftDb, ExternalGainRightDb: session.ExternalGainRightDb,
                ProgrammableLoadKind: LoadKindStamp, ProgrammableLoadOhms: LoadOhmsStamp, OutputBalanced: session.OutputBalancedStamp,
                ChartAnnotations: annotations,
                GeneratorSampleRateHz: request.GeneratorSampleRateHz == 0 ? null : request.GeneratorSampleRateHz,
                Warning: string.IsNullOrWhiteSpace(status.Warning) ? null : status.Warning)
            {
                // The init-only member the record already had, and the save never set: a noise
                // curve below its cut-off is the stimulus's own roll-off, so a result has to say
                // where it was. Null for a run that played no noise.
                NoiseCutoffHz = request.IsNoise ? request.NoiseCutoffHz : null,
                FftSizeMin = request.IsStepped ? ImpedanceRunner.BuildSteps(request).Min(s => s.FftSize) : null,
                FftSizeMax = request.IsStepped ? ImpedanceRunner.BuildSteps(request).Max(s => s.FftSize) : null,
            },
            SerializerOptions);

        var info = session.Info;
        var saveRequest = new ResponseSaveRequest(
            measurementTypeId, name, notes,
            paramsJson,
            info?.ProductName, info?.SerialNumber, info?.FirmwareVersion, info?.IsSimulated ?? false,
            request.SampleRateHz, request.FftSize,
            Channels: 2,
            session.InputRangeDbv, session.OutputRangeDbv,
            [.. status.Traces.Select(ToImpedanceTraceInput)]);

        return await measurementRepository.SaveResponseResultAsync(saveRequest, ct);
    }

    /// <summary>
    /// An impedance curve as a <c>response_trace</c> row.
    ///
    /// <para>The two bandwidth blocks are written as zeros: -1 dB and -3 dB corners are a response
    /// concept and mean nothing on an impedance curve, but the columns are NOT NULL. Nothing reads
    /// them back for these rows — the reader branches on <c>kind</c> — and the peak, which for an
    /// impedance <i>is</i> meaningful, is the resonance.</para>
    /// </summary>
    private static ResponseTraceInput ToImpedanceTraceInput(ImpedanceTrace trace) =>
        ToImpedanceTraceInput(trace, ImpedanceTraceKindName(trace.Kind));

    /// <param name="kindName">The stored kind — the trace's own for an impedance result, <see cref="ResponseTraceKind.OutputImpedance"/> for a Zout curve, which is an impedance trace on the wire.</param>
    /// <remarks>
    /// <c>internal</c> for the same reason <see cref="ToTraceInput"/> is: the simulation import
    /// builds its own traces and has to store them in exactly the shape a measured one is stored
    /// in, and a second converter is a second place for the zeroed bandwidth blocks to drift.
    /// </remarks>
    internal static ResponseTraceInput ToImpedanceTraceInput(ImpedanceTrace trace, string kindName) =>
        new(
            kindName,
            trace.StartFreqHz,
            trace.EndFreqHz,
            trace.PeakDbOhms,
            trace.PeakFreqHz,
            new ResponseBandwidth(0.0, 0.0, false, false),
            new ResponseBandwidth(0.0, 0.0, false, false),
            trace.FreqHz,
            trace.MagnitudeMinDbOhms,
            trace.MagnitudeMaxDbOhms,
            trace.PhaseDeg,
            trace.Coherence);

    private static string ImpedanceTraceKindName(ImpedanceTraceKind kind) => kind switch
    {
        ImpedanceTraceKind.Impedance => ResponseTraceKind.Impedance,
        ImpedanceTraceKind.OpenCal => ResponseTraceKind.ImpedanceOpen,
        ImpedanceTraceKind.ShortCal => ResponseTraceKind.ImpedanceShort,
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, "Unknown impedance trace kind."),
    };

    internal static ResponseTraceInput ToTraceInput(FrequencyResponseTrace trace) =>
        new(
            TraceKindName(trace.Kind),
            trace.StartFreqHz,
            trace.EndFreqHz,
            trace.PeakDb,
            trace.PeakFreqHz,
            new ResponseBandwidth(trace.OneDb.LowerHz, trace.OneDb.UpperHz, trace.OneDb.LowerClamped, trace.OneDb.UpperClamped),
            new ResponseBandwidth(trace.ThreeDb.LowerHz, trace.ThreeDb.UpperHz, trace.ThreeDb.LowerClamped, trace.ThreeDb.UpperClamped),
            trace.FreqHz,
            trace.MagnitudeMinDb,
            trace.MagnitudeMaxDb,
            trace.PhaseDeg,
            trace.Coherence,
            trace.ReferenceDb,
            trace.ReferenceMode.ToString(),
            trace.GroupDelayS,
            trace.PhaseDelayS);

    internal static string TraceKindName(FrequencyResponseTraceKind kind) => kind switch
    {
        FrequencyResponseTraceKind.Left => ResponseTraceKind.Left,
        FrequencyResponseTraceKind.Right => ResponseTraceKind.Right,
        FrequencyResponseTraceKind.Gain => ResponseTraceKind.Gain,
        FrequencyResponseTraceKind.CrosstalkLeftToRight => ResponseTraceKind.CrosstalkLeftToRight,
        FrequencyResponseTraceKind.CrosstalkRightToLeft => ResponseTraceKind.CrosstalkRightToLeft,
        FrequencyResponseTraceKind.GainLoad1 => ResponseTraceKind.GainLoad1,
        FrequencyResponseTraceKind.GainLoad2 => ResponseTraceKind.GainLoad2,
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, "Unknown response trace kind."),
    };

    /// <summary>
    /// One frequency's preview traces, per channel and kind (FFT/scope) -- absent entirely for a
    /// point whose channel never captured one (the sweep runner always turns capture on, so in
    /// practice this only happens for a sweep saved before this feature existed... except there is
    /// no such sweep, since it isn't re-run from old state; kept defensive rather than assumed).
    /// </summary>
    /// <remarks><c>internal</c> for the reason <see cref="BuildSweepMetrics"/> is.</remarks>
    internal static List<CapturePreviewInput> BuildSweepPreviews(IEnumerable<ThdSweepPoint> pointsAtOneFrequency)
    {
        var previews = new List<CapturePreviewInput>();
        foreach (var point in pointsAtOneFrequency)
        {
            if (point.PreviewFft is { } fft)
                previews.Add(new CapturePreviewInput(point.Channel, CapturePreviewKind.Fft, fft.X, fft.Min, fft.Max));
            if (point.PreviewScope is { } scope)
                previews.Add(new CapturePreviewInput(point.Channel, CapturePreviewKind.Scope, scope.X, scope.Min, scope.Max));
        }

        // capture_preview is UNIQUE on (capture_id, channel, kind), so two points on one channel at
        // the same frequency reach SQLite as a raw constraint violation -- a 500 with a stack trace,
        // long after the sweep that caused it, naming nothing the user could act on. The grouping in
        // SaveSweepAsync is what should make this impossible (one point per channel per frequency),
        // so reaching here means the sweep runner produced something it should not have; say which
        // point, rather than letting the database phrase it.
        var duplicate = previews
            .GroupBy(p => (p.Channel, p.Kind))
            .FirstOrDefault(g => g.Count() > 1);

        if (duplicate is not null)
        {
            var first = pointsAtOneFrequency.FirstOrDefault();
            double freqHz = first?.FreqHz ?? double.NaN;
            double genDbv = first?.GeneratorDbv ?? double.NaN;
            throw new InvalidOperationException(
                $"The sweep produced {duplicate.Count()} '{duplicate.Key.Kind}' previews for channel " +
                $"{duplicate.Key.Channel} at {freqHz:0.###} Hz / {genDbv:0.##} dBV, but a sweep point may only be " +
                "measured once per channel. Re-run the sweep before saving; if this repeats, restart the app and report it.");
        }

        return previews;
    }

    /// <summary>
    /// One frequency's metrics, per channel. Names follow the same convention
    /// <see cref="SaveAsync"/> uses (<c>thd_percent</c>, <c>h{n}_dbc</c>, ...) so the metric index
    /// and the CSV exporter treat a sweep point exactly like a spectrum capture.
    /// </summary>
    /// <remarks><c>internal</c> so the stepped-simulation import stores its points in exactly this shape — see <c>SweepCaptureSupport.PointFromMeters</c>.</remarks>
    internal static List<MeasurementMetric> BuildSweepMetrics(IEnumerable<ThdSweepPoint> pointsAtOneFrequency)
    {
        var metrics = new List<MeasurementMetric>();
        foreach (var point in pointsAtOneFrequency)
        {
            int ch = point.Channel;
            metrics.Add(new MeasurementMetric(ch, "fundamental_hz", point.FreqHz, "Hz"));
            metrics.Add(new MeasurementMetric(ch, "fundamental_dbv", point.FundamentalDbv, "dBV"));
            metrics.Add(new MeasurementMetric(ch, "gain_db", point.GainDb, "dB"));
            metrics.Add(new MeasurementMetric(ch, "power_watt", point.PowerWatt, "W"));
            metrics.Add(new MeasurementMetric(ch, "thd_percent", point.ThdPercent, "%"));
            metrics.Add(new MeasurementMetric(ch, "thd_n_percent", point.ThdNPercent, "%"));
            metrics.Add(new MeasurementMetric(ch, "snr_db", point.SnrDb, "dB"));
            metrics.Add(new MeasurementMetric(ch, "d6plus_percent", point.D6PlusPercent, "%"));
            metrics.Add(new MeasurementMetric(ch, "noise_percent", point.NoisePercent, "%"));

            // The level this point was played at. Constant across a frequency sweep and the x axis of
            // an amplitude one -- and, being written by every sweep, also what tells the two apart
            // when a stored sweep is read back without its params_json (CsvExporter.ExportSweep,
            // MeasurementRepository.SelectHeadlineCapture both key off it varying).
            metrics.Add(new MeasurementMetric(ch, "generator_dbv", point.GeneratorDbv, "dBV"));
            metrics.Add(new MeasurementMetric(ch, "generator_volt", Math.Pow(10.0, point.GeneratorDbv / 20.0), "V"));

            for (int i = 0; i < point.HarmonicPercent.Count; i++)
                metrics.Add(new MeasurementMetric(ch, $"h{i + 2}_percent", point.HarmonicPercent[i], "%"));

            // The frequency-normalized figures, written only where they exist: a conventional sweep
            // has none, and a normalized one has none at the points near the top of its extended
            // grid. Absent, not 0 -- the same reasoning as the short harmonic list above, since a 0
            // reads back as a real -inf dBc point.
            if (point.NormalizedThdPercent is { } nThd)
                metrics.Add(new MeasurementMetric(ch, "nthd_percent", nThd, "%"));
            if (point.NormalizedD6PlusPercent is { } nD6Plus)
                metrics.Add(new MeasurementMetric(ch, "nd6plus_percent", nD6Plus, "%"));
            if (point.NormalizedHarmonicPercent is { } normalized)
            {
                for (int i = 0; i < normalized.Count; i++)
                {
                    if (normalized[i] is { } value)
                        metrics.Add(new MeasurementMetric(ch, $"nh{i + 2}_percent", value, "%"));
                }
            }

            // Only when something was wrong: an absent row is a clean point, which is every point a
            // sweep saved before the check existed, too.
            if (point.Suspect != SweepSuspect.None)
                metrics.Add(new MeasurementMetric(ch, SuspectMetric, point.Suspect, "flags"));

            if (point.NoiseBands is { } bands)
                metrics.AddRange(NoiseBandMetrics(ch, bands));
            if (point.InputRangeDbv is { } rangeDbv)
                metrics.Add(new MeasurementMetric(ch, "input_range_dbv", rangeDbv, "dBV"));
        }

        return metrics;
    }

    /// <summary>
    /// An amplitude-sweep point's one-third-octave noise (see <see cref="ThirdOctaveNoise"/>): the
    /// window's ENBW once, then each band's level and the bins it was read from, indexed by its place
    /// in <see cref="ThirdOctaveNoise.CentresHz"/>. A band with no level writes neither row, so it
    /// reads back absent rather than as a level of 0 dBV.
    /// </summary>
    internal static IEnumerable<MeasurementMetric> NoiseBandMetrics(int channel, NoiseBands bands)
    {
        yield return new MeasurementMetric(channel, "nb_enbw_bins", bands.EnbwBins, "bins");
        for (int i = 0; i < bands.Dbv.Count; i++)
        {
            if (bands.Dbv[i] is not { } dbv)
                continue;
            yield return new MeasurementMetric(channel, $"nb{i}_dbv", dbv, "dBV");
            yield return new MeasurementMetric(channel, $"nb{i}_bins", bands.Bins[i], "bins");
        }
    }

    /// <summary>
    /// The metric row a flagged sweep point carries -- <see cref="SweepSuspect"/> bits as a number.
    /// Written only when non-zero; the CSV and the client read it by this name.
    /// </summary>
    public const string SuspectMetric = "suspect";

    /// <summary>
    /// Loads a measurement-type's configured parameters for the UI to stage — touches nothing on
    /// the device. Not even <see cref="DeviceSessionService.SetInputRangeAsync"/>: on real hardware
    /// that steps the attenuator relay, which is audible the instant a measurement is selected, not
    /// just when the generator plays. <see cref="spectrumPipeline"/>'s options are the one exception,
    /// since those are pure software state with no device I/O at all. Everything else — ranges,
    /// auto-range, generator, acquisition — is returned here and only actually applied once the user
    /// presses Run (see AcquisitionPanel.vue's run/stop and App.vue's runMeasurement).
    /// Throws <see cref="KeyNotFoundException"/> if the type doesn't exist.
    /// </summary>
    /// <summary>
    /// The metric rows one channel's intermodulation result becomes: the headline figure, both
    /// tones, the two level conventions, each order's figure and every product (frequency, level,
    /// dBc and its (m, n) combination). Method and max order are in params_json, not repeated here.
    /// Shared by the FFT save and the IMD sweep so a stored FFT capture and a stored sweep point
    /// spell the same names.
    /// </summary>
    internal static IEnumerable<MeasurementMetric> IntermodulationMetrics(int channel, IntermodulationResult imd)
    {
        yield return new MeasurementMetric(channel, "imd_percent", imd.ImdPercent, "%");
        yield return new MeasurementMetric(channel, "imd_db", imd.ImdDb, "dB");
        yield return new MeasurementMetric(channel, "imd_tone_low_hz", imd.ToneLowFreqHz, "Hz");
        yield return new MeasurementMetric(channel, "imd_tone_high_hz", imd.ToneHighFreqHz, "Hz");
        yield return new MeasurementMetric(channel, "imd_tone_low_dbv", imd.ToneLowDbv, "dBV");
        yield return new MeasurementMetric(channel, "imd_tone_high_dbv", imd.ToneHighDbv, "dBV");
        yield return new MeasurementMetric(channel, "imd_sine_equivalent_dbv", imd.SineEquivalentDbv, "dBV");
        yield return new MeasurementMetric(channel, "imd_combined_rms_dbv", imd.CombinedRmsDbv, "dBV");
        yield return new MeasurementMetric(channel, "imd_reference_dbv", imd.ReferenceDbv, "dBV");

        foreach (var (order, ratio) in imd.PerOrder)
            yield return new MeasurementMetric(channel, $"im{order}_percent", ratio * 100.0, "%");

        for (int i = 0; i < imd.Products.Count; i++)
        {
            var product = imd.Products[i];
            yield return new MeasurementMetric(channel, $"imd_p{i}_hz", product.FrequencyHz, "Hz");
            yield return new MeasurementMetric(channel, $"imd_p{i}_dbv", product.AmplitudeDbv, "dBV");
            yield return new MeasurementMetric(channel, $"imd_p{i}_dbc", product.Dbc, "dBc");
            yield return new MeasurementMetric(channel, $"imd_p{i}_order", product.Order, null);
            yield return new MeasurementMetric(channel, $"imd_p{i}_m", product.M, null);
            yield return new MeasurementMetric(channel, $"imd_p{i}_n", product.N, null);
        }
    }

    /// <summary>
    /// The multitone figures as metric rows: the total, the comb, every tone (<c>mt_t{i}_*</c>) and
    /// every <em>resolved</em> gap (<c>mt_b{i}_*</c>, i = the index of the tone at its lower edge).
    /// Unresolved gaps get no rows -- their figures are minus infinity, which the metrics dictionary
    /// could not serialize (a NaN or an infinity truncates the whole response, see
    /// <c>ImpedanceStatusJsonTests</c>) -- and the client reads a gap with no rows as unresolved.
    /// </summary>
    internal static IEnumerable<MeasurementMetric> MultitoneMetrics(int channel, MultitoneResult multitone)
    {
        yield return new MeasurementMetric(channel, "tdn_percent", multitone.TdnPercent, "%");
        yield return new MeasurementMetric(channel, "tdn_db", multitone.TdnDb, "dB");
        yield return new MeasurementMetric(channel, "mt_comb_dbv", multitone.CombDbv, "dBV");
        yield return new MeasurementMetric(channel, "mt_tone_count", multitone.Tones.Count, null);
        yield return new MeasurementMetric(channel, "mt_band_count", multitone.Bands.Count, null);
        yield return new MeasurementMetric(channel, "mt_resolved_bands", multitone.ResolvedBands, null);

        for (int i = 0; i < multitone.Tones.Count; i++)
        {
            var tone = multitone.Tones[i];
            yield return new MeasurementMetric(channel, $"mt_t{i}_hz", tone.FreqHz, "Hz");
            yield return new MeasurementMetric(channel, $"mt_t{i}_dbv", tone.AmplitudeDbv, "dBV");
        }

        for (int i = 0; i < multitone.Bands.Count; i++)
        {
            var band = multitone.Bands[i];
            if (!band.Resolved)
                continue;
            yield return new MeasurementMetric(channel, $"mt_b{i}_hz", band.HighestFreqHz, "Hz");
            yield return new MeasurementMetric(channel, $"mt_b{i}_dbv", band.HighestDbv, "dBV");
            yield return new MeasurementMetric(channel, $"mt_b{i}_dbr", band.HighestDbr, "dBr");
            yield return new MeasurementMetric(channel, $"mt_b{i}_dn_dbr", band.DnDbr, "dBr");
        }
    }

    public async Task<MeasurementTypeAppliedResponse> ApplyAsync(long measurementTypeId, CancellationToken ct)
    {
        var type = await projectRepository.GetTypeAsync(measurementTypeId, ct)
            ?? throw new KeyNotFoundException($"Measurement type {measurementTypeId} not found.");

        // A sweep or response type's params_json is its own record, not an FftSpectrumParameters,
        // and none of it belongs on the spectrum pipeline either -- each runner applies its own
        // analysis settings when it starts, and the config panel owns the rest. So this hands back
        // the live device state and touches nothing.
        //
        // Deliberately the broad predicate rather than IsSweepKind: deserializing another kind's
        // JSON as an FftSpectrumParameters does not throw, it yields an object full of nulls, and
        // the first read of one is a NullReferenceException 500 when the type is merely *selected*.
        // That is what a response type did before this line was widened.
        if (HasNoLiveConfiguration(type.Kind))
            return ToAppliedResponse(BuildParameters());

        var parameters = DeserializeFftParameters(type.ParamsJson, out var droppedFilterKinds)
            ?? throw new InvalidOperationException($"Measurement type {measurementTypeId} has no usable parameters.");

        // An FFT params_json that is not a whole configuration is not applied at all. Deserializing
        // a partial document does not fail: a missing generator is null and a missing harmonic count
        // or band is 0, and those zeros used to go straight onto the pipeline before the null was
        // even reached -- so the type 500'd on selection *and* left every sweep run afterwards
        // measuring THD with zero harmonics (the sweep runners inherit HarmonicCount and the band
        // from the live options), which read as "no data" on two screens at once. Nothing but this
        // method ever writes those fields, and no endpoint accepts a zero for them, so a zero is a
        // document that was never complete, not a setting. The live state is handed back instead,
        // and the stored document is rewritten from it there and then -- keeping only the chart
        // preferences it did hold -- so the type is whole again for its next selection rather than
        // only once the user happens to change something.
        if (!IsCompleteFftConfiguration(parameters))
        {
            await projectRepository.UpdateTypeAsync(
                type.Id, type.Name, type.Notes, HealedFftParamsJson(type.ParamsJson), ct);
            return ToAppliedResponse(BuildParameters());
        }

        spectrumPipeline.Options = spectrumPipeline.Options with
        {
            // Applied like the weighting and the residual, rather than merely reported: the chain
            // is what the next capture will be measured through, so selecting a measurement has to
            // put its own back in the pipeline. A row that stores none clears it, which is what
            // makes switching to an unfiltered measurement unfilter the analyzer.
            InputFilter = parameters.AnalysisFilter,
            FftSize = parameters.FftSize,
            Window = parameters.Window,
            Averaging = parameters.Averaging,
            AverageCount = parameters.AverageCount,
            MeasurementLoFreqHz = parameters.MeasurementLoFreqHz,
            MeasurementHiFreqHz = parameters.MeasurementHiFreqHz,
            NotchOctaves = parameters.NotchOctaves,
            HarmonicCount = parameters.HarmonicCount,
            FundamentalMinSearchHz = parameters.FundamentalMinSearchHz,
            OtherPeaksCount = parameters.OtherPeaksCount,
            ProcessLeft = parameters.ProcessLeft,
            ProcessRight = parameters.ProcessRight,
            // Rebuilt from the stored fields, or cleared: a type without IMD must not inherit the
            // previous type's spec, or its single 1 kHz tone reads the noise floor as IMD.
            Intermodulation = IntermodulationSpecOf(parameters),
            // Same rule: a type saved without a weighting (or by a build that had none) is
            // unweighted, not "whatever the last type left behind".
            Weighting = WeightingSpecOf(parameters),
            // And the same rule again: a measurement that did not ask for the hum to be excluded
            // does not inherit the previous one's notch. The frequency is the *bench's* rather than
            // the stored one -- a project file that arrived from a 60 Hz bench is re-measured on
            // whatever grid this bench is on, which is the whole reason that half is configuration.
            MainsExclusion = parameters.MainsExcluded == true
                ? new MainsExclusionSpec(true, mainsFrequency?.Hz ?? MainsExclusionSpec.DefaultFrequencyHz)
                : null,
            // The Ripple tab's lines, at the bench's grid like the notch above.
            MainsLinesHz = mainsFrequency?.Hz ?? MainsExclusionSpec.DefaultFrequencyHz,
            ScopeResidual = parameters.ScopeResidual ?? false,
        };

        // What was left out of the chains, for the rail's red line -- the client never sees those
        // blocks, so it cannot work the names out for itself.
        return ToAppliedResponse(parameters) with
        {
            DroppedFilterKinds = droppedFilterKinds.Count > 0 ? droppedFilterKinds : null,
        };
    }

    /// <summary>
    /// The IMD template name a saved FFT result records: null without a spec, the owning type's
    /// stored name when that type's pair is the pair that was measured, "Custom" otherwise (a pair
    /// typed by hand, or the tones edited since the type was saved).
    /// </summary>
    /// <summary>The type's stored FFT parameters, or null for a missing type, another kind, or unreadable JSON.</summary>
    private async Task<FftSpectrumParameters?> ReadStoredTypeParametersAsync(long measurementTypeId, CancellationToken ct)
    {
        var type = await projectRepository.GetTypeAsync(measurementTypeId, ct);
        if (type is null || HasNoLiveConfiguration(type.Kind) || IsSweepKind(type.Kind))
            return null;
        try
        {
            return DeserializeFftParameters(type.ParamsJson, out _);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// What the programmable load was doing, for a result's <c>params_json</c>: its kind's name and
    /// the ohms it was presenting.
    ///
    /// <para>(null, null) for a bench with no load selected, which is the overwhelming majority —
    /// and the reason the kind is recorded beside the ohms rather than the ohms alone. "No load on
    /// this bench" and "a load whose relays have not been read back" are different facts, and a
    /// single null field could not tell them apart.</para>
    ///
    /// <para>Reads <see cref="LoadSessionService.StatusSnapshot"/>, which touches no hardware: a
    /// save must never be the thing that goes to an instrument.</para>
    ///
    /// <para>The two properties below read it separately, one per named argument, which keeps each
    /// of the ten save sites to a single line — the thing that makes them reviewable as one diff.
    /// Safe because the snapshot only moves when someone presses a load control, and a save is
    /// itself a separate press.</para>
    /// </summary>
    private (string? Kind, int? Ohms) LoadStamp()
    {
        var snapshot = load?.StatusSnapshot;
        return snapshot is null || snapshot.Kind == ProgrammableLoadKind.None
            ? (null, null)
            : (snapshot.Kind.ToString(), snapshot.ImpedanceOhms);
    }

    private string? LoadKindStamp => LoadStamp().Kind;

    /// <summary>
    /// The microphones in force now, for a runner's result. Read at save time, like the external
    /// gain beside it: the assignment is refused while a run is going, so what is in force when a
    /// result is saved is what it was measured through unless it was changed between the end of the
    /// run and the save -- the compromise the external gain already makes. The FFT capture reads its
    /// snapshot's stamp instead and has no such gap.
    /// </summary>
    /// <summary>
    /// The microphone an FFT capture was corrected through, with the sensitivity the library holds
    /// for it now. The capture's stamp decides <i>which</i> microphone -- its curve is in the stored
    /// spectrum -- but the sensitivity is a declared scalar applied nowhere in the pipeline, so an
    /// edit to it alone changes no correction, re-analyses nothing and leaves the stamp holding the
    /// old figure. The dB SPL axis converts the live trace with the library's figure, so a save that
    /// recorded the stamp's would draw 6 dB away from the screen it was saved from after the
    /// sensitivity was doubled -- measured. Same name in force on that input: today's sensitivity.
    /// Anything else (reassigned since, switched off): the stamp as it was.
    /// </summary>
    private MicrophoneEntry? CapturedMicrophone(MicrophoneEntry? stamped, int channel)
    {
        if (stamped is null)
            return null;
        var now = microphones?.ActiveEntryFor(channel);
        return now is not null && string.Equals(now.Name, stamped.Name, StringComparison.OrdinalIgnoreCase)
            ? stamped with { SensitivityMvPerPa = now.SensitivityMvPerPa }
            : stamped;
    }

    private MicrophoneProvenance? MicrophonesStamp =>
        MicrophoneProvenance.Of(microphones?.ActiveEntryFor(0), microphones?.ActiveEntryFor(1));

    private int? LoadOhmsStamp => LoadStamp().Ohms;

    private async Task<string?> ResolveImdPresetNameAsync(long measurementTypeId, FftSpectrumParameters parameters, CancellationToken ct)
    {
        if (parameters.ImdToneLowHz is not { } low || parameters.ImdToneHighHz is not { } high)
            return null;

        var type = await projectRepository.GetTypeAsync(measurementTypeId, ct);
        if (type is null || HasNoLiveConfiguration(type.Kind))
            return "Custom";

        FftSpectrumParameters? stored;
        try
        {
            stored = DeserializeFftParameters(type.ParamsJson, out _);
        }
        catch (JsonException)
        {
            return "Custom";
        }

        bool samePair = stored?.ImdToneLowHz is { } storedLow && stored.ImdToneHighHz is { } storedHigh
            && Math.Abs(storedLow - low) < 1e-6 && Math.Abs(storedHigh - high) < 1e-6;
        return samePair && !string.IsNullOrEmpty(stored!.ImdPreset) ? stored.ImdPreset : "Custom";
    }

    /// <summary>The stored weighting, or <see cref="WeightingSpec.None"/> when the row predates weighting or names an unknown standard.</summary>
    private static WeightingSpec WeightingSpecOf(FftSpectrumParameters parameters)
    {
        var standard = Enum.TryParse<WeightingStandard>(parameters.Weighting, ignoreCase: true, out var parsed)
            ? parsed
            : WeightingStandard.None;
        return new WeightingSpec(standard, parameters.WeightingUser1 ?? false, parameters.WeightingUser2 ?? false);
    }

    private static IntermodulationSpec? IntermodulationSpecOf(FftSpectrumParameters parameters)
    {
        if (parameters.ImdToneLowHz is not { } low || parameters.ImdToneHighHz is not { } high)
            return null;
        if (!Enum.TryParse<IntermodulationMethod>(parameters.ImdMethod, ignoreCase: true, out var method))
            return null;
        if (!(low > 0.0) || !(high > low))
            return null;

        return new IntermodulationSpec(low, high, method, parameters.ImdMaxOrder ?? IntermodulationPresets.DefaultMaxOrder(method), parameters.ImdMaxProductFreqHz);
    }

    /// <summary>
    /// Replaces a stored result's own annotations, whatever kind it is -- the Edit measurement
    /// dialog's list, which is the only way to reach them once a result is saved (nothing puts a
    /// stored result back on a chart).
    /// </summary>
    /// <remarks>
    /// <para><b>Splices a <see cref="JsonNode"/> rather than deserializing and re-serializing</b>,
    /// and that is the load-bearing part: a result's <c>params_json</c> is the record of a run,
    /// possibly written by another build, and a round trip through today's
    /// <see cref="FftSpectrumParameters"/> would silently drop every field this build does not know
    /// and rewrite every null -- i.e. it would change what the result says it measured in order to
    /// add a note about it. Same technique and same reason as <see cref="HealedFftParamsJson"/>.</para>
    ///
    /// <para>Every kind, since annotations left the FFT screen. This method never did anything
    /// FFT-specific -- it splices one field into one document -- so opening it up was deleting the
    /// guard that used to refuse the other kinds, and nothing else. A document that will not parse
    /// is still refused, never replaced.</para>
    /// </remarks>
    /// <exception cref="KeyNotFoundException">No such result, or it is in the trash.</exception>
    /// <exception cref="InvalidOperationException">The result's stored parameters cannot be read.</exception>
    public async Task SetResultAnnotationsAsync(
        long resultId,
        IReadOnlyList<JsonElement> annotations,
        CancellationToken ct)
    {
        var detail = await measurementRepository.GetResultAsync(resultId, ct)
            ?? throw new KeyNotFoundException($"There is no measurement result {resultId}.");

        JsonObject? stored;
        try
        {
            stored = JsonNode.Parse(detail.ParamsJson) as JsonObject;
        }
        catch (JsonException)
        {
            stored = null;
        }
        if (stored is null)
            throw new InvalidOperationException("This result's stored parameters cannot be read.");

        stored["chartAnnotations"] = AppJson.SerializeToNode(annotations, SerializerOptions);
        await measurementRepository.UpdateResultParamsJsonAsync(resultId, stored.ToJsonString(SerializerOptions), ct);
    }

    /// <summary>
    /// Whether a stored FFT record holds everything <see cref="ApplyAsync"/> pushes onto the
    /// pipeline and the device. Public so a test can pin the signature of a document that was
    /// written incomplete: no generator, no harmonics, an empty band.
    /// </summary>
    public static bool IsCompleteFftConfiguration(FftSpectrumParameters parameters) =>
        parameters.Generator is { Left: not null, Right: not null }
        && parameters.FftSize > 0
        && parameters.SampleRateHz > 0
        && parameters.HarmonicCount > 0
        && parameters.MeasurementLoFreqHz >= 0
        && parameters.MeasurementHiFreqHz > parameters.MeasurementLoFreqHz;

    /// <summary>
    /// The live state as a whole FFT document, with whatever <c>chart*</c> preferences the
    /// incomplete <paramref name="storedJson"/> did carry laid over it: those describe how the
    /// screen was being looked at and were never the broken part.
    /// </summary>
    internal string HealedFftParamsJson(string storedJson)
    {
        var healed = JsonNode.Parse(BuildCurrentParametersJson())!.AsObject();
        JsonObject? stored;
        try
        {
            stored = JsonNode.Parse(storedJson) as JsonObject;
        }
        catch (JsonException)
        {
            stored = null;
        }

        if (stored is not null)
        {
            foreach (var (key, value) in stored)
            {
                if (key.StartsWith("chart", StringComparison.OrdinalIgnoreCase))
                    healed[key] = value?.DeepClone();
            }
        }

        return healed.ToJsonString(SerializerOptions);
    }

    private static MeasurementTypeAppliedResponse ToAppliedResponse(FftSpectrumParameters parameters) =>
        new(
            DeviceSessionService.ToResponse(parameters.Generator.Left),
            DeviceSessionService.ToResponse(parameters.Generator.Right),
            parameters.Generator.SnapToBin,
            parameters.SampleRateHz,
            parameters.ChannelCount,
            parameters.BlockFrameCount,
            parameters.InputRangeDbv,
            parameters.OutputRangeDbv,
            parameters.AutoRangeEnabled,
            parameters.SelectedMetrics,
            parameters.ScopePeriods,
            parameters.ChartYTopDbv,
            parameters.ChartYBottomDbv,
            parameters.ChartXFromHz,
            parameters.ChartXToHz,
            parameters.ChartThickLines,
            parameters.ChartShowDataPoints,
            parameters.ChartShowMinMax,
            parameters.ChartShowPeakHold,
            parameters.ChartAutofitOnDone,
            parameters.ChartShowSpectrogram,
            parameters.ChartShowOscilloscope,
            parameters.ChartShowHarmonics,
            parameters.ChartShowOtherPeaks,
            parameters.ImdPreset,
            parameters.ImdMethod,
            parameters.ImdMaxOrder,
            parameters.Weighting,
            parameters.WeightingUser1,
            parameters.WeightingUser2,
            parameters.DutGainDb,
            parameters.ChartUnit,
            parameters.ChartShowWeightingCurve,
            parameters.ScopeResidual,
            parameters.GeneratorLevelUnit,
            parameters.ChartShowFftTrace,
            parameters.ChartShowMean,
            parameters.ChartShowHarmonicMarkers,
            parameters.ChartHarmonicsSort,
            parameters.ChartOtherPeaksSort,
            parameters.ChartHarmonicMarkerUnit,
            parameters.LoadOhms,
            parameters.ChartAnnotations,
            parameters.GeneratorFilter,
            parameters.AnalysisFilter,
            parameters.MainsExcluded,
            parameters.MainsFrequencyHz,
            parameters.ImdAnalysisMode,
            parameters.ImdToneLowHz,
            parameters.ImdToneHighHz,
            parameters.ImdMaxProductFreqHz,
            parameters.PassthroughFilter,
            DroppedFilterKinds: null,
            parameters.LevelMode,
            parameters.LevelValue,
            parameters.LevelUnit,
            parameters.LevelByMode,
            parameters.SettledStimulusLevelDbv,
            parameters.SettledMeasuredDbv,
            parameters.SettledLevelReading,
            parameters.ChartShowRipple,
            parameters.ChartRippleSupplyChannel,
            parameters.ChartRippleDivider,
            parameters.ChartShowDynamicRange,
            parameters.ChartDynamicRangeFullScaleDbv,
            parameters.ChartHarmonicsUnit,
            parameters.ChartLineStyles,
            parameters.ChartShowMeters,
            parameters.ChartMeters,
            parameters.ChartShowGoniometer,
            parameters.ChartGoniometer);

    /// <summary>
    /// A type's stored FFT parameters, read so that a filter block of a kind this build does not
    /// know costs that block and not the measurement — see <see cref="StoredFilterChains"/>. Every
    /// reader of a stored FFT document goes through here.
    /// </summary>
    private FftSpectrumParameters? DeserializeFftParameters(string paramsJson, out IReadOnlyList<string> droppedFilterKinds)
    {
        string readable = StoredFilterChains.DropUnknownKinds(paramsJson, out droppedFilterKinds);
        return AppJson.Deserialize<FftSpectrumParameters>(readable, SerializerOptions);
    }

    /// <summary>
    /// The live pipeline/device state as an <see cref="FftSpectrumParameters"/> snapshot, optionally
    /// overridden by <paramref name="staged"/> for the generator/acquisition/range fields. Used for
    /// a save's as-run parameters (no override — a result is only saveable once stopped, at which
    /// point the device state IS the truth) and, via <see cref="BuildCurrentParametersJson"/>, to
    /// seed a newly-created or freshly-saved measurement-type — an empty <c>"{}"</c> default would
    /// fail to deserialize (every property is required), and the live device alone would miss
    /// whatever the Acquisition/Generator panels have staged but never pushed via Run.
    /// </summary>
    private FftSpectrumParameters BuildParameters(StagedMeasurementConfig? staged = null)
    {
        var options = spectrumPipeline.Options;
        var streamConfig = session.StreamConfig;

        double sampleRateHz = staged?.SampleRateHz ?? streamConfig?.SampleRateHz ?? 192000.0;
        int channelCount = staged?.ChannelCount ?? streamConfig?.ChannelCount ?? 2;
        double inputRangeDbv = staged?.InputRangeDbv ?? session.InputRangeDbv;
        bool? autoRangeEnabled = staged is not null ? staged.AutoRangeEnabled : session.AutoRangeEnabled;

        GeneratorConfig generator = session.EffectiveGeneratorConfig;
        if (staged is not null
            && GeneratorEndpoints.TryMapChannel(staged.GeneratorLeft, "Left", out var left, out _)
            && GeneratorEndpoints.TryMapChannel(staged.GeneratorRight, "Right", out var right, out _))
        {
            generator = new GeneratorConfig(left, right) { SnapToBin = staged.SnapToBin ?? true };
        }

        // The chains ride on the staged generator's own channels, so they are read from the same
        // place and by the same rule: what the client staged where it staged one, and what the
        // session is actually playing where it did not. An invalid chain is dropped rather than
        // refused, as an invalid channel above is -- this is a save, and a measurement the user has
        // merely selected must not fail to open because a setting it carries is one this build
        // cannot read.
        ChannelFilterSpec? generatorFilter = session.GeneratorFilter;
        if (staged is not null
            && GeneratorEndpoints.TryMapFilter(staged.GeneratorLeft.Filter, "Left", out var leftFilter, out _)
            && GeneratorEndpoints.TryMapFilter(staged.GeneratorRight.Filter, "Right", out var rightFilter, out _))
        {
            generatorFilter = leftFilter is null && rightFilter is null
                ? null
                : new ChannelFilterSpec(leftFilter, rightFilter);
        }

        // Whether the staged pair is the user's choice or a leftover. Under Auto the pair is
        // derived from the stimulus, so there is nothing of theirs to keep; under Manual it is the
        // whole of what they typed. See StagedMeasurementConfig.ImdToneLowHz.
        bool pinnedPair = string.Equals(staged?.ImdAnalysisMode, "Manual", StringComparison.OrdinalIgnoreCase);
        var imdSpec = options.Intermodulation;

        return new FftSpectrumParameters(
            options.FftSize, options.Window, options.Averaging, options.AverageCount,
            options.MeasurementLoFreqHz, options.MeasurementHiFreqHz, options.NotchOctaves,
            options.HarmonicCount, options.FundamentalMinSearchHz, options.OtherPeaksCount,
            options.ProcessLeft, options.ProcessRight,
            sampleRateHz, channelCount,
            streamConfig?.BlockFrameCount ?? DeviceSessionService.MinBlockFrameCount,
            inputRangeDbv, session.OutputRangeDbv, autoRangeEnabled,
            generator, staged?.SelectedMetrics, staged?.ScopePeriods,
            staged?.ChartYTopDbv, staged?.ChartYBottomDbv, staged?.ChartXFromHz, staged?.ChartXToHz,
            staged?.ChartThickLines, staged?.ChartShowDataPoints, staged?.ChartShowMinMax, staged?.ChartShowPeakHold,
            staged?.ChartAutofitOnDone,
            staged?.ChartShowSpectrogram, staged?.ChartShowOscilloscope, staged?.ChartShowHarmonics, staged?.ChartShowOtherPeaks)
        {
            // The spec itself is live pipeline state (the FFT screen pushes it through
            // spectrum-config the moment the stimulus changes), so it is read from the options like
            // FftSize -- and the staged half is the fallback for when there is no spec to read.
            //
            // <b>The template name is unconditional</b>, which it was not: a preset used to be
            // written only alongside a spec, on the reading that "no spec is no IMD, whatever was
            // staged". DIM breaks that reading, because a preset now owns a *stimulus* as well as
            // an analysis -- its six tones are still on screen when the analysis is cleared, so a
            // name dropped there loses the one word that says what they are. The rest follow the
            // same rule for the same reason: these are the controls the user set, and a figure that
            // survives only as long as the spec does is a setting that disappears when a dropdown
            // is touched.
            // The spec whole, or the staged block whole -- never field by field. A null
            // MaxProductFreqHz is a legitimate value *inside* a spec (no limit, so the measurement
            // band), so a per-field ?? would let the staged 30 kHz stand in for a spec that really
            // had none and record a limit the run never applied.
            ImdPreset = staged?.ImdPreset,
            ImdMethod = imdSpec is null ? staged?.ImdMethod : imdSpec.Method.ToString(),
            ImdMaxOrder = imdSpec is null ? staged?.ImdMaxOrder : imdSpec.MaxOrder,
            ImdToneLowHz = imdSpec is null ? (pinnedPair ? staged?.ImdToneLowHz : null) : imdSpec.ToneLowHz,
            ImdToneHighHz = imdSpec is null ? (pinnedPair ? staged?.ImdToneHighHz : null) : imdSpec.ToneHighHz,
            ImdMaxProductFreqHz = imdSpec is null ? (pinnedPair ? staged?.ImdMaxProductFreqHz : null) : imdSpec.MaxProductFreqHz,
            // Client-staged like the template name, and recorded whether or not a spec is in force:
            // the mode is the user's choice, and dropping it when the frequencies happen to be
            // half-typed would lose Manual on the next reopen.
            ImdAnalysisMode = staged?.ImdAnalysisMode,
            // Live pipeline state, like the IMD spec; the user tables' names come from the setting
            // so a result can say which file weighted it. Only recorded when the slot is in effect.
            Weighting = options.Weighting.Standard.ToString(),
            WeightingUser1 = options.Weighting.User1,
            WeightingUser2 = options.Weighting.User2,
            WeightingUser1Name = options.Weighting.User1 ? userWeighting?.Get(1)?.Name : null,
            WeightingUser2Name = options.Weighting.User2 ? userWeighting?.Get(2)?.Name : null,
            // Live pipeline state like the weighting above. The frequency is recorded whether or not
            // the exclusion is on, so a measurement saved with it switched off still says which grid
            // it would notch -- the bench setting may have moved by the time it is reopened.
            MainsExcluded = options.MainsExclusion?.Excluded ?? false,
            MainsFrequencyHz = options.MainsExclusion?.FrequencyHz,
            DutGainDb = staged?.DutGainDb,
            ChartUnit = staged?.ChartUnit,
            ChartShowWeightingCurve = staged?.ChartShowWeightingCurve,
            ChartShowFftTrace = staged?.ChartShowFftTrace,
            ChartShowMean = staged?.ChartShowMean,
            ChartShowHarmonicMarkers = staged?.ChartShowHarmonicMarkers,
            ChartHarmonicsSort = staged?.ChartHarmonicsSort,
            ChartOtherPeaksSort = staged?.ChartOtherPeaksSort,
            ChartHarmonicMarkerUnit = staged?.ChartHarmonicMarkerUnit,
            LoadOhms = staged?.LoadOhms,
            // Staged, not live: on this screen the level mode says what Set level was aiming at,
            // where what the device is playing is always plain dBV -- see FftSpectrumParameters.LevelMode.
            LevelMode = staged?.LevelMode,
            LevelValue = staged?.LevelValue,
            LevelUnit = staged?.LevelUnit,
            LevelByMode = staged?.LevelByMode,
            SettledStimulusLevelDbv = staged?.SettledStimulusLevelDbv,
            SettledMeasuredDbv = staged?.SettledMeasuredDbv,
            SettledLevelReading = staged?.SettledLevelReading,
            ChartShowRipple = staged?.ChartShowRipple,
            ChartRippleSupplyChannel = staged?.ChartRippleSupplyChannel,
            ChartRippleDivider = staged?.ChartRippleDivider,
            ChartShowDynamicRange = staged?.ChartShowDynamicRange,
            ChartDynamicRangeFullScaleDbv = staged?.ChartDynamicRangeFullScaleDbv,
            ChartHarmonicsUnit = staged?.ChartHarmonicsUnit,
            ChartLineStyles = staged?.ChartLineStyles,
            ChartShowMeters = staged?.ChartShowMeters,
            ChartMeters = staged?.ChartMeters,
            ChartShowGoniometer = staged?.ChartShowGoniometer,
            ChartGoniometer = staged?.ChartGoniometer,
            ChartAnnotations = staged?.ChartAnnotations,
            GeneratorLevelUnit = staged?.GeneratorLevelUnit,
            // Live pipeline state, like the IMD spec: the oscilloscope's Residual checkbox pushes
            // it through spectrum-config the moment it is toggled.
            ScopeResidual = options.ScopeResidual,
            GeneratorFilter = generatorFilter,
            // Live pipeline state, like the IMD spec and the weighting: the editor pushes it
            // through spectrum-config the moment a block changes, so what the capture was measured
            // through is read from the options rather than from anything the client staged.
            AnalysisFilter = options.InputFilter,
            // Live session state, like the analysis chain and for the same reason: the editor pushes
            // it through /api/generator the moment a block changes, so what the insert was really
            // playing through is read from the session rather than from anything the client staged.
            PassthroughFilter = session.PassthroughFilter,
        };
    }

    public string BuildCurrentParametersJson(StagedMeasurementConfig? staged = null) =>
        AppJson.Serialize(BuildParameters(staged), SerializerOptions);

    /// <summary>
    /// Same as <see cref="BuildCurrentParametersJson"/> with no staged config, except a brand-new
    /// type gets sensible defaults instead of cloning whatever the live session happens to be
    /// sitting on: the left channel is forced on when the generator is fully silent, and SnapToBin
    /// is always forced on.
    ///
    /// <para>The channel case: "fully silent" is the common case here — stopRun() disables both
    /// channels on every project/type switch (see deviceControl.ts), so by the time "+ New
    /// measurement" is pressed the live generator is silent regardless of what any previous type
    /// actually had configured — and a brand-new type needs something to Run rather than two
    /// disabled channels.</para>
    ///
    /// <para>Autofit-when-done used to be switched on here as well. It is not any more — see the
    /// body — and the two are not alike: a silent generator has nothing to Run, where a chart that
    /// does not refit itself simply stays where it was put.</para>
    ///
    /// <para>SnapToBin is unconditional rather than gated like the channel: unlike "silent", "off"
    /// has no fallback state to detect it against — <see cref="GeneratorConfig.SnapToBin"/> is a
    /// plain bool, so a session left with it off from an earlier experiment (or a type that was
    /// itself saved with it off, which is a legitimate choice for one measurement) would otherwise
    /// silently seed every subsequent "+ New measurement" the same way, off having crept in as the
    /// session's new normal instead of staying the deliberate exception it's meant to be.</para>
    ///
    /// <para>Deliberately not folded into <see cref="BuildParameters"/> itself: that method also
    /// backs the update-type endpoint's own blank-params fallback, which a bulk project save relies
    /// on to clone each dirty-but-not-currently-open type's live state verbatim (see
    /// ProjectsEndpoints.cs's PUT handler and useProjects.saveProject) — forcing either default
    /// there would silently rewrite those types' saved generator config.</para>
    /// </summary>
    public string BuildDefaultParametersJsonForNewType()
    {
        var parameters = BuildParameters();
        if (!parameters.Generator.Left.Enabled && !parameters.Generator.Right.Enabled)
            parameters = parameters with { Generator = parameters.Generator with { Left = parameters.Generator.Left with { Enabled = true } } };
        if (!parameters.Generator.SnapToBin)
            parameters = parameters with { Generator = parameters.Generator with { SnapToBin = true } };
        // "Autofit when measurement done" is deliberately *not* forced on here, and a stored type's
        // null already reads as off (useChartDisplay.ts). It was forced on for a new type until
        // 2026-10-17: a chart that refits itself the moment a run ends moves the window out from
        // under whoever set it, so it is now an opt-in on every kind, which is also the one answer
        // the six screens can all give (Joost's call).
        return AppJson.Serialize(parameters, SerializerOptions);
    }

    private static int ChannelIndex(StreamChannel channel) => channel == StreamChannel.Left ? 0 : 1;
}
