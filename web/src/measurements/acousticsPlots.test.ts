import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { EnergyDecayBandJson, StepResponseJson } from '../api/client'
import {
  PLOT_AREA,
  energyPlot,
  gateFigure,
  niceStep,
  rangeBar,
  resolvedFigure,
  stepPlot,
  tickLabel,
  timeAxisUnit,
} from './acousticsPlots'
import { formatTime } from './impulseAnalysis'

/**
 * A first-order step, 1 − e^(−t/τ), sampled into `columns` columns of `dtS` from −1 ms — the shape
 * the server's trace has (StepResponse.cs draws from LookbackS before the peak), with a settled
 * level and readings consistent with it: rise 2.197·τ, no overshoot.
 */
function firstOrderStep(tauS: number, settled = 1, columns = 2000, dtS = 25e-6): StepResponseJson {
  const timeS: number[] = []
  const v: number[] = []
  for (let i = 0; i < columns; i++) {
    const t = -0.001 + i * dtS
    timeS.push(t)
    v.push(t <= 0 ? 0 : settled * (1 - Math.exp(-t / tauS)))
  }
  return {
    timeS,
    minValue: v,
    maxValue: v,
    sampleRateHz: 48000,
    fullSampleCount: columns,
    readingWindowS: 0.004,
    settledLevel: settled,
    peakLevel: settled,
    peakTimeS: 0.004,
    riseTimeS: 2.197 * tauS,
    overshootPercent: 0,
    settlingTimeS: 3.9 * tauS,
    settlingBandPercent: 2,
  }
}

const xOfTime = (plot: { fromS: number; toS: number }, t: number) =>
  PLOT_AREA.left + ((t - plot.fromS) / (plot.toS - plot.fromS)) * (PLOT_AREA.right - PLOT_AREA.left)

describe('the axis arithmetic', () => {
  it('picks the unit a span is read in', () => {
    expect(timeAxisUnit(20e-6).unit).toBe('µs')
    expect(timeAxisUnit(0.004).unit).toBe('ms')
    expect(timeAxisUnit(1.5).unit).toBe('s')
  })

  it('steps on the 1-2-5 ladder', () => {
    expect(niceStep(20, 4)).toBe(5)
    expect(niceStep(700, 4)).toBe(200)
    expect(niceStep(0.9, 4)).toBe(0.5)
    expect(niceStep(0.7, 4)).toBe(0.2)
    expect(niceStep(80, 4)).toBe(20)
  })

  it('labels with a real minus and no needless digits', () => {
    expect(tickLabel(-20, 20)).toBe('−20')
    expect(tickLabel(0.5, 0.5)).toBe('0.5')
    expect(tickLabel(1, 0.5)).toBe('1')
    expect(tickLabel(-0, 1)).toBe('0')
  })
})

