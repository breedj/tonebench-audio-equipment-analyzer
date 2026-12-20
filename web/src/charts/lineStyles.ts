/**
 * The colour and dash of every chart line a user can restyle, and how the three layers that decide
 * them are combined.
 *
 * <p><b>Three layers, most specific first.</b> A measurement's own override (set from the legend
 * chip on its chart, stored in that measurement's <code>params_json</code> as
 * <code>chartLineStyles</code>), then the bench's global setting (Configuration ▸ Chart lines,
 * stored in the configuration database as <code>ui.lineStyles</code>), then the built-in default in
 * {@link LINE_ROLES}. The built-in defaults are the constants each chart drew with before this
 * existed, copied exactly — dash arrays included — so a bench that never opens the page sees no
 * change at all, which <code>lineStyles.test.ts</code> pins.</p>
 *
 * <p><b>A global setting has a colour per theme; an override has one colour.</b> Reports and
 * screenshots always draw in the light theme, so a global default chosen to read on the dark well
 * could vanish on paper — the page shows both columns for that reason. An override is a choice made
 * looking at one chart of one measurement, and asking for it twice would be a second question about
 * a decision already made; it is used in both themes.</p>
 *
 * <p><b>A role names a line, not a series.</b> One role can be drawn by several series (the left
 * and right peak-hold share one), and the stored-result roles are a palette indexed by the
 * result's position among those drawn. An override's key is either a role id, or for a stored result
 * <code>result:&lt;id&gt;:&lt;channel&gt;</code> — tied to the result rather than to its position,
 * so ticking another result on or off does not move a colour somebody chose.</p>
 *
 * <p>Pure, so it can be tested: nothing in a <code>.vue</code> is, under the node environment vitest
 * runs in.</p>
 */

import { SWEEP_TRACE_COLORS, type SweepTraceColorKey } from '../sweep/traceColors'

/** The named line styles a user can pick. A built-in default may carry an exact pattern of its own. */
export type LineDash = 'solid' | 'dashed' | 'dotted' | 'dashdot'

export const LINE_DASHES: readonly { id: LineDash; label: string; pattern: number[] | undefined }[] = [
  { id: 'solid', label: 'Solid', pattern: undefined },
  { id: 'dashed', label: 'Dashed', pattern: [6, 3] },
  { id: 'dotted', label: 'Dotted', pattern: [2, 2] },
  { id: 'dashdot', label: 'Dash-dot', pattern: [8, 3, 2, 3] },
]

export function isLineDash(value: unknown): value is LineDash {
  return typeof value === 'string' && LINE_DASHES.some((d) => d.id === value)
}

/** The pattern a named style is drawn with; undefined is a solid line, which is what uPlot takes. */
export function dashPattern(dash: LineDash): number[] | undefined {
  const pattern = LINE_DASHES.find((d) => d.id === dash)?.pattern
  return pattern && [...pattern]
}

/** A built-in default: what a role draws with when nobody has said otherwise. */
export interface LineRole {
  /** The row's label on the configuration page. */
  label: string
  /** The section the row sits in on that page — one per chart family. */
  group: string
  light: string
  dark: string
  dash: LineDash
  /**
   * The exact pattern the chart drew before this existed, where it is not one of the four named
   * ones. Used only while nobody has chosen a style, so the default stays pixel-identical.
   */
  pattern?: number[]
  /**
   * Whether the chart draws the dash from something else — a stored result's dash on the spectrum
   * is its channel's — so the page offers a colour and no style for it.
   */
  colourOnly?: boolean
  /**
   * The opposite: a line whose colour is decided by something else — a stored sweep is drawn in
   * each quantity's own hue and told apart by its dash — so the page offers a style and no colour.
   * Its `light`/`dark` are a neutral the swatch is drawn in, never a line's colour.
   */
  styleOnly?: boolean
  /**
   * What Configuration ▸ Chart lines shows in the column a colour-only or style-only row does not
   * set, and its tooltip: "By channel" for the FFT's results, "By quantity" for the sweeps' runs.
   */
  note?: { text: string; title: string }
}

/** The neutral a style-only row's swatch is drawn in; never a line's colour. */
const NEUTRAL: [string, string] = ['#6b7280', '#9ca3af']

/** The colours the FFT screen's stored results take, in the order they are ticked. */
const FFT_RESULT_COLORS = ['#E07B16', '#1A7A3C', '#C62828', '#7B3FB8', '#0F8B8D', '#8D5524', '#C2185B', '#7A8B1A']

