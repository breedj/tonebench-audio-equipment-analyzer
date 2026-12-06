import type { ComplexPoint } from './complexPlane'
import { formatHz } from './format'
import { stabilityMargins, wrap180 } from './margins'
import { MIN_DB_RADIUS, nyquistRadius, type NyquistRadiusMode } from './projection'
import { evaluateModel, singularityInBand, type MeasuredBand, type RationalModel, type Singularity } from './rationalFit'
import { mappedRadius, type SPlaneMap } from './splaneScale'

/**
 * The furniture of the two complex-plane pictures the designer redrew on 2026-12-06 — the s-plane
 * root map and the Nyquist plot — as arithmetic, so it can be pinned by tests. `ResponsePolarChart`
 * only paints what this returns; nothing inside a `.vue` is testable here.
 *
 * Two families of reference lines replace the rectangular grid on both planes, because on both the
 * quantity a reader wants is a *radius* or an *angle* rather than a coordinate:
 *
 * - on the s-plane, rings of constant natural frequency |s|/2π and rays of constant damping ζ
 *   (equivalently constant Q). The rays are straight under either radius scale, `LogModulus`
 *   preserving arg(s) exactly — see `splaneScale.ts` — which is what makes them worth drawing;
 * - on the Nyquist plot, rings of constant |G|, labelled in dB, with the unit circle among them.
 */

// --- s-plane ------------------------------------------------------------------

/** The damping rays drawn, the four a filter designer reads damping against. 0.707 is Butterworth's. */
export const ZETA_RAYS: readonly number[] = [0.1, 0.3, 0.5, 0.707]

/** Q to two significant figures, trailing zeros dropped: 5, 1.7, 1, 0.71. */
export function formatQ(q: number): string {
  if (!Number.isFinite(q)) return '∞'
  return String(Number(q.toPrecision(2)))
}

/** "ζ 0.5 · Q 1" — both names for the one quantity, because a reader knows one or the other. */
export function zetaRayLabel(zeta: number): string {
  return `ζ ${zeta} · Q ${formatQ(1 / (2 * zeta))}`
}

/**
 * The upper ray of constant ζ as a unit vector in the plane: σ = −ζ·|s|, ω = √(1 − ζ²)·|s|. The
 * lower ray is its mirror in the real axis.
 */
export function zetaRayDirection(zeta: number): { x: number; y: number } {
  const z = Math.min(1, Math.max(0, zeta))
  return { x: -z, y: Math.sqrt(1 - z * z) }
}

/** One ring of constant natural frequency, already in drawing coordinates. */
export interface FrequencyRing {
  hz: number
  /** The ring's radius in the map's drawing coordinates — `mappedRadius(map, hz)`. */
  radius: number
  /** Drawn darker: every third decade on a log radius, every tick on a linear one. */
  major: boolean
  /** Null where the ring is not labelled — on a linear radius the axis ticks already name it. */
  label: string | null
}

/** "1 Hz", "10 Hz", "1 kHz", "10 MHz" — a round frequency as a reader writes it. */
export function roundHzLabel(hz: number): string {
  if (hz >= 1e6) return `${Number((hz / 1e6).toPrecision(6))} MHz`
  if (hz >= 1e3) return `${Number((hz / 1e3).toPrecision(6))} kHz`
  return `${Number(hz.toPrecision(6))} Hz`
}

/**
 * The decade rings of a log radius — 1 Hz, 10 Hz, … — out to `maxRadius` in drawing coordinates.
 *
 * Starts a decade below the map's reference, which is where the warp turns over from linear to
 * logarithmic; below that every decade is crowded into the same few pixels around the origin and a
 * ring would be drawn on top of the last. Every third decade (1 Hz, 1 kHz, 1 MHz) is major, so the
 * engineering prefixes stand out from the rings between them.
 */
export function decadeRings(map: SPlaneMap, maxRadius: number): FrequencyRing[] {
  if (!(maxRadius > 0) || !Number.isFinite(maxRadius)) return []
  const out: FrequencyRing[] = []
  const first = Math.floor(Math.log10(map.refHz)) - 1
  for (let decade = first; decade <= first + 14; decade++) {
    const hz = Math.pow(10, decade)
    const radius = mappedRadius(map, hz)
    if (radius > maxRadius) break
    out.push({ hz, radius, major: ((decade % 3) + 3) % 3 === 0, label: roundHzLabel(hz) })
  }
  return out
}

