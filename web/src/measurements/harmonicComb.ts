/**
 * Whether a "harmonic" was measured at its own frequency — the one reading that tells a real
 * harmonic from something else sitting near it.
 *
 * <p><b>Why this exists.</b> Reported 2026-11-28: a DAC-Q5 on a split bench produced a dead-flat
 * row of harmonics at −51 dBc out to 19 kHz, and the obvious reading of that table is gross
 * distortion. It was not. The extra lines were a **1 kHz comb from the USB frame clock**, and the
 * tone was at 999.02 Hz, so for the first several orders the comb line fell inside the harmonic
 * analyzer's own search window and was reported as that harmonic. Fitting the lines gave a spacing
 * of 999.98 Hz against the tone's 999.06 — a hundred times the better fit, and nothing to do with
 * the DUT. Two people read that table and neither noticed, which is what this is for.</p>
 *
 * <p><b>The evidence was already on screen.</b> <c>HarmonicAnalyzer.Analyze</c> writes
 * <c>tone.Bin</c> — the bin where the peak was actually <i>found</i>, not the one it was looked
 * for at — so the Frequency column printed <b>2001.0 Hz for H2</b> where 2 × 999.02 = 1998.0. The
 * column was right and nobody read it against the arithmetic. So nothing here changes a
 * measurement or the wire: it is the subtraction the reader was not doing.</p>
 *
 * <p><b>The offsets are exact integers of a bin</b>, which is what makes this sharp rather than a
 * tolerance to argue about. A harmonic's expected bin is <c>order × fundamentalBin</c> and the
 * measured frequency is <c>bin × binSizeHz</c>, so both are integer multiples of the bin size and
 * their difference is a whole number of bins — 0, ±1 or ±2, bounded by
 * <c>HarmonicAnalyzer.DefaultPeakSearchSpanBins</c>. A displacement of ±1 therefore means the peak
 * search really did move, and <c>MeasureTone</c> has already forced a harmonic that is only noise
 * back onto its expected bin (its <c>PeakAcceptanceFactor</c> branch), which removes the obvious
 * false positive.</p>
 *
 * <p><b>What it deliberately does not claim.</b> A displaced peak has two possible causes and this
 * cannot separate them: something that is not a harmonic sitting nearby, or a fundamental that is
 * not coherent with the record, which makes H<i>n</i> drift by n times the fundamental's own
 * sub-bin error. Those are arithmetically identical from the offsets alone — a 1 kHz comb against a
 * 999.02 Hz tone *is* a fundamental mis-estimated by 0.98 Hz, as far as the harmonic bins can see.
 * So the note says both and names the one control that separates them, the Other peaks table,
 * rather than announcing a verdict it cannot support. Resist the temptation to fit the comb
 * spacing and declare one: the comb this was written for sits 0.33 bins from the tone, and an
 * unsnapped fundamental is allowed half a bin, so the two overlap.</p>
 */

/**
 * A harmonic's displacement from its own frequency, in whole bins.
 *
 * <p>Positive means the peak was found above the harmonic's exact frequency. Order 1 is the
 * fundamental, which defines the grid and is therefore always 0.</p>
 */
export function harmonicOffsetBins(
  order: number,
  measuredHz: number,
  fundamentalHz: number,
  binSizeHz: number,
): number {
  if (!(binSizeHz > 0) || !Number.isFinite(measuredHz) || !Number.isFinite(fundamentalHz)) return 0
  return Math.round((measuredHz - order * fundamentalHz) / binSizeHz)
}

/**
 * Whether that displacement means the row is measuring something other than its own harmonic.
 *
 * <p>One bin, because the offsets are integers: anything but zero means the peak search moved.</p>
 */
export function harmonicIsDisplaced(offsetBins: number): boolean {
  return Math.abs(offsetBins) >= 1
}

