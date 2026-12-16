import { launch, shot, scrollAllTop } from './lib.mjs'
import { setupFft, single } from './state.mjs'

const { browser, page } = await launch()
await setupFft(page)
await single(page)
await page.mouse.move(800, 870)

// F5: the New measurement picker, with the screen behind it for context.
await page.getByRole('button', { name: 'New measurement' }).first().click()
await page.waitForTimeout(900)
await shot(page, 'ui-new-measurement', { x: 285, y: 60, width: 1030, height: 780 })
await page.keyboard.press('Escape')
await page.waitForTimeout(400)

// F23: the Ext. gain popover.
await page.getByRole('button', { name: /Edit external gain/ }).click()
await page.waitForTimeout(600)
await shot(page, 'ui-ext-gain-popover', { x: 570, y: 560, width: 1030, height: 340 })
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// F24: Configuration, General and Acquisition.
await page.getByRole('button', { name: 'Configuration' }).first().click()
await page.waitForTimeout(800)
const cfg = await page.locator('dialog[open]').first().boundingBox()
console.log('config', JSON.stringify(cfg))
await shot(page, 'ui-config-dialog', { x: Math.max(0, cfg.x + cfg.width / 2 - 515), y: Math.max(0, cfg.y - 20), width: 1030, height: Math.min(900, cfg.height + 40) })
await page.keyboard.press('Escape')
await page.waitForTimeout(400)

// F26: the run list.
await page.getByRole('button', { name: /^Project/ }).first().click()
await page.getByRole('menuitem', { name: /Run measurements/ }).click()
await page.waitForTimeout(900)
const rl = await page.locator('dialog[open]').first().boundingBox()
console.log('runlist', JSON.stringify(rl))
await shot(page, 'ui-run-list', { x: Math.max(0, rl.x + rl.width / 2 - 515), y: Math.max(0, rl.y - 20), width: 1030, height: Math.min(900, rl.height + 40) })
await page.keyboard.press('Escape')
await browser.close()
