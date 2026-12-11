import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AVAILABLE_METRIC_LABELS, READOUT_BAR_RANGES } from '../metrics'
import {
  DEFAULT_IMD_SWEEP_READOUT_WIDGETS,
  DEFAULT_READOUT_WIDGETS,
  DEFAULT_THD_SWEEP_READOUT_WIDGETS,
  READOUT_GRID_COLUMNS,
  READOUT_MAX_ROWS,
  READOUT_MAX_WIDGETS,
  READOUT_MIN_COLS,
  addWidget,
  barFraction,
  barTicks,
  defaultReadoutWidgets,
  formatBarTick,
  moveWidget,
  nextWidgetId,
  normaliseWidgets,
  readoutParts,
  removeWidget,
  spanAfterResize,
  suggestedSecondary,
  updateWidget,
  type ReadoutWidget,
} from './widgets'

const known = AVAILABLE_METRIC_LABELS as readonly string[]
const here = dirname(fileURLToPath(import.meta.url))
const read = (path: string) => readFileSync(resolve(here, path), 'utf8')

describe('the default tiles', () => {
  it('are the forum mockup: THD+N and RMS with a bar and their dB twin, then frequency and SINAD', () => {
    expect(DEFAULT_READOUT_WIDGETS.map((w) => [w.metric, w.secondary, w.bar !== null])).toEqual([
      ['THD+N %', 'THD+N dB', true],
      ['RMS Volts', 'RMS dBV', true],
      ['Freq Hz', null, false],
      ['SINAD dB', null, false],
    ])
  })

  it('name only readings this build has, fit one row of the grid, and survive their own normalisation', () => {
    for (const w of DEFAULT_READOUT_WIDGETS) expect(known).toContain(w.metric)
    expect(DEFAULT_READOUT_WIDGETS.reduce((sum, w) => sum + w.cols, 0)).toBe(READOUT_GRID_COLUMNS)
    expect(normaliseWidgets(DEFAULT_READOUT_WIDGETS, known)).toEqual(DEFAULT_READOUT_WIDGETS)
  })

  it('are handed out as copies, so editing one list cannot change the defaults', () => {
    const list = defaultReadoutWidgets()
    list[0].bar!.min = -1
    expect(DEFAULT_READOUT_WIDGETS[0].bar!.min).toBe(READOUT_BAR_RANGES.ratio.min)
  })
})

describe('the sweep screens’ default tiles', () => {
  it('open on the sweep’s own figures, per kind, and the FFT screen keeps the mockup', () => {
    expect(defaultReadoutWidgets('ThdVsFrequency').map((w) => w.metric)).toEqual(['THD %', 'THD+N %', 'Freq Hz', 'RMS Volts'])
    expect(defaultReadoutWidgets('ThdVsAmplitude')).toEqual(defaultReadoutWidgets('ThdVsFrequency'))
    expect(defaultReadoutWidgets('ImdVsAmplitude')[0]!.metric).toBe('IMD %')
    expect(defaultReadoutWidgets('FFTSpectrum')).toEqual(DEFAULT_READOUT_WIDGETS)
    expect(defaultReadoutWidgets(null)).toEqual(DEFAULT_READOUT_WIDGETS)
  })

  it('name only readings this build has, fit one row and survive their own normalisation', () => {
    for (const set of [DEFAULT_THD_SWEEP_READOUT_WIDGETS, DEFAULT_IMD_SWEEP_READOUT_WIDGETS]) {
      for (const w of set) expect(known).toContain(w.metric)
      expect(set.reduce((sum, w) => sum + w.cols, 0)).toBe(READOUT_GRID_COLUMNS)
      expect(normaliseWidgets(set, known)).toEqual(set)
    }
  })

  // A two-tone record has no single fundamental, so THD+N, SINAD and SNR read n/a on it: a default
  // tile that could only ever say n/a would be a tile of noise.
  it('give the IMD sweep no noise-integrated figure, which a tone pair can only read n/a on', () => {
    const noiseFigures = /^(THD\+N|SINAD|SNR|N\+D|N-D)/
    expect(DEFAULT_IMD_SWEEP_READOUT_WIDGETS.filter((w) => noiseFigures.test(w.metric))).toEqual([])
  })

  it('are judged against the sweep’s own stimulus, not the FFT screen’s staged generator', () => {
    const app = read('../App.vue')
    const sweep = app.slice(app.indexOf('<ResultsDrawer :tabs="sweepDrawerTabList"'))
    const panel = sweep.slice(sweep.indexOf('<template #tab-readouts>'), sweep.indexOf('</template>', sweep.indexOf('<template #tab-readouts>')))
    expect(panel).toContain(':stimulus="sweepReadoutStimulus"')
  })
})

