import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * `ManualChart`'s `xLog` defaults to **true** — a manual figure is usually a frequency axis — so a
 * page whose x is a level, a time or anything else that reaches zero has to say `:x-log="false"`.
 *
 * Forget it and the mapping takes `log10` of a non-positive number: every x comes out `NaN`, the
 * path is written as `MNaN,217.4LNaN,208.9…`, and the chart draws its axes, its tick labels, its
 * markers, its legend and its caption perfectly while the curve is simply absent. Nothing throws
 * and nothing warns. It happened on the compressor page's own dBV-in and seconds axes
 * (2026-11-25), and it was caught by looking at the page rather than by anything failing.
 *
 * So this reads every page that draws one and fails if an x window that cannot be logarithmic is
 * not declared linear. The same audit `numberField.test.ts` runs over `min` and `step`, and for
 * the same reason: the fault is invisible except to somebody who happens to open the page.
 */
const PAGES_DIR = join(import.meta.dirname, '..', 'pages')

/** Every `.vue` under the manual's pages, at any depth. */
function manualPages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return manualPages(path)
    return entry.name.endsWith('.vue') ? [path] : []
  })
}

/** Each `<ManualChart …/>` element in a file, as its raw text. */
function chartTags(source: string): string[] {
  return [...source.matchAll(/<ManualChart\b[\s\S]*?\/>/g)].map((m) => m[0])
}

/**
 * The literal `:x-min` of a tag, or null where it is an expression — a bound `xMin` is a computed
 * this audit cannot read, and those are left to the author.
 */
function literalXMin(tag: string): number | null {
  const match = tag.match(/:x-min="\s*(-?[\d.e+]+)\s*"/i)
  return match ? Number(match[1]) : null
}

describe('every manual figure that cannot use a log x axis says so', () => {
  const pages = manualPages(PAGES_DIR)

  it('finds the pages to audit', () => {
    expect(pages.length).toBeGreaterThan(40)
    expect(pages.some((p) => p.endsWith('CompressorPage.vue'))).toBe(true)
  })

  it('declares a linear x axis wherever the window reaches zero or below', () => {
    const offenders: string[] = []
    for (const page of pages) {
      const source = readFileSync(page, 'utf8')
      for (const tag of chartTags(source)) {
        const xMin = literalXMin(tag)
        if (xMin === null || xMin > 0) continue
        if (!/:x-log="false"/.test(tag)) {
          offenders.push(`${page}: x-min ${xMin} on a log axis, so every x is NaN`)
        }
      }
    }

    expect(offenders).toEqual([])
  })

  /**
   * `ManualSeries` names the field `kind`, and its own doc comment describes the values as styles
   * — so `style: 'stem'` is the natural thing to write and is silently ignored: the series draws
   * as a plain line, on a chart that otherwise looks perfectly healthy.
   *
   * **`vue-tsc` does not catch it.** Checked by reinstating it and forcing a full build: excess
   * property checking does not reach these literals through `computed<ManualSeries[]>`, so there
   * is nothing between the typo and a wrong picture except somebody opening the page. The
   * sample-and-hold page's two spectra shipped that way for an hour (2026-11-25), drawing their
   * images as a joined line rather than as a comb of tones.
   */
  it('never writes a series style under the wrong name', () => {
    const offenders: string[] = []
    for (const page of pages) {
      const source = readFileSync(page, 'utf8')
      for (const match of source.matchAll(/\bstyle:\s*'(line|stem|points|segments)'/g)) {
        offenders.push(`${page}: style: '${match[1]}' is ignored — ManualSeries calls it \`kind\``)
      }
    }

    expect(offenders).toEqual([])
  })

  it('still finds charts of both kinds, or the audit above is checking nothing', () => {
    const tags = pages.flatMap((p) => chartTags(readFileSync(p, 'utf8')))
    expect(tags.length).toBeGreaterThan(15)

    // At least one linear-x chart that the rule applies to...
    expect(tags.some((t) => (literalXMin(t) ?? 1) <= 0 && /:x-log="false"/.test(t))).toBe(true)
    // ...and at least one ordinary frequency axis left on the default.
    expect(tags.some((t) => (literalXMin(t) ?? 0) > 0 && !/:x-log/.test(t))).toBe(true)
  })
})
