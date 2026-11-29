import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { PEAK_TABLE_CLASS, PEAK_TABLE_COLUMN_CLASS } from './peakTable'

/**
 * The Harmonics and Other peaks tables are read against each other, so their columns have to line
 * up — and they are two components, so nothing but this says when they stop.
 *
 * Read as text: both live in `.vue` files and this suite runs on `environment: 'node'`. The
 * technique is `panelHints.test.ts`'s and `numberField.test.ts`'s.
 */
const read = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../components/${name}`, import.meta.url)), 'utf8')
    .replace(/^﻿/, '')
    .replace(/\r\n/g, '\n')

const TABLES = ['HarmonicsTable.vue', 'OtherPeaksTable.vue'] as const

describe('the two peak tables share one column geometry', () => {
  it.each(TABLES)('%s uses the shared table class rather than its own', (name) => {
    const source = read(name)
    expect(source).toContain("from '../measurements/peakTable'")
    expect(source).toContain(':class="PEAK_TABLE_CLASS"')

    // The shape they drifted from: `w-full` with automatic layout sizes each column to its own
    // widest cell, and the two tables' first columns are nothing like the same width.
    expect(source).not.toContain('<table class="w-full text-left text-sm">')
  })

  it.each(TABLES)('%s gives all four columns the shared width', (name) => {
    const source = read(name)
    const headers = source.match(/<th\b[\s\S]*?>/g) ?? []
    expect(headers, `${name} has four column headers`).toHaveLength(4)
    for (const th of headers) {
      expect(th, `every <th> in ${name} carries the shared width`).toContain(
        ':class="PEAK_TABLE_COLUMN_CLASS"',
      )
    }
  })

  it('is a fixed layout with a floor, or the width would still follow the content', () => {
    // `table-fixed` is what makes the declared widths bind at all; the `min-w` is what keeps the
    // wrapper's overflow-x-auto meaningful once they do.
    expect(PEAK_TABLE_CLASS).toContain('table-fixed')
    expect(PEAK_TABLE_CLASS).toMatch(/min-w-\[/)
    expect(PEAK_TABLE_COLUMN_CLASS).toBe('w-1/4')
  })
})

describe('Other peaks opens with the table it is read against', () => {
  it('does not ask CollapsibleSection to start closed', () => {
    // It started collapsed, which on the one panel whose whole use is comparison meant a reader
    // who had deliberately ticked it on still had to open it. Asked for 2026-11-29.
    expect(read('OtherPeaksTable.vue')).not.toContain(':default-open="false"')
  })

  it('matches the Harmonics table, which has never asked either', () => {
    expect(read('HarmonicsTable.vue')).not.toContain('default-open')
  })
})
