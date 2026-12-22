// Hand-written client for the endpoints in docs/tonebench-stack-spec.md §4.1.
// Wire shapes must stay in sync with Tonebench.App/Endpoints/*.cs by hand — no codegen.

import { apiErrorMessage } from './errorMessage'
// The wire shape of an annotation is the module's own, re-exported here rather than redeclared, so
// the chart, the panel, the report and the four requests below cannot drift into two ideas of one.
import type { ChartAnnotation } from '../measurements/chartAnnotations'

export type { ChartAnnotation }

export interface DeviceStatus {
  connected: boolean
  productName: string
  serialNumber: string
  firmwareVersion: string
  isSimulated: boolean
  inputRangeDbv: number
  outputRangeDbv: number
  acquiring: boolean
  generatorLeft: GeneratorChannelState
  generatorRight: GeneratorChannelState
  /** Simulated DUT noise floor on/off; null when the device isn't the simulator. */
  simulatedNoiseEnabled: boolean | null
  /** Simulated DUT mains hum on/off; same null convention. */
  simulatedHumEnabled: boolean | null
  /**
   * The simulated generator's fixed harmonic stack (H2 −46 dBc, 0.51 % THD) on/off; same null
   * convention. The nonlinear amplifier models drop the stack regardless, so under one of those the
   * value is reported but has no effect.
   */
  simulatedHarmonicsEnabled: boolean | null
  /**
   * Which simulated device under test is patched in; null when the device isn't the simulator.
   * Unlike the two switches above this changes the DUT's response rather than what is added to it.
   */
  simulatedDut: SimulatedDutModel | null
  /**
   * The simulator's inter-channel coupling (−70 dB, rising above 6 kHz) on/off; same null
   * convention. Off, the simulated channels are perfectly separate and a crosstalk sweep reads the
   * noise floor.
   */
  simulatedCrosstalkEnabled: boolean | null
  /** The simulated amplifier's output stage — None (an ideal source), SolidState or TubeAmp; null when the device isn't the simulator. */
  simulatedOutputStage: SimulatedOutputStageModel | null
  /** What hangs on the simulated amplifier's output; null when the device isn't the simulator. */
  simulatedLoad: SimulatedLoad | null
  /** What the simulator has wired to its input instead of its own generator; null when the device isn't the simulator. */
  simulatedExternalSource: SimulatedExternalSourceModel | null
  /**
   * Which analyzer the session is talking to. Separate from `isSimulated`, which describes a
   * *connected* device and so reads false while the simulator is selected but not yet up.
   */
  deviceKind: DeviceKindName
  /** Input autoranging on/off; null when the device has no autoranging (the simulator). */
  autoRangeEnabled: boolean | null
  /**
   * Who is choosing the two analog ranges — see the status bar's Ranging control. Unlike
   * `autoRangeEnabled` this is never null: the simulator has no hardware ranger but it does have
   * both attenuators, so the mode means the same thing on either analyzer. Always 'Auto' at
   * startup; nothing persists it.
   */
  rangingMode: RangingModeName
  /**
   * The generator is asking for more than the output range's full scale *right now*, so what reaches
   * the DUT is clipped. Reachable under either ranging mode: Auto derives the range from the
   * generator, but when nothing fits it takes the largest range there is and that one still clips.
   */
  outputRangeClipping: boolean
  /**
   * The generator clipped at some point since the current acquisition started. The live flag above
   * cannot say this: a sweep configures a stimulus per point, so the loudest ones can overrun the
   * DAC and be gone again before the curve is on screen. Per acquisition, like the drop counters.
   */
  outputClippedDuringAcquisition: boolean
  /**
   * The capture on screen came within half a decibel of the input range's full scale, so the ADC
   * may have clipped it. Of the record, not of the run: see DeviceStatusResponse.InputOverRange.
   * Absent from a server older than the flag.
   */
  inputOverRange?: boolean
  /**
   * How long, in ms, a peak must stay under-range before autoranging steps to a more sensitive
   * range. Same null-means-no-autoranging convention as autoRangeEnabled.
   */
  autoRangeStepDownDelayMs: number | null
  /** Whether generator tones are snapped to the nearest coherent FFT bin. generatorLeft/Right Tones are the snapped values. */
  generatorSnapToBin: boolean
  /**
   * True once a device the app *was* connected to went away — an unplugged cable, mid-session.
   * Comes with connected=false: the server releases the dead handle, so this is the reason for the
   * disconnect rather than a state of its own, and Connect brings the device back once it returns.
   */
  deviceLost: boolean
  /**
   * RX chunks dropped since connect because the consumer fell behind. Each one is a hole in the
   * sample stream, so the FFT records around it are spliced — non-zero means noise-floor readings
   * are suspect, not just that a display frame was skipped.
   */
  droppedRxChunks: number
  droppedBlocks: number
  /**
   * Stream frames the worst-off connected client has had evicted from its WebSocket queue since
   * this acquisition started. Not a hole in the sample stream like the two counters above — the
   * measurement and anything saved from it are sound — but one tick's frames are a set this client
   * pairs by seq, so non-zero means what is drawn may be torn: the oscilloscope's "no fundamental
   * to remove" flicker, which has no other tell that distinguishes it from a server-side cause.
   */
  droppedStreamFramesMax: number
  /** The same summed over every connected client; both, because one stalled tab says nothing about the others. */
  droppedStreamFramesTotal: number
  /**
   * What the startup integrity check found wrong with a database file, or null when both files are
   * sound. Shown in the status bar from the first poll, so a damaged file is announced rather than
   * discovered as a 500 on one history entry days later.
   */
  databaseProblem: string | null
  /** Whether `databaseProblem` is the configuration file's, which `repairConfigDatabase` can rebuild. */
  configDatabaseRepairable: boolean
  /**
   * The gain of whatever sits between the DUT and the left input, in dB (a 10:1 divider is −20),
   * undone on every sample so every level the app reports is the DUT's. 0 with nothing in the
   * path. The *effective* one: each bench stores its own, and this is whichever analyzer is live.
   * Edited from the status bar's Ext. gain badge.
   */
  externalGainLeftDb: number
  /** The same for the right input. */
  externalGainRightDb: number
  /**
   * The analyzer's housekeeping sensors, or null on a device that has none (the simulator) and
   * before the first reading. A cached *last* reading: the server refreshes it on the same
   * throttled liveness exchange this poll already triggers, and never while a stream is running —
   * so during an acquisition these numbers are whatever they were when it started.
   */
  telemetry: DeviceTelemetry | null
  /**
   * The chosen sound-card input, or null when the analyzer is not a sound card — the same null
   * convention as the `simulated*` fields, so the bar gates on this rather than on a kind string.
   */
  /**
   * On a split, the kind of the capturing half; null on every other analyzer. The bar names both
   * devices from these two, and the telemetry rows are gated on them — a QA40x inside a split still
   * has its three sensors, and the row it reserves is part of what the bar's width is laid out
   * around.
   */
  splitInputKind: SplitHalfKindName | null
  /** The generating half's kind. See `splitInputKind`. */
  splitOutputKind: SplitHalfKindName | null
  /**
   * What the generator is busy turning into a stimulus, or null when nothing is.
   *
   * Null for all but one kind. Every other stimulus here is arithmetic on a handful of parameters;
   * an arbitrary waveform is a file read off disk, resampled onto the analyzer's grid and then
   * filtered — tens of seconds for a long one, during which nothing used to say whether the app
   * was working or wedged.
   */
  preparingStimulus: string | null
  /**
   * How far through, 0 to 1, or null where the step has no measurable length — which is why the
   * bar is drawn only where this is a number, and the label alone where it is not.
   */
  preparingStimulusFraction: number | null
  /**
   * Whether a pass-through is attached — whether the DAC is playing what the input captured.
   *
   * Its own field rather than inferred from the generator kinds, because those say what was *asked*
   * for and this says whether a source is really feeding the DAC. The two differ for the moment
   * between a configure and the stream coming up, and after a stream stops, which is exactly when a
   * reader wonders why it has gone quiet.
   */
  passthroughActive: boolean
  /** Frames the DAC asked a pass-through for and did not get, played as silence. Zero on a healthy stream of any length. */
  passthroughUnderrunFrames: number
  /** Frames a pass-through had to throw away because its ring was full — on a split bench, two clocks drifting apart. */
  passthroughOverrunFrames: number
  /** Samples a pass-through would clip the DAC with. The output range is derived to make this impossible. */
  passthroughClippedSamples: number
  /** Whether the shortened DAC queue was asked for. */
  passthroughLowLatency: boolean
  /** How much audio the DAC is holding ahead of real time, in ms — the floor on a pass-through's own delay. */
  passthroughLatencyMs: number
  /**
   * Whether generator levels mean the voltage between OUT+ and OUT− (balanced) rather than on OUT+
   * alone. Always false on an analyzer that cannot be balanced. Optional for a server that predates it.
   */
  outputBalanced?: boolean
  /** Whether this analyzer offers the choice at all — a QA40x does, a sound card does not. */
  supportsBalancedOutput?: boolean
  /**
   * The highest generator level the bench can play, in dBV: the top output range, 6.02 dB higher on a
   * balanced output. Null with no output ladder. What every panel's level ceiling is.
   */
  maxGeneratorDbv?: number | null
  /** Microphone correction switched on (Configuration ▸ Acquisition). No chip is drawn while it is off. */
  microphonesEnabled?: boolean
  /** The microphone assigned to the left input, null for none. */
  microphoneLeft?: string | null
  /** Likewise for the right input. */
  microphoneRight?: string | null
  soundCardInputDevice: string | null
  soundCardOutputDevice: string | null
  /**
   * False until both calibration steps have run. An uncalibrated card still measures every *ratio*
   * exactly, because a consistent wrong full-scale constant cancels; what it cannot do is name a
   * voltage, and the bar says so.
   */
  soundCardCalibrated: boolean | null
  /**
   * Whether the bar reads the two external gains in dB or as a ratio — `'Db'` or `'Times'`.
   * Display only: the stored value is dB. The *effective* unit, like the gains themselves, since
   * each bench stores its own. Never null.
   */
  externalGainUnit: string
}

/**
 * The figures QuantAsylum's own software shows beside the firmware version, less the isolated-rail
 * current — a QA403 answers that register with a constant rather than a measurement, which is why
 * the vendor's own status bar shows `---` for it. Units are settled server-side — volts, milliamps,
 * degrees Celsius — so this is formatting only.
 */
export interface DeviceTelemetry {
  usbVoltageV: number
  usbCurrentMa: number
  temperatureC: number
}

/**
 * What the simulator pretends is patched between its generator and its input. A straight wire has
 * no response and no memory, which is enough for a spectrum and useless for anything whose subject
 * is what a DUT does over time — an impulse response, a gated magnitude, either decay surface.
 */
export type SimulatedDutModel =
  | 'StraightWire'
  | 'TubeAmplifier'
  | 'Loudspeaker'
  | 'BandpassFilter'
  | 'MarginallyStable'
  | 'Oscillating'
  // Nonlinear amplifiers: the models whose distortion depends on level or frequency. Selecting one
  // switches off the simulator's fixed additive harmonic stack, so the DUT's own curve is what shows.
  | 'TriodeSingleEnded'
  | 'ClassAbCrossover'
  | 'SolidStateClipping'
  | 'TransformerCoreSaturation'
  // The two that depend on the signal's SLOPE and on its SIZE IN CODES rather than on its
  // amplitude: a slew limiter, whose distortion rises with frequency, and an undithered converter,
  // whose distortion is the only one here that gets better as the level rises.
  | 'SlewRateLimited'
  | 'QuantisedOutput'
  | 'Compressor'
  | 'SampleAndHold'
  // Linear DUTs with a shape of their own: the RIAA curve (the one DUT that is not unity across the
  // band) and a processor with real latency.
  | 'PhonoRiaa'
  | 'DigitalProcessor'
  // Low-pass filters, all at 2 kHz. The first two are the orders a pole-zero fit can be checked
  // against exactly (one real pole; one pair at Q = 1/√2); the four below are the classic
  // fifth-order alignments — one corner, four different trades.
  | 'FirstOrderLowPass'
  | 'SecondOrderLowPass'
  | 'ButterworthLowPass'
  | 'ChebyshevLowPass'
  | 'BesselLowPass'
  | 'EllipticLowPass'
  // Fixtures rather than DUTs: each is a reference resistor with a load hanging off it, so unlike
  // every model above they are deliberately not unity gain — a divider never is.
  | 'ImpedanceResistive'
  | 'ImpedanceReactive'
  | 'ImpedanceLoudspeaker'
  | 'ImpedanceCapacitive'
  | 'ImpedanceShort'
  | 'ImpedanceOpen'
  // Not a DUT on one input but a stereo volume control on both, turning itself down and back up on
  // a fixed schedule with a known tracking error between its gangs -- see SimulatedPotentiometer.
  | 'StereoPotentiometer'
  | 'WarmingAmplifier'
  | 'BalancedInputCommonMode'
  // An amplifier on a rectified supply: its output on the left, its rail on the right through a
  // 10:1 probe -- see SimulatedSupplyRipple. For the FFT screen's Ripple tab.
  | 'SupplyRipple'
  // An inverting stage (gain -1 behind a 5 Hz coupling) on the left input: the impulse screen's
  // polarity reading must read Inverted on it.
  | 'InvertingStage'

/**
 * Real QA403 over USB, the synthetic device, or a sound card with an analog front-end. Switchable
 * at runtime — no restart, no flag.
 */
export type DeviceKindName = 'Hardware' | 'Simulated' | 'SoundCard' | 'Split'

/** The two halves a `Split` analyzer can be made of. A split cannot be half of a split. */
export type SplitHalfKindName = 'Hardware' | 'Simulated' | 'SoundCard'

/**
 * The clock difference measured on the bench as it stands — what both device dialogs show.
 *
 * `twoClocks` is the distinction a null `ppm` cannot make on its own: a bench with one device has
 * no such quantity at all, where one with two has simply never measured it. The first wants no
 * drift panel; the second wants one, with a button.
 */
export interface BenchClockDrift {
  ppm: number | null
  spreadPpm: number | null
  sigmaPpm: number | null
  toneMarginDb: number | null
  measuredUtc: string | null
  outputLabel: string | null
  inputLabel: string | null
  twoClocks: boolean
}

/** Mirrors Tonebench.Data.SplitDeviceConfig: which device plays, which captures, and at what rate. */
export interface SplitDeviceConfig {
  /** The capturing half. */
  inputKind: SplitHalfKindName
  /** The generating half. */
  outputKind: SplitHalfKindName
  /**
   * The rate the generating half is streamed at, or 0 for "follow the analysis rate" — which is the
   * default and makes a split behave exactly like a single device.
   *
   * Two rates have to be an integer ratio, which every rate the app offers is (all are power-of-two
   * multiples of 48 kHz). The server refuses a pair that is not, because nothing periodic — the
   * chirp, the noise sequence, the multitone comb — can line up with the analysis record otherwise.
   */
  generatorSampleRateHz: number
}

/**
 * Who picks the input and output attenuators. One mode for both: they are the two ends of the same
 * analog path, and the reasons to pin either are the same reason. Mirrors Tonebench.App's RangingMode.
 */
export type RangingModeName = 'Auto' | 'Manual'

/** Patch for the simulated DUT's signal profile — omitted fields are left alone. */
export interface SimulatedProfileRequest {
  noiseEnabled?: boolean
  humEnabled?: boolean
  harmonicsEnabled?: boolean
  dut?: SimulatedDutModel
  crosstalkEnabled?: boolean
  outputStage?: SimulatedOutputStageModel
  load?: SimulatedLoad
  externalSource?: SimulatedExternalSourceModel
}

/**
 * What the simulator has wired to its *input* instead of its own generator — the knob that makes a
 * pass-through testable without hardware.
 *
 * It *replaces* the generator's contribution at the input rather than adding to it, which is what
 * removes the feedback loop: the simulator wires its generator to its own input, so adding would be
 * an insert patched back to itself.
 */
export type SimulatedExternalSourceModel = 'None' | 'Tone' | 'PinkNoise' | 'TapeTransport'

/** How a voltage was entered. A card calibrated against the wrong one is 3.01 dB out. */
export type VoltageEntryUnitName = 'Rms' | 'Peak'

/** One device the picker can offer. */
export interface SoundCardOption {
  hostApi: string
  name: string
  /**
   * The physical interface this device belongs to. The picker offers a card first and its inputs
   * and outputs second, which is what keeps both sides on one card and therefore on one clock.
   */
  interfaceName: string
  hostApiKind: string
  maxInputChannels: number
  maxOutputChannels: number
  /** One device carrying both directions — what ASIO gives, and what nothing else on Windows does. */
  isFullDuplex: boolean
  /** 'Trusted', 'RequiresExclusive' or 'Resamples'. A resampling host API cannot be believed. */
  trust: string
  /** Sort key: the host APIs that reach the hardware first, the ones that resample last. */
  preference: number
  /**
   * Whether the driver has a settings panel of its own — ASIO only, where the buffer size, the
   * clock source and often the sample rate live, none of which PortAudio can set. Windows' own
   * sound panel is not an equivalent: it configures the mixer, which exclusive mode bypasses.
   */
  hasControlPanel: boolean
}

export interface SoundCardControlPanelResult {
  /**
   * True when the driver accepted the request and returned at once, meaning no window appeared —
   * some ASIO drivers keep their settings in a separate application. A guess from the timing, and
   * the only one available: ASIO offers no way to ask whether a window was shown.
   */
  nothingAppeared: boolean
}

/** Mirrors Tonebench.Device.SoundCard.SoundCardHostApiOption. */
export interface SoundCardHostApiOption {
  name: string
  /** 'Asio', 'Wasapi', 'WdmKs', 'DirectSound', 'Mme', 'Alsa', 'Jack' or 'Other'. */
  kind: string
  /**
   * Every device listed under this host API, **those reporting no channels at all included** — a
   * driver that starts but cannot reach its hardware. See {@link hostApiNotes}.
   */
  deviceCount: number
  /** Devices with at least one input channel, i.e. the ones the picker can offer. */
  inputCount: number
  outputCount: number
  trust: string
  preference: number
}

export interface SoundCardInventory {
  /** False when PortAudio itself would not start — the dialog says so rather than showing "no cards". */
  available: boolean
  version: string
  /**
   * Every host API the audio library carries, those that found nothing included. That is what
   * tells "this build has no ASIO" from "ASIO is here and no driver answered" — states the two
   * device lists below cannot distinguish, since neither holds anything for either of them.
   */
  hostApis: SoundCardHostApiOption[]
  inputs: SoundCardOption[]
  outputs: SoundCardOption[]
  problem: string | null
  /**
   * The rates a pairing is asked about, which is the app's list and not any card's.
   *
   * Sent so the dialog can tell a rate the driver refused from one that was never asked for — the
   * Sample rates row printed the probe result as though it were the card's own ceiling, which is
   * how a DAC that goes to 768 kHz came to read "48, 96 and 192 kHz". Null only when the audio
   * library would not start, where a list of candidates is no use.
   */
  candidateRatesHz: number[] | null
}

/** Mirrors Tonebench.App.Services.DatabaseRepairResponse. */
export interface DatabaseRepairResult {
  /** The rebuilt file passed its check. False means it was rebuilt and is still damaged. */
  repaired: boolean
  damagedCopyPath: string
  rowsRecovered: number
  /** A floor rather than a count where `countIsExact` is false. */
  rowsLost: number
  countIsExact: boolean
  /** One sentence for the user, built on the server so the wording lives with the facts. */
  summary: string
}

export interface SoundCardProbe {
  sampleRatesHz: number[]
  /** 'FullDuplexDevice', 'NamesMatch' or 'Unknown'. Advisory — WDM-KS names carry no interface at all. */
  pairing: string
  inputTrust: string
  outputTrust: string
  problem: string | null
}

/** Mirrors Tonebench.Data.SoundCardConfig. */
export interface SoundCardConfig {
  inputHostApi: string
  inputDeviceName: string
  outputHostApi: string
  outputDeviceName: string
  inputChannelOffset: number
  outputChannelOffset: number
  /**
   * How long to throw away after a stream is opened, before anything is analysed — the card's own
   * settling, not the DUT's (that is Capture delay). Only ever paid on a real open, which in
   * practice means a sample-rate change.
   */
  streamStartSettleMs: number
  /** Null until that step has run: an uncalibrated card reports dBFS and says so. */
  outputFullScalePeakMv: number | null
  inputFullScalePeakMvLeft: number | null
  inputFullScalePeakMvRight: number | null
  calibratedUtc: string | null
  /**
   * Which hardware each full scale was measured on — see `SoundCardConfig`'s own remarks. Empty is
   * "not recorded", which is every document written before 2026-11-11 and is **not** the same as
   * "differs": a bench calibrated last year must not be told its calibration is stale merely
   * because this build cannot tell.
   */
  outputCalibratedHostApi: string
  outputCalibratedDeviceName: string
  outputCalibratedChannelOffset: number
  inputCalibratedHostApi: string
  inputCalibratedDeviceName: string
  inputCalibratedChannelOffset: number
  frontEndGainLeftDb: number
  frontEndGainRightDb: number
  gainDisplayUnit: string
  /** Below this a sweep reports the card's own AC coupling as DUT response. */
  minStimulusFrequencyHz: number
  /**
   * What the Clock drift test last measured on this bench, and how well.
   *
   * All null until it has been run. These are **provenance, not a decision**: whether a chirp
   * measurement may actually be corrected is the server's answer on `/api/device/ranges`
   * (`ClockDriftCorrection.ForBench`, four separate conditions), and nothing in the client
   * re-derives it. The sound-card dialog shows these so a figure that was measured a week ago can
   * still be judged — a bare ppm number with no scatter beside it cannot be.
   */
  clockDriftPpm: number | null
  /** Raw max minus min. The only figure that reveals an outlier at all; nothing keys on it. */
  clockDriftSpreadPpm: number | null
  /** The robust scatter of one reading. Read against the spread, this separates one bad record from a run that never settled. */
  clockDriftSigmaPpm: number | null
  /** The **weakest** record's tone margin over the run, in dB — the worst, not the mean. */
  clockDriftToneMarginDb: number | null
  clockDriftMeasuredUtc: string | null
  /** Which two devices it was measured between, so a figure can be seen not to describe this pairing. */
  clockDriftInputDeviceName: string
  clockDriftOutputDeviceName: string
}

/** Which programmable load this bench has, if any. Chosen in Configuration ▸ Acquisition. */
export type ProgrammableLoadKindName = 'None' | 'Qa451' | 'Simulated'

/** One poll of the load. Mirrors `LoadReadingResponse` in Tonebench.App/Services/LoadSessionService.cs. */
export interface ProgrammableLoadReading {
  /** Whole degrees — the device reports a signed byte, so do not print decimals. */
  leftTemperatureC: number
  rightTemperatureC: number
  /**
   * DC current through the sense path, in amps. **Quantised to about 48.5 mA** on the bench unit
   * whatever the wire's milliamp units suggest, so two decimals is all it can mean and a single
   * sample is worth no better than ~50 mA (docs/qa451-protocol.md).
   */
  currentA: number
  /** A heatsink is over temperature — 60 °C on a QA451B, which also disconnects the loads. */
  overTemperature: boolean
  overCurrent: boolean
  /**
   * A fault has latched in hardware and **no command clears it** — the USB cable has to be pulled.
   * True for every over-current trip.
   */
  requiresReplug: boolean
  /** All nine status bits as the device sent them; only five are understood. */
  rawStatusBits: number
}

/** Mirrors `LoadStatusResponse`. Everything the load screens need, in one document. */
export interface ProgrammableLoadStatus {
  kind: ProgrammableLoadKindName
  connected: boolean
  model: string | null
  firmwareVersion: number | null
  requiredFirmwareVersion: number | null
  firmwareSupported: boolean | null
  /** The only usable identifier: the device's own serial register answers a placeholder. */
  usbSerial: string | null
  /** What this device can present, in ohms, 0 meaning open. */
  supportedImpedances: number[]
  /**
   * The engaged load in ohms, or **null when that is not known** — a real state, not a gap: it is
   * what a connect that skipped the reset leaves behind until a poll reads the relays back. Never
   * read null as Open.
   */
  impedanceOhms: number | null
  /** Whether the DUT supply switch is closed; null when not known, as above. */
  dutPowerOn: boolean | null
  reading: ProgrammableLoadReading | null
  /** Why it is not connected, when it is not — the server's own sentence. */
  error: string | null
}

export interface SoundCardLevels {
  /** Peak on that input as dB below full scale, or null when nothing has been analysed. */
  leftDbFs: number | null
  rightDbFs: number | null
  /** False when nothing is streaming, so the bars read as idle rather than as silence. */
  acquiring: boolean
  /**
   * The calibration tone's level, or null when none is playing. Carried on this poll so the
   * dialog's idea of whether a tone is up cannot drift from the server's.
   */
  playingDbFs: number | null
}

export interface SoundCardCalibrationState {
  running: boolean
  /** The level currently playing, or null when no tone is up. */
  playingDbFs: number | null
  toneHz: number
  outputLevelsDbFs: number[]
}

export interface SoundCardCalibrationResult {
  outputFullScalePeakMv: number | null
  inputFullScalePeakMvLeft: number | null
  inputFullScalePeakMvRight: number | null
  measuredDbFs: number | null
  /** How far apart the two inputs are. Several dB is a wiring mistake, which is what it is for. */
  channelDifferenceDb: number | null
  warning: string | null
}

/** Mirrors Tonebench.Device.Simulation.SimulatedOutputStageModel. */
export type SimulatedOutputStageModel = 'None' | 'SolidState' | 'TubeAmp'

/** Mirrors Tonebench.Device.Simulation.SimulatedLoad. */
export type SimulatedLoad = 'Open' | 'EightOhms' | 'FourOhms'

/** Mirrors Tonebench.Device.GeneratorKind — exactly one stimulus is active per channel. */
/**
 * `POST /api/generator/settle-level` — see the server's `StimulusLevelStartRequest`. The two
 * channel blocks are the same ones an ordinary generator write carries, filter chains included, so
 * what the probe plays is what the measurement will play.
 */
export interface StimulusLevelStartRequest {
  left: GeneratorChannelRequest
  right: GeneratorChannelRequest
  levelValue: number
  loadOhms: number
  sampleRateHz?: number
  snapToBin?: boolean
  /** Which analyzer input the DUT's output is on. "Left" when absent. */
  measuredChannel?: 'Left' | 'Right'
  levelMode?: SweepLevelMode
  levelUnit?: SweepLevelUnit
  /**
   * The band a non-tone stimulus's RMS is read over, both ends or neither. The oscilloscope sends
   * its whole captured band (scope/generator.ts's `scopeLevelBandHz`); the FFT screen sends
   * nothing and gets its own measurement band.
   */
  bandLoHz?: number
  bandHiHz?: number
}

/**
 * What the probe settled on. `offsetDb` is the contract: shift every level of the staged stimulus
 * by this many dB (`offsetStimulusLevels`). The rest is what the panel reports, so the figure is
 * never a silent claim.
 */
export interface StimulusLevelResponse {
  offsetDb: number
  stimulusLevelDbv: number
  /** Null where the probe ran out of iterations and the level it settled on was never measured. */
  measuredDbv: number | null
  reading: string
}

export type GeneratorKind =
  | 'Off'
  | 'Tones'
  | 'Multitone'
  | 'WhiteNoise'
  | 'EchoChirp'
  | 'Square'
  | 'Triangle'
  | 'Sawtooth'
  | 'Pulse'
  | 'ToneBurst'
  | 'DcLevel'
  | 'Arbitrary'
  | 'Passthrough'

/** Mirrors Tonebench.Device.SmoothingOctaves. Stored and round-tripped only; the FR measurement that consumes it is a later phase. */
export type SmoothingOctaves =
  | 'None'
  | 'OneOver96'
  | 'OneOver48'
  | 'OneOver24'
  | 'OneOver12'
  | 'OneOver6'
  | 'OneOver3'

export interface MultitoneSettings {
  tonesPerOctave: number
  /** Combined RMS of the comb, dBV — exact only at 0 dB/octave rolloff. */
  totalRmsDbv: number
  rolloffDbPerOctave: number
}

export interface WhiteNoiseSettings {
  /** Broadband RMS, dBV. */
  levelDbv: number
}

export interface EchoChirpSettings {
  amplitudeDbv: number
  startFreqHz: number
  endFreqHz: number
  smoothing: SmoothingOctaves
}

/**
 * Shape parameters, shared by square, triangle, sawtooth and pulse (the kind is which) — mirrors
 * Tonebench.Device.PeriodicWaveSettings.
 */
export interface PeriodicWaveSettings {
  /** What was asked for. The frequency actually played is quantised to a whole even sample period — see periodicWave.ts. */
  freqHz: number
  /** The waveform's total rms, dBV. Not a peak: a square's and a pulse's peak equal this, a triangle's and a sawtooth's are sqrt(3) times it. */
  levelDbv: number
  /**
   * How much of a pulse's period sits at +peak; 50 makes it a square exactly. Read by that kind
   * alone — the other three shapes carry it because they share one settings record, the way the
   * noise kinds share theirs.
   *
   * On the way *back* from the server this is the duty really played, rounded to a whole sample
   * like the frequency is.
   */
  dutyPercent: number
}

/**
 * Tone-burst parameters — mirrors Tonebench.Device.ToneBurstSettings.
 *
 * `levelDbv` is the **carrier's** rms while it plays, not the stimulus's overall rms, so a burst
 * and a continuous tone at the same setting drive the DUT to the same amplitude. See toneBurst.ts.
 */
export interface ToneBurstSettings {
  freqHz: number
  levelDbv: number
  cyclesOn: number
  cyclesOff: number
}

/**
 * DC parameters — mirrors Tonebench.Device.DcLevelSettings. In **volts**, signed: a DC level has a
 * sign and dBV cannot carry one, and 0 V — where this starts — has no dBV at all.
 */
export interface DcLevelSettings {
  volts: number
}

/**
 * Pass-through parameters — mirrors Tonebench.Device.PassthroughSettings.
 *
 * One field, and deliberately not a level: what comes out is what went in, so the only thing left
 * to say about it is how much louder or quieter. Applied ahead of the chain, so the figure means
 * the same thing whatever the chain does.
 */
export interface PassthroughSettings {
  gainDb: number
}

/** Mirrors Tonebench.Device.ArbitraryChannel — which channel of a multi-channel file to play. */
export type ArbitraryChannel = 'Left' | 'Right' | 'Mix'

/**
 * Arbitrary-waveform parameters — mirrors Tonebench.Device.ArbitrarySettings.
 *
 * `path` is a file on the machine the analyzer runs on, not an upload: the browser cannot read one,
 * and a stimulus that had to be posted would be megabytes on every reconfigure. `levelDbv` is the
 * loop's rms, like every other kind, so switching files does not change how hard the DUT is driven.
 *
 * Every field past `levelDbv` is a **reading of the loaded file** and is null until the generator
 * has been configured — the file is read then, not when a measurement is selected, so a stored
 * measurement that has not been run has a path and no readings.
 */
export interface ArbitrarySettings {
  path: string | null
  channel: ArbitraryChannel
  levelDbv: number
  /** The loop's length at the analyzer's rate, which is also its period. */
  frames?: number | null
  durationSeconds?: number | null
  /** How often the loop repeats — what a scope's timebase is set from. */
  repeatHz?: number | null
  /** The file's own peak-to-rms, measured. What decides the output range. */
  crestFactorDb?: number | null
  sourceSampleRateHz?: number | null
  /** How many of the file's frames the loop was built from. */
  sourceFrames?: number | null
  /**
   * And how many it holds. Larger than `sourceFrames` where the file was longer than the longest
   * loop the analyzer will build, in which case what plays is its opening stretch — the panel says
   * so rather than leaving the two figures to be compared.
   */
  sourceFramesAvailable?: number | null
}

export interface GeneratorChannelState {
  enabled: boolean
  /** The effective tone list — for kind 'Multitone' this is the derived comb, not the parameters. */
  tones: GeneratorTone[]
  kind: GeneratorKind
  multitone: MultitoneSettings
  noise: WhiteNoiseSettings
  chirp: EchoChirpSettings
  wave: PeriodicWaveSettings
  burst: ToneBurstSettings
  dc: DcLevelSettings
  arbitrary: ArbitrarySettings
  passthrough: PassthroughSettings
}


// ---------------------------------------------------------------------------
// Frequency response (chirp)
// ---------------------------------------------------------------------------

/** Mirrors Tonebench.App.Services.FrequencyResponseTraceKind. */
export type ResponseTraceKindName = 'Left' | 'Right' | 'Gain' | 'CrosstalkLeftToRight' | 'CrosstalkRightToLeft'

/** Which amplifier channel is the crosstalk aggressor; 'Both' runs the two directions back to back. */
export type CrosstalkDirection = 'LeftToRight' | 'RightToLeft' | 'Both'

/**
 * Mirrors Tonebench.App.Services.ResponsePhaseKind — what phase a run measured, and so what the UI may
 * draw and what it should call it. There is only one phase quantity in these measurements,
 * `arg(L/R)`; what changes is whether it exists and what it means.
 */
export type ResponsePhaseKindName = 'None' | 'PerTrace' | 'DutResponse' | 'ChannelDifference'

/** Mirrors Tonebench.App.Services.FrequencyResponsePhase. */
export type ResponsePhaseName =
  | 'Idle'
  | 'DeterminingLevel'
  | 'DeterminingRange'
  | 'Measuring'
  /** The stepped-sine Bode plot's counterpart of Measuring. */
  | 'Sweeping'
  | 'Finished'
  | 'Cancelled'
  | 'Failed'
  | 'Analyzing'
  | 'Calibrating'
  /** An output-impedance run waiting for the user to change the load between its two passes. */
  | 'WaitingForLoadChange'
  /**
   * The oscilloscope, armed and watching for something to cross the level.
   *
   * Its own phase rather than Measuring, because the two need different words on screen: waiting on
   * a level nothing reaches is a setting to fix, where a capture that never completes is a fault.
   */
  | 'WaitingForTrigger'

/**
 * The spans the UI offers, in Hz. These are Nyquist values — the sample rate is twice each. The
 * 192 kHz rung (a 384 kHz rate) is there for a split that captures at 384; see
 * `FrequencyResponseRequest.SupportedSpansHz`, which carries the whole reasoning and the matching
 * list, and which also says why there is no 384 kHz rung yet.
 *
 * <p>Offering a span is not the same as an analyzer having it: `supportedSpans` filters this list
 * by the rates the connected analyzer reports, and every panel carrying a span dropdown must go
 * through that filter — a dropdown offering a choice the server will refuse is a worse way to find
 * out than not offering it.</p>
 *
 * <p><b>The 44.1 kHz family has no span here</b>, which is arithmetic rather than an omission: the
 * response measurements derive their transform length from the span, and only the 48 kHz family
 * lands on a power of two. See `FrequencyResponseRequest.SupportedSpansHz` for the figures. A
 * 44.1 kHz DAC is measured as the generating half of a split, captured at 192 kHz.</p>
 */
export const RESPONSE_SPANS_HZ = [24000, 48000, 96000, 192000] as const

/**
 * FFT-size multipliers and the bin width each produces. The base size scales with the sample rate,
 * so the same three resolutions are available at every span.
 */
export const RESPONSE_RESOLUTIONS: { multiplier: number; label: string }[] = [
  { multiplier: 1, label: '1.46' },
  { multiplier: 2, label: '0.73' },
  { multiplier: 4, label: '0.37' },
]

/** Smoothing widths, as the N in 1/N octave. 0 is none; 69 is the narrowest and 3 the widest. */
export const RESPONSE_SMOOTHING: { denominator: number; label: string }[] = [
  { denominator: 0, label: 'None' },
  { denominator: 69, label: '1/69 (min)' },
  { denominator: 48, label: '1/48' },
  { denominator: 24, label: '1/24' },
  { denominator: 12, label: '1/12' },
  { denominator: 6, label: '1/6' },
  { denominator: 3, label: '1/3 (max)' },
]

// ---------------------------------------------------------------------------------------------
// Impedance
// ---------------------------------------------------------------------------------------------

/** Mirrors Tonebench.App.Services.ImpedanceMethod. Only ReferenceResistor is implemented. */
export type ImpedanceMethodName = 'ReferenceResistor' | 'TwoLoad'

/** Mirrors Tonebench.App.Services.ImpedanceStimulus. */
export type ImpedanceStimulusName = 'Chirp' | 'SteppedSine' | 'PinkNoise'

/** Mirrors Tonebench.App.Services.ImpedanceCableMode. */
export type ImpedanceCableModeName = 'None' | 'Measured' | 'Fixed'

/** Mirrors Tonebench.App.Services.ImpedanceCalTarget. */
export type ImpedanceCalTargetName = 'None' | 'Open' | 'Short'

/** Mirrors Tonebench.App.Services.ImpedanceTraceKind. */
export type ImpedanceTraceKindName = 'Impedance' | 'OpenCal' | 'ShortCal'

/**
 * One stored fixture calibration standard: the measured channel ratio, decimated to a few hundred
 * log-spaced points so it fits in a measurement type's params_json.
 *
 * Mirrors Tonebench.Dsp.ImpedanceCalibration. The browser is the only place these live — the server
 * keeps none of its own, so they travel back with every start request.
 */
export interface ImpedanceCalibrationJson {
  freqHz: number[]
  real: number[]
  imag: number[]
}

/**
 * The impedance fixture as the application remembers it, stored in the <b>configuration database</b>
 * — a separate file from the measurement history, because it describes this machine's QA403 and this
 * bench's leads and must not travel inside a measurement database copied elsewhere.
 */
export interface ImpedanceFixtureConfig {
  /**
   * The series resistor the standards were captured through, and the default a new measurement
   * starts from. The calibration is only valid at this resistance: both standards are stored as the
   * measured channel ratio, and both depend on R.
   */
  referenceOhms: number
  calibrationLevelValue: number
  levelUnit: SweepLevelUnit
  openCal: ImpedanceCalibrationJson | null
  shortCal: ImpedanceCalibrationJson | null
  /** The band the standards actually cover; outside it a calibration curve is held flat. */
  capturedLowHz: number
  capturedHighHz: number
  capturedUtc: string | null
  /** True when there is something worth applying — an open alone is useful, a short alone is not. */
  hasCalibration: boolean
}

