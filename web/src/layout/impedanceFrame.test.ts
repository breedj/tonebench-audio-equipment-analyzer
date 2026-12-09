import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { IMPEDANCE_RAIL_ITEMS, impedanceDrawerTabs } from './impedanceRailItems'
import { railItemsInOrder } from './iconRail'

/**
 * The impedance screen in the icon-rail frame (2026-12-09), audited as text the way
 * responseFrame.test.ts audits the frequency response. What is particular to this screen is that two
 * of its panels feed several rail items each through RailItemPortal, so "an item has a slot" is
 * "an item has a slot or a portal".
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const config = read('../components/ImpedanceConfigPanel.vue')
const display = read('../components/ImpedanceDisplayPanel.vue')

function impedanceBranch(): string {
  const start = app.indexOf('<IconRailLayout :items="IMPEDANCE_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the impedance screen renders through IconRailLayout').toBeGreaterThan(0)
  return app.slice(start, end)
}

const portalsIn = (text: string) => [...text.matchAll(/<RailItemPortal item="([a-z-]+)">/g)].map((m) => m[1])

describe('the impedance screen in the icon-rail frame', () => {
  it('reaches every rail item exactly once, by a slot or by a portal', () => {
    const branch = impedanceBranch()
    const slots = [...branch.matchAll(/<template #item-([a-z-]+)>/g)].map((m) => m[1])
    expect(slots).toEqual(['stimulus', 'display'])
    const reached = [...slots, ...portalsIn(config), ...portalsIn(display)]
    expect(reached.sort()).toEqual(IMPEDANCE_RAIL_ITEMS.map((item) => item.id).sort())
  })

  it('carries each settings section to its own item, and keeps Measurement settings in Stimulus', () => {
    for (const [item, title] of [
      ['fixture', 'Fixture'],
      ['calibrate', 'Calibration'],
      ['advanced', 'Advanced'],
    ]) {
      const at = config.indexOf(`<RailItemPortal item="${item}">`)
      expect(config.slice(at, at + 120), item).toContain(`<CollapsibleSection title="${title}"`)
    }
    const settings = config.indexOf('<CollapsibleSection title="Measurement settings">')
    expect(settings).toBeGreaterThan(0)
    expect(settings).toBeLessThan(config.indexOf('<RailItemPortal'))
  })

  it('puts the frequency window first in Range, the one section both views draw', () => {
    const at = display.indexOf('<RailItemPortal item="range">')
    const first = display.indexOf('<CollapsibleSection', at)
    expect(display.slice(first, first + 60)).toContain('title="Frequency axis"')
  })

  it('fills a slot for every drawer tab, Readings first', () => {
    const branch = impedanceBranch()
    const tabs = [...branch.matchAll(/<template #tab-([a-z-]+)>/g)].map((m) => m[1])
    expect(tabs).toEqual(impedanceDrawerTabs().map((tab) => tab.id))
    expect(tabs[0]).toBe('readings')
  })

  it('renders each panel exactly once, and none of the old rail furniture', () => {
    const branch = impedanceBranch()
    for (const tag of [
      '<ImpedanceConfigPanel',
      '<ImpedanceDisplayPanel',
      '<ImpedanceComparisonPanel',
      '<HistoryTable',
      '<AnnotationsDrawerPanel',
      '<MeasurementNotesPanel',
    ]) {
      expect(branch.split(tag).length - 1, tag).toBe(1)
    }
    expect(branch).not.toContain('<MeasurementLayout')
    expect(branch).not.toContain('<MeasurementChecklist')
    expect(branch).not.toContain('<MeasurementHistoryPanel')
    expect(branch).not.toContain('btn-run-go')
    expect(display).not.toContain('<AnnotationsPanel')
    expect(display).toContain('defineExpose({ autofitAll })')
  })

  it('carries Run / Single / Run sweep / Stop in the measurement bar', () => {
    const group = app.indexOf('<div v-else-if="isImpedance" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('Stop\n', group))
    expect(bar).toContain('@click="runImpedance(true)"')
    expect(bar).toContain('@click="runImpedance(false)"')
    expect(bar).toContain('@click="cancelImpedance"')
  })
})

describe('IMPEDANCE_RAIL_ITEMS', () => {
  it('has unique ids, Setup before View, in the handover order', () => {
    const ids = IMPEDANCE_RAIL_ITEMS.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(railItemsInOrder(IMPEDANCE_RAIL_ITEMS).map((item) => item.id)).toEqual([
      'stimulus',
      'fixture',
      'calibrate',
      'advanced',
      'range',
      'display',
    ])
  })
})
