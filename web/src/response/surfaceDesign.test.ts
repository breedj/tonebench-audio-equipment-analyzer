import { describe, expect, it } from 'vitest'
import {
  bandLabel,
  clampLevel,
  DEFAULT_SLICE_ZETAS,
  decadeTickLabel,
  facetShade,
  fitOrderLabel,
  hexRgb,
  LEVEL_CLAMP_DB,
  parseZeta,
  polesOnRay,
  reliefHeight,
  reliefProjector,
  rhpWarning,
  sampleFieldBilinear,
  sliceFrequencyRange,
  slicePoint,
  SURFACE_BANDS,
  surfaceBandColor,
  surfaceBandIndex,
  surfaceBandLut,
  zetaLabel,
} from './surfaceDesign'
import { modelLevelDb, type SurfaceField } from './surfaceField'
import type { RootPoint } from './poleZeroMap'
import type { RationalModel, Singularity } from './rationalFit'

function root(kind: 'pole' | 'zero', freqHz: number, zeta: number, opts: Partial<Singularity> = {}, sign = 1): RootPoint {
  const s: Singularity = { freqHz, zeta, q: zeta > 0 && zeta < 1 ? 1 / (2 * zeta) : null, isPair: zeta < 1, isRhp: zeta < 0, ...opts }
  return { kind, re: -zeta * freqHz, im: sign * Math.sqrt(Math.max(0, 1 - zeta * zeta)) * freqHz, singularity: s }
}

describe('the band scale', () => {
  it('is contiguous, bottom to top, with exactly one passband at ±3 dB', () => {
    for (let i = 1; i < SURFACE_BANDS.length; i++) expect(SURFACE_BANDS[i]!.fromDb).toBe(SURFACE_BANDS[i - 1]!.toDb)
    expect(SURFACE_BANDS[0]!.fromDb).toBe(-Infinity)
    expect(SURFACE_BANDS.at(-1)!.toDb).toBe(Infinity)
    const passbands = SURFACE_BANDS.filter((b) => b.passband)
    expect(passbands).toHaveLength(1)
    expect(passbands[0]!.fromDb).toBe(-3)
    expect(passbands[0]!.toDb).toBe(3)
  })

  it('steps in 12 dB outside the passband, as the design has it', () => {
    const edges = SURFACE_BANDS.map((b) => b.fromDb).filter(Number.isFinite)
    expect(edges).toEqual([-48, -36, -24, -12, -3, 3, 12, 24])
  })

  it('puts a level in the band whose edges hold it, edges inclusive below', () => {
    expect(SURFACE_BANDS[surfaceBandIndex(0)]!.passband).toBe(true)
    expect(SURFACE_BANDS[surfaceBandIndex(-3)]!.passband).toBe(true)
    expect(SURFACE_BANDS[surfaceBandIndex(3)]!.label).toBe('+3')
    expect(SURFACE_BANDS[surfaceBandIndex(-3.01)]!.label).toBe('−12')
    expect(SURFACE_BANDS[surfaceBandIndex(-100)]!.label).toBe('< −48')
    expect(SURFACE_BANDS[surfaceBandIndex(Infinity)]!.label).toBe('> +24')
    expect(surfaceBandIndex(-Infinity)).toBe(0)
    expect(surfaceBandIndex(Number.NaN)).toBe(0)
  })

  it('uses the design colours in the light theme', () => {
    expect(surfaceBandColor(0, 'light')).toBe('#fde68a')
    expect(surfaceBandColor(30, 'light')).toBe('#b91c1c')
    expect(surfaceBandColor(-60, 'light')).toBe('#f1f5f9')
  })

  it('gives every band a distinct colour in every ink', () => {
    for (const ink of ['light', 'dark', 'mono'] as const) {
      const colors = new Set(SURFACE_BANDS.map((b) => b.colors[ink]))
      expect(colors.size).toBe(SURFACE_BANDS.length)
    }
  })

  it('builds the raster lookup from the same colours', () => {
    const lut = surfaceBandLut('light')
    const i = surfaceBandIndex(0)
    expect([lut[i * 3], lut[i * 3 + 1], lut[i * 3 + 2]]).toEqual(hexRgb('#fde68a'))
  })
})

