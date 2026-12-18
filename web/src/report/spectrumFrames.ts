import type { GeneratorKind, GeneratorTone, MeasurementDetail } from '../api/client'
import type { StimulusSummary } from '../metrics'
import { isWaveKind } from '../periodicWave'
import {
  StreamMsgType,
  type HarmonicMarker,
  type IntermodulationFrame,
  type IntermodulationProductFrame,
  type MainsLineFrame,
  type MainsLinesFrame,
  type MetersFrame,
  type MultitoneBandFrame,
  type MultitoneFrame,
  type NoiseFiguresFrame,
  type SpectrumFrame,
  type StreamChannel,
  type WeightingSpec,
} from '../streaming/protocol'
import {
  DEFAULT_RIPPLE_DIVIDER,
  DEFAULT_RIPPLE_SUPPLY_CHANNEL,
  clampRippleDivider,
  parseRippleSupplyChannel,
  type RippleSupplyChannel,
} from '../ripple/psrr'

/**
 * A stored FFT result's channels as the frames SpectrumChart draws live — so a report of a stored
 * result draws it as the measurement it was (the live colours, with its min/max band) and not as a
 * history overlay of some other measurement. The stored columns are the same decimated columns the
 * stream carries, so this is a repack, not a resample; the header's x0/dx are the span's ends,
 * which is all the chart reads them for.
 *
 * <p>Packed at the live spectrum frame's own stride, mean included: the stored column carries one
 * (the server decimates the full-resolution blob on demand, so it is computed the same way), and a
 * stored trace that could not draw the mean would be a history item the live trace can compare
 * against on one curve but not the other.</p>
 */
export function storedSpectrumFrames(detail: MeasurementDetail): Record<number, SpectrumFrame> {
  const frames: Record<number, SpectrumFrame> = {}
  for (const channel of detail.channelsData) {
    const columns = channel.columns
    if (columns.length === 0) continue

    const stride = 4
    const packed = new Float32Array(columns.length * stride)
    for (let i = 0; i < columns.length; i++) {
      packed[i * stride] = columns[i].freqHz
      packed[i * stride + 1] = columns[i].minDbv
      packed[i * stride + 2] = columns[i].maxDbv
      // A row stored before the mean existed has none; the max is the honest stand-in, since that
      // is the curve such a result was drawn as.
      packed[i * stride + 3] = columns[i].meanDbv ?? columns[i].maxDbv
    }

    const loFreqHz = columns[0].freqHz
    const hiFreqHz = columns[columns.length - 1].freqHz
    frames[channel.channel] = {
      header: {
        msgType: StreamMsgType.Spectrum,
        channel: channel.channel as StreamChannel,
        flags: 0,
        seq: 0,
        x0: loFreqHz,
        dx: hiFreqHz,
        nPoints: columns.length,
      },
      loFreqHz,
      hiFreqHz,
      columns: packed,
      stride,
      hasMeans: true,
    }
  }
  return frames
}

/**
 * A stored FFT result's metric rows as the meters frame the metric tiles and the harmonics table
 * read live — so a report of a stored result prints the same tiles, from the same formulas
 * (channelTiles), as the screen showed when it was saved. MeasurementSaveService writes one row per
 * meter (`thd_percent`, `snr_db`, `fundamental_dbv`, ...) and a `h{n}_hz`/`h{n}_dbc` pair per
 * harmonic; a channel saved without a fundamental has no rows and gets no frame. The other peaks
 * (`other_peak_{k}_hz`/`_dbc`, strongest first) and `averages_taken` are read where the result
 * stored them; one saved before they were kept has an empty table and a count of 0, as it always did.
 */
