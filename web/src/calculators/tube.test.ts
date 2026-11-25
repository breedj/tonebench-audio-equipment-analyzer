import { describe, expect, it } from 'vitest'
import { solveRelation } from './solve/relation'
import {
  cathodeBiasCalculator,
  filamentCalculator,
  plateDissipationCalculator,
  psuRippleCalculator,
  transformerCalculator,
  transformerRelation,
} from './tube'

describe('the output transformer', () => {
  /**
   * The squaring is the whole card: halving the speaker impedance halves the load the valves see,
   * which is why a speaker swap matters so much more than it looks like it should.
   */
  it('reflects impedance by the square of the turns ratio', () => {
    const solution = solveRelation(transformerRelation, { turnsRatio: 25, secondaryOhms: 8 })
    expect(solution.values.primaryOhms).toBeCloseTo(5000, 6)
  })

  it('works the ratio out from the two impedances', () => {
    const solution = solveRelation(transformerRelation, { primaryOhms: 5000, secondaryOhms: 8 })
    expect(solution.values.turnsRatio).toBeCloseTo(25, 9)
  })

  it('says what a different speaker does to the load the valves see', () => {
    const outputs = transformerCalculator.evaluate({
      turnsRatio: 25,
      primaryOhms: 5000,
      secondaryOhms: 8,
    })
    expect(outputs.withEightOhms).toBeCloseTo(5000, 6)
    // Half the speaker impedance is half the load; twice it is twice.
    expect(outputs.withFourOhms).toBeCloseTo(2500, 6)
    expect(outputs.withSixteenOhms).toBeCloseTo(10000, 6)
  })

  it('answers nothing until there is a ratio to answer with', () => {
    const outputs = transformerCalculator.evaluate({
      turnsRatio: Number.NaN,
      primaryOhms: 5000,
      secondaryOhms: Number.NaN,
    })
    expect(outputs.withEightOhms).toBeNull()
  })
})

describe('plate dissipation', () => {
  it('is plate volts times plate current', () => {
    const outputs = plateDissipationCalculator.evaluate({
      plateV: 250,
      plateMa: 48,
      maxPlateW: 12,
      screenMa: Number.NaN,
    })
    expect(outputs.plateW).toBeCloseTo(12, 9)
    expect(outputs.percentOfMax).toBeCloseTo(100, 6)
  })

  it('counts the screen toward the cathode current but not the plate dissipation', () => {
    const outputs = plateDissipationCalculator.evaluate({
      plateV: 250,
      plateMa: 48,
      maxPlateW: 12,
      screenMa: 5,
    })
    expect(outputs.plateW).toBeCloseTo(12, 9)
    expect(outputs.cathodeMa).toBeCloseTo(53, 9)
    expect(outputs.screenW).toBeCloseTo(1.25, 9)
  })

  it('warns at the rating and past it, and says it is a design figure otherwise', () => {
    const at = (plateMa: number) =>
      plateDissipationCalculator.note!({ plateV: 250, plateMa, maxPlateW: 12, screenMa: Number.NaN })
    expect(at(60)).toContain('run red')
    expect(at(45)).toContain('ninety per cent')
    expect(at(20)).toContain('meter reading')
  })
})

