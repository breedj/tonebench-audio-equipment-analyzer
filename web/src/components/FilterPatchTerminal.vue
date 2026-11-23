<script setup lang="ts">
/**
 * The source and the sink: where the patch meets the signal.
 *
 * <p><b>They are nodes rather than chrome</b>, because the one thing a reader has to be able to say
 * is "this block is in the path" — and the only way to say that on a canvas is a wire that reaches
 * the output. A patch whose terminals were drawn as labels at the edges would leave the wires
 * ending in mid-air.</p>
 *
 * <p><b>The source carries only an output and the sink only an input</b>, which refuses three things
 * structurally rather than by a rule: nothing can be wired <em>into</em> the source, nothing can be
 * dragged <em>out of</em> the sink, and the one wire that joins them — source straight to sink, the
 * dry half of a blend — is allowed because it runs the right way. That is cheaper and clearer than
 * a validation that has to explain itself.</p>
 */
import { Handle, Position } from '@vue-flow/core'

const props = defineProps<{
  data: {
    kind: 'source' | 'sink'
    /** What this end of the patch is, in this position's own words. */
    label: string
    note: string
  }
}>()
</script>

<template>
  <div
    class="rounded-xl border px-3 py-2 text-[12px]"
    :class="
      props.data.kind === 'source'
        ? 'border-[var(--kind-violet-chip-fg)]'
        : 'border-[var(--kind-teal-chip-fg)]'
    "
    :style="{ background: 'var(--surface-panel)', width: '164px' }"
    :title="props.data.note"
  >
    <Handle
      v-if="props.data.kind === 'sink'"
      type="target"
      :position="Position.Left"
      title="The patch's output — wires arriving here are summed"
    />
    <Handle
      v-if="props.data.kind === 'source'"
      type="source"
      :position="Position.Right"
      title="The patch's input — drag to a block"
    />

    <div class="flex items-center gap-2">
      <span
        class="flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
        :style="{
          background:
            props.data.kind === 'source' ? 'var(--kind-violet-chip-bg)' : 'var(--kind-teal-chip-bg)',
          color:
            props.data.kind === 'source' ? 'var(--kind-violet-chip-fg)' : 'var(--kind-teal-chip-fg)',
        }"
        aria-hidden="true"
      >
        <svg viewBox="0 0 16 16" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.6">
          <template v-if="props.data.kind === 'source'">
            <path d="M3 8h7" stroke-linecap="round" />
            <path d="M8 5l3 3-3 3" stroke-linecap="round" stroke-linejoin="round" />
          </template>
          <template v-else>
            <path d="M6 8h7" stroke-linecap="round" />
            <path d="M10 5l3 3-3 3" stroke-linecap="round" stroke-linejoin="round" />
          </template>
        </svg>
      </span>
      <span class="min-w-0 truncate font-semibold">{{ props.data.label }}</span>
    </div>
  </div>
</template>
