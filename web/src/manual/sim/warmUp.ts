// The simulator's warming amplifier, figure for figure as SimulatedWarmUp.Default holds it
// (src/Tonebench.Device/Simulation/SimulatedWarmUp.cs). Edit the two together: the manual drawing a
// warm-up the simulator no longer plays is the failure warmUp.test.ts exists to catch.

/** The law, as the status bar's Warming amplifier model plays it. */
export const SIM_WARM_UP = Object.freeze({
  timeConstantS: 60,
  initialGainDb: -1,
  initialH2Percent: 2,
  finalH2Percent: 0.2,
  referenceLevelDbv: -20,
})

/** The fraction of the initial departure still left `t` seconds after the stream started. */
export function simWarmUpRemaining(t: number): number {
  return t <= 0 ? 1 : Math.exp(-t / SIM_WARM_UP.timeConstantS)
}

/** The gain `t` seconds in, dB re the settled gain. */
export function simWarmUpGainDb(t: number): number {
  return SIM_WARM_UP.initialGainDb * simWarmUpRemaining(t)
}

/** The second harmonic `t` seconds in, percent of the fundamental at the reference level. */
export function simWarmUpH2Percent(t: number): number {
  return SIM_WARM_UP.finalH2Percent + (SIM_WARM_UP.initialH2Percent - SIM_WARM_UP.finalH2Percent) * simWarmUpRemaining(t)
}

/**
 * When a figure that closes exponentially on its final value by `initialError` has come within
 * `tolerance` of it, in seconds: τ·ln(initial error / tolerance), 0 if it starts inside.
 */
export function simWarmUpSettleS(initialError: number, tolerance: number): number {
  const ratio = Math.abs(initialError) / tolerance
  return ratio <= 1 ? 0 : SIM_WARM_UP.timeConstantS * Math.log(ratio)
}
