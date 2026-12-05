import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { nextTick, ref, watch } from 'vue'

/**
 * SpectrumChart redraws its stored overlays from a watch on exactly what it reads off them -- id,
 * visible and detail -- where it had `{ deep: true }`, which walked every column of every overlay on
 * each run: 100-160 ms of main thread with three overlays, on every visibility toggle and every
 * zoom re-fetch (review of 2026-12-05, Part 5). Two ways that goes wrong, and both are silent: the
 * deep watch coming back, and the chart starting to read a fourth field the watch does not follow,
 * which then never redraws when only that field changes.
 */
const src = resolve(import.meta.dirname, '..')
const chart = readFileSync(resolve(src, 'components/SpectrumChart.vue'), 'utf8')
const colours = readFileSync(resolve(src, 'measurements/spectrumOverlayColors.ts'), 'utf8')

const WATCHED = ['id', 'visible', 'detail']

describe("SpectrumChart's watch on its overlays", () => {
  it('is not deep', () => {
    expect(chart).not.toMatch(/watch\(\s*\(\)\s*=>\s*props\.overlays\s*,[^)]*deep:\s*true/)
    expect(chart).toContain('watch(() => props.overlays.map((o) => [o.id, o.visible, o.detail]), update)')
  })

  it('follows every field the chart and its colour helpers read off an overlay', () => {
    const read = new Set<string>()
    for (const text of [chart, colours])
      for (const m of text.matchAll(/\b(?:overlay|only|o)\.(\w+)/g)) read.add(m[1])
    // `o.` is also a loop variable over other things in neither file; anything read here that is not
    // a field of an OverlayEntry would show up below as well, and should be looked at.
    expect([...read].sort()).toEqual([...WATCHED].sort())
  })

  it('fires on a toggle, a replaced detail and a re-issued list, as the deep watch did', async () => {
    const overlays = ref([{ id: 1, visible: true, detail: { name: 'a', channelsData: [] as number[] } }])
    let runs = 0
    watch(() => overlays.value.map((o) => [o.id, o.visible, o.detail]), () => { runs++ })

    overlays.value[0].visible = false
    await nextTick()
    expect(runs).toBe(1)

    overlays.value[0].detail = { ...overlays.value[0].detail, channelsData: [1] }
    await nextTick()
    expect(runs).toBe(2)

    overlays.value = [...overlays.value, { id: 2, visible: true, detail: { name: 'b', channelsData: [] } }]
    await nextTick()
    expect(runs).toBe(3)
  })
})
