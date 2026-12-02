/**
 * The filter chain as the editor holds it: the block model, what each kind offers, how a slider's
 * travel maps to the value it sets, and how that value is written and read back.
 *
 * <p>A module rather than anything inside the components, for this project's usual reason —
 * nothing in a <code>.vue</code> is testable here, the suite running on
 * <code>environment: 'node'</code> — and because every rule in it is the kind that is quietly
 * wrong rather than visibly broken: a linear frequency slider still drags, it just cannot be
 * aimed.</p>
 */
import {
  maxFrequencyHz,
  type BiquadSection,
  type FilterBlock,
  type FilterKind,
} from './biquad'
import { EQ_DEFAULT_START_HZ } from './biquad'
import { DEFAULT_MAX_TAPS, kernelFileName, kernelTransferAt } from './convolution'
import { MAX_DELAY_SECONDS } from './delay'
import { DEFAULT_TAPS, resolveTaps } from './fir'
import { blockTransfer, isTerminal, singlePathOrder, type FilterWire, type PatchNode } from './graph'

export type { FilterKind, FilterBlock, BiquadSection }
export { maxFrequencyHz }

/**
 * A block in a patch: what it is, plus the three things only the editor cares about.
 *
 * <p>Structurally a {@link PatchNode}, which is what lets the editor's own array be handed straight
 * to the graph arithmetic — see `graph.ts`, which declares that shape rather than importing this one
 * so the arithmetic does not depend on the editor's model.</p>
 */
export interface FilterBlockState extends FilterBlock, PatchNode {
  /** Stable while the patch is edited, so a card keeps its identity as wires come and go. */
  id: number
  /** A bypassed node stays wired and passes its input through, so it does not break the line it is in. */
  bypassed: boolean
  /** Where it sits on the canvas. Stored, because a patch that rearranged itself on reload is broken. */
  x: number
  y: number
}

/**
 * Which properties a kind reads, which is also which sliders its card shows.
 *
 * <p><b>A low-pass and a high-pass carry Order and no Q</b>, and that is a decision rather than an
 * omission: an order-n Butterworth has its section Qs determined by the alignment, so a Q control
 * beside the order would either be ignored or would mean the filter is no longer a Butterworth.
 * The cost is that a resonant second-order corner cannot be asked for, which is a real want and is
 * the first thing to revisit if the UI review calls for it.</p>
 */
export interface FilterKindSpec {
  kind: FilterKind
  label: string
  hasQ: boolean
  hasGain: boolean
  hasOrder: boolean
  /**
   * Whether this kind has a corner of its own.
   *
   * <p>Its own flag rather than a test on `controls`, because the two kinds that are not a shape —
   * a level and a delay — take the same card body as the four that are, and differ from them only
   * in which sliders they carry. Without it a gain block would draw a Frequency slider it does not
   * read, which is the class of thing that looks like a control and does nothing.</p>
   */
  hasFrequency: boolean
  /** Whether this kind carries a time. Read by `delay` and nothing else. */
  hasDelay: boolean
  /** Whether this kind can flip polarity. Read by `gain` and nothing else. */
  hasInvert: boolean
  /**
   * Which card body this kind takes.
   *
   * <p>`biquad` is the four with a frequency and its sliders; `equaliser` is a row of band sliders;
   * `response` is a table of breakpoints; `convolution` is a file and what to do with it. A field
   * rather than a test on the kind, so an eighth kind has to say which it is rather than falling
   * into whichever branch came first.</p>
   */
  controls: 'biquad' | 'equaliser' | 'response' | 'convolution'
  /** What this kind is for, in a sentence — the tile's tooltip. */
  title: string

  /**
   * The hue this kind is drawn in, everywhere it appears: its palette tile's figure and well, its
   * card's header and number badge, the ring around it while it is selected, the dashed curve the
   * response chart draws for it, and its pill in the footer's signal path.
   *
   * <p><b>One of this app's own ten kind tones rather than the design's literal colour</b>, which
   * is not a liberty taken with the design but the only way to honour it: a literal has one value
   * and this app has two themes, where `--kind-*-chip-fg` carries both. The published design's
   * strokes map onto them exactly — `#2563eb` blue, `#0d9488` teal, `#db2777` pink, `#7c3aed`
   * violet, `#d97706` amber, `#64748b` slate.</p>
   */
  tone: FilterKindTone

  /**
   * Which group of the palette this kind is offered in.
   *
   * <p>Nine tiles in a row is a list to be read rather than a set to be scanned, which is the
   * `pickerSections.ts` argument one control along: the heading says what its members have in
   * common, and that is what a reader is choosing by. <b>Filters</b> shape a band, <b>Shaping</b>
   * draws a response, <b>Utility</b> is neither a shape nor a response.</p>
   */
  group: FilterKindGroup
}

/** The hues a filter kind is drawn in — this app's own kind tones, a subset of the ten. */
export type FilterKindTone = 'blue' | 'teal' | 'pink' | 'violet' | 'amber' | 'slate'

/** The palette's groups, in the order they are offered. */
export type FilterKindGroup = (typeof FILTER_KIND_GROUPS)[number]

export const FILTER_KIND_GROUPS = ['Filters', 'Shaping', 'Utility'] as const

/**
 * A kind's two colours: the tint its figure sits in, and the hue the figure and its label take.
 *
 * <p><b>Deliberately not `sectionWellStyle`</b>, although the formula is the same one. That is
 * typed on `MeasurementGroupTone`, whose seven members are narrow on purpose — they are the tones
 * with a full badge <i>triple</i> in both themes, and `pickerSections.test.ts` fails on one that
 * is missing. A well needs only the pair, which all six filter tones have, so widening that type
 * to reach `pink` and `amber` would loosen a constraint the measurement pickers rely on in order
 * to borrow four lines.</p>
 */
export function kindToneStyle(tone: FilterKindTone): Record<string, string> {
  return {
    backgroundColor: `var(--kind-${tone}-chip-bg)`,
    color: `var(--kind-${tone}-chip-fg)`,
  }
}

/** Just the hue — for a stroke, a border or a ring, where the tint would be wrong. */
export function kindToneColor(tone: FilterKindTone): string {
  return `var(--kind-${tone}-chip-fg)`
}

/**
 * Just the tint — for a surface the card's own text sits on, where the ink would be too loud.
 *
 * <p>Separate from <see>kindToneStyle</see>, which sets the ink as well: a block card's header is
 * tinted but its title is ordinary text, so taking the pair would colour every word in it.</p>
 */
export function kindToneTint(tone: FilterKindTone): string {
  return `var(--kind-${tone}-chip-bg)`
}

