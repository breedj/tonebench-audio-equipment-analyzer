/**
 * Levels and ratios: one amplitude or one ratio, written every way.
 *
 * <p>The level converter is the one Joost named, and it is the calculator this whole dialog is most
 * likely to be opened for — a datasheet quotes dBu, a cartridge quotes mV, this app quotes dBV, and
 * a bench needs all three to be the same number.</p>
 *
 * <p><b>Why a unit picker and N results, rather than N boxes that all write each other.</b> N
 * mutually-writing boxes is the nicer gesture and it hides a real hazard: with every box both an
 * input and an output there is no answer to "which one did the reader mean", so a rounding on any
 * one of them walks the others. One source box and a unit beside it says plainly what is being
 * converted <em>from</em>, which is also what lets the source value pass through untouched while
 * everything else is rounded to a figure somebody could type back.</p>
 *
 * <p><b>The two dB-ratio cards are one builder and two entries.</b> A relation's solvers cannot read
 * a field — only its own quantities — so a single card with a voltage/power switch would need the
 * 20-or-10 to be a quantity, which it is not: it is a choice about what the other three mean. Two
 * cards is also the more honest shape, since a reader knows which of the two they are holding.</p>
 */
import { dbvToVrms, vrmsToDbv } from '../metrics'
import { convertAll, type ConvertUnit } from './solve/convert'
import type { Relation } from './solve/relation'
import type { CalcField, CalculatorSpec } from './spec'

/** 0 dBu is 0.775 Vrms — the 600 Ω / 1 mW reference, kept as the figure every datasheet writes. */
const DBU_REFERENCE_VRMS = 0.775

/** The crest factor of a sine: peak over rms, and the default every amplitude box opens at. */
export const SINE_CREST = Math.SQRT2

/**
 * What dBm and dBFS need before they mean anything.
 *
 * <p>Both are fields of the calculator rather than constants, and that is decision 1 of this feature
 * showing through: these calculators are standalone, so a full-scale level cannot quietly come from
 * whatever input range the analyzer happens to be on.</p>
 */
export interface LevelContext {
  /** The impedance dBm is referred to — 600 Ω for a line, 8 Ω for a speaker tap, 50 Ω for RF. */
  refOhms: number
  /** The dBV that reads 0 dBFS on the converter in question. */
  fullScaleDbv: number
}

export const LEVEL_UNITS: readonly ConvertUnit<LevelContext>[] = Object.freeze([
  Object.freeze({
    id: 'vrms',
    label: 'Vrms',
    toCanonical: (value: number) => value,
    fromCanonical: (vrms: number) => vrms,
  }),
  Object.freeze({
    id: 'mv',
    label: 'mVrms',
    toCanonical: (value: number) => value / 1000,
    fromCanonical: (vrms: number) => vrms * 1000,
  }),
  Object.freeze({
    id: 'dbv',
    label: 'dBV',
    // A level has no dBV at zero volts: null rather than the minus infinity `vrmsToDbv` floors to,
    // so the box reads n/a and says so.
    toCanonical: (value: number) => dbvToVrms(value),
    fromCanonical: (vrms: number) => (vrms > 0 ? vrmsToDbv(vrms) : null),
  }),
  Object.freeze({
    id: 'dbu',
    label: 'dBu',
    toCanonical: (value: number) => DBU_REFERENCE_VRMS * Math.pow(10, value / 20),
    fromCanonical: (vrms: number) => (vrms > 0 ? 20 * Math.log10(vrms / DBU_REFERENCE_VRMS) : null),
  }),
  Object.freeze({
    id: 'dbm',
    label: 'dBm',
    toCanonical: (value: number, ctx: LevelContext) =>
      ctx.refOhms > 0 ? Math.sqrt(ctx.refOhms * 1e-3 * Math.pow(10, value / 10)) : null,
    fromCanonical: (vrms: number, ctx: LevelContext) =>
      vrms > 0 && ctx.refOhms > 0 ? 10 * Math.log10((vrms * vrms) / ctx.refOhms / 1e-3) : null,
  }),
  Object.freeze({
    id: 'dbfs',
    label: 'dBFS',
    toCanonical: (value: number, ctx: LevelContext) => dbvToVrms(value + ctx.fullScaleDbv),
    fromCanonical: (vrms: number, ctx: LevelContext) =>
      vrms > 0 ? vrmsToDbv(vrms) - ctx.fullScaleDbv : null,
  }),
]) as readonly ConvertUnit<LevelContext>[]

