import { describe, expect, it } from 'vitest'
import type { ComplexPoint } from './complexPlane'
import {
  crowdedRoots,
  isCriticalPhase,
  nicholsPhaseTicks,
  decadeFrequencies,
  decadeRings,
  formatQ,
  gainRings,
  insetExtentHz,
  linearRings,
  nicholsWrapDeg,
  onePlusGContour,
  planeRootTone,
  rootMapLabel,
  rootTooltip,
  sampleModel,
  signedDbLabel,
  signedDegLabel,
  thinByDistance,
  traceCrossing,
  unityCrossings,
  zetaRayDirection,
  zetaRayLabel,
  ZETA_RAYS,
} from './planeDecor'
import { nyquistRadius } from './projection'
import type { Singularity } from './rationalFit'
import { sPlaneMap } from './splaneScale'

/** A loop gain k/(s/ω + 1)³ sampled over a log grid — crosses −180° where each pole adds 60°. */
function thirdOrderLoop(k: number, cornerHz: number): ComplexPoint[] {
  const out: ComplexPoint[] = []
  for (let i = 0; i <= 600; i++) {
    const freqHz = 10 * Math.pow(10, (i / 600) * 4)
    const w = freqHz / cornerHz
    // (1 + jw)^-3 = r^-3 · e^{−3j·atan w}
    const mag = k / Math.pow(1 + w * w, 1.5)
    const phase = -3 * Math.atan(w)
    out.push({
      freqHz,
      re: mag * Math.cos(phase),
      im: mag * Math.sin(phase),
      magDb: 20 * Math.log10(mag),
      phaseDeg: (phase * 180) / Math.PI,
    })
  }
  return out
}

const pair = (freqHz: number, zeta: number, extra: Partial<Singularity> = {}): Singularity => ({
  freqHz,
  q: 1 / (2 * zeta),
  zeta,
  isPair: true,
  isRhp: false,
  ...extra,
})

describe('the damping rays', () => {
  it('labels each ray with both ζ and the Q it is, to two figures', () => {
    expect(ZETA_RAYS.map(zetaRayLabel)).toEqual([
      'ζ 0.1 · Q 5',
      'ζ 0.3 · Q 1.7',
      'ζ 0.5 · Q 1',
      'ζ 0.707 · Q 0.71',
    ])
  })

  it('points into the left half-plane at the angle whose cosine is ζ', () => {
    for (const zeta of ZETA_RAYS) {
      const d = zetaRayDirection(zeta)
      expect(Math.hypot(d.x, d.y)).toBeCloseTo(1, 12)
      expect(d.x).toBeLessThan(0)
      expect(d.y).toBeGreaterThan(0)
      // ζ = −σ/|s|, which is the cosine of the angle from the negative real axis.
      expect(-d.x).toBeCloseTo(zeta, 12)
    }
  })

  it('passes through a root of exactly that damping', () => {
    const s = pair(1000, 0.3)
    const sigma = -s.zeta * s.freqHz
    const omega = Math.sqrt(s.freqHz ** 2 - sigma ** 2)
    const d = zetaRayDirection(0.3)
    expect(Math.atan2(omega, sigma)).toBeCloseTo(Math.atan2(d.y, d.x), 12)
  })

  it('formats Q the way the table does at two figures', () => {
    expect(formatQ(5)).toBe('5')
    expect(formatQ(1 / 0.6)).toBe('1.7')
    expect(formatQ(0.7072)).toBe('0.71')
    expect(formatQ(Infinity)).toBe('∞')
  })
})

