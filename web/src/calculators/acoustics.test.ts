import { describe, expect, it } from 'vitest'
import {
  combFilterCalculator,
  delayDistanceCalculator,
  delayDistanceRelation,
  inverseSquareCalculator,
  REFERENCE_SPEED_MS,
  speedOfSoundCalculator,
  speedOfSoundMs,
  wavelengthCalculator,
  wavelengthRelation,
} from './acoustics'
import { solveRelation } from './solve/relation'
import { defaultValues } from './spec'

describe('the speed of sound', () => {
  it('gives the 343 m/s every acoustics table quotes at 20 °C', () => {
    expect(speedOfSoundMs(20)).toBeCloseTo(343.21, 2)
    expect(REFERENCE_SPEED_MS).toBeCloseTo(343.21, 2)
  })

  it('gives 331.3 m/s at freezing, which is the formula’s own anchor', () => {
    expect(speedOfSoundMs(0)).toBeCloseTo(331.3, 6)
  })

  /**
   * The square-root form against the `331.3 + 0.606·T` linear one it is usually quoted as. The
   * linear fit is tangent at 0 °C and drifts from there, so the two are within half a metre per
   * second across a room and 2.3 m/s apart by −60 °C — pinned both ways, so a later
   * "simplification" to the linear form fails rather than quietly changing every wavelength.
   */
  it('agrees with the linear approximation across a room and not beyond it', () => {
    const linear = (t: number) => 331.3 + 0.606 * t
    for (const tempC of [0, 10, 20, 30]) {
      expect(Math.abs(speedOfSoundMs(tempC) - linear(tempC)), `${tempC} °C`).toBeLessThan(0.5)
    }
    expect(Math.abs(speedOfSoundMs(-60) - linear(-60))).toBeGreaterThan(2)
  })

  it('reads out the time per metre, which is what a delay is set from', () => {
    const outputs = speedOfSoundCalculator.evaluate(defaultValues(speedOfSoundCalculator))
    expect(outputs.msPerMetre).toBeCloseTo(2.914, 3)
  })
})

describe('frequency and wavelength', () => {
  it('gives a third of a metre at a kilohertz', () => {
    const solution = solveRelation(wavelengthRelation, { freqHz: 1000, speedMs: 343.2 })
    expect(solution.values.wavelengthM).toBeCloseTo(0.3432, 6)
  })

  it('turns a measured wavelength back into a frequency', () => {
    // A 3.432 m standing wave is the 100 Hz mode of a room 1.716 m across.
    const solution = solveRelation(wavelengthRelation, { wavelengthM: 3.432, speedMs: 343.2 })
    expect(solution.values.freqHz).toBeCloseTo(100, 6)
  })

  /**
   * The third pair, and the reason the speed is a quantity rather than a constant: a measured
   * frequency and a measured wavelength give the speed, which is how a standing wave is turned back
   * into a speed of sound.
   */
  it('gives the speed from a frequency and a wavelength together', () => {
    const solution = solveRelation(wavelengthRelation, { freqHz: 100, wavelengthM: 3.432 })
    expect(solution.values.speedMs).toBeCloseTo(343.2, 6)
  })

  it('reads out the quarter wave, which is what a port or a trap is cut to', () => {
    const outputs = wavelengthCalculator.evaluate({ freqHz: 1000, wavelengthM: 0.3432, speedMs: 343.2 })
    expect(outputs.quarterM).toBeCloseTo(0.0858, 6)
    expect(outputs.periodS).toBeCloseTo(1e-3, 9)
  })

  it('answers nothing where a box is still blank', () => {
    const outputs = wavelengthCalculator.evaluate({
      freqHz: Number.NaN,
      wavelengthM: Number.NaN,
      speedMs: 343.2,
    })
    expect(outputs.halfM).toBeNull()
    expect(outputs.periodS).toBeNull()
  })

  it('opens showing an answer', () => {
    const solution = solveRelation(wavelengthRelation, defaultValues(wavelengthCalculator))
    expect(solution.refusal).toBeNull()
    expect(solution.values.wavelengthM).toBeCloseTo(0.3432, 4)
  })
})

describe('the inverse square law', () => {
  it('loses 6.02 dB for every doubling of distance', () => {
    const outputs = inverseSquareCalculator.evaluate({ refDistanceM: 1, refLevelDb: 90, distanceM: 2 })
    expect(outputs.levelDb).toBeCloseTo(83.9794, 4)
    expect(outputs.changeDb).toBeCloseTo(-6.0206, 4)
    expect(outputs.doublings).toBeCloseTo(1, 9)
  })

  it('answers for a reference distance that is not one metre', () => {
    // A sensitivity read at 2 m and wanted at 8 m is two doublings, not three.
    const outputs = inverseSquareCalculator.evaluate({ refDistanceM: 2, refLevelDb: 96, distanceM: 8 })
    expect(outputs.changeDb).toBeCloseTo(-12.0412, 4)
    expect(outputs.levelDb).toBeCloseTo(83.9588, 4)
    expect(outputs.doublings).toBeCloseTo(2, 9)
  })

  it('gains level on the way in, rather than only losing it', () => {
    const outputs = inverseSquareCalculator.evaluate({ refDistanceM: 4, refLevelDb: 78, distanceM: 1 })
    expect(outputs.changeDb).toBeCloseTo(12.0412, 4)
    expect(outputs.levelDb).toBeCloseTo(90.0412, 4)
  })

  it('refuses a distance of zero rather than answering infinity', () => {
    const values = { refDistanceM: 1, refLevelDb: 90, distanceM: 0 }
    expect(inverseSquareCalculator.refusal!(values)).toContain('greater than zero')
    expect(inverseSquareCalculator.evaluate(values).levelDb).toBeNull()
  })

  it('says it is a free-field figure, because indoors it is not', () => {
    expect(inverseSquareCalculator.note!(defaultValues(inverseSquareCalculator))).toContain('free-field')
  })
})

