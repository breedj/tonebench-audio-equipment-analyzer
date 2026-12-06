import { describe, expect, it } from 'vitest'
import { analyseCapacitor, analyseInductor } from './component'
import { COLUMN_TITLES } from './comparison'
import { formatCapacitance, formatInductance } from './equivalent'
import { BAND_WIDTH, modelTable } from './modelTable'
import { componentReading, curveOhms, LOUDSPEAKER_NOTE } from './readings'
import type { ReadingsSubject } from './readingsTable'
import { formatHz } from '../response/format'
import { capacitorTestTrace, driverTestTrace, impedanceTestTrace, inductorTestTrace, portedDriverTestTrace } from './testTrace'

function subject(overrides: Partial<ReadingsSubject> = {}): ReadingsSubject {
  return {
    id: 'live',
    name: 'Current measurement',
    trace: driverTestTrace(),
    referenceOhms: 100,
    generatorAmpDbv: 0,
    run: 0,
    live: true,
    ...overrides,
  }
}

const joined = (c: { value: string; unit: string }) => (c.unit ? `${c.value} ${c.unit}` : c.value)

describe('modelTable', () => {
  it('is null when the fixture holds nothing nameable, or nothing is measured', () => {
    expect(modelTable([subject()], 'None')).toBeNull()
    expect(modelTable([], 'Inductor')).toBeNull()
  })

  it('reads an inductor through the same fit the report prints', () => {
    const trace = inductorTestTrace()
    const table = modelTable([subject({ trace })], 'Inductor')!
    const fit = analyseInductor(trace.freqHz, curveOhms(trace), trace.phaseDeg)
    const row = table.rows[0]

    expect(table.title).toBe('Inductor model')
    expect(table.columns.map((c) => c.key)).toEqual(['l', 'band', 'dcr', 'srf', 'zAtSrf', 'q'])
    expect(joined(row.cells.l)).toBe(formatInductance(fit.inductance!.value))
    expect(row.cells.l.tone).toBe('inductive')
    expect(row.cells.dcr.tone).toBe('loss')
    // The report's own block quotes the same L.
    expect(componentReading(trace, 'Inductor')!.rows.find((r) => r.label === 'L')!.value).toBe(joined(row.cells.l))
  })

  it('draws the band L was fitted over, with the self-resonance as a tick past it', () => {
    const trace = inductorTestTrace()
    const fit = analyseInductor(trace.freqHz, curveOhms(trace), trace.phaseDeg)
    const band = modelTable([subject({ trace })], 'Inductor')!.rows[0].band!

    expect(band.fromX).toBeGreaterThanOrEqual(4)
    expect(band.toX).toBeLessThanOrEqual(BAND_WIDTH - 4)
    expect(band.fromX).toBeLessThan(band.toX)
    // The fit is taken below resonance, so the tick sits past the bar's right end.
    expect(fit.srfHz).not.toBeNull()
    expect(band.tickX!).toBeGreaterThan(band.toX)
  })

  it('says "none in band" for an inductor whose sweep stops short of resonance, and notes it once', () => {
    const trace = inductorTestTrace({}, { toHz: 20_000 })
    const table = modelTable([subject({ trace })], 'Inductor')!
    expect(table.rows[0].cells.srf.absent).toBe('none in band')
    expect(table.rows[0].band!.tickX).toBeNull()
    expect(table.notes).toEqual([`No self-resonance below ${formatHz(trace.freqHz[trace.freqHz.length - 1])}.`])
  })

  it('reads a capacitor, ESL coloured as the inductance it is', () => {
    const trace = capacitorTestTrace()
    const table = modelTable([subject({ trace })], 'Capacitor')!
    const fit = analyseCapacitor(trace.freqHz, curveOhms(trace), trace.phaseDeg)

    expect(table.columns.map((c) => c.key)).toEqual(['c', 'band', 'esr', 'srf', 'esl', 'd'])
    expect(joined(table.rows[0].cells.c)).toBe(formatCapacitance(fit.capacitance!.value))
    expect(table.rows[0].cells.c.tone).toBe('capacitive')
    expect(table.rows[0].cells.esl.tone).toBe('inductive')
  })

  it('reads a driver, with f1 – f2 as the band and fs as its tick', () => {
    const table = modelTable([subject()], 'Loudspeaker')!
    const band = table.rows[0].band!
    expect(table.columns.map((c) => c.key)).toEqual(['fs', 'band', 'zmax', 're', 'qms', 'qes', 'qts'])
    expect(band.tickX!).toBeGreaterThan(band.fromX)
    expect(band.tickX!).toBeLessThan(band.toX)
    // About the method rather than a run, so printed bare even with two rows.
    expect(modelTable([subject(), subject({ id: 'b', name: 'B', run: 1 })], 'Loudspeaker')!.notes).toEqual([LOUDSPEAKER_NOTE])
  })

  it('keeps a ported box as a row of dashes, and names it on the note that says why', () => {
    // Dropping the row would leave a reader thinking that run had not been measured.
    const table = modelTable(
      [subject({ id: 'a', name: 'Sealed' }), subject({ id: 'b', name: 'Ported', trace: portedDriverTestTrace(), run: 1 })],
      'Loudspeaker',
    )!
    expect(Object.values(table.rows[1].cells).every((c) => c.value === '—')).toBe(true)
    expect(table.rows[1].band).toBeNull()
    expect(table.notes.some((n) => n.startsWith('Ported: ') && n.includes('ported (bass-reflex)'))).toBe(true)
    expect(table.notes.some((n) => n.startsWith('Sealed: '))).toBe(true)
  })

  it('marks a row that repeats an earlier one exactly', () => {
    const trace = inductorTestTrace()
    const table = modelTable(
      [subject({ id: 'a', name: 'acmag=3', trace }), subject({ id: 'b', name: 'acmag=2', trace, run: 1 }), subject({ id: 'c', name: 'Other', trace: inductorTestTrace({ henries: 5e-3 }), run: 2 })],
      'Inductor',
    )!
    expect(table.rows.map((r) => r.sameAs)).toEqual([null, 'acmag=3', null])
  })

  it('never tags a self-resonance as extrapolated, it being a measured crossing', () => {
    const table = modelTable([subject({ trace: inductorTestTrace() })], 'Inductor')!
    expect(table.rows[0].cells.srf.tag).toBeUndefined()
  })

  it('shares one axis for every row, spanning the union of the sweeps', () => {
    const narrow = inductorTestTrace({}, { fromHz: 1000, toHz: 200_000 })
    const table = modelTable([subject({ trace: inductorTestTrace() }), subject({ id: 'b', trace: narrow, run: 1 })], 'Inductor')!
    const wide = inductorTestTrace().freqHz
    // The wider of the two sets both ends: the axis is the union, not the first row's sweep.
    expect(table.columns[1].label).toBe(`Fitted over · ${formatHz(wide[0])} – ${formatHz(wide[wide.length - 1])}`)
    expect(table.bandTicks).toEqual([4, BAND_WIDTH / 2, BAND_WIDTH - 4])
  })

  it('does not throw on a flat resistor, which no component reading fits', () => {
    const flat = impedanceTestTrace([20, 200, 2000, 20000], [8, 8, 8, 8])
    for (const kind of ['Inductor', 'Capacitor', 'Loudspeaker'] as const) expect(modelTable([subject({ trace: flat })], kind)).not.toBeNull()
  })
})

describe('column tooltips', () => {
  it('explains the headers the side panels used to explain', () => {
    // A table of bare symbols -- Re, Qms, ESR -- is one only a reader who already knows them can use.
    const columns = modelTable([subject()], 'Loudspeaker')!.columns
    expect(columns.find((c) => c.key === 're')?.title).toContain('Voice-coil resistance')
    expect(columns.find((c) => c.key === 'band')?.title).toBe(COLUMN_TITLES['f1 / f2'])
    // A label nobody had to explain carries no tooltip rather than an empty one.
    expect(columns.find((c) => c.key === 'zmax')?.title).toBeUndefined()
  })
})
