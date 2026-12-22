// Binary WebSocket wire format, docs/tonebench-stack-spec.md §4.2. Must stay in sync with
// Tonebench.App/Streaming/StreamFrame.cs by hand — no codegen. All fields little-endian.
//
// offset  type      field
// 0       u8        msgType     1=spectrum 2=scope 3=meters
// 1       u8        channel     0=L 1=R
// 2       u16       flags       bit0: decimated, bit1: log-spaced (informational only, see below)
// 4       u32       seq
// 8       f32       x0          first freq (Hz)/time (s), or (decimated) the span's low edge freq (Hz)
// 12      f32       dx          bin width (Hz)/sample period (s), or (decimated) the span's high edge freq (Hz)
// 16      u32       nPoints
// 20      f32[]     payload     spectrum/scope: nPoints*(freqHz,min,max) triples; meters: see decodeMetersFrame
//
// Each decimated column carries its own frequency rather than the client reconstructing one from
// x0/dx/nPoints via a spacing formula. That was tried and is unsafe: the server's actual column
// boundaries are integer bin indices with a "never narrower than one bin" floor, which deviates
// substantially from a smooth log curve whenever there are few source bins relative to the
// column count (e.g. a small FFT decimated to ~1600 columns) — the fundamental was once
// mislabeled by nearly two orders of magnitude this way. Trust the per-column freqHz, not x0/dx.

export const HEADER_LENGTH = 20

// Plain const objects, not `enum` — this project's tsconfig has erasableSyntaxOnly enabled.
export const StreamMsgType = {
  Spectrum: 1,
  Scope: 2,
  Meters: 3,
  /** One finished THD-vs-frequency sweep point — see decodeSweepPointFrame. */
  SweepPoint: 4,
  /** Where a running sweep is; carries no per-channel data — see decodeSweepProgressFrame. */
  SweepProgress: 5,
  /**
   * One finished frequency-response curve. The header's channel byte holds a
   * FrequencyResponseTraceKind, not an input channel — the gain curve belongs to neither input.
   * See decodeFrequencyResponseFrame.
   */
  FrequencyResponse: 6,
  /** How many records a running frequency-response measurement has taken — see decodeFrequencyResponseProgressFrame. */
  FrequencyResponseProgress: 7,
  /**
   * One finished impedance curve. The header's channel byte carries an ImpedanceTraceKind.
   *
   * Its own message type rather than a flag on FrequencyResponse, which is how the stepped-sine
   * response was distinguished: a stepped response's payload is byte-for-byte a chirp response's,
   * and an impedance frame's is not — it carries no bandwidth blocks, because -1 dB and -3 dB
   * corners mean nothing on an impedance curve. See decodeImpedanceFrame.
   */
  Impedance: 8,
  /** How far a running impedance measurement has got — see decodeImpedanceProgressFrame. */
  ImpedanceProgress: 9,
  /**
   * One channel's two-tone intermodulation figure, sent right after that tick's Meters frame
   * whenever the pipeline has an IMD spec. Its own type so the meters layout is untouched when
   * there is no IMD — see decodeIntermodulationFrame.
   */
  Intermodulation: 10,
  /** One finished IMD-vs-amplitude sweep point — see decodeImdSweepPointFrame. */
  ImdSweepPoint: 11,
  /**
   * One channel's band RMS, noise density and window ENBW for a tick, under the weighting in
   * effect — sent every tick, *before* that tick's Spectrum frame, whether or not a fundamental was
   * found (a Meters frame needs one; a noise measurement with the generator off has none). See
   * decodeNoiseFiguresFrame.
   */
  NoiseFigures: 12,
  /**
   * One channel's multitone distortion figures — every tone of the comb, the highest line and the
   * D+N of every gap between adjacent tones, and the total — sent right after that tick's Meters
   * frame whenever the generator plays a multitone comb. See decodeMultitoneFrame.
   */
  Multitone: 13,
  /**
   * The small FFT/waveform capture behind one measured point of a stepped-sine response, on one
   * input — what the two preview charts beside that chart draw. The header's channel byte is the
   * input and its origin flag says which screen the point belongs to, exactly as a FrequencyResponse
   * frame's does. See decodeResponsePreviewFrame.
   */
  ResponsePreview: 14,
  // 15 is the oscilloscope screen's ScopeRecord, which that screen fetches over HTTP rather than
  // reading off this socket, so it has no decoder here.
  /**
   * One channel's mains lines -- the mains frequency and its multiples -- for the FFT screen's
   * Ripple tab, sent after that tick's NoiseFigures frame whether or not a fundamental was found.
   * See decodeMainsLinesFrame.
   */
  MainsLines: 16,
  /** One input's level meters, about every 40 ms, for the Meters tab. See decodeLevelMetersFrame. */
  LevelMeters: 17,
  /** Both inputs' level per direction and their correlation, for the Goniometer tab. See decodeGoniometerFrame. */
  Goniometer: 18,
} as const
export type StreamMsgType = (typeof StreamMsgType)[keyof typeof StreamMsgType]

export const StreamChannel = {
  Left: 0,
  Right: 1,
} as const
export type StreamChannel = (typeof StreamChannel)[keyof typeof StreamChannel]

export const STREAM_FLAG_DECIMATED = 1 << 0
export const STREAM_FLAG_LOG_SPACED = 1 << 1
/**
 * This frame covers only the zoom window this client asked for, at the full column budget — so it
 * resolves detail the overview cannot. Its x0/dx are the window's edges, NOT the spectrum's, so
 * never size an axis from a zoomed frame; only an un-flagged overview frame describes the full
 * span. See StreamFlags.Zoomed server-side.
 */
export const STREAM_FLAG_ZOOMED = 1 << 2
/**
 * Meters-frame-only: this channel's single-shot capture (see the "Single" button and
 * Tonebench.App.Streaming.SpectrumPipelineOptions.SingleShot) just completed on this tick, and the
 * pipeline has stopped sending further frames for it until the next Run or Single. This is the
 * signal a client waiting on a single shot polls for — see decodeMetersFrame's `held`.
 */
export const STREAM_FLAG_HELD = 1 << 3
/**
 * Response-frame-only: this frame came from the stepped-sine runner rather than the chirp one.
 *
 * The two measurements produce identical frame types and the client keeps a separate state for each,
 * so without this a frame has no origin and lands on whichever screen happens to be open — a long
 * stepped run painting the chirp's chart the moment you switch away. Mirrors
 * StreamFlags.SteppedResponse server-side.
 */
export const STREAM_FLAG_STEPPED_RESPONSE = 1 << 4
/**
 * SweepProgress-frame-only: this progress came from the IMD sweep runner, not the THD one. Same
 * reasoning as STREAM_FLAG_STEPPED_RESPONSE — the two runners keep separate client state.
 */
export const STREAM_FLAG_IMD_SWEEP = 1 << 5
/**
 * Response-frame-only: this frame came from the crosstalk runner — the third runner to speak the
 * response frame, with its own client state. Mirrors StreamFlags.Crosstalk server-side.
 */
export const STREAM_FLAG_CROSSTALK = 1 << 7
/**
 * Impedance-frame-only: this curve (and this progress) came from the output-impedance runner, not
 * the impedance runner — same curve shape, another screen's store. Mirrors StreamFlags.OutputImpedance.
 */