export function storedMetersFrames(detail: MeasurementDetail): Record<number, MetersFrame> {
  const frames: Record<number, MetersFrame> = {}
  const binSizeHz = detail.fftSize > 0 ? detail.sampleRateHz / detail.fftSize : 0

  for (const channel of detail.channelsData) {
    const m = channel.metrics
    if (typeof m.fundamental_hz !== 'number' || typeof m.fundamental_dbv !== 'number') continue

    const orders = Object.keys(m)
      .map((key) => /^h(\d+)_dbc$/.exec(key))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => Number(match[1]))
      .sort((a, b) => a - b)
    const harmonics: HarmonicMarker[] = orders.map((order) => ({
      freqHz: m[`h${order}_hz`] ?? m.fundamental_hz * order,
      dbc: m[`h${order}_dbc`],
    }))
    // The live frame's first entry is always the fundamental itself (see HarmonicsTable); a saved
    // list that starts at H2 gets it put back so the table reads the same.
    if (orders[0] !== 1) harmonics.unshift({ freqHz: m.fundamental_hz, dbc: 0 })

    frames[channel.channel] = {
      header: {
        msgType: StreamMsgType.Meters,
        channel: channel.channel as StreamChannel,
        flags: 0,
        seq: 0,
        x0: 0,
        dx: binSizeHz,
        nPoints: harmonics.length,
      },
      fundamentalFreqHz: m.fundamental_hz,
      binSizeHz,
      thdPercent: m.thd_percent ?? 0,
      thdNPercent: m.thd_n_percent ?? 0,
      snrDb: m.snr_db ?? 0,
      fundamentalDbv: m.fundamental_dbv,
      noiseFloorDbv: m.noise_floor_dbv ?? 0,
      peakDbv: m.peak_dbv ?? 0,
      totalRmsDbv: m.total_rms_dbv ?? 0,
      harmonics,
      otherPeaks: storedOtherPeaks(m),
      averagesTaken: m.averages_taken ?? 0,
      held: true,
    }
  }
  return frames
}

/** The `other_peak_{k}_hz`/`_dbc` rows, in their stored (strongest-first) order. */
function storedOtherPeaks(m: Record<string, number>): HarmonicMarker[] {
  const peaks: HarmonicMarker[] = []
  for (let k = 1; typeof m[`other_peak_${k}_hz`] === 'number' && typeof m[`other_peak_${k}_dbc`] === 'number'; k++) {
    peaks.push({ freqHz: m[`other_peak_${k}_hz`], dbc: m[`other_peak_${k}_dbc`] })
  }
  return peaks
}

/** The load a stored FFT result's power figures were divided by (`loadOhms`), or null where it predates storing one. */
export function storedLoadOhms(paramsJson: string | null | undefined): number | null {
  try {
    const parsed = paramsJson ? (JSON.parse(paramsJson) as { loadOhms?: unknown }) : null
    return typeof parsed?.loadOhms === 'number' && Number.isFinite(parsed.loadOhms) && parsed.loadOhms > 0 ? parsed.loadOhms : null
  } catch {
    return null
  }
}

/** The suspect bits a stored FFT capture was saved with (every channel carries the same), or 0. */
export function storedCaptureSuspect(detail: MeasurementDetail): number {
  for (const channel of detail.channelsData) {
    const bits = channel.metrics.suspect
    if (typeof bits === 'number' && bits !== 0) return bits
  }
  return 0
}

/**
 * A stored FFT result's `band_rms_dbv` / `noise_density_dbv_per_root_hz` rows as the noise frame
 * the tiles read live, with the channel's own stored ENBW and the weighting from the result's
 * params_json (passed in: the rows do not carry it). A result saved before the rows existed gets
 * no frame, and so no noise tiles -- a figure it never measured is not back-filled.
 *
 * <p><code>mains</code> comes from params_json for the same reason the weighting does, and matters
 * for the same reason: it is what puts the "hum excl." qualifier on a report's metric rows. A
 * result stored before the field existed had the hum in, which is what the default says.</p>
 */
