// The set of measurement kinds the app can create — one entry per backend `MeasurementType.kind`
// value. New kinds get a new entry here plus a matching case in MeasurementKindIcon.vue, and
// immediately show up in the "new measurement" picker — under the section their `group` names, in
// the accent `tone` their card's icon chip is drawn in.
export interface MeasurementKindMeta {
  kind: string
  label: string
  description: string
  /** Which section of the "new measurement" picker it is listed under. */
  group: MeasurementKindGroupId
  /** Its accent hue in that picker — the colour of the round icon chip on its card. */
  tone: MeasurementKindTone
}

/**
 * The accent hues the picker draws from. Each one is a pair of CSS variables defined once in
 * `style.css` (`--kind-<tone>-chip-bg` / `-fg`) with a dark counterpart, rather than a Tailwind
 * class pair per card: the values are the design's own, they belong to no Tailwind scale, and a
 * colour spelled in a template would need a `dark:` twin beside it in ten places.
 */
export type MeasurementKindTone =
  | 'blue'
  | 'violet'
  | 'pink'
  | 'orange'
  | 'cyan'
  | 'red'
  | 'indigo'
  | 'teal'
  | 'amber'
  | 'green'
  /** Not an accent: for a section that is deliberately not one of the named things beside it. */
  | 'slate'

/**
 * The six hues a *group badge* is drawn in — deliberately a subset of the card tones, because a
 * badge needs three values rather than two (it carries a border in the dark theme) and only these
 * six are defined. A new group reaching for a tone outside this set fails to compile instead of
 * rendering a transparent badge.
 *
 * <p>Four until 2026-11-20, when the oscilloscope's three pickers took the same heading: its
 * sections run to five in one tab, so red and green were defined by the same formula as the rest
 * (a tint of the accent in the dark theme, the Tailwind 100/700 pair in the light one).</p>
 */
export type MeasurementGroupTone = Extract<
  MeasurementKindTone,
  'orange' | 'blue' | 'teal' | 'violet' | 'red' | 'green' | 'slate'
>

export type MeasurementKindGroupId = 'distortion' | 'response' | 'impedance' | 'channels'

export interface MeasurementKindGroup {
  id: MeasurementKindGroupId
  label: string
  tone: MeasurementGroupTone
}

/** The picker's sections, in the order they are shown. */
export const MEASUREMENT_KIND_GROUPS: MeasurementKindGroup[] = [
  { id: 'distortion', label: 'Distortion', tone: 'orange' },
  { id: 'response', label: 'Frequency & time response', tone: 'blue' },
  { id: 'impedance', label: 'Impedance', tone: 'teal' },
  { id: 'channels', label: 'Channels', tone: 'violet' },
]

/**
 * The picker's contents: the groups in `MEASUREMENT_KIND_GROUPS` order, each holding its kinds in
 * `MEASUREMENT_KINDS` order, with empty groups dropped — a badge reading "0" beside a section with
 * nothing in it is worse than no section.
 *
 * A function rather than a shape maintained by hand, and exported so it can be tested: nothing in a
 * `.vue` is testable here, and the thing that breaks silently is a kind added to `MEASUREMENT_KINDS`
 * and left out of the picker. `groupedMeasurementKinds` cannot lose one — every kind carries its
 * group — and `kinds.test.ts` pins that every kind comes back exactly once.
 */
export function groupedMeasurementKinds(
  kinds: MeasurementKindMeta[] = MEASUREMENT_KINDS,
): { group: MeasurementKindGroup; kinds: MeasurementKindMeta[] }[] {
  return MEASUREMENT_KIND_GROUPS.map((group) => ({ group, kinds: kinds.filter((k) => k.group === group.id) })).filter(
    (section) => section.kinds.length > 0,
  )
}

/** Mirrors MeasurementSaveService.ThdVsFrequencyKind — a sweep of frequencies at one drive level. */
export const THD_VS_FREQUENCY_KIND = 'ThdVsFrequency'