/** What the marked row says on hover — the arithmetic, so the reader can check it. */
export function harmonicOffsetTitle(
  order: number,
  offsetBins: number,
  fundamentalHz: number,
  binSizeHz: number,
): string | null {
  if (!harmonicIsDisplaced(offsetBins)) return null
  const expected = order * fundamentalHz
  const by = offsetBins * binSizeHz
  return (
    `Measured ${by > 0 ? '+' : '−'}${Math.abs(by).toFixed(2)} Hz from H${order}'s own frequency `
    + `(${expected.toFixed(2)} Hz), i.e. ${Math.abs(offsetBins)} bin`
    + `${Math.abs(offsetBins) === 1 ? '' : 's'} away. The peak here may belong to something that is `
    + 'not a harmonic. Check Other peaks.'
  )
}

/** One harmonic as this module needs it. */
export interface HarmonicReading {
  /** 1 for the fundamental, 2 for H2, and so on. */
  order: number
  /** Where the peak was found — `HarmonicAnalyzer` reports the measured bin, not the expected one. */
  freqHz: number
}

export interface HarmonicCombVerdict {
  /** Orders whose peak was found away from their own frequency, lowest first. Never includes 1. */
  displacedOrders: number[]
  /** The sentence to show, or null when nothing is displaced. */
  note: string | null
}

/**
 * How many of a channel's harmonics were measured away from their own frequency, and what to say.
 *
 * <p><b>Two, not one.</b> A single displaced order is a peak search that found a neighbouring spur
 * or a noise bin that cleared the acceptance factor, and saying so every time would make the note
 * furniture. Two or more displaced in one reading is a pattern, and a pattern is what a comb is.</p>
 */
export function harmonicCombVerdict(
  harmonics: readonly HarmonicReading[],
  fundamentalHz: number,
  binSizeHz: number,
): HarmonicCombVerdict {
  const displacedOrders = harmonics
    .filter(
      (h) =>
        h.order > 1
        && harmonicIsDisplaced(harmonicOffsetBins(h.order, h.freqHz, fundamentalHz, binSizeHz)),
    )
    .map((h) => h.order)

  if (displacedOrders.length < 2) return { displacedOrders, note: null }

  const orders = displacedOrders.map((o) => `H${o}`).join(', ')
  return {
    displacedOrders,
    note:
      `${orders} were measured away from their own frequencies. Either the fundamental is not `
      + 'coherent with this record, or something that is not a harmonic is sitting near those '
      + 'frequencies — the Other peaks table tells the two apart. A distortion figure taken from '
      + 'these rows may not be distortion.',
  }
}

/**
 * The same question one level up: whether the peak the analysis called **the fundamental** is the
 * tone the generator is playing.
 *
 * <p><b>Why this is separate from the harmonic test above.</b> That one compares a harmonic against
 * <c>order × fundamentalBin</c>, so both sides sit on the same grid, their difference is a whole
 * number of bins, and ±1 is meaningful. This compares against a frequency that came from the
 * *generator* — which on a split bench is quantised by the output device's clock while the bins
 * come from the input device's — so the two are not on one grid and a whole-bin test would be the
 * wrong shape. Hence a relative tolerance.</p>
 *
 * <p><b>What it is for.</b> <c>ComputeMeters</c> locates the fundamental with
 * <c>FindGlobalPeakBin</c> — the loudest bin above <c>FundamentalMinSearchHz</c> (200 Hz) — and
 * that is the right default for an instrument that must also measure things it did not produce: a
 * generator-off noise floor, an external source, a DUT that oscillates. It also means the app's own
 * convention is <i>"the tone that arrives is the one worth believing"</i>
 * (<c>SimulationImportService</c>), and that convention has earned its place: the simulator's
 * stale-block bug was found because sweep points reported the <i>previous</i> point's frequency.
 * Pinning the generator's frequency instead would have hidden it.</p>
 *
 * <p>So the search stays and this flags the disagreement. It fires when something louder than the
 * tone sits in the band: the fundamental nulled by an external notch or distortion magnifier (deep
 * enough and the second harmonic becomes the loudest bin, after which the app measures harmonics of
 * <i>that</i>), a strong interferer, or mains hum above the 200 Hz search floor against a very
 * quiet signal.</p>
 *
 * <p><b>It does not fire for Barry's case</b>, and that is correct: a 1 kHz USB-frame comb against a
 * 999.02 Hz tone is 0.09 % away, so the analysis picked the right peak and the fault was in the
 * harmonic rows, which <see cref="harmonicCombVerdict"/> covers. The two tests are for different
 * failures and neither subsumes the other.</p>
 */

