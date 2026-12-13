/**
 * The Readouts tab: large measurement tiles, each one reading from the FFT screen's own readouts,
 * at a size the bench chooses and optionally with a level bar (forum post #90, 2026-12-10, and
 * Joost's follow-up of 2026-12-11).
 *
 * <p>Everything here is the arithmetic of that, kept out of the components for this project's
 * usual reason: nothing in a <code>.vue</code> is testable under the node environment vitest runs
 * in. The figures themselves are not computed here at all — a tile shows a `MetricTile` from
 * `channelTiles` (metrics.ts) by its label, which is what keeps its n/a, its weighting qualifier
 * and its warning identical to the chip on the chart's toolbar.</p>
 *
 * <p><b>Stored per measurement kind, on this bench</b> (Joost, 2026-12-11): on the `ui.railPins`
 * document beside the pinned panels, not in a project file. A repair bench sets its tiles up once
 * and every FFT measurement shows them.</p>
 */
import { AVAILABLE_METRIC_LABELS, READOUT_BAR_RANGES, metricBarScale, type ReadoutBarScale } from '../metrics'

export type ReadoutChannel = 'L' | 'R'

/**
 * The readings a screen's Readouts tab offers: the FFT screen's and the sweeps' are the readout
 * chips' list, the frequency response has its own (response/readoutTiles.ts). `channels` is false
 * where a reading is the measurement's rather than an input's, which hides the L/R choice and badge.
 */
export interface ReadoutCatalogue {
  labels: readonly string[]
  barScale: (label: string) => ReadoutBarScale | null
  channels: boolean
}

export const FFT_READOUT_CATALOGUE: ReadoutCatalogue = {
  labels: AVAILABLE_METRIC_LABELS,
  barScale: metricBarScale,
  channels: true,
}

export interface ReadoutBarRange {
  min: number
  max: number
}

export interface ReadoutWidget {
  /** Stable within one kind's list: the drag and the ⚙ popover address a tile by it. */
  id: string
  /** A label from `AVAILABLE_METRIC_LABELS`: which reading the big figure is. */
  metric: string
  /** A second reading printed small under the first ("−101.41 dB" under "0.00085 %"), or null. */
  secondary: string | null
  channel: ReadoutChannel
  /** Width in grid columns, of {@link READOUT_GRID_COLUMNS}. */
  cols: number
  /** Height in grid rows of {@link READOUT_ROW_PX}. */
  rows: number
  /** The bar's range in the reading's own bar unit; null draws no bar. */
  bar: ReadoutBarRange | null
  /** Draw a sparkline of the reading (readouts/spark.ts): across the sweep's points, else the last readings. */
  spark?: boolean
  /**
   * Where the tile sits: its first grid column (0-based, of {@link READOUT_GRID_COLUMNS}) and its
   * first row (Joost, 2026-12-11: a tile can be put anywhere, a gap left beside it, so the tiles can
   * stand in one column however wide the window is). Absent on a tile stored before that, and on a
   * default set, which {@link placeWidgets} lays out in order as the grid used to flow them.
   */
  x?: number
  y?: number
}

/** A tile with its place decided: what the grid draws and what is written back. */
export type PlacedWidget = ReadoutWidget & { x: number; y: number }

export const READOUT_GRID_COLUMNS = 12
/**
 * One grid column's width in pixels (Joost, 2026-12-12): a tile keeps its size however narrow the
 * panel or its window gets, and the grid holds as many columns as fit, never more than
 * {@link READOUT_GRID_COLUMNS} — see {@link columnsFor} and {@link fitToColumns}. A column was a
 * twelfth of the panel's width until then, so a narrow window squeezed every tile.
 */
export const READOUT_COL_PX = 100

