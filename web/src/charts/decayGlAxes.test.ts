import { describe, expect, it } from 'vitest'
import {
  DECAY_ARM_MAX,
  DECAY_ARM_MIN,
  decayAxisFontPx,
  decayAxisPlan,
  decayAxisTicks,
  decayDragCamera,
  decayWheelDistance,
  prettyStep,
  type DecayAxisLabelling,
  type DecayAxisRanges,
} from './decayGlAxes'

// The rules are vis-graph3d's, carried over when three.js replaced it (2026-12-09) so that every
// label of the 3D decay chart stays where a reader knew it. These pin them.

describe('prettyStep', () => {
  it('is the nearest of 1, 2 and 5 times a power of ten', () => {
    expect(prettyStep(1)).toBe(1)
    expect(prettyStep(1.4)).toBe(1)
    expect(prettyStep(1.6)).toBe(2)
    expect(prettyStep(3.4)).toBe(2)
    expect(prettyStep(3.6)).toBe(5)
    expect(prettyStep(12)).toBe(10)
    expect(prettyStep(0.032)).toBe(0.02)
  })

  it('answers 1 for a step it cannot make pretty', () => {
    expect(prettyStep(0)).toBe(1)
    expect(prettyStep(Number.NaN)).toBe(1)
  })
})

describe('decayAxisTicks', () => {
  it('puts a fixed step on every whole multiple inside the range — whole decades on a log axis', () => {
    // log10(20) … log10(20000): 100 Hz, 1 kHz and 10 kHz.
    expect(decayAxisTicks({ min: Math.log10(20), max: Math.log10(20000) }, 1)).toEqual([2, 3, 4])
  })

  it('divides an automatic axis into a pretty fifth of its range', () => {
    expect(decayAxisTicks({ min: -60, max: 0 })).toEqual([-60, -50, -40, -30, -20, -10, 0])
    expect(decayAxisTicks({ min: 0, max: 3 })).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3])
  })

  it('reads each tick to five figures, so a sum of tenths is not printed with its rounding', () => {
    for (const tick of decayAxisTicks({ min: 0, max: 1 }, 0.1)) expect(String(tick).length).toBeLessThanOrEqual(3)
  })

  it('gives nothing for a range that is not one', () => {
    expect(decayAxisTicks({ min: 5, max: 1 })).toEqual([])
    expect(decayAxisTicks({ min: Number.NaN, max: 1 })).toEqual([])
  })
})

const ranges: DecayAxisRanges = { x: { min: 1.3, max: 4.3 }, y: { min: -10, max: 0 }, z: { min: -40, max: 0 } }
const labelling: DecayAxisLabelling = {
  x: { label: 'Frequency (Hz)', step: 1, format: (v) => `${v}` },
  y: { label: 'Time (ms)', format: (v) => `${v}` },
  z: { label: 'dB', format: (v) => v.toFixed(0) },
}

