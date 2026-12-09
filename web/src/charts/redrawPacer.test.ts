import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { nextRedrawDelayMs, SLIDER_MIN_GAP_MS } from './redrawPacer'

describe('nextRedrawDelayMs', () => {
  it('draws at once when nothing has been drawn yet, or long enough ago', () => {
    expect(nextRedrawDelayMs(1000, null, 0)).toBe(0)
    expect(nextRedrawDelayMs(1000, 500, 100)).toBe(0)
  })

  it('waits at least the minimum gap after a cheap redraw', () => {
    expect(nextRedrawDelayMs(1010, 1000, 20)).toBe(SLIDER_MIN_GAP_MS - 10)
  })

  it('waits as long as an expensive redraw took, so the thread is free half the time', () => {
    // The 827 ms freeze measured on a drag: the next redraw waits 827 ms after it, not one frame.
    expect(nextRedrawDelayMs(1000, 1000, 827)).toBe(827)
  })

  it('treats a nonsense duration as cheap rather than as never', () => {
    expect(nextRedrawDelayMs(1000, 1000, Number.NaN)).toBe(SLIDER_MIN_GAP_MS)
  })
})

describe('the 3D decay chart', () => {
  const chart = readFileSync(resolve(__dirname, '../components/DecaySurface3dChart.vue'), 'utf8')

  it('paces its redraws, drafts during a drag, and redraws nothing off screen', () => {
    expect(chart).toContain('nextRedrawDelayMs(performance.now(), lastRedrawEndMs, lastRedrawMs)')
    expect(chart).toContain('setDraftPainting(chart, interacting)')
    expect(chart).toContain('new IntersectionObserver(')
    expect(chart).toMatch(/if \(!onScreen \|\| redrawFrame !== 0 \|\| redrawTimer !== 0\) return/)
  })
})
