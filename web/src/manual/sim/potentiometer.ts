// The simulator's stereo potentiometer, figure for figure as SimulatedPotentiometer.Default holds it
// (src/Tonebench.Device/Simulation/SimulatedPotentiometer.cs). Edit the two together: the manual
// drawing a law the simulator no longer turns is the failure potentiometer.test.ts exists to catch.

/** The schedule and the law, as the status bar's Stereo pot model plays them. */
export const SIM_POT = Object.freeze({
  holdTopSeconds: 6,
  rateDbPerSecond: 4,
  endStopDb: -96,
  holdBottomSeconds: 2,
  mismatchDb: 0.3,
  errorOnsetDb: -50,
})

/** One stroke, down or up. */
export const SIM_POT_STROKE_SECONDS = -SIM_POT.endStopDb / SIM_POT.rateDbPerSecond

/** Rest at the top, down, rest at the bottom, up. */
export const SIM_POT_PERIOD_SECONDS =
  SIM_POT.holdTopSeconds + SIM_POT_STROKE_SECONDS + SIM_POT.holdBottomSeconds + SIM_POT_STROKE_SECONDS

/** The left gang's attenuation `seconds` into an acquisition, dB (0 or negative). */
export function simPotLeftAttenuationDb(seconds: number): number {
  let t = Math.max(0, seconds) % SIM_POT_PERIOD_SECONDS
  if (t < SIM_POT.holdTopSeconds) return 0
  t -= SIM_POT.holdTopSeconds
  if (t < SIM_POT_STROKE_SECONDS) return -SIM_POT.rateDbPerSecond * t
  t -= SIM_POT_STROKE_SECONDS
  if (t < SIM_POT.holdBottomSeconds) return SIM_POT.endStopDb
  t -= SIM_POT.holdBottomSeconds
  return SIM_POT.endStopDb + SIM_POT.rateDbPerSecond * t
}

/** Left minus right as a run referenced at full volume reads it, at a left-gang attenuation: the cube of the depth. */
export function simPotTrackingErrorDb(leftAttenuationDb: number): number {
  const depth = Math.min(0, leftAttenuationDb) / SIM_POT.errorOnsetDb
  return depth * depth * depth
}

/** The right gang's attenuation, the mismatch included -- what a run with no reference sees. */
export function simPotRightAttenuationDb(leftAttenuationDb: number): number {
  return leftAttenuationDb + SIM_POT.mismatchDb - simPotTrackingErrorDb(leftAttenuationDb)
}

/**
 * The curve a run draws: the error against the attenuation the measurement puts on the x axis,
 * which is the mean of the two gangs' -- not the left gang's alone -- so the curve is the law
 * sampled a little to the right of where the left gang is.
 */
export function simPotCurve(fromDb: number, toDb: number, stepDb: number, referenced: boolean): [number, number][] {
  const out: [number, number][] = []
  for (let left = fromDb; left >= toDb - 1e-9; left -= stepDb) {
    const error = simPotTrackingErrorDb(left)
    const right = left - error
    const mismatch = referenced ? 0 : -SIM_POT.mismatchDb
    out.push([(left + right) / 2, error + mismatch])
  }
  return out
}
