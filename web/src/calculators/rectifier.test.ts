import { describe, expect, it } from 'vitest'
import { rectifierFigure } from './figures/rectifierFigures'
import { HAMMOND_FACTORS, rectifierCalculator, rectifierFactors } from './rectifier'
import { defaultValues, resultLabel } from './spec'

function run(overrides: Record<string, number>) {
  const values = { ...defaultValues(rectifierCalculator), ...overrides }
  return { values, outputs: rectifierCalculator.evaluate(values) }
}

/** The eight circuits as Hammond prints them: rectifier, filter, V avg, V peak, I. */
const GUIDE: readonly [number, number, number, number | null, number][] = [
  [0, 0, 0.45, null, 0.64],
  [0, 1, 0.9, 1.41, 0.28],
  [1, 0, 0.45, null, 1.27],
  [1, 1, 0.45, 0.71, 1.0],
  [1, 2, 0.45, 0.45, 1.54],
  [2, 0, 0.9, null, 0.9],
  [2, 1, 0.9, 1.41, 0.62],
  [2, 2, 0.9, 0.9, 0.94],
]

describe('the rectifier table', () => {
  it('is Hammond’s eight circuits and nothing else', () => {
    let count = 0
    for (const row of HAMMOND_FACTORS) for (const cell of row) if (cell) count += 1
    expect(count).toBe(GUIDE.length)
    for (const [rectifierIndex, filterIndex, avg, peak, current] of GUIDE) {
      expect(rectifierFactors({ rectifierIndex, filterIndex }), `${rectifierIndex}/${filterIndex}`).toEqual({ avg, peak, current })
    }
  })

  it('refuses a half-wave choke-input supply, which the guide does not have', () => {
    expect(rectifierCalculator.refusal!({ ...defaultValues(rectifierCalculator), rectifierIndex: 0, filterIndex: 2 })).toMatch(/choke/)
    expect(rectifierCalculator.refusal!(defaultValues(rectifierCalculator))).toBeNull()
  })
})

describe('working from the transformer', () => {
  it('turns a 300 V, 200 mA secondary into a bridge capacitor-input supply', () => {
    const { outputs } = run({})
    expect(outputs.dcAvgV).toBeCloseTo(270, 9)
    expect(outputs.dcPeakV).toBeCloseTo(423, 9)
    expect(outputs.dcA).toBeCloseTo(124, 9)
    expect(outputs.pivV).toBeCloseTo(420, 9)
    expect(outputs.diodeAvgMa).toBeCloseTo(62, 9)
    expect(outputs.diodeRatingMa).toBeCloseTo(248, 9)
    expect(outputs.capacitorV).toBeCloseTo(300 * Math.SQRT2, 9)
    expect(outputs.rippleMa).toBeCloseTo(372, 9)
    expect(outputs.va).toBeCloseTo(60, 9)
  })

  it('reads a centre-tapped secondary as the whole winding, so the capacitor sees half of it', () => {
    // 350-0-350 is 700 V end to end: 0.71 of it is the peak of one half, 495 V.
    const { outputs } = run({ rectifierIndex: 1, secondaryVac: 700 })
    expect(outputs.dcPeakV).toBeCloseTo(497, 9)
    expect(outputs.capacitorV).toBeCloseTo(350 * Math.SQRT2, 9)
    expect(outputs.pivV).toBeCloseTo(980, 9)
  })

  it('takes a half wave’s diode current as the whole DC current and its reverse voltage at 2.8', () => {
    const { outputs } = run({ rectifierIndex: 0, filterIndex: 1 })
    expect(outputs.diodeAvgMa).toBeCloseTo(outputs.dcA as number, 9)
    expect(outputs.pivV).toBeCloseTo(840, 9)
  })
})

describe('working back from the DC wanted', () => {
  it('brackets the secondary between the loaded and the unloaded figure', () => {
    const { values, outputs } = run({ startIndex: 1, dcV: 400, dcMa: 150 })
    // Bridge, capacitor input: 400 / 0.90 and 400 / 1.41.
    expect(outputs.secondaryV).toBeCloseTo(444.44, 2)
    expect(outputs.secondaryForPeakV).toBeCloseTo(283.69, 2)
    expect(outputs.secondaryA).toBeCloseTo(150 / 0.62, 6)
    expect(resultLabel(rectifierCalculator.results.find((r) => r.id === 'secondaryV')!, values)).toBe(
      'Secondary, if this is the loaded DC',
    )
  })

  it('gives one secondary where the guide gives one DC figure', () => {
    const { values, outputs } = run({ startIndex: 1, filterIndex: 2, dcV: 400, dcMa: 150 })
    expect(outputs.secondaryV).toBeCloseTo(444.44, 2)
    const peak = rectifierCalculator.results.find((r) => r.id === 'secondaryForPeakV')!
    expect(peak.shownWhen!(values)).toBe(false)
  })
})

describe('the rectifier figure', () => {
  it('writes the secondary and the DC side from the outputs, whichever end was typed', () => {
    const forward = rectifierFigure(run({}))
    expect(forward.secondary).toBe('300.0 V')
    expect(forward.dc).toBe('270.0 V')
    expect(forward.current).toBe('124.0 mA')
    const back = rectifierFigure(run({ startIndex: 1, dcV: 400, dcMa: 150 }))
    expect(back.dc).toBe('400.0 V')
    expect(back.current).toBe('150.0 mA')
  })

  it('leaves the filter undrawn for the pairing the guide does not have', () => {
    expect(rectifierFigure(run({ rectifierIndex: 0, filterIndex: 2 })).missing).toBe(true)
  })
})