/** How many stored results a palette has before it wraps round. */
export const RESULT_PALETTE_SIZE = FFT_RESULT_COLORS.length

function resultRoles(prefix: string, group: string, colors: readonly string[]): Record<string, LineRole> {
  const roles: Record<string, LineRole> = {}
  colors.forEach((c, i) => {
    roles[`${prefix}.result.${i + 1}`] = { label: `Stored result ${i + 1}`, group, light: c, dark: c, dash: 'solid', colourOnly: true }
  })
  return roles
}

/**
 * The sweep chart's quantities, hue = quantity (see measurements/sweepOverlayStyles.ts). Their style
 * is the style of the curve being read — the live one, or the first stored result when nothing is
 * live — the others being told apart by the `sweep.run.N` dashes.
 */
const SWEEP_QUANTITIES: readonly [SweepTraceColorKey, string][] = [
  ['magnitude', 'Magnitude'],
  ['thd', 'THD'],
  ['thdn', 'THD+N'],
  ['d2', 'D2'],
  ['d3', 'D3'],
  ['d4', 'D4'],
  ['d5', 'D5'],
  ['d6plus', 'D6+'],
  ['noise', 'Noise'],
  ['snr', 'SNR'],
  ['sinad', 'SINAD'],
  ['linearity', 'Gain deviation'],
]

function sweepRoles(): Record<string, LineRole> {
  const roles: Record<string, LineRole> = {}
  for (const [key, label] of SWEEP_QUANTITIES) {
    const [light, dark] = SWEEP_TRACE_COLORS[key]
    roles[`sweep.${key}`] = { label, group: 'Sweeps (THD and IMD)', light, dark, dash: 'solid' }
  }
  // The eight stored-run dashes, which is what tells the runs apart on that chart.
  Object.assign(roles, runRoles('sweep', 'Sweeps (THD and IMD)'))
  return roles
}

/**
 * The frequency-response chart (Bode, Nyquist, Nichols, and the impulse screen's gated response):
 * hue is the quantity, and each stored result a hue of its own (measurements/responseOverlayColors.ts).
 */
const RESPONSE_GROUP = 'Frequency response'
const RESPONSE_RESULT_COLORS: readonly (readonly [string, string])[] = [
  ['#b91c1c', '#f87171'], // red -- deep enough to stay off the live right channel's orange
  ['#0891b2', '#22d3ee'], // cyan
  ['#eab308', '#facc15'], // gold
  ['#84cc16', '#bef264'], // lime -- a green would sit on the coherence curve's emerald
  ['#78350f', '#d6a06b'], // brown
  ['#4d7c0f', '#a3e635'], // olive
  ['#1e3a8a', '#93c5fd'], // navy
  ['#64748b', '#94a3b8'], // slate
]

/** The eight stored-run dashes the sweep and crosstalk charts tell runs apart by, with their nearest names. */
const RUN_DASHES: readonly [LineDash, number[]][] = [
  ['dashed', [10, 5]],
  ['dotted', [2, 4]],
  ['dashdot', [12, 4, 2, 4]],
  ['dashed', [20, 5]],
  ['dashed', [5, 3]],
  ['dashdot', [12, 3, 2, 3, 2, 3]],
  ['dotted', [2, 8]],
  ['dashdot', [24, 4, 6, 4]],
]

function runRoles(prefix: string, group: string, note?: LineRole['note']): Record<string, LineRole> {
  const roles: Record<string, LineRole> = {}
  RUN_DASHES.forEach(([dash, pattern], i) => {
    roles[`${prefix}.run.${i + 1}`] = {
      label: `Stored result ${i + 1}`,
      group,
      light: NEUTRAL[0],
      dark: NEUTRAL[1],
      dash,
      pattern: [...pattern],
      styleOnly: true,
      ...(note ? { note } : {}),
    }
  })
  return roles
}

