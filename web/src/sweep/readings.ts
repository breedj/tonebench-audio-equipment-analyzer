import type { ThdMethodName, ThdSweepPoint } from '../api/client'
import { sinadDb, sweepDistortionDb, sweepTraceLabel, sweepTraceValue, type SweepTraceFamily, type SweepTraceKey } from './points'
import { dbvToVolt, formatSweepX, sweepXLabel, sweepXValue, type SweepXAxis } from './xAxis'
import type { SweepTraceColorKey } from './traceColors'

/**
 * The sweep chart's metrics table as pure functions: the columns, one row per point, and the
 * formatting of every cell. ThdSweepChart reads these for the table under its cursor and the
 * report's sweep chapter reads them for every point, so a figure on paper is the figure on screen —
 * nothing in a .vue file is testable, which is why the arithmetic lives here and not there.
 */

/**
 * The display panel's Unit choice. `sinad` is an axis rather than a unit for every trace: the chart
 * draws SINAD alone, in positive dB, and the table -- which has a SINAD column in every unit --
 * writes the distortion columns in percent under it. `linearity` is the same kind of axis: the gain's
 * deviation from its own reference alone (sweep/linearity.ts), offered on the THD-vs-amplitude
 * screen only, with the table again in percent.
 */
export type SweepUnit = 'percent' | 'db' | 'sinad' | 'linearity'

/**
 * A distortion/noise percentage as the metrics pane's active unit wants it — through the same
 * sweepDistortionDb the chart plots with, `gainDb` and all, so a row's number is the number the
 * corresponding trace actually sits at on screen. Pass the point's own `gainDb`; it is required
 * rather than defaulted, because a silently-omitted gain is a row that reads 20-odd dB away from
 * the trace it describes with nothing to say so. Unlike the chart's toY (which returns null for a
 * non-positive value to draw a gap), this reports a real reading: a point whose figure is 0 is
 * "0%", not a hole in the table.
 */
export function formatDistortion(percent: number, unit: SweepUnit, gainDb: number): string {
  // The SINAD and linearity axes draw no distortion trace, so the columns fall back to the plain ratio.
  if (unit === 'sinad' || unit === 'linearity') return formatDistortion(percent, 'percent', gainDb)
  if (!Number.isFinite(percent)) return '—'
  // A zero has no decibel figure. percentToDb clamps it to EPSILON to keep the chart's arithmetic
  // finite, which printed about -313 dB plus the gain -- a number, and a wildly wrong one -- where
  // the percent view prints "0%".
  if (unit === 'db' && !(percent > 0)) return '—'
  if (unit === 'db') {
    const db = sweepDistortionDb(percent, gainDb)
    return Number.isFinite(db) ? `${db.toFixed(2)} dB` : '—'
  }
  if (!(percent > 0)) return '0%'
  const decimals = percent >= 1 ? 2 : Math.min(6, Math.max(0, Math.ceil(-Math.log10(percent)) + 1))
  return `${percent.toFixed(decimals)}%`
}

/** Magnitude is a gain in dB on both unit modes — the chart's TRACES say why it has no percent form. */
export function formatMagnitude(gainDb: number): string {
  return Number.isFinite(gainDb) ? `${gainDb.toFixed(2)} dB` : '—'
}

/**
 * `100 mV (-20.00 dBV)` — the level the generator actually played this point at.
 *
 * Both forms, because neither alone answers the question: the Level field may have been typed in
 * either unit, and under an output-referred Level mode it was typed in neither — the runner solved
 * for this figure and nothing else on the chart states it. Volts first, since that is the quantity
 * a DUT's input is specified in; the dBV in brackets is what every other level readout in the app
 * is written in.
 */
export function formatGenerator(generatorDbv: number): string {
  if (!Number.isFinite(generatorDbv)) return '—'
  return `${formatSweepX(dbvToVolt(generatorDbv), 'inputVolt')} (${generatorDbv.toFixed(2)} dBV)`
}

/**
 * Whether the metrics table carries a Generator column at all. Omitted on an `inputVolt` sweep,
 * whose x axis already *is* the generator level — the column would restate the first one.
 */
export function showsGeneratorColumn(xAxis: SweepXAxis): boolean {
  return xAxis !== 'inputVolt'
}

