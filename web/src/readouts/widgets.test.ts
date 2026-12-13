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
  secondaryFontPx,
  READOUT_MAX_ROWS,
  READOUT_MAX_WIDGETS,
  READOUT_MIN_COLS,
  addWidget,
  barFraction,
  barTicks,
  defaultReadoutWidgets,
  formatBarTick,
  cellForDrag,
  columnsFor,
  fitToColumns,
  gridBottom,
  moveWidgetTo,
  placeWidgets,
  resizeWidgetTo,
  type PlacedWidget,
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

})

describe('placement', () => {
  const at = (list: readonly PlacedWidget[]) => Object.fromEntries(list.map((w) => [w.id, [w.x, w.y]]))
  const noOverlap = (list: readonly PlacedWidget[]) => {
    for (const a of list)
      for (const b of list)
        if (a !== b) expect(a.x < b.x + b.cols && b.x < a.x + a.cols && a.y < b.y + b.rows && b.y < a.y + a.rows, `${a.id}/${b.id}`).toBe(false)
  }

  // A tile stored before tiles had places must open where the grid's own flow drew it.
  it('flows tiles with no place along a row and on to the next, as the grid did', () => {
    expect(at(placeWidgets(defaultReadoutWidgets()))).toEqual({ w1: [0, 0], w2: [4, 0], w3: [8, 0], w4: [10, 0] })
    const wide = defaultReadoutWidgets().map((w) => ({ ...w, cols: 5 }))
    expect(at(placeWidgets(wide))).toEqual({ w1: [0, 0], w2: [5, 0], w3: [0, 3], w4: [5, 3] })
  })

  it('keeps a stored place, gaps and all, and puts a new tile in the first free place', () => {
    const stored: ReadoutWidget[] = [
      { ...defaultReadoutWidgets()[0]!, x: 0, y: 0 },
      { ...defaultReadoutWidgets()[1]!, x: 0, y: 5 },
      { ...defaultReadoutWidgets()[2]!, x: 0, y: 9 },
    ]
    expect(at(placeWidgets(stored))).toEqual({ w1: [0, 0], w2: [0, 5], w3: [0, 9] })
    const added = placeWidgets([...stored, { id: 'w9', metric: 'SNR dB', secondary: null, channel: 'L', cols: 3, rows: 2, bar: null }])
    expect(at(added).w9).toEqual([4, 0])
  })

  // The ask (Joost, 2026-12-11): every tile in one column, however wide the window.
  it('lets every tile stand in one column, a gap to its right', () => {
    let list = placeWidgets(defaultReadoutWidgets())
    list = moveWidgetTo(list, 'w2', 0, 3)
    list = moveWidgetTo(list, 'w3', 0, 6)
    list = moveWidgetTo(list, 'w4', 0, 9)
    expect(at(list)).toEqual({ w1: [0, 0], w2: [0, 3], w3: [0, 6], w4: [0, 9] })
    expect(gridBottom(list)).toBe(12)
    noOverlap(list)
  })

  it('pushes a tile it lands on down, and the push cascades, but nothing moves up or sideways', () => {
    let list = placeWidgets(defaultReadoutWidgets())
    list = moveWidgetTo(list, 'w3', 0, 3) // Freq Hz under THD+N %
    // SINAD dropped on row 2 stays there: THD+N % (rows 0–2) goes below it, and Freq Hz below that.
    list = moveWidgetTo(list, 'w4', 0, 2)
    expect(at(list)).toEqual({ w1: [0, 5], w2: [4, 0], w3: [0, 8], w4: [0, 2] })
    noOverlap(list)
  })

  it('keeps a moved tile inside the width and no lower than a row under the rest', () => {
    const list = placeWidgets(defaultReadoutWidgets())
    expect(at(moveWidgetTo(list, 'w1', 11, 0)).w1).toEqual([8, 0])
    expect(at(moveWidgetTo(list, 'w4', 0, 50)).w4).toEqual([0, 3])
    expect(at(moveWidgetTo(list, 'w4', -3, -2)).w4).toEqual([0, 0])
  })

  it('resizes in place, inside the width, pushing down what it now covers', () => {
    const list = placeWidgets(defaultReadoutWidgets())
    const wider = resizeWidgetTo(list, 'w3', 4, 3)
    expect(at(wider)).toEqual({ w1: [0, 0], w2: [4, 0], w3: [8, 0], w4: [10, 3] })
    expect(at(resizeWidgetTo(list, 'w4', 6, 3)).w4).toEqual([6, 0])
    noOverlap(resizeWidgetTo(list, 'w1', 12, 6))
  })

  // Joost, 2026-12-12: a narrow panel keeps every tile's size and moves tiles to the rows below.
  it('counts the fixed-width columns a width holds, two at least and twelve at most', () => {
    expect(columnsFor(1400, 8)).toBe(12)
    expect(columnsFor(600, 8)).toBe(5)
    expect(columnsFor(100, 8)).toBe(2)
  })

  it('draws the stored layout where it fits and otherwise flows the tiles on, each its own size', () => {
    const list = placeWidgets(defaultReadoutWidgets()) // 4 + 4 + 2 + 2 columns, three rows tall
    expect(fitToColumns(list, 12)).toEqual(list)
    const narrow = fitToColumns(list, 5)
    expect(at(narrow)).toEqual({ w1: [0, 0], w2: [0, 3], w3: [0, 6], w4: [2, 6] })
    expect(narrow.map((w) => w.cols)).toEqual([4, 4, 2, 2])
    noOverlap(narrow)
    // A tile wider than the whole grid is drawn as wide as the grid.
    expect(fitToColumns(resizeWidgetTo(list, 'w1', 12, 3), 3).find((w) => w.id === 'w1')!.cols).toBe(3)
    // A layout already in one column fits any width and is left alone.
    const column = moveWidgetTo(moveWidgetTo(moveWidgetTo(list, 'w2', 0, 3), 'w3', 0, 6), 'w4', 0, 9)
    expect(fitToColumns(column, 4)).toEqual(column)
  })

  it('keeps a move or a resize made in a narrow grid inside that grid', () => {
    const narrow = fitToColumns(placeWidgets(defaultReadoutWidgets()), 5)
    expect(at(moveWidgetTo(narrow, 'w3', 9, 0, 5)).w3).toEqual([3, 0])
    const wide = resizeWidgetTo(narrow, 'w1', 12, 3, 5).find((w) => w.id === 'w1')!
    expect([wide.x, wide.cols]).toEqual([0, 5])
  })

  it('snaps a dragged tile’s corner to the nearest cell', () => {
    expect(cellForDrag(250, 140, 10, 12, 100, 72)).toEqual({ x: 2, y: 2 })
    expect(cellForDrag(15, 20, 10, 12, 100, 72)).toEqual({ x: 0, y: 0 })
  })

  it('keeps a stored place through normalising, and drops one that is not a place', () => {
    const [kept, dropped] = normaliseWidgets(
      [
        { id: 'a', metric: 'THD %', channel: 'L', cols: 3, rows: 2, bar: null, x: 6, y: 4 },
        { id: 'b', metric: 'THD %', channel: 'L', cols: 3, rows: 2, bar: null, x: -1, y: 'top' },
      ],
      known,
    )!
    expect([kept!.x, kept!.y]).toEqual([6, 4])
    expect(dropped!.x).toBeUndefined()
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

describe('the second line under the figure (Joost, 2026-12-13)', () => {
  it('grows with the tile and never drops below the old size', () => {
    expect([1, 2, 3, 4, 6].map(secondaryFontPx)).toEqual([14, 14, 17, 20, 20])
  })
})

describe('a tile stands off the drawer in the dark theme (Joost, 2026-12-13)', () => {
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../style.css'), 'utf8')
  const tile = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../components/ReadoutTile.vue'), 'utf8')
  const darkVar = (name: string) => {
    const block = css.match(/\.dark \{[^}]*\}/g)?.find((b) => b.includes(`--${name}:`)) ?? ''
    return block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]+)`))?.[1]
  }

  it('is drawn on its own tone, which in the dark theme is not the panel tone the drawer has', () => {
    expect(tile).toContain('bg-[var(--surface-readout)]')
    expect(tile).not.toMatch(/panel-surface/)
    expect(darkVar('surface-readout')).toBeDefined()
    expect(darkVar('surface-readout')).not.toBe(darkVar('surface-panel'))
    expect(darkVar('surface-readout')).not.toBe(darkVar('surface-control'))
  })
})

describe('a tile stands off the drawer in the light theme too (Joost, 2026-12-13)', () => {
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../style.css'), 'utf8')
  const rootVar = (name: string) => {
    const block = css.match(/:root \{[^}]*\}/g)?.find((b) => b.includes(`--${name}:`)) ?? ''
    return block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]+)`))?.[1]
  }

  it('is not the white the drawer is, and its bar track is not the tile', () => {
    expect(rootVar('surface-readout')).toBeDefined()
    expect(rootVar('surface-readout')).not.toBe(rootVar('surface-panel'))
    expect(rootVar('surface-readout-track')).not.toBe(rootVar('surface-readout'))
  })
})

describe('the resize grip clears the bar’s end tick (Joost, 2026-12-13)', () => {
  const tile = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../components/ReadoutTile.vue'), 'utf8')
  it('pads the bar past the grip’s 24 px corner', () => {
    expect(tile).toMatch(/class="shrink-0 px-7 pb-2 pt-1\.5" data-readout-bar/)
    expect(tile).toMatch(/absolute bottom-0\.5 right-0\.5 flex h-6 w-6 cursor-nwse-resize/)
  })
})
