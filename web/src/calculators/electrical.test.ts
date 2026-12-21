import { describe, expect, it } from 'vitest'
import { boxText, fieldUnitIndex, typedToBase, unitKey } from './spec'
import {
  ohmsLawCalculator,
  ohmsLawRelation,
  qBandwidthCalculator,
  qBandwidthRelation,
  reactanceCalculator,
  resonanceCorners,
  RESISTOR_SLOTS,
  seriesParallelCalculator,
  timeConstantCalculator,
  timeConstantRelation,
  voltageDividerCalculator,
} from './electrical'
import { solveRelation } from './solve/relation'
import { defaultValues, resultLabel } from './spec'

describe("Ohm's law", () => {
  it('works a loudspeaker tap out from volts and ohms', () => {
    // 10 V into 8 Ω: 1.25 A and 12.5 W, which is the figure a power-amp bench reads most often.
    const solution = solveRelation(ohmsLawRelation, { voltageV: 10, resistanceOhms: 8 })
    expect(solution.values.currentA).toBeCloseTo(1.25, 9)
    expect(solution.values.powerW).toBeCloseTo(12.5, 9)
    expect(solution.refusal).toBeNull()
  })

  it('works the voltage out from a wanted power into a known load', () => {
    // 1 W into 8 Ω is 2.828 V, which is the level every sensitivity figure is quoted at.
    const solution = solveRelation(ohmsLawRelation, { powerW: 1, resistanceOhms: 8 })
    expect(solution.values.voltageV).toBeCloseTo(2.8284, 4)
    expect(solution.values.currentA).toBeCloseTo(0.35355, 5)
  })

  it('works a valve’s plate resistance out from its operating point', () => {
    // 250 V at 48 mA is 5.2 kΩ and 12 W on the plate.
    const solution = solveRelation(ohmsLawRelation, { voltageV: 250, currentA: 0.048 })
    expect(solution.values.resistanceOhms).toBeCloseTo(5208.33, 2)
    expect(solution.values.powerW).toBeCloseTo(12, 9)
  })

  it('opens on a power into a load, solving the voltage', () => {
    // The question a bench asks most (2026-12-21): 1 W into 8 ohms is 2.828 V, 9.03 dBV. The
    // voltage box opens empty, or a typed power would have solved for the resistance instead.
    const values = defaultValues(ohmsLawCalculator)
    expect(values.voltageV).toBeNaN()
    const solution = solveRelation(ohmsLawRelation, values)
    expect(solution.refusal).toBeNull()
    expect(solution.values.voltageV).toBeCloseTo(Math.sqrt(8), 9)
    expect(ohmsLawCalculator.evaluate({ ...values, voltageV: solution.values.voltageV! }).dbv).toBeCloseTo(9.03, 2)
  })

  it('shows and takes the voltage in V, mV or dBV, holding it in volts', () => {
    const voltage = ohmsLawCalculator.fields.find((field) => field.id === 'voltageV')!
    expect(voltage.units!.map((unit) => unit.label)).toEqual(['V', 'mV', 'dBV'])
    expect(voltage.min).toBeUndefined()
    expect(voltage.max).toBeUndefined()
    // Solved: four significant figures in whichever unit is chosen.
    expect(boxText(voltage, 0, Math.sqrt(8), true)).toBe('2.828')
    expect(boxText(voltage, 1, Math.sqrt(8), true)).toBe('2828')
    expect(boxText(voltage, 2, Math.sqrt(8), true)).toBe('9.031')
    // Typed in dBV, held in volts, and given back as typed rather than as a float's last digit.
    const held = typedToBase(voltage, 2, 9.03)
    expect(held).toBeCloseTo(10 ** (9.03 / 20), 12)
    expect(boxText(voltage, 2, held, false)).toBe('9.03')
    expect(typedToBase(voltage, 1, 500)).toBeCloseTo(0.5, 12)
    // No volts, no level: an empty box rather than -Infinity.
    expect(boxText(voltage, 2, 0, true)).toBe('')
  })

  it('keeps the chosen unit beside the figures, and reads an unknown one as the first', () => {
    const voltage = ohmsLawCalculator.fields.find((field) => field.id === 'voltageV')!
    expect(unitKey('voltageV')).toBe('voltageV.unit')
    expect(fieldUnitIndex(voltage, { 'voltageV.unit': 2 })).toBe(2)
    expect(fieldUnitIndex(voltage, {})).toBe(0)
    expect(fieldUnitIndex(voltage, { 'voltageV.unit': 7 })).toBe(0)
    // A unit key is no field, so it can never be mistaken for a quantity's figure.
    expect(ohmsLawCalculator.fields.some((field) => field.id === unitKey('voltageV'))).toBe(false)
  })

  it('declares a box for every quantity, all of them clearable', () => {
    const blankable = ohmsLawCalculator.fields.filter((field) => field.blankable).map((field) => field.id)
    expect(blankable.sort()).toEqual(['currentA', 'powerW', 'resistanceOhms', 'voltageV'])
  })

  it('reads the voltage as a level beside the boxes, where there is one', () => {
    expect(ohmsLawCalculator.evaluate({ voltageV: 10, powerW: 12.5 }).dbv).toBeCloseTo(20, 6)
    // No voltage yet, so no level — absent rather than a zero, which would read as one volt.
    expect(ohmsLawCalculator.evaluate({ voltageV: Number.NaN, powerW: Number.NaN }).dbv).toBeNull()
    // The power is a box of its own, so it is deliberately not repeated as a reading beside them.
    expect(ohmsLawCalculator.results.map((result) => result.id)).toEqual(['dbv'])
  })
})

