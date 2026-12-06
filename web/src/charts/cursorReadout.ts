/**
 * The cursor readout the Bode, Nyquist and Nichols charts share (design of 2026-12-06): one row per
 * curve with its values side by side, shown either as a card floating beside the cursor or in a
 * fixed column docked to the right of the plot. Neither takes height from the chart — the reason the
 * design exists, the old readout being a wrapping line above the plot that moved it on every hover.
 *
 * <p>Pure, so it can be tested: vitest runs in node here and nothing in a `.vue` is reachable.</p>
 */

/** Where the readout is drawn. A viewer preference, the same on every chart that has one. */
export type ReadoutMode = 'Floating' | 'Docked'

/** One cell of a readout row. `tone` picks the colour the design gives that kind of figure. */
export interface ReadoutCell {
  text: string
  tone?: 'value' | 'phase' | 'muted'
}

/** One curve's row: its swatch, its name, and a cell per column. */
export interface ReadoutRow {
  key: string
  name: string
  /** The full name, for the tooltip, where `name` has had the shared prefix taken off. */
  title?: string
  color: string
  /** A dashed swatch — the fitted model — rather than a solid bar. */
  dashed?: boolean
  /** A rule above the row, which the design puts between the measured curves and the model. */
  separated?: boolean
  cells: ReadoutCell[]
}

/** A column heading, and the tooltip that says what the figure is. */
export interface ReadoutColumn {
  key: string
  label: string
  title?: string
}

/** Characters a name is split on when its shared start is taken off. */
const SEPARATORS = new Set([' ', '·', '-', '–', '—', '_', ',', ':', '/', '|', '(', ')', '[', ']', '\t'])

/**
 * The start every name shares, cut back to a word boundary, for the header's "Traces:" line —
 * "TSSE2026 KISS V15 · V(out) tap=6" and "… tap=5" share "TSSE2026 KISS V15 · V(out)", and the
 * chips and rows then read "tap=6", "tap=5".
 *
 * <p>Empty unless it is worth taking: fewer than two names, a prefix that would leave any name
 * empty, or one too short to be a name of its own (a shared "R" off "Run 1" and "Run 2" says
 * nothing). Cut back to a separator so a shared "tap=" never splits "tap=6" into "6".</p>
 */
export function commonNamePrefix(names: readonly string[]): string {
  if (names.length < 2) return ''
  let end = names[0].length
  for (const name of names) {
    let i = 0
    while (i < end && i < name.length && name[i] === names[0][i]) i++
    end = i
  }
  if (end === 0) return ''

  // Back to the last separator inside the shared run, unless the shared run already ends on a
  // boundary in every name (the next character of each is a separator, or the name ends there).
  const atBoundary = names.every((n) => end >= n.length || SEPARATORS.has(n[end]) || SEPARATORS.has(n[end - 1]))
  if (!atBoundary) {
    let cut = end
    while (cut > 0 && !SEPARATORS.has(names[0][cut - 1])) cut--
    end = cut
  }

  const prefix = trimSeparators(names[0].slice(0, end))
  if (prefix.length < 3) return ''
  if (names.some((n) => stripNamePrefix(n, prefix) === '')) return ''
  return prefix
}

/** A name with the shared start taken off, and the separators that joined it trimmed. */
export function stripNamePrefix(name: string, prefix: string): string {
  if (!prefix || !name.startsWith(prefix)) return name
  return trimSeparators(name.slice(prefix.length))
}

function trimSeparators(text: string): string {
  let a = 0
  let b = text.length
  // Leading and trailing spaces and joining punctuation, but not a bracket that closes a name like
  // "V(out)": a trailing ")" is part of the name, a trailing " ·" is not.
  const joiner = (c: string) => c === ' ' || c === '·' || c === '-' || c === '–' || c === '—' || c === '_' || c === ',' || c === ':' || c === '/' || c === '|' || c === '\t'
  while (a < b && joiner(text[a])) a++
  while (b > a && joiner(text[b - 1])) b--
  return text.slice(a, b)
}

/** The card's box and the side of the cursor it went to. */
export interface CardPlacement {
  left: number
  top: number
  /** True when the card sits left of the cursor — the right edge had no room for it. */
  flipped: boolean
}

/**
 * Where the floating card goes: beside the cursor, on its right unless the card would run past the
 * plot's right edge, in which case on its left — "flips to the left of the line near the right
 * edge". Vertically centred on `anchorY` and clamped inside the plot, so it never hangs off the
 * bottom of the chart or under its header.
 *
 * <p>All in the plot box's own CSS pixels. `gap` keeps the card off the line, so a pointer moving
 * along the line is never over the card (which would take the hover away from the chart).</p>
 */
export function floatingCardPlacement(options: {
  anchorX: number
  anchorY: number
  cardWidth: number
  cardHeight: number
  boxLeft: number
  boxRight: number
  boxTop: number
  boxBottom: number
  gap?: number
}): CardPlacement {
  const gap = options.gap ?? 16
  const { anchorX, anchorY, cardWidth, cardHeight, boxLeft, boxRight, boxTop, boxBottom } = options

  const right = anchorX + gap
  const left = anchorX - gap - cardWidth
  const flipped = right + cardWidth > boxRight && left >= boxLeft
  let x = flipped ? left : right
  // Neither side fits (a card wider than half the plot): keep it inside, over the line if need be.
  x = Math.max(boxLeft, Math.min(x, boxRight - cardWidth))

  let y = anchorY - cardHeight / 2
  y = Math.min(y, boxBottom - cardHeight)
  y = Math.max(y, boxTop)

  return { left: x, top: y, flipped }
}

/** A figure with a real minus sign, the way every number in the readouts is printed. */
export function signedReading(value: number | null | undefined, digits: number, unit = ''): string {
  if (value == null || !Number.isFinite(value)) return '—'
  const text = (value + 0).toFixed(digits).replace(/^-(0(?:\.0+)?)$/, '$1')
  const signed = text.startsWith('-') ? `−${text.slice(1)}` : text
  if (unit === '') return signed
  return unit === '°' ? `${signed}°` : `${signed} ${unit}`
}
