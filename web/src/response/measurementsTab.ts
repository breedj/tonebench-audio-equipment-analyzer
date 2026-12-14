import type { ResponseView } from '../api/client'
import type { ResponseBandwidthView, ResponseTrace } from '../composables/useFrequencyResponse'
import { formatBandwidth, formatCorner, formatDb, formatDelay, formatHz, formatRatio, splitUnit } from './format'
import { peakLabel, referenceLabel, type DelayExtreme, type DelayReadings } from './measurements'

/**
 * The frequency response's Measurements tab (Joost's design of 2026-12-14): the arithmetic behind
 * its small band plot, the octave spans, the edge badge on the delay extremes, and the one table the
 * Copy and CSV buttons write. Pure, so it is testable; the panel only lays it out.
 */

/** A frequency as a plot label: three figures, a "k" above 1 kHz — "6.88", "13.0", "59.6k". */
export function compactHz(hz: number): string {
  if (!Number.isFinite(hz) || hz <= 0) return '—'
  const figures = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2))
  if (hz >= 999.5) {
    const k = hz / 1000
    return `${k >= 999.5 ? (k / 1000).toPrecision(3) + 'M' : figures(k) + 'k'}`
  }
  return figures(hz)
}

/**
 * How many octaves a band spans, "12.2 oct", marked "> " where either corner was never reached —
 * then it is where the search stopped, so the band is at least that wide. A dash where there is no
 * band to speak of.
 */
export function octaveSpan(band: ResponseBandwidthView): string {
  if (!(band.lowerHz > 0) || !(band.upperHz > band.lowerHz)) return '—'
  const octaves = Math.log2(band.upperHz / band.lowerHz)
  return `${band.lowerClamped || band.upperClamped ? '> ' : ''}${octaves.toFixed(1)} oct`
}

/** A decade as the axis labels it: "1", "100", "1k", "10k", "1M", "0.1". */
function decadeLabel(d: number): string {
  if (d >= 6) return `${10 ** (d - 6)}M`
  if (d >= 3) return `${10 ** (d - 3)}k`
  if (d >= 0) return `${10 ** d}`
  return `${Number((10 ** d).toPrecision(1))}`
}

export interface PlotTick {
  x: number
  label: string
}

export interface PlotBar {
  marker: 'oneDb' | 'threeDb'
  y: number
  x0: number
  x1: number
  lowLabel: string
  highLabel: string
  /** The end was never reached: drawn open, with no end stop. */
  lowClamped: boolean
  highClamped: boolean
  /** The upper label would run off the plot, so it sits inside the bar's end instead. */
  highInside: boolean
}

export interface BandwidthPlot {
  width: number
  height: number
  axisY: number
  axisX0: number
  axisX1: number
  ticks: PlotTick[]
  measured: { x0: number; x1: number; label: string; labelY: number }
  reference: { x0: number; x1: number } | null
  peak: { x: number; label: string; anchor: 'start' | 'end' } | null
  bars: PlotBar[]
}

export const BAND_PLOT_HEIGHT = 100
const PAD_LEFT = 44
const PAD_RIGHT = 48
const BOX_TOP = 8
const BOX_BOTTOM = 74
const AXIS_Y = 76
/** Rough widths of the plot's two label faces at 10 px, for keeping labels apart and on the plot. */
const MONO_CHAR_PX = 6.1
const SANS_CHAR_PX = 5.4

/**
 * The band plot: a log frequency axis over whole decades around the measured band, the measured band
 * as a box, the reference band shaded, the peak as a dashed line, and one bar per bandwidth reading
 * — −3 dB above ±1 dB, as the design stacks them. Null with nothing measured.
 */