/** A unit dropdown's options, by index into its own list — a `CalcField` carries numbers. */
function unitOptions(units: readonly { label: string }[]) {
  return Object.freeze(units.map((unit, index) => Object.freeze({ value: index, label: unit.label })))
}

/** The unit a dropdown's index names, falling back to the first rather than throwing. */
function unitAt<C>(units: readonly ConvertUnit<C>[], index: number): ConvertUnit<C> {
  return units[Math.round(index)] ?? units[0]
}

export const levelUnitsCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'dBV = 20·log₁₀(Vrms)',
      'dBu = 20·log₁₀(Vrms / 0.775)',
      'dBm = 10·log₁₀(Vrms² / R / 0.001)',
      'dBFS = dBV − (the dBV that reads full scale)',
    ],
    text: 'Every unit here is the same amplitude written against a different reference. dBV references one volt and dBu references 0.775 V, so they differ by a fixed 2.214 dB. dBm is a power and so references one milliwatt into a stated impedance, which is why that impedance is a box you fill in. dBFS references the converter rather than a voltage, so it needs to be told what full scale is in analog terms.',
    source: '0 dBu is defined at 0.775 V, while one milliwatt into 600 Ω is √0.6 = 0.7746 V — so dBu and dBm into 600 Ω differ by 0.0045 dB rather than coinciding exactly.',
  },
  fields: [
    {
      id: 'levelValue',
      tone: 'violet',
      label: 'Level',
      default: 1,
      step: 'any',
      help: 'The figure you have, in the unit chosen beside it.',
    },
    {
      id: 'unitIndex',
      label: 'is in',
      default: 0,
      options: unitOptions(LEVEL_UNITS),
      help: 'Which unit the figure above is written in. Everything else is converted from it.',
    },
    {
      id: 'refOhms',
      symbol: 'R', tone: 'slate',
      label: 'dBm reference',
      unit: 'Ω',
      default: 600,
      step: 'any',
      min: 0.1,
      help: 'The impedance dBm is referred to. 600 Ω is the line-level convention; a speaker tap is 8 Ω.',
    },
    {
      id: 'fullScaleDbv',
      symbol: 'FS', tone: 'red',
      label: '0 dBFS is',
      unit: 'dBV',
      default: 18,
      step: 'any',
      help: 'The analog level that reads full scale on the converter. A QA403 on its 18 dBV input range is 18.',
    },
  ],
  results: [
    { id: 'vrms', tone: 'violet', label: 'Vrms', format: 'si', unit: 'V', primary: true },
    { id: 'mv', tone: 'blue', label: 'Millivolts', format: 'fixed2', unit: 'mV' },
    { id: 'dbv', tone: 'orange', label: 'dBV', format: 'fixed3', unit: 'dBV' },
    { id: 'dbu', tone: 'amber', label: 'dBu', format: 'fixed3', unit: 'dBu' },
    { id: 'dbm', tone: 'pink', label: 'dBm', format: 'fixed3', unit: 'dBm' },
    { id: 'dbfs', tone: 'slate', label: 'dBFS', format: 'fixed3', unit: 'dBFS' },
  ],
  evaluate(values) {
    return convertAll(LEVEL_UNITS, unitAt(LEVEL_UNITS, values.unitIndex).id, values.levelValue, {
      refOhms: values.refOhms,
      fullScaleDbv: values.fullScaleDbv,
    })
  },
  note(values) {
    if (unitAt(LEVEL_UNITS, values.unitIndex).id === 'dbfs' && values.levelValue > 0) {
      return 'A positive dBFS is above full scale, so a real converter would be clipping there.'
    }
    return null
  },
  refusal(values) {
    const unit = unitAt(LEVEL_UNITS, values.unitIndex).id
    if (unit !== 'vrms' && unit !== 'mv') return null
    if (values.levelValue < 0) {
      return 'An amplitude cannot be negative. Enter it as a level in dBV if you meant a figure below one volt.'
    }
    if (values.levelValue === 0) {
      return 'Zero volts has no level in dB — it is minus infinity on every decibel scale.'
    }
    return null
  },
}

