import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/**
 * A media query as a reactive boolean, for the few layout decisions that live in a template's
 * logic rather than in a Tailwind class — a stored preference that should only apply above some
 * width, say. `false` until mounted (and in a test environment with no `matchMedia`), so a first
 * render never claims a width it has not measured.
 */
export function useMediaQuery(query: string): Ref<boolean> {
  const matches = ref(false)
  let list: MediaQueryList | null = null
  const update = () => {
    matches.value = list?.matches ?? false
  }
  onMounted(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    list = window.matchMedia(query)
    update()
    list.addEventListener('change', update)
  })
  onBeforeUnmount(() => {
    list?.removeEventListener('change', update)
    list = null
  })
  return matches
}

/**
 * The width below which the measurement sidebar folds to its icon rail whatever its pin says
 * (hover still floats the full menu over the page). A minimum: the stored pin is left untouched,
 * so widening the window restores what the user last chose. Until 2026-12-09 three more widths
 * folded the two fixed rails of `MeasurementLayout`; the icon rail has nothing to fold.
 */
export const SIDEBAR_PIN_MIN_WIDTH_PX = 1440