export const STREAM_FLAG_OUTPUT_IMPEDANCE = 1 << 8
/**
 * Intermodulation-frame-only: an IMD spec is set but this tick could not resolve it (the tones are
 * closer than the analyzer's 8-bin minimum at the current FFT size). Header only, no payload — sent
 * so a client drops the last reading instead of keeping one measured at a different FFT size.
 */
export const STREAM_FLAG_IMD_UNRESOLVED = 1 << 6
/**
 * Scope-frame-only: the samples are the record's tail with its fitted fundamental subtracted (the
 * THD residual), sent as a second scope frame of the same seq after the raw one. Mirrors
 * StreamFlags.ScopeResidual. The raw frame is what the chart triggers on.
 */
export const STREAM_FLAG_SCOPE_RESIDUAL = 1 << 9

/**
 * This decimated frame's payload is (freqHz, min, max, mean) quadruples rather than triples —
 * mirrors StreamFlags.ColumnMeans. Set on the spectrum frames and not on the sweep screens'
 * preview frames, which share the encoder, so a reader must take its stride from here.
 */
export const STREAM_FLAG_COLUMN_MEANS = 1 << 14

/**
 * Progress-frame-only: the run's warning line changed since the last progress frame, so the
 * client reads it from the status. Mirrors StreamFlags.WarningChanged -- a header-only frame can
 * say that it changed, the status says what it now is.
 */
export const STREAM_FLAG_WARNING_CHANGED = 1 << 15

/** Client -> server control message kinds. Everything else is REST. */
export const ClientControlType = {
  SetViewport: 1,
  SetScopeShown: 2,
  SetMetersShown: 3,
  SetGoniometerShown: 4,
} as const

/**
 * Encodes a viewport update: `u8 type, f32 loFreqHz, f32 hiFreqHz`, little-endian. Pass a
 * degenerate range (hi <= lo) to clear the zoom and go back to the shared overview frame.
 */
export function encodeSetViewport(loFreqHz: number, hiFreqHz: number): ArrayBuffer {
  const buffer = new ArrayBuffer(9)
  const view = new DataView(buffer)
  view.setUint8(0, ClientControlType.SetViewport)
  view.setFloat32(1, loFreqHz, true)
  view.setFloat32(5, hiFreqHz, true)
  return buffer
}

/**
 * Encodes whether this client has the FFT screen's oscilloscope on screen: `u8 type, u8 shown`.
 * The server takes the THD residual's sine fit -- the costliest thing a tick does -- only while some
 * client says yes, and counts a client that never says as yes. See SpectrumBroadcastHub.AnyClientShowsScope.
 */
export function encodeSetScopeShown(shown: boolean): ArrayBuffer {
  const buffer = new ArrayBuffer(2)
  const view = new DataView(buffer)
  view.setUint8(0, ClientControlType.SetScopeShown)
  view.setUint8(1, shown ? 1 : 0)
  return buffer
}

/**
 * Encodes whether this client has the FFT screen's Meters tab on: `u8 type, u8 shown`. The server
 * runs the meters' ballistics only while some client says yes, and counts one that never says as no.
 */
export function encodeSetMetersShown(shown: boolean): ArrayBuffer {
  return new Uint8Array([ClientControlType.SetMetersShown, shown ? 1 : 0]).buffer
}

/** The same for the Goniometer tab. */
export function encodeSetGoniometerShown(shown: boolean): ArrayBuffer {
  return new Uint8Array([ClientControlType.SetGoniometerShown, shown ? 1 : 0]).buffer
}

export interface StreamFrameHeader {
  msgType: StreamMsgType
  channel: StreamChannel
  flags: number
  seq: number
  x0: number
  dx: number
  nPoints: number
}

export function decodeHeader(buffer: ArrayBuffer): StreamFrameHeader {
  const view = new DataView(buffer)
  return {
    msgType: view.getUint8(0) as StreamMsgType,
    channel: view.getUint8(1) as StreamChannel,
    flags: view.getUint16(2, true),
    seq: view.getUint32(4, true),
    x0: view.getFloat32(8, true),
    dx: view.getFloat32(12, true),
    nPoints: view.getUint32(16, true),
  }
}

export interface SpectrumFrame {
  header: StreamFrameHeader
  /** Informational span bounds only — see the file-level comment. Not for per-column positioning. */
  loFreqHz: number
  hiFreqHz: number
  /**
   * Zero-copy view straight into the received ArrayBuffer: interleaved f32 values, `stride` of
   * them per column. Column i starts at `i * stride` and is [freqHz, min, max] — plus `mean` as a
   * fourth when the frame carries one.
   *
   * <p><strong>Never index this with a literal 3.</strong> Read `stride`, or go through
   * `columnAt` / `columnMax`: a spectrum frame carries four values per column and a sweep
   * preview's carries three, from the same encoder.</p>
   */
  columns: Float32Array
  /** Values per column in `columns` — 4 when the frame carries means, 3 otherwise. */
  stride: number
  /** Whether `columns` carries a per-column mean at offset 3. */
  hasMeans: boolean
  /**
   * The window's equivalent noise bandwidth for this frame, stamped at ingest from the NoiseFigures
   * frame that precedes it — what converts the columns' dBV to dBV/√Hz (see spectrumUnits.ts).
   * Absent on a frame that arrived before any noise frame did.
   */
  enbwHz?: number
}

/**
 * Decodes a spectrum/sweep-preview frame. The payload's stride comes from the frame's own
 * COLUMN_MEANS flag rather than being assumed, because the two kinds share this encoder.
 */
export function decodeSpectrumFrame(buffer: ArrayBuffer): SpectrumFrame {
  const header = decodeHeader(buffer)
  const hasMeans = (header.flags & STREAM_FLAG_COLUMN_MEANS) !== 0
  const stride = hasMeans ? 4 : 3
  const columns = new Float32Array(buffer, HEADER_LENGTH, header.nPoints * stride)
  return { header, loFreqHz: header.x0, hiFreqHz: header.dx, columns, stride, hasMeans }
}

/** Column `i`'s frequency, in Hz. */
export function columnFreqHz(frame: SpectrumFrame, i: number): number {
  return frame.columns[i * frame.stride]
}

/** Column `i`'s minimum, in the frame's own dBV. */
export function columnMin(frame: SpectrumFrame, i: number): number {
  return frame.columns[i * frame.stride + 1]
}

/** Column `i`'s maximum — what the solid trace has always been drawn from. */
export function columnMax(frame: SpectrumFrame, i: number): number {
  return frame.columns[i * frame.stride + 2]
}

/**
 * Column `i`'s mean, or null on a frame that carries none.
 *
 * <p>The bins averaged in power and converted back, i.e. the level a noise floor in this column
 * really sits at — where the maximum beside it sits above that, by more the wider the column.</p>
 */
export function columnMean(frame: SpectrumFrame, i: number): number | null {
  return frame.hasMeans ? frame.columns[i * frame.stride + 3] : null
}

export interface ScopeFrame {
  header: StreamFrameHeader
  /** Sample period (seconds) — the header's `dx` field for Scope frames; x0 is always 0, see decodeScopeFrame. */
  samplePeriodS: number
  /** Zero-copy view straight into the received ArrayBuffer: nPoints raw samples, in volts. */
  samples: Float32Array
}

/**
 * Decodes a scope (time-domain) frame: nPoints raw f32 samples in volts, one per point — unlike
 * decodeSpectrumFrame's (freqHz,min,max) triples, a scope frame is never decimated. Each frame is
 * a fresh, self-contained snapshot of the latest samples (x0 = 0), not something to accumulate
 * across frames into a running timeline.
 */
