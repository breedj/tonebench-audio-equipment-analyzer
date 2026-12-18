/**
 * AES17 dynamic range, read off the FFT screen's own THD+N.
 *
 * <p>The method: play a tone 60 dB below the DUT's full scale, take out the tone, and measure what
 * is left — noise and distortion — over the audio band, usually A-weighted. The dynamic range is
 * full scale over that residual. Sixty dB down is what makes it a noise figure: the distortion of a
 * DUT at that level is far below its noise, while a DUT whose noise moves with the signal (an
 * undithered converter, a noise gate that has shut on silence) is caught where a no-signal SNR
 * would flatter it.</p>
 *
 * <p>Nothing here is a new measurement. The FFT screen's THD+N is the residual over the tone,
 * under the weighting and the band set in its Bandwidth &amp; weighting panel, so the residual is
 * the fundamental times THD+N, and the dynamic range is the full scale less that. What this adds is
 * the full-scale reference — a property of the DUT the analyzer cannot know — and the checks that
 * say whether the capture is the one the standard means.</p>
 */

/** The tone's level below full scale that AES17 measures at. */
export const AES17_TONE_DBFS = -60

/** How far the tone may sit from −60 dB FS before the reading is flagged. */
export const TONE_TOLERANCE_DB = 1

/** The band AES17 reads over: 20 Hz to 20 kHz. */
export const AES17_BAND_LO_HZ = 20
export const AES17_BAND_HI_HZ = 20000

export interface DynamicRangeInput {
  channel: number
  /** The tone as measured, dBV, and THD+N in % over the screen's band and weighting. */
  fundamentalDbv: number | null
  thdNPercent: number | null
}

export interface DynamicRangeChannel {
  channel: number
  /** Noise and distortion left with the tone taken out, dBV. */
  residualDbv: number
  /** Full scale over the residual, dB. */
  dynamicRangeDb: number
  /** The tone's level against full scale, dB; AES17 wants −60. */
  toneReFullScaleDb: number
  /** The tone is more than {@link TONE_TOLERANCE_DB} from −60 dB FS. */
  toneOff: boolean
}

export type DynamicRangeReading =
  | { kind: 'noFullScale' }
  | { kind: 'noReading' }
  | {
      kind: 'channels'
      channels: DynamicRangeChannel[]
      /** Inputs with no tone on them — THD+N of 100 % or more, the "tone" being no louder than what is left without it. */
      noTone: number[]
    }

export function dynamicRange(fullScaleDbv: number | null, inputs: readonly DynamicRangeInput[]): DynamicRangeReading {
  if (fullScaleDbv == null || !Number.isFinite(fullScaleDbv)) return { kind: 'noFullScale' }
  const channels: DynamicRangeChannel[] = []
  const noTone: number[] = []
  for (const input of inputs) {
    const { fundamentalDbv: tone, thdNPercent: thdN } = input
    if (tone == null || thdN == null || !Number.isFinite(tone) || !Number.isFinite(thdN) || thdN <= 0) continue
    // An input with nothing playing into it: the analyzer's "fundamental" is its loudest noise bin,
    // and full scale over its residual would be a number about nothing.
    if (thdN >= 100) {
      noTone.push(input.channel)
      continue
    }
    const residualDbv = tone + 20 * Math.log10(thdN / 100)
    const toneReFullScaleDb = tone - fullScaleDbv
    channels.push({
      channel: input.channel,
      residualDbv,
      dynamicRangeDb: fullScaleDbv - residualDbv,
      toneReFullScaleDb,
      toneOff: Math.abs(toneReFullScaleDb - AES17_TONE_DBFS) > TONE_TOLERANCE_DB,
    })
  }
  return channels.length > 0 ? { kind: 'channels', channels, noTone } : { kind: 'noReading' }
}

/**
 * Where the conditions differ from AES17's, one sentence each: a band other than 20 Hz – 20 kHz,
 * and mains hum left out of the integral, which no standard figure allows. The weighting is not
 * here — A-weighted and unweighted are both AES17 figures, and the unit says which.
 */
export function conditionNotes(bandLoHz: number | null, bandHiHz: number | null, mainsExcluded: boolean): string[] {
  const notes: string[] = []
  if (bandLoHz != null && bandHiHz != null && (Math.abs(bandLoHz - AES17_BAND_LO_HZ) > 1 || Math.abs(bandHiHz - AES17_BAND_HI_HZ) > 1))
    notes.push(`Read over ${formatHz(bandLoHz)} – ${formatHz(bandHiHz)}; AES17 reads over 20 Hz – 20 kHz (Bandwidth in the Bandwidth & weighting panel).`)
  if (mainsExcluded) notes.push('Mains hum is left out of the THD+N this is read from, which AES17 does not allow. Untick Exclude mains hum.')
  return notes
}

