import { describe, expect, it } from 'vitest'
import { insideFigureBox } from './figureBox'
import {
  BAND_INK,
  BODY_LEFT_X,
  BODY_RIGHT_X,
  BAND_LEFT_X,
  BAND_RIGHT_X,
  BIN_BASE_Y,
  BIN_SPAN,
  BIN_TOP_Y,
  CORE_FULL_SCALE_MM2,
  CORE_MAX_RADIUS,
  DEPTH_LEFT_X,
  DEPTH_RIGHT_X,
  METER_BOTTOM_Y,
  METER_RANGE_DB,
  METER_TOP_Y,
  REAL_ADC_RANGE_DB,
  SPL_LEFT_X,
  SPL_MAX_DB,
  SPL_RIGHT_X,
  alignmentFigure,
  bitDepthFigure,
  cableFigure,
  fftBinFigure,
  hannPower,
  micHeadroomFigure,
  micSensitivityFigure,
  nyquistFigure,
  resistorColourFigure,
} from './workshopFigures'
import type { FigureProps } from './figureBox'
import { WINDOW_ENBW } from '../workshop'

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

describe('the window and its bandwidth', () => {
  it('draws a Hann lobe that peaks at one and closes at two bins', () => {
    expect(hannPower(0)).toBeCloseTo(1, 9)
    expect(hannPower(1)).toBeCloseTo(0.25, 9)
    expect(hannPower(2)).toBeCloseTo(0, 6)
    expect(hannPower(-1)).toBeCloseTo(0.25, 9)
  })

  it('draws an equal-area rectangle, because the Hann power really integrates to its ENBW', () => {
    // The load-bearing claim of the figure: the brick wall across the lobe has the same area as
    // the lobe. A Hann window integrates to exactly 1.5 bins, so this is true rather than
    // indicative — and if the curve or the constant ever drift apart, this is what says so.
    const step = 1 / 400
    let area = 0
    for (let bins = -5; bins <= 5; bins += step) area += hannPower(bins) * step
    expect(area).toBeCloseTo(1.5, 3)
  })

  /**
   * The fault the port exists for. It drew a Hann lobe whatever the dropdown said, so Flat Top was
   * labelled correctly and given a 3.77-bin brick wall over a 1.5-bin curve — the equal-area
   * claim the figure is built on, false for six of the seven.
   */
  it('draws the lobe of the window that was chosen, not always Hann', () => {
    const lobeAt = (windowIndex: number, bins: number) => {
      const figure = fftBinFigure(props({ windowIndex }))
      const points = pairs(figure.path)
      // The drawn height of the point nearest that offset, as a fraction of the plot.
      const x = figure.binLeftX + (bins / 1) * (figure.binRightX - figure.binLeftX)
      const nearest = points.reduce((best, point) =>
        Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best,
      )
      return (BIN_BASE_Y - nearest.y) / (BIN_BASE_Y - BIN_TOP_Y)
    }

    // One bin out, a rectangular window is at a null and a Flat Top is still near its top.
    const rectangular = WINDOW_ENBW.findIndex((entry) => entry.label === 'Rectangular')
    const flatTop = WINDOW_ENBW.findIndex((entry) => entry.label === 'Flat Top')
    expect(lobeAt(rectangular, 1)).toBeLessThan(0.01)
    expect(lobeAt(flatTop, 1)).toBeGreaterThan(0.5)

    // And every window peaks at the tone's own bin, so the curves differ in width and not in level.
    for (const index of WINDOW_ENBW.keys()) {
      expect(lobeAt(index, 0), WINDOW_ENBW[index].label).toBeCloseTo(1, 2)
    }
  })

  it('names the window it drew', () => {
    for (const [index, entry] of WINDOW_ENBW.entries()) {
      expect(fftBinFigure(props({ windowIndex: index })).windowName).toBe(entry.label)
    }
  })

  it('centres the rectangle on the lobe and keeps the curve in the plot', () => {
    const figure = fftBinFigure(props({ windowIndex: 1 }, { enbwBins: 1.5, binWidthHz: 2.93 }))
    const centre = (figure.enbwLeftX + figure.enbwRightX) / 2
    expect(centre).toBeCloseTo(figure.binLeftX, 6)
    for (const point of pairs(figure.path)) {
      expect(point.y).toBeGreaterThanOrEqual(BIN_TOP_Y - 1e-6)
      expect(point.y).toBeLessThanOrEqual(BIN_BASE_Y + 1e-6)
      expect(insideFigureBox('fft-bin', point.x, point.y)).toBe(true)
    }
    expect(figure.ticks).toHaveLength(2 * BIN_SPAN + 1)
  })
})