export function decodeScopeFrame(buffer: ArrayBuffer): ScopeFrame {
  const header = decodeHeader(buffer)
  const samples = new Float32Array(buffer, HEADER_LENGTH, header.nPoints)
  return { header, samplePeriodS: header.dx, samples }
}

export interface HarmonicMarker {
  freqHz: number
  dbc: number
  /**
   * The local noise the analyzer subtracted over this harmonic's skirt, re the fundamental: what the
   * row would read if it were only noise. NaN for the fundamental, absent on other peaks and on a
   * frame from a server that predates it (2026-12-18). See Harmonic.NoiseDbc.
   */
  noiseDbc?: number
}

export interface MetersFrame {
  header: StreamFrameHeader
  fundamentalFreqHz: number
  /** FFT bin size (Hz) — carried in the header's otherwise-unused `dx` field for Meters frames. */
  binSizeHz: number
  thdPercent: number
  thdNPercent: number
  snrDb: number
  fundamentalDbv: number
  noiseFloorDbv: number
  /** True instantaneous time-domain peak, RMS-equivalent (peakVpk/sqrt2), dBV. */
  peakDbv: number
  /** True broadband time-domain RMS (not just the fundamental bin), dBV. */
  totalRmsDbv: number
  harmonics: HarmonicMarker[]
  /** Strongest-first non-harmonic peaks (mains hum, IMD/mixing products, other spurs) — see PeakFinder.cs. */
  otherPeaks: HarmonicMarker[]
  /** How many spectra have contributed so far, capped at the configured target count; 0 when averaging is off. See SpectrumAverager.Count. */
  averagesTaken: number
  /** True once this channel's single-shot capture has completed — see STREAM_FLAG_HELD. */
  held: boolean
}

/**
 * Meters payload (offsets relative to the 20-byte header):
 * 0  f32  thdPercent
 * 4  f32  thdNPercent
 * 8  f32  snrDb
 * 12 f32  fundamentalDbv
 * 16 f32  noiseFloorDbv
 * 20 f32  peakDbv
 * 24 f32  totalRmsDbv
 * 28 u32  otherPeakCount
 * 32 u32  averagesTaken
 * 36 (f32 freqHz, f32 dbc) * nPoints          — one entry per harmonic, order 1..N in order.
 * .. (f32 freqHz, f32 dbc) * otherPeakCount   — non-harmonic peaks, strongest first.
 * .. f32 noiseDbc * nPoints                    — each harmonic's local noise re the fundamental (optional).
 */
export function decodeMetersFrame(buffer: ArrayBuffer): MetersFrame {
  const header = decodeHeader(buffer)
  const view = new DataView(buffer)
  let offset = HEADER_LENGTH

  const thdPercent = view.getFloat32(offset, true)
  offset += 4
  const thdNPercent = view.getFloat32(offset, true)
  offset += 4
  const snrDb = view.getFloat32(offset, true)
  offset += 4
  const fundamentalDbv = view.getFloat32(offset, true)
  offset += 4
  const noiseFloorDbv = view.getFloat32(offset, true)
  offset += 4
  const peakDbv = view.getFloat32(offset, true)
  offset += 4
  const totalRmsDbv = view.getFloat32(offset, true)
  offset += 4
  const otherPeakCount = view.getUint32(offset, true)
  offset += 4
  const averagesTaken = view.getUint32(offset, true)
  offset += 4

  const harmonics: HarmonicMarker[] = new Array(header.nPoints)
  for (let i = 0; i < header.nPoints; i++) {
    const freqHz = view.getFloat32(offset, true)
    offset += 4
    const dbc = view.getFloat32(offset, true)
    offset += 4
    harmonics[i] = { freqHz, dbc }
  }

  const otherPeaks: HarmonicMarker[] = new Array(otherPeakCount)
  for (let i = 0; i < otherPeakCount; i++) {
    const freqHz = view.getFloat32(offset, true)
    offset += 4
    const dbc = view.getFloat32(offset, true)
    offset += 4
    otherPeaks[i] = { freqHz, dbc }
  }

  // Each harmonic's local noise: the last block, absent from a frame an older server wrote.
  if (buffer.byteLength >= offset + header.nPoints * 4) {
    for (let i = 0; i < header.nPoints; i++) {
      harmonics[i].noiseDbc = view.getFloat32(offset, true)
      offset += 4
    }
  }

  return {
    header,
    fundamentalFreqHz: header.x0,
    binSizeHz: header.dx,
    thdPercent,
    thdNPercent,
    snrDb,
    fundamentalDbv,
    noiseFloorDbv,
    peakDbv,
    totalRmsDbv,
    harmonics,
    otherPeaks,
    averagesTaken,
    held: (header.flags & STREAM_FLAG_HELD) !== 0,
  }
}

export type ImdMethodName = 'Smpte' | 'Ccif'

/** The built-in weighting curves, as the server's WeightingStandard enum names them. Byte order on the wire. */
export const WEIGHTING_STANDARDS = ['None', 'A', 'C', 'ItuR468', 'CcirArm', 'RiaaPlayback', 'RiaaRecord'] as const
export type WeightingStandardName = (typeof WEIGHTING_STANDARDS)[number]

/** Which weighting curves are in effect: one standard plus either user table, combined. */
export interface WeightingSpec {
  standard: WeightingStandardName
  user1: boolean
  user2: boolean
}

export interface NoiseFiguresFrame {
  header: StreamFrameHeader
  /** The measurement band the two figures were integrated over — the header's x0/dx. */
  measurementLoHz: number
  measurementHiHz: number
  /** RMS of everything in the band (tone, distortion, noise), weighted. */
  bandRmsDbv: number
  /** Mean noise density over the band less the fundamental's notch and the harmonics' lobes, weighted. */
  noiseDensityDbvPerRootHz: number
  /** The window's equivalent noise bandwidth at this tick's sample rate and FFT size. */
  enbwHz: number
  weighting: WeightingSpec
  /**
   * Whether the mains line and its harmonics really were left out of these two figures, and the
   * frequency they were taken at.
   *
   * <p>This is what the analyzer <em>did</em>, not what the measurement asked for: a record too
   * short to resolve the lines reports false here with the checkbox still ticked. Compare the two
   * to say why rather than leaving a control that silently does nothing — and qualify a reading
   * from the frame that produced it rather than from whatever the setting says by the time somebody
   * looks at it.</p>
   */
  mainsExcluded: boolean
  mainsFrequencyHz: number
  held: boolean
}

/**
 * NoiseFigures payload (offsets relative to the 20-byte header) — see EncodeNoiseFigures server-side:
 * 20 f32 bandRmsDbv, 24 f32 noiseDensityDbvPerRootHz, 28 f32 enbwHz, 32 u8 standard, 33 u8 user mask
 * (bit 0 = user 1, bit 1 = user 2), 34 u8 mains excluded, 35 u8 reserved, 36 f32 mains frequency Hz.
 */
