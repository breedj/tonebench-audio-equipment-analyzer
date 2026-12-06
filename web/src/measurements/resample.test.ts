import { describe, expect, it } from 'vitest'
import { resample, resampleColumnMax } from './resample'

describe('resample', () => {
  it('resample_IdenticalGrid_IsIdentity', () => {
    const freqHz = [10, 100, 1000, 10000]
    const value = [-140, -120, -100, -80]

    const result = resample({ freqHz, value }, freqHz)

    result.forEach((v, i) => expect(v).toBeCloseTo(value[i], 9))
  })

  it('resample_InterpolatesInLogFrequency', () => {
    // Two points a decade apart; the midpoint in LOG space (sqrt(10*100) ~= 31.62 Hz) must land
    // exactly halfway between the two values -- a linear-in-Hz interpolation would not (31.62 Hz
    // is barely 1/4 of the way from 10 to 100 on a linear scale).
    const freqHz = [10, 100]
    const value = [-140, -100]
    const midLogFreq = Math.sqrt(10 * 100)

    const result = resample({ freqHz, value }, [midLogFreq])

    expect(result[0]).toBeCloseTo(-120, 6)
  })

  it('resample_OutsideSourceRange_ClampsToEdgeValues', () => {
    const freqHz = [100, 1000]
    const value = [-90, -60]

    const result = resample({ freqHz, value }, [10, 10000])

    expect(result[0]).toBe(-90)
    expect(result[1]).toBe(-60)
  })

  it('resample_EmptySource_ReturnsZeros', () => {
    const result = resample({ freqHz: [], value: [] }, [10, 100])
    expect(Array.from(result)).toEqual([0, 0])
  })
})

describe('resampleColumnMax', () => {
  it('keeps a one-bin peak that falls between two target columns', () => {
    // A fine source: noise at -200 everywhere except one bin at 2000 Hz reading -20.
    const freqHz: number[] = []
    const value: number[] = []
    for (let f = 1000; f <= 3000; f += 1) {
      freqHz.push(f)
      value.push(f === 2000 ? -20 : -200)
    }
    // A coarse target with no column at 2000 Hz -- the live grid's position.
    const target = [1000, 1500, 1980, 2030, 2500, 3000]

    const interpolated = resample({ freqHz, value }, target)
    const kept = resampleColumnMax({ freqHz, value }, target)

    // What the bug drew: interpolation reads the noise either side of the peak.
    expect(Math.max(...interpolated)).toBeLessThan(-150)
    // The peak lands in the column whose stretch of frequency contains it.
    expect(Math.max(...(kept as number[]))).toBe(-20)
    // 2000 Hz lies below sqrt(1980 * 2030) = 2004.9, so it is the 1980 Hz column's.
    expect(kept[2]).toBe(-20)
    expect(kept[3]).toBe(-200)
  })

  it('interpolates a column holding no source point', () => {
    const result = resampleColumnMax({ freqHz: [10, 100], value: [-140, -100] }, [10, Math.sqrt(1000), 100])
    expect(result[1]).toBeCloseTo(-120, 6)
  })

  it('is a gap outside the source range, never the edge value held flat', () => {
    const result = resampleColumnMax({ freqHz: [100, 200, 400], value: [-90, -80, -70] }, [10, 20, 100, 200, 400, 4000, 40000])
    expect(result[0]).toBeNull()
    expect(result[1]).toBeNull()
    expect(result[2]).toBe(-90)
    expect(result[6]).toBeNull()
  })

  it('on the identical grid is the identity', () => {
    const freqHz = [10, 100, 1000, 10000]
    const value = [-140, -120, -100, -80]
    expect(resampleColumnMax({ freqHz, value }, freqHz)).toEqual(value)
  })
})

  it('does not pile a source reaching far past the axis into the end columns', () => {
    const result = resampleColumnMax({ freqHz: [1, 1000, 2000, 300000], value: [0, -100, -110, 0] }, [1000, 2000])
    expect(result).toEqual([-100, -110])
  })