export function storedNoiseFrames(
  detail: MeasurementDetail,
  weighting: WeightingSpec,
  band: { loHz: number; hiHz: number },
  mains: { mainsExcluded: boolean; mainsFrequencyHz: number } = { mainsExcluded: false, mainsFrequencyHz: 0 },
): Record<number, NoiseFiguresFrame> {
  const frames: Record<number, NoiseFiguresFrame> = {}
  for (const channel of detail.channelsData) {
    const m = channel.metrics
    if (typeof m.band_rms_dbv !== 'number' || typeof m.noise_density_dbv_per_root_hz !== 'number') continue
    frames[channel.channel] = {
      header: {
        msgType: StreamMsgType.NoiseFigures,
        channel: channel.channel as StreamChannel,
        flags: 0,
        seq: 0,
        x0: band.loHz,
        dx: band.hiHz,
        nPoints: 0,
      },
      measurementLoHz: band.loHz,
      measurementHiHz: band.hiHz,
      bandRmsDbv: m.band_rms_dbv,
      noiseDensityDbvPerRootHz: m.noise_density_dbv_per_root_hz,
      enbwHz: channel.enbwHz ?? 0,
      weighting,
      mainsExcluded: mains.mainsExcluded,
      mainsFrequencyHz: mains.mainsFrequencyHz,
      held: true,
    }
  }
  return frames
}

/**
 * A stored FFT result's `imd_*` metric rows as the intermodulation frame the IMD tiles and the
 * Intermodulation table read live — see MeasurementSaveService.IntermodulationMetrics for the
 * names. A channel saved without an IMD figure (no two-tone spec at the time) has no `imd_percent`
 * row and gets no frame. The method and max order are in the result's params_json
 * (`imdMethod`/`imdMaxOrder`), not in the rows, so they are passed in.
 */
export function storedIntermodulationFrames(
  detail: MeasurementDetail,
  analysis: { method: 'Smpte' | 'Ccif'; maxOrder: number },
): Record<number, IntermodulationFrame> {
  const frames: Record<number, IntermodulationFrame> = {}

  for (const channel of detail.channelsData) {
    const m = channel.metrics
    if (typeof m.imd_percent !== 'number' || typeof m.imd_tone_low_hz !== 'number' || typeof m.imd_tone_high_hz !== 'number') continue

    const perOrder = Object.keys(m)
      .map((key) => /^im(\d+)_percent$/.exec(key))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => ({ order: Number(match[1]), percent: m[match[0]] }))
      .sort((a, b) => a.order - b.order)

    const products: IntermodulationProductFrame[] = []
    for (let i = 0; typeof m[`imd_p${i}_hz`] === 'number'; i++) {
      products.push({
        freqHz: m[`imd_p${i}_hz`],
        dbv: m[`imd_p${i}_dbv`] ?? 0,
        dbc: m[`imd_p${i}_dbc`] ?? 0,
        m: m[`imd_p${i}_m`] ?? 0,
        n: m[`imd_p${i}_n`] ?? 0,
        order: m[`imd_p${i}_order`] ?? 0,
      })
    }

    frames[channel.channel] = {
      header: {
        msgType: StreamMsgType.Intermodulation,
        channel: channel.channel as StreamChannel,
        flags: 0,
        seq: 0,
        x0: m.imd_tone_low_hz,
        dx: m.imd_tone_high_hz,
        nPoints: products.length,
      },
      toneLowHz: m.imd_tone_low_hz,
      toneHighHz: m.imd_tone_high_hz,
      method: analysis.method,
      maxOrder: analysis.maxOrder,
      toneLowDbv: m.imd_tone_low_dbv ?? 0,
      toneHighDbv: m.imd_tone_high_dbv ?? 0,
      imdPercent: m.imd_percent,
      sineEquivalentDbv: m.imd_sine_equivalent_dbv ?? 0,
      combinedRmsDbv: m.imd_combined_rms_dbv ?? 0,
      referenceDbv: m.imd_reference_dbv ?? 0,
      perOrder,
      products,
      held: true,
    }
  }
  return frames
}

