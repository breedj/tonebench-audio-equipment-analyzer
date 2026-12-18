import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  FUNDAMENTAL_TOLERANCE_FRACTION,
  FUNDAMENTAL_TOLERANCE_MIN_BINS,
  fundamentalDisplacementTitle,
  fundamentalIsDisplaced,
  fundamentalToleranceHz,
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

  it('is imported by the Harmonics tab and rendered by HarmonicsTable.vue', () => {
    // Since 2026-12-18 the card reads it through measurements/harmonicsCard.ts.
    const logic = read('./harmonicsCard.ts')
    expect(logic).toContain("from './harmonicComb'")
    expect(logic).toContain('harmonicOffsetBins')
    expect(logic).toContain('harmonicCombVerdict')
    const source = read('../components/HarmonicsTable.vue')
    expect(source).toContain("from '../measurements/harmonicsCard'")
    // The row marker and the note both reach the template.
    expect(source).toContain('offsetTitle')
    expect(source).toContain('summary.note')
  })

  it('is carried into the report', () => {
    const source = read('../report/builders/spectrum.ts')
    expect(source).toContain('harmonicCombVerdict')
  })
})

/**
 * The fundamental flag: whether the peak the analysis called the fundamental is the tone being
 * played. Asked for 2026-11-30 after the question "why don't we take the generator frequency when
 * the generator is enabled?" -- the answer being that searching is deliberate and diagnostic, so
 * the fix is to flag a disagreement rather than to pin the frequency.
 */
describe('the tolerance the fundamental is judged against', () => {
  it('is one per cent where that is the larger', () => {
    // 1 kHz at Barry's own bin size: 1 % is 10 Hz, two bins is 5.86.
    expect(fundamentalToleranceHz(1000, BIN)).toBeCloseTo(10, 6)
  })

  it('is two bins where a per cent of the frequency is smaller', () => {
    // 100 Hz: 1 % is 1 Hz, which is a fifth of a bin -- so the floor is what applies.
    expect(fundamentalToleranceHz(100, BIN)).toBeCloseTo(2 * BIN, 6)
  })

  it('covers half a bin at every record length, which is the rounding a correct reading has', () => {
    // The measured frequency is always an exact multiple of the bin size, so a tone asked for
    // between two bins is reported at the nearer one: half a bin of legitimate error. At a coarse
    // record that is a larger *fraction* than the 1 % allowance, which is the whole reason the
    // floor exists -- 4096 points at 192 kHz is 46.875 Hz bins, and half of that is 2.3 % of 1 kHz.
    for (const binSizeHz of [0.1831, 1.4648, BIN, 46.875]) {
      expect(fundamentalToleranceHz(1000, binSizeHz)).toBeGreaterThan(binSizeHz / 2)
    }
  })

  it('covers the clock drift a split bench has, at the top of the band', () => {
    // Drift is relative, which is the argument for a relative tolerance: 100 ppm -- three times the
    // +35.63 ppm measured on the bench this came from -- is 2 Hz at 20 kHz against a 200 Hz
    // allowance. A fixed bin count could not say this, because the error in *bins* also grows with
    // the record length.
    const driftHz = 20000 * 100e-6
    expect(fundamentalToleranceHz(20000, 0.1831)).toBeGreaterThan(driftHz * 10)
  })

  it('names its own figures, so a reader can check the sums above', () => {
    expect(FUNDAMENTAL_TOLERANCE_FRACTION).toBe(0.01)
    expect(FUNDAMENTAL_TOLERANCE_MIN_BINS).toBe(2)
  })
})

