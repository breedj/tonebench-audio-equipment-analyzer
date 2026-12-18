import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { MetersFrame } from '../streaming/protocol'
import {
  classifyOtherPeak,
  matchToleranceHz,
  otherPeakRows,
  otherPeaksBottomDbc,
  otherPeaksDecades,
  otherPeaksExportTable,
  otherPeaksSummary,
  otherPeaksTopDbc,
  otherPeakUnitCell,
} from './otherPeaksCard'

/** A meters frame: a 1 kHz tone with twelve tracked orders and the given other peaks. */
function frame(otherPeaks: { freqHz: number; dbc: number }[], harmonicDbc = [-46, -60, -72], binSizeHz = 1.465): MetersFrame {
  const harmonics = Array.from({ length: 12 }, (_, i) => ({
    freqHz: 1000 * (i + 1),
    dbc: i === 0 ? 0 : (harmonicDbc[i - 1] ?? -150),
  }))
  return {
    header: { msgType: 3, channel: 0, flags: 0, seq: 1, x0: 1000, dx: binSizeHz, nPoints: 12 },
    fundamentalFreqHz: 1000,
    binSizeHz,
    thdPercent: 0.5,
    fundamentalDbv: -6,
    harmonics,
    otherPeaks,
  } as unknown as MetersFrame
}

const MAINS = 50

describe('what a peak lies on', () => {
  it('puts a whole multiple of the mains on the mains grid, naming the multiple', () => {
    expect(classifyOtherPeak(150.1, 1000, MAINS, 1.465, 12)).toEqual({ kind: 'mains', what: '3 × 50 Hz' })
    expect(classifyOtherPeak(60, 1000, 60, 1.465, 12)).toEqual({ kind: 'mains', what: '1 × 60 Hz' })
  })

  it('lets the tolerance grow with the multiple, the grid itself drifting', () => {
    // 0.2 % of 2 kHz is 4 Hz: a 40th mains multiple 3 Hz off still lies on it.
    expect(matchToleranceHz(2000, 0.1)).toBeCloseTo(4)
    expect(classifyOtherPeak(2003, 1234, MAINS, 0.1, 12).kind).toBe('mains')
    // Past the 40th it is not matched against the mains at all.
    expect(classifyOtherPeak(2050, 1234, MAINS, 0.1, 12).kind).toBe('other')
  })

  it('calls a whole multiple of the fundamental past the tracked orders a harmonic', () => {
    expect(classifyOtherPeak(13_000.5, 1000.04, MAINS, 1.465, 12)).toEqual({ kind: 'harmonic', what: 'H13' })
    // One the Harmonics tab already tracks is not offered as a harmonic here.
    expect(classifyOtherPeak(11_017, 1001.4, MAINS, 1.465, 12).kind).not.toBe('harmonic')
  })

  it('finds mains sidebands of the tone and of its first harmonics, off the mains grid', () => {
    // A 997 Hz tone keeps its sidebands off the 50 Hz grid.
    expect(classifyOtherPeak(1097, 997, MAINS, 0.5, 12)).toEqual({ kind: 'sideband', what: 'f0 + 100 Hz' })
    expect(classifyOtherPeak(1944, 997, MAINS, 0.5, 12)).toEqual({ kind: 'sideband', what: 'H2 − 50 Hz' })
  })

  it('prefers the mains grid where a sideband of a round tone lands on it', () => {
    // 1050 Hz around a 1 kHz tone is also 21 × 50 Hz; one capture cannot tell them apart.
    expect(classifyOtherPeak(1050, 1000, MAINS, 0.5, 12).kind).toBe('mains')
  })

  it('leaves anything else unexplained', () => {
    expect(classifyOtherPeak(7321, 997, MAINS, 0.5, 12)).toEqual({ kind: 'other', what: null })
  })
})

