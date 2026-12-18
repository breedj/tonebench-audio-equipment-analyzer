import { ref } from 'vue'
import {
  api,
  type HarmonicCurveJson,
  type ImpulseTraceJson,
  type MeasurementDetail,
  type MeasurementFilter,
  type MeasurementSummary,
  type PotTrackingStoredResult,
  type MonitorStoredResult,
  type InputNoiseStoredResult,
  type CmrrStoredResult,
  type WowFlutterStoredResult,
  type SaveMeasurementRequest,
  type SaveRunRequest,
  type ScopeRecordResponse,
  type StoredResponsePreviewPoint,
  type StoredResponseTrace,
  type StoredSweepPoint,
  type ThdMethodName,
  type ThdSweepPoint,
  type NoiseBands,
  type UpdateMeasurementRequest,
} from '../api/client'
import { THIRD_OCTAVE_CENTRES_HZ } from '../sweep/noiseModulation'
import {
  isCrosstalkKind,
  isFrequencyResponseKind,
  isOutputImpedanceKind,
  isImdSweepKind,
  isImpedanceKind,
  isOscilloscopeKind,
  isImpulseResponseKind,
  isPotTrackingKind,
  isMonitorKind,
  isInputNoiseKind,
  isCmrrKind,
  isWowFlutterKind,
  isSteppedResponseKind,
  isSweepKind,
} from '../measurements/kinds'
import { toImdSweepPoints } from '../imd/points'
import { sweepEndFreqHzFromParams, sweepMethodFromParams, type SweepTraceFamily } from '../sweep/points'
import type { ResponsePreviewPoint, ResponseTrace } from './useFrequencyResponse'
import type { ImpedanceTrace } from './useImpedance'
import { useTrash } from './useTrash'
import { overlaysNeedingFetch, shouldApplyFetch, type SpectrumWindow } from '../measurements/overlayZoom'

/**
 * There is no limit on how many history items may be shown at once (Joost, 2026-12-06). There was
 * one, three per kind, and it existed only so that every visible overlay had a colour or dash of
 * its own (spectrumOverlayColors' FFT_OVERLAY_COLORS, sweepOverlayStyles' SWEEP_OVERLAY_DASH,
 * runTint's RUN_TINTS). Those tables now carry eight history slots each, and past that a style
 * wraps around and repeats -- two curves sharing a style, which is the reader's call to make
 * rather than a checkbox that refuses.
 */

export interface OverlayEntry {
  /** Same as the underlying measurement_result id — re-adding an already-loaded result is a no-op, not a duplicate. */
  id: number
  detail: MeasurementDetail
  visible: boolean
  /**
   * A sweep result's stored points, in the same shape the live sweep produces — so ThdSweepChart
   * plots a stored sweep through exactly the code path it plots the running one with. Undefined
   * for an FFTSpectrum result, whose trace lives in `detail.channelsData` instead.
   */
  sweepPoints?: ThdSweepPoint[]

  /**
   * How a stored sweep's harmonics were referenced, off its as-run params_json — which of a point's
   * two sets of figures the chart draws for this run. Conventional for a row written before the
   * method existed. Only meaningful alongside `sweepPoints`.
   */
  sweepMethod?: ThdMethodName

  /** Which sweep a stored run is — decides its trace labels on the chart (THD/D2.. or IMD/IM2..). See imd/points.ts. */
  sweepFamily?: SweepTraceFamily

  /** The end frequency a stored sweep was asked for, or null when its params_json does not say. A normalized sweep measured past it. */
  sweepEndFreqHz?: number | null

  /**
   * A frequency-response result's stored curves, in the same shape the live measurement produces —
   * so FrequencyResponseChart draws a stored response through exactly the code path it draws the
   * running one with. Undefined for every other kind.
   */
  responseTraces?: ResponseTrace[]

  /**
   * A stored oscilloscope capture, in the same shape the live record arrives in — a reference
   * trace, drawn by the code that draws the live one.
   *
   * <p><b>Re-fetched when the drawn window moves</b>, unlike every other field here: a scope
   * overlay is a slice of a record rather than a complete curve, so it has to be cut from the same
   * stretch of time as the live trace or the two are of different moments. See
   * <code>setScopeOverlayWindow</code>.</p>
   */
  scopeRecord?: ScopeRecordResponse | null

  /**
   * A stored potentiometer-tracking run, binned again by the analyzer from its records with the
   * reference and margin it was measured with. Undefined for every other kind.
   */
  potTracking?: PotTrackingStoredResult

  /** A stored monitor run's readings. Undefined for every other kind. */
  monitor?: MonitorStoredResult
  /** A stored input-noise run's curves and readings. Undefined for every other kind. */
  inputNoise?: InputNoiseStoredResult
  /** A stored CMRR run's curves. Undefined for every other kind. */
  cmrr?: CmrrStoredResult
  /** A stored wow and flutter run, re-analysed from its stored deviation. Undefined for every other kind. */
  wowFlutter?: WowFlutterStoredResult

  /**
   * A stepped-sine response result's per-point captures, in the shape the live run holds them — so
   * the preview charts draw a stored run through the same code path. Undefined for every kind that
   * stores none: a chirp has no points, and nor does a stepped run saved before these were
   * recorded, which reads back as an empty list.
   */
  responsePreviews?: ResponsePreviewPoint[]

