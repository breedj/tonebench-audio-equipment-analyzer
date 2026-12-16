// Filter patch dialog with one low-pass block on the generator's left output, and the pass-through badge.
import { launch, shot, openApp, selectMeasurement, api } from './lib.mjs'

const { browser, page } = await launch({ reset: true })
await openApp(page)
await selectMeasurement(page, 'FFT 1 kHz loopback')
await page.mouse.move(800, 860)

await page.keyboard.press('Alt+4')
await page.waitForTimeout(800)
await page.getByRole('button', { name: /Edit filter patch/ }).first().click()
await page.waitForTimeout(1200)
await page.getByRole('button', { name: 'Low-pass' }).first().click()
await page.waitForTimeout(1500)
// Click the block so the response card draws its own curve beside the whole patch.
const box = await page.locator('dialog[open]').first().boundingBox()
await shot(page, 'ui-filter-dialog', { x: Math.max(0, box.x + box.width / 2 - 640), y: Math.max(0, box.y - 10), width: 1280, height: Math.min(890, box.height + 20) })
await page.keyboard.press('Escape')
await page.waitForTimeout(500)

// --- Remove the patch again so nothing is left behind ------------------------------------------------
await page.getByRole('button', { name: /Edit filter patch/ }).first().click()
await page.waitForTimeout(900)
await page.getByRole('button', { name: 'Reset', exact: true }).first().click().catch(() => {})
await page.waitForTimeout(500)
await page.getByRole('button', { name: 'Done' }).first().click().catch(() => {})
await page.waitForTimeout(500)

// --- Pass-through: In = Pink and a pass-through patch on, FFT screen ------------------------------------
await page.keyboard.press('Alt+1')
await page.waitForTimeout(800)
await shot(page, '_generator-panel', { x: 0, y: 56, width: 1100, height: 760 })
console.log(await page.locator('select').evaluateAll((els) => els.map((e) => [...e.options].map((o) => o.text).join('|')).filter((t) => /Pass|Sine|Tone/i.test(t))))
await browser.close()
