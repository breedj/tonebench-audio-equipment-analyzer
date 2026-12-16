<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'

/**
 * The larger view of a manual figure: a screenshot, a chart, a hand-drawn schematic or a flowchart.
 *
 * <p>It shows a COPY of the figure's own markup. That is what lets one viewer serve every kind of
 * figure without each of them knowing about it: a screenshot is an `img`, a chart or a wiring
 * diagram is inline SVG, a flowchart is Mermaid's SVG, and all of them are a `figure` whose styling
 * is plain CSS keyed on classes, which a copy keeps. A drawing is vector, so it is simply drawn at
 * the viewer's width and stays sharp. A screenshot has two sizes, the one that fits the window and
 * its own pixels, and the button beside the title swaps them.</p>
 *
 * <p>It is a second native `dialog` shown over the manual's. Escape closes the top-most modal
 * dialog only, so one press closes the viewer and leaves the manual open underneath.</p>
 */
const props = defineProps<{
  open: boolean
  /** The figure's own HTML, with the expand machinery's attributes already removed. */
  html: string
  /** What the figure shows, for the dialog's accessible name. */
  label: string
  /** Whether the figure holds a picture that has a real size of its own, as a screenshot does. */
  isImage: boolean
}>()

const emit = defineEmits<{ close: [] }>()

const dialogRef = ref<HTMLDialogElement | null>(null)
const bodyRef = ref<HTMLElement | null>(null)
const actualSize = ref(false)

/**
 * A drawing is vector, so it can be drawn as large as the window allows — but a narrow one, a
 * flowchart a few boxes wide, would then be drawn at a width where its boxes are the size of the
 * screen. So each drawing is shown at twice the size it was designed at, and no wider than the
 * viewer. A chart designed for a column comes out twice as readable; a small flowchart stays small.
 */
function sizeDrawings() {
  const body = bodyRef.value
  if (!body) return
  for (const svg of body.querySelectorAll<SVGSVGElement>('figure svg')) {
    const viewBox = svg.viewBox.baseVal
    if (!viewBox || viewBox.width === 0) continue
    svg.style.setProperty('width', Math.min(viewBox.width * 2, body.clientWidth - 32) + 'px', 'important')
    svg.style.setProperty('max-width', 'none', 'important')
  }
}

watch(
  () => props.open,
  (isOpen) => {
    const dialog = dialogRef.value
    if (!dialog) return
    if (isOpen && !dialog.open) {
      actualSize.value = false
      dialog.showModal()
      void nextTick(sizeDrawings)
    } else if (!isOpen && dialog.open) {
      dialog.close()
    }
  },
)
</script>

<template>
  <dialog
    ref="dialogRef"
    class="manual-viewer"
    :aria-label="label || 'Figure'"
    @close="emit('close')"
    @click.self="emit('close')"
  >
    <div class="manual-viewer-bar">
      <span class="manual-viewer-title">{{ label }}</span>
      <button
        v-if="isImage"
        type="button"
        class="manual-viewer-button"
        :aria-pressed="actualSize"
        @click="actualSize = !actualSize"
      >
        {{ actualSize ? 'Fit to window' : 'Actual size' }}
      </button>
      <button type="button" class="manual-viewer-button" aria-label="Close the larger view" @click="emit('close')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
    <!-- eslint-disable-next-line vue/no-v-html -- A copy of a figure this app's own pages drew. -->
    <div ref="bodyRef" class="manual-prose manual-viewer-body" :class="{ 'manual-viewer-actual': actualSize }" v-html="html"></div>
  </dialog>
</template>
