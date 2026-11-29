import { describe, expect, it } from 'vitest'
import {
  amplifierPowerCalculator,
  dampingFactorCalculator,
  EFFICIENCY_REFERENCE_DB,
  lPadCalculator,
  sensitivityCalculator,
  speakerArrayCalculator,
  splFromPowerCalculator,
} from './speaker'

describe('sensitivity and efficiency', () => {
  /**
   * The rule of thumb everybody carries — half a per cent is about 89 dB — is this constant's
   * exact form, so pinning it is pinning the constant.
   */
  it('puts 89 dB at about half a per cent, which is the rule of thumb', () => {
    expect(sensitivityCalculator.evaluate({ sensitivityDb: 89 }).efficiencyPercent).toBeCloseTo(0.49888, 5)
    expect(EFFICIENCY_REFERENCE_DB).toBeCloseTo(112.02, 2)
  })

  it('doubles the efficiency for every 3 dB of sensitivity', () => {
    const at89 = sensitivityCalculator.evaluate({ sensitivityDb: 89 }).efficiencyPercent as number
    const at92 = sensitivityCalculator.evaluate({ sensitivityDb: 92 }).efficiencyPercent as number
    expect(at92 / at89).toBeCloseTo(2, 2)
  })

  it('says what a loud level costs an inefficient driver', () => {
    // 106 dB at one metre from an 84 dB driver is 158 W; from a 96 dB horn it is 10 W.
    expect(sensitivityCalculator.evaluate({ sensitivityDb: 84 }).wattsFor106Db).toBeCloseTo(158.49, 2)
    expect(sensitivityCalculator.evaluate({ sensitivityDb: 96 }).wattsFor106Db).toBeCloseTo(10, 6)
  })
})

describe('level from power', () => {
  it('adds ten decibels for ten watts and takes away the distance', () => {
    const outputs = splFromPowerCalculator.evaluate({ sensitivityDb: 89, powerW: 10, distanceM: 3 })
    expect(outputs.powerGainDb).toBeCloseTo(10, 9)
    expect(outputs.distanceLossDb).toBeCloseTo(-9.542, 3)
    expect(outputs.splDb).toBeCloseTo(89.458, 3)
    expect(outputs.splAtOneMetreDb).toBeCloseTo(99, 9)
  })

  it('refuses zero watts rather than answering minus infinity', () => {
    const values = { sensitivityDb: 89, powerW: 0, distanceM: 3 }
    expect(splFromPowerCalculator.refusal!(values)).toContain('no sound at all')
    expect(splFromPowerCalculator.evaluate(values).splDb).toBeNull()
  })
})

describe('amplifier power needed', () => {
  /**
   * The headroom is the half that is usually left out, and it is a factor of ten in power for the
   * usual ten decibels. An amplifier chosen for the average alone clips on every transient.
   */
  it('costs ten times the power for ten decibels of headroom', () => {
    const outputs = amplifierPowerCalculator.evaluate({
      sensitivityDb: 89,
      targetDb: 95,
      distanceM: 3,
      headroomDb: 10,
    })
    expect(outputs.headroomFactor).toBeCloseTo(10, 6)
    expect(outputs.withHeadroomW! as number).toBeCloseTo((outputs.averageW as number) * 10, 6)
  })

  it('agrees with the level-from-power card, which is its own inverse', () => {
    const needed = amplifierPowerCalculator.evaluate({
      sensitivityDb: 89,
      targetDb: 95,
      distanceM: 3,
      headroomDb: 0,
    }).averageW as number
    const reached = splFromPowerCalculator.evaluate({
      sensitivityDb: 89,
      powerW: needed,
      distanceM: 3,
    }).splDb as number
    expect(reached).toBeCloseTo(95, 6)
  })
})

describe('drivers together', () => {
  const wire = (driverOhms: number, perString: number, strings: number) =>
    speakerArrayCalculator.evaluate({ driverOhms, perString, strings })

  it('puts two eight-ohm drivers at four in parallel and sixteen in series', () => {
    expect(wire(8, 1, 2).loadOhms).toBeCloseTo(4, 9)
    expect(wire(8, 2, 1).loadOhms).toBeCloseTo(16, 9)
  })

  it('brings four back to eight in series-parallel, which is why that wiring exists', () => {
    expect(wire(8, 2, 2).loadOhms).toBeCloseTo(8, 9)
    expect(wire(8, 2, 2).driverCount).toBe(4)
    expect(wire(8, 2, 2).sharePercent).toBeCloseTo(25, 9)
  })

  it('gains 3 dB for every doubling of the driver count', () => {
    expect(wire(8, 1, 2).arrayGainDb).toBeCloseTo(3.0103, 4)
    expect(wire(8, 2, 2).arrayGainDb).toBeCloseTo(6.0206, 4)
  })

  it('says so when the load falls below what an amplifier will drive', () => {
    expect(speakerArrayCalculator.note!({ driverOhms: 8, perString: 1, strings: 8 })).toContain('two ohms')
    expect(speakerArrayCalculator.note!({ driverOhms: 8, perString: 1, strings: 2 })).toBeNull()
  })
})

