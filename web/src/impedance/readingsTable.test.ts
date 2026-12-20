import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  coherenceTone,
  equivalentHeader,
  formatPhaseCell,
  hzCell,
  isAtFrequency,
  minimumJumpHz,
  ohmsCell,
  readingsTable,
  sparkline,
  sparklineFrame,
  sweepLimit,
  sweepLimitTitle,
  valueCell,
  type ReadingsSubject,
} from './readingsTable'
import { equivalentAt, impedanceReadings } from './readings'
import { formatOhms } from './equivalent'
import { impedanceTestTrace } from './testTrace'

/** An EL84 output impedance as the design drew it: ~1 Ω, a dip at 354.8 Hz, rising to the top of the sweep. */
const outputZ = impedanceTestTrace(
  [10, 100, 354.8, 1000, 10000, 100000, 1000000],
  [1.002, 0.999, 0.9942, 0.9943, 1.01, 1.6, 9.401],
  [0.1, 0.2, 0.3, 0.6, 5, 40, 80],
)

/** A resistive curve with a real peak partway up. */
const peaked = impedanceTestTrace([20, 100, 1000, 10000, 20000], [8, 30, 6, 7, 12])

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

const joined = (c: { value: string; unit: string }) => (c.unit ? `${c.value} ${c.unit}` : c.value)

describe('each value carries its own unit', () => {
  it('reads ohms the way formatOhms does, one value at a time', () => {
    for (const ohms of [0.0123, 0.9942, 1.004, 9.401, 150, 2200, 47000]) expect(joined(ohmsCell(ohms))).toBe(formatOhms(ohms))
  })

  it('lets a milliohm figure stand above a kilohm one without either losing its digits', () => {
    // The reason the unit left the header: one unit per column cost a capacitor's 0.211 Ω its
    // figures beside an inductor's 648 Ω, or gave the 648 Ω decimals nobody measured.
    expect(ohmsCell(0.2113)).toEqual({ value: '211.3', unit: 'mΩ' })
    expect(ohmsCell(12470)).toEqual({ value: '12.47', unit: 'kΩ' })
  })

  it('writes a negative value with a true minus', () => {
    expect(valueCell('-3.368 Ω')).toEqual({ value: '−3.368', unit: 'Ω' })
  })

  it('dashes a missing value, with no unit beside the dash', () => {
    expect(ohmsCell(null)).toEqual({ value: '—', unit: '' })
    expect(ohmsCell(NaN)).toEqual({ value: '—', unit: '' })
    expect(hzCell(null)).toEqual({ value: '—', unit: '' })
  })
})

describe('cell formatting', () => {
  it('writes a frequency to four figures with its prefix on the unit', () => {
    expect(hzCell(354.8)).toEqual({ value: '354.8', unit: 'Hz' })
    expect(hzCell(20)).toEqual({ value: '20.00', unit: 'Hz' })
    expect(hzCell(1000)).toEqual({ value: '1.000', unit: 'kHz' })
    expect(hzCell(20000)).toEqual({ value: '20.00', unit: 'kHz' })
    expect(hzCell(1_000_000)).toEqual({ value: '1.000', unit: 'MHz' })
  })

  it('signs a phase both ways and never prints a negative zero', () => {
    expect(formatPhaseCell(0.6)).toBe('+0.6°')
    expect(formatPhaseCell(-12.34)).toBe('−12.3°')
    expect(formatPhaseCell(-0.04)).toBe('0.0°')
  })

  it('grades coherence into a check, a warning and a fault', () => {
    expect(coherenceTone(1)).toBe('good')
    expect(coherenceTone(0.99)).toBe('good')
    expect(coherenceTone(0.95)).toBe('fair')
    expect(coherenceTone(0.5)).toBe('poor')
    expect(coherenceTone(NaN)).toBeNull()
  })
})