/** The second line under the figure, px: 14 on a two-row tile, 17 on three, 20 from four rows up. */
export function secondaryFontPx(rows: number): number {
  return rows >= 4 ? 20 : rows === 3 ? 17 : 14
}
/** One grid row; a tile is a whole number of them, so a row of tiles lines up. */
export const READOUT_ROW_PX = 64
export const READOUT_MIN_COLS = 2
export const READOUT_MIN_ROWS = 1
export const READOUT_MAX_ROWS = 6
/** More than a bench could read; it keeps a hand-edited document from drawing a thousand tiles. */
export const READOUT_MAX_WIDGETS = 32
/** The lowest row a tile may start on; a stored figure past it is a hand-edited document. */
export const READOUT_MAX_Y = 200

/**
 * What a kind with nothing stored opens on: the forum mockup's four tiles, on the left input, in one
 * row of a wide drawer. THD+N and the RMS level carry a bar and their decibel twin underneath.
 */
export const DEFAULT_READOUT_WIDGETS: readonly ReadoutWidget[] = [
  { id: 'w1', metric: 'THD+N %', secondary: 'THD+N dB', channel: 'L', cols: 4, rows: 3, bar: { ...READOUT_BAR_RANGES.ratio } },
  { id: 'w2', metric: 'RMS Volts', secondary: 'RMS dBV', channel: 'L', cols: 4, rows: 3, bar: { ...READOUT_BAR_RANGES.level } },
  { id: 'w3', metric: 'Freq Hz', secondary: null, channel: 'L', cols: 2, rows: 3, bar: null },
  { id: 'w4', metric: 'SINAD dB', secondary: null, channel: 'L', cols: 2, rows: 3, bar: null },
]

/**
 * What a THD sweep's Readouts tab opens on: the two figures being plotted, with bars, then where
 * the sweep is — the frequency of the point on a frequency sweep, the level on an amplitude one.
 */
export const DEFAULT_THD_SWEEP_READOUT_WIDGETS: readonly ReadoutWidget[] = [
  { id: 'w1', metric: 'THD %', secondary: 'THD dB', channel: 'L', cols: 4, rows: 3, bar: { ...READOUT_BAR_RANGES.ratio }, spark: true },
  { id: 'w2', metric: 'THD+N %', secondary: 'THD+N dB', channel: 'L', cols: 4, rows: 3, bar: { ...READOUT_BAR_RANGES.ratio }, spark: true },
  { id: 'w3', metric: 'Freq Hz', secondary: null, channel: 'L', cols: 2, rows: 3, bar: null, spark: true },
  { id: 'w4', metric: 'RMS Volts', secondary: 'RMS dBV', channel: 'L', cols: 2, rows: 3, bar: null, spark: true },
]

/**
 * The IMD sweep's: the IMD figure and the level, with bars, and the gain. No THD+N or SINAD, a
 * two-tone record having no single fundamental for those to be read against (metrics.ts,
 * noiseFigureCaveat), and no peak, which a stored point does not hold (sweep/pointTiles.ts) — every
 * default tile on a sweep has a figure both while it runs and at the cursor afterwards.
 */
export const DEFAULT_IMD_SWEEP_READOUT_WIDGETS: readonly ReadoutWidget[] = [
  { id: 'w1', metric: 'IMD %', secondary: 'IMD dB', channel: 'L', cols: 5, rows: 3, bar: { ...READOUT_BAR_RANGES.ratio }, spark: true },
  { id: 'w2', metric: 'RMS Volts', secondary: 'RMS dBV', channel: 'L', cols: 5, rows: 3, bar: { ...READOUT_BAR_RANGES.level }, spark: true },
  { id: 'w3', metric: 'Gain dB', secondary: null, channel: 'L', cols: 2, rows: 3, bar: null, spark: true },
]

/**
 * The frequency response's: the level at the chart's cursor, with the frequency under it, and the
 * peak, both with bars, then the two −3 dB corners — what a reader looks for on a Bode plot.
 */
