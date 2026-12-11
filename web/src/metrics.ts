// Pure derivation logic for the metrics tiles shown in MetricsPanel.vue / SystemMetricsPanel.vue.
// Kept free of Vue so every formula is directly unit-testable (see metrics.test.ts) — components
// just call these and render the result.

import type { IntermodulationFrame, MetersFrame, NoiseFiguresFrame, MultitoneFrame } from './streaming/protocol'
import type { ArbitrarySettings, AveragingMode, DcLevelSettings, GeneratorKind, GeneratorTone, MultitoneSettings, PeriodicWaveSettings, ToneBurstSettings, WhiteNoiseSettings } from './api/client'
import {
  isWaveKind,
  pulseEffectiveDutyPercent,
  waveEffectiveFreqHz,
  waveIdealThdPercent,
  wavePeriodFrames,
} from './periodicWave'
import { fundamentalDisplacementTitle } from './measurements/harmonicComb'
import { bandwidthLabel, noiseFigureQualifier } from './weighting'
import { sinadDb } from './sweep/points'

export interface MetricTile {
  label: string
  value: string
  /**
   * How the figure was integrated, on the noise-integrated tiles only -- THD+N, N+D, N-D, SNR and
   * the three noise tiles: the weighting ("A", "468", "A+U1"), and whether mains hum was left out
   * ("hum excl.", or "A+U1, hum excl."). Absent when neither applies, and always absent on the
   * fundamental, THD, Gain, Pk and RMS tiles, which neither touches.
   *
   * <p>The hum marker is the one that must not be dropped: a weighted THD+N is a standard figure
   * with a named curve, where a hum-excluded one is not a standard figure at all.</p>
   */
  qualifier?: string
  /**
   * The measurement band this figure was integrated over, written as the metrics picker's
   * dropdown writes it ("20 Hz - 20 kHz"). Present on exactly the tiles the band applies to --
   * the same set `qualifier` covers -- so a tile can print it under its number and nothing else
   * has to decide which readings the band governs. Taken from the noise frame, i.e. the band the
   * record was actually read with rather than whatever the setting says now; absent when no noise
   * frame came with the tiles (a result stored before those rows existed).
   */
  band?: string
  /**
   * Why this tile reads NOT_APPLICABLE instead of a number: the stimulus is not a single sine, so
   * the figure's "fundamental" is only the loudest tone of several and everything else it plays
   * against falls into the noise-and-distortion integral. Shown as the tile's tooltip, printed once
   * per channel in a report. Absent on every tile that has a real value.
   */
  caveat?: string
  /**
   * Something is wrong with this reading although it has a number. Today that is the Freq Hz tile
   * when the analysis locked onto a peak other than the tone the generator is playing — see
   * `fundamentalDisplacementTitle`.
   *
   * <p><b>Not `caveat`</b>, which means "this tile reads n/a <i>instead of</i> a number" and is
   * rendered that way. The distinction is the point: a caveated tile has no figure to give, where a
   * warned one has a figure that is real but is a figure about something else. Keeping them apart is
   * also what lets a tile carry a value and a warning at once, which the n/a styling could not.</p>
   *
   * <p>Shown as a marker on the figure with the sentence on the tooltip, and printed once per
   * channel in a report. Absent on every tile that is simply right.</p>
   */
  warning?: string
  /**
   * The figure as a number on a level axis, for the Readouts panel's bar graph — present on the
   * readings a bar means something for, absent on the rest (a frequency, a note name, a power, a
   * dash, an n/a). A percentage carries its decibel equivalent, so THD+N % and THD+N dB draw the
   * same bar: the bar is a level, and a linear percentage bar would be empty for any figure worth
   * reading. `scale` says which default range the bar is drawn on (`READOUT_BAR_RANGES`).
   */
  bar?: ReadoutBar
}

/** Which family of axis a bar is drawn on: each has its own default range and unit. */
export type ReadoutBarScale = 'ratio' | 'level' | 'snr' | 'gain' | 'density'

export interface ReadoutBar {
  value: number
  scale: ReadoutBarScale
  /** The axis unit printed under the bar: "dB", "dBV", "dBu", "dBV/√Hz". */
  unit: string
}

/**
 * The range a bar opens on, per scale; a widget may set its own. Ratio and level follow the
 * forum mockup of 2026-12-10 (THD+N on −140…0 dB, RMS on −80…+20 dBV).
 */
export const READOUT_BAR_RANGES: Record<ReadoutBarScale, { min: number; max: number }> = {
  ratio: { min: -140, max: 0 },
  level: { min: -80, max: 20 },
  snr: { min: 0, max: 140 },
  gain: { min: -40, max: 40 },
  density: { min: -180, max: -100 },
}

/** What a noise figure reads when the stimulus has no single fundamental to reference. */
export const NOT_APPLICABLE = 'n/a'

/**
 * The label backing the single, channel-independent generator summary tile (see generatorTile()
 * below and GeneratorMetricsPanel.vue) — both channels play the same stimulus, so unlike every
 * other entry here this isn't a per-channel L:/R: tile. Selected/removed through the same
 * useMetricSelection.ts list as AVAILABLE_METRIC_LABELS (MetricPickerDialog.vue offers it
 * alongside them), just rendered by a different component.
 */
export const GEN_METRIC_LABEL = 'Gen'

/**
 * How many lines of a tile's value are shown before the rest go behind the ellipsis — see
 * splitTileLines() and GeneratorMetricsPanel.vue.
 */
