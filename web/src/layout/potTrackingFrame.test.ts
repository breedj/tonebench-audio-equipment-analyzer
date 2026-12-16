import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { POT_TRACKING_DISPLAY_SECTIONS, POT_TRACKING_DRAWER_TABS, POT_TRACKING_RAIL_ITEMS } from './potTrackingRailItems'

/**
 * The potentiometer-tracking screen in the icon-rail frame, audited as text the way
 * crosstalkFrame.test.ts audits its screen: a rail item with no slot is a button that opens an empty
 * fly-out, a panel left in two places is two copies of one form, and a run button on the screen as
 * well as in the bar is two of them.
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const display = read('../components/PotTrackingDisplayPanel.vue')
const chrome = read('../components/PotTrackingChartChrome.vue')

function branch(): string {
  const start = app.indexOf('<IconRailLayout ref="potTrackingRail" :items="POT_TRACKING_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the screen renders through IconRailLayout').toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return app.slice(start, end)
}

describe('the potentiometer-tracking screen in the icon-rail frame', () => {
  it('fills a slot for every rail item: Tracking by name, one per display section from the v-for', () => {
    const b = branch()
    const slots = [...b.matchAll(/<template #item-([a-z-]+)>/g)].map((m) => m[1])
    expect(slots).toEqual(['tracking'])
    expect(b).toContain('<template v-for="section in POT_TRACKING_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>')
    expect([...slots, ...POT_TRACKING_DISPLAY_SECTIONS].sort()).toEqual(POT_TRACKING_RAIL_ITEMS.map((i) => i.id).sort())
  })

  it('every section the v-for asks for is one the display panel draws', () => {
    for (const section of POT_TRACKING_DISPLAY_SECTIONS) expect(display).toContain(`props.section === '${section}'`)
  })

  it('fills a slot for every drawer tab', () => {
    const tabs = [...branch().matchAll(/<template #tab-([a-z-]+)>/g)].map((m) => m[1])
    expect(tabs).toEqual(POT_TRACKING_DRAWER_TABS.map((t) => t.id))
  })

  it('renders each panel exactly once, and no run button of its own', () => {
    const b = branch()
    for (const tag of ['<PotTrackingConfigPanel', '<PotTrackingDisplayPanel', '<PotTrackingChart', '<PotTrackingChartChrome', '<PotTrackingMeasurementsPanel', '<HistoryTable', '<MeasurementNotesPanel']) {
      expect(b.split(tag + '\n').length + b.split(tag + ' ').length - 2, tag).toBe(1)
    }
    expect(b).not.toContain('btn-run-go')
  })

  it('carries Run / Stop in the measurement bar', () => {
    const group = app.indexOf('<div v-else-if="isPotTracking" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('</div>', group))
    expect(bar).toContain('@click="potTrackingConfigPanel?.run()"')
    expect(bar).toContain('@click="cancelPotTracking"')
  })

  it('binds every switch on the card to the display state, holding none of its own', () => {
    for (const model of ['showBand', 'showTolerance', 'thickLines']) {
      expect(chrome).toContain(`defineModel<boolean>('${model}'`)
      expect(branch()).toContain(`v-model:${model.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="potTrackingDisplay.${model}"`)
    }
    expect(chrome).not.toMatch(/\bref\(/)
  })

  it('lets go of its poll when the screen is left', () => {
    expect(app).toContain('if (selected) startPotTrackingPoll()')
    expect(app).toContain('else stopPotTrackingPoll()')
  })
})