/** Mirrors MeasurementSaveService.ThdVsAmplitudeKind — a sweep of drive levels at one frequency. */
export const THD_VS_AMPLITUDE_KIND = 'ThdVsAmplitude'

/** Mirrors MeasurementSaveService.ImdVsAmplitudeKind — a two-tone pair stepped through drive levels, plotting intermodulation. */
export const IMD_VS_AMPLITUDE_KIND = 'ImdVsAmplitude'

/** Mirrors MeasurementSaveService.FrequencyResponseKind — a chirp-driven frequency response. */
export const FREQUENCY_RESPONSE_KIND = 'FrequencyResponse'

/** Mirrors MeasurementSaveService.SteppedResponseKind — a stepped-sine Bode plot. */
export const STEPPED_RESPONSE_KIND = 'SteppedResponse'

/** Mirrors MeasurementSaveService.ImpulseResponseKind — a chirp-driven impulse response. */
export const IMPULSE_RESPONSE_KIND = 'ImpulseResponse'

/** Mirrors MeasurementSaveService.ImpedanceKind — impedance against frequency through a reference resistor. */
export const IMPEDANCE_KIND = 'Impedance'

/** Mirrors MeasurementSaveService.CrosstalkKind — one channel driven with a stepped sine, the other input read. */
export const CROSSTALK_KIND = 'Crosstalk'

/** Mirrors MeasurementSaveService.OutputImpedanceKind — an amplifier's output impedance and damping factor by the load-step method. */
export const OUTPUT_IMPEDANCE_KIND = 'OutputImpedance'

/** Mirrors MeasurementSaveService.PotTrackingKind — a stereo volume control's tracking error, read while it is turned by hand. */
export const POT_TRACKING_KIND = 'PotTracking'

/** Mirrors MeasurementSaveService.MonitorKind — a DUT's level, distortion and noise logged against time while it warms up or drifts. */
export const MONITOR_KIND = 'Monitor'

/** Mirrors MeasurementSaveService.InputNoiseKind — a DUT's noise referred to its input through its own measured gain. */
export const INPUT_NOISE_KIND = 'InputNoise'

/** Mirrors MeasurementSaveService.CmrrKind — a balanced input's common-mode rejection against frequency. */
export const CMRR_KIND = 'Cmrr'

/** Mirrors MeasurementSaveService.WowFlutterKind — a test tone's speed error, wow and flutter. */
export const WOW_FLUTTER_KIND = 'WowFlutter'

/** Mirrors MeasurementSaveService.OscilloscopeKind — a triggered time-domain capture. */
export const OSCILLOSCOPE_KIND = 'Oscilloscope'

/** The kind name a single-FFT-capture result carries — used to scope the overlay budget and colors that are specific to the FFT Spectrum chart (see spectrumOverlayColors.ts). */
export const FFT_SPECTRUM_KIND = 'FFTSpectrum'

/**
 * Whether a kind's data is a run of sweep points rather than one spectrum. Mirrors
 * `MeasurementSaveService.IsSweepKind`, and is what every branch outside the two sweep screens
 * actually cares about: sweep results save through a different endpoint, load through
 * `getStoredSweep`, and draw a dashed run marker in the history checklist.
 */
export function isSweepKind(kind: string | null | undefined): boolean {
  return kind === THD_VS_FREQUENCY_KIND || kind === THD_VS_AMPLITUDE_KIND || kind === IMD_VS_AMPLITUDE_KIND
}

/**
 * Whether this sweep is the two-tone IMD one — its own runner, store and endpoints, and a chart
 * whose traces are IMD and IM2..IM5 rather than THD and D2..D5 (see imd/points.ts). Everything
 * else about it (the result shape, the history overlay, the report) is a sweep's.
 */
export function isImdSweepKind(kind: string | null | undefined): boolean {
  return kind === IMD_VS_AMPLITUDE_KIND
}

/**
 * Whether a sweep's x axis is a drive level rather than a frequency — the THD and IMD amplitude
 * sweeps both offer output V / output W / input V, and share the chart's level-axis handling.
 */
