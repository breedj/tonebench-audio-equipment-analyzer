import { describe, expect, it } from 'vitest'
import type { InputNoiseCurves, InputNoiseReadings } from '../api/client'
import { formatDensity, formatOhms } from './readings'
import {
  densityFigure,
  floorBanner,
  gainRatioText,
  isLowGain,
  levelFigure,
  looksLikeReference,
  noiseSections,
  ohmsFigure,
  warningWithoutFloorNote,
} from './summary'

const dbvOfVolts = (v: number) => 20 * Math.log10(v)

function readings(over: Partial<InputNoiseReadings> = {}): InputNoiseReadings {
  return {
    gainAt1kDb: -66.91,
    outputNoiseDbv: dbvOfVolts(6.69e-6),
    outputNoiseADbv: dbvOfVolts(5.28e-6),
    einDbv: dbvOfVolts(10.2e-3),
    einADbv: dbvOfVolts(6.54e-3),
    einDensityAt1kDbv: dbvOfVolts(141.6e-6),
    referredThrough1kDbv: dbvOfVolts(14.8e-3),
    referredThrough1kADbv: null,
    snrDb: 29.1,
    snrADb: 31.1,
    noiseResistanceOhms: 1.25e12,
    columnsNearFloor: 119,
    ...over,
  }
}

describe('levels', () => {
  it('writes volts as the main unit, with the dB figures beside it only under All', () => {
    const all = levelFigure(dbvOfVolts(6.69e-6), 'all')!
    expect(all.value).toBe('6.69')
    expect(all.unit).toBe('µV')
    expect(all.extra).toBe('−103.5 dBV · −101.3 dBu')
    expect(levelFigure(dbvOfVolts(6.69e-6), 'V')!.extra).toBe('')
  })
  it('writes dBV or dBu alone when asked, with a true minus sign', () => {
    expect(levelFigure(-103.49, 'dBV')).toEqual({ value: '−103.5', unit: 'dBV', extra: '' })
    expect(levelFigure(-103.49, 'dBu')!.unit).toBe('dBu')
  })
  it('steps the volts unit with the size: µV, mV, V', () => {
    expect(levelFigure(dbvOfVolts(0.0102), 'V')!.unit).toBe('mV')
    expect(levelFigure(dbvOfVolts(1.5), 'V')!.unit).toBe('V')
  })
  it('is null for no reading', () => {
    expect(levelFigure(null, 'V')).toBeNull()
    expect(levelFigure(NaN, 'V')).toBeNull()
  })
})

describe('densities and resistances', () => {
  it('prints 141576 nV/√Hz as 141.6 µV/√Hz and never as a five-digit count of nanovolts', () => {
    expect(densityFigure(dbvOfVolts(141.576e-6), 'V')).toEqual({ value: '142', unit: 'µV/√Hz', extra: '' })
    expect(densityFigure(dbvOfVolts(62.7e-9), 'V')!.unit).toBe('nV/√Hz')
    expect(formatDensity(dbvOfVolts(141.6e-6))).toBe('142 µV/√Hz')
  })
  it('prints 1.25e+6 MΩ as 1.25 TΩ', () => {
    expect(ohmsFigure(1.25e12)).toEqual({ value: '1.25', unit: 'TΩ', extra: '' })
    expect(formatOhms(1.25e12)).toBe('1.25 TΩ')
    expect(ohmsFigure(246e3)!.unit).toBe('kΩ')
  })
})

describe('gain', () => {
  it('writes the factor the output noise is multiplied by', () => {
    expect(gainRatioText(-66.91)).toBe('≈ 1 / 2\u00a0200')
    expect(gainRatioText(40)).toBe('≈ ×100')
    expect(gainRatioText(0.01)).toBeNull()
  })
  it('calls a gain under −20 dB a stage with no signal in it', () => {
    expect(isLowGain(-66.9)).toBe(true)
    expect(isLowGain(-10)).toBe(false)
    expect(isLowGain(null)).toBe(false)
  })
  it('knows an input at 0 dB with the other input’s noise as the reference', () => {
    const left = readings()
    const right = readings({ gainAt1kDb: 0, einDbv: left.outputNoiseDbv })
    expect(looksLikeReference(right, left)).toBe(true)
    expect(looksLikeReference(readings({ gainAt1kDb: 30 }), left)).toBe(false)
    expect(looksLikeReference(right, null)).toBe(false)
  })
})

describe('the rows', () => {
  const ctx = { units: 'all' as const, atFloor: true, band: { lowHz: 20, highHz: 20000 }, nominalInputMv: 420 }
  it('groups them at the output, referred to the input, and S/N', () => {
    const sections = noiseSections(readings(), ctx)
    expect(sections.map((s) => s.key)).toEqual(['output', 'input', 'snr'])
    expect(sections[1].rows.map((r) => r.label)).toEqual(['Noise', 'Noise (A)', 'Through 1 kHz gain', 'Density at 1 kHz', 'Noise resistance'])
    expect(sections[2].sub).toBe('re 420 mV')
  })
  it('marks every figure the floor set as a limit: ≤ on the noise, ≥ on the S/N that follows from it', () => {
    const sections = noiseSections(readings(), ctx)
    for (const row of [...sections[0].rows, ...sections[1].rows]) expect(row.bound).toBe('≤')
    for (const row of sections[2].rows) expect(row.bound).toBe('≥')
    const clean = noiseSections(readings(), { ...ctx, atFloor: false })
    for (const s of clean) for (const row of s.rows) expect(row.bound).toBeNull()
  })
  it('leaves the output rows unsuspect and reddens the input rows when the gain is far too low', () => {
    const sections = noiseSections(readings(), ctx)
    expect(sections[0].rows.every((r) => !r.suspect)).toBe(true)
    expect(sections[1].rows.every((r) => r.suspect)).toBe(true)
    expect(noiseSections(readings({ gainAt1kDb: 38 }), ctx)[1].rows.some((r) => r.suspect)).toBe(false)
  })
  it('puts no limit mark on a figure that was not read', () => {
    const sections = noiseSections(readings({ einADbv: null }), ctx)
    const row = sections[1].rows.find((r) => r.key === 'einA')!
    expect(row.figure).toBeNull()
    expect(row.bound).toBeNull()
  })
})

describe('the floor banner', () => {
  const curves = (l: number | null, r: number | null): InputNoiseCurves => ({
    columnHz: [],
    left: l == null ? null : { gainFreqHz: [], gainDb: [], outputDbv: [], inputDbv: [], floorDbv: [], readings: readings({ columnsNearFloor: l }) },
    right: r == null ? null : { gainFreqHz: [], gainDb: [], outputDbv: [], inputDbv: [], floorDbv: [], readings: readings({ columnsNearFloor: r }) },
  })
  it('counts the columns over both inputs and says per channel when they agree', () => {
    expect(floorBanner(curves(119, 119))).toEqual({ columns: 238, perChannelText: '119 per channel' })
    expect(floorBanner(curves(5, 3))!.perChannelText).toBe('5 left, 3 right')
  })
  it('is null when nothing is near the floor', () => {
    expect(floorBanner(curves(0, 0))).toBeNull()
    expect(floorBanner(null)).toBeNull()
  })
  it('takes the floor sentence out of the run warning and keeps the rest', () => {
    const floor = "238 density columns lie within 6 dB of the analyzer's own floor: there the DUT's noise is no more than what is drawn, and the integrated figures are upper bounds."
    expect(warningWithoutFloorNote(`${floor} Another note.`)).toBe('Another note.')
    expect(warningWithoutFloorNote(floor)).toBeNull()
  })
})