describe('cathode bias', () => {
  /**
   * The cathode current is plate plus screen, and leaving the screen out biases the valve hotter
   * than intended - which is the mistake this card exists to prevent.
   */
  it('sizes the resistor from the cathode current, screen included', () => {
    const withScreen = cathodeBiasCalculator.evaluate({
      biasV: 12,
      plateMa: 48,
      screenMa: 5,
      bypassUf: 100,
    })
    const withoutScreen = cathodeBiasCalculator.evaluate({
      biasV: 12,
      plateMa: 48,
      screenMa: 0,
      bypassUf: 100,
    })
    expect(withScreen.cathodeOhms).toBeCloseTo(226.415, 3)
    expect(withoutScreen.cathodeOhms).toBeCloseTo(250, 6)
    // Leaving the screen out picks a resistor 10 % too high, which biases the valve cold.
    expect((withoutScreen.cathodeOhms as number) / (withScreen.cathodeOhms as number)).toBeCloseTo(1.104, 3)
  })

  it('rates the resistor at twice what it dissipates', () => {
    const outputs = cathodeBiasCalculator.evaluate({ biasV: 12, plateMa: 48, screenMa: 5, bypassUf: 100 })
    expect(outputs.cathodeW).toBeCloseTo(0.636, 3)
    expect(outputs.ratedW).toBeCloseTo(1.272, 3)
  })

  it('corners the bypass capacitor against the resistor it is across', () => {
    const outputs = cathodeBiasCalculator.evaluate({ biasV: 12, plateMa: 48, screenMa: 5, bypassUf: 100 })
    expect(outputs.bypassCornerHz).toBeCloseTo(7.03, 2)
  })

  it('treats an empty capacitor as an unbypassed cathode rather than a fault', () => {
    const bare = { biasV: 12, plateMa: 48, screenMa: 5, bypassUf: Number.NaN }
    expect(cathodeBiasCalculator.evaluate(bare).bypassCornerHz).toBeNull()
    expect(cathodeBiasCalculator.note!(bare)).toContain('local feedback')
  })

  it('refuses a valve drawing no current at all', () => {
    expect(cathodeBiasCalculator.refusal!({ biasV: 12, plateMa: 0, screenMa: 0, bypassUf: 100 })).toContain(
      'nothing to bias',
    )
  })
})

describe('supply smoothing', () => {
  /**
   * The ripple frequency is twice the mains on a full-wave rectifier and equal to it on a half-wave
   * one, which is a factor of two in the answer and the commonest thing to get wrong.
   */
  it('halves the ripple on a full-wave rectifier against a half-wave one', () => {
    const full = psuRippleCalculator.evaluate({
      loadMa: 100,
      capacitanceUf: 47,
      mainsHz: 50,
      rectifierIndex: 0,
    })
    const half = psuRippleCalculator.evaluate({
      loadMa: 100,
      capacitanceUf: 47,
      mainsHz: 50,
      rectifierIndex: 1,
    })
    expect(full.rippleHz).toBeCloseTo(100, 9)
    expect(half.rippleHz).toBeCloseTo(50, 9)
    expect((half.ripplePp as number) / (full.ripplePp as number)).toBeCloseTo(2, 9)
  })

  it('leaves 21 volts peak to peak on a 47 uF reservoir at 100 mA', () => {
    const outputs = psuRippleCalculator.evaluate({
      loadMa: 100,
      capacitanceUf: 47,
      mainsHz: 50,
      rectifierIndex: 0,
    })
    expect(outputs.ripplePp).toBeCloseTo(21.277, 3)
    // A sawtooth's rms is its peak-to-peak over two root three.
    expect(outputs.rippleRms).toBeCloseTo(6.142, 3)
  })

  it('says what twice the capacitor would buy', () => {
    const outputs = psuRippleCalculator.evaluate({
      loadMa: 100,
      capacitanceUf: 47,
      mainsHz: 50,
      rectifierIndex: 0,
    })
    expect(outputs.forHalfTheRippleUf).toBeCloseTo(94, 9)
  })
})

describe('the heater dropping resistor', () => {
  it('drops 12.6 to 6.3 for an EL84 heater', () => {
    const outputs = filamentCalculator.evaluate({ supplyV: 12.6, heaterV: 6.3, heaterA: 0.76 })
    expect(outputs.droppedV).toBeCloseTo(6.3, 9)
    expect(outputs.droppingOhms).toBeCloseTo(8.289, 3)
    // Nearly five watts, which is a part that needs air round it rather than a quarter-watt one.
    expect(outputs.dissipationW).toBeCloseTo(4.788, 3)
    expect(outputs.ratedW).toBeCloseTo(9.576, 3)
  })

  it('refuses a supply below what the heater wants', () => {
    const values = { supplyV: 5, heaterV: 6.3, heaterA: 0.76 }
    expect(filamentCalculator.refusal!(values)).toContain('below what the heater wants')
    expect(filamentCalculator.evaluate(values).droppingOhms).toBeNull()
  })
})
