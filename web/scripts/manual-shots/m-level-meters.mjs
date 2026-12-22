// The FFT screen's Meters tab (level-meters page): both inputs running, one needle on 0 VU.
import { launch, shot, scrollDrawerIntoView } from './lib.mjs'
import { setupFft, openTab, closeFlyout } from './state.mjs'

const { browser, page } = await launch({ reset: true })
await setupFft(page)

// The same tone on both outputs, and both inputs analysed.
for (const key of ['Alt+1', 'Alt+2']) {
  await page.keyboard.press(key)
  await page.waitForTimeout(600)
  if (key === 'Alt+1') {
    const level = page.locator('input[placeholder="Level"]').first()
    await level.fill('1.8')
    await level.press('Tab')
  }
  const off = page.locator('[role="group"][aria-label="Play on"] button[aria-pressed="false"], [role="group"][aria-label="Analyse"] button[aria-pressed="false"]').locator('visible=true')
  while (await off.count()) {
    await off.first().click()
    await page.waitForTimeout(400)
  }
  await closeFlyout(page)
}

await page.getByRole('button', { name: /^View/ }).first().click()
await page.waitForTimeout(400)
await page.getByRole('switch', { name: /^Meters/ }).click()
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
await openTab(page, 'Meters')
await page.getByRole('button', { name: 'Run', exact: true }).click()
await page.waitForTimeout(3500)
await page.getByRole('button', { name: 'Reset highest' }).click()
await scrollDrawerIntoView(page, 'Meters')
await page.mouse.move(800, 20)
await page.waitForTimeout(1500)

const tab = await page.getByRole('tab', { name: /Meters/ }).first().boundingBox()
const last = await page.locator('section[aria-label="Programme"]').boundingBox()
const reset = await page.getByRole('button', { name: 'Reset highest' }).boundingBox()
const x = Math.max(0, tab.x - 110)
console.log(JSON.stringify({ tab, last, x }))
await shot(page, 'm-level-meters', { x, y: tab.y - 12, width: Math.round(reset.x + reset.width + 24 - x), height: Math.round(last.y + last.height + 14 - tab.y + 12) })
await page.getByRole('button', { name: 'Stop', exact: true }).click()
// Closed any sooner, the simulator is left running and the next script cannot reset the project.
await page.waitForTimeout(1500)
await browser.close()