describe('normaliseWidgets', () => {
  it('reads nothing stored as null (open the defaults) and an empty list as a real state', () => {
    expect(normaliseWidgets(undefined, known)).toBeNull()
    expect(normaliseWidgets(null, known)).toBeNull()
    expect(normaliseWidgets({}, known)).toBeNull()
    expect(normaliseWidgets([], known)).toEqual([])
  })

  it('drops a tile naming a reading this build does not have, and a repeated id', () => {
    const out = normaliseWidgets(
      [
        { id: 'a', metric: 'A reading from a later build', channel: 'L', cols: 3, rows: 2, bar: null },
        { id: 'b', metric: 'THD %', channel: 'L', cols: 3, rows: 2, bar: null },
        { id: 'b', metric: 'SNR dB', channel: 'L', cols: 3, rows: 2, bar: null },
        { id: ' ', metric: 'SNR dB', channel: 'L', cols: 3, rows: 2, bar: null },
        null,
        'nonsense',
      ],
      known,
    )
    expect(out!.map((w) => w.id)).toEqual(['b'])
  })

  it('drops an unknown second line on its own, keeps the tile, and clamps everything else', () => {
    const [w] = normaliseWidgets(
      [{ id: 'a', metric: 'THD %', secondary: 'Gone', channel: 'Q', cols: 99, rows: -4, bar: { min: 10, max: -10 } }],
      known,
    )!
    expect(w).toEqual({ id: 'a', metric: 'THD %', secondary: null, channel: 'L', cols: READOUT_GRID_COLUMNS, rows: 1, bar: null })
  })

  it('keeps a sparkline asked for, and reads anything else — an older tile included — as none', () => {
    const [on, off, old] = normaliseWidgets(
      [
        { id: 'a', metric: 'THD %', channel: 'L', cols: 3, rows: 2, bar: null, spark: true },
        { id: 'b', metric: 'THD %', channel: 'L', cols: 3, rows: 2, bar: null, spark: 'yes' },
        { id: 'c', metric: 'THD %', channel: 'L', cols: 3, rows: 2, bar: null },
      ],
      known,
    )!
    expect(on!.spark).toBe(true)
    expect(off!.spark).toBeUndefined()
    expect(old!.spark).toBeUndefined()
  })

  it('opens the sweep screens with sparklines and the FFT screen without', () => {
    expect(DEFAULT_THD_SWEEP_READOUT_WIDGETS.every((w) => w.spark)).toBe(true)
    expect(DEFAULT_IMD_SWEEP_READOUT_WIDGETS.every((w) => w.spark)).toBe(true)
    expect(DEFAULT_READOUT_WIDGETS.some((w) => w.spark)).toBe(false)
  })

  it('caps the list at the most tiles a bench could read', () => {
    const many = Array.from({ length: READOUT_MAX_WIDGETS + 5 }, (_, i) => ({ id: `w${i}`, metric: 'THD %', channel: 'L', cols: 2, rows: 1, bar: null }))
    expect(normaliseWidgets(many, known)).toHaveLength(READOUT_MAX_WIDGETS)
  })
})

describe('editing the list', () => {
  const list = defaultReadoutWidgets()

  it('adds at the end with a fresh id, the reading’s twin underneath and its own scale’s bar', () => {
    const next = addWidget(list, 'THD %', 'R', known, 'ratio')
    const added = next[next.length - 1]
    expect(added).toMatchObject({ metric: 'THD %', secondary: 'THD dB', channel: 'R', bar: READOUT_BAR_RANGES.ratio })
    expect(list.some((w) => w.id === added.id)).toBe(false)
    expect(addWidget(list, 'Note', 'L', known, null).at(-1)!.bar).toBeNull()
    expect(addWidget(list, 'Not a reading', 'L', known, null)).toEqual(list)
  })

  it('never hands out an id already in use', () => {
    const odd: ReadoutWidget[] = [{ ...list[0], id: 'w2' }, { ...list[1], id: 'w3' }]
    expect(['w2', 'w3']).not.toContain(nextWidgetId(odd))
  })

  it('removes by id and leaves the rest in order', () => {
    expect(removeWidget(list, 'w2').map((w) => w.id)).toEqual(['w1', 'w3', 'w4'])
  })

  it('clamps a size, refuses a bar that is not a range, and drops a second line equal to the first', () => {
    const [w] = updateWidget(list, 'w1', { cols: 0, rows: 40, bar: { min: 5, max: 5 }, secondary: 'THD+N %' })
    expect(w.cols).toBe(READOUT_MIN_COLS)
    expect(w.rows).toBe(READOUT_MAX_ROWS)
    expect(w.bar).toEqual(list[0].bar)
    expect(w.secondary).toBeNull()
    expect(updateWidget(list, 'w1', { bar: null })[0].bar).toBeNull()
  })

  it('moves a tile before or after another, which is the drawing order', () => {
    expect(moveWidget(list, 'w4', 'w1', false).map((w) => w.id)).toEqual(['w4', 'w1', 'w2', 'w3'])
    expect(moveWidget(list, 'w1', 'w3', true).map((w) => w.id)).toEqual(['w2', 'w3', 'w1', 'w4'])
    expect(moveWidget(list, 'w1', 'gone', true).map((w) => w.id)).toEqual(['w1', 'w2', 'w3', 'w4'])
  })
})

