import { formatHz } from './format'
import { singularityInBand, type FitResult, type MeasuredBand, type Singularity } from './rationalFit'

/**
 * The Poles and zeros panel's figure, table and four tiles, as data — from Joost's mockup "Poles &
 * zeros · R1 frequency map + table" (docs/design/Poles zeros/, 2026-12-06).
 *
 * The figure lays every fitted root on a log-frequency line, poles above it and zeros below, with
 * the measured band shaded behind them. That is the one question the old bare table made the reader
 * answer in their head: *where* each root sits against the band the sweep actually covered — which
 * decides whether it was measured or extrapolated.
 *
 * Here rather than in the `.vue` for the usual reason: nothing in a `.vue` is testable under the node
 * environment vitest runs in, and the falsifiable parts are all here — which roots are off the
 * scale, that the labels do not overlap, and that the counts in the tiles agree with the rows.
 */

/**
 * How a root is drawn. RHP wins over out-of-band, which wins over the kind: a right-half-plane root
 * is the most important thing in the list whatever band it is in, and an out-of-band root is
 * extrapolation whether it is a pole or a zero.
 */
export type RootTone = 'pole' | 'zero' | 'out' | 'rhp'

export function rootTone(s: Singularity, kind: 'pole' | 'zero', band: MeasuredBand | null): RootTone {
  if (s.isRhp) return 'rhp'
  if (!singularityInBand(s, band)) return 'out'
  return kind
}

/** One row of the root table. */
export interface RootRow {
  kind: 'pole' | 'zero'
  freq: string
  /** Null for a real root, which has no Q. */
  q: string | null
  order: string
  inBand: boolean
  isRhp: boolean
  tone: RootTone
}

/** Poles first, then zeros, each in rising frequency — the order the fit already returns them in. */
export function rootRows(fit: FitResult, band: MeasuredBand | null): RootRow[] {
  const row = (s: Singularity, kind: 'pole' | 'zero'): RootRow => ({
    kind,
    freq: formatHz(s.freqHz),
    q: s.q === null ? null : s.q.toFixed(3),
    order: s.isPair ? '×2 (pair)' : '×1',
    inBand: singularityInBand(s, band),
    isRhp: s.isRhp,
    tone: rootTone(s, kind, band),
  })
  return [...fit.poles.map((s) => row(s, 'pole')), ...fit.zeros.map((s) => row(s, 'zero'))]
}

/** Roots, not entries: a conjugate pair is two. */
export function rootCount(list: readonly Singularity[]): number {
  return list.reduce((n, s) => n + (s.isPair ? 2 : 1), 0)
}

/**
 * The Order tile. The value is the model's order — the larger of the two root counts, which for a
 * proper model is the poles — and the line under it says how that splits, counting a pair as two so
 * the figures add up to the polynomial degrees rather than to the table's rows.
 */
export function orderSummary(fit: FitResult): { value: number; detail: string } {
  const poles = rootCount(fit.poles)
  const zeros = rootCount(fit.zeros)
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const anyPair = fit.poles.some((s) => s.isPair) || fit.zeros.some((s) => s.isPair)
  return {
    value: Math.max(poles, zeros),
    detail: `${plural(poles, 'pole')} · ${plural(zeros, 'zero')}${anyPair ? ', pairs counted ×2' : ''}`,
  }
}

/**
 * The Roots out of band tile. Counted in *entries* — a pair is one — so the figure matches the rows
 * flagged in the table, and the line under it says which kinds they are ("1 pole · 2 zero pairs").
 */
export function outOfBandSummary(fit: FitResult, band: MeasuredBand | null): { count: number; detail: string } {
  const outside = (list: Singularity[]) => list.filter((s) => !singularityInBand(s, band))
  const describe = (list: Singularity[], word: string): string[] => {
    const real = list.filter((s) => !s.isPair).length
    const pairs = list.filter((s) => s.isPair).length
    const out: string[] = []
    if (real > 0) out.push(`${real} ${word}${real === 1 ? '' : 's'}`)
    if (pairs > 0) out.push(`${pairs} ${word} pair${pairs === 1 ? '' : 's'}`)
    return out
  }
  const poles = outside(fit.poles)
  const zeros = outside(fit.zeros)
  const parts = [...describe(poles, 'pole'), ...describe(zeros, 'zero')]
  return {
    count: poles.length + zeros.length,
    detail: parts.length > 0 ? parts.join(' · ') : 'every root is in the measured band',
  }
}

