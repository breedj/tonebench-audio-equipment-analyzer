import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * The unpinned sidebar's fly-out opens on the mouse entering the rail and covers it, so a click on a
 * rail icon lands on whatever the fly-out has under the pointer. The rail's measurement icons are
 * level with the fly-out's rows only while the rail has exactly one button above its list -- the +,
 * level with the fly-out's header row. A Run list icon added between the two (2026-12-15) put every
 * icon over the *next* measurement's row, so clicking FFT 1k opened the sweep below it.
 */
describe('the collapsed sidebar rail', () => {
  const src = readFileSync(new URL('./MeasurementSidebar.vue', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  const railStart = src.indexOf('<div v-if="!pinned"')
  const rail = src.slice(railStart, src.indexOf('<nav', railStart))

  it('has the + alone above its list of measurements', () => {
    expect(railStart).toBeGreaterThan(0)
    expect(rail.match(/<button\b/g)).toHaveLength(1)
    expect(rail).toContain('aria-label="New measurement"')
  })

  it('still offers the run list in the fly-out', () => {
    expect(src.slice(src.indexOf('<div\n      v-if="expanded"'))).toContain('data-run-list-open')
  })
})
