import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WINDOW_TABS, windowAllowedFor } from '../layout/dock'

const here = dirname(fileURLToPath(import.meta.url))
const read = (path: string) => readFileSync(resolve(here, path), 'utf8').replace(/\r\n/g, '\n')

/**
 * A chart that can be put in a window of its own must listen and observe in the window it is in
 * (usePanelHost.ts): the main window's mouse-up never hears a release in the other window, and the
 * main window's ResizeObserver goes quiet while the main window is minimised. Read as text, nothing
 * in a .vue being testable here.
 */
describe('charts offered a window of their own', () => {
  const charts = { spectrogram: '../components/SpectrogramChart.vue', oscilloscope: '../components/OscilloscopeChart.vue' }

  it('are offered one', () => {
    for (const id of Object.keys(charts)) {
      expect(WINDOW_TABS.has(id)).toBe(true)
      expect(windowAllowedFor(`tab:${id}`)).toBe(true)
    }
  })

  for (const [id, path] of Object.entries(charts)) {
    it(`${id}: listens and observes in its host window, never the main one`, () => {
      const source = read(path)
      expect(source).toContain('usePanelHost()')
      expect(source).toContain('useHostResizeObserver(')
      expect(source).toMatch(/useHostListener\(panelHost, 'window', 'mouseup'/)
      expect(source).not.toMatch(/window\.addEventListener\('(mouseup|keydown|resize)'/)
      expect(source).not.toContain('new ResizeObserver(')
    })

    it(`${id}: refreshes uPlot's cached rectangle on its own window's scroll and resize`, () => {
      const source = read(path)
      expect(source).toContain("useHostListener(panelHost, 'window', 'resize', staleRect)")
      expect(source).toContain("useHostListener(panelHost, 'window', 'scroll', staleRect, true)")
    })

    // uPlot attaches `syncRect` only inside `if (showCursor)`, and the spectrogram has `cursor: { show: false }`:
    // the unguarded call threw "plot?.syncRect is not a function" on every resize and scroll.
    it(`${id}: calls syncRect as optional, because uPlot defines it only while the cursor is shown`, () => {
      const source = read(path)
      expect(source).toContain('plot?.syncRect?.(true)')
      expect(source).not.toContain('plot?.syncRect(true)')
    })
  }

  it('fit their height to the window they are in, and expand and collapse on its Esc', () => {
    const fit = read('../charts/useResultChartHeight.ts')
    expect(fit).toContain('rootEl.ownerDocument !== document')
    expect(fit).toContain("useHostListener(panelHost, 'window', 'resize'")
    expect(read('./useExpandedChart.ts')).toContain("useHostListener<KeyboardEvent>(usePanelHost(), 'document', 'keydown'")
  })

  it('are told which window they are in by both hosts a panel can move with', () => {
    expect(read('../components/DrawerTabHost.vue')).toContain('provide(PANEL_HOST_KEY')
    expect(read('../components/RailItemHost.vue')).toContain('PANEL_HOST_KEY,')
    expect(read('../components/ResultsDrawer.vue')).toContain(':host="hostOf(tab.id)"')
  })

  it("forward a release in the window to the main document, where uPlot's drag waits for it", () => {
    const windows = read('../layout/panelWindows.ts')
    expect(windows).toMatch(/doc\.addEventListener\('mouseup'[\s\S]{0,80}document\.dispatchEvent\(\s*new MouseEvent\('mouseup'/)
  })
})
