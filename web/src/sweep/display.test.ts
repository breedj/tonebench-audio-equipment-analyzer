import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  snapSweepAxisWindow,
  SWEEP_X_FROM_HZ_OPTIONS,
  SWEEP_X_TO_HZ_OPTIONS,
  SWEEP_Y_MAX_PERCENT_OPTIONS,
  SWEEP_Y_MIN_PERCENT_OPTIONS,
} from './display'
import { sweepLoadOhmsFromParams } from './readings'

describe('snapSweepAxisWindow', () => {
  // Set axis wrote a zoomed window straight into the sweep panel's boxes, two pairs of which are
  // dropdowns; 137.24 Hz in a select whose options are 100 and 200 renders blank.
  const zoom = { xMin: 137.24, xMax: 6250.5, yMin: 0.00042, yMax: 0.37 }

  it('snaps the frequency and percent pairs outward onto values their dropdowns offer', () => {
    const w = snapSweepAxisWindow(zoom, true, true)
    expect(w).toEqual({ xMin: 100, xMax: 10000, yMin: 0.0001, yMax: 1 })
    expect(SWEEP_X_FROM_HZ_OPTIONS).toContain(w.xMin)
    expect(SWEEP_X_TO_HZ_OPTIONS).toContain(w.xMax)
    expect(SWEEP_Y_MIN_PERCENT_OPTIONS).toContain(w.yMin)
    expect(SWEEP_Y_MAX_PERCENT_OPTIONS).toContain(w.yMax)
  })

  it('leaves the typed pairs alone: a level axis, and the dB axis', () => {
    expect(snapSweepAxisWindow(zoom, false, false)).toEqual(zoom)
  })

  it('falls back to the list end past either end of it', () => {
    const w = snapSweepAxisWindow({ xMin: 1, xMax: 1e7, yMin: 1e-9, yMax: 500 }, true, true)
    expect(w).toEqual({ xMin: 5, xMax: 500000, yMin: 0.000001, yMax: 100 })
  })

  it('is what the panel lists, so the two cannot drift apart', () => {
    const panel = readFileSync(resolve(import.meta.dirname, '..', 'components', 'SweepDisplayPanel.vue'), 'utf8')
    expect(panel).toContain('const Y_MAX_OPTIONS = SWEEP_Y_MAX_PERCENT_OPTIONS')
    expect(panel).toContain('const X_TO_OPTIONS = SWEEP_X_TO_HZ_OPTIONS')
  })
})

describe('sweepLoadOhmsFromParams', () => {
  // A stored run's power was worked out against its own load, so the readout's "(n Ω)" beside it has
  // to name that load; the cursor readout named the live panel's on every history row.
  it("reads a stored run's load, and 8 Ω when it says nothing usable", () => {
    expect(sweepLoadOhmsFromParams('{"loadOhms":4}')).toBe(4)
    expect(sweepLoadOhmsFromParams('{"loadOhms":0}')).toBe(8)
    expect(sweepLoadOhmsFromParams('{')).toBe(8)
    expect(sweepLoadOhmsFromParams(null)).toBe(8)
    expect(sweepLoadOhmsFromParams(undefined)).toBe(8)
  })
})
