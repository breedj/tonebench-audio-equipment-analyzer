import {
  FFT_SPECTRUM_KIND,
  isCrosstalkKind,
  isFrequencyResponseKind,
  isImpedanceKind,
  isImpulseResponseKind,
  isOscilloscopeKind,
  isOutputImpedanceKind,
  isPotTrackingKind,
  isMonitorKind,
  isInputNoiseKind,
  isCmrrKind,
  isWowFlutterKind,
  isSweepKind,
} from '../measurements/kinds'
import { CMRR_ANNOTATION_VIEW, FLUTTER_SPECTRUM_ANNOTATION_VIEW, WOW_FLUTTER_ANNOTATION_VIEW, INPUT_NOISE_ANNOTATION_VIEW, MONITOR_ANNOTATION_VIEW, POT_TRACKING_ANNOTATION_VIEW } from '../charts/annotationViews'

/**
 * The chart views a report of a kind can carry — the screen's own projections and views, by the
 * names the screen uses. A kind with one view has no choice to make and the dialog shows none.
 *
 * `combinable` says whether several measurements can share one chart of this view: the charts that
 * take history overlays can (the Bode plots, the spectrum, the sweep, the polar projections), the
 * ones that draw a single measurement cannot (the impulse, the harmonics, the decay surfaces, the
 * impedance locus) and get one chart per measurement in a combined report.
 */
export interface ReportView {
  id: string
  label: string
  combinable: boolean
}

const SPECTRUM_VIEWS: ReportView[] = [{ id: 'Spectrum', label: 'Spectrum', combinable: true }]
const SWEEP_VIEWS: ReportView[] = [{ id: 'Sweep', label: 'Distortion', combinable: true }]
const RESPONSE_VIEWS: ReportView[] = [
  { id: 'Bode', label: 'Bode', combinable: true },
  { id: 'Nyquist', label: 'Nyquist', combinable: true },
  { id: 'Nichols', label: 'Nichols', combinable: true },
  { id: 'PoleZero', label: 'Poles and zeros', combinable: true },
  // Not combinable: a raster is one fitted model's field, and two measurements cannot share it any
  // more than two can share a decay surface.
  { id: 'SPlane', label: '|H(s)| surface', combinable: false },
]
const IMPULSE_VIEWS: ReportView[] = [
  { id: 'Impulse', label: 'Impulse', combinable: false },
  { id: 'Response', label: 'Response', combinable: true },
  { id: 'Harmonics', label: 'Harmonics', combinable: false },
  { id: 'Csd', label: 'Cumulative spectral decay', combinable: false },
  { id: 'BurstDecay', label: 'Burst decay', combinable: false },
  // Not combinable: each is an analysis fetched for its own measurement, and a report draws one.
  { id: 'Step', label: 'Step response', combinable: false },
  { id: 'EnergyDecay', label: 'Energy decay', combinable: false },
]
const IMPEDANCE_VIEWS: ReportView[] = [
  { id: 'Bode', label: 'Bode', combinable: true },
  { id: 'Nyquist', label: 'Nyquist', combinable: false },
]
const CROSSTALK_VIEWS: ReportView[] = [{ id: 'Crosstalk', label: 'Crosstalk', combinable: true }]
const OUTPUT_IMPEDANCE_VIEWS: ReportView[] = [{ id: 'Bode', label: 'Output impedance', combinable: true }]
const POT_TRACKING_VIEWS: ReportView[] = [{ id: POT_TRACKING_ANNOTATION_VIEW, label: 'Tracking error', combinable: true }]
const MONITOR_VIEWS: ReportView[] = [{ id: MONITOR_ANNOTATION_VIEW, label: 'Monitor', combinable: true }]
const INPUT_NOISE_VIEWS: ReportView[] = [{ id: INPUT_NOISE_ANNOTATION_VIEW, label: 'Input-referred noise', combinable: true }]
const CMRR_VIEWS: ReportView[] = [{ id: CMRR_ANNOTATION_VIEW, label: 'CMRR', combinable: true }]
const WOW_FLUTTER_VIEWS: ReportView[] = [
  { id: WOW_FLUTTER_ANNOTATION_VIEW, label: 'Speed deviation', combinable: true },
  { id: FLUTTER_SPECTRUM_ANNOTATION_VIEW, label: 'Flutter spectrum', combinable: true },
]
// Not combinable, and the id is the annotation view's: a waveform chart draws one record and takes
// no overlays, so two measurements cannot share it any more than two can share a decay surface.
const OSCILLOSCOPE_VIEWS: ReportView[] = [{ id: 'Oscilloscope', label: 'Waveform', combinable: false }]

export function reportViewsForKind(kind: string | null | undefined): readonly ReportView[] {
  if (kind === FFT_SPECTRUM_KIND) return SPECTRUM_VIEWS
  if (isSweepKind(kind)) return SWEEP_VIEWS
  if (isFrequencyResponseKind(kind)) return RESPONSE_VIEWS
  if (isImpulseResponseKind(kind)) return IMPULSE_VIEWS
  if (isImpedanceKind(kind)) return IMPEDANCE_VIEWS
  if (isCrosstalkKind(kind)) return CROSSTALK_VIEWS
  if (isOutputImpedanceKind(kind)) return OUTPUT_IMPEDANCE_VIEWS
  if (isPotTrackingKind(kind)) return POT_TRACKING_VIEWS
  if (isMonitorKind(kind)) return MONITOR_VIEWS
  if (isInputNoiseKind(kind)) return INPUT_NOISE_VIEWS
  if (isCmrrKind(kind)) return CMRR_VIEWS
  if (isWowFlutterKind(kind)) return WOW_FLUTTER_VIEWS
  if (isOscilloscopeKind(kind)) return OSCILLOSCOPE_VIEWS
  return []
}

/** What a report includes until the user chooses: the kind's first view, which is the screen's own default. */
export function defaultReportViews(kind: string | null | undefined): string[] {
  const first = reportViewsForKind(kind)[0]
  return first ? [first.id] : []
}
