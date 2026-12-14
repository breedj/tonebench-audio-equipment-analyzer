import type { EnergyDecayBandJson, StepResponseJson } from '../api/client'

/**
 * The two small plots on the impulse screen's Acoustics tab, as geometry: the step normalised to
 * its settled level with the 10–90 % rise, the overshoot and the settling band marked, and the
 * broadband Schroeder curve with the T20 and T30 fit ranges and the noise floor. Drawn from the
 * server's own step trace and energy-decay curve — never from the figures, which is what the
 * design's illustrative shapes were — so a plot cannot show a rise the reading does not describe.
 *
 * <p>Pure, so the scaling is testable; the component only lays the returned paths into an SVG.
 * One fixed frame (300 × 150, the design's), the plot area inside it fixed too, so the labels
 * never have to be measured.</p>
 */

export const PLOT_WIDTH = 300
export const PLOT_HEIGHT = 150
/** The plot area inside the frame: room for the level labels on the left and the time labels below. */
export const PLOT_AREA = { left: 34, right: 292, top: 10, bottom: 126 } as const
/** Where the time labels sit. */
export const X_LABEL_Y = 142

export interface PlotTick {
  /** Pixel position along the axis. */
  at: number
  label: string
}

/** A time axis in the unit its span is read in: µs below a millisecond, ms below a second, s above. */
export interface TimeAxisUnit {
  unit: 'µs' | 'ms' | 's'
  /** Seconds to that unit. */
  scale: number
}

export function timeAxisUnit(spanS: number): TimeAxisUnit {
  const s = Math.abs(spanS)
  if (s < 1e-3) return { unit: 'µs', scale: 1e6 }
  if (s < 1) return { unit: 'ms', scale: 1e3 }
  return { unit: 's', scale: 1 }
}

/** The 1-2-5 step that puts about `count` intervals across `span`. */
export function niceStep(span: number, count: number): number {
  if (!(span > 0) || !(count > 0)) return 1
  const raw = span / count
  const decade = 10 ** Math.floor(Math.log10(raw))
  const m = raw / decade
  const mantissa = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10
  return mantissa * decade
}

/** A number as a tick label: no trailing zeros, and a real minus. */
export function tickLabel(value: number, step: number): string {
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9))
  const rounded = Number(value.toFixed(digits))
  const text = String(Math.abs(rounded))
  return rounded < 0 ? `−${text}` : text
}

/** Ticks at multiples of a 1-2-5 step inside [lo, hi], each mapped to a pixel by `map`. */
function ticks(lo: number, hi: number, count: number, map: (v: number) => number): PlotTick[] {
  const step = niceStep(hi - lo, count)
  const out: PlotTick[] = []
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) {
    const at = map(v)
    out.push({ at: Number(at.toFixed(1)), label: tickLabel(Math.abs(v) < step * 1e-9 ? 0 : v, step) })
  }
  return out
}

function linear(lo: number, hi: number, from: number, to: number): (v: number) => number {
  const span = hi - lo
  return (v) => (span === 0 ? from : from + ((v - lo) / span) * (to - from))
}

/** A polyline through finite points, as an SVG path; points whose value is not finite break it. */
function polyline(xs: number[], ys: number[]): string {
  let d = ''
  let pen = false
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]
    const y = ys[i]
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      pen = false
      continue
    }
    d += `${pen ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)} `
    pen = true
  }
  return d.trim()
}

// ---------------------------------------------------------------------------------------------
// The step.

export interface StepPlot {
  /** The normalised step, one point a column inside the window. */
  path: string
  /** The light band around it where a column's min and max differ: a closed polygon, or '' for none. */
  envelope: string
  xTicks: PlotTick[]
  yTicks: PlotTick[]
  unit: TimeAxisUnit['unit']
  /** The window drawn, seconds from the impulse peak. */
  fromS: number
  toS: number
  /** The ±settling band around 1, top and bottom pixel. */
  settleBand: { top: number; bottom: number }
  /** The overshoot's level, where it is worth a line (half a percent or more). */
  overshoot: { y: number; label: string } | null
  /** The 10–90 % rise: where it starts and ends, how high each mark goes, and the label between. */
  rise: { x10: number; x90: number; y10: number; y90: number; yBracket: number; label: string } | null
  /** True when the step was normalised by a negative settled level — an inverting DUT. */
  inverted: boolean
}