describe('whether the analysis found the tone that is playing', () => {
  it('passes a snapped tone, which is under a bin from the figure that was typed', () => {
    // The staged stimulus carries 1000; snap to bin plays and measures 999.02.
    expect(fundamentalIsDisplaced(999.02, 1000, BIN)).toBe(false)
  })

  it('passes a tone measured exactly where it was asked for', () => {
    expect(fundamentalIsDisplaced(1000, 1000, BIN)).toBe(false)
  })

  it('flags the deep-notch case: the second harmonic became the loudest bin', () => {
    // An external notch or distortion magnifier taking the fundamental below H2. The analysis then
    // calls H2 the fundamental and measures harmonics at 2x and 3x *that* -- which is the failure
    // that is meaningless rather than merely offset, so it is the one worth flagging loudest.
    expect(fundamentalIsDisplaced(1998.05, 1000, BIN)).toBe(true)
  })

  it('flags mains hum above the 200 Hz search floor beating a very quiet tone', () => {
    // 240 Hz is the fourth harmonic of 60 Hz and sits above FundamentalMinSearchHz, so the peak
    // search can legitimately pick it when the signal is quiet enough.
    expect(fundamentalIsDisplaced(240, 1000, BIN)).toBe(true)
  })

  it('does NOT flag Barry\'s comb, because the analysis picked the right peak there', () => {
    // The 1 kHz USB-frame comb against a 999.02 Hz tone: 0.098 % apart, so the fundamental really
    // is the tone and the fault was in the harmonic rows. harmonicCombVerdict is what catches that.
    // The two tests are for different failures and neither subsumes the other.
    expect(fundamentalIsDisplaced(999.02, 1000, BIN)).toBe(false)
    expect(Math.abs(999.98 - 999.06) / 999.06).toBeLessThan(FUNDAMENTAL_TOLERANCE_FRACTION)
  })

  it('says nothing when there is no expected frequency to compare against', () => {
    // Every stimulus that does not play exactly one plain sine leaves fundamentalHz absent: a comb,
    // a two-tone pair, a chirp, noise, DC, a file, the generator off. A flag needs two numbers.
    expect(fundamentalIsDisplaced(1000, undefined, BIN)).toBe(false)
  })

  it('says nothing about figures that are not real', () => {
    expect(fundamentalIsDisplaced(Number.NaN, 1000, BIN)).toBe(false)
    expect(fundamentalIsDisplaced(1000, Number.NaN, BIN)).toBe(false)
    expect(fundamentalIsDisplaced(0, 1000, BIN)).toBe(false)
    expect(fundamentalIsDisplaced(1000, 0, BIN)).toBe(false)
  })

  it('still answers with no bin size, falling back to the relative part alone', () => {
    // A stored frame with no bin size recorded must not throw, and must not become a flag that
    // fires on everything: max(1 %, 0) is still a usable tolerance.
    expect(fundamentalIsDisplaced(999.02, 1000, 0)).toBe(false)
    expect(fundamentalIsDisplaced(1998, 1000, 0)).toBe(true)
  })
})

describe('what the marked reading says', () => {
  it('is null when the fundamental is where it should be', () => {
    expect(fundamentalDisplacementTitle(999.02, 1000, BIN)).toBeNull()
  })

  it('names both frequencies and the consequence', () => {
    const title = fundamentalDisplacementTitle(1998.05, 1000, BIN) ?? ''
    expect(title).toContain('1000.00 Hz')
    expect(title).toContain('1998.05 Hz')
    // The consequence is the half a reader needs: every figure on the screen is referred to this
    // peak, the harmonics included.
    expect(title).toContain('every figure')
    expect(title).toContain('harmonics')
    expect(title).toContain('Other peaks')
  })
})

describe('the Freq Hz reading and the report both read it', () => {
  const read = (p: string) =>
    readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8').replace(/^﻿/, '')

  it('is computed in metrics.ts and lands on the Freq Hz tile', () => {
    const source = read('../metrics.ts')
    expect(source).toContain('fundamentalDisplacementTitle')
    // On the tile that *is* the fault, carried as `warning` rather than `caveat` -- the latter
    // means "this reads n/a instead of a number" and is rendered that way.
    expect(source).toMatch(/label: 'Freq Hz'[\s\S]{0,200}warning/)
  })

  it('compares against the staged stimulus, which survives Stop', () => {
    // Not DeviceStatus's live tones: Stop silences the generator, and a warning that disappeared
    // when you stopped to read the capture would be worse than none. App.vue's own comment at the
    // report call site says the same thing about `stimulus` versus `generatorTones`.
    const source = read('../metrics.ts')
    expect(source).toMatch(/fundamentalDisplacementTitle\([^)]*stimulus\?\.fundamentalHz/)
  })

  it('is rendered by the chip, value and tooltip both', () => {
    const source = read('../components/MetricChip.vue')
    expect(source).toContain('warning?: string')
    // The harmonics table's own idiom: amber figure with a `*`, sentence on the tooltip.
    expect(source).toContain('text-amber-600')
    expect(source).toMatch(/parts\.push\(props\.warning\)/)
  })

  it('is passed down by the panel, or the chip could never see it', () => {
    expect(read('../components/MetricsPanel.vue')).toContain(':warning="tile.warning"')
  })

  it('is written out in a report, paper having no tooltip', () => {
    const source = read('../report/builders/spectrum.ts')
    expect(source).toContain('tile.warning')
    expect(source).toMatch(/label: '\*', value: warning/)
  })

  it('a stored result carries its own expected frequency, from the effective tone list', () => {
    const source = read('../report/spectrumFrames.ts')
    expect(source).toContain('fundamentalHz')
  })
})
