import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useScopeMeasurements } from './useScopeMeasurements'
import { DEFAULT_SCOPE_MEASUREMENTS } from '../scope/measurementCatalogue'
import type { ScopeMeasurementRow } from '../scope/measurementRows'

vi.mock('./useProjects', () => ({ useProjects: () => ({ markDirty: () => undefined }) }))

function row(key: string, value: number | null): ScopeMeasurementRow {
  return {
    key,
    id: key.split(':')[0],
    label: key,
    sourceLabel: 'Left',
    title: '',
    value,
    text: value === null ? '—' : String(value),
    format: (v) => String(v),
  }
}

describe('useScopeMeasurements', () => {
  beforeEach(() => {
    const m = useScopeMeasurements()
    m.applyLoaded(null, false)
    m.resetStats()
  })

  it('counts a record per call and reads the figures back', () => {
    const m = useScopeMeasurements()
    m.accumulate([row('pkpk:ch0', 1)], 'sig')
    m.accumulate([row('pkpk:ch0', 3)], 'sig')

    const s = m.stat('pkpk:ch0')!
    expect(s.count).toBe(2)
    expect(s.mean).toBe(2)
    expect(s.min).toBe(1)
    expect(s.max).toBe(3)
    expect(m.statCount.value).toBe(2)
  })

  it('starts again when the signature moves, because the records stopped being comparable', () => {
    const m = useScopeMeasurements()
    m.accumulate([row('pkpk:ch0', 1)], 'sig')
    m.accumulate([row('pkpk:ch0', 2)], 'sig')
    expect(m.stat('pkpk:ch0')!.count).toBe(2)

    m.accumulate([row('pkpk:ch0', 9)], 'other')
    const s = m.stat('pkpk:ch0')!
    expect(s.count).toBe(1)
    expect(s.mean).toBe(9)
  })

  it('keeps a row that is briefly not drawn, so putting it back resumes the count', () => {
    // A channel taken off the chart, or a measurement unticked and ticked again: those are display
    // choices and do not make what was already counted wrong.
    const m = useScopeMeasurements()
    m.accumulate([row('pkpk:ch0', 1), row('rms:ch0', 5)], 'sig')
    m.accumulate([row('pkpk:ch0', 3)], 'sig')
    m.accumulate([row('pkpk:ch0', 5), row('rms:ch0', 7)], 'sig')

    expect(m.stat('pkpk:ch0')!.count).toBe(3)
    expect(m.stat('rms:ch0')!.count).toBe(2)
  })

  it('does not count a reading the record did not have', () => {
    const m = useScopeMeasurements()
    m.accumulate([row('freq:ch1', null)], 'sig')
    expect(m.stat('freq:ch1')).toBeNull()
    m.accumulate([row('freq:ch1', 1000)], 'sig')
    expect(m.stat('freq:ch1')!.count).toBe(1)
  })

  it('does not reset the statistics when a stored display is re-applied', () => {
    // THE regression: the autosave rewrites params_json, the screen reads it back, and resetting
    // here threw the count away every time a display control was touched -- measured, 29 records to
    // zero on one tick of the Residual box. What the statistics belong to is the measurement, and
    // the switch between measurements is what clears them.
    const m = useScopeMeasurements()
    m.accumulate([row('pkpk:ch0', 1)], 'sig')
    m.accumulate([row('pkpk:ch0', 2)], 'sig')

    m.applyLoaded(['pkpk', 'rms'], true)

    expect(m.stat('pkpk:ch0')!.count).toBe(2)
  })

  it('opens on this build default when the measurement states no selection', () => {
    const m = useScopeMeasurements()
    m.applyLoaded(undefined, undefined)
    expect(m.selected.value).toEqual([...DEFAULT_SCOPE_MEASUREMENTS])
    expect(m.statistics.value).toBe(false)
  })

  it('keeps an explicitly empty selection empty', () => {
    const m = useScopeMeasurements()
    m.applyLoaded([], false)
    expect(m.selected.value).toEqual([])
  })

  it('asks for the X–Y figure only while a Channel delay reading is chosen', () => {
    const m = useScopeMeasurements()
    m.setSelected(['pkpk'])
    expect(m.needsPair.value).toBe(false)
    m.setSelected(['pkpk', 'phase'])
    expect(m.needsPair.value).toBe(true)
  })
})

describe('the screen wires the statistics up', () => {
  // App.vue is Vue against a real DOM and the suite runs on environment: 'node', so what is pinned
  // is the shape of the wiring -- which is where both of this feature's own faults were.
  const app = readFileSync(resolve(import.meta.dirname, '..', 'App.vue'), 'utf8')

  it('throws them away on a measurement switch and nowhere else', () => {
    expect(app).toContain('watch(currentTypeId, () => {')
    expect(app).toContain('scopeMeasurementSelection.resetStats()')
  })

  it('counts a capture once however often it is re-fetched', () => {
    // The record object is replaced by every re-fetch, not only by a new capture: ticking Residual,
    // turning the math channel on and moving the cursors all ask for the same record again.
    expect(app).toContain('if (scopeRecordsTaken.value === scopeRecordsCounted) return')
  })

  it('signs the statistics with the window that was asked for, not the record’s own span', () => {
    // fromS is measured from the interpolated trigger, so it moves a picosecond every capture --
    // enough to clear the count on every record and leave it sitting at 1 for ever.
    expect(app).toContain('scopeFetchedWindow.value,')
  })
})

