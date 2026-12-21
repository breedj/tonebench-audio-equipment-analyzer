using System.Text.Json.Serialization;
using Tonebench.App.Diagnostics;
using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Json;

/// <summary>
/// Source-generated JSON metadata for every request/response DTO the Minimal API surface and
/// <see cref="Tonebench.App.Services.MeasurementSaveService"/> (de)serialize.
///
/// Required because <c>-p:PublishTrimmed=true</c> disables System.Text.Json's reflection-based
/// fallback entirely (the "IsReflectionEnabledByDefault" feature switch the SDK flips off for
/// trimmed apps) — without this, <see cref="JsonSerializerOptions.TypeInfoResolverChain"/> ends up
/// empty at runtime and every request/response throws
/// <c>System.NotSupportedException: JsonTypeInfo metadata for type '...' was not provided by
/// TypeInfoResolver of type '[]'</c> the instant a route with a JSON body is hit — confirmed by
/// actually running the published trimmed win-x64 build (docs/tonebench-stack-spec.md §8's
/// packaging task explicitly called for testing the published artifact, not just the debug build,
/// for exactly this kind of trim breakage).
///
/// One root type per record here is enough — the source generator walks each type's full property
/// graph (nested records, arrays, dictionaries, enums) on its own. <c>UseStringEnumConverter</c>
/// replaces the old runtime <see cref="JsonStringEnumConverter"/> registration in Program.cs, which
/// itself needs reflection to construct a converter per enum type and would have the same problem.
/// </summary>
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, UseStringEnumConverter = true)]
[JsonSerializable(typeof(DiagnosticsEndpoints.DiagnosticsConfigRequest))]
[JsonSerializable(typeof(DiagnosticsEndpoints.DiagnosticsStatus))]
[JsonSerializable(typeof(AcquisitionStartRequest))]
[JsonSerializable(typeof(SpectrumRetentionOwnerRequest))]
[JsonSerializable(typeof(SpectrumRetentionOwnerResponse))]
[JsonSerializable(typeof(SpectrumConfigRequest))]
[JsonSerializable(typeof(WeightingCurveResponse))]
[JsonSerializable(typeof(SpectrumPipelineOptions))]
[JsonSerializable(typeof(DeviceStatusResponse))]
[JsonSerializable(typeof(DeviceRangesResponse))]
[JsonSerializable(typeof(DeviceKindRequest))]
[JsonSerializable(typeof(InputRangeRequest))]
[JsonSerializable(typeof(OutputRangeRequest))]
[JsonSerializable(typeof(RangingModeRequest))]
[JsonSerializable(typeof(AutoRangeStepDownDelayRequest))]
[JsonSerializable(typeof(SimulatedProfileRequest))]
[JsonSerializable(typeof(GeneratorRequest))]
[JsonSerializable(typeof(StimulusLevelStartRequest))]
[JsonSerializable(typeof(StimulusLevelResponse))]
[JsonSerializable(typeof(ImpulseKernelRequest))]
[JsonSerializable(typeof(ImpulseKernelResponse))]
[JsonSerializable(typeof(SaveMeasurementRequest))]
[JsonSerializable(typeof(UpdateMeasurementRequest))]
[JsonSerializable(typeof(SetMeasurementAnnotationsRequest))]
[JsonSerializable(typeof(MeasurementListResponse))]
[JsonSerializable(typeof(MeasurementDetailResponse))]
[JsonSerializable(typeof(MeasurementSpectrumResponse))]
[JsonSerializable(typeof(IdResponse))]
[JsonSerializable(typeof(ProjectResponse))]
[JsonSerializable(typeof(SaveMeasurementTypeRequest))]
[JsonSerializable(typeof(MeasurementTypeResponse))]
[JsonSerializable(typeof(IEnumerable<MeasurementTypeResponse>))]
[JsonSerializable(typeof(MeasurementTypeAppliedResponse))]
[JsonSerializable(typeof(MeasurementTypeResultCountResponse))]
[JsonSerializable(typeof(TrashListingResponse))]
[JsonSerializable(typeof(TrashTypeResponse))]
[JsonSerializable(typeof(TrashResultResponse))]
[JsonSerializable(typeof(TrashEmptiedResponse))]
[JsonSerializable(typeof(UpdateCheckResult))]