export const DEFAULT_RESPONSE_READOUT_WIDGETS: readonly ReadoutWidget[] = [
  { id: 'w1', metric: 'Level @ cursor dB', secondary: 'Cursor Hz', channel: 'L', cols: 4, rows: 3, bar: { ...READOUT_BAR_RANGES.gain } },
  { id: 'w2', metric: 'Peak dB', secondary: 'Peak at Hz', channel: 'L', cols: 4, rows: 3, bar: { ...READOUT_BAR_RANGES.gain } },
  { id: 'w3', metric: '−3 dB low Hz', secondary: null, channel: 'L', cols: 2, rows: 3, bar: null },
  { id: 'w4', metric: '−3 dB high Hz', secondary: null, channel: 'L', cols: 2, rows: 3, bar: null },
]

/**
 * The impedance screen's: the worst-case load and the peak, each with where it falls, then the curve
 * at the cursor and its phase — the chart card's chips and the Readings tab's first figures.
 */
export const DEFAULT_IMPEDANCE_READOUT_WIDGETS: readonly ReadoutWidget[] = [
  { id: 'w1', metric: 'Min |Z| Ω', secondary: 'Min at Hz', channel: 'L', cols: 3, rows: 3, bar: null },
  { id: 'w2', metric: 'Peak |Z| Ω', secondary: 'Peak at Hz', channel: 'L', cols: 3, rows: 3, bar: null },
  { id: 'w3', metric: '|Z| @ cursor Ω', secondary: 'Cursor Hz', channel: 'L', cols: 3, rows: 3, bar: null },
  { id: 'w4', metric: 'Phase @ cursor °', secondary: null, channel: 'L', cols: 3, rows: 3, bar: null },
]

/**
 * The potentiometer-tracking screen's: the error the pot is on now over ±3 dB, which is a gauge a
 * hand on the knob can watch, with the attenuation under it; then the verdict and the largest error
 * inside the tolerance, with where it falls.
 */
export const DEFAULT_POT_TRACKING_READOUT_WIDGETS: readonly ReadoutWidget[] = [
  { id: 'w1', metric: 'Error dB', secondary: 'Attenuation dB', channel: 'L', cols: 6, rows: 4, bar: { min: -3, max: 3 } },
  { id: 'w2', metric: 'Verdict', secondary: 'Followed down to dB', channel: 'L', cols: 3, rows: 4, bar: null },
  { id: 'w3', metric: 'Max error dB', secondary: 'Max error at dB', channel: 'L', cols: 3, rows: 4, bar: null },
]

/** The tiles a measurement kind opens on when nothing is stored for it. */
export function defaultReadoutWidgets(kind?: string | null): ReadoutWidget[] {
  const set =
    kind === 'PotTracking'
      ? DEFAULT_POT_TRACKING_READOUT_WIDGETS
      : kind === 'Impedance'
      ? DEFAULT_IMPEDANCE_READOUT_WIDGETS
      : kind === 'FrequencyResponse' || kind === 'SteppedResponse'
      ? DEFAULT_RESPONSE_READOUT_WIDGETS
      : kind === 'ImdVsAmplitude'
      ? DEFAULT_IMD_SWEEP_READOUT_WIDGETS
      : kind === 'ThdVsFrequency' || kind === 'ThdVsAmplitude'
        ? DEFAULT_THD_SWEEP_READOUT_WIDGETS
        : DEFAULT_READOUT_WIDGETS
  return set.map(cloneWidget)
}

function cloneWidget(w: ReadoutWidget): ReadoutWidget {
  return { ...w, bar: w.bar ? { ...w.bar } : null }
}

function clampInt(value: unknown, lo: number, hi: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback
  return Math.min(hi, Math.max(lo, n))
}

function isRange(value: unknown): value is ReadoutBarRange {
  if (typeof value !== 'object' || value === null) return false
  const { min, max } = value as Record<string, unknown>
  return typeof min === 'number' && typeof max === 'number' && Number.isFinite(min) && Number.isFinite(max) && min < max
}