/**
 * A stored FFT result's `mt_*` / `tdn_*` metric rows as the multitone frame the TD+N tiles and the
 * Multitone table read live — see MeasurementSaveService.MultitoneMetrics for the names. A channel
 * saved without a comb playing has no `tdn_percent` row and gets no frame. A gap with no `mt_b{i}_*`
 * rows was unresolved when saved (the save writes none for those), and reads back that way.
 */
export function storedMultitoneFrames(detail: MeasurementDetail): Record<number, MultitoneFrame> {
  const frames: Record<number, MultitoneFrame> = {}

  for (const channel of detail.channelsData) {
    const m = channel.metrics
    if (typeof m.tdn_percent !== 'number' || typeof m.mt_tone_count !== 'number') continue

    const tones: { freqHz: number; dbv: number }[] = []
    for (let i = 0; i < m.mt_tone_count && typeof m[`mt_t${i}_hz`] === 'number'; i++) {
      tones.push({ freqHz: m[`mt_t${i}_hz`], dbv: m[`mt_t${i}_dbv`] ?? 0 })
    }

    const bandCount = typeof m.mt_band_count === 'number' ? m.mt_band_count : Math.max(0, tones.length - 1)
    const bands: MultitoneBandFrame[] = []
    for (let i = 0; i < bandCount; i++) {
      const resolved = typeof m[`mt_b${i}_hz`] === 'number'
      bands.push({
        resolved,
        highestFreqHz: resolved ? m[`mt_b${i}_hz`] : 0,
        highestDbv: resolved ? (m[`mt_b${i}_dbv`] ?? 0) : 0,
        highestDbr: resolved ? (m[`mt_b${i}_dbr`] ?? 0) : 0,
        dnDbr: resolved ? (m[`mt_b${i}_dn_dbr`] ?? 0) : 0,
      })
    }

    const combDbv = typeof m.mt_comb_dbv === 'number' ? m.mt_comb_dbv : 0
    const tdn = m.tdn_percent / 100
    frames[channel.channel] = {
      header: {
        msgType: StreamMsgType.Multitone,
        channel: channel.channel as StreamChannel,
        flags: 0,
        seq: 0,
        x0: combDbv,
        dx: tdn,
        nPoints: tones.length,
      },
      combDbv,
      tdn,
      resolvedBands: typeof m.mt_resolved_bands === 'number' ? m.mt_resolved_bands : bands.filter((b) => b.resolved).length,
      tones,
      bands,
      held: true,
    }
  }
  return frames
}

/** One channel of a stored gen_json, as far as these readers look at it. */
interface StoredGeneratorChannel {
  enabled?: boolean
  kind?: GeneratorKind
  tones?: unknown[]
  wave?: { dutyPercent?: number }
}

/**
 * A channel's tones in the client's shape. **gen_json is the device's own GeneratorConfig**
 * (MeasurementSaveService serializes it as it is), so a tone on disk is `frequencyHz` and
 * `amplitudeDbv` -- not the `freqHz`/`ampDbv` of the endpoints' request and response records. These
 * readers looked for the short names from 2026-09-19 until 2026-12-18, so on every real saved result
 * a report printed no Gen row, gave the Gain tile no tones, never carried the expected fundamental
 * and handed the Ripple section no tones to keep apart from the mains lines, while their tests,
 * built with the short names, passed. Both spellings are read, the short one being what those
 * fixtures and any hand-written gen_json hold.
 */
function storedTones(channel: StoredGeneratorChannel | undefined): GeneratorTone[] {
  const out: GeneratorTone[] = []
  for (const raw of channel?.tones ?? []) {
    const t = raw as { frequencyHz?: unknown; amplitudeDbv?: unknown; freqHz?: unknown; ampDbv?: unknown } | null
    const freqHz = t?.frequencyHz ?? t?.freqHz
    const ampDbv = t?.amplitudeDbv ?? t?.ampDbv
    if (typeof freqHz === 'number' && typeof ampDbv === 'number') out.push({ freqHz, ampDbv })
  }
  return out
}

