import type { WowFlutterChannel, WowFlutterLine } from '../api/client'
import { formatHz, formatPercent } from './readings'

/**
 * The arithmetic behind the wow and flutter Measurements tab's four cards and its line spectrum
 * (WowFlutterMeasurementsPanel.vue, design of 2026-12-16). Nothing in a `.vue` is testable here, so
 * every decision the picture makes lives in this file: which scale the bars share, how the wow and
 * flutter RMS split, where the speed error sits on its gauge, where a line is drawn and when it is
 * flagged. The figures themselves are `readings.ts`'s -- this file only places them.
 */

/** Wow is the slow band, below this rate, Hz; flutter is everything faster. The standards' split. */
export const WOW_FLUTTER_SPLIT_HZ = 6

/** The bar scale every % figure shares, so they compare by eye. It grows on a 1-2-5 ladder only when a figure needs it. */
const BAR_SCALES = [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100]

/** The smallest shared scale, %, that holds every figure; the default 0.2 % where nothing is larger. */
export function barScalePercent(values: readonly (number | null | undefined)[]): number {
  let largest = 0
  for (const v of values) if (v != null && Number.isFinite(v)) largest = Math.max(largest, Math.abs(v))
  return BAR_SCALES.find((s) => largest <= s) ?? BAR_SCALES[BAR_SCALES.length - 1]
}

/** How full a bar is, 0..1; an absent figure is an empty bar, never a full one. */
export function barFraction(value: number | null | undefined, scalePercent: number): number {
  if (value == null || !Number.isFinite(value) || scalePercent <= 0) return 0
  return Math.min(1, Math.max(0, Math.abs(value) / scalePercent))
}

export interface WowFlutterSplit {
  /** Each one's share of the two RMS values added, whole percent; they add to 100. */
  wowShare: number
  flutterShare: number
  /** Which dominates: within five points of even is neither. */
  verdict: 'wow' | 'flutter' | 'even'
  text: string
}

/**
 * Wow against flutter as a share of the two RMS values (not of their squares: the design reads the
 * two figures on the card, and a reader checks the split against those). Null when either is absent,
 * or both are zero -- a perfect loopback has nothing to split, and 50 : 50 would claim a measurement.
 */
export function wowFlutterSplit(wowRms: number | null | undefined, flutterRms: number | null | undefined): WowFlutterSplit | null {
  if (wowRms == null || flutterRms == null || !Number.isFinite(wowRms) || !Number.isFinite(flutterRms)) return null
  const total = wowRms + flutterRms
  if (!(total > 0)) return null
  const wowShare = Math.round((wowRms / total) * 100)
  const flutterShare = 100 - wowShare
  const verdict = wowShare >= 55 ? 'wow' : flutterShare >= 55 ? 'flutter' : 'even'
  const lead =
    verdict === 'wow'
      ? 'Slow speed variation dominates'
      : verdict === 'flutter'
        ? 'Fast speed variation dominates'
        : 'Slow and fast speed variation are about equal'
  return { wowShare, flutterShare, verdict, text: `${lead} (${wowShare} : ${flutterShare} of the two RMS values)` }
}

/** The speed gauge's half-range, %: the standards' ±1 %. A faster or slower deck pins the marker at the end. */
export const SPEED_GAUGE_PERCENT = 1

export interface SpeedReading {
  /** -1..1: where the marker sits on the gauge, pinned at the ends. */
  position: number
  direction: 'fast' | 'slow' | 'on-speed' | 'unknown'
  /** "runs fast: 3159.69 Hz for 3150.00 Hz" */
  text: string
}

/**
 * The speed error in words. A figure that rounds to 0.000 on screen is "on speed", never "runs fast"
 * beside a +0.000: the words follow what the number says.
 */
