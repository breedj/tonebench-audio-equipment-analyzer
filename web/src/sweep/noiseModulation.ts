import type { ThdSweepPoint } from '../api/client'
import { isSuspect } from './suspect'

/**
 * Noise modulation off a THD-vs-amplitude sweep: how far the noise in any one-third-octave band
 * moves as the tone's level changes.
 *
 * <p>Every amplitude-sweep point carries its band levels with the tone and every harmonic cut out
 * (Tonebench.Dsp.ThirdOctaveNoise), so a DUT's ordinary distortion is not in them. What is left
 * should not depend on the level. Where it does — an undithered converter, a crossover region, a
 * compander pumping its floor — the band's spread across the levels is the noise modulation, and
 * the largest spread is the figure.</p>
 *
 * <p><b>A spread is only a finding if it is bigger than the scatter.</b> A band read from a few bins
 * scatters by decibels from record to record with nothing modulating it at all, and a third-octave
 * at 25 Hz holds six bins at 1.46 Hz. So each band carries the range noise alone would cover across
 * this many levels (`scatterDb`), and only a spread above it counts.</p>
 *
 * <p><b>One input range.</b> The analyzer's own floor steps about 6 dB with its input range, and the
 * sweep ranges up as the level rises. Points on different ranges are not compared: the reading uses
 * the range most of the points were captured on and says how many it left out. A run for this
 * reading wants the range held (Ranging Manual) on the one that suits the top level.</p>
 */

/** The 31 IEC base-ten centres, 1000 · 10^(n/10) for n = −17 … 13 — Tonebench.Dsp.ThirdOctaveNoise.CentresHz. */
export const THIRD_OCTAVE_CENTRES_HZ: readonly number[] = Array.from({ length: 31 }, (_, i) => 1000 * 10 ** ((i - 17) / 10))

/**
 * The chance a band with nothing modulating it is reported anyway. The allowance a band's spread
 * must clear is the range noise alone reaches with this probability across that many levels.
 */
export const FALSE_FINDING_PROBABILITY = 0.003

/**
 * One reading's standard deviation in dB. A band's power is the mean of K independent squared
 * magnitudes, K being its bins over the window's ENBW (neighbouring bins are correlated) times the
 * averages; that mean is gamma-distributed, and the standard deviation of its logarithm is
 * √ψ′(K), the trigamma function — which for a narrow band is well above the large-K 1/√K. At
 * K = 4 it is 2.3 dB against 2.2; the low bands at 1.46 Hz bins hold only a handful of bins.
 */
export function bandSigmaDb(bins: number, enbwBins: number, averages: number): number {
  const k = Math.max(0.5, (bins / Math.max(1, enbwBins)) * Math.max(1, averages))
  return (10 / Math.LN10) * Math.sqrt(trigamma(k))
}

/**
 * How many standard deviations of one reading the range across `levels` readings reaches by
 * chance with probability {@link FALSE_FINDING_PROBABILITY}: twice the deviation t for which
 * levels · P(|z| > t) equals it. A bound rather than the exact range quantile, and on the cautious
 * side: a finding has to be clear of it.
 */
export function rangeAllowanceSigmas(levels: number): number {
  const target = FALSE_FINDING_PROBABILITY / Math.max(1, levels)
  let lo = 0
  let hi = 12
  for (let i = 0; i < 60; i++) {
    const t = (lo + hi) / 2
    if (erfc(t / Math.SQRT2) > target) lo = t
    else hi = t
  }
  return 2 * hi
}

/** ψ′(x): the recurrence up to x ≥ 6, then the asymptotic series. */
function trigamma(x: number): number {
  let sum = 0
  while (x < 6) {
    sum += 1 / (x * x)
    x += 1
  }
  const x2 = 1 / (x * x)
  return sum + 1 / x + x2 / 2 + (1 / x) * x2 * (1 / 6 - x2 * (1 / 30 - x2 * (1 / 42 - x2 / 30)))
}

/** The complementary error function, Numerical Recipes' erfcc (fractional error under 1.2e-7). */
function erfc(x: number): number {
  const z = Math.abs(x)
  const t = 1 / (1 + 0.5 * z)
  const r =
    t *
    Math.exp(
      -z * z - 1.26551223 +
        t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 +
        t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    )
  return x >= 0 ? r : 2 - r
}

export interface NoiseModulationBand {
  centreHz: number
  /** The quietest and loudest the band read across the levels compared. */
  minDbv: number
  maxDbv: number
  spreadDb: number
  /** The range noise alone would show across these levels; a spread at or below it is not a finding. */
  scatterDb: number
  /** The output levels (fundamental dBV) at which the band read its lowest and its highest. */
  atMinLevelDbv: number
  atMaxLevelDbv: number
}

export type NoiseModulationReading =
  | {
      kind: 'bands'
      bands: NoiseModulationBand[]
      /** The band with the largest spread above its scatter, or null when every spread is within it. */
      headline: NoiseModulationBand | null
      /** The smallest and the largest allowance among the bands, for the "no modulation" line. */
      bestScatterDb: number
      worstScatterDb: number
      /** How many levels were compared, the input range they share, and how many were left out. */
      levels: number
      inputRangeDbv: number | null
      leftOutOtherRange: number
      leftOutSuspect: number
    }
  /** Fewer than two levels with noise bands: nothing to compare. */
  | { kind: 'tooFew'; levels: number }

