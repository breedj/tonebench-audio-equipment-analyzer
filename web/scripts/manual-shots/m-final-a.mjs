// Last screenshots asked for by the page rewrites: Configuration tabs, offline status bar, Report an issue,
// the simulator knobs with and without the more button, calculators.
import { launch, shot, openApp, selectMeasurement, api } from './lib.mjs'

const { browser, page } = await launch({ reset: true })
await openApp(page)
await selectMeasurement(page, 'THD vs frequency')
await page.mouse.move(800, 860)

// --- Configuration: Impedance and Diagnostics tabs --------------------------------------------
await page.getByRole('button', { name: 'Configuration' }).first().click()
await page.waitForTimeout(900)
for (const [tab, name] of [['Impedance', 'ui-config-impedance'], ['Diagnostics', 'ui-config-diagnostics']]) {
  await page.getByRole('tab', { name: tab }).first().click().catch(async () => {
    await page.getByRole('button', { name: tab, exact: true }).first().click()
  })
  await page.waitForTimeout(700)
  const box = await page.locator('dialog[open]').first().boundingBox()
  console.log(tab, JSON.stringify(box))
  await shot(page, name, { x: Math.max(0, box.x + box.width / 2 - 515), y: Math.max(0, box.y - 20), width: 1030, height: Math.min(900, box.height + 40) })
}
await page.keyboard.press('Escape')
await page.waitForTimeout(500)

// --- The simulator knobs: only the ones this screen reads, then with the more button ---------
await page.mouse.move(800, 860)
await shot(page, 'ui-status-knobs-few', { x: 0, y: 822, width: 1600, height: 78 })
const more = page.getByRole('button', { name: /more|⋯|all simulator/i }).last()
console.log('more button count', await page.getByRole('button', { name: /⋯|more/i }).count())
await more.click().catch((e) => console.log('more click failed', e.message.slice(0, 80)))
await page.waitForTimeout(600)
await page.mouse.move(800, 700)
await shot(page, 'ui-status-knobs-all', { x: 0, y: 822, width: 1600, height: 78 })
await more.click().catch(() => {})

// --- Report an issue ----------------------------------------------------------------------------
await page.getByRole('button', { name: 'Report an issue' }).first().click()
await page.waitForTimeout(900)
const rb = await page.locator('dialog[open]').first().boundingBox()
console.log('report', JSON.stringify(rb))
await shot(page, 'ui-report-issue', { x: Math.max(0, rb.x + rb.width / 2 - 515), y: Math.max(0, rb.y - 20), width: 1030, height: Math.min(900, rb.height + 40) })
await page.keyboard.press('Escape')
await page.waitForTimeout(500)

// --- Offline analyzer: pick the QA40x with nothing attached ------------------------------------
await api('POST', '/api/device/kind', { kind: 'Hardware' }).catch((e) => console.log('kind failed', e.message))
await page.waitForTimeout(3500)
await page.mouse.move(800, 700)
await shot(page, 'ui-status-offline', { x: 0, y: 822, width: 1600, height: 78 })
await api('POST', '/api/device/kind', { kind: 'Simulated' }).catch(() => {})
await page.waitForTimeout(2500)

// --- Calculators --------------------------------------------------------------------------------
await page.getByRole('button', { name: 'Calculators' }).first().click()
await page.waitForTimeout(1000)
const cb = await page.locator('dialog[open]').first().boundingBox()
console.log('calc', JSON.stringify(cb))
await shot(page, 'ui-calculators-grid', { x: Math.max(0, cb.x + cb.width / 2 - 600), y: Math.max(0, cb.y - 20), width: 1200, height: Math.min(900, cb.height + 40) })
await page.keyboard.press('Escape')
await browser.close()