function responseRoles(): Record<string, LineRole> {
  const roles: Record<string, LineRole> = {
    'resp.gain': { label: 'Gain', group: RESPONSE_GROUP, light: '#111827', dark: '#f3f4f6', dash: 'solid' },
    'resp.left': { label: 'Left input', group: RESPONSE_GROUP, light: '#2563eb', dark: '#60a5fa', dash: 'solid' },
    'resp.right': { label: 'Right input', group: RESPONSE_GROUP, light: '#ea580c', dark: '#fb923c', dash: 'solid' },
    'resp.phase': { label: 'Phase', group: RESPONSE_GROUP, light: '#7c3aed', dark: '#a78bfa', dash: 'dashed', pattern: [4, 3] },
    'resp.coherence': { label: 'Coherence', group: RESPONSE_GROUP, light: '#059669', dark: '#34d399', dash: 'dotted' },
    'resp.delay': { label: 'Delay', group: RESPONSE_GROUP, light: '#db2777', dark: '#f472b6', dash: 'dashed', pattern: [10, 4] },
    'resp.target': { label: 'Target curve', group: RESPONSE_GROUP, light: '#0d9488', dark: '#2dd4bf', dash: 'dashed', pattern: [8, 4] },
  }
  RESPONSE_RESULT_COLORS.forEach(([light, dark], i) => {
    // A stored result's magnitude is solid, its phase and delay a fixed dash: a colour per result.
    roles[`resp.result.${i + 1}`] = {
      label: `Stored result ${i + 1}`,
      group: RESPONSE_GROUP,
      light,
      dark,
      dash: 'solid',
      colourOnly: true,
      note: { text: 'Solid', title: "A stored result's magnitude is solid and its phase and delay dashed, all in its own colour." },
    }
  })
  return roles
}

/** Crosstalk: colour is the driving channel, and a stored run is told apart by its dash. */
function crosstalkRoles(): Record<string, LineRole> {
  return {
    'xtalk.lToR': { label: 'L → R (left driving)', group: 'Crosstalk', light: '#2563eb', dark: '#60a5fa', dash: 'solid' },
    'xtalk.rToL': { label: 'R → L (right driving)', group: 'Crosstalk', light: '#ea580c', dark: '#fb923c', dash: 'solid' },
    ...runRoles('xtalk', 'Crosstalk', { text: 'By direction', title: "Drawn in the driving channel's colour; told apart by its style." }),
  }
}

const IMPEDANCE_GROUP = 'Impedance and output impedance'

/**
 * ImpedanceChart and ImpedancePlaneChart, on the impedance and output-impedance screens alike: the
 * hue is the quantity (|Z| near-black, phase violet), and a stored run is told apart by its dash,
 * which its |Z| and phase curves share -- the sweep arrangement.
 */
function impedanceRoles(): Record<string, LineRole> {
  return {
    'imp.z': { label: '|Z|', group: IMPEDANCE_GROUP, light: '#111827', dark: '#f3f4f6', dash: 'solid' },
    'imp.phase': { label: 'Phase', group: IMPEDANCE_GROUP, light: '#7c3aed', dark: '#a78bfa', dash: 'dashed', pattern: [4, 3] },
    'imp.coherence': { label: 'Coherence', group: IMPEDANCE_GROUP, light: '#059669', dark: '#34d399', dash: 'solid' },
    // The short standard drawn as the impedance it is; its phase takes the phase line's dash in
    // this colour, colour saying which curve and dash which quantity.
    'imp.short': { label: 'Short calibration', group: IMPEDANCE_GROUP, light: '#c2410c', dark: '#fb923c', dash: 'dotted', pattern: [2, 3] },
    ...runRoles('imp', IMPEDANCE_GROUP),
  }
}

const CURVE_GROUP = 'CMRR, input noise, monitor, wow & flutter, pot tracking'
/** Where a curve screen's secondary line takes its colour from. */
const BY_INPUT: LineRole['note'] = { text: 'By input', title: 'Drawn in the colour of the input it belongs to (on pot tracking, the error line’s).' }

/**
 * The five curve screens, which draw alike: one colour per input, a stored run told apart by its
 * dash (`curve.run.N`, style-only), and on three of them a secondary line in the input's colour with
 * a dash of its own. Pot tracking draws one line, the left-less-right error, in a colour of its own.
 * Every built-in is the constant the chart drew with.
 */
function curveRoles(): Record<string, LineRole> {
  const secondary = (label: string, dash: LineDash, pattern: number[]): LineRole => ({
    label,
    group: CURVE_GROUP,
    light: NEUTRAL[0],
    dark: NEUTRAL[1],
    dash,
    pattern,
    styleOnly: true,
    note: BY_INPUT,
  })
  return {
    'curve.left': { label: 'Left input', group: CURVE_GROUP, light: '#2563eb', dark: '#60a5fa', dash: 'solid' },
    'curve.right': { label: 'Right input', group: CURVE_GROUP, light: '#ea580c', dark: '#fb923c', dash: 'solid' },
    'cmrr.commonMode': secondary('CMRR: common-mode gain', 'dashed', [6, 4]),
    'noise.gain': secondary('Input noise: gain', 'dashed', [6, 4]),
    'noise.floor': { label: 'Input noise: analyzer floor', group: CURVE_GROUP, light: '#737373', dark: '#a3a3a3', dash: 'dotted', pattern: [2, 3] },
    'monitor.second': secondary('Monitor: right-axis figure', 'dashed', [5, 4]),
    'pot.trace': { label: 'Pot tracking: error', group: CURVE_GROUP, light: '#ea580c', dark: '#fb923c', dash: 'solid' },
    'pot.tolerance': { label: 'Pot tracking: tolerance', group: CURVE_GROUP, light: '#16a34a', dark: '#4ade80', dash: 'dashed', pattern: [6, 4] },
    ...runRoles('curve', CURVE_GROUP, BY_INPUT),
  }
}