/**
 * The three controls live in the table's own header now, not in the rail.
 *
 * <p>The rail's argument was that a bench instrument puts the readings on the screen and the
 * controls that decide them in a menu. It is the wrong way round here: a reader notices a reading
 * is missing, or that a figure is wandering, while looking at the table — so the add, the
 * statistics and the reset belong where that is noticed. Read as text, since the component is a
 * `.vue` against a real DOM and this suite runs on `environment: node`.</p>
 */
describe('the Selected measurements header', () => {
  const source = readFileSync(
    resolve(import.meta.dirname, '..', 'components/ScopeMeasurementTable.vue'),
    'utf8',
  )
  const header = source.slice(source.indexOf('#header-right'), source.indexOf('</template>'))
  const buttons = header.match(/<button[\s\S]*?>/g) ?? []

  it('carries three bordered buttons', () => {
    expect(buttons).toHaveLength(3)
    // A border is what makes them read as buttons rather than as glyphs; the `+` had none.
    for (const button of buttons) expect(button, button).toMatch(/border/)
  })

  it('names every one of them, since none carries any text', () => {
    for (const button of buttons) {
      expect(button, button).toMatch(/aria-label="[^"]+"/)
      expect(button, button).toMatch(/title="[^"]+"/)
    }
  })

  it('draws the statistics control as a lit toggle rather than a tick box', () => {
    expect(header).toMatch(/:aria-pressed="statistics"/)
    expect(header).toMatch(/statistics \? 'btn-action' : 'btn-toggle-off'/)
  })

  it('clears the statistics rather than the selection, and only when there are some', () => {
    expect(header).toMatch(/resetStats\(\)/)
    expect(header).toMatch(/:disabled="statCount === 0"/)
    // The rows come off one at a time by their own cross; nothing here empties the table.
    expect(header).not.toMatch(/setSelected\(\[\]\)/)
  })

  it('no longer sends a reader to a control the rail has stopped carrying', () => {
    expect(source).not.toContain('Choose measurements')
  })
})

/**
 * The figure columns are a fixed width, or the table resizes on every record.
 *
 * <p>Reported as the whole table shivering at about thirty times a second: a 1 kHz tone either
 * side of the rung reads <code>999.9 Hz</code> one capture and <code>1000.0 Hz</code> the next, and
 * auto layout sized each column to whichever was on screen. The width has to hold the longest
 * string any formatter writes, which is reached at a rounding boundary, not at a large figure.</p>
 */
describe('the Selected measurements figure columns', () => {
  const source = readFileSync(
    resolve(import.meta.dirname, '..', 'components/ScopeMeasurementTable.vue'),
    'utf8',
  )
  const width = Number(/const FIGURE_WIDTH = 'w-\[(\d+)ch\]'/.exec(source)?.[1])

  it('gives every figure cell a width, so the content cannot size the column', () => {
    const body = source.slice(source.indexOf('<tbody>'), source.indexOf('</tbody>'))
    const cells = body.match(/<td[\s\S]*?>/g) ?? []
    const figures = cells.filter((cell) => cell.includes('font-mono'))
    expect(figures).toHaveLength(3)
    for (const cell of figures) {
      expect(cell, cell).toMatch(/:class="(FIGURE|COUNT)_WIDTH"/)
      expect(cell, cell).toContain('whitespace-nowrap')
    }
  })

  it('is wide enough for the longest string every quantity can be written as', async () => {
    const { scopeMeasurementFormatter } = await import('../scope/measurementRows')
    const quantities = ['level', 'time', 'frequency', 'percent', 'ratio', 'angle', 'area', 'rate'] as const
    const units = ['Volt', 'VoltSquared', 'Ratio', 'VoltPerSecond', 'VoltSecond'] as const
    // Each decade from a picosecond to a megahertz, at the value itself and at the point that
    // rounds up into the next rung, both signs. A slew rate goes three decades further.
    const values: number[] = []
    for (let exponent = -12; exponent <= 9; exponent++) {
      for (const mantissa of [1, 9.99949, 9.99996]) values.push(mantissa * 10 ** exponent)
    }
    expect(width).toBeGreaterThan(0)
    for (const quantity of quantities) {
      for (const unit of units) {
        // Unprefixed figures stay inside a thousand: a percentage or an angle by what it measures,
        // and a ratio channel because A ÷ B rails at ±1000.
        const unprefixed = quantity === 'percent' || quantity === 'ratio' || quantity === 'angle'
          || (quantity === 'level' && unit === 'Ratio')
        const limit = unprefixed ? 1e3 : 1e9
        const format = scopeMeasurementFormatter(quantity, unit)
        for (const magnitude of values.filter((v) => v <= limit)) {
          for (const value of [magnitude, -magnitude]) {
            const text = format(value)
            expect(text.length, `${quantity}/${unit}: ${text}`).toBeLessThanOrEqual(width)
          }
        }
      }
    }
  })
})
