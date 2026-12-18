// The simulator's "Supply ripple (probe on the rail)" bench, figure for figure as
// src/Tonebench.Device/Simulation/SimulatedSupplyRipple.cs holds it. Edit the two together: the
// manual drawing a rejection the simulator no longer has is the failure supplyRipple.test.ts
// exists to catch.

/** The model: a 2 V peak-to-peak sawtooth rail, read through a 10:1 probe, reaching the output 30 dB down and falling past 20 Hz. */
export const SIM_SUPPLY_RIPPLE = Object.freeze({
  railRipplePeakToPeakV: 2,
  probeRatio: 10,
  rejectionDb: -30,
  decouplingCornerHz: 20,
  lineCount: 20,
})

/** The k-th line of the rail's sawtooth, at twice the mains frequency times k, in dBV RMS at the rail. */
export function simRailLineDbv(k: number): number {
  return 20 * Math.log10(SIM_SUPPLY_RIPPLE.railRipplePeakToPeakV / (Math.PI * k) / Math.SQRT2)
}

/**
 * The PSRR the Ripple tab reads on the model at `freqHz`, in dB: minus the sampled coupling's gain.
 *
 * <p>The section is the analog one, k / (1 + s/wc), through a bilinear transform prewarped at its
 * 20 Hz corner — so it is exact at the corner and a few hundredths of a dB off the analog curve by
 * 1 kHz at 48 kHz.</p>
 */
export function simPsrrDb(freqHz: number, sampleRateHz: number): number {
  const { rejectionDb, decouplingCornerHz } = SIM_SUPPLY_RIPPLE
  const ratio = Math.tan((Math.PI * freqHz) / sampleRateHz) / Math.tan((Math.PI * decouplingCornerHz) / sampleRateHz)
  return -rejectionDb + 20 * Math.log10(Math.hypot(1, ratio))
}

/** The line levels and PSRR a run should read on a bench at `mainsHz`, one row per ripple line. */
export function simRippleRows(mainsHz: number, sampleRateHz: number, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const k = i + 1
    const freqHz = 2 * mainsHz * k
    const railDbv = simRailLineDbv(k)
    const psrrDb = simPsrrDb(freqHz, sampleRateHz)
    return {
      freqHz,
      railDbv,
      probeDbv: railDbv - 20 * Math.log10(SIM_SUPPLY_RIPPLE.probeRatio),
      outputDbv: railDbv - psrrDb,
      psrrDb,
    }
  })
}