// Report an issue. The report's own JSON is written with Utf8JsonWriter rather than serialized --
// see IssueReportService.BuildJson -- so only the request and the two responses are here.
[JsonSerializable(typeof(IssueReportRequest))]
[JsonSerializable(typeof(IssueReportContents))]
[JsonSerializable(typeof(IssueReportResult))]
[JsonSerializable(typeof(ThdSweepStartRequest))]
[JsonSerializable(typeof(ThdLevelSweepStartRequest))]
[JsonSerializable(typeof(ThdSweepStarted))]
[JsonSerializable(typeof(ThdSweepStatus))]
[JsonSerializable(typeof(SaveSweepRequest))]
// The body of every POST .../owner — one record for all eight runners, see RunOwnerRequest.
[JsonSerializable(typeof(RunOwnerRequest))]
// And the body of POST /api/runs/forget, which names the measurements that have stopped existing.
[JsonSerializable(typeof(RunOwnersRequest))]
[JsonSerializable(typeof(ActiveRunResponse))]
[JsonSerializable(typeof(SweepOwnerResponse))]
[JsonSerializable(typeof(StoredSweepResponse))]
[JsonSerializable(typeof(ThdVsFrequencyParameters))]
[JsonSerializable(typeof(ThdAmplitudeSweepStartRequest))]
[JsonSerializable(typeof(ThdVsAmplitudeParameters))]
[JsonSerializable(typeof(ImdSweepStartRequest))]
[JsonSerializable(typeof(ImdSweepStarted))]
[JsonSerializable(typeof(ImdSweepStatus))]
[JsonSerializable(typeof(SaveImdSweepRequest))]
[JsonSerializable(typeof(ImdVsAmplitudeParameters))]
[JsonSerializable(typeof(FrequencyResponseStartRequest))]
[JsonSerializable(typeof(BandwidthReferenceRequest))]
[JsonSerializable(typeof(FrequencyResponseStarted))]
[JsonSerializable(typeof(FrequencyResponseStatus))]
[JsonSerializable(typeof(SaveFrequencyResponseRequest))]

