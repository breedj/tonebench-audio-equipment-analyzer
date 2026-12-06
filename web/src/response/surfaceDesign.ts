import { formatHz } from './format'
import { singularityInBand, type FitResult, type MeasuredBand } from './rationalFit'
import type { RootPoint } from './poleZeroMap'
import type { SurfaceField } from './surfaceField'

/**
 * The |H(s)| surface's three views — Map, Slice and Relief — as arithmetic, from the designer's
 * "H(s) · Map, Slice and Relief" (docs/design/Bode/, 2026-12-06). `ResponseSPlaneChart` only paints
 * what this returns; nothing inside a `.vue` is testable here.
 *
 * **One colour scale for all three, in fixed 12 dB bands relative to the passband.** It replaces a
 * free palette over a Top/Bottom window, and the reason is that the bands *are* the contours: a band
 * edge is a level a reader can name (−12, −24 dB) without a key, and the same edges hold on the map,
 * on the relief and in the key beside both. The passband (±3 dB) is amber, gain above it warm,
 * attenuation cool and fading to the ground below −48 — so a deep stopband reads as *nothing there*
 * rather than as the most saturated colour on the plot, which is what a jet ramp made of it.
 */

// --- the band scale -------------------------------------------------------------------------------

export type SurfaceInk = 'light' | 'dark' | 'mono'

export interface SurfaceBand {
  /** Lower edge in dB re passband, inclusive; −∞ for the bottom band. */
  fromDb: number
  /** Upper edge, exclusive; +∞ for the top band. */
  toDb: number
  /** What the key prints beside it. */
  label: string
  /** The passband is the one band the key names in words and in its own colour. */
  passband: boolean
  colors: Record<SurfaceInk, string>
}

/**
 * Bottom to top. The edges are the design's: ±3 dB for the passband, then 12 dB steps, with the
 * outermost bands open. The dark set keeps the same order of hues and runs to the *ground* at the
 * bottom as the light set does, so a stopband recedes into the plot in both themes; the mono set is
 * a lightness ramp with the passband a distinct mid-grey, for a black-and-white report.
 */
export const SURFACE_BANDS: readonly SurfaceBand[] = [
  { fromDb: -Infinity, toDb: -48, label: '< −48', passband: false, colors: { light: '#f1f5f9', dark: '#15181d', mono: '#f5f5f5' } },
  { fromDb: -48, toDb: -36, label: '−48', passband: false, colors: { light: '#dbeafe', dark: '#172554', mono: '#e5e5e5' } },
  { fromDb: -36, toDb: -24, label: '−36', passband: false, colors: { light: '#bfdbfe', dark: '#1e3a8a', mono: '#d4d4d4' } },
  { fromDb: -24, toDb: -12, label: '−24', passband: false, colors: { light: '#93c5fd', dark: '#1d4ed8', mono: '#bdbdbd' } },
  { fromDb: -12, toDb: -3, label: '−12', passband: false, colors: { light: '#99f6e4', dark: '#0f766e', mono: '#a3a3a3' } },
  { fromDb: -3, toDb: 3, label: 'passband ±3 dB', passband: true, colors: { light: '#fde68a', dark: '#a16207', mono: '#8a8a8a' } },
  { fromDb: 3, toDb: 12, label: '+3', passband: false, colors: { light: '#fdba74', dark: '#c2410c', mono: '#6b6b6b' } },
  { fromDb: 12, toDb: 24, label: '+12', passband: false, colors: { light: '#f87171', dark: '#dc2626', mono: '#4a4a4a' } },
  { fromDb: 24, toDb: Infinity, label: '> +24', passband: false, colors: { light: '#b91c1c', dark: '#fca5a5', mono: '#262626' } },
]

/** The band a level relative to the passband falls in. NaN (0/0 at a cancelled root) is the bottom. */
export function surfaceBandIndex(relDb: number): number {
  if (Number.isNaN(relDb)) return 0
  for (let i = SURFACE_BANDS.length - 1; i > 0; i--) {
    if (relDb >= SURFACE_BANDS[i]!.fromDb) return i
  }
  return 0
}

