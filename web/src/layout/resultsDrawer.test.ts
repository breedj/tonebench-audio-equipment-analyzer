import { describe, expect, it } from 'vitest'
import {
  DEFAULT_DRAWER_HEIGHT_PX,
  DRAWER_COLLAPSED_PX,
  MIN_OPEN_DRAWER_PX,
  MIN_PLOT_BESIDE_DRAWER_PX,
  clampDrawerHeight,
  drawerCapPx,
  drawerTabPressed,
  drawerToggled,
  drawnDrawerHeight,
  heightFromGripDrag,
  normaliseDrawer,
} from './resultsDrawer'

const TABS = [{ id: 'annotations' }, { id: 'notes' }, { id: 'history' }]

describe('normaliseDrawer', () => {
  it('opens nothing on a page the drawer was never opened on', () => {
    expect(normaliseDrawer(null, TABS)).toEqual({ tab: 'annotations', open: false, heightPx: DEFAULT_DRAWER_HEIGHT_PX })
  })

  it('keeps a stored tab, height and open state', () => {
    expect(normaliseDrawer({ tab: 'history', open: true, heightPx: 340 }, TABS)).toEqual({ tab: 'history', open: true, heightPx: 340 })
  })

  it('falls back to the first tab when the stored one is not offered', () => {
    expect(normaliseDrawer({ tab: 'spectrogram', open: true, heightPx: 300 }, TABS).tab).toBe('annotations')
  })

  it('reads a height that is not a positive number as the default', () => {
    for (const heightPx of [0, -40, Number.NaN, null]) {
      expect(normaliseDrawer({ tab: 'notes', open: true, heightPx }, TABS).heightPx).toBe(DEFAULT_DRAWER_HEIGHT_PX)
    }
  })

  it('never opens on a hidden tab', () => {
    const tabs = [{ id: 'spectrogram', hidden: true }, ...TABS]
    expect(normaliseDrawer(null, tabs).tab).toBe('annotations')
    expect(normaliseDrawer({ tab: 'spectrogram', open: true, heightPx: 300 }, tabs).tab).toBe('annotations')
  })

  it('cannot open with no tabs at all', () => {
    expect(normaliseDrawer({ tab: 'notes', open: true, heightPx: 300 }, []).open).toBe(false)
  })
})

describe('pressing', () => {
  const closed = { tab: 'notes', open: false, heightPx: 300 }

  it('opens a closed drawer on the tab pressed', () => {
    expect(drawerTabPressed(closed, 'history')).toEqual({ tab: 'history', open: true, heightPx: 300 })
  })

  it('switches tabs in an open drawer without closing it', () => {
    expect(drawerTabPressed({ ...closed, open: true }, 'history')).toEqual({ tab: 'history', open: true, heightPx: 300 })
  })

  it('closes the drawer when the open tab is pressed again, keeping the tab', () => {
    expect(drawerTabPressed({ ...closed, open: true }, 'notes')).toEqual({ tab: 'notes', open: false, heightPx: 300 })
  })

  it('toggles on the chevron and keeps the tab either way', () => {
    expect(drawerToggled(closed)).toEqual({ ...closed, open: true })
    expect(drawerToggled({ ...closed, open: true })).toEqual(closed)
  })
})

describe('the height', () => {
  it('may grow by exactly what the plot has above its floor', () => {
    expect(drawerCapPx(280, 500)).toBe(280 + 500 - MIN_PLOT_BESIDE_DRAWER_PX)
  })

  it('never caps below the open minimum, even when the plot is already at its floor', () => {
    expect(drawerCapPx(130, 200)).toBe(MIN_OPEN_DRAWER_PX)
  })

  it('clamps between the open minimum and the cap', () => {
    expect(clampDrawerHeight(50, 600)).toBe(MIN_OPEN_DRAWER_PX)
    expect(clampDrawerHeight(700, 600)).toBe(600)
    expect(clampDrawerHeight(333.6, 600)).toBe(334)
  })

  it('is drawn collapsed, open or maximised', () => {
    const state = { tab: 'notes', open: true, heightPx: 300 }
    expect(drawnDrawerHeight({ ...state, open: false }, true, 600)).toBe(DRAWER_COLLAPSED_PX)
    expect(drawnDrawerHeight(state, false, 600)).toBe(300)
    expect(drawnDrawerHeight(state, true, 600)).toBe(600)
    expect(drawnDrawerHeight({ ...state, heightPx: 900 }, false, 600)).toBe(600)
  })
})

describe('dragging the grip', () => {
  it('makes the drawer taller as the pointer moves up', () => {
    expect(heightFromGripDrag(280, -40, 600)).toEqual({ heightPx: 320, collapse: false })
  })

  it('stops at the cap', () => {
    expect(heightFromGripDrag(280, -1000, 600)).toEqual({ heightPx: 600, collapse: false })
  })

  it('stops at the open minimum, until it is dragged well past it', () => {
    expect(heightFromGripDrag(280, 200, 600)).toEqual({ heightPx: MIN_OPEN_DRAWER_PX, collapse: false })
  })

  it('collapses on a drag far below the minimum, remembering where it started', () => {
    expect(heightFromGripDrag(280, 260, 600)).toEqual({ heightPx: 280, collapse: true })
  })
})
