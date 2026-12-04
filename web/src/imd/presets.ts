import {
  groupIntoSections,
  type PickerSection,
  type PickerSectionOf,
} from '../panels/pickerSections'
import type { GeneratorKind, GeneratorTone, ImdMethodName, IntermodulationConfigRequest } from '../api/client'

/**
 * The standard two-tone IMD tests. Mirrors Tonebench.Dsp.IntermodulationPresets — the ids are the C#
 * enum names because they travel in a measurement type's params_json — and presets.test.ts pins
 * the numbers to the tutorial's. `ratio` is amplitude (low:high), so 4 means the LF tone is
 * 12.04 dB above the HF one.
 */
export type ImdPresetId = 'Custom' | 'Smpte' | 'Din' | 'CcifItu' | 'Ccif18p5' | 'Dim'

/**
 * What a preset plays. `Sines` is the two-tone default; `SquarePlusSine` is the DIM test, whose low
 * "tone" is a band-limited square synthesized as its own odd-harmonic series -- see `dimTones`.
 */
export type ImdStimulusShape = 'Sines' | 'SquarePlusSine'

/**
 * Whether the IMD analysis follows the staged stimulus or is pinned to frequencies of its own: the
 * same Auto/Manual choice the input range offers (`Tonebench.App.Services.RangingMode`).
 *
 * <p><b>Auto is the default and is right nearly always</b> -- an IMD figure measured against a
 * stimulus that is not two tones is usually meaningless, which is `noiseFigureCaveat`'s own
 * argument one screen along. `Manual` is for the counterexample: a stimulus that is not two sines
 * for which exactly these products are the correct reading. DIM is the one in the box, and an
 * external summing box feeding the analyzer is the other.</p>
 */
export type ImdAnalysisMode = 'Auto' | 'Manual'

export interface ImdPreset {
  value: ImdPresetId
  /** The whole name, with its figures — what the button that opens the picker says. */
  label: string
  /**
   * The name alone, for a tile that carries the figures as chips beside it.
   *
   * <p>Separate from <code>label</code> rather than derived from it: "CCIF/ITU-R 19 kHz + 20 kHz
   * (1:1)" is one string to a reader scanning a dropdown and three different facts on a tile, and
   * splitting it with a regex would be a rule about punctuation rather than about the presets.</p>
   */
  name: string
  /** What the test is, in a line — the part a dropdown has no room for. */
  description: string
  /** Which section of the picker it is offered under. */
  section: ImdSectionId
  lowHz: number
  highHz: number
  ratio: number
  method: ImdMethodName
  defaultMaxOrder: number
  /** What the preset plays. Absent means `Sines`: the two frequencies above and nothing else. */
  stimulus?: ImdStimulusShape
  /**
   * For a `SquarePlusSine` preset, the highest square harmonic synthesized -- the band-limiting
   * filter the standard puts on the square, written as a corner. Absent means twice `highHz`.
   */
  squareCornerHz?: number
  /**
   * Absent means `Auto`. A preset whose stimulus is not two sines has to pin the analysis, or the
   * gate in `imdSpecFromStimulus` clears the spec the moment the preset is applied.
   */
  analysisMode?: ImdAnalysisMode
  /**
   * The product band limit pushed with the spec. Absent means the measurement band's upper edge,
   * which silently omits every product above it -- see `imdReach`.
   */
  maxProductFreqHz?: number
}

export type ImdSectionId = 'modulation' | 'twin' | 'transient' | 'custom'

/** Highest order counted by default per method — the QA40x's own defaults (four SMPTE sideband pairs; the CCIF 2nd- and 3rd-order products). */
export const IMD_DEFAULT_MAX_ORDER: Record<ImdMethodName, number> = { Smpte: 5, Ccif: 3 }

