import type { DutType } from './component'
import { modelTable, type ModelColumn, type ModelKind, type ModelRow } from './modelTable'
import {
  hzCell,
  readingsTable,
  sameAsEarlier,
  type ReadingsRow,
  type ReadingsSubject,
  type SparklineFrame,
  type SparklinePoint,
} from './readingsTable'

/**
 * The impedance Readings panel as one card per measurement — design "A · One card per measurement"
 * of 2026-12-08 (Joost), which replaced "B · Compact table" of 2026-12-06.
 *
 * <p>The compact table put the sweep figures, the equivalent circuit and — in a second frame below
 * it — the device model in rows, so one measurement's readings were spread over two tables and
 * fourteen columns. A card keeps everything about one curve in one place: <b>Over the sweep</b> on
 * the left, with a |Z| sparkline large enough to carry its own axis; <b>At the frequency</b> on the
 * right, with the equivalent circuit drawn; and, when a Device under test is chosen, that curve's
 * <b>model</b> underneath both. Asked for as "combines the Measurement and Model panels in one
 * collapsible panel per reading".</p>
 *
 * <p>The first card opens and the rest start collapsed to their header, which says when a card is
 * identical to an earlier one — the design's point being that three equal rows are not read three
 * times. Identical means <b>every</b> figure on the card, the model's included, so a card that
 * differs only in its model is not called a copy.</p>
 *
 * <p>The numbers are still {@link readingsTable} and {@link modelTable}, so nothing here can make the
 * panel and the report disagree about a curve. What this module adds is the grouping, and the two
 * pieces of the larger sparkline that need arithmetic: the decade labels on its axis and where the
 * min and peak labels go. Pure and tested, nothing in a `.vue` being reachable under vitest.</p>
 */

export interface ReadingsCard {
  id: string
  name: string
  run: number
  /** The sweep figures and the equivalent circuit: one row of {@link readingsTable}. */
  readings: ReadingsRow
  /** The device model's row for this curve, or null when no Device under test is chosen. */
  model: ModelRow | null
  /** The name of the earliest card this one repeats in every figure, or null when it differs. */
  sameAs: string | null
}

export interface ReadingsCards {
  cards: ReadingsCard[]
  /** "R + L", "R + C" or "R + jX" — kept for the report and for anything that wants one name for all rows. */
  circuit: string | null
  /** The model's columns, the same for every card; empty without a Device under test. */
  modelColumns: ModelColumn[]
  modelKind: ModelKind | null
  /** "Inductor model", or null. */
  modelTitle: string | null
  /** What the model's circuit drawing shows, for its aria-label. */
  modelCircuit: string | null
  /** The model bar's axis, shared by every card so two bars can be compared by eye. */
  bandWidth: number
  bandTicks: number[]
}

/** Every card, one per subject in the order given — the live measurement first, as the chart draws it. */
export function readingsCards(subjects: readonly ReadingsSubject[], cursorHz: number, dutType: DutType): ReadingsCards {
  const table = readingsTable(subjects, cursorHz)
  const model = modelTable(subjects, dutType)
  const modelRows = new Map((model?.rows ?? []).map((r) => [r.id, r]))

  const cards = table.rows.map((row) => ({
    id: row.id,
    name: row.name,
    run: row.run,
    readings: row,
    model: modelRows.get(row.id) ?? null,
  }))

  const twins = sameAsEarlier(
    cards.map((c) => ({
      name: c.name,
      cells: { readings: c.readings.cells, model: c.model ? { cells: c.model.cells, band: c.model.band } : null },
    })),
  )

  return {
    cards: cards.map((c, i) => ({ ...c, sameAs: twins[i] })),
    circuit: table.circuit,
    modelColumns: model ? model.columns.filter((c) => !c.band) : [],
    modelKind: model?.kind ?? null,
    modelTitle: model?.title ?? null,
    modelCircuit: model?.circuit ?? null,
    bandWidth: model?.bandWidth ?? 0,
    bandTicks: model?.bandTicks ?? [],
  }
}

/**
 * Whether a card is open: what the user last chose for it, else open for the first card only.
 *
 * <p>Keyed by the card's id rather than its position, so checking another history item — which can
 * put a new card above the others — does not open or close the ones already on screen.</p>
 */
export function isCardOpen(chosen: ReadonlyMap<string, boolean>, id: string, index: number): boolean {
  return chosen.get(id) ?? index === 0
}

// ---------------------------------------------------------------------------
// The sweep sparkline's furniture
// ---------------------------------------------------------------------------

export interface AxisLabel {
  x: number
  label: string
  anchor: 'start' | 'middle' | 'end'
}

