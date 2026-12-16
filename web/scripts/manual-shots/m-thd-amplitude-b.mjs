// THD vs amplitude, captures B: the stop-on-THD threshold with "Only from level" on the generator ladder
// (solid-state clipper). The output-power run is in m-thd-amplitude-d.mjs.
import { writeFileSync } from 'node:fs'
import { api } from './lib.mjs'
import { start, openSweepPanel, fillField, runSweep, closeFlyout } from './m-thd-amplitude-lib.mjs'

const HEIGHT = 1300
const { browser, page } = await start({ dut: 'SolidStateClipping', height: HEIGHT })
const raw = (name) => page.screenshot({ path: `out/raw-${name}.png` })

try {
  await openSweepPanel(page)
  await fillField(page, 'Steps per octave', 3)
  await fillField(page, 'Averages per point', 1)
  await page.getByText('Stop when THD exceeds', { exact: true }).first().click()
  await page.waitForTimeout(500)
  const from = page.getByLabel(/Only from level/).first()
  await from.fill('0.1')
  await from.press('Tab')
  await page.mouse.move(900, 1250)
  await page.waitForTimeout(400)
  await raw('stop-panel')
  await closeFlyout(page)
  console.log('stop run s', await runSweep(page, 240000))
  await page.mouse.move(900, 1280)
  await page.waitForTimeout(800)
  await raw('stop-run')
  writeFileSync('out/data-stop.json', JSON.stringify(await api('GET', '/api/sweep/status')))
  const t2 = await page.locator('body').innerText()
  console.log(t2.split('\n').filter((l) => /Stopped|exceeded/i.test(l)).join('\n'))
} finally {
  await browser.close()
}