// ---------------------------------------------------------------------------------------------
// Amplitude forms
// ---------------------------------------------------------------------------------------------

/**
 * The three ways a scope and a meter write the same amplitude, tied together by the crest factor.
 *
 * <p>The crest factor is a <em>field</em> and not the √2 a sine has, which is the whole point of the
 * calculator: a scope reads peak-to-peak and a meter reads rms, and the figure relating them is a
 * property of the waveform. Pinning it at √2 would quietly turn every square wave and every piece of
 * programme material into a sine.</p>
 */
export const AMPLITUDE_UNITS: readonly ConvertUnit<{ crest: number }>[] = Object.freeze([
  Object.freeze({
    id: 'vrms',
    label: 'Vrms',
    toCanonical: (value: number) => value,
    fromCanonical: (vrms: number) => vrms,
  }),
  Object.freeze({
    id: 'vpk',
    label: 'Peak',
    toCanonical: (value: number, ctx: { crest: number }) => (ctx.crest > 0 ? value / ctx.crest : null),
    fromCanonical: (vrms: number, ctx: { crest: number }) => vrms * ctx.crest,
  }),
  Object.freeze({
    id: 'vpp',
    label: 'Pk-pk',
    toCanonical: (value: number, ctx: { crest: number }) =>
      ctx.crest > 0 ? value / (2 * ctx.crest) : null,
    fromCanonical: (vrms: number, ctx: { crest: number }) => vrms * 2 * ctx.crest,
  }),
  Object.freeze({
    id: 'dbv',
    label: 'dBV',
    toCanonical: (value: number) => dbvToVrms(value),
    fromCanonical: (vrms: number) => (vrms > 0 ? vrmsToDbv(vrms) : null),
  }),
]) as readonly ConvertUnit<{ crest: number }>[]

export const amplitudeFormsCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'crest factor = V peak / Vrms',
      'V peak = Vrms × crest',
      'V peak-to-peak = 2 × V peak',
      'dBV = 20·log₁₀(Vrms)',
    ],
    text: 'A scope reads peak-to-peak and a meter reads rms, and the figure that ties them together is the crest factor — a property of the waveform rather than a constant. It is √2 for a sine, exactly 1 for a square, √3 for a triangle, and ten or more for programme material. Set it wrong and every conversion here is wrong by that ratio.',
  },
  fields: [
    { id: 'amplitudeValue', tone: 'violet', label: 'Amplitude', default: 1, step: 'any' },
    { id: 'unitIndex', label: 'is in', default: 0, options: unitOptions(AMPLITUDE_UNITS) },
    {
      id: 'crestFactor',
      symbol: 'CF', tone: 'teal',
      label: 'Crest factor',
      default: Number(SINE_CREST.toFixed(4)),
      step: 'any',
      min: 1,
      help: 'Peak over rms, a property of the waveform: 1.414 for a sine, 1 for a square, 1.732 for a triangle, and 10 or more for programme material.',
      // The three waveforms with a closed form, as chips; the box stays typable because programme
      // material is none of them and is the case a bench most often has in hand.
      presets: [
        { label: 'Sine', value: Number(SINE_CREST.toFixed(4)), help: '√2, which is 3.01 dB.' },
        { label: 'Triangle', value: Number(Math.sqrt(3).toFixed(4)), help: '√3, which is 4.77 dB.' },
        { label: 'Square', value: 1, help: 'Exactly one: a square wave is at its peak all the time.' },
      ],
    },
  ],
  results: [
    { id: 'vrms', tone: 'violet', label: 'Vrms', format: 'si', unit: 'V', primary: true },
    { id: 'vpk', tone: 'blue', label: 'Peak', format: 'si', unit: 'V' },
    { id: 'vpp', tone: 'orange', label: 'Peak-to-peak', format: 'si', unit: 'V' },
    { id: 'dbv', tone: 'slate', label: 'dBV', format: 'fixed3', unit: 'dBV' },
    { id: 'crestDb', tone: 'teal', label: 'Crest factor in decibels', format: 'fixed2', unit: 'dB' },
  ],
  evaluate(values) {
    const crest = values.crestFactor
    const converted = convertAll(
      AMPLITUDE_UNITS,
      unitAt(AMPLITUDE_UNITS, values.unitIndex).id,
      values.amplitudeValue,
      { crest },
    )
    return { ...converted, crestDb: crest > 0 ? 20 * Math.log10(crest) : null }
  },
  refusal(values) {
    if (!(values.crestFactor >= 1)) {
      return 'A crest factor is peak over rms, so it is never below one. A sine is 1.414 and a square is exactly 1.'
    }
    return null
  },
}

