<script setup lang="ts">
import { computed } from 'vue'
import { useAppTheme } from '../../composables/useAppTheme'

/**
 * A screenshot of a control, shown in the theme the reader is in.
 *
 * <p>The manual's other figure component is {@link ManualChart}, which draws; this one shows
 * something the app really rendered. It exists because a filter block card is a dozen controls
 * whose arrangement is most of what a reader needs — a drawn approximation of one would have to be
 * kept in step with the real card by hand, and nothing would say when it had drifted.</p>
 *
 * <p><b>Both themes are captured and the right one is chosen here, rather than by a
 * `prefers-color-scheme` media query.</b> The app's theme is a class on `&lt;html&gt;` set by
 * {@link useAppTheme} — Auto follows the OS, but Light and Dark pin it — so a media query would
 * show a dark screenshot to a reader who had deliberately chosen the light theme, on a page where
 * every other figure follows the choice.</p>
 *
 * <p><b>Both files are in the bundle either way</b>, which is what makes the switch free: the glob
 * is eager, so Vite emits all eighteen as assets whichever one is displayed. They are palette
 * PNGs of a flat-colour UI, ~20 kB each.</p>
 *
 * <p><b>The height is given rather than left to the image</b>, so the page does not reflow as the
 * shot loads and so switching theme cannot move the text under it — the light and dark captures of
 * one card are the same size, and the attribute says so.</p>
 */
const props = defineProps<{
  /** The file stem, e.g. `filter-lowpass` for `filter-lowpass-{light,dark}.png`. */
  shot: string
  /** What the picture shows, for a reader who cannot see it. */
  alt: string
  /** The capture's own height in CSS pixels; its width is always {@link SHOT_WIDTH}. */
  height: number
  caption?: string
}>()

/** Every capture is cropped to this width, so one rule sizes them all. */
const SHOT_WIDTH = 412

// Eager, because the switch has to be instant and both files ship regardless. Vite rewrites each
// key's value to the emitted asset URL at build time, so this cannot reference a file that is not
// there -- a missing one is a build failure rather than a broken image at run time.
const files = import.meta.glob('../images/*.png', { eager: true, import: 'default' }) as Record<string, string>

const { isDark } = useAppTheme()

const src = computed(() => files[`../images/${props.shot}-${isDark.value ? 'dark' : 'light'}.png`])
</script>

<template>
  <figure class="manual-figure">
    <img :src="src" :alt="alt" :width="SHOT_WIDTH" :height="height" />
    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
</template>
