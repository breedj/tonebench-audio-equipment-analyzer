<script setup lang="ts">
/**
 * A calculator's answers, as the 2026-11-29 designs draw them: a header strip, then one row per
 * result carrying the quantity's dot, its name, its figure in mono, its unit in a column of its own,
 * and a copy button.
 *
 * <p><b>A table rather than a list, and the unit column is the reason.</b> Splitting the unit off the
 * figure at a fixed x is what lets a column of answers be scanned down — the same reading convention
 * `splitUnit` serves everywhere else here, given a grid to land in.</p>
 *
 * <p>The dot takes the <b>quantity's</b> tone, so an answer and the box it came from say the same
 * thing in the same colour (see `CalcResult.tone`). Absent reads as slate.</p>
 */
import { ref, watch } from 'vue'

/** One prepared row. The figure arrives already formatted and split — see `formatCalcResult`. */
export interface CalcReading {
  id: string
  label: string
  help?: string
  value: string
  unit: string
  tone: string
  primary: boolean
}

const props = defineProps<{ readings: readonly CalcReading[] }>()

/**
 * Copy, with a fallback that is not an apology.
 *
 * <p>The in-app Browser pane refuses clipboard writes, and a secure context plus a focused document
 * are required elsewhere, so this cannot be assumed to work. On refusal the figure is selected in
 * place instead and the table says so — <b>never a success that did not happen</b>, which is
 * `ResponseFormulaPanel`'s own rule and the one thing a copy button must get right.</p>
 */
const copied = ref<string | null>(null)
const manual = ref(false)

// A new set of answers makes any "copied" stale: the tick would be claiming the figure now on screen.
watch(
  () => props.readings.map((reading) => `${reading.id}=${reading.value}`).join('|'),
  () => {
    copied.value = null
    manual.value = false
  },
)

async function copy(reading: CalcReading, event: MouseEvent) {
  const text = reading.unit ? `${reading.value} ${reading.unit}` : reading.value
  try {
    if (!navigator.clipboard?.writeText) throw new Error('no clipboard')
    await navigator.clipboard.writeText(text)
    copied.value = reading.id
    manual.value = false
  } catch {
    copied.value = null
    manual.value = true
    // Select the figure where it stands, so Ctrl+C still reaches it. The row is the button's own
    // ancestor, and the value span inside it is what the reader wants — not the label or the unit.
    const row = (event.currentTarget as HTMLElement).closest('[data-calc-row]')
    const target = row?.querySelector('[data-calc-value]')
    if (!target) return
    const range = document.createRange()
    range.selectNodeContents(target)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  }
}
</script>

<template>
  <div class="dialog-card shrink-0 overflow-hidden p-0">
    <div class="calc-results-head">
      <span>Result</span>
      <span class="font-normal normal-case tracking-normal">click a value to copy</span>
    </div>
    <div
      v-for="reading in props.readings"
      :key="reading.id"
      data-calc-row
      class="calc-result-row"
      :class="reading.primary ? 'calc-result-row-primary' : ''"
      :style="reading.primary ? { backgroundColor: `var(--kind-${reading.tone}-chip-bg)` } : undefined"
    >
      <span
        class="calc-dot"
        :style="{ backgroundColor: `var(--kind-${reading.tone}-chip-fg)` }"
        aria-hidden="true"
      ></span>
      <span
        class="min-w-0 flex-1 truncate text-[12.5px] text-neutral-600 dark:text-neutral-300"
        :title="reading.help"
        >{{ reading.label }}</span
      >
      <span
        data-calc-value
        class="calc-result-value"
        :class="reading.primary ? 'calc-result-value-primary' : ''"
        :style="reading.primary ? { color: `var(--kind-${reading.tone}-chip-fg)` } : undefined"
        >{{ reading.value }}</span
      >
      <span class="calc-result-unit">{{ reading.unit }}</span>
      <button
        type="button"
        class="calc-copy"
        :aria-label="`Copy ${reading.label}`"
        :title="copied === reading.id ? 'Copied' : `Copy ${reading.label}`"
        @click="copy(reading, $event)"
      >
        <svg
          v-if="copied === reading.id"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M5 13l4 4L19 7" />
        </svg>
        <svg
          v-else
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M15 5.5A1.5 1.5 0 0 0 13.5 4H5.5A1.5 1.5 0 0 0 4 5.5v8A1.5 1.5 0 0 0 5.5 15" />
        </svg>
      </button>
    </div>
    <p v-if="manual" class="px-3.5 py-2 text-[11.5px] text-amber-700 dark:text-amber-400">
      This window will not write to the clipboard — the figure is selected, so copy it by hand.
    </p>
  </div>
</template>
