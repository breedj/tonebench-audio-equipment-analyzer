import { describe, expect, it } from 'vitest'
import {
  BELL_BASE_Y,
  BELL_SPAN_OCTAVES,
  BELL_TOP_Y,
  MAX_DRAWN_RESISTORS,
  PHASOR_BOTTOM_Y,
  PHASOR_MAX_X,
  PHASOR_ORIGIN_X,
  PHASOR_ORIGIN_Y,
  PHASOR_TOP_Y,
  RESISTORS_LEFT_X,
  RESISTORS_RIGHT_X,
  STEP_BASE_Y,
  STEP_LEFT_X,
  STEP_RIGHT_X,
  STEP_TOP_Y,
  bandpassDb,
  dividerFigure,
  plaqueX,
  qBellFigure,
  reactanceFigure,
  resistorsFigure,
  timeConstantFigure,
} from './electricalFigures'
import { FIGURE_WIDTH, insideFigureBox } from './figureBox'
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

describe('resistors together', () => {
  it('spreads a parallel set evenly between the rails, inside them', () => {
    const figure = resistorsFigure(props({ r1Ohms: 8, r2Ohms: 8, modeIndex: 1 }))
    expect(figure.parallel).toBe(true)
    expect(figure.resistors).toHaveLength(2)
    for (const resistor of figure.resistors) {
      expect(resistor.x).toBeGreaterThan(RESISTORS_LEFT_X)
      expect(resistor.x + resistor.width).toBeLessThan(RESISTORS_RIGHT_X)
    }
    // Evenly: the gaps either side of the pair and between them are the same.
    const [first, second] = figure.resistors
    const centre = (resistor: { x: number; width: number }) => resistor.x + resistor.width / 2
    expect(centre(first) - RESISTORS_LEFT_X).toBeCloseTo(centre(second) - centre(first), 6)
  })

  it('lays a series chain down along the wire', () => {
    const figure = resistorsFigure(props({ r1Ohms: 8, r2Ohms: 8, r3Ohms: 8, modeIndex: 0 }))
    expect(figure.parallel).toBe(false)
    expect(figure.resistors).toHaveLength(3)
    // Lying down: wider than tall, which is the whole visual difference from a parallel branch.
    for (const resistor of figure.resistors) {
      expect(resistor.width).toBeGreaterThan(resistor.height)
      expect(resistor.leads).toBe('')
    }
  })

  it('leaves out the empty slots rather than drawing a resistor of nothing', () => {
    const figure = resistorsFigure(props({ r1Ohms: 8, r2Ohms: Number.NaN, r3Ohms: 4, modeIndex: 1 }))
    expect(figure.resistors.map((resistor) => resistor.name)).toEqual(['R1', 'R3'])
    expect(figure.filledCount).toBe(2)
    expect(figure.truncated).toBe(false)
  })

  it('draws a resistor in its own slot’s colour, so a body matches the box it came from', () => {
    const figure = resistorsFigure(props({ r1Ohms: 8, r2Ohms: 8, r3Ohms: 8, modeIndex: 1 }))
    const tones = figure.resistors.map((resistor) => resistor.tone)
    expect(new Set(tones).size, 'two resistors sharing a colour').toBe(tones.length)
  })

  it('says it has left one out rather than quietly drawing fewer', () => {
    // The answer below the figure is of all of them, so a picture short of two with nothing saying
    // so is the worse half of that trade.
    const values: Record<string, number> = { modeIndex: 1 }
    for (let index = 1; index <= 6; index += 1) values[`r${index}Ohms`] = 8
    const figure = resistorsFigure(props(values))
    expect(figure.drawnCount).toBe(MAX_DRAWN_RESISTORS)
    expect(figure.filledCount).toBe(6)
    expect(figure.truncated).toBe(true)
  })

  it('keeps every body inside the box, in either wiring and at every count', () => {
    for (const mode of [0, 1]) {
      for (let count = 1; count <= MAX_DRAWN_RESISTORS; count += 1) {
        const values: Record<string, number> = { modeIndex: mode }
        for (let index = 1; index <= count; index += 1) values[`r${index}Ohms`] = 8
        for (const resistor of resistorsFigure(props(values)).resistors) {
          expect(
            insideFigureBox('resistors-together', resistor.x, resistor.y),
            `${mode} ${count}`,
          ).toBe(true)
          expect(
            insideFigureBox(
              'resistors-together',
              resistor.x + resistor.width,
              resistor.y + resistor.height,
            ),
          ).toBe(true)
        }
      }
    }
  })
})

