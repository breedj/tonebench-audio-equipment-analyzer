import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * A two-card bench may keep a different host API on each card.
 *
 * The sound-card picker used to collapse each side's list towards the *other* side's host API, and
 * to repair a mismatched pair through `matchHostApis`. Both existed for one reason, stated in
 * `collapseToBestApi`'s own remarks: PortAudio cannot open a single stream across two host APIs —
 * measured 2026-11-11, a MOTU under ASIO against a G6 under WASAPI refused at every rate — so the
 * picker's natural selection was the one combination that could not work.
 *
 * **Two streams remove that premise.** Since 2026-11-15 a card on each half of a split is opened on
 * a stream of its own, on a transfer thread of its own, and the pair above connects: verified on
 * this bench as `ASIO MOTU M Series -> Windows WASAPI Luidsprekers (TOPPING USB DAC)`. Matching
 * there is no longer a safety net, it is the silent loss of ASIO on whichever card had it — which
 * is the headline benefit of the whole feature, since it is how the better converter keeps the
 * better driver. Seen doing exactly that before this rule existed: a restart dragged the MOTU off
 * ASIO onto WASAPI to follow the DAC.
 *
 * **Since 2026-11-26 the dialog cannot produce a cross-API pair at all, so nothing in it matches.**
 * A sound-card bench is one card key, and both directions are that key's host API by construction;
 * a split is two streams and is left alone. What is left of the rule is the one case it was
 * written for — a stored document whose two endpoints name *one interface* under two drivers,
 * which is one card spelled two ways — and that is decided in `oneCardBench`, where the single
 * dropdown's value comes from. `oneCardBench.test.ts` pins it from the other side.
 *
 * Read as text because it lives in a `.vue`, which is not mountable under this suite's node
 * environment — the technique `splitNarrowing.test.ts` and `settingsInEffect.test.ts` use.
 */
const source = readFileSync(
  fileURLToPath(new URL('../components/DeviceSettingsDialog.vue', import.meta.url)),
  'utf8',
)
  .replace(/^﻿/, '')
  .replace(/\r\n/g, '\n')

const module = readFileSync(
  fileURLToPath(new URL('./oneCardBench.ts', import.meta.url)),
  'utf8',
).replace(/\r\n/g, '\n')

describe('host APIs are matched only where one stream carries both directions', () => {
  it('matches nothing in the dialog, because no dropdown there can produce a mismatched pair', () => {
    // A split is two streams and keeps each card's own driver; a sound card is one card key, so
    // its two devices are on one host API whatever the stored document said.
    // The call, not the bare word: a NOTE in the component names what moved and why, which is
    // worth keeping and must not read as the rule still living there.
    expect(source).not.toContain('matchHostApis(')
  })

  it('still repairs the one-stream pair, which is why this is a narrowing and not a removal', () => {
    // One interface under two drivers is one piece of hardware, and a duplex stream across the two
    // of them cannot be opened — so it is collapsed rather than reported, which is the difference
    // between it and a pair naming two interfaces.
    expect(module).toContain('matchHostApis(')
  })

  it('only ever reaches that repair for one interface, never for two', () => {
    // The order is the rule: two interfaces answer `stranded` and return before the match, so a
    // split's leftovers can never be quietly collapsed onto one host API as though they were one
    // card.
    const stranded = module.indexOf('stranded: { inputCardKey, outputCardKey }')
    const matched = module.indexOf('matchHostApis(')
    expect(stranded, 'the two-interface answer exists').toBeGreaterThan(-1)
    expect(stranded).toBeLessThan(matched)
  })
})
