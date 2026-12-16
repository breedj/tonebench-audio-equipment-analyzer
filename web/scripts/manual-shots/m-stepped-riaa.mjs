// The stepped sine page's phono example: the simulator's phono stage against the RIAA playback target.
// Run: node m-stepped-riaa.mjs
import { launch, openApp, selectMeasurement, addMeasurement, api, shot, OUT, scrollDrawerIntoView, scrollAllTop } from './lib.mjs'
import { openTab, closeFlyout } from './state.mjs'

const { browser, page, ids } = await launch({ reset: true })
const log = (...a) => console.log(...a)
try {
  await addMeasurement(ids.projectId, 'SteppedResponse', 'Stepped sine')
  await api('POST', '/api/device/sim-profile', { dut: 'PhonoRiaa', noiseEnabled: true, harmonicsEnabled: true })
  await openApp(page)
  await selectMeasurement(page, 'Stepped sine')
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await page.getByLabel('Steps per octave').fill('2')
  await page.getByLabel('Level', { exact: true }).fill('-20')
  await page.getByLabel('Steps per octave').press('Tab')
  await page.waitForTimeout(400)
  await closeFlyout(page)
  await page.getByRole('button', { name: 'Run sweep' }).click()
  await page.waitForTimeout(2500)
  const t0 = Date.now()
  while (Date.now() - t0 < 120000) {
    if (await page.getByRole('button', { name: 'Run sweep' }).isEnabled().catch(() => false)) break
    await page.waitForTimeout(400)
  }
  log('run took', ((Date.now() - t0) / 1000).toFixed(1), 's')
  await page.waitForTimeout(1000)
  await page.getByRole('button', { name: /^Autofit$/ }).first().click()
  await page.waitForTimeout(800)
  await page.mouse.move(1100, 880)
  await page.screenshot({ path: `${OUT}/m-stepped-riaa-plain.png` })

  await page.keyboard.press('Alt+4')
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/m-stepped-riaa-display.png` })
  const selects = await page.locator('select').evaluateAll((els) => els.map((e) => ({ visible: !!e.offsetParent, label: e.closest('label')?.innerText.split('\n')[0], opts: [...e.options].map((o) => o.text).slice(0, 8) })))
  log(JSON.stringify(selects.filter((s) => s.visible), null, 0))
  const target = page.locator('label', { hasText: /^\s*Target\s/ }).locator('select').first()
  log('target select count', await target.count())
  await target.scrollIntoViewIfNeeded().catch(() => {})
  await target.selectOption({ label: 'RIAA playback' })
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/m-stepped-riaa-display2.png` })
  await closeFlyout(page)
  await page.getByRole('button', { name: /^Autofit$/ }).first().click()
  await page.waitForTimeout(900)
  await scrollAllTop(page)
  await page.mouse.move(1100, 880)
  await shot(page, 'stepped-riaa-deviation', { x: 246, y: 112, width: 1354, height: 650 })
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  const t = await page.locator('body').innerText()
  const i = t.indexOf('Corners are measured')
  log(t.slice(i, i + 2600).replace(/\n+/g, ' | '))
  await page.screenshot({ path: `${OUT}/m-stepped-riaa-meas.png` })
} finally {
  await api('POST', '/api/device/sim-profile', { dut: 'StraightWire' }).catch(() => {})
  await browser.close()
}
