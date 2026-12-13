import { describe, expect, it } from 'vitest'
import type { MonitorPoint } from '../../api/client'
import { DEFAULT_MONITOR_DISPLAY } from '../../monitor/display'
import type { ReportSubject } from '../types'
import { monitorMeasurementSections, monitorSections, monitorSettingsRows } from './monitor'

const params = JSON.stringify({
  stimulus: 'Tone',
  frequencyHz: 1000,
  effectiveFrequencyHz: 996.09375,
  levelValue: -20,
  levelUnit: 'Dbv',
  generateLeft: true,
  generateRight: true,
  intervalS: 5,
  durationS: 1800,
  fftSize: 32768,
  sampleRateHz: 48000,
  averageCount: 4,
  inputRangeDbv: 0,
  elapsedS: 1800,
  rangeSteps: 0,
  discardedReadings: 2,
})

/** A 60 s warm-up from 1 dB low, a reading every 5 s for half an hour. */
const points: MonitorPoint[] = Array.from({ length: 361 }, (_, i) => {
  const t = i * 5
  const levelDbv = -20 - Math.exp(-t / 60)
  return {
    elapsedS: t,
    left: { levelDbv, frequencyHz: 996.09, thdPercent: 0.2, thdNPercent: 0.21, snrDb: 100, h2Dbc: -54, h3Dbc: -90, noiseDbvPerRootHz: -150 },
    right: null,
    inputRangeDbv: 0,
    suspect: i === 3,
  }
})

function subject(): ReportSubject {
  return {
    id: 'live',
    resultId: null,
    typeId: 1,
    kind: 'Monitor',
    typeName: 'Warm-up',
    resultName: null,
    projectName: 'Bench',
    typeNotes: null,
    resultNotes: null,
    paramsJson: params,
    timestampUtc: null,
    facts: [],
    sampleRateHz: 48000,
    detail: null,
    data: {
      kind: 'monitor',
      points,
      toneOn: true,
      rangeSteps: 0,
      discardedReadings: 2,
      display: { ...DEFAULT_MONITOR_DISPLAY, tolerances: {} },
      annotations: [],
    },
  }
}

describe('monitorSettingsRows', () => {
  it('labels the run the way the config panel does, naming the tone that played', () => {
    expect(Object.fromEntries(monitorSettingsRows(params).map((r) => [r.label, r.value]))).toMatchObject({
      Tone: '996.1 Hz on both outputs',
      Level: '−20 dBV',
      Interval: '5 s',
      Duration: '30:00',
      Record: '32768-point Hann at 48.0 kHz, 4 averages a reading',
      'Readings retaken': '2 (a stream break or a range step inside the record)',
    })
  })

  it('says the generator was off rather than naming a tone', () => {
    const rows = monitorSettingsRows(JSON.stringify({ stimulus: 'Off', intervalS: 10, durationS: 0 }))
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ['Stimulus', 'Generator off'],
      ['Interval', '10 s'],
      ['Duration', 'Until stopped'],
    ])
  })
})

describe('monitorMeasurementSections', () => {
  it('prints the screen’s figures, with the settle time against the tolerance on screen', () => {
    const [table, note] = monitorMeasurementSections(subject())
    expect(table.kind).toBe('table')
    if (table.kind !== 'table') return
    const level = table.cells!.find((c) => c[0] === 'Level')!
    // τ·ln(1/0.05) = 180 s: the first reading on the 5 s grid past it.
    expect(level[8]).toBe('3 min (±0.05 dBV)')
    expect(level[4]).toBe('+1.000 dBV')
    expect(note.kind === 'paragraph' && note.text).toContain('1 of them suspect')
  })

  it('says nothing was measured rather than printing an empty table', () => {
    const s = subject()
    if (s.data.kind === 'monitor') s.data.points = []
    expect(monitorMeasurementSections(s)).toEqual([{ kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' }])
  })

  it('leaves out what was not chosen', () => {
    expect(monitorSections(subject(), ['settings']).some((s) => s.title === 'Measurements')).toBe(false)
  })
})
