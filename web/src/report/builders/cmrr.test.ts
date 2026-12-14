import { describe, expect, it } from 'vitest'
import type { CmrrCurves } from '../../api/client'
import { DEFAULT_CMRR_DISPLAY } from '../../cmrr/display'
import { cmrrRows } from '../../cmrr/readings'
import type { ReportSubject } from '../types'
import { cmrrMeasurementSections, cmrrSections, cmrrSettingsRows } from './cmrr'

const CURVES: CmrrCurves = {
  freqHz: [50, 1000, 10000],
  left: { differentialGainDb: [0, 0, 0], commonModeGainDb: [-70, -70, -100], floored: [false, false, true] },
  right: null,
}

function subject(over: Partial<ReportSubject> = {}): ReportSubject {
  return {
    kind: 'Cmrr',
    paramsJson: JSON.stringify({
      startFreqHz: 20,
      endFreqHz: 20000,
      stepsPerOctave: 3,
      differentialLevelValue: -20,
      differentialLevelUnit: 'Dbv',
      commonModeLevelValue: 0,
      commonModeLevelUnit: 'Dbv',
      measureLeft: true,
      measureRight: false,
      sampleRateHz: 48000,
      commonModeDriveDbv: -6.0206,
      outputBalanced: true,
      differentialInputRangeDbv: 0,
      commonModeInputRangeDbv: -12,
    }),
    data: {
      kind: 'cmrr',
      curves: CURVES,
      commonModeDriveDbv: -6.0206,
      outputBalanced: true,
      mainsHz: 50,
      display: { ...DEFAULT_CMRR_DISPLAY },
      annotations: [],
    },
    ...over,
  } as ReportSubject
}

describe('the CMRR report chapter', () => {
  it('labels the settings the way the panel does, and says what the tied pair was driven at', () => {
    const rows = Object.fromEntries(cmrrSettingsRows(subject().paramsJson).map((r) => [r.label, r.value]))
    expect(rows['Sweep']).toBe('20 Hz – 20 kHz, 3 per octave')
    expect(rows['Differential level']).toBe('−20 dBV')
    expect(rows['Common-mode level']).toBe('0 dBV')
    expect(rows['Common-mode drive (tied pair)']).toBe('−6.02 dBV, OUT+ of a balanced output')
    expect(rows['Inputs']).toBe('Left')
    expect(rows['Input range (common mode)']).toBe('-12 dBV')
  })

  it('prints the Measurements tab’s own rows, one column per input measured', () => {
    const [table] = cmrrMeasurementSections(subject())
    expect(table.kind).toBe('table')
    if (table.kind !== 'table') return
    expect(table.headers).toEqual(['Reading', 'Left'])
    const screen = cmrrRows(CURVES, 50)
    expect(table.cells).toEqual(screen.map((r) => [r.label, r.left]))
    expect(table.cells![2][1]).toBe('≥ 100.0 dB')
  })

  it('says so when nothing was measured', () => {
    const empty = subject({ data: { ...(subject().data as Extract<ReportSubject['data'], { kind: 'cmrr' }>), curves: null } })
    expect(cmrrMeasurementSections(empty)).toEqual([{ kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' }])
  })

  it('includes only the elements asked for', () => {
    const titles = cmrrSections(subject(), ['measurements']).map((s) => ('title' in s ? s.title : undefined))
    expect(titles).toContain('Measurements')
    expect(titles).not.toContain('Settings')
  })
})
