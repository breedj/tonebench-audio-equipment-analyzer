<script setup lang="ts">
import { computed } from 'vue'
import 'katex/dist/katex.min.css'
import { renderTex } from '../manualTex'

/**
 * A formula in the manual, typeset by KaTeX.
 *
 * `tex` is a prop and never slot text: a Vue template reads `{{` as an interpolation and `<` as a
 * tag, and LaTeX is full of both. An attribute value is literal, so a formula is written exactly as
 * it would be in a paper. Use `display` for a formula on a line of its own, and leave it off for one
 * inside a sentence.
 *
 * A formula KaTeX cannot read falls back to its own source in a code box and logs the reason; the
 * test in manualMath.test.ts is what keeps that from ever shipping.
 */
const props = defineProps<{ tex: string; display?: boolean }>()

const rendered = computed(() => {
  try {
    return { html: renderTex(props.tex, props.display === true), error: null as string | null }
  } catch (e) {
    console.error('Manual formula could not be typeset:', props.tex, e)
    return { html: '', error: props.tex }
  }
})
</script>

<template>
  <component :is="display ? 'div' : 'span'" :class="display ? 'manual-math manual-math-block' : 'manual-math'">
    <code v-if="rendered.error !== null">{{ rendered.error }}</code>
    <!-- eslint-disable-next-line vue/no-v-html -- KaTeX output of a string this app's own pages wrote. -->
    <span v-else v-html="rendered.html"></span>
  </component>
</template>
