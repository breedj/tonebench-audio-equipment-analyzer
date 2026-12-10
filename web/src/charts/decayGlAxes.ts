/**
 * <p>The decay surface's axes — which ticks, on which edge of the box, aligned how — as a plan in
 * data coordinates, for `DecaySurface3dChart` to draw: the lines on the GPU (so the surface covers
 * them, as it always has), the text on the 2D canvas laid over it.</p>
 *
 * <p><b>The rules are vis-graph3d's, carried over on purpose</b> (2026-12-09, when that library was
 * replaced by three.js): ticks every whole decade on a frequency axis and a 1-2-5 step of a fifth of
 * the range otherwise, the labels on the floor edge facing the camera, the level axis up the corner
 * on the reader's left, and the same three text alignments as the camera turns. A reader who knew
 * the old chart finds every label where it was.</p>
 *
 * <p>Pure, so the arithmetic is tested; nothing here knows about three.js or a canvas.</p>
 */

export interface DecayAxisRange {
  min: number
  max: number
}

export interface DecayAxisRanges {
  x: DecayAxisRange
  y: DecayAxisRange
  z: DecayAxisRange
}

export type Vec3 = readonly [number, number, number]

export interface DecayAxisText {
  at: Vec3
  text: string
  align: CanvasTextAlign
  baseline: CanvasTextBaseline
  /** Turned a quarter anticlockwise about its anchor. */
  rotate: boolean
  /** Pixels added below the anchor (a top-aligned label) or left of it (the level axis). */
  dyPx: number
  dxPx: number
  /** One of the three axis titles rather than a tick label. */
  title: boolean
  /**
   * The level axis's title: the painter moves it left of the widest level tick label, measured in
   * the font it is drawn in. A fixed offset was right only for the font it was chosen at — at the
   * larger axis font a −60 label is as wide as the old 30 px and the two ran into each other.
   */
  clearOfLevelLabels?: boolean
  /** A tick label on the level axis, which the level axis's title keeps clear of. */
  levelLabel?: boolean
}

export interface DecayAxisPlan {
  /** The floor grid, in the grid ink. */
  grid: [Vec3, Vec3][]
  /** The floor's four edges and the level axis, in the axis ink. */
  axes: [Vec3, Vec3][]
  /** A short horizontal mark left of the level axis at each of its ticks, in pixels. */
  levelTicks: { at: Vec3; lengthPx: number }[]
  texts: DecayAxisText[]
}

/** vis-graph3d's StepNumber.calculatePrettyStep: the nearest of 1, 2 and 5 times a power of ten. */
export function prettyStep(step: number): number {
  if (!(step > 0) || !Number.isFinite(step)) return 1
  const log10 = (x: number) => Math.log(x) / Math.LN10
  const step1 = 10 ** Math.round(log10(step))
  const step2 = 2 * 10 ** Math.round(log10(step / 2))
  const step5 = 5 * 10 ** Math.round(log10(step / 5))
  let pretty = step1
  if (Math.abs(step2 - step) <= Math.abs(pretty - step)) pretty = step2
  if (Math.abs(step5 - step) <= Math.abs(pretty - step)) pretty = step5
  return pretty > 0 ? pretty : 1
}

/** How many steps an automatic axis is divided into before the step is made pretty. */
export const DECAY_AXIS_STEPS = 5

/**
 * The tick values over a range: every multiple of the step inside it, the first one at or past the
 * minimum, each rounded to five significant figures (so 0.30000000000000004 reads 0.3).
 *
 * @param step A fixed step (whole decades on a log axis), or undefined for a pretty fifth of the range.
 */
export function decayAxisTicks(range: DecayAxisRange, step?: number): number[] {
  const { min, max } = range
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return []
  const s = step ?? prettyStep((max - min) / DECAY_AXIS_STEPS)
  if (!(s > 0)) return []
  const ticks: number[] = []
  let current = min - (min % s)
  const read = (v: number) => parseFloat(v.toPrecision(5))
  if (read(current) < min) current += s
  for (let guard = 0; read(current) <= max && guard < 1000; guard++) {
    ticks.push(read(current))
    current += s
  }
  return ticks
}

