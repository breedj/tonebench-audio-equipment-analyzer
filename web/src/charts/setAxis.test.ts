import { describe, expect, it } from 'vitest'
import { axisDraftsOf, parseAxisDrafts, parseFrequency, parseLevel } from './setAxis'

const drafts = (over: Partial<{ top: string; bottom: string; fromHz: string; toHz: string }> = {}) => ({
  top: '0',
  bottom: '-160',
  fromHz: '20',
  toHz: '20000',
  ...over,
})

describe('parseFrequency', () => {
  it('reads a frequency the way the axis prints one', () => {
    expect(parseFrequency('50000')).toBe(50000)
    expect(parseFrequency('50 000')).toBe(50000)
    expect(parseFrequency('50_000')).toBe(50000)
    expect(parseFrequency('50k')).toBe(50000)
    expect(parseFrequency('1.5K')).toBe(1500)
  })

  it('reads nothing, or something that is not a number, as null', () => {
    expect(parseFrequency('')).toBeNull()
    expect(parseFrequency('  ')).toBeNull()
    expect(parseFrequency('abc')).toBeNull()
    expect(parseFrequency('k')).toBeNull()
  })

  it('takes a k in place of the decimal point, exactly (Joost, 2026-12-09)', () => {
    expect(parseFrequency('2.5k')).toBe(2500)
    expect(parseFrequency('2k5')).toBe(2500)
    expect(parseFrequency('11k.3')).toBe(11300)
    expect(parseFrequency('11k3')).toBe(11300)
    expect(parseFrequency('1k4425')).toBe(1442.5)
    expect(parseFrequency('0.5k')).toBe(500)
    expect(parseFrequency('.5k')).toBe(500)
    expect(parseFrequency('20k')).toBe(20000)
  })

  it('reads what the filter cards print, a unit included', () => {
    expect(parseFrequency('1.44 kHz')).toBe(1440)
    expect(parseFrequency('440 Hz')).toBe(440)
    expect(parseFrequency('999.02')).toBe(999.02)
  })

  it('refuses a k it cannot read for sure', () => {
    expect(parseFrequency('2.5k3')).toBeNull()
    expect(parseFrequency('2kk')).toBeNull()
    expect(parseFrequency('k5')).toBeNull()
    expect(parseFrequency('2k.')).toBeNull()
    expect(parseFrequency('2kx')).toBeNull()
  })
})

describe('parseLevel', () => {
  it('accepts the typographic minus the axis is labelled with', () => {
    expect(parseLevel('−190')).toBe(-190)
    expect(parseLevel('-20.5')).toBe(-20.5)
    expect(parseLevel('')).toBeNull()
  })
})

describe('parseAxisDrafts', () => {
  it('applies all four together', () => {
    expect(parseAxisDrafts(drafts())).toEqual({ ok: true, window: { top: 0, bottom: -160, fromHz: 20, toHz: 20000 } })
  })

  it('refuses a window the wrong way round, naming which', () => {
    expect(parseAxisDrafts(drafts({ top: '-170' }))).toEqual({ ok: false, error: 'Top must be above Bottom.' })
    expect(parseAxisDrafts(drafts({ toHz: '10' }))).toEqual({ ok: false, error: 'To must be above From.' })
  })

  it('refuses a frequency at or below zero, the axis being logarithmic', () => {
    expect(parseAxisDrafts(drafts({ fromHz: '0' })).ok).toBe(false)
  })

  it('refuses a box that is not a number rather than applying the other three', () => {
    expect(parseAxisDrafts(drafts({ bottom: 'x' })).ok).toBe(false)
    expect(parseAxisDrafts(drafts({ fromHz: '' })).ok).toBe(false)
  })
})

describe('axisDraftsOf', () => {
  it('writes a dragged window as figures somebody would type', () => {
    expect(axisDraftsOf({ top: 12.345, bottom: -151.26, fromHz: 1437.218, toHz: 50000 })).toEqual({
      top: '12.3',
      bottom: '-151.3',
      fromHz: '1437',
      toHz: '50 000',
    })
    expect(axisDraftsOf({ top: 0, bottom: -1, fromHz: 2.934, toHz: 96000 }).fromHz).toBe('2.93')
  })

  it('reads back what it writes', () => {
    const w = { top: 20, bottom: -150, fromHz: 20, toHz: 100000 }
    expect(parseAxisDrafts(axisDraftsOf(w))).toEqual({ ok: true, window: w })
  })
})
