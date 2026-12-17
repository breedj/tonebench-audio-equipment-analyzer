import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

/**
 * The "On this page" list at the top of a manual page, built from the page's own headings.
 *
 * <p>Read from the DOM by the dialog, not declared per page, for the reason figures are expanded that
 * way: seventy pages, nearly all of them lazy, and a list written beside each page's headings is a
 * list that goes stale the first time someone renames one. The page bodies are loaded on demand and
 * a section can come and go with a `v-if`, so a <b>MutationObserver</b> rebuilds the list rather than
 * reading it once.</p>
 *
 * <p>Only `h2` headings are listed. The `h3` ones are the detail inside a section, and listing them
 * turns a six-line list into a thirty-line one that is no easier to scan than the page.</p>
 */

export interface OutlineEntry {
  id: string
  text: string
}

/** Fewer entries than this and a list costs more room than the page it indexes saves. */
export const MIN_OUTLINE_ENTRIES = 3

const ID_PREFIX = 'manual-sec-'

/** A heading's text as an id fragment: lower case, words joined by hyphens, nothing else. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Gives each heading an id that no other heading on the page has.
 *
 * <p>A heading that already carries an id keeps it, so an anchor a page wrote itself still works.
 * The rest get the slug of their text, and a repeated heading (two "Words used" on one page) takes a
 * numeric suffix. An empty slug, a heading made only of a symbol, falls back to its position.</p>
 */
export function assignIds(headings: ReadonlyArray<{ text: string; id: string }>): OutlineEntry[] {
  const taken = new Set(headings.map((h) => h.id).filter((id) => id !== ''))
  const out: OutlineEntry[] = []
  headings.forEach((heading, index) => {
    const text = heading.text.replace(/\s+/g, ' ').trim()
    if (text === '') return
    let id = heading.id
    if (id === '') {
      const base = ID_PREFIX + (slugify(text) || String(index + 1))
      id = base
      for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
      taken.add(id)
    }
    out.push({ id, text })
  })
  return out
}

export function useOnThisPage(container: Ref<HTMLElement | null>) {
  const entries = ref<OutlineEntry[]>([])
  /**
   * Where the list is drawn: an empty element this puts straight after the page's title, so the
   * list reads as part of the page rather than as something above it. The dialog teleports the list
   * into it. A page with no title gets it first in the body.
   */
  const slot = ref<HTMLElement | null>(null)

  let observer: MutationObserver | null = null
  let frame = 0

  function rebuild() {
    frame = 0
    const root = container.value
    if (!root) {
      entries.value = []
      return
    }
    if (!slot.value || !root.contains(slot.value)) {
      slot.value = root.ownerDocument.createElement('div')
      slot.value.className = 'manual-outline-slot'
    }
    // Re-seated on every pass, not placed once: a page is loaded on demand, so the first pass can run
    // before its title exists and the slot would stay at the top of the body for good.
    const title = root.querySelector('h1')
    if (title) {
      if (slot.value.previousElementSibling !== title) title.insertAdjacentElement('afterend', slot.value)
    } else if (root.firstElementChild !== slot.value) {
      root.prepend(slot.value)
    }
    const headings = [...root.querySelectorAll<HTMLElement>('h2')]
    const named = assignIds(headings.map((h) => ({ text: h.textContent ?? '', id: h.id })))
    // Write the ids back. Only where one is missing, so this does not retrigger the observer
    // on every pass.
    let n = 0
    for (const h of headings) {
      if ((h.textContent ?? '').trim() === '') continue
      const wanted = named[n++]
      if (wanted && h.id !== wanted.id) h.id = wanted.id
    }
    const next = named
    const prev = entries.value
    if (prev.length === next.length && prev.every((e, i) => e.id === next[i]!.id && e.text === next[i]!.text)) return
    entries.value = next
  }

  function schedule() {
    if (frame) return
    frame = requestAnimationFrame(rebuild)
  }

  // The container comes and goes (the contents page has none), so it is watched rather than read
  // once at mount. Post-flush, so the element is in the document when it is observed.
  watch(
    container,
    (root) => {
      observer?.disconnect()
      observer = null
      if (!root) {
        entries.value = []
        slot.value = null
        return
      }
      observer = new MutationObserver(schedule)
      observer.observe(root, { childList: true, subtree: true, characterData: true })
      schedule()
    },
    { flush: 'post', immediate: true },
  )

  /** Rebuilds now and from scratch, for a navigation: the old page's list must not linger. */
  function reset() {
    entries.value = []
    schedule()
  }

  function go(id: string) {
    const target = container.value?.querySelector<HTMLElement>(`[id="${id}"]`)
    if (!target) return
    const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
  }

  onBeforeUnmount(() => {
    observer?.disconnect()
    observer = null
    if (frame) cancelAnimationFrame(frame)
  })

  return { entries, slot, reset, go }
}
