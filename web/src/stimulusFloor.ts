/**
 * The lowest frequency the connected analyzer can actually excite, and what to say about a sweep
 * asked to start below it.
 *
 * A QA403 is DC-coupled and has no floor, so this is silent on one. A sound card is AC-coupled at
 * *both* ends: below its corner the stimulus is attenuated on the way out and what returns is
 * attenuated again on the way in, and nothing fails — the deconvolution divides by the stimulus it
 * meant to play, so the card's own high-pass appears on the trace as the DUT's roll-off, with normal
 * coherence and nothing to suggest otherwise.
 *
 * The server clamps and says so afterwards (`StimulusFloor`); this is the same thing said *before*
 * the run, so the raising is not a surprise. It is a notice rather than a `problem`: the measurement
 * is perfectly good over the band the card can drive, and a default carried over from a QA403
 * project must not become an error to decode.
 *
 * Its own module because nothing in a `.vue` is testable under the node environment vitest runs in,
 * and because three panels ask the same question.
 */
export function stimulusFloorNotice(
  requestedHz: number,
  deviceFloorHz: number | null | undefined,
  sweep = true,
): string | null {
  if (!Number.isFinite(requestedHz)) return null
  if (deviceFloorHz == null || !Number.isFinite(deviceFloorHz) || deviceFloorHz <= 0) return null
  if (requestedHz >= deviceFloorHz) return null

  // A noise run has no start of its own -- the hidden start only sets where the reported band
  // begins -- so it is told what is not reported rather than where a sweep it never plays starts.
  if (!sweep)
    return `This analyzer cannot produce a usable stimulus below ${format(deviceFloorHz)} Hz — it is AC-coupled at both ends — so nothing below it will be reported: there it would measure its own high-pass and report it as the DUT's.`

  return `This analyzer cannot produce a usable stimulus below ${format(deviceFloorHz)} Hz — it is AC-coupled at both ends — so the sweep will start there rather than at ${format(requestedHz)} Hz. Below that corner it measures its own high-pass and reports it as the DUT's.`
}

/**
 * Where the impedance screen's noise band starts on an analyzer with no floor: three bins up and
 * never below 4 Hz -- `ImpedanceRequest.NoiseBandLowHz`, whose `MinFundamentalBins` is the 3. The
 * server raises it to the analyzer's floor and warns (`StimulusFloorHz`); this is what the panel
 * compares that floor against, so the notice before the run says the same as the warning after it.
 */
export const IMPEDANCE_NOISE_MIN_BINS = 3

export function impedanceNoiseBandLowHz(binHz: number): number {
  return Math.max(4, IMPEDANCE_NOISE_MIN_BINS * binHz)
}

/**
 * The impedance panel's notice, where a chirp (`chirpStartHz`), pink noise (`noiseBandLowHz`) or
 * both are played -- the measurement one and its calibration the other, which is how a new
 * measurement starts. Both raised is one sentence: two notices joined repeat their whole opening.
 * Null for a stimulus that is not played.
 */
export function impedanceFloorNotice(
  chirpStartHz: number | null,
  noiseBandLowHz: number | null,
  deviceFloorHz: number | null | undefined,
): string | null {
  const chirp = chirpStartHz === null ? null : stimulusFloorNotice(chirpStartHz, deviceFloorHz)
  const noise = noiseBandLowHz === null ? null : stimulusFloorNotice(noiseBandLowHz, deviceFloorHz, false)
  if (chirp === null || noise === null) return chirp ?? noise
  return `This analyzer cannot produce a usable stimulus below ${format(deviceFloorHz!)} Hz — it is AC-coupled at both ends — so the sweep will start there rather than at ${format(chirpStartHz!)} Hz, and nothing below it will be reported for pink noise. Below that corner it measures its own high-pass and reports it as the DUT's.`
}

function format(hz: number): string {
  return Number(hz.toFixed(1)).toString()
}
