<script setup lang="ts">
/**
 * Draws a section of one panel inside another rail item's host: the item's context is provided to
 * the slot (so a CollapsibleSection there claims that item's pin and close button), and the slot is
 * teleported into the host's `[data-rail-portal]` target. See layout/railItemContext.ts,
 * RAIL_ITEM_REGISTRY_KEY, for why a panel would need this.
 *
 * <p>Outside an icon-rail frame, or for an item the screen does not offer, it renders the slot where
 * it stands, as if it were not there.</p>
 *
 * <p>`defer`: the target is in a host the frame may mount after the one this panel is in, and a
 * deferred teleport resolves its target once the whole render has mounted.</p>
 */
import { inject, provide } from 'vue'
import { RAIL_ITEM_KEY, RAIL_ITEM_REGISTRY_KEY } from '../layout/railItemContext'

const props = defineProps<{ item: string }>()

const context = inject(RAIL_ITEM_REGISTRY_KEY, null)?.contextFor(props.item) ?? null
if (context) provide(RAIL_ITEM_KEY, context)
</script>

<template>
  <Teleport defer :to="`[data-rail-portal='${props.item}']`" :disabled="!context">
    <slot />
  </Teleport>
</template>
