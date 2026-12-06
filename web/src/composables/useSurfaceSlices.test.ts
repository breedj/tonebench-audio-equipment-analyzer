import { describe, expect, it } from 'vitest'
import { MAX_ADDED_SLICES, useSurfaceSlices } from './useSurfaceSlices'
import { DEFAULT_SLICE_ZETAS } from '../response/surfaceDesign'

describe('useSurfaceSlices', () => {
  it('opens on the design’s four rays, all shown', () => {
    const s = useSurfaceSlices()
    expect(s.all.value).toEqual([...DEFAULT_SLICE_ZETAS])
    expect(s.shown.value).toEqual([...DEFAULT_SLICE_ZETAS])
  })

  it('turns a ray off and on again without losing its chip', () => {
    const s = useSurfaceSlices()
    s.toggle(0.5)
    expect(s.shown.value).not.toContain(0.5)
    expect(s.all.value).toContain(0.5)
    s.toggle(0.5)
    expect(s.shown.value).toContain(0.5)
  })

  it('adds a ray once, shows an existing one rather than doubling it, and caps the additions', () => {
    const s = useSurfaceSlices()
    expect(s.add(0.3)).toBe(true)
    expect(s.add(0.3)).toBe(true)
    expect(s.all.value.filter((z) => z === 0.3)).toHaveLength(1)

    s.toggle(0.707)
    expect(s.add(0.707)).toBe(true)
    expect(s.shown.value).toContain(0.707)
    expect(s.added.value).not.toContain(0.707)

    for (let i = 1; i < MAX_ADDED_SLICES; i++) expect(s.add(0.9 + i / 100)).toBe(true)
    expect(s.add(0.99)).toBe(false)

    for (const z of [...s.added.value]) s.remove(z)
    expect(s.all.value).toEqual([...DEFAULT_SLICE_ZETAS])
  })

  it('removes only an added ray', () => {
    const s = useSurfaceSlices()
    s.remove(0.26)
    expect(s.all.value).toContain(0.26)
  })
})
