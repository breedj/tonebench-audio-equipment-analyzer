import { nextTick, ref, type Ref } from 'vue'

/**
 * Copy text to the clipboard, falling back to a box the reader copies from themselves.
 *
 * <p>The Harmonics and Other peaks tabs' Copy. The in-app Browser pane refuses clipboard writes,
 * so on a refusal the text is put in a textarea and selected, and the button says so -- never a
 * success that did not happen (the impulse screen's Acoustics tab does the same).</p>
 *
 * <p>Pass the template ref of the box, show the box while <code>state</code> is
 * <code>'manual'</code>, and give it <code>manualText</code> as its value. The ref is the caller's,
 * so the template's <code>ref="…"</code> binds a variable its own script declares.</p>
 */
export function useCopyText(textarea: Ref<HTMLTextAreaElement | null>) {
  const state = ref<'copied' | 'manual' | null>(null)
  const manualText = ref('')
  let timer: ReturnType<typeof setTimeout> | null = null

  async function copy(text: string) {
    if (timer) clearTimeout(timer)
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard')
      await navigator.clipboard.writeText(text)
      state.value = 'copied'
      timer = setTimeout(() => {
        if (state.value === 'copied') state.value = null
      }, 2500)
    } catch {
      manualText.value = text
      state.value = 'manual'
      await nextTick()
      textarea.value?.focus()
      textarea.value?.select()
    }
  }

  return { state, manualText, copy }
}
