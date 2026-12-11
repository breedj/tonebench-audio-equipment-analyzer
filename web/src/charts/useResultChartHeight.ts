import { computed, nextTick, onBeforeUnmount, onMounted, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'
import { expandedChart } from '../composables/useExpandedChart'
import { useChartHeight } from '../composables/useChartHeight'
import { useProjects } from '../composables/useProjects'
import { CHART_HEIGHT_KEY_STEP_PX, chartHeightKey, heightFromDrag } from './chartHeightDrag'
import { MIN_RESULT_CHART_HEIGHT_PX, RESULT_CHART_HEIGHT_PX } from './dimensions'
import { DRAWER_COLLAPSED_PX } from '../layout/resultsDrawer'
import { useHostListener, usePanelHost } from '../composables/usePanelHost'

/**
 * The smallest a chart in a window of its own is drawn: well under the page's floor, a window being
 * something the bench sizes by hand and may make small on purpose.
 */
export const MIN_WINDOW_CHART_HEIGHT_PX = 160
/**
 * What is under a chart that fills a window: the window's own padding, the card's border and its
 * body's padding. Measured 2026-12-11 at 16 the page came out 5 px taller than the window in both
 * charts, which is a scrollbar for nothing.
 */
const WINDOW_BOTTOM_PX = 24

/** The class the grab bar carries; its look is the `.chart-height-grip` rule in style.css. */
export const CHART_GRIP_CLASS = 'chart-height-grip'

export interface ResultChartHeightOptions {
  /**
   * An element above the chart in the same column whose height the fit should reserve only part
   * of — the FFT screen's metrics row, so the chart and its readings share the view. Everything
   * above the chart is reserved in full by default; this names the one block that is not.
   * Observed for size changes of its own, since a metric added or removed changes it without the
   * window moving.
   */
  above?: Ref<HTMLElement | null | undefined>
  /**
   * How much of `above` to reserve. The default reserves all of it plus its bottom margin, i.e.
   * changes nothing; the FFT screen passes a function that reserves one line of tiles however
   * many lines there are, because a wall of metrics must not shrink the chart into a strip.
   */
  aboveHeight?: (el: HTMLElement) => number
  /**
   * A fixed drawing height to keep **in the page**, for a chart that is not the view's main one.
   *
   * <p>The oscilloscope and the spectrogram sit under the spectrum chart, and the two sweep previews
   * stack in the rail: fitting any of them to the view is exactly wrong, because several of them
   * share it. They keep the height they have always had, and this composable is used only for the
   * other half of its job - knowing that the root has been pinned over the viewport and giving it
   * the window. Without that an expanded preview is a 150 px plot adrift in a full-screen panel,
   * which is how the button would look broken rather than absent.</p>
   *
   * <p>The furniture is still measured in the page, because the expanded branch has no way to
   * measure it (a root at `inset: 0` is the window's height whatever it contains) and reads what
   * the page last saw.</p>
   */
  pageHeightPx?: MaybeRefOrGetter<number | undefined>
  /**
   * What distinguishes this chart from another of the same measurement kind that is on screen **at
   * the same time**, for the stored dragged height — see `chartHeightKey`. Almost no screen needs
   * one: a kind's fitted charts are nearly all alternatives chosen by a view switch, and one height
   * across those is what a reader wants rather than a surprise.
   */
  heightKey?: MaybeRefOrGetter<string | null | undefined>
  /**
   * Anything that changes the chart's own furniture without moving `<main>` — a legend that is
   * drawn under one view of a chart and not another, a panel that sits under the plot on one
   * projection and beside it on the next. The fit measures the furniture only when `<main>` is
   * resized, so a component that rearranges itself in place keeps the furniture of the arrangement
   * it was measured in; a change of this value re-measures once the DOM has caught up.
   */
  layoutKey?: () => unknown
}

/** The whole element plus its bottom margin — what a block above the chart costs the column. */
export function fullHeightWithMargin(el: HTMLElement): number {
  return el.getBoundingClientRect().height + parseFloat(getComputedStyle(el).marginBottom)
}

/**
 * Everything above the chart's root in the view: the measurement's toolbar row (its name, Save,
 * Save as…, Clear, the ? button) that `<main>` lays out above the layout, and whatever the screen
 * puts above the chart inside its column — the sweep and response screens' run-status line, the
 * FFT screen's metrics. Measured as the root's offset from main's content top rather than listed,
 * so it is whatever precedes the chart and not a list of what does today; `scrollTop` is added
 * back because the rectangle is where the root is drawn, not where it sits in the content. The
 * toolbar wraps onto two lines on a narrow window, which the ResizeObserver on main already sees.
 * Without this the fit was 26 px too tall on every screen (a 42 px toolbar row less main's 16 px
 * padding), 54 px on the screens with a status line, and the x axis's title sat below the fold
 * until the view was scrolled.
 */
function offsetAbove(main: HTMLElement, rootEl: HTMLElement): number {
  const contentTop = main.getBoundingClientRect().top + parseFloat(getComputedStyle(main).paddingTop)
  return rootEl.getBoundingClientRect().top - contentTop + scrolledAbove(main, rootEl)
}

/**
 * How far everything between the chart and `<main>` is scrolled, `<main>` included. One term on
 * every screen but the icon-rail frame's, whose chart column is a scroll container of its own
 * (IconRailLayout.vue): measured while that column was scrolled, the chart's rectangle is higher
 * than where it sits in the content by that column's offset, and the fit would hand the chart the
 * difference.
 */
function scrolledAbove(main: HTMLElement, rootEl: HTMLElement): number {
  let total = 0
  for (let el = rootEl.parentElement; el; el = el.parentElement) {
    total += el.scrollTop
    if (el === main) break
  }
  return total
}

/**
 * The marker on the icon-rail frame's chart column. Pinning a panel narrows that column without
 * moving `<main>`, and a narrower chart can wrap its header onto another row — a change of furniture
 * the observer on `<main>` would never hear about. The column is observed as well; writing the
 * chart's height cannot resize it (its height is the frame's, and it scrolls), so there is no
 * observer loop to fear.
 */
export const CHART_COLUMN_ATTRIBUTE = 'data-rail-chart-column'

/**
 * The marker a view puts on a column of charts that are all one view tall.
 *
 * <p>A decay surface is a heatmap and cannot overlay, so comparing runs means a chart each, stacked
 * — and each of them is meant to fit the view exactly as a lone chart does, with the stack
 * scrolling. Measured from its own root, the second chart reserves the first one and comes out at
 * the minimum height, the third shorter still: reported 2026-10-27 as the second, third and fourth
 * being less high than the top one.</p>
 *
 * <p>So a chart inside a marked column is fitted from the <em>column's</em> top rather than its own,
 * which gives every chart in it the same number by construction instead of by anything keeping two
 * measurements in step. An attribute rather than a prop because the fit is a fact about where the
 * chart sits, which the template is the one place that knows; and with no marked ancestor, or with
 * one chart in the column, it is exactly the offset of the chart itself.</p>
 *
 * <p>What it costs is that each chart's own caption is not reserved, so a stack of four scrolls by
 * four captions more than four views. That is the right way round — the caption belongs to the
 * chart under it, and the chart is a whole view.</p>
 */
export const CHART_STACK_ATTRIBUTE = 'data-chart-stack'

/**
 * The element a chart's fit is measured from: the column it is stacked in, or the chart itself.
 *
 * <p>Separate from the measuring so it can be tested — vitest runs in the node environment here,
 * where there is no `getBoundingClientRect` to measure with but a stand-in `closest` is two
 * lines. It is also the one place both cases go through, so the ordinary single chart cannot be
 * changed by accident while the stacked one is being fixed.</p>
 */
export function fitFrom<T extends { closest(selector: string): T | null }>(rootEl: T): T {
  return rootEl.closest(`[${CHART_STACK_ATTRIBUTE}]`) ?? rootEl
}

/**
 * The results drawer under this chart, if it sits in one's column (ResultsDrawer.vue, the icon-rail
 * frame's foot). It follows the chart, so nothing measured above the chart sees it: the fit takes
 * its <b>closed strip</b> off by name — and only that. The drawer opens downward and the column
 * scrolls to reach it (Joost, 2026-12-09), so the chart is sized as if the drawer were always closed
 * and opening a tab never moves or shrinks it.
 */
function drawerBelow(rootEl: HTMLElement): HTMLElement | null {
  const column = rootEl.closest(`[${CHART_COLUMN_ATTRIBUTE}]`)
  return column?.querySelector<HTMLElement>(':scope > [data-results-drawer]') ?? null
}

/** The closed drawer's strip plus the column gap above it — all a drawer costs the chart. */
function drawerCost(drawer: HTMLElement): number {
  const column = drawer.parentElement
  const gap = column ? parseFloat(getComputedStyle(column).rowGap) || 0 : 0
  return DRAWER_COLLAPSED_PX + gap
}

function fitOffset(main: HTMLElement, rootEl: HTMLElement): number {
  return offsetAbove(main, fitFrom(rootEl))
}

/**
 * The plot height that lets a whole result chart fit the measurement view: the window, less the
 * app header and the status bar, less the view's own padding, less whatever sits above the chart
 * in the view (`offsetAbove`), less the chart's own furniture — its readout row, the axis
 * labels it draws outside the plot, whatever else the component puts around the plot box.
 * Scrolled to the top of the view, the chart is then in view completely, and on any screen tall
 * enough the chart simply takes the height it is given. A chart in a marked column of them is
 * fitted from the column's top instead, so they are all one view tall — see
 * {@link CHART_STACK_ATTRIBUTE}.
 *
 * Two arguments, both elements the component already has: `root` is the component's outermost
 * element and `plot` the box whose height this sets. The furniture is measured as the difference
 * between the two rather than listed, so a chart that gains a row of legend, or loses one, keeps
 * fitting without being told. The visible height is `<main>`'s — it is the scroll container, so
 * its client height already excludes the header, the status bar, the project panel and the update
 * banner, and its padding is read rather than assumed.
 *
 * An expanded chart (ExpandToggle pins `root` over the viewport) is the one case where the
 * furniture cannot be measured live: a root at `position: fixed; inset: 0` is the window's height
 * whatever its content. The last furniture measured in the page is used instead, corrected for
 * whatever padding the `[data-chart-expanded]` rule in style.css adds, and the visible height is
 * the window's. Anything reserved `above` is not reserved there — the chart is alone on the
 * screen.
 *
 * Only `<main>` (and `above`) is observed. Observing `root` as well would be natural and is
 * deliberately not done: a height written here resizes `root` in the same rendering step, which
 * Chrome reports as "ResizeObserver loop completed with undelivered notifications" — harmless,
 * and an error in the console on every window resize. The furniture only changes when the width
 * does, and a width change resizes `<main>` too.
 *
 * The value starts at the fixed fallback and is measured in `onMounted`, which runs before the
 * component's own `onMounted` provided this is called first in setup — so a plot built on mount is
 * built at the right height, not rebuilt to it. Note that the plot box may be empty at that moment
 * (a uPlot instance not yet constructed); the furniture is then root's whole height, which is the
 * right answer.
 */
export function useResultChartHeight(
  root: Ref<HTMLElement | null | undefined>,
  plot: Ref<HTMLElement | null | undefined>,
  options: ResultChartHeightOptions = {},
): Ref<number> {
  // A secondary chart starts at its own height rather than the full-width fallback, so a plot
  // built on mount is built at the size it will keep instead of being resized a frame later.
  // A getter rather than a plain number, because a chart can become one of several stacked while
  // it is mounted — the impulse screen's decay views do exactly that when a history item is
  // checked on — and read once it would keep the full-view height it was built with.
  const pageHeight = () => toValue(options.pageHeightPx)
  const height = ref(pageHeight() ?? RESULT_CHART_HEIGHT_PX)
  const aboveHeight = options.aboveHeight ?? fullHeightWithMargin
  let mainObserver: ResizeObserver | null = null
  let aboveObserver: ResizeObserver | null = null
  let observedAbove: HTMLElement | null = null
  // The page's furniture and root padding, kept for the expanded state, where neither can be measured.
  let furniture = 0
  let rootPadding = 0

  // ---- the dragged height ------------------------------------------------------------------
  // The grab bar under the chart, and the override it writes. Asked for 2026-11-28: the fit is the
  // view less whatever is above the chart, so a tall Gen tile or a row of metrics takes the chart
  // down with it — and there was no way to say "I want this one taller than that arithmetic".
  const { load: loadHeights, heightFor, setHeight } = useChartHeight()
  // Idempotent — the promise is memoised — so every chart asking is one request, the way
  // the icon rail asks for its pins. No App.vue line to forget, and a chart mounted before the
  // answer lands simply paints fitted and then settles.
  void loadHeights()
  const { types, currentTypeId } = useProjects()
  const storageKey = computed(() =>
    chartHeightKey(
      types.value.find((t) => t.id === currentTypeId.value)?.kind,
      toValue(options.heightKey),
    ),
  )
  /** The height the pointer is at mid-drag; null when no drag is in flight. */
  const dragging = ref<number | null>(null)
  /**
   * What the chart is being held at: the drag while one is in flight, otherwise whatever is
   * stored. A drag therefore never races `measure()` for the same ref — it writes this and
   * `measure()` reads it, which is also what makes a drag survive a ResizeObserver firing.
   */
  const override = computed(() => dragging.value ?? heightFor(storageKey.value))
  let grip: HTMLElement | null = null
  let dragStartY = 0
  let dragStartHeight = 0
  let dragPointerId: number | null = null

  function verticalPadding(el: Element): number {
    const style = getComputedStyle(el)
    return parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
  }

  function measure() {
    const rootEl = root.value
    const plotEl = plot.value
    if (!rootEl || !plotEl) return

    // In a panel window of its own (layout/panelWindows.ts) the chart is alone with its card, which
    // is the point of putting it there: it fills the window below its own top, whatever height it
    // keeps in the page. Before the `main` test, there being no `<main>` in that document.
    const hostWin = rootEl.ownerDocument.defaultView
    if (rootEl.ownerDocument !== document && hostWin) {
      furniture = rootEl.getBoundingClientRect().height - plotEl.getBoundingClientRect().height
      const visible = hostWin.innerHeight - rootEl.getBoundingClientRect().top - WINDOW_BOTTOM_PX
      height.value = Math.max(MIN_WINDOW_CHART_HEIGHT_PX, Math.round(visible - furniture))
      return
    }

    const main = rootEl.closest('main')
    if (!main) return

    if (expandedChart.value === rootEl) {
      const visible = window.innerHeight - (verticalPadding(rootEl) - rootPadding)
      height.value = Math.max(MIN_RESULT_CHART_HEIGHT_PX, Math.round(visible - furniture))
      return
    }

    furniture = rootEl.getBoundingClientRect().height - plotEl.getBoundingClientRect().height
    rootPadding = verticalPadding(rootEl)

    // Kept, not fitted, and deliberately not clamped to MIN_RESULT_CHART_HEIGHT_PX: that floor is
    // what stops a *result* chart squashing on a short window, and every secondary height here is
    // below it on purpose.
    const kept = pageHeight()
    if (kept !== undefined) {
      height.value = kept
      return
    }

    // Dragged, and so above the fit — which is the whole of what the grip is for. Below the
    // expanded branch on purpose: an expanded chart is alone on the screen and fills it, so a
    // height dragged in the page would make the one state that has no competing content the one
    // state that does not use it. Below the `main` check too, so a chart rendered for a report
    // (no `<main>` — see report/renderChart.ts) is drawn at its own height rather than at
    // whatever this bench last dragged a screen to.
    if (override.value !== null) {
      height.value = override.value
      return
    }

    let visible = main.clientHeight - verticalPadding(main) - fitOffset(main, rootEl)
    // The offset already holds the whole of `above`; the caller decides how much of it to keep.
    const above = options.above?.value
    if (above) visible += fullHeightWithMargin(above) - aboveHeight(above)
    const drawer = drawerBelow(rootEl)
    if (drawer) visible -= drawerCost(drawer)
    height.value = Math.max(MIN_RESULT_CHART_HEIGHT_PX, Math.round(visible - furniture))
  }

  function observeAbove(el: HTMLElement | null | undefined) {
    if (observedAbove) aboveObserver?.unobserve(observedAbove)
    observedAbove = el ?? null
    if (observedAbove) aboveObserver?.observe(observedAbove)
  }

  /** Writes the height the drag or a key landed on, and lets the stored value take over again. */
  function commit(px: number | null) {
    // setHeight applies locally before it awaits, so `override` already reads the new value by the
    // time the drag is released — clearing it the other way round would flash the old height for a
    // frame.
    void setHeight(storageKey.value, px)
    dragging.value = null
  }

  function endDrag() {
    if (dragPointerId === null) return
    grip?.classList.remove('is-dragging')
    grip?.releasePointerCapture?.(dragPointerId)
    dragPointerId = null
    document.removeEventListener('pointermove', onPointerMove)
    document.removeEventListener('pointerup', onPointerUp)
    document.removeEventListener('pointercancel', onPointerCancel)
  }

  function onPointerMove(event: PointerEvent) {
    if (dragPointerId === null) return
    dragging.value = heightFromDrag(dragStartHeight, event.clientY - dragStartY)
  }

  function onPointerUp() {
    const px = dragging.value
    endDrag()
    if (px !== null) commit(px)
  }

  /** A cancelled drag puts the height back where it started rather than leaving it mid-gesture. */
  function onPointerCancel() {
    endDrag()
    dragging.value = null
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return
    // Stops the press selecting the card's text and, on a touch screen, scrolling the view — the
    // grip's own `touch-action: none` covers the second only once the gesture is recognised.
    event.preventDefault()
    dragStartY = event.clientY
    dragStartHeight = height.value
    dragPointerId = event.pointerId
    dragging.value = height.value
    grip?.classList.add('is-dragging')
    grip?.setPointerCapture?.(event.pointerId)
    // On `document` rather than on the grip: pointer capture normally keeps the events coming, and
    // where it is refused (a synthetic pointer, an older engine) a drag that left the 64 px bar
    // would otherwise stop dead with the chart stuck at whatever height it had reached.
    document.addEventListener('pointermove', onPointerMove)
    document.addEventListener('pointerup', onPointerUp)
    document.addEventListener('pointercancel', onPointerCancel)
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && dragPointerId !== null) {
      event.preventDefault()
      onPointerCancel()
      return
    }
    const step = event.key === 'ArrowDown' ? CHART_HEIGHT_KEY_STEP_PX
      : event.key === 'ArrowUp' ? -CHART_HEIGHT_KEY_STEP_PX
        : 0
    if (step !== 0) {
      event.preventDefault()
      // Stepped from the override rather than from `height`, and that is not a detail: `height`
      // is written by `measure()`, which this reaches through a watcher — and a watcher is
      // flushed on the microtask queue, so a held arrow key sends several keydowns before any of
      // them has moved it. Measured: four presses moved one step. `override` reads the store,
      // which `commit` updates synchronously, so each press steps from where the last one landed.
      commit(heightFromDrag(override.value ?? height.value, step))
      return
    }
    // The keyboard's way back to the fit, since a double-click is a pointer gesture only.
    if (event.key === 'Home' || event.key === 'Escape') {
      event.preventDefault()
      commit(null)
    }
  }

  /** Back to the fitted height — the entry is deleted, so the chart follows the window again. */
  function onDoubleClick(event: MouseEvent) {
    event.preventDefault()
    commit(null)
  }

  /**
   * The grab bar, created here rather than in each chart's template because fourteen charts are
   * fitted this way and a template edit apiece is fourteen chances to miss one — the composable is
   * already the one place that decides the height, so it is the one place the control belongs.
   *
   * <p><b>Bottom centre, not the bottom-right corner</b> (asked for as either, 2026-11-28): a
   * corner grip means "resize both axes" everywhere else it appears, and this only changes the
   * height. Centred it says so, it cannot land on top of a caption or a legend in the corner, and
   * it is a wider target than a corner square.</p>
   *
   * <p>Only on a chart that is <i>fitted</i> — one with a kept `pageHeightPx` is a preview whose
   * height is the layout's rather than the view's — and only inside a `<main>`, which keeps it out
   * of the headless render a report is drawn from.</p>
   */
  function createGrip(rootEl: HTMLElement) {
    if (grip || pageHeight() !== undefined) return
    // Absolutely positioned against the card, so the card has to be a containing block. Only set
    // where it is not already one: most of these cards are relative for their expand button.
    if (getComputedStyle(rootEl).position === 'static') rootEl.style.position = 'relative'

    grip = document.createElement('div')
    grip.className = CHART_GRIP_CLASS
    grip.tabIndex = 0
    grip.setAttribute('role', 'separator')
    grip.setAttribute('aria-orientation', 'horizontal')
    grip.setAttribute('aria-label', 'Chart height')
    grip.title = 'Drag to set the chart height. Double-click to fit it to the window again.'
    grip.addEventListener('pointerdown', onPointerDown)
    grip.addEventListener('dblclick', onDoubleClick)
    grip.addEventListener('keydown', onKeydown)
    rootEl.appendChild(grip)
  }

  function destroyGrip() {
    endDrag()
    grip?.removeEventListener('pointerdown', onPointerDown)
    grip?.removeEventListener('dblclick', onDoubleClick)
    grip?.removeEventListener('keydown', onKeydown)
    grip?.remove()
    grip = null
  }

  // Moved into a window of its own, or back, and that window resized: the fit above is the window's.
  const panelHost = usePanelHost()
  watch(panelHost, () => nextTick(measure))
  useHostListener(panelHost, 'window', 'resize', () => measure())

  onMounted(() => {
    measure()
    const rootEl = root.value
    // Inside the page only: a report's charts are rendered headlessly, with no <main> above them.
    if (rootEl?.closest('main')) createGrip(rootEl)
    // A dragged height arriving — the store's first load, a measurement of another kind selected,
    // a key written by this grip or by the same chart in another tab — re-measures like any other
    // input to the fit.
    watch(override, () => measure())
    if (typeof ResizeObserver === 'undefined') return
    const main = root.value?.closest('main')
    if (main) {
      mainObserver = new ResizeObserver(measure)
      mainObserver.observe(main)
      const chartColumn = root.value?.closest(`[${CHART_COLUMN_ATTRIBUTE}]`)
      if (chartColumn) mainObserver.observe(chartColumn)
      // A results-drawer tab moved above the chart (layout/dock.ts) changes what is above it
      // without resizing the column, which is a fixed-height scroll box.
      const topZone = chartColumn?.querySelector('[data-dock-zone="center-top"]')
      if (topZone) mainObserver.observe(topZone)
      // A toolbar that wraps onto a second row (the zoom buttons appearing after a SINGLE, a readout
      // added) changes the furniture without moving either of those, and in the icon-rail frame
      // left the drawer's strip below the fold, measured 2026-12-09. So there the chart's own rows
      // are watched too — every child of the root but the one holding the plot, whose height is the
      // one this writes and so cannot loop.
      if (root.value && drawerBelow(root.value)) {
        const plotEl = plot.value
        for (const child of Array.from(root.value.children)) {
          if (plotEl && !child.contains(plotEl)) mainObserver.observe(child)
        }
      }
    }
    if (options.above) {
      aboveObserver = new ResizeObserver(measure)
      observeAbove(options.above.value)
      watch(options.above, (el) => {
        observeAbove(el)
        measure()
      })
    }
    // The expanded flag flips before the attribute's rule has laid the root out, so the measure
    // waits a frame; the ResizeObserver on main is no help here, since main does not move.
    watch(expandedChart, () => requestAnimationFrame(measure))
    // A chart that becomes one of several, or stops being one, re-measures: the kept height is a
    // getter for exactly this.
    watch(pageHeight, () => measure())
    if (options.layoutKey) watch(options.layoutKey, () => nextTick(measure))
  })
  onBeforeUnmount(() => {
    destroyGrip()
    mainObserver?.disconnect()
    aboveObserver?.disconnect()
    mainObserver = aboveObserver = null
  })

  // The plot box holds the fitted height while its chart is rebuilt. A rebuild — a stored result
  // shown or hidden, a style toggled — destroys the uPlot instance before making the next, and for
  // that moment the box was empty: in the icon-rail frame, scrolled down to the results drawer, the
  // column became short enough to clamp its scroll position to the top, and every press of a
  // History row's view toggle threw the reader back up to the chart (2026-12-09).
  watch(
    [height, () => plot.value],
    ([h, el]) => {
      if (el && el.closest('main')) el.style.minHeight = `${h}px`
    },
    { immediate: true, flush: 'post' },
  )

  return height
}