/** A frequency as a short axis label: 10, 100, 1k, 10k, 1M. */
export function axisHzLabel(hz: number): string {
  const trim = (v: number) => String(Number(v.toPrecision(3)))
  if (hz >= 1e6) return `${trim(hz / 1e6)}M`
  if (hz >= 1e3) return `${trim(hz / 1e3)}k`
  return trim(hz)
}

function xOf(frame: SparklineFrame, hz: number): number {
  const t = Math.log10(hz / frame.fromHz) / Math.log10(frame.toHz / frame.fromHz)
  return frame.pad + t * (frame.width - 2 * frame.pad)
}

/** A label near an edge is anchored to it rather than centred, so it is not cut in half by the box. */
function anchorFor(x: number, width: number): AxisLabel['anchor'] {
  if (x < 12) return 'start'
  if (x > width - 12) return 'end'
  return 'middle'
}

/**
 * The frequency axis under the sweep sparkline: one label per decade inside the frame. A sweep that
 * spans less than two decades has too few for an axis to say anything, so its two ends are labelled
 * instead.
 */
export function sweepAxisLabels(frame: SparklineFrame): AxisLabel[] {
  const first = Math.ceil(Math.log10(frame.fromHz) - 1e-9)
  const last = Math.floor(Math.log10(frame.toHz) + 1e-9)
  const freqs: number[] = []
  for (let k = first; k <= last; k++) freqs.push(10 ** k)
  const chosen = freqs.length >= 2 ? freqs : [frame.fromHz, frame.toHz]
  return chosen.map((hz) => {
    const x = xOf(frame, hz)
    return { x, label: axisHzLabel(hz), anchor: anchorFor(x, frame.width) }
  })
}

export interface MarkerLabel {
  x: number
  y: number
  text: string
  anchor: 'start' | 'middle' | 'end'
}

/** IBM Plex Mono at 10 px is 6 px a character; a label is placed by its width, which no attribute gives. */
const CHAR_WIDTH = 6
const LABEL_GAP = 7
/** A label's baseline sits this far below its top. */
const LABEL_ASCENT = 8

function placeOne(point: SparklinePoint, text: string, frame: SparklineFrame, below: boolean): MarkerLabel & { left: number; right: number; top: number } {
  const width = text.length * CHAR_WIDTH
  const centred = point.x - width / 2
  // Centred on the marker, then pushed back inside the box.
  const left = Math.min(Math.max(centred, 0), frame.width - width)
  if (Math.abs(left - centred) > 0.5) {
    // Near an edge the push slides the label under its own marker, so it goes beside it instead,
    // on the side with room -- the design's own "peak 1 MHz", set just left of the dot.
    const beside = point.x > frame.width / 2 ? point.x - LABEL_GAP - width : point.x + LABEL_GAP
    const y = Math.min(Math.max(point.y + 3.5, LABEL_ASCENT), frame.height)
    return { x: beside, y, text, anchor: 'start', left: beside, right: beside + width, top: y - LABEL_ASCENT }
  }
  const fitsAbove = point.y - LABEL_GAP - LABEL_ASCENT >= 0
  const under = below || !fitsAbove
  const y = under ? point.y + LABEL_GAP + LABEL_ASCENT : point.y - LABEL_GAP
  return { x: left, y, text, anchor: 'start', left, right: left + width, top: y - LABEL_ASCENT }
}

/**
 * Where the "min 354.8 Hz" and "peak 1.000 MHz" labels go: above their markers where there is room,
 * below where there is not, beside a marker too near either end of the box to centre a label on, and the peak's moved to the other side of its marker
 * if the two would overlap — which they do on a flat curve, where min and peak are at one height.
 */
export function markerLabels(
  line: { min: SparklinePoint | null; peak: SparklinePoint | null },
  minHz: number | null,
  peakHz: number | null,
  frame: SparklineFrame,
): { min: MarkerLabel | null; peak: MarkerLabel | null } {
  const hzText = (hz: number) => {
    const c = hzCell(hz)
    return `${c.value} ${c.unit}`
  }
  const min = line.min && minHz !== null ? placeOne(line.min, `min ${hzText(minHz)}`, frame, false) : null
  let peak = line.peak && peakHz !== null ? placeOne(line.peak, `peak ${hzText(peakHz)}`, frame, false) : null

  if (min && peak && line.peak) {
    const overlap = min.left < peak.right && peak.left < min.right && Math.abs(min.top - peak.top) < LABEL_ASCENT + 2
    if (overlap) peak = placeOne(line.peak, peak.text, frame, min.y < line.peak.y)
  }

  const strip = (l: (MarkerLabel & { left: number }) | null): MarkerLabel | null => (l ? { x: l.x, y: l.y, text: l.text, anchor: l.anchor } : null)
  return { min: strip(min), peak: strip(peak) }
}