// ------------------------------------------------------------------------------------------------
// The frequency map
// ------------------------------------------------------------------------------------------------

/** The figure's fixed vertical geometry, the mockup's own. Only the width follows the panel. */
export const MAP_HEIGHT = 168
export const MAP_GEOMETRY = {
  bandTop: 18,
  bandBottom: 142,
  bandCaptionY: 32,
  axisY: 80,
  poleY: 60,
  poleLabelY: 48,
  zeroY: 104,
  zeroLabelY: 124,
  tickLabelY: 160,
  /** The first decade's tick; the lane names sit to its left. */
  left: 60,
  right: 20,
} as const

/**
 * A root further than this many decades outside the band is not given its own place on the axis: it
 * is drawn at the axis's end with an arrow and its frequency written beside it. Without the limit a
 * zero at the origin — which the fitter returns as a root at a millihertz or less — would stretch
 * the axis over a dozen decades and squash everything the sweep measured into a sliver.
 */
export const OFF_SCALE_DECADES = 2

/** Below this a root is "at 0 Hz": `formatHz` prints it as 0.00 Hz, and so does the table. */
const ORIGIN_HZ = 0.005

/** IBM Plex Mono and the usual system monospaces are 0.6 em per glyph; the labels are 10.5 px. */
const LABEL_CHAR_PX = 6.3
const LABEL_GAP_PX = 6

export interface MapTick {
  x: number
  label: string
}

export interface MapMarker {
  kind: 'pole' | 'zero'
  tone: RootTone
  x: number
  y: number
  /** Where the label's centre ended up after spreading; it is drawn `text-anchor: middle`. */
  labelX: number
  labelY: number
  label: string
}

/** Roots beyond the axis, gathered per side and lane into one marker with an arrow. */
export interface MapOffScale {
  kind: 'pole' | 'zero'
  side: 'left' | 'right'
  /** RHP if any of them is; out-of-band otherwise — they are all out of band by construction. */
  tone: 'out' | 'rhp'
  x: number
  y: number
  label: string
}

export interface FrequencyMapLayout {
  width: number
  ticks: MapTick[]
  /** `captionX` is the caption's centre, kept inside the figure when the band is narrow or at an edge. */
  band: { x0: number; x1: number; caption: string; captionX: number } | null
  markers: MapMarker[]
  offScale: MapOffScale[]
}

function decadeLabel(decade: number): string {
  const hz = Math.pow(10, decade)
  if (hz >= 1e6) return `${hz / 1e6} MHz`
  if (hz >= 1e3) return `${hz / 1e3} kHz`
  // 0.1 rather than 0.10000000000000001.
  return `${Number(hz.toPrecision(1))} Hz`
}

function rootLabel(s: Singularity): string {
  return `${formatHz(s.freqHz)}${s.isPair ? ' ×2' : ''}${s.isRhp ? ' · RHP' : ''}`
}

function offScaleItem(s: Singularity): string {
  const where = s.freqHz < ORIGIN_HZ ? '0 Hz' : formatHz(s.freqHz)
  return `${s.isPair ? '×2 ' : ''}at ${where}${s.isRhp ? ' · RHP' : ''}`
}

/**
 * Spread labels along one row so that none overlaps the next, each as close to its own root as the
 * others allow, and none past either end of the row.
 *
 * A forward pass pushes each box clear of the one before it; a backward pass then pulls everything
 * back inside the right edge without letting two boxes meet; and a last forward pass does the same
 * for the left edge, which only the backward pass can have violated. On a row too narrow for all of
 * them the boxes overlap at the left — the figure is horizontally scrollable before that happens.
 */
export function spreadLabels(
  boxes: readonly { centre: number; width: number }[],
  minX: number,
  maxX: number,
  gap = LABEL_GAP_PX,
): number[] {
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a]!.centre - boxes[b]!.centre)
  const left = new Array<number>(boxes.length)

  let edge = -Infinity
  for (const i of order) {
    const b = boxes[i]!
    left[i] = Math.max(b.centre - b.width / 2, minX, edge)
    edge = left[i]! + b.width + gap
  }

  let limit = maxX
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k]!
    const b = boxes[i]!
    left[i] = Math.min(left[i]!, limit - b.width)
    limit = left[i]! - gap
  }

  edge = minX
  for (const i of order) {
    left[i] = Math.max(left[i]!, edge)
    edge = left[i]! + boxes[i]!.width + gap
  }

  return order.length === 0 ? [] : boxes.map((b, i) => left[i]! + b.width / 2)
}