export const COLLAPSED_TILE_LINES = 2

/**
 * Splits a tile's value into the lines shown while it is collapsed and a count of the rest.
 *
 * <p>Only the <code>Tones</code> kind produces a multi-line value today, and it produces one line
 * per tone: an IMD pair is two lines and the six-tone stimulus a bench composes is six, which at
 * the tile's own text size is a box several times the height of the IMD figures standing beside it.
 * Reported 2026-11-28 in those words — the tile is a *summary*, and a summary that grows without
 * bound is the one thing a summary may not do.</p>
 *
 * <p>Here rather than in the component because nothing in a <code>.vue</code> is testable under the
 * node environment this suite runs in, and "which lines are shown" is the whole of the rule. It is
 * written against the line count rather than against the stimulus kind, so a later kind that
 * reports several lines is collapsed without anything being added here — and a value that already
 * fits is returned whole, with <code>hidden</code> zero, so the caller offers no control at all.</p>
 *
 * <p><code>maxLines</code> is floored at one: a caller asking for zero would hide the entire value
 * behind a control, leaving a tile that says nothing until it is pressed.</p>
 */
export function splitTileLines(
  value: string,
  maxLines: number = COLLAPSED_TILE_LINES,
): { head: string; hidden: number } {
  const lines = value.split('\n')
  const keep = Math.max(1, Math.floor(maxLines))
  if (lines.length <= keep) return { head: value, hidden: 0 }
  return { head: lines.slice(0, keep).join('\n'), hidden: lines.length - keep }
}

/**
 * The fixed, user-selectable subset of channelTiles()'s labels, in the same order. Used to back
 * MetricPickerDialog.vue and to filter MetricsPanel.vue's display down to what's selected — see
 * useMetricSelection.ts.
 */
export const AVAILABLE_METRIC_LABELS = [
  'Freq Hz',
  'Note',
  'Gain dB',
  'THD %',
  'THD dB',
  'THD dBr',
  'THD dBV',
  'IMD %',
  'IMD dB',
  'TD+N %',
  'TD+N dB',
  'THD+N %',
  'THD+N dB',
  'THD+N dBr',
  'THD+N dBV',
  'SINAD dB',
  'N+D dBr',
  'N+D dBV',
  'N-D dBr',
  'N-D dBV',
  'SNR dB',
  'SNR dBr',
  'Pk dBr',
  'Pk dBV',
  'Pk Vrms',
  'Pk Pwr',
  'RMS dBr',
  'RMS dBV',
  'RMS dBu',
  'RMS Volts',
  'RMS Pwr',
  'RMS dBV(bw)',
  'Noise dBV/√Hz',
  'Noise in nV/√Hz',
] as const

export type MetricLabel = (typeof AVAILABLE_METRIC_LABELS)[number]

/**
 * Which bar each reading draws in the Readouts tab, or null for none — what a tile asks before it
 * has a live figure (a new tile added while stopped). Typed over every label, so a reading added to
 * `AVAILABLE_METRIC_LABELS` does not compile until it says whether it has a bar; and
 * `metrics.test.ts` checks that `channelTiles` sets exactly this scale on exactly these readings.
 */
export const METRIC_BAR_SCALES: Record<MetricLabel, ReadoutBarScale | null> = {
  'Freq Hz': null,
  Note: null,
  'Gain dB': 'gain',
  'THD %': 'ratio',
  'THD dB': 'ratio',
  'THD dBr': 'level',
  'THD dBV': 'level',
  'IMD %': 'ratio',
  'IMD dB': 'ratio',
  'TD+N %': 'ratio',
  'TD+N dB': 'ratio',
  'THD+N %': 'ratio',
  'THD+N dB': 'ratio',
  'THD+N dBr': 'level',
  'THD+N dBV': 'level',
  'SINAD dB': 'snr',
  'N+D dBr': 'level',
  'N+D dBV': 'level',
  'N-D dBr': 'level',
  'N-D dBV': 'level',
  'SNR dB': 'snr',
  'SNR dBr': 'level',
  'Pk dBr': 'level',
  'Pk dBV': 'level',
  'Pk Vrms': 'level',
  'Pk Pwr': null,
  'RMS dBr': 'level',
  'RMS dBV': 'level',
  'RMS dBu': 'level',
  'RMS Volts': 'level',
  'RMS Pwr': null,
  'RMS dBV(bw)': 'level',
  'Noise dBV/√Hz': 'density',
  'Noise in nV/√Hz': null,
}

/** The bar scale of a reading by its label; null for a label with no bar or one this build does not know. */
export function metricBarScale(label: string): ReadoutBarScale | null {
  return (METRIC_BAR_SCALES as Record<string, ReadoutBarScale | null>)[label] ?? null
}

/**
 * The stimulus the tiles are being read against, as the *staged* generator form reports it (see
 * useGeneratorStimulus.ts) rather than DeviceStatus, whose tones are silenced by Stop — a capture
 * that has finished must still know what produced it. For a stored result it comes from the
 * measurement's own gen_json (see report/spectrumFrames.ts's storedStimulus).
 */
