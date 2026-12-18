import { describe, expect, it } from 'vitest'
import type { ThdSweepPoint } from '../../api/client'
import { IMD_VS_AMPLITUDE_KIND, THD_VS_AMPLITUDE_KIND, THD_VS_FREQUENCY_KIND } from '../../measurements/kinds'
import { defaultSweepDisplay } from '../../sweep/display'
import type { ReportSubject } from '../types'
import { chapterSections } from './index'
import { noiseModulationSections, sweepLoadOhmsFromParams, sweepMeasurementSections, sweepSections, sweepSettingsRows, type SweepReportData } from './sweep'

function rowsToObject(rows: { label: string; value: string }[]) {
  return Object.fromEntries(rows.map((r) => [r.label, r.value]))
}

function point(overrides: Partial<ThdSweepPoint> = {}): ThdSweepPoint {
  return {
    freqHz: 1000,
    channel: 0,
    fundamentalDbv: -20,
    gainDb: -0.3,
    powerWatt: 0.00125,
    thdPercent: 0.4,
    thdNPercent: 0.5,
    snrDb: 90,
    harmonicPercent: [0.3, 0.1, 0.02, 0.001],
    d6PlusPercent: 0.005,
    noisePercent: 0.001,
    generatorDbv: -20,
    previewFft: null,
    previewScope: null,
    normalizedThdPercent: null,
    normalizedHarmonicPercent: null,
    normalizedD6PlusPercent: null,
    ...overrides,
  }
}

const frequencyParams = JSON.stringify({
  startFreqHz: 20,
  endFreqHz: 20000,
  stepsPerOctave: 3,
  levelMode: 'OutputPower',
  levelValue: 1,
  levelUnit: 'Watt',
  loadOhms: 8,
  processLeft: true,
  processRight: false,
  fftSize: 32768,
  window: 'Hann',
  averageCount: 2,
  sampleRateHz: 48000,
  measureNoiseFloor: true,
  adaptiveResolution: true,
  thdMethod: 'FrequencyNormalized',
  generatorAmpDbv: -11.02,
  captureDelayMs: 300,
  chartUnit: 'db',
})

const amplitudeParams = JSON.stringify({
  fixedFreqHz: 1000,
  startAmplitudeVolt: 0.01,
  endAmplitudeVolt: 5,
  stepsPerOctave: 2,
  loadOhms: 4,
  processLeft: true,
  processRight: true,
  fftSize: 16384,
  window: 'Hann',
  averageCount: 1,
  sampleRateHz: 48000,
  measureNoiseFloor: false,
  chartXAxis: 'outputWatt',
})

const imdParams = JSON.stringify({
  preset: 'Smpte',
  toneLowHz: 60,
  toneHighHz: 7000,
  lowToHighRatio: 4,
  method: 'Smpte',
  maxOrder: 5,
  startLevelVolt: 0.1,
  endLevelVolt: 2,
  stepsPerOctave: 2,
  loadOhms: 8,
  processLeft: true,
  processRight: false,
  fftSize: 32768,
  window: 'Hann',
  averageCount: 4,
  sampleRateHz: 48000,
  measureNoiseFloor: true,
  maxProductFreqHz: 20000,
  captureDelayMs: 0,
})

