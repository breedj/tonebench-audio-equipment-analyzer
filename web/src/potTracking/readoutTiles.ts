import type { PotTrackingBinJson, PotTrackingStatus } from '../api/client'
import { NOT_APPLICABLE, type MetricTile, type ReadoutBarScale } from '../metrics'
import type { ReadoutCatalogue } from '../readouts/widgets'
import {
  formatPotAttenuationDb,
  formatPotErrorDb,
  potBinAtCursor,
  potTrackingReadings,
  potVerdictLabel,
  POT_QUOTED_ATTENUATIONS_DB,
  type PotTolerance,
} from './readings'

/**
 * The potentiometer-tracking screen's Readouts: the reading the pot is on now, large enough to read
 * from the bench while a hand is on the knob, and the curve's figures beside it.
 *
 * <p><b>Two families, two sources.</b> The live tiles (Error, Attenuation, the two levels and the two
 * channels' attenuations) are the newest record's, and only while a run is going: stopped, there is
 * no "now", and a figure left over from the last record would read as the pot's present position.
 * The curve tiles are `potTrackingReadings` on the curve the chart and the Measurements tab are
 * judged on — the live run's, or the stored result on screen — so a tile cannot quote a figure the
 * tab beside it disagrees with.</p>
 *
 * <p><b>The chart's cursor takes the live tiles over</b> (Joost, 2026-12-13): Error and Attenuation
 * then read the curve's bin under the cursor. A pinned cursor does so always; a hovered one only
 * while stopped, since during a run the hand is on the knob and a pointer left resting on the chart
 * must not freeze the figure being watched. A bin holds the error only, so the two levels and the
 * two channels' attenuations read n/a at the cursor rather than the newest record's beside it.</p>
 */
export const POT_TRACKING_READOUT_LABELS = [
  'Error dB',
  'Attenuation dB',
  'Left dBV',
  'Right dBV',
  'Left attenuation dB',
  'Right attenuation dB',
  'Verdict',
  'Max error dB',
  'Max error at dB',
  'Max error anywhere dB',
  'Max error anywhere at dB',
  'Followed down to dB',
  ...POT_QUOTED_ATTENUATIONS_DB.map(errorAtLabel),
  'Valid readings',
  'Under the floor',
] as const

/** "Error @ −40 dB", with a real minus sign, as the Measurements tab writes the attenuation. */
export function errorAtLabel(atDb: number): string {
  return `Error @ ${atDb === 0 ? '0' : `−${Math.abs(atDb)}`} dB`
}

export const POT_NOT_RUNNING_CAVEAT = 'only while tracking: this is the pot’s position now'
export const POT_NOTHING_MEASURED_CAVEAT = 'nothing measured yet'
export const POT_UNDER_FLOOR_WARNING = 'under the floor margin — not on the curve'
export const POT_CURSOR_ERROR_ONLY_CAVEAT = 'at the cursor the curve holds the error only'
export const POT_NO_BIN_AT_CURSOR_CAVEAT = 'this curve has no bin at the cursor'

/** Where the chart's cursor is, and whether it was pinned by a click or only hovered. */
export interface PotCursor {
  attenuationDb: number
  pinned: boolean
}

const LIVE_LABELS: ReadonlySet<string> = new Set([
  'Error dB',
  'Attenuation dB',
  'Left dBV',
  'Right dBV',
  'Left attenuation dB',
  'Right attenuation dB',
])

const BAR_SCALES: Readonly<Record<string, ReadoutBarScale>> = {
  'Error dB': 'gain',
  'Attenuation dB': 'gain',
  'Left dBV': 'level',
  'Right dBV': 'level',
  'Max error dB': 'gain',
}

function signedDbv(dbv: number): string {
  if (!Number.isFinite(dbv)) return '—'
  return `${dbv < 0 ? '−' : ''}${Math.abs(dbv).toFixed(2)} dBV`
}

