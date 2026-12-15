import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * The unpinned sidebar's menu opens on the mouse entering the rail and covers it, so a click on a
 * rail icon lands on whatever the menu has under the pointer. So the rail is the menu's rows, slot
 * for slot: the same padding, the same 40 px header rows in the same order, the same 42 px pitch
 * below. A Run list icon put on the rail alone (2026-12-15) moved every icon one menu row down, so
 * clicking FFT 1k opened the sweep below it; one beside New measurement in the menu and under the +
 * on the rail was in a different place in each (Joost, 2026-12-15).
 */
describe('the collapsed sidebar rail', () => {
  const src = readFileSync(new URL('./MeasurementSidebar.vue', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  const railStart = src.indexOf('<div v-if="!pinned"')
  const rail = src.slice(railStart, src.indexOf('<nav', railStart))
  const menuStart = src.indexOf('<div\n      v-if="expanded"')
  const menu = src.slice(menuStart, src.indexOf('<nav', menuStart))

  /** The header rows, in order: the first line of each tag that carries the marker. */
  function heads(block: string): string[] {
    return [...block.matchAll(/<(div|button)\b[^>]*data-sidebar-head[^>]*>/g)].map((m) => m[0])
  }

  it('has the menu’s header rows, in the menu’s order, each 40 px tall', () => {
    expect(railStart).toBeGreaterThan(0)
    expect(menuStart).toBeGreaterThan(0)
    const railHeads = heads(rail)
    const menuHeads = heads(menu)
    expect(railHeads).toHaveLength(2)
    expect(menuHeads).toHaveLength(2)
    for (const tag of [...railHeads, ...menuHeads]) expect(tag).toContain('h-10')
    // Row 1 is New measurement in both, row 2 the run list in both.
    expect(rail.indexOf('aria-label="New measurement"')).toBeLessThan(rail.indexOf('data-run-list-open'))
    expect(menu.indexOf('New measurement')).toBeLessThan(menu.indexOf('data-run-list-open'))
    expect(menuHeads[1]).toContain('data-run-list-open')
    // Every button of the rail's header sits in one of those rows.
    expect(rail.match(/<button\b/g)).toHaveLength(2)
  })

  it('pads its rows as the menu does: 8 px above, 8 px between', () => {
    expect(rail).toMatch(/<div v-if="!pinned" class="[^"]*\bgap-2\b[^"]*\bpy-2\b/)
    expect(menu).toMatch(/class="flex flex-col gap-2 p-2"/)
  })

  it('selects a row from its grip, where a click on a rail icon lands once the menu is open', () => {
    const grip = /<span\b[^>]*title="Drag to reorder"[^>]*>/.exec(src.slice(src.indexOf('<nav', menuStart)))?.[0] ?? ''
    expect(grip).toContain('@click="onGripClick(t.id)"')
    expect(src).toMatch(/function onGripClick\(id: number\) \{[^}]*if \(!locked\(id\)\) onSelect\(id\)/)
  })

  it('keeps the menu open while the pointer is on it, focus leaving or not', () => {
    // Pressing the grip sends focus to the page; closing the menu there lost the click.
    const handler = src.slice(src.indexOf('function onFocusOut'), src.indexOf('\n}\n', src.indexOf('function onFocusOut')))
    expect(handler).toContain("aside.matches(':hover')")
    expect(handler.indexOf("matches(':hover')")).toBeLessThan(handler.indexOf('hovered.value = false'))
  })

  it('marks the open measurement on the rail with more than a tint', () => {
    const icons = src.slice(src.indexOf('<nav', railStart), src.indexOf('</nav>', railStart))
    expect(icons).toContain('ring-2')
    expect(icons).toContain(':aria-current=')
  })
})