/**
 * The tint, moved a third of the way toward its own ink — an edge for a surface painted with
 * <see>kindToneTint</see>.
 *
 * <p>"The same tint but darker" is what it reads as in the light theme (asked for 2026-11-26); in
 * the dark one the same mix comes out <i>brighter</i> than the tint, which is the same statement on
 * a dark ground. The tint by itself is the wrong answer in both: in light it is exactly the header's
 * colour, so the card has no edge at all, and in dark it composites to 1.09:1 against the card's own
 * surface, which is not an edge either.</p>
 *
 * <p><b>Built here rather than as a `--filter-card-edge` in `style.css`</b>, which is where this
 * went first and did not work. A `color-mix()` whose operands are `var()`s is resolved against the
 * element the declaration sits on: on `:root` the per-kind variables are not defined, so the whole
 * property was invalid and `border-color` fell back to `currentColor` — a near-white hairline in
 * the dark theme, measured as `oklch(0.97 0 none)` before this moved. Spelling the mix where the
 * tone is known has no such step.</p>
 *
 * <p><c>color-mix</c> is used here and nowhere else in this app. It is what the job needs — the
 * operands are per-kind variables, so there is no literal to hand-darken — and it has been in
 * every engine this app runs on since 2023.</p>
 */
export function kindToneEdge(tone: FilterKindTone): string {
  return `color-mix(in srgb, ${kindToneColor(tone)} 35%, ${kindToneTint(tone)})`
}

/** The kinds of one palette group, in the order the design offers them. */
export function kindsInGroup(group: FilterKindGroup): readonly FilterKindSpec[] {
  return FILTER_KINDS.filter((spec) => spec.group === group)
}

export const FILTER_KINDS: readonly FilterKindSpec[] = [
  {
    kind: 'lowpass',
    label: 'Low-pass',
    hasQ: false,
    hasGain: false,
    hasOrder: true,
    hasFrequency: true,
    hasDelay: false,
    hasInvert: false,
    controls: 'biquad',
    title: 'Passes everything below the corner. Order sets the slope: 6 dB an octave per order.',
    tone: 'blue',
    group: 'Filters',
  },
  {
    kind: 'highpass',
    label: 'High-pass',
    hasQ: false,
    hasGain: false,
    hasOrder: true,
    hasFrequency: true,
    hasDelay: false,
    hasInvert: false,
    controls: 'biquad',
    title: 'Passes everything above the corner. Order sets the slope: 6 dB an octave per order.',
    tone: 'blue',
    group: 'Filters',
  },
  {
    kind: 'peaking',
    label: 'Peaking',
    hasQ: true,
    hasGain: true,
    hasOrder: false,
    hasFrequency: true,
    hasDelay: false,
    hasInvert: false,
    controls: 'biquad',
    title: 'Lifts or cuts a band around its frequency. Q sets how wide, gain how far — a tone control.',
    tone: 'teal',
    group: 'Filters',
  },
  {
    kind: 'notch',
    label: 'Notch',
    hasQ: true,
    hasGain: false,
    hasOrder: false,
    hasFrequency: true,
    hasDelay: false,
    hasInvert: false,
    controls: 'biquad',
    title: 'Removes one frequency and leaves the rest. A high Q is a narrow notch — mains hum.',
    tone: 'pink',
    group: 'Filters',
  },
  {
    kind: 'graphiceq',
    label: 'Graphic EQ',
    hasQ: false,
    hasGain: false,
    hasOrder: false,
    hasFrequency: false,
    hasDelay: false,
    hasInvert: false,
    controls: 'equaliser',
    title:
      'A level per band, at centres an octave or a third of an octave apart. Peaking sections, so it is minimum phase and costs nothing — what it saves is the ten cards the same thing would be.',
    tone: 'violet',
    group: 'Shaping',
  },
  {
    kind: 'response',
    label: 'Response',
    hasQ: false,
    hasGain: false,
    hasOrder: false,
    hasFrequency: false,
    hasDelay: false,
    hasInvert: false,
    controls: 'response',
    title:
      'A curve drawn as points, realised as a linear-phase FIR: every frequency is delayed by the same amount, which none of the others can do. Longer kernels follow the curve more closely and delay more.',
    tone: 'amber',
    group: 'Shaping',
  },
  {
    kind: 'convolution',
    label: 'Impulse',
    hasQ: false,
    hasGain: false,
    hasOrder: false,
    hasFrequency: false,
    hasDelay: false,
    hasInvert: false,
    controls: 'convolution',
    title:
      'A measured impulse response from a .wav file, convolved with the signal — a cabinet, a crossover, a transducer, a headphone correction. Its phase is the measured phase, not linear.',
    tone: 'amber',
    group: 'Shaping',
  },
  {
    kind: 'gain',
    label: 'Level',
    hasQ: false,
    hasGain: true,
    hasOrder: false,
    hasFrequency: false,
    hasDelay: false,
    hasInvert: true,
    controls: 'biquad',
    title:
      'A level, and optionally a polarity flip. What it is for is the junction: a patch sums where wires meet, so this is how much of a branch arrives — and Invert is what turns that sum into a difference.',
    tone: 'slate',
    group: 'Utility',
  },
  {
    kind: 'delay',
    label: 'Delay',
    hasQ: false,
    hasGain: false,
    hasOrder: false,
    hasFrequency: false,
    hasDelay: true,
    hasInvert: false,
    controls: 'biquad',
    title:
      'A pure delay: flat at every frequency, with a linear phase. Align a reference leg against a DUT that has latency, or sum a delayed branch with a dry one to make a comb.',
    tone: 'slate',
    group: 'Utility',
  },
] as const

export function kindSpec(kind: FilterKind): FilterKindSpec {
  const spec = FILTER_KINDS.find((k) => k.kind === kind)
  if (!spec) throw new Error(`No such filter kind: ${kind}`)
  return spec
}

/**
 * The orders offered, as segmented buttons rather than a slider.
 *
 * <p>Six integers, and what order changes is the <em>slope</em> — which is read as a shape rather
 * than felt for, so a reader picks it rather than dialling it. A slider with six stops is harder
 * to aim than six buttons and says less. 5 and 7 are left out because nobody asks for them and
 * eight buttons do not fit the rail's width.</p>
 */
export const FILTER_ORDERS: readonly number[] = [1, 2, 3, 4, 6, 8] as const

/**
 * Where a patch sits, plus the one workspace that sits nowhere.
 *
 * <p><b>`scratch` is the designer's, and it is deliberately not a position.</b> It is left out of
 * `FILTER_POSITIONS`, so the strip never offers it, the rail never lists it, `positionIsApplied`
 * answers false for it, and — the half that matters — App.vue's two push watchers never read
 * it. A patch composed there reaches no measurement and no analyzer <i>by construction</i> rather
 * than by a flag somebody has to remember to check.</p>
 *
 * <p>Without it the global designer would be editing whichever FFT measurement is open, since this
 * store's six positions belong to that measurement: "design anywhere" would mean "change the
 * measurement on screen from anywhere", which is the opposite of what it is for.</p>
 */