/** The 1-2-5 step `niceTicks` would pick for `span` over `target` intervals. */
export function niceStep(span: number, target: number): number {
  if (!(span > 0) || !Number.isFinite(span) || target < 1) return 0
  const rough = span / target
  const magnitude = Math.pow(10, Math.floor(Math.log10(rough)))
  const normalised = rough / magnitude
  return (normalised > 5 ? 10 : normalised > 2 ? 5 : normalised > 1 ? 2 : 1) * magnitude
}

/**
 * The rings of a linear radius: one every half tick step, out to `maxHz`.
 *
 * The rings on a tick are major and unlabelled — the axis tick beside them already says the
 * frequency — and the rings half way between are labelled, which is how the design puts a number on
 * every ring without printing any of them twice.
 */
export function linearRings(maxHz: number, tickStepHz: number): FrequencyRing[] {
  if (!(maxHz > 0) || !(tickStepHz > 0)) return []
  const ringStep = tickStepHz / 2
  const out: FrequencyRing[] = []
  for (let k = 1; k * ringStep <= maxHz && k <= 200; k++) {
    const hz = Number((k * ringStep).toPrecision(12))
    const major = k % 2 === 0
    out.push({ hz, radius: hz, major, label: major ? null : roundHzLabel(hz) })
  }
  return out
}

/** How a root is coloured on the map: the frequency map's own four tones, one rule for both. */
export type PlaneRootTone = 'pole' | 'zero' | 'out' | 'rhp'

/** RHP wins over out-of-band, which wins over the kind — `poleZeroFrequencyMap.rootTone`'s rule. */
export function planeRootTone(s: Singularity, kind: 'pole' | 'zero', band: MeasuredBand | null): PlaneRootTone {
  if (s.isRhp) return 'rhp'
  if (!singularityInBand(s, band)) return 'out'
  return kind
}

/** Below this a root is "at 0 Hz": a fit's real root at DC lands at a few millihertz, not at zero. */
export const ORIGIN_HZ = 0.005

/**
 * The label a root carries on the map, or null for one that is not labelled.
 *
 * Only the roots a reader has to be told about are labelled unasked — a right-half-plane root, and
 * an out-of-band root drawn faded — plus an in-band *pair*, whose frequency and Q are what the map
 * is read for. An in-band real root is left to the hover, there usually being several of them on one
 * axis where their labels would collide.
 */
export function rootMapLabel(s: Singularity, tone: PlaneRootTone): string | null {
  const where = s.freqHz < ORIGIN_HZ ? '0 Hz' : formatHz(s.freqHz)
  if (tone === 'rhp') return `${where}${s.isPair ? ' pair' : ''}`
  if (tone === 'out') return `${where}${s.isPair ? ' ×2' : ''}`
  if (!s.isPair || s.q === null) return null
  return `${where} · Q ${formatQ(s.q)}`
}

/** The hover tooltip's two lines: "Pole pair · 78.6 kHz" and "Q 0.708 · ζ 0.706 · in band". */
export function rootTooltip(
  s: Singularity,
  kind: 'pole' | 'zero',
  band: MeasuredBand | null,
): { title: string; detail: string } {
  const name = kind === 'pole' ? 'Pole' : 'Zero'
  const where = s.freqHz < ORIGIN_HZ ? '0 Hz' : formatHz(s.freqHz)
  const title = `${name}${s.isPair ? ' pair' : ''} · ${where}`
  const parts: string[] = []
  if (s.q !== null) parts.push(`Q ${s.q.toFixed(3)}`)
  parts.push(`ζ ${s.zeta.toFixed(3)}`)
  parts.push(singularityInBand(s, band) ? 'in band' : 'out of band')
  if (s.isRhp) parts.push('right half-plane')
  return { title, detail: parts.join(' · ') }
}

/**
 * The roots crowded into the origin of a linear plane, which the map magnifies in an inset.
 *
 * A linear plane fitted to a 78 kHz pair puts a 12 Hz coupling pole 0.015 % of the way out — inside
 * the origin marker, where no number of pixels separates it from a zero beside it. "Crowded" is
 * within `fraction` of the window's half-extent; the inset is only worth drawing when something else
 * is *not* crowded, since otherwise the window already is that magnification.
 */