export const IMD_PRESETS: readonly ImdPreset[] = [
  {
    value: 'Custom', label: 'Custom', name: 'Custom', section: 'custom',
    description: 'Your own two frequencies and level ratio, set in the stimulus panel.',
    lowHz: 0, highHz: 0, ratio: 1, method: 'Smpte', defaultMaxOrder: 5,
  },
  {
    value: 'Smpte', label: 'SMPTE 60 Hz + 7 kHz (4:1)', name: 'SMPTE', section: 'modulation',
    description: 'A low tone modulates a high one; the sidebands around 7 kHz are what is read.',
    lowHz: 60, highHz: 7000, ratio: 4, method: 'Smpte', defaultMaxOrder: 5,
  },
  {
    value: 'Din', label: 'DIN 250 Hz + 8 kHz (4:1)', name: 'DIN', section: 'modulation',
    description: 'The same method with a higher low tone, so it reaches less far into the bass.',
    lowHz: 250, highHz: 8000, ratio: 4, method: 'Smpte', defaultMaxOrder: 5,
  },
  {
    value: 'CcifItu', label: 'CCIF/ITU-R 19 kHz + 20 kHz (1:1)', name: 'CCIF / ITU-R', section: 'twin',
    description: 'Two equal tones 1 kHz apart. Products land at 1 kHz and at 18 and 21 kHz.',
    lowHz: 19000, highHz: 20000, ratio: 1, method: 'Ccif', defaultMaxOrder: 3,
  },
  {
    value: 'Ccif18p5', label: 'CCIF 18.5 + 19.5 kHz (1:1)', name: 'CCIF 18.5 + 19.5', section: 'twin',
    description: 'The same pair 500 Hz lower. Products at 1 kHz, 17.5 and 20.5 kHz.',
    lowHz: 18500, highHz: 19500, ratio: 1, method: 'Ccif', defaultMaxOrder: 3,
  },
  {
    value: 'Dim', label: 'DIM 3.15 kHz square + 15 kHz (4:1)', name: 'DIM', section: 'transient',
    description: 'A square modulates a high sine. The products around 15 kHz are what is read.',
    lowHz: 3150, highHz: 15000, ratio: 4, method: 'Smpte', defaultMaxOrder: 5,
    stimulus: 'SquarePlusSine', squareCornerHz: 30000, analysisMode: 'Manual', maxProductFreqHz: 30000,
  },
]

/**
 * The picker's three sections — Joost's design of 2026-11-20.
 *
 * <p><b>By method, which is the thing being chosen.</b> SMPTE and DIN are one test at two
 * frequencies and CCIF is a different one, so grouping them that way puts the real decision at the
 * top level and the frequencies underneath it. <b>Custom is slate rather than an accent</b>: it is
 * deliberately not one of the named standards beside it, and a hue there would make it look like a
 * third one.</p>
 */
export const IMD_SECTIONS: readonly PickerSection[] = Object.freeze([
  { id: 'modulation', label: 'Modulation', note: 'low tone + high tone, 4:1', tone: 'blue', mark: 'orange' },
  { id: 'twin', label: 'Twin tone', note: 'two high tones, 1:1', tone: 'violet', mark: 'amber' },
  { id: 'transient', label: 'Transient', note: 'square + high tone, 4:1', tone: 'teal', mark: 'pink' },
  { id: 'custom', label: 'Custom', note: 'your own pair', tone: 'slate', mark: 'blue' },
])

/** The presets under their sections, in the order the dialog draws them. */
export function imdSections(
  presets: readonly ImdPreset[] = IMD_PRESETS,
): PickerSectionOf<ImdPreset>[] {
  return groupIntoSections(IMD_SECTIONS, presets, (preset) => preset.section)
}

/**
 * The chips beside a tile's name: the two frequencies and the ratio.
 *
 * <p>Custom has no figures of its own, so it names its three fields instead — which is what it is
 * offering rather than a promise about what it will play.</p>
 */
export function imdPresetChips(preset: ImdPreset): { text: string; tone: 'f1' | 'f2' | null }[] {
  if (preset.value === 'Custom') {
    return [
      { text: 'f1', tone: 'f1' },
      { text: 'f2', tone: 'f2' },
      { text: 'ratio', tone: null },
    ]
  }
  return [
    { text: formatPresetHz(preset.lowHz), tone: 'f1' },
    { text: formatPresetHz(preset.highHz), tone: 'f2' },
    { text: `${preset.ratio}:1`, tone: null },
  ]
}

/**
 * A preset frequency as its chip writes it: hertz under a kilohertz, kilohertz above.
 *
 * <p>Two decimals where one would round a digit away, which DIM needs: 3150 Hz is 3.15 kHz, and
 * one decimal writes it 3.2 kHz -- a chip that misquotes the frequency it is there to name.</p>
 */
