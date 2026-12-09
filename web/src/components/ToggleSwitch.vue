<script setup lang="ts">
/**
 * An on/off switch: the narrow-design frame's replacement for a checkbox (HANDOVER.md §2.3 — 28 × 16
 * track, 12 px knob, blue when on, grey when off, `role="switch"`).
 *
 * <p>A <b>button</b> with <code>role="switch"</code> and <code>aria-checked</code> rather than a
 * restyled checkbox, so a screen reader announces "on/off" instead of "checked", and the whole row
 * is the hit target. The label is the default slot; an optional hint sits at the right end of the
 * row in grey, the View menu's "below" and "H2…H10".</p>
 */
const model = defineModel<boolean>({ required: true })

defineProps<{
  /** Grey text at the right end of the row. */
  hint?: string
  disabled?: boolean
  title?: string
}>()
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="model"
    :disabled="disabled"
    :title="title"
    class="flex h-[30px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] text-neutral-900 hover:bg-neutral-100 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-100 dark:hover:bg-neutral-800"
    @click="model = !model"
  >
    <span
      class="relative h-4 w-7 shrink-0 rounded-full transition-colors"
      :class="model ? 'bg-blue-600' : 'bg-slate-300 dark:bg-neutral-600'"
      aria-hidden="true"
    >
      <span
        class="absolute top-0.5 h-3 w-3 rounded-full bg-white transition-[left]"
        :class="model ? 'left-[14px]' : 'left-0.5'"
      ></span>
    </span>
    <span class="min-w-0 flex-1 truncate"><slot /></span>
    <span v-if="hint" class="max-w-[45%] shrink-0 truncate text-[11px] text-neutral-400 dark:text-neutral-500">{{ hint }}</span>
  </button>
</template>
