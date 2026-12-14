// The simulator's "Balanced input, common mode" model, figure for figure as SimulatedDut holds it
// (CommonModeSection in src/Tonebench.Device/Simulation/SimulatedDut.cs). Edit the two together:
// the manual drawing a rejection the simulator no longer has is the failure commonMode.test.ts
// exists to catch.

/** The model: a first-order rise from a zero at 1 kHz, a pole far above, 70 dB down below both. */
export const SIM_COMMON_MODE = Object.freeze({
  gainDb: -70,
  zeroHz: 1000,
  poleHz: 200000,
})

/**
 * The model's common-mode gain at `freqHz`, in dB, sampled at `sampleRateHz`.
 *
 * <p>The section is the analog one through a bilinear transform prewarped at the zero, so it is
 * exact at 1 kHz and steeper than the analog curve towards Nyquist: at 48 kHz it reads −35.2 dB at
 * 20 kHz where the analog one reads −44. A run measures the sampled one, which is why this is the
 * curve drawn.</p>
 */
export function simCommonModeGainDb(freqHz: number, sampleRateHz: number): number {
  const { gainDb, zeroHz, poleHz } = SIM_COMMON_MODE
  // The analog frequency the bilinear transform maps `freqHz` to, prewarped at the zero.
  const ratio = Math.tan((Math.PI * freqHz) / sampleRateHz) / Math.tan((Math.PI * zeroHz) / sampleRateHz)
  const atZero = Math.hypot(1, ratio)
  const atPole = Math.hypot(1, (ratio * zeroHz) / poleHz)
  return gainDb + 20 * Math.log10(atZero / atPole)
}

/** The CMRR a run reads on the model: the straight wire's 0 dB less the common-mode gain. */
export function simCmrrDb(freqHz: number, sampleRateHz: number): number {
  return -simCommonModeGainDb(freqHz, sampleRateHz)
}
