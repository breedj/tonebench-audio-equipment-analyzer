/**
 * What a calculator *is*, as data.
 *
 * <p><b>Why a spec rather than thirty-six forms.</b> The house idiom is a small `.vue` body beside
 * tested `.ts` arithmetic, and for the filter dialog's three bodies that is right — a uPlot chart, a
 * draggable equaliser and a file picker are three genuinely different interfaces. The calculators are
 * not: they are <em>one</em> interface thirty-six times, a handful of captioned number boxes over a
 * handful of read-only results. Written as markup thirty-six times that is thirty-six chances for a
 * caption to drift, a `shrink-0` to be forgotten or the min/step audit to fire.</p>
 *
 * <p><b>And the test environment settles it.</b> `vitest.config.ts` is `environment: 'node'`, so
 * nothing in a `.vue` is reachable by a test. A field list in markup means its bounds, its defaults,
 * its units and its formatting are all unreachable; the same list as data means one loop in
 * `catalogue.test.ts` audits every calculator at once. Three calculators genuinely want markup a
 * field list cannot describe, and those carry a `body` of their own — see `catalogue.ts`.</p>
 *
 * <p><b>Blank is `NaN`, never `0` or `null`.</b> The relation calculators ("fill in any two") need a
 * box that is genuinely empty, and an empty `v-model.number` box yields `''` which `Number()` reads
 * as 0 — a legal resistance. Every reader here tests `Number.isFinite`.</p>
 */
import { formatDb, formatHz } from '../response/format'
import { formatCapacitance, formatInductance, formatOhms } from '../impedance/equivalent'
import { formatVrms } from '../metrics'
import { formatSiValue } from '../scope/math'
import type { MeasurementKindTone } from '../measurements/kinds'
import type { Relation } from './solve/relation'

/**
 * How a result is written.
 *
 * <p>Every one of these dispatches to a formatter the app already has, and this list deliberately
 * adds none: a reading written one way on a calculator and another way on a panel is two spellings
 * of one convention. `si` is the general case — four significant figures under the largest SI prefix
 * the figure still reads as one of — and it is what a watt, a volt, a second or a turn uses.</p>
 */
export type CalcFormat =
  | 'si'
  | 'hz'
  | 'db'
  | 'ohms'
  | 'vrms'
  | 'henries'
  | 'farads'
  | 'percent'
  | 'fixed1'
  | 'fixed2'
  | 'fixed3'
  | 'fixed4'
  | 'int'

export interface CalcFieldOption {
  value: number
  label: string
  /**
   * A figure beside the name, where the option's own number is what the choice is made on — a
   * window's equivalent noise bandwidth, say. Drawn only by the `tiles` control, which is the one
   * that has room for it.
   */
  badge?: string
}

/**
 * One unit a number box can be read and typed in, where a quantity is written more than one way --
 * a voltage as V, mV or dBV (2026-12-21).
 *
 * <p><b>The box's value is always held in the field's own `unit`</b>, which is also the first entry
 * of `units`; these two convert for display and typing only. That is what keeps a unit change from
 * being an edit: it moves no figure and touches no box, so it cannot change which boxes a relation
 * calculator treats as the knowns, and every solver, figure and result goes on reading one unit.</p>
 */
export interface CalcFieldUnit {
  label: string
  /** The figure in this unit, from the field's own unit. NaN where it has none (0 V in dBV). */
  fromBase(value: number): number
  /** The figure in the field's own unit, from this one. */
  toBase(value: number): number
}

/**
 * Where a field's chosen unit is kept: beside its figure in the calculator's values, under a key no
 * field can have, so the hand-over to a pop-out carries it with no second record. Absent is the
 * first unit.
 */
export function unitKey(fieldId: string): string {
  return `${fieldId}.unit`
}

/** The unit a field is shown in now, as an index into its `units`. 0 for a field without them. */
export function fieldUnitIndex(field: CalcField, values: Readonly<Record<string, number>>): number {
  const count = field.units?.length ?? 0
  const picked = Math.round(values[unitKey(field.id)] ?? 0)
  return picked >= 0 && picked < count ? picked : 0
}

/**
 * What a number box shows, from the figure it holds in its own unit.
 *
 * <p>A solved figure is rounded to four significant figures, as it always was. A typed one is shown
 * as typed in the field's own unit; in another unit it went through a conversion and back, so it is
 * rounded to twelve -- enough to give 9.03 back as 9.03 rather than 9.030000000000001, and far past
 * anything a bench types.</p>
 */