/**
 * The step trace normalised so it rises to 1 whichever its sign, over a window chosen to show the
 * edge being read rather than the whole drawn record: the server draws 50 ms or more at 2000
 * columns, against a rise that on a wideband DUT is a handful of microseconds. The window opens a
 * rise and a half before the 10 % crossing and runs to whichever is latest of eight rise times,
 * the settling time with a margin and, where there is overshoot, two and a half times the peak — never past the reading
 * window, the stretch the figures were read from. With no rise to frame it is the reading window.
 *
 * <p>Null where the step has no settled level, which is also where it has no figures: a DUT with no
 * DC path (a band-pass) never rises.</p>
 */
export function stepPlot(step: StepResponseJson | null | undefined, riseLabel: (s: number) => string): StepPlot | null {
  if (!step) return null
  const settled = step.settledLevel
  if (settled === null || !Number.isFinite(settled) || settled === 0) return null
  const n = Math.min(step.timeS.length, step.minValue.length, step.maxValue.length)
  if (n < 2) return null

  // Normalised; for an inverting DUT dividing swaps a column's min and max.
  const lo: number[] = []
  const hi: number[] = []
  for (let i = 0; i < n; i++) {
    const a = step.minValue[i] / settled
    const b = step.maxValue[i] / settled
    lo.push(Math.min(a, b))
    hi.push(Math.max(a, b))
  }
  const mid = lo.map((v, i) => (v + hi[i]) / 2)
  const t = step.timeS

  // The 10 % and 90 % crossings on the drawn trace, interpolated between columns.
  const crossing = (k: number, level: number): number => {
    const a = mid[k]
    const b = mid[k + 1]
    return b === a ? t[k] : t[k] + ((level - a) / (b - a)) * (t[k + 1] - t[k])
  }
  let t10: number | null = null
  let k90 = -1
  for (let k = 0; k < n; k++) {
    if (t[k] > step.readingWindowS) break
    if (mid[k] >= 0.9) {
      k90 = k
      break
    }
  }
  if (k90 > 0) {
    for (let k = k90; k > 0; k--) {
      if (mid[k - 1] < 0.1) {
        t10 = crossing(k - 1, 0.1)
        break
      }
    }
  }

  const rise = step.riseTimeS
  const column = (t[n - 1] - t[0]) / Math.max(1, n - 1)
  let fromS: number
  let toS: number
  if (t10 !== null && rise !== null && rise > 0) {
    fromS = t10 - Math.max(1.5 * rise, 2 * column)
    const settleEnd = step.settlingTimeS !== null ? t10 + rise / 2 + step.settlingTimeS * 1.3 : t10
    // The peak frames the overshoot; with none to speak of, the peak is wherever the window ends.
    const peakEnd =
      step.peakTimeS !== null && (step.overshootPercent ?? 0) >= 0.5 ? t10 + (step.peakTimeS - t10) * 2.5 : t10
    toS = Math.max(t10 + 8 * rise, settleEnd, peakEnd)
    toS = Math.min(toS, step.readingWindowS)
    if (toS - fromS < 10 * column) toS = Math.min(step.readingWindowS, fromS + 10 * column)
  } else {
    fromS = -0.1 * step.readingWindowS
    toS = step.readingWindowS
  }
  fromS = Math.max(fromS, t[0])
  toS = Math.min(toS, t[n - 1])
  if (!(toS > fromS)) return null

  // The columns inside the window, plus one either side so the line meets both edges.
  let first = 0
  while (first < n - 1 && t[first + 1] < fromS) first++
  let last = n - 1
  while (last > 0 && t[last - 1] > toS) last--

  let yMin = 0
  let yMax = 1.1
  for (let k = first; k <= last; k++) {
    if (t[k] < fromS || t[k] > toS) continue
    yMin = Math.min(yMin, lo[k])
    yMax = Math.max(yMax, hi[k])
  }
  const overshootLevel = step.overshootPercent !== null ? 1 + step.overshootPercent / 100 : null
  if (overshootLevel !== null) yMax = Math.max(yMax, overshootLevel)
  const pad = (yMax - yMin) * 0.06
  yMin -= pad
  yMax += pad

  const { left, right, top, bottom } = PLOT_AREA
  const unit = timeAxisUnit(toS - fromS)
  const xOf = linear(fromS, toS, left, right)
  const yOf = linear(yMin, yMax, bottom, top)
  const clampX = (x: number) => Math.min(right, Math.max(left, x))

  const xs: number[] = []
  const ys: number[] = []
  const upper: string[] = []
  const lower: string[] = []
  let spread = false
  for (let k = first; k <= last; k++) {
    // The first and last points are pulled onto the window's edge by interpolation, not clamped.
    let x = t[k]
    let y = mid[k]
    if (k === first && t[k] < fromS && k + 1 < n) {
      y = mid[k] + ((fromS - t[k]) / (t[k + 1] - t[k])) * (mid[k + 1] - mid[k])
      x = fromS
    } else if (k === last && t[k] > toS && k > 0) {
      y = mid[k - 1] + ((toS - t[k - 1]) / (t[k] - t[k - 1])) * (mid[k] - mid[k - 1])
      x = toS
    }
    xs.push(clampX(xOf(x)))
    ys.push(yOf(y))
    if (t[k] >= fromS && t[k] <= toS) {
      const px = clampX(xOf(t[k])).toFixed(1)
      upper.push(`${px} ${yOf(hi[k]).toFixed(1)}`)
      lower.push(`${px} ${yOf(lo[k]).toFixed(1)}`)
      if (Math.abs(yOf(hi[k]) - yOf(lo[k])) > 1.5) spread = true
    }
  }
  const envelope = spread && upper.length > 1 ? `M${upper.join(' L')} L${lower.reverse().join(' L')} Z` : ''

  const band = step.settlingBandPercent / 100
  const xTicks = ticks(fromS * unit.scale, toS * unit.scale, 4, (v) => xOf(v / unit.scale))
  const yTicks = ticks(yMin, yMax, 3, yOf).filter((tick) => tick.at >= top - 0.5 && tick.at <= bottom + 0.5)

  let riseMark: StepPlot['rise'] = null
  if (t10 !== null && rise !== null && rise > 0) {
    const x10 = clampX(xOf(t10))
    const x90 = clampX(xOf(t10 + rise))
    riseMark = {
      x10: Number(x10.toFixed(1)),
      x90: Number(x90.toFixed(1)),
      y10: Number(yOf(0.1).toFixed(1)),
      y90: Number(yOf(0.9).toFixed(1)),
      yBracket: Number(yOf(0.05).toFixed(1)),
      label: riseLabel(rise),
    }
  }

  return {
    path: polyline(xs, ys),
    envelope,
    xTicks,
    yTicks,
    unit: unit.unit,
    fromS,
    toS,
    settleBand: { top: Number(yOf(1 + band).toFixed(1)), bottom: Number(yOf(1 - band).toFixed(1)) },
    overshoot:
      overshootLevel !== null && step.overshootPercent! >= 0.5
        ? { y: Number(yOf(overshootLevel).toFixed(1)), label: `overshoot ${step.overshootPercent!.toFixed(1)} %` }
        : null,
    rise: riseMark,
    inverted: settled < 0,
  }
}

