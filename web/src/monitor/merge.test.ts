import { describe, expect, it } from 'vitest'
import type { MonitorPoint, MonitorStatus } from '../api/client'
import { mergeMonitorPoints } from './merge'

function point(t: number): MonitorPoint {
  return { elapsedS: t, left: null, right: null, inputRangeDbv: 0, suspect: false }
}

function answer(first: number, points: MonitorPoint[], generation = 1): MonitorStatus {
  return {
    running: true,
    phase: 'Sweeping',
    error: null,
    warning: null,
    stimulus: 'Tone',
    frequencyHz: 1000,
    sampleRateHz: 48000,
    fftSize: 32768,
    intervalS: 5,
    durationS: 0,
    generatorAmpDbv: -20,
    inputRangeDbv: 0,
    elapsedS: 0,
    pointCount: first + points.length,
    firstPointIndex: first,
    generation,
    points,
    rangeSteps: 0,
    discardedReadings: 0,
  }
}

describe('mergeMonitorPoints', () => {
  it('takes an answer from the start whole', () => {
    expect(mergeMonitorPoints([point(9)], 7, answer(0, [point(0), point(5)], 1))).toEqual([point(0), point(5)])
  })

  it('appends a continuation of what is held', () => {
    const held = [point(0), point(5)]
    expect(mergeMonitorPoints(held, 1, answer(2, [point(10)]))).toEqual([point(0), point(5), point(10)])
  })

  it('replaces from where the answer starts, if it starts inside what is held', () => {
    const held = [point(0), point(5), point(10)]
    expect(mergeMonitorPoints(held, 1, answer(2, [point(10), point(15)]))).toEqual([point(0), point(5), point(10), point(15)])
  })

  it('throws everything away when the readings have been replaced', () => {
    // A new run: the answer is clamped to the new run's count and would otherwise splice the old
    // run's first readings onto the new one's.
    expect(mergeMonitorPoints([point(0), point(5), point(10)], 1, answer(2, [], 2))).toBeNull()
  })

  it('throws everything away across a gap it cannot fill', () => {
    expect(mergeMonitorPoints([point(0)], 1, answer(3, [point(15)]))).toBeNull()
  })

  it('an answer with nothing new keeps what is held', () => {
    const held = [point(0), point(5)]
    expect(mergeMonitorPoints(held, 1, answer(2, []))).toEqual(held)
  })
})