export function boxText(field: CalcField, unitIndex: number, value: number, solved: boolean): string {
  if (!Number.isFinite(value)) return ''
  const unit = field.units?.[unitIndex]
  const shown = unit && unitIndex > 0 ? unit.fromBase(value) : value
  if (!Number.isFinite(shown)) return ''
  if (solved) return String(roundToPrecision(shown))
  return String(unitIndex > 0 ? roundToPrecision(shown, 12) : shown)
}

/** A typed figure, in the unit the box is shown in, brought back to the field's own unit. */
export function typedToBase(field: CalcField, unitIndex: number, typed: number): number {
  const unit = field.units?.[unitIndex]
  return unit && unitIndex > 0 && Number.isFinite(typed) ? unit.toBase(typed) : typed
}

/** One press that fills a number box with a figure worth knowing. */
export interface CalcFieldPreset {
  label: string
  value: number
  help?: string
}

/**
 * How a field is drawn, where the default would not do.
 *
 * <p>Absent is the default and covers every field but three: a number box, or — for a short
 * list of short labels — a segmented track, or a dropdown. The two named here are for lists
 * the default cannot serve.</p>
 *
 * <p><b>stepper</b>: two buttons walking the option list, for a ladder whose steps mean something
 * (each FFT size is twice the one before, and so is the time it costs). A dropdown of nine offers
 * them as nine unrelated choices and costs a press, a scan and a second press for a step the
 * reader almost always wants to take one at a time.</p>
 *
 * <p><b>tiles</b>: a row of pressable tiles, for a list whose entries carry a figure and a shape.
 * Seven windows in a dropdown hide the one number the choice turns on — the bandwidth —
 * behind a press; as tiles all seven are on screen with their shapes beside them. Takes the full
 * width of the grid, a tile row needing the room.</p>
 */
export type CalcControl = 'stepper' | 'tiles'

/** One box the reader types into. */
export interface CalcField {
  /** Carries its unit, per the Style rule: `loadOhms`, never `load`. */
  id: string
  /** The caption, without its unit. */
  label: string
  /**
   * The badge before the caption — the letter this quantity is written as in the formulas: `I`,
   * `Vk`, `f₀`, `Δt`. Short by construction, since it sits in a 22px square.
   *
   * <p>It is the one thing that ties a box to the arithmetic. A card reading "Load current" beside a
   * formula pill reading `Vpp = I / (f · C)` leaves the reader to work out which box is `I`; a card
   * reading `I` Load current does not.</p>
   */
  symbol?: string
  /**
   * The hue this <em>quantity</em> is drawn in, everywhere it appears.
   *
   * <p><b>Per quantity, never per calculator</b>, which is the whole of the scheme: the symbol
   * badge, the tint a solved box takes, the dot beside each result the quantity produces and (once
   * the figures are drawn) the marks in the figure all read this one tone. So on the supply-smoothing
   * card the load current is orange in its badge and the ripple it produces is violet in its dot and
   * on its arrow, and a reader can follow one quantity through the card by colour alone.</p>
   *
   * <p>It is deliberately not the section's own tone. A section tone groups the <em>tiles</em> in the
   * launcher; inside one calculator every box would then be the same colour, which says nothing.</p>
   */
  tone?: MeasurementKindTone
  /** Written in the caption's parentheses — 'Hz', 'Ω', 'V', '°C'. */
  unit?: string
  default: number
  step?: number | 'any'
  /**
   * The floor, kept here and clamped on `@change` — **never written as a `min` attribute**. HTML
   * anchors a number input's step grid on `min`, so `min="2" step="1000"` offers 2, 1002, 2002; and
   * `numberField.test.ts` walks every `.vue` and fails on a literal `min` that is not a multiple of
   * its literal step. One rule in the renderer rather than arithmetic in markup.
   */
  min?: number
  /** The ceiling. An attribute is safe here, being no part of the step base. */
  max?: number
  /** The label's `title=`. */
  help?: string
  /** Present for a choice rather than a number: rendered as a `<select>`, frozen, so `v-once`. */
  options?: readonly CalcFieldOption[]
  /** How the choice is drawn, where a track or a dropdown will not do. Needs `options`. */
  control?: CalcControl
  /**
   * What the two step buttons say, for a `stepper`. Defaults to a minus and a plus.
   *
   * <p>Spelled out where the step is a ratio rather than a difference: the FFT ladder's buttons
   * read ÷2 and ×2, which says what the press does without the caption under it.</p>
   */
  stepLabels?: readonly [string, string]
  /**
   * A line under the control, where what the control <em>does</em> wants a word — not what the
   * quantity means, which is `help` and belongs on the label.
   */
  note?: string
  /**
   * Figures worth one press, under a number box.
   *
   * <p>For a quantity with a handful of textbook values and a continuum between them: a crest
   * factor is √2 for a sine, 1 for a square and √3 for a triangle, and ten or more for
   * programme material — so the three are chips and the box stays typable. The chip matching
   * the current figure is lit, which is `ExternalGainPopover`'s own rule for its probe presets and
   * for its reason: what this setting most needs is to be <em>visible</em>.</p>
   */
  presets?: readonly CalcFieldPreset[]
  /** True for a relation calculator's boxes: an empty one means "solve for this". */
  blankable?: boolean
  /**
   * The units the box can be shown in, the field's own `unit` first: a dropdown where the unit is
   * written. See `CalcFieldUnit`. A field with these carries no `min` or `max`, which would be in
   * one unit and read in another -- `catalogue.test.ts` holds that.
   */
  units?: readonly CalcFieldUnit[]
  /**
   * Whether the box is drawn, for a field that only some settings of another field use — the third
   * digit of a five-band resistor (2026-12-21). Absent is always. A hidden field keeps its value, so
   * switching back finds it where it was; `evaluate` must not read it while it is hidden.
   */
  shownWhen?: (values: CalcValues) => boolean
}