describe('the frequency rings', () => {
  it('puts a log-radius ring on every decade, every third one major', () => {
    const map = sPlaneMap('LogModulus', { lowHz: 1, highHz: 500e3 })
    const rings = decadeRings(map, 1e9)
    const labels = rings.map((r) => r.label)
    expect(labels.slice(0, 9)).toEqual(['0.1 Hz', '1 Hz', '10 Hz', '100 Hz', '1 kHz', '10 kHz', '100 kHz', '1 MHz', '10 MHz'])
    expect(rings.filter((r) => r.major).map((r) => r.label)).toEqual(
      expect.arrayContaining(['1 Hz', '1 kHz', '1 MHz']),
    )
    expect(rings.find((r) => r.label === '10 Hz')!.major).toBe(false)
    // Monotone outward, so a ring never sits inside the one before it.
    for (let i = 1; i < rings.length; i++) expect(rings[i]!.radius).toBeGreaterThan(rings[i - 1]!.radius)
  })

  it('stops at the edge of the window', () => {
    const map = sPlaneMap('LogModulus', { lowHz: 1, highHz: 500e3 })
    const max = map.refHz > 0 ? Math.log10(1 + 2e3 / map.refHz) : 0
    expect(decadeRings(map, max).map((r) => r.label).at(-1)).toBe('1 kHz')
    expect(decadeRings(map, 0)).toEqual([])
  })

  it('puts a linear ring every half tick, labelling only the ones the axis does not', () => {
    const rings = linearRings(130e3, 50e3)
    expect(rings.map((r) => r.hz)).toEqual([25e3, 50e3, 75e3, 100e3, 125e3])
    expect(rings.map((r) => r.label)).toEqual(['25 kHz', null, '75 kHz', null, '125 kHz'])
    expect(rings.map((r) => r.major)).toEqual([false, true, false, true, false])
  })
})

describe('the roots on the map', () => {
  const band = { lowHz: 10, highHz: 100e3 }

  it('takes the frequency map’s tone rule: RHP, then out of band, then the kind', () => {
    expect(planeRootTone(pair(1e3, 0.5), 'pole', band)).toBe('pole')
    expect(planeRootTone(pair(1e3, 0.5), 'zero', band)).toBe('zero')
    expect(planeRootTone(pair(1e6, 0.5), 'pole', band)).toBe('out')
    expect(planeRootTone(pair(1e6, -0.1, { isRhp: true }), 'zero', band)).toBe('rhp')
  })

  it('labels what has to be pointed out, and leaves an in-band real root to the hover', () => {
    expect(rootMapLabel(pair(78.6e3, 0.706), 'pole')).toBe('78.6 kHz · Q 0.71')
    expect(rootMapLabel(pair(7536.5e3, -0.1, { isRhp: true }), 'rhp')).toBe('7536.5 kHz pair')
    expect(rootMapLabel({ freqHz: 648.8e3, q: null, zeta: 1, isPair: false, isRhp: false }, 'out')).toBe('648.8 kHz')
    expect(rootMapLabel({ freqHz: 0.001, q: null, zeta: 1, isPair: true, isRhp: false }, 'out')).toBe('0 Hz ×2')
    expect(rootMapLabel({ freqHz: 12, q: null, zeta: 1, isPair: false, isRhp: false }, 'pole')).toBeNull()
  })

  it('writes the hover as the design does', () => {
    expect(rootTooltip(pair(78.6e3, 0.706), 'pole', band)).toEqual({
      title: 'Pole pair · 78.6 kHz',
      detail: 'Q 0.708 · ζ 0.706 · in band',
    })
    expect(rootTooltip({ freqHz: 2e6, q: null, zeta: 1, isPair: false, isRhp: false }, 'zero', band).detail).toBe(
      'ζ 1.000 · out of band',
    )
  })

  it('magnifies only the roots crowded into the origin, and only while something else is not', () => {
    const roots = [
      { re: -12, im: 0 },
      { re: -30, im: 0 },
      { re: -55e3, im: 55e3 },
      { re: -55e3, im: -55e3 },
    ]
    expect(crowdedRoots(roots, 100e3)).toEqual(roots.slice(0, 2))
    // Every root crowded is the same as none: the window already is that magnification.
    expect(crowdedRoots(roots.slice(0, 2), 100e3)).toEqual([])
    expect(insetExtentHz(roots.slice(0, 2))).toBeCloseTo(37.5, 9)
    expect(insetExtentHz([{ re: 0, im: 0 }])).toBe(1)
  })
})

