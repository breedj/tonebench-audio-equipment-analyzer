import { launch, shot, scrollTopOf, cardBox } from './lib.mjs'
import { setupFft, single, closeFlyout, openTab, showAllHistory } from './state.mjs'

const { browser, page } = await launch()
await setupFft(page)
await single(page)
await page.mouse.move(800, 860)

// F3: the Project menu.
await page.getByRole('button', { name: /^Project/ }).first().click()
await page.waitForTimeout(500)
await page.keyboard.press('ArrowDown')
await page.waitForTimeout(300)
await shot(page, 'ui-project-menu', { x: 0, y: 0, width: 1030, height: 480 })
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// F5: the New measurement picker.
await page.getByRole('button', { name: 'New measurement' }).first().click()
await page.waitForTimeout(900)
const dlg = await page.locator('dialog[open]').first().boundingBox()
console.log('dialog', JSON.stringify(dlg))
await page.screenshot({ path: 'out/c-newm.png' })
await page.keyboard.press('Escape')
await page.waitForTimeout(400)

// F10: the Generator fly-out.
await page.keyboard.press('Alt+1')
await page.waitForTimeout(700)
await page.mouse.move(800, 860)
await shot(page, 'ui-rail-flyout', { x: 0, y: 56, width: 1030, height: 790 })
const labels = await page.$$eval('button', (b) => b.filter((x) => x.offsetParent !== null).map((x) => (x.getAttribute('aria-label') || x.title || '').trim().slice(0, 70)).filter((t) => /pin|beside|window|side|column|right/i.test(t)))
console.log(labels.join(' | '))
await closeFlyout(page)
await browser.close()
