import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ScopeChannelSlice, ScopeRecordResponse } from '../api/client'
import { scopeAutoset } from './autoset'
import { levelFromTrace, levelOnTrace, triggerLevelOffsetV } from './triggerOffset'

/** A record whose two inputs had these means removed — the QA403's own, as measured. */
function record(leftMeanV: number | undefined, rightMeanV: number | undefined, rolled = false): ScopeRecordResponse {
  const slice = (channel: number, removedMeanV: number | undefined) =>
    ({ channel, removedMeanV }) as unknown as ScopeChannelSlice
  return { rolled, channels: [slice(0, leftMeanV), slice(1, rightMeanV)] } as unknown as ScopeRecordResponse
}

const QA403 = record(-0.00457, -0.00656)

describe('the offset between a trigger level and the drawn trace', () => {
  it('is the mean removed from the channel the trigger watches', () => {
    expect(triggerLevelOffsetV(QA403, 'ChannelA', false)).toBe(-0.00457)
    expect(triggerLevelOffsetV(QA403, 'ChannelB', false)).toBe(-0.00656)
  })

  it('draws a 0 V level where the trace really crosses it', () => {
    // The bench figure: on the left input the trace read +4.57 mV at the trigger instant with the
    // level at 0, so that is where the line belongs.
    const offset = triggerLevelOffsetV(QA403, 'ChannelA', false)
    expect(levelOnTrace(0, offset)).toBeCloseTo(0.00457, 12)
    expect(levelOnTrace(0.005, offset)).toBeCloseTo(0.00957, 12)
  })

  it('turns a height read off the trace back into the level that fires there', () => {
    const offset = triggerLevelOffsetV(QA403, 'ChannelB', false)
    for (const level of [-0.25, 0, 0.0031, 1.5]) {
      expect(levelFromTrace(levelOnTrace(level, offset), offset)).toBeCloseTo(level, 12)
    }
    // The middle of a trace drawn symmetric about zero is a level of the input's own offset.
    expect(levelFromTrace(0, offset)).toBe(-0.00656)
  })

  it('is nothing with LF reject on, where the scanner has already lost the offset', () => {
    // Taking it off twice would move the line by the very error this removes.
    expect(triggerLevelOffsetV(QA403, 'ChannelA', true)).toBe(0)
    expect(triggerLevelOffsetV(QA403, 'ChannelB', true)).toBe(0)
  })

  it('is nothing for a source that is not one input', () => {
    expect(triggerLevelOffsetV(QA403, 'Math', false)).toBe(0)
    expect(triggerLevelOffsetV(QA403, 'Stimulus', false)).toBe(0)
  })

  it('is nothing for a rolling record, which no trigger placed', () => {
    expect(triggerLevelOffsetV(record(-0.00457, -0.00656, true), 'ChannelA', false)).toBe(0)
  })

  it('is nothing where there is no record, no such channel, or a record that does not say', () => {
    expect(triggerLevelOffsetV(null, 'ChannelA', false)).toBe(0)
    expect(triggerLevelOffsetV(undefined, 'ChannelB', false)).toBe(0)
    // A left-only capture has no right slice to read a mean from.
    const leftOnly = { rolled: false, channels: [{ channel: 0, removedMeanV: 0.001 }] } as unknown as ScopeRecordResponse
    expect(triggerLevelOffsetV(leftOnly, 'ChannelB', false)).toBe(0)
    // A response from before the field existed.
    expect(triggerLevelOffsetV(record(undefined, undefined), 'ChannelA', false)).toBe(0)
    expect(triggerLevelOffsetV(record(Number.NaN, 0), 'ChannelA', false)).toBe(0)
  })

  it('leaves a level alone when handed something that is not a number', () => {
    expect(levelOnTrace(0.2, Number.NaN)).toBe(0.2)
    expect(levelFromTrace(0.2, Number.POSITIVE_INFINITY)).toBe(0.2)
  })
})

describe('Autoset and the offset', () => {
  it('puts the trigger in the middle of the signal the trigger sees, not of the drawn trace', () => {
    // A 10 mV tone drawn symmetric about zero on an input whose offset is -4.57 mV.
    const drawn = { maxV: 0.01, minV: -0.01, frequencyHz: 1000 }
    expect(scopeAutoset(drawn)?.triggerLevelV).toBe(0)
    expect(scopeAutoset({ ...drawn, triggerLevelOffsetV: -0.00457 })?.triggerLevelV).toBeCloseTo(-0.00457, 6)
  })

  it('fits the vertical to the drawn trace whatever the offset is', () => {
    const drawn = { maxV: 0.01, minV: -0.01, frequencyHz: 1000 }
    const plain = scopeAutoset(drawn)
    const shifted = scopeAutoset({ ...drawn, triggerLevelOffsetV: -0.00457 })
    expect(shifted?.voltsPerDivision).toBe(plain?.voltsPerDivision)
    expect(shifted?.offsetV).toBe(plain?.offsetV)
    expect(shifted?.timePerDivisionS).toBe(plain?.timePerDivisionS)
  })
})

/**
 * The wiring, read as text: a conversion that exists and is not applied passes every test above.
 * Each of these is one of the places a level meets the picture.
 */
describe('every place a trigger level meets the picture uses the offset', () => {
  const read = (...parts: string[]) => readFileSync(resolve(import.meta.dirname, '..', ...parts), 'utf8')
  const chart = read('components', 'OscilloscopeScreenChart.vue')
  const panel = read('components', 'ScopeConfigPanel.vue')
  const app = read('App.vue')

  it('the chart draws the line, the band and both window bounds on the trace', () => {
    expect(chart).toContain('triggerIndicator(tracedLevelV.value,')
    expect(chart).toMatch(/windowIndicator\(\s*tracedLevelV\.value,\s*levelOnTrace\(props\.triggerLevelLowV \?\? 0, levelOffsetV\.value\),/)
  })

  it('a dragged level is converted back before it is written', () => {
    expect(chart).toMatch(/triggerLevelV\.value = roundVoltsForWindow\(\s*levelFromTrace\(volts, levelOffsetV\.value\),/)
  })

  it('the chart redraws when the offset moves, which it does when a record arrives', () => {
    const watcher = chart.slice(chart.indexOf('// The trigger line and its band are draw-hook state too'))
    expect(watcher.slice(0, watcher.indexOf('syncHandle()'))).toContain('levelOffsetV.value,')
  })

  it('the 50 % button adds it back', () => {
    expect(panel).toContain('levelFromTrace((max + min) / 2, props.triggerLevelOffsetV ?? 0)')
  })

  it('the panel says when LF reject changes, since that is what switches the offset off', () => {
    expect(panel).toContain("emit('lfRejectChange', on)")
    expect(app).toContain('@lf-reject-change="scopeTriggerLfReject = $event"')
  })

  it('App.vue hands one figure to the chart, the panel, Autoset and a report', () => {
    expect(app).toContain('triggerLevelOffsetV(scopeRecord.value ?? scopeOverview.value, scopeTriggerSource.value, scopeTriggerLfReject.value)')
    expect(app.match(/:trigger-level-offset-v="scopeTriggerLevelOffsetV"/g)?.length).toBe(2)
    expect(app.match(/triggerLevelOffsetV: scopeTriggerLevelOffsetV\.value,/g)?.length).toBe(2)
  })
})