export function surfaceBandColor(relDb: number, ink: SurfaceInk): string {
  return SURFACE_BANDS[surfaceBandIndex(relDb)]!.colors[ink]
}

/** `#rrggbb` → bytes, for the raster. */
export function hexRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1, 7), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Every band's colour as bytes, three per band, bottom first — the raster's lookup table. */
export function surfaceBandLut(ink: SurfaceInk): Uint8Array {
  const lut = new Uint8Array(SURFACE_BANDS.length * 3)
  SURFACE_BANDS.forEach((band, i) => lut.set(hexRgb(band.colors[ink]), i * 3))
  return lut
}

/**
 * Where a field's levels are clamped before interpolating between cells — far past every band edge,
 * so nothing a band can show is lost, and finite, so a pole's +∞ blends into its neighbours rather
 * than turning every pixel around it into NaN.
 */
export const LEVEL_CLAMP_DB = 200

/**
 * The level between cell centres, bilinearly: what lets the map be drawn smooth at screen resolution
 * from a field evaluated every couple of pixels. Interpolating the *level* and then picking a band —
 * rather than interpolating colours — is what turns a band edge into a line across the cells instead
 * of a staircase of them.
 *
 * `fx` and `fy` are in cell units with cell centres at integers (so 0 is the first cell's centre).
 */
export function sampleFieldBilinear(field: SurfaceField, fx: number, fy: number, offsetDb = 0): number {
  const cols = field.cols
  const rows = field.rows
  const x = Math.min(cols - 1, Math.max(0, fx))
  const y = Math.min(rows - 1, Math.max(0, fy))
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const x1 = Math.min(cols - 1, x0 + 1)
  const y1 = Math.min(rows - 1, y0 + 1)
  const tx = x - x0
  const ty = y - y0
  const at = (c: number, r: number) => clampLevel(field.levelDb[r * cols + c]! - offsetDb)
  const top = at(x0, y0) * (1 - tx) + at(x1, y0) * tx
  const bottom = at(x0, y1) * (1 - tx) + at(x1, y1) * tx
  return top * (1 - ty) + bottom * ty
}

export function clampLevel(db: number): number {
  if (Number.isNaN(db)) return -LEVEL_CLAMP_DB
  return db > LEVEL_CLAMP_DB ? LEVEL_CLAMP_DB : db < -LEVEL_CLAMP_DB ? -LEVEL_CLAMP_DB : db
}

// --- the header and the warning ------------------------------------------------------------------

/** "order 6" when numerator and denominator agree, "order 4/6" when they do not. */
export function fitOrderLabel(fit: Pick<FitResult, 'numeratorOrder' | 'denominatorOrder'>): string {
  return fit.numeratorOrder === fit.denominatorOrder
    ? `order ${fit.denominatorOrder}`
    : `order ${fit.numeratorOrder}/${fit.denominatorOrder}`
}

/** "band 1.00 Hz – 478.6 kHz", or null with no band. */
export function bandLabel(band: MeasuredBand | null): string | null {
  return band ? `band ${formatHz(band.lowHz)} – ${formatHz(band.highHz)}` : null
}

/**
 * The right-half-plane warning, naming the roots that cause it: "2 right-half-plane roots
 * (7536.5 kHz, out of band): …". A conjugate pair is two roots at one frequency, so the frequencies
 * are listed once each; whether they are in band is said because an out-of-band RHP root is the
 * fit's extrapolation where an in-band one is something the sweep actually saw.
 */
export function rhpWarning(roots: readonly RootPoint[], band: MeasuredBand | null): string | null {
  const rhp = roots.filter((r) => r.singularity.isRhp)
  if (rhp.length === 0) return null
  const seen = new Set<unknown>()
  const parts: string[] = []
  for (const r of rhp) {
    if (seen.has(r.singularity)) continue
    seen.add(r.singularity)
    parts.push(`${formatHz(r.singularity.freqHz)}, ${singularityInBand(r.singularity, band) ? 'in band' : 'out of band'}`)
  }
  const n = rhp.length
  return (
    `${n} right-half-plane root${n === 1 ? '' : 's'} (${parts.join('; ')}): off the jω axis the surface shows ` +
    'a growing exponential this DUT probably does not have. Only the jω axis is measured.'
  )
}

