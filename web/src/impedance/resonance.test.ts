import { describe, expect, it } from 'vitest'
import { addedMassSensitivity, findExtremes, findResonance, refinePeak } from './resonance'

/**
 * A driver's impedance as the textbook models it: the voice coil in series with a parallel motional
 * resonance, plus the coil's own inductance.
 *
 * <p>`Z = Re + jωLe + Rm/(1 + jQ(f/fs − fs/f))` — at fs the motional term is purely real and the
 * curve peaks at `Re + Rm`, which is what makes the recovered numbers checkable against the ones
 * that went in rather than against a previous run of the same code.</p>
 */
function driverCurve(
  { reOhms = 6.4, rmOhms = 53.6, fsHz = 45, qms = 2.5, leHenry = 0 } = {},
  { fromHz = 5, toHz = 20000, perOctave = 48 } = {},
): { freqHz: number[]; ohms: number[] } {
  const freqHz: number[] = []
  const ohms: number[] = []

  const steps = Math.round(Math.log2(toHz / fromHz) * perOctave)
  for (let i = 0; i <= steps; i++) {
    const f = fromHz * Math.pow(2, i / perOctave)
    const detune = qms * (f / fsHz - fsHz / f)
    const denom = 1 + detune * detune

    const re = reOhms + (rmOhms * 1) / denom
    const im = 2 * Math.PI * f * leHenry - (rmOhms * detune) / denom

    freqHz.push(f)
    ohms.push(Math.hypot(re, im))
  }

  return { freqHz, ohms }
}

describe('findExtremes', () => {
  it('reports the smallest and largest |Z| and where they are', () => {
    const { freqHz, ohms } = driverCurve()
    const e = findExtremes(freqHz, ohms)

    expect(e).not.toBeNull()
    // The peak is Re + Rm at fs.
    expect(e!.maxOhms).toBeCloseTo(60, 1)
    expect(e!.maxFreqHz).toBeCloseTo(45, 0)

    // With no coil inductance the curve settles back onto Re, approached from above.
    expect(e!.minOhms).toBeGreaterThan(6.4)
    expect(e!.minOhms).toBeLessThan(6.6)
  })

  it('is null for an empty trace, and ignores non-positive samples', () => {
    expect(findExtremes([], [])).toBeNull()
    expect(findExtremes([10, 20, 30], [Number.NaN, 0, -1])).toBeNull()

    const e = findExtremes([10, 20, 30], [Number.NaN, 8, 12])
    expect(e!.minOhms).toBe(8)
    expect(e!.maxOhms).toBe(12)
  })
})

