<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ComplexPoint } from '../response/complexPlane'
import { fitRational, suggestOrder, POOR_FIT_DB, type FitResult } from '../response/rationalFit'
import { measuredBand } from '../response/poleZeroMap'
import {
  formatTransferFunction,
  renderTransferFunction,
  TRANSFER_FUNCTION_FORMATS,
  type FactorTone,
  type FormulaPart,
  type TransferFunctionFormat,
} from '../response/transferFunctionText'
import CollapsibleSection from './CollapsibleSection.vue'

/**
 * The fitted model written out as H(s), with the exports worth copying.
 *
 * A sibling of `ResponsePoleZeroPanel` rather than a section inside it: that panel owns the order
 * controls, the root table and its warnings already, and this is a rendering-and-export job that
 * wants its own collapse state. It takes the same `curve` and applies the same order, so the two can
 * never describe different models — the alternative, passing the panel's `fit` down, would have made
 * App.vue mediate a second chart-to-panel-to-panel loop for nothing.
 *
 * Laid out from Joost's mockup "Poles & zeros · R1" (docs/design/Poles zeros/, 2026-12-06): each
 * factor is a chip in its root's colour — the colour that root has on the Poles and zeros panel's
 * map and in its table — so a reader can find "the out-of-band one" in the formula without reading
 * a single frequency. The exports moved from a folded section with a dropdown and a text box to one
 * Copy as menu, which copies on the click that picks the format.
 *
 * All of the arithmetic and every string is in `transferFunction.ts` / `transferFunctionText.ts`,
 * where it is tested; nothing in a `.vue` file is.
 */
const props = defineProps<{
  curve: ComplexPoint[]
  /** The pole/zero panel's pinned orders, so both panels describe one model. */
  order: number
  zeroOrder: number
  autoOrder: boolean
}>()

const band = computed(() => measuredBand(props.curve))

const suggestion = computed(() => (props.curve.length >= 6 ? suggestOrder(props.curve, 8).order : null))
const activeOrder = computed(() =>
  props.autoOrder ? (suggestion.value ?? 2) : Math.max(1, Math.min(10, props.order)),
)
const activeZeroOrder = computed(() =>
  props.autoOrder ? activeOrder.value : Math.max(0, Math.min(activeOrder.value, props.zeroOrder)),
)

const fit = computed<FitResult | null>(() =>
  props.curve.length >= 6 ? fitRational(props.curve, activeZeroOrder.value, activeOrder.value) : null,
)

const rendered = computed(() => (fit.value ? renderTransferFunction(fit.value, band.value) : null))

const poorFit = computed(() => fit.value !== null && fit.value.rmsErrorDb > POOR_FIT_DB)

/** A part of a factor as it is set on screen: a squared term as ², and a real minus sign. */
function partText(part: FormulaPart): string {
  if (part.sup) return part.text === '2' ? '²' : part.text
  return part.text.replace(/e-(\d)/g, 'e−$1')
}
function factorText(parts: FormulaPart[]): string {
  return parts.map(partText).join('')
}

const TONE_COLOR: Record<FactorTone, string> = {
  zero: 'var(--pz-zero)',
  pole: 'var(--pz-pole)',
  out: 'var(--pz-out)',
  rhp: 'var(--pz-rhp)',
}

const LEGEND: { tone: FactorTone; label: string }[] = [
  { tone: 'zero', label: 'zero in band' },
  { tone: 'pole', label: 'pole in band' },
  { tone: 'out', label: 'out of band' },
  { tone: 'rhp', label: 'right half-plane' },
]

// --- Copy as -----------------------------------------------------------------------------------

const menuOpen = ref(false)
const menuRoot = ref<HTMLElement | null>(null)
const copied = ref<{ id: TransferFunctionFormat; state: 'copied' | 'manual' } | null>(null)
const manualText = ref('')
const textarea = ref<HTMLTextAreaElement | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | null = null