export function isAmplitudeSweepKind(kind: string | null | undefined): boolean {
  return kind === THD_VS_AMPLITUDE_KIND || kind === IMD_VS_AMPLITUDE_KIND
}

/**
 * Whether a kind's data is a set of frequency-response curves. Its own predicate rather than a third
 * arm of `isSweepKind`, mirroring `MeasurementSaveService.IsFrequencyResponseKind`: a response
 * result saves and loads through its own endpoints, and a kind that answered true to "is a sweep"
 * would be fetched as sweep points and come back empty.
 *
 * Both response kinds answer true, and that is the point of the predicate rather than an oversight:
 * a chirp and a stepped sine are acquired completely differently but produce the same curves, are
 * stored in the same rows, and are read back, exported and overlaid by exactly the same code. Only
 * the config panel and the start endpoint have to tell them apart — `isSteppedResponseKind` below.
 */
export function isFrequencyResponseKind(kind: string | null | undefined): boolean {
  return kind === FREQUENCY_RESPONSE_KIND || kind === STEPPED_RESPONSE_KIND
}

/** Whether this response is stepped rather than chirp-driven — which config panel to mount, and which endpoints to drive. */
export function isSteppedResponseKind(kind: string | null | undefined): boolean {
  return kind === STEPPED_RESPONSE_KIND
}

/**
 * Whether a kind's result is a crosstalk curve. Its own predicate rather than a third arm of
 * `isFrequencyResponseKind`, the impedance reasoning: the rows and the chart are the response's,
 * but the panel, the endpoints, the settings record and the report sections are its own.
 */
export function isCrosstalkKind(kind: string | null | undefined): boolean {
  return kind === CROSSTALK_KIND
}

/**
 * Whether a kind's result is a potentiometer-tracking run. Its own predicate and no family's: its
 * result is a list of records against time rather than a curve against frequency or a run of sweep
 * points, so every reader of either family would find nothing in it.
 */
export function isPotTrackingKind(kind: string | null | undefined): boolean {
  return kind === POT_TRACKING_KIND
}

/**
 * Whether a kind's result is a monitor run. Its own predicate for pot tracking's reason: a list of
 * readings against time, which no other family's reader can use.
 */
export function isMonitorKind(kind: string | null | undefined): boolean {
  return kind === MONITOR_KIND
}

/**
 * Whether a kind's result is an input-noise run. Its own predicate: densities and a gain against
 * frequency on two different grids, which no response reader can draw.
 */
export function isInputNoiseKind(kind: string | null | undefined): boolean {
  return kind === INPUT_NOISE_KIND
}

/**
 * Whether a kind's result is a CMRR run. Its own predicate: two gains and a lower-bound mark per
 * point, which no response reader can draw.
 */
export function isCmrrKind(kind: string | null | undefined): boolean {
  return kind === CMRR_KIND
}

/**
 * Whether a kind's result is a wow and flutter run. Its own predicate: the deviation signal is
 * stored like a waveform's samples, but it is a frequency and only the wow and flutter analysis
 * can read it.
 */
export function isWowFlutterKind(kind: string | null | undefined): boolean {
  return kind === WOW_FLUTTER_KIND
}

/**
 * Whether a kind's result is an output-impedance (damping factor) run. Its own predicate like
 * `isImpedanceKind`: the result's Zout row is an impedance curve, drawn by the impedance chart, but
 * it has its own runner, panel, store and report sections.
 */
export function isOutputImpedanceKind(kind: string | null | undefined): boolean {
  return kind === OUTPUT_IMPEDANCE_KIND
}

/**
 * Whether a kind's result is an impulse response. Mirrors
 * `MeasurementSaveService.IsImpulseResponseKind`, and deliberately <b>not</b> a third arm of
 * `isFrequencyResponseKind` even though an impulse-response result does carry the same gated
 * magnitude and phase curves. That predicate decides which start endpoint the UI drives and which
 * reader a stored result loads through, and an impulse response has more to read back than curves —
 * the impulse itself and the harmonic curves — so a kind answering true to it would load half a
 * measurement with no sign of the rest.
 */