export interface StimulusSummary {
  kind: GeneratorKind
  /** How many sine tones the stimulus plays. For Multitone this is the derived comb's length. */
  toneCount: number
  /**
   * A pulse's duty, which decides how much of its energy is in the fundamental and so what an ideal
   * one reads. Absent for every other kind, which has no width to set.
   */
  dutyPercent?: number
  /**
   * The frequency the generator is playing, in Hz, when the stimulus plays exactly one plain sine —
   * so the Freq Hz reading can say when the analysis locked onto something else. See
   * `fundamentalIsDisplaced`.
   *
   * <p><b>Absent is the common answer and the safe one</b>: a flag needs two numbers, so every kind
   * that does not have one unambiguous tone leaves this out and nothing is compared. That is
   * multitone (a comb has no fundamental), a two-tone pair (two candidates), a chirp or noise (none
   * at all), DC, an arbitrary waveform, and the generator being off.</p>
   *
   * <p><b>A hard-switched shape and a tone burst deliberately leave it out too</b>, although each
   * plays exactly one fundamental. Their frequency is quantised to a whole even sample period
   * (10 kHz plays as 9.6 kHz at 192 kHz), so the honest expected value needs the sample rate, and a
   * square's harmonics are meant to be enormous — H3 sits 9.5 dB down — which is the one family
   * where "the loudest bin is not the fundamental" would need thinking about rather than flagging.
   * Scope limit, not an oversight: the single-sine case is both the overwhelmingly common one and
   * the one the notch and interferer failures live in.</p>
   *
   * <p>This is the <i>staged</i> frequency, unsnapped, which is why `fundamentalToleranceHz` compares
   * loosely. Staged rather than live because Stop silences the generator and a warning that
   * disappeared when you stopped to read the capture would be worse than none — the same reason
   * `noiseFigureCaveat` reads this record and not DeviceStatus's tones.</p>
   */
  fundamentalHz?: number
}

/**
 * Why the noise figures cannot be read against this stimulus, or null when they can.
 *
 * Every figure integrated over the noise band — THD+N, N+D, N-D, SNR, the weighted band RMS and the
 * two noise densities — is defined against exactly one fundamental: SpectrumPipeline's ComputeMeters
 * picks the loudest tone and notches it, and everything else in the band counts as noise and
 * distortion. Play a second tone and that is arithmetically correct and physically meaningless.
 * Measured on a real QA403, SMPTE 60 Hz + 7 kHz at -6 dBV sine-equivalent through a loopback: the
 * 7 kHz tone sits 12.04 dB under the 60 Hz one, so THD+N read 399.83521 % (10^(12.04/20) = 4.00) and
 * SNR read exactly -12.04 dB — numbers that look like a fault in the analyzer.
 *
 * THD, the harmonics table, IMD and TD+N are not affected and keep their values: those are the
 * figures a multi-tone test is for.
 */
/**
 * The band RMS a band with nothing in it reads as: the server clamps the log at the floor of the
 * float scale (about -6460 dBV) rather than send -Infinity, so anything below this is that clamp
 * and not a level any input can have.
 */
export const EMPTY_BAND_DBV = -1000

/**
 * Why the noise-integrated tiles have no figure when the measurement band holds no noise to
 * integrate: wholly inside the tone's own notch, or above Nyquist at the rate being captured. SNR is
 * then signal over nothing, +∞ dB on the wire, and the noise floor -∞. Measured on both bands
 * (NonFiniteMetersTests); a save leaves those rows out.
 */
export function emptyNoiseBandCaveat(meters: MetersFrame | null, noise: NoiseFiguresFrame | null): string | null {
  const empty =
    (meters !== null && (!Number.isFinite(meters.snrDb) || !Number.isFinite(meters.noiseFloorDbv))) ||
    (noise !== null && noise.bandRmsDbv < EMPTY_BAND_DBV)
  return empty
    ? "the measurement band holds no noise to integrate: it lies inside the tone's notch or above Nyquist at this sample rate; widen the Bandwidth"
    : null
}

export function noiseFigureCaveat(stimulus: StimulusSummary | null | undefined): string | null {
  if (!stimulus) return null
  if (stimulus.kind === 'Multitone') {
    return 'the stimulus is a multitone comb, so every tone but the loudest is counted as noise and distortion rather than as signal; read TD+N instead'
  }
  if (stimulus.kind === 'Tones' && stimulus.toneCount === 2) {
    return 'the stimulus is a two-tone pair, so the quieter tone is counted as noise and distortion rather than as signal; read IMD instead'
  }
  if (stimulus.kind === 'Tones' && stimulus.toneCount > 2) {
    return `the stimulus carries ${stimulus.toneCount} tones, so every tone but the loudest is counted as noise and distortion rather than as signal`
  }
  if (isWaveKind(stimulus.kind)) {
    // The opposite case to a multitone comb and the same consequence. Here there *is* one
    // fundamental, so the notch is in the right place -- but the shape's own harmonic series is the
    // rest of the waveform, so the noise band holds the stimulus rather than the analyzer's or the
    // DUT's floor. An ideal square reads THD+N 48 % and SNR 6.3 dB, an ideal triangle 12 % and
    // 18.2 dB, a sawtooth 80 %, whatever is connected. THD and the harmonics table are the figures
    // to read: against waveIdealThdPercent, the departure from them is the DUT.
    const shape = WAVE_ARTICLES[stimulus.kind] ?? 'a shaped'
    // The whole-band figure, which is what these tiles integrate -- a narrower measurement bandwidth
    // leaves some of the series out and reads a little lower. The THD tile is a different sum again
    // (only the harmonics the analyzer tracks), which is why no number for it is quoted anywhere.
    // A pulse's figure moves with its duty, which is why the summary carries one.
    const ideal = waveIdealThdPercent(stimulus.kind, stimulus.dutyPercent ?? 50)?.toFixed(0)
    return `the stimulus is ${shape} wave, whose own harmonic series fills the noise band -- so these read the stimulus and not the DUT, about ${ideal} % for an ideal one however clean the DUT is; read THD and the harmonics instead`
  }
  if (stimulus.kind === 'ToneBurst') {
    // A third case again. The carrier is one tone and the notch finds it, but the gating puts
    // sidebands at every multiple of the repetition rate either side of it -- the burst's own
    // spectrum, and the whole of what a gated stimulus is -- so the noise band holds the stimulus
    // here too. What a burst is read on is the scope screen.
    return 'the stimulus is a gated burst, whose sidebands fill the noise band -- so these read the gating rather than the DUT; read the burst on the oscilloscope screen instead'
  }
  if (stimulus.kind === 'Arbitrary') {
    // Whatever is in the file. The notch finds its loudest line, which may be a fundamental, a
    // sideband or a hum component -- so the figures are arithmetically fine and describe nothing
    // in particular. What an arbitrary stimulus is read on is the oscilloscope screen.
    return 'the stimulus is a file, so whatever happens to be its loudest line is taken as the fundamental and the rest of it is counted as noise and distortion; read it on the oscilloscope screen instead'
  }
  if (stimulus.kind === 'DcLevel') {
    // And the one case where there is no fundamental at all: ComputeMeters takes the loudest bin
    // above 200 Hz, which on a DC stimulus is whatever noise happens to be the largest, and notches
    // that. Every figure built on it is then a reading of the noise floor against itself.
    return 'the stimulus is DC, so there is no fundamental to measure against and the loudest noise bin is notched in its place; nothing in this panel means anything on a DC stimulus'
  }
  return null
}

