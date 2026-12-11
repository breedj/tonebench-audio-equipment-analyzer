import { shallowRef, triggerRef, watch } from 'vue'
import { useAppTheme } from '../composables/useAppTheme'

/**
 * Panels in browser windows of their own (Joost, 2026-12-11; layout/dock.ts's `window` zone): a
 * results-drawer tab dragged off the page, or sent there from its ⋯ menu, for a bench with a second
 * monitor.
 *
 * <p><b>A window here is an extension of the main page, not a second copy of the app.</b> It is a
 * blank same-origin window the page opened, with the page's stylesheets copied in, and the panel is
 * the <em>same</em> component instance teleported into it (Vue's Teleport moves DOM between
 * documents as readily as within one). So it shares every store, the one stream, the open
 * measurement and any half-typed text with the main window, with nothing to synchronise. What that
 * costs:</p>
 * <ul>
 *   <li>It lives only as long as the page. Reloading or closing the main window closes these
 *   (`pagehide`, below), and a browser will not reopen several windows without a click each, so
 *   after a reload the panels are drawn back in the drawer and the strip offers <b>Reopen</b>.</li>
 *   <li>Code inside a panel that reaches for the global <code>document</code> or
 *   <code>window</code> acts on the main one. A panel that listens or observes asks which window it
 *   is in (composables/usePanelHost.ts): the spectrogram and the oscilloscope, their height fit and
 *   expand toggle, and the two popovers (History's row menu, the toolbar popover). uPlot's own
 *   end-of-drag listener is the main document's and cannot move, so a mouse-up here is forwarded.
 *   uPlot's pixel ratio is one for the whole page, the main window's: on a monitor with different
 *   scaling a chart here is drawn at that ratio — the right size, its sharpness the main
 *   monitor's.</li>
 * </ul>
 *
 * <p><b>It follows the open measurement</b> (Joost, 2026-12-11). Windows are keyed by panel, not by
 * measurement: another measurement of the same kind keeps the same instance in it, and a kind whose
 * dock also puts that panel in a window draws its own there. A screen that has no such panel leaves
 * the window up with a line saying so, which goes the moment a screen that has it is open again.</p>
 *
 * <p>Module-level state, outside the component tree, so a screen being swapped out cannot close a
 * window it does not own.</p>
 */

interface PanelWindow {
  win: Window
  /** Where the panel is teleported; `id="app"` so a popover's "is this press in the app" holds. */
  mount: HTMLElement
  placeholder: HTMLElement
  title: string
}

const windows = shallowRef(new Map<string, PanelWindow>())
/** Which panel keys a mounted screen is drawing in a window right now. */
const claimed = new Set<string>()
/** Called when the bench closes a window itself, so its screen can put the panel back. */
const closedHandlers = new Set<(key: string) => void>()
let pageUnloading = false

const WINDOW_WIDTH_PX = 560
const WINDOW_HEIGHT_PX = 680

/** The element a panel is teleported into, or null when it has no window open. Reactive. */
export function panelWindowMount(key: string): HTMLElement | null {
  return windows.value.get(key)?.mount ?? null
}

/** Whether a window is open for this panel. Reactive. */
export function hasPanelWindow(key: string): boolean {
  return windows.value.has(key)
}

/** Every panel with a window open. Reactive. */
export function openPanelWindowKeys(): string[] {
  return [...windows.value.keys()]
}

function updatePlaceholder(key: string) {
  const entry = windows.value.get(key)
  if (!entry) return
  entry.placeholder.style.display = claimed.has(key) ? 'none' : ''
}

/**
 * A screen saying which of its panels it is drawing in windows. The rest of the windows show
 * the "not part of this measurement" line until a screen claims them.
 */
export function claimPanelWindows(keys: readonly string[], previous: readonly string[] = []) {
  for (const key of previous) claimed.delete(key)
  for (const key of keys) claimed.add(key)
  for (const key of windows.value.keys()) updatePlaceholder(key)
}

export function onPanelWindowClosed(handler: (key: string) => void): () => void {
  closedHandlers.add(handler)
  return () => closedHandlers.delete(handler)
}

/** The colour classes on the app's shell (its root's first child): its text colour and its ground. */
export function shellColourClasses(shell: Element | null | undefined = document.getElementById('app')?.firstElementChild): string {
  const classes = (shell?.getAttribute('class') ?? '').split(/\s+/)
  return classes.filter((c) => /^(dark:)?(text|bg)-/.test(c)).join(' ')
}

