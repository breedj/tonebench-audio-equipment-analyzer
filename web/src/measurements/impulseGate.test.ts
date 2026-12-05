import { describe, expect, it } from 'vitest'
import { impulseGateBoundsMs } from './impulseGate'

describe('impulseGateBoundsMs', () => {
  const fftSize = 65536
  const rateHz = 48000

  it("is the sweep gate's bound for a chirp: half way back to the second harmonic", () => {
    const { preMs, postMs } = impulseGateBoundsMs('Chirp', fftSize, rateHz, 2, 23520)
    const h2 = (fftSize * Math.LN2) / Math.log(23520 / 2)
    expect(preMs).toBeCloseTo((Math.floor(h2 / 2) * 1000) / rateHz, 9)
    expect(postMs).toBeCloseTo((fftSize / 2 / rateHz) * 1000, 9)
  })

  it.each(['PinkNoise', 'WhiteNoise', 'SpeechMale2011'] as const)('is the whole period for %s, which makes no packets', (stimulus) => {
    const { preMs, postMs } = impulseGateBoundsMs(stimulus, fftSize, rateHz, 2, 23520)
    expect(preMs).toBeCloseTo(((fftSize / 2 - 1) * 1000) / rateHz, 9)
    expect(postMs).toBeCloseTo((fftSize / 2 / rateHz) * 1000, 9)
    // Far wider than the sweep's in front, which is what held a noise run back.
    expect(preMs).toBeGreaterThan(impulseGateBoundsMs('Chirp', fftSize, rateHz, 2, 23520).preMs * 10)
  })

  it('does not depend on where a sweep that is not played would have started', () => {
    expect(impulseGateBoundsMs('PinkNoise', fftSize, rateHz, 2, 23520)).toEqual(impulseGateBoundsMs('PinkNoise', fftSize, rateHz, 200, 23520))
  })
})