export type FilterPosition =
  | 'generatorLeft'
  | 'generatorRight'
  | 'passthroughLeft'
  | 'passthroughRight'
  | 'analysisLeft'
  | 'analysisRight'
  | 'scratch'

/** The designer's workspace. Composed and saved to the library; applied to nothing. */
export const SCRATCH_POSITION: FilterPosition = 'scratch'

export interface FilterPositionSpec {
  position: FilterPosition
  label: string
  /** What this position does to the signal, for the line beside the tabs. */
  note: string
  /**
   * Whether a chain here reaches the analyzer, or is still only drawn.
   *
   * <p>A field rather than a sentence in a template, so the dialog, the rail's summary and the
   * tests all read one answer. Every position is applied today — the generator's into the stimulus
   * before the DAC, the pass-through's on the way from the input to the output, the analysis
   * side's to the capture before the FFT — and each is stored with the measurement and left off
   * every measurement a runner takes. The field stays so a position that is drawn before it is
   * built can say so, which the editor has to say rather than leave to be discovered.</p>
   */
  applied: boolean
  /** Which end of the analyzer, and which channel -- the two axes the strip draws. */
  group: FilterPositionGroup
  channel: FilterChannel
}

/**
 * Which end of the analyzer a position is on, and which channel.
 *
 * <p>Two axes rather than six flat names, because that is what a position <em>is</em>: three
 * stages by two channels, and the strip at the top of the editor draws them as one (asked for
 * 2026-11-25, from the published design, as a 2 × 2 before the pass-through made it three). A
 * flat list can say which is selected and cannot say that the generator end changes what the DUT
 * is driven with while the analysis end changes what every reading is — which is the whole of
 * what a reader has to get right before composing anything.</p>
 */
export type FilterPositionGroup = 'generator' | 'passthrough' | 'analysis'
export type FilterChannel = 'left' | 'right'

export const FILTER_POSITIONS: readonly FilterPositionSpec[] = [
  {
    position: 'generatorLeft',
    label: 'Generator L',
    note: 'Applied to the stimulus before the DAC',
    applied: true,
    group: 'generator',
    channel: 'left',
  },
  {
    position: 'generatorRight',
    label: 'Generator R',
    note: 'Applied to the stimulus before the DAC',
    applied: true,
    group: 'generator',
    channel: 'right',
  },
  {
    position: 'passthroughLeft',
    label: 'Pass-through L',
    note: 'Applied on the way through, from the input to the output',
    applied: true,
    group: 'passthrough',
    channel: 'left',
  },
  {
    position: 'passthroughRight',
    label: 'Pass-through R',
    note: 'Applied on the way through, from the input to the output',
    applied: true,
    group: 'passthrough',
    channel: 'right',
  },
  {
    position: 'analysisLeft',
    label: 'Analysis L',
    note: 'Applied to the capture before the FFT — every reading is of the filtered trace',
    applied: true,
    group: 'analysis',
    channel: 'left',
  },
  {
    position: 'analysisRight',
    label: 'Analysis R',
    note: 'Applied to the capture before the FFT — every reading is of the filtered trace',
    applied: true,
    group: 'analysis',
    channel: 'right',
  },
] as const

/**
 * The hue a stage is drawn in, wherever the strip names it: its figure, its label while it holds
 * the selection, and the tint behind its own pair of channels.
 *
 * <p><b>Its own union rather than {@link FilterKindTone}</b>, which has no green: widening that one
 * to reach this would let a filter <i>kind</i> be green, which nothing wants. Three tones because
 * there are three stages, and they are the published design's own — taken as this app's kind tones
 * rather than as its literals, which is the only way to carry both themes.</p>
 */
export type FilterPositionTone = 'blue' | 'teal' | 'green'

/**
 * The three stages, in signal order: the stimulus is composed, what comes in may be passed through,
 * and what comes back is analysed. The strip draws a chevron between them to say so.
 *
 * <p><b>The figure is the half the label cannot carry.</b> With the strip down to one row the L and
 * R buttons lost their words (the published design's trade, and what buys the whole thing a single
 * 36 px row), so the stage name has to be found at a glance rather than read — a sine wave, a line
 * with an arrow at each end, a bank of bars. One path each, held here rather than in the component
 * so a stage cannot be added without one.</p>
 */
export const FILTER_POSITION_GROUPS: readonly {
  group: FilterPositionGroup
  label: string
  /** What this end of the analyzer is, in one line — the strip shows the selected group's. */
  note: string
  tone: FilterPositionTone
  /** The stage's own glyph: one `d`, drawn stroked in a 24-unit box. */
  figure: string
}[] = [
  {
    group: 'generator',
    label: 'Generator',
    note: 'Applied to the stimulus before the DAC',
    tone: 'blue',
    figure: 'M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0',
  },
  {
    group: 'passthrough',
    label: 'Pass-through',
    note: 'Applied on the way through, from the input to the output — the one position that is in the signal path',
    tone: 'teal',
    figure: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
  },
  {
    group: 'analysis',
    label: 'Analysis',
    note: 'Applied to the capture before the FFT — every reading is of the filtered trace',
    tone: 'green',
    figure: 'M4 20V10M9 20V4M14 20V8M19 20v-6',
  },
] as const

/** A stage's ink — its figure, and its label while it holds the selection. */
export function positionToneColor(tone: FilterPositionTone): string {
  return `var(--kind-${tone}-chip-fg)`
}

/** A stage's tint — the well behind the pair of channels that holds the selection. */
export function positionToneTint(tone: FilterPositionTone): string {
  return `var(--kind-${tone}-chip-bg)`
}

/**
 * A position written out in full — <code>Generator · Left</code>.
 *
 * <p>Not a third name for a position but the same two axes spelled rather than abbreviated, and it
 * is load-bearing now: the strip's buttons carry a badge and no words, so the line under it is the
 * one place the channel is written at all. <see>FilterPositionSpec.label</see> stays the short form
 * the rail and the breadcrumbs print, and `positionBar.test.ts` pins the two against each other.</p>
 */
export function positionBreadcrumb(position: FilterPosition): string {
  const spec = FILTER_POSITIONS.find((p) => p.position === position)
  if (!spec) return ''
  const group = FILTER_POSITION_GROUPS.find((g) => g.group === spec.group)
  const channel = spec.channel === 'left' ? 'Left' : 'Right'
  return `${group?.label ?? ''} · ${channel}`
}

/** The positions of one group, in channel order. */
export function positionsInGroup(group: FilterPositionGroup): readonly FilterPositionSpec[] {
  return FILTER_POSITIONS.filter((spec) => spec.group === group)
}