describe('resistors together', () => {
  const combine = (ohms: (number | undefined)[], modeIndex: number) => {
    const values: Record<string, number> = { modeIndex }
    for (let i = 0; i < RESISTOR_SLOTS; i += 1) values[`r${i + 1}Ohms`] = ohms[i] ?? Number.NaN
    return seriesParallelCalculator.evaluate(values)
  }

  it('puts two eight-ohm drivers at four in parallel and sixteen in series', () => {
    expect(combine([8, 8], 1).equivalentOhms).toBeCloseTo(4, 9)
    expect(combine([8, 8], 0).equivalentOhms).toBeCloseTo(16, 9)
  })

  it('handles unequal resistances, which is where the formula earns itself', () => {
    // 100 k across 10 k is 9.09 k, not 55 k: the intuition people reach for is the series one.
    expect(combine([100000, 10000], 1).equivalentOhms).toBeCloseTo(9090.909, 3)
  })

  it('leaves an empty box out rather than shorting the whole thing', () => {
    expect(combine([8, undefined, undefined], 1).equivalentOhms).toBeCloseTo(8, 9)
    expect(combine([8, undefined, undefined], 1).counted).toBe(1)
  })

  it('refuses an empty card', () => {
    const values: Record<string, number> = { modeIndex: 1 }
    for (let i = 0; i < RESISTOR_SLOTS; i += 1) values[`r${i + 1}Ohms`] = Number.NaN
    expect(seriesParallelCalculator.refusal!(values)).toContain('at least one')
  })

  /**
   * The contrast the card is read for: the same set wired the other way. Which <em>is</em> the other
   * way follows the mode, so the two modes answer each other's primary figure — a swap, never
   * one wiring named twice.
   */
  it('answers the other wiring, whichever one is selected', () => {
    const parallel = combine([8, 8], 1)
    const series = combine([8, 8], 0)
    expect(parallel.equivalentOhms).toBeCloseTo(4, 9)
    expect(parallel.alternativeOhms).toBeCloseTo(16, 9)
    expect(series.equivalentOhms).toBeCloseTo(16, 9)
    expect(series.alternativeOhms).toBeCloseTo(4, 9)
  })

  it('names the wiring it is not, so the row cannot contradict the figure', () => {
    const row = seriesParallelCalculator.results.find((result) => result.id === 'alternativeOhms')!
    expect(resultLabel(row, { modeIndex: 1 })).toBe('If in series instead')
    expect(resultLabel(row, { modeIndex: 0 })).toBe('If in parallel instead')
  })

  it('has no alternative to offer for an empty card', () => {
    expect(combine([], 1).alternativeOhms).toBeNull()
  })
})