// ---------------------------------------------------------------------------------------------
// dB ratios
// ---------------------------------------------------------------------------------------------

/**
 * In, out and the decibels between them — the same three quantities whether the dB is a voltage
 * ratio (20 log) or a power ratio (10 log).
 *
 * <p>Built rather than written twice so the two cards cannot drift, and two cards rather than one
 * with a switch because a relation's solvers can only read its own quantities: the 20-or-10 is a
 * choice about what the other three <em>mean</em>, not a fourth quantity.</p>
 */
const DB_RATIO_FORMULA = (factor: number) => 'dB = ' + factor + '·log₁₀(out / in)'
const OUT_FROM_DB_FORMULA = (factor: number) => 'out = in × 10^(dB / ' + factor + ')'
const IN_FROM_DB_FORMULA = (factor: number) => 'in = out / 10^(dB / ' + factor + ')'

function dbRatioRelation(id: string, factor: number, unit: string): Relation<string> {
  const scale = (db: number) => Math.pow(10, db / factor)
  return {
    id,
    arity: 2,
    quantities: [
      { key: 'inValue', label: 'In', unit, positive: true },
      { key: 'outValue', label: 'Out', unit, positive: true },
      { key: 'db', label: 'Ratio', unit: 'dB' },
    ],
    solvers: [
      {
        // Built with the factor rather than written twice, so the voltage card's 20 and the power
        // card's 10 cannot come apart from the arithmetic they describe.
        needs: ['inValue', 'outValue'],
        formulas: { db: DB_RATIO_FORMULA(factor) },
        solve: (k) => ({ db: factor * Math.log10(k.outValue! / k.inValue!) }),
      },
      {
        needs: ['inValue', 'db'],
        formulas: { outValue: OUT_FROM_DB_FORMULA(factor) },
        solve: (k) => ({ outValue: k.inValue! * scale(k.db!) }),
      },
      {
        needs: ['outValue', 'db'],
        formulas: { inValue: IN_FROM_DB_FORMULA(factor) },
        solve: (k) => ({ inValue: k.outValue! / scale(k.db!) }),
      },
    ],
  }
}

export const dbVoltageRatioRelation = dbRatioRelation('db-voltage-ratio', 20, 'V')
export const dbPowerRatioRelation = dbRatioRelation('db-power-ratio', 10, 'W')

