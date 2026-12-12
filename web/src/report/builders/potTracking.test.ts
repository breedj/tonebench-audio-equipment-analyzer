import { describe, expect, it } from 'vitest'
import type { PotTrackingBinJson } from '../../api/client'
import { DEFAULT_POT_TRACKING_DISPLAY, potTrackingAnnotationsFromParams } from '../../potTracking/display'
import { reportElementsForKind } from '../elements'
import type { ReportSubject } from '../types'
import { reportViewsForKind } from '../views'
import { chapterSections } from './index'
import { potTrackingMeasurementSections, potTrackingSettingsRows } from './potTracking'

const params = JSON.stringify({
  frequencyHz: 1000,
  effectiveFrequencyHz: 1001.953125,
  levelValue: -20,
  levelUnit: 'Dbv',
  fftSize: 8192,
  sampleRateHz: 48000,
  referenceMode: 'AtStart',
  storedReferenceLeftGainDb: null,
  storedReferenceRightGainDb: null,
  floorMarginDb: 30,
  binWidthDb: 0.5,
  toleranceDb: 1,
  toleranceDownToDb: -60,
  generatorAmpDbv: -20,
  referenceLeftDbv: -20.01,
  referenceRightDbv: -19.71,
  inputRangeDbv: 0,
  discardedRecords: 2,
  warning: null,
})

function bin(attenuationDb: number, meanErrorDb: number): PotTrackingBinJson {
  return { attenuationDb, meanErrorDb, minErrorDb: meanErrorDb - 0.05, maxErrorDb: meanErrorDb + 0.05, count: 3 }
}

/** 0 to −70 dB in 0.5 dB bins, the error the simulator's pot has: (a/−50)³. */
const bins: PotTrackingBinJson[] = Array.from({ length: 141 }, (_, i) => {
  const a = -i * 0.5
  return bin(a, (a / -50) ** 3)
})

function subject(over: Partial<ReportSubject> = {}, data: Partial<Extract<ReportSubject['data'], { kind: 'potTracking' }>> = {}): ReportSubject {
  return {
    id: 'live',
    resultId: null,
    typeId: 1,
    kind: 'PotTracking',
    typeName: 'Volume pot',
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
      kind: 'potTracking',
      bins,
      binWidthDb: 0.5,
      deepestValidDb: -70,
      reference: null,
      pointCount: 400,
      validCount: 360,
      invalidCount: 40,
      display: { ...DEFAULT_POT_TRACKING_DISPLAY },
      annotations: [],
      ...data,
    },
    ...over,
  }
}

describe('potTrackingSettingsRows', () => {
  it('labels the run the way the config panel does, naming the tone that played', () => {
    expect(Object.fromEntries(potTrackingSettingsRows(params).map((r) => [r.label, r.value]))).toEqual({
      Tone: '1.00 kHz on both outputs',
      Level: '−20 dBV',
      Record: '8192-point Hann at 48.0 kHz (5.9 readings a second)',
      Reference: 'Measured at the start of the run',
      'Reference levels': 'L −20.01 dBV · R −19.71 dBV',
      'Floor margin': '30 dB',
      'Bin width': '0.5 dB',
      'Input range (held)': '0 dBV',
      'Generator level': '−20.00 dBV',
      'Records discarded': '2 (a stream break or a range step inside the record)',
    })
  })

  it('returns nothing for JSON it cannot read', () => {
    expect(potTrackingSettingsRows('{')).toEqual([])
  })
})