// --- the slice ------------------------------------------------------------------------------------

/** The slices a new chart opens on: the jω axis and three damping rays, 0.707 being Butterworth's. */
export const DEFAULT_SLICE_ZETAS: readonly number[] = [0, 0.26, 0.5, 0.707]

/** The dB window the slice opens on, re passband — the design's −60 … +30. */
export const SLICE_DB_WINDOW = { bottom: -60, top: 30 } as const

/**
 * The point on the ray of constant damping ζ at natural frequency `freqHz`, in Hz:
 * σ = −ζ·f, ω = √(1 − ζ²)·f. At ζ = 0 it is the jω axis, so the slice there *is* the Bode
 * magnitude; at a pole's own ζ it runs straight through the pole, which is the spike.
 */
export function slicePoint(zeta: number, freqHz: number): { sigmaHz: number; omegaHz: number } {
  const z = Math.min(1, Math.max(0, zeta))
  return { sigmaHz: -z * freqHz, omegaHz: Math.sqrt(1 - z * z) * freqHz }
}

/** "ζ 0", "ζ 0.26", "ζ 0.707". */
export function zetaLabel(zeta: number): string {
  return `ζ ${Number(zeta.toPrecision(3))}`
}

/**
 * Parses a typed damping ratio for the "+ add" chip: 0 ≤ ζ ≤ 1, at most three significant figures,
 * or null. Above 1 a "ray" would leave the left half-plane's quadrant the rays are drawn in, and the
 * real axis (ζ = 1) is the last one that means anything.
 */
export function parseZeta(text: string): number | null {
  const v = Number(text.trim().replace(',', '.'))
  if (!Number.isFinite(v) || v < 0 || v > 1 || text.trim() === '') return null
  return Number(v.toPrecision(3))
}

/**
 * The slice's frequency axis, in whole decades: the measured band and every root that has a
 * frequency, with a decade's margin, so the roots marked along the bottom are all on it. Roots at
 * the origin have no place on a log axis and are left out.
 */
export function sliceFrequencyRange(
  band: MeasuredBand | null,
  roots: readonly RootPoint[],
): { lowHz: number; highHz: number } {
  let low = band && band.lowHz > 0 ? band.lowHz : 20
  let high = band && band.highHz > low ? band.highHz : 20000
  for (const r of roots) {
    const f = r.singularity.freqHz
    if (!(f >= MIN_SLICE_ROOT_HZ) || !Number.isFinite(f)) continue
    low = Math.min(low, f)
    high = Math.max(high, f)
  }
  // A fifth of a decade's margin at least, so a root or a band edge never sits on the frame.
  const lowDecade = Math.floor(Math.log10(low / SLICE_MARGIN))
  const highDecade = Math.ceil(Math.log10(high * SLICE_MARGIN))
  return { lowHz: Math.pow(10, lowDecade), highHz: Math.pow(10, Math.max(highDecade, lowDecade + 1)) }
}

/** Below this a root is at the origin — the pole-zero map's own threshold, a decade lower. */
const MIN_SLICE_ROOT_HZ = 5e-4
const SLICE_MARGIN = 1.2

/** "0.1", "1", "10", "1k", "10M" — a decade as the slice's axis prints it. */
export function decadeTickLabel(hz: number): string {
  if (hz >= 1e6) return `${Number((hz / 1e6).toPrecision(3))}M`
  if (hz >= 1e3) return `${Number((hz / 1e3).toPrecision(3))}k`
  return String(Number(hz.toPrecision(3)))
}

/**
 * The poles a slice runs through: a pole whose own damping is within `tolerance` of the ray's, and
 * which is in the left half-plane — along that ray |H| climbs to the pole and the slice spikes there.
 * The chart names the spike, since a curve shooting off the top reads as a fault otherwise.
 */
export function polesOnRay(roots: readonly RootPoint[], zeta: number, tolerance = 0.02): RootPoint[] {
  return roots.filter(
    (r) =>
      r.kind === 'pole' &&
      r.im >= 0 &&
      !r.singularity.isRhp &&
      r.singularity.freqHz > 0 &&
      Math.abs(r.singularity.zeta - zeta) <= tolerance,
  )
}