export function isImpulseResponseKind(kind: string | null | undefined): boolean {
  return kind === IMPULSE_RESPONSE_KIND
}

/**
 * Whether a kind's result is an impedance curve. Mirrors `MeasurementSaveService.IsImpedanceKind`,
 * and its own predicate rather than a third arm of `isFrequencyResponseKind` for the same reason
 * `isImpulseResponseKind` is: impedance does store its curves in the same rows, but that predicate
 * also decides which start endpoint the UI drives, which settings record is written and how a result
 * is exported — and impedance differs in all three. What it shares is the storage, nothing else.
 */
/**
 * Whether a kind is a captured waveform.
 *
 * Its own predicate like every other, and emphatically not an arm of a curve family: a scope result
 * stores time-domain samples and no `response_trace` row at all, so a kind that answered true to
 * `isFrequencyResponseKind` would be read back through a table it has nothing in and draw an empty
 * chart.
 */
export function isOscilloscopeKind(kind: string | null | undefined): boolean {
  return kind === OSCILLOSCOPE_KIND
}

export function isImpedanceKind(kind: string | null | undefined): boolean {
  return kind === IMPEDANCE_KIND
}

export const MEASUREMENT_KINDS: MeasurementKindMeta[] = [
  {
    kind: 'FFTSpectrum',
    label: 'FFT analysis',
    description: 'Spectrum, THD, harmonics and noise floor from a single FFT capture.',
    group: 'distortion',
    tone: 'blue',
  },
  {
    kind: THD_VS_FREQUENCY_KIND,
    label: 'THD vs frequency',
    description: 'Steps a tone across the band and plots THD, D2–D5 and D6+ against frequency.',
    group: 'distortion',
    tone: 'violet',
  },
  {
    kind: THD_VS_AMPLITUDE_KIND,
    label: 'THD vs amplitude',
    description:
      'Steps the generator level at one fixed frequency and plots THD, D2–D5 and D6+ against output voltage, output power or input voltage.',
    group: 'distortion',
    tone: 'pink',
  },
  {
    kind: IMD_VS_AMPLITUDE_KIND,
    label: 'IMD vs amplitude',
    description:
      'Plays a two-tone pair (SMPTE, DIN or CCIF) and steps the drive level, plotting intermodulation distortion and its 2nd–5th order products against output voltage, output power or input voltage.',
    group: 'distortion',
    tone: 'orange',
  },
  {
    kind: FREQUENCY_RESPONSE_KIND,
    label: 'Frequency response',
    description:
      'Sweeps a chirp across the band and plots gain or level against frequency, with −1 dB and −3 dB bandwidth markers.',
    group: 'response',
    tone: 'cyan',
  },
  {
    kind: IMPULSE_RESPONSE_KIND,
    label: 'Impulse response',
    description:
      'Sweeps a chirp and deconvolves it to the impulse response, then reads a gated (reflection-free) magnitude and phase off it, plus harmonic distortion against frequency.',
    group: 'response',
    tone: 'red',
  },
  {
    kind: IMPEDANCE_KIND,
    label: 'Impedance',
    description:
      'Measures impedance against frequency through a series reference resistor, and plots magnitude in ohms with phase — for loudspeakers, crossovers, transformers and an amplifier\u2019s input impedance.',
    group: 'impedance',
    tone: 'teal',
  },
  {
    kind: STEPPED_RESPONSE_KIND,
    label: 'Stepped sine response',
    description:
      'Steps one tone at a time across the band and plots the same level, gain and phase curves — slower than the chirp, but nothing else is playing while each point is measured.',
    group: 'response',
    tone: 'indigo',
  },
  {
    kind: CROSSTALK_KIND,
    label: 'Crosstalk',
    description:
      'Drives one channel with a stepped sine and reads how much of it reaches the other input, in dB against frequency — left to right, right to left, or both in one run.',
    group: 'channels',
    tone: 'green',
  },
  {
    kind: CMRR_KIND,
    label: 'Common-mode rejection (CMRR)',
    description:
      'Measures a balanced input’s gain driven differentially, then again with its hot and cold tied together and driven alike, and plots how much of the common-mode signal it rejects, in dB against frequency.',
    group: 'channels',
    tone: 'teal',
  },
  {
    kind: WOW_FLUTTER_KIND,
    label: 'Wow & flutter',
    description:
      'Reads a 3150 Hz or 3000 Hz test tone from a record or tape and plots its speed against time: speed error, weighted wow & flutter (AES6 2σ and RMS), and the flutter spectrum that names the part turning at fault.',
    group: 'response',
    tone: 'amber',
  },
  {
    kind: MONITOR_KIND,
    label: 'Monitor (warm-up and drift)',
    description:
      'Holds one tone on (or the generator off) for minutes or hours and logs level, frequency, THD, THD+N, SNR, H2, H3 and noise at every interval — a valve amplifier warming up, a bias drifting, a thermal effect, read as curves against time.',
    group: 'distortion',
    tone: 'red',
  },
  {
    kind: INPUT_NOISE_KIND,
    label: 'Input-referred noise',
    description:
      'Measures a stage\u2019s gain against frequency, then its output noise with the input shorted, and divides one by the other — the noise density at its input, and the integrated and A-weighted figures a phono stage is quoted in.',
    group: 'distortion',
    tone: 'violet',
  },
  {
    kind: POT_TRACKING_KIND,
    label: 'Potentiometer tracking',
    description:
      'Plays a tone on both channels and follows both while you turn a stereo volume control by hand, plotting how far the two gangs disagree (left minus right, dB) against how far down the pot is.',
    group: 'channels',
    tone: 'orange',
  },
  {
    kind: OUTPUT_IMPEDANCE_KIND,
    label: 'Output impedance / damping factor',
    description:
      'Measures an amplifier\u2019s gain with the load connected and again with it removed, and plots its output impedance in ohms and damping factor against frequency.',
    group: 'impedance',
    tone: 'amber',
  },
  {
    kind: OSCILLOSCOPE_KIND,
    label: 'Oscilloscope',
    description:
      'Captures the waveform itself against time, triggered on an edge you choose, with as much of the record before the trigger as you ask for — for clipping, crossover, hum, ringing and anything that happens once.',
    // The response group, whose label already reads "Frequency & time response": a captured
    // waveform is the time half of it, and a group of its own would be a section badge reading 1.
    group: 'response',
    tone: 'cyan',
  },
]