describe('delay and distance', () => {
  it('takes about three milliseconds to cross a metre', () => {
    const solution = solveRelation(delayDistanceRelation, { distanceM: 1, speedMs: 343.2 })
    expect(solution.values.delayMs).toBeCloseTo(2.9138, 4)
  })

  it('turns a measured delay back into the distance it came from', () => {
    const solution = solveRelation(delayDistanceRelation, { delayMs: 10, speedMs: 343.2 })
    expect(solution.values.distanceM).toBeCloseTo(3.432, 4)
  })

  it('counts the delay out in samples, which is how a buffer is set', () => {
    const outputs = delayDistanceCalculator.evaluate({ delayMs: 10, distanceM: 3.432, speedMs: 343.2 })
    expect(outputs.samplesAt48k).toBeCloseTo(480, 6)
    expect(outputs.samplesAt96k).toBeCloseTo(960, 6)
    expect(outputs.samplesAt192k).toBeCloseTo(1920, 6)
    expect(outputs.feet).toBeCloseTo(11.26, 2)
  })

  /**
   * One delay at the three rates this analyzer runs at, so the middle one cannot drift from its
   * neighbours: a sample count doubles with the rate, whatever the delay is.
   */
  it('counts twice as many samples at twice the rate', () => {
    const outputs = delayDistanceCalculator.evaluate({ delayMs: 8.741, distanceM: 3, speedMs: 343.2 })
    const at48 = outputs.samplesAt48k as number
    expect(outputs.samplesAt96k as number).toBeCloseTo(2 * at48, 9)
    expect(outputs.samplesAt192k as number).toBeCloseTo(4 * at48, 9)
    expect(at48).toBeCloseTo(419.57, 2)
  })

  it('has no sample count at all with no delay to count', () => {
    const outputs = delayDistanceCalculator.evaluate({ delayMs: Number.NaN, distanceM: 3, speedMs: 343.2 })
    expect(outputs.samplesAt96k).toBeNull()
  })
})

describe('comb filtering', () => {
  const comb = (delayMs: number, secondLevelDb = 0) =>
    combFilterCalculator.evaluate({ delayMs, secondLevelDb, speedMs: 343.2 })

  /**
   * The teeth are evenly spaced in hertz, which is why a comb reads as a regular ripple on a linear
   * axis and as a crowding mess on a log one. First notch at half the spacing, then every 1/dt.
   */
  it('puts the first notch at half the spacing, and repeats from there', () => {
    const outputs = comb(1)
    expect(outputs.firstNotchHz).toBeCloseTo(500, 9)
    expect(outputs.spacingHz).toBeCloseTo(1000, 9)
    expect(outputs.firstPeakHz).toBeCloseTo(1000, 9)
  })

  it('moves the whole comb down as the delay grows', () => {
    expect(comb(10).firstNotchHz).toBeCloseTo(50, 9)
    expect(comb(0.1).firstNotchHz).toBeCloseTo(5000, 9)
  })

  it('reports the path difference the delay came from', () => {
    // A millisecond is 34 cm, which is the figure worth carrying around.
    expect(comb(1).pathDifferenceM).toBeCloseTo(0.3432, 4)
  })

  /**
   * The depth is set by how closely the two arrivals match, not by the delay — which is the thing
   * that tells a room from a wiring fault. A reflection 10 dB down only digs a 3.3 dB notch.
   */
  it('digs a shallow notch for a quiet second arrival and a deep one for a matched pair', () => {
    expect(comb(1, -10).depthDb).toBeCloseTo(-3.3018, 4)
    expect(comb(1, -10).peakDb).toBeCloseTo(2.3866, 4)
    expect(comb(1, -20).depthDb).toBeCloseTo(-0.9151, 4)
  })

  it('says so for two equal arrivals rather than reporting a finite depth', () => {
    expect(comb(1, 0).depthDb).toBeNull()
    expect(comb(1, 0).peakDb).toBeCloseTo(6.0206, 4)
    expect(combFilterCalculator.note!({ delayMs: 1, secondLevelDb: 0, speedMs: 343.2 })).toContain('cancel completely')
  })

  it('refuses a second arrival louder than the first', () => {
    const values = { delayMs: 1, secondLevelDb: 3, speedMs: 343.2 }
    expect(combFilterCalculator.refusal!(values)).toContain('cannot be louder')
  })
})
