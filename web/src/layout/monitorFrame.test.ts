import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MONITOR_DISPLAY_SECTIONS, MONITOR_DRAWER_TABS, MONITOR_RAIL_ITEMS } from './monitorRailItems'

/**
 * The monitor screen in the icon-rail frame, audited as text the way potTrackingFrame.test.ts
 * audits its screen: a rail item with no slot is a button that opens an empty fly-out, a panel left
 * in two places is two copies of one form, and a run button on the screen as well as in the bar is
 * two of them.
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const display = read('../components/MonitorDisplayPanel.vue')
const chrome = read('../components/MonitorChartChrome.vue')

function branch(): string {
  const start = app.indexOf('<IconRailLayout :items="MONITOR_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the screen renders through IconRailLayout').toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return app.slice(start, end)
}

describe('the monitor screen in the icon-rail frame', () => {
  it('fills a slot for every rail item: Monitor by name, one per display section from the v-for', () => {
    const b = branch()
    const slots = [...b.matchAll(/<template #item-([a-z-]+)>/g)].map((m) => m[1])
    expect(slots).toEqual(['monitor'])
    expect(b).toContain('<template v-for="section in MONITOR_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>')
    expect([...slots, ...MONITOR_DISPLAY_SECTIONS].sort()).toEqual(MONITOR_RAIL_ITEMS.map((i) => i.id).sort())
  })

  it('every section the v-for asks for is one the display panel draws', () => {
    for (const section of MONITOR_DISPLAY_SECTIONS) expect(display).toContain(`props.section === '${section}'`)
  })

  it('fills a slot for every drawer tab', () => {
    const tabs = [...branch().matchAll(/<template #tab-([a-z-]+)>/g)].map((m) => m[1])
    expect(tabs).toEqual(MONITOR_DRAWER_TABS.map((t) => t.id))
  })

  it('renders each panel exactly once, and no run button of its own', () => {
    const b = branch()
    for (const tag of ['<MonitorConfigPanel', '<MonitorDisplayPanel', '<MonitorChart', '<MonitorChartChrome', '<MonitorMeasurementsPanel', '<HistoryTable', '<MeasurementNotesPanel']) {
      expect(b.split(tag + '\n').length + b.split(tag + ' ').length - 2, tag).toBe(1)
    }
    expect(b).not.toContain('btn-run-go')
  })

  it('carries Run / Stop in the measurement bar', () => {
    const group = app.indexOf('<div v-else-if="isMonitor" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('</div>', group))
    expect(bar).toContain('@click="monitorConfigPanel?.run()"')
    expect(bar).toContain('@click="cancelMonitor"')
  })

  it('binds every switch on the card to the display state, holding none of its own', () => {
    for (const model of ['showLeft', 'showRight', 'thickLines', 'showPoints']) {
      expect(chrome).toContain(`defineModel<boolean>('${model}'`)
      expect(branch()).toContain(`v-model:${model.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="monitorDisplay.${model}"`)
    }
    expect(chrome).toContain(`defineModel<MonitorMetric>('metric'`)
    expect(chrome).not.toMatch(/\bref\(/)
  })

  it('lets go of its poll when the screen is left', () => {
    expect(app).toContain('if (selected) startMonitorPoll()')
    expect(app).toContain('else stopMonitorPoll()')
  })

  it('restores its display from the stored JSON alone, never over the outgoing measurement', () => {
    expect(app).toContain('monitorDisplay.value = monitorDisplayFromParams(paramsJson)')
  })
})
