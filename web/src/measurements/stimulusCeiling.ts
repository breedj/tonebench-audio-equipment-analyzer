/**
 * Where a broadband sweep ends, on any bench -- the client's copy of
 * `FrequencyResponseRequest.ChirpEndFor`, so the three broadband panels refuse the chirp start the
 * server refuses rather than turning RUN into a 400.
 *
 * On one rate the sweep runs to 0.98 of Nyquist. On a split bench whose generator is the slower half
 * it stops at 0.8 of the *generator's* Nyquist, which cannot play above its own: 19.2 kHz for a
 * 48 kHz DAC under a 192 kHz capture. A faster generator changes nothing.
 */

/** FrequencyResponseRequest.ChirpEndNyquistFraction. */
export const CHIRP_END_NYQUIST_FRACTION = 0.98

/** FrequencyResponseRequest.SweepGeneratorNyquistFraction. */
export const SWEEP_GENERATOR_NYQUIST_FRACTION = 0.8

/**
 * @param sampleRateHz the capture rate the sweep is analysed at
 * @param generatorRateOverrideHz the rate the generating half is pinned to, or 0 where it follows the capture
 */
export function chirpEndHz(sampleRateHz: number, generatorRateOverrideHz: number | null | undefined): number {
  const end = (CHIRP_END_NYQUIST_FRACTION * sampleRateHz) / 2
  const generatorHz = generatorRateOverrideHz && generatorRateOverrideHz > 0 ? generatorRateOverrideHz : sampleRateHz
  if (!(generatorHz < sampleRateHz - 1e-6)) return end
  return Math.min(end, (SWEEP_GENERATOR_NYQUIST_FRACTION * generatorHz) / 2)
}
