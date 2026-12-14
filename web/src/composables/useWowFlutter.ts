import { computed, shallowRef } from 'vue'
import { api, type WowFlutterStartRequest, type WowFlutterStatus } from '../api/client'
import { responseRunToneByName, type RunTone } from '../measurements/runStatus'

/**
 * The wow and flutter measurement's client-side state: one status as the analyzer last answered it,
 * kept current by a long poll on a change stamp while the screen is open. The whole status each
 * time: the analysis is redone over the whole run on every pass, so nothing is merged.
 */

/** How long the analyzer may hold a poll -- WowFlutterEndpoints.MaxPollWaitMs. */
export const WOW_FLUTTER_POLL_WAIT_MS = 2000

const status = shallowRef<WowFlutterStatus | null>(null)
let stamp: number | null = null
let poller: AbortController | null = null

const running = computed(() => status.value?.running === true)
const tone = computed<RunTone>(() => (status.value ? responseRunToneByName(status.value.phase) : 'idle'))

function seconds(s: number): string {
  return s >= 60 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.floor(s)} s`
}

/** The words beside the status dot. */
const progressLabel = computed(() => {
  const s = status.value
  if (!s) return 'Idle'
  switch (s.phase) {
    case 'DeterminingRange':
      return 'Input range'
    case 'Sweeping':
      return s.durationS > 0 ? `Reading · ${seconds(s.elapsedS)} of ${seconds(s.durationS)}` : `Reading · ${seconds(s.elapsedS)} · until Stop`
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

/** How far the run is, 0..1; null for a run that goes on until Stop, which has no end to measure against. */
const fraction = computed(() => {
  const s = status.value
  if (!s) return null
  if (s.phase === 'Finished') return 1
  if (s.phase !== 'Sweeping' || !(s.durationS > 0)) return null
  return Math.min(1, s.elapsedS / s.durationS)
})

async function pollLoop(controller: AbortController) {
  let failures = 0
  while (!controller.signal.aborted) {
    try {
      const answer = await api.pollWowFlutter(stamp, WOW_FLUTTER_POLL_WAIT_MS, controller.signal)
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
  status.value = await api.getWowFlutterStatus()
}

export function useWowFlutter() {
  return {
    status,
    running,
    tone,
    progressLabel,
    fraction,
    startPolling,
    stopPolling,
    refresh,

    async start(req: WowFlutterStartRequest) {
      const started = await api.startWowFlutter(req)
      await refresh()
      return started
    },

    async cancel() {
      status.value = await api.cancelWowFlutter()
    },

    async clear() {
      status.value = await api.clearWowFlutter()
    },

    /** Hands this runner the measurement now on screen -- see WowFlutterRunner.SwitchOwner. */
    async switchOwner(owner: string | null) {
      status.value = await api.setWowFlutterOwner(owner)
    },
  }
}
