import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CALCULATORS } from '../catalogue'
import { ALLOWED_FIGURE_COLOURS, SEMANTIC_TONES } from './ink'
import {
  FIGURE_BOXES,
  FIGURE_NAMES,
  figureViewBox,
  insideFigureBox,
  isFigureName,
  LEGACY_VIEWBOX,
  type FigureName,
} from './figureBox'
import {
  COMB_FIGURE_RATIO,
  combDb,
  extraCurvesInsideBox,
  HANN_ENBW_BINS,
  hannPower,
} from './curves'

const HERE = import.meta.dirname

const figureFiles = readdirSync(HERE)
  .filter((name) => name.endsWith('Figure.vue') && name !== 'CalculatorFigure.vue')
  .sort()

const sourceOf = (file: string) => readFileSync(resolve(HERE, file), 'utf8')

/**
 * Which figure a file draws, from its name.
 *
 * <p>Derived rather than tabulated, so a file and its registry entry cannot drift apart: the pair is
 * checked both ways below, and a figure whose file does not spell its own name fails there rather
 * than being quietly left out of every audit in this file.</p>
 */
function figureNameOf(file: string): string {
  return file
    .replace(/Figure\.vue$/, '')
    .replace(/(?!^)([A-Z])/g, '-$1')
    .toLowerCase()
}

/** Every tone a figure may draw in: its calculator's own quantities, plus the semantic three. */
function tonesOf(name: FigureName): Set<string> {
  const entry = CALCULATORS.find((candidate) => candidate.figure === name)
  const tones = new Set<string>(SEMANTIC_TONES)
  for (const field of entry?.spec.fields ?? []) if (field.tone) tones.add(field.tone)
  for (const result of entry?.spec.results ?? []) if (result.tone) tones.add(result.tone)
  return tones
}

/**
 * Every point a path visits, including its control points.
 *
 * <p>A real walk rather than "every number in the `d` is under 520", because the two are not the
 * same thing: a relative `h300` is an offset and not a coordinate, so the naive check would pass
 * `M-100 0h600` (which leaves the box) and fail a legitimate long relative move. Control points are
 * included on purpose — a quadratic's control point can sit outside the box without either end
 * doing so, and the curve it pulls still would.
 *
 * <p>An unknown command <b>throws</b> rather than being skipped: a figure drawn with an arc or a
 * cubic should extend this walker, not quietly stop being checked.
 */
