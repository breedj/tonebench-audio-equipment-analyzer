import { describe, expect, it } from 'vitest'
import type { WowFlutterChannel } from '../api/client'
import {
  DEFAULT_WOW_FLUTTER_DISPLAY,
  RPM_HZ,
  wowFlutterDisplayFromParams,
  wowFlutterDisplayToParams,
  type WowFlutterDisplay,
} from './display'
import { formatPercent, peakRows, rotationOrder, wowFlutterChips, wowFlutterRows } from './readings'
import { niceCeiling, wowFlutterChartSeries, wowFlutterWindow } from './series'

function channel(overrides: Partial<WowFlutterChannel['readings']> = {}): WowFlutterChannel {
  return {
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
      ...overrides,
    },
    carrierLevelDbv: -20,
    timeS: [0, 1, 2, 3],
    unweightedMin: [null, -0.1, -0.12, -0.09],
    unweightedMax: [null, 0.1, 0.11, 0.12],
    weightedMin: [null, -0.05, -0.06, -0.04],
    weightedMax: [null, 0.05, 0.07, 0.06],
    spectrumHz: [0.5, 1, 9.6],
    spectrumPercent: [0.1, 0.001, 0.05],
    peaks: [
      { frequencyHz: 0.5556, percent: 0.1 },
      { frequencyHz: 9.6, percent: 0.05 },
    ],
    spectrumResolutionHz: 0.15,
  }
}

describe('the wow and flutter display', () => {
  it('round-trips through params_json', () => {
    const display: WowFlutterDisplay = {
      ...DEFAULT_WOW_FLUTTER_DISPLAY,
      view: 'spectrum',
      weighted: false,
      showRight: false,
      yAuto: false,
      yPercent: 0.5,
      spectrumAuto: false,
      spectrumTopPercent: 0.2,
      freqFromHz: 0.3,
      freqToHz: 50,
      rpm: '45',
      thickLines: true,
    }
    expect(wowFlutterDisplayFromParams(JSON.stringify(wowFlutterDisplayToParams(display)))).toEqual(display)
  })

  it('restores nothing from a measurement that states nothing, and nothing a guard refuses', () => {
    expect(wowFlutterDisplayFromParams('{}')).toEqual(DEFAULT_WOW_FLUTTER_DISPLAY)
    expect(wowFlutterDisplayFromParams('not json')).toEqual(DEFAULT_WOW_FLUTTER_DISPLAY)
    const bad = wowFlutterDisplayFromParams(JSON.stringify({ chartView: 'waterfall', chartFreqFromHz: 50, chartFreqToHz: 10, chartRpm: '16', chartYPercent: -1 }))
    expect(bad).toEqual(DEFAULT_WOW_FLUTTER_DISPLAY)
  })

  it('names the rotation rates as rpm over sixty', () => {
    expect(RPM_HZ['33']).toBeCloseTo(0.5556, 4)
    expect(RPM_HZ['45']).toBe(0.75)
    expect(RPM_HZ['78']).toBe(1.3)
  })
})

describe('the wow and flutter readings', () => {
  it('writes a deviation to three decimals, signed where asked, and absent as a dash', () => {
    expect(formatPercent(0.0997)).toBe('0.100 %')
    expect(formatPercent(0.3, true)).toBe('+0.300 %')
    expect(formatPercent(-0.3, true)).toBe('-0.300 %')
    expect(formatPercent(null)).toBe('—')
    expect(formatPercent(Number.NaN)).toBe('—')
  })

  it('names a line by the rotation harmonic it sits on, within 3 %', () => {
    expect(rotationOrder(0.5556, '33')).toBe(1)
    expect(rotationOrder(1.11, '33')).toBe(2)
    expect(rotationOrder(0.75, '33')).toBeNull()
    expect(rotationOrder(9.6, '33')).toBeNull()
    expect(rotationOrder(0.5556, 'none')).toBeNull()
    expect(peakRows(channel().peaks, '33').map((r) => r.note)).toEqual(['1× rotation', ''])
  })

  it('gives both inputs a column and a dash where an input was not read', () => {
    const rows = wowFlutterRows(channel(), null)
    expect(rows.find((r) => r.label === 'Weighted 2σ (AES6)')).toMatchObject({ left: '0.100 %', right: '—' })
    expect(rows.find((r) => r.label === 'Speed error')).toMatchObject({ left: '+0.300 %' })
    expect(rows.map((r) => r.label)).not.toContain('Quasi-peak')
  })

  it('quotes a reading the run could not take as a dash on the chips', () => {
    const chips = wowFlutterChips(channel({ weighted2SigmaPercent: null }))
    expect(chips.find((c) => c.label === '2σ wtd')?.value).toBe('—')
    expect(wowFlutterChips(null).every((c) => c.value === '—')).toBe(true)
  })
})

describe('the wow and flutter chart series', () => {
  it('draws each input as a min / max band of the chosen weighting', () => {
    const { x, columns } = wowFlutterChartSeries([{ run: 'live', left: channel(), right: null }], DEFAULT_WOW_FLUTTER_DISPLAY)
    expect(x).toEqual([0, 1, 2, 3])
    expect(columns.map((c) => c.kind)).toEqual(['max', 'min'])
    expect(columns[0].data).toEqual([null, 0.05, 0.07, 0.06])
    const unweighted = wowFlutterChartSeries([{ run: 'live', left: channel(), right: null }], { ...DEFAULT_WOW_FLUTTER_DISPLAY, weighted: false })
    expect(unweighted.columns[1].data).toEqual([null, -0.1, -0.12, -0.09])
  })

  it('leaves out an input the display hides', () => {
    const { columns } = wowFlutterChartSeries([{ run: 'live', left: channel(), right: channel() }], { ...DEFAULT_WOW_FLUTTER_DISPLAY, showLeft: false })
    expect(columns.every((c) => c.channel === 'right')).toBe(true)
  })

  it('fits the speed axis symmetrically on a 1-2-5 step, and the spectrum from zero', () => {
    const runs = [{ run: 'live' as const, left: channel(), right: null }]
    const deviation = wowFlutterChartSeries(runs, DEFAULT_WOW_FLUTTER_DISPLAY)
    expect(wowFlutterWindow(deviation.x, deviation.columns, DEFAULT_WOW_FLUTTER_DISPLAY)).toEqual({ xMin: 0, xMax: 3, yMin: -0.1, yMax: 0.1 })
    const spectrumDisplay = { ...DEFAULT_WOW_FLUTTER_DISPLAY, view: 'spectrum' as const }
    const spectrum = wowFlutterChartSeries(runs, spectrumDisplay)
    expect(wowFlutterWindow(spectrum.x, spectrum.columns, spectrumDisplay)).toMatchObject({ yMin: 0, yMax: 0.2, xMin: 0.1, xMax: 200 })
    expect(niceCeiling(0.077)).toBeCloseTo(0.1, 12)
    expect(niceCeiling(0.11)).toBeCloseTo(0.2, 12)
    expect(niceCeiling(0.21)).toBeCloseTo(0.25, 12)
  })
})