  /**
   * An impulse-response result's waveform, gated and decimated server-side into exactly the shape
   * the live measurement produces — so ImpulseResponseChart draws a stored impulse through the same
   * code path it draws the running one with. Undefined for every other kind, and null for an impulse
   * result that stored no trace.
   *
   * <p>Its own fetch, unlike the gated magnitude beside it: the impulse is not a response_trace row,
   * it comes from `/measurements/{id}/impulse-trace`.</p>
   */
  impulseTrace?: ImpulseTraceJson | null

  /**
   * An impulse-response result's harmonic distortion curves, so the Harmonics view can draw a stored
   * run beside the live one. Undefined for every other kind.
   *
   * <p>They come from `/measurements/{id}/impulse`, which also carries the full-resolution impulse —
   * about 1.2 MB for a 131072-sample record. That is the only endpoint holding the curves, and this
   * server is bound to loopback by design, so the cost is a local copy rather than a download.</p>
   */
  harmonicCurves?: HarmonicCurveJson[]

  /**
   * An impedance result's stored curve. Read through the same endpoint as a response — impedance
   * lives in the same `response_trace` rows — but kept in its own field because the units differ:
   * these magnitudes are dB relative to 1 ohm, not a gain, and putting them on a dB axis would draw
   * a plausible curve that means nothing.
   */
  impedanceTraces?: ImpedanceTrace[]

  /**
   * The zoom window `detail.channelsData` was decimated over, or undefined/null for the whole
   * span — which is how an overlay starts, since `addOverlay` fetches the detail unwindowed.
   * Written by `setOverlayWindow`; the chart never reads it, it is only how this store knows
   * whether an overlay's columns already answer the window the chart is on.
   */
  spectrumWindow?: SpectrumWindow | null
}

/**
 * A stored point's previews back into the shape a live point has — one entry per input, which is
 * how the rail reads them, where the stored row nests both inputs under one frequency.
 *
 * <p>A channel with neither capture is dropped rather than kept with two nulls: that is a channel
 * the run did not process, and an entry for it would put an empty chart on screen where there
 * should be none.</p>
 */
function toResponsePreviewPoint(stored: StoredResponsePreviewPoint): ResponsePreviewPoint[] {
  return Object.entries(stored.byChannel)
    .map(([channel, kinds]) => ({
      channel: Number(channel),
      freqHz: stored.freqHz,
      previewFft: kinds.fft ?? null,
      previewScope: kinds.scope ?? null,
    }))
    .filter((p) => p.previewFft !== null || p.previewScope !== null)
}

/**
 * A saved response's rows back into the shape the live measurement produces. The stored kind is
 * lower-case (`response_trace.kind`, mirroring the SQL) while the wire and the UI use the enum
 * names, so this is where the two conventions meet — one place rather than at every read site.
 */
export function toResponseTraces(stored: StoredResponseTrace[]): ResponseTrace[] {
  function kindOf(stored: string): ResponseTrace['kind'] {
    const kind = kinds[stored]
    if (!kind) throw new Error(`Unknown response trace kind '${stored}'.`)
    return kind
  }
  const kinds: Record<string, ResponseTrace['kind']> = {
    left: 'Left',
    right: 'Right',
    gain: 'Gain',
    xtalk_l2r: 'CrosstalkLeftToRight',
    xtalk_r2l: 'CrosstalkRightToLeft',
  }

  return stored.map((trace) => ({
    // No fallback: a row of a kind this table does not know would otherwise be drawn as gain —
    // which is exactly what a crosstalk row would have become before its kinds were added here.
    kind: kindOf(trace.kind),
    startFreqHz: trace.startHz,
    endFreqHz: trace.endHz,
    freqHz: trace.freqHz,
    magnitudeMinDb: trace.magnitudeMinDb,
    magnitudeMaxDb: trace.magnitudeMaxDb,
    phaseDeg: trace.phaseDeg,
    coherence: trace.coherence,
    // Null on a result saved before the delays were recorded (migration 012), and kept null: a
    // derivative of the decimated phase is not the curve the live screen showed.
    groupDelayS: trace.groupDelayS ?? null,
    phaseDelayS: trace.phaseDelayS ?? null,
    // The stored rows keep the two corner frequencies and their clamped flags but not the width,
    // which is exactly their difference — recomputed here rather than stored twice and able to
    // disagree.
    // The drop and its symmetry are the row's own convention rather than stored columns: bw1_* is
    // always the ±1 dB reading and bw3_* the −3 dB one. See ResponseBandwidth server-side, which
    // explains why that is safe for rows written before symmetric searching existed.
    oneDb: {
      dropDb: 1,
      symmetric: true,
      lowerHz: trace.oneDb.lowerHz,
      upperHz: trace.oneDb.upperHz,
      bandwidthHz: Math.max(0, trace.oneDb.upperHz - trace.oneDb.lowerHz),
      lowerClamped: trace.oneDb.lowerClamped,
      upperClamped: trace.oneDb.upperClamped,
    },
    threeDb: {
      dropDb: 3,
      symmetric: false,
      lowerHz: trace.threeDb.lowerHz,
      upperHz: trace.threeDb.upperHz,
      bandwidthHz: Math.max(0, trace.threeDb.upperHz - trace.threeDb.lowerHz),
      lowerClamped: trace.threeDb.lowerClamped,
      upperClamped: trace.threeDb.upperClamped,
    },
    peakDb: trace.peakDb,
    peakFreqHz: trace.peakHz,
    // Null on a result saved before the reference was recorded. It is left null rather than
    // back-filled with peakDb: those rows were peak-referenced, but a build that did not record it
    // may also have searched differently, and quoting a reference on that claim would be
    // asserting something the row does not say.
    referenceDb: trace.referenceDb,
    referenceMode: trace.referenceMode,
    // A stored trace has no fallback flag: what it was actually referenced to is in referenceMode,
    // which is the only thing the reader can act on afterwards.
    referenceFellBackToPeak: false,
  }))
}

