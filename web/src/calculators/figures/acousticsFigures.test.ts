import { describe, expect, it } from 'vitest'
import { speedOfSoundMs } from '../acoustics'
import {
  COMB_BASE_Y,
  COMB_LEFT_X,
  COMB_PERIODS_DRAWN,
  COMB_RIGHT_X,
  COMB_TOP_Y,
  CONE_REACH,
  CONE_SOURCE_X,
  SPEED_LEFT_X,
  SPEED_RIGHT_X,
  TEMP_MAX_C,
  TEMP_MIN_C,
  WAVE_LEFT_X,
  WAVE_MID_Y,
  WAVE_PERIOD_PX,
  combFigure,
  combResponseDb,
  inverseSquareFigure,
  speedOfSoundFigure,
  speedSlopeAt,
  wavelengthFigure,
} from './acousticsFigures'
import { insideFigureBox } from './figureBox'
import type { FigureProps } from './figureBox'

function props(
  values: Record<string, number>,
  outputs: Record<string, number | string | null> = {},
): FigureProps {
  return { values, outputs }
}

function pairs(d: string): { x: number; y: number }[] {
  const numbers = (d.match(/-?[\d.]+/g) ?? []).map(Number)
  const points: { x: number; y: number }[] = []
  for (let index = 0; index + 1 < numbers.length; index += 2) {
    points.push({ x: numbers[index], y: numbers[index + 1] })
  }
  return points
}

describe('the inverse square cone', () => {
  it('scales so the farther distance reaches the end of the cone', () => {
    // The figure is about the ratio of the two distances, which is all the law depends on — so a
    // 1 m / 4 m pair and a 25 cm / 1 m pair draw the same picture.
    const near = inverseSquareFigure(props({ refDistanceM: 1, distanceM: 4 }))
    const same = inverseSquareFigure(props({ refDistanceM: 0.25, distanceM: 1 }))
    expect(near.farX).toBeCloseTo(CONE_SOURCE_X + CONE_REACH, 6)
    expect(near.nearX).toBeCloseTo(same.nearX, 6)
    expect(near.farX).toBeCloseTo(same.farX, 6)
  })

  it('puts the middle wavefront where half the loss has happened', () => {
    // Which is the geometric mean, not the arithmetic one: 1 m and 4 m meet at 2 m, where the
    // level is exactly half way down in decibels.
    const figure = inverseSquareFigure(props({ refDistanceM: 1, distanceM: 4 }))
    const perMetre = CONE_REACH / 4
    expect(figure.midX - CONE_SOURCE_X).toBeCloseTo(2 * perMetre, 6)
  })

  it('says nothing about a middle that is not there', () => {
    const figure = inverseSquareFigure(props({ refDistanceM: 2, distanceM: 2 }))
    expect(figure.sameDistance).toBe(true)
  })

  /**
   * A wavefront's two ends.
   *
   * <p>Read as the first and last pair rather than through `pairs`, which walks an `M … L …` path
   * and cannot read an arc: the radii and the three flags of an `A` are not coordinates, and taken
   * pairwise they look like a point far outside the box. The arc between two ends on one circle
   * about the source cannot leave a box both ends are inside, so the ends are the whole check.</p>
   */
  const arcEnds = (d: string): { x: number; y: number }[] => {
    const numbers = (d.match(/-?[\d.]+/g) ?? []).map(Number)
    return [
      { x: numbers[0], y: numbers[1] },
      { x: numbers[numbers.length - 2], y: numbers[numbers.length - 1] },
    ]
  }

  it('keeps every wavefront inside the box', () => {
    for (const [near, far] of [
      [1, 1],
      [1, 100],
      [100, 1],
      [0.001, 1000],
    ]) {
      const figure = inverseSquareFigure(props({ refDistanceM: near, distanceM: far }))
      for (const point of [
        ...arcEnds(figure.nearArc),
        ...arcEnds(figure.midArc),
        ...arcEnds(figure.farArc),
      ]) {
        expect(insideFigureBox('inverse-square', point.x, point.y), `${near}/${far}`).toBe(true)
      }
      expect(figure.nearX).toBeLessThanOrEqual(CONE_SOURCE_X + CONE_REACH)
      expect(figure.farX).toBeLessThanOrEqual(CONE_SOURCE_X + CONE_REACH)
    }
  })
})

describe('the wave', () => {
  it('draws whole cycles at a fixed period, whatever the wavelength is', () => {
    // A picture of one cycle rather than a scale drawing: at 20 kHz a scale drawing is a hairline.
    const low = wavelengthFigure(props({ freqHz: 20 }))
    const high = wavelengthFigure(props({ freqHz: 20000 }))
    expect(low.path).toBe(high.path)
    expect(low.fullX - WAVE_LEFT_X).toBe(WAVE_PERIOD_PX)
    expect(low.halfX - WAVE_LEFT_X).toBe(WAVE_PERIOD_PX / 2)
    expect(low.quarterX - WAVE_LEFT_X).toBe(WAVE_PERIOD_PX / 4)
  })

  it('starts on the zero crossing and reaches its own peaks', () => {
    const points = pairs(wavelengthFigure(props({})).path)
    expect(points[0].y).toBeCloseTo(WAVE_MID_Y, 6)
    for (const point of points) {
      expect(insideFigureBox('wavelength', point.x, point.y)).toBe(true)
    }
  })
})

