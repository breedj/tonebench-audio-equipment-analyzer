import { launch, shot, scrollAllTop } from './lib.mjs'
import { setupFft, single } from './state.mjs'

const { browser, page } = await launch()
await setupFft(page)
await single(page)

// F11: Generator and FFT settings pinned on the left, Display pinned and moved to the right.
await page.keyboard.press('Alt+1')
await page.waitForTimeout(500)
await page.getByRole('button', { name: /^Pin Generator/ }).click()
await page.waitForTimeout(600)
await page.keyboard.press('Alt+2')
await page.waitForTimeout(500)
await page.getByRole('button', { name: /^Pin FFT/ }).click()
await page.waitForTimeout(600)
await page.keyboard.press('Alt+7')
await page.waitForTimeout(500)
await page.getByRole('button', { name: /^Pin Display/ }).click()
await page.waitForTimeout(600)
await page.getByRole('button', { name: /^Move Display to the right/ }).click()
await page.waitForTimeout(900)
await scrollAllTop(page)
await page.mouse.move(800, 870)
await shot(page, 'ui-rail-pinned', { x: 0, y: 0, width: 1600, height: 900 })

// Put the layout back for every later capture.
await fetch('http://127.0.0.1:8399/api/config/rail-pins', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"kinds":{}}' })
await browser.close()
