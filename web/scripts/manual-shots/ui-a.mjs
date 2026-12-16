import { launch, shot } from './lib.mjs'
import { setupFft, single, saveResult, closeFlyout } from './state.mjs'

const { browser, page } = await launch()
await setupFft(page)
await single(page)
await saveResult(page, 'loopback, day one')
// A second result, so History has two rows to compare.
await page.keyboard.press('Alt+1')
await page.waitForTimeout(500)
const level = page.locator('input[placeholder="Level"]').first()
await level.fill('-14')
await level.press('Tab')
await closeFlyout(page)
await single(page)
await saveResult(page, 'loopback, after change')
await page.screenshot({ path: 'out/a-state.png' })
await browser.close()