export function bandwidthPlot(
  trace: ResponseTrace,
  width: number,
  referenceBand: { lowHz: number; highHz: number } | null,
): BandwidthPlot | null {
  const f = trace.freqHz.filter((v) => v > 0)
  if (f.length === 0 || !(width > PAD_LEFT + PAD_RIGHT + 40)) return null
  const lo = f[0]
  const hi = f[f.length - 1]
  const d0 = Math.floor(Math.log10(lo))
  let d1 = Math.ceil(Math.log10(hi))
  if (d1 <= d0) d1 = d0 + 1
  const axisX0 = PAD_LEFT
  const axisX1 = width - PAD_RIGHT
  const x = (hz: number) => axisX0 + ((Math.log10(Math.max(hz, 1e-12)) - d0) / (d1 - d0)) * (axisX1 - axisX0)
  const clampX = (v: number) => Math.min(axisX1, Math.max(axisX0, v))

  const ticks: PlotTick[] = []
  for (let d = d0; d <= d1; d++) ticks.push({ x: x(10 ** d), label: decadeLabel(d) + (d === d1 ? ' Hz' : '') })

  const measured = { x0: x(lo), x1: x(hi), label: `measured ${formatHz(lo)} – ${formatHz(hi)}`, labelY: 20 }

  let peak: BandwidthPlot['peak'] = null
  if (trace.peakFreqHz > 0 && Number.isFinite(trace.peakFreqHz)) {
    const px = clampX(x(trace.peakFreqHz))
    const label = `peak ${compactHz(trace.peakFreqHz)}`
    const fitsRight = px + 4 + label.length * MONO_CHAR_PX <= axisX1 + PAD_RIGHT - 2
    peak = { x: px, label, anchor: fitsRight ? 'start' : 'end' }
    // The two labels share the top line of the box; where they would meet, the measured one goes to
    // the bottom line instead.
    const peakFrom = fitsRight ? px + 4 : px - 4 - label.length * MONO_CHAR_PX
    const peakTo = fitsRight ? px + 4 + label.length * MONO_CHAR_PX : px - 4
    const measuredFrom = measured.x0 + 6
    const measuredTo = measuredFrom + measured.label.length * SANS_CHAR_PX
    if (peakFrom < measuredTo + 6 && peakTo > measuredFrom - 6) measured.labelY = BOX_BOTTOM - 4
  }

  const usesBand = trace.referenceMode === 'BandMedian' && !trace.referenceFellBackToPeak && referenceBand !== null
  const reference = usesBand
    ? { x0: clampX(x(referenceBand.lowHz)), x1: clampX(x(referenceBand.highHz)) }
    : null

  const bars: PlotBar[] = []
  const rows: [PlotBar['marker'], ResponseBandwidthView, number][] = [
    ['threeDb', trace.threeDb, 34],
    ['oneDb', trace.oneDb, 54],
  ]
  for (const [marker, band, y] of rows) {
    if (!(band.lowerHz > 0) || !(band.upperHz > band.lowerHz)) continue
    const x0 = clampX(x(band.lowerHz))
    const x1 = clampX(x(band.upperHz))
    const highLabel = `${band.upperClamped ? '>' : ''}${compactHz(band.upperHz)}`
    bars.push({
      marker,
      y,
      x0,
      x1,
      lowLabel: `${band.lowerClamped ? '<' : ''}${compactHz(band.lowerHz)}`,
      highLabel,
      lowClamped: band.lowerClamped,
      highClamped: band.upperClamped,
      highInside: x1 + 5 + highLabel.length * MONO_CHAR_PX > width - 2,
    })
  }

  return { width, height: BAND_PLOT_HEIGHT, axisY: AXIS_Y, axisX0, axisX1, ticks, measured, reference, peak, bars }
}

export const BAND_PLOT_BOX = { top: BOX_TOP, bottom: BOX_BOTTOM } as const

/**
 * Whether a delay extreme sits on the first or last column that carries a delay — then it is where
 * the measurement stopped rather than where the delay peaks, and it may go on past the sweep.
 */