describe('the rows and the header', () => {
  const F = frame([
    { freqHz: 150, dbc: -88 },
    { freqHz: 7321, dbc: -95 },
    { freqHz: 13_000, dbc: -120 },
    { freqHz: 100, dbc: -124 },
  ])

  it('takes the top N in the server’s order, ranked, with levels in dBV off the fundamental', () => {
    const rows = otherPeakRows(F, 3, MAINS)
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3])
    expect(rows[0].dbv).toBeCloseTo(-94)
    expect(rows.map((r) => r.kind)).toEqual(['mains', 'other', 'harmonic'])
    expect(otherPeakRows(F, 0, MAINS)).toHaveLength(1)
    expect(otherPeakRows(undefined, 10, MAINS)).toEqual([])
  })

  it('names the largest peak and counts the kinds', () => {
    const s = otherPeaksSummary(F, otherPeakRows(F, 10, MAINS))
    expect(s.largest?.freqHz).toBe(150)
    expect(s.line).toBe('2 mains · 1 higher harmonic · 1 unexplained')
  })

  it('reads SFDR off the largest line, harmonics included, and says which set it', () => {
    const s = otherPeaksSummary(F, otherPeakRows(F, 10, MAINS))
    expect(s.sfdrDb).toBeCloseTo(46)
    expect(s.sfdrIsHarmonic).toBe(true)
    const hum = frame([{ freqHz: 150, dbc: -40 }])
    const h = otherPeaksSummary(hum, otherPeakRows(hum, 10, MAINS))
    expect(h.sfdrDb).toBeCloseTo(40)
    expect(h.sfdrIsHarmonic).toBe(false)
  })

  it('says an input with no tone on it has no SFDR, rather than printing it negative', () => {
    // The "fundamental" of an input with nothing playing is a noise bin, below the hum.
    const silent = frame([{ freqHz: 50, dbc: 40.7 }, { freqHz: 19, dbc: 14.9 }])
    const s = otherPeaksSummary(silent, otherPeakRows(silent, 10, MAINS))
    expect(s.noTone).toBe(true)
    expect(s.sfdrDb).toBeNull()
    expect(otherPeaksTopDbc(otherPeakRows(silent, 10, MAINS))).toBe(80)
    expect(otherPeaksTopDbc(otherPeakRows(frame([{ freqHz: 50, dbc: -24 }]), 10, MAINS))).toBe(0)
  })

  it('counts every peak the analyzer found toward SFDR, not only the ones listed', () => {
    const many = frame([{ freqHz: 7321, dbc: -95 }, { freqHz: 300, dbc: -30 }])
    expect(otherPeaksSummary(many, otherPeakRows(many, 1, MAINS)).sfdrDb).toBeCloseTo(30)
  })
})

describe('the figures', () => {
  const row = otherPeakRows(frame([{ freqHz: 150, dbc: -60 }]), 1, MAINS)[0]

  it('prints the last column in the Harmonics tab’s unit', () => {
    expect(otherPeakUnitCell(row, 'dbc')).toEqual({ value: '−60.0', unit: 'dB' })
    expect(otherPeakUnitCell(row, 'dbv')).toEqual({ value: '−66.00', unit: 'dBV' })
    expect(otherPeakUnitCell(row, 'percent')).toEqual({ value: '0.100', unit: '%' })
  })

  it('sizes the chart’s axes from the rows and the fundamental', () => {
    expect(otherPeaksBottomDbc([row])).toBe(-160)
    expect(otherPeaksBottomDbc([{ ...row, dbc: -171 }])).toBe(-200)
    expect(otherPeaksDecades([row], 1000)).toEqual({ lowHz: 10, highHz: 10_000 })
    expect(otherPeaksDecades([{ ...row, freqHz: 4 }, { ...row, freqHz: 23_000 }], 1000)).toEqual({ lowHz: 1, highHz: 100_000 })
  })

  it('exports a row per peak with what it lies on', () => {
    const table = otherPeaksExportTable([{ label: 'L', rows: [row] }])
    expect(table[0]).toEqual(['Channel', 'Rank', 'Frequency (Hz)', 'Level (dBV)', 'dBc', '%', 'Lies on'])
    expect(table[1]).toEqual(['L', '1', '150.00', '-66.00', '-60.00', '0.100', '3 × 50 Hz'])
  })
})

describe('the wiring', () => {
  const read = (path: string) =>
    readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n')

  it('draws the cards from this module and hands them the bench’s mains frequency', () => {
    expect(read('../components/OtherPeaksTable.vue')).toContain("from '../measurements/otherPeaksCard'")
    expect(read('../components/OtherPeaksToolbar.vue')).toContain('otherPeaksExportTable')
    const app = read('../App.vue')
    expect(app).toContain('<OtherPeaksToolbar')
    expect(app).toMatch(/<OtherPeaksTable[^>]*:mains-hz="mainsFrequencyHz"/)
  })

  it('shares one Show top count between the toolbar and the cards', () => {
    for (const name of ['OtherPeaksTable.vue', 'OtherPeaksToolbar.vue']) {
      expect(read(`../components/${name}`)).toContain('useOtherPeaksTop()')
    }
  })
})