function dbRatioCalculator(relation: Relation<string>, unit: string, defaults: [number, number]): CalculatorSpec {
  const quantity = unit === 'V' ? 'voltage' : 'power'
  const factor = unit === 'V' ? 20 : 10
  return {
    relation,
    explain: {
      formulas: [
        `dB = ${factor}·log₁₀(out / in)`,
        `out = in × 10^(dB / ${factor})`,
        `in = out / 10^(dB / ${factor})`,
      ],
      text:
        unit === 'V'
          ? 'A voltage ratio is twenty times its logarithm, because power goes as voltage squared. Ten times the voltage is 20 dB, twice is 6.02 dB, and root two is 3.01 dB. This is the one to use for gains, losses, attenuators and anything measured as a level.'
          : 'A power ratio is ten times its logarithm. Ten times the power is 10 dB, twice is 3.01 dB. Use this for watts and for anything else that is already a power — and note that the same factor of ten is 20 dB on the voltage card, which is the commonest way to be out by a factor of two.',
    },
    fields: [
      {
        id: 'inValue',
        // The symbol follows the quantity rather than the card: the same two boxes are Vin and
        // Vout on the voltage card and Pin and Pout on the power one, which is most of what tells
        // the two apart at a glance.
        symbol: unit === 'V' ? 'Vin' : 'Pin',
        tone: 'blue',
        label: 'In',
        unit,
        default: defaults[0],
        step: 'any',
        blankable: true,
        help: `The ${quantity} going in. Clear a box to solve for it.`,
      },
      {
        id: 'outValue',
        symbol: unit === 'V' ? 'Vout' : 'Pout',
        tone: 'orange',
        label: 'Out',
        unit,
        default: defaults[1],
        step: 'any',
        blankable: true,
      },
      {
        id: 'db',
        symbol: 'dB',
        tone: 'violet',
        label: 'Ratio',
        unit: 'dB',
        default: Number.NaN,
        step: 'any',
        blankable: true,
      },
    ],
    results: [{ id: 'factor', tone: 'slate', label: 'As a plain factor', format: 'si' }],
    evaluate(values) {
      const inValue = values.inValue
      const outValue = values.outValue
      return {
        factor: inValue > 0 && Number.isFinite(outValue) ? outValue / inValue : null,
      }
    },
  }
}

export const dbVoltageRatioCalculator = dbRatioCalculator(dbVoltageRatioRelation, 'V', [1, 10])
export const dbPowerRatioCalculator = dbRatioCalculator(dbPowerRatioRelation, 'W', [1, 10])

// ---------------------------------------------------------------------------------------------
// Ratio, decibels and percent
// ---------------------------------------------------------------------------------------------

/**
 * A bare factor, a level and a percentage, which are three spellings of one ratio.
 *
 * <p>Unlike the dB-ratio cards above this one <em>can</em> carry the voltage/power switch, because
 * it is a converter rather than a relation and a converter's units are handed a context. The switch
 * is the difference between 20·log and 10·log, and it is the commonest way to be out by a factor of
 * two in this whole dialog.</p>
 */
export const RATIO_UNITS: readonly ConvertUnit<{ factor: number }>[] = Object.freeze([
  Object.freeze({
    id: 'ratio',
    label: 'As a factor',
    toCanonical: (value: number) => value,
    fromCanonical: (ratio: number) => ratio,
  }),
  Object.freeze({
    id: 'db',
    label: 'dB',
    toCanonical: (value: number, ctx: { factor: number }) => Math.pow(10, value / ctx.factor),
    fromCanonical: (ratio: number, ctx: { factor: number }) =>
      ratio > 0 ? ctx.factor * Math.log10(ratio) : null,
  }),
  Object.freeze({
    id: 'percent',
    label: 'Percent',
    toCanonical: (value: number) => value / 100,
    fromCanonical: (ratio: number) => ratio * 100,
  }),
]) as readonly ConvertUnit<{ factor: number }>[]