export function formatPresetHz(hz: number): string {
  if (hz >= 1000) {
    const k = hz / 1000
    if (Number.isInteger(k)) return `${k} kHz`
    return `${Number.isInteger(k * 10) ? k.toFixed(1) : k.toFixed(2)} kHz`
  }
  return `${hz} Hz`
}

/**
 * The presets the IMD *sweep* offers: all of them. DIM was left out from 2026-12-03 to 2026-12-04,
 * the sweep's runner then playing a plain tone pair at each level; it now plays the same comb this
 * file builds (`Tonebench.Dsp.DimStimulus`, pinned to `dimComb` by `dim.fixture.json`).
 */
export const IMD_SWEEP_PRESETS: readonly ImdPreset[] = IMD_PRESETS

export function imdPreset(id: ImdPresetId): ImdPreset {
  return IMD_PRESETS.find((p) => p.value === id) ?? IMD_PRESETS[0]!
}

/**
 * Splits a sine-equivalent level into the two tone levels: the pair's peak equals the peak of a
 * sine at `sineEquivalentDbv`, with V1 = ratio · V2. 4:1 → −1.94 / −13.98 dB, 1:1 → −6.02 dB each.
 * This is the tutorial's convention — every IMD test is set up so the two-tone peak equals the
 * rated-power sine's peak — and Tonebench.Dsp.IntermodulationPresets.ToneLevelsDbv is the same formula.
 */
export function toneLevelsDbv(sineEquivalentDbv: number, ratio: number): { lowDbv: number; highDbv: number } {
  const lowShare = ratio / (ratio + 1)
  const highShare = 1 / (ratio + 1)
  return {
    lowDbv: sineEquivalentDbv + 20 * Math.log10(lowShare),
    highDbv: sineEquivalentDbv + 20 * Math.log10(highShare),
  }
}

/** The inverse: the sine whose peak equals the pair's peak, 20·log10(V1 + V2). Null for anything but exactly two tones. */
export function sineEquivalentDbv(tones: readonly GeneratorTone[]): number | null {
  if (tones.length !== 2) return null
  const sum = tones.reduce((acc, t) => acc + Math.pow(10, t.ampDbv / 20), 0)
  return 20 * Math.log10(sum)
}

/**
 * The peak of a square's Fourier series truncated to `harmonics` odd terms, per unit fundamental
 * amplitude. Five terms give 0.928598, eight 0.926993.
 *
 * <p><b>Closed form rather than a numerical search.</b> The partial sum of `sin(n x)/n` over odd n
 * has derivative `sin(2mx)/(2 sin x)`, so its first maximum sits exactly at `x = pi/2m` and the peak
 * is the sum evaluated there. Pinned against a numerical peak by test to 1e-9.</p>
 *
 * <p>It converges on 0.9262, not on the ideal square's `pi/4` = 0.7854, because a truncated series
 * overshoots the square it approximates by the Wilbraham-Gibbs factor 1.179 -- about 18 % of the
 * square's amplitude, which is the same 8.95 % of the jump the textbooks quote.</p>
 */
export function squarePeakFactor(harmonics: number): number {
  let sum = 0
  for (let k = 0; k < harmonics; k++) {
    const n = 2 * k + 1
    sum += Math.sin((n * Math.PI) / (2 * harmonics)) / n
  }
  return sum
}

/** How many odd harmonics of `lowHz` fit at or under `cornerHz`. At 3.15 kHz under 30 kHz: five. */
export function squareHarmonicCount(lowHz: number, cornerHz: number): number {
  if (!(lowHz > 0) || !(cornerHz >= lowHz)) return 1
  return Math.floor((cornerHz / lowHz + 1) / 2)
}

/**
 * The tones of a square-plus-sine (DIM) stimulus at a sine-equivalent level, square fundamental
 * first and the sine last.
 *
 * <p><b>Every harmonic carries a -90 degree phase, and that is not a detail.</b> A square is a sum
 * of *sines* while the generator sums `cos(2*pi*f*t + phi)`, so at phase 0 the same amplitudes make
 * a spike train: the spectrum is identical and the crest factor is 5.69 dB worse, which is a
 * different stimulus driving the DUT. The sine's own phase is free -- see below.</p>
 *
 * <p>The levels follow from two measured facts. The truncated square's peak is
 * `squarePeakFactor` times its fundamental amplitude; and the composite peak is the square's plus
 * the sine's <i>exactly</i>, whatever their relative phase, because the square's flat top
 * guarantees the sine reaches its own peak somewhere on it (computed across every phase, the spread
 * is 0.00 dB). So with square peak : sine peak = `ratio` : 1 and a sine-equivalent level S, the
 * sine is `S/(ratio+1)` and the square's fundamental `ratio*S/((ratio+1)*peakFactor)` -- -13.98 dB
 * and -1.29 dB at 4:1 with five harmonics. No run-time peak search is needed anywhere.</p>
 */
