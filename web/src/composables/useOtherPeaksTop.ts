import { ref } from 'vue'

/** How many peaks a new Other peaks tab lists. */
export const DEFAULT_OTHER_PEAKS_TOP = 10

/**
 * How many of the strongest other peaks the tab lists -- the toolbar's "Show top" box, read by both
 * channels' cards. A module-level ref so the toolbar and the cards share it; deliberately not saved
 * with the measurement, as it never was: it is how much of a list to look at, not what was measured.
 */
const top = ref(DEFAULT_OTHER_PEAKS_TOP)

export function useOtherPeaksTop() {
  return { top }
}
