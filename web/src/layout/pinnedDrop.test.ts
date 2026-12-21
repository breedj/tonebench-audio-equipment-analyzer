import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Where a pinned panel lands when it is dropped (2026-12-21).
 *
 * <p>A text audit, the drop handling living in `IconRailLayout.vue`, where nothing is testable here.
 * The fault it guards: a panel body is `display: contents`, so it has no box, and measuring it read
 * every pointer as below the panel's middle — no panel could be dropped above the top one.</p>
 */
const layout = readFileSync(resolve(__dirname, '../components/IconRailLayout.vue'), 'utf8')
const dropPlace = layout.slice(layout.indexOf('function dropPlace('), layout.indexOf('function markOf('))

describe('dropping a pinned panel', () => {
  it('measures the item wrapper, never the boxless body', () => {
    expect(dropPlace).toContain("closest<HTMLElement>('[data-rail-item]')")
    expect(dropPlace).not.toMatch(/\bbody\.getBoundingClientRect\(\)/)
    expect(layout).toMatch(/data-rail-item-body[^>]*class="contents"|class="contents"[^>]*data-rail-item-body|data-rail-item-body/)
  })

  it('sorts the panels by where they are on screen, the pin order being CSS order rather than DOM order', () => {
    expect(dropPlace).toContain('.sort((a, b) => a.box.top - b.box.top)')
  })

  it('takes the drop handling from dropPlace in both the dragover and the drop', () => {
    const over = layout.slice(layout.indexOf('function onDragOver('), layout.indexOf('function onDrop('))
    const drop = layout.slice(layout.indexOf('function onDrop('), layout.indexOf('function onDragEnd('))
    expect(over).toContain('dropPlace(event)')
    expect(drop).toContain('dropPlace(event)')
    expect(over).not.toContain('pinnedBodyUnder(event)')
    expect(drop).not.toContain('pinnedBodyUnder(event)')
  })
})