describe('findResonance', () => {
  it('recovers the parameters the curve was built from', () => {
    const { freqHz, ohms } = driverCurve({ reOhms: 6.4, rmOhms: 53.6, fsHz: 45, qms: 2.5 })
    const r = findResonance(freqHz, ohms)

    expect(r).not.toBeNull()
    expect(r!.fsHz).toBeCloseTo(45, 0)
    expect(r!.zMaxOhms).toBeCloseTo(60, 1)
    expect(r!.reOhms).toBeCloseTo(6.4, 1)
    expect(r!.r0).toBeCloseTo(60 / 6.4, 1)

    // The skirts sit either side of fs at |Z| = sqrt(Re·Zmax).
    expect(r!.f1Hz!).toBeLessThan(45)
    expect(r!.f2Hz!).toBeGreaterThan(45)

    // Qms back within a couple of per cent of the 2.5 that went in. The classic width construction
    // is a narrow-band approximation, so this is a tolerance on the physics rather than on floats.
    expect(r!.qms!).toBeGreaterThan(2.4)
    expect(r!.qms!).toBeLessThan(2.6)

    // Against the model's own constants rather than against the returned fields, which would only
    // be asserting that the implementation agrees with itself. For this model r0 - 1 is Rm/Re, so
    // Qes = Qms·Re/Rm and Qts is the parallel combination.
    const expectedQes = (2.5 * 6.4) / 53.6
    const expectedQts = (2.5 * expectedQes) / (2.5 + expectedQes)

    expect(r!.qes!).toBeGreaterThan(expectedQes * 0.96)
    expect(r!.qes!).toBeLessThan(expectedQes * 1.04)
    expect(r!.qts!).toBeGreaterThan(expectedQts * 0.96)
    expect(r!.qts!).toBeLessThan(expectedQts * 1.04)
    expect(r!.qts!).toBeLessThan(r!.qes!)
  })

  it('places fs and Zmax between the samples, on a grid far coarser than the resonance', () => {
    // 12 points an octave is 5.9 % between samples. The nearest sample can be ~3 % from fs, which
    // is what this reported before refinePeak; the fit is within a hundredth of a per cent at every
    // offset of the grid against the resonance.
    for (let offset = 0; offset < 1; offset += 0.1) {
      const fromHz = 5 * Math.pow(2, offset / 12)
      // Stopped at 2 kHz: with Le in the model the curve climbs past the resonance's own height by
      // 20 kHz, and the largest sample would then be that rising tail.
      const { freqHz, ohms } = driverCurve({ fsHz: 45, qms: 4, leHenry: 0.5e-3 }, { fromHz, toHz: 2000, perOctave: 12 })
      const r = findResonance(freqHz, ohms)!
      const sample = freqHz[ohms.indexOf(Math.max(...ohms.slice(1, -1)))]

      // The true peak of this curve: Le pulls it a hair off 45 Hz, so find it densely rather than assume.
      const dense = driverCurve({ fsHz: 45, qms: 4, leHenry: 0.5e-3 }, { fromHz: 40, toHz: 50, perOctave: 20000 })
      const peakAt = dense.ohms.indexOf(Math.max(...dense.ohms))

      expect(Math.abs(r.fsHz / dense.freqHz[peakAt] - 1)).toBeLessThan(2e-4)
      expect(Math.abs(r.zMaxOhms / dense.ohms[peakAt] - 1)).toBeLessThan(1e-3)
      // And never further from the truth than the sample it started from.
      expect(Math.abs(r.fsHz - dense.freqHz[peakAt])).toBeLessThanOrEqual(Math.abs(sample - dense.freqHz[peakAt]) + 1e-9)
    }
  })

  it('keeps the raw sample where the three points are not the top of a peak', () => {
    // A plateau then a cliff: the 1/|Z|² parabola through these has its vertex above zero, i.e. an
    // infinite Zmax. Nothing that shape is a resonance, so the sample is quoted as it is.
    expect(refinePeak([10, 20, 30], [10, 10, 2], 1)).toEqual({ fsHz: 20, zMaxOhms: 10 })
    // An edge has no neighbour on one side.
    expect(refinePeak([10, 20, 30], [12, 10, 8], 0)).toEqual({ fsHz: 10, zMaxOhms: 12 })
    // A missing neighbour.
    expect(refinePeak([10, 20, 30], [Number.NaN, 10, 8], 1)).toEqual({ fsHz: 20, zMaxOhms: 10 })
  })

  it('says how hard an error in either resonance lands on Mms', () => {
    // 2k²/(k² − 1): a 25 % drop is k = 4/3, 4.57; a 50 % drop is k = 2, 2.67.
    expect(addedMassSensitivity(40, 30)).toBeCloseTo(4.571, 3)
    expect(addedMassSensitivity(40, 20)).toBeCloseTo(2.667, 3)
  })

  it('tracks a different Q rather than reporting the same number twice', () => {
    const loose = findResonance(...curveArgs({ qms: 1.2 }))
    const tight = findResonance(...curveArgs({ qms: 6 }))

    expect(loose!.qms!).toBeGreaterThan(1.1)
    expect(loose!.qms!).toBeLessThan(1.35)
    expect(tight!.qms!).toBeGreaterThan(5.7)
    expect(tight!.qms!).toBeLessThan(6.3)
  })

  it('is null for a flat load, which has no resonance to find', () => {
    const freqHz: number[] = []
    const ohms: number[] = []
    for (let i = 0; i <= 200; i++) {
      freqHz.push(20 * Math.pow(2, i / 20))
      ohms.push(7.9)
    }

    expect(findResonance(freqHz, ohms)).toBeNull()
  })

  it('is null when the peak is a rising tail rather than a peak', () => {
    // An inductor: |Z| climbs to the end of the sweep and never comes back down.
    const freqHz: number[] = []
    const ohms: number[] = []
    for (let i = 0; i <= 200; i++) {
      const f = 20 * Math.pow(2, i / 20)
      freqHz.push(f)
      ohms.push(Math.hypot(2, 2 * Math.PI * f * 1e-3))
    }

    expect(findResonance(freqHz, ohms)).toBeNull()
  })

  it('is null when the sweep stops just above the peak, leaving nowhere to read Re', () => {
    // A genuine peak that has started to come down -- r0 would be 60/30 = 2, comfortably past the
    // minimum-resonance gate -- but with only two samples above it, the "minimum above resonance"
    // is whichever of those two happened to be lowest rather than the baseline of the curve. Re
    // would be reported far too high and every Q with it.
    const freqHz = [10, 20, 30, 40, 45, 50, 55]
    const ohms = [7, 9, 20, 50, 60, 40, 30]

    expect(findResonance(freqHz, ohms)).toBeNull()
  })

  it('is null for a bump too small to be a resonance', () => {
    // r0 = 1.2, under MIN_RESONANCE_RATIO. Qes goes as 1/(r0 - 1), so a bump like this would
    // otherwise report a huge Q for what is very nearly a flat curve.
    const r = findResonance(...curveArgs({ reOhms: 8, rmOhms: 1.6, qms: 2 }))
    expect(r).toBeNull()
  })

  it('reports fs and Re but no Q when the sweep does not reach a skirt', () => {
    // Started above the lower skirt, so f1 is off the bottom of the measured band.
    const r = findResonance(...curveArgs({ fsHz: 45, qms: 2.5 }, { fromHz: 42, toHz: 20000 }))

    expect(r).not.toBeNull()
    expect(r!.fsHz).toBeCloseTo(45, 0)
    expect(r!.f1Hz).toBeNull()
    expect(r!.qms).toBeNull()
    expect(r!.qes).toBeNull()
    expect(r!.qts).toBeNull()
  })

  it('is null for a trace with too few points to have a shape', () => {
    expect(findResonance([10, 20, 30], [5, 9, 5])).toBeNull()
  })
})

