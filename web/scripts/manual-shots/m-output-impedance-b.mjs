// Output impedance page, examples 3 and 4 (simulator). Run: node m-output-impedance-b.mjs
//   3  A tube amplifier's output stage (Zout 2 ohm + 0.3 mH), Load 8 ohm then 4 ohm: magnitude only, then referenced.
//   4  Zout None (an ideal source): every point is below the resolution, and the Measurements tab says so.
import { launch, shot, addMeasurement, openApp, selectMeasurement, api } from './lib.mjs'
import { closeFlyout } from './state.mjs'
import { CARD, helpers, profile } from './m-output-impedance-lib.mjs'

const { browser, page, ids } = await launch({ reset: true })
const { out, park, press, waitBanner, waitFinished, readings, measurementsTab, setBox } = helpers(page)
const STEPS = process.env.STEPS ?? '2'

async function autofit() {
  await page.getByRole('button', { name: /^Autofit$/ }).first().click()
  await page.waitForTimeout(900)
  await park()
}

async function run(secondLoad) {
  await api('POST', '/api/device/sim-profile', { load: 'EightOhms' })
  await press('Run sweep')
  await waitBanner()
  await api('POST', '/api/device/sim-profile', { load: secondLoad })
  await press('Continue')
  await waitFinished()
  await park()
}

try {
  await profile({ outputStage: 'TubeAmp', load: 'EightOhms' })
  await addMeasurement(ids.projectId, 'OutputImpedance', 'Output impedance')
  await openApp(page)
  await selectMeasurement(page, 'Output impedance')
  await park()
  await page.waitForTimeout(800)

  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await setBox('Steps per octave', STEPS)
  await closeFlyout(page)

  // ---- 3a. tube amplifier, magnitude only ----
  await run('FourOhms')
  await autofit()
  await shot(page, 'output-impedance-tube-magnitude', CARD)
  await readings()
  await measurementsTab('output-impedance-tube-magnitude-measurements')
  await page.getByRole('tab', { name: /Measurements/ }).first().click()
  await page.waitForTimeout(500)

  // ---- 3b. tube amplifier, referenced ----
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await page.locator('label', { hasText: 'Right channel is reference' }).click()
  await closeFlyout(page)
  await run('FourOhms')
  const phaseChip = page.getByRole('button', { name: 'Phase', exact: true }).first()
  if (await phaseChip.count()) {
    if ((await phaseChip.getAttribute('aria-pressed')) !== 'true') await phaseChip.click()
    await page.waitForTimeout(700)
  }
  await autofit()
  await park()
  await shot(page, 'output-impedance-tube-referenced', CARD)
  await readings()
  await measurementsTab('output-impedance-tube-referenced-measurements')
  await page.getByRole('tab', { name: /Measurements/ }).first().click()
  await page.waitForTimeout(500)

  if (process.env.SKIP_NONE === '1') throw new Error('skip none (not an error)')
  // ---- 4. Zout None ----
  await api('POST', '/api/device/sim-profile', { outputStage: 'None' })
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await page.locator('label', { hasText: 'Right channel is reference' }).click()
  await closeFlyout(page)
  await run('FourOhms')
  await shot(page, 'output-impedance-none', CARD)
  await readings()
  await measurementsTab('output-impedance-none-measurements')
} finally {
  await profile({ outputStage: 'None', load: 'Open' }).catch(() => {})
  await browser.close()
}
