/**
 * The small wiring pictures the connection picker is made of (Joost's design of 2026-12-17,
 * `docs/design/Connection · picker dialog with wiring pictures`).
 *
 * <p>A pictogram, not a diagram: the analyzer is the block on the left with its three jacks (the
 * generator's out and the two inputs), the device is whatever is drawn between, and the wires are
 * the colours the run list and the manual already use for them -- orange from the generator, blue
 * into the left input, red into the right, dashed red for the reference loop. The full-size
 * figures (`scenes/`) are what a wiring prompt shows; these exist so twelve choices can be told
 * apart at a glance, which twelve names cannot.</p>
 *
 * <p>Drawn on a 64 × 42 grid as <em>data</em> -- a list of SVG elements -- for this project's usual
 * reason: nothing in a `.vue` is testable here, and what breaks silently is a setup with no
 * picture, which renders as an empty card.</p>
 *
 * <p>The colours are literal and the same in both themes: the picture sits on a white plate, as a
 * diagram on paper does, so a wire is the same colour whichever way the page is lit. The one
 * colour that varies is the <b>tint</b> -- the fill of the device block -- which is the section's
 * own light tone, passed in.</p>
 */
import type { WiringSetupId } from './setups'

/** One SVG element of a picture. `text` is the content of a `<text>`. */
export interface ThumbShape {
  tag: 'path' | 'rect' | 'circle' | 'text'
  attrs: Record<string, string | number>
  text?: string
}

export const THUMB_VIEWBOX = '0 0 64 42'

const INK = '#334155'
const OUT = '#ea580c'
const LEFT = '#2563eb'
const RIGHT = '#dc2626'
const PLATE = '#f1f5f9'
const NOT_USED = '#cbd5e1'

/** A wire: a coloured, round-capped line, dashed where it is the reference or an unknown. */
function wire(d: string, stroke: string, dashed = false): ThumbShape {
  return {
    tag: 'path',
    attrs: {
      d,
      stroke,
      'stroke-width': 1.8,
      fill: 'none',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      ...(dashed ? { 'stroke-dasharray': '2.5 2.5' } : {}),
    },
  }
}

/** A line of the device's own, in ink rather than a wire colour. */
const lead = (d: string): ThumbShape => wire(d, INK)

/** A thin ink line: a ground symbol, a turntable's arm. */
function thin(d: string, width = 1.2): ThumbShape {
  return { tag: 'path', attrs: { d, stroke: INK, 'stroke-width': width, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } }
}

function triangle(d: string, fill: string): ThumbShape {
  return { tag: 'path', attrs: { d, fill, stroke: INK, 'stroke-width': 1.4, 'stroke-linejoin': 'round' } }
}

function box(x: number, y: number, width: number, height: number, rx: number, fill: string, dashed = false, strokeWidth = 1.4): ThumbShape {
  return {
    tag: 'rect',
    attrs: { x, y, width, height, rx, fill, stroke: INK, 'stroke-width': strokeWidth, ...(dashed ? { 'stroke-dasharray': '3 2' } : {}) },
  }
}

function dot(cx: number, cy: number, r: number, fill: string, stroke?: string, strokeWidth = 1.2): ThumbShape {
  return { tag: 'circle', attrs: { cx, cy, r, fill, ...(stroke ? { stroke, 'stroke-width': strokeWidth } : {}) } }
}

/** A load resistor with the ground under it. */
function load(x: number, y: number, width: number, height: number, ground: string): ThumbShape[] {
  return [box(x, y, width, height, 1, '#ffffff'), thin(ground)]
}

/** The analyzer: the block on the left with its three jacks. `outColor` greys the output out. */
function analyzer(outColor = OUT): ThumbShape[] {
  return [
    box(1, 2, 12, 36, 2.5, PLATE, false, 1.3),
    dot(13, 8, 2, outColor),
    dot(13, 26, 2, LEFT),
    dot(13, 34, 2, RIGHT),
  ]
}

const SPARKLE = 'M47 30 l1.4 3.4 3.4 1.4 -3.4 1.4 -1.4 3.4 -1.4 -3.4 -3.4 -1.4 3.4 -1.4z'

/** The "Automatic" picture: a line-level DUT with a spark on it, and a neutral block. */
export const AUTO_TINT = '#e2e8f0'

/** The reference loop, dashed red, from the generator side round into the right input. */
const reference = (d = 'M18 8 V34 H13'): ThumbShape => wire(d, RIGHT, true)

/**
 * The picture for a setup, or for `'auto'`. `tint` fills the device block.
 *
 * <p>An exhaustive switch with no `default:`, so a thirteenth setup is a compile error here rather
 * than a card with nothing on it.</p>
 */