const IMPULSE_GROUP = 'Impulse response'

/**
 * The impulse screen's curve views -- the impulse, the step response, the energy decay and the
 * harmonics; its gated response is the frequency-response chart and reads `resp.*`, and its decay
 * surfaces are colour maps. One line draws the impulse, the step and the decay, the fit beside it
 * is the T30 or T20, and each harmonic order has its own colour, which is the same in every run (so
 * colour only). A stored run is told apart by its dash, `impulse.run.N`, in the colour of the line it
 * is a run of. Every built-in is the constant the charts drew with.
 */
function impulseRoles(): Record<string, LineRole> {
  const order = (n: number, light: string, dark: string): LineRole => ({
    label: `Harmonic H${n}`,
    group: IMPULSE_GROUP,
    light,
    dark,
    dash: 'solid',
    colourOnly: true,
    note: { text: 'Solid', title: 'The live run is solid; a stored run takes its own dash, in the order’s colour.' },
  })
  return {
    'impulse.trace': { label: 'Impulse, step response and decay', group: IMPULSE_GROUP, light: '#1d6fd0', dark: '#60a5fa', dash: 'solid' },
    'impulse.fit': { label: 'T30 / T20 fit', group: IMPULSE_GROUP, light: '#b45309', dark: '#f59e0b', dash: 'dashed', pattern: [6, 4] },
    // The colours measurements/harmonicOrders.ts has always held; the display rail's swatches read these too.
    'impulse.h2': order(2, '#1d6fd0', '#60a5fa'),
    'impulse.h3': order(3, '#15803d', '#4ade80'),
    'impulse.h4': order(4, '#b45309', '#fbbf24'),
    'impulse.h5': order(5, '#c62828', '#f87171'),
    ...runRoles('impulse', IMPULSE_GROUP, { text: 'By line', title: 'Drawn in the colour of the line it is a run of.' }),
  }
}

/** The role an impulse harmonic order is drawn in; an order past H5 takes H5's, as the chart always did. */
export function impulseHarmonicRole(order: number): string {
  return `impulse.h${Math.min(5, Math.max(2, Math.round(order)))}`
}

const SCOPE_GROUP = 'Oscilloscope'
/**
 * What the Chart lines page says where a scope trace has no style: everything drawn from the capture
 * is solid (Joost, 2026-11-21), a dash beating against the sample grid and shimmering as the window
 * moves -- which is also why these are colour-only.
 */
const SCOPE_SOLID: LineRole['note'] = {
  text: 'Solid',
  title: 'Drawn solid on the oscilloscope: a dash beats against the sample grid and shimmers as the window moves.',
}

/**
 * OscilloscopeScreenChart, its zoom strip and its X-Y figure. One colour for both themes, as the
 * chart has always drawn. A derived trace (the residual, the math traces) keeps a dash, which says
 * it is not a measured waveform; the captured ones and the stored ones are colour-only.
 */
function scopeRoles(): Record<string, LineRole> {
  const solid = (label: string, colour: string): LineRole => ({
    label,
    group: SCOPE_GROUP,
    light: colour,
    dark: colour,
    dash: 'solid',
    colourOnly: true,
    note: SCOPE_SOLID,
  })
  return {
    'scope.left': solid('Left input', '#3b82f6'),
    'scope.right': solid('Right input', '#f97316'),
    'scope.residual.left': { label: 'Left residual', group: SCOPE_GROUP, light: '#93c5fd', dark: '#93c5fd', dash: 'dashed', pattern: [4, 3] },
    'scope.residual.right': { label: 'Right residual', group: SCOPE_GROUP, light: '#fdba74', dark: '#fdba74', dash: 'dashed', pattern: [4, 3] },
    'scope.math.1': { label: 'Math 1', group: SCOPE_GROUP, light: '#a855f7', dark: '#a855f7', dash: 'solid' },
    'scope.math.2': { label: 'Math 2', group: SCOPE_GROUP, light: '#ec4899', dark: '#ec4899', dash: 'dashed', pattern: [7, 4] },
    // A stored capture's own hue family, a later one lifted toward white (scope/references.ts).
    'scope.ref.left': solid('Stored capture, left', '#0d9488'),
    'scope.ref.right': solid('Stored capture, right', '#65a30d'),
    'scope.mask': { ...solid('Pass/fail mask', '#ea580c'), note: { text: 'Filled band', title: 'The mask is drawn as the band between its edges.' } },
    'scope.xy': { ...solid('X-Y figure', '#0f766e'), dark: '#2dd4bf' },
  }
}

