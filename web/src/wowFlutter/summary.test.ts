import { describe, expect, it } from 'vitest'
import type { WowFlutterChannel } from '../api/client'
import {
  barFraction,
  barScalePercent,
  belowResolution,
  dropoutsLabel,
  formatPeriod,
  formatYTick,
  lineBand,
  lineChartGeometry,
  lineX,
  lineXTicks,
  lineY,
  lineYTicks,
  resolutionNote,
  speedReading,
  wowFlutterCards,
  wowFlutterSplit,
} from './summary'

const BOX = { left: 46, right: 746, top: 12, bottom: 122 }

describe('the bars share one scale', () => {
  it('is 0.2 % until a figure is larger, then climbs a 1-2-5 ladder', () => {
    expect(barScalePercent([0.066, 0.15, null])).toBe(0.2)
    expect(barScalePercent([0.2])).toBe(0.2)
    expect(barScalePercent([0.21])).toBe(0.5)
    expect(barScalePercent([0.04, 1.4])).toBe(2)
    expect(barScalePercent([])).toBe(0.2)
  })

  it('fills a bar by its figure over the scale, and an absent figure not at all', () => {
    expect(barFraction(0.066, 0.2)).toBeCloseTo(0.33, 12)
    expect(barFraction(0.15, 0.2)).toBeCloseTo(0.75, 12)
    expect(barFraction(null, 0.2)).toBe(0)
    expect(barFraction(Number.NaN, 0.2)).toBe(0)
    expect(barFraction(5, 0.2)).toBe(1)
  })
})

describe('wow against flutter', () => {
  it('splits the two RMS values into shares that add to 100, and says which dominates', () => {
    const s = wowFlutterSplit(0.05, 0.035)!
    expect([s.wowShare, s.flutterShare]).toEqual([59, 41])
    expect(s.verdict).toBe('wow')
    expect(s.text).toBe('Slow speed variation dominates (59 : 41 of the two RMS values)')
    expect(wowFlutterSplit(0.02, 0.08)!.verdict).toBe('flutter')
    expect(wowFlutterSplit(0.05, 0.05)!.verdict).toBe('even')
  })

  it('claims no split where there is nothing to split', () => {
    expect(wowFlutterSplit(0, 0)).toBeNull()
    expect(wowFlutterSplit(null, 0.04)).toBeNull()
    expect(wowFlutterSplit(Number.NaN, 0.04)).toBeNull()
  })
})

describe('the speed reading', () => {
  it('words the error from the sign, with the two frequencies', () => {
    const r = speedReading(0.308, 3159.69, 3150)
    expect(r.direction).toBe('fast')
    expect(r.text).toBe('runs fast: 3159.69 Hz for 3150.00 Hz')
    expect(r.position).toBeCloseTo(0.308, 12)
    expect(speedReading(-1.5, 3102.75, 3150)).toMatchObject({ direction: 'slow', position: -1 })
  })

  it('follows what the figure shows: a figure that rounds to 0.000 is on speed', () => {
    expect(speedReading(0.0002, 3150, 3150).direction).toBe('on-speed')
    expect(speedReading(0.0002, 3150, 3150).text).toBe('on speed: 3150.00 Hz for 3150.00 Hz')
  })

  it('says so, and draws nothing, where there is no tone', () => {
    expect(speedReading(null, null, 3150).direction).toBe('unknown')
  })
})

describe('the lines', () => {
  it('writes a period in seconds or milliseconds', () => {
    expect(formatPeriod(0.464)).toBe('2.16 s')
    expect(formatPeriod(9.58)).toBe('104 ms')
    expect(formatPeriod(120)).toBe('8.3 ms')
    expect(formatPeriod(0.05)).toBe('20.0 s')
    expect(formatPeriod(0)).toBe('—')
  })

  it('puts a line in the wow band under 6 Hz and the flutter band from there', () => {
    expect(lineBand(0.464)).toBe('wow')
    expect(lineBand(5.99)).toBe('wow')
    expect(lineBand(6)).toBe('flutter')
  })

  it('flags a line under the resolution, and only that', () => {
    expect(belowResolution({ frequencyHz: 0.464, percent: 0.1 }, 0.61)).toBe(true)
    expect(belowResolution({ frequencyHz: 9.58, percent: 0.05 }, 0.61)).toBe(false)
    expect(belowResolution({ frequencyHz: 0.464, percent: 0.1 }, 0)).toBe(false)
  })

  it('explains a flagged line, and says nothing where none is flagged', () => {
    const lines = [
      { frequencyHz: 0.464, percent: 0.103 },
      { frequencyHz: 9.58, percent: 0.05 },
    ]
    expect(resolutionNote(lines, 0.61, 2.6)).toBe(
      '0.464 Hz lies below the 0.61 Hz resolution and its 2.16 s period fits barely once in the 2.6 s analysed — read its frequency and level as rough. A longer run (≥ 15 s) would resolve it.',
    )
    expect(resolutionNote([lines[1]], 0.15, 26.5)).toBeNull()
  })

  it('names several flagged lines, and reads the lowest one for the advice', () => {
    const note = resolutionNote([{ frequencyHz: 0.3, percent: 0.1 }, { frequencyHz: 0.5, percent: 0.1 }], 0.61, 6)!
    expect(note).toContain('0.300 Hz and 0.500 Hz lie below')
    expect(note).toContain('the lowest one’s 3.33 s period fits barely once')
    expect(resolutionNote([{ frequencyHz: 0.5, percent: 0.1 }], 0.61, 6)).toContain('fits about 3.0 times')
  })
})

