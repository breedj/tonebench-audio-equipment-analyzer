import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  FILTER_KINDS,
  FILTER_KIND_GROUPS,
  chainBreadcrumb,
  blockPillLabel,
  chainSummary,
  defaultBlock,
  type FilterBlockState,
  type FilterKind,
} from './chain'
import type { FilterWire } from './graph'

/**
 * The palette's hues and groups, against the published design
 * (`docs/design/Filter designer/`), and the footer's signal path.
 *
 * Each kind is drawn in one hue everywhere it appears — its palette tile, its card header and
 * number badge, the ring while it is selected, its dashed curve on the response chart and its pill
 * in the footer — so a kind whose tone drifted would come apart in five places at once, and in
 * none of them loudly.
 */
const RATE = 192_000

describe('the design’s kind hues', () => {
  /** The design's own stroke per tile, read out of its artboard on 2026-11-25. */
  const DESIGN: Record<FilterKind, string> = {
    lowpass: '#2563eb',
    highpass: '#2563eb',
    peaking: '#0d9488',
    notch: '#db2777',
    graphiceq: '#7c3aed',
    response: '#d97706',
    convolution: '#d97706',
    gain: '#64748b',
    delay: '#64748b',
  }

  /** This app's light-theme `--kind-*-chip-fg`, which is what those map onto. */
  const APP: Record<string, string> = {
    blue: '#1d4ed8',
    teal: '#0f766e',
    pink: '#be185d',
    violet: '#6d28d9',
    amber: '#b45309',
    slate: '#334155',
  }

  it('gives every kind a tone and a group', () => {
    for (const spec of FILTER_KINDS) {
      expect(APP[spec.tone], `${spec.kind} has an unknown tone ${spec.tone}`).toBeDefined()
      expect(FILTER_KIND_GROUPS).toContain(spec.group)
    }
    expect(FILTER_KINDS).toHaveLength(9)
  })

  it('agrees with the design about which kinds share a hue', () => {
    // Not the literal colours -- the design has one value per kind and this app has two themes, so
    // what has to match is the PARTITION: which kinds are drawn alike.
    const designGroups = new Map<string, FilterKind[]>()
    const appGroups = new Map<string, FilterKind[]>()
    for (const spec of FILTER_KINDS) {
      designGroups.set(DESIGN[spec.kind], [...(designGroups.get(DESIGN[spec.kind]) ?? []), spec.kind])
      appGroups.set(spec.tone, [...(appGroups.get(spec.tone) ?? []), spec.kind])
    }
    expect([...appGroups.values()].sort()).toEqual([...designGroups.values()].sort())
  })

  it('uses the variables rather than the design’s literals, so both themes work', () => {
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8')
    for (const [tone, light] of Object.entries(APP)) {
      expect(css, `--kind-${tone}-chip-fg is not defined`).toContain(`--kind-${tone}-chip-fg: ${light}`)
      // And a dark value for the same name, or the tone is one theme only.
      expect(css.split(`--kind-${tone}-chip-fg`).length).toBeGreaterThan(2)
    }
  })

  it('groups the palette the way the design does, in its order', () => {
    expect([...FILTER_KIND_GROUPS]).toEqual(['Filters', 'Shaping', 'Utility'])

    const inGroup = (group: string) => FILTER_KINDS.filter((k) => k.group === group).map((k) => k.kind)
    expect(inGroup('Filters')).toEqual(['lowpass', 'highpass', 'peaking', 'notch'])
    expect(inGroup('Shaping')).toEqual(['graphiceq', 'response', 'convolution'])
    expect(inGroup('Utility')).toEqual(['gain', 'delay'])
  })

  it('leaves no kind out of the palette', () => {
    const grouped = FILTER_KIND_GROUPS.flatMap((g) => FILTER_KINDS.filter((k) => k.group === g))
    expect(grouped).toHaveLength(FILTER_KINDS.length)
  })
})