/**
 * A ported (bass-reflex) box: the same driver with <b>two</b> motional resonances in series, which
 * is what the box's Helmholtz resonance does to the driver's — two peaks straddling a minimum near
 * the tuning frequency. Shaped on the Jamo 504 measured on 2026-09-24 (12.20 Ω at 38.1 Hz, 14.38 Ω
 * at 104.0 Hz, 6.30 Ω at 63.0 Hz), the measurement this detection was written for.
 */
function portedCurve(
  { reOhms = 5.6, lowerHz = 38, upperHz = 104, lowerRmOhms = 7, upperRmOhms = 7, qms = 10 } = {},
  { fromHz = 13, toHz = 20000, perOctave = 48 } = {},
): { freqHz: number[]; ohms: number[] } {
  const freqHz: number[] = []
  const ohms: number[] = []

  const steps = Math.round(Math.log2(toHz / fromHz) * perOctave)
  for (let i = 0; i <= steps; i++) {
    const f = fromHz * Math.pow(2, i / perOctave)
    let re = reOhms
    let im = 0

    for (const [fsHz, rmOhms] of [
      [lowerHz, lowerRmOhms],
      [upperHz, upperRmOhms],
    ]) {
      const detune = qms * (f / fsHz - fsHz / f)
      const denom = 1 + detune * detune
      re += rmOhms / denom
      im -= (rmOhms * detune) / denom
    }

    freqHz.push(f)
    ohms.push(Math.hypot(re, im))
  }

  return { freqHz, ohms }
}

describe('findResonance, on a curve with two peaks', () => {
  it('reports the rival peak and the minimum between them', () => {
    const { freqHz, ohms } = portedCurve()
    const r = findResonance(freqHz, ohms)!

    expect(r.rival).not.toBeNull()

    // Which of the pair is the taller is the box's business, not this test's: what matters is that
    // both are reported and that the minimum sits between them.
    const peaks = [r.fsHz, r.rival!.freqHz].sort((a, b) => a - b)
    expect(peaks[0]).toBeCloseTo(38, 0)
    expect(peaks[1]).toBeCloseTo(104, 0)
    expect(r.rival!.dipFreqHz).toBeGreaterThan(peaks[0])
    expect(r.rival!.dipFreqHz).toBeLessThan(peaks[1])

    // And the dip is a real valley rather than a rounding of the curve.
    expect(r.rival!.dipOhms).toBeLessThan(Math.min(r.zMaxOhms, r.rival!.zOhms) / Math.SQRT2)
  })

  it('finds no rival on a single resonance — a sealed box, or a driver in free air', () => {
    const { freqHz, ohms } = driverCurve()
    expect(findResonance(freqHz, ohms)!.rival).toBeNull()
  })

  it('does not call the ripple on a noisy trace a second peak', () => {
    // A single resonance with 5% of ripple on it, which is what a measured trace looks like: dozens
    // of interior local maxima, several of them within 6 dB of the peak, none with a valley between.
    const { freqHz, ohms } = driverCurve()
    const rippled = ohms.map((z, i) => z * (1 + 0.05 * Math.sin(i * 1.7)))

    expect(findResonance(freqHz, rippled)!.rival).toBeNull()
  })

  it('ignores a second peak far below the first, which is a cabinet artefact and not an alignment', () => {
    // A genuine second peak with a genuine valley before it — 5.0 dB of dip, comfortably past the
    // dip gate — but 15.9 dB down on the first. Two peaks, not two of a pair.
    const { freqHz, ohms } = portedCurve({ reOhms: 1, lowerRmOhms: 1, upperRmOhms: 12 })
    expect(findResonance(freqHz, ohms)!.rival).toBeNull()
  })

  it('ignores a pair of peaks too high in frequency to be a bass alignment', () => {
    // The same shape an octave and a half up, where a crossover or a breakup mode puts bumps that
    // say nothing about how the driver is loaded.
    const { freqHz, ohms } = portedCurve({ lowerHz: 380, upperHz: 1040 }, { fromHz: 130, toHz: 20000 })
    const r = findResonance(freqHz, ohms)!

    expect(r.fsHz).toBeGreaterThan(300)
    expect(r.rival).toBeNull()
  })
})

function curveArgs(
  driver?: Parameters<typeof driverCurve>[0],
  grid?: Parameters<typeof driverCurve>[1],
): [number[], number[]] {
  const { freqHz, ohms } = driverCurve(driver, grid)
  return [freqHz, ohms]
}