/**
 * How the window is laid out — preferences about this screen, not about any measurement. Stored
 * in the configuration database like the fixture, so every tab agrees and a cache clear keeps it.
 */
export interface UiLayoutConfig {
  /** Whether the measurement sidebar stays open at full width; unpinned it collapses to icons and floats open on hover. */
  sidebarPinned: boolean
}

/**
 * Which icon-rail panels are pinned beside the chart, per measurement kind, top first
 * (`ui.railPins` in the configuration database). One list is both the set and the stacking order —
 * see layout/iconRail.ts.
 */
export interface RailPinsConfig {
  kinds: Record<string, string[]>
  /** The rail's shortcut key, 'Alt' or 'Ctrl'; null or absent is the default, Alt — see layout/iconRail.ts. */
  shortcutModifier?: string | null
  /** The results drawer under the chart, per kind — see layout/resultsDrawer.ts. Absent on an older document. */
  drawers?: Record<string, ResultsDrawerStored> | null
  /**
   * The Readouts tab's tiles, per kind, in drawing order — see readouts/widgets.ts. Absent or null
   * on an older document, which opens the default tiles; read through normaliseWidgets.
   */
  readouts?: Record<string, ReadoutWidgetStored[]> | null
  /**
   * Per kind, the drawer tabs moved out of the drawer and where to (`tab:<id>` → zone and order) —
   * see layout/dock.ts. Absent or null on an older document: every tab at home.
   */
  docks?: Record<string, Record<string, DockEntryStored>> | null
}

/** One panel's place outside its home, as stored; normalised by layout/dock.ts on the way in. */
export interface DockEntryStored {
  zone: string
  order: number
}

/** One Readouts tile as stored; normalised by readouts/widgets.ts on the way in. */
export interface ReadoutWidgetStored {
  id: string
  metric: string
  secondary: string | null
  channel: string
  cols: number
  rows: number
  bar: { min: number; max: number } | null
  /** Draw a sparkline; absent on a tile stored before sparklines existed. */
  spark?: boolean
  /** The tile's first grid column and row, 0-based; absent on a tile stored before tiles had places. */
  x?: number | null
  y?: number | null
}

/** One kind's results drawer as stored: the tab, whether it is open, the dragged height (0 = default). */
export interface ResultsDrawerStored {
  tab: string | null
  open: boolean
  heightPx: number
  /** The order the tabs were dragged into, by id; null or absent is the screen's own order. */
  order?: string[] | null
}

/**
 * The height each screen's chart was dragged to, in CSS pixels, keyed per measurement kind
 * (`ui.chartHeight` in the configuration database) — see charts/chartHeightDrag.ts for how the key
 * is composed and what the bounds are. A key with no entry means "fit the chart to the view",
 * which is what every chart did before the grip existed. Here and not in the project file for the
 * reason above: it describes this bench's screen, not what a measurement was.
 */
export interface ChartHeightConfig {
  charts: Record<string, number>
}

/** The bench's chart line styles — see charts/lineStyles.ts. Keyed by role id. */
export interface LineStylesConfig {
  lines: Record<string, { light?: string | null; dark?: string | null; dash?: string | null }>
}

/**
 * Which elements a PDF report includes, remembered per measurement kind (`report.settings` in the
 * configuration database). The ids are the client's own — see report/elements.ts; the server keeps
 * the strings and validates nothing beyond that. A kind with no entry gets every element it offers.
 */
export interface ReportKindSettings {
  elements: string[]
  /** Which of the kind's chart views to include — see report/views.ts. Absent on a document written before views were chosen. */
  views?: string[] | null
  /** How several measurements share a report: one chart, or a chart each. Absent before it existed. */
  mode?: 'combined' | 'individual' | null
  /**
   * Which elements the dialog offered when this choice was made — see useReportSettings.elementsFor.
   * It is what distinguishes an element the user unticked from one that did not exist yet. Absent on
   * a document written before it was recorded.
   */
  offered?: string[] | null
}

export interface ReportSettingsConfig {
  kinds: Record<string, ReportKindSettings>
  /** Report charts in black and white. One flag across kinds, since a project report is one document; absent before it existed. */
  chartsMonochrome?: boolean | null
}

/**
 * A PDF report as the browser assembles it and `POST /api/reports/pdf` lays it out. The client owns
 * the content — every number is one the screen already formats, and the chart is the app's own chart
 * rendered to a PNG — and the server owns nothing but the page. Mirrors ReportDocument in
 * ReportsEndpoints.cs.
 */
export interface ReportDocument {
  title: string
  subtitle: string | null
  /** When the client built it, already formatted for the reader. */
  generated: string
  /** Project notes, on the title page. */
  notes: string | null
  chapters: ReportChapter[]
  /** Over the title on the cover: "Project report", "Measurement report". */
  eyebrow?: string | null
  /** The figures beside the contents; the renderer adds the page count itself. */
  stats?: ReportRow[] | null
  /** "Tonebench v0.2.0", in the cover's footer. */
  version?: string | null
  /** Black and white — the document's own accents as well as its charts. */
  monochrome?: boolean
}

export interface ReportChapter {
  /** What the chapter is of: a stored result's name, or "Settings and notes". */
  title: string
  meta: ReportRow[]
  notes: string | null
  sections: ReportSection[]
  /** The measurement the chapter belongs to, over the title in its band. */
  eyebrow?: string | null
  /** The kind's colour as `#rrggbb` (report/palette.ts); the renderer mixes the band's tint from it. */
  accent?: string | null
}

export interface ReportRow {
  label: string
  value: string
}

export type ReportSectionKind = 'keyValues' | 'table' | 'paragraph' | 'image' | 'figures' | 'groups' | 'callout'

/** One flat shape with a discriminator; only the fields for `kind` are set. */
export interface ReportSection {
  kind: ReportSectionKind
  title?: string | null
  rows?: ReportRow[] | null
  headers?: string[] | null
  cells?: string[][] | null
  /** For `paragraph`, and the body of a `callout` whose `title` is its bold lead-in. */
  text?: string | null
  /** Base64 PNG. */
  png?: string | null
  /** For `image`; the renderer prefixes its own figure number. */
  caption?: string | null
  figures?: ReportFigure[] | null
  groups?: ReportGroup[] | null
}

/** A headline number on a card: what it is, what it reads, and what qualifies it. */
export interface ReportFigure {
  label: string
  value: string
  sub?: string | null
}

/** A named box of rows inside a `groups` section. */
export interface ReportGroup {
  name: string
  rows: ReportRow[]
}

/**
 * How long the DUT is given to settle after every stimulus change, before the analysis window
 * starts filling — the Configuration dialog's "Capture delay". Applied server-side at the one place
 * every generator change passes through, so it covers the live FFT screen and every sweep point
 * alike; stored in the configuration database because the runners cannot read a browser's storage.
 */
export interface CaptureDelayConfig {
  /** Milliseconds discarded after the stimulus latency on every generator change and at every acquisition start with the generator on. 0 disables it. */
  captureDelayMs: number
}

/**
 * The grid frequency this bench runs on — the Configuration dialog's "Mains frequency", read by the
 * measurements that leave hum out of their noise figures.
 *
 * A bench constant, so it is configuration; whether a given measurement excludes the hum is stored
 * with that measurement, because it changes what its figures mean.
 */
export interface MainsFrequencyConfig {
  mainsFrequencyHz: number
}

/**
 * The external input gain, per input, in dB — see DeviceStatus.externalGainLeftDb. Stored in the
 * configuration database and applied server-side at the pipeline's door, so the live screen and
 * every runner read DUT-referred levels alike.
 */
/** The generator output connection: `balanced` true when the DUT is driven from OUT+ and OUT−. */
export interface OutputConnectionConfig {
  balanced: boolean
}

export interface ExternalGainConfig {
  leftDb: number
  rightDb: number
  /**
   * How the two figures are read: `'Db'`, or `'Times'` for a plain ratio. A display preference —
   * the stored value is dB either way. Per bench, beside the gain it describes; the sound card
   * keeps its own in `SoundCardConfig.gainDisplayUnit`.
   */
  unit: GainUnitName
}

/** Mirrors `web/src/soundcard/gainUnits.ts`'s `GainUnit`, which is where the conversion lives. */
export type GainUnitName = 'Db' | 'Times'

export interface ImpedanceStartRequest {
  method: ImpedanceMethodName
  stimulus: ImpedanceStimulusName
  /** The series reference resistor. Sensitivity is best when this is near the impedance being measured. */
  referenceOhms: number
  /**
   * Which channel taps the generator side of the reference resistor. False — left as reference — is
   * how a bench fixture is normally wired; the simulator needs true, because its fixture models sit
   * on the left channel.
   */
  rightChannelIsReference: boolean
  frequencySpanHz: number
  resolutionMultiplier: number
  levelValue: number
  /** No `Watt`: a one-port has no output power to aim at, and the server rejects it. */
  levelUnit: SweepLevelUnit
  smoothingDenominator: number
  averageCount: number
  /** RUN sets this and keeps measuring until stopped; SINGLE leaves it false. Rejected for a calibration run. */
  continuous: boolean
  /**
   * The drive level a calibration run uses, in the same unit as `levelValue`. Louder than the
   * measurement's by default: a shorted fixture puts the DUT channel ~60 dB below the reference one,
   * and the fixture is linear, so measuring the standards loudly costs nothing.
   */
  calibrationLevelValue: number
  chirpStartHz: number
  /** None to measure a DUT, or Open/Short to capture that standard. */
  calTarget: ImpedanceCalTargetName
  cableMode: ImpedanceCableModeName
  fixedCableOhms: number
  fixedCableMillihenry: number
  /** For de-embedding the analyzer's own input impedance from a high-impedance measurement. No default — see the server's remarks. */
  analyzerInputOhms: number | null
  applySweepGate: boolean
  openCal: ImpedanceCalibrationJson | null
  shortCal: ImpedanceCalibrationJson | null
  /**
   * What the Open/Short captures play, chosen independently of `stimulus`. A standard is a curve in
   * frequency and a fixture is linear, so a chirp-captured one corrects a stepped measurement
   * unchanged — and in seconds rather than minutes, which is why the two are separate controls.
   */
  calibrationStimulus: ImpedanceStimulusName
  /** The stepped-sine grid. Always sent; the server reads it only when some run will play tones. */
  startFreqHz: number
  endFreqHz: number
  stepsPerOctave: number
  adaptiveResolution: boolean
  /** Where the periodic pink stimulus stops being pink: flat below, −3 dB per octave above. */
  noiseCutoffHz?: number
}

/**
 * An impedance measurement type's stored settings. The `chart*` fields are display state and all
 * optional, so a type saved before one of them existed still loads.
 */
/**
 * One stimulus's remembered averaging, smoothing and drive level. Every field is optional: a slot
 * written before one of them existed keeps this build's default for it.
 */
export interface ImpedanceStimulusSlot {
  averageCount?: number
  smoothingDenominator?: number
  levelValue?: number | null
  /** Always a voltage unit — a one-port has no output power to aim at. */
  levelUnit?: SweepLevelUnit | null
}

/**
 * The per-stimulus map as `params_json` holds it. Keyed by the serializer's camelCase spelling of
 * the stimulus names, exactly as `levelByMode`'s slots are — see impedance/stimulusSettings.ts,
 * which converts to and from the PascalCase names the rest of the client indexes by.
 */
export interface ImpedanceSettingsByStimulus {
  chirp?: ImpedanceStimulusSlot | null
  pinkNoise?: ImpedanceStimulusSlot | null
  steppedSine?: ImpedanceStimulusSlot | null
}

export interface ImpedanceParameters {
  method: ImpedanceMethodName
  stimulus: ImpedanceStimulusName
  referenceOhms: number
  rightChannelIsReference: boolean
  frequencySpanHz: number
  resolutionMultiplier: number
  chirpStartHz: number
  levelValue: number
  levelUnit: SweepLevelUnit
  smoothingDenominator: number
  averageCount: number
  /**
   * Averaging and smoothing remembered per stimulus — see impedance/stimulusSettings.ts. An extra
   * beside the two fields above, which stay authoritative; absent on anything saved before it.
   */
  byStimulus?: ImpedanceSettingsByStimulus | null
  /**
   * Where the periodic pink stimulus stops being pink: flat below, −3 dB per octave above. Absent
   * on anything saved before it existed.
   */
  noiseCutoffHz?: number | null
  /** The drive level calibration runs use, in the same unit as `levelValue`. */
  calibrationLevelValue?: number | null
  cableMode: ImpedanceCableModeName
  fixedCableOhms: number
  fixedCableMillihenry: number
  analyzerInputOhms?: number | null
  applySweepGate?: boolean | null
  /** The fixture calibration, which is what makes it outlast the app. */
  openCal?: ImpedanceCalibrationJson | null
  shortCal?: ImpedanceCalibrationJson | null
  /** Take the resistor and both standards from the globally configured fixture instead of these. */
  useGlobalFixture?: boolean | null
  generatorAmpDbv?: number | null
  /** Optional: a type stored before the second stimulus existed has neither of these. */
  calibrationStimulus?: ImpedanceStimulusName | null
  startFreqHz?: number | null
  endFreqHz?: number | null
  stepsPerOctave?: number | null
  adaptiveResolution?: boolean | null
  chartView?: ImpedanceView | null
  chartShowPhase?: boolean | null
  chartShowCoherence?: boolean | null
  chartShowShortCal?: boolean | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartZTopOhms?: number | null
  chartZBottomOhms?: number | null
  /** How the |Z| axis is scaled. Null on a type stored before the choice existed, which opens as Linear. */
  chartZScale?: ImpedanceZScale | null
  chartXFromHz?: number | null
  chartXToHz?: number | null
  chartPhaseTopDeg?: number | null
  chartPhaseBottomDeg?: number | null
  chartAutofitOnDone?: boolean | null
  /**
   * What the user says is on the fixture, which decides which component metrics the readout offers.
   * Analysis rather than acquisition — it changes nothing about the run — so it lives with the
   * `chart*` display fields and is null on a type stored before it existed.
   */
  chartDutType?: string | null
  /**
   * The frequency the readout's Equivalent circuit block reads, which the comparison table under the
   * chart and the report's own block follow. Display state like the rest of the `chart*` fields, and
   * null on a type stored before it existed — the screen then starts at 1 kHz.
   */
  chartEquivalentHz?: number | null
  /**
   * The Readings panel's Added mass section: the mass put on the cone for the second run (g) and the
   * cone's effective area (cm²). Analysis state like the Device under test; null where never typed.
   */
  chartAddedMassG?: number | null
  chartSdCm2?: number | null
  /** The run's warning line as it stood when the result was saved; absent on a clean run and on a type. */
  warning?: string | null
}

/** Which chart the impedance screen is showing. */
export type ImpedanceView = 'Bode' | 'Nyquist'

/**
 * The |Z| axis: linear ohms, the way an impedance curve is usually drawn, or logarithmic, which is
 * the only scale that shows a fixture's milliohms and a driver's resonance peak in one window.
 */
export type ImpedanceZScale = 'Linear' | 'Log'

export interface ImpedanceTraceJson {
  kind: ImpedanceTraceKindName
  startFreqHz: number
  endFreqHz: number
  freqHz: number[]
  /** dB relative to 1 ohm for an Impedance curve; a plain dB ratio for a calibration standard. */
  magnitudeMinDbOhms: number[]
  magnitudeMaxDbOhms: number[]
  phaseDeg: number[]
  coherence: number[]
  peakDbOhms: number
  peakFreqHz: number
}

export interface ImpedanceStatus {
  running: boolean
  phase: ResponsePhaseName
  continuous: boolean
  passesCompleted: number
  averagesTaken: number
  averageCount: number
  generatorAmpDbv: number
  binHz: number
  sampleRateHz: number
  fftSize: number
  referenceOhms: number
  rightChannelIsReference: boolean
  calTarget: ImpedanceCalTargetName
  error: string | null
  traces: ImpedanceTraceJson[]
  /** The standard a calibration run just captured, for the browser to store. Null on a DUT measurement. */
  capturedCalibration: ImpedanceCalibrationJson | null
  /** Median |Z| across the analysed band, as a one-number summary. NaN arrives as null over JSON. */
  medianOhms: number | null
  /** Roughly what the DUT was driven with, in amps. Approximate — a sweep's current varies with Z. */
  driveCurrentAmps: number | null
  /** What this run played — the effective one, so a chirp calibration inside a stepped measurement says Chirp. */
  stimulus: ImpedanceStimulusName
  /**
   * Points finished and points in total, for a stepped run. Null — not zero — on a chirp run, which
   * has records rather than points; the progress line tells the two apart by whether these are set.
   */
  pointsMeasured: number | null
  pointCount: number | null
  /**
   * A setup mistake the numbers prove, or null. The run finished and its curve is drawn; it should
   * not be believed. Today: a negative real impedance over most of the band, which means the two
   * inputs are the wrong way round for this fixture.
   */
  warning: string | null
}

export interface ImpedanceStarted {
  sampleRateHz: number
  fftSize: number
  binHz: number
  averageCount: number
  recordSeconds: number
  continuous: boolean
  calTarget: ImpedanceCalTargetName
  stimulus: ImpedanceStimulusName
  /** The measured grid, for a stepped run. All null for a chirp. */
  pointCount: number | null
  frequenciesHz: number[] | null
  estimatedSeconds: number | null
}

/**
 * What a response measurement plays — ARTA's own list. `Chirp` is the default and the only one that
 * separates the DUT's distortion into harmonic packets; the rest are periodic noise sequences over
 * exactly one analysis record, which the same deconvolution reads because the reference carries
 * whatever shape the stimulus has.
 */
export type ResponseStimulusName =
  | 'Chirp'
  | 'PinkNoise'
  | 'WhiteNoise'
  | 'SpeechMale2011'
  | 'SpeechFemale2011'
  | 'SpeechMale2020'

export interface FrequencyResponseStartRequest {
  frequencySpanHz: number
  resolutionMultiplier: number
  /** GeneratorVoltage is the UI's "Input voltage" — the level fed to the DUT. */
  levelMode: SweepLevelMode
  levelValue: number
  levelUnit: SweepLevelUnit
  /** The load a `Watt` level is defined against. Only read by the OutputPower mode; V = sqrt(P·R). */
  loadOhms: number
  rightChannelIsReference: boolean
  smoothingDenominator: number
  averageCount: number
  /**
   * Where the sweep starts, in Hz. Below ~10 Hz a transformer-coupled DUT sees several times the
   * core flux it does in the band anyone reads (flux goes as V/f), so the bottom of the sweep is not
   * free — raising this is how you find out whether it is disturbing the measurement above it.
   */
  chirpStartHz: number
  /**
   * What the +-1 dB and -3 dB corners are measured down from. 'BandMedian' takes the median level
   * over [bandwidthReferenceLowHz, bandwidthReferenceHighHz] — the right answer for anything with a
   * passband, because an output transformer's leakage resonance sits above the audio band and is
   * routinely taller than it, which makes a peak reference measure the resonance instead. 'Peak' is
   * for a DUT whose response *is* a peak: a bandpass, a tweeter.
   */
  bandwidthReference: ResponseReferenceModeName
  bandwidthReferenceLowHz: number
  bandwidthReferenceHighHz: number
  /** RUN sets this and keeps measuring until stopped; SINGLE leaves it false. */
  continuous: boolean
  stimulus: ResponseStimulusName
  /** Where a pink or speech sequence stops rising towards DC. Read by neither the chirp nor the white sequence. */
  noiseCutoffHz: number
  /**
   * Take the clock's delay ramp off the measurement. A *decision*, not a figure: the server reads
   * the ppm from the bench's own stored drift test, so a tab open since before that test cannot
   * correct a run by a stale number. Ignored on a bench with no figure and on a noise stimulus,
   * which has no time–frequency map for a ramp to sit on.
   */
  correctClockDrift: boolean
}

/**
 * A frequency-response measurement type's stored settings. The `chart*` fields are display state
 * and all optional, so a type saved before one of them existed still loads.
 */
export interface FrequencyResponseParameters {
  frequencySpanHz: number
  resolutionMultiplier: number
  levelMode: SweepLevelMode
  levelValue: number
  levelUnit: SweepLevelUnit
  /**
   * What each level mode was last set to — see `LevelByModeParams`. Null on a result (a run has one
   * level) and on a type stored before this existed, where the panel seeds the selected mode from
   * `levelValue`/`levelUnit` and leaves the other two at their defaults.
   */
  levelByMode?: LevelByModeParams | null
  rightChannelIsReference: boolean
  smoothingDenominator: number
  averageCount: number
  /** Absent on a type saved before the chirp start was configurable. */
  chirpStartHz?: number
  /** Absent on a type saved before the stimulus was a choice, where the sweep is all there was. */
  stimulus?: ResponseStimulusName | null
  noiseCutoffHz?: number | null
  /** The load an OutputPower level was defined against. Absent on a type saved before that mode existed. */
  loadOhms?: number | null
  generatorAmpDbv?: number | null
  chartView?: ResponseView | null
  chartShowLeft?: boolean | null
  chartShowRight?: boolean | null
  chartShowPhase?: boolean | null
  chartShowCoherence?: boolean | null
  chartShowOneDb?: boolean | null
  chartShowThreeDb?: boolean | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartYTopDb?: number | null
  chartYBottomDb?: number | null
  chartXFromHz?: number | null
  chartXToHz?: number | null
  /** Absent on a type saved before the phase axis was independently rangeable; the client falls back to ±180°. */
  chartPhaseTopDeg?: number | null
  chartPhaseBottomDeg?: number | null
  /** Which delay curve the chart draws ('None' | 'Group' | 'Phase') and its axis window in µs. Absent on a type saved before the delay curves existed. */
  chartDelayView?: ResponseDelayView | null
  chartDelayTopUs?: number | null
  chartDelayBottomUs?: number | null
  /** The FR (dBV) view's own y window — chartYTopDb/chartYBottomDb (despite the name) is the Gain (dB) view's window only. Absent on a type saved before the two views had separate ranges. */
  chartYTopDbv?: number | null
  chartYBottomDbv?: number | null
  /** Off unless the user opts in — see FrequencyResponseDisplayPanel.vue's "Autofit when measurement done" checkbox. */
  chartAutofitOnDone?: boolean | null
  /**
   * Which projection of the response is on screen. Absent on a type saved before the polar views
   * existed, where 'Bode' is the behaviour that build had.
   */
  chartProjection?: ResponseProjection | null
  chartNyquistRadius?: NyquistRadiusName | null
  chartNyquistRadiusFloorDb?: number | null
  /**
   * Nichols: whether the gain axis is fitted to the curve, and the dB window it uses when it is
   * not. Absent on a type saved before the control existed, which is treated as fitted — what those
   * builds always did. There is deliberately no phase pair: that axis carries unwrapped degrees, so
   * its span belongs to the DUT rather than to a preference (see response/projection.ts).
   */
  chartNicholsAutoGain?: boolean | null
  chartNicholsTopDb?: number | null
  chartNicholsBottomDb?: number | null
  /**
   * Pole-zero map: whether the window is fitted to the roots, and the window in hertz when it is
   * not — σ/2π along x, jω/2π up y, signed, and warped by whichever radius scale is in force.
   */
  chartPoleZeroAutoWindow?: boolean | null
  chartPoleZeroXMinHz?: number | null
  chartPoleZeroXMaxHz?: number | null
  chartPoleZeroYMinHz?: number | null
  chartPoleZeroYMaxHz?: number | null
  chartInvertLoopSign?: boolean | null
  chartRestoreDelay?: boolean | null
  /** Nyquist and Nichols: draw the fitted model over the measurement. */
  chartShowFittedModel?: boolean | null
  /** The Poles and zeros panel's Auto checkbox. Absent on a type saved before the orders were stored, which is treated as on. */
  chartFitAutoOrder?: boolean | null
  /** The pinned denominator order (poles) used when Auto is off. */
  chartFitPoles?: number | null
  /** The pinned numerator order (zeros), never more than the poles. */
  chartFitZeros?: number | null
  /** Pole-zero map: hide the roots the fit placed outside the measured band. */
  chartHideOutOfBandRoots?: boolean | null
  /** How both s-plane views lay out radius. Absent on a type saved before it existed, i.e. linear. */
  chartSurfaceScale?: SPlaneScaleName | null
  /** |H(s)| surface: flat heat map, or oblique relief. */
  chartSurfaceMode?: SurfaceModeName | null
  /** |H(s)| surface: dB above the passband reference that the colour ramp reaches, where poles saturate. */
  chartSurfaceTopDb?: number | null
  /** |H(s)| surface: dB below the passband reference that the colour ramp reaches. */
  chartSurfaceBottomDb?: number | null
  /** |H(s)| surface: which colour ramp, shared with the decay surfaces. */
  chartSurfacePalette?: DecayPalette | null
  /** |H(s)| surface: draw the iso-dB contour lines, which are what make it quantitative and printable. */
  chartSurfaceContours?: boolean | null
  /** The target curve and how it is read (response/target.ts); display only, stored as one object. */
  chartTarget?: import('../response/target').ResponseTargetSettings | null
  /**
   * A *run* setting, not a chart one: it changes the numbers in the Measurements table rather than
   * how they are drawn. Absent on a type saved before the reference was configurable — those runs
   * were peak-referenced, but the panel still falls back to its own default rather than restoring a
   * reference that was wrong for the DUT.
   */
  bandwidthReference?: ResponseReferenceModeName | null
  bandwidthReferenceLowHz?: number | null
  bandwidthReferenceHighHz?: number | null
  /**
   * Whether this measurement asks for the clock-drift correction. Absent on a type saved before it
   * existed, which reads as **on** — see measurements/clockDriftCorrection.ts for why that way
   * round, and note it can only change what a run does on a bench that has measured its drift.
   */
  correctClockDrift?: boolean | null
  /**
   * On a stored *result*: the ppm it was actually corrected by, written by the server. Null on a
   * type's own params and on an uncorrected run. Provenance, never restored into the form — a
   * corrected measurement that cannot say which figure corrected it cannot be checked afterwards.
   */
  clockDriftPpm?: number | null
  /** The run's warning line as it stood when the result was saved; absent on a clean run and on a type. */
  warning?: string | null
}

/** Which y quantity the chart is showing — the old app's "FR (dBV)" / "Gain (dB)" buttons. */
export type ResponseView = 'Dbv' | 'Gain'

/**
 * Which projection of the response the chart draws.
 *
 * Deliberately separate from `ResponseView` rather than added to it: that type means *which y
 * quantity the Bode chart shows*, and everything branching on it carries that meaning. Widening it
 * would add a silent third case to each of those.
 */
export type ResponseProjection = 'Bode' | 'Nyquist' | 'Nichols' | 'PoleZero' | 'SPlane'

/**
 * How the s-plane views lay out radius — the pole–zero map's and the |H(s)| surface's.
 *
 * `Linear` is the plane as a textbook draws it and stays the default, so nothing already saved
 * changes meaning. `LogModulus` scales |s| and leaves arg(s) alone, which is the only way a DUT whose
 * roots span decades fits in one square window; see `response/splaneScale.ts`.
 */
export type SPlaneScaleName = 'Linear' | 'LogModulus'

/**
 * How the |H(s)| surface lays the same field out: flat, or as an oblique relief with a pole as a
 * spike. Both read one evaluated field and one colour window, so they cannot disagree about a level.
 */
export type SurfaceModeName = 'Heatmap' | 'Relief' | 'Slice'

/**
 * Which delay curve the Bode chart draws on its own right-hand axis. One at a time, because they
 * share that axis: group delay (−dφ/df) and phase delay (−φ/f) differ by orders of magnitude on a
 * DUT with a high-pass corner and would need two windows.
 */
export type ResponseDelayView = 'None' | 'Group' | 'Phase'

/** How a Nyquist plot maps magnitude onto radius. Mirrors NyquistRadiusMode in response/projection.ts. */
export type NyquistRadiusName = 'Linear' | 'Db'

export interface FrequencyResponseStarted {
  sampleRateHz: number
  fftSize: number
  binHz: number
  averageCount: number
  recordSeconds: number
  continuous: boolean
}

/**
 * Starting a stepped-sine Bode plot. The stimulus half mirrors ThdSweepStartRequest — same grid,
 * same level modes — and `rightChannelIsReference` comes from the chirp measurement, because that
 * is what makes the gain trace a real transfer function and gives it a phase.
 *
 * The analysis preset (`fftSize`, `window`, `sampleRateHz`) is not offered in the panel and is only
 * here so the wire record can carry it: with `adaptiveResolution` on — the default, since there are
 * no harmonics to keep in band — the server picks both from the sweep's own range instead.
 */
export interface SteppedResponseStartRequest {
  startFreqHz: number
  endFreqHz: number
  stepsPerOctave: number
  /** GeneratorVoltage is the UI's "Input voltage" — the level fed to the DUT. */
  levelMode: SweepLevelMode
  levelValue: number
  levelUnit: SweepLevelUnit
  /** The load a `Watt` level is defined against. Only read by the OutputPower mode; V = sqrt(P·R). */
  loadOhms: number
  /** Which generator channels play the tone. Both inputs are analyzed regardless — the gain trace is a ratio between them. */
  generateLeft: boolean
  generateRight: boolean
  averageCount: number
  rightChannelIsReference: boolean
  adaptiveResolution: boolean
  /**
   * What the +-1 dB and -3 dB corners are measured down from. 'BandMedian' takes the median level
   * over [bandwidthReferenceLowHz, bandwidthReferenceHighHz] — the right answer for anything with a
   * passband, because an output transformer's leakage resonance sits above the audio band and is
   * routinely taller than it, which makes a peak reference measure the resonance instead. 'Peak' is
   * for a DUT whose response *is* a peak: a bandpass, a tweeter.
   */
  bandwidthReference: ResponseReferenceModeName
  bandwidthReferenceLowHz: number
  bandwidthReferenceHighHz: number
}

export interface SteppedResponseStarted {
  pointCount: number
  frequenciesHz: number[]
  sampleRateHz: number
  averageCount: number
  /** What the run should take, in seconds. The level probe is not counted; it is a couple of short captures. */
  estimatedSeconds: number
}

/**
 * Wire shape for starting a crosstalk run — the stepped sweep's grid and level modes, one driven
 * channel at a time. The level modes probe the *driven* channel. See CrosstalkRequest server-side.
 */
export interface CrosstalkStartRequest {
  startFreqHz: number
  endFreqHz: number
  stepsPerOctave: number
  direction: CrosstalkDirection
  levelMode: SweepLevelMode
  levelValue: number
  levelUnit: SweepLevelUnit
  loadOhms: number
  averageCount: number
  adaptiveResolution: boolean
}

/** How the oscilloscope re-arms itself after a capture, or whether it arms at all. */
export type ScopeRunMode = 'Single' | 'Normal' | 'Auto' | 'Roll'

/** Which event qualifies. Only `Edge` is implemented so far; the rest are the shapes phase 6 fills in. */
export type ScopeTriggerKind = 'Edge' | 'PulseWidth' | 'Window' | 'Dropout' | 'Runt'

/** Which signal the trigger watches. `Math` and `Stimulus` are not implemented yet. */
export type ScopeTriggerSource = 'ChannelA' | 'ChannelB' | 'Math' | 'Stimulus'

export type ScopeTriggerSlope = 'Rising' | 'Falling' | 'Either'

export interface OscilloscopeStartRequest {
  sampleRateHz: number
  /** The whole record, pre- and post-trigger together. Seconds, so one request means one measurement at any rate. */
  recordSeconds: number
  /** How much of it sits before the trigger, 0 to 1. One is 100 % pre-trigger. */
  preTriggerFraction: number
  mode: ScopeRunMode
  triggerKind: ScopeTriggerKind
  triggerSource: ScopeTriggerSource
  triggerSlope: ScopeTriggerSlope
  /** The threshold, in the DUT volts the trace is drawn in — the level the chart's draggable line sits at. */
  triggerLevelV: number
  /** The noise-reject band, drawn around the level. Zero is a plain crossing test. */
  triggerHysteresisV?: number
  /** The window trigger's other bound, in either order with `triggerLevelV`. Read by that kind alone. */
  triggerLevelLowV?: number
  /** The pulse-width trigger's shorter bound, in seconds. Zero means nothing bounds it below. */
  pulseWidthLoSeconds?: number
  /**
   * Its longer bound, in seconds.
   *
   * <p><b>Absent means unbounded above</b> — the "longer than T" condition — rather than a missing
   * figure, which is why it is optional rather than carrying an infinity: an infinity is not a JSON
   * number, and the server finds that out part way through writing a response.</p>
   */
  pulseWidthHiSeconds?: number
  /** The dropout trigger's timeout in seconds: how long an absence of qualifying edges has to last. */
  dropoutSeconds?: number
  /**
   * The trigger coupling: a high-pass and a low-pass on the SCANNER's path only. The record is
   * never filtered by them — see `ScopeTriggerReject`.
   */
  triggerLfReject?: boolean
  triggerLfRejectHz?: number
  triggerHfReject?: boolean
  triggerHfRejectHz?: number
  holdoffSeconds?: number
  autoTimeoutSeconds?: number
  /** Normal, Average or Envelope — see scope/acquisition.ts. */
  accumulation?: string
  /** How many records an average combines. Ignored under Normal. */
  averageCount?: number
  processLeft?: boolean
  processRight?: boolean
  generatorLeft?: GeneratorChannelRequest
  generatorRight?: GeneratorChannelRequest
  snapToBin?: boolean
}

export interface OscilloscopeStarted {
  sampleRateHz: number
  /** What the seconds asked for came to at this rate. */
  recordFrames: number
  preTriggerFrames: number
}

/**
 * What the oscilloscope is doing and what it last caught.
 *
 * Every absent reading is `null` rather than a number: nothing has been captured yet, or the run is
 * rolling and has no trigger at all. On the server these are nullable for a harder reason — a
 * non-finite double truncates the whole response after the 200 has gone out.
 */
export interface OscilloscopeStatus {
  phase: ResponsePhaseName
  error: string | null
  sampleRateHz: number
  recordFrames: number
  preTriggerFrames: number
  /** How many records the run has **collected** — what to watch to know there is a newer one to fetch. */
  recordsTaken: number
  /**
   * How many the trigger engine committed over the same acquisition — the capture rate the hardware
   * is managing, bounded by the device's block rather than by the trigger.
   *
   * The engine holds one record and overwrites it, so the difference from `recordsTaken` is
   * captures that existed and were replaced before anything collected them. Zero in Roll, which
   * commits nothing and whose `recordsTaken` counts roll steps instead.
   */
  recordsCommitted: number
  hasRecord: boolean
  /** The record on hand spans a dropped chunk or block, so two non-adjacent pieces sit side by side in it. */
  spliced: boolean
  /** Auto's timeout took it; nothing crossed the level, so the trace is aligned to nothing. */
  forced: boolean
  /**
   * What the trigger engine is doing — `Idle`, `Waiting`, `Filling`, `Held` or `Rolling`.
   *
   * A fact rather than a word for the screen: which of a bench scope's six trigger states that
   * comes to is decided in scope/triggerState.ts, because it needs the run mode and `forced`
   * as well.
   */
  engineState: string
  /** Whether a trigger found now would have its pre-trigger history — Armed against Ready. */
  preTriggerReady: boolean
  /**
   * Milliseconds since the run last took a record a trigger caught, or null — not running, or none
   * yet in this run. A forced record does not count.
   *
   * <p>The fifth fact the trigger badge is made of. The status now arrives with the record rather
   * than on a timer, and at that moment the engine has already re-armed, so "Trig'd" read off the
   * engine's state alone would never be seen on a scope that is triggering perfectly.</p>
   */
  msSinceTrigger?: number | null
  triggerOffsetS: number | null
  recordFromS: number | null
  recordToS: number | null
  /**
   * The run is rolling: the record on hand is the newest window and nothing triggered.
   *
   * <p>In Roll <code>recordsTaken</code> counts roll steps rather than records, so it is still what
   * says there is a newer window to fetch — it just advances on a clock rather than on an
   * event.</p>
   */
  rolled: boolean
  /** Which mode the records are being combined under — see scope/acquisition.ts. */
  accumulation: string
  /** How many have gone into the record on hand. */
  averagesTaken: number
  /** How many it is working toward. One under Normal. */
  averageCount: number
}

/**
 * One channel of a record as the chart draws it.
 *
 * Either `samples` or the `min`/`max` pair is set. **Both** of those are sent, never a mean: a mean
 * flattens anything narrower than a column into the trace around it and erases the very thing the
 * scope is pointed at.
 */
/**
 * One window's readings, measured on the analyzer at full resolution.
 *
 * <p>The three extremes are always there for a window with samples in it; everything else is
 * undefined on some waveform — a period on noise, a rise time with no edge, a duty cycle on DC —
 * and is **null** there rather than NaN, which `System.Text.Json` cannot write and which truncates
 * the whole response part way through.</p>
 */
