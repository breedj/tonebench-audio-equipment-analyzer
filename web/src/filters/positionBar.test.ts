import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathPoints } from '../charts/svgPath'
import {
  CHANNEL_INK,
  channelLetter,
  FILTER_POSITION_GROUPS,
  FILTER_POSITIONS,
  positionBreadcrumb,
  positionsInGroup,
  positionToneColor,
  positionToneTint,
} from './chain'

const BAR = readFileSync(resolve(__dirname, '../components/FilterPositionBar.vue'), 'utf8')

describe('the position strip', () => {
  it('is the six positions as three stages by two channels, with nothing left over', () => {
    const covered = FILTER_POSITION_GROUPS.flatMap((g) => positionsInGroup(g.group))
    expect(covered).toHaveLength(FILTER_POSITIONS.length)
    expect(new Set(covered.map((s) => s.position))).toEqual(
      new Set(FILTER_POSITIONS.map((s) => s.position)),
    )
  })

  it('gives every group both channels, once each', () => {
    for (const group of FILTER_POSITION_GROUPS) {
      const channels = positionsInGroup(group.group).map((s) => s.channel)
      expect(channels, group.group).toEqual(['left', 'right'])
    }
  })

  it('puts the three groups in signal order, which is what the arrows say', () => {
    // The strip draws an arrow between each pair, so it is only true in this order: the stimulus is
    // composed, the insert sits between the converters, and what comes back is analysed.
    expect(FILTER_POSITION_GROUPS.map((g) => g.group)).toEqual([
      'generator',
      'passthrough',
      'analysis',
    ])
  })

  it('keeps each spec’s own label agreeing with its two axes', () => {
    // The label is what the breadcrumb and the rail print; the axes are what the strip draws. A
    // spec where they disagree would make one screen say Generator L and another say Analysis R.
    for (const spec of FILTER_POSITIONS) {
      const group = FILTER_POSITION_GROUPS.find((g) => g.group === spec.group)!
      expect(spec.label).toBe(`${group.label} ${channelLetter(spec.channel)}`)
      expect(spec.position.toLowerCase()).toContain(spec.group)
      expect(spec.position.toLowerCase()).toContain(spec.channel)
    }
  })

  it('uses the chart’s own channel inks, not the design’s red', () => {
    // The published strip draws R in red; this app's right input is orange wherever it is drawn,
    // and a fifth spelling of "right" on the one screen that is about signal paths would be the
    // odd one out.
    expect(CHANNEL_INK.left).toBe('#3b82f6')
    expect(CHANNEL_INK.right).toBe('#f97316')
    expect(BAR).toContain('CHANNEL_INK[spec.channel]')
    expect(BAR).not.toMatch(/#dc2626/)
  })

  it('draws the dot from what is composed, selected or not', () => {
    // The whole point of it: a patch on the channel you are NOT looking at is the one worth
    // knowing about, and switching to find out is a gesture nobody makes on a position they
    // believe is empty. So the dot must not be conditional on selection.
    expect(BAR).toContain('props.filled.has(spec.position)')
    expect(BAR).not.toMatch(/filled\.has\([^)]*\)\s*&&\s*position/)
  })

  it('keeps the dot’s place when there is no dot, so a patch cannot shift the row', () => {
    // Drawn as a colour rather than a `v-if`: the strip is one row of six and the dot appears the
    // moment a block is added, so a span that came and went would move the button it is in while
    // the pointer is over it.
    expect(BAR).toContain("'transparent'")
    expect(BAR).not.toContain('v-if="props.filled.has(spec.position)"')
  })

  it('is one radiogroup over all six, which is what the choice is', () => {
    // One strip rather than a control per stage (the published design's "B · One strip"): the
    // chevrons are then items laid out inside it rather than something drawn between two separate
    // controls, which is what stopped them colliding with the blocks either side.
    // The group's own loop runs INSIDE it, which is the half a count cannot see: one
    // `role="radiogroup"` written inside a `v-for` renders three of them.
    expect(BAR.match(/role="radiogroup"/g)).toHaveLength(1)
    expect(BAR.indexOf('role="radiogroup"')).toBeLessThan(BAR.indexOf('v-for="(group, index) in shownGroups"'))
    expect(BAR).toContain('role="radio"')
    expect(BAR).toContain(':aria-checked="position === spec.position"')
  })

  it('names each button in full, the words having gone off it', () => {
    // A button is its channel badge now, so the letter is the whole of the visible name -- which
    // only works if the tooltip and the accessible name spell it. The two words must be gone from
    // the strip itself, or the row is as wide as it was and the chevrons are cramped again.
    expect(BAR).toContain(':aria-label="`${group.label} ${spec.channel} channel')
    // The dot is aria-hidden, so the name has to say what it says -- a screen reader otherwise
    // never hears that a position it is not on holds a patch, which is the dot's whole point.
    expect(BAR).toContain("props.filled.has(spec.position) ? ', has a patch' : ''")
    expect(BAR).toMatch(/:title="`\$\{group\.label\} · \$\{spec\.channel === 'left' \? 'Left' : 'Right'\}/)
    expect(BAR).not.toMatch(/>\s*\{\{[^}]*'Left'[^}]*\}\}/)
  })
})