export function potTrackingReadoutTiles(
  status: PotTrackingStatus | null,
  running: boolean,
  bins: readonly PotTrackingBinJson[],
  binWidthDb: number,
  tolerance: Readonly<PotTolerance>,
  cursor: PotCursor | null = null,
): MetricTile[] {
  const tiles = new Map<string, MetricTile>()
  const put = (tile: MetricTile) => tiles.set(tile.label, tile)

  const atCursor = cursor !== null && (cursor.pinned || !running)
  const live = running && !atCursor ? (status?.live ?? null) : null
  if (atCursor) {
    const bin = potBinAtCursor(bins, cursor.attenuationDb, binWidthDb)
    if (bin) {
      put({ label: 'Error dB', value: formatPotErrorDb(bin.meanErrorDb), bar: { value: bin.meanErrorDb, scale: 'gain', unit: 'dB' } })
      put({ label: 'Attenuation dB', value: formatPotAttenuationDb(bin.attenuationDb), bar: { value: bin.attenuationDb, scale: 'gain', unit: 'dB' } })
    } else {
      put({ label: 'Error dB', value: NOT_APPLICABLE, caveat: POT_NO_BIN_AT_CURSOR_CAVEAT })
      put({ label: 'Attenuation dB', value: formatPotAttenuationDb(cursor.attenuationDb), bar: { value: cursor.attenuationDb, scale: 'gain', unit: 'dB' } })
    }
    for (const label of LIVE_LABELS) if (!tiles.has(label)) put({ label, value: NOT_APPLICABLE, caveat: POT_CURSOR_ERROR_ONLY_CAVEAT })
  }
  if (live) {
    const under = live.valid ? {} : { warning: POT_UNDER_FLOOR_WARNING }
    if (live.errorDb !== null) {
      put({ label: 'Error dB', value: formatPotErrorDb(live.errorDb), ...under, bar: { value: live.errorDb, scale: 'gain', unit: 'dB' } })
    }
    if (live.attenuationDb !== null) {
      put({ label: 'Attenuation dB', value: formatPotAttenuationDb(live.attenuationDb), ...under, bar: { value: live.attenuationDb, scale: 'gain', unit: 'dB' } })
    }
    put({ label: 'Left dBV', value: signedDbv(live.leftDbv), bar: { value: live.leftDbv, scale: 'level', unit: 'dBV' } })
    put({ label: 'Right dBV', value: signedDbv(live.rightDbv), bar: { value: live.rightDbv, scale: 'level', unit: 'dBV' } })
    if (live.leftAttenuationDb !== null) put({ label: 'Left attenuation dB', value: formatPotAttenuationDb(live.leftAttenuationDb) })
    if (live.rightAttenuationDb !== null) put({ label: 'Right attenuation dB', value: formatPotAttenuationDb(live.rightAttenuationDb) })
  }
  for (const label of LIVE_LABELS) {
    if (!tiles.has(label)) put({ label, value: NOT_APPLICABLE, caveat: running ? 'waiting for a record' : POT_NOT_RUNNING_CAVEAT })
  }

  if (bins.length > 0) {
    const r = potTrackingReadings(bins, tolerance, binWidthDb)
    const verdict = potVerdictLabel(r.verdict, tolerance)
    put({ label: 'Verdict', value: verdict.word, ...(r.verdict === 'fail' ? { warning: verdict.title } : {}) })
    if (r.maxError) {
      put({ label: 'Max error dB', value: formatPotErrorDb(r.maxError.errorDb), bar: { value: r.maxError.errorDb, scale: 'gain', unit: 'dB' } })
      put({ label: 'Max error at dB', value: formatPotAttenuationDb(r.maxError.attenuationDb) })
    } else {
      const caveat = `no bin inside the tolerance range, 0 to ${formatPotAttenuationDb(tolerance.downToDb)}`
      put({ label: 'Max error dB', value: NOT_APPLICABLE, caveat })
      put({ label: 'Max error at dB', value: NOT_APPLICABLE, caveat })
    }
    if (r.maxErrorAnywhere) {
      put({ label: 'Max error anywhere dB', value: formatPotErrorDb(r.maxErrorAnywhere.errorDb) })
      put({ label: 'Max error anywhere at dB', value: formatPotAttenuationDb(r.maxErrorAnywhere.attenuationDb) })
    }
    put({ label: 'Followed down to dB', value: formatPotAttenuationDb(r.followedDownToDb) })
    for (const at of r.at) {
      const label = errorAtLabel(at.atDb)
      if (at.errorDb === null) put({ label, value: NOT_APPLICABLE, caveat: 'not reached: no bin within 1 dB of it' })
      else put({ label, value: formatPotErrorDb(at.errorDb) })
    }
  }

  // The counts belong to the live run only: a stored result's are on its Measurements tab.
  if (status && status.pointCount > 0) {
    put({ label: 'Valid readings', value: `${status.validCount} of ${status.pointCount}` })
    put({ label: 'Under the floor', value: String(status.invalidCount) })
  }

  for (const label of POT_TRACKING_READOUT_LABELS) if (!tiles.has(label)) put({ label, value: NOT_APPLICABLE, caveat: POT_NOTHING_MEASURED_CAVEAT })
  return POT_TRACKING_READOUT_LABELS.map((label) => tiles.get(label)!)
}

/** What the screen's Readouts tab offers: this list, bars on the levels and errors, and no input choice. */
export const POT_TRACKING_READOUT_CATALOGUE: ReadoutCatalogue = {
  labels: POT_TRACKING_READOUT_LABELS,
  barScale: (label: string): ReadoutBarScale | null => BAR_SCALES[label] ?? null,
  channels: false,
}
