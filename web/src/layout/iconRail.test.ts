import { describe, expect, it } from 'vitest'
import {
  pinnedOn,
  DEFAULT_RAIL_SHORTCUT_MODIFIER,
  EMPTY_RAIL_STATE,
  PANEL_COLUMN_WIDTH_PX,
  RAIL_EDGE_GAP_PX,
  RAIL_GAP_PX,
  RAIL_WIDTH_PX,
  flyoutLeftPx,
  normalisePins,
  placementOf,
  railFlyoutClosed,
  railItemForShortcut,
  railItemPressed,
  railItemsInOrder,
  railPinToggled,
  railShortcutAria,
  toRailShortcutModifier,
  type RailItemSpec,
  type RailState,
} from './iconRail'

const ITEMS: RailItemSpec[] = [
  { id: 'generator', label: 'Generator', title: 'Generator', icon: 'sine', tone: 'orange', group: 'setup' },
  { id: 'level', label: 'Level', title: 'Level range', icon: 'rangeY', tone: 'violet', group: 'view' },
  { id: 'fft', label: 'FFT', title: 'FFT settings', icon: 'bars', tone: 'green', group: 'setup' },
  { id: 'display', label: 'Display', title: 'Display', icon: 'eye', tone: 'pink', group: 'view' },
]

const key = (k: string, mods: Partial<{ code: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; shiftKey: boolean }> = {}) => ({
  key: k,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  shiftKey: false,
  ...mods,
})

/** Every id placed at most once, and the fly-out never also pinned — the invariant the frame draws by. */
function assertConsistent(state: RailState) {
  expect(new Set(state.pinned).size).toBe(state.pinned.length)
  if (state.open !== null) expect(state.pinned).not.toContain(state.open)
}

describe('the right column and windows (2026-12-11)', () => {
  const state = { open: 'fft', pinned: ['generator', 'level', 'display'], right: ['level'], windowed: ['display'] }

  it('draws each panel in one place: a window wins, then the side it is pinned on, then the fly-out', () => {
    expect(placementOf(state, 'generator')).toBe('pinned')
    expect(placementOf(state, 'level')).toBe('pinned-right')
    expect(placementOf(state, 'display')).toBe('window')
    expect(placementOf(state, 'fft')).toBe('flyout')
    expect(placementOf({ ...state, windowed: ['fft'] }, 'fft')).toBe('window')
  })

  it('stacks each column in pin order, a windowed panel in neither', () => {
    expect(pinnedOn(state, 'left')).toEqual(['generator'])
    expect(pinnedOn(state, 'right')).toEqual(['level'])
  })

  it('lets a press on a windowed panel close the fly-out and do nothing else', () => {
    expect(railItemPressed(state, 'display')).toEqual({ ...state, open: null })
  })

  it('keeps the side and the windows across a pin toggle', () => {
    const next = railPinToggled(state, 'generator')
    expect(next.right).toEqual(['level'])
    expect(next.windowed).toEqual(['display'])
  })
})

describe('placementOf', () => {
  it('is hidden by default', () => {
    expect(placementOf(EMPTY_RAIL_STATE, 'generator')).toBe('hidden')
  })

  it('pinned wins over open, so a hand-built state still draws each panel once', () => {
    expect(placementOf({ open: 'generator', pinned: ['generator'] }, 'generator')).toBe('pinned')
  })
})

describe('railItemPressed', () => {
  it('opens an item as the fly-out, and a second press closes it', () => {
    const opened = railItemPressed(EMPTY_RAIL_STATE, 'generator')
    expect(placementOf(opened, 'generator')).toBe('flyout')
    expect(railItemPressed(opened, 'generator').open).toBeNull()
  })

  it('another item replaces the fly-out: one at a time', () => {
    const next = railItemPressed({ open: 'generator', pinned: [] }, 'fft')
    expect(next.open).toBe('fft')
    expect(placementOf(next, 'generator')).toBe('hidden')
  })

  it('a pinned item stays pinned and closes whatever was floating', () => {
    const next = railItemPressed({ open: 'fft', pinned: ['generator'] }, 'generator')
    expect(next).toEqual({ open: null, pinned: ['generator'] })
  })

  it('a pinned item pressed with nothing floating returns the same state', () => {
    const state: RailState = { open: null, pinned: ['generator'] }
    expect(railItemPressed(state, 'generator')).toBe(state)
  })
})

