import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FFT_RAIL_ITEMS, fftDrawerTabs } from './fftRailItems'
import { railItemsInOrder } from './iconRail'

/**
 * The FFT screen in the icon-rail frame (2026-12-08), audited as text — this suite runs on
 * `environment: node`, so markup is read rather than mounted, the technique shell.test.ts uses.
 *
 * <p>What it pins is the wiring nothing else would notice going wrong: a rail item whose slot was
 * never filled is a button that opens an empty fly-out, a panel left in two slots is two copies of one
 * form where only one is the real one, and a run trio left on the screen and added to the bar is two
 * Stop buttons.</p>
 */

// Line endings normalised: a Windows checkout (core.autocrlf) hands these files over as CRLF.
const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')

/** The FFT screen's branch: from the `v-else` that ends the chain of screens to the frame's close. */
function fftBranch(): string {
  const start = app.indexOf('<IconRailLayout :items="FFT_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the FFT screen renders through IconRailLayout').toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return app.slice(start, end)
}

describe('the FFT screen in the icon-rail frame', () => {
  it('fills a slot for every rail item, and no slot nobody asked for', () => {
    const branch = fftBranch()
    const slots = [...branch.matchAll(/<template #item-([a-z-]+)>/g)].map((match) => match[1])
    expect(slots.sort()).toEqual(FFT_RAIL_ITEMS.map((item) => item.id).sort())
  })

  it('renders each settings panel exactly once', () => {
    const branch = fftBranch()
    for (const tag of ['<GeneratorPanel', '<SpectrumConfigPanel', '<BandwidthWeightingPanel', '<FilterChainPanel', '<HistoryTable']) {
      expect(branch.split(tag).length - 1, tag).toBe(1)
    }
    for (const section of ['level', 'freq', 'display', 'annotations']) {
      expect(branch.split(`section="${section}"`).length - 1, section).toBe(1)
    }
  })

  it('has no MeasurementLayout of its own and no run row in a rail', () => {
    const branch = fftBranch()
    expect(branch).not.toContain('<MeasurementLayout')
    expect(branch).not.toContain('btn-run-go')
  })

  it('carries Run/Single/Stop in the measurement bar, on the FFT screen only', () => {
    const group = app.indexOf('<div v-if="isFftScreen" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('</div>', app.indexOf('Stop\n', group)))
    expect(bar).toContain('btn-run-go')
    expect(bar).toContain('btn-run-single')
    expect(bar).toContain('btn-run-stop')
    expect(bar).toContain('@click="runFromCurrentSettings"')
    expect(bar).toContain('@click="singleShotCapture"')
    expect(bar).toContain('@click="stopMeasurement"')
  })

  it('puts every run trio between the measurement name and Save, and the help button at the far right', () => {
    const name = app.indexOf('{{ currentType?.name }}</span>')
    const save = app.indexOf('title="Save the current settings into this measurement."')
    const trios = [...app.matchAll(/role="group" aria-label="Run controls"/g)].map((m) => m.index!)
    expect(trios).toHaveLength(13)
    for (const at of trios) {
      expect(at).toBeGreaterThan(name)
      expect(at).toBeLessThan(save)
    }
    expect(app).toContain('class="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full')
  })

  it('isFftScreen is the negation of every screen arm before the v-else', () => {
    const arms = [...app.matchAll(/^ {10}<template v-(?:else-)?if="(\w+)">/gm)].map((match) => match[1])
    const decl = app.slice(app.indexOf('const isFftScreen = computed('), app.indexOf('const isFftScreen = computed(') + 600)
    expect(arms.length).toBeGreaterThan(5)
    for (const arm of arms) expect(decl, arm).toContain(`!${arm}.value`)
  })
})

describe('FFT_RAIL_ITEMS', () => {
  it('has unique ids, at most nine (one Ctrl digit each), and Setup before View as listed', () => {
    const ids = FFT_RAIL_ITEMS.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.length).toBeLessThanOrEqual(9)
    expect(railItemsInOrder(FFT_RAIL_ITEMS).map((item) => item.id)).toEqual(ids)
  })
})

describe('the FFT screen results drawer', () => {
  const ALL_VIEWS_ON = { spectrogram: true, oscilloscope: true, harmonics: true, otherPeaks: true, ripple: true, dynamicRange: true, meters: true, goniometer: true }

  it('fills a slot for every drawer tab, and no slot nobody asked for', () => {
    const branch = fftBranch()
    expect(branch).toContain('<ResultsDrawer :tabs="fftDrawerTabList"')
    const slots = [...branch.matchAll(/<template #tab-([a-z-]+)>/g)].map((match) => match[1])
    expect(slots.sort()).toEqual(fftDrawerTabs(ALL_VIEWS_ON).map((tab) => tab.id).sort())
  })

  it('puts Notes, History and the extra views in the drawer, not under the chart', () => {
    const branch = fftBranch()
    const drawer = branch.indexOf('<ResultsDrawer')
    for (const tag of ['<ReadoutsPanel', '<SpectrogramChart', '<OscilloscopeChart', '<HarmonicsTable', '<OtherPeaksTable', '<RippleTable', '<DynamicRangePanel', '<LevelMetersPanel', '<GoniometerPanel', '<MeasurementNotesPanel', '<HistoryTable', 'section="annotations"']) {
      expect(branch.indexOf(tag), tag).toBeGreaterThan(drawer)
    }
  })

  it('lists each stored result once: the merged table, not the checklist and History details', () => {
    const branch = fftBranch()
    for (const tag of ['<MeasurementChecklist', '<MeasurementHistoryPanel', '<OverlayList']) {
      expect(branch, tag).not.toContain(tag)
    }
  })

  it('offers every tab when every view is on, and hides only the views that are off', () => {
    expect(fftDrawerTabs(ALL_VIEWS_ON).filter((tab) => tab.hidden)).toEqual([])
    const none = fftDrawerTabs({ spectrogram: false, oscilloscope: false, harmonics: false, otherPeaks: false, ripple: false, dynamicRange: false, meters: false, goniometer: false })
    expect(none.filter((tab) => !tab.hidden).map((tab) => tab.id)).toEqual(['readouts', 'annotations', 'notes', 'history'])
    // Hidden, not absent: the spectrogram's body stays mounted and keeps its history.
    expect(none.map((tab) => tab.id)).toContain('spectrogram')
  })

  it('keeps every tab body mounted: shown and hidden by v-show, never by v-if', () => {
    const drawer = read('../components/ResultsDrawer.vue')
    const at = drawer.indexOf("? 'tabpanel'")
    const panel = drawer.slice(drawer.indexOf('<Teleport v-for="tab in tabs"'), at)
    expect(panel).toContain('v-for="tab in tabs"')
    expect(panel).toContain('v-show=')
    expect(panel).not.toContain('v-if=')
  })

  // A tab taken out of the drawer (layout/dock.ts) is the same element teleported, never a second
  // copy: an open dialog, a half-typed note and the spectrogram's history live in the instance.
  it('moves a tab out of the drawer by teleporting its body, never by remounting it', () => {
    const drawer = read('../components/ResultsDrawer.vue')
    expect(drawer).toContain('<Teleport v-for="tab in tabs" :key="tab.id" :defer="!isHome(tab.id)" :to="targetOf(tab.id)" :disabled="isHome(tab.id)">')
    expect((drawer.match(/<slot :name="`tab-\$\{tab\.id\}`" \/>/g) ?? []).length).toBe(1)
  })
})
