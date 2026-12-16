// Helpers shared by the THD-vs-amplitude manual captures (m-thd-amplitude-*.mjs).
import { launch, api, addMeasurement, openApp, selectMeasurement, cardBox, scrollTopOf } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

export const NAME = 'THD vs amplitude'

/** Opens the app on a fresh THD-vs-amplitude measurement with the simulator on this DUT. */
export async function start({ dut, height = 1400, sim = {} }) {
  const bench = await launch({ reset: true, width: 1600, height })
  await api('POST', '/api/device/sim-profile', { noiseEnabled: true, humEnabled: false, harmonicsEnabled: true, dut, crosstalkEnabled: false, outputStage: 'None', load: 'Open', externalSource: 'None', ...sim })
  await addMeasurement(bench.ids.projectId, 'ThdVsAmplitude', NAME)
  await openApp(bench.page)
  await selectMeasurement(bench.page, NAME)
  return bench
}

/** Fills a labelled box of the Sweep panel (which has to be open). */
export async function fillField(page, label, value) {
  const box = page.getByLabel(label, { exact: true }).first()
  await box.fill(String(value))
  await box.press('Tab')
}

export async function openSweepPanel(page) {
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
}

/** Presses Run sweep and waits until the bar shows Run sweep again. Returns the seconds it took. */
export async function runSweep(page, maxMs = 200000) {
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Run sweep', exact: true }).click()
  await page.waitForTimeout(1500)
  const run = page.getByRole('button', { name: 'Run sweep', exact: true })
  while (Date.now() - t0 < maxMs) {
    if (await run.isEnabled().catch(() => false)) break
    await page.waitForTimeout(500)
  }
  await page.waitForTimeout(1200)
  return (Date.now() - t0) / 1000
}

/** The chart card box (the card that holds the status strip), taken from the Distortion title. */
export async function chartCard(page) {
  await scrollTopOf(page, 'Distortion vs output voltage').catch(() => {})
  return cardBox(page, 'Run sweep', 1200).catch(() => null)
}

export { closeFlyout, openTab }
