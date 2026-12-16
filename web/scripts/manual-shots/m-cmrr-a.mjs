// The CMRR page's main example, all on the simulator:
//
//   Differential pass on Straight wire, Continue after switching the DUT to "Balanced input, common mode".
//   Defaults: 20 Hz - 20 kHz, 3 per octave, 1 average, differential -20 dBV, common mode 0 dBV, Left input.
//   Takes: the three rail panels, the pause (Gains view), the finished run in Gains and CMRR views, the
//   Measurements tab, and the History row after a save. About 3 minutes.
import { launch, shot, addMeasurement, openApp, selectMeasurement, api, scrollDrawerIntoView } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

const CARD = { x: 246, y: 58, width: 1354, height: 762 }
const PANEL = { x: 0, y: 58, width: 1600, height: 430 }
const TALL = { x: 0, y: 58, width: 1600, height: 640 }

const { browser, page, ids } = await launch({ reset: true })
const out = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
try {
  await addMeasurement(ids.projectId, 'Cmrr', 'CMRR')
  await openApp(page)
  await selectMeasurement(page, 'CMRR')
  await page.mouse.move(800, 885)
  await page.waitForTimeout(800)

  const strip = () => page.locator('[data-chart-status-strip]').first().innerText()
  const park = async () => { await page.mouse.move(800, 885); await page.waitForTimeout(400) }
  async function waitBanner(ms = 180000) {
    const t0 = Date.now()
    for (;;) {
      if (await page.locator('[data-cmrr-waiting]').count()) return
      if (Date.now() - t0 > ms) throw new Error('no banner: ' + (await strip()))
      await page.waitForTimeout(400)
    }
  }
  async function waitFinished(ms = 240000) {
    const t0 = Date.now()
    for (;;) {
      if (/Finished/.test(await strip())) break
      if (Date.now() - t0 > ms) throw new Error('never finished: ' + (await strip()))
      await page.waitForTimeout(500)
    }
    await page.waitForTimeout(1500)
  }
  const trace = async (name) => {
    const t = page.locator('button:visible').filter({ hasText: new RegExp('^\\s*' + name + '\\s*$') }).first()
    await t.click()
    await page.waitForTimeout(700)
  }

  // ---- the panels ----
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await shot(page, 'cmrr-sweep-panel', TALL)
  await closeFlyout(page)
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(700)
  await shot(page, 'cmrr-range-panel', PANEL)
  await closeFlyout(page)
  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(700)
  await shot(page, 'cmrr-display-panel', PANEL)
  await closeFlyout(page)
  await park()

  // ---- the run ----
  await trace('Gains')
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Run sweep', exact: true }).click()
  await waitBanner()
  out('differential pass seconds:', ((Date.now() - t0) / 1000).toFixed(0))
  await page.waitForTimeout(800)
  await park()
  await shot(page, 'cmrr-pause', CARD)
  out('banner:', await page.locator('[data-cmrr-waiting]').innerText())
  out('strip at pause:', await strip())

  await api('POST', '/api/device/sim-profile', { dut: 'BalancedInputCommonMode' })
  const t1 = Date.now()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await waitFinished()
  out('common-mode pass seconds:', ((Date.now() - t1) / 1000).toFixed(0))
  await park()
  await shot(page, 'cmrr-gains', CARD)
  out('strip:', await strip())
  await trace('CMRR')
  await park()
  await shot(page, 'cmrr-result', CARD)
  out('chips:', await page.locator('[data-cmrr-readouts]').innerText())

  const st = await api('GET', '/api/cmrr/status')
  out('status:', JSON.stringify({ ...st, curves: undefined }))
  out('freqs:', st.curves.freqHz.map((f) => f.toFixed(1)).join(' '))
  out('diff:', st.curves.left.differentialGainDb.map((v) => v?.toFixed(2)).join(' '))
  out('cm:', st.curves.left.commonModeGainDb.map((v) => v?.toFixed(2)).join(' '))
  out('cmrr:', st.curves.left.differentialGainDb.map((d, i) => (d - st.curves.left.commonModeGainDb[i]).toFixed(2)).join(' '))
  out('floored:', st.curves.left.floored.join(' '))

  // ---- Measurements tab ----
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await park()
  await shot(page, 'cmrr-measurements', CARD)
  out('table:', await page.locator('[data-cmrr-measurements]').innerText())

  // ---- save, History ----
  await page.getByRole('button', { name: /Save CMRR result/ }).click()
  await page.waitForTimeout(700)
  await page.locator('dialog[open] input[type="text"]').first().fill('Simulator CMRR, defaults')
  await page.locator('dialog[open]').getByRole('button', { name: /^Save$/ }).click()
  await page.waitForTimeout(1200)
  await openTab(page, 'History')
  await scrollDrawerIntoView(page, 'History')
  await park()
  await shot(page, 'cmrr-history', CARD)
  out('history:', await page.locator('body').innerText().then((t) => t.slice(t.indexOf('History'), t.indexOf('History') + 400)))
} finally {
  await api('POST', '/api/device/sim-profile', { dut: 'StraightWire' }).catch(() => {})
  await browser.close()
}
