import { describe, expect, it } from 'vitest'
import { pathPoints } from './svgPath'

describe('the path walker the figure audits rest on', () => {
  it('follows absolute and relative moves alike', () => {
    expect(pathPoints('M10 20h30v10H10')).toEqual([
      { x: 10, y: 20 },
      { x: 40, y: 20 },
      { x: 40, y: 30 },
      { x: 10, y: 30 },
    ])
  })

  it('reads a negative offset written without a space', () => {
    expect(pathPoints('M100 50l13 6-13 6')).toEqual([
      { x: 100, y: 50 },
      { x: 113, y: 56 },
      { x: 100, y: 62 },
    ])
  })

  it('reads a decimal with no leading digit', () => {
    expect(pathPoints('M9 12.5h.01')).toEqual([
      { x: 9, y: 12.5 },
      { x: 9.01, y: 12.5 },
    ])
  })

  it('keeps a quadratic’s control point, which can leave the box on its own', () => {
    expect(pathPoints('M190 60Q200 80 190 100')).toEqual([
      { x: 190, y: 60 },
      { x: 200, y: 80 },
      { x: 190, y: 100 },
    ])
  })

  it('treats a repeated pair after an M as a line, per the path grammar', () => {
    expect(pathPoints('M0 0 10 10')).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ])
  })

  it('keeps a cubic’s two control points', () => {
    expect(pathPoints('M10 10C20 0 30 20 40 10')).toEqual([
      { x: 10, y: 10 },
      { x: 20, y: 0 },
      { x: 30, y: 20 },
      { x: 40, y: 10 },
    ])
  })

  it('reflects a smooth cubic’s first control point, which can leave the box on its own', () => {
    // `s` after `c`: the reflection of (30, 20) about (40, 10) is (50, 0).
    expect(pathPoints('M10 10c10 -10 20 10 30 0s10 10 20 0')).toEqual([
      { x: 10, y: 10 },
      { x: 20, y: 0 },
      { x: 30, y: 20 },
      { x: 40, y: 10 },
      { x: 50, y: 0 },
      { x: 50, y: 20 },
      { x: 60, y: 10 },
    ])
  })

  it('refuses a command it does not know, rather than skipping it', () => {
    // A smooth quadratic, which nothing here draws. The point is that a figure using one fails
    // loudly instead of quietly dropping out of every audit that walks it.
    expect(() => pathPoints('M0 0Q10 10 20 20T40 40')).toThrow(/does not know/)
  })

  // The four arc cases below are pinned against the BROWSER'S own SVG engine rather than against
  // this implementation: each `d` was put on a real <path> in the Browser pane and measured with
  // getBBox and getPointAtLength. An arc has four sign conventions to get wrong (the two flags,
  // the y-down axis, which of the two candidate centres is taken), and an oracle that is this
  // implementation would agree with every one of them.
  const boxOf = (d: string) => {
    const ps = pathPoints(d)
    return {
      x: Math.min(...ps.map((p) => p.x)),
      y: Math.min(...ps.map((p) => p.y)),
      right: Math.max(...ps.map((p) => p.x)),
      bottom: Math.max(...ps.map((p) => p.y)),
    }
  }

  it('walks an arc, and ends exactly where the path says it does', () => {
    const points = pathPoints('M0 10A10 10 0 0 1 10 0')
    expect(points[0]).toEqual({ x: 0, y: 10 })
    expect(points[points.length - 1]).toEqual({ x: 10, y: 0 })
    // Measured: bbox 0,0 10x10.
    expect(boxOf('M0 10A10 10 0 0 1 10 0')).toEqual({ x: 0, y: 0, right: 10, bottom: 10 })
  })

  it('follows the sweep flag, so the two arcs between one pair of points differ', () => {
    // Same endpoints and radii, opposite sweep. Their bounding boxes are identical, so the box is
    // no test at all here -- what separates them is which way the bulge goes. Measured, the
    // farthest point from the origin along x+y is 10 one way (the arc centred at (10,10), which
    // curves in toward it) and 10*sqrt(2) the other (the arc centred at the origin).
    const far = (d: string) => Math.max(...pathPoints(d).map((p) => p.x + p.y))
    expect(far('M0 10A10 10 0 0 1 10 0')).toBeCloseTo(10, 3)
    expect(far('M0 10A10 10 0 0 0 10 0')).toBeCloseTo(14.1421, 3)
  })

  it('reads a relative arc, and the half turn the large-arc flag asks for', () => {
    // `a` offsets its endpoint from the current point; the large-arc flag is what makes this half
    // a circle rather than the degenerate nothing, the endpoints being a diameter apart.
    // Measured: ends at (13,5), bbox 5,1 8x4 -- it goes over the top.
    const points = pathPoints('M5 5a4 4 0 1 1 8 0')
    expect(points[points.length - 1]).toEqual({ x: 13, y: 5 })
    expect(boxOf('M5 5a4 4 0 1 1 8 0')).toEqual({ x: 5, y: 1, right: 13, bottom: 5 })
  })

  it('treats a zero radius as a straight line, as the spec says', () => {
    // Measured: length 10*sqrt(2), i.e. the chord.
    expect(pathPoints('M0 0A0 0 0 0 1 10 10')).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ])
  })
})
