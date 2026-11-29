import { describe, expect, it } from 'vitest'
import { insideFigureBox } from './figureBox'
import {
  HEATER_SPLIT_LEFT_X,
  HEATER_SPLIT_RIGHT_X,
  PLATE_LEFT_X,
  PLATE_MAX_PERCENT,
  PLATE_RIGHT_X,
  RIPPLE_BOTTOM_Y,
  RIPPLE_CYCLES,
  RIPPLE_LEFT_X,
  RIPPLE_RIGHT_X,
  RIPPLE_TOP_Y,
  TAP_BAR_LEFT_X,
  TAP_BAR_MAX_WIDTH,
  TAP_OHMS,
  cathodeBiasFigure,
  filamentFigure,
  optLoadFigure,
  plateFigure,
  rippleFigure,
} from './tubeFigures'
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

describe('the output transformer', () => {
  it('scales the primary at each tap by the turns ratio squared', () => {
    // Which is the whole figure: a transformer has no impedance of its own, only a ratio, so
    // moving from the 8 ohm tap to the 4 ohm one halves what the valves see.
    const figure = optLoadFigure(props({ turnsRatio: 25, secondaryOhms: 8 }))
    expect(figure.taps[0].primary).toContain('2500')
    expect(figure.taps[1].primary).toContain('5000')
    expect(figure.taps[2].primary).toContain('10')
  })

  it('draws the bars in proportion, with the largest filling the row', () => {
    const figure = optLoadFigure(props({ turnsRatio: 25, secondaryOhms: 8 }))
    const widths = figure.taps.map((tap) => tap.width)
    expect(widths[2]).toBeCloseTo(TAP_BAR_MAX_WIDTH, 6)
    expect(widths[1] / widths[2]).toBeCloseTo(0.5, 6)
    expect(widths[0] / widths[2]).toBeCloseTo(0.25, 6)
    for (const tap of figure.taps) {
      expect(insideFigureBox('opt-load', TAP_BAR_LEFT_X + tap.width, tap.y + 22)).toBe(true)
    }
  })

  it('marks the tap the secondary actually is, and only that one', () => {
    const figure = optLoadFigure(props({ turnsRatio: 25, secondaryOhms: 8 }))
    expect(figure.taps.filter((tap) => tap.chosen).map((tap) => tap.secondary)).toHaveLength(1)
    const odd = optLoadFigure(props({ turnsRatio: 25, secondaryOhms: 6 }))
    expect(odd.taps.some((tap) => tap.chosen)).toBe(false)
    expect(TAP_OHMS).toEqual([4, 8, 16])
  })
})

describe('the plate dissipation bands', () => {
  it('runs the scale past the rating, which is the point of drawing it', () => {
    const figure = plateFigure(props({}, { percentOfMax: 100 }))
    expect(figure.ratingX).toBeLessThan(PLATE_RIGHT_X)
    expect(figure.bands[figure.bands.length - 1].x).toBeCloseTo(figure.ratingX, 6)
  })

  it('fills the scale with bands, end to end and without a gap', () => {
    const figure = plateFigure(props({}, { percentOfMax: 50 }))
    expect(figure.bands[0].x).toBeCloseTo(PLATE_LEFT_X, 6)
    for (let index = 1; index < figure.bands.length; index += 1) {
      const previous = figure.bands[index - 1]
      expect(previous.x + previous.width).toBeCloseTo(figure.bands[index].x, 6)
    }
    const last = figure.bands[figure.bands.length - 1]
    expect(last.x + last.width).toBeCloseTo(PLATE_RIGHT_X, 6)
  })

  it('clamps a valve run far past its rating, and says it is over', () => {
    const over = plateFigure(props({}, { percentOfMax: 400 }))
    expect(over.markerX).toBe(PLATE_RIGHT_X)
    expect(over.overRating).toBe(true)
    expect(plateFigure(props({}, { percentOfMax: 85 })).overRating).toBe(false)
  })

  it('keeps the reading inside the box at either end of the scale', () => {
    for (const percent of [0, 50, PLATE_MAX_PERCENT, 500]) {
      const figure = plateFigure(props({}, { percentOfMax: percent }))
      expect(insideFigureBox('plate-dissipation', figure.readingX, 46), `${percent}`).toBe(true)
      expect(figure.readingX).toBeGreaterThan(PLATE_LEFT_X)
      expect(figure.readingX).toBeLessThan(PLATE_RIGHT_X)
    }
  })
})

