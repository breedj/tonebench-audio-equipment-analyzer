import type { DecayAxisPlan, Vec3 } from './decayGlAxes'
import { drawDecayLevelKey } from './decayLevelKey'
import type { DecayRgb } from '../measurements/decay3d'

/**
 * <p>What the 3D decay chart draws in 2D over its WebGL canvas: the tick and axis labels, the
 * level axis's tick marks and the colour key. One function for the live chart and its export, so
 * a screenshot cannot put a label somewhere the screen does not.</p>
 *
 * <p>Text is drawn here rather than on the GPU because a canvas draws it crisply at any zoom in the
 * page's own font machinery, and there are a few dozen labels — a 2D pass over them costs nothing
 * next to the frame.</p>
 */
export interface DecayOverlayPaint {
  plan: DecayAxisPlan
  /** A data-space point on the plot, in CSS pixels. */
  project: (point: Vec3) => { x: number; y: number }
  fontPx: number
  ink: string
  plotHeight: number
  rangeDb: number
  colourAt: (fraction: number) => DecayRgb
}

export function paintDecayOverlay(ctx: CanvasRenderingContext2D, paint: DecayOverlayPaint): void {
  const { plan, project, ink } = paint
  ctx.save()
  ctx.font = `${paint.fontPx}px arial`
  ctx.fillStyle = ink
  ctx.strokeStyle = ink
  ctx.lineWidth = 1
  ctx.beginPath()
  for (const tick of plan.levelTicks) {
    const p = project(tick.at)
    ctx.moveTo(p.x, p.y)
    ctx.lineTo(p.x - tick.lengthPx, p.y)
  }
  ctx.stroke()
  // How far left the level axis's title has to stand: past the widest of its tick labels, which
  // stand 5 px off the axis, and a gap after that.
  let levelLabelsPx = 0
  for (const text of plan.texts) if (text.levelLabel) levelLabelsPx = Math.max(levelLabelsPx, ctx.measureText(text.text).width)
  for (const text of plan.texts) {
    const p = project(text.at)
    const x = p.x + (text.clearOfLevelLabels ? Math.min(text.dxPx, -(5 + levelLabelsPx + 6)) : text.dxPx)
    const y = p.y + text.dyPx
    ctx.textAlign = text.align
    ctx.textBaseline = text.baseline
    if (text.rotate) {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(-Math.PI / 2)
      ctx.fillText(text.text, 0, 0)
      ctx.restore()
    } else {
      ctx.fillText(text.text, x, y)
    }
  }
  ctx.restore()
  drawDecayLevelKey(ctx, { plotHeight: paint.plotHeight, rangeDb: paint.rangeDb, colourAt: paint.colourAt, ink })
}
