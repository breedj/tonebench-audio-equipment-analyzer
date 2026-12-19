import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { StoredSweepPoint, ThdSweepPoint } from '../api/client'
import { toSweepPoints } from '../composables/useMeasurements'
import { toImdSweepPoints } from '../imd/points'
import { sweepMeasurementSections, type SweepReportData } from '../report/builders/sweep'
import { defaultSweepDisplay } from './display'
import { captureSuspectSentence, describeSuspect, historySuspectTitle, isSuspect, SWEEP_SUSPECT, suspectSentence } from './suspect'

// A sweep point the server retook and still could not trust carries SweepSuspect bits. Every
// reader of a point has to carry them on: a flag one reader drops is a point that looks clean in
// exactly the place somebody quotes it from.

describe('suspect', () => {
  it('mirrors the server bits', () => {
    // Tonebench.App.Services.SweepSuspect
    expect(SWEEP_SUSPECT).toEqual({ streamBreak: 1, shortCapture: 2, toneMismatch: 4, clipped: 8, shortAverage: 16, inputOverRange: 32, noTone: 64, toneBreak: 128 })
  })

  it('names a tone that dropped out, on a sweep point and on a saved capture', () => {
    expect(describeSuspect(128)).toBe('the tone dropped out part-way through the record')
    expect(captureSuspectSentence(128)).toBe('Not fully trustworthy: the tone dropped out part-way through the record.')
  })

  it('reads an absent or zero flag as a clean point', () => {
    expect(isSuspect({})).toBe(false)
    expect(isSuspect({ suspect: 0 })).toBe(false)
    expect(isSuspect({ suspect: 4 })).toBe(true)
    expect(suspectSentence(0)).toBe('')
    expect(suspectSentence(undefined)).toBe('')
  })

  it('names a missing tone', () => {
    expect(describeSuspect(64)).toBe('no tone found above the noise floor')
  })

  it('names every reason', () => {
    const all = describeSuspect(7)
    expect(all).toContain('break in the audio stream')
    expect(all).toContain('before its own stimulus')
    expect(all).toContain('not the tone played')
    expect(suspectSentence(1)).toBe('Retaken and still not trustworthy: captured across a break in the audio stream.')
  })
})

describe('a stored sweep', () => {
  const stored = (metrics: Record<string, number>): StoredSweepPoint[] => [
    { seqIndex: 0, freqHz: 1000, metricsByChannel: { 0: { thd_percent: 0.01, gain_db: 0, ...metrics } } } as unknown as StoredSweepPoint,
  ]

  it('reads the suspect row back, and its absence as clean', () => {
    expect(toSweepPoints(stored({ suspect: 4 }))[0]!.suspect).toBe(4)
    expect(toSweepPoints(stored({}))[0]!.suspect).toBe(0)
    expect(toImdSweepPoints(stored({ imd_percent: 0.02, suspect: 1 }))[0]!.suspect).toBe(1)
    expect(toImdSweepPoints(stored({ imd_percent: 0.02 }))[0]!.suspect).toBe(0)
  })
})

describe('the report', () => {
  const point = (freqHz: number, suspect: number): ThdSweepPoint => ({
    freqHz,
    channel: 0,
    fundamentalDbv: -20,
    gainDb: 0,
    powerWatt: 0.00125,
    thdPercent: 0.01,
    thdNPercent: 0.02,
    snrDb: 90,
    harmonicPercent: [0.008],
    d6PlusPercent: 0.0001,
    noisePercent: 0.0001,
    generatorDbv: -20,
    previewFft: null,
    previewScope: null,
    normalizedThdPercent: null,
    normalizedHarmonicPercent: null,
    normalizedD6PlusPercent: null,
    suspect,
  })

  it('stars a flagged row and says why under the table, paper having no tooltip', () => {
    const data = { kind: 'sweep', points: [point(1000, 0), point(2000, 1)], method: 'Conventional', family: 'thd', display: defaultSweepDisplay() } as unknown as SweepReportData
    const sections = sweepMeasurementSections(data, 'ThdVsFrequency', 8)
    const table = sections.find((s) => s.kind === 'table') as { cells: string[][] }
    expect(table.cells[0]![0]).not.toContain('*')
    expect(table.cells[1]![0]).toMatch(/\*$/)
    const footnote = sections.find((s) => s.kind === 'paragraph' && 'text' in s && String(s.text).startsWith('*'))
    expect(footnote).toBeDefined()
    expect(String((footnote as { text: string }).text)).toContain('break in the audio stream')
  })

  it('adds nothing to a clean run', () => {
    const data = { kind: 'sweep', points: [point(1000, 0)], method: 'Conventional', family: 'thd', display: defaultSweepDisplay() } as unknown as SweepReportData
    const sections = sweepMeasurementSections(data, 'ThdVsFrequency', 8)
    expect(sections.some((s) => s.kind === 'paragraph')).toBe(false)
  })
})

describe('the chart', () => {
  // A draw hook and not a points filter: the filter answers the Show data points checkbox, and a flag
  // that went with the markers would be one a reader turns off by accident.
  const chart = readFileSync(resolve(import.meta.dirname, '..', 'components', 'ThdSweepChart.vue'), 'utf8')

  it('rings flagged points in a plugin every plot it builds carries, the export included', () => {
    expect(chart).toContain('suspectPointsPlugin()')
    expect(chart).toMatch(/plugins: \[pinnedCursorPlugin\(theme\), suspectPointsPlugin\(\)/)
  })

  it('says why under the readout, not only in a tooltip', () => {
    expect(chart).toContain('* {{ row.label }}: {{ row.suspect }}')
  })
})

describe('a saved FFT capture', () => {
  // The save marks a whole capture with the same bits, plus two only a capture can have. The
  // sentence is worded for an acquisition rather than for a point that was retaken.
  it('names each reason, and says nothing for a clean capture', () => {
    expect(captureSuspectSentence(0)).toBe('')
    expect(captureSuspectSentence(undefined)).toBe('')
    expect(captureSuspectSentence(SWEEP_SUSPECT.streamBreak | SWEEP_SUSPECT.clipped | SWEEP_SUSPECT.shortAverage)).toBe(
      'Not fully trustworthy: audio was lost while the acquisition ran; the generator clipped; it was stopped before every average was taken.',
    )
  })

  it('the new bits have their own words in the sweep wording too', () => {
    expect(describeSuspect(SWEEP_SUSPECT.clipped | SWEEP_SUSPECT.shortAverage)).toBe('the generator clipped; fewer averages than asked for')
  })

  it('names an input that reached full scale', () => {
    expect(captureSuspectSentence(SWEEP_SUSPECT.inputOverRange)).toBe(
      "Not fully trustworthy: the input reached its range's full scale and may have clipped.",
    )
  })

  it('the history row says a sweep has flagged points, and a capture is marked as a whole', () => {
    expect(historySuspectTitle(0, true)).toBe('')
    expect(historySuspectTitle(SWEEP_SUSPECT.toneMismatch, true)).toBe(
      'Some points were retaken and still not trustworthy: the fundamental found is not the tone played.',
    )
    expect(historySuspectTitle(SWEEP_SUSPECT.clipped, false)).toBe('Not fully trustworthy: the generator clipped.')
  })
})
