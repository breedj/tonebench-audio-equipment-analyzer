import { describe, expect, it } from 'vitest'
import type { DeviceStatus, MicCalPoint } from '../api/client'
import { FIGURE_HI_HZ, FIGURE_LO_HZ, figureSpanDb, micCurveFigure } from './curveFigure'
import {
  CHIP_NAME_MAX,
  calSpan,
  dbvToMvPerPa,
  formatCalSpan,
  formatSensitivity,
  microphoneChip,
  mvPerPaToDbv,
  shortName,
} from './readout'

function status(fields: Partial<DeviceStatus>): DeviceStatus {
  return fields as DeviceStatus
}

const pts = (...rows: [number, number, number?][]): MicCalPoint[] =>
  rows.map(([freqHz, gainDb, phaseDeg]) => ({ freqHz, gainDb, phaseDeg: phaseDeg ?? null }))

describe('the microphone chip', () => {
  it('is not drawn until microphone correction is switched on', () => {
    expect(microphoneChip(null).show).toBe(false)
    expect(microphoneChip(status({ microphonesEnabled: false, microphoneLeft: 'UMIK-1' })).show).toBe(false)
    expect(microphoneChip(status({ microphonesEnabled: true })).show).toBe(true)
  })

  it('says none, one-sided and both apart, one-sided being the hazard', () => {
    expect(microphoneChip(status({ microphonesEnabled: true })).tone).toBe('none')
    expect(microphoneChip(status({ microphonesEnabled: true, microphoneLeft: 'A' })).tone).toBe('oneSided')
    expect(microphoneChip(status({ microphonesEnabled: true, microphoneRight: 'B' })).tone).toBe('oneSided')
    expect(microphoneChip(status({ microphonesEnabled: true, microphoneLeft: 'A', microphoneRight: 'B' })).tone).toBe('assigned')
  })

  it('names the measurements a one-sided assignment corrupts, on its tooltip', () => {
    const chip = microphoneChip(status({ microphonesEnabled: true, microphoneLeft: 'UMIK-1 S/N 7104208' }))
    expect(chip.title).toContain('Left: UMIK-1 S/N 7104208')
    expect(chip.title).toContain('Right: none')
    expect(chip.title).toContain('impedance')
    expect(chip.title).toContain('crosstalk')
    expect(chip.left).toBe('UMIK-1 S/N 7104208')
    expect(chip.right).toBe('—')
  })

  it('shortens a long name on the chip and keeps it whole on the tooltip', () => {
    const long = 'Earthworks M23 serial 12345 calibrated 2026'
    const chip = microphoneChip(status({ microphonesEnabled: true, microphoneLeft: long }))
    expect(chip.left.length).toBe(CHIP_NAME_MAX)
    expect(chip.left.endsWith('…')).toBe(true)
    expect(chip.title).toContain(long)
    expect(shortName('UMIK-1')).toBe('UMIK-1')
  })
})

describe('sensitivity', () => {
  it('converts mV/Pa to dBV at 1 Pa and back', () => {
    expect(mvPerPaToDbv(1000)).toBeCloseTo(0, 12)
    expect(mvPerPaToDbv(10)).toBeCloseTo(-40, 12)
    expect(dbvToMvPerPa(mvPerPaToDbv(11.9))).toBeCloseTo(11.9, 10)
  })

  it('prints both spellings, and a dash for none', () => {
    expect(formatSensitivity(10)).toBe('10 mV/Pa · −40.00 dBV')
    expect(formatSensitivity(null)).toBe('—')
    expect(formatSensitivity(0)).toBe('—')
  })
})

describe('what a file covers', () => {
  it('summarises the range, the excursion and whether it has phase', () => {
    expect(formatCalSpan(calSpan(pts([20, -1.2], [1000, 0], [20000, 2.4])))).toBe('20 Hz – 20 kHz · −1.2 to +2.4 dB')
    expect(formatCalSpan(calSpan(pts([10, 0, 5], [40000, 0, -3])))).toBe('10 Hz – 40 kHz · 0.0 to 0.0 dB · with phase')
    expect(formatCalSpan(calSpan([]))).toBe('no rows')
  })
})

describe('the curve figure', () => {
  /** Every coordinate in a path, as [x, y] pairs. */
  function coordinates(path: string): [number, number][] {
    const numbers = path.match(/-?\d+(\.\d+)?/g)!.map(Number)
    const pairs: [number, number][] = []
    for (let i = 0; i < numbers.length; i += 2) pairs.push([numbers[i], numbers[i + 1]])
    return pairs
  }

  it('stays inside its box, left to right, whatever the file holds', () => {
    const file = pts([5, 0], [20, -9.5], [100, -1], [1000, 0], [10000, 3], [20000, 11.2], [96000, 0])
    const fig = micCurveFigure(file, 120, 40, 2)
    const xy = coordinates(fig.path)

    // The 5 Hz and 96 kHz rows are outside the axis and left out, not drawn on its edge.
    expect(xy.length).toBe(5)
    for (const [x, y] of xy) {
      expect(x).toBeGreaterThanOrEqual(2)
      expect(x).toBeLessThanOrEqual(118)
      expect(y).toBeGreaterThanOrEqual(2)
      expect(y).toBeLessThanOrEqual(38)
    }
    for (let i = 1; i < xy.length; i++) expect(xy[i][0]).toBeGreaterThan(xy[i - 1][0])
  })

  it('draws a hot microphone above the zero line, the file’s own sign', () => {
    const fig = micCurveFigure(pts([1000, 3], [2000, 3]), 120, 40)
    const [, y] = coordinates(fig.path)[0]
    expect(y).toBeLessThan(fig.zeroY)
    expect(fig.zeroY).toBeCloseTo(20, 9)
  })

  it('keeps ±6 dB unless the file needs more, in 6 dB steps', () => {
    expect(figureSpanDb(pts([20, -1], [20000, 2]))).toBe(6)
    expect(figureSpanDb(pts([20, -6], [20000, 0]))).toBe(6)
    expect(figureSpanDb(pts([20, -6.1], [20000, 0]))).toBe(12)
    expect(figureSpanDb(pts([20, 13], [20000, 0]))).toBe(18)
  })

  it('sizes the window from the rows it draws, not from rows off the axis', () => {
    // 16 dB down at 5 Hz is below the 10 Hz axis: it would squash the drawn curve into ±18 dB.
    expect(figureSpanDb(pts([5, -16], [20, -1.5], [20000, 2]))).toBe(6)
  })

  it('places 1 kHz on the log axis, and draws nothing from one row', () => {
    const fig = micCurveFigure(pts([1000, 0]), 100 + 4, 40, 2)
    const expected = 2 + ((3 - Math.log10(FIGURE_LO_HZ)) / (Math.log10(FIGURE_HI_HZ) - Math.log10(FIGURE_LO_HZ))) * 100
    expect(fig.kiloHertzX).toBeCloseTo(expected, 9)
    expect(fig.path).toBe('')
  })
})
