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
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useAppTheme } from '../composables/useAppTheme'
import { MAGNITUDE_FLOOR_DB, type FilterResponsePoint } from '../filters/biquad'
import { maxFrequencyHz, RESPONSE_DB_DEFAULT } from '../filters/chain'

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
    view?: 'magnitude' | 'phase'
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
     * that is already complete.</p>
     */
    dbTop?: number
    dbBottom?: number
    /** Where there is nothing to measure — a test, the first render — these are what it draws at. */
    width?: number
    height?: number
  }>(),
  {
    solo: null,
    view: 'magnitude',
    dbTop: RESPONSE_DB_DEFAULT.top,
    dbBottom: RESPONSE_DB_DEFAULT.bottom,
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

const PAD_LEFT = 42
const PAD_RIGHT = 6
const PAD_TOP = 10
const PAD_BOTTOM = 24

const plotW = computed(() => boxW.value - PAD_LEFT - PAD_RIGHT)
const plotH = computed(() => boxH.value - PAD_TOP - PAD_BOTTOM)
const phase = computed(() => props.view === 'phase')

function xOf(freqHz: number): number {
  return PAD_LEFT + (plotW.value * Math.log10(freqHz / LO_HZ)) / DECADES
}

function yOf(value: number): number {
  const t = phase.value ? (180 - value) / 360 : (dbTop.value - value) / dbSpan.value
  return PAD_TOP + plotH.value * Math.min(Math.max(t, 0), 1)
}

/** Whether a value is inside the window, so a curve is broken rather than pinned to the edge. */
function inWindow(value: number): boolean {
  return phase.value
    ? value >= -180 && value <= 180
    : value <= dbTop.value && value >= dbTop.value - dbSpan.value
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

const horizontals = computed(() => {
  const out: { y: number; label: string; zero: boolean }[] = []
  if (phase.value) {
    for (let deg = 180; deg >= -180; deg -= 45) {
      out.push({ y: yOf(deg), label: `${deg}°`, zero: deg === 0 })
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

/**
 * One curve, as an SVG path.
 *
 * <p>Broken rather than clipped wherever it leaves the window, and — on the phase view — wherever
 * it steps more than half a turn between columns, which is the wrap in the stored convention
 * (−180°, 180°] rather than anything the filter does. Drawing the join would put a vertical line
 * across the plot that reads as a feature of the response; a gap cannot be misread.</p>
 */
function pathFor(respond: (freqHz: number) => FilterResponsePoint): string {
  const steps = Math.max(Math.round(plotW.value), 64)
  const parts: string[] = []
  let previous: number | null = null
  let open = false
  for (let i = 0; i <= steps; i++) {
    const freq = LO_HZ * Math.pow(HI_HZ / LO_HZ, i / steps)
    const point = respond(freq)
    const value = phase.value ? point.phaseDeg : point.magnitudeDb
    const wrapped = phase.value && previous !== null && Math.abs(value - previous) > 180
    const drawable = Number.isFinite(value) && value > MAGNITUDE_FLOOR_DB && inWindow(value)
    if (!drawable || wrapped) {
      open = false
    } else {
      parts.push(`${open ? 'L' : 'M'}${xOf(freq).toFixed(1)} ${yOf(value).toFixed(1)}`)
      open = true
    }
    previous = value
  }
  return parts.join(' ')
}

const chainPath = computed(() => pathFor(props.chain))
const soloPath = computed(() => (props.solo ? pathFor(props.solo) : ''))

/**
 * The stretch of the axis this rate cannot realise, drawn rather than cropped.
 *
 * <p>The frequency slider stops at 0.45 fs, and a chart that simply ended there would change width
 * with the sample rate. Shading it instead keeps one axis at every rate and says <em>why</em> the
 * slider stops — the ceiling is a property of the rate, which is the thing a reader needs to know
 * when a corner they want cannot be reached.</p>
 */
const ceiling = computed(() => {
  const max = maxFrequencyHz(props.sampleRateHz)
  if (max >= HI_HZ) return null
  const x = xOf(max)
  return { x, width: PAD_LEFT + plotW.value - x }
})
</script>

<template>
  <div ref="host" class="h-full w-full">
  <svg
    :viewBox="`0 0 ${boxW} ${boxH}`"
    class="plot-surface h-full w-full rounded-lg"
    role="img"
    :aria-label="
      phase
        ? 'Filter phase against frequency, in degrees'
        : 'Filter magnitude against frequency, in decibels'
    "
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
  </svg>
  </div>
</template>