describe('the usable band', () => {
  it('leaves the cliff between the usable band and Nyquist', () => {
    const figure = nyquistFigure(props({}, { nyquistHz: 96000, usableHz: 90240 }))
    expect(figure.cliffX).toBeLessThan(figure.nyquistX)
    expect(figure.cliffX + figure.cliffWidth).toBeCloseTo(figure.nyquistX, 6)
    expect(figure.usableWidth).toBeCloseTo(figure.cliffX - BAND_LEFT_X, 6)
  })

  it('runs the scale past Nyquist so the cliff is not at the edge', () => {
    for (const nyquistHz of [24000, 96000, 192000]) {
      const figure = nyquistFigure(props({}, { nyquistHz, usableHz: nyquistHz * 0.94 }))
      expect(figure.spanHz, `${nyquistHz}`).toBeGreaterThan(nyquistHz)
      expect(figure.nyquistX).toBeLessThan(BAND_RIGHT_X)
      expect(insideFigureBox('nyquist', figure.nyquistX, 60)).toBe(true)
    }
  })

  it('marks the audio band on the same scale', () => {
    const figure = nyquistFigure(props({}, { nyquistHz: 96000, usableHz: 90240 }))
    expect(figure.audioX).toBeGreaterThan(BAND_LEFT_X)
    expect(figure.audioX).toBeLessThan(figure.cliffX)
  })
})

describe('the bit-depth span', () => {
  it('marks what a real converter reaches, where the word length promises more', () => {
    const deep = bitDepthFigure(props({}, { fullScaleDbv: 18, floorDbv: -128.26, dynamicRangeDb: 146.26 }))
    expect(deep.beyondReal).toBe(true)
    expect(deep.realX).toBeGreaterThan(deep.floorX)
    expect(deep.realX).toBeLessThan(deep.fullScaleX)

    const shallow = bitDepthFigure(props({}, { fullScaleDbv: 18, floorDbv: -78, dynamicRangeDb: 96 }))
    expect(shallow.beyondReal).toBe(false)
    expect(REAL_ADC_RANGE_DB).toBe(120)
  })

  it('keeps both marks inside the scale at any word length', () => {
    for (const bits of [8, 16, 24, 32]) {
      const range = 6.02 * bits + 1.76
      const figure = bitDepthFigure(
        props({}, { fullScaleDbv: 18, floorDbv: 18 - range, dynamicRangeDb: range }),
      )
      expect(figure.floorX, `${bits}`).toBeGreaterThanOrEqual(DEPTH_LEFT_X - 1e-6)
      expect(figure.fullScaleX).toBeLessThanOrEqual(DEPTH_RIGHT_X + 1e-6)
      expect(insideFigureBox('bit-depth', figure.floorX, 90)).toBe(true)
    }
  })
})

describe('the alignment meter', () => {
  it('reads the same rung in two scales, offset by the full-scale level', () => {
    // Which is what an alignment level *is*: this mark on the digital scale is that voltage.
    const figure = alignmentFigure(props({ fullScaleDbv: 18, alignmentDbfs: -18 }))
    const top = figure.rungs[0]
    expect(top.dbfs).toBe('0')
    expect(top.dbv).toBe('18')
    const next = figure.rungs[1]
    expect(Number(next.dbv) - Number(next.dbfs)).toBe(18)
  })

  it('splits the meter at the alignment level, headroom above and signal below', () => {
    const figure = alignmentFigure(props({ fullScaleDbv: 18, alignmentDbfs: -18 }))
    expect(figure.headroomHeight + figure.belowHeight).toBeCloseTo(METER_BOTTOM_Y - METER_TOP_Y, 6)
    expect(figure.alignmentY).toBeGreaterThan(METER_TOP_Y)
    expect(figure.alignmentY).toBeLessThan(METER_BOTTOM_Y)
  })

  it('clamps an alignment level below the meter’s own range', () => {
    const deep = alignmentFigure(props({ fullScaleDbv: 18, alignmentDbfs: -METER_RANGE_DB - 20 }))
    expect(deep.alignmentY).toBeCloseTo(METER_BOTTOM_Y, 6)
    expect(deep.headroomHeight).toBeCloseTo(METER_BOTTOM_Y - METER_TOP_Y, 6)
  })
})

describe('the microphone chain', () => {
  it('turns the level into pascals, which is the step the chain exists to show', () => {
    // One pascal is 94 dB SPL by definition, and six decibels is twice the pressure.
    expect(micSensitivityFigure(props({ splDb: 94 })).stages[1].value).toContain('1.000')
    const louder = micSensitivityFigure(props({ splDb: 100 })).stages[1].value
    expect(louder).toContain('1.99')
  })

  it('draws four stages with an arrow between each pair', () => {
    const figure = micSensitivityFigure(props({ splDb: 94 }))
    expect(figure.stages).toHaveLength(4)
    expect(figure.arrows).toHaveLength(3)
    for (const stage of figure.stages) {
      expect(insideFigureBox('mic-sensitivity', stage.x + stage.width, 122), stage.name).toBe(true)
    }
  })
})

