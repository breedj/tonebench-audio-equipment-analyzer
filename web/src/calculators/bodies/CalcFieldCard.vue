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
import { clampFieldValue, type CalcField } from '../spec'

const props = defineProps<{
  field: CalcField
  /** What the box shows: already rounded where the solver filled it, empty where it has no figure. */
  value: string
  /** The solver filled this one, so it is tinted and pilled rather than disabled. */
  solved: boolean
}>()

const emit = defineEmits<{ set: [value: number] }>()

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
  if (!options || options.length > SEGMENTED_MAX_OPTIONS) return null
  if (options.some((option) => option.label.length > SEGMENTED_MAX_LABEL)) return null
  return options.map((option) => ({ value: option.value, label: option.label }))
})

/** The track needs a value of its own type, and an empty box is not one of its options. */
const segmentedValue = computed(() => {
  const picked = Number(props.value)
  return Number.isFinite(picked) && props.value !== '' ? picked : (segmented.value?.[0].value ?? 0)
})

function commit(event: Event) {
  // Before anything else, per the composable's own contract: the lines below write a clamped figure
  // straight back into the element, and the next render has to agree with that rather than with a
  // draft that is now stale.
  drafts.end(props.field.id)

  const element = event.target as HTMLInputElement
  const raw = element.value.trim()
  const parsed = raw === '' ? Number.NaN : Number(raw)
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
        type="number"
        inputmode="decimal"
        :step="props.field.step ?? 'any'"
        :max="props.field.max"
        :value="drafts.show(props.field.id, props.value)"
        @input="drafts.type(props.field.id, $event)"
        @change="commit"
      />
      <span v-if="props.field.unit" class="calc-unit">{{ props.field.unit }}</span>
    </div>
  </div>
</template>
