import { computed, shallowRef } from 'vue'
import { api, type InputNoiseStartRequest, type InputNoiseStatus } from '../api/client'
import { responseRunToneByName, type RunTone } from '../measurements/runStatus'

/**
 * The input-noise measurement's client-side state: one status as the analyzer last answered it,
 * kept current by a long poll on a change stamp while the screen is open. The whole status each
 * time -- a run's curves are a few hundred numbers -- so nothing is merged.
 */

/** How long the analyzer may hold a poll -- InputNoiseEndpoints.MaxPollWaitMs. */
export const INPUT_NOISE_POLL_WAIT_MS = 2000

const status = shallowRef<InputNoiseStatus | null>(null)
let stamp: number | null = null
let poller: AbortController | null = null

const running = computed(() => status.value?.running === true)
const waiting = computed(() => status.value?.phase === 'WaitingForLoadChange')
const tone = computed<RunTone>(() => (status.value ? responseRunToneByName(status.value.phase) : 'idle'))

/** What the user is asked to do while the run waits, or null. */
const waitingFor = computed(() => {
  const s = status.value
  if (!s || s.phase !== 'WaitingForLoadChange') return null
  return s.stage === 'Floor'
    ? 'Short the analyzer’s inputs (take the DUT away and fit shorting plugs), then press Continue.'
    : 'Unplug the generator from the DUT’s input and short that input — or fit the plug that presents its source impedance — leaving the DUT’s output on the analyzer, then press Continue. The generator off is not enough: its idle output still carries noise the DUT would amplify.'
})

/** The words beside the status dot. */
const progressLabel = computed(() => {
  const s = status.value
  if (!s) return 'Idle'
  switch (s.phase) {
    case 'DeterminingRange':
      return s.stage === 'Gain' ? 'Gain · input range' : 'Noise · input range'
    case 'Sweeping':
      return `Gain · point ${Math.min(s.pointsMeasured + 1, s.pointCount)} of ${s.pointCount}`
    case 'WaitingForLoadChange':
      return s.stage === 'Floor' ? 'Waiting · short the analyzer’s inputs' : 'Waiting · short the DUT’s input'
    case 'Measuring':
      return s.stage === 'Floor' ? 'Analyzer floor · averaging' : 'Noise · averaging'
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

/** How far the run is, 0..1: the gain pass is the first half, the noise the second. */
const fraction = computed(() => {
  const s = status.value
  if (!s) return null
  if (s.phase === 'Finished') return 1
  if (s.phase === 'Idle' || s.phase === 'Cancelled' || s.phase === 'Failed') return null
  const gain = s.pointCount > 0 ? s.pointsMeasured / s.pointCount : 0
  return s.stage === 'Gain' ? 0.5 * gain : 0.75
})

async function pollLoop(controller: AbortController) {
  let failures = 0
  while (!controller.signal.aborted) {
    try {
      const answer = await api.pollInputNoise(stamp, INPUT_NOISE_POLL_WAIT_MS, controller.signal)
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
  status.value = await api.getInputNoiseStatus()
}

export function useInputNoise() {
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

    async start(req: InputNoiseStartRequest) {
      const started = await api.startInputNoise(req)
      await refresh()
      return started
    },

    async continueRun() {
      status.value = await api.continueInputNoise()
    },

    async cancel() {
      status.value = await api.cancelInputNoise()
    },

    async clear() {
      status.value = await api.clearInputNoise()
    },

    /** Hands this runner the measurement now on screen -- see InputNoiseRunner.SwitchOwner. */
    async switchOwner(owner: string | null) {
      status.value = await api.setInputNoiseOwner(owner)
    },
  }
}
