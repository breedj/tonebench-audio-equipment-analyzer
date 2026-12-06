import { describe, expect, it } from 'vitest'
import { formatTransferFunction, renderTransferFunction } from './transferFunctionText'
import { denormalise, zpkOf } from './transferFunction'
import { evaluateModel, fitRational, type FitResult, type MeasuredBand } from './rationalFit'
import { cDiv, cMul, cSub, cx, polyEval, type Cx } from './poly'
import type { ComplexPoint } from './complexPlane'

/**
 * The two exports added with the 2026-12-06 Copy as menu — MATLAB as `zpk`, and an LTspice Laplace
 * expression — checked the only way an export can be: by parsing the text back and evaluating it
 * against the fit it claims to be. A plausible-looking paste that is the transfer function of
 * something else is the failure this guards; neither tool would complain about it.
 */

function logGrid(fromHz: number, toHz: number, count: number): number[] {
  const ratio = Math.log(toHz / fromHz)
  return Array.from({ length: count }, (_, i) => fromHz * Math.exp((ratio * i) / (count - 1)))
}

function sample(h: (f: number) => Cx, freqs: number[]): ComplexPoint[] {
  return freqs.map((freqHz) => {
    const v = h(freqHz)
    return { freqHz, re: v.re, im: v.im, magDb: 20 * Math.log10(Math.hypot(v.re, v.im)), phaseDeg: 0 }
  })
}

const GRID = logGrid(20, 20000, 80)
const BAND: MeasuredBand = { lowHz: GRID[0]!, highHz: GRID[GRID.length - 1]! }

const onePole = (corner: number, gain = 1) => (f: number) => {
  const x = f / corner
  const d = 1 + x * x
  return cx(gain / d, (gain * -x) / d)
}
const twoPole = (f0: number, q: number) => (f: number) => {
  const x = f / f0
  const re = 1 - x * x
  const im = x / q
  const d = re * re + im * im
  return cx(re / d, -im / d)
}
const highPass = (corner: number) => (f: number) => {
  const x = f / corner
  const d = 1 + x * x
  return cx((x * x) / d, x / d)
}
/**
 * A finite-depth notch: a lightly damped zero pair over a pole pair — the fixture with complex
 * zeros. Not a true notch, whose zeros sit on the jω axis and so come back from the fitter at ±ε
 * real part, i.e. flagged right-half-plane half the time by round-off.
 */
const notch = (f0: number, q: number) => (f: number) => {
  const x = f / f0
  const n = cx(1 - x * x, x / (4 * q))
  const d = cx(1 - x * x, x / q)
  return cDiv(n, d)
}

function fitOf(h: (f: number) => Cx, zeros: number, poles: number): FitResult {
  const fit = fitRational(sample(h, GRID), zeros, poles)
  expect(fit).not.toBeNull()
  return fit!
}

const FIXTURES = () => [
  { name: 'one real pole', fit: fitOf(onePole(2000), 0, 1) },
  { name: 'a Q = 4 pair', fit: fitOf(twoPole(1000, 4), 0, 2) },
  { name: 'an inverting stage', fit: fitOf(onePole(2000, -4), 0, 1) },
  { name: 'a high pass', fit: fitOf(highPass(100), 1, 1) },
  { name: 'a notch', fit: fitOf(notch(800, 4), 2, 2) },
]

function relativeError(a: Cx, b: Cx): number {
  return Math.hypot(a.re - b.re, a.im - b.im) / Math.max(1e-30, Math.hypot(b.re, b.im))
}

describe('zpkOf', () => {
  it('rebuilds the fitted model across the band', () => {
    for (const { name, fit } of FIXTURES()) {
      const { zeros, poles, k } = zpkOf(fit)
      for (const f of logGrid(20, 20000, 13)) {
        const s = cx(0, 2 * Math.PI * f)
        let h = cx(k)
        for (const z of zeros) h = cMul(h, cSub(s, z))
        for (const p of poles) h = cDiv(h, cSub(s, p))
        expect(relativeError(h, evaluateModel(fit.model, f)), `${name} at ${f} Hz`).toBeLessThan(1e-6)
      }
    }
  })
})

