<script setup lang="ts">
/**
 * One calculator, rendered from its spec: its figure, its boxes, its answers.
 *
 * <p>This is the only place in the feature that draws a number box, and that is what satisfies
 * `numberField.test.ts` by construction — it walks every `.vue` under `src` and fails on a literal
 * `min` that is not a multiple of its literal `step`, because HTML anchors a number input's step
 * grid on `min`. So <b>no `min` attribute is emitted at all, ever</b>: a field's floor lives in its
 * spec and is applied by `clampFieldValue` on `@change`. `max` is an attribute, being no part of the
 * step base. (That audit sees only literal attributes, so a bound `:min` would slip past it in
 * silence — a second reason not to emit one.)
 *
 * <p><b>Every box goes through `useNumberDrafts`</b>, and on a relation calculator that is not an
 * optimisation but the thing that makes it usable: a derived box is bound `:value`, and Vue's
 * `patchDOMProp` carve-out re-stamps `value` on every re-render — so without a draft, typing into a
 * box the solver is currently filling would be undone between keystrokes. It is a `:value` binding
 * rather than `v-model` for the plainer reason too: a derived box's figure is not a ref anywhere,
 * it is an answer.
 */
import { computed } from 'vue'
import CollapsibleSection from '../../components/CollapsibleSection.vue'
import { useNumberDrafts } from '../../composables/useNumberDrafts'
import { splitUnit } from '../../response/format'
import type { CalculatorEntry } from '../catalogue'
import CalculatorFigure from '../figures/CalculatorFigure.vue'
import { displacedNote, knownsFrom, knownValues } from '../solve/known'
import { solveRelation } from '../solve/relation'
import { clampFieldValue, formatCalcResult, roundToPrecision, type CalcField } from '../spec'

const props = defineProps<{
  entry: CalculatorEntry
  /** Every field's current figure. NaN is a box the reader has emptied. */
  values: Record<string, number>
  /** Field ids in the order they were committed, oldest first — what decides the knowns. */
  touched: readonly string[]
  /** The section's accent, for the one chip that marks a solved box. */
  tone: string
}>()

const emit = defineEmits<{ set: [fieldId: string, value: number] }>()

const drafts = useNumberDrafts()

const fieldById = (id: string) => props.entry.spec.fields.find((field) => field.id === id)

/**
 * The relation solved, where there is one.
 *
 * <p>Only the relation's own quantities count toward the touch order: the other fields on a relation
 * calculator are settings rather than knowns, and letting one of them displace a quantity would mean
 * changing a reference impedance cleared somebody's voltage.
 */
const solution = computed(() => {
  const relation = props.entry.spec.relation
  if (!relation) return null

  const keys = relation.quantities.map((quantity) => quantity.key)
  const present = keys.filter((key) => Number.isFinite(props.values[key]))
  const { known, displaced } = knownsFrom(
    props.touched.filter((id) => keys.includes(id)),
    present,
    relation.arity,
  )
  return { ...solveRelation(relation, knownValues(known, props.values)), known, displaced }
})

const derived = computed(() => new Set<string>(solution.value?.derived ?? []))

/** What the boxes show and what `evaluate` reads: the typed values with the solved ones folded in. */
const effective = computed<Record<string, number>>(() => {
  const out = { ...props.values }
  for (const [key, value] of Object.entries(solution.value?.values ?? {})) {
    if (value !== undefined) out[key] = value
  }
  return out
})

const outputs = computed(() => props.entry.spec.evaluate(effective.value))

/** A relation that cannot be solved says so first; past that it is the calculator's own refusal. */
const refusal = computed(
  () => solution.value?.refusal ?? props.entry.spec.refusal?.(effective.value) ?? null,
)

const notes = computed(() => {
  const lines: string[] = []
  const current = solution.value
  if (current && current.displaced.length > 0) {
    const text = displacedNote(current.displaced, (key) => fieldById(key)?.label ?? key, current.known)
    if (text) lines.push(text)
  }
  const own = props.entry.spec.note?.(effective.value)
  if (own) lines.push(own)
  return lines
})

function caption(field: CalcField): string {
  return field.unit ? `${field.label} (${field.unit})` : field.label
}

/**
 * What a box shows.
 *
 * <p>A solved box is rounded to four significant figures, as a converted unit is and for the same
 * reason: it is an answer, and an answer carrying sixteen digits can be neither read nor typed back.
 * A box the reader typed into is left exactly as they left it.
 */
function boxValue(field: CalcField): string {
  const value = effective.value[field.id]
  if (!Number.isFinite(value)) return ''
  return String(derived.value.has(field.id) ? roundToPrecision(value) : value)
}

function reading(result: { id: string }): { value: string; unit: string } {
  const spec = props.entry.spec.results.find((candidate) => candidate.id === result.id)!
  return splitUnit(formatCalcResult(outputs.value[result.id] ?? null, spec))
}

function commit(field: CalcField, event: Event) {
  // Before anything else, per the composable's own contract: the lines below write a clamped figure
  // straight back into the element, and the next render has to agree with that rather than with a
  // draft that is now stale.
  drafts.end(field.id)

  const element = event.target as HTMLInputElement
  const raw = element.value.trim()
  const parsed = raw === '' ? Number.NaN : Number(raw)
  const next = Number.isFinite(parsed) ? clampFieldValue(field, parsed) : Number.NaN

  emit('set', field.id, next)
  element.value = Number.isFinite(next) ? String(next) : ''
}

