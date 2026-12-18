import {
  FFT_SPECTRUM_KIND,
  THD_VS_AMPLITUDE_KIND,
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

/**
 * The elements a report of a measurement can include, by measurement kind.
 *
 * The ids are what `report.settings` stores (see useReportSettings) and what the builders switch on;
 * the labels are what the Report dialog shows. Every kind offers its chart, its description and its
 * settings; readings (the panel's numbers) are added per kind as a builder under report/builders —
 * the frequency response has its Measurements panel, the FFT its metrics and harmonics tables and
 * the two secondary charts under its spectrum.
 */
export type ReportElementId =
  | 'chart'
  | 'description'
  | 'settings'
  | 'measurements'
  | 'component'
  | 'equivalent'
  | 'metrics'
  | 'harmonics'
  | 'otherPeaks'
  | 'ripple'
  | 'dynamicRange'
  | 'noiseModulation'
  | 'oscilloscope'
  | 'spectrogram'
  | 'annotations'

export interface ReportElement {
  id: ReportElementId
  label: string
  hint: string
}

const CHART: ReportElement = {
  id: 'chart',
  label: 'Chart',
  hint: "The main chart, rendered at a fixed size in the light colour scheme with the display panel's view and ranges.",
}

const DESCRIPTION: ReportElement = {
  id: 'description',
  label: 'Description',
  hint: 'The notes on the measurement result and on the measurement itself.',
}

const SETTINGS: ReportElement = {
  id: 'settings',
  label: 'Settings',
  hint: 'The settings the measurement ran with.',
}

const MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: 'The ±1 dB and −3 dB corners, the peak and the reference — the Measurements panel.',
}

const CROSSTALK_MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: 'Each direction at 1 kHz, its worst point and the band ends — the Measurements panel.',
}

const OUTPUT_IMPEDANCE_MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: 'Zout and damping factor at 20 Hz, 1 kHz and 20 kHz, the worst point and the median — the Measurements panel.',
}

const POT_TRACKING_MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: 'The verdict against the tolerance, the largest error and where, the error at 0 to −60 dB and how deep the curve reaches — the Measurements tab.',
}

const INPUT_NOISE_MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: 'Each input’s gain at 1 kHz, input-referred noise flat and A-weighted, density, noise resistance, output noise and S/N against the nominal input — the Measurements tab.',
}

const CMRR_MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: 'Each input’s rejection at the mains frequency, 1 kHz and 10 kHz, the worst point and how many points were at the floor — the Measurements tab.',
}

const WOW_FLUTTER_MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: 'Each input’s weighted wow & flutter (2σ, RMS, peak), unweighted peak and RMS, wow, flutter, speed error and drift, and the spectrum’s largest lines — the Measurements tab.',
}

const MONITOR_MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: 'Every figure on each input: start, end, drift, drift rate, extremes and the time it took to settle — the Measurements tab.',
}

const SWEEP_MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: "Per channel: the worst and best THD or IMD and where they occur, then every point's metrics — the chart's own table.",
}

const IMPEDANCE_MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: 'Peak, minimum and median |Z|, the drive current and the reference resistor — the Measurements panel.',
}

const IMPEDANCE_COMPONENT: ReportElement = {
  id: 'component',
  label: 'Component values',
  hint: "The fit for whatever the screen's Component dropdown says is on the fixture: a capacitor's C/ESR/ESL, an inductor's L/DCR/Q or a driver's Thiele-Small block — with Mms, Cms, Vas and Bl when both the free-air and the mass-loaded run are in the report. Nothing when it says None.",
}

const IMPEDANCE_EQUIVALENT: ReportElement = {
  id: 'equivalent',
  label: 'Equivalent circuit',
  hint: "The series R + jX at the frequency the readout panel's Equivalent circuit block is set to, with the inductance or capacitance that reactance makes.",
}

const IMPULSE_MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: "The peak, the gate and what it resolves, the reference, the records and the generator level — the Measurement block — then each harmonic order's level at 100 Hz, 1 kHz and 10 kHz.",
}

const METRICS: ReportElement = {
  id: 'metrics',
  label: 'Metrics',
  hint: "The readouts on the chart's header strip, per channel — the ones chosen with its + button.",
}

const HARMONICS: ReportElement = {
  id: 'harmonics',
  label: 'Harmonics table',
  hint: 'The fundamental and each harmonic with its frequency, level and dBc, per channel.',
}

