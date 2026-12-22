<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, shallowRef, watch } from 'vue'
import { api, ApiError, type ResponsePhaseKindName, type SimulatedProfileRequest, type StagedMeasurementConfig, type ThdSweepPoint } from './api/client'
import { imdSpecFromStimulus, type ImdPresetId } from './imd/presets'
import { generatorLevelUnitOf } from './generatorLevel'
import { activeLevel, applyStoredLevel, levelByModeOf, levelUnitLabel } from './measurements/levelMode'
import { levelListPrefix, newlySavedPasses } from './sweep/levelList'
import { useDevice } from './composables/useDevice'
import { DEVICE_STATUS_KEY } from './simulator/hints'
import { useSpectrumStream, type FftDisplayState } from './composables/useSpectrumStream'
import { useMeasurements, type OverlayEntry } from './composables/useMeasurements'
import { curveOverlayScreen, sweepOverlayScreen, type CurveOverlayScreen } from './measurements/overlayScope'
import { visibleCurveOverlays } from './measurements/responseOverlayColors'
import { familyRunDash, sweepOverlays } from './measurements/sweepOverlayStyles'
import { nextCaptureTones } from './measurements/captureTones'
import { singleCaptureSeconds } from './measurements/singleCapture'
import { formatRemaining, tickingNow } from './sweep/remaining'
import { spectrumAxisOverlay } from './measurements/spectrumOverlayColors'
import { useProjects } from './composables/useProjects'
import { useTrash } from './composables/useTrash'
import { useProjectSession } from './composables/useProjectSession'
import { useSpectrumConfig } from './composables/useSpectrumConfig'
import { useMetricSelection } from './composables/useMetricSelection'
import { useLineStyles } from './composables/useLineStyles'
import { useDiagnostics } from './composables/useDiagnostics'
import { DEFAULT_LOAD_OHMS, useLoadOhms } from './composables/useLoadOhms'
import { usePassthroughSettings } from './generator/passthrough'
import { useScopeDisplay } from './composables/useScopeDisplay'
import { useChartDisplay } from './composables/useChartDisplay'
import { useAnnotations } from './composables/useAnnotations'
import { DEFAULT_ANNOTATION_STYLES, LEGACY_SPECTRUM_FRAME, parseAnnotations } from './measurements/chartAnnotations'
import { BODE_ANNOTATION_VIEW, CROSSTALK_ANNOTATION_VIEW, OSCILLOSCOPE_ANNOTATION_VIEW, POT_TRACKING_ANNOTATION_VIEW, MONITOR_ANNOTATION_VIEW, INPUT_NOISE_ANNOTATION_VIEW, CMRR_ANNOTATION_VIEW, WOW_FLUTTER_ANNOTATION_VIEW, FLUTTER_SPECTRUM_ANNOTATION_VIEW, SWEEP_ANNOTATION_VIEW } from './charts/annotationViews'
import { useUserWeighting } from './composables/useUserWeighting'
import { weightingLabel } from './weighting'
import { canOffsetStimulusLevels, offsetStimulusLevels, useGeneratorStimulus } from './composables/useGeneratorStimulus'
import { useCaptureDelay } from './composables/useCaptureDelay'
import { useExternalGain } from './composables/useExternalGain'
import { generatorLevelRangesDbv } from './device/outputConnection'
import { useAutosave } from './composables/useAutosave'
import { formatAveraging, formatAveragingShort, stimulusSummary, type StimulusSummary } from './metrics'
import { isWaveKind } from './periodicWave'
import { stopRun } from './deviceControl'
import DeviceStatusBar from './components/DeviceStatusBar.vue'
import MeasurementSidebar from './components/MeasurementSidebar.vue'
import TrashView from './components/TrashView.vue'
import ProjectMenu, { type ProjectMenuAction } from './components/ProjectMenu.vue'
import ProjectDialog from './components/ProjectDialog.vue'
import FileBrowserDialog from './components/FileBrowserDialog.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import WelcomeScreen from './components/WelcomeScreen.vue'
import { type ProjectDialogMode, type ProjectForm } from './projects/projectDialogModel'
import GeneratorPanel from './components/GeneratorPanel.vue'
import SpectrumConfigPanel from './components/SpectrumConfigPanel.vue'
import BandwidthWeightingPanel from './components/BandwidthWeightingPanel.vue'
import { useStagedSampleRate } from './composables/useStagedSampleRate'
import FilterChainDialog from './components/FilterChainDialog.vue'
import FilterChainPanel from './components/FilterChainPanel.vue'
import { GENERATOR_FILTER_GROUPS } from './filters/chain'
import { useFilterChains } from './filters/useFilterChains'
import { keyedDebounce } from './filters/pushDebounce'
import SpectrumChart from './components/SpectrumChart.vue'
import SpectrogramChart from './components/SpectrogramChart.vue'
import OscilloscopeChart from './components/OscilloscopeChart.vue'
import MetricsPanel from './components/MetricsPanel.vue'
import GeneratorMetricsPanel from './components/GeneratorMetricsPanel.vue'
import HarmonicsTable from './components/HarmonicsTable.vue'
import HarmonicsToolbar from './components/HarmonicsToolbar.vue'
import ImdProductsTable from './components/ImdProductsTable.vue'
import MultitoneTable from './components/MultitoneTable.vue'
import OtherPeaksTable from './components/OtherPeaksTable.vue'
import OtherPeaksToolbar from './components/OtherPeaksToolbar.vue'
import RippleTable from './components/RippleTable.vue'
import NoiseModulationPanel from './components/NoiseModulationPanel.vue'
import DynamicRangePanel from './components/DynamicRangePanel.vue'
import LevelMetersPanel from './components/LevelMetersPanel.vue'
import GoniometerPanel from './components/GoniometerPanel.vue'
import { averagesFromParams } from './sweep/noiseModulation'
import MeasurementNotesPanel from './components/MeasurementNotesPanel.vue'
import CollapsibleSection from './components/CollapsibleSection.vue'
import HistoryTable from './components/HistoryTable.vue'
import { closeSimulationImport, simulationImportOpen } from './measurements/simulationImport'
import type { SimulationSweepAxis } from './measurements/simulationAnalysis'
import SimulationImportDialog from './components/SimulationImportDialog.vue'
import AcSimulationImportDialog from './components/AcSimulationImportDialog.vue'
import ScopeSimulationImportDialog from './components/ScopeSimulationImportDialog.vue'
import AcImpedanceImportDialog from './components/AcImpedanceImportDialog.vue'
import ChartDisplayPanel from './components/ChartDisplayPanel.vue'
import IconRailLayout from './components/IconRailLayout.vue'
import ResultsDrawer from './components/ResultsDrawer.vue'
import ReadoutsPanel from './components/ReadoutsPanel.vue'
import AnnotationsDrawerPanel, { type AnnotationTableView } from './components/AnnotationsDrawerPanel.vue'
import { sweepDrawerTabs, sweepRailItems } from './layout/sweepRailItems'
import { FFT_RAIL_ITEMS, fftDrawerTabs } from './layout/fftRailItems'
import { RESPONSE_RAIL_ITEMS, responseDrawerTabs } from './layout/responseRailItems'
import { CROSSTALK_DRAWER_TABS, CROSSTALK_RAIL_ITEMS } from './layout/crosstalkRailItems'
import { OUTPUT_IMPEDANCE_DRAWER_TABS, OUTPUT_IMPEDANCE_RAIL_ITEMS } from './layout/outputImpedanceRailItems'
import { POT_TRACKING_DISPLAY_SECTIONS, POT_TRACKING_DRAWER_TABS, POT_TRACKING_RAIL_ITEMS } from './layout/potTrackingRailItems'
import { MONITOR_DISPLAY_SECTIONS, MONITOR_DRAWER_TABS, MONITOR_RAIL_ITEMS } from './layout/monitorRailItems'
import { INPUT_NOISE_DISPLAY_SECTIONS, INPUT_NOISE_DRAWER_TABS, INPUT_NOISE_RAIL_ITEMS } from './layout/inputNoiseRailItems'
import { CMRR_DISPLAY_SECTIONS, CMRR_DRAWER_TABS, CMRR_RAIL_ITEMS } from './layout/cmrrRailItems'
import { WOW_FLUTTER_DISPLAY_SECTIONS, WOW_FLUTTER_DRAWER_TABS, WOW_FLUTTER_RAIL_ITEMS } from './layout/wowFlutterRailItems'
import { IMPEDANCE_RAIL_ITEMS, impedanceDrawerTabs } from './layout/impedanceRailItems'
import { IMPULSE_RAIL_ITEMS, impulseDrawerTabs } from './layout/impulseRailItems'
import { SCOPE_RAIL_ITEMS, scopeDrawerTabs } from './layout/scopeRailItems'
import SaveMeasurementDialog from './components/SaveMeasurementDialog.vue'
import OscilloscopeScreenChart from './components/OscilloscopeScreenChart.vue'
import ScopeXyChart from './components/ScopeXyChart.vue'
import ScopeChartChrome from './components/ScopeChartChrome.vue'
import { webglAvailable } from './charts/webgl'
import ScopeEyeChart from './components/ScopeEyeChart.vue'
import ScopeOverviewStrip from './components/ScopeOverviewStrip.vue'
import ScopeConfigPanel from './components/ScopeConfigPanel.vue'
import ScopeDisplayPanel from './components/ScopeDisplayPanel.vue'
import ScopeMeasurementsPanel from './components/ScopeMeasurementsPanel.vue'
import ScopeMeasurementTable from './components/ScopeMeasurementTable.vue'
import ScopeTrendPanel from './components/ScopeTrendPanel.vue'
import ScopeMeasurementPickerDialog from './components/ScopeMeasurementPickerDialog.vue'
import { useOscilloscope } from './composables/useOscilloscope'
import { useScopeStimulus } from './composables/useScopeStimulus'
import {
  applyScopeLevelFromParams,
  scopeGeneratorFilterFromParams,
  scopeGeneratorFromParams,
  scopeGeneratorToParams,
  scopeLevelBandHz,
  scopeLevelToParams,
} from './scope/generator'
import {
  capturedScopeChannels,
  DEFAULT_SCOPE_DISPLAY,
  scopeDisplayFromParams,
  scopeDisplayToParams,
  type ScopeAxisWindow,
} from './scope/display'
import { cursorGate, DEFAULT_SCOPE_CURSORS, type ScopeCursors } from './scope/cursors'
import { DEFAULT_CURSOR_BOX_POSITION } from './scope/cursorOverlay'
import {
  addMaskVerdict,
  newMaskTally,
  type ScopeMaskTally,
  type ScopeMaskVerdict,
} from './scope/mask'
import { scopeAutoset, timebaseForCycles, triggerChannelFacts } from './scope/autoset'
import { liveSpan, referenceWindow, referenceZoom, spanMoved, type TimeSpan } from './scope/referenceWindow'
import { timebaseAction } from './scope/autoscale'
import { stepLadder } from './panels/stepperGrid'
import { scopeTriggerBadge } from './scope/triggerState'
import { SINC_TAPS, drawingReconstructs } from './scope/interpolation'
import { mathSpecQuery, type ScopeMathSpec } from './scope/math'
import type { ScopeMathAxis } from './scope/mathAxis'
import { scopeViewIsXy } from './scope/xy'
import { scopeViewIsEye } from './scope/eye'
import { DEFAULT_SCOPE_AVERAGE_COUNT, type ScopeAccumulation } from './scope/acquisition'
import { scopeCaptureSignature, type ScopeCaptureFacts } from './scope/persistence'
import {
  scopeMeasurementPlaceholderRows,
  scopeMeasurementRows,
  scopeMeasurementSources,
  scopeStatsSignature,
} from './scope/measurementRows'
import { useScopeMeasurements } from './composables/useScopeMeasurements'
import { triggerLevelOffsetV } from './scope/triggerOffset'
import { DEFAULT_SCOPE_TRIGGER } from './scope/triggerSpec'
import {
  clampWindow,
  followRecordWindow,
  isWholeRecord,
  recordSecondsFor,
  recordWindow,
  SCOPE_TIME_PER_DIVISION_LADDER,
  timePerDivisionFor,
  type ScopeTimeWindow,
} from './scope/timeAxis'
import { fitVoltWindow } from './scope/voltAxis'
import SaveAsDialog from './components/SaveAsDialog.vue'
import MetricPickerDialog from './components/MetricPickerDialog.vue'
import ConfigDialog from './components/ConfigDialog.vue'
import ProgrammableLoadDialog from './components/ProgrammableLoadDialog.vue'
import MicrophoneDialog from './components/MicrophoneDialog.vue'
import { liveSensitivityMvPerPa } from './microphone/splReference'
import { responseSplMissingNote, type ResponseLevelUnit } from './response/splTrace'
import { useMicrophones } from './microphone/useMicrophones'
import Qa40xDialog from './components/Qa40xDialog.vue'
import DeviceSettingsDialog from './components/DeviceSettingsDialog.vue'
import { useProgrammableLoad } from './composables/useProgrammableLoad'
import { useSoundCard } from './composables/useSoundCard'
import AboutDialog from './components/AboutDialog.vue'
import TonebenchLogo from './components/TonebenchLogo.vue'
import HeaderIcon from './components/HeaderIcon.vue'
import ManualDialog from './manual/ManualDialog.vue'
import CalculatorsDialog from './calculators/CalculatorsDialog.vue'
import { useManual } from './manual/useManual'
import {
  responseRunTone,
  responseRunToneByName,
  statusDetail,
  statusHeadline,
  sweepRunTone,
  type RunTone,
} from './measurements/runStatus'
import UpdateBanner from './components/UpdateBanner.vue'
import SweepConfigPanel from './components/SweepConfigPanel.vue'
import AmplitudeSweepConfigPanel from './components/AmplitudeSweepConfigPanel.vue'
import ImdSweepConfigPanel from './components/ImdSweepConfigPanel.vue'
import SweepDisplayPanel from './components/SweepDisplayPanel.vue'
import ThdSweepChart from './components/ThdSweepChart.vue'
import SweepFftPreviewChart from './components/SweepFftPreviewChart.vue'
import SweepScopePreviewChart from './components/SweepScopePreviewChart.vue'
import FrequencyResponseConfigPanel from './components/FrequencyResponseConfigPanel.vue'
import ImpedanceConfigPanel from './components/ImpedanceConfigPanel.vue'
import ImpedanceDisplayPanel from './components/ImpedanceDisplayPanel.vue'
import ImpedanceChart from './components/ImpedanceChart.vue'
import ImpedancePlaneChart from './components/ImpedancePlaneChart.vue'
import ImpedanceComparisonPanel from './components/ImpedanceComparisonPanel.vue'
import SteppedResponseConfigPanel from './components/SteppedResponseConfigPanel.vue'
import CrosstalkConfigPanel from './components/CrosstalkConfigPanel.vue'
import CrosstalkDisplayPanel from './components/CrosstalkDisplayPanel.vue'
import CrosstalkMeasurementsPanel from './components/CrosstalkMeasurementsPanel.vue'
import OutputImpedanceConfigPanel from './components/OutputImpedanceConfigPanel.vue'
import OutputImpedanceDisplayPanel from './components/OutputImpedanceDisplayPanel.vue'
import OutputImpedanceReadoutPanel from './components/OutputImpedanceReadoutPanel.vue'
import PotTrackingConfigPanel from './components/PotTrackingConfigPanel.vue'
import PotTrackingDisplayPanel from './components/PotTrackingDisplayPanel.vue'
import PotTrackingChart from './components/PotTrackingChart.vue'
import PotTrackingChartChrome from './components/PotTrackingChartChrome.vue'
import PotTrackingMeasurementsPanel from './components/PotTrackingMeasurementsPanel.vue'
import MonitorConfigPanel from './components/MonitorConfigPanel.vue'
import MonitorDisplayPanel from './components/MonitorDisplayPanel.vue'
import MonitorChart from './components/MonitorChart.vue'
import MonitorChartChrome from './components/MonitorChartChrome.vue'
import MonitorMeasurementsPanel from './components/MonitorMeasurementsPanel.vue'
import InputNoiseConfigPanel from './components/InputNoiseConfigPanel.vue'
import InputNoiseDisplayPanel from './components/InputNoiseDisplayPanel.vue'
import InputNoiseChart from './components/InputNoiseChart.vue'
import InputNoiseChartChrome from './components/InputNoiseChartChrome.vue'
import InputNoiseMeasurementsPanel from './components/InputNoiseMeasurementsPanel.vue'
import { useInputNoise } from './composables/useInputNoise'
import {
  DEFAULT_INPUT_NOISE_DISPLAY,
  inputNoiseAnnotationsFromParams,
  inputNoiseDisplayFromParams,
  inputNoiseDisplayToParams,
  type InputNoiseDisplay,
} from './inputNoise/display'
import CmrrConfigPanel from './components/CmrrConfigPanel.vue'
import CmrrDisplayPanel from './components/CmrrDisplayPanel.vue'
import CmrrChart from './components/CmrrChart.vue'
import CmrrChartChrome from './components/CmrrChartChrome.vue'
import CmrrMeasurementsPanel from './components/CmrrMeasurementsPanel.vue'
import { useCmrr } from './composables/useCmrr'
import { DEFAULT_CMRR_DISPLAY, cmrrAnnotationsFromParams, cmrrDisplayFromParams, cmrrDisplayToParams, type CmrrDisplay } from './cmrr/display'
import WowFlutterConfigPanel from './components/WowFlutterConfigPanel.vue'
import WowFlutterDisplayPanel from './components/WowFlutterDisplayPanel.vue'
import WowFlutterChart from './components/WowFlutterChart.vue'
import WowFlutterChartChrome from './components/WowFlutterChartChrome.vue'
import WowFlutterMeasurementsPanel from './components/WowFlutterMeasurementsPanel.vue'
import { useWowFlutter } from './composables/useWowFlutter'
import { DEFAULT_WOW_FLUTTER_DISPLAY, wowFlutterAnnotationsFromParams, wowFlutterDisplayFromParams, wowFlutterDisplayToParams, type WowFlutterDisplay } from './wowFlutter/display'
import { useMainsFrequency } from './composables/useMainsFrequency'
import FrequencyResponseDisplayPanel from './components/FrequencyResponseDisplayPanel.vue'
import FrequencyResponseChart from './components/FrequencyResponseChart.vue'
import ImpulseResponseConfigPanel from './components/ImpulseResponseConfigPanel.vue'
import ImpulseResponseDisplayPanel from './components/ImpulseResponseDisplayPanel.vue'
import ImpulseResponseChart from './components/ImpulseResponseChart.vue'
import ImpulseHarmonicsChart from './components/ImpulseHarmonicsChart.vue'
import ImpulseAnalysisChart, { type AnalysisCurve, type AnalysisLine } from './components/ImpulseAnalysisChart.vue'
import ImpulseAcousticsPanel from './components/ImpulseAcousticsPanel.vue'
import { analysisChips, energyBand, fitLine } from './measurements/impulseAnalysis'
import { prefers3dSurface, useDecaySurfaceEngine } from './composables/useDecaySurfaceEngine'
import type { DecaySurface } from './api/client'
import { decayModeIs3d } from './measurements/decay3d'
import { decaySubjectIds, decaySubjects } from './measurements/decaySubjects'
import { harmonicsUnavailableNote } from './measurements/harmonicsAvailability'
import DecaySurfaceChart from './components/DecaySurfaceChart.vue'
// Async, so three.js never reaches the main chunk — a bench that does not open an impulse
// measurement never fetches it at all.
const DecaySurface3dChart = defineAsyncComponent(() => import('./components/DecaySurface3dChart.vue'))
import LoopbackReferenceDialog from './components/LoopbackReferenceDialog.vue'
import ResponsePolarChart from './components/ResponsePolarChart.vue'
import ResponseSPlaneChart from './components/ResponseSPlaneChart.vue'
import ResponseStabilityPanel from './components/ResponseStabilityPanel.vue'
import ResponseChartChrome from './components/ResponseChartChrome.vue'
import CrosstalkChartChrome from './components/CrosstalkChartChrome.vue'
import OutputImpedanceChartChrome from './components/OutputImpedanceChartChrome.vue'
import ImpedanceChartChrome from './components/ImpedanceChartChrome.vue'
import ImpulseMeasurementSummary from './components/ImpulseMeasurementSummary.vue'
import ImpulseChartChrome from './components/ImpulseChartChrome.vue'
import ResponsePoleZeroPanel from './components/ResponsePoleZeroPanel.vue'
import ResponseFormulaPanel from './components/ResponseFormulaPanel.vue'
import ResponseMeasurementsPanel from './components/ResponseMeasurementsPanel.vue'
import ReportDialog from './components/ReportDialog.vue'
import ProjectReportDialog from './components/ProjectReportDialog.vue'
import RunListDialog from './components/RunListDialog.vue'
import RunListStrip from './components/RunListStrip.vue'
import { createRunListDriver, type KindRunEntry } from './runList/driver'
import { setRunListDriver, useRunList } from './runList/useRunList'
import { benchFromStatus } from './wiring/bench'
import ProjectExportDialog from './components/ProjectExportDialog.vue'
import ProjectBackupsDialog from './components/ProjectBackupsDialog.vue'
import ProjectImportDialog from './components/ProjectImportDialog.vue'
import ToolbarIcon from './components/ToolbarIcon.vue'
import ScreenshotDialog from './components/ScreenshotDialog.vue'
import IssueReportDialog from './components/IssueReportDialog.vue'
import SplashScreen from './components/SplashScreen.vue'
import {
  DEFAULT_RESPONSE_DISPLAY,
  responseDisplayFromParams,
  responsePhaseKindFromParams,
  wholeHzWindow,
  type ResponseDisplay,
} from './response/display'
import { deviationReadings, targetActive, type ResponseTargetSettings } from './response/target'
import { snapSweepAxisWindow, sweepDisplayFromParams, type SweepDisplay } from './sweep/display'
import { DEFAULT_MAX_OUTPUT_SPEC, type MaxOutputCriterion, type MaxOutputSpec } from './sweep/maxOutput'
import type { SweepUnit } from './sweep/readings'
import { impedanceDisplayFromParams, type ImpedanceDisplay } from './impedance/display'
import { crosstalkDisplayFromParams, crosstalkDisplayToParams, DEFAULT_CROSSTALK_DISPLAY, type CrosstalkDisplay } from './crosstalk/display'
import {
  DEFAULT_OUTPUT_IMPEDANCE_DISPLAY,
  outputImpedanceDisplayFromParams,
  outputImpedanceDisplayToParams,
  outputImpedanceRunFactsFromParams,
  type OutputImpedanceDisplay,
} from './outputImpedance/display'
import { useOutputImpedance } from './composables/useOutputImpedance'
import { usePotTracking } from './composables/usePotTracking'
import { formatElapsed, useMonitor } from './composables/useMonitor'
import {
  DEFAULT_MONITOR_DISPLAY,
  monitorAnnotationsFromParams,
  monitorDisplayFromParams,
  monitorDisplayToParams,
  toleranceFor as monitorToleranceFor,
  type MonitorDisplay,
} from './monitor/display'
import {
  DEFAULT_POT_TRACKING_DISPLAY,
  potTrackingAnnotationsFromParams,
  potTrackingDisplayFromParams,
  potTrackingDisplayToParams,
  type PotTrackingDisplay,
} from './potTracking/display'
import { formatOhms } from './impedance/equivalent'
import { DEFAULT_IMPULSE_DISPLAY, impulseDisplayFromParams, type ImpulseDisplay } from './measurements/impulseDisplay'
import { allHarmonicOrders } from './measurements/harmonicOrders'
import { monochromeChartPng, type ChartExportOptions } from './charts/exportChart'
import { copyPngToClipboard, frameChartPng, screenshotFrameLayout, type ScreenshotSettings } from './screenshot'
import { useScreenshotSettings } from './composables/useScreenshotSettings'
import { useDateTimeFormat } from './composables/useDateTimeFormat'
import { downloadBlob, safeFileName } from './report/download'
import { reportHasChart } from './report/elements'
import type { ReportSubject } from './report/types'
import { useFrequencyResponse } from './composables/useFrequencyResponse'
import { isDutType, type DutType } from './impedance/component'
import { useImpedance } from './composables/useImpedance'
import { useImpulseResponse } from './composables/useImpulseResponse'
import {
  BURST_FREQUENCY_COLUMNS,
  DECAY_DISPLAY_COLUMNS,
  DEFAULT_CSD_ANALYSIS,
  csdSpanSamples,
} from './measurements/decay'
import { SWEEP_POINTS_KEY, useSweep } from './composables/useSweep'
import { useImdSweep } from './composables/useImdSweep'
import { nearestSweepPoint } from './sweep/points'
import { isSuspect } from './sweep/suspect'
import { fitPreviewAxis, fitScopePreviewAxis, useSweepPreviewFit } from './sweep/previewAxis'
import { formatSweepX, sweepXValue, type SweepXAxis } from './sweep/xAxis'
import { sweepPointTiles } from './sweep/pointTiles'
import { RESPONSE_READOUT_CATALOGUE, responseReadoutTiles } from './response/readoutTiles'
import { IMPEDANCE_READOUT_CATALOGUE, impedanceReadoutTiles } from './impedance/readoutTiles'
import { POT_TRACKING_READOUT_CATALOGUE, potTrackingReadoutTiles } from './potTracking/readoutTiles'
import { formatPotAttenuationDb } from './potTracking/readings'
import { delayReadings, delayResponseTrace, primaryResponseTrace } from './response/measurements'
import { formatHz } from './response/format'
import { useBandwidthReference } from './composables/useBandwidthReference'
import {
  FFT_SPECTRUM_KIND,
  isAmplitudeSweepKind,
  isFrequencyResponseKind,
  isImdSweepKind,
  isSteppedResponseKind,
  isImpulseResponseKind,
  isSweepKind as isSweepKindName,
  isImpedanceKind,
  isCrosstalkKind,
  isOscilloscopeKind,
  isOutputImpedanceKind,
  isPotTrackingKind,
  isMonitorKind,
  isInputNoiseKind,
  isCmrrKind,
  isWowFlutterKind,
  OSCILLOSCOPE_KIND,
  THD_VS_AMPLITUDE_KIND,
  THD_VS_FREQUENCY_KIND,
} from './measurements/kinds'
import {
  claimLive,
  foreignLiveStores,
  liveOwnerKey,
  projectOwnerKey,
  typeIdOfOwner,
  liveScreenStore,
  liveStoreForKind,
  releaseLive,
  releaseOwners,
  type LiveOwners,
  type LiveStore,
} from './measurements/liveOwner'

const { status, ranges, error, refreshStatus, refreshRanges } = useDevice()

/**
 * The output ladder every panel judges a generator *level* against: the device's own, or 6.02 dB
 * higher on a balanced output, where a level is the voltage between OUT+ and OUT− -- see
 * device/outputConnection.ts. Handed to the panels in place of the raw ladder, which only ever read
 * it for that ceiling.
 */
const generatorLevelRanges = computed(() =>
  generatorLevelRangesDbv(ranges.value?.outputRangesDbv, status.value?.outputBalanced === true),
)
const soundCard = useSoundCard()
/**
 * The programmable load. Its poll's lifetime is owned here and nowhere else: the dialog uses the
 * same composable, and starting the poll from inside it would give a second one per open. Nothing
 * is polled at all until a load has been chosen in Configuration — see useProgrammableLoad.
 */
const { status: loadStatus, startPolling: startLoadPolling } = useProgrammableLoad()
const {
  spectrum,
  spectrumOverview,
  meters,
  intermodulation,
  imdUnresolved,
  multitone,
  noise,
  mainsLines,
  scope,
  scopeResidual,
  scopeResidualWithheld,
  captureTones,
  setViewport,
  setScopeShown,
  levelMeters,
  setMetersShown,
  goniometer: goniometerFrame,
  setGoniometerShown,
  captureFftDisplay,
  restoreFftDisplay,
} = useSpectrumStream()
// The tones each channel was playing during the capture on screen, held through the Stop that
// silences the generator: what the Gain tiles and a report divide by. See measurements/captureTones.ts.
watch(
  () => status.value,
  (next) => {
    captureTones.value = nextCaptureTones(captureTones.value, next)
  },
)
// Every tone either channel played during that capture, for the Ripple tab: a mains line that is
// one of them, or a harmonic of one, is not ripple.
const captureToneFreqsHz = computed(() => [...(captureTones.value[0] ?? []), ...(captureTones.value[1] ?? [])].map((t) => t.freqHz))
const {
  overlays,
  load: loadMeasurements,
  addOverlay,
  setOverlayWindow,
  setScopeOverlayWindow,
} = useMeasurements()
const { config: spectrumConfig, load: reloadSpectrumConfig } = useSpectrumConfig()
// The inputs the Meters tab has a needle for: the ones being analysed, like the rest of the screen.
const meteredChannels = computed(() => {
  const channels = [
    ...((spectrumConfig.value?.processLeft ?? true) ? [0] : []),
    ...((spectrumConfig.value?.processRight ?? false) ? [1] : []),
  ]
  return channels.length > 0 ? channels : [0]
})
// The chart line styles: the bench's own, loaded once, and the open measurement's overrides, which
// the FFT restore below writes and buildStagedConfig saves. Above that restore, which is immediate.
const { settings: lineStyleSettings, overrides: lineStyleOverrides, restoreOverrides: restoreLineStyleOverrides, load: loadLineStyles } = useLineStyles()
void loadLineStyles()
const { selectedMetrics, applyLoaded: applyLoadedMetrics } = useMetricSelection()
// For the report's Metrics element — the power tiles need the load the Generator pane names.
const { loadOhms } = useLoadOhms()
// The pass-through queue choice, which rides on the generator request beside its chain.
const { lowLatency: passthroughLowLatency } = usePassthroughSettings()
const {
  noteApplyError,
  chains: filterChains,
  wires: filterWires,
  bypassAll: filterBypassAll,
  chainNames: filterChainNames,
  analysisRequest: analysisFilterRequest,
  applyStoredGenerator: applyStoredGeneratorFilter,
  applyStoredAnalysis: applyStoredAnalysisFilter,
  applyStoredPassthrough: applyStoredPassthroughFilter,
  noteDroppedKinds: noteDroppedFilterKinds,
  restoringGenerator: restoringFilterChains,
} = useFilterChains()

// The oscilloscope's capture-rate badge is off unless Configuration ▸ Diagnostics says otherwise.
// Loaded here rather than waiting for that dialog to be opened, or a bench that had switched it on
// would see nothing until it went looking for the switch again. The same module singleton the
// dialog writes, so toggling it there reaches the badge with no second source of truth.
const { captureRate: captureRateConfig, loadCaptureRate } = useDiagnostics()

/**
 * The global filter designer.
 *
 * <p>The same editor the FFT rail opens, pointed at the scratch workspace instead of one of the
 * four positions — so it composes and saves to the library and applies to nothing. Its own
 * instance rather than the rail's, because the rail's belongs to the open measurement and is only
 * mounted on the FFT screen, where this has to work everywhere.</p>
 *
 * <p>The rate is the staged one, for `FilterChainPanel`'s reason: a filter is only a filter at a
 * stated rate, and the curve has to move with it.</p>
 */
const filterDesignerOpen = ref(false)
const { stagedSampleRateHz: designerSampleRateHz } = useStagedSampleRate()
void loadCaptureRate()
const captureRateShown = computed(() => captureRateConfig.value?.enabled === true)
const { scopePeriods, applyLoaded: applyLoadedScopePeriods } = useScopeDisplay()
const {
  yTop: chartYTop,
  yBottom: chartYBottom,
  xFrom: chartXFrom,
  xTo: chartXTo,
  thickLines: chartThickLines,
  showDataPoints: chartShowDataPoints,
  showMinMax: chartShowMinMax,
  showPeakHold: chartShowPeakHold,
  showMean: chartShowMean,
  showFftTrace: chartShowFftTrace,
  autofitOnDone: chartAutofitOnDone,
  showSpectrogram: chartShowSpectrogram,
  showOscilloscope: chartShowOscilloscope,
  showHarmonics: chartShowHarmonics,
  showOtherPeaks: chartShowOtherPeaks,
  showRipple: chartShowRipple,
  rippleSupplyChannel: chartRippleSupplyChannel,
  rippleDivider: chartRippleDivider,
  showDynamicRange: chartShowDynamicRange,
  showMeters: chartShowMeters,
  levelMeterSettings: chartLevelMeterSettings,
  showGoniometer: chartShowGoniometer,
  goniometerSettings: chartGoniometerSettings,
  dynamicRangeFullScaleDbv: chartDynamicRangeFullScaleDbv,
  visibleL: chartVisibleL,
  visibleR: chartVisibleR,
  spectrumUnit: chartSpectrumUnit,
  dutGainDb: chartDutGainDb,
  showWeightingCurve: chartShowWeightingCurve,
  showHarmonicMarkers: chartShowHarmonicMarkers,
  harmonicMarkerUnit: chartHarmonicMarkerUnit,
  harmonicsUnit: chartHarmonicsUnit,
  storedHarmonicsSort: chartStoredHarmonicsSort,
  storedOtherPeaksSort: chartStoredOtherPeaksSort,
  applyLoaded: applyLoadedChartDisplay,
  requestAutofitY: requestChartAutofitY,
  requestAutofitX: requestChartAutofitX,
  requestResetPeakHold: requestChartResetPeakHold,
} = useChartDisplay()

// The notes on the open measurement's charts. One store for every kind -- see useAnnotations -- so
// the six display getters below and every screen's rail read the same state, and a measurement
// switch resets it exactly once.
//
// `liveAnnotations` is this measurement's own set, which is what a save writes to its type;
// `shownAnnotations` is whichever set is being *drawn*, which may be a stored result's instead, and
// is what every chart binds. Saving the drawn one would write a result's frozen notes onto the
// measurement that produced it.
const {
  shown: shownAnnotations,
  live: liveAnnotations,
  armed: annotationArmed,
  applyLoadedLive: applyLoadedAnnotations,
} = useAnnotations()

// The FFT screen's results drawer (layout/fftRailItems.ts): the four extra views are tabs the View
// menu shows or hides, and each standard tab carries what a reader wants to know before opening it.
const { items: historyItems } = useMeasurements()
const fftDrawerTabList = computed(() =>
  fftDrawerTabs({
    spectrogram: chartShowSpectrogram.value,
    oscilloscope: chartShowOscilloscope.value,
    harmonics: chartShowHarmonics.value,
    otherPeaks: chartShowOtherPeaks.value,
    ripple: chartShowRipple.value,
    dynamicRange: chartShowDynamicRange.value,
    meters: chartShowMeters.value,
    goniometer: chartShowGoniometer.value,
  }),
)
const drawerBadges = computed(() => ({
  annotations: shownAnnotations.value.length,
  notes: typeNotes.value.trim() !== '' ? ('dot' as const) : null,
  history: historyItems.value.length,
}))

// The sweep screens' rail and drawer (layout/sweepRailItems.ts). The three display items are one
// SweepDisplayPanel each, drawn from one v-for so the twenty-five models are bound once; the chart's
// Autofit asks whichever instance is there, all of them writing the same models.
const SWEEP_DISPLAY_SECTIONS = ['level', 'xaxis', 'display'] as const
// The sweep chart card's status strip (ThdSweepChart `chrome`), from what MeasurementStatusBar showed.
// Not the count while running: the headline is then "Point 7/31", the point being measured, and a
// count of points done beside it read as the two disagreeing.
const sweepRunDetail = computed(() => {
  const parts: string[] = []
  if (sweepTotal.value > 0 && !sweepRunning.value) parts.push(`${Math.min(sweepIndex.value, sweepTotal.value)} / ${sweepTotal.value}`)
  else if (!sweepRunning.value && sweepPoints.value.length) parts.push(`${sweepPoints.value.length} readings`)
  if (sweepStatusDetail.value) parts.push(sweepStatusDetail.value)
  return parts.length ? parts.join(' · ') : null
})
// The IMD runner has no generator level of its own (its x axis is the level), so without the kind test
// this showed the THD runner's leftover figure; and 0.00 dBV is a level anyone sweeps at.
const sweepRunSettings = computed(() => {
  const parts: string[] = []
  if (sweepRunning.value && sweepRemainingLabel.value) parts.push(sweepRemainingLabel.value)
  if (!isImdSweep.value && (sweepRunning.value || sweepPoints.value.length) && Number.isFinite(sweepGeneratorAmpDbv.value))
    parts.push(`gen ${sweepGeneratorAmpDbv.value.toFixed(2)} dBV`)
  return parts.length ? parts.join(' · ') : null
})
const sweepDrawerTabList = computed(() => sweepDrawerTabs(isThdAmplitudeSweep.value))
const sweepRailItemList = computed(() => sweepRailItems(!isAmplitudeSweep.value && !isImdSweep.value))
// A function ref rather than an array ref: the instances come from a v-for over *slots*.
const sweepDisplayPanels = new Map<string, { autofitAll: () => void }>()
function onSweepDisplayPanel(section: string, el: unknown) {
  if (el) sweepDisplayPanels.set(section, el as { autofitAll: () => void })
  else sweepDisplayPanels.delete(section)
}
function autofitSweepChart() {
  sweepDisplayPanels.values().next().value?.autofitAll()
}
const SWEEP_ANNOTATION_TABLE: AnnotationTableView[] = [
  { view: SWEEP_ANNOTATION_VIEW, label: 'Sweep', styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the chart to place it.' },
]

// The user weighting tables' names, for the chart's annunciator and the report.
const userWeighting = useUserWeighting()
void userWeighting.load()
const weightingAnnunciator = computed(() =>
  weightingLabel(spectrumConfig.value?.weighting ?? null, userWeighting.user1.value?.name, userWeighting.user2.value?.name),
)

// The microphone library follows the polled status, so each input's sensitivity -- what the dB SPL
// axis converts by -- is known after a page load and after another window's change.
const microphoneLibrary = useMicrophones()
watch(
  () => [status.value?.microphonesEnabled ?? false, status.value?.microphoneLeft ?? null, status.value?.microphoneRight ?? null] as const,
  ([enabled, left, right]) => void microphoneLibrary.followStatus({ enabled, left, right }),
  { immediate: true },
)

// A weighting or unit change redraws every level on the chart, so the histories the chart keeps --
// the peak-hold maps and the spectrogram's rows -- would mix two scales. Clear them. The DUT gain only
// matters while the input-referred unit is selected. A microphone change is one too: it changes the
// correction every level carries, and under dB SPL its sensitivity moves the whole axis.
watch(
  () => [
    spectrumConfig.value?.weighting?.standard,
    spectrumConfig.value?.weighting?.user1,
    spectrumConfig.value?.weighting?.user2,
    chartSpectrumUnit.value,
    chartSpectrumUnit.value === 'dBVPerRootHzInput' ? chartDutGainDb.value : 0,
    status.value?.microphonesEnabled ?? false,
    status.value?.microphoneLeft ?? null,
    status.value?.microphoneRight ?? null,
    chartSpectrumUnit.value === 'dBSPL' ? liveSensitivityMvPerPa(0) : null,
    chartSpectrumUnit.value === 'dBSPL' ? liveSensitivityMvPerPa(1) : null,
  ],
  (next, previous) => {
    if (previous === undefined || next.every((v, i) => v === previous[i])) return
    requestChartResetPeakHold()
    spectrogramChart.value?.clearHistory()
  },
)
// Gates the fundamental/harmonic markers and tables to Sine — Multitone's comb has no single
// fundamental (the global-peak-bin search would just lock onto whichever tone happens to read
// loudest) and White noise has no discrete tone at all, so both would label meaningless content.
const {
  kind: stimulusKind,
  tones: stimulusTones,
  multitone: stimulusMultitone,
  imd: stimulusImd,
  levelUnit: stimulusLevelUnit,
  levelMode: stimulusLevelMode,
  levelProbe: stimulusLevelProbe,
} = useGeneratorStimulus()
// Square and triangle keep them: those shapes have one unambiguous fundamental (the loudest bin by
// a wide margin -- 0.91 dB of a square's rms is in it) and their harmonic series is the measurement.
// The ideal levels are 1/n for a square and 1/n^2 for a triangle, so the table reads the DUT's own
// high end directly: -9.54 dBc at H3 on a perfect square, -19.08 at H5.
const showFundamentalMarkers = computed(() => stimulusKind.value === 'Tones' || isWaveKind(stimulusKind.value))

/**
 * The layout of the FFT screen's per-channel table grids -- harmonics, IMD products, other peaks,
 * and the multitone table that replaces the first of them.
 *
 * <p>One column per channel the display rail's <b>Channels</b> checkboxes have ticked, rather than
 * two columns always: the tables used to be rendered for both channels whatever was selected, so a
 * one-channel measurement -- which is the default, and most benches' normal case -- printed an
 * empty "R" card beside every populated "L" one (Joost, 2026-10-16). A single column is held to
 * half the width and centred, so it comes out the width of the Notes box above it instead of a
 * table of four short columns stretched across the whole view.</p>
 *
 * <p>Keyed on the display rail's own checkboxes and not on the acquisition panel's L/R: those two
 * agree except where the user has unticked a channel they *are* measuring, and in that case the
 * question "which tables do I want on screen" is exactly what the display rail answers. (The
 * acquisition panel's own state forces the rail's, see ChartDisplayPanel, so a channel that is not
 * measured can never be ticked here.)</p>
 */
// The peak tables' columns follow the display rail's Channels checkboxes. One channel takes the
// chart column's own width rather than half of it, which is what it took while these grids spanned
// the whole view: there, full width was 1700 px of four mono columns; here it is the chart's width,
// so the table lines up with the trace it is a reading of.
// The channels whose Harmonics and Other peaks cards are shown, for those tabs' Copy and CSV.
const harmonicsChannels = computed<(0 | 1)[]>(() => [
  ...(chartVisibleL.value ? [0 as const] : []),
  ...(chartVisibleR.value ? [1 as const] : []),
])

const peakTableGridClass = computed(() =>
  chartVisibleL.value && chartVisibleR.value
    ? 'grid grid-cols-1 gap-4 xl:grid-cols-2'
    : 'grid grid-cols-1 gap-4',
)

// Whether the pipeline is measuring two-tone IMD right now — what the Intermodulation table
// needs to tell "no frame yet" from "nothing configured".
const imdConfigured = computed(() => (spectrumConfig.value?.intermodulation ?? null) !== null)
// The multitone figure follows the generator: the server derives its spec from the comb it plays,
// so the staged stimulus kind is what says whether a table belongs on screen (the frames say when
// there is something in it).
const multitoneConfigured = computed(() => stimulusKind.value === 'Multitone')
// The server just stops sending multitone frames when the comb goes away (there is no
// "unresolved" marker as there is for IMD), so the last figure has to be dropped here or the
// TD+N tiles keep quoting it against a sine.
watch(multitoneConfigured, (configured) => {
  if (!configured) multitone.value = {}
})

// The IMD analysis follows the staged stimulus: exactly two sine tones make a spec, anything else
// clears it (see imd/presets.ts). Pushed straight to the pipeline like FFT size — it is pure
// analysis state, nothing reaches the device — but *without* marking the type dirty here: a user
// edit already dirties it through the generator panel's own change event, and this watcher also
// fires when a type is loaded, where dirtying would put a red dot on an untouched measurement.
// Loading a type is also why the push is skipped when the server already has this spec: the
// server applied the stored one itself (MeasurementSaveService.ApplyAsync).
watch(
  () => imdSpecFromStimulus(stimulusKind.value, stimulusTones, stimulusImd),
  async (spec) => {
    const current = spectrumConfig.value?.intermodulation ?? null
    const same = spec.enabled
      ? current !== null &&
        current.toneLowHz === spec.toneLowHz &&
        current.toneHighHz === spec.toneHighHz &&
        current.method === spec.method &&
        current.maxOrder === spec.maxOrder &&
        // Compared like the four above it, or a changed product limit never reaches the server and
        // three of DIM's eight products stay silently outside the sum.
        (current.maxProductFreqHz ?? null) === (spec.maxProductFreqHz ?? null)
      : current === null
    if (!spec.enabled) intermodulation.value = {}
    if (same) return
    try {
      spectrumConfig.value = await api.setSpectrumConfig({ intermodulation: spec })
    } catch (e) {
      error.value = (e as Error).message
    }
  },
  { deep: true },
)
// Loaded at startup so the sweep panels' time estimates already include it; the value itself is
// applied server-side (see useCaptureDelay).
const { load: loadCaptureDelay, captureDelayMs } = useCaptureDelay()
void loadCaptureDelay()
// Loaded so the status bar's Ext. gain popover opens on the stored figures; the ranging that
// used to read them here is the session's now (SessionInputRanger), which takes the peak from the
// block itself — analyzer volts, before the pipeline divides this gain out of them.
const { load: loadExternalGain, set: setSharedExternalGain } = useExternalGain()
void loadExternalGain()

// The long form of the averaging reading. It was a readout of its own above the chart; since the
// one-strip header it is the tooltip behind `7/8 avg` (see fftRunDetailTitle), same formatAveraging
// formula. Either channel's averagesTaken is fine — both average together, see SystemMetricsPanel's
// own meters prop.
const averagesLabel = computed(() => {
  if (!spectrumConfig.value) return ''
  return formatAveraging(
    spectrumConfig.value.averaging,
    spectrumConfig.value.averageCount,
    (meters.value[0] ?? meters.value[1])?.averagesTaken,
  )
})
/**
 * The FFT screen's status bar. It has no runner — the pipeline is simply on or off — so the three
 * readings come from the device status and the averager: busy while acquiring, "stopped" once there
 * is a spectrum on screen to look at, idle before that. The bar fills with the averages taken, which
 * is the only thing on that screen that progresses.
 */
const fftTone = computed<RunTone>(() => {
  if (status.value?.acquiring) return 'busy'
  return Object.keys(spectrum.value).length > 0 ? 'ok' : 'idle'
})
const fftHeadline = computed(() => {
  if (status.value?.acquiring) return singleShotArmed.value ? 'Single capture' : 'Acquiring'
  return fftTone.value === 'ok' ? 'Stopped' : 'Idle'
})
/** Averaging off is one record, so the bar is full the moment one has been analysed. */
const fftAveragesTaken = computed(() => (meters.value[0] ?? meters.value[1])?.averagesTaken ?? 0)
const fftAverageCount = computed(() =>
  spectrumConfig.value && spectrumConfig.value.averaging !== 'Off' ? spectrumConfig.value.averageCount : 0,
)
/**
 * The few characters after the state word on the one-strip header, and the whole of what they
 * shortened on its tooltip.
 *
 * <p>The strip carries the status, every readout and the chart's actions on one row, so the
 * sentence the status bar used to end with — "Averages Linear x7 (7/7)" and "262144 pts" — is two
 * readings too many for it. The fraction is the one that moves while a capture runs; the mode and
 * the record length are set two panels away in Acquisition and are on the tooltip.</p>
 */
const fftRunDetail = computed(() => {
  if (!spectrumConfig.value) return ''
  const fraction = formatAveragingShort(spectrumConfig.value.averaging, spectrumConfig.value.averageCount, fftAveragesTaken.value)
  return singleTimeLeft.value ? `${fraction} · ${singleTimeLeft.value}` : fraction
})
const fftRunDetailTitle = computed(() => {
  if (!spectrumConfig.value) return null
  return `Averages ${averagesLabel.value} · ${spectrumConfig.value.fftSize} pts`
})
/**
 * The status strip's key settings, in mono at its right end (HANDOVER.md §2.4): the record length,
 * the bin width it gives at the staged rate, and that rate — "65 536 pts · 2.93 Hz/bin · 192 kS/s".
 * The staged rate rather than the last capture's, being what the next RUN will use and what the FFT
 * panel shows.
 */
const fftRunSettings = computed(() => {
  if (!spectrumConfig.value) return null
  const points = spectrumConfig.value.fftSize
  const rateHz = designerSampleRateHz.value
  const binHz = rateHz / points
  const grouped = String(points).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  const bin = binHz >= 10 ? binHz.toFixed(1) : binHz.toFixed(binHz >= 1 ? 2 : 3)
  return `${grouped} pts · ${bin} Hz/bin · ${Number((rateHz / 1000).toPrecision(4))} kS/s`
})

const {
  currentProject,
  sessionLoaded,
  types,
  currentProjectId,
  currentTypeId,
  loadedParams,
  dirtyTypeIds,
  hasDirty: hasAnyDirtyInProject,
  loadTypes,
  markDirty,
  setAutosaveFlush,
  setLiveStateReset,
  setRunActive,
  saveMeasurementType,
  saveMeasurementTypeAs,
  saveProject,
  typeNotes,
  selectType,
} = useProjects()
const projectSession = useProjectSession()

/**
 * The FFT chart's zoom window has two consumers, so the emit goes through here rather than
 * straight at one of them. `setViewport` tells the *server* which window this client is looking
 * at, so the live frames — and, while stopped, a frame rebuilt from the retained snapshot — are
 * decimated over it; `setOverlayWindow` re-fetches any saved overlay's columns at the same window.
 * Both exist for the same reason: every bin is kept, and it is only the display decimation that
 * was spending the whole column budget on the whole span.
 *
 * Already debounced and already null-at-full-span by the chart (`reportViewport`), so this is one
 * call per settled zoom rather than one per frame.
 */
function onSpectrumViewportChange(viewport: { loFreqHz: number; hiFreqHz: number } | null) {
  setViewport(viewport)
  setOverlayWindow(viewport)
}

// The trash view, which replaces <main>'s content. Selecting any measurement closes it — one
// watcher rather than a closeTrash() at each of the sidebar's two row handlers and
// NewMeasurementDialog's, which is three places to forget. Guarded on non-null because
// deleteMeasurementType sets currentTypeId to null when the open measurement goes, and that must
// not count as a selection.
const { open: trashOpen, closeTrash } = useTrash()
watch(currentTypeId, (id) => {
  if (id !== null) closeTrash()
})

// A restore puts a measurement back in the sidebar or a result back in the history, neither of
// which the trash view owns. The history panel is filtered to the open measurement, so reloading
// it is cheap and always right.
async function onTrashRestored() {
  if (currentProjectId.value !== null) await loadTypes(currentProjectId.value)
  await loadMeasurements()
}

/**
 * A permanent delete destroyed these measurements, so nothing may go on holding a run for them.
 *
 * <p>Two places hold one: the <b>server</b> parks a run per measurement in each of the eight
 * runners and a retained snapshot beside them (see RunParking), and this file keeps each
 * measurement's live FFT display in {@link fftDisplays}. Both are keyed by the owner, which is why
 * this is App.vue's job and not the trash view's — the key needs the project id, and `fftDisplays`
 * lives here.</p>
 *
 * <p>The park is the smaller half of the reason. The larger one is that a destroyed measurement
 * may still <i>own</i> a live slot, and an owned slot is left alone while an <b>unowned</b> one is
 * adopted by the next measurement to arrive: left as it was, the run of a measurement that no
 * longer exists would be handed to whichever measurement was selected next, and Save would store
 * it there. See RunParking.Forget.</p>
 *
 * <p>No reload follows, unlike a restore: these rows left the sidebar and the history when they
 * were trashed, and destroying them changes nothing either list is showing. A failure is
 * swallowed — the measurements are gone whatever this call did, and a stale park costs memory and
 * an adoption the next switch corrects, which is not worth an error banner over a delete that
 * worked.</p>
 */
async function onTrashPurged(measurementTypeIds: number[]) {
  const owners = measurementTypeIds
    .map((id) => liveOwnerKey(currentProjectKey.value, id))
    .filter((key): key is string => key !== null)
  if (owners.length === 0) return

  for (const owner of owners) fftDisplays.delete(owner)
  liveOwners.value = releaseOwners(liveOwners.value, owners)

  await api.forgetRunOwners(owners).catch(() => undefined)
}
// Configuration ▸ General ▸ Autosave — see the isCurrentTypeDirty watcher further down.
const { autosaveEnabled, load: loadAutosave } = useAutosave()
void loadAutosave()

/**
 * Set by {@link swapFftDisplay}, consumed once the arriving measurement's own chart preferences
 * have been applied: the spectrum chart is put back to its From/To, dropping the drag-zoom the
 * previous measurement was left at.
 *
 * <p>It cannot be done in the swap itself, which runs before the selection moves — the panel still
 * holds the window being left, and resetting to that one pins the chart there (seen: measurement 2
 * at 10 Hz–100 kHz, switch to measurement 1 stored at 500 Hz–10 kHz, and the axis stayed at the
 * four decades while the dropdowns read the right numbers). The `[xFrom, xTo]` watcher inside the
 * chart does the work whenever the two measurements' windows differ; this covers the case they do
 * not, where that watcher never fires and the zoom would carry over. On a tick, after the applies,
 * so nothing rebuilds the plot behind it (ensurePlot restores the scale it found).</p>
 */
let fftViewNeedsReset = false

// Syncs the display-only settings — the metrics-picker selection, the oscilloscope's period count,
// and the spectrum chart's own axis bounds/line-style toggles — whenever a measurement type is
// (re)loaded. None of these reach the device or the pipeline, so unlike the generator/acquisition
// fields they apply straight away rather than waiting for Run. See each composable's applyLoaded
// for the null-means-default handling.
watch(
  loadedParams,
  (params) => {
    applyLoadedMetrics(params?.selectedMetrics)
    applyLoadedScopePeriods(params?.scopePeriods)
    applyLoadedChartDisplay(params)
    // The Load field, FFT types only: `loadedParams` is the live device state for every other
    // kind (ApplyAsync's HasNoLiveConfiguration arm), so its null here would overwrite the figure
    // a sweep panel has just restored from its own params_json.
    // `types`/`currentTypeId` rather than the `currentType` computed, which is declared further
    // down the file: this watcher is immediate, so it runs during setup and would read it in its
    // temporal dead zone.
    const kind = types.value.find((t) => t.id === currentTypeId.value)?.kind
    if (params && kind === FFT_SPECTRUM_KIND) loadOhms.value = params.loadOhms ?? DEFAULT_LOAD_OHMS
    // The annotations, for the same reason and with the same gate -- and this one is not a figure
    // on one panel but the whole shared store, so writing it for every kind took every non-FFT
    // measurement's notes off the chart the moment it was opened. Each other kind restores its own
    // in its `applyStoredXDisplay`, from the type's params_json where they are actually stored;
    // ApplyAsync hands back null for those kinds, which is what used to land here instead.
    if (kind === FFT_SPECTRUM_KIND) {
      applyLoadedAnnotations(parseAnnotations(params?.chartAnnotations, LEGACY_SPECTRUM_FRAME))
      // The measurement's own line styles, on the same gate: the store is shared with every chart
      // that has them, so it is written by the kind that owns the params it is read from.
      restoreLineStyleOverrides(params?.chartLineStyles)
      // The generator's filter chains, on the same gate and for the same reason: the editor's
      // store is shared, so writing it for every kind would clear what a reader had composed the
      // moment they looked at a measurement that stores none.
      applyStoredGeneratorFilter(params?.generatorFilter)
      // The analysis pair comes back the same way -- and only onto the screen: the server has
      // already put it into the pipeline (MeasurementSaveService.ApplyAsync sets InputFilter from
      // the stored row), so selecting a measurement filters the analyzer whether or not this
      // client is looking.
      applyStoredAnalysisFilter(params?.analysisFilter)
      // And the insert's own pair, unconditionally within the kind like the analysis one: arriving
      // at a measurement that stores none has to CLEAR what the last one left, or a pass-through is
      // filtered by another measurement's patch. Nothing server-side re-applies it -- unlike the
      // analysis chain, which the pipeline holds -- so this is also what puts it back in the path on
      // the next generator write.
      applyStoredPassthroughFilter(params?.passthroughFilter)
      // After all three, and replacing what they left: each restore replaces the list with its own
      // pair's, so the last one used to win and a generator block's name never reached the rail.
      // And the names come from the server, which drops a block of an unknown kind before the
      // document can be read at all -- see StoredFilterChains -- so the client never sees one.
      noteDroppedFilterKinds(params?.droppedFilterKinds ?? [])
    }
    if (fftViewNeedsReset) {
      fftViewNeedsReset = false
      void nextTick(() => spectrumChart.value?.resetToPanelWindow())
    }
    // The server applied the type's spectrum options (FFT size, IMD spec, scope residual...) on
    // the way here; re-read them so every reader of the shared config sees this type's.
    if (params) void reloadSpectrumConfig()
    // The IMD template/analysis choice is staged with the tones (see useGeneratorStimulus.ts);
    // a type without one is Custom, i.e. whatever its tone list says.
    //
    // The mode and the pinned pair have to come back together. Restored in Auto, a measurement
    // whose stimulus is not two sine tones would have the spec the server just applied cleared
    // again by the watcher above within a tick, and its product table would vanish; restored in
    // Manual with no frequencies, the same thing happens because the pair fails validation.
    Object.assign(stimulusImd, {
      preset: (params?.imdPreset as ImdPresetId | null | undefined) ?? 'Custom',
      method: params?.imdMethod ?? 'Smpte',
      maxOrder: params?.imdMaxOrder ?? 5,
      mode: params?.imdAnalysisMode ?? 'Auto',
      toneLowHz: params?.imdToneLowHz ?? 0,
      toneHighHz: params?.imdToneHighHz ?? 0,
      maxProductFreqHz: params?.imdMaxProductFreqHz ?? null,
    })
    // Which unit the generator's level boxes read in — display only, staged with the tones. A type
    // saved before this existed has none, which is dBV.
    stimulusLevelUnit.value = generatorLevelUnitOf(params?.generatorLevelUnit)
    // The level mode and its per-mode memory — the shared restorer the six sweep panels use, so a
    // value typed for one mode can never be reinterpreted as another's. A type saved before this
    // existed states none, which reads as the plain generator-voltage mode this screen has always
    // had: applyStoredLevel leaves `mode` alone when the stored one is absent, so the reset below
    // is what makes a switch between two measurements land on the right one.
    stimulusLevelMode.mode = 'GeneratorVoltage'
    applyStoredLevel(stimulusLevelMode, {
      levelMode: params?.levelMode ?? null,
      levelValue: params?.levelValue ?? null,
      levelUnit: params?.levelUnit ?? null,
      levelByMode: params?.levelByMode ?? null,
    })
    // What the probe settled on, as provenance. Restored rather than cleared so a reopened
    // measurement can still say what its levels were aiming at; null where it never ran.
    Object.assign(stimulusLevelProbe, {
      stimulusLevelDbv: params?.settledStimulusLevelDbv ?? null,
      measuredDbv: params?.settledMeasuredDbv ?? null,
      reading: params?.settledLevelReading ?? null,
    })
  },
  { immediate: true },
)

interface RunConfig {
  sampleRateHz: number
  channelCount: number
}

const generatorPanel = ref<InstanceType<typeof GeneratorPanel> | null>(null)

/**
 * What the FFT screen's generator panel stages from: the applied measurement type, which for that
 * kind is the live session's own config — see scope/generator.ts for why the oscilloscope cannot
 * use the same source. Mapped here rather than inside the panel so both screens hand it the same
 * shape and neither has to know where the other's comes from.
 */
const fftGeneratorRestore = computed(() =>
  loadedParams.value
    ? {
        left: loadedParams.value.generatorLeft,
        right: loadedParams.value.generatorRight,
        snapToBin: loadedParams.value.snapToBin,
      }
    : null,
)
const spectrumConfigPanel = ref<InstanceType<typeof SpectrumConfigPanel> | null>(null)
const saveDialogOpen = ref(false)
// Importing a simulation as a trace. The flag is a module store rather than a ref here, because
// every measurement screen mounted its own history list and the wiring was forgotten twice
// -- see measurements/simulationImport.ts. Which dialog it opens is still decided here, from the
// kind, since what a file means depends on the screen it lands on.

/**
 * After a Project ▸ Import…: the sidebar and the History list both have new rows to show.
 *
 * Deliberately no `selectType`. An imported measurement must not steal the selection — that would
 * throw away the live state of whatever is on screen, which is the seam the trash view follows for
 * the same reason.
 */
async function onMeasurementsImported() {
  const projectId = currentProjectId.value
  if (projectId !== null) await loadTypes(projectId)
  await loadMeasurements()
}

async function onSimulationImported() {
  // The new result has to appear in the History list before it can be checked, and the trash
  // badge is unaffected -- this adds a row rather than removing one.
  await loadMeasurements()
}
// Reports — see report/buildReport.ts. One dialog serves the measurement on screen and a stored
// result alike; `reportSubject` is which.
const reportOpen = ref(false)
// shallowRef: a subject holds whole traces and, for a spectrum, a display source of refs — neither
// should be made deeply reactive. Snapshotted when a dialog opens, so a pass arriving mid-report is
// not half in it.
const reportLiveSubject = shallowRef<ReportSubject | null>(null)
const reportPreselectResultId = ref<number | null>(null)
const projectReportOpen = ref(false)
// Project ▸ Export… / Import…: measurements and results between two project files. Separate refs
// rather than one mode, because the two dialogs ask different questions of different files.
const projectExportOpen = ref(false)
const projectImportOpen = ref(false)
// Project ▸ Backups…: the automatic copies taken when a project is opened.
const projectBackupsOpen = ref(false)
const saveTypeAsOpen = ref(false)
// The Project menu's dialogs: one form for New…/Save As…/Properties… (its mode says which), and
// the file dialog for Open…. See useProjectSession for what each action does once confirmed.
const projectDialogOpen = ref(false)
const projectDialogMode = ref<ProjectDialogMode>('new')
const openProjectDialogOpen = ref(false)
const metricPickerOpen = ref(false)
const configDialogOpen = ref(false)
// One dialog for the devices a bench is made of: the cards and their calibrations on a plain sound
// card, and on a split the pairing, the generator's rate and the clock drift as well. It was three
// dialogs behind three gears until the merge, which put "which device captures" and "which card
// that is" in two different places with a prose link between them.
const deviceDialogOpen = ref(false)
const qa40xDialogOpen = ref(false)
const loadDialogOpen = ref(false)
/** The microphone library, opened from the status bar's microphone chip. */
const microphoneDialogOpen = ref(false)
const aboutDialogOpen = ref(false)
const issueReportDialogOpen = ref(false)
const calculatorsDialogOpen = ref(false)
// The splash screen, up from the first frame and gone three seconds later (SplashScreen.vue, and
// splash.ts for the durations). An overlay rather than a gate: everything below mounts, opens the
// last project and connects the analyzer behind it, so those seconds cover that work instead of
// being spent before it starts.
const splashShowing = ref(true)
// The manual's own state is a module-level singleton (see useManual.ts) rather than a ref here,
// because the header's button and the per-measurement help button have to drive one dialog.
const { openManual, openManualForKind } = useManual()
const currentType = computed(() => types.value.find((t) => t.id === currentTypeId.value) ?? null)
// ---------------------------------------------------------------------------
// THD vs frequency
// ---------------------------------------------------------------------------
const {
  running: thdSweepRunning,
  phase: thdSweepPhase,
  index: thdSweepIndex,
  total: thdSweepTotal,
  progressLabel: thdSweepProgressLabel,
  remainingLabel: thdSweepRemainingLabel,
  generatorAmpDbv: sweepGeneratorAmpDbv,
  error: thdSweepError,
  stopReason: thdSweepStopReason,
  pointsWithoutReading: thdSweepPointsWithoutReading,
  points: thdSweepPoints,
  thdMethod: thdSweepMethod,
  viewAxis: sweepViewAxis,
  levelSequence: thdLevelSequence,
  start: startSweep,
  startLevels: startLevelSweep,
  startAmplitude: startAmplitudeSweep,
  cancel: cancelSweepRun,
  clear: clearSweepRun,
  refresh: refreshSweep,
  apply: applySweepStatus,
} = useSweep()

// The IMD sweep: its own runner and store, drawn by the same sweep screen. Everything the screen
// reads about "the sweep" — running, points, progress, error, method — comes through the
// kind-switched computeds below, so the chart, the toolbar and the report see whichever runner
// the open type belongs to and never the other one's leftovers.
const imdSweep = useImdSweep()
const isImdSweep = computed(() => isImdSweepKind(currentType.value?.kind))
// What a sweep's Readouts tiles are judged against: the sweep's own stimulus, not the FFT screen's
// staged generator. One tone for the THD sweeps, with no expected frequency since it moves every
// point; a tone pair for the IMD sweep, which is what puts n/a on its noise figures.
const sweepReadoutStimulus = computed<StimulusSummary>(() =>
  isImdSweep.value ? { kind: 'Tones', toneCount: 2 } : { kind: 'Tones', toneCount: 1 },
)
const sweepRunning = computed(() => (isImdSweep.value ? imdSweep.running.value : thdSweepRunning.value))
const sweepProgressLabel = computed(() =>
  isImdSweep.value
    ? imdSweep.progressLabel.value
    : levelListPrefix(thdLevelSequence.value, levelUnitLabel(thdLevelSequence.value?.levelUnit ?? 'Dbv')) + thdSweepProgressLabel.value,
)
// A list that stopped early says why in the same place a failed pass would: a pass that failed is
// the runner's own error, a save the list could not make is the list's.
const sweepError = computed(() =>
  isImdSweep.value ? imdSweep.error.value : (thdSweepError.value ?? thdLevelSequence.value?.error ?? null),
)
/** Why a finished sweep ended early, from whichever runner the open kind belongs to — both have a stop threshold. */
const sweepStopReason = computed(() => (isImdSweep.value ? imdSweep.stopReason.value : thdSweepStopReason.value))
/**
 * What the run could not trust, in one line under the chart: points flagged after a retake, and
 * points that gave no reading at all and so are not on the chart. Both used to be log lines only.
 */
const sweepTrustNote = computed(() => {
  const flagged = sweepPoints.value.filter((p) => isSuspect(p)).length
  const withoutReading = isImdSweep.value ? imdSweep.pointsWithoutReading.value : thdSweepPointsWithoutReading.value
  const parts: string[] = []
  if (flagged > 0)
    parts.push(`${flagged} ${flagged === 1 ? 'reading is' : 'readings are'} flagged as not fully trustworthy (ringed on the chart)`)
  if (withoutReading > 0)
    parts.push(`${withoutReading} ${withoutReading === 1 ? 'point gave' : 'points gave'} no reading and ${withoutReading === 1 ? 'is' : 'are'} not drawn`)
  return parts.length > 0 ? `${parts.join('; ')}.` : ''
})
const sweepPoints = computed(() => (isImdSweep.value ? imdSweep.points.value : thdSweepPoints.value))
const sweepThdMethod = computed<import('./api/client').ThdMethodName>(() => (isImdSweep.value ? 'Conventional' : thdSweepMethod.value))
/** THD/D2.. or IMD/IM2.. on the chart, the display panel and the report — see sweep/points.ts. */
const sweepTraceFamily = computed<import('./sweep/points').SweepTraceFamily>(() => (isImdSweep.value ? 'imd' : 'thd'))

// What the sweep screen's status bar shows. The phase, the counts and the progress string all come
// from whichever of the two runners the open kind belongs to — the same switch every other sweep
// computed above makes — so the bar can never show the THD runner's leftovers on an IMD screen.
const sweepPhase = computed(() => (isImdSweep.value ? imdSweep.phase.value : thdSweepPhase.value))
const sweepIndex = computed(() => (isImdSweep.value ? imdSweep.index.value : thdSweepIndex.value))
const sweepTotal = computed(() => (isImdSweep.value ? imdSweep.total.value : thdSweepTotal.value))
const sweepTone = computed(() => sweepRunTone(sweepPhase.value))
const sweepStatusHeadline = computed(() => statusHeadline(sweepTone.value, sweepProgressLabel.value))
/** "about 2 min left", measured from the run's own points -- see sweep/remaining.ts. */
const sweepRemainingLabel = computed(() => (isImdSweep.value ? imdSweep.remainingLabel.value : thdSweepRemainingLabel.value))
const sweepStatusDetail = computed(() => statusDetail(sweepTone.value, sweepProgressLabel.value))
// ThdSweepChart falls back to useSweep() without this; providing the switched source is what
// puts the IMD runner's points on the chart. A report's headless render provides its own.
provide(SWEEP_POINTS_KEY, { points: sweepPoints, thdMethod: sweepThdMethod })
// The one polled device status, for the simulator hint every IconRailLayout carries.
provide(DEVICE_STATUS_KEY, status)

const {
  running: responseRunning,
  phase: responsePhase,
  averagesTaken: responseAveragesTaken,
  averageCount: responseAverageCount,
  pointsMeasured: responsePointsMeasured,
  pointCount: responsePointCount,
  traces: responseTraces,
  previews: responsePreviews,
  error: responseError,
  warning: responseWarning,
  progressLabel: responseProgressLabel,
  remainingLabel: responseRemainingLabel,
  floored: responseFloored,
  generatorAmpDbv: responseGeneratorAmpDbv,
  binHz: responseBinHz,
  latencySamples: responseLatencySamples,
  sampleRateHz: responseSampleRateHz,
  start: startResponse,
  startStepped: startSteppedResponse,
  startCrosstalk,
  cancel: cancelResponseRun,
  clear: clearResponseRun,
  clearTarget: clearResponseTarget,
  refresh: refreshResponse,
  refreshTarget: refreshResponseTarget,
  switchOwner: switchResponseOwner,
  setTarget: setResponseTarget,
  phaseKind: responsePhaseKind,
  rightChannelIsReference: responseRightChannelIsReference,
  driftResidual: responseDriftResidual,
  reference: responseReference,
  phaseAvailable: responsePhaseAvailable,
} = useFrequencyResponse()

// What the frequency-response screen's status bar shows. One runner serves the chirp, the stepped
// sweep and crosstalk, and the counts it reports mean different things on each: a chirp counts the
// records it has averaged, the other two count points. `responseCaption` is what reads them in the
// units the open measurement is actually in — "Record 1 of 1" against "Point 12 of 50" — which is
// the caption row of the mockup's bar.
const responseTone = computed(() => responseRunTone(responsePhase.value))
const responseStatusHeadline = computed(() => statusHeadline(responseTone.value, responseProgressLabel.value))
const responseStatusDetail = computed(() => statusDetail(responseTone.value, responseProgressLabel.value))
const responseCountsPoints = computed(() => isSteppedResponse.value || isCrosstalk.value)
const responseDone = computed(() => (responseCountsPoints.value ? responsePointsMeasured.value : responseAveragesTaken.value))
const responseTotal = computed(() => (responseCountsPoints.value ? responsePointCount.value : responseAverageCount.value))
const responseCaption = computed(() => {
  const noun = responseCountsPoints.value ? 'Point' : 'Record'
  if (responseTotal.value <= 0) return responseStatusDetail.value
  return `${noun} ${Math.min(Math.max(responseDone.value, responseTone.value === 'ok' ? responseTotal.value : 1), responseTotal.value)} of ${responseTotal.value}`
})

// The other four screens' bars. Each is the same three readings — which of five states, how far
// through, and what the runner has to say — off whichever store owns that screen; they are computed
// here rather than inside MeasurementStatusBar because every runner counts something different.
const impedanceTone = computed(() => responseRunTone(impedancePhase.value))
/**
 * What the impedance progress bar fills with: a stepped run's points, or a broadband run's records.
 *
 * <p>It read `pointsMeasured`/`pointCount` alone, which a chirp or a noise run does not have — those
 * fold N records into one estimate and report no grid at all, so the bar sat at zero for the whole
 * run while the line beside it counted "record 7 of 10" correctly. Reported 2026-10-20 as the
 * progress bar not working at 10 averages; at one average there was nothing to show either way,
 * which is why it had gone unnoticed.</p>
 */
const impedanceProgress = computed(() => {
  const points = impedancePointCount.value ?? 0
  if (points > 0) return { done: Math.min(impedancePointsMeasured.value ?? 0, points), total: points }

  const records = impedanceAverageCount.value ?? 0
  return { done: Math.min(impedanceAveragesTaken.value ?? 0, records), total: records }
})

const impedanceStatusHeadline = computed(() => statusHeadline(impedanceTone.value, impedanceProgressLabel.value))
const impedanceStatusDetail = computed(() => statusDetail(impedanceTone.value, impedanceProgressLabel.value))

const outputImpedanceTone = computed(() => responseRunTone(outputImpedancePhase.value))
const outputImpedanceStatusHeadline = computed(() =>
  statusHeadline(outputImpedanceTone.value, outputImpedanceProgressLabel.value),
)
const outputImpedanceStatusDetail = computed(() =>
  statusDetail(outputImpedanceTone.value, outputImpedanceProgressLabel.value),
)

// The impulse runner is polled over REST rather than streamed, so its phase arrives as a name.
const impulseTone = computed(() => responseRunToneByName(impulsePhase.value))
const impulseStatusHeadline = computed(() => statusHeadline(impulseTone.value, impulseProgressLabel.value))
const impulseStatusDetail = computed(() => statusDetail(impulseTone.value, impulseProgressLabel.value))

const {
  running: impedanceRunning,
  phase: impedancePhase,
  pointsMeasured: impedancePointsMeasured,
  pointCount: impedancePointCount,
  averagesTaken: impedanceAveragesTaken,
  averageCount: impedanceAverageCount,
  traces: impedanceTraces,
  error: impedanceError,
  warning: impedanceWarning,
  progressLabel: impedanceProgressLabel,
  remainingLabel: impedanceRemainingLabel,
  generatorAmpDbv: impedanceGeneratorAmpDbv,
  binHz: impedanceBinHz,
  referenceOhms: impedanceReferenceOhms,
  selectedStimulus: impedanceStimulus,
  start: startImpedance,
  cancel: cancelImpedanceRun,
  clear: clearImpedanceRun,
  refresh: refreshImpedance,
  switchOwner: switchImpedanceOwner,
} = useImpedance()

/** A calibration capture leaves its standard on screen; it is not a result. The server refuses it too. */
const impedanceShowsAStandard = computed(
  () => impedanceTraces.value.length > 0 && impedanceTraces.value.every((t) => t.kind === 'OpenCal' || t.kind === 'ShortCal'),
)

const {
  status: impulseStatus,
  phase: impulsePhase,
  progressLabel: impulseProgressLabel,
  remainingLabel: impulseRemainingLabel,
  averagesTaken: impulseAveragesTaken,
  averageCount: impulseAverageCount,
  generatorAmpDbv: impulseGeneratorAmpDbv,
  binHz: impulseBinHz,
  running: impulseRunning,
  traces: impulseTraces,
  impulse: impulseTrace,
  harmonics: impulseHarmonics,
  gateResolutionHz: impulseGateResolutionHz,
  driftResidual: impulseDriftResidual,
  reference: impulseReference,
  refresh: refreshImpulse,
  start: startImpulse,
  cancel: cancelImpulse,
  clear: clearImpulse,
  switchOwner: switchImpulseOwner,
  refreshReferences: refreshLoopbackReferences,
  csdSurface: impulseCsdSurface,
  burstSurface: impulseBurstSurface,
  runError: impulseError,
  runWarning: impulseWarning,
  decayError: impulseDecayError,
  decayComputing: impulseDecayComputing,
  computeCsd: computeImpulseCsd,
  computeBurstDecay: computeImpulseBurstDecay,
  computeStoredCsd: computeStoredImpulseCsd,
  computeStoredBurstDecay: computeStoredImpulseBurstDecay,
  invalidateDecay: invalidateImpulseDecay,
  csdExtras: impulseCsdExtras,
  burstExtras: impulseBurstExtras,
  computeExtraCsd: computeExtraImpulseCsd,
  computeExtraBurstDecay: computeExtraImpulseBurstDecay,
  pruneDecayExtras: pruneImpulseDecayExtras,
  stepResults: impulseStepResults,
  energyResults: impulseEnergyResults,
  analysisError: impulseAnalysisError,
  computeAnalyses: computeImpulseAnalyses,
} = useImpulseResponse()

// Which screen the main pane shows. App.vue used to render the FFT view for any selected type,
// which was fine while FFTSpectrum was the only kind. The two sweep kinds share one screen —
// identical layout, identical chart, identical history and preview rail — and differ only in which
// config panel is mounted and what the chart's x axis plots.
const isSweepKind = computed(() => isSweepKindName(currentType.value?.kind))
const isAmplitudeSweep = computed(() => isAmplitudeSweepKind(currentType.value?.kind))

// The frequency response is a third screen rather than a variant of the sweep one: it shares the
// three-column layout but nothing else — its own runner, its own endpoints, and a readout table the
// sweeps have no equivalent of.
//
// Two kinds land on it. A chirp and a stepped sine are acquired completely differently but produce
// the same three curves, so they share the chart, the readout, the display rail, the save path and
// the history overlay — everything below keys off this. Only three things have to tell them apart:
// which config panel is mounted, whether RUN can repeat, and whether coherence means anything.
const isFrequencyResponse = computed(() => isFrequencyResponseKind(currentType.value?.kind))
const isSteppedResponse = computed(() => isSteppedResponseKind(currentType.value?.kind))
const isChirpResponse = computed(() => isFrequencyResponse.value && !isSteppedResponse.value)

/**
 * The response chart's pinned frequency — a click freezes the cursor readout, and on the stepped
 * screen the two preview charts in the rail with it (see FrequencyResponseChart's `cursorPin`).
 *
 * <p>Owned here rather than in the chart for the reason the sweep screen's is: the whole point of a
 * pin is that it outlives the pointer leaving the plot, which is exactly what reaching for a
 * preview's expand button does. Joost, 2026-10-11.</p>
 *
 * <p>Dropped when the measurement changes — a frequency from another run's grid would freeze this
 * one's rail on an arbitrary point — and when the curves are cleared. Kept across a re-run, so the
 * same frequency can be watched before and after a change to the DUT.</p>
 */
const pinnedResponseHz = ref<number | null>(null)
function onResponseCursorPin(freqHz: number | null) {
  pinnedResponseHz.value = freqHz
}

/**
 * The hovered frequency, which the pin beats — the sweep screen's `hoveredSweepX`, one screen
 * along. Transient by construction: the chart emits null the moment the pointer leaves the plot,
 * which is what sends the rail back to the last point measured.
 */
const hoveredResponseHz = ref<number | null>(null)
function onResponseCursorX(freqHz: number | null) {
  hoveredResponseHz.value = freqHz
}

watch(currentTypeId, () => {
  pinnedResponseHz.value = null
  hoveredResponseHz.value = null
})

// The frequency response's Readouts tab (response/readoutTiles.ts): the Measurements tab's figures,
// read off the same curve at the same reference band, and the curve at the chart's cursor -- the
// pinned frequency, else the hovered one. One set for both "inputs", a response reading being the
// measurement's.
const { bandwidthReferenceLowHz: responseRefLowHz, bandwidthReferenceHighHz: responseRefHighHz } = useBandwidthReference()
const responseReadoutTileSet = computed(() => {
  const trace = primaryResponseTrace(responseTraces.value, responseView.value, responseShowLeft.value)
  const delayTrace = delayResponseTrace(responseTraces.value, responseView.value, responseShowLeft.value, effectiveResponsePhaseKind.value)
  const delays = delayTrace ? delayReadings(delayTrace, { lowHz: responseRefLowHz.value, highHz: responseRefHighHz.value }) : null
  const freqHz = pinnedResponseHz.value ?? hoveredResponseHz.value
  const tiles = responseReadoutTiles(trace, delays, delayTrace, freqHz !== null ? { freqHz } : null)
  return { L: tiles, R: tiles }
})
const responseReadoutLabel = computed(() =>
  pinnedResponseHz.value !== null
    ? `Cursor tiles: at the pinned frequency, ${formatHz(pinnedResponseHz.value)} — click it again on the chart to release it`
    : hoveredResponseHz.value !== null
      ? `Cursor tiles: at the cursor, ${formatHz(hoveredResponseHz.value)} — click the chart to pin a frequency`
      : 'Cursor tiles: move the pointer over the chart, or click it to pin a frequency',
)

/**
 * The point each input's preview charts draw: the one being measured while a stepped run is going,
 * the pinned one once it is pinned, the hovered one while the pointer is on the chart, and
 * otherwise the last point measured.
 *
 * <p>Exactly `selectedSweepPointFor`'s precedence, and for the same reason it has one. The hover
 * case was deliberately left out on 2026-10-11 — "the pin is what this screen was asked for" —
 * which made this rail the one per-point rail in the app that did not follow the pointer; asked
 * for 2026-10-23, since the two screens are read the same way.</p>
 */
function selectedResponsePreview(channel: number) {
  const onChannel = responsePreviews.value.filter((p) => p.channel === channel)
  if (onChannel.length === 0) return null

  if (responseRunning.value) return onChannel[onChannel.length - 1]

  const target = pinnedResponseHz.value ?? hoveredResponseHz.value ?? onChannel[onChannel.length - 1].freqHz
  return nearestSweepPoint(responsePreviews.value, channel, target, (p) => p.freqHz)
}

const responseSelectedLeft = computed(() => selectedResponsePreview(0))
const responseSelectedRight = computed(() => selectedResponsePreview(1))

/**
 * The checked history runs whose previews this screen can draw: visible, of the stepped kind, and
 * actually carrying captures — a stepped result saved before they were recorded comes back with
 * none, and an empty pair on screen says nothing.
 */
const visibleResponsePreviewOverlays = computed(() =>
  overlays.value.filter((o) => o.visible && o.responsePreviews?.length && isSteppedResponseKind(o.detail.kind)),
)

/**
 * selectedResponsePreview's counterpart for a stored run — never "running", so it follows the pin
 * and then the hover. It has to move with the live one or a stacked pair would be read at two
 * different frequencies, which is the comparison those previews exist for.
 */
function selectedResponsePreviewForOverlay(overlay: OverlayEntry, channel: number) {
  const points = overlay.responsePreviews ?? []
  const onChannel = points.filter((p) => p.channel === channel)
  if (onChannel.length === 0) return null

  const target = pinnedResponseHz.value ?? hoveredResponseHz.value ?? onChannel[onChannel.length - 1].freqHz
  return nearestSweepPoint(points, channel, target, (p) => p.freqHz)
}

/**
 * The y window the stepped screen's spectrum previews share while their Fit-all toggle is on: every
 * point of the live run and of every checked history run, so reading one stacked preview against
 * another is a comparison on one axis — the sweep screen's rule, for its reason.
 */
const responsePreviewFitRange = computed(() =>
  fitPreviewAxis([
    ...responsePreviews.value.map((p) => p.previewFft),
    ...visibleResponsePreviewOverlays.value.flatMap((o) => (o.responsePreviews ?? []).map((p) => p.previewFft)),
  ]),
)

/** The same, in volts, for the oscilloscope previews underneath them. */
const responseScopeFitRange = computed(() =>
  fitScopePreviewAxis([
    ...responsePreviews.value.map((p) => p.previewScope),
    ...visibleResponsePreviewOverlays.value.flatMap((o) => (o.responsePreviews ?? []).map((p) => p.previewScope)),
  ]),
)

// A fourth screen. It shares the chirp with the response screen and even redraws its gated magnitude
// with the same chart, but the impulse itself, the gate and the harmonic curves have no counterpart
// there, and the two run through different endpoints — so it keys off its own flag rather than
// becoming a third arm of isFrequencyResponse.
const isImpulseResponse = computed(() => isImpulseResponseKind(currentType.value?.kind))

// A fifth screen. It shares the chirp and the storage rows with the response screen, but it reports
// ohms rather than a gain and it has a fixture calibration of its own, so like the impulse screen it
// keys off its own flag rather than becoming a third arm of isFrequencyResponse.
const isImpedance = computed(() => isImpedanceKind(currentType.value?.kind))

// A sixth screen. It runs the stepped sine's mechanics with one generator channel off and draws its
// curves with the response chart, but it reports a channel ratio rather than a gain, has no phase,
// no reference and no bandwidth, and runs through its own endpoints — so, like impedance, it keys
// off its own flag rather than becoming a third arm of isFrequencyResponse.
const isCrosstalk = computed(() => isCrosstalkKind(currentType.value?.kind))

// A seventh screen. Its Zout curve is an impedance curve drawn by the impedance chart, but the
// runner, the two-pass flow with its pause, the readings and the settings are its own — so, like
// impedance and crosstalk, it keys off its own flag.
const isOutputImpedance = computed(() => isOutputImpedanceKind(currentType.value?.kind))
const isOscilloscope = computed(() => isOscilloscopeKind(currentType.value?.kind))

// An eighth: a stereo pot followed while it is turned by hand. Its own runner, store, chart and
// panels; nothing shared with the curve families but the drawer.
const isPotTracking = computed(() => isPotTrackingKind(currentType.value?.kind))

// A ninth: a DUT watched over time. Its own runner, store, chart and panels, pot tracking's shape.
const isMonitor = computed(() => isMonitorKind(currentType.value?.kind))

// A tenth: a stage's noise referred to its input -- a gain pass, a pause with the input shorted, a
// noise pass. Its own runner, store, chart and panels, the monitor's shape.
const isInputNoise = computed(() => isInputNoiseKind(currentType.value?.kind))

// An eleventh: a balanced input's common-mode rejection -- a differential pass, a pause to tie hot
// and cold together, a common-mode pass. Input noise's shape.
const isCmrr = computed(() => isCmrrKind(currentType.value?.kind))

// A twelfth: a test tone's speed -- frequency-demodulated from the raw stream, not read off FFT
// records. One pass, no pause.
const isWowFlutter = computed(() => isWowFlutterKind(currentType.value?.kind))
// The FFT screen: the `v-else` at the end of the template's chain of screens, so it is that chain's
// negation, arm for arm, rather than a kind test that could disagree with which screen is drawn.
// It decides whether Run/Single/Stop sit in the measurement bar (the icon-rail frame, 2026-12-08)
// or at the top of the screen's own settings rail (every screen not yet ported to it).
const isFftScreen = computed(
  () =>
    !isImpulseResponse.value &&
    !isFrequencyResponse.value &&
    !isOscilloscope.value &&
    !isCrosstalk.value &&
    !isOutputImpedance.value &&
    !isPotTracking.value &&
    !isMonitor.value &&
    !isInputNoise.value &&
    !isCmrr.value &&
    !isWowFlutter.value &&
    !isImpedance.value &&
    !isSweepKind.value,
)

// Whether the FFT screen's oscilloscope is on screen, told to the server: it takes the THD
// residual's sine fit -- 6-19 ms a tick for two channels -- only while some client shows the chart,
// so a Residual box left ticked under a hidden oscilloscope, or on another screen, costs nothing.
watch(
  () => currentType.value?.kind === FFT_SPECTRUM_KIND && chartShowOscilloscope.value,
  (shown) => setScopeShown(shown),
  { immediate: true },
)
// And whether the Meters tab is on: the server runs the meters' ballistics only while some client
// draws them.
watch(
  () => currentType.value?.kind === FFT_SPECTRUM_KIND && chartShowMeters.value,
  (shown) => setMetersShown(shown),
  { immediate: true },
)
watch(
  () => currentType.value?.kind === FFT_SPECTRUM_KIND && chartShowGoniometer.value,
  (shown) => setGoniometerShown(shown),
  { immediate: true },
)

const {
  running: outputImpedanceRunning,
  phase: outputImpedancePhase,
  pointsMeasured: outputImpedancePointsMeasured,
  pointCount: outputImpedancePointCount,
  waiting: outputImpedanceWaiting,
  trace: outputImpedanceTrace,
  traces: outputImpedanceTraces,
  error: outputImpedanceError,
  warning: outputImpedanceWarning,
  generatorAmpDbv: outputImpedanceGeneratorAmpDbv,
  inputRangeDbv: outputImpedanceInputRangeDbv,
  sampleRateHz: outputImpedanceSampleRateHz,
  loadOhms: outputImpedanceLoadOhms,
  secondLoadOhms: outputImpedanceSecondLoadOhms,
  nominalOhms: outputImpedanceNominalOhms,
  rightChannelIsReference: outputImpedanceReferenced,
  firstGainAt1kDb: outputImpedanceFirstGainAt1kDb,
  secondGainAt1kDb: outputImpedanceSecondGainAt1kDb,
  resolutionOhms: outputImpedanceResolutionOhms,
  unresolvedHz: outputImpedanceUnresolvedHz,
  progressLabel: outputImpedanceProgressLabel,
  remainingLabel: outputImpedanceRemainingLabel,
  start: startOutputImpedance,
  continueRun: continueOutputImpedanceRun,
  cancel: cancelOutputImpedanceRun,
  clear: clearOutputImpedanceRun,
  refresh: refreshOutputImpedance,
  switchOwner: switchOutputImpedanceOwner,
} = useOutputImpedance()

// Potentiometer tracking: one status, kept current by a long poll while its screen is open -- see
// usePotTracking. Its run never ends on its own, so the status strip has no fraction to fill.
const {
  status: potTrackingStatus,
  running: potTrackingRunning,
  tone: potTrackingTone,
  progressLabel: potTrackingProgressLabel,
  startPolling: startPotTrackingPoll,
  stopPolling: stopPotTrackingPoll,
  refresh: refreshPotTracking,
  start: startPotTracking,
  captureReference: capturePotTrackingReferenceRun,
  cancel: cancelPotTrackingRun,
  clear: clearPotTrackingRun,
  switchOwner: switchPotTrackingOwner,
} = usePotTracking()
const potTrackingStatusHeadline = computed(() => statusHeadline(potTrackingTone.value, potTrackingProgressLabel.value))
const potTrackingStatusDetail = computed(() => statusDetail(potTrackingTone.value, potTrackingProgressLabel.value))
/** The figures at the right of the status strip: the tone, its level and the range the run is held at. */
const potTrackingRunSettings = computed(() => {
  const s = potTrackingStatus.value
  if (!s || s.sampleRateHz <= 0 || (s.pointCount === 0 && !s.running)) return null
  const parts = [`${s.frequencyHz.toFixed(0)} Hz`, `${s.generatorAmpDbv.toFixed(1)} dBV`, `${s.fftSize} pts`]
  if (s.inputRangeDbv !== null) parts.push(`range ${s.inputRangeDbv} dBV`)
  return parts.join(' · ')
})

// The monitor: one status with every reading, kept current by a long poll while its screen is open
// -- see useMonitor.
const {
  status: monitorStatus,
  running: monitorRunning,
  tone: monitorTone,
  progressLabel: monitorProgressLabel,
  fraction: monitorFraction,
  startPolling: startMonitorPoll,
  stopPolling: stopMonitorPoll,
  refresh: refreshMonitor,
  start: startMonitor,
  cancel: cancelMonitorRun,
  clear: clearMonitorRun,
  switchOwner: switchMonitorOwner,
} = useMonitor()
const monitorStatusHeadline = computed(() => statusHeadline(monitorTone.value, monitorProgressLabel.value))
const monitorStatusDetail = computed(() => statusDetail(monitorTone.value, monitorProgressLabel.value))
/** The figures at the right of the status strip: what is played, how often, and the range it is held at. */
const monitorRunSettings = computed(() => {
  const s = monitorStatus.value
  if (!s || s.sampleRateHz <= 0 || (s.pointCount === 0 && !s.running)) return null
  const parts =
    s.stimulus === 'Tone'
      ? [`${s.frequencyHz.toFixed(0)} Hz`, `${s.generatorAmpDbv.toFixed(1)} dBV`]
      : ['generator off']
  parts.push(`every ${s.intervalS} s`, s.durationS > 0 ? `for ${formatElapsed(s.durationS)}` : 'until stopped')
  if (s.inputRangeDbv !== null) parts.push(`range ${s.inputRangeDbv} dBV`)
  return parts.join(' · ')
})

// Input-referred noise: one status with both passes' curves, kept current by a long poll while its
// screen is open -- see useInputNoise.
const {
  status: inputNoiseStatus,
  running: inputNoiseRunning,
  waiting: inputNoiseWaiting,
  waitingFor: inputNoiseWaitingFor,
  tone: inputNoiseTone,
  progressLabel: inputNoiseProgressLabel,
  fraction: inputNoiseFraction,
  startPolling: startInputNoisePoll,
  stopPolling: stopInputNoisePoll,
  refresh: refreshInputNoise,
  start: startInputNoise,
  continueRun: continueInputNoiseRun,
  cancel: cancelInputNoiseRun,
  clear: clearInputNoiseRun,
  switchOwner: switchInputNoiseOwner,
} = useInputNoise()
const inputNoiseStatusHeadline = computed(() => statusHeadline(inputNoiseTone.value, inputNoiseProgressLabel.value))
const inputNoiseStatusDetail = computed(() => statusDetail(inputNoiseTone.value, inputNoiseProgressLabel.value))
/** The figures at the right of the status strip: the drive, the ranges each pass held, the band. */
const inputNoiseRunSettings = computed(() => {
  const s = inputNoiseStatus.value
  if (!s || s.sampleRateHz <= 0 || (!s.curves && !s.running)) return null
  const parts = [`${s.generatorAmpDbv.toFixed(1)} dBV`]
  if (s.inputRangeDbv !== null) parts.push(`gain range ${s.inputRangeDbv} dBV`)
  if (s.noiseInputRangeDbv !== null) parts.push(`noise range ${s.noiseInputRangeDbv} dBV`)
  parts.push(`${Math.round(s.bandLowHz)} Hz – ${s.bandHighHz >= 1000 ? `${+(s.bandHighHz / 1000).toFixed(1)} kHz` : `${Math.round(s.bandHighHz)} Hz`}`)
  return parts.join(' · ')
})

// CMRR: one status with both passes' gains, kept current by a long poll while its screen is open --
// see useCmrr.
const {
  status: cmrrStatus,
  running: cmrrRunning,
  waiting: cmrrWaiting,
  waitingFor: cmrrWaitingFor,
  tone: cmrrTone,
  progressLabel: cmrrProgressLabel,
  fraction: cmrrFraction,
  startPolling: startCmrrPoll,
  stopPolling: stopCmrrPoll,
  refresh: refreshCmrr,
  start: startCmrr,
  continueRun: continueCmrrRun,
  cancel: cancelCmrrRun,
  clear: clearCmrrRun,
  switchOwner: switchCmrrOwner,
} = useCmrr()
const cmrrStatusHeadline = computed(() => statusHeadline(cmrrTone.value, cmrrProgressLabel.value))
const cmrrStatusDetail = computed(() => statusDetail(cmrrTone.value, cmrrProgressLabel.value))
/** The figures at the right of the status strip: both drives and the range each pass held. */
const cmrrRunSettings = computed(() => {
  const s = cmrrStatus.value
  if (!s || s.sampleRateHz <= 0 || (!s.curves && !s.running)) return null
  const parts = [`diff ${s.differentialGeneratorDbv.toFixed(1)} dBV`, `cm ${s.commonModeDriveDbv.toFixed(1)} dBV${s.outputBalanced ? ' (OUT+)' : ''}`]
  if (s.differentialInputRangeDbv !== null) parts.push(`diff range ${s.differentialInputRangeDbv} dBV`)
  if (s.commonModeInputRangeDbv !== null) parts.push(`cm range ${s.commonModeInputRangeDbv} dBV`)
  return parts.join(' · ')
})
// Wow and flutter: one status with both inputs' analysis, kept current by a long poll while its
// screen is open -- see useWowFlutter.
const {
  status: wowFlutterStatus,
  running: wowFlutterRunning,
  tone: wowFlutterTone,
  progressLabel: wowFlutterProgressLabel,
  fraction: wowFlutterFraction,
  startPolling: startWowFlutterPoll,
  stopPolling: stopWowFlutterPoll,
  refresh: refreshWowFlutter,
  start: startWowFlutter,
  cancel: cancelWowFlutterRun,
  clear: clearWowFlutterRun,
  switchOwner: switchWowFlutterOwner,
} = useWowFlutter()
const wowFlutterStatusHeadline = computed(() => statusHeadline(wowFlutterTone.value, wowFlutterProgressLabel.value))
const wowFlutterStatusDetail = computed(() => statusDetail(wowFlutterTone.value, wowFlutterProgressLabel.value))
/** The figures at the right of the status strip: the tone read against, where it came from, the range held. */
const wowFlutterRunSettings = computed(() => {
  const s = wowFlutterStatus.value
  if (!s || s.sampleRateHz <= 0 || (!s.left && !s.right && !s.running)) return null
  const parts = [`${s.carrierHz.toFixed(s.carrierHz % 1 === 0 ? 0 : 2)} Hz`, s.source === 'PlayTone' ? `played at ${s.generatorAmpDbv.toFixed(1)} dBV` : s.source === 'PlayFile' ? `file played at ${s.generatorAmpDbv.toFixed(1)} dBV rms` : 'from the input']
  if (s.inputRangeDbv !== null) parts.push(`range ${s.inputRangeDbv} dBV`)
  return parts.join(' · ')
})
const { mainsFrequencyHz, load: loadMainsFrequency } = useMainsFrequency()
void loadMainsFrequency()

/**
 * A stepped-sine impedance run is single-shot, so the continuous RUN button goes away and the
 * remaining one carries the whole width — the stepped-sine response screen's model, and for its
 * reason: a run that walks a grid of tones is minutes long, and repeating it until stopped is not a
 * mode anyone wants. The server rejects it too, so leaving the button visible would only offer a
 * 400.
 */
const impedanceIsStepped = computed(() => isImpedance.value && impedanceStimulus.value === 'SteppedSine')

// One runner holds one set of points, and the two screens cannot read each other's: see useSweep's
// own `viewAxis`. Kept in step with the selected type rather than set on navigation, so a reload
// straight onto either screen is right on the first frame.
watch(
  isAmplitudeSweep,
  (amplitude) => {
    sweepViewAxis.value = amplitude ? 'Amplitude' : 'Frequency'
  },
  { immediate: true },
)

// The small FFT/oscilloscope preview charts below the sweep rail: while a sweep is running they
// track the point each channel just measured (points arrive frequency-sorted and a sweep always
// steps upward, so the last one on a channel is the most recent); once it's done they follow
// ThdSweepChart's cursor instead, falling back to each channel's own last point until something
// is hovered. Both channels are computed independently and always passed to both charts — a
// channel with no points (never part of this sweep, i.e. disabled in the generator) resolves to
// null and the charts simply draw nothing for it, rather than this deciding up front which one
// channel to show.
const hoveredSweepX = ref<number | null>(null)
function onSweepCursorX(x: number | null) {
  hoveredSweepX.value = x
}

/**
 * The pinned point, which beats the hover everywhere below — a click on the sweep chart freezes the
 * two preview charts and the metrics rows on one measurement until it is released (see
 * ThdSweepChart's `cursorPin`).
 *
 * <p>It lives here rather than in the chart because the whole point of it is to outlive the pointer
 * leaving the plot: reaching for the expand button on one of the previews is exactly that, and it
 * used to reset them to the last point measured just as the user went to look closer. Joost,
 * 2026-10-10.</p>
 */
const pinnedSweepX = ref<number | null>(null)
function onSweepCursorPin(x: number | null) {
  pinnedSweepX.value = x
}

/** The x accessor the chart is currently plotting with — what "nearest to the cursor" is measured along. */
function sweepXOf(point: ThdSweepPoint): number {
  return sweepXValue(point, sweepChartXAxis.value)
}

function selectedSweepPointFor(channel: number) {
  const onChannel = sweepPoints.value.filter((p) => p.channel === channel)
  if (onChannel.length === 0) return null

  if (sweepRunning.value) return onChannel[onChannel.length - 1]

  const target = pinnedSweepX.value ?? hoveredSweepX.value ?? sweepXOf(onChannel[onChannel.length - 1])
  return nearestSweepPoint(sweepPoints.value, channel, target, sweepXOf)
}

const sweepSelectedLeft = computed(() => selectedSweepPointFor(0))
const sweepSelectedRight = computed(() => selectedSweepPointFor(1))

// The Readouts tab on a sweep screen follows the point the toolbar's chips follow once the sweep
// has stopped -- the one under the cursor, or the one a click pinned, or else the last -- and reads
// the live record while it runs, which is then the point being measured (sweep/pointTiles.ts).
const sweepReadoutPointTiles = computed(() => {
  if (sweepRunning.value || sweepPoints.value.length === 0) return null
  const family = isImdSweep.value ? 'imd' : 'thd'
  return { L: sweepPointTiles(sweepSelectedLeft.value, family), R: sweepPointTiles(sweepSelectedRight.value, family) }
})
// The sparklines' series on a sweep screen (readouts/spark.ts): each channel's points in the order
// the chart draws them, turned into tiles once per change of the points -- not per hover, which only
// moves the ring -- and the index of the point the readings are of.
const sweepSparkPoints = computed(() => {
  const byX = (ch: number) => sweepPoints.value.filter((p) => p.channel === ch).sort((a, b) => sweepXOf(a) - sweepXOf(b))
  return { L: byX(0), R: byX(1) }
})
const sweepSparkTiles = computed(() => {
  const family = isImdSweep.value ? 'imd' : 'thd'
  const tilesOf = (list: ThdSweepPoint[]) => (list.length > 0 ? list.map((p) => sweepPointTiles(p, family)!) : null)
  return { L: tilesOf(sweepSparkPoints.value.L), R: tilesOf(sweepSparkPoints.value.R) }
})
const sweepReadoutSparkSeries = computed(() => {
  if (sweepPoints.value.length === 0) return null
  const ringed = (list: ThdSweepPoint[], selected: ThdSweepPoint | null) => {
    const i = selected ? list.indexOf(selected) : -1
    return i >= 0 ? i : null
  }
  return {
    ...sweepSparkTiles.value,
    marked: { L: ringed(sweepSparkPoints.value.L, sweepSelectedLeft.value), R: ringed(sweepSparkPoints.value.R, sweepSelectedRight.value) },
    caption: sweepRunning.value
      ? 'per sweep point · ringed = being measured'
      : pinnedSweepX.value !== null
        ? 'per sweep point · ringed = pinned'
        : hoveredSweepX.value !== null
          ? 'per sweep point · ringed = at the cursor'
          : 'per sweep point · ringed = the last',
  }
})
const sweepReadoutPointLabel = computed(() => {
  const point = sweepSelectedLeft.value ?? sweepSelectedRight.value
  if (!point || !sweepReadoutPointTiles.value) return null
  const where = pinnedSweepX.value !== null ? 'At the pinned point' : hoveredSweepX.value !== null ? 'At the cursor' : 'At the last point'
  const axis = sweepChartXAxis.value
  return `${where} · ${formatSweepX(sweepXValue(point, axis), axis)} — move over the chart to read another point, click to pin one`
})

/**
 * The Spectrum/Oscilloscope preview pair drawn underneath the live one for each checked history
 * item — literally the same call ThdSweepChart's own activeOverlays makes, so the previews, the
 * cursor readings and the chart cannot disagree about which runs are on screen. An FFT result
 * checked on here has no points and is skipped; a sweep of another kind is skipped too, which is
 * the whole of overlayScope.ts's `sweepOverlayScreen`.
 */
const visibleSweepOverlays = computed(() =>
  sweepOverlays(overlays.value, sweepOverlayScreen(currentType.value?.kind)),
)

/**
 * What the Noise modulation tab reads (sweep/noiseModulation.ts): the live run, at the averages the
 * measurement is set to, then each stored result on the chart at the averages it was run with.
 */
const noiseModulationRuns = computed(() =>
  isThdAmplitudeSweep.value
    ? [
        { key: 'live', label: null, points: thdSweepPoints.value, averages: averagesFromParams(currentType.value?.paramsJson) },
        ...visibleSweepOverlays.value.map((overlay) => ({
          key: `overlay-${overlay.id}`,
          label: overlay.detail.name,
          points: overlay.sweepPoints ?? [],
          averages: averagesFromParams(overlay.detail.paramsJson),
        })),
      ]
    : [],
)

/**
 * The one y window the spectrum previews share while their Fit-all toggle is on: every point of
 * every sweep the main chart is drawing — the live run's and each checked overlay's — so hovering
 * from point to point, and reading one stacked preview against another, are both comparisons of
 * curves on the same axis. Computed whether or not the toggle is on, so switching it costs no
 * rescan and the charts never render a frame against a window that has not arrived yet; it is a
 * computed over the same arrays the chart itself watches, so it only ever recomputes when a point
 * or an overlay does.
 */
const sweepPreviewFitRange = computed(() =>
  fitPreviewAxis([
    ...sweepPoints.value.map((p) => p.previewFft),
    ...visibleSweepOverlays.value.flatMap((o) => (o.sweepPoints ?? []).map((p) => p.previewFft)),
  ]),
)

/** The same, in volts, for the oscilloscope previews underneath them. */
const sweepScopeFitRange = computed(() =>
  fitScopePreviewAxis([
    ...sweepPoints.value.map((p) => p.previewScope),
    ...visibleSweepOverlays.value.flatMap((o) => (o.sweepPoints ?? []).map((p) => p.previewScope)),
  ]),
)

// The two Fit-all toggles themselves live in the module store the preview charts read (one window
// shared by the live pair and every overlay's), but they are this screen's display state like the
// sweep* refs below: saved into the measurement type's params_json, restored with it, and dirtying
// it when changed.
const { fitAllSpectra: sweepFitPreviewSpectrum, fitAllScopes: sweepFitPreviewScope } = useSweepPreviewFit()

/**
 * The checked history items one curve screen may draw: visible, carrying curves, and of a kind that
 * belongs on that screen — see measurements/overlayScope.ts for why the last clause is not optional.
 */
function curveOverlaysFor(screen: CurveOverlayScreen): OverlayEntry[] {
  // Shared with the History rail, which colours its swatches by position in this same list.
  return visibleCurveOverlays(overlays.value, screen)
}

/**
 * The checked history items the scope chart draws as reference traces.
 *
 * <p>Its own filter rather than <code>curveOverlaysFor</code>'s, because what a scope reference
 * carries is a <code>scopeRecord</code> — a slice of a stored capture — and not curves out of
 * <code>response_trace</code>. The kind test is the same one and for the same reason.</p>
 */
const visibleScopeOverlays = computed<OverlayEntry[]>(() =>
  overlays.value.filter(
    (o) => o.visible && o.scopeRecord != null && curveOverlayScreen(o.detail.kind) === 'Oscilloscope',
  ),
)

/**
 * The same filter for the response screens — and split by **kind**, for the reason the impedance
 * one below is.
 *
 * <p>Three kinds store their curves as `response_trace` rows and read back through one reader into
 * `responseTraces`: a frequency response, an impulse response (its gated magnitude and phase) and a
 * crosstalk run. Two of them even use the same trace kinds — an impulse result's gated response is
 * a `Left` and a `Gain` curve, exactly what the chirp screen draws — so a filter on the field alone
 * cannot tell them apart. Overlays deliberately stay loaded when you move between measurements, so
 * an impulse result checked on for its gated response and its group delay then appeared on the next
 * frequency-response chart, legend and all, with no row in that screen's History to uncheck it from.
 * Reported 2026-09-25.</p>
 *
 * <p>The chirp and the stepped sine have <b>a screen each</b>, so this one follows the open
 * measurement's kind. They shared one list until 2026-10-23, on the reasoning that they measure
 * the same curve — see `curveOverlayScreen` for why that comparison, real as it is, is not worth
 * a chirp's history item appearing on a stepped chart with no row anywhere to uncheck it from.</p>
 */
const visibleResponseOverlays = computed(() =>
  curveOverlaysFor(isSteppedResponse.value ? 'SteppedResponse' : 'Response'),
)

/** The same for the impulse screen's gated-response view: its own kind's runs, and never a chirp's. */
const visibleImpulseResponseOverlays = computed(() => curveOverlaysFor('ImpulseResponse'))

/**
 * The same for the crosstalk screen. Its chart asks for the two crosstalk trace kinds, which no
 * other kind stores, so this was already safe in the drawing — but stating the kind keeps all three
 * response screens answering the same question in the same place.
 */
const visibleCrosstalkOverlays = computed(() => curveOverlaysFor('Crosstalk'))

/**
 * Checked history items carrying an ohms curve — and split by **kind**, not by shape alone.
 *
 * <p>An output-impedance result's `zout` row is an `ImpedanceTrace` like any other (that is what lets
 * one chart draw both), so a filter on `impedanceTraces` alone matches it from the impedance screen
 * too. Overlays deliberately stay loaded when you move between measurements, so after a damping-factor
 * run its curve appeared on the Jamo's impedance chart, legend and all, with no row in that screen's
 * History to uncheck it from — an amplifier's source impedance drawn as a loudspeaker's. Reported
 * 2026-09-25.</p>
 *
 * <p>These two are different quantities that share a unit, so unlike the response screens — where a
 * crosstalk overlay is skipped because the chart asks for a `Gain` trace it does not have — nothing
 * downstream can tell them apart. The kind is the only thing that can.</p>
 */
const visibleImpedanceOverlays = computed(() => curveOverlaysFor('Impedance'))

/** The same for the damping-factor screen: its own kind's runs, and never a one-port impedance. */
const visibleOutputImpedanceOverlays = computed(() => curveOverlaysFor('OutputImpedance'))
const visiblePotTrackingOverlays = computed(() => curveOverlaysFor('PotTracking'))
const visibleMonitorOverlays = computed(() => curveOverlaysFor('Monitor'))
const visibleInputNoiseOverlays = computed(() => curveOverlaysFor('InputNoise'))
const visibleCmrrOverlays = computed(() => curveOverlaysFor('Cmrr'))
const visibleWowFlutterOverlays = computed(() => curveOverlaysFor('WowFlutter'))

/**
 * The same filter for the impulse waveform. Gated on the trace actually being there, so a result of
 * another kind checked on while this screen is open — or an impulse result that stored none — is
 * skipped rather than drawn empty.
 */
const visibleImpulseOverlays = computed(() => overlays.value.filter((o) => o.visible && o.impulseTrace))

/** The same for the harmonic curves, which a stored impulse result carries separately from its waveform. */
const visibleHarmonicOverlays = computed(() => overlays.value.filter((o) => o.visible && o.harmonicCurves?.length))

/**
 * selectedSweepPointFor's counterpart for a stored overlay: never "running" (it's a saved result),
 * so it always follows the chart cursor, falling back to the channel's last point when nothing is
 * hovered — same fallback selectedSweepPointFor uses once a live sweep is done.
 */
function selectedSweepPointForOverlay(overlay: OverlayEntry, channel: number) {
  const onChannel = (overlay.sweepPoints ?? []).filter((p) => p.channel === channel)
  if (onChannel.length === 0) return null

  const target = pinnedSweepX.value ?? hoveredSweepX.value ?? sweepXOf(onChannel[onChannel.length - 1])
  return nearestSweepPoint(overlay.sweepPoints ?? [], channel, target, sweepXOf)
}

/**
 * The same per-channel selection for every checked history result, for ThdSweepChart's metrics
 * table — the stored counterpart of sweepSelectedLeft/Right, resolved here rather than in the
 * chart so one function decides what "the selected point" means for the metrics, the preview
 * charts and the live readout alike.
 */
const sweepOverlaySelections = computed(() =>
  visibleSweepOverlays.value.map((overlay) => ({
    id: overlay.id,
    name: overlay.detail.name,
    left: selectedSweepPointForOverlay(overlay, 0),
    right: selectedSweepPointForOverlay(overlay, 1),
  })),
)

// Chart display preferences. Local view state, persisted into the measurement type's params_json
// alongside the sweep's own run settings — see applyStoredSweepDisplay/buildTypeParamsJson below.
const sweepUnit = ref<SweepUnit>('percent')
const sweepShowNoiseFloor = ref(false)

// Per-trace visibility. THD/D2/D3 on by default; D4/D5/D6+ and noise floor start off, per Joost.
// Magnitude only appears on the dB axis and starts off.
const sweepShowMagnitude = ref(false)
const sweepShowThd = ref(true)
const sweepShowD2 = ref(true)
const sweepShowD3 = ref(true)
const sweepShowD4 = ref(false)
const sweepShowD5 = ref(false)
const sweepShowD6Plus = ref(false)
const sweepShowThdN = ref(false)
const sweepShowSnr = ref(false)
const sweepShowLeft = ref(true)
const sweepShowRight = ref(false)
const sweepThickLines = ref(true)
const sweepShowDataPoints = ref(false)
// The maximum-output reading (sweep/maxOutput.ts): the THD-vs-amplitude screen's alone.
const sweepShowMaxOutput = ref(true)
const sweepMaxOutputCriterion = ref<MaxOutputCriterion>(DEFAULT_MAX_OUTPUT_SPEC.criterion)
const sweepMaxOutputPercent = ref(DEFAULT_MAX_OUTPUT_SPEC.percent)
/** The open measurement is a THD-vs-amplitude sweep, the one screen the maximum output is read on. */
const isThdAmplitudeSweep = computed(() => currentType.value?.kind === THD_VS_AMPLITUDE_KIND)
/** The threshold the chart reads the maximum output at, or null on a screen that does not read one. */
const sweepMaxOutputSpec = computed<MaxOutputSpec | null>(() =>
  isThdAmplitudeSweep.value ? { criterion: sweepMaxOutputCriterion.value, percent: sweepMaxOutputPercent.value } : null,
)

// Axis bounds, in percent for y and Hz for x. 10% down to 0.00001% covers everything from a
// clipping tube stage to the analyzer's own residual without touching the dropdowns.
const sweepYMaxPercent = ref(10)
const sweepYMinPercent = ref(0.00001)
const sweepXFromHz = ref(10)
const sweepXToHz = ref(20000)

/**
 * Which quantity the amplitude screen's x axis plots. Output voltage by default, matching the
 * previous app. Ignored entirely on the frequency screen, where the axis is not a choice —
 * `sweepChartXAxis` below is what the chart and the display panel actually read.
 */
const sweepAmplitudeXAxis = ref<SweepXAxis>('outputVolt')

/**
 * X bounds for the amplitude screen, one pair *per axis choice* rather than one pair shared.
 * The three axes are in two different units and three different ranges — a window of 1 mV to 10 V
 * means nothing in watts — so a single pair would leave the chart empty every time the axis was
 * switched, and re-Autofitting would be mandatory rather than a convenience.
 */
const sweepAmplitudeBounds = reactive<Record<string, { from: number; to: number }>>({
  outputVolt: { from: 0.001, to: 10 },
  outputWatt: { from: 0.000001, to: 100 },
  inputVolt: { from: 0.001, to: 10 },
})

/** The axis the chart is on right now: the amplitude screen's choice, or plain frequency. */
const sweepChartXAxis = computed<SweepXAxis>({
  get: () => (isAmplitudeSweep.value ? sweepAmplitudeXAxis.value : 'frequency'),
  set: (value) => {
    // The frequency screen hides the selector, so this can only ever be written from the amplitude
    // one; guarded anyway so a stray write cannot leave that screen on a volt axis.
    if (isAmplitudeSweep.value && value !== 'frequency') sweepAmplitudeXAxis.value = value
  },
})

/**
 * A pin is an x value on a particular sweep's grid, so it has to be dropped whenever that grid
 * stops being what is on screen: a different measurement, or the amplitude screen's axis dropdown
 * (a figure in volts means nothing in hertz, and a pin left over would freeze the previews on an
 * arbitrary point of the new axis). Clearing drops it too — see clearSweep. A re-run deliberately
 * does *not*: re-running the same sweep to watch one point is a real bench action, the previews
 * follow the running sweep regardless (see selectedSweepPointFor), and the chart header says a pin
 * is up the whole time. Unlike the hover, nothing drops it on its own.
 */
watch([currentTypeId, sweepChartXAxis], () => {
  pinnedSweepX.value = null
})

/** The x bounds for whichever axis is showing — the Hz pair, or the current amplitude axis' own pair. */
const sweepXFrom = computed<number>({
  get: () => (isAmplitudeSweep.value ? sweepAmplitudeBounds[sweepAmplitudeXAxis.value].from : sweepXFromHz.value),
  set: (value) => {
    if (isAmplitudeSweep.value) sweepAmplitudeBounds[sweepAmplitudeXAxis.value].from = value
    else sweepXFromHz.value = value
  },
})

const sweepXTo = computed<number>({
  get: () => (isAmplitudeSweep.value ? sweepAmplitudeBounds[sweepAmplitudeXAxis.value].to : sweepXToHz.value),
  set: (value) => {
    if (isAmplitudeSweep.value) sweepAmplitudeBounds[sweepAmplitudeXAxis.value].to = value
    else sweepXToHz.value = value
  },
})

// The dB axis keeps its own bounds rather than reusing the percent ones: it has to reach above
// 0 dB for the Magnitude trace, and no percentage expresses that.
const sweepYTopDb = ref(20)
const sweepYBottomDb = ref(-160)
// And the SINAD axis its own again: it counts upward, from a different reference -- sweep/display.ts.
const sweepYSinadTopDb = ref(120)
const sweepYSinadBottomDb = ref(0)
// The gain-linearity axis' window (sweep/display.ts) -- the THD-vs-amplitude screen's alone.
const sweepYLinearityTopDb = ref(1)
const sweepYLinearityBottomDb = ref(-3)

// Off by default so nothing changes for a type saved before this existed. Shared by both sweep
// kinds, same as every other ref on this screen.
const sweepAutofitOnDone = ref(false)

// Suppresses the dirty watcher below while applyStoredSweepDisplay writes these refs from a loaded
// type's stored params — loading is the opposite of an unsaved edit. Same pattern as
// SweepConfigPanel.vue's own `restoring` flag; kept separate because these refs live here, not in
// that component.
let sweepDisplayRestoring = false

watch(
  [
    sweepUnit, sweepShowNoiseFloor, sweepShowMagnitude, sweepShowThd, sweepShowD2, sweepShowD3,
    sweepShowD4, sweepShowD5, sweepShowD6Plus, sweepShowThdN, sweepShowSnr,
    sweepShowLeft, sweepShowRight, sweepThickLines,
    sweepShowDataPoints, sweepYMaxPercent, sweepYMinPercent, sweepXFromHz, sweepXToHz, sweepYTopDb,
    sweepYBottomDb, sweepYSinadTopDb, sweepYSinadBottomDb, sweepYLinearityTopDb, sweepYLinearityBottomDb, sweepAutofitOnDone, sweepAmplitudeXAxis, sweepAmplitudeBounds,
    sweepFitPreviewSpectrum, sweepFitPreviewScope,
    sweepShowMaxOutput, sweepMaxOutputCriterion, sweepMaxOutputPercent,
  ],
  () => {
    if (!sweepDisplayRestoring) markDirty()
  },
  // Deep, for sweepAmplitudeBounds: its per-axis pairs are mutated in place by the computed setters
  // above, which a shallow watcher on the reactive object would not see.
  { deep: true },
)

/**
 * Restores the sweep chart's display preferences from a loaded type's stored params_json — the
 * counterpart of SweepConfigPanel.vue's own applyStoredParams, just for the fields that live here
 * instead of in that panel's form. Guarded the same way: a parse failure (an FFT type's params, or
 * a sweep saved before these fields existed) just keeps whatever's already showing.
 */
/** The sweep chart's display state as the refs above hold it — what a live report renders the chart with. */
function currentSweepDisplay(): SweepDisplay {
  return {
    // The one display field that is not a ref of this screen's own: annotations live in the shared
    // useAnnotations singleton, because a measurement keeps one list across all of its charts. Here
    // so a note placed or edited marks the measurement dirty like every other display change, and so
    // a live report renders the chart with what is on it.
    annotations: liveAnnotations.value,
    unit: sweepUnit.value,
    showNoiseFloor: sweepShowNoiseFloor.value,
    showMagnitude: sweepShowMagnitude.value,
    showThd: sweepShowThd.value,
    showD2: sweepShowD2.value,
    showD3: sweepShowD3.value,
    showD4: sweepShowD4.value,
    showD5: sweepShowD5.value,
    showD6Plus: sweepShowD6Plus.value,
    showThdN: sweepShowThdN.value,
    showSnr: sweepShowSnr.value,
    showLeft: sweepShowLeft.value,
    showRight: sweepShowRight.value,
    thickLines: sweepThickLines.value,
    showDataPoints: sweepShowDataPoints.value,
    yMaxPercent: sweepYMaxPercent.value,
    yMinPercent: sweepYMinPercent.value,
    yTopDb: sweepYTopDb.value,
    yBottomDb: sweepYBottomDb.value,
    ySinadTopDb: sweepYSinadTopDb.value,
    ySinadBottomDb: sweepYSinadBottomDb.value,
    yLinearityTopDb: sweepYLinearityTopDb.value,
    yLinearityBottomDb: sweepYLinearityBottomDb.value,
    xFromHz: sweepXFromHz.value,
    xToHz: sweepXToHz.value,
    amplitudeXAxis: sweepAmplitudeXAxis.value,
    amplitudeBounds: Object.fromEntries(Object.entries(sweepAmplitudeBounds).map(([k, v]) => [k, { ...v }])),
    showMaxOutput: sweepShowMaxOutput.value,
    maxOutput: { criterion: sweepMaxOutputCriterion.value, percent: sweepMaxOutputPercent.value },
  }
}

function applyStoredSweepDisplay(paramsJson: string) {
  // The two records share every chart field but the x pair, so one loose shape reads both: the
  // frequency sweep stores chartXFromHz/chartXToHz in hertz, the amplitude one chartXFrom/chartXTo
  // in the selected axis' own unit, and each is applied to the state that owns it.
  type StoredDisplay = Partial<import('./api/client').ThdVsFrequencyParameters> &
    Partial<import('./api/client').ThdVsAmplitudeParameters>

  let stored: StoredDisplay
  try {
    stored = JSON.parse(paramsJson) as StoredDisplay
  } catch {
    return
  }

  sweepDisplayRestoring = true
  // The chart's own fields go through the shared restore (sweep/display.ts), which the PDF report
  // also uses to render a stored sweep — so a type restores the same on screen and on paper.
  const display = sweepDisplayFromParams(paramsJson)
  // The notes come back with the rest of the display state, and are applied even when the
  // list is empty -- a measurement that has never carried one must not be left showing the
  // previous measurement's, which is what every other field here deliberately does.
  applyLoadedAnnotations(display.annotations)
  sweepAmplitudeXAxis.value = display.amplitudeXAxis
  for (const [axis, bounds] of Object.entries(display.amplitudeBounds)) sweepAmplitudeBounds[axis] = { ...bounds }
  sweepUnit.value = display.unit
  sweepShowNoiseFloor.value = display.showNoiseFloor
  sweepShowMagnitude.value = display.showMagnitude
  sweepShowThd.value = display.showThd
  sweepShowD2.value = display.showD2
  sweepShowD3.value = display.showD3
  sweepShowD4.value = display.showD4
  sweepShowD5.value = display.showD5
  sweepShowD6Plus.value = display.showD6Plus
  sweepShowThdN.value = display.showThdN
  sweepShowSnr.value = display.showSnr
  sweepShowLeft.value = display.showLeft
  sweepShowRight.value = display.showRight
  sweepThickLines.value = display.thickLines
  sweepShowDataPoints.value = display.showDataPoints
  sweepYMaxPercent.value = display.yMaxPercent
  sweepYMinPercent.value = display.yMinPercent
  sweepXFromHz.value = display.xFromHz
  sweepXToHz.value = display.xToHz
  sweepYTopDb.value = display.yTopDb
  sweepYBottomDb.value = display.yBottomDb
  sweepYSinadTopDb.value = display.ySinadTopDb
  sweepYSinadBottomDb.value = display.ySinadBottomDb
  sweepYLinearityTopDb.value = display.yLinearityTopDb
  sweepYLinearityBottomDb.value = display.yLinearityBottomDb
  sweepShowMaxOutput.value = display.showMaxOutput
  sweepMaxOutputCriterion.value = display.maxOutput.criterion
  sweepMaxOutputPercent.value = display.maxOutput.percent
  // Absent reads as the app's own default, like every field above — never as whatever the last
  // measurement left on screen. The sweep kinds state `false` in a new type's params_json anyway.
  sweepAutofitOnDone.value = stored.chartAutofitOnDone === true
  // Absent on a type saved before the previews had a Fit all button, which now reads as *on* --
  // the default these toggles took on 2026-10-17 (see sweep/previewAxis.ts). Only an explicit
  // false survives, which is the toggle a type was deliberately saved with. Written straight
  // rather than through sweepDisplayFromParams: these belong to the rail's previews, which no
  // report draws, so SweepDisplay has nothing to say about them.
  sweepFitPreviewSpectrum.value = stored.chartFitPreviewSpectrum !== false
  sweepFitPreviewScope.value = stored.chartFitPreviewScope !== false

  void nextTick(() => {
    sweepDisplayRestoring = false
  })
}

// The measurement's own line styles for every kind but the FFT screen, which restores them from
// `loadedParams` with its other fields. One watcher rather than a line in each kind's restore,
// because `buildTypeParamsJson` writes the store for every kind: a kind that did not restore would
// save the previous measurement's colours under its own name. A type with none clears the store.
// Keyed on the measurement and not on its params_json, which every autosave rewrites: an autosave
// landing after a second change would otherwise put the first one back.
watch(
  () => {
    const type = currentType.value
    return type && type.kind !== FFT_SPECTRUM_KIND ? type.id : null
  },
  (id) => {
    if (id === null) return
    let stored: { chartLineStyles?: unknown } | null = null
    try {
      const json = currentType.value?.paramsJson
      stored = json ? (JSON.parse(json) as { chartLineStyles?: unknown }) : null
    } catch {
      stored = null
    }
    restoreLineStyleOverrides(stored?.chartLineStyles)
  },
  { immediate: true },
)

// Gated on kind, not just "paramsJson is present": a handful of these field names (chartThickLines,
// chartShowDataPoints, chartXFromHz, chartXToHz) are shared with FftSpectrumParameters' own chart
// fields, so parsing an FFT type's params here would silently borrow its chart settings for the
// sweep display refs instead of leaving them alone.
watch(
  () => (isSweepKindName(currentType.value?.kind) ? currentType.value?.paramsJson ?? null : null),
  (paramsJson) => {
    if (paramsJson) applyStoredSweepDisplay(paramsJson)
  },
  { immediate: true },
)

// Drives RUN SWEEP, which lives above the rail while the form it validates stays in the panel. One
// ref per panel because only one of the two is mounted at a time; activeSweepPanel is what the
// button and the save path actually read, and both panels expose the same { run, invalid,
// buildParamsJson } contract.
const responseConfigPanel = ref<InstanceType<typeof FrequencyResponseConfigPanel> | null>(null)
const impedanceConfigPanel = ref<InstanceType<typeof ImpedanceConfigPanel> | null>(null)
const impedanceDisplayPanel = ref<InstanceType<typeof ImpedanceDisplayPanel> | null>(null)
// The chart card's strip (ImpedanceChartChrome): the count while stopped, the runner label's remainder
// while running (its headline already carries the count), and the figures MeasurementStatusBar carried.
const impedanceRunDetail = computed(() => {
  if (impedanceTone.value === 'busy' || impedanceTone.value === 'waiting') return impedanceStatusDetail.value || null
  return impedanceProgress.value.total > 0 ? `${impedanceProgress.value.done} / ${impedanceProgress.value.total}` : impedanceStatusDetail.value || null
})
const impedanceRunSettings = computed(() => {
  const parts: string[] = []
  if (impedanceRemainingLabel.value) parts.push(impedanceRemainingLabel.value)
  // Number.isFinite, not truthiness: 0 dBV is an ordinary drive level.
  if (Number.isFinite(impedanceGeneratorAmpDbv.value) && impedanceTraces.value.length) parts.push(`gen ${impedanceGeneratorAmpDbv.value.toFixed(2)} dBV`)
  if (impedanceBinHz.value) parts.push(`${impedanceBinHz.value.toFixed(2)} Hz/bin`)
  return parts.length ? parts.join(' · ') : null
})
const IMPEDANCE_DRAWER_TABS = impedanceDrawerTabs()
/** The Annotations tab: the notes of whichever view is on screen, `impedanceView` being the annotation view id. */
const impedanceAnnotationTable = computed<AnnotationTableView[]>(() => [
  {
    view: impedanceView.value,
    label: impedanceView.value === 'Bode' ? '|Z| and phase' : 'Complex plane',
    styles: DEFAULT_ANNOTATION_STYLES,
    pointHint: 'Click the chart to place it.',
  },
])
const steppedResponseConfigPanel = ref<InstanceType<typeof SteppedResponseConfigPanel> | null>(null)
const crosstalkConfigPanel = ref<InstanceType<typeof CrosstalkConfigPanel> | null>(null)
const outputImpedanceConfigPanel = ref<InstanceType<typeof OutputImpedanceConfigPanel> | null>(null)
const sweepConfigPanel = ref<InstanceType<typeof SweepConfigPanel> | null>(null)
const amplitudeSweepConfigPanel = ref<InstanceType<typeof AmplitudeSweepConfigPanel> | null>(null)
const imdSweepConfigPanel = ref<InstanceType<typeof ImdSweepConfigPanel> | null>(null)
const activeSweepPanel = computed(() =>
  isImdSweep.value ? imdSweepConfigPanel.value : isAmplitudeSweep.value ? amplitudeSweepConfigPanel.value : sweepConfigPanel.value,
)

// The same arrangement on the response screen: one ref per panel because only one of the two is
// ever mounted, and this is what the RUN button and the save path read. Both expose the same
// { run, invalid, buildParamsJson } contract, so neither of those has to know which is up.
const activeResponsePanel = computed(() =>
  isSteppedResponse.value ? steppedResponseConfigPanel.value : responseConfigPanel.value,
)

// Frequency-response chart display preferences. Local view state, persisted into the measurement
// type's params_json alongside the run settings — the same arrangement as the sweep screen's, and
// for the same reason: none of it is server state the host could snapshot on its own.
const responseView = ref<import('./api/client').ResponseView>(DEFAULT_RESPONSE_DISPLAY.view)
const responseShowLeft = ref(true)
const responseShowRight = ref(false)
const responseShowPhase = ref(false)
const responseShowCoherence = ref(false)
const responseShowOneDb = ref(true)
const responseShowThreeDb = ref(true)
const responseThickLines = ref(true)
const responseShowDataPoints = ref(false)
// The Gain (dB) view's own window.
const responseYTopDb = ref(10)
const responseYBottomDb = ref(-10)
// The FR (dBV) view's own window -- independent of the pair above so switching views never
// clobbers the other one's range. Same default (10/-10) as the Gain pair always used, so first
// load behaves exactly as before the two were split.
const responseYTopDbv = ref(10)
const responseYBottomDbv = ref(-10)
/** The FR view's level unit, dBV or dB SPL -- response/splTrace.ts. The window above is in it. */
const responseLevelUnit = ref<ResponseLevelUnit>('dBV')
const responseXFromHz = ref(10)
const responseXToHz = ref(100000)
// Independent of the dB window because unwrapped phase can run past +/-180 deg on a DUT with real
// excess phase, so the two axes cannot share one pair of bounds. +/-180 is the useful default: it
// is the widest range a wrapped reading could ever need, and Autofit takes over from there.
const responsePhaseTopDeg = ref(180)
const responsePhaseBottomDeg = ref(-180)
// The delay curve on the Bode chart's own delay axis: none by default, and a +/-1 ms window in
// microseconds -- the unit the chart, the panel and params_json all carry it in.
const responseDelayView = ref<import('./api/client').ResponseDelayView>(DEFAULT_RESPONSE_DISPLAY.delayView)
const responseDelayTopUs = ref(DEFAULT_RESPONSE_DISPLAY.delayTopUs)
const responseDelayBottomUs = ref(DEFAULT_RESPONSE_DISPLAY.delayBottomUs)
// Off by default so nothing changes for a type saved before this existed.
const responseAutofitOnDone = ref(false)

// Which projection of the response is on screen. A separate axis of state from responseView, which
// still means only "which y quantity the Bode chart shows" -- see ResponseProjection's own remarks.
const responseProjection = ref<import('./api/client').ResponseProjection>('Bode')
// Linear is the textbook Nyquist plot and the only one whose distances mean what they look like;
// the dB map trades that away to keep 60 dB of range on screen.
const responseNyquistRadius = ref<import('./api/client').NyquistRadiusName>('Linear')
const responseNyquistRadiusFloorDb = ref(-40)
// Nichols' gain axis: fitted by default, which is what every build before the control did. There is
// no phase pair beside it on purpose -- that axis carries unwrapped degrees, so its span belongs to
// the DUT rather than to a preference (response/projection.ts's nicholsViewport says why).
const responseNicholsAutoGain = ref(DEFAULT_RESPONSE_DISPLAY.nicholsAutoGain)
const responseNicholsTopDb = ref(DEFAULT_RESPONSE_DISPLAY.nicholsTopDb)
const responseNicholsBottomDb = ref(DEFAULT_RESPONSE_DISPLAY.nicholsBottomDb)
// The pole-zero map's window, in hertz on both axes. Fitted by default, and square while it is --
// damping reads as an angle from the origin there.
const responsePoleZeroAutoWindow = ref(DEFAULT_RESPONSE_DISPLAY.poleZeroAutoWindow)
const responsePoleZeroXMinHz = ref(DEFAULT_RESPONSE_DISPLAY.poleZeroXMinHz)
const responsePoleZeroXMaxHz = ref(DEFAULT_RESPONSE_DISPLAY.poleZeroXMaxHz)
const responsePoleZeroYMinHz = ref(DEFAULT_RESPONSE_DISPLAY.poleZeroYMinHz)
const responsePoleZeroYMaxHz = ref(DEFAULT_RESPONSE_DISPLAY.poleZeroYMaxHz)
const responseInvertLoopSign = ref(false)
const responseRestoreDelay = ref(false)
const responseShowFittedModel = ref(DEFAULT_RESPONSE_DISPLAY.showFittedModel)
const responseHideOutOfBandRoots = ref(DEFAULT_RESPONSE_DISPLAY.hideOutOfBandRoots)
// Linear stays the default s-plane for the same reason Linear is the default Nyquist radius: it is
// the plane a reader expects, and switching the scale must change where a root is drawn and nothing
// about what it is.
const responseSurfaceScale = ref<import('./api/client').SPlaneScaleName>(DEFAULT_RESPONSE_DISPLAY.surfaceScale)
const responseSurfaceMode = ref<import('./api/client').SurfaceModeName>(DEFAULT_RESPONSE_DISPLAY.surfaceMode)
const responseSurfaceTopDb = ref(DEFAULT_RESPONSE_DISPLAY.surfaceTopDb)
const responseSurfaceBottomDb = ref(DEFAULT_RESPONSE_DISPLAY.surfaceBottomDb)
const responseSurfacePalette = ref<import('./api/client').DecayPalette>(DEFAULT_RESPONSE_DISPLAY.surfacePalette)
const responseSurfaceContours = ref(DEFAULT_RESPONSE_DISPLAY.surfaceContours)
// The target curve the Bode chart reads the response against (response/target.ts). One object,
// replaced whole by every control that edits it, so the dirty watcher below needs no `deep`.
const responseTarget = ref<ResponseTargetSettings>({ ...DEFAULT_RESPONSE_DISPLAY.target })

/**
 * Whether the measurement on screen has a complex response at all.
 *
 * Not `responsePhaseAvailable`, which is the looser gate the Bode phase series uses. A
 * ChannelDifference run measures its gain against the commanded generator level and its phase
 * against the right input — two different ratios — so 10^(dB/20)·e^(jφ) built from the pair is a
 * complex number describing nothing. It plots, and it looks entirely plausible, which is why it is
 * excluded by construction rather than by a warning.
 */
/**
 * The phase kind the screen should be read with: the live run's when there is one, and otherwise the
 * first checked history item's, taken from its own stored settings exactly as a report takes it.
 *
 * <p>Without the second half the projection buttons did nothing whenever a stored result was the
 * only thing on screen. The gate asked the <i>runner</i>, and an idle stepped runner reports
 * <c>None</c> — so `activeResponseProjection` clamped every choice back to Bode, silently, while the
 * buttons went on looking clickable. Reported 2026-09-24 against a saved stepped run whose own
 * settings say DutResponse, i.e. one the polar views can represent perfectly well.</p>
 */
const effectiveResponsePhaseKind = computed<ResponsePhaseKindName>(() => {
  if (responseTraces.value.length > 0) return responsePhaseKind.value
  const first = visibleResponseOverlays.value[0]
  if (!first) return responsePhaseKind.value
  return responsePhaseKindFromParams(first.detail.kind, first.detail.paramsJson)
})

/**
 * Which axis a stepped transient's runs become points on, or null where they are not a sweep at
 * all. The same stepped file is a frequency sweep on one screen and a level sweep on another, and
 * the `.raw` cannot say which — so the open measurement's kind decides it here, once, rather than
 * in the dialog.
 */
const simulationSweepAxis = computed<SimulationSweepAxis | null>(() => {
  if (currentType.value?.kind === THD_VS_FREQUENCY_KIND) return 'frequency'
  if (currentType.value?.kind === THD_VS_AMPLITUDE_KIND) return 'amplitude'
  return null
})

const responseHasComplexResponse = computed(
  () => effectiveResponsePhaseKind.value === 'DutResponse' || effectiveResponsePhaseKind.value === 'PerTrace',
)

// Falls back to the Bode chart whenever the run cannot support a projection, so selecting a
// stored polar preference on a type that no longer qualifies never leaves a blank screen.
const activeResponseProjection = computed(() =>
  responseProjection.value !== 'Bode' && responseHasComplexResponse.value ? responseProjection.value : 'Bode',
)

const responsePolarChart = ref<InstanceType<typeof ResponsePolarChart> | null>(null)
const responseSPlaneChart = ref<InstanceType<typeof ResponseSPlaneChart> | null>(null)
const responsePoleZeroPanel = ref<InstanceType<typeof ResponsePoleZeroPanel> | null>(null)

/**
 * The s-plane chart on screen, whichever of the two it is.
 *
 * `ResponsePoleZeroPanel` takes its curve from the mounted chart rather than from a store, so this is
 * what keeps the table describing the same points the picture draws — see `useResponseComplexCurve`.
 */
const responseComplexChart = computed(() => responsePolarChart.value ?? responseSPlaneChart.value)

// The frequency-response screen's rail and drawer (layout/responseRailItems.ts). The two View items
// are one FrequencyResponseDisplayPanel each, from one v-for so the thirty-odd models are bound once;
// the chart's Autofit asks whichever instance is there, all of them writing the same models.
const RESPONSE_DISPLAY_SECTIONS = ['range', 'display'] as const
const responseDisplayPanels = new Map<string, { autofitAll: () => void }>()
function onResponseDisplayPanel(section: string, el: unknown) {
  if (el) responseDisplayPanels.set(section, el as { autofitAll: () => void })
  else responseDisplayPanels.delete(section)
}
// The chart card (ResponseChartChrome). The strip's figures are what MeasurementStatusBar carried:
// the time left, the generator level, the DUT delay where it is one, and the bin width.
const responseRunSettings = computed(() => {
  const parts: string[] = []
  if (responseRemainingLabel.value) parts.push(responseRemainingLabel.value)
  // Number.isFinite, not truthiness: 0 dBV is an ordinary drive level.
  if (Number.isFinite(responseGeneratorAmpDbv.value) && responseTraces.value.length) parts.push(`gen ${responseGeneratorAmpDbv.value.toFixed(2)} dBV`)
  if (responseLatencySamples.value !== null) parts.push(`DUT delay ${responseLatencySamples.value.toFixed(1)} samples`)
  if (responseBinHz.value) parts.push(`${responseBinHz.value.toFixed(2)} Hz/bin`)
  return parts.length ? parts.join(' · ') : null
})
// While running, the runner's own label is the headline and already carries the count, so the
// detail is its remainder (the frequency, the pass); once it stops, the count is the detail.
const responseRunDetail = computed(() =>
  responseTone.value === 'busy' || responseTone.value === 'waiting' ? responseStatusDetail.value || null : responseCaption.value || null,
)
// The display panel's own test: a type that has run nothing has no phase yet, and is not refused.
const responseComplexOffered = computed(() => responseHasComplexResponse.value || responseTraces.value.length === 0)
const responseProjectionHint = computed(() =>
  responseComplexOffered.value
    ? 'Bode is magnitude and phase against frequency; Nyquist and Nichols are the same data as one complex curve; P/Z is the fitted model’s roots in the s-plane, and |H(s)| is that same model’s magnitude over the whole plane.'
    : effectiveResponsePhaseKind.value === 'ChannelDifference'
      ? 'This run measures gain against the generator but phase against the right input, so it has no single complex response. Make the right channel the reference.'
      : 'This run measured no phase. Turn the right-channel generator on and make it the reference.',
)
/** The Bode chart is drawing the magnitude as its deviation from a target, on the target's window. */
const responseDeviationShowing = computed(
  () => activeResponseProjection.value === 'Bode' && targetActive(responseTarget.value) && responseTarget.value.mode === 'Deviation',
)
/**
 * Under dB SPL on the FR view, which ticked input the chart cannot draw: one with no microphone
 * sensitivity. The right input is not offered at all while it is the reference.
 */
const responseLevelNote = computed(() =>
  responseView.value === 'Dbv' && responseLevelUnit.value === 'dBSPL'
    ? responseSplMissingNote(
        { left: responseShowLeft.value, right: responseShowRight.value && !responseRightChannelIsReference.value },
        [liveSensitivityMvPerPa(0), liveSensitivityMvPerPa(1)],
      )
    : null,
)
const responseSetAxisLevel = computed(() =>
  responseDeviationShowing.value
    ? { name: 'Deviation', unit: 'dB', top: responseTarget.value.topDb, bottom: responseTarget.value.bottomDb }
    : responseView.value === 'Dbv'
      ? responseLevelUnit.value === 'dBSPL'
        ? { name: 'Sound pressure', unit: 'dB SPL', top: responseYTopDbv.value, bottom: responseYBottomDbv.value }
        : { name: 'Level', unit: 'dBV', top: responseYTopDbv.value, bottom: responseYBottomDbv.value }
      : { name: 'Gain', unit: 'dB', top: responseYTopDb.value, bottom: responseYBottomDb.value },
)
/**
 * The target readings of the curve the Bode view is about — `primaryResponseTrace`, the one the
 * Measurements tab and the report read, so the card's chips and their tables are one figure.
 */
const responseTargetReadings = computed(() =>
  deviationReadings(primaryResponseTrace(responseTraces.value, responseView.value, responseShowLeft.value), responseTarget.value),
)
/** Set axis: both windows under Bode, the frequency pair alone elsewhere (response/setAxis.ts). */
function onResponseSetAxis(w: import('./charts/zoomHistory').ZoomWindow) {
  if (activeResponseProjection.value === 'Bode') {
    onResponseAxisWindow(w)
    return
  }
  const snapped = wholeHzWindow(w.xMin, w.xMax)
  responseXFromHz.value = snapped.fromHz
  responseXToHz.value = snapped.toHz
}
function autofitResponseChart() {
  ;(responseDisplayPanels.get('display') ?? responseDisplayPanels.get('range'))?.autofitAll()
}
const responseDrawerTabList = computed(() =>
  responseDrawerTabs({
    stepped: isSteppedResponse.value,
    fitted: activeResponseProjection.value !== 'Bode' && !!responseComplexChart.value,
  }),
)
const RESPONSE_PROJECTION_LABEL: Record<string, string> = {
  Bode: 'Bode',
  Nyquist: 'Nyquist',
  Nichols: 'Nichols',
  PoleZero: 'Poles/zeros',
  SPlane: '|H(s)|',
}
// One chart on screen at a time, so the table holds the projection showing — each projection keeps
// its own notes, as the old rail's Annotations panel did.
const responseAnnotationTable = computed<AnnotationTableView[]>(() => [
  {
    view: activeResponseProjection.value,
    label: RESPONSE_PROJECTION_LABEL[activeResponseProjection.value] ?? activeResponseProjection.value,
    styles: DEFAULT_ANNOTATION_STYLES,
    pointHint: 'Click the chart to place it.',
  },
])

// Fit settings. Persisted into params_json since 2026-09-24, at Joost's request. They were left out
// originally on the grounds that they describe an *analysis* rather than how the screen is set up,
// and that a stored order could be applied to a different DUT's curve on load — but params_json
// belongs to one measurement type, i.e. one DUT and one setup, so that case does not arise; and the
// order is a judgement reached by reading the residual, which should survive closing the app. Auto
// is the default, so a type that never touched them still fits adaptively.
const responseFitAutoOrder = ref(true)
const responseFitOrder = ref(2)
const responseFitZeroOrder = ref(2)

// Same guard as sweepDisplayRestoring: applying a type's stored display state is the opposite of an
// unsaved edit, and marking it dirty there would light Save up on every selection.
let responseDisplayRestoring = false

/** The Bode chart's display state as the refs above hold it — what a live report renders the chart with. */
function currentResponseDisplay(): ResponseDisplay {
  return {
    // The one display field that is not a ref of this screen's own: annotations live in the shared
    // useAnnotations singleton, because a measurement keeps one list across all of its charts. Here
    // so a note placed or edited marks the measurement dirty like every other display change, and so
    // a live report renders the chart with what is on it.
    annotations: liveAnnotations.value,
    view: responseView.value,
    showLeft: responseShowLeft.value,
    showRight: responseShowRight.value,
    showPhase: responseShowPhase.value,
    showCoherence: responseShowCoherence.value,
    showOneDb: responseShowOneDb.value,
    showThreeDb: responseShowThreeDb.value,
    thickLines: responseThickLines.value,
    showDataPoints: responseShowDataPoints.value,
    yTopDb: responseYTopDb.value,
    yBottomDb: responseYBottomDb.value,
    yTopDbv: responseYTopDbv.value,
    yBottomDbv: responseYBottomDbv.value,
    levelUnit: responseLevelUnit.value,
    xFromHz: responseXFromHz.value,
    xToHz: responseXToHz.value,
    phaseTopDeg: responsePhaseTopDeg.value,
    phaseBottomDeg: responsePhaseBottomDeg.value,
    delayView: responseDelayView.value,
    delayTopUs: responseDelayTopUs.value,
    delayBottomUs: responseDelayBottomUs.value,
    nyquistRadius: responseNyquistRadius.value,
    nyquistRadiusFloorDb: responseNyquistRadiusFloorDb.value,
    nicholsAutoGain: responseNicholsAutoGain.value,
    nicholsTopDb: responseNicholsTopDb.value,
    nicholsBottomDb: responseNicholsBottomDb.value,
    poleZeroAutoWindow: responsePoleZeroAutoWindow.value,
    poleZeroXMinHz: responsePoleZeroXMinHz.value,
    poleZeroXMaxHz: responsePoleZeroXMaxHz.value,
    poleZeroYMinHz: responsePoleZeroYMinHz.value,
    poleZeroYMaxHz: responsePoleZeroYMaxHz.value,
    invertLoopSign: responseInvertLoopSign.value,
    restoreDelay: responseRestoreDelay.value,
    showFittedModel: responseShowFittedModel.value,
    hideOutOfBandRoots: responseHideOutOfBandRoots.value,
    surfaceScale: responseSurfaceScale.value,
    surfaceMode: responseSurfaceMode.value,
    surfaceTopDb: responseSurfaceTopDb.value,
    surfaceBottomDb: responseSurfaceBottomDb.value,
    surfacePalette: responseSurfacePalette.value,
    surfaceContours: responseSurfaceContours.value,
    target: responseTarget.value,
  }
}

/**
 * Restores a frequency-response type's stored chart state. Every field is optional and guarded, so
 * a type saved before one of them existed simply keeps whatever is showing.
 */
function applyStoredResponseDisplay(paramsJson: string) {
  type StoredDisplay = Partial<import('./api/client').FrequencyResponseParameters>

  let stored: StoredDisplay
  try {
    stored = JSON.parse(paramsJson) as StoredDisplay
  } catch {
    return
  }

  responseDisplayRestoring = true
  // The Bode chart's own fields go through the shared restore (response/display.ts), which the PDF
  // report also uses to render a stored measurement — so a type restores the same on screen and on
  // paper. What follows is the screen's own state: the polar views, autofit and the fit order.
  const display = responseDisplayFromParams(paramsJson)
  // The notes come back with the rest of the display state, and are applied even when the
  // list is empty -- a measurement that has never carried one must not be left showing the
  // previous measurement's, which is what every other field here deliberately does.
  applyLoadedAnnotations(display.annotations)
  responseView.value = display.view
  responseShowLeft.value = display.showLeft
  responseShowRight.value = display.showRight
  responseShowPhase.value = display.showPhase
  responseShowCoherence.value = display.showCoherence
  responseShowOneDb.value = display.showOneDb
  responseShowThreeDb.value = display.showThreeDb
  responseThickLines.value = display.thickLines
  responseShowDataPoints.value = display.showDataPoints
  responseYTopDb.value = display.yTopDb
  responseYBottomDb.value = display.yBottomDb
  responseYTopDbv.value = display.yTopDbv
  responseYBottomDbv.value = display.yBottomDbv
  responseLevelUnit.value = display.levelUnit
  responseXFromHz.value = display.xFromHz
  responseXToHz.value = display.xToHz
  responsePhaseTopDeg.value = display.phaseTopDeg
  responsePhaseBottomDeg.value = display.phaseBottomDeg
  responseDelayView.value = display.delayView
  responseDelayTopUs.value = display.delayTopUs
  responseDelayBottomUs.value = display.delayBottomUs
  responseNyquistRadius.value = display.nyquistRadius
  responseNyquistRadiusFloorDb.value = display.nyquistRadiusFloorDb
  responseNicholsAutoGain.value = display.nicholsAutoGain
  responseNicholsTopDb.value = display.nicholsTopDb
  responseNicholsBottomDb.value = display.nicholsBottomDb
  responsePoleZeroAutoWindow.value = display.poleZeroAutoWindow
  responsePoleZeroXMinHz.value = display.poleZeroXMinHz
  responsePoleZeroXMaxHz.value = display.poleZeroXMaxHz
  responsePoleZeroYMinHz.value = display.poleZeroYMinHz
  responsePoleZeroYMaxHz.value = display.poleZeroYMaxHz
  responseShowFittedModel.value = display.showFittedModel
  responseHideOutOfBandRoots.value = display.hideOutOfBandRoots
  responseSurfaceScale.value = display.surfaceScale
  responseSurfaceMode.value = display.surfaceMode
  responseSurfaceTopDb.value = display.surfaceTopDb
  responseSurfaceBottomDb.value = display.surfaceBottomDb
  responseSurfacePalette.value = display.surfacePalette
  responseSurfaceContours.value = display.surfaceContours
  responseTarget.value = display.target
  responseInvertLoopSign.value = display.invertLoopSign
  responseRestoreDelay.value = display.restoreDelay
  responseAutofitOnDone.value = stored.chartAutofitOnDone === true
  // Unconditional, with Bode as the fallback: assigning only when the type stores one leaves the
  // previous measurement's projection on screen for a type that has never been saved, so a fresh
  // Frequency response could open on Nyquist because the last one was looked at that way.
  responseProjection.value = stored.chartProjection ?? 'Bode'
  // Absent on a type written before the orders were stored: Auto, which is what those builds did.
  responseFitAutoOrder.value = typeof stored.chartFitAutoOrder === 'boolean' ? stored.chartFitAutoOrder : true
  responseFitOrder.value = typeof stored.chartFitPoles === 'number' ? stored.chartFitPoles : 2
  responseFitZeroOrder.value = typeof stored.chartFitZeros === 'number' ? stored.chartFitZeros : 2

  void nextTick(() => {
    responseDisplayRestoring = false
  })
}

// Kind-gated for the same reason the sweep watcher is: an FFT type's params_json parses fine, and
// reading chart fields out of it would apply another screen's state to this one.
watch(
  () => (isFrequencyResponse.value ? currentType.value?.paramsJson : undefined),
  (paramsJson) => {
    if (paramsJson) applyStoredResponseDisplay(paramsJson)
  },
  { immediate: true },
)

watch(
  [
    responseView, responseShowLeft, responseShowRight, responseShowPhase, responseShowCoherence,
    responseShowOneDb, responseShowThreeDb, responseThickLines, responseShowDataPoints,
    responseYTopDb, responseYBottomDb, responseYTopDbv, responseYBottomDbv, responseLevelUnit, responseXFromHz, responseXToHz,
    responsePhaseTopDeg, responsePhaseBottomDeg, responseAutofitOnDone,
    responseDelayView, responseDelayTopUs, responseDelayBottomUs,
    responseProjection, responseNyquistRadius, responseNyquistRadiusFloorDb,
    responseNicholsAutoGain, responseNicholsTopDb, responseNicholsBottomDb,
    responsePoleZeroAutoWindow, responsePoleZeroXMinHz, responsePoleZeroXMaxHz,
    responsePoleZeroYMinHz, responsePoleZeroYMaxHz,
    responseInvertLoopSign, responseRestoreDelay,
    responseFitAutoOrder, responseFitOrder, responseFitZeroOrder,
    // The fit overlay and the six s-plane surface controls. Stored and restored like everything
    // above, and missing from this list until 2026-10-16: with autosave off, changing the surface
    // palette or unticking the fitted model left the Save button hidden, and the choice was
    // discarded on the next measurement switch without a word. The same class of gap as the FFT
    // screen's Load field -- a control bound to a ref that nothing watches.
    responseShowFittedModel, responseHideOutOfBandRoots,
    responseSurfaceScale, responseSurfaceMode, responseSurfaceTopDb, responseSurfaceBottomDb,
    responseSurfacePalette, responseSurfaceContours,
    responseTarget,
  ],
  () => {
    if (!responseDisplayRestoring && isFrequencyResponse.value) markDirty()
  },
)

// ---------------------------------------------------------------------------
// Impedance
// ---------------------------------------------------------------------------

const impedanceView = ref<import('./api/client').ImpedanceView>('Bode')
const impedanceShowPhase = ref(true)
const impedanceShowCoherence = ref(false)
const impedanceShowShortCal = ref(false)
const impedanceThickLines = ref(false)
const impedanceShowDataPoints = ref(false)
const impedanceZTopOhms = ref(100)
const impedanceZBottomOhms = ref(1)
// Linear by default: it is how an impedance curve is usually drawn, and it reads a flat load as flat.
const impedanceZScale = ref<import('./api/client').ImpedanceZScale>('Linear')
const impedanceXFromHz = ref(10)
const impedanceXToHz = ref(20000)
const impedancePhaseTopDeg = ref(90)
const impedancePhaseBottomDeg = ref(-90)
// The one screen that keeps it on, and deliberately: its control is "Autofit each measurement",
// not the others' "Autofit when measurement done", and it also fits once as soon as a run produces
// a curve -- an ohm axis has no sensible default window, so a window left over from another DUT
// shows nothing at all for the minutes a stepped sweep takes, which is indistinguishable from a
// run that has hung. See ImpedanceDisplayPanel.vue's own watcher.
const impedanceAutofitOnDone = ref(true)

/**
 * What the readout interprets the impedance curve as. None by default: an impedance sweep is a
 * general measurement, and volunteering Thiele-Small parameters for whatever happens to be on the
 * fixture is how a choke's self-resonance gets reported as a driver's fs.
 */
const impedanceDutType = ref<DutType>('None')

/**
 * The frequency the Equivalent circuit block reads, owned here rather than by the readout panel: the
 * comparison table under the chart reads every checked history curve at the same frequency, and the
 * report's Equivalent circuit block prints it. Persisted with the rest of the screen's display state.
 */
const impedanceEquivalentHz = ref(1000)

// The impedance screen's Readouts tab (impedance/readoutTiles.ts): the chart card's chips, the curve
// at the cursor -- the frequency under the pointer, else the Readings tab's At frequency, which is this
// screen's pin already -- and the Readings tab's component fit, on the live curve.
const hoveredImpedanceHz = ref<number | null>(null)
watch(currentTypeId, () => {
  hoveredImpedanceHz.value = null
})
const impedanceReadoutTileSet = computed(() => {
  const trace = impedanceTraces.value.find((t) => t.kind === 'Impedance') ?? null
  const ampDbv = impedanceTraces.value.length > 0 && Number.isFinite(impedanceGeneratorAmpDbv.value) ? impedanceGeneratorAmpDbv.value : null
  const tiles = impedanceReadoutTiles(trace, impedanceReferenceOhms.value, ampDbv, hoveredImpedanceHz.value ?? impedanceEquivalentHz.value, impedanceDutType.value)
  return { L: tiles, R: tiles }
})
const impedanceReadoutLabel = computed(() =>
  hoveredImpedanceHz.value !== null
    ? `Cursor tiles: at the cursor, ${formatHz(hoveredImpedanceHz.value)}`
    : `Cursor tiles: at ${formatHz(impedanceEquivalentHz.value)}, the Readings tab’s At frequency — move the pointer over the chart to read elsewhere`,
)

/**
 * The Readings panel's Added mass inputs: the mass put on the cone for the second run, in grams, and
 * the cone's effective area Sd in cm². Analysis rather than acquisition, like the Device under test,
 * so they are stored with the screen's display state; null where nothing has been typed.
 */
const impedanceAddedMassG = ref<number | null>(null)
const impedanceSdCm2 = ref<number | null>(null)
// Which curve the Added mass section was told is which run: the panel's, kept here for the report only.
const impedanceAddedMassFreeId = ref<string | null>(null)
const impedanceAddedMassLoadedId = ref<string | null>(null)

let impedanceDisplayRestoring = false

/**
 * Restores an impedance type's stored chart state. Every field is optional and guarded, so a type
 * saved before one of them existed simply keeps whatever is showing.
 */
/** The impedance chart's display state as the refs above hold it — what a live report renders the chart with. */
function currentImpedanceDisplay(): ImpedanceDisplay {
  return {
    // The one display field that is not a ref of this screen's own: annotations live in the shared
    // useAnnotations singleton, because a measurement keeps one list across all of its charts. Here
    // so a note placed or edited marks the measurement dirty like every other display change, and so
    // a live report renders the chart with what is on it.
    annotations: liveAnnotations.value,
    view: impedanceView.value,
    showPhase: impedanceShowPhase.value,
    showCoherence: impedanceShowCoherence.value,
    showShortCal: impedanceShowShortCal.value,
    thickLines: impedanceThickLines.value,
    showDataPoints: impedanceShowDataPoints.value,
    zScale: impedanceZScale.value,
    zTopOhms: impedanceZTopOhms.value,
    zBottomOhms: impedanceZBottomOhms.value,
    xFromHz: impedanceXFromHz.value,
    xToHz: impedanceXToHz.value,
    phaseTopDeg: impedancePhaseTopDeg.value,
    phaseBottomDeg: impedancePhaseBottomDeg.value,
  }
}

function applyStoredImpedanceDisplay(paramsJson: string) {
  type StoredDisplay = Partial<import('./api/client').ImpedanceParameters>

  let stored: StoredDisplay
  try {
    stored = JSON.parse(paramsJson) as StoredDisplay
  } catch {
    return
  }

  impedanceDisplayRestoring = true
  // The chart's own fields go through the shared restore (impedance/display.ts), which the PDF
  // report also uses to render a stored impedance — so a type restores the same on screen and on paper.
  const display = impedanceDisplayFromParams(paramsJson)
  // The notes come back with the rest of the display state, and are applied even when the
  // list is empty -- a measurement that has never carried one must not be left showing the
  // previous measurement's, which is what every other field here deliberately does.
  applyLoadedAnnotations(display.annotations)
  impedanceView.value = display.view
  impedanceShowPhase.value = display.showPhase
  impedanceShowCoherence.value = display.showCoherence
  impedanceShowShortCal.value = display.showShortCal
  impedanceThickLines.value = display.thickLines
  impedanceShowDataPoints.value = display.showDataPoints
  impedanceZScale.value = display.zScale
  impedanceZTopOhms.value = display.zTopOhms
  impedanceZBottomOhms.value = display.zBottomOhms
  impedanceXFromHz.value = display.xFromHz
  impedanceXToHz.value = display.xToHz
  impedancePhaseTopDeg.value = display.phaseTopDeg
  impedancePhaseBottomDeg.value = display.phaseBottomDeg
  // On where the others are off: an ohm axis has no sensible default window, so a measurement
  // that does not say is fitted rather than drawn inside the last DUT's.
  impedanceAutofitOnDone.value = stored.chartAutofitOnDone !== false
  impedanceDutType.value = isDutType(stored.chartDutType) ? stored.chartDutType : 'None'
  impedanceEquivalentHz.value =
    typeof stored.chartEquivalentHz === 'number' && stored.chartEquivalentHz > 0 ? stored.chartEquivalentHz : 1000
  // Null, never the outgoing measurement's: a mass typed for one driver is not the next one's.
  impedanceAddedMassG.value =
    typeof stored.chartAddedMassG === 'number' && stored.chartAddedMassG > 0 ? stored.chartAddedMassG : null
  impedanceSdCm2.value = typeof stored.chartSdCm2 === 'number' && stored.chartSdCm2 > 0 ? stored.chartSdCm2 : null

  void nextTick(() => {
    impedanceDisplayRestoring = false
  })
}

// Kind-gated for the same reason the response watcher is: another kind's params_json parses fine,
// and reading chart fields out of it would apply that screen's state to this one.
watch(
  () => (isImpedance.value ? currentType.value?.paramsJson : undefined),
  (paramsJson) => {
    if (paramsJson) applyStoredImpedanceDisplay(paramsJson)
  },
  { immediate: true },
)

watch(
  [
    impedanceView, impedanceShowPhase, impedanceShowCoherence, impedanceShowShortCal, impedanceThickLines,
    impedanceShowDataPoints, impedanceZTopOhms, impedanceZBottomOhms, impedanceZScale, impedanceXFromHz,
    impedanceXToHz, impedancePhaseTopDeg, impedancePhaseBottomDeg, impedanceAutofitOnDone,
    impedanceDutType, impedanceEquivalentHz, impedanceAddedMassG, impedanceSdCm2,
  ],
  () => {
    if (!impedanceDisplayRestoring && isImpedance.value) markDirty()
  },
)

/**
 * The status fetches a screen makes on arrival, counted while they are in flight. The run list's
 * readiness waits for zero: it presses Run a few renders after selecting, and an arrival fetch
 * answered after that lands the runner's *previous* state -- idle -- over the run just started, which
 * the list read as the run having ended (found driving it 2026-12-15: a chirp "finished" at once and
 * its save was refused). Declared above the first immediate watcher that uses it.
 */
const arrivalRefreshes = ref(0)
function arrivalRefresh(fetch: Promise<unknown>) {
  arrivalRefreshes.value++
  void fetch.catch(() => undefined).finally(() => arrivalRefreshes.value--)
}

// A measurement runs server-side, so a reload (or a second tab) mid-run has to re-attach rather than
// start from an empty chart.
watch(isImpedance, (selected) => {
  if (selected) arrivalRefresh(refreshImpedance())
}, { immediate: true })

// Crosstalk chart display preferences — the same arrangement as the impedance screen's, through
// crosstalk/display.ts so the report restores a stored type the way the screen does.
const crosstalkThickLines = ref(DEFAULT_CROSSTALK_DISPLAY.thickLines)
const crosstalkShowDataPoints = ref(DEFAULT_CROSSTALK_DISPLAY.showDataPoints)
const crosstalkYTopDb = ref(DEFAULT_CROSSTALK_DISPLAY.yTopDb)
const crosstalkYBottomDb = ref(DEFAULT_CROSSTALK_DISPLAY.yBottomDb)
const crosstalkXFromHz = ref(DEFAULT_CROSSTALK_DISPLAY.xFromHz)
const crosstalkXToHz = ref(DEFAULT_CROSSTALK_DISPLAY.xToHz)
const crosstalkAutofitOnDone = ref(DEFAULT_CROSSTALK_DISPLAY.autofitOnDone)

let crosstalkDisplayRestoring = false

function currentCrosstalkDisplay(): CrosstalkDisplay {
  return {
    // The one display field that is not a ref of this screen's own: annotations live in the shared
    // useAnnotations singleton, because a measurement keeps one list across all of its charts. Here
    // so a note placed or edited marks the measurement dirty like every other display change, and so
    // a live report renders the chart with what is on it.
    annotations: liveAnnotations.value,
    thickLines: crosstalkThickLines.value,
    showDataPoints: crosstalkShowDataPoints.value,
    yTopDb: crosstalkYTopDb.value,
    yBottomDb: crosstalkYBottomDb.value,
    xFromHz: crosstalkXFromHz.value,
    xToHz: crosstalkXToHz.value,
    autofitOnDone: crosstalkAutofitOnDone.value,
  }
}

function applyStoredCrosstalkDisplay(paramsJson: string) {
  crosstalkDisplayRestoring = true
  const display = crosstalkDisplayFromParams(paramsJson)
  // The notes come back with the rest of the display state, and are applied even when the
  // list is empty -- a measurement that has never carried one must not be left showing the
  // previous measurement's, which is what every other field here deliberately does.
  applyLoadedAnnotations(display.annotations)
  crosstalkThickLines.value = display.thickLines
  crosstalkShowDataPoints.value = display.showDataPoints
  crosstalkYTopDb.value = display.yTopDb
  crosstalkYBottomDb.value = display.yBottomDb
  crosstalkXFromHz.value = display.xFromHz
  crosstalkXToHz.value = display.xToHz
  crosstalkAutofitOnDone.value = display.autofitOnDone
  void nextTick(() => {
    crosstalkDisplayRestoring = false
  })
}

// Kind-gated like the impedance watcher above, and for the same reason.
watch(
  () => (isCrosstalk.value ? currentType.value?.paramsJson : undefined),
  (paramsJson) => {
    if (paramsJson) applyStoredCrosstalkDisplay(paramsJson)
  },
  { immediate: true },
)

watch(
  [crosstalkThickLines, crosstalkShowDataPoints, crosstalkYTopDb, crosstalkYBottomDb, crosstalkXFromHz, crosstalkXToHz, crosstalkAutofitOnDone],
  () => {
    if (!crosstalkDisplayRestoring && isCrosstalk.value) markDirty()
  },
)

// ---------------------------------------------------------------------------
// Oscilloscope
// ---------------------------------------------------------------------------

/**
 * The scope chart's display preferences, through scope/display.ts so a report restores a stored
 * type the way the screen does.
 */
const scopeVoltsPerDivision = ref(DEFAULT_SCOPE_DISPLAY.voltsPerDivision)
/** Whether the V/div knob keeps itself fitted, and whether the Time/div knob does. See scope/autoscale.ts. */
const scopeAutoscaleVolts = ref(DEFAULT_SCOPE_DISPLAY.autoscaleVolts)
const scopeAutoscaleTimebase = ref(false)
const scopeVoltOffsetV = ref(DEFAULT_SCOPE_DISPLAY.voltOffsetV)
const scopeTimeFromS = ref(DEFAULT_SCOPE_DISPLAY.timeFromS)
const scopeTimeToS = ref(DEFAULT_SCOPE_DISPLAY.timeToS)
const scopeThickLines = ref(DEFAULT_SCOPE_DISPLAY.thickLines)
const scopeShowDataPoints = ref(DEFAULT_SCOPE_DISPLAY.showDataPoints)
const scopeShowTriggerLevel = ref(DEFAULT_SCOPE_DISPLAY.showTriggerLevel)
const scopeShowLeft = ref(DEFAULT_SCOPE_DISPLAY.showLeft)
const scopeShowRight = ref(DEFAULT_SCOPE_DISPLAY.showRight)
const scopeShowResidual = ref(DEFAULT_SCOPE_DISPLAY.showResidual)
/** Which style the cursors are read in. A preference, so it is stored; their positions are not. */
const scopeCursorStyle = ref(DEFAULT_SCOPE_DISPLAY.cursorStyle)
const scopePersistence = ref(DEFAULT_SCOPE_DISPLAY.persistence)
const scopeIntensityMode = ref(DEFAULT_SCOPE_DISPLAY.intensityMode)
const scopeIntensityPalette = ref(DEFAULT_SCOPE_DISPLAY.intensityPalette)
/**
 * Bumped by the rail's Clear, and folded into the key all three persistence charts read — so one
 * press throws the waveform view's haze, the goniometer's and the eye's away together, whichever of
 * them is on screen. Session state and nothing else: what it clears is a history of a display, so
 * it is not stored with the measurement any more than the picture is.
 */
const scopePersistenceCleared = ref(0)
/**
 * What the analyzer is capturing with, as the last Run or retune asked for it.
 *
 * <p>Folded into the persistence key below, so changing a capture setting throws the accumulated
 * picture away — see <code>scopeCaptureSignature</code> for why the chart's own pixel signature
 * cannot notice that on its own. Taken from the request rather than from the models beside it
 * because the request is the only thing that carries the whole configuration, the slope, the
 * holdoff and the width bounds included.</p>
 */
const scopeCaptureFacts = ref<ScopeCaptureFacts | null>(null)
const scopePersistenceKey = computed(
  () =>
    `${currentTypeId.value ?? 0}:${scopePersistenceCleared.value}:${scopeCaptureSignature(scopeCaptureFacts.value)}`,
)
/** The two math channels — what each computes and on which inputs. See scope/math.ts. */
const scopeMaths = ref<[ScopeMathSpec, ScopeMathSpec]>([
  { ...DEFAULT_SCOPE_DISPLAY.maths[0] },
  { ...DEFAULT_SCOPE_DISPLAY.maths[1] },
])
/** And each one's own vertical axis, which the volts axis has had all along. See scope/mathAxis.ts. */
const scopeMathAxes = ref<[ScopeMathAxis, ScopeMathAxis]>([
  { ...DEFAULT_SCOPE_DISPLAY.mathAxes[0] },
  { ...DEFAULT_SCOPE_DISPLAY.mathAxes[1] },
])
const scopeChartView = ref(DEFAULT_SCOPE_DISPLAY.chartView)

/** How the chart joins one sample to the next. See scope/interpolation.ts. */
const scopeDrawing = ref(DEFAULT_SCOPE_DISPLAY.drawing)

/**
 * Which chosen reading the plot under the measurement table is of, and which of its two pictures.
 *
 * <p>Declared up here with the rest of the scope's display state, above
 * <code>applyStoredScopeDisplay</code>, for the reason the window below it carries at length: that
 * restore runs during setup from an <code>immediate</code> watcher, and a <code>const</code> it
 * reads from further down the file is in its own temporal dead zone.</p>
 */
const scopeTrendRow = ref(DEFAULT_SCOPE_DISPLAY.trendRow)
const scopeTrendView = ref(DEFAULT_SCOPE_DISPLAY.trendView)

/**
 * The pass/fail mask: whether it is on and how wide the band is. See scope/mask.ts.
 *
 * <p>Which reference it is built from is deliberately not among these — it is the first checked
 * history item, so nothing is stored that could go stale against a deleted result or name a
 * different run after an import.</p>
 */
const scopeMaskOn = ref(DEFAULT_SCOPE_DISPLAY.maskOn)
const scopeMaskToleranceV = ref(DEFAULT_SCOPE_DISPLAY.maskToleranceV)
const scopeMaskToleranceS = ref(DEFAULT_SCOPE_DISPLAY.maskToleranceS)

/**
 * What the run has come to against that band, and the latest record's own verdict.
 *
 * <p>The tally is a history of a run, like the statistics and the persistence picture: not stored,
 * not in a report, and thrown away whenever the records stop being comparable — here, whenever the
 * measurement changes or the mask itself does, since a count that spans two tolerances is a count
 * of two different tests.</p>
 */
const scopeMaskTally = ref<ScopeMaskTally>(newMaskTally())

/**
 * The window the chart is actually showing, which is <b>not</b> always the display panel's pair.
 *
 * <p>A drag-zoom moves uPlot’s scales in place and deliberately does not write the panel’s
 * boxes — only "Set axis" does that, so a zoom does not mark the measurement dirty. The zoom bar
 * has to show where the chart really is, so this is the one value both writers keep: the chart
 * reports it after any gesture, and the strip sets it with the panel’s pair when its box is
 * dragged. Null before the chart has reported anything, where the panel’s pair is the answer.</p>
 *
 * <p><b>It is declared here, a long way from the zoom bar it belongs to, because the restore below
 * writes it during setup.</b> <code>applyStoredScopeDisplay</code> clears it, and the watcher that
 * calls that is <code>immediate</code> — so with the declaration further down the file it was in
 * its own temporal dead zone, and the restore threw <code>ReferenceError</code> out of setup and
 * left every ref below it unassigned. That is the <code>ScopeConfigPanel</code> fault one layer
 * out, and silent in the same way: Vue catches what a watcher throws, so it reached the console and
 * nothing else. It fired only where setup ran with a measurement already open, which is Vite HMR
 * rather than a real page load — so the screen worked until it did not, and the fix is an order
 * rather than a line. <code>storedDisplayDefaults.test.ts</code> reads this file as text and pins
 * it, nothing else being able to see the order of two declarations.</p>
 */
const scopeViewWindow = ref<ScopeTimeWindow | null>(null)

/**
 * What the X-Y view asks for, the waveform chart’s own width deciding it everywhere else. Up here
 * for the reason above: the display path’s own <code>immediate</code> watcher is within reach of
 * it, and a constant in a dead zone fails exactly as a ref does.
 */
const SCOPE_DEFAULT_COLUMNS = 1600

/** What is in the path, for the chart's badge and the measurements panel's note. */

/** True while the goniometer is the picture on screen rather than the waveforms. */
const scopeXyShowing = computed(() => scopeViewIsXy(scopeChartView.value))

/** True while the eye diagram is the picture on screen. See scope/eye.ts. */
const scopeEyeShowing = computed(() => scopeViewIsEye(scopeChartView.value))

/**
 * True while the picture on screen is <em>not</em> the waveforms against time.
 *
 * <p>Both of the other views lack a time axis of the record — the goniometer has none at all and
 * the eye's x axis is a phase of one period — so neither has a drag-zoom and neither can be
 * navigated by the zoom bar. Everything that follows from that is keyed on this rather than on
 * either view by name, so a fourth view cannot quietly keep the strip.</p>
 */
const scopePlaneShowing = computed(() => scopeXyShowing.value || scopeEyeShowing.value)

/**
 * The cursors — <b>session state, and deliberately not part of the display record</b>.
 *
 * <p>Which is the whole difference between a cursor and an annotation: a note is saved with the
 * measurement and travels into a report, where a cursor is a transient reading. So this ref is not
 * in <code>DEFAULT_SCOPE_DISPLAY</code>, not written by <code>currentScopeDisplay</code>, not read
 * by <code>scopeDisplayFromParams</code> and not in the report's subject data — and it survives a
 * measurement switch, the way a knob left where it was on a bench instrument does.</p>
 */
const scopeCursors = ref<ScopeCursors>({ ...DEFAULT_SCOPE_CURSORS })

/**
 * Where the Fixed cursor box sits, as a fraction of the plot's free travel.
 *
 * <p>Session state beside the cursors themselves and for the same reason: where somebody put the
 * readout while reading a measurement is a fact about that session, so it is not in
 * <code>params_json</code> and not in a report. The <em>style</em> is a preference and is stored —
 * see <code>scope/cursorOverlay.ts</code>.</p>
 */
const scopeCursorBox = ref({ ...DEFAULT_CURSOR_BOX_POSITION })

/**
 * The five settings the chart needs as well as the panel.
 *
 * <p>Here rather than inside `ScopeConfigPanel` because the chart <b>writes</b> the trigger level —
 * dragging the dashed line is how a level is set, and the panel's box is the precise fallback — and
 * because the chart draws the other four, including before anything has been captured, where the
 * axis it shows is the one the settings ask for.</p>
 */
const scopeTriggerLevelV = ref(DEFAULT_SCOPE_TRIGGER.levelV)
const scopeTriggerHysteresisV = ref(DEFAULT_SCOPE_TRIGGER.hysteresisV)
const scopeTriggerSource = ref<import('./api/client').ScopeTriggerSource>(DEFAULT_SCOPE_TRIGGER.source)
/**
 * Whether the trigger's LF reject is on, as the settings panel last said.
 *
 * <p>The panel owns the setting; this is the one fact about it the chart's side of the screen
 * needs, because it decides whether a trigger level is drawn against the trace's removed mean —
 * see scope/triggerOffset.ts.</p>
 */
const scopeTriggerLfReject = ref(false)
/**
 * The staged trigger kind, and the window trigger's other bound.
 *
 * <p>Here rather than inside the panel because the <em>chart</em> draws them: a window trigger's
 * band is what makes two numbers in a rail aimable at a signal, the way the hysteresis band is for
 * an edge trigger.</p>
 */
const scopeTriggerKind = ref<import('./api/client').ScopeTriggerKind>(DEFAULT_SCOPE_TRIGGER.kind)
const scopeTriggerLevelLowV = ref(0)
const scopeRecordSeconds = ref(0.02)
const scopePreTriggerFraction = ref(0.25)
const scopeMode = ref<import('./api/client').ScopeRunMode>('Auto')

/**
 * What the analyzer does with the records after the first — see scope/acquisition.ts.
 *
 * <p>Measurement settings rather than display ones, so they ride on the run request and are stored
 * in <code>params_json</code>: they decide what the analyzer <em>computes</em>, not how the result
 * is drawn. The panel owns the controls; these are the models behind them, here because the chart's
 * badge and the Measurements panel read them too.</p>
 */
const scopeAccumulation = ref<ScopeAccumulation>('Normal')
const scopeAverageCount = ref(DEFAULT_SCOPE_AVERAGE_COUNT)

/**
 * The pre-trigger fraction the <em>display</em> works from — one in Roll, the staged value
 * otherwise.
 *
 * <p>Mirrors <code>OscilloscopeRequest.PreTriggerFramesAt</code>'s own rule, and for its reason: in
 * Roll t = 0 is <i>now</i> and every sample in the record is older than it, so the pre-trigger
 * <em>is</em> the record and the window comes out at <code>[-record, 0]</code>. The staged ref is
 * left alone rather than rewritten — it is a measurement setting the Trigger panel still shows,
 * and switching back to a triggered mode has to restore it.</p>
 *
 * <p>It only decides the window <b>before anything has been captured</b>: once a record exists,
 * <code>scopeRecordBounds</code> is the record's own span and takes precedence. Without it a Roll
 * run came up showing a quarter of its window to the left of zero and the rest to the right, and
 * then jumped when the first window arrived.</p>
 */
const scopeDisplayPreTriggerFraction = computed(() => (scopeMode.value === 'Roll' ? 1 : scopePreTriggerFraction.value))

/**
 * Crossing into or out of Roll moves the window onto the record's own span.
 *
 * <p><b>Because the axis's zero moves.</b> In Roll t = 0 is the right-hand edge, so the whole
 * record is negative; in a triggered mode it sits wherever the pre-trigger fraction puts it. A
 * window left over from the other side of that switch can hold no samples at all — picked up in
 * the app, where a 0 to 0.5 ms window survived the switch to Roll and the chart drew nothing, with
 * a live record on hand and no error anywhere. It is the X–Y view's own rule for the same reason:
 * entering a view whose axis means something different cannot keep the old view's window.</p>
 *
 * <p>Only on the <em>crossing</em>, not on every mode change: Auto, Normal and Single share one
 * axis, and rewriting their window when the user picks between them would throw away a zoom they
 * had set deliberately.</p>
 */
watch(
  () => scopeMode.value === 'Roll',
  (rolling, wasRolling) => {
    if (!isOscilloscope.value || wasRolling === undefined || rolling === wasRolling) return

    const window = recordWindow(scopeRecordSeconds.value, rolling ? 1 : scopePreTriggerFraction.value)
    scopeTimeFromS.value = window.fromS
    scopeTimeToS.value = window.toS
    scopeViewWindow.value = null
  },
)

/**
 * The record's geometry moved under the window, so the window follows it.
 *
 * <p>Reachable now that the Acquisition panel is live: the record length and the pre-trigger
 * fraction can both change while the scope is running, and a window left where it was can then
 * hold no samples at all — the chart draws nothing with a live capture on hand and no error
 * anywhere, which is the Roll-crossing fault above in another costume.</p>
 *
 * <p><b>A window that was the record follows it; a deliberate zoom is only clamped</b> — see
 * <code>followRecordWindow</code>. Rewriting a zoom would throw away a stretch the reader chose to
 * look at, and leaving an unzoomed window behind would make shortening the record read as the
 * trace disappearing. The zoom is cleared only in the first case, for the same reason.</p>
 *
 * <p>Not folded into the Roll watcher above: that one fires on a <em>crossing</em> and rewrites
 * unconditionally, because there the axis's own zero has moved.</p>
 */
watch(
  () => [scopeRecordSeconds.value, scopePreTriggerFraction.value] as const,
  ([record, pre], [wasRecord, wasPre]) => {
    if (!isOscilloscope.value || wasRecord === undefined || scopeMode.value === 'Roll') return
    if (record === wasRecord && pre === wasPre) return

    const oldBounds = recordWindow(wasRecord, wasPre)
    const newBounds = recordWindow(record, pre)
    const current = { fromS: scopeTimeFromS.value, toS: scopeTimeToS.value }
    const next = followRecordWindow(current, oldBounds, newBounds)
    scopeTimeFromS.value = next.fromS
    scopeTimeToS.value = next.toS
    if (isWholeRecord(current, oldBounds)) scopeViewWindow.value = null
  },
)

const scopeConfigPanel = ref<InstanceType<typeof ScopeConfigPanel> | null>(null)
/** The Display panel, for the Autofit beside the status line (its own button left the panel with the
 *  icon-rail port, 2026-12-09). */
const scopeDisplayPanel = ref<InstanceType<typeof ScopeDisplayPanel> | null>(null)
const SCOPE_DRAWER_TABS = scopeDrawerTabs()
/** The frame, so a Math chip on the chart card can open the Math panel. */
const scopeRail = ref<InstanceType<typeof IconRailLayout> | null>(null)
const monitorRail = ref<InstanceType<typeof IconRailLayout> | null>(null)
const potTrackingRail = ref<InstanceType<typeof IconRailLayout> | null>(null)
/** Which inputs the record carries — the chart card's L and R disable a channel not captured. */
const scopeCapturedChannels = computed(() => capturedScopeChannels(scopeRecord.value?.channels))
/** Why the card's trigger-level stepper is dead, or null: the Trigger panel's own two cases. */
const scopeTriggerLevelBlocked = computed(() => {
  if (scopeMode.value === 'Roll') return 'Roll has no trigger: it draws the newest samples as they arrive.'
  if (scopeTriggerSource.value === 'Stimulus') return 'The stimulus trigger fires on the generator’s own repeat and has no level.'
  return null
})
/** The drawer's Annotations tab: the scope has one chart that carries notes. */
const SCOPE_ANNOTATION_TABLE: AnnotationTableView[] = [
  { view: OSCILLOSCOPE_ANNOTATION_VIEW, label: 'Oscilloscope', styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the chart to place it.' },
]
const scopeGeneratorPanel = ref<InstanceType<typeof GeneratorPanel> | null>(null)

/** This screen's own staged stimulus, never the FFT screen's — see useScopeStimulus.ts. */
const scopeStimulus = useScopeStimulus()

/** The rate the Acquisition panel has staged, which is what the generator must be playable at. */
const scopeStagedSampleRateHz = ref(192_000)

/**
 * The stimulus this measurement saved, out of its own params_json.
 *
 * <p>Not <code>loadedParams</code>, which for a kind in <code>HasNoLiveConfiguration</code> is the
 * live session's generator — i.e. whatever the device is set to, not what this measurement plays.
 * See scope/generator.ts.</p>
 */
const scopeGeneratorRestore = computed(() =>
  isOscilloscope.value ? scopeGeneratorFromParams(currentType.value?.paramsJson) : null,
)

/**
 * The stimulus filter chains this measurement plays through, out of the same document and for the
 * same reason as the stimulus above.
 *
 * <p>Read here only so a save can write back what a measurement already had when this screen is
 * not the one open; what puts them on the <em>editor</em> is the restore in the display watcher
 * below, which has to run for a scope measurement with no chain as well — the editor's store is
 * shared, so arriving at an unfiltered measurement must clear whatever the last one left.</p>
 */
const scopeGeneratorFilterRestore = computed(() =>
  isOscilloscope.value ? (scopeGeneratorFilterFromParams(currentType.value?.paramsJson) ?? null) : null,
)

/**
 * Pushes a generator edit to a scope that is <b>running</b>, and marks the measurement dirty.
 *
 * <p>The FFT screen's <code>applyGeneratorLive</code> one screen along, and through the same
 * <code>/api/generator</code> rather than through <code>/oscilloscope/retune</code>, which refuses
 * a generator on purpose: reconfiguring one books a stimulus-latency and capture-delay discard,
 * which cannot ride on a control that moves per pointer move. The scope's own capture is unaffected
 * either way — it reads the stream, and the new stimulus simply arrives in it.</p>
 *
 * <p><b>The gate is the run, and nothing else — which is where this screen parts company with the
 * FFT one.</b> There the generator is a live control in its own right: PLAY ON plays, with or
 * without an acquisition. Here the stimulus belongs to the capture, so it goes out with Run or
 * Single and stops with them (<code>OscilloscopeRunner</code> silences it in its own
 * <code>finally</code>), and a control touched while the scope is stopped stages what the next run
 * will play rather than playing it.</p>
 *
 * <p>It used to read <code>status.generatorLeft.enabled</code> as well, and that is how toggling a
 * channel restarted the tone after Stop: the device status is a 2 s poll, so for a moment after
 * Stop it still said the generator was on — and the push's own response then wrote that back into
 * <code>status</code>, so each toggle kept the next one "live". Reported from a bench 2026-11-27
 * with its own signature: clicking <b>L</b> started the <i>right</i> tone, because turning L off
 * pushed a request with R still enabled. Unchecking both broke the chain, which is why it then
 * stayed silent until Run.</p>
 */
function applyScopeGeneratorLive() {
  return withErrorReporting(async () => {
    markDirty()
    if (!scopeRunning.value) return

    const generator = scopeGeneratorPanel.value?.buildRequest()
    if (!generator) return
    status.value = await api.setGenerator({
      left: generator.left,
      right: generator.right,
      snapToBin: generator.snapToBin,
      // This screen's rate rather than the FFT screen's -- see GeneratorEndpoints'
      // streamConfigHint. A no-op while the run has the stream up at that rate already, which the
      // gate above now makes the only case; it stays because the request should name the rate the
      // stimulus is for rather than leave the server to guess at a screen.
      sampleRateHz: scopeStagedSampleRateHz.value,
    })
    scopeGeneratorPanel.value?.resyncTones(status.value)
  })
}
const scopeChart = ref<InstanceType<typeof OscilloscopeScreenChart> | null>(null)
/** The goniometer, mounted only while it is the view on screen. See scope/xy.ts. */
const scopeXyChart = ref<InstanceType<typeof ScopeXyChart> | null>(null)
/** The eye, mounted only while it is the view on screen. See scope/eye.ts. */
const scopeEyeChart = ref<InstanceType<typeof ScopeEyeChart> | null>(null)

/**
 * The readout under the chart: which readings it shows, and their statistics.
 *
 * <p>The rows are built here rather than in the table because this is the one place that knows all
 * four things they depend on — the record, which inputs are drawn, whether the cursors are gating,
 * and the capture configuration the statistics are counted against. It is also what keeps the
 * accumulation out of a component: a mounted table must not be what decides whether a record was
 * counted.</p>
 */
const scopeMeasurementSelection = useScopeMeasurements()
const scopeMeasurementPickerOpen = ref(false)

const {
  record: scopeRecord,
  overview: scopeOverview,
  running: scopeRunning,
  phase: scopePhase,
  error: scopeError,
  runError: scopeRunError,
  progressLabel: scopeProgressLabel,
  recordsTaken: scopeRecordsTaken,
  engineState: scopeEngineState,
  preTriggerReady: scopePreTriggerReady,
  msSinceTrigger: scopeMsSinceTrigger,
  forced: scopeForced,
  captureRates: scopeCaptureRates,
  recordBounds: scopeRecordBounds,
  window: scopeFetchedWindow,
  sampleRateHz: scopeSampleRateHz,
  start: startOscilloscope,
  retune: retuneOscilloscope,
  forceTrigger: forceOscilloscopeTrigger,
  cancel: cancelOscilloscopeRun,
  clear: clearOscilloscopeRun,
  switchOwner: switchOscilloscopeOwner,
  refresh: refreshOscilloscope,
  setWindow: setOscilloscopeWindow,
  setGate: setOscilloscopeGate,
  setResidual: setOscilloscopeResidual,
  setMaths: setOscilloscopeMaths,
  setXy: setOscilloscopeXy,
  setEye: setOscilloscopeEye,
  setMargin: setOscilloscopeMargin,
} = useOscilloscope()

/**
 * Whether the figures on screen are the cursors' or the whole window's.
 *
 * <p>Read off the <b>slice</b> and not off the cursors, the Measurements panel's own rule: the gate
 * rides on the same fetch as the picture, so a slice carrying a gated set is a slice whose gated
 * set is of that record. Keying on the cursors instead would label the previous capture's figures
 * "between the cursors" for one tick after a drag.</p>
 */
const scopeGated = computed(() =>
  (scopeRecord.value?.channels ?? []).some((slice) => slice.gated !== null),
)

/**
 * Which reference the pass/fail mask is built from: the first checked history item, or null.
 *
 * <p><b>The first rather than one picked from a list</b>, which is what lets the setting be stored
 * with no result id in it — see scope/mask.ts. Null whenever the mask is off, which is what the
 * chart reads as "no band".</p>
 */
const scopeMaskReferenceId = computed(() =>
  scopeMaskOn.value ? (visibleScopeOverlays.value[0]?.id ?? null) : null,
)
const scopeMaskReferenceName = computed(() =>
  scopeMaskOn.value ? (visibleScopeOverlays.value[0]?.detail.name ?? null) : null,
)

/** The record the tally last counted, so one capture is counted once however often it is re-fetched. */
let scopeMaskCounted = -1

/**
 * Folds one record's verdict into the run's tally.
 *
 * <p>Its own counter rather than the statistics' own, so neither depends on which watcher runs
 * first: the chart emits once per arriving record and this is deduped against the run's counter
 * exactly as the statistics are.</p>
 */
function onScopeMaskVerdict(verdict: ScopeMaskVerdict) {
  if (scopeRecordsTaken.value === scopeMaskCounted) return
  scopeMaskCounted = scopeRecordsTaken.value
  addMaskVerdict(scopeMaskTally.value, verdict)
  // Replaced rather than mutated, so the panel's own computed sees it move.
  scopeMaskTally.value = { ...scopeMaskTally.value }
}

/**
 * A tally spans one test. The measurement, the band and what it is built from each change what a
 * pass means, so each of them starts the count again — the statistics' own rule.
 */
watch(
  () => [
    currentTypeId.value,
    scopeMaskOn.value,
    scopeMaskToleranceV.value,
    scopeMaskToleranceS.value,
    scopeMaskReferenceId.value,
  ],
  () => {
    scopeMaskTally.value = newMaskTally()
    scopeMaskCounted = -1
  },
)

/** The chosen readings of the record on screen — what the table draws and the statistics count. */
/**
 * The traces this capture is offering a reading off, for the picker's Source control.
 *
 * <p>The same list the rows are built from, so the dialog cannot offer a source the table would
 * then have nothing to show for — and it follows the display rail's own Left and Right, because a
 * trace that is not drawn is not read either.</p>
 */
const scopeMeasurementSourceList = computed(() =>
  scopeMeasurementSources(scopeRecord.value, scopeShowLeft.value, scopeShowRight.value),
)

const scopeMeasurementTableRows = computed(() =>
  scopeMeasurementRows(scopeRecord.value, scopeMeasurementSelection.selected.value, {
    showLeft: scopeShowLeft.value,
    showRight: scopeShowRight.value,
    source: scopeGated.value ? 'gate' : 'window',
  }),
)
/**
 * The chart card's reading chips: the table's rows once there is a record, and before that the same
 * chips each reading a dash, so the card says what it is set to measure before anything is captured.
 */
const scopeChromeRows = computed(() =>
  scopeRecord.value
    ? scopeMeasurementTableRows.value
    : scopeMeasurementPlaceholderRows(scopeMeasurementSelection.selected.value, {
        // The inputs the next run will capture, a record not existing to say which it did.
        left: scopeShowLeft.value && (scopeConfigPanel.value?.stagedChannels.left ?? true),
        right: scopeShowRight.value && (scopeConfigPanel.value?.stagedChannels.right ?? true),
        maths: scopeMaths.value,
      }),
)

/**
 * Folds each arriving record into the statistics.
 *
 * <p>Watching the <b>record</b> rather than the rows: the rows change for display reasons too — a
 * channel ticked off, a measurement added — and counting on those would put one record into the
 * mean several times. A record object is replaced once per fetch and each one is a distinct
 * capture, so this counts captures.</p>
 *
 * <p>Statistics are kept whether or not the checkbox is showing them, so ticking it mid-run shows
 * what the run has already done rather than starting from one. What <i>does</i> start them again is
 * the signature moving, which is anything that makes the records stop being comparable.</p>
 */
/** The record the statistics last counted, so one capture is counted once however often it is re-fetched. */
let scopeRecordsCounted = -1

/**
 * The statistics belong to the measurement, so a switch away from it throws them out.
 *
 * <p>Here and not in <code>applyLoaded</code>, which is where it was first put and is wrong: that
 * runs on every re-apply of the stored display, and the autosave is one — it rewrites
 * <code>params_json</code>, the screen reads it back, and the count went to zero every time a
 * display control was touched. Everything short of a measurement switch is already covered by the
 * statistics signature, which clears them whenever a reading stops meaning the same thing.</p>
 */
watch(currentTypeId, () => {
  scopeMeasurementSelection.resetStats()
  scopeRecordsCounted = -1
})

watch(scopeRecord, (record) => {
  if (!isOscilloscope.value || !record) return

  // One capture counted once. The record object is replaced by every re-fetch, not only by a new
  // capture -- ticking Residual, turning the math channel on or moving the cursors all ask for the
  // same record again -- and counting those would put one record into the mean several times. The
  // run's own counter is what says a capture is new; it stops moving on a held Single, which is
  // exactly when there is nothing further to count.
  if (scopeRecordsTaken.value === scopeRecordsCounted) return
  scopeRecordsCounted = scopeRecordsTaken.value

  scopeMeasurementSelection.accumulate(
    scopeMeasurementTableRows.value,
    scopeStatsSignature(
      scopeCaptureSignature(scopeCaptureFacts.value),
      record,
      scopeGated.value ? 'gate' : 'window',
      scopeFetchedWindow.value,
    ),
  )
})

function currentScopeDisplay() {
  return {
    annotations: liveAnnotations.value,
    voltsPerDivision: scopeVoltsPerDivision.value,
    autoscaleVolts: scopeAutoscaleVolts.value,
    voltOffsetV: scopeVoltOffsetV.value,
    timeFromS: scopeTimeFromS.value,
    timeToS: scopeTimeToS.value,
    thickLines: scopeThickLines.value,
    showDataPoints: scopeShowDataPoints.value,
    showTriggerLevel: scopeShowTriggerLevel.value,
    showResidual: scopeShowResidual.value,
    cursorStyle: scopeCursorStyle.value,
    persistence: scopePersistence.value,
    intensityMode: scopeIntensityMode.value,
    intensityPalette: scopeIntensityPalette.value,
    maths: [{ ...scopeMaths.value[0] }, { ...scopeMaths.value[1] }] as [ScopeMathSpec, ScopeMathSpec],
    mathAxes: [{ ...scopeMathAxes.value[0] }, { ...scopeMathAxes.value[1] }] as [
      ScopeMathAxis,
      ScopeMathAxis,
    ],
    chartView: scopeChartView.value,
    drawing: scopeDrawing.value,
    showLeft: scopeShowLeft.value,
    showRight: scopeShowRight.value,
    measurements: [...scopeMeasurementSelection.selected.value],
    measurementStatistics: scopeMeasurementSelection.statistics.value,
    trendRow: scopeTrendRow.value,
    trendView: scopeTrendView.value,
    maskOn: scopeMaskOn.value,
    maskToleranceV: scopeMaskToleranceV.value,
    maskToleranceS: scopeMaskToleranceS.value,
  }
}

let scopeDisplayRestoring = false

function applyStoredScopeDisplay(paramsJson: string) {
  scopeDisplayRestoring = true
  // One argument. Handing it `currentScopeDisplay()` is how a new measurement comes to open wearing
  // the outgoing one's view -- see storedDisplayDefaults.test.ts, which reads this file as text.
  const display = scopeDisplayFromParams(paramsJson)
  applyLoadedAnnotations(display.annotations)
  scopeVoltsPerDivision.value = display.voltsPerDivision
  scopeVoltOffsetV.value = display.voltOffsetV
  scopeAutoscaleVolts.value = display.autoscaleVolts
  scopeTimeFromS.value = display.timeFromS
  scopeTimeToS.value = display.timeToS
  scopeThickLines.value = display.thickLines
  scopeShowDataPoints.value = display.showDataPoints
  scopeShowTriggerLevel.value = display.showTriggerLevel
  // A window belonging to the measurement being left would put the arriving one's box in the
  // wrong place until its chart reported for itself.
  scopeViewWindow.value = null
  scopeShowResidual.value = display.showResidual
  scopeCursorStyle.value = display.cursorStyle
  scopePersistence.value = display.persistence
  scopeIntensityMode.value = display.intensityMode
  scopeIntensityPalette.value = display.intensityPalette
  scopeMaths.value = [{ ...display.maths[0] }, { ...display.maths[1] }]
  scopeMathAxes.value = [{ ...display.mathAxes[0] }, { ...display.mathAxes[1] }]
  scopeChartView.value = display.chartView
  scopeDrawing.value = display.drawing
  scopeShowLeft.value = display.showLeft
  scopeShowRight.value = display.showRight
  // The selection comes back with the measurement, and the statistics start again with it: a mean
  // carried across a measurement switch would be of the other measurement's records.
  scopeMeasurementSelection.applyLoaded(display.measurements, display.measurementStatistics)
  scopeTrendRow.value = display.trendRow
  scopeTrendView.value = display.trendView
  scopeMaskOn.value = display.maskOn
  scopeMaskToleranceV.value = display.maskToleranceV
  scopeMaskToleranceS.value = display.maskToleranceS
  void nextTick(() => {
    scopeDisplayRestoring = false
  })
}

// Kind-gated like the impedance and crosstalk watchers, and for the same reason: this file applies
// every kind's display restore from one watcher, so an ungated one would overwrite whichever
// screen's state had just been restored from its own params.
watch(
  () => (isOscilloscope.value ? currentType.value?.paramsJson : undefined),
  (paramsJson) => {
    if (paramsJson) applyStoredScopeDisplay(paramsJson)
    // The generator's filter chains, onto the editor. Unconditional within this kind rather than
    // behind the `paramsJson` guard above: the editor's store is shared with the FFT screen, so
    // arriving at a scope measurement that stores no chain has to CLEAR what the last measurement
    // left, or its stimulus would be filtered by a patch belonging to another measurement. The
    // analysis pair is deliberately not touched -- this screen stores none, and its capture is
    // taken before the pipeline, so there is nothing one could filter.
    if (isOscilloscope.value) applyStoredGeneratorFilter(scopeGeneratorFilterFromParams(paramsJson))
  },
  { immediate: true },
)

// The Set level mode, target and load, over the defaults: the store is this screen's, and a
// measurement that states none must not open on the previous one's target. Keyed on the type id
// rather than on its params_json, which every autosave rewrites -- an autosave landing after a
// second edit would otherwise put the first one back (the chart line styles' lesson).
watch(
  () => (isOscilloscope.value ? currentType.value?.id : undefined),
  (id) => {
    if (id !== undefined) applyScopeLevelFromParams(scopeStimulus, currentType.value?.paramsJson)
  },
  { immediate: true },
)

watch(
  [
    scopeVoltsPerDivision,
    scopeVoltOffsetV,
    scopeAutoscaleVolts,
    scopeTimeFromS,
    scopeTimeToS,
    scopeThickLines,
    scopeShowDataPoints,
    scopeShowTriggerLevel,
    scopeShowLeft,
    scopeShowRight,
    scopeShowResidual,
    scopeCursorStyle,
    scopePersistence,
    scopeIntensityMode,
    scopeIntensityPalette,
    scopeMaths,
    // Each math channel's own vertical pair and its Autoscale. In this list by hand like every
    // model bound outside the panel's own form -- missing from it, a rung the reader sets is
    // discarded on the next measurement switch without a word, and with autosave off the Save
    // button never appears. This project has paid for that rule twice; measured again here, where
    // the three fields simply never reached params_json.
    scopeMathAxes,
    scopeChartView,
    scopeDrawing,
    // What the analyzer does with the records is a measurement setting, so a change to it is a
    // change to the measurement -- and both are bound here rather than inside the panel's form.
    scopeAccumulation,
    scopeAverageCount,
    // Which reading the plot under the table is of, and which picture -- display preferences like
    // the pair above them, and in this list for the same reason: both are bound outside the
    // panel's own form, so nothing else would notice them moving.
    scopeTrendRow,
    scopeTrendView,
    scopeMaskOn,
    scopeMaskToleranceV,
    scopeMaskToleranceS,
  ],
  () => {
    if (!scopeDisplayRestoring && isOscilloscope.value) markDirty()
  },
  // Deep, because the path is one object rather than five refs: a corner moved inside it is a
  // change to the measurement the same way a checkbox is.
  { deep: true },
)

/**
 * The residual is a <b>fetch</b> as well as a preference: it is computed server-side on the window
 * being drawn and arrives on the same slice, so it cannot be turned on without asking again.
 *
 * <p>Watched rather than emitted from the checkbox, unlike the cursor gate, because it is a
 * checkbox: it changes once per click, where a cursor changes once per pointer move.</p>
 */
watch(
  scopeShowResidual,
  (on) => {
    if (isOscilloscope.value) void setOscilloscopeResidual(on).catch(() => undefined)
  },
  { immediate: true },
)

/**
 * And so are the two math channels — each derived trace is computed server-side on the window
 * being drawn and arrives on the same slice, so picking an operation is a fetch as well as a
 * preference.
 *
 * <p><b>Both in one call</b>, because they ride on one request: two calls would be two fetches of
 * the same record, and on a running scope the second would be of a <em>later</em> one — two math
 * traces drawn against one waveform but not against each other.</p>
 *
 * <p><code>mathSpecQuery</code> rather than the raw specs, so off asks for nothing at all and a
 * scope with no math on sends the request it sent before any of this existed.</p>
 */
watch(
  scopeMaths,
  (specs) => {
    if (!isOscilloscope.value) return
    void setOscilloscopeMaths(specs.map(mathSpecQuery)).catch(() => undefined)
  },
  { immediate: true, deep: true },
)

/**
 * And so is the X–Y figure, which is the costliest of the three: it is the one slice that cannot
 * be summarised, so it carries sample pairs rather than columns and only the view that draws it
 * asks for it.
 */
watch(
  // The goniometer needs the figure to draw; the Channel delay readings need it to read. Either
  // asks for it, because the phase, the skew and the correlation are measured off that same figure
  // -- one fetch, so a reading and the picture it came from cannot disagree.
  () => scopeXyShowing.value || scopeMeasurementSelection.needsPair.value,
  (on) => {
    if (isOscilloscope.value) void setOscilloscopeXy(on).catch(() => undefined)
  },
  { immediate: true },
)

/**
 * The reconstruction kernel's context, asked for only by the one drawing mode that reconstructs.
 *
 * <p>sin(x)/x sums sixteen samples either side of every output point, and at the edge of a slice it
 * has nothing to reach into — so it renormalises over a one-sided kernel, which is honest and still
 * biased. For a window <em>inside</em> a record those samples exist on the analyzer, so it sends
 * them and the ends are reconstructed like the middle. Zero for Lines and for Dots, whose fetches
 * are then byte-identical to what they were before this existed.</p>
 */
watch(
  () => (drawingReconstructs(scopeDrawing.value) ? SINC_TAPS : 0),
  (margin) => {
    if (isOscilloscope.value) void setOscilloscopeMargin(margin).catch(() => undefined)
  },
  { immediate: true },
)

/** And the eye, the costliest of the four and asked for the same way. */
watch(
  scopeEyeShowing,
  (on) => {
    if (isOscilloscope.value) void setOscilloscopeEye(on).catch(() => undefined)
  },
  { immediate: true },
)

/**
 * The extremes of the <b>trigger source's own</b> channel, for the trigger's 50 % button.
 *
 * <p>Not the record's: a level half way between two channels' extremes sits on neither trace, which
 * is what 50 % did with both inputs captured (reported 2026-11-17 — the level landed in the gap
 * between the blue trace and the orange one). The trigger watches one channel, so the midpoint it
 * wants is that channel's, and <code>TriggerAutoLevel.FiftyPercent</code> says the same thing one
 * layer down.</p>
 */
const scopeTriggerFacts = computed(() =>
  // Off the whole record, never the zoom window -- see triggerChannelFacts for what reading the
  // drawn slice cost each of the three controls that share this.
  triggerChannelFacts(scopeOverview.value, scopeRecord.value, scopeTriggerSource.value === 'ChannelB' ? 1 : 0),
)
const scopeExtremes = computed(() => scopeTriggerFacts.value.extremes)

/**
 * What to add to a level read off the drawn trace to get the level the trigger compares.
 *
 * <p>One figure for the chart's line, a dragged level, the 50 % button, Autoset and a report, so
 * none of them can place the same level in two places. Read off the drawn record, which is the
 * trace the line is drawn against; it is the whole record's mean, so the overview of the same
 * capture says the same thing and is the fallback.</p>
 */
const scopeTriggerLevelOffsetV = computed(() =>
  triggerLevelOffsetV(scopeRecord.value ?? scopeOverview.value, scopeTriggerSource.value, scopeTriggerLfReject.value),
)

async function runOscilloscope(request: import('./api/client').OscilloscopeStartRequest) {
  // The generator is merged in here rather than built by ScopeConfigPanel: the panel composing the
  // stimulus is its sibling in the rail, and a retune must *not* carry one (the endpoint refuses
  // it), so this is the one path that adds it.
  const generator = scopeGeneratorPanel.value?.buildRequest()
  const withGenerator = generator
    ? { ...request, generatorLeft: generator.left, generatorRight: generator.right, snapToBin: generator.snapToBin }
    : request

  // Before the request, not after: the haze belongs to the configuration it was accumulated
  // under, and a record from the new one can arrive before an awaited start has returned.
  scopeCaptureFacts.value = request

  try {
    await startOscilloscope(withGenerator)
    if (status.value) scopeGeneratorPanel.value?.resyncTones(status.value)
  } catch {
    // The composable has already put the refusal on `scopeError`, which the screen prints.
  }
}

/**
 * A setting turned while the scope is running, handed to the capture in flight.
 *
 * <p><b>Nothing here restarts the run</b>, and that is the point: a scope is set up <em>while</em>
 * it is running, so "another measurement is still running — stop or cancel it first" is the one
 * answer a turned knob must never get. <code>/retune</code> is not a start and is not behind
 * <code>MeasurementRunGuard</code>.</p>
 *
 * <p><b>Except the sample rate</b>, which re-clocks the analyzer and so cannot be applied to a
 * capture in flight at all. The server refuses it by name; this answers that refusal before it
 * happens, by stopping and starting the run itself — which is what the user meant by turning the
 * control, and costs them nothing to find out.</p>
 */
/** True while a sample-rate change is being answered by a background stop and start. */
let scopeRestarting = false

async function onScopeRetune(request: import('./api/client').OscilloscopeStartRequest) {
  if (!scopeRunning.value) return

  if (Math.abs(request.sampleRateHz - scopeSampleRateHz.value) > 0.5) {
    // One restart at a time. The rate is a dropdown, so two picks in quick succession are ordinary,
    // and a second cancel/start pair overlapping the first would race `/start`'s own run guard --
    // which answers "another measurement is still running", the one answer a turned knob must never
    // get. Dropping the second costs nothing: the panel's debounced watcher sends the final state
    // again on the next tick.
    if (scopeRestarting) return
    scopeRestarting = true
    try {
      await cancelOscilloscopeRun()
      await runOscilloscope(request)
    } finally {
      scopeRestarting = false
    }
    return
  }

  scopeCaptureFacts.value = request

  try {
    await retuneOscilloscope(request)
  } catch {
    // The run ended between the check and the request -- the poll already says so, and a refusal
    // the user cannot act on is worse than silence.
  }
}

/** What the zoom bar draws its box from — the chart's own window, or the panel's before there is one. */
const scopeStripWindow = computed<ScopeTimeWindow>(
  () => scopeViewWindow.value ?? { fromS: scopeTimeFromS.value, toS: scopeTimeToS.value },
)

/** The axis the zoom bar draws: the record's span, or the one the settings are about to capture. */
const scopeStripBounds = computed<ScopeTimeWindow>(
  () => scopeRecordBounds.value ?? recordWindow(scopeRecordSeconds.value, scopeDisplayPreTriggerFraction.value),
)

/**
 * The zoom bar's box moved: the display panel's pair, which is what ends any drag-zoom the chart
 * was holding — so the box and the chart cannot disagree about where the window is.
 */
function onScopeStripWindow(next: ScopeTimeWindow) {
  const clamped = clampWindow(next, scopeStripBounds.value)
  scopeTimeFromS.value = clamped.fromS
  scopeTimeToS.value = clamped.toS
  scopeViewWindow.value = clamped
}

/**
 * The release of a trigger-line drag: whatever the debounce still owes, sent now.
 *
 * <p>The level is written live so the line and the box cannot disagree mid-drag, and the
 * <em>capture</em> follows on a debounce so a drag costs one request rather than one per pointer
 * move. Flushing on the release is what keeps the two from disagreeing after the user has let go.</p>
 */
function onScopeTriggerLevelCommitted() {
  scopeConfigPanel.value?.flushRetune()
}

/**
 * What a bench oscilloscope prints in the corner of its screen: Armed, Ready, Trig’d, Stop, Auto
 * or Scan.
 *
 * <p>It is what the status bar shows in place of a progress track on this screen (asked for
 * 2026-11-21), because a scope’s run does not progress — Normal and Auto go round the same loop
 * for as long as they are left, so a bar that fills says nothing where a word that changes says
 * whether the analyzer is waiting for a trigger it is never going to get. See
 * scope/triggerState.ts for which of the six each state comes to.</p>
 */
const scopeTriggerState = computed(() =>
  scopeTriggerBadge({
    engineState: scopeEngineState.value,
    preTriggerReady: scopePreTriggerReady.value,
    mode: scopeMode.value,
    forced: scopeForced.value,
    running: scopeRunning.value,
    msSinceTrigger: scopeMsSinceTrigger.value,
  }),
)

/**
 * The measured period of the triggered channel, or null where this record has none.
 *
 * <p>The figure both horizontal automatics are built on — Autoset, and the Time/div tile's own
 * Autoscale — so it is read once here rather than dug out of the record in two places.</p>
 */
const scopeMeasuredPeriodS = computed(() => scopeTriggerFacts.value.periodS)

/**
 * Whether there is a trigger to force: a run going, in a mode that has one.
 *
 * <p>Not narrowed to "and waiting", although that is the only state the analyzer acts in. A scope
 * that is triggering flips between waiting and filling forty times a second, and a button that
 * enabled and disabled itself at that rate would be unreadable; pressed while a record is filling
 * it simply does nothing, and the record that was filling is the one that appears.</p>
 */
const scopeCanForceTrigger = computed(() => scopeRunning.value && scopeMode.value !== 'Roll')

/**
 * Five cycles of what is on screen (asked for 2026-11-21) — Autoset's horizontal half on its own,
 * through the same `timebaseForCycles` so the two cannot come to disagree about what five cycles is.
 *
 * <p>A no-op with no frequency measured — a flat record, or a window holding less than one period
 * — because there is nothing to size a timebase from and the honest answer is to leave it where it
 * is.</p>
 *
 * <p><paramref name="showWholeRecord"/> is what tells a <b>press</b> from the automatic: a press
 * resets the window with it, for Autoset's own reason — the record has just changed length, and
 * showing the new one through the old window is how a press comes to look as though it did nothing.
 * The automatic does not, because the reader may be zoomed in on something while the frequency
 * drifts, and throwing that away is not what "keep the timebase right" asked for; the record-length
 * watcher above then follows an unzoomed window and merely clamps a deliberate one, which is the
 * rule it was written for.</p>
 */
function applyScopeTimebase(showWholeRecord: boolean) {
  const period = scopeMeasuredPeriodS.value
  if (period === null) return

  const perDivision = timebaseForCycles(period)
  if (perDivision === null) return

  scopeRecordSeconds.value = recordSecondsFor(perDivision)
  if (!showWholeRecord) return
  const whole = recordWindow(scopeRecordSeconds.value, scopeDisplayPreTriggerFraction.value)
  scopeTimeFromS.value = whole.fromS
  scopeTimeToS.value = whole.toS
  scopeViewWindow.value = null
}

/**
 * The Time/div tile's Autoscale, which is a <b>mode</b> since 2026-11-22 rather than a press.
 *
 * <p>Turning it on applies at once and unconditionally — that press is the reader asking for it
 * now, and a toggle that waited for the next record would read as a button that did nothing.</p>
 */
function autoscopeTimebase() {
  scopeAutoscaleTimebase.value = !scopeAutoscaleTimebase.value
  if (scopeAutoscaleTimebase.value) applyScopeTimebase(true)
}

/** The last capture this knob has acted on, so one record is acted on once. */
let scopeAutoscaleCounted = -1
/** Whether the previous record was a step of the search, so the one that finds a period is fitted. */
let scopeTimebaseSearching = false

/**
 * And while it is on: one decision per capture — leave it, fit it, or widen the search.
 *
 * <p><b>Here rather than in the Acquisition panel</b>, which owns the knob, because everything this
 * reads is on the record. Its vertical counterpart is the other way about and in
 * <code>ScopeDisplayPanel</code> for the same reason: each lives where its input is.</p>
 *
 * <p><b>Keyed on the run's own counter, not on the record arriving</b>, for the reason the
 * statistics beside it are: the record object is replaced by every re-fetch — ticking Residual,
 * turning a math channel on, moving a cursor — and a search that stepped on those would walk the
 * timebase while nothing was being captured.</p>
 *
 * <p>What decides between the three is <code>timebaseAction</code>, which is where the band and the
 * search are written down and tested; the band is what stops this re-tuning the capture every time
 * a measured frequency wanders across a rung boundary, and a re-tune throws away the record in
 * flight.</p>
 */
watch(scopeRecord, (record) => {
  if (!isOscilloscope.value || !record || !scopeAutoscaleTimebase.value) return
  if (scopeRecordsTaken.value === scopeAutoscaleCounted) return
  scopeAutoscaleCounted = scopeRecordsTaken.value

  const action = timebaseAction(
    scopeRecordSeconds.value,
    scopeMeasuredPeriodS.value,
    { forced: scopeForced.value },
    scopeTimebaseSearching,
  )
  scopeTimebaseSearching = action === 'widen'

  if (action === 'fit') applyScopeTimebase(false)
  // One rung coarser, and the ladder's own top is what ends the search: `stepLadder` answers the
  // value it was given once there is nothing above it, so this settles rather than repeating.
  else if (action === 'widen')
    scopeRecordSeconds.value = recordSecondsFor(
      stepLadder(SCOPE_TIME_PER_DIVISION_LADDER, timePerDivisionFor(scopeRecordSeconds.value), 1),
    )
})

/**
 * One press that makes an unknown signal readable and standing still.
 *
 * <p><b>Against Autofit, which is already on the display rail.</b> Autofit frames the
 * <em>record</em> — the whole of it across — which is the right answer for looking at a capture and
 * the wrong one for looking at a waveform: twenty cycles in a few hundred pixels says nothing about
 * the shape of one. Autoset shows a few cycles, taken from the measured frequency, and sets the
 * trigger to the middle of the signal so they stand still. See scope/autoset.ts.</p>
 *
 * <p><b>In the run row rather than the display rail</b>, which is where a bench instrument puts it
 * and is the honest place: what it writes crosses two panels — the vertical and the window belong
 * to the display, the timebase and the trigger level to the settings — so it belongs to neither.</p>
 */
function autosetOscilloscope() {
  const extremes = scopeExtremes.value
  if (!extremes) return

  const period = scopeMeasuredPeriodS.value
  const result = scopeAutoset({
    maxV: extremes.maxV,
    minV: extremes.minV,
    // Through the one computed, so Autoset and the Time/div tile's Autoscale cannot come to
    // disagree about which channel's frequency they are reading.
    frequencyHz: period === null ? null : 1 / period,
    triggerLevelOffsetV: scopeTriggerLevelOffsetV.value,
  })
  if (!result) return

  scopeVoltsPerDivision.value = result.voltsPerDivision
  scopeVoltOffsetV.value = result.offsetV
  // The timebase, which is the whole of what Autoset does horizontally: the record is made three
  // periods long rather than a window of three periods being chosen inside whatever was set.
  if (result.timePerDivisionS !== null) scopeRecordSeconds.value = recordSecondsFor(result.timePerDivisionS)
  // And the window is then all of it (asked for 2026-11-21). Read *after* the record is written,
  // so it is the span the next capture will have; the record-length watcher sees a window that is
  // already the new record's own and clamps it to itself. The zoom goes with it, or a window
  // dragged on the chart would go on overriding the one Autoset has just chosen and the press
  // would read as having done nothing.
  const whole = recordWindow(scopeRecordSeconds.value, scopeDisplayPreTriggerFraction.value)
  scopeTimeFromS.value = whole.fromS
  scopeTimeToS.value = whole.toS
  scopeViewWindow.value = null
  scopeTriggerLevelV.value = result.triggerLevelV
  // A level only takes effect on the next arm, so a run already going is retuned -- which is what
  // the dragged level's own commit does.
  onScopeTriggerLevelCommitted()
}

/**
 * A cursor drag has ended, or a box was typed into: the measurements are gated to the pair.
 *
 * <p>The window travels to the server and it <b>re-measures</b> over those samples, which is the
 * point — gating on the client would be a reading of the min/max columns the chart happens to be
 * drawing rather than a measurement of the record. Only the <em>time</em> pair gates; a pair of
 * levels names no stretch of anything. See <code>cursorGate</code>.</p>
 *
 * <p>On the commit rather than in a watcher, because the gate is a fetch: a watcher on the pair
 * would ask the server for a window per pointer move.</p>
 */
function onScopeCursorsCommitted() {
  void setOscilloscopeGate(cursorGate(scopeCursors.value)).catch(() => undefined)
}

/**
 * The trigger-position marker was dragged: the fraction is written live, the capture re-armed once
 * on the release.
 *
 * <p>The same pair the trigger level uses, and now meaningful <em>mid-run</em>: the pre-trigger is
 * a setting the analyzer takes in place, so the drag re-arms rather than needing a Stop.</p>
 */
function onScopePreTriggerChanged(fraction: number) {
  scopePreTriggerFraction.value = fraction
}

function onScopePreTriggerCommitted() {
  scopeConfigPanel.value?.flushRetune()
}

/** "Set axis" from the chart: the window on screen written back into the display panel's boxes. */
function onScopeAxisWindow(window: ScopeAxisWindow) {
  const bounds = scopeRecordBounds.value ?? recordWindow(scopeRecordSeconds.value, scopeDisplayPreTriggerFraction.value)
  const clamped = clampWindow({ fromS: window.fromS, toS: window.toS }, bounds)
  scopeTimeFromS.value = clamped.fromS
  scopeTimeToS.value = clamped.toS
  // The vertical pair is V/div and a centre, so a dragged window is turned back into a rung rather
  // than written as two ends -- which is the whole reason the graticule stays countable.
  const fit = fitVoltWindow(window.topV, window.bottomV)
  scopeVoltsPerDivision.value = fit.voltsPerDivision
  scopeVoltOffsetV.value = fit.offsetV
}

let scopeWindowHandle: ReturnType<typeof setTimeout> | null = null
let scopeWindowAsked: string | null = null
// What the references were last cut to, for the watcher below: the zoom the chart asked for (null
// when it is showing the whole live record), its column budget, and the live span they were cut to
// while unzoomed.
let scopeZoomAsked: TimeSpan | null = null
let scopeColumnsAsked = 0
let scopeReferenceSpan: TimeSpan | null = null

/**
 * Asks the server for the slice the window on screen covers.
 *
 * <p><b>Driven by the chart rather than by the display panel's boxes</b>, and that is the fix for
 * what a zoom used to look like: a drag moves uPlot's scales in place, so the boxes never hear
 * about it, nothing was re-fetched, and the chart went on drawing the overview's min/max columns —
 * which at a tight zoom is a vertical stroke per column rather than the waveform. Reported
 * 2026-11-17 as "not all data is shown when zoomed in", and it is the same lesson as the
 * spectrum's `reportViewport`: the chart is the only thing that knows what is drawn. The boxes
 * still reach here, one step further round — they move the chart's own window, which reports.</p>
 *
 * <p>Debounced because a reset, a Back and a rebuild each move the window within a few
 * milliseconds of each other, and de-duplicated because the chart re-reports the window it is
 * already showing whenever a record arrives in it. The *token* inside the composable is what stops
 * a late answer winning; this is only about not asking.</p>
 */
function requestScopeSlice(
  window: { fromS: number; toS: number } | null,
  columns: number,
  alreadyDebounced = false,
  // The references' own zoom, where it differs from the live slice's -- see referenceZoom.
  refZoom: TimeSpan | null = window,
) {
  const spell = (w: TimeSpan | null) => (w ? `${w.fromS}:${w.toS}` : 'whole')
  const key = `${spell(window)}|${spell(refZoom)}:${columns}`
  if (key === scopeWindowAsked) return
  scopeWindowAsked = key

  const ask = () => {
    scopeWindowHandle = null
    void setOscilloscopeWindow(window, columns).catch(() => undefined)
    // The reference traces follow the same window, the same column budget and the same display
    // path: a stored capture cut to a different window is of a different moment, and one read
    // through a different filter is a comparison of two different things. Asked for here rather
    // than watched, so the live slice and the references are requested from one place. Unzoomed,
    // that window is the span the chart is drawing rather than "whole" -- see scope/referenceWindow.
    scopeZoomAsked = refZoom
    scopeColumnsAsked = columns
    const span = liveSpan(scopeStripBounds.value)
    scopeReferenceSpan = refZoom ? null : span
    void setScopeOverlayWindow(
      referenceWindow(refZoom, span),
      columns,
    ).catch(() => undefined)
  }

  if (scopeWindowHandle !== null) clearTimeout(scopeWindowHandle)

  // **One debounce, not two.** The chart already holds a window for 150 ms before it reports one
  // (VIEWPORT_DEBOUNCE_MS, which is the documented one: it collapses the pair of reports a rebuild
  // makes), and this then waited another 120 -- so a zoom gesture was 270 ms old before the slice
  // it needed was even asked for. This delay predates the chart's and is only still wanted by the
  // one caller that has no chart behind it, the X-Y and Eye views' watcher on the rail's boxes,
  // where each keystroke would otherwise be a fetch.
  if (alreadyDebounced) ask()
  else scopeWindowHandle = setTimeout(ask, 120)
}

// An unzoomed chart's references are cut to the span it is drawing -- the live record's, or before
// anything is captured the one the settings are about to capture (scopeStripBounds, which is also
// the zoom bar's axis) -- so they are cut again when that span moves: a new timebase, a pre-trigger
// drag, or the first record arriving. Nothing
// else would ask: the chart reports the same unzoomed window either side of a timebase change.
watch(
  () => liveSpan(scopeStripBounds.value),
  (span) => {
    if (scopeZoomAsked !== null) return
    // Before the chart has reported a window -- nothing captured yet, which is exactly when somebody
    // opens a measurement to look at a simulation -- the server's own column budget stands in.
    const columns = scopeColumnsAsked > 0 ? scopeColumnsAsked : undefined
    if (!spanMoved(scopeReferenceSpan, span, columns ?? 1600)) return
    scopeReferenceSpan = span
    void setScopeOverlayWindow(referenceWindow(null, span), columns).catch(() => undefined)
  },
  { immediate: true },
)

/**
 * The X–Y view's own window, which is the display rail's Time window and nothing else.
 *
 * <p>That is forced rather than chosen: the goniometer has no time axis, so it has no drag-zoom and
 * no zoom bar, and <code>onScopeViewport</code> — the one thing that moves the fetch's window while
 * the waveform is on screen — belongs to a chart that is not mounted. Without this the slice stays
 * at whatever the waveform view last asked for and the rail's boxes do nothing, which reads as a
 * broken control rather than as a missing one.</p>
 *
 * <p>So entering the view also <b>clears any zoom</b>: a drag belongs to the waveform, and leaving
 * it set would make the boxes and the picture disagree about which stretch is drawn.</p>
 */
watch(
  () => [scopePlaneShowing.value, scopeTimeFromS.value, scopeTimeToS.value] as const,
  ([showing, fromS, toS]) => {
    if (!isOscilloscope.value || !showing) return
    scopeViewWindow.value = null
    const bounds = scopeRecordBounds.value
    const whole = !bounds || (fromS <= bounds.fromS && toS >= bounds.toS)
    requestScopeSlice(whole ? null : { fromS, toS }, SCOPE_DEFAULT_COLUMNS)
  },
  { immediate: true },
)

function onScopeViewport(view: import('./components/OscilloscopeScreenChart.vue').ScopeViewport) {
  if (!isOscilloscope.value) return
  // What the chart has ended up showing, whatever moved it. The zoom bar reads this.
  scopeViewWindow.value = { fromS: view.fromS, toS: view.toS }
  const bounds = scopeRecordBounds.value
  // No record yet, or a window that reaches both ends of one: the overview is the answer, and it is
  // what the zoom strip will draw over.
  const whole = !bounds || (view.fromS <= bounds.fromS && view.toS >= bounds.toS)
  // The references judge "zoomed" against the span the chart draws, which exists with nothing
  // captured; the live slice against the record, which does not.
  const refZoom = referenceZoom(view, liveSpan(scopeStripBounds.value), view.columns)
  requestScopeSlice(whole ? null : { fromS: view.fromS, toS: view.toS }, view.columns, true, refZoom)
}


// Output-impedance chart display preferences — the crosstalk arrangement, through
// outputImpedance/display.ts so the report restores a stored type the way the screen does.
const outputImpedanceZTopOhms = ref(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.zTopOhms)
const outputImpedanceZBottomOhms = ref(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.zBottomOhms)
const outputImpedanceZScale = ref<import('./api/client').ImpedanceZScale>(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.zScale)
/**
 * Whether the right channel was the reference, and the nominal load the damping factor is quoted
 * against — for the run actually on screen. The live one when there is one, otherwise the first
 * checked history item, read from its own params.
 *
 * <p>Both live only on the runner. Asking it while idle returned `false` and `0`, so a saved result
 * checked on from History drew its Zout curve and then offered no damping factor (the axis needs
 * `nominal / |Z|`, which zero cannot form) with the Phase box greyed out — even for a run whose own
 * settings say it measured one. Reported 2026-09-24 against "DF 8-4 ohm, right channel as
 * reference".</p>
 */
const outputImpedanceRunFacts = computed(() => {
  const live = {
    rightChannelIsReference: outputImpedanceReferenced.value,
    nominalOhms: outputImpedanceNominalOhms.value,
  }
  if (outputImpedanceTraces.value.length > 0) return live

  const stored = visibleOutputImpedanceOverlays.value[0]
  if (!stored) return live

  const facts = outputImpedanceRunFactsFromParams(stored.detail.paramsJson)
  return {
    rightChannelIsReference: facts.rightChannelIsReference ?? live.rightChannelIsReference,
    nominalOhms: facts.nominalOhms ?? live.nominalOhms,
  }
})

const outputImpedanceShowDampingFactor = ref(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.showDampingFactor)
const outputImpedanceShowPhase = ref(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.showPhase)
const outputImpedanceXFromHz = ref(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.xFromHz)
const outputImpedanceXToHz = ref(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.xToHz)
const outputImpedancePhaseTopDeg = ref(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.phaseTopDeg)
const outputImpedancePhaseBottomDeg = ref(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.phaseBottomDeg)
const outputImpedanceThickLines = ref(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.thickLines)
const outputImpedanceShowDataPoints = ref(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.showDataPoints)
const outputImpedanceAutofitOnDone = ref(DEFAULT_OUTPUT_IMPEDANCE_DISPLAY.autofitOnDone)

let outputImpedanceDisplayRestoring = false

function currentOutputImpedanceDisplay(): OutputImpedanceDisplay {
  return {
    // The one display field that is not a ref of this screen's own: annotations live in the shared
    // useAnnotations singleton, because a measurement keeps one list across all of its charts. Here
    // so a note placed or edited marks the measurement dirty like every other display change, and so
    // a live report renders the chart with what is on it.
    annotations: liveAnnotations.value,
    zTopOhms: outputImpedanceZTopOhms.value,
    zBottomOhms: outputImpedanceZBottomOhms.value,
    zScale: outputImpedanceZScale.value,
    showDampingFactor: outputImpedanceShowDampingFactor.value,
    showPhase: outputImpedanceShowPhase.value,
    xFromHz: outputImpedanceXFromHz.value,
    xToHz: outputImpedanceXToHz.value,
    phaseTopDeg: outputImpedancePhaseTopDeg.value,
    phaseBottomDeg: outputImpedancePhaseBottomDeg.value,
    thickLines: outputImpedanceThickLines.value,
    showDataPoints: outputImpedanceShowDataPoints.value,
    autofitOnDone: outputImpedanceAutofitOnDone.value,
  }
}

function applyStoredOutputImpedanceDisplay(paramsJson: string) {
  outputImpedanceDisplayRestoring = true
  const display = outputImpedanceDisplayFromParams(paramsJson)
  // The notes come back with the rest of the display state, and are applied even when the
  // list is empty -- a measurement that has never carried one must not be left showing the
  // previous measurement's, which is what every other field here deliberately does.
  applyLoadedAnnotations(display.annotations)
  outputImpedanceZTopOhms.value = display.zTopOhms
  outputImpedanceZBottomOhms.value = display.zBottomOhms
  outputImpedanceZScale.value = display.zScale
  outputImpedanceShowDampingFactor.value = display.showDampingFactor
  outputImpedanceShowPhase.value = display.showPhase
  outputImpedanceXFromHz.value = display.xFromHz
  outputImpedanceXToHz.value = display.xToHz
  outputImpedancePhaseTopDeg.value = display.phaseTopDeg
  outputImpedancePhaseBottomDeg.value = display.phaseBottomDeg
  outputImpedanceThickLines.value = display.thickLines
  outputImpedanceShowDataPoints.value = display.showDataPoints
  outputImpedanceAutofitOnDone.value = display.autofitOnDone
  void nextTick(() => {
    outputImpedanceDisplayRestoring = false
  })
}

watch(
  () => (isOutputImpedance.value ? currentType.value?.paramsJson : undefined),
  (paramsJson) => {
    if (paramsJson) applyStoredOutputImpedanceDisplay(paramsJson)
  },
  { immediate: true },
)

watch(
  [
    outputImpedanceZTopOhms, outputImpedanceZBottomOhms, outputImpedanceZScale, outputImpedanceShowDampingFactor,
    outputImpedanceShowPhase, outputImpedanceXFromHz, outputImpedanceXToHz, outputImpedancePhaseTopDeg,
    outputImpedancePhaseBottomDeg, outputImpedanceThickLines, outputImpedanceShowDataPoints, outputImpedanceAutofitOnDone,
  ],
  () => {
    if (!outputImpedanceDisplayRestoring && isOutputImpedance.value) markDirty()
  },
)

// The potentiometer-tracking screen's display state and the tolerance it judges against, as one
// object: every field is a stored preference of the type, read and written together.
const potTrackingDisplay = ref<PotTrackingDisplay>({ ...DEFAULT_POT_TRACKING_DISPLAY })
let potTrackingDisplayRestoring = false

function applyStoredPotTrackingDisplay(paramsJson: string) {
  potTrackingDisplayRestoring = true
  potTrackingDisplay.value = potTrackingDisplayFromParams(paramsJson)
  // Applied even when the list is empty: a measurement that has never carried a note must not be
  // left showing the previous measurement's.
  applyLoadedAnnotations(potTrackingAnnotationsFromParams(paramsJson))
  void nextTick(() => {
    potTrackingDisplayRestoring = false
  })
}

watch(
  () => (isPotTracking.value ? currentType.value?.paramsJson : undefined),
  (paramsJson) => {
    if (paramsJson) applyStoredPotTrackingDisplay(paramsJson)
  },
  { immediate: true },
)

watch(
  potTrackingDisplay,
  () => {
    if (!potTrackingDisplayRestoring && isPotTracking.value) markDirty()
  },
  { deep: true },
)

/** The tolerance as the readings take it. */
const potTrackingTolerance = computed(() => ({
  toleranceDb: potTrackingDisplay.value.toleranceDb,
  downToDb: potTrackingDisplay.value.toleranceDownToDb,
}))

// The poll runs while the screen is open and is let go of when it is left; a run going on in the
// meantime is picked up by the first answer on the way back.
watch(
  isPotTracking,
  (selected) => {
    if (selected) startPotTrackingPoll()
    else stopPotTrackingPoll()
  },
  { immediate: true },
)

// The monitor screen's display state and its settle tolerances, as one object: every field is a
// stored preference of the type, read and written together -- pot tracking's arrangement.
const monitorDisplay = ref<MonitorDisplay>({ ...DEFAULT_MONITOR_DISPLAY, tolerances: {} })
let monitorDisplayRestoring = false

function applyStoredMonitorDisplay(paramsJson: string) {
  monitorDisplayRestoring = true
  monitorDisplay.value = monitorDisplayFromParams(paramsJson)
  applyLoadedAnnotations(monitorAnnotationsFromParams(paramsJson))
  void nextTick(() => {
    monitorDisplayRestoring = false
  })
}

watch(
  () => (isMonitor.value ? currentType.value?.paramsJson : undefined),
  (paramsJson) => {
    if (paramsJson) applyStoredMonitorDisplay(paramsJson)
  },
  { immediate: true },
)

watch(
  monitorDisplay,
  () => {
    if (!monitorDisplayRestoring && isMonitor.value) markDirty()
  },
  { deep: true },
)

watch(
  isMonitor,
  (selected) => {
    if (selected) startMonitorPoll()
    else stopMonitorPoll()
  },
  { immediate: true },
)

// A run — or its pause — survives a reload, so arriving on the screen re-attaches.
watch(isOutputImpedance, (selected) => {
  if (selected) arrivalRefresh(refreshOutputImpedance())
}, { immediate: true })

function runImpedance(continuous: boolean) {
  const request = impedanceConfigPanel.value?.buildRequest(continuous)
  if (!request) return

  return withErrorReporting(async () => {
    await startImpedance(request)
  })
}

/**
 * Captures one calibration standard. The same runner and the same request shape as a measurement —
 * only `calTarget` differs — so this goes through the panel's own builder rather than assembling a
 * second request here.
 */
function calibrateImpedance(target: import('./api/client').ImpedanceCalTargetName) {
  const request = impedanceConfigPanel.value?.buildRequest(false, target)
  if (!request) return

  return withErrorReporting(async () => {
    await startImpedance(request)
  })
}

function cancelImpedance() {
  return withErrorReporting(async () => {
    await cancelImpedanceRun()
  })
}

function clearImpedance() {
  return withErrorReporting(async () => {
    await clearImpedanceRun()
  })
}

/**
 * RUN keeps measuring until stopped; SINGLE measures once. The panel builds the request and this
 * decides which of the two it is — the panel has no reason to know, and putting the choice in one
 * place is what keeps the two buttons from drifting apart.
 */
function runFrequencyResponse(continuous: boolean) {
  const request = responseConfigPanel.value?.buildRequest(continuous)
  if (!request) return

  // Without a reference channel the right input is a trace in its own right and worth showing; with
  // one it is the yardstick, and the previous app hid it for exactly that reason.
  responseShowRight.value = !request.rightChannelIsReference
  return withErrorReporting(async () => {
    await startResponse(request)
  })
}

function cancelFrequencyResponse() {
  return withErrorReporting(async () => {
    await cancelResponseRun()
  })
}

function clearFrequencyResponse() {
  return withErrorReporting(async () => {
    await clearResponseRun()
    // With the curves: the pin names a frequency on a grid that no longer exists, and the rail it
    // was holding has just gone with it. The hover goes too, since the pointer may be sitting on
    // the plot at the moment Clear is pressed and nothing would fire to drop it.
    pinnedResponseHz.value = null
    hoveredResponseHz.value = null
  })
}

/**
 * The stepped-sine Bode plot. Single-shot only — a hundred-point run is minutes long, so repeating
 * it is the sweep screen's model (one RUN SWEEP button) rather than the chirp's RUN/SINGLE pair.
 *
 * Driven from the panel's own `run` emit, exactly as the two sweep panels are: the button calls
 * `run()` and the validated form arrives here, which keeps the form and its validation in one place.
 */
function runSteppedResponse(request: import('./api/client').SteppedResponseStartRequest) {
  // Without a reference channel the right input is a trace in its own right and worth showing; with
  // one it is the yardstick, and the previous app hid it for exactly that reason.
  responseShowRight.value = !request.rightChannelIsReference
  return withErrorReporting(async () => {
    await startSteppedResponse(request)
  })
}

/** The output-impedance run: RUN SWEEP starts the first load's pass; CONTINUE, at the pause, the second's. */
function runOutputImpedance(request: import('./api/client').OutputImpedanceStartRequest) {
  return withErrorReporting(async () => {
    await startOutputImpedance(request)
  })
}

function continueOutputImpedance() {
  return withErrorReporting(() => continueOutputImpedanceRun())
}

function cancelOutputImpedance() {
  return withErrorReporting(() => cancelOutputImpedanceRun())
}

function clearOutputImpedance() {
  return withErrorReporting(() => clearOutputImpedanceRun())
}

const potTrackingConfigPanel = ref<InstanceType<typeof PotTrackingConfigPanel> | null>(null)
const potTrackingChart = ref<InstanceType<typeof PotTrackingChart> | null>(null)

function runPotTracking(request: import('./api/client').PotTrackingStartRequest) {
  return withErrorReporting(async () => {
    await startPotTracking(request)
  })
}

/** Capture reference: the panel asks, this runs it, and the answer goes back to the panel to keep. */
async function capturePotTrackingReference(request: import('./api/client').PotTrackingStartRequest) {
  let reference: import('./api/client').PotTrackingStoredReference | null = null
  try {
    await withErrorReporting(async () => {
      reference = await capturePotTrackingReferenceRun(request)
    })
  } finally {
    potTrackingConfigPanel.value?.setStoredReference(reference)
  }
}

function cancelPotTracking() {
  return withErrorReporting(() => cancelPotTrackingRun())
}

function clearPotTracking() {
  return withErrorReporting(async () => {
    await clearPotTrackingRun()
    // The pin names a column of a curve that has just gone, as on the response screen.
    pinnedPotDb.value = null
    hoveredPotDb.value = null
  })
}

/**
 * The pot chart's cursor (Joost, 2026-12-13): the pinned column beats the hovered one, and either
 * takes the Readouts tab's Error and Attenuation tiles over -- the hover only while stopped (see
 * potTracking/readoutTiles.ts). Dropped on a measurement change, the response screen's rule.
 */
const pinnedPotDb = ref<number | null>(null)
const hoveredPotDb = ref<number | null>(null)
watch(currentTypeId, () => {
  pinnedPotDb.value = null
  hoveredPotDb.value = null
})
const potTrackingCursor = computed<import('./potTracking/readoutTiles').PotCursor | null>(() =>
  pinnedPotDb.value !== null
    ? { attenuationDb: pinnedPotDb.value, pinned: true }
    : hoveredPotDb.value !== null
      ? { attenuationDb: hoveredPotDb.value, pinned: false }
      : null,
)

/**
 * The curve the screen's figures are read off -- Autofit, the chips, the Measurements tab: the live
 * one, else the first stored run drawn, so a saved run opened on its own is judged as well.
 */
const potTrackingShownStored = computed(() =>
  (potTrackingStatus.value?.bins.length ?? 0) > 0 ? null : (visiblePotTrackingOverlays.value[0] ?? null),
)
const potTrackingFitBins = computed(
  () => potTrackingShownStored.value?.potTracking?.bins ?? potTrackingStatus.value?.bins ?? [],
)
const potTrackingFitBinWidthDb = computed(
  () => potTrackingShownStored.value?.potTracking?.binWidthDb ?? potTrackingStatus.value?.binWidthDb ?? 0.5,
)
// The Readouts tab (potTracking/readoutTiles.ts): the pot's position now while tracking, and the
// figures of the curve the chart and the Measurements tab are judged on.
const potTrackingReadoutTileSet = computed(() => {
  const tiles = potTrackingReadoutTiles(
    potTrackingStatus.value,
    potTrackingRunning.value,
    potTrackingFitBins.value,
    potTrackingFitBinWidthDb.value,
    potTrackingTolerance.value,
    potTrackingCursor.value,
  )
  return { L: tiles, R: tiles }
})
const potTrackingReadoutLabel = computed(() => {
  const stored = potTrackingShownStored.value
  const cursor = potTrackingCursor.value
  const curve = stored ? `curve tiles: ${stored.detail.name}, the stored result on the chart` : null
  let live: string
  if (cursor && (cursor.pinned || !potTrackingRunning.value)) {
    live = cursor.pinned
      ? `Error and Attenuation: the pinned cursor, ${formatPotAttenuationDb(cursor.attenuationDb)} — click it again on the chart to release it`
      : `Error and Attenuation: the cursor, ${formatPotAttenuationDb(cursor.attenuationDb)} — click the chart to pin it`
  } else if (potTrackingRunning.value) {
    live = 'Live tiles: the newest record — click the chart to pin a cursor'
  } else {
    live = 'Error and Attenuation: move the pointer over the chart, or click it to pin a cursor'
  }
  return [live, curve ?? (potTrackingRunning.value ? 'curve tiles: this run' : 'curve tiles: the last run')].join(' · ')
})
const potTrackingDisplayPanels = new Map<string, { autofitAll: () => void }>()
function onPotTrackingDisplayPanel(section: string, el: unknown) {
  if (el) potTrackingDisplayPanels.set(section, el as { autofitAll: () => void })
  else potTrackingDisplayPanels.delete(section)
}
/** Set axis on the pot-tracking card: the four boxes the Range item shows, written together. */
function onPotTrackingAxisWindow(w: import('./potTracking/setAxis').PotAxisWindow) {
  potTrackingDisplay.value.xFromDb = w.xFromDb
  potTrackingDisplay.value.xToDb = w.xToDb
  potTrackingDisplay.value.yTopDb = w.yTopDb
  potTrackingDisplay.value.yBottomDb = w.yBottomDb
}

function autofitPotTrackingChart() {
  ;(potTrackingDisplayPanels.get('range') ?? potTrackingDisplayPanels.get('display'))?.autofitAll()
}

const monitorConfigPanel = ref<InstanceType<typeof MonitorConfigPanel> | null>(null)
const monitorChart = ref<InstanceType<typeof MonitorChart> | null>(null)

function runMonitor(request: import('./api/client').MonitorStartRequest) {
  return withErrorReporting(async () => {
    await startMonitor(request)
  })
}

function cancelMonitor() {
  return withErrorReporting(() => cancelMonitorRun())
}

function clearMonitor() {
  return withErrorReporting(() => clearMonitorRun())
}

/**
 * The readings the screen's figures are read off -- the chips, the Measurements tab: the live run's,
 * else the first stored run drawn, so a saved run opened on its own is read as well.
 */
const monitorShownStored = computed(() =>
  (monitorStatus.value?.pointCount ?? 0) > 0 ? null : (visibleMonitorOverlays.value[0] ?? null),
)
const monitorShownPoints = computed(
  () => monitorShownStored.value?.monitor?.points ?? monitorStatus.value?.points ?? [],
)
/** Whether the readings on screen were taken with a tone -- the figures offered follow it. */
const monitorToneOn = computed(() => {
  const stored = monitorShownStored.value?.monitor
  if (stored) return stored.stimulus === 'Tone'
  if ((monitorStatus.value?.pointCount ?? 0) > 0) return monitorStatus.value?.stimulus === 'Tone'
  return monitorConfigPanel.value?.toneOn ?? true
})
const monitorDisplayPanels = new Map<string, { autofitAll: () => void }>()
function onMonitorDisplayPanel(section: string, el: unknown) {
  if (el) monitorDisplayPanels.set(section, el as { autofitAll: () => void })
  else monitorDisplayPanels.delete(section)
}

function autofitMonitorChart() {
  ;(monitorDisplayPanels.get('range') ?? monitorDisplayPanels.get('figures'))?.autofitAll()
  monitorChart.value?.resetZoom()
}

// The input-noise screen's display state, as one object: every field is a stored preference of
// the type, read and written together -- the monitor's arrangement.
const inputNoiseDisplay = ref<InputNoiseDisplay>({ ...DEFAULT_INPUT_NOISE_DISPLAY })
let inputNoiseDisplayRestoring = false

function applyStoredInputNoiseDisplay(paramsJson: string) {
  inputNoiseDisplayRestoring = true
  inputNoiseDisplay.value = inputNoiseDisplayFromParams(paramsJson)
  applyLoadedAnnotations(inputNoiseAnnotationsFromParams(paramsJson))
  void nextTick(() => {
    inputNoiseDisplayRestoring = false
  })
}

watch(
  () => (isInputNoise.value ? currentType.value?.paramsJson : undefined),
  (paramsJson) => {
    if (paramsJson) applyStoredInputNoiseDisplay(paramsJson)
  },
  { immediate: true },
)

watch(
  inputNoiseDisplay,
  () => {
    if (!inputNoiseDisplayRestoring && isInputNoise.value) markDirty()
  },
  { deep: true },
)

watch(
  isInputNoise,
  (selected) => {
    if (selected) startInputNoisePoll()
    else stopInputNoisePoll()
  },
  { immediate: true },
)

const inputNoiseConfigPanel = ref<InstanceType<typeof InputNoiseConfigPanel> | null>(null)
const inputNoiseChart = ref<InstanceType<typeof InputNoiseChart> | null>(null)

function runInputNoise(request: import('./api/client').InputNoiseStartRequest) {
  return withErrorReporting(async () => {
    await startInputNoise(request)
  })
}

function continueInputNoise() {
  return withErrorReporting(() => continueInputNoiseRun())
}

function cancelInputNoise() {
  return withErrorReporting(() => cancelInputNoiseRun())
}

function clearInputNoise() {
  return withErrorReporting(() => clearInputNoiseRun())
}

/** The curves the figures are read off -- the chips, the Measurements tab: the live run's, else the first stored run drawn. */
const inputNoiseShownStored = computed(() =>
  inputNoiseStatus.value?.curves ? null : (visibleInputNoiseOverlays.value[0] ?? null),
)
const inputNoiseShownCurves = computed(
  () => inputNoiseShownStored.value?.inputNoise?.curves ?? inputNoiseStatus.value?.curves ?? null,
)
/** The band and nominal input those curves were quoted over: the stored run's own, else the live status's. */
const inputNoiseShownQuote = computed(() => {
  const p = inputNoiseShownStored.value?.inputNoise
  const s = inputNoiseStatus.value
  return {
    bandLowHz: p?.bandLowHz ?? s?.bandLowHz ?? 20,
    bandHighHz: p?.bandHighHz ?? s?.bandHighHz ?? 20000,
    nominalInputMv: p?.nominalInputMv ?? s?.nominalInputMv ?? 5,
    warning: p ? (p.warning ?? null) : (s?.warning ?? null),
  }
})
const inputNoiseDisplayPanels = new Map<string, { autofitAll: () => void }>()
function onInputNoiseDisplayPanel(section: string, el: unknown) {
  if (el) inputNoiseDisplayPanels.set(section, el as { autofitAll: () => void })
  else inputNoiseDisplayPanels.delete(section)
}

function autofitInputNoiseChart() {
  inputNoiseDisplayPanels.get('range')?.autofitAll()
  inputNoiseChart.value?.resetZoom()
}

// The CMRR screen's display state, as one object -- input noise's arrangement.
const cmrrDisplay = ref<CmrrDisplay>({ ...DEFAULT_CMRR_DISPLAY })
let cmrrDisplayRestoring = false

function applyStoredCmrrDisplay(paramsJson: string) {
  cmrrDisplayRestoring = true
  cmrrDisplay.value = cmrrDisplayFromParams(paramsJson)
  applyLoadedAnnotations(cmrrAnnotationsFromParams(paramsJson))
  void nextTick(() => {
    cmrrDisplayRestoring = false
  })
}

watch(
  () => (isCmrr.value ? currentType.value?.paramsJson : undefined),
  (paramsJson) => {
    if (paramsJson) applyStoredCmrrDisplay(paramsJson)
  },
  { immediate: true },
)

watch(
  cmrrDisplay,
  () => {
    if (!cmrrDisplayRestoring && isCmrr.value) markDirty()
  },
  { deep: true },
)

watch(
  isCmrr,
  (selected) => {
    if (selected) startCmrrPoll()
    else stopCmrrPoll()
  },
  { immediate: true },
)

const cmrrConfigPanel = ref<InstanceType<typeof CmrrConfigPanel> | null>(null)
const cmrrChart = ref<InstanceType<typeof CmrrChart> | null>(null)

function runCmrr(request: import('./api/client').CmrrStartRequest) {
  return withErrorReporting(async () => {
    await startCmrr(request)
  })
}

function continueCmrr() {
  return withErrorReporting(() => continueCmrrRun())
}

function cancelCmrr() {
  return withErrorReporting(() => cancelCmrrRun())
}

function clearCmrr() {
  return withErrorReporting(() => clearCmrrRun())
}

/** The curves the figures are read off -- the chips, the Measurements tab: the live run's, else the first stored run drawn. */
const cmrrShownStored = computed(() => (cmrrStatus.value?.curves ? null : (visibleCmrrOverlays.value[0] ?? null)))
const cmrrShownCurves = computed(() => cmrrShownStored.value?.cmrr?.curves ?? cmrrStatus.value?.curves ?? null)
/** What the common-mode pass was driven at and the warning, for those same curves. */
const cmrrShownQuote = computed(() => {
  const stored = cmrrShownStored.value?.cmrr
  if (stored) return { driveDbv: stored.commonModeDriveDbv, balanced: stored.outputBalanced, warning: stored.warning ?? null }
  const s = cmrrStatus.value
  return { driveDbv: s?.curves ? s.commonModeDriveDbv : null, balanced: s?.outputBalanced ?? false, warning: s?.warning ?? null }
})
const cmrrDisplayPanels = new Map<string, { autofitAll: () => void }>()
function onCmrrDisplayPanel(section: string, el: unknown) {
  if (el) cmrrDisplayPanels.set(section, el as { autofitAll: () => void })
  else cmrrDisplayPanels.delete(section)
}

function autofitCmrrChart() {
  cmrrDisplayPanels.get('range')?.autofitAll()
  cmrrChart.value?.resetZoom()
}

// The wow and flutter screen's display state, as one object -- CMRR's arrangement.
const wowFlutterDisplay = ref<WowFlutterDisplay>({ ...DEFAULT_WOW_FLUTTER_DISPLAY })
let wowFlutterDisplayRestoring = false

function applyStoredWowFlutterDisplay(paramsJson: string) {
  wowFlutterDisplayRestoring = true
  wowFlutterDisplay.value = wowFlutterDisplayFromParams(paramsJson)
  applyLoadedAnnotations(wowFlutterAnnotationsFromParams(paramsJson))
  void nextTick(() => {
    wowFlutterDisplayRestoring = false
  })
}

watch(
  () => (isWowFlutter.value ? currentType.value?.paramsJson : undefined),
  (paramsJson) => {
    if (paramsJson) applyStoredWowFlutterDisplay(paramsJson)
  },
  { immediate: true },
)

watch(
  wowFlutterDisplay,
  () => {
    if (!wowFlutterDisplayRestoring && isWowFlutter.value) markDirty()
  },
  { deep: true },
)

watch(
  isWowFlutter,
  (selected) => {
    if (selected) startWowFlutterPoll()
    else stopWowFlutterPoll()
  },
  { immediate: true },
)

const wowFlutterConfigPanel = ref<InstanceType<typeof WowFlutterConfigPanel> | null>(null)
const wowFlutterChart = ref<InstanceType<typeof WowFlutterChart> | null>(null)

function runWowFlutter(request: import('./api/client').WowFlutterStartRequest) {
  return withErrorReporting(async () => {
    await startWowFlutter(request)
  })
}

function cancelWowFlutter() {
  return withErrorReporting(() => cancelWowFlutterRun())
}

function clearWowFlutter() {
  return withErrorReporting(() => clearWowFlutterRun())
}

/** Whether the live run holds anything to draw. */
const wowFlutterHasLive = computed(() => wowFlutterStatus.value?.left != null || wowFlutterStatus.value?.right != null)
/** The inputs the figures are read off -- the chips, the Measurements tab: the live run's, else the first stored run drawn. */
const wowFlutterShownStored = computed(() => (wowFlutterHasLive.value ? null : (visibleWowFlutterOverlays.value[0] ?? null)))
const wowFlutterShown = computed(() => {
  const stored = wowFlutterShownStored.value?.wowFlutter
  if (stored) return { left: stored.left, right: stored.right, carrierHz: stored.carrierHz, warning: stored.warning ?? null }
  const s = wowFlutterStatus.value
  return { left: s?.left ?? null, right: s?.right ?? null, carrierHz: wowFlutterHasLive.value ? (s?.carrierHz ?? null) : null, warning: s?.warning ?? null }
})
const wowFlutterDisplayPanels = new Map<string, { autofitAll: () => void }>()
function onWowFlutterDisplayPanel(section: string, el: unknown) {
  if (el) wowFlutterDisplayPanels.set(section, el as { autofitAll: () => void })
  else wowFlutterDisplayPanels.delete(section)
}

function autofitWowFlutterChart() {
  wowFlutterDisplayPanels.get('range')?.autofitAll()
  wowFlutterChart.value?.resetZoom()
}

/**
 * The crosstalk sweep: the stepped sine's single RUN SWEEP model, from the panel's own `run` emit.
 */
function runCrosstalk(request: import('./api/client').CrosstalkStartRequest) {
  return withErrorReporting(async () => {
    await startCrosstalk(request)
  })
}

// The store keeps one state per measurement and this is what says which of them the screen is
// showing — set from the selected kind rather than at call time, and before the re-attach below,
// since every verb reads it.
//
// The re-poll is here rather than only on the isFrequencyResponse watcher below because that flag is
// true for *both* response kinds, so switching from one to the other never changes it and never
// fired. That is what left the previous kind's curves on screen.
watch(
  [isSteppedResponse, isCrosstalk],
  ([stepped, crosstalk]) => {
    setResponseTarget(crosstalk ? 'Crosstalk' : stepped ? 'Stepped' : 'Chirp')
    if (isFrequencyResponse.value || crosstalk) arrivalRefresh(refreshResponse())
  },
  { immediate: true },
)

// A measurement runs server-side, so a reload (or a second tab) mid-run has to re-attach rather
// than start from an empty chart. Covers arriving from a non-response kind, which the watcher above
// does not see.
watch(isFrequencyResponse, (isResponse) => {
  if (isResponse) arrivalRefresh(refreshResponse())
})

function runSweep(request: import('./api/client').ThdSweepStartRequest, levels: number[] = [request.levelValue]) {
  // Mirror the channel selection onto the chart so a stereo sweep actually draws both traces.
  sweepShowLeft.value = request.processLeft
  sweepShowRight.value = request.processRight
  return withErrorReporting(async () => {
    const typeId = currentTypeId.value
    if (levels.length > 1 && typeId !== null) {
      // The server saves each pass into this measurement, with the notes on its charts as every
      // result keeps them -- the same frozen copy Save sweep result sends.
      await startLevelSweep({
        sweep: request,
        levelValues: levels,
        measurementTypeId: typeId,
        chartAnnotations: liveAnnotations.value,
      })
    } else {
      await startSweep(request)
    }
  })
}

// Each pass of a list is saved server-side as it finishes, and checked on here as a history item
// while the next pass is measured live -- see sweep/levelList.ts. Only on the measurement the list
// saves into: the passes are its results and no other screen's.
const handledLevelPasses = new Set<number>()
watch(
  () => thdLevelSequence.value?.savedResultIds.join(','),
  async () => {
    const sequence = thdLevelSequence.value
    if (!sequence || sequence.measurementTypeId !== currentTypeId.value) return
    const fresh = newlySavedPasses(sequence, handledLevelPasses)
    if (fresh.length === 0) return
    for (const id of fresh) handledLevelPasses.add(id)
    await loadMeasurements()
    for (const id of fresh) {
      // A pass that cannot be fetched is still saved, and stays in History to be ticked by hand.
      await addOverlay(id).catch(() => undefined)
    }
  },
)

function runAmplitudeSweep(request: import('./api/client').ThdAmplitudeSweepStartRequest) {
  sweepShowLeft.value = request.processLeft
  sweepShowRight.value = request.processRight
  return withErrorReporting(async () => {
    await startAmplitudeSweep(request)
  })
}

function runImdSweep(request: import('./api/client').ImdSweepStartRequest) {
  sweepShowLeft.value = request.processLeft
  sweepShowRight.value = request.processRight
  return withErrorReporting(async () => {
    await imdSweep.start(request)
  })
}

function cancelSweep() {
  return withErrorReporting(async () => {
    if (isImdSweep.value) await imdSweep.cancel()
    else await cancelSweepRun()
  })
}

// The sweep screen's counterpart of clearMeasurement. The hovered frequency has to go with the
// points: it is a frequency from a sweep that no longer exists, and leaving it set would keep the
// FFT/scope preview charts pointing at the last thing hovered on the chart that was just emptied.
function clearSweep() {
  return withErrorReporting(async () => {
    if (isImdSweep.value) await imdSweep.clear()
    else await clearSweepRun()
    hoveredSweepX.value = null
    pinnedSweepX.value = null
  })
}

// A sweep runs server-side, so a reload (or opening a second tab) mid-sweep has to re-attach
// rather than start from an empty chart. Both runners are refreshed: which one the screen shows
// is the open type's, and switching between the two sweep kinds does not pass through false.
watch(isSweepKind, (isSweep) => {
  if (isSweep) {
    arrivalRefresh(refreshSweep())
    arrivalRefresh(imdSweep.refresh())
  }
})

const isCurrentTypeDirty = computed(() => currentTypeId.value !== null && dirtyTypeIds.value.has(currentTypeId.value))

/**
 * Autosave: the dirty flag going up is the trigger, and the save is the Save button's own
 * (saveCurrentType). Debounced a little rather than immediate, because a run of edits — typing a
 * frequency digit by digit, dragging a zoom — dirties the type on the first one and the save reads
 * the live state when it fires, so one write covers the whole run. The flag stays up until that
 * write lands, so nothing edited in between is missed: the next edit after a save raises it again.
 *
 * Only while the type is still dirty when the timer fires: a switch in between has already saved
 * (through the flush below) or discarded, and saving a clean type would just rewrite it.
 */
const AUTOSAVE_DEBOUNCE_MS = 750
let autosaveTimer: ReturnType<typeof setTimeout> | null = null

function cancelPendingAutosave() {
  if (autosaveTimer !== null) clearTimeout(autosaveTimer)
  autosaveTimer = null
}

async function autosaveNow() {
  cancelPendingAutosave()
  if (!autosaveEnabled.value || !isCurrentTypeDirty.value) return
  await saveCurrentType()
}

watch([isCurrentTypeDirty, autosaveEnabled], ([dirty, enabled]) => {
  cancelPendingAutosave()
  if (!dirty || !enabled) return
  autosaveTimer = setTimeout(() => void autosaveNow(), AUTOSAVE_DEBOUNCE_MS)
})

// Navigating away flushes instead of asking — see useProjects.confirmDiscardCurrentIfDirty.
setAutosaveFlush(autosaveNow)

// Every handler below talks to the backend and must not fail silently — an uncaught rejection
// from a template @click handler is swallowed by Vue (logged to console, nothing shown), which
// reads to a user as "the button did nothing."
async function withErrorReporting(action: () => Promise<void>) {
  try {
    await action()
    error.value = null
  } catch (e) {
    error.value = (e as Error).message
  }
}

function setSimulatedProfile(patch: SimulatedProfileRequest) {
  return withErrorReporting(async () => {
    status.value = await api.setSimulatedProfile(patch)
  })
}

/**
 * Swaps the analyzer between the QA403, the simulator and a sound card. The server tears the old
 * one down and stands the new one up, so a failure here is a refusal (a measurement is running)
 * rather than a half-switched session — the error line is the whole response.
 *
 * The range ladder is re-read afterwards. Every analyzer has its own: a sound card reports one
 * fixed rung where the QA403 has eight, and `ranges` is otherwise fetched once at mount, so
 * without this the browser would keep the previous analyzer's ladder for the rest of the session —
 * which is also what the live ranging watcher falls back to.
 */
function setDeviceKind(kind: import('./api/client').DeviceKindName) {
  return withErrorReporting(async () => {
    status.value = await api.setDeviceKind(kind)
    await refreshRanges()
  })
}

/**
 * Closing the device dialog re-reads the range ladder, for three variations on one reason: a
 * calibration accepted in there moves the card's single input rung, the pairing decides both rate
 * ladders and the generator's own rate, and either write reopens the device — and `ranges` is
 * otherwise only fetched at mount, so without this the panels keep the previous bench's rates for
 * the rest of the session.
 */
function closeDeviceDialog() {
  deviceDialogOpen.value = false
  void refreshRanges()
}

/**
 * And so does closing the QA40x's, for the same reason: the experimental 384 kHz checkbox moves the
 * analyzer's reported sample-rate list, which `ranges` is otherwise only fetched at mount — so
 * without this the box appears to do nothing until the page is reloaded. (It used to hang off
 * Configuration, which is where that checkbox was until 2026-10-05.) The device itself needs no
 * reconnect; it reads the setting through a Func, so the open connection already reports the new
 * list (see Qa40xUsbDevice.Allow384kHz).
 */
function closeQa40xDialog() {
  qa40xDialogOpen.value = false
  void refreshRanges()
}

/**
 * The QA40x dialog's footer link to the full Configuration — the two overlap (ranging, the capture
 * delay), and the dialog's own three settings are a shortcut rather than a separate place. One
 * dialog at a time, so it closes on the way, which also means the ranges are re-read.
 */
function openConfigurationFromQa40x() {
  closeQa40xDialog()
  configDialogOpen.value = true
}

/**
 * The load dialog's link to Configuration, where which load this bench has is chosen — and turned
 * off again. One dialog at a time, like the QA403's. No ranges to re-read: nothing about the load
 * moves the analyzer's ladders.
 */
function openConfigurationFromLoad() {
  loadDialogOpen.value = false
  configDialogOpen.value = true
}

/** The microphone library's link to Configuration, where correction is switched on. One dialog at a time. */
function openConfigurationFromMicrophones() {
  microphoneDialogOpen.value = false
  configDialogOpen.value = true
}

function closeConfigDialog() {
  configDialogOpen.value = false
}

/**
 * The status bar's Ext. gain popover, for every analyzer.
 *
 * <p><b>This is the routing, and it is the whole reason the dialog does not own it.</b> Each bench
 * stores its own front-end gain -- the sound card in its configuration document, the QA403 and the
 * simulator in `acquisition.externalGain` -- and `DeviceSessionService` applies whichever analyzer
 * is live. Writing to the wrong one is not an error: it stores the number, returns 200, and applies
 * nothing, which is exactly what the Configuration dialog's field used to do while the sound card
 * was selected. Sending both edits through one handler that keys on the live kind is what makes
 * that unrepresentable.</p>
 */
function setExternalGain(gain: { leftDb: number; rightDb: number; unit: 'Db' | 'Times' }) {
  return withErrorReporting(async () => {
    if (status.value?.deviceKind === 'SoundCard')
      await soundCard.setFrontEndGain(gain.leftDb, gain.rightDb, gain.unit)
    else
      await setSharedExternalGain({ leftDb: gain.leftDb, rightDb: gain.rightDb, unit: gain.unit })

    status.value = await api.getDevice()
  })
}

/**
 * The status bar's output connection chip. Through the server, which refuses it while the
 * generator plays or a measurement runs and re-derives the output range, and the status it then
 * reports is what the chip and every panel's ceiling read -- so nothing is believed locally.
 */
function setOutputConnection(balanced: boolean) {
  return withErrorReporting(async () => {
    await api.setOutputConnection({ balanced })
    status.value = await api.getDevice()
  })
}

// The status bar's Ranging control. All three write through the server and take the status it
// returns rather than setting anything locally: the input range in particular is the *device's*
// answer, and a range it refuses or a mode change it declines has to show up as the dropdown
// snapping back rather than as a UI that believes something the hardware never did.
function setRangingMode(mode: import('./api/client').RangingModeName) {
  return withErrorReporting(async () => {
    status.value = await api.setRangingMode(mode)
  })
}

function setInputRangeManually(dbv: number) {
  return withErrorReporting(async () => {
    status.value = await api.setInputRange(dbv)
  })
}

function setOutputRangeManually(dbv: number) {
  return withErrorReporting(async () => {
    status.value = await api.setOutputRange(dbv)
  })
}

// The status bar's Connect button: the app starts with no device rather than refusing to start, so
// this is how a QA403 plugged in afterwards gets picked up. Failure is just an error line in the
// status bar — nothing else about the session changes, and pressing it again is safe. The line is
// the server's own text rather than the usual "POST /api/device/connect failed: 503 …": the
// endpoint writes it for the person at the bench (see DeviceEndpoints), and the request line in
// front of it is what made "no QA403 found" read as a fault in the app.
const connecting = ref(false)

async function connectDevice() {
  connecting.value = true
  try {
    status.value = await api.connectDevice()
    error.value = null
  } catch (e) {
    error.value = e instanceof ApiError && e.status === 503 ? e.body : (e as Error).message
  } finally {
    connecting.value = false
  }
}

// The Run button's whole job: push everything staged in the FFT settings and Generator panels'
// forms — auto-ranging, generator config, then start acquisition — in one explicit action.
// Nothing in either panel touches the device on its own before this: on real hardware, setting
// auto-range steps the attenuator relay, which is audible the instant it happens, not just when
// the generator plays, so even that has to wait for Run. Input range itself is never sent as a
// specific value here — auto-ranging (always on, where the device supports it) decides it, either
// the device's own hardware ranger or the live monitor below for devices that don't (the
// simulator) — see DeviceStatusBar's read-only display.
// Block size isn't user-configurable — omitted from both calls below, the server defaults it to 4096.
//
// singleShotArmed: whether the Single button armed the capture this screen is now waiting on — see
// the autoStopOnceHeld watcher below for why merely seeing `held` is not enough.
const singleShotArmed = ref(false)
// Below singleShotArmed, never above it: tickingNow reads its source at once, during setup.
// A SINGLE's time left, counted down on a one-second clock. Its averages are paced half a record
// apart (measurements/singleCapture.ts), so at a long record a SINGLE is seconds and the fraction
// beside it alone does not say how many.
const singleCaptureEndsAtMs = ref<number | null>(null)
const singleCounting = computed(() => !!status.value?.acquiring && singleShotArmed.value && singleCaptureEndsAtMs.value !== null)
const singleNow = tickingNow(singleCounting)
const singleTimeLeft = computed(() =>
  singleCounting.value && singleCaptureEndsAtMs.value !== null
    ? formatRemaining(Math.max(0, singleCaptureEndsAtMs.value - singleNow.value) / 1000)
    : '',
)
function runMeasurement(runConfig: RunConfig, singleShot = false) {
  return withErrorReporting(async () => {
    const { sampleRateHz, channelCount } = runConfig

    // Drop whatever the previous run last displayed, most importantly any `held` flag from an
    // earlier Single capture — otherwise the auto-stop watcher below could see stale held=true
    // meters left over from before this run even produces its first fresh frame.
    restoreFftDisplay(null)

    // Armed before the start request goes out, not after it returns: a held meters frame can
    // land before the response does (a 4096-point record is 21 ms at 192 kHz), and a held channel
    // sends nothing further for the watcher to react to. A plain Run disarms a pending Single.
    singleShotArmed.value = singleShot

    // No auto-ranging request here any more. RUN used to force the device's ranger back on every
    // time, which was harmless while nothing could ever turn it off — and is exactly what would
    // undo the status bar's Manual pin on the first press of the button the user pinned it for.
    // The ranging mode is now the only thing that writes AutoRangeEnabled (see RangingMode), and
    // it is applied when the mode is set and again on every connect.

    const generator = generatorPanel.value?.buildRequest()
    if (generator) {
      // sampleRateHz/channelCount are a hint the backend only uses if it needs to bring up a
      // generator-only stream on its own — see DeviceSessionService.ConfigureGeneratorAsync.
      status.value = await api.setGenerator({
        left: generator.left,
        right: generator.right,
        sampleRateHz,
        channelCount,
        snapToBin: generator.snapToBin,
        passthroughFilter: generator.passthroughFilter,
        passthroughLowLatency: generator.passthroughLowLatency,
      })
      generatorPanel.value?.resyncTones(status.value)

      // No wait for the generator to settle here: the Configuration dialog's "Capture delay" is
      // applied server-side, as a discard at the front of the analysis window when acquisition
      // starts with the generator on -- see DeviceSessionService.StartAcquisitionAsync. It used to
      // be a setTimeout between these two calls, which covered this one path and no sweep point.
    }

    // Single rides on the start itself (see AcquisitionStartRequest.singleShot): it used to be a
    // separate arming call after this one, whose bare flush threw that capture delay away again.
    const newStatus = await api.startAcquisition({ sampleRateHz, channelCount, singleShot })
    status.value = newStatus
    // When a SINGLE should hold, from the moment its acquisition began: the status bar counts down
    // to it. Predicted rather than measured, there being one capture and no points to time.
    const fft = spectrumConfig.value
    singleCaptureEndsAtMs.value =
      singleShot && fft
        ? Date.now() + 1000 * singleCaptureSeconds(fft.fftSize, sampleRateHz, fft.averaging, fft.averageCount, captureDelayMs.value)
        : null
    // A sample-rate change re-snaps the generator server-side (see DeviceSessionService.StartAcquisitionAsync);
    // newStatus already carries the new frequencies, this just pulls them into the form fields.
    generatorPanel.value?.resyncTones(newStatus)
  })
}

// Shared by the RUN button and any live setting that needs a restart (currently just FFT
// settings' sample rate) — builds the RunConfig fresh from whatever's currently staged each time,
// rather than the button owning a fixed one.
function runFromCurrentSettings() {
  return runMeasurement(currentRunConfig())
}

function currentRunConfig(): RunConfig {
  return {
    sampleRateHz: spectrumConfigPanel.value?.getSampleRateHz() ?? 192000,
    channelCount: ranges.value?.maxChannelCount ?? 2,
  }
}

// The Stop button's counterpart — same "stop everything" used automatically when switching
// measurements (see useProjects.ts's selectType), just with a snappy refresh here since this one
// has a button sitting right there waiting on it, unlike the switch-measurement case.
function stopMeasurement() {
  return withErrorReporting(async () => {
    singleShotArmed.value = false
    await stopRun()
    await refreshStatus()
  })
}

// The Single button: the same start as Run with SpectrumPipelineOptions.SingleShot asked for on
// it, so the capture settles to the configured average count and holds instead of free-running —
// the autoStopOnceHeld watcher below then stops it automatically, same as pressing Stop, once
// every processed channel's meters frame comes back flagged Held. Not a saved config value — just
// another way to capture data, alongside Run/Stop. One request rather than start-then-arm on
// purpose: the arming call's own flush used to cancel the capture delay the start had booked, so
// Single measured the DUT still settling where Run did not.
async function singleShotCapture() {
  await runMeasurement(currentRunConfig(), true)
  if (!status.value?.acquiring)
    singleShotArmed.value = false
}

// Companion to singleShotCapture: stops automatically once every enabled/processed channel's
// meters frame comes back Held, so a Single capture is a genuinely one-shot action — no separate
// "now click Stop" step.
//
// Gated on this screen having armed the capture itself, NOT merely on `held` arriving. A Held
// meters frame only means "some single-shot capture completed", and the THD-vs-frequency sweep
// turns SpectrumPipelineOptions.SingleShot on for every one of its points — so without this flag
// the FFT screen stopped the *sweep's* acquisition the moment its first point completed. Everything
// after that ran with acquisition stopped: ConfigureGeneratorAsync no longer flushed (it only does
// so while acquiring), the pipeline stayed held, and every remaining point reported the first
// point's spectrum. Only reproducible with a browser tab open, which is why the API-level tests
// never saw it.
//
// Also re-evaluated when `acquiring` flips, not only on a meters frame: a held frame that arrives
// before the start response has set status is otherwise dropped for good, since a held channel
// sends nothing further.
let autoStopping = false
watch([meters, () => status.value?.acquiring], ([m, acquiring]) => {
  if (!singleShotArmed.value || !acquiring || autoStopping) return

  const config = spectrumConfig.value
  if (!config || (!config.processLeft && !config.processRight)) return

  const leftDone = !config.processLeft || m[0]?.held === true
  const rightDone = !config.processRight || m[1]?.held === true
  if (!leftDone || !rightDone) return

  autoStopping = true
  singleShotArmed.value = false
  stopMeasurement().finally(() => {
    autoStopping = false
  })
})

// "Autofit when measurement done" for the FFT/Spectrum screen: fires on the acquiring->not
// transition, whether that's a SINGLE capture auto-stopping (above) or a manual STOP -- there is
// no other "done" signal for a screen that otherwise streams continuously. requestChartAutofitY/X
// are the same trigger functions ChartDisplayPanel.vue's own Autofit buttons call.
watch(
  () => status.value?.acquiring,
  (isAcquiring, wasAcquiring) => {
    if (wasAcquiring && !isAcquiring && chartAutofitOnDone.value) {
      requestChartAutofitY()
      requestChartAutofitX()
    }
  },
)

// Generator field edits (frequency, level, kind, enabled, snap-to-bin — see GeneratorPanel's
// `change` emit) only need to reach the device at all if something's already live: pushing while
// idle would just be pointless traffic, since the values are already staged locally and Run reads
// them fresh anyway. `ConfigureGeneratorAsync` applies live changes to an already-running stream on
// its own (no restart), so unlike Run this never touches acquisition — only the generator.
/**
 * The Dynamic range tab's fix: every level of the staged stimulus moved by one offset -- the same
 * shift Set level applies, so a two-tone pair keeps its ratio -- then the same path a typed edit
 * takes, which marks the measurement dirty and tells a playing generator.
 */
function offsetFftGenerator(offsetDb: number) {
  offsetStimulusLevels(useGeneratorStimulus(), offsetDb)
  return applyGeneratorLive()
}

function applyGeneratorLive() {
  return withErrorReporting(async () => {
    markDirty()
    const live = status.value?.acquiring || status.value?.generatorLeft.enabled || status.value?.generatorRight.enabled
    if (!live) return

    const generator = generatorPanel.value?.buildRequest()
    if (!generator) return
    status.value = await api.setGenerator({
      left: generator.left,
      right: generator.right,
      snapToBin: generator.snapToBin,
      // Carried on every write from this screen, because the field is read as "leave it alone"
      // when absent: a live edit that omitted it would leave the insert filtering by a patch the
      // reader has since cleared.
      passthroughFilter: generator.passthroughFilter,
      passthroughLowLatency: generator.passthroughLowLatency,
    })
    generatorPanel.value?.resyncTones(status.value)
  })
}

// Sample rate (see SpectrumConfigPanel's `sample-rate-change` emit) changes the actual acquisition
// stream, so unlike FFT size/window/etc. (which apply live on their own via useSpectrumConfig) it
// needs a full restart — same "no-op while idle, since Run pushes it anyway" reasoning as
// applyGeneratorLive.
function onSampleRateChange() {
  if (status.value?.acquiring) return runFromCurrentSettings()
}

/**
 * How long a filter edit waits before the stimulus is rebuilt.
 *
 * <p><b>The editor's sliders report on <code>@input</code></b>, which is what makes the curve
 * follow a drag — and it means one push per slider step. For every stimulus but one that is free:
 * a tone is filtered in closed form, and the longest table a chirp or a noise sequence can ask for
 * is an FFT size. An <b>arbitrary waveform</b>'s period is the whole file, so a drag under a
 * 4½-minute <code>.wav</code> at 192 kS/s is a 51.8 M-sample pass and a 207 MB array <i>per
 * step</i>, queued on the session lock — and on a sound card a burst of large-object allocations
 * is this project's documented cause of dropped chunks.</p>
 *
 * <p>So the push waits for the drag to settle, exactly as the autosave does and for the same
 * reason: only the value it lands on was ever asked for. <code>markDirty</code> stays immediate,
 * because that is a fact about the measurement rather than work to be done. A quarter of a second
 * is well below what anybody hears as a delay on "a block switched on while a tone is playing has
 * to be heard".</p>
 */
const FILTER_PUSH_DEBOUNCE_MS = 250

/**
 * One timer per destination, not one for all of them. See `keyedDebounce`: a single shared timer
 * let a generator edit cancel a pass-through push inside the window, and the survivor could be the
 * generator's, which does nothing while nothing is playing — so the insert's edit never arrived.
 */
const filterPushes = keyedDebounce<'generator' | 'passthrough' | 'analysis'>(FILTER_PUSH_DEBOUNCE_MS)

function pushFilteredStimulus(key: 'generator' | 'passthrough', push: () => Promise<void>) {
  filterPushes.schedule(key, async () => {
    await push()

    // And the refusal, to the editor, because the editor is a modal: the app's own error line is
    // in the status bar, behind this dialog's backdrop, so a chain the analyzer cannot apply read
    // as "nothing happens" — which is how it was reported, 2026-11-27. Null on success, which is
    // what lets the same refusal be raised twice.
    noteApplyError(error.value)
  })
}

/**
 * The generator's filter chains are a setting of the measurement, so editing one marks it dirty
 * and pushes the stimulus — the rule every control bound outside its panel's own `form` follows,
 * and which this project has paid for three times.
 *
 * <p>Both halves matter and for different reasons. <b>Dirty</b>, because the chain is stored in
 * <code>FftSpectrumParameters.GeneratorFilter</code>: without it the Save button never appears and
 * the edit is discarded at the next measurement switch with nothing said. <b>Live</b>, because the
 * chain is filtered into the stimulus — a block switched on while a tone is playing has to be
 * heard, exactly as moving its level is. <code>applyGeneratorLive</code> is a no-op while nothing
 * is playing, so this costs nothing when idle.</p>
 *
 * <p>The sources are read as separate getters rather than as one array: the store replaces an
 * array on every edit, so each compares by identity, where a fresh tuple would fire on every
 * re-run of the effect whatever the values — the mistake the s-plane chart's zoom watcher already
 * made once.</p>
 *
 * <p><b>The wires are in the list, and leaving them out is a whole fault of its own</b> — the third
 * time this project has paid for a control bound outside the panel that watches it. A rewire
 * changes the filter as much as a slider does: drag the one wire that reaches the output away and
 * the patch becomes pass-through, with the blocks still on screen. Without it here that would
 * neither reach the analyzer nor mark the measurement dirty, so the stimulus would go on being
 * filtered by a patch that is no longer wired. `filterWatchers.test.ts` reads this file for it.</p>
 */
watch(
  [
    () => filterChains.value.generatorLeft,
    () => filterChains.value.generatorRight,
    () => filterWires.value.generatorLeft,
    () => filterWires.value.generatorRight,
    () => filterBypassAll.value.generatorLeft,
    () => filterBypassAll.value.generatorRight,
    // Which library entry each patch came from. It changes none of the three above -- saving one
    // under a name writes only the provenance -- and the save service reads the SESSION's chain,
    // so without this the name would never reach params_json at all.
    () => filterChainNames.value.generatorLeft,
    () => filterChainNames.value.generatorRight,
  ],
  () => {
    // Two screens compose a stimulus and each pushes it its own way: the FFT screen through
    // `applyGeneratorLive`, the oscilloscope through `applyScopeGeneratorLive`, which reads the
    // scope's own panel and marks dirty itself. Sending the FFT screen's request from the scope
    // would play the other screen's staged tone.
    if (filterChainsAreTheOpenMeasurements()) {
      markDirty()
      pushFilteredStimulus('generator', applyGeneratorLive)
    } else if (scopeChainsAreTheOpenMeasurements()) {
      pushFilteredStimulus('generator', applyScopeGeneratorLive)
    }
  },
)

/**
 * The pass-through chains, which reach the analyzer on the generator's own request.
 *
 * <p>Its own watcher rather than the generator's, although they travel together, because the gate
 * differs: this position exists on the FFT screen alone, so the oscilloscope arm the generator's
 * watcher carries would be wrong here — see <code>ALL_FILTER_GROUPS</code>.</p>
 *
 * <p><b>Pushed even while nothing is playing</b>, unlike the generator's. The session keeps the
 * insert's chain as its own state, so sending it now is what makes the next Run pass audio through
 * it; and <code>applyGeneratorLive</code>'s own gate stops it short while nothing is live, which is
 * why this does not simply ride on that watcher.</p>
 */
watch(
  [
    () => filterChains.value.passthroughLeft,
    () => filterChains.value.passthroughRight,
    () => filterWires.value.passthroughLeft,
    () => filterWires.value.passthroughRight,
    () => filterBypassAll.value.passthroughLeft,
    () => filterBypassAll.value.passthroughRight,
    // The provenance, for the two other watchers' reason: it changes none of the three above, and
    // the save reads the session's chain rather than this store.
    () => filterChainNames.value.passthroughLeft,
    () => filterChainNames.value.passthroughRight,
    // And the queue choice, which is not a chain and is not stored -- but it rides on the same
    // request, so a tick of the checkbox has to reach the analyzer the same way a block does.
    () => passthroughLowLatency.value,
  ],
  () => {
    if (!filterChainsAreTheOpenMeasurements()) return
    markDirty()
    pushFilteredStimulus('passthrough', applyPassthroughLive)
  },
)

/**
 * The insert's own push: the whole generator request, because that is where the chain rides.
 *
 * <p>Not <code>applyGeneratorLive</code>, whose gate is "something is already playing" — right for
 * a stimulus, wrong for an insert's chain, which the session has to be holding <i>before</i> Run so
 * the first block of audio is already filtered.</p>
 */
function applyPassthroughLive() {
  return withErrorReporting(async () => {
    const generator = generatorPanel.value?.buildRequest()
    if (!generator) return
    status.value = await api.setGenerator({
      left: generator.left,
      right: generator.right,
      snapToBin: generator.snapToBin,
      passthroughFilter: generator.passthroughFilter,
      passthroughLowLatency: generator.passthroughLowLatency,
    })
    generatorPanel.value?.resyncTones(status.value)
  })
}

/**
 * The analysis chains, which reach the analyzer through the pipeline rather than the generator.
 *
 * <p>Its own watcher rather than the one above, because the two push to different places and the
 * distinction is worth keeping legible: a generator chain changes what is <em>played</em> and a
 * filtered stimulus is heard the moment it is written, while an analysis chain changes what is
 * <em>measured</em> and takes effect on the next record.</p>
 *
 * <p><b>Pushed even while nothing is running</b>, unlike the generator's: the pipeline holds the
 * chain as live state, so sending it now is what makes the next Run measure through it. The
 * request always carries both chains for the reason `analysisRequest` gives -- an omitted field
 * would leave the analyzer filtering by a block that is no longer on screen.</p>
 */
watch(
  [
    () => filterChains.value.analysisLeft,
    () => filterChains.value.analysisRight,
    () => filterWires.value.analysisLeft,
    () => filterWires.value.analysisRight,
    () => filterBypassAll.value.analysisLeft,
    () => filterBypassAll.value.analysisRight,
    // The provenance, for the generator watcher's reason: it changes none of the three above, and
    // the save reads the session's chain rather than this store.
    () => filterChainNames.value.analysisLeft,
    () => filterChainNames.value.analysisRight,
  ],
  () => {
    // The FFT screen alone: no other kind stores an analysis chain, and the one other screen that
    // composes anything -- the oscilloscope -- captures before the pipeline, so there is nothing
    // there for one to filter.
    if (!filterChainsAreTheOpenMeasurements()) return
    markDirty()
    // Debounced like the other two, which it was not until 2026-12-02: the sliders report on
    // `@input`, so a drag was one spectrum-config write per step -- and each one re-analyses a
    // stopped capture on the server, and while running restarts the average (a changed chain is
    // a flush). Only the value the drag lands on was ever asked for.
    filterPushes.schedule('analysis', () => {
      void withErrorReporting(async () => {
        spectrumConfig.value = await api.setSpectrumConfig({ analysisFilter: analysisFilterRequest() })
      })
    })
  },
)

/**
 * Whether a chain edit belongs to the measurement that is open -- the gate both watchers share.
 *
 * <p>Two conditions, and each is a fault of its own if it is dropped. A <b>restore</b> writes the
 * store, so without that half, selecting a measurement would mark it dirty and push its own chain
 * straight back at the server. And the editor is only reachable from the FFT screen, so on any
 * other kind the store holds whatever the last FFT measurement left: marking <i>that</i>
 * measurement dirty would offer to save a setting it does not have.</p>
 */
function filterChainsAreTheOpenMeasurements(): boolean {
  if (restoringFilterChains.value) return false
  return types.value.find((t) => t.id === currentTypeId.value)?.kind === FFT_SPECTRUM_KIND
}

/** The same question for the oscilloscope, which stores a generator chain and no analysis one. */
function scopeChainsAreTheOpenMeasurements(): boolean {
  if (restoringFilterChains.value) return false
  return types.value.find((t) => t.id === currentTypeId.value)?.kind === OSCILLOSCOPE_KIND
}


// Which runners hold the session. Read by the Measurements panel (`runner-active`), and the
// reason a few controls stand down while a measurement is up: every runner ranges for itself,
// and the server refuses an input-range write under one with a 409.
//
// It used to gate a ranging watcher here as well. That watcher is gone: the input range of an
// analyzer with no ranger of its own is now chosen in the session, block by block
// (`SessionInputRanger`), because a decision made per browser tab is a decision two open windows
// can disagree about — and each disagreement is a range write, which flushes the analysis window
// and restarts averaging. Measured on the simulator 2026-10-09: two attached clients wrote 18 and
// 12 dBV alternately about once a second, and a 15-average FFT restarted every third record,
// three being this file's own RANGE_STABILITY_FRAMES.
const runnerActive = computed(
  () =>
    responseRunning.value ||
    sweepRunning.value ||
    impedanceRunning.value ||
    impulseRunning.value ||
    outputImpedanceRunning.value ||
    potTrackingRunning.value ||
    monitorRunning.value ||
    inputNoiseRunning.value ||
    cmrrRunning.value ||
    wowFlutterRunning.value ||
    soundCard.active.value,
)

function reportError(message: string) {
  error.value = message
}

function openSaveDialog() {
  saveDialogOpen.value = true
}

// Every screen's charts, for the Screenshot button — each exposes exportPng. Only the chart of the
// view that is mounted is non-null, which is how screenshotChart picks the one on screen.
const responseChart = ref<InstanceType<typeof FrequencyResponseChart> | null>(null)
const spectrumChart = ref<InstanceType<typeof SpectrumChart> | null>(null)
const sweepChart = ref<InstanceType<typeof ThdSweepChart> | null>(null)
const impulseChart = ref<InstanceType<typeof ImpulseResponseChart> | null>(null)
const impulseResponseChart = ref<InstanceType<typeof FrequencyResponseChart> | null>(null)
/**
 * Why the Harmonics view has nothing to draw, where the reason is one the screen can name.
 *
 * <p>Harmonic curves are read out of a sweep's own deconvolution residue, so a noise stimulus
 * produces none at all — and Pink PN has been the default since 2026-10-24, which is what makes
 * this the ordinary case rather than a corner. Without the line the view draws an empty chart and
 * the Autofit button beside it is disabled, both of them correct and neither saying so.</p>
 *
 * <p>Null whenever there <em>is</em> something on the chart, whenever nothing has run (the chart's
 * own empty state covers that), and on a status from a build that does not report its stimulus.
 * The run's stimulus, never the panel's staged one: turning the dropdown afterwards must not
 * relabel what the run did.</p>
 */
/**
 * Why the Harmonics view is empty, where the reason is one the screen can name. The wording is a
 * module because the display rail says the same thing beside its disabled Autofit button — see
 * measurements/harmonicsAvailability.ts.
 */
const harmonicsNote = computed(() => harmonicsUnavailableNote(
  impulseStatus.value?.stimulus,
  impulseHarmonics.value.length > 0 || visibleHarmonicOverlays.value.length > 0,
))

const impulseHarmonicsChart = ref<InstanceType<typeof ImpulseHarmonicsChart> | null>(null)
const impulseAnalysisChart = ref<InstanceType<typeof ImpulseAnalysisChart> | null>(null)
const impulseDecayChart = ref<InstanceType<typeof DecaySurfaceChart> | null>(null)
const impulseDecay3dChart = ref<{ exportPng: (o: ChartExportOptions) => Promise<Blob> } | null>(null)

const { decaySurfaceEngine } = useDecaySurfaceEngine()

/**
 * Two things have to agree: the setting has to allow it, and the mode has to be a waterfall — the
 * sonogram is a flat colour map with nothing for a turnable box to add to it.
 *
 * <p>The third is WebGL (since 2026-12-09, when three.js replaced vis-graph3d). It is asked once
 * and answered yes or no, so unlike the WebGPU engine before 2026-10-30 — which drew a plausible
 * surface that was not the data when handed no adapter — there is no way for it to fail into a
 * wrong picture. `report/render.ts` asks the same three questions.</p>
 */
// The 3D view needs WebGL; where the browser has none the flat projection is drawn instead.
const decayUses3d = computed(
  () => prefers3dSurface(decaySurfaceEngine.value) && decayModeIs3d(impulseDecayMode.value) && webglAvailable(),
)
const impedanceChart = ref<InstanceType<typeof ImpedanceChart> | null>(null)
const outputImpedanceChart = ref<InstanceType<typeof ImpedanceChart> | null>(null)
const impedancePlaneChart = ref<InstanceType<typeof ImpedancePlaneChart> | null>(null)
// The FFT screen's spectrogram, for the report's Spectrogram element (not the Screenshot, which takes
// the main chart): mounted only while the display panel shows it, null otherwise.
const spectrogramChart = ref<InstanceType<typeof SpectrogramChart> | null>(null)

/** The chart on screen — whichever view or projection the screen is showing. */
function chartOnScreen() {
  if (isFrequencyResponse.value) {
    if (activeResponseProjection.value === 'Bode') return responseChart.value
    return activeResponseProjection.value === 'SPlane' ? responseSPlaneChart.value : responsePolarChart.value
  }
  if (isCrosstalk.value) return responseChart.value
  if (isOscilloscope.value) {
    if (scopeXyShowing.value) return scopeXyChart.value
    return scopeEyeShowing.value ? scopeEyeChart.value : scopeChart.value
  }
  if (isOutputImpedance.value) return outputImpedanceChart.value
  if (isPotTracking.value) return potTrackingChart.value
  if (isMonitor.value) return monitorChart.value
  if (isInputNoise.value) return inputNoiseChart.value
  if (isCmrr.value) return cmrrChart.value
  if (isWowFlutter.value) return wowFlutterChart.value
  if (isSweepKind.value) return sweepChart.value
  if (isImpulseResponse.value) {
    switch (impulseView.value) {
      case 'Impulse':
        return impulseChart.value
      case 'Response':
        return impulseResponseChart.value
      case 'Harmonics':
        return impulseHarmonicsChart.value
      case 'Step':
      case 'EnergyDecay':
        return impulseAnalysisChart.value
      default:
        // Whichever of the two decay charts is mounted. Read by the Screenshot dialog and by the
        // issue reporter, which swallows an export failure silently — so this must not go null.
        return impulseDecay3dChart.value ?? impulseDecayChart.value
    }
  }
  if (isImpedance.value) return impedanceView.value === 'Bode' ? impedanceChart.value : impedancePlaneChart.value
  return spectrumChart.value
}

/**
 * Whether the chart on screen has something to draw.
 *
 * <p>**A checked history item counts**, not only the live measurement. Every arm used to ask about
 * the live state alone, so pressing <strong>Clear</strong> with an overlay still ticked disabled
 * the Screenshot button over a chart that was plainly showing a curve — reported 2026-10-08, and
 * the obvious thing to want a picture of: a stored run on its own, with nothing live drawn over
 * it. Each arm therefore ORs in the same per-screen visible-overlay list the chart is handed, so
 * the button is enabled exactly when the chart has a trace, whichever of the two put it there.</p>
 *
 * <p>The two decay surfaces are the deliberate exception: they are computed from the live impulse
 * response and no overlay contributes one, so there is nothing of an overlay's to photograph.</p>
 */
const screenshotAvailable = computed(() => {
  if (isFrequencyResponse.value) return responseTraces.value.length > 0 || visibleResponseOverlays.value.length > 0
  if (isCrosstalk.value) return responseTraces.value.length > 0 || visibleCrosstalkOverlays.value.length > 0
  if (isOscilloscope.value) return scopeRecord.value !== null || visibleScopeOverlays.value.length > 0
  if (isOutputImpedance.value)
    return outputImpedanceTrace.value !== null || visibleOutputImpedanceOverlays.value.length > 0
  if (isPotTracking.value)
    return (potTrackingStatus.value?.bins.length ?? 0) > 0 || visiblePotTrackingOverlays.value.length > 0
  if (isMonitor.value) return (monitorStatus.value?.pointCount ?? 0) > 0 || visibleMonitorOverlays.value.length > 0
  if (isInputNoise.value) return inputNoiseStatus.value?.curves != null || visibleInputNoiseOverlays.value.length > 0
  if (isCmrr.value) return cmrrStatus.value?.curves != null || visibleCmrrOverlays.value.length > 0
  if (isWowFlutter.value) return wowFlutterHasLive.value || visibleWowFlutterOverlays.value.length > 0
  if (isSweepKind.value) return sweepPoints.value.length > 0 || visibleSweepOverlays.value.length > 0
  if (isImpulseResponse.value) {
    switch (impulseView.value) {
      case 'Impulse':
        return impulseTrace.value !== null || visibleImpulseOverlays.value.length > 0
      case 'Response':
        return impulseTraces.value.length > 0 || visibleImpulseResponseOverlays.value.length > 0
      case 'Harmonics':
        return impulseHarmonics.value.length > 0 || visibleHarmonicOverlays.value.length > 0
      case 'Csd':
        return impulseCsdSurface.value !== null
      case 'Step':
      case 'EnergyDecay':
        return impulseAnalysisCurves.value.length > 0
      default:
        return impulseBurstSurface.value !== null
    }
  }
  if (isImpedance.value) return impedanceTraces.value.length > 0 || visibleImpedanceOverlays.value.length > 0
  // spectrumAxisOverlay is the same test the chart itself makes for "can I draw from an overlay
  // with no live frame" — a visible FFT overlay that actually carries a channel.
  return Object.keys(spectrum.value).length > 0 || spectrumAxisOverlay(overlays.value) !== null
})

/**
 * The chart as a PNG, in the light palette, at the zoom on screen — at the size, ratio and colours
 * the Screenshot dialog asks, inside a frame carrying its title and date, to the clipboard, a file,
 * or both. The chart draws itself (see FrequencyResponseChart.exportPng and its siblings) at the
 * frame's chart area, so what is in the file is what is on screen; the frame and the greys are
 * post-processes (screenshot.ts, monochromeChartPng). The answers are remembered by
 * useScreenshotSettings for the next screenshot.
 */
const screenshotDialogOpen = ref(false)
const { remember: rememberScreenshotSettings } = useScreenshotSettings()
const { format: formatDateTimePreference, load: loadDateTimeFormat } = useDateTimeFormat()
void loadDateTimeFormat()

async function screenshotChart(settings: ScreenshotSettings) {
  screenshotDialogOpen.value = false
  void rememberScreenshotSettings(settings)
  const chart = chartOnScreen()
  if (!chart) {
    // Said rather than returned. This was a bare `return` until 2026-11-14, so a Screenshot that
    // found no chart wrote no file and showed nothing at all — the button simply did nothing, which
    // is the one outcome a user cannot act on or report usefully.
    reportError('There is no chart on this screen to export.')
    return
  }
  try {
    const layout = screenshotFrameLayout(settings.widthPx, settings.aspectRatio, settings.title, settings.addDate)
    const chartPng = await chart.exportPng({ width: layout.chartWidth, height: layout.chartHeight, captureZoom: true })
    const framed = await frameChartPng({
      chart: chartPng,
      layout,
      title: settings.title,
      date: settings.addDate ? formatDateTimePreference(new Date()) : '',
    })
    const png = settings.monochrome ? await monochromeChartPng(framed) : framed

    if (settings.destination !== 'clipboard') {
      downloadBlob(png, `${safeFileName(currentType.value?.name ?? 'chart')}.png`)
    }
    if (settings.destination !== 'file') {
      try {
        await copyPngToClipboard(png)
      } catch (e) {
        // The browser's own sentence ("Write permission denied") says nothing about what was
        // asked or what still happened; a file already saved is worth saying.
        const saved = settings.destination === 'both' ? ' The file was saved.' : ''
        throw new Error(`Could not copy the screenshot to the clipboard: ${(e as Error).message}${saved}`)
      }
    }
  } catch (e) {
    reportError((e as Error).message)
  }
}

/**
 * The chart on screen as a PNG for an issue report, or null when this screen has no chart or has
 * nothing drawn on it yet.
 *
 * <p>A fixed 1200 x 800 in the light palette, with the zoom captured — the Screenshot dialog's size
 * and ratio questions are for a document, and a report wants a picture that is legible rather than
 * one anybody chose a size for. No frame, no title, no black and white: the report's own
 * <code>report.md</code> says what measurement it was.</p>
 *
 * <p>Base64 rather than a Blob because it rides inside the JSON request, and <code>FileReader</code>
 * is what turns one into the other without a loop over a megabyte of bytes.</p>
 */
async function issueReportScreenshot(): Promise<string | null> {
  const chart = chartOnScreen()
  if (!chart || !screenshotAvailable.value) return null

  try {
    const png = await chart.exportPng({ width: 1200, height: 800, captureZoom: true })
    return await blobToBase64(png)
  } catch {
    // A chart that will not export is a smaller problem than the one being reported.
    return null
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the chart image.'))
    reader.onload = () => {
      // readAsDataURL gives "data:image/png;base64,AAAA" and the server wants the payload alone.
      const text = String(reader.result)
      const comma = text.indexOf(',')
      resolve(comma >= 0 ? text.slice(comma + 1) : text)
    }
    reader.readAsDataURL(blob)
  })
}

/**
 * Everything the browser knows that the server cannot, for the report's <code>client</code> block.
 *
 * <p>Three kinds of thing, and each has cost a diagnosis. <b>Which browser and how big its
 * window</b>: several faults here have been rendering ones (a ResizeObserver that never fires in a
 * hidden pane, a chart that kept a 432 px canvas inside a 661 px column), and a report otherwise
 * cannot say whether it was Chrome, Edge or Firefox. <b>Which measurement was on screen</b>, by kind
 * as well as name, because a screenshot of a Bode plot does not say which of three projections drew
 * it. And <b>the staged settings</b>, which are the client's own until a run starts — the server's
 * status reports what is playing, never what is typed into the panels, so a fault in a run that was
 * never started leaves no trace anywhere else.</p>
 */
function issueReportClientState(): unknown {
  return {
    userAgent: navigator.userAgent,
    language: navigator.language,
    window: { width: window.innerWidth, height: window.innerHeight, pixelRatio: window.devicePixelRatio },
    theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
    project: currentProject.value?.name ?? null,
    measurement: currentType.value
      ? { id: currentType.value.id, name: currentType.value.name, kind: currentType.value.kind }
      : null,
    view: {
      responseProjection: isFrequencyResponse.value ? activeResponseProjection.value : null,
      impulseView: isImpulseResponse.value ? impulseView.value : null,
      impedanceView: isImpedance.value ? impedanceView.value : null,
    },
    stagedStimulus: stimulusSummary(stimulusKind.value, stimulusTones, stimulusMultitone),
    runnersActive: {
      response: responseRunning.value,
      sweep: sweepRunning.value,
      impedance: impedanceRunning.value,
      impulse: impulseRunning.value,
      outputImpedance: outputImpedanceRunning.value,
      potTracking: potTrackingRunning.value,
      monitor: monitorRunning.value,
      inputNoise: inputNoiseRunning.value,
      cmrr: cmrrRunning.value,
      wowFlutter: wowFlutterRunning.value,
    },
    // The third capture rate, which the server cannot see: how many records reached this browser.
    // Its own log line carries the other two and deliberately does not invent this one, so a report
    // sent in is where the three meet. Null whenever no scope run is going.
    scopeCaptureRates: scopeCaptureRates.value,
    lastError: error.value ?? null,
  }
}

/**
 * What is on screen as a report subject, or null when there is no measurement open. Assembled from
 * the live refs: the curves, the display panel's state, and the type's *current* settings — which
 * may be edited since the run, so the chapter labels them as configured rather than as run. A stored
 * result's chapter is exact. The report dialogs decide from `subjectHasChartData` whether to offer it.
 */
function buildLiveSubject(): ReportSubject | null {
  const type = currentType.value
  if (!type) return null

  const facts: { label: string; value: string }[] = []
  const subject: ReportSubject = {
    id: 'live',
    resultId: null,
    typeId: type.id,
    kind: type.kind,
    typeName: type.name,
    resultName: null,
    projectName: currentProject.value?.name ?? '',
    typeNotes: type.notes,
    resultNotes: null,
    paramsJson: buildTypeParamsJson() ?? type.paramsJson,
    timestampUtc: null,
    facts,
    sampleRateHz: 0,
    detail: null,
    data: { kind: 'none' },
  }

  if (isFrequencyResponse.value) {
    subject.sampleRateHz = responseSampleRateHz.value
    if (responseSampleRateHz.value > 0) facts.push({ label: 'Sample rate', value: `${responseSampleRateHz.value} Hz` })
    if (responseBinHz.value > 0) facts.push({ label: 'Resolution', value: `${responseBinHz.value.toFixed(3)} Hz per bin` })
    if (responseTraces.value.length > 0) facts.push({ label: 'Generator level', value: `${responseGeneratorAmpDbv.value.toFixed(2)} dBV` })
    subject.runWarning = responseWarning.value
    subject.data = {
      kind: 'response',
      lineStyleOverrides: lineStyleOverrides.value,
      traces: responseTraces.value,
      display: currentResponseDisplay(),
      phaseKind: effectiveResponsePhaseKind.value,
      rightChannelIsReference: responseRightChannelIsReference.value,
      latencySamples: responseLatencySamples.value,
    }
  } else if (isOscilloscope.value) {
    subject.sampleRateHz = scopeRecord.value?.sampleRateHz ?? scopeStagedSampleRateHz.value
    if (subject.sampleRateHz > 0) facts.push({ label: 'Sample rate', value: `${subject.sampleRateHz} Hz` })
    if (scopeRecord.value) facts.push({ label: 'Record', value: `${scopeRecord.value.frameCount.toLocaleString()} samples` })
    subject.data = {
      kind: 'scope',
      // The slice on screen, which is what the chart draws -- a zoom included, since here the
      // window *is* the measurement being reported rather than a view of a wider one.
      record: scopeRecord.value,
      display: currentScopeDisplay(),
      lineStyleOverrides: lineStyleOverrides.value,
      // Only what the table is actually showing: a statistic for a row nobody chose would be
      // printed by nothing and is the kind of thing that quietly grows a report.
      measurementStats: Object.fromEntries(
        scopeMeasurementTableRows.value
          .map((row) => [row.key, scopeMeasurementSelection.stat(row.key)] as const)
          .filter((pair): pair is readonly [string, NonNullable<(typeof pair)[1]>] => pair[1] !== null),
      ),
      triggerLevelV: scopeTriggerLevelV.value,
      triggerHysteresisV: scopeTriggerHysteresisV.value,
      triggerSource: scopeTriggerSource.value,
      triggerKind: scopeTriggerKind.value,
      triggerLevelLowV: scopeTriggerLevelLowV.value,
      triggerLevelOffsetV: scopeTriggerLevelOffsetV.value,
      recordSeconds: scopeRecordSeconds.value,
      preTriggerFraction: scopePreTriggerFraction.value,
    }
  } else if (isCrosstalk.value) {
    subject.sampleRateHz = responseSampleRateHz.value
    if (responseSampleRateHz.value > 0) facts.push({ label: 'Sample rate', value: `${responseSampleRateHz.value} Hz` })
    if (responseTraces.value.length > 0) facts.push({ label: 'Generator level', value: `${responseGeneratorAmpDbv.value.toFixed(2)} dBV` })
    subject.runWarning = responseWarning.value
    subject.data = {
      kind: 'crosstalk',
      lineStyleOverrides: lineStyleOverrides.value,
      traces: responseTraces.value,
      display: currentCrosstalkDisplay(),
      floored: responseFloored.value,
    }
  } else if (isOutputImpedance.value) {
    subject.sampleRateHz = outputImpedanceSampleRateHz.value
    if (outputImpedanceSampleRateHz.value > 0) facts.push({ label: 'Sample rate', value: `${outputImpedanceSampleRateHz.value} Hz` })
    facts.push({ label: 'Load', value: `${outputImpedanceLoadOhms.value} Ω` })
    if (outputImpedanceTrace.value) facts.push({ label: 'Generator level', value: `${outputImpedanceGeneratorAmpDbv.value.toFixed(2)} dBV` })
    subject.runWarning = outputImpedanceWarning.value
    subject.data = {
      kind: 'outputImpedance',
      lineStyleOverrides: lineStyleOverrides.value,
      trace: outputImpedanceTrace.value,
      display: currentOutputImpedanceDisplay(),
      nominalOhms: outputImpedanceNominalOhms.value,
      rightChannelIsReference: outputImpedanceReferenced.value,
      resolution: { resolutionOhms: outputImpedanceResolutionOhms.value, unresolvedHz: outputImpedanceUnresolvedHz.value },
    }
  } else if (isPotTracking.value) {
    const s = potTrackingStatus.value
    subject.sampleRateHz = s?.sampleRateHz ?? 0
    if (s && s.pointCount > 0) {
      facts.push({ label: 'Sample rate', value: `${s.sampleRateHz} Hz` })
      facts.push({ label: 'Generator level', value: `${s.generatorAmpDbv.toFixed(2)} dBV` })
      // The as-run figures a stored result's Settings carry from its params_json, which the live
      // subject's params -- the type's -- do not hold.
      if (s.inputRangeDbv !== null) facts.push({ label: 'Input range (held)', value: `${s.inputRangeDbv} dBV` })
      if (s.reference) {
        facts.push({ label: 'Reference levels', value: `L ${s.reference.leftDbv.toFixed(2)} dBV · R ${s.reference.rightDbv.toFixed(2)} dBV` })
      }
    }
    subject.runWarning = s?.warning ?? null
    subject.data = {
      kind: 'potTracking',
      lineStyleOverrides: lineStyleOverrides.value,
      bins: s?.bins ?? [],
      binWidthDb: s?.binWidthDb ?? 0.5,
      deepestValidDb: s?.deepestValidDb ?? null,
      reference: s?.reference ?? null,
      pointCount: s?.pointCount ?? 0,
      validCount: s?.validCount ?? 0,
      invalidCount: s?.invalidCount ?? 0,
      display: { ...potTrackingDisplay.value },
      annotations: liveAnnotations.value,
    }
  } else if (isMonitor.value) {
    const s = monitorStatus.value
    subject.sampleRateHz = s?.sampleRateHz ?? 0
    if (s && s.pointCount > 0) {
      facts.push({ label: 'Sample rate', value: `${s.sampleRateHz} Hz` })
      if (s.stimulus === 'Tone') facts.push({ label: 'Generator level', value: `${s.generatorAmpDbv.toFixed(2)} dBV` })
      else facts.push({ label: 'Generator', value: 'Off' })
      if (s.inputRangeDbv !== null) facts.push({ label: 'Input range (held)', value: `${s.inputRangeDbv} dBV` })
    }
    subject.runWarning = s?.warning ?? null
    subject.data = {
      kind: 'monitor',
      lineStyleOverrides: lineStyleOverrides.value,
      points: s?.points ?? [],
      toneOn: s ? s.stimulus === 'Tone' : true,
      rangeSteps: s?.rangeSteps ?? 0,
      discardedReadings: s?.discardedReadings ?? 0,
      display: { ...monitorDisplay.value, tolerances: { ...monitorDisplay.value.tolerances } },
      annotations: liveAnnotations.value,
    }
  } else if (isInputNoise.value) {
    const s = inputNoiseStatus.value
    subject.sampleRateHz = s?.sampleRateHz ?? 0
    if (s?.curves) {
      facts.push({ label: 'Sample rate', value: `${s.sampleRateHz} Hz` })
      facts.push({ label: 'Generator level (gain pass)', value: `${s.generatorAmpDbv.toFixed(2)} dBV` })
      if (s.noiseInputRangeDbv !== null) facts.push({ label: 'Input range (noise, held)', value: `${s.noiseInputRangeDbv} dBV` })
    }
    subject.runWarning = s?.warning ?? null
    subject.data = {
      kind: 'inputNoise',
      lineStyleOverrides: lineStyleOverrides.value,
      curves: s?.curves ?? null,
      bandLowHz: s?.bandLowHz ?? 20,
      bandHighHz: s?.bandHighHz ?? 20000,
      nominalInputMv: s?.nominalInputMv ?? 5,
      display: { ...inputNoiseDisplay.value },
      annotations: liveAnnotations.value,
    }
  } else if (isCmrr.value) {
    const s = cmrrStatus.value
    subject.sampleRateHz = s?.sampleRateHz ?? 0
    if (s?.curves) {
      facts.push({ label: 'Sample rate', value: `${s.sampleRateHz} Hz` })
      facts.push({ label: 'Generator level (differential)', value: `${s.differentialGeneratorDbv.toFixed(2)} dBV` })
      facts.push({ label: 'Common-mode drive (tied pair)', value: `${s.commonModeDriveDbv.toFixed(2)} dBV${s.outputBalanced ? ' (OUT+ of a balanced output)' : ''}` })
    }
    subject.runWarning = s?.warning ?? null
    subject.data = {
      kind: 'cmrr',
      lineStyleOverrides: lineStyleOverrides.value,
      curves: s?.curves ?? null,
      commonModeDriveDbv: s?.curves ? s.commonModeDriveDbv : null,
      outputBalanced: s?.outputBalanced ?? false,
      mainsHz: mainsFrequencyHz.value,
      display: { ...cmrrDisplay.value },
      annotations: liveAnnotations.value,
    }
  } else if (isWowFlutter.value) {
    const s = wowFlutterStatus.value
    subject.sampleRateHz = s?.sampleRateHz ?? 0
    if (wowFlutterHasLive.value && s) {
      facts.push({ label: 'Sample rate', value: `${s.sampleRateHz} Hz` })
      facts.push({ label: 'Test tone', value: `${s.carrierHz.toFixed(2)} Hz` })
      facts.push({ label: 'Captured', value: `${s.elapsedS.toFixed(1)} s` })
    }
    subject.runWarning = s?.warning ?? null
    subject.data = {
      kind: 'wowFlutter',
      lineStyleOverrides: lineStyleOverrides.value,
      left: s?.left ?? null,
      right: s?.right ?? null,
      carrierHz: wowFlutterHasLive.value ? (s?.carrierHz ?? null) : null,
      display: { ...wowFlutterDisplay.value },
      annotations: liveAnnotations.value,
    }
  } else if (isSweepKind.value) {
    if (sweepPoints.value.length > 0) facts.push({ label: 'Points', value: String(sweepPoints.value.length) })
    subject.data = {
      kind: 'sweep',
      points: sweepPoints.value,
      method: sweepThdMethod.value,
      family: sweepTraceFamily.value,
      display: currentSweepDisplay(),
      lineStyleOverrides: lineStyleOverrides.value,
    }
  } else if (isImpulseResponse.value) {
    subject.sampleRateHz = impulseStatus.value?.sampleRateHz ?? 0
    if (subject.sampleRateHz > 0) facts.push({ label: 'Sample rate', value: `${subject.sampleRateHz} Hz` })
    const impulse = impulseStatus.value
    subject.runWarning = impulseWarning.value
    subject.data = {
      kind: 'impulse',
      lineStyleOverrides: lineStyleOverrides.value,
      impulse: impulseTrace.value,
      traces: impulseTraces.value,
      harmonics: impulseHarmonics.value,
      // The live run's own analyses — never a ticked History item's, which is a subject of its own.
      step: impulseStepResults.value.get('live') ?? null,
      energy: impulseEnergyResults.value.get('live') ?? null,
      display: currentImpulseDisplay(),
      run: {
        referenceMode: impulse?.referenceMode ?? 'None',
        referenceName: impulse?.referenceCalibrationName ?? null,
        latencySamples: impulse?.latencySamples ?? null,
        averagesTaken: impulse?.averagesTaken ?? null,
        averageCount: impulse?.averageCount ?? 0,
        generatorAmpDbv: impulse?.generatorAmpDbv ?? null,
      },
    }
  } else if (isImpedance.value) {
    facts.push({ label: 'Reference resistor', value: `${impedanceReferenceOhms.value} Ω` })
    if (impedanceTraces.value.length > 0) facts.push({ label: 'Generator level', value: `${impedanceGeneratorAmpDbv.value.toFixed(2)} dBV` })
    subject.runWarning = impedanceWarning.value
    subject.data = {
      kind: 'impedance',
      lineStyleOverrides: lineStyleOverrides.value,
      traces: impedanceTraces.value,
      display: currentImpedanceDisplay(),
      dutType: impedanceDutType.value,
      equivalentHz: impedanceEquivalentHz.value,
      referenceOhms: impedanceReferenceOhms.value,
      generatorAmpDbv: impedanceTraces.value.length > 0 && Number.isFinite(impedanceGeneratorAmpDbv.value) ? impedanceGeneratorAmpDbv.value : null,
      addedMass: {
        massG: impedanceAddedMassG.value,
        sdCm2: impedanceSdCm2.value,
        freeId: impedanceAddedMassFreeId.value,
        loadedId: impedanceAddedMassLoadedId.value,
      },
    }
  } else {
    if (spectrumConfig.value) {
      facts.push({ label: 'FFT size', value: String(spectrumConfig.value.fftSize) })
      facts.push({ label: 'Window', value: spectrumConfig.value.window })
    }
    // The screen's own display singleton: the report draws exactly what the display panel shows.
    // The scope frames and the mounted spectrogram come along for the report's two secondary charts —
    // the spectrogram's picture is the history the chart on screen collected, and only it can draw it.
    subject.data = {
      kind: 'spectrum',
      // The full-span frames, never the drawn ones: a report is of the measurement and not of the
      // view, and `renderChartPng` passes captureZoom: false so the chart is drawn at the display
      // panel's own From/To either way. Handed the zoomed frames it filled that axis with the zoom
      // window's columns and left the rest of the span blank. See `spectrumOverview`.
      spectrum: Object.keys(spectrumOverview.value).length > 0 ? spectrumOverview.value : spectrum.value,
      meters: meters.value,
      intermodulation: intermodulation.value,
      multitone: multitone.value,
      noise: noise.value,
      weightingLabel: weightingAnnunciator.value,
      display: useChartDisplay(),
      lineStyleOverrides: lineStyleOverrides.value,
      selectedMetrics: selectedMetrics.value,
      // The capture's own tones, held through Stop -- the live ones are silenced by then.
      generatorTones: captureTones.value[0] ?? [],
      // The staged stimulus, not the live one: a report is usually taken after Stop, which silences
      // DeviceStatus's tones — MetricsPanel.vue decides the same thing from the same place.
      stimulus: stimulusSummary(stimulusKind.value, stimulusTones, stimulusMultitone),
      loadOhms: loadOhms.value,
      ripple: {
        lines: mainsLines.value,
        supplyChannel: chartRippleSupplyChannel.value,
        divider: chartRippleDivider.value,
        toneFreqsHz: captureToneFreqsHz.value,
      },
      dynamicRangeFullScaleDbv: chartDynamicRangeFullScaleDbv.value,
      scope: scope.value,
      scopeResidual: scopeResidual.value,
      status: status.value,
      spectrogram: spectrogramChart.value,
    }
  }

  return subject
}

/**
 * "Report…" for the open measurement: from the toolbar with what is on screen preselected, from a
 * History row with that result preselected. One dialog either way — it lists both.
 */
function openReport(preselectResultId: number | null) {
  reportLiveSubject.value = buildLiveSubject()
  reportPreselectResultId.value = preselectResultId
  reportOpen.value = true
}

function openProjectReport() {
  reportLiveSubject.value = buildLiveSubject()
  projectReportOpen.value = true
}

// The Clear button next to Save measurement result: discards the retained (stopped) spectrum both
// server-side (so Save has nothing stale left to save) and here in the client's own display state,
// same reset runMeasurement does before a fresh Run — so the chart goes straight back to "Waiting
// for data…" instead of waiting for a frame that isn't coming until Run/Single is pressed again.
// Does not touch anything already saved to History.
function clearMeasurement() {
  return withErrorReporting(async () => {
    await api.clearSpectrum()
    restoreFftDisplay(null)
  })
}

// ---------------------------------------------------------------------------
// One measurement's live state never reaches another's screen
// ---------------------------------------------------------------------------
// See measurements/liveOwner.ts for the whole reasoning. In short: every runner drives the one
// SpectrumPipeline, so every run — a stepped sweep, an impedance calibration, anything — fills the
// live FFT display and the server's retained snapshot, and selecting an unrelated FFT measurement
// then drew that record inside its own axis ranges. Reported 2026-09-27.
const liveOwners = ref<LiveOwners>({})

/**
 * Which project file the owner keys below name. Not `currentProjectId`, which is 1 in every
 * project ever created — see projectOwnerKey for what that cost.
 */
const currentProjectKey = computed(() => projectOwnerKey(currentProject.value))

/** Who the live state on screen belongs to right now — project *and* type, see liveOwnerKey. */
const liveOwnerNow = computed(() => liveOwnerKey(currentProjectKey.value, currentTypeId.value))

/**
 * Is anything measuring: an acquisition, or any of the six runners.
 *
 * <p>`status.acquiring` alone will not do, and the two watchers below both depend on that: the
 * status poll is 1 Hz and a short chirp run can start and finish between two polls, so the
 * acquiring transition on its own is missable. Each runner's `running` is set from its start
 * call's own response, which is not.</p>
 */
const anythingLive = computed(
  () =>
    status.value?.acquiring === true ||
    sweepRunning.value ||
    responseRunning.value ||
    impedanceRunning.value ||
    impulseRunning.value ||
    outputImpedanceRunning.value ||
    potTrackingRunning.value ||
    monitorRunning.value ||
    inputNoiseRunning.value ||
    cmrrRunning.value ||
    wowFlutterRunning.value ||
    scopeRunning.value,
)

// Stamps the open measurement as the owner of whatever is now being filled -- one watcher rather
// than a line in each of the ten run functions.
watch(anythingLive, (live) => {
  if (live) liveOwners.value = claimLive(liveOwners.value, liveStoreForKind(currentType.value?.kind), liveOwnerNow.value)
})

// The sidebar's rows and its New measurement button are disabled while this is true, and
// selectType refuses a switch -- see useProjects' `runActive`. This is the one place that can see
// every runner, which is why the flag is pushed down rather than computed there. `immediate`
// because a reload lands mid-run often enough to matter: the status poll answers before the user
// can click, but the first paint should not offer a row it is about to refuse.
// A run list holds the lock from its Start to its summary: between two of its measurements nothing
// is live, and a click in the sidebar there would switch the screen out from under the next start.
// `runList` is declared here, above the watcher, because `immediate` reads it during setup.
const runList = useRunList()
watch(() => anythingLive.value || runList.state.active, setRunActive, { immediate: true })

// ---------------------------------------------------------------------------
// The run list (runList/): every kind's Run button, state and pause, as one entry each, for the
// driver that opens, starts, watches and saves each measurement of the list in turn.
// ---------------------------------------------------------------------------
const { appliedTypeId } = useProjects()
const { saveLiveResult } = useMeasurements()

/** What the output-impedance banner says, as the prompt the list shows at that run's pause. */
const outputImpedancePrompt = computed(() => {
  const first = formatOhms(outputImpedanceLoadOhms.value)
  const change =
    outputImpedanceSecondLoadOhms.value === null
      ? `Disconnect the ${first} load from the amplifier's output`
      : `Replace the ${first} load on the amplifier's output with the ${formatOhms(outputImpedanceSecondLoadOhms.value)} one`
  return `First pass done; the generator is silent. ${change} -- leave the amplifier on and everything else as it is -- then Continue for the second pass.`
})

/**
 * One entry per kind: what its Run (or Single) button does, and how its screen says it is running,
 * waiting, finished or failed. Single wherever a kind has one: a list runs each measurement once.
 * Read only while that kind's screen is the one open -- the driver selects it first -- which is
 * what lets the kind-switched computeds (`sweepRunning`, `activeSweepPanel`) be used as they are.
 */
function runListEntry(kind: string): KindRunEntry | null {
  if (kind === FFT_SPECTRUM_KIND)
    return {
      start: () => singleShotCapture(),
      running: () => status.value?.acquiring === true,
      tone: () => fftTone.value,
      cancel: () => stopMeasurement(),
      error: () => error.value,
      warning: () => null,
      label: () => fftHeadline.value,
    }
  if (isSweepKindName(kind))
    return {
      start: () => activeSweepPanel.value?.run(),
      invalid: () => activeSweepPanel.value?.invalid,
      running: () => sweepRunning.value,
      tone: () => sweepTone.value,
      cancel: () => cancelSweep(),
      error: () => sweepError.value,
      warning: () => sweepStopReason.value,
      // A THD-vs-frequency level list saves each pass itself (ThdLevelSequence).
      savedIds: () =>
        !isImdSweepKind(kind) && thdLevelSequence.value?.measurementTypeId === currentTypeId.value
          ? thdLevelSequence.value?.savedResultIds
          : null,
      label: () => sweepProgressLabel.value,
    }
  if (isFrequencyResponseKind(kind) || isCrosstalkKind(kind))
    return {
      start: () =>
        isSteppedResponseKind(kind)
          ? steppedResponseConfigPanel.value?.run()
          : isCrosstalkKind(kind)
            ? crosstalkConfigPanel.value?.run()
            : runFrequencyResponse(false),
      invalid: () =>
        (isSteppedResponseKind(kind) ? steppedResponseConfigPanel : isCrosstalkKind(kind) ? crosstalkConfigPanel : responseConfigPanel)
          .value?.invalid,
      running: () => responseRunning.value,
      tone: () => responseTone.value,
      cancel: () => cancelFrequencyResponse(),
      error: () => responseError.value,
      warning: () => responseWarning.value,
      label: () => responseProgressLabel.value,
    }
  if (isImpedanceKind(kind))
    return {
      start: () => runImpedance(false),
      invalid: () => impedanceConfigPanel.value?.invalid,
      running: () => impedanceRunning.value,
      tone: () => impedanceTone.value,
      cancel: () => cancelImpedance(),
      error: () => impedanceError.value,
      warning: () => impedanceWarning.value,
      label: () => impedanceProgressLabel.value,
    }
  if (isOutputImpedanceKind(kind))
    return {
      start: () => outputImpedanceConfigPanel.value?.run(),
      invalid: () => outputImpedanceConfigPanel.value?.invalid,
      running: () => outputImpedanceRunning.value,
      tone: () => outputImpedanceTone.value,
      waitingFor: () => (outputImpedanceWaiting.value ? outputImpedancePrompt.value : null),
      continueRun: () => continueOutputImpedanceRun(),
      cancel: () => cancelOutputImpedance(),
      error: () => outputImpedanceError.value,
      warning: () => outputImpedanceWarning.value,
      label: () => outputImpedanceProgressLabel.value,
    }
  if (isMonitorKind(kind))
    return {
      start: () => monitorConfigPanel.value?.run(),
      invalid: () => monitorConfigPanel.value?.invalid,
      running: () => monitorRunning.value,
      tone: () => monitorTone.value,
      cancel: () => cancelMonitor(),
      error: () => monitorStatus.value?.error ?? null,
      warning: () => monitorStatus.value?.warning ?? null,
      label: () => monitorProgressLabel.value,
    }
  if (isInputNoiseKind(kind))
    return {
      start: () => inputNoiseConfigPanel.value?.run(),
      invalid: () => inputNoiseConfigPanel.value?.invalid,
      running: () => inputNoiseRunning.value,
      tone: () => inputNoiseTone.value,
      waitingFor: () => (inputNoiseWaiting.value ? (inputNoiseWaitingFor.value ?? 'The run is waiting for you.') : null),
      continueRun: () => continueInputNoiseRun(),
      cancel: () => cancelInputNoise(),
      error: () => inputNoiseStatus.value?.error ?? null,
      warning: () => inputNoiseStatus.value?.warning ?? null,
      label: () => inputNoiseProgressLabel.value,
    }
  if (isCmrrKind(kind))
    return {
      start: () => cmrrConfigPanel.value?.run(),
      invalid: () => cmrrConfigPanel.value?.invalid,
      running: () => cmrrRunning.value,
      tone: () => cmrrTone.value,
      waitingFor: () => (cmrrWaiting.value ? (cmrrWaitingFor.value ?? 'The run is waiting for you.') : null),
      continueRun: () => continueCmrrRun(),
      cancel: () => cancelCmrr(),
      error: () => cmrrStatus.value?.error ?? null,
      warning: () => cmrrStatus.value?.warning ?? null,
      label: () => cmrrProgressLabel.value,
    }
  if (isWowFlutterKind(kind))
    return {
      start: () => wowFlutterConfigPanel.value?.run(),
      invalid: () => wowFlutterConfigPanel.value?.invalid,
      running: () => wowFlutterRunning.value,
      tone: () => wowFlutterTone.value,
      cancel: () => cancelWowFlutter(),
      error: () => wowFlutterStatus.value?.error ?? null,
      warning: () => wowFlutterStatus.value?.warning ?? null,
      label: () => wowFlutterProgressLabel.value,
    }
  if (isImpulseResponseKind(kind))
    return {
      start: () => runImpulseResponse(false),
      invalid: () => impulseConfigPanel.value?.invalid,
      running: () => impulseRunning.value,
      tone: () => impulseTone.value,
      cancel: () => cancelImpulseResponse(),
      error: () => impulseError.value,
      warning: () => impulseWarning.value,
      label: () => impulseProgressLabel.value,
    }
  if (isOscilloscopeKind(kind))
    return {
      start: () => scopeConfigPanel.value?.run(true),
      invalid: () => scopeConfigPanel.value?.invalid,
      running: () => scopeRunning.value,
      tone: () => responseRunToneByName(scopePhase.value),
      cancel: () => cancelOscilloscopeRun(),
      error: () => scopeError.value,
      warning: () => null,
      // The status bar's own trigger word (Armed, Ready, Trig'd...), not the runner's enum name.
      label: () => `Trigger: ${scopeTriggerState.value.state}`,
    }
  // Pot tracking runs until it is stopped by hand, so a list never offers it (runList/plan.ts).
  return null
}

/** The panel a kind's screen starts from: mounted and holding that measurement's settings. */
function runListPanel(kind: string): unknown {
  if (kind === FFT_SPECTRUM_KIND) return generatorPanel.value
  if (isSweepKindName(kind)) return activeSweepPanel.value
  if (isSteppedResponseKind(kind)) return steppedResponseConfigPanel.value
  if (isCrosstalkKind(kind)) return crosstalkConfigPanel.value
  if (isFrequencyResponseKind(kind)) return responseConfigPanel.value
  if (isImpedanceKind(kind)) return impedanceConfigPanel.value
  if (isOutputImpedanceKind(kind)) return outputImpedanceConfigPanel.value
  if (isMonitorKind(kind)) return monitorConfigPanel.value
  if (isInputNoiseKind(kind)) return inputNoiseConfigPanel.value
  if (isCmrrKind(kind)) return cmrrConfigPanel.value
  if (isWowFlutterKind(kind)) return wowFlutterConfigPanel.value
  if (isImpulseResponseKind(kind)) return impulseConfigPanel.value
  if (isOscilloscopeKind(kind)) return scopeConfigPanel.value
  return null
}

setRunListDriver(
  createRunListDriver({
    select: (row) => selectType(row.id, { runList: true }),
    ready: (row) =>
      currentTypeId.value === row.id &&
      appliedTypeId.value === row.id &&
      runListPanel(row.kind) != null &&
      arrivalRefreshes.value === 0,
    entry: runListEntry,
    appError: () => error.value,
    clearAppError: () => void (error.value = null),
    // Three renders: the panel's own restore watchers, then what they set, then what that set.
    settle: async () => {
      for (let i = 0; i < 3; i++) await nextTick()
    },
    // Asked rather than read off `status`, which the poll refreshes once a second: the run may
    // have ended since.
    generatorClipped: async () => (await api.getDevice()).outputClippedDuringAcquisition === true,
    save: async (row, name) => [
      await saveLiveResult(row.kind, {
        measurementTypeId: row.id,
        name,
        notes: types.value.find((t) => t.id === row.id)?.notes ?? null,
        chartAnnotations: liveAnnotations.value,
      }),
    ],
  }),
)

const runListBench = computed(() => benchFromStatus(status.value))
/** Why the list cannot start now, or null. */
const runListStartBlocked = computed(() => {
  if (anythingLive.value) return 'A measurement is running. Stop it before starting the list.'
  if (status.value && !status.value.connected) return 'The analyzer is not connected.'
  return null
})
/** The open screen's own status line, for the strip. */
const runListHeadline = computed(() => {
  const kind = runList.current.value?.row.kind
  const entry = kind ? runListEntry(kind) : null
  return entry?.label?.() || null
})
const runListReportIds = ref<number[] | null>(null)
function openRunListReport(ids: number[]) {
  runList.close()
  runListReportIds.value = ids
  openProjectReport()
}

/**
 * A page loaded mid-run opens the measurement the run belongs to. A reload selects nothing, and the
 * run lock above greys every row while anything measures, so without this a run that outlived its
 * page -- an hour-long monitor above all -- could not be reached again until it ended. The server
 * names the owner (`GET /api/runs/active`), so this cannot open the wrong measurement: a run whose
 * owner is another project's, or none, leaves the page as it is.
 */
let reattachAsked = false
async function reattachToActiveRun() {
  if (reattachAsked || !anythingLive.value || currentTypeId.value !== null || types.value.length === 0) return
  reattachAsked = true
  const { owner } = await api.getActiveRunOwner().catch(() => ({ owner: null }))
  const id = typeIdOfOwner(owner, currentProjectKey.value)
  if (id !== null && types.value.some((t) => t.id === id)) await selectType(id, { reattach: true })
}
watch([anythingLive, types, currentTypeId], () => void reattachToActiveRun(), { immediate: true })

/**
 * Discards the live state that belongs to a measurement other than the one about to be selected.
 *
 * <p>Registered with useProjects and awaited by `selectType` <b>before</b> `currentTypeId` moves —
 * see `liveStateReset` there for why a watcher would race the re-attach instead. Nothing is running
 * by this point: `selectType` has already called `stopRun`.</p>
 *
 * <p>Exactly one store is a candidate: the one the screen being switched *to* draws from (see
 * `liveScreenStore`). Whatever the screen being switched away *from* was showing is left alone —
 * that is what keeps a five-minute sweep, or a settled FFT capture, on screen when you click its own
 * measurement away and back, which is the reason this is an ownership question and not a blanket
 * clear.</p>
 */
async function discardForeignLiveState(nextTypeId: number) {
  const nextOwner = liveOwnerKey(currentProjectKey.value, nextTypeId)
  const nextStore = liveScreenStore(types.value.find((t) => t.id === nextTypeId)?.kind)

  // The server's retained snapshot follows the measurement on screen whatever kind it is, and that
  // breadth is the point: a sweep selected between two FFT measurements writes that one snapshot
  // too, so leaving the owner behind while it ran would hand the first measurement the sweep's last
  // point. See SpectrumPipeline.SwitchRetentionOwner.
  const retention =
    nextOwner === liveOwnerNow.value
      ? Promise.resolve(null)
      : api.setSpectrumRetentionOwner(nextOwner).catch(() => null)

  // The live FFT display is swapped rather than discarded, and only on arrival at a screen that
  // draws it -- see swapFftDisplay.
  if (nextStore === 'fft') {
    const adopted = swapFftDisplay(nextOwner)
    const answer = await retention
    // A display nothing owned is adopted rather than cleared (a fresh page, where the snapshot the
    // server sends on connect belongs to whichever measurement was open before the reload) -- but
    // only by the measurement that snapshot is actually *of*. For any other, the server has just
    // handed over an empty slot, and the trace on screen is one whose Save would rightly refuse
    // it. Only this branch, and only on the answer: the swap path above has already put the
    // arriving measurement's own display back.
    if (!adopted && answer !== null && !answer.hasCapture) {
      restoreFftDisplay(null)
      requestChartResetPeakHold()
      spectrogramChart.value?.clearHistory()
    }
    return
  }

  // The two sweep screens are parked rather than discarded, the way the FFT display is -- except
  // that the points live on the *server* (the runner owns them, and Save sweep result reads them
  // there), so the park is the server's too. One call switches both sweep runners and answers with
  // both statuses: see ThdSweepRunner.SwitchOwner, and RunParking for the reasoning. Posted on
  // arrival at a sweep screen only, because nothing but a sweep writes those runners.
  if (nextStore === 'sweep' || nextStore === 'imdSweep') {
    const [, owned] = await Promise.all([retention, api.setSweepOwner(nextOwner).catch(() => null)])
    // A failure leaves whatever the runners hold on screen and the owner where it was -- the same
    // trade selectType makes about this whole function. Re-read rather than trusted blindly only
    // when the call itself failed; the answer is the status both stores would have fetched.
    if (owned) {
      applySweepStatus(owned.thd)
      imdSweep.apply(owned.imd)
    } else {
      await Promise.all([refreshSweep().catch(() => undefined), imdSweep.refresh().catch(() => undefined)])
    }
    // Nothing left for foreignLiveStores to discard here, and the owner map is what tells the
    // *next* switch that these stores are spoken for -- which the server now tracks itself.
    liveOwners.value = releaseLive(liveOwners.value, ['sweep', 'imdSweep'])
    return
  }

  // Every other runner is parked exactly the same way, by the same reasoning and against the same
  // six rules -- see RunParking. The six were still being *cleared* here until 2026-10-17, which is
  // the sweep report's own bug in six more places: measure a frequency response, select another
  // frequency-response measurement, come back, and the curves were gone. Each screen switches its
  // own runner and no other, because nothing but that screen writes it.
  const parked = PARKED_LIVE_STORES[nextStore]
  if (parked) {
    const [, switched] = await Promise.all([
      retention,
      parked.switch(nextOwner).then(() => true).catch(() => false),
    ])
    // A failure leaves whatever the runner holds on screen and the owner where it was -- the same
    // trade the sweep branch above makes, and the same one selectType makes about this whole
    // function. Re-read only then: a switch that went through has already applied the status it
    // answered with, so re-reading would be a second round trip for a figure in hand.
    if (!switched) await parked.reread().catch(() => undefined)
    // Nothing left for foreignLiveStores to discard, and the owner map is what tells the *next*
    // switch that this store is spoken for -- which the server now tracks itself.
    liveOwners.value = releaseLive(liveOwners.value, [nextStore])
    return
  }

  // The fallback, and nothing reaches it today: every store a measurement kind can arrive at is
  // either swapped (fft), parked by the sweep call, or parked by the table below. That is what
  // `PARKED_LIVE_STORES` being Partial is for -- a store added later with no park of its own gets
  // this, the old behaviour, rather than silently showing another measurement's run.
  const stale = foreignLiveStores(liveOwners.value, nextOwner, [nextStore])
  if (stale.length === 0) {
    await retention
    return
  }

  // Released first: a clear that fails (a runner still unwinding answers 409) must not leave the
  // owner behind for the next switch to try again on state it has already reported as wrong.
  liveOwners.value = releaseLive(liveOwners.value, stale)

  await Promise.all([retention, ...stale.map((store) => discardLiveStore(store).catch(() => undefined))])
}

/**
 * The six runners that park per measurement on arrival at their own screen: how to hand each one
 * the arriving owner, and how to re-read it if that call failed. The switch applies the status it
 * answers with itself, inside the store, the way `clear` and `cancel` already do there.
 *
 * <p>A table rather than six branches, so the set is one thing to read against `LiveStore` and a
 * screen cannot be wired to another screen's runner. `fft`, `sweep` and `imdSweep` are deliberately
 * absent and handled above — the FFT display is swapped client-side, and the two sweep runners
 * share one endpoint because they share one screen. A store missing from here is still *cleared*
 * on a switch, which is what every one of these did before 2026-10-17.</p>
 */
const PARKED_LIVE_STORES: Partial<
  Record<LiveStore, { switch: (owner: string | null) => Promise<void>; reread: () => Promise<void> }>
> = {
  chirp: {
    switch: (owner) => switchResponseOwner('Chirp', owner),
    reread: () => refreshResponseTarget('Chirp'),
  },
  stepped: {
    switch: (owner) => switchResponseOwner('Stepped', owner),
    reread: () => refreshResponseTarget('Stepped'),
  },
  crosstalk: {
    switch: (owner) => switchResponseOwner('Crosstalk', owner),
    reread: () => refreshResponseTarget('Crosstalk'),
  },
  impedance: { switch: switchImpedanceOwner, reread: refreshImpedance },
  impulse: { switch: switchImpulseOwner, reread: refreshImpulse },
  outputImpedance: { switch: switchOutputImpedanceOwner, reread: refreshOutputImpedance },
  potTracking: { switch: switchPotTrackingOwner, reread: refreshPotTracking },
  monitor: { switch: switchMonitorOwner, reread: refreshMonitor },
  inputNoise: { switch: switchInputNoiseOwner, reread: refreshInputNoise },
  cmrr: { switch: switchCmrrOwner, reread: refreshCmrr },
  wowFlutter: { switch: switchWowFlutterOwner, reread: refreshWowFlutter },
  scope: { switch: switchOscilloscopeOwner, reread: refreshOscilloscope },
}

/**
 * Every measurement's own live FFT display, by owner key — the spectrum, the meters, the harmonics,
 * the oscilloscope and the IMD/multitone tables as {@link captureFftDisplay} takes them.
 *
 * <p>Bounded by how many FFT measurements have been looked at, at roughly 50 kB each (the drawn
 * ~1600 columns per channel plus two 2048-sample scope tails), so unlike the server's own parked
 * snapshots — which are the whole full-resolution record and are capped for it — this needs no cap.
 * It does not survive a reload, which is deliberate and the same reason `liveOwners` does not: the
 * runs belong to the server, and on a fresh page an unowned display is adopted as it always was.</p>
 */
const fftDisplays = new Map<string, FftDisplayState>()

/**
 * Hands the live FFT display over to `nextOwner`: what is on screen is kept under the measurement
 * it belongs to, and whatever that one had kept is put back.
 *
 * <p>Until 2026-10-16 this was a discard, and with two FFT measurements in a project that meant the
 * first one's trace, tiles and harmonics were gone the moment the second was selected — reported as
 * "the last measured data disappears when switching back and forth". A discard was right about one
 * thing and that part is kept: the two must not show each other's capture, which is also why the
 * <i>server's</i> snapshot is parked with it (the retention-owner call above) rather than left
 * pointing at whichever measurement ran last. Save therefore writes the capture on screen, which is
 * the whole reason a restored display is allowed to be there.</p>
 *
 * <p>Three things it deliberately does not do. It does not touch the display when nothing owns it
 * (a reload mid-run, where the server has just re-sent its snapshot to a fresh page): an unowned
 * display is adopted, exactly as `foreignLiveStores` has it. It does not keep the <b>peak-hold maps
 * or the spectrogram's rows</b> — those are histories of a continuous display rather than of a
 * capture, no frame can re-derive them, and the weighting/unit watcher already discards them for
 * the same reason. And it is only reached on arrival at a screen that <i>draws</i> the display, so
 * glancing at a sweep's settings and coming back leaves an FFT capture, peak-hold and all, exactly
 * where it was.</p>
 */
/** True when the display on screen was swapped for the arriving measurement's own, false when it was adopted as it stood. */
function swapFftDisplay(nextOwner: string | null): boolean {
  const held = liveOwners.value.fft ?? null
  if (held === nextOwner) return true
  if (held === null) {
    liveOwners.value = claimLive(liveOwners.value, null, nextOwner)
    return false
  }

  fftDisplays.set(held, captureFftDisplay())
  restoreFftDisplay(nextOwner === null ? null : fftDisplays.get(nextOwner) ?? null)
  requestChartResetPeakHold()
  spectrogramChart.value?.clearHistory()
  // Not reset here: this runs *before* the selection moves, so the panel still holds the window
  // being left and resetting to it would pin the chart there. See `fftViewNeedsReset`.
  fftViewNeedsReset = true
  liveOwners.value =
    nextOwner === null ? releaseLive(liveOwners.value, ['fft']) : claimLive(liveOwners.value, null, nextOwner)
  return true
}

/**
 * Throws one live store away. The fallback path of `discardForeignLiveState` above, which no store
 * reaches today — every one of them is swapped or parked instead. Kept whole because `LiveStore`
 * is exhaustive here: a store added later with no park gets this rather than falling through.
 */
function discardLiveStore(store: LiveStore): Promise<unknown> {
  switch (store) {
    case 'fft':
      // The FFT display is swapped rather than discarded (see swapFftDisplay).
      restoreFftDisplay(null)
      requestChartResetPeakHold()
      spectrogramChart.value?.clearHistory()
      return api.clearSpectrum()
    case 'sweep':
      return clearSweepRun()
    case 'imdSweep':
      return imdSweep.clear()
    case 'chirp':
      return clearResponseTarget('Chirp')
    case 'stepped':
      return clearResponseTarget('Stepped')
    case 'crosstalk':
      return clearResponseTarget('Crosstalk')
    case 'impedance':
      return clearImpedanceRun()
    case 'impulse':
      return clearImpulse()
    case 'outputImpedance':
      return clearOutputImpedanceRun()
    case 'potTracking':
      return clearPotTrackingRun()
    case 'monitor':
      return clearMonitorRun()
    case 'inputNoise':
      return clearInputNoiseRun()
    case 'cmrr':
      return clearCmrrRun()
    case 'wowFlutter':
      return clearWowFlutterRun()
    case 'scope':
      return api.clearOscilloscope()
  }
}

setLiveStateReset(discardForeignLiveState)

// The FFT settings/Generator panels' current on-screen values, whether or not they've ever reached
// the device — same values runMeasurement uses to gather what Run would send, just packaged for a
// measurement-type save (params_json) instead of pushed live. Undefined when nothing's loaded yet,
// in which case the server falls back to whatever the device last actually did. inputRangeDbv/
// autoRangeEnabled are no longer user-staged values — auto-ranging is always on (see
// runFromCurrentSettings), so 0/true are just the placeholder Run itself uses.
function buildStagedConfig(): StagedMeasurementConfig | undefined {
  const sampleRateHz = spectrumConfigPanel.value?.getSampleRateHz()
  const generator = generatorPanel.value?.buildRequest()
  if (sampleRateHz === undefined || !generator) return undefined
  return {
    sampleRateHz,
    channelCount: ranges.value?.maxChannelCount ?? 2,
    inputRangeDbv: 0,
    autoRangeEnabled: true,
    generatorLeft: generator.left,
    generatorRight: generator.right,
    snapToBin: generator.snapToBin,
    selectedMetrics: selectedMetrics.value,
    scopePeriods: scopePeriods.value,
    chartYTopDbv: chartYTop.value,
    chartYBottomDbv: chartYBottom.value,
    chartXFromHz: chartXFrom.value,
    chartXToHz: chartXTo.value,
    chartThickLines: chartThickLines.value,
    chartShowDataPoints: chartShowDataPoints.value,
    chartShowMinMax: chartShowMinMax.value,
    chartShowPeakHold: chartShowPeakHold.value,
    chartShowMean: chartShowMean.value,
    chartShowFftTrace: chartShowFftTrace.value,
    chartShowHarmonicMarkers: chartShowHarmonicMarkers.value,
    chartHarmonicMarkerUnit: chartHarmonicMarkerUnit.value,
    chartAnnotations: liveAnnotations.value,
    chartLineStyles: lineStyleOverrides.value,
    // The Generator panel's Load field. Shared with every sweep panel (useLoadOhms), but stored
    // per measurement like every other setting on screen -- until 2026-10-16 the FFT screen was
    // the one screen that read it and never wrote it, so the figure a measurement's power tiles
    // divided by was whichever sweep had last been opened, and editing it dirtied nothing.
    loadOhms: loadOhms.value,
    chartAutofitOnDone: chartAutofitOnDone.value,
    chartShowSpectrogram: chartShowSpectrogram.value,
    chartShowOscilloscope: chartShowOscilloscope.value,
    chartShowHarmonics: chartShowHarmonics.value,
    chartShowOtherPeaks: chartShowOtherPeaks.value,
    chartShowRipple: chartShowRipple.value,
    chartRippleSupplyChannel: chartRippleSupplyChannel.value,
    chartRippleDivider: chartRippleDivider.value,
    chartShowDynamicRange: chartShowDynamicRange.value,
    chartShowMeters: chartShowMeters.value,
    chartMeters: chartLevelMeterSettings.value,
    chartShowGoniometer: chartShowGoniometer.value,
    chartGoniometer: chartGoniometerSettings.value,
    chartDynamicRangeFullScaleDbv: chartDynamicRangeFullScaleDbv.value,
    // How the harmonics and other-peaks tables are sorted -- display only, like the toggles above.
    chartHarmonicsSort: chartStoredHarmonicsSort(),
    chartHarmonicsUnit: chartHarmonicsUnit.value,
    chartOtherPeaksSort: chartStoredOtherPeaksSort(),
    imdPreset: stimulusImd.preset,
    imdMethod: stimulusImd.method,
    imdMaxOrder: stimulusImd.maxOrder,
    // The mode and, under it, the pinned pair. The server prefers the live pipeline spec for the
    // four figures it holds — that is what was measured — and falls back to these, which is what
    // keeps a measurement saved with no spec in force (Auto over a stimulus that is not two sine
    // tones) from coming back with its template and its pair forgotten.
    imdAnalysisMode: stimulusImd.mode,
    imdToneLowHz: stimulusImd.toneLowHz,
    imdToneHighHz: stimulusImd.toneHighHz,
    imdMaxProductFreqHz: stimulusImd.maxProductFreqHz,
    dutGainDb: chartDutGainDb.value,
    chartUnit: chartSpectrumUnit.value,
    chartShowWeightingCurve: chartShowWeightingCurve.value,
    generatorLevelUnit: stimulusLevelUnit.value,
    // The level mode, the active pair and the per-mode memory. On this screen the mode is
    // provenance -- what the device plays is always plain dBV -- so these say what Set level was
    // aiming at, which a stimulus in dBV alone cannot.
    levelMode: stimulusLevelMode.mode,
    levelValue: activeLevel(stimulusLevelMode).value,
    levelUnit: activeLevel(stimulusLevelMode).unit,
    levelByMode: levelByModeOf(stimulusLevelMode),
    settledStimulusLevelDbv: stimulusLevelProbe.stimulusLevelDbv,
    settledMeasuredDbv: stimulusLevelProbe.measuredDbv,
    settledLevelReading: stimulusLevelProbe.reading,
  }
}

/**
 * A sweep type's settings are the sweep panel's own form — the server cannot snapshot them the way
 * it snapshots the live pipeline for an FFT type, because nothing about a configured sweep is live
 * device state. So the sweep screen sends its params_json explicitly; every other kind keeps
 * omitting it and lets the server build one. See ProjectsEndpoints' PUT handler.
 *
 * The chart display preferences above (sweepUnit, sweepShow*, axis bounds) live in App.vue rather
 * than SweepConfigPanel's form, so they are merged into that panel's JSON here rather than passed
 * into it — round-tripping through parse/stringify is simpler than threading nineteen more props
 * through a component whose own job is the run configuration, not the chart.
 */

// Impulse-response screen. Its own state rather than a variant of the response screen's: it shares
// the chirp and the gated magnitude/phase curves, but the impulse itself, the gate and the harmonic
// curves have no counterpart there, and the two run through different endpoints.
const impulseConfigPanel = ref<InstanceType<typeof ImpulseResponseConfigPanel> | null>(null)
const impulseDisplayPanel = ref<InstanceType<typeof ImpulseResponseDisplayPanel> | null>(null)
const IMPULSE_DRAWER_TABS = impulseDrawerTabs()
/** The chart card's status strip: which record, and how long is left. */
const impulseRunDetail = computed(() => {
  const n = impulseAverageCount.value
  const parts: string[] = []
  const record = n > 0 ? `Record ${Math.min(Math.max(impulseAveragesTaken.value, 1), n)} of ${n}` : impulseStatusDetail.value
  if (record) parts.push(record)
  if (impulseRemainingLabel.value) parts.push(impulseRemainingLabel.value)
  return parts.length ? parts.join(' · ') : null
})
/** Its right-hand figures: the bin, the generator, and what the gate resolves. */
const impulseRunSettings = computed(() => {
  const parts: string[] = []
  if (impulseBinHz.value) parts.push(`${impulseBinHz.value.toFixed(2)} Hz/bin`)
  if (Number.isFinite(impulseGeneratorAmpDbv.value) && impulseTraces.value.length) parts.push(`gen ${impulseGeneratorAmpDbv.value.toFixed(2)} dBV`)
  if (impulseGateResolutionHz.value > 0 && impulseTraces.value.length) parts.push(`resolved above ${impulseGateResolutionHz.value.toFixed(0)} Hz`)
  return parts.length ? parts.join(' · ') : null
})
/** Whether the live run draws on the view on screen, which is what the overlays' dash rule counts. */
const impulseLiveDrawn = computed(() => {
  if (impulseView.value === 'Impulse') return impulseTrace.value !== null
  if (impulseView.value === 'Response') return impulseTraces.value.length > 0
  if (impulseView.value === 'Harmonics') return impulseHarmonics.value.length > 0
  if (impulseView.value === 'Step') return impulseStepResults.value.has('live')
  if (impulseView.value === 'EnergyDecay') return impulseEnergyResults.value.has('live')
  return false
})
/** What History's swatch needs on the four curve views, which tell a stored run by its dash. */
const impulseHistoryRuns = computed(() => {
  const view = impulseView.value
  if (view !== 'Impulse' && view !== 'Harmonics' && view !== 'Step' && view !== 'EnergyDecay') return null
  return {
    drawn: impulseDrawnOverlays.value,
    liveDrawn: impulseLiveDrawn.value,
    quantityRole: view === 'Harmonics' ? 'impulse.h2' : 'impulse.trace',
  }
})
/** The stored results the view on screen draws as curves, in its chart's order; none on a decay surface. */
const impulseDrawnOverlays = computed(() => {
  if (impulseView.value === 'Impulse') return visibleImpulseOverlays.value
  if (impulseView.value === 'Response') return visibleImpulseResponseOverlays.value
  if (impulseView.value === 'Harmonics') return visibleHarmonicOverlays.value
  // Every checked impulse result: each gets its own analysis and its own dash.
  if (impulseView.value === 'Step' || impulseView.value === 'EnergyDecay') return visibleImpulseOverlays.value
  return []
})

/**
 * The step response and the energy decay as the chart draws them: one curve per run on screen, the
 * live run first (measurements/decaySubjects.ts), each History item in the dash its chip shows.
 * Only the first carries the min/max band and, on the decay, the fitted line — two bands or four
 * fits over each other are mud.
 */
const impulseEnergyBandHz = ref<number | null>(null)
const impulseAnalysisCurves = computed<AnalysisCurve[]>(() => {
  const view = impulseView.value
  if (view !== 'Step' && view !== 'EnergyDecay') return []
  const live = impulseLiveDrawn.value
  const curves: AnalysisCurve[] = []
  for (const subject of impulseDecaySubjects.value) {
    // A stored run's dash is `impulse.run.N` (or its own), [] being solid; the live run's is the
    // trace's own, which the chart applies where this is absent.
    const dash =
      subject.measurementId === null
        ? undefined
        : (familyRunDash(
            'impulse',
            impulseDrawnOverlays.value,
            subject.measurementId,
            live,
            'impulse.trace',
            lineStyleSettings.value,
            lineStyleOverrides.value,
          ) ?? [])
    if (view === 'Step') {
      const step = impulseStepResults.value.get(subject.key)
      if (!step) continue
      curves.push({
        key: subject.key,
        label: subject.label,
        timeS: step.timeS,
        values: step.maxValue,
        minValues: curves.length === 0 ? step.minValue : undefined,
        dash,
      })
    } else {
      const band = energyBand(impulseEnergyResults.value.get(subject.key), impulseEnergyBandHz.value)
      if (!band || band.timeS.length === 0) continue
      curves.push({ key: subject.key, label: subject.label, timeS: band.timeS, values: band.levelDb, dash })
    }
  }
  return curves
})
/** The primary run's T30 (or T20 where there is none) over its decay. */
const impulseAnalysisLines = computed<AnalysisLine[]>(() => {
  if (impulseView.value !== 'EnergyDecay') return []
  const first = impulseDecaySubjects.value[0]
  const band = first ? energyBand(impulseEnergyResults.value.get(first.key), impulseEnergyBandHz.value) : null
  const fit = band?.t30 ?? band?.t20 ?? null
  const line = fitLine(fit)
  return line ? [{ key: 'fit', label: band?.t30 ? 'T30 fit' : 'T20 fit', x: line.x, y: line.y }] : []
})
/** The primary run's step or decay — what the card's chips and the Acoustics tab read. */
const impulsePrimaryStep = computed(() => {
  const first = impulseDecaySubjects.value[0]
  return first ? (impulseStepResults.value.get(first.key) ?? null) : null
})
const impulsePrimaryEnergy = computed(() => {
  const first = impulseDecaySubjects.value[0]
  return first ? (impulseEnergyResults.value.get(first.key) ?? null) : null
})
const impulseAnalysisChips = computed(() =>
  impulseView.value === 'Step' || impulseView.value === 'EnergyDecay'
    ? analysisChips(impulseView.value, impulsePrimaryStep.value, impulsePrimaryEnergy.value, impulseEnergyBandHz.value)
    : [],
)
const impulseEnergyOctavesHz = computed(() =>
  (impulsePrimaryEnergy.value?.octaves ?? []).map((o) => o.centreHz).filter((hz): hz is number => hz !== null),
)

/**
 * The Annotations tab: the notes of whichever view is on screen, `impulseView` being the annotation
 * view id. Empty under the two decay surfaces, which carry no notes, and the tab then says so.
 */
const impulseAnnotationTable = computed<AnnotationTableView[]>(() => {
  const labels: Partial<Record<string, string>> = {
    Impulse: 'Impulse response',
    Response: 'Gated response',
    Harmonics: 'Harmonics',
    Step: 'Step response',
    EnergyDecay: 'Energy decay',
  }
  const label = labels[impulseView.value]
  return label ? [{ view: impulseView.value, label, styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the chart to place it.' }] : []
})
const loopbackDialogOpen = ref(false)

const impulseView = ref<import('./api/client').ImpulseView>('Impulse')
const impulseNormalised = ref(false)
const impulseShowPhase = ref(false)
const impulseShowCoherence = ref(false)
const impulseThickLines = ref(true)
const impulseShowDataPoints = ref(false)
/**
 * Which harmonic orders the Harmonics view draws. Replaced rather than mutated — the dirty watcher
 * below compares by identity, and measurements/harmonicOrders.ts is where the editing lives.
 */
const impulseHarmonicOrders = ref<number[]>(allHarmonicOrders())
/**
 * A level window per view, not one shared pair. The three views read completely different
 * quantities — dB below the impulse's own peak, gain in dB, and distortion in dBc — so a single
 * window means switching view lands on a range that belongs to the previous one. The gated response
 * defaults to -120 dB because that is where a response's noise floor lives, and the harmonics to the
 * same, because on a clean DUT every curve sits below -80 dBc and a -60 dB floor shows an empty plot.
 */
type ImpulseLevelView = 'Impulse' | 'Response' | 'Harmonics'

const impulseYWindows = reactive<Record<ImpulseLevelView, { top: number; bottom: number }>>({
  Impulse: { top: 0, bottom: -60 },
  Response: { top: 0, bottom: -120 },
  Harmonics: { top: 0, bottom: -120 },
})

/**
 * Which window the level fields edit. The two decay views have none — 0 dB there is fixed by the
 * surface's own normalisation and the only setting is how far below it to reach — so they fall back
 * to the impulse view's rather than indexing a record that has no key for them.
 */
const impulseLevelView = computed<ImpulseLevelView>(() =>
  impulseView.value === 'Csd' || impulseView.value === 'BurstDecay' || impulseView.value === 'Step' || impulseView.value === 'EnergyDecay'
    ? 'Impulse'
    : impulseView.value,
)
const impulseYTopDb = computed({
  get: () => impulseYWindows[impulseLevelView.value].top,
  set: (value: number) => {
    impulseYWindows[impulseLevelView.value].top = value
  },
})
const impulseYBottomDb = computed({
  get: () => impulseYWindows[impulseLevelView.value].bottom,
  set: (value: number) => {
    impulseYWindows[impulseLevelView.value].bottom = value
  },
})
const impulsePhaseTopDeg = ref(180)
const impulsePhaseBottomDeg = ref(-180)
const impulseDelayView = ref<import('./api/client').ResponseDelayView>(DEFAULT_IMPULSE_DISPLAY.delayView)
const impulseDelayTopUs = ref(DEFAULT_IMPULSE_DISPLAY.delayTopUs)
const impulseDelayBottomUs = ref(DEFAULT_IMPULSE_DISPLAY.delayBottomUs)
const impulseTimeFromMs = ref(-1)
const impulseTimeToMs = ref(20)
// The decay charts' own frequency window, and the one place it starts from — kept in step with
// DEFAULT_IMPULSE_DISPLAY, which is what a stored measurement falls back to.
const impulseFreqFromHz = ref(DEFAULT_IMPULSE_DISPLAY.freqFromHz)
const impulseFreqToHz = ref(DEFAULT_IMPULSE_DISPLAY.freqToHz)
// The decay views' own top of band — see DECAY_BAND_EDGE_FRACTION, which is why it is not the one
// above. `applyStoredImpulseDisplay` re-derives it from the measurement's own span.
const impulseDecayFreqToHz = ref(DEFAULT_IMPULSE_DISPLAY.decayFreqToHz)

// The two decay surfaces. How they are drawn is shared between them; what is analysed is not.
const impulseDecayMode = ref<import('./api/client').DecayChartMode>(DEFAULT_IMPULSE_DISPLAY.decayMode)
const impulseDecayPalette = ref<import('./api/client').DecayPalette>(DEFAULT_IMPULSE_DISPLAY.decayPalette)
const impulseDecayColoredCurves = ref(DEFAULT_IMPULSE_DISPLAY.decayColoredCurves)
const impulseDecayFilled = ref(DEFAULT_IMPULSE_DISPLAY.decayFilled)
const impulseDecayMeshFrequency = ref(DEFAULT_IMPULSE_DISPLAY.decayMeshFrequency)
const impulseDecayMeshTime = ref(DEFAULT_IMPULSE_DISPLAY.decayMeshTime)
const impulseDecayRotationDeg = ref(DEFAULT_IMPULSE_DISPLAY.decayRotationDeg)
const impulseDecayDepthPercent = ref(DEFAULT_IMPULSE_DISPLAY.decayDepthPercent)
const impulseDecayMoveX = ref(DEFAULT_IMPULSE_DISPLAY.decayMoveX)
const impulseDecayMoveY = ref(DEFAULT_IMPULSE_DISPLAY.decayMoveY)
const impulseDecayMagnification = ref(DEFAULT_IMPULSE_DISPLAY.decayMagnification)
const impulseDecayExplodeZ = ref(DEFAULT_IMPULSE_DISPLAY.decayExplodeZ)
const impulseDecayRangeDb = ref(DEFAULT_IMPULSE_DISPLAY.decayRangeDb)

const initialCsd = DEFAULT_CSD_ANALYSIS
const impulseCsdFftLength = ref(initialCsd.fftLength)
const impulseCsdSpanMs = ref(initialCsd.spanMs)
const impulseCsdSlices = ref(initialCsd.slices)
const impulseCsdStartBeforePeakMs = ref(initialCsd.startBeforePeakMs)
const impulseCsdWindowMode = ref<import('./api/client').CsdWindowModeName>(initialCsd.windowMode)
const impulseCsdRiseTimeMs = ref(initialCsd.riseTimeMs)

const impulseBurstMaxPeriods = ref(DEFAULT_IMPULSE_DISPLAY.burstMaxPeriods)
const impulseBurstPointsPerPeriod = ref(DEFAULT_IMPULSE_DISPLAY.burstPointsPerPeriod)

/**
 * The lowest frequency the deepest slice can still answer for — where the burst decay's curves stop
 * short at the left. It is not a setting and not a defect: thirty periods of 50 Hz is 600 ms, and the
 * sweep gate does not hold that much. Stated under the chart the way the CSD's transform limit is,
 * because a curve that stops in mid-air with nothing said about it reads as a drawing fault. Zero
 * when every curve reaches the bottom of the band, in which case there is nothing to say.
 */
const impulseBurstFullDepthHz = computed(() => {
  const surface = impulseBurstSurface.value
  if (!surface || surface.slices.length === 0) return 0

  const deepest = surface.slices[surface.slices.length - 1]
  return deepest.firstValidColumn > 0 ? surface.freqHz[deepest.firstValidColumn] : 0
})
const impulseBurstResolution = ref<import('./api/client').BurstDecayResolutionName>(DEFAULT_IMPULSE_DISPLAY.burstResolution)

// The CSD defaults used to follow the measurement's sample rate from here, re-deriving them on a
// rate change unless the user had touched them. They are ARTA's four numbers now, written down
// rather than computed (see DEFAULT_CSD_ANALYSIS), so there is nothing left for a rate change to
// re-derive — and a watcher whose two sides are the same constant is worse than none.

let impulseDisplayRestoring = false

/** Restores an impulse-response type's stored chart state. Every field is optional and guarded. */
/** The impulse screen's display state as the refs above hold it — what a live report renders its charts with. */
function currentImpulseDisplay(): ImpulseDisplay {
  return {
    // The one display field that is not a ref of this screen's own: annotations live in the shared
    // useAnnotations singleton, because a measurement keeps one list across all of its charts. Here
    // so a note placed or edited marks the measurement dirty like every other display change, and so
    // a live report renders the chart with what is on it.
    annotations: liveAnnotations.value,
    normalised: impulseNormalised.value,
    thickLines: impulseThickLines.value,
    showDataPoints: impulseShowDataPoints.value,
    timeFromMs: impulseTimeFromMs.value,
    timeToMs: impulseTimeToMs.value,
    yTopDb: impulseYWindows.Impulse.top,
    yBottomDb: impulseYWindows.Impulse.bottom,
    showPhase: impulseShowPhase.value,
    showCoherence: impulseShowCoherence.value,
    responseYTopDb: impulseYWindows.Response.top,
    responseYBottomDb: impulseYWindows.Response.bottom,
    harmonicsYTopDb: impulseYWindows.Harmonics.top,
    harmonicsYBottomDb: impulseYWindows.Harmonics.bottom,
    harmonicOrders: impulseHarmonicOrders.value,
    phaseTopDeg: impulsePhaseTopDeg.value,
    phaseBottomDeg: impulsePhaseBottomDeg.value,
    delayView: impulseDelayView.value,
    delayTopUs: impulseDelayTopUs.value,
    delayBottomUs: impulseDelayBottomUs.value,
    freqFromHz: impulseFreqFromHz.value,
    freqToHz: impulseFreqToHz.value,
    decayFreqToHz: impulseDecayFreqToHz.value,
    decayMode: impulseDecayMode.value,
    decayPalette: impulseDecayPalette.value,
    decayColoredCurves: impulseDecayColoredCurves.value,
    decayFilled: impulseDecayFilled.value,
    decayMeshFrequency: impulseDecayMeshFrequency.value,
    decayMeshTime: impulseDecayMeshTime.value,
    decayRotationDeg: impulseDecayRotationDeg.value,
    decayDepthPercent: impulseDecayDepthPercent.value,
    decayMoveX: impulseDecayMoveX.value,
    decayMoveY: impulseDecayMoveY.value,
    decayMagnification: impulseDecayMagnification.value,
    decayExplodeZ: impulseDecayExplodeZ.value,
    decayRangeDb: impulseDecayRangeDb.value,
    csd: {
      fftLength: impulseCsdFftLength.value,
      spanMs: impulseCsdSpanMs.value,
      slices: impulseCsdSlices.value,
      windowMode: impulseCsdWindowMode.value,
      riseTimeMs: impulseCsdRiseTimeMs.value,
      startBeforePeakMs: impulseCsdStartBeforePeakMs.value,
    },
    burstMaxPeriods: impulseBurstMaxPeriods.value,
    burstPointsPerPeriod: impulseBurstPointsPerPeriod.value,
    burstResolution: impulseBurstResolution.value,
  }
}

function applyStoredImpulseDisplay(paramsJson: string) {
  type StoredDisplay = Partial<import('./api/client').ImpulseResponseParameters>

  let stored: StoredDisplay
  try {
    stored = JSON.parse(paramsJson) as StoredDisplay
  } catch {
    return
  }

  impulseDisplayRestoring = true
  // The impulse chart's own fields go through the shared restore (measurements/impulseDisplay.ts),
  // which the PDF report also uses to render a stored impulse — so a type restores the same on
  // screen and on paper. The other views' state follows below.
  const display = impulseDisplayFromParams(paramsJson)
  // The notes come back with the rest of the display state, and are applied even when the
  // list is empty -- a measurement that has never carried one must not be left showing the
  // previous measurement's, which is what every other field here deliberately does.
  applyLoadedAnnotations(display.annotations)
  impulseNormalised.value = display.normalised
  impulseThickLines.value = display.thickLines
  impulseShowDataPoints.value = display.showDataPoints
  impulseTimeFromMs.value = display.timeFromMs
  impulseTimeToMs.value = display.timeToMs
  impulseYWindows.Impulse.top = display.yTopDb
  impulseYWindows.Impulse.bottom = display.yBottomDb
  impulseShowPhase.value = display.showPhase
  impulseShowCoherence.value = display.showCoherence
  impulseYWindows.Response.top = display.responseYTopDb
  impulseYWindows.Response.bottom = display.responseYBottomDb
  impulseYWindows.Harmonics.top = display.harmonicsYTopDb
  impulseYWindows.Harmonics.bottom = display.harmonicsYBottomDb
  impulseHarmonicOrders.value = display.harmonicOrders
  impulsePhaseTopDeg.value = display.phaseTopDeg
  impulsePhaseBottomDeg.value = display.phaseBottomDeg
  impulseDelayView.value = display.delayView
  impulseDelayTopUs.value = display.delayTopUs
  impulseDelayBottomUs.value = display.delayBottomUs
  impulseFreqFromHz.value = display.freqFromHz
  impulseFreqToHz.value = display.freqToHz
  impulseDecayFreqToHz.value = display.decayFreqToHz
  impulseDecayMode.value = display.decayMode
  impulseDecayPalette.value = display.decayPalette
  impulseDecayColoredCurves.value = display.decayColoredCurves
  impulseDecayFilled.value = display.decayFilled
  impulseDecayMeshFrequency.value = display.decayMeshFrequency
  impulseDecayMeshTime.value = display.decayMeshTime
  impulseDecayRotationDeg.value = display.decayRotationDeg
  impulseDecayDepthPercent.value = display.decayDepthPercent
  impulseDecayMoveX.value = display.decayMoveX
  impulseDecayMoveY.value = display.decayMoveY
  impulseDecayMagnification.value = display.decayMagnification
  impulseDecayExplodeZ.value = display.decayExplodeZ
  impulseDecayRangeDb.value = display.decayRangeDb
  impulseCsdFftLength.value = display.csd.fftLength
  impulseCsdSpanMs.value = display.csd.spanMs
  impulseCsdSlices.value = display.csd.slices
  impulseCsdStartBeforePeakMs.value = display.csd.startBeforePeakMs
  impulseCsdWindowMode.value = display.csd.windowMode
  impulseCsdRiseTimeMs.value = display.csd.riseTimeMs
  impulseBurstMaxPeriods.value = display.burstMaxPeriods
  impulseBurstPointsPerPeriod.value = display.burstPointsPerPeriod
  impulseBurstResolution.value = display.burstResolution
  impulseView.value = stored.chartView ?? 'Impulse'

  void nextTick(() => {
    impulseDisplayRestoring = false
  })
}

// Kind-gated for the same reason the response watcher is: another kind's params_json parses fine,
// and reading chart fields out of it would apply a different screen's state to this one.
watch(
  () => (isImpulseResponse.value ? currentType.value?.paramsJson : undefined),
  (paramsJson) => {
    if (paramsJson) applyStoredImpulseDisplay(paramsJson)
  },
  { immediate: true },
)

watch(
  [
    impulseView, impulseNormalised, impulseShowPhase, impulseShowCoherence, impulseThickLines,
    impulseShowDataPoints, impulseHarmonicOrders, impulseYWindows, impulseTimeFromMs, impulseTimeToMs,
    impulseFreqFromHz, impulseFreqToHz, impulseDecayFreqToHz, impulsePhaseTopDeg, impulsePhaseBottomDeg,
    impulseDelayView, impulseDelayTopUs, impulseDelayBottomUs,
    impulseDecayMode, impulseDecayPalette, impulseDecayColoredCurves, impulseDecayFilled,
    impulseDecayMeshFrequency, impulseDecayMeshTime,
    impulseDecayRotationDeg, impulseDecayDepthPercent, impulseDecayRangeDb,
    impulseDecayMoveX, impulseDecayMoveY, impulseDecayMagnification,
    impulseDecayExplodeZ,
    impulseCsdFftLength, impulseCsdSpanMs, impulseCsdSlices, impulseCsdStartBeforePeakMs, impulseCsdWindowMode,
    impulseCsdRiseTimeMs, impulseBurstMaxPeriods, impulseBurstPointsPerPeriod, impulseBurstResolution,
  ],
  () => {
    if (!impulseDisplayRestoring && isImpulseResponse.value) markDirty()
  },
  { deep: true },
)

/**
 * Recomputes whichever decay surface is on screen, debounced.
 *
 * <p>Debounced because every setting is a number field: typing "40" into Max periods passes through
 * 4, and a burst decay is tens of thousands of taps per analysis frequency. The composable also
 * keeps a request token, so what ends up on screen is whichever analysis was asked for last rather
 * than whichever finished last.</p>
 *
 * <p>Nothing here re-measures. That is the point of the two views: the record is already captured
 * and every one of these settings is a different question put to it.</p>
 */
/**
 * Which runs the decay views draw, in the order they are stacked.
 *
 * <p>A decay surface is a heatmap: it cannot overlay, so comparing runs means a chart each
 * (asked for 2026-10-26). The live measurement comes first where there is one, then every checked
 * history item — at most three, which the checklist already enforces — so at most four charts.</p>
 *
 * <p>Subject zero is the <em>primary</em>, and it is deliberately the same run the single chart
 * drew before this existed: everything else that reads one surface — the screenshot gate, the
 * notes under the chart, a report — goes on reading its own.</p>
 */
const impulseDecaySubjects = computed(
  () => decaySubjects((impulseStatus.value?.passesCompleted ?? 0) > 0, visibleImpulseOverlays.value),
)

/**
 * Asks for the step or the energy decay of every run on screen whenever the view, the run or the
 * ticked History items change. Both are fixed by the record, so nothing else asks again — and for
 * the Acoustics tab both are asked for whatever the view, since the tab is read beside any of them.
 */
function requestImpulseAnalyses() {
  if (!isImpulseResponse.value) return
  const subjects = impulseDecaySubjects.value
  void computeImpulseAnalyses('Step', subjects)
  void computeImpulseAnalyses('EnergyDecay', subjects)
}
// Below impulseDecaySubjects, not beside the curves above: a watch runs its getter during setup,
// and reading a const before its declaration there is a ReferenceError Vue swallows.
watch(
  () => [
    isImpulseResponse.value,
    impulseStatus.value?.passesCompleted ?? 0,
    impulseDecaySubjects.value.map((s) => s.key).join(','),
  ],
  () => requestImpulseAnalyses(),
)

/** Everything under the primary chart: always stored results, since a live run is always first. */
const impulseDecayExtraSubjects = computed(() => impulseDecaySubjects.value.slice(1))

/** Whether the view is one that stacks a chart per run at all — the two decay analyses. */
const impulseDecayStacks = computed(
  () => impulseDecayExtraSubjects.value.length > 0 && (impulseView.value === 'Csd' || impulseView.value === 'BurstDecay'),
)

/*
 * How tall a stacked decay chart is drawn is not decided here any more. They were shrunk to a
 * shared 340 px when stacking was built, on the reasoning that four charts should not be four full
 * views; asked for the other way on 2026-10-26, since a surface shrunk to fit beside its
 * neighbours is harder to read than the same surface scrolled to. Passing no height at all left
 * each one fitting the view *from its own top*, so the second reserved the first and came out at
 * the minimum — reported 2026-10-27. The column carries `data-chart-stack` instead, which fits
 * every chart in it from the column's top; see CHART_STACK_ATTRIBUTE.
 */

/** One extra subject's surface for the view on screen, or null while it is still being computed. */
function impulseDecayExtraSurface(measurementId: number | null): DecaySurface | null {
  if (measurementId === null) return null
  const map = impulseView.value === 'Csd' ? impulseCsdExtras.value : impulseBurstExtras.value
  return map.get(measurementId) ?? null
}

let impulseDecayTimer: ReturnType<typeof setTimeout> | null = null

function requestImpulseDecay() {
  if (impulseDecayTimer) clearTimeout(impulseDecayTimer)
  if (!isImpulseResponse.value) return
  if (impulseView.value !== 'Csd' && impulseView.value !== 'BurstDecay') return

  // A surface is a heatmap and cannot overlay, so each run on screen gets its own chart and its own
  // analysis — see impulseDecaySubjects. The first is the primary and keeps the pair of refs
  // everything else reads; the rest are keyed by measurement id.
  const subjects = impulseDecaySubjects.value
  // Drop the surfaces of runs that have been unchecked. Megabytes each, and the stale one would
  // otherwise be drawn again the moment that item were checked back on, before its recompute.
  pruneImpulseDecayExtras(decaySubjectIds(subjects))
  if (subjects.length === 0) {
    // Nothing to draw: clear rather than return, or the surface computed from the history item
    // that has just been unchecked stays on the chart with nothing on screen claiming it.
    // Reported 2026-10-26 as deselecting a history item not clearing the chart.
    invalidateImpulseDecay()
    return
  }
  const storedId = subjects[0].measurementId
  const extras = subjects.slice(1)

  const isCsd = impulseView.value === 'Csd'
  impulseDecayTimer = setTimeout(() => {
    impulseDecayTimer = null
    if (isCsd) {
      // The server takes the depth in samples; the span in milliseconds is what the user turns, and
      // the slices are spread across it there rather than stepped by a fixed amount here. See
      // csdSpanSamples.
      const csdRequest = {
        fftLength: impulseCsdFftLength.value,
        // The depth travels as a time and the server converts it with each measurement's own rate;
        // the sample count is the fallback for a build that does not read spanMs. See
        // ImpulseCsdRequest.SpanMs — converting here is what made a stored result flat before
        // anything had run, and cannot be right for stacked results taken at different rates.
        spanMs: impulseCsdSpanMs.value,
        spanSamples: csdSpanSamples(impulseCsdSpanMs.value, impulseStatus.value?.sampleRateHz ?? 0),
        blockCount: impulseCsdSlices.value,
        startBeforePeakMs: impulseCsdStartBeforePeakMs.value,
        windowMode: impulseCsdWindowMode.value,
        riseTimeMs: impulseCsdRiseTimeMs.value,
        lowHz: impulseFreqFromHz.value,
        highHz: impulseDecayFreqToHz.value,
        displayColumns: DECAY_DISPLAY_COLUMNS,
      }
      void (storedId === null ? computeImpulseCsd(csdRequest) : computeStoredImpulseCsd(storedId, csdRequest))
      for (const extra of extras) {
        if (extra.measurementId !== null) void computeExtraImpulseCsd(extra.measurementId, csdRequest)
      }
    } else {
      const burstRequest = {
        lowHz: impulseFreqFromHz.value,
        highHz: impulseDecayFreqToHz.value,
        maxPeriods: impulseBurstMaxPeriods.value,
        pointsPerPeriod: impulseBurstPointsPerPeriod.value,
        resolution: impulseBurstResolution.value,
        frequencyColumns: BURST_FREQUENCY_COLUMNS,
      }
      void (storedId === null
        ? computeImpulseBurstDecay(burstRequest)
        : computeStoredImpulseBurstDecay(storedId, burstRequest))
      for (const extra of extras) {
        if (extra.measurementId !== null) void computeExtraImpulseBurstDecay(extra.measurementId, burstRequest)
      }
    }
  }, 250)
}

// Only the settings that change the *analysis*. The palette, the chart mode and the dB range are
// redraws of a surface already computed, and asking the server again for them would put a
// half-second pause on a colour change.
watch(
  () => [
    impulseView.value,
    impulseFreqFromHz.value,
    impulseDecayFreqToHz.value,
    impulseCsdFftLength.value,
    impulseCsdSpanMs.value,
    impulseCsdSlices.value,
    impulseCsdStartBeforePeakMs.value,
    impulseCsdWindowMode.value,
    impulseCsdRiseTimeMs.value,
    impulseBurstMaxPeriods.value,
    impulseBurstPointsPerPeriod.value,
    impulseBurstResolution.value,
    impulseStatus.value?.passesCompleted ?? 0,
    // Checking a history item on or off changes which run the surface is of when nothing is live.
    visibleImpulseOverlays.value.map((o) => o.id).join(','),
  ],
  () => requestImpulseDecay(),
)

function runImpulseResponse(continuous: boolean) {
  const request = impulseConfigPanel.value?.buildRequest(continuous)
  if (!request) return

  return withErrorReporting(async () => {
    await startImpulse(request)
  })
}

function cancelImpulseResponse() {
  return withErrorReporting(async () => {
    await cancelImpulse()
  })
}

function clearImpulseResponse() {
  return withErrorReporting(async () => {
    await clearImpulse()
  })
}

/** A run lives server-side, so arriving on this screen mid-run has to re-attach rather than show an empty chart. */
watch(
  isImpulseResponse,
  (isImpulse) => {
    if (!isImpulse) return
    arrivalRefresh(refreshImpulse())
    // The calibration list is what the reference picker offers; fetched on arrival rather than on
    // first open so the dropdown is never briefly empty.
    void refreshLoopbackReferences().catch(() => undefined)
  },
  { immediate: true },
)

/** The calibration just captured becomes the selected one — capturing it is what the user wanted it for. */
function onLoopbackCaptured(id: number) {
  const panel = impulseConfigPanel.value
  if (panel) panel.selectReference(id)
}

/**
 * A non-FFT measurement type's `params_json`, with its annotations.
 *
 * <p>Spliced here, in <b>one</b> place, rather than added to each of the six branches below. Those
 * branches hand-build their documents field by field, and a field missing from one of them is not
 * an error -- it is a default, so the type would save and simply lose its notes (the
 * `ChartStartHz` trap, written up in CLAUDE.md). One seam cannot be forgotten by the seventh kind.
 *
 * <p>The FFT screen is not covered and does not need to be: it returns undefined from here and goes
 * through `buildStagedConfig`, which carries the same field explicitly.</p>
 */
function buildTypeParamsJson(): string | undefined {
  const json = buildTypeParamsJsonCore()
  if (json === undefined) return undefined
  return JSON.stringify({
    ...JSON.parse(json),
    chartAnnotations: liveAnnotations.value,
    // The measurement's own line colours and styles (charts/lineStyles.ts), by the same seam and
    // for the same reason; restored by the one watcher below `buildTypeParamsJson`'s callers.
    chartLineStyles: lineStyleOverrides.value,
  })
}

function buildTypeParamsJsonCore(): string | undefined {
  if (isImpulseResponse.value) {
    const base = impulseConfigPanel.value?.buildParamsJson()
    if (!base) return undefined
    return JSON.stringify({
      ...JSON.parse(base),
      chartView: impulseView.value,
      chartNormalisedImpulse: impulseNormalised.value,
      chartShowPhase: impulseShowPhase.value,
      chartShowCoherence: impulseShowCoherence.value,
      chartThickLines: impulseThickLines.value,
      chartShowDataPoints: impulseShowDataPoints.value,
      chartYTopDb: impulseYWindows.Impulse.top,
      chartYBottomDb: impulseYWindows.Impulse.bottom,
      chartResponseYTopDb: impulseYWindows.Response.top,
      chartResponseYBottomDb: impulseYWindows.Response.bottom,
      chartHarmonicsYTopDb: impulseYWindows.Harmonics.top,
      chartHarmonicsYBottomDb: impulseYWindows.Harmonics.bottom,
      chartHarmonicOrders: impulseHarmonicOrders.value,
      chartPhaseTopDeg: impulsePhaseTopDeg.value,
      chartPhaseBottomDeg: impulsePhaseBottomDeg.value,
      chartDelayView: impulseDelayView.value,
      chartDelayTopUs: impulseDelayTopUs.value,
      chartDelayBottomUs: impulseDelayBottomUs.value,
      chartTimeFromMs: impulseTimeFromMs.value,
      chartTimeToMs: impulseTimeToMs.value,
      chartFreqFromHz: impulseFreqFromHz.value,
      chartFreqToHz: impulseFreqToHz.value,
      chartDecayFreqToHz: impulseDecayFreqToHz.value,
      chartDecayMode: impulseDecayMode.value,
      chartDecayPalette: impulseDecayPalette.value,
      chartDecayColoredCurves: impulseDecayColoredCurves.value,
      chartDecayFilled: impulseDecayFilled.value,
      chartDecayMeshFrequency: impulseDecayMeshFrequency.value,
      chartDecayMeshTime: impulseDecayMeshTime.value,
      chartDecayRotationDeg: impulseDecayRotationDeg.value,
      chartDecayDepthPercent: impulseDecayDepthPercent.value,
      chartDecayMoveX: impulseDecayMoveX.value,
      chartDecayMoveY: impulseDecayMoveY.value,
      chartDecayMagnification: impulseDecayMagnification.value,
      chartDecayExplodeZ: impulseDecayExplodeZ.value,
      chartDecayRangeDb: impulseDecayRangeDb.value,
      chartCsdFftLength: impulseCsdFftLength.value,
      chartCsdSpanMs: impulseCsdSpanMs.value,
      chartCsdSlices: impulseCsdSlices.value,
      chartCsdStartBeforePeakMs: impulseCsdStartBeforePeakMs.value,
      chartCsdWindowMode: impulseCsdWindowMode.value,
      chartCsdRiseTimeMs: impulseCsdRiseTimeMs.value,
      chartBurstMaxPeriods: impulseBurstMaxPeriods.value,
      chartBurstPointsPerPeriod: impulseBurstPointsPerPeriod.value,
      chartBurstResolution: impulseBurstResolution.value,
    })
  }

  if (isImpedance.value) {
    const base = impedanceConfigPanel.value?.buildParamsJson()
    if (!base) return undefined
    return JSON.stringify({
      ...JSON.parse(base),
      chartView: impedanceView.value,
      chartShowPhase: impedanceShowPhase.value,
      chartShowCoherence: impedanceShowCoherence.value,
      chartShowShortCal: impedanceShowShortCal.value,
      chartThickLines: impedanceThickLines.value,
      chartShowDataPoints: impedanceShowDataPoints.value,
      chartZTopOhms: impedanceZTopOhms.value,
      chartZBottomOhms: impedanceZBottomOhms.value,
      chartZScale: impedanceZScale.value,
      chartXFromHz: impedanceXFromHz.value,
      chartXToHz: impedanceXToHz.value,
      chartPhaseTopDeg: impedancePhaseTopDeg.value,
      chartPhaseBottomDeg: impedancePhaseBottomDeg.value,
      chartAutofitOnDone: impedanceAutofitOnDone.value,
      chartDutType: impedanceDutType.value,
      chartEquivalentHz: impedanceEquivalentHz.value,
      chartAddedMassG: impedanceAddedMassG.value,
      chartSdCm2: impedanceSdCm2.value,
    })
  }

  if (isOutputImpedance.value) {
    const base = outputImpedanceConfigPanel.value?.buildParamsJson()
    if (!base) return undefined
    return JSON.stringify({ ...JSON.parse(base), ...outputImpedanceDisplayToParams(currentOutputImpedanceDisplay()) })
  }

  if (isPotTracking.value) {
    const base = potTrackingConfigPanel.value?.buildParamsJson()
    if (!base) return undefined
    return JSON.stringify({ ...JSON.parse(base), ...potTrackingDisplayToParams(potTrackingDisplay.value) })
  }

  if (isMonitor.value) {
    const base = monitorConfigPanel.value?.buildParamsJson()
    if (!base) return undefined
    return JSON.stringify({ ...JSON.parse(base), ...monitorDisplayToParams(monitorDisplay.value) })
  }

  if (isInputNoise.value) {
    const base = inputNoiseConfigPanel.value?.buildParamsJson()
    if (!base) return undefined
    return JSON.stringify({ ...JSON.parse(base), ...inputNoiseDisplayToParams(inputNoiseDisplay.value) })
  }

  if (isCmrr.value) {
    const base = cmrrConfigPanel.value?.buildParamsJson()
    if (!base) return undefined
    return JSON.stringify({ ...JSON.parse(base), ...cmrrDisplayToParams(cmrrDisplay.value) })
  }

  if (isWowFlutter.value) {
    const base = wowFlutterConfigPanel.value?.buildParamsJson()
    if (!base) return undefined
    return JSON.stringify({ ...JSON.parse(base), ...wowFlutterDisplayToParams(wowFlutterDisplay.value) })
  }

  if (isOscilloscope.value) {
    const base = scopeConfigPanel.value?.buildParamsJson()
    if (!base) return undefined
    return JSON.stringify({
      ...JSON.parse(base),
      ...scopeDisplayToParams(currentScopeDisplay()),
      // The stimulus this measurement plays, which is the one thing on this screen the server
      // cannot tell us back: ApplyAsync answers this kind with the live session's generator.
      ...scopeGeneratorToParams(
        scopeGeneratorPanel.value?.buildRequest(),
        scopeGeneratorRestore.value,
        scopeGeneratorFilterRestore.value,
      ),
      // The level mode and its target. From the store rather than the panel, which owns no copy,
      // so a save from another screen writes back what this measurement already had.
      ...scopeLevelToParams(scopeStimulus),
    })
  }

  if (isCrosstalk.value) {
    const base = crosstalkConfigPanel.value?.buildParamsJson()
    if (!base) return undefined
    return JSON.stringify({ ...JSON.parse(base), ...crosstalkDisplayToParams(currentCrosstalkDisplay()) })
  }

  if (isFrequencyResponse.value) {
    const base = activeResponsePanel.value?.buildParamsJson()
    if (!base) return undefined
    return JSON.stringify({
      ...JSON.parse(base),
      chartView: responseView.value,
      chartProjection: responseProjection.value,
      chartNyquistRadius: responseNyquistRadius.value,
      chartNyquistRadiusFloorDb: responseNyquistRadiusFloorDb.value,
      chartNicholsAutoGain: responseNicholsAutoGain.value,
      chartNicholsTopDb: responseNicholsTopDb.value,
      chartNicholsBottomDb: responseNicholsBottomDb.value,
      chartPoleZeroAutoWindow: responsePoleZeroAutoWindow.value,
      chartPoleZeroXMinHz: responsePoleZeroXMinHz.value,
      chartPoleZeroXMaxHz: responsePoleZeroXMaxHz.value,
      chartPoleZeroYMinHz: responsePoleZeroYMinHz.value,
      chartPoleZeroYMaxHz: responsePoleZeroYMaxHz.value,
      chartInvertLoopSign: responseInvertLoopSign.value,
      chartRestoreDelay: responseRestoreDelay.value,
      chartShowFittedModel: responseShowFittedModel.value,
      chartHideOutOfBandRoots: responseHideOutOfBandRoots.value,
      chartSurfaceScale: responseSurfaceScale.value,
      chartSurfaceMode: responseSurfaceMode.value,
      chartSurfaceTopDb: responseSurfaceTopDb.value,
      chartSurfaceBottomDb: responseSurfaceBottomDb.value,
      chartSurfacePalette: responseSurfacePalette.value,
      chartSurfaceContours: responseSurfaceContours.value,
      chartTarget: responseTarget.value,
      chartFitAutoOrder: responseFitAutoOrder.value,
      chartFitPoles: responseFitOrder.value,
      chartFitZeros: responseFitZeroOrder.value,
      chartShowLeft: responseShowLeft.value,
      chartShowRight: responseShowRight.value,
      chartShowPhase: responseShowPhase.value,
      chartShowCoherence: responseShowCoherence.value,
      chartShowOneDb: responseShowOneDb.value,
      chartShowThreeDb: responseShowThreeDb.value,
      chartThickLines: responseThickLines.value,
      chartShowDataPoints: responseShowDataPoints.value,
      chartYTopDb: responseYTopDb.value,
      chartYBottomDb: responseYBottomDb.value,
      chartYTopDbv: responseYTopDbv.value,
      chartYBottomDbv: responseYBottomDbv.value,
      chartLevelUnit: responseLevelUnit.value,
      chartXFromHz: responseXFromHz.value,
      chartXToHz: responseXToHz.value,
      chartPhaseTopDeg: responsePhaseTopDeg.value,
      chartPhaseBottomDeg: responsePhaseBottomDeg.value,
      chartDelayView: responseDelayView.value,
      chartDelayTopUs: responseDelayTopUs.value,
      chartDelayBottomUs: responseDelayBottomUs.value,
      chartAutofitOnDone: responseAutofitOnDone.value,
    })
  }

  if (!isSweepKind.value) return undefined
  const base = activeSweepPanel.value?.buildParamsJson()
  if (!base) return undefined
  // The x pair goes into whichever field name that kind's record declares — hertz bounds for a
  // frequency sweep, the selected axis and its own bounds for an amplitude one. Writing both would
  // put fields into a record that does not declare them, which the server's deserializer rejects.
  const xFields = isAmplitudeSweep.value
    ? { chartXAxis: sweepAmplitudeXAxis.value, chartXFrom: sweepXFrom.value, chartXTo: sweepXTo.value }
    : { chartXFromHz: sweepXFromHz.value, chartXToHz: sweepXToHz.value }
  const withDisplay = {
    ...JSON.parse(base),
    ...xFields,
    chartUnit: sweepUnit.value,
    chartShowNoiseFloor: sweepShowNoiseFloor.value,
    chartShowMagnitude: sweepShowMagnitude.value,
    chartShowThd: sweepShowThd.value,
    chartShowD2: sweepShowD2.value,
    chartShowD3: sweepShowD3.value,
    chartShowD4: sweepShowD4.value,
    chartShowD5: sweepShowD5.value,
    chartShowD6Plus: sweepShowD6Plus.value,
    chartShowThdN: sweepShowThdN.value,
    chartShowSnr: sweepShowSnr.value,
    chartShowLeft: sweepShowLeft.value,
    chartShowRight: sweepShowRight.value,
    chartThickLines: sweepThickLines.value,
    chartShowDataPoints: sweepShowDataPoints.value,
    chartYMaxPercent: sweepYMaxPercent.value,
    chartYMinPercent: sweepYMinPercent.value,
    chartYTopDb: sweepYTopDb.value,
    chartYBottomDb: sweepYBottomDb.value,
    chartSinadTopDb: sweepYSinadTopDb.value,
    chartSinadBottomDb: sweepYSinadBottomDb.value,
    chartAutofitOnDone: sweepAutofitOnDone.value,
    chartFitPreviewSpectrum: sweepFitPreviewSpectrum.value,
    chartFitPreviewScope: sweepFitPreviewScope.value,
    // ThdVsAmplitudeParameters' alone: the other two records do not declare them.
    ...(isThdAmplitudeSweep.value
      ? {
          chartShowMaxOutput: sweepShowMaxOutput.value,
          chartMaxOutputCriterion: sweepMaxOutputCriterion.value,
          chartMaxOutputPercent: sweepMaxOutputPercent.value,
          chartLinearityTopDb: sweepYLinearityTopDb.value,
          chartLinearityBottomDb: sweepYLinearityBottomDb.value,
        }
      : {}),
  }
  return JSON.stringify(withDisplay)
}

function saveCurrentType() {
  return withErrorReporting(async () => {
    if (currentTypeId.value === null) return
    await saveMeasurementType(currentTypeId.value, buildStagedConfig(), buildTypeParamsJson())
  })
}

function confirmSaveTypeAs(name: string) {
  return withErrorReporting(async () => {
    if (currentTypeId.value === null) return
    await saveMeasurementTypeAs(currentTypeId.value, name, buildStagedConfig(), buildTypeParamsJson())
    saveTypeAsOpen.value = false
  })
}

function saveCurrentProject() {
  return withErrorReporting(async () => {
    if (currentProjectId.value === null) return
    await saveProject(currentProjectId.value, buildStagedConfig(), buildTypeParamsJson())
  })
}

// ---------------------------------------------------------------------------
// The Project menu
// ---------------------------------------------------------------------------
function onProjectAction(action: ProjectMenuAction) {
  switch (action) {
    case 'new':
    case 'saveAs':
    case 'properties':
      projectDialogMode.value = action
      projectDialogOpen.value = true
      break
    case 'open':
      openProjectDialogOpen.value = true
      break
    case 'save':
      void saveCurrentProject()
      break
    case 'runList':
      runList.openSetup()
      break
    case 'report':
      runListReportIds.value = null
      openProjectReport()
      break
    case 'export':
      projectExportOpen.value = true
      break
    case 'import':
      projectImportOpen.value = true
      break
    case 'backups':
      projectBackupsOpen.value = true
      break
    case 'delete':
      void withErrorReporting(async () => {
        await projectSession.remove()
      })
      break
    case 'close':
      void withErrorReporting(async () => {
        await projectSession.close()
      })
      break
  }
}

/** The New…/Save As…/Properties… form, confirmed. The dialog stays open on failure so the input is not lost. */
function confirmProjectDialog(form: ProjectForm) {
  return withErrorReporting(async () => {
    const notes = form.notes.length > 0 ? form.notes : null
    let done = false
    switch (projectDialogMode.value) {
      case 'new':
        done = await projectSession.create({ name: form.name, notes, path: form.location })
        break
      case 'saveAs':
        done = await projectSession.saveAs(
          { name: form.name, notes, path: form.location, includeResults: form.includeResults },
          async () => {
            if (currentProjectId.value !== null) await saveProject(currentProjectId.value, buildStagedConfig(), buildTypeParamsJson())
          },
        )
        break
      case 'properties':
        done = await projectSession.updateProperties({ name: form.name, notes })
        break
    }
    if (done) projectDialogOpen.value = false
  })
}

function openProjectFile(path: string) {
  return withErrorReporting(async () => {
    if (await projectSession.open(path)) openProjectDialogOpen.value = false
  })
}

// Ctrl+S is Project ▸ Save. Ctrl+N and Ctrl+O are left to the browser: it owns them and a page
// can only sometimes take them over, which is worse than never.
function onWindowKeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 's') {
    event.preventDefault()
    if (currentProjectId.value !== null && hasAnyDirtyInProject.value) void saveCurrentProject()
  }
}
onMounted(() => window.addEventListener('keydown', onWindowKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onWindowKeydown))

/**
 * **Set axis**: a chart's zoomed window written into the display panel's own boxes, so the zoom
 * stops being a gesture and becomes the measurement's window — kept across a rebuild, saved with
 * the measurement, and drawn by a report (Joost, 2026-10-18).
 *
 * <p>One helper and a handler per screen rather than something generic, because the boxes are not
 * generic: each screen's pair is in its own unit, two of them switch with the view (dB or dBV,
 * percent or dB), and the two Bode screens' frequency boxes are <em>dropdowns</em> — an exact
 * 137.24 Hz there renders as a blank select, so those snap outward to a value the list offers
 * (`snapResponseXWindow`, the same one Autofit uses).</p>
 *
 * <p>Rounded to four figures on the way in: a window typed by a drag is arbitrary to the last
 * decimal, and a box reading 137.2381 Hz is a box nobody can edit by hand afterwards.</p>
 */
function axisNumber(value: number): number {
  return Number.isFinite(value) ? Number(value.toPrecision(4)) : value
}

function setAxisWindow(
  window: import('./charts/zoomHistory').ZoomWindow,
  x: { from: { value: number }; to: { value: number } },
  y: { top: { value: number }; bottom: { value: number } },
) {
  x.from.value = axisNumber(window.xMin)
  x.to.value = axisNumber(window.xMax)
  y.top.value = axisNumber(window.yMax)
  y.bottom.value = axisNumber(window.yMin)
}

function onSpectrumAxisWindow(w: import('./charts/zoomHistory').ZoomWindow) {
  // The frequency boxes hold whole hertz (FrequencyRangeBoxes), so the zoom is rounded out to them.
  const hz = wholeHzWindow(w.xMin, w.xMax)
  setAxisWindow({ ...w, xMin: hz.fromHz, xMax: hz.toHz }, { from: chartXFrom, to: chartXTo }, { top: chartYTop, bottom: chartYBottom })
}

function onSweepAxisWindow(w: import('./charts/zoomHistory').ZoomWindow) {
  const percent = sweepUnit.value === 'percent'
  const y = percent
    ? { top: sweepYMaxPercent, bottom: sweepYMinPercent }
    : sweepUnit.value === 'sinad'
      ? { top: sweepYSinadTopDb, bottom: sweepYSinadBottomDb }
      : sweepUnit.value === 'linearity'
        ? { top: sweepYLinearityTopDb, bottom: sweepYLinearityBottomDb }
        : { top: sweepYTopDb, bottom: sweepYBottomDb }
  // The percent pair is a dropdown and snaps outward to a value its list offers (written raw it
  // rendered as a blank select); the frequency pair is typed and is rounded out to whole hertz.
  setAxisWindow(snapSweepAxisWindow(w, !isAmplitudeSweep.value, percent), { from: sweepXFrom, to: sweepXTo }, y)
}

function onResponseAxisWindow(w: import('./charts/zoomHistory').ZoomWindow) {
  const snapped = wholeHzWindow(w.xMin, w.xMax)
  responseXFromHz.value = snapped.fromHz
  responseXToHz.value = snapped.toHz
  // A zoom on the deviation is a window on the deviation: written into the target's own pair, never
  // into the level or gain window, which describe a different quantity.
  if (responseDeviationShowing.value && w.yMax > w.yMin) {
    responseTarget.value = { ...responseTarget.value, topDb: axisNumber(w.yMax), bottomDb: axisNumber(w.yMin) }
    return
  }
  const y = responseView.value === 'Dbv' ? { top: responseYTopDbv, bottom: responseYBottomDbv } : { top: responseYTopDb, bottom: responseYBottomDb }
  y.top.value = axisNumber(w.yMax)
  y.bottom.value = axisNumber(w.yMin)
}

// The crosstalk screen's rail and drawer (layout/crosstalkRailItems.ts). The two View items are one
// CrosstalkDisplayPanel each; the chart card's Autofit asks whichever instance is there.
const CROSSTALK_DISPLAY_SECTIONS = ['range', 'display'] as const
const crosstalkDisplayPanels = new Map<string, { autofitAll: () => void }>()
function onCrosstalkDisplayPanel(section: string, el: unknown) {
  if (el) crosstalkDisplayPanels.set(section, el as { autofitAll: () => void })
  else crosstalkDisplayPanels.delete(section)
}
function autofitCrosstalkChart() {
  ;(crosstalkDisplayPanels.get('display') ?? crosstalkDisplayPanels.get('range'))?.autofitAll()
}
const POT_TRACKING_ANNOTATION_TABLE: AnnotationTableView[] = [
  { view: POT_TRACKING_ANNOTATION_VIEW, label: 'Tracking error', styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the chart to place it.' },
]
const MONITOR_ANNOTATION_TABLE: AnnotationTableView[] = [
  { view: MONITOR_ANNOTATION_VIEW, label: 'Monitor', styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the chart to place it.' },
]
const INPUT_NOISE_ANNOTATION_TABLE: AnnotationTableView[] = [
  { view: INPUT_NOISE_ANNOTATION_VIEW, label: 'Input-referred noise', styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the chart to place it.' },
]
const CMRR_ANNOTATION_TABLE: AnnotationTableView[] = [
  { view: CMRR_ANNOTATION_VIEW, label: 'CMRR', styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the chart to place it.' },
]
const WOW_FLUTTER_ANNOTATION_TABLE: AnnotationTableView[] = [
  { view: WOW_FLUTTER_ANNOTATION_VIEW, label: 'Speed deviation', styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the chart to place it.' },
  { view: FLUTTER_SPECTRUM_ANNOTATION_VIEW, label: 'Flutter spectrum', styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the chart to place it.' },
]
const CROSSTALK_ANNOTATION_TABLE: AnnotationTableView[] = [
  { view: CROSSTALK_ANNOTATION_VIEW, label: 'Crosstalk', styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the chart to place it.' },
]
// The strip's figures are what MeasurementStatusBar carried: the time left and the generator level.
const crosstalkRunSettings = computed(() => {
  const parts: string[] = []
  if (responseRemainingLabel.value) parts.push(responseRemainingLabel.value)
  // Number.isFinite, not truthiness: 0 dBV is an ordinary drive level.
  if (Number.isFinite(responseGeneratorAmpDbv.value) && responseTraces.value.length) parts.push(`gen ${responseGeneratorAmpDbv.value.toFixed(2)} dBV`)
  return parts.length ? parts.join(' · ') : null
})

function onCrosstalkAxisWindow(w: import('./charts/zoomHistory').ZoomWindow) {
  const snapped = wholeHzWindow(w.xMin, w.xMax)
  crosstalkXFromHz.value = snapped.fromHz
  crosstalkXToHz.value = snapped.toHz
  crosstalkYTopDb.value = axisNumber(w.yMax)
  crosstalkYBottomDb.value = axisNumber(w.yMin)
}

function onImpulseTimeAxisWindow(w: import('./charts/zoomHistory').ZoomWindow) {
  impulseTimeFromMs.value = axisNumber(w.xMin)
  impulseTimeToMs.value = axisNumber(w.xMax)
  // No value window: the impulse in volts fits its own, and Set axis then sends none.
  if (!Number.isFinite(w.yMin) || !Number.isFinite(w.yMax)) return
  impulseYTopDb.value = axisNumber(w.yMax)
  impulseYBottomDb.value = axisNumber(w.yMin)
}

/** The frequency pair rounded out to whole hertz, which the Range panel's typed boxes hold. */
function onImpulseFreqAxisWindow(w: import('./charts/zoomHistory').ZoomWindow) {
  const hz = wholeHzWindow(w.xMin, w.xMax)
  impulseFreqFromHz.value = hz.fromHz
  impulseFreqToHz.value = hz.toHz
  if (!Number.isFinite(w.yMin) || !Number.isFinite(w.yMax)) return
  impulseYTopDb.value = axisNumber(w.yMax)
  impulseYBottomDb.value = axisNumber(w.yMin)
}

/** The chart card's Set axis: time on the impulse, frequency on the two curve views beside it. */
function onImpulseSetAxis(w: import('./charts/zoomHistory').ZoomWindow) {
  // The step and the energy decay store no window: Set axis zooms the chart.
  if (impulseView.value === 'Step' || impulseView.value === 'EnergyDecay') impulseAnalysisChart.value?.zoomTo(w)
  else if (impulseView.value === 'Impulse') onImpulseTimeAxisWindow(w)
  else onImpulseFreqAxisWindow(w)
}

/**
 * Set axis and "write this zoom into the panel": the frequency pair rounded outward to whole hertz,
 * which the Range panel's typed boxes hold (it was snapped onto dropdowns until 2026-12-09), the
 * ohms as typed. A window with no ohms (Set axis under the complex plane) leaves them alone, and
 * a log axis is kept off zero, which it cannot reach.
 */
function onImpedanceAxisWindow(w: import('./charts/zoomHistory').ZoomWindow) {
  const snapped = wholeHzWindow(w.xMin, w.xMax)
  impedanceXFromHz.value = snapped.fromHz
  impedanceXToHz.value = snapped.toHz
  if (!Number.isFinite(w.yMin) || !Number.isFinite(w.yMax)) return
  impedanceZTopOhms.value = axisNumber(w.yMax)
  impedanceZBottomOhms.value = impedanceZScale.value === 'Log' && w.yMin <= 0 ? 0.001 : axisNumber(Math.max(0, w.yMin))
}

// The output-impedance screen's rail and drawer (layout/outputImpedanceRailItems.ts). The two View
// items are one OutputImpedanceDisplayPanel each; the chart card's Autofit asks whichever is there.
const OUTPUT_IMPEDANCE_DISPLAY_SECTIONS = ['range', 'display'] as const
const outputImpedanceDisplayPanels = new Map<string, { autofitAll: () => void }>()
function onOutputImpedanceDisplayPanel(section: string, el: unknown) {
  if (el) outputImpedanceDisplayPanels.set(section, el as { autofitAll: () => void })
  else outputImpedanceDisplayPanels.delete(section)
}
function autofitOutputImpedanceChart() {
  ;(outputImpedanceDisplayPanels.get('display') ?? outputImpedanceDisplayPanels.get('range'))?.autofitAll()
}
const OUTPUT_IMPEDANCE_ANNOTATION_TABLE: AnnotationTableView[] = [
  { view: BODE_ANNOTATION_VIEW, label: 'Zout', styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the chart to place it.' },
]
// The strip: what MeasurementStatusBar carried. The detail is the runner's remainder (the pass, the
// frequency) while it has one, else the point count; the figures are the time left and the drive.
const outputImpedanceRunDetail = computed(() => {
  if (outputImpedanceStatusDetail.value) return outputImpedanceStatusDetail.value
  const total = outputImpedancePointCount.value
  return total > 0 ? `${Math.min(outputImpedancePointsMeasured.value, total)} / ${total}` : null
})
const outputImpedanceRunSettings = computed(() => {
  const parts: string[] = []
  if (outputImpedanceRemainingLabel.value) parts.push(outputImpedanceRemainingLabel.value)
  // Number.isFinite, not truthiness: 0 dBV is an ordinary drive level.
  if (Number.isFinite(outputImpedanceGeneratorAmpDbv.value) && outputImpedanceTrace.value) parts.push(`gen ${outputImpedanceGeneratorAmpDbv.value.toFixed(2)} dBV`)
  return parts.length ? parts.join(' · ') : null
})

function onOutputImpedanceAxisWindow(w: import('./charts/zoomHistory').ZoomWindow) {
  const hz = wholeHzWindow(w.xMin, w.xMax)
  setAxisWindow(
    { ...w, xMin: hz.fromHz, xMax: hz.toHz },
    { from: outputImpedanceXFromHz, to: outputImpedanceXToHz },
    { top: outputImpedanceZTopOhms, bottom: outputImpedanceZBottomOhms },
  )
}

// The programmable load's poll, started once from here and stopped with the app. It reads the status
// once and then only keeps polling if a load is actually selected, so a bench without one pays a
// single request for the whole session.
let stopLoadPolling: (() => void) | undefined
onMounted(() => {
  stopLoadPolling = startLoadPolling()
})
onBeforeUnmount(() => stopLoadPolling?.())
</script>

<template>
  <!--
    The shell: a viewport-tall column that never scrolls itself.

    `overflow-hidden` is load-bearing. Without it the three content-sized children below - the
    update banner, this header and the status bar - could push the column past the viewport, and
    what spilled went to the *document*: a scrollbar of its own that took the status bar up with it
    when it was used (reported 2026-11-20). The one thing that may give way is the middle, which
    carries `flex-1 overflow-hidden` and so has a floor of zero.

    `h-dvh` rather than `h-screen` for the same reason one layer out: `vh` ignores a horizontal
    scrollbar, so on any window that grew one, `100vh` was already taller than what was left.

    `relative` is the other half of the clip and is not decoration. `overflow-hidden` on a *static*
    box clips only the descendants it is the containing block for, and an absolutely positioned one
    with no positioned ancestor is laid out against the initial containing block instead - so it
    escapes to the document however many clipping ancestors it has. Measured here: the `sr-only`
    panel-hint spans are `position: absolute` at their static position inside the scrolled `<main>`,
    which on the oscilloscope screen is some 700 px below the fold, and the furthest of them was
    setting `document.scrollingElement.scrollHeight` to 1709 against a 1000 px viewport - the
    reported scrollbar exactly, with `overflow-hidden` already in place and doing nothing about it.
    Making the shell a containing block costs nothing geometrically, since it is at the origin and
    exactly the viewport's size, and `fixed` descendants (the expanded chart) are unaffected.
  -->
  <div
    class="relative flex h-dvh flex-col overflow-hidden bg-[var(--surface-ground)] text-neutral-900 dark:text-neutral-100"
  >
    <!-- First in the tree and `fixed`, so it is painted over everything without taking part in the
         layout underneath -- see SplashScreen.vue. It unmounts itself through @done once its own
         fade has finished, rather than on the hold's timer, or it would disappear instead of
         fading. -->
    <SplashScreen v-if="splashShowing" @done="splashShowing = false" />

    <UpdateBanner />
    <header
      class="flex shrink-0 items-center gap-3 border-b border-neutral-200 bg-[var(--surface-panel)] px-4 py-2 dark:border-neutral-800"
    >
      <!-- The mark and the name are one unit, so they sit in their own flex box: the header's own
           gap-3 is the spacing between the *controls* on the bar, and applied between these two it
           reads as an icon that belongs to nothing in particular.

           `glyph` and not `tile`: the tile's own ground (#1f2937..#0b1220) is within a few counts of
           the dark theme's panel, so at 20 px it reads as a muddy box around a comb that the tile's
           own inset has already shrunk — and the glyph, whose structure is `currentColor`, picks up
           the header's ink in both themes instead. The tile belongs where the mark stands alone.

           `aria-hidden` because the name is right beside it: it overrides the component's own
           role/aria-label, which exist for the about dialog, where the mark is on its own. -->
      <div class="flex items-center gap-2">
        <TonebenchLogo :size="20" variant="glyph" class="shrink-0" aria-hidden="true" />
        <span class="text-sm font-semibold">Tonebench</span>
      </div>
      <ProjectMenu
        :project-name="currentProject?.name ?? null"
        :dirty="hasAnyDirtyInProject"
        :busy="projectSession.busy.value"
        @action="onProjectAction"
      />
      <span class="flex-1"></span>
      <!-- The calculators: standalone audio, amplifier, speaker and electronics arithmetic. First
           of the five and left of the manual, because the four beside it read as one group --
           three kinds of help and then settings -- and a calculator is a tool rather than either. -->
      <button
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
        aria-label="Calculators"
        title="Calculators"
        @click="calculatorsDialogOpen = true"
      >
        <HeaderIcon name="calculators" />
      </button>
      <!-- The filter designer, open from anywhere.
           Beside the calculators because it is the same kind of thing: a tool, where the three to
           its right are help and the last is settings. It edits the scratch workspace, so it
           applies to nothing and a measurement's own patches are untouched -- which is what makes
           it safe to offer on every screen, with no project open and no measurement selected. -->
      <button
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
        aria-label="Filter designer"
        title="Compose filter patches and save them to the library"
        @click="filterDesignerOpen = true"
      >
        <HeaderIcon name="filters" />
      </button>
      <!-- The whole manual, from its index. Each measurement screen has its own "?" further down
           that jumps straight to that measurement's chapter. -->
      <button
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
        aria-label="Manual"
        title="Manual"
        @click="openManual()"
      >
        <HeaderIcon name="manual" />
      </button>
      <!-- About: the version, the credits and the open-source libraries. Beside the manual rather
           than inside Configuration — it answers questions rather than changing anything. -->
      <button
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
        aria-label="About"
        title="About"
        @click="aboutDialogOpen = true"
      >
        <HeaderIcon name="about" />
      </button>
      <!-- Report an issue: six questions and a zip holding the answers, the chart on screen, the
           log and every calibration of this bench. Here rather than inside Configuration, and
           beside About for the same reason it is — it is reached when something is wrong, which is
           not a moment to go looking through settings pages. -->
      <button
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
        aria-label="Report an issue"
        title="Report an issue — builds one zip to send, holding your description, this screen, the log and your settings"
        @click="issueReportDialogOpen = true"
      >
        <HeaderIcon name="bug" />
      </button>
      <button
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
        aria-label="Configuration"
        title="Configuration"
        @click="configDialogOpen = true"
      >
        <HeaderIcon name="config" />
      </button>
    </header>
    <!-- Where a run list is while one of its measurements runs, the dialog having stepped aside. -->
    <RunListStrip
      v-if="currentProject !== null"
      :headline="runListHeadline"
      :can-force-trigger="isOscilloscope && scopeRunning"
      @force-trigger="forceOscilloscopeTrigger"
    />

    <!-- No project open is the welcome screen; the header (Project menu, manual, configuration)
         and the status bar stay, so the device can be connected and a database problem read
         without one. `sessionLoaded` keeps a reload of an open project from flashing the welcome
         screen while GET /api/project is in flight. -->
    <WelcomeScreen
      v-if="sessionLoaded && currentProject === null"
      @new="onProjectAction('new')"
      @open="onProjectAction('open')"
      @open-recent="openProjectFile"
    />

    <div v-else-if="currentProject !== null" class="flex flex-1 overflow-hidden">
      <MeasurementSidebar />

      <!-- `[&>*]:shrink-0` is load-bearing: this is a flex column that scrolls, and in a flex
           column the children shrink before the container scrolls. A child whose own automatic
           minimum size is its content survives that, but `CollapsibleSection`'s root carries
           `overflow-hidden` (its header has to clip), which resolves that minimum to *zero* — so
           History details, the last child on the FFT screen, was crushed to a 2px sliver at the
           bottom of the page instead of its 86px. It read as the panel having gone missing
           (Joost, 2026-10-14), and it appeared the moment the Notes box moved into the chart
           column and made that column a hundred pixels taller. On the element rather than on each
           child, so a sibling added later cannot forget it — the same rule the scrolling dialog
           bodies already carry one `shrink-0` at a time. -->
      <main class="flex flex-1 flex-col gap-4 overflow-y-auto p-4 [&>*]:shrink-0">
        <!-- The trash takes over <main> and leaves the sidebar alone, unlike WelcomeScreen, which
             replaces both. It deliberately does *not* change the selection: no selectType, so none
             of the live-state machinery below runs, and Close lands back on the same measurement
             with its curves and staged settings intact. -->
        <TrashView
          v-if="trashOpen"
          @close="closeTrash"
          @restored="onTrashRestored"
          @purged="onTrashPurged"
        />

        <template v-else-if="currentTypeId !== null">
          <!-- THE MEASUREMENT BAR: the name of what is selected, everything that can be done to it,
               and the help button — the one row every screen shares. A bar rather than a row of
               loose buttons on the page ground (Joost, 2026-09-30): it bleeds out to the edges of
               <main> (the negative margins cancel that element's own p-4, which is then re-applied
               as px-4), carries the panel surface with a rule under it, and sticks to the top while
               a long screen scrolls, so Save never scrolls away from the settings being changed.
               `-top-4` and not `top-0`: a sticky element parks against its scroll container's
               *padding* box, which would leave the bar 16 px down with content sliding through the
               gap above it. The buttons inside are flat — the bar is the frame now, and sixteen
               outlined boxes inside another box read as a fence. z-10 sits under the sidebar's
               floating menu (z-30), an expanded chart (z-40) and the dialogs (z-50). -->
          <div
            class="panel-surface sticky -top-4 z-10 -mx-4 -mt-4 flex min-h-[52px] flex-wrap items-center gap-0.5 border-b border-neutral-200 px-4 py-1.5 text-sm dark:border-neutral-800"
          >
            <span class="mr-2 min-w-0 max-w-xs truncate text-base font-semibold" :title="currentType?.name">{{ currentType?.name }}</span>
            <span
              v-if="isCurrentTypeDirty"
              class="h-2 w-2 shrink-0 rounded-full bg-red-500"
              title="Unsaved changes"
            ></span>
            <!-- RUN / SINGLE / STOP, on the screens in the icon-rail frame (HANDOVER.md §2.1), between the
                 measurement's name and Save (Joost, 2026-12-09): the first thing after what is
                 selected is what starts it, ahead of the things done to its settings. Every screen not
                 yet ported keeps its trio at the top of its own rail. The handlers, disabled states and
                 tooltips are the ones the FFT rail carried, moved verbatim; the buttons are the rail's
                 own classes at the bar's height. -->
            <div v-if="isFftScreen" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="status?.acquiring || stimulusLevelProbe.settling"
                :title="
                  stimulusLevelProbe.settling
                    ? 'Setting the level — it plays its own stimulus and owns the analyzer until it is done.'
                    : 'Starts the generator(s) and acquisition using whatever is currently configured in the Generator and FFT settings panels.'
                "
                @click="runFromCurrentSettings"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run
              </button>
              <button
                type="button"
                class="btn-run-single h-9 flex-none px-4"
                :disabled="status?.acquiring || stimulusLevelProbe.settling"
                :title="
                  stimulusLevelProbe.settling
                    ? 'Setting the level — it plays its own stimulus and owns the analyzer until it is done.'
                    : 'Same as Run, but captures one settled spectrum (the configured average count, or one FFT if averaging is off) and stops automatically — no need to press Stop.'
                "
                @click="singleShotCapture"
              >
                Single
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!status?.acquiring && !status?.generatorLeft.enabled && !status?.generatorRight.enabled"
                title="Stops acquisition and silences both generator channels."
                @click="stopMeasurement"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <!-- The sweep screens' Run sweep / Cancel, moved here with the icon-rail port, verbatim
                 from the top of the old settings rail. -->
            <div v-else-if="isSweepKind" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                v-if="!sweepRunning"
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="!!activeSweepPanel?.invalid"
                :title="
                  activeSweepPanel?.invalid ??
                  (isImdSweep
                    ? 'Plays the two-tone pair at each level of the configured range and records the intermodulation products at each point.'
                    : isAmplitudeSweep
                      ? 'Steps the generator across the configured voltage range at one frequency and records the harmonics at each point.'
                      : 'Steps the generator across the configured frequency range and records the harmonics at each point.')
                "
                @click="activeSweepPanel?.run()"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run sweep
              </button>
              <button
                v-else
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                title="Stops the sweep and silences the generator. The points already measured are kept."
                @click="cancelSweep"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Cancel
              </button>
            </div>
            <!-- The frequency response's trio, verbatim from the top of its old settings rail: Run and
                 Single for the chirp, Run sweep for the stepped sine (a run of minutes, so repeating it
                 is not a mode anyone wants), and Stop for both. -->
            <div v-else-if="isFrequencyResponse" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                v-if="isChirpResponse"
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="responseRunning || !!responseConfigPanel?.invalid"
                :title="responseConfigPanel?.invalid ?? 'Sweeps a chirp across the band and re-measures until you press Stop.'"
                @click="runFrequencyResponse(true)"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run
              </button>
              <button
                v-if="isChirpResponse"
                type="button"
                class="btn-run-single h-9 flex-none px-4"
                :disabled="responseRunning || !!responseConfigPanel?.invalid"
                :title="responseConfigPanel?.invalid ?? 'Measures the frequency response once and stops.'"
                @click="runFrequencyResponse(false)"
              >
                Single
              </button>
              <button
                v-if="isSteppedResponse"
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="responseRunning || !!steppedResponseConfigPanel?.invalid"
                :title="steppedResponseConfigPanel?.invalid ?? 'Steps a tone across the band, measuring level and phase at each point.'"
                @click="steppedResponseConfigPanel?.run()"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run sweep
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!responseRunning"
                title="Stops the measurement and silences the generator. The curves from the last completed pass stay on screen."
                @click="cancelFrequencyResponse"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <div v-else-if="isImpedance" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                v-if="!impedanceIsStepped"
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="impedanceRunning || !!impedanceConfigPanel?.invalid"
                :title="
                  impedanceConfigPanel?.invalid ??
                  'Sweeps a chirp through the reference resistor and re-measures until you press Stop.'
                "
                @click="runImpedance(true)"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run
              </button>
              <button
                type="button"
                :class="impedanceIsStepped ? 'btn-run-go' : 'btn-run-single'"
                class="h-9 flex-none px-4"
                :disabled="impedanceRunning || !!impedanceConfigPanel?.invalid"
                :title="impedanceConfigPanel?.invalid ?? 'Measures the impedance once and stops.'"
                @click="runImpedance(false)"
              >
                <svg
                  v-if="impedanceIsStepped"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M7 4l14 8-14 8V4z" />
                </svg>
                {{ impedanceIsStepped ? 'Run sweep' : 'Single' }}
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!impedanceRunning"
                title="Stops the measurement and silences the generator. The curve from the last completed pass stays on screen."
                @click="cancelImpedance"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <!-- SINGLE / STOP and no RUN (Joost, 2026-10-27): one impulse pass is a sweep of seconds,
                 a deconvolution and, with a decay view open, a whole surface recomputed, and the
                 result it replaces is the one being read. Alone, SINGLE is the button that starts
                 the measurement, which on every screen is the green one. -->
            <!-- Crosstalk's Run sweep / Stop, verbatim from the top of its old settings rail: the stepped
                 response's pair, this being the same kind of run, minutes long and single-shot. -->
            <div v-else-if="isCrosstalk" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="responseRunning || !!crosstalkConfigPanel?.invalid"
                :title="
                  crosstalkConfigPanel?.invalid ??
                  'Drives one channel with a tone stepped across the band and reads what leaks into the other.'
                "
                @click="crosstalkConfigPanel?.run()"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run sweep
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!responseRunning"
                title="Stops the measurement and silences the generator. Every point measured so far stays on screen."
                @click="cancelFrequencyResponse"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <!-- Output impedance's RUN SWEEP / CONTINUE / STOP, verbatim from the top of its old settings
                 rail. CONTINUE exists only while the run is paused for the load change, and takes RUN
                 SWEEP's slot then — one green button at a time. -->
            <div v-else-if="isOutputImpedance" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                v-if="!outputImpedanceWaiting"
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="outputImpedanceRunning || !!outputImpedanceConfigPanel?.invalid"
                :title="
                  outputImpedanceConfigPanel?.invalid ??
                  'Measures the gain with the load connected, pauses for you to remove it, then measures again.'
                "
                @click="outputImpedanceConfigPanel?.run()"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run sweep
              </button>
              <button
                v-else
                type="button"
                class="btn-run-go h-9 flex-none animate-pulse px-4"
                title="The first pass is done and the generator is silent. Change the load — leave the amplifier on — then press to measure the second pass."
                @click="continueOutputImpedance"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 4l10 8-10 8V4zM17 4h2v16h-2z" /></svg>
                Continue
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!outputImpedanceRunning"
                title="Stops the measurement and silences the generator. A run stopped before the second pass has no Zout to keep; one stopped during it keeps the pairs measured so far."
                @click="cancelOutputImpedance"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <!-- Potentiometer tracking's RUN / STOP. The run never ends on its own: STOP is how it is
                 finished, and what it measured stays on screen to be saved. -->
            <div v-else-if="isPotTracking" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="potTrackingRunning || !!potTrackingConfigPanel?.invalid"
                :title="
                  potTrackingConfigPanel?.invalid ??
                  'Sets up, takes the reference, then follows both channels until you stop it. Turn the pot slowly down to its end stop and back.'
                "
                @click="potTrackingConfigPanel?.run()"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!potTrackingRunning"
                title="Stops tracking and silences the generator. The curve stays on screen to be saved."
                @click="cancelPotTracking"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <!-- The monitor's RUN / STOP. A run with a duration ends on its own; Stop ends it sooner, or
                 ends one set to go on until stopped, and what it read stays on screen to be saved. -->
            <div v-else-if="isMonitor" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="monitorRunning || !!monitorConfigPanel?.invalid"
                :title="monitorConfigPanel?.invalid ?? 'Holds the stimulus on and takes a reading every interval for as long as the run is set to last.'"
                @click="monitorConfigPanel?.run()"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!monitorRunning"
                title="Stops the run and silences the generator. Every reading taken stays on screen to be saved."
                @click="cancelMonitor"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <!-- Input-referred noise: RUN, then CONTINUE in its place at each pause (the input shorted,
                 and the analyzer's own inputs shorted when the floor is asked for), and STOP. -->
            <div v-else-if="isInputNoise" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                v-if="!inputNoiseWaiting"
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="inputNoiseRunning || !!inputNoiseConfigPanel?.invalid"
                :title="
                  inputNoiseConfigPanel?.invalid ??
                  'Measures the gain with the generator driving the DUT, pauses for you to short its input, then captures its output noise.'
                "
                @click="inputNoiseConfigPanel?.run()"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run
              </button>
              <button
                v-else
                type="button"
                class="btn-run-go h-9 flex-none animate-pulse px-4"
                :title="inputNoiseWaitingFor ?? 'The generator is silent. Press to go on.'"
                @click="continueInputNoise"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 4l10 8-10 8V4zM17 4h2v16h-2z" /></svg>
                Continue
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!inputNoiseRunning"
                title="Stops the measurement and silences the generator. A run stopped before the noise pass has nothing to keep."
                @click="cancelInputNoise"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <div v-else-if="isCmrr" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                v-if="!cmrrWaiting"
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="cmrrRunning || !!cmrrConfigPanel?.invalid"
                :title="
                  cmrrConfigPanel?.invalid ??
                  'Sweeps the DUT driven differentially, pauses for you to tie its hot and cold inputs together, then sweeps the tied pair.'
                "
                @click="cmrrConfigPanel?.run()"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run sweep
              </button>
              <button
                v-else
                type="button"
                class="btn-run-go h-9 flex-none animate-pulse px-4"
                :title="cmrrWaitingFor ?? 'The generator is silent. Press to go on.'"
                @click="continueCmrr"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 4l10 8-10 8V4zM17 4h2v16h-2z" /></svg>
                Continue
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!cmrrRunning"
                title="Stops the measurement and silences the generator. A run stopped before the common-mode pass has nothing to keep."
                @click="cancelCmrr"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <div v-else-if="isWowFlutter" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="wowFlutterRunning || !!wowFlutterConfigPanel?.invalid"
                :title="wowFlutterConfigPanel?.invalid ?? 'Reads the test tone for the time set, then analyses its speed. Stop ends it early and keeps what was read.'"
                @click="wowFlutterConfigPanel?.run()"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!wowFlutterRunning"
                title="Stops the run and keeps what it read: the figures are those of the time captured, if it holds at least the standards' five seconds past the settle."
                @click="cancelWowFlutter"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <div v-else-if="isImpulseResponse" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="impulseRunning || !!impulseConfigPanel?.invalid"
                :title="impulseConfigPanel?.invalid ?? 'Measures the impulse response once and stops.'"
                @click="runImpulseResponse(false)"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Single
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!impulseRunning"
                title="Stops the measurement and silences the generator. The last completed pass stays on screen."
                @click="cancelImpulseResponse"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <!-- AUTOSET and FORCE TRIGGER as light buttons before the run trio (HANDOVER.md §3.4): what
                 Autoset writes crosses two panels, and Force is what gives it something to read on a
                 Normal run nothing is crossing. Run arms in whatever mode is staged; SINGLE captures
                 one record and holds it whatever the Mode says, as a bench scope's own Single does. -->
            <div v-else-if="isOscilloscope" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">
              <button
                type="button"
                class="btn-panel-accent h-9 w-auto flex-none px-3"
                :disabled="!scopeExtremes"
                :title="
                  scopeExtremes
                    ? 'Fits the vertical to the signal, sets the timebase to about three of its cycles and the trigger to the middle of it, and shows the whole record.'
                    : 'Capture something first — Autoset reads the record on screen.'
                "
                @click="autosetOscilloscope"
              >
                Autoset
              </button>
              <button
                type="button"
                class="btn-panel-accent h-9 w-auto flex-none px-3"
                :disabled="!scopeCanForceTrigger"
                :title="
                  scopeCanForceTrigger
                    ? 'Captures a record now, without waiting for a trigger. For a run whose level nothing is crossing: the record is drawn flagged Untriggered, and the run then goes on waiting.'
                    : scopeMode === 'Roll' && scopeRunning
                      ? 'Roll has no trigger to force — it draws the newest window continuously.'
                      : 'Press Run or Single first — there is no trigger to force on a stopped scope.'
                "
                @click="forceOscilloscopeTrigger"
              >
                Force trigger
              </button>
              <button
                type="button"
                class="btn-run-go h-9 flex-none px-4"
                :disabled="scopeRunning || scopeStimulus.levelProbe.settling || !!scopeConfigPanel?.invalid"
                :title="
                  scopeStimulus.levelProbe.settling
                    ? 'Setting the level…'
                    : (scopeConfigPanel?.invalid ?? 'Arms the trigger in the staged mode and keeps capturing.')
                "
                @click="scopeConfigPanel?.run()"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l14 8-14 8V4z" /></svg>
                Run
              </button>
              <button
                type="button"
                class="btn-run-single h-9 flex-none px-4"
                :disabled="scopeRunning || scopeStimulus.levelProbe.settling || !!scopeConfigPanel?.invalid"
                :title="
                  scopeStimulus.levelProbe.settling
                    ? 'Setting the level…'
                    : (scopeConfigPanel?.invalid ?? 'Captures one record and holds it, whatever the Mode dropdown says.')
                "
                @click="scopeConfigPanel?.run(true)"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="7" /></svg>
                Single
              </button>
              <button
                type="button"
                class="btn-run-stop h-9 flex-none px-4"
                :disabled="!scopeRunning"
                title="Stops the run and silences the generator. Whatever was last captured stays on screen."
                @click="cancelOscilloscopeRun"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" /></svg>
                Stop
              </button>
            </div>
            <!-- Separates what is selected from what can be done to it. Purely a rule: `aria-hidden`
                 so it is not read out as a control. -->
            <span class="mx-2 h-5 w-px shrink-0 bg-neutral-200 dark:bg-neutral-800" aria-hidden="true"></span>
            <button
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="!isCurrentTypeDirty"
              title="Save the current settings into this measurement."
              @click="saveCurrentType"
            >
              <ToolbarIcon name="save" />
              Save
            </button>
            <button
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-800"
              title="Save the current settings as a new measurement in this project; this one reverts to its own last-saved settings."
              @click="saveTypeAsOpen = true"
            >
              <ToolbarIcon name="save-as" tone="blue" />
              Save as…
            </button>
            <button
              v-if="!isSweepKind && !isFrequencyResponse && !isImpulseResponse && !isImpedance && !isCrosstalk && !isOutputImpedance && !isPotTracking && !isMonitor && !isInputNoise && !isCmrr && !isWowFlutter && !isOscilloscope"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="status?.acquiring"
              title="Saves the currently displayed (stopped) spectrum as a new measurement result — stop acquisition first."
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              Save measurement result
            </button>
            <button
              v-if="!isSweepKind && !isFrequencyResponse && !isImpulseResponse && !isImpedance && !isCrosstalk && !isOutputImpedance && !isPotTracking && !isMonitor && !isInputNoise && !isCmrr && !isWowFlutter && !isOscilloscope"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="status?.acquiring"
              title="Clears the currently displayed spectrum, oscilloscope trace and meters — stop acquisition first. Does not delete anything saved to History."
              @click="clearMeasurement"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <button
              v-if="isOscilloscope"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="scopeRunning || !scopeRecord"
              title="Saves the captured waveform as a new measurement result — every sample of it, not the decimated trace on screen."
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              Save waveform
            </button>
            <button
              v-if="isOscilloscope"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="scopeRunning"
              title="Throws the captured record away. Does not delete anything saved to History."
              @click="clearOscilloscopeRun"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <button
              v-if="isSweepKind"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="sweepRunning || sweepPoints.length === 0"
              title="Saves the sweep on screen as a new measurement result — one stored point per frequency. A cancelled sweep can be saved too."
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              Save sweep result
            </button>
            <button
              v-if="isFrequencyResponse || isCrosstalk"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="responseRunning || responseTraces.length === 0"
              :title="isCrosstalk ? 'Saves the crosstalk curves on screen as a new measurement result.' : 'Saves the curves on screen as a new measurement result, with their bandwidth readings.'"
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              {{ isCrosstalk ? 'Save crosstalk result' : 'Save response result' }}
            </button>
            <button
              v-if="isImpedance"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="impedanceRunning || impedanceTraces.length === 0 || impedanceShowsAStandard"
              :title="impedanceShowsAStandard
                ? 'The curve on screen is a calibration standard, which is kept with the measurement rather than saved as a result. Measure the DUT, then save that.'
                : 'Saves the impedance curve on screen as a new measurement result, together with the fixture calibration that produced it.'"
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              Save impedance result
            </button>
            <button
              v-if="isImpedance"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="impedanceRunning || impedanceTraces.length === 0"
              title="Clears the curve on screen — cancel a running measurement first. Does not delete anything saved to History, and leaves the settings and the calibration alone."
              @click="clearImpedance"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <button
              v-if="isOutputImpedance"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="outputImpedanceRunning || !outputImpedanceTrace"
              title="Saves the output-impedance curve on screen as a new measurement result, with the two gain passes it was derived from."
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              Save output impedance result
            </button>
            <button
              v-if="isOutputImpedance"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="outputImpedanceRunning || !outputImpedanceTrace"
              title="Clears the curve on screen — cancel a running measurement first. Does not delete anything saved to History, and leaves the settings alone."
              @click="clearOutputImpedance"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <button
              v-if="isPotTracking"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="potTrackingRunning || !potTrackingStatus || potTrackingStatus.pointCount === 0"
              title="Saves the run on screen as a new measurement result: every record, with the reference it was measured from."
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              Save tracking result
            </button>
            <button
              v-if="isPotTracking"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="potTrackingRunning || !potTrackingStatus || potTrackingStatus.pointCount === 0"
              title="Clears the curve on screen — stop the run first. Does not delete anything saved to History, and leaves the settings alone."
              @click="clearPotTracking"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <button
              v-if="isMonitor"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="monitorRunning || !monitorStatus || monitorStatus.pointCount === 0"
              title="Saves the run on screen as a new measurement result: every reading, both inputs, the range each was taken on."
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              Save monitor result
            </button>
            <button
              v-if="isMonitor"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="monitorRunning || !monitorStatus || monitorStatus.pointCount === 0"
              title="Clears the readings on screen — stop the run first. Does not delete anything saved to History, and leaves the settings alone."
              @click="clearMonitor"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <button
              v-if="isInputNoise"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="inputNoiseRunning || !inputNoiseStatus?.curves"
              title="Saves the run on screen as a new measurement result: the gain, the output and input-referred densities, the floor if captured, and every reading."
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              Save noise result
            </button>
            <button
              v-if="isInputNoise"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="inputNoiseRunning || !inputNoiseStatus?.curves"
              title="Clears the curves on screen — stop the run first. Does not delete anything saved to History, and leaves the settings alone."
              @click="clearInputNoise"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <button
              v-if="isWowFlutter"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="wowFlutterRunning || !wowFlutterHasLive"
              title="Saves the run on screen as a new measurement result: the speed deviation itself, so it can be analysed again, re-weighted and exported."
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              Save wow & flutter result
            </button>
            <button
              v-if="isWowFlutter"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="wowFlutterRunning || !wowFlutterHasLive"
              title="Clears the run on screen — stop it first. Does not delete anything saved to History, and leaves the settings alone."
              @click="clearWowFlutter"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <button
              v-if="isCmrr"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="cmrrRunning || !cmrrStatus?.curves"
              title="Saves the run on screen as a new measurement result: both passes' gains for each input, and which points were at the floor."
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              Save CMRR result
            </button>
            <button
              v-if="isCmrr"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="cmrrRunning || !cmrrStatus?.curves"
              title="Clears the curves on screen — stop the run first. Does not delete anything saved to History, and leaves the settings alone."
              @click="clearCmrr"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <button
              v-if="isImpulseResponse"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="impulseRunning || impulseTraces.length === 0"
              title="Saves the impulse response on screen as a new measurement result, with its gated curves and harmonic distortion."
              @click="openSaveDialog"
            >
              <ToolbarIcon name="save-result" tone="green" />
              Save impulse result
            </button>
            <button
              v-if="isImpulseResponse"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="impulseRunning || impulseTraces.length === 0"
              title="Clears what is on screen — cancel a running measurement first. Does not delete anything saved to History, and leaves the settings alone."
              @click="clearImpulseResponse"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <button
              v-if="isFrequencyResponse || isCrosstalk"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="responseRunning || responseTraces.length === 0"
              title="Clears the curves on screen — cancel a running measurement first. Does not delete anything saved to History, and leaves the settings alone."
              @click="clearFrequencyResponse"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <!-- The sweep screen's Clear, in the same slot and the same shape as the FFT screen's
                 above. Disabled while a sweep runs for the same reason CANCEL exists separately:
                 stopping a sweep and discarding its points are different intentions, and a sweep
                 that took two minutes should not be thrown away by one stray click. -->
            <button
              v-if="isSweepKind"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="sweepRunning || sweepPoints.length === 0"
              title="Clears the sweep on screen and its preview traces — cancel a running sweep first. Does not delete anything saved to History, and leaves the sweep settings alone."
              @click="clearSweep"
            >
              <ToolbarIcon name="clear" tone="red" />
              Clear
            </button>
            <!-- The two exports, on every screen whose chart can produce them (the Screenshot) or
                 on every screen at all (the Report — a kind without a chart builder yet still gets
                 its description and settings). Both read what is on screen, so a running
                 measurement disables them the way Save does. -->
            <button
              v-if="reportHasChart(currentType?.kind)"
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="!screenshotAvailable"
              title="The chart on screen — whichever view or projection is showing — as a PNG in the light colour scheme, at the zoom shown: to the clipboard or a file, at a chosen size, with a title and the date if wanted."
              @click="screenshotDialogOpen = true"
            >
              <ToolbarIcon name="screenshot" tone="violet" />
              Screenshot
            </button>
            <button
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
              :disabled="!currentType || responseRunning || sweepRunning || impedanceRunning || impulseRunning || outputImpedanceRunning || potTrackingRunning || monitorRunning || inputNoiseRunning || cmrrRunning || wowFlutterRunning"
              title="A PDF report of what is on screen: chart, notes, settings and readings, as chosen. Stored results have their own Report button in History details."
              @click="openReport(null)"
            >
              <ToolbarIcon name="report" tone="amber" />
              Report…
            </button>
            <!-- Shortcut into the manual chapter for whichever kind is selected. It sits in this
                 toolbar rather than in each screen's own template because the toolbar is the one
                 row every screen shares, so the button is in the same place everywhere: the far right
                 of the row, clear of the save buttons.

                 It is drawn as `HeaderIcon`'s About glyph is — the mark's own blue, filled with the
                 same colour at 18 % — because it is the fourth way into the manual and should read
                 as one of that set rather than as a grey outline beside the toolbar's tinted icons.
                 Literal hues with no dark-theme twin, for the reason that component gives: #2563eb
                 is light enough to carry on either ground, and a second value would be one more to
                 keep in step. 28 px rather than 36: it is a shortcut, not an action. -->
            <button
              type="button"
              class="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#2563eb]/40 bg-[#2563eb]/[0.18] text-xs font-semibold text-[#2563eb] hover:bg-[#2563eb]/30"
                            :aria-label="`Help for ${currentType?.kind ? currentType.name : 'this measurement'}`"
              title="Open this measurement's chapter of the manual."
              @click="openManualForKind(currentType?.kind)"
            >
              ?
            </button>
          </div>

          <!-- THD vs frequency screen: sweep settings rail on the left, the result chart in the
               center, display options on the right. RUN SWEEP sits at the top of the rail, in the
               same slot and the same shape as the FFT screen's RUN, so the button that starts a
               measurement is in one place whichever screen you are on. It drives SweepConfigPanel
               through its exposed run(), which keeps the form and its validation in the panel. -->
          <!-- Frequency response (chirp): the same three-column shape as the sweep screen, so RUN,
               the history list and the display rail all sit where they do everywhere else. What
               differs is the middle — one continuous curve rather than stepped points — and the
               Measurements readout under the settings, which the sweeps have no equivalent of. -->
          <!-- Impulse response: the same three-column shape as the response and sweep screens, so
               RUN, the history list and the display rail sit where they do everywhere else. What
               differs is the middle, which shows one of three things the same measurement produced —
               the impulse itself on a linear time axis, the gated magnitude and phase off it, or the
               harmonic distortion pulled out of the stretch of record the frequency-response
               measurement discards. -->
          <template v-if="isImpulseResponse">
            <IconRailLayout :items="IMPULSE_RAIL_ITEMS">
              <template #item-stimulus>
                <ImpulseResponseConfigPanel
                  ref="impulseConfigPanel"
                  :running="impulseRunning"
                  :min-stimulus-frequency-hz="ranges?.minStimulusFrequencyHz ?? 0"
                  :clock-drift-ppm="ranges?.clockDriftPpm ?? null"
                  :clock-drift-measured-utc="ranges?.clockDriftMeasuredUtc ?? null"
                  :bench-has-two-clocks="ranges?.benchHasTwoClocks ?? false"
                  :drift-residual="impulseDriftResidual"
                  :reference="impulseReference"
                  :stimulus-sample-rates-hz="ranges?.stimulusSampleRatesHz"
                  :generator-rate-override-hz="ranges?.generatorRateOverrideHz ?? 0"
                  :output-ranges-dbv="generatorLevelRanges"
                  @capture-reference="loopbackDialogOpen = true"
                />
              </template>
              <template #item-display>
                <ImpulseResponseDisplayPanel
                  ref="impulseDisplayPanel"
                  :surface3d="decayUses3d"
                  v-model:view="impulseView"
                  v-model:normalised-impulse="impulseNormalised"
                  v-model:show-phase="impulseShowPhase"
                  v-model:show-coherence="impulseShowCoherence"
                  v-model:thick-lines="impulseThickLines"
                  v-model:show-data-points="impulseShowDataPoints"
                  v-model:harmonic-orders="impulseHarmonicOrders"
                  v-model:y-top-db="impulseYTopDb"
                  v-model:y-bottom-db="impulseYBottomDb"
                  v-model:time-from-ms="impulseTimeFromMs"
                  v-model:time-to-ms="impulseTimeToMs"
                  v-model:freq-from-hz="impulseFreqFromHz"
                  v-model:freq-to-hz="impulseFreqToHz"
                  v-model:decay-freq-to-hz="impulseDecayFreqToHz"
                  v-model:delay-view="impulseDelayView"
                  v-model:delay-top-us="impulseDelayTopUs"
                  v-model:delay-bottom-us="impulseDelayBottomUs"
                  v-model:decay-mode="impulseDecayMode"
                  v-model:decay-palette="impulseDecayPalette"
                  v-model:decay-colored-curves="impulseDecayColoredCurves"
                  v-model:decay-filled="impulseDecayFilled"
                  v-model:decay-mesh-frequency="impulseDecayMeshFrequency"
                  v-model:decay-mesh-time="impulseDecayMeshTime"
                  v-model:decay-range-db="impulseDecayRangeDb"
                  v-model:csd-fft-length="impulseCsdFftLength"
                  v-model:csd-span-ms="impulseCsdSpanMs"
                  v-model:csd-slices="impulseCsdSlices"
                  v-model:csd-start-before-peak-ms="impulseCsdStartBeforePeakMs"
                  v-model:csd-window-mode="impulseCsdWindowMode"
                  v-model:csd-rise-time-ms="impulseCsdRiseTimeMs"
                  v-model:burst-max-periods="impulseBurstMaxPeriods"
                  v-model:burst-points-per-period="impulseBurstPointsPerPeriod"
                  v-model:burst-resolution="impulseBurstResolution"
                />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <!-- The view's own caption, above the chart rather than under it: the height fit
                     reserves what is above a chart and the drawer's strip below it, so a caption
                     under the chart pushed that strip off the bottom of the window (2026-12-09). -->
                <!-- Why the harmonics view is empty, when it is empty for a reason the screen can
                     name. A noise run produces no harmonic curves at all, so without this the view
                     draws nothing and the Autofit button beside it sits disabled, both correct and
                     neither saying so — reported 2026-10-26 as the display not working any more. -->
                <p
                  v-if="impulseView === 'Harmonics' && harmonicsNote"
                  class="text-[11px] text-neutral-500 dark:text-neutral-400"
                >
                  {{ harmonicsNote }}
                </p>

                <!-- What 0 dB means on each decay surface, the burst decay's full-depth limit and the
                     gate's resolution limit are on the chart card (ImpulseChartChrome): chips and
                     the legend row's line. As captions here they appeared once a surface had been
                     computed, after the height fit had measured, and pushed the drawer's strip off
                     the window (2026-12-09). -->

                <p v-if="impulseError" class="text-xs text-red-600 dark:text-red-400">{{ impulseError }}</p>
                <p v-else-if="impulseWarning" class="text-xs text-amber-700 dark:text-amber-400">{{ impulseWarning }}</p>

                <ImpulseResponseChart
                  chrome
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  v-if="impulseView === 'Impulse'"
                  ref="impulseChart"
                  :impulse="impulseTrace"
                  :overlays="visibleImpulseOverlays"
                  :normalised="impulseNormalised"
                  :thick-lines="impulseThickLines"
                  :time-from-ms="impulseTimeFromMs"
                  @axis-window="onImpulseTimeAxisWindow"
                  :time-to-ms="impulseTimeToMs"
                  :y-top-db="impulseYTopDb"
                  :y-bottom-db="impulseYBottomDb"
                >
                  <template #chrome="z">
                    <ImpulseChartChrome
                      :run-tone="impulseTone"
                      :run-label="impulseStatusHeadline"
                      :run-done="impulseAveragesTaken"
                      :run-total="impulseAverageCount"
                      :run-detail="impulseRunDetail"
                      :run-settings="impulseRunSettings"
                      :status="impulseStatus"
                      :live-drawn="impulseLiveDrawn"
                      :surface3d="decayUses3d"
                      :csd-fft-length="impulseCsdFftLength"
                      :burst-resolution="impulseBurstResolution"
                      :burst-full-depth-hz="impulseBurstFullDepthHz"
                      :burst-max-periods="impulseBurstMaxPeriods"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :current-window="z.currentWindow"
                      :expand-target="z.root"
                      :can-autofit="!!impulseDisplayPanel?.canAutofit"
                      :autofit-title="impulseDisplayPanel?.autofitTitle"
                      :time-from-ms="impulseTimeFromMs"
                      :time-to-ms="impulseTimeToMs"
                      :freq-from-hz="impulseFreqFromHz"
                      :freq-to-hz="impulseFreqToHz"
                      :y-top-db="impulseYTopDb"
                      :y-bottom-db="impulseYBottomDb"
                      :overlays="overlays"
                      :drawn-overlays="impulseDrawnOverlays"
                      v-model:view="impulseView"
                      v-model:thick-lines="impulseThickLines"
                      v-model:normalised="impulseNormalised"
                      v-model:show-phase="impulseShowPhase"
                      v-model:show-coherence="impulseShowCoherence"
                      v-model:show-data-points="impulseShowDataPoints"
                      v-model:harmonic-orders="impulseHarmonicOrders"
                      v-model:decay-mode="impulseDecayMode"
                      v-model:decay-filled="impulseDecayFilled"
                      v-model:decay-colored-curves="impulseDecayColoredCurves"
                      v-model:decay-mesh-frequency="impulseDecayMeshFrequency"
                      v-model:decay-mesh-time="impulseDecayMeshTime"
                      v-model:rotation-deg="impulseDecayRotationDeg"
                      v-model:depth-percent="impulseDecayDepthPercent"
                      v-model:move-x="impulseDecayMoveX"
                      v-model:move-y="impulseDecayMoveY"
                      v-model:magnification="impulseDecayMagnification"
                      v-model:explode-z="impulseDecayExplodeZ"
                      v-model:energy-band-hz="impulseEnergyBandHz"
                      @autofit="impulseDisplayPanel?.autofit()"
                      @back="z.back()"
                      @reset="z.reset()"
                      @set-axis="onImpulseSetAxis"
                    />
                  </template>
                </ImpulseResponseChart>
                <!-- The gated magnitude and phase are the same curves a frequency response produces,
                     so they are drawn by the same chart rather than a second one that would have to
                     be kept in step with it.

                     It takes the history overlays for the same reason: a saved impulse result stores
                     its gated magnitude and phase as response_trace rows, and addOverlay already
                     reads them into responseTraces for exactly this chart. Passing [] here is what
                     made the History checkbox on an impulse type do nothing visible anywhere. The
                     time-domain view above still has none — the impulse itself is not a
                     response_trace row and is never loaded for an overlay. -->
                <FrequencyResponseChart
                  chrome
                  v-else-if="impulseView === 'Response'"
                  ref="impulseResponseChart"
                  run-label="Single"
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  :annotation-view="'Response'"
                  :traces="impulseTraces"
                  :overlays="visibleImpulseResponseOverlays"
                  view="Gain"
                  :show-left="true"
                  :show-right="false"
                  :show-phase="impulseShowPhase"
                  :show-coherence="impulseShowCoherence"
                  :show-one-db="false"
                  :show-three-db="false"
                  :thick-lines="impulseThickLines"
                  :show-data-points="false"
                  :y-top-db="impulseYTopDb"
                  :y-bottom-db="impulseYBottomDb"
                  :y-top-dbv="impulseYTopDb"
                  :y-bottom-dbv="impulseYBottomDb"
                  :x-from-hz="impulseFreqFromHz"
                  @axis-window="onImpulseFreqAxisWindow"
                  :x-to-hz="impulseFreqToHz"
                  :delay-view="impulseDelayView"
                  :delay-top-us="impulseDelayTopUs"
                  :delay-bottom-us="impulseDelayBottomUs"
                  phase-kind="PerTrace"
                  :axis-titles="true"
                >
                  <template #chrome="z">
                    <ImpulseChartChrome
                      :run-tone="impulseTone"
                      :run-label="impulseStatusHeadline"
                      :run-done="impulseAveragesTaken"
                      :run-total="impulseAverageCount"
                      :run-detail="impulseRunDetail"
                      :run-settings="impulseRunSettings"
                      :status="impulseStatus"
                      :live-drawn="impulseLiveDrawn"
                      :surface3d="decayUses3d"
                      :csd-fft-length="impulseCsdFftLength"
                      :burst-resolution="impulseBurstResolution"
                      :burst-full-depth-hz="impulseBurstFullDepthHz"
                      :burst-max-periods="impulseBurstMaxPeriods"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :current-window="z.currentWindow"
                      :expand-target="z.root"
                      :can-autofit="!!impulseDisplayPanel?.canAutofit"
                      :autofit-title="impulseDisplayPanel?.autofitTitle"
                      :time-from-ms="impulseTimeFromMs"
                      :time-to-ms="impulseTimeToMs"
                      :freq-from-hz="impulseFreqFromHz"
                      :freq-to-hz="impulseFreqToHz"
                      :y-top-db="impulseYTopDb"
                      :y-bottom-db="impulseYBottomDb"
                      :overlays="overlays"
                      :drawn-overlays="impulseDrawnOverlays"
                      v-model:view="impulseView"
                      v-model:thick-lines="impulseThickLines"
                      v-model:normalised="impulseNormalised"
                      v-model:show-phase="impulseShowPhase"
                      v-model:show-coherence="impulseShowCoherence"
                      v-model:show-data-points="impulseShowDataPoints"
                      v-model:harmonic-orders="impulseHarmonicOrders"
                      v-model:decay-mode="impulseDecayMode"
                      v-model:decay-filled="impulseDecayFilled"
                      v-model:decay-colored-curves="impulseDecayColoredCurves"
                      v-model:decay-mesh-frequency="impulseDecayMeshFrequency"
                      v-model:decay-mesh-time="impulseDecayMeshTime"
                      v-model:rotation-deg="impulseDecayRotationDeg"
                      v-model:depth-percent="impulseDecayDepthPercent"
                      v-model:move-x="impulseDecayMoveX"
                      v-model:move-y="impulseDecayMoveY"
                      v-model:magnification="impulseDecayMagnification"
                      v-model:explode-z="impulseDecayExplodeZ"
                      v-model:energy-band-hz="impulseEnergyBandHz"
                      @autofit="impulseDisplayPanel?.autofit()"
                      @back="z.back()"
                      @reset="z.reset()"
                      @set-axis="onImpulseSetAxis"
                    />
                  </template>
                </FrequencyResponseChart>
                <ImpulseHarmonicsChart
                  chrome
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  v-else-if="impulseView === 'Harmonics'"
                  ref="impulseHarmonicsChart"
                  :harmonics="impulseHarmonics"
                  :overlays="visibleHarmonicOverlays"
                  :shown-orders="impulseHarmonicOrders"
                  :thick-lines="impulseThickLines"
                  :show-data-points="impulseShowDataPoints"
                  :freq-from-hz="impulseFreqFromHz"
                  @axis-window="onImpulseFreqAxisWindow"
                  :freq-to-hz="impulseFreqToHz"
                  :y-top-db="impulseYTopDb"
                  :y-bottom-db="impulseYBottomDb"
                >
                  <template #chrome="z">
                    <ImpulseChartChrome
                      :run-tone="impulseTone"
                      :run-label="impulseStatusHeadline"
                      :run-done="impulseAveragesTaken"
                      :run-total="impulseAverageCount"
                      :run-detail="impulseRunDetail"
                      :run-settings="impulseRunSettings"
                      :status="impulseStatus"
                      :live-drawn="impulseLiveDrawn"
                      :surface3d="decayUses3d"
                      :csd-fft-length="impulseCsdFftLength"
                      :burst-resolution="impulseBurstResolution"
                      :burst-full-depth-hz="impulseBurstFullDepthHz"
                      :burst-max-periods="impulseBurstMaxPeriods"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :current-window="z.currentWindow"
                      :expand-target="z.root"
                      :can-autofit="!!impulseDisplayPanel?.canAutofit"
                      :autofit-title="impulseDisplayPanel?.autofitTitle"
                      :time-from-ms="impulseTimeFromMs"
                      :time-to-ms="impulseTimeToMs"
                      :freq-from-hz="impulseFreqFromHz"
                      :freq-to-hz="impulseFreqToHz"
                      :y-top-db="impulseYTopDb"
                      :y-bottom-db="impulseYBottomDb"
                      :overlays="overlays"
                      :drawn-overlays="impulseDrawnOverlays"
                      v-model:view="impulseView"
                      v-model:thick-lines="impulseThickLines"
                      v-model:normalised="impulseNormalised"
                      v-model:show-phase="impulseShowPhase"
                      v-model:show-coherence="impulseShowCoherence"
                      v-model:show-data-points="impulseShowDataPoints"
                      v-model:harmonic-orders="impulseHarmonicOrders"
                      v-model:decay-mode="impulseDecayMode"
                      v-model:decay-filled="impulseDecayFilled"
                      v-model:decay-colored-curves="impulseDecayColoredCurves"
                      v-model:decay-mesh-frequency="impulseDecayMeshFrequency"
                      v-model:decay-mesh-time="impulseDecayMeshTime"
                      v-model:rotation-deg="impulseDecayRotationDeg"
                      v-model:depth-percent="impulseDecayDepthPercent"
                      v-model:move-x="impulseDecayMoveX"
                      v-model:move-y="impulseDecayMoveY"
                      v-model:magnification="impulseDecayMagnification"
                      v-model:explode-z="impulseDecayExplodeZ"
                      v-model:energy-band-hz="impulseEnergyBandHz"
                      @autofit="impulseDisplayPanel?.autofit()"
                      @back="z.back()"
                      @reset="z.reset()"
                      @set-axis="onImpulseSetAxis"
                    />
                  </template>
                </ImpulseHarmonicsChart>
                <!-- Both decay surfaces, drawn by one chart: they differ in what the depth axis
                     counts and in nothing about how it is drawn.

                     Two charts, one prop list. The 3D one is used where the Decay surfaces setting
                     allows it and the mode is a waterfall; for the sonogram, which is a flat
                     colour map, the Canvas 2D one draws. The two take the same props and expose
                     the same exportPng, so nothing downstream knows which is on screen — and
                     since 2026-10-30 a report renders through whichever of them this picks. -->
                <!-- Marked as one column of charts: every chart inside it is fitted from this
                     element's top rather than its own, so the stacked ones are the same height as
                     the primary instead of each reserving the charts above it and coming out at
                     the minimum. See CHART_STACK_ATTRIBUTE. -->
                <!-- The step response and the energy decay: one curve per run on screen, computed
                     server-side from each run's full-resolution impulse (ImpulseAnalysisChart). -->
                <ImpulseAnalysisChart
                  chrome
                  v-else-if="impulseView === 'Step' || impulseView === 'EnergyDecay'"
                  ref="impulseAnalysisChart"
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  :view="impulseView"
                  :curves="impulseAnalysisCurves"
                  :lines="impulseAnalysisLines"
                  :thick-lines="impulseThickLines"
                  :time-from-ms="impulseView === 'Step' ? impulseTimeFromMs : null"
                  :time-to-ms="impulseView === 'Step' ? impulseTimeToMs : null"
                  :empty-text="impulseAnalysisError ?? (impulseDecaySubjects.length === 0 ? 'Measure an impulse response, or tick a stored one in History.' : 'Computing…')"
                >
                  <template #chrome="z">
                    <ImpulseChartChrome
                      :run-tone="impulseTone"
                      :run-label="impulseStatusHeadline"
                      :run-done="impulseAveragesTaken"
                      :run-total="impulseAverageCount"
                      :run-detail="impulseRunDetail"
                      :run-settings="impulseRunSettings"
                      :status="impulseStatus"
                      :live-drawn="impulseLiveDrawn"
                      :surface3d="decayUses3d"
                      :csd-fft-length="impulseCsdFftLength"
                      :burst-resolution="impulseBurstResolution"
                      :burst-full-depth-hz="impulseBurstFullDepthHz"
                      :burst-max-periods="impulseBurstMaxPeriods"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :current-window="z.currentWindow"
                      :expand-target="z.root"
                      :can-autofit="impulseAnalysisCurves.length > 0"
                      :autofit-title="'Back to the window the curves fit.'"
                      :analysis-chips="impulseAnalysisChips"
                      :energy-octaves-hz="impulseEnergyOctavesHz"
                      v-model:energy-band-hz="impulseEnergyBandHz"
                      :time-from-ms="impulseTimeFromMs"
                      :time-to-ms="impulseTimeToMs"
                      :freq-from-hz="impulseFreqFromHz"
                      :freq-to-hz="impulseFreqToHz"
                      :y-top-db="impulseYTopDb"
                      :y-bottom-db="impulseYBottomDb"
                      :overlays="overlays"
                      :drawn-overlays="impulseDrawnOverlays"
                      v-model:view="impulseView"
                      v-model:thick-lines="impulseThickLines"
                      v-model:normalised="impulseNormalised"
                      v-model:show-phase="impulseShowPhase"
                      v-model:show-coherence="impulseShowCoherence"
                      v-model:show-data-points="impulseShowDataPoints"
                      v-model:harmonic-orders="impulseHarmonicOrders"
                      v-model:decay-mode="impulseDecayMode"
                      v-model:decay-filled="impulseDecayFilled"
                      v-model:decay-colored-curves="impulseDecayColoredCurves"
                      v-model:decay-mesh-frequency="impulseDecayMeshFrequency"
                      v-model:decay-mesh-time="impulseDecayMeshTime"
                      v-model:rotation-deg="impulseDecayRotationDeg"
                      v-model:depth-percent="impulseDecayDepthPercent"
                      v-model:move-x="impulseDecayMoveX"
                      v-model:move-y="impulseDecayMoveY"
                      v-model:magnification="impulseDecayMagnification"
                      v-model:explode-z="impulseDecayExplodeZ"
                      @autofit="impulseAnalysisChart?.resetZoom()"
                      @back="z.back()"
                      @reset="z.reset()"
                      @set-axis="onImpulseSetAxis"
                    />
                  </template>
                </ImpulseAnalysisChart>
                <div v-else data-chart-stack class="flex flex-col gap-1">
                <!-- The primary run's name, shown only once there is something to tell it from.
                     The stacked ones carry theirs below. -->
                <p
                  v-if="impulseDecayStacks"
                  class="text-[11px] font-medium text-neutral-500 dark:text-neutral-400"
                >
                  {{ impulseDecaySubjects[0]?.label }}
                </p>
                <DecaySurface3dChart
                  chrome
                  v-if="decayUses3d"
                  ref="impulseDecay3dChart"
                  :surface="impulseView === 'Csd' ? impulseCsdSurface : impulseBurstSurface"
                  :mode="impulseDecayMode"
                  :palette="impulseDecayPalette"
                  :colored-curves="impulseDecayColoredCurves"
                  :filled="impulseDecayFilled"
                  :mesh-frequency="impulseDecayMeshFrequency"
                  :mesh-time="impulseDecayMeshTime"
                  :rotation-deg="impulseDecayRotationDeg"
                  :depth-percent="impulseDecayDepthPercent"
                  :move-x="impulseDecayMoveX"
                  :move-y="impulseDecayMoveY"
                  :magnification="impulseDecayMagnification"
                  :explode-z="impulseDecayExplodeZ"
                  :range-db="impulseDecayRangeDb"
                  :thick-lines="impulseThickLines"
                  :computing="impulseDecayComputing"
                  :error="impulseDecayError"
                  empty-message="Measure an impulse response, and this draws its decay."
                >
                  <template #chrome="z">
                    <ImpulseChartChrome
                      :run-tone="impulseTone"
                      :run-label="impulseStatusHeadline"
                      :run-done="impulseAveragesTaken"
                      :run-total="impulseAverageCount"
                      :run-detail="impulseRunDetail"
                      :run-settings="impulseRunSettings"
                      :status="impulseStatus"
                      :live-drawn="impulseLiveDrawn"
                      :surface3d="decayUses3d"
                      :csd-fft-length="impulseCsdFftLength"
                      :burst-resolution="impulseBurstResolution"
                      :burst-full-depth-hz="impulseBurstFullDepthHz"
                      :burst-max-periods="impulseBurstMaxPeriods"
                      :zoomed="false"
                      :can-go-back="false"
                      :current-window="() => null"
                      :expand-target="z.root"
                      :can-autofit="!!impulseDisplayPanel?.canAutofit"
                      :autofit-title="impulseDisplayPanel?.autofitTitle"
                      :time-from-ms="impulseTimeFromMs"
                      :time-to-ms="impulseTimeToMs"
                      :freq-from-hz="impulseFreqFromHz"
                      :freq-to-hz="impulseFreqToHz"
                      :y-top-db="impulseYTopDb"
                      :y-bottom-db="impulseYBottomDb"
                      :overlays="overlays"
                      :drawn-overlays="impulseDrawnOverlays"
                      v-model:view="impulseView"
                      v-model:thick-lines="impulseThickLines"
                      v-model:normalised="impulseNormalised"
                      v-model:show-phase="impulseShowPhase"
                      v-model:show-coherence="impulseShowCoherence"
                      v-model:show-data-points="impulseShowDataPoints"
                      v-model:harmonic-orders="impulseHarmonicOrders"
                      v-model:decay-mode="impulseDecayMode"
                      v-model:decay-filled="impulseDecayFilled"
                      v-model:decay-colored-curves="impulseDecayColoredCurves"
                      v-model:decay-mesh-frequency="impulseDecayMeshFrequency"
                      v-model:decay-mesh-time="impulseDecayMeshTime"
                      v-model:rotation-deg="impulseDecayRotationDeg"
                      v-model:depth-percent="impulseDecayDepthPercent"
                      v-model:move-x="impulseDecayMoveX"
                      v-model:move-y="impulseDecayMoveY"
                      v-model:magnification="impulseDecayMagnification"
                      v-model:explode-z="impulseDecayExplodeZ"
                      v-model:energy-band-hz="impulseEnergyBandHz"
                      @autofit="impulseDisplayPanel?.autofit()"
                      
                      @set-axis="onImpulseSetAxis"
                    />
                  </template>
                </DecaySurface3dChart>
                <DecaySurfaceChart
                  chrome
                  v-else
                  ref="impulseDecayChart"
                  :surface="impulseView === 'Csd' ? impulseCsdSurface : impulseBurstSurface"
                  :mode="impulseDecayMode"
                  :palette="impulseDecayPalette"
                  :colored-curves="impulseDecayColoredCurves"
                  :filled="impulseDecayFilled"
                  :rotation-deg="impulseDecayRotationDeg"
                  :depth-percent="impulseDecayDepthPercent"
                  :range-db="impulseDecayRangeDb"
                  :thick-lines="impulseThickLines"
                  :computing="impulseDecayComputing"
                  :error="impulseDecayError"
                  empty-message="Measure an impulse response, and this draws its decay."
                  @update:rotation-deg="impulseDecayRotationDeg = $event"
                  @update:depth-percent="impulseDecayDepthPercent = $event"
                >
                  <template #chrome="z">
                    <ImpulseChartChrome
                      :run-tone="impulseTone"
                      :run-label="impulseStatusHeadline"
                      :run-done="impulseAveragesTaken"
                      :run-total="impulseAverageCount"
                      :run-detail="impulseRunDetail"
                      :run-settings="impulseRunSettings"
                      :status="impulseStatus"
                      :live-drawn="impulseLiveDrawn"
                      :surface3d="decayUses3d"
                      :csd-fft-length="impulseCsdFftLength"
                      :burst-resolution="impulseBurstResolution"
                      :burst-full-depth-hz="impulseBurstFullDepthHz"
                      :burst-max-periods="impulseBurstMaxPeriods"
                      :zoomed="false"
                      :can-go-back="false"
                      :current-window="() => null"
                      :expand-target="z.root"
                      :can-autofit="!!impulseDisplayPanel?.canAutofit"
                      :autofit-title="impulseDisplayPanel?.autofitTitle"
                      :time-from-ms="impulseTimeFromMs"
                      :time-to-ms="impulseTimeToMs"
                      :freq-from-hz="impulseFreqFromHz"
                      :freq-to-hz="impulseFreqToHz"
                      :y-top-db="impulseYTopDb"
                      :y-bottom-db="impulseYBottomDb"
                      :overlays="overlays"
                      :drawn-overlays="impulseDrawnOverlays"
                      v-model:view="impulseView"
                      v-model:thick-lines="impulseThickLines"
                      v-model:normalised="impulseNormalised"
                      v-model:show-phase="impulseShowPhase"
                      v-model:show-coherence="impulseShowCoherence"
                      v-model:show-data-points="impulseShowDataPoints"
                      v-model:harmonic-orders="impulseHarmonicOrders"
                      v-model:decay-mode="impulseDecayMode"
                      v-model:decay-filled="impulseDecayFilled"
                      v-model:decay-colored-curves="impulseDecayColoredCurves"
                      v-model:decay-mesh-frequency="impulseDecayMeshFrequency"
                      v-model:decay-mesh-time="impulseDecayMeshTime"
                      v-model:rotation-deg="impulseDecayRotationDeg"
                      v-model:depth-percent="impulseDecayDepthPercent"
                      v-model:move-x="impulseDecayMoveX"
                      v-model:move-y="impulseDecayMoveY"
                      v-model:magnification="impulseDecayMagnification"
                      v-model:explode-z="impulseDecayExplodeZ"
                      v-model:energy-band-hz="impulseEnergyBandHz"
                      @autofit="impulseDisplayPanel?.autofit()"
                      
                      @set-axis="onImpulseSetAxis"
                    />
                  </template>
                </DecaySurfaceChart>

                <!-- One chart per checked history item, stacked under the primary. A decay surface
                     is a heatmap and cannot overlay, so this is what comparing runs looks like
                     (asked for 2026-10-26). Only the two decay views: every other view on this
                     screen draws its runs as curves on one chart, which is better. Each carries
                     its run's name, and so does the primary once there is more than one of them —
                     four unlabelled surfaces are not a comparison. -->
                <template v-if="impulseDecayStacks">
                  <div v-for="subject in impulseDecayExtraSubjects" :key="subject.key" class="flex flex-col gap-1">
                    <p class="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">{{ subject.label }}</p>
                    <DecaySurface3dChart
                      v-if="decayUses3d"
                      :surface="impulseDecayExtraSurface(subject.measurementId)"
                      :mode="impulseDecayMode"
                      :palette="impulseDecayPalette"
                      :colored-curves="impulseDecayColoredCurves"
                      :filled="impulseDecayFilled"
                      :mesh-frequency="impulseDecayMeshFrequency"
                      :mesh-time="impulseDecayMeshTime"
                      :rotation-deg="impulseDecayRotationDeg"
                      :depth-percent="impulseDecayDepthPercent"
                      :move-x="impulseDecayMoveX"
                      :move-y="impulseDecayMoveY"
                      :magnification="impulseDecayMagnification"
                  :explode-z="impulseDecayExplodeZ"
                      :range-db="impulseDecayRangeDb"
                      :thick-lines="impulseThickLines"
                      :computing="false"
                      :error="null"
                      empty-message="Analysing this run…"
                    />
                    <DecaySurfaceChart
                      v-else
                      :surface="impulseDecayExtraSurface(subject.measurementId)"
                      :mode="impulseDecayMode"
                      :palette="impulseDecayPalette"
                      :colored-curves="impulseDecayColoredCurves"
                      :filled="impulseDecayFilled"
                      :rotation-deg="impulseDecayRotationDeg"
                      :depth-percent="impulseDecayDepthPercent"
                      :range-db="impulseDecayRangeDb"
                      :thick-lines="impulseThickLines"
                      :computing="false"
                      :error="null"
                      empty-message="Analysing this run…"
                    />
                  </div>
                </template>
                </div>

              </div>

              <ResultsDrawer :tabs="IMPULSE_DRAWER_TABS">
                <template #tab-measurement>
                  <ImpulseMeasurementSummary />
                </template>
                <template #tab-acoustics>
                  <ImpulseAcousticsPanel
                    :step="impulsePrimaryStep"
                    :energy="impulsePrimaryEnergy"
                    :subject="impulseDecaySubjects[0]?.label ?? null"
                    :error="impulseAnalysisError"
                  />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel v-if="impulseAnnotationTable.length" :views="impulseAnnotationTable" />
                  <p v-else class="p-3 text-[12px] text-neutral-500 dark:text-neutral-400">
                    The decay surfaces carry no notes. Switch to the impulse, the gated response or the
                    harmonics to annotate them.
                  </p>
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable :impulse-runs="impulseHistoryRuns" @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>

            <LoopbackReferenceDialog
              :open="loopbackDialogOpen"
              :defaults="impulseConfigPanel?.referenceCaptureDefaults() ?? { frequencySpanHz: 96000, resolutionMultiplier: 1, chirpStartHz: 2 }"
              :stimulus-sample-rates-hz="ranges?.stimulusSampleRatesHz"
              @close="loopbackDialogOpen = false"
              @captured="onLoopbackCaptured"
            />
          </template>

          <template v-else-if="isFrequencyResponse">
            <!-- The icon-rail frame (HANDOVER.md §3.3, layout/responseRailItems.ts): the measurement's
                 settings and the stability margins under Setup, the axis windows and the display
                 switches under View, the chart beside them and the results drawer under it. Run /
                 Single / Stop are in the measurement bar. -->
            <IconRailLayout :items="RESPONSE_RAIL_ITEMS">
              <template #item-generator>
                <FrequencyResponseConfigPanel
                  v-if="isChirpResponse"
                  ref="responseConfigPanel"
                  :running="responseRunning"
                  :min-stimulus-frequency-hz="ranges?.minStimulusFrequencyHz ?? 0"
                  :stimulus-sample-rates-hz="ranges?.stimulusSampleRatesHz"
                  :generator-rate-override-hz="ranges?.generatorRateOverrideHz ?? 0"
                  :output-ranges-dbv="generatorLevelRanges"
                  :clock-drift-ppm="ranges?.clockDriftPpm ?? null"
                  :clock-drift-measured-utc="ranges?.clockDriftMeasuredUtc ?? null"
                  :bench-has-two-clocks="ranges?.benchHasTwoClocks ?? false"
                  :drift-residual="responseDriftResidual"
                  :reference="responseReference"
                />
                <SteppedResponseConfigPanel
                  v-else
                  ref="steppedResponseConfigPanel"
                  :running="responseRunning"
                  :sweep-sample-rates-hz="ranges?.sweepSampleRatesHz"
                  :output-ranges-dbv="generatorLevelRanges"
                  @run="runSteppedResponse"
                />

              </template>
              <!-- Margins belong to the contour views; under the other three the item stays, saying
                   where they are read, so a pin on it survives a projection change. -->
              <template #item-stability>
                <ResponseStabilityPanel
                  v-if="(activeResponseProjection === 'Nyquist' || activeResponseProjection === 'Nichols') && responsePolarChart"
                  :margins="responsePolarChart.margins"
                  :radius-mode="responseNyquistRadius"
                  :projection="activeResponseProjection"
                  v-model:invert-sign="responseInvertLoopSign"
                />
                <CollapsibleSection v-else title="Stability">
                  <p class="text-[12.5px] text-neutral-600 dark:text-neutral-400">
                    Phase and gain margins are read off the Nyquist and Nichols views. Pick one of them
                    under Display › Projection to see them.
                  </p>
                </CollapsibleSection>
              </template>
              <!-- One FrequencyResponseDisplayPanel per View item, each drawing its own sections. -->
              <template v-for="section in RESPONSE_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>
                <FrequencyResponseDisplayPanel
                  :ref="(el) => onResponseDisplayPanel(section, el)"
                  :section="section"
                  :allow-coherence="isChirpResponse"
                  v-model:view="responseView"
                  v-model:projection="responseProjection"
                  v-model:nyquist-radius="responseNyquistRadius"
                  v-model:nyquist-radius-floor-db="responseNyquistRadiusFloorDb"
                  v-model:nichols-auto-gain="responseNicholsAutoGain"
                  v-model:nichols-top-db="responseNicholsTopDb"
                  v-model:nichols-bottom-db="responseNicholsBottomDb"
                  v-model:pole-zero-auto-window="responsePoleZeroAutoWindow"
                  v-model:pole-zero-x-min-hz="responsePoleZeroXMinHz"
                  v-model:pole-zero-x-max-hz="responsePoleZeroXMaxHz"
                  v-model:pole-zero-y-min-hz="responsePoleZeroYMinHz"
                  v-model:pole-zero-y-max-hz="responsePoleZeroYMaxHz"
                  :auto-window="responsePolarChart?.autoWindow ?? null"
                  v-model:show-fitted-model="responseShowFittedModel"
                  v-model:hide-out-of-band-roots="responseHideOutOfBandRoots"
                  v-model:surface-scale="responseSurfaceScale"
                  v-model:surface-mode="responseSurfaceMode"
                  v-model:restore-delay="responseRestoreDelay"
                  v-model:show-left="responseShowLeft"
                  v-model:show-right="responseShowRight"
                  v-model:show-phase="responseShowPhase"
                  v-model:show-coherence="responseShowCoherence"
                  v-model:thick-lines="responseThickLines"
                  v-model:show-data-points="responseShowDataPoints"
                  v-model:y-top-db="responseYTopDb"
                  v-model:y-bottom-db="responseYBottomDb"
                  v-model:y-top-dbv="responseYTopDbv"
                  v-model:y-bottom-dbv="responseYBottomDbv"
                  v-model:level-unit="responseLevelUnit"
                  v-model:x-from-hz="responseXFromHz"
                  v-model:x-to-hz="responseXToHz"
                  v-model:delay-view="responseDelayView"
                  v-model:delay-top-us="responseDelayTopUs"
                  v-model:delay-bottom-us="responseDelayBottomUs"
                  v-model:autofit-on-done="responseAutofitOnDone"
                  v-model:target="responseTarget"
                />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <p v-if="responseError" class="text-xs text-red-600 dark:text-red-400">{{ responseError }}</p>
                <p v-else-if="responseWarning" class="text-xs text-amber-700 dark:text-amber-400">{{ responseWarning }}</p>

                <!-- show-coherence is forced off for a stepped run whatever the stored preference
                     says: its coherence is 1.0 by construction, so drawing it would be a flat line
                     claiming a measurement nobody made. -->
                <FrequencyResponseChart
                  v-if="activeResponseProjection === 'Bode'"
                  ref="responseChart"
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  :annotation-view="'Bode'"
                  :run-label="isSteppedResponse ? 'Run sweep' : 'Run'"
                  :traces="responseTraces"
                  :overlays="visibleResponseOverlays"
                  :view="responseView"
                  :show-left="responseShowLeft"
                  :show-right="!responseRightChannelIsReference && responseShowRight"
                  :show-phase="responsePhaseAvailable && responseShowPhase"
                  :phase-kind="effectiveResponsePhaseKind"
                  :show-coherence="isChirpResponse && responseShowCoherence"
                  :show-one-db="responseShowOneDb"
                  :show-three-db="responseShowThreeDb"
                  :thick-lines="responseThickLines"
                  :show-data-points="responseShowDataPoints"
                  :y-top-db="responseYTopDb"
                  :y-bottom-db="responseYBottomDb"
                  :y-top-dbv="responseYTopDbv"
                  :y-bottom-dbv="responseYBottomDbv"
                  :level-unit="responseLevelUnit"
                  :x-from-hz="responseXFromHz"
                  @axis-window="onResponseAxisWindow"
                  :x-to-hz="responseXToHz"
                  :delay-view="responsePhaseAvailable ? responseDelayView : 'None'"
                  :delay-top-us="responseDelayTopUs"
                  :delay-bottom-us="responseDelayBottomUs"
                  :restore-delay="responseRestoreDelay"
                  :latency-samples="responseLatencySamples"
                  :sample-rate-hz="responseSampleRateHz"
                  :axis-titles="true"
                  :pinned-x="pinnedResponseHz"
                  :target="responseTarget"
                  @cursor-x="onResponseCursorX"
                  @cursor-pin="onResponseCursorPin"
                  chrome
                >
                  <!-- The card's status strip, toolbar and legend row (ResponseChartChrome), drawn inside the
                       chart so its expand and its height fit take them in; the slot hands up its zoom. -->
                  <template #chrome="z">
                    <ResponseChartChrome
                      :level-note="responseLevelNote"
                      :run-tone="responseTone"
                      :run-label="responseStatusHeadline"
                      :run-done="responseDone"
                      :run-total="responseTotal"
                      :run-detail="responseRunDetail"
                      :run-settings="responseRunSettings"
                      :has-data="responseTraces.length > 0"
                      :complex-available="responseComplexOffered"
                      :projection-hint="responseProjectionHint"
                      :active-projection="activeResponseProjection"
                      :margins="responsePolarChart?.margins ?? null"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :current-window="z.currentWindow"
                      :x-from-hz="responseXFromHz"
                      :x-to-hz="responseXToHz"
                      :level="responseSetAxisLevel"
                      :allow-coherence="isChirpResponse"
                      :phase-available="responsePhaseAvailable"
                      :right-is-reference="responseRightChannelIsReference"
                      :overlays="overlays"
                      :screen="isSteppedResponse ? 'SteppedResponse' : 'Response'"
                      :gain-view="responseView === 'Gain'"
                      :target-readings="responseTargetReadings"
                      v-model:target="responseTarget"
                      v-model:projection="responseProjection"
                      v-model:show-left="responseShowLeft"
                      v-model:show-right="responseShowRight"
                      v-model:show-phase="responseShowPhase"
                      v-model:show-coherence="responseShowCoherence"
                      v-model:show-fitted-model="responseShowFittedModel"
                      v-model:hide-out-of-band-roots="responseHideOutOfBandRoots"
                      v-model:nyquist-radius="responseNyquistRadius"
                      v-model:surface-scale="responseSurfaceScale"
                      v-model:thick-lines="responseThickLines"
                      v-model:show-data-points="responseShowDataPoints"
                      v-model:autofit-on-done="responseAutofitOnDone"
                      @autofit="autofitResponseChart"
                      @back="z.back()"
                      @reset="z.reset()"
                      @set-axis="onResponseSetAxis"
                    />
                  </template>
                </FrequencyResponseChart>
                <ResponseSPlaneChart
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  v-else-if="activeResponseProjection === 'SPlane'"
                  ref="responseSPlaneChart"
                  :run-label="isSteppedResponse ? 'Run sweep' : 'Run'"
                  :traces="responseTraces"
                  :overlays="visibleResponseOverlays"
                  :fit="responsePoleZeroPanel?.fit ?? null"
                  v-model:mode="responseSurfaceMode"
                  :thick-lines="responseThickLines"
                  :scale="responseSurfaceScale"
                  :hide-out-of-band-roots="responseHideOutOfBandRoots"
                  :invert-sign="responseInvertLoopSign"
                  :restore-delay="responseRestoreDelay"
                  :latency-samples="responseLatencySamples"
                  :sample-rate-hz="responseSampleRateHz"
                  :phase-kind="effectiveResponsePhaseKind"
                  :x-from-hz="responseXFromHz"
                  :x-to-hz="responseXToHz"
                  chrome
                >
                  <!-- The card's status strip, toolbar and legend row (ResponseChartChrome), drawn inside the
                       chart so its expand and its height fit take them in; the slot hands up its zoom. -->
                  <template #chrome="z">
                    <ResponseChartChrome
                      :level-note="responseLevelNote"
                      :run-tone="responseTone"
                      :run-label="responseStatusHeadline"
                      :run-done="responseDone"
                      :run-total="responseTotal"
                      :run-detail="responseRunDetail"
                      :run-settings="responseRunSettings"
                      :has-data="responseTraces.length > 0"
                      :complex-available="responseComplexOffered"
                      :projection-hint="responseProjectionHint"
                      :active-projection="activeResponseProjection"
                      :margins="responsePolarChart?.margins ?? null"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :current-window="z.currentWindow"
                      :x-from-hz="responseXFromHz"
                      :x-to-hz="responseXToHz"
                      :level="responseSetAxisLevel"
                      :allow-coherence="isChirpResponse"
                      :phase-available="responsePhaseAvailable"
                      :right-is-reference="responseRightChannelIsReference"
                      :overlays="overlays"
                      :screen="isSteppedResponse ? 'SteppedResponse' : 'Response'"
                      :gain-view="responseView === 'Gain'"
                      :target-readings="responseTargetReadings"
                      v-model:target="responseTarget"
                      v-model:projection="responseProjection"
                      v-model:show-left="responseShowLeft"
                      v-model:show-right="responseShowRight"
                      v-model:show-phase="responseShowPhase"
                      v-model:show-coherence="responseShowCoherence"
                      v-model:show-fitted-model="responseShowFittedModel"
                      v-model:hide-out-of-band-roots="responseHideOutOfBandRoots"
                      v-model:nyquist-radius="responseNyquistRadius"
                      v-model:surface-scale="responseSurfaceScale"
                      v-model:thick-lines="responseThickLines"
                      v-model:show-data-points="responseShowDataPoints"
                      v-model:autofit-on-done="responseAutofitOnDone"
                      @autofit="autofitResponseChart"
                      @back="z.back()"
                      @reset="z.reset()"
                      @set-axis="onResponseSetAxis"
                    />
                  </template>
                </ResponseSPlaneChart>
                <ResponsePolarChart
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  v-else
                  ref="responsePolarChart"
                  :run-label="isSteppedResponse ? 'Run sweep' : 'Run'"
                  :traces="responseTraces"
                  :overlays="visibleResponseOverlays"
                  :projection="activeResponseProjection"
                  v-model:scale="responseSurfaceScale"
                  v-model:radius-mode="responseNyquistRadius"
                  :radius-floor-db="responseNyquistRadiusFloorDb"
                  :nichols-auto-gain="responseNicholsAutoGain"
                  :nichols-top-db="responseNicholsTopDb"
                  :nichols-bottom-db="responseNicholsBottomDb"
                  :pole-zero-auto-window="responsePoleZeroAutoWindow"
                  :pole-zero-x-min-hz="responsePoleZeroXMinHz"
                  :pole-zero-x-max-hz="responsePoleZeroXMaxHz"
                  :pole-zero-y-min-hz="responsePoleZeroYMinHz"
                  :pole-zero-y-max-hz="responsePoleZeroYMaxHz"
                  :invert-sign="responseInvertLoopSign"
                  :restore-delay="responseRestoreDelay"
                  :latency-samples="responseLatencySamples"
                  :sample-rate-hz="responseSampleRateHz"
                  :phase-kind="effectiveResponsePhaseKind"
                  :x-from-hz="responseXFromHz"
                  :x-to-hz="responseXToHz"
                  :thick-lines="responseThickLines"
                  :show-data-points="responseShowDataPoints"
                  :fit="responsePoleZeroPanel?.fit ?? null"
                  :show-fitted-model="responseShowFittedModel"
                  :hide-out-of-band-roots="responseHideOutOfBandRoots"
                  chrome
                >
                  <!-- The card's status strip, toolbar and legend row (ResponseChartChrome), drawn inside the
                       chart so its expand and its height fit take them in; the slot hands up its zoom. -->
                  <template #chrome="z">
                    <ResponseChartChrome
                      :level-note="responseLevelNote"
                      :run-tone="responseTone"
                      :run-label="responseStatusHeadline"
                      :run-done="responseDone"
                      :run-total="responseTotal"
                      :run-detail="responseRunDetail"
                      :run-settings="responseRunSettings"
                      :has-data="responseTraces.length > 0"
                      :complex-available="responseComplexOffered"
                      :projection-hint="responseProjectionHint"
                      :active-projection="activeResponseProjection"
                      :margins="responsePolarChart?.margins ?? null"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :current-window="z.currentWindow"
                      :x-from-hz="responseXFromHz"
                      :x-to-hz="responseXToHz"
                      :level="responseSetAxisLevel"
                      :allow-coherence="isChirpResponse"
                      :phase-available="responsePhaseAvailable"
                      :right-is-reference="responseRightChannelIsReference"
                      :overlays="overlays"
                      :screen="isSteppedResponse ? 'SteppedResponse' : 'Response'"
                      :gain-view="responseView === 'Gain'"
                      :target-readings="responseTargetReadings"
                      v-model:target="responseTarget"
                      v-model:projection="responseProjection"
                      v-model:show-left="responseShowLeft"
                      v-model:show-right="responseShowRight"
                      v-model:show-phase="responseShowPhase"
                      v-model:show-coherence="responseShowCoherence"
                      v-model:show-fitted-model="responseShowFittedModel"
                      v-model:hide-out-of-band-roots="responseHideOutOfBandRoots"
                      v-model:nyquist-radius="responseNyquistRadius"
                      v-model:surface-scale="responseSurfaceScale"
                      v-model:thick-lines="responseThickLines"
                      v-model:show-data-points="responseShowDataPoints"
                      v-model:autofit-on-done="responseAutofitOnDone"
                      @autofit="autofitResponseChart"
                      @back="z.back()"
                      @reset="z.reset()"
                      @set-axis="onResponseSetAxis"
                    />
                  </template>
                </ResponsePolarChart>
              </div>

              <ResultsDrawer :tabs="responseDrawerTabList" :badges="drawerBadges">
                <!-- The stepped sine's spectrum and waveform behind the point being measured or the
                     pinned one, then one more pair per history item drawn on the chart — the sweep
                     screens' Live sweep tab. A chirp has no such capture, and the tab is hidden. -->
                <template #tab-live>
                  <div class="flex min-w-0 flex-col gap-3 p-3">
                    <div v-if="isSteppedResponse && responsePreviews.length > 0" class="grid grid-cols-2 gap-3">
                      <SweepFftPreviewChart
                        :point-left="responseSelectedLeft"
                        :point-right="responseSelectedRight"
                        :fit-range="responsePreviewFitRange"
                      />
                      <SweepScopePreviewChart
                        :point-left="responseSelectedLeft"
                        :point-right="responseSelectedRight"
                        :fit-range="responseScopeFitRange"
                      />
                    </div>
                    <p v-else class="text-xs text-neutral-500 dark:text-neutral-400">
                      The spectrum and waveform of the point being measured appear here once a sweep runs.
                    </p>
                    <div
                      v-for="overlay in (isSteppedResponse ? visibleResponsePreviewOverlays : [])"
                      :key="overlay.id"
                      class="grid grid-cols-2 gap-3"
                    >
                      <SweepFftPreviewChart
                        :label="overlay.detail.name"
                        :point-left="selectedResponsePreviewForOverlay(overlay, 0)"
                        :point-right="selectedResponsePreviewForOverlay(overlay, 1)"
                        :fit-range="responsePreviewFitRange"
                      />
                      <SweepScopePreviewChart
                        :label="overlay.detail.name"
                        :point-left="selectedResponsePreviewForOverlay(overlay, 0)"
                        :point-right="selectedResponsePreviewForOverlay(overlay, 1)"
                        :fit-range="responseScopeFitRange"
                      />
                    </div>
                  </div>
                </template>
                <!-- The fit's two panels: mounted whenever a complex chart is, whichever tab is open,
                     the charts reading the fit from the Poles & zeros panel. -->
                <template #tab-poles>
                <ResponsePoleZeroPanel
                  v-if="activeResponseProjection !== 'Bode' && responseComplexChart"
                  ref="responsePoleZeroPanel"
                  :curve="responseComplexChart.curve"
                  :fit-runs="responseComplexChart.fitRuns"
                  :fit-run="responseComplexChart.fitRun"
                  :restore-delay="responseRestoreDelay"
                  :latency-samples="responseLatencySamples"
                  v-model:order="responseFitOrder"
                  v-model:zero-order="responseFitZeroOrder"
                  v-model:auto-order="responseFitAutoOrder"
                />
                </template>
                <template #tab-formula>
                <ResponseFormulaPanel
                  v-if="activeResponseProjection !== 'Bode' && responseComplexChart"
                  :curve="responseComplexChart.curve"
                  :order="responseFitOrder"
                  :zero-order="responseFitZeroOrder"
                  :auto-order="responseFitAutoOrder"
                />
                </template>
                <!-- Large tiles of the Measurements tab's figures and the curve at the cursor
                     (response/readoutTiles.ts). -->
                <template #tab-readouts>
                  <ReadoutsPanel
                    :meters="{}"
                    :capture-tones="{}"
                    :intermodulation="{}"
                    :imd-unresolved="{}"
                    :noise="{}"
                    :multitone="{}"
                    :catalogue="RESPONSE_READOUT_CATALOGUE"
                    :point-tiles="responseReadoutTileSet"
                    :point-label="responseReadoutLabel"
                  />
                </template>
                <template #tab-measurements>
                <ResponseMeasurementsPanel
                  v-model:show-one-db="responseShowOneDb"
                  v-model:show-three-db="responseShowThreeDb"
                  :target="responseTarget"
                  :show-right="!responseRightChannelIsReference && responseShowRight"
                  :traces="responseTraces"
                  :view="responseView"
                  :show-left="responseShowLeft"
                  :phase-kind="effectiveResponsePhaseKind"
                  :stepped="!isChirpResponse"
                  :subject="currentType?.name ?? null"
                />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel :views="responseAnnotationTable" />
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>
          </template>

          <template v-else-if="isOscilloscope">
            <!-- The icon-rail frame (HANDOVER.md §3.4, 2026-12-09). Run, Single, Stop, Autoset and
                 Force trigger are in the measurement bar; Selected measurements, Reading over time,
                 annotations, notes and history are the results drawer. ScopeConfigPanel and
                 ScopeDisplayPanel are each one form, mounted once (Acquire, Display) with their
                 other sections carried to their own items by RailItemPortal. -->
            <IconRailLayout ref="scopeRail" :items="SCOPE_RAIL_ITEMS">
              <template #item-generator>
                  <GeneratorPanel
                    ref="scopeGeneratorPanel"
                    :ranges="ranges"
                    :device-kind="status?.deviceKind"
                    :restore="scopeGeneratorRestore"
                    :stimulus="scopeStimulus"
                    :show-load="false"
                    :staged-sample-rate-hz="scopeStagedSampleRateHz"
                    filtered
                    level-modes
                    :level-band-hz="scopeLevelBandHz(scopeStagedSampleRateHz)"
                    :acquiring="scopeRunning"
                    @change="applyScopeGeneratorLive"
                  />
              </template>
              <template #item-acquire>
                  <ScopeConfigPanel
                    ref="scopeConfigPanel"
                    :running="scopeRunning"
                    :ranges="ranges"
                    :measured-max-v="scopeExtremes?.maxV ?? null"
                    :measured-min-v="scopeExtremes?.minV ?? null"
                    :trigger-level-offset-v="scopeTriggerLevelOffsetV"
                    :stimulus-kind="scopeStimulus.kind.value"
                    v-model:trigger-level-v="scopeTriggerLevelV"
                    v-model:trigger-hysteresis-v="scopeTriggerHysteresisV"
                    v-model:trigger-source="scopeTriggerSource"
                    v-model:trigger-kind="scopeTriggerKind"
                    v-model:trigger-level-low-v="scopeTriggerLevelLowV"
                    v-model:record-seconds="scopeRecordSeconds"
                    v-model:autoscale-timebase="scopeAutoscaleTimebase"
                    v-model:pre-trigger-fraction="scopePreTriggerFraction"
                    v-model:mode="scopeMode"
                    v-model:accumulation="scopeAccumulation"
                    v-model:average-count="scopeAverageCount"
                    v-model:sample-rate-hz="scopeStagedSampleRateHz"
                    @run="runOscilloscope"
                    @retune="onScopeRetune"
                    @auto-timebase="autoscopeTimebase"
                    @lf-reject-change="scopeTriggerLfReject = $event"
                  />

                  <!-- The staged pair as well as the window: the panel's badges are what the next
                       capture will be, which the Acquisition controls above decide. Here until the
                       chart card's status strip says it (HANDOVER.md §3.4). -->
                  <ScopeMeasurementsPanel
                    :time-from-s="scopeTimeFromS"
                    :time-to-s="scopeTimeToS"
                    :staged-record-seconds="scopeRecordSeconds"
                    :staged-sample-rate-hz="scopeStagedSampleRateHz"
                  />
              </template>
              <template #item-filters>
                <!-- The generator end only: this screen's capture is taken before the analysis
                     pipeline, so an analysis patch here would filter nothing -- see
                     `ALL_FILTER_GROUPS`. -->
                <FilterChainPanel :groups="GENERATOR_FILTER_GROUPS" />
              </template>
              <template #item-display>
                  <ScopeDisplayPanel
                    ref="scopeDisplayPanel"
                    :record-seconds="scopeRecordSeconds"
                    :pre-trigger-fraction="scopeDisplayPreTriggerFraction"
                    v-model:volts-per-division="scopeVoltsPerDivision"
                    v-model:volt-offset-v="scopeVoltOffsetV"
                    v-model:autoscale-volts="scopeAutoscaleVolts"
                    v-model:time-from-s="scopeTimeFromS"
                    v-model:time-to-s="scopeTimeToS"
                    v-model:thick-lines="scopeThickLines"
                    v-model:show-data-points="scopeShowDataPoints"
                    v-model:show-trigger-level="scopeShowTriggerLevel"
                    v-model:show-left="scopeShowLeft"
                    v-model:show-right="scopeShowRight"
                    v-model:show-residual="scopeShowResidual"
                    v-model:cursor-style="scopeCursorStyle"
                    v-model:persistence="scopePersistence"
                    v-model:intensity-mode="scopeIntensityMode"
                    v-model:intensity-palette="scopeIntensityPalette"
                    v-model:maths="scopeMaths"
                    v-model:math-axes="scopeMathAxes"
                    v-model:chart-view="scopeChartView"
                    v-model:drawing="scopeDrawing"
                    v-model:cursors="scopeCursors"
                    v-model:mask-on="scopeMaskOn"
                    v-model:mask-tolerance-v="scopeMaskToleranceV"
                    v-model:mask-tolerance-s="scopeMaskToleranceS"
                    :references="visibleScopeOverlays"
                    :mask-reference-name="scopeMaskReferenceName"
                    :mask-tally="scopeMaskTally"
                    @cursors-committed="onScopeCursorsCommitted"
                    @clear-persistence="scopePersistenceCleared++"
                  />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <p v-if="scopeRunError" class="text-xs text-red-600 dark:text-red-400">{{ scopeRunError }}</p>
                <p v-else-if="scopeError" class="text-xs text-red-600 dark:text-red-400">{{ scopeError }}</p>


                <ScopeXyChart
                  v-if="scopeXyShowing"
                  chrome
                  ref="scopeXyChart"
                  :record="scopeRecord"
                  :volts-per-division="scopeVoltsPerDivision"
                  :running="scopeRunning"
                  :persistence="scopePersistence"
                  :intensity-mode="scopeIntensityMode"
                  :intensity-palette="scopeIntensityPalette"
                  :persistence-key="scopePersistenceKey"
                >
                  <template #chrome="z">
                    <ScopeChartChrome
                      :run-tone="responseRunToneByName(scopePhase)"
                      :run-label="scopeProgressLabel"
                      :trigger-state="scopeTriggerState"
                      :flags="z.flags"
                      :notes="z.notes"
                      :expand-target="z.root"
                      :time-from-s="scopeTimeFromS"
                      :time-to-s="scopeTimeToS"
                      :captured="scopeCapturedChannels"
                      :trigger-level-blocked="scopeTriggerLevelBlocked"
                      :maths="scopeMaths"
                      :rows="scopeChromeRows"
                      :overlays="overlays"
                      v-model:record-seconds="scopeRecordSeconds"
                      v-model:volts-per-division="scopeVoltsPerDivision"
                      v-model:volt-offset-v="scopeVoltOffsetV"
                      v-model:trigger-level-v="scopeTriggerLevelV"
                      v-model:chart-view="scopeChartView"
                      v-model:cursors="scopeCursors"
                      v-model:cursor-style="scopeCursorStyle"
                      v-model:drawing="scopeDrawing"
                      v-model:thick-lines="scopeThickLines"
                      v-model:show-data-points="scopeShowDataPoints"
                      v-model:show-trigger-level="scopeShowTriggerLevel"
                      v-model:show-residual="scopeShowResidual"
                      v-model:show-left="scopeShowLeft"
                      v-model:show-right="scopeShowRight"
                      v-model:persistence="scopePersistence"
                      v-model:intensity-mode="scopeIntensityMode"
                      v-model:intensity-palette="scopeIntensityPalette"
                      @autofit="scopeDisplayPanel?.autofitAll()"
                      @trigger-level-committed="onScopeTriggerLevelCommitted"
                      @cursors-committed="onScopeCursorsCommitted"
                      @pick-measurements="scopeMeasurementPickerOpen = true"
                      @open-math="scopeRail?.openItem('math')"
                      @clear-persistence="scopePersistenceCleared++"
                    />
                  </template>
                </ScopeXyChart>

                <ScopeEyeChart
                  v-else-if="scopeEyeShowing"
                  ref="scopeEyeChart"
                  :record="scopeRecord"
                  :volts-per-division="scopeVoltsPerDivision"
                  :volt-offset-v="scopeVoltOffsetV"
                  :running="scopeRunning"
                  :persistence="scopePersistence"
                  :intensity-mode="scopeIntensityMode"
                  :intensity-palette="scopeIntensityPalette"
                  :persistence-key="scopePersistenceKey"
                />

                <OscilloscopeScreenChart
                  v-else
                  chrome
                  ref="scopeChart"
                  v-model:annotations="shownAnnotations"
                  :cursor-style="scopeCursorStyle"
                  :cursor-box="scopeCursorBox"
                  @cursor-box-moved="scopeCursorBox = $event"
                  @pre-trigger-changed="onScopePreTriggerChanged"
                  @pre-trigger-committed="onScopePreTriggerCommitted"
                  v-model:annotation-armed="annotationArmed"
                  v-model:trigger-level-v="scopeTriggerLevelV"
                  v-model:cursors="scopeCursors"
                  :record="scopeRecord"
                  :volts-per-division="scopeVoltsPerDivision"
                  :volt-offset-v="scopeVoltOffsetV"
                  :time-from-s="scopeTimeFromS"
                  :time-to-s="scopeTimeToS"
                  :thick-lines="scopeThickLines"
                  :show-data-points="scopeShowDataPoints"
                  :show-trigger-level="scopeShowTriggerLevel"
                  :trigger-hysteresis-v="scopeTriggerHysteresisV"
                  :trigger-source="scopeTriggerSource"
                  :trigger-kind="scopeTriggerKind"
                  :trigger-level-low-v="scopeTriggerLevelLowV"
                  :trigger-level-offset-v="scopeTriggerLevelOffsetV"
                  :record-seconds="scopeRecordSeconds"
                  :pre-trigger-fraction="scopeDisplayPreTriggerFraction"
                  :running="scopeRunning"
                  :show-left="scopeShowLeft"
                  :show-right="scopeShowRight"
                  :persistence="scopePersistence"
                  :intensity-mode="scopeIntensityMode"
                  :intensity-palette="scopeIntensityPalette"
                  :maths="scopeMaths"
                  :math-axes="scopeMathAxes"
                  :drawing="scopeDrawing"
                  :references="visibleScopeOverlays"
                  :mask-reference-id="scopeMaskReferenceId"
                  :mask-tolerance-v="scopeMaskToleranceV"
                  :mask-tolerance-s="scopeMaskToleranceS"
                  @mask-verdict="onScopeMaskVerdict"
                  :accumulation="scopeAccumulation"
                  :average-count="scopeAverageCount"
                  :persistence-key="scopePersistenceKey"
                  :capture-rates="captureRateShown ? scopeCaptureRates : null"
                  @axis-window="onScopeAxisWindow"
                  @viewport="onScopeViewport"
                  @trigger-level-committed="onScopeTriggerLevelCommitted"
                  @cursors-committed="onScopeCursorsCommitted"
                >
                  <template #chrome="z">
                    <ScopeChartChrome
                      :run-tone="responseRunToneByName(scopePhase)"
                      :run-label="scopeProgressLabel"
                      :trigger-state="scopeTriggerState"
                      :flags="z.flags"
                      :notes="z.notes"
                      :expand-target="z.root"
                      :time-from-s="scopeTimeFromS"
                      :time-to-s="scopeTimeToS"
                      :captured="scopeCapturedChannels"
                      :trigger-level-blocked="scopeTriggerLevelBlocked"
                      :maths="scopeMaths"
                      :rows="scopeChromeRows"
                      :overlays="overlays"
                      v-model:record-seconds="scopeRecordSeconds"
                      v-model:volts-per-division="scopeVoltsPerDivision"
                      v-model:volt-offset-v="scopeVoltOffsetV"
                      v-model:trigger-level-v="scopeTriggerLevelV"
                      v-model:chart-view="scopeChartView"
                      v-model:cursors="scopeCursors"
                      v-model:cursor-style="scopeCursorStyle"
                      v-model:drawing="scopeDrawing"
                      v-model:thick-lines="scopeThickLines"
                      v-model:show-data-points="scopeShowDataPoints"
                      v-model:show-trigger-level="scopeShowTriggerLevel"
                      v-model:show-residual="scopeShowResidual"
                      v-model:show-left="scopeShowLeft"
                      v-model:show-right="scopeShowRight"
                      v-model:persistence="scopePersistence"
                      v-model:intensity-mode="scopeIntensityMode"
                      v-model:intensity-palette="scopeIntensityPalette"
                      @autofit="scopeDisplayPanel?.autofitAll()"
                      @trigger-level-committed="onScopeTriggerLevelCommitted"
                      @cursors-committed="onScopeCursorsCommitted"
                      @pick-measurements="scopeMeasurementPickerOpen = true"
                      @open-math="scopeRail?.openItem('math')"
                      @clear-persistence="scopePersistenceCleared++"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      @back="z.back()"
                      @reset="z.reset()"
                      @apply="z.apply()"
                    />
                    <!-- The zoom bar, the navigator over the whole record, as the card's last row
                         above the plot: it moves the window the toolbar's zoom buttons also move. -->
                    <ScopeOverviewStrip
                      class="mx-3 mt-1"
                                        :overview="scopeOverview"
                      :window="scopeStripWindow"
                      :bounds="scopeStripBounds"
                      :show-left="scopeShowLeft"
                      :show-right="scopeShowRight"
                      @update:window="onScopeStripWindow"
                    />
                  </template>
                </OscilloscopeScreenChart>
              </div>

              <ResultsDrawer :tabs="SCOPE_DRAWER_TABS">
                <template #tab-measurements>
                  <ScopeMeasurementTable
                    :rows="scopeMeasurementTableRows"
                    :gated="scopeGated"
                    @pick-measurements="scopeMeasurementPickerOpen = true"
                  />
                </template>
                <template #tab-trend>
                  <ScopeTrendPanel
                    :rows="scopeMeasurementTableRows"
                    v-model:row-key="scopeTrendRow"
                    v-model:view="scopeTrendView"
                  />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel :views="SCOPE_ANNOTATION_TABLE" />
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>
          </template>

          <template v-else-if="isCrosstalk">
            <!-- The icon-rail frame (ported 2026-12-09; the handover draws no page for this kind, so it
                 takes the stepped response's shape). Run sweep / Stop are in the measurement bar; the
                 readings, annotations, notes and history are the results drawer. -->
            <IconRailLayout :items="CROSSTALK_RAIL_ITEMS">
              <template #item-sweep>
                <CrosstalkConfigPanel
                  ref="crosstalkConfigPanel"
                  :running="responseRunning"
                  :sweep-sample-rates-hz="ranges?.sweepSampleRatesHz"
                  :output-ranges-dbv="generatorLevelRanges"
                  @run="runCrosstalk"
                />
              </template>
              <!-- One CrosstalkDisplayPanel per View item, each drawing its own sections. -->
              <template v-for="section in CROSSTALK_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>
                <CrosstalkDisplayPanel
                  :ref="(el) => onCrosstalkDisplayPanel(section, el)"
                  :section="section"
                  v-model:y-top-db="crosstalkYTopDb"
                  v-model:y-bottom-db="crosstalkYBottomDb"
                  v-model:x-from-hz="crosstalkXFromHz"
                  v-model:x-to-hz="crosstalkXToHz"
                  v-model:thick-lines="crosstalkThickLines"
                  v-model:show-data-points="crosstalkShowDataPoints"
                  v-model:autofit-on-done="crosstalkAutofitOnDone"
                />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <p v-if="responseError" class="text-xs text-red-600 dark:text-red-400">{{ responseError }}</p>
                <p v-else-if="responseWarning" class="text-xs text-amber-700 dark:text-amber-400">{{ responseWarning }}</p>

                <!-- The response chart in its Crosstalk view: only the crosstalk traces, no phase,
                     no coherence, no bandwidth markers. The dBV window and the phase window are
                     handed constants because that view never reads them. -->
                <FrequencyResponseChart
                  ref="responseChart"
                  run-label="Run sweep"
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  :annotation-view="'Crosstalk'"
                  :traces="responseTraces"
                  :overlays="visibleCrosstalkOverlays"
                  view="Crosstalk"
                  :show-left="true"
                  :show-right="true"
                  :show-phase="false"
                  phase-kind="None"
                  :show-coherence="false"
                  :show-one-db="false"
                  :show-three-db="false"
                  :thick-lines="crosstalkThickLines"
                  :show-data-points="crosstalkShowDataPoints"
                  :y-top-db="crosstalkYTopDb"
                  :y-bottom-db="crosstalkYBottomDb"
                  :y-top-dbv="20"
                  :y-bottom-dbv="-140"
                  :x-from-hz="crosstalkXFromHz"
                  @axis-window="onCrosstalkAxisWindow"
                  :x-to-hz="crosstalkXToHz"
                  :axis-titles="true"
                  :pinned-x="pinnedResponseHz"
                  @cursor-x="onResponseCursorX"
                  @cursor-pin="onResponseCursorPin"
                  chrome
                >
                  <!-- The card's status strip, toolbar and legend row, drawn inside the chart so its
                       expand and its height fit take them in; the slot hands up its zoom. -->
                  <template #chrome="z">
                    <CrosstalkChartChrome
                      :run-tone="responseTone"
                      :run-label="responseStatusHeadline"
                      :run-done="responseDone"
                      :run-total="responseTotal"
                      :run-detail="responseRunDetail"
                      :run-settings="crosstalkRunSettings"
                      :traces="responseTraces"
                      :floored="responseFloored"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :current-window="z.currentWindow"
                      :x-from-hz="crosstalkXFromHz"
                      :x-to-hz="crosstalkXToHz"
                      :y-top-db="crosstalkYTopDb"
                      :y-bottom-db="crosstalkYBottomDb"
                      :overlays="overlays"
                      v-model:thick-lines="crosstalkThickLines"
                      v-model:show-data-points="crosstalkShowDataPoints"
                      v-model:autofit-on-done="crosstalkAutofitOnDone"
                      @autofit="autofitCrosstalkChart"
                      @back="z.back()"
                      @reset="z.reset()"
                      @set-axis="onCrosstalkAxisWindow"
                    />
                  </template>
                </FrequencyResponseChart>
              </div>

              <ResultsDrawer :tabs="CROSSTALK_DRAWER_TABS" :badges="drawerBadges">
                <template #tab-measurements>
                  <CrosstalkMeasurementsPanel
                    :traces="responseTraces"
                    :generator-amp-dbv="responseGeneratorAmpDbv"
                    :floored="responseFloored"
                    :running="responseRunning"
                  />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel :views="CROSSTALK_ANNOTATION_TABLE" />
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>
          </template>

          <template v-else-if="isOutputImpedance">
            <!-- The icon-rail frame (ported 2026-12-09; the handover draws no page for this kind, so it
                 takes the stepped response's shape). Run sweep / Continue / Stop are in the measurement
                 bar; the readings, annotations, notes and history are the results drawer. -->
            <IconRailLayout :items="OUTPUT_IMPEDANCE_RAIL_ITEMS">
              <template #item-sweep>
                <OutputImpedanceConfigPanel
                  ref="outputImpedanceConfigPanel"
                  :running="outputImpedanceRunning"
                  :sweep-sample-rates-hz="ranges?.sweepSampleRatesHz"
                  :output-ranges-dbv="generatorLevelRanges"
                  @run="runOutputImpedance"
                />
              </template>
              <!-- One OutputImpedanceDisplayPanel per View item, each drawing its own sections. -->
              <template v-for="section in OUTPUT_IMPEDANCE_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>
                <OutputImpedanceDisplayPanel
                  :ref="(el) => onOutputImpedanceDisplayPanel(section, el)"
                  :section="section"
                  :traces="outputImpedanceTraces"
                  :phase-available="outputImpedanceRunFacts.rightChannelIsReference"
                  v-model:z-top-ohms="outputImpedanceZTopOhms"
                  v-model:z-bottom-ohms="outputImpedanceZBottomOhms"
                  v-model:z-scale="outputImpedanceZScale"
                  v-model:show-damping-factor="outputImpedanceShowDampingFactor"
                  v-model:show-phase="outputImpedanceShowPhase"
                  v-model:x-from-hz="outputImpedanceXFromHz"
                  v-model:x-to-hz="outputImpedanceXToHz"
                  v-model:phase-top-deg="outputImpedancePhaseTopDeg"
                  v-model:phase-bottom-deg="outputImpedancePhaseBottomDeg"
                  v-model:thick-lines="outputImpedanceThickLines"
                  v-model:show-data-points="outputImpedanceShowDataPoints"
                  v-model:autofit-on-done="outputImpedanceAutofitOnDone"
                />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <p v-if="outputImpedanceError" class="text-xs text-red-600 dark:text-red-400">{{ outputImpedanceError }}</p>
                <!-- The run's warning line above the chart, as on the crosstalk and response screens: it
                     names the points that are not to be read as figures, and the Measurements tab it
                     also prints in sits behind the drawer. -->
                <p v-else-if="outputImpedanceWarning" class="text-xs text-amber-700 dark:text-amber-400" data-output-impedance-warning>{{ outputImpedanceWarning }}</p>

                <!-- The pause, made impossible to miss: the run is holding the bench and nothing
                     happens until the load has been changed and CONTINUE pressed. -->
                <div
                  v-if="outputImpedanceWaiting"
                  class="rounded-lg border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200"
                  data-output-impedance-waiting
                >
                  <strong>First pass done.</strong> The generator is silent.
                  <template v-if="outputImpedanceSecondLoadOhms === null">
                    Disconnect the {{ formatOhms(outputImpedanceLoadOhms) }} load from the amplifier's output
                  </template>
                  <template v-else>
                    Replace the {{ formatOhms(outputImpedanceLoadOhms) }} load on the amplifier's output with the
                    {{ formatOhms(outputImpedanceSecondLoadOhms) }} one
                  </template>
                  — leave the amplifier on and everything else as it is — then press <strong>Continue</strong> for the second pass.
                </div>

                <!-- The impedance chart with its damping-factor axis: Zout is an impedance curve in
                     every respect, so the ohms axis, the log scale and the phase axis are its. -->
                <ImpedanceChart
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  annotation-view="Bode"
                  ref="outputImpedanceChart"
                  :traces="outputImpedanceTraces"
                  :overlays="visibleOutputImpedanceOverlays"
                  :show-phase="outputImpedanceRunFacts.rightChannelIsReference && outputImpedanceShowPhase"
                  :show-coherence="false"
                  :show-short-cal="false"
                  :thick-lines="outputImpedanceThickLines"
                  :show-data-points="outputImpedanceShowDataPoints"
                  :z-top-ohms="outputImpedanceZTopOhms"
                  :z-bottom-ohms="outputImpedanceZBottomOhms"
                  :z-scale="outputImpedanceZScale"
                  :x-from-hz="outputImpedanceXFromHz"
                  @axis-window="onOutputImpedanceAxisWindow"
                  :x-to-hz="outputImpedanceXToHz"
                  :phase-top-deg="outputImpedancePhaseTopDeg"
                  :phase-bottom-deg="outputImpedancePhaseBottomDeg"
                  :show-damping-factor="outputImpedanceShowDampingFactor"
                  :damping-factor-nominal-ohms="outputImpedanceRunFacts.nominalOhms"
                  chrome
                >
                  <!-- The card's status strip, toolbar and legend row, drawn inside the chart so its
                       expand and its height fit take them in; the slot hands up its zoom. -->
                  <template #chrome="z">
                    <OutputImpedanceChartChrome
                      :run-tone="outputImpedanceTone"
                      :run-label="outputImpedanceStatusHeadline"
                      :run-done="outputImpedancePointsMeasured"
                      :run-total="outputImpedancePointCount"
                      :run-detail="outputImpedanceRunDetail"
                      :run-settings="outputImpedanceRunSettings"
                      :trace="outputImpedanceTrace"
                      :nominal-ohms="outputImpedanceRunFacts.nominalOhms"
                      :phase-available="outputImpedanceRunFacts.rightChannelIsReference"
                      :resolution-ohms="outputImpedanceResolutionOhms"
                      :unresolved-hz="outputImpedanceUnresolvedHz"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :current-window="z.currentWindow"
                      :x-from-hz="outputImpedanceXFromHz"
                      :x-to-hz="outputImpedanceXToHz"
                      :z-top-ohms="outputImpedanceZTopOhms"
                      :z-bottom-ohms="outputImpedanceZBottomOhms"
                      :overlays="overlays"
                      :drawn-overlays="visibleOutputImpedanceOverlays"
                      v-model:z-scale="outputImpedanceZScale"
                      v-model:show-damping-factor="outputImpedanceShowDampingFactor"
                      v-model:show-phase="outputImpedanceShowPhase"
                      v-model:thick-lines="outputImpedanceThickLines"
                      v-model:show-data-points="outputImpedanceShowDataPoints"
                      v-model:autofit-on-done="outputImpedanceAutofitOnDone"
                      @autofit="autofitOutputImpedanceChart"
                      @back="z.back()"
                      @reset="z.reset()"
                      @set-axis="onOutputImpedanceAxisWindow"
                    />
                  </template>
                </ImpedanceChart>
              </div>

              <ResultsDrawer :tabs="OUTPUT_IMPEDANCE_DRAWER_TABS" :badges="drawerBadges">
                <template #tab-measurements>
                  <OutputImpedanceReadoutPanel
                    :trace="outputImpedanceTrace"
                    :nominal-ohms="outputImpedanceNominalOhms"
                    :load-ohms="outputImpedanceLoadOhms"
                    :second-load-ohms="outputImpedanceSecondLoadOhms"
                    :right-channel-is-reference="outputImpedanceReferenced"
                    :generator-amp-dbv="outputImpedanceGeneratorAmpDbv"
                    :input-range-dbv="outputImpedanceInputRangeDbv"
                    :first-gain-at1k-db="outputImpedanceFirstGainAt1kDb"
                    :second-gain-at1k-db="outputImpedanceSecondGainAt1kDb"
                    :warning="outputImpedanceWarning"
                    :resolution-ohms="outputImpedanceResolutionOhms"
                    :unresolved-hz="outputImpedanceUnresolvedHz"
                  />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel :views="OUTPUT_IMPEDANCE_ANNOTATION_TABLE" />
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>
          </template>

          <!-- The monitor: Monitor under Setup; Figures, Range and Display under View, one
               MonitorDisplayPanel each; the readings, notes and history in the drawer. -->
          <template v-else-if="isMonitor">
            <IconRailLayout ref="monitorRail" :items="MONITOR_RAIL_ITEMS">
              <template #item-monitor>
                <MonitorConfigPanel
                  ref="monitorConfigPanel"
                  :running="monitorRunning"
                  :output-ranges-dbv="generatorLevelRanges"
                  @run="runMonitor"
                />
              </template>
              <template v-for="section in MONITOR_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>
                <MonitorDisplayPanel
                  :ref="(el) => onMonitorDisplayPanel(section, el)"
                  :section="section"
                  :points="monitorShownPoints"
                  :tone-on="monitorToneOn"
                  v-model:metric="monitorDisplay.metric"
                  v-model:metric2="monitorDisplay.metric2"
                  v-model:show-left="monitorDisplay.showLeft"
                  v-model:show-right="monitorDisplay.showRight"
                  v-model:y-auto="monitorDisplay.yAuto"
                  v-model:y-top="monitorDisplay.yTop"
                  v-model:y-bottom="monitorDisplay.yBottom"
                  v-model:tolerances="monitorDisplay.tolerances"
                  v-model:thick-lines="monitorDisplay.thickLines"
                  v-model:show-points="monitorDisplay.showPoints"
                />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <p v-if="monitorStatus?.error" class="text-xs text-red-600 dark:text-red-400">{{ monitorStatus.error }}</p>
                <p v-else-if="monitorStatus?.warning" class="text-xs text-amber-700 dark:text-amber-400" data-monitor-warning>
                  {{ monitorStatus.warning }}
                </p>

                <MonitorChart
                  ref="monitorChart"
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  :points="monitorStatus?.points ?? []"
                  :overlays="visibleMonitorOverlays"
                  :display="monitorDisplay"
                  :interval-s="monitorStatus?.intervalS || 60"
                  chrome
                >
                  <template #chrome="z">
                    <MonitorChartChrome
                      :run-tone="monitorTone"
                      :run-label="monitorStatusHeadline"
                      :run-detail="monitorStatusDetail || null"
                      :run-settings="monitorRunSettings"
                      :run-fraction="monitorFraction"
                      :status="monitorStatus"
                      :points="monitorShownPoints"
                      :tone-on="monitorToneOn"
                      :tolerance="monitorToleranceFor(monitorDisplay, monitorDisplay.metric)"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :overlays="overlays"
                      v-model:metric="monitorDisplay.metric"
                      :metric2="monitorDisplay.metric2"
                      v-model:show-left="monitorDisplay.showLeft"
                      v-model:show-right="monitorDisplay.showRight"
                      v-model:thick-lines="monitorDisplay.thickLines"
                      v-model:show-points="monitorDisplay.showPoints"
                      @autofit="autofitMonitorChart"
                      @back="z.back()"
                      @reset="z.reset()"
                    />
                  </template>
                </MonitorChart>
              </div>

              <ResultsDrawer :tabs="MONITOR_DRAWER_TABS" :badges="drawerBadges">
                <template #tab-measurements>
                  <MonitorMeasurementsPanel
                    :status="monitorStatus"
                    :points="monitorShownPoints"
                    :stored-name="monitorShownStored?.detail.name ?? null"
                    :tolerances="monitorDisplay.tolerances"
                    @tolerances="monitorRail?.openItem('figures')"
                  />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel :views="MONITOR_ANNOTATION_TABLE" />
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>
          </template>

          <!-- Input-referred noise: Gain and Noise under Setup (one form, Noise portalled out); Range and
               Display under View, one InputNoiseDisplayPanel each; the readings, notes and history in
               the drawer. The wait banner is above the chart: the run holds the bench until answered. -->
          <template v-else-if="isInputNoise">
            <IconRailLayout :items="INPUT_NOISE_RAIL_ITEMS">
              <template #item-gain>
                <InputNoiseConfigPanel
                  ref="inputNoiseConfigPanel"
                  :running="inputNoiseRunning"
                  :output-ranges-dbv="generatorLevelRanges"
                  @run="runInputNoise"
                />
              </template>
              <template v-for="section in INPUT_NOISE_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>
                <InputNoiseDisplayPanel
                  :ref="(el) => onInputNoiseDisplayPanel(section, el)"
                  :section="section"
                  :curves="inputNoiseShownCurves"
                  v-model:trace="inputNoiseDisplay.trace"
                  v-model:unit="inputNoiseDisplay.unit"
                  v-model:show-gain="inputNoiseDisplay.showGain"
                  v-model:show-floor="inputNoiseDisplay.showFloor"
                  v-model:show-left="inputNoiseDisplay.showLeft"
                  v-model:show-right="inputNoiseDisplay.showRight"
                  v-model:freq-from-hz="inputNoiseDisplay.freqFromHz"
                  v-model:freq-to-hz="inputNoiseDisplay.freqToHz"
                  v-model:y-auto="inputNoiseDisplay.yAuto"
                  v-model:y-top="inputNoiseDisplay.yTop"
                  v-model:y-bottom="inputNoiseDisplay.yBottom"
                  v-model:thick-lines="inputNoiseDisplay.thickLines"
                />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <div
                  v-if="inputNoiseWaiting"
                  class="rounded-lg border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200"
                  data-input-noise-waiting
                >
                  {{ inputNoiseWaitingFor }}
                </div>
                <p v-if="inputNoiseStatus?.error" class="text-xs text-red-600 dark:text-red-400">{{ inputNoiseStatus.error }}</p>
                <p v-else-if="inputNoiseStatus?.warning" class="text-xs text-amber-700 dark:text-amber-400" data-input-noise-warning>
                  {{ inputNoiseStatus.warning }}
                </p>

                <InputNoiseChart
                  ref="inputNoiseChart"
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  :curves="inputNoiseStatus?.curves ?? null"
                  :overlays="visibleInputNoiseOverlays"
                  :display="inputNoiseDisplay"
                  chrome
                >
                  <template #chrome="z">
                    <InputNoiseChartChrome
                      :run-tone="inputNoiseTone"
                      :run-label="inputNoiseStatusHeadline"
                      :run-detail="inputNoiseStatusDetail || null"
                      :run-settings="inputNoiseRunSettings"
                      :run-fraction="inputNoiseFraction"
                      :status="inputNoiseStatus"
                      :curves="inputNoiseShownCurves"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :overlays="overlays"
                      v-model:trace="inputNoiseDisplay.trace"
                      v-model:unit="inputNoiseDisplay.unit"
                      v-model:show-left="inputNoiseDisplay.showLeft"
                      v-model:show-right="inputNoiseDisplay.showRight"
                      v-model:show-gain="inputNoiseDisplay.showGain"
                      v-model:show-floor="inputNoiseDisplay.showFloor"
                      v-model:thick-lines="inputNoiseDisplay.thickLines"
                      @autofit="autofitInputNoiseChart"
                      @back="z.back()"
                      @reset="z.reset()"
                    />
                  </template>
                </InputNoiseChart>
              </div>

              <ResultsDrawer :tabs="INPUT_NOISE_DRAWER_TABS" :badges="drawerBadges">
                <template #tab-measurements>
                  <InputNoiseMeasurementsPanel
                    :curves="inputNoiseShownCurves"
                    :stored-name="inputNoiseShownStored?.detail.name ?? null"
                    :band-low-hz="inputNoiseShownQuote.bandLowHz"
                    :band-high-hz="inputNoiseShownQuote.bandHighHz"
                    :nominal-input-mv="inputNoiseShownQuote.nominalInputMv"
                    :warning="inputNoiseShownQuote.warning"
                    :floor-shown="inputNoiseDisplay.showFloor"
                    @show-floor="inputNoiseDisplay.showFloor = true"
                  />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel :views="INPUT_NOISE_ANNOTATION_TABLE" />
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>
          </template>

          <!-- Wow & flutter: Tone under Setup; Range and Display under View, one WowFlutterDisplayPanel
               each; the readings, the spectrum's largest lines, notes and history in the drawer. -->
          <template v-else-if="isWowFlutter">
            <IconRailLayout :items="WOW_FLUTTER_RAIL_ITEMS">
              <template #item-tone>
                <WowFlutterConfigPanel
                  ref="wowFlutterConfigPanel"
                  :running="wowFlutterRunning"
                  :output-ranges-dbv="generatorLevelRanges"
                  @run="runWowFlutter"
                />
              </template>
              <template v-for="section in WOW_FLUTTER_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>
                <WowFlutterDisplayPanel
                  :ref="(el) => onWowFlutterDisplayPanel(section, el)"
                  :section="section"
                  :left="wowFlutterShown.left"
                  :right="wowFlutterShown.right"
                  v-model:view="wowFlutterDisplay.view"
                  v-model:weighted="wowFlutterDisplay.weighted"
                  v-model:show-left="wowFlutterDisplay.showLeft"
                  v-model:show-right="wowFlutterDisplay.showRight"
                  v-model:y-auto="wowFlutterDisplay.yAuto"
                  v-model:y-percent="wowFlutterDisplay.yPercent"
                  v-model:spectrum-auto="wowFlutterDisplay.spectrumAuto"
                  v-model:spectrum-top-percent="wowFlutterDisplay.spectrumTopPercent"
                  v-model:freq-from-hz="wowFlutterDisplay.freqFromHz"
                  v-model:freq-to-hz="wowFlutterDisplay.freqToHz"
                  v-model:rpm="wowFlutterDisplay.rpm"
                  v-model:thick-lines="wowFlutterDisplay.thickLines"
                />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <p v-if="wowFlutterStatus?.error" class="text-xs text-red-600 dark:text-red-400">{{ wowFlutterStatus.error }}</p>
                <p v-else-if="wowFlutterStatus?.warning" class="text-xs text-amber-700 dark:text-amber-400" data-wow-flutter-warning>
                  {{ wowFlutterStatus.warning }}
                </p>

                <WowFlutterChart
                  ref="wowFlutterChart"
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  :left="wowFlutterStatus?.left ?? null"
                  :right="wowFlutterStatus?.right ?? null"
                  :overlays="visibleWowFlutterOverlays"
                  :display="wowFlutterDisplay"
                  chrome
                >
                  <template #chrome="z">
                    <WowFlutterChartChrome
                      :run-tone="wowFlutterTone"
                      :run-label="wowFlutterStatusHeadline"
                      :run-detail="wowFlutterStatusDetail || null"
                      :run-settings="wowFlutterRunSettings"
                      :run-fraction="wowFlutterFraction"
                      :status="wowFlutterStatus"
                      :left="wowFlutterShown.left"
                      :right="wowFlutterShown.right"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :overlays="overlays"
                      v-model:view="wowFlutterDisplay.view"
                      v-model:weighted="wowFlutterDisplay.weighted"
                      v-model:show-left="wowFlutterDisplay.showLeft"
                      v-model:show-right="wowFlutterDisplay.showRight"
                      v-model:thick-lines="wowFlutterDisplay.thickLines"
                      @autofit="autofitWowFlutterChart"
                      @back="z.back()"
                      @reset="z.reset()"
                    />
                  </template>
                </WowFlutterChart>
              </div>

              <ResultsDrawer :tabs="WOW_FLUTTER_DRAWER_TABS" :badges="drawerBadges">
                <template #tab-measurements>
                  <WowFlutterMeasurementsPanel
                    :left="wowFlutterShown.left"
                    :right="wowFlutterShown.right"
                    :stored-name="wowFlutterShownStored?.detail.name ?? null"
                    :carrier-hz="wowFlutterShown.carrierHz"
                    :rpm="wowFlutterDisplay.rpm"
                    :warning="wowFlutterShown.warning"
                  />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel :views="WOW_FLUTTER_ANNOTATION_TABLE" />
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>
          </template>

          <!-- CMRR: Sweep under Setup; Range and Display under View, one CmrrDisplayPanel each; the
               readings, notes and history in the drawer. The re-cabling banner is above the chart: the
               run holds the bench until it is answered. -->
          <template v-else-if="isCmrr">
            <IconRailLayout :items="CMRR_RAIL_ITEMS">
              <template #item-sweep>
                <CmrrConfigPanel
                  ref="cmrrConfigPanel"
                  :running="cmrrRunning"
                  :output-ranges-dbv="generatorLevelRanges"
                  :output-balanced="status?.outputBalanced === true"
                  @run="runCmrr"
                />
              </template>
              <template v-for="section in CMRR_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>
                <CmrrDisplayPanel
                  :ref="(el) => onCmrrDisplayPanel(section, el)"
                  :section="section"
                  :curves="cmrrShownCurves"
                  v-model:trace="cmrrDisplay.trace"
                  v-model:show-left="cmrrDisplay.showLeft"
                  v-model:show-right="cmrrDisplay.showRight"
                  v-model:freq-from-hz="cmrrDisplay.freqFromHz"
                  v-model:freq-to-hz="cmrrDisplay.freqToHz"
                  v-model:y-auto="cmrrDisplay.yAuto"
                  v-model:y-top="cmrrDisplay.yTop"
                  v-model:y-bottom="cmrrDisplay.yBottom"
                  v-model:thick-lines="cmrrDisplay.thickLines"
                />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <div
                  v-if="cmrrWaiting"
                  class="rounded-lg border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200"
                  data-cmrr-waiting
                >
                  {{ cmrrWaitingFor }}
                </div>
                <p v-if="cmrrStatus?.error" class="text-xs text-red-600 dark:text-red-400">{{ cmrrStatus.error }}</p>
                <p v-else-if="cmrrStatus?.warning" class="text-xs text-amber-700 dark:text-amber-400" data-cmrr-warning>
                  {{ cmrrStatus.warning }}
                </p>

                <CmrrChart
                  ref="cmrrChart"
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  :curves="cmrrStatus?.curves ?? null"
                  :overlays="visibleCmrrOverlays"
                  :display="cmrrDisplay"
                  chrome
                >
                  <template #chrome="z">
                    <CmrrChartChrome
                      :run-tone="cmrrTone"
                      :run-label="cmrrStatusHeadline"
                      :run-detail="cmrrStatusDetail || null"
                      :run-settings="cmrrRunSettings"
                      :run-fraction="cmrrFraction"
                      :status="cmrrStatus"
                      :curves="cmrrShownCurves"
                      :mains-hz="mainsFrequencyHz"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :overlays="overlays"
                      v-model:trace="cmrrDisplay.trace"
                      v-model:show-left="cmrrDisplay.showLeft"
                      v-model:show-right="cmrrDisplay.showRight"
                      v-model:thick-lines="cmrrDisplay.thickLines"
                      @autofit="autofitCmrrChart"
                      @back="z.back()"
                      @reset="z.reset()"
                    />
                  </template>
                </CmrrChart>
              </div>

              <ResultsDrawer :tabs="CMRR_DRAWER_TABS" :badges="drawerBadges">
                <template #tab-measurements>
                  <CmrrMeasurementsPanel
                    :curves="cmrrShownCurves"
                    :stored-name="cmrrShownStored?.detail.name ?? null"
                    :mains-hz="mainsFrequencyHz"
                    :common-mode-drive-dbv="cmrrShownQuote.driveDbv"
                    :output-balanced="cmrrShownQuote.balanced"
                    :warning="cmrrShownQuote.warning"
                    @rerun="cmrrConfigPanel?.run()"
                    @wiring="openManualForKind(currentType?.kind)"
                  />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel :views="CMRR_ANNOTATION_TABLE" />
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>
          </template>

          <!-- Potentiometer tracking: Tracking under Setup; Tolerance, Range and Display under View, one
               PotTrackingDisplayPanel each; the readings, notes and history in the drawer. -->
          <template v-else-if="isPotTracking">
            <IconRailLayout ref="potTrackingRail" :items="POT_TRACKING_RAIL_ITEMS">
              <template #item-tracking>
                <PotTrackingConfigPanel
                  ref="potTrackingConfigPanel"
                  :running="potTrackingRunning"
                  :tolerance-db="potTrackingDisplay.toleranceDb"
                  :tolerance-down-to-db="potTrackingDisplay.toleranceDownToDb"
                  :output-ranges-dbv="generatorLevelRanges"
                  @run="runPotTracking"
                  @capture-reference="capturePotTrackingReference"
                />
              </template>
              <template v-for="section in POT_TRACKING_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>
                <PotTrackingDisplayPanel
                  :ref="(el) => onPotTrackingDisplayPanel(section, el)"
                  :section="section"
                  :bins="potTrackingFitBins"
                  v-model:tolerance-db="potTrackingDisplay.toleranceDb"
                  v-model:tolerance-down-to-db="potTrackingDisplay.toleranceDownToDb"
                  v-model:x-from-db="potTrackingDisplay.xFromDb"
                  v-model:x-to-db="potTrackingDisplay.xToDb"
                  v-model:y-top-db="potTrackingDisplay.yTopDb"
                  v-model:y-bottom-db="potTrackingDisplay.yBottomDb"
                  v-model:show-band="potTrackingDisplay.showBand"
                  v-model:show-tolerance="potTrackingDisplay.showTolerance"
                  v-model:thick-lines="potTrackingDisplay.thickLines"
                />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <p v-if="potTrackingStatus?.error" class="text-xs text-red-600 dark:text-red-400">{{ potTrackingStatus.error }}</p>
                <p v-else-if="potTrackingStatus?.warning" class="text-xs text-amber-700 dark:text-amber-400" data-pot-tracking-warning>
                  {{ potTrackingStatus.warning }}
                </p>

                <PotTrackingChart
                  ref="potTrackingChart"
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  :bins="potTrackingStatus?.bins ?? []"
                  :live="potTrackingRunning ? (potTrackingStatus?.live ?? null) : null"
                  :deepest-valid-db="potTrackingStatus?.deepestValidDb ?? null"
                  :overlays="visiblePotTrackingOverlays"
                  :display="potTrackingDisplay"
                  :pinned-db="pinnedPotDb"
                  chrome
                  @cursor-at="hoveredPotDb = $event"
                  @cursor-pin="pinnedPotDb = $event"
                >
                  <template #chrome="z">
                    <PotTrackingChartChrome
                      :run-tone="potTrackingTone"
                      :run-label="potTrackingStatusHeadline"
                      :run-detail="potTrackingStatusDetail || null"
                      :run-settings="potTrackingRunSettings"
                      :status="potTrackingStatus"
                      :bins="potTrackingFitBins"
                      :bin-width-db="potTrackingFitBinWidthDb"
                      :tolerance="potTrackingTolerance"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :current-window="z.currentWindow"
                      :x-from-db="potTrackingDisplay.xFromDb"
                      :x-to-db="potTrackingDisplay.xToDb"
                      :y-top-db="potTrackingDisplay.yTopDb"
                      :y-bottom-db="potTrackingDisplay.yBottomDb"
                      :overlays="overlays"
                      v-model:show-band="potTrackingDisplay.showBand"
                      v-model:show-tolerance="potTrackingDisplay.showTolerance"
                      v-model:thick-lines="potTrackingDisplay.thickLines"
                      @autofit="autofitPotTrackingChart"
                      @set-axis="onPotTrackingAxisWindow"
                      @back="z.back()"
                      @reset="z.reset()"
                    />
                  </template>
                </PotTrackingChart>
              </div>

              <ResultsDrawer :tabs="POT_TRACKING_DRAWER_TABS" :badges="drawerBadges">
                <template #tab-measurements>
                  <PotTrackingMeasurementsPanel
                    :status="potTrackingStatus"
                    :bins="potTrackingFitBins"
                    :bin-width-db="potTrackingFitBinWidthDb"
                    :stored-name="potTrackingShownStored?.detail.name ?? null"
                    :tolerance="potTrackingTolerance"
                    @tolerance="potTrackingRail?.openItem('tolerance')"
                  />
                </template>
                <!-- Large tiles: the pot's position now, and the curve's figures (potTracking/readoutTiles.ts). -->
                <template #tab-readouts>
                  <ReadoutsPanel
                    :meters="{}"
                    :capture-tones="{}"
                    :intermodulation="{}"
                    :imd-unresolved="{}"
                    :noise="{}"
                    :multitone="{}"
                    :catalogue="POT_TRACKING_READOUT_CATALOGUE"
                    :point-tiles="potTrackingReadoutTileSet"
                    :point-label="potTrackingReadoutLabel"
                  />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel :views="POT_TRACKING_ANNOTATION_TABLE" />
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>
          </template>

          <!-- Impedance, in the narrow-design frame (HANDOVER.md §3.6, ported 2026-12-09): the settings
               panel's four sections are the four Setup items — the panel is mounted once, in Stimulus,
               and carries the other three into theirs (RailItemPortal) — the display panel is Range and
               Display, Run / Single / Stop are in the measurement bar, and Readings, Annotations, Notes
               and History are the results drawer. See layout/impedanceRailItems.ts for the ids. -->
          <template v-else-if="isImpedance">
            <IconRailLayout :items="IMPEDANCE_RAIL_ITEMS">
              <template #item-stimulus>
                <ImpedanceConfigPanel
                  ref="impedanceConfigPanel"
                  :running="impedanceRunning"
                  :min-stimulus-frequency-hz="ranges?.minStimulusFrequencyHz ?? 0"
                  :sweep-sample-rates-hz="ranges?.sweepSampleRatesHz"
                  :stimulus-sample-rates-hz="ranges?.stimulusSampleRatesHz"
                  :generator-rate-override-hz="ranges?.generatorRateOverrideHz ?? 0"
                  :output-ranges-dbv="generatorLevelRanges"
                  @calibrate="calibrateImpedance"
                />
              </template>
              <template #item-display>
                <ImpedanceDisplayPanel
                  ref="impedanceDisplayPanel"
                  :traces="impedanceTraces"
                  :overlays="visibleImpedanceOverlays"
                  :running="impedanceRunning"
                  v-model:view="impedanceView"
                  v-model:show-phase="impedanceShowPhase"
                  v-model:show-coherence="impedanceShowCoherence"
                  v-model:show-short-cal="impedanceShowShortCal"
                  v-model:thick-lines="impedanceThickLines"
                  v-model:show-data-points="impedanceShowDataPoints"
                  v-model:z-top-ohms="impedanceZTopOhms"
                  v-model:z-bottom-ohms="impedanceZBottomOhms"
                  v-model:z-scale="impedanceZScale"
                  v-model:x-from-hz="impedanceXFromHz"
                  v-model:x-to-hz="impedanceXToHz"
                  v-model:phase-top-deg="impedancePhaseTopDeg"
                  v-model:phase-bottom-deg="impedancePhaseBottomDeg"
                  v-model:autofit-on-done="impedanceAutofitOnDone"
                />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <p v-if="impedanceError" class="text-xs text-red-600 dark:text-red-400">{{ impedanceError }}</p>
                <!-- Amber, not red: the run succeeded, the curve is drawn — it is the setup that is wrong. -->
                <p v-if="impedanceWarning" class="text-xs text-amber-700 dark:text-amber-400">{{ impedanceWarning }}</p>

                <ImpedanceChart
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  annotation-view="Bode"
                  v-if="impedanceView === 'Bode'"
                  ref="impedanceChart"
                  :traces="impedanceTraces"
                  :overlays="visibleImpedanceOverlays"
                  :show-phase="impedanceShowPhase"
                  :show-coherence="impedanceShowCoherence"
                  :show-short-cal="impedanceShowShortCal"
                  :thick-lines="impedanceThickLines"
                  :show-data-points="impedanceShowDataPoints"
                  :z-top-ohms="impedanceZTopOhms"
                  :z-bottom-ohms="impedanceZBottomOhms"
                  :z-scale="impedanceZScale"
                  :x-from-hz="impedanceXFromHz"
                  @axis-window="onImpedanceAxisWindow"
                  @cursor-x="hoveredImpedanceHz = $event"
                  :x-to-hz="impedanceXToHz"
                  :phase-top-deg="impedancePhaseTopDeg"
                  :phase-bottom-deg="impedancePhaseBottomDeg"
                  chrome
                >
                  <template #chrome="z">
                    <ImpedanceChartChrome
                      :run-tone="impedanceTone"
                      :run-label="impedanceStatusHeadline"
                      :run-done="impedanceProgress.done"
                      :run-total="impedanceProgress.total"
                      :run-detail="impedanceRunDetail"
                      :run-settings="impedanceRunSettings"
                      :traces="impedanceTraces"
                      :reference-ohms="impedanceReferenceOhms"
                      :generator-amp-dbv="impedanceTraces.length > 0 && Number.isFinite(impedanceGeneratorAmpDbv) ? impedanceGeneratorAmpDbv : null"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :current-window="z.currentWindow"
                      :x-from-hz="impedanceXFromHz"
                      :x-to-hz="impedanceXToHz"
                      :z-top-ohms="impedanceZTopOhms"
                      :z-bottom-ohms="impedanceZBottomOhms"
                      :overlays="overlays"
                      :drawn-overlays="visibleImpedanceOverlays"
                      v-model:view="impedanceView"
                      v-model:show-phase="impedanceShowPhase"
                      v-model:show-coherence="impedanceShowCoherence"
                      v-model:show-short-cal="impedanceShowShortCal"
                      v-model:z-scale="impedanceZScale"
                      v-model:thick-lines="impedanceThickLines"
                      v-model:show-data-points="impedanceShowDataPoints"
                      v-model:autofit-on-done="impedanceAutofitOnDone"
                      @autofit="impedanceDisplayPanel?.autofitAll()"
                      @back="z.back()"
                      @reset="z.reset()"
                      @set-axis="onImpedanceAxisWindow"
                    />
                  </template>
                </ImpedanceChart>
                <ImpedancePlaneChart
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  v-else
                  ref="impedancePlaneChart"
                  :traces="impedanceTraces"
                  :overlays="visibleImpedanceOverlays"
                  :x-from-hz="impedanceXFromHz"
                  :x-to-hz="impedanceXToHz"
                  :thick-lines="impedanceThickLines"
                  chrome
                >
                  <template #chrome="z">
                    <ImpedanceChartChrome
                      :run-tone="impedanceTone"
                      :run-label="impedanceStatusHeadline"
                      :run-done="impedanceProgress.done"
                      :run-total="impedanceProgress.total"
                      :run-detail="impedanceRunDetail"
                      :run-settings="impedanceRunSettings"
                      :traces="impedanceTraces"
                      :reference-ohms="impedanceReferenceOhms"
                      :generator-amp-dbv="impedanceTraces.length > 0 && Number.isFinite(impedanceGeneratorAmpDbv) ? impedanceGeneratorAmpDbv : null"
                      :zoomed="z.zoomed"
                      :can-go-back="z.canGoBack"
                      :expand-target="z.root"
                      :current-window="z.currentWindow"
                      :plane-window="z.planeWindow"
                      :set-plane-window="z.setPlaneWindow"
                      :x-from-hz="impedanceXFromHz"
                      :x-to-hz="impedanceXToHz"
                      :z-top-ohms="impedanceZTopOhms"
                      :z-bottom-ohms="impedanceZBottomOhms"
                      :overlays="overlays"
                      :drawn-overlays="visibleImpedanceOverlays"
                      v-model:view="impedanceView"
                      v-model:show-phase="impedanceShowPhase"
                      v-model:show-coherence="impedanceShowCoherence"
                      v-model:show-short-cal="impedanceShowShortCal"
                      v-model:z-scale="impedanceZScale"
                      v-model:thick-lines="impedanceThickLines"
                      v-model:show-data-points="impedanceShowDataPoints"
                      v-model:autofit-on-done="impedanceAutofitOnDone"
                      @autofit="impedanceDisplayPanel?.autofitAll()"
                      @back="z.back()"
                      @reset="z.reset()"
                      @set-axis="onImpedanceAxisWindow"
                    />
                  </template>
                </ImpedancePlaneChart>
              </div>

              <ResultsDrawer :tabs="IMPEDANCE_DRAWER_TABS">
                <template #tab-readings>
                  <ImpedanceComparisonPanel
                    v-model:dut-type="impedanceDutType"
                    v-model:equivalent-hz="impedanceEquivalentHz"
                    v-model:added-mass-g="impedanceAddedMassG"
                  v-model:free-run-id="impedanceAddedMassFreeId"
                  v-model:loaded-run-id="impedanceAddedMassLoadedId"
                    v-model:sd-cm2="impedanceSdCm2"
                    :traces="impedanceTraces"
                    :overlays="visibleImpedanceOverlays"
                    :reference-ohms="impedanceReferenceOhms"
                    :generator-amp-dbv="impedanceTraces.length > 0 && Number.isFinite(impedanceGeneratorAmpDbv) ? impedanceGeneratorAmpDbv : null"
                  />
                </template>
                <!-- Large tiles of the chart's chips, the curve at the cursor and the component fit
                     (impedance/readoutTiles.ts). -->
                <template #tab-readouts>
                  <ReadoutsPanel
                    :meters="{}"
                    :capture-tones="{}"
                    :intermodulation="{}"
                    :imd-unresolved="{}"
                    :noise="{}"
                    :multitone="{}"
                    :catalogue="IMPEDANCE_READOUT_CATALOGUE"
                    :point-tiles="impedanceReadoutTileSet"
                    :point-label="impedanceReadoutLabel"
                  />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel :views="impedanceAnnotationTable" />
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>
          </template>

          <!-- The three distortion sweeps, in the narrow-design frame (HANDOVER.md §3.5, ported
               2026-12-09): the sweep form is the Setup item, the display rail's three sections are
               the View items, Run sweep / Cancel are in the measurement bar, and the readings and the
               two point previews are the results drawer's Live sweep tab. See
               layout/sweepRailItems.ts for the ids. -->
          <template v-else-if="isSweepKind">
            <IconRailLayout :items="sweepRailItemList">
              <template #item-sweep>
                <ImdSweepConfigPanel
                  v-if="isImdSweep"
                  ref="imdSweepConfigPanel"
                  :running="sweepRunning"
                  :sweep-sample-rates-hz="ranges?.sweepSampleRatesHz"
                  :output-ranges-dbv="generatorLevelRanges"
                  :input-ranges-dbv="ranges?.inputRangesDbv"
                  @run="runImdSweep"
                />
                <AmplitudeSweepConfigPanel
                  v-else-if="isAmplitudeSweep"
                  ref="amplitudeSweepConfigPanel"
                  :running="sweepRunning"
                  :sweep-sample-rates-hz="ranges?.sweepSampleRatesHz"
                  :output-ranges-dbv="generatorLevelRanges"
                  :input-ranges-dbv="ranges?.inputRangesDbv"
                  @run="runAmplitudeSweep"
                />
                <SweepConfigPanel
                  v-else
                  ref="sweepConfigPanel"
                  :running="sweepRunning"
                  :sweep-sample-rates-hz="ranges?.sweepSampleRatesHz"
                  @run="runSweep"
                />
              </template>
              <!-- One SweepDisplayPanel per View item, each drawing its own section. -->
              <template v-for="section in SWEEP_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>
                <SweepDisplayPanel
                  :ref="(el) => onSweepDisplayPanel(section, el)"
                  :section="section"
                  :trace-family="sweepTraceFamily"
                  v-model:unit="sweepUnit"
                  v-model:show-noise-floor="sweepShowNoiseFloor"
                  v-model:show-magnitude="sweepShowMagnitude"
                  v-model:show-thd="sweepShowThd"
                  v-model:show-d2="sweepShowD2"
                  v-model:show-d3="sweepShowD3"
                  v-model:show-d4="sweepShowD4"
                  v-model:show-d5="sweepShowD5"
                  v-model:show-d6-plus="sweepShowD6Plus"
                  v-model:show-thd-n="sweepShowThdN"
                  v-model:show-snr="sweepShowSnr"
                  v-model:show-left="sweepShowLeft"
                  v-model:show-right="sweepShowRight"
                  v-model:thick-lines="sweepThickLines"
                  v-model:show-data-points="sweepShowDataPoints"
                  v-model:y-max-percent="sweepYMaxPercent"
                  v-model:y-min-percent="sweepYMinPercent"
                  v-model:y-top-db="sweepYTopDb"
                  v-model:y-bottom-db="sweepYBottomDb"
                  v-model:y-sinad-top-db="sweepYSinadTopDb"
                  v-model:y-sinad-bottom-db="sweepYSinadBottomDb"
                  v-model:y-linearity-top-db="sweepYLinearityTopDb"
                  v-model:y-linearity-bottom-db="sweepYLinearityBottomDb"
                  :linearity-offered="isThdAmplitudeSweep"
                  v-model:x-from="sweepXFrom"
                  v-model:x-to="sweepXTo"
                  v-model:x-axis="sweepChartXAxis"
                  v-model:autofit-on-done="sweepAutofitOnDone"
                  :max-output-offered="isThdAmplitudeSweep"
                  v-model:show-max-output="sweepShowMaxOutput"
                  v-model:max-output-criterion="sweepMaxOutputCriterion"
                  v-model:max-output-percent="sweepMaxOutputPercent"
                />
              </template>

              <div class="flex min-w-0 flex-col gap-2">
                <p v-if="sweepError" class="text-xs text-red-600 dark:text-red-400">{{ sweepError }}</p>
                <p v-else-if="sweepStopReason" class="text-xs text-amber-600 dark:text-amber-400">
                  {{ sweepStopReason }}
                </p>
                <p v-if="!sweepError && sweepTrustNote" class="text-xs text-amber-600 dark:text-amber-400">
                  {{ sweepTrustNote }}
                </p>

                <ThdSweepChart
                  v-model:annotations="shownAnnotations"
                  v-model:annotation-armed="annotationArmed"
                  ref="sweepChart"
                  readings-to="#sweep-readings-host"
                  chrome
                  v-model:autofit-on-done="sweepAutofitOnDone"
                  :run-tone="sweepTone"
                  :run-label="sweepStatusHeadline"
                  :run-done="sweepIndex"
                  :run-total="sweepTotal"
                  :run-detail="sweepRunDetail"
                  :run-settings="sweepRunSettings"
                  @autofit="autofitSweepChart"
                  v-model:unit="sweepUnit"
                  v-model:show-noise-floor="sweepShowNoiseFloor"
                  v-model:show-magnitude="sweepShowMagnitude"
                  v-model:show-thd="sweepShowThd"
                  v-model:show-d2="sweepShowD2"
                  v-model:show-d3="sweepShowD3"
                  v-model:show-d4="sweepShowD4"
                  v-model:show-d5="sweepShowD5"
                  v-model:show-d6-plus="sweepShowD6Plus"
                  v-model:show-thd-n="sweepShowThdN"
                  v-model:show-snr="sweepShowSnr"
                  v-model:show-left="sweepShowLeft"
                  v-model:show-right="sweepShowRight"
                  v-model:thick-lines="sweepThickLines"
                  v-model:show-data-points="sweepShowDataPoints"
                  :y-max-percent="sweepYMaxPercent"
                  :y-min-percent="sweepYMinPercent"
                  :y-top-db="sweepYTopDb"
                  :y-bottom-db="sweepYBottomDb"
                  :y-sinad-top-db="sweepYSinadTopDb"
                  :y-sinad-bottom-db="sweepYSinadBottomDb"
                  :y-linearity-top-db="sweepYLinearityTopDb"
                  :y-linearity-bottom-db="sweepYLinearityBottomDb"
                  :linearity-offered="isThdAmplitudeSweep"
                  :x-from="sweepXFrom"
                  @axis-window="onSweepAxisWindow"
                  :x-to="sweepXTo"
                  :x-axis="sweepChartXAxis"
                  :kind="currentType?.kind ?? ''"
                  :overlays="overlays"
                  :selected-left="sweepSelectedLeft"
                  :selected-right="sweepSelectedRight"
                  :pinned-x="pinnedSweepX"
                  :overlay-selections="sweepOverlaySelections"
                  :trace-family="sweepTraceFamily"
                  :max-output="sweepMaxOutputSpec"
                  v-model:show-max-output="sweepShowMaxOutput"
                  @cursor-x="onSweepCursorX"
                  @cursor-pin="onSweepCursorPin"
                />
              </div>

              <ResultsDrawer :tabs="sweepDrawerTabList" :badges="drawerBadges">
                <!-- The readings at the selected point (teleported here by ThdSweepChart, which still
                     builds them) beside the Spectrum and Oscilloscope of that point, then one more
                     pair per history item drawn on the chart. -->
                <template #tab-live>
                  <div class="grid gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,620px)]" data-sweep-live>
                    <div id="sweep-readings-host" class="min-w-0"></div>
                    <div v-if="sweepPoints.length > 0" class="flex min-w-0 flex-col gap-3">
                      <div class="grid grid-cols-2 gap-3">
                        <SweepFftPreviewChart
                          :point-left="sweepSelectedLeft"
                          :point-right="sweepSelectedRight"
                          :fit-range="sweepPreviewFitRange"
                          :level-stepped="isAmplitudeSweep"
                        />
                        <SweepScopePreviewChart
                          :point-left="sweepSelectedLeft"
                          :point-right="sweepSelectedRight"
                          :fit-range="sweepScopeFitRange"
                          :level-stepped="isAmplitudeSweep"
                        />
                      </div>
                      <div v-for="overlay in visibleSweepOverlays" :key="overlay.id" class="grid grid-cols-2 gap-3">
                        <SweepFftPreviewChart
                          :label="overlay.detail.name"
                          :point-left="selectedSweepPointForOverlay(overlay, 0)"
                          :point-right="selectedSweepPointForOverlay(overlay, 1)"
                          :fit-range="sweepPreviewFitRange"
                          :level-stepped="isAmplitudeSweep"
                        />
                        <SweepScopePreviewChart
                          :label="overlay.detail.name"
                          :point-left="selectedSweepPointForOverlay(overlay, 0)"
                          :point-right="selectedSweepPointForOverlay(overlay, 1)"
                          :fit-range="sweepScopeFitRange"
                          :level-stepped="isAmplitudeSweep"
                        />
                      </div>
                    </div>
                  </div>
                </template>
                <template #tab-noise-modulation>
                  <NoiseModulationPanel :runs="noiseModulationRuns" :running="sweepRunning" />
                </template>
                <!-- The large tiles, reading the record being measured right now (readouts/widgets.ts). -->
                <template #tab-readouts>
                  <ReadoutsPanel
                    :meters="meters"
                    :capture-tones="captureTones"
                    :intermodulation="intermodulation"
                    :imd-unresolved="imdUnresolved"
                    :noise="noise"
                    :multitone="multitone"
                    :stimulus="sweepReadoutStimulus"
                    :point-tiles="sweepReadoutPointTiles"
                    :point-label="sweepReadoutPointLabel"
                    :spark-series="sweepReadoutSparkSeries"
                  />
                </template>
                <template #tab-annotations>
                  <AnnotationsDrawerPanel :views="SWEEP_ANNOTATION_TABLE" />
                </template>
                <template #tab-notes>
                  <MeasurementNotesPanel />
                </template>
                <template #tab-history>
                  <HistoryTable @error="reportError" @report="openReport" />
                </template>
              </ResultsDrawer>
            </IconRailLayout>
          </template>

          <!-- FFT Spectrum screen, in the narrow-design frame (HANDOVER.md, 2026-12-08): one icon
               rail where the settings rail and the display rail used to be, each panel a rail item
               that floats over the chart or is pinned beside it. Run/Single/Stop are in the
               measurement bar above. The chart column below is unchanged. Each #item-* slot holds
               exactly one rail item's panel -- see layout/fftRailItems.ts for the ids. -->
          <template v-else>
          <IconRailLayout :items="FFT_RAIL_ITEMS">
            <template #item-generator>
              <GeneratorPanel
                ref="generatorPanel"
                :ranges="ranges"
                :device-kind="status?.deviceKind"
                :restore="fftGeneratorRestore"
                :measurement-hi-freq-hz="spectrumConfig?.measurementHiFreqHz"
                :acquiring="status?.acquiring ?? false"
                filtered
                passthrough
                level-modes
                @change="applyGeneratorLive"
              />
            </template>
            <template #item-fft>
              <SpectrumConfigPanel
                ref="spectrumConfigPanel"
                :ranges="ranges"
                @error="reportError"
                @sample-rate-change="onSampleRateChange"
              />
            </template>
            <template #item-weighting>
              <BandwidthWeightingPanel :noise="noise" @error="reportError" />
            </template>
            <template #item-filters>
              <FilterChainPanel />
            </template>
            <template #item-level>
              <ChartDisplayPanel :ranges="ranges" section="level" />
            </template>
            <template #item-freq>
              <ChartDisplayPanel :ranges="ranges" section="freq" />
            </template>
            <template #item-display>
              <ChartDisplayPanel :ranges="ranges" section="display" />
            </template>
            <!-- The chart card (narrow design step 2) and, under it, the results drawer (step 3):
                 the column no longer scrolls to reach anything — what used to stack under the chart
                 is a drawer tab, and the chart is fitted to whatever height the drawer leaves it. -->
            <div class="min-w-0">
              <SpectrumChart
                ref="spectrumChart"
                @axis-window="onSpectrumAxisWindow"
                :spectrum="spectrum"
                :meters="meters"
                :multitone="multitone"
                :overlays="overlays"
                :weighting-label="weightingAnnunciator"
                :run-tone="fftTone"
                :run-label="fftHeadline"
                :run-done="fftAveragesTaken"
                :run-total="fftAverageCount"
                :run-detail="fftRunDetail"
                :run-detail-title="fftRunDetailTitle"
                :run-settings="fftRunSettings"
                @viewport-change="onSpectrumViewportChange"
              >
                <template #readouts>
                  <GeneratorMetricsPanel />
                  <MetricsPanel
                    v-if="spectrumConfig?.processLeft ?? true"
                    channel-label="L"
                    :meters="meters[0] ?? null"
                    :generator-tones="captureTones[0] ?? []"
                    :imd="intermodulation[0] ?? null"
                    :imd-unresolved="imdUnresolved[0] ?? false"
                    :noise="noise[0] ?? null"
                    :multitone="multitone[0] ?? null"
                  />
                  <MetricsPanel
                    v-if="spectrumConfig?.processRight ?? true"
                    channel-label="R"
                    :meters="meters[1] ?? null"
                    :generator-tones="captureTones[1] ?? []"
                    :imd="intermodulation[1] ?? null"
                    :imd-unresolved="imdUnresolved[1] ?? false"
                    :noise="noise[1] ?? null"
                    :multitone="multitone[1] ?? null"
                  />
                  <!-- The mockup's dashed +. Icon-only: the row's width belongs to the readings,
                       and a reader who empties the strip still has this button standing where the
                       chips were. Its tooltip is the word it lost. -->
                  <button
                    type="button"
                    class="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-300 text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                    title="Choose which readings appear on this strip."
                    aria-label="Choose which readings appear on this strip"
                    @click="metricPickerOpen = true"
                  >
                    <ToolbarIcon name="plus" />
                  </button>
                </template>
              </SpectrumChart>
            </div>

            <ResultsDrawer :tabs="fftDrawerTabList" :badges="drawerBadges">
              <!-- The large tiles of forum post #90: any reading the chips have, at a size read from
                   across the bench, optionally with a bar (readouts/widgets.ts). -->
              <template #tab-readouts>
                <ReadoutsPanel
                  :meters="meters"
                  :capture-tones="captureTones"
                  :intermodulation="intermodulation"
                  :imd-unresolved="imdUnresolved"
                  :noise="noise"
                  :multitone="multitone"
                />
              </template>
              <template #tab-meters>
                <div class="p-3">
                  <LevelMetersPanel
                    v-model:settings="chartLevelMeterSettings"
                    :frames="levelMeters"
                    :running="status?.acquiring ?? false"
                    :channels="meteredChannels"
                    :subject="currentType?.id ?? null"
                  />
                </div>
              </template>
              <template #tab-goniometer>
                <div class="p-3">
                  <GoniometerPanel
                    v-model:settings="chartGoniometerSettings"
                    :frame="goniometerFrame"
                    :running="status?.acquiring ?? false"
                    :subject="currentType?.id ?? null"
                  />
                </div>
              </template>
              <!-- The extra views are tabs the View menu shows or hides; a hidden one's body
                   stays mounted, so the spectrogram keeps its history (layout/fftRailItems.ts). -->
              <template #tab-spectrogram>
                <div class="p-3">
                  <SpectrogramChart
                    ref="spectrogramChart"
                    v-model:annotations="shownAnnotations"
                    v-model:annotation-armed="annotationArmed"
                    :spectrum="spectrum"
                  />
                </div>
              </template>
              <template #tab-oscilloscope>
                <div class="p-3">
                  <OscilloscopeChart
                    v-model:annotations="shownAnnotations"
                    v-model:annotation-armed="annotationArmed"
                    :scope="scope"
                    :residual="scopeResidual"
                    :residual-withheld="scopeResidualWithheld"
                    :status="status"
                  />
                </div>
              </template>
              <template #tab-harmonics>
                <div class="flex flex-col gap-4 p-3">
                  <!-- The multitone table takes the harmonics table's place while a comb plays: it
                       is the comb's own distortion reading. Its columns follow the Channels switches
                       exactly as the harmonics grid does -- see peakTableGridClass. -->
                  <div v-if="multitoneConfigured" :class="peakTableGridClass">
                    <MultitoneTable v-if="chartVisibleL" :multitone="multitone" :channel="0" channel-label="L" />
                    <MultitoneTable v-if="chartVisibleR" :multitone="multitone" :channel="1" channel-label="R" />
                  </div>
                  <HarmonicsToolbar
                    v-if="showFundamentalMarkers && (chartVisibleL || chartVisibleR)"
                    :meters="meters"
                    :channels="harmonicsChannels"
                    :subject="currentType?.name ?? null"
                  />
                  <div v-if="showFundamentalMarkers && (chartVisibleL || chartVisibleR)" :class="peakTableGridClass">
                    <div v-if="chartVisibleL" class="flex flex-col gap-4">
                      <HarmonicsTable :meters="meters" :channel="0" channel-label="L" />
                      <ImdProductsTable v-if="imdConfigured" :imd="intermodulation" :channel="0" channel-label="L" :configured="imdConfigured" :unresolved="imdUnresolved[0] ?? false" />
                    </div>
                    <div v-if="chartVisibleR" class="flex flex-col gap-4">
                      <HarmonicsTable :meters="meters" :channel="1" channel-label="R" />
                      <ImdProductsTable v-if="imdConfigured" :imd="intermodulation" :channel="1" channel-label="R" :configured="imdConfigured" :unresolved="imdUnresolved[1] ?? false" />
                    </div>
                  </div>
                  <p v-if="!multitoneConfigured && !showFundamentalMarkers" class="text-[12px] text-neutral-500 dark:text-neutral-400">
                    No harmonics to list: this stimulus has no single fundamental for them to be harmonics of.
                  </p>
                </div>
              </template>
              <template #tab-other-peaks>
                <div class="flex flex-col gap-3 p-3">
                  <OtherPeaksToolbar
                    v-if="showFundamentalMarkers && (chartVisibleL || chartVisibleR)"
                    :meters="meters"
                    :channels="harmonicsChannels"
                    :mains-hz="mainsFrequencyHz"
                    :subject="currentType?.name ?? null"
                  />
                  <div v-if="showFundamentalMarkers && (chartVisibleL || chartVisibleR)" :class="peakTableGridClass">
                    <OtherPeaksTable v-if="chartVisibleL" :meters="meters" :channel="0" channel-label="L" :mains-hz="mainsFrequencyHz" />
                    <OtherPeaksTable v-if="chartVisibleR" :meters="meters" :channel="1" channel-label="R" :mains-hz="mainsFrequencyHz" />
                  </div>
                  <p v-else class="text-[12px] text-neutral-500 dark:text-neutral-400">
                    No other peaks to list: they are found relative to a single fundamental, and this stimulus has none.
                  </p>
                </div>
              </template>
              <template #tab-ripple>
                <div class="p-3">
                  <RippleTable :mains-lines="mainsLines" :tone-freqs-hz="captureToneFreqsHz" />
                </div>
              </template>
              <template #tab-dynamic-range>
                <div class="p-3">
                  <DynamicRangePanel
                    :meters="meters"
                    :noise="noise"
                    :can-adjust-generator="canOffsetStimulusLevels(stimulusKind)"
                    @adjust-generator="offsetFftGenerator"
                  />
                </div>
              </template>
              <template #tab-annotations>
                <ChartDisplayPanel :ranges="ranges" section="annotations" />
              </template>
              <template #tab-notes>
                <MeasurementNotesPanel />
              </template>
              <!-- The History list and History details together, the handover's merged tab. The list
                   is the tab's first panel, so it is drawn bare with its tools in the strip; details
                   stays a card under it until the two are one table. -->
              <!-- One row per stored result: the checklist and History details merged (Joost,
                   2026-12-09). The overlay list went with them, the row's swatch saying the same. -->
              <template #tab-history>
                <HistoryTable @error="reportError" @report="openReport" />
              </template>
            </ResultsDrawer>
          </IconRailLayout>

          </template>
        </template>

        <p v-else class="text-sm text-neutral-400 dark:text-neutral-600">
          Select a measurement from the sidebar, or add a new one to get started.
        </p>
      </main>
    </div>

    <DeviceStatusBar
      :status="status"
      :error="error"
      :connecting="connecting"
      :ranges="ranges"
      :runner-active="runnerActive"
      :load="loadStatus"
      @set-device-kind="setDeviceKind"
      @set-simulated-profile="setSimulatedProfile"
      @set-ranging-mode="setRangingMode"
      @set-input-range="setInputRangeManually"
      @open-devices="deviceDialogOpen = true"
      @open-qa40x="qa40xDialogOpen = true"
      @open-load="loadDialogOpen = true"
      @open-microphones="microphoneDialogOpen = true"
      @set-external-gain="setExternalGain"
      @set-output-connection="setOutputConnection"
      @set-output-range="setOutputRangeManually"
      @connect="connectDevice"
    />

    <SaveMeasurementDialog :open="saveDialogOpen" @close="saveDialogOpen = false" />
    <!--
      One flag, four dialogs, chosen by the open measurement's kind -- the same thing the Import
      button's own tooltip says it will read. The transient one is the `else`, so a kind that grew
      an Import button without a dialog of its own lands somewhere rather than nowhere; today
      HistoryTable's canImport never raises the flag on one.
    -->
    <AcSimulationImportDialog
      :open="simulationImportOpen && isFrequencyResponseKind(currentType?.kind)"
      :measurement-type-id="currentTypeId"
      @close="closeSimulationImport()"
      @imported="onSimulationImported"
    />

    <AcImpedanceImportDialog
      :open="simulationImportOpen && isImpedanceKind(currentType?.kind)"
      :measurement-type-id="currentTypeId"
      @close="closeSimulationImport()"
      @imported="onSimulationImported"
    />

    <!--
      The scope screen's own: a transient stored as the waveform itself, t = 0 put on the trigger
      the screen shows -- the level as dragged on the chart, not only as last saved.
    -->
    <ScopeSimulationImportDialog
      :open="simulationImportOpen && isOscilloscopeKind(currentType?.kind)"
      :measurement-type-id="currentTypeId"
      :trigger="{
        kind: scopeTriggerKind,
        source: scopeTriggerSource,
        levelV: scopeTriggerLevelV,
        hysteresisV: scopeTriggerHysteresisV,
      }"
      @close="closeSimulationImport()"
      @imported="onSimulationImported"
    />

    <SimulationImportDialog
      :open="
        simulationImportOpen &&
        !isFrequencyResponseKind(currentType?.kind) &&
        !isImpedanceKind(currentType?.kind) &&
        !isOscilloscopeKind(currentType?.kind)
      "
      :measurement-type-id="currentTypeId"
      :sweep-axis="simulationSweepAxis"
      :load-ohms="loadOhms"
      @close="closeSimulationImport()"
      @imported="onSimulationImported"
    />
    <SaveAsDialog
      :open="saveTypeAsOpen"
      title="Save measurement as…"
      label="New measurement name"
      @close="saveTypeAsOpen = false"
      @confirm="confirmSaveTypeAs"
    />
    <ProjectDialog
      :open="projectDialogOpen"
      :mode="projectDialogMode"
      :current="currentProject"
      @close="projectDialogOpen = false"
      @confirm="confirmProjectDialog"
    />
    <FileBrowserDialog
      :open="openProjectDialogOpen"
      mode="open"
      remember-as="project"
      @close="openProjectDialogOpen = false"
      @select="openProjectFile"
    />
    <ConfirmDialog />
    <MetricPickerDialog :open="metricPickerOpen" @close="metricPickerOpen = false" />
    <ScopeMeasurementPickerDialog
      :open="scopeMeasurementPickerOpen"
      :sources="scopeMeasurementSourceList"
      @close="scopeMeasurementPickerOpen = false"
    />
    <ReportDialog
      :open="reportOpen"
      :live-subject="reportLiveSubject"
      :preselect-result-id="reportPreselectResultId"
      @close="reportOpen = false"
    />
    <!-- The open measurement's name is the title the box opens with unless Save text is keeping
         one -- see ScreenshotDialog's own remarks. -->
    <ScreenshotDialog
      :open="screenshotDialogOpen"
      :default-title="currentType?.name ?? ''"
      @close="screenshotDialogOpen = false"
      @confirm="screenshotChart"
    />
    <ProjectReportDialog
      :open="projectReportOpen"
      :project="currentProject"
      :types="types"
      :live-subject="reportLiveSubject"
      :initial-result-ids="runListReportIds"
      @close="projectReportOpen = false"
    />
    <RunListDialog
      :bench="runListBench"
      :output-balanced="status?.outputBalanced === true"
      :simulated="status?.deviceKind === 'Simulated'"
      :start-blocked="runListStartBlocked"
      @report="openRunListReport"
    />
    <ProjectExportDialog
      :open="projectExportOpen"
      :project="currentProject"
      @close="projectExportOpen = false"
    />
    <ProjectBackupsDialog
      :open="projectBackupsOpen"
      :project-open="currentProject !== null"
      @close="projectBackupsOpen = false"
    />
    <ProjectImportDialog
      :open="projectImportOpen"
      :types="types"
      @close="projectImportOpen = false"
      @imported="onMeasurementsImported"
    />
    <ConfigDialog :open="configDialogOpen" @close="closeConfigDialog" />
    <!-- Nothing is passed in and nothing comes back: the calculators are standalone, so none
         of them can read the analyzer, write a setting or touch the open project. -->
    <CalculatorsDialog :open="calculatorsDialogOpen" @close="calculatorsDialogOpen = false" />

    <!-- The global designer. Its own instance rather than the FFT rail’s, which belongs to the
         measurement that is open and is only mounted on that screen. -->
    <FilterChainDialog
      :open="filterDesignerOpen"
      :sample-rate-hz="designerSampleRateHz"
      designer
      @close="filterDesignerOpen = false"
    />
    <!-- `screenshot` and `clientState` are callbacks rather than props: nothing is rendered or
         serialized until the dialog actually asks, so the button costs nothing until it is pressed.
         The PNG is the Screenshot button's own export at a fixed size -- a report wants a picture
         that is legible rather than one the user has chosen a size for. -->
    <IssueReportDialog
      :open="issueReportDialogOpen"
      :screenshot="issueReportScreenshot"
      :client-state="issueReportClientState"
      @close="issueReportDialogOpen = false"
    />
    <!-- Fed by the app's own status poll and range read rather than a second one of its own: the
         generator's rate ladder is the *generating half's* and comes from /ranges, not from a list
         in the client. The same reasoning as the QA40x dialog beside it, and ConfigDialog's
         draft-string bug was a dialog that polled. -->
    <DeviceSettingsDialog
      :open="deviceDialogOpen"
      :status="status"
      :ranges="ranges"
      @close="closeDeviceDialog"
    />
    <!-- The status's own poll feeds this rather than a second one of its own: the step-down delay is
         read back off the device, and ConfigDialog's draft-string bug was a dialog that polled. -->
    <Qa40xDialog
      :open="qa40xDialogOpen"
      :status="status"
      @close="closeQa40xDialog"
      @configuration="openConfigurationFromQa40x"
    />
    <!-- Always mounted, like the others, and fed by the app's own load poll — never one of its own.
         Harmless on a bench with no load: the box that opens it does not exist there. -->
    <ProgrammableLoadDialog
      :open="loadDialogOpen"
      :runner-active="runnerActive"
      @close="loadDialogOpen = false"
      @configuration="openConfigurationFromLoad"
    />
    <MicrophoneDialog
      :open="microphoneDialogOpen"
      :runner-active="runnerActive"
      @close="microphoneDialogOpen = false"
      @configuration="openConfigurationFromMicrophones"
    />
    <AboutDialog :open="aboutDialogOpen" @close="aboutDialogOpen = false" />
    <ManualDialog />
  </div>
</template>