/**
 * Both groups — what a screen offers unless it says otherwise.
 *
 * <p>The FFT screen is the one that has every position: it composes the stimulus, it can pass audio
 * through, and it analyses what comes back. The oscilloscope has the generator alone, and not as a
 * simplification — its capture is taken in <code>PumpAsync</code> before the pipeline, so an
 * analysis patch composed there would filter nothing, be pushed nowhere and be saved in no
 * measurement. Offering it would be a control that silently does not work. The pass-through is left
 * off that screen for the plainer reason that it is not a capture setting at all: it is an insert,
 * set up once on the screen that owns the generator's own configuration.</p>
 */
export const ALL_FILTER_GROUPS: readonly FilterPositionGroup[] = [
  'generator',
  'passthrough',
  'analysis',
]

/**
 * The oscilloscope's one end.
 *
 * <p>A module constant rather than an array literal at the call site: it is a prop, so a fresh
 * array on every render would be a fresh identity on every render, and every computed derived from
 * it would re-run for nothing.</p>
 */
export const GENERATOR_FILTER_GROUPS: readonly FilterPositionGroup[] = ['generator']

/** The positions of the groups a screen offers, in the order the strip draws them. */
export function positionsInGroups(
  groups: readonly FilterPositionGroup[],
): readonly FilterPositionSpec[] {
  return FILTER_POSITIONS.filter((spec) => groups.includes(spec.group))
}

/**
 * The channel badge's own colour, which is the <b>chart's</b> left and right rather than the
 * design's.
 *
 * <p>The published strip draws R in red; this app's right input is orange everywhere it is drawn
 * — the oscilloscope's traces, the sweep's two curves, the status bar's meters — and a fifth
 * spelling of "right" on the one screen that is about signal paths would be the odd one out. The
 * same reasoning the math figures' own inks already follow.</p>
 */
export const CHANNEL_INK: Record<FilterChannel, string> = {
  left: '#3b82f6',
  right: '#f97316',
}

export function channelLetter(channel: FilterChannel): string {
  return channel === 'left' ? 'L' : 'R'
}

/** Whether a chain at this position reaches the analyzer. */
export function positionIsApplied(position: FilterPosition): boolean {
  return FILTER_POSITIONS.find((p) => p.position === position)?.applied === true
}

/**
 * Every workspace the editor can edit: the six positions and the designer's scratch.
 *
 * <p>Only for <i>seeding</i> this store's records, which must hold a slot for anything the editor
 * can write to. Everything a reader sees — the strip, the rail's rows, the dots — iterates
 * <see>FILTER_POSITIONS</see> instead, which is the four that are applied.</p>
 */
export const EDITABLE_POSITIONS: readonly FilterPosition[] = [
  ...FILTER_POSITIONS.map((spec) => spec.position),
  SCRATCH_POSITION,
]

/** The lowest corner the editor offers. Below this a filter is doing nothing an analyzer can see. */
export const MIN_FREQUENCY_HZ = 10

export const Q_RANGE = { min: 0.1, max: 20 } as const
export const GAIN_RANGE_DB = { min: -24, max: 24, step: 0.5 } as const

/**
 * What the response chart's two level boxes accept, and how far apart they must stay.
 *
 * <p>±200 dB is the bound the Bode and crosstalk rails already use — a filter's stopband really
 * does reach there, and a reader who wants to see a notch's floor is asking for exactly that. The
 * <b>10 dB</b> minimum span is the narrowest window whose gridlines are still a decade apart, so
 * an axis cannot be collapsed to a line by typing.</p>
 *
 * <p><b>`step` is 5 and is really read</b> — it is the spinner's own increment, asked for
 * 2026-11-25. It was 10 and nothing read it at all, which is the kind of constant that drifts
 * from the control it describes without anything noticing.</p>
 *
 * <p><b>`min` is a multiple of `step`</b>, and that is a requirement rather than a coincidence:
 * an HTML number input anchors its step grid on `min`, so `min="-200" step="5"` offers
 * −200, −195, … while a `min` that is not a multiple would offer −199, −194 and so on.
 * `numberField.test.ts` audits exactly that and would fail here otherwise.</p>
 */
export const RESPONSE_DB_WINDOW = { min: -200, max: 200, minSpan: 10, step: 5 } as const

/** What the chart opens at: +30 covers the gain slider’s ceiling, −50 shows a skirt leaving. */
export const RESPONSE_DB_DEFAULT = { top: 30, bottom: -50 } as const

/**
 * A typed pair held legal, <b>computed as one value rather than settled by two assignments</b>.
 *
 * <p>That is `charts/dbWindow.ts`’s own lesson arriving one chart along, and it is worth repeating
 * because the failure reads as sensible arithmetic: a bound written to a ref and then read back on
 * the next line hands out the value being replaced, so the second clamp is taken against the window
 * that is going away. Measured on the crosstalk rail in 2026-10-28 as a window five times too
 * tall.</p>
 *
 * <p><paramref>moved</paramref> says which box the reader just typed in, and it is the one that
 * keeps its figure: the other is pushed out of the way. Pushing the box somebody is looking at
 * would make it impossible to type a value the pair does not already allow — set Top to −40 with
 * Bottom at −50 and the only legal answer is to move Bottom down, not to refuse the Top.</p>
 */
export function clampDbWindow(
  top: number,
  bottom: number,
  moved: 'top' | 'bottom',
): { top: number; bottom: number } {
  const { min, max, minSpan } = RESPONSE_DB_WINDOW
  const held = (value: number, fallback: number) =>
    Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback

  if (moved === 'top') {
    const t = held(top, RESPONSE_DB_DEFAULT.top)
    // The floor binds before the span, so a Top typed at the very bottom of the range still leaves
    // a legal window rather than one whose two ends disagree about how tall it is.
    return { top: Math.max(t, min + minSpan), bottom: Math.min(held(bottom, RESPONSE_DB_DEFAULT.bottom), Math.max(t, min + minSpan) - minSpan) }
  }

  const b = Math.min(held(bottom, RESPONSE_DB_DEFAULT.bottom), max - minSpan)
  return { top: Math.max(held(top, RESPONSE_DB_DEFAULT.top), b + minSpan), bottom: b }
}

/**
 * How many stops a continuous slider has.
 *
 * <p>The travel is an integer 0…1000 rather than the value itself, because both frequency and Q
 * are mapped <b>logarithmically</b> and an <code>&lt;input type="range"&gt;</code> steps linearly.
 * A thousand stops is finer than the three significant figures the value is snapped to, so the
 * slider is never the thing that limits what can be set.</p>
 */
export const SLIDER_STEPS = 1000

