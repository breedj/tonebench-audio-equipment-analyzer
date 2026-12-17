import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { assignIds, slugify } from './useOnThisPage'

describe('slugify', () => {
  it('lower-cases and joins words with hyphens', () => {
    expect(slugify('The path the audio takes')).toBe('the-path-the-audio-takes')
  })
  it('drops accents and symbols', () => {
    expect(slugify('Café – 1 kHz (±1 dB)')).toBe('cafe-1-khz-1-db')
  })
  it('is empty for a heading made only of symbols', () => {
    expect(slugify('— ± —')).toBe('')
  })
})

describe('assignIds', () => {
  it('names each heading from its text, collapsing the white space', () => {
    expect(assignIds([{ text: '  How to\n set it up ', id: '' }])).toEqual([
      { id: 'manual-sec-how-to-set-it-up', text: 'How to set it up' },
    ])
  })

  it('keeps an id a page wrote itself', () => {
    const out = assignIds([
      { text: 'Advanced', id: 'advanced' },
      { text: 'Setup', id: '' },
    ])
    expect(out.map((e) => e.id)).toEqual(['advanced', 'manual-sec-setup'])
  })

  it('numbers a repeated heading, and never collides with an id already on the page', () => {
    const out = assignIds([
      { text: 'Notes', id: '' },
      { text: 'Notes', id: '' },
      { text: 'Notes', id: 'manual-sec-notes-3' },
      { text: 'Notes', id: '' },
    ])
    const ids = out.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain('manual-sec-notes-3')
  })

  it('falls back to the position when the text has no letters, and skips an empty heading', () => {
    const out = assignIds([
      { text: '±', id: '' },
      { text: '   ', id: '' },
    ])
    expect(out).toEqual([{ id: 'manual-sec-1', text: '±' }])
  })
})

// The dialog is not mountable here (no DOM in this environment), so the wiring is read as text. Both
// halves fail quietly: a list nobody renders, and a pop-out that opens an address nothing answers.
describe('the manual dialog wiring', () => {
  const dialog = readFileSync(new URL('./ManualDialog.vue', import.meta.url), 'utf8')
  const main = readFileSync(new URL('../main.ts', import.meta.url), 'utf8')

  it('renders the "On this page" list from the composable, above the page body', () => {
    expect(dialog).toContain('aria-label="On this page"')
    expect(dialog).toContain('<Teleport v-if="outline.slot.value && showOutline"')
    expect(dialog).toContain('outline.go(entry.id)')
  })

  it('offers a new tab and a new window, and main.ts answers the address they open', () => {
    expect(dialog).toContain("popOut('tab')")
    expect(dialog).toContain("popOut('window')")
    expect(dialog).toContain("searchParams.set('manual'")
    expect(main).toContain("has('manual')")
    expect(main).toContain('standalone: true')
  })

  it('does not close the dialog when the browser blocked the pop-up', () => {
    const fn = dialog.slice(dialog.indexOf('function popOut'))
    expect(fn.indexOf('if (!opened) return')).toBeGreaterThan(-1)
    expect(fn.indexOf('if (!opened) return')).toBeLessThan(fn.indexOf('closeManual()'))
  })
})
