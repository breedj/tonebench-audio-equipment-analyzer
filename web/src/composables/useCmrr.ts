import { computed, shallowRef } from 'vue'
import { api, type CmrrStartRequest, type CmrrStatus } from '../api/client'
import { responseRunToneByName, type RunTone } from '../measurements/runStatus'

/**
 * The CMRR measurement's client-side state: one status as the analyzer last answered it, kept
 * current by a long poll on a change stamp while the screen is open. The whole status each time --
 * a run's curves are a few dozen numbers -- so nothing is merged.
 */

/** How long the analyzer may hold a poll -- CmrrEndpoints.MaxPollWaitMs. */
export const CMRR_POLL_WAIT_MS = 2000

/** What the run waits for between its passes: the re-cabling, IEC 60268-3's method. */
export const CMRR_RECABLE_INSTRUCTION =
  'Tie the DUT’s hot and cold inputs together and drive both from OUT+; leave the shield and ground as they were. Then press Continue.'

const status = shallowRef<CmrrStatus | null>(null)
let stamp: number | null = null
let poller: AbortController | null = null

const running = computed(() => status.value?.running === true)
const waiting = computed(() => status.value?.phase === 'WaitingForLoadChange')
const tone = computed<RunTone>(() => (status.value ? responseRunToneByName(status.value.phase) : 'idle'))

/** What the user is asked to do while the run waits, or null. */
const waitingFor = computed(() => (status.value?.phase === 'WaitingForLoadChange' ? CMRR_RECABLE_INSTRUCTION : null))

/** The words beside the status dot. */
const progressLabel = computed(() => {
  const s = status.value
  if (!s) return 'Idle'
  const pass = s.stage === 'Differential' ? 'Differential' : 'Common mode'
  switch (s.phase) {
    case 'DeterminingRange':
      return `${pass} · input range`
    case 'Sweeping':
      return `${pass} · point ${Math.min(s.pointsMeasured + 1, s.pointCount)} of ${s.pointCount}`
    case 'WaitingForLoadChange':
      return 'Waiting · tie hot and cold together'
    case 'Finished':
      return 'Finished'
    case 'Cancelled':
      return 'Cancelled'
    case 'Failed':
      return 'Failed'
    default:
      return 'Idle'
  }
})

/**
 * How far the run is, 0..1. The counts are cumulative over both passes -- `pointCount` is the two
 * passes' points together, as crosstalk's Both is -- so the differential pass is the first half on
 * its own, and the bar sits at one half through the pause.
 */
const fraction = computed(() => {
  const s = status.value
  if (!s) return null
  if (s.phase === 'Finished') return 1
  if (s.phase === 'Idle' || s.phase === 'Cancelled' || s.phase === 'Failed') return null
  return s.pointCount > 0 ? s.pointsMeasured / s.pointCount : 0
})

async function pollLoop(controller: AbortController) {
  let failures = 0
  while (!controller.signal.aborted) {
    try {
      const answer = await api.pollCmrr(stamp, CMRR_POLL_WAIT_MS, controller.signal)
      if (controller.signal.aborted) return
      if (answer) {
        status.value = answer.status
        stamp = answer.stamp
      }
      failures = 0
    } catch {
      if (controller.signal.aborted) return
      failures++
      stamp = null
      await new Promise((resolve) => setTimeout(resolve, Math.min(5000, 250 * 2 ** failures)))
    }
  }
}

function startPolling() {
  if (poller) return
  poller = new AbortController()
  stamp = null
  void pollLoop(poller)
}

function stopPolling() {
  poller?.abort()
  poller = null
}

async function refresh() {
  status.value = await api.getCmrrStatus()
}

export function useCmrr() {
  return {
    status,
    running,
    waiting,
    waitingFor,
    tone,
    progressLabel,
    fraction,
    startPolling,
    stopPolling,
    refresh,

    async start(req: CmrrStartRequest) {
      const started = await api.startCmrr(req)
      await refresh()
      return started
    },

    async continueRun() {
      status.value = await api.continueCmrr()
    },

    async cancel() {
      status.value = await api.cancelCmrr()
    },

    async clear() {
      status.value = await api.clearCmrr()
    },

    /** Hands this runner the measurement now on screen -- see CmrrRunner.SwitchOwner. */
    async switchOwner(owner: string | null) {
      status.value = await api.setCmrrOwner(owner)
    },
  }
}
