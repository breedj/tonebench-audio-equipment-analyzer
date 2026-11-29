/**
 * Every colour a calculator figure may use, by name — and nothing else may appear in one.
 *
 * <p>The 2026-11-29 designs draw their figures in colour, and the colours are not decoration: a
 * quantity is drawn in <b>its own hue</b>, the same hue its field card's symbol badge and its
 * answer's dot carry, so the blue arrow in the figure and the blue box below it are the same
 * voltage without a line of text saying so. That is the chrome phase's per-quantity rule one layer
 * along, and it is the whole reason the figures are worth colouring at all.</p>
 *
 * <p><b>A name resolves to a CSS variable, never to the literal hex the design carries</b>, and
 * that is what gives the dark theme for free rather than by hand. The designs are light-only — a
 * white source body, slate-700 wires, a violet-50 plaque — and every one of those is unreadable on
 * `--surface-plot` dark. The hexes they use for a quantity's <em>text</em> are, to the digit, this
 * app's own light `--kind-&lt;tone&gt;-chip-fg` values (`#1d4ed8` blue, `#c2410c` orange, `#15803d`
 * green, `#6d28d9` violet, `#b45309` amber, `#334155` slate), which the chrome phase established;
 * so naming the variable reproduces the design exactly in the light theme and answers correctly in
 * the dark one, where those same variables are the bright 400-level inks.</p>
 *
 * <p><b>One value per tone, used for both stroke and text.</b> The designs brighten a stroke one
 * step over its label — `#2563eb` against `#1d4ed8`, `#ea580c` against `#c2410c` — which is a
 * reasonable thing to do on white and is dropped here deliberately. The 700-level ink is the
 * <em>darker</em> of the two, so a light figure's curves gain contrast rather than losing it; and in
 * the dark theme the chip ink is already a bright 400, where a second brighter value does not
 * exist. What it buys is that a quantity is exactly one colour everywhere it appears, which is
 * easier to rely on than a two-step family.</p>
 *
 * <p><b>A tinted plaque is the tone's own tint and carries no border</b>, where the designs outline
 * one in a 100-level hairline. The tint alone separates it from the figure's ground in both themes;
 * a bright hairline round a 24-alpha fill is what that outline would become in the dark theme.</p>
 *
 * <p>Structure — wires, axes, boxes, the shapes a figure is built from — is `currentColor` and
 * needs no attribute at all, the figure CSS already setting it; secondary labels take `muted` and
 * faint rules `grid`, both themed in `style.css`. So the only colour a figure ever spells is a
 * quantity's, and `figureBox.test.ts` enforces exactly that: no `#`-hex, no `rgb(`, and every
 * `fill=`/`stroke=` value one of the names below.</p>
 */

/** The eleven tones a quantity may carry, as `style.css` defines them in both themes. */
export const FIGURE_TONES = Object.freeze([
  'blue',
  'violet',
  'pink',
  'orange',
  'cyan',
  'red',
  'indigo',
  'teal',
  'amber',
  'green',
  'slate',
] as const)

export type FigureTone = (typeof FIGURE_TONES)[number]

/**
 * The tones that do not stand for a quantity, and so may appear in any figure.
 *
 * <p><b>`slate`</b> is structure — a wire, an axis, a box — where `currentColor` is not available
 * because the thing being drawn is a fill. <b>`red` and `green`</b> are a judgement rather than a
 * quantity: below unity against above it, over the rated maximum against inside it, a loss against
 * a gain. They are the only two colours a reader reads that way without being told, which is why
 * they are the only two allowed out of their calculator's own set — everything else a figure draws
 * is a quantity, and a quantity's colour is its card's.</p>
 */
export const SEMANTIC_TONES: readonly FigureTone[] = Object.freeze(['slate', 'red', 'green'])

/** A quantity's ink: its curve, its arrow and its own label. */
export function toneInk(tone: FigureTone): string {
  return `var(--kind-${tone}-chip-fg)`
}

/** A quantity's tint: the plaque a reading sits on, and the fill of the thing it measures. */
export function toneTint(tone: FigureTone): string {
  return `var(--kind-${tone}-chip-bg)`
}

/**
 * The colours that are not a quantity's.
 *
 * <p>`ground` is the figure's own ground rather than white, so a shape that has to hide what is
 * behind it — a source body over the wire it sits on — does so in either theme.</p>
 */
export const FIGURE_INK = Object.freeze({
  structure: 'currentColor',
  ground: 'var(--surface-plot)',
  none: 'none',
})

/**
 * Every value a figure's `fill` or `stroke` attribute is allowed to carry.
 *
 * <p>The audit's own list, exported so it is the same list the helpers above produce rather than a
 * second copy written in the test.</p>
 */
export const ALLOWED_FIGURE_COLOURS: readonly string[] = Object.freeze([
  ...Object.values(FIGURE_INK),
  ...FIGURE_TONES.map(toneInk),
  ...FIGURE_TONES.map(toneTint),
])

export function isAllowedFigureColour(value: string): boolean {
  return ALLOWED_FIGURE_COLOURS.includes(value)
}

/** The tone a `var(--kind-<tone>-chip-*)` reference names, or null for anything else. */
export function toneOfColour(value: string): FigureTone | null {
  const match = /^var\(--kind-([a-z]+)-chip-(?:fg|bg)\)$/.exec(value)
  if (!match) return null
  const tone = match[1] as FigureTone
  return FIGURE_TONES.includes(tone) ? tone : null
}