/**
 * Frequency is logarithmic, and that is the whole reason this module exists.
 *
 * <p>Linear from 10 Hz to 86 kHz puts 20–200 Hz — a loudspeaker's whole bass end, and where a
 * rumble filter and a mains notch both live — inside the first per cent of the travel, where it
 * cannot be aimed at all. Logarithmic gives every octave the same width, which is also how the
 * curve beside it is drawn, so a given distance along the slider is the same distance along the
 * chart.</p>
 */
export function frequencyFromSlider(travel: number, sampleRateHz: number): number {
  const max = maxFrequencyHz(sampleRateHz)
  const t = Math.min(Math.max(travel, 0), SLIDER_STEPS) / SLIDER_STEPS
  return MIN_FREQUENCY_HZ * Math.pow(max / MIN_FREQUENCY_HZ, t)
}

export function sliderFromFrequency(freqHz: number, sampleRateHz: number): number {
  const max = maxFrequencyHz(sampleRateHz)
  const clamped = Math.min(Math.max(freqHz, MIN_FREQUENCY_HZ), max)
  const t = Math.log(clamped / MIN_FREQUENCY_HZ) / Math.log(max / MIN_FREQUENCY_HZ)
  return Math.round(t * SLIDER_STEPS)
}

/**
 * Q is logarithmic too, for the same reason in miniature: 0.5 to 2 is where almost every useful
 * setting lives, and on a linear 0.1–20 slider that is the first tenth of the travel.
 */
export function qFromSlider(travel: number): number {
  const t = Math.min(Math.max(travel, 0), SLIDER_STEPS) / SLIDER_STEPS
  return Q_RANGE.min * Math.pow(Q_RANGE.max / Q_RANGE.min, t)
}

export function sliderFromQ(q: number): number {
  const clamped = Math.min(Math.max(q, Q_RANGE.min), Q_RANGE.max)
  const t = Math.log(clamped / Q_RANGE.min) / Math.log(Q_RANGE.max / Q_RANGE.min)
  return Math.round(t * SLIDER_STEPS)
}

/**
 * Three significant figures, which is what makes a dragged value typable back.
 *
 * <p>A log slider lands on 1437.2183 Hz, and a box holding that is a figure nobody can retype and
 * nobody can reach again — the rule Autoset already follows ("a drag that landed on 0.5873 would
 * put a figure in the box that nobody could type back") and `roundVoltsForWindow` before it. Three
 * figures is finer than the chart can show and coarse enough to say out loud.</p>
 */
export function snapSignificant(value: number, figures = 3): number {
  if (!Number.isFinite(value) || value === 0) return value
  const magnitude = Math.floor(Math.log10(Math.abs(value)))
  const scale = Math.pow(10, magnitude - (figures - 1))
  return Math.round(value / scale) * scale
}

/** `2.00 kHz`, `120 Hz`, `20.0 Hz` — the unit on the figure, never on the label. */
export function formatFrequency(freqHz: number): string {
  if (!Number.isFinite(freqHz)) return '—'
  if (freqHz >= 10000) return `${(freqHz / 1000).toFixed(1)} kHz`
  if (freqHz >= 1000) return `${(freqHz / 1000).toFixed(2)} kHz`
  if (freqHz >= 100) return `${freqHz.toFixed(0)} Hz`
  return `${freqHz.toFixed(1)} Hz`
}

export function formatQ(q: number): string {
  if (!Number.isFinite(q)) return '—'
  return q < 1 ? q.toFixed(3) : q.toFixed(2)
}

export function formatGain(gainDb: number): string {
  if (!Number.isFinite(gainDb)) return '—'
  return `${gainDb > 0 ? '+' : ''}${gainDb.toFixed(1)} dB`
}

/**
 * Reads back what `formatFrequency` writes, and what a user types instead.
 *
 * <p>Accepts the unit the box shows (`1.44 kHz`), the bare number in hertz (`1440`), and the
 * shorthand (`1.44k`). Answers null for anything it cannot read, so the caller leaves the value
 * where it was rather than inventing one — the `clampNumberField` rule: a box being retyped passes
 * through states that are not numbers, and none of them may move the setting.</p>
 */
export function parseFrequency(text: string): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const kilo = /k/i.test(trimmed)
  const value = Number.parseFloat(trimmed.replace(/[^0-9.+-]/g, ''))
  if (!Number.isFinite(value)) return null
  return kilo ? value * 1000 : value
}

export function parseNumber(text: string): number | null {
  const value = Number.parseFloat(text.trim())
  return Number.isFinite(value) ? value : null
}

/** Clamps a typed frequency into what this rate can realise, so the slider and the box agree. */
/**
 * A corner moved by `steps` twelfths of an octave, for the keyboard — the response chart's handle
 * answers the arrow keys with one step and Page Up/Down with twelve, i.e. an octave.
 *
 * <p>Snapped to three significant figures and clamped to [10 Hz, `ceilingHz`], the same pair a drag
 * applies, so a key press lands on a figure that can be typed back. <b>A step always moves</b>: at
 * three figures two neighbouring twelfths can round to the same rung (1.00 kHz up a twelfth is
 * 1.059, which rounds to 1.06 — but 10.0 Hz up a twelfth rounds to 10.6, and 100 Hz to 106), so a
 * step that rounds back onto the figure it started from is taken again until it does not.</p>
 */
export function stepFrequency(freqHz: number, steps: number, ceilingHz: number): number {
  const clamp = (f: number) => Math.min(Math.max(f, MIN_FREQUENCY_HZ), ceilingHz)
  if (steps === 0) return clamp(freqHz)

  // One more twelfth each time round, in the direction asked, until the snapped figure moves. It
  // stops moving only against a bound, which is where the clamp holds it.
  const direction = Math.sign(steps)
  let next = freqHz
  for (let extra = 0; extra < 12; extra++) {
    next = clamp(snapSignificant(freqHz * Math.pow(2, (direction * (Math.abs(steps) + extra)) / 12)))
    if (next !== freqHz) return next
  }
  return next
}

export function clampFrequency(freqHz: number, sampleRateHz: number): number {
  return Math.min(Math.max(freqHz, MIN_FREQUENCY_HZ), maxFrequencyHz(sampleRateHz))
}

export function clampQ(q: number): number {
  return Math.min(Math.max(q, Q_RANGE.min), Q_RANGE.max)
}

export function clampGain(gainDb: number): number {
  return Math.min(Math.max(gainDb, GAIN_RANGE_DB.min), GAIN_RANGE_DB.max)
}

/**
 * The shortest delay this rate can realise: one sample period.
 *
 * <p>Rate-dependent, exactly as `maxFrequencyHz` is and for the mirror-image reason — there it is a
 * ceiling the bilinear transform imposes, here it is a floor the ring imposes. <b>One sample rather
 * than half</b>, which is what rounding would allow: at half a sample the realised delay is twice
 * what was asked for, and a slider whose bottom stop means "double" is a slider that lies. 20.8 µs
 * at 48 kS/s, 5.21 µs at 192.</p>
 */
