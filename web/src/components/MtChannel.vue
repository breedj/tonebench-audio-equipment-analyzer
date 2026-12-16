<script setup lang="ts">
/** The L / R badge the Measurements tabs use: blue left, orange right -- this app's two inputs everywhere. */
const props = defineProps<{ channel: 'left' | 'right' }>()
</script>

<template>
  <span
    class="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded px-1.5 text-[10.5px] font-bold text-white"
    :class="props.channel === 'right' ? 'bg-orange-600' : 'bg-blue-600'"
    :title="props.channel === 'right' ? 'Right input' : 'Left input'"
  >{{ props.channel === 'right' ? 'R' : 'L' }}</span>
</template>
