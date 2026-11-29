import { describe, expect, it } from 'vitest'
import {
  CHART_HEIGHT_KEY_STEP_PX,
  MAX_RESULT_CHART_HEIGHT_PX,
  chartHeightKey,
  clampChartHeight,
  heightFromDrag,
} from './chartHeightDrag'
import { MIN_RESULT_CHART_HEIGHT_PX } from './dimensions'

describe('clampChartHeight', () => {
  it('keeps a height inside the bounds, rounded to whole pixels', () => {
    expect(clampChartHeight(640)).toBe(640)
    expect(clampChartHeight(640.4)).toBe(640)
    expect(clampChartHeight(640.6)).toBe(641)
  })

  it('holds both bounds', () => {
    expect(clampChartHeight(10)).toBe(MIN_RESULT_CHART_HEIGHT_PX)
    expect(clampChartHeight(-5000)).toBe(MIN_RESULT_CHART_HEIGHT_PX)
    expect(clampChartHeight(100000)).toBe(MAX_RESULT_CHART_HEIGHT_PX)
  })

  it('reads anything that is not a finite number as no override at all', () => {
    // A corrupt stored document, or a measurement taken while the element was not laid out, must
    // fall back to the fit rather than pin the chart at some arbitrary height.
    expect(clampChartHeight(null)).toBeNull()
    expect(clampChartHeight(undefined)).toBeNull()
    expect(clampChartHeight(Number.NaN)).toBeNull()
    expect(clampChartHeight(Number.POSITIVE_INFINITY)).toBeNull()
  })
})

describe('heightFromDrag', () => {
  it('follows the pointer down and up from where the drag started', () => {
    expect(heightFromDrag(600, 120)).toBe(720)
    expect(heightFromDrag(600, -120)).toBe(480)
    expect(heightFromDrag(600, 0)).toBe(600)
  })

  it('is measured from the start, so pushing past a bound and coming back is exact', () => {
    // The property a running sum of per-move deltas does not have: clamped at the floor and then
    // dragged back, the height returns to what it passed through rather than drifting up by
    // however much the clamp swallowed.
    const start = 400
    expect(heightFromDrag(start, -1000)).toBe(MIN_RESULT_CHART_HEIGHT_PX)
    expect(heightFromDrag(start, 0)).toBe(start)
    expect(heightFromDrag(start, 200)).toBe(600)
  })

  it('never leaves the bounds', () => {
    expect(heightFromDrag(600, 99999)).toBe(MAX_RESULT_CHART_HEIGHT_PX)
    expect(heightFromDrag(600, -99999)).toBe(MIN_RESULT_CHART_HEIGHT_PX)
  })

  it('moves by one step per arrow key, which is how the grip is driven from the keyboard', () => {
    expect(heightFromDrag(600, CHART_HEIGHT_KEY_STEP_PX)).toBe(600 + CHART_HEIGHT_KEY_STEP_PX)
    expect(heightFromDrag(600, -CHART_HEIGHT_KEY_STEP_PX)).toBe(600 - CHART_HEIGHT_KEY_STEP_PX)
  })
})

describe('chartHeightKey', () => {
  it('is the measurement kind, so another measurement of that kind opens at the same height', () => {
    expect(chartHeightKey('FftSpectrum')).toBe('FftSpectrum')
    expect(chartHeightKey('FftSpectrum', null)).toBe('FftSpectrum')
  })

  it('takes a chart of its own for a screen that shows two fitted charts at once', () => {
    expect(chartHeightKey('Oscilloscope', 'trend')).toBe('Oscilloscope:trend')
    expect(chartHeightKey('Oscilloscope')).not.toBe(chartHeightKey('Oscilloscope', 'trend'))
  })

  it('is null before the kind is known, which reads as do not store and do not restore', () => {
    expect(chartHeightKey(null)).toBeNull()
    expect(chartHeightKey(undefined)).toBeNull()
    expect(chartHeightKey('', 'trend')).toBeNull()
  })
})

describe('the bounds the server repeats', () => {
  it('are the figures ChartHeightConfig validates against', () => {
    // Both ends are checked twice on purpose — the client so a drag cannot run away, the server
    // because the document is reachable by hand and is read on every startup. ChartHeightConfig's
    // MinHeightPx/MaxHeightPx must stay these numbers; this is the client half of that pair.
    expect(MIN_RESULT_CHART_HEIGHT_PX).toBe(320)
    expect(MAX_RESULT_CHART_HEIGHT_PX).toBe(4000)
  })
})
