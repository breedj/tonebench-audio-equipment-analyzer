/**
 * The pass-through's own session settings — the ones that are neither per channel nor part of the
 * filter chain.
 *
 * <p>One field today: whether the DAC queue is shortened. It is <b>not</b> stored with the
 * measurement, deliberately. The queue is what keeps a pump stall from being an audible gap, so the
 * choice is about this bench and this listening session rather than about what was measured — the
 * same reasoning that keeps the capture delay and the external input gain out of a measurement's
 * own settings. A measurement saved while listening at low latency would otherwise re-arm it on a
 * machine whose margins are different.</p>
 *
 * <p>A module store rather than a panel ref, because the request is built in
 * <code>GeneratorPanel.buildRequest</code> and the control is in the channel panel's pass-through
 * form — two components, one answer, the shape <code>useLoadOhms</code> already has.</p>
 */

import { ref } from 'vue'

/**
 * Whether the analyzer is asked to hold less audio ahead of real time.
 *
 * <p>Off by default: the full queue is 128 ms on a QA403 and is a <em>measured</em> margin — the
 * pump stalls this project has recorded reach 125 ms, and anything the queue does not cover is a
 * hole in the music. Low latency is 20 ms, which covers an ordinary late transfer and nothing more,
 * and the panel says so.</p>
 */
const lowLatency = ref(false)

export function usePassthroughSettings() {
  return { lowLatency }
}
