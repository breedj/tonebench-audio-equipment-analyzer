import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Two impedance details the 2026-12-05 review found, both in text the server half cannot see:
 * the pass count a continuous noise run shows, and a Save button offered over a calibration
 * standard. The server halves are ImpedanceRunDetailsTests.
 */
const read = (relative: string) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')

describe('the impedance screen', () => {
  it("takes the pass number from the curve's frame rather than counting curves", () => {
    // A noise run publishes a curve after every record, so counting curves counted records.
    const source = read('./useImpedance.ts')
    expect(source).toMatch(/passesCompleted\.value = Math\.max\(passesCompleted\.value, frame\.header\.seq\)/)
    expect(source).not.toMatch(/passesCompleted\.value \+= 1/)
  })

  it('does not offer to save a calibration standard as a result', () => {
    const app = read('../App.vue')
    expect(app).toContain("impedanceTraces.value.every((t) => t.kind === 'OpenCal' || t.kind === 'ShortCal')")
    expect(app).toContain(':disabled="impedanceRunning || impedanceTraces.length === 0 || impedanceShowsAStandard"')
  })
})