/**
 * The biggest things in the spectrum that are <em>not</em> the fundamental or its harmonics.
 *
 * <p>Added 2026-11-28, after a report where it was the one table that could have settled the
 * question and could not be put in the PDF. The screen computes 20 of these and shows them; only
 * the report could not carry them, so a flat row of "harmonics" that was really a 1 kHz comb from a
 * DAC's USB frame clock went undiagnosed through two rounds of e-mail.</p>
 *
 * <p><b>Live subject only</b>, and the hint says so: other peaks are not persisted — there are no
 * rows for them the way there are for harmonics, so <c>storedMeterFrames</c> hands back an empty
 * list. A stored result therefore gets no section at all rather than an empty table, which is the
 * same rule the noise rows already follow: a figure a result never measured is not back-filled.</p>
 */
const OTHER_PEAKS: ReportElement = {
  id: 'otherPeaks',
  label: 'Other peaks table',
  hint:
    'The strongest lines that are neither the fundamental nor a harmonic — mains hum, interference, '
    + 'a comb from something clocked. Only for the measurement on screen: a stored result keeps no peak list.',
}

/**
 * The Ripple tab's table: each mains line on the output and on the supply rail, and the PSRR
 * between them. Prints nothing where the capture read no mains lines — a stored result saved
 * before they were — rather than a table claiming there was no ripple.
 */
const RIPPLE: ReportElement = {
  id: 'ripple',
  label: 'Ripple rejection',
  hint: 'The mains lines on the DUT’s output and on its supply rail, and the PSRR at each — the Ripple tab.',
}

/**
 * The Dynamic range tab: AES17 dynamic range per channel, from the capture's THD+N and the
 * measurement's full scale. Prints nothing until a full scale is set — a figure needs one.
 */
const DYNAMIC_RANGE: ReportElement = {
  id: 'dynamicRange',
  label: 'Dynamic range (AES17)',
  hint: 'Full scale over the noise and distortion left with a tone 60 dB below it — the Dynamic range tab. Needs the full scale set there.',
}

/**
 * The Noise modulation tab: per channel, how far each one-third-octave band's noise moved across
 * the sweep's levels. THD vs amplitude only.
 */
const NOISE_MODULATION: ReportElement = {
  id: 'noiseModulation',
  label: 'Noise modulation',
  hint: 'How far each one-third-octave band’s noise moved across the levels, against what noise alone would show — the Noise modulation tab.',
}

const OSCILLOSCOPE: ReportElement = {
  id: 'oscilloscope',
  label: 'Oscilloscope',
  hint: 'The waveform under the spectrum. Only for the measurement on screen — a stored result keeps no waveform.',
}

const SCOPE_MEASUREMENTS: ReportElement = {
  id: 'measurements',
  label: 'Measurements',
  hint: 'Per drawn channel: maximum, minimum, peak to peak and the mean — then the record itself, its rate and where the trigger sits in it.',
}

const SPECTROGRAM: ReportElement = {
  id: 'spectrogram',
  label: 'Spectrogram',
  hint: 'The spectrogram under the spectrum, with the history it has collected. Only for the measurement on screen, and only while the spectrogram is shown.',
}

const ANNOTATIONS: ReportElement = {
  id: 'annotations',
  label: 'Annotations',
  hint: 'The notes drawn on this measurement’s charts, as a numbered table per chart. The numbers are the labels on the chart images, so a reader can tie one to the other.',
}

/**
 * What every kind offers — the annotations included, since a note is the same thing on every chart
 * and a kind with no readings builder can still carry one.
 */
export const GENERIC_REPORT_ELEMENTS: readonly ReportElement[] = [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS]