// The impedance measurement. ImpedanceCalibration rides inside both the start request and the
// status, so it is reachable through them rather than registered on its own.
[JsonSerializable(typeof(ImpedanceStartRequest))]
[JsonSerializable(typeof(ImpedanceStarted))]
[JsonSerializable(typeof(ImpedanceStatus))]
[JsonSerializable(typeof(SaveImpedanceRequest))]
[JsonSerializable(typeof(ImpedanceFixtureConfig))]
[JsonSerializable(typeof(UiLayoutConfig))]
[JsonSerializable(typeof(RailPinsConfig))]
[JsonSerializable(typeof(ChartHeightConfig))]
[JsonSerializable(typeof(LineStylesConfig))]
[JsonSerializable(typeof(CaptureDelayConfig))]
[JsonSerializable(typeof(MainsFrequencyConfig))]
[JsonSerializable(typeof(TrashRetentionConfig))]
[JsonSerializable(typeof(ProjectBackupConfig))]
[JsonSerializable(typeof(ProjectBackupsResponse))]
[JsonSerializable(typeof(RestoreProjectBackupRequest))]
[JsonSerializable(typeof(ProjectBackupEntryResponse))]
[JsonSerializable(typeof(LastDirectoriesConfig))]
[JsonSerializable(typeof(LastDirectoryRequest))]
[JsonSerializable(typeof(ExternalGainConfig))]
[JsonSerializable(typeof(OutputConnectionConfig))]
[JsonSerializable(typeof(SoundCardConfig))]
[JsonSerializable(typeof(SoundCardGainConfig))]
[JsonSerializable(typeof(AnalyzerKindConfig))]
[JsonSerializable(typeof(SplitDeviceConfig))]
[JsonSerializable(typeof(Services.ClockDriftRequest))]
// All four /api/clock-drift routes answer with this, and it reached 0.10.1 unregistered, so
// every one of them was a 500 on a published build: the run itself started, finished and stored
// its figure, while the dialog saw nothing but "The request failed (HTTP 500)" and a Measure
// button that never turned into a progress line. Reported from a bench 2026-11-23 (a QA402
// against a Topping D10s) as the test "doesn't appear to end until I close the dialog box".
// It is a Services record, which is why the Endpoints-namespace scan in AppJsonContextTests
// could not see it -- that test covers the runner surface in Services now as well.
[JsonSerializable(typeof(Services.ClockDriftStatus))]
[JsonSerializable(typeof(ClockDriftConfig))]
[JsonSerializable(typeof(FilterLibraryConfig))]
[JsonSerializable(typeof(NamedFilterChain))]
[JsonSerializable(typeof(FilterLibraryResponse))]
[JsonSerializable(typeof(MicrophoneLibraryConfig))]
[JsonSerializable(typeof(MicrophoneEntry))]
[JsonSerializable(typeof(MicrophoneInputsConfig))]
[JsonSerializable(typeof(Services.MicrophoneLibraryResponse))]
[JsonSerializable(typeof(Endpoints.MicrophoneImportRequest))]
[JsonSerializable(typeof(Endpoints.MicrophoneUpdateRequest))]
[JsonSerializable(typeof(Endpoints.MicrophoneInputsRequest))]
// Bound as the body of PUT /api/filters/library/{name}. Without it a published build cannot build
// its route table at all — RequestBodyRegistrationTests is the audit that says so by name.
[JsonSerializable(typeof(FilterChainRequest))]
[JsonSerializable(typeof(Endpoints.BenchClockDriftResponse))]
[JsonSerializable(typeof(Tonebench.Device.SoundCard.SoundCardInventory))]
[JsonSerializable(typeof(Tonebench.Device.SoundCard.SoundCardProbe))]
[JsonSerializable(typeof(SoundCardCalibrationResult))]
[JsonSerializable(typeof(Endpoints.SoundCardCalibrationState))]
[JsonSerializable(typeof(Endpoints.SoundCardLevels))]
[JsonSerializable(typeof(Endpoints.SoundCardToneRequest))]
[JsonSerializable(typeof(Endpoints.SoundCardMeasurementRequest))]
[JsonSerializable(typeof(Endpoints.SoundCardInputMeasurementRequest))]
[JsonSerializable(typeof(Endpoints.SoundCardLoopbackRequest))]
[JsonSerializable(typeof(Endpoints.SoundCardControlPanelRequest))]
[JsonSerializable(typeof(Endpoints.SoundCardControlPanelResult))]
// The user weighting tables: the config document (a Tonebench.Data record, registered by hand like the
// others) and the endpoints' own DTOs.
[JsonSerializable(typeof(UserWeightingTable))]
[JsonSerializable(typeof(UserWeightingResponse))]
[JsonSerializable(typeof(InspectSimulationRequest))]
[JsonSerializable(typeof(SimulationFileResponse))]
[JsonSerializable(typeof(SimulationSweepResponse))]
[JsonSerializable(typeof(SimulationTraceResponse))]
[JsonSerializable(typeof(ImportSimulationRequest))]
[JsonSerializable(typeof(ReanalyzeSimulationRequest))]
[JsonSerializable(typeof(ImportedSimulationResponse))]
[JsonSerializable(typeof(ImportedSweepResponse))]
[JsonSerializable(typeof(SimulationProgressResponse))]
[JsonSerializable(typeof(ImportedSimulationsResponse))]
[JsonSerializable(typeof(SimulationParameters))]
[JsonSerializable(typeof(SimulationSource))]
[JsonSerializable(typeof(ScopeSimulationParameters))]
[JsonSerializable(typeof(ImportWaveformSimulationRequest))]
[JsonSerializable(typeof(AcSimulationFileResponse))]
[JsonSerializable(typeof(AcSimulationSweepResponse))]
[JsonSerializable(typeof(ImportAcSimulationRequest))]
[JsonSerializable(typeof(ImportAcImpedanceRequest))]
[JsonSerializable(typeof(ReanalyzeAcImpedanceRequest))]
[JsonSerializable(typeof(ReanalyzeAcSimulationRequest))]
[JsonSerializable(typeof(AcSimulationParameters))]
[JsonSerializable(typeof(AcSimulationSource))]
[JsonSerializable(typeof(ImportWeightingRequest))]
[JsonSerializable(typeof(StartupConfig))]
[JsonSerializable(typeof(AutosaveConfig))]
[JsonSerializable(typeof(AutoRangeStepDownDelayConfig))]
[JsonSerializable(typeof(Experimental384kConfig))]
[JsonSerializable(typeof(ProgrammableLoadConfig))]
[JsonSerializable(typeof(LoadStatusResponse))]
[JsonSerializable(typeof(LoadReadingResponse))]
[JsonSerializable(typeof(DiagnosticLoggingConfig))]
[JsonSerializable(typeof(CaptureRateConfig))]
[JsonSerializable(typeof(StreamRecordingConfig))]
[JsonSerializable(typeof(StreamRecordingStatus))]
[JsonSerializable(typeof(AppIdentity))]
[JsonSerializable(typeof(DiagnosticLoggingResponse))]
[JsonSerializable(typeof(DatabaseRepairResponse))]
[JsonSerializable(typeof(DateTimeFormatConfig))]
[JsonSerializable(typeof(ScreenshotSettingsConfig))]
[JsonSerializable(typeof(RecentProjectsConfig))]
[JsonSerializable(typeof(LastOpenedProjectConfig))]
// The project session: the open file, its dialogs' requests, the recent list and the file browser.
[JsonSerializable(typeof(ProjectSessionResponse))]
[JsonSerializable(typeof(OpenProjectRequest))]
[JsonSerializable(typeof(CreateProjectRequest))]
[JsonSerializable(typeof(DeleteProjectRequest))]
[JsonSerializable(typeof(SaveProjectAsRequest))]
[JsonSerializable(typeof(ProjectPropertiesRequest))]
[JsonSerializable(typeof(RecentProjectResponse))]
[JsonSerializable(typeof(IEnumerable<RecentProjectResponse>))]
[JsonSerializable(typeof(RemoveRecentProjectRequest))]
[JsonSerializable(typeof(ProjectFileTarget))]
// The transfer surface. Only the four roots: the nested records are reachable from them, which is
// the question the generated context actually answers on a trimmed build (see AppJsonContextTests).
[JsonSerializable(typeof(ProjectContentsResponse))]
[JsonSerializable(typeof(ProjectExportRequest))]
[JsonSerializable(typeof(ProjectImportRequest))]
[JsonSerializable(typeof(ProjectTransferResponse))]
[JsonSerializable(typeof(FileBrowseResponse))]
// A Tonebench.Data record, so AppJsonContextTests' scan of the Endpoints namespace does not see it —
// registered by hand, like the three config documents above it.
[JsonSerializable(typeof(ReportSettingsConfig))]
// The PDF report the browser assembles (Endpoints/ReportsEndpoints.cs). Its chapters, sections and
// rows are reached through the root; the PNG bytes ride as base64.
[JsonSerializable(typeof(ReportDocument))]
[JsonSerializable(typeof(StoredResponseTracesResponse))]
[JsonSerializable(typeof(StoredResponsePreviewsResponse))]
[JsonSerializable(typeof(FrequencyResponseParameters))]
// The stepped-sine response's own DTOs. Missing until now, which is exactly the failure this file's
// remarks describe: reflection-based JSON is still on in a debug build, so the endpoints worked
// everywhere except a trimmed publish, where they would have thrown "JsonTypeInfo metadata ... was
// not provided". (Its /save endpoint reuses SaveFrequencyResponseRequest, so that one was already
// covered.) AppJsonContextTests now checks the whole surface rather than trusting the next
// person to remember.
// Found by AppJsonContextTests when it was written, alongside the stepped-sine three: the sidebar
// reorder endpoint has been unable to accept a body on a trimmed publish since it shipped.
[JsonSerializable(typeof(ReorderMeasurementTypesRequest))]
[JsonSerializable(typeof(SetRunListRequest))]
[JsonSerializable(typeof(RunListHoldRequest))]
[JsonSerializable(typeof(RunListHoldResponse))]
[JsonSerializable(typeof(SteppedResponseStartRequest))]
[JsonSerializable(typeof(SteppedResponseStarted))]
[JsonSerializable(typeof(SteppedResponseParameters))]
// The crosstalk measurement: its status is the already-registered FrequencyResponseStatus.
[JsonSerializable(typeof(CrosstalkStartRequest))]
[JsonSerializable(typeof(CrosstalkStarted))]
[JsonSerializable(typeof(CrosstalkParameters))]
// Potentiometer tracking: its own status, read by a long poll rather than a progress frame.
[JsonSerializable(typeof(PotTrackingStartRequest))]
[JsonSerializable(typeof(PotTrackingStarted))]
[JsonSerializable(typeof(PotTrackingStatus))]
[JsonSerializable(typeof(PotTrackingPollResponse))]
[JsonSerializable(typeof(PotTrackingStoredReference))]
[JsonSerializable(typeof(PotTrackingStoredResult))]
[JsonSerializable(typeof(PotTrackingParameters))]
[JsonSerializable(typeof(MonitorStartRequest))]
[JsonSerializable(typeof(MonitorStarted))]
[JsonSerializable(typeof(MonitorStatus))]
[JsonSerializable(typeof(MonitorPollResponse))]
[JsonSerializable(typeof(MonitorStoredResult))]
[JsonSerializable(typeof(MonitorParameters))]
[JsonSerializable(typeof(InputNoiseStartRequest))]
[JsonSerializable(typeof(InputNoiseStarted))]
[JsonSerializable(typeof(InputNoiseStatus))]
[JsonSerializable(typeof(InputNoisePollResponse))]
[JsonSerializable(typeof(InputNoiseStoredResult))]
[JsonSerializable(typeof(InputNoiseParameters))]
[JsonSerializable(typeof(CmrrStartRequest))]
[JsonSerializable(typeof(CmrrStarted))]
[JsonSerializable(typeof(CmrrStatus))]
[JsonSerializable(typeof(CmrrPollResponse))]
[JsonSerializable(typeof(CmrrStoredResult))]
[JsonSerializable(typeof(CmrrParameters))]
[JsonSerializable(typeof(WowFlutterStartRequest))]
[JsonSerializable(typeof(WowFlutterStarted))]
[JsonSerializable(typeof(WowFlutterStatus))]
[JsonSerializable(typeof(WowFlutterPollResponse))]
[JsonSerializable(typeof(WowFlutterStoredResult))]
[JsonSerializable(typeof(WowFlutterParameters))]
[JsonSerializable(typeof(OscilloscopeStartRequest))]
[JsonSerializable(typeof(OscilloscopeStarted))]
[JsonSerializable(typeof(OscilloscopeStatus))]
[JsonSerializable(typeof(ScopeRecordResponse))]
[JsonSerializable(typeof(ScopePollResponse))]
// The filter preview's own route. Its slices reach the wire inside ScopeRecordResponse, which the
// generator walks; this one is a return type of its own and so needs naming -- AppJsonContextTests
// is what says so, and it found this one.
[JsonSerializable(typeof(ScopeChannelSlice))]
[JsonSerializable(typeof(OutputImpedanceStartRequest))]
[JsonSerializable(typeof(OutputImpedanceStarted))]
[JsonSerializable(typeof(OutputImpedanceStatus))]
[JsonSerializable(typeof(OutputImpedanceParameters))]
[JsonSerializable(typeof(ImpulseResponseStartRequest))]
[JsonSerializable(typeof(ImpulseResponseStarted))]
[JsonSerializable(typeof(ImpulseResponseStatus))]
[JsonSerializable(typeof(SaveImpulseResponseRequest))]
[JsonSerializable(typeof(ImpulseReferenceCaptureRequest))]
[JsonSerializable(typeof(LoopbackReferenceInfo))]
[JsonSerializable(typeof(LoopbackReferencesResponse))]
[JsonSerializable(typeof(StoredImpulseResult))]
[JsonSerializable(typeof(StoredImpulseTraceResponse))]
[JsonSerializable(typeof(ImpulseCsdRequest))]
[JsonSerializable(typeof(ImpulseBurstDecayRequest))]
[JsonSerializable(typeof(DecaySurface))]
[JsonSerializable(typeof(StepResponseResult))]
[JsonSerializable(typeof(EnergyDecayResult))]
[JsonSerializable(typeof(ImpulseResponseParameters))]
// Serialized directly to params_json/gen_json by MeasurementSaveService, not returned from an
// endpoint — same trim-metadata requirement applies. Every *Parameters record in Tonebench.Data
// belongs here whether or not an endpoint ever answers with one, which is what
// EveryMeasurementParametersType_IsRegisteredInTheJsonContext asks. Oscilloscope and Impedance are
// the two that reached 0.10.0 missing, and creating a measurement of either kind answered 500 in
// every published build — see that test for what it cost and why no suite could see it.
[JsonSerializable(typeof(FftSpectrumParameters))]
[JsonSerializable(typeof(OscilloscopeParameters))]
[JsonSerializable(typeof(ImpedanceParameters))]
[JsonSerializable(typeof(GeneratorConfig))]
// A bare string, for IssueReportService's fallback. JsonSerializerOptions.Default has an empty
// resolver chain on a published build -- this app's own evidence for that is the 0.10.1
// clock-drift report, where the chain printed as '[AppJsonContext]' although Program.cs only
// *inserts* the context at position 0 -- so JsonSerializer.Serialize(someString) with no options
// throws there, for a string as much as for a record.
[JsonSerializable(typeof(string))]
internal partial class AppJsonContext : JsonSerializerContext;
