import { onBeforeUnmount, ref, type Ref } from 'vue'

/**
 * Makes every figure in a manual page expandable, WITHOUT any page having to ask.
 *
 * <p>A figure is a `figure` element inside `.manual-prose`: a screenshot, a plotted chart, a
 * hand-drawn schematic, a wiring diagram and a flowchart all are one. Doing it from the dialog, by
 * looking at the DOM, instead of in each figure component is what covers the pages nobody is
 * rewriting at the moment, the simple guide's among them, and any figure added later.</p>
 *
 * <p>Three parts. A <b>MutationObserver</b> tags each figure as it appears (the pages load lazily,
 * and a flowchart draws after its page has mounted) so that it can be reached from the keyboard.
 * One <b>floating button</b>, owned by the dialog, is moved to whichever figure the pointer or the
 * keyboard focus is on — not a button written into every figure, so Vue's own rendering never has
 * a foreign node to trip over. And <b>opening</b> takes a copy of the figure's markup for the
 * viewer.</p>
 */

const FIGURE = '.manual-prose figure'
const EXPANDABLE_ATTR = 'data-expandable'

export interface FigureBox {
  top: number
  left: number
}

export function useFigureExpand(container: Ref<HTMLElement | null>) {
  const hovered = ref<HTMLElement | null>(null)
  const buttonBox = ref<FigureBox>({ top: 0, left: 0 })
  const viewerOpen = ref(false)
  const viewerHtml = ref('')
  const viewerLabel = ref('')
  const viewerIsImage = ref(false)

  let observer: MutationObserver | null = null
  let leaveTimer: ReturnType<typeof setTimeout> | undefined

  function label(figure: HTMLElement): string {
    const svg = figure.querySelector('svg[aria-label]')
    const img = figure.querySelector('img[alt]')
    const caption = figure.querySelector('figcaption')?.textContent?.trim()
    return (
      figure.getAttribute('aria-label') ||
      svg?.getAttribute('aria-label') ||
      img?.getAttribute('alt') ||
      caption ||
      'Figure'
    )
  }

  /** Tags every figure under `root` that has not been tagged yet. */
  function tag(root: ParentNode) {
    for (const figure of root.querySelectorAll<HTMLElement>(FIGURE)) {
      if (figure.hasAttribute(EXPANDABLE_ATTR)) continue
      figure.setAttribute(EXPANDABLE_ATTR, '')
      figure.tabIndex = 0
    }
  }

  function place(figure: HTMLElement) {
    const host = container.value
    if (!host) return
    const f = figure.getBoundingClientRect()
    const h = host.getBoundingClientRect()
    // In the host's own scrolling coordinates, so the button scrolls with the page it belongs to.
    buttonBox.value = {
      top: f.top - h.top + host.scrollTop + 6,
      left: Math.min(f.right, h.right - 12) - h.left + host.scrollLeft - 38,
    }
  }

  function show(figure: HTMLElement) {
    window.clearTimeout(leaveTimer)
    hovered.value = figure
    place(figure)
  }

  function hideSoon() {
    window.clearTimeout(leaveTimer)
    leaveTimer = setTimeout(() => {
      hovered.value = null
    }, 160)
  }

  function figureOf(target: EventTarget | null): HTMLElement | null {
    return target instanceof Element ? (target.closest(FIGURE) as HTMLElement | null) : null
  }

  function onPointerOver(event: PointerEvent) {
    const target = event.target
    if (target instanceof Element && target.closest('.manual-expand-button')) {
      window.clearTimeout(leaveTimer)
      return
    }
    const figure = figureOf(target)
    if (figure) show(figure)
    else hideSoon()
  }

  function onFocusIn(event: FocusEvent) {
    const figure = figureOf(event.target)
    if (figure) show(figure)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== ' ') return
    const target = event.target
    if (!(target instanceof HTMLElement) || !target.matches(FIGURE)) return
    event.preventDefault()
    open(target)
  }

  /**
   * A click on the figure itself opens it, as the zoom-in cursor promises. Left alone: a click on
   * anything that does something of its own (a link, a button, a form control), and the end of a
   * drag that selected text, so copying a caption does not throw the viewer open.
   */
  function onClick(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0) return
    const target = event.target
    if (!(target instanceof Element)) return
    if (target.closest('a, button, input, select, textarea, summary, label')) return
    const figure = figureOf(target)
    if (!figure) return
    if (window.getSelection()?.toString()) return
    open(figure)
  }

  /** Takes the figure's markup for the viewer, minus what this module added to it. */
  function open(figure: HTMLElement) {
    const copy = figure.cloneNode(true) as HTMLElement
    for (const el of [copy, ...copy.querySelectorAll<HTMLElement>(`[${EXPANDABLE_ATTR}]`)]) {
      el.removeAttribute(EXPANDABLE_ATTR)
      el.removeAttribute('tabindex')
    }
    viewerHtml.value = copy.outerHTML
    viewerLabel.value = label(figure)
    viewerIsImage.value = figure.querySelector('img') !== null && figure.querySelector('svg') === null
    viewerOpen.value = true
  }

  function openHovered() {
    if (hovered.value) open(hovered.value)
  }

  function closeViewer() {
    viewerOpen.value = false
  }

  /** Call once the container exists. */
  function start() {
    const host = container.value
    if (!host) return
    tag(host)
    observer = new MutationObserver(() => tag(host))
    observer.observe(host, { childList: true, subtree: true })
  }

  /** The page changed: whatever the pointer was on is gone. */
  function reset() {
    hovered.value = null
  }

  onBeforeUnmount(() => {
    observer?.disconnect()
    window.clearTimeout(leaveTimer)
  })

  return {
    hovered,
    buttonBox,
    viewerOpen,
    viewerHtml,
    viewerLabel,
    viewerIsImage,
    onPointerOver,
    onFocusIn,
    onKeyDown,
    onClick,
    hideSoon,
    openHovered,
    closeViewer,
    start,
    reset,
  }
}