export function dimTones(preset: ImdPreset, sineEquivalentDbvValue: number): GeneratorTone[] {
  const comb = dimComb(
    preset.lowHz,
    preset.highHz,
    preset.ratio,
    preset.squareCornerHz ?? preset.highHz * 2,
    sineEquivalentDbvValue,
  )
  return comb.map((tone) =>
    tone.phaseRad === 0
      ? { freqHz: tone.freqHz, ampDbv: round(tone.ampDbv) }
      : { freqHz: tone.freqHz, ampDbv: round(tone.ampDbv), phaseRad: tone.phaseRad },
  )
}

/**
 * The DIM comb unrounded -- the browser's copy of `Tonebench.Dsp.DimStimulus.Tones`, which the IMD
 * sweep plays. `dim.test.ts` asserts it against `dim.fixture.json`, written by the C# side, so the
 * FFT screen and the sweep cannot come to play two different DIM stimuli under one name.
 */
export function dimComb(
  lowHz: number,
  highHz: number,
  ratio: number,
  cornerHz: number,
  sineEquivalentDbvValue: number,
): { freqHz: number; ampDbv: number; phaseRad: number }[] {
  const harmonics = squareHarmonicCount(lowHz, cornerHz)
  const sineShare = 1 / (ratio + 1)
  const fundamentalShare = (ratio * sineShare) / squarePeakFactor(harmonics)
  const tones: { freqHz: number; ampDbv: number; phaseRad: number }[] = []
  for (let k = 0; k < harmonics; k++) {
    const n = 2 * k + 1
    tones.push({
      freqHz: lowHz * n,
      ampDbv: sineEquivalentDbvValue + 20 * Math.log10(fundamentalShare / n),
      phaseRad: -Math.PI / 2,
    })
  }
  tones.push({ freqHz: highHz, ampDbv: sineEquivalentDbvValue + 20 * Math.log10(sineShare), phaseRad: 0 })
  return tones
}

/**
 * The comb's summed amplitudes over its sine-equivalent amplitude -- `DimStimulus.AmplitudeSumFactor`.
 * The output range is chosen from the tones' summed amplitudes, phases unseen, so a DIM level is
 * capped at the generator's ceiling divided by this (1.7398, 4.81 dB, at 4:1 under 30 kHz) or the
 * range selector would call a stimulus that fits clipped.
 */
export function dimAmplitudeSumFactor(preset: ImdPreset): number {
  const harmonics = squareHarmonicCount(preset.lowHz, preset.squareCornerHz ?? preset.highHz * 2)
  const sineShare = 1 / (preset.ratio + 1)
  const fundamentalShare = (preset.ratio * sineShare) / squarePeakFactor(harmonics)
  let sum = sineShare
  for (let k = 0; k < harmonics; k++) sum += fundamentalShare / (2 * k + 1)
  return sum
}

/**
 * The sine-equivalent level of a staged stimulus, read back through the preset's own shape, or null
 * where it cannot be read back at all.
 *
 * <p>Preset-aware because the composite peak is: two coincident sines add their peaks, while a
 * square plus a sine adds `squarePeakFactor` times the fundamental to the sine. Reading a DIM list
 * with the two-sine formula would report the sum of six amplitudes -- 4.81 dB high -- so the level
 * box would climb every time a measurement was reopened.</p>
 */
export function sineEquivalentOf(
  preset: ImdPreset,
  tones: readonly GeneratorTone[],
): number | null {
  if (preset.stimulus !== 'SquarePlusSine') return sineEquivalentDbv(tones)
  const fundamental = tones.find((t) => t.freqHz === preset.lowHz)
  const sine = tones.find((t) => t.freqHz === preset.highHz)
  if (!fundamental || !sine) return null
  const harmonics = squareHarmonicCount(preset.lowHz, preset.squareCornerHz ?? preset.highHz * 2)
  const peak =
    squarePeakFactor(harmonics) * Math.pow(10, fundamental.ampDbv / 20) +
    Math.pow(10, sine.ampDbv / 20)
  return peak > 0 ? 20 * Math.log10(peak) : null
}