export const LINE_ROLES: Readonly<Record<string, LineRole>> = {
  'fft.live.left': { label: 'Left input', group: 'Spectrum', light: '#1D6FD0', dark: '#1D6FD0', dash: 'solid' },
  'fft.live.right': { label: 'Right input', group: 'Spectrum', light: '#1D6FD0', dark: '#1D6FD0', dash: 'dashed' },
  // The per-column mean, drawn while the max line dims. On a noise floor the max sits 2-4 dB above
  // the level the noise density reports, and the mean lands where the number is; the max is not
  // hidden, being what finds a single-bin spur. Its own hue, not a shade of the live colour: it is
  // a different statistic of the same capture.
  'fft.mean.left': { label: 'Column mean, left', group: 'Spectrum', light: '#059669', dark: '#059669', dash: 'solid' },
  'fft.mean.right': { label: 'Column mean, right', group: 'Spectrum', light: '#059669', dark: '#059669', dash: 'dashed' },
  // Not a shade of either run colour, so it reads as its own thing. yellow-600 rather than 500
  // (Joost, 2026-09-29): a 1 px dotted yellow-500 line was hard to follow over the light well.
  'fft.peakHold': { label: 'Peak hold', group: 'Spectrum', light: '#ca8a04', dark: '#ca8a04', dash: 'dotted' },
  ...resultRoles('fft', 'Spectrum', FFT_RESULT_COLORS),
  ...sweepRoles(),
  ...responseRoles(),
  ...crosstalkRoles(),
  ...impedanceRoles(),
  ...curveRoles(),
  ...impulseRoles(),
  ...scopeRoles(),
}

/** The sections of the configuration page, in the order their roles were declared. */
export function lineRoleGroups(): { group: string; roles: { id: string; role: LineRole }[] }[] {
  const groups: { group: string; roles: { id: string; role: LineRole }[] }[] = []
  for (const [id, role] of Object.entries(LINE_ROLES)) {
    let entry = groups.find((g) => g.group === role.group)
    if (!entry) groups.push((entry = { group: role.group, roles: [] }))
    entry.roles.push({ id, role })
  }
  return groups
}

/** One row of the global document: anything left out follows the built-in default. */
export interface LineStyleSetting {
  light?: string | null
  dark?: string | null
  dash?: LineDash | null
}

/** One line's override on one measurement. */
export interface LineStyleOverride {
  color?: string | null
  dash?: LineDash | null
}

export type LineStyleSettings = Record<string, LineStyleSetting>
export type LineStyleOverrides = Record<string, LineStyleOverride>

export interface ResolvedLineStyle {
  color: string
  /** The uPlot dash pattern, undefined for solid. A fresh array, so a caller may keep it. */
  dash: number[] | undefined
}

const HEX = /^#[0-9a-f]{6}$/i

/** A colour this module will draw: `#rrggbb` only, so a hand-edited document cannot inject CSS. */
export function isLineColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value)
}

/**
 * The key a stored result's line is overridden under: one channel of it on a chart that tells
 * channels apart by dash, or `run` on one that tells runs apart by dash.
 */
export function resultLineKey(resultId: number, part: 'left' | 'right' | 'run'): string {
  return `result:${resultId}:${part}`
}

/**
 * Resolves one line.
 *
 * @param role The built-in role whose default and global setting apply.
 * @param overrideKey The key the measurement's override is looked up under — the role itself for a
 *   live line, {@link resultLineKey} for a stored result.
 */