describe('the step plot', () => {
  it('frames the edge rather than the whole drawn record', () => {
    const step = firstOrderStep(80e-6)
    const plot = stepPlot(step, formatTime)!
    // The record runs −1 ms to +49 ms; the window opens before the rise and stays inside the read.
    expect(plot.fromS).toBeLessThan(0.0001)
    expect(plot.fromS).toBeGreaterThan(-0.001)
    expect(plot.toS).toBeLessThanOrEqual(step.readingWindowS)
    expect(plot.toS - plot.fromS).toBeLessThan(0.0025)
  })

  it('marks the rise where the trace crosses 10 %, as long as the reading says', () => {
    const tau = 80e-6
    const step = firstOrderStep(tau)
    const plot = stepPlot(step, formatTime)!
    // 1 − e^(−t/τ) = 0.1 at t = τ·ln(1/0.9).
    const t10 = tau * Math.log(1 / 0.9)
    expect(plot.rise!.x10).toBeCloseTo(xOfTime(plot, t10), 0)
    expect(plot.rise!.x90 - plot.rise!.x10).toBeCloseTo(xOfTime(plot, t10 + step.riseTimeS!) - xOfTime(plot, t10), 0)
    expect(plot.rise!.label).toBe(formatTime(step.riseTimeS))
    // The 10 % mark stops at 0.1 of the way from 0 to 1 on the level axis, the 90 % one at 0.9.
    expect(plot.rise!.y10).toBeGreaterThan(plot.rise!.y90)
  })

  it('normalises an inverting step so it still rises to 1', () => {
    const plot = stepPlot(firstOrderStep(80e-6, -19.6), formatTime)!
    const upright = stepPlot(firstOrderStep(80e-6, 1), formatTime)!
    expect(plot.inverted).toBe(true)
    expect(plot.path).toBe(upright.path)
  })

  it('draws the overshoot line only where there is overshoot to draw', () => {
    const step = firstOrderStep(80e-6)
    expect(stepPlot(step, formatTime)!.overshoot).toBeNull()
    const ringing = { ...step, overshootPercent: 12.8 }
    const plot = stepPlot(ringing, formatTime)!
    expect(plot.overshoot!.label).toBe('overshoot 12.8 %')
    // Above the settled level: smaller y than the settling band's top.
    expect(plot.overshoot!.y).toBeLessThan(plot.settleBand.top)
  })

  it('puts the settling band either side of 1, ±2 %', () => {
    const plot = stepPlot(firstOrderStep(80e-6), formatTime)!
    expect(plot.settleBand.bottom).toBeGreaterThan(plot.settleBand.top)
    const one = plot.yTicks.find((tick) => tick.label === '1')!
    expect(Math.abs((plot.settleBand.top + plot.settleBand.bottom) / 2 - one.at)).toBeLessThan(0.2)
  })

  it('draws nothing for a step that never rises', () => {
    expect(stepPlot({ ...firstOrderStep(80e-6), settledLevel: null }, formatTime)).toBeNull()
    expect(stepPlot(null, formatTime)).toBeNull()
  })

  it('stays inside the plot area', () => {
    const plot = stepPlot({ ...firstOrderStep(80e-6), overshootPercent: 30 }, formatTime)!
    for (const m of plot.path.matchAll(/[ML]([\d.]+) ([\d.]+)/g)) {
      const x = Number(m[1])
      const y = Number(m[2])
      expect(x).toBeGreaterThanOrEqual(PLOT_AREA.left - 0.05)
      expect(x).toBeLessThanOrEqual(PLOT_AREA.right + 0.05)
      expect(y).toBeGreaterThanOrEqual(PLOT_AREA.top - 0.05)
      expect(y).toBeLessThanOrEqual(PLOT_AREA.bottom + 0.05)
    }
  })
})

/** A clean exponential decay at `rt60` seconds, the Schroeder curve a straight line in dB. */
function decayBand(rt60: number, rangeDb: number, withFits = true): EnergyDecayBandJson {
  const timeS: number[] = []
  const levelDb: number[] = []
  const end = (rangeDb / 60) * rt60
  for (let i = 0; i <= 600; i++) {
    const t = (i / 600) * end
    timeS.push(t)
    levelDb.push((-60 * t) / rt60)
  }
  levelDb[levelDb.length - 1] = -200 // the compensated integral's own plunge at its end
  const fit = { timeS: rt60, linearity: 0.999, fromS: 0, toS: end, interceptDb: -5, slopeDbPerS: -60 / rt60 }
  return {
    centreHz: null,
    timeS,
    levelDb,
    edt: withFits ? fit : null,
    t20: withFits ? fit : null,
    t30: withFits ? fit : null,
    c50Db: null,
    c80Db: null,
    d50Percent: null,
    centreTimeS: 0.01,
    decayRangeDb: rangeDb,
    truncationS: end,
  }
}

