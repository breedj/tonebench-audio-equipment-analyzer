import type { ThdSweepPoint } from '../api/client'
import {
  AVAILABLE_METRIC_LABELS,
  NOT_APPLICABLE,
  absoluteLevelDbv,
  dbvToDbu,
  dbvToVrms,
  formatSinadDb,
  formatVrms,
  noiseFigureCaveat,
  noteName,
  ratioPercentToDb,
  type MetricTile,
  type ReadoutBar,
  type ReadoutBarScale,
} from '../metrics'
import { sinadDb, type SweepTraceFamily } from './points'
import { suspectSentence } from './suspect'

/**
 * The Readouts tiles for one stored sweep point — what the tab shows once a sweep has stopped,
 * following the point the chart's cursor is on or the one a click pinned, as the toolbar's readout
 * chips do (sweep/readoutChips.ts; Joost, 2026-12-11).
 *
 * <p><b>A point stores less than a live record</b>, and every tile says which of three things it is:
 * a figure the point holds (THD, THD+N, SINAD, SNR, the noise level, the frequency, the gain); a
 * level the point holds only for its tone — the fundamental, or on an IMD sweep the tone pair — which
 * is shown with that said on the tile, the record's own RMS and peak not being stored; or
 * <code>n/a</code> with the reason, for the rest. A tile that silently showed nothing, or a live
 * figure from another record, would be the two wrong answers.</p>
 *
 * <p>The arithmetic is `channelTiles`' own (metrics.ts) from the same quantities, so a figure here
 * and the live tile it replaces agree for the same record: THD dBV is the fundamental plus THD in
 * dB, the noise level the fundamental less the SNR.</p>
 */
export const NOT_STORED_CAVEAT =
  'a sweep point does not store this reading; it is shown live while the sweep runs, from the record being measured'

export function sweepPointTiles(point: ThdSweepPoint | null, family: SweepTraceFamily): MetricTile[] | null {
  if (!point) return null
  const tiles = new Map<string, MetricTile>()
  const finite = (v: number) => Number.isFinite(v)
  const bar = (value: number, scale: ReadoutBarScale, unit: string): { bar?: ReadoutBar } =>
    finite(value) ? { bar: { value, scale, unit } } : {}
  const warning = suspectSentence(point.suspect)
  const flag = warning ? { warning } : {}
  const put = (tile: MetricTile) => tiles.set(tile.label, tile)

  put({ label: 'Freq Hz', value: `${point.freqHz.toFixed(3)} Hz` })
  put({ label: 'Note', value: noteName(point.freqHz) })
  put({ label: 'Gain dB', value: finite(point.gainDb) ? `${point.gainDb.toFixed(2)} dB` : '—', ...bar(point.gainDb, 'gain', 'dB') })

  // The level the point holds is its tone's: the fundamental on a THD sweep, the pair's own RMS on
  // an IMD one. Close to the record's RMS on anything worth measuring, and said on the tile.
  const levelDbv = family === 'imd' ? (point.imd?.combinedRmsDbv ?? NaN) : point.fundamentalDbv
  const levelOf = family === 'imd' ? 'the tone pair' : 'the fundamental'
  if (finite(levelDbv)) {
    const qualifier = `${levelOf}`
    put({ label: 'RMS dBV', value: `${levelDbv.toFixed(2)} dBV`, qualifier, ...bar(levelDbv, 'level', 'dBV') })
    put({ label: 'RMS dBr', value: `${levelDbv.toFixed(2)} dBr`, qualifier, ...bar(levelDbv, 'level', 'dBV') })
    put({ label: 'RMS dBu', value: `${dbvToDbu(levelDbv).toFixed(2)} dBu`, qualifier, ...bar(dbvToDbu(levelDbv), 'level', 'dBu') })
    put({ label: 'RMS Volts', value: formatVrms(dbvToVrms(levelDbv)), qualifier, ...bar(levelDbv, 'level', 'dBV') })
  }

  const ratioTiles = (name: string, percent: number, extra: Partial<MetricTile> = {}) => {
    if (!finite(percent)) return
    const db = ratioPercentToDb(percent)
    const dbv = absoluteLevelDbv(point.fundamentalDbv, db)
    put({ label: `${name} %`, value: `${percent.toFixed(5)} %`, ...bar(db, 'ratio', 'dB'), ...extra })
    put({ label: `${name} dB`, value: `${db.toFixed(2)} dB`, ...bar(db, 'ratio', 'dB'), ...extra })
    if (AVAILABLE_METRIC_LABELS.includes(`${name} dBr` as never)) put({ label: `${name} dBr`, value: `${dbv.toFixed(2)} dBr`, ...bar(dbv, 'level', 'dBV'), ...extra })
    if (AVAILABLE_METRIC_LABELS.includes(`${name} dBV` as never)) put({ label: `${name} dBV`, value: `${dbv.toFixed(2)} dBV`, ...bar(dbv, 'level', 'dBV'), ...extra })
  }

  if (family === 'imd') {
    // An IMD point carries its figure in the THD slot (sweep/points.ts) and no THD+N; the noise
    // figures read n/a on a tone pair exactly as they do live.
    ratioTiles('IMD', point.thdPercent, flag)
    const caveat = noiseFigureCaveat({ kind: 'Tones', toneCount: 2 }) ?? NOT_STORED_CAVEAT
    for (const label of ['THD+N %', 'THD+N dB', 'THD+N dBr', 'THD+N dBV', 'SINAD dB', 'N+D dBr', 'N+D dBV', 'N-D dBr', 'N-D dBV', 'SNR dB', 'SNR dBr']) {
      put({ label, value: NOT_APPLICABLE, caveat })
    }
  } else {
    ratioTiles('THD', point.thdPercent, flag)
    ratioTiles('THD+N', point.thdNPercent, flag)
    if (finite(point.thdNPercent)) {
      const thdNDbv = absoluteLevelDbv(point.fundamentalDbv, ratioPercentToDb(point.thdNPercent))
      put({ label: 'SINAD dB', value: formatSinadDb(point.thdNPercent), ...bar(sinadDb(point.thdNPercent), 'snr', 'dB'), ...flag })
      put({ label: 'N+D dBr', value: `${thdNDbv.toFixed(2)} dBr`, ...bar(thdNDbv, 'level', 'dBV'), ...flag })
      put({ label: 'N+D dBV', value: `${thdNDbv.toFixed(2)} dBV`, ...bar(thdNDbv, 'level', 'dBV'), ...flag })
    }
    if (finite(point.snrDb)) {
      const noiseDbv = point.fundamentalDbv - point.snrDb
      put({ label: 'SNR dB', value: `${point.snrDb.toFixed(2)} dB`, ...bar(point.snrDb, 'snr', 'dB'), ...flag })
      for (const label of ['SNR dBr', 'N-D dBr']) put({ label, value: `${noiseDbv.toFixed(2)} dBr`, ...bar(noiseDbv, 'level', 'dBV'), ...flag })
      put({ label: 'N-D dBV', value: `${noiseDbv.toFixed(2)} dBV`, ...bar(noiseDbv, 'level', 'dBV'), ...flag })
    }
  }

  // Everything else: n/a, and why.
  for (const label of AVAILABLE_METRIC_LABELS) {
    if (!tiles.has(label)) put({ label, value: NOT_APPLICABLE, caveat: NOT_STORED_CAVEAT })
  }
  return [...tiles.values()]
}
