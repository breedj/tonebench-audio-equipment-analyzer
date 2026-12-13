import { describe, expect, it } from 'vitest'
import { DEFAULT_MONITOR_DISPLAY, monitorDisplayFromParams, monitorDisplayToParams, toleranceFor } from './display'

describe('monitor display', () => {
  it('round-trips every field through params_json', () => {
    const display = {
      ...DEFAULT_MONITOR_DISPLAY,
      metric: 'thd' as const,
      metric2: 'level' as const,
      showRight: false,
      yAuto: false,
      yTop: 1,
      yBottom: 0.01,
      tolerances: { thd: 0.005 },
      thickLines: false,
      showPoints: false,
    }
    expect(monitorDisplayFromParams(JSON.stringify(monitorDisplayToParams(display)))).toEqual(display)
  })

  it('restores over the defaults, never over another measurement', () => {
    expect(monitorDisplayFromParams('{"frequencyHz":1000}')).toEqual(DEFAULT_MONITOR_DISPLAY)
    expect(monitorDisplayFromParams('not json')).toEqual(DEFAULT_MONITOR_DISPLAY)
  })

  it('refuses a figure it does not know and a tolerance that is not positive', () => {
    const d = monitorDisplayFromParams('{"chartMetric":"wow","chartTolerances":{"level":-1,"snr":2,"bogus":3}}')
    expect(d.metric).toBe('level')
    expect(d.tolerances).toEqual({ snr: 2 })
  })

  it('falls back to each figure’s own tolerance', () => {
    expect(toleranceFor(DEFAULT_MONITOR_DISPLAY, 'level')).toBe(0.05)
    expect(toleranceFor({ ...DEFAULT_MONITOR_DISPLAY, tolerances: { level: 0.2 } }, 'level')).toBe(0.2)
  })

  it('does not share the default tolerance map between restores', () => {
    const a = monitorDisplayFromParams('{}')
    a.tolerances.level = 9
    expect(DEFAULT_MONITOR_DISPLAY.tolerances).toEqual({})
  })
})
