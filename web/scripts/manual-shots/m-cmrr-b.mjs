// The CMRR page's three failure/edge examples, on the simulator, 2 steps per octave to keep them short:
//
//   B1  Continue without re-cabling (the DUT stays on Straight wire): the "not re-cabled" warning.
//   B2  Common-mode level lowered (-60, -80 dBV) so the residue reaches the floor: bounds ringed, ">=".
//   B3  Output balanced (OUT+ and OUT-): the Sweep panel's note and the Measurements footer.
// About 3 minutes.
import { launch, shot, addMeasurement, openApp, selectMeasurement, api, scrollDrawerIntoView } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

const CARD = { x: 246, y: 58, width: 1354, height: 762 }
const PANEL = { x: 0, y: 58, width: 1600, height: 430 }

const { browser, page, ids } = await launch({ reset: true })
const out = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
try {
  await api('PUT', '/api/config/output-connection', { balanced: false })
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
  const setBox = async (label, value) => {
    const box = page.locator('label', { hasText: label }).locator('input').first()
    await box.fill(String(value))
    await box.press('Tab')
  }
  async function configure(steps, cm) {
    await page.keyboard.press('Alt+1')
    await page.waitForTimeout(600)
    await setBox('Steps per octave', steps)
    await setBox(/^\s*Common-mode level\s*$/, cm)
    await closeFlyout(page)
  }
  async function run(recable, tag) {
    await page.getByRole('button', { name: 'Run sweep', exact: true }).click()
    await waitBanner()
    if (recable) await api('POST', '/api/device/sim-profile', { dut: 'BalancedInputCommonMode' })
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await waitFinished()
    await park()
    const st = await api('GET', '/api/cmrr/status')
    out(tag + ' warning:', st.warning)
    out(tag + ' chips:', await page.locator('[data-cmrr-readouts]').innerText())
    out(tag + ' freqs:', st.curves.freqHz.map((f) => f.toFixed(1)).join(' '))
    out(tag + ' cmrr:', st.curves.left.differentialGainDb.map((d, i) => (d - st.curves.left.commonModeGainDb[i]).toFixed(1)).join(' '))
    out(tag + ' floored:', st.curves.left.floored.join(' '))
    out(tag + ' drive:', `${st.commonModeDriveDbv} balanced=${st.outputBalanced} ranges ${st.differentialInputRangeDbv}/${st.commonModeInputRangeDbv}`)
    return st
  }
  const clear = async () => {
    await page.getByRole('button', { name: 'Clear', exact: true }).first().click()
    await page.waitForTimeout(600)
  }

  // ---- B1: not re-cabled ----
  await configure(2, 0)
  await run(false, 'B1')
  await shot(page, 'cmrr-not-recabled', CARD)
  await clear()
  await api('POST', '/api/device/sim-profile', { dut: 'StraightWire' })

  // ---- B2: the floor ----
  for (const cm of [-60, -80]) {
    await configure(2, cm)
    await run(true, 'B2@' + cm)
    await shot(page, 'cmrr-floor' + cm, CARD)
    await clear()
    await api('POST', '/api/device/sim-profile', { dut: 'StraightWire' })
  }

  // ---- B3: balanced output ----
  await api('PUT', '/api/config/output-connection', { balanced: true })
  await page.waitForTimeout(1500)
  await configure(2, 0)
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await shot(page, 'cmrr-balanced-panel', PANEL)
  await closeFlyout(page)
  await run(true, 'B3')
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await park()
  await shot(page, 'cmrr-balanced', CARD)
  out('B3 table:', await page.locator('[data-cmrr-measurements]').innerText())
} finally {
  await api('PUT', '/api/config/output-connection', { balanced: false }).catch(() => {})
  await api('POST', '/api/device/sim-profile', { dut: 'StraightWire' }).catch(() => {})
  await browser.close()
}