// --- the relief -----------------------------------------------------------------------------------

/**
 * The relief's view: turned so the −jω half faces the viewer and +σ runs off to the right — the
 * design's arrangement, which puts the jω ridge (the Bode magnitude) across the front of the picture
 * and the right half-plane on the side a reader looks at last.
 */
export const RELIEF_AZIMUTH_DEG = 35
export const RELIEF_ELEVATION_DEG = 26

/** The relief's level window: the slice's floor, peaks clipped at +40 dB as the design has them. */
export const RELIEF_DB_WINDOW = { bottom: -60, top: 40 } as const

export interface ReliefProjector {
  /** Plane coordinates u, v in [−1, 1] (u = σ across, v = jω up the plane) and height h in [0, 1]. */
  project(u: number, v: number, h: number): { x: number; y: number }
  /** Larger is nearer the viewer: the painter's order is ascending. */
  depth(u: number, v: number): number
}

/**
 * An oblique projection of the unit square, fitted to a box. Rotated by the azimuth about the
 * vertical, then tilted by the elevation; heights rise straight up the screen. The fit is to the
 * floor's four corners plus the full height, so a clipped peak at +40 dB still lands inside the box.
 */
export function reliefProjector(
  box: { x: number; y: number; w: number; h: number },
  azimuthDeg = RELIEF_AZIMUTH_DEG,
  elevationDeg = RELIEF_ELEVATION_DEG,
  heightFraction = 0.42,
): ReliefProjector {
  const a = (azimuthDeg * Math.PI) / 180
  const e = (elevationDeg * Math.PI) / 180
  const ca = Math.cos(a)
  const sa = Math.sin(a)
  const se = Math.sin(e)
  // Unscaled: x across the screen, y down it, before the height is added.
  const raw = (u: number, v: number) => ({ x: u * ca + v * sa, y: (u * sa - v * ca) * se })
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const [u, v] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    const p = raw(u, v)
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  const floorH = maxY - minY
  // The height is a fraction of the box; the floor gets what is left, and the scale is the one that
  // fits both directions.
  const heightPx = box.h * heightFraction
  const scale = Math.min(box.w / (maxX - minX), (box.h - heightPx) / Math.max(1e-9, floorH))
  const offsetX = box.x + (box.w - (maxX - minX) * scale) / 2 - minX * scale
  const offsetY = box.y + heightPx + (box.h - heightPx - floorH * scale) / 2 - minY * scale
  return {
    project(u, v, h) {
      const p = raw(u, v)
      return { x: offsetX + p.x * scale, y: offsetY + p.y * scale - h * heightPx }
    },
    depth(u, v) {
      return u * sa - v * ca
    },
  }
}

/** A level re passband as a relief height in [0, 1], clipped to the relief's window. */
export function reliefHeight(relDb: number): number {
  const { bottom, top } = RELIEF_DB_WINDOW
  if (Number.isNaN(relDb)) return 0
  const n = (relDb - bottom) / (top - bottom)
  return n < 0 ? 0 : n > 1 ? 1 : n
}

/**
 * Lambert shading for one facet from its height gradient: a light from the upper left of the viewer,
 * never darker than `ambient` so a band's hue survives on the slopes facing away. 1 is unlit-flat.
 */
export function facetShade(dhdu: number, dhdv: number, ambient = 0.62): number {
  // Normal of z = h(u, v): (−dh/du, −dh/dv, 1). Light from (−0.45, 0.35, 0.82), normalised.
  const nx = -dhdu
  const ny = -dhdv
  const nz = 1
  const len = Math.hypot(nx, ny, nz)
  const lx = -0.45
  const ly = 0.35
  const lz = 0.82
  const ll = Math.hypot(lx, ly, lz)
  const lambert = Math.max(0, (nx * lx + ny * ly + nz * lz) / (len * ll))
  const flat = lz / ll
  // Normalised so a flat facet is exactly 1, i.e. its band colour, as the key shows it.
  return Math.min(1.08, ambient + ((1 - ambient) * lambert) / flat)
}

/** Scales a `#rrggbb` colour's channels by `factor`, clamped — the relief's shaded facet colour. */
export function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = hexRgb(hex)
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * factor)))
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`
}