export function minDelaySeconds(sampleRateHz: number): number {
  return sampleRateHz > 0 ? 1 / sampleRateHz : MIN_DELAY_FALLBACK_S
}

/** What a rate of nothing falls back to, so a slider is never handed NaN. */
const MIN_DELAY_FALLBACK_S = 1e-6

/**
 * A log slider for the delay, over five decades.
 *
 * <p>Logarithmic for the reason frequency is: a delay worth setting spans 5 µs to 100 ms, and
 * linear travel would put everything below a millisecond in the first per cent of it. The floor
 * follows the rate, so the bottom stop is always a delay the analyzer can actually apply.</p>
 */
export function delayFromSlider(travel: number, sampleRateHz: number): number {
  const lo = minDelaySeconds(sampleRateHz)
  const t = Math.min(Math.max(travel / SLIDER_STEPS, 0), 1)
  return snapSignificant(lo * Math.pow(MAX_DELAY_SECONDS / lo, t))
}

export function sliderFromDelay(seconds: number, sampleRateHz: number): number {
  const lo = minDelaySeconds(sampleRateHz)
  const clamped = clampDelay(seconds, sampleRateHz)
  return Math.round((Math.log(clamped / lo) / Math.log(MAX_DELAY_SECONDS / lo)) * SLIDER_STEPS)
}

/** Clamps a typed delay into what this rate can realise, so the slider and the box agree. */
export function clampDelay(seconds: number, sampleRateHz: number): number {
  if (!Number.isFinite(seconds)) return minDelaySeconds(sampleRateHz)
  return Math.min(Math.max(seconds, minDelaySeconds(sampleRateHz)), MAX_DELAY_SECONDS)
}

/** `1.50 ms`, `250.0 µs` — the unit on the figure, never on the label. */
export function formatDelay(seconds: number): string {
  if (!Number.isFinite(seconds)) return '—'
  return seconds >= 1e-3 ? `${(seconds * 1e3).toFixed(2)} ms` : `${(seconds * 1e6).toFixed(1)} µs`
}

/**
 * Reads back what `formatDelay` writes, and what a user types instead.
 *
 * <p>Accepts the unit the box shows (`1.50 ms`, `250.0 µs`), the shorthand (`1.5m`), and a bare
 * number in <b>microseconds</b>. Bare-is-µs rather than bare-is-seconds because every delay worth
 * typing is a handful of microseconds to a hundred milliseconds, so seconds would make almost
 * every bare figure a clamp to the floor.</p>
 *
 * <p>It shares `parseFrequency`'s one rough edge, which is documented there: the box shows
 * `1.50 ms` and a bare `1.5` typed back into it means 1.5 µs. What makes that acceptable is that
 * the string the formatter writes always parses to the value it was written from — the round trip
 * is exact, and only a reader who deletes the unit and keeps the number gets the other reading.</p>
 */
export function parseDelay(text: string): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return null

  // Longest first: `ms` contains an `s`, and `µs`/`us` contain one too, so a plain `s` can only be
  // read once both have been ruled out.
  const scale = /m\s*s?$/i.test(trimmed)
    ? 1e-3
    : /[µu]\s*s?$/i.test(trimmed)
      ? 1e-6
      : /s$/i.test(trimmed)
        ? 1
        : 1e-6

  const value = Number.parseFloat(trimmed.replace(/[^0-9.+-]/g, ''))
  if (!Number.isFinite(value)) return null
  return value * scale
}

/**
 * A new block of this kind, at settings that show what the kind does rather than at zero.
 *
 * <p>1 kHz is the middle of the band on a log axis and the frequency every analyzer here defaults
 * to; a peaking block arrives at +6 dB because one at 0 dB draws a flat line and reads as a block
 * that did not work.</p>
 */
export function defaultBlock(
  kind: FilterKind,
  id: number,
  sampleRateHz: number,
  at: { x: number; y: number } = { x: 0, y: 0 },
): FilterBlockState {
  return {
    id,
    kind,
    frequencyHz: clampFrequency(1000, sampleRateHz),
    q: kind === 'notch' ? 4 : 0.707,
    // A level arrives at −6 dB for the reason a peaking block arrives at +6: one at 0 dB is unity,
    // draws a flat line on the curve and reads as a block that did not work. Down rather than up,
    // because what a level is nearly always for is deciding how much of a branch arrives.
    gainDb: kind === 'peaking' ? 6 : kind === 'gain' ? -6 : 0,
    order: 2,
    bypassed: false,
    // A millisecond, which is 1 kHz's own period -- so the comb a delayed branch makes has its
    // first null at 500 Hz, in the middle of the drawn decade rather than off either end of it.
    ...(kind === 'delay' ? { delaySeconds: clampDelay(0.001, sampleRateHz) } : {}),
    x: at.x,
    y: at.y,
    // Only the kind that reads it carries one, so a block never holds settings for a shape it is
    // not -- which is what keeps a stored block's JSON the size of the block.
    ...(kind === 'graphiceq'
      ? { equaliser: { gainsDb: new Array(10).fill(0), startHz: EQ_DEFAULT_START_HZ, bandsPerOctave: 1 } }
      : {}),
    // A curve that does something, for the reason a peaking block arrives at +6 dB: a flat one
    // draws a flat line and reads as a block that did not work.
    ...(kind === 'response'
      ? {
          response: {
            points: [
              { freqHz: 20, gainDb: 0 },
              { freqHz: 2000, gainDb: 0 },
              { freqHz: 6000, gainDb: -12 },
              { freqHz: 20000, gainDb: -12 },
            ],
            taps: DEFAULT_TAPS,
          },
        }
      : {}),
    // No file, which every reader answers as unity -- there is nothing sensible to default to, and
    // a path invented here would name a file nobody chose. The card says to choose one.
    ...(kind === 'convolution'
      ? {
          convolution: {
            path: '',
            channel: 'Left' as const,
            maxTaps: DEFAULT_MAX_TAPS,
            normalise: true,
          },
        }
      : {}),
  }
}

/**
 * How a block is named in a summary.
 *
 * <p>The two kinds with no corner of their own are named by what they <em>have</em> instead — how
 * many bands, how many taps — rather than by a frequency they do not carry, which would read as
 * 0.0 Hz.</p>
 */
