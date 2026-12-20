import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LINE_ROLES } from '../charts/lineStyles'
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
  const start = app.indexOf('<IconRailLayout ref="monitorRail" :items="MONITOR_RAIL_ITEMS">')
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

  it('names which axis each figure is read on, in the dash the chart draws it in (Joost, 2026-12-14)', () => {
    const chart = read('../components/MonitorChart.vue')
    // The live run draws the right axis's figure in `monitor.second` -- dashed [5, 4] unless changed --
    // the left one in its input's line, and the legend's chip reads the same role.
    expect(chart).toContain("return lines.dash(c.axis === 'y2' ? 'monitor.second' : role)")
    expect(LINE_ROLES['monitor.second'].pattern).toEqual([5, 4])
    const legend = chrome.slice(chrome.indexOf('data-monitor-legend'))
    const left = legend.slice(legend.indexOf('data-legend-left-axis'), legend.indexOf('data-legend-right-axis'))
    const right = legend.slice(legend.indexOf('data-legend-right-axis'), legend.indexOf('historyChips'))
    expect(left).toContain('left axis')
    expect(left).not.toContain('stroke-dasharray')
    expect(right).toContain('right axis')
    expect(right).toContain('role="monitor.second"')
    expect(chrome).toContain('v-if="meta2"')
    expect(branch()).toContain(':metric2="monitorDisplay.metric2"')
  })

  it('lets go of its poll when the screen is left', () => {
    expect(app).toContain('if (selected) startMonitorPoll()')
    expect(app).toContain('else stopMonitorPoll()')
  })

  it('restores its display from the stored JSON alone, never over the outgoing measurement', () => {
    expect(app).toContain('monitorDisplay.value = monitorDisplayFromParams(paramsJson)')
  })
})
