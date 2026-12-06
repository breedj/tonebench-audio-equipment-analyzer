import { describe, expect, it } from 'vitest'
import { commonNamePrefix, floatingCardPlacement, signedReading, stripNamePrefix } from './cursorReadout'

describe('commonNamePrefix', () => {
  it('takes the shared start back to a word, so each curve reads by what is different', () => {
    const names = ['TSSE2026 KISS V15 · V(out) tap=6', 'TSSE2026 KISS V15 · V(out) tap=5', 'TSSE2026 KISS V15 · V(out) tap=1']
    const prefix = commonNamePrefix(names)
    expect(prefix).toBe('TSSE2026 KISS V15 · V(out)')
    expect(names.map((n) => stripNamePrefix(n, prefix))).toEqual(['tap=6', 'tap=5', 'tap=1'])
  })

  it('never splits a token: a shared "tap=" stays on the chip', () => {
    expect(commonNamePrefix(['tap=6', 'tap=5'])).toBe('')
  })

  it('takes a shared run that already ends on a separator as it is', () => {
    expect(commonNamePrefix(['EL84 amp · 1 W', 'EL84 amp · 4 W'])).toBe('EL84 amp')
  })

  it('is empty for one name, for no common word, and where it would leave a name empty', () => {
    expect(commonNamePrefix(['Only one'])).toBe('')
    expect(commonNamePrefix(['Left', 'Right'])).toBe('')
    expect(commonNamePrefix(['Amp test', 'Amp test 2'])).toBe('')
  })

  it('leaves a name that does not start with the prefix alone', () => {
    expect(stripNamePrefix('Measured', 'EL84 amp')).toBe('Measured')
  })
})

describe('floatingCardPlacement', () => {
  const box = { boxLeft: 0, boxRight: 1000, boxTop: 0, boxBottom: 500 }

  it('goes right of the cursor while there is room', () => {
    const p = floatingCardPlacement({ ...box, anchorX: 300, anchorY: 100, cardWidth: 270, cardHeight: 200 })
    expect(p.flipped).toBe(false)
    expect(p.left).toBe(316)
  })

  it('flips to the left of the line near the right edge', () => {
    const p = floatingCardPlacement({ ...box, anchorX: 900, anchorY: 100, cardWidth: 270, cardHeight: 200 })
    expect(p.flipped).toBe(true)
    expect(p.left).toBe(900 - 16 - 270)
  })

  it('stays inside the plot vertically', () => {
    expect(floatingCardPlacement({ ...box, anchorX: 100, anchorY: 10, cardWidth: 270, cardHeight: 200 }).top).toBe(0)
    expect(floatingCardPlacement({ ...box, anchorX: 100, anchorY: 490, cardWidth: 270, cardHeight: 200 }).top).toBe(300)
    expect(floatingCardPlacement({ ...box, anchorX: 100, anchorY: 250, cardWidth: 270, cardHeight: 200 }).top).toBe(150)
  })

  it('keeps a card wider than either side inside the plot', () => {
    const p = floatingCardPlacement({ ...box, boxRight: 400, anchorX: 200, anchorY: 100, cardWidth: 270, cardHeight: 100 })
    expect(p.left).toBeGreaterThanOrEqual(0)
    expect(p.left + 270).toBeLessThanOrEqual(400)
  })
})

describe('signedReading', () => {
  it('prints a real minus, no negative zero, and the degree sign tight', () => {
    expect(signedReading(-179.73, 1, '°')).toBe('−179.7°')
    expect(signedReading(-0.0001, 2)).toBe('0.00')
    expect(signedReading(14.031, 2)).toBe('14.03')
    expect(signedReading(null, 2)).toBe('—')
    expect(signedReading(3, 1, 'dB')).toBe('3.0 dB')
  })
})
