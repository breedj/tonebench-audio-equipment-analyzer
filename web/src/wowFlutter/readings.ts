import type { WowFlutterChannel, WowFlutterLine } from '../api/client'
import { RPM_HZ, type WowFlutterRpm } from './display'

/**
 * How a wow and flutter run's figures are written, for the chips on the chart, the Measurements
 * tab and the report alike -- one place, so the screen and paper cannot quote a figure two ways.
 *
 * <p>Every figure is computed server-side (Tonebench.Dsp.WowFlutter) and only written here. Every
 * deviation is in % of the run's <b>mean</b> frequency, as the standards define it; the speed error
 * alone is of the nominal carrier. A figure the run could not read -- under the standards' five
 * seconds of clean signal, or no carrier at all -- is a dash.</p>
 *
 * <p><b>The DIN / IEC quasi-peak reading is deliberately absent</b>: neither detector this file's
 * server half tried after the CCIR 409 weighting meets that standard's pulse table, and its text on
 * the meter's structure was not to hand. AES6-2008's 2σ figure replaced it and is what is quoted.</p>
 */

/** "0.045 %", or a dash. Three decimals: a good turntable reads 0.03 %, a cassette deck 0.1 %. */
export function formatPercent(value: number | null | undefined, signed = false): string {
  if (value == null || !Number.isFinite(value)) return '—'
  const text = value.toFixed(Math.abs(value) >= 10 ? 1 : 3)
  return `${signed && value > 0 ? '+' : ''}${text} %`
}

export function formatHz(hz: number | null | undefined): string {
  if (hz == null || !Number.isFinite(hz)) return '—'
  if (hz >= 1000) return `${hz.toFixed(2)} Hz`
  if (hz >= 10) return `${hz.toFixed(1)} Hz`
  return `${hz.toFixed(hz >= 1 ? 2 : 3)} Hz`
}

export function formatDbv(dbv: number | null | undefined): string {
  return dbv == null || !Number.isFinite(dbv) ? '—' : `${dbv.toFixed(1)} dBV`
}

export function formatSeconds(s: number): string {
  return s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${s.toFixed(1)} s`
}

/**
 * What a spectrum line is, where the turntable's speed is given: the rotation rate's harmonic it
 * sits within 3 % of ("1× rotation"), else null. A record's eccentricity is the 1× line and a warp
 * the 2×; a tape's capstan and pinch roller are rates a reader knows from the deck's own figures.
 */
export function rotationOrder(freqHz: number, rpm: WowFlutterRpm): number | null {
  if (rpm === 'none') return null
  const base = RPM_HZ[rpm]
  const k = Math.round(freqHz / base)
  if (k < 1 || k > 8) return null
  return Math.abs(freqHz - k * base) <= 0.03 * k * base ? k : null
}

/** One row of the Measurements table: a label, its tooltip, and each input's figure. */
export interface WowFlutterRow {
  label: string
  title: string
  left: string
  right: string
}

type Pick = (ch: WowFlutterChannel) => string

/** The Measurements tab's rows (and the report's), for the inputs the run read. */
export function wowFlutterRows(left: WowFlutterChannel | null, right: WowFlutterChannel | null): WowFlutterRow[] {
  const row = (label: string, title: string, pick: Pick): WowFlutterRow => ({
    label,
    title,
    left: left ? pick(left) : '—',
    right: right ? pick(right) : '—',
  })
  return [
    row('Weighted 2σ (AES6)', 'Wow & flutter through the CCIR 409 / IEC 60386 weighting, read as twice the standard deviation: the level 95 % of the weighted deviation stays under. AES6-2008’s figure, which replaced the quasi-peak meter.', (c) => formatPercent(c.readings.weighted2SigmaPercent)),
    row('Weighted RMS (JIS)', 'The weighted deviation’s RMS: the JIS / NAB figure, about 0.7 of the 2σ reading on a single tone.', (c) => formatPercent(c.readings.weightedRmsPercent)),
    row('Weighted peak', 'The largest weighted excursion in the analysed span. Not the DIN / IEC quasi-peak meter, which is not implemented here.', (c) => formatPercent(c.readings.weightedPeakPercent)),
    row('Unweighted peak', 'The largest excursion of the deviation over 0.2–200 Hz, unweighted.', (c) => formatPercent(c.readings.unweightedPeakPercent)),
    row('Unweighted RMS', 'The RMS of the deviation over 0.2–200 Hz, unweighted.', (c) => formatPercent(c.readings.unweightedRmsPercent)),
    row('Wow (RMS)', 'The RMS of the unweighted deviation from 0.5 to 6 Hz: slow speed variations, an eccentric record or a capstan out of round.', (c) => formatPercent(c.readings.wowRmsPercent)),
    row('Flutter (RMS)', 'The RMS of the unweighted deviation from 6 to 200 Hz: fast ones, a motor’s cogging or a pinch roller.', (c) => formatPercent(c.readings.flutterRmsPercent)),
    row('Speed error', 'How far the mean frequency is from the nominal test tone: positive is fast. A record or tape recorded off speed reads here too.', (c) => formatPercent(c.readings.speedErrorPercent, true)),
    row('Drift', 'Half the peak-to-peak swing of the speed below 0.2 Hz over the run: a belt warming up, a supply sagging.', (c) => formatPercent(c.readings.driftPercent)),
    row('Mean frequency', 'The test tone’s average frequency over the analysed span.', (c) => formatHz(c.readings.meanFrequencyHz)),
    row('Carrier level', 'The test tone’s level at the input.', (c) => formatDbv(c.carrierLevelDbv)),
    row('Analysed', 'How much of the run the figures are read from: the first 3 s (the filters settling), the last 0.5 s and a second either side of every dropout are left out.', (c) => formatSeconds(c.readings.analysedSeconds)),
    row('Dropouts', 'Places the tone fell 20 dB below its running level, or the stream broke: left out of every figure and counted.', (c) => String(c.readings.dropouts)),
  ]
}

/** The figures the chart's chips quote for one input. */
export function wowFlutterChips(channel: WowFlutterChannel | null): { label: string; value: string; title: string }[] {
  const r = channel?.readings
  return [
    { label: 'Speed', value: formatPercent(r?.speedErrorPercent, true), title: 'The speed error: the mean frequency against the nominal test tone.' },
    { label: '2σ wtd', value: formatPercent(r?.weighted2SigmaPercent), title: 'Weighted wow & flutter, AES6 2σ.' },
    { label: 'RMS wtd', value: formatPercent(r?.weightedRmsPercent), title: 'Weighted wow & flutter, RMS (JIS / NAB).' },
    { label: 'Unwtd pk', value: formatPercent(r?.unweightedPeakPercent), title: 'The largest unweighted excursion, 0.2–200 Hz.' },
  ]
}

/** The spectrum's largest lines, written for the drawer and the report: "0.556 Hz · 0.100 % · 1× rotation". */
export function peakRows(peaks: readonly WowFlutterLine[], rpm: WowFlutterRpm): { freq: string; percent: string; note: string }[] {
  return peaks.map((p) => {
    const k = rotationOrder(p.frequencyHz, rpm)
    return { freq: formatHz(p.frequencyHz), percent: formatPercent(p.percent), note: k == null ? '' : `${k}× rotation` }
  })
}