/** The noise-modulation reading of one channel's points, with `averages` per point. */
export function noiseModulation(points: readonly ThdSweepPoint[], channel: number, averages: number): NoiseModulationReading {
  const withBands = points.filter((p) => p.channel === channel && p.noiseBands)
  const clean = withBands.filter((p) => !isSuspect(p))
  const leftOutSuspect = withBands.length - clean.length

  // The range most points were captured on; a point with no range recorded joins any group.
  const counts = new Map<number, number>()
  for (const p of clean) if (p.inputRangeDbv != null) counts.set(p.inputRangeDbv, (counts.get(p.inputRangeDbv) ?? 0) + 1)
  let range: number | null = null
  let best = 0
  for (const [r, c] of counts) {
    if (c > best || (c === best && range !== null && r < range)) {
      range = r
      best = c
    }
  }
  const compared = clean.filter((p) => range === null || p.inputRangeDbv == null || p.inputRangeDbv === range)
  const leftOutOtherRange = clean.length - compared.length
  if (compared.length < 2) return { kind: 'tooFew', levels: compared.length }

  const bands: NoiseModulationBand[] = []
  for (let b = 0; b < THIRD_OCTAVE_CENTRES_HZ.length; b++) {
    let min = Number.POSITIVE_INFINITY
    let max = Number.NEGATIVE_INFINITY
    let atMin = 0
    let atMax = 0
    let minBins = Number.POSITIVE_INFINITY
    let seen = 0
    let enbw = 1.5
    for (const p of compared) {
      const level = p.noiseBands!.dbv[b]
      if (level == null) continue
      seen++
      enbw = p.noiseBands!.enbwBins
      minBins = Math.min(minBins, p.noiseBands!.bins[b])
      if (level < min) {
        min = level
        atMin = p.fundamentalDbv
      }
      if (level > max) {
        max = level
        atMax = p.fundamentalDbv
      }
    }
    // A band must have been read at every compared level, or its spread compares unlike sets.
    if (seen < compared.length || seen < 2) continue
    const sigma = bandSigmaDb(minBins, enbw, averages)
    bands.push({
      centreHz: THIRD_OCTAVE_CENTRES_HZ[b],
      minDbv: min,
      maxDbv: max,
      spreadDb: max - min,
      scatterDb: rangeAllowanceSigmas(seen) * sigma,
      atMinLevelDbv: atMin,
      atMaxLevelDbv: atMax,
    })
  }

  let headline: NoiseModulationBand | null = null
  for (const band of bands) {
    if (band.spreadDb <= band.scatterDb) continue
    if (!headline || band.spreadDb > headline.spreadDb) headline = band
  }
  const worstScatterDb = bands.reduce((m, b) => Math.max(m, b.scatterDb), 0)
  const bestScatterDb = bands.reduce((m, b) => Math.min(m, b.scatterDb), Number.POSITIVE_INFINITY)

  return {
    kind: 'bands',
    bands,
    headline,
    bestScatterDb: Number.isFinite(bestScatterDb) ? bestScatterDb : 0,
    worstScatterDb,
    levels: compared.length,
    inputRangeDbv: range,
    leftOutOtherRange,
    leftOutSuspect,
  }
}

/** A band centre the way third-octave tables print them: 20, 25, 31.5 … 1k, 1.25k … 20k. */
export function formatBandHz(centreHz: number): string {
  const nominal = [1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8]
  const decade = 10 ** Math.floor(Math.log10(centreHz) + 1e-9)
  const mantissa = centreHz / decade
  const nearest = nominal.reduce((a, b) => (Math.abs(b - mantissa) < Math.abs(a - mantissa) ? b : a))
  const hz = nearest * decade
  if (hz >= 1000) return `${Number((hz / 1000).toPrecision(3))}k`
  return `${Number(hz.toPrecision(3))}`
}

/** The headline sentence, or why there is none. */
export function noiseModulationSummary(reading: NoiseModulationReading): string {
  if (reading.kind === 'tooFew')
    return reading.levels === 0
      ? 'No noise bands yet: run a THD vs amplitude sweep. Each level’s noise is read per one-third octave.'
      : 'Only one level to compare. The sweep needs at least two levels on the same input range.'
  if (!reading.headline)
    return `No noise modulation above the scatter: every band stayed within what noise alone would show across ${reading.levels} levels (${reading.bestScatterDb.toFixed(1)} dB in the widest band, ${reading.worstScatterDb.toFixed(1)} dB in the narrowest).`
  const h = reading.headline
  return `Noise modulation ${h.spreadDb.toFixed(1)} dB, in the ${formatBandHz(h.centreHz)} Hz band, across ${reading.levels} levels.`
}

/** What was left out of the comparison, or an empty string. */
export function noiseModulationLeftOut(reading: NoiseModulationReading): string {
  if (reading.kind !== 'bands') return ''
  const parts: string[] = []
  if (reading.leftOutOtherRange > 0)
    parts.push(
      `${reading.leftOutOtherRange} ${reading.leftOutOtherRange === 1 ? 'level was' : 'levels were'} on another input range and ${reading.leftOutOtherRange === 1 ? 'is' : 'are'} left out — the analyzer's own floor moves with the range. Set Ranging to Manual for this reading.`,
    )
  if (reading.leftOutSuspect > 0)
    parts.push(`${reading.leftOutSuspect} flagged ${reading.leftOutSuspect === 1 ? 'level is' : 'levels are'} left out.`)
  return parts.join(' ')
}

/** The averages per point a sweep's params say it ran with, or 1 — the cautious answer, the widest scatter — where they do not. */
export function averagesFromParams(paramsJson: string | null | undefined): number {
  try {
    const parsed = paramsJson ? (JSON.parse(paramsJson) as { averageCount?: unknown }) : null
    return typeof parsed?.averageCount === 'number' && parsed.averageCount >= 1 ? parsed.averageCount : 1
  } catch {
    return 1
  }
}