function pathPoints(d: string): { x: number; y: number }[] {
  const tokens = d.match(/[A-Za-z]|-?(?:\d*\.\d+|\d+)/g) ?? []
  const points: { x: number; y: number }[] = []
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  let command = ''
  // The previous cubic's second control point, which is what a smooth cubic reflects.
  let lastControlX = 0
  let lastControlY = 0
  let i = 0
  const next = (): number => {
    const value = Number(tokens[i])
    if (!Number.isFinite(value)) throw new Error(`expected a number at token ${i} of '${d}'`)
    i += 1
    return value
  }

  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) {
      command = tokens[i]
      i += 1
      // A repeated pair after an M is an implicit L, per the SVG path grammar.
      if (command === 'M') command = 'M'
      if (i >= tokens.length && command !== 'Z' && command !== 'z') break
    }

    switch (command) {
      case 'M':
        x = next()
        y = next()
        startX = x
        startY = y
        command = 'L'
        break
      case 'm':
        x += next()
        y += next()
        startX = x
        startY = y
        command = 'l'
        break
      case 'L':
        x = next()
        y = next()
        break
      case 'l':
        x += next()
        y += next()
        break
      case 'H':
        x = next()
        break
      case 'h':
        x += next()
        break
      case 'V':
        y = next()
        break
      case 'v':
        y += next()
        break
      case 'Q': {
        const cx = next()
        const cy = next()
        points.push({ x: cx, y: cy })
        x = next()
        y = next()
        break
      }
      case 'q': {
        const cx = x + next()
        const cy = y + next()
        points.push({ x: cx, y: cy })
        x += next()
        y += next()
        break
      }
      case 'C':
      case 'c': {
        const relative = command === 'c'
        const c1x = (relative ? x : 0) + next()
        const c1y = (relative ? y : 0) + next()
        const c2x = (relative ? x : 0) + next()
        const c2y = (relative ? y : 0) + next()
        points.push({ x: c1x, y: c1y }, { x: c2x, y: c2y })
        lastControlX = c2x
        lastControlY = c2y
        x = (relative ? x : 0) + next()
        y = (relative ? y : 0) + next()
        break
      }
      case 'S':
      case 's': {
        const relative = command === 's'
        // The first control point of a smooth cubic is the reflection of the previous one, and it
        // can be outside the box on its own — so it is computed rather than skipped.
        const c1x = 2 * x - lastControlX
        const c1y = 2 * y - lastControlY
        const c2x = (relative ? x : 0) + next()
        const c2y = (relative ? y : 0) + next()
        points.push({ x: c1x, y: c1y }, { x: c2x, y: c2y })
        lastControlX = c2x
        lastControlY = c2y
        x = (relative ? x : 0) + next()
        y = (relative ? y : 0) + next()
        break
      }
      case 'Z':
      case 'z':
        x = startX
        y = startY
        break
      default:
        throw new Error(`pathPoints does not know the command '${command}' — extend it`)
    }
    points.push({ x, y })
  }

  return points
}

describe('the figure registry', () => {
  it('names only figures that exist, and every figure that does', () => {
    // Both directions. A name with no drawing renders nothing, which reads as a calculator that was
    // never given a figure; a drawing nothing names is a file nobody reaches.
    const dispatcher = sourceOf('CalculatorFigure.vue')
    for (const name of FIGURE_NAMES) {
      expect(dispatcher, `CalculatorFigure.vue has no branch for '${name}'`).toContain(`'${name}'`)
    }
    expect(figureFiles.length, 'a figure file exists for every name').toBe(FIGURE_NAMES.length)
  })

  it('recognises its own names and nothing else', () => {
    for (const name of FIGURE_NAMES) expect(isFigureName(name)).toBe(true)
    expect(isFigureName('nonesuch')).toBe(false)
  })

  it('knows what each box is', () => {
    for (const name of FIGURE_NAMES) {
      const box = FIGURE_BOXES[name]
      expect(insideFigureBox(name, 0, 0), name).toBe(true)
      expect(insideFigureBox(name, box.width, box.height), name).toBe(true)
      expect(insideFigureBox(name, box.width + 1, 0), name).toBe(false)
      expect(insideFigureBox(name, 0, -1), name).toBe(false)
    }
  })

  it('has a file for every name and a name for every file', () => {
    // The pair `figureNameOf` rests on. A file whose name does not spell its registry entry is one
    // every per-file audit below would silently skip.
    expect(figureFiles.map(figureNameOf).sort()).toEqual([...FIGURE_NAMES].sort())
  })
})