export function reportElementsForKind(kind: string | null | undefined): readonly ReportElement[] {
  if (isFrequencyResponseKind(kind)) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, MEASUREMENTS]
  if (isCrosstalkKind(kind)) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, CROSSTALK_MEASUREMENTS]
  if (isOutputImpedanceKind(kind)) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, OUTPUT_IMPEDANCE_MEASUREMENTS]
  if (isPotTrackingKind(kind)) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, POT_TRACKING_MEASUREMENTS]
  if (isMonitorKind(kind)) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, MONITOR_MEASUREMENTS]
  if (isInputNoiseKind(kind)) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, INPUT_NOISE_MEASUREMENTS]
  if (isCmrrKind(kind)) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, CMRR_MEASUREMENTS]
  if (isWowFlutterKind(kind)) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, WOW_FLUTTER_MEASUREMENTS]
  if (kind === THD_VS_AMPLITUDE_KIND) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, SWEEP_MEASUREMENTS, NOISE_MODULATION]
  if (isSweepKind(kind)) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, SWEEP_MEASUREMENTS]
  if (isImpedanceKind(kind))
    return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, IMPEDANCE_MEASUREMENTS, IMPEDANCE_COMPONENT, IMPEDANCE_EQUIVALENT]
  if (isImpulseResponseKind(kind)) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, IMPULSE_MEASUREMENTS]
  if (isOscilloscopeKind(kind)) return [CHART, DESCRIPTION, SETTINGS, ANNOTATIONS, SCOPE_MEASUREMENTS]
  if (kind === FFT_SPECTRUM_KIND)
    return [CHART, DESCRIPTION, SETTINGS, METRICS, HARMONICS, OTHER_PEAKS, RIPPLE, DYNAMIC_RANGE, ANNOTATIONS, OSCILLOSCOPE, SPECTROGRAM]
  return GENERIC_REPORT_ELEMENTS
}

/**
 * What a report of a kind includes until the user chooses: everything the kind offers except the
 * settings — a list of every as-run parameter is the one element most reports are better without,
 * and the one a reader asks for least.
 */
export function defaultReportElements(kind: string | null | undefined): ReportElementId[] {
  return reportElementsForKind(kind)
    .map((element) => element.id)
    .filter((id) => id !== 'settings')
}

/**
 * A stored element choice read back the way it was meant when it was made.
 *
 * <p>The impedance chapter's component fit used to be part of `measurements`; it is its own checkbox
 * now. A choice saved before the split says `measurements` and cannot say `component`, so taken
 * literally it would silently drop a block the user had been getting — the same reasoning as
 * migration 008's backfill, which reproduced the order the list already appeared to have. A choice
 * that mentions either new id was made after the split and is taken exactly as it stands.</p>
 *
 * <p>The FFT screen's spectrogram chapter was called `waterfall` until the chart was renamed. The id
 * is what a stored choice holds, and the caller filters an unknown id out, so a choice made before
 * the rename would silently lose that chapter. Renamed on the way in rather than kept as a second
 * accepted id, so only one id reaches the rest of the client.</p>
 *
 * <p>Takes plain strings, because this is what came back out of a stored settings document and may
 * hold ids no build of this client knows; the caller filters it against what the kind offers.</p>
 */
export function migrateStoredElements(stored: readonly string[]): string[] {
  const renamed = stored.map((id) => (id === 'waterfall' ? 'spectrogram' : id))
  const split = renamed.includes('component') || renamed.includes('equivalent')
  if (split || !renamed.includes('measurements')) return renamed
  return [...renamed, 'component']
}

/** Whether a kind's report can carry its chart — i.e. its chart component exposes `exportPng`. Every kind's does. */
export function reportHasChart(kind: string | null | undefined): boolean {
  return reportElementsForKind(kind).some((element) => element.id === 'chart')
}

/**
 * What a stored element choice means now, for a kind that offers `offered`.
 *
 * <p>Two jobs. It reads the choice the way it was meant (see {@link migrateStoredElements}), and it
 * <b>includes any element the choice was never offered</b> — which is what lets an element added
 * later reach a bench that has already saved a choice.</p>
 *
 * <p>That second half cannot be done the way the impedance split is back-filled. That has a *tell*:
 * a choice naming either new id was made after it. A single new id has none, so a list without it is
 * indistinguishable from one the user deliberately unticked, and back-filling unconditionally would
 * mean unticking it never sticks — for exactly the user who has the feature and does not want it in
 * the report. So the choice records what it was offered when it was made, and anything added since
 * is new rather than declined. `offeredWhenSaved` null or empty (a document written before that was
 * recorded) means every element is new exactly once; the choice is rewritten with its own offered
 * list the next time it is saved, and an untick after that sticks.</p>
 */
export function storedChoiceElements(
  offered: readonly ReportElementId[],
  stored: readonly string[],
  offeredWhenSaved: readonly string[] | null | undefined,
): ReportElementId[] {
  const meant = migrateStoredElements(stored)
  const known = offeredWhenSaved ?? []
  return offered.filter((id) => meant.includes(id) || !known.includes(id))
}
