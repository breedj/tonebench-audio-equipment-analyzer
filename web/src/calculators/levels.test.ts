import { describe, expect, it } from 'vitest'
import {
  AMPLITUDE_UNITS,
  amplitudeFormsCalculator,
  dbPowerRatioRelation,
  dbVoltageRatioCalculator,
  dbVoltageRatioRelation,
  LEVEL_UNITS,
  levelSummationCalculator,
  levelUnitsCalculator,
  ratioCalculator,
  SUMMATION_SLOTS,
  thdCalculator,
  type LevelContext,
} from './levels'
import { solveRelation } from './solve/relation'
import { convertAll } from './solve/convert'
import { defaultValues } from './spec'

const CTX: LevelContext = { refOhms: 600, fullScaleDbv: 18 }
const from = (unit: string, value: number, ctx: LevelContext = CTX) =>
  convertAll(LEVEL_UNITS, unit, value, ctx)

describe('the level units', () => {
  it('writes one volt every way', () => {
    const out = from('vrms', 1)
    expect(out.vrms).toBe(1)
    expect(out.mv).toBeCloseTo(1000, 6)
    expect(out.dbv).toBeCloseTo(0, 6)
    expect(out.dbu).toBeCloseTo(2.214, 3)
    // dBu and dBm into 600 Ω very nearly agree, and the residue is worth pinning rather than
    // rounding away: 0 dBu is *defined* at 0.775 V, while 1 mW into 600 Ω is sqrt(0.6) = 0.7745967 V,
    // so the two scales sit 0.0045 dB apart. That near-coincidence is what makes a wrong reference
    // impedance hard to spot at line level — and what makes it obvious at 8 Ω, below.
    expect(out.dbm).toBeCloseTo(2.218, 3)
    expect(out.dbfs).toBeCloseTo(-18, 6)
  })

  /**
   * Read off the unit definitions rather than off `convertAll`, whose outputs are rounded to the
   * four significant figures a box shows — 2.218 minus 2.214 is 0.004, which is the rounding and not
   * the residue. The residue is a property of the two scales and worth having exactly.
   */
  it('sits dBm 0.0045 dB off dBu, because 0.775 V is a rounded convention', () => {
    const ctx = { refOhms: 600, fullScaleDbv: 18 }
    const dbu = LEVEL_UNITS.find((unit) => unit.id === 'dbu')!.fromCanonical(1, ctx)!
    const dbm = LEVEL_UNITS.find((unit) => unit.id === 'dbm')!.fromCanonical(1, ctx)!
    // 0 dBu is defined at 0.775 V; 1 mW into 600 Ω is sqrt(0.6) = 0.7745967 V.
    expect(dbm - dbu).toBeCloseTo(0.0045, 4)
  })

  it('puts 0 dBu at 0.775 V, and very nearly 0 dBm there on a 600 Ω reference', () => {
    const out = from('dbu', 0)
    expect(out.vrms).toBeCloseTo(0.775, 6)
    expect(out.dbv).toBeCloseTo(-2.214, 3)
    // Not exactly zero, for the reason above: 0.775 V is the convention, sqrt(0.6) V is the milliwatt.
    expect(out.dbm).toBeCloseTo(0.0045, 4)
  })

  it('moves dBm with the reference impedance, which is the whole reason it is a field', () => {
    // The same volt is 2.22 dBm into 600 Ω and 20.97 dBm into a 8 Ω speaker tap.
    expect(from('vrms', 1, { ...CTX, refOhms: 600 }).dbm).toBeCloseTo(2.218, 3)
    expect(from('vrms', 1, { ...CTX, refOhms: 8 }).dbm).toBeCloseTo(20.97, 2)
  })

  it('moves dBFS with the full-scale level, likewise', () => {
    expect(from('dbv', 0, { ...CTX, fullScaleDbv: 18 }).dbfs).toBeCloseTo(-18, 6)
    expect(from('dbv', 0, { ...CTX, fullScaleDbv: 6 }).dbfs).toBeCloseTo(-6, 6)
  })

  it('reads a millivolt figure as millivolts', () => {
    const out = from('mv', 501.2)
    expect(out.vrms).toBeCloseTo(0.5012, 6)
    expect(out.dbv).toBeCloseTo(-6, 3)
  })

  it('answers nothing in decibels for zero volts, rather than minus infinity', () => {
    const out = from('vrms', 0)
    expect(out.dbv).toBeNull()
    expect(out.dbu).toBeNull()
    expect(out.dbm).toBeNull()
    expect(out.dbfs).toBeNull()
    // The linear pair is still perfectly well defined there, and still answers.
    expect(out.vrms).toBe(0)
    expect(out.mv).toBe(0)
  })
})

