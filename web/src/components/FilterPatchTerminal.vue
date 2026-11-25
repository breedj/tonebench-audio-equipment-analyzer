<script setup lang="ts">
/**
 * The source and the sink: where the patch meets the signal.
 *
 * <p><b>They are nodes rather than chrome</b>, because the one thing a reader has to be able to say
 * is "this block is in the path" — and the only way to say that on a canvas is a wire that reaches
 * the output. A patch whose terminals were drawn as labels at the edges would leave the wires
 * ending in mid-air.</p>
 *
 * <p><b>Dragged by its own grip, as a block is</b> (asked for 2026-11-24). Only the grip arms the
 * drag, which is the rule the block cards and the rail’s panel headers already follow and which
 * matters more here than on either: a terminal is a wide target carrying the one handle a wire is
 * pulled from, so a press anywhere on it would move the node instead of starting a wire. A terminal
 * nobody has dragged is still <b>derived</b> from the blocks’ extent and follows them.</p>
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
  <div class="relative">
    <!-- Over the card's own top edge, where the block nodes put theirs, so the two read as the same
         affordance rather than as two kinds of node. -->
    <div
      class="patch-grip absolute -top-2 left-1/2 z-10 h-4 w-12 -translate-x-1/2 cursor-grab rounded-full border border-neutral-300 dark:border-neutral-600"
      :style="{ background: 'var(--surface-control)' }"
      :title="`Drag to move ${props.data.label}`"
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 8" class="h-full w-full opacity-60">
        <g fill="currentColor">
          <circle cx="8" cy="4" r="1" />
          <circle cx="12" cy="4" r="1" />
          <circle cx="16" cy="4" r="1" />
        </g>
      </svg>
    </div>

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
        <!-- Two lines, as the design has it: what this end IS, and what is on the other side of
             it. The note was a tooltip and nothing else, which is the one place a reader does not
             look -- the terminals are the only thing on the canvas that is not a filter, so what
             they are is worth the second line. -->
        <span class="flex min-w-0 flex-col leading-tight">
          <span class="truncate font-semibold">{{ props.data.label }}</span>
          <span class="truncate text-[10.5px] font-normal text-neutral-500 dark:text-neutral-400">
            {{ props.data.note }}
          </span>
        </span>
      </div>
    </div>
  </div>
</template>
