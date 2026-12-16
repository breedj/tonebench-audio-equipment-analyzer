// Last screenshots, part B: the diagnostics tab with the user name masked, the filter patch dialog and panel,
// the Ohm's law calculator, and the pass-through badge.
import { launch, shot, openApp, selectMeasurement } from './lib.mjs'

const { browser, page } = await launch({ reset: true })
await openApp(page)
await selectMeasurement(page, 'FFT 1 kHz loopback')
await page.mouse.move(800, 860)

// Anything that spells a Windows user name on screen is replaced before a picture is taken.
async function maskUser() {
  await page.evaluate(() => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (/Users\\[^\\]+\\/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/Users\\[^\\]+\\/g, 'Users\\You\\')
    }
  })
}

// --- Diagnostics, masked ------------------------------------------------------------------------
await page.getByRole('button', { name: 'Configuration' }).first().click()
await page.waitForTimeout(900)
await page.getByRole('tab', { name: 'Diagnostics' }).first().click()
await page.waitForTimeout(700)
await maskUser()
let box = await page.locator('dialog[open]').first().boundingBox()
await shot(page, 'ui-config-diagnostics', { x: Math.max(0, box.x + box.width / 2 - 515), y: Math.max(0, box.y - 20), width: 1030, height: Math.min(900, box.height + 40) })
await page.keyboard.press('Escape')
await page.waitForTimeout(500)

// --- The Filters rail item and its dialog ---------------------------------------------------------
await page.keyboard.press('Alt+4')
await page.waitForTimeout(800)
await page.mouse.move(900, 700)
await shot(page, 'ui-filters-panel', { x: 0, y: 56, width: 1100, height: 700 })
await page.getByRole('button', { name: /Edit filter patch/ }).first().click()
await page.waitForTimeout(1200)
box = await page.locator('dialog[open]').first().boundingBox()
console.log('filter dialog', JSON.stringify(box))
await shot(page, 'ui-filter-dialog', { x: Math.max(0, box.x + box.width / 2 - 640), y: Math.max(0, box.y - 10), width: 1280, height: Math.min(890, box.height + 20) })
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// --- Ohm's law -------------------------------------------------------------------------------------
await page.getByRole('button', { name: 'Calculators' }).first().click()
await page.waitForTimeout(900)
await page.getByText("Ohm's law", { exact: true }).first().click()
await page.waitForTimeout(900)
box = await page.locator('dialog[open]').first().boundingBox()
console.log('ohm', JSON.stringify(box))
await page.screenshot({ path: 'out/_ohm-raw.png' })
await shot(page, 'ui-calculators-ohm', { x: Math.max(0, box.x + box.width / 2 - 600), y: Math.max(0, box.y - 20), width: 1200, height: Math.min(900, box.height + 40) })
await browser.close()
