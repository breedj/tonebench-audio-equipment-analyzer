import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WOW_FLUTTER_DISPLAY_SECTIONS, WOW_FLUTTER_DRAWER_TABS, WOW_FLUTTER_RAIL_ITEMS } from './wowFlutterRailItems'

/**
 * The wow and flutter screen in the icon-rail frame, audited as text the way cmrrFrame.test.ts
 * audits its screen: a slot per rail item and drawer tab, each panel once, Run and Stop in the
 * measurement bar, and every switch on the card bound to the display state.
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const config = read('../components/WowFlutterConfigPanel.vue')
const display = read('../components/WowFlutterDisplayPanel.vue')
const chrome = read('../components/WowFlutterChartChrome.vue')

function branch(): string {
  const start = app.indexOf('<IconRailLayout :items="WOW_FLUTTER_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the screen renders through IconRailLayout').toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return app.slice(start, end)
}

describe('the wow and flutter screen in the icon-rail frame', () => {
  it('fills a slot for every rail item: Tone by name, one per display section', () => {
    const b = branch()
    const slots = [...b.matchAll(/<template #item-([a-z-]+)>/g)].map((m) => m[1])
    expect(slots).toEqual(['tone'])
    expect(b).toContain('<template v-for="section in WOW_FLUTTER_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>')
    expect([...slots, ...WOW_FLUTTER_DISPLAY_SECTIONS].sort()).toEqual(WOW_FLUTTER_RAIL_ITEMS.map((i) => i.id).sort())
  })

  it('every section the v-for asks for is one the display panel draws', () => {
    for (const section of WOW_FLUTTER_DISPLAY_SECTIONS) expect(display).toContain(`props.section === '${section}'`)
  })

  it('fills a slot for every drawer tab, Measurements first', () => {
    const tabs = [...branch().matchAll(/<template #tab-([a-z-]+)>/g)].map((m) => m[1])
    expect(tabs).toEqual(WOW_FLUTTER_DRAWER_TABS.map((t) => t.id))
    expect(tabs[0]).toBe('measurements')
  })

  it('renders each panel exactly once, and no run button of its own', () => {
    const b = branch()
    for (const tag of [
      '<WowFlutterConfigPanel',
      '<WowFlutterDisplayPanel',
      '<WowFlutterChart',
      '<WowFlutterChartChrome',
      '<WowFlutterMeasurementsPanel',
      '<HistoryTable',
      '<MeasurementNotesPanel',
    ]) {
      expect(b.split(tag + '\n').length + b.split(tag + ' ').length - 2, tag).toBe(1)
    }
    expect(b).not.toContain('btn-run-go')
  })

  it('carries Run and Stop in the measurement bar', () => {
    const group = app.indexOf('<div v-else-if="isWowFlutter" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('<div v-else-if=', group + 10))
    expect(bar).toContain('@click="wowFlutterConfigPanel?.run()"')
    expect(bar).toContain('@click="cancelWowFlutter"')
  })

  it('binds every switch on the card to the display state, holding none of its own', () => {
    for (const model of ['weighted', 'showLeft', 'showRight', 'thickLines']) {
      expect(chrome).toContain(`defineModel<boolean>('${model}'`)
      expect(branch()).toContain(`v-model:${model.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="wowFlutterDisplay.${model}"`)
    }
    expect(chrome).toContain(`defineModel<WowFlutterView>('view'`)
    expect(chrome).not.toMatch(/\bref\(/)
  })

  it('lets go of its poll when the screen is left', () => {
    expect(app).toContain('if (selected) startWowFlutterPoll()')
    expect(app).toContain('else stopWowFlutterPoll()')
  })

  it('restores its display from the stored JSON alone, never over the outgoing measurement', () => {
    expect(app).toContain('wowFlutterDisplay.value = wowFlutterDisplayFromParams(paramsJson)')
  })

  it('types every frequency box as text through v-frequency', () => {
    for (const source of [config, display]) {
      const boxes = [...source.matchAll(/<input v-frequency[^>]*>/g)].map((m) => m[0])
      expect(boxes.length).toBeGreaterThan(0)
      for (const box of boxes) expect(box).toContain('type="text"')
    }
  })
})
