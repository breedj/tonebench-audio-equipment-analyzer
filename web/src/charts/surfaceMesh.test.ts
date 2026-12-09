import { describe, expect, it } from 'vitest'
import { MESH_LINE_COLOR } from './surfaceMesh'

describe('the mesh ink', () => {
  // It is drawn on the palette rather than on the page, so it does not follow the theme — the rule
  // DecaySurfaceChart's filled stack has carried since 2026-10-25, and now one constant for both.
  it('is white', () => {
    expect(MESH_LINE_COLOR).toBe('#ffffff')
  })
})