describe('the voltage divider', () => {
  it('divides ten volts by ten through a 9 k and a 1 k', () => {
    const outputs = voltageDividerCalculator.evaluate({
      inputV: 10,
      seriesOhms: 9000,
      shuntOhms: 1000,
      loadOhms: Number.NaN,
    })
    expect(outputs.unloadedV).toBeCloseTo(1, 9)
    expect(outputs.outputV).toBeCloseTo(1, 9)
    expect(outputs.attenuationDb).toBeCloseTo(-20, 6)
    expect(outputs.outputOhms).toBeCloseTo(900, 6)
    // Nothing is connected, so there is no loading loss to report.
    expect(outputs.loadingLossDb).toBeNull()
  })

  /**
   * The whole point of the card: the load sits in parallel with the shunt resistor, so a divider
   * feeding something comparable to its own impedance is several decibels down on its design.
   */
  it('reports what a load costs, which is the thing that catches people', () => {
    const outputs = voltageDividerCalculator.evaluate({
      inputV: 10,
      seriesOhms: 9000,
      shuntOhms: 1000,
      loadOhms: 1000,
    })
    expect(outputs.outputV).toBeCloseTo(0.526316, 6)
    expect(outputs.unloadedV).toBeCloseTo(1, 9)
    expect(outputs.loadingLossDb).toBeCloseTo(-5.575, 3)
  })

  it('is barely touched by a load far above its own output impedance', () => {
    const outputs = voltageDividerCalculator.evaluate({
      inputV: 10,
      seriesOhms: 9000,
      shuntOhms: 1000,
      loadOhms: 1e6,
    })
    expect(outputs.loadingLossDb!).toBeGreaterThan(-0.01)
  })

  it('refuses two zero resistances, which is a piece of wire', () => {
    const values = { inputV: 10, seriesOhms: 0, shuntOhms: 0, loadOhms: Number.NaN }
    expect(voltageDividerCalculator.refusal!(values)).toContain('piece of wire')
    expect(voltageDividerCalculator.evaluate(values).outputV).toBeNull()
  })
})

describe('reactance and impedance', () => {
  it('gives a microfarad 159 ohms at a kilohertz, at minus ninety degrees', () => {
    const outputs = reactanceCalculator.evaluate({
      freqHz: 1000,
      capacitanceUf: 1,
      inductanceMh: Number.NaN,
      resistanceOhms: 0,
    })
    expect(outputs.xcOhms).toBeCloseTo(159.155, 3)
    expect(outputs.magnitudeOhms).toBeCloseTo(159.155, 3)
    expect(outputs.phaseDeg).toBeCloseTo(-90, 6)
    expect(outputs.xlOhms).toBeNull()
  })

  it('gives a millihenry 6.28 ohms at a kilohertz, at plus ninety', () => {
    const outputs = reactanceCalculator.evaluate({
      freqHz: 1000,
      capacitanceUf: Number.NaN,
      inductanceMh: 1,
      resistanceOhms: 0,
    })
    expect(outputs.xlOhms).toBeCloseTo(6.2832, 4)
    expect(outputs.phaseDeg).toBeCloseTo(90, 6)
  })

  it('finds the series resonance where the two cancel', () => {
    const outputs = reactanceCalculator.evaluate({
      freqHz: 1000,
      capacitanceUf: 1,
      inductanceMh: 1,
      resistanceOhms: 1,
    })
    // 1 mH with 1 uF resonates at 5.033 kHz, where the impedance falls to the series resistance.
    expect(outputs.resonanceHz).toBeCloseTo(5032.92, 2)
    const atResonance = reactanceCalculator.evaluate({
      freqHz: 5032.921,
      capacitanceUf: 1,
      inductanceMh: 1,
      resistanceOhms: 1,
    })
    expect(atResonance.magnitudeOhms).toBeCloseTo(1, 3)
    expect(atResonance.phaseDeg).toBeCloseTo(0, 2)
  })

  /**
   * A blank or zero capacitor means no capacitor rather than one of no value - the other reading
   * would make the commonest case (a coupling capacitor on its own) refuse.
   */
  it('reads an empty component box as no component at all', () => {
    const bare = {
      freqHz: 1000,
      capacitanceUf: Number.NaN,
      inductanceMh: Number.NaN,
      resistanceOhms: 8,
    }
    const outputs = reactanceCalculator.evaluate(bare)
    expect(outputs.magnitudeOhms).toBeCloseTo(8, 9)
    expect(outputs.phaseDeg).toBeCloseTo(0, 9)
    expect(reactanceCalculator.note!(bare)).toContain('series resistance')
  })
})

