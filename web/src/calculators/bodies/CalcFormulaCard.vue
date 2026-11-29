<script setup lang="ts">
/**
 * A relation's arithmetic, with the lines that just ran marked — the 2026-11-29 designs' own
 * "Formulas used" card.
 *
 * <p><b>The mark is the content.</b> A relation calculator's boxes are the question and the answer
 * at once, so the reader who types a voltage and a resistance is left with four filled boxes and no
 * account of how two of them got there. The list of formulas alone cannot say — "How it works"
 * below carries that, and it is the same list whatever was typed. What this adds is which of them
 * the app just did, which is exactly the question the gesture raises.</p>
 *
 * <p><b>So the mark comes from the chain rather than from a table.</b> `solveRelation` reports which
 * step filled in each quantity, and `formulaWasUsed` is the one test that is true of the line that
 * ran and of no other line: two steps can answer one quantity, and one step can answer a quantity
 * it did not have to this time. Marked per <em>step</em> instead, Ohm's law given V and R would show
 * `R = V / I` as used over a resistance the reader typed themselves.</p>
 *
 * <p><b>A used line takes its own quantity's tone, not a formula colour.</b> That is this feature's
 * standing scheme — a tone belongs to a quantity and runs through its badge, its solved tint, its
 * result dot and its marks in the figure — so a line glowing in the current's orange says "this is
 * what filled the I box" without a word. The designs draw every used row violet, which is one card
 * seen on its own; across thirty-seven cards the quantity's own hue is worth more.</p>
 *
 * <p>Shown for a relation calculator and no other: a one-directional `evaluate` has no steps to
 * mark, and a card listing formulas with nothing ever marked would be the explanation panel again
 * with a heading that promises more.</p>
 */
import { computed } from 'vue'
import { formulaWasUsed, relationFormulas, type RelationSolution } from '../solve/relation'
import type { CalculatorSpec } from '../spec'

const props = defineProps<{
  spec: CalculatorSpec
  /** What the solver did. Null while there is no relation, which hides the card. */
  solution: Pick<RelationSolution<string>, 'solvedBy'> | null
}>()

/** The quantity's own tone, from its box — absent reads as slate, as a result dot does. */
const toneOf = (key: string) => props.spec.fields.find((field) => field.id === key)?.tone ?? 'slate'

const rows = computed(() => {
  const relation = props.spec.relation
  if (!relation || !props.solution) return []
  const solution = props.solution
  return relationFormulas(relation).map((row) => {
    const used = formulaWasUsed(row, solution)
    const tone = toneOf(row.key)
    return {
      formula: row.formula,
      used,
      tint: `var(--kind-${tone}-chip-bg)`,
      ink: `var(--kind-${tone}-chip-fg)`,
    }
  })
})
</script>

<template>
  <section v-if="rows.length > 0" class="dialog-card shrink-0 flex flex-col gap-2 px-3 py-2.5">
    <span class="calc-section-label">Formulas used</span>
    <!-- Paired past four rows, which is Ohm's law and nothing else: seven lines in one column is a
         card taller than the figure above it, and the boxes are what the reader came for. The list
         has no order a reader follows, so reading it across rather than down costs nothing. -->
    <div class="grid gap-2" :class="rows.length > 4 ? 'sm:grid-cols-2' : ''">
      <div
        v-for="(row, index) in rows"
        :key="index"
        class="calc-formula-row"
        :class="row.used ? 'border-transparent' : 'calc-formula-row-idle'"
        :style="row.used ? { backgroundColor: row.tint } : undefined"
      >
        <span class="calc-formula-text">{{ row.formula }}</span>
        <!-- Rendered only where it applies rather than hidden, which is what the designs' own
             `display: none` amounts to: a reader of the markup should not find a word that is not
             on screen, and a screen reader should not read one. -->
        <span v-if="row.used" class="calc-formula-used" :style="{ color: row.ink }">used</span>
      </div>
    </div>
  </section>
</template>
