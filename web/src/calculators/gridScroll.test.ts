import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * All calculators goes back to where the grid was scrolled (2026-12-21). Nothing in a `.vue` is
 * testable here, so this reads the dialog as text: the position is taken when a calculator is
 * opened from the grid, and the Back button is the one that puts it back -- a Back bound straight
 * to `openId = null` again is the regression, the grid then coming back at the top.
 */
describe('the calculators grid keeps its scroll position', () => {
  const text = readFileSync(resolve(import.meta.dirname, 'CalculatorsDialog.vue'), 'utf8')
  const fn = (name: string) => text.slice(text.indexOf(`function ${name}(`), text.indexOf('\n}\n', text.indexOf(`function ${name}(`)))

  it('remembers it when a calculator is opened from the grid, and only from the grid', () => {
    expect(fn('openCalculator')).toMatch(/if \(openId\.value === null && box\) gridScrollTop = box\.scrollTop/)
  })

  it('puts it back on All calculators', () => {
    expect(fn('backToGrid')).toContain('box.scrollTop = gridScrollTop')
    expect(text).toContain('@click="backToGrid"')
    expect(text).not.toContain('@click="openId = null"')
  })

  it('reads it from the element that scrolls, which is the content box\'s parent', () => {
    expect(text).toContain('ref="contentRef"')
    expect(fn('scroller')).toContain('contentRef.value?.parentElement')
    const modal = readFileSync(resolve(import.meta.dirname, '..', 'components', 'Modal.vue'), 'utf8')
    expect(modal).toMatch(/class="min-h-0 flex-1 overflow-y-auto"[\s\S]{0,200}<slot \/>/)
  })
})