describe('sampleFieldBilinear', () => {
  const field: SurfaceField = {
    cols: 2,
    rows: 2,
    levelDb: Float32Array.from([0, 10, 20, Number.POSITIVE_INFINITY]),
    viewport: { xMin: 0, xMax: 1, yMin: 0, yMax: 1 },
  }

  it('returns the cell value at a cell centre and the mean between them', () => {
    expect(sampleFieldBilinear(field, 0, 0)).toBe(0)
    expect(sampleFieldBilinear(field, 0.5, 0)).toBe(5)
    expect(sampleFieldBilinear(field, 0, 0.5)).toBe(10)
  })

  it('clamps a pole rather than spreading infinity', () => {
    const v = sampleFieldBilinear(field, 0.5, 0.5)
    expect(Number.isFinite(v)).toBe(true)
    expect(v).toBeCloseTo((0 + 10 + 20 + LEVEL_CLAMP_DB) / 4, 6)
    expect(clampLevel(Number.NaN)).toBe(-LEVEL_CLAMP_DB)
  })

  it('subtracts the reference so the bands are relative', () => {
    expect(sampleFieldBilinear(field, 1, 0, 10)).toBe(0)
  })

  it('holds the edge value outside the grid', () => {
    expect(sampleFieldBilinear(field, -3, 0)).toBe(0)
    expect(sampleFieldBilinear(field, 9, 0)).toBe(10)
  })
})

describe('the header', () => {
  it('says "order 6" for a proper fit and "order 4/6" otherwise', () => {
    expect(fitOrderLabel({ numeratorOrder: 6, denominatorOrder: 6 })).toBe('order 6')
    expect(fitOrderLabel({ numeratorOrder: 4, denominatorOrder: 6 })).toBe('order 4/6')
  })

  it('names the band with an en dash between its ends', () => {
    expect(bandLabel({ lowHz: 1, highHz: 478600 })).toBe('band 1.00 Hz – 478.6 kHz')
    expect(bandLabel(null)).toBeNull()
  })
})

describe('rhpWarning', () => {
  const band = { lowHz: 1, highHz: 478600 }

  it('is null with every root in the left half-plane', () => {
    expect(rhpWarning([root('pole', 1000, 0.5)], band)).toBeNull()
  })

  it('counts roots but names each pair once, with where it is', () => {
    const s: Singularity = { freqHz: 7536500, zeta: -0.2, q: 2.5, isPair: true, isRhp: true }
    const pair: RootPoint[] = [
      { kind: 'zero', re: 1e6, im: 7e6, singularity: s },
      { kind: 'zero', re: 1e6, im: -7e6, singularity: s },
    ]
    expect(rhpWarning(pair, band)).toBe(
      '2 right-half-plane roots (7536.5 kHz, out of band): off the jω axis the surface shows a growing exponential this DUT probably does not have. Only the jω axis is measured.',
    )
  })

  it('says in band for an RHP root the sweep covered, and singular for one root', () => {
    const s: Singularity = { freqHz: 2000, zeta: -1, q: null, isPair: false, isRhp: true }
    expect(rhpWarning([{ kind: 'zero', re: 2000, im: 0, singularity: s }], band)).toMatch(/^1 right-half-plane root \(2\.00 kHz, in band\)/)
  })
})