describe.each(figureFiles)('%s', (file) => {
  const source = sourceOf(file)
  /**
   * The drawing alone, with the script block and its doc comment left out.
   *
   * <p>The colour audit below has to read this rather than the whole file: a doc comment explaining
   * that a figure names no colour of its own quite reasonably <em>names</em> the things it is
   * forbidding while saying so, and an audit that fired on the prose describing the rule would be
   * unusable.
   */
  const template = source.slice(source.indexOf("<template>"))

  const name = figureNameOf(file) as FigureName
  const box = FIGURE_BOXES[name]

  it('declares the box the registry gives it', () => {
    // Either spelling, and both have to agree with the table: a redrawn figure writes its own
    // design's box out, where one still on the pre-design box binds the shared constant. A figure
    // whose viewBox and whose registered box disagree is one whose every audited coordinate below
    // is checked against the wrong rectangle.
    const declared = /:?viewBox="([^"]+)"/.exec(source)?.[1]
    const expected = figureViewBox(name)
    // A bound one names the constant rather than carrying the string, so it is read as that.
    const resolved = declared === 'LEGACY_VIEWBOX' ? LEGACY_VIEWBOX : declared
    expect(resolved, `declares ${declared}`).toBe(expected)
  })

  it('says what it is, for a reader who cannot see it', () => {
    expect(source).toContain('role="img"')
    const label = /aria-label="([^"]+)"/.exec(source)
    expect(label, 'no aria-label').not.toBeNull()
    expect(label![1].trim().length, 'aria-label is too short to say anything').toBeGreaterThan(30)
    expect(label![1].trim(), 'aria-label is a sentence').toMatch(/[.!?]$/)
  })

  it('names colour only from the table, never a literal of its own', () => {
    // The designs draw their figures in colour and this app has two themes, so the rule is not "no
    // colour" but "no colour of your own": a hex is light-theme-only by construction, where a
    // `var(--kind-*)` carries both. `.manual-figure` still gives the svg `stroke: currentColor`, so
    // structure needs no colour attribute at all.
    expect(template, 'a hex colour').not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(template, 'an rgb() colour').not.toContain('rgb(')
    expect(template, 'a dark-theme class').not.toContain('dark:')
    // `class="label"` appears in the manual's own figures and has never matched a rule anywhere:
    // a figure reaching for it silently gets nothing. Grey figure text is `class="muted"`.
    expect(template, 'class="label" matches no rule anywhere').not.toContain('class="label"')

    for (const match of template.matchAll(/\s(?:fill|stroke)="([^"{]+)"/g)) {
      expect(
        ALLOWED_FIGURE_COLOURS.includes(match[1]),
        `'${match[1]}' is not one of the names in ink.ts`,
      ).toBe(true)
    }
  })

  it('draws a quantity in the colour its own box carries', () => {
    // The per-quantity rule, across the two halves of the feature: the figure's blue arrow and the
    // blue field card under it have to be the same voltage. A figure naming a tone its calculator
    // does not use is one drawing a quantity in somebody else's colour, which is worse than drawing
    // it in none — and nothing but this would say so.
    const allowed = tonesOf(name)
    for (const match of template.matchAll(/var\(--kind-([a-z]+)-chip-(?:fg|bg)\)/g)) {
      expect(allowed.has(match[1]), `'${match[1]}' is not a tone this calculator uses`).toBe(true)
    }
  })

  /**
   * Whether this figure's geometry is computed in `curves.ts` rather than written out.
   *
   * <p>A computed figure binds its attributes (`:d`, `:x`), so there is nothing literal here to
   * walk — and reading a bound attribute as a missing one would score it as zero and fail every
   * figure that has one. Those are checked by walking the numbers `curves.ts` produces, in the
   * block after this one, which is the stronger check anyway: it reads what will be drawn rather
   * than what was typed.</p>
   */
  const computed = /from '\.\/(curves|\w*Figures)'/.test(source)

  /**
   * Every text element's own words, with where it is anchored and how.
   *
   * <p>Why this is separate from the coordinate walk: a text element's <em>width</em> is nowhere in
   * its attributes, so a label anchored a legal two pixels inside the edge can still run a hundred
   * pixels off it. That is not hypothetical — the sine figure's "V peak-to-peak", set to the left
   * of its own arrow, was clipped to "o-peak" on screen while every coordinate in the file was
   * inside the box. Estimating the width from the character count is crude and catches exactly that
   * class of overrun, which is the one that matters.</p>
   */
  const labels = [...template.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)].map((match) => ({
    attrs: match[1],
    text: match[2].trim(),
  }))

  it('keeps its labels inside the box, words and all', () => {
    // Roughly 0.6 em a character in a sans face, at the 12 px the card modifier sets.
    const CHAR_WIDTH = 0.6 * 12

    for (const label of labels) {
      if (label.text === '') continue
      // A bound body is unknowable too, and for the same reason as a bound anchor: what is in
      // the source is `{{ figure.peakLabel }}`, whose length is the mustache's and not the text's,
      // so measuring it fails a figure that prints a reading rather than a word. Those are kept
      // short by their own module, whose test walks what it produces.
      if (label.text.includes('{{')) continue
      const literalX = /\sx="(-?[\d.]+)"/.exec(label.attrs)
      // A bound anchor is unknowable here; the computed figures keep their labels short and centred
      // for that reason, and their anchors are walked in `curves.ts`.
      if (!literalX) continue

      const anchor = Number(literalX[1])
      const width = label.text.length * CHAR_WIDTH
      const how = /text-anchor="(\w+)"/.exec(label.attrs)?.[1] ?? 'start'
      const left = how === 'end' ? anchor - width : how === 'middle' ? anchor - width / 2 : anchor
      const right = left + width

      expect(
        left >= -2 && right <= box.width + 2,
        `"${label.text}" anchored ${how} at x=${anchor} spans ${left.toFixed(0)}..${right.toFixed(0)}, outside 0..${box.width}`,
      ).toBe(true)
    }
  })

  it('stays inside its box, every coordinate of it', () => {
    const points: { x: number; y: number; where: string }[] = []

    for (const match of template.matchAll(/\sd="([^"]+)"/g)) {
      for (const point of pathPoints(match[1])) {
        points.push({ ...point, where: `path d="${match[1].slice(0, 40)}"` })
      }
    }
    for (const match of template.matchAll(/<(circle|rect|text|line)\b([^>]*)>/g)) {
      const attrs = match[2]
      const read = (name: string): number | null => {
        const found = new RegExp(`\\s${name}="(-?[\\d.]+)"`).exec(attrs)
        return found ? Number(found[1]) : null
      }
      const where = `<${match[1]}>`
      // A bound coordinate is absent here, not zero: skip the element rather than scoring it at
      // the origin, which would fail every computed figure for a reason that is not true of it.
      if (match[1] === 'circle') {
        const cx = read('cx')
        const cy = read('cy')
        if (cx === null || cy === null) continue
        const r = read('r') ?? 0
        // The circle's extent, not its centre: a disc half outside the box is half missing.
        points.push({ x: cx - r, y: cy - r, where }, { x: cx + r, y: cy + r, where })
      } else if (match[1] === 'rect') {
        const x = read('x')
        const y = read('y')
        if (x === null || y === null) continue
        points.push(
          { x, y, where },
          { x: x + (read('width') ?? 0), y: y + (read('height') ?? 0), where },
        )
      } else if (match[1] === 'line') {
        const x1 = read('x1')
        const y1 = read('y1')
        const x2 = read('x2')
        const y2 = read('y2')
        if (x1 === null || y1 === null || x2 === null || y2 === null) continue
        points.push({ x: x1, y: y1, where }, { x: x2, y: y2, where })
      } else {
        const x = read('x')
        const y = read('y')
        if (x === null || y === null) continue
        points.push({ x, y, where })
      }
    }

    // A figure that writes its own geometry has to have some; one that computes it is allowed to
    // have almost none here, and is checked against `curves.ts` instead.
    if (!computed) expect(points.length, 'nothing was drawn at all').toBeGreaterThan(4)
    for (const point of points) {
      expect(
        insideFigureBox(name, point.x, point.y),
        `${point.where} reaches (${point.x}, ${point.y}), outside ${box.width}x${box.height}`,
      ).toBe(true)
    }
  })
})

