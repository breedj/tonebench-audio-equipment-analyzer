import { ref } from 'vue'
import type { FitRunChoice } from '../response/fitRun'

/**
 * The pole-zero fit's run choice, shared by every chart and panel that reads it — module level, so
 * whichever complex projection is mounted, the panels beside it and a report all agree.
 *
 * Deliberately not persisted: a result id means nothing in another project file, and the ids are
 * recycled, so a stored choice could quietly pin a run nobody picked. `null` is Automatic.
 */
const choice = ref<FitRunChoice>(null)

export function useFitRun() {
  return { choice }
}