// ---------------------------------------------------------------------------------------------
// The energy decay.

export interface EnergyPlot {
  path: string
  xTicks: PlotTick[]
  yTicks: PlotTick[]
  unit: TimeAxisUnit['unit']
  /** The bottom of the level axis, dB: the next 20 dB below the floor. */
  bottomDb: number
  /** The T30 and T20 fit ranges, −5…−35 and −5…−25 dB, where the fit exists. */
  t30: { top: number; bottom: number } | null
  t20: { top: number; bottom: number } | null
  /** The noise floor, where the decay meets it. */
  floor: { y: number; label: string } | null
}

/**
 * The Schroeder curve from its onset to where the server truncated it at the floor, on a level axis
 * from 0 dB down to the next 20 dB below the floor (40 at the least, so a short decay is not drawn
 * as a cliff). The curve is clamped to that bottom: the compensated integral plunges at its very end
 * by construction, and those samples carry nothing a reader should see as the DUT.
 */
export function energyPlot(band: EnergyDecayBandJson | null | undefined, formatRange: (db: number) => string): EnergyPlot | null {
  if (!band) return null
  const n = Math.min(band.timeS.length, band.levelDb.length)
  if (n < 2) return null
  const fromS = band.timeS[0]
  const toS = band.timeS[n - 1]
  if (!(toS > fromS)) return null

  const range = Number.isFinite(band.decayRangeDb) ? Math.max(0, band.decayRangeDb) : 0
  const bottomDb = -Math.max(40, Math.ceil((range + 5) / 20) * 20)
  const { left, right, top, bottom } = PLOT_AREA
  const unit = timeAxisUnit(toS - fromS)
  const xOf = linear(fromS, toS, left, right)
  const yOf = linear(0, bottomDb, top, bottom)

  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i < n; i++) {
    xs.push(xOf(band.timeS[i]))
    ys.push(yOf(Math.min(0, Math.max(bottomDb, band.levelDb[i]))))
  }

  const tickStep = bottomDb < -100 ? 40 : 20
  const yTicks: PlotTick[] = []
  for (let db = 0; db >= bottomDb; db -= tickStep) yTicks.push({ at: Number(yOf(db).toFixed(1)), label: tickLabel(db, 1) })

  const fitBand = (toDb: number) => ({ top: Number(yOf(-5).toFixed(1)), bottom: Number(yOf(toDb).toFixed(1)) })
  return {
    path: polyline(xs, ys),
    xTicks: ticks(fromS * unit.scale, toS * unit.scale, 4, (v) => xOf(v / unit.scale)),
    yTicks,
    unit: unit.unit,
    bottomDb,
    t30: band.t30 ? fitBand(-35) : null,
    t20: band.t20 ? fitBand(-25) : null,
    floor: range > 0 ? { y: Number(yOf(-range).toFixed(1)), label: `floor · range ${formatRange(range)}` } : null,
  }
}

