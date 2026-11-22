import { describe, expect, it } from 'vitest'
import {
  butterworthQs,
  MAGNITUDE_FLOOR_DB,
  maxFrequencyHz,
  responseAt,
  sectionsFor,
  type FilterBlock,
} from './biquad'

const RATE = 48000

function block(over: Partial<FilterBlock> = {}): FilterBlock {
  return { kind: 'lowpass', frequencyHz: 1000, q: 0.707, gainDb: 0, order: 2, ...over }
}

function dbAt(b: FilterBlock, freqHz: number, rate = RATE): number {
  return responseAt(sectionsFor(b, rate), freqHz, rate).magnitudeDb
}

/**
 * Every expectation here is a closed form rather than a figure read off a previous run, which is
 * what lets them stand in for the agreement test the C# side will bring: a Butterworth is 1/√2 at
 * its corner at every order, a peaking section reaches exactly its own gain at its own frequency,
 * and a notch is exactly zero at its own. If the C# is ever written with a different Q ladder or a
 * different normalisation, these are the numbers it will have to meet too.
 */
describe('butterworthQs', () => {
  /**
   * The Butterworth property, stated directly: |H| = 1/√2 at the corner for every order. Each
   * conjugate pair contributes its own Q there (derived below) and an odd order's one-pole
   * contributes 1/√2, so the product of the Qs is 1/√2 for an even order and 1 for an odd one.
   *
   * This is the case that fails against the cosine form at orders 3 and 5 — which is how that
   * form was caught — and passes against it at 2, 4, 6 and 8.
   */
  it('has Qs whose product is what makes every order 3 dB down at its corner', () => {
    for (const order of [2, 4, 6, 8]) {
      const product = butterworthQs(order).reduce((a, q) => a * q, 1)
      expect(product).toBeCloseTo(Math.SQRT1_2, 10)
    }
    for (const order of [1, 3, 5, 7]) {
      // The pairs come to 1; the real pole supplies the 1/√2 on its own.
      const product = butterworthQs(order).reduce((a, q) => a * q, 1)
      expect(product).toBeCloseTo(1, 10)
    }
  })

  it('is not a stack of identical 0.707 sections, which is a different filter', () => {
    const fourth = butterworthQs(4)
    expect(fourth).toHaveLength(2)
    expect(fourth[0]).toBeCloseTo(1.30656, 4)
    expect(fourth[1]).toBeCloseTo(0.54120, 4)
    // The warning the deleted C# carried: identical sections would both read 0.7071.
    expect(fourth[0]).not.toBeCloseTo(Math.SQRT1_2, 2)
  })

  it('gives a third-order filter the pair it really has', () => {
    // sin(π/6) = 1/2, so Q = 1. The cosine form answers 0.577 and the cascade then reads
    // −7.8 dB at its own corner.
    expect(butterworthQs(3)).toHaveLength(1)
    expect(butterworthQs(3)[0]).toBeCloseTo(1, 10)
  })

  it('has no Q for a first-order filter, whose single pole has none', () => {
    expect(butterworthQs(1)).toEqual([])
  })
})

