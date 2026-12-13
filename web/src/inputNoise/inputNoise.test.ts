import { describe, expect, it } from 'vitest'
import type { InputNoiseCurves, InputNoiseReadings } from '../api/client'
import {
  DEFAULT_INPUT_NOISE_DISPLAY,
  inputNoiseDisplayFromParams,
  inputNoiseDisplayToParams,
  type InputNoiseDisplay,
} from './display'
import {
  DBU_OVER_DBV,
  densityDbv,
  densityNv,
  formatDensity,
  formatNoiseLevel,
  formatVolts,
  inputNoiseChips,
  inputNoiseRows,
} from './readings'
import { densityWindow, gainWindow, inputNoiseChartSeries } from './series'

const display = (over: Partial<InputNoiseDisplay> = {}): InputNoiseDisplay => ({ ...DEFAULT_INPUT_NOISE_DISPLAY, ...over })

function readings(over: Partial<InputNoiseReadings> = {}): InputNoiseReadings {
  return {
    gainAt1kDb: 40,
    outputNoiseDbv: -80,
    outputNoiseADbv: -84,
    einDbv: -120,
    einADbv: -124,
    einDensityAt1kDbv: -160,
    referredThrough1kDbv: -120,
    referredThrough1kADbv: -124,
    snrDb: 74,
    snrADb: 78,
    noiseResistanceOhms: 6000,
    columnsNearFloor: null,
    ...over,
  }
}

function curves(): InputNoiseCurves {
  return {
    columnHz: [100, 1000, 10000],
    left: {
      gainFreqHz: [50, 1000, 15000],
      gainDb: [60, 40, null],
      outputDbv: [-120, -130, -140],
      inputDbv: [-180, -170, -160],
      floorDbv: [-165, -165, -165],
      readings: readings(),
    },
    right: null,
  }
}

describe('density units', () => {
  it('reads 1 nV/√Hz as −180 dBV/√Hz and back', () => {
    expect(densityNv(-180)).toBeCloseTo(1, 12)
    expect(densityDbv(1)).toBeCloseTo(-180, 12)
    expect(densityDbv(densityNv(-153.7))).toBeCloseTo(-153.7, 12)
  })

  it('writes a 1 kΩ resistor’s 4.0 nV/√Hz with two decimals, a decade up with one', () => {
    expect(formatDensity(densityDbv(4.0))).toBe('4.00 nV/√Hz')
    expect(formatDensity(densityDbv(40))).toBe('40.0 nV/√Hz')
    expect(formatDensity(null)).toBe('—')
  })

  it('writes a level in the unit a meter would, and in dBV and dBu', () => {
    expect(formatVolts(-120)).toBe('1.00 µV')
    expect(formatVolts(-40)).toBe('10.0 mV')
    expect(formatNoiseLevel(-120)).toBe(`1.00 µV · -120.0 dBV · ${(-120 + DBU_OVER_DBV).toFixed(1)} dBu`)
    expect(DBU_OVER_DBV).toBeCloseTo(20 * Math.log10(1 / Math.sqrt(0.6)), 12)
  })
})

describe('the readings', () => {
  it('lists every figure for each input, with a dash where an input was not measured', () => {
    const rows = inputNoiseRows(readings(), null, { lowHz: 20, highHz: 20000 }, 5)
    expect(rows.map((r) => r.label)).toContain('S/N re 5 mV (A)')
    expect(rows.every((r) => r.right === '—')).toBe(true)
    expect(rows.find((r) => r.label === 'Gain at 1 kHz')?.left).toBe('40.00 dB')
    expect(rows.find((r) => r.label === 'Noise resistance')?.left).toBe('6.00 kΩ')
    expect(rows.find((r) => r.label === 'Columns near floor')?.left).toBe('—')
    expect(rows.find((r) => r.label === 'Input noise')?.title).toContain('20 Hz – 20 kHz')
  })

  it('quotes three chips, each a dash with nothing measured', () => {
    expect(inputNoiseChips(readings()).map((c) => c.value)).toEqual(['0.631 µV', '10.0 nV/√Hz', '78.0 dB'])
    expect(inputNoiseChips(null).map((c) => c.value)).toEqual(['—', '—', '—'])
  })
})