export interface DecayAxisLabelling {
  x: { label: string; step?: number; format: (v: number) => string }
  y: { label: string; step?: number; format: (v: number) => string }
  z: { label: string; step?: number; format: (v: number) => string }
}

/**
 * The plan for one camera angle.
 *
 * @param horizontal The camera's horizontal angle in radians — what picks the facing edges.
 * @param textMarginPx vis-graph3d's `5 / armLength`: the gap between a level tick and its mark.
 */
export function decayAxisPlan(
  ranges: DecayAxisRanges,
  labelling: DecayAxisLabelling,
  horizontal: number,
  textMarginPx: number,
): DecayAxisPlan {
  const { x: xr, y: yr, z: zr } = ranges
  const arm = { x: Math.cos(horizontal), y: Math.sin(horizontal) }
  const cos2 = Math.cos(horizontal * 2)
  const sin2 = Math.sin(horizontal * 2)
  const plan: DecayAxisPlan = { grid: [], axes: [], levelTicks: [], texts: [] }

  const xs = decayAxisTicks(xr, labelling.x.step)
  const ys = decayAxisTicks(yr, labelling.y.step)
  const zs = decayAxisTicks(zr, labelling.z.step)

  // The floor grid, one line across the floor at each tick of either floor axis.
  for (const x of xs) plan.grid.push([[x, yr.min, zr.min], [x, yr.max, zr.min]])
  for (const y of ys) plan.grid.push([[xr.min, y, zr.min], [xr.max, y, zr.min]])

  // The x tick labels, on the y edge the camera faces; rotated when the edge runs towards the reader.
  const yText = arm.x > 0 ? yr.min : yr.max
  for (const x of xs) {
    const text = `  ${labelling.x.format(x)}  `
    if (cos2 > 0) {
      plan.texts.push({ at: [x, yText, zr.min], text, align: 'right', baseline: 'middle', rotate: true, dxPx: 0, dyPx: 0, title: false })
    } else {
      plan.texts.push({ at: [x, yText, zr.min], text, align: sin2 < 0 ? 'right' : 'left', baseline: 'middle', rotate: false, dxPx: 0, dyPx: 0, title: false })
    }
  }

  // The y tick labels, on the x edge the camera faces — the mirror of the x rule.
  const xText = arm.y > 0 ? xr.min : xr.max
  for (const y of ys) {
    const text = `  ${labelling.y.format(y)}  `
    if (cos2 < 0) {
      plan.texts.push({ at: [xText, y, zr.min], text, align: 'right', baseline: 'middle', rotate: true, dxPx: 0, dyPx: 0, title: false })
    } else {
      plan.texts.push({ at: [xText, y, zr.min], text, align: sin2 > 0 ? 'right' : 'left', baseline: 'middle', rotate: false, dxPx: 0, dyPx: 0, title: false })
    }
  }

  // The level axis, up the corner on the reader's left, with a mark and a label at each tick.
  const zx = arm.x > 0 ? xr.min : xr.max
  const zy = arm.y < 0 ? yr.min : yr.max
  for (const z of zs) {
    plan.levelTicks.push({ at: [zx, zy, z], lengthPx: textMarginPx })
    plan.texts.push({ at: [zx, zy, z], text: `${labelling.z.format(z)} `, align: 'right', baseline: 'middle', rotate: false, dxPx: -5, dyPx: 0, title: false, levelLabel: true })
  }
  plan.axes.push([[zx, zy, zr.min], [zx, zy, zr.max]])

  // The floor's four edges.
  plan.axes.push([[xr.min, yr.min, zr.min], [xr.max, yr.min, zr.min]])
  plan.axes.push([[xr.min, yr.max, zr.min], [xr.max, yr.max, zr.min]])
  plan.axes.push([[xr.min, yr.min, zr.min], [xr.min, yr.max, zr.min]])
  plan.axes.push([[xr.max, yr.min, zr.min], [xr.max, yr.max, zr.min]])

  // The three titles, a tenth of the floor out from the facing edges, a quarter of the way along.
  const xSpan = xr.max - xr.min || 1
  const ySpan = yr.max - yr.min || 1
  if (labelling.x.label) {
    const at: Vec3 = [(xr.max + 3 * xr.min) / 4, arm.x > 0 ? yr.min - 0.1 * ySpan : yr.max + 0.1 * ySpan, zr.min]
    plan.texts.push(titleText(at, labelling.x.label, cos2 > 0 ? 'top' : sin2 < 0 ? 'right' : 'left'))
  }
  if (labelling.y.label) {
    const at: Vec3 = [arm.y > 0 ? xr.min - 0.1 * xSpan : xr.max + 0.1 * xSpan, (yr.max + 3 * yr.min) / 4, zr.min]
    plan.texts.push(titleText(at, labelling.y.label, cos2 < 0 ? 'top' : sin2 > 0 ? 'right' : 'left'))
  }
  if (labelling.z.label) {
    plan.texts.push({ at: [zx, zy, (zr.max + 3 * zr.min) / 4], text: labelling.z.label, align: 'right', baseline: 'middle', rotate: false, dxPx: -30, dyPx: 0, title: true, clearOfLevelLabels: true })
  }
  return plan
}

