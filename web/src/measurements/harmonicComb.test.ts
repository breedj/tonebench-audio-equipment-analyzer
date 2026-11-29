import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  harmonicCombVerdict,
  harmonicIsDisplaced,
  harmonicOffsetBins,
  harmonicOffsetTitle,
  type HarmonicReading,
} from './harmonicComb'

/**
 * The bench this was written for: Barry Lambert's DAC-Q5 split, 2026-11-28, 65536 points at
 * 192 kHz. The tone snapped to bin 341 and the interference was a 1 kHz comb from the USB frame
 * clock, so each comb line sits a little above the harmonic it was reported as — and that
 * displacement is the only thing in the whole table that said so.
 */
const BIN = 192000 / 65536 // 2.9296875 Hz
const TONE = 341 * BIN // 999.0234 Hz, the snapped fundamental

/** Where a 1 kHz comb line really lands, as the analyzer's peak search would report it. */
function combLine(order: number): number {
  const exact = order * 1000.0
  const expectedBin = order * 341
  const nearest = Math.round(exact / BIN)
  // HarmonicAnalyzer searches +/-2 bins around the expected bin and cannot report further.
  const found = Math.max(expectedBin - 2, Math.min(expectedBin + 2, nearest))
  return found * BIN
}

describe('harmonicOffsetBins', () => {
  it('is zero for a harmonic measured at its own frequency', () => {
    for (const order of [2, 3, 5, 9, 13]) {
      expect(harmonicOffsetBins(order, order * TONE, TONE, BIN)).toBe(0)
    }
  })

  it('counts whole bins, because that is what the offsets can be', () => {
    // Both the measured frequency and the expected one are integer multiples of the bin size, so
    // their difference is exact. No tolerance to argue about.
    expect(harmonicOffsetBins(2, 2 * TONE + BIN, TONE, BIN)).toBe(1)
    expect(harmonicOffsetBins(2, 2 * TONE - 2 * BIN, TONE, BIN)).toBe(-2)
  })

  it('reproduces the reported bench: every low order displaced upward', () => {
    // H2..H7 of the real capture. The comb is above the harmonics because 1000 > 999.02.
    const offsets = [2, 3, 4, 5, 6, 7].map((n) => harmonicOffsetBins(n, combLine(n), TONE, BIN))
    expect(offsets).toEqual([1, 1, 1, 2, 2, 2])
    expect(offsets.every((o) => o > 0)).toBe(true)
  })

  it('answers zero rather than NaN for a frame with no bin size yet', () => {
    expect(harmonicOffsetBins(2, 2000, 1000, 0)).toBe(0)
    expect(harmonicOffsetBins(2, Number.NaN, 1000, BIN)).toBe(0)
  })
})

describe('harmonicIsDisplaced', () => {
  it('is one bin, because anything but zero means the peak search moved', () => {
    expect(harmonicIsDisplaced(0)).toBe(false)
    expect(harmonicIsDisplaced(1)).toBe(true)
    expect(harmonicIsDisplaced(-1)).toBe(true)
    expect(harmonicIsDisplaced(2)).toBe(true)
  })
})

describe('harmonicOffsetTitle', () => {
  it('says nothing about a harmonic that is where it should be', () => {
    expect(harmonicOffsetTitle(2, 0, TONE, BIN)).toBeNull()
  })

  it('quotes the arithmetic so the reader can check it', () => {
    const title = harmonicOffsetTitle(2, 1, TONE, BIN)
    expect(title).toContain('1998.05 Hz') // 2 x 999.0234, H2's own frequency
    expect(title).toContain('+2.93 Hz')
    expect(title).toContain('1 bin')
    expect(title).toContain('Other peaks')
  })

  it('pluralises the bins', () => {
    expect(harmonicOffsetTitle(6, 2, TONE, BIN)).toContain('2 bins')
  })
})

describe('harmonicCombVerdict', () => {
  const reading = (orders: number[], at: (n: number) => number): HarmonicReading[] =>
    orders.map((order) => ({ order, freqHz: at(order) }))

  it('says nothing about a clean harmonic series', () => {
    const verdict = harmonicCombVerdict(
      reading([1, 2, 3, 4, 5, 6, 7], (n) => n * TONE),
      TONE,
      BIN,
    )
    expect(verdict.displacedOrders).toEqual([])
    expect(verdict.note).toBeNull()
  })

  it('names every displaced order on the reported bench, and warns about the figure', () => {
    const verdict = harmonicCombVerdict(
      reading([1, 2, 3, 4, 5, 6, 7], (n) => (n === 1 ? TONE : combLine(n))),
      TONE,
      BIN,
    )
    expect(verdict.displacedOrders).toEqual([2, 3, 4, 5, 6, 7])
    expect(verdict.note).toContain('H2, H3, H4, H5, H6, H7')
    expect(verdict.note).toContain('Other peaks')
    expect(verdict.note).toContain('may not be distortion')
  })

  it('holds its tongue for a single displaced order', () => {
    // One is a peak search that found a neighbouring spur; a note every time would be furniture.
    const harmonics = reading([1, 2, 3, 4], (n) => n * TONE)
    harmonics[2] = { order: 3, freqHz: 3 * TONE + BIN }
    const verdict = harmonicCombVerdict(harmonics, TONE, BIN)
    expect(verdict.displacedOrders).toEqual([3])
    expect(verdict.note).toBeNull()
  })

  it('never calls the fundamental displaced — it is the grid the rest are measured against', () => {
    const verdict = harmonicCombVerdict(
      [{ order: 1, freqHz: TONE + 5 * BIN }, ...reading([2, 3], (n) => n * TONE)],
      TONE,
      BIN,
    )
    expect(verdict.displacedOrders).toEqual([])
  })

  it('offers both explanations rather than picking one it cannot support', () => {
    // A 1 kHz comb against a 999.02 Hz tone is arithmetically the same as a fundamental
    // mis-estimated by 0.98 Hz. The offsets cannot separate them, so the note must not claim to.
    const verdict = harmonicCombVerdict(
      reading([1, 2, 3, 4], (n) => (n === 1 ? TONE : combLine(n))),
      TONE,
      BIN,
    )
    expect(verdict.note).toContain('not coherent')
    expect(verdict.note).toContain('not a harmonic')
  })
})

describe('the harmonics table and the report both read it', () => {
  // Both live in files this suite cannot mount, so they are read as text -- the technique
  // panelHints.test.ts and numberField.test.ts use. The point is the wiring: a verdict nothing
  // renders passes its own unit tests perfectly, which is how the eye view's four readings
  // reached the client and stopped.
  const read = (p: string) =>
    readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8').replace(/^﻿/, '')

  it('is imported and rendered by HarmonicsTable.vue', () => {
    const source = read('../components/HarmonicsTable.vue')
    expect(source).toContain('harmonicComb')
    expect(source).toContain('harmonicOffsetBins')
    expect(source).toContain('harmonicCombVerdict')
    // The row marker and the note both reach the template.
    expect(source).toContain('offsetTitle')
    expect(source).toContain('combNote')
  })

  it('is carried into the report', () => {
    const source = read('../report/builders/spectrum.ts')
    expect(source).toContain('harmonicCombVerdict')
  })
})
