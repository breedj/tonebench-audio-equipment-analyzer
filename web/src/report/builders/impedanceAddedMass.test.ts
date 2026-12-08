import { describe, expect, it } from 'vitest'
import type { ReportChapter } from '../../api/client'
import { addedMassParameters, formatAddedMass, isRefusal, type ImpedanceAddedMassInputs } from '../../impedance/addedMass'
import type { DutType } from '../../impedance/component'
import { DEFAULT_IMPEDANCE_DISPLAY } from '../../impedance/display'
import { curveOhms } from '../../impedance/readings'
import { findResonance } from '../../impedance/resonance'
import { driverTestTrace } from '../../impedance/testTrace'
import type { ReportSubject } from '../types'
import { appendAddedMass, impedanceAddedMassReport } from './impedance'

/** A driver run: live when `id` is 'live', a stored result otherwise. */
function run(
  id: string,
  fsHz: number,
  { addedMass, dutType = 'Loudspeaker' }: { addedMass?: ImpedanceAddedMassInputs; dutType?: DutType } = {},
): ReportSubject {
  const live = id === 'live'
  return {
    id,
    resultId: live ? null : Number(id.replace('stored-', '')),
    typeId: 1,
    kind: 'Impedance',
    typeName: 'Woofer',
    resultName: live ? null : `run ${id}`,
    projectName: 'P',
    typeNotes: null,
    resultNotes: null,
    paramsJson: '{}',
    timestampUtc: null,
    facts: [],
    sampleRateHz: 48000,
    detail: null,
    data: {
      kind: 'impedance',
      traces: [driverTestTrace({ fsHz })],
      display: { ...DEFAULT_IMPEDANCE_DISPLAY },
      dutType,
      equivalentHz: 1000,
      referenceOhms: 100,
      generatorAmpDbv: -20,
      addedMass,
    },
  }
}

const inputs = (over: Partial<ImpedanceAddedMassInputs> = {}): ImpedanceAddedMassInputs => ({
  massG: 15,
  sdCm2: 132.7,
  freeId: null,
  loadedId: null,
  ...over,
})

function resonanceAt(fsHz: number) {
  const trace = driverTestTrace({ fsHz })
  return findResonance(trace.freqHz, curveOhms(trace))!
}

function rowsOf(block: ReturnType<typeof impedanceAddedMassReport>) {
  const table = block?.sections.find((s) => s.kind === 'keyValues')
  return new Map((table && table.kind === 'keyValues' ? (table.rows ?? []) : []).map((r) => [r.label, r.value]))
}

describe('impedanceAddedMassReport', () => {
  it('prints the figures the Readings panel computes, from the free-air run and the loaded one', () => {
    const block = impedanceAddedMassReport([run('live', 45, { addedMass: inputs() }), run('stored-7', 36)])
    expect(block?.subjectId).toBe('live')
    expect(block?.sections.map((s) => `${s.kind}:${s.title ?? ''}`)).toEqual(['keyValues:Added mass', 'paragraph:'])

    const expected = addedMassParameters(resonanceAt(45), resonanceAt(36), 15, 132.7)
    if (isRefusal(expected)) throw new Error(expected.refusal)
    const figures = formatAddedMass(expected)
    const rows = rowsOf(block)
    expect(rows.get('Free-air run')).toBe('Current measurement · fs 45.00 Hz')
    expect(rows.get('Mass-loaded run')).toBe('run stored-7 · fs′ 36.00 Hz')
    expect(rows.get('Added mass')).toBe('15 g')
    expect(rows.get('Sd')).toBe('132.7 cm²')
    expect(rows.get('fs drop')).toMatch(/^20\.0 % \(1 % error in fs → 5\.6 % in Mms\)$/)
    expect(rows.get('Mms')).toBe(figures.mms)
    expect(rows.get('Cms')).toBe(figures.cms)
    expect(rows.get('Vas')).toBe(figures.vas)
    expect(rows.get('Bl')).toBe(figures.bl)
    // The air constants the Vas figure rests on are stated, there being no tooltip on paper.
    const note = block?.sections.find((s) => s.kind === 'paragraph')
    expect(note && note.kind === 'paragraph' && note.text).toContain('ρ = 1.204 kg/m³')
  })

  it('uses the pair the panel was told to use, so paper reads what the screen read', () => {
    // Named the wrong way round on screen: the report refuses exactly as the panel did.
    const live = run('live', 36, { addedMass: inputs({ freeId: 'live', loadedId: 'stored-7' }) })
    const block = impedanceAddedMassReport([live, run('stored-7', 45)])
    expect(rowsOf(block).get('Free-air run')).toBe('Current measurement · fs 36.00 Hz')
    expect(rowsOf(block).has('Mms')).toBe(false)
    const note = block?.sections.find((s) => s.kind === 'paragraph')
    expect(note && note.kind === 'paragraph' && note.text).toContain('is not below the free-air run')
  })

  it('falls back to the default pick when a named run is not in the report', () => {
    const live = run('live', 45, { addedMass: inputs({ freeId: 'stored-99', loadedId: 'stored-98' }) })
    const block = impedanceAddedMassReport([live, run('stored-7', 36)])
    expect(block?.subjectId).toBe('live')
    expect(rowsOf(block).get('Mass-loaded run')).toBe('run stored-7 · fs′ 36.00 Hz')
  })

  it("takes a report of stored runs alone from the first one's stored mass and Sd", () => {
    const block = impedanceAddedMassReport([run('stored-7', 36, { addedMass: inputs() }), run('stored-8', 45)])
    expect(block?.subjectId).toBe('stored-8')
    expect(rowsOf(block).get('Added mass')).toBe('15 g')
  })

  it('prints nothing unless the DUT is a loudspeaker', () => {
    expect(impedanceAddedMassReport([run('live', 45, { addedMass: inputs(), dutType: 'None' }), run('stored-7', 36)])).toBeNull()
  })

  it('explains a missing second run only when a mass was entered', () => {
    const one = impedanceAddedMassReport([run('live', 45, { addedMass: inputs() })])
    expect(one?.sections).toHaveLength(1)
    const text = one?.sections[0]
    expect(text && text.kind === 'paragraph' && text.text).toContain('only one run in this report')
    expect(impedanceAddedMassReport([run('live', 45, { addedMass: inputs({ massG: null }) })])).toBeNull()
    expect(impedanceAddedMassReport([run('live', 45)])).toBeNull()
  })

  it('without a mass still names the pair, and says what is missing', () => {
    const block = impedanceAddedMassReport([run('live', 45, { addedMass: inputs({ massG: null }) }), run('stored-7', 36)])
    expect(rowsOf(block).get('Added mass')).toBe('—')
    const note = block?.sections.find((s) => s.kind === 'paragraph')
    expect(note && note.kind === 'paragraph' && note.text).toContain('Enter the added mass')
  })
})

describe('appendAddedMass', () => {
  const chapter = (title: string): ReportChapter => ({ title, eyebrow: null, accent: null, meta: [], notes: null, sections: [] }) as unknown as ReportChapter

  it("puts the block at the end of the free-air run's chapter", () => {
    const chapters = [chapter('loaded'), chapter('free')]
    appendAddedMass(chapters, [run('stored-7', 36, { addedMass: inputs() }), run('stored-8', 45)])
    expect(chapters[0].sections).toHaveLength(0)
    expect(chapters[1].sections[0].title).toBe('Added mass')
  })

  it('adds nothing where there is nothing to print', () => {
    const chapters = [chapter('a')]
    appendAddedMass(chapters, [run('live', 45)])
    expect(chapters[0].sections).toHaveLength(0)
  })
})
