import { launch, shot, scrollAllTop, scrollDrawerIntoView } from './lib.mjs'
import { setupFft, single, openTab } from './state.mjs'

// A taller window, so the drawer opens fully and a row's menu has room.
const { browser, page } = await launch({ width: 1600, height: 1200 })
await setupFft(page)
await single(page)

// All eight drawer tabs on.
await page.getByRole('button', { name: /^View$/ }).first().click()
await page.waitForTimeout(400)
for (const name of ['Spectrogram', 'Other peaks']) {
  const sw = page.getByRole('switch', { name: new RegExp(name) }).first()
  if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click()
  await page.waitForTimeout(300)
}
await page.keyboard.press('Escape')
await page.waitForTimeout(500)

async function drawerClip(above = 0) {
  const tab = await page.getByRole('tab', { name: /^History/ }).first().boundingBox()
  return { x: 246, y: tab.y - 24 - above, width: 1354, height: 236 + above }
}

// F17: History open, both results, one plotted.
await openTab(page, 'History')
await page.getByRole('button', { name: /^Show .* on the chart$/ }).first().click()
await page.waitForTimeout(900)
await page.mouse.move(800, 1180)
await shot(page, 'ui-drawer-tabs', await drawerClip())

// F18: a row's menu.
await page.getByRole('button', { name: /^Actions for loopback, after change/ }).click()
await page.waitForTimeout(600)
await shot(page, 'ui-history-menu', await drawerClip(90))
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
await page.mouse.click(900, 40)

// F20: the Readouts tab.
await page.setViewportSize({ width: 1600, height: 1500 })
await openTab(page, 'Readouts')
await page.mouse.move(800, 1480)
await scrollDrawerIntoView(page, 'Readouts')
const rt = await page.getByRole('tab', { name: /^Readouts/ }).first().boundingBox()
await shot(page, 'ui-readouts-tab', { x: 246, y: rt.y - 24, width: 1354, height: 440 })

// F19: dragging the Notes tab off the strip.
const notes = page.getByRole('tab', { name: /^Notes/ }).first()
const nb = await notes.boundingBox()
await page.mouse.move(nb.x + nb.width / 2, nb.y + nb.height / 2)
await page.mouse.down()
await page.mouse.move(nb.x + nb.width / 2 + 5, nb.y - 40, { steps: 6 })
await page.mouse.move(nb.x + nb.width / 2 - 120, nb.y - 260, { steps: 10 })
await page.waitForTimeout(700)
const guide = await page.locator('text=Move').first().boundingBox().catch(() => null)
console.log('guide', JSON.stringify(guide))
await shot(page, 'ui-dock-map', { x: 246, y: 120, width: 1354, height: 720 })
await page.keyboard.press('Escape')
await page.mouse.up()
await browser.close()
