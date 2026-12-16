// THD vs amplitude, captures E: "Only from level". Class AB, stop when THD exceeds 1 %, tested only from 0.1 V.
import { writeFileSync } from 'node:fs'
import { api } from './lib.mjs'
import { start, openSweepPanel, fillField, runSweep, closeFlyout } from './m-thd-amplitude-lib.mjs'

const { browser, page } = await start({ dut: 'ClassAbCrossover', height: 1300 })
const raw = (name) => page.screenshot({ path: `out/raw-${name}.png` })

try {
  await openSweepPanel(page)
  await fillField(page, 'Steps per octave', 3)
  await fillField(page, 'Averages per point', 1)
  await page.getByText('Stop when THD exceeds', { exact: true }).first().click()
  await page.waitForTimeout(600)
  const from = page.locator('label', { hasText: 'Only from level' }).locator('input').first()
  await from.fill('0.1')
  await from.press('Tab')
  await page.waitForTimeout(500)
  await page.mouse.move(900, 1250)
  await raw('from-panel')
  console.log('from value', await from.inputValue())
  await closeFlyout(page)
  console.log('run s', await runSweep(page, 240000))
  await page.mouse.move(900, 1280)
  await page.waitForTimeout(800)
  await raw('from-run')
  writeFileSync('out/data-from.json', JSON.stringify(await api('GET', '/api/sweep/status')))
  const t = await page.locator('body').innerText()
  console.log(t.split('\n').filter((l) => /Stopped|exceeded/i.test(l)).join('\n'), 'END')
} finally {
  await browser.close()
}
