import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { computed } from 'vue'
import { createRailItemContext } from './railItemContext'
import { RESPONSE_RAIL_ITEMS, responseDrawerTabs } from './responseRailItems'
import { railItemsInOrder } from './iconRail'

/**
 * The frequency-response screen (chirp and stepped sine) in the icon-rail frame (2026-12-09), audited
 * as text the way sweepFrame.test.ts audits the sweeps: a rail item with no slot is a button that
 * opens an empty fly-out, a panel left in two places is two copies of one form, and a run button left
 * on the screen and added to the bar is two of them.
 */

// Line endings normalised: a Windows checkout (core.autocrlf) hands these files over as CRLF.
const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const display = read('../components/FrequencyResponseDisplayPanel.vue')

function responseBranch(): string {
  const start = app.indexOf('<IconRailLayout :items="RESPONSE_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the response screen renders through IconRailLayout').toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return app.slice(start, end)
}

describe('the frequency-response screen in the icon-rail frame', () => {
  it('fills a slot for every rail item: two named, and one per display section from the v-for', () => {
    const branch = responseBranch()
    const slots = [...branch.matchAll(/<template #item-([a-z-]+)>/g)].map((match) => match[1])
    expect(slots).toEqual(['generator', 'stability'])
    expect(branch).toContain('<template v-for="section in RESPONSE_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>')
    const sections = app.match(/const RESPONSE_DISPLAY_SECTIONS = \[([^\]]*)\]/)?.[1].match(/'([a-z]+)'/g)?.map((s) => s.slice(1, -1))
    expect([...slots, ...(sections ?? [])].sort()).toEqual(RESPONSE_RAIL_ITEMS.map((item) => item.id).sort())
  })

  it('every section the v-for asks for is one the display panel draws', () => {
    for (const section of ['range', 'display']) expect(display).toContain(`shows('${section}')`)
  })

  it('fills a slot for every drawer tab', () => {
    const branch = responseBranch()
    const tabs = [...branch.matchAll(/<template #tab-([a-z-]+)>/g)].map((match) => match[1])
    expect(tabs.sort()).toEqual(responseDrawerTabs({ stepped: true, fitted: true }).map((tab) => tab.id).sort())
  })

  it('renders each panel exactly once, and none of the old rail furniture', () => {
    const branch = responseBranch()
    for (const tag of [
      '<FrequencyResponseConfigPanel',
      '<SteppedResponseConfigPanel',
      '<FrequencyResponseDisplayPanel',
      '<ResponseStabilityPanel',
      '<ResponsePoleZeroPanel',
      '<ResponseFormulaPanel',
      '<ResponseMeasurementsPanel',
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
  })

  it('carries Run / Single / Run sweep / Stop in the measurement bar', () => {
    const group = app.indexOf('<div v-else-if="isFrequencyResponse" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('</div>', group))
    expect(bar).toContain('@click="runFrequencyResponse(true)"')
    expect(bar).toContain('@click="runFrequencyResponse(false)"')
    expect(bar).toContain('@click="steppedResponseConfigPanel?.run()"')
    expect(bar).toContain('@click="cancelFrequencyResponse"')
  })

  it('lets only the display instance run "Autofit when measurement done", and hides the rail-only furniture', () => {
    expect(display).toContain("if (props.section && props.section !== 'display') return")
    expect(display).toMatch(/<button\s+v-if="!section"/)
    expect(display).toContain('<AnnotationsPanel v-if="!section"')
  })

  it('puts the frequency window first in the Range item, the one section every projection shows', () => {
    const first = display.indexOf('<CollapsibleSection', display.indexOf('<template>'))
    expect(display.slice(first, first + 120)).toContain('title="Frequency range (Hz)"')
  })

  it('hands the pin and close button to the next section when the one holding them goes', () => {
    // The level window is the Range item's first section under Bode only.
    const context = createRailItemContext(computed(() => 'flyout' as const), () => {}, () => {})
    const level = context.claim()
    const frequency = context.claim()
    expect([level.owns.value, frequency.owns.value]).toEqual([true, false])
    level.release()
    expect(frequency.owns.value).toBe(true)
  })
})

describe('RESPONSE_RAIL_ITEMS / responseDrawerTabs', () => {
  it('has unique ids, Setup before View', () => {
    const ids = RESPONSE_RAIL_ITEMS.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(railItemsInOrder(RESPONSE_RAIL_ITEMS).map((item) => item.id)).toEqual(ids)
  })

  it('offers the fit only with a fitted model on screen, and Live sweep only to the stepped sine', () => {
    const shown = (stepped: boolean, fitted: boolean) =>
      responseDrawerTabs({ stepped, fitted })
        .filter((tab) => !tab.hidden)
        .map((tab) => tab.id)
    expect(shown(false, false)).toEqual(['readouts', 'measurements', 'annotations', 'notes', 'history'])
    expect(shown(false, true)).toEqual(['poles', 'formula', 'readouts', 'measurements', 'annotations', 'notes', 'history'])
    expect(shown(true, false)).toEqual(['live', 'readouts', 'measurements', 'annotations', 'notes', 'history'])
  })
})