export function decodeNoiseFiguresFrame(buffer: ArrayBuffer): NoiseFiguresFrame {
  const header = decodeHeader(buffer)
  const view = new DataView(buffer)
  const bandRmsDbv = view.getFloat32(HEADER_LENGTH, true)
  const noiseDensityDbvPerRootHz = view.getFloat32(HEADER_LENGTH + 4, true)
  const enbwHz = view.getFloat32(HEADER_LENGTH + 8, true)
  const standard = WEIGHTING_STANDARDS[view.getUint8(HEADER_LENGTH + 12)] ?? 'None'
  const userMask = view.getUint8(HEADER_LENGTH + 13)
  // The mains pair was added after the rest, so a frame that stops before it reads as "hum left
  // in" rather than throwing. `getFloat32` past the end raises, and this runs inside the WebSocket
  // message handler -- one short frame would take every later frame of the session with it.
  const hasMains = buffer.byteLength >= HEADER_LENGTH + 20
  const mainsExcluded = hasMains && view.getUint8(HEADER_LENGTH + 14) !== 0
  const mainsFrequencyHz = hasMains ? view.getFloat32(HEADER_LENGTH + 16, true) : 0
  return {
    header,
    measurementLoHz: header.x0,
    measurementHiHz: header.dx,
    bandRmsDbv,
    noiseDensityDbvPerRootHz,
    enbwHz,
    weighting: { standard, user1: (userMask & 1) !== 0, user2: (userMask & 2) !== 0 },
    mainsExcluded,
    mainsFrequencyHz,
    held: (header.flags & STREAM_FLAG_HELD) !== 0,
  }
}

/** One gap between two adjacent comb tones — see MultitoneBand server-side. Figures are 0 when `resolved` is false. */
export interface MultitoneBandFrame {
  /** False when the two tones sit closer than the analyzer's minimum spacing at this FFT size: nothing between them can be read. */
  resolved: boolean
  /** The highest line in the gap. */
  highestFreqHz: number
  highestDbv: number
  /** Relative to the comb's total RMS. */
  highestDbr: number
  /** Everything in the gap — distortion plus noise — relative to the comb's total RMS. */
  dnDbr: number
}

export interface MultitoneFrame {
  header: StreamFrameHeader
  /** The comb's total RMS level (√Σ V²), what every dBr figure is relative to. */
  combDbv: number
  /** Total distortion plus noise over the resolved gaps, as a ratio of the comb's RMS. */
  tdn: number
  resolvedBands: number
  /** Every measured tone, ascending; comb tones that merged onto one bin appear once. */
  tones: { freqHz: number; dbv: number }[]
  /** One per adjacent pair of tones: bands[i] is the gap above tones[i]. */
  bands: MultitoneBandFrame[]
  held: boolean
}

/**
 * Multitone payload (offsets relative to the 20-byte header) — see EncodeMultitone server-side:
 * header x0 = combDbv, dx = tdn ratio, nPoints = tone count; 20 u32 bandCount, 24 u32 resolvedBands,
 * 28 (f32 freqHz, f32 dbv) * nPoints, then (u8 resolved + 3 pad, f32 highestHz, f32 highestDbv,
 * f32 highestDbr, f32 dnDbr) * bandCount.
 */
export function decodeMultitoneFrame(buffer: ArrayBuffer): MultitoneFrame {
  const header = decodeHeader(buffer)
  const view = new DataView(buffer)
  let offset = HEADER_LENGTH

  const bandCount = view.getUint32(offset, true)
  offset += 4
  const resolvedBands = view.getUint32(offset, true)
  offset += 4

  const tones: { freqHz: number; dbv: number }[] = new Array(header.nPoints)
  for (let i = 0; i < header.nPoints; i++) {
    const freqHz = view.getFloat32(offset, true)
    offset += 4
    const dbv = view.getFloat32(offset, true)
    offset += 4
    tones[i] = { freqHz, dbv }
  }

  const bands: MultitoneBandFrame[] = new Array(bandCount)
  for (let i = 0; i < bandCount; i++) {
    const resolved = view.getUint8(offset) !== 0
    offset += 4
    const highestFreqHz = view.getFloat32(offset, true)
    offset += 4
    const highestDbv = view.getFloat32(offset, true)
    offset += 4
    const highestDbr = view.getFloat32(offset, true)
    offset += 4
    const dnDbr = view.getFloat32(offset, true)
    offset += 4
    bands[i] = { resolved, highestFreqHz, highestDbv, highestDbr, dnDbr }
  }

  return {
    header,
    combDbv: header.x0,
    tdn: header.dx,
    resolvedBands,
    tones,
    bands,
    held: (header.flags & STREAM_FLAG_HELD) !== 0,
  }
}

/** One mains line of one channel, as MainsLineAnalyzer measured it. */
export interface MainsLineFrame {
  /** 1 for the mains frequency itself, 2 for twice it (a full-wave rectifier's ripple), and so on. */
  order: number
  freqHz: number
  dbv: number
  /** What the local noise alone reads over the same skirt: a line near it is mostly noise. */
  floorDbv: number
}

export interface MainsLinesFrame {
  header: StreamFrameHeader
  /** The grid the lines were read at: the bench's mains frequency, from Configuration. */
  mainsHz: number
  binSizeHz: number
  /** False when the record's bins are too wide to separate one line from the next; `lines` is then empty. */
  resolved: boolean
  /** The widest bin that resolves the lines. */
  requiredBinHz: number
  lines: MainsLineFrame[]
  held: boolean
}

/**
 * MainsLines payload (offsets relative to the 20-byte header) -- see EncodeMainsLines server-side:
 * header x0 = mains Hz, dx = bin width, nPoints = line count; 20 u8 resolved + 3 pad,
 * 24 f32 requiredBinHz, 28 (u32 order, f32 freqHz, f32 dbv, f32 floorDbv) * nPoints.
 */
export function decodeMainsLinesFrame(buffer: ArrayBuffer): MainsLinesFrame {
  const header = decodeHeader(buffer)
  const view = new DataView(buffer)
  let offset = HEADER_LENGTH

  const resolved = view.getUint8(offset) !== 0
  offset += 4
  const requiredBinHz = view.getFloat32(offset, true)
  offset += 4

  const lines: MainsLineFrame[] = new Array(header.nPoints)
  for (let i = 0; i < header.nPoints; i++) {
    const order = view.getUint32(offset, true)
    offset += 4
    const freqHz = view.getFloat32(offset, true)
    offset += 4
    const dbv = view.getFloat32(offset, true)
    offset += 4
    const floorDbv = view.getFloat32(offset, true)
    offset += 4
    lines[i] = { order, freqHz, dbv, floorDbv }
  }

  return {
    header,
    mainsHz: header.x0,
    binSizeHz: header.dx,
    resolved,
    requiredBinHz,
    lines,
    held: (header.flags & STREAM_FLAG_HELD) !== 0,
  }
}

/** Both inputs as a goniometer sees them; every level sine-equivalent RMS dBV, -200 where there is nothing. */
export interface GoniometerFrame {
  header: StreamFrameHeader
  /** How long this frame covers, seconds. */
  intervalS: number
  leftDbv: number
  rightDbv: number
  /** (L + R) / 2 and (L − R) / 2. */
  midDbv: number
  sideDbv: number
  /** −1 to +1; null where an input is exactly silent. */
  correlation: number | null
  /** The highest level in each direction, clockwise from mono over the whole circle. */
  directionsDbv: number[]
}