describe('the level units calculator', () => {
  it('opens on one volt and names every unit', () => {
    const outputs = levelUnitsCalculator.evaluate(defaultValues(levelUnitsCalculator))
    expect(outputs.vrms).toBe(1)
    expect(outputs.dbv).toBeCloseTo(0, 6)
  })

  it('converts from whichever unit the dropdown names', () => {
    const values = { ...defaultValues(levelUnitsCalculator), unitIndex: 2, levelValue: -6 }
    const outputs = levelUnitsCalculator.evaluate(values)
    expect(outputs.vrms).toBeCloseTo(0.5012, 4)
  })

  it('refuses a negative or zero amplitude, and says what to type instead', () => {
    const values = defaultValues(levelUnitsCalculator)
    expect(levelUnitsCalculator.refusal!({ ...values, levelValue: -1 })).toContain('cannot be negative')
    expect(levelUnitsCalculator.refusal!({ ...values, levelValue: 0 })).toContain('minus infinity')
    // A level in dB is legitimately negative, and must not be refused.
    expect(levelUnitsCalculator.refusal!({ ...values, unitIndex: 2, levelValue: -60 })).toBeNull()
  })

  it('says so when a dBFS figure is above full scale', () => {
    const values = { ...defaultValues(levelUnitsCalculator), unitIndex: 5 }
    expect(levelUnitsCalculator.note!({ ...values, levelValue: 3 })).toContain('clipping')
    expect(levelUnitsCalculator.note!({ ...values, levelValue: -3 })).toBeNull()
  })
})

describe('amplitude forms', () => {
  const from = (unit: string, value: number, crest = Math.SQRT2) =>
    convertAll(AMPLITUDE_UNITS, unit, value, { crest })

  it('turns one rms volt of sine into its peak and its swing', () => {
    const out = from('vrms', 1)
    expect(out.vpk).toBeCloseTo(1.414, 3)
    expect(out.vpp).toBeCloseTo(2.828, 3)
    expect(out.dbv).toBeCloseTo(0, 6)
  })

  it('reads a scope’s peak-to-peak back as an rms level', () => {
    // The bench question: the scope says 2.83 Vpp on a sine, so the meter will say 1 Vrms.
    const out = from('vpp', 2.8284)
    expect(out.vrms).toBeCloseTo(1, 4)
    expect(out.dbv).toBeCloseTo(0, 3)
  })

  /**
   * The crest factor is a property of the waveform, which is the whole reason it is a field: the
   * same 1 Vpp is a different rms on a square than on a sine, and pinning it at root two would
   * quietly turn every square wave into a sine.
   */
  it('follows the crest factor rather than assuming a sine', () => {
    expect(from('vpk', 1, 1).vrms).toBeCloseTo(1, 9)
    expect(from('vpk', 1, Math.SQRT2).vrms).toBeCloseTo(0.7071, 4)
    expect(from('vpk', 1, 1.7321).vrms).toBeCloseTo(0.5773, 4)
  })

  it('reports the crest factor in decibels beside it', () => {
    const outputs = amplitudeFormsCalculator.evaluate(defaultValues(amplitudeFormsCalculator))
    expect(outputs.crestDb).toBeCloseTo(3.01, 2)
  })

  it('refuses a crest factor below one, which no waveform has', () => {
    const values = { ...defaultValues(amplitudeFormsCalculator), crestFactor: 0.5 }
    expect(amplitudeFormsCalculator.refusal!(values)).toContain('never below one')
  })
})

describe('the two dB ratio cards', () => {
  /**
   * The headline trap, and the reason these are two cards rather than one: the same factor of ten
   * is 20 dB of voltage and 10 dB of power.
   */
  it('gives twenty decibels for a factor of ten in voltage and ten for the same in power', () => {
    expect(solveRelation(dbVoltageRatioRelation, { inValue: 1, outValue: 10 }).values.db).toBeCloseTo(20, 9)
    expect(solveRelation(dbPowerRatioRelation, { inValue: 1, outValue: 10 }).values.db).toBeCloseTo(10, 9)
  })

  it('works the output out from a gain, and the input back from an output', () => {
    expect(solveRelation(dbVoltageRatioRelation, { inValue: 0.775, db: 20 }).values.outValue).toBeCloseTo(7.75, 9)
    expect(solveRelation(dbVoltageRatioRelation, { outValue: 10, db: 26 }).values.inValue).toBeCloseTo(0.5012, 4)
  })

  it('reports the plain factor beside the boxes', () => {
    expect(dbVoltageRatioCalculator.evaluate({ inValue: 2, outValue: 50 }).factor).toBeCloseTo(25, 9)
    expect(dbVoltageRatioCalculator.evaluate({ inValue: Number.NaN, outValue: 50 }).factor).toBeNull()
  })
})