/**
 * The load a sweep's Power figures were computed against, off its as-run `params_json`; 8 Ω when it
 * does not say. A stored run's point carries its power already worked out against *its* load, so
 * the label beside it has to name that load and not whatever the live panel holds now -- the cursor
 * readout named the live one on every history row, which a 4 Ω run read against an 8 Ω label.
 */
export function sweepLoadOhmsFromParams(paramsJson: string | null | undefined): number {
  if (!paramsJson) return 8
  let params: { loadOhms?: unknown } | null = null
  try {
    params = JSON.parse(paramsJson) as { loadOhms?: unknown }
  } catch {
    return 8
  }
  return typeof params?.loadOhms === 'number' && params.loadOhms > 0 ? params.loadOhms : 8
}

/** "1 mW (8 Ω)" — the load a sweep's Power figure was computed against, named beside it so the number cannot be read against another. */
export function formatPower(watt: number, loadOhms: number): string {
  if (!Number.isFinite(watt)) return '—'
  const mw = watt * 1000
  const value = mw >= 100 ? mw.toFixed(0) : mw >= 10 ? mw.toFixed(1) : mw.toFixed(2)
  return `${value} mW (${loadOhms} Ω)`
}

/**
 * One column of the metrics table: its header, and which line of the *screen's* readout it is
 * written on. Paper has one line (see {@link sweepMetricColumns}); the chart column has not, which
 * is what `readoutLine` is for.
 */
interface MetricColumnSpec {
  label: string
  /** 0 = what was played and what came back; 1 = the distortion orders. See {@link sweepReadoutLines}. */
  readoutLine: 0 | 1
  /** The trace this column is a reading of, whose line colour its header takes -- null for none. */
  color: SweepTraceColorKey | null
}

/**
 * The metrics table's columns, in order, for one run's method — with the line each is written on
 * when the screen breaks them in two.
 *
 * <p>One list rather than a label carried alongside every value: the header is written once per
 * block and the rows underneath it are bare values, so the two only line up if they come from the
 * same order — see sweepMetricRow, which returns exactly this many strings. Per run rather than one
 * global list because a frequency-normalized run reads nTHD/nD2… while a conventional one overlaid
 * on it reads THD/D2…, and the header is the only place that difference is stated; the IMD family
 * renames the total and the orders the same way.</p>
 */
function sweepMetricColumnSpecs(
  method: ThdMethodName,
  family: SweepTraceFamily,
  xAxis: SweepXAxis,
  highestImdOrder: number,
): MetricColumnSpec[] {
  const t = (key: SweepTraceKey) => sweepTraceLabel(key, method, family)
  const level = (label: string, color: SweepTraceColorKey | null = null): MetricColumnSpec => ({ label, readoutLine: 0, color })
  const order = (label: string, color: SweepTraceColorKey): MetricColumnSpec => ({ label, readoutLine: 1, color })
  if (family === 'imd') {
    return [
      level(sweepXLabel(xAxis)),
      ...(showsGeneratorColumn(xAxis) ? [level('Generator')] : []),
      order(t('thd'), 'thd'), level('Magnitude', 'magnitude'),
      order(t('d2'), 'd2'), order(t('d3'), 'd3'), order(t('d4'), 'd4'), order(t('d5'), 'd5'),
      // Every order past IM5 is drawn as the one IM6+ trace, so each takes its colour.
      ...imdHighOrderLabels(highestImdOrder).map((label) => order(label, 'd6plus')),
      level('Power'), level('Noise floor', 'noise'),
      level('Low tone'), level('High tone'), level('Pair RMS'),
    ]
  }
  return [
    level(sweepXLabel(xAxis)),
    ...(showsGeneratorColumn(xAxis) ? [level('Generator')] : []),
    order(t('thd'), 'thd'), level('Magnitude', 'magnitude'),
    order(t('d2'), 'd2'), order(t('d3'), 'd3'), order(t('d4'), 'd4'), order(t('d5'), 'd5'), order(t('d6plus'), 'd6plus'),
    level('Power'), level('Noise floor', 'noise'),
    level('THD+N', 'thdn'), level('SNR', 'snr'), level('SINAD', 'sinad'),
  ]
}