export interface ScopeSliceMeasurements {
  maxV: number
  minV: number
  peakToPeakV: number
  /** The DC component. Both the QA403 and a sound card are AC-coupled, so on a quiet input this is the input's own residual offset. */
  meanV: number
  rmsV: number
  /** RMS about the mean — the figure to quote for a signal riding on an offset. */
  acRmsV: number
  crestFactor?: number | null
  /** The settled levels, from a histogram rather than from the extremes; null where the record has one level. */
  topV?: number | null
  baseV?: number | null
  amplitudeV?: number | null
  periodS?: number | null
  frequencyHz?: number | null
  positiveWidthS?: number | null
  negativeWidthS?: number | null
  dutyPercent?: number | null
  riseTimeS?: number | null
  fallTimeS?: number | null
  overshootPercent?: number | null
  preshootPercent?: number | null
  /** The negative width as a percentage of the period — measured, not written as 100 − duty. */
  negativeDutyPercent?: number | null
  /**
   * When the extremes fell, on the same axis the chart draws — negative anywhere in the pre-trigger.
   *
   * <p>The first such sample where several share the value, so a clipped flat top says where the
   * clipping began rather than where it happened to end.</p>
   */
  timeAtMaxS?: number | null
  timeAtMinS?: number | null
  /**
   * The same levels over <b>one period</b> rather than over the window.
   *
   * <p>Not a refinement of the figures above but a different measurement, and frequently the right
   * one: a window almost never holds a whole number of cycles, and what the part-cycle contributes
   * biases the whole-window RMS of a periodic signal by up to 0.4 % at ten cycles in the window
   * and 3.6 % at one.
   * On a transient the window's own figure is the one that means something, which is why both are
   * reported. See <code>Tonebench.Dsp.WaveformCycleMeasure</code>.</p>
   */
  cycleMeanV?: number | null
  cycleRmsV?: number | null
  cycleStdevV?: number | null
  /** The window's integral, in volt-seconds, and one period's. */
  areaVs?: number | null
  cycleAreaVs?: number | null
}

/**
 * One window with its fundamental subtracted — the THD residual, drawn as a second trace.
 *
 * <p>Mirrors <code>Tonebench.App.Endpoints.ScopeResidualSlice</code>. It carries no geometry of its
 * own: the <code>x0</code>, <code>dx</code> and raw-or-columns shape are the slice's, which is what
 * keeps the two traces on one x array.</p>
 */
export interface ScopeResidualSlice {
  samples: number[] | null
  min: number[] | null
  max: number[] | null
  /** The fitted fundamental — refined rather than taken, so a tone off a bin cancels too. */
  fitFrequencyHz: number
  fitAmplitudeVpk: number
  /** The DC term, subtracted with the tone. */
  fitOffsetV: number
  /** RMS of what is left, over the whole window. */
  residualRmsV: number
  /** That against the fundamental's own RMS — a THD+N figure over this window. */
  residualPercent: number | null
}

/**
 * The math channel as the chart draws it — a waveform derived from the two captured ones.
 *
 * <p>Mirrors <code>Tonebench.App.Endpoints.ScopeMathSlice</code>, and like the residual it carries
 * no geometry of its own: the <code>x0</code>, <code>dx</code> and raw-or-columns shape are the
 * slices', which is what keeps every trace on one x array.</p>
 *
 * <p><b>Its numbers are not necessarily volts</b>, which is why the unit travels with it. The
 * readings arrive in the same record every channel's do, whose fields are all named
 * <code>...V</code> — right for A − B and wrong for A × B, A / B, a derivative or an integral.</p>
 */
export interface ScopeMathSlice {
  /** Which of the two math channels this is, 1 or 2 — what a slice is paired to its channel by. */
  slot: number
  /** The operation, as its server-side name: AMinusB, ATimesB, DerivativeA and the rest. */
  operation: string
  /** The record channel operand A read, and `sourceB` B's — 0 for left, 1 for right. */
  sourceA: number
  sourceB: number
  /** Volt, VoltSquared, Ratio, VoltPerSecond or VoltSecond. */
  unit: string
  samples: number[] | null
  min: number[] | null
  max: number[] | null
  /** Every reading of it, measured on the derived samples at full resolution. */
  measurements: ScopeSliceMeasurements
  /** The same over the cursor gate, or null when none was asked for or it named nothing. */
  gated: ScopeSliceMeasurements | null
  /** How many samples A / B railed on at ±1000; zero for every other operation. */
  clampedSamples: number
  /** The number operand A was instead of an input, or null; `constantB` B's. Absent from older servers. */
  constantA?: number | null
  constantB?: number | null
}

/**
 * The X–Y figure as the chart draws it — one channel against the other, with time thrown away.
 *
 * <p>Mirrors <code>Tonebench.App.Endpoints.ScopeXySlice</code>. <b>Pairs of samples, never
 * columns</b>: a min/max per column throws away which value of the left input went with which of
 * the right, which is the whole of what this picture is.</p>
 */
export interface ScopeXySlice {
  /** The left input's samples — the horizontal axis. */
  x: number[]
  /** The right input's — the vertical one. */
  y: number[]
  /** How many pairs are here. */
  frameCount: number
  /** How many the window held; more than frameCount when the figure was truncated. */
  windowFrameCount: number
  /** What the pairs drawn cover, in seconds. */
  spanS: number
  /** Pearson's r over them, about each channel's own mean. The one figure here that is always meaningful. */
  correlation: number
  /** How far the right input lags the left, signed, or null where no single number is this figure's phase. */
  phaseDeg: number | null
  /** The right input's AC RMS over the left's. */
  amplitudeRatio: number | null
}

/**
 * The eye diagram as the chart draws it: the window folded on the signal's own period, every cycle
 * over every other.
 *
 * <p>Mirrors <code>Tonebench.App.Endpoints.ScopeEyeSlice</code>. <b>Folds of samples, never
 * columns</b>: a min/max per column has already collapsed the folds into the band this picture
 * exists to resolve.</p>
 */
export interface ScopeEyeSlice {
  /** Which input this is the eye of — the first one drawn. */
  channel: number
  /** One array per cycle, all of foldFrameCount samples. */
  folds: number[][]
  /** Samples in one fold, after any stride. */
  foldFrameCount: number
  /** What one fold covers, in seconds — the picture's x span. */
  foldSeconds: number
  /** The frequency it was folded on. */
  periodHz: number
  /** How many folds are here. */
  foldCount: number
  /** How many whole folds the window held; more than foldCount when the overlay was truncated. */
  windowFoldCount: number
  /** The widest the band gets anywhere across the fold, peak to peak. */
  maxSpreadV: number
  /** Where in the fold that worst spread sits, seconds from its start. */
  spreadAtS: number
  /** The band's average width over the fold. */
  meanSpreadV: number
  /** The standard deviation of the folds' own crossings, or null where too few cross. */
  jitterS: number | null
}

export interface ScopeChannelSlice {
  channel: number
  /** Time of the first column or sample, relative to the trigger. Negative for any pre-trigger at all. */
  x0: number
  /** Column width, or the sample period when raw. */
  dx: number
  /**
   * Every reading of this window, measured server-side on the samples themselves.
   *
   * <p>Not derivable from what arrives: a mean of column maxima is the mean of an envelope, and a
   * period read off a column pair is a reading of the column width. Mirrors
   * `Tonebench.App.Streaming.ScopeSliceMeasurements`, where the rule that absent is null and never
   * NaN is written down.</p>
   */
  measurements: ScopeSliceMeasurements
  /**
   * The same readings over the cursor window, when the fetch asked for one.
   *
   * <p>Null when it did not, and null when the window it named holds no samples of this record —
   * never a fallback to <code>measurements</code>. A gated figure that is quietly the whole
   * window's, under a heading saying it is the cursors', is the one answer worse than no figure.</p>
   */
  gated: ScopeSliceMeasurements | null
  /**
   * This window with its fundamental removed, when the fetch asked for it.
   *
   * <p>On the same <code>x0</code>, <code>dx</code> and raw-or-columns shape as the slice that
   * carries it, so the two traces share one x array. Null when the fetch did not ask, and null when
   * the window has no fundamental to remove — which is the honest answer on noise, on DC and on
   * anything with one settled level.</p>
   */
  residual: ScopeResidualSlice | null
  /** True when the window was tight enough to send the waveform itself rather than a summary of it. */
  raw: boolean
  samples: number[] | null
  min: number[] | null
  max: number[] | null
  /**
   * Real samples immediately before this window, which are never drawn.
   *
   * <p>Context for the sin(x)/x reconstruction at the left-hand end: the kernel reaches sixteen
   * samples either side, and at a slice's edge it has nothing to reach into, so it renormalises
   * over a one-sided kernel — honest, and still biased. For a window <em>inside</em> a record the
   * missing samples genuinely exist, so the analyzer sends them and the end is reconstructed like
   * the middle. Null unless the fetch asked for a margin, null on a decimated slice, and null at
   * the record's own start, where there is nothing outside to send.</p>
   */
  leadSamples?: number[] | null
  /** The same, immediately after. */
  trailSamples?: number[] | null
  /**
   * The volts the display path took off this channel — the whole record's mean, so the same figure
   * whatever window was asked for.
   *
   * <p>The trigger compares the samples as the analyzer delivered them and these are not those, so
   * this is what places a trigger level against the trace. Read through
   * <code>scope/triggerOffset.ts</code>, never directly: whether it applies depends on the trigger
   * source and on LF reject. Absent on a response from before 2026-12-01.</p>
   */
  removedMeanV?: number
}

/**
 * What `GET /oscilloscope/poll` answers: the run's status, and the record where this client does not
 * already hold it. Mirrors `Tonebench.App.Endpoints.ScopePollResponse`.
 */
export interface ScopePollResponse {
  /** Hand this back as `after`. It counts every change and never restarts. */
  stamp: number
  /** Which record this is — hand it back as `have`. Null while a Roll run is going. */
  recordStamp: number | null
  /** False when the wait ran out with nothing new. */
  changed: boolean
  status: OscilloscopeStatus
  /** The slice asked for, or null: nothing captured, nothing new, or already held. */
  record: ScopeRecordResponse | null
  /** The whole record for the zoom strip, only ever beside `record` and of the same capture. */
  overview: ScopeRecordResponse | null
}

/** What one oscilloscope fetch asks for — the window, and everything that rides on the same request. */
export interface ScopeFetchParams {
  window?: { fromS: number; toS: number } | null
  maxColumns?: number
  gate?: { fromS: number; toS: number } | null
  residual?: boolean
  /** The two math channels, each `operation:sourceA:sourceB`, or null for off. */
  maths?: readonly (string | null)[]
  xy?: boolean
  eye?: boolean
  marginSamples?: number
}

/** The query both oscilloscope fetches share, so the two routes cannot come to ask differently. */
function scopeFetchQuery(params: ScopeFetchParams): URLSearchParams {
  const query = new URLSearchParams()
  if (params.window) {
    query.set('fromS', String(params.window.fromS))
    query.set('toS', String(params.window.toS))
  }
  // The cursor window rides on the same fetch as the picture it qualifies, rather than on a
  // second route: two round trips could answer for two different records.
  if (params.gate) {
    query.set('gateFromS', String(params.gate.fromS))
    query.set('gateToS', String(params.gate.toS))
  }
  // Asked for rather than always sent: it costs a least-squares sine fit per channel per fetch.
  if (params.residual) query.set('residual', 'true')
  // The same, and off is absent rather than the string "Off", so a scope with no math on puts
  // nothing on the query at all -- which is the commonest state and was the whole query before
  // there were two channels.
  ;(params.maths ?? []).forEach((spec, index) => {
    if (spec) query.set(`math${index + 1}`, spec)
  })
  // And the same again: the X-Y figure is the one slice that cannot be summarised, so it is the
  // one that costs real bytes. Only the view that draws it asks for it.
  if (params.xy) query.set('xy', 'true')
  // And again, and the most expensive of the four: an eye is folds of samples rather than one
  // trace. See ScopeFrameBuilder.MaxEyeFolds for what bounds it.
  if (params.eye) query.set('eye', 'true')
  if (params.maxColumns !== undefined) query.set('maxColumns', String(params.maxColumns))
  // Context for the reconstruction kernel, asked for only by the one drawing mode that
  // reconstructs — see ScopeChannelSlice.leadSamples. Absent otherwise, so every other mode's
  // fetch is byte-identical to what it was before this existed.
  if (params.marginSamples) query.set('marginSamples', String(params.marginSamples))
  return query
}

export interface ScopeRecordResponse {
  sampleRateHz: number
  /** The whole record's length, whatever slice came back. */
  frameCount: number
  triggerOffsetS: number
  /** The record's own span, relative to the trigger — what the zoom strip's axis is. */
  fromS: number
  toS: number
  spliced: boolean
  forced: boolean
  channels: ScopeChannelSlice[]
  /**
   * The math channel, when the fetch asked for one.
   *
   * <p>One per record rather than one per channel, because it is not a channel: it combines them.
   * Null when the fetch asked for none, and null when the operation needs an input this
   * measurement does not capture — which the display rail says in words rather than leaving a
   * trace quietly absent.</p>
   */
  maths?: ScopeMathSlice[] | null
  /**
   * The X–Y figure, when the fetch asked for one.
   *
   * <p>Null when it asked for none, and null when the measurement captures one input — there is
   * no second axis to plot against, and a figure against an array of zeros would be a horizontal
   * line that looks like a measurement.</p>
   */
  xy?: ScopeXySlice | null
  /**
   * The eye diagram, when the request asked for one — the window folded on the signal's own
   * period. Null when it did not ask, and null when there is nothing to fold on.
   */
  eye?: ScopeEyeSlice | null
  /**
   * This record is the newest window of a rolling run rather than a triggered capture: t = 0 is
   * <em>now</em> and the whole record sits to its left.
   *
   * <p>What the chart does with it is draw no trigger furniture. The level, the slope and the
   * hysteresis had no part in where this window starts, so a line across the trace at the trigger
   * level would be read as something it is not.</p>
   */
  rolled?: boolean
  /**
   * This record is an <em>envelope</em>: the band every sample position has swept, rather than a
   * waveform.
   *
   * <p>The chart needs no second code path to draw it — the slice arrives as the min/max columns it
   * already draws as a band. What reads this is the badge, and the readings: a math channel, an
   * X–Y figure and an eye are all absent on one, because each of them assumes a signal.</p>
   */
  envelope?: boolean
  /**
   * How many records went into this one — 1 for an ordinary capture.
   *
   * <p>On the record rather than read off the live status, so the badge counts the picture that is
   * on screen rather than whatever the run has reached since: the figures under a chart are figures
   * of the chart.</p>
   */
  averagesTaken?: number
}

export interface CrosstalkStarted {
  /** 1 for a single direction, 2 for Both. */
  passCount: number
  /** Points per pass; the status's pointCount is the total over every pass. */
  pointCount: number
  frequenciesHz: number[]
  sampleRateHz: number
  averageCount: number
  /** For every pass together. */
  estimatedSeconds: number
}

/** Starts an output-impedance (damping factor) run — see OutputImpedanceStartRequest server-side. */
export interface OutputImpedanceStartRequest {
  startFreqHz: number
  endFreqHz: number
  stepsPerOctave: number
  levelMode: SweepLevelMode
  levelValue: number
  levelUnit: SweepLevelUnit
  /** The resistor connected for the first pass — also what a power target converts through. */
  loadOhms: number
  /** The resistor connected for the second pass, or null for an open output (the tutorial's way — never for a tube amplifier). */
  secondLoadOhms: number | null
  /** What the damping factor is quoted against; 8 Ω on every specification sheet. */
  nominalOhms: number
  /** Loop the right output to the right input in both passes and measure Zout as a complex value. */
  rightChannelIsReference: boolean
  averageCount: number
  adaptiveResolution: boolean
}

export interface OutputImpedanceStarted {
  passCount: number
  /** Per pass; the status's pointCount is the total over both. */
  pointCount: number
  frequenciesHz: number[]
  sampleRateHz: number
  averageCount: number
  estimatedSeconds: number
}

/** Mirrors Tonebench.App.Services.OutputImpedanceStatus. Every reading is null until measured — never NaN. */
export interface OutputImpedanceStatus {
  running: boolean
  phase: ResponsePhaseName
  passesCompleted: number
  pointsMeasured: number
  /** Over both passes. */
  pointCount: number
  generatorAmpDbv: number
  /** The one input range both passes were read at. */
  inputRangeDbv: number | null
  binHz: number
  sampleRateHz: number
  fftSize: number
  loadOhms: number
  secondLoadOhms: number | null
  nominalOhms: number
  rightChannelIsReference: boolean
  error: string | null
  warning: string | null
  /** The Zout curve — an impedance trace in every respect; null until the second pass has two points. */
  trace: ImpedanceTraceJson | null
  medianOhms: number | null
  zoutAt1kOhms: number | null
  dampingFactorAt1k: number | null
  firstGainAt1kDb: number | null
  secondGainAt1kDb: number | null
  /** The Zout a gain difference of 0.005 dB solves to for these loads -- the bound a point below it is quoted against. Null until the curve exists. */
  resolutionOhms?: number | null
  /** The points whose Zout solved below `resolutionOhms`. Null when there are none. */
  unresolvedHz?: number[] | null
}

/** An output-impedance type's stored settings — see OutputImpedanceParameters server-side. */
export interface OutputImpedanceParameters {
  startFreqHz: number
  endFreqHz: number
  stepsPerOctave: number
  levelMode: SweepLevelMode
  levelValue: number
  levelUnit: SweepLevelUnit
  /**
   * What each level mode was last set to — see `LevelByModeParams`. Null on a result (a run has one
   * level) and on a type stored before this existed, where the panel seeds the selected mode from
   * `levelValue`/`levelUnit` and leaves the other two at their defaults.
   */
  levelByMode?: LevelByModeParams | null
  loadOhms: number
  secondLoadOhms?: number | null
  nominalOhms: number
  rightChannelIsReference: boolean
  fftSize: number
  window: WindowType
  averageCount: number
  sampleRateHz: number
  adaptiveResolution: boolean
  /** The rate the run actually used -- under adaptive resolution not `sampleRateHz`, the fixed-mode setting. Absent before 2026-12-05. */
  effectiveSampleRateHz?: number | null
  /** The smallest and largest FFT the run's points used: equal in fixed mode, a range under adaptive resolution. */
  fftSizeMin?: number | null
  fftSizeMax?: number | null
  /** The run's resolution bound and the points below it -- see OutputImpedanceStatus. Absent before 2026-12-05. */
  resolutionOhms?: number | null
  unresolvedHz?: number[] | null
  generatorAmpDbv?: number | null
  inputRangeDbv?: number | null
  chartZTopOhms?: number | null
  chartZBottomOhms?: number | null
  chartZScale?: ImpedanceZScale | null
  chartShowDampingFactor?: boolean | null
  chartShowPhase?: boolean | null
  chartXFromHz?: number | null
  chartXToHz?: number | null
  chartPhaseTopDeg?: number | null
  chartPhaseBottomDeg?: number | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartAutofitOnDone?: boolean | null
  captureDelayMs?: number | null
}

/**
 * A `GeneratorConfig` as it sits inside a stored `params_json` — the server's own record, so both
 * channels and the snap flag, with the tone list already the effective one.
 *
 * Distinct from `StagedMeasurementConfig`'s `generatorLeft`/`generatorRight`, which are the
 * *request* shape: this is what comes back out of a measurement's stored settings, and it is what
 * the oscilloscope screen restores its own staged stimulus from rather than reading the live device.
 */
export interface StoredGeneratorConfig {
  left: GeneratorChannelState
  right: GeneratorChannelState
  snapToBin?: boolean | null
}

/**
 * An oscilloscope type's stored settings — see `OscilloscopeParameters` server-side.
 *
 * The trigger and the timebase are measurement settings and are always present; every `chart*`
 * field is a display preference and is nullable, so a measurement saved before one existed reads
 * that build's own default rather than a `null` (see `scope/display.ts`).
 */
export interface OscilloscopeParameters {
  sampleRateHz: number
  recordSeconds: number
  preTriggerFraction: number
  mode: ScopeRunMode
  triggerKind: ScopeTriggerKind
  triggerSource: ScopeTriggerSource
  triggerSlope: ScopeTriggerSlope
  triggerLevelV: number
  triggerHysteresisV: number
  /** The window trigger's other bound. Null on every other kind, and on anything saved before the kind existed. */
  triggerLevelLowV?: number | null
  /** The pulse-width trigger's shorter bound in seconds, or null where nothing bounded it below. */
  pulseWidthLoSeconds?: number | null
  /** Its longer bound, or null where nothing bounded it above. */
  pulseWidthHiSeconds?: number | null
  /** The dropout trigger's timeout in seconds. Null on every other kind. */
  dropoutSeconds?: number | null
  /**
   * The trigger coupling the capture was taken with — what the scanner was allowed to see, which is
   * never what these samples are. Absent on anything saved before it existed, which reads as
   * neither leg on. One object rather than four fields, mirroring `ScopeTriggerReject`.
   */
  reject?: {
    lfReject?: boolean
    lfHz?: number
    hfReject?: boolean
    hfHz?: number
  } | null
  holdoffSeconds: number
  processLeft: boolean
  processRight: boolean
  /** The record this result was taken from spanned a dropped chunk or block. A run record; null on a type's own params. */
  spliced?: boolean | null
  /** Auto's timeout took it; nothing crossed the level. A run record. */
  forced?: boolean | null
  /** The record was the newest window of a rolling run; nothing triggered. A run record. */
  rolled?: boolean | null
  /** Normal, Average or Envelope — what the analyzer did with the records. See scope/acquisition.ts. */
  accumulation?: string | null
  /** How many records an average combined. Null under Normal. */
  averageCount?: number | null
  generator?: StoredGeneratorConfig | null
  /**
   * The stimulus filter chains this measurement plays through — see
   * `OscilloscopeParameters.GeneratorFilter` server-side.
   *
   * <p>Beside `generator` rather than inside its two channels, which mirrors the FFT screen and is
   * forced by the same fact: the device's own generator config carries no filter. There is
   * deliberately no analysis counterpart — this screen's capture is taken before the pipeline,
   * so there is nothing an analysis patch could filter.</p>
   */
  generatorFilter?: StoredGeneratorFilter | null
  generatorLevelUnit?: string | null
  chartVoltsPerDivision?: number | null
  chartVoltOffsetV?: number | null
  chartTimeFromS?: number | null
  chartTimeToS?: number | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartShowTriggerLevel?: boolean | null
  // chartAutofitOnDone was here; the control and the behaviour both went on 2026-11-19. A
  // measurement saved before that keeps the field in its params_json, where nothing reads it.
  /** Whether each captured input is drawn — the display rail's own pair, not the Acquisition boxes. */
  chartShowLeft?: boolean | null
  chartShowRight?: boolean | null
  /** Whether the THD residual is drawn as a second trace. Costs a sine fit per fetch, so it is asked for. */
  chartShowResidual?: boolean | null
  /** Which style the cursors are read in — `Fixed` or `Following`. The positions are never stored. */
  chartCursorStyle?: string | null
  /** How long the chart keeps each record's trace. See scope/persistence.ts. */
  chartPersistence?: string | null
  chartIntensityMode?: string | null
  chartIntensityPalette?: string | null
  /** Which math channel the chart drew — a WaveformOperation name, or Off. See scope/math.ts. */
  chartMathOperation?: string | null
  /** Which inputs Math 1's operands read — `ch0` or `ch1`. Absent means the left and the right. */
  chartMathSourceA?: string | null
  chartMathSourceB?: string | null
  /** And the second math channel, which no measurement saved before 2026-11-20 has. */
  chartMath2Operation?: string | null
  chartMath2SourceA?: string | null
  chartMath2SourceB?: string | null
  /** Math 1's own vertical axis: a 1-2-5 rung in the operation's own unit, a centre, and
   *  whether it follows the trace. Absent on anything saved before 2026-11-22, which reads
   *  as the default -- see scope/mathAxis.ts. */
  chartMathPerDivision?: number | null
  chartMathCentre?: number | null
  chartMathAutoscale?: boolean | null
  chartMath2PerDivision?: number | null
  chartMath2Centre?: number | null
  chartMath2Autoscale?: boolean | null
  /** Which picture the chart drew — `Waveform` or `XY`. See scope/xy.ts. */
  chartView?: string | null
  /** How the chart joined its samples — `Linear`, `Sinc` or `Dots`. See scope/interpolation.ts. */
  chartDrawing?: string | null
  captureDelayMs?: number | null
  externalGainLeftDb?: number | null
  externalGainRightDb?: number | null
  programmableLoadKind?: string | null
  programmableLoadOhms?: number | null
  chartAnnotations?: unknown
  /**
   * Which readings the readout under the chart shows, by their catalogue ids.
   *
   * <p>Absent means a measurement saved before this existed, which opens on this build's default
   * set; an empty list is a reader who cleared it. See scope/measurementCatalogue.ts.</p>
   */
  chartMeasurements?: string[] | null
  /** Whether that readout keeps statistics across records beside each value. */
  chartMeasurementStatistics?: boolean | null
  /** Which reading the plot under the table is of, by its row key — `pkpk:ch0`, `phase:pair`. */
  chartTrendRow?: string | null
  /** Whether that plot is the trend or the distribution. */
  chartTrendView?: string | null
  /** Whether the live trace is judged against a mask built from the reference on the chart. */
  chartMaskOn?: boolean | null
  /** The band's level tolerance either side of the reference, in volts. */
  chartMaskToleranceV?: number | null
  /** And its time tolerance, in seconds. */
  chartMaskToleranceS?: number | null
  /**
   * Whether the V/div knob keeps itself fitted to what is drawn. See `scope/autoscale.ts`.
   *
   * Not spelled `chart*` like the fields above: it is a mode of a control rather than anything the
   * chart draws, and its horizontal counterpart sets the record rather than the picture.
   */
  autoscaleVolts?: boolean | null
  /** And the Time/div knob's own, which re-tunes the capture when it moves. */
  autoscaleTimebase?: boolean | null
  /**
   * The Generator panel's level mode and target, as on the FFT screen (2026-12-21) — provenance,
   * the device always playing the stimulus's own dBV. `loadOhms` is this screen's own, read by a
   * power target alone; null reads as 8 Ω.
   */
  levelMode?: SweepLevelMode | null
  levelValue?: number | null
  levelUnit?: SweepLevelUnit | null
  levelByMode?: LevelByModeParams | null
  loadOhms?: number | null
  settledStimulusLevelDbv?: number | null
  settledMeasuredDbv?: number | null
  settledLevelReading?: string | null
}

/** A crosstalk type's stored settings — see CrosstalkParameters server-side. */
/**
 * The frequencies of one crosstalk direction at which the victim input read within 10 dB of its own
 * floor -- where the figure is an upper bound rather than a reading. Tonebench.Data.CrosstalkFloorPoints.
 */
export interface CrosstalkFloorPointsJson {
  kind: string
  freqHz: number[]
}

export interface CrosstalkParameters {
  /** The points each direction read at its victim's floor; absent where there were none. */
  floored?: CrosstalkFloorPointsJson[] | null
  startFreqHz: number
  endFreqHz: number
  stepsPerOctave: number
  direction: CrosstalkDirection
  levelMode: SweepLevelMode
  levelValue: number
  levelUnit: SweepLevelUnit
  /**
   * What each level mode was last set to — see `LevelByModeParams`. Null on a result (a run has one
   * level) and on a type stored before this existed, where the panel seeds the selected mode from
   * `levelValue`/`levelUnit` and leaves the other two at their defaults.
   */
  levelByMode?: LevelByModeParams | null
  loadOhms: number
  fftSize: number
  window: WindowType
  averageCount: number
  sampleRateHz: number
  adaptiveResolution: boolean
  /** The rate the run actually used -- under adaptive resolution not `sampleRateHz`, the fixed-mode setting. Absent before 2026-12-05. */
  effectiveSampleRateHz?: number | null
  /** The smallest and largest FFT the run's points used: equal in fixed mode, a range under adaptive resolution. */
  fftSizeMin?: number | null
  fftSizeMax?: number | null
  /** The widest input range any point was read at, in dBV. Absent before 2026-12-05. */
  inputRangeDbv?: number | null
  /** The generator level each pass ran at — solved by probing in the output-referred modes, so only known after the fact. */
  generatorAmpDbvLeftToRight?: number | null
  generatorAmpDbvRightToLeft?: number | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartYTopDb?: number | null
  chartYBottomDb?: number | null
  chartXFromHz?: number | null
  chartXToHz?: number | null
  chartAutofitOnDone?: boolean | null
  captureDelayMs?: number | null
}

/**
 * A stepped-sine response type's stored settings. Its own shape rather than more optional fields on
 * FrequencyResponseParameters, for the same reason the two sweep kinds have separate records: a
 * chirp is described by a span and a resolution multiplier, a stepped sweep by a frequency range and
 * a step density, and neither set means anything to the other. The `chart*` half is shared, and all
 * optional so a type saved before one of them existed still loads.
 */
export interface SteppedResponseParameters {
  startFreqHz: number
  endFreqHz: number
  stepsPerOctave: number
  levelMode: SweepLevelMode
  levelValue: number
  levelUnit: SweepLevelUnit
  /**
   * What each level mode was last set to — see `LevelByModeParams`. Null on a result (a run has one
   * level) and on a type stored before this existed, where the panel seeds the selected mode from
   * `levelValue`/`levelUnit` and leaves the other two at their defaults.
   */
  levelByMode?: LevelByModeParams | null
  loadOhms: number
  generateLeft: boolean
  generateRight: boolean
  fftSize: number
  window: WindowType
  averageCount: number
  sampleRateHz: number
  adaptiveResolution: boolean
  /** The rate the run actually used -- under adaptive resolution not `sampleRateHz`, the fixed-mode setting. Absent before 2026-12-05. */
  effectiveSampleRateHz?: number | null
  /** The smallest and largest FFT the run's points used: equal in fixed mode, a range under adaptive resolution. */
  fftSizeMin?: number | null
  fftSizeMax?: number | null
  /** The widest input range any point was read at, in dBV. Absent before 2026-12-05. */
  inputRangeDbv?: number | null
  rightChannelIsReference: boolean
  generatorAmpDbv?: number | null
  chartView?: ResponseView | null
  chartShowLeft?: boolean | null
  chartShowRight?: boolean | null
  chartShowPhase?: boolean | null
  chartShowCoherence?: boolean | null
  chartShowOneDb?: boolean | null
  chartShowThreeDb?: boolean | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartYTopDb?: number | null
  chartYBottomDb?: number | null
  chartXFromHz?: number | null
  chartXToHz?: number | null
  chartPhaseTopDeg?: number | null
  chartPhaseBottomDeg?: number | null
  /** See FrequencyResponseParameters.chartDelayView. */
  chartDelayView?: ResponseDelayView | null
  chartDelayTopUs?: number | null
  chartDelayBottomUs?: number | null
  /** The FR (dBV) view's own y window — see FrequencyResponseParameters.chartYTopDbv. */
  chartYTopDbv?: number | null
  chartYBottomDbv?: number | null
  /** Off unless the user opts in — see FrequencyResponseDisplayPanel.vue's "Autofit when measurement done" checkbox. */
  chartAutofitOnDone?: boolean | null
  /**
   * Which projection of the response is on screen. Absent on a type saved before the polar views
   * existed, where 'Bode' is the behaviour that build had.
   */
  chartProjection?: ResponseProjection | null
  chartNyquistRadius?: NyquistRadiusName | null
  chartNyquistRadiusFloorDb?: number | null
  /**
   * Nichols: whether the gain axis is fitted to the curve, and the dB window it uses when it is
   * not. Absent on a type saved before the control existed, which is treated as fitted — what those
   * builds always did. There is deliberately no phase pair: that axis carries unwrapped degrees, so
   * its span belongs to the DUT rather than to a preference (see response/projection.ts).
   */
  chartNicholsAutoGain?: boolean | null
  chartNicholsTopDb?: number | null
  chartNicholsBottomDb?: number | null
  /**
   * Pole-zero map: whether the window is fitted to the roots, and the window in hertz when it is
   * not — σ/2π along x, jω/2π up y, signed, and warped by whichever radius scale is in force.
   */
  chartPoleZeroAutoWindow?: boolean | null
  chartPoleZeroXMinHz?: number | null
  chartPoleZeroXMaxHz?: number | null
  chartPoleZeroYMinHz?: number | null
  chartPoleZeroYMaxHz?: number | null
  chartInvertLoopSign?: boolean | null
  chartRestoreDelay?: boolean | null
  /** Nyquist and Nichols: draw the fitted model over the measurement. */
  chartShowFittedModel?: boolean | null
  /** The Poles and zeros panel's Auto checkbox. Absent on a type saved before the orders were stored, which is treated as on. */
  chartFitAutoOrder?: boolean | null
  /** The pinned denominator order (poles) used when Auto is off. */
  chartFitPoles?: number | null
  /** The pinned numerator order (zeros), never more than the poles. */
  chartFitZeros?: number | null
  /** Pole-zero map: hide the roots the fit placed outside the measured band. */
  chartHideOutOfBandRoots?: boolean | null
  /** How both s-plane views lay out radius. Absent on a type saved before it existed, i.e. linear. */
  chartSurfaceScale?: SPlaneScaleName | null
  /** |H(s)| surface: flat heat map, or oblique relief. */
  chartSurfaceMode?: SurfaceModeName | null
  /** |H(s)| surface: dB above the passband reference that the colour ramp reaches, where poles saturate. */
  chartSurfaceTopDb?: number | null
  /** |H(s)| surface: dB below the passband reference that the colour ramp reaches. */
  chartSurfaceBottomDb?: number | null
  /** |H(s)| surface: which colour ramp, shared with the decay surfaces. */
  chartSurfacePalette?: DecayPalette | null
  /** |H(s)| surface: draw the iso-dB contour lines, which are what make it quantitative and printable. */
  chartSurfaceContours?: boolean | null
  /** The target curve and how it is read (response/target.ts); display only, stored as one object. */
  chartTarget?: import('../response/target').ResponseTargetSettings | null
  /**
   * A *run* setting, not a chart one: it changes the numbers in the Measurements table rather than
   * how they are drawn. Absent on a type saved before the reference was configurable — those runs
   * were peak-referenced, but the panel still falls back to its own default rather than restoring a
   * reference that was wrong for the DUT.
   */
  bandwidthReference?: ResponseReferenceModeName | null
  bandwidthReferenceLowHz?: number | null
  bandwidthReferenceHighHz?: number | null
}

/** A -1 dB or -3 dB reading. A clamped end means the curve never got there, not that the corner is at that frequency. */
export interface ResponseBandwidthJson {
  dropDb: number
  lowerHz: number
  upperHz: number
  bandwidthHz: number
  lowerClamped: boolean
  upperClamped: boolean
  /** The band is +-dropDb of the reference rather than a one-sided fall to reference - dropDb. */
  symmetric: boolean
}

/** What a trace's bandwidth corners were measured down from. Mirrors BandwidthReferenceMode. */
export type ResponseReferenceModeName = 'Peak' | 'BandMedian'

/**
 * The bandwidth reference applied to the response traces on screen — `PUT .../bandwidth-reference`
 * on either response measurement. The same three fields the start requests carry; here they
 * re-find the corners of what was already measured, without a new run.
 */
export interface BandwidthReferenceRequest {
  bandwidthReference: ResponseReferenceModeName
  bandwidthReferenceLowHz: number
  bandwidthReferenceHighHz: number
}

export interface FrequencyResponseTraceJson {
  kind: ResponseTraceKindName
  startFreqHz: number
  endFreqHz: number
  freqHz: number[]
  magnitudeMinDb: number[]
  magnitudeMaxDb: number[]
  phaseDeg: number[]
  coherence: number[]
  /** Seconds per column; see FrequencyResponseTrace server-side for when they are physical and when excess only. */
  groupDelayS: number[]
  phaseDelayS: number[]
  oneDb: ResponseBandwidthJson
  threeDb: ResponseBandwidthJson
  peakDb: number
  peakFreqHz: number
  referenceDb: number
  referenceMode: ResponseReferenceModeName
  referenceFellBackToPeak: boolean
}

/**
 * Whether the reference input was actually carrying anything. Mirrors
 * `Tonebench.App.Services.ReferenceChannelReading`; absent on a run that measured against the
 * synthetic stimulus, which has no reference to check, and on a build older than this one.
 */
export interface ReferenceChannelJson {
  /** Per-bin signal-to-noise ratio of that channel, from the roughness of its own phase. */
  snrDb: number
  /** Whether it is enough to divide by. False is a bench with one channel wired. */
  usable: boolean
}

/**
 * How much clock drift the run on screen still carries. Mirrors
 * `Tonebench.App.Services.DriftResidualReading`; absent where the reading could not honestly be
 * made, which is every stimulus but the chirp, every run without a measured reference, and every
 * build older than this one.
 */
export interface DriftResidualJson {
  /** On a corrected run, the error in the figure that corrected it; otherwise the drift itself. */
  residualPpm: number
  /** What the run was corrected by, 0 when it was not. */
  appliedPpm: number
  /** The fit's own standard error. Optimistic, and nothing decides on it. */
  sigmaPpm: number
  /** How far the fitted model missed the phase, in degrees rms — the honest confidence figure. */
  fitRmsDeg: number
  bins: number
  fromHz: number
  toHz: number
  /** What the residual costs this run: clock separation across one analysis record, in samples. */
  slipSamples: number
  /** That record's length in seconds, so the slip can be quoted against it. */
  recordSeconds: number
  /** What the reference channel it was read off was carrying — the figure is only worth what that was. */
  referenceSnrDb: number
}

export interface FrequencyResponseStatus {
  running: boolean
  phase: ResponsePhaseName
  continuous: boolean
  passesCompleted: number
  averagesTaken: number
  averageCount: number
  generatorAmpDbv: number
  binHz: number
  sampleRateHz: number
  fftSize: number
  /** DUT propagation delay in samples, or null when the run had no measured reference. */
  latencySamples: number | null
  error: string | null
  traces: FrequencyResponseTraceJson[]
  /**
   * Points measured, and points to measure, for a stepped-sine run. Both 0 for a chirp, whose
   * progress is `averagesTaken` records — a stepped run has both an average count and a point count,
   * so neither can stand in for the other.
   */
  pointsMeasured: number
  pointCount: number
  /** Absent on a status from a build that predates the field, where 'PerTrace' is the behaviour that build had. */
  phaseKind?: ResponsePhaseKindName
  /** The right input was a yardstick rather than a measurement, so it is not offered as a trace. */
  rightChannelIsReference?: boolean
  /**
   * Each measured point's small FFT/waveform capture, one entry per point per input — the two
   * preview charts beside a stepped-sine response. Absent for every runner that takes none (a chirp
   * has no points) and on a status from a build that predates them.
   */
  pointPreviews?: ResponsePointPreviewJson[]
  /** The clock drift this run still shows, where it could be read. See `DriftResidualJson`. */
  driftResidual?: DriftResidualJson | null
  /** What the reference input was carrying, on a run that had one. See `ReferenceChannelJson`. */
  reference?: ReferenceChannelJson | null
  /** Crosstalk only: the points each direction read at its victim's floor. Null for none. */
  floored?: CrosstalkFloorPointsJson[] | null
  /**
   * What the run on screen could not trust, in a line: points or records captured across a break
   * in the audio stream and not cured by their retake, and anything else the runner says. Absent on
   * an older build; null for none.
   */
  warning?: string | null
}

