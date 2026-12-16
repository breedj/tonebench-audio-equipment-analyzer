// The Wow & flutter page's Example 4 again, after the 2026-12-16 redesign of the Measurements tab:
// Source "Tape 3150" (status bar), Source Record, 30 s, left input, Spectrum view, Rotation markers 33 1/3.
// Takes the whole results drawer: the tab bar, the context strip, the four cards and the largest lines.
//   node m-wow-flutter-c.mjs                 -> out/wf-measurements-tab.png (+ out/wf-meas-full.png for a look)
//   node m-wow-flutter-c.mjs both            -> also reads the right input (the L / R switch in the strip)
//   node m-wow-flutter-c.mjs short           -> a 6 s run, whose 0.559 Hz line is below the resolution (for looking, not for the manual)
//   node m-wow-flutter-c.mjs dark            -> the dark theme (for looking, not for the manual)
import { launch, api, addMeasurement, openApp, selectMeasurement, shot, scrollDrawerIntoView } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

const BOTH = process.argv.includes('both')
const SHORT = process.argv.includes('short')
const DARK = process.argv.includes('dark')
const NAME = 'wf-measurements-tab' + (BOTH ? '-both' : '') + (SHORT ? '-short' : '') + (DARK ? '-dark' : '')

async function waitFinished(page, ms = 150000) {
  const t0 = Date.now()
  for (;;) {
    const strip = await page.locator('[data-chart-status-strip]').first().innerText()
    if (/Finished/.test(strip)) break
    if (/Failed/.test(strip)) throw new Error('failed: ' + strip)
    if (Date.now() - t0 > ms) throw new Error('never finished: ' + strip)
    await page.waitForTimeout(1000)
  }
  await page.waitForTimeout(1500)
}
const out = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())

const { browser, page, ids } = await launch({ reset: true, theme: DARK ? 'dark' : 'light' })
try {
  await addMeasurement(ids.projectId, 'WowFlutter', 'Wow and flutter')
  await api('POST', '/api/device/sim-profile', { externalSource: 'TapeTransport' })
  await openApp(page)
  await selectMeasurement(page, 'Wow and flutter')
  await page.mouse.move(800, 885)
  await page.waitForTimeout(600)

  if (BOTH || SHORT) {
    await page.keyboard.press('Alt+1')
    await page.waitForTimeout(700)
    if (BOTH) await page.getByLabel('Right', { exact: true }).check()
    if (SHORT) {
      const dur = page.locator('label', { hasText: 'Duration (s)' }).locator('input')
      await dur.fill('6')
      await dur.press('Tab')
    }
    await closeFlyout(page)
  }
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await page.waitForTimeout(SHORT ? 3000 : 15000)
  await waitFinished(page)

  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Spectrum', exact: true }).first().click()
  await page.locator('label', { hasText: 'Rotation markers' }).locator('select').selectOption({ label: '33⅓ rpm' })
  await closeFlyout(page)
  await page.mouse.move(800, 885)
  await page.waitForTimeout(800)

  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await page.mouse.move(800, 20)
  await page.waitForTimeout(500)
  const tab = await page.getByRole('tab', { name: /Measurements/ }).first().boundingBox()
  const panel = await page.locator('[data-wow-flutter-measurements]').boundingBox()
  out('MEAS', await page.locator('[data-wow-flutter-measurements]').innerText())
  console.log('tab', JSON.stringify(tab), 'panel', JSON.stringify(panel))
  await page.screenshot({ path: 'out/wf-meas-full.png' })
  const x = Math.max(0, panel.x - 20)
  const y0 = Math.max(0, tab.y - 12)
  await shot(page, NAME, { x, y: y0, width: Math.min(1600 - x, 1354), height: Math.min(900 - y0, panel.y + panel.height - tab.y + 30) })
} finally {
  await browser.close()
}
