import { computed, shallowRef } from 'vue'
import { api, type MonitorStartRequest, type MonitorStatus } from '../api/client'
import { responseRunToneByName, type RunTone } from '../measurements/runStatus'
import { mergeMonitorPoints } from '../monitor/merge'

/**
 * The monitor measurement's client-side state: one status, as the analyzer last answered it, with
 * every reading of the run, kept current by a long poll while the screen is open.
 *
 * <p>The poll is pot tracking's (usePotTracking), with one difference: an answer carries only the
 * readings the client has not seen, and they are appended to the ones held — see
 * monitor/merge.ts for when they are thrown away instead.</p>
 */

/** How long the analyzer may hold a poll -- MonitorEndpoints.MaxPollWaitMs. */
export const MONITOR_POLL_WAIT_MS = 2000

/** The status with every reading of the run in `points`, however many answers they arrived in. */
const status = shallowRef<MonitorStatus | null>(null)
let stamp: number | null = null
let poller: AbortController | null = null

const running = computed(() => status.value?.running === true)
const tone = computed<RunTone>(() => (status.value ? responseRunToneByName(status.value.phase) : 'idle'))

/** Elapsed seconds as the status strip writes them: s, then m:ss, then h:mm:ss. */
export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  if (s < 60) return `${s} s`
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

/** The words beside the status dot. */
const progressLabel = computed(() => {
  const s = status.value
  if (!s) return 'Idle'
  const of = s.durationS > 0 ? ` of ${formatElapsed(s.durationS)}` : ''
  switch (s.phase) {
    case 'DeterminingRange':
      return 'Setting up · input range'
    case 'Sweeping':
      return `Monitoring · ${s.pointCount} reading${s.pointCount === 1 ? '' : 's'}, ${formatElapsed(s.elapsedS)}${of}`
    case 'Finished':
      return `Finished · ${s.pointCount} reading${s.pointCount === 1 ? '' : 's'} over ${formatElapsed(s.elapsedS)}`
    case 'Cancelled':
      return 'Cancelled'
    case 'Failed':
      return 'Failed'
    default:
      return 'Idle'
  }
})

/** How far the run is, 0..1, where it has a duration; null for a run that goes on until stopped. */
const fraction = computed(() => {
  const s = status.value
  if (!s || s.durationS <= 0) return null
  if (s.phase === 'Finished') return 1
  return Math.min(1, s.elapsedS / s.durationS)
})

function apply(next: MonitorStatus): boolean {
  const merged = mergeMonitorPoints(status.value?.points ?? [], status.value?.generation ?? null, next)
  if (merged === null) return false
  status.value = { ...next, firstPointIndex: 0, points: merged }
  return true
}

async function pollLoop(controller: AbortController) {
  let failures = 0
  while (!controller.signal.aborted) {
    try {
      const since = status.value?.points.length ?? 0
      const answer = await api.pollMonitor(stamp, MONITOR_POLL_WAIT_MS, since, controller.signal)
      if (controller.signal.aborted) return
      if (answer) {
        if (apply(answer.status)) {
          stamp = answer.stamp
        } else {
          // Readings replaced under us: start again from nothing, at once.
          status.value = null
          stamp = null
        }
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

/** Reads the whole status at once, outside the poll -- after a start, a stop or an owner switch. */
async function refresh() {
  const next = await api.getMonitorStatus()
  status.value = { ...next, firstPointIndex: 0 }
}

export function useMonitor() {
  return {
    status,
    running,
    tone,
    progressLabel,
    fraction,
    startPolling,
    stopPolling,
    refresh,

    async start(req: MonitorStartRequest) {
      const started = await api.startMonitor(req)
      await refresh()
      return started
    },

    async cancel() {
      const next = await api.cancelMonitor()
      status.value = { ...next, firstPointIndex: 0 }
    },

    async clear() {
      const next = await api.clearMonitor()
      status.value = { ...next, firstPointIndex: 0 }
    },

    /** Hands this runner the measurement now on screen -- see MonitorRunner.SwitchOwner. */
    async switchOwner(owner: string | null) {
      const next = await api.setMonitorOwner(owner)
      status.value = { ...next, firstPointIndex: 0 }
    },
  }
}