describe('readingsTable', () => {
  it('quotes impedanceReadings and equivalentAt, the functions the report prints', () => {
    const table = readingsTable([subject()], 1000)
    const readings = impedanceReadings(outputZ, 100, 0)!
    const eq = equivalentAt(outputZ, 1000)!
    const row = table.rows[0]

    expect(joined(row.cells.min)).toBe(formatOhms(readings.min.ohms))
    expect(row.cells.minHz).toEqual({ value: '354.8', unit: 'Hz' })
    expect(joined(row.cells.peak)).toBe(formatOhms(readings.peak.ohms))
    expect(row.cells.peakHz).toEqual({ value: '1.000', unit: 'MHz' })
    expect(joined(row.cells.z)).toBe(formatOhms(eq.ohms))
    expect(row.cells.phase).toBe('+0.6°')
    expect(row.reactance).toBe('inductive')
    expect(row.cells.lc.unit).toBe('µH')
    expect(table.circuit).toBe('R + L')
  })

  it('marks a peak that is only the top of the sweep, and not one that is a real peak', () => {
    const table = readingsTable([subject(), subject({ id: 'stored-1', name: 'Peaked', trace: peaked, run: 1, live: false })], 1000)
    expect(table.rows[0].peakLimit).toBe('top')
    expect(table.rows[1].peakLimit).toBeNull()
    expect(sweepLimit(10, outputZ)).toBe('bottom')
  })

  it('gives the edge one sentence, which the chart card’s chips and the table both use', () => {
    expect(sweepLimitTitle('peak', null)).toBeUndefined()
    expect(sweepLimitTitle('peak', 'top')).toMatch(/^The peak is at the top end of the sweep.*rather than a resonance/)
    expect(sweepLimitTitle('minimum', 'bottom')).toMatch(/rather than a dip/)
    const read = (name: string) => readFileSync(fileURLToPath(new URL(`../components/${name}`, import.meta.url)), 'utf8')
    for (const name of ['ImpedanceChartChrome.vue', 'ImpedanceComparisonPanel.vue']) expect(read(name), name).toContain('sweepLimitTitle(')
    // The chip draws the table's own tag, not a look of its own.
    expect(read('ImpedanceChartChrome.vue')).toContain('<span v-if="chip.edge" class="readings-limit"')
  })

  it('names the circuit R + jX when rows disagree about the sign of the reactance', () => {
    const capacitive = impedanceTestTrace([100, 1000, 10000], [10, 5, 2], [-60, -60, -60])
    const table = readingsTable([subject(), subject({ id: 'stored-2', name: 'Cap', trace: capacitive, run: 1, live: false })], 1000)
    expect(table.rows[1].reactance).toBe('capacitive')
    expect(table.circuit).toBe('R + jX')
    expect(equivalentHeader(1000, table.circuit)).toBe('Equivalent circuit at 1.00 kHz · R + jX')
  })

  it('marks a row that repeats an earlier one, naming the one it repeats', () => {
    const table = readingsTable(
      [
        subject({ id: 'a', name: 'acmag=3' }),
        subject({ id: 'b', name: 'acmag=2', run: 1, live: false }),
        subject({ id: 'c', name: 'acmag=1', run: 2, live: false }),
        subject({ id: 'd', name: 'Other', trace: peaked, run: 3, live: false }),
      ],
      1000,
    )
    expect(table.rows.map((r) => r.sameAs)).toEqual([null, 'acmag=3', 'acmag=3', null])
  })
})

describe('the sparkline', () => {
  it('shares one pair of axes across rows, so two curves compare by height', () => {
    const frame = sparklineFrame([outputZ, peaked])!
    expect(frame.fromHz).toBe(10)
    expect(frame.toHz).toBe(1_000_000)
    expect(frame.fromLogOhms).toBeCloseTo(Math.log10(0.9942), 6)
    expect(frame.toLogOhms).toBeCloseTo(Math.log10(30), 6)
  })

  it('puts the markers on the readings and the cursor where the frequency falls', () => {
    const frame = sparklineFrame([outputZ])!
    const line = sparkline(outputZ, frame, 1000)
    expect(line.path.startsWith('M4.0 ')).toBe(true)
    // Lowest |Z| is the bottom of the box, highest the top.
    expect(line.min!.y).toBeCloseTo(frame.height - frame.pad, 6)
    expect(line.peak!.y).toBeCloseTo(frame.pad, 6)
    expect(line.peak!.x).toBeCloseTo(frame.width - frame.pad, 6)
    // 1 kHz is two decades of the five from 10 Hz to 1 MHz.
    expect(line.cursorX).toBeCloseTo(frame.pad + 0.4 * (frame.width - 2 * frame.pad), 6)
    expect(sparkline(outputZ, frame, 5).cursorX).toBeNull()
  })

  it('draws a flat curve in the middle rather than dividing by zero', () => {
    const flat = impedanceTestTrace([100, 1000], [8, 8])
    const frame = sparklineFrame([flat])!
    expect(sparkline(flat, frame, 100).min!.y).toBeCloseTo(frame.height / 2, 6)
  })
})

describe('the frequency chips', () => {
  it('lights a chip only for the frequency in force', () => {
    expect(isAtFrequency(1000, 1000)).toBe(true)
    expect(isAtFrequency(1000.5, 1000)).toBe(false)
    expect(isAtFrequency(1000, null)).toBe(false)
  })

  it('jumps Min |Z| to the first row’s minimum, to a figure that can be typed back', () => {
    expect(minimumJumpHz([subject()])).toBe(354.8)
    expect(minimumJumpHz([])).toBeNull()
  })
})

describe('the panel', () => {
  // Nothing in a .vue is reachable here, so the wiring is read as text.
  const panel = readFileSync(fileURLToPath(new URL('../components/ImpedanceComparisonPanel.vue', import.meta.url)), 'utf8')

  it('draws each card in its chart curve’s colour and dash', () => {
    expect(panel).toContain('runColor(card.run)')
    // The dash through the line styles, by the chart's own helper, so a run's own dash reaches the card.
    expect(panel).toContain('cardDash(card)')
    expect(panel).toContain('impedanceRunDash(props.overlays, id, liveDrawn')
    expect(panel).toContain('overlayRunIndex(slot, liveDrawn)')
  })

  it('puts the unit with each value rather than in a header', () => {
    expect(panel).toContain('.unit')
    expect(panel).not.toContain('table.units')
  })

  it('tags a sweep-limit reading "edge", and explains the tag only where one is shown', () => {
    expect(panel).toContain('>edge<')
    expect(panel).toMatch(/v-if="anyEdge"/)
  })

  it('has no footer of run facts, both having been taken out on the ask', () => {
    expect(panel).not.toContain('Drive current')
    expect(panel).not.toContain('Reference R')
  })

  it('draws the readings and the device model only through readingsCards', () => {
    expect(panel).toContain('readingsCards(subjects.value, equivalentHz.value, dutType.value)')
    expect(panel).not.toContain('modelTable(')
    expect(panel).not.toContain('componentComparison')
  })
})