describe('the slice', () => {
  it('opens on the jω axis and the three damping rays of the design', () => {
    expect(DEFAULT_SLICE_ZETAS).toEqual([0, 0.26, 0.5, 0.707])
  })

  it('is the jω axis at ζ 0, i.e. the Bode magnitude', () => {
    expect(slicePoint(0, 1234)).toEqual({ sigmaHz: -0, omegaHz: 1234 })
  })

  it('keeps |s| equal to the frequency at every damping', () => {
    for (const z of [0.1, 0.5, 0.707, 1]) {
      const p = slicePoint(z, 1000)
      expect(Math.hypot(p.sigmaHz, p.omegaHz)).toBeCloseTo(1000, 9)
      expect(p.sigmaHz).toBeCloseTo(-z * 1000, 9)
    }
  })

  it('runs through a pole at that pole’s own damping, where |H| is unbounded', () => {
    // H(s) = 1 / (s² + 2ζω0 s + ω0²) with ω0 = 1 in model units, i.e. f0 = 1/(2π) Hz at omegaScale 1.
    const zeta = 0.3
    const model: RationalModel = { num: [1], den: [1, 2 * zeta, 1], omegaScale: 1 }
    const f0 = 1 / (2 * Math.PI)
    const at = (z: number, f: number) => {
      const p = slicePoint(z, f)
      return modelLevelDb(model, p.sigmaHz, p.omegaHz)
    }
    expect(at(zeta, f0)).toBeGreaterThan(100)
    expect(at(0, f0)).toBeCloseTo(20 * Math.log10(1 / (2 * zeta)), 6)
  })

  it('labels a damping to three figures', () => {
    expect(zetaLabel(0)).toBe('ζ 0')
    expect(zetaLabel(0.70710678)).toBe('ζ 0.707')
  })

  it('parses a typed damping and refuses one outside 0 … 1', () => {
    expect(parseZeta('0.3')).toBe(0.3)
    expect(parseZeta(' 0,25 ')).toBe(0.25)
    expect(parseZeta('0.12345')).toBe(0.123)
    expect(parseZeta('1')).toBe(1)
    expect(parseZeta('1.2')).toBeNull()
    expect(parseZeta('-0.1')).toBeNull()
    expect(parseZeta('')).toBeNull()
    expect(parseZeta('abc')).toBeNull()
  })

  it('spans the band and every root in whole decades — the design’s 0.1 Hz to 10 MHz', () => {
    const range = sliceFrequencyRange({ lowHz: 1, highHz: 478600 }, [root('pole', 78600, 0.707), root('zero', 7536500, 0.2)])
    expect(range.lowHz).toBeCloseTo(0.1, 12)
    expect(range.highHz).toBeCloseTo(1e7, 3)
  })

  it('leaves a root at the origin off a log axis', () => {
    const range = sliceFrequencyRange({ lowHz: 20, highHz: 20000 }, [root('zero', 0, 1, { isPair: false })])
    expect(range.lowHz).toBe(10)
    expect(range.highHz).toBeCloseTo(1e5, 6)
  })

  it('prints decades the way the design’s axis does', () => {
    expect([0.1, 1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7].map(decadeTickLabel)).toEqual([
      '0.1', '1', '10', '100', '1k', '10k', '100k', '1M', '10M',
    ])
  })

  it('finds the pole a ray runs through, and only a left-half-plane pole', () => {
    const roots = [root('pole', 78600, 0.707), root('pole', 78600, 0.707, {}, -1), root('pole', 1000, 0.3), root('zero', 500, 0.707)]
    expect(polesOnRay(roots, 0.707).map((r) => r.singularity.freqHz)).toEqual([78600])
    expect(polesOnRay(roots, 0.5)).toEqual([])
  })
})

describe('the relief', () => {
  const box = { x: 10, y: 20, w: 800, h: 400 }
  const p = reliefProjector(box)

  it('keeps the floor and the full height inside the box', () => {
    for (const [u, v] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
      for (const h of [0, 1]) {
        const q = p.project(u, v, h)
        expect(q.x).toBeGreaterThanOrEqual(box.x - 1e-6)
        expect(q.x).toBeLessThanOrEqual(box.x + box.w + 1e-6)
        expect(q.y).toBeGreaterThanOrEqual(box.y - 1e-6)
        expect(q.y).toBeLessThanOrEqual(box.y + box.h + 1e-6)
      }
    }
  })

  it('faces the −jω half towards the viewer and puts +σ to the right', () => {
    expect(p.depth(0, -1)).toBeGreaterThan(p.depth(0, 1))
    expect(p.project(0, -1, 0).y).toBeGreaterThan(p.project(0, 1, 0).y)
    expect(p.project(1, 0, 0).x).toBeGreaterThan(p.project(-1, 0, 0).x)
  })

  it('raises a height straight up the screen', () => {
    const a = p.project(0.3, -0.2, 0)
    const b = p.project(0.3, -0.2, 1)
    expect(b.x).toBeCloseTo(a.x, 9)
    expect(b.y).toBeLessThan(a.y)
  })

  it('clips at +40 dB and floors at −60', () => {
    expect(reliefHeight(40)).toBe(1)
    expect(reliefHeight(400)).toBe(1)
    expect(reliefHeight(-60)).toBe(0)
    expect(reliefHeight(-10)).toBeCloseTo(0.5, 12)
    expect(reliefHeight(Number.NaN)).toBe(0)
  })

  it('leaves a flat facet at its band colour and darkens one facing away', () => {
    expect(facetShade(0, 0)).toBeCloseTo(1, 12)
    expect(facetShade(3, -3)).toBeLessThan(1)
    expect(facetShade(50, -50)).toBeGreaterThanOrEqual(0.62)
  })
})