/** One point's decimated spectrum and waveform on one input. Mirrors Tonebench.App.Services.ResponsePointPreview. */
export interface ResponsePointPreviewJson {
  freqHz: number
  /** The input: 0 left, 1 right. Not a trace kind — a preview is a capture, and the gain curve is derived. */
  channel: number
  fft: SweepPreviewSeries | null
  scope: SweepPreviewSeries | null
}

/** What an impulse-response run divides the captured response by. Mirrors `ImpulseReferenceMode`. */
export type ImpulseReferenceModeName = 'None' | 'RightChannel' | 'StoredLoopback'

/**
 * Gate windows the impulse-response panel offers. Rectangular is a real choice: a bare cut
 * isolates a reflection exactly. The rest are a ladder of taper, listed in that order — must stay
 * in step with `ImpulseResponseRequest.SupportedGateWindows`, which validates the choice.
 */
export const IMPULSE_GATE_WINDOWS: { value: WindowType; label: string }[] = [
  { value: 'Rectangular', label: 'Rectangular (bare cut)' },
  { value: 'Hann', label: 'Hann' },
  { value: 'BlackmanHarris', label: 'Blackman-Harris' },
  { value: 'Kaiser5', label: 'Kaiser 5' },
  { value: 'Kaiser7', label: 'Kaiser 7' },
]

export const IMPULSE_REFERENCE_MODES: { value: ImpulseReferenceModeName; label: string }[] = [
  { value: 'None', label: 'None (the generated sweep)' },
  { value: 'RightChannel', label: 'Right input channel' },
  { value: 'StoredLoopback', label: 'Stored loopback calibration' },
]

export interface ImpulseResponseStartRequest {
  frequencySpanHz: number
  resolutionMultiplier: number
  levelMode: SweepLevelMode
  levelValue: number
  levelUnit: SweepLevelUnit
  smoothingDenominator: number
  averageCount: number
  referenceMode: ImpulseReferenceModeName
  referenceCalibrationId: number | null
  /** The *display* gate, in ms either side of the impulse — not the sweep's own anti-distortion gate. */
  gatePreMs: number
  gatePostMs: number
  gateWindow: WindowType
  extractHarmonics: boolean
  maxHarmonicOrder: number
  continuous: boolean
  chirpStartHz: number
  loadOhms: number
  stimulus: ResponseStimulusName
  noiseCutoffHz: number
  /** See `FrequencyResponseStartRequest.correctClockDrift` — the same decision, on the same sweep. */
  correctClockDrift: boolean
}

export interface ImpulseResponseStarted {
  sampleRateHz: number
  fftSize: number
  binHz: number
  averageCount: number
  recordSeconds: number
  continuous: boolean
  gateResolutionHz: number
}

/** One decimated impulse response. Time is relative to the impulse, so index 0 is `-gatePreMs`. */
export interface ImpulseTraceJson {
  kind: ResponseTraceKindName
  timeS: number[]
  minVolts: number[]
  maxVolts: number[]
  peakVolts: number
  sampleRateHz: number
  fullSampleCount: number
  gatePreMs: number
  gatePostMs: number
  /** 1 / gate length. Below this the gated magnitude describes the window, not the DUT. */
  resolutionLimitHz: number
}

/** One harmonic order's distortion against the *fundamental* that produced it. */
export interface HarmonicCurveJson {
  order: number
  fundamentalHz: number[]
  levelDbc: number[]
  /** Where this curve has to stop: the k-th harmonic is only observable up to the sweep's end over k. */
  upperValidHz: number
}

export interface ImpulseResponseStatus {
  running: boolean
  phase: ResponsePhaseName
  continuous: boolean
  passesCompleted: number
  averagesTaken: number
  averageCount: number
  generatorAmpDbv: number
  binHz: number
  sampleRateHz: number
  fftSize: number
  latencySamples: number | null
  error: string | null
  /** The gated magnitude and phase — the same shape a frequency response produces, drawn by the same chart. */
  traces: FrequencyResponseTraceJson[]
  impulses: ImpulseTraceJson[]
  harmonics: HarmonicCurveJson[]
  referenceMode: ImpulseReferenceModeName
  referenceCalibrationName: string | null
  gateResolutionHz: number
  gatePreMs: number
  gatePostMs: number
  /** What the run on screen played, or null before anything has run. Null on a build older than this. */
  stimulus: ResponseStimulusName | null
  /** The clock drift this run still shows, where it could be read. See `DriftResidualJson`. */
  driftResidual?: DriftResidualJson | null
  /** What the reference input was carrying, on a run that had one. See `ReferenceChannelJson`. */
  reference?: ReferenceChannelJson | null
  /**
   * What the run on screen could not trust, in a line: points or records captured across a break
   * in the audio stream and not cured by their retake, and anything else the runner says. Absent on
   * an older build; null for none.
   */
  warning?: string | null
}

/** A stored loopback calibration, as the picker lists it. */
export interface LoopbackReferenceInfo {
  id: number
  name: string
  takenUtc: string
  sampleRateHz: number
  chirpStartHz: number
  chirpEndHz: number
  /** The analyzer's own round-trip delay, in samples. Informational — it is not reapplied. */
  removedDelaySamples: number
  irSamples: number
  deviceSerial: string | null
  isSimulated: boolean
}

export interface ImpulseReferenceCaptureRequest {
  name: string
  frequencySpanHz: number
  resolutionMultiplier: number
  generatorLevelDbv: number
  averageCount: number
  chirpStartHz: number
}

/**
 * An impulse-response type's stored settings. Its own shape rather than more optional fields on
 * `FrequencyResponseParameters`: the two share a stimulus but not a configuration, and the gate,
 * the reference mode and the harmonic settings mean nothing to a frequency response.
 */
export interface ImpulseResponseParameters {
  frequencySpanHz: number
  resolutionMultiplier: number
  levelMode: SweepLevelMode
  levelValue: number
  levelUnit: SweepLevelUnit
  /**
   * What each level mode was last set to — see `LevelByModeParams`. Null on a result (a run has one
   * level) and on a type stored before this existed, where the panel seeds the selected mode from
   * `levelValue`/`levelUnit` and leaves the other two at their defaults.
   */
  levelByMode?: LevelByModeParams | null
  smoothingDenominator: number
  averageCount: number
  referenceMode: ImpulseReferenceModeName
  referenceCalibrationId?: number | null
  gatePreMs: number
  gatePostMs: number
  gateWindow: WindowType
  extractHarmonics: boolean
  maxHarmonicOrder: number
  generatorAmpDbv?: number | null
  chirpStartHz: number
  loadOhms: number
  /** Absent on a type saved before the stimulus was a choice, where the sweep is all there was. */
  stimulus?: ResponseStimulusName | null
  noiseCutoffHz?: number | null
  chartView?: ImpulseView | null
  /** The impulse view drawn as dB below its own peak rather than volts. */
  chartNormalisedImpulse?: boolean | null
  chartShowPhase?: boolean | null
  chartShowCoherence?: boolean | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  /** The impulse view's own level window; the other two views keep their own, below. */
  chartYTopDb?: number | null
  chartYBottomDb?: number | null
  chartResponseYTopDb?: number | null
  chartResponseYBottomDb?: number | null
  /** Which harmonic orders the Harmonics view draws; absent means every one of them. */
  chartHarmonicOrders?: number[] | null
  chartHarmonicsYTopDb?: number | null
  chartHarmonicsYBottomDb?: number | null
  chartPhaseTopDeg?: number | null
  chartPhaseBottomDeg?: number | null
  /** The Response view's delay curve and its axis window — see FrequencyResponseParameters.chartDelayView. */
  chartDelayView?: ResponseDelayView | null
  chartDelayTopUs?: number | null
  chartDelayBottomUs?: number | null
  chartTimeFromMs?: number | null
  chartTimeToMs?: number | null
  chartFreqFromHz?: number | null
  chartFreqToHz?: number | null
  /** The decay views' own top of band — see DECAY_BAND_EDGE_FRACTION. Null re-derives it from the span. */
  chartDecayFreqToHz?: number | null
  /** How the two decay surfaces are drawn, and in what colours. Shared by both of them. */
  chartDecayMode?: DecayChartMode | null
  chartDecayPalette?: DecayPalette | null
  chartDecayColoredCurves?: boolean | null
  chartDecayFilled?: boolean | null
  /**
   * Rule the 3D surface along every cell edge. Read on the way in and never written since
   * 2026-11-01, when it became the two below — a measurement that carries it opens with both on.
   */
  chartDecayMeshLines?: boolean | null
  /**
   * Rule the 3D surface along the frequency axis, and along the time or period axis. One line per
   * slice and one per column respectively, which are different pictures and so two controls. Null
   * on anything stored before 2026-11-01, where `chartDecayMeshLines` answers for both.
   */
  chartDecayMeshFrequency?: boolean | null
  chartDecayMeshTime?: boolean | null
  chartDecayRotationDeg?: number | null
  chartDecayDepthPercent?: number | null
  /** The 3D surface's own view — see ImpulseResponseParameters on the server. Null on an older type. */
  chartDecayMoveX?: number | null
  chartDecayMoveY?: number | null
  chartDecayMagnification?: number | null
  /**
   * How tall the box is drawn against its own floor — the vendor demo's Explode Z Axis, and what
   * replaced the three axis lengths on 2026-10-29. The three are still read where a measurement
   * stored them; see `impulseDisplayFromParams`.
   */
  chartDecayExplodeZ?: number | null
  chartDecayAxisLengthX?: number | null
  chartDecayAxisLengthY?: number | null
  chartDecayAxisLengthZ?: number | null
  chartDecayRangeDb?: number | null
  /** The cumulative spectral decay's analysis. Display settings, but a surface is unreadable without them. */
  chartCsdFftLength?: number | null
  /** How far past the impulse the surface reaches, in ms, and how many slices it is cut into. */
  chartCsdSpanMs?: number | null
  chartCsdSlices?: number | null
  /** How far ahead of the impulse the surface starts. Absent or zero starts it at the impulse. */
  chartCsdStartBeforePeakMs?: number | null
  chartCsdBlockShiftSamples?: number | null
  chartCsdBlockCount?: number | null
  chartCsdWindowMode?: CsdWindowModeName | null
  chartCsdRiseTimeMs?: number | null
  /** The burst decay's, on the same footing. */
  chartBurstMaxPeriods?: number | null
  chartBurstPointsPerPeriod?: number | null
  chartBurstResolution?: BurstDecayResolutionName | null
  /** See `FrequencyResponseParameters.correctClockDrift`. Absent reads as on. */
  correctClockDrift?: boolean | null
  /** On a stored result: the ppm it was corrected by. Provenance, never restored into the form. */
  clockDriftPpm?: number | null
  /** The run's warning line as it stood when the result was saved; absent on a clean run and on a type. */
  warning?: string | null
}

/** Stacked curves in oblique projection, or the same surface as a flat colour map. */
/**
 * `Waterfall` is ARTA's Waterfall_F — frequency across the curves, the stack receding in time.
 * `WaterfallPeriods` is its Waterfall_P — time across, the stack receding in frequency. The wire
 * value of the first stays `Waterfall` so that stored measurements keep opening as they were saved.
 */
export type DecayChartMode = 'Waterfall' | 'WaterfallPeriods' | 'Sonogram'

export type DecayPalette = 'Viridis' | 'Jet' | 'Hot' | 'Grey'

/** Which of the things an impulse-response measurement can be read as is on screen. */
export type ImpulseView = 'Impulse' | 'Response' | 'Harmonics' | 'Csd' | 'BurstDecay' | 'Step' | 'EnergyDecay'

export type DecayAxisName = 'Milliseconds' | 'Periods'
export type CsdWindowModeName = 'Apodizing' | 'Hann'
/**
 * The wavelet's bandwidth. The first two names predate the ladder and are what stored measurements
 * carry — they are 2/3 and 1/3 of an octave; `SixthOctave` is the narrowest and is what ARTA calls
 * "prefer frequency resolution".
 */
export type BurstDecayResolutionName = 'PreferTime' | 'PreferFrequency' | 'SixthOctave'

/**
 * One row of a decay surface. `levelDb` starts at `firstValidColumn`, not at column 0 — a burst
 * decay's deep slices run off the end of the record at the low-frequency end, and the alternative
 * to saying so is drawing the zeros the gate left behind as a perfect decay.
 */
export interface DecaySlice {
  /** Milliseconds or periods, per the surface's `sliceAxis`. */
  value: number
  firstValidColumn: number
  levelDb: number[]
}

/**
 * A time-frequency decay surface. 0 dB means different things in the two measurements: a
 * cumulative spectral decay is normalised once for the whole surface (so the front slice keeps the
 * DUT's frequency response), a burst decay per frequency (so it does not).
 */
/**
 * The step response of an impulse — `Tonebench.Dsp.StepResponseResult`. The curve is drawn whole;
 * the readings are taken only inside `readingWindowS`, where the stimulus' own low limit has not yet
 * drooped the step. Each reading is null where the step does not support it, never NaN.
 */
export interface StepResponseJson {
  timeS: number[]
  minValue: number[]
  maxValue: number[]
  sampleRateHz: number
  fullSampleCount: number
  readingWindowS: number
  settledLevel: number | null
  peakLevel: number | null
  peakTimeS: number | null
  riseTimeS: number | null
  overshootPercent: number | null
  settlingTimeS: number | null
  settlingBandPercent: number
}

/** One reverberation-time fit — `Tonebench.Dsp.EnergyDecayFit`. */
export interface EnergyDecayFitJson {
  timeS: number
  linearity: number
  fromS: number
  toS: number
  interceptDb: number
  slopeDbPerS: number
}

/** One band's Schroeder curve and readings — `Tonebench.Dsp.EnergyDecayBand`; centreHz null is broadband. */
export interface EnergyDecayBandJson {
  centreHz: number | null
  timeS: number[]
  levelDb: number[]
  edt: EnergyDecayFitJson | null
  t20: EnergyDecayFitJson | null
  t30: EnergyDecayFitJson | null
  c50Db: number | null
  c80Db: number | null
  d50Percent: number | null
  centreTimeS: number | null
  decayRangeDb: number
  truncationS: number
  /** The shortest decay this octave's filter can measure (B·T > 16); null for broadband. */
  filterLimitS?: number | null
}

export interface EnergyDecayJson {
  sampleRateHz: number
  onsetS: number
  availableS: number
  broadband: EnergyDecayBandJson
  octaves: EnergyDecayBandJson[]
}

export interface DecaySurface {
  sliceAxis: DecayAxisName
  freqHz: number[]
  slices: DecaySlice[]
  /** Below this the surface describes the analysis rather than the DUT. Zero when there is no single such limit. */
  resolutionLimitHz: number
}

/** The cumulative spectral decay's analysis settings — all display, never a reason to re-measure. */
export interface ImpulseCsdRequest {
  fftLength: number
  /** The surface's whole depth in samples; the slices are spread across it. */
  spanSamples: number
  /**
   * The same depth as a time, which the server converts with the measurement's own sample rate and
   * which wins over `spanSamples`. The client cannot do that conversion correctly: it knows only
   * the live runner's rate, which is 0 before anything has run — a stored result opened on a fresh
   * start then asked for one sample and came back flat (reported 2026-10-26) — and one request is
   * sent to every stacked result, which may not share a rate.
   */
  spanMs?: number
  blockCount: number
  windowMode: CsdWindowModeName
  riseTimeMs: number
  lowHz: number
  highHz: number
  displayColumns: number
  startBeforePeakMs: number
}

/** The burst decay's, likewise. */
export interface ImpulseBurstDecayRequest {
  lowHz: number
  highHz: number
  maxPeriods: number
  pointsPerPeriod: number
  resolution: BurstDecayResolutionName
  frequencyColumns: number
}

/** One stored impulse response, as `GET /api/measurements/{id}/impulse` returns it. */
export interface StoredImpulseTrace {
  kind: 'left' | 'gain'
  sampleRateHz: number
  peakIndex: number
  peakVolts: number
  gatePreMs: number
  gatePostMs: number
  gateWindow: string
  resolutionLimitHz: number
  referenceMode: string
  referenceName: string | null
  latencySamples: number | null
  /** Full resolution and unquantized, unlike every curve beside it — a decimated one could not be re-gated. */
  ir: number[]
}

export interface StoredHarmonicCurve {
  order: number
  upperValidHz: number
  fundamentalHz: number[]
  levelDbc: number[]
}

/** A stored impulse response as its display trace; `impulse` is null when the result holds none. */
export interface StoredImpulseTraceResponse {
  impulse: ImpulseTraceJson | null
}

export interface StoredImpulseResult {
  impulses: StoredImpulseTrace[]
  harmonics: StoredHarmonicCurve[]
}

/** One stored curve, as `GET /api/measurements/{id}/response-traces` returns it. */
export interface StoredResponseTrace {
  /** The row's kind as stored (`response_trace.kind`): the response kinds, the crosstalk kinds, or an impedance kind (`z`, `z_open`, `z_short`). */
  kind: 'left' | 'right' | 'gain' | 'xtalk_l2r' | 'xtalk_r2l' | 'z' | 'z_open' | 'z_short' | 'zout' | 'gain_load1' | 'gain_load2'
  startHz: number
  endHz: number
  peakDb: number
  peakHz: number
  oneDb: { lowerHz: number; upperHz: number; lowerClamped: boolean; upperClamped: boolean }
  threeDb: { lowerHz: number; upperHz: number; lowerClamped: boolean; upperClamped: boolean }
  /** Null on a result saved before the reference was recorded — the chart then draws no reference line. */
  referenceDb: number | null
  referenceMode: ResponseReferenceModeName | null
  freqHz: number[]
  magnitudeMinDb: number[]
  magnitudeMaxDb: number[]
  phaseDeg: number[]
  coherence: number[]
  /** Null on a result saved before the delay curves were recorded — the chart then draws none and the panel shows a dash. */
  groupDelayS: number[] | null
  phaseDelayS: number[] | null
}

export interface StoredResponseTracesResponse {
  traces: StoredResponseTrace[]
}

/**
 * One stored point of a stepped-sine response, as `GET /api/measurements/{id}/response-previews`
 * returns it: the tone, and each input's two decimated captures keyed by kind ('fft' / 'scope').
 * A kind a run did not record is simply absent.
 */
export interface StoredResponsePreviewPoint {
  freqHz: number
  byChannel: Record<string, { fft?: SweepPreviewSeries; scope?: SweepPreviewSeries }>
}

export interface StoredResponsePreviewsResponse {
  points: StoredResponsePreviewPoint[]
}

/**
 * What `setSweepOwner` answers: both sweep runners as the switch left them, so the two stores
 * redraw without a second round trip. See ThdSweepRunner.SwitchOwner.
 */
export interface SweepOwnerResponse {
  thd: ThdSweepStatus
  imd: ImdSweepStatus
}

/** What `setSpectrumRetentionOwner` answers — see SpectrumPipeline.SwitchRetentionOwner. */
export interface SpectrumRetentionOwnerResponse {
  /** Whether the measurement now named has a retained capture on the server. */
  hasCapture: boolean
}

export interface DeviceRanges {
  sampleRatesHz: number[]
  inputRangesDbv: number[]
  outputRangesDbv: number[]
  maxChannelCount: number
  /** The lowest frequency this analyzer can excite, in Hz; 0 on one with no floor. See stimulusFloor.ts. */
  minStimulusFrequencyHz: number
  /**
   * The highest sample rate this analyzer can *play* a stimulus at, in Hz, or null on one with no
   * ceiling (a sound card's generator works wherever it captures). 192 kHz on a QA403, where
   * 384 kHz is an input-only rate. See generatorRateCeiling.ts.
   */
  maxGeneratorSampleRateHz: number | null
  /**
   * How far the input card's clock runs from the output card's, in ppm, or null when no chirp
   * measurement on this bench can be corrected for it — see measurements/clockDriftCorrection.ts.
   *
   * The server decides this, from four separate conditions (is the analyzer a sound card at all,
   * has the drift test been run, was it run between the two devices now selected, and is the
   * figure big enough to be worth correcting). Null is the ordinary answer and means the two chirp
   * panels show no correction checkbox.
   */
  clockDriftPpm: number | null
  /**
   * The rate the generating half is pinned to, or 0 where it follows the capture rate. Only ever
   * non-zero on a split; the generator panel needs it to tell "the staged rate is what the generator
   * will be asked for" from "the generator plays its own rate whatever is staged".
   */
  generatorRateOverrideHz: number
  /**
   * Whether the bench runs on two clocks. Distinct from {@link clockDriftPpm} being null, which
   * covers both "one clock, nothing to correct" and "two clocks, never measured" — only the second
   * is worth a line on the chirp panels.
   */
  benchHasTwoClocks: boolean
  /** ISO-8601, for the caption beside that checkbox. Null when there is no figure. */
  clockDriftMeasuredUtc: string | null
  /**
   * The rates this analyzer's *generator* can be driven at, which on every device with one clock is
   * the same list as `sampleRatesHz`. The two differ only on a split, where they are deliberately
   * not intersected — that is what makes a QA403 capturing at 384 kHz against a 192 kHz DAC
   * reachable at all.
   */
  outputSampleRatesHz: number[] | null
  /**
   * The rate the generator is being driven at right now. `periodicWave.ts` reads it, because a
   * square's or triangle's period is a count of the *generator's* frames: a scope trigger computed
   * at the capture rate walks the trace sideways on a bench whose halves differ.
   */
  generatorSampleRateHz: number | null
  /**
   * The rates a *stepped sweep* may choose among on this bench: the ones the analyzer can both
   * capture and play. Null on a build or a bench that does not report them, which every reader
   * takes as "use the built-in ladder" — `adaptiveSampleRateHz`'s own default.
   *
   * Intersected server-side rather than here, from `sampleRatesHz` and `outputSampleRatesHz`,
   * because that intersection is the rule the run is refused against and four panels deriving it
   * themselves is four chances to disagree with the runner.
   */
  sweepSampleRatesHz: number[] | null
  /**
   * The capture rates this bench can also *play* a stimulus at, which is what a frequency **span**
   * names: a span is analysed to Nyquist, and every measurement offering one captures a chirp or a
   * noise sequence it has to play first. Null on a build or a bench that does not report them,
   * which `supportedSpans` takes as "not known" and answers with the whole list.
   *
   * Not simply `sampleRatesHz` ∩ `outputSampleRatesHz`: it also drops anything above the
   * generator's own ceiling — a standalone QA403 with the 384 kHz opt-in declares that rate on
   * *both* ladders and still cannot drive its DAC there — and it short-circuits to the capture
   * ladder where a generator rate is pinned, since then the capture rate never reaches the
   * generator. Derived server-side for that reason; see `DeviceSessionService.StimulusSampleRatesHz`.
   */
  stimulusSampleRatesHz: number[] | null
}

export interface GeneratorTone {
  freqHz: number
  ampDbv: number
  /**
   * The tone's starting phase in radians, mirroring `GeneratorTone.PhaseRad`. Omitted means 0,
   * which is what every stimulus composed of plain tones wants.
   *
   * <p>It is here for the DIM test, whose square is built as its own odd-harmonic series: the
   * generator sums `cos(2*pi*f*t + phi)` and a square is a sum of *sines*, so each harmonic needs
   * -90 degrees. At phase 0 the same amplitudes make a spike train -- an identical spectrum with a
   * 5.69 dB worse crest, i.e. a different stimulus driving the DUT. See `dimTones` in
   * `imd/presets.ts`.</p>
   */
  phaseRad?: number
}

/** Only the block matching `kind` needs to be sent; the server fills the rest from its own defaults. */
/** One block of a generator filter chain. Mirrors `FilterBlockRequest`. */
export interface FilterBlockRequest {
  kind: string
  frequencyHz: number
  q?: number
  gainDb?: number
  order?: number
  bypassed?: boolean
  /** Read by `GraphicEq` and nothing else. */
  equaliser?: { gainsDb: number[]; startHz: number; bandsPerOctave: number }
  /** Read by `Response` and nothing else. */
  response?: { points: { freqHz: number; gainDb: number }[]; taps: number }
  /** Read by `Convolution` and nothing else. The taps never travel in this direction. */
  convolution?: ConvolutionRequest
  /** Read by `Gain` and nothing else: a polarity flip, which a level in dB cannot carry. */
  invert?: boolean
  /** Read by `Delay` and nothing else. Seconds; the endpoint refuses a non-positive one. */
  delaySeconds?: number
}

/**
 * A loaded impulse response's settings. Mirrors `ConvolutionRequest`.
 *
 * <p>The path is a file on the analyzer's machine rather than an upload, for `ArbitrarySettings`'
 * two reasons: the browser cannot read one, and a kernel posted on every reconfigure would be
 * tens of kilobytes per request.</p>
 */
export interface ConvolutionRequest {
  path: string
  channel: 'Left' | 'Right' | 'Mix'
  maxTaps: number
  normalise: boolean
}

/** Which file to read as a kernel, and at what rate. Mirrors `ImpulseKernelRequest`. */
export interface ImpulseKernelRequest {
  path: string
  channel: 'Left' | 'Right' | 'Mix'
  maxTaps: number
  normalise: boolean
  /** The rate the editor is previewing at. Absent, the bench's own is used. */
  sampleRateHz?: number
}

/** The kernel and what reading the file came to. Mirrors `ImpulseKernelResponse`. */
export interface ImpulseKernelResponse {
  /** The path in its STORED form, so the editor holds the same one the measurement will. */
  path: string
  taps: number[]
  sampleRateHz: number
  sourceRateHz: number
  sourceFrames: number
  truncated: boolean
  fadedTaps: number
  normalisationDb: number
  peakTapIndex: number
}

/**
 * One wire of a patch, by index into `blocks`, with −1 for a terminal. Mirrors `FilterEdgeRequest`.
 *
 * <p>−1 as a `from` is the source and as a `to` is the sink, so a wire that is −1 at both ends is
 * the dry path straight across.</p>
 */
export interface FilterEdgeRequest {
  from: number
  to: number
}

/** Where a node sits on the canvas, parallel to `blocks` by index. Mirrors `FilterNodeLayoutRequest`. */
export interface FilterNodeLayoutRequest {
  x: number
  y: number
}

/**
 * A generator filter chain or patch. Mirrors `FilterChainRequest`, whose two forms it carries:
 * `edges` absent is a cascade in `blocks` order, and present — empty included — is a wired patch.
 */
export interface FilterChainRequest {
  blocks?: FilterBlockRequest[]
  bypassed?: boolean
  edges?: FilterEdgeRequest[]
  layout?: FilterNodeLayoutRequest[]
  /** Where the two terminals were dragged to, or absent to derive them. See `FilterChainSpec.SourceAt`. */
  sourceAt?: FilterNodeLayoutRequest | null
  sinkAt?: FilterNodeLayoutRequest | null
  /**
   * Which library entry this patch came from, or absent for one composed here.
   *
   * <p><b>Provenance only</b>: the blocks are what is applied and nothing looks this up, which is
   * what keeps a measurement correct on a bench whose library is empty. Omitted rather than sent as
   * null when there is none, so an unnamed patch is byte-identical on the wire to one from before
   * the library existed.</p>
   */
  name?: string | null
}

export interface GeneratorChannelRequest {
  enabled: boolean
  tones: GeneratorTone[]
  kind?: GeneratorKind
  multitone?: Partial<MultitoneSettings>
  noise?: Partial<WhiteNoiseSettings>
  chirp?: Partial<EchoChirpSettings>
  wave?: Partial<PeriodicWaveSettings>
  burst?: Partial<ToneBurstSettings>
  dc?: Partial<DcLevelSettings>
  arbitrary?: Partial<ArbitrarySettings>
  passthrough?: Partial<PassthroughSettings>
  /**
   * This channel's filter chain, applied to the stimulus before it reaches the DAC. Absent is
   * unfiltered, which is what every screen but the FFT generator panel sends.
   */
  filter?: FilterChainRequest
}

export interface GeneratorRequest {
  left: GeneratorChannelRequest
  right: GeneratorChannelRequest
  /**
   * Hints the sample rate/channel/block-size to stream at if this call needs to bring up a
   * generator-only stream (no acquisition running yet). Omit to leave the current stream state
   * alone. See DeviceSessionService.ConfigureGeneratorAsync.
   */
  sampleRateHz?: number
  channelCount?: number
  blockFrameCount?: number
  /**
   * Snap every tone to the nearest coherent FFT bin before it reaches the DAC. Defaults to true
   * server-side. Off-bin tones leak across neighbouring bins no matter which window is used.
   */
  snapToBin?: boolean
  /**
   * The chain between the ADC and the DAC, per channel — the pass-through position.
   *
   * A pair in one object rather than a field on each channel, unlike `filter`: the two generator
   * chains belong to two stimuli configured independently, while these two are one insert with two
   * channels and are read together. Always sent by the screen that owns it, because an absent field
   * leaves the chain alone and switching the last block off has to *clear* it.
   */
  passthroughFilter?: { left?: FilterChainRequest; right?: FilterChainRequest }
  /**
   * Shortens the DAC queue while a pass-through plays, trading dropout margin for delay. Absent
   * leaves the choice as it was, so a runner's own generator writes carry no opinion about it.
   */
  passthroughLowLatency?: boolean
}

export interface AcquisitionStartRequest {
  sampleRateHz: number
  channelCount: number
  blockFrameCount?: number
  /**
   * The "Single" button: capture the configured averages, then hold (SpectrumPipelineOptions.SingleShot).
   * Rides on the start itself rather than a follow-up call, because the start's own flushes are what
   * arm the capture — a separate arming flush after it zeroed the capture-delay discard the start had
   * just booked. Omitted/false free-runs (Run). Not a saved config value.
   */
  singleShot?: boolean
}

/**
 * Mirrors `Tonebench.Dsp.WindowType`. The Kaiser numbers are ARTA's alpha, i.e. beta = pi*alpha —
 * see the convention note on `Window` server-side before adding or renaming one.
 */
export type WindowType =
  | 'Rectangular'
  | 'Hann'
  | 'Hamming'
  | 'BlackmanHarris'
  | 'FlatTop'
  | 'Kaiser5'
  | 'Kaiser7'
export type AveragingMode = 'Off' | 'Linear' | 'Exponential'

// Mirrors Tonebench.App.Streaming.SpectrumPipelineOptions. Server serializes/accepts WindowType and
// AveragingMode as strings (JsonStringEnumConverter, configured in Program.cs) — same
// representation in both directions, no int<->name mapping needed here.
export interface SpectrumConfig {
  fftSize: number
  window: WindowType
  averaging: AveragingMode
  averageCount: number
  displayColumns: number
  displayLoFreqHz: number
  targetFrameRateHz: number
  harmonicCount: number
  fundamentalMinSearchHz: number
  otherPeaksCount: number
  /** Whether the left/right channel is processed (FFT + meters) and broadcast at all — see SpectrumConfigPanel's L/R checkboxes. */
  processLeft: boolean
  processRight: boolean
  /**
   * Measurement bandwidth THD+N, SNR and the noise floor are integrated over. Not a display
   * setting — those figures are meaningless without it, and it is what keeps a DC-coupled input's
   * offset (bin 0) out of the noise sum. Defaults to the 20 Hz - 20 kHz audio band.
   */
  measurementLoFreqHz: number
  measurementHiFreqHz: number
  /** The two-tone IMD spec in force, or null when no IMD is measured — see IntermodulationConfigRequest. */
  intermodulation?: IntermodulationSpec | null
  /** The noise weighting in effect — see WeightingConfigRequest. */
  weighting: WeightingSpec
  /** Whether the pipeline also sends each scope tail with its fundamental removed — the oscilloscope's Residual view. */
  scopeResidual: boolean
  /**
   * The mains exclusion in force, or null when the hum is left in (which is every standard figure).
   * The frequency half is the bench's own, filled in server-side — the request never carries one.
   */
  mainsExclusion?: { excluded: boolean; frequencyHz: number } | null
}

export type ImdMethodName = 'Smpte' | 'Ccif'

/** Mirrors `FftSpectrumParameters.ImdAnalysisMode`; see `ImdAnalysisMode` in `imd/presets.ts`. */
export type ImdAnalysisModeName = 'Auto' | 'Manual'

import type { WeightingSpec, WeightingStandardName } from '../streaming/protocol'
// The listing's shape belongs with the dialog's own arithmetic, which is where it is read -- see
// issueReport.ts. Re-exported here so a caller needs one import for the request and the response.
import type { IssueReportContents } from '../issueReport'
export type { IssueReportContents }
export type { WeightingSpec, WeightingStandardName }

/**
 * Patch value for SpectrumConfigRequest.weighting: every member is optional and an omitted one
 * keeps the server's current value.
 */
export interface WeightingConfigRequest {
  standard?: WeightingStandardName
  user1?: boolean
  user2?: boolean
}

/** What the Weighting panel shows for a user weighting slot; null when the slot is empty. */
export interface UserWeightingSummary {
  name: string
  sourcePath: string | null
  pointCount: number
  minFreqHz: number
  maxFreqHz: number
  importedUtc: string
}

export interface UserWeightingResponse {
  user1: UserWeightingSummary | null
  user2: UserWeightingSummary | null
}

/** The weighting in effect sampled as a curve (GET /api/acquisition/weighting-curve); empty arrays and `weighted: false` when nothing is selected. */
export interface WeightingCurveResponse {
  weighted: boolean
  freqHz: number[]
  gainDb: number[]
}

/** Mirrors Tonebench.App.Streaming.IntermodulationSpec. */
export interface IntermodulationSpec {
  toneLowHz: number
  toneHighHz: number
  method: ImdMethodName
  maxOrder: number
  maxProductFreqHz: number | null
}

/**
 * Patch value for SpectrumConfigRequest.intermodulation: `enabled: false` clears the spec (the
 * other fields are ignored); omitted altogether leaves the server's spec as it is. A null
 * maxProductFreqHz means "the measurement band's upper edge" — in-band products only.
 */
export interface IntermodulationConfigRequest {
  enabled: boolean
  toneLowHz?: number
  toneHighHz?: number
  method?: ImdMethodName
  maxOrder?: number
  maxProductFreqHz?: number | null
}

export interface SpectrumConfigRequest {
  weighting?: WeightingConfigRequest
  fftSize?: number
  window?: WindowType
  averaging?: AveragingMode
  averageCount?: number
  targetFrameRateHz?: number
  otherPeaksCount?: number
  processLeft?: boolean
  processRight?: boolean
  measurementLoFreqHz?: number
  measurementHiFreqHz?: number
  intermodulation?: IntermodulationConfigRequest
  /** Send the scope tail with its fundamental removed as well — see SpectrumConfig.scopeResidual. Omitted leaves it alone. */
  scopeResidual?: boolean
  /**
   * The analysis filter chains, applied to the capture before the FFT. Omitted leaves them alone;
   * a pair whose two chains are both absent clears them, which is how a chain is switched off.
   */
  analysisFilter?: { left?: FilterChainRequest; right?: FilterChainRequest }
  /**
   * Leave mains hum out of the noise figures. Omitted leaves it alone. Only the switch travels: the
   * frequency is the bench's, read server-side from the configuration database, so one measurement
   * cannot claim a grid this bench is not on.
   */
  excludeMains?: boolean
}

// Projects / measurement-types / measurements — mirrors Tonebench.App/Endpoints/ProjectsEndpoints.cs,
// ProjectSessionEndpoints.cs and MeasurementsEndpoints.cs. A project is one `.tbench` file holding
// several configured measurement-types; saving a measurement snapshots the type's parameters as-run.

export interface Project {
  id: number
  name: string
  /** The project's description. The wire name predates the Project menu. */
  notes: string | null
  createdUtc: string
}

/** What is open, if anything — GET /api/project. Never fails, which is how the app picks welcome vs workspace. */
export interface ProjectSession {
  open: boolean
  path: string | null
  project: Project | null
}

export interface CreateProjectRequest {
  name: string
  notes: string | null
  /** Absolute; `.tbench` is appended when missing. */
  path: string
  /** Replace a project file already at `path` -- only after the user has been asked. */
  overwrite?: boolean
}

export interface SaveProjectAsRequest extends CreateProjectRequest {
  /** Copy the whole file (results included), or a fresh file with the measurement types only. */
  includeResults: boolean
}

/**
 * One saved result in a project file, as the transfer dialogs list it.
 *
 * `approximateBytes` is a whole number of bytes — roughly what this result's stored blobs come to,
 * so the dialog can say how large a transfer is before someone tries to e-mail it. Formatting it is
 * `projects/transferSelection.ts`'s job.
 */
export interface ProjectContentsResult {
  resultId: number
  name: string
  timestampUtc: string
  /** `'simulation'` for an imported one, null for a measured run — the same marker History groups by. */
  source: string | null
  captures: number
  approximateBytes: number
}

export interface ProjectContentsType {
  typeId: number
  kind: string
  name: string
  notes: string | null
  sortOrder: number
  results: ProjectContentsResult[]
}

/**
 * A project file's measurements and saved results. Served for the open project and for a file that
 * is not open, in one shape, so the Export and Import dialogs render through the same component.
 * `path` is always the file the user named, even where the server read it through a copy of itself.
 */
export interface ProjectContents {
  path: string
  projectId: number
  projectName: string
  projectNotes: string | null
  schemaVersion: number
  types: ProjectContentsType[]
}

/** What to do with an incoming measurement whose name the destination already has. */
export type NameClashOutcome = 'Created' | 'Merged' | 'Skipped'