describe('the chart series', () => {
  it('puts the density columns and the gain points on one x array, null where a grid has none', () => {
    const { x, columns } = inputNoiseChartSeries([{ run: 'live', curves: curves() }], display({ unit: 'dbv' }))
    expect(x).toEqual([50, 100, 1000, 10000, 15000])
    const density = columns.find((c) => c.kind === 'density')!
    expect(density.data).toEqual([null, -180, -170, -160, null])
    const gain = columns.find((c) => c.kind === 'gain')!
    expect(gain.data).toEqual([60, null, 40, null, null])
  })

  it('draws the output density when that is the trace, in nV when that is the unit', () => {
    const { columns } = inputNoiseChartSeries([{ run: 'live', curves: curves() }], display({ trace: 'output', unit: 'nv', showGain: false, showFloor: false }))
    expect(columns).toHaveLength(1)
    expect(columns[0].data[1]).toBeCloseTo(densityNv(-120), 9)
  })

  it('draws the floor of the live run only, and leaves out an input switched off', () => {
    const shown = inputNoiseChartSeries(
      [
        { run: 'live', curves: curves() },
        { run: 7, curves: curves() },
      ],
      display(),
    ).columns
    expect(shown.filter((c) => c.kind === 'floor').map((c) => c.run)).toEqual(['live'])
    expect(inputNoiseChartSeries([{ run: 'live', curves: curves() }], display({ showLeft: false })).columns).toEqual([])
  })

  it('fits the density axis to the curves: 10 dB steps in dBV, whole decades in nV', () => {
    const dbv = inputNoiseChartSeries([{ run: 'live', curves: curves() }], display({ unit: 'dbv', showFloor: false }))
    expect(densityWindow(dbv.columns, display({ unit: 'dbv' }))).toEqual({ min: -190, max: -150 })
    const nv = inputNoiseChartSeries([{ run: 'live', curves: curves() }], display({ unit: 'nv', showFloor: false }))
    const w = densityWindow(nv.columns, display({ unit: 'nv' }))
    expect(w.min).toBeCloseTo(1, 9)
    expect(w.max).toBeCloseTo(100, 9)
  })

  it('holds a typed window in dBV/√Hz whatever the unit', () => {
    expect(densityWindow([], display({ yAuto: false, unit: 'dbv', yTop: -130, yBottom: -170 }))).toEqual({ min: -170, max: -130 })
    const nv = densityWindow([], display({ yAuto: false, unit: 'nv', yTop: -160, yBottom: -180 }))
    expect(nv.min).toBeCloseTo(1, 9)
    expect(nv.max).toBeCloseTo(10, 9)
  })

  it('fits the gain axis to the gain points', () => {
    const { columns } = inputNoiseChartSeries([{ run: 'live', curves: curves() }], display())
    expect(gainWindow(columns)).toEqual({ min: 30, max: 70 })
  })
})

describe('the stored display', () => {
  it('round-trips every field', () => {
    const shown = display({ trace: 'output', unit: 'dbv', showGain: false, freqFromHz: 10, freqToHz: 40000, yAuto: false, yTop: -100, yBottom: -170 })
    expect(inputNoiseDisplayFromParams(JSON.stringify(inputNoiseDisplayToParams(shown)))).toEqual(shown)
  })

  it('opens a type with nothing stored on the defaults, and ignores a window that is upside down', () => {
    expect(inputNoiseDisplayFromParams('{}')).toEqual(DEFAULT_INPUT_NOISE_DISPLAY)
    expect(inputNoiseDisplayFromParams('not json')).toEqual(DEFAULT_INPUT_NOISE_DISPLAY)
    const flipped = inputNoiseDisplayFromParams(JSON.stringify({ chartFreqFromHz: 20000, chartFreqToHz: 20 }))
    expect([flipped.freqFromHz, flipped.freqToHz]).toEqual([20, 20000])
  })
})
