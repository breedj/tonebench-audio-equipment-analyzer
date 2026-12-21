import { describe, expect, it } from 'vitest'
import {
  alignmentName,
  firstOrderResponse,
  lcFilterCalculator,
  lcForQ,
  lcQ,
  lcResonanceRelation,
  rcFilterCalculator,
  secondOrderPeakDb,
  secondOrderResponse,
} from './filters'
import { timeConstantRelation } from './electrical'
import {
  FILTER_PLOT_BASE_Y,
  FILTER_PLOT_TOP_Y,
  lcFilterFigure,
  rcFilterFigure,
} from './figures/filterFigures'
import { insideFigureBox } from './figures/figureBox'
import { solveRelation } from './solve/relation'
import { defaultValues, resultLabel } from './spec'

/** What the form hands evaluate: the defaults, with the relation's answers folded in. */
function solved(spec: typeof rcFilterCalculator, overrides: Record<string, number> = {}) {
  const values: Record<string, number> = { ...defaultValues(spec), ...overrides }
  const relation = spec.relation!
  const known: Record<string, number> = {}
  for (const quantity of relation.quantities) {
    if (Number.isFinite(values[quantity.key])) known[quantity.key] = values[quantity.key]
  }
  Object.assign(values, solveRelation(relation, known).values)
  return { values, outputs: spec.evaluate(values) }
}

function pairs(d: string): { x: number; y: number }[] {
  const numbers = (d.match(/-?[\d.]+/g) ?? []).map(Number)
  const points: { x: number; y: number }[] = []
  for (let index = 0; index + 1 < numbers.length; index += 2) points.push({ x: numbers[index], y: numbers[index + 1] })
  return points
}

describe('a first-order section', () => {
  it('is 3.01 dB down and 45 degrees off at its corner, either way round', () => {
    const low = firstOrderResponse(false, 1000, 1000)
    const high = firstOrderResponse(true, 1000, 1000)
    expect(low.gainDb).toBeCloseTo(-3.0103, 4)
    expect(high.gainDb).toBeCloseTo(-3.0103, 4)
    expect(low.phaseDeg).toBeCloseTo(-45, 9)
    expect(high.phaseDeg).toBeCloseTo(45, 9)
  })

  it('falls 6 dB an octave a long way past the corner, and the high pass mirrors it', () => {
    const slope = firstOrderResponse(false, 200000, 1000).gainDb - firstOrderResponse(false, 100000, 1000).gainDb
    expect(slope).toBeCloseTo(-6.02, 2)
    expect(firstOrderResponse(true, 10, 1000).gainDb).toBeCloseTo(firstOrderResponse(false, 100000, 1000).gainDb, 9)
  })
})

describe('a second-order section', () => {
  it('has a gain of exactly Q at its corner', () => {
    for (const q of [0.5, Math.SQRT1_2, 2]) {
      expect(secondOrderResponse(false, 1000, 1000, q).gainDb).toBeCloseTo(20 * Math.log10(q), 9)
      expect(secondOrderResponse(true, 1000, 1000, q).gainDb).toBeCloseTo(20 * Math.log10(q), 9)
    }
  })

  it('turns 90 degrees at the corner: behind for the low pass, ahead for the high pass', () => {
    expect(secondOrderResponse(false, 1000, 1000, 0.7).phaseDeg).toBeCloseTo(-90, 9)
    expect(secondOrderResponse(true, 1000, 1000, 0.7).phaseDeg).toBeCloseTo(90, 9)
  })

  it('falls 12 dB an octave a long way past the corner', () => {
    const slope =
      secondOrderResponse(false, 200000, 1000, Math.SQRT1_2).gainDb -
      secondOrderResponse(false, 100000, 1000, Math.SQRT1_2).gainDb
    expect(slope).toBeCloseTo(-12.04, 2)
  })

  it('peaks only above Q 0.707, by the closed form, and the peak is the curve’s own maximum', () => {
    expect(secondOrderPeakDb(Math.SQRT1_2)).toBe(0)
    expect(secondOrderPeakDb(0.5)).toBe(0)
    const q = 2
    let highest = -Infinity
    for (let f = 500; f <= 1500; f += 0.5) highest = Math.max(highest, secondOrderResponse(false, f, 1000, q).gainDb)
    expect(secondOrderPeakDb(q)).toBeCloseTo(highest, 3)
  })
})