/** The tones a preset plays at a sine-equivalent level, low frequency first. */
export function presetTones(preset: ImdPreset, sineEquivalentDbvValue: number): GeneratorTone[] {
  if (preset.stimulus === 'SquarePlusSine') return dimTones(preset, sineEquivalentDbvValue)
  const { lowDbv, highDbv } = toneLevelsDbv(sineEquivalentDbvValue, preset.ratio)
  return [
    { freqHz: preset.lowHz, ampDbv: round(lowDbv) },
    { freqHz: preset.highHz, ampDbv: round(highDbv) },
  ]
}

function round(dbv: number): number {
  return Math.round(dbv * 100) / 100
}

/**
 * The pair `Manual` should start from when nothing is pinned yet, or null when there is nothing to
 * start from.
 *
 * <p>Switching to Manual with two empty boxes measures nothing and says nothing about why, so the
 * pair is seeded: from the <b>preset</b> in force, which is the case that matters (DIM's own
 * 3.15 and 15 kHz, not two of its six tones), and failing that from a two-tone list, which is
 * exactly what Auto was measuring a moment earlier. With neither — one tone, or six under Custom —
 * there is no honest guess and the boxes are left for the user, which is the external-summing-box
 * case the mode exists for.</p>
 */
export function pinnedPairFor(
  preset: ImdPreset,
  tones: readonly GeneratorTone[],
): { toneLowHz: number; toneHighHz: number; maxProductFreqHz: number | null } | null {
  if (preset.value !== 'Custom' && preset.lowHz > 0 && preset.highHz > preset.lowHz) {
    return {
      toneLowHz: preset.lowHz,
      toneHighHz: preset.highHz,
      maxProductFreqHz: preset.maxProductFreqHz ?? null,
    }
  }
  if (tones.length === 2) {
    const [a, b] = tones as [GeneratorTone, GeneratorTone]
    const low = Math.min(a.freqHz, b.freqHz)
    const high = Math.max(a.freqHz, b.freqHz)
    if (low > 0 && high > low) return { toneLowHz: low, toneHighHz: high, maxProductFreqHz: null }
  }
  return null
}

/** Whether a staged pair names two frequencies an analysis can be run at. */
export function pinnedPairIsSet(analysis: { toneLowHz: number; toneHighHz: number }): boolean {
  return analysis.toneLowHz > 0 && analysis.toneHighHz > analysis.toneLowHz
}

/** The staged analysis settings `imdSpecFromStimulus` reads. The last four are `Manual`'s. */
export interface ImdAnalysisSettings {
  method: ImdMethodName
  maxOrder: number
  mode?: ImdAnalysisMode
  toneLowHz?: number
  toneHighHz?: number
  maxProductFreqHz?: number | null
}

/**
 * The IMD spec the FFT screen pushes to the pipeline.
 *
 * <p><b>Auto</b> (the default) derives it from the staged stimulus: exactly two sine tones make one,
 * anything else clears it. The tones are ordered low first regardless of how they were typed, since
 * the method's product rules are written in terms of f1 &lt; f2.</p>
 *
 * <p><b>Manual</b> measures at the two frequencies it is given whatever the generator is playing --
 * the override DIM needs, and the one an external summing box needs. It is a deliberate choice and
 * not a loosening of the Auto rule: see `ImdAnalysisMode` for why that rule is right nearly always.
 * The frequencies are still ordered and still validated, so a half-typed pair clears the spec rather
 * than asking the analyzer to measure at 0 Hz.</p>
 */
export function imdSpecFromStimulus(
  kind: GeneratorKind,
  tones: readonly GeneratorTone[],
  analysis: ImdAnalysisSettings,
): IntermodulationConfigRequest {
  const maxProductFreqHz = analysis.maxProductFreqHz ?? null
  if (analysis.mode === 'Manual') {
    return specFor(analysis.toneLowHz ?? 0, analysis.toneHighHz ?? 0, analysis, maxProductFreqHz)
  }
  if (kind !== 'Tones' || tones.length !== 2) return { enabled: false }
  const [a, b] = tones as [GeneratorTone, GeneratorTone]
  return specFor(
    Math.min(a.freqHz, b.freqHz),
    Math.max(a.freqHz, b.freqHz),
    analysis,
    maxProductFreqHz,
  )
}