describe('sectionsFor', () => {
  it('puts a low-pass exactly 3.01 dB down at its own corner, at every order offered', () => {
    for (const order of [1, 2, 3, 4, 6, 8]) {
      expect(dbAt(block({ kind: 'lowpass', order }), 1000)).toBeCloseTo(-3.0103, 3)
    }
  })

  it('puts a high-pass exactly 3.01 dB down at its own corner, at every order offered', () => {
    for (const order of [1, 2, 3, 4, 6, 8]) {
      expect(dbAt(block({ kind: 'highpass', order }), 1000)).toBeCloseTo(-3.0103, 3)
    }
  })

  /**
   * The Butterworth magnitude itself, which is the strongest statement available here and the one
   * that pins the Q ladder rather than only its asymptote: a Butterworth of order n is
   * `-10 log10(1 + r^2n)` where r is the frequency as a multiple of the corner.
   *
   * <p><b>r is measured on the warped axis</b>, `tan(pi f / fs) / tan(pi f0 / fs)`, which is the
   * rule `FilterDutTests.AnalogEquivalentHz` already exists for: the cookbook sections and the
   * one-pole are both the bilinear transform of the analog prototype prewarped at the corner, so
   * the sampled cascade is the analog filter read at that warped frequency and nowhere else.
   * Nominal frequencies instead would be 0.8 dB out an octave above the corner and would pass only
   * with a tolerance loose enough to hide a wrong Q.</p>
   *
   * <p>It holds to about 1e-10 dB, so the tolerance is 1e-6 rather than something forgiving — a
   * cosine Q ladder misses it by 4.8 dB at order 3, and n/2 identical 0.707 sections by 3 dB at
   * every even order. The top of the span is chosen so order 8 stays above
   * `MAGNITUDE_FLOOR_DB`: one more octave reaches it and the reading becomes the floor's.</p>
   */
  it('is exactly the Butterworth magnitude, from the passband to 190 dB down', () => {
    const warp = (freqHz: number) => Math.tan((Math.PI * freqHz) / RATE)
    for (const kind of ['lowpass', 'highpass'] as const) {
      for (const order of [1, 2, 3, 4, 6, 8]) {
        for (const freqHz of [25, 50, 100, 200, 400, 800, 1600]) {
          const b = block({ kind, order, frequencyHz: 100 })
          const r = kind === 'lowpass' ? warp(freqHz) / warp(100) : warp(100) / warp(freqHz)
          const want = -10 * Math.log10(1 + Math.pow(r, 2 * order))
          expect(dbAt(b, freqHz)).toBeCloseTo(want, 6)
        }
      }
    }
  })

  it('falls about 6 dB an octave per order, which is what the order control means', () => {
    // The readable reading of the closed form above, stated as a band rather than a figure,
    // because two things move it off exactly 6: the warped axis makes an octave a little more than
    // an octave (6.04 here), and the knee is still contributing until several octaves out — at
    // order 1 the drop from 200 to 400 Hz is only 5.32 dB, which is the asymptote not yet reached
    // rather than a wrong filter. 3 and 4 octaves up is where every order offered has settled.
    for (const order of [1, 2, 4, 8]) {
      const drop =
        dbAt(block({ order, frequencyHz: 100 }), 800) - dbAt(block({ order, frequencyHz: 100 }), 1600)
      expect(drop).toBeGreaterThan(order * 5.9)
      expect(drop).toBeLessThan(order * 6.1)
    }
  })

  it('is 3 dB down at the corner and on the asymptote an octave either side of it', () => {
    // The knee, stated as the two things a reader checks on the curve: the corner itself, and that
    // one octave up a second-order filter has already reached about 12 dB down.
    const second = block({ order: 2, frequencyHz: 1000 })
    expect(dbAt(second, 1000)).toBeCloseTo(-3.0103, 3)
    expect(dbAt(second, 2000)).toBeLessThan(-11)
    expect(dbAt(second, 2000)).toBeGreaterThan(-13)
    expect(dbAt(second, 250)).toBeGreaterThan(-0.3)
  })

  it('counts one section per conjugate pair, and one more for an odd order', () => {
    expect(sectionsFor(block({ order: 2 }), RATE)).toHaveLength(1)
    expect(sectionsFor(block({ order: 3 }), RATE)).toHaveLength(2)
    expect(sectionsFor(block({ order: 8 }), RATE)).toHaveLength(4)
  })

  it('reaches exactly its own gain at its own frequency, whatever Q is', () => {
    for (const gainDb of [-24, -6, 6, 11.5, 24]) {
      for (const q of [0.2, 0.707, 3, 12]) {
        expect(dbAt(block({ kind: 'peaking', gainDb, q }), 1000)).toBeCloseTo(gainDb, 6)
      }
    }
  })

  it('leaves a peaking block flat at 0 dB, which is why a new one does not arrive there', () => {
    expect(dbAt(block({ kind: 'peaking', gainDb: 0, q: 2 }), 1000)).toBeCloseTo(0, 9)
    expect(dbAt(block({ kind: 'peaking', gainDb: 0, q: 2 }), 50)).toBeCloseTo(0, 9)
  })

  it('narrows a peaking block as Q rises', () => {
    const wide = dbAt(block({ kind: 'peaking', gainDb: 12, q: 0.5 }), 2000)
    const narrow = dbAt(block({ kind: 'peaking', gainDb: 12, q: 8 }), 2000)
    expect(wide).toBeGreaterThan(narrow)
  })

  it('removes its own frequency entirely with a notch, and leaves an octave away alone', () => {
    expect(dbAt(block({ kind: 'notch', q: 4 }), 1000)).toBe(MAGNITUDE_FLOOR_DB)
    expect(dbAt(block({ kind: 'notch', q: 8 }), 2000)).toBeGreaterThan(-1)
  })

  it('answers no sections for a frequency this rate cannot realise', () => {
    // Which is why the frequency slider is bounded by maxFrequencyHz rather than by a constant:
    // an empty cascade evaluates as unity, so a block offered an impossible corner would silently
    // do nothing.
    expect(sectionsFor(block({ frequencyHz: RATE / 2 }), RATE)).toEqual([])
    expect(sectionsFor(block({ frequencyHz: RATE }), RATE)).toEqual([])
    expect(sectionsFor(block({ frequencyHz: 0 }), RATE)).toEqual([])
    expect(sectionsFor(block({ frequencyHz: maxFrequencyHz(RATE) }), RATE).length).toBeGreaterThan(0)
  })
})