export function speedReading(speedErrorPercent: number | null | undefined, meanHz: number | null | undefined, carrierHz: number | null | undefined): SpeedReading {
  if (speedErrorPercent == null || !Number.isFinite(speedErrorPercent)) return { position: 0, direction: 'unknown', text: 'No tone to read the speed from.' }
  const position = Math.max(-1, Math.min(1, speedErrorPercent / SPEED_GAUGE_PERCENT))
  const direction = Math.abs(speedErrorPercent) < 0.0005 ? 'on-speed' : speedErrorPercent > 0 ? 'fast' : 'slow'
  const hz = meanHz != null && carrierHz != null && Number.isFinite(meanHz) && Number.isFinite(carrierHz) ? ` ${formatHz(meanHz)} for ${formatHz(carrierHz)}` : ''
  const lead = direction === 'on-speed' ? 'on speed' : direction === 'fast' ? 'runs fast' : 'runs slow'
  return { position, direction, text: hz ? `${lead}:${hz}` : lead }
}

/** A line's period, 1 / f: "2.16 s", "104 ms", "9.5 ms". */
export function formatPeriod(freqHz: number): string {
  if (!(freqHz > 0) || !Number.isFinite(freqHz)) return '—'
  const s = 1 / freqHz
  if (s >= 1) return `${s >= 10 ? s.toFixed(1) : s.toFixed(2)} s`
  const ms = s * 1000
  return `${ms >= 10 ? ms.toFixed(0) : ms.toFixed(1)} ms`
}

/** The band a line sits in, which colours it: wow below 6 Hz, flutter from there up. */
export function lineBand(freqHz: number): 'wow' | 'flutter' {
  return freqHz < WOW_FLUTTER_SPLIT_HZ ? 'wow' : 'flutter'
}

/** A line the spectrum cannot place: its frequency is under the resolution, so it is one bin wide at best. */
export function belowResolution(line: WowFlutterLine, resolutionHz: number): boolean {
  return resolutionHz > 0 && line.frequencyHz < resolutionHz
}

/** Run lengths a note may suggest, s -- round figures a reader sets in the Duration box. */
const DURATIONS_S = [10, 15, 20, 30, 60, 120, 300, 600]

/**
 * The caution under the lines, or null where none is flagged: which lines lie below the resolution,
 * how often the lowest one's period fits in what was analysed, and the shortest round run that would
 * hold five of its periods once the 3.5 s the run leaves out (settle and tail) is added.
 */