/**
 * A stored list read against the readings this build knows. **Null means nothing was stored** and
 * the caller opens the defaults; an empty array is a bench that removed every tile, and stays
 * empty. A tile naming a reading this build does not have is dropped rather than drawn blank, a
 * secondary it does not have is dropped on its own, and every size is clamped into the grid.
 * Never throws.
 */
export function normaliseWidgets(stored: unknown, known: readonly string[]): ReadoutWidget[] | null {
  if (!Array.isArray(stored)) return null
  const knownSet = new Set(known)
  const seen = new Set<string>()
  const out: ReadoutWidget[] = []
  for (const raw of stored) {
    if (out.length >= READOUT_MAX_WIDGETS) break
    if (typeof raw !== 'object' || raw === null) continue
    const w = raw as Record<string, unknown>
    const id = typeof w.id === 'string' ? w.id.trim() : ''
    const metric = typeof w.metric === 'string' ? w.metric : ''
    if (id === '' || seen.has(id) || !knownSet.has(metric)) continue
    seen.add(id)
    const secondary = typeof w.secondary === 'string' && knownSet.has(w.secondary) && w.secondary !== metric ? w.secondary : null
    out.push({
      id,
      metric,
      secondary,
      channel: w.channel === 'R' ? 'R' : 'L',
      cols: clampInt(w.cols, READOUT_MIN_COLS, READOUT_GRID_COLUMNS, 3),
      rows: clampInt(w.rows, READOUT_MIN_ROWS, READOUT_MAX_ROWS, 2),
      bar: isRange(w.bar) ? { min: w.bar.min, max: w.bar.max } : null,
      ...(w.spark === true ? { spark: true } : {}),
      ...(Number.isInteger(w.x) && Number.isInteger(w.y) && (w.x as number) >= 0 && (w.y as number) >= 0
        ? { x: Math.min(w.x as number, READOUT_GRID_COLUMNS - 1), y: Math.min(w.y as number, READOUT_MAX_Y) }
        : {}),
    })
  }
  return out
}

/** An id not yet used in the list: `w` and the next free number. */
export function nextWidgetId(list: readonly ReadoutWidget[]): string {
  const used = new Set(list.map((w) => w.id))
  let n = list.length + 1
  while (used.has(`w${n}`)) n++
  return `w${n}`
}

/**
 * The reading a tile shows small under its figure when one is added: a percentage's decibel twin,
 * a voltage's dBV. Null where there is no obvious twin — the tile can still be given one by hand.
 */
export function suggestedSecondary(metric: string, known: readonly string[]): string | null {
  const twins: Record<string, string> = {
    'RMS Volts': 'RMS dBV',
    'Pk Vrms': 'Pk dBV',
    'Freq Hz': 'Note',
    'Level @ cursor dB': 'Cursor Hz',
    'Peak dB': 'Peak at Hz',
    'Min |Z| Ω': 'Min at Hz',
    'Peak |Z| Ω': 'Peak at Hz',
    '|Z| @ cursor Ω': 'Cursor Hz',
    'Error dB': 'Attenuation dB',
    'Max error dB': 'Max error at dB',
    'Max error anywhere dB': 'Max error anywhere at dB',
  }
  const candidate = twins[metric] ?? (metric.endsWith(' %') ? `${metric.slice(0, -2)} dB` : null)
  return candidate !== null && known.includes(candidate) ? candidate : null
}

/**
 * A tile added from "+ Add measurement": appended at the end, three columns by two rows, with its
 * decibel twin underneath where it has one and a bar where its reading can carry one (`barScale`,
 * the scale of the reading's bar as the live tile reports it, or null).
 */