describe('sweepSettingsRows', () => {
  it('labels a THD-vs-frequency run the way its config panel does', () => {
    expect(rowsToObject(sweepSettingsRows(THD_VS_FREQUENCY_KIND, frequencyParams))).toEqual({
      Sweep: '20.00 Hz – 20.0 kHz',
      'Steps per octave': '3',
      Level: '1 W — DUT output power into 8 Ω',
      Channels: 'Left',
      Resolution: 'Adaptive per point',
      'Averages per point': '2',
      'Noise floor': 'Measured first, generator off',
      'THD method': 'Frequency normalized',
      'Generator level': '-11.02 dBV',
      'Capture delay': '300 ms',
    })
  })

  it('labels a THD-vs-amplitude run: the one frequency, the amplitude span and the fixed resolution', () => {
    expect(rowsToObject(sweepSettingsRows(THD_VS_AMPLITUDE_KIND, amplitudeParams))).toEqual({
      Frequency: '1.00 kHz',
      Amplitude: '10 mV – 5 V',
      'Steps per octave': '2',
      Load: '4 Ω',
      Channels: 'Left and Right',
      Resolution: '16384-point Hann at 48.0 kHz',
      'Averages per point': '1',
      'Noise floor': 'Not measured',
    })
  })

  it('labels an IMD-vs-amplitude run: the preset, the pair, the method and the product limit', () => {
    expect(rowsToObject(sweepSettingsRows(IMD_VS_AMPLITUDE_KIND, imdParams))).toEqual({
      'IMD preset': 'SMPTE 60 Hz + 7 kHz (4:1)',
      Tones: '60.00 Hz + 7.00 kHz, 4:1',
      Method: 'SMPTE / DIN (sidebands re carrier)',
      'Max order': '5',
      Level: '100 mV – 2 V sine-equivalent',
      'Steps per octave': '2',
      Load: '8 Ω',
      Channels: 'Left',
      Resolution: '32768-point Hann at 48.0 kHz',
      'Averages per point': '4',
      'Noise floor': 'Measured first, generator off',
      'Product band limit': '20.0 kHz',
    })
  })

  it('names a ladder given at the DUT output by its mode, in the unit it was typed in', () => {
    const outputPower = JSON.stringify({
      ...JSON.parse(amplitudeParams),
      levelMode: 'OutputPower',
      levelUnit: 'MilliWatt',
      startLevelValue: 10,
      endLevelValue: 2000,
    })
    const rows = rowsToObject(sweepSettingsRows(THD_VS_AMPLITUDE_KIND, outputPower))
    expect(rows.Level).toMatch(/^10 mW – 2000 mW — DUT output power into 4 Ω$/)
    expect(rows.Amplitude).toBeUndefined()

    const imdOutput = JSON.stringify({ ...JSON.parse(imdParams), levelMode: 'OutputVoltage', levelUnit: 'Volt', startLevelValue: 0.2, endLevelValue: 3 })
    expect(rowsToObject(sweepSettingsRows(IMD_VS_AMPLITUDE_KIND, imdOutput)).Level).toMatch(/— DUT output voltage, sine-equivalent$/)

    // A generator-mode row, stored after the mode existed, reads as it always did.
    const generator = JSON.stringify({ ...JSON.parse(amplitudeParams), levelMode: 'GeneratorVoltage', levelUnit: 'Volt', startLevelValue: 0.01, endLevelValue: 10 })
    expect(rowsToObject(sweepSettingsRows(THD_VS_AMPLITUDE_KIND, generator)).Amplitude).toBe('10 mV – 5 V')
  })

  it('names the floor the stop threshold was tested from, and a rest between points', () => {
    const generator = JSON.stringify({ ...JSON.parse(amplitudeParams), stopThdPercent: 1, stopFromLevel: 0.5, restSeconds: 30 })
    const rows = rowsToObject(sweepSettingsRows(THD_VS_AMPLITUDE_KIND, generator))
    expect(rows['Stop when THD exceeds']).toBe('1 %, tested from 0.5 V')
    expect(rows['Rest between points']).toBe('30 s, generator off')

    const power = JSON.stringify({
      ...JSON.parse(amplitudeParams), levelMode: 'OutputPower', levelUnit: 'Watt', startLevelValue: 0.01, endLevelValue: 2,
      stopThdPercent: 1, stopFromLevel: 0.5,
    })
    expect(rowsToObject(sweepSettingsRows(THD_VS_AMPLITUDE_KIND, power))['Stop when THD exceeds']).toMatch(/^1 %, tested from 0\.5 W$/)

    const imd = JSON.stringify({ ...JSON.parse(imdParams), stopImdPercent: 2, stopFromLevel: 0.3, restSeconds: 0 })
    const imdRows = rowsToObject(sweepSettingsRows(IMD_VS_AMPLITUDE_KIND, imd))
    expect(imdRows['Stop when IMD exceeds']).toBe('2 %, tested from 0.3 V sine-equivalent')
    expect(imdRows['Rest between points']).toBeUndefined()

    // A row written before either existed reads as it always did.
    expect(rowsToObject(sweepSettingsRows(THD_VS_AMPLITUDE_KIND, JSON.stringify({ ...JSON.parse(amplitudeParams), stopThdPercent: 1 })))['Stop when THD exceeds']).toBe('1 %')
  })

  it('returns nothing for JSON it cannot read, and 8 Ω for a load it does not find', () => {
    expect(sweepSettingsRows(THD_VS_FREQUENCY_KIND, '{')).toEqual([])
    expect(sweepLoadOhmsFromParams('{')).toBe(8)
    expect(sweepLoadOhmsFromParams(amplitudeParams)).toBe(4)
  })
})

