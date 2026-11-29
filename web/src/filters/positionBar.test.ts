import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  CHANNEL_INK,
  channelLetter,
  FILTER_POSITION_GROUPS,
  FILTER_POSITIONS,
  positionsInGroup,
} from './chain'

const BAR = readFileSync(resolve(__dirname, '../components/FilterPositionBar.vue'), 'utf8')

describe('the position strip', () => {
  it('is the four positions as a 2 × 2, with nothing left over', () => {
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
    expect(BAR).toContain('v-if="props.filled.has(spec.position)"')
    expect(BAR).not.toMatch(/filled\.has\([^)]*\)\s*&&\s*position/)
  })

  it('is a radiogroup per group, so a screen reader hears two choices rather than four', () => {
    expect(BAR).toContain('role="radiogroup"')
    expect(BAR).toContain('role="radio"')
    expect(BAR).toContain(':aria-checked="position === spec.position"')
  })
})
