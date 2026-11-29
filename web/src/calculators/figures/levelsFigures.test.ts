import { describe, expect, it } from 'vitest'
import { insideFigureBox } from './figureBox'
import {
  CREST_LEFT_X,
  CREST_PEAK_Y,
  CREST_RIGHT_X,
  CREST_ZERO_Y,
  RATIO_SCALE_LEFT_X,
  RATIO_SCALE_MAX,
  RATIO_SCALE_MIN,
  RATIO_SCALE_RIGHT_X,
  SPECTRUM_FLOOR_Y,
  SPECTRUM_MIN_RANGE_DB,
  SPECTRUM_TOP_Y,
  crestFigure,
  ratioScaleX,
  ratioScalesFigure,
  thdSpectrumFigure,
} from './levelsFigures'
import type { FigureProps } from './figureBox'

/** A figure's own props, written out so a case says only what it is about. */
function props(
  values: Record<string, number>,
  outputs: Record<string, number | string | null>,
): FigureProps {
  return { values, outputs }
}

/**
 * Every number a `d` string visits, for the in-box assertions.
 *
 * <p>Crude where `figureBox.test.ts`'s own walker is exact, and that is right here: these paths are
 * built by this module in one form each — `M x y L x y …` — so a pairwise read of the numbers is
 * what they are, and a second path grammar would be a second thing to keep in step.</p>
 */
function pairs(d: string): { x: number; y: number }[] {
  const numbers = (d.match(/-?[\d.]+/g) ?? []).map(Number)
  const points: { x: number; y: number }[] = []
  for (let index = 0; index + 1 < numbers.length; index += 2) {
    points.push({ x: numbers[index], y: numbers[index + 1] })
  }
  return points
}

describe('the sine and its three amplitudes', () => {
  it('draws a sine that reaches its own box, top and bottom', () => {
    const figure = crestFigure(props({}, { vrms: 1, vpk: Math.SQRT2, vpp: 2 * Math.SQRT2 }))
    const ys = pairs(figure.path).map((point) => point.y)
    expect(Math.min(...ys)).toBeCloseTo(CREST_PEAK_Y, 6)
    expect(Math.max(...ys)).toBeCloseTo(2 * CREST_ZERO_Y - CREST_PEAK_Y, 6)
    const xs = pairs(figure.path).map((point) => point.x)
    expect(Math.min(...xs)).toBeCloseTo(CREST_LEFT_X, 6)
    expect(Math.max(...xs)).toBeCloseTo(CREST_RIGHT_X, 6)
  })

  it('draws the band at the crest factor, which is the quantity it is of', () => {
    // A sine's rms is its peak over root two, so the band is 0.707 of the half-height. That is the
    // one thing in this figure drawn to scale, and it is what the figure is about.
    const figure = crestFigure(props({}, { vrms: 1, vpk: Math.SQRT2, vpp: 2 * Math.SQRT2 }))
    const half = CREST_ZERO_Y - CREST_PEAK_Y
    expect((CREST_ZERO_Y - figure.rmsTopY) / half).toBeCloseTo(1 / Math.SQRT2, 9)
    expect(figure.rmsBottomY - CREST_ZERO_Y).toBeCloseTo(CREST_ZERO_Y - figure.rmsTopY, 9)
  })

  it('refuses to let an impossible crest factor leave the box', () => {
    // A crest factor below 1 cannot happen, and a figure handed one must not draw outside itself.
    const figure = crestFigure(props({}, { vrms: 10, vpk: 1, vpp: 2 }))
    expect(figure.rmsTopY).toBe(CREST_PEAK_Y)
    expect(insideFigureBox('crest', CREST_LEFT_X, figure.rmsTopY)).toBe(true)
    expect(insideFigureBox('crest', CREST_RIGHT_X, figure.rmsBottomY)).toBe(true)
  })

  it('draws no band and no reading where there is nothing to read', () => {
    const figure = crestFigure(props({}, {}))
    expect(figure.showRmsBand).toBe(false)
    expect(figure.rmsLabel).toBe('')
    expect(figure.peakLabel).toBe('')
    expect(figure.peakToPeakLabel).toBe('')
  })

  it('stays inside its box at every point of the wave', () => {
    const figure = crestFigure(props({}, { vrms: 1, vpk: Math.SQRT2, vpp: 2 * Math.SQRT2 }))
    for (const point of pairs(figure.path)) {
      expect(insideFigureBox('crest', point.x, point.y), `${point.x},${point.y}`).toBe(true)
    }
  })
})