describe('railPinToggled', () => {
  it('pinning the fly-out moves it into the column and stops it floating', () => {
    const next = railPinToggled({ open: 'generator', pinned: [] }, 'generator')
    expect(next).toEqual({ open: null, pinned: ['generator'] })
    assertConsistent(next)
  })

  it('a new pin goes to the bottom of the stack', () => {
    const next = railPinToggled({ open: 'fft', pinned: ['generator'] }, 'fft')
    expect(next.pinned).toEqual(['generator', 'fft'])
  })

  it('pinning one panel leaves a different fly-out floating', () => {
    expect(railPinToggled({ open: 'fft', pinned: [] }, 'display')).toEqual({ open: 'fft', pinned: ['display'] })
  })

  it('unpinning floats the panel rather than making it vanish (handover: "unpin to float it")', () => {
    const next = railPinToggled({ open: null, pinned: ['generator', 'fft'] }, 'generator')
    expect(next).toEqual({ open: 'generator', pinned: ['fft'] })
    assertConsistent(next)
  })

  it('keeps the invariant over any sequence of presses and pins', () => {
    let state: RailState = EMPTY_RAIL_STATE
    const ops: [('press' | 'pin' | 'close'), string][] = [
      ['press', 'generator'], ['pin', 'generator'], ['press', 'fft'], ['pin', 'fft'],
      ['press', 'generator'], ['pin', 'generator'], ['press', 'display'], ['close', ''],
      ['pin', 'display'], ['press', 'level'], ['pin', 'fft'], ['pin', 'level'],
    ]
    for (const [op, id] of ops) {
      state = op === 'press' ? railItemPressed(state, id) : op === 'pin' ? railPinToggled(state, id) : railFlyoutClosed(state)
      assertConsistent(state)
    }
  })
})

describe('railFlyoutClosed', () => {
  it('closes the fly-out and leaves the pins', () => {
    expect(railFlyoutClosed({ open: 'fft', pinned: ['generator'] })).toEqual({ open: null, pinned: ['generator'] })
  })

  it('returns the same state when nothing floats, so a watcher sees no change', () => {
    const state: RailState = { open: null, pinned: ['generator'] }
    expect(railFlyoutClosed(state)).toBe(state)
  })
})

describe('normalisePins', () => {
  it('keeps the stored order', () => {
    expect(normalisePins(['display', 'generator'], ITEMS)).toEqual(['display', 'generator'])
  })

  it('drops an id this screen does not render, and a repeat', () => {
    expect(normalisePins(['removed-panel', 'fft', 'fft', 'generator'], ITEMS)).toEqual(['fft', 'generator'])
  })

  it('reads nothing stored as nothing pinned', () => {
    expect(normalisePins(undefined, ITEMS)).toEqual([])
    expect(normalisePins(null, ITEMS)).toEqual([])
  })
})

describe('railItemsInOrder', () => {
  it('draws Setup before View whatever order the screen listed them in', () => {
    expect(railItemsInOrder(ITEMS).map((item) => item.id)).toEqual(['generator', 'fft', 'level', 'display'])
  })
})

