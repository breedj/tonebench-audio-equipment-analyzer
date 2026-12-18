import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { POLARITY_UNCLEAR_RATIO, impulsePolarity, polarityLabel, polarityMeaning, polarityValue } from './polarity'
import { impulseReadingRows } from './impulseReadings'

const trace = (min: number[], max: number[]) => ({ minVolts: min, maxVolts: max })

describe('impulsePolarity', () => {
  it('reads a positive spike as normal', () => {
    const p = impulsePolarity(trace([0, -0.1, 0], [0, 0.9, 0.05]))!
    expect(p.verdict).toBe('normal')
    expect(p.positive).toBe(0.9)
    expect(p.negative).toBe(0.1)
    expect(p.ratio).toBeCloseTo(0.1 / 0.9, 12)
  })

  it('reads a negative spike as inverted, whatever its size', () => {
    expect(impulsePolarity(trace([0, -0.9, 0], [0.02, 0.05, 0]))!.verdict).toBe('inverted')
    expect(impulsePolarity(trace([-1e-6], [1e-8]))!.verdict).toBe('inverted')
  })

  it('declines to quote a sign when the two swings are close', () => {
    // A ring: the second lobe nearly as large as the first.
    expect(impulsePolarity(trace([-0.8], [1.0]))!.verdict).toBe('unclear')
    expect(impulsePolarity(trace([-POLARITY_UNCLEAR_RATIO], [1.0]))!.verdict).toBe('unclear')
    expect(impulsePolarity(trace([-(POLARITY_UNCLEAR_RATIO - 0.01)], [1.0]))!.verdict).toBe('normal')
  })

  it('is null with nothing to read', () => {
    expect(impulsePolarity(null)).toBeNull()
    expect(impulsePolarity(trace([], []))).toBeNull()
    expect(impulsePolarity(trace([0, 0], [0, 0]))).toBeNull()
    expect(impulsePolarity(trace([NaN], [NaN]))).toBeNull()
  })

  it('says what each verdict means in words', () => {
    expect(polarityLabel('normal')).toBe('Normal')
    expect(polarityLabel('inverted')).toBe('Inverted')
    expect(polarityLabel('unclear')).toBe('Unclear')
    expect(polarityMeaning(impulsePolarity(trace([-0.9], [0.1]))!)).toMatch(/^Inverted/)
    expect(polarityValue(impulsePolarity(trace([-0.1], [0.9]))!)).toBe('Normal (opposite swing 11 % of the main one)')
    expect(polarityValue(impulsePolarity(trace([-0.85], [1]))!)).toBe('Unclear (the smaller swing is 85 % of the larger)')
    // A clean spike's opposite swing rounds to 0, which would read as "none at all".
    expect(polarityValue(impulsePolarity(trace([-0.001], [1]))!)).toBe('Normal (opposite swing under 1 % of the main one)')
  })
})

describe('the polarity reading reaches every place the impulse is read', () => {
  const run = { referenceMode: 'Generated', referenceName: null, latencySamples: null, averagesTaken: 1, averageCount: 1, generatorAmpDbv: -10 }
  const impulse = {
    kind: 'Left' as const, timeS: [0], minVolts: [-0.95], maxVolts: [0.03], peakVolts: 0.95, sampleRateHz: 48000,
    fullSampleCount: 65536, gatePreMs: 2, gatePostMs: 20, resolutionLimitHz: 45,
  }

  it('is a row of the Measurement block, and so of the report', () => {
    const rows = impulseReadingRows(impulse, run)
    expect(rows.find((r) => r.label === 'Polarity')?.value).toBe('Inverted (opposite swing 3 % of the main one)')
    expect(rows.map((r) => r.label).indexOf('Polarity')).toBe(1)
  })

  const read = (file: string) => readFileSync(resolve(__dirname, '..', 'components', file), 'utf8')

  it('is a chip on the chart card and a card on the Measurement tab', () => {
    expect(read('ImpulseChartChrome.vue')).toMatch(/key: 'polarity'/)
    expect(read('ImpulseMeasurementSummary.vue')).toMatch(/data-polarity-card/)
  })
})
