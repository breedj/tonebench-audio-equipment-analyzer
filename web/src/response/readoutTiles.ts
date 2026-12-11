import type { ResponseTrace } from '../composables/useFrequencyResponse'
import { NOT_APPLICABLE, READOUT_BAR_RANGES, type MetricTile, type ReadoutBar, type ReadoutBarScale } from '../metrics'
import { formatBandwidth, formatCorner, formatDb, formatDelay, formatHz } from './format'
import { nearestColumn, type DelayReadings } from './measurements'
import type { ReadoutCatalogue } from '../readouts/widgets'

/**
 * The frequency-response screen's Readouts (Joost, 2026-12-11): the Measurements tab's own figures
 * as large tiles, and the curve's level, phase, delay and coherence at the chart's cursor.
 *
 * <p><b>Its own list, not the FFT screen's.</b> Those readings are taken from a record's single
 * fundamental, which a chirp and a noise stimulus do not have, so THD, SINAD and the rest would be
 * figures of nothing here. Every tile reads the curve the Measurements tab reads
 * (`primaryResponseTrace`), with the delay figures from `delayReadings` at the same reference band, so
 * the tab and the tiles cannot disagree. A response reading is the measurement's, not one input's,
 * so this list has no channel choice.</p>
 *
 * <p>The cursor tiles follow the chart like the sweep screens' do: the frequency under the pointer,
 * the one a click pinned, or n/a with "move over the chart" when there is neither.</p>
 */
export const RESPONSE_READOUT_LABELS = [
  'Peak dB',
  'Peak at Hz',
  'Reference dB',
  '−3 dB low Hz',
  '−3 dB high Hz',
  '−3 dB width',
  '±1 dB low Hz',
  '±1 dB high Hz',
  '±1 dB width',
  'Group delay @ ref',
  'Phase delay @ ref',
  'Group delay min',
  'Group delay max',
  'Cursor Hz',
  'Level @ cursor dB',
  'Phase @ cursor °',
  'Group delay @ cursor',
  'Coherence @ cursor',
] as const

export type ResponseReadoutLabel = (typeof RESPONSE_READOUT_LABELS)[number]

/** The bar each reading draws, or null: typed over every label, like the FFT screen's table. */
export const RESPONSE_BAR_SCALES: Record<ResponseReadoutLabel, ReadoutBarScale | null> = {
  'Peak dB': 'gain',
  'Peak at Hz': null,
  'Reference dB': 'gain',
  '−3 dB low Hz': null,
  '−3 dB high Hz': null,
  '−3 dB width': null,
  '±1 dB low Hz': null,
  '±1 dB high Hz': null,
  '±1 dB width': null,
  'Group delay @ ref': null,
  'Phase delay @ ref': null,
  'Group delay min': null,
  'Group delay max': null,
  'Cursor Hz': null,
  'Level @ cursor dB': 'gain',
  'Phase @ cursor °': null,
  'Group delay @ cursor': null,
  'Coherence @ cursor': null,
}

export const NO_CURSOR_CAVEAT = 'move the pointer over the chart, or click it to pin a frequency'
export const NOT_MEASURED_CAVEAT = 'nothing measured yet'
export const NO_DELAY_CAVEAT = 'this result carries no delay curves: it was stored before they were recorded, or the run measured no phase'

export interface ResponseCursor {
  freqHz: number
}