describe('potTrackingMeasurementSections', () => {
  it('judges the curve against the tolerance on the display, and says where it fails', () => {
    const [verdict, table] = potTrackingMeasurementSections(subject())
    expect(verdict.kind).toBe('keyValues')
    const rows = Object.fromEntries((verdict as { rows: { label: string; value: string }[] }).rows.map((r) => [r.label, r.value]))
    expect(rows.Tolerance).toBe('±1 dB down to −60.0 dB')
    expect(rows.Verdict.startsWith('Fail — ')).toBe(true)
    // (60/50)³ = 1.728 at the deepest bin inside the range.
    expect(rows['Largest error in range']).toBe('+1.73 dB at −60.0 dB')
    expect(rows['Largest error anywhere']).toBe('+2.74 dB at −70.0 dB')
    expect(rows['Followed down to']).toBe('−70.0 dB')
    expect(rows['Outside the tolerance']).toBe('20 bins, from −50.5 dB to −60.0 dB')

    expect(table).toMatchObject({ kind: 'table', title: 'Error at attenuation' })
    const cells = (table as { cells: string[][] }).cells
    expect(cells[0]).toEqual(['0.0 dB', '0.0 dB', '0.00 dB'])
    expect(cells[3]).toEqual(['−30.0 dB', '−30.0 dB', '+0.22 dB'])
  })

  it('re-judges the same curve under a wider tolerance, as the screen does', () => {
    const [verdict] = potTrackingMeasurementSections(subject({}, { display: { ...DEFAULT_POT_TRACKING_DISPLAY, toleranceDb: 2 } }))
    const rows = (verdict as { rows: { label: string; value: string }[] }).rows
    expect(rows.find((r) => r.label === 'Verdict')!.value.startsWith('Pass — ')).toBe(true)
    expect(rows.some((r) => r.label === 'Outside the tolerance')).toBe(false)
  })

  it('says "not reached" for an attenuation the curve never got to', () => {
    const shallow = bins.filter((b) => b.attenuationDb >= -35)
    const [verdict, table] = potTrackingMeasurementSections(subject({}, { bins: shallow, deepestValidDb: -35 }))
    const rows = (verdict as { rows: { label: string; value: string }[] }).rows
    expect(rows.find((r) => r.label === 'Verdict')!.value.startsWith('Not reached — ')).toBe(true)
    expect((table as { cells: string[][] }).cells[6]).toEqual(['−60.0 dB', 'not reached', '—'])
  })

  it('prints a line rather than an empty table when nothing was measured', () => {
    expect(potTrackingMeasurementSections(subject({}, { bins: [] }))).toEqual([
      { kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' },
    ])
  })
})

describe('the potentiometer-tracking chapter', () => {
  it('is dispatched by kind, and carries the stored run warning', () => {
    const warned = subject({ paramsJson: JSON.stringify({ ...JSON.parse(params), warning: 'The input range stepped up.' }) })
    const sections = chapterSections(warned, ['settings', 'measurements'])
    expect(sections[0]).toMatchObject({ kind: 'keyValues', title: 'Settings' })
    expect(sections[1]).toEqual({ kind: 'callout', title: 'Run warning.', text: 'The input range stepped up.' })
    expect(sections[2]).toMatchObject({ kind: 'keyValues', title: 'Measurements' })
  })

  it('prints the tracking chart’s notes as a table in its own quantities', () => {
    const annotations = potTrackingAnnotationsFromParams(
      JSON.stringify({ chartAnnotations: [{ id: 1, style: 'Point', text: 'wiper noise', view: 'PotTracking', x: -42, y: 0.8, xQuantity: 'attenuationDb', yQuantity: 'trackingErrorDb' }] }),
    )
    expect(annotations).toHaveLength(1)
    const sections = chapterSections(subject({}, { annotations }), ['annotations'])
    expect(sections[0]).toMatchObject({ kind: 'table', title: 'Annotations' })
    const text = JSON.stringify(sections[0])
    expect(text).toContain('wiper noise')
    expect(text).toContain('Attenuation')
    expect(text).toContain('Tracking error')
  })

  it('offers one combinable view, and annotations like every other kind', () => {
    expect(reportViewsForKind('PotTracking')).toEqual([{ id: 'PotTracking', label: 'Tracking error', combinable: true }])
    expect(reportElementsForKind('PotTracking').map((e) => e.id)).toEqual(['chart', 'description', 'settings', 'annotations', 'measurements'])
  })
})