describe('damping factor', () => {
  it('is the load over the output impedance', () => {
    expect(dampingFactorCalculator.evaluate({ loadOhms: 8, outputOhms: 0.9 }).dampingFactor).toBeCloseTo(8.889, 3)
  })

  /**
   * The figure worth having beside it: a damping factor sounds like a quality rating and is really
   * a divider. Twenty is four tenths of a decibel, and the number only gets interesting under ten.
   */
  it('turns the factor into the level it actually costs', () => {
    expect(dampingFactorCalculator.evaluate({ loadOhms: 8, outputOhms: 0.4 }).lossDb).toBeCloseTo(-0.4238, 4)
    expect(dampingFactorCalculator.evaluate({ loadOhms: 8, outputOhms: 1.6 }).lossDb).toBeCloseTo(-1.5836, 4)
  })

  it('reports the swing a driver’s own impedance curve produces through that source', () => {
    // An amplifier with a 2 ohm output impedance lets a 4-to-8 ohm speaker swing 1.58 dB.
    expect(dampingFactorCalculator.evaluate({ loadOhms: 8, outputOhms: 2 }).swingDb).toBeCloseTo(1.5836, 4)
    // A voltage source lets it swing nothing, which is what a high damping factor buys.
    expect(dampingFactorCalculator.evaluate({ loadOhms: 8, outputOhms: 0 }).swingDb).toBeCloseTo(0, 9)
  })

  it('says so for a perfect source rather than reporting an infinite factor', () => {
    expect(dampingFactorCalculator.evaluate({ loadOhms: 8, outputOhms: 0 }).dampingFactor).toBeNull()
    expect(dampingFactorCalculator.note!({ loadOhms: 8, outputOhms: 0 })).toContain('infinite')
  })
})

describe('the L-pad', () => {
  const pad = (loadOhms: number, attenuationDb: number, inputW = 50) =>
    lPadCalculator.evaluate({ loadOhms, attenuationDb, inputW })

  it('trims three decibels off an eight-ohm driver', () => {
    const outputs = pad(8, 3)
    expect(outputs.seriesOhms).toBeCloseTo(2.3364, 4)
    expect(outputs.shuntOhms).toBeCloseTo(19.3922, 4)
  })

  /**
   * The half that makes it an L-pad rather than a volume control: the pair presents the driver's own
   * impedance, so the amplifier and the crossover above it see what they were designed for.
   */
  it('leaves the amplifier exactly the load it had', () => {
    for (const attenuationDb of [1, 3, 6, 12, 20]) {
      expect(pad(8, attenuationDb).presentedOhms, `${attenuationDb} dB`).toBeCloseTo(8, 6)
      expect(pad(4, attenuationDb).presentedOhms, `${attenuationDb} dB into 4 Ω`).toBeCloseTo(4, 6)
    }
  })

  it('accounts for every watt that went in', () => {
    // Series plus shunt plus driver is the input power: nothing is lost and nothing invented. All
    // three are read off the circuit rather than one being what is left of the others, so this says
    // the arithmetic agrees with itself rather than that a subtraction was done.
    const outputs = pad(8, 3, 50)
    const total = (outputs.seriesW as number) + (outputs.shuntW as number) + (outputs.driverW as number)
    expect(total).toBeCloseTo(50, 6)
  })

  /**
   * The attenuation is a voltage ratio, so in power terms it is that squared — which is the one
   * closed form this reading has, and the reason a reader can check it: 3 dB off 50 W is 25.06 W.
   */
  it('gives the driver the input power attenuated in power terms', () => {
    for (const [attenuationDb, inputW] of [
      [3, 50],
      [6, 50],
      [12, 20],
      [0.5, 1],
    ]) {
      const expected = inputW * Math.pow(10, -attenuationDb / 10)
      expect(pad(8, attenuationDb, inputW).driverW as number, `${attenuationDb} dB`).toBeCloseTo(expected, 9)
    }
    expect(pad(8, 3, 50).driverW as number).toBeCloseTo(25.0594, 4)
  })

  it('hands the driver the whole feed when there is no pad', () => {
    expect(pad(8, 0, 50).driverW).toBe(50)
  })

  it('puts real power in the series resistor, which is the part people under-rate', () => {
    // 6 dB off a 50 W feed is a resistor dissipating over 20 W, not a quarter-watt part.
    expect(pad(8, 6, 50).seriesW! as number).toBeGreaterThan(20)
  })

  it('is no pad at all at zero decibels, rather than an infinite shunt', () => {
    expect(pad(8, 0).seriesOhms).toBe(0)
    expect(pad(8, 0).presentedOhms).toBeCloseTo(8, 9)
    expect(lPadCalculator.note!({ loadOhms: 8, attenuationDb: 0, inputW: 50 })).toContain('No attenuation')
  })
})
