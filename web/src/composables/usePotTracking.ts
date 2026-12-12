import { computed, shallowRef } from 'vue'
import {
  api,
  type PotTrackingStartRequest,
  type PotTrackingStatus,
  type PotTrackingStoredReference,
} from '../api/client'
import { responseRunToneByName, type RunTone } from '../measurements/runStatus'

/**
 * The potentiometer-tracking measurement's client-side state: one status, as the analyzer last
 * answered it, kept current by a long poll while the screen is open.
 *
 * <p><b>A long poll, not the socket.</b> This run goes on until it is stopped and every point
 * changes the curve, which is what the stream frames are for -- but every bit of their flag word is
 * taken, and the status already carries the whole binned curve, which is small (a bin per half
 * decibel). So the client asks, the analyzer holds the request until something changes, and the
 * client asks again: about five answers a second while the pot is turned, one every couple of
 * seconds while nothing is happening. The rules are the oscilloscope's (scope/recordPump.ts): one
 * request at a time, an answer with no news still counts as an answer, and a request is let go of
 * when the screen is left.</p>
 */

/** How long the analyzer may hold a poll -- PotTrackingEndpoints.MaxPollWaitMs. */
export const POT_POLL_WAIT_MS = 2000

const status = shallowRef<PotTrackingStatus | null>(null)
let stamp: number | null = null
let poller: AbortController | null = null

const running = computed(() => status.value?.running === true)
const tone = computed<RunTone>(() => (status.value ? responseRunToneByName(status.value.phase) : 'idle'))

/** The words beside the status dot -- and what each phase of a run that never ends is doing. */
const progressLabel = computed(() => {
  const s = status.value
  if (!s) return 'Idle'
  switch (s.phase) {
    case 'DeterminingRange':
      return 'Setting up · range, floor and reference'
    case 'Sweeping':
      return s.pointCount === 0 ? 'Tracking · turn the pot' : `Tracking · ${s.pointCount} records, ${s.validCount} on the curve`
    case 'Finished':
      return s.pointCount === 0 ? 'Finished · reference captured' : `Finished · ${s.pointCount} records, ${s.validCount} on the curve`
    case 'Cancelled':
      return 'Cancelled'
    case 'Failed':
      return 'Failed'
    default:
      return 'Idle'
  }
})

function apply(next: PotTrackingStatus) {
  status.value = next
}

async function pollLoop(controller: AbortController) {
  let failures = 0
  while (!controller.signal.aborted) {
    try {
      const answer = await api.pollPotTracking(stamp, POT_POLL_WAIT_MS, controller.signal)
      if (controller.signal.aborted) return
      if (answer) {
        stamp = answer.stamp
        apply(answer.status)
      }
      failures = 0
    } catch {
      if (controller.signal.aborted) return
      // A dropped connection or an analyzer restarting: back off, and start from a fresh stamp so
      // the next answer comes at once rather than waiting out the hold.
      failures++
      stamp = null
      await new Promise((resolve) => setTimeout(resolve, Math.min(5000, 250 * 2 ** failures)))
    }
  }
}

/** Starts the poll, or leaves the one going. Called when the screen opens. */
function startPolling() {
  if (poller) return
  poller = new AbortController()
  stamp = null
  void pollLoop(poller)
}

/** Lets go of the poll. Called when the screen is left. */
function stopPolling() {
  poller?.abort()
  poller = null
}

/** Reads the status at once, outside the poll -- after a start, a stop or an owner switch. */
async function refresh() {
  apply(await api.getPotTrackingStatus())
}

export function usePotTracking() {
  return {
    status,
    running,
    tone,
    progressLabel,
    startPolling,
    stopPolling,
    refresh,

    async start(req: PotTrackingStartRequest) {
      const started = await api.startPotTracking(req)
      await refresh()
      return started
    },

    /** Range, floor and reference with no tracking: what the Stored reference mode reads back. */
    async captureReference(req: PotTrackingStartRequest): Promise<PotTrackingStoredReference> {
      try {
        return await api.capturePotTrackingReference(req)
      } finally {
        await refresh().catch(() => undefined)
      }
    },

    async cancel() {
      apply(await api.cancelPotTracking())
    },

    async clear() {
      apply(await api.clearPotTracking())
    },

    /** Hands this runner the measurement now on screen -- see PotTrackingRunner.SwitchOwner. */
    async switchOwner(owner: string | null) {
      apply(await api.setPotTrackingOwner(owner))
    },
  }
}