/** How each shape is named in the caveat above, with its article. */
const WAVE_ARTICLES: Partial<Record<GeneratorKind, string>> = {
  Square: 'a square',
  Triangle: 'a triangle',
  Sawtooth: 'a sawtooth',
  Pulse: 'a pulse',
}

/**
 * The StimulusSummary a staged generator form describes (useGeneratorStimulus.ts's kind/tones/
 * multitone). One function so the FFT screen's tiles and a report of that same screen cannot
 * disagree about how many tones were playing. Multitone's comb is derived rather than staged, so
 * its length comes from multitoneToneCount, the way the Gen tile's own summary does.
 */
export function stimulusSummary(
  kind: GeneratorKind,
  tones: readonly GeneratorTone[],
  multitone: MultitoneSettings,
  /** The shape block, for a pulse's duty. Optional so every older call site is unchanged. */
  wave?: PeriodicWaveSettings,
): StimulusSummary {
  // A hard-switched shape plays exactly one fundamental (the staged `tones` list is the sine
  // generator's and is not what those kinds play), so its count is 1 and not whatever was last
  // typed into the tone rows -- a staged IMD pair left behind a kind switch would otherwise make
  // the caveat blame two tones for a one-tone stimulus. A burst is the same: one gated carrier.
  if (isWaveKind(kind)) return { kind, toneCount: 1, dutyPercent: wave?.dutyPercent }
  if (kind === 'ToneBurst') return { kind, toneCount: 1 }
  // A file holds whatever it holds, which is not a count of tones -- and is never one.
  if (kind === 'Arbitrary') return { kind, toneCount: 0 }
  // And DC plays no tone at all, which is the whole of why its figures mean nothing.
  if (kind === 'DcLevel') return { kind, toneCount: 0 }
  const toneCount = kind === 'Multitone' ? multitoneToneCount(multitone.tonesPerOctave) : tones.length
  // The one case that has an unambiguous expected frequency: a plain sine, on its own. See
  // StimulusSummary.fundamentalHz for why every other kind -- including the wave shapes, which do
  // play one fundamental -- deliberately leaves it out.
  const fundamentalHz =
    kind === 'Tones' && toneCount === 1 && Number.isFinite(tones[0]?.freqHz) && tones[0].freqHz > 0
      ? tones[0].freqHz
      : undefined
  return { kind, toneCount, ...(fundamentalHz === undefined ? {} : { fundamentalHz }) }
}

/**
 * The noise density referred to the DUT's input: density − gain, as volts. −150 dBV/√Hz at 0 dB
 * is 31.6 nV/√Hz; through 20 dB of gain the same output floor is 3.16 nV/√Hz at the input.
 */
export function noiseInputReferredNvPerRootHz(noiseDensityDbvPerRootHz: number, dutGainDb: number): number {
  const gain = Number.isFinite(dutGainDb) ? dutGainDb : 0
  return Math.pow(10, (noiseDensityDbvPerRootHz - gain) / 20) * 1e9
}

/** "31.6 nV/√Hz", "3.16 µV/√Hz" above a thousand. */
export function formatNvPerRootHz(nv: number): string {
  if (!Number.isFinite(nv)) return '—'
  if (nv >= 1000) return `${(nv / 1000).toPrecision(3)} µV/√Hz`
  return `${nv.toPrecision(3)} nV/√Hz`
}

export function dbvToVrms(dbv: number): number {
  return Math.pow(10, dbv / 20)
}

export function vrmsToDbv(vrms: number): number {
  return 20 * Math.log10(Math.max(vrms, Number.EPSILON))
}

// 0 dBu = 0.775 Vrms, 0 dBV = 1 Vrms -> dBu = dBV + 20*log10(1/0.775).
const DBU_OFFSET = 20 * Math.log10(1 / 0.775)

export function dbvToDbu(dbv: number): number {
  return dbv + DBU_OFFSET
}

