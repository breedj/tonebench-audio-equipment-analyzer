import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { OUTPUT_IMPEDANCE_DRAWER_TABS, OUTPUT_IMPEDANCE_RAIL_ITEMS } from './outputImpedanceRailItems'
import { railItemsInOrder } from './iconRail'

/**
 * The output-impedance screen in the icon-rail frame (2026-12-09), audited as text the way
 * crosstalkFrame.test.ts audits crosstalk: a rail item with no slot is a button that
 * opens an empty fly-out, a panel left in two places is two copies of one form, and a run button left
 * on the screen and added to the bar is two of them.
 */

// Line endings normalised: a Windows checkout (core.autocrlf) hands these files over as CRLF.
const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const display = read('../components/OutputImpedanceDisplayPanel.vue')
const chrome = read('../components/OutputImpedanceChartChrome.vue')

function zoutBranch(): string {
  const start = app.indexOf('<IconRailLayout :items="OUTPUT_IMPEDANCE_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the output-impedance screen renders through IconRailLayout').toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return app.slice(start, end)
}

describe('the output-impedance screen in the icon-rail frame', () => {
  it('fills a slot for every rail item: Sweep by name, one per display section from the v-for', () => {
    const branch = zoutBranch()
    const slots = [...branch.matchAll(/<template #item-([a-z-]+)>/g)].map((match) => match[1])
    expect(slots).toEqual(['sweep'])
    expect(branch).toContain('<template v-for="section in OUTPUT_IMPEDANCE_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>')
    const sections = app.match(/const OUTPUT_IMPEDANCE_DISPLAY_SECTIONS = \[([^\]]*)\]/)?.[1].match(/'([a-z]+)'/g)?.map((s) => s.slice(1, -1))
    expect([...slots, ...(sections ?? [])].sort()).toEqual(OUTPUT_IMPEDANCE_RAIL_ITEMS.map((item) => item.id).sort())
  })

  it('every section the v-for asks for is one the display panel draws', () => {
    for (const section of ['range', 'display']) expect(display).toContain(`shows('${section}')`)
  })

  it('fills a slot for every drawer tab', () => {
    const tabs = [...zoutBranch().matchAll(/<template #tab-([a-z-]+)>/g)].map((match) => match[1])
    expect(tabs).toEqual(OUTPUT_IMPEDANCE_DRAWER_TABS.map((tab) => tab.id))
  })

  it('renders each panel exactly once, and none of the old rail furniture', () => {
    const branch = zoutBranch()
    for (const tag of [
      '<OutputImpedanceConfigPanel',
      '<OutputImpedanceDisplayPanel',
      '<OutputImpedanceReadoutPanel',
      '<OutputImpedanceChartChrome',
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

  it("carries Run sweep / Continue / Stop in the measurement bar, Continue in Run sweep's place", () => {
    const group = app.indexOf('<div v-else-if="isOutputImpedance" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('<div v-else-if="isImpulseResponse"', group))
    expect(bar).toContain('v-if="!outputImpedanceWaiting"')
    expect(bar).toContain('@click="outputImpedanceConfigPanel?.run()"')
    expect(bar).toContain('@click="continueOutputImpedance"')
    expect(bar).toContain('@click="cancelOutputImpedance"')
  })

  it('shows the warning line above the chart, not only in the drawer', () => {
    const branch = zoutBranch()
    expect(branch.indexOf('data-output-impedance-warning')).toBeGreaterThan(0)
    expect(branch.indexOf('data-output-impedance-warning')).toBeLessThan(branch.indexOf('<ImpedanceChart'))
  })

  it('keeps the load-change banner above the chart, where it cannot be missed', () => {
    const branch = zoutBranch()
    expect(branch.indexOf('data-output-impedance-waiting')).toBeGreaterThan(0)
    expect(branch.indexOf('data-output-impedance-waiting')).toBeLessThan(branch.indexOf('<ImpedanceChart'))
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
    expect(models.sort()).toEqual(['autofitOnDone', 'showDampingFactor', 'showDataPoints', 'showPhase', 'thickLines', 'zScale'])
    const use = zoutBranch().split('<OutputImpedanceChartChrome')[1]
    for (const model of models) expect(use).toContain(`v-model:${model.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="outputImpedance`)
  })

  it('quotes the readings through outputImpedance/readings.ts, as the Measurements tab and the report do', () => {
    expect(chrome).toContain("from '../outputImpedance/readings'")
    expect(chrome).toContain('zoutReadings(props.trace, props.nominalOhms, props.phaseAvailable')
  })
})

describe('OUTPUT_IMPEDANCE_RAIL_ITEMS / OUTPUT_IMPEDANCE_DRAWER_TABS', () => {
  it('has unique ids, Setup before View', () => {
    const ids = OUTPUT_IMPEDANCE_RAIL_ITEMS.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(railItemsInOrder(OUTPUT_IMPEDANCE_RAIL_ITEMS).map((item) => item.id)).toEqual(ids)
  })

  it('opens the drawer on the readings', () => {
    expect(OUTPUT_IMPEDANCE_DRAWER_TABS.map((tab) => tab.id)).toEqual(['measurements', 'annotations', 'notes', 'history'])
  })
})
