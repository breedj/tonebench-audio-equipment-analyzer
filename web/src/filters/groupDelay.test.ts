import { describe, expect, it } from 'vitest'
import { blockTransfer, patchResponder, TERMINAL, type FilterWire } from './graph'
import { defaultBlock } from './chain'
import {
  DELAY_AXIS_EMPTY,
  delayAxisNeedsFit,
  fitDelayAxis,
  groupDelaySecondsAt,
} from './groupDelay'

const RATE = 192_000

/** A pure delay's group delay is the delay, at every frequency — the one closed form to pin to. */
function delayBlock(seconds: number) {
  const block = defaultBlock('delay', 1, RATE)
  return { ...block, delaySeconds: seconds }
}

describe('group delay', () => {
  it('reads a pure delay as its own delay, at every frequency', () => {
    // 1 ms is 192 whole samples at this rate, so the delay is exact rather than interpolated and
    // the expected figure is the setting itself.
    const transfer = blockTransfer(delayBlock(0.001), RATE)
    for (const freqHz of [20, 200, 1000, 5000, 20000, 60000]) {
      expect(groupDelaySecondsAt(transfer, freqHz)).toBeCloseTo(0.001, 9)
    }
  })

  it('is the sum of two delays in series, because a cascade multiplies', () => {
    const nodes = [
      { ...delayBlock(0.001), id: 1, x: 0, y: 0 },
      { ...delayBlock(0.0005), id: 2, x: 0, y: 0 },
    ]
    const wires: FilterWire[] = [
      { from: TERMINAL, to: 1 },
      { from: 1, to: 2 },
      { from: 2, to: TERMINAL },
    ]
    const { transferAt } = patchResponder(nodes, wires, RATE)
    expect(groupDelaySecondsAt(transferAt, 1000)).toBeCloseTo(0.0015, 9)
  })

  it('is zero for a block that only changes level', () => {
    const level = { ...defaultBlock('gain', 1, RATE), gainDb: -6 }
    expect(groupDelaySecondsAt(blockTransfer(level, RATE), 1000)).toBeCloseTo(0, 12)
  })

  it('is positive and peaks near the corner of a low-pass', () => {
    const block = { ...defaultBlock('lowpass', 1, RATE), frequencyHz: 1000, order: 4 }
    const transfer = blockTransfer(block, RATE)
    const atCorner = groupDelaySecondsAt(transfer, 1000)
    const wellBelow = groupDelaySecondsAt(transfer, 50)
    const wellAbove = groupDelaySecondsAt(transfer, 20000)
    expect(atCorner).toBeGreaterThan(0)
    // The passband delay of a Butterworth climbs to its corner and falls away beyond it, which is
    // the shape this view exists to show.
    expect(atCorner).toBeGreaterThan(wellBelow)
    expect(atCorner).toBeGreaterThan(wellAbove)
  })

  it('matches the analytic group delay of a one-pole low-pass', () => {
    // A first-order section's analog group delay is τ/(1+(ωτ)²) with τ = 1/(2πfc). The bilinear
    // design is not the analog filter, so this is asserted well below the corner where the two
    // agree -- which is the whole point: the figure is a real time, not an arbitrary scale.
    const fc = 2000
    const block = { ...defaultBlock('lowpass', 1, RATE), frequencyHz: fc, order: 1 }
    const transfer = blockTransfer(block, RATE)
    const tau = 1 / (2 * Math.PI * fc)
    for (const freqHz of [20, 100, 200]) {
      const w = 2 * Math.PI * freqHz
      const analytic = tau / (1 + (w * tau) ** 2)
      expect(groupDelaySecondsAt(transfer, freqHz)).toBeCloseTo(analytic, 7)
    }
  })

  it('answers nothing where the transfer is zero, rather than a number', () => {
    expect(groupDelaySecondsAt(() => ({ re: 0, im: 0 }), 1000)).toBeNaN()
    // A frequency of zero has no step to difference across.
    expect(groupDelaySecondsAt(() => ({ re: 1, im: 0 }), 0)).toBeNaN()
  })

  it('reads a linear-phase FIR as half its kernel, which is what the card prints', () => {
    const taps = 255
    const fir = { ...defaultBlock('response', 1, RATE), responseTaps: taps }
    const transfer = blockTransfer(fir, RATE)
    const expected = (taps - 1) / 2 / RATE
    // In the passband, where the kernel really is symmetric about its centre.
    expect(groupDelaySecondsAt(transfer, 1000)).toBeCloseTo(expected, 7)
  })
})

describe('the group-delay axis', () => {
  it('always contains zero, so a flat delay reads as flat', () => {
    const axis = fitDelayAxis([0.002, 0.002, 0.002])
    expect(axis.bottom).toBeLessThanOrEqual(0)
    expect(axis.top).toBeGreaterThanOrEqual(0.002)
  })

  it('snaps outward to a 1-2-5 rung', () => {
    const axis = fitDelayAxis([0, 0.0013])
    // 1.3 ms over eight lines wants 0.1625 ms, so the rung is 0.2 ms and the top rounds out to 1.4.
    expect(axis.step).toBeCloseTo(0.0002, 12)
    expect(axis.top).toBeCloseTo(0.0014, 12)
    expect(axis.bottom).toBeCloseTo(0, 12)
  })

  it('keeps a window for a curve that is exactly zero everywhere', () => {
    const axis = fitDelayAxis([0, 0, 0])
    expect(axis.top).toBeGreaterThan(axis.bottom)
  })

  it('leaves an unbounded delay out of the fit', () => {
    // A notch's delay is infinite at its own frequency; letting it decide the scale would flatten
    // everything else to a line.
    const axis = fitDelayAxis([0, 0.001, Number.NaN, Number.POSITIVE_INFINITY])
    expect(axis.top).toBeLessThan(0.01)
  })

  it('draws something when there is nothing to measure at all', () => {
    expect(fitDelayAxis([])).toEqual(DELAY_AXIS_EMPTY)
    expect(fitDelayAxis([Number.NaN])).toEqual(DELAY_AXIS_EMPTY)
  })

  it('holds while the curve stays inside the window, so the graticule does not hunt', () => {
    const axis = fitDelayAxis([0, 0.001])
    // The whole point of the dead band: a value that moved but is still well placed changes nothing.
    expect(delayAxisNeedsFit(axis, [0, 0.0009])).toBe(false)
    expect(delayAxisNeedsFit(axis, [0, 0.00095])).toBe(false)
  })

  it('refits when the curve leaves the window', () => {
    const axis = fitDelayAxis([0, 0.001])
    expect(delayAxisNeedsFit(axis, [0, 0.004])).toBe(true)
    expect(delayAxisNeedsFit(axis, [-0.004, 0])).toBe(true)
  })

  it('refits when the curve has shrunk into a line across the middle', () => {
    const axis = fitDelayAxis([0, 0.01])
    expect(delayAxisNeedsFit(axis, [0, 0.0001])).toBe(true)
  })

  it('applying a fit never asks for another one', () => {
    for (const values of [[0, 0.001], [-0.002, 0.003], [0, 0.04], [0.0005, 0.0005]]) {
      expect(delayAxisNeedsFit(fitDelayAxis(values), values), String(values)).toBe(false)
    }
  })

  it('leaves the axis alone when nothing can be measured, rather than collapsing it', () => {
    const axis = fitDelayAxis([0, 0.001])
    expect(delayAxisNeedsFit(axis, [Number.NaN, Number.NaN])).toBe(false)
  })
})