/**
 * The IMD columns past IM5: one per order measured when the run's Max order is above 5 -- what
 * `OrderPercent` always carried and nothing showed -- and the folded IM6+ otherwise, which there is
 * a dash, no order above 5 having been asked for. The chart keeps IM6+ as one trace either way:
 * twelve traces on one chart are unreadable, twelve cells in a row are not.
 */
function imdHighOrderLabels(highestImdOrder: number): string[] {
  if (highestImdOrder <= 5) return ['IM6+']
  return Array.from({ length: highestImdOrder - 5 }, (_, i) => `IM${i + 6}`)
}

/**
 * The highest IMD order any of these points measured, and never below 5 -- what decides whether a
 * run's table carries IM6..IMn or the folded IM6+. Taken from the points rather than the run's
 * settings, so a stored run reads the orders it actually holds.
 */
export function imdHighestOrder(points: readonly (ThdSweepPoint | null | undefined)[]): number {
  let highest = 5
  for (const point of points) {
    const measured = point?.imd?.orderPercent.length ?? 0
    if (measured > 0) highest = Math.max(highest, measured + 1)
  }
  return highest
}

/** A measured tone or pair level in dBV, or the table's dash. */
function formatDbv(dbv: number | undefined): string {
  return dbv !== undefined && Number.isFinite(dbv) ? `${dbv.toFixed(2)} dBV` : '—'
}

/**
 * The metrics table's columns, in order, for one run's method — the flat list, which is the order
 * {@link sweepMetricRow} returns its values in and the order the report's table prints.
 */
export function sweepMetricColumns(method: ThdMethodName, family: SweepTraceFamily, xAxis: SweepXAxis, highestImdOrder = 5): string[] {
  return sweepMetricColumnSpecs(method, family, xAxis, highestImdOrder).map((c) => c.label)
}

/**
 * Which trace each of those columns reads, in the same order -- the screen's readout colours a header
 * with its line's colour, the legend chips' swatches, so THD, D2 … read as the lines they are. Null
 * for a column that is no trace (the x value, the generator, the power, the tone levels).
 */
export function sweepMetricColumnColors(
  method: ThdMethodName,
  family: SweepTraceFamily,
  xAxis: SweepXAxis,
  highestImdOrder = 5,
): (SweepTraceColorKey | null)[] {
  return sweepMetricColumnSpecs(method, family, xAxis, highestImdOrder).map((c) => c.color)
}

/**
 * How the *screen's* readout breaks those columns into two lines, as indices into
 * {@link sweepMetricColumns} / {@link sweepMetricRow}.
 *
 * <p>Fourteen columns do not fit the chart column: even at 11 px with no forced nowrap the readout
 * wants 652 px, and the column is 533 px at a 1440 px window and 373 px at 1280 — so it scrolled
 * sideways, and the last readings sat behind a scrollbar nobody looks for (reported 2026-10-17,
 * after a first attempt that only narrowed it). Two lines is what Joost asked for, and this is
 * where the split is decided rather than in the template, so the header and the values can only
 * ever be split the same way.</p>
 *
 * <p>The split is by <b>meaning</b>, not by halving the list: line 0 is the level the point was
 * played and measured at and the noise around it, line 1 is the distortion orders, which belong
 * together and are the narrowest columns there are. Indices rather than labels because the values
 * have to follow their own column, and `sweepMetricRow` is positional.</p>
 *
 * <p>Nothing here reaches the report: paper has room for one line, and
 * {@link sweepMetricColumns} is unchanged for it.</p>
 */
export function sweepReadoutLines(method: ThdMethodName, family: SweepTraceFamily, xAxis: SweepXAxis, highestImdOrder = 5): number[][] {
  const specs = sweepMetricColumnSpecs(method, family, xAxis, highestImdOrder)
  return [0, 1].map((line) =>
    specs.reduce<number[]>((out, spec, i) => (spec.readoutLine === line ? [...out, i] : out), []),
  )
}

