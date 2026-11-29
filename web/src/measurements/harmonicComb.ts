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