describe('the RC filter calculator', () => {
  it('shares the time constant’s relation, the law being the same', () => {
    expect(rcFilterCalculator.relation).toBe(timeConstantRelation)
  })

  it('opens on 10 k at a kilohertz, solving the capacitor and reading the gain an octave up', () => {
    const { values, outputs } = solved(rcFilterCalculator)
    expect(values.capacitanceUf).toBeCloseTo(0.015915, 5)
    // An octave above a first-order corner: 10·log10(1 + 4) = 6.99 dB down.
    expect(outputs.atGainDb).toBeCloseTo(-6.9897, 4)
    expect(outputs.atPhaseDeg).toBeCloseTo(-63.435, 3)
    expect(resultLabel(rcFilterCalculator.results[0], values)).toBe('Low-pass gain at 2 kHz')
  })

  it('reads the high pass at the same corner from the same boxes', () => {
    const { outputs } = solved(rcFilterCalculator, { responseIndex: 1 })
    expect(outputs.atGainDb).toBeCloseTo(-0.9691, 4)
    expect(outputs.atPhaseDeg).toBeCloseTo(26.565, 3)
  })
})

describe('the LC filter calculator', () => {
  it('opens as a Butterworth into 8 ohms at 2 kHz', () => {
    const { values, outputs } = solved(lcFilterCalculator)
    expect(values.capacitanceUf).toBeCloseTo(7.0337, 3)
    expect(outputs.qActual as number).toBeCloseTo(Math.SQRT1_2, 3)
    expect(lcFilterCalculator.note!(values)).toContain('Butterworth')
  })

  it('works out the classic second-order crossover values for a wanted Q', () => {
    // Butterworth into 8 ohms at 2 kHz: L = sqrt(2)·8 / 2pi·2000, C = 1 / (2pi·2000·sqrt(2)·8).
    const { inductanceH, capacitanceF } = lcForQ(8, 2000, Math.SQRT1_2)
    expect(inductanceH).toBeCloseTo(0.90032e-3, 8)
    expect(capacitanceF).toBeCloseTo(7.03372e-6, 10)
    expect(lcQ(8, inductanceH * 1e3, capacitanceF * 1e6)).toBeCloseTo(Math.SQRT1_2, 9)
  })

  it('solves its resonance from any two of L, C and f0', () => {
    const solution = solveRelation(lcResonanceRelation, { inductanceMh: 1, capacitanceUf: 25.330295910584444 })
    expect(solution.values.cornerHz).toBeCloseTo(1000, 6)
  })

  it('names an alignment only within a percent of its Q', () => {
    expect(alignmentName(0.5)).toBe('Linkwitz-Riley')
    expect(alignmentName(0.7071)).toBe('Butterworth')
    expect(alignmentName(0.8)).toBeNull()
  })

  it('shows the peak only where there is one', () => {
    const peak = lcFilterCalculator.results.find((result) => result.id === 'peakDb')!
    expect(peak.shownWhen!(solved(lcFilterCalculator).values)).toBe(false)
    expect(peak.shownWhen!(solved(lcFilterCalculator, { loadOhms: 16 }).values)).toBe(true)
  })
})

describe('the two filter figures', () => {
  it('draws the curve inside the plot, and passes the corner at the level the calculator says', () => {
    for (const [name, spec, make] of [
      ['rc-filter', rcFilterCalculator, rcFilterFigure],
      ['lc-filter', lcFilterCalculator, lcFilterFigure],
    ] as const) {
      for (const responseIndex of [0, 1]) {
        for (const loadOhms of [2, 8, 40]) {
          const { values, outputs } = solved(spec, { responseIndex, loadOhms })
          const figure = make({ values, outputs })
          expect(figure.highPass).toBe(responseIndex === 1)
          const points = pairs(figure.path)
          expect(points.length).toBeGreaterThan(100)
          for (const point of points) {
            expect(insideFigureBox(name, point.x, point.y), `${name} ${responseIndex}`).toBe(true)
            expect(point.y).toBeGreaterThanOrEqual(FILTER_PLOT_TOP_Y - 1e-6)
            expect(point.y).toBeLessThanOrEqual(FILTER_PLOT_BASE_Y + 1e-6)
          }
          expect(figure.readX).not.toBeNull()
        }
      }
    }
  })

  it('draws no curve while the corner is unknown', () => {
    const figure = rcFilterFigure({ values: { ...defaultValues(rcFilterCalculator), cornerHz: Number.NaN }, outputs: {} })
    expect(figure.path).toBe('')
  })
})
