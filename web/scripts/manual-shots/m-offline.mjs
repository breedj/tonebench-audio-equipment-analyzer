// The offline analyzer: the QA40x picked with nothing attached (the QA403 must be unplugged).
import { launch, shot, openApp, selectMeasurement, api } from './lib.mjs'

const { browser, page } = await launch({ reset: true })
await openApp(page)
await selectMeasurement(page, 'THD vs frequency')
await api('POST', '/api/device/kind', { kind: 'Hardware' }).catch((e) => console.log('kind failed', e.message))
await page.waitForTimeout(4000)
await page.mouse.move(800, 700)
console.log((await page.locator('footer').first().innerText()).replace(/\s+/g, ' ').slice(0, 300))
await shot(page, 'ui-status-offline', { x: 0, y: 822, width: 1600, height: 78 })
await api('POST', '/api/device/kind', { kind: 'Simulated' }).catch(() => {})
await page.waitForTimeout(2500)
await browser.close()