/**
 * How far the measured fundamental may legitimately sit from the frequency asked for, in Hz.
 *
 * <p><b>One per cent, or two bins, whichever is larger.</b> Three things move the tone away from
 * the figure that was typed and none of them is a fault:</p>
 *
 * <ul>
 *   <li><b>Bin rounding</b> — up to half a bin, since the measured frequency is always an exact
 *       multiple of the bin size. Half a bin is 0.15 % of 1 kHz at 2.93 Hz bins but <b>2.3 %</b> at
 *       a 4096-point record's 46.9 Hz bins, which is what the two-bin floor is for: a relative
 *       tolerance alone would false-positive on a coarse FFT.</li>
 *   <li><b>Snap to bin</b> — moves 1000 Hz to 999.02 Hz, i.e. under a bin, and is absorbed by the
 *       same allowance. (The staged frequency is the unsnapped one, which is why this compares
 *       loosely rather than exactly.)</li>
 *   <li><b>Clock drift on a split bench</b> — the played frequency is the output card's, the bins
 *       are the input card's. That error is itself relative, which is the argument for a relative
 *       tolerance: at 100 ppm it is 2 Hz at 20 kHz, against a 200 Hz allowance.</li>
 * </ul>
 *
 * <p>One per cent is some two orders above the worst of those and still catches everything this is
 * for, because the failures it exists for are not near misses — a fundamental lost to a notch puts
 * the peak an octave away, and hum at 240 Hz against a 1 kHz tone is 76 % away.</p>
 */
export function fundamentalToleranceHz(expectedHz: number, binSizeHz: number): number {
  const relative = Math.abs(expectedHz) * FUNDAMENTAL_TOLERANCE_FRACTION
  const floor = (binSizeHz > 0 ? binSizeHz : 0) * FUNDAMENTAL_TOLERANCE_MIN_BINS
  return Math.max(relative, floor)
}

/** See {@link fundamentalToleranceHz}. */
export const FUNDAMENTAL_TOLERANCE_FRACTION = 0.01

/** See {@link fundamentalToleranceHz}. */
export const FUNDAMENTAL_TOLERANCE_MIN_BINS = 2

/**
 * Whether the analysis locked onto something other than the tone being played.
 *
 * <p>False whenever there is nothing to compare — no expected frequency (every stimulus that does
 * not play exactly one tone), or figures that are not finite. A flag needs two numbers.</p>
 */
export function fundamentalIsDisplaced(
  measuredHz: number,
  expectedHz: number | undefined,
  binSizeHz: number,
): boolean {
  if (expectedHz === undefined || !Number.isFinite(expectedHz) || expectedHz <= 0) return false
  if (!Number.isFinite(measuredHz) || measuredHz <= 0) return false
  return Math.abs(measuredHz - expectedHz) > fundamentalToleranceHz(expectedHz, binSizeHz)
}

/**
 * What the marked reading says, or null when it is where it should be.
 *
 * <p>Doubles as the report's note, paper having no tooltips — so it is a whole sentence and names
 * the consequence rather than only the discrepancy. Every figure on the screen is referred to this
 * peak, which is the part a reader has to know.</p>
 */
export function fundamentalDisplacementTitle(
  measuredHz: number,
  expectedHz: number | undefined,
  binSizeHz: number,
): string | null {
  if (!fundamentalIsDisplaced(measuredHz, expectedHz, binSizeHz)) return null
  return (
    `The generator is playing ${(expectedHz as number).toFixed(2)} Hz, but the loudest thing in the `
    + `band is at ${measuredHz.toFixed(2)} Hz, and that is what every figure here is measured `
    + 'against — including the harmonics, which are counted at multiples of it. Something louder '
    + 'than the tone is in the band: hum, an interferer, or a fundamental removed ahead of the '
    + 'analyzer. Check Other peaks.'
  )
}