export function thumbShapes(id: WiringSetupId | 'auto', tint: string): ThumbShape[] {
  switch (id) {
    case 'auto':
      return [
        ...analyzer(),
        wire('M13 8 H24', OUT),
        triangle('M24 2 L24 14 L32.4 8Z', tint),
        wire('M32.4 8 H56 V26 H13', LEFT),
        { tag: 'path', attrs: { d: SPARKLE, fill: '#f59e0b' } },
      ]
    case 'line-level':
      return [
        ...analyzer(),
        wire('M13 8 H24', OUT),
        triangle('M24 2 L24 14 L32.4 8Z', tint),
        wire('M32.4 8 H56 V26 H13', LEFT),
      ]
    case 'line-level-ref':
      return [
        ...analyzer(),
        wire('M13 8 H24', OUT),
        triangle('M24 2 L24 14 L32.4 8Z', tint),
        wire('M32.4 8 H56 V26 H13', LEFT),
        reference(),
      ]
    case 'power-amp':
    case 'power-amp-ref':
      return [
        ...analyzer(),
        wire('M13 8 H24', OUT),
        triangle('M24 2 L24 14 L32.4 8Z', tint),
        lead('M32.4 8 H56 V14'),
        ...load(53, 14, 6, 10, 'M56 27 V30 M52 30 H60 M53.5 32 H58.5 M55 34 H57'),
        wire('M44 8 V26 H13', LEFT),
        ...(id === 'power-amp-ref' ? [reference()] : []),
      ]
    case 'microphone':
      // The amplifier drives a loudspeaker; a microphone in front of it returns to the left input;
      // the generator is teed into the right as the reference.
      return [
        ...analyzer(),
        wire('M13 8 H24', OUT),
        triangle('M24 2 L24 14 L32.4 8Z', tint),
        lead('M32.4 8 H50'),
        box(50, 4, 4, 8, 0.5, '#ffffff'),
        triangle('M54 4 L60 0.5 L60 15.5 L54 12Z', tint),
        thin('M57 19 L57 22', 1.2),
        dot(57, 25, 3, '#ffffff', INK),
        wire('M54 26 H13', LEFT),
        reference(),
      ]
    case 'stereo':
      return [
        ...analyzer(),
        wire('M13 8 H22 M17 8 V19 H22', OUT),
        triangle('M22 3 L22 13 L29.0 8Z', tint),
        triangle('M22 14 L22 24 L29.0 19Z', tint),
        lead('M29 8 H58 V11'),
        ...load(55, 11, 6, 8, 'M58 21 V24 M54 24 H62 M55.5 26 H60.5 M57 28 H59'),
        lead('M29 19 H50 V22'),
        ...load(47, 22, 6, 8, 'M50 32 V35 M46 35 H54 M47.5 37 H52.5 M49 39 H51'),
        wire('M38 8 V26 H13', LEFT),
        wire('M44 19 V34 H13', RIGHT),
      ]
    case 'output-impedance':
      return [
        ...analyzer(),
        wire('M13 8 H22', OUT),
        triangle('M22 2 L22 14 L30.4 8Z', tint),
        lead('M30.4 8 H58 V12'),
        box(45, 12, 6, 9, 1, '#ffffff'),
        lead('M48 8 V12'),
        thin('M48 24 V27 M44 27 H52 M45.5 29 H50.5 M47 31 H49'),
        thin('M58 12 L61 15', 1.8),
        ...load(55, 17, 6, 9, 'M58 29 V32 M54 32 H62 M55.5 34 H60.5 M57 36 H59'),
        wire('M40 8 V26 H13', LEFT),
        reference('M17 8 V34 H13'),
      ]
    case 'impedance-fixture':
      return [
        ...analyzer(),
        wire('M13 8 H24', OUT),
        box(24, 5, 12, 6, 1, '#ffffff'),
        lead('M36 8 H52 V12'),
        box(47, 12, 10, 12, 2, tint),
        {
          tag: 'text',
          attrs: { x: 52, y: 21, 'text-anchor': 'middle', 'font-size': 7, 'font-weight': 700, fill: INK, 'font-family': 'IBM Plex Sans, sans-serif' },
          text: 'Z',
        },
        thin('M52 27 V30 M48 30 H56 M49.5 32 H54.5 M51 34 H53'),
        lead('M52 24 V27'),
        wire('M19 8 V26 H13', LEFT),
        wire('M42 8 V34 H13', RIGHT),
      ]
    case 'cmrr':
      return [
        ...analyzer(),
        wire('M13 8 H18 V5 H26 M18 8 V13 H26', OUT),
        box(26, 1, 16, 16, 3, tint),
        {
          tag: 'text',
          attrs: { x: 29.5, y: 8, 'font-size': 6.5, 'font-weight': 700, fill: INK, 'font-family': 'IBM Plex Mono, monospace' },
          text: '+',
        },
        {
          tag: 'text',
          attrs: { x: 29.5, y: 15.5, 'font-size': 6.5, 'font-weight': 700, fill: INK, 'font-family': 'IBM Plex Mono, monospace' },
          text: '−',
        },
        wire('M42 9 H56 V26 H13', LEFT),
      ]
    case 'loopback':
      return [...analyzer(), wire('M13 8 H44', OUT), wire('M44 8 V26 H13', LEFT), wire('M44 26 V34 H13', RIGHT)]
    case 'turntable':
      return [
        ...analyzer(NOT_USED),
        dot(27, 11, 9, tint, INK, 1.3),
        dot(27, 11, 3, '#ffffff', INK, 1),
        dot(27, 11, 0.9, INK),
        thin('M38 3 L34 13', 1.6),
        thin('M38 3 V11 H42'),
        triangle('M42 6 L42 16 L49.0 11Z', '#ffffff'),
        wire('M49 11 H58 V26 H13', LEFT),
      ]
    case 'tape-deck':
      return [
        ...analyzer(NOT_USED),
        box(20, 1, 30, 20, 3, tint, false, 1.3),
        dot(28, 9, 4.5, '#ffffff', INK),
        dot(42, 9, 4.5, '#ffffff', INK),
        thin('M26 17 H44'),
        wire('M50 11 H58 V26 H13', LEFT),
      ]
    case 'custom':
      return [
        ...analyzer(),
        wire('M13 8 H24', OUT, true),
        box(24, 2, 22, 14, 3, '#ffffff', true, 1.3),
        {
          tag: 'text',
          attrs: { x: 35, y: 12.5, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 700, fill: INK, 'font-family': 'IBM Plex Sans, sans-serif' },
          text: '?',
        },
        wire('M46 9 H56 V26 H13', LEFT, true),
      ]
  }
}