/** One point's row of values for the metrics table, in sweepMetricColumns order, under its run's method. */
export function sweepMetricRow(
  point: ThdSweepPoint,
  method: ThdMethodName,
  xAxis: SweepXAxis,
  unit: SweepUnit,
  loadOhms: number,
  family: SweepTraceFamily = 'thd',
  highestImdOrder = 5,
): string[] {
  const v = (key: SweepTraceKey) => sweepTraceValue(point, key, method)
  const d = (key: SweepTraceKey) => formatDistortion(v(key), unit, point.gainDb)
  if (family === 'imd') {
    // Orders past 5 off the point's own list; an order this run did not measure is a dash, as an
    // absent IM4 or IM5 already is.
    const highOrders =
      highestImdOrder <= 5
        ? [d('d6plus')]
        : Array.from({ length: highestImdOrder - 5 }, (_, i) =>
            formatDistortion(point.imd?.orderPercent[i + 4] ?? Number.NaN, unit, point.gainDb),
          )
    return [
      formatSweepX(sweepXValue(point, xAxis), xAxis),
      ...(showsGeneratorColumn(xAxis) ? [formatGenerator(point.generatorDbv)] : []),
      d('thd'),
      formatMagnitude(point.gainDb),
      d('d2'),
      d('d3'),
      d('d4'),
      d('d5'),
      ...highOrders,
      formatPower(point.powerWatt, loadOhms),
      d('noise'),
      formatDbv(point.imd?.toneLowDbv),
      formatDbv(point.imd?.toneHighDbv),
      formatDbv(point.imd?.combinedRmsDbv),
    ]
  }
  return [
    formatSweepX(sweepXValue(point, xAxis), xAxis),
    ...(showsGeneratorColumn(xAxis) ? [formatGenerator(point.generatorDbv)] : []),
    d('thd'),
    formatMagnitude(point.gainDb),
    d('d2'),
    d('d3'),
    d('d4'),
    d('d5'),
    d('d6plus'),
    formatPower(point.powerWatt, loadOhms),
    d('noise'),
    // SNR prints as the plain figure it is stored as, not through formatDistortion: a table has
    // room to be unambiguous, where the chart has to share one axis with the distortion traces and
    // draws the noise instead (sweepTraceValue). THD+N follows the unit toggle like every other
    // distortion column.
    d('thdn'),
    formatSnr(point.snrDb),
    formatSnr(sinadDb(point.thdNPercent)),
  ]
}

/** An SNR or a SINAD as it is quoted: counting upward, in dB, whatever unit the distortion columns are in. */
function formatSnr(snrDb: number): string {
  return Number.isFinite(snrDb) ? `${snrDb.toFixed(2)} dB` : '—'
}

/** Where the total distortion (THD or IMD) of one channel's sweep is largest and smallest. */
export interface SweepSummary {
  /** Points on the channel, whatever their figures. */
  points: number
  /** `gainDb` rides along because the dB form of a figure is that point's own (see formatDistortion). */
  worst: { x: number; percent: number; gainDb: number }
  best: { x: number; percent: number; gainDb: number }
}

/**
 * The worst and best total distortion over one channel's points, and where on the x axis each
 * sits. Points whose figure is NaN — a normalized order without its reference, the top of an
 * extended grid — are skipped, and a channel with nothing readable is null rather than a summary of
 * nothing. `points` counts every point on the channel, including the skipped ones, since that is
 * what the sweep measured.
 */
export function sweepSummary(points: readonly ThdSweepPoint[], method: ThdMethodName, xAxis: SweepXAxis): SweepSummary | null {
  let worst: { x: number; percent: number; gainDb: number } | null = null
  let best: { x: number; percent: number; gainDb: number } | null = null
  for (const point of points) {
    const percent = sweepTraceValue(point, 'thd', method)
    if (!Number.isFinite(percent)) continue
    // Worst and best are decided on the percentage — the distortion ratio — under either unit.
    // The dB form is a presentation of that same point, so it carries the point's gain with it
    // rather than being ranked after the compensation, which would rank the DUT's response too.
    const x = sweepXValue(point, xAxis)
    if (!worst || percent > worst.percent) worst = { x, percent, gainDb: point.gainDb }
    if (!best || percent < best.percent) best = { x, percent, gainDb: point.gainDb }
  }
  return worst && best ? { points: points.length, worst, best } : null
}
