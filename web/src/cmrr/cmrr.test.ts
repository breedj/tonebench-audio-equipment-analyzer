import { describe, expect, it } from 'vitest'
import type { CmrrCurves } from '../api/client'
import { DEFAULT_CMRR_DISPLAY, cmrrDisplayFromParams, cmrrDisplayToParams } from './display'
import { boundCount, cmrrAt, cmrrChips, cmrrPoints, cmrrRows, formatCmrr, worstCmrr } from './readings'
import { cmrrChartSeries, cmrrWindow } from './series'

/** A left input 0 dB differential, with a common-mode gain from a table, the 10 kHz point at the floor. */
function curves(): CmrrCurves {
  return {
    freqHz: [50, 1000, 2000, 10000, 20000],
    left: {
      differentialGainDb: [0, 0, 0, 0, 0],
      commonModeGainDb: [-70, -70, -64, -100, -44],
      floored: [false, false, false, true, false],
    },
    right: null,
  }
}

describe('CMRR readings', () => {
  it('is the differential gain less the common-mode gain, point by point', () => {
    const points = cmrrPoints({ differentialGainDb: [20, 20], commonModeGainDb: [-50, null], floored: [false, false] })
    expect(points[0]).toEqual({ db: 70, bound: false })
    // A pass that read nothing there leaves no figure, never 0 or NaN.
    expect(points[1]).toBeNull()
  })

  it('prints a floor-limited point as a lower bound', () => {
    expect(formatCmrr({ db: 92.14, bound: true })).toBe('≥ 92.1 dB')
    expect(formatCmrr({ db: 70, bound: false })).toBe('70.0 dB')
    expect(formatCmrr(null)).toBe('—')
  })

  it('reads the nearest point within a third of an octave, and nothing further away', () => {
    const c = curves()
    expect(cmrrAt(c, 'left', 1000)?.db).toBe(70)
    expect(cmrrAt(c, 'left', 60)?.db).toBe(70) // 50 Hz is 0.26 octave from 60 Hz
    expect(cmrrAt(c, 'left', 200)).toBeNull() // two octaves from the nearest point
  })

  it('leaves a bound out of Worst, which would otherwise be the analyzer’s floor', () => {
    const w = worstCmrr(curves(), 'left')
    expect(w?.point.db).toBe(44)
    expect(w?.freqHz).toBe(20000)
    expect(boundCount(curves(), 'left')).toBe(1)
  })

  it('quotes the table and the chips in the same words', () => {
    const rows = cmrrRows(curves(), 50)
    expect(rows.map((r) => r.label)).toEqual(['At 50 Hz', 'At 1 kHz', 'At 10 kHz', 'Worst', 'Bounded points'])
    expect(rows[2].left).toBe('≥ 100.0 dB')
    expect(rows[3].left).toBe('44.0 dB at 20 kHz')
    expect(rows[0].right).toBe('—')
    const chips = cmrrChips(curves(), 'left', 60)
    expect(chips[0].label).toBe('60 Hz')
    expect(chips[2].value).toBe(rows[2].left)
  })
})

describe('CMRR chart series', () => {
  it('draws the bound points as their own series, on the CMRR line', () => {
    const { x, columns } = cmrrChartSeries([{ run: 'live', curves: curves() }], DEFAULT_CMRR_DISPLAY)
    expect(x).toEqual([50, 1000, 2000, 10000, 20000])
    expect(columns.map((c) => c.kind)).toEqual(['cmrr', 'bound'])
    expect(columns[1].data).toEqual([null, null, null, 100, null])
    expect(cmrrWindow(columns, DEFAULT_CMRR_DISPLAY)).toEqual({ min: 30, max: 110 })
  })

  it('draws the two gains under Gains, and no bound series', () => {
    const display = { ...DEFAULT_CMRR_DISPLAY, trace: 'gains' as const }
    const { columns } = cmrrChartSeries([{ run: 'live', curves: curves() }], display)
    expect(columns.map((c) => c.kind)).toEqual(['differential', 'commonMode'])
  })

  it('holds the typed window when Fit always is off', () => {
    const display = { ...DEFAULT_CMRR_DISPLAY, yAuto: false, yTop: 90, yBottom: 20 }
    expect(cmrrWindow([], display)).toEqual({ min: 20, max: 90 })
  })
})

describe('CMRR display', () => {
  it('round-trips through params_json', () => {
    const display = { ...DEFAULT_CMRR_DISPLAY, trace: 'gains' as const, showRight: false, yAuto: false, yTop: 100, yBottom: 10, freqFromHz: 10, freqToHz: 40000 }
    expect(cmrrDisplayFromParams(JSON.stringify(cmrrDisplayToParams(display)))).toEqual(display)
  })

  it('restores nothing from JSON it cannot read, and refuses a window running backwards', () => {
    expect(cmrrDisplayFromParams('not json')).toEqual(DEFAULT_CMRR_DISPLAY)
    expect(cmrrDisplayFromParams(JSON.stringify({ chartFreqFromHz: 100, chartFreqToHz: 10 })).freqFromHz).toBe(20)
  })
})