/**
 * An amplitude-sweep point's `nb*` rows (MeasurementSaveService.NoiseBandMetrics) back into its
 * noise bands, or null for a point saved without them. A band with no row was saved with no level.
 */
export function storedNoiseBands(metrics: Record<string, number>): NoiseBands | null {
  if (!('nb_enbw_bins' in metrics)) return null
  const dbv: (number | null)[] = []
  const bins: number[] = []
  for (let i = 0; i < THIRD_OCTAVE_CENTRES_HZ.length; i++) {
    dbv.push(`nb${i}_dbv` in metrics ? metrics[`nb${i}_dbv`] : null)
    bins.push(`nb${i}_bins` in metrics ? metrics[`nb${i}_bins`] : 0)
  }
  return { dbv, bins, enbwBins: metrics.nb_enbw_bins }
}

/**
 * A saved sweep's metric rows back into sweep points. The metric names are the ones
 * MeasurementSaveService.BuildSweepMetrics writes; a name the save didn't record (a harmonic above
 * Nyquist at that frequency) becomes NaN, which ThdSweepChart already renders as a gap rather than
 * a plunge to the axis floor.
 */
export function toSweepPoints(stored: StoredSweepPoint[]): ThdSweepPoint[] {
  const points: ThdSweepPoint[] = []
  for (const point of stored) {
    for (const [channel, metrics] of Object.entries(point.metricsByChannel)) {
      const value = (name: string) => (name in metrics ? metrics[name] : Number.NaN)

      // D2..D5, stopping at the first one this frequency has no row for — the save writes them in
      // order and stops at the highest harmonic actually found, so a gap can only be the end.
      const harmonicPercent: number[] = []
      for (let order = 2; order <= 5; order++) {
        if (!(`h${order}_percent` in metrics)) break
        harmonicPercent.push(metrics[`h${order}_percent`])
      }

      const previews = point.previewsByChannel?.[Number(channel)]

      points.push({
        freqHz: point.freqHz,
        channel: Number(channel),
        fundamentalDbv: value('fundamental_dbv'),
        gainDb: value('gain_db'),
        powerWatt: value('power_watt'),
        thdPercent: value('thd_percent'),
        thdNPercent: value('thd_n_percent'),
        snrDb: value('snr_db'),
        harmonicPercent,
        d6PlusPercent: value('d6plus_percent'),
        noisePercent: value('noise_percent'),
        // Absent from sweeps saved before the amplitude axis existed. NaN rather than 0 there: 0 dBV
        // is a real level, and an overlay plotted at 1 V that was actually measured at 20 mV is
        // worse than one the chart drops.
        generatorDbv: value('generator_dbv'),
        previewFft: previews?.fft ?? null,
        previewScope: previews?.scope ?? null,
        // The frequency-normalized figures. Written only where they existed (a conventional
        // sweep has none; a normalized one has none near the top of its extended grid), so
        // absent reads back as null and the chart draws a gap, exactly as it does live.
        normalizedThdPercent: 'nthd_percent' in metrics ? metrics.nthd_percent : null,
        normalizedHarmonicPercent: [2, 3, 4, 5].map((order) =>
          `nh${order}_percent` in metrics ? metrics[`nh${order}_percent`] : null,
        ),
        normalizedD6PlusPercent: 'nd6plus_percent' in metrics ? metrics.nd6plus_percent : null,
        // Written only for a flagged point (MeasurementSaveService.SuspectMetric), so absent is clean.
        suspect: 'suspect' in metrics ? metrics.suspect : 0,
        noiseBands: storedNoiseBands(metrics),
        inputRangeDbv: 'input_range_dbv' in metrics ? metrics.input_range_dbv : null,
      })
    }
  }
  return points
}

// Module-level singleton, same pattern as useSpectrumConfig.ts / useProjects.ts — the history
// panel, the overlay list, and the chart all need to see the same state.
const items = ref<MeasurementSummary[]>([])
const filter = ref<MeasurementFilter>({})
const overlays = ref<OverlayEntry[]>([])

/**
 * The history items each measurement had checked when it was switched away from, by measurement
 * type id, in the order they were checked — see `switchOverlays`. Ids rather than the loaded
 * entries: an entry carries whatever zoom window its spectrum was last fetched for and whatever
 * name the result had then, and fetching it again on return is exactly what ticking it does.
 * Module-level and not a ref, nothing rendering from it. Type ids are per project file (every
 * project's first measurement is id 1), so this is emptied whenever the project changes.
 */
const parkedSelections = new Map<number, number[]>()

/** The restore in flight, so a switch that lands before it finishes parks the whole list rather than the half loaded so far. */
let restoring: { typeId: number; ids: number[] } | null = null
let switchGeneration = 0
// The zoom window the FFT chart is on, so a spectrum fetch that lands late can tell whether it is
// still wanted. Not a ref: nothing renders from it, and it is read at the moment a promise
// resolves rather than during a render.
let overlayWindow: SpectrumWindow | null = null