describe('the |G| rings', () => {
  it('are the 1-2-5 ladder in dB from 0.5 up on a linear radius, the unit circle left to its own drawing', () => {
    const rings = gainRings('Linear', -60, 12)
    expect(rings.map((r) => r.label)).toEqual([
      '|G| 0.5 · −6 dB',
      '|G| 2 · +6 dB',
      '|G| 5 · +14 dB',
      '|G| 10 · +20 dB',
    ])
    for (const r of rings) expect(r.radius).toBeCloseTo(r.gain, 12)
  })

  it('stay rings of the gain they name under the dB radius, and stop at its floor', () => {
    const rings = gainRings('Db', -40, 2)
    for (const r of rings) expect(r.radius).toBeCloseTo(nyquistRadius(20 * Math.log10(r.gain), 'Db', -40).r, 12)
    expect(rings.map((r) => r.gain)).not.toContain(0.01)
    expect(rings[0]!.gain).toBe(0.02)
  })

  it('label in whole signed decibels with a real minus sign', () => {
    expect(signedDbLabel(-6.0206)).toBe('−6 dB')
    expect(signedDbLabel(13.98)).toBe('+14 dB')
    expect(signedDbLabel(0.2)).toBe('0 dB')
    expect(signedDegLabel(22.94)).toBe('+22.9°')
    expect(signedDegLabel(-74.2)).toBe('−74.2°')
    expect(signedDegLabel(-0.01)).toBe('0.0°')
  })
})

describe('the crossings table', () => {
  it('reads Re at −180° and the gain margin as −20·log10|Re|', () => {
    // Three equal poles reach −180° at w = tan 60° = √3, where |G| = k / 8.
    const k = 40
    const crossing = traceCrossing(thirdOrderLoop(k, 1000))!
    expect(crossing.freqHz).toBeCloseTo(1000 * Math.sqrt(3), -1)
    expect(crossing.re).toBeCloseTo(-k / 8, 2)
    expect(crossing.gainMarginDb).toBeCloseTo(-20 * Math.log10(k / 8), 2)
  })

  it('reads a stable loop as a positive margin with the crossing inside −1', () => {
    const crossing = traceCrossing(thirdOrderLoop(4, 1000))!
    expect(crossing.re).toBeGreaterThan(-1)
    expect(crossing.gainMarginDb).toBeCloseTo(20 * Math.log10(2), 2)
  })

  it('has no crossing for a curve that never reaches −180°', () => {
    const firstOrder = thirdOrderLoop(4, 1000).map((p) => ({ ...p, phaseDeg: p.phaseDeg / 3 }))
    expect(traceCrossing(firstOrder)).toBeNull()
  })

  it('lists the |G| = 1 points with their phase wrapped into ±180°', () => {
    const k = 8
    const points = unityCrossings(thirdOrderLoop(k, 1000))
    expect(points).toHaveLength(1)
    // |G| = 1 where (1 + w²)^1.5 = 8, i.e. w = √3 — the same frequency as the −180° crossing.
    expect(points[0]!.freqHz).toBeCloseTo(1000 * Math.sqrt(3), -1)
    expect(Math.abs(points[0]!.phaseDeg)).toBeCloseTo(180, 0)
  })
})

describe('the fitted model as drawn', () => {
  it('samples the model across the band, and puts its ticks on the decades inside it', () => {
    const model = { num: [1], den: [1, 1], omegaScale: 2 * Math.PI * 1000 }
    const curve = sampleModel(model, 10, 100e3, 100)
    expect(curve).toHaveLength(101)
    expect(curve[0]!.freqHz).toBeCloseTo(10, 9)
    expect(curve.at(-1)!.freqHz).toBeCloseTo(100e3, 6)
    const corner = curve.reduce((a, b) => (Math.abs(b.freqHz - 1000) < Math.abs(a.freqHz - 1000) ? b : a))
    expect(corner.magDb).toBeCloseTo(-3.01, 1)

    expect(decadeFrequencies(6, 500e3)).toEqual([10, 100, 1000, 10000, 100000])
    expect(decadeFrequencies(10, 100)).toEqual([10, 100])
    expect(sampleModel(model, 0, 10)).toEqual([])
  })

  it('thins ticks that would land on top of one another, first come first kept', () => {
    const items = [0, 5, 30, 33, 70]
    expect(thinByDistance(items, (x) => ({ x, y: 0 }), 24)).toEqual([0, 30, 70])
  })
})