export function resolutionNote(lines: readonly WowFlutterLine[], resolutionHz: number, analysedSeconds: number): string | null {
  const flagged = lines.filter((l) => belowResolution(l, resolutionHz)).sort((a, b) => a.frequencyHz - b.frequencyHz)
  if (flagged.length === 0) return null
  const lowest = flagged[0]
  const names = flagged.map((l) => formatHz(l.frequencyHz))
  const subject = names.length === 1 ? `${names[0]} lies` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} lie`
  const fits = analysedSeconds * lowest.frequencyHz
  const fit = fits < 2 ? 'barely once' : `about ${fits.toFixed(1)} times`
  const need = 5 / lowest.frequencyHz + 3.5
  const run = DURATIONS_S.find((d) => d >= need)
  const advice = run == null ? 'A much longer run would resolve it.' : `A longer run (≥ ${run} s) would resolve it.`
  const own = names.length === 1 ? 'its' : 'the lowest one’s'
  return `${subject} below the ${resolutionHz.toFixed(2)} Hz resolution and ${own} ${formatPeriod(lowest.frequencyHz)} period fits ${fit} in the ${analysedSeconds.toFixed(1)} s analysed — read ${names.length === 1 ? 'its frequency and level' : 'their frequencies and levels'} as rough. ${advice}`
}

/** The lines' chart: a log frequency axis, a linear deviation axis, in the SVG's own units. */
export interface LineChartGeometry {
  xMinHz: number
  xMaxHz: number
  yTopPercent: number
  yStepPercent: number
  /** The plot box inside the SVG. */
  left: number
  right: number
  top: number
  bottom: number
}

const Y_STEPS = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10]

/** The axes for a set of lines: 0.1 to 100 Hz (200 where a line is beyond), the top on a 1-2-5 step with at most four. */
export function lineChartGeometry(lines: readonly WowFlutterLine[], box: { left: number; right: number; top: number; bottom: number }): LineChartGeometry {
  const farthest = lines.reduce((m, l) => Math.max(m, l.frequencyHz), 0)
  const largest = lines.reduce((m, l) => Math.max(m, l.percent), 0)
  const target = largest * 1.12
  const yStepPercent = Y_STEPS.find((s) => Math.ceil(target / s - 1e-9) <= 4) ?? Y_STEPS[Y_STEPS.length - 1]
  const yTopPercent = Math.max(1, Math.ceil(target / yStepPercent - 1e-9)) * yStepPercent
  return { xMinHz: 0.1, xMaxHz: farthest > 100 ? 200 : 100, yTopPercent, yStepPercent, ...box }
}

/** x of a frequency, SVG units; clamped into the plot so a line outside the axis sits at its edge. */
export function lineX(g: LineChartGeometry, freqHz: number): number {
  const f = Math.min(g.xMaxHz, Math.max(g.xMinHz, freqHz))
  return g.left + ((Math.log10(f) - Math.log10(g.xMinHz)) / (Math.log10(g.xMaxHz) - Math.log10(g.xMinHz))) * (g.right - g.left)
}

/** y of a deviation, SVG units. */
export function lineY(g: LineChartGeometry, percent: number): number {
  const v = Math.min(g.yTopPercent, Math.max(0, percent))
  return g.bottom - (v / g.yTopPercent) * (g.bottom - g.top)
}

/** The decades the x axis labels: 0.1, 1, 10, 100 (and 200 where the axis reaches it is not a decade, so not labelled). */
export function lineXTicks(g: LineChartGeometry): number[] {
  return [0.1, 1, 10, 100].filter((t) => t >= g.xMinHz && t <= g.xMaxHz)
}

export function lineYTicks(g: LineChartGeometry): number[] {
  const n = Math.round(g.yTopPercent / g.yStepPercent)
  return Array.from({ length: n + 1 }, (_, i) => i * g.yStepPercent)
}

/** A y tick's label, with as many decimals as its step needs: 0.05 -> "0.05", 0.5 -> "0.5", 2 -> "2". */
export function formatYTick(percent: number, stepPercent: number): string {
  const decimals = stepPercent >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(stepPercent) - 1e-9))
  return percent.toFixed(decimals)
}

/** What the dropouts pill says: green for none, amber with a count. */
export function dropoutsLabel(count: number): { text: string; clean: boolean } {
  return count === 0 ? { text: '0 dropouts', clean: true } : { text: `${count} dropout${count === 1 ? '' : 's'}`, clean: false }
}

/** The cards' figures for one input, each already written: the panel only places them. */
export interface WowFlutterCards {
  scalePercent: number
  weighted: { headline: string; headlineBar: number; rms: string; rmsBar: number; peak: string; peakBar: number }
  unweighted: { peak: string; peakBar: number; rms: string; rmsBar: number }
  split: WowFlutterSplit | null
  wow: string
  flutter: string
  speed: SpeedReading & { value: string }
  drift: string
}

export function wowFlutterCards(channel: WowFlutterChannel, carrierHz: number | null): WowFlutterCards {
  const r = channel.readings
  const scale = barScalePercent([r.weighted2SigmaPercent, r.weightedRmsPercent, r.weightedPeakPercent, r.unweightedPeakPercent, r.unweightedRmsPercent])
  return {
    scalePercent: scale,
    weighted: {
      headline: formatPercent(r.weighted2SigmaPercent),
      headlineBar: barFraction(r.weighted2SigmaPercent, scale),
      rms: formatPercent(r.weightedRmsPercent),
      rmsBar: barFraction(r.weightedRmsPercent, scale),
      peak: formatPercent(r.weightedPeakPercent),
      peakBar: barFraction(r.weightedPeakPercent, scale),
    },
    unweighted: {
      peak: formatPercent(r.unweightedPeakPercent),
      peakBar: barFraction(r.unweightedPeakPercent, scale),
      rms: formatPercent(r.unweightedRmsPercent),
      rmsBar: barFraction(r.unweightedRmsPercent, scale),
    },
    split: wowFlutterSplit(r.wowRmsPercent, r.flutterRmsPercent),
    wow: formatPercent(r.wowRmsPercent),
    flutter: formatPercent(r.flutterRmsPercent),
    speed: { ...speedReading(r.speedErrorPercent, r.meanFrequencyHz, carrierHz), value: formatPercent(r.speedErrorPercent, true) },
    drift: formatPercent(r.driftPercent),
  }
}