describe('MATLAB / Octave', () => {
  function parseComplex(text: string): Cx {
    const m = /^([-+]?[\d.]+(?:e[-+]?\d+)?)(?:([-+])([\d.]+(?:e[-+]?\d+)?)i)?$/.exec(text.trim())
    expect(m, text).not.toBeNull()
    const re = Number(m![1])
    const im = m![3] ? Number(m![3]) * (m![2] === '-' ? -1 : 1) : 0
    return cx(re, im)
  }

  function parse(text: string): { z: Cx[]; p: Cx[]; k: number } {
    const list = (name: string): Cx[] => {
      const body = new RegExp(`^${name} = \\[(.*)\\];$`, 'm').exec(text)![1]!
      return body.trim() === '' ? [] : body.split(';').map(parseComplex)
    }
    return { z: list('z'), p: list('p'), k: Number(/^k = (.*);$/m.exec(text)![1]) }
  }

  it('is a zpk call whose roots and gain reproduce the fit exactly', () => {
    for (const { name, fit } of FIXTURES()) {
      const text = formatTransferFunction(fit, BAND, 'Matlab')
      expect(text, name).toContain('H = zpk(z, p, k);')
      expect(text, name).toMatch(/rad\/s/)
      const { z, p, k } = parse(text)
      const expected = zpkOf(fit)
      // Shortest round-tripping numbers, so exact equality rather than a tolerance.
      expect(k, name).toBe(expected.k)
      expect(z, name).toEqual(expected.zeros)
      expect(p, name).toEqual(expected.poles)
    }
  })
})

describe('LTspice', () => {
  /** The expression is plain arithmetic in s, so at a real s it is valid JavaScript as written. */
  function evaluateAt(text: string, s: number): number {
    const expr = /^Laplace=(.*)$/m.exec(text)![1]!
    expect(expr).not.toMatch(/\^|\*\*/)
    expect(expr).toMatch(/^[0-9eE.+\-*/()s]+$/)
    return new Function('s', `return ${expr}`)(s) as number
  }

  it('evaluates to the same transfer function as the coefficient arrays', () => {
    for (const { name, fit } of FIXTURES()) {
      const text = formatTransferFunction(fit, BAND, 'Ltspice')
      const coefficients = denormalise(fit.model)
      for (const sigma of [2 * Math.PI * 50, 2 * Math.PI * 3000]) {
        const want = cDiv(polyEval(coefficients.num, cx(sigma)), polyEval(coefficients.den, cx(sigma))).re
        const got = evaluateAt(text, sigma)
        expect(Math.abs(got - want) / Math.abs(want), name).toBeLessThan(1e-9)
      }
    }
  })

  it('balances its parentheses', () => {
    for (const { name, fit } of FIXTURES()) {
      const expr = /^Laplace=(.*)$/m.exec(formatTransferFunction(fit, BAND, 'Ltspice'))![1]!
      let depth = 0
      for (const ch of expr) {
        if (ch === '(') depth++
        if (ch === ')') depth--
        expect(depth, name).toBeGreaterThanOrEqual(0)
      }
      expect(depth, name).toBe(0)
    }
  })
})

describe('factor tones', () => {
  it('colours a pole in the band as a pole and the same pole outside it as out of band', () => {
    const fit = fitOf(twoPole(1000, 4), 0, 2)
    expect(renderTransferFunction(fit, BAND).denominator.map((f) => f.tone)).toEqual(['pole'])
    expect(renderTransferFunction(fit, { lowHz: 2000, highHz: 20000 }).denominator.map((f) => f.tone)).toEqual(['out'])
  })

  it('colours the zeros of a notch as zeros', () => {
    const rendered = renderTransferFunction(fitOf(notch(800, 4), 2, 2), BAND)
    expect(rendered.numerator.map((f) => f.tone)).toEqual(['zero'])
  })

  it('lets a right-half-plane root win over being in band', () => {
    // The wrong phase sign on a one-pole, which the fit reports as a right-half-plane root.
    const fit = fitOf((f) => {
      const x = f / 2000
      const d = 1 + x * x
      return cx(1 / d, x / d)
    }, 0, 1)
    expect(renderTransferFunction(fit, BAND).denominator.map((f) => f.tone)).toEqual(['rhp'])
  })
})