describe('the path walker the audit above rests on', () => {
  it('follows absolute and relative moves alike', () => {
    expect(pathPoints('M10 20h30v10H10')).toEqual([
      { x: 10, y: 20 },
      { x: 40, y: 20 },
      { x: 40, y: 30 },
      { x: 10, y: 30 },
    ])
  })

  it('reads a negative offset written without a space', () => {
    expect(pathPoints('M100 50l13 6-13 6')).toEqual([
      { x: 100, y: 50 },
      { x: 113, y: 56 },
      { x: 100, y: 62 },
    ])
  })

  it('reads a decimal with no leading digit', () => {
    expect(pathPoints('M9 12.5h.01')).toEqual([
      { x: 9, y: 12.5 },
      { x: 9.01, y: 12.5 },
    ])
  })

  it('keeps a quadratic’s control point, which can leave the box on its own', () => {
    expect(pathPoints('M190 60Q200 80 190 100')).toEqual([
      { x: 190, y: 60 },
      { x: 200, y: 80 },
      { x: 190, y: 100 },
    ])
  })

  it('treats a repeated pair after an M as a line, per the path grammar', () => {
    expect(pathPoints('M0 0 10 10')).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ])
  })

  it('keeps a cubic’s two control points', () => {
    expect(pathPoints('M10 10C20 0 30 20 40 10')).toEqual([
      { x: 10, y: 10 },
      { x: 20, y: 0 },
      { x: 30, y: 20 },
      { x: 40, y: 10 },
    ])
  })

  it('reflects a smooth cubic’s first control point, which can leave the box on its own', () => {
    // `s` after `c`: the reflection of (30, 20) about (40, 10) is (50, 0).
    expect(pathPoints('M10 10c10 -10 20 10 30 0s10 10 20 0')).toEqual([
      { x: 10, y: 10 },
      { x: 20, y: 0 },
      { x: 30, y: 20 },
      { x: 40, y: 10 },
      { x: 50, y: 0 },
      { x: 50, y: 20 },
      { x: 60, y: 10 },
    ])
  })

  it('refuses a command it does not know, rather than skipping it', () => {
    expect(() => pathPoints('M0 0A10 10 0 0 1 20 20')).toThrow(/does not know/)
  })
})

