import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CMRR_DISPLAY_SECTIONS, CMRR_DRAWER_TABS, CMRR_RAIL_ITEMS } from './cmrrRailItems'

/**
 * The CMRR screen in the icon-rail frame, audited as text the way inputNoiseFrame.test.ts audits
 * its screen: a slot per rail item and drawer tab, each panel once, Continue in Run's place while
 * the run waits for the re-cabling, and every switch on the card bound to the display state.
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const config = read('../components/CmrrConfigPanel.vue')
const display = read('../components/CmrrDisplayPanel.vue')
const chrome = read('../components/CmrrChartChrome.vue')

function branch(): string {
  const start = app.indexOf('<IconRailLayout :items="CMRR_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the screen renders through IconRailLayout').toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return app.slice(start, end)
}

describe('the CMRR screen in the icon-rail frame', () => {
  it('fills a slot for every rail item: Sweep by name, one per display section', () => {
    const b = branch()
    const slots = [...b.matchAll(/<template #item-([a-z-]+)>/g)].map((m) => m[1])
    expect(slots).toEqual(['sweep'])
    expect(b).toContain('<template v-for="section in CMRR_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>')
    expect([...slots, ...CMRR_DISPLAY_SECTIONS].sort()).toEqual(CMRR_RAIL_ITEMS.map((i) => i.id).sort())
  })

  it('every section the v-for asks for is one the display panel draws', () => {
    for (const section of CMRR_DISPLAY_SECTIONS) expect(display).toContain(`props.section === '${section}'`)
  })

  it('fills a slot for every drawer tab, Measurements first', () => {
    const tabs = [...branch().matchAll(/<template #tab-([a-z-]+)>/g)].map((m) => m[1])
    expect(tabs).toEqual(CMRR_DRAWER_TABS.map((t) => t.id))
    expect(tabs[0]).toBe('measurements')
  })

  it('renders each panel exactly once, and no run button of its own', () => {
    const b = branch()
    for (const tag of ['<CmrrConfigPanel', '<CmrrDisplayPanel', '<CmrrChart', '<CmrrChartChrome', '<CmrrMeasurementsPanel', '<HistoryTable', '<MeasurementNotesPanel']) {
      expect(b.split(tag + '\n').length + b.split(tag + ' ').length - 2, tag).toBe(1)
    }
    expect(b).not.toContain('btn-run-go')
  })

  it('carries Run sweep, Continue in its place while the run waits, and Stop in the measurement bar', () => {
    const group = app.indexOf('<div v-else-if="isCmrr" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('<div v-else-if=', group + 10))
    expect(bar).toContain('v-if="!cmrrWaiting"')
    expect(bar).toContain('@click="cmrrConfigPanel?.run()"')
    expect(bar).toContain('@click="continueCmrr"')
    expect(bar).toContain('@click="cancelCmrr"')
  })

  it('shows the re-cabling the pause waits for above the chart, where it cannot be missed', () => {
    const b = branch()
    const banner = b.indexOf('data-cmrr-waiting')
    expect(banner).toBeGreaterThan(0)
    expect(banner).toBeLessThan(b.indexOf('<CmrrChart'))
    expect(b).toContain('{{ cmrrWaitingFor }}')
  })

  it('binds every switch on the card to the display state, holding none of its own', () => {
    for (const model of ['showLeft', 'showRight', 'thickLines']) {
      expect(chrome).toContain(`defineModel<boolean>('${model}'`)
      expect(branch()).toContain(`v-model:${model.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="cmrrDisplay.${model}"`)
    }
    expect(chrome).toContain(`defineModel<CmrrTrace>('trace'`)
    expect(chrome).not.toMatch(/\bref\(/)
  })

  it('lets go of its poll when the screen is left', () => {
    expect(app).toContain('if (selected) startCmrrPoll()')
    expect(app).toContain('else stopCmrrPoll()')
  })

  it('restores its display from the stored JSON alone, never over the outgoing measurement', () => {
    expect(app).toContain('cmrrDisplay.value = cmrrDisplayFromParams(paramsJson)')
  })

  it('types every frequency box as text through v-frequency', () => {
    const boxes = [...config.matchAll(/<input v-frequency[^>]*>/g)].map((m) => m[0])
    expect(boxes.length).toBe(2)
    for (const box of boxes) expect(box).toContain('type="text"')
  })
})
