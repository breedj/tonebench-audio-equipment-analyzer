import { describe, expect, it } from 'vitest'
import { panelOrderAfterDrop, panelSlug } from './panelOrder'

describe('panelSlug', () => {
  it('is a stable id for a fixed heading', () => {
    expect(panelSlug('Time window (ms)')).toBe('time-window-ms')
    expect(panelSlug('Left: Other peaks')).toBe('left-other-peaks')
  })

  /** Which is exactly why a computed title has to declare an id instead. */
  it('moves when the heading does', () => {
    expect(panelSlug('dB range')).not.toBe(panelSlug('Distortion range'))
  })
})

describe('panelOrderAfterDrop', () => {
  const drawn = ['generator', 'acquisition', 'trigger']

  it('drops a panel above the one it was dropped on', () => {
    expect(panelOrderAfterDrop(drawn, 'trigger', 'generator', false)).toEqual([
      'trigger',
      'generator',
      'acquisition',
    ])
  })

  /** The midpoint split is what makes the last position reachable — reorder.ts's own rule. */
  it('drops it below when the pointer is past the midpoint', () => {
    expect(panelOrderAfterDrop(drawn, 'generator', 'trigger', true)).toEqual([
      'acquisition',
      'trigger',
      'generator',
    ])
  })

  it('is a no-op on the panel being dragged', () => {
    expect(panelOrderAfterDrop(drawn, 'acquisition', 'acquisition', false)).toEqual(drawn)
    expect(panelOrderAfterDrop(drawn, 'acquisition', 'acquisition', true)).toEqual(drawn)
  })

  it('answers the list unchanged for an id it does not hold', () => {
    expect(panelOrderAfterDrop(drawn, 'nope', 'trigger', false)).toEqual(drawn)
    expect(panelOrderAfterDrop(drawn, 'trigger', 'nope', false)).toEqual(drawn)
  })
})
