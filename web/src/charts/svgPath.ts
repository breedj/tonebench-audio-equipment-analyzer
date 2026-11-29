/**
 * Where an SVG path goes, as points.
 *
 * <p>A module rather than a helper inside one test because two audits rest on it now: the
 * calculators' figures, whose boxes are hundreds of units across, and the filter strip's three
 * stage glyphs, which are 24. A second copy of a 130-line walker is a second walker, and the one
 * that is not being read is the one that goes wrong.</p>
 */

/**
 * Every point a path visits, including its control points.
 *
 * <p>A real walk rather than "every number in the `d` is inside the box", because the two are not
 * the same thing: a relative `h300` is an offset and not a coordinate, so the naive check would pass
 * `M-100 0h600` (which leaves the box) and fail a legitimate long relative move. Control points are
 * included on purpose — a quadratic's control point can sit outside the box without either end
 * doing so, and the curve it pulls still would.
 *
 * <p>An unknown command <b>throws</b> rather than being skipped: a figure drawn with an arc or a
 * cubic should extend this walker, not quietly stop being checked.
 */
export function pathPoints(d: string): { x: number; y: number }[] {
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