export function blockLabel(block: FilterBlockState): string {
  const spec = kindSpec(block.kind)
  if (block.kind === 'graphiceq') {
    return `${spec.label} (${block.equaliser?.gainsDb.length ?? 0} bands)`
  }
  if (block.kind === 'response') {
    return `${spec.label} (${resolveTaps(block.response?.taps ?? DEFAULT_TAPS)} taps)`
  }
  if (block.kind === 'convolution') {
    // The file's own name, which is the only thing about this block worth a summary line -- the
    // tap limit is a ceiling rather than what was loaded, and what WAS loaded is on the card.
    return `${spec.label} (${kernelFileName(block.convolution?.path) ?? 'no file'})`
  }
  if (block.kind === 'gain') {
    // The polarity is named rather than left to the sign of a figure that has none: "−6.0 dB" and
    // "−6.0 dB inverted" are two different blocks, and on a summary line the second one is what a
    // reader is hunting for when a branch has cancelled.
    return `${spec.label} ${formatGain(block.gainDb)}${block.invert ? ' inverted' : ''}`
  }
  if (block.kind === 'delay') {
    return `${spec.label} ${formatDelay(block.delaySeconds ?? 0)}`
  }
  return `${spec.label} ${formatFrequency(block.frequencyHz)}`
}

/**
 * How a block is named in the footer's signal path, which is terser than {@link blockLabel} and
 * deliberately so: a pill sits in a row of them and is read at a glance, where a summary line is
 * read on its own.
 *
 * <p>Two differences, both the published design's. A counted kind is joined with a <b>middle
 * dot</b> rather than bracketed — <i>Graphic EQ · 10 bands</i> — because a bracket inside a pill
 * reads as a pill inside a pill. And a kind that has <b>both</b> a corner and a gain carries both,
 * since <i>Peaking 1.00 kHz</i> and <i>Peaking 1.00 kHz +6 dB</i> are the two things anybody is
 * actually comparing when they glance at that row.</p>
 */
export function blockPillLabel(block: FilterBlockState): string {
  const spec = kindSpec(block.kind)
  if (block.kind === 'graphiceq') {
    return `${spec.label} · ${block.equaliser?.gainsDb.length ?? 0} bands`
  }
  if (block.kind === 'response') {
    return `${spec.label} · ${resolveTaps(block.response?.taps ?? DEFAULT_TAPS)} taps`
  }
  if (block.kind === 'convolution') {
    return `${spec.label} · ${kernelFileName(block.convolution?.path) ?? 'no file'}`
  }
  if (spec.hasFrequency && spec.hasGain) {
    return `${spec.label} ${formatFrequency(block.frequencyHz)} ${formatGain(block.gainDb)}`
  }
  return blockLabel(block)
}

/** One step of the footer's signal path. */
export interface ChainCrumb {
  label: string
  /** The kind's own hue, or null for the two terminals, which are not blocks. */
  tone: FilterKindTone | null
}

/**
 * The patch as a row of steps from the source to the sink — the footer's signal path.
 *
 * <p><b>Null where the patch is not a single path</b>, which is the whole of why this is not just
 * a map over `blocks`. A breadcrumb asserts an order, and a patch that splits and rejoins has
 * none: drawing one anyway would name an order the signal does not take. `singlePathOrder` is the
 * same test {@link chainSummary} already applies, so the footer and the summary cannot disagree
 * about whether this patch has a path.</p>
 *
 * <p><b>Bypassed blocks are left out</b>, for the reason the summary leaves them out: the row says
 * what the signal goes through, and a bypassed block is not in the signal. The card itself is
 * still on the canvas, dimmed, which is where its state belongs.</p>
 */
export function chainBreadcrumb(
  blocks: readonly FilterBlockState[],
  wires: readonly FilterWire[],
  sourceLabel: string,
  sinkLabel: string,
): ChainCrumb[] | null {
  const path = singlePathOrder(blocks, wires)
  if (path === null) return null

  const byId = new Map(blocks.map((b) => [b.id, b]))
  const middle = path
    .map((id) => byId.get(id))
    .filter((b): b is FilterBlockState => b !== undefined && !b.bypassed)
    .map((b) => ({ label: blockPillLabel(b), tone: kindSpec(b.kind).tone }))

  return [{ label: sourceLabel, tone: null }, ...middle, { label: sinkLabel, tone: null }]
}

/**
 * What the patch adds up to, for the rail's summary and the dialog's footer.
 *
 * <p>The arrow chain where the patch is one unbranched path, which is the shape nearly every patch
 * has and the one a reader can read at a glance; counts where it is not, because a split cannot be
 * written as a chain of arrows and a summary that pretended otherwise would name a filter nobody
 * built. <b>Nothing wired to the output is its own line</b> rather than being folded into "no
 * filter": the blocks are there, and what they are not is connected.</p>
 */
export function chainSummary(
  blocks: readonly FilterBlockState[],
  allBypassed = false,
  wires: readonly FilterWire[] = [],
): string {
  if (allBypassed) return 'Bypassed'
  if (blocks.length === 0) return 'No filter'

  const live = blocks.filter((b) => !b.bypassed)
  if (live.length === 0) return 'All blocks bypassed'
  if (!wires.some((w) => isTerminal(w.to))) return 'Nothing wired to the output'

  const path = singlePathOrder(blocks, wires)
  if (path === null) return `${blocks.length} blocks, ${wires.length} wires`

  const byId = new Map(blocks.map((b) => [b.id, b]))
  return path
    .map((id) => byId.get(id)!)
    .filter((b) => !b.bypassed)
    .map(blockLabel)
    .join(' → ')
}

/**
 * The little response curve on a kind's tile, as an SVG path.
 *
 * <p><b>Computed from the real arithmetic, not drawn by hand</b>, which is the rule
 * <code>scope/mathFigures.ts</code> already follows: a figure derived from the thing it depicts
 * cannot come to disagree with it, where a hand-drawn one silently can. The nominal settings are
 * chosen so each shape fills the box — a corner a third of the way along, a peak that reaches the
 * top — rather than to be representative of anything.</p>
 *
 * @param width  the box, in the same units the caller's viewBox uses
 * @param height the box
 */
const figureCache = new Map<string, string>()

/**
 * The kernel the impulse tile's figure is drawn from: a damped resonance with two reflections
 * behind it, at 48 kS/s.
 *
 * <p><b>A kernel rather than a curve, so the figure is still computed from the real arithmetic</b>
 * — `kernelTransferAt` draws it exactly as it draws a file the bench loads, which is the rule every
 * other tile follows and the reason none of them can drift from what it depicts.</p>
 *
 * <p>What it comes out as is a resonant hump with comb ripple over it, which is what a measured
 * cabinet or transducer response looks like and is unmistakable beside the six smooth shapes
 * around it. The figures are chosen for that picture rather than to be any real device: a 900 Hz
 * resonance decaying over about 3 ms, and reflections at 1.1 and 2.3 ms.</p>
 */
