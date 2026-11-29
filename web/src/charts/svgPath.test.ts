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
    expect(() => pathPoints('M0 0A10 10 0 0 1 20 20')).toThrow(/does not know/)
  })
})
