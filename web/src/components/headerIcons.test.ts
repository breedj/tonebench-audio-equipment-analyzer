import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { pathPoints } from '../charts/svgPath'
import { HEADER_ICON_DRAWINGS, type HeaderIconName } from './headerIcons'

const NAMES = Object.keys(HEADER_ICON_DRAWINGS) as HeaderIconName[]
const COMPONENT = readFileSync(new URL('./HeaderIcon.vue', import.meta.url), 'utf8')

describe('the header’s icons', () => {
  it('tells every one apart by its hue, which is the whole point of the set', () => {
    // The set this replaced was grey outlines differing only in shape, so finding the one you
    // wanted meant reading all of them. Two sharing a hue would put that back for that pair.
    const hues = NAMES.map((name) => HEADER_ICON_DRAWINGS[name].stroke.toLowerCase())
    expect(new Set(hues).size).toBe(NAMES.length)
    for (const hue of hues) expect(hue).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('draws every glyph inside its own 24-unit box', () => {
    // A real walk rather than "every number is under 24": these carry relative curves and arcs, so
    // a naive check would pass a path that leaves the box. Nothing clips a glyph that overflows —
    // it overlaps the button beside it, which looks deliberate.
    for (const name of NAMES) {
      const drawing = HEADER_ICON_DRAWINGS[name]
      const paths = [drawing.outline, drawing.dashed].filter((d): d is string => Boolean(d))
      if (drawing.filled.kind === 'path') paths.push(drawing.filled.d)
      for (const d of paths) {
        for (const point of pathPoints(d)) {
          expect(
            point.x >= 0 && point.x <= 24 && point.y >= 0 && point.y <= 24,
            `${name} reaches (${point.x}, ${point.y})`,
          ).toBe(true)
        }
      }
      if (drawing.filled.kind === 'circle') {
        const { cx, cy, r } = drawing.filled
        expect(cx - r >= 0 && cx + r <= 24 && cy - r >= 0 && cy + r <= 24, name).toBe(true)
      }
      if (drawing.filled.kind === 'rect') {
        const { x, y, width, height } = drawing.filled
        expect(x >= 0 && x + width <= 24 && y >= 0 && y + height <= 24, name).toBe(true)
      }
    }
  })

  it('strokes the tinted shape unless the drawing says otherwise', () => {
    // Five of the six are one outline filled in, so the default has to be "stroke it". The
    // exception strokes a different path instead — see the bandpass, whose fill is closed along
    // the baseline to make an area and whose closure is not part of the drawing.
    const exceptions = NAMES.filter((name) => HEADER_ICON_DRAWINGS[name].strokeFilled === false)
    expect(exceptions).toEqual(['filters'])
    expect(COMPONENT).toContain('drawing.value.strokeFilled !== false')
    expect(COMPONENT).toContain(":stroke=\"strokeFilled ? undefined : 'none'\"")
  })

  it('draws the dash thinner than the shape it is marked on', () => {
    // It is a dimension rather than part of the figure, and at 20 px the only thing that says so
    // is its weight. Pinned against the shared 1.8 so one cannot be changed without the other
    // being looked at.
    expect(COMPONENT).toContain('stroke-width="1.8"')
    expect(COMPONENT).toContain('stroke-width="1.2"')
    expect(COMPONENT).toContain('stroke-dasharray="1.6 1.6"')
    expect(NAMES.filter((name) => HEADER_ICON_DRAWINGS[name].dashed)).toEqual(['filters'])
  })

  it('keeps the filter glyph pink, so nothing else in the row has to move', () => {
    // Filters are violet everywhere else in the app, and violet is the cog's in this row. The
    // bandpass that replaced the low-pass skirt on 2026-11-29 kept the hue for that reason —
    // `docs/design/filter-bandpass.svg` is drawn in exactly this pink.
    expect(HEADER_ICON_DRAWINGS.filters.stroke).toBe('#db2777')
    expect(HEADER_ICON_DRAWINGS.config.stroke).toBe('#7c3aed')
  })
})
