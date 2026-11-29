import { describe, expect, it } from 'vitest'
import {
  SHAPE_LENGTH,
  besselI0,
  windowEnbwBins,
  windowLobePower,
  windowSamples,
  windowShapePath,
} from './windowShape'
import { hannPower } from './workshopFigures'
import { WINDOW_ENBW } from '../workshop'

const HANN = { cosine: [0.5, 0.5] } as const
const RECTANGULAR = { cosine: [1] } as const
const FLAT_TOP = { cosine: [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368] } as const

describe('the port of the analyzer’s windows', () => {
  /**
   * The one test that makes a second implementation safe to have: the ENBW computed from these
   * samples must be the figure the analyzer itself reports, which the C# side pins against
   * `Window.cs`. A mistyped coefficient draws a plausible curve and fails here.
   */
  it('computes the equivalent noise bandwidth the analyzer reports, for every window', () => {
    for (const entry of WINDOW_ENBW) {
      expect(windowEnbwBins(entry.recipe), entry.label).toBeCloseTo(entry.enbw, 5)
    }
  })

  it('answers the same bandwidth at any length, because it is a property of the window', () => {
    for (const entry of WINDOW_ENBW) {
      for (const length of [64, 256, 1024]) {
        expect(windowEnbwBins(entry.recipe, length), `${entry.label} at ${length}`).toBeCloseTo(
          entry.enbw,
          3,
        )
      }
    }
  })

  it('gives a rectangular window exactly one bin, which is the definition’s own anchor', () => {
    expect(windowEnbwBins(RECTANGULAR)).toBeCloseTo(1, 12)
  })

  /**
   * The Bessel series against figures that can be looked up: I0(0) is 1, and the two arguments this
   * app actually uses are 5π and 7π.
   */
  it('evaluates the Bessel series the Kaisers are built from', () => {
    expect(besselI0(0)).toBe(1)
    expect(besselI0(1)).toBeCloseTo(1.2660658778, 9)
    // I0(5pi) against its own asymptotic form, e^x / sqrt(2 pi x) * (1 + 1/8x + 9/128x^2), which
    // is good to a few parts in a million at this argument: 672 700 against 673 451.
    const x = Math.PI * 5
    const asymptotic = (Math.exp(x) / Math.sqrt(2 * Math.PI * x)) * (1 + 1 / (8 * x) + 9 / (128 * x * x))
    expect(besselI0(x) / asymptotic).toBeCloseTo(1, 4)
  })
})

describe('the window’s own shape', () => {
  it('peaks in the middle and is symmetric about it', () => {
    const w = windowSamples(HANN)
    const half = SHAPE_LENGTH / 2
    expect(w[half]).toBeCloseTo(1, 12)
    expect(w[0]).toBeCloseTo(0, 12)
    for (let offset = 1; offset < half; offset += 7) {
      expect(w[half - offset], `offset ${offset}`).toBeCloseTo(w[half + offset], 12)
    }
  })

  it('is flat for a rectangle, which is what makes it one', () => {
    for (const value of windowSamples(RECTANGULAR)) expect(value).toBe(1)
  })

  /**
   * Flat Top's shoulders really do go below zero, and that is most of what tells it from the
   * others at thumbnail size — so the path is scaled to the window's own extremes rather than to
   * [0, 1], which would clip them flat along the floor.
   */
  it('draws a window that goes negative without flattening it against the floor', () => {
    const w = windowSamples(FLAT_TOP)
    expect(Math.min(...w)).toBeLessThan(0)

    const box = { left: 0, right: 100, top: 0, bottom: 40 }
    const ys = [...windowShapePath(FLAT_TOP, box).matchAll(/([\d.]+) ([\d.]+)/g)].map((m) =>
      Number(m[2]),
    )
    // Within a pixel rather than exactly: 48 drawn points sample a 256-sample window at a stride,
    // so the polyline need not land on the exact peak.
    expect(Math.max(...ys) - Math.min(...ys), 'the shape fills the box').toBeCloseTo(
      box.bottom - box.top,
      0,
    )
    expect(Math.max(...ys), 'the shoulders reach the floor').toBeGreaterThan(box.bottom - 1)
  })

  it('keeps every drawn point inside the box it was given', () => {
    const box = { left: 10, right: 90, top: 4, bottom: 36 }
    for (const entry of WINDOW_ENBW) {
      for (const match of windowShapePath(entry.recipe, box).matchAll(/([\d.]+) ([\d.]+)/g)) {
        expect(Number(match[1]), entry.label).toBeGreaterThanOrEqual(box.left - 1e-6)
        expect(Number(match[1]), entry.label).toBeLessThanOrEqual(box.right + 1e-6)
        expect(Number(match[2]), entry.label).toBeGreaterThanOrEqual(box.top - 1e-6)
        expect(Number(match[2]), entry.label).toBeLessThanOrEqual(box.bottom + 1e-6)
      }
    }
  })
})

describe('the main lobe', () => {
  /**
   * Against the closed form the card was drawn with before any window but Hann could be drawn:
   * three sincs, which is a Hann window's transform written out. The two agreeing is what says the
   * numerical route is the same curve rather than merely a similar one.
   */
  it('matches the three-sinc closed form for Hann', () => {
    for (let bins = -3; bins <= 3; bins += 0.125) {
      expect(windowLobePower(HANN, bins), `${bins} bins`).toBeCloseTo(hannPower(bins), 6)
    }
  })

  it('peaks at one on the tone’s own bin, for every window', () => {
    for (const entry of WINDOW_ENBW) {
      expect(windowLobePower(entry.recipe, 0), entry.label).toBeCloseTo(1, 9)
    }
  })

  it('is zero at every other bin of a rectangular window, which is what coherence means', () => {
    for (const bins of [1, 2, 3, -1, -2]) {
      expect(windowLobePower(RECTANGULAR, bins), `${bins} bins`).toBeCloseTo(0, 12)
    }
  })

  /**
   * The lobe and the bandwidth are two readings of one window, so they must order the same way: a
   * window that gathers more noise is a window with a wider lobe. Measured at the half-power point
   * rather than at a fixed offset, which is where "wider" means anything.
   */
  it('widens in the order the bandwidths do', () => {
    const halfPower = (recipe: (typeof WINDOW_ENBW)[number]['recipe']) => {
      let bins = 0
      while (bins < 8 && windowLobePower(recipe, bins) > 0.5) bins += 0.001
      return bins
    }
    const widths = WINDOW_ENBW.map((entry) => ({ label: entry.label, width: halfPower(entry.recipe) }))
    const byBandwidth = [...WINDOW_ENBW].sort((a, b) => a.enbw - b.enbw).map((entry) => entry.label)
    const byWidth = [...widths].sort((a, b) => a.width - b.width).map((entry) => entry.label)
    expect(byWidth).toEqual(byBandwidth)
  })
})
