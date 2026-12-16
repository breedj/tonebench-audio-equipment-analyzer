<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useAppTheme } from '../../composables/useAppTheme'

/**
 * A flowchart or diagram in the manual, drawn by Mermaid from a few lines of text.
 *
 * Mermaid is large, so it is imported on first use rather than at start-up: a reader who never opens
 * a page with a diagram never loads it. It draws into a scratch element on the document body, not
 * into this component, so a page inside the manual's closed `<dialog>` is measured correctly.
 *
 * The theme follows the app's: the diagram is drawn again when the theme changes. `chart` is a prop
 * and never slot text, because a Vue template reads `<` and `{{` in text and Mermaid uses both.
 * Every diagram needs a `label` — what it shows, in a sentence — for a reader who cannot see it.
 */
const props = defineProps<{ chart: string; label: string; caption?: string }>()

const { isDark } = useAppTheme()

const svg = ref('')
const failure = ref<string | null>(null)

let counter = 0
const idPrefix = `manual-diagram-${Math.random().toString(36).slice(2, 8)}`

// The colours are this app's own neutral and blue, as plain values: Mermaid builds its own
// stylesheet inside the SVG and cannot read this page's CSS variables.
const LIGHT = {
  background: 'transparent',
  primaryColor: '#eff6ff',
  primaryBorderColor: '#93c5fd',
  primaryTextColor: '#171717',
  secondaryColor: '#f5f5f5',
  tertiaryColor: '#ffffff',
  lineColor: '#737373',
  textColor: '#262626',
  noteBkgColor: '#fffbeb',
  noteTextColor: '#262626',
  noteBorderColor: '#d97706',
  edgeLabelBackground: '#ffffff',
  clusterBkg: '#fafafa',
  clusterBorder: '#d4d4d4',
}
const DARK = {
  background: 'transparent',
  primaryColor: '#172554',
  primaryBorderColor: '#3b82f6',
  primaryTextColor: '#f5f5f5',
  secondaryColor: '#262626',
  tertiaryColor: '#171717',
  lineColor: '#a3a3a3',
  textColor: '#d4d4d4',
  noteBkgColor: '#451a03',
  noteTextColor: '#f5f5f5',
  noteBorderColor: '#fbbf24',
  edgeLabelBackground: '#262626',
  clusterBkg: '#1f1f1f',
  clusterBorder: '#404040',
}

let drawing: Promise<void> = Promise.resolve()

async function draw() {
  try {
    const mermaid = (await import('mermaid')).default
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      themeVariables: { ...(isDark.value ? DARK : LIGHT), fontFamily: 'ui-sans-serif, system-ui, sans-serif', fontSize: '13px' },
      // Tighter than Mermaid's default: a manual page is read by scrolling, and a ten-node chart at
      // the default spacing is taller than the dialog.
      flowchart: { useMaxWidth: true, htmlLabels: true, curve: 'basis', nodeSpacing: 24, rankSpacing: 26, padding: 8 },
    })
    counter += 1
    const result = await mermaid.render(`${idPrefix}-${counter}`, props.chart)
    svg.value = result.svg
    failure.value = null
  } catch (e) {
    console.error('Manual diagram could not be drawn:', e)
    failure.value = e instanceof Error ? e.message : String(e)
  }
}

// Mermaid keeps one global configuration, so two diagrams drawing at once would race on it.
// Queued, each initialises and renders as a pair.
function queueDraw() {
  drawing = drawing.then(draw)
}

onMounted(queueDraw)
watch([isDark, () => props.chart], queueDraw)
</script>

<template>
  <figure class="manual-diagram" role="img" :aria-label="label">
    <div v-if="failure !== null" class="manual-diagram-failed">
      <p><strong>This diagram could not be drawn.</strong> {{ label }}</p>
      <pre>{{ chart }}</pre>
    </div>
    <!-- eslint-disable-next-line vue/no-v-html -- Mermaid's own output for a string this app's pages wrote. -->
    <div v-else-if="svg !== ''" v-html="svg"></div>
    <div v-else class="manual-diagram-loading">Drawing the diagram…</div>
    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
</template>
