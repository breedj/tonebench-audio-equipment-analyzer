import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import { delayReadings } from './measurements'
import {
  bandwidthPlot,
  compactHz,
  delayEdge,
  delayEdgeNote,
  measurementsTable,
  octaveSpan,
  referenceNote,
} from './measurementsTab'

function band(lowerHz: number, upperHz: number, dropDb = 1, clamped: [boolean, boolean] = [false, false]) {
  return {
    dropDb,
    symmetric: dropDb === 1,
    lowerHz,
    upperHz,
    bandwidthHz: upperHz - lowerHz,
    lowerClamped: clamped[0],
    upperClamped: clamped[1],
  }
}

/** The figures of Joost's 2026-12-14 screenshot: 4.39 Hz – 90.9 kHz, peak 1.47 kHz. */
function trace(over: Partial<ResponseTrace> = {}): ResponseTrace {
  const n = 200
  const freqHz: number[] = []
  for (let i = 0; i < n; i++) freqHz.push(4.39 * Math.pow(90900 / 4.39, i / (n - 1)))
  return {
    kind: 'Left',
    startFreqHz: 4.39,
    endFreqHz: 90900,
    freqHz,
    magnitudeMinDb: freqHz.map(() => 0),
    magnitudeMaxDb: freqHz.map(() => 0),
    phaseDeg: freqHz.map(() => 0),
    coherence: freqHz.map(() => 1),
    groupDelayS: freqHz.map((f) => 0.2 / f),
    phaseDelayS: freqHz.map(() => 6e-4),
    oneDb: band(13, 59600),
    threeDb: band(6.88, 90800, 3),
    peakDb: 0,
    peakFreqHz: 1470,
    referenceDb: 0,
    referenceMode: 'BandMedian',
    referenceFellBackToPeak: false,
    ...over,
  }
}

const REF = { lowHz: 200, highHz: 2000 }

