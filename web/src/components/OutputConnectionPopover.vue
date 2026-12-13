<script setup lang="ts">
import PanelIcon from './PanelIcon.vue'

/**
 * The generator output connection, as a small panel above the status bar — the External gain
 * popover's twin, for the other end of the cable.
 *
 * <p>A QA40x output is a +/− pair. Unbalanced, a level is the voltage on OUT+ and that is what a
 * single-ended cable delivers; balanced, a level is the voltage between OUT+ and OUT−, each leg
 * carrying half of it. Without this a DUT driven from both legs sees 6.02 dB more than the level box
 * says, and every gain figure is out by as much. One switch for both channels: a bench is cabled one
 * way.</p>
 *
 * <p>The choice is refused while the generator plays — the switch would step the DUT's drive by
 * 6 dB under a level that did not change — and while a measurement runs, whose saved settings name
 * one connection. The panel says which rather than leaving a dead control.</p>
 */
defineProps<{
  balanced: boolean
  /** Why the choice cannot be made right now, or null when it can. */
  disabledReason: string | null
}>()

const emit = defineEmits<{
  apply: [balanced: boolean]
  close: []
}>()

const OPTIONS = [
  {
    balanced: false,
    label: 'Unbalanced',
    detail: 'The DUT is driven from OUT+ (− to ground). A level is the voltage on OUT+.',
  },
  {
    balanced: true,
    label: 'Balanced',
    detail: 'The DUT is driven from OUT+ and OUT−. A level is the voltage between them; each leg carries half.',
  },
] as const
</script>

<template>
  <div
    class="flex w-[340px] flex-col rounded-xl border border-neutral-200 shadow-xl dark:border-neutral-800"
    :style="{ backgroundColor: 'var(--surface-panel)' }"
    role="dialog"
    aria-label="Output connection"
    @keydown.esc.stop="emit('close')"
  >
    <div class="flex items-center gap-2.5 py-3 pl-3.5 pr-1.5">
      <PanelIcon icon="sine" tone="green" />
      <h2 class="m-0 flex-1 text-sm font-semibold text-neutral-900 dark:text-neutral-100">Output connection</h2>
      <button
        type="button"
        class="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        aria-label="Close"
        @click="emit('close')"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>

    <p class="m-0 px-3.5 pb-3 text-[12.5px] leading-relaxed text-neutral-600 dark:text-neutral-400">
      How the DUT is cabled to the generator. Balanced doubles what the DUT sees for the same setting —
      <span class="font-mono text-neutral-900 dark:text-neutral-100">+6.02 dB</span> — so the levels
      here are then the voltage across both legs, and the ceiling rises by the same amount.
    </p>

    <div class="flex flex-col gap-2 px-3.5 pb-3.5" role="radiogroup" aria-label="Output connection">
      <button
        v-for="option in OPTIONS"
        :key="option.label"
        type="button"
        role="radio"
        :aria-checked="option.balanced === balanced"
        class="flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left disabled:cursor-not-allowed disabled:opacity-60"
        :class="
          option.balanced === balanced
            ? 'border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/40'
            : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800'
        "
        :disabled="disabledReason !== null"
        @click="option.balanced !== balanced && emit('apply', option.balanced)"
      >
        <span class="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">{{ option.label }}</span>
        <span class="text-[12px] text-neutral-600 dark:text-neutral-400">{{ option.detail }}</span>
      </button>
    </div>

    <p v-if="disabledReason" class="m-0 px-3.5 pb-3 text-[12px] text-amber-700 dark:text-amber-400">
      {{ disabledReason }}
    </p>
  </div>
</template>