describe('the footer’s signal path', () => {
  function block(id: number, kind: FilterKind, over: Partial<FilterBlockState> = {}): FilterBlockState {
    return { ...defaultBlock(kind, id, RATE), ...over }
  }

  /** A plain cascade: source → 1 → 2 → sink. */
  function cascade(ids: number[]): FilterWire[] {
    const wires: FilterWire[] = [{ from: -1, to: ids[0]! }]
    for (let i = 1; i < ids.length; i++) wires.push({ from: ids[i - 1]!, to: ids[i]! })
    wires.push({ from: ids[ids.length - 1]!, to: -1 })
    return wires
  }

  it('runs from the source to the sink, in signal order', () => {
    const blocks = [block(1, 'graphiceq'), block(2, 'peaking')]
    const crumbs = chainBreadcrumb(blocks, cascade([1, 2]), 'Generator L', 'DAC')

    expect(crumbs?.map((c) => c.label)).toEqual([
      'Generator L',
      'Graphic EQ · 10 bands',
      expect.stringContaining('Peaking'),
      'DAC',
    ])
    // The two ends are not blocks and carry no hue.
    expect(crumbs?.[0]!.tone).toBeNull()
    expect(crumbs?.[crumbs.length - 1]!.tone).toBeNull()
    expect(crumbs?.[1]!.tone).toBe('violet')
    expect(crumbs?.[2]!.tone).toBe('teal')
  })

  it('is null where the patch is not a single path, rather than asserting an order it has not', () => {
    // A split: source feeds both, both feed the sink. There is no "first then second".
    const blocks = [block(1, 'peaking'), block(2, 'notch')]
    const wires: FilterWire[] = [
      { from: -1, to: 1 },
      { from: -1, to: 2 },
      { from: 1, to: -1 },
      { from: 2, to: -1 },
    ]
    expect(chainBreadcrumb(blocks, wires, 'Generator L', 'DAC')).toBeNull()

    // And the summary agrees, which is the point of sharing `singlePathOrder`.
    expect(chainSummary(blocks, false, wires)).toMatch(/2 blocks/)
  })

  it('leaves a bypassed block out, since the row is what the signal goes through', () => {
    const blocks = [block(1, 'peaking', { bypassed: true }), block(2, 'notch')]
    const crumbs = chainBreadcrumb(blocks, cascade([1, 2]), 'ADC in', 'Analysis')

    expect(crumbs).toHaveLength(3)
    expect(crumbs?.map((c) => c.label)).not.toContain(expect.stringContaining('Peaking'))
  })

  it('is just the two ends for an empty patch', () => {
    expect(chainBreadcrumb([], [{ from: -1, to: -1 }], 'Generator L', 'DAC')?.map((c) => c.label)).toEqual([
      'Generator L',
      'DAC',
    ])
  })
})

describe('a pill’s label', () => {
  it('joins a counted kind with a middle dot rather than a bracket', () => {
    expect(blockPillLabel(defaultBlock('graphiceq', 1, RATE))).toMatch(/Graphic EQ · \d+ bands/)
    expect(blockPillLabel(defaultBlock('response', 1, RATE))).toMatch(/Response · \d+ taps/)
    expect(blockPillLabel(defaultBlock('graphiceq', 1, RATE))).not.toContain('(')
  })

  it('carries both the corner and the gain where a kind has both', () => {
    // Peaking 1.00 kHz and Peaking 1.00 kHz +6 dB are the two things a reader is comparing.
    const peaking = { ...defaultBlock('peaking', 1, RATE), frequencyHz: 1000, gainDb: 6 }
    const label = blockPillLabel(peaking)
    expect(label).toContain('Peaking')
    expect(label).toContain('1.00 kHz')
    expect(label).toContain('6')
  })

  it('names a kind with no corner by what it has instead', () => {
    expect(blockPillLabel(defaultBlock('lowpass', 1, RATE))).not.toMatch(/dB/)
    expect(blockPillLabel({ ...defaultBlock('delay', 1, RATE), delaySeconds: 0.001 })).toContain('Delay')
  })
})