export function responseReadoutTiles(
  trace: ResponseTrace | null,
  delays: DelayReadings | null,
  delayTrace: ResponseTrace | null,
  cursor: ResponseCursor | null,
): MetricTile[] {
  const tiles = new Map<string, MetricTile>()
  const finite = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v)
  const bar = (value: number | null | undefined, scale: ReadoutBarScale): { bar?: ReadoutBar } =>
    finite(value) ? { bar: { value, scale, unit: 'dB' } } : {}
  const put = (tile: MetricTile) => tiles.set(tile.label, tile)

  if (trace) {
    put({ label: 'Peak dB', value: formatDb(trace.peakDb), ...bar(trace.peakDb, 'gain') })
    put({ label: 'Peak at Hz', value: formatHz(trace.peakFreqHz) })
    if (trace.referenceDb !== null) put({ label: 'Reference dB', value: formatDb(trace.referenceDb), ...bar(trace.referenceDb, 'gain') })
    for (const [name, band] of [
      ['−3 dB', trace.threeDb],
      ['±1 dB', trace.oneDb],
    ] as const) {
      put({ label: `${name} low Hz`, value: formatCorner(band.lowerHz, band.lowerClamped, 'lower') })
      put({ label: `${name} high Hz`, value: formatCorner(band.upperHz, band.upperClamped, 'upper') })
      put({ label: `${name} width`, value: formatBandwidth(band) })
    }
  }

  if (delays?.recorded) {
    put({ label: 'Group delay @ ref', value: formatDelay(delays.groupDelayAtReferenceS) })
    put({ label: 'Phase delay @ ref', value: formatDelay(delays.phaseDelayAtReferenceS) })
    put({ label: 'Group delay min', value: formatDelay(delays.groupDelayMin?.s), ...(delays.groupDelayMin ? { qualifier: `@ ${formatHz(delays.groupDelayMin.freqHz)}` } : {}) })
    put({ label: 'Group delay max', value: formatDelay(delays.groupDelayMax?.s), ...(delays.groupDelayMax ? { qualifier: `@ ${formatHz(delays.groupDelayMax.freqHz)}` } : {}) })
  } else if (trace) {
    for (const label of ['Group delay @ ref', 'Phase delay @ ref', 'Group delay min', 'Group delay max']) put({ label, value: NOT_APPLICABLE, caveat: NO_DELAY_CAVEAT })
  }

  if (trace && cursor && trace.freqHz.length > 0) {
    const i = nearestColumn(trace.freqHz, cursor.freqHz)
    const levelDb = trace.magnitudeMaxDb[i]
    const phase = trace.phaseDeg[i]
    const coherence = trace.coherence[i]
    put({ label: 'Cursor Hz', value: formatHz(trace.freqHz[i]!) })
    put({ label: 'Level @ cursor dB', value: finite(levelDb) ? formatDb(levelDb) : '—', ...bar(levelDb, 'gain') })
    put({ label: 'Phase @ cursor °', value: finite(phase) ? `${phase.toFixed(1)} °` : '—' })
    put({ label: 'Coherence @ cursor', value: finite(coherence) ? coherence.toFixed(4) : '—' })
    const delayColumn = delayTrace?.groupDelayS && delayTrace.freqHz.length > 0 ? delayTrace.groupDelayS[nearestColumn(delayTrace.freqHz, cursor.freqHz)] : null
    put(
      finite(delayColumn)
        ? { label: 'Group delay @ cursor', value: formatDelay(delayColumn) }
        : { label: 'Group delay @ cursor', value: NOT_APPLICABLE, caveat: NO_DELAY_CAVEAT },
    )
  } else if (trace) {
    for (const label of ['Cursor Hz', 'Level @ cursor dB', 'Phase @ cursor °', 'Group delay @ cursor', 'Coherence @ cursor']) {
      put({ label, value: NOT_APPLICABLE, caveat: NO_CURSOR_CAVEAT })
    }
  }

  // Before anything is measured every tile says so, rather than showing a blank grid.
  for (const label of RESPONSE_READOUT_LABELS) if (!tiles.has(label)) put({ label, value: NOT_APPLICABLE, caveat: NOT_MEASURED_CAVEAT })
  return RESPONSE_READOUT_LABELS.map((label) => tiles.get(label)!)
}

/** The bar scale of a response reading, for a tile added before there is a figure. */
export function responseBarScale(label: string): ReadoutBarScale | null {
  return (RESPONSE_BAR_SCALES as Record<string, ReadoutBarScale | null>)[label] ?? null
}

/** The gain range a response bar opens on. */
export const RESPONSE_GAIN_RANGE = READOUT_BAR_RANGES.gain

/** What the frequency response's Readouts tab offers: this list, and no input choice. */
export const RESPONSE_READOUT_CATALOGUE: ReadoutCatalogue = {
  labels: RESPONSE_READOUT_LABELS,
  barScale: responseBarScale,
  channels: false,
}
