import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CROSSTALK_DRAWER_TABS, CROSSTALK_RAIL_ITEMS } from './crosstalkRailItems'
import { railItemsInOrder } from './iconRail'

/**
 * The crosstalk screen in the icon-rail frame (2026-12-09), audited as text the way
 * responseFrame.test.ts audits the frequency response: a rail item with no slot is a button that
 * opens an empty fly-out, a panel left in two places is two copies of one form, and a run button left
 * on the screen and added to the bar is two of them.
 */

// Line endings normalised: a Windows checkout (core.autocrlf) hands these files over as CRLF.
const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const display = read('../components/CrosstalkDisplayPanel.vue')
const chrome = read('../components/CrosstalkChartChrome.vue')

function crosstalkBranch(): string {
  const start = app.indexOf('<IconRailLayout :items="CROSSTALK_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the crosstalk screen renders through IconRailLayout').toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return app.slice(start, end)
}

describe('the crosstalk screen in the icon-rail frame', () => {
  it('fills a slot for every rail item: Sweep by name, one per display section from the v-for', () => {
    const branch = crosstalkBranch()
    const slots = [...branch.matchAll(/<template #item-([a-z-]+)>/g)].map((match) => match[1])
    expect(slots).toEqual(['sweep'])
    expect(branch).toContain('<template v-for="section in CROSSTALK_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>')
    const sections = app.match(/const CROSSTALK_DISPLAY_SECTIONS = \[([^\]]*)\]/)?.[1].match(/'([a-z]+)'/g)?.map((s) => s.slice(1, -1))
    expect([...slots, ...(sections ?? [])].sort()).toEqual(CROSSTALK_RAIL_ITEMS.map((item) => item.id).sort())
  })

  it('every section the v-for asks for is one the display panel draws', () => {
    for (const section of ['range', 'display']) expect(display).toContain(`shows('${section}')`)
  })

  it('fills a slot for every drawer tab', () => {
    const tabs = [...crosstalkBranch().matchAll(/<template #tab-([a-z-]+)>/g)].map((match) => match[1])
    expect(tabs).toEqual(CROSSTALK_DRAWER_TABS.map((tab) => tab.id))
  })

  it('renders each panel exactly once, and none of the old rail furniture', () => {
    const branch = crosstalkBranch()
    for (const tag of [
      '<CrosstalkConfigPanel',
      '<CrosstalkDisplayPanel',
      '<CrosstalkMeasurementsPanel',
      '<CrosstalkChartChrome',
      '<HistoryTable',
      '<AnnotationsDrawerPanel',
      '<MeasurementNotesPanel',
    ]) {
      expect(branch.split(tag).length - 1, tag).toBe(1)
    }
    expect(branch).not.toContain('<MeasurementLayout')
    expect(branch).not.toContain('<MeasurementStatusBar')
    expect(branch).not.toContain('<MeasurementChecklist')
    expect(branch).not.toContain('<MeasurementHistoryPanel')
    expect(branch).not.toContain('btn-run-go')
  })

  it('carries Run sweep / Stop in the measurement bar', () => {
    const group = app.indexOf('<div v-else-if="isCrosstalk" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('</div>', group))
    expect(bar).toContain('@click="crosstalkConfigPanel?.run()"')
    expect(bar).toContain('@click="cancelFrequencyResponse"')
  })

  it('lets only the display instance run "Autofit when measurement done", and leaves Autofit and annotations to the card and drawer', () => {
    expect(display).toContain("if (props.section && props.section !== 'display') return")
    expect(display).toContain('defineExpose({ autofitAll })')
    expect(display).not.toContain('<AnnotationsPanel')
    expect(display).not.toContain('btn-panel-accent')
  })

  it('holds no switch of its own on the card: every one is a model bound to the refs the Display item writes', () => {
    expect([...chrome.matchAll(/const (\w+) = ref</g)]).toHaveLength(0)
    const models = [...chrome.matchAll(/defineModel<[^>]+>\('(\w+)'/g)].map((m) => m[1])
    expect(models.sort()).toEqual(['autofitOnDone', 'showDataPoints', 'thickLines'])
    const use = crosstalkBranch().split('<CrosstalkChartChrome')[1]
    for (const model of models) expect(use).toContain(`v-model:${model.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="crosstalk`)
  })

  it('quotes the readings through crosstalk/readings.ts, as the Measurements tab and the report do', () => {
    expect(chrome).toContain("from '../crosstalk/readings'")
    expect(chrome).toContain('crosstalkReadings(t, { flooredHz: flooredHzFor(t.kind, props.floored) })')
  })
})

describe('CROSSTALK_RAIL_ITEMS / CROSSTALK_DRAWER_TABS', () => {
  it('has unique ids, Setup before View', () => {
    const ids = CROSSTALK_RAIL_ITEMS.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(railItemsInOrder(CROSSTALK_RAIL_ITEMS).map((item) => item.id)).toEqual(ids)
  })

  it('opens the drawer on the readings', () => {
    expect(CROSSTALK_DRAWER_TABS.map((tab) => tab.id)).toEqual(['measurements', 'annotations', 'notes', 'history'])
  })
})