/** 20*log10(percent/100) — converts a THD-style "% of fundamental" ratio to dBc. */
export function ratioPercentToDb(percent: number): number {
  return 20 * Math.log10(Math.max(percent, Number.EPSILON) / 100)
}

export function powerWatts(vrms: number, loadOhms: number): number {
  return (vrms * vrms) / loadOhms
}

/** Turns a dBc-style ratio (relative to the fundamental) back into an absolute dBV level. */
export function absoluteLevelDbv(fundamentalDbv: number, relativeDb: number): number {
  return fundamentalDbv + relativeDb
}

export function formatVrms(vrms: number): string {
  return Math.abs(vrms) < 1 ? `${(vrms * 1000).toFixed(1)} mVrms` : `${vrms.toFixed(4)} Vrms`
}

export function formatWatts(watts: number, loadOhms: number): string {
  return Math.abs(watts) < 1 ? `${(watts * 1000).toFixed(2)} mW (${loadOhms}Ω)` : `${watts.toFixed(3)} W (${loadOhms}Ω)`
}

/** "131072" -> "128k" (binary-K, matching the FFT_SIZES list's own convention); anything else passes through. */
export function formatFftSize(n: number): string {
  return n >= 1024 && n % 1024 === 0 ? `${n / 1024}k` : `${n}`
}

/**
 * `taken` is how many spectra have contributed so far (see MetersFrame.averagesTaken) — counts up
 * to `count` as averaging fills its window, then holds there. Omitted (not just 0) whenever no
 * meters frame has arrived yet, so a fresh/idle panel reads "Linear x8" rather than a premature
 * "Linear x8 (0/8)".
 */
export function formatAveraging(mode: AveragingMode, count: number, taken?: number): string {
  if (mode === 'Off') return 'Off'
  const progress = taken === undefined ? '' : ` (${Math.min(taken, count)}/${count})`
  return (mode === 'Linear' ? `Linear x${count}` : `Exponential τ=${count}`) + progress
}

/**
 * The same reading in the few characters the FFT screen's one-strip header has for it — "7/7 avg",
 * where the full form is "Linear x7 (7/7)".
 *
 * <p>Status, every readout and the chart's own actions share one 46 px row there (Joost's
 * "A · one strip" mockup, 2026-11-28), so the sentence that used to sit at the right-hand end of
 * the status bar — "Averages Linear x7 (7/7)" with the record length beside it — has no room to be
 * a sentence. What a glance wants off that row is how far the averaging has got, which is the
 * fraction; the mode and the record length are on the strip's own tooltip, and both are set two
 * panels away in Acquisition.</p>
 *
 * <p>Empty for <code>Off</code> rather than the word, and empty for a count of zero: with no
 * averaging there is no progress to report, the bar beside it has no total either, and a lone
 * "Off" next to the state word reads as the state. The tooltip still says it.</p>
 */