/** One figure the calculator answers. */
export interface CalcResult {
  id: string
  /**
   * The row's name. A function where the name depends on what was asked.
   *
   * <p>One row needs it and the reason generalises: the resistors card answers "what would these be
   * wired the other way", and <em>which</em> way that is follows the mode. A static label there is
   * right in one mode and a lie in the other — it would name series while showing the parallel
   * figure, or name series while duplicating the primary answer. The precedent is the sweep rail,
   * whose section title is the swept quantity's.</p>
   *
   * <p>Resolve it through `resultLabel`, never by calling it at a call site: that is the one place
   * that knows a plain string is also legal.</p>
   */
  label: string | ((values: CalcValues) => string)
  unit?: string
  format?: CalcFormat
  /**
   * The dot beside this row, in the hue of the quantity it is.
   *
   * <p>Shares `CalcField.tone`'s scheme and its reason: a result dot matching a box's badge says
   * "this answer is that quantity" without a word. Absent reads as `slate`, which is what a figure
   * belonging to no particular quantity should be.</p>
   */
  tone?: MeasurementKindTone
  /** At most one per calculator, drawn larger — the figure the calculator exists to produce. */
  primary?: boolean
  help?: string
  /** Whether the row is drawn — see `CalcField.shownWhen`. Absent is always. */
  shownWhen?: (values: CalcValues) => boolean
}

export type CalcValues = Readonly<Record<string, number>>

/** A result that cannot be computed is `null` and prints as `n/a` — never `NaN`, never 0. */
export type CalcOutputs = Record<string, number | string | null>

/**
 * What a calculator is doing, for the panel under it.
 *
 * <p><b>Required rather than optional</b>, so a calculator added later cannot quietly ship without
 * one: an unexplained formula is exactly the thing a reader cannot check, and a dialog where some
 * cards explain themselves and others do not reads as unfinished rather than as varied.</p>
 *
 * <p>Formulas are plain strings in a mono face, not markup and not backticks — backticks are
 * rendered as code spans by six import dialogs and nowhere else, so here they would appear
 * literally. Unicode is fine and preferred: the figures read better as 20·log₁₀(V) than as
 * 20*log10(V).</p>
 */
export interface CalcExplanation {
  /** One line each, in the order a reader works through them. */
  formulas: readonly string[]
  /** What the formulas mean, and what they assume. A sentence or three. */
  text: string
  /**
   * Where the numbers come from, when a reader could reasonably want to check them — a standard, a
   * measurement on this bench, a constant that is a convention rather than a fact.
   */
  source?: string
}