// A new model makes any "Copied" stale, and the hand-copy box would hold the old formula.
watch(fit, () => {
  copied.value = null
})

function closeOnOutside(event: PointerEvent) {
  if (menuOpen.value && menuRoot.value && !menuRoot.value.contains(event.target as Node)) menuOpen.value = false
}
function closeOnEscape(event: KeyboardEvent) {
  if (event.key === 'Escape') menuOpen.value = false
}
onMounted(() => {
  window.addEventListener('pointerdown', closeOnOutside)
  window.addEventListener('keydown', closeOnEscape)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', closeOnOutside)
  window.removeEventListener('keydown', closeOnEscape)
  if (copiedTimer) clearTimeout(copiedTimer)
})

/**
 * Copy, with a fallback that is not an apology.
 *
 * The in-app Browser pane refuses clipboard writes, and a secure context plus a focused document are
 * required elsewhere, so this cannot be assumed to work. On refusal the text is put in a box under
 * the button and selected, and the panel says so — never a success that did not happen.
 */
async function copyAs(id: TransferFunctionFormat) {
  menuOpen.value = false
  if (!fit.value) return
  const text = formatTransferFunction(fit.value, band.value, id)
  if (copiedTimer) clearTimeout(copiedTimer)
  try {
    if (!navigator.clipboard?.writeText) throw new Error('no clipboard')
    await navigator.clipboard.writeText(text)
    copied.value = { id, state: 'copied' }
    copiedTimer = setTimeout(() => {
      if (copied.value?.state === 'copied') copied.value = null
    }, 2500)
  } catch {
    manualText.value = text
    copied.value = { id, state: 'manual' }
    await nextTick()
    textarea.value?.focus()
    textarea.value?.select()
  }
}

const copiedLabel = computed(() =>
  copied.value ? TRANSFER_FUNCTION_FORMATS.find((f) => f.id === copied.value!.id)?.label ?? '' : '',
)
</script>