export const ratioCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'dB = 20·log₁₀(ratio)   for a voltage ratio',
      'dB = 10·log₁₀(ratio)   for a power ratio',
      'percent = ratio × 100',
    ],
    text: 'A decibel is a logarithm of a ratio, and whether it is ten or twenty times that logarithm depends on whether the ratio is of power or of something that squares into power, such as voltage or pressure. The same factor of two is 3.01 dB of power and 6.02 dB of voltage — which is the commonest way to be out by a factor of two anywhere in audio.',
  },
  fields: [
    { id: 'ratioValue', tone: 'blue', label: 'Ratio', default: 2, step: 'any' },
    { id: 'unitIndex', label: 'is in', default: 0, options: unitOptions(RATIO_UNITS) },
    {
      id: 'modeIndex',
      label: 'of a',
      default: 0,
      options: [
        { value: 0, label: 'Voltage ratio (20 log)' },
        { value: 1, label: 'Power ratio (10 log)' },
      ],
      help: 'Which decibel this is. The same factor of two is 6.02 dB of voltage and 3.01 dB of power.',
    },
  ],
  results: [
    { id: 'ratio', tone: 'blue', label: 'As a factor', format: 'si', primary: true },
    { id: 'db', tone: 'violet', label: 'In decibels', format: 'fixed3', unit: 'dB' },
    { id: 'percent', tone: 'orange', label: 'As a percentage', format: 'percent' },
  ],
  evaluate(values) {
    return convertAll(RATIO_UNITS, unitAt(RATIO_UNITS, values.unitIndex).id, values.ratioValue, {
      factor: Math.round(values.modeIndex) === 1 ? 10 : 20,
    })
  },
}

// ---------------------------------------------------------------------------------------------
// Distortion as a percentage and as an attenuation
// ---------------------------------------------------------------------------------------------

/**
 * THD as a percentage against the dBc an analyzer marks a harmonic at.
 *
 * <p>Arithmetically this is the voltage half of the ratio converter above, and it is a card of its
 * own because of what sits beside it: a fundamental level, from which it works out what the harmonic
 * is in volts and in dBV. That is the bench question — the harmonic markers on the FFT screen read
 * dBc, the specification reads per cent, and what you actually have to find on the trace is a level.</p>
 */
export const THD_UNITS: readonly ConvertUnit<Record<string, never>>[] = Object.freeze([
  Object.freeze({
    id: 'percent',
    label: 'Percent',
    toCanonical: (value: number) => value / 100,
    fromCanonical: (ratio: number) => ratio * 100,
  }),
  Object.freeze({
    id: 'dbc',
    label: 'dBc',
    toCanonical: (value: number) => Math.pow(10, value / 20),
    fromCanonical: (ratio: number) => (ratio > 0 ? 20 * Math.log10(ratio) : null),
  }),
]) as readonly ConvertUnit<Record<string, never>>[]

export const thdCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'dBc = 20·log₁₀(percent / 100)',
      'harmonic level = fundamental level + dBc',
      'harmonic amplitude = 10^(harmonic level / 20)',
    ],
    text: 'Distortion is a voltage ratio against the fundamental, so it is twenty times the logarithm. A tenth of a per cent is 60 dB down, one per cent is 40 dB down, and ten per cent is 20 dB down. Giving the fundamental its own level turns that ratio into a figure you can go and look for on the trace, which is what the harmonic markers on the FFT screen are showing.',
  },
  fields: [
    { id: 'thdValue', tone: 'violet', label: 'Distortion', default: 0.1, step: 'any' },
    { id: 'unitIndex', label: 'is in', default: 0, options: unitOptions(THD_UNITS) },
    {
      id: 'fundamentalDbv',
      symbol: 'f0', tone: 'blue',
      label: 'Fundamental',
      unit: 'dBV',
      default: 0,
      step: 'any',
      help: 'The level of the tone itself, so the harmonic can be given as a level you can find on the trace.',
    },
  ],
  results: [
    { id: 'percent', tone: 'violet', label: 'As a percentage', format: 'percent', primary: true },
    { id: 'dbc', tone: 'violet', label: 'Below the fundamental', format: 'fixed2', unit: 'dBc' },
    { id: 'harmonicDbv', tone: 'orange', label: 'Harmonic level', format: 'fixed2', unit: 'dBV' },
    { id: 'harmonicVrms', tone: 'orange', label: 'Harmonic amplitude', format: 'si', unit: 'V' },
  ],
  evaluate(values) {
    const converted = convertAll(THD_UNITS, unitAt(THD_UNITS, values.unitIndex).id, values.thdValue, {})
    const dbc = converted.dbc
    return {
      ...converted,
      harmonicDbv: dbc === null ? null : values.fundamentalDbv + dbc,
      harmonicVrms: dbc === null ? null : dbvToVrms(values.fundamentalDbv + dbc),
    }
  },
  refusal(values) {
    if (unitAt(THD_UNITS, values.unitIndex).id === 'percent' && values.thdValue <= 0) {
      return 'A distortion figure of zero has no level in dB — it is minus infinity on that scale.'
    }
    return null
  },
}

