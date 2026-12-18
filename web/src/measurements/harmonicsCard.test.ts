import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { MetersFrame } from '../streaming/protocol'
import {
  barFraction,
  chartBottomDbc,
  fixed,
  harmonicsCardRows,
  harmonicsExportTable,
  harmonicsSummary,
  orderRanges,
  parseHarmonicsUnit,
  percentText,
  unitCell,
} from './harmonicsCard'

/** A meters frame: dbc per order (order 1 first, 0), noise per order (NaN for order 1). */
function frame(f0: number, harmonics: { freqHz?: number; dbc: number; noiseDbc?: number }[], thdPercent = 0.512): MetersFrame {
  return {
    header: { msgType: 3, channel: 0, flags: 0, seq: 1, x0: f0, dx: 0.732, nPoints: harmonics.length },
    fundamentalFreqHz: f0,
    binSizeHz: 0.732,
    thdPercent,
    thdNPercent: 0.6,
    snrDb: 100,
    fundamentalDbv: 0,
    noiseFloorDbv: -100,
    peakDbv: 0,
    totalRmsDbv: 0,
    harmonics: harmonics.map((h, i) => ({ freqHz: h.freqHz ?? f0 * (i + 1), dbc: h.dbc, noiseDbc: h.noiseDbc })),
    otherPeaks: [],
    averagesTaken: 0,
    held: false,
  } as unknown as MetersFrame
}

// The design's left card (docs/design/FFT · Harmonics tab): a falling series, H10–H12 at the floor.
const LEFT = frame(1000, [
  { dbc: 0 },
  { dbc: -46, noiseDbc: -150 },
  { dbc: -60, noiseDbc: -150 },
  { dbc: -72, noiseDbc: -150 },
  { dbc: -84, noiseDbc: -150 },
  { dbc: -96, noiseDbc: -150 },
  { dbc: -108, noiseDbc: -150 },
  { dbc: -120, noiseDbc: -150 },
  { dbc: -136.3, noiseDbc: -150 },
  { dbc: -154.3, noiseDbc: -150 },
  { dbc: -155.4, noiseDbc: -150 },
  { dbc: -148.8, noiseDbc: -145 },
])

describe('the rows', () => {
  it('marks a harmonic not above its own local noise as at the floor, and nothing else', () => {
    const rows = harmonicsCardRows(LEFT)
    expect(rows.filter((r) => r.atFloor).map((r) => r.order)).toEqual([10, 11, 12])
    expect(rows[0].atFloor).toBe(false)
  })

  it('never marks the floor from a frame that carries no noise figures', () => {
    const old = frame(1000, [{ dbc: 0 }, { dbc: -160 }, { dbc: -170 }])
    expect(harmonicsCardRows(old).some((r) => r.atFloor)).toBe(false)
  })

  it('reads the offset of a displaced row in hertz, from n × f0', () => {
    const rows = harmonicsCardRows(frame(200.7, [{ dbc: 0 }, { freqHz: 399.9, dbc: -6, noiseDbc: -120 }, { freqHz: 602.1, dbc: -9.5, noiseDbc: -120 }]))
    expect(rows[1].displaced).toBe(true)
    expect(rows[1].offsetHz).toBeCloseTo(-1.5, 6)
    expect(rows[2].displaced).toBe(false)
  })
})

