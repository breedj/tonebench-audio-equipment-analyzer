// Frequency response page, set B: the DSP processor (removed delay), the phono stage against RIAA, the oscillating DUT (coherence).
import { checkbox, textbox, start, openRail, selectBy, fillBy, single, autofit, strip, shotChart, press, closeFlyout, openTab, scrollDrawerIntoView, setDut, scrollAllTop } from './m-fr-lib.mjs'

const { browser, page } = await start({ dut: 'DigitalProcessor' })
const log = (...a) => console.log(...a)
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    console.log('STEP FAILED', name, String(e.message).slice(0, 300))
    await page.screenshot({ path: `out/fr-fail-${name}.png` })
  }
}
async function measText(label) {
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await page.waitForTimeout(700)
  const txt = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  const i = txt.indexOf('Corners are measured')
  log(label, txt.slice(i, i + 1100))
  await scrollAllTop(page)
}
try {
  // ---- DSP processor, 12 ms ----
  await step('dsp', async () => {
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Span (Hz)', '24000')
    await fillBy(page, 'Averages', 4)
    await closeFlyout(page)
    await openRail(page, 'Alt+4')
    await page.getByRole('button', { name: 'Gain (dB)', exact: true }).click()
    await selectBy(page, 'Delay', 'Group delay')
    await closeFlyout(page)
    log('single dsp:', await single(page))
    log('strip dsp:', await strip(page))
    await press(page, 'Phase')
    await autofit(page)
    await shotChart(page, 'fr-dsp-delay-removed')
    await measText('MEAS dsp removed:')
  })
  await step('dsp-restored', async () => {
    await openRail(page, 'Alt+4')
    const restore = checkbox(page, 'Restore removed delay')
    await restore.check({ force: true })
    await closeFlyout(page)
    await page.waitForTimeout(600)
    await autofit(page)
    await shotChart(page, 'fr-dsp-delay-restored')
    await measText('MEAS dsp restored:')
  })

  // ---- Phono RIAA against the RIAA target ----
  await step('riaa', async () => {
    await setDut('PhonoRiaa')
    await openRail(page, 'Alt+4')
    await checkbox(page, 'Restore removed delay').uncheck({ force: true })
    await selectBy(page, 'Delay', 'None')
    await selectBy(page, 'Target', 'RIAA playback')
    await page.waitForTimeout(500)
    await page.screenshot({ path: 'out/fr-b-target-panel.png' })
    await closeFlyout(page)
    await press(page, 'Phase') // phase off again
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Set generator by', 'Input voltage')
    await fillBy(page, 'Amplitude', -20)
    await page.screenshot({ path: 'out/fr-b-settings-input.png' })
    await closeFlyout(page)
    log('single riaa:', await single(page))
    log('strip riaa:', await strip(page))
    await autofit(page)
    await shotChart(page, 'fr-riaa-deviation')
    await measText('MEAS riaa:')
  })
  await step('riaa-overlay', async () => {
    await openRail(page, 'Alt+4')
    await page.getByRole('button', { name: 'Overlay', exact: true }).click()
    await closeFlyout(page)
    await autofit(page)
    await shotChart(page, 'fr-riaa-overlay')
    // and back to no target for what follows
    await openRail(page, 'Alt+4')
    await selectBy(page, 'Target', 'None')
    await closeFlyout(page)
  })

  // ---- Oscillating DUT: coherence ----
  await step('osc1', async () => {
    await setDut('Oscillating')
    await openRail(page, 'Alt+1')
    await fillBy(page, 'Averages', 1)
    await closeFlyout(page)
    await openRail(page, 'Alt+4')
    await page.getByRole('button', { name: 'Gain (dB)', exact: true }).click()
    await closeFlyout(page)
    log('single osc1:', await single(page))
    const coh = page.getByRole('button', { name: 'Coherence', exact: true })
    if ((await coh.getAttribute('aria-pressed')) !== 'true') await coh.click()
    await autofit(page)
    await shotChart(page, 'fr-oscillating-1avg')
    await measText('MEAS osc 1 avg:')
  })
  await step('osc8', async () => {
    await openRail(page, 'Alt+1')
    await fillBy(page, 'Averages', 8)
    await closeFlyout(page)
    log('single osc8:', await single(page))
    await autofit(page)
    await shotChart(page, 'fr-oscillating-8avg')
    await measText('MEAS osc 8 avg:')
  })
} finally {
  await browser.close()
}
