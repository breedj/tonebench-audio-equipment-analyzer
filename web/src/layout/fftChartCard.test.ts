import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The FFT chart card's three rows (narrow design step 2, 2026-12-09), audited as text — this suite
 * runs on `environment: node`.
 *
 * <p>The rule pinned here is the handover's first: <b>every setting has one home, and the toolbar,
 * the View menu and the legend are shortcuts to it</b>. So every display switch the rail's Display
 * panel draws must be reachable from the legend row or the View menu, and each of those must bind the
 * one useChartDisplay store rather than a copy — a switch that wrote a local ref would look right and
 * change nothing.</p>
 */
// Line endings normalised: a Windows checkout (core.autocrlf) hands these files over as CRLF.
const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const chart = read('../components/SpectrumChart.vue')
const legend = read('../components/SpectrumLegendRow.vue')
const viewMenu = read('../components/FftViewMenu.vue')
const panel = read('../components/ChartDisplayPanel.vue')
const popover = read('../components/ToolbarPopover.vue')
const toggle = read('../components/ToggleSwitch.vue')

/** The v-model targets in the rail Display panel's own section. */
function displaySectionModels(): string[] {
  const start = panel.indexOf(`v-if="section === 'display'"`)
  const end = panel.indexOf('</CollapsibleSection>', start)
  const section = panel.slice(start, end)
  return [...section.matchAll(/v-model="(\w+)"/g)].map((m) => m[1])
}

describe('the FFT chart card', () => {
  it('draws the status strip, the toolbar and the legend row, in that order', () => {
    const strip = chart.indexOf('data-chart-status-strip')
    const readouts = chart.indexOf('<slot name="readouts" />')
    const legendRow = chart.indexOf('<SpectrumLegendRow')
    expect(strip).toBeGreaterThan(0)
    expect(readouts).toBeGreaterThan(strip)
    expect(legendRow).toBeGreaterThan(readouts)
  })

  it('keeps the progress bar a role="progressbar" inside the strip', () => {
    const strip = chart.slice(chart.indexOf('data-chart-status-strip'), chart.indexOf('<slot name="readouts" />'))
    expect(strip).toContain('role="progressbar"')
  })

  it('draws Set axis, View and the legend only on screen, never in a report', () => {
    expect(chart).toMatch(/<ToolbarPopover v-if="screenState" label="Set axis"/)
    expect(chart).toMatch(/<ToolbarPopover v-if="screenState" label="View"/)
    expect(chart).toMatch(/<SpectrumLegendRow v-if="screenState"/)
  })

  it('reaches every switch on the rail Display panel from the legend row or the View menu', () => {
    const models = displaySectionModels()
    expect(models.length).toBeGreaterThan(8)
    for (const model of models) {
      const inLegend = new RegExp(`\\b${model}\\b`).test(legend)
      const inMenu = new RegExp(`v-model="${model}"`).test(viewMenu)
      expect(inLegend || inMenu, `${model} has no shortcut on the chart card`).toBe(true)
    }
  })

  it('binds the shortcuts to the one display store, not to copies', () => {
    expect(legend).toContain('= useChartDisplay()')
    expect(viewMenu).toContain('= useChartDisplay()')
    expect(legend).not.toMatch(/\bref\(/)
    expect(viewMenu).not.toMatch(/\bref\(/)
  })
})

describe('the toolbar popover', () => {
  it('takes Esc in the capture phase and marks it handled, so a rail fly-out under it stays open', () => {
    // On the window the popover is in: the app's, or a panel window's (layout/panelWindows.ts).
    expect(popover).toContain("(host.defaultView ?? window).addEventListener('keydown', onKeydown, true)")
    expect(popover).toContain('event.preventDefault()')
  })
})

describe('the switch', () => {
  it('is a role="switch" button carrying aria-checked', () => {
    expect(toggle).toContain('role="switch"')
    expect(toggle).toContain(':aria-checked="model"')
  })
})
