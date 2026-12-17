<script setup lang="ts">
/**
 * One wiring picture on a plate, in its section's tinted well -- the figure of a connection card
 * and of the button that opens the picker.
 *
 * <p>The shapes come from `wiring/thumbs.ts`; this only draws them. The plate is white in both
 * themes (a diagram on paper) and the well is the section's own tint, the same pairing the
 * Stimulus picker's figures use, so a card and the button that chose it are plainly the same thing.</p>
 */
import { computed } from 'vue'
import { sectionWellStyle } from '../panels/pickerSections'
import { SECTION_TINTS, connectionSection, type ConnectionChoice } from '../wiring/connectionPicker'
import { THUMB_VIEWBOX, thumbShapes } from '../wiring/thumbs'

const props = withDefaults(
  defineProps<{
    choice: ConnectionChoice
    /** `card` is the picker's 112 × 76 well; `button` the 52 × 32 one a control gets. */
    size?: 'card' | 'button'
  }>(),
  { size: 'card' },
)

const section = computed(() => connectionSection(props.choice))
const shapes = computed(() => thumbShapes(props.choice, SECTION_TINTS[section.value.id as keyof typeof SECTION_TINTS]))
const style = computed(() => ({ backgroundColor: sectionWellStyle(section.value.tone).backgroundColor }))
</script>

<template>
  <span
    class="flex shrink-0 items-center justify-center"
    :class="props.size === 'card' ? 'h-[76px] w-[112px] rounded-[10px]' : 'h-8 w-[52px] rounded-md'"
    :style="style"
    aria-hidden="true"
  >
    <span class="rounded-md bg-white" :class="props.size === 'card' ? 'px-[3px] pb-px pt-[3px]' : 'px-px pb-0 pt-px'">
      <svg
        :viewBox="THUMB_VIEWBOX"
        :width="props.size === 'card' ? 96 : 46"
        :height="props.size === 'card' ? 63 : 30"
        class="block"
      >
        <component :is="shape.tag" v-for="(shape, i) in shapes" :key="i" v-bind="shape.attrs">{{ shape.text }}</component>
      </svg>
    </span>
  </span>
</template>