describe('sweepMeasurementSections', () => {
  const data: SweepReportData = {
    kind: 'sweep',
    points: [
      point({ freqHz: 10000, channel: 0, thdPercent: 0.9 }),
      point({ freqHz: 100, channel: 0, thdPercent: 0.2 }),
      point({ freqHz: 1000, channel: 0, thdPercent: 0.05 }),
      point({ freqHz: 1000, channel: 1, thdPercent: 0.07 }),
    ],
    method: 'Conventional',
    family: 'thd',
    display: defaultSweepDisplay(),
  }

  it('summarises each channel, then tabulates its points in x order with the chart columns', () => {
    const sections = sweepMeasurementSections(data, THD_VS_FREQUENCY_KIND, 8)
    expect(sections.map((s) => `${s.kind}:${s.title ?? ''}`)).toEqual([
      'figures:Measurements — left channel',
      'table:',
      'figures:Measurements — right channel',
      'table:',
    ])
    // The value and its "at 10.0 kHz" are separate fields: a card sets the number large and the
    // qualifier under it, which is the whole reason these are figures and not rows.
    expect(sections[0].figures).toEqual([
      { label: 'Points', value: '3' },
      { label: 'Worst THD', value: '0.90%', sub: 'at 10.0 kHz' },
      { label: 'Best THD', value: '0.050%', sub: 'at 1.00 kHz' },
      { label: 'Swept', value: '100 Hz – 10.0 kHz' },
    ])
    expect(sections[1].headers).toEqual([
      'Frequency', 'Generator', 'THD', 'Magnitude', 'D2', 'D3', 'D4', 'D5', 'D6+', 'Power', 'Noise floor',
      'THD+N', 'SNR', 'SINAD',
    ])
    expect(sections[1].cells!.map((c) => c[0])).toEqual(['100 Hz', '1.00 kHz', '10.0 kHz'])
    expect(sections[1].cells![1]).toEqual([
      '1.00 kHz', '100 mV (-20.00 dBV)', '0.050%', '-0.30 dB', '0.30%', '0.10%', '0.020%', '0.0010%', '0.0050%',
      '1.25 mW (8 Ω)', '0.0010%', '0.50%', '90.00 dB', '46.02 dB',
    ])
    expect(sections[2].figures![0]).toEqual({ label: 'Points', value: '1' })
  })

  it('writes the figures in dB when the display says so, and names the IMD family', () => {
    const imd: SweepReportData = { ...data, family: 'imd', display: { ...defaultSweepDisplay(), unit: 'db' } }
    const sections = sweepMeasurementSections(imd, IMD_VS_AMPLITUDE_KIND, 8)
    // -40.92 dBc plus that point's own -0.3 dB of gain: the dB figures on paper are compensated
    // the way the chart's dB axis is, so the summary cannot disagree with the trace it summarises.
    expect(sections[0].figures!.find((f) => f.label === 'Worst IMD')).toEqual({
      label: 'Worst IMD',
      value: '-41.22 dB',
      sub: 'at 100 mV',
    })
    expect(sections[1].headers![0]).toBe('Output voltage')
    expect(sections[1].headers![1]).toBe('Generator')
    expect(sections[1].headers![2]).toBe('IMD')
  })

  it('adds the maximum output on a THD level sweep, read at the threshold the screen shows', () => {
    // 0.1 % THD+N at -20 dBV and 10 % at -10 dBV, 20 dB of gain into 8 Ω: 1 % falls half way, at
    // -15 dBV of drive and 5 dBV out -- 1.78 V, 395 mW.
    const level = (generatorDbv: number, thdNPercent: number, channel = 0) => {
      const volt = Math.pow(10, (generatorDbv + 20) / 20)
      return point({ channel, generatorDbv, fundamentalDbv: generatorDbv + 20, gainDb: 20, powerWatt: (volt * volt) / 8, thdNPercent })
    }
    const amplitude: SweepReportData = { ...data, points: [level(-20, 0.1), level(-10, 10), level(-20, 2, 1), level(-10, 3, 1)] }
    const sections = sweepMeasurementSections(amplitude, THD_VS_AMPLITUDE_KIND, 8)
    const figure = (i: number, label: string) => sections[i].figures!.find((f) => f.label === label)
    expect(figure(0, 'Max output at 1 % THD+N')).toEqual({ label: 'Max output at 1 % THD+N', value: '395 mW', sub: '1.78 V out, 178 mV drive' })
    // Gain linearity's figure beside it: this DUT holds its 20 dB all the way, so no change.
    expect(figure(0, 'Gain change at max output')).toMatchObject({ value: '0.00 dB' })
    // The right channel never got clean enough: a dash, and the reason where paper has no tooltip,
    // and no gain change, there being no output to read it at.
    expect(figure(2, 'Max output at 1 % THD+N')).toMatchObject({ value: '—' })
    expect(figure(2, 'Max output at 1 % THD+N')!.sub).toContain('never got below')
    expect(figure(2, 'Gain change at max output')).toBeUndefined()

    // Switched off, and on the other two screens, there is no such card.
    const off = { ...amplitude, display: { ...defaultSweepDisplay(), showMaxOutput: false } }
    expect(sweepMeasurementSections(off, THD_VS_AMPLITUDE_KIND, 8)[0].figures!.some((f) => f.label.startsWith('Max output'))).toBe(false)
    expect(sweepMeasurementSections(amplitude, THD_VS_FREQUENCY_KIND, 8)[0].figures!.some((f) => f.label.startsWith('Max output'))).toBe(false)
    expect(sweepMeasurementSections(amplitude, IMD_VS_AMPLITUDE_KIND, 8)[0].figures!.some((f) => f.label.startsWith('Max output'))).toBe(false)
  })

  it('says so when nothing was measured', () => {
    expect(sweepMeasurementSections({ ...data, points: [] }, THD_VS_FREQUENCY_KIND, 8)).toEqual([
      { kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' },
    ])
  })
})

describe('sweepSections', () => {
  const subject: ReportSubject = {
    id: 'live',
    resultId: null,
    typeId: 1,
    kind: THD_VS_FREQUENCY_KIND,
    typeName: 'THD vs frequency',
    resultName: null,
    projectName: 'P',
    typeNotes: null,
    resultNotes: null,
    paramsJson: frequencyParams,
    timestampUtc: null,
    facts: [],
    sampleRateHz: 48000,
    detail: null,
    data: { kind: 'sweep', points: [point()], method: 'FrequencyNormalized', family: 'thd', display: defaultSweepDisplay() },
  }

  it('is what the chapter router picks for every sweep kind, in report order', () => {
    for (const kind of [THD_VS_FREQUENCY_KIND, THD_VS_AMPLITUDE_KIND, IMD_VS_AMPLITUDE_KIND]) {
      const s = { ...subject, kind }
      expect(chapterSections(s, ['chart', 'settings', 'measurements'])).toEqual(sweepSections(s, ['chart', 'settings', 'measurements']))
    }
    expect(chapterSections(subject, ['chart', 'settings', 'measurements']).map((s) => `${s.kind}:${s.title ?? ''}`)).toEqual([
      'keyValues:Settings',
      'figures:Measurements — left channel',
      'table:',
    ])
  })

  it('reads the Power column against the load the run recorded, not the screen', () => {
    const sections = sweepSections({ ...subject, paramsJson: amplitudeParams, kind: THD_VS_AMPLITUDE_KIND }, ['measurements'])
    // By header rather than a fixed index: the column list is the one in sweepMetricColumns, and a
    // column added to it ahead of Power would otherwise fail this for no reason.
    expect(sections[1].cells![0][sections[1].headers!.indexOf('Power')]).toBe('1.25 mW (4 Ω)')
  })
})

describe('sweepSettingsRows for an imported sweep', () => {
  /**
   * A simulated sweep has no generator, no load, no averaging and no noise pass, so the bench rows
   * would describe a run that never happened. The simulation arm is tried first and replaces them.
   */
  it('describes the stepped run instead of the bench settings it never had', () => {
    const params = JSON.stringify({
      startFreqHz: 1000,
      endFreqHz: 3000,
      stepsPerOctave: 1,
      levelMode: 'NotApplicable',
      levelValue: 0,
      levelUnit: '',
      loadOhms: 0,
      fftSize: 4096,
      window: 'Hann',
      averageCount: 1,
      sampleRateHz: 500000,
      simulation: {
        source: { path: 'C:/amp/stepped-tran.raw', leftTrace: 'V(out)', sweepCount: 3 },
        startTimeS: 0.015,
      },
    })

    const rows = sweepSettingsRows('ThdVsFrequency', params)
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r.value]))

    expect(byLabel['Source']).toBe('Simulated (stepped .tran run)')
    expect(byLabel['File']).toBe('C:/amp/stepped-tran.raw')
    expect(byLabel['Trace']).toBe('V(out)')
    expect(byLabel['Steps']).toBe('3 runs, one point each')
    // toLocaleString, so the thousands separator is the machine's -- "4,096" here, "4.096" on a
    // Dutch one. The report is the user's document and follows their locale like the rest of the
    // app, which is why this compares against the same call rather than a literal.
    expect(byLabel['FFT size']).toBe((4096).toLocaleString())
    expect(byLabel['Each run analysed from']).toBe('15.000 ms')

    // And none of the bench rows, which is the point.
    expect(byLabel['Drive level']).toBeUndefined()
    expect(byLabel['Load']).toBeUndefined()
    expect(byLabel['Averages']).toBeUndefined()
  })

  it('leaves a measured sweep alone', () => {
    const params = JSON.stringify({
      startFreqHz: 20,
      endFreqHz: 20000,
      stepsPerOctave: 3,
      levelMode: 'OutputVoltage',
      levelValue: 1,
      levelUnit: 'V',
      loadOhms: 8,
      fftSize: 8192,
      window: 'Hann',
      averageCount: 2,
      sampleRateHz: 192000,
    })

    const rows = sweepSettingsRows('ThdVsFrequency', params)
    expect(rows.find((r) => r.label === 'Source')).toBeUndefined()
    expect(rows.length).toBeGreaterThan(3)
  })
})

