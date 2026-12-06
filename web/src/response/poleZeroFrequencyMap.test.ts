import { describe, expect, it } from 'vitest'
import {
  frequencyMapLayout,
  labelWidth,
  MAP_GEOMETRY,
  orderSummary,
  outOfBandSummary,
  rootRows,
  spreadLabels,
} from './poleZeroFrequencyMap'
import type { FitResult, MeasuredBand, Singularity } from './rationalFit'

/** A root as the fitter reports it; only the fields the layout reads. */
function root(freqHz: number, opts: { q?: number; rhp?: boolean } = {}): Singularity {
  const isPair = opts.q !== undefined
  const zeta = isPair ? 1 / (2 * opts.q!) : 1
  return {
    freqHz,
    q: isPair ? opts.q! : null,
    zeta: opts.rhp ? -zeta : zeta,
    isPair,
    isRhp: opts.rhp ?? false,
  }
}

function fitOf(poles: Singularity[], zeros: Singularity[]): FitResult {
  return { poles, zeros } as unknown as FitResult
}

/** The mockup's own example (docs/design/Poles zeros, 2026-12-06), so the figures can be compared. */
const MOCKUP_BAND: MeasuredBand = { lowHz: 1.0, highHz: 478_600 }
const MOCKUP = fitOf(
  [root(3.16), root(20.26), root(34.01), root(78_600, { q: 0.708 }), root(648_800)],
  [root(0.0002, { q: 1518.284 }), root(29.16), root(7_536_500, { q: 0.701, rhp: true })],
)

describe('the tiles', () => {
  it('counts roots for the order, a pair as two', () => {
    expect(orderSummary(MOCKUP)).toEqual({ value: 6, detail: '6 poles · 5 zeros, pairs counted ×2' })
  })

  it('counts entries out of band, a pair as one, and says which kinds they are', () => {
    expect(outOfBandSummary(MOCKUP, MOCKUP_BAND)).toEqual({ count: 3, detail: '1 pole · 2 zero pairs' })
  })

  it('agrees with the table about which rows are out of band', () => {
    const rows = rootRows(MOCKUP, MOCKUP_BAND)
    expect(rows.filter((r) => !r.inBand)).toHaveLength(outOfBandSummary(MOCKUP, MOCKUP_BAND).count)
  })

  it('says so when nothing is out of band', () => {
    expect(outOfBandSummary(fitOf([root(1000)], []), MOCKUP_BAND).detail).toMatch(/every root/)
  })
})

describe('rootRows', () => {
  it('lists poles then zeros, with a dash-able null Q for a real root', () => {
    const rows = rootRows(MOCKUP, MOCKUP_BAND)
    expect(rows.map((r) => r.kind)).toEqual(['pole', 'pole', 'pole', 'pole', 'pole', 'zero', 'zero', 'zero'])
    expect(rows[0]!.q).toBeNull()
    expect(rows[3]!.q).toBe('0.708')
    expect(rows[3]!.order).toBe('×2 (pair)')
  })

  it('lets a right-half-plane root win over being out of band', () => {
    const rows = rootRows(MOCKUP, MOCKUP_BAND)
    expect(rows[7]!.tone).toBe('rhp')
    expect(rows[4]!.tone).toBe('out')
    expect(rows[6]!.tone).toBe('zero')
  })
})

describe('spreadLabels', () => {
  it('leaves a lone label on its root', () => {
    expect(spreadLabels([{ centre: 300, width: 50 }], 0, 900)).toEqual([300])
  })

  it('never lets two labels overlap and keeps every one inside the row', () => {
    const boxes = [
      { centre: 100, width: 60 },
      { centre: 110, width: 60 },
      { centre: 115, width: 60 },
      { centre: 880, width: 60 },
      { centre: 890, width: 60 },
    ]
    const centres = spreadLabels(boxes, 0, 900)
    const spans = boxes
      .map((b, i) => ({ l: centres[i]! - b.width / 2, r: centres[i]! + b.width / 2 }))
      .sort((a, b) => a.l - b.l)
    for (const s of spans) {
      expect(s.l).toBeGreaterThanOrEqual(0)
      expect(s.r).toBeLessThanOrEqual(900)
    }
    for (let i = 1; i < spans.length; i++) expect(spans[i]!.l).toBeGreaterThanOrEqual(spans[i - 1]!.r)
  })

  it('handles an empty row', () => {
    expect(spreadLabels([], 0, 100)).toEqual([])
  })
})

describe('frequencyMapLayout', () => {
  const layout = frequencyMapLayout(MOCKUP, MOCKUP_BAND, 940)

  it('runs the axis over whole decades, with one spare at the end an off-scale root is drawn', () => {
    expect(layout.ticks.map((t) => t.label)).toEqual([
      '0.1 Hz', '1 Hz', '10 Hz', '100 Hz', '1 kHz', '10 kHz', '100 kHz', '1 MHz', '10 MHz',
    ])
    expect(layout.ticks[0]!.x).toBe(MAP_GEOMETRY.left)
    expect(layout.ticks[layout.ticks.length - 1]!.x).toBe(940 - MAP_GEOMETRY.right)
  })

  it('draws a zero at the origin at the axis end rather than stretching the axis to it', () => {
    expect(layout.offScale).toEqual([
      expect.objectContaining({ kind: 'zero', side: 'left', tone: 'out', label: '×2 at 0 Hz' }),
    ])
    expect(layout.markers.filter((m) => m.kind === 'zero')).toHaveLength(2)
  })

  it('shades the measured band where the axis puts its ends', () => {
    expect(layout.band!.x0).toBeCloseTo(layout.ticks[1]!.x, 6)
    expect(layout.band!.caption).toBe('measured band · 1.00 Hz – 478.6 kHz')
  })

  it('labels a pair, and a right-half-plane root, in the label itself', () => {
    const labels = layout.markers.map((m) => m.label)
    expect(labels).toContain('78.6 kHz ×2')
    expect(labels).toContain('7536.5 kHz ×2 · RHP')
  })

  it('keeps the labels of the clustered poles apart', () => {
    const poles = layout.markers.filter((m) => m.kind === 'pole').sort((a, b) => a.labelX - b.labelX)
    for (let i = 1; i < poles.length; i++) {
      const gap = poles[i]!.labelX - labelWidth(poles[i]!.label) / 2 - (poles[i - 1]!.labelX + labelWidth(poles[i - 1]!.label) / 2)
      expect(gap).toBeGreaterThanOrEqual(0)
    }
  })

  it('puts every on-scale marker on the axis between its ends', () => {
    for (const m of layout.markers) {
      expect(m.x).toBeGreaterThanOrEqual(MAP_GEOMETRY.left)
      expect(m.x).toBeLessThanOrEqual(940 - MAP_GEOMETRY.right)
    }
  })

  it('survives a fit with no roots at all', () => {
    const empty = frequencyMapLayout(fitOf([], []), MOCKUP_BAND, 600)
    expect(empty.markers).toEqual([])
    expect(empty.ticks.length).toBeGreaterThanOrEqual(2)
  })
})
