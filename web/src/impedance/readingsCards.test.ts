import { describe, expect, it } from 'vitest'
import { modelTable } from './modelTable'
import { axisHzLabel, isCardOpen, markerLabels, readingsCards, sweepAxisLabels } from './readingsCards'
import { readingsTable, sparkline, sparklineFrame, type ReadingsSubject } from './readingsTable'
import { impedanceTestTrace, inductorTestTrace } from './testTrace'

/** An EL84 output impedance as the design drew it: ~1 Ω, a dip at 354.8 Hz, rising to the top of the sweep. */
const outputZ = impedanceTestTrace(
  [10, 100, 354.8, 1000, 10000, 100000, 1000000],
  [1.002, 0.999, 0.9942, 0.9943, 1.01, 1.6, 9.401],
  [0.1, 0.2, 0.3, 0.6, 5, 40, 80],
)

function subject(overrides: Partial<ReadingsSubject> = {}): ReadingsSubject {
  return {
    id: 'live',
    name: 'Current measurement',
    trace: outputZ,
    referenceOhms: 100,
    generatorAmpDbv: 0,
    run: 0,
    live: true,
    ...overrides,
  }
}

describe('readingsCards', () => {
  it('is one card per subject, quoting readingsTable and modelTable unchanged', () => {
    const subjects = [subject({ trace: inductorTestTrace() }), subject({ id: 'stored-1', name: 'Stored', run: 1, live: false })]
    const view = readingsCards(subjects, 1000, 'Inductor')
    const table = readingsTable(subjects, 1000)
    const model = modelTable(subjects, 'Inductor')!

    expect(view.cards.map((c) => c.id)).toEqual(['live', 'stored-1'])
    expect(view.cards[0].readings.cells).toEqual(table.rows[0].cells)
    expect(view.cards[1].model!.cells).toEqual(model.rows[1].cells)
    expect(view.modelTitle).toBe('Inductor model')
    // The band is drawn on its own, so it is not one of the figures.
    expect(view.modelColumns.some((c) => c.band)).toBe(false)
  })

  it('has no model on any card without a Device under test', () => {
    const view = readingsCards([subject()], 1000, 'None')
    expect(view.cards[0].model).toBeNull()
    expect(view.modelKind).toBeNull()
    expect(view.modelColumns).toEqual([])
  })

  it('gives each card its own model notes rather than the merged list', () => {
    const view = readingsCards([subject({ trace: inductorTestTrace() }), subject({ id: 'stored-1', name: 'Flat', trace: outputZ, run: 1 })], 1000, 'Inductor')
    const merged = modelTable([subject({ trace: inductorTestTrace() }), subject({ id: 'stored-1', name: 'Flat', trace: outputZ, run: 1 })], 'Inductor')!.notes
    for (const card of view.cards) for (const note of card.model!.notes) expect(merged.some((m) => m.endsWith(note))).toBe(true)
    // A note only one curve raised is not printed on the other's card.
    expect(view.cards[0].model!.notes).not.toEqual(view.cards[1].model!.notes)
  })

  it('calls a card identical only when every figure, the model’s included, is equal', () => {
    const same = readingsCards([subject(), subject({ id: 'stored-1', name: 'Copy', run: 1 })], 1000, 'None')
    expect(same.cards.map((c) => c.sameAs)).toEqual([null, 'Current measurement'])

    const different = readingsCards([subject(), subject({ id: 'stored-1', name: 'Other', trace: inductorTestTrace(), run: 1 })], 1000, 'Inductor')
    expect(different.cards[1].sameAs).toBeNull()
  })
})

describe('isCardOpen', () => {
  it('opens the first card and collapses the rest until the user says otherwise', () => {
    const none = new Map<string, boolean>()
    expect(isCardOpen(none, 'live', 0)).toBe(true)
    expect(isCardOpen(none, 'stored-1', 1)).toBe(false)
    const chosen = new Map([['live', false], ['stored-1', true]])
    expect(isCardOpen(chosen, 'live', 0)).toBe(false)
    expect(isCardOpen(chosen, 'stored-1', 1)).toBe(true)
  })
})

describe('the sweep sparkline’s axis', () => {
  it('writes frequencies the short way', () => {
    expect(axisHzLabel(10)).toBe('10')
    expect(axisHzLabel(1000)).toBe('1k')
    expect(axisHzLabel(100000)).toBe('100k')
    expect(axisHzLabel(1e6)).toBe('1M')
    expect(axisHzLabel(20000)).toBe('20k')
  })

  it('labels each decade, anchoring the two at the ends of the box to it', () => {
    const frame = sparklineFrame([outputZ], 300, 96, 6)!
    const labels = sweepAxisLabels(frame)
    expect(labels.map((l) => l.label)).toEqual(['10', '100', '1k', '10k', '100k', '1M'])
    expect(labels[0].anchor).toBe('start')
    expect(labels[2].anchor).toBe('middle')
    expect(labels[5].anchor).toBe('end')
    expect(labels[2].x).toBeCloseTo(6 + 0.4 * 288, 6)
  })

  it('labels the two ends of a sweep too short to hold two decades', () => {
    const narrow = impedanceTestTrace([20, 50, 200], [8, 9, 10])
    const labels = sweepAxisLabels(sparklineFrame([narrow], 300, 96, 6)!)
    expect(labels.map((l) => l.label)).toEqual(['20', '200'])
  })
})

describe('the min and peak labels', () => {
  it('stay inside the box, and go beside a marker too near an end to centre on', () => {
    const frame = sparklineFrame([outputZ], 300, 96, 6)!
    const line = sparkline(outputZ, frame, 1000)
    const { min, peak } = markerLabels(line, 354.8, 1e6, frame)

    expect(min!.text).toBe('min 354.8 Hz')
    expect(peak!.text).toBe('peak 1.000 MHz')
    expect(min!.y).toBeLessThan(line.min!.y)
    // The peak marker is in the top-right corner: its label is set to its left, clear of the dot.
    expect(peak!.x + peak!.text.length * 6).toBeLessThan(line.peak!.x - 3)
    expect(peak!.y - 8).toBeGreaterThanOrEqual(0)
    expect(min!.x).toBeGreaterThanOrEqual(0)
  })

  it('puts the two on opposite sides of a flat curve rather than over each other', () => {
    const flat = impedanceTestTrace([100, 1000, 10000], [8, 8, 8])
    const frame = sparklineFrame([flat], 300, 96, 6)!
    const line = { min: { x: 150, y: 48 }, peak: { x: 160, y: 48 } }
    const { min, peak } = markerLabels(line, 1000, 1000, frame)
    expect(Math.sign(min!.y - 48)).not.toBe(Math.sign(peak!.y - 48))
  })

  it('draws no label without a marker', () => {
    const frame = sparklineFrame([outputZ], 300, 96, 6)!
    expect(markerLabels({ min: null, peak: null }, null, null, frame)).toEqual({ min: null, peak: null })
  })
})
