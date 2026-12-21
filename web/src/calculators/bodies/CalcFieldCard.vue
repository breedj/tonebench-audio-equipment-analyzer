<script setup lang="ts">
/**
 * One field of a calculator, as the 2026-11-29 designs draw it: the quantity's own symbol badge, its
 * label, whether the figure is given or solved, and a 40 px well holding a mono figure and its unit.
 *
 * <p><b>This is the only place in the app that draws a calculator's number box</b>, and that is what
 * satisfies `numberField.test.ts` by construction — it walks every `.vue` under `src` and fails on a
 * literal `min` that is not a multiple of its literal `step`, because HTML anchors a number input's
 * step grid on `min` rather than on zero. So <b>no `min` attribute is emitted at all, ever</b>: a
 * field's floor lives in its spec and is applied by `clampFieldValue` on `@change`. `max` is an
 * attribute, being no part of the step base. (That audit sees only literal attributes, so a bound
 * `:min` would slip past it in silence — a second reason not to emit one.)</p>
 *
 * <p><b>The box goes through `useNumberDrafts`</b>, and on a relation calculator that is not an
 * optimisation but the thing that makes it usable: a solved box is bound `:value`, and Vue's
 * `patchDOMProp` carve-out re-stamps `value` on every re-render — so without a draft, typing into a
 * box the solver is currently filling would be undone between keystrokes.</p>
 *
 * <p><b>A solved box stays typable</b>, where the designs draw it `readonly`. That is how a static
 * mockup shows the state, and it cannot show the gesture: `solve/known.ts` resolves "more boxes hold
 * figures than the relation needs" by letting the most recently touched win, so typing into a solved
 * box is how the reader frees a different one. What the design communicates — the tint and the
 * pill — is kept; the refusal to accept a keystroke is not.</p>
 *
 * <p>The tone is the <b>quantity's</b>, never the section's: see `CalcField.tone`. It reaches the
 * badge, the solved tint and the solved figure, so all three say the same thing about one box.</p>
 */
import { computed } from 'vue'
import SegmentedToggle from '../../components/SegmentedToggle.vue'
import { useNumberDrafts } from '../../composables/useNumberDrafts'
import type { SegmentedOption } from '../../panels/segmented'
import { windowShapePath } from '../figures/windowShape'
import { WINDOW_ENBW } from '../workshop'
import { clampFieldValue, type CalcField } from '../spec'
import { parseFrequency } from '../../charts/setAxis'

const props = defineProps<{
  field: CalcField
  /** What the box shows: already rounded where the solver filled it, empty where it has no figure. */
  value: string
  /** The solver filled this one, so it is tinted and pilled rather than disabled. */
  solved: boolean
  /** Which of `field.units` the box is shown in. The figure in `value` is already in it. */
  unitIndex?: number
}>()

const emit = defineEmits<{ set: [value: number]; unit: [index: number] }>()

const drafts = useNumberDrafts()

const tone = computed(() => props.field.tone ?? 'slate')
const tint = computed(() => `var(--kind-${tone.value}-chip-bg)`)
const ink = computed(() => `var(--kind-${tone.value}-chip-fg)`)

/**
 * A short list of short labels is a segmented track; anything longer is a dropdown.
 *
 * <p>Four is where a track stops being readable in a two-column card at dialog width, and the label
 * bound is what keeps a track of four long words from wrapping each of them to three lines. The
 * twelve resistor-band colours and the window list are the dropdowns this leaves.</p>
 */
const SEGMENTED_MAX_OPTIONS = 4
const SEGMENTED_MAX_LABEL = 9

const segmented = computed<readonly SegmentedOption<number>[] | null>(() => {
  const options = props.field.options
  if (!options || props.field.control) return null
  if (options.length > SEGMENTED_MAX_OPTIONS) return null
  if (options.some((option) => option.label.length > SEGMENTED_MAX_LABEL)) return null
  return options.map((option) => ({ value: option.value, label: option.label }))
})

/* ------------------------------------------------------------------------------ The stepper */

const options = computed(() => props.field.options ?? [])

/** Where the current figure sits in the ladder. Off it — which nothing here can reach — reads as the start. */
const optionIndex = computed(() => {
  const picked = Number(props.value)
  const found = options.value.findIndex((option) => option.value === picked)
  return found < 0 ? 0 : found
})

const stepLabels = computed(() => props.field.stepLabels ?? (['−', '+'] as const))

function step(by: number) {
  const next = options.value[optionIndex.value + by]
  if (next) emit('set', next.value)
}

/* -------------------------------------------------------------------------------- The tiles */

const shapeBox = { left: 6, right: 74, top: 4, bottom: 26 }

/**
 * A tile's own thumbnail.
 *
 * <p>Only the window list has one, and it is drawn from the window's own samples rather than from
 * a stored path — see `windowShape.ts`, and the figure above the card, which is the same port.
 * A list with no shape to draw simply has none, and the tiles are a name and a figure.</p>
 */