describe('a stage’s own hue and glyph', () => {
  it('gives every stage both, and no two the same', () => {
    // With the row down to one strip a stage has to be found at a glance rather than read, so the
    // figure and the ink are what carry its name. Held on the group table rather than in the
    // component so a fourth stage cannot be added without them.
    const tones = FILTER_POSITION_GROUPS.map((g) => g.tone)
    const figures = FILTER_POSITION_GROUPS.map((g) => g.figure)
    expect(new Set(tones).size).toBe(FILTER_POSITION_GROUPS.length)
    expect(new Set(figures).size).toBe(FILTER_POSITION_GROUPS.length)
    for (const figure of figures) expect(figure.startsWith('M')).toBe(true)
  })

  it('draws every glyph inside its own 24-unit box', () => {
    // A real walk rather than "every number is under 24": these are relative curves, so a naive
    // check would pass a path that leaves the box and fail a legitimate long offset. A glyph that
    // overflows is clipped by nothing -- it just overlaps the label beside it, which looks
    // deliberate.
    for (const group of FILTER_POSITION_GROUPS) {
      for (const point of pathPoints(group.figure)) {
        expect(
          point.x >= 0 && point.x <= 24 && point.y >= 0 && point.y <= 24,
          `${group.group} reaches (${point.x}, ${point.y})`,
        ).toBe(true)
      }
    }
  })

  it('takes this app’s own kind tones rather than the design’s literals', () => {
    // A literal has one value and this app has two themes; `--kind-*-chip-fg` carries both. The
    // published strip's #2563eb, #0d9488 and #16a34a are exactly blue, teal and green.
    expect(FILTER_POSITION_GROUPS.map((g) => g.tone)).toEqual(['blue', 'teal', 'green'])
    expect(positionToneColor('teal')).toBe('var(--kind-teal-chip-fg)')
    expect(positionToneTint('teal')).toBe('var(--kind-teal-chip-bg)')
    expect(BAR).not.toMatch(/#(2563eb|0d9488|16a34a)/i)
  })
})

describe('the breadcrumb under the strip', () => {
  it('spells the same two axes the short label abbreviates', () => {
    // Two names for one position is two things that can drift, so the long form is derived from
    // the same group and channel the short one is -- and it is load-bearing, being the one place
    // the channel is written out now that the buttons carry a badge and no words.
    for (const spec of FILTER_POSITIONS) {
      const group = FILTER_POSITION_GROUPS.find((g) => g.group === spec.group)!
      const channel = spec.channel === 'left' ? 'Left' : 'Right'
      expect(positionBreadcrumb(spec.position)).toBe(`${group.label} · ${channel}`)
      expect(positionBreadcrumb(spec.position).startsWith(group.label)).toBe(true)
    }
  })

  it('answers nothing for the designer’s workspace, which is not a position', () => {
    // The dialog branches on `designer` before it ever asks, so this is the backstop: a scratch
    // patch reaching the breadcrumb must read as empty rather than as “undefined · Left”.
    expect(positionBreadcrumb('scratch')).toBe('')
  })
})
