import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TAPS,
  designLinearPhase,
  gainDbAt,
  kernelDelayMs,
  kernelFor,
  MAX_TAPS,
  MIN_TAPS,
  resolveTaps,
  symmetricTransferAt,
} from './fir'

/**
 * The browser's own FIR design, against closed forms.
 *
 * <p>`agreement.test.ts` is what pins this to the arithmetic the analyzer applies; these are the
 * properties that hold whatever the C# side does, and they are what says <em>why</em> a kernel is
 * built this way — a flat specification inverts to one sample, a symmetric kernel's phase is
 * exactly `−ω(N−1)/2`, and an even length would make that delay half a sample.</p>
 */
const RATE = 48000

function dbAt(kernel: Float64Array, freqHz: number): number {
  const { re, im } = symmetricTransferAt(kernel, freqHz, RATE)
  return 20 * Math.log10(Math.hypot(re, im))
}

describe('resolveTaps', () => {
  it('is always odd, which is what makes the delay a whole number of samples', () => {
    expect(resolveTaps(254)).toBe(255)
    expect(resolveTaps(255)).toBe(255)
    expect(resolveTaps(254) % 2).toBe(1)
  })

  it('stays inside the two bounds', () => {
    expect(resolveTaps(1)).toBe(MIN_TAPS)
    expect(resolveTaps(99999)).toBe(MAX_TAPS)
  })

  it('reads an unstated length as the default rather than as the shortest kernel offered', () => {
    expect(resolveTaps(0)).toBe(DEFAULT_TAPS)
    expect(resolveTaps(Number.NaN)).toBe(DEFAULT_TAPS)
  })
})

describe('gainDbAt', () => {
  const points = [
    { freqHz: 100, gainDb: 0 },
    { freqHz: 1000, gainDb: -20 },
  ]

  it('is linear in dB against log frequency', () => {
    expect(gainDbAt(points, 100)).toBeCloseTo(0, 12)
    expect(gainDbAt(points, 1000)).toBeCloseTo(-20, 12)
    // Half a decade in log frequency is half the drop.
    expect(gainDbAt(points, Math.sqrt(100 * 1000))).toBeCloseTo(-10, 12)
  })

  it('holds the nearest point outside the span rather than extrapolating', () => {
    // A specification says nothing about what it does not mention, and a slope continued to DC is
    // a claim nobody made.
    expect(gainDbAt(points, 1)).toBeCloseTo(0, 12)
    expect(gainDbAt(points, 90000)).toBeCloseTo(-20, 12)
    expect(gainDbAt([], 1000)).toBe(0)
    expect(gainDbAt([{ freqHz: 500, gainDb: 3 }], 10)).toBe(3)
  })
})

