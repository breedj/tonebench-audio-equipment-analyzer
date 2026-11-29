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
 * <p>An unknown command <b>throws</b> rather than being skipped: a figure drawn with a command this
 * does not know should extend this walker, not quietly stop being checked.</p>
 *
 * <p><b>An arc is sampled, not solved.</b> Its true bounding box is the two endpoints plus whichever
 * of the ellipse’s four axis extrema fall inside the swept range, which is a closed form with a
 * long tail of special cases (a degenerate radius, radii too small for the chord, the large-arc and
 * sweep flags, a rotated ellipse). For an “is this inside its box” audit {@link ARC_SAMPLES} points
 * along it are enough and far harder to get wrong: the worst a sample can miss the true edge by is
 * the chord’s sagitta, `r(1 - cos(π/ARC_SAMPLES))`, which at 64 is 0.12 % of the radius — under a
 * fiftieth of a unit on a 24-unit glyph.</p>
 */

/** How finely an arc is walked. See the note above for what it costs in accuracy. */
const ARC_SAMPLES = 64

/**
 * The points an elliptical arc visits, endpoints included — SVG’s F.6.5 endpoint-to-centre
 * conversion, then {@link ARC_SAMPLES} samples of the sweep.
 */
function arcPoints(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  rotationDeg: number,
  largeArc: boolean,
  sweep: boolean,
  x2: number,
  y2: number,
): { x: number; y: number }[] {
  // A zero radius is a straight line to the endpoint, per the spec.
  if (rxIn === 0 || ryIn === 0) return [{ x: x2, y: y2 }]

  let rx = Math.abs(rxIn)
  let ry = Math.abs(ryIn)
  const phi = (rotationDeg * Math.PI) / 180
  const cosPhi = Math.cos(phi)
  const sinPhi = Math.sin(phi)

  const dx = (x1 - x2) / 2
  const dy = (y1 - y2) / 2
  const xp = cosPhi * dx + sinPhi * dy
  const yp = -sinPhi * dx + cosPhi * dy

  // Radii too small to reach the endpoint are scaled up until they just do.
  const lambda = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry)
  if (lambda > 1) {
    const scale = Math.sqrt(lambda)
    rx *= scale
    ry *= scale
  }

  const numerator = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp
  const denominator = rx * rx * yp * yp + ry * ry * xp * xp
  const factor = (largeArc === sweep ? -1 : 1) * Math.sqrt(Math.max(0, numerator / denominator))
  const cxp = (factor * (rx * yp)) / ry
  const cyp = (factor * -(ry * xp)) / rx
  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2

  const startAngle = Math.atan2((yp - cyp) / ry, (xp - cxp) / rx)
  const endAngle = Math.atan2((-yp - cyp) / ry, (-xp - cxp) / rx)
  let sweepAngle = endAngle - startAngle
  if (!sweep && sweepAngle > 0) sweepAngle -= 2 * Math.PI
  if (sweep && sweepAngle < 0) sweepAngle += 2 * Math.PI

  const points: { x: number; y: number }[] = []
  for (let i = 1; i <= ARC_SAMPLES; i += 1) {
    const theta = startAngle + (sweepAngle * i) / ARC_SAMPLES
    const cosTheta = Math.cos(theta)
    const sinTheta = Math.sin(theta)
    points.push({
      x: cx + rx * cosPhi * cosTheta - ry * sinPhi * sinTheta,
      y: cy + rx * sinPhi * cosTheta + ry * cosPhi * sinTheta,
    })
  }
  // The last sample is the endpoint to within rounding; use the figure that was written.
  points[points.length - 1] = { x: x2, y: y2 }
  return points
}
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
      case 'A':
      case 'a': {
        const relative = command === 'a'
        const rx = next()
        const ry = next()
        const rotation = next()
        const largeArc = next() !== 0
        const sweep = next() !== 0
        const endX = (relative ? x : 0) + next()
        const endY = (relative ? y : 0) + next()
        for (const point of arcPoints(x, y, rx, ry, rotation, largeArc, sweep, endX, endY)) {
          points.push(point)
        }
        x = endX
        y = endY
        // The sweep's own points are already pushed, and the one at the foot of the loop would
        // repeat the endpoint. Continue rather than break.
        continue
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