export function labelWidth(text: string): number {
  return text.length * LABEL_CHAR_PX
}

export function frequencyMapLayout(fit: FitResult, band: MeasuredBand | null, width: number): FrequencyMapLayout {
  const g = MAP_GEOMETRY
  const roots = [
    ...fit.poles.map((s) => ({ s, kind: 'pole' as const })),
    ...fit.zeros.map((s) => ({ s, kind: 'zero' as const })),
  ]

  const loLimit = band ? band.lowHz / Math.pow(10, OFF_SCALE_DECADES) : 0
  const hiLimit = band ? band.highHz * Math.pow(10, OFF_SCALE_DECADES) : Infinity
  const side = (hz: number): 'left' | 'right' | null =>
    !(hz > 0) || hz < loLimit ? 'left' : hz > hiLimit ? 'right' : null

  const onScale = roots.filter((r) => side(r.s.freqHz) === null)
  const spanHz = [
    ...(band ? [band.lowHz, band.highHz] : []),
    ...onScale.map((r) => r.s.freqHz),
  ].filter((hz) => hz > 0 && Number.isFinite(hz))
  if (spanHz.length === 0) spanHz.push(1, 1000)

  let loDec = Math.floor(Math.log10(Math.min(...spanHz)) + 1e-9)
  let hiDec = Math.ceil(Math.log10(Math.max(...spanHz)) - 1e-9)
  // A decade of room at whichever end an off-scale root is drawn, so its arrow does not sit on top
  // of a root that really is at the axis's first decade.
  if (roots.some((r) => side(r.s.freqHz) === 'left')) loDec -= 1
  if (roots.some((r) => side(r.s.freqHz) === 'right')) hiDec += 1
  if (hiDec <= loDec) hiDec = loDec + 1

  const x0 = g.left
  const x1 = Math.max(x0 + 40, width - g.right)
  const xOf = (hz: number) => x0 + ((Math.log10(hz) - loDec) / (hiDec - loDec)) * (x1 - x0)

  const ticks: MapTick[] = []
  for (let d = loDec; d <= hiDec; d++) ticks.push({ x: xOf(Math.pow(10, d)), label: decadeLabel(d) })

  const markers: MapMarker[] = []
  for (const lane of ['pole', 'zero'] as const) {
    const items = onScale.filter((r) => r.kind === lane)
    const labels = items.map((r) => rootLabel(r.s))
    const xs = items.map((r) => xOf(r.s.freqHz))
    const centres = spreadLabels(
      labels.map((text, i) => ({ centre: xs[i]!, width: labelWidth(text) })),
      4,
      width - 4,
    )
    items.forEach((r, i) =>
      markers.push({
        kind: lane,
        tone: rootTone(r.s, lane, band),
        x: xs[i]!,
        y: lane === 'pole' ? g.poleY : g.zeroY,
        labelX: centres[i]!,
        labelY: lane === 'pole' ? g.poleLabelY : g.zeroLabelY,
        label: labels[i]!,
      }),
    )
  }

  const offScale: MapOffScale[] = []
  for (const lane of ['pole', 'zero'] as const) {
    for (const where of ['left', 'right'] as const) {
      const items = roots.filter((r) => r.kind === lane && side(r.s.freqHz) === where)
      if (items.length === 0) continue
      offScale.push({
        kind: lane,
        side: where,
        tone: items.some((r) => r.s.isRhp) ? 'rhp' : 'out',
        x: where === 'left' ? x0 + 4 : x1 - 4,
        y: lane === 'pole' ? g.poleY : g.zeroY,
        label: items.map((r) => offScaleItem(r.s)).join(' · '),
      })
    }
  }

  let bandOut: FrequencyMapLayout['band'] = null
  if (band) {
    const bx0 = xOf(band.lowHz)
    const bx1 = xOf(band.highHz)
    const caption = `measured band · ${formatHz(band.lowHz)} – ${formatHz(band.highHz)}`
    // The caption is 11.5 px sans, about 6.2 px a glyph.
    const half = (caption.length * 6.2) / 2
    const captionX = Math.min(Math.max((bx0 + bx1) / 2, half + 4), width - half - 4)
    bandOut = { x0: bx0, x1: bx1, caption, captionX }
  }

  return {
    width,
    ticks,
    band: bandOut,
    markers,
    offScale,
  }
}
