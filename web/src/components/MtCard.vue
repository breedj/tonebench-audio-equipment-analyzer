<script setup lang="ts">
/**
 * A Measurements-tab card (the designs of 2026-12-16): a hairline box with its accent down the left
 * edge, a 36 px header -- icon chip, title, a grey subtitle, optional header actions -- and a body.
 * Every drawer tab designed that day draws through this, so the six cannot drift about what a card
 * is. The accent is a *hue name* from the kind palette, never a literal colour, so both themes work.
 */
export type MtHue = 'blue' | 'violet' | 'pink' | 'orange' | 'cyan' | 'red' | 'indigo' | 'teal' | 'amber' | 'green' | 'slate'

const props = withDefaults(
  defineProps<{
    hue: MtHue
    title?: string
    sub?: string
    /** Draws the card in the greyed state a run that is not valid keeps its readings in. */
    muted?: boolean
  }>(),
  { title: undefined, sub: undefined, muted: false },
)
</script>

<template>
  <section
    class="mt-card border border-neutral-200 dark:border-neutral-800"
    :class="{ 'opacity-60': props.muted }"
    :style="{ '--mt-accent': `var(--kind-${props.hue}-chip-fg)`, '--mt-tint': `var(--kind-${props.hue}-chip-bg)` }"
  >
    <header v-if="props.title || $slots.header" class="mt-card-head border-b border-neutral-100 dark:border-neutral-800">
      <span v-if="$slots.icon" class="mt-card-icon"><slot name="icon" /></span>
      <slot name="header">
        <h3>{{ props.title }}</h3>
        <span v-if="props.sub" class="mt-card-sub text-neutral-400">{{ props.sub }}</span>
      </slot>
      <span v-if="$slots.actions" class="ml-auto flex items-center gap-1.5"><slot name="actions" /></span>
    </header>
    <div class="mt-card-body"><slot /></div>
  </section>
</template>

<style scoped>
.mt-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  overflow: hidden;
  border-radius: 10px;
  box-shadow: inset 4px 0 0 var(--mt-accent);
}
.mt-card-head {
  display: flex;
  min-height: 36px;
  align-items: center;
  gap: 8px;
  padding: 0 12px 0 16px;
}
.mt-card-head h3 {
  margin: 0;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
}
.mt-card-icon {
  display: flex;
  height: 22px;
  width: 22px;
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background-color: var(--mt-tint);
  color: var(--mt-accent);
}
.mt-card-sub {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px;
}
.mt-card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  padding: 10px 12px 12px 16px;
}
</style>