describe('decayAxisPlan', () => {
  it('rules a floor grid line at every tick of either floor axis, at the floor', () => {
    const plan = decayAxisPlan(ranges, labelling, 1, 5)
    const xTicks = decayAxisTicks(ranges.x, 1).length
    const yTicks = decayAxisTicks(ranges.y).length
    expect(plan.grid).toHaveLength(xTicks + yTicks)
    for (const [from, to] of plan.grid) {
      expect(from[2]).toBe(ranges.z.min)
      expect(to[2]).toBe(ranges.z.min)
    }
  })

  it('draws the floor outline and the level axis up one corner', () => {
    const plan = decayAxisPlan(ranges, labelling, 1, 5)
    expect(plan.axes).toHaveLength(5)
    const vertical = plan.axes.filter(([a, b]) => a[0] === b[0] && a[1] === b[1])
    expect(vertical).toHaveLength(1)
    expect(vertical[0][0][2]).toBe(ranges.z.min)
    expect(vertical[0][1][2]).toBe(ranges.z.max)
  })

  it('labels the x ticks on the y edge the camera faces, and moves them as it turns past a quarter', () => {
    // arm.x = cos(h) > 0 puts the labels on y.min; < 0 on y.max.
    const front = decayAxisPlan(ranges, labelling, 0.5, 5).texts.filter((t) => !t.title && t.at[2] === ranges.z.min && t.at[1] === ranges.y.min)
    const back = decayAxisPlan(ranges, labelling, Math.PI - 0.5, 5).texts.filter((t) => !t.title && t.at[2] === ranges.z.min && t.at[1] === ranges.y.max)
    expect(front.length).toBeGreaterThan(0)
    expect(back.length).toBeGreaterThan(0)
  })

  it('turns the x labels a quarter when cos 2h > 0 and lays them flat otherwise, as vis-graph3d did', () => {
    const xLabels = (h: number) =>
      decayAxisPlan(ranges, labelling, h, 5).texts.filter((t) => !t.title && t.at[2] === ranges.z.min && decayAxisTicks(ranges.x, 1).includes(t.at[0]) && (t.at[1] === ranges.y.min || t.at[1] === ranges.y.max))
    expect(xLabels(0.2).every((t) => t.rotate)).toBe(true)
    expect(xLabels(1.0).every((t) => !t.rotate)).toBe(true)
  })

  it('puts a level tick, its mark and its label at every level tick, the mark the margin long', () => {
    const plan = decayAxisPlan(ranges, labelling, 1, 7)
    const levels = decayAxisTicks(ranges.z)
    expect(plan.levelTicks.map((t) => t.at[2])).toEqual(levels)
    for (const tick of plan.levelTicks) expect(tick.lengthPx).toBe(7)
    expect(plan.texts.filter((t) => t.align === 'right' && t.dxPx === -5).map((t) => t.text.trim())).toEqual(levels.map((z) => z.toFixed(0)))
  })

  it('carries the three titles', () => {
    const titles = decayAxisPlan(ranges, labelling, 1, 5).texts.filter((t) => t.title).map((t) => t.text)
    expect(titles).toEqual(['Frequency (Hz)', 'Time (ms)', 'dB'])
  })
})

describe('the drag', () => {
  it('turns 200 px to the radian either way', () => {
    const turned = decayDragCamera({ horizontal: 1, vertical: 0.5 }, 40, 20)
    expect(turned.horizontal).toBeCloseTo(1.2, 12)
    expect(turned.vertical).toBeCloseTo(0.6, 12)
  })

  it('keeps the tilt between the horizon and straight down', () => {
    expect(decayDragCamera({ horizontal: 1, vertical: 0.5 }, 0, -1000).vertical).toBe(0)
    expect(decayDragCamera({ horizontal: 1, vertical: 0.5 }, 0, 1000).vertical).toBe(Math.PI / 2)
  })

  it('snaps the turn onto a quarter within 4°, less a thousandth so the level axis keeps its corner', () => {
    const near = decayDragCamera({ horizontal: Math.PI / 2 + 0.03, vertical: 0.5 }, 0, 0)
    expect(near.horizontal).toBeCloseTo(Math.PI / 2 - 0.001, 12)
    const clear = decayDragCamera({ horizontal: Math.PI / 2 + 0.2, vertical: 0.5 }, 0, 0)
    expect(clear.horizontal).toBeCloseTo(Math.PI / 2 + 0.2, 12)
  })
})

describe('the wheel', () => {
  it('takes a tenth of the arm a notch, in towards the surface on a roll up', () => {
    expect(decayWheelDistance(2, -100)).toBeCloseTo(1.8, 12)
    expect(decayWheelDistance(2, 100)).toBeCloseTo(2.2, 12)
  })

  it('keeps the arm between the library’s two bounds', () => {
    expect(decayWheelDistance(DECAY_ARM_MIN, -1000)).toBe(DECAY_ARM_MIN)
    expect(decayWheelDistance(DECAY_ARM_MAX, 1000)).toBe(DECAY_ARM_MAX)
  })

  it('scales the label font with it, 22 px at an arm of one, never below 12 px or above 22', () => {
    expect(decayAxisFontPx(1)).toBe(22)
    expect(decayAxisFontPx(1.7)).toBeCloseTo(12.94, 2)
    expect(decayAxisFontPx(2)).toBe(12)
    expect(decayAxisFontPx(4)).toBe(12)
    expect(decayAxisFontPx(0.5)).toBe(22)
  })
})