function specFor(
  lowHz: number,
  highHz: number,
  analysis: ImdAnalysisSettings,
  maxProductFreqHz: number | null,
): IntermodulationConfigRequest {
  if (!(lowHz > 0) || !(highHz > lowHz)) return { enabled: false }
  return {
    enabled: true,
    toneLowHz: lowHz,
    toneHighHz: highHz,
    method: analysis.method,
    maxOrder: analysis.maxOrder,
    maxProductFreqHz,
  }
}

/**
 * The product frequencies a method counts for a tone pair, ascending and without duplicates.
 *
 * <p>A second implementation of `Intermodulation.EnumerateProductBins`, in hertz rather than bins,
 * and it exists for one reason: to say what the analyzer will <i>not</i> reach before it is asked
 * to (see `imdReach`). `presets.test.ts` pins it against the figures that file's own tests pin, so
 * the two cannot drift.</p>
 */
export function imdProductFrequencies(
  lowHz: number,
  highHz: number,
  method: ImdMethodName,
  maxOrder: number,
): number[] {
  const out: number[] = []
  if (method === 'Smpte') {
    for (let n = 1; n <= maxOrder - 1; n++) out.push(highHz - n * lowHz, highHz + n * lowHz)
  } else {
    for (let order = 2; order <= maxOrder; order++) {
      for (let m = 1; m <= order - 1; m++) out.push(Math.abs(m * lowHz - (order - m) * highHz))
    }
  }
  return [...new Set(out.filter((f) => f > 0))].sort((a, b) => a - b)
}

/**
 * What a configured analysis cannot reach, as a sentence, or null when it reaches every product.
 *
 * <p><b>Two different limits, and only one of them has a setting.</b> A product above
 * `maxProductFreqHz` -- or, unset, the measurement band's upper edge -- is <b>omitted from the sum
 * rather than counted as zero</b> (`IntermodulationAnalyzerTests` pins that), so the figure is
 * quietly short. That is why the DIM preset carries a product limit of its own instead of leaving
 * the default 20 kHz band to drop three of its eight products. A product above <b>Nyquist</b> no
 * setting can rescue: it was never sampled, and at 48 kHz DIM's top product is one.</p>
 *
 * <p>Nyquist is reported first where both apply, because it is the one the reader has to change the
 * sample rate for rather than a band.</p>
 */
export function imdReach(
  analysis: {
    toneLowHz: number
    toneHighHz: number
    method: ImdMethodName
    maxOrder: number
    maxProductFreqHz?: number | null
  },
  sampleRateHz: number,
  measurementHiFreqHz: number,
): string | null {
  const products = imdProductFrequencies(
    analysis.toneLowHz,
    analysis.toneHighHz,
    analysis.method,
    analysis.maxOrder,
  )
  if (products.length === 0) return null

  const nyquist = sampleRateHz / 2
  const aboveNyquist = products.filter((f) => f >= nyquist)
  if (aboveNyquist.length > 0) {
    const needed = Math.max(...products) * 2
    return (
      `${aboveNyquist.length} of the ${products.length} products are at or above Nyquist ` +
      `(${formatPresetHz(nyquist)}) and were never sampled: ${listHz(aboveNyquist)}. ` +
      `The figure is the sum of the ${products.length - aboveNyquist.length} that remain. ` +
      `Reaching them all needs a sample rate above ${formatPresetHz(needed)}.`
    )
  }

  const limit = analysis.maxProductFreqHz ?? measurementHiFreqHz
  const aboveLimit = products.filter((f) => f > limit)
  if (aboveLimit.length > 0) {
    return (
      `${aboveLimit.length} of the ${products.length} products are above the ` +
      `${formatPresetHz(limit)} product limit and are left out of the sum: ${listHz(aboveLimit)}. ` +
      `Raise the measurement bandwidth to ${formatPresetHz(Math.max(...products))} or more.`
    )
  }

  return null
}

/** A short list of frequencies for a message: at most four, then "and N more". */
function listHz(hz: readonly number[]): string {
  const shown = hz.slice(0, 4).map(formatPresetHz)
  const rest = hz.length - shown.length
  return rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(', ')
}