/** One measurement to copy, and which of its saved results to take with it. */
export interface ProjectTransferItem {
  typeId: number
  /** Empty is meaningful: the measurement's settings and none of its runs. */
  resultIds: number[]
  /** Overrides the request's own policy for this measurement alone. */
  onNameClash?: string
}

export interface ProjectExportRequest {
  /** Absolute; `.tbench` is appended when missing. Created if it is not there, appended to if it is. */
  path: string
  /** For a file that has to be created. Ignored when the file is already a project, which keeps its own. */
  projectName: string | null
  projectNotes: string | null
  items: ProjectTransferItem[]
  onNameClash?: string
}

export interface ProjectImportRequest {
  path: string
  items: ProjectTransferItem[]
  onNameClash?: string
}

export interface ProjectTransferType {
  sourceTypeId: number
  sourceName: string
  destinationTypeId: number | null
  /** What it ended up called — different from the source name only when renamed, null when skipped. */
  destinationName: string | null
  outcome: NameClashOutcome
}

export interface ProjectTransfer {
  types: ProjectTransferType[]
  resultsCopied: number
  capturesCopied: number
}

export interface ProjectPropertiesRequest {
  name: string
  notes: string | null
}

/** What a file would be to New, Save As or the recent list's delete -- asked before the question is put to the user. */
export interface ProjectFileTarget {
  /** The path the action would use, with the project extension added where it was missing. */
  path: string
  exists: boolean
  /** A Tonebench project file -- the only kind of file the app replaces or deletes. */
  isProject: boolean
  /** The project that is open now, which neither action may replace. */
  isOpen: boolean
  /** A copy goes into its automatic backups first. */
  keepsBackup: boolean
}

export interface RecentProject {
  path: string
  name: string
  lastOpenedUtc: string
  /** Checked when listed: a file on an unplugged drive is shown as missing, not dropped. */
  exists: boolean
}

export interface StartupConfig {
  showWelcomeOnStartup: boolean
}

/** Configuration ▸ General ▸ Autosave: whether a measurement's settings are saved the moment they change. */
/**
 * Configuration ▸ Acquisition ▸ "Allow 384 kHz sample rate (experimental)". Adds 384 kHz to the
 * analyzer's reported capture rates, which is all the FFT screen's dropdown needs. Input-only: the
 * server refuses a voiced generator at that rate, because the QA403's DAC produces garbage there.
 */
export interface Experimental384kConfig {
  enabled: boolean
}

export interface AutosaveConfig {
  enabled: boolean
}

/**
 * Configuration ▸ General ▸ Detailed logging: whether the log carries every API request and the
 * Debug-level lines, for a fault report. `logsDirectory` is where the file the tester will be asked
 * for lives.
 */
export interface DiagnosticLoggingStatus {
  enabled: boolean
  logsDirectory: string
}

/**
 * Configuration ▸ Diagnostics ▸ Record every acquisition: `StreamRecorder.Describe()`. The switch
 * and the cap are the setting; everything below `recording` is what the recorder is doing now and
 * what the last recording came to, which the panel has no other way of knowing.
 */
export interface StreamRecordingStatus {
  enabled: boolean
  maxFileMegabytes: number
  directory: string
  keptRecordings: number
  recording: boolean
  currentName: string | null
  lastName: string | null
  lastSeconds: number
  lastInputFrames: number
  lastStimulusFrames: number
  lastBytes: number
  lastReachedCap: boolean
  droppedBuffers: number
}

/**
 * Configuration ▸ Diagnostics ▸ Capture suspect records: `DiagnosticsEndpoints.DiagnosticsStatus`.
 * Deliberately *not* persisted server-side — arming resets when the app restarts, because this
 * writes a CSV row per analysed record and a WAV per trigger, and a switch left on for a week is a
 * folder nobody asked for.
 */
/**
 * Whether the oscilloscope shows its capture rate — committed, collected and drawn per second.
 *
 * Off by default: a bench diagnostic rather than a reading every session needs. What it answers is
 * why an intensity-graded persistence picture builds at the speed it does.
 */
export interface CaptureRateConfig {
  enabled: boolean
}

export interface DiagnosticsStatus {
  enabled: boolean
  logMetrics: boolean
  captureRawOnTrigger: boolean
  triggerThresholdDb: number
  directory: string
  recordsObserved: number
  capturesWritten: number
  queueDrops: number
}

/** Configuration ▸ General ▸ Date and time format: an id from `dateTime.ts`; the server keeps the string. */
export interface DateTimeFormatConfig {
  format: string
}

/**
 * The Screenshot dialog's remembered answers (`screenshot.settings`). `title` is null unless
 * `saveText` was on; the ids are `screenshot.ts`'s and the server only checks they are present.
 */
/** One kept screenshot caption and the measurement it was typed for, by name. */
export interface ScreenshotCaptionConfig {
  measurement: string
  title: string
}

export interface ScreenshotSettingsConfig {
  /**
   * The kept captions, one per measurement, most recently used first. A caption is offered again
   * only on the measurement it was typed for, and keeping one per measurement is what stops a
   * screenshot of one costing another its caption.
   */
  captions: ScreenshotCaptionConfig[]
  saveText: boolean
  addDate: boolean
  widthPx: number
  aspectRatio: string
  destination: string
  monochrome: boolean
}

export interface FileBrowseEntry {
  name: string
  path: string
  modifiedUtc: string | null
  sizeBytes: number | null
}

export interface FileBrowseRoot {
  label: string
  path: string
}

/** One directory listing for the in-app file dialog — see FileBrowserService. */
export interface FileBrowseResponse {
  path: string
  parent: string | null
  directories: FileBrowseEntry[]
  files: FileBrowseEntry[]
  roots: FileBrowseRoot[]
  defaultFolder: string
  /** The server's directory separator, so a folder and a file name are joined the way it will read them. */
  separator: string
}

/**
 * The folders the file browser was last in, keyed by what it was being used for. Server-side rather
 * than in browser storage, because it has to survive a relaunch.
 */
export interface LastDirectories {
  directories: Record<string, string>
}

export interface MeasurementType {
  id: number
  projectId: number
  kind: string
  name: string
  notes: string | null
  /** The configured parameters (FFT size, window, band, generator, ...), JSON-encoded. Re-appliable via api.applyMeasurementType. */
  paramsJson: string
  /** The user's own sidebar position, set by dragging — listMeasurementTypes already returns the list in this order. */
  sortOrder: number
  createdUtc: string
  /**
   * Its place in the run list, null when it is not listed. `wiring` is the setup chosen for it
   * (web/src/wiring/setups.ts), or null for the one proposed from its settings. Optional for a
   * server that predates the run list.
   */
  runList?: RunListEntry | null
}

/** Mirrors Tonebench.Data.RunListEntry. */
export interface RunListEntry {
  wiring: string | null
}

/** Mirrors Tonebench.App.Endpoints.MeasurementTypeResultCountResponse. */
export interface MeasurementTypeResultCount {
  count: number
}

/**
 * The trash, as the two levels the view draws. Mirrors Tonebench.App.Endpoints.TrashListingResponse.
 *
 * `totalCount` is what the sidebar's badge shows: the measurements actually in the trash plus every
 * trashed result. A header-only entry (one whose measurement is still there) is not an item.
 */
export interface TrashListing {
  types: TrashTypeEntry[]
  totalCount: number
}

export interface TrashTypeEntry {
  measurementTypeId: number
  name: string
  kind: string
  /** Null when the measurement itself is not in the trash — then this is only a header for its trashed results. */
  deletedUtc: string | null
  /** How many results would come back with this measurement. Not the nested ones: those were deleted separately and stay. */
  restorableResultCount: number
  /** A live measurement has taken this name, so the restore is refused until one of them is renamed. */
  nameTaken: boolean
  results: TrashResultEntry[]
}

export interface TrashResultEntry {
  resultId: number
  name: string
  notes: string | null
  timestampUtc: string
  deletedUtc: string
}

/** What an Empty Trashcan destroyed. Mirrors Tonebench.App.Endpoints.TrashEmptiedResponse. */
export interface TrashEmptied {
  measurementTypes: number
  results: number
}

/** How long the trash keeps things. Mirrors Tonebench.Data.TrashRetentionConfig; 1–3650 days. */
export interface TrashRetentionConfig {
  days: number
}

/** Whether a project is copied when it is opened, and how many copies of each are kept. Mirrors Tonebench.App.Services.ProjectBackupConfig; keep 1–100. */
export interface ProjectBackupConfig {
  enabled: boolean
  keep: number
}

/** One automatic copy of a project file. Mirrors Tonebench.App.Endpoints.ProjectBackupEntryResponse. */
export interface ProjectBackupEntry {
  path: string
  fileName: string
  createdUtc: string
  bytes: number
}

/** One project's copies, newest first. Mirrors Tonebench.App.Endpoints.ProjectBackupSetResponse. */
export interface ProjectBackupSet {
  directory: string
  /** The file these are copies of; empty when the set's own record could not be read. */
  projectPath: string
  projectName: string
  isOpenProject: boolean
  /** False for a project since deleted or moved, whose copies are then all that is left of it. */
  projectExists: boolean
  entries: ProjectBackupEntry[]
}

/** Every project's copies, the open project's first. Mirrors Tonebench.App.Endpoints.ProjectBackupsResponse. */
export interface ProjectBackups {
  rootDirectory: string
  sets: ProjectBackupSet[]
}

/** What a measurement type's stored generator/acquisition config actually is — same shape as DeviceStatus's generatorLeft/Right, so the UI's existing form-sync logic works from either source. */
export interface MeasurementTypeAppliedResponse {
  generatorLeft: GeneratorChannelState
  generatorRight: GeneratorChannelState
  snapToBin: boolean
  sampleRateHz: number
  channelCount: number
  blockFrameCount: number
  inputRangeDbv: number
  outputRangeDbv: number
  autoRangeEnabled: boolean | null
  /** This type's stored metric-picker selection — null for a type saved before the feature existed, or never customized. See useMetricSelection.ts. */
  selectedMetrics?: string[] | null
  /** This type's stored oscilloscope period count — null for a type saved before that feature existed. See useScopeDisplay.ts. */
  scopePeriods?: number | null
  /** This type's stored spectrum-chart axis bounds and line-style toggles — null for a type saved before the feature existed, or never customized. See useChartDisplay.ts. */
  chartYTopDbv?: number | null
  chartYBottomDbv?: number | null
  chartXFromHz?: number | null
  chartXToHz?: number | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartShowMinMax?: boolean | null
  chartShowPeakHold?: boolean | null
  /** Whether the live spectrum line itself is drawn — see ChartDisplayPanel.vue's "FFT data" checkbox. Null means drawn. */
  chartShowFftTrace?: boolean | null
  /** Whether the chart draws each column's mean beside its maximum. Null means off. */
  chartShowMean?: boolean | null
  /** This measurement's own line colours and styles — see charts/lineStyles.ts. Null means none. */
  chartLineStyles?: Record<string, { color?: string | null; dash?: string | null }> | null
  /** Whether the harmonic markers are drawn over the spectrum — see ChartDisplayPanel.vue's "Harmonic markers" checkbox. Null means drawn. */
  chartShowHarmonicMarkers?: boolean | null
  /** How the Harmonics and Other peaks tables are sorted — see measurements/peakSort.ts. Null is each table's natural order. */
  chartHarmonicsSort?: string | null
  chartOtherPeaksSort?: string | null
  chartHarmonicsUnit?: string | null
  /** What those markers are labelled with — see spectrumUnits.ts's HARMONIC_MARKER_UNITS. Null means dBc. */
  chartHarmonicMarkerUnit?: string | null
  /** The Generator panel's Load field, for the power tiles — see useLoadOhms.ts. Null means its 8 Ω default. */
  loadOhms?: number | null
  /** The notes drawn on the chart — see measurements/chartAnnotations.ts. Null means none. */
  chartAnnotations?: ChartAnnotation[] | null
  /** Off (null/false) unless the user opts in — see ChartDisplayPanel.vue's "Autofit when measurement done" checkbox. */
  chartAutofitOnDone?: boolean | null
  /** Which of the FFT screen's secondary panels are drawn — null (a type saved before these existed) means the Oscilloscope and Harmonics shown, the Spectrogram and Other peaks hidden. */
  chartShowSpectrogram?: boolean | null
  chartShowOscilloscope?: boolean | null
  chartShowHarmonics?: boolean | null
  chartShowOtherPeaks?: boolean | null
  /** The Ripple tab, the supply rail's input (0 left, 1 right) and the probe's N for N:1 — null means hidden, right, 10. */
  chartShowRipple?: boolean | null
  chartRippleSupplyChannel?: number | null
  chartRippleDivider?: number | null
  /** The Dynamic range tab and the DUT's full scale in dBV — null means hidden and not set. */
  /** The Meters tab and its settings (levelMeters/settings.ts). */
  chartShowMeters?: boolean | null
  chartMeters?: unknown
  /** The Goniometer tab and its settings (goniometer/settings.ts). */
  chartShowGoniometer?: boolean | null
  chartGoniometer?: unknown
  chartShowDynamicRange?: boolean | null
  chartDynamicRangeFullScaleDbv?: number | null
  /** This type's stored IMD template and analysis choice — null for a type without two-tone IMD. See useGeneratorStimulus.ts. */
  imdPreset?: string | null
  imdMethod?: ImdMethodName | null
  imdMaxOrder?: number | null
  /**
   * Whether the analysis is pinned rather than derived from the stimulus, and under `Manual` the
   * frequencies it is pinned to. Null mode means `Auto`, which is every type saved before this.
   *
   * <p>The pair is here and not merely in `params_json` because under Manual the client cannot
   * re-derive it: left out, the boxes come back empty and the next push clears the very spec the
   * server's own `ApplyAsync` just restored.</p>
   */
  imdAnalysisMode?: ImdAnalysisModeName | null
  imdToneLowHz?: number | null
  imdToneHighHz?: number | null
  imdMaxProductFreqHz?: number | null
  /** The stored weighting (already applied to the pipeline by the server), for the settings panel to show. */
  weighting?: WeightingStandardName | null
  weightingUser1?: boolean | null
  weightingUser2?: boolean | null
  /** The DUT gain under the chart's unit dropdown, and that unit — see useChartDisplay.ts and spectrumUnits.ts. */
  dutGainDb?: number | null
  chartUnit?: string | null
  chartShowWeightingCurve?: boolean | null
  /** Whether the oscilloscope shows the THD residual — live pipeline state like the IMD spec, re-applied on load. */
  scopeResidual?: boolean | null
  /** The unit the generator panel's level boxes are typed in — see generatorLevel.ts. Null means dBV; the tones are always dBV. */
  generatorLevelUnit?: string | null
  /**
   * The generator's filter chains at save time, per channel — the blocks the stimulus was played
   * through. Null means unfiltered, which is what every row saved before this existed means and
   * what every row a runner writes means.
   */
  generatorFilter?: StoredGeneratorFilter | null
  /**
   * The analysis filter chains the capture was measured THROUGH — see
   * `FftSpectrumParameters.AnalysisFilter`. Worth more than the generator's as a record: these
   * change what the stored figures mean.
   */
  analysisFilter?: StoredGeneratorFilter | null
  /**
   * The chains between the input and the output — see `FftSpectrumParameters.PassthroughFilter`.
   *
   * Stored apart from `generatorFilter` because they are two different things in the same request:
   * that one is applied to a stimulus this app synthesized, offline, over one period, and this one
   * runs on live audio block by block. Null means no pass-through was configured.
   */
  passthroughFilter?: StoredGeneratorFilter | null
  /**
   * The filter block kinds this build did not know, which the server left out of the three chains
   * above (`StoredFilterChains`). Absent in the ordinary case. Only the server can say: the client
   * never sees those blocks. Answered by `apply`, never stored.
   */
  droppedFilterKinds?: string[] | null
  /**
   * Whether this measurement leaves mains hum out of its noise figures, and the grid frequency it
   * was stored with. Null means a row saved before this existed, i.e. the hum was left in.
   *
   * Worth as much as `analysisFilter` as a record and for the same reason: a hum-excluded THD+N,
   * SNR, band RMS or noise density is not the standard figure, so a stored result has to say it
   * was read that way. The frequency restores on *this* bench's grid rather than the stored one —
   * only the switch is the measurement's.
   */
  mainsExcluded?: boolean | null
  mainsFrequencyHz?: number | null
  /**
   * The generator panel's level mode, its target and the per-mode memory — see
   * `FftSpectrumParameters.LevelMode`. On this screen the mode is provenance: what the device is
   * playing is always plain dBV, and the mode only says what **Set level** was aiming at.
   */
  levelMode?: SweepLevelMode | null
  levelValue?: number | null
  levelUnit?: SweepLevelUnit | null
  levelByMode?: LevelByModeParams | null
  /** The stimulus level the probe last settled on, what the DUT read back, and which reading that was. */
  settledStimulusLevelDbv?: number | null
  settledMeasuredDbv?: number | null
  settledLevelReading?: string | null
}

/** Mirrors `GeneratorFilterSpec`. */
export interface StoredGeneratorFilter {
  left?: StoredFilterChain | null
  right?: StoredFilterChain | null
}

/** Mirrors `FilterChainSpec`. Its `kind` is the C# enum's spelling (`LowPass`), not the editor's. */
export interface StoredFilterChain {
  blocks: {
    kind: string
    frequencyHz: number
    q: number
    gainDb: number
    order: number
    bypassed: boolean
    /** Read by `GraphicEq` and nothing else. */
    equaliser?: { gainsDb: number[]; startHz: number; bandsPerOctave: number } | null
    /** Read by `Response` and nothing else. */
    response?: { points: { freqHz: number; gainDb: number }[]; taps: number } | null
    /** Read by `Convolution` and nothing else. */
    convolution?: ConvolutionRequest | null
    /** Read by `Gain` and nothing else. Optional, so a hand-edited document still reads. */
    invert?: boolean | null
    /** Read by `Delay` and nothing else. Seconds. */
    delaySeconds?: number | null
  }[]
  bypassed: boolean
  /**
   * Null or absent for a cascade in `blocks` order — which is what every chain stored before the
   * canvas existed says, and what the editor reads as a line. Present, empty included, for a wired
   * patch.
   */
  edges?: FilterEdgeRequest[] | null
  /** Where each node sits, or null to lay it out. */
  layout?: FilterNodeLayoutRequest[] | null
  /**
   * Where the two terminals sit, or null to derive them — outside the blocks' own extent, at
   * their vertical middle, which is what every chain stored before they became draggable says.
   *
   * <p>Looser than what is <i>sent</i> (`FilterNodeLayoutRequest`, where both are required),
   * because this is what comes back: the server's own record has two nullable doubles, and a
   * `params_json` is a file somebody can edit. `fromStoredChain` reads a coordinate that is not a
   * number as "not placed", which is the derived position.</p>
   */
  sourceAt?: { x?: number | null; y?: number | null } | null
  sinkAt?: { x?: number | null; y?: number | null } | null
  /** Which library entry it came from, or absent. Provenance only — nothing re-resolves it. */
  name?: string | null
}

/** One saved patch in the bench's library. Mirrors `NamedFilterChain`. */
export interface NamedFilterChain {
  name: string
  chain: StoredFilterChain
  savedUtc?: string | null
}

/** The bench's whole library, newest saved first. Mirrors `FilterLibraryResponse`. */
export interface FilterLibrary {
  entries: NamedFilterChain[]
  /**
   * Entries this build could not read — a hand edit, or a block kind from a newer build — by name.
   * They stay in the document and every save writes them back; they are named so the list can say
   * they exist rather than look shorter than it is.
   */
  unreadable?: string[]
  /** The document itself would not parse: the list reads empty and every save and delete refuses. */
  documentUnreadable?: boolean
}

/** One row of a microphone calibration file: the microphone's own response there. Mirrors `MicCalPoint`. */
export interface MicCalPoint {
  freqHz: number
  /** The microphone's gain in dB, as the file gives it; the correction applied is its negation. */
  gainDb: number
  /** Degrees, null on a magnitude-only file. */
  phaseDeg?: number | null
}

/** One microphone in the bench's library. Mirrors `MicrophoneEntry`. */
export interface MicrophoneEntry {
  name: string
  points: MicCalPoint[]
  /** Typed by the user. Null until somebody does: a calibration file rarely says it in volts. */
  sensitivityMvPerPa?: number | null
  serial?: string | null
  notes?: string | null
  /** Where it was imported from, as provenance only — nothing reads the file again. */
  sourcePath?: string | null
  importedUtc?: string | null
  /** The file's `Sensitivity … dBFS` line: shown as a hint, never used, being a property of the interface gain it was taken at. */
  fileSensitivityDbfs?: number | null
  /** The file's `Sens Factor =…dB` (a USB microphone's), likewise a hint only. */
  fileSensFactorDb?: number | null
}

/** The switch and which microphone is on each input. Mirrors `MicrophoneInputsConfig`. */
export interface MicrophoneInputs {
  enabled: boolean
  left?: string | null
  right?: string | null
}

/** Every microphone route's answer: the whole library and the assignment. Mirrors `MicrophoneLibraryResponse`. */
export interface MicrophoneLibrary {
  entries: MicrophoneEntry[]
  /** Entries kept in the document but unreadable by this build, by name. */
  unreadableNames: string[]
  /** The library document itself would not parse. */
  unparseable: boolean
  inputs: MicrophoneInputs
  maxEntries: number
}

/**
 * The Acquisition/Generator panels' current staged (possibly not-yet-applied-to-the-device)
 * values — sent along with a save so params_json reflects what's on screen rather than whatever
 * the device last actually ran. Mirrors ProjectsEndpoints.cs's StagedMeasurementConfig.
 */
export interface StagedMeasurementConfig {
  sampleRateHz: number
  channelCount: number
  inputRangeDbv: number
  autoRangeEnabled: boolean | null
  generatorLeft: GeneratorChannelRequest
  generatorRight: GeneratorChannelRequest
  snapToBin?: boolean
  /** The metrics-picker's current selection, staged the same way as any other on-screen setting. */
  selectedMetrics?: string[] | null
  /** The oscilloscope chart's period count, staged the same way as any other on-screen setting. */
  scopePeriods?: number | null
  /** The spectrum chart's axis bounds and line-style toggles, staged the same way as any other on-screen setting. See useChartDisplay.ts. */
  chartYTopDbv?: number | null
  chartYBottomDbv?: number | null
  chartXFromHz?: number | null
  chartXToHz?: number | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartShowMinMax?: boolean | null
  chartShowPeakHold?: boolean | null
  /** Whether the live spectrum line itself is drawn — see ChartDisplayPanel.vue's "FFT data" checkbox. Null means drawn. */
  chartShowFftTrace?: boolean | null
  /** Whether the chart draws each column's mean beside its maximum. Null means off. */
  chartShowMean?: boolean | null
  /** This measurement's own line colours and styles — see charts/lineStyles.ts. Null means none. */
  chartLineStyles?: Record<string, { color?: string | null; dash?: string | null }> | null
  /** Whether the harmonic markers are drawn over the spectrum — see ChartDisplayPanel.vue's "Harmonic markers" checkbox. Null means drawn. */
  chartShowHarmonicMarkers?: boolean | null
  /** How the Harmonics and Other peaks tables are sorted — see measurements/peakSort.ts. Null is each table's natural order. */
  chartHarmonicsSort?: string | null
  chartOtherPeaksSort?: string | null
  chartHarmonicsUnit?: string | null
  /** What those markers are labelled with — see spectrumUnits.ts's HARMONIC_MARKER_UNITS. Null means dBc. */
  chartHarmonicMarkerUnit?: string | null
  /** The Generator panel's Load field, for the power tiles — see useLoadOhms.ts. Null means its 8 Ω default. */
  loadOhms?: number | null
  /** The notes drawn on the chart — see measurements/chartAnnotations.ts. Null means none. */
  chartAnnotations?: ChartAnnotation[] | null
  /** Off (null/false) unless the user opts in — see ChartDisplayPanel.vue's "Autofit when measurement done" checkbox. */
  chartAutofitOnDone?: boolean | null
  /** Which of the FFT screen's secondary panels are drawn — null (a type saved before these existed) means the Oscilloscope and Harmonics shown, the Spectrogram and Other peaks hidden. */
  chartShowSpectrogram?: boolean | null
  chartShowOscilloscope?: boolean | null
  chartShowHarmonics?: boolean | null
  chartShowOtherPeaks?: boolean | null
  /** The Ripple tab, the supply rail's input (0 left, 1 right) and the probe's N for N:1 — null means hidden, right, 10. */
  chartShowRipple?: boolean | null
  chartRippleSupplyChannel?: number | null
  chartRippleDivider?: number | null
  /** The Dynamic range tab and the DUT's full scale in dBV — null means hidden and not set. */
  /** The Meters tab and its settings (levelMeters/settings.ts). */
  chartShowMeters?: boolean | null
  chartMeters?: unknown
  /** The Goniometer tab and its settings (goniometer/settings.ts). */
  chartShowGoniometer?: boolean | null
  chartGoniometer?: unknown
  chartShowDynamicRange?: boolean | null
  chartDynamicRangeFullScaleDbv?: number | null
  /** The generator panel's IMD template and analysis choice — see useGeneratorStimulus.ts. */
  imdPreset?: string | null
  imdMethod?: ImdMethodName | null
  imdMaxOrder?: number | null
  /**
   * Whether the analysis is pinned rather than derived, and under Manual the pair it is pinned to.
   *
   * <p>The server prefers the live pipeline spec for the frequencies — that is what was measured —
   * and falls back to these. Both are needed: the spec is cleared the moment the stimulus stops
   * being two sine tones under Auto, and anything that exists only in the options goes with it.</p>
   */
  imdAnalysisMode?: ImdAnalysisModeName | null
  imdToneLowHz?: number | null
  imdToneHighHz?: number | null
  imdMaxProductFreqHz?: number | null
  /** The DUT gain under the chart's unit dropdown, and that unit — see useChartDisplay.ts and spectrumUnits.ts. */
  dutGainDb?: number | null
  chartUnit?: string | null
  chartShowWeightingCurve?: boolean | null
  /** The unit the generator panel's level boxes are typed in — see generatorLevel.ts. */
  generatorLevelUnit?: string | null
  /**
   * The generator panel's level mode, its target and the per-mode memory — see
   * `FftSpectrumParameters.LevelMode`. On this screen the mode is provenance: what the device is
   * playing is always plain dBV, and the mode only says what **Set level** was aiming at.
   */
  levelMode?: SweepLevelMode | null
  levelValue?: number | null
  levelUnit?: SweepLevelUnit | null
  levelByMode?: LevelByModeParams | null
  /** The stimulus level the probe last settled on, what the DUT read back, and which reading that was. */
  settledStimulusLevelDbv?: number | null
  settledMeasuredDbv?: number | null
  settledLevelReading?: string | null
}

export interface SaveMeasurementTypeRequest {
  kind: string
  name: string
  notes?: string | null
  paramsJson?: string | null
  staged?: StagedMeasurementConfig | null
}

export interface ChannelHeadline {
  thdPercent: number
  thdNPercent: number
  snrDb: number
}

export interface MeasurementSummary {
  resultId: number
  projectName: string
  measurementTypeName: string
  name: string
  notes: string | null
  timestampUtc: string
  sampleRateHz: number
  fftSize: number
  channels: number
  /** Keyed by channel index as a string ("0"/"1") — System.Text.Json's default int-key dictionary shape. */
  channelHeadlines: Record<string, ChannelHeadline>
  /**
   * `null` for a measured run, `'simulation'` for one imported from an LTspice .raw. On the
   * summary so the history list can group by it without a fetch per row.
   */
  source: string | null
  /**
   * How many annotations this result carries, over all of its charts. Here for the same reason
   * `source` is: the history list draws a notes icon per row and dims the ones with nothing to
   * show, which a fetch per row could not pay for. 0 on a result saved before annotations existed.
   */
  annotationCount: number
  /**
   * The suspect bits of every flagged capture or point in the result, OR-ed (sweep/suspect.ts);
   * 0 for a clean result. Absent from a server older than the mark.
   */
  suspect?: number
}

export const SIMULATION_SOURCE = 'simulation'

export interface SimulationTrace {
  index: number
  name: string
  /** `V` or `A`. A branch-current trace is in amps, so the unit travels with it. */
  unit: string
}

export interface SimulationFileInfo {
  path: string
  title: string
  date: string | null
  plotname: string
  flags: string[]
  pointCount: number
  startTimeS: number
  endTimeS: number
  durationS: number
  nativeRateHz: number
  minStepS: number
  medianStepS: number
  maxStepS: number
  largestFftSize: number
  suggestedFftSize: number
  /**
   * What the result's resolution will be, at *any* FFT size — it is 1/duration. Only a longer
   * simulation improves it.
   */
  binWidthHz: number
  traces: SimulationTrace[]
  warnings: string[]
  /**
   * The runs the file holds, always at least one. A `.step`ped transient holds one per step; the
   * figures above describe the *first*, since the steps are the same directive solved at different
   * parameters.
   */
  sweeps: SimulationSweep[]
  /** The longest window an oscilloscope import can store at `nativeRateHz` (the server's frame cap). */
  maxWaveformSeconds: number
}

/** One run inside a `.raw` file. */
export interface SimulationSweep {
  index: number
  pointCount: number
  startTimeS: number
  endTimeS: number
  /** The simulator's own words for this step, from the sibling `.log`; null for a QSpice run, which writes none. */
  label: string | null
}

export interface ImportSimulationRequest {
  path: string
  leftTraceIndex: number
  rightTraceIndex?: number | null
  startTimeS?: number
  levelOffsetDb?: number
  fftSize?: number
  window?: string
  measurementLoFreqHz?: number
  measurementHiFreqHz?: number
  name?: string | null
  notes?: string | null
  periodicRecord?: boolean
  /** Which runs of a `.step`ped file to import, or omitted for all of them. */
  sweepIndices?: number[]
}

/**
 * A transient run imported as an oscilloscope waveform. The trigger fields are what the scope screen
 * shows, so t = 0 lands where the screen's own trigger would put it; each one left out is read from
 * the measurement's stored settings.
 */
export interface ImportWaveformSimulationRequest {
  path: string
  leftTraceIndex: number
  rightTraceIndex?: number | null
  startTimeS?: number
  stopTimeS?: number | null
  levelOffsetDb?: number
  name?: string | null
  notes?: string | null
  sweepIndices?: number[]
  triggerKind?: ScopeTriggerKind
  triggerSource?: ScopeTriggerSource
  triggerSlope?: ScopeTriggerSlope
  triggerLevelV?: number
  triggerHysteresisV?: number
}

export interface ReanalyzeSimulationRequest {
  startTimeS?: number
  levelOffsetDb?: number
  fftSize?: number
  window?: string
  measurementLoFreqHz?: number
  measurementHiFreqHz?: number
  periodicRecord?: boolean
}

export interface ImportedSimulation {
  resultId: number
}

/** How many runs of a multi-run import are done. */
export interface SimulationProgress {
  done: number
  total: number
}

/**
 * An imported sweep, and one sentence naming the runs that were left out — empty when every run
 * became a point. Not an error: the import succeeded, and a sweep that is not the whole file has
 * to be able to say so.
 */
export interface ImportedSweep {
  resultId: number
  note: string
}

/**
 * What an `.ac` sweep holds. A separate shape from `SimulationFileInfo`, not an extension of it:
 * a transient run is described by a duration and a timestep and a sweep by a range and a point
 * density, and neither set means anything to the other.
 */
export interface AcSimulationFileInfo {
  path: string
  title: string
  date: string | null
  plotname: string
  flags: string[]
  pointCount: number
  startFreqHz: number
  endFreqHz: number
  /** How finely the sweep is sampled — `.ac dec 100` gives 100. */
  pointsPerDecade: number
  /** False for an `.ac lin` sweep, which puts almost every point in its top decade. */
  isLogSpaced: boolean
  traces: SimulationTrace[]
  warnings: string[]
  /**
   * The sweeps the file holds, always at least one. A `.step`ped run holds one per step, written
   * end to end, and each is imported as a result of its own — `UNIQUE(capture_id, kind)` holds one
   * curve of each kind per result, and separate results are what makes them independently
   * overlayable anyway.
   */
  sweeps: AcSimulationSweep[]
}

/** One sweep of an `.ac` file. `pointCount`/`startFreqHz`/... on the parent describe the first. */
export interface AcSimulationSweep {
  index: number
  pointCount: number
  startFreqHz: number
  endFreqHz: number
  pointsPerDecade: number
  isLogSpaced: boolean
  /**
   * What the simulator called this step, e.g. `freq=2000`, read from the sibling `.log`. Null when
   * there is nothing to read it from, which is every QSpice run: it prints its `.step` lines to the
   * console and writes no log file.
   */
  label: string | null
}

export interface ImportAcSimulationRequest {
  path: string
  outputTraceIndex: number
  /** The node to divide by, or null to take the output as the transfer function on its own. */
  referenceTraceIndex?: number | null
  levelOffsetDb?: number
  analysisLowHz?: number
  analysisHighHz?: number
  bandwidthReference?: string | null
  bandwidthReferenceLowHz?: number
  bandwidthReferenceHighHz?: number
  name?: string | null
  notes?: string | null
  /** Which sweeps of a stepped file to import, or omitted for all of them. */
  sweepIndices?: number[]
}

/** One result id per sweep imported, in sweep order. One entry for an ordinary run. */
export interface ImportedSimulations {
  resultIds: number[]
}

/**
 * The same `.ac` file read as ohms: one voltage trace over one current trace. Both are required —
 * with a 1 A source the current column is a constant 1, so the "read the voltage as ohms" shortcut
 * is just picking that source's current trace, and no assumption is left to get wrong.
 */
export interface ImportAcImpedanceRequest {
  path: string
  voltageTraceIndex: number
  currentTraceIndex: number
  /**
   * `Auto`, `AsStored` or `Inverted`. Auto is almost always right: a simulator's source current
   * flows into its own + terminal, which puts V/I half a turn round, and a passive one-port cannot
   * present a negative real part across its band — so the data says which sign is meant.
   */
  currentDirection?: string | null
  name?: string | null
  notes?: string | null
  sweepIndices?: number[]
}

/** Omitting the direction leaves the curve facing the way it is. */
export interface ReanalyzeAcImpedanceRequest {
  /** `Auto`, `AsStored` or `Inverted`. */
  currentDirection?: string | null
}

/** Everything optional: null leaves that setting as it was stored. */
export interface ReanalyzeAcSimulationRequest {
  levelOffsetDb?: number
  analysisLowHz?: number
  analysisHighHz?: number
  /** Sent whole or not at all — a mode without its band would leave the band to be guessed. */
  bandwidthReference?: string | null
  bandwidthReferenceLowHz?: number
  bandwidthReferenceHighHz?: number
  rightChannelIsReference?: boolean
}

export interface MeasurementListResponse {
  items: MeasurementSummary[]
}

export interface MeasurementFilter {
  projectId?: number
  /**
   * Named to match the query parameter and the save requests, not shortened. See
   * `measurementsQuery` for why the spelling is load-bearing.
   */
  measurementTypeId?: number
  /** ISO-8601 UTC, e.g. new Date().toISOString(). */
  from?: string
  to?: string
  skip?: number
  take?: number
}

/** One decimated display column of a stored trace — same (freqHz, min, max) shape as the live chart's columns, just JSON instead of the binary wire format. */
export interface MeasurementColumn {
  freqHz: number
  minDbv: number
  maxDbv: number
  /**
   * The column's bins averaged in power and converted back — the level a noise floor in this
   * column really sits at, where `maxDbv` (what the solid trace is drawn from) sits above it, by
   * more the wider the column. Absent on a response from a build that predates it.
   */
  meanDbv?: number
}

export interface MeasurementChannel {
  channel: number
  columns: MeasurementColumn[]
  /** Metric name -> value, e.g. "thd_percent", "snr_db", "h2_hz", "h2_dbc". */
  metrics: Record<string, number>
  /**
   * The stored window's equivalent noise bandwidth — converts this channel's dBV columns to
   * dBV/√Hz with *its own* window, which need not be the live one's. 0 on a row an older server
   * sends (no such server exists, but the field defaults that way).
   */
  enbwHz?: number
}

export interface MeasurementDetail {
  resultId: number
  measurementTypeId: number
  projectName: string
  measurementTypeName: string
  /** The owning type's kind. A 'ThdVsFrequency' result has an empty `channelsData` — its data comes from api.getStoredSweep instead. */
  kind: string
  name: string
  notes: string | null
  timestampUtc: string
  /** The parameters this specific result actually ran with — independent of the type's current (possibly since-edited) params. */
  paramsJson: string
  sampleRateHz: number
  fftSize: number
  channels: number
  inRangeDbv: number | null
  outRangeDbv: number | null
  genJson: string | null
  channelsData: MeasurementChannel[]
  /** `null` for a measured run, `'simulation'` for an imported one. */
  source?: string | null
  /** Non-null when this result carries stored samples, i.e. can be re-analysed. */
  pcmSampleRateHz?: number | null
}

/** What a potentiometer-tracking run measures its attenuation down from — see PotTrackingReferenceMode server-side. */
export type PotTrackingReferenceMode = 'AtStart' | 'Stored' | 'None'

/** A reference kept with the measurement: each channel's level re the generator, dB. */
export interface PotTrackingStoredReference {
  leftGainDb: number
  rightGainDb: number
}

/** POST /api/pot-tracking/start and /capture-reference. Enums as strings. */
export interface PotTrackingStartRequest {
  frequencyHz: number
  levelValue: number
  levelUnit: 'Dbv' | 'Volt' | 'MilliVolt'
  fftSize: number
  sampleRateHz: number
  referenceMode: PotTrackingReferenceMode
  storedReferenceLeftGainDb: number | null
  storedReferenceRightGainDb: number | null
  floorMarginDb: number
  binWidthDb: number
  toleranceDb: number
  toleranceDownToDb: number
}

export interface PotTrackingStarted {
  frequencyHz: number
  sampleRateHz: number
  fftSize: number
  recordSeconds: number
}