describe('designLinearPhase', () => {
  it('turns a flat specification into one scaled sample', () => {
    // The case with an exact answer: a flat magnitude inverts to a single sample, and the window's
    // own centre is 1, so the kernel is a bare gain.
    for (const gainDb of [0, 20 * Math.log10(2), -12]) {
      const kernel = designLinearPhase(
        [
          { freqHz: 20, gainDb },
          { freqHz: 20000, gainDb },
        ],
        101,
        RATE,
      )
      const centre = (kernel.length - 1) / 2
      expect(kernel[centre]).toBeCloseTo(Math.pow(10, gainDb / 20), 9)
      for (let i = 0; i < kernel.length; i++) {
        if (i !== centre) expect(kernel[i]).toBeCloseTo(0, 9)
      }
    }
  })

  it('is symmetric, which is what makes it linear phase', () => {
    const kernel = designLinearPhase(
      [
        { freqHz: 100, gainDb: 0 },
        { freqHz: 1000, gainDb: 0 },
        { freqHz: 2000, gainDb: -30 },
        { freqHz: 20000, gainDb: -30 },
      ],
      255,
      RATE,
    )

    expect(kernel.length % 2).toBe(1)
    for (let i = 0; i < kernel.length / 2; i++) {
      expect(kernel[i]).toBeCloseTo(kernel[kernel.length - 1 - i], 15)
    }
  })

  it('delays every frequency by the same half-kernel', () => {
    // What the kind exists for. The phase is -w*c to within the half turn a sign change costs, and
    // a sign change is the realised magnitude passing through zero rather than a phase of its own.
    const taps = 201
    const centre = (taps - 1) / 2
    const kernel = designLinearPhase(
      [
        { freqHz: 50, gainDb: 0 },
        { freqHz: 800, gainDb: 0 },
        { freqHz: 1600, gainDb: -24 },
        { freqHz: 20000, gainDb: -24 },
      ],
      taps,
      RATE,
    )

    for (const freq of [37, 211, 800, 3140, 9000, 19000]) {
      const { re, im } = symmetricTransferAt(kernel, freq, RATE)
      const w = (2 * Math.PI * freq) / RATE
      const excess = Math.atan2(im, re) + w * centre
      // Into (-pi/2, pi/2]: 0 for a positive lobe and +-pi for a negative one.
      const wrapped = excess - Math.PI * Math.round(excess / Math.PI)
      expect(wrapped).toBeCloseTo(0, 9)
    }
  })

  it('follows the specification away from its corner', () => {
    const kernel = designLinearPhase(
      [
        { freqHz: 20, gainDb: 0 },
        { freqHz: 1000, gainDb: 0 },
        { freqHz: 2000, gainDb: -40 },
        { freqHz: 20000, gainDb: -40 },
      ],
      511,
      RATE,
    )

    // Nothing is asserted between 1 and 2 kHz: the window buys a monotone transition by widening
    // it, which is the trade the tap count is the other half of.
    for (const freq of [200, 500, 900]) expect(Math.abs(dbAt(kernel, freq))).toBeLessThan(0.3)
    for (const freq of [3000, 8000, 15000]) expect(dbAt(kernel, freq)).toBeLessThan(-36)
  })

  it('is unity where there is nothing to design from', () => {
    const kernel = designLinearPhase([], 63, RATE)
    expect(kernel[(kernel.length - 1) / 2]).toBe(1)
    expect(dbAt(kernel, 1000)).toBeCloseTo(0, 12)
  })
})

describe('kernelDelayMs', () => {
  it('is half the kernel, which is what the card has to say out loud', () => {
    // 255 taps at 48 kS/s: 127 samples, 2.646 ms. A reader comparing two channels has to know it.
    expect(kernelDelayMs(255, 48000)).toBeCloseTo((127 / 48000) * 1000, 9)
    expect(kernelDelayMs(255, 192000)).toBeCloseTo((127 / 192000) * 1000, 9)
    // And it follows the ROUNDED tap count, not the one asked for.
    expect(kernelDelayMs(254, 48000)).toBe(kernelDelayMs(255, 48000))
  })
})

describe('kernelFor', () => {
  const RATE_HZ = 48000
  const spec = {
    points: [
      { freqHz: 100, gainDb: 0 },
      { freqHz: 1000, gainDb: -6 },
    ],
    taps: 255,
  }

  it('designs a spec once per rate and hands the same kernel back after that', () => {
    // The dialog builds four responders per redraw, on every slider step of any block -- each of
    // which used to redesign every response block in the patch.
    const first = kernelFor(spec, RATE_HZ)
    expect(first).not.toBeNull()
    expect(kernelFor(spec, RATE_HZ)).toBe(first)

    // A different rate is a different kernel.
    expect(kernelFor(spec, 96000)).not.toBe(first)
  })

  it('designs again for a new spec object, which is the only way a response changes', () => {
    // The store never mutates a spec: an edit emits a new one, so identity is a safe key.
    const first = kernelFor(spec, RATE_HZ)
    const edited = { ...spec, points: [...spec.points, { freqHz: 5000, gainDb: -12 }] }
    const second = kernelFor(edited, RATE_HZ)
    expect(second).not.toBe(first)
    expect(Array.from(second!)).toEqual(Array.from(designLinearPhase(edited.points, edited.taps, RATE_HZ)))
  })
})