export function crowdedRoots<T extends { re: number; im: number }>(
  roots: readonly T[],
  halfExtentHz: number,
  fraction = 0.04,
): T[] {
  if (!(halfExtentHz > 0)) return []
  const limit = halfExtentHz * fraction
  const crowded = roots.filter((r) => Math.hypot(r.re, r.im) <= limit)
  return crowded.length > 0 && crowded.length < roots.length ? crowded : []
}

/** The inset's half-extent in hertz: the crowded roots with a margin, never zero. */
export function insetExtentHz(roots: readonly { re: number; im: number }[]): number {
  let extent = 0
  for (const r of roots) extent = Math.max(extent, Math.abs(r.re), Math.abs(r.im))
  return extent > 0 ? extent * 1.25 : 1
}

// --- Nyquist -----------------------------------------------------------------

/** "−6 dB", "+14 dB": whole decibels, signed, a real minus sign. */
export function signedDbLabel(db: number): string {
  const rounded = Math.round(db)
  if (rounded === 0) return '0 dB'
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)} dB`
}

export interface GainRing {
  gain: number
  /** The ring's radius in plane coordinates under the radius map in force. */
  radius: number
  label: string
}

/**
 * Rings of constant |G| on the 1-2-5 ladder, |G| = 1 left out — the unit circle is drawn on its own.
 *
 * Placed through `nyquistRadius`, so under the dB radius they are still rings of the |G| they name:
 * that map is monotone in |G|, so a ring of constant |G| stays a circle, only at a different radius.
 * Rings inside the dB map's floor are dropped, there being nothing there but the clamp.
 *
 * On the linear radius nothing below |G| = 0.5 is drawn, as the design has it: there every ring
 * under one is crowded into the unit disc around the origin, where the contour ends and the
 * frequency ticks sit, and a ring at 0.05 is a few pixels across. The dB radius exists to spread
 * exactly those levels out, so it keeps them.
 */
export function gainRings(mode: NyquistRadiusMode, floorDb: number, maxRadius: number): GainRing[] {
  if (!(maxRadius > 0) || !Number.isFinite(maxRadius)) return []
  const out: GainRing[] = []
  for (let decade = -3; decade <= 4; decade++) {
    for (const m of [1, 2, 5]) {
      const gain = Number((m * Math.pow(10, decade)).toPrecision(6))
      if (gain === 1 || (mode === 'Linear' && gain < 0.5)) continue
      const db = 20 * Math.log10(gain)
      const { r, clamped } = nyquistRadius(db, mode, floorDb)
      if (clamped || (mode === 'Db' && r <= MIN_DB_RADIUS) || r > maxRadius) continue
      out.push({ gain, radius: r, label: `|G| ${gain} · ${signedDbLabel(db)}` })
    }
  }
  return out
}

/** Where one curve crosses the negative real axis, and what that makes its gain margin. */
export interface TraceCrossing {
  freqHz: number
  /** Re G at the crossing: −|G|, the curve being on the negative real axis there. */
  re: number
  magDb: number
  /** −20·log10|Re| — positive with the crossing inside −1, negative outside it. */
  gainMarginDb: number
}

/**
 * The −180° crossing a curve's gain margin is read at: the worst one, as `stabilityMargins` reports
 * it, so the table beside the plot and the margin readout cannot quote two different crossings.
 *
 * The gain margin is the plain −20·log10|Re G| at that point. That is the margin of the loop as it
 * was measured, with whatever sign the Invert option has given it: whether the summing junction
 * subtracts is something only the user knows, and the curve here has already been sign-corrected.
 */
export function traceCrossing(curve: readonly ComplexPoint[]): TraceCrossing | null {
  const margins = stabilityMargins([...curve])
  if (margins.gainMarginDb === null || margins.phaseCrossoverHz === null) return null
  const magDb = -margins.gainMarginDb
  return {
    freqHz: margins.phaseCrossoverHz,
    re: -Math.pow(10, magDb / 20),
    magDb,
    gainMarginDb: margins.gainMarginDb,
  }
}

/** One |G| = 1 point: where the curve crosses the unit circle, and its phase there in (−180°, 180°]. */
export interface UnityCrossing {
  freqHz: number
  phaseDeg: number
}

export function unityCrossings(curve: readonly ComplexPoint[]): UnityCrossing[] {
  return stabilityMargins([...curve]).gainCrossings.map((c) => ({ freqHz: c.freqHz, phaseDeg: wrap180(c.phaseDeg) }))
}

/** "+22.9°", "−74.2°". */
export function signedDegLabel(deg: number): string {
  const v = Number(deg.toFixed(1)) + 0
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}°`
}

