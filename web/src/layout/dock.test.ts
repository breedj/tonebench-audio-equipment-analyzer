import { describe, expect, it } from 'vitest'
import { CENTER_ZONES, EMPTY_DOCK, docked, guideTargets, guideZoneForKey, inZone, normaliseDock, returnedHome, tabKey, zoneOccupied, zoneOf, type DockState, type DockZone } from './dock'
import { insertionIndex, outsideViewport } from './dockDrag'

const ALL: DockZone[] = ['home', ...CENTER_ZONES, 'window']

/** Every key is in exactly one zone, and every zone's orders are 0, 1, 2… — the stored invariant. */
function expectWellFormed(state: DockState) {
  for (const zone of ALL) {
    const keys = inZone(state, zone)
    expect(keys.map((key) => state[key]!.order)).toEqual(keys.map((_, i) => i))
  }
  expect(Object.values(state).some((entry) => entry.zone === 'home')).toBe(false)
}

describe('docked', () => {
  it('puts a tab at the end of a zone, and before another when asked', () => {
    let s = docked(EMPTY_DOCK, 'tab:a', 'center-top')
    s = docked(s, 'tab:b', 'center-top')
    s = docked(s, 'tab:c', 'center-top', 'tab:a')
    expect(inZone(s, 'center-top')).toEqual(['tab:c', 'tab:a', 'tab:b'])
    expectWellFormed(s)
  })

  it('takes a tab out of the zone it left and renumbers that zone', () => {
    let s = docked(EMPTY_DOCK, 'tab:a', 'center-top')
    s = docked(s, 'tab:b', 'center-top')
    s = docked(s, 'tab:a', 'center-bottom')
    expect(inZone(s, 'center-top')).toEqual(['tab:b'])
    expect(inZone(s, 'center-bottom')).toEqual(['tab:a'])
    expectWellFormed(s)
  })

  it('brings a tab home by dropping its entry: a key with none is in the drawer', () => {
    const s = returnedHome(docked(EMPTY_DOCK, 'tab:a', 'center-mid'), 'tab:a')
    expect(s).toEqual({})
    expect(zoneOf(s, 'tab:a')).toBe('home')
  })

  it('keeps the invariant over any sequence of moves', () => {
    const keys = ['tab:a', 'tab:b', 'tab:c', 'tab:d']
    let s: DockState = EMPTY_DOCK
    let seed = 7
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    for (let i = 0; i < 300; i++) {
      const key = keys[Math.floor(next() * keys.length)]!
      const zone = ALL[Math.floor(next() * ALL.length)]!
      const before = next() < 0.3 ? keys[Math.floor(next() * keys.length)]! : null
      s = docked(s, key, zone, before)
      expectWellFormed(s)
      expect(zoneOf(s, key)).toBe(zone)
    }
  })
})

describe('normaliseDock', () => {
  const known = [tabKey('readouts'), tabKey('harmonics'), tabKey('notes')]

  it('reads anything that is not a document as everything at home', () => {
    for (const stored of [null, undefined, 3, 'x', []]) expect(normaliseDock(stored, known)).toEqual({})
  })

  it('drops a tab this screen does not draw, and sends an unknown zone home', () => {
    const s = normaliseDock(
      {
        'tab:gone': { zone: 'center-top', order: 0 },
        'tab:readouts': { zone: 'the moon', order: 0 },
        'tab:harmonics': { zone: 'center-top', order: 5 },
        'tab:notes': { zone: 'home', order: 1 },
      },
      known,
    )
    expect(s).toEqual({ 'tab:harmonics': { zone: 'center-top', order: 0 } })
  })

  it('renumbers each zone from its stored order', () => {
    const s = normaliseDock(
      { 'tab:readouts': { zone: 'center-top', order: 9 }, 'tab:harmonics': { zone: 'center-top', order: 2 }, 'tab:notes': { zone: 'center-bottom' } },
      known,
    )
    expect(inZone(s, 'center-top')).toEqual(['tab:harmonics', 'tab:readouts'])
    expectWellFormed(s)
    expect(zoneOccupied(s, 'center-bottom')).toBe(true)
    expect(zoneOccupied(s, 'center-mid')).toBe(false)
  })
})

describe('outsideViewport', () => {
  it('is any point off the page on any side, and nothing on it', () => {
    expect(outsideViewport(-1, 10, 800, 600)).toBe(true)
    expect(outsideViewport(10, 600, 800, 600)).toBe(true)
    expect(outsideViewport(0, 0, 800, 600)).toBe(false)
    expect(outsideViewport(799, 599, 800, 600)).toBe(false)
  })
})

describe('guideTargets', () => {
  it('lists the page top to bottom, the chart as a block, numbering the targets and not the current place', () => {
    const rows = guideTargets('home', true)
    expect(rows.map((r) => [r.zone, r.key, r.current])).toEqual([
      ['center-top', '1', false],
      [null, null, false],
      ['center-mid', '2', false],
      ['home', null, true],
      ['center-bottom', '3', false],
      ['window', 'W', false],
    ])
  })

  it('numbers past the current place wherever it is, and offers no window where the panel cannot be one', () => {
    const rows = guideTargets('center-top', false)
    expect(rows.filter((r) => r.key).map((r) => [r.zone, r.key])).toEqual([
      ['center-mid', '1'],
      ['home', '2'],
      ['center-bottom', '3'],
    ])
    expect(rows.some((r) => r.zone === 'window')).toBe(false)
  })

  it('maps a key to the row printed with it, W in either case, and nothing else', () => {
    const rows = guideTargets('home', true)
    expect(guideZoneForKey(rows, '2')).toBe('center-mid')
    expect(guideZoneForKey(rows, 'w')).toBe('window')
    expect(guideZoneForKey(rows, '4')).toBeNull()
    expect(guideZoneForKey(rows, 'Enter')).toBeNull()
  })
})

describe('insertionIndex', () => {
  const edges = [
    { left: 0, right: 100 },
    { left: 100, right: 180 },
    { left: 180, right: 300 },
  ]
  it('lands before the first tab whose middle is right of the pointer, or after the last', () => {
    expect(insertionIndex(edges, 10)).toBe(0)
    expect(insertionIndex(edges, 60)).toBe(1)
    expect(insertionIndex(edges, 150)).toBe(2)
    expect(insertionIndex(edges, 260)).toBe(3)
    expect(insertionIndex([], 50)).toBe(0)
  })
})
