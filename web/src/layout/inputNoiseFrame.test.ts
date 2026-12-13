import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { INPUT_NOISE_DISPLAY_SECTIONS, INPUT_NOISE_DRAWER_TABS, INPUT_NOISE_RAIL_ITEMS } from './inputNoiseRailItems'

/**
 * The input-noise screen in the icon-rail frame, audited as text the way monitorFrame.test.ts
 * audits its screen -- plus the two things this one has of its own: the Noise item is a section
 * portalled out of the one config form, and Continue takes Run's place while the run waits.
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const config = read('../components/InputNoiseConfigPanel.vue')
const display = read('../components/InputNoiseDisplayPanel.vue')
const chrome = read('../components/InputNoiseChartChrome.vue')

function branch(): string {
  const start = app.indexOf('<IconRailLayout :items="INPUT_NOISE_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the screen renders through IconRailLayout').toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return app.slice(start, end)
}

describe('the input-noise screen in the icon-rail frame', () => {
  it('fills a slot for every rail item: Gain by name, Noise by portal, one per display section', () => {
    const b = branch()
    const slots = [...b.matchAll(/<template #item-([a-z-]+)>/g)].map((m) => m[1])
    expect(slots).toEqual(['gain'])
    expect(config).toContain('<RailItemPortal item="noise">')
    expect(b).toContain('<template v-for="section in INPUT_NOISE_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>')
    expect([...slots, 'noise', ...INPUT_NOISE_DISPLAY_SECTIONS].sort()).toEqual(INPUT_NOISE_RAIL_ITEMS.map((i) => i.id).sort())
  })

  it('every section the v-for asks for is one the display panel draws', () => {
    for (const section of INPUT_NOISE_DISPLAY_SECTIONS) expect(display).toContain(`props.section === '${section}'`)
  })

  it('fills a slot for every drawer tab, Measurements first', () => {
    const tabs = [...branch().matchAll(/<template #tab-([a-z-]+)>/g)].map((m) => m[1])
    expect(tabs).toEqual(INPUT_NOISE_DRAWER_TABS.map((t) => t.id))
    expect(tabs[0]).toBe('measurements')
  })

  it('renders each panel exactly once, and no run button of its own', () => {
    const b = branch()
    for (const tag of [
      '<InputNoiseConfigPanel',
      '<InputNoiseDisplayPanel',
      '<InputNoiseChart',
      '<InputNoiseChartChrome',
      '<InputNoiseMeasurementsPanel',
      '<HistoryTable',
      '<MeasurementNotesPanel',
    ]) {
      expect(b.split(tag + '\n').length + b.split(tag + ' ').length - 2, tag).toBe(1)
    }
    expect(b).not.toContain('btn-run-go')
  })

  it('carries Run, Continue in its place while the run waits, and Stop in the measurement bar', () => {
    const group = app.indexOf('<div v-else-if="isInputNoise" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('<div v-else-if=', group + 10))
    expect(bar).toContain('v-if="!inputNoiseWaiting"')
    expect(bar).toContain('@click="inputNoiseConfigPanel?.run()"')
    expect(bar).toContain('@click="continueInputNoise"')
    expect(bar).toContain('@click="cancelInputNoise"')
  })

  it('shows what the pause is waiting for above the chart, where it cannot be missed', () => {
    const b = branch()
    const banner = b.indexOf('data-input-noise-waiting')
    expect(banner).toBeGreaterThan(0)
    expect(banner).toBeLessThan(b.indexOf('<InputNoiseChart'))
    expect(b).toContain('{{ inputNoiseWaitingFor }}')
  })

  it('binds every switch on the card to the display state, holding none of its own', () => {
    for (const model of ['showLeft', 'showRight', 'showGain', 'showFloor', 'thickLines']) {
      expect(chrome).toContain(`defineModel<boolean>('${model}'`)
      expect(branch()).toContain(`v-model:${model.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="inputNoiseDisplay.${model}"`)
    }
    expect(chrome).toContain(`defineModel<InputNoiseTrace>('trace'`)
    expect(chrome).toContain(`defineModel<InputNoiseUnit>('unit'`)
    expect(chrome).not.toMatch(/\bref\(/)
  })

  it('lets go of its poll when the screen is left', () => {
    expect(app).toContain('if (selected) startInputNoisePoll()')
    expect(app).toContain('else stopInputNoisePoll()')
  })

  it('restores its display from the stored JSON alone, never over the outgoing measurement', () => {
    expect(app).toContain('inputNoiseDisplay.value = inputNoiseDisplayFromParams(paramsJson)')
  })

  it('types every frequency box as text through v-frequency', () => {
    const boxes = [...config.matchAll(/<input v-frequency[^>]*>/g)].map((m) => m[0])
    expect(boxes.length).toBe(4)
    for (const box of boxes) expect(box).toContain('type="text"')
  })
})