describe('the speed of sound curve', () => {
  it('is drawn from the calculator’s own formula, not the linear fit', () => {
    // The calculator uses the square-root form deliberately and says so; a figure drawn from the
    // linear approximation would disagree with the reading beside it at the ends of the span.
    const figure = speedOfSoundFigure(props({ tempC: 20 }))
    const points = pairs(figure.path)
    const span = SPEED_RIGHT_X - SPEED_LEFT_X
    const atTemp = (t: number) => SPEED_LEFT_X + ((t - TEMP_MIN_C) / (TEMP_MAX_C - TEMP_MIN_C)) * span

    // The curve really is curved: the midpoint of the drawn line is not the drawn midpoint.
    const first = points[0]
    const last = points[points.length - 1]
    const middle = points.find((point) => Math.abs(point.x - atTemp(15)) < 0.6)
    expect(middle).toBeDefined()
    const straight = first.y + ((middle!.x - first.x) / (last.x - first.x)) * (last.y - first.y)
    expect(Math.abs(middle!.y - straight)).toBeGreaterThan(0.2)
  })

  it('reports the slope where the reading is, rather than the textbook constant', () => {
    expect(speedSlopeAt(0)).toBeCloseTo(0.606, 3)
    expect(speedSlopeAt(20)).toBeCloseTo(0.585, 3)
    expect(speedOfSoundFigure(props({ tempC: 20 })).perDegree).toContain('0.59')
  })

  it('parks a temperature off the span at the edge and says it did', () => {
    const cold = speedOfSoundFigure(props({ tempC: -50 }))
    expect(cold.markerX).toBeCloseTo(SPEED_LEFT_X, 6)
    expect(cold.offPlot).toBe(true)
    expect(speedOfSoundFigure(props({ tempC: 20 })).offPlot).toBe(false)
  })

  it('keeps the curve, the marker and the plaque inside the box', () => {
    for (const tempC of [-50, TEMP_MIN_C, 20, TEMP_MAX_C, 200]) {
      const figure = speedOfSoundFigure(props({ tempC }))
      expect(insideFigureBox('speed-of-sound', figure.markerX, figure.markerY), `${tempC}`).toBe(true)
      expect(insideFigureBox('speed-of-sound', figure.plaqueX, figure.plaqueY)).toBe(true)
      expect(
        insideFigureBox('speed-of-sound', figure.plaqueX + figure.plaqueWidth, figure.plaqueY + 26),
      ).toBe(true)
      for (const point of pairs(figure.path)) {
        expect(insideFigureBox('speed-of-sound', point.x, point.y)).toBe(true)
      }
    }
  })

  it('agrees with the calculator at the figure every table prints', () => {
    expect(speedOfSoundMs(20)).toBeCloseTo(343.2, 1)
  })
})

describe('the comb', () => {
  it('nulls at every half period and peaks at every whole one', () => {
    for (const cycles of [0.5, 1.5, 2.5]) {
      expect(combResponseDb(cycles, 1), `${cycles}`).toBeLessThan(-100)
    }
    for (const cycles of [0, 1, 2]) {
      expect(combResponseDb(cycles, 1), `${cycles}`).toBeCloseTo(6.0206, 3)
    }
  })

  it('is as deep as the two arrivals match, and no deeper', () => {
    // The thing the picture is for: the delay moves the notches along, and how far they go down is
    // set by the second arrival's level alone.
    expect(combResponseDb(0.5, 0.5)).toBeCloseTo(-6.0206, 3)
    expect(combResponseDb(0.5, 0.1)).toBeCloseTo(-0.9151, 3)
  })

  it('runs the axis to five whole periods, whatever the delay is', () => {
    const slow = combFigure(props({ delayMs: 1, secondLevelDb: 0 }))
    const fast = combFigure(props({ delayMs: 0.1, secondLevelDb: 0 }))
    expect(slow.spanHz).toBeCloseTo(5000, 6)
    expect(fast.spanHz).toBeCloseTo(50000, 6)
    // And so the picture is the same at either: it is the labels that change.
    expect(slow.firstNotchX).toBeCloseTo(fast.firstNotchX, 6)
    expect(slow.ticks).toHaveLength(COMB_PERIODS_DRAWN + 1)
  })

  it('draws nothing where there is no delay to comb with', () => {
    expect(combFigure(props({ delayMs: 0 })).noDelay).toBe(true)
    expect(combFigure(props({ delayMs: 1 })).noDelay).toBe(false)
  })

  it('leaves a depth out of the label rather than dangling its separator', () => {
    // Two arrivals that match exactly cancel completely, so there is no depth to print — and
    // `first notch 500.0 Hz ·` reads as a label that failed to finish.
    const exact = combFigure(props({ delayMs: 1, secondLevelDb: 0 }, { firstNotchHz: 500 }))
    expect(exact.notchLabel).toBe('first notch 500.0 Hz')
    const partial = combFigure(
      props({ delayMs: 1, secondLevelDb: -6 }, { firstNotchHz: 500, depthDb: -6.02 }),
    )
    expect(partial.notchLabel).toContain('·')
    expect(combFigure(props({ delayMs: 1 }, {})).notchLabel).toBe('')
  })

  it('keeps the curve inside the plot at every depth', () => {
    for (const level of [0, -3, -20, -60]) {
      const figure = combFigure(props({ delayMs: 1, secondLevelDb: level }))
      for (const point of pairs(figure.path)) {
        expect(point.x).toBeGreaterThanOrEqual(COMB_LEFT_X - 1e-6)
        expect(point.x).toBeLessThanOrEqual(COMB_RIGHT_X + 1e-6)
        expect(point.y).toBeGreaterThanOrEqual(COMB_TOP_Y - 1e-6)
        expect(point.y).toBeLessThanOrEqual(COMB_BASE_Y + 1e-6)
        expect(insideFigureBox('comb', point.x, point.y), `${level}`).toBe(true)
      }
    }
  })
})
