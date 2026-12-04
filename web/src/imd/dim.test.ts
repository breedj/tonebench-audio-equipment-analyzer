import { describe, expect, it } from 'vitest'
import fixture from './dim.fixture.json'
import { dimAmplitudeSumFactor, dimComb, dimTones, imdPreset, squareHarmonicCount, squarePeakFactor } from './presets'

/**
 * The client half of the DIM agreement test.
 *
 * <p>The FFT screen builds the DIM comb here and the IMD sweep builds it in
 * `Tonebench.Dsp.DimStimulus`. The fixture is written by `DimStimulusFixtureTests` from the C#
 * that is played, and this asserts the browser's comb against it to 1e-9 dB -- the same formulas
 * in the same order, so anything beyond double rounding is a real difference. If it fails, run
 * the .NET tests first: the C# side rewrites the fixture when its own arithmetic has changed.</p>
 */
describe('the DIM comb agrees with Tonebench.Dsp.DimStimulus', () => {
  it('has cases to compare', () => {
    expect(fixture.cases.length).toBeGreaterThanOrEqual(4)
  })

  for (const c of fixture.cases) {
    it(`${c.lowHz} Hz square to ${c.cornerHz} Hz + ${c.highHz} Hz at ${c.ratio}:1, ${c.sineEquivalentDbv} dBV`, () => {
      expect(squareHarmonicCount(c.lowHz, c.cornerHz)).toBe(c.harmonics)
      expect(squarePeakFactor(c.harmonics)).toBeCloseTo(c.peakFactor, 12)

      const comb = dimComb(c.lowHz, c.highHz, c.ratio, c.cornerHz, c.sineEquivalentDbv)
      expect(comb).toHaveLength(c.tones.length)
      comb.forEach((tone, i) => {
        const expected = c.tones[i]!
        expect(tone.freqHz).toBe(expected.freqHz)
        expect(Math.abs(tone.ampDbv - expected.ampDbv)).toBeLessThan(1e-9)
        expect(tone.phaseRad).toBe(expected.phaseRad)
      })
    })
  }

  it('is what the FFT screen stages, to the 0.01 dB its level boxes hold', () => {
    const dim = imdPreset('Dim')
    const standard = fixture.cases.find((c) => c.lowHz === 3150 && c.cornerHz === 30000 && c.sineEquivalentDbv === 0)!
    dimTones(dim, 0).forEach((tone, i) => {
      expect(tone.freqHz).toBe(standard.tones[i]!.freqHz)
      expect(Math.abs(tone.ampDbv - standard.tones[i]!.ampDbv)).toBeLessThanOrEqual(0.005)
    })
  })

  it('caps a DIM level 4.81 dB under the ceiling, the range being chosen from summed amplitudes', () => {
    expect(dimAmplitudeSumFactor(imdPreset('Dim'))).toBeCloseTo(1.7398, 4)
  })
})