// The window scope references are cut to -- see setScopeOverlayWindow. Module-level like `overlays`
// and `overlayWindow`, and for their reason: App.vue sets it, and the History panel's own
// useMeasurements() is what fetches a reference when it is ticked. Inside the function each caller
// had its own copy, so a reference ticked on a zoomed chart was fetched whole by the panel's copy,
// which had never been told the window, and stayed whole until the window next moved.
let scopeOverlayWindow: { fromS: number; toS: number } | null = null
let scopeOverlayColumns: number | undefined
let scopeOverlayKey = ''
const error = ref<string | null>(null)

/**
 * How many overlays of `kind` are currently drawn -- the count the History rail shows. Scoped per kind (rather than a single computed over the whole list) because `overlays` is one
 * shared singleton behind both the sweep and FFT screens: a result loaded on one screen stays
 * loaded, hidden and harmless, when you switch to the other, and a global cap would let 3 checked
 * THD history items silently block every FFT overlay from ever being shown at all.
 *
 * A plain function rather than a computed, since it needs a parameter — but it reads `overlays`
 * inside, so it stays reactive wherever it's called from a template or another computed.
 */
function visibleOverlayCount(kind: string): number {
  return overlays.value.filter((o) => o.visible && o.detail.kind === kind).length
}

/**
 * Stored impedance rows as the UI's own curve shape. The `kind` strings are the storage layer's
 * ('z', 'z_open', 'z_short'); anything else in the result belongs to another measurement and is
 * dropped rather than drawn on an ohms axis.
 */
export function toImpedanceTraces(traces: StoredResponseTrace[]): ImpedanceTrace[] {
  const kinds: Record<string, ImpedanceTrace['kind']> = {
    z: 'Impedance',
    z_open: 'OpenCal',
    z_short: 'ShortCal',
    // An output-impedance result's Zout row: an impedance curve to draw and read (ohms in dB); the
    // result's own kind says what it is of. Its gain rows are response rows and are not overlaid.
    zout: 'Impedance',
  }

  return traces
    .filter((t) => kinds[t.kind] !== undefined)
    .map((t) => ({
      kind: kinds[t.kind],
      startFreqHz: t.startHz,
      endFreqHz: t.endHz,
      freqHz: t.freqHz,
      magnitudeMinDbOhms: t.magnitudeMinDb,
      magnitudeMaxDbOhms: t.magnitudeMaxDb,
      phaseDeg: t.phaseDeg,
      coherence: t.coherence,
      peakDbOhms: t.peakDb,
      peakFreqHz: t.peakHz,
    }))
}

