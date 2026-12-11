import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DRAWER_COLLAPSED_PX, DRAWER_STRIP_PX, drawerTabPressed, drawerToggled, normaliseDrawer, orderedTabs, tabOrderAfterDrop } from './resultsDrawer'

const TABS = [{ id: 'annotations' }, { id: 'notes' }, { id: 'history' }]

describe('normaliseDrawer', () => {
  it('opens nothing on a page the drawer was never opened on', () => {
    expect(normaliseDrawer(null, TABS)).toEqual({ tab: 'annotations', open: false })
  })

  it('keeps a stored tab and open state, and ignores a height an older build stored', () => {
    expect(normaliseDrawer({ tab: 'history', open: true, heightPx: 340 } as never, TABS)).toEqual({ tab: 'history', open: true })
  })

  it('falls back to the first tab when the stored one is not offered', () => {
    expect(normaliseDrawer({ tab: 'spectrogram', open: true }, TABS).tab).toBe('annotations')
  })

  it('never opens on a hidden tab', () => {
    const tabs = [{ id: 'spectrogram', hidden: true }, ...TABS]
    expect(normaliseDrawer(null, tabs).tab).toBe('annotations')
    expect(normaliseDrawer({ tab: 'spectrogram', open: true }, tabs).tab).toBe('annotations')
  })

  it('cannot open with no tabs at all', () => {
    expect(normaliseDrawer({ tab: 'notes', open: true }, []).open).toBe(false)
  })
})

describe('pressing', () => {
  const closed = { tab: 'notes', open: false }

  it('opens a closed drawer on the tab pressed', () => {
    expect(drawerTabPressed(closed, 'history')).toEqual({ tab: 'history', open: true })
  })

  it('switches tabs in an open drawer without closing it', () => {
    expect(drawerTabPressed({ ...closed, open: true }, 'history')).toEqual({ tab: 'history', open: true })
  })

  it('closes the drawer when the open tab is pressed again, keeping the tab', () => {
    expect(drawerTabPressed({ ...closed, open: true }, 'notes')).toEqual({ tab: 'notes', open: false })
  })

  it('toggles on the chevron and keeps the tab either way', () => {
    expect(drawerToggled(closed)).toEqual({ ...closed, open: true })
    expect(drawerToggled({ ...closed, open: true })).toEqual(closed)
  })
})

describe('the height', () => {
  const drawer = readFileSync(resolve(__dirname, '../components/ResultsDrawer.vue'), 'utf8').replace(/\r\n/g, '\n')

  it('is the closed strip and its border, which is all the chart reserves', () => {
    expect(DRAWER_COLLAPSED_PX).toBe(DRAWER_STRIP_PX + 2)
  })

  it('follows the content of the open tab, capped at one view, with no grip to drag', () => {
    expect(drawer).toContain(':style="{ maxHeight: `${viewPx}px` }"')
    expect(drawer).not.toMatch(/:style="\{ height:/)
    expect(drawer).not.toContain('role="separator"')
    // flex-auto, not flex-1: a zero basis in a column with no height of its own would draw the body empty.
    expect(drawer).toContain("'min-h-0 flex-auto overflow-y-auto")
  })
})

describe('the tab order', () => {
  const tabs = ['readouts', 'spectrogram', 'harmonics', 'notes', 'history'].map((id) => ({ id }))

  it('follows the stored order, keeping a tab it does not name and dropping one the screen lacks', () => {
    expect(orderedTabs(tabs, null).map((t) => t.id)).toEqual(['readouts', 'spectrogram', 'harmonics', 'notes', 'history'])
    expect(orderedTabs(tabs, ['history', 'gone', 'readouts']).map((t) => t.id)).toEqual(['history', 'readouts', 'spectrogram', 'harmonics', 'notes'])
  })

  it('puts a dropped tab before the tab at the drop index, or after the last shown one', () => {
    const all = ['readouts', 'spectrogram', 'harmonics', 'notes', 'history']
    expect(tabOrderAfterDrop(all, all, 'history', 0)).toEqual(['history', 'readouts', 'spectrogram', 'harmonics', 'notes'])
    expect(tabOrderAfterDrop(all, all, 'readouts', 5)).toEqual(['spectrogram', 'harmonics', 'notes', 'history', 'readouts'])
    expect(tabOrderAfterDrop(all, all, 'readouts', 3)).toEqual(['spectrogram', 'harmonics', 'readouts', 'notes', 'history'])
    // Dropped where it already is: nothing moves.
    expect(tabOrderAfterDrop(all, all, 'harmonics', 2)).toEqual(all)
    expect(tabOrderAfterDrop(all, all, 'harmonics', 3)).toEqual(all)
  })

  it('keeps a hidden view in its place among the rest', () => {
    const all = ['readouts', 'spectrogram', 'harmonics', 'notes']
    const shown = ['readouts', 'harmonics', 'notes'] // the spectrogram switched off
    expect(tabOrderAfterDrop(all, shown, 'notes', 1)).toEqual(['readouts', 'spectrogram', 'notes', 'harmonics'])
  })
})