function titleText(at: Vec3, text: string, how: 'top' | 'right' | 'left'): DecayAxisText {
  if (how === 'top') return { at, text, align: 'center', baseline: 'top', rotate: false, dxPx: 0, dyPx: 0, title: true }
  return { at, text, align: how, baseline: 'middle', rotate: false, dxPx: 0, dyPx: 0, title: true }
}

/**
 * The axis font: still scaled by the camera's arm, so the labels grow as the view zooms in, but
 * from 22 px at an arm of one — 13 px on the default view — and never below 12 px or above 22.
 * vis-graph3d's own 14 px over the arm put the default view (arm 1.7) at 8 px and a zoomed-out one at 5, which could not be read (Joost,
 * 2026-12-10); the ceiling stops a close zoom spending the plot on its labels.
 */
export const DECAY_AXIS_FONT_MIN_PX = 12
export const DECAY_AXIS_FONT_MAX_PX = 22
export function decayAxisFontPx(distance: number): number {
  const px = 22 / (distance > 0 ? distance : 1)
  return Math.min(DECAY_AXIS_FONT_MAX_PX, Math.max(DECAY_AXIS_FONT_MIN_PX, px))
}

/**
 * vis-graph3d's drag: 200 px a radian either way, the tilt kept between the horizon and straight
 * down, and the turn snapped onto a quarter when it comes within 4° of one — less a thousandth, which
 * is what keeps the level axis on the left front corner rather than flipping between two.
 */
export function decayDragCamera(
  start: { horizontal: number; vertical: number },
  dxPx: number,
  dyPx: number,
): { horizontal: number; vertical: number } {
  let horizontal = start.horizontal + dxPx / 200
  let vertical = start.vertical + dyPx / 200
  const snap = Math.sin((4 / 360) * 2 * Math.PI)
  if (Math.abs(Math.sin(horizontal)) < snap) horizontal = Math.round(horizontal / Math.PI) * Math.PI - 0.001
  if (Math.abs(Math.cos(horizontal)) < snap) horizontal = (Math.round(horizontal / Math.PI - 0.5) + 0.5) * Math.PI - 0.001
  if (Math.abs(Math.sin(vertical)) < snap) vertical = Math.round(vertical / Math.PI) * Math.PI
  if (Math.abs(Math.cos(vertical)) < snap) vertical = (Math.round(vertical / Math.PI - 0.5) + 0.5) * Math.PI
  vertical = Math.min(Math.PI / 2, Math.max(0, vertical))
  return { horizontal, vertical }
}

/** vis-graph3d's wheel: a tenth of the arm per notch, the arm kept between 0.71 and 5. */
export const DECAY_ARM_MIN = 0.71
export const DECAY_ARM_MAX = 5
export function decayWheelDistance(distance: number, deltaYPx: number): number {
  const notches = -deltaYPx / 100
  const next = distance * (1 - notches / 10)
  return Math.min(DECAY_ARM_MAX, Math.max(DECAY_ARM_MIN, next))
}
