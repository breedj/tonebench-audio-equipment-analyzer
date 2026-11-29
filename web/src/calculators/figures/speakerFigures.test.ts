import { describe, expect, it } from 'vitest'
import { insideFigureBox } from './figureBox'
import {
  ARRAY_BOTTOM_RAIL_Y,
  ARRAY_LEFT_X,
  ARRAY_RIGHT_X,
  ARRAY_TOP_RAIL_Y,
  MAX_DRAWN_PER_STRING,
  MAX_DRAWN_STRINGS,
  MIN_SHARE_PX,
  POWER_LEFT_X,
  POWER_RIGHT_X,
  SENS_BASE_Y,
  SENS_LEFT_X,
  SENS_RIGHT_X,
  SENS_TOP_Y,
  SPLIT_LEFT_X,
  SPLIT_RIGHT_X,
  WATERFALL_BASE_Y,
  WATERFALL_TOP_Y,
  amplifierPowerFigure,
  arrayFigure,
  dampingFigure,
  lPadFigure,
  sensitivityFigure,
  shares,
  splFromPowerFigure,
} from './speakerFigures'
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

describe('a row of shares', () => {
  it('divides the bar in proportion', () => {
    const [first, second] = shares(
      [
        { value: 1, label: '', tone: 'red' },
        { value: 3, label: '', tone: 'blue' },
      ],
      0,
      404,
    )
    // 404 less the two-pixel floors is 400, split one to three.
    expect(first.width).toBeCloseTo(MIN_SHARE_PX + 100, 6)
    expect(second.width).toBeCloseTo(MIN_SHARE_PX + 300, 6)
    expect(first.x).toBe(0)
    expect(second.x).toBeCloseTo(first.width, 6)
  })

  it('still draws a share too small to see, because that is often the interesting one', () => {
    // The tenth of a volt an amplifier keeps, the watt a series resistor burns: a part that
    // vanished would make the bar read as the parts that are left.
    const [tiny] = shares(
      [
        { value: 0.0001, label: '', tone: 'red' },
        { value: 1000, label: '', tone: 'blue' },
      ],
      0,
      600,
    )
    expect(tiny.width).toBeGreaterThanOrEqual(MIN_SHARE_PX)
  })

  it('fills the bar exactly, whatever the split', () => {
    for (const parts of [[1, 1], [1, 99], [1, 2, 3], [5, 0, 5]]) {
      const row = shares(
        parts.map((value) => ({ value, label: '', tone: 'slate' })),
        10,
        500,
      )
      const last = row[row.length - 1]
      expect(last.x + last.width, parts.join('/')).toBeCloseTo(510, 6)
    }
  })

  it('draws nothing where there is nothing to divide', () => {
    expect(shares([{ value: 0, label: '', tone: 'red' }], 0, 100)).toEqual([])
  })
})

describe('sensitivity against power', () => {
  it('draws a straight line of three decibels a doubling', () => {
    const points = pairs(sensitivityFigure(props({ sensitivityDb: 89 })).path)
    const [start, end] = points
    // Three decades of power across the axis is 30 dB, and the axis shows 30 dB over its height.
    expect(end.x - start.x).toBeCloseTo(SENS_RIGHT_X - SENS_LEFT_X, 6)
    expect(start.y - end.y).toBeCloseTo(SENS_BASE_Y - SENS_TOP_Y, 6)
  })

  it('crosses the 1 W gridline at the sensitivity, whatever the loudspeaker is', () => {
    // The axis is pinned to the sensitivity for this reason: an absolute one puts an 82 dB driver
    // off the bottom and a 105 dB horn off the top.
    for (const db of [82, 89, 105]) {
      const figure = sensitivityFigure(props({ sensitivityDb: db }))
      const mark = figure.marks[0]
      expect(mark.label, `${db}`).toContain('at 1 W')
      expect(insideFigureBox('sensitivity', mark.x, mark.y), `${db}`).toBe(true)
    }
  })

  it('leaves out a target the axis cannot show rather than drawing it off the end', () => {
    const quiet = sensitivityFigure(props({ sensitivityDb: 70 }, { wattsFor96Db: 400 }))
    expect(quiet.marks).toHaveLength(1)
    const ordinary = sensitivityFigure(props({ sensitivityDb: 89 }, { wattsFor96Db: 5 }))
    expect(ordinary.marks).toHaveLength(2)
  })
})

describe('the level waterfall', () => {
  it('starts each step where the one before it left off', () => {
    // Which is what makes the picture the arithmetic: sensitivity, plus power, minus distance.
    const figure = splFromPowerFigure(
      props(
        { sensitivityDb: 89, powerW: 10, distanceM: 3 },
        { powerGainDb: 10, distanceLossDb: -9.54, splDb: 89.46 },
      ),
    )
    const [sensitivity, power, distance] = figure.steps
    expect(power.y + power.height).toBeCloseTo(sensitivity.y, 6)
    expect(distance.y).toBeCloseTo(power.y, 6)
  })

  it('keeps every step inside the plot, at any loudness', () => {
    for (const [sensitivityDb, gain, loss] of [
      [89, 10, -9.54],
      [105, 20, -30],
      [70, 0, 0],
    ]) {
      const figure = splFromPowerFigure(
        props(
          { sensitivityDb },
          { powerGainDb: gain, distanceLossDb: loss, splDb: sensitivityDb + gain + loss },
        ),
      )
      for (const step of figure.steps) {
        expect(step.y, `${sensitivityDb}`).toBeGreaterThanOrEqual(WATERFALL_TOP_Y - 1e-6)
        expect(step.y + step.height).toBeLessThanOrEqual(WATERFALL_BASE_Y + 1e-6)
        expect(insideFigureBox('spl-from-power', step.x + step.width, step.y + step.height)).toBe(true)
      }
    }
  })

  it('writes a gain with its sign and a loss with its own', () => {
    const figure = splFromPowerFigure(
      props({ sensitivityDb: 89 }, { powerGainDb: 10, distanceLossDb: -9.54, splDb: 89.46 }),
    )
    expect(figure.steps[1].value.startsWith('+')).toBe(true)
    expect(figure.steps[2].value.startsWith('−')).toBe(true)
  })
})