/** The valid readings within half a bin of `attenuationDb`: their mean error is the curve, their extremes the band. */
export interface PotTrackingBinJson {
  attenuationDb: number
  meanErrorDb: number
  minErrorDb: number
  maxErrorDb: number
  count: number
}

export interface PotTrackingReferenceReading {
  mode: PotTrackingReferenceMode
  leftDbv: number
  rightDbv: number
  leftGainDb: number
  rightGainDb: number
}

/** The newest record. The attenuations are null where a channel read nothing; a level of digital silence is −400 dBV. */
export interface PotTrackingLiveReading {
  elapsedSeconds: number
  leftDbv: number
  rightDbv: number
  leftAttenuationDb: number | null
  rightAttenuationDb: number | null
  attenuationDb: number | null
  errorDb: number | null
  valid: boolean
}

export interface PotTrackingStatus {
  running: boolean
  phase: ResponsePhaseName
  error: string | null
  warning: string | null
  frequencyHz: number
  sampleRateHz: number
  fftSize: number
  generatorAmpDbv: number
  inputRangeDbv: number | null
  referenceMode: PotTrackingReferenceMode
  reference: PotTrackingReferenceReading | null
  live: PotTrackingLiveReading | null
  bins: PotTrackingBinJson[]
  deepestValidDb: number | null
  pointCount: number
  validCount: number
  invalidCount: number
  discardedRecords: number
  binWidthDb: number
}

/** GET /api/pot-tracking/poll: the stamp to send next time, and the status as of it. */
export interface PotTrackingPollResponse {
  stamp: number
  status: PotTrackingStatus
}

/** GET /api/measurements/{id}/pot-tracking: a stored result's records binned again. */
export interface PotTrackingStoredResult {
  reference: PotTrackingReferenceReading
  floorMarginDb: number
  binWidthDb: number
  toleranceDb: number
  toleranceDownToDb: number
  bins: PotTrackingBinJson[]
  deepestValidDb: number | null
  pointCount: number
  validCount: number
  invalidCount: number
}

/** A potentiometer-tracking type's params_json — PotTrackingParameters server-side, plus the display fields the screen adds. */
export interface PotTrackingParameters {
  frequencyHz: number
  levelValue: number
  levelUnit: string
  fftSize: number
  sampleRateHz: number
  referenceMode: string
  storedReferenceLeftGainDb: number | null
  storedReferenceRightGainDb: number | null
  floorMarginDb: number
  binWidthDb: number
  toleranceDb: number
  toleranceDownToDb: number
  effectiveFrequencyHz?: number | null
  generatorAmpDbv?: number | null
  referenceLeftDbv?: number | null
  referenceRightDbv?: number | null
  inputRangeDbv?: number | null
  discardedRecords?: number | null
  warning?: string | null
}

/** What a monitor run plays while it watches — see MonitorStimulus server-side. */
export type MonitorStimulus = 'Tone' | 'Off'

/** POST /api/monitor/start. Enums as strings. */
export interface MonitorStartRequest {
  stimulus: MonitorStimulus
  frequencyHz: number
  levelValue: number
  levelUnit: string
  generateLeft: boolean
  generateRight: boolean
  intervalS: number
  /** How long the run lasts, s; 0 is until stopped. */
  durationS: number
  fftSize: number
  sampleRateHz: number
  averageCount: number
}

export interface MonitorStarted {
  sampleRateHz: number
  fftSize: number
  intervalS: number
  durationS: number
  readingSeconds: number
}

/** One input's figures at one reading. Absent is null. */
export interface MonitorChannelReading {
  levelDbv: number | null
  frequencyHz: number | null
  thdPercent: number | null
  thdNPercent: number | null
  snrDb: number | null
  h2Dbc: number | null
  h3Dbc: number | null
  noiseDbvPerRootHz: number | null
}

/** One reading of a monitor run. */
export interface MonitorPoint {
  elapsedS: number
  left: MonitorChannelReading | null
  right: MonitorChannelReading | null
  inputRangeDbv: number
  suspect: boolean
}

/** GET /api/monitor/status, and the status a poll carries — with only the readings from `firstPointIndex` on. */
export interface MonitorStatus {
  running: boolean
  phase: ResponsePhaseName
  error: string | null
  warning: string | null
  stimulus: MonitorStimulus
  frequencyHz: number
  sampleRateHz: number
  fftSize: number
  intervalS: number
  durationS: number
  generatorAmpDbv: number
  inputRangeDbv: number | null
  elapsedS: number
  pointCount: number
  firstPointIndex: number
  /** Changes when the readings are replaced rather than added to: readings of another generation are thrown away. */
  generation: number
  points: MonitorPoint[]
  rangeSteps: number
  discardedReadings: number
}

/** GET /api/monitor/poll: the stamp to send next time, and the status as of it. */
export interface MonitorPollResponse {
  stamp: number
  status: MonitorStatus
}

/** GET /api/measurements/{id}/monitor: a stored result's readings. */
export interface MonitorStoredResult {
  stimulus: MonitorStimulus
  intervalS: number
  points: MonitorPoint[]
}

/** A monitor type's params_json — MonitorParameters server-side, plus the display fields the screen adds. */
export interface MonitorParameters {
  stimulus: string
  frequencyHz: number
  levelValue: number
  levelUnit: string
  generateLeft: boolean
  generateRight: boolean
  intervalS: number
  durationS: number
  fftSize: number
  sampleRateHz: number
  averageCount: number
  effectiveFrequencyHz?: number | null
  generatorAmpDbv?: number | null
  inputRangeDbv?: number | null
  elapsedS?: number | null
  rangeSteps?: number | null
  discardedReadings?: number | null
  warning?: string | null
}

/** Which part of an input-noise run is going on, or is being waited for -- see InputNoiseStage server-side. */
export type InputNoiseStage = 'Gain' | 'Noise' | 'Floor'

/** POST /api/input-noise/start. The gain pass is driven at the generator. */
export interface InputNoiseStartRequest {
  startFreqHz: number
  endFreqHz: number
  stepsPerOctave: number
  levelValue: number
  levelUnit: 'Dbv' | 'Volt' | 'MilliVolt'
  measureLeft: boolean
  measureRight: boolean
  fftSize: number
  averageCount: number
  sampleRateHz: number
  adaptiveResolution: boolean
  noiseFftSize: number
  noiseAverageCount: number
  bandLowHz: number
  bandHighHz: number
  excludeMains: boolean
  nominalInputMv: number
  measureAnalyzerFloor: boolean
}

export interface InputNoiseStarted {
  pointCount: number
  frequenciesHz: number[]
  sampleRateHz: number
  estimatedGainSeconds: number
  noiseSeconds: number
}

/** One input's integrated figures -- InputNoiseReadings server-side. Absent is null. */
export interface InputNoiseReadings {
  gainAt1kDb: number | null
  outputNoiseDbv: number | null
  outputNoiseADbv: number | null
  einDbv: number | null
  einADbv: number | null
  einDensityAt1kDbv: number | null
  referredThrough1kDbv: number | null
  referredThrough1kADbv: number | null
  snrDb: number | null
  snrADb: number | null
  noiseResistanceOhms: number | null
  columnsNearFloor: number | null
}

/** One input's curves: gain at the stepped points, densities (dBV/√Hz) on the shared columns. */
export interface InputNoiseChannel {
  gainFreqHz: number[]
  gainDb: (number | null)[]
  outputDbv: (number | null)[]
  inputDbv: (number | null)[]
  /** Empty when the analyzer's floor was not captured. */
  floorDbv: (number | null)[]
  readings: InputNoiseReadings | null
}

export interface InputNoiseCurves {
  columnHz: number[]
  left: InputNoiseChannel | null
  right: InputNoiseChannel | null
}

/** GET /api/input-noise/status, and the status a poll carries. */
export interface InputNoiseStatus {
  running: boolean
  phase: ResponsePhaseName
  stage: InputNoiseStage
  error: string | null
  warning: string | null
  pointsMeasured: number
  pointCount: number
  sampleRateHz: number
  generatorAmpDbv: number
  inputRangeDbv: number | null
  noiseInputRangeDbv: number | null
  bandLowHz: number
  bandHighHz: number
  nominalInputMv: number
  mainsFrequencyHz: number | null
  floorMeasured: boolean
  generation: number
  curves: InputNoiseCurves | null
}

export interface InputNoisePollResponse {
  stamp: number
  status: InputNoiseStatus
}

/** GET /api/measurements/{id}/input-noise: a stored result's curves with their readings. */
export interface InputNoiseStoredResult {
  bandLowHz: number
  bandHighHz: number
  nominalInputMv: number
  floorMeasured: boolean
  curves: InputNoiseCurves
  /** The run's warning line as it was saved, or null. */
  warning?: string | null
}

/** An input-noise type's params_json -- InputNoiseParameters server-side, plus the display fields the screen adds. */
export interface InputNoiseParameters extends InputNoiseStartRequest {
  effectiveSampleRateHz?: number | null
  generatorAmpDbv?: number | null
  noiseInputRangeDbv?: number | null
  mainsFrequencyHz?: number | null
  floorMeasured?: boolean | null
  leftReadings?: InputNoiseReadings | null
  rightReadings?: InputNoiseReadings | null
  warning?: string | null
}

/** Which pass of a CMRR run is going on, or is being waited for -- see CmrrStage server-side. */
export type CmrrStage = 'Differential' | 'CommonMode'

/** POST /api/cmrr/start. Both passes are driven at the generator. */
export interface CmrrStartRequest {
  startFreqHz: number
  endFreqHz: number
  stepsPerOctave: number
  differentialLevelValue: number
  differentialLevelUnit: 'Dbv' | 'Volt' | 'MilliVolt'
  commonModeLevelValue: number
  commonModeLevelUnit: 'Dbv' | 'Volt' | 'MilliVolt'
  measureLeft: boolean
  measureRight: boolean
  fftSize: number
  averageCount: number
  sampleRateHz: number
  adaptiveResolution: boolean
}

export interface CmrrStarted {
  pointCount: number
  frequenciesHz: number[]
  sampleRateHz: number
  estimatedSecondsPerPass: number
}

/**
 * One input's curves against the run's frequencies: the two gains (null where not measured) and
 * whether each common-mode reading sat within 10 dB of its own floor -- a lower bound on the CMRR.
 */
export interface CmrrChannel {
  differentialGainDb: (number | null)[]
  commonModeGainDb: (number | null)[]
  floored: boolean[]
}

export interface CmrrCurves {
  freqHz: number[]
  left: CmrrChannel | null
  right: CmrrChannel | null
}

/** GET /api/cmrr/status, and the status a poll carries. */
export interface CmrrStatus {
  running: boolean
  phase: ResponsePhaseName
  stage: CmrrStage
  error: string | null
  warning: string | null
  pointsMeasured: number
  pointCount: number
  sampleRateHz: number
  differentialGeneratorDbv: number
  commonModeGeneratorDbv: number
  /** The voltage on the tied hot and cold: the level played, 6.02 dB less with a balanced output. */
  commonModeDriveDbv: number
  outputBalanced: boolean
  differentialInputRangeDbv: number | null
  commonModeInputRangeDbv: number | null
  generation: number
  curves: CmrrCurves | null
}

export interface CmrrPollResponse {
  stamp: number
  status: CmrrStatus
}

/** GET /api/measurements/{id}/cmrr: a stored result's curves and what its common-mode pass was driven at. */
export interface CmrrStoredResult {
  differentialGeneratorDbv: number
  commonModeDriveDbv: number
  outputBalanced: boolean
  curves: CmrrCurves
  /** The run's warning line as it was saved, or null. */
  warning?: string | null
}

/** A CMRR type's params_json -- CmrrParameters server-side, plus the display fields the screen adds. */
export interface CmrrParameters extends CmrrStartRequest {
  effectiveSampleRateHz?: number | null
  differentialGeneratorDbv?: number | null
  commonModeGeneratorDbv?: number | null
  commonModeDriveDbv?: number | null
  differentialInputRangeDbv?: number | null
  commonModeInputRangeDbv?: number | null
  outputBalanced?: boolean | null
  warning?: string | null
}

/** Where a wow and flutter run's tone comes from: a test record or tape, the generator's tone (a three-head deck), or a .wav the generator plays on a loop. */
export type WowFlutterSource = 'Record' | 'PlayTone' | 'PlayFile'

/** POST /api/wow-flutter/start. A duration of 0 runs until Stop, at most ten minutes. */
export interface WowFlutterStartRequest {
  carrierHz: number
  source: WowFlutterSource
  levelValue: number
  levelUnit: 'Dbv' | 'Volt' | 'MilliVolt'
  readLeft: boolean
  readRight: boolean
  durationS: number
  sampleRateHz: number
  /** The .wav the generator plays under PlayFile, a path on the analyzer's machine; null otherwise. */
  filePath?: string | null
}

export interface WowFlutterStarted {
  sampleRateHz: number
  /** The carrier the run reads against -- a played tone's is its bin-snapped frequency. */
  carrierHz: number
  durationS: number
}

/** WowFlutterReadings server-side: every figure in % of the mean frequency, the speed error of the nominal carrier. */
export interface WowFlutterReadings {
  meanFrequencyHz: number | null
  speedErrorPercent: number | null
  driftPercent: number | null
  weighted2SigmaPercent: number | null
  weightedRmsPercent: number | null
  weightedPeakPercent: number | null
  unweightedPeakPercent: number | null
  unweightedRmsPercent: number | null
  wowRmsPercent: number | null
  flutterRmsPercent: number | null
  analysedSeconds: number
  invalidSeconds: number
  dropouts: number
}

/** One line of the flutter spectrum. */
export interface WowFlutterLine {
  frequencyHz: number
  percent: number
}

/** One input's analysis: readings, the deviation against time as min / max columns, and the flutter spectrum. */
export interface WowFlutterChannel {
  readings: WowFlutterReadings
  carrierLevelDbv: number | null
  timeS: number[]
  unweightedMin: (number | null)[]
  unweightedMax: (number | null)[]
  weightedMin: (number | null)[]
  weightedMax: (number | null)[]
  spectrumHz: number[]
  spectrumPercent: number[]
  peaks: WowFlutterLine[]
  spectrumResolutionHz: number
}

/** GET /api/wow-flutter/status, and the status a poll carries. */
export interface WowFlutterStatus {
  running: boolean
  phase: ResponsePhaseName
  error: string | null
  warning: string | null
  source: WowFlutterSource
  carrierHz: number
  sampleRateHz: number
  durationS: number
  elapsedS: number
  inputRangeDbv: number | null
  generatorAmpDbv: number
  generation: number
  left: WowFlutterChannel | null
  right: WowFlutterChannel | null
}

export interface WowFlutterPollResponse {
  stamp: number
  status: WowFlutterStatus
}

/** GET /api/measurements/{id}/wow-flutter: a stored result, re-analysed from its stored deviation signal. */
export interface WowFlutterStoredResult {
  carrierHz: number
  source: WowFlutterSource
  durationS: number
  left: WowFlutterChannel | null
  right: WowFlutterChannel | null
  warning?: string | null
}

/** A wow and flutter type's params_json -- WowFlutterParameters server-side, plus the display fields the screen adds. */
export interface WowFlutterParameters extends WowFlutterStartRequest {
  deviationRateHz?: number | null
  channels?: string[] | null
  leftCarrierLevelDbv?: number | null
  rightCarrierLevelDbv?: number | null
  inputRangeDbv?: number | null
  generatorDbv?: number | null
  warning?: string | null
}

/**
 * What every runner-backed save takes -- the sweeps, the two frequency responses, crosstalk, output
 * impedance, impedance and the impulse response.
 *
 * <p>One shape for all eight rather than an inline type each, which is what they were: a field
 * added to one copy and missed on the other seven is a silent default rather than an error, and
 * that is exactly how annotations came to be stored by the FFT save alone for a day. The FFT has
 * its own request (SaveMeasurementRequest) because it carries no runner and saves the pipeline's
 * retained spectrum instead.</p>
 */
export interface SaveRunRequest {
  measurementTypeId: number
  name: string
  notes: string | null
  /**
   * The notes on this measurement's charts, which the result keeps as its own frozen copy.
   * Omitted stores none -- it does not fall back to the measurement type's.
   */
  chartAnnotations?: readonly ChartAnnotation[]
}

export interface SaveMeasurementRequest {
  measurementTypeId: number
  name: string
  notes?: string | null
  /**
   * The chart's annotations at the moment of the save, which the result keeps as its own copy. Sent
   * with the save rather than left to be read back off the measurement type, because a user
   * annotates a trace in order to save it and the type's stored copy would routinely be one edit
   * stale. Omitted means none were sent, and the result then takes the type's.
   */
  chartAnnotations?: ChartAnnotation[] | null
}

export interface UpdateMeasurementRequest {
  name: string
  notes?: string | null
  /**
   * This result's own annotations. **Omitted (or null) means leave them alone** and an empty array
   * means cleared — the dialog saves a name and notes for every kind, and a request that does not
   * carry this field must not wipe what the result was saved with. Accepted on every kind.
   *
   * <p>To change <i>only</i> the annotations, use `setMeasurementAnnotations`: this request's `name`
   * is required, so sending it to carry a label edit would rewrite the name and notes too.</p>
   */
  chartAnnotations?: ChartAnnotation[] | null
}

/**
 * Mirrors Tonebench.App.Endpoints.AppIdentity — what a second instance of the app reads off port 8399
 * to decide whether the listener there is us. `version` is this build's informational version, read
 * from the assembly, so it is available with no network and whatever the update check is set to.
 */
export interface AppIdentity {
  product: string
  pid: number
  version: string
}

/** Mirrors Tonebench.App.Services.UpdateCheckResult. latestVersion/latestUrl are null when the check failed or found nothing newer. */
export interface UpdateStatus {
  currentVersion: string
  latestVersion: string | null
  latestUrl: string | null
  updateAvailable: boolean
}

/**
 * A non-2xx response.
 *
 * <p>`message` is <b>the server's own sentence and nothing else</b> — every endpoint here that
 * refuses something writes one for the person at the bench ("A measurement type named 'Frequency
 * response' already exists in this project."), and an error banner is where a person reads it.
 * Until 2026-10-11 it was prefixed with the method, the path and the status
 * (`POST /api/projects/1/measurement-types failed: 409 …`), which put a line of plumbing in front
 * of every refusal and made each one read as a fault in the app rather than an answer to what was
 * asked (Joost). Two panels had already grown their own regex to strip it back off.</p>
 *
 * <p>`body` is that same text unprocessed, kept for the places that must quote the server verbatim
 * or not at all — see issueReport.ts's `serverReason`. `request` is the method and path, which no
 * longer reach the screen; it is there so a log or a bug report can still say which call failed.</p>
 */
export class ApiError extends Error {
  readonly status: number
  readonly body: string
  /** `POST /api/projects/1/measurement-types` — for diagnostics, never for a banner. */
  readonly request: string

  constructor(status: number, body: string, request: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
    this.request = request
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })

  if (!response.ok) {
    const body = await response.text()
    throw new ApiError(
      response.status,
      body,
      `${init?.method ?? 'GET'} /api${path}`,
      apiErrorMessage(response.status, body),
    )
  }

  // Every endpoint until now always returned a full JSON body. The project/measurement CRUD
  // endpoints introduced 204 No Content (delete) and empty 200 (update) responses, so `.json()`
  // unconditionally would throw "Unexpected end of JSON input" on those — read as text first and
  // only parse when there's something to parse.
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}

function toQuery(params: Record<string, string | number | undefined>): string {
  const entries = Object.entries(params).filter((entry): entry is [string, string | number] => entry[1] !== undefined)
  if (entries.length === 0) return ''
  return '?' + entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')
}

/**
 * The path `listMeasurements` fetches, including its filter query.
 *
 * Exported and pure so the parameter <em>names</em> can be pinned by a test, which they need to be:
 * the server binds them by name and silently ignores one it does not recognise, so a misspelling
 * here does not fail — it returns the whole unfiltered list. A caller that trusts the filter and
 * acts on every row then does so believing it was scoped to one measurement type.
 */
export function measurementsQuery(filter: MeasurementFilter = {}): string {
  return `/measurements${toQuery({
    projectId: filter.projectId,
    measurementTypeId: filter.measurementTypeId,
    from: filter.from,
    to: filter.to,
    skip: filter.skip,
    take: filter.take,
  })}`
}

// ---------------------------------------------------------------------------
// THD vs frequency sweep
// ---------------------------------------------------------------------------

/** Mirrors Tonebench.App.Services.ThdSweepLevelMode. */
export type SweepLevelMode = 'GeneratorVoltage' | 'OutputVoltage' | 'OutputPower'

/**
 * Mirrors Tonebench.App.Services.ThdSweepLevelUnit. The two power units are only valid with the
 * OutputPower mode and the three voltage units only with the other two; the server rejects every
 * other pairing rather than guessing, and `levelUnitsFor` (measurements/levelMode.ts) is what keeps
 * a panel from offering one.
 */
export type SweepLevelUnit = 'Dbv' | 'Volt' | 'MilliVolt' | 'Watt' | 'MilliWatt'

/**
 * Mirrors Tonebench.Data.PerModeLevels: the level each `levelMode` was last configured with, so
 * switching mode in a settings panel brings back that mode's own figure instead of reading the
 * previous one's number in the new unit. `levelValue`/`levelUnit` remain the active pair — what a
 * run used — and this is the memory of the other two. See measurements/levelMode.ts.
 */
export interface LevelByModeParams {
  generatorValue: number
  generatorUnit: SweepLevelUnit
  outputVoltageValue: number
  outputVoltageUnit: SweepLevelUnit
  outputPowerValue: number
  outputPowerUnit: SweepLevelUnit
}

/**
 * Mirrors Tonebench.Data.PerModeLevelRanges: the ends each output-referred mode of a level sweep
 * was last set to. The generator mode needs no slot -- its ends are the record's own generator
 * pair. See sweep/levelRange.ts.
 */
export interface LevelRangeByModeParams {
  outputVoltageStart: number
  outputVoltageEnd: number
  outputVoltageUnit: SweepLevelUnit
  outputPowerStart: number
  outputPowerEnd: number
  outputPowerUnit: SweepLevelUnit
  /**
   * Each mode's own floor for the stop threshold, in that mode's ladder quantity (generator volts,
   * or the output mode's unit); null or absent for none. Kept per mode because a floor typed in
   * volts and read back in watts is the bug the per-mode memory exists to prevent.
   */
  generatorStopFrom?: number | null
  outputVoltageStopFrom?: number | null
  outputPowerStopFrom?: number | null
}

/**
 * Where a level sweep's ladder ends are given, on its start request: at the generator (absent, or
 * 'GeneratorVoltage') or at the DUT's output, `startLevelValue`..`endLevelValue` in `levelUnit`.
 * Mirrors the trailing fields of ThdAmplitudeSweepStartRequest / ImdSweepStartRequest server-side.
 */
export interface OutputLevelRangeRequest {
  levelMode?: SweepLevelMode
  levelUnit?: SweepLevelUnit
  startLevelValue?: number
  endLevelValue?: number
  /** The stop threshold is tested only from this ladder level up, in the ladder's own quantity. Absent or null: every point. */
  stopFromLevel?: number | null
  /** Seconds of silence before each point after the first, so the DUT and its load cool. */
  restSeconds?: number
}

/** The same, as a level sweep's `params_json` stores it -- null or absent on a row written before 2026-12-04. */
export interface StoredOutputLevelRange {
  levelMode?: SweepLevelMode | null
  levelUnit?: SweepLevelUnit | null
  startLevelValue?: number | null
  endLevelValue?: number | null
  levelRangeByMode?: LevelRangeByModeParams | null
  /** The level the stop threshold was tested from; null when every point was, or on an older row. */
  stopFromLevel?: number | null
  /** Seconds of silence before each point after the first; null on a row written before 2026-12-04. */
  restSeconds?: number | null
}

/**
 * Mirrors Tonebench.App.Services.ThdMethod: what each harmonic is divided by. Conventional is the
 * fundamental at the stimulus frequency; FrequencyNormalized is the fundamental the same sweep
 * measured at the harmonic's own frequency n·f, which removes the DUT's frequency response from
 * the reading. Frequency axis only.
 */
export type ThdMethodName = 'Conventional' | 'FrequencyNormalized'

/** Mirrors Tonebench.App.Services.ThdSweepPhase. */
export type SweepPhaseName =
  | 'Idle'
  | 'DeterminingLevel'
  | 'DeterminingRange'
  | 'NoiseFloor'
  | 'Sweeping'
  | 'Finished'
  | 'Cancelled'
  | 'Failed'
  | 'Resting'

export interface ThdSweepStartRequest {
  startFreqHz: number
  endFreqHz: number
  stepsPerOctave: number
  levelMode: SweepLevelMode
  levelValue: number
  levelUnit: SweepLevelUnit
  loadOhms: number
  processLeft: boolean
  processRight: boolean
  fftSize: number
  window: WindowType
  averageCount: number
  sampleRateHz: number
  measureNoiseFloor: boolean
  /**
   * Size the FFT per point and pick the sample rate from the sweep's own range, instead of holding
   * both fixed across every point — see ThdSweepRequest.AdaptiveResolution server-side. When on,
   * `fftSize` and `sampleRateHz` above are ignored.
   */
  adaptiveResolution: boolean
  /**
   * How the harmonics are referenced. Under FrequencyNormalized the sweep keeps stepping the
   * fundamental past `endFreqHz` (to 5x it, or Nyquist) so every harmonic has a fundamental to be
   * divided by; those extra points come back like any other.
   */
  thdMethod: ThdMethodName
  /**
   * The band this sweep's noise figures are read over: the noise-floor trace (the one the chart
   * draws) and the THD+N and SNR recorded on each point. It does *not* bound the harmonics — the
   * runner measures those to Nyquist, see ThdSweepRequest.MeasurementLoFreqHz. The sweep's own
   * setting (see BandwidthField.vue); a sweep inherited the live FFT band until 2026-10-14.
   */
  measurementLoFreqHz: number
  measurementHiFreqHz: number
}

/**
 * Mirrors Tonebench.Data.ThdVsFrequencyParameters — what a ThdVsFrequency measurement type stores in
 * `params_json`, and what a saved sweep result records as its as-run settings. Identical to
 * ThdSweepStartRequest plus `generatorAmpDbv`, but deliberately its own type: the request is what
 * the client asks for, this is what was configured or actually run.
 */
export interface ThdVsFrequencyParameters extends ThdSweepStartRequest {
  /** The generator amplitude a run actually used — probed for the output-referred level modes, so only known after the fact. 0 on a configured type that has not been run. */
  generatorAmpDbv: number
  /** The sweep chart's axis bounds, per-trace visibility and line-style toggles — null for a type saved before the feature existed, or never customized. See SweepDisplayPanel.vue. */
  chartUnit?: 'percent' | 'db' | 'sinad' | 'linearity' | null
  chartShowNoiseFloor?: boolean | null
  chartShowMagnitude?: boolean | null
  chartShowThd?: boolean | null
  chartShowD2?: boolean | null
  chartShowD3?: boolean | null
  chartShowD4?: boolean | null
  chartShowD5?: boolean | null
  chartShowD6Plus?: boolean | null
  /** The band-integrated traces: THD+N, and SNR drawn as the noise it measures. Null on a type saved before they existed, read as off. */
  chartShowThdN?: boolean | null
  chartShowSnr?: boolean | null
  chartShowLeft?: boolean | null
  chartShowRight?: boolean | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartYMaxPercent?: number | null
  chartYMinPercent?: number | null
  chartXFromHz?: number | null
  chartXToHz?: number | null
  chartYTopDb?: number | null
  chartYBottomDb?: number | null
  /** The SINAD axis' own window, in dB -- see sweep/display.ts. Absent on a type saved before it existed. */
  chartSinadTopDb?: number | null
  chartSinadBottomDb?: number | null
  /**
   * The Sweep panel's "Further levels", each a pass of its own -- see sweep/levelList.ts -- in the
   * mode and unit they were typed in. Restored only where those still match the level's own.
   */
  furtherLevels?: number[] | null
  furtherLevelsMode?: SweepLevelMode | null
  furtherLevelsUnit?: SweepLevelUnit | null
  /** Off unless the user opts in — see SweepDisplayPanel.vue's "Autofit when measurement done" checkbox. */
  chartAutofitOnDone?: boolean | null
  /**
   * The rail previews' two **Fit all** toggles — the spectrum's level axis and the oscilloscope's
   * volts axis held to one window covering every point of every sweep on the chart. Display state
   * like the fields above; null on a type saved before they existed, read as off.
   */
  chartFitPreviewSpectrum?: boolean | null
  chartFitPreviewScope?: boolean | null
  /**
   * What each level mode was last set to — see `LevelByModeParams`. Null on a result (a run has one
   * level) and on a type stored before this existed, where the panel seeds the selected mode from
   * `levelValue`/`levelUnit` and leaves the other two at their defaults.
   */
  levelByMode?: LevelByModeParams | null
}

/**
 * Mirrors Tonebench.App.Endpoints.ThdAmplitudeSweepStartRequest. Much smaller than its frequency
 * counterpart because most of that request has no meaning on this axis: the level *is* the swept
 * variable, so there is no level mode and no adaptive resolution, and the window / FFT size /
 * sample rate are fixed server-side.
 */
export interface ThdAmplitudeSweepStartRequest extends OutputLevelRangeRequest {
  /** The one frequency every point is measured at. */
  fixedFreqHz: number
  /** Generator amplitude, in volts RMS. At least 0.001 V. */
  startAmplitudeVolt: number
  /** Generator amplitude, in volts RMS. At most 7.9 V — the ceiling of the widest output range. */
  endAmplitudeVolt: number
  stepsPerOctave: number
  loadOhms: number
  processLeft: boolean
  processRight: boolean
  averageCount: number
  /** Capture one generator-off record before the sweep, for the residual the distortion traces sit above. */
  measureNoiseFloor: boolean
  /** End the sweep once a channel's THD exceeds this many percent; the crossing point is kept. Null or absent means sweep to the end. */
  stopThdPercent?: number | null
  /**
   * The band this sweep's noise figures are read over: the noise-floor trace (the one the chart
   * draws) and the THD+N and SNR recorded on each point. It does *not* bound the harmonics — the
   * runner measures those to Nyquist, see ThdSweepRequest.MeasurementLoFreqHz. The sweep's own
   * setting (see BandwidthField.vue); a sweep inherited the live FFT band until 2026-10-14.
   */
  measurementLoFreqHz: number
  measurementHiFreqHz: number
}

/**
 * Mirrors Tonebench.Data.ThdVsAmplitudeParameters — what a ThdVsAmplitude measurement type stores in
 * `params_json`. Its own type rather than an extension of the request for the same reason the
 * frequency sweep's is: the request is what the client asks for, this is what was configured, and
 * this one also carries the chart's display state.
 */
export interface ThdVsAmplitudeParameters extends StoredOutputLevelRange {
  fixedFreqHz: number
  startAmplitudeVolt: number
  endAmplitudeVolt: number
  stepsPerOctave: number
  loadOhms: number
  processLeft: boolean
  processRight: boolean
  fftSize: number
  window: WindowType
  averageCount: number
  sampleRateHz: number
  measureNoiseFloor: boolean
  /** The band the run's noise figures were integrated over. Null on a result saved before the band was one of a sweep's own settings. */
  measurementLoFreqHz?: number | null
  measurementHiFreqHz?: number | null
  /** Which quantity the x axis plots. Absent on a type saved before the field existed. */
  chartXAxis?: SweepXAxisName | null
  chartUnit?: 'percent' | 'db' | 'sinad' | 'linearity' | null
  chartShowNoiseFloor?: boolean | null
  chartShowMagnitude?: boolean | null
  chartShowThd?: boolean | null
  chartShowD2?: boolean | null
  chartShowD3?: boolean | null
  chartShowD4?: boolean | null
  chartShowD5?: boolean | null
  chartShowD6Plus?: boolean | null
  /** The band-integrated traces: THD+N, and SNR drawn as the noise it measures. Null on a type saved before they existed, read as off. */
  chartShowThdN?: boolean | null
  chartShowSnr?: boolean | null
  chartShowLeft?: boolean | null
  chartShowRight?: boolean | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartYMaxPercent?: number | null
  chartYMinPercent?: number | null
  /** X bounds in the selected axis' own unit — volts or watts. */
  chartXFrom?: number | null
  chartXTo?: number | null
  chartYTopDb?: number | null
  chartYBottomDb?: number | null
  /** The SINAD axis' own window, in dB -- see sweep/display.ts. Absent on a type saved before it existed. */
  chartSinadTopDb?: number | null
  chartSinadBottomDb?: number | null
  /** Off unless the user opts in — see SweepDisplayPanel.vue's "Autofit when measurement done" checkbox. */
  chartAutofitOnDone?: boolean | null
  /** End the sweep once a channel's THD exceeds this many percent. Absent or null on a type saved without it, meaning sweep to the end. */
  stopThdPercent?: number | null
  /** The rail previews' Fit all toggles — see ThdVsFrequencyParameters.chartFitPreviewSpectrum. */
  chartFitPreviewSpectrum?: boolean | null
  chartFitPreviewScope?: boolean | null
  /** The maximum-output reading's threshold and whether the chart marks it -- sweep/maxOutput.ts. Absent: 1 % THD+N, shown. */
  chartMaxOutputCriterion?: 'thdn' | 'thd' | null
  chartMaxOutputPercent?: number | null
  chartShowMaxOutput?: boolean | null
  /** The gain-linearity axis' window, in dB of deviation -- sweep/display.ts. */
  chartLinearityTopDb?: number | null
  chartLinearityBottomDb?: number | null
}

/** The three x-axis choices a THD-vs-amplitude chart offers. Mirrors the old app's E_X_AxisType. */
export type SweepXAxisName = 'outputVolt' | 'outputWatt' | 'inputVolt'

export interface ThdSweepStarted {
  pointCount: number
  /** The coherent frequencies the sweep will actually step through, ascending. One repeated value on the amplitude axis. */
  frequenciesHz: number[]
  /** The generator levels an amplitude sweep will step through, in volts, ascending. Empty on the frequency axis. */
  amplitudesVolt: number[]
}

/** One decimated (x, min, max) trace — mirrors the streaming protocol's SweepPreviewSeries and Tonebench.Data.StoredPreviewSeries. */
export interface SweepPreviewSeries {
  /** Frequency (Hz) for an FFT preview, elapsed time (s) for a scope preview. */
  x: number[]
  min: number[]
  max: number[]
}

/**
 * The least the two small preview charts need of a point: which input it was captured on, the tone
 * that was playing, and the two decimated captures.
 *
 * <p>A structural type rather than a base interface, because two unrelated measurements produce it:
 * a sweep point (<see cref="ThdSweepPoint"/> and the IMD sweep's) and a stepped-sine response point
 * (useFrequencyResponse's ResponsePreviewPoint). Both satisfy it as they stand, which is what lets
 * SweepFftPreviewChart/SweepScopePreviewChart and `nearestSweepPoint` serve both screens with no
 * conversion in between.</p>
 */
export interface PreviewPoint {
  channel: number
  freqHz: number
  previewFft: SweepPreviewSeries | null
  previewScope: SweepPreviewSeries | null
}

export interface ThdSweepPoint {
  freqHz: number
  /** 0 = left, 1 = right. */
  channel: number
  fundamentalDbv: number
  gainDb: number
  powerWatt: number
  thdPercent: number
  thdNPercent: number
  snrDb: number
  /** D2..D5 as a % of the fundamental, index 0 = 2nd harmonic. */
  harmonicPercent: number[]
  d6PlusPercent: number
  noisePercent: number
  /**
   * The generator amplitude this point was played at. Constant across a frequency sweep; the swept
   * variable — and the "input voltage" x axis — on an amplitude one.
   */
  generatorDbv: number
  /** A small decimated spectrum captured alongside this point, in dBV. Null if the pipeline wasn't asked to capture one. */
  previewFft: SweepPreviewSeries | null
  /** A small decimated oscilloscope trace, in volts. Null if not captured. */
  previewScope: SweepPreviewSeries | null
  /**
   * The frequency-normalized figures — each harmonic over the fundamental measured at its own
   * frequency. Null on a conventional sweep; on a normalized one, null until the sweep has
   * measured the fundamental at 2f (the point is re-sent as its orders fill in), and null for good
   * near the top of the extended grid, above which nothing was swept.
   */
  normalizedThdPercent: number | null
  /** Normalized D2..D5, index 0 = 2nd harmonic; four entries, each null without a reference. Null as a whole on a conventional sweep. */
  normalizedHarmonicPercent: (number | null)[] | null
  normalizedD6PlusPercent: number | null
  /**
   * Why this point cannot be fully trusted, as SweepSuspect bits (sweep/suspect.ts); 0 or absent
   * for a point captured cleanly. Optional so every point built before the field existed -- a
   * stored result, a test fixture -- reads as clean.
   */
  suspect?: number
  /**
   * The noise in each one-third-octave band with the tone and its harmonics cut out — an amplitude
   * sweep's alone, the noise-modulation reading (sweep/noiseModulation.ts). Absent elsewhere.
   */
  noiseBands?: NoiseBands | null
  /** The input range the point was captured on, where known: the analyzer's own floor moves with it. */
  inputRangeDbv?: number | null
  /**
   * What an IMD point carries beyond the slots it is mapped onto (imd/points.ts): both tones'
   * measured levels, the pair's true RMS, and every order measured -- index 0 = order 2, up to the
   * run's Max order, where `harmonicPercent` stops at 5. Absent on a THD point and on a point built
   * before these were read.
   */
  imd?: ImdPointExtras | null
}

/** See ThdSweepPoint.imd. */
export interface ImdPointExtras {
  toneLowDbv: number
  toneHighDbv: number
  combinedRmsDbv: number
  orderPercent: number[]
}

// The IMD-vs-amplitude sweep — mirrors Tonebench.App/Endpoints/ImdSweepEndpoints.cs and
// Services/ImdSweepModels.cs. Levels are sine-equivalent volts: the single sine whose peak equals
// the two-tone pair's peak (see imd/presets.ts).