describe('the Measurements tab arithmetic', () => {
  it('labels a frequency in three figures, with a k above a kilohertz', () => {
    expect(compactHz(6.88)).toBe('6.88')
    expect(compactHz(13)).toBe('13.0')
    expect(compactHz(147.9)).toBe('148')
    expect(compactHz(1470)).toBe('1.47k')
    expect(compactHz(59600)).toBe('59.6k')
    expect(compactHz(100000)).toBe('100k')
    expect(compactHz(1e6)).toBe('1.00M')
    expect(compactHz(0)).toBe('—')
  })

  it('spans a band in octaves, and says "at least" where a corner was never reached', () => {
    expect(octaveSpan(band(13, 59600))).toBe('12.2 oct')
    expect(octaveSpan(band(6.88, 90800))).toBe('13.7 oct')
    expect(octaveSpan(band(6.88, 90800, 3, [false, true]))).toBe('> 13.7 oct')
    expect(octaveSpan(band(0, 0))).toBe('—')
  })

  it('draws the axis over whole decades around the measured band, the last labelled in Hz', () => {
    const plot = bandwidthPlot(trace(), 780, REF)!
    expect(plot.ticks.map((t) => t.label)).toEqual(['1', '10', '100', '1k', '10k', '100k Hz'])
    expect(plot.ticks[0].x).toBe(plot.axisX0)
    expect(plot.ticks.at(-1)!.x).toBe(plot.axisX1)
  })

  it('puts the bands, the reference and the peak where their frequencies are on that axis', () => {
    const plot = bandwidthPlot(trace(), 780, REF)!
    const x = (hz: number) => plot.axisX0 + (Math.log10(hz) / 5) * (plot.axisX1 - plot.axisX0)
    const [threeDb, oneDb] = plot.bars
    expect(threeDb.marker).toBe('threeDb')
    expect(threeDb.x0).toBeCloseTo(x(6.88), 6)
    expect(threeDb.x1).toBeCloseTo(x(90800), 6)
    expect(threeDb.y).toBeLessThan(oneDb.y)
    expect(oneDb.lowLabel).toBe('13.0')
    expect(oneDb.highLabel).toBe('59.6k')
    expect(plot.reference!.x0).toBeCloseTo(x(200), 6)
    expect(plot.reference!.x1).toBeCloseTo(x(2000), 6)
    expect(plot.peak!.x).toBeCloseTo(x(1470), 6)
    expect(plot.peak!.label).toBe('peak 1.47k')
    expect(plot.measured.label).toBe('measured 4.39 Hz – 90.9 kHz')
  })

  it('shades no reference band under a peak reference or where the band fell back to the peak', () => {
    expect(bandwidthPlot(trace({ referenceMode: 'Peak' }), 780, REF)!.reference).toBeNull()
    expect(bandwidthPlot(trace({ referenceFellBackToPeak: true }), 780, REF)!.reference).toBeNull()
  })

  it('draws a corner that was never reached open-ended and marks its label', () => {
    const plot = bandwidthPlot(trace({ threeDb: band(6.88, 90900, 3, [false, true]) }), 780, REF)!
    expect(plot.bars[0].highClamped).toBe(true)
    expect(plot.bars[0].highLabel).toBe('>90.9k')
  })

  it('moves the measured label off the top line where the peak label would run into it', () => {
    expect(bandwidthPlot(trace(), 780, REF)!.measured.labelY).toBe(20)
    expect(bandwidthPlot(trace({ peakFreqHz: 12 }), 780, REF)!.measured.labelY).toBeGreaterThan(60)
  })

  it('keeps every label on the plot at a narrow width', () => {
    const plot = bandwidthPlot(trace({ peakFreqHz: 85000 }), 360, REF)!
    expect(plot.peak!.anchor).toBe('end')
    for (const bar of plot.bars) expect(bar.x1).toBeLessThanOrEqual(plot.axisX1)
    expect(bandwidthPlot(trace(), 60, REF)).toBeNull()
  })

  it('badges a delay extreme that sits on the first or last column, and only then', () => {
    const t = trace()
    const d = delayReadings(t, REF)
    expect(delayEdge(t, d.groupDelayMax)).toBe('low')
    expect(delayEdge(t, d.groupDelayMin)).toBe('high')
    const middle = trace({ groupDelayS: t.freqHz.map((f) => -Math.abs(Math.log10(f / 1000))) })
    expect(delayEdge(middle, delayReadings(middle, REF).groupDelayMax)).toBeNull()
    expect(delayEdgeNote('GD maximum', 'low', 4.39)).toMatch(/^GD maximum sits at 4\.39 Hz, the low end.*below the sweep\.$/)
    expect(delayEdgeNote('GD minimum', 'high', 90900)).toMatch(/high end.*above the sweep\.$/)
  })

  it('spells the reference note out, with the band where it is a passband median', () => {
    expect(referenceNote(trace(), 'Passband median', REF)).toBe('passband median, 200–2000 Hz')
    expect(referenceNote(trace({ referenceMode: 'Peak' }), 'Peak', REF)).toBe('peak')
  })

  it('writes every figure on the tab into one table for Copy and CSV', () => {
    const t = trace()
    const rows = measurementsTable(t, 'Dbv', delayReadings(t, REF), '', REF)
    expect(rows[0]).toEqual(['Quantity', 'Value', 'Unit', 'Note'])
    const byName = new Map(rows.map((r) => [r[0], r]))
    expect(byName.get('±1 dB f low')).toEqual(['±1 dB f low', '13.00', 'Hz', ''])
    expect(byName.get('−3 dB span')).toEqual(['−3 dB span', '13.7', 'oct', ''])
    expect(byName.get('Reference')).toEqual(['Reference', '0.00', 'dB', 'passband median, 200–2000 Hz'])
    expect(byName.get('GD maximum')![3]).toBe('at 4.39 Hz')
    expect(rows.every((r) => r.length === 4)).toBe(true)
  })
})

describe('the Measurements tab component', () => {
  const panel = readFileSync(resolve(__dirname, '../components/ResponseMeasurementsPanel.vue'), 'utf8')
  const controls = readFileSync(resolve(__dirname, '../components/BandwidthReferenceControls.vue'), 'utf8')

  it('draws its plot and table from this module, and puts Copy and CSV in the tab strip', () => {
    expect(panel).toContain('bandwidthPlot(trace.value, plotWidth.value, referenceBand.value)')
    expect(panel).toContain('measurementsTable(trace.value')
    expect(panel).toMatch(/<template #header-right>[\s\S]*?Copy[\s\S]*?CSV[\s\S]*?<\/template>/)
  })

  it('reads the reference as one sentence with the level it came out at', () => {
    expect(controls).toContain('Corners are measured down from the')
    expect(controls).toContain('changing this re-measures the curves already on screen')
    expect(panel).toContain(':reference-db="trace?.referenceDb ?? null"')
  })

  it('switches each band on the chart from its own row, bound to the models the chart reads', () => {
    expect(panel).toContain("const showOneDb = defineModel<boolean>('showOneDb'")
    expect(panel).toContain("const showThreeDb = defineModel<boolean>('showThreeDb'")
    expect(panel).toMatch(/<ToggleSwitch[\s\S]*?showOneDb[\s\S]*?showThreeDb/)
  })
})
