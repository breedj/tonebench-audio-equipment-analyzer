// Impedance page, set D: the 6 ohm + 1 mH coil on the complex plane, the 47 uF capacitor, and a stepped sine of the loudspeaker.
// No overlays: each picture is a clean single run. The global calibration is switched OFF for the measurement.
// Run: node m-impedance-d.mjs   (about 4 minutes)
import { start, setDut, openRail, closeFlyout, selectBy, fillBy, single, waitDone, autofit, strip, shotChart, press, bodyText, openTab, scrollDrawerIntoView, scrollAllTop, shot, OUT } from './m-impedance-lib.mjs'

const { browser, page } = await start({ dut: 'ImpedanceReactive' })
const log = (...a) => console.log(...a)
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    console.log('STEP FAILED', name, String(e.message).slice(0, 400))
    await page.screenshot({ path: `${OUT}/imp-d-fail-${name}.png` })
  }
}
const chips = async () => (await page.locator('[data-chart-status-strip]').first().locator('xpath=..').innerText()).replace(/\s+/g, ' ').slice(0, 300)
async function setDutType(label) {
  await page.locator('label', { hasText: 'Device under test' }).locator('select').first().selectOption({ label })
  await page.waitForTimeout(700)
}
async function readingsText(len = 2000) {
  const t = await bodyText(page)
  const i = t.indexOf('Device under test')
  return t.slice(i, i + len)
}
/** The Readings drawer, from its tab strip down to the bottom of the card column. */
async function shotReadings(name) {
  await openTab(page, 'Readings')
  await scrollDrawerIntoView(page, 'Readings')
  await page.waitForTimeout(600)
  const box = await page.evaluate(() => {
    const tab = document.getElementById('drawer-tab-readings')
    for (let n = tab; n; n = n.parentElement) {
      const r = n.getBoundingClientRect()
      if (r.width > 1000 && r.height > 200) return { x: r.x, y: r.y, width: r.width, height: r.height }
    }
    return null
  })
  log('readings box', JSON.stringify(box))
  if (box) await shot(page, name, { x: box.x - 2, y: Math.max(0, box.y - 2), width: box.width + 4, height: Math.min(box.height + 4, 1100 - Math.max(0, box.y - 2) - 70) })
  await scrollAllTop(page)
}
try {
  await step('setup', async () => {
    await openRail(page, 'Alt+3')
    await page.getByLabel('Use the global calibration').uncheck({ force: true })
    await page.waitForTimeout(500)
    await page.getByLabel('Subtract for the leads').selectOption({ label: 'Nothing' })
    await closeFlyout(page)
  })

  // ---- the coil on the complex plane
  await step('coil', async () => {
    log('single took', await single(page), 's')
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Smoothing', '1/12')
    await closeFlyout(page)
    log('single 1/12 took', await single(page), 's')
    await openTab(page, 'Readings')
    await setDutType('Inductor')
    await openRail(page, 'Alt+5')
    await fillBy(page, 'To', '3000')
    await closeFlyout(page)
    await press(page, 'Complex plane', 'radio').catch(async () => press(page, 'Complex plane'))
    await page.waitForTimeout(800)
    await page.mouse.move(800, 1090)
    await page.screenshot({ path: `${OUT}/imp-d-coil-full.png` })
    await shotChart(page, 'impedance-plane-coil')
    log('chips coil:', await chips())
    await press(page, '|Z| + phase', 'radio').catch(async () => press(page, '|Z| + phase'))
    await autofit(page)
    await page.screenshot({ path: `${OUT}/imp-d-coil-bode-full.png` })
    await shotReadings('impedance-coil-readings')
    log('COIL:', await readingsText())
  })

  // ---- the capacitor, log scale
  await step('capacitor', async () => {
    await setDut('ImpedanceCapacitive')
    log('single took', await single(page), 's')
    await setDutType('Capacitor')
    await openRail(page, 'Alt+5')
    await page.getByLabel('Scale').first().selectOption({ label: 'Logarithmic' })
    await closeFlyout(page)
    await autofit(page)
    log('chips cap:', await chips())
    await shotChart(page, 'impedance-capacitor')
    await shotReadings('impedance-capacitor-readings')
    log('CAP:', await readingsText())
    await openRail(page, 'Alt+5')
    await page.getByLabel('Scale').first().selectOption({ label: 'Linear' })
    await closeFlyout(page)
  })

  // ---- the loudspeaker by stepped sine
  await step('stepped', async () => {
    await setDut('ImpedanceLoudspeaker')
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Stimulus', 'Stepped sine')
    await page.waitForTimeout(500)
    await fillBy(page, 'Sweep from', '10')
    await fillBy(page, 'To', '1000')
    await fillBy(page, 'Steps per octave', '8')
    await page.screenshot({ path: `${OUT}/imp-d-stepped-panel.png` })
    log('panel:', (await bodyText(page)).slice((await bodyText(page)).indexOf('Analysis'), (await bodyText(page)).indexOf('Analysis') + 200))
    await closeFlyout(page)
    await setDutType('Loudspeaker')
    await page.getByRole('button', { name: 'Run sweep', exact: true }).click()
    log('stepped took', await waitDone(page, 400000), 's')
    log('strip:', await strip(page))
    await autofit(page)
    log('chips stepped:', await chips())
    await shotChart(page, 'impedance-speaker-stepped')
    await shotReadings('impedance-speaker-stepped-readings')
    log('STEPPED:', await readingsText())
  })
} finally {
  await setDut('StraightWire').catch(() => {})
  await browser.close()
}