<template>
  <CollapsibleSection title="Transfer function">
    <div v-if="!rendered" class="text-[12.5px] text-neutral-500 dark:text-neutral-400">
      Not enough measured points in the plotted window to fit a model.
    </div>

    <template v-else>
      <!-- The formula itself. Spans rather than an image, so it selects and scales; each factor wraps
           within its own row of the fraction rather than the whole thing scrolling sideways. -->
      <div
        class="flex items-center gap-3 overflow-x-auto rounded-[10px] border border-neutral-200 p-4 dark:border-neutral-800"
        :style="{ backgroundColor: 'var(--surface-control)' }"
      >
        <span class="whitespace-nowrap font-mono text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
          H(s) = {{ rendered.gain.replace(/^-/, '−') }}<template v-if="rendered.numerator.length || rendered.denominator.length"> ·</template>
        </span>
        <div
          v-if="rendered.numerator.length || rendered.denominator.length"
          class="flex min-w-0 flex-col items-center gap-1.5"
        >
          <div class="flex flex-wrap items-center justify-center gap-1">
            <span v-if="rendered.numerator.length === 0" class="font-mono text-[13px] text-neutral-900 dark:text-neutral-100">1</span>
            <template v-for="(factor, fi) in rendered.numerator" :key="`n${fi}`">
              <span v-if="fi > 0" class="text-neutral-400">·</span>
              <span class="pz-factor" :style="{ '--pz-factor': TONE_COLOR[factor.tone] }">{{ factorText(factor.parts) }}</span>
            </template>
          </div>
          <template v-if="rendered.denominator.length">
            <div class="h-[1.5px] self-stretch text-neutral-900 dark:text-neutral-100" style="background-color: currentColor" />
            <div class="flex flex-wrap items-center justify-center gap-1">
              <template v-for="(factor, fi) in rendered.denominator" :key="`d${fi}`">
                <span v-if="fi > 0" class="text-neutral-400">·</span>
                <span class="pz-factor" :style="{ '--pz-factor': TONE_COLOR[factor.tone] }">{{ factorText(factor.parts) }}</span>
              </template>
            </div>
          </template>
        </div>
      </div>

      <div class="flex flex-wrap gap-x-3.5 gap-y-1 text-[12px] text-neutral-600 dark:text-neutral-400">
        <span v-for="item in LEGEND" :key="item.tone" class="inline-flex items-center gap-1.5">
          <span class="h-2.5 w-2.5 rounded-[3px]" :style="{ backgroundColor: TONE_COLOR[item.tone] }" />
          {{ item.label }}
        </span>
      </div>

      <p class="text-[12.5px] leading-[1.55] text-neutral-600 dark:text-neutral-400">
        {{ rendered.note }}<br />{{ rendered.conventions }}
      </p>

      <div v-if="poorFit" class="pz-callout">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--pz-out)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="mt-px shrink-0">
          <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
        </svg>
        <span>
          <strong>This describes the fit, not the DUT.</strong> The model is
          {{ fit!.rmsErrorDb.toFixed(2) }} dB rms from the measurement.
        </span>
      </div>

      <div class="flex items-center justify-end gap-3">
        <span v-if="copied?.state === 'copied'" class="text-[12px] text-neutral-500 dark:text-neutral-400" role="status">
          Copied as {{ copiedLabel }}
        </span>
        <div ref="menuRoot" class="relative inline-block">
          <button
            type="button"
            aria-haspopup="menu"
            :aria-expanded="menuOpen"
            class="inline-flex h-[34px] items-center gap-2 rounded-lg border border-neutral-300 pl-2 pr-2.5 text-[13px] font-semibold text-neutral-900 dark:border-neutral-700 dark:text-neutral-100"
            :style="{ backgroundColor: 'var(--surface-panel)' }"
            title="Copies the fitted H(s) in the format you pick. Some browsers refuse — the in-app preview pane is one — and it is put in a box below and selected for you instead."
            @click="menuOpen = !menuOpen"
          >
            <span class="flex h-[22px] w-[22px] items-center justify-center rounded-md" :style="{ backgroundColor: 'var(--pz-good-bg)' }">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--pz-good-fg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M8 8h12v12H8zM16 8V4H4v12h4" />
              </svg>
            </span>
            Copy as
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="text-neutral-500">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          <!-- Opens upward: the button is the last thing in the panel, and the panel clips. -->
          <div
            v-if="menuOpen"
            role="menu"
            class="absolute bottom-10 right-0 z-10 w-[280px] rounded-[10px] border border-neutral-200 p-1.5 shadow-[0_14px_36px_rgba(15,23,42,0.16)] dark:border-neutral-700"
            :style="{ backgroundColor: 'var(--surface-panel)' }"
          >
            <button
              v-for="option in TRANSFER_FUNCTION_FORMATS"
              :key="option.id"
              type="button"
              role="menuitem"
              class="flex h-[34px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] text-neutral-900 hover:bg-neutral-100 focus-visible:bg-neutral-100 focus-visible:outline-none dark:text-neutral-100 dark:hover:bg-neutral-800 dark:focus-visible:bg-neutral-800"
              @click="copyAs(option.id)"
            >
              <span class="flex-1">{{ option.label }}</span>
              <span class="font-mono text-[11px] text-neutral-400">{{ option.hint }}</span>
            </button>
          </div>
        </div>
      </div>

      <template v-if="copied?.state === 'manual'">
        <p class="text-[12px] text-amber-700 dark:text-amber-400">
          This window will not write to the clipboard — the {{ copiedLabel }} text is selected below, so
          copy it by hand.
        </p>
        <textarea
          ref="textarea"
          :value="manualText"
          readonly
          rows="7"
          spellcheck="false"
          class="w-full resize-y rounded-lg border border-neutral-300 p-2 font-mono text-[11px] leading-4 dark:border-neutral-700"
        />
      </template>
    </template>
  </CollapsibleSection>
</template>