describe('the later computed curves', () => {
  it('stays inside the figure box too', () => {
    expect(extraCurvesInsideBox()).toBe(true)
  })

  /**
   * The comb's own arithmetic: two arrivals cancel at every half cycle of the delay and add at every
   * whole one, and how far they cancel is set by how closely they match rather than by the delay.
   */
  it('nulls the comb at every half cycle and peaks it at every whole one', () => {
    for (const cycles of [0.5, 1.5, 2.5, 3.5]) {
      expect(combDb(cycles, COMB_FIGURE_RATIO), `${cycles}`).toBeCloseTo(-13.98, 2)
    }
    for (const cycles of [0, 1, 2, 3]) {
      expect(combDb(cycles, COMB_FIGURE_RATIO), `${cycles}`).toBeCloseTo(5.11, 2)
    }
  })

  it('cancels completely for two equal arrivals, which is why the figure uses a step down', () => {
    expect(combDb(0.5, 1)).toBeLessThan(-100)
  })

  /**
   * The load-bearing claim of the FFT figure: the rectangle drawn across the window really does have
   * the same area as the window's own power response. A Hann window integrates to exactly 1.5 bins,
   * so the figure is true rather than indicative — and if the curve or the constant ever drift apart
   * this is what says so.
   */
  it('draws an equal-area rectangle, because the Hann power really integrates to its ENBW', () => {
    const step = 1 / 400
    let area = 0
    for (let bins = -5; bins <= 5; bins += step) area += hannPower(bins) * step
    expect(area).toBeCloseTo(HANN_ENBW_BINS, 3)
    expect(hannPower(0)).toBeCloseTo(1, 9)
    // The main lobe really does close at two bins either side, which is where the figure shows it.
    expect(hannPower(2)).toBeCloseTo(0, 6)
  })
})