export function resolveLineStyle(
  role: string,
  dark: boolean,
  settings: LineStyleSettings | null | undefined,
  overrides?: LineStyleOverrides | null,
  overrideKey: string = role,
): ResolvedLineStyle {
  const base = LINE_ROLES[role]
  if (!base) throw new Error(`No line role "${role}".`)
  const global = settings?.[role]
  const own = overrides?.[overrideKey]

  const themed = dark ? global?.dark : global?.light
  const color = isLineColor(own?.color) ? own.color : isLineColor(themed) ? themed : dark ? base.dark : base.light

  const chosen = isLineDash(own?.dash) ? own.dash : isLineDash(global?.dash) && !base.colourOnly ? global.dash : null
  const dash = chosen !== null ? dashPattern(chosen) : base.pattern ? [...base.pattern] : dashPattern(base.dash)
  return { color, dash }
}

/**
 * The colour somebody chose for a role -- on the measurement or on the bench -- or null where it is
 * still the built-in. For a drawing that keeps a built-in shade of its own and follows only a
 * deliberate choice, the scope's eye view being the one.
 */
export function chosenLineColor(
  role: string,
  dark: boolean,
  settings: LineStyleSettings | null | undefined,
  overrides?: LineStyleOverrides | null,
): string | null {
  const own = overrides?.[role]?.color
  if (isLineColor(own)) return own
  const themed = dark ? settings?.[role]?.dark : settings?.[role]?.light
  return isLineColor(themed) ? themed : null
}

/**
 * A role's colour as a `[light, dark]` pair, resolved through the three layers — for a chart that
 * picks the half of a pair its palette is in (charts/palette.ts) rather than asking for a theme.
 */
export function lineStylePair(
  role: string,
  settings: LineStyleSettings | null | undefined,
  overrides?: LineStyleOverrides | null,
  overrideKey: string = role,
): [string, string] {
  return [
    resolveLineStyle(role, false, settings, overrides, overrideKey).color,
    resolveLineStyle(role, true, settings, overrides, overrideKey).color,
  ]
}

/** The named style a line is drawn in now, for the pickers to show; a built-in pattern reads as its named style. */
export function resolvedDashName(
  role: string,
  settings: LineStyleSettings | null | undefined,
  overrides?: LineStyleOverrides | null,
  overrideKey: string = role,
): LineDash {
  const base = LINE_ROLES[role]
  if (!base) throw new Error(`No line role "${role}".`)
  const own = overrides?.[overrideKey]?.dash
  if (isLineDash(own)) return own
  const global = settings?.[role]?.dash
  if (isLineDash(global) && !base.colourOnly) return global
  return base.dash
}

/** A dash pattern as an SVG `stroke-dasharray`, for a swatch beside the line it stands for. */
export function dashArrayAttr(dash: number[] | undefined): string | undefined {
  return dash && dash.length > 0 ? dash.join(' ') : undefined
}

/**
 * Keeps only what this build can draw: known roles, `#rrggbb` colours and named styles. Read on the
 * way in from either store, the documents being reachable by hand and the overrides travelling with
 * a project file that a newer build may have written.
 */
export function cleanLineStyleSettings(raw: unknown): LineStyleSettings {
  const out: LineStyleSettings = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!LINE_ROLES[id] || !value || typeof value !== 'object') continue
    const v = value as Record<string, unknown>
    const entry: LineStyleSetting = {}
    if (isLineColor(v.light)) entry.light = v.light
    if (isLineColor(v.dark)) entry.dark = v.dark
    if (isLineDash(v.dash)) entry.dash = v.dash
    if (Object.keys(entry).length > 0) out[id] = entry
  }
  return out
}

/** As {@link cleanLineStyleSettings}, for a measurement's overrides; a key need not be a role. */
export function cleanLineStyleOverrides(raw: unknown): LineStyleOverrides {
  const out: LineStyleOverrides = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (key.length === 0 || key.length > 80 || !value || typeof value !== 'object') continue
    const v = value as Record<string, unknown>
    const entry: LineStyleOverride = {}
    if (isLineColor(v.color)) entry.color = v.color
    if (isLineDash(v.dash)) entry.dash = v.dash
    if (Object.keys(entry).length > 0) out[key] = entry
  }
  return out
}

/**
 * One map with one key changed, and a key left with nothing in it removed — so "reset" leaves no
 * empty entry behind for the dirty check or the stored document to carry.
 */
export function withEntry<T extends object>(map: Record<string, T>, key: string, entry: T | null): Record<string, T> {
  const next = { ...map }
  const kept = entry ? Object.fromEntries(Object.entries(entry).filter(([, v]) => v !== null && v !== undefined)) : {}
  if (Object.keys(kept).length === 0) delete next[key]
  else next[key] = kept as T
  return next
}