function copyStyles(from: Document, to: Document) {
  for (const node of Array.from(from.head.querySelectorAll('link[rel="stylesheet"], style'))) {
    to.head.appendChild(to.importNode(node, true))
  }
}

const { isDark } = useAppTheme()
watch(isDark, (dark) => {
  for (const entry of windows.value.values()) entry.win.document.documentElement.classList.toggle('dark', dark)
})

/**
 * Opens (or finds) the window for one panel. Must be called from a user gesture — a pointer-up of
 * a drag or a click — which is the only thing a pop-up blocker lets through. Returns false when
 * the browser refused it.
 */
export function openPanelWindow(key: string, title: string): boolean {
  const existing = windows.value.get(key)
  if (existing && !existing.win.closed) {
    existing.win.focus()
    return true
  }
  const left = Math.max(0, window.screenX + window.outerWidth - WINDOW_WIDTH_PX - 40)
  const top = Math.max(0, window.screenY + 80)
  // A blank window: same-origin and usable at once, and a window already open under this name is
  // found rather than duplicated (a reload's "Reopen").
  const win = window.open('', `tonebench-panel-${key}`, `popup,width=${WINDOW_WIDTH_PX},height=${WINDOW_HEIGHT_PX},left=${left},top=${top}`)
  if (!win) return false

  const doc = win.document
  doc.open()
  doc.write('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>')
  doc.close()
  doc.title = `${title} – Tonebench`
  copyStyles(document, doc)
  doc.documentElement.classList.toggle('dark', isDark.value)
  doc.body.style.margin = '0'
  doc.body.style.backgroundColor = 'var(--surface-ground)'

  const root = doc.createElement('div')
  root.id = 'app'
  root.style.cssText = 'min-height:100vh;box-sizing:border-box;padding:8px;display:flex;flex-direction:column;gap:8px'
  // The app's shell sets the text colour and the ground every panel inherits; a box that names no
  // colour of its own (a tone's level, "+ Tone") came out black on the dark ground without it.
  // Taken from the shell rather than spelled here, so the two cannot drift apart.
  root.className = shellColourClasses()
  const placeholder = doc.createElement('p')
  placeholder.className = 'text-[13px] text-neutral-500 dark:text-neutral-400'
  placeholder.style.padding = '16px'
  placeholder.textContent = `${title} is not on screen for the measurement open now — that measurement has no ${title}, or its view is switched off. It comes back here when it is.`
  const mount = doc.createElement('div')
  mount.style.cssText = 'display:flex;flex-direction:column;flex:1 1 auto;min-height:0'
  root.append(placeholder, mount)
  doc.body.append(root)

  // uPlot ends a drag-zoom on a mouse-up it waits for on the main document — a module-level
  // binding a chart cannot move — so a release in this window is passed on to it. The coordinates
  // are this window's, which is right: uPlot reads them against the plot's own rectangle, which is
  // in this window too. Everything else on the main document that hears it treats a mouse-up as
  // "the press is over", which it is.
  doc.addEventListener('mouseup', (e) => {
    document.dispatchEvent(
      new MouseEvent('mouseup', {
        bubbles: true,
        cancelable: true,
        clientX: e.clientX,
        clientY: e.clientY,
        screenX: e.screenX,
        screenY: e.screenY,
        button: e.button,
        buttons: e.buttons,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
      }),
    )
  })

  win.addEventListener('pagehide', () => {
    const map = new Map(windows.value)
    if (map.get(key)?.win !== win) return
    map.delete(key)
    windows.value = map
    if (!pageUnloading) for (const handler of closedHandlers) handler(key)
  })

  const map = new Map(windows.value)
  map.set(key, { win, mount, placeholder, title })
  windows.value = map
  updatePlaceholder(key)
  return true
}

/** Closes one panel's window from the app (the panel was moved back into the page). */
export function closePanelWindow(key: string) {
  const entry = windows.value.get(key)
  if (!entry) return
  const map = new Map(windows.value)
  map.delete(key)
  windows.value = map
  entry.win.close()
}

// The page going away takes its windows with it: their content is this page's DOM, and a window
// left behind would be an empty frame with nothing that could ever fill it.
window.addEventListener('pagehide', () => {
  pageUnloading = true
  for (const entry of windows.value.values()) entry.win.close()
})

/** For a test or a hot reload: forget every window without closing anything. */
export function resetPanelWindowsForTest() {
  windows.value = new Map()
  claimed.clear()
  triggerRef(windows)
}
