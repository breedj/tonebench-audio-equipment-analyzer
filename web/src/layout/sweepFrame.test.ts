import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sweepDrawerTabs, sweepRailItems } from './sweepRailItems'
import { railItemsInOrder } from './iconRail'

/**
 * The three distortion sweeps in the icon-rail frame (2026-12-09), audited as text the way
 * fftFrame.test.ts audits the FFT screen: a rail item with no slot is a button that opens an empty
 * fly-out, a panel left in two places is two copies of one form, and a run button left on the screen
 * and added to the bar is two of them.
 */

// Line endings normalised: a Windows checkout (core.autocrlf) hands these files over as CRLF.
const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const chart = read('../components/ThdSweepChart.vue')
const display = read('../components/SweepDisplayPanel.vue')

function sweepBranch(): string {
  const start = app.indexOf('<IconRailLayout :items="sweepRailItemList">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the sweep screens render through IconRailLayout').toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return app.slice(start, end)
}

describe('the sweep screens in the icon-rail frame', () => {
  it('fills a slot for every rail item: #item-sweep, and one per display section from the v-for', () => {
    const branch = sweepBranch()
    const slots = [...branch.matchAll(/<template #item-([a-z-]+)>/g)].map((match) => match[1])
    expect(slots).toEqual(['sweep'])
    expect(branch).toContain('<template v-for="section in SWEEP_DISPLAY_SECTIONS" :key="section" #[`item-${section}`]>')
    const sections = app.match(/const SWEEP_DISPLAY_SECTIONS = \[([^\]]*)\]/)?.[1].match(/'([a-z]+)'/g)?.map((s) => s.slice(1, -1))
    const ids = sweepRailItems(true).map((item) => item.id)
    expect(['sweep', ...(sections ?? [])].sort()).toEqual([...ids].sort())
  })

  it('every display section the v-for asks for is one SweepDisplayPanel draws', () => {
    for (const section of ['level', 'xaxis', 'display']) expect(display).toContain(`shows('${section}')`)
  })

  it('renders each panel exactly once, and none of the old rail furniture', () => {
    const branch = sweepBranch()
    for (const tag of ['<SweepConfigPanel', '<AmplitudeSweepConfigPanel', '<ImdSweepConfigPanel', '<SweepDisplayPanel', '<HistoryTable', '<AnnotationsDrawerPanel', '<MeasurementNotesPanel']) {
      expect(branch.split(tag).length - 1, tag).toBe(1)
    }
    expect(branch).not.toContain('<MeasurementLayout')
    expect(branch).not.toContain('<MeasurementChecklist')
    expect(branch).not.toContain('<MeasurementHistoryPanel')
    expect(branch).not.toContain('btn-run-go')
  })

  it('carries Run sweep / Cancel in the measurement bar', () => {
    const group = app.indexOf('<div v-else-if="isSweepKind" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('Cancel\n', group))
    expect(bar).toContain('@click="activeSweepPanel?.run()"')
    expect(bar).toContain('@click="cancelSweep"')
  })

  it('sends the readings table to the Live sweep tab, and the host is in that tab', () => {
    const branch = sweepBranch()
    expect(branch).toContain('readings-to="#sweep-readings-host"')
    const live = branch.slice(branch.indexOf('<template #tab-live>'), branch.indexOf('</template>', branch.indexOf('<template #tab-live>')))
    expect(live).toContain('id="sweep-readings-host"')
    expect(live).toContain('<SweepFftPreviewChart')
    expect(live).toContain('<SweepScopePreviewChart')
    // The chart keeps the table under the plot when nobody names a target -- a report's export.
    expect(chart).toContain(':disabled="!props.readingsTo"')
  })

  it('lets only the display instance run "Autofit when measurement done"', () => {
    expect(display).toContain("if (props.section && props.section !== 'display') return")
  })
})

describe('sweepRailItems / sweepDrawerTabs', () => {
  it('has the same ids on both axes, unique, Setup before View', () => {
    const freq = sweepRailItems(true)
    const level = sweepRailItems(false)
    expect(freq.map((item) => item.id)).toEqual(level.map((item) => item.id))
    const ids = freq.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(railItemsInOrder(freq).map((item) => item.id)).toEqual(ids)
    expect(freq.find((item) => item.id === 'xaxis')?.label).toBe('Freq.')
    expect(level.find((item) => item.id === 'xaxis')?.label).toBe('Voltage')
  })

  it('offers Live sweep first, then the three standard tabs', () => {
    const shown = (tabs: ReturnType<typeof sweepDrawerTabs>) => tabs.filter((tab) => !tab.hidden).map((tab) => tab.id)
    expect(shown(sweepDrawerTabs())).toEqual(['live', 'readouts', 'annotations', 'notes', 'history'])
  })

  it('offers Noise modulation on the THD-vs-amplitude screen only, and keeps its id on the others', () => {
    expect(sweepDrawerTabs(true).find((tab) => tab.id === 'noise-modulation')?.hidden).toBe(false)
    expect(sweepDrawerTabs(false).find((tab) => tab.id === 'noise-modulation')?.hidden).toBe(true)
    expect(sweepDrawerTabs(true).map((tab) => tab.id)).toEqual(sweepDrawerTabs(false).map((tab) => tab.id))
  })
})