/** The generator tones a stored result ran with, from its `genJson` — the left channel's, which the Gain tile reads. */
export function storedGeneratorTones(genJson: string | null): GeneratorTone[] {
  if (!genJson) return []
  try {
    const parsed = JSON.parse(genJson) as { left?: StoredGeneratorChannel; right?: StoredGeneratorChannel }
    const left = storedTones(parsed.left)
    return left.length ? left : storedTones(parsed.right)
  } catch {
    return []
  }
}

/**
 * The stimulus a stored result was captured against, from the same `genJson` — the kind plus how
 * many tones it played, which is all metrics.ts's noiseFigureCaveat needs to decide whether that
 * result's noise figures had a single fundamental to reference. `tones` is the *effective* list
 * MeasurementSaveService wrote (ChannelGeneratorConfig.Tones), so a Multitone capture's comb is
 * already expanded here and needs no re-derivation. Null when the result records no generator at
 * all, which leaves every tile showing its number exactly as it always did.
 */
export function storedStimulus(genJson: string | null): StimulusSummary | null {
  if (!genJson) return null
  try {
    const parsed = JSON.parse(genJson) as { left?: StoredGeneratorChannel; right?: StoredGeneratorChannel }
    // The enabled channel with tones, as storedGeneratorTones picks it — both channels play the
    // same stimulus (GeneratorPanel.vue), so either answers for the pair.
    const channel = storedTones(parsed.left).length ? parsed.left : (parsed.right ?? parsed.left)
    const tones = storedTones(channel)
    if (!channel?.kind && tones.length === 0) return null
    // A gen_json that records tones but no kind is a plain tone list — `kind` is init-only with
    // Tones as its default, so that is what such a capture played.
    const kind = channel?.kind ?? 'Tones'
    // The kinds that are not a tone list are counted the way metrics.ts's stimulusSummary counts
    // them, so a report and the screen it was saved from give the same caveat -- noiseFigureKinds.test.ts
    // reads every kind through both. A pulse carries its duty, its THD+N figure moving with it.
    if (isWaveKind(kind)) {
      return { kind, toneCount: 1, ...(kind === 'Pulse' ? { dutyPercent: channel?.wave?.dutyPercent } : {}) }
    }
    if (kind === 'ToneBurst') return { kind, toneCount: 1 }
    if (kind === 'Arbitrary' || kind === 'DcLevel') return { kind, toneCount: 0 }
    // The expected fundamental, on the same terms as the live path (StimulusSummary.fundamentalHz):
    // one plain sine on its own and nothing else. Better than the live path's figure, in fact —
    // this list is the *effective*, bin-snapped one MeasurementSaveService wrote, where the staged
    // one is whatever was typed. And this is the reading most in need of it: a result opened months
    // later has nobody left who remembers what was on the bench.
    const fundamentalHz =
      kind === 'Tones' && tones.length === 1 && Number.isFinite(tones[0]?.freqHz) && tones[0].freqHz > 0
        ? tones[0].freqHz
        : undefined
    return { kind, toneCount: tones.length, ...(fundamentalHz === undefined ? {} : { fundamentalHz }) }
  } catch {
    return null
  }
}

/**
 * A stored FFT result's `mains_*` rows as the frames the Ripple tab reads live — see
 * MeasurementSaveService.MainsLineMetrics for the names. A channel saved before the lines were
 * read has no `mains_hz` row and gets no frame, so a report of it has no Ripple section rather
 * than one reading "no ripple". A record too coarse to resolve the lines was saved with no line
 * rows at all, and reads back unresolved.
 */