describe('suggestedSecondary', () => {
  it('pairs a percentage with its dB figure and a voltage with its dBV, and invents nothing', () => {
    expect(suggestedSecondary('THD+N %', known)).toBe('THD+N dB')
    expect(suggestedSecondary('IMD %', known)).toBe('IMD dB')
    expect(suggestedSecondary('RMS Volts', known)).toBe('RMS dBV')
    expect(suggestedSecondary('Pk Vrms', known)).toBe('Pk dBV')
    expect(suggestedSecondary('SNR dB', known)).toBeNull()
  })
})

describe('spanAfterResize', () => {
  it('moves in whole columns and rows, rounded to the nearest, and stays inside the grid', () => {
    expect(spanAfterResize({ cols: 3, rows: 2 }, 0, 0, 100, 72)).toEqual({ cols: 3, rows: 2 })
    expect(spanAfterResize({ cols: 3, rows: 2 }, 149, 37, 100, 72)).toEqual({ cols: 4, rows: 3 })
    expect(spanAfterResize({ cols: 3, rows: 2 }, 151, -200, 100, 72)).toEqual({ cols: 5, rows: 1 })
    expect(spanAfterResize({ cols: 3, rows: 2 }, 5000, 5000, 100, 72)).toEqual({ cols: READOUT_GRID_COLUMNS, rows: READOUT_MAX_ROWS })
    expect(spanAfterResize({ cols: 3, rows: 2 }, 50, 50, 0, 0)).toEqual({ cols: 3, rows: 2 })
  })
})

describe('readoutParts', () => {
  it('splits the figure from its unit, keeps a power’s load with the unit, and leaves text alone', () => {
    expect(readoutParts('0.00085 %')).toEqual({ figure: '0.00085', unit: '%' })
    expect(readoutParts('-101.41 dB')).toEqual({ figure: '-101.41', unit: 'dB' })
    expect(readoutParts('12.34 mW (8Ω)')).toEqual({ figure: '12.34', unit: 'mW (8Ω)' })
    expect(readoutParts('31.6 nV/√Hz')).toEqual({ figure: '31.6', unit: 'nV/√Hz' })
    for (const text of ['—', 'n/a', 'A4+']) expect(readoutParts(text)).toEqual({ figure: text, unit: '' })
    expect(readoutParts('> 52.2 kHz')).toEqual({ figure: '> 52.2', unit: 'kHz' })
  })
})

describe('the bar', () => {
  const range = { min: -80, max: 20 }

  it('fills in proportion and pins to either end rather than overflowing', () => {
    expect(barFraction(-30, range)).toBeCloseTo(0.5)
    expect(barFraction(-200, range)).toBe(0)
    expect(barFraction(60, range)).toBe(1)
    expect(barFraction(Number.NaN, range)).toBe(0)
  })

  it('ticks both ends and three between, signing the positive half of a range across zero', () => {
    expect(barTicks(range)).toEqual([-80, -55, -30, -5, 20])
    expect(barTicks(range).map((t) => formatBarTick(t, range))).toEqual(['−80', '−55', '−30', '−5', '+20'])
    expect(barTicks({ min: -140, max: 0 }).map((t) => formatBarTick(t, { min: -140, max: 0 }))).toEqual(['−140', '−105', '−70', '−35', '0'])
  })
})

describe('the Readouts tab in the app', () => {
  it('reads its figures through the same computation as the toolbar chips', () => {
    expect(read('../components/MetricsPanel.vue')).toContain('useChannelTiles(')
    expect(read('../components/ReadoutsPanel.vue')).toContain('useChannelTiles(')
  })

  it('draws every warning and caveat a chip draws', () => {
    const tile = read('../components/ReadoutTile.vue')
    for (const field of ['tile.caveat', 'tile?.warning', 'tile?.qualifier', 'tile?.band']) expect(tile, field).toContain(field)
  })

  it('puts no min on a number box, whose spinner step grid would be anchored on it', () => {
    expect(read('../components/ReadoutTileDialog.vue')).not.toMatch(/type="number"[^>]*\smin=/)
  })
})
