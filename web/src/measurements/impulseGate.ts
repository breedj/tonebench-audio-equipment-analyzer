import type { ResponseStimulusName } from '../api/client'
import { isNoiseStimulus } from './responseStimulus'

/**
 * The widest display gate the impulse screen allows, in milliseconds either side of the impulse.
 * Mirrors `ImpulseResponseRequest.SweepGate` on the server, which is the anti-distortion gate the
 * display gate must stay inside, and it has to: a panel that offered more than the server accepts
 * is a run refused after RUN.
 *
 * <p><b>A sweep</b> stops half way back to the second-harmonic packet in front of the impulse
 * (`ImpulseGate.ForSweep`), and goes forward half the period.</p>
 *
 * <p><b>Noise</b> has no packets to stay clear of, so its gate is the whole period
 * (`ImpulseGate.ForNoise`): half the record either side, less one sample in front. The panel used
 * the sweep's bound for every stimulus, so a noise run was held to a limit that described packets
 * it does not make.</p>
 */
export function impulseGateBoundsMs(
  stimulus: ResponseStimulusName,
  fftSize: number,
  sampleRateHz: number,
  chirpStartHz: number,
  chirpEndHz: number,
): { preMs: number; postMs: number } {
  const msPerSample = 1000 / sampleRateHz
  const postMs = (fftSize / 2) * msPerSample

  if (isNoiseStimulus(stimulus)) return { preMs: (fftSize / 2 - 1) * msPerSample, postMs }

  const secondHarmonicSamples = (fftSize * Math.LN2) / Math.log(chirpEndHz / chirpStartHz)
  return { preMs: Math.max(1, Math.floor(secondHarmonicSamples / 2)) * msPerSample, postMs }
}
