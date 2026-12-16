// Shared by the m-tab-*.mjs scripts (2026-12-16, the six redesigned Measurements tabs): crops the results
// drawer from the tab bar to the foot of the named panel, 1354 px wide at most, and writes it to out/.
import { shot, scrollDrawerIntoView } from './lib.mjs'
import { openTab } from './state.mjs'

export async function takeTab(page, name, selector, { maxWidth = 1354, extra = 30 } = {}) {
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await page.mouse.move(800, 20)
  await page.waitForTimeout(600)
  // The drawer opens and the column scrolls with a transition: measure again until the panel holds still.
  let panel = await page.locator(selector).boundingBox()
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(400)
    const next = await page.locator(selector).boundingBox()
    if (Math.abs(next.height - panel.height) < 1 && Math.abs(next.y - panel.y) < 1) { panel = next; break }
    panel = next
  }
  const tab = await page.getByRole('tab', { name: /Measurements/ }).first().boundingBox()
  console.log(name, String(await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim())
  console.log(name, 'tab', JSON.stringify(tab), 'panel', JSON.stringify(panel))
  const x = Math.max(0, panel.x - 20)
  const y0 = Math.max(0, tab.y - 12)
  await shot(page, name, { x, y: y0, width: Math.min(1600 - x, maxWidth), height: Math.min(page.viewportSize().height - y0, panel.y + panel.height - tab.y + extra) })
}