describe('the summary', () => {
  it('reads the design’s left card: H2 dominates, H10–H12 at the floor, THD over H2–H12', () => {
    const s = harmonicsSummary(LEFT, harmonicsCardRows(LEFT))
    expect(s.line).toBe('H2 dominates · H10–H12 at the floor')
    expect(s.thdOrders).toBe('H2–H12')
    expect(s.thdPercent).toBe(0.512)
    expect(s.thdDb).toBeCloseTo(-45.81, 2)
    expect(s.unreliable).toBe(false)
    expect(s.note).toBeNull()
  })

  it('says largest, not dominates, when the next harmonic is within 6 dB', () => {
    const f = frame(1000, [{ dbc: 0 }, { dbc: -60, noiseDbc: -150 }, { dbc: -63, noiseDbc: -150 }])
    expect(harmonicsSummary(f, harmonicsCardRows(f)).line).toBe('H2 largest')
  })

  it('calls the THD unreliable and writes the note when two or more rows are off their frequencies', () => {
    const f0 = 200.7
    const f = frame(f0, [
      { dbc: 0 },
      { freqHz: 399.9, dbc: -6, noiseDbc: -120 },
      { freqHz: 600.6, dbc: -9.5, noiseDbc: -120 },
      { freqHz: 799.8, dbc: -12, noiseDbc: -120 },
      { freqHz: 1000.5, dbc: -117.8, noiseDbc: -110 },
    ])
    const s = harmonicsSummary(f, harmonicsCardRows(f))
    expect(s.unreliable).toBe(true)
    expect(s.line).toContain('of 4 rows off-frequency')
    expect(s.note?.headline).toMatch(/^H2–H5 sit 1\.5–3\.0 Hz away from n × 200\.7 Hz\.$/)
    expect(s.note?.body).toContain('Other peaks')
  })

  it('lists orders as ranges', () => {
    expect(orderRanges([2, 3, 4, 7, 9, 10])).toBe('H2–H4, H7, H9–H10')
  })
})

describe('the figures', () => {
  it('never prints minus zero', () => {
    expect(fixed(-0.001, 2)).toBe('0.00')
    expect(fixed(-46, 1)).toBe('−46.0')
  })

  it('writes a percentage out in full to three significant figures', () => {
    expect(percentText(0.0000158)).toBe('0.0000158')
    expect(percentText(50.12)).toBe('50.1')
    // −60 dBc is 0.0999999… % in floating point: three figures, not four.
    expect(percentText(100 * 10 ** (-60 / 20))).toBe('0.100')
  })

  it('gives the last column in the unit chosen, and nothing for the fundamental', () => {
    const [f, h2] = harmonicsCardRows(LEFT)
    expect(unitCell(f, 'dbc')).toBeNull()
    expect(unitCell(h2, 'dbc')).toEqual({ value: '−46.0', unit: 'dB' })
    expect(unitCell(h2, 'dbv')).toEqual({ value: '−46.00', unit: 'dBV' })
    expect(unitCell(h2, 'percent')).toEqual({ value: '0.501', unit: '%' })
    expect(parseHarmonicsUnit('nonsense')).toBe('dbc')
  })

  it('draws the bar as the design does: −46 dBc fills 71 % of a −160 dB axis', () => {
    expect(chartBottomDbc(harmonicsCardRows(LEFT))).toBe(-160)
    expect(Math.round(100 * barFraction(-46, -160))).toBe(71)
    expect(chartBottomDbc(harmonicsCardRows(frame(1000, [{ dbc: 0 }, { dbc: -171 }])))).toBe(-200)
  })

  it('exports one row per order per channel shown', () => {
    const table = harmonicsExportTable([{ label: 'L', rows: harmonicsCardRows(LEFT) }])
    expect(table).toHaveLength(13)
    expect(table[2]).toEqual(['L', 'H2', '2000.00', '0.00', '-46.00', '-46.00', '0.501', 'no', 'no'])
    expect(table[10][7]).toBe('yes')
  })
})

describe('wiring', () => {
  const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8').replace(/^﻿/, '')

  it('the card and the toolbar read this module, and the tab mounts both', () => {
    expect(read('../components/HarmonicsTable.vue')).toContain("from '../measurements/harmonicsCard'")
    expect(read('../components/HarmonicsToolbar.vue')).toContain('harmonicsExportTable')
    const app = read('../App.vue')
    expect(app).toContain('<HarmonicsToolbar')
    expect(app).toContain('chartHarmonicsUnit: chartHarmonicsUnit.value')
  })

  it('the unit is stored and restored with the measurement', () => {
    const store = read('../composables/useChartDisplay.ts')
    expect(store).toContain('parseHarmonicsUnit(loaded?.chartHarmonicsUnit)')
    expect(store).toMatch(/harmonicsSort, harmonicsUnit, otherPeaksSort/)
  })
})