const shapeFor = (optionValue: number): string | null => {
  if (props.field.id !== 'windowIndex') return null
  const entry = WINDOW_ENBW[Math.round(optionValue)]
  return entry ? windowShapePath(entry.recipe, shapeBox) : null
}

/* ------------------------------------------------------------------------------ The presets */

/** Lit where the box already holds this figure, to four significant figures as the box writes it. */
const presetIsSet = (presetValue: number): boolean => {
  const current = Number(props.value)
  if (!Number.isFinite(current)) return false
  return Math.abs(current - presetValue) < Math.abs(presetValue || 1) * 1e-4
}

/** The track needs a value of its own type, and an empty box is not one of its options. */
const segmentedValue = computed(() => {
  const picked = Number(props.value)
  return Number.isFinite(picked) && props.value !== '' ? picked : (segmented.value?.[0].value ?? 0)
})

/** A box in hertz is a text box, a number box being unable to hold the k of "2k5". */
const isFrequency = computed(() => props.field.unit === 'Hz')

function commit(event: Event) {
  // Before anything else, per the composable's own contract: the lines below write a clamped figure
  // straight back into the element, and the next render has to agree with that rather than with a
  // draft that is now stale.
  drafts.end(props.field.id)

  const element = event.target as HTMLInputElement
  const raw = element.value.trim()
  // A frequency reads "2.5k" and "2k5" as every frequency box in the app does (charts/setAxis.ts).
  const parsed = raw === '' ? Number.NaN : isFrequency.value ? (parseFrequency(raw) ?? Number.NaN) : Number(raw)
  const next = Number.isFinite(parsed) ? clampFieldValue(props.field, parsed) : Number.NaN

  emit('set', next)
  element.value = Number.isFinite(next) ? String(next) : ''
}
</script>

