import { describe, expect, it } from 'vitest'
import type { InputNoiseReadings } from '../../api/client'
import { DEFAULT_INPUT_NOISE_DISPLAY } from '../../inputNoise/display'
import { inputNoiseRows } from '../../inputNoise/readings'
import type { ReportSubject } from '../types'
import { inputNoiseMeasurementSections, inputNoiseSections, inputNoiseSettingsRows } from './inputNoise'

const READINGS: InputNoiseReadings = {
  gainAt1kDb: 35.2,
  outputNoiseDbv: -78,
  outputNoiseADbv: -82,
  einDbv: -113.2,
  einADbv: -117.2,
  einDensityAt1kDbv: -157,
  referredThrough1kDbv: -113.2,
  referredThrough1kADbv: -117.2,
  snrDb: 67.2,
  snrADb: 71.2,
  noiseResistanceOhms: 12000,
  columnsNearFloor: 0,
}

function subject(over: Partial<ReportSubject> = {}): ReportSubject {
  return {
    kind: 'InputNoise',
    paramsJson: JSON.stringify({
      startFreqHz: 20,
      endFreqHz: 20000,
      stepsPerOctave: 3,
      levelValue: -46,
      levelUnit: 'Dbv',
      measureLeft: true,
      measureRight: false,
      sampleRateHz: 48000,
      noiseFftSize: 65536,
      noiseAverageCount: 32,
      bandLowHz: 20,
      bandHighHz: 20000,
      nominalInputMv: 5,
      excludeMains: true,
      mainsFrequencyHz: 50,
      noiseInputRangeDbv: -12,
      floorMeasured: true,
    }),
    data: {
      kind: 'inputNoise',
      curves: {
        columnHz: [1000],
        left: { gainFreqHz: [1000], gainDb: [35.2], outputDbv: [-120], inputDbv: [-155], floorDbv: [-160], readings: READINGS },
        right: null,
      },
      bandLowHz: 20,
      bandHighHz: 20000,
      nominalInputMv: 5,
      display: { ...DEFAULT_INPUT_NOISE_DISPLAY },
      annotations: [],
    },
    ...over,
  } as ReportSubject
}

describe('the input-noise report chapter', () => {
  it('labels the settings the way the panel does', () => {
    const rows = Object.fromEntries(inputNoiseSettingsRows(subject().paramsJson).map((r) => [r.label, r.value]))
    expect(rows['Generator level']).toBe('−46 dBV')
    expect(rows['Inputs']).toBe('Left')
    expect(rows['Noise record']).toBe('65536-point Hann at 48.0 kHz, 32 averages')
    expect(rows['Band']).toBe('20 Hz – 20 kHz')
    expect(rows['Nominal input']).toBe('5 mV')
    expect(rows['Mains hum']).toContain('50 Hz')
    expect(rows['Input range (noise, held)']).toBe('-12 dBV')
    expect(rows['Analyzer floor']).toBe('Captured at the same range')
  })

  it('prints the Measurements tab’s own rows, one column per input measured', () => {
    const [table] = inputNoiseMeasurementSections(subject())
    expect(table.kind).toBe('table')
    if (table.kind !== 'table') return
    expect(table.headers).toEqual(['Reading', 'Left'])
    const screen = inputNoiseRows(READINGS, null, { lowHz: 20, highHz: 20000 }, 5)
    expect(table.cells).toEqual(screen.map((r) => [r.label, r.left]))
  })

  it('says so when nothing was measured, rather than printing a table of dashes', () => {
    const empty = subject({ data: { ...(subject().data as object), curves: null } as ReportSubject['data'] })
    expect(inputNoiseMeasurementSections(empty)).toEqual([{ kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' }])
  })

  it('prints only the sections chosen', () => {
    const titles = inputNoiseSections(subject(), ['measurements']).map((s) => ('title' in s ? s.title : null))
    expect(titles).toContain('Measurements')
    expect(titles).not.toContain('Settings')
  })
})