export function storedMainsLineFrames(detail: MeasurementDetail): Record<number, MainsLinesFrame> {
  const frames: Record<number, MainsLinesFrame> = {}
  for (const channel of detail.channelsData) {
    const m = channel.metrics
    if (typeof m.mains_hz !== 'number' || typeof m.mains_bin_hz !== 'number') continue
    const lines: MainsLineFrame[] = []
    for (let order = 1; typeof m[`mains_l${order}_hz`] === 'number'; order++) {
      lines.push({
        order,
        freqHz: m[`mains_l${order}_hz`],
        dbv: m[`mains_l${order}_dbv`] ?? -300,
        floorDbv: m[`mains_l${order}_floor_dbv`] ?? -300,
      })
    }
    const requiredBinHz = m.mains_hz / MAINS_LINE_MIN_SPACING_BINS
    frames[channel.channel] = {
      header: {
        msgType: StreamMsgType.MainsLines,
        channel: channel.channel as StreamChannel,
        flags: 0,
        seq: 0,
        x0: m.mains_hz,
        dx: m.mains_bin_hz,
        nPoints: lines.length,
      },
      mainsHz: m.mains_hz,
      binSizeHz: m.mains_bin_hz,
      resolved: lines.length > 0,
      requiredBinHz,
      lines,
      held: true,
    }
  }
  return frames
}

/** The server's MainsLineAnalyzer.MinSpacingBins: a line needs this many bins to the next. */
const MAINS_LINE_MIN_SPACING_BINS = 32

/** Every tone either generator channel played in a stored result, from its `genJson` — what a mains line must not be mistaken for. */
export function storedToneFreqsHz(genJson: string | null): number[] {
  if (!genJson) return []
  try {
    const parsed = JSON.parse(genJson) as { left?: StoredGeneratorChannel; right?: StoredGeneratorChannel }
    const out: number[] = []
    for (const side of [parsed.left, parsed.right]) {
      if (side?.enabled === false) continue
      for (const tone of storedTones(side)) out.push(tone.freqHz)
    }
    return out
  } catch {
    return []
  }
}

/**
 * The Dynamic range tab's full scale for a stored result: the first of `sources` that states one —
 * the result's own params, then its measurement's, as for the Ripple settings — else null.
 */
export function storedDynamicRangeFullScale(...sources: (string | null | undefined)[]): number | null {
  for (const source of sources) {
    try {
      const value = source ? (JSON.parse(source) as { chartDynamicRangeFullScaleDbv?: unknown }).chartDynamicRangeFullScaleDbv : null
      if (typeof value === 'number' && Number.isFinite(value)) return value
    } catch {
      // Not JSON: no answer from this source.
    }
  }
  return null
}

/**
 * The Ripple tab's two settings for a stored result: the first of `sources` that states each one,
 * then the screen's defaults. Pass the result's own params first and its measurement's second — a
 * result is saved with no display fields (they belong to the measurement that owns it, as every
 * display field does), so in practice the measurement's answer.
 */
export function storedRippleSettings(...sources: (string | null | undefined)[]): { supplyChannel: RippleSupplyChannel; divider: number } {
  let supplyChannel: RippleSupplyChannel | null = null
  let divider: number | null = null
  for (const source of sources) {
    let parsed: { chartRippleSupplyChannel?: unknown; chartRippleDivider?: unknown } | null = null
    try {
      parsed = source ? JSON.parse(source) : null
    } catch {
      parsed = null
    }
    if (supplyChannel === null && (parsed?.chartRippleSupplyChannel === 0 || parsed?.chartRippleSupplyChannel === 1))
      supplyChannel = parseRippleSupplyChannel(parsed.chartRippleSupplyChannel)
    if (divider === null && typeof parsed?.chartRippleDivider === 'number') divider = clampRippleDivider(parsed.chartRippleDivider)
  }
  return { supplyChannel: supplyChannel ?? DEFAULT_RIPPLE_SUPPLY_CHANNEL, divider: divider ?? DEFAULT_RIPPLE_DIVIDER }
}