// ---------------------------------------------------------------------------------------------
// Adding levels together
// ---------------------------------------------------------------------------------------------

/** How many levels the summation card offers. Six fills three rows of its two-column grid. */
export const SUMMATION_SLOTS = 6

/**
 * Several levels added, either as uncorrelated sources or as one signal arriving several times.
 *
 * <p><b>The two modes are 10·log and 20·log, and picking the wrong one is a 3 dB error.</b>
 * Uncorrelated sources add in power, so two equal ones make 3.01 dB; the same signal arriving twice
 * in phase adds in pressure, so two equal ones make 6.02 dB. Two amplifiers playing different
 * programme is the first, a driver and its own reflection is the second.</p>
 *
 * <p>Six fixed boxes rather than a list with an add button: a list is the nicer control and wants a
 * body component of its own, and six covers what a bench adds together. A blank box is left out,
 * which is what makes the extra slots cost nothing.</p>
 */
export const levelSummationCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'total = 10·log₁₀( Σ 10^(Lᵢ/10) )   uncorrelated',
      'total = 20·log₁₀( Σ 10^(Lᵢ/20) )   in phase',
    ],
    text: 'Sources that have nothing to do with each other add in power, so two equal ones make 3.01 dB and ten equal ones make 10 dB. One signal arriving twice in phase adds in pressure instead, so two equal arrivals make 6.02 dB. Two amplifiers playing different programme is the first; a driver and its own reflection is the second. A source ten decibels down adds only 0.41 dB, which is the intuition worth carrying.',
  },
  fields: [
    ...Array.from({ length: SUMMATION_SLOTS }, (_, index): CalcField => ({
      id: `level${index + 1}Db`,
      label: `Level ${index + 1}`,
      unit: 'dB',
      default: index < 2 ? 90 : Number.NaN,
      step: 'any',
      blankable: true,
      help: index < 2 ? 'Leave a box empty to leave that source out.' : undefined,
    })),
    {
      id: 'modeIndex',
      label: 'Adding as',
      default: 0,
      options: [
        { value: 0, label: 'Uncorrelated sources (10 log)' },
        { value: 1, label: 'The same signal, in phase (20 log)' },
      ],
      help: 'Two equal uncorrelated sources make 3.01 dB; the same signal arriving twice in phase makes 6.02 dB.',
    },
  ],
  results: [
    { id: 'totalDb', tone: 'teal', label: 'Total', format: 'fixed2', unit: 'dB', primary: true },
    { id: 'overLoudest', tone: 'slate', label: 'Above the loudest one', format: 'fixed2', unit: 'dB' },
    { id: 'counted', tone: 'slate', label: 'Levels counted', format: 'int' },
  ],
  evaluate(values) {
    const factor = Math.round(values.modeIndex) === 1 ? 20 : 10
    const levels = Array.from({ length: SUMMATION_SLOTS }, (_, index) => values[`level${index + 1}Db`])
      .filter((level) => Number.isFinite(level))

    if (levels.length === 0) return { totalDb: null, overLoudest: null, counted: 0 }

    const sum = levels.reduce((total, level) => total + Math.pow(10, level / factor), 0)
    const totalDb = factor * Math.log10(sum)
    return {
      totalDb,
      overLoudest: totalDb - Math.max(...levels),
      counted: levels.length,
    }
  },
  refusal(values) {
    const any = Array.from({ length: SUMMATION_SLOTS }, (_, index) => values[`level${index + 1}Db`]).some(
      (level) => Number.isFinite(level),
    )
    return any ? null : 'Enter at least one level.'
  },
}