/**
 * The fitted model sampled on its own log grid across `band`: densely, so a 50-point stepped sweep
 * does not draw the model as the same polygon as the data — which would hide exactly the
 * disagreement the dashed curve exists to show.
 */
export function sampleModel(model: RationalModel, lowHz: number, highHz: number, steps = 400): ComplexPoint[] {
  if (!(lowHz > 0) || !(highHz > lowHz)) return []
  const ratio = Math.log(highHz / lowHz)
  const out: ComplexPoint[] = []
  for (let i = 0; i <= steps; i++) {
    const freqHz = lowHz * Math.exp((ratio * i) / steps)
    const h = evaluateModel(model, freqHz)
    if (!Number.isFinite(h.re) || !Number.isFinite(h.im)) continue
    out.push({
      freqHz,
      re: h.re,
      im: h.im,
      magDb: 20 * Math.log10(Math.hypot(h.re, h.im)),
      phaseDeg: (Math.atan2(h.im, h.re) * 180) / Math.PI,
    })
  }
  return out
}

/**
 * The decade frequencies inside a band — the fitted model's frequency ticks. Decades because they
 * are the frequencies a Bode plot labels, so a tick on the contour can be found on the other view.
 */
export function decadeFrequencies(lowHz: number, highHz: number): number[] {
  if (!(lowHz > 0) || !(highHz >= lowHz)) return []
  const out: number[] = []
  for (let d = Math.ceil(Math.log10(lowHz) - 1e-9); Math.pow(10, d) <= highHz * (1 + 1e-9) && out.length < 24; d++) {
    out.push(Number(Math.pow(10, d).toPrecision(6)))
  }
  return out
}

/** The point on a sampled curve nearest to `freqHz` in log frequency, or null for an empty curve. */
export function nearestInFrequency(curve: readonly ComplexPoint[], freqHz: number): ComplexPoint | null {
  let best: ComplexPoint | null = null
  let bestDistance = Infinity
  for (const p of curve) {
    const d = Math.abs(Math.log(p.freqHz) - Math.log(freqHz))
    if (d < bestDistance) {
      bestDistance = d
      best = p
    }
  }
  return best
}

/**
 * Keep the items whose screen positions are at least `minPx` from every one kept before — rings
 * crowding the origin of a log plane, frequency ticks bunching where the contour slows down.
 * First come first kept, so the caller's order is the priority.
 */
export function thinByDistance<T>(items: readonly T[], at: (item: T) => { x: number; y: number }, minPx: number): T[] {
  const kept: T[] = []
  const placed: { x: number; y: number }[] = []
  for (const item of items) {
    const p = at(item)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < minPx)) continue
    kept.push(item)
    placed.push(p)
  }
  return kept
}

// --- Nichols (2026-12-06 design: in line with Nyquist and the pole–zero map) ----------------------

/**
 * A phase wrapped into one turn, (−360°, 0°] — Nichols' **Wrapped** axis. Lag runs left from 0°,
 * which is how a Nichols chart is drawn, and the one critical phase in that turn is −180°.
 */
export function nicholsWrapDeg(deg: number): number {
  const w = deg - 360 * Math.ceil(deg / 360)
  // `Math.ceil(-0)` keeps a negative zero, which a label would print as "−0°".
  return w === 0 ? 0 : w
}

/**
 * The polylines of `|1 + G| = c` on a Nichols chart, in phase relative to the critical phase
 * (θ = φ + 180°) against gain in dB — the Nyquist view's circle of radius `c` about −1, mapped into
 * Nichols' coordinates so the two charts draw the same zones.
 *
 * <p>With G = m·e^{jφ} and φ = −180° + θ, `|1 + G|² = 1 + m² − 2m·cos θ`, so
 * m = cos θ ± √(cos²θ − 1 + c²). For c &lt; 1 both roots are positive where the root is real,
 * |θ| ≤ acos √(1 − c²), and the contour is one closed loop about (−180°, 0 dB) — the red zone. For
 * c ≥ 1 only the larger root is positive, so it is one open curve across the turn; at c = 1 it
 * reaches 0 at θ = ±90°, i.e. falls off the bottom of the chart, which is where the line stops.</p>
 *
 * <p>`floorDb` is where a branch that heads to −∞ dB is cut, a level far below any plotted window.</p>
 */