describe('the energy-decay plot', () => {
  it('runs its level axis to the next 20 dB below the floor', () => {
    expect(energyPlot(decayBand(0.5, 62), (db) => `${db} dB`)!.bottomDb).toBe(-80)
    expect(energyPlot(decayBand(0.5, 78.8), (db) => `${db} dB`)!.bottomDb).toBe(-100)
    // At least 40 dB, so a short decay is not a cliff.
    expect(energyPlot(decayBand(0.5, 12), (db) => `${db} dB`)!.bottomDb).toBe(-40)
  })

  it('draws a straight decay as a straight line, clamped at the bottom', () => {
    const plot = energyPlot(decayBand(0.5, 62), (db) => `${db} dB`)!
    const points = [...plot.path.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])])
    expect(points[0]).toEqual([PLOT_AREA.left, PLOT_AREA.top])
    expect(points[points.length - 1][1]).toBeCloseTo(PLOT_AREA.bottom, 1)
    // Halfway along the time axis the curve has fallen half its 62 dB, on a 0…−80 axis.
    const mid = points[300]
    const expectedY = PLOT_AREA.top + (31 / 80) * (PLOT_AREA.bottom - PLOT_AREA.top)
    expect(mid[1]).toBeCloseTo(expectedY, 0)
  })

  it('shades the T20 and T30 ranges only where the fit exists, and marks the floor', () => {
    const plot = energyPlot(decayBand(0.5, 62), (db) => `${db.toFixed(1)} dB`)!
    const y = (db: number) => PLOT_AREA.top + (-db / 80) * (PLOT_AREA.bottom - PLOT_AREA.top)
    expect(plot.t20!.top).toBeCloseTo(y(-5), 0)
    expect(plot.t20!.bottom).toBeCloseTo(y(-25), 0)
    expect(plot.t30!.bottom).toBeCloseTo(y(-35), 0)
    expect(plot.floor!.y).toBeCloseTo(y(-62), 0)
    expect(plot.floor!.label).toBe('floor · range 62.0 dB')
    const bare = energyPlot(decayBand(0.5, 62, false), (db) => `${db} dB`)!
    expect(bare.t20).toBeNull()
    expect(bare.t30).toBeNull()
  })

  it('labels time in the unit the decay is read in', () => {
    expect(energyPlot(decayBand(0.0005, 60), (db) => `${db} dB`)!.unit).toBe('µs')
    expect(energyPlot(decayBand(0.5, 60), (db) => `${db} dB`)!.unit).toBe('ms')
  })
})

describe('the small figures', () => {
  it('fills the decay-range bar on a 90 dB scale with the 35 and 45 dB needs marked', () => {
    expect(rangeBar(79).fill).toBeCloseTo(0.878, 3)
    expect(rangeBar(120).fill).toBe(1)
    expect(rangeBar(35).t20Mark).toBeCloseTo(35 / 90, 6)
    expect(rangeBar(35).t30Mark).toBeCloseTo(0.5, 6)
  })

  it('puts the gate around the peak in proportion', () => {
    const g = gateFigure(1, 20)!
    expect(g.x0).toBeLessThan(g.peak)
    expect(g.peak).toBeLessThan(g.x1)
    expect((g.peak - g.x0) / (g.x1 - g.x0)).toBeCloseTo(1 / 21, 2)
    expect(gateFigure(0, 0)).toBeNull()
  })

  it('places the resolution limit on a log axis to Nyquist', () => {
    expect(resolvedFigure(10, 48000)).toBe(6)
    expect(resolvedFigure(24000, 48000)).toBe(194)
    const at = resolvedFigure(48, 48000)!
    expect(at).toBeCloseTo(6 + (Math.log10(4.8) / Math.log10(2400)) * 188, 1)
  })
})

describe('the Acoustics tab draws its plots from these', () => {
  const panel = readFileSync(resolve(__dirname, '../components/ImpulseAcousticsPanel.vue'), 'utf8')
  it('reads the step trace and the broadband curve, not the figures', () => {
    expect(panel).toContain('stepPlot(props.step')
    expect(panel).toContain('energyPlot(props.energy?.broadband')
  })
})