export function addWidget(
  list: readonly ReadoutWidget[],
  metric: string,
  channel: ReadoutChannel,
  known: readonly string[],
  barScale: ReadoutBarScale | null,
): ReadoutWidget[] {
  if (list.length >= READOUT_MAX_WIDGETS || !known.includes(metric)) return list.slice()
  return [
    ...list,
    {
      id: nextWidgetId(list),
      metric,
      secondary: suggestedSecondary(metric, known),
      channel,
      cols: 3,
      rows: 2,
      bar: barScale ? { ...READOUT_BAR_RANGES[barScale] } : null,
    },
  ]
}

export function removeWidget(list: readonly ReadoutWidget[], id: string): ReadoutWidget[] {
  return list.filter((w) => w.id !== id)
}

/**
 * One tile changed from its ⚙ popover or its resize grip. The size is clamped into the grid and a
 * bar range that is not a range (min at or above max, or not a number) is refused — the tile keeps
 * the bar it had — rather than drawing a bar that can never fill.
 */
export function updateWidget(list: readonly ReadoutWidget[], id: string, patch: Partial<Omit<ReadoutWidget, 'id'>>): ReadoutWidget[] {
  return list.map((w) => {
    if (w.id !== id) return w
    const next: ReadoutWidget = { ...w, ...patch }
    next.cols = clampInt(next.cols, READOUT_MIN_COLS, READOUT_GRID_COLUMNS, w.cols)
    next.rows = clampInt(next.rows, READOUT_MIN_ROWS, READOUT_MAX_ROWS, w.rows)
    if (next.bar !== null && !isRange(next.bar)) next.bar = w.bar
    if (next.secondary === next.metric) next.secondary = null
    return next
  })
}

// ---- placement --------------------------------------------------------------------------------
//
// A tile has a place of its own, and a gap beside or above it is kept: the grid does not pack. Two
// rules hold it together. A tile that would overlap another pushes that one DOWN — never up, never
// sideways, so nothing a reader placed moves anywhere they would not look for it — and the push
// cascades. And a tile stored before places existed is laid out the way CSS grid's own flow laid it
// out, so the tab opens looking exactly as it did.

function overlaps(a: PlacedWidget, b: PlacedWidget): boolean {
  return a.x < b.x + b.cols && b.x < a.x + a.cols && a.y < b.y + b.rows && b.y < a.y + a.rows
}

/** The row below the last tile: how tall the grid is. */
export function gridBottom(list: readonly PlacedWidget[]): number {
  return list.reduce((bottom, w) => Math.max(bottom, w.y + w.rows), 0)
}

/** In reading order, top row first and left to right — the order the grid's children are drawn in. */
function readingOrder(list: PlacedWidget[]): PlacedWidget[] {
  return list.sort((a, b) => a.y - b.y || a.x - b.x)
}

/**
 * Every tile given a place. Where none has one — a stored list from before places, or a default set —
 * they are flowed in order the way the grid used to: left to right along a row, on to the next row
 * when one does not fit, never back into a gap behind. Where some have one, a tile without (just
 * added) takes the first free place, top row first. Overlaps are then settled by pushing down.
 */
export function placeWidgets(list: readonly ReadoutWidget[]): PlacedWidget[] {
  const fit = (w: ReadoutWidget) => Math.min(w.cols, READOUT_GRID_COLUMNS)
  const placed: PlacedWidget[] = []
  const unplaced: ReadoutWidget[] = []
  for (const w of list) {
    if (w.x !== undefined && w.y !== undefined) placed.push({ ...w, x: Math.min(w.x, READOUT_GRID_COLUMNS - fit(w)), y: w.y })
    else unplaced.push(w)
  }
  if (placed.length === 0) {
    let x = 0
    let y = 0
    for (const w of unplaced) {
      let next: PlacedWidget = { ...w, x, y }
      for (;;) {
        if (next.x + next.cols > READOUT_GRID_COLUMNS) next = { ...next, x: 0, y: next.y + 1 }
        else if (placed.some((p) => overlaps(p, next))) next = { ...next, x: next.x + 1 }
        else break
      }
      placed.push(next)
      x = next.x + next.cols
      y = next.y
    }
    return readingOrder(placed)
  }
  const settled = settle(placed, null)
  for (const w of unplaced) settled.push(firstFree(settled, w))
  return readingOrder(settled)
}