describe('ratio, decibels and percent', () => {
  it('writes a factor of two as 6.02 dB of voltage and 3.01 dB of power', () => {
    const asVoltage = { ...defaultValues(ratioCalculator), ratioValue: 2, modeIndex: 0 }
    const asPower = { ...asVoltage, modeIndex: 1 }
    expect(ratioCalculator.evaluate(asVoltage).db).toBeCloseTo(6.02, 2)
    expect(ratioCalculator.evaluate(asPower).db).toBeCloseTo(3.01, 2)
    // The factor and the percentage are the same either way — only the decibel moves.
    expect(ratioCalculator.evaluate(asPower).percent).toBeCloseTo(200, 6)
  })

  it('reads a percentage back as a factor', () => {
    const values = { ...defaultValues(ratioCalculator), unitIndex: 2, ratioValue: 50 }
    expect(ratioCalculator.evaluate(values).ratio).toBeCloseTo(0.5, 6)
    expect(ratioCalculator.evaluate(values).db).toBeCloseTo(-6.02, 2)
  })
})

describe('distortion as a percentage and as an attenuation', () => {
  it('puts a tenth of a percent at 60 dB below the fundamental', () => {
    const outputs = thdCalculator.evaluate({ thdValue: 0.1, unitIndex: 0, fundamentalDbv: 0 })
    expect(outputs.dbc).toBeCloseTo(-60, 6)
    // And says where to look for it on the trace, which is the half a ratio cannot tell you.
    expect(outputs.harmonicDbv).toBeCloseTo(-60, 6)
    expect(outputs.harmonicVrms).toBeCloseTo(1e-3, 9)
  })

  it('carries the fundamental’s own level into the harmonic’s', () => {
    const outputs = thdCalculator.evaluate({ thdValue: -80, unitIndex: 1, fundamentalDbv: 6 })
    expect(outputs.percent).toBeCloseTo(0.01, 6)
    expect(outputs.harmonicDbv).toBeCloseTo(-74, 6)
  })

  it('refuses a distortion of zero, which has no level in dB', () => {
    expect(thdCalculator.refusal!({ thdValue: 0, unitIndex: 0, fundamentalDbv: 0 })).toContain('minus infinity')
  })
})

describe('adding levels', () => {
  const sum = (levels: (number | undefined)[], modeIndex = 0) => {
    const values: Record<string, number> = { modeIndex }
    for (let i = 0; i < SUMMATION_SLOTS; i += 1) values[`level${i + 1}Db`] = levels[i] ?? Number.NaN
    return levelSummationCalculator.evaluate(values)
  }

  /**
   * The 3 dB against 6 dB difference is what this card exists for: two uncorrelated sources add in
   * power, the same signal arriving twice adds in pressure, and picking the wrong one is a factor
   * of two in voltage.
   */
  it('adds two equal levels to 3.01 dB uncorrelated and 6.02 dB in phase', () => {
    expect(sum([90, 90], 0).totalDb).toBeCloseTo(93.0103, 4)
    expect(sum([90, 90], 1).totalDb).toBeCloseTo(96.0206, 4)
  })

  it('adds ten equal sources to 10 dB, which is the rule of thumb it comes from', () => {
    expect(sum([80, 80, 80, 80, 80, 80], 0).totalDb).toBeCloseTo(80 + 10 * Math.log10(6), 6)
  })

  it('leaves an empty box out rather than treating it as zero', () => {
    expect(sum([90, undefined, undefined]).counted).toBe(1)
    expect(sum([90, undefined, undefined]).totalDb).toBeCloseTo(90, 9)
  })

  it('says how far the total is above the loudest, which is what a reader checks', () => {
    // A source 10 dB down adds 0.41 dB and no more, which is the useful intuition.
    expect(sum([90, 80], 0).overLoudest).toBeCloseTo(0.4139, 4)
  })

  it('refuses an empty card rather than answering minus infinity', () => {
    const values: Record<string, number> = { modeIndex: 0 }
    for (let i = 0; i < SUMMATION_SLOTS; i += 1) values[`level${i + 1}Db`] = Number.NaN
    expect(levelSummationCalculator.refusal!(values)).toContain('at least one')
  })
})