describe('the time constant', () => {
  it('corners a 100 k and a 0.1 uF coupling network at 15.9 Hz', () => {
    const solution = solveRelation(timeConstantRelation, { resistanceOhms: 100000, capacitanceUf: 0.1 })
    expect(solution.values.cornerHz).toBeCloseTo(15.9155, 4)
    const outputs = timeConstantCalculator.evaluate({
      resistanceOhms: 100000,
      capacitanceUf: 0.1,
      cornerHz: 15.9155,
    })
    expect(outputs.tauS).toBeCloseTo(0.01, 9)
    // 2.2 RC, which is ln(9) of a single pole.
    expect(outputs.riseTimeS).toBeCloseTo(0.021972, 6)
  })

  it('works the capacitor out from a wanted corner, which is how one is chosen', () => {
    const solution = solveRelation(timeConstantRelation, { resistanceOhms: 220000, cornerHz: 10 })
    expect(solution.values.capacitanceUf).toBeCloseTo(0.07234, 5)
  })

  /**
   * In henries, not millihenries: an audio corner on an ordinary resistance wants whole henries, and
   * at three decimals of a millihenry a thousand henries was written as "1000000.000 mH".
   */
  it('gives the inductance that would corner at the same place, in henries', () => {
    const outputs = timeConstantCalculator.evaluate({
      resistanceOhms: 8,
      capacitanceUf: Number.NaN,
      cornerHz: 2000,
    })
    expect(outputs.inductanceH).toBeCloseTo(0.6366e-3, 7)

    // 100 kΩ cornering at 15.9 Hz — the calculator's own default — is a thousand henries,
    // which is the case the unit was wrong for.
    const audio = timeConstantCalculator.evaluate({
      resistanceOhms: 100000,
      capacitanceUf: Number.NaN,
      cornerHz: 1 / (2 * Math.PI * 0.01),
    })
    expect(audio.inductanceH).toBeCloseTo(1000, 6)
  })
})

describe('Q and bandwidth', () => {
  it('occupies 500 Hz at a kilohertz with a Q of two', () => {
    expect(solveRelation(qBandwidthRelation, { centreHz: 1000, q: 2 }).values.bandwidthHz).toBeCloseTo(500, 9)
    expect(solveRelation(qBandwidthRelation, { centreHz: 1000, bandwidthHz: 500 }).values.q).toBeCloseTo(2, 9)
  })

  /**
   * The corners are NOT f0 +/- BW/2, which is the arithmetic everybody does in their head: a
   * resonance is symmetric in log frequency, so the centre is the geometric mean of the corners.
   */
  it('puts the corners symmetrically in log frequency, not in hertz', () => {
    const { lowerHz, upperHz } = resonanceCorners(1000, 2)
    expect(lowerHz).toBeCloseTo(780.776, 3)
    expect(upperHz).toBeCloseTo(1280.776, 3)
    // Their difference is the bandwidth, and their geometric mean is the centre.
    expect(upperHz - lowerHz).toBeCloseTo(500, 6)
    expect(Math.sqrt(lowerHz * upperHz)).toBeCloseTo(1000, 6)
    // The naive f0 +/- BW/2 would have said 750 and 1250, which is 30 Hz out at this Q.
    expect(Math.abs(lowerHz - 750)).toBeGreaterThan(25)
  })

  it('keeps the geometric mean at the centre even at low Q', () => {
    const { lowerHz, upperHz } = resonanceCorners(1000, 0.707)
    expect(Math.sqrt(lowerHz * upperHz)).toBeCloseTo(1000, 6)
    expect(lowerHz).toBeGreaterThan(0)
  })

  it('reports the bandwidth in octaves, which is how a filter is usually set', () => {
    const outputs = qBandwidthCalculator.evaluate({ centreHz: 1000, q: 2, bandwidthHz: 500 })
    expect(outputs.octaves).toBeCloseTo(0.71404, 4)
    expect(outputs.dampingRatio).toBeCloseTo(0.25, 9)
  })
})