/** The first place a tile fits without touching another, top row first, then left to right. */
function firstFree(list: readonly PlacedWidget[], w: ReadoutWidget): PlacedWidget {
  for (let y = 0; ; y++) {
    for (let x = 0; x + w.cols <= READOUT_GRID_COLUMNS; x++) {
      const at: PlacedWidget = { ...w, x, y }
      if (!list.some((p) => overlaps(p, at))) return at
    }
  }
}

/**
 * Overlaps resolved by pushing down. The tile named `fixed` stays exactly where it is; every other is
 * taken in reading order and moved below whatever it overlaps among those already settled, which is
 * what makes a push cascade without anything ever moving up.
 */
function settle(list: readonly PlacedWidget[], fixed: string | null): PlacedWidget[] {
  const anchor = fixed === null ? undefined : list.find((w) => w.id === fixed)
  const settled: PlacedWidget[] = anchor ? [{ ...anchor }] : []
  const rest = list.filter((w) => w !== anchor).map((w) => ({ ...w }))
  for (const w of readingOrder(rest)) {
    for (let blocker = settled.find((s) => overlaps(s, w)); blocker; blocker = settled.find((s) => overlaps(s, w))) {
      w.y = blocker.y + blocker.rows
    }
    settled.push(w)
  }
  return readingOrder(settled)
}

/**
 * A tile put at a cell, as a drag or an arrow key does: clamped into the grid's width, and no lower
 * than the row under the last other tile, so it can start a row of its own below them all but not
 * land somewhere off the end with empty rows above it. Whatever it now overlaps is pushed down.
 */
export function moveWidgetTo(
  list: readonly PlacedWidget[],
  id: string,
  x: number,
  y: number,
  columns = READOUT_GRID_COLUMNS,
): PlacedWidget[] {
  const self = list.find((w) => w.id === id)
  if (!self) return list.slice()
  const others = list.filter((w) => w.id !== id)
  const nx = Math.max(0, Math.min(Math.round(x), columns - self.cols))
  const ny = Math.max(0, Math.min(Math.round(y), gridBottom(others)))
  return settle([...others, { ...self, x: nx, y: ny }], id)
}

/**
 * A tile given a new span (its corner dragged): it stays where it starts, is kept inside the grid's
 * width, and pushes down whatever it now covers.
 */
export function resizeWidgetTo(
  list: readonly PlacedWidget[],
  id: string,
  cols: number,
  rows: number,
  columns = READOUT_GRID_COLUMNS,
): PlacedWidget[] {
  const updated = updateWidget(list, id, { cols: Math.min(cols, columns), rows }) as PlacedWidget[]
  const self = updated.find((w) => w.id === id)
  if (!self) return updated
  return settle(
    updated.map((w) => (w.id === id ? { ...w, x: Math.max(0, Math.min(w.x, columns - w.cols)) } : w)),
    id,
  )
}

/** How many {@link READOUT_COL_PX} columns a width holds: at least two, at most the full grid. */
export function columnsFor(widthPx: number, gapPx: number): number {
  const fit = Math.floor((widthPx + gapPx) / (READOUT_COL_PX + gapPx))
  return Math.max(READOUT_MIN_COLS, Math.min(READOUT_GRID_COLUMNS, fit))
}

/**
 * The layout drawn in a grid of `columns`: the stored one, untouched, wherever it fits; otherwise
 * every tile flowed in reading order along the rows, each keeping its own size (no wider than the
 * grid), on to the next row when it does not fit and never back into a gap behind — so a narrowed
 * window drops tiles to the rows below rather than shrinking them. Nothing is written by this: the
 * stored layout comes back when the panel is wide again, unless a tile is moved while it is narrow,
 * which stores what is on screen.
 */
