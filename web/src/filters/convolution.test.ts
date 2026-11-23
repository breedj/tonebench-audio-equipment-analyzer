import { beforeEach, describe, expect, it } from 'vitest'
import type { ConvolutionSpec } from './biquad'
import { blockTransfer, blockResponder } from './graph'
import {
  cachedKernel,
  clearKernelCache,
  DEFAULT_MAX_TAPS,
  kernelFileName,
  kernelKey,
  kernelLengthMs,
  kernelOnsetMs,
  kernelTransferAt,
  kernelVersion,
  MAX_MAX_TAPS,
  MIN_MAX_TAPS,
  rememberKernel,
  resolveMaxTaps,
  type LoadedKernel,
} from './convolution'

const SPEC: ConvolutionSpec = {
  path: 'cabinet.wav',
  channel: 'Left',
  maxTaps: 2048,
  normalise: true,
}

function kernel(taps: number[], sampleRateHz = 48000): LoadedKernel {
  return {
    path: SPEC.path,
    taps,
    sampleRateHz,
    sourceRateHz: sampleRateHz,
    sourceFrames: taps.length,
    truncated: false,
    fadedTaps: 0,
    normalisationDb: 0,
    peakTapIndex: 0,
  }
}

describe('a loaded impulse response', () => {
  beforeEach(clearKernelCache)

  // ----------------------------------------------------------------- the transfer

  /**
   * A one-tap kernel is a flat gain at every frequency — the simplest claim about a kernel that is
   * not a claim about its own numbers.
   */
  it('reads a one-tap kernel as a flat gain', () => {
    for (const freqHz of [20, 1000, 15000]) {
      const { re, im } = kernelTransferAt([0.5], freqHz, 48000)
      expect(20 * Math.log10(Math.hypot(re, im))).toBeCloseTo(-6.0206, 4)
    }
  })

  /**
   * Two taps one sample apart are a comb whose magnitude is |cos(pi f / fs)| — so this is checked
   * against the formula rather than against a recorded figure.
   */
  it('puts a two-tap comb\u2019s nulls where the arithmetic says', () => {
    const rate = 48000
    const db = (f: number) => {
      const { re, im } = kernelTransferAt([0.5, 0.5], f, rate)
      return 20 * Math.log10(Math.max(Math.hypot(re, im), 1e-300))
    }

    expect(db(0)).toBeCloseTo(0, 9)
    expect(db(rate / 4)).toBeCloseTo(-3.0103, 4)
    expect(db(rate / 2)).toBeLessThan(-250)
  })

  /**
   * The phase is the kernel's own, which is the whole difference from the designed FIR beside it.
   *
   * <p>A pure delay of n samples is `-360 n f / fs` degrees, so a kernel that is one tap at index 3
   * has a phase that is a known straight line — and a reader of it that assumed symmetry (the
   * shortcut `fir.ts` is allowed) would answer a quarter of that.</p>
   */
  it('reports the kernel\u2019s own phase rather than assuming it is linear', () => {
    const rate = 48000
    const taps = [0, 0, 0, 1]

    for (const freqHz of [500, 3000, 11000]) {
      const { re, im } = kernelTransferAt(taps, freqHz, rate)
      const degrees = (Math.atan2(im, re) * 180) / Math.PI
      const wanted = (((-360 * 3 * freqHz) / rate) % 360 + 540) % 360 - 180
      expect(degrees).toBeCloseTo(wanted, 6)
      // And the magnitude is untouched: a delay only moves phase.
      expect(Math.hypot(re, im)).toBeCloseTo(1, 9)
    }
  })

  /** An empty kernel is unity, which is what a block with no file has to be. */
  it('reads an empty kernel as unity', () => {
    const { re, im } = kernelTransferAt([], 1000, 48000)
    expect(re).toBe(0)
    expect(im).toBe(0)
  })

  // ----------------------------------------------------------------- the cache

  /**
   * The key carries the rate, because the kernel is resampled: the same file at two rates is two
   * different filters, and a curve drawn from the wrong one is a filter the analyzer is not
   * running.
   */
  it('keys a kernel by the file, how it is read, and the rate', () => {
    expect(kernelKey(SPEC, 48000)).toBe(kernelKey({ ...SPEC }, 48000))
    expect(kernelKey(SPEC, 48000)).not.toBe(kernelKey(SPEC, 192000))
    expect(kernelKey(SPEC, 48000)).not.toBe(kernelKey({ ...SPEC, channel: 'Right' }, 48000))
    expect(kernelKey(SPEC, 48000)).not.toBe(kernelKey({ ...SPEC, maxTaps: 512 }, 48000))
    expect(kernelKey(SPEC, 48000)).not.toBe(kernelKey({ ...SPEC, normalise: false }, 48000))
    expect(kernelKey(SPEC, 48000)).not.toBe(kernelKey({ ...SPEC, path: 'other.wav' }, 48000))
  })

  /** An unstated limit is read as the default rather than as the shortest kernel offered. */
  it('resolves the tap limit, reading an unstated one as the default', () => {
    expect(resolveMaxTaps(0)).toBe(DEFAULT_MAX_TAPS)
    expect(resolveMaxTaps(Number.NaN)).toBe(DEFAULT_MAX_TAPS)
    expect(resolveMaxTaps(1)).toBe(MIN_MAX_TAPS)
    expect(resolveMaxTaps(1e9)).toBe(MAX_MAX_TAPS)
    expect(resolveMaxTaps(1024)).toBe(1024)
  })

  it('answers undefined before anything has been fetched, and the kernel after', () => {
    expect(cachedKernel(SPEC, 48000)).toBeUndefined()
    rememberKernel(SPEC, 48000, kernel([1, -0.5]))
    expect(cachedKernel(SPEC, 48000)).toMatchObject({ taps: [1, -0.5] })
    // And not for another rate, which is another kernel.
    expect(cachedKernel(SPEC, 192000)).toBeUndefined()
  })

  /**
   * A failure is cached as its message, or a chain holding a file that has gone would ask for it
   * again on every redraw — and the curve redraws on every slider step of every other block.
   */
  it('caches a failure as its message', () => {
    rememberKernel(SPEC, 48000, 'The file is no longer there: cabinet.wav')
    expect(cachedKernel(SPEC, 48000)).toBe('The file is no longer there: cabinet.wav')
  })

  it('answers undefined for a block with no file at all', () => {
    expect(cachedKernel({ ...SPEC, path: '' }, 48000)).toBeUndefined()
    expect(cachedKernel(undefined, 48000)).toBeUndefined()
  })

  /**
   * The cache is bounded, because each entry is up to 8192 doubles: a session that tries a folder
   * of cabinet responses would otherwise keep every one of them.
   */
  it('evicts the oldest entry past its limit', () => {
    for (let i = 0; i < 20; i++)
      rememberKernel({ ...SPEC, path: `ir-${i}.wav` }, 48000, kernel([1]))

    expect(cachedKernel({ ...SPEC, path: 'ir-0.wav' }, 48000)).toBeUndefined()
    expect(cachedKernel({ ...SPEC, path: 'ir-19.wav' }, 48000)).toMatchObject({ taps: [1] })
  })

  /**
   * The counter is what makes a curve redraw when a kernel lands.
   *
   * <p>The cache itself is a plain Map and has to be — it is read inside `blockTransfer`, per
   * frequency per redraw, and must not register a reactive dependency per tap. So the reactivity is
   * this one counter, and a fetch that lands is the only thing that changes what the cache
   * answers.</p>
   */
  it('bumps a version when a kernel lands, so a curve computed from it redraws', () => {
    const before = kernelVersion.value
    rememberKernel(SPEC, 48000, kernel([1]))
    expect(kernelVersion.value).toBeGreaterThan(before)

    const after = kernelVersion.value
    clearKernelCache()
    expect(kernelVersion.value).toBeGreaterThan(after)
  })

  // ----------------------------------------------------------------- through the block seam

  /**
   * A block whose kernel is in hand draws the kernel's response, and one whose kernel is not draws
   * unity — the same answer the server gives a block whose taps it could not fill, so the curve and
   * the filter agree about a block that is not there.
   */
  it('draws the kernel when it is in hand and unity when it is not', () => {
    const block = { kind: 'convolution' as const, frequencyHz: 0, q: 0.707, gainDb: 0, order: 2, convolution: SPEC }

    expect(blockResponder(block, 48000)(1000).magnitudeDb).toBeCloseTo(0, 9)

    rememberKernel(SPEC, 48000, kernel([0.5]))
    expect(blockResponder(block, 48000)(1000).magnitudeDb).toBeCloseTo(-6.0206, 4)

    // A failure is unity too: the block does nothing, and the card is what says why.
    clearKernelCache()
    rememberKernel(SPEC, 48000, 'gone')
    expect(blockResponder(block, 48000)(1000).magnitudeDb).toBeCloseTo(0, 9)
  })

  /** A bypassed block is unity whatever is loaded, like every other kind. */
  it('reads a bypassed block as unity whatever is loaded', () => {
    rememberKernel(SPEC, 48000, kernel([0.5]))
    const transfer = blockTransfer(
      { kind: 'convolution', frequencyHz: 0, q: 0.707, gainDb: 0, order: 2, convolution: SPEC, bypassed: true },
      48000,
    )

    expect(transfer(1000)).toEqual({ re: 1, im: 0 })
  })

  // ----------------------------------------------------------------- what the card reads

  it('reads a kernel\u2019s length and onset as times', () => {
    const loaded = kernel(new Array(480).fill(0), 48000)
    expect(kernelLengthMs(loaded)).toBeCloseTo(10, 9)
    expect(kernelOnsetMs({ ...loaded, peakTapIndex: 96 })).toBeCloseTo(2, 9)
  })

  it('shortens a path to its file name, whichever separator it uses', () => {
    expect(kernelFileName('C:\\bench\\irs\\cabinet.wav')).toBe('cabinet.wav')
    expect(kernelFileName('/home/joost/irs/cabinet.wav')).toBe('cabinet.wav')
    expect(kernelFileName('cabinet.wav')).toBe('cabinet.wav')
    expect(kernelFileName('')).toBeNull()
    expect(kernelFileName(undefined)).toBeNull()
  })
})
