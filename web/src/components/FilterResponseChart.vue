<script setup lang="ts">
/**
 * The filter editor's response curve: the whole chain, and the selected block on its own.
 *
 * <p><b>Hand-drawn rather than uPlot</b>, which is forced rather than chosen — the same reason the
 * three plane charts and the trend panel are hand-drawn. There is no zoom (the axis is the frequency
 * span the sliders cover and nothing else), no cursor to sync, no band, no data to decimate and no
 * rebuild key: the whole picture is two paths recomputed from the coefficients, which is cheap
 * enough to redraw on every slider step. uPlot's cost is per <em>series</em> and its machinery
 * would all go unused.</p>
 *
 * <p><b>Two curves, never more.</b> Every block drawn at once is a wash; the chain plus one block
 * answers the question a reader actually has — "what is this block doing to it". The chain is the
 * heavier stroke because it is the thing being built.</p>
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useAppTheme } from '../composables/useAppTheme'
import { MAGNITUDE_FLOOR_DB, type FilterResponsePoint } from '../filters/biquad'
import { maxFrequencyHz, RESPONSE_DB_DEFAULT, snapSignificant, stepFrequency } from '../filters/chain'
import {
  DELAY_AXIS_EMPTY,
  delayAxisNeedsFit,
  fitDelayAxis,
  groupDelaySecondsAt,
  type DelayAxis,
  type Transfer,
} from '../filters/groupDelay'
import { formatSiValue } from '../scope/math'

export type ResponseView = 'magnitude' | 'phase' | 'groupdelay'

const emit = defineEmits<{
  /** A corner dragged along the curve. Already snapped and clamped. */
  'update:soloFrequencyHz': [freqHz: number]
}>()

const props = withDefaults(
  defineProps<{
    /**
     * The whole patch's response at a frequency.
     *
     * <p><b>A function rather than a section list, and it has to be:</b> a patch with a split has
     * no single cascade — that is what makes it a patch — so there are no coefficients to hand over.
     * The caller builds it with `patchResponder`, which works out everything that does not depend
     * on the frequency once, since this is called per pixel column on every slider step.</p>
     */
    chain: (freqHz: number) => FilterResponsePoint
    /** The selected block alone, or null when nothing is selected. */
    solo?: ((freqHz: number) => FilterResponsePoint) | null
    /**
     * The same two, as complex transfers.
     *
     * <p><b>Both are needed and neither can stand in for the other.</b> Group delay is the slope of
     * the phase, and the phase this chart is handed is wrapped into (−180°, 180°] — differencing
     * that puts a spike at every wrap, which for a 1 ms delay is one per kilohertz. So the delay
     * view reads the complex transfer, exactly as `transferAt`'s own note says a junction must:
     * degrees cannot be differenced any more than they can be added.</p>
     *
     * <p>They are separate props rather than a `groupDelayS` on `FilterResponsePoint` because that
     * would cost every magnitude redraw a second transfer evaluation it never reads, on the path
     * that runs five hundred times a column on every slider step.</p>
     */
    chainTransfer: Transfer
    soloTransfer?: Transfer | null
    view?: ResponseView
    sampleRateHz: number
    /**
     * The level window, in dB, under the magnitude view.
     *
     * <p>Props rather than constants since 2026-11-24 (asked for: "can the min and max of the axis
     * of the response be changed?"). A fixed +30…−50 is right for a tone control and wrong for
     * the two things this editor is most often pointed at: a notch, whose depth runs off the bottom
     * — the reported case, a 1 kHz notch drawn as a spike into the floor — and a gentle shelf,
     * which is a flat line across the middle of an 80 dB window.</p>
     *
     * <p><b>The phase axis takes no such pair and must not be given one.</b> Phase comes from
     * `Math.atan2`, so it is in (−180°, 180°] by construction: that window is not a choice, it is
     * the whole range the quantity has, and a control for it could only ever hide part of a curve
     * that is already complete. <b>The group-delay axis takes none either</b>, for the opposite
     * reason — see `fitDelayAxis`: it spans four orders between a shelf and a long FIR, and nobody
     * can type the right one for a patch they have not drawn yet, so it fits itself.</p>
     */
    dbTop?: number
    dbBottom?: number
    /** What the selected block is, for the crosshair's second line. Null when nothing is. */
    soloLabel?: string | null
    /**
     * The selected block's own corner, drawn as a handle that can be dragged along the curve.
     *
     * <p>Null where the block has no frequency at all — a level, a delay, a graphic
     * equaliser — and where nothing is selected. The point of it is that a corner is
     * easier to <em>see</em> than to type: dragging it reads the curve under the pointer, which
     * is the whole reason the curve is beside the sliders.</p>
     */
    soloFrequencyHz?: number | null
    /** The highest corner this rate can realise, which is where a drag stops. */
    maxFrequencyHz?: number | null
    /** Where there is nothing to measure — a test, the first render — these are what it draws at. */
    width?: number
    height?: number
  }>(),
  {
    solo: null,
    soloTransfer: null,
    view: 'magnitude',
    dbTop: RESPONSE_DB_DEFAULT.top,
    dbBottom: RESPONSE_DB_DEFAULT.bottom,
    soloLabel: null,
    soloFrequencyHz: null,
    maxFrequencyHz: null,
    width: 506,
    height: 412,
  },
)