describe('the voltage divider', () => {
  it('knows an open output from a loaded one', () => {
    expect(dividerFigure(props({ loadOhms: Number.NaN })).loaded).toBe(false)
    expect(dividerFigure(props({ loadOhms: 0 })).loaded).toBe(false)
    expect(dividerFigure(props({ loadOhms: 10000 })).loaded).toBe(true)
  })

  it('says what no load means rather than leaving the box blank', () => {
    expect(dividerFigure(props({ loadOhms: Number.NaN })).load).toBe('none (open)')
  })

  it('prints no loading loss where the load costs nothing worth a line', () => {
    expect(dividerFigure(props({}), ).loadingLoss).toBe('')
    expect(dividerFigure({ values: {}, outputs: { loadingLossDb: -0.001 } }).loadingLoss).toBe('')
    expect(dividerFigure({ values: {}, outputs: { loadingLossDb: -6 } }).loadingLoss).not.toBe('')
  })
})

describe('the impedance phasor', () => {
  it('points up for an inductance and down for a capacitance', () => {
    const inductive = reactanceFigure(props({ resistanceOhms: 0 }, { xlOhms: 100, magnitudeOhms: 100 }))
    expect(inductive.tipY).toBeLessThan(PHASOR_ORIGIN_Y)
    const capacitive = reactanceFigure(props({ resistanceOhms: 0 }, { xcOhms: 100, magnitudeOhms: 100 }))
    expect(capacitive.tipY).toBeGreaterThan(PHASOR_ORIGIN_Y)
  })

  it('draws the two reactances subtracting, which is the whole point of the plane', () => {
    // Equal Xl and Xc is series resonance: the phasor lies flat on the real axis whatever their
    // size, and a figure that added them would point somewhere.
    const figure = reactanceFigure(
      props({ resistanceOhms: 8 }, { xlOhms: 500, xcOhms: 500, magnitudeOhms: 8 }),
    )
    expect(figure.tipY).toBeCloseTo(PHASOR_ORIGIN_Y, 6)
    expect(figure.tipX).toBeGreaterThan(PHASOR_ORIGIN_X)
  })

  it('scales the plane to the impedance, so the phasor fills it at any size', () => {
    const small = reactanceFigure(props({ resistanceOhms: 1 }, { magnitudeOhms: 1 }))
    const large = reactanceFigure(props({ resistanceOhms: 1e6 }, { magnitudeOhms: 1e6 }))
    expect(small.tipX).toBeCloseTo(large.tipX, 6)
    expect(small.fullScaleOhms).toBe(1)
    expect(large.fullScaleOhms).toBe(1e6)
  })

  it('keeps a scale when there is no impedance at all', () => {
    // A zero impedance has no scale of its own, and a plane divided by zero draws nothing.
    const figure = reactanceFigure(props({ resistanceOhms: 0 }, {}))
    expect(figure.fullScaleOhms).toBe(1)
    expect(Number.isFinite(figure.tipX)).toBe(true)
    expect(Number.isFinite(figure.tipY)).toBe(true)
  })

  it('writes a negative phase with the sign a reader expects', () => {
    expect(reactanceFigure(props({}, { phaseDeg: -90 })).phase).toBe('−90.00°')
    expect(reactanceFigure(props({}, { phaseDeg: 45 })).phase).toBe('45.00°')
  })

  it('keeps the tip inside the plane whatever it is handed', () => {
    for (const [r, x] of [
      [0, 0],
      [100, -100],
      [1e9, 1],
      [1, -1e9],
    ]) {
      const figure = reactanceFigure(
        props({ resistanceOhms: r }, { xcOhms: x < 0 ? -x : 0, xlOhms: x > 0 ? x : 0 }),
      )
      expect(figure.tipX).toBeGreaterThanOrEqual(PHASOR_ORIGIN_X)
      expect(figure.tipX).toBeLessThanOrEqual(PHASOR_MAX_X)
      expect(figure.tipY).toBeGreaterThanOrEqual(PHASOR_TOP_Y)
      expect(figure.tipY).toBeLessThanOrEqual(PHASOR_BOTTOM_Y)
    }
  })
})

