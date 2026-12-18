import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')

describe('the Ripple tab', () => {
  // Found in the preview, 2026-12-18: the tab re-renders on every frame while running, and a box
  // bound to a bare `:value` was re-stamped between keystrokes, so a typed 1 went back to 10.
  it('holds the probe ratio as a draft while it is typed, and clamps on commit', () => {
    const table = read('../components/RippleTable.vue')
    expect(table).toContain(`:value="drafts.show('divider', rippleDivider)"`)
    expect(table).toContain(`@input="drafts.type('divider', $event)"`)
    expect(table).toContain('@change="onDividerChange"')
    expect(table).not.toMatch(/v-model[.a-z]*="rippleDivider"/)
  })
})