/** Header dx = seconds covered, nPoints = directions; 20 f32 × 5 figures, then f32 × nPoints. See EncodeGoniometer server-side. */
export function decodeGoniometerFrame(buffer: ArrayBuffer): GoniometerFrame {
  const header = decodeHeader(buffer)
  const values = new Float32Array(buffer, HEADER_LENGTH, 5 + header.nPoints)
  return {
    header,
    intervalS: header.dx,
    leftDbv: values[0]!,
    rightDbv: values[1]!,
    midDbv: values[2]!,
    sideDbv: values[3]!,
    correlation: Number.isNaN(values[4]!) ? null : values[4]!,
    directionsDbv: Array.from(values.subarray(5)),
  }
}

/** One input's level meters: dBV figures are sine-equivalent RMS (a 1 V rms sine reads 0 on each). */
export interface LevelMetersFrame {
  header: StreamFrameHeader
  /** The input's digital full scale on the range in force, dBV. */
  fullScaleDbv: number
  /** How long this frame covers, seconds. */
  intervalS: number
  peakDbfs: number
  rmsFastDbv: number
  rmsSlowDbv: number
  vuDbv: number
  ppmTypeIDbv: number
  ppmTypeIIDbv: number
  /** A sample reached full scale. */
  over: boolean
}

/** Header x0 = full scale dBV, dx = seconds covered; 20 f32 × 6 in the interface's order, 44 u8 over. See EncodeLevelMeters server-side. */
export function decodeLevelMetersFrame(buffer: ArrayBuffer): LevelMetersFrame {
  const header = decodeHeader(buffer)
  const view = new DataView(buffer)
  const f = (i: number) => view.getFloat32(HEADER_LENGTH + 4 * i, true)
  return {
    header,
    fullScaleDbv: header.x0,
    intervalS: header.dx,
    peakDbfs: f(0),
    rmsFastDbv: f(1),
    rmsSlowDbv: f(2),
    vuDbv: f(3),
    ppmTypeIDbv: f(4),
    ppmTypeIIDbv: f(5),
    over: view.getUint8(HEADER_LENGTH + 24) !== 0,
  }
}

/** One product as the server measured it — see IntermodulationProduct server-side for the (m, n) convention. */
export interface IntermodulationProductFrame {
  freqHz: number
  dbv: number
  /** Relative to the method's reference (SMPTE: the HF carrier; CCIF: the RMS sum of both tones). */
  dbc: number
  m: number
  n: number
  order: number
}

export interface IntermodulationFrame {
  header: StreamFrameHeader
  /** The located tones (Hz) — carried in the header's x0/dx. */
  toneLowHz: number
  toneHighHz: number
  method: ImdMethodName
  maxOrder: number
  toneLowDbv: number
  toneHighDbv: number
  imdPercent: number
  /** 20·log10(V1 + V2): the sine whose peak equals the pair's peak. */
  sineEquivalentDbv: number
  /** 20·log10(sqrt(V1² + V2²)): the pair's true RMS. */
  combinedRmsDbv: number
  /** What every dBc in `products` is relative to. */
  referenceDbv: number
  /** Per-order figures, ascending; an order with no in-band products is absent. */
  perOrder: { order: number; percent: number }[]
  products: IntermodulationProductFrame[]
  held: boolean
}

/**
 * Intermodulation payload (offsets relative to the 20-byte header) — see EncodeIntermodulation
 * server-side:
 * 20 u8  method, 21 u8 maxOrder, 22 u16 pad, 24 f32 toneLowDbv, 28 f32 toneHighDbv, 32 f32 imdPercent,
 * 36 f32 sineEquivalentDbv, 40 f32 combinedRmsDbv, 44 f32 referenceDbv, 48 u32 orderCount,
 * 52 (u32 order, f32 percent) * orderCount, then (f32 freqHz, f32 dbv, f32 dbc, i32 m, i32 n, u32 order) * nPoints.
 */
export function decodeIntermodulationFrame(buffer: ArrayBuffer): IntermodulationFrame {
  const header = decodeHeader(buffer)
  const view = new DataView(buffer)
  let offset = HEADER_LENGTH

  const method: ImdMethodName = view.getUint8(offset) === 1 ? 'Ccif' : 'Smpte'
  const maxOrder = view.getUint8(offset + 1)
  offset += 4
  const toneLowDbv = view.getFloat32(offset, true)
  offset += 4
  const toneHighDbv = view.getFloat32(offset, true)
  offset += 4
  const imdPercent = view.getFloat32(offset, true)
  offset += 4
  const sineEquivalentDbv = view.getFloat32(offset, true)
  offset += 4
  const combinedRmsDbv = view.getFloat32(offset, true)
  offset += 4
  const referenceDbv = view.getFloat32(offset, true)
  offset += 4
  const orderCount = view.getUint32(offset, true)
  offset += 4

  const perOrder: { order: number; percent: number }[] = new Array(orderCount)
  for (let i = 0; i < orderCount; i++) {
    const order = view.getUint32(offset, true)
    offset += 4
    const percent = view.getFloat32(offset, true)
    offset += 4
    perOrder[i] = { order, percent }
  }

  const products: IntermodulationProductFrame[] = new Array(header.nPoints)
  for (let i = 0; i < header.nPoints; i++) {
    const freqHz = view.getFloat32(offset, true)
    offset += 4
    const dbv = view.getFloat32(offset, true)
    offset += 4
    const dbc = view.getFloat32(offset, true)
    offset += 4
    const m = view.getInt32(offset, true)
    offset += 4
    const n = view.getInt32(offset, true)
    offset += 4
    const order = view.getUint32(offset, true)
    offset += 4
    products[i] = { freqHz, dbv, dbc, m, n, order }
  }

  return {
    header,
    toneLowHz: header.x0,
    toneHighHz: header.dx,
    method,
    maxOrder,
    toneLowDbv,
    toneHighDbv,
    imdPercent,
    sineEquivalentDbv,
    combinedRmsDbv,
    referenceDbv,
    perOrder,
    products,
    held: (header.flags & STREAM_FLAG_HELD) !== 0,
  }
}

/** One finished IMD-vs-amplitude sweep point — see EncodeImdSweepPoint server-side for the layout. */
export interface ImdSweepPointFrame {
  header: StreamFrameHeader
  channel: StreamChannel
  pointIndex: number
  toneLowHz: number
  toneHighHz: number
  generatorSineEquivalentDbv: number
  toneLowDbv: number
  toneHighDbv: number
  sineEquivalentDbv: number
  combinedRmsDbv: number
  gainDb: number
  powerWatt: number
  imdPercent: number
  noisePercent: number
  /** Per-order percent, index 0 = order 2, contiguous. */
  orderPercent: number[]
  previewFft: SweepPreviewSeries | null
  previewScope: SweepPreviewSeries | null
  /** SweepSuspect bits, 0 for a point captured cleanly -- see sweep/suspect.ts. */
  suspect: number
}

/**
 * ImdSweepPoint payload (offsets relative to the 20-byte header): nine f32 scalars
 * (generatorSineEquivalentDbv, toneLowDbv, toneHighDbv, sineEquivalentDbv, combinedRmsDbv, gainDb,
 * powerWatt, imdPercent, noisePercent), u32 orderCount, f32[orderCount], then the two previews as
 * u32 count + (x, min, max) triples each, then u32 suspect. Header: x0 = low tone Hz, dx = high tone Hz,
 * seq = point index.
 */