describe('the cathode bias working', () => {
  it('adds the screen current to the plate current, which is where a pentode is got wrong', () => {
    const figure = cathodeBiasFigure(props({ biasV: 12, plateMa: 48, screenMa: 5 }))
    expect(figure.current).toContain('53')
  })

  it('shows only the lines it has the figures for', () => {
    expect(cathodeBiasFigure(props({})).working).toEqual([])
    const full = cathodeBiasFigure(
      props({ biasV: 12, plateMa: 48, screenMa: 5 }, { cathodeOhms: 226, cathodeW: 0.636, bypassCornerHz: 7 }),
    )
    expect(full.working).toHaveLength(4)
  })
})

describe('the ripple sawtooth', () => {
  it('draws whole cycles that reach both levels', () => {
    const points = pairs(rippleFigure(props({})).path)
    expect(Math.min(...points.map((point) => point.y))).toBeCloseTo(RIPPLE_TOP_Y, 6)
    expect(Math.max(...points.map((point) => point.y))).toBeCloseTo(RIPPLE_BOTTOM_Y, 6)
    expect(points[0].x).toBeCloseTo(RIPPLE_LEFT_X, 6)
    expect(points[points.length - 1].x).toBeCloseTo(RIPPLE_RIGHT_X, 6)
    expect(points).toHaveLength(2 * RIPPLE_CYCLES + 1)
  })

  it('spends most of the cycle discharging, which is what the shape is for', () => {
    // The refill is the short part: a rectifier conducts only while the transformer is above the
    // capacitor, which is why the peak current is so much larger than the average.
    const points = pairs(rippleFigure(props({})).path)
    const discharge = points[1].x - points[0].x
    const refill = points[2].x - points[1].x
    expect(discharge).toBeGreaterThan(4 * refill)
  })

  it('measures its period trough to trough', () => {
    const figure = rippleFigure(props({}))
    const period = (RIPPLE_RIGHT_X - RIPPLE_LEFT_X) / RIPPLE_CYCLES
    expect(figure.periodRightX - figure.periodLeftX).toBeCloseTo(period, 6)
  })
})

describe('the heater dropper', () => {
  it('splits the supply the way the voltage splits', () => {
    const figure = filamentFigure(props({ supplyV: 12.6, heaterV: 6.3, heaterA: 0.76 }))
    const span = HEATER_SPLIT_RIGHT_X - HEATER_SPLIT_LEFT_X
    expect(figure.droppedWidth).toBeCloseTo(span / 2, 6)
    expect(figure.heaterWidth).toBeCloseTo(span / 2, 6)
    expect(figure.droppedWidth + figure.heaterWidth).toBeCloseTo(span, 6)
  })

  it('says when there is nothing to drop rather than drawing a negative share', () => {
    const figure = filamentFigure(props({ supplyV: 6.3, heaterV: 6.3 }))
    expect(figure.noDrop).toBe(true)
    expect(figure.droppedWidth).toBe(0)
    const low = filamentFigure(props({ supplyV: 5, heaterV: 6.3 }))
    expect(low.noDrop).toBe(true)
    expect(low.droppedWidth).toBe(0)
  })

  it('keeps the bar inside the box at any supply', () => {
    for (const [supply, heater] of [
      [6.3, 6.3],
      [12.6, 6.3],
      [300, 6.3],
      [0, 6.3],
    ]) {
      const figure = filamentFigure(props({ supplyV: supply, heaterV: heater }))
      expect(
        insideFigureBox('filament-dropper', HEATER_SPLIT_LEFT_X + figure.droppedWidth, 206),
        `${supply}`,
      ).toBe(true)
      expect(figure.droppedWidth + figure.heaterWidth).toBeCloseTo(
        HEATER_SPLIT_RIGHT_X - HEATER_SPLIT_LEFT_X,
        6,
      )
    }
  })
})
