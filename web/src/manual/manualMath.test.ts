import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { renderTex } from './manualTex'

// A formula KaTeX cannot read must fail HERE and not on a reader's screen. ManualMath.vue falls back
// to printing the source when a formula throws, which is the right behaviour at run time and the
// wrong one to find out about from a bug report — so this reads every page as text, pulls out every
// <ManualMath tex="…"> and typesets it through the same function the component uses, which throws.
//
// Mermaid diagrams are NOT checked here: Mermaid's parser needs a browser DOM (it calls DOMPurify
// even to read a node label) and this suite runs in plain node. ManualDiagram.vue says so on the
// page when a diagram fails — a visible box, never a blank — and every diagram was looked at.

const pagesDir = join(import.meta.dirname, 'pages')

function vueFilesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? vueFilesUnder(path) : path.endsWith('.vue') ? [path] : []
  })
}

/** What Vue hands the component: the attribute's text with its HTML entities decoded. */
function decodeAttribute(value: string): string {
  return value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
}

interface Found {
  file: string
  tex: string
  display: boolean
}

function formulas(): Found[] {
  const found: Found[] = []
  for (const file of vueFilesUnder(pagesDir)) {
    const text = readFileSync(file, 'utf8')
    for (const tag of text.matchAll(/<ManualMath\b([^>]*?)\/?>/g)) {
      const attributes = tag[1]
      const tex = /\btex="([^"]*)"/.exec(attributes)
      expect(tex, `${file}: a <ManualMath> with no tex="…" attribute: ${tag[0]}`).not.toBeNull()
      // `display` is a bare attribute; look for it outside the quoted formula.
      const withoutTex = attributes.replace(/\btex="[^"]*"/, '')
      found.push({ file, tex: decodeAttribute(tex![1]), display: /\bdisplay\b/.test(withoutTex) })
    }
  }
  return found
}

describe('the manual formulas', () => {
  const all = formulas()

  it('typeset without an error', () => {
    for (const { file, tex, display } of all) {
      expect(() => renderTex(tex, display), `${file}: ${tex}`).not.toThrow()
    }
  })

  it('are not empty', () => {
    for (const { file, tex } of all) expect(tex.trim().length, file).toBeGreaterThan(0)
  })

  it('refuses a formula that is not LaTeX, so the check above can fail at all', () => {
    expect(() => renderTex('\\frac{1}{', false)).toThrow()
    expect(() => renderTex('\\notacommand{x}', false)).toThrow()
  })

  it('renders a known formula to markup carrying its own symbols', () => {
    const html = renderTex('\\mathrm{THD}=\\frac{\\sqrt{V_2^2+V_3^2}}{V_1}', true)
    expect(html).toContain('katex')
    expect(html).toContain('THD')
  })
})
