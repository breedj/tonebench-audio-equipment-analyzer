import { describe, expect, it } from 'vitest'
import type { OverlayEntry } from '../composables/useMeasurements'
import { RESPONSE_HISTORY_COLORS, responseHistoryColor, visibleCurveOverlays } from './responseOverlayColors'

/** The hues FrequencyResponseChart already spends on the live curves (TRACE_COLORS, PHASE, COHERENCE, DELAY). */
const TAKEN = ['#111827', '#2563eb', '#ea580c', '#7c3aed', '#059669', '#db2777']

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function distance(a: string, b: string): number {
  const [x, y] = [rgb(a), rgb(b)]
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
}

describe('response history colours', () => {
  it('gives eight history items eight different colours, in both themes', () => {
    expect(RESPONSE_HISTORY_COLORS).toHaveLength(8)
    for (const theme of [0, 1]) {
      const colours = RESPONSE_HISTORY_COLORS.map((pair) => pair[theme])
      expect(new Set(colours).size).toBe(8)
    }
  })

  it('stays clear of every colour the live curves are drawn in', () => {
    // Light theme, where the live curves are the darker of each pair: a history item that looked
    // like the live gain, an input, the phase, the coherence or the delay would defeat the point.
    for (const [light] of RESPONSE_HISTORY_COLORS)
      for (const taken of TAKEN) expect(distance(light, taken), `${light} vs ${taken}`).toBeGreaterThan(60)
  })

  it('keeps the history colours apart from each other', () => {
    const light = RESPONSE_HISTORY_COLORS.map((pair) => pair[0])
    for (let i = 0; i < light.length; i++)
      for (let j = i + 1; j < light.length; j++)
        expect(distance(light[i], light[j]), `${light[i]} vs ${light[j]}`).toBeGreaterThan(60)
  })

  it('wraps past the eighth rather than running out', () => {
    expect(responseHistoryColor(8)).toBe(responseHistoryColor(0))
    expect(responseHistoryColor(-1)).toBe(responseHistoryColor(7))
  })

  it('lists the drawn items in one order for the chart and the rail', () => {
    const entry = (id: number, kind: string, visible: boolean, traces = 1) =>
      ({ id, visible, detail: { kind }, responseTraces: Array(traces).fill({}) }) as unknown as OverlayEntry
    const overlays = [
      entry(1, 'FrequencyResponse', true),
      entry(2, 'FrequencyResponse', false),
      entry(3, 'SteppedResponse', true),
      entry(4, 'FrequencyResponse', true),
      entry(5, 'FrequencyResponse', true, 0),
    ]
    expect(visibleCurveOverlays(overlays, 'Response').map((o) => o.id)).toEqual([1, 4])
  })

  it('draws a stored run of every kind whose curves arrive in a field of their own', () => {
    // Each of these carries no response_trace rows: the filter must name its field, or a ticked
    // history item gets a legend chip and no curve -- how the input-noise screen first shipped.
    const own = (id: number, kind: string, field: string) =>
      ({ id, visible: true, detail: { kind }, [field]: {} }) as unknown as OverlayEntry
    expect(visibleCurveOverlays([own(1, 'PotTracking', 'potTracking')], 'PotTracking')).toHaveLength(1)
    expect(visibleCurveOverlays([own(2, 'Monitor', 'monitor')], 'Monitor')).toHaveLength(1)
    expect(visibleCurveOverlays([own(3, 'InputNoise', 'inputNoise')], 'InputNoise')).toHaveLength(1)
  })
})