describe('the ratio rule', () => {
  it('puts unity in the middle, because the rule is logarithmic', () => {
    expect(ratioScaleX(1)).toBeCloseTo((RATIO_SCALE_LEFT_X + RATIO_SCALE_RIGHT_X) / 2, 6)
    expect(ratioScaleX(RATIO_SCALE_MIN)).toBeCloseTo(RATIO_SCALE_LEFT_X, 6)
    expect(ratioScaleX(RATIO_SCALE_MAX)).toBeCloseTo(RATIO_SCALE_RIGHT_X, 6)
  })

  it('spaces a doubling evenly wherever it happens', () => {
    // The thing the figure exists to say: the same ratio is the same distance at either end.
    const low = ratioScaleX(0.2) - ratioScaleX(0.1)
    const high = ratioScaleX(4) - ratioScaleX(2)
    expect(low).toBeCloseTo(high, 6)
  })

  it('labels the rungs a reader of a dB figure knows, and only those', () => {
    const figure = ratioScalesFigure(props({}, { ratio: 2, db: 6.02, percent: 200 }))
    const majors = figure.ticks.filter((tick) => tick.major).map((tick) => tick.factor)
    expect(majors).toEqual(['0.1', '0.2', '0.5', '1', '2', '5', '10'])
    const dbs = figure.ticks.filter((tick) => tick.major).map((tick) => tick.db)
    expect(dbs).toEqual(['−20', '−14', '−6', '0', '+6', '+14', '+20'])
  })

  it('writes the sign on a gain, so a loss reads as one', () => {
    const figure = ratioScalesFigure(props({}, { ratio: 1, db: 0, percent: 100 }))
    const byFactor = new Map(figure.ticks.map((tick) => [tick.factor, tick.db]))
    expect(byFactor.get('2')).toBe('+6')
    expect(byFactor.get('0.5')).toBe('−6')
  })

  it('marks the ratio where it is, and the halves where they belong', () => {
    const figure = ratioScalesFigure(props({}, { ratio: 2, db: 6.0206, percent: 200 }))
    expect(figure.markerX).toBeCloseTo(ratioScaleX(2), 6)
    expect(figure.offScale).toBe(false)
    // Each caption sits at the geometric middle of its own half, which is where a log rule's
    // middle is — the arithmetic middle would put "loss" under 0.55.
    expect(figure.lossX).toBeCloseTo(ratioScaleX(Math.sqrt(0.1)), 6)
    expect(figure.gainX).toBeCloseTo(ratioScaleX(Math.sqrt(10)), 6)
    expect(figure.pill).toContain('200')
  })

  it('parks a ratio off the rule at the end it ran off, and says it did', () => {
    const big = ratioScalesFigure(props({}, { ratio: 1000, db: 60, percent: 100000 }))
    expect(big.markerX).toBe(RATIO_SCALE_RIGHT_X)
    expect(big.offScale).toBe(true)
    // The plaque still prints the real figure: the rule is a place to find yourself, not the answer.
    expect(big.pill).toContain('60')

    const small = ratioScalesFigure(props({}, { ratio: 0.0001, db: -80, percent: 0.01 }))
    expect(small.markerX).toBe(RATIO_SCALE_LEFT_X)
    expect(small.offScale).toBe(true)
  })

  it('keeps the plaque inside the box at either end of the rule', () => {
    for (const ratio of [0.0001, 0.1, 1, 10, 1000]) {
      const figure = ratioScalesFigure(props({}, { ratio, db: 20 * Math.log10(ratio), percent: ratio * 100 }))
      expect(
        insideFigureBox('ratio-scales', figure.pillX, 2),
        `left edge at ${ratio}`,
      ).toBe(true)
      expect(
        insideFigureBox('ratio-scales', figure.pillX + figure.pillWidth, 24),
        `right edge at ${ratio}`,
      ).toBe(true)
    }
  })

  it('draws nothing of the reading where there is no ratio', () => {
    const figure = ratioScalesFigure(props({}, {}))
    expect(figure.pill).toBe('')
    expect(figure.pillWidth).toBe(0)
  })

  it('keeps every tick inside the rule', () => {
    const figure = ratioScalesFigure(props({}, { ratio: 1, db: 0, percent: 100 }))
    for (const tick of figure.ticks) {
      expect(tick.x).toBeGreaterThanOrEqual(RATIO_SCALE_LEFT_X - 1e-9)
      expect(tick.x).toBeLessThanOrEqual(RATIO_SCALE_RIGHT_X + 1e-9)
    }
  })
})

