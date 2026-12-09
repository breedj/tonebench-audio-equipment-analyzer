import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SCOPE_RAIL_ITEMS, scopeDrawerTabs } from './scopeRailItems'
import { railItemsInOrder } from './iconRail'

/**
 * The oscilloscope in the icon-rail frame (HANDOVER.md §3.4, 2026-12-09), audited as text the way
 * impulseFrame.test.ts audits the impulse screen: both of its panels are one form each, mounted once
 * and feeding several rail items through RailItemPortal.
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const config = read('../components/ScopeConfigPanel.vue')
const display = read('../components/ScopeDisplayPanel.vue')

function scopeBranch(): string {
  const start = app.indexOf('<IconRailLayout ref="scopeRail" :items="SCOPE_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the oscilloscope renders through IconRailLayout').toBeGreaterThan(0)
  return app.slice(start, end)
}

const portalsIn = (text: string) => [...text.matchAll(/<RailItemPortal item="([a-z-]+)">/g)].map((m) => m[1])

describe('the oscilloscope in the icon-rail frame', () => {
  it('reaches every rail item exactly once, by a slot or by a portal', () => {
    const slots = [...scopeBranch().matchAll(/<template #item-([a-z-]+)>/g)].map((m) => m[1])
    expect(slots).toEqual(['generator', 'acquire', 'filters', 'display'])
    const reached = [...slots, ...portalsIn(config), ...portalsIn(display)]
    expect(reached.sort()).toEqual(SCOPE_RAIL_ITEMS.map((item) => item.id).sort())
  })

  it('carries Trigger, Vertical, Math and Mask to their own items', () => {
    for (const [text, item, title] of [
      [config, 'trigger', 'Trigger'],
      [display, 'vertical', 'Vertical'],
      [display, 'math', 'Math'],
      [display, 'mask', 'Mask'],
    ] as const) {
      const at = text.indexOf(`<RailItemPortal item="${item}">`)
      expect(at, item).toBeGreaterThan(0)
      expect(text.slice(at, at + 200), item).toMatch(new RegExp(`title="${title}"`))
    }
    // Acquisition stays where the panel is mounted, and is its first section, so it carries the
    // Acquire item's pin and close buttons.
    expect(config.indexOf('<CollapsibleSection title="Acquisition">')).toBeLessThan(config.indexOf('<RailItemPortal'))
  })

  it('makes the slope a segmented control, as the handover asks', () => {
    expect(config).toContain('<SegmentedToggle v-model="form.slope" :options="slopeOptions" group-label="Trigger slope" />')
  })

  it('takes Autofit and the annotations out of the Display panel', () => {
    expect(display).not.toContain('@click="autofitAll"')
    expect(display).toContain('defineExpose({ autofitAll })')
    expect(display).not.toContain('<AnnotationsPanel')
    // On the chart card's toolbar now (ScopeChartChrome), on both views.
    expect(scopeBranch()).toContain('@autofit="scopeDisplayPanel?.autofitAll()"')
  })

  it('puts Autoset, Force trigger and the run trio in the measurement bar, in that order', () => {
    const bar = app.indexOf('<div v-else-if="isOscilloscope" class="ml-2 flex shrink-0 items-center gap-2" role="group" aria-label="Run controls">')
    expect(bar).toBeGreaterThan(0)
    const order = [
      '@click="autosetOscilloscope"',
      '@click="forceOscilloscopeTrigger"',
      '@click="scopeConfigPanel?.run()"',
      '@click="scopeConfigPanel?.run(true)"',
      '@click="cancelOscilloscopeRun"',
    ].map((click) => app.indexOf(click, bar))
    expect(order.every((at) => at > bar)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    // And nowhere inside the frame any more.
    expect(scopeBranch()).not.toContain('@click="autosetOscilloscope"')
  })

  it('moves everything that was under the chart into the drawer', () => {
    const branch = scopeBranch()
    const drawer = branch.slice(branch.indexOf('<ResultsDrawer :tabs="SCOPE_DRAWER_TABS">'))
    for (const tag of ['<ScopeMeasurementTable', '<ScopeTrendPanel', '<AnnotationsDrawerPanel', '<MeasurementNotesPanel', '<HistoryTable']) {
      expect(drawer, tag).toContain(tag)
    }
    expect(branch).not.toContain('<MeasurementChecklist')
    expect(branch).not.toContain('<MeasurementHistoryPanel')
  })
})

describe('SCOPE_RAIL_ITEMS', () => {
  it('has unique ids, at most nine, Setup before View as listed', () => {
    const ids = SCOPE_RAIL_ITEMS.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.length).toBeLessThanOrEqual(9)
    expect(railItemsInOrder(SCOPE_RAIL_ITEMS).map((item) => item.id)).toEqual(ids)
    expect(ids).toEqual(['generator', 'acquire', 'trigger', 'filters', 'mask', 'vertical', 'math', 'display'])
  })

  it('gives the drawer the handover’s tabs, with the standard three after them', () => {
    expect(scopeDrawerTabs().map((tab) => tab.id)).toEqual(['measurements', 'trend', 'annotations', 'notes', 'history'])
  })
})
