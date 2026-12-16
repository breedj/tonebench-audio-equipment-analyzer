<script setup lang="ts">
/**
 * The verdict banner at the top of a Measurements tab (the designs of 2026-12-16): the answer in
 * a sentence -- what the run found, or why it cannot be believed -- before any figure. Four tones,
 * each a pair from the kind palette so both themes work; the icon sits on a white chip, the title is
 * bold and the actions, if any, stack at the right. A `chip` slot replaces the icon box with a
 * verdict word of the caller's own (the potentiometer's Pass / Fail).
 */
export type MtTone = 'red' | 'amber' | 'green' | 'slate'

const props = defineProps<{
  tone: MtTone
  title: string
}>()
</script>

<template>
  <div
    class="mt-banner flex items-start gap-3 rounded-[10px] border px-3.5 py-3"
    :style="{
      backgroundColor: `var(--kind-${props.tone}-chip-bg)`,
      borderColor: `color-mix(in srgb, var(--kind-${props.tone}-chip-fg) 30%, transparent)`,
      color: `var(--kind-${props.tone}-chip-fg)`,
    }"
    :data-tone="props.tone"
    role="status"
  >
    <slot name="chip"></slot>
    <span v-if="!$slots.chip" class="mt-banner-icon flex h-[30px] w-[30px] flex-none items-center justify-center rounded-lg" style="background-color: var(--surface-panel)">
      <slot name="icon">
        <svg v-if="props.tone === 'green'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
        <svg v-else-if="props.tone === 'slate'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8v.01" />
        </svg>
        <svg v-else-if="props.tone === 'amber'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 17c3-1 4-8 9-8s6 7 9 8" />
        </svg>
        <svg v-else width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
        </svg>
      </slot>
    </span>
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <span class="text-[13.5px] font-semibold leading-snug">{{ props.title }}</span>
      <div class="text-[12.5px] leading-normal text-neutral-800 dark:text-neutral-200"><slot /></div>
    </div>
    <div v-if="$slots.actions" class="flex flex-none flex-col items-stretch gap-1.5"><slot name="actions" /></div>
  </div>
</template>