function commitChoice(field: CalcField, event: Event) {
  emit('set', field.id, Number((event.target as HTMLSelectElement).value))
}
</script>

<template>
  <div class="flex flex-col gap-3.5">
    <section v-if="props.entry.figure" class="dialog-card shrink-0 px-3.5 pt-2.5 pb-1">
      <CalculatorFigure :figure="props.entry.figure" />
    </section>

    <section class="dialog-card shrink-0 p-3.5">
      <div class="grid gap-2.5 sm:grid-cols-2">
        <label v-for="field in props.entry.spec.fields" :key="field.id" class="tb-field" :title="field.help">
          <span class="flex items-center gap-1.5">
            {{ caption(field) }}
            <!-- A solved box is still typable: typing into it makes it a known and frees another.
                 So it is marked rather than disabled, and the chip says which it is. -->
            <span
              v-if="derived.has(field.id)"
              class="rounded px-1 text-[10px] font-semibold uppercase tracking-wide"
              :style="{
                backgroundColor: `var(--kind-${props.tone}-chip-bg)`,
                color: `var(--kind-${props.tone}-chip-fg)`,
              }"
              >solved</span
            >
          </span>
          <select
            v-if="field.options"
            class="tb-input"
            :value="props.values[field.id]"
            @change="commitChoice(field, $event)"
          >
            <!--
              NOT `v-once`, although every one of these lists is a frozen module-level table and the
              standing rule for such a list is that it takes one. The rule assumes one list per
              position in the render function, and here there is not: all of a calculator's selects
              come from this single `v-for` over its fields, so they share one `v-once` cache slot
              and the first list rendered is handed to every other select as well.

              Measured, which is the only way this shows: the resistor colour code drew its
              multiplier and tolerance dropdowns with the ten digit colours -- no gold, no silver --
              while the readings beside them were computed from the right lists, so the card said
              "Green" and "5 %" at the same time. Every calculator with two selects of different
              lengths had it, the FFT settings card worst of all.

              What `v-once` buys is one repaint of an open dropdown per re-render, and this form
              re-renders when a figure is typed rather than several times a second, so there is very
              little here to buy.
            -->
            <option v-for="option in field.options" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
          <input
            v-else
            class="tb-input"
            type="number"
            inputmode="decimal"
            :step="field.step ?? 'any'"
            :max="field.max"
            :value="drafts.show(field.id, boxValue(field))"
            @input="drafts.type(field.id, $event)"
            @change="commit(field, $event)"
          />
        </label>
      </div>
    </section>

    <p v-if="refusal" class="shrink-0 text-[12px] text-red-600 dark:text-red-400">{{ refusal }}</p>

    <section v-else-if="props.entry.spec.results.length > 0" class="dialog-card shrink-0 px-3.5 py-1">
      <dl class="text-[13px]">
        <div
          v-for="result in props.entry.spec.results"
          :key="result.id"
          class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-t border-neutral-100 py-2 first:border-t-0 dark:border-neutral-800"
        >
          <dt class="text-neutral-500 dark:text-neutral-400" :title="result.help">{{ result.label }}</dt>
          <dd class="text-right tabular-nums" :class="result.primary ? 'text-[17px] font-semibold' : ''">
            <!-- Value then unit, the unit a step quieter: the app's own reading convention, so a
                 column of answers is scanned for its numbers rather than read. -->
            {{ reading(result).value }}
            <span class="text-neutral-500 dark:text-neutral-400">{{ reading(result).unit }}</span>
          </dd>
        </div>
      </dl>
    </section>

    <p
      v-for="(line, index) in notes"
      :key="index"
      class="shrink-0 text-[12px] leading-snug text-amber-700 dark:text-amber-400"
    >
      {{ line }}
    </p>

    <!-- Closed by default: it is the answer to "why", which is a question asked once and then not
         again, where the boxes above are read every time. `icon` and `tone` are passed rather than
         derived from the title, which is the rule for a panel outside the rails. -->
    <section class="dialog-card shrink-0">
      <CollapsibleSection
        title="How it works"
        icon="formula"
        tone="slate"
        size="xs"
        :default-open="false"
        hint="The formulas this calculator uses, and what they assume."
      >
        <div class="flex flex-col gap-2.5 text-[12px] leading-snug">
          <div class="flex flex-col gap-1">
            <p
              v-for="(formula, index) in props.entry.spec.explain.formulas"
              :key="index"
              class="font-mono text-[12.5px] text-neutral-900 dark:text-neutral-100"
            >
              {{ formula }}
            </p>
          </div>
          <p class="text-neutral-600 dark:text-neutral-300">{{ props.entry.spec.explain.text }}</p>
          <p
            v-if="props.entry.spec.explain.source"
            class="text-neutral-500 dark:text-neutral-400"
          >
            {{ props.entry.spec.explain.source }}
          </p>
        </div>
      </CollapsibleSection>
    </section>
  </div>
</template>
