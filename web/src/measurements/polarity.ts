import type { ImpulseTraceJson } from '../api/client'

/**
 * The polarity check: does the DUT pass a positive-going edge as positive-going? Read off the sign
 * of the impulse response's largest excursion, which is the DUT's answer to exactly that question
 * — an inverting stage returns one negative spike where a non-inverting one returns a positive
 * spike, whatever its gain, delay or band. One module, so the chart card, the Measurement tab and
 * the report cannot read one impulse two ways.
 *
 * <p><b>Why "Unclear" exists.</b> A DUT whose impulse is a ring rather than a spike — a resonant
 * band-pass, a loudspeaker's tweeter on its own, a steep filter with a long ring — has excursions of
 * both signs that are close in size, and which one is largest then depends on the gate, the noise
 * and the sample grid. Quoting a sign there would be a coin toss presented as a measurement, so the
 * reading says so instead. The margin is {@link POLARITY_UNCLEAR_RATIO}: the opposite-sign
 * excursion must be smaller than that fraction of the main one.</p>
 *
 * <p>The trace's columns are min/max pairs, which keep both extremes of every column exactly, so the
 * reading is the full-resolution impulse's and the same for a live run and a stored one.</p>
 */

/** Above this ratio of the opposite-sign excursion to the main one, the sign is not quoted. */
export const POLARITY_UNCLEAR_RATIO = 0.7

export type PolarityVerdict = 'normal' | 'inverted' | 'unclear'

export interface ImpulsePolarity {
  verdict: PolarityVerdict
  /** The largest positive excursion, ≥ 0, in the trace's own unit. */
  positive: number
  /** The largest negative excursion as a magnitude, ≥ 0. */
  negative: number
  /** The smaller of the two over the larger: 0 for a clean spike, 1 for a symmetric ring. */
  ratio: number
}

/** The polarity of an impulse, or null where there is no impulse or it is all zero. */
export function impulsePolarity(trace: Pick<ImpulseTraceJson, 'minVolts' | 'maxVolts'> | null | undefined): ImpulsePolarity | null {
  if (!trace) return null
  let positive = 0
  let negative = 0
  for (const v of trace.maxVolts) if (Number.isFinite(v) && v > positive) positive = v
  for (const v of trace.minVolts) if (Number.isFinite(v) && -v > negative) negative = -v
  const main = Math.max(positive, negative)
  if (!(main > 0)) return null
  const ratio = Math.min(positive, negative) / main
  const verdict: PolarityVerdict = ratio >= POLARITY_UNCLEAR_RATIO ? 'unclear' : positive > negative ? 'normal' : 'inverted'
  return { verdict, positive, negative, ratio }
}

/** The word a reading prints. */
export function polarityLabel(verdict: PolarityVerdict): string {
  return verdict === 'normal' ? 'Normal' : verdict === 'inverted' ? 'Inverted' : 'Unclear'
}

/** The ratio as a percentage a reader can say: "under 1 %" rather than a 0 that reads as none at all. */
function percent(ratio: number): string {
  const pct = Math.round(ratio * 100)
  return pct < 1 ? 'under 1 %' : `${pct} %`
}

/** One line on what the reading means, for a tooltip, a card and a report row alike. */
export function polarityMeaning(p: ImpulsePolarity): string {
  const pct = percent(p.ratio)
  if (p.verdict === 'normal') {
    return `In phase: a positive-going input comes out positive-going. The largest excursion is positive; the largest negative one is ${pct} of it.`
  }
  if (p.verdict === 'inverted') {
    return `Inverted: a positive-going input comes out negative-going. The largest excursion is negative; the largest positive one is ${pct} of it.`
  }
  return `Not quoted: the impulse swings both ways by nearly as much (the smaller excursion is ${pct} of the larger), so its sign depends on the gate and the noise rather than on the DUT. A ringing DUT has no clear polarity.`
}

/** The report's row value: the word, plus the margin it was read with. */
export function polarityValue(p: ImpulsePolarity): string {
  const pct = percent(p.ratio)
  return p.verdict === 'unclear'
    ? `Unclear (the smaller swing is ${pct} of the larger)`
    : `${polarityLabel(p.verdict)} (opposite swing ${pct} of the main one)`
}
