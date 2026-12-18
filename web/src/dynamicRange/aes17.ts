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