describe('railItemForShortcut', () => {
  it('Alt+n is the n-th button down the rail as drawn, and Alt is the default', () => {
    expect(railItemForShortcut(ITEMS, key('1', { altKey: true }))).toBe('generator')
    expect(railItemForShortcut(ITEMS, key('2', { altKey: true }), 'Alt')).toBe('fft')
    expect(railItemForShortcut(ITEMS, key('3', { altKey: true }))).toBe('level')
    expect(DEFAULT_RAIL_SHORTCUT_MODIFIER).toBe('Alt')
  })

  it('reads the physical key, so a layout whose top row is not digits still works', () => {
    // AZERTY: the key marked 1 types "&" unshifted.
    expect(railItemForShortcut(ITEMS, key('&', { altKey: true, code: 'Digit1' }))).toBe('generator')
    // macOS: Option+2 types "™".
    expect(railItemForShortcut(ITEMS, key('™', { altKey: true, code: 'Digit2' }))).toBe('fft')
  })

  it('ignores the number pad, which with Alt is how Windows types a character by code', () => {
    expect(railItemForShortcut(ITEMS, key('1', { altKey: true, code: 'Numpad1' }))).toBeNull()
  })

  it('in Alt mode, refuses AltGr (Ctrl+Alt on Windows), Shift, Meta, Ctrl alone and no modifier', () => {
    expect(railItemForShortcut(ITEMS, key('1', { altKey: true, ctrlKey: true }))).toBeNull()
    expect(railItemForShortcut(ITEMS, key('1', { altKey: true, shiftKey: true }))).toBeNull()
    expect(railItemForShortcut(ITEMS, key('1', { altKey: true, metaKey: true }))).toBeNull()
    expect(railItemForShortcut(ITEMS, key('1', { ctrlKey: true }))).toBeNull()
    expect(railItemForShortcut(ITEMS, key('1'))).toBeNull()
  })

  it('in Ctrl mode, Ctrl+n works and Meta stands in for Ctrl, for macOS', () => {
    expect(railItemForShortcut(ITEMS, key('1', { ctrlKey: true }), 'Ctrl')).toBe('generator')
    expect(railItemForShortcut(ITEMS, key('4', { metaKey: true }), 'Ctrl')).toBe('display')
  })

  it('in Ctrl mode, is somebody else’s shortcut with Shift or Alt, both Ctrl and Meta, or Alt alone', () => {
    expect(railItemForShortcut(ITEMS, key('1'), 'Ctrl')).toBeNull()
    expect(railItemForShortcut(ITEMS, key('1', { ctrlKey: true, shiftKey: true }), 'Ctrl')).toBeNull()
    expect(railItemForShortcut(ITEMS, key('1', { ctrlKey: true, altKey: true }), 'Ctrl')).toBeNull()
    expect(railItemForShortcut(ITEMS, key('1', { ctrlKey: true, metaKey: true }), 'Ctrl')).toBeNull()
    expect(railItemForShortcut(ITEMS, key('1', { altKey: true }), 'Ctrl')).toBeNull()
  })

  it('a digit past the last button, or 0, opens nothing', () => {
    expect(railItemForShortcut(ITEMS, key('5', { altKey: true }))).toBeNull()
    expect(railItemForShortcut(ITEMS, key('0', { altKey: true }))).toBeNull()
  })
})

describe('toRailShortcutModifier', () => {
  it('keeps the two it knows and reads anything else as Alt', () => {
    expect(toRailShortcutModifier('Ctrl')).toBe('Ctrl')
    expect(toRailShortcutModifier('Alt')).toBe('Alt')
    expect(toRailShortcutModifier(null)).toBe('Alt')
    expect(toRailShortcutModifier(undefined)).toBe('Alt')
    expect(toRailShortcutModifier('Hyper')).toBe('Alt')
  })

  it('spells Ctrl as Control for aria-keyshortcuts, which is that attribute’s own name for it', () => {
    expect(railShortcutAria('Ctrl', 3)).toBe('Control+3')
    expect(railShortcutAria('Alt', 3)).toBe('Alt+3')
  })
})

describe('flyoutLeftPx', () => {
  it('sits just past the rail with nothing pinned', () => {
    expect(flyoutLeftPx(0)).toBe(RAIL_WIDTH_PX + RAIL_EDGE_GAP_PX)
  })

  it('sits past the docked column when something is pinned, so it never covers a pin', () => {
    expect(flyoutLeftPx(2)).toBe(RAIL_WIDTH_PX + RAIL_EDGE_GAP_PX + PANEL_COLUMN_WIDTH_PX + RAIL_GAP_PX)
  })
})