/**
 * The chart is sized from its own container, not from the window and not from a fixed viewBox.
 *
 * <p>A fixed viewBox with <code>preserveAspectRatio</code> letterboxes: the card is wider than the
 * drawing's aspect, so the plot fits by height and leaves a band of empty card beside it — which on
 * this screen is the half of the dialog the whole layout exists to make big. Observing the
 * container is this project's own rule ("a chart observes its container, not the window"), and it
 * is what makes the curve widen when the sidebar is unpinned, which no window resize reports.</p>
 */
const host = ref<HTMLElement | null>(null)
const boxW = ref(props.width)
const boxH = ref(props.height)
let observer: ResizeObserver | null = null

onMounted(() => {
  if (!host.value || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(() => {
    if (!host.value) return
    // Rounded, so a fractional layout width does not put every tick on a half pixel.
    boxW.value = Math.max(Math.round(host.value.clientWidth), 180)
    boxH.value = Math.max(Math.round(host.value.clientHeight), 140)
  })
  observer.observe(host.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})

/**
 * Light/dark pairs, read through `useAppTheme` — the idiom `ScopeTrendChart` and the three plane
 * charts already use, and the same values as the trend chart's, so the two agree about what a grid
 * line is. The two curves take their ink from the `--kind-*-chip-fg` variables instead, since those
 * already carry both themes and are what the legend's swatches are painted with.
 */
const AXIS_COLOR = ['#4b5563', '#9ca3af'] as const
const GRID_COLOR = ['#e5e7eb', '#374151'] as const
const GRID_FAINT = ['#f1f1f0', '#262b33'] as const
/**
 * The readout card, which is the one thing on this screen drawn on the <em>other</em> theme's
 * ground: near-black on a light page, near-white on a dark one, as the design draws it.
 *
 * <p>So its two tints are the other theme's chip inks, spelled out rather than taken from the
 * `--kind-*-chip-fg` variables the curves use — those are chosen to carry on the page, and on a
 * card of the opposite tone they are the one pairing that has no contrast. Measured on the light
 * theme, `#6d28d9` violet on `#0f172a` is 1.6:1 and unreadable; `#a78bfa`, which is the same hue's
 * dark-theme value, is 6.6:1.</p>
 */
const READOUT_BG = ['#0f172a', '#e5e7eb'] as const
const READOUT_FG = ['#ffffff', '#111827'] as const
const READOUT_VIOLET = ['#a78bfa', '#6d28d9'] as const
const READOUT_TEAL = ['#2dd4bf', '#0f766e'] as const
/** The plot's own ground, so the cursor's dot reads as a hole in the curve rather than a blob. */
const PLOT_BG = ['#ffffff', '#15181d'] as const

const { isDark } = useAppTheme()

function ink(pair: readonly string[]): string {
  return isDark.value ? pair[1] : pair[0]
}

/** The axis: four decades of clean labels from 10 Hz, which is where the frequency slider starts. */
const LO_HZ = 10
const DECADES = 4
const HI_HZ = LO_HZ * Math.pow(10, DECADES)

/**
 * The level window the caller asked for, as a top and a span.
 *
 * <p>Computed rather than constant, and read by everything that places a y: the curve, the
 * gridlines, the labels and the break test. A pair that reached only some of those would draw a
 * curve against a scale the labels disagree with, which is the one failure a wrong axis can have
 * that a reader cannot see.</p>
 */
const dbTop = computed(() => props.dbTop)
const dbSpan = computed(() => Math.max(props.dbTop - props.dbBottom, 1))

/**
 * The gridline spacing: the window over about eight lines, snapped to a 1-2-5 decade ladder.
 *
 * <p>A fixed 10 dB is right for the 80 dB default and useless either side of it — a 10 dB window
 * would carry two lines and a 400 dB one forty. This is `panels/stepperGrid.ts`’ own reasoning
 * for its own ladder: a round number of decibels is what a graticule is read in.</p>
 */
const dbStep = computed(() => {
  const wanted = dbSpan.value / 8
  const decade = Math.pow(10, Math.floor(Math.log10(wanted)))
  for (const mul of [1, 2, 5]) {
    if (wanted <= mul * decade) return mul * decade
  }
  return 10 * decade
})

const phase = computed(() => props.view === 'phase')
const delayView = computed(() => props.view === 'groupdelay')

/**
 * The left gutter, which is wider under the delay view because its labels carry a unit.
 *
 * <p>"1.4 ms" is half as wide again as "−50", and a label that runs under the plot is worse than a
 * gutter that changes with the view — the gutter is furniture, the label is the reading.</p>
 */
const PAD_LEFT = computed(() => (delayView.value ? 54 : 42))
const PAD_RIGHT = 6
const PAD_TOP = 10
const PAD_BOTTOM = 24

const plotW = computed(() => boxW.value - PAD_LEFT.value - PAD_RIGHT)
const plotH = computed(() => boxH.value - PAD_TOP - PAD_BOTTOM)

function xOf(freqHz: number): number {
  return PAD_LEFT.value + (plotW.value * Math.log10(freqHz / LO_HZ)) / DECADES
}

/** The frequency a pixel column stands for — `xOf` backwards, for the crosshair. */
function freqAt(x: number): number {
  const t = (x - PAD_LEFT.value) / Math.max(plotW.value, 1)
  return LO_HZ * Math.pow(10, DECADES * Math.min(Math.max(t, 0), 1))
}

/**
 * The group-delay window, held in a ref rather than computed, so it can be left alone.
 *
 * <p>That is the whole of the dead band: a computed would re-derive on every slider step and the
 * graticule would be redrawn several times a second, which is the hunting `delayAxisNeedsFit`
 * exists to stop. The watcher below is what writes it, and only when the curve has left it.</p>
 */
const delayAxis = ref<DelayAxis>(DELAY_AXIS_EMPTY)

function yOf(value: number): number {
  let t: number
  if (phase.value) t = (180 - value) / 360
  else if (delayView.value) {
    const axis = delayAxis.value
    t = (axis.top - value) / Math.max(axis.top - axis.bottom, 1e-12)
  } else t = (dbTop.value - value) / dbSpan.value
  return PAD_TOP + plotH.value * Math.min(Math.max(t, 0), 1)
}

/** Whether a value is inside the window, so a curve is broken rather than pinned to the edge. */
function inWindow(value: number): boolean {
  if (phase.value) return value >= -180 && value <= 180
  if (delayView.value) return value <= delayAxis.value.top && value >= delayAxis.value.bottom
  return value <= dbTop.value && value >= dbTop.value - dbSpan.value
}

const verticals = computed(() => {
  const out: { x: number; strong: boolean }[] = []
  for (let decade = 0; decade < DECADES; decade++) {
    for (const mul of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const freq = LO_HZ * Math.pow(10, decade) * mul
      if (freq > HI_HZ) break
      out.push({ x: xOf(freq), strong: mul === 1 })
    }
  }
  out.push({ x: xOf(HI_HZ), strong: true })
  return out
})

/**
 * One unit for the whole delay axis, chosen from its own span.
 *
 * <p>Per axis rather than per label, which is what `formatSiValue` would give: a graticule whose
 * lines read 900 µs, 1.00 ms, 1.10 ms cannot be counted, and counting is what a graticule is for.</p>
 */
const delayUnit = computed(() => {
  const reach = Math.max(Math.abs(delayAxis.value.top), Math.abs(delayAxis.value.bottom))
  if (reach >= 1) return { scale: 1, suffix: 's' }
  if (reach >= 1e-3) return { scale: 1e-3, suffix: 'ms' }
  return { scale: 1e-6, suffix: 'µs' }
})

const horizontals = computed(() => {
  const out: { y: number; label: string; zero: boolean }[] = []
  if (phase.value) {
    for (let deg = 180; deg >= -180; deg -= 45) {
      out.push({ y: yOf(deg), label: `${deg}°`, zero: deg === 0 })
    }
  } else if (delayView.value) {
    const { top, bottom, step } = delayAxis.value
    const { scale, suffix } = delayUnit.value
    const decimals = step / scale >= 1 ? 0 : step / scale >= 0.1 ? 1 : 2
    for (let i = 0; i <= Math.round((top - bottom) / step); i++) {
      const value = top - i * step
      const shown = value / scale
      // −0 prints with a sign, and a rung of 0.2 accumulates binary noise over a dozen lines.
      const rounded = Math.abs(shown) < 1e-9 ? 0 : shown
      out.push({
        y: yOf(value),
        label: `${rounded.toFixed(decimals)} ${suffix}`,
        zero: rounded === 0,
      })
    }
  } else {
    // From the first whole step at or below the top, so the lines land on round figures whatever
    // the window is rather than being counted down from a typed one.
    const step = dbStep.value
    const first = Math.floor(dbTop.value / step) * step
    const floor = dbTop.value - dbSpan.value
    for (let db = first; db >= floor - 1e-9; db -= step) {
      // Rounded for the label only: a step of 0.1 accumulates a tail of binary noise over forty
      // lines, and `-0` prints with a sign.
      const shown = Math.round(db * 1e6) / 1e6
      out.push({ y: yOf(db), label: String(shown === 0 ? 0 : shown), zero: shown === 0 })
    }
  }
  return out
})

const xLabels = computed(() =>
  [
    [10, '10'],
    [100, '100'],
    [1000, '1k'],
    [10000, '10k'],
    [100000, '100k'],
  ].map(([freq, label]) => ({ x: xOf(freq as number), label: label as string })),
)

/** One column of the plot: the frequency it stands for, and the quantity being drawn there. */
interface Sample {
  freqHz: number
  value: number
}

/**
 * The curve as values, before it is a path.
 *
 * <p>Split from the drawing because the group-delay axis is fitted to these: a fit taken from the
 * <em>path</em> would be a fit to pixel positions placed by the window being replaced, which is
 * circular. Values are also what the crosshair reads, so the picture and the readout cannot
 * disagree about what is at a frequency.</p>
 */
function samplesOf(
  respond: (freqHz: number) => FilterResponsePoint,
  transfer: Transfer | null,
): Sample[] {
  const steps = Math.max(Math.round(plotW.value), 64)
  const out: Sample[] = []
  for (let i = 0; i <= steps; i++) {
    const freqHz = LO_HZ * Math.pow(HI_HZ / LO_HZ, i / steps)
    out.push({ freqHz, value: valueAt(freqHz, respond, transfer) })
  }
  return out
}

function valueAt(
  freqHz: number,
  respond: (freqHz: number) => FilterResponsePoint,
  transfer: Transfer | null,
): number {
  if (delayView.value) return transfer ? groupDelaySecondsAt(transfer, freqHz) : Number.NaN
  const point = respond(freqHz)
  return phase.value ? point.phaseDeg : point.magnitudeDb
}

/**
 * One curve, as an SVG path.
 *
 * <p>Broken rather than clipped wherever it leaves the window, and — on the phase view — wherever
 * it steps more than half a turn between columns, which is the wrap in the stored convention
 * (−180°, 180°] rather than anything the filter does. Drawing the join would put a vertical line
 * across the plot that reads as a feature of the response; a gap cannot be misread.</p>
 */
function pathFrom(samples: readonly Sample[]): string {
  const parts: string[] = []
  let previous: number | null = null
  let open = false
  for (const { freqHz, value } of samples) {
    const wrapped = phase.value && previous !== null && Math.abs(value - previous) > 180
    const floored = !delayView.value && !phase.value && value <= MAGNITUDE_FLOOR_DB
    const drawable = Number.isFinite(value) && !floored && inWindow(value)
    if (!drawable || wrapped) {
      open = false
    } else {
      parts.push(`${open ? 'L' : 'M'}${xOf(freqHz).toFixed(1)} ${yOf(value).toFixed(1)}`)
      open = true
    }
    previous = value
  }
  return parts.join(' ')
}

const chainSamples = computed(() => samplesOf(props.chain, props.chainTransfer))
const soloSamples = computed(() =>
  props.solo ? samplesOf(props.solo, props.soloTransfer ?? null) : null,
)

/**
 * Fit the delay axis to the chain, and only when the curve has left it.
 *
 * <p><b>To the chain and not to the selected block</b>, for the reason the chain is the heavier
 * stroke: it is the thing being built, and an axis that jumped whenever a block was selected would
 * re-scale the picture in response to a click that changed no filter.</p>
 */
watch(
  [chainSamples, delayView],
  ([samples, isDelay]) => {
    if (!isDelay) return
    const values = samples.map((s) => s.value)
    if (delayAxisNeedsFit(delayAxis.value, values)) delayAxis.value = fitDelayAxis(values)
  },
  { immediate: true },
)

const chainPath = computed(() => pathFrom(chainSamples.value))
const soloPath = computed(() => (soloSamples.value ? pathFrom(soloSamples.value) : ''))

/**
 * The stretch of the axis this rate cannot realise, drawn rather than cropped.
 *
 * <p>The frequency slider stops at 0.45 fs, and a chart that simply ended there would change width
 * with the sample rate. Shading it instead keeps one axis at every rate and says <em>why</em> the
 * slider stops — the ceiling is a property of the rate, which is the thing a reader needs to know
 * when a corner they want cannot be reached. It carries the figure, because "somewhere over there"
 * is not something a reader can act on.</p>
 */
const ceiling = computed(() => {
  const max = maxFrequencyHz(props.sampleRateHz)
  if (max >= HI_HZ) return null
  const x = xOf(max)
  const kHz = max / 1000
  return {
    x,
    width: PAD_LEFT.value + plotW.value - x,
    label: `${kHz >= 100 ? Math.round(kHz) : kHz.toFixed(1)} kHz`,
  }
})

/* ---- the crosshair ------------------------------------------------------------------------- */

/** The frequency the pointer is over, or null when it is not over the plot. */
const cursorHz = ref<number | null>(null)

function onPointerMove(event: PointerEvent): void {
  const svg = event.currentTarget as SVGSVGElement
  const box = svg.getBoundingClientRect()
  if (box.width <= 0) return
  // The viewBox is 1:1 with the box's own CSS size (width/height are 100%), so one scale factor
  // serves; reading clientX against the box is what keeps this right when the dialog is scrolled.
  const x = ((event.clientX - box.left) / box.width) * boxW.value
  const y = ((event.clientY - box.top) / box.height) * boxH.value
  const inside =
    x >= PAD_LEFT.value && x <= PAD_LEFT.value + plotW.value && y >= PAD_TOP && y <= PAD_TOP + plotH.value
  cursorHz.value = inside ? freqAt(x) : null
}

function onPointerLeave(): void {
  cursorHz.value = null
}

function formatValue(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (delayView.value) return formatSiValue(value, 's')
  if (phase.value) return `${value.toFixed(1)}°`
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)} dB`
}

function formatFreq(freqHz: number): string {
  if (freqHz >= 10000) return `${(freqHz / 1000).toFixed(1)} kHz`
  if (freqHz >= 1000) return `${(freqHz / 1000).toFixed(2)} kHz`
  if (freqHz >= 100) return `${freqHz.toFixed(0)} Hz`
  return `${freqHz.toFixed(1)} Hz`
}

const READOUT_W = 148
const READOUT_LINE = 15
const READOUT_PAD = 8

/**
 * What the crosshair says, and where it says it.
 *
 * <p>Two lines, three when a block is selected: the frequency, the patch's own value, and the
 * selected block's. Each value is read from the same functions the curve is drawn from, so the
 * number and the picture cannot disagree.</p>
 *
 * <p>The card flips to the left of the line near the right-hand edge rather than being clamped
 * inside it — clamped, it would sit <em>over</em> the very part of the curve the pointer is on.</p>
 */
const readout = computed(() => {
  const freqHz = cursorHz.value
  if (freqHz === null) return null

  const chainValue = valueAt(freqHz, props.chain, props.chainTransfer)
  const soloValue = props.solo
    ? valueAt(freqHz, props.solo, props.soloTransfer ?? null)
    : Number.NaN
  const lines: { text: string; tint: string }[] = [
    { text: `${formatValue(chainValue)} · patch`, tint: ink(READOUT_VIOLET) },
  ]
  if (props.solo) {
    lines.push({
      text: `${formatValue(soloValue)} · ${props.soloLabel ?? 'block'}`,
      tint: ink(READOUT_TEAL),
    })
  }

  const x = xOf(freqHz)
  const flip = x + 10 + READOUT_W > PAD_LEFT.value + plotW.value
  const height = READOUT_PAD * 2 + READOUT_LINE * (lines.length + 1)
  const dotY = Number.isFinite(chainValue) && inWindow(chainValue) ? yOf(chainValue) : null
  const top = Math.min(Math.max((dotY ?? PAD_TOP + plotH.value / 2) - height / 2, PAD_TOP), PAD_TOP + plotH.value - height)

  return {
    x,
    dotY,
    boxX: flip ? x - 10 - READOUT_W : x + 10,
    boxY: top,
    height,
    heading: formatFreq(freqHz),
    lines,
  }
})


/* ---- the selected block's own corner, draggable ---------------------------------------------- */

/**
 * Where the handle sits: the selected block's corner, on its own curve.
 *
 * <p>On the <b>solo</b> curve rather than the chain's, because what it moves is that block — a
 * handle sitting on the chain would be at a height the block is not responsible for, which on a
 * patch of several blocks is a different number entirely.</p>
 */
const cornerHandle = computed(() => {
  const freqHz = props.soloFrequencyHz
  if (freqHz === null || !props.solo || delayView.value) return null
  if (freqHz < LO_HZ || freqHz > HI_HZ) return null

  const value = valueAt(freqHz, props.solo, props.soloTransfer ?? null)
  if (!Number.isFinite(value)) return null
  return { x: xOf(freqHz), y: yOf(value), inWindow: inWindow(value) }
})

const draggingCorner = ref(false)

/**
 * The corner the pointer has reached and not yet been emitted, and the frame that will emit it.
 *
 * <p><b>One emit per rendering frame, not per pointer move.</b> Every emit is a store write, which
 * rebuilds the patch's responder and redraws three curves at a few hundred columns each — and a
 * pointer reports several moves per frame on a fast mouse, every one of them a full pipeline that
 * the screen never showed. Until 2026-12-02 each move emitted. A move whose snapped figure is the
 * one already sent emits nothing at all, the three-significant-figure ladder being coarse enough
 * that most moves land on the same rung.</p>
 */
let pendingCornerHz: number | null = null
let lastCornerHz: number | null = null
let cornerFrame = 0

function emitPendingCorner(): void {
  cornerFrame = 0
  if (pendingCornerHz === null) return
  if (pendingCornerHz !== lastCornerHz) emit('update:soloFrequencyHz', pendingCornerHz)
  lastCornerHz = pendingCornerHz
  pendingCornerHz = null
}

function onCornerDown(event: PointerEvent): void {
  draggingCorner.value = true
  lastCornerHz = props.soloFrequencyHz
  ;(event.target as Element).setPointerCapture?.(event.pointerId)
  event.stopPropagation()
}

function onCornerMove(event: PointerEvent): void {
  if (!draggingCorner.value) return
  const svg = (event.currentTarget as SVGElement).ownerSVGElement
  if (!svg) return
  const box = svg.getBoundingClientRect()
  if (box.width <= 0) return

  const x = ((event.clientX - box.left) / box.width) * boxW.value
  // Snapped to three significant figures and clamped to what the rate can realise, which is the
  // same pair the slider applies: a drag must land on a figure that can be typed back, and on one
  // the filter can actually be built at.
  const ceilingHz = props.maxFrequencyHz ?? HI_HZ
  const wanted = Math.min(Math.max(freqAt(x), LO_HZ), ceilingHz)
  pendingCornerHz = snapSignificant(wanted)
  if (cornerFrame === 0) cornerFrame = requestAnimationFrame(emitPendingCorner)
  event.stopPropagation()
}

/**
 * The handle from the keyboard: an arrow is a twelfth of an octave, Page Up/Down an octave, Home and
 * End the two ends — see `stepFrequency`, which snaps and clamps exactly as a drag does.
 */
function onCornerKey(event: KeyboardEvent): void {
  const freqHz = props.soloFrequencyHz
  if (freqHz === null) return
  const ceilingHz = props.maxFrequencyHz ?? HI_HZ

  const steps: Record<string, number> = {
    ArrowRight: 1,
    ArrowUp: 1,
    ArrowLeft: -1,
    ArrowDown: -1,
    PageUp: 12,
    PageDown: -12,
  }

  let next: number | null = null
  if (event.key in steps) next = stepFrequency(freqHz, steps[event.key], ceilingHz)
  else if (event.key === 'Home') next = LO_HZ
  else if (event.key === 'End') next = snapSignificant(ceilingHz)
  if (next === null) return

  event.preventDefault()
  if (next !== freqHz) emit('update:soloFrequencyHz', next)
}

function onCornerUp(event: PointerEvent): void {
  draggingCorner.value = false
  // Where the drag ended is what was asked for, so it is sent now rather than a frame later.
  if (cornerFrame !== 0) cancelAnimationFrame(cornerFrame)
  emitPendingCorner()
  ;(event.target as Element).releasePointerCapture?.(event.pointerId)
}

const viewLabel = computed(() =>
  delayView.value
    ? 'Filter group delay against frequency, in seconds'
    : phase.value
      ? 'Filter phase against frequency, in degrees'
      : 'Filter magnitude against frequency, in decibels',
)
</script>

<template>
  <div ref="host" class="h-full w-full">
  <svg
    :viewBox="`0 0 ${boxW} ${boxH}`"
    class="plot-surface h-full w-full rounded-lg"
    role="img"
    :aria-label="viewLabel"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
  >
    <g stroke-width="1">
      <line
        v-for="(v, i) in verticals"
        :key="`v${i}`"
        :x1="v.x"
        :x2="v.x"
        :y1="PAD_TOP"
        :y2="PAD_TOP + plotH"
        :stroke="v.strong ? ink(GRID_COLOR) : ink(GRID_FAINT)"
      />
      <line
        v-for="(h, i) in horizontals"
        :key="`h${i}`"
        :x1="PAD_LEFT"
        :x2="PAD_LEFT + plotW"
        :y1="h.y"
        :y2="h.y"
        :stroke="h.zero ? ink(GRID_COLOR) : ink(GRID_FAINT)"
      />
    </g>

    <rect
      v-if="ceiling"
      :x="ceiling.x"
      :y="PAD_TOP"
      :width="ceiling.width"
      :height="plotH"
      :fill="ink(AXIS_COLOR)"
      opacity="0.09"
    />
    <text
      v-if="ceiling"
      :x="ceiling.x - 4"
      :y="PAD_TOP + 11"
      text-anchor="end"
      font-size="9.5"
      :fill="ink(AXIS_COLOR)"
    >
      {{ ceiling.label }}
    </text>

    <g :fill="ink(AXIS_COLOR)" font-size="10" text-anchor="end">
      <text v-for="(h, i) in horizontals" :key="`ly${i}`" :x="PAD_LEFT - 6" :y="h.y + 3.5">
        {{ h.label }}
      </text>
    </g>
    <g :fill="ink(AXIS_COLOR)" font-size="10" text-anchor="middle">
      <text v-for="(t, i) in xLabels" :key="`lx${i}`" :x="t.x" :y="boxH - 8">
        {{ t.label }}
      </text>
    </g>

    <!-- The selected block first, so the chain is drawn over it: the chain is the subject. -->
    <path
      v-if="soloPath"
      :d="soloPath"
      fill="none"
      stroke="var(--kind-teal-chip-fg)"
      stroke-width="1.6"
      stroke-linejoin="round"
    />
    <path
      :d="chainPath"
      fill="none"
      stroke="var(--kind-violet-chip-fg)"
      stroke-width="2.2"
      stroke-linejoin="round"
    />

    <!-- The selected block's corner. Over the curves so it can be grabbed, under the crosshair
         so a reading is never hidden by a control. -->
    <g v-if="cornerHandle">
      <line
        v-if="cornerHandle.inWindow"
        :x1="cornerHandle.x"
        :x2="cornerHandle.x"
        :y1="PAD_TOP"
        :y2="PAD_TOP + plotH"
        stroke="var(--kind-teal-chip-fg)"
        stroke-width="1"
        stroke-dasharray="2 4"
        opacity="0.6"
        pointer-events="none"
      />
      <!-- A slider to a keyboard and a screen reader as well as a drag target (2026-12-02): it was
           a bare circle, so the one control on this chart could only be worked with a pointer. -->
      <circle
        :cx="cornerHandle.x"
        :cy="cornerHandle.inWindow ? cornerHandle.y : PAD_TOP + plotH - 6"
        r="11"
        fill="transparent"
        class="corner-hit cursor-ew-resize"
        tabindex="0"
        role="slider"
        aria-label="Corner frequency of the selected block"
        :aria-valuenow="props.soloFrequencyHz ?? undefined"
        :aria-valuemin="LO_HZ"
        :aria-valuemax="props.maxFrequencyHz ?? HI_HZ"
        :aria-valuetext="props.soloFrequencyHz !== null ? formatFreq(props.soloFrequencyHz) : undefined"
        @pointerdown="onCornerDown"
        @pointermove="onCornerMove"
        @pointerup="onCornerUp"
        @pointercancel="onCornerUp"
        @keydown="onCornerKey"
      />
      <circle
        :cx="cornerHandle.x"
        :cy="cornerHandle.inWindow ? cornerHandle.y : PAD_TOP + plotH - 6"
        :r="draggingCorner ? 6 : 5"
        :fill="ink(PLOT_BG)"
        stroke="var(--kind-teal-chip-fg)"
        stroke-width="2.4"
        pointer-events="none"
      />
    </g>

    <!-- The crosshair, over everything: it is a reading of the picture rather than part of it. -->
    <g v-if="readout" pointer-events="none">
      <line
        :x1="readout.x"
        :x2="readout.x"
        :y1="PAD_TOP"
        :y2="PAD_TOP + plotH"
        :stroke="ink(AXIS_COLOR)"
        stroke-width="1"
        stroke-dasharray="3 3"
      />
      <circle
        v-if="readout.dotY !== null"
        :cx="readout.x"
        :cy="readout.dotY"
        r="4.5"
        :fill="ink(PLOT_BG)"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="2.2"
      />
      <rect
        :x="readout.boxX"
        :y="readout.boxY"
        :width="READOUT_W"
        :height="readout.height"
        rx="8"
        :fill="ink(READOUT_BG)"
      />
      <text
        :x="readout.boxX + READOUT_PAD"
        :y="readout.boxY + READOUT_PAD + 11"
        font-size="11.5"
        font-weight="600"
        :fill="ink(READOUT_FG)"
      >
        {{ readout.heading }}
      </text>
      <text
        v-for="(line, i) in readout.lines"
        :key="`rl${i}`"
        :x="readout.boxX + READOUT_PAD"
        :y="readout.boxY + READOUT_PAD + 11 + (i + 1) * READOUT_LINE"
        font-size="11"
        :fill="line.tint"
      >
        {{ line.text }}
      </text>
    </g>
  </svg>
  </div>
</template>