describe('Nichols helpers', () => {
  it('wraps a phase into one turn, lag to the left of 0°', () => {
    expect(nicholsWrapDeg(-180)).toBe(-180)
    expect(nicholsWrapDeg(10)).toBe(-350)
    expect(nicholsWrapDeg(0)).toBe(0)
    expect(nicholsWrapDeg(-360)).toBe(0)
    expect(nicholsWrapDeg(-540)).toBe(-180)
    expect(Object.is(nicholsWrapDeg(-720), -0)).toBe(false)
  })

  it('draws |1+G| = 0.5 as a closed loop from −6.0 to +3.5 dB about the critical point', () => {
    const [loop] = onePlusGContour(0.5)
    expect(loop[0]).toEqual(loop[loop.length - 1])
    const atCentre = loop.filter((p) => Math.abs(p.thetaDeg) < 1e-9).map((p) => p.magDb)
    expect(Math.max(...atCentre)).toBeCloseTo(20 * Math.log10(1.5), 6)
    expect(Math.min(...atCentre)).toBeCloseTo(20 * Math.log10(0.5), 6)
    // Real only within ±30° of the critical phase: cos θ ≥ √(1 − c²).
    const spread = Math.max(...loop.map((p) => Math.abs(p.thetaDeg)))
    expect(spread).toBeCloseTo(30, 6)
  })

  it('draws |1+G| = 1 peaking at +6.02 dB and |1+G| = 2 reaching 0 dB half a turn away', () => {
    const [one] = onePlusGContour(1)
    expect(Math.max(...one.map((p) => p.magDb))).toBeCloseTo(20 * Math.log10(2), 6)
    expect(one[0].thetaDeg).toBe(-90)
    const [two] = onePlusGContour(2)
    expect(two.find((p) => p.thetaDeg === 0)!.magDb).toBeCloseTo(20 * Math.log10(3), 6)
    expect(two[0].magDb).toBeCloseTo(0, 6)
  })

  it('every point of a contour is at the distance it is named for', () => {
    for (const c of [0.5, 1, 2]) {
      for (const line of onePlusGContour(c)) {
        for (const p of line) {
          if (p.magDb <= -100) continue
          const m = Math.pow(10, p.magDb / 20)
          const phi = ((-180 + p.thetaDeg) * Math.PI) / 180
          expect(Math.hypot(1 + m * Math.cos(phi), m * Math.sin(phi))).toBeCloseTo(c, 6)
        }
      }
    }
  })
})

describe('nicholsPhaseTicks', () => {
  it('grids one turn finely, with −180° among the ticks', () => {
    const ticks = nicholsPhaseTicks(-360, 0, 880)
    expect(ticks).toEqual([-360, -315, -270, -225, -180, -135, -90, -45, 0])
    expect(ticks.filter(isCriticalPhase)).toEqual([-180])
  })

  it('past half a turn a step, puts every tick on a critical phase', () => {
    const ticks = nicholsPhaseTicks(-2000, 0, 600)
    expect(ticks.length).toBeGreaterThan(1)
    expect(ticks.every(isCriticalPhase)).toBe(true)
  })

  it('keeps to the label budget however many turns the window holds', () => {
    // 1000 turns, the restored delay of a long processor: never more ticks than the width allows.
    for (const span of [3600, 36_000, 360_000]) {
      const ticks = nicholsPhaseTicks(-span, 0, 600)
      expect(ticks.length).toBeLessThanOrEqual(10)
      expect(ticks.length).toBeGreaterThanOrEqual(2)
      expect(ticks.every(isCriticalPhase)).toBe(true)
    }
  })

  it('draws nothing for an empty window', () => {
    expect(nicholsPhaseTicks(0, 0, 600)).toEqual([])
  })
})

describe('isCriticalPhase', () => {
  it('is −180° and every turn from it, and nothing else', () => {
    expect([-180, 180, -540, 900].every(isCriticalPhase)).toBe(true)
    expect([0, -90, -360, -179].some(isCriticalPhase)).toBe(false)
  })
})