describe('the headroom scale', () => {
  it('puts the clipping point where the green stops and the red starts', () => {
    const figure = micHeadroomFigure(props({}, { maxSplDb: 150.4 }))
    expect(figure.overX).toBeCloseTo(SPL_LEFT_X + figure.safeWidth, 6)
    expect(figure.overX + figure.overWidth).toBeCloseTo(SPL_RIGHT_X, 6)
    expect(figure.offScale).toBe(false)
  })

  it('clamps a chain that cannot clip inside the scale, and says so', () => {
    const figure = micHeadroomFigure(props({}, { maxSplDb: SPL_MAX_DB + 20 }))
    expect(figure.clipX).toBe(SPL_RIGHT_X)
    expect(figure.offScale).toBe(true)
  })

  it('marks only the levels it has a voltage for', () => {
    expect(micHeadroomFigure(props({}, {})).marks).toHaveLength(0)
    expect(micHeadroomFigure(props({}, { outputAt94Dbv: -38 })).marks).toHaveLength(1)
  })
})

describe('the cable', () => {
  it('shows one run’s resistance, not the loop’s', () => {
    // Two resistors and not one is the whole point: the current goes out and comes back.
    const figure = cableFigure(props({}, { loopOhms: 0.1318, areaMm2: 1.309 }))
    expect(figure.runOhms).toContain('65.9')
  })

  it('draws the conductor to area, so doubling the section looks like it', () => {
    const small = cableFigure(props({}, { areaMm2: 1 }))
    const double = cableFigure(props({}, { areaMm2: 2 }))
    expect(double.coreRadius / small.coreRadius).toBeCloseTo(Math.SQRT2, 6)
  })

  it('stops the disc at full size and says it has', () => {
    const huge = cableFigure(props({}, { areaMm2: CORE_FULL_SCALE_MM2 * 4 }))
    expect(huge.coreRadius).toBeCloseTo(CORE_MAX_RADIUS, 6)
    expect(huge.oversize).toBe(true)
    expect(cableFigure(props({}, { areaMm2: 1 })).oversize).toBe(false)
  })
})

describe('the resistor', () => {
  it('draws each band in its own colour and says what it means', () => {
    // Brown, black, red, gold is 1 kilohm at 5 per cent, which is the design's own example.
    const figure = resistorColourFigure(
      props({ band1: 1, band2: 0, multiplier: 2, tolerance: 5 }, { ohms: 1000 }),
    )
    expect(figure.bands.map((band) => band.colour)).toEqual([
      BAND_INK.Brown,
      BAND_INK.Black,
      BAND_INK.Red,
      BAND_INK.Gold,
    ])
    expect(figure.bands.map((band) => band.reading)).toEqual(['1', '0', '× 100', '± 5 %'])
    expect(figure.value).toContain('1000')
  })

  it('writes a gold or silver multiplier as the division it is', () => {
    const gold = resistorColourFigure(props({ band1: 2, band2: 7, multiplier: 10, tolerance: 5 }))
    expect(gold.bands[2].reading).toBe('÷ 10')
  })

  it('falls back to the first colour rather than drawing nothing for a bad index', () => {
    const figure = resistorColourFigure(props({ band1: 99, band2: -4, multiplier: 50, tolerance: 7 }))
    expect(figure.bands).toHaveLength(4)
    for (const band of figure.bands) expect(band.colour).toBeTruthy()
  })

  it('has an ink for every colour the three band lists name', () => {
    // The one table in these figures that carries literal colours, and the one that would fail
    // silently: a colour with no ink draws as black, which on a resistor is a real digit.
    for (const label of ['Black', 'Brown', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Violet', 'Grey', 'White', 'Gold', 'Silver']) {
      expect(BAND_INK[label], label).toBeTruthy()
    }
  })

  it('draws as many bands as the part has, left to right, the tolerance set apart', () => {
    const count = (bands: number) => resistorColourFigure(props({ bands, band1: 1, band2: 0, band3: 0, multiplier: 1, tolerance: 0, tempco: 2 }))
    expect(count(3).bands.map((band) => band.role)).toEqual(['1st', '2nd', 'multiplier'])
    expect(count(3).value).toBe('')
    const six = count(6)
    expect(six.bands.map((band) => band.role)).toEqual(['1st', '2nd', '3rd', 'multiplier', 'tolerance', 'tempco'])
    expect(six.bands.at(-1)!.reading).toBe('50 ppm/K')
    const xs = six.bands.map((band) => band.x)
    expect([...xs].sort((a, b) => a - b)).toEqual(xs)
    // Every band fits on the body.
    for (const x of xs) expect(x).toBeGreaterThan(BODY_LEFT_X + 20)
    for (const x of xs) expect(x + 22).toBeLessThan(BODY_RIGHT_X - 20)
  })
})
