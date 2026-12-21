<script setup lang="ts">
/**
 * One calculator, rendered from its spec: its figure, its boxes, its answers, and the arithmetic
 * behind them.
 *
 * <p>Laid out to the 2026-11-29 designs. The card-per-field and the answer table are
 * `CalcFieldCard` and `CalcResultTable`; what stays here is the <b>solving</b> — which fields are
 * knowns, what the solver filled in, what the refusal and the notes say — because all of it is a
 * fact about the calculator as a whole and none of it is a fact about one box.</p>
 *
 * <p><b>The field card is instantiated once per field, and that is load-bearing rather than
 * tidiness.</b> While every select on a card came from one `v-for` here, they shared a single
 * render slot, so the standing `v-once` rule for a frozen option list would have handed the first
 * list rendered to every other select on the card. One component per field gives each its own slot.
 * `catalogue.test.ts` pins both halves.</p>
 */
import { computed } from 'vue'
import CollapsibleSection from '../../components/CollapsibleSection.vue'
import { splitUnit } from '../../response/format'
import type { CalculatorEntry } from '../catalogue'
import CalculatorFigure from '../figures/CalculatorFigure.vue'
import { displacedNote, knownsFrom, knownValues } from '../solve/known'
import { solveRelation } from '../solve/relation'
import { boxText, fieldUnitIndex, formatCalcResult, resultLabel, typedToBase, unitKey, type CalcField } from '../spec'
import CalcFieldCard from './CalcFieldCard.vue'
import CalcFormulaCard from './CalcFormulaCard.vue'
import CalcResultTable, { type CalcReading } from './CalcResultTable.vue'

const props = defineProps<{
  entry: CalculatorEntry
  /** Every field's current figure. NaN is a box the reader has emptied. */
  values: Record<string, number>
  /** Field ids in the order they were committed, oldest first — what decides the knowns. */
  touched: readonly string[]
}>()

const emit = defineEmits<{ set: [fieldId: string, value: number] }>()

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

/**
 * What a box shows.
 *
 * <p>A solved box is rounded to four significant figures, as a converted unit is and for the same
 * reason: it is an answer, and an answer carrying sixteen digits can be neither read nor typed back.
 * A box the reader typed into is left exactly as they left it.
 */
function boxValue(field: CalcField): string {
  return boxText(field, fieldUnitIndex(field, props.values), effective.value[field.id], derived.value.has(field.id))
}

/** A typed figure arrives in the unit the box is shown in; the values hold the field's own. */
function setField(field: CalcField, typed: number) {
  emit('set', field.id, typedToBase(field, fieldUnitIndex(field, props.values), typed))
}

/** The boxes the current settings use; see `CalcField.shownWhen`. */
const shownFields = computed(() =>
  props.entry.spec.fields.filter((field) => field.shownWhen?.(effective.value) ?? true),
)

const readings = computed<CalcReading[]>(() =>
  props.entry.spec.results.filter((result) => result.shownWhen?.(effective.value) ?? true).map((result) => {
    const split = splitUnit(formatCalcResult(outputs.value[result.id] ?? null, result))
    return {
      id: result.id,
      label: resultLabel(result, effective.value),
      help: result.help,
      value: split.value,
      unit: split.unit,
      tone: result.tone ?? 'slate',
      primary: result.primary === true,
    }
  }),
)
</script>

<template>
  <div class="flex flex-col gap-3">
    <section v-if="props.entry.figure" class="dialog-card shrink-0 px-3.5 pt-2.5 pb-1">
      <CalculatorFigure
        :figure="props.entry.figure"
        :values="effective"
        :outputs="outputs"
      />
    </section>

    <!-- Between the figure and the boxes, which is the designs' own reading order and the right
         one: it is an account of what the boxes below now hold. Nothing for a calculator with no
         relation, where the card renders nothing at all. -->
    <CalcFormulaCard :spec="props.entry.spec" :solution="solution" />

    <div class="grid shrink-0 gap-2.5 sm:grid-cols-2">
      <!-- A tile row takes the whole width, which is the control's own requirement rather than
           the field's: seven tiles across half a dialog is 55 pixels each, where the shape is a
           smudge and "Blackman-Harris" is three dots. -->
      <CalcFieldCard
        v-for="field in shownFields"
        :key="field.id"
        :class="field.control === 'tiles' ? 'sm:col-span-2' : ''"
        :field="field"
        :value="boxValue(field)"
        :solved="derived.has(field.id)"
        :unit-index="fieldUnitIndex(field, props.values)"
        @set="setField(field, $event)"
        @unit="emit('set', unitKey(field.id), $event)"
      />
    </div>

    <!-- A refusal replaces the answers rather than sitting beside them: there is nothing to show,
         and a stale table under a red line reads as an answer that is merely questionable. The two
         callouts carry their colour inline from the kind pair, which is what gives a tinted box both
         themes without a `dark:bg-*` anywhere. -->
    <p
      v-if="refusal"
      class="shrink-0 rounded-lg border border-transparent px-3 py-2 text-[12px] leading-snug"
      :style="{
        backgroundColor: 'var(--kind-red-chip-bg)',
        color: 'var(--kind-red-chip-fg)',
      }"
    >
      {{ refusal }}
    </p>

    <CalcResultTable v-else-if="readings.length > 0" :readings="readings" />

    <p
      v-for="(line, index) in notes"
      :key="index"
      class="shrink-0 rounded-lg border border-transparent px-3 py-2 text-[12px] leading-snug"
      :style="{
        backgroundColor: 'var(--kind-amber-chip-bg)',
        color: 'var(--kind-amber-chip-fg)',
      }"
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
          <!-- The formulas in a dark box, which is the designs' own and the one place in this app a
               surface inverts in the light theme: it is a quotation of the arithmetic rather than a
               surface of the page. One `div` per formula, so a stack of them reads as a derivation
               rather than as a paragraph that happens to be in mono. -->
          <div class="calc-code">
            <div v-for="(formula, index) in props.entry.spec.explain.formulas" :key="index">
              {{ formula }}
            </div>
          </div>
          <p class="text-neutral-600 dark:text-neutral-300">{{ props.entry.spec.explain.text }}</p>
          <p v-if="props.entry.spec.explain.source" class="text-neutral-500 dark:text-neutral-400">
            {{ props.entry.spec.explain.source }}
          </p>
        </div>
      </CollapsibleSection>
    </section>
  </div>
</template>
