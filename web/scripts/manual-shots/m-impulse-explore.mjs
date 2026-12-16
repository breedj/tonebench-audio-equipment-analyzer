// Exploration for the impulse-response manual page.
import { launch, openApp, selectMeasurement, api, OUT, API } from './lib.mjs'
import { openTab } from './state.mjs'

async function waitDone(page, ms = 120000) {
  const t0 = Date.now()
  await page.waitForTimeout(800)
  while (Date.now() - t0 < ms) {
    if (await page.getByRole('button', { name: 'Single', exact: true }).isEnabled()) return
    await page.waitForTimeout(300)
  }
  throw new Error('run did not finish')
}
const base = {
  frequencySpanHz: 24000, resolutionMultiplier: 2, levelMode: 'GeneratorVoltage', levelValue: -10, levelUnit: 'Dbv',
  smoothingDenominator: 24, averageCount: 2, referenceMode: 'None', referenceCalibrationId: null,
  gatePreMs: 1, gatePostMs: 20, gateWindow: 'Hann', extractHarmonics: true, maxHarmonicOrder: 5,
  chirpStartHz: 2, stimulus: 'Chirp', noiseCutoffHz: 5, loadOhms: 8, correctClockDrift: true, generatorAmpDbv: null,
}
async function add(projectId, name, over) {
  const r = await fetch(API + `/api/projects/${projectId}/measurement-types`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'ImpulseResponse', name, notes: null, paramsJson: JSON.stringify({ ...base, ...over }) }),
  })
  if (!r.ok) throw new Error(await r.text())
}
const dut = (d) => api('POST', '/api/device/sim-profile', {
  noiseEnabled: true, humEnabled: false, harmonicsEnabled: true, dut: d, crosstalkEnabled: false, outputStage: 'None', load: 'Open', externalSource: 'None' })

const { browser, page, ids } = await launch({ reset: true, height: 1250 })
try {
  await add(ids.projectId, 'Loudspeaker', {})
  await dut('Loudspeaker')
  await openApp(page)
  await selectMeasurement(page, 'Loudspeaker')
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Single', exact: true }).click()
  await waitDone(page)
  console.log('run seconds', (Date.now() - t0) / 1000)
  await page.waitForTimeout(1500)
  await page.mouse.move(800, 1230)
  await openTab(page, 'Measurement')
  await page.screenshot({ path: `${OUT}/x-imp-A-meas.png` })
  await openTab(page, 'Acoustics')
  await page.screenshot({ path: `${OUT}/x-imp-A-acoustics.png` })
  await page.locator('select[aria-label="View"]').selectOption({ label: 'Gated response' })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${OUT}/x-imp-A-gated.png` })
  await page.locator('select[aria-label="View"]').selectOption({ label: 'Harmonics' })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${OUT}/x-imp-A-harm.png` })
} finally {
  await browser.close()
}