export function delayEdge(trace: ResponseTrace, extreme: DelayExtreme | null): 'low' | 'high' | null {
  const group = trace.groupDelayS
  if (!extreme || !group) return null
  let first = -1
  let last = -1
  for (let i = 0; i < group.length; i++) {
    if (!Number.isFinite(group[i])) continue
    if (first < 0) first = i
    last = i
  }
  if (first < 0 || first === last) return null
  if (extreme.freqHz === trace.freqHz[first]) return 'low'
  if (extreme.freqHz === trace.freqHz[last]) return 'high'
  return null
}

/** The sentence under the Delay card for an extreme on the edge of the measured band. */
export function delayEdgeNote(label: string, edge: 'low' | 'high', freqHz: number): string {
  return edge === 'low'
    ? `${label} sits at ${formatHz(freqHz)}, the low end of the measured band — the delay is still changing there, so it may be larger below the sweep.`
    : `${label} sits at ${formatHz(freqHz)}, the high end of the measured band — the delay is still changing there, so it may be larger above the sweep.`
}

function valueUnit(text: string): [string, string] {
  const { value, unit } = splitUnit(text)
  return [value, unit]
}

/**
 * Every figure on the tab as rows — Quantity, Value, Unit, Note — for Copy (tab-separated) and CSV.
 * The figures are the panel's own formatted strings, so a pasted table reads exactly as the screen.
 */
export function measurementsTable(
  trace: ResponseTrace,
  view: ResponseView,
  delays: DelayReadings | null,
  delaySuffix: string,
  referenceBand: { lowHz: number; highHz: number } | null,
): string[][] {
  const rows: string[][] = [['Quantity', 'Value', 'Unit', 'Note']]
  const bands: [string, ResponseBandwidthView][] = [
    ['±1 dB', trace.oneDb],
    ['−3 dB', trace.threeDb],
  ]
  for (const [name, band] of bands) {
    rows.push([`${name} f low`, ...valueUnit(formatCorner(band.lowerHz, band.lowerClamped, 'lower')), ''])
    rows.push([`${name} f high`, ...valueUnit(formatCorner(band.upperHz, band.upperClamped, 'upper')), ''])
    rows.push([`${name} width`, ...valueUnit(formatBandwidth(band)), ''])
    rows.push([`${name} span`, ...valueUnit(octaveSpan(band)), ''])
  }
  rows.push([peakLabel(view), ...valueUnit(formatDb(trace.peakDb)), formatRatio(trace.peakDb)])
  rows.push(['Peak at', ...valueUnit(formatHz(trace.peakFreqHz)), ''])
  const refName = referenceLabel(trace)
  if (refName) {
    rows.push([
      'Reference',
      ...valueUnit(trace.referenceDb === null ? '—' : formatDb(trace.referenceDb)),
      referenceNote(trace, refName, referenceBand),
    ])
  }
  if (delays?.recorded) {
    rows.push([`Group delay${delaySuffix}`, ...valueUnit(formatDelay(delays.groupDelayAtReferenceS)), 'at the reference'])
    rows.push([`Phase delay${delaySuffix}`, ...valueUnit(formatDelay(delays.phaseDelayAtReferenceS)), 'at the reference'])
    rows.push(['GD minimum', ...valueUnit(formatDelay(delays.groupDelayMin?.s)), delays.groupDelayMin ? `at ${formatHz(delays.groupDelayMin.freqHz)}` : ''])
    rows.push(['GD maximum', ...valueUnit(formatDelay(delays.groupDelayMax?.s)), delays.groupDelayMax ? `at ${formatHz(delays.groupDelayMax.freqHz)}` : ''])
  }
  return rows
}

/** What the reference level is, in the Level card's grey note: "passband median, 200–2000 Hz". */
export function referenceNote(
  trace: ResponseTrace,
  label: string,
  referenceBand: { lowHz: number; highHz: number } | null,
): string {
  if (trace.referenceMode === 'BandMedian' && !trace.referenceFellBackToPeak && referenceBand)
    return `passband median, ${Math.round(referenceBand.lowHz)}–${Math.round(referenceBand.highHz)} Hz`
  return label.charAt(0).toLowerCase() + label.slice(1)
}
