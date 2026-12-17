// The run list, with the wiring buttons (2026-12-17: the dropdowns became picture buttons).
// Taken on its own so the shot can be retaken without the rest of ui-g.mjs.
import { launch, shot } from './lib.mjs'
import { setupFft, single } from './state.mjs'

const { browser, page } = await launch({ reset: true })
await setupFft(page)
await single(page)
await page.mouse.move(800, 870)

await page.getByRole('button', { name: /^Project/ }).first().click()
await page.getByRole('menuitem', { name: /Run measurements/ }).click()
await page.waitForTimeout(900)
// Tick every row, so the wiring buttons are live and the Running order card is on show.
await page.getByRole('button', { name: 'Select all' }).first().click()
await page.waitForTimeout(500)
await page.mouse.move(800, 880)
const rl = await page.locator('dialog[open]').first().boundingBox()
console.log('runlist', JSON.stringify(rl))
await shot(page, 'ui-run-list', { x: Math.max(0, rl.x + rl.width / 2 - 515), y: Math.max(0, rl.y - 20), width: 1030, height: Math.min(900, Math.round(rl.height + 40)) })
await page.keyboard.press('Escape')
await browser.close()