describe('the step response', () => {
  it('rises through 63 per cent at exactly one time constant', () => {
    const figure = timeConstantFigure(props({}))
    const height = STEP_BASE_Y - STEP_TOP_Y
    expect((STEP_BASE_Y - figure.tauY) / height).toBeCloseTo(1 - Math.exp(-1), 9)
  })

  it('puts the rise time’s two crossings where the arithmetic does', () => {
    // 10 % at ln(10/9) time constants and 90 % at ln(10), whose difference is the 2.197 that makes
    // a rise time 2.2 times the time constant — the figure's own claim.
    const figure = timeConstantFigure(props({}))
    const width = STEP_RIGHT_X - STEP_LEFT_X
    const perTau = width / 5
    expect((figure.tenX - STEP_LEFT_X) / perTau).toBeCloseTo(Math.log(10 / 9), 9)
    expect((figure.ninetyX - STEP_LEFT_X) / perTau).toBeCloseTo(Math.log(10), 9)
    expect((figure.ninetyX - figure.tenX) / perTau).toBeCloseTo(2.1972, 4)
  })

  it('draws a curve that starts at the baseline and has not quite arrived', () => {
    const points = pairs(timeConstantFigure(props({})).path)
    expect(points[0].y).toBeCloseTo(STEP_BASE_Y, 6)
    expect(points[points.length - 1].y).toBeGreaterThan(STEP_TOP_Y)
    expect(points[points.length - 1].y).toBeLessThan(STEP_TOP_Y + 3)
    for (const point of points) {
      expect(insideFigureBox('time-constant', point.x, point.y)).toBe(true)
    }
  })
})

describe('the resonance bell', () => {
  it('is exactly three decibels down at its own corners, by construction', () => {
    for (const q of [0.5, 1, 2, 10]) {
      const half = 1 / (2 * q)
      const upper = Math.sqrt(1 + half * half) + half
      expect(bandpassDb(upper, q), `Q ${q}`).toBeCloseTo(-3.0103, 3)
      expect(bandpassDb(1 / upper, q), `Q ${q}`).toBeCloseTo(-3.0103, 3)
    }
    expect(bandpassDb(1, 1)).toBeCloseTo(0, 9)
  })

  it('puts the corners symmetrically about the centre on a log axis', () => {
    // Which is the whole fact the figure exists to make visible.
    const figure = qBellFigure(props({ q: 2 }))
    expect(figure.centreX - figure.lowerX).toBeCloseTo(figure.upperX - figure.centreX, 6)
  })

  it('clamps a wide resonance’s corners to the plot and says it did', () => {
    const wide = qBellFigure(props({ q: 0.2 }))
    expect(wide.cornersOffPlot).toBe(true)
    const narrow = qBellFigure(props({ q: 5 }))
    expect(narrow.cornersOffPlot).toBe(false)
  })

  it('draws a curve that peaks at the centre and stays in the plot', () => {
    for (const q of [0.3, 1, 20]) {
      const figure = qBellFigure(props({ q }))
      const points = pairs(figure.path)
      const top = Math.min(...points.map((point) => point.y))
      expect(top).toBeGreaterThanOrEqual(BELL_TOP_Y - 1e-6)
      for (const point of points) {
        expect(insideFigureBox('q-bell', point.x, point.y), `Q ${q}`).toBe(true)
        expect(point.y).toBeLessThanOrEqual(BELL_BASE_Y + 1e-6)
      }
    }
  })

  it('spans the octaves it says it does', () => {
    const points = pairs(qBellFigure(props({ q: 1 })).path)
    const span = points[points.length - 1].x - points[0].x
    expect(span).toBeCloseTo(700 - 60, 6)
    expect(BELL_SPAN_OCTAVES).toBe(2)
  })
})

describe('a quantity that is a box on one calculator and an answer on another', () => {
  it('is read from wherever it is, which the corner and the centre both needed', () => {
    // Both of these are *boxes*: they are quantities of a relation, so the solver fills them in
    // rather than producing them as answers. Read from the answers alone the figure printed its
    // label with nothing beside it, which is what this exists to stop coming back.
    expect(timeConstantFigure(props({ cornerHz: 15.915 })).corner).not.toBe('')
    expect(qBellFigure(props({ centreHz: 1000, q: 2, bandwidthHz: 500 })).centre).not.toBe('')
    expect(qBellFigure(props({ centreHz: 1000, q: 2, bandwidthHz: 500 })).bandwidth).not.toBe('')
    // And an answer is still read where that is where it lives.
    expect(timeConstantFigure(props({}, { tauS: 0.01 })).tau).not.toBe('')
    expect(qBellFigure(props({ q: 2 }, { octaves: 0.5 })).octaves).not.toBe('')
  })
})

describe('a plaque', () => {
  it('centres where it can and stays in the box where it cannot', () => {
    expect(plaqueX(100, 375)).toBe(325)
    expect(plaqueX(100, 0)).toBe(4)
    expect(plaqueX(100, FIGURE_WIDTH)).toBe(FIGURE_WIDTH - 104)
  })
})
