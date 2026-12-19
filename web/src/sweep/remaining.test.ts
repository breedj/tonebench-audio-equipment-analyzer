import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_INPUT_RANGES_DBV,
  DEFAULT_OUTPUT_RANGES_DBV,
  outputRangeFor,
  predictedNoiseFloors,
  inputRangeFor,
  ladderOutputDbv,
  NOISE_FLOOR_RECORD_SECONDS,
  predictedInputRanges,
  settleSecondsFor,
  steppedPassSeconds,
  steppedPointWeights,
  sweepOverheadSeconds,
} from './estimate'
import { adaptiveSampleRateHz, steppedGridHz } from './points'
import { createRemainingTracker, formatRemaining } from './remaining'

const read = (...path: string[]) => readFileSync(resolve(import.meta.dirname, '..', ...path), 'utf8')

describe('time remaining, measured from the run', () => {
  function tracker() {
    let now = 0
    const t = createRemainingTracker(() => now)
    t.reset()
    return { t, at: (ms: number) => (now = ms) }
  }

  it('says nothing until two points have been timed', () => {
    const { t, at } = tracker()
    at(1000)
    t.point(0)
    at(3000)
    t.point(1)
    expect(t.estimate(3000, 10)).toBeNull()
    at(5000)
    t.point(2)
    expect(t.estimate(5000, 10)).not.toBeNull()
  })

  it('is the rate the points have actually run at, times the points still to go, counting down between them', () => {
    const { t, at } = tracker()
    at(10_000) // the probe and the range search went before this: they are not a point's time
    t.point(0)
    at(12_000)
    t.point(1)
    at(14_000)
    t.point(2)
    // 2 s a point, 8 points to go.
    expect(t.estimate(14_000, 10)).toBeCloseTo(16, 9)
    // Half a second later, the same rate with half a second spent.
    expect(t.estimate(14_500, 10)).toBeCloseTo(15.5, 9)
    // And never below zero, a point that runs long being late rather than negative.
    expect(t.estimate(60_000, 10)).toBe(0)
  })

  it('adds the passes of a list still to come, each as long as the last one took', () => {
    const { t, at } = tracker()
    // Pass 1: began at 0, three points 2 s apart from 4 s.
    at(4000); t.point(0)
    at(6000); t.point(1)
    at(8000); t.point(2)
    // Before any pass has ended, a pass is this one's course: 8 s spent + 14 s to go.
    expect(t.estimate(8000, 9, 2)).toBeCloseTo(14 + 2 * 22, 9)

    at(30_000)
    t.nextPass() // pass 1 took 30 s
    at(34_000); t.point(0)
    at(37_000); t.point(1)
    at(40_000); t.point(2)
    // 3 s a point now, 7 to go; one more pass of 30 s after this.
    expect(t.estimate(40_000, 9, 1)).toBeCloseTo(21 + 30, 9)
  })

  it('takes a count that went backwards as a new pass rather than a negative rate', () => {
    const { t, at } = tracker()
    at(0); t.point(5)
    at(1000); t.point(6)
    at(2000); t.point(7)
    at(3000); t.point(0)
    expect(t.estimate(3000, 10)).toBeNull()
  })

  it('measures the rate in predicted work when the points are weighted, so a slow start does not inflate the rest', () => {
    // Ten points, the first five four times the cost of the last five -- the bottom of an adaptive
    // sweep against the top. Timed at 4 s a heavy point.
    const { t, at } = tracker()
    t.setWeights([4, 4, 4, 4, 4, 1, 1, 1, 1, 1])
    at(0); t.point(0)
    at(4000); t.point(1)
    at(8000); t.point(2)
    // Three heavy points and five light ones to go: 12 + 5 s, where the unweighted rate says 32.
    expect(t.estimate(8000, 10)).toBeCloseTo(17, 9)
  })

  it('treats the points as alike without weights, with weights it cannot use, and after a reset', () => {
    const { t, at } = tracker()
    t.setWeights([1, 0, 1])
    at(0); t.point(0)
    at(2000); t.point(1)
    at(4000); t.point(2)
    expect(t.estimate(4000, 10)).toBeCloseTo(16, 9)

    t.setWeights([4, 1])
    t.reset()
    at(10_000); t.point(0)
    at(12_000); t.point(1)
    at(14_000); t.point(2)
    expect(t.estimate(14_000, 10)).toBeCloseTo(16, 9)
  })

  it('counts a point past the end of its weights as their mean', () => {
    const { t, at } = tracker()
    t.setWeights([2, 2])
    at(0); t.point(0)
    at(2000); t.point(1)
    at(4000); t.point(2)
    expect(t.estimate(4000, 4)).toBeCloseTo(4, 9)
  })

  it('weights an adaptive stepped run by the panel estimate’s own arithmetic, and a fixed one not at all', () => {
    const rate = adaptiveSampleRateHz(20000, 1)
    const grid = steppedGridHz(20, 20000, 3, rate)
    const settle = settleSecondsFor(300)
    const weights = steppedPointWeights(grid, rate, 4, settle, true)!
    expect(weights).toHaveLength(grid.length)
    // The bottom of the band costs far more than the top -- which is the whole reason for weights.
    expect(weights[0] / weights[weights.length - 1]).toBeGreaterThan(5)
    // And one pass of them is the estimate the panel shows, point for point.
    const pass = steppedPassSeconds({
      gridHz: grid, adaptive: true, sampleRateHz: rate, fixedFftSize: 131072, averageCount: 4,
      settleSeconds: settle, startHz: 20, endHz: 20000,
    })
    expect(weights.reduce((a, w) => a + w, 0)).toBeCloseTo(pass, 9)
    expect(steppedPointWeights(grid, rate, 4, settle, true, 'stepped', 2)).toHaveLength(2 * grid.length)
    expect(steppedPointWeights(grid, rate, 4, settle, false)).toBeNull()
    expect(steppedPointWeights(null, rate, 4, settle, true)).toBeNull()
  })

  it('is worded as the estimate it is', () => {
    expect(formatRemaining(null)).toBe('')
    expect(formatRemaining(4)).toBe('a few seconds left')
    expect(formatRemaining(44)).toBe('about 40 s left')
    expect(formatRemaining(46)).toBe('about 50 s left')
    expect(formatRemaining(125)).toBe('about 2 min left')
    expect(formatRemaining(14 * 60 + 40)).toBe('about 15 min left')
  })

  it('is on the status strip of both sweep screens', () => {
    const app = read('App.vue')
    expect(app).toContain('isImdSweep.value ? imdSweep.remainingLabel.value : thdSweepRemainingLabel.value')
    // The chart card's strip (ThdSweepChart `chrome`) since the icon-rail port, 2026-12-09.
    expect(app).toContain('if (sweepRunning.value && sweepRemainingLabel.value) parts.push(sweepRemainingLabel.value)')
    expect(app).toContain(':run-settings="sweepRunSettings"')
  })
})

