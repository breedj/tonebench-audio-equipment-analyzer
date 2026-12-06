import { computed, ref, watch } from 'vue'
import { readStoredPreference, writeStoredPreference } from '../browserStorage'
import { DEFAULT_SLICE_ZETAS } from '../response/surfaceDesign'

/**
 * Which damping rays the |H(s)| Slice view draws: the design's four (ζ 0, 0.26, 0.5, 0.707), each a
 * chip that turns its curve on and off, plus any ζ added with the "+ add" chip.
 *
 * <p>A viewer preference, kept in `localStorage` like the cursor readout's mode rather than with a
 * measurement: which rays somebody likes to look along does not change what a measurement is, and a
 * project file sent elsewhere should not carry it. Module-level, so the chart keeps its chips across a
 * measurement switch, which remounts it.</p>
 */

const ADDED_KEY = 'tonebench.surfaceSlices.added'
const HIDDEN_KEY = 'tonebench.surfaceSlices.hidden'

/** At most this many added rays — past it the plot is a fan nobody can tell apart. */
export const MAX_ADDED_SLICES = 4

function readNumbers(key: string): number[] {
  try {
    const parsed: unknown = JSON.parse(readStoredPreference(key) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((v): v is number => typeof v === 'number' && v >= 0 && v <= 1) : []
  } catch {
    return []
  }
}

const added = ref<number[]>(readNumbers(ADDED_KEY).filter((z) => !DEFAULT_SLICE_ZETAS.includes(z)).slice(0, MAX_ADDED_SLICES))
const hidden = ref<number[]>(readNumbers(HIDDEN_KEY))

watch(added, (value) => writeStoredPreference(ADDED_KEY, JSON.stringify(value)), { deep: true })
watch(hidden, (value) => writeStoredPreference(HIDDEN_KEY, JSON.stringify(value)), { deep: true })

export function useSurfaceSlices() {
  /** Every chip, the design's four first and then the added ones in the order they were added. */
  const all = computed(() => [...DEFAULT_SLICE_ZETAS, ...added.value])
  /** The rays drawn, in chip order. */
  const shown = computed(() => all.value.filter((z) => !hidden.value.includes(z)))

  function toggle(zeta: number) {
    hidden.value = hidden.value.includes(zeta) ? hidden.value.filter((z) => z !== zeta) : [...hidden.value, zeta]
  }

  /** Adds a ray and shows it; one already among the chips is shown rather than added twice. */
  function add(zeta: number): boolean {
    if (all.value.includes(zeta)) {
      hidden.value = hidden.value.filter((z) => z !== zeta)
      return true
    }
    if (added.value.length >= MAX_ADDED_SLICES) return false
    added.value = [...added.value, zeta]
    hidden.value = hidden.value.filter((z) => z !== zeta)
    return true
  }

  /** Only an added ray can be removed; the design's four are turned off instead. */
  function remove(zeta: number) {
    added.value = added.value.filter((z) => z !== zeta)
    hidden.value = hidden.value.filter((z) => z !== zeta)
  }

  return { all, shown, added, hidden, toggle, add, remove }
}