export function useMeasurements() {
  async function load() {
    try {
      const response = await api.listMeasurements(filter.value)
      items.value = response.items
      error.value = null
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /** Saves the pipeline's currently retained (stopped) snapshot; throws on 409 (still acquiring, or nothing captured). */
  async function save(req: SaveMeasurementRequest) {
    try {
      const detail = await api.saveMeasurement(req)
      await load()
      error.value = null
      return detail
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /**
   * Saves the last completed sweep. A separate call from save() because the server reads a
   * different source (the sweep runner's points, not the spectrum pipeline's retained trace) and
   * writes a different row shape — but it lands in the same result list, so it reloads it too.
   */
  async function saveSweep(req: SaveRunRequest) {
    try {
      const result = await api.saveSweep(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /** The IMD sweep's counterpart of saveSweep — its own runner, so its own endpoint; the same result list. */
  async function saveImdSweep(req: SaveRunRequest) {
    try {
      const result = await api.saveImdSweep(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /**
   * A frequency-response result is built from the response runner's own curves, not from the
   * pipeline's retained spectrum, so it saves through its own endpoint — the same split as
   * `saveSweep`, and for the same reason.
   *
   * The two response kinds have a runner each, so the *save* has to name which one even though the
   * rows it writes are identical. Reading back does not: a stored response is a stored response,
   * which is why `isFrequencyResponseKind` covers both everywhere else.
   */
  async function saveResponse(
    req: SaveRunRequest,
    kind?: string | null,
  ) {
    try {
      const result = isSteppedResponseKind(kind)
        ? await api.saveSteppedResponse(req)
        : await api.saveFrequencyResponse(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /**
   * Saves the impulse response on screen. Its own verb rather than a third arm of
   * `saveResponse`: an impulse result writes the same `response_trace` rows plus two tables of its
   * own, so it goes through its own endpoint even though the curves are identical.
   */
  /** Saves the output-impedance run on screen — its Zout row and the two gain rows, through its own endpoint. */
  /** Saves the wow and flutter run on hand -- its deviation signal, through its own endpoint. */
  async function saveWowFlutter(req: SaveRunRequest) {
    try {
      const result = await api.saveWowFlutter(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /** Saves the CMRR run on hand -- its two gains per input, through its own endpoint. */
  async function saveCmrr(req: SaveRunRequest) {
    try {
      const result = await api.saveCmrr(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /** Saves the input-noise run on hand -- its curves and readings, through its own endpoint. */
  async function saveInputNoise(req: SaveRunRequest) {
    try {
      const result = await api.saveInputNoise(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /** Saves the monitor run on hand -- every reading, through its own endpoint. */
  async function saveMonitor(req: SaveRunRequest) {
    try {
      const result = await api.saveMonitor(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /** Saves the potentiometer-tracking run on hand -- its records, through its own endpoint. */
  async function savePotTracking(req: SaveRunRequest) {
    try {
      const result = await api.savePotTracking(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  async function saveOutputImpedance(req: SaveRunRequest) {
    try {
      const result = await api.saveOutputImpedance(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /** Saves the crosstalk curves on screen — the crosstalk runner's own rows, through its own endpoint. */
  async function saveCrosstalk(req: SaveRunRequest) {
    try {
      const result = await api.saveCrosstalk(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  async function saveOscilloscope(req: SaveRunRequest) {
    try {
      const result = await api.saveOscilloscope(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  async function saveImpedance(req: SaveRunRequest) {
    try {
      const result = await api.saveImpedance(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  async function saveImpulse(req: SaveRunRequest) {
    try {
      const result = await api.saveImpulseResponse(req)
      await load()
      error.value = null
      return result
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  async function update(id: number, req: UpdateMeasurementRequest) {
    try {
      await api.updateMeasurement(id, req)
      await load()
      error.value = null
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /**
   * Moves a stored result to the trash. Nothing is destroyed — useTrash restores it, or the
   * retention purge destroys it in a fortnight. The overlay goes either way: a result that is not
   * in the history list has no business still being drawn on the chart.
   */
  async function remove(id: number) {
    try {
      await api.deleteMeasurement(id)
      removeOverlay(id)
      await load()
      // The sidebar's badge is the only thing that says the trash is not empty.
      void useTrash().refreshCount()
      error.value = null
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /**
   * Adds a stored result as a chart overlay. Re-adding one already on the chart just re-shows it
   * (visible: true) rather than plotting a duplicate trace.
   *
   */
  async function addOverlay(resultId: number) {
    try {
      const existing = overlays.value.find((o) => o.id === resultId)
      if (existing) {
        existing.visible = true
        return
      }
      const detail = await api.getMeasurement(resultId)
      // A sweep result carries no spectra, so its trace has to be fetched separately — see
      // SweepSaveRequest on why only the scalars are stored.
      // The IMD sweep's rows carry imd_percent/im{k}_percent rather than thd_percent/h{k}_percent
      // and are mapped onto the same point shape by imd/points.ts.
      const sweepPoints = isImdSweepKind(detail.kind)
        ? toImdSweepPoints((await api.getStoredSweep(resultId)).points)
        : isSweepKind(detail.kind)
          ? toSweepPoints((await api.getStoredSweep(resultId)).points)
          : undefined
      const sweepFamily: SweepTraceFamily | undefined = sweepPoints ? (isImdSweepKind(detail.kind) ? 'imd' : 'thd') : undefined
      // Which figures that sweep is about, and how far it was asked to go: both live only in the
      // as-run params_json the save wrote, so they are read once here rather than parsed by every
      // consumer.
      const sweepMethod = sweepPoints ? sweepMethodFromParams(detail.paramsJson) : undefined
      const sweepEndFreqHz = sweepPoints ? sweepEndFreqHzFromParams(detail.paramsJson) : undefined
      // Likewise a response result: its curves live in response_trace, not in spectrum rows, and
      // likewise an impulse result: its gated magnitude and phase are response_trace rows, so they
      // come back through the same reader and overlay onto the same chart. The impulse itself and
      // the harmonic curves are not overlaid — they are read through their own endpoint by the
      // screen that draws them.
      // A crosstalk result's rows are response traces too (under their own kinds), and its chart
      // is the response chart, so they overlay through the same field.
      const responseTraces =
        isFrequencyResponseKind(detail.kind) || isImpulseResponseKind(detail.kind) || isCrosstalkKind(detail.kind)
          ? toResponseTraces((await api.getStoredResponse(resultId)).traces)
          : undefined
      // The per-point captures behind a stepped-sine response, for the preview charts in the rail.
      // Only that kind stores them, and only the stepped screen draws them — but the route answers
      // for any result, so the guard is the kind rather than the answer.
      const responsePreviews = isSteppedResponseKind(detail.kind)
        ? (await api.getStoredResponsePreviews(resultId)).points.flatMap(toResponsePreviewPoint)
        : undefined
      // The impulse waveform itself, which is not a response_trace row and so needs its own call.
      // Gated and windowed by the runner's own code server-side, so an overlay and the live trace
      // are the same kind of object rather than two decimations that disagree.
      const impulseTrace = isImpulseResponseKind(detail.kind)
        ? (await api.getStoredImpulseTrace(resultId)).impulse
        : undefined
      const harmonicCurves = isImpulseResponseKind(detail.kind)
        ? (await api.getStoredImpulse(resultId)).harmonics
        : undefined
      // Impedance comes back through the same reader, since it shares the rows — but into its own
      // field, because its magnitudes are ohms in dB rather than a gain.
      const impedanceTraces = isImpedanceKind(detail.kind) || isOutputImpedanceKind(detail.kind)
        ? toImpedanceTraces((await api.getStoredResponse(resultId)).traces)
        : undefined
      // A stored capture, in the same shape the live record arrives in -- so the chart draws a
      // reference through the code that draws the trace. Cut to whatever window the chart is on,
      // and re-cut whenever it moves: a scope overlay is a slice of a record rather than a
      // complete curve, so a stale one is of a different moment.
      const scopeRecord = isOscilloscopeKind(detail.kind)
        ? await api.getStoredScopeRecord(resultId, scopeOverlayWindow ?? undefined, scopeOverlayColumns)
        : undefined
      // A potentiometer-tracking run: its records, binned again by the analyzer.
      const potTracking = isPotTrackingKind(detail.kind) ? await api.getStoredPotTracking(resultId) : undefined
      // A monitor run: its readings as taken.
      const monitor = isMonitorKind(detail.kind) ? await api.getStoredMonitor(resultId) : undefined
      // An input-noise run: its curves, with the readings the save took from the full spectrum.
      const inputNoise = isInputNoiseKind(detail.kind) ? await api.getStoredInputNoise(resultId) : undefined
      // A CMRR run: its two gains per input, and what drove the tied pair.
      const cmrr = isCmrrKind(detail.kind) ? await api.getStoredCmrr(resultId) : undefined
      // A wow and flutter run: its stored deviation, analysed again by the same code as the run.
      const wowFlutter = isWowFlutterKind(detail.kind) ? await api.getStoredWowFlutter(resultId) : undefined
      overlays.value = [
        ...overlays.value,
        { id: resultId, detail, visible: true, sweepPoints, sweepMethod, sweepFamily, sweepEndFreqHz, responseTraces, responsePreviews, impulseTrace, harmonicCurves, impedanceTraces, scopeRecord, potTracking, monitor, inputNoise, cmrr, wowFlutter },
      ]
      error.value = null
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /**
   * Re-fetches every visible overlay's spectrum columns, decimated over the chart's current zoom
   * window, so a saved trace resolves more of itself as you zoom in instead of being magnified.
   * Every bin is in the database; it is only the display decimation that was throwing the detail
   * away, once, over the whole span.
   *
   * <p>Driven by the chart's `viewportChange`, which is already debounced 150 ms and already
   * reports null at full span — so this is called once per settled zoom, not per frame. The
   * ordering rules live in `overlayZoom.ts` where they can be tested; all that is left here is
   * performing the fetches and applying the ones still wanted when they land.</p>
   *
   * <p>Failures are swallowed on purpose. The overlay keeps the columns it already had, which are
   * correct, just coarser than the zoom could be — and a project closed mid-drag (409) would
   * otherwise put an error banner on screen for a zoom gesture.</p>
   */
  async function refetchOverlaysForWindow(window: SpectrumWindow | null) {
    const ids = overlaysNeedingFetch(
      overlays.value.map((o) => ({ id: o.id, visible: o.visible, fetchedWindow: o.spectrumWindow ?? null })),
      window,
    )

    await Promise.all(
      ids.map(async (id) => {
        try {
          const fetched = await api.getMeasurementSpectrum(id, window)
          const state = overlays.value.map((o) => ({ id: o.id, visible: o.visible, fetchedWindow: o.spectrumWindow ?? null }))
          if (!shouldApplyFetch(state, id, window, overlayWindow)) return

          // Patched in place rather than replacing the entry: the chart reads
          // `detail.channelsData` every frame, and swapping the object would restart every other
          // derived value hanging off this overlay for a change that is only its resolution.
          const entry = overlays.value.find((o) => o.id === id)
          if (!entry) return
          entry.detail = { ...entry.detail, channelsData: fetched.channelsData }
          entry.spectrumWindow = window
          overlays.value = [...overlays.value]
        } catch {
          // See the remarks above: a coarser overlay is not worth an error banner.
        }
      }),
    )
  }

  /**
   * The window the chart is on now, which is what decides whether a result that has just arrived
   * is still wanted. Module-level rather than passed through, because the answer has to be read
   * at the moment a fetch *lands*, not the moment it was sent.
   */
  function setOverlayWindow(window: SpectrumWindow | null) {
    overlayWindow = window
    void refetchOverlaysForWindow(window)
  }

  /**
   * The window and column budget a scope reference is cut to — whatever the chart is showing.
   *
   * <p>Both, because both change what a slice <em>is</em>: the window decides which stretch and the
   * budget whether it comes back as samples or as columns. A reference cut to a different window is
   * of a different moment.</p>
   *
   * <p>There was a third until 2026-11-27, the display path, because a reference read through a
   * different filter is a comparison of two different things. The path is no longer a setting —
   * the coupling went with the DC option, both halves of this bench being AC-coupled in hardware —
   * so the live trace and every reference now go through one path by construction rather than by
   * being sent the same query.</p>
   */
  // (The three variables this describes are module-level, beside `overlays` -- see there.)

  /**
   * Cuts every scope reference on the chart to the window the live trace is on.
   *
   * <p>Change-gated on the two together, because the chart reports its window on every record and
   * most reports are the window it is already showing. Failures are swallowed for the spectrum
   * overlays' reason: a reference that did not re-cut is a coarser picture, not an error worth a
   * banner over.</p>
   */
  async function setScopeOverlayWindow(
    window: { fromS: number; toS: number } | null,
    columns?: number,
  ): Promise<void> {
    const key = `${window ? `${window.fromS}:${window.toS}` : 'whole'}:${columns ?? ''}`
    if (key === scopeOverlayKey) return
    scopeOverlayKey = key
    scopeOverlayWindow = window
    scopeOverlayColumns = columns

    const wanted = overlays.value.filter((o) => o.visible && o.scopeRecord !== undefined)
    if (wanted.length === 0) return

    await Promise.all(
      wanted.map(async (entry) => {
        try {
          const next = await api.getStoredScopeRecord(entry.id, window ?? undefined, columns)
          // The window may have moved on while this was in flight; the newest ask wins.
          if (key !== scopeOverlayKey) return
          entry.scopeRecord = next
          overlays.value = [...overlays.value]
        } catch {
          // A reference that did not re-cut is a coarser picture, not an error worth a banner.
        }
      }),
    )
  }

  /**
   * Re-fetches an overlay that is already on the chart, because its stored rows have changed
   * underneath it — which today means an imported simulation that has just been re-analysed at a
   * different window, FFT size, level offset or band.
   *
   * <p>A no-op when that result is not on the chart: there is nothing on screen to correct, and
   * the next `addOverlay` will fetch the new rows anyway.</p>
   *
   * <p>Clearing `spectrumWindow` is what makes the zoom path pick it up: the detail that has just
   * arrived is decimated over the full span, so an overlay the chart is holding zoomed needs one
   * more fetch at that window — `refetchOverlaysForWindow` decides that, rather than this
   * re-deriving the rule.</p>
   */
  async function reloadOverlay(resultId: number) {
    const entry = overlays.value.find((o) => o.id === resultId)
    if (!entry) return
    try {
      entry.detail = await api.getMeasurement(resultId)
      entry.spectrumWindow = null
      overlays.value = [...overlays.value]
      await refetchOverlaysForWindow(overlayWindow)
      error.value = null
    } catch (e) {
      error.value = (e as Error).message
      throw e
    }
  }

  /** Detaches an overlay from the chart — does not delete the stored measurement (see remove() for that). */
  function removeOverlay(id: number) {
    overlays.value = overlays.value.filter((o) => o.id !== id)
  }

  /**
   * Drops every loaded overlay whose measurement is not in `typeIds` — called by `loadTypes` with
   * the open project's own list, so the chart can never draw a run from a measurement that is not
   * there any more.
   *
   * <p>Overlays deliberately outlive a measurement <i>switch</i> (that is the comparison the list
   * is most useful for, see measurements/overlayScope.ts), and until now they outlived the
   * measurement itself: delete a measurement with one of its results checked on, make a new one of
   * the same kind, and that result was still on the chart — of the same kind, so nothing filtered
   * it out, and with no History row to uncheck it from, since the measurement it belonged to was
   * gone (reported 2026-10-17).</p>
   *
   * <p>Keyed on the measurement rather than on the result, and run from the type list rather than
   * from the delete, so one rule covers every way a measurement can stop being there: deleted,
   * purged from the trash, or simply belonging to the project that was just closed. A measurement
   * restored from the trash comes back unchecked, which is right — it is a result nobody asked for
   * twice.</p>
   */
  function pruneOverlaysToTypes(typeIds: readonly number[]) {
    const known = new Set(typeIds)
    // A parked selection of a measurement that is gone goes with it, or a new measurement that is
    // handed the same id would come up with the old one's results checked.
    for (const typeId of [...parkedSelections.keys()]) if (!known.has(typeId)) parkedSelections.delete(typeId)
    const kept = overlays.value.filter((o) => known.has(o.detail.measurementTypeId))
    // Only on a real change: `overlays` is what every chart watches, and replacing the array when
    // nothing was dropped would redraw each of them on every type list reload.
    if (kept.length !== overlays.value.length) overlays.value = kept
  }

  /**
   * Unchecks every loaded overlay — called through {@link switchOverlays} whenever the open
   * measurement changes, so **a measurement's screen draws its own results and no others**. What
   * was checked is parked there first and handed back when that measurement is opened again.
   *
   * <p>They used to outlive a switch, deliberately, so that one measurement's stored run could be
   * drawn under another's — the analyzer's own loopback floor under an amplifier's spectrum. The
   * comparison is real and it was still the wrong default, because the item carried over cannot be
   * taken off again: the History checklist is server-filtered to the open measurement, so a foreign
   * result has no row there, and `OverlayList` — then the only other place one could be unchecked —
   * rendered on the FFT screen alone. That trap had already been answered three times by narrowing
   * which *screens* an overlay may be drawn on (overlayScope.ts records each), which is treating
   * the symptom. Joost's call, 2026-10-30, after meeting it twice in a day on the impulse screen:
   * each measurement shows only its own.</p>
   *
   * <p><b>What that makes true:</b> every loaded overlay now belongs to the open measurement, since
   * the History list (`HistoryTable` now) is the one thing that adds one and it lists that measurement's results.
   * So `foreignMeasurementName` can no longer fire and `curveOverlayScreen` can no longer have
   * anything to exclude. Both stay — they are cheap, and they are what would catch a second way of
   * loading an overlay arriving later — but they are backstops now rather than the thing doing the
   * work.</p>
   */
  function clearOverlays() {
    // Only on a real change, for `pruneOverlaysToTypes`'s reason: this array is what every chart
    // watches, and a new one redraws all of them.
    if (overlays.value.length > 0) overlays.value = []
  }

  /**
   * The open measurement is changing from `fromTypeId` to `toTypeId`: park what the one being left
   * has checked, clear the chart, and check again what the one being arrived at had checked when it
   * was last left — called by `useProjects.selectType` on a real change.
   *
   * <p>The clear is still the rule above — a screen draws its own results and no others — and this
   * is the half that rule had been missing: it threw the selection away, so a reader comparing three
   * runs who glanced at another measurement came back to none and had to tick them again (reported
   * 2026-12-06). Parking per measurement keeps both: nothing from one measurement is ever drawn on
   * another's screen, and each one's own selection survives a visit elsewhere.</p>
   *
   * <p>Only <b>checked</b> items are parked, an unticked one being merely still loaded. The restore
   * fetches them again in their original order, which is what keeps each one's dash and tint — a
   * run's style is its position. One that cannot be fetched (deleted, trashed) is skipped. If the
   * open measurement changes again before the restore finishes, what has not been fetched yet is
   * parked with the rest and what has been fetched is taken back off, it having landed on another
   * measurement's screen.</p>
   */
  async function switchOverlays(fromTypeId: number | null, toTypeId: number) {
    const generation = ++switchGeneration

    if (fromTypeId !== null) {
      const checked = overlays.value.filter((o) => o.visible && o.detail.measurementTypeId === fromTypeId).map((o) => o.id)
      // Mid-restore, the list being restored is the selection, in its own order; anything ticked
      // since then follows it.
      const pending = restoring?.typeId === fromTypeId ? restoring.ids : []
      const ids = [...pending.filter((id) => checked.includes(id) || !overlays.value.some((o) => o.id === id)), ...checked.filter((id) => !pending.includes(id))]
      if (ids.length > 0) parkedSelections.set(fromTypeId, ids)
      else parkedSelections.delete(fromTypeId)
    }
    restoring = null
    clearOverlays()

    const ids = parkedSelections.get(toTypeId)
    parkedSelections.delete(toTypeId)
    if (!ids || ids.length === 0) return

    restoring = { typeId: toTypeId, ids }
    for (const id of ids) {
      if (generation !== switchGeneration) return
      await addOverlay(id).catch(() => undefined)
      if (generation !== switchGeneration) {
        // Landed after the switch away: not this screen's any more, and parked with the rest.
        removeOverlay(id)
        return
      }
    }
    if (restoring?.typeId === toTypeId) restoring = null
  }

  /** Forgets every parked selection — the project changed, and its type ids mean other measurements now. */
  function forgetParkedSelections() {
    parkedSelections.clear()
    restoring = null
    switchGeneration++
  }

  /** Shows or hides an already-loaded overlay. False only when no overlay has that id. */
  function setOverlayVisible(id: number, visible: boolean): boolean {
    const entry = overlays.value.find((o) => o.id === id)
    if (!entry) return false
    entry.visible = visible
    return true
  }

  // No eager load: the list belongs to the open project, and the first use of this composable is
  // App.vue's, at startup, when there may be none (the welcome screen) — a request then is a 409
  // with nothing to show it on. HistoryTable loads on mount and on every type change,
  // which covers every screen the list is shown on.

  /**
   * Saves the live run of a measurement of `kind` and answers the new result's id: the one place
   * that decides which endpoint a kind's result is saved through. The Save measurement dialog and
   * the run list both call it, so the two cannot disagree about where a kind's run is kept.
   *
   * <p>Which endpoint depends on the kind: a sweep's result is N captures built from the runner's
   * points, a response's is its runner's curves, an FFT's is the pipeline's single retained
   * spectrum. The IMD sweep is tested before the generic sweep arm: it is a sweep kind, but its own
   * runner holds the points.</p>
   */
  async function saveLiveResult(kind: string, req: SaveRunRequest): Promise<number> {
    if (isOscilloscopeKind(kind)) return (await saveOscilloscope(req)).id
    if (isImpedanceKind(kind)) return (await saveImpedance(req)).id
    if (isCrosstalkKind(kind)) return (await saveCrosstalk(req)).id
    if (isOutputImpedanceKind(kind)) return (await saveOutputImpedance(req)).id
    if (isPotTrackingKind(kind)) return (await savePotTracking(req)).id
    if (isMonitorKind(kind)) return (await saveMonitor(req)).id
    if (isInputNoiseKind(kind)) return (await saveInputNoise(req)).id
    if (isCmrrKind(kind)) return (await saveCmrr(req)).id
    if (isWowFlutterKind(kind)) return (await saveWowFlutter(req)).id
    if (isImpulseResponseKind(kind)) return (await saveImpulse(req)).id
    if (isFrequencyResponseKind(kind)) return (await saveResponse(req, kind)).id
    if (isImdSweepKind(kind)) return (await saveImdSweep(req)).id
    if (isSweepKind(kind)) return (await saveSweep(req)).id
    return (await save({ ...req, chartAnnotations: req.chartAnnotations ? [...req.chartAnnotations] : undefined })).resultId
  }

  return { items, filter, overlays, error, load, save, saveLiveResult, saveSweep, saveImdSweep, saveResponse, saveImpulse, saveImpedance, saveCrosstalk, saveOscilloscope, saveOutputImpedance, savePotTracking, saveMonitor, saveInputNoise, saveCmrr, saveWowFlutter,
    update, remove,
    addOverlay, reloadOverlay, removeOverlay, pruneOverlaysToTypes, clearOverlays, switchOverlays, forgetParkedSelections, setOverlayVisible, setOverlayWindow,
    setScopeOverlayWindow,
    visibleOverlayCount }
}