describe('the line chart geometry', () => {
  const lines = [
    { frequencyHz: 0.464, percent: 0.103 },
    { frequencyHz: 9.58, percent: 0.05 },
  ]
  const g = lineChartGeometry(lines, BOX)

  it('runs 0.1 to 100 Hz, or to 200 where a line needs it', () => {
    expect([g.xMinHz, g.xMaxHz]).toEqual([0.1, 100])
    expect(lineChartGeometry([{ frequencyHz: 150, percent: 0.1 }], BOX).xMaxHz).toBe(200)
    expect(lineXTicks(g)).toEqual([0.1, 1, 10, 100])
  })

  it('puts the decades evenly across the plot', () => {
    expect(lineX(g, 0.1)).toBe(46)
    expect(lineX(g, 100)).toBe(746)
    expect(lineX(g, 1)).toBeCloseTo(46 + 700 / 3, 9)
    expect(lineX(g, 0.01)).toBe(46)
  })

  it('tops the deviation axis on a 1-2-5 step with at most four, above the largest line', () => {
    expect(g.yStepPercent).toBe(0.05)
    expect(g.yTopPercent).toBeCloseTo(0.15, 12)
    expect(g.yTopPercent).toBeGreaterThan(0.103)
    expect(lineYTicks(g).map((v) => formatYTick(v, g.yStepPercent))).toEqual(['0.00', '0.05', '0.10', '0.15'])
    expect(lineY(g, 0)).toBe(122)
    expect(lineY(g, g.yTopPercent)).toBe(12)
  })

  it('has a usable axis for lines that read nothing', () => {
    const empty = lineChartGeometry([{ frequencyHz: 1, percent: 0 }], BOX)
    expect(empty.yTopPercent).toBeGreaterThan(0)
    expect(formatYTick(2, 2)).toBe('2')
  })
})

describe('the dropouts pill', () => {
  it('is clean at none and counts otherwise', () => {
    expect(dropoutsLabel(0)).toEqual({ text: '0 dropouts', clean: true })
    expect(dropoutsLabel(1)).toEqual({ text: '1 dropout', clean: false })
    expect(dropoutsLabel(200)).toEqual({ text: '200 dropouts', clean: false })
  })
})

describe('the cards', () => {
  const channel: WowFlutterChannel = {
    readings: {
      meanFrequencyHz: 3159.69,
      speedErrorPercent: 0.308,
      driftPercent: 0.013,
      weighted2SigmaPercent: 0.066,
      weightedRmsPercent: 0.036,
      weightedPeakPercent: 0.072,
      unweightedPeakPercent: 0.15,
      unweightedRmsPercent: 0.079,
      wowRmsPercent: 0.05,
      flutterRmsPercent: 0.035,
      analysedSeconds: 2.6,
      invalidSeconds: 0,
      dropouts: 0,
    },
    carrierLevelDbv: -20,
    timeS: [],
    unweightedMin: [],
    unweightedMax: [],
    weightedMin: [],
    weightedMax: [],
    spectrumHz: [],
    spectrumPercent: [],
    peaks: [],
    spectrumResolutionHz: 0.61,
  }

  it('writes the design’s figures from the design’s readings', () => {
    const c = wowFlutterCards(channel, 3150)
    expect(c.scalePercent).toBe(0.2)
    expect(c.weighted).toMatchObject({ headline: '0.066 %', rms: '0.036 %', peak: '0.072 %' })
    expect(c.weighted.headlineBar).toBeCloseTo(0.33, 12)
    expect(c.weighted.rmsBar).toBeCloseTo(0.18, 12)
    expect(c.weighted.peakBar).toBeCloseTo(0.36, 12)
    expect(c.unweighted).toMatchObject({ peak: '0.150 %', rms: '0.079 %' })
    expect(c.unweighted.peakBar).toBeCloseTo(0.75, 12)
    expect(c.unweighted.rmsBar).toBeCloseTo(0.395, 12)
    expect(c.wow).toBe('0.050 %')
    expect(c.flutter).toBe('0.035 %')
    expect(c.speed.value).toBe('+0.308 %')
    expect(c.drift).toBe('0.013 %')
  })

  it('dashes a figure the run could not read and draws its bar empty', () => {
    const c = wowFlutterCards({ ...channel, readings: { ...channel.readings, weighted2SigmaPercent: null, wowRmsPercent: null } }, null)
    expect(c.weighted.headline).toBe('—')
    expect(c.weighted.headlineBar).toBe(0)
    expect(c.split).toBeNull()
  })
})