export interface ImdSweepStartRequest extends OutputLevelRangeRequest {
  /** An ImdPresetId; 'Custom' for a typed pair. Kept for the record — the tones below are what run. */
  preset: string
  toneLowHz: number
  toneHighHz: number
  /** Amplitude ratio low:high — 4 for SMPTE/DIN, 1 for CCIF. */
  lowToHighRatio: number
  method: ImdMethodName
  maxOrder: number
  startLevelVolt: number
  endLevelVolt: number
  stepsPerOctave: number
  loadOhms: number
  processLeft: boolean
  processRight: boolean
  averageCount: number
  measureNoiseFloor: boolean
  /** Highest product frequency counted; null means the measurement band's upper edge (in-band products only). */
  maxProductFreqHz: number | null
  /** End the sweep once a channel's IMD exceeds this many percent; null sweeps to the end. */
  stopImdPercent?: number | null
  /**
   * The band this sweep's noise-floor trace is measured over. The sweep's own setting (see
   * BandwidthField.vue); a sweep inherited the live FFT band until 2026-10-14. Separate from
   * `maxProductFreqHz` except in one case: a null product limit falls back to this band's upper
   * edge server-side.
   */
  measurementLoFreqHz: number
  measurementHiFreqHz: number
}

export interface ImdSweepStarted {
  pointCount: number
  levelsVolt: number[]
}

/** Mirrors Tonebench.App.Services.ImdSweepPoint. */
export interface ImdSweepPoint {
  channel: number
  generatorSineEquivalentDbv: number
  toneLowDbv: number
  toneHighDbv: number
  sineEquivalentDbv: number
  combinedRmsDbv: number
  gainDb: number
  powerWatt: number
  imdPercent: number
  /** Per-order figure, index 0 = order 2, contiguous up to the last order with any product in band. */
  orderPercent: number[]
  noisePercent: number
  toneLowHz: number
  toneHighHz: number
  previewFft: SweepPreviewSeries | null
  previewScope: SweepPreviewSeries | null
  /** SweepSuspect bits -- see ThdSweepPoint.suspect. */
  suspect?: number
}

export interface ImdSweepStatus {
  running: boolean
  phase: SweepPhaseName
  index: number
  total: number
  currentLevelVolt: number
  error: string | null
  points: ImdSweepPoint[]
  method: ImdMethodName
  maxOrder: number
  /** Why a finished sweep ended early (the IMD stop threshold); null for one that ran to the end. */
  stopReason?: string | null
  /** Levels measured with no IMD reading on a measured channel, so no point was made. */
  pointsWithoutReading?: number
}

/**
 * Mirrors Tonebench.Data.ImdVsAmplitudeParameters. The chart display fields reuse the THD amplitude
 * sweep's names (chartShowThd is the IMD total, chartShowD2..D5 the IM2..IM5 orders, chartShowD6Plus
 * IM6+), so sweep/display.ts reads both records alike.
 */
export interface ImdVsAmplitudeParameters extends StoredOutputLevelRange {
  preset: string
  toneLowHz: number
  toneHighHz: number
  lowToHighRatio: number
  method: ImdMethodName
  maxOrder: number
  startLevelVolt: number
  endLevelVolt: number
  stepsPerOctave: number
  loadOhms: number
  processLeft: boolean
  processRight: boolean
  fftSize: number
  window: WindowType
  averageCount: number
  sampleRateHz: number
  measureNoiseFloor: boolean
  maxProductFreqHz: number | null
  /** End the sweep once a channel's IMD exceeds this many percent; null means it ran (or runs) to the end. */
  stopImdPercent?: number | null
  /** The band the run's noise figures were integrated over. Null on a result saved before the band was one of a sweep's own settings. */
  measurementLoFreqHz?: number | null
  measurementHiFreqHz?: number | null
  chartXAxis?: string | null
  chartUnit?: string | null
  chartShowNoiseFloor?: boolean | null
  chartShowMagnitude?: boolean | null
  chartShowThd?: boolean | null
  chartShowD2?: boolean | null
  chartShowD3?: boolean | null
  chartShowD4?: boolean | null
  chartShowD5?: boolean | null
  chartShowD6Plus?: boolean | null
  /** The band-integrated traces: THD+N, and SNR drawn as the noise it measures. Null on a type saved before they existed, read as off. */
  chartShowThdN?: boolean | null
  chartShowSnr?: boolean | null
  chartShowLeft?: boolean | null
  chartShowRight?: boolean | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartYMaxPercent?: number | null
  chartYMinPercent?: number | null
  chartXFrom?: number | null
  chartXTo?: number | null
  chartYTopDb?: number | null
  chartYBottomDb?: number | null
  chartAutofitOnDone?: boolean | null
  captureDelayMs?: number | null
  /** The rail previews' Fit all toggles — see ThdVsFrequencyParameters.chartFitPreviewSpectrum. */
  chartFitPreviewSpectrum?: boolean | null
  chartFitPreviewScope?: boolean | null
}

/** One spectrum's one-third-octave noise — see Tonebench.Dsp.ThirdOctaveNoise. One entry per sweep/noiseModulation.ts THIRD_OCTAVE_CENTRES_HZ. */
export interface NoiseBands {
  /** Band power in dBV, null where the band held no bin once the tone's lines were cut out. */
  dbv: (number | null)[]
  /** The bins each band was read from. */
  bins: number[]
  /** The window's equivalent noise bandwidth in bins. */
  enbwBins: number
}

export interface StoredSweepPoint {
  seqIndex: number
  freqHz: number
  /** Metric name -> value, keyed by channel index (0 = left, 1 = right). Names match the FFT save's convention. */
  metricsByChannel: Record<number, Record<string, number>>
  /** kind ('fft' | 'scope') -> preview, keyed by channel index. Absent for a sweep saved without previews. */
  previewsByChannel: Record<number, Record<string, SweepPreviewSeries>> | null
}

export interface StoredSweepResponse {
  points: StoredSweepPoint[]
}

export interface ThdSweepStatus {
  running: boolean
  phase: SweepPhaseName
  index: number
  total: number
  currentFreqHz: number
  /** The generator amplitude actually used — solved by probing for the output-referred modes, or the level of the point being measured on the amplitude axis. */
  generatorAmpDbv: number
  /** Which quantity the running sweep steps. Mirrors Tonebench.App.Services.SweepAxis. */
  axis: 'Frequency' | 'Amplitude'
  /** The generator amplitude of the point being measured, in volts. Only moves on the amplitude axis. */
  currentAmplitudeVolt: number
  error: string | null
  /** Every point measured so far. Present on a finished, cancelled or still-running sweep alike. */
  points: ThdSweepPoint[]
  /** How the points' harmonics are referenced — which of a point's two sets of figures this run is about. */
  thdMethod: ThdMethodName
  /** Why a Finished sweep ended before its last planned point (the THD stop threshold). Null for a sweep that ran to the end. */
  stopReason?: string | null
  /** Points measured with no reading on a measured channel (no fundamental found), so no point was made. */
  pointsWithoutReading?: number
  /**
   * The list of levels this run is one pass of, or the last one's; null when none has run. While it
   * runs, `running` above stays true across the gaps between passes. See sweep/levelList.ts.
   */
  levelSequence?: ThdLevelSequenceStatus | null
}

/** A THD-vs-frequency run at several levels -- `ThdLevelSequenceStatus` server-side. */
export interface ThdLevelSequenceStatus {
  running: boolean
  /** The pass being measured, from 1; the last one once the list has ended. */
  pass: number
  /** Every level, in the order measured, in `levelUnit`. */
  levels: number[]
  levelUnit: SweepLevelUnit
  measurementTypeId: number
  /** One per pass that finished and was saved, in order. */
  savedResultIds: number[]
  /** Why the list ended early; null when it ran to the end or was cancelled. */
  error: string | null
}

/** Wire shape for POST /api/sweep/thd-vs-frequency/start-levels. */
export interface ThdLevelSweepStartRequest {
  /** An ordinary start request; its levelValue is replaced by each of `levelValues` in turn. */
  sweep: ThdSweepStartRequest
  levelValues: number[]
  /** The measurement every pass is saved into, as its own result. */
  measurementTypeId: number
  notes?: string | null
  chartAnnotations?: readonly ChartAnnotation[]
}

/**
 * How far the input card's clock runs from the output card's, and what that costs.
 *
 * Measured rather than looked up: two cards are told one rate and neither is obliged to produce it
 * exactly. See `ClockDriftRunner` server-side for the method and its one failure mode.
 */
export interface ClockDriftPoint {
  atSeconds: number
  ppm: number
  toneDbv: number
  /** The tone against everything else in that record. Under ~6 dB the reading means nothing. */
  dominanceDb: number
}

export interface ClockDriftVerdict {
  headline: string
  detail: string
  quality: 'Good' | 'Fair' | 'Poor' | 'Unknown'
  slipSamplesPerRecord: number
  slipMicroseconds: number
  phaseErrorDegAt20k: number
}

export interface ClockDriftStatus {
  running: boolean
  phase: 'Idle' | 'Settling' | 'Measuring' | 'Finished' | 'Cancelled' | 'Failed'
  elapsedSeconds: number
  durationSeconds: number
  toneHz: number
  /** What the generator really played: a tone is snapped to a bin, and the snap is not the answer. */
  playedToneHz: number
  sampleRateHz: number
  binHz: number
  fftSize: number
  measuredChannel: string
  points: ClockDriftPoint[]
  /**
   * The figure this run reports: the **median** of its readings, not their mean. Measured on this
   * bench, 0.5 % of records come back wild — one of them at +157 ppm against a true −104 — and a
   * mean carries them where a median does not. See `ClockDriftStatus.DriftPpm` on the server.
   */
  driftPpm: number | null
  /** Max minus min, raw — the one number that reveals an outlier. Nothing keys a decision on it. */
  spreadPpm: number | null
  /** The scatter of one reading, estimated robustly (MAD × 1.4826). The stability verdict reads this. */
  sigmaPpm: number | null
  verdict: ClockDriftVerdict | null
  chirpCost: string | null
  warning: string | null
  error: string | null
  /**
   * Whether this run's figure was kept with the sound card's settings, so the two chirp screens can
   * correct with it. Reported by the server rather than worked out here — it depends on which
   * analyzer the test ran on and on a card being configured.
   */
  remembered: boolean
}

export interface ClockDriftRequest {
  toneHz: number
  levelDbv: number
  /** Zero runs until stopped. */
  durationSeconds: number
}