export function decodeImdSweepPointFrame(buffer: ArrayBuffer): ImdSweepPointFrame {
  const header = decodeHeader(buffer)
  const view = new DataView(buffer)
  let offset = HEADER_LENGTH
  const f32 = () => {
    const v = view.getFloat32(offset, true)
    offset += 4
    return v
  }
  const u32 = () => {
    const v = view.getUint32(offset, true)
    offset += 4
    return v
  }

  const generatorSineEquivalentDbv = f32()
  const toneLowDbv = f32()
  const toneHighDbv = f32()
  const sineEquivalentDbv = f32()
  const combinedRmsDbv = f32()
  const gainDb = f32()
  const powerWatt = f32()
  const imdPercent = f32()
  const noisePercent = f32()
  const orderCount = u32()
  const orderPercent: number[] = new Array(orderCount)
  for (let i = 0; i < orderCount; i++) orderPercent[i] = f32()

  const readPreview = (): SweepPreviewSeries | null => {
    const count = u32()
    if (count === 0) return null
    const x = new Array<number>(count)
    const min = new Array<number>(count)
    const max = new Array<number>(count)
    for (let i = 0; i < count; i++) {
      x[i] = f32()
      min[i] = f32()
      max[i] = f32()
    }
    return { x, min, max }
  }
  const previewFft = readPreview()
  const previewScope = readPreview()
  // Read only when present: a frame from before the field existed simply ends here.
  const suspect = offset + 4 <= buffer.byteLength ? u32() : 0

  return {
    header,
    channel: header.channel,
    pointIndex: header.seq,
    toneLowHz: header.x0,
    toneHighHz: header.dx,
    generatorSineEquivalentDbv,
    toneLowDbv,
    toneHighDbv,
    sineEquivalentDbv,
    combinedRmsDbv,
    gainDb,
    powerWatt,
    imdPercent,
    noisePercent,
    orderPercent,
    previewFft,
    previewScope,
    suspect,
  }
}

/**
 * Mirrors Tonebench.App.Services.ThdSweepPhase. Ordinals, because the phase rides in the sweep
 * progress frame's `seq` field — it is an enumeration, not a set of independent flag bits.
 */
export const SweepPhase = {
  Idle: 0,
  DeterminingLevel: 1,
  NoiseFloor: 2,
  Sweeping: 3,
  Finished: 4,
  Cancelled: 5,
  Failed: 6,
  /** Appended with an explicit ordinal server-side; see ThdSweepPhase.DeterminingRange. */
  DeterminingRange: 7,
  /** Generator silenced between two points of a level sweep with a rest set. Appended, like DeterminingRange. */
  Resting: 8,
} as const
export type SweepPhase = (typeof SweepPhase)[keyof typeof SweepPhase]

/** One decimated (x, min, max) trace — a sweep point's FFT or oscilloscope preview. See SweepPreviewSeries server-side. */
export interface SweepPreviewSeries {
  /** Frequency (Hz) for an FFT preview, elapsed time (s) for a scope preview. */
  x: number[]
  min: number[]
  max: number[]
}

export interface SweepPointFrame {
  header: StreamFrameHeader
  freqHz: number
  channel: StreamChannel
  /** Index of this point within the sweep — the header's `seq`. Both channels of one frequency share it. */
  pointIndex: number
  thdPercent: number
  thdNPercent: number
  snrDb: number
  fundamentalDbv: number
  /** fundamentalDbv minus the generator amplitude actually used. */
  gainDb: number
  /** V1^2 / load; 0 when no load was given. */
  powerWatt: number
  /** 6th harmonic and above, power-summed into one bucket. */
  d6PlusPercent: number
  /** Generator-off residual as a % of this point's fundamental; 0 when the noise pass was skipped. */
  noisePercent: number
  /** The generator amplitude this point was played at — constant on a frequency sweep, the x axis on an amplitude one. */
  generatorDbv: number
  /** D2..D5 as a % of the fundamental, index 0 = 2nd harmonic. May be short near Nyquist. */
  harmonicPercent: number[]
  /** A small decimated spectrum around this point's fundamental, in dBV. Null if the pipeline wasn't asked to capture one. */
  previewFft: SweepPreviewSeries | null
  /** A small decimated oscilloscope trace, in volts, spanning ScopeDisplayWindow.SecondsFor(fundamentalFreqHz). Null if not captured. */
  previewScope: SweepPreviewSeries | null
  /**
   * The frequency-normalized figures (ThdMethod FrequencyNormalized): each harmonic over the
   * fundamental measured at its *own* frequency. Null on a conventional sweep, and null on a
   * normalized one for every order whose reference the sweep has not reached yet — the same point
   * is sent again, under the same pointIndex, as they fill in.
   */
  normalizedThdPercent: number | null
  /** Normalized D2..D5, index 0 = 2nd harmonic. Always four entries, each null without a reference. */
  normalizedHarmonicPercent: (number | null)[]
  normalizedD6PlusPercent: number | null
  /** SweepSuspect bits, 0 for a point captured cleanly -- see sweep/suspect.ts. */
  suspect: number
}

/** Orders 2..5 in the normalized trailer — NormalizedDistortion.IndividualOrders server-side. */
const NORMALIZED_HARMONIC_SLOTS = 4

/**
 * Sweep point payload (offsets relative to the 20-byte header):
 * 0  f32  thdPercent
 * 4  f32  thdNPercent
 * 8  f32  snrDb
 * 12 f32  fundamentalDbv
 * 16 f32  gainDb
 * 20 f32  powerWatt
 * 24 f32  d6PlusPercent
 * 28 f32  noisePercent
 * 32 f32  generatorDbv
 * 36 u32  harmonicCount
 * 40 f32 * harmonicCount   — D2..D5 as a % of the fundamental
 * ..  u32  fftPreviewCount
 * ..  (f32 x, f32 min, f32 max) * fftPreviewCount
 * ..  u32  scopePreviewCount
 * ..  (f32 x, f32 min, f32 max) * scopePreviewCount
 * ..  f32  normalizedThdPercent     — the normalized trailer, fixed 24 bytes on every frame;
 * ..  f32  normalizedD6PlusPercent    NaN = not available (decoded as null)
 * ..  f32 * 4  normalizedD2..D5
 * ..  u32  suspect               — SweepSuspect bits; absent on a frame from an older server
 *
 * x0 = the point's frequency (Hz), dx = 0, nPoints = harmonicCount, seq = the point's index. A
 * preview count of 0 decodes to `null`, not an empty array — see EncodeSweepPoint server-side.
 */