export function onePlusGContour(c: number, steps = 240, floorDb = -120): { thetaDeg: number; magDb: number }[][] {
  if (!(c > 0)) return []
  const db = (m: number) => (m > 0 ? Math.max(20 * Math.log10(m), floorDb) : floorDb)

  if (c < 1) {
    const thetaMax = (Math.acos(Math.sqrt(1 - c * c)) * 180) / Math.PI
    const upper: { thetaDeg: number; magDb: number }[] = []
    const lower: { thetaDeg: number; magDb: number }[] = []
    for (let i = 0; i <= steps; i++) {
      const thetaDeg = -thetaMax + (2 * thetaMax * i) / steps
      const cos = Math.cos((thetaDeg * Math.PI) / 180)
      const root = Math.sqrt(Math.max(0, cos * cos - 1 + c * c))
      upper.push({ thetaDeg, magDb: db(cos + root) })
      lower.push({ thetaDeg, magDb: db(cos - root) })
    }
    return [[...upper, ...lower.reverse(), upper[0]]]
  }

  // c ≥ 1: the one positive root. At exactly 1 it is 2·cos θ, positive only for |θ| < 90°.
  const span = c === 1 ? 90 : 180
  const out: { thetaDeg: number; magDb: number }[] = []
  for (let i = 0; i <= steps; i++) {
    const thetaDeg = -span + (2 * span * i) / steps
    const cos = Math.cos((thetaDeg * Math.PI) / 180)
    out.push({ thetaDeg, magDb: db(cos + Math.sqrt(Math.max(0, cos * cos - 1 + c * c))) })
  }
  return [out]
}

/**
 * Where a curve crosses the critical phase on a Nichols chart, in the chart's own coordinates: the
 * phase as drawn (unwrapped, so possibly −540°) rather than the −180° `traceCrossing` reports, and
 * the gain there. Null when the curve does not cross.
 */
export function nicholsCrossing(
  curve: readonly ComplexPoint[],
  phaseOf: (p: ComplexPoint) => number,
): { phaseDeg: number; magDb: number; freqHz: number } | null {
  const crossing = traceCrossing(curve)
  if (!crossing) return null
  const near = nearestInFrequency(curve, crossing.freqHz)
  if (!near) return null
  // The critical phase nearest the drawn phase at that frequency: −180 + 360k.
  const drawn = phaseOf(near)
  const k = Math.round((drawn + 180) / 360)
  return { phaseDeg: -180 + 360 * k, magDb: crossing.magDb, freqHz: crossing.freqHz }
}

/** Whether a phase is one of the critical phases −180° + 360k. */
export function isCriticalPhase(deg: number): boolean {
  const r = (((deg + 180) % 360) + 360) % 360
  return r < 1e-6 || 360 - r < 1e-6
}

/** Sub-turn phase steps; past these the step is a whole number of turns, doubled until it fits. */
const NICHOLS_FINE_STEPS = [15, 30, 45, 90, 180] as const

/**
 * The phase ticks of a Nichols window: the finest step that leaves each label room, every tick on a
 * multiple of it — or, once a step is a turn or more, on the critical phases themselves, so the red
 * lines are always among the ticks rather than beside them.
 *
 * <p>The coarse steps are derived, not listed: with the removed delay restored a chirp's phase runs
 * through dozens of turns, and a list that ran out drew a critical line every few pixels — a plot
 * that read as tinted red.</p>
 */
export function nicholsPhaseTicks(xMin: number, xMax: number, plotWidthPx: number): number[] {
  const span = xMax - xMin
  if (!(span > 0) || !Number.isFinite(span)) return []
  // A label is about 40 px; the design spaces them nearer 90, and 45° over one turn at its width.
  const maxTicks = Math.max(2, Math.min(10, Math.floor(plotWidthPx / 64)))
  let step: number = NICHOLS_FINE_STEPS.find((s) => span / s <= maxTicks) ?? 360
  while (span / step > maxTicks) step *= 2
  const offset = step >= 360 ? -180 : 0
  const out: number[] = []
  for (let k = Math.ceil((xMin - offset) / step); offset + k * step <= xMax + 1e-9; k++) out.push(offset + k * step)
  return out
}
