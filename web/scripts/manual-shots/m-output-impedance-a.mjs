// Output impedance page, examples 1 and 2 (simulator). Run: node m-output-impedance-a.mjs
//   1  The Sweep panel at its defaults, then the pause (banner + Continue), then the finished run.
//      Straight wire DUT, Zout 0.03 ohm + 1.5 uH (SolidState), Load 8 ohm then 4 ohm, magnitude only.
//   2  The same run with Right channel is reference on: the coil shows, and the phase is drawn.
import { launch, shot, addMeasurement, openApp, selectMeasurement, api } from './lib.mjs'
import { closeFlyout } from './state.mjs'
import { CARD, PANEL, helpers, profile } from './m-output-impedance-lib.mjs'

const { browser, page, ids } = await launch({ reset: true })
const { out, park, press, waitBanner, waitFinished, readings, measurementsTab, strip } = helpers(page)
try {
  await profile({ outputStage: 'SolidState', load: 'EightOhms' })
  await addMeasurement(ids.projectId, 'OutputImpedance', 'Output impedance')
  await openApp(page)
  await selectMeasurement(page, 'Output impedance')
  await park()
  await page.waitForTimeout(800)

  // ---- the Sweep panel at its defaults ----
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(800)
  await shot(page, 'output-impedance-panel', PANEL)
  out('panel footer:', await page.locator('body').innerText().then((t) => t.slice(t.indexOf('Analysis:'), t.indexOf('Analysis:') + 160)))
  await closeFlyout(page)

  // ---- 1. magnitude only ----
  const t0 = Date.now()
  await press('Run sweep')
  await waitBanner()
  console.log('first pass took', ((Date.now() - t0) / 1000).toFixed(1), 's')
  await page.waitForTimeout(800)
  await park()
  await shot(page, 'output-impedance-pause', CARD)
  out('banner:', await page.locator('[data-output-impedance-waiting]').innerText())
  out('strip at pause:', await strip())
  // The bench's load change: 8 ohm out, 4 ohm in.
  await api('POST', '/api/device/sim-profile', { load: 'FourOhms' })
  await press('Continue')
  await waitFinished()
  console.log('whole run took', ((Date.now() - t0) / 1000).toFixed(1), 's')
  await park()
  await shot(page, 'output-impedance-magnitude', CARD)
  await readings()
  const st = await api('GET', '/api/output-impedance/status')
  out('status:', JSON.stringify({ ...st, trace: undefined }))
  await measurementsTab('output-impedance-measurements')
  await page.getByRole('tab', { name: /Measurements/ }).first().click() // close the drawer
  await page.waitForTimeout(500)

  // ---- 2. referenced ----
  await api('POST', '/api/device/sim-profile', { load: 'EightOhms' })
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await page.locator('label', { hasText: 'Right channel is reference' }).click()
  await page.waitForTimeout(300)
  await closeFlyout(page)
  await press('Run sweep')
  await waitBanner()
  await api('POST', '/api/device/sim-profile', { load: 'FourOhms' })
  await press('Continue')
  await waitFinished()
  await park()
  // show the phase in the legend row
  const phaseChip = page.getByRole('button', { name: 'Phase', exact: true }).first()
  if (await phaseChip.count()) {
    if ((await phaseChip.getAttribute('aria-pressed')) !== 'true') await phaseChip.click()
    await page.waitForTimeout(700)
  }
  await park()
  await shot(page, 'output-impedance-referenced', CARD)
  await readings()
  const st2 = await api('GET', '/api/output-impedance/status')
  out('status2:', JSON.stringify({ ...st2, trace: undefined }))
  await measurementsTab('output-impedance-referenced-measurements')
} finally {
  await profile({ outputStage: 'None', load: 'Open' }).catch(() => {})
  await browser.close()
}