export function formatAveragingShort(mode: AveragingMode, count: number, taken?: number): string {
  if (mode === 'Off' || !(count > 0)) return ''
  return `${Math.min(taken ?? 0, count)}/${count} avg`
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/**
 * Nearest equal-tempered note name (A4 = 440 Hz) with a rough cents-deviation indicator (0-3
 * +/- symbols, more symbols = further off-pitch). QuantAsylum's exact cents-bucket thresholds
 * for the real app aren't published anywhere we could verify against — this reproduces the
 * general shape (a note name plus a rough sharp/flat indicator), not their exact bucketing.
 */
export function noteName(freqHz: number): string {
  if (!(freqHz > 0)) return '—'

  const midi = 69 + 12 * Math.log2(freqHz / 440)
  const rounded = Math.round(midi)
  const cents = (midi - rounded) * 100
  const name = NOTE_NAMES[((rounded % 12) + 12) % 12]
  const octave = Math.floor(rounded / 12) - 1

  const absCents = Math.abs(cents)
  const symbolCount = absCents < 5 ? 0 : absCents < 15 ? 1 : absCents < 30 ? 2 : 3
  const suffix = (cents >= 0 ? '+' : '-').repeat(symbolCount)

  return `${name}${octave}${suffix}`
}

/**
 * Full per-channel tile grid (Freq/Gain/THD/THD+N/N+D/N-D/SNR/Pk/RMS/Note), per the formula table
 * derived from the reference screenshot. `generatorTones` is the shared stimulus's *actual*
 * (possibly bin-snapped) tones as last reported by DeviceStatus — used only for the Gain
 * calculation here; the generator summary shown to the user is a single tile independent of
 * channel, see generatorTile() below.
 */
/** SINAD in dB from a THD+N in percent, or a dash where there is none to turn over (a THD+N of 0). */
export function formatSinadDb(thdNPercent: number): string {
  const db = sinadDb(thdNPercent)
  return Number.isFinite(db) ? `${db.toFixed(2)} dB` : '—'
}

export function channelTiles(
  meters: MetersFrame | null,
  generatorTones: GeneratorTone[],
  loadOhms: number,
  /**
   * The channel's two-tone IMD figure, present only while the pipeline has an IMD spec (see
   * useSpectrumStream). Null adds no IMD tiles at all rather than "0 %" — no reading is not a reading.
   */
  imd: IntermodulationFrame | null = null,
  /** The pipeline has an IMD spec it could not resolve this tick (tones too close at this FFT size): the tiles show a dash rather than vanish. */
  imdUnresolved = false,
  /**
   * The channel's band RMS, noise density and the weighting in effect (see useSpectrumStream). It
   * arrives every tick, fundamental or not, so the three noise tiles are shown even when `meters`
   * is null -- a noise measurement with the generator off is exactly that case.
   */
  noise: NoiseFiguresFrame | null = null,
  /** The DUT gain the input-referred noise tile divides by, in dB. */
  dutGainDb = 0,
  /**
   * The channel's multitone figure, present only while the generator plays a comb (see
   * useSpectrumStream). Null adds no TD+N tiles at all, the IMD rule.
   */
  multitone: MultitoneFrame | null = null,
  /**
   * The stimulus the record was captured against, when it is known. A stimulus with more than one
   * tone makes every noise-integrated tile read NOT_APPLICABLE with the reason on `caveat` — see
   * noiseFigureCaveat. Null leaves them all showing their numbers, which is the right answer for a
   * caller that cannot know (and for every single-tone stimulus).
   */
  stimulus: StimulusSummary | null = null,
): MetricTile[] {
  const qualifier = noiseFigureQualifier(noise?.weighting, noise?.mainsExcluded) ?? undefined
  const caveat = noiseFigureCaveat(stimulus) ?? emptyNoiseBandCaveat(meters, noise)
  // The tiles integrated over the noise band. Exactly the set a weighting qualifies, and exactly
  // the set that assumes the record holds one fundamental — a weighting changes what "noise" means,
  // and a second tone changes what is counted as noise at all. A tile that reads n/a drops the
  // weighting qualifier with its number: there is no integral left for it to describe.
  // The band is stamped on in both branches, suppressed or not: it says what the figure *would*
  // be integrated over, and a footer that came and went with the stimulus would move every tile
  // in the row.
  const band = noise ? bandwidthLabel(noise.measurementLoHz, noise.measurementHiHz) : undefined
  const noiseFigure = (tile: MetricTile): MetricTile =>
    caveat
      ? { label: tile.label, value: NOT_APPLICABLE, caveat, ...(band ? { band } : {}) }
      : { ...tile, ...(qualifier ? { qualifier } : {}), ...(band ? { band } : {}) }
  const bar = (value: number, scale: ReadoutBarScale, unit: string): { bar?: ReadoutBar } =>
    Number.isFinite(value) ? { bar: { value, scale, unit } } : {}
  const noiseTiles: MetricTile[] = noise
    ? [
        noiseFigure({ label: 'RMS dBV(bw)', value: `${noise.bandRmsDbv.toFixed(2)} dBV`, ...bar(noise.bandRmsDbv, 'level', 'dBV') }),
        noiseFigure({
          label: 'Noise dBV/√Hz',
          value: `${noise.noiseDensityDbvPerRootHz.toFixed(2)} dBV/√Hz`,
          ...bar(noise.noiseDensityDbvPerRootHz, 'density', 'dBV/√Hz'),
        }),
        noiseFigure({ label: 'Noise in nV/√Hz', value: formatNvPerRootHz(noiseInputReferredNvPerRootHz(noise.noiseDensityDbvPerRootHz, dutGainDb)) }),
      ]
    : []

  if (!meters) return noiseTiles
  const m = meters

  const thdDb = ratioPercentToDb(m.thdPercent)
  const thdNDb = ratioPercentToDb(m.thdNPercent)
  const thdDbv = absoluteLevelDbv(m.fundamentalDbv, thdDb)
  const thdNDbv = absoluteLevelDbv(m.fundamentalDbv, thdNDb)
  // Noise-only absolute level (harmonics excluded) — identical to the already-sent noiseFloorDbv
  // field; SNR dBr and N-D dBr/dBV are all the same underlying quantity under different names.
  const noiseOnlyDbv = m.noiseFloorDbv

  const peakVrms = dbvToVrms(m.peakDbv)
  const rmsVrms = dbvToVrms(m.totalRmsDbv)

  const gainDb = generatorTones.length > 0 ? m.fundamentalDbv - generatorTones[0].ampDbv : null

  // Whether the peak the analysis called the fundamental is the tone being played. The Freq Hz
  // tile alone carries it, although every figure below is referred to that peak: the harmonic
  // displacement flag sets the precedent of marking the reading that *is* the fault and saying the
  // consequence once, rather than marking twenty downstream tiles.
  const fundamentalWarning =
    fundamentalDisplacementTitle(m.fundamentalFreqHz, stimulus?.fundamentalHz, m.binSizeHz) ?? undefined

  const imdDb = imd ? ratioPercentToDb(imd.imdPercent) : NaN
  const tdnDb = multitone ? ratioPercentToDb(multitone.tdn * 100) : NaN
  const sinad = sinadDb(m.thdNPercent)

  const tiles: MetricTile[] = [
    { label: 'Freq Hz', value: `${m.fundamentalFreqHz.toFixed(3)} Hz`, ...(fundamentalWarning ? { warning: fundamentalWarning } : {}) },
    { label: 'Note', value: noteName(m.fundamentalFreqHz) },
    { label: 'Gain dB', value: gainDb === null ? '—' : `${gainDb.toFixed(2)} dB`, ...(gainDb === null ? {} : bar(gainDb, 'gain', 'dB')) },

    { label: 'THD %', value: `${m.thdPercent.toFixed(5)} %`, ...bar(thdDb, 'ratio', 'dB') },
    { label: 'THD dB', value: `${thdDb.toFixed(2)} dB`, ...bar(thdDb, 'ratio', 'dB') },
    { label: 'THD dBr', value: `${thdDbv.toFixed(2)} dBr`, ...bar(thdDbv, 'level', 'dBV') },
    { label: 'THD dBV', value: `${thdDbv.toFixed(2)} dBV`, ...bar(thdDbv, 'level', 'dBV') },

    ...(imd
      ? [
          { label: 'IMD %', value: `${imd.imdPercent.toFixed(5)} %`, ...bar(imdDb, 'ratio', 'dB') },
          { label: 'IMD dB', value: `${imdDb.toFixed(2)} dB`, ...bar(imdDb, 'ratio', 'dB') },
        ]
      : imdUnresolved
        ? [
            { label: 'IMD %', value: '—' },
            { label: 'IMD dB', value: '—' },
          ]
        : []),

    ...(multitone
      ? [
          { label: 'TD+N %', value: `${(multitone.tdn * 100).toFixed(5)} %`, ...bar(tdnDb, 'ratio', 'dB') },
          { label: 'TD+N dB', value: `${tdnDb.toFixed(2)} dB`, ...bar(tdnDb, 'ratio', 'dB') },
        ]
      : []),

    noiseFigure({ label: 'THD+N %', value: `${m.thdNPercent.toFixed(5)} %`, ...bar(thdNDb, 'ratio', 'dB') }),
    noiseFigure({ label: 'THD+N dB', value: `${thdNDb.toFixed(2)} dB`, ...bar(thdNDb, 'ratio', 'dB') }),
    noiseFigure({ label: 'THD+N dBr', value: `${thdNDbv.toFixed(2)} dBr`, ...bar(thdNDbv, 'level', 'dBV') }),
    noiseFigure({ label: 'THD+N dBV', value: `${thdNDbv.toFixed(2)} dBV`, ...bar(thdNDbv, 'level', 'dBV') }),
    // SINAD is THD+N turned over, the same arithmetic the THD sweeps' SINAD axis uses -- one
    // integral, so it is a noise figure like THD+N and reads n/a wherever THD+N does.
    noiseFigure({ label: 'SINAD dB', value: formatSinadDb(m.thdNPercent), ...bar(sinad, 'snr', 'dB') }),
    noiseFigure({ label: 'N+D dBr', value: `${thdNDbv.toFixed(2)} dBr`, ...bar(thdNDbv, 'level', 'dBV') }),
    noiseFigure({ label: 'N+D dBV', value: `${thdNDbv.toFixed(2)} dBV`, ...bar(thdNDbv, 'level', 'dBV') }),

    noiseFigure({ label: 'N-D dBr', value: `${noiseOnlyDbv.toFixed(2)} dBr`, ...bar(noiseOnlyDbv, 'level', 'dBV') }),
    noiseFigure({ label: 'N-D dBV', value: `${noiseOnlyDbv.toFixed(2)} dBV`, ...bar(noiseOnlyDbv, 'level', 'dBV') }),
    noiseFigure({ label: 'SNR dB', value: `${m.snrDb.toFixed(2)} dB`, ...bar(m.snrDb, 'snr', 'dB') }),
    noiseFigure({ label: 'SNR dBr', value: `${noiseOnlyDbv.toFixed(2)} dBr`, ...bar(noiseOnlyDbv, 'level', 'dBV') }),

    { label: 'Pk dBr', value: `${m.peakDbv.toFixed(2)} dBr`, ...bar(m.peakDbv, 'level', 'dBV') },
    { label: 'Pk dBV', value: `${m.peakDbv.toFixed(2)} dBV`, ...bar(m.peakDbv, 'level', 'dBV') },
    { label: 'Pk Vrms', value: formatVrms(peakVrms), ...bar(m.peakDbv, 'level', 'dBV') },
    { label: 'Pk Pwr', value: formatWatts(powerWatts(peakVrms, loadOhms), loadOhms) },

    { label: 'RMS dBr', value: `${m.totalRmsDbv.toFixed(2)} dBr`, ...bar(m.totalRmsDbv, 'level', 'dBV') },
    { label: 'RMS dBV', value: `${m.totalRmsDbv.toFixed(2)} dBV`, ...bar(m.totalRmsDbv, 'level', 'dBV') },
    { label: 'RMS dBu', value: `${dbvToDbu(m.totalRmsDbv).toFixed(2)} dBu`, ...bar(dbvToDbu(m.totalRmsDbv), 'level', 'dBu') },
    { label: 'RMS Volts', value: formatVrms(rmsVrms), ...bar(m.totalRmsDbv, 'level', 'dBV') },
    { label: 'RMS Pwr', value: formatWatts(powerWatts(rmsVrms, loadOhms), loadOhms) },

    ...noiseTiles,
  ]

  return tiles
}

// Multitone's comb is log-spaced over a fixed band the generator form doesn't expose as separate
// controls (see GeneratorChannelPanel.vue's "Fixed 5 Hz – 20 kHz band" note) — mirrored here from
// MultitoneGenerator.cs's own constants so the tile can be computed from the staged form alone,
// without waiting for DeviceStatus to report the server-derived comb (which goes silent on Stop —
// see useGeneratorStimulus.ts).
const MULTITONE_BAND_START_HZ = 5
const MULTITONE_BAND_END_HZ = 20_000

/** Tone count for a given tones-per-octave, matching MultitoneGenerator.Build's f_i = 5 * 2^(i/n) walk. */
export function multitoneToneCount(tonesPerOctave: number): number {
  if (!(tonesPerOctave >= 1)) return 0
  return Math.floor(tonesPerOctave * Math.log2(MULTITONE_BAND_END_HZ / MULTITONE_BAND_START_HZ)) + 1
}

/**
 * The single, channel-independent "Gen" summary tile (see GEN_METRIC_LABEL) — one tile
 * regardless of stimulus kind, computed from the staged generator form (useGeneratorStimulus.ts)
 * rather than from live tones, so it keeps showing the configured stimulus after Stop instead of
 * disappearing along with DeviceStatus's silenced generator state. Null for kinds with nothing
 * useful to summarise (no tones staged yet, or a kind with no UI of its own).
 */
export function generatorTile(
  kind: GeneratorKind,
  tones: GeneratorTone[],
  multitone: MultitoneSettings,
  noise: WhiteNoiseSettings,
  /** The shape block, and the rate it will be played at (which decides the quantised frequency). Both optional so the three older kinds' call sites are unchanged. */
  wave?: PeriodicWaveSettings,
  sampleRateHz?: number,
  burst?: ToneBurstSettings,
  dc?: DcLevelSettings,
  arbitrary?: ArbitrarySettings,
): MetricTile | null {
  switch (kind) {
    case 'Tones': {
      if (tones.length === 0) return null
      const value = tones.map((t) => `${t.freqHz.toFixed(3)} Hz, ${t.ampDbv.toFixed(2)} dBV`).join('\n')
      return { label: GEN_METRIC_LABEL, value }
    }
    case 'Multitone': {
      const count = multitoneToneCount(multitone.tonesPerOctave)
      return {
        label: GEN_METRIC_LABEL,
        value: `(${count} tones), ${MULTITONE_BAND_START_HZ} Hz - ${MULTITONE_BAND_END_HZ / 1000} kHz`,
      }
    }
    case 'WhiteNoise':
      return { label: GEN_METRIC_LABEL, value: `White noise, ${noise.levelDbv.toFixed(2)} dBV` }
    case 'Square':
    case 'Triangle':
    case 'Sawtooth':
    case 'Pulse': {
      if (!wave) return null
      // The played frequency when a rate is known, the typed one otherwise: the tile is a summary
      // of what is on the output, and the two differ by a few per cent at the top of the band.
      const freqHz = sampleRateHz ? waveEffectiveFreqHz(wave.freqHz, sampleRateHz) : wave.freqHz
      // The duty too, and only for the kind that has one -- a "50 %" beside a triangle would be
      // naming a setting that shape does not read.
      const duty =
        kind === 'Pulse'
          ? `, ${(sampleRateHz
              ? pulseEffectiveDutyPercent(wave.dutyPercent, wavePeriodFrames(wave.freqHz, sampleRateHz))
              : wave.dutyPercent
            ).toFixed(1)} %`
          : ''
      return {
        label: GEN_METRIC_LABEL,
        value: `${kind}, ${freqHz.toFixed(3)} Hz${duty}, ${wave.levelDbv.toFixed(2)} dBV rms`,
      }
    }
    case 'ToneBurst': {
      if (!burst) return null
      const freqHz = sampleRateHz ? waveEffectiveFreqHz(burst.freqHz, sampleRateHz) : burst.freqHz
      // Cycles rather than seconds, because that is what was set -- and the carrier's level, which
      // is what the burst reaches rather than what it averages.
      return {
        label: GEN_METRIC_LABEL,
        value: `Burst, ${freqHz.toFixed(3)} Hz, ${burst.cyclesOn} on / ${burst.cyclesOff} off, ${burst.levelDbv.toFixed(2)} dBV rms`,
      }
    }
    case 'DcLevel': {
      if (!dc) return null
      return { label: GEN_METRIC_LABEL, value: `DC, ${dc.volts.toFixed(4)} V` }
    }
    case 'Arbitrary': {
      if (!arbitrary?.path) return null
      // The file's name rather than its path: the tile is a few characters wide, and a path on a
      // bench is mostly folders. The panel above shows the whole of it.
      const name = arbitrary.path.split(/[\\/]/).pop() || arbitrary.path
      const loop = arbitrary.durationSeconds ? `, ${(arbitrary.durationSeconds * 1000).toPrecision(4)} ms loop` : ''
      return { label: GEN_METRIC_LABEL, value: `${name}${loop}, ${arbitrary.levelDbv.toFixed(2)} dBV rms` }
    }
    default:
      return null
  }
}

export interface SystemTilesInput {
  fftSize: number
  window: string
  averaging: AveragingMode
  averageCount: number
  /** How many spectra have contributed to the current average so far — see MetersFrame.averagesTaken. */
  averagesTaken: number | undefined
  inputRangeDbv: number | undefined
  binSizeHz: number | undefined
}

/**
 * Channel-independent Sys:* tiles, rendered once (see SystemMetricsPanel.vue). Averages moved out
 * of this grid into its own readout above the chart (see App.vue) — formatAveraging is what that
 * reads directly, not a Sys:* tile here anymore.
 */
export function systemTiles(input: SystemTilesInput): MetricTile[] {
  return [
    { label: 'Sys:FFT', value: formatFftSize(input.fftSize) },
    { label: 'Sys:Window', value: input.window },
    {
      label: 'Sys:FullScale',
      value: input.inputRangeDbv === undefined ? '—' : `${input.inputRangeDbv >= 0 ? '+' : ''}${input.inputRangeDbv} dBV`,
    },
    { label: 'Sys:Resolution', value: input.binSizeHz === undefined ? '—' : `${input.binSizeHz.toFixed(2)} Hz` },
  ]
}