export const api = {
  getDevice: () => request<DeviceStatus>('/device'),

  /**
   * Connects a QA403 that wasn't attached when the app started. The app comes up device-less
   * rather than failing to start, so this is the only way back to a connected session short of a
   * restart. Rejects with the server's message (503) when there's still nothing to connect to.
   */
  connectDevice: () => request<DeviceStatus>('/device/connect', { method: 'POST' }),

  /**
   * Reads a `.wav` as a filter kernel: the taps themselves, plus every figure the card shows about
   * what reading it came to.
   *
   * <p>The taps rather than a sampled response, so the editor's curve <em>is</em> the filter rather
   * than an interpolation of it — see `FiltersEndpoints`, where that trade is written down. Rejects
   * with the server's message (400) for a file that is missing, unreadable, or not one this can
   * use, which is the one thing the card has to be able to say.</p>
   */
  loadImpulseKernel: (request_: ImpulseKernelRequest) =>
    request<ImpulseKernelResponse>('/filters/impulse', {
      method: 'POST',
      body: JSON.stringify(request_),
    }),

  /**
   * The bench's saved filter chains, newest first.
   *
   * <p>A palette to pick from rather than a set of references: what a measurement stores is the
   * chain itself, by value, with the entry's name beside it as provenance. Nothing re-resolves that
   * name, so an entry somebody has since renamed or deleted costs a stored measurement nothing —
   * which is what `ImpulseResponseParameters.ReferenceCalibrationId` has to be documented
   * around and this deliberately avoids.</p>
   */
  getFilterLibrary: () => request<FilterLibrary>('/filters/library'),

  /**
   * Saves a patch under a name, replacing any entry of that name (case-insensitively). Answers the
   * whole library back, so the caller needs no second read.
   *
   * <p>Rejects (400) with the server's own message for a blank or over-long name, a patch with no
   * blocks in it, a patch the generator seam would refuse, and a <em>new</em> name when the library
   * is full — it refuses rather than dropping somebody else's chain to make room.</p>
   */
  saveFilterChain: (name: string, chain: FilterChainRequest) =>
    request<FilterLibrary>(`/filters/library/${encodeURIComponent(name)}`, {
      method: 'PUT',
      body: JSON.stringify(chain),
    }),

  /** Deletes the entry of that name (404 if there is none). Answers the whole library back. */
  deleteFilterChain: (name: string) =>
    request<FilterLibrary>(`/filters/library/${encodeURIComponent(name)}`, { method: 'DELETE' }),

  /**
   * The bench's microphones and which one is on each input. Every microphone call answers this
   * whole document back. The name travels in the query string rather than the path because a
   * microphone is routinely named after its serial, "UMIK-1 S/N 7104208", and a slash in a path
   * segment is a different route.
   */
  getMicrophones: () => request<MicrophoneLibrary>('/microphones'),

  /**
   * Reads a calibration file on this machine into the library. 409 when the name is taken and
   * `replace` is not set; 400 with the file's own line number for a file that will not parse.
   */
  importMicrophone: (path: string, name?: string | null, replace = false) =>
    request<MicrophoneLibrary>('/microphones/import', {
      method: 'POST',
      body: JSON.stringify({ path, name: name || null, replace }),
    }),

  /** Replaces the edited fields of one entry — a null clears it. A rename keeps it on its input. */
  updateMicrophone: (
    name: string,
    edit: { name: string; sensitivityMvPerPa: number | null; serial: string | null; notes: string | null },
  ) =>
    request<MicrophoneLibrary>(`/microphones?name=${encodeURIComponent(name)}`, {
      method: 'PUT',
      body: JSON.stringify(edit),
    }),

  /** Deletes an entry, and takes it off any input it was on. */
  deleteMicrophone: (name: string) =>
    request<MicrophoneLibrary>(`/microphones?name=${encodeURIComponent(name)}`, { method: 'DELETE' }),

  /** The switch and the two assignments, as one write. Refused (409) while a measurement runs. */
  setMicrophoneInputs: (inputs: MicrophoneInputs) =>
    request<MicrophoneLibrary>('/microphones/inputs', {
      method: 'PUT',
      body: JSON.stringify({ enabled: inputs.enabled, left: inputs.left ?? null, right: inputs.right ?? null }),
    }),

  getDeviceRanges: () => request<DeviceRanges>('/device/ranges'),

  setInputRange: (dbv: number) =>
    request<DeviceStatus>('/device/input-range', { method: 'POST', body: JSON.stringify({ dbv }) }),

  setOutputRange: (dbv: number) =>
    request<DeviceStatus>('/device/output-range', { method: 'POST', body: JSON.stringify({ dbv }) }),

  /**
   * Switches who chooses both analog ranges. Replaces the old setAutoRange, which spoke only for
   * the input attenuator — two calls for one mode would be two ways to reach half a state each.
   * Refused (409) while a measurement is running.
   */
  setRangingMode: (mode: RangingModeName) =>
    request<DeviceStatus>('/device/ranging', { method: 'POST', body: JSON.stringify({ mode }) }),

  setAutoRangeStepDownDelay: (delayMs: number) =>
    request<DeviceStatus>('/device/auto-range-step-down-delay', { method: 'POST', body: JSON.stringify({ delayMs }) }),

  setDeviceKind: (kind: DeviceKindName) =>
    request<DeviceStatus>('/device/kind', { method: 'POST', body: JSON.stringify({ kind }) }),

  // ---- sound card -------------------------------------------------------------------------
  /** What the machine has. A native call, so the dialog asks for it on open rather than on the poll. */
  getSoundCardDevices: (refresh = false) =>
    request<SoundCardInventory>(`/soundcard/devices${refresh ? '?refresh=true' : ''}`),
  /** Whether a pairing works and at which rates. Re-asked whenever either side or either offset changes. */
  probeSoundCard: (q: {
    inputHostApi: string
    inputDevice: string
    outputHostApi: string
    outputDevice: string
    inputChannelOffset?: number
    outputChannelOffset?: number
  }) => request<SoundCardProbe>(`/soundcard/probe${toQuery({ ...q })}`),
  /**
   * The figure measured on a pairing. With no argument, the bench in use; with one, the pairing
   * named -- which is what a dialog has to ask when it shows a pairing the server does not have
   * yet. The split dialog names the two *kinds* (it applies on Save), the sound-card dialog the two
   * *cards* (its own pairing is which two it has selected).
   */
  getBenchClockDrift: (pairing?: {
    generates?: SplitHalfKindName
    captures?: SplitHalfKindName
    inputHostApi?: string
    inputDevice?: string
    outputHostApi?: string
    outputDevice?: string
  }) => request<BenchClockDrift>(`/config/clock-drift${pairing ? toQuery({ ...pairing }) : ''}`),
  getSplitDeviceConfig: () => request<SplitDeviceConfig>('/config/split-device'),
  setSplitDeviceConfig: (config: SplitDeviceConfig) =>
    request<SplitDeviceConfig>('/config/split-device', { method: 'PUT', body: JSON.stringify(config) }),
  getSoundCardConfig: () => request<SoundCardConfig>('/config/soundcard'),
  setSoundCardConfig: (config: SoundCardConfig) =>
    request<SoundCardConfig>('/config/soundcard', { method: 'PUT', body: JSON.stringify(config) }),
  /**
   * Rebuilds the configuration database, keeping the damaged original beside it.
   *
   * Refused with 409 while anything is measuring: the rebuild closes every pooled handle on the
   * file and then moves it.
   */
  repairConfigDatabase: () =>
    request<DatabaseRepairResult>('/config/repair-database', { method: 'POST' }),
  getSoundCardCalibration: () => request<SoundCardCalibrationState>('/soundcard/calibration'),
  startSoundCardTone: (dbFs: number) =>
    request<SoundCardCalibrationState>('/soundcard/calibration/output/start', {
      method: 'POST',
      body: JSON.stringify({ dbFs }),
    }),
  applySoundCardOutput: (value: number, unit: VoltageEntryUnitName) =>
    request<SoundCardCalibrationResult>('/soundcard/calibration/output/apply', {
      method: 'POST',
      body: JSON.stringify({ value, unit }),
    }),
  measureSoundCardInput: (value: number, unit: VoltageEntryUnitName, channel: 'Left' | 'Right') =>
    request<SoundCardCalibrationResult>('/soundcard/calibration/input', {
      method: 'POST',
      body: JSON.stringify({ value, unit, channel }),
    }),
  /**
   * Both inputs at once, against the card's own output through patch cables. Needs the output
   * calibrated, and a cable on each channel.
   */
  measureSoundCardInputViaLoopback: (dbFs: number) =>
    request<SoundCardCalibrationResult>('/soundcard/calibration/input/loopback', {
      method: 'POST',
      body: JSON.stringify({ dbFs }),
    }),
  /**
   * The output step's other route: the analyzer's own input reads the card, instead of a voltmeter.
   *
   * Only on a bench whose capturing half is not a card — a QA40x's input is calibrated and a
   * card's is the very thing that is not known yet. The server refuses it otherwise.
   */
  measureSoundCardOutputViaAnalyzer: (dbFs: number) =>
    request<SoundCardCalibrationResult>('/soundcard/calibration/output/measure', {
      method: 'POST',
      body: JSON.stringify({ dbFs }),
    }),
  /** What the inputs are hearing right now, for the level bars. */
  getSoundCardLevels: () => request<SoundCardLevels>('/soundcard/levels'),
  /**
   * Raises the ASIO driver's own panel. **Does not resolve until the user closes it** — the panel
   * is modal and PortAudio offers no other way to show it — so the caller shows that it is open.
   */
  showSoundCardControlPanel: (hostApi: string, deviceName: string) =>
    request<SoundCardControlPanelResult>('/soundcard/control-panel', {
      method: 'POST',
      body: JSON.stringify({ hostApi, deviceName }),
    }),
  cancelSoundCardCalibration: () =>
    request<SoundCardCalibrationState>('/soundcard/calibration/cancel', { method: 'POST' }),

  // ---- programmable load ---------------------------------------------------------------------
  // A second instrument, independent of which analyzer is selected. Every one of these answers with
  // the whole status document, so a command's result is the hardware's own account of itself rather
  // than what was asked for.
  getLoad: () => request<ProgrammableLoadStatus>('/load'),
  /** Retries the open. Rejects 503 with the status document as its body when nothing is attached. */
  connectLoad: () => request<ProgrammableLoadStatus>('/load/connect', { method: 'POST' }),
  /** Persisted: the bench's choice, and the gate for everything else in the UI. */
  setLoadKind: (kind: ProgrammableLoadKindName) =>
    request<ProgrammableLoadStatus>('/load/kind', { method: 'PUT', body: JSON.stringify({ kind }) }),
  /** 0 (open), 4 or 8 — ohms in the path, matching QuantAsylum's own REST API. */
  setLoadImpedance: (ohms: number) =>
    request<ProgrammableLoadStatus>(`/load/impedance/${ohms}`, { method: 'PUT' }),
  /**
   * The DUT's own supply, through the load's high-side switch. **Takes about 1.5 s**: the device
   * runs a soft start and does not answer during it, and the request returns once the supply is
   * actually up.
   */
  setLoadDutPower: (on: boolean) =>
    request<ProgrammableLoadStatus>(`/load/dut-power/${on ? 1 : 0}`, { method: 'PUT' }),
  /** No load, DUT power off. */
  setLoadSafeState: () => request<ProgrammableLoadStatus>('/load/safe-state', { method: 'POST' }),

  setSimulatedProfile: (patch: SimulatedProfileRequest) =>
    request<DeviceStatus>('/device/sim-profile', { method: 'POST', body: JSON.stringify(patch) }),

  setGenerator: (config: GeneratorRequest) =>
    request<DeviceStatus>('/generator', { method: 'POST', body: JSON.stringify(config) }),

  /**
   * Solves the staged stimulus's level for a DUT output target — the Generator panel's **Set
   * level** button. 409 carrying the reason for every refusal: a stimulus with no level, a target
   * the DUT cannot reach at either end of the generator's range, or a measurement still running.
   */
  settleGeneratorLevel: (request_: StimulusLevelStartRequest) =>
    request<StimulusLevelResponse>('/generator/settle-level', {
      method: 'POST',
      body: JSON.stringify(request_),
    }),

  startAcquisition: (config: AcquisitionStartRequest) =>
    request<DeviceStatus>('/acquisition/start', { method: 'POST', body: JSON.stringify(config) }),

  stopAcquisition: () => request<DeviceStatus>('/acquisition/stop', { method: 'POST' }),
  /** Cancels every running measurement (sweeps, responses, impedance…) and waits for them to unwind; the plain acquisition is left to stopAcquisition. */
  cancelRuns: () => request<DeviceStatus>('/acquisition/cancel-runs', { method: 'POST' }),

  getSpectrumConfig: () => request<SpectrumConfig>('/acquisition/spectrum-config'),

  setSpectrumConfig: (config: SpectrumConfigRequest) =>
    request<SpectrumConfig>('/acquisition/spectrum-config', { method: 'POST', body: JSON.stringify(config) }),

  /** Backs the "Clear" button: discards the retained (stopped) spectrum server-side, so Save measurement result has nothing stale left to save. */
  clearSpectrum: () => request<void>('/acquisition/clear', { method: 'POST' }),
  /**
   * Hands the pipeline the measurement its retained capture belongs to — the liveOwner key, or null
   * for none. Posted on every measurement switch whatever the kinds involved; see
   * SpectrumPipeline.SwitchRetentionOwner.
   */
  setSpectrumRetentionOwner: (owner: string | null) =>
    request<SpectrumRetentionOwnerResponse>('/acquisition/retention-owner', {
      method: 'POST',
      body: JSON.stringify({ owner }),
    }),

  // The open project file — see ProjectSessionEndpoints.cs. Every mutation answers with the new
  // session state; 400 carries a message about the file, 409 one about why not right now (a
  // measurement running, a target that exists, nothing open).
  getProjectSession: () => request<ProjectSession>('/project'),

  openProject: (path: string) => request<ProjectSession>('/project/open', { method: 'POST', body: JSON.stringify({ path }) }),

  createProject: (req: CreateProjectRequest) => request<ProjectSession>('/project/create', { method: 'POST', body: JSON.stringify(req) }),

  closeProject: () => request<void>('/project/close', { method: 'POST' }),

  /** The path is sent back and checked against the open project, so a stale tab cannot delete whatever is open now. */
  deleteProject: (path: string) => request<void>('/project/delete', { method: 'POST', body: JSON.stringify({ path }) }),

  saveProjectAs: (req: SaveProjectAsRequest) => request<ProjectSession>('/project/save-as', { method: 'POST', body: JSON.stringify(req) }),

  /**
   * A project file's measurements and saved results. No `path` means the open project; a path means
   * that file, which is read without being opened — nothing about the session moves.
   */
  getProjectContents: (path?: string | null) =>
    request<ProjectContents>(`/project/contents${path ? `?path=${encodeURIComponent(path)}` : ''}`),

  /** Copies picked measurements out of the open project into another `.tbench`. The open project stays open. */
  exportProject: (req: ProjectExportRequest) =>
    request<ProjectTransfer>('/project/export', { method: 'POST', body: JSON.stringify(req) }),

  /** Copies picked measurements out of another `.tbench` into the open project. */
  importProject: (req: ProjectImportRequest) =>
    request<ProjectTransfer>('/project/import', { method: 'POST', body: JSON.stringify(req) }),

  updateProjectProperties: (req: ProjectPropertiesRequest) =>
    request<ProjectSession>('/project/properties', { method: 'PUT', body: JSON.stringify(req) }),

  listRecentProjects: () => request<RecentProject[]>('/projects/recent'),

  /** With `deleteFile`, the project file is deleted as well; refused for the open project and for anything that is not one. */
  removeRecentProject: (path: string, deleteFile = false) =>
    request<void>('/projects/recent/remove', { method: 'POST', body: JSON.stringify({ path, deleteFile }) }),

  /** What the file at `path` would be to New, Save As or the recent list's delete. Advice only: each action checks again. */
  inspectProjectTarget: (path: string) => request<ProjectFileTarget>(`/project/target?path=${encodeURIComponent(path)}`),

  getStartupConfig: () => request<StartupConfig>('/config/startup'),

  setStartupConfig: (config: StartupConfig) =>
    request<StartupConfig>('/config/startup', { method: 'PUT', body: JSON.stringify(config) }),

  getAutosaveConfig: () => request<AutosaveConfig>('/config/autosave'),

  setAutosaveConfig: (config: AutosaveConfig) =>
    request<AutosaveConfig>('/config/autosave', { method: 'PUT', body: JSON.stringify(config) }),

  getExperimental384k: () => request<Experimental384kConfig>('/config/experimental-384k'),

  setExperimental384k: (config: Experimental384kConfig) =>
    request<Experimental384kConfig>('/config/experimental-384k', {
      method: 'PUT',
      body: JSON.stringify(config),
    }),

  getDiagnosticLogging: () => request<DiagnosticLoggingStatus>('/config/diagnostic-logging'),

  setDiagnosticLogging: (enabled: boolean) =>
    request<DiagnosticLoggingStatus>('/config/diagnostic-logging', { method: 'PUT', body: JSON.stringify({ enabled }) }),

  /** Opens the log folder in the system file manager, on the machine the server runs on. */
  openLogFolder: () => request<void>('/config/diagnostic-logging/open-folder', { method: 'POST' }),

  getStreamRecording: () => request<StreamRecordingStatus>('/config/stream-recording'),

  setStreamRecording: (enabled: boolean, maxFileMegabytes: number) =>
    request<StreamRecordingStatus>('/config/stream-recording', {
      method: 'PUT',
      body: JSON.stringify({ enabled, maxFileMegabytes }),
    }),

  openRecordingsFolder: () => request<void>('/config/stream-recording/open-folder', { method: 'POST' }),

  openDiagnosticsFolder: () => request<void>('/config/diagnostics/open-folder', { method: 'POST' }),

  getCaptureRateConfig: () => request<CaptureRateConfig>('/config/capture-rate'),

  setCaptureRateConfig: (config: CaptureRateConfig) =>
    request<CaptureRateConfig>('/config/capture-rate', { method: 'PUT', body: JSON.stringify(config) }),

  getDiagnostics: () => request<DiagnosticsStatus>('/diagnostics'),

  /** Every field optional: an omitted one leaves that setting alone, so arming is `{ enabled: true }`. */
  setDiagnostics: (config: Partial<Pick<DiagnosticsStatus, 'enabled' | 'logMetrics' | 'captureRawOnTrigger' | 'triggerThresholdDb'>>) =>
    request<DiagnosticsStatus>('/diagnostics', { method: 'POST', body: JSON.stringify(config) }),

  getDateTimeFormatConfig: () => request<DateTimeFormatConfig>('/config/date-time-format'),

  setDateTimeFormatConfig: (config: DateTimeFormatConfig) =>
    request<DateTimeFormatConfig>('/config/date-time-format', { method: 'PUT', body: JSON.stringify(config) }),

  getScreenshotSettings: () => request<ScreenshotSettingsConfig>('/config/screenshot-settings'),

  setScreenshotSettings: (settings: ScreenshotSettingsConfig) =>
    request<ScreenshotSettingsConfig>('/config/screenshot-settings', { method: 'PUT', body: JSON.stringify(settings) }),

  /**
   * One directory of the server's file system, for the in-app file dialog. No path lists the
   * default projects folder; `ext` filters the files shown (the server's default is `.tbench`).
   */
  browseFiles: (path: string | null, ext?: string) => {
    const params = new URLSearchParams()
    if (path) params.set('path', path)
    if (ext) params.set('ext', ext)
    const query = params.toString()
    return request<FileBrowseResponse>(`/files/browse${query ? `?${query}` : ''}`)
  },

  /** Where the file browser was last pointed, per purpose. See FileBrowserDialog's `rememberAs`. */
  lastDirectories: () => request<LastDirectories>('/config/last-directories'),

  rememberDirectory: (key: string, path: string) =>
    request<LastDirectories>(`/config/last-directories/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify({ path }),
    }),

  listMeasurementTypes: (projectId: number) => request<MeasurementType[]>(`/projects/${projectId}/measurement-types`),

  createMeasurementType: (projectId: number, req: SaveMeasurementTypeRequest) =>
    request<{ id: number }>(`/projects/${projectId}/measurement-types`, { method: 'POST', body: JSON.stringify(req) }),

  updateMeasurementType: (id: number, req: SaveMeasurementTypeRequest) =>
    request<void>(`/measurement-types/${id}`, { method: 'PUT', body: JSON.stringify(req) }),

  /**
   * How many results `deleteMeasurementType` would destroy along with the type — what its
   * confirmation quotes. Read here rather than off `listMeasurementTypes`, whose rows are only
   * reloaded when a *type* changes and so would still say 0 for a measurement run and saved since
   * the project was opened; and not counted from `listMeasurements`, which pages at 100.
   */
  countMeasurementTypeResults: (id: number) =>
    request<MeasurementTypeResultCount>(`/measurement-types/${id}/result-count`),

  /**
   * Moves the measurement to the trash, every result stored under it included — nothing is
   * destroyed, and `restoreTrashedMeasurementType` brings all of it back. It still asks first (see
   * useProjects.deleteMeasurementType): the row is narrow and a stray click should not make a
   * measurement vanish from the sidebar unannounced.
   */
  deleteMeasurementType: (id: number) => request<void>(`/measurement-types/${id}`, { method: 'DELETE' }),

  /**
   * Rewrites the project's sidebar order — `ids` must be every one of its measurement types
   * exactly once, in the order they should be listed (409 otherwise; see
   * ProjectRepository.ReorderTypesAsync for why a partial list is refused rather than applied).
   */
  reorderMeasurementTypes: (projectId: number, ids: number[]) =>
    request<void>(`/projects/${projectId}/measurement-types/order`, { method: 'PUT', body: JSON.stringify({ ids }) }),

  /**
   * Writes the run list: every measurement named is listed with its wiring, every other one of the
   * project is taken out (409 for a foreign or repeated id; see ProjectRepository.SetRunListAsync).
   */
  setRunList: (projectId: number, items: { id: number; wiring: string | null }[]) =>
    request<void>(`/projects/${projectId}/run-list`, { method: 'PUT', body: JSON.stringify({ items }) }),

  /**
   * Takes or renews (`active: true`) or lets go of the hold that keeps the project from being
   * switched while a run list works through it -- a 30 s lease, renewed every ten seconds.
   */
  holdRunList: (active: boolean) =>
    request<{ active: boolean }>(`/run-list/hold`, { method: 'POST', body: JSON.stringify({ active }) }),

  /**
   * Pushes this type's stored spectrum/range parameters into the live app (silent, safe at select
   * time) and returns its generator/acquisition settings for the UI to stage into its forms —
   * loading a measurement never starts it playing; see App.vue's Run button for that.
   */
  applyMeasurementType: (id: number) => request<MeasurementTypeAppliedResponse>(`/measurement-types/${id}/apply`, { method: 'POST' }),

  /** Saves the currently retained (stopped) spectrum snapshot — 409 while acquiring, or when nothing has been captured. */
  saveMeasurement: (req: SaveMeasurementRequest) =>
    request<MeasurementDetail>('/measurements', { method: 'POST', body: JSON.stringify(req) }),

  listMeasurements: (filter: MeasurementFilter = {}) =>
    request<MeasurementListResponse>(measurementsQuery(filter)),

  getMeasurement: (id: number) => request<MeasurementDetail>(`/measurements/${id}`),

  /**
   * Reads an LTspice .raw's header and time axis. A path rather than an upload, because the
   * browser cannot read a local file — the same shape the user-weighting import uses, and the
   * same FileBrowserDialog picks it.
   */
  inspectSimulation: (
    path: string,
    measurementHiFreqHz?: number,
    measurementLoFreqHz?: number,
    target?: 'Spectrum' | 'Waveform',
  ) =>
    request<SimulationFileInfo>('/simulations/inspect', {
      method: 'POST',
      body: JSON.stringify({ path, measurementHiFreqHz, measurementLoFreqHz, target }),
    }),

  /** A transient run as stored oscilloscope waveforms, one per run, onto an Oscilloscope measurement. */
  importWaveformSimulation: (measurementTypeId: number, body: ImportWaveformSimulationRequest) =>
    request<ImportedSimulations>(`/simulations/${measurementTypeId}/import-waveform`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  importSimulation: (measurementTypeId: number, body: ImportSimulationRequest) =>
    request<ImportedSimulations>(`/simulations/${measurementTypeId}/import`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  /**
   * The same stepped file read as a sweep rather than as a stack of spectra: each run becomes one
   * point of a THD-vs-frequency result, at the fundamental that run's own analysis located.
   */
  /**
   * How far through a multi-run import the server is, or null when nothing is running. Polled by
   * the import dialog while its own POST is in flight — that POST does not answer until the whole
   * file is read, so the count has to come the other way.
   *
   * <p>Nothing running is a 204, which `request` turns into `undefined`; `?? null` is what makes
   * the declared type true rather than nearly true.</p>
   */
  simulationProgress: async (): Promise<SimulationProgress | null> =>
    (await request<SimulationProgress | null>('/simulations/progress')) ?? null,

  importSimulationSweep: (measurementTypeId: number, body: ImportSimulationRequest) =>
    request<ImportedSweep>(`/simulations/${measurementTypeId}/import-sweep`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  /** Rebuilds a stored simulation's spectrum from its own samples at new settings. */
  reanalyzeSimulation: (resultId: number, body: ReanalyzeSimulationRequest) =>
    request<ImportedSimulation>(`/measurements/${resultId}/reanalyze`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  /** Reads an `.ac` sweep's header and frequency axis — the response counterpart of inspectSimulation. */
  inspectAcSimulation: (path: string) =>
    request<AcSimulationFileInfo>('/simulations/inspect-ac', {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),

  importAcSimulation: (measurementTypeId: number, body: ImportAcSimulationRequest) =>
    request<ImportedSimulations>(`/simulations/${measurementTypeId}/import-ac`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  /** The same file as an impedance curve, onto an Impedance measurement. */
  importAcImpedance: (measurementTypeId: number, body: ImportAcImpedanceRequest) =>
    request<ImportedSimulations>(`/simulations/${measurementTypeId}/import-impedance`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  /**
   * Turns a stored imported impedance over, or leaves it alone. The direction is the only thing an
   * impedance import can be asked to change — there is no band, no corner search and no reference
   * level on an impedance curve — and it needs no file, because negating one leaves the magnitude
   * alone and moves the phase half a turn.
   */
  reanalyzeAcImpedance: (resultId: number, body: ReanalyzeAcImpedanceRequest) =>
    request<ImportedSimulation>(`/measurements/${resultId}/reanalyze-impedance`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  /**
   * Rebuilds a stored `.ac` sweep's curves from its own rows at a new band or reference. Nothing
   * is re-read from the file: the rows hold the sweep at full resolution.
   */
  reanalyzeAcSimulation: (resultId: number, body: ReanalyzeAcSimulationRequest) =>
    request<ImportedSimulation>(`/measurements/${resultId}/reanalyze-response`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  /**
   * A saved measurement's spectrum columns, re-decimated server-side over `window` — the same
   * bins the detail call returns, but with the display budget spread across the zoom instead of
   * the whole span, so a stored trace resolves more of itself as you zoom in. Omit the window for
   * the whole span. Only the columns come back: the metrics and parameters a zoom does not change
   * stay on the detail call.
   */
  getMeasurementSpectrum: (id: number, window: { loFreqHz: number; hiFreqHz: number } | null) =>
    request<{ channelsData: MeasurementChannel[] }>(
      window === null
        ? `/measurements/${id}/spectrum`
        : `/measurements/${id}/spectrum?loHz=${window.loFreqHz}&hiHz=${window.hiFreqHz}`,
    ),

  updateMeasurement: (id: number, req: UpdateMeasurementRequest) =>
    request<void>(`/measurements/${id}`, { method: 'PUT', body: JSON.stringify(req) }),

  /**
   * Replaces one stored result's annotations and touches nothing else.
   *
   * <p>Its own route rather than `updateMeasurement`, whose `name` is required: the display rail
   * writes a result's notes as they are edited, so every label keystroke would otherwise rewrite
   * that result's name and notes as a side effect of adding a note about it.</p>
   */
  setMeasurementAnnotations: (id: number, chartAnnotations: readonly ChartAnnotation[]) =>
    request<void>(`/measurements/${id}/annotations`, {
      method: 'PUT',
      body: JSON.stringify({ chartAnnotations }),
    }),

  /** Moves the result to the trash. Nothing is destroyed; `restoreTrashedMeasurement` brings it back. */
  deleteMeasurement: (id: number) => request<void>(`/measurements/${id}`, { method: 'DELETE' }),

  // The trash itself. Everything above deletes *into* it; these are what lists it, takes things back
  // out, and destroys them for good.

  listTrash: () => request<TrashListing>('/trash'),

  /** 409 when a live measurement has taken the name — the listing's `nameTaken` says so beforehand. */
  restoreTrashedMeasurementType: (id: number) =>
    request<void>(`/trash/measurement-types/${id}/restore`, { method: 'POST' }),

  /** 409 while the result's own measurement is in the trash too — restore that first. */
  restoreTrashedMeasurement: (id: number) =>
    request<void>(`/trash/measurements/${id}/restore`, { method: 'POST' }),

  /** Permanent, one item. Ask first — see trash.ts's confirmations. */
  purgeTrashedMeasurementType: (id: number) =>
    request<void>(`/trash/measurement-types/${id}`, { method: 'DELETE' }),

  purgeTrashedMeasurement: (id: number) => request<void>(`/trash/measurements/${id}`, { method: 'DELETE' }),

  /** Empty Trashcan: permanently deletes everything in it, and says how much that was. */
  emptyTrash: () => request<TrashEmptied>('/trash', { method: 'DELETE' }),

  /**
   * Tells every runner and the retained snapshot that these measurements have stopped existing, so
   * a run parked under one is dropped rather than held for a measurement nobody can select again —
   * and, if one of them still owns a live slot, so that the next measurement to arrive does not
   * *adopt* its run. The keys are liveOwner.ts's own, which the server never parses. One call for
   * all nine stores: a destroyed measurement may be held in any of them. See RunParking.Forget.
   */
  /** The owner key of the run that is going, null for none -- what a page loaded mid-run opens. */
  getActiveRunOwner: () => request<{ owner: string | null }>('/runs/active'),
  forgetRunOwners: (owners: string[]) =>
    request<void>('/runs/forget', { method: 'POST', body: JSON.stringify({ owners }) }),

  getProjectBackups: () => request<ProjectBackups>('/project/backups'),
  /** Copies the open project into its set now, whether it changed or not. */
  backUpProjectNow: () => request<ProjectBackupEntry>('/project/backups', { method: 'POST' }),
  /** Copies a backup to `path` (which must not exist) and opens the copy. */
  restoreProjectBackup: (backupPath: string, path: string) =>
    request<ProjectSession>('/project/backups/restore', { method: 'POST', body: JSON.stringify({ backupPath, path }) }),
  openProjectBackupsFolder: () => request<void>('/project/backups/open-folder', { method: 'POST' }),
  getProjectBackupConfig: () => request<ProjectBackupConfig>('/config/project-backups'),
  setProjectBackupConfig: (config: ProjectBackupConfig) =>
    request<ProjectBackupConfig>('/config/project-backups', { method: 'PUT', body: JSON.stringify(config) }),

  getTrashRetention: () => request<TrashRetentionConfig>('/config/trash-retention'),
  setTrashRetention: (config: TrashRetentionConfig) =>
    request<TrashRetentionConfig>('/config/trash-retention', { method: 'PUT', body: JSON.stringify(config) }),

  /**
   * Not fetched through `request` — a plain download link the caller renders as an
   * `<a href=... download>`.
   *
   * `part` is read by an impulse-response result alone, whose three grids cannot share one table:
   * `impulse` (its samples against time, the default), `curves` (the gated magnitude and phase
   * against frequency) or `harmonics`. Every other kind ignores it, so a caller that does not know
   * the kind can leave it out.
   */
  measurementCsvExportUrl: (id: number, part?: 'impulse' | 'curves' | 'harmonics') =>
    part ? `/api/measurements/${id}/export.csv?part=${part}` : `/api/measurements/${id}/export.csv`,

  startThdSweep: (req: ThdSweepStartRequest) =>
    request<ThdSweepStarted>('/sweep/thd-vs-frequency/start', { method: 'POST', body: JSON.stringify(req) }),

  /** The same sweep at several levels, each pass saved server-side as its own result -- see sweep/levelList.ts. */
  startThdLevelSweep: (req: ThdLevelSweepStartRequest) =>
    request<ThdSweepStarted>('/sweep/thd-vs-frequency/start-levels', { method: 'POST', body: JSON.stringify(req) }),

  /** The level axis. Cancel/status/clear/save are shared with the frequency sweep — one runner, one sweep at a time. */
  startThdAmplitudeSweep: (req: ThdAmplitudeSweepStartRequest) =>
    request<ThdSweepStarted>('/sweep/thd-vs-amplitude/start', { method: 'POST', body: JSON.stringify(req) }),

  cancelSweep: () => request<ThdSweepStatus>('/sweep/cancel', { method: 'POST' }),

  /** Backs the sweep screen's "Clear": discards the points server-side, where they live — clearing them only in the browser would undo itself on the next getSweepStatus. */
  clearSweep: () => request<ThdSweepStatus>('/sweep/clear', { method: 'POST' }),

  // Carries the accumulated points, not just a counter — this is how a browser that reloaded
  // mid-sweep redraws everything measured so far instead of waiting for the next point.
  getSweepStatus: () => request<ThdSweepStatus>('/sweep/status'),

  /**
   * Hands both sweep runners the measurement their points belong to — the liveOwner key, or null
   * for none. Posted when a sweep screen is arrived at: the runner parks the sweep it holds under
   * the measurement that ran it and hands back whatever the arriving one had parked, which is what
   * makes clicking a sweep measurement away and back non-destructive. See ThdSweepRunner.SwitchOwner.
   */
  setSweepOwner: (owner: string | null) =>
    request<SweepOwnerResponse>('/sweep/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  saveSweep: (req: SaveRunRequest) =>
    request<{ id: number }>('/sweep/save', { method: 'POST', body: JSON.stringify(req) }),

  getStoredSweep: (measurementId: number) => request<StoredSweepResponse>(`/measurements/${measurementId}/sweep-points`),

  // The IMD-vs-amplitude sweep: its own runner, so its own five verbs. A stored result reads back
  // through getStoredSweep like any sweep (see imd/points.ts for the metric names).
  startImdSweep: (req: ImdSweepStartRequest) =>
    request<ImdSweepStarted>('/imd-sweep/start', { method: 'POST', body: JSON.stringify(req) }),
  cancelImdSweep: () => request<ImdSweepStatus>('/imd-sweep/cancel', { method: 'POST' }),
  clearImdSweep: () => request<ImdSweepStatus>('/imd-sweep/clear', { method: 'POST' }),
  getImdSweepStatus: () => request<ImdSweepStatus>('/imd-sweep/status'),
  saveImdSweep: (req: SaveRunRequest) =>
    request<{ id: number }>('/imd-sweep/save', { method: 'POST', body: JSON.stringify(req) }),

  // The impedance measurement. The same five verbs as every other runner; a stored result is read
  // back through getResponseTraces, because impedance stores its curves in the same response_trace
  // rows (with different `kind` strings and dB-relative-to-1-ohm magnitudes).
  // The application configuration, which lives in its own database. GET returns defaults rather
  // than 404 on a machine that has never calibrated, so no caller needs a special case.
  getImpedanceFixture: () => request<ImpedanceFixtureConfig>('/config/impedance-fixture'),

  setImpedanceFixture: (fixture: ImpedanceFixtureConfig) =>
    request<ImpedanceFixtureConfig>('/config/impedance-fixture', {
      method: 'PUT',
      body: JSON.stringify(fixture),
    }),

  clearImpedanceFixture: () =>
    request<ImpedanceFixtureConfig>('/config/impedance-fixture', { method: 'DELETE' }),

  getUiLayout: () => request<UiLayoutConfig>('/config/ui-layout'),
  getRailPins: () => request<RailPinsConfig>('/config/rail-pins'),
  getChartHeight: () => request<ChartHeightConfig>('/config/chart-height'),
  getLineStyles: () => request<LineStylesConfig>('/config/line-styles'),

  getReportSettings: () => request<ReportSettingsConfig>('/config/report-settings'),

  setReportSettings: (settings: ReportSettingsConfig) =>
    request<ReportSettingsConfig>('/config/report-settings', { method: 'PUT', body: JSON.stringify(settings) }),

  /**
   * The rendered PDF. Not `request`, which reads the body as JSON; and a POST rather than a GET link
   * because the body is the whole document, chart PNGs included.
   */
  renderReportPdf: async (document: ReportDocument): Promise<Blob> => {
    const response = await fetch('/api/reports/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(document),
    })
    if (!response.ok) {
      const body = await response.text()
      // The same sentence an ApiError would carry -- this one call reads the response itself (it
      // wants a Blob), so it cannot go through `request`.
      throw new Error(apiErrorMessage(response.status, body))
    }
    return response.blob()
  },

  setUiLayout: (layout: UiLayoutConfig) =>
    request<UiLayoutConfig>('/config/ui-layout', { method: 'PUT', body: JSON.stringify(layout) }),
  setRailPins: (pins: RailPinsConfig) =>
    request<RailPinsConfig>('/config/rail-pins', { method: 'PUT', body: JSON.stringify(pins) }),
  setChartHeight: (heights: ChartHeightConfig) =>
    request<ChartHeightConfig>('/config/chart-height', { method: 'PUT', body: JSON.stringify(heights) }),
  setLineStyles: (styles: LineStylesConfig) =>
    request<LineStylesConfig>('/config/line-styles', { method: 'PUT', body: JSON.stringify(styles) }),

  getCaptureDelay: () => request<CaptureDelayConfig>('/config/capture-delay'),
  getMainsFrequency: () => request<MainsFrequencyConfig>('/config/mains-frequency'),

  getUserWeighting: () => request<UserWeightingResponse>('/config/weighting'),

  /** The combined weighting curve in effect, log-spaced over [loHz, hiHz] — for the chart's overlay. */
  getWeightingCurve: (loHz: number, hiHz: number, points = 400) =>
    request<WeightingCurveResponse>(`/acquisition/weighting-curve?loHz=${loHz}&hiHz=${hiHz}&points=${points}`),

  /** Reads and parses a "frequency, dB" file on the server's machine into user weighting slot 1 or 2. */
  importUserWeighting: (slot: 1 | 2, path: string) =>
    request<UserWeightingResponse>(`/config/weighting/${slot}/import`, { method: 'POST', body: JSON.stringify({ path }) }),

  clearUserWeighting: (slot: 1 | 2) => request<UserWeightingResponse>(`/config/weighting/${slot}`, { method: 'DELETE' }),

  setCaptureDelay: (config: CaptureDelayConfig) =>
    request<CaptureDelayConfig>('/config/capture-delay', { method: 'PUT', body: JSON.stringify(config) }),
  setMainsFrequency: (config: MainsFrequencyConfig) =>
    request<MainsFrequencyConfig>('/config/mains-frequency', { method: 'PUT', body: JSON.stringify(config) }),

  getOutputConnection: () => request<OutputConnectionConfig>('/config/output-connection'),
  setOutputConnection: (config: OutputConnectionConfig) =>
    request<OutputConnectionConfig>('/config/output-connection', { method: 'PUT', body: JSON.stringify(config) }),

  getExternalGain: () => request<ExternalGainConfig>('/config/external-gain'),
  setExternalGain: (config: ExternalGainConfig) =>
    request<ExternalGainConfig>('/config/external-gain', { method: 'PUT', body: JSON.stringify(config) }),

  startImpedance: (req: ImpedanceStartRequest) =>
    request<ImpedanceStarted>('/impedance/start', { method: 'POST', body: JSON.stringify(req) }),

  cancelImpedance: () => request<ImpedanceStatus>('/impedance/cancel', { method: 'POST' }),

  clearImpedance: () => request<ImpedanceStatus>('/impedance/clear', { method: 'POST' }),

  /** Parks this runner's curves under the measurement being left and hands back the arriving one's — see `setFrequencyResponseOwner`. */
  setImpedanceOwner: (owner: string | null) =>
    request<ImpedanceStatus>('/impedance/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  getImpedanceStatus: () => request<ImpedanceStatus>('/impedance/status'),

  saveImpedance: (req: SaveRunRequest) =>
    request<{ id: number }>('/impedance/save', { method: 'POST', body: JSON.stringify(req) }),

  // Output impedance / damping factor — mirrors Tonebench.App/Endpoints/OutputImpedanceEndpoints.cs.
  startOutputImpedance: (req: OutputImpedanceStartRequest) =>
    request<OutputImpedanceStarted>('/output-impedance/start', { method: 'POST', body: JSON.stringify(req) }),

  /** Resumes a run waiting for the load to be changed — the CONTINUE button. A 409 at any other time. */
  continueOutputImpedance: () => request<OutputImpedanceStatus>('/output-impedance/continue', { method: 'POST' }),

  cancelOutputImpedance: () => request<OutputImpedanceStatus>('/output-impedance/cancel', { method: 'POST' }),

  clearOutputImpedance: () => request<OutputImpedanceStatus>('/output-impedance/clear', { method: 'POST' }),

  /** Parks this runner's curve under the measurement being left and hands back the arriving one's — see `setFrequencyResponseOwner`. */
  setOutputImpedanceOwner: (owner: string | null) =>
    request<OutputImpedanceStatus>('/output-impedance/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  getOutputImpedanceStatus: () => request<OutputImpedanceStatus>('/output-impedance/status'),

  saveOutputImpedance: (req: SaveRunRequest) =>
    request<{ id: number }>('/output-impedance/save', { method: 'POST', body: JSON.stringify(req) }),

  startFrequencyResponse: (req: FrequencyResponseStartRequest) =>
    request<FrequencyResponseStarted>('/frequency-response/start', { method: 'POST', body: JSON.stringify(req) }),

  cancelFrequencyResponse: () =>
    request<FrequencyResponseStatus>('/frequency-response/cancel', { method: 'POST' }),

  clearFrequencyResponse: () =>
    request<FrequencyResponseStatus>('/frequency-response/clear', { method: 'POST' }),

  // Carries the finished curves, not just a counter — how a browser that reloaded mid-measurement
  // redraws what was measured instead of having to run it again.
  getFrequencyResponseStatus: () => request<FrequencyResponseStatus>('/frequency-response/status'),

  /**
   * Hands this runner the measurement its curves belong to — the liveOwner key, or null for none.
   * Posted when the screen that draws it is arrived at: the runner parks the run it holds under the
   * measurement that made it and hands back whatever the arriving one had parked, which is what
   * makes clicking a measurement away and back non-destructive. The answer is the status to redraw.
   * Every runner has one of these; see FrequencyResponseRunner.SwitchOwner and RunParking.
   */
  setFrequencyResponseOwner: (owner: string | null) =>
    request<FrequencyResponseStatus>('/frequency-response/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  saveFrequencyResponse: (req: SaveRunRequest) =>
    request<{ id: number }>('/frequency-response/save', { method: 'POST', body: JSON.stringify(req) }),

  // Re-finds the corners of the traces on screen against a new reference; the rebuilt traces
  // arrive over the stream like a pass's, and the status is returned for whoever wants it.
  setFrequencyResponseBandwidthReference: (req: BandwidthReferenceRequest) =>
    request<FrequencyResponseStatus>('/frequency-response/bandwidth-reference', { method: 'PUT', body: JSON.stringify(req) }),

  // The stepped-sine Bode plot. Deliberately the same five verbs and the same status payload as the
  // chirp above: the two produce identical data and the browser drives them through one store.
  startSteppedResponse: (req: SteppedResponseStartRequest) =>
    request<SteppedResponseStarted>('/stepped-response/start', { method: 'POST', body: JSON.stringify(req) }),

  cancelSteppedResponse: () =>
    request<FrequencyResponseStatus>('/stepped-response/cancel', { method: 'POST' }),

  clearSteppedResponse: () =>
    request<FrequencyResponseStatus>('/stepped-response/clear', { method: 'POST' }),

  getSteppedResponseStatus: () => request<FrequencyResponseStatus>('/stepped-response/status'),

  /** Parks this runner's curves under the measurement being left and hands back the arriving one's — see `setFrequencyResponseOwner`. */
  setSteppedResponseOwner: (owner: string | null) =>
    request<FrequencyResponseStatus>('/stepped-response/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  saveSteppedResponse: (req: SaveRunRequest) =>
    request<{ id: number }>('/stepped-response/save', { method: 'POST', body: JSON.stringify(req) }),

  setSteppedResponseBandwidthReference: (req: BandwidthReferenceRequest) =>
    request<FrequencyResponseStatus>('/stepped-response/bandwidth-reference', { method: 'PUT', body: JSON.stringify(req) }),

  // Clock drift: a bench property rather than a measurement, so it saves nothing and lives beside
  // the sound card settings. Polled -- a reading lands about once a second.
  startClockDrift: (req: ClockDriftRequest) =>
    request<ClockDriftStatus>('/clock-drift/start', { method: 'POST', body: JSON.stringify(req) }),

  cancelClockDrift: () => request<ClockDriftStatus>('/clock-drift/cancel', { method: 'POST' }),

  clearClockDrift: () => request<ClockDriftStatus>('/clock-drift/clear', { method: 'POST' }),

  getClockDriftStatus: () => request<ClockDriftStatus>('/clock-drift/status'),

  // Crosstalk: the stepped sweep's mechanics with one output muted, so the same status payload and
  // the same store — its own endpoints because it is its own runner (two passes, two traces).
  startCrosstalk: (req: CrosstalkStartRequest) =>
    request<CrosstalkStarted>('/crosstalk/start', { method: 'POST', body: JSON.stringify(req) }),

  cancelCrosstalk: () => request<FrequencyResponseStatus>('/crosstalk/cancel', { method: 'POST' }),

  clearCrosstalk: () => request<FrequencyResponseStatus>('/crosstalk/clear', { method: 'POST' }),

  getCrosstalkStatus: () => request<FrequencyResponseStatus>('/crosstalk/status'),

  /** Parks this runner's curves under the measurement being left and hands back the arriving one's — see `setFrequencyResponseOwner`. */
  setCrosstalkOwner: (owner: string | null) =>
    request<FrequencyResponseStatus>('/crosstalk/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  saveCrosstalk: (req: SaveRunRequest) =>
    request<{ id: number }>('/crosstalk/save', { method: 'POST', body: JSON.stringify(req) }),

  // Potentiometer tracking: runs until stopped, so its status is read by a long poll rather than
  // a progress frame -- see usePotTracking.
  startPotTracking: (req: PotTrackingStartRequest) =>
    request<PotTrackingStarted>('/pot-tracking/start', { method: 'POST', body: JSON.stringify(req) }),

  /** The setup steps of a run and no tracking: each channel's gain re the generator, for the Stored reference mode. */
  capturePotTrackingReference: (req: PotTrackingStartRequest) =>
    request<PotTrackingStoredReference>('/pot-tracking/capture-reference', { method: 'POST', body: JSON.stringify(req) }),

  cancelPotTracking: () => request<PotTrackingStatus>('/pot-tracking/cancel', { method: 'POST' }),

  clearPotTracking: () => request<PotTrackingStatus>('/pot-tracking/clear', { method: 'POST' }),

  getPotTrackingStatus: () => request<PotTrackingStatus>('/pot-tracking/status'),

  /**
   * The status, held by the analyzer until it changes past `after` or `waitMs` passes. Resolves
   * undefined for the empty answer a request let go of gets.
   */
  pollPotTracking: (after: number | null, waitMs: number, signal?: AbortSignal) =>
    request<PotTrackingPollResponse | undefined>(
      `/pot-tracking/poll${after === null ? '' : `?after=${after}&waitMs=${waitMs}`}`,
      { signal },
    ),

  /** Parks this runner's run under the measurement being left and hands back the arriving one's — see `setFrequencyResponseOwner`. */
  setPotTrackingOwner: (owner: string | null) =>
    request<PotTrackingStatus>('/pot-tracking/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  savePotTracking: (req: SaveRunRequest) =>
    request<{ id: number }>('/pot-tracking/save', { method: 'POST', body: JSON.stringify(req) }),

  getStoredPotTracking: (measurementId: number) =>
    request<PotTrackingStoredResult>(`/measurements/${measurementId}/pot-tracking`),

  // The monitor: a long poll like pot tracking's, which also carries only the readings the client
  // has not seen (`since`) -- an hour at a reading a second is 3600 of them.
  startMonitor: (req: MonitorStartRequest) =>
    request<MonitorStarted>('/monitor/start', { method: 'POST', body: JSON.stringify(req) }),

  cancelMonitor: () => request<MonitorStatus>('/monitor/cancel', { method: 'POST' }),

  clearMonitor: () => request<MonitorStatus>('/monitor/clear', { method: 'POST' }),

  getMonitorStatus: () => request<MonitorStatus>('/monitor/status'),

  pollMonitor: (after: number | null, waitMs: number, since: number, signal?: AbortSignal) =>
    request<MonitorPollResponse | undefined>(
      `/monitor/poll?since=${since}${after === null ? '' : `&after=${after}&waitMs=${waitMs}`}`,
      { signal },
    ),

  setMonitorOwner: (owner: string | null) =>
    request<MonitorStatus>('/monitor/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  saveMonitor: (req: SaveRunRequest) =>
    request<{ id: number }>('/monitor/save', { method: 'POST', body: JSON.stringify(req) }),

  getStoredMonitor: (measurementId: number) =>
    request<MonitorStoredResult>(`/measurements/${measurementId}/monitor`),

  // Input-referred noise: a long poll on a change stamp carrying the whole status, a run's curves
  // being a few hundred numbers; Continue ends each of its pauses.
  startInputNoise: (req: InputNoiseStartRequest) =>
    request<InputNoiseStarted>('/input-noise/start', { method: 'POST', body: JSON.stringify(req) }),

  continueInputNoise: () => request<InputNoiseStatus>('/input-noise/continue', { method: 'POST' }),

  cancelInputNoise: () => request<InputNoiseStatus>('/input-noise/cancel', { method: 'POST' }),

  clearInputNoise: () => request<InputNoiseStatus>('/input-noise/clear', { method: 'POST' }),

  getInputNoiseStatus: () => request<InputNoiseStatus>('/input-noise/status'),

  pollInputNoise: (after: number | null, waitMs: number, signal?: AbortSignal) =>
    request<InputNoisePollResponse | undefined>(
      `/input-noise/poll${after === null ? '' : `?after=${after}&waitMs=${waitMs}`}`,
      { signal },
    ),

  setInputNoiseOwner: (owner: string | null) =>
    request<InputNoiseStatus>('/input-noise/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  saveInputNoise: (req: SaveRunRequest) =>
    request<{ id: number }>('/input-noise/save', { method: 'POST', body: JSON.stringify(req) }),

  getStoredInputNoise: (measurementId: number) =>
    request<InputNoiseStoredResult>(`/measurements/${measurementId}/input-noise`),

  // CMRR: input noise's shape -- a long poll on a change stamp carrying the whole status, and
  // Continue ending its one pause.
  startCmrr: (req: CmrrStartRequest) =>
    request<CmrrStarted>('/cmrr/start', { method: 'POST', body: JSON.stringify(req) }),

  continueCmrr: () => request<CmrrStatus>('/cmrr/continue', { method: 'POST' }),

  cancelCmrr: () => request<CmrrStatus>('/cmrr/cancel', { method: 'POST' }),

  clearCmrr: () => request<CmrrStatus>('/cmrr/clear', { method: 'POST' }),

  getCmrrStatus: () => request<CmrrStatus>('/cmrr/status'),

  pollCmrr: (after: number | null, waitMs: number, signal?: AbortSignal) =>
    request<CmrrPollResponse | undefined>(
      `/cmrr/poll${after === null ? '' : `?after=${after}&waitMs=${waitMs}`}`,
      { signal },
    ),

  setCmrrOwner: (owner: string | null) =>
    request<CmrrStatus>('/cmrr/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  saveCmrr: (req: SaveRunRequest) =>
    request<{ id: number }>('/cmrr/save', { method: 'POST', body: JSON.stringify(req) }),

  getStoredCmrr: (measurementId: number) =>
    request<CmrrStoredResult>(`/measurements/${measurementId}/cmrr`),

  // Wow and flutter: the same long poll, the whole status each time -- the analysis is redone over
  // the whole run on every pass, so there is nothing to send by increments.
  startWowFlutter: (req: WowFlutterStartRequest) =>
    request<WowFlutterStarted>('/wow-flutter/start', { method: 'POST', body: JSON.stringify(req) }),

  cancelWowFlutter: () => request<WowFlutterStatus>('/wow-flutter/cancel', { method: 'POST' }),

  clearWowFlutter: () => request<WowFlutterStatus>('/wow-flutter/clear', { method: 'POST' }),

  getWowFlutterStatus: () => request<WowFlutterStatus>('/wow-flutter/status'),

  pollWowFlutter: (after: number | null, waitMs: number, signal?: AbortSignal) =>
    request<WowFlutterPollResponse | undefined>(
      `/wow-flutter/poll${after === null ? '' : `?after=${after}&waitMs=${waitMs}`}`,
      { signal },
    ),

  setWowFlutterOwner: (owner: string | null) =>
    request<WowFlutterStatus>('/wow-flutter/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  saveWowFlutter: (req: SaveRunRequest) =>
    request<{ id: number }>('/wow-flutter/save', { method: 'POST', body: JSON.stringify(req) }),

  getStoredWowFlutter: (measurementId: number) =>
    request<WowFlutterStoredResult>(`/measurements/${measurementId}/wow-flutter`),

  // The oscilloscope. The usual six verbs plus `getOscilloscopeRecord`, which is this one's own:
  // the samples do not travel on the socket at all. One second of 192 kS/s stereo is 1.5 MB and
  // the broadcast hub's per-client queue is 64 frames deep, so the chart fetches the slice it is
  // looking at instead -- and a window tight enough comes back as the waveform rather than as
  // min/max columns.
  startOscilloscope: (req: OscilloscopeStartRequest) =>
    request<OscilloscopeStarted>('/oscilloscope/start', { method: 'POST', body: JSON.stringify(req) }),

  /**
   * New settings for the capture already running, applied without stopping it.
   *
   * <p>The same body as a start, minus the generator, which this route refuses rather than ignores.
   * It is not guarded by <code>MeasurementRunGuard</code> — a retune is not a start, and "another
   * measurement is still running" is exactly the answer a turned knob must never get.</p>
   */
  retuneOscilloscope: (req: OscilloscopeStartRequest) =>
    request<OscilloscopeStatus>('/oscilloscope/retune', { method: 'POST', body: JSON.stringify(req) }),

  cancelOscilloscope: () => request<OscilloscopeStatus>('/oscilloscope/cancel', { method: 'POST' }),

  /**
   * A record now, without waiting for a trigger — a bench scope's Force Trig.
   *
   * <p>For a Normal or Single run on a level nothing is crossing. The record arrives a block later,
   * flagged forced, and is drawn with the chart's "Untriggered" badge; the run then goes on as it
   * was. 409 when nothing is running.</p>
   */
  forceOscilloscopeTrigger: () => request<OscilloscopeStatus>('/oscilloscope/force', { method: 'POST' }),

  clearOscilloscope: () => request<OscilloscopeStatus>('/oscilloscope/clear', { method: 'POST' }),

  getOscilloscopeStatus: () => request<OscilloscopeStatus>('/oscilloscope/status'),

  /** Parks this runner's record under the measurement being left and hands back the arriving one's. */
  setOscilloscopeOwner: (owner: string | null) =>
    request<OscilloscopeStatus>('/oscilloscope/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  saveOscilloscope: (req: SaveRunRequest) =>
    request<{ id: number }>('/oscilloscope/save', { method: 'POST', body: JSON.stringify(req) }),

  /**
   * The record on hand, cut to `fromS`..`toS` if given and to the whole capture if not.
   *
   * No window is the overview the zoom strip is drawn from; a window is the main plot's. Null when
   * nothing has been captured yet, which is the state the screen opens in.
   */
  getOscilloscopeRecord: (
    window?: { fromS: number; toS: number },
    maxColumns?: number,
    gate?: { fromS: number; toS: number },
    residual?: boolean,
    /** The two math channels, each `operation:sourceA:sourceB`, or null for off. */
    maths?: readonly (string | null)[],
    xy?: boolean,
    eye?: boolean,
    marginSamples?: number,
  ) => {
    const query = scopeFetchQuery({ window, maxColumns, gate, residual, maths, xy, eye, marginSamples })
    const suffix = query.size > 0 ? `?${query}` : ''
    return request<ScopeRecordResponse | null>(`/oscilloscope/record${suffix}`)
  },

  /**
   * The same slice, asked for by a client that says what it holds and will wait for something newer.
   *
   * <p>What a <em>running</em> scope uses in place of the status poll and the record fetch — see
   * scope/recordPump.ts for the loop and for what the pair cost. `after` and `afterTaken` are the
   * stamp and the record counter last seen; `have` is the record on screen, so an answer that is
   * only news about the status does not carry the picture again; `overview` asks for the whole
   * record beside a window, for the zoom strip.</p>
   *
   * <p>Takes a signal because a parked request has to be let go of the moment a control moves: the
   * client then wants an answer for the new window, not the next record through the old one.
   * Resolves undefined for the empty answer the analyzer gives a request it saw abandoned.</p>
   */
  pollOscilloscope: (
    params: ScopeFetchParams,
    wait: { after: number | null; afterTaken: number | null; have: number | null; overview: boolean; waitMs: number },
    signal?: AbortSignal,
  ) => {
    const query = scopeFetchQuery(params)
    if (wait.after !== null) {
      query.set('after', String(wait.after))
      query.set('waitMs', String(wait.waitMs))
      if (wait.afterTaken !== null) query.set('afterTaken', String(wait.afterTaken))
    }
    if (wait.have !== null) query.set('have', String(wait.have))
    if (wait.overview) query.set('overview', 'true')
    return request<ScopePollResponse | undefined>(`/oscilloscope/poll?${query}`, { signal })
  },

  /**
   * The in-path filter's own magnitude response, for the display rail's preview.
   *
   * Asked of the analyzer rather than computed here, for the reason every reading on this screen
   * is: two implementations of one filter drift, and a preview that is not the filter is worse
   * than no preview. A pure function of the spec and the rate, so it answers before anything has
   * been captured.
   */
  /**
   * A stored oscilloscope capture, cut to the same window as the live one — a reference trace.
   *
   * <p>It answers in the <em>same shape</em> as the live record, which is the point: a reference
   * is then not a second kind of object the chart has to learn, it is a record drawn by the code
   * that draws the record. The window is passed so the two are cut from the same stretch of time;
   * a reference of a different moment would be a comparison of two different things. The display
   * path needs no such argument — it is the record's own mean and nothing else since the coupling
   * went on 2026-11-27, so both ends of the comparison are read the same way by construction.</p>
   */
  getStoredScopeRecord: (
    resultId: number,
    window?: { fromS: number; toS: number },
    maxColumns?: number,
  ) => {
    const query = new URLSearchParams()
    if (window) {
      query.set('fromS', String(window.fromS))
      query.set('toS', String(window.toS))
    }
    if (maxColumns !== undefined) query.set('maxColumns', String(maxColumns))
    const suffix = query.size > 0 ? `?${query}` : ''
    return request<ScopeRecordResponse | null>(`/measurements/${resultId}/scope-record${suffix}`)
  },

  // The impulse response. The same five verbs as the two response measurements above, plus the
  // loopback calibration sub-resource — capturing one has a physical precondition (patch the
  // generator output straight back to the input) and produces a calibration, not a result.
  startImpulseResponse: (req: ImpulseResponseStartRequest) =>
    request<ImpulseResponseStarted>('/impulse-response/start', { method: 'POST', body: JSON.stringify(req) }),

  cancelImpulseResponse: () =>
    request<ImpulseResponseStatus>('/impulse-response/cancel', { method: 'POST' }),

  clearImpulseResponse: () =>
    request<ImpulseResponseStatus>('/impulse-response/clear', { method: 'POST' }),

  getImpulseResponseStatus: () => request<ImpulseResponseStatus>('/impulse-response/status'),

  /** Parks this runner's impulse under the measurement being left and hands back the arriving one's — see `setFrequencyResponseOwner`. */
  setImpulseResponseOwner: (owner: string | null) =>
    request<ImpulseResponseStatus>('/impulse-response/owner', { method: 'POST', body: JSON.stringify({ owner }) }),

  saveImpulseResponse: (req: SaveRunRequest) =>
    request<{ id: number }>('/impulse-response/save', { method: 'POST', body: JSON.stringify(req) }),

  listLoopbackReferences: () =>
    request<{ references: LoopbackReferenceInfo[] }>('/impulse-response/reference'),

  captureLoopbackReference: (req: ImpulseReferenceCaptureRequest) =>
    request<LoopbackReferenceInfo>('/impulse-response/reference/capture', {
      method: 'POST',
      body: JSON.stringify(req),
    }),

  deleteLoopbackReference: (id: number) =>
    request<void>(`/impulse-response/reference/${id}`, { method: 'DELETE' }),

  // The two decay surfaces. POSTs because they carry an analysis, and separate from the status
  // because they are questions put to the record already captured — changing one redraws rather
  // than re-measures.
  computeImpulseCsd: (req: ImpulseCsdRequest) =>
    request<DecaySurface>('/impulse-response/decay/csd', { method: 'POST', body: JSON.stringify(req) }),

  computeImpulseBurstDecay: (req: ImpulseBurstDecayRequest) =>
    request<DecaySurface>('/impulse-response/decay/burst', { method: 'POST', body: JSON.stringify(req) }),

  // The step response and the energy decay of the impulse on screen, and of a stored result. GETs:
  // neither takes a setting.
  getImpulseStep: () => request<StepResponseJson>('/impulse-response/step'),
  getImpulseEnergyDecay: () => request<EnergyDecayJson>('/impulse-response/energy-decay'),
  getStoredImpulseStep: (measurementId: number) => request<StepResponseJson>(`/measurements/${measurementId}/step`),
  getStoredImpulseEnergyDecay: (measurementId: number) =>
    request<EnergyDecayJson>(`/measurements/${measurementId}/energy-decay`),

  getStoredImpulse: (measurementId: number) =>
    request<StoredImpulseResult>(`/measurements/${measurementId}/impulse`),

  /** The stored impulse as the chart draws it — gated and windowed server-side by the runner's own code. */
  getStoredImpulseTrace: (measurementId: number) =>
    request<StoredImpulseTraceResponse>(`/measurements/${measurementId}/impulse-trace`),

  /** The two decay surfaces of a stored result, from its stored IR — the same analyses the live endpoints run on the runner's. */
  computeStoredImpulseCsd: (measurementId: number, req: ImpulseCsdRequest) =>
    request<DecaySurface>(`/measurements/${measurementId}/decay/csd`, { method: 'POST', body: JSON.stringify(req) }),

  computeStoredImpulseBurstDecay: (measurementId: number, req: ImpulseBurstDecayRequest) =>
    request<DecaySurface>(`/measurements/${measurementId}/decay/burst`, { method: 'POST', body: JSON.stringify(req) }),

  getStoredResponse: (measurementId: number) =>
    request<StoredResponseTracesResponse>(`/measurements/${measurementId}/response-traces`),

  // Answers for any result; a kind that stores no per-point captures (a chirp, or a stepped run
  // saved before they were recorded) comes back with an empty list rather than a 404.
  getStoredResponsePreviews: (measurementId: number) =>
    request<StoredResponsePreviewsResponse>(`/measurements/${measurementId}/response-previews`),

  getUpdateStatus: () => request<UpdateStatus>('/update-check'),

  // The about dialog's version, and deliberately not `getUpdateStatus().currentVersion`: the update
  // check is opt-out (an air-gapped bench machine turns it off in Configuration) and short-circuits
  // before it ever fills that field in, which would leave the about dialog blank on exactly the
  // machines least able to look the version up elsewhere. This one touches no network.
  getAppInfo: () => request<AppIdentity>('/app'),

  /** What is on this machine for a report to carry, so the dialog can say so before it builds one. */
  getIssueReportContents: () => request<IssueReportContents>('/issue-report'),

  /**
   * Builds the zip. It is written to a folder on the machine rather than returned as a body — with
   * the recordings box ticked it is hundreds of megabytes, which is not a thing to pull through a
   * Blob, and a file in a known folder is still there tomorrow when the user gets round to
   * attaching it. The result says where, and `issueReportDownloadUrl` turns that into a link.
   */
  buildIssueReport: (request_: IssueReportRequest) =>
    request<IssueReportResult>('/issue-report', { method: 'POST', body: JSON.stringify(request_) }),

  openIssueReportFolder: () => request<void>('/issue-report/open-folder', { method: 'POST' }),
}

export interface IssueReportRequest {
  answers: { id: string; question: string; answer: string }[]
  screenshotPngBase64?: string | null
  logDays: number
  includeDiagnostics: boolean
  includeRecordings: boolean
  includeSettings: boolean
  /** Everything the browser knows and the server cannot — see IssueReportService's `client` block. */
  clientStateJson?: string | null
}

export interface IssueReportResult {
  fileName: string
  path: string
  bytes: number
  included: string[]
  warnings: string[]
}

/** The download link for a finished report. A plain href, so the browser's own download handles it. */
export function issueReportDownloadUrl(fileName: string): string {
  return `/api/issue-report/download?name=${encodeURIComponent(fileName)}`
}
