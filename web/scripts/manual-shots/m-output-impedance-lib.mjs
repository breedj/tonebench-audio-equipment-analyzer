// Shared helpers for the Output impedance page's example scripts (m-output-impedance-a.mjs, -b.mjs).
import { api, shot, scrollDrawerIntoView } from './lib.mjs'
import { openTab } from './state.mjs'

export const CARD = { x: 246, y: 58, width: 1354, height: 762 }
export const PANEL = { x: 0, y: 58, width: 1600, height: 560 }

export function helpers(page) {
  const out = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
  const strip = () => page.locator('[data-chart-status-strip]').first().innerText()
  const park = async () => {
    await page.mouse.move(800, 885)
    await page.waitForTimeout(300)
  }
  const press = (name) => page.getByRole('button', { name, exact: true }).first().click()

  async function waitBanner(ms = 180000) {
    const t0 = Date.now()
    for (;;) {
      if (await page.locator('[data-output-impedance-waiting]').count()) return
      if (Date.now() - t0 > ms) throw new Error('no pause banner: ' + (await strip()))
      await page.waitForTimeout(400)
    }
  }
  async function waitFinished(ms = 240000) {
    const t0 = Date.now()
    for (;;) {
      if (/Finished|Failed|Cancelled/.test(await strip())) break
      if (Date.now() - t0 > ms) throw new Error('never finished: ' + (await strip()))
      await page.waitForTimeout(500)
    }
    await page.waitForTimeout(1500)
  }
  async function setBox(label, value) {
    const box = page.locator('label', { hasText: label }).locator('input').first()
    await box.fill(String(value))
    await box.press('Tab')
  }
  async function readings() {
    out('chips:', await page.locator('[data-output-impedance-readouts]').innerText())
    const w = page.locator('[data-output-impedance-warning]')
    out('warning:', (await w.count()) ? await w.innerText() : '(none)')
  }
  async function measurementsTab(name) {
    await openTab(page, 'Measurements')
    await scrollDrawerIntoView(page, 'Measurements')
    await park()
    if (name) await shot(page, name, CARD)
    const t = await page.locator('body').innerText()
    const i = t.indexOf('Zout\tDF')
    out('table:', t.slice(i < 0 ? t.indexOf('Series equivalent') : i, (i < 0 ? 0 : i) + 700))
  }
  return { out, strip, park, press, waitBanner, waitFinished, setBox, readings, measurementsTab }
}

export async function profile(p) {
  await api('POST', '/api/device/sim-profile', { noiseEnabled: true, harmonicsEnabled: true, humEnabled: false, dut: 'StraightWire', ...p })
}