/** The decay range bar's fill, as a share of its 90 dB scale, and where the T20 and T30 needs sit on it. */
export const RANGE_BAR_DB = 90

export function rangeBar(rangeDb: number): { fill: number; t20Mark: number; t30Mark: number } {
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return { fill: clamp(rangeDb / RANGE_BAR_DB), t20Mark: 35 / RANGE_BAR_DB, t30Mark: 45 / RANGE_BAR_DB }
}

// ---------------------------------------------------------------------------------------------
// The Measurement tab's two small figures.

/**
 * The gate window around the peak, on a 200 px track: the window's two edges and the peak, the
 * track running a fifth of the gate's length past either edge so the window reads as a window.
 */
export function gateFigure(preMs: number, postMs: number): { x0: number; x1: number; peak: number } | null {
  if (!(preMs >= 0) || !(postMs >= 0) || !(preMs + postMs > 0)) return null
  const total = preMs + postMs
  const margin = total * 0.1
  const map = linear(-preMs - margin, postMs + margin, 6, 194)
  return { x0: Number(map(-preMs).toFixed(1)), x1: Number(map(postMs).toFixed(1)), peak: Number(map(0).toFixed(1)) }
}

/**
 * Where the resolved band starts on a 200 px log-frequency track from 10 Hz to Nyquist: below it
 * the gate is too short for the window to say anything, above it the response is the DUT's.
 */
export function resolvedFigure(resolvedHz: number, sampleRateHz: number): number | null {
  const nyquist = sampleRateHz / 2
  if (!(resolvedHz > 0) || !(nyquist > 10)) return null
  const lo = Math.log10(10)
  const hi = Math.log10(nyquist)
  const f = Math.min(nyquist, Math.max(10, resolvedHz))
  return Number((6 + ((Math.log10(f) - lo) / (hi - lo)) * 188).toFixed(1))
}