export function decodeSweepPointFrame(buffer: ArrayBuffer): SweepPointFrame {
  const header = decodeHeader(buffer)
  const view = new DataView(buffer)
  let offset = HEADER_LENGTH

  const readF32 = () => {
    const v = view.getFloat32(offset, true)
    offset += 4
    return v
  }

  const thdPercent = readF32()
  const thdNPercent = readF32()
  const snrDb = readF32()
  const fundamentalDbv = readF32()
  const gainDb = readF32()
  const powerWatt = readF32()
  const d6PlusPercent = readF32()
  const noisePercent = readF32()
  const generatorDbv = readF32()
  const harmonicCount = view.getUint32(offset, true)
  offset += 4

  const harmonicPercent: number[] = new Array(harmonicCount)
  for (let i = 0; i < harmonicCount; i++) harmonicPercent[i] = readF32()

  const readPreview = (): SweepPreviewSeries | null => {
    const count = view.getUint32(offset, true)
    offset += 4
    if (count === 0) return null

    const x: number[] = new Array(count)
    const min: number[] = new Array(count)
    const max: number[] = new Array(count)
    for (let i = 0; i < count; i++) {
      x[i] = readF32()
      min[i] = readF32()
      max[i] = readF32()
    }
    return { x, min, max }
  }

  const previewFft = readPreview()
  const previewScope = readPreview()

  // NaN is the frame's "absent"; it is only JSON that cannot carry it, which is why the point
  // itself holds null. A frame without the trailer at all (an older server) reads as all-absent
  // rather than as a read past the end.
  const readNormalized = (): number | null => {
    if (offset + 4 > buffer.byteLength) return null
    const v = readF32()
    return Number.isNaN(v) ? null : v
  }
  const normalizedThdPercent = readNormalized()
  const normalizedD6PlusPercent = readNormalized()
  const normalizedHarmonicPercent: (number | null)[] = new Array(NORMALIZED_HARMONIC_SLOTS)
  for (let i = 0; i < NORMALIZED_HARMONIC_SLOTS; i++) normalizedHarmonicPercent[i] = readNormalized()
  const suspect = offset + 4 <= buffer.byteLength ? view.getUint32(offset, true) : 0

  return {
    header,
    freqHz: header.x0,
    channel: header.channel,
    pointIndex: header.seq,
    thdPercent,
    thdNPercent,
    snrDb,
    fundamentalDbv,
    gainDb,
    powerWatt,
    d6PlusPercent,
    noisePercent,
    generatorDbv,
    harmonicPercent,
    previewFft,
    previewScope,
    normalizedThdPercent,
    normalizedHarmonicPercent,
    normalizedD6PlusPercent,
    suspect,
  }
}

export interface SweepProgressFrame {
  header: StreamFrameHeader
  index: number
  total: number
  /**
   * The point currently being measured, in the running sweep's own unit — hertz for a frequency
   * sweep, generator volts for an amplitude one — and 0 when the sweep is not on a point. One slot
   * for two units because the client already knows which axis it started; see
   * StreamFrame.EncodeSweepProgress.
   */
  currentX: number
  phase: SweepPhase
}

/** Decodes a sweep progress frame. No payload: index = nPoints, total = dx, phase = seq. */
export function decodeSweepProgressFrame(buffer: ArrayBuffer): SweepProgressFrame {
  const header = decodeHeader(buffer)
  return {
    header,
    index: header.nPoints,
    total: Math.round(header.dx),
    currentX: header.x0,
    phase: header.seq as SweepPhase,
  }
}

/**
 * Mirrors Tonebench.App.Services.FrequencyResponseTraceKind. These are the header's channel byte, so a
 * client must not read that byte as a StreamChannel on these frames — Gain is 2, which is not a
 * channel at all.
 */
export const ResponseTraceKind = {
  Left: 0,
  Right: 1,
  Gain: 2,
  /** Crosstalk, left channel driven: the right input relative to the left, dB. */
  CrosstalkLeftToRight: 3,
  /** Crosstalk, right channel driven: the left input relative to the right, dB. */
  CrosstalkRightToLeft: 4,
} as const
export type ResponseTraceKind = (typeof ResponseTraceKind)[keyof typeof ResponseTraceKind]

/** Mirrors Tonebench.App.Services.FrequencyResponsePhase. Ordinals, for the same reason as SweepPhase. */
export const ResponsePhase = {
  Idle: 0,
  DeterminingLevel: 1,
  Measuring: 2,
  Finished: 3,
  Cancelled: 4,
  Failed: 5,
  /** Appended, not slotted in beside DeterminingLevel — the ordinal is on the wire. */
  DeterminingRange: 6,
  /** Stepping a tone across the band — the stepped-sine Bode plot's counterpart of Measuring. */
  Sweeping: 7,
  /** Turning a captured impulse response into curves. */
  Analyzing: 8,
  /** Capturing an impedance fixture's open or short standard. */
  Calibrating: 9,
  /** An output-impedance run waiting for the user to change the load between its two passes. */
  WaitingForLoadChange: 10,
} as const
export type ResponsePhase = (typeof ResponsePhase)[keyof typeof ResponsePhase]

/**
 * Mirrors Tonebench.App.Services.ImpedanceTraceKind. These are the header's channel byte on an
 * Impedance frame, so a client must not read that byte as a StreamChannel there.
 */
export const ImpedanceTraceKind = {
  /** The DUT's impedance: magnitude in dB relative to 1 ohm, phase in degrees. */
  Impedance: 0,
  /** The open standard as measured — a plain dB ratio, not ohms. */
  OpenCal: 1,
  /** The short standard, likewise. */
  ShortCal: 2,
} as const
export type ImpedanceTraceKind = (typeof ImpedanceTraceKind)[keyof typeof ImpedanceTraceKind]

/**
 * One -1 dB or -3 dB reading. `lowerClamped`/`upperClamped` mean the curve never fell to the
 * threshold on that side inside the measured band, so the frequency is where the search stopped
 * rather than a corner — render those as "> 96 kHz" rather than as a number.
 */
export interface ResponseBandwidth {
  dropDb: number
  /**
   * The band is where the trace stayed within +-dropDb of the reference, not merely above
   * reference - dropDb. True for the 1 dB row (a flatness figure) and false for the 3 dB one
   * (a roll-off figure) — see BandwidthAnalyzer server-side for why they ask different questions.
   */
  symmetric: boolean
  lowerHz: number
  upperHz: number
  bandwidthHz: number
  lowerClamped: boolean
  upperClamped: boolean
}

/** Mirrors BandwidthReferenceMode. What the corners were measured down from. */
export const ResponseReferenceMode = {
  Peak: 0,
  BandMedian: 1,
} as const
export type ResponseReferenceMode = (typeof ResponseReferenceMode)[keyof typeof ResponseReferenceMode]

export interface FrequencyResponseFrame {
  header: StreamFrameHeader
  kind: ResponseTraceKind
  startFreqHz: number
  endFreqHz: number
  freqHz: Float32Array
  /** Both bounds are sent and both must be drawn — max as the line, min as the band beneath it. */
  magnitudeMinDb: Float32Array
  magnitudeMaxDb: Float32Array
  phaseDeg: Float32Array
  coherence: Float32Array
  /**
   * Group delay and phase delay per column, in seconds. Derived server-side from the
   * full-resolution phase before decimation — a derivative of `phaseDeg` here would be aliased
   * wherever the columns are finer than the FFT bins — and sampled at the column centre like the
   * phase. Physical delay only where the phase was measured against a real reference; excess delay
   * otherwise (see FrequencyResponseTrace server-side).
   */
  groupDelayS: Float32Array
  phaseDelayS: Float32Array
  oneDb: ResponseBandwidth
  threeDb: ResponseBandwidth
  peakDb: number
  peakFreqHz: number
  /**
   * The level both readings were measured from. On the trace rather than on each reading because
   * they share one by construction; the chart draws this line and its thresholds from it, and
   * cannot re-derive it — these columns are decimated and the corners were searched on the
   * full-resolution trace.
   */
  referenceDb: number
  referenceMode: ResponseReferenceMode
  /** The requested reference band held no bins in the analysed range, so the peak was used instead. */
  referenceFellBackToPeak: boolean
}

export interface FrequencyResponseProgressFrame {
  header: StreamFrameHeader
  taken: number
  total: number
  phase: ResponsePhase
  /** dBV. Solved by the probe in output-voltage mode, so it is the one number worth watching mid-run. */
  generatorAmpDbv: number
}

