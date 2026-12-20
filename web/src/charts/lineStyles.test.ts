import { describe, expect, it } from 'vitest'
import {
  LINE_ROLES,
  cleanLineStyleOverrides,
  cleanLineStyleSettings,
  lineRoleGroups,
  resolveLineStyle,
  resolvedDashName,
  resultLineKey,
  withEntry,
} from './lineStyles'
import { fftOverlayStyle } from '../measurements/spectrumOverlayColors'
import type { OverlayEntry } from '../composables/useMeasurements'
import { FFT_SPECTRUM_KIND } from '../measurements/kinds'

describe('the built-in defaults', () => {
  // The constants the FFT chart drew with before line styles existed, written out here rather than
  // imported: what is being pinned is that a bench which never opens the page sees no change.
  it('are the spectrum chart’s colours and dashes as they were', () => {
    expect(resolveLineStyle('fft.live.left', false, {})).toEqual({ color: '#1D6FD0', dash: undefined })
    expect(resolveLineStyle('fft.live.right', true, {})).toEqual({ color: '#1D6FD0', dash: [6, 3] })
    expect(resolveLineStyle('fft.peakHold', false, {})).toEqual({ color: '#ca8a04', dash: [2, 2] })
    expect(resolveLineStyle('fft.mean.left', false, {})).toEqual({ color: '#059669', dash: undefined })
    expect(resolveLineStyle('fft.mean.right', false, {})).toEqual({ color: '#059669', dash: [6, 3] })
    expect(['#E07B16', '#1A7A3C', '#C62828', '#7B3FB8', '#0F8B8D', '#8D5524', '#C2185B', '#7A8B1A']).toEqual(
      Array.from({ length: 8 }, (_, i) => resolveLineStyle(`fft.result.${i + 1}`, false, {}).color),
    )
  })

  it('every role is a #rrggbb pair, so a colour input can show it', () => {
    for (const [id, role] of Object.entries(LINE_ROLES)) {
      expect(role.light, id).toMatch(/^#[0-9a-f]{6}$/i)
      expect(role.dark, id).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })

  it('groups every role exactly once, in declaration order', () => {
    const ids = lineRoleGroups().flatMap((g) => g.roles.map((r) => r.id))
    expect(ids).toEqual(Object.keys(LINE_ROLES))
  })
})

describe('resolveLineStyle', () => {
  it('a global setting beats the default, per theme', () => {
    const settings = { 'fft.live.left': { light: '#000000', dark: '#ffffff', dash: 'dotted' as const } }
    expect(resolveLineStyle('fft.live.left', false, settings)).toEqual({ color: '#000000', dash: [2, 2] })
    expect(resolveLineStyle('fft.live.left', true, settings)).toEqual({ color: '#ffffff', dash: [2, 2] })
  })

  it('a global setting of one theme leaves the other on the default', () => {
    const settings = { 'fft.live.left': { light: '#000000' } }
    expect(resolveLineStyle('fft.live.left', true, settings).color).toBe('#1D6FD0')
  })

  it('a measurement override beats both, and is one colour for both themes', () => {
    const settings = { 'fft.live.right': { light: '#000000', dark: '#111111', dash: 'dotted' as const } }
    const overrides = { 'fft.live.right': { color: '#ff0000', dash: 'solid' as const } }
    expect(resolveLineStyle('fft.live.right', false, settings, overrides)).toEqual({ color: '#ff0000', dash: undefined })
    expect(resolveLineStyle('fft.live.right', true, settings, overrides)).toEqual({ color: '#ff0000', dash: undefined })
  })

  it('an override of the colour alone keeps the global style', () => {
    const settings = { 'fft.live.left': { dash: 'dashdot' as const } }
    const overrides = { 'fft.live.left': { color: '#ff0000' } }
    expect(resolveLineStyle('fft.live.left', false, settings, overrides)).toEqual({ color: '#ff0000', dash: [8, 3, 2, 3] })
    expect(resolvedDashName('fft.live.left', settings, overrides)).toBe('dashdot')
  })

  it('ignores a global style on a colour-only role, whose dash the chart decides', () => {
    expect(resolveLineStyle('fft.result.1', false, { 'fft.result.1': { dash: 'dotted' } }).dash).toBeUndefined()
  })

  it('hands back a fresh dash array, so a caller may keep or change it', () => {
    const a = resolveLineStyle('fft.live.right', false, {})
    a.dash!.push(99)
    expect(resolveLineStyle('fft.live.right', false, {}).dash).toEqual([6, 3])
  })

  it('throws on a role nobody declared, rather than drawing something', () => {
    expect(() => resolveLineStyle('fft.nope', false, {})).toThrow()
  })
})

describe('a stored result on the spectrum', () => {
  const entry = (id: number, visible = true) =>
    ({ id, visible, detail: { kind: FFT_SPECTRUM_KIND, name: `r${id}` } }) as unknown as OverlayEntry
  const overlays = [entry(10), entry(11, false), entry(12)]

  it('takes its colour from its place among the drawn results, and its dash from its channel', () => {
    expect(fftOverlayStyle(overlays, 12, 0, false, {})).toEqual({ color: '#1A7A3C', dash: undefined })
    expect(fftOverlayStyle(overlays, 12, 1, false, {})).toEqual({ color: '#1A7A3C', dash: [6, 3] })
  })

  it('follows the bench’s colour for that place and its live channel’s style', () => {
    const settings = { 'fft.result.2': { light: '#123456' }, 'fft.live.right': { dash: 'dotted' as const } }
    expect(fftOverlayStyle(overlays, 12, 1, false, settings)).toEqual({ color: '#123456', dash: [2, 2] })
  })

  it('keeps a colour set on the result itself when another result is hidden or shown', () => {
    const overrides = { [resultLineKey(12, 'left')]: { color: '#abcdef' } }
    expect(fftOverlayStyle(overlays, 12, 0, false, {}, overrides).color).toBe('#abcdef')
    const reordered = [entry(10, false), entry(11), entry(12)]
    expect(fftOverlayStyle(reordered, 12, 0, false, {}, overrides).color).toBe('#abcdef')
  })

  it('does not follow an override of the live line itself', () => {
    const overrides = { 'fft.live.right': { dash: 'solid' as const } }
    expect(fftOverlayStyle(overlays, 10, 1, false, {}, overrides).dash).toEqual([6, 3])
  })
})

describe('cleaning what is read in', () => {
  it('keeps known roles, #rrggbb colours and named styles, and drops the rest', () => {
    const raw = {
      'fft.live.left': { light: '#00ff00', dark: 'red', dash: 'wavy' },
      'not.a.role': { light: '#000000' },
      'fft.peakHold': { light: 'url(x)' },
      'fft.mean.left': 'oops',
    }
    expect(cleanLineStyleSettings(raw)).toEqual({ 'fft.live.left': { light: '#00ff00' } })
    expect(cleanLineStyleSettings(null)).toEqual({})
  })

  it('keeps any override key, a stored result’s included, but only clean values', () => {
    const raw = { 'result:5:left': { color: '#010203', dash: 'dotted' }, 'x': { color: 'blue' }, '': { color: '#000000' } }
    expect(cleanLineStyleOverrides(raw)).toEqual({ 'result:5:left': { color: '#010203', dash: 'dotted' } })
  })
})

describe('withEntry', () => {
  it('removes a key reset to nothing rather than keeping an empty entry', () => {
    expect(withEntry({ a: { color: '#000000' } }, 'a', null)).toEqual({})
    expect(withEntry({ a: { color: '#000000', dash: 'solid' } }, 'a', { color: null, dash: 'solid' })).toEqual({ a: { dash: 'solid' } })
    expect(withEntry({ a: { color: '#000000' } }, 'a', { color: null })).toEqual({})
  })
})
