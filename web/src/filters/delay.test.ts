import { describe, expect, it } from 'vitest'
import {
  DELAY_TAPS,
  MAX_DELAY_SECONDS,
  delayKernel,
  delayTransferAt,
  realisedDelaySeconds,
  resolveDelay,
} from './delay'

/**
 * The browser's copy of `DelayStage`, against closed forms.
 *
 * <p>The agreement fixture pins these answers to the C#, which is what makes two implementations
 * honest — but a fixture says only that the two agree, never that either is right. So these are
 * closed forms: a delay's magnitude is 1 and its phase is <code>−ωτ</code>, exactly, wherever no
 * kernel is involved; the kernel's weights sum to 1; and the realised delay is what the three
 * branches say it is.</p>
 */
describe('delay', () => {
  const RATE = 48000

  describe('resolveDelay', () => {
    it('is exact and kernel-free for a whole number of samples', () => {
      const { ringSamples, kernel, realisedSeconds } = resolveDelay(64 / RATE, RATE)
      expect(ringSamples).toBe(64)
      expect(kernel).toEqual([1])
      expect(realisedSeconds).toBeCloseTo(64 / RATE, 12)
    })

    it('carries a fraction once there is room to centre a kernel', () => {
      const { ringSamples, kernel, realisedSeconds } = resolveDelay(40.25 / RATE, RATE)
      expect(kernel).toHaveLength(DELAY_TAPS * 2)
      // The ring delays by `whole - (Taps - 1)` and the kernel's own delay makes up the rest.
      expect(ringSamples).toBe(40 - DELAY_TAPS + 1)
      expect(realisedSeconds).toBeCloseTo(40.25 / RATE, 12)
    })

    it('rounds a delay too short to carry a fraction, which is the one limitation', () => {
      // A windowed-sinc interpolator is centred, so below its own half-length there is nowhere to
      // put it. Half a sample of error at worst, and the card says what was applied.
      expect(realisedDelaySeconds(7.4 / RATE, RATE)).toBeCloseTo(7 / RATE, 12)
      expect(realisedDelaySeconds(7.6 / RATE, RATE)).toBeCloseTo(8 / RATE, 12)
      expect(resolveDelay(7.4 / RATE, RATE).kernel).toEqual([1])
    })

    it('moves the whole sample with the kernel at the top of a fraction', () => {
      // The kernel answers a single tap at either end of its range, and at the TOP end that tap is
      // one sample later than the floor -- so 40.9999 samples is 41, not 40.
      expect(realisedDelaySeconds(40.9999 / RATE, RATE)).toBeCloseTo(41 / RATE, 12)
      expect(realisedDelaySeconds(40.0001 / RATE, RATE)).toBeCloseTo(40 / RATE, 12)
    })

    it('answers nothing for a delay of nothing, rather than a pass-through kernel', () => {
      for (const asked of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(resolveDelay(asked, RATE).realisedSeconds).toBe(0)
      }
      // And for a rate of nothing, which the editor can be in before a device has reported one.
      expect(resolveDelay(0.001, 0).realisedSeconds).toBe(0)
    })

    it('is bounded', () => {
      expect(realisedDelaySeconds(MAX_DELAY_SECONDS * 10, RATE)).toBeCloseTo(MAX_DELAY_SECONDS, 6)
    })
  })

  describe('delayKernel', () => {
    it('is a single tap at either end of its range', () => {
      expect(delayKernel(0)).toEqual([1])
      expect(delayKernel(1)).toEqual([1])
      expect(delayKernel(Number.NaN)).toEqual([1])
    })

    it('sums to one, which is what holds a constant at its own level', () => {
      for (const fraction of [0.1, 0.25, 0.5, 0.75, 0.9]) {
        const sum = delayKernel(fraction).reduce((a, b) => a + b, 0)
        expect(sum).toBeCloseTo(1, 12)
      }
    })

    it('is symmetric about the half-sample point', () => {
      // A fraction of a half puts the kernel exactly between two samples, so its weights mirror --
      // which is the one property of the Lanczos window that is checkable by eye.
      const half = delayKernel(0.5)
      for (let k = 0; k < half.length; k++) {
        expect(half[k]).toBeCloseTo(half[half.length - 1 - k], 12)
      }
    })
  })

  describe('delayTransferAt', () => {
    it('is exactly unity magnitude and minus omega tau for a whole number of samples', () => {
      const samples = 96
      for (const freqHz of [100, 1000, 20000]) {
        const { re, im } = delayTransferAt(samples / RATE, freqHz, RATE)
        expect(Math.hypot(re, im)).toBeCloseTo(1, 12)

        const expected = (-2 * Math.PI * freqHz * samples) / RATE
        const wrapped = Math.atan2(Math.sin(expected), Math.cos(expected))
        expect(Math.atan2(im, re)).toBeCloseTo(wrapped, 10)
      }
    })

    it('reads the realised delay rather than the one asked for', () => {
      // 7.4 samples is rounded to 7, so its phase is 7 samples' worth -- which is what makes the
      // chart show the quantisation instead of hiding it behind a curve the filter does not have.
      const asked = 7.4 / RATE
      const { re, im } = delayTransferAt(asked, 1000, RATE)
      const seven = delayTransferAt(7 / RATE, 1000, RATE)
      expect(re).toBeCloseTo(seven.re, 12)
      expect(im).toBeCloseTo(seven.im, 12)
    })

    it('is nearly flat, and what error it has is a ripple rather than a roll-off', () => {
      // Measured rather than reasoned about, because the shape is not the one a truncated kernel
      // suggests: the error OSCILLATES in sign as the frequency rises -- 0.0008 dB at 4 kHz,
      // +0.0037 at 10 k, -0.079 at 20 k on 48 kS/s -- which is the truncation ripple, not a
      // corner. So there is no frequency past which it is monotonically worse, and the honest
      // bound is a ripple envelope that grows towards Nyquist.
      const droopAt = (freqHz: number, rate = RATE) => {
        const { re, im } = delayTransferAt(40.5 / rate, freqHz, rate)
        return 20 * Math.log10(Math.hypot(re, im))
      }

      expect(Math.abs(droopAt(100))).toBeLessThan(0.0001)
      expect(Math.abs(droopAt(4000))).toBeLessThan(0.001)
      expect(Math.abs(droopAt(10000))).toBeLessThan(0.005)
      expect(Math.abs(droopAt(20000))).toBeLessThan(0.1)

      // Signs either way across the band, which is the ripple stated as a test so a later reader
      // does not "fix" a figure that is larger at 10 kHz than at 20 somewhere else.
      expect(droopAt(10000)).toBeGreaterThan(0)
      expect(droopAt(20000)).toBeLessThan(0)

      // It is a property of the fraction of the rate rather than of the frequency, so the whole
      // audio band is inside the flat part at 192 kS/s -- the one thing a reader can do about it.
      // Asserted as a RATIO as well as a bound, which is the statement that survives the ripple:
      // 20 kHz is 0.42 of 48 kS/s and 0.10 of 192, and the same tone is better by more than an
      // order of magnitude at the higher rate.
      expect(Math.abs(droopAt(20000, 192000))).toBeLessThan(0.005)
      expect(Math.abs(droopAt(20000, 192000)) * 10).toBeLessThan(Math.abs(droopAt(20000)))
    })

    it('is unity where there is no delay to apply', () => {
      const { re, im } = delayTransferAt(0, 1000, RATE)
      expect(re).toBeCloseTo(1, 12)
      expect(im).toBeCloseTo(0, 12)
    })
  })
})