export interface CalculatorSpec {
  fields: readonly CalcField[]
  results: readonly CalcResult[]
  explain: CalcExplanation
  /**
   * Present for an "any k of N" calculator — Ohm's law, a dB ratio, a turns ratio.
   *
   * <p>The form then solves it and writes the answers back into the boxes rather than into a results
   * list, because that is what the calculator <em>is</em>: four boxes of which any two are the
   * question. Every quantity key must be the id of a `blankable` field, which `catalogue.test.ts`
   * audits — a quantity with no box is a value the reader cannot supply, and a box with no quantity
   * is one that is silently ignored.</p>
   *
   * <p>`evaluate` still runs, over the <em>solved</em> values, so a relation calculator can carry
   * extra results beside its boxes. Most return nothing.</p>
   */
  relation?: Relation<string>
  evaluate(values: CalcValues): CalcOutputs
  /** An amber line: the answer stands, and wants a caveat beside it. */
  note?(values: CalcValues): string | null
  /** A red line: these inputs have no answer at all, and nothing is drawn. */
  refusal?(values: CalcValues): string | null
}

/** Every field at its default — what a calculator opens holding. */
export function defaultValues(spec: CalculatorSpec): Record<string, number> {
  const values: Record<string, number> = {}
  for (const field of spec.fields) values[field.id] = field.default
  return values
}

/**
 * A typed figure brought inside its field's own bounds.
 *
 * <p>Non-finite passes through untouched, which is what lets a blankable box stay blank: the renderer
 * calls this on `@change`, and a box being retyped is briefly empty.</p>
 */
export function clampFieldValue(field: CalcField, value: number): number {
  if (!Number.isFinite(value)) return value
  const floor = field.min ?? Number.NEGATIVE_INFINITY
  const ceiling = field.max ?? Number.POSITIVE_INFINITY
  return Math.min(ceiling, Math.max(floor, value))
}

const NOT_APPLICABLE = 'n/a'

/**
 * A result as the dialog and a report both write it.
 *
 * <p>A string output is already written — the nearest standard resistor, a note name, a wiring
 * description — so it passes through with no unit appended; it is the `text` escape the spec's
 * `CalcOutputs` allows. A `null` is the app's own "absent rather than wrong".</p>
 */
export function formatCalcResult(value: number | string | null, result: CalcResult): string {
  if (value === null) return NOT_APPLICABLE
  if (typeof value === 'string') return value
  return formatCalcValue(value, result.format ?? 'si', result.unit ?? '')
}

/**
 * What a row is called, for the one reader that draws it.
 *
 * <p>`CalcValues` rather than the outputs, deliberately: a label follows what was <em>asked</em>,
 * and a label that followed an answer would change as the answer did.</p>
 */
export function resultLabel(result: CalcResult, values: CalcValues): string {
  return typeof result.label === 'string' ? result.label : result.label(values)
}

/**
 * One number, written the way a result of that format is written.
 *
 * <p>Split out of `formatCalcResult` for the figures, which print the same quantities their answers
 * do — a figure's own `21.28 V` and the Ripple answer's must be one function, or the picture and
 * the table beside it come to disagree about the figure they are both of.</p>
 */
export function formatCalcValue(value: number, format: CalcFormat, unit = ''): string {
  if (!Number.isFinite(value)) return NOT_APPLICABLE

  const withUnit = (written: string) => (unit ? `${written} ${unit}` : written)

  switch (format) {
    case 'si':
      return formatSiValue(value, unit)
    case 'hz':
      return formatHz(value)
    case 'db':
      return formatDb(value)
    case 'ohms':
      return formatOhms(value)
    case 'vrms':
      return formatVrms(value)
    case 'henries':
      return formatInductance(value)
    case 'farads':
      return formatCapacitance(value)
    case 'percent':
      return `${formatPercent(value)} %`
    case 'fixed1':
      return withUnit(value.toFixed(1))
    case 'fixed2':
      return withUnit(value.toFixed(2))
    case 'fixed3':
      return withUnit(value.toFixed(3))
    case 'fixed4':
      return withUnit(value.toFixed(4))
    case 'int':
      return withUnit(Math.round(value).toString())
  }
}

/**
 * A percentage over the whole range distortion figures live in: 0.00008 % is a clean loopback and
 * 48 % is a square wave's own harmonic content, so a fixed number of decimals cannot serve both.
 */
function formatPercent(percent: number): string {
  const magnitude = Math.abs(percent)
  if (magnitude === 0) return '0'
  if (magnitude >= 10) return percent.toFixed(2)
  if (magnitude >= 1) return percent.toFixed(3)
  if (magnitude >= 0.01) return percent.toFixed(4)
  return percent.toPrecision(3)
}

/** Four significant figures, rounded — what a box shows so a typed value comes back unchanged. */
export function roundToPrecision(value: number, sigFigs = 4): number {
  if (!Number.isFinite(value) || value === 0) return value
  return Number(value.toPrecision(sigFigs))
}
