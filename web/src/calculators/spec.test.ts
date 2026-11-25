import { describe, expect, it } from 'vitest'
import {
  clampFieldValue,
  defaultValues,
  formatCalcResult,
  roundToPrecision,
  type CalcField,
  type CalcFormat,
  type CalcResult,
  type CalculatorSpec,
} from './spec'

const FIELD: CalcField = { id: 'x', label: 'X', default: 1 }

describe('a calculator’s defaults', () => {
  it('is every field at its own default, blank ones included', () => {
    const spec: CalculatorSpec = {
      fields: [
        { id: 'a', label: 'A', default: 3 },
        { id: 'b', label: 'B', default: Number.NaN, blankable: true },
      ],
      results: [],
      explain: { formulas: ['x = y'], text: 'A fixture.' },
      evaluate: () => ({}),
    }
    const values = defaultValues(spec)
    expect(values.a).toBe(3)
    expect(Number.isNaN(values.b)).toBe(true)
  })
})

describe('clamping a typed figure', () => {
  it('brings it inside the field’s own bounds', () => {
    const bounded: CalcField = { ...FIELD, min: 1, max: 10 }
    expect(clampFieldValue(bounded, 0)).toBe(1)
    expect(clampFieldValue(bounded, 50)).toBe(10)
    expect(clampFieldValue(bounded, 5)).toBe(5)
  })

  it('leaves a field with no bounds alone, in either direction', () => {
    expect(clampFieldValue(FIELD, -1e9)).toBe(-1e9)
    expect(clampFieldValue(FIELD, 1e9)).toBe(1e9)
  })

  /**
   * The load-bearing case: a blankable box is empty while it is being retyped, and an empty
   * `v-model.number` box yields `''`. Clamping that to the floor would make the box impossible to
   * clear, which is exactly the gesture a relation calculator is driven by.
   */
  it('passes a blank box through untouched, so it can stay blank', () => {
    const bounded: CalcField = { ...FIELD, min: 1 }
    expect(Number.isNaN(clampFieldValue(bounded, Number.NaN))).toBe(true)
  })
})

describe('writing a result', () => {
  const resultWith = (format: CalcFormat, unit?: string): CalcResult => ({
    id: 'r',
    label: 'R',
    format,
    unit,
  })

  it('says n/a for absent, rather than a zero or a NaN', () => {
    expect(formatCalcResult(null, resultWith('si', 'V'))).toBe('n/a')
    expect(formatCalcResult(Number.NaN, resultWith('si', 'V'))).toBe('n/a')
    expect(formatCalcResult(Number.POSITIVE_INFINITY, resultWith('si', 'V'))).toBe('n/a')
  })

  it('passes a written answer through, with no unit stuck on the end', () => {
    // The `text` escape: a nearest standard resistor or a note name is already a whole answer.
    expect(formatCalcResult('4.7 kΩ (E24)', resultWith('si', 'Ω'))).toBe('4.7 kΩ (E24)')
  })

  /**
   * Every format dispatches to a formatter the app already has. Pinned so a format nobody
   * implemented fails here rather than printing a raw double on screen — and so that a figure
   * written on a calculator is written the way the panels write it.
   */
  it('dispatches every format to the app’s own formatter', () => {
    expect(formatCalcResult(0.5012, resultWith('si', 'V'))).toBe('501.2 mV')
    expect(formatCalcResult(1000, resultWith('hz'))).toBe('1.00 kHz')
    expect(formatCalcResult(-6.0206, resultWith('db'))).toBe('-6.02 dB')
    expect(formatCalcResult(8, resultWith('ohms'))).toBe('8.000 Ω')
    expect(formatCalcResult(0.5, resultWith('vrms'))).toBe('500.0 mVrms')
    expect(formatCalcResult(1e-3, resultWith('henries'))).toBe('1.000 mH')
    expect(formatCalcResult(1e-6, resultWith('farads'))).toBe('1.000 µF')
    expect(formatCalcResult(2.5, resultWith('fixed1', 'm'))).toBe('2.5 m')
    expect(formatCalcResult(2.5, resultWith('fixed2', 'm'))).toBe('2.50 m')
    expect(formatCalcResult(2.5, resultWith('fixed3', 'm'))).toBe('2.500 m')
    expect(formatCalcResult(2.4, resultWith('int', 'turns'))).toBe('2 turns')
  })

  it('defaults to the SI ladder, which is what a figure of unknown magnitude wants', () => {
    expect(formatCalcResult(0.0012, { id: 'r', label: 'R', unit: 'W' })).toBe('1.200 mW')
  })

  /**
   * A percentage has to carry distortion figures, which run from 0.00008 % on a loopback to 48 % on
   * a square wave — seven decades, so a fixed number of decimals cannot serve both ends.
   */
  it('writes a percentage at its own magnitude', () => {
    expect(formatCalcResult(48.34, resultWith('percent'))).toBe('48.34 %')
    expect(formatCalcResult(1.5, resultWith('percent'))).toBe('1.500 %')
    expect(formatCalcResult(0.05, resultWith('percent'))).toBe('0.0500 %')
    expect(formatCalcResult(0.00008, resultWith('percent'))).toBe('0.0000800 %')
    expect(formatCalcResult(0, resultWith('percent'))).toBe('0 %')
  })
})

describe('rounding for a box', () => {
  it('keeps four significant figures by default, over any magnitude', () => {
    expect(roundToPrecision(0.123456789)).toBe(0.1235)
    expect(roundToPrecision(123456.789)).toBe(123500)
    expect(roundToPrecision(-5.99984)).toBe(-6)
  })

  it('leaves zero and the non-finite alone', () => {
    expect(roundToPrecision(0)).toBe(0)
    expect(Number.isNaN(roundToPrecision(Number.NaN))).toBe(true)
  })
})