<template>
  <div
    class="calc-card"
    :class="props.solved ? 'calc-card-solved' : ''"
    :style="props.solved ? { backgroundColor: tint } : undefined"
  >
    <div class="flex min-w-0 items-center gap-2">
      <span
        v-if="props.field.symbol"
        class="calc-symbol"
        :style="{ backgroundColor: tint, color: ink }"
        aria-hidden="true"
        >{{ props.field.symbol }}</span
      >
      <span
        class="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-neutral-700 dark:text-neutral-200"
        :title="props.field.help"
        >{{ props.field.label }}</span
      >
      <!-- Only a number box carries a state: a choice is neither given nor solved, it is picked.
           The glyph is the designs' own and is what makes the pill readable without reading it: a
           bolt for a figure the reader supplied, an equals sign for one the arithmetic did. -->
      <span
        v-if="!props.field.options"
        class="calc-pill"
        :class="props.solved ? 'calc-pill-solved' : 'calc-pill-given'"
        :style="props.solved ? { color: ink } : undefined"
      >
        <svg
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path v-if="props.solved" d="M5 9h14M5 15h14" />
          <path v-else d="M12 17v5M8 3h8l-1 6 3 3H6l3-3z" />
        </svg>
        {{ props.solved ? 'solved' : 'given' }}
      </span>
    </div>

    <SegmentedToggle
      v-if="segmented"
      :options="segmented"
      :group-label="props.field.label"
      :model-value="segmentedValue"
      @update:model-value="emit('set', $event)"
    />

    <!-- Two buttons and a well, over the field's own option list. Disabled at the ends rather than
         wrapping: a ladder that jumped from the longest record to the shortest on a mis-click would
         throw away the setting the reader was stepping toward. -->
    <div v-else-if="props.field.control === 'stepper'" class="flex items-stretch gap-1.5">
      <button
        type="button"
        class="calc-step"
        :disabled="optionIndex === 0"
        :aria-label="`${props.field.label}: ${stepLabels[0]}`"
        @click="step(-1)"
      >
        {{ stepLabels[0] }}
      </button>
      <div class="calc-well min-w-0 flex-1 justify-center gap-2">
        <span class="font-mono text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
          {{ options[optionIndex]?.label }}
        </span>
        <!-- The exact figure beside the short one: `64k` is what a reader says and `65 536` is what
             the arithmetic above is of, and the card can afford both. -->
        <span class="calc-unit tabular-nums">{{ options[optionIndex]?.value.toLocaleString('en-GB').replace(/,/g, ' ') }}</span>
      </div>
      <button
        type="button"
        class="calc-step"
        :disabled="optionIndex >= options.length - 1"
        :aria-label="`${props.field.label}: ${stepLabels[1]}`"
        @click="step(1)"
      >
        {{ stepLabels[1] }}
      </button>
    </div>

    <!-- Every option on screen at once, with the figure the choice turns on beside each. A radio
         group rather than a row of buttons, so arrow keys move between them as they would in a
         dropdown and a screen reader reads it as one control. -->
    <div
      v-else-if="props.field.control === 'tiles'"
      class="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
      role="radiogroup"
      :aria-label="props.field.label"
    >
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        role="radio"
        class="calc-option-tile"
        :class="option.value === Number(props.value) ? 'calc-option-tile-on' : ''"
        :style="option.value === Number(props.value) ? { backgroundColor: tint, borderColor: ink } : undefined"
        :aria-checked="option.value === Number(props.value)"
        @click="emit('set', option.value)"
      >
        <svg
          v-if="shapeFor(option.value)"
          class="w-full"
          viewBox="0 0 80 30"
          aria-hidden="true"
          preserveAspectRatio="none"
        >
          <path :d="shapeFor(option.value) ?? ''" fill="none" stroke="currentColor" stroke-width="1.6" />
        </svg>
        <span class="w-full truncate text-[11.5px] font-semibold">{{ option.label }}</span>
        <span v-if="option.badge" class="text-[10.5px] text-neutral-500 dark:text-neutral-400">
          {{ option.badge }}
        </span>
      </button>
    </div>

    <div
      v-else
      class="calc-well"
      :class="props.solved ? 'calc-well-solved' : ''"
      :style="props.solved ? { backgroundColor: 'var(--surface-panel)' } : undefined"
    >
      <!-- Not `.calc-input`: that is 16 px mono, which is right for a figure and wrong for a phrase
           — "Full wave (ripple at twice the mains)" truncates in it. A choice is a word, so it is
           set in the card's own face at the label's size. -->
      <select
        v-if="props.field.options"
        class="min-w-0 flex-1 cursor-pointer border-none bg-transparent p-0 text-[13px] outline-none"
        :value="props.value"
        @change="emit('set', Number(($event.target as HTMLSelectElement).value))"
      >
        <!--
          NOT `v-once`, although every one of these lists is a frozen module-level table and the
          standing rule for such a list is that it takes one.

          The hazard that rule guards is a shared cache slot, and the shape of it changed when this
          card became a component of its own: `v-once` caches per component instance per position,
          and there is one instance per field now, so caching here would be safe where it was
          catastrophic while every select on a card came from one `v-for` in the form. (Measured
          then: the resistor colour code drew its multiplier and tolerance dropdowns with the ten
          digit colours — no gold, no silver — while computing its answer from the right lists, so
          the card read "Green" and "5 %" at once.)

          It is still not used, for the plainer reason: what it buys is one repaint of an open
          dropdown per re-render, and this form re-renders when a figure is typed rather than several
          times a second. Inline this card back into the form and the fault returns, silently, which
          is what `catalogue.test.ts` pins.
        -->
        <option v-for="option in props.field.options" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
      <input
        v-else
        class="calc-input"
        :style="props.solved ? { color: ink } : undefined"
        :type="isFrequency ? 'text' : 'number'"
        inputmode="decimal"
        :step="props.field.step ?? 'any'"
        :max="props.field.max"
        :value="drafts.show(props.field.id, props.value)"
        @input="drafts.type(props.field.id, $event)"
        @change="commit"
      />
      <!-- A quantity written more than one way picks its unit where the unit is written. The value
           is the box's figure in that unit; changing it moves nothing (see CalcFieldUnit). -->
      <select
        v-if="props.field.units"
        class="calc-unit cursor-pointer border-none bg-transparent p-0 text-right outline-none"
        :aria-label="`${props.field.label} unit`"
        :value="props.unitIndex ?? 0"
        @change="emit('unit', Number(($event.target as HTMLSelectElement).value))"
      >
        <option v-for="(unit, index) in props.field.units" :key="unit.label" :value="index">{{ unit.label }}</option>
      </select>
      <span v-else-if="props.field.unit" class="calc-unit">{{ props.field.unit }}</span>
    </div>

    <!-- One press each, under the box rather than replacing it: the three named waveforms are what
         a reader usually wants and programme material is none of them, so the box stays typable and
         the chips are a shortcut. Lit where the box already holds that figure. -->
    <div v-if="props.field.presets" class="flex flex-wrap gap-1.5">
      <button
        v-for="preset in props.field.presets"
        :key="preset.label"
        type="button"
        class="calc-preset"
        :class="presetIsSet(preset.value) ? 'calc-preset-on' : ''"
        :style="presetIsSet(preset.value) ? { backgroundColor: tint, borderColor: ink, color: ink } : undefined"
        :title="preset.help"
        :aria-pressed="presetIsSet(preset.value)"
        @click="emit('set', preset.value)"
      >
        <span>{{ preset.label }}</span>
        <span class="font-mono tabular-nums opacity-70">{{ preset.value }}</span>
      </button>
    </div>

    <p v-if="props.field.note" class="text-[11px] leading-snug text-neutral-500 dark:text-neutral-400">
      {{ props.field.note }}
    </p>
  </div>
</template>