const NOMINAL_IMPULSE: readonly number[] = (() => {
  const rate = 48000
  const taps = 192
  const kernel = new Array<number>(taps).fill(0)
  for (let n = 0; n < taps; n++) {
    const t = n / rate
    kernel[n] = Math.exp(-t / 0.0011) * Math.sin(2 * Math.PI * 900 * t)
  }

  // Two reflections, which is where the ripple comes from. Opposite signs so the comb has both a
  // null and a lift inside the drawn decade rather than one gentle tilt.
  kernel[Math.round(0.0011 * rate)] += 0.55
  kernel[Math.round(0.0023 * rate)] -= 0.35

  // To unit peak response, so the figure sits in its box whatever those figures are changed to.
  let peak = 0
  for (let i = 1; i <= 256; i++) {
    const { re, im } = kernelTransferAt(kernel, (i * rate) / 2 / 256, rate)
    peak = Math.max(peak, Math.hypot(re, im))
  }

  return peak > 0 ? kernel.map((v) => v / peak) : kernel
})()

/**
 * The delay's figure, drawn rather than computed — the one kind here whose response says nothing.
 *
 * <p>Every other tile is its own magnitude curve, which is what makes the shape the label. A
 * delay's magnitude is <em>flat</em>, so a computed figure would be a horizontal line: the one
 * shape that distinguishes nothing, and the same problem the loaded impulse response had from the
 * other direction. What a delay does is visible in time rather than in frequency, so the figure is
 * a time-domain one — a pulse, the same pulse later, and an arrow from the first to the second.</p>
 *
 * <p>One path with four subpaths rather than four elements, because the tile renders exactly one
 * <code>&lt;path&gt;</code> and every stroke on it is the same weight and colour.</p>
 */
function delayFigurePath(width: number, height: number): string {
  const base = height - 2
  const top = Math.max(height * 0.2, 2)
  const mid = height * 0.5
  const from = width * 0.22
  const to = width * 0.72
  const head = width * 0.08
  const barb = Math.max(height * 0.14, 1.6)
  const n = (v: number) => v.toFixed(1)

  return [
    `M${n(1)} ${n(base)} L${n(width - 1)} ${n(base)}`,
    `M${n(from)} ${n(base)} L${n(from)} ${n(top)}`,
    `M${n(to)} ${n(base)} L${n(to)} ${n(top)}`,
    `M${n(from + head * 0.6)} ${n(mid)} L${n(to - head * 0.3)} ${n(mid)}`,
    `M${n(to - head)} ${n(mid - barb)} L${n(to - head * 0.3)} ${n(mid)} L${n(to - head)} ${n(mid + barb)}`,
  ].join(' ')
}

export function kindFigurePath(kind: FilterKind, width = 40, height = 16): string {
  const key = `${kind}:${width}:${height}`
  const cached = figureCache.get(key)
  if (cached !== undefined) return cached

  if (kind === 'delay') {
    const drawn = delayFigurePath(width, height)
    figureCache.set(key, drawn)
    return drawn
  }

  const RATE = 48000
  const NOMINAL: Record<FilterKind, FilterBlock> = {
    lowpass: { kind: 'lowpass', frequencyHz: 1500, q: 0.707, gainDb: 0, order: 2 },
    highpass: { kind: 'highpass', frequencyHz: 1500, q: 0.707, gainDb: 0, order: 2 },
    peaking: { kind: 'peaking', frequencyHz: 1000, q: 1.2, gainDb: 11, order: 2 },
    notch: { kind: 'notch', frequencyHz: 1000, q: 1.6, gainDb: 0, order: 2 },
    graphiceq: {
      kind: 'graphiceq',
      frequencyHz: 0,
      q: 0.707,
      gainDb: 0,
      order: 2,
      equaliser: { gainsDb: [9, 4, -2, -7, -3, 3, 8, 10, 5, 0], startHz: 31.25, bandsPerOctave: 1 },
    },
    response: {
      kind: 'response',
      frequencyHz: 0,
      q: 0.707,
      gainDb: 0,
      order: 2,
      response: {
        points: [
          { freqHz: 20, gainDb: 10 },
          { freqHz: 300, gainDb: 10 },
          { freqHz: 900, gainDb: -10 },
          { freqHz: 20000, gainDb: -10 },
        ],
        taps: 127,
      },
    },
    // Its figure does not come from here -- see NOMINAL_IMPULSE, which is what it is drawn from.
    // The entry exists so the table stays total: a tenth kind must say what it draws rather than
    // fall through to whichever branch came first.
    convolution: { kind: 'convolution', frequencyHz: 0, q: 0.707, gainDb: 0, order: 2 },
    // A level really is a flat line, and that is the point of its tile: among nine curves that all
    // bend, the one that does not, drawn off centre, is unmistakable. +9 dB rather than the
    // default's -6 because a line above the middle reads as "more" at 14 px.
    gain: { kind: 'gain', frequencyHz: 0, q: 0.707, gainDb: 9, order: 2 },
    // Returned above, from delayFigurePath: a flat magnitude is the one shape that says nothing,
    // so a delay is drawn in time instead. The entry keeps this table total.
    delay: { kind: 'delay', frequencyHz: 0, q: 0.707, gainDb: 0, order: 2, delaySeconds: 0.001 },
  }

  // Through the same seam a node on the canvas uses, so a kind that is not sections -- the FIR --
  // draws its own real response rather than a flat line. Memoised because a design is not free and
  // this is read from a template.
  //
  // The one exception is the loaded impulse response, whose coefficients are a FILE: there is
  // nothing in the block for a figure to be derived from, and a block with no file is unity, which
  // would draw this tile as a flat line -- the one shape that says nothing. It is still computed
  // rather than drawn, from a nominal kernel; see NOMINAL_IMPULSE.
  const transfer =
    kind === 'convolution'
      ? (freqHz: number) => kernelTransferAt(NOMINAL_IMPULSE, freqHz, RATE)
      : blockTransfer(NOMINAL[kind], RATE)
  const LO = 20
  const HI = 20000
  const decades = Math.log10(HI / LO)
  const SPAN_DB = 13
  const points: string[] = []
  const STEPS = 28
  for (let i = 0; i <= STEPS; i++) {
    const freq = LO * Math.pow(HI / LO, i / STEPS)
    const { re, im } = transfer(freq)
    const magnitudeDb = 20 * Math.log10(Math.max(Math.hypot(re, im), 1e-12))
    const x = (Math.log10(freq / LO) / decades) * (width - 2) + 1
    // 0 dB sits a little above the middle, so a cut has somewhere to go and a boost fits.
    const y = Math.min(Math.max(height / 2 - 1 - (magnitudeDb / SPAN_DB) * (height / 2 - 1), 1), height - 1)
    points.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
  }

  const path = points.join(' ')
  figureCache.set(key, path)
  return path
}
