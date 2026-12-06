<script setup lang="ts">
/**
 * A chart's side column folded away: a slim strip with the one button that brings it back and the
 * column's name written up it, so a folded column still says what it holds. Beside the plot it is a
 * full-height strip; where the column sits under the plot (a narrow card) it is a single row.
 */
const props = defineProps<{
  label: string
  /** Beside the plot (a vertical strip) or under it (a row). */
  beside: boolean
}>()

const emit = defineEmits<{ expand: [] }>()
</script>

<template>
  <button
    type="button"
    class="group flex items-center gap-2 text-neutral-500 hover:bg-neutral-50 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800/60 dark:hover:text-neutral-100"
    :class="props.beside ? 'h-full w-8 flex-col py-3' : 'h-8 w-full px-3'"
    :aria-label="`Show the ${props.label.toLowerCase()} column`"
    :title="`Show the ${props.label.toLowerCase()} column again.`"
    @click="emit('expand')"
  >
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path :d="props.beside ? 'm15 6-6 6 6 6' : 'm6 9 6 6 6-6'" />
    </svg>
    <span
      class="text-[11px] font-semibold uppercase tracking-[0.06em]"
      :class="props.beside ? '[writing-mode:vertical-rl]' : ''"
    >
      {{ props.label }}
    </span>
  </button>
</template>
