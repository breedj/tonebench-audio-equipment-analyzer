import { describe, expect, it } from 'vitest'
import type { WowFlutterChannel } from '../../api/client'
import { DEFAULT_WOW_FLUTTER_DISPLAY } from '../../wowFlutter/display'
import { wowFlutterRows } from '../../wowFlutter/readings'
import type { ReportSubject } from '../types'
import { wowFlutterMeasurementSections, wowFlutterSections, wowFlutterSettingsRows } from './wowFlutter'

const LEFT: WowFlutterChannel = {
  readings: {
    meanFrequencyHz: 3159.45,
    speedErrorPercent: 0.3,
    driftPercent: 0.004,
    weighted2SigmaPercent: 0.0997,
    weightedRmsPercent: 0.0707,
    weightedPeakPercent: 0.1,
    unweightedPeakPercent: 0.12,
    unweightedRmsPercent: 0.08,
    wowRmsPercent: 0.0707,
    flutterRmsPercent: 0.035,
    analysedSeconds: 26.5,
    invalidSeconds: 0,
    dropouts: 0,
  },
  carrierLevelDbv: -20,
  timeS: [0, 1],
  unweightedMin: [-0.1, -0.1],
  unweightedMax: [0.1, 0.1],
  weightedMin: [-0.05, -0.05],
  weightedMax: [0.05, 0.05],
  spectrumHz: [0.5556, 9.6],
  spectrumPercent: [0.1, 0.05],
  peaks: [
    { frequencyHz: 0.5556, percent: 0.1 },
    { frequencyHz: 9.6, percent: 0.05 },
  ],
  spectrumResolutionHz: 0.15,
}

function subject(over: Partial<ReportSubject> = {}): ReportSubject {
  return {
    kind: 'WowFlutter',
    paramsJson: JSON.stringify({
      carrierHz: 3150,
      source: 'Record',
      levelValue: -10,
      levelUnit: 'Dbv',
      readLeft: true,
      readRight: false,
      durationS: 30,
      sampleRateHz: 48000,
      inputRangeDbv: -12,
    }),
    data: {
      kind: 'wowFlutter',
      left: LEFT,
      right: null,
      carrierHz: 3150,
      display: { ...DEFAULT_WOW_FLUTTER_DISPLAY, rpm: '33' },
      annotations: [],
    },
    ...over,
  } as ReportSubject
}

describe('the wow and flutter report chapter', () => {
  it('labels the settings the way the panel does', () => {
    const rows = Object.fromEntries(wowFlutterSettingsRows(subject().paramsJson).map((r) => [r.label, r.value]))
    expect(rows['Test tone']).toBe('3150.00 Hz')
    expect(rows['Source']).toBe('Record or tape (generator off)')
    expect(rows['Duration']).toBe('30 s')
    expect(rows['Inputs']).toBe('Left')
    expect(rows['Input range']).toBe('-12 dBV')
    expect(rows['Weighting']).toContain('CCIR 409')
  })

  it('says what a played tone was played at, and an open-ended run as such', () => {
    const played = { carrierHz: 3149.41, source: 'PlayTone', levelValue: -10, levelUnit: 'Dbv', durationS: 0, generatorDbv: -10 }
    const rows = Object.fromEntries(wowFlutterSettingsRows(JSON.stringify(played)).map((r) => [r.label, r.value]))
    expect(rows['Source']).toBe('Played by the analyzer at −10 dBV')
    expect(rows['Duration']).toBe('Until stopped')
  })

  it('names the file a run played, and its level', () => {
    const played = { carrierHz: 3150, source: 'PlayFile', levelValue: -10, levelUnit: 'Dbv', durationS: 30, generatorDbv: -10, filePath: 'C:\\bench\\fm-3150Hz.wav' }
    const rows = Object.fromEntries(wowFlutterSettingsRows(JSON.stringify(played)).map((r) => [r.label, r.value]))
    expect(rows['Source']).toBe('File fm-3150Hz.wav played by the analyzer at −10 dBV rms')
  })

  it('prints the Measurements tab’s own rows and the largest lines, named by rotation', () => {
    const [table, lines, note] = wowFlutterMeasurementSections(subject())
    expect(table.kind).toBe('table')
    if (table.kind !== 'table' || lines.kind !== 'table') return
    expect(table.headers).toEqual(['Reading', 'Left'])
    expect(table.cells?.map((c) => c[0])).toEqual(wowFlutterRows(LEFT, null).map((r) => r.label))
    expect(lines.title).toBe('Largest lines · Left')
    expect(lines.cells?.[0]).toEqual(['0.556 Hz', '0.100 %', '1× rotation'])
    expect(note.kind).toBe('paragraph')
    if (note.kind === 'paragraph') expect(note.text).toContain('quasi-peak meter reading is not given')
  })

  it('says nothing was measured rather than printing an empty table', () => {
    const empty = subject({ data: { ...(subject().data as object), left: null, right: null } as ReportSubject['data'] })
    expect(wowFlutterMeasurementSections(empty)).toEqual([{ kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' }])
  })

  it('prints only the elements asked for', () => {
    expect(wowFlutterSections(subject(), ['settings']).map((s) => s.title)).toEqual(['Settings'])
  })
})