describe('responseAt', () => {
  it('reads an empty cascade as unity, so a bypassed chain is a flat line rather than silence', () => {
    const flat = responseAt([], 1000, RATE)
    expect(flat.magnitudeDb).toBeCloseTo(0, 12)
    expect(flat.phaseDeg).toBeCloseTo(0, 12)
  })

  it('multiplies the sections, so two identical low-passes are twice one of them in dB', () => {
    const one = sectionsFor(block({ order: 2 }), RATE)
    const single = responseAt(one, 4000, RATE).magnitudeDb
    const doubled = responseAt([...one, ...one], 4000, RATE).magnitudeDb
    expect(doubled).toBeCloseTo(single * 2, 9)
  })

  it('wraps phase into (-180, 180], the convention the stored phase already uses', () => {
    // An order-8 low-pass runs through several turns across the band; every reading must still
    // land in the one interval, or the editor's phase view and the Bode screens would disagree
    // about where the top of the axis is.
    const sections = sectionsFor(block({ order: 8, frequencyHz: 1000 }), RATE)
    for (let i = 0; i <= 200; i++) {
      const freq = 10 * Math.pow(2000, i / 200)
      const { phaseDeg } = responseAt(sections, freq, RATE)
      expect(phaseDeg).toBeGreaterThan(-180.000001)
      expect(phaseDeg).toBeLessThanOrEqual(180.000001)
    }
  })

  it('floors a magnitude rather than answering -Infinity', () => {
    // A notch is exactly zero at its own frequency, so this is the one case that reaches the
    // floor on real settings — and -Infinity in an SVG path draws nothing at all.
    const sections = sectionsFor(block({ kind: 'notch', q: 2 }), RATE)
    const { magnitudeDb } = responseAt(sections, 1000, RATE)
    expect(Number.isFinite(magnitudeDb)).toBe(true)
    expect(magnitudeDb).toBe(MAGNITUDE_FLOOR_DB)
  })

  it('is the same filter at the same fraction of the rate, which is what makes the preview rate matter', () => {
    const at48 = dbAt(block({ frequencyHz: 1000, order: 4 }), 2000, 48000)
    const at192 = dbAt(block({ frequencyHz: 4000, order: 4 }), 8000, 192000)
    expect(at48).toBeCloseTo(at192, 9)
  })
})