/** "dB A" under A-weighting, "dB" unweighted, and the weighting's own short name otherwise. */
export function dynamicRangeUnit(weightingQualifier: string | null): string {
  return weightingQualifier ? `dB ${weightingQualifier}` : 'dB'
}

/** The tone-level warning, or an empty string. */
export function toneOffNote(channel: DynamicRangeChannel): string {
  if (!channel.toneOff) return ''
  return `The tone is at ${signed(channel.toneReFullScaleDb)} dB FS; AES17 measures at −60 dB FS. Set the generator 60 dB below full scale.`
}

/** A level with a typographic minus, as the rest of the tab's prose writes one. */
export function signed(db: number): string {
  return db.toFixed(1).replace('-', '−')
}

function formatHz(hz: number): string {
  return hz >= 1000 ? `${Number((hz / 1000).toPrecision(3))} kHz` : `${Number(hz.toPrecision(3))} Hz`
}

// ---- The Dynamic range tab's alert and cards (design: docs/design/FFT · Ripple and Dynamic range
// tabs, 2026-12-18) ----

/** A tone this close to full scale is "at full scale" in the alert's headline. */
export const AT_FULL_SCALE_DB = 1

/** Above this the residual carries the DUT's distortion, and the card says the figure is THD+N. */
export const DISTORTION_REGION_DBFS = -20

export interface ToneAlert {
  /** The channel the alert is about: the first whose tone is off. */
  channel: number
  toneReFullScaleDb: number
  /** What to add to the generator, dB: −60 for a tone at full scale. Rounded to 0.1 dB. */
  correctionDb: number
  headline: string
  body: string
  /** The fix button's words. */
  action: string
}

/** The alert over the cards when a tone is not at −60 dB FS, or null. */
export function toneAlert(reading: DynamicRangeReading): ToneAlert | null {
  if (reading.kind !== 'channels') return null
  const off = reading.channels.find((c) => c.toneOff)
  if (!off) return null
  const tone = off.toneReFullScaleDb
  const correctionDb = Math.round((AES17_TONE_DBFS - tone) * 10) / 10
  const where =
    tone > AT_FULL_SCALE_DB
      ? 'above full scale'
      : tone >= -AT_FULL_SCALE_DB
        ? 'at full scale'
        : `at ${signed(tone)} dB FS`
  const by = `${Math.abs(correctionDb).toFixed(1).replace(/\.0$/, '')} dB`
  return {
    channel: off.channel,
    toneReFullScaleDb: tone,
    correctionDb,
    headline: `The tone is ${where}, so this is not an AES17 dynamic range`,
    body:
      tone > AES17_TONE_DBFS
        ? 'AES17 measures with the tone 60 dB below full scale, where what is left is the noise rather than the distortion.'
        : 'AES17 measures with the tone 60 dB below full scale; quieter than that, full scale over the residual is not the figure it defines.',
    action: correctionDb < 0 ? `Lower the generator by ${by}` : `Raise the generator by ${by}`,
  }
}

/** The line under a channel's figures: what a tone that is off makes of the figure. */
export function channelNote(channel: DynamicRangeChannel): string {
  if (!channel.toneOff) return ''
  if (channel.toneReFullScaleDb > DISTORTION_REGION_DBFS) {
    return `This near full scale the residual includes the DUT's distortion, so ${channel.dynamicRangeDb.toFixed(1)} dB is a THD+N figure, not the noise-limited range AES17 means.`
  }
  return toneOffNote(channel)
}

/** Where the tone sits on the alert's scale, −100 … 0 dB FS unless the tone lies outside it. */
export function toneScale(toneReFullScaleDb: number): { lo: number; hi: number; ticks: number[] } {
  const lo = Math.min(-100, Math.floor((toneReFullScaleDb - 10) / 20) * 20)
  const hi = Math.max(0, Math.ceil(toneReFullScaleDb / 20) * 20)
  const ticks: number[] = []
  for (let v = lo; v <= hi; v += 20) ticks.push(v)
  return { lo, hi, ticks }
}

/** The strip's one-line method, under the weighting in force. */
export function methodLine(weightingQualifier: string | null): string {
  const weighted = weightingQualifier === 'A' ? 'A-weighted' : weightingQualifier ? `weighted (${weightingQualifier})` : 'unweighted'
  return `AES17: a 997 Hz tone at −60 dB FS; DR is full scale over what is left with the tone taken out, ${weighted}`
}