describe('noiseModulationSections', () => {
  const bands = (dbv: number, loud = dbv) => ({
    dbv: Array.from({ length: 31 }, (_, i) => (i === 17 ? loud : dbv)),
    bins: Array.from({ length: 31 }, () => 1000),
    enbwBins: 1.5,
  })
  const subject = (points: ThdSweepPoint[], kind = THD_VS_AMPLITUDE_KIND): ReportSubject => ({
    id: 'live', resultId: null, typeId: 1, kind, typeName: 'THD vs amplitude', resultName: null, projectName: 'P',
    typeNotes: null, resultNotes: null, paramsJson: amplitudeParams, timestampUtc: null, facts: [], sampleRateHz: 48000, detail: null,
    data: { kind: 'sweep', points, method: 'Conventional', family: 'thd', display: defaultSweepDisplay() },
  })

  it('prints the headline and the bands above the scatter, per channel', () => {
    const sections = noiseModulationSections(subject([
      point({ fundamentalDbv: -40, noiseBands: bands(-120), inputRangeDbv: 0 }),
      point({ fundamentalDbv: -20, noiseBands: bands(-120, -112), inputRangeDbv: 0 }),
    ]))
    expect(sections.map((s) => s.title)).toEqual(['Noise modulation — left channel', 'Noise modulation — left channel: bands above the scatter'])
    const [headline, table] = sections
    expect(headline.kind === 'paragraph' && headline.text).toBe('Noise modulation 8.0 dB, in the 1k Hz band, across 2 levels.')
    expect(table.kind === 'table' && table.cells).toEqual([['1k Hz', '-120.0 dBV', '-112.0 dBV', '8.0 dB', expect.any(String)]])
  })

  it('prints nothing for a sweep with no noise bands, or on another kind', () => {
    expect(noiseModulationSections(subject([point()]))).toEqual([])
    expect(noiseModulationSections(subject([point({ noiseBands: bands(-120) })], THD_VS_FREQUENCY_KIND))).toEqual([])
  })
})