export function fitToColumns(list: readonly PlacedWidget[], columns: number): PlacedWidget[] {
  if (list.every((w) => w.x + w.cols <= columns)) return list.slice()
  const out: PlacedWidget[] = []
  let x = 0
  let y = 0
  for (const w of readingOrder(list.map((t) => ({ ...t })))) {
    let next: PlacedWidget = { ...w, cols: Math.min(w.cols, columns), x, y }
    for (;;) {
      if (next.x + next.cols > columns) next = { ...next, x: 0, y: next.y + 1 }
      else if (out.some((p) => overlaps(p, next))) next = { ...next, x: next.x + 1 }
      else break
    }
    out.push(next)
    x = next.x + next.cols
    y = next.y
  }
  return out
}

/**
 * The cell a dragged tile lands on: where its top-left corner is, the grip's offset inside the tile
 * taken off the pointer, rounded to the nearest cell. Pixels in, cells out.
 */
export function cellForDrag(
  pointerX: number,
  pointerY: number,
  grabX: number,
  grabY: number,
  colPx: number,
  rowPx: number,
): { x: number; y: number } {
  return {
    x: colPx > 0 ? Math.round((pointerX - grabX) / colPx) : 0,
    y: rowPx > 0 ? Math.round((pointerY - grabY) / rowPx) : 0,
  }
}

/**
 * The span a resize grip lands on: the start span plus however many whole columns and rows the
 * pointer has moved, rounded to the nearest, then clamped. `colPx` is one column's width
 * including its share of the gap, `rowPx` likewise.
 */
export function spanAfterResize(
  start: { cols: number; rows: number },
  dxPx: number,
  dyPx: number,
  colPx: number,
  rowPx: number,
): { cols: number; rows: number } {
  const dCols = colPx > 0 ? Math.round(dxPx / colPx) : 0
  const dRows = rowPx > 0 ? Math.round(dyPx / rowPx) : 0
  return {
    cols: clampInt(start.cols + dCols, READOUT_MIN_COLS, READOUT_GRID_COLUMNS, start.cols),
    rows: clampInt(start.rows + dRows, READOUT_MIN_ROWS, READOUT_MAX_ROWS, start.rows),
  }
}

/**
 * A formatted reading split into its figure and its unit, for the big type: "0.00085 %" is
 * "0.00085" and "%", "12.34 mW (8Ω)" is "12.34" and "mW (8Ω)". Text with no leading number — a
 * dash, "n/a", a note name — is the whole figure with no unit.
 */
export function readoutParts(text: string): { figure: string; unit: string } {
  // A leading < or > (a bandwidth corner the curve never reached) stays with the number it qualifies.
  const match = /^((?:[<>]\s)?[−+-]?\d[\d.,]*)\s+(.+)$/.exec(text.trim())
  return match ? { figure: match[1], unit: match[2] } : { figure: text, unit: '' }
}

/** How full a bar is, 0 to 1, clamped: a reading off either end of its range pins to that end. */
export function barFraction(value: number, range: ReadoutBarRange): number {
  if (!Number.isFinite(value) || !(range.max > range.min)) return 0
  return Math.min(1, Math.max(0, (value - range.min) / (range.max - range.min)))
}

/** Five evenly spaced tick values across a range, both ends included. */
export function barTicks(range: ReadoutBarRange, count = 5): number[] {
  const n = Math.max(2, count)
  return Array.from({ length: n }, (_, i) => range.min + ((range.max - range.min) * i) / (n - 1))
}

/** A tick's label: whole numbers as they are, with a sign on the positive ones of a range that crosses zero. */
export function formatBarTick(value: number, range: ReadoutBarRange): string {
  const rounded = Math.abs(value) >= 10 ? Math.round(value) : Math.round(value * 10) / 10
  const text = rounded === 0 ? '0' : String(rounded).replace('-', '−')
  return range.min < 0 && range.max > 0 && rounded > 0 ? `+${text}` : text
}