/** Hand-mirrors StreamFrame.EncodeFrequencyResponse. See that method for the byte layout. */
export function decodeFrequencyResponseFrame(buffer: ArrayBuffer): FrequencyResponseFrame {
  const header = decodeHeader(buffer)
  const view = new DataView(buffer)
  const columns = header.nPoints

  // Copied out rather than viewed in place: the columns are interleaved, so a zero-copy view would
  // have to be strided, and unlike a spectrum frame these arrive once per measurement rather than
  // twenty times a second.
  const freqHz = new Float32Array(columns)
  const magnitudeMinDb = new Float32Array(columns)
  const magnitudeMaxDb = new Float32Array(columns)
  const phaseDeg = new Float32Array(columns)
  const coherence = new Float32Array(columns)
  const groupDelayS = new Float32Array(columns)
  const phaseDelayS = new Float32Array(columns)

  let offset = HEADER_LENGTH
  for (let i = 0; i < columns; i++) {
    freqHz[i] = view.getFloat32(offset, true)
    magnitudeMinDb[i] = view.getFloat32(offset + 4, true)
    magnitudeMaxDb[i] = view.getFloat32(offset + 8, true)
    phaseDeg[i] = view.getFloat32(offset + 12, true)
    coherence[i] = view.getFloat32(offset + 16, true)
    groupDelayS[i] = view.getFloat32(offset + 20, true)
    phaseDelayS[i] = view.getFloat32(offset + 24, true)
    offset += 28
  }

  const oneDb = readBandwidth(view, offset)
  const threeDb = readBandwidth(view, offset + 20)
  offset += 40

  return {
    header,
    kind: header.channel as number as ResponseTraceKind,
    startFreqHz: header.x0,
    endFreqHz: header.dx,
    freqHz,
    magnitudeMinDb,
    magnitudeMaxDb,
    phaseDeg,
    coherence,
    groupDelayS,
    phaseDelayS,
    oneDb,
    threeDb,
    peakDb: view.getFloat32(offset, true),
    peakFreqHz: view.getFloat32(offset + 4, true),
    referenceDb: view.getFloat32(offset + 8, true),
    referenceMode: view.getUint8(offset + 12) as ResponseReferenceMode,
    referenceFellBackToPeak: view.getUint8(offset + 13) !== 0,
  }
}

function readBandwidth(view: DataView, offset: number): ResponseBandwidth {
  return {
    dropDb: view.getFloat32(offset, true),
    lowerHz: view.getFloat32(offset + 4, true),
    upperHz: view.getFloat32(offset + 8, true),
    bandwidthHz: view.getFloat32(offset + 12, true),
    lowerClamped: view.getUint8(offset + 16) !== 0,
    upperClamped: view.getUint8(offset + 17) !== 0,
    symmetric: view.getUint8(offset + 18) !== 0,
  }
}

export interface ImpedanceFrame {
  header: StreamFrameHeader
  kind: ImpedanceTraceKind
  startFreqHz: number
  endFreqHz: number
  freqHz: Float32Array
  /**
   * dB relative to 1 ohm for an Impedance curve, a plain dB ratio for a calibration standard.
   * Both bounds are sent and both must be drawn — max as the line, min as the band beneath it.
   */
  magnitudeMinDbOhms: Float32Array
  magnitudeMaxDbOhms: Float32Array
  phaseDeg: Float32Array
  coherence: Float32Array
  /** The largest |Z| in the analysed band and where it sits — a driver's resonance. */
  peakDbOhms: number
  peakFreqHz: number
}

export interface ImpedanceProgressFrame {
  header: StreamFrameHeader
  taken: number
  total: number
  phase: ResponsePhase
  generatorAmpDbv: number
}

/** Hand-mirrors StreamFrame.EncodeImpedance. See that method for the byte layout. */
export function decodeImpedanceFrame(buffer: ArrayBuffer): ImpedanceFrame {
  const header = decodeHeader(buffer)
  const view = new DataView(buffer)
  const columns = header.nPoints

  const freqHz = new Float32Array(columns)
  const magnitudeMinDbOhms = new Float32Array(columns)
  const magnitudeMaxDbOhms = new Float32Array(columns)
  const phaseDeg = new Float32Array(columns)
  const coherence = new Float32Array(columns)

  let offset = HEADER_LENGTH
  for (let i = 0; i < columns; i++) {
    freqHz[i] = view.getFloat32(offset, true)
    magnitudeMinDbOhms[i] = view.getFloat32(offset + 4, true)
    magnitudeMaxDbOhms[i] = view.getFloat32(offset + 8, true)
    phaseDeg[i] = view.getFloat32(offset + 12, true)
    coherence[i] = view.getFloat32(offset + 16, true)
    offset += 20
  }

  return {
    header,
    kind: header.channel as number as ImpedanceTraceKind,
    startFreqHz: header.x0,
    endFreqHz: header.dx,
    freqHz,
    magnitudeMinDbOhms,
    magnitudeMaxDbOhms,
    phaseDeg,
    coherence,
    peakDbOhms: view.getFloat32(offset, true),
    peakFreqHz: view.getFloat32(offset + 4, true),
  }
}

export function decodeImpedanceProgressFrame(buffer: ArrayBuffer): ImpedanceProgressFrame {
  const header = decodeHeader(buffer)
  return {
    header,
    taken: header.nPoints,
    total: Math.round(header.dx),
    phase: header.seq as ResponsePhase,
    generatorAmpDbv: header.x0,
  }
}

export interface ResponsePreviewFrame {
  header: StreamFrameHeader
  /** The input the capture came from — 0 left, 1 right. */
  channel: StreamChannel
  /** The point's index in the run, in the order it was measured. */
  pointIndex: number
  /** The tone that was playing. The key the client files the preview under. */
  freqHz: number
  previewFft: SweepPreviewSeries | null
  previewScope: SweepPreviewSeries | null
}

/**
 * Decodes a ResponsePreview frame — `u32 fftCount, (f32 x, f32 min, f32 max) * fftCount`, then the
 * same again for the waveform. Either count may be 0, which is an absent preview rather than an
 * empty one; see StreamFrame.EncodeResponsePreview.
 */
export function decodeResponsePreviewFrame(buffer: ArrayBuffer): ResponsePreviewFrame {
  const header = decodeHeader(buffer)
  const view = new DataView(buffer)
  let offset = HEADER_LENGTH

  const readPreview = (): SweepPreviewSeries | null => {
    const count = view.getUint32(offset, true)
    offset += 4
    if (count === 0) return null

    const x = new Array<number>(count)
    const min = new Array<number>(count)
    const max = new Array<number>(count)
    for (let i = 0; i < count; i++) {
      x[i] = view.getFloat32(offset, true)
      min[i] = view.getFloat32(offset + 4, true)
      max[i] = view.getFloat32(offset + 8, true)
      offset += 12
    }
    return { x, min, max }
  }

  return {
    header,
    channel: header.channel,
    pointIndex: header.seq,
    freqHz: header.x0,
    previewFft: readPreview(),
    previewScope: readPreview(),
  }
}

export function decodeFrequencyResponseProgressFrame(buffer: ArrayBuffer): FrequencyResponseProgressFrame {
  const header = decodeHeader(buffer)
  return {
    header,
    taken: header.nPoints,
    total: Math.round(header.dx),
    phase: header.seq as ResponsePhase,
    generatorAmpDbv: header.x0,
  }
}
