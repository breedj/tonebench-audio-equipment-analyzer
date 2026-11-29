import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import { useChartHeight } from './useChartHeight'
import { MAX_RESULT_CHART_HEIGHT_PX } from '../charts/chartHeightDrag'
import { MIN_RESULT_CHART_HEIGHT_PX } from '../charts/dimensions'

/**
 * The store behind the chart's grab bar. A module-level singleton, so each test puts the map back
 * where it found it rather than reloading the module.
 */
const { charts, heightFor, setHeight } = useChartHeight()

beforeEach(() => {
  charts.value = {}
  vi.spyOn(api, 'setChartHeight').mockResolvedValue({ charts: {} })
})

afterEach(() => {
  vi.restoreAllMocks()
  charts.value = {}
})

describe('heightFor', () => {
  it('answers what was stored for a key, and null for one with nothing', () => {
    charts.value = { FftSpectrum: 720 }
    expect(heightFor('FftSpectrum')).toBe(720)
    expect(heightFor('ThdVsFrequency')).toBeNull()
  })

  it('is null for no key at all — the measurement kind is not known yet', () => {
    charts.value = { FftSpectrum: 720 }
    expect(heightFor(null)).toBeNull()
  })

  it('reads a hand-edited figure back through the bounds rather than as stored', () => {
    // This document is reachable by hand and is read on every startup: a chart nobody can see the
    // whole of is a worse answer than the nearest usable height.
    charts.value = { FftSpectrum: 100000, Impedance: 1 }
    expect(heightFor('FftSpectrum')).toBe(MAX_RESULT_CHART_HEIGHT_PX)
    expect(heightFor('Impedance')).toBe(MIN_RESULT_CHART_HEIGHT_PX)
  })
})

describe('setHeight', () => {
  it('applies locally before the request, so a drag is felt at once', async () => {
    let resolveWrite: (() => void) | null = null
    vi.spyOn(api, 'setChartHeight').mockImplementation(
      () => new Promise((resolve) => { resolveWrite = () => resolve({ charts: {} }) }),
    )
    const pending = setHeight('FftSpectrum', 700)
    expect(charts.value.FftSpectrum).toBe(700)
    resolveWrite!()
    await pending
  })

  it('writes the whole document, so two charts cannot get out of step on the server', async () => {
    charts.value = { Impedance: 500 }
    await setHeight('FftSpectrum', 700)
    expect(api.setChartHeight).toHaveBeenCalledWith({ charts: { Impedance: 500, FftSpectrum: 700 } })
  })

  it('deletes the entry when given null rather than storing a fitted height', async () => {
    // A reset chart has to go back to *following* the window, not be pinned at whatever it
    // happened to measure at the moment of the reset.
    charts.value = { FftSpectrum: 700 }
    await setHeight('FftSpectrum', null)
    expect('FftSpectrum' in charts.value).toBe(false)
    expect(api.setChartHeight).toHaveBeenCalledWith({ charts: {} })
  })

  it('clamps what it stores', async () => {
    await setHeight('FftSpectrum', 99999)
    expect(charts.value.FftSpectrum).toBe(MAX_RESULT_CHART_HEIGHT_PX)
  })

  it('does nothing without a key', async () => {
    await setHeight(null, 700)
    expect(api.setChartHeight).not.toHaveBeenCalled()
  })

  it('replaces the map rather than mutating it, so a watcher sees it move', async () => {
    const before = charts.value
    await setHeight('FftSpectrum', 700)
    expect(charts.value).not.toBe(before)
  })

  it('leaves the screen as dragged when the write fails', async () => {
    vi.spyOn(api, 'setChartHeight').mockRejectedValue(new Error('offline'))
    await setHeight('FftSpectrum', 700)
    expect(charts.value.FftSpectrum).toBe(700)
  })
})