describe('the panels’ estimate counts what a run spends outside its points', () => {
  it('picks the input range the server would: the first rung at or above the level plus 5 dB', () => {
    expect(inputRangeFor(-20)).toBe(0)
    expect(inputRangeFor(-5)).toBe(0)
    expect(inputRangeFor(-4.9)).toBe(6)
    expect(inputRangeFor(10)).toBe(18)
    expect(inputRangeFor(60)).toBe(42)
  })

  it('counts one noise floor per input range a ladder uses', () => {
    // 1 mV to 7 V at the output: -60 dBV to +16.9 dBV, which crosses 0, 6, 12, 18 and 24.
    expect(predictedInputRanges([-60, -40, -20, 0, 6, 12, 16.9])).toBe(5)
    expect(predictedInputRanges([-30, -20])).toBe(1)
    expect(predictedInputRanges([])).toBe(1)
    expect(predictedInputRanges([0, 10], [0])).toBe(1)
    expect(DEFAULT_INPUT_RANGES_DBV).toEqual([0, 6, 12, 18, 24, 30, 36, 42])
  })

  it("picks OutputRangeSelector's rung: the first at or above the level plus 2 dB", () => {
    expect(outputRangeFor(-14)).toBe(-12)
    expect(outputRangeFor(-13.9)).toBe(-2)
    expect(outputRangeFor(-4)).toBe(-2)
    expect(outputRangeFor(6)).toBe(8)
    expect(outputRangeFor(6.1)).toBe(18)
    expect(outputRangeFor(30)).toBe(18)
    expect(DEFAULT_OUTPUT_RANGES_DBV).toEqual([-12, -2, 8, 18])
  })

  it('counts one noise floor per pair of input and output range a ladder uses', () => {
    // The DAC's noise moves with the output range, so a run that never leaves the 0 dBV input
    // range still takes a floor per output rung it plays on: -30 on -12, -10 and -5 on -2.
    expect(predictedNoiseFloors([-30, -10, -5])).toBe(2)
    expect(predictedInputRanges([-30, -10, -5])).toBe(1)
    // Where both move together, as up a loopback ladder, the pairs are the input ranges.
    expect(predictedNoiseFloors([-60, -40, -20, 0, 6, 12, 16.9])).toBe(5)
    expect(predictedNoiseFloors([])).toBe(1)
    // A bench with one output range takes one floor per input range, as before.
    expect(predictedNoiseFloors([-30, -10, -5, 10], undefined, [8])).toBe(predictedInputRanges([-30, -10, -5, 10]))
  })

  it('reads an output power ladder through the load', () => {
    // 1 W into 8 ohms is 2.83 V, 9.03 dBV.
    expect(ladderOutputDbv([1], true, 8)[0]).toBeCloseTo(9.031, 3)
    expect(ladderOutputDbv([1], false, 8)[0]).toBeCloseTo(0, 9)
  })

  it('costs a noise floor its averaged ceiling record, and an output-referred run its level search', () => {
    const base = { measureNoiseFloor: true, noiseFloorRanges: 2, outputReferred: false, probeRecordSeconds: 0.1, averageCount: 3, hopFraction: 0.5, settleSeconds: 0.1 }
    // 2 floors × (0.1 s settle + 0.6827 s × (1 + 2 × 0.5))
    expect(sweepOverheadSeconds(base)).toBeCloseTo(2 * (0.1 + NOISE_FLOOR_RECORD_SECONDS * 2), 9)
    expect(sweepOverheadSeconds({ ...base, measureNoiseFloor: false })).toBe(0)
    // Four search captures of settle + record.
    expect(sweepOverheadSeconds({ ...base, measureNoiseFloor: false, outputReferred: true })).toBeCloseTo(4 * 0.2, 9)
  })

  it('is what all three panels add, and the frequency panel counts once per level of a list', () => {
    for (const panel of ['AmplitudeSweepConfigPanel.vue', 'ImdSweepConfigPanel.vue']) {
      const text = read('components', panel)
      expect(text).toContain('+ overheadSeconds.value')
      expect(text).toContain('props.inputRangesDbv')
    }
    const frequency = read('components', 'SweepConfigPanel.vue')
    expect(frequency).toContain('formatDuration(passSeconds.value * runLevels.value.length)')
    expect(read('App.vue').match(/:input-ranges-dbv="ranges\?\.inputRangesDbv"/g)?.length).toBe(2)
  })
})
