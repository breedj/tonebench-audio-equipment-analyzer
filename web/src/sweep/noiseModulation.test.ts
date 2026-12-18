import { describe, expect, it } from 'vitest'
import type { ThdSweepPoint } from '../api/client'
import { storedNoiseBands } from '../composables/useMeasurements'
import {
  THIRD_OCTAVE_CENTRES_HZ,
  bandSigmaDb,
  rangeAllowanceSigmas,
  formatBandHz,
  noiseModulation,
  noiseModulationLeftOut,
  noiseModulationSummary,
} from './noiseModulation'

/** A point at `levelDbv` whose bands all read `bandDbv`, except the overrides; 1000 bins each. */
function point(levelDbv: number, bandDbv: number, overrides: Record<number, number> = {}, extra: Partial<ThdSweepPoint> = {}): ThdSweepPoint {
  return {
    freqHz: 41,
    channel: 0,
    fundamentalDbv: levelDbv,
    gainDb: 0,
    powerWatt: 0,
    thdPercent: 0.01,
    thdNPercent: 0.01,
    snrDb: 100,
    harmonicPercent: [],
    d6PlusPercent: 0,
    noisePercent: 0,
    generatorDbv: levelDbv,
    previewFft: null,
    previewScope: null,
    normalizedThdPercent: null,
    normalizedHarmonicPercent: null,
    normalizedD6PlusPercent: null,
    noiseBands: {
      dbv: THIRD_OCTAVE_CENTRES_HZ.map((_, i) => overrides[i] ?? bandDbv),
      bins: THIRD_OCTAVE_CENTRES_HZ.map(() => 1000),
      enbwBins: 1.5,
    },
    inputRangeDbv: 0,
    ...extra,
  }
}

describe('noise modulation', () => {
  it('has the IEC centres, printed the way a third-octave table prints them', () => {
    expect(THIRD_OCTAVE_CENTRES_HZ).toHaveLength(31)
    expect(THIRD_OCTAVE_CENTRES_HZ[17]).toBeCloseTo(1000, 9)
    expect(THIRD_OCTAVE_CENTRES_HZ.map(formatBandHz).slice(0, 6)).toEqual(['20', '25', '31.5', '40', '50', '63'])
    expect(formatBandHz(THIRD_OCTAVE_CENTRES_HZ[18])).toBe('1.25k')
    expect(formatBandHz(THIRD_OCTAVE_CENTRES_HZ[30])).toBe('20k')
  })

  it('reads one band that moves with the level as the modulation, and the quiet ones as within scatter', () => {
    // The 1 kHz band (index 17) rises 6 dB at the loudest level; the rest hold still.
    const points = [point(-40, -120), point(-30, -120), point(-20, -120, { 17: -114 })]
    const reading = noiseModulation(points, 0, 4)
    if (reading.kind !== 'bands') throw new Error(reading.kind)
    expect(reading.levels).toBe(3)
    expect(reading.headline?.centreHz).toBeCloseTo(1000, 6)
    expect(reading.headline?.spreadDb).toBeCloseTo(6, 9)
    expect(reading.headline?.atMaxLevelDbv).toBe(-20)
    expect(noiseModulationSummary(reading)).toBe('Noise modulation 6.0 dB, in the 1k Hz band, across 3 levels.')
  })

  it('does not count a spread inside what noise alone would show', () => {
    // Six bins, one average: four independent terms, whose log spreads by √ψ′(4) — 2.31 dB, not
    // the large-band 2.17 — so 3 dB of spread across two levels is nothing.
    expect(bandSigmaDb(6, 1.5, 1)).toBeCloseTo(2.314, 2)
    // A wide band converges on 10·log10(e)/√K.
    expect(bandSigmaDb(15000, 1.5, 1)).toBeCloseTo(4.3429 / 100, 3)
    const few = (level: number, dbv: number) => {
      const p = point(level, -120, { 1: dbv })
      p.noiseBands!.bins[1] = 6
      return p
    }
    const reading = noiseModulation([few(-40, -100), few(-30, -103)], 0, 1)
    if (reading.kind !== 'bands') throw new Error(reading.kind)
    expect(reading.bands[1].spreadDb).toBeCloseTo(3, 9)
    expect(reading.bands[1].scatterDb).toBeGreaterThan(3)
    expect(reading.headline).toBeNull()
    expect(noiseModulationSummary(reading)).toContain('No noise modulation above the scatter')
  })

  it('allows for the range more levels reach by chance', () => {
    // Two levels: 0.3 % two-sided at 3.17σ either way; fourteen: Bonferroni over the levels.
    expect(rangeAllowanceSigmas(2)).toBeCloseTo(2 * 3.175, 1)
    expect(rangeAllowanceSigmas(14)).toBeCloseTo(2 * 3.70, 1)
    expect(rangeAllowanceSigmas(30)).toBeGreaterThan(rangeAllowanceSigmas(14))
  })

  it('compares only the input range most levels were on, and says what it left out', () => {
    // The top level ranged up: the analyzer's floor stepped 6 dB, which must not read as modulation.
    const points = [
      point(-40, -120),
      point(-30, -120),
      point(-20, -120),
      point(-10, -114, {}, { inputRangeDbv: 6 }),
    ]
    const reading = noiseModulation(points, 0, 4)
    if (reading.kind !== 'bands') throw new Error(reading.kind)
    expect(reading.inputRangeDbv).toBe(0)
    expect(reading.levels).toBe(3)
    expect(reading.leftOutOtherRange).toBe(1)
    expect(reading.headline).toBeNull()
    expect(noiseModulationLeftOut(reading)).toContain('1 level was on another input range')
  })

  it('leaves out flagged points and needs two levels to compare', () => {
    const reading = noiseModulation([point(-40, -120), point(-30, -110, {}, { suspect: 1 })], 0, 4)
    expect(reading).toEqual({ kind: 'tooFew', levels: 1 })
    expect(noiseModulation([], 0, 4)).toEqual({ kind: 'tooFew', levels: 0 })
  })

  it('reads a band only where every compared level has it', () => {
    const points = [point(-40, -120, { 0: Number.NaN }), point(-30, -120)]
    points[0].noiseBands!.dbv[0] = null
    const reading = noiseModulation(points, 0, 4)
    if (reading.kind !== 'bands') throw new Error(reading.kind)
    expect(reading.bands).toHaveLength(30)
    expect(reading.bands[0].centreHz).toBeCloseTo(THIRD_OCTAVE_CENTRES_HZ[1], 9)
  })

  it('reads a stored point’s nb rows back into its bands, absent where none were saved', () => {
    expect(storedNoiseBands({ thd_percent: 1 })).toBeNull()
    const bands = storedNoiseBands({ nb_enbw_bins: 1.5, nb3_dbv: -110, nb3_bins: 40 })
    expect(bands?.enbwBins).toBe(1.5)
    expect(bands?.dbv[3]).toBe(-110)
    expect(bands?.bins[3]).toBe(40)
    expect(bands?.dbv[0]).toBeNull()
    expect(bands?.dbv).toHaveLength(31)
  })
})
