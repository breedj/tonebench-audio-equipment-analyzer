<script setup lang="ts">
/**
 * A screenshot of the real app, in the light theme.
 *
 * <p>The manual's other figure components draw ({@link ManualChart}, the wiring diagrams); this one
 * shows something the app really rendered. A filter block card is a dozen controls whose
 * arrangement is most of what a reader needs, and a screen of the app is more than anyone could
 * draw by hand and keep in step with the code.</p>
 *
 * <p><b>Light only.</b> Every screenshot is the light theme, whatever theme the reader is in. The
 * dark theme is shown once, as an example image in the user-interface page, and nowhere else. An
 * image does not follow the theme, so a pair of them per shot would have doubled the folder for a
 * difference that is only the colours.</p>
 *
 * <p><b>The picture is wider than the page is.</b> New captures are at least 1024 px wide, so that
 * the larger view, opened with the expand button every figure in the manual has, is sharp. The page
 * shows it at the width of the column; `useFigureExpand.ts` does the expanding, so this component
 * has nothing to do with it.</p>
 *
 * <p><b>The size is given</b> (`width` and `height`, the file's own), so the page does not reflow
 * as the picture loads. `manualShot.test.ts` checks both against the file's header. A shot with no
 * `width` is one of the nine filter-card captures from before this rule, all 412 px wide.</p>
 */
const props = withDefaults(
  defineProps<{
    /** The file stem, e.g. `ui-overview` for `images/ui-overview.png`. */
    shot: string
    /** What the picture shows, for a reader who cannot see it. */
    alt: string
    /** The capture's own height in pixels. */
    height: number
    /** The capture's own width in pixels. Left out only for the nine 412 px filter-card shots. */
    width?: number
    caption?: string
  }>(),
  { width: 412, caption: undefined },
)

// Eager, so a name the folder does not hold is a build failure and not a broken image at run time.
const files = import.meta.glob('../images/*.png', { eager: true, import: 'default' }) as Record<string, string>

const src = files[`../images/${props.shot}.png`]
</script>

<template>
  <figure class="manual-figure manual-shot">
    <img :src="src" :alt="alt" :width="width" :height="height" loading="lazy" />
    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
</template>

<style>
/* Shown at its own size where the column allows, and scaled down to the column where it does not.
   The 412 px filter cards are narrower than the column and stay as they are. */
.manual-shot img {
  max-width: 100%;
  height: auto;
}
</style>