describe('the power scale', () => {
  it('puts the headroom band between the two marks', () => {
    const figure = amplifierPowerFigure(
      props({ headroomDb: 10 }, { averageW: 35.83, withHeadroomW: 358.3, headroomFactor: 10 }),
    )
    expect(figure.headroomX).toBeGreaterThan(figure.averageX)
    expect(figure.headroomWidth).toBeCloseTo(figure.headroomX - figure.averageX, 6)
    // Ten times the power is one decade, which is a third of this three-decade scale.
    expect(figure.headroomWidth).toBeCloseTo((POWER_RIGHT_X - POWER_LEFT_X) / 3, 6)
  })

  it('clamps a figure off the scale and says so', () => {
    const huge = amplifierPowerFigure(props({}, { averageW: 5000, withHeadroomW: 50000 }))
    expect(huge.averageX).toBe(POWER_RIGHT_X)
    expect(huge.offScale).toBe(true)
    const ordinary = amplifierPowerFigure(props({}, { averageW: 10, withHeadroomW: 100 }))
    expect(ordinary.offScale).toBe(false)
  })
})

describe('the driver array', () => {
  it('draws the strings across and the drivers down each one', () => {
    const figure = arrayFigure(props({ perString: 2, strings: 3 }))
    expect(figure.strings).toHaveLength(3)
    for (const string of figure.strings) {
      expect(string.drivers).toHaveLength(2)
      expect(string.x).toBeGreaterThan(ARRAY_LEFT_X)
      expect(string.x).toBeLessThan(ARRAY_RIGHT_X)
      for (const driver of string.drivers) {
        expect(driver.y).toBeGreaterThan(ARRAY_TOP_RAIL_Y)
        expect(driver.y).toBeLessThan(ARRAY_BOTTOM_RAIL_Y)
      }
    }
  })

  it('says it has left some out rather than drawing an unreadable crowd', () => {
    const big = arrayFigure(props({ perString: 8, strings: 8 }))
    expect(big.strings).toHaveLength(MAX_DRAWN_STRINGS)
    expect(big.strings[0].drivers).toHaveLength(MAX_DRAWN_PER_STRING)
    expect(big.truncated).toBe(true)
    expect(arrayFigure(props({ perString: 2, strings: 2 })).truncated).toBe(false)
  })

  it('draws at least one of each, whatever it is handed', () => {
    const figure = arrayFigure(props({ perString: 0, strings: 0 }))
    expect(figure.strings).toHaveLength(1)
    expect(figure.strings[0].drivers).toHaveLength(1)
  })
})

describe('the damping divider', () => {
  it('splits the bar the way the voltage splits', () => {
    // A damping factor of 8 is an eighth of the load's resistance in the amplifier, so a ninth of
    // the voltage never leaves it — which the number on its own does not say.
    const figure = dampingFigure(props({ loadOhms: 8, outputOhms: 1 }))
    const [kept, reached] = figure.split
    expect(reached.width / kept.width).toBeGreaterThan(5)
    expect(kept.x).toBe(SPLIT_LEFT_X)
    expect(reached.x + reached.width).toBeCloseTo(SPLIT_RIGHT_X, 6)
    expect(figure.keptNote).toContain('11.1')
  })

  it('says nothing about a split that does not exist', () => {
    const figure = dampingFigure(props({ loadOhms: 0, outputOhms: 0 }))
    expect(figure.split).toEqual([])
    expect(figure.keptNote).toBe('')
  })
})

describe('the L-pad', () => {
  it('splits the feed three ways, across the whole bar', () => {
    const figure = lPadFigure(props({ inputW: 50 }, { seriesW: 14.6, shuntW: 10.34, driverW: 25.06 }))
    expect(figure.driverPower).toContain('25.0')
    expect(figure.split).toHaveLength(3)
    const last = figure.split[2]
    expect(last.x + last.width).toBeCloseTo(SPLIT_RIGHT_X, 6)
  })

  /**
   * It read `inputW - seriesW - shuntW` while the calculator had no such answer, which is two
   * computations of one quantity: the picture would have gone on agreeing with the table only for
   * as long as neither changed.
   */
  it('draws the driver’s share the calculator reported, not what is left of the feed', () => {
    const figure = lPadFigure(props({ inputW: 50 }, { seriesW: 14.6, shuntW: 10.34, driverW: 3 }))
    expect(figure.driverPower).toContain('3.0')
  })

  it('keeps a tiny share visible, and draws no bar at all for nothing', () => {
    // Twenty decibels of trim leaves the driver a hundredth of the feed, which `MIN_SHARE_PX` is
    // what keeps on screen; with no power anywhere there is no split, and a bar of nothing is not a
    // picture of one.
    const lopsided = lPadFigure(props({ inputW: 50 }, { seriesW: 45, shuntW: 4.5, driverW: 0.5 }))
    for (const share of lopsided.split) expect(share.width).toBeGreaterThan(0)
    expect(lPadFigure(props({ inputW: 0 }, { seriesW: 0, shuntW: 0, driverW: 0 })).split).toHaveLength(0)
  })
})
