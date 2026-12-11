<script setup lang="ts">
/**
 * One results-drawer tab's body. Its only job is to be the component that renders the tab's slot,
 * so the panels in it inherit the tab's context (layout/drawerTabContext.ts) — the same arrangement
 * as RailItemHost for the icon rail.
 */
import { provide, toRef } from 'vue'
import { DRAWER_TAB_KEY } from '../layout/drawerTabContext'
import { PANEL_HOST_KEY } from '../composables/usePanelHost'

const props = defineProps<{
  tools: HTMLElement | null
  /** The window the tab is drawn in: the app's own, or its own panel window (composables/usePanelHost.ts). */
  host: Window
}>()

provide(PANEL_HOST_KEY, toRef(props, 'host'))

let claimed = false
provide(DRAWER_TAB_KEY, {
  tools: toRef(props, 'tools'),
  claim() {
    if (claimed) return false
    claimed = true
    return true
  },
  release() {
    claimed = false
  },
})
</script>

<template>
  <slot />
</template>