describe('the distortion spectrum', () => {
  it('holds the design’s eighty decibels where that is enough', () => {
    const figure = thdSpectrumFigure(props({ fundamentalDbv: 0 }, { dbc: -60, percent: 0.1 }))
    expect(figure.rangeDb).toBe(SPECTRUM_MIN_RANGE_DB)
    expect(figure.rungs.map((rung) => rung.label)).toEqual([
      '0',
      '−20',
      '−40',
      '−60',
      'dBV',
    ])
  })

  it('opens the axis out for a harmonic the design’s floor would hide', () => {
    // The reason the floor is not fixed: a clean loopback on this bench reads -120 dBc, which an
    // 80 dB axis draws as no bar at all — a measurement this app reports every day, shown as
    // nothing.
    const figure = thdSpectrumFigure(props({ fundamentalDbv: 0 }, { dbc: -120, percent: 0.0001 }))
    expect(figure.rangeDb).toBe(160)
    expect(figure.harmonicTopY).toBeLessThan(SPECTRUM_FLOOR_Y)
    expect(figure.harmonicTopY).toBeGreaterThan(SPECTRUM_TOP_Y)
  })

  it('steps the axis in whole rungs, so the labels stay round', () => {
    for (const dbc of [-60, -85, -100, -161]) {
      const figure = thdSpectrumFigure(props({ fundamentalDbv: 0 }, { dbc, percent: 1 }))
      expect(figure.rangeDb % 80, `${dbc}`).toBe(0)
      for (const rung of figure.rungs.slice(0, -1)) {
        expect(rung.label === '0' || /^−?\d+$/.test(rung.label), rung.label).toBe(true)
      }
    }
  })

  it('reads the rungs in the fundamental’s own level, not in a ratio', () => {
    const figure = thdSpectrumFigure(props({ fundamentalDbv: -6 }, { dbc: -60, percent: 0.1 }))
    expect(figure.rungs[0].label).toBe('−6')
    expect(figure.rungs[1].label).toBe('−26')
  })

  it('draws no drop where the harmonic is not below the fundamental', () => {
    const figure = thdSpectrumFigure(props({ fundamentalDbv: 0 }, { dbc: 0, percent: 100 }))
    expect(figure.noDrop).toBe(true)
    expect(figure.harmonicTopY).toBe(SPECTRUM_TOP_Y)
  })

  it('keeps the harmonic’s bar inside the box whatever it is handed', () => {
    for (const dbc of [0, -1, -60, -200, -1000]) {
      const figure = thdSpectrumFigure(props({ fundamentalDbv: 0 }, { dbc, percent: 1 }))
      expect(insideFigureBox('thd-spectrum', 330, figure.harmonicTopY), `${dbc}`).toBe(true)
      for (const rung of figure.rungs) {
        expect(insideFigureBox('thd-spectrum', 60, rung.y), `rung at ${dbc}`).toBe(true)
      }
    }
  })

  it('says nothing about a reading it has not been given', () => {
    const figure = thdSpectrumFigure(props({}, {}))
    expect(figure.dbcLabel).toBe('')
    expect(figure.percentLabel).toBe('')
    expect(figure.harmonicLabel).toBe('')
  })
})