/**
 * The accent a kind is drawn in, wherever it is drawn: the "new measurement" picker's card, the
 * sidebar row's round icon, and a kind badge anywhere else. One lookup rather than each caller
 * reaching into `MEASUREMENT_KINDS` — and a kind the table does not list (an older project file
 * carrying a kind this build has dropped) still gets a circle rather than a transparent hole.
 */
export function measurementKindTone(kind: string | null | undefined): MeasurementKindTone {
  return MEASUREMENT_KINDS.find((k) => k.kind === kind)?.tone ?? 'blue'
}

/**
 * A kind's label, falling back to the raw kind string so an unknown one is still readable rather
 * than blank. `report/buildReport.ts` re-exports this as `kindLabel` for its own callers; it lives
 * here because the transfer dialogs want it and have no business pulling the report builder in.
 */
export function measurementKindLabel(kind: string | null | undefined): string {
  return MEASUREMENT_KINDS.find((k) => k.kind === kind)?.label ?? kind ?? ''
}

/**
 * Whether this build knows the kind at all. The transfer dialogs ask, because a project file
 * written by a newer build can carry a kind that needed no migration to add — Crosstalk and Output
 * impedance both reuse `response_trace` — so the schema version cannot answer it, and importing one
 * would put a row in the sidebar with no glyph and a 500 behind it.
 */
export function isKnownMeasurementKind(kind: string | null | undefined): boolean {
  return MEASUREMENT_KINDS.some((k) => k.kind === kind)
}
