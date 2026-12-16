// The Monitor page's short examples.
//
//   Part 1: Warming amplifier (tau 60 s), defaults except Duration 1 min; right axis H2 on the left input
//           (shows that the right axis keeps its first scale), then the Measurements tab.
//   Part 2: Straight wire, Stimulus Generator off, Duration 0.5 min: only Level (the band's RMS) and Noise
//           density exist.
import { launch, api, addMeasurement, openApp, selectMeasurement, shot, scrollDrawerIntoView } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

async function waitFinished(page, t0) {
  for (;;) {
    const t = await page.locator('body').innerText()
    if (/Finished/.test(t)) return
    if (Date.now() - t0 > 120000) throw new Error('run did not finish')
    await page.waitForTimeout(1000)
  }
}
async function cardClip(page) {
  const strip = await page.locator('[data-chart-status-strip]').first().boundingBox()
  const plot = await page.locator('[data-monitor-plot]').boundingBox()
  return { x: strip.x, y: strip.y, width: strip.width, height: plot.y + plot.height - strip.y + 14 }
}
const chips = async (page) => (await page.locator('[data-monitor-readouts]').innerText()).replace(/\s+/g, ' ')

const { browser, page, ids } = await launch({ reset: true })
try {
  await addMeasurement(ids.projectId, 'Monitor', 'Short monitor')
  await api('POST', '/api/device/sim-profile', { dut: 'WarmingAmplifier' })
  await openApp(page)
  await selectMeasurement(page, 'Short monitor')

  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  const dur = page.locator('label', { hasText: 'Duration (min)' }).locator('input')
  await dur.fill('1')
  await dur.press('Tab')
  await closeFlyout(page)
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  await page.locator('label', { hasText: 'Right axis' }).locator('select').selectOption({ label: 'H2' })
  await page.getByLabel('Right input').uncheck()
  await closeFlyout(page)

  await page.getByRole('button', { name: 'Run', exact: true }).click()
  let t0 = Date.now()
  await page.waitForTimeout(8000)
  await waitFinished(page, t0)
  await page.waitForTimeout(1500)
  await page.mouse.move(800, 870)
  const clip = await cardClip(page)
  console.log('P1 chips', await chips(page))
  await shot(page, 'monitor-rightaxis-stale', clip)

  // Rebuild the chart by switching the right input on and off.
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(500)
  await page.getByLabel('Right input').check()
  await page.waitForTimeout(400)
  await page.getByLabel('Right input').uncheck()
  await page.waitForTimeout(400)
  await closeFlyout(page)
  await page.mouse.move(800, 870)
  await page.waitForTimeout(600)
  await shot(page, 'monitor-rightaxis-rebuilt', clip)

  // The Measurements tab with both inputs and no right axis.
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(500)
  await page.locator('label', { hasText: 'Right axis' }).locator('select').selectOption({ label: 'None' })
  await page.getByLabel('Right input').check()
  await closeFlyout(page)
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await page.mouse.move(800, 20)
  await page.waitForTimeout(500)
  const tab = await page.getByRole('tab', { name: /Measurements/ }).first().boundingBox()
  const panel = await page.locator('[data-monitor-measurements]').boundingBox()
  console.log('tab', JSON.stringify(tab), 'panel', JSON.stringify(panel))
  console.log('MEAS', (await page.locator('[data-monitor-measurements]').innerText()).replace(/\s+/g, ' '))
  const x = Math.max(0, panel.x - 20)
  await shot(page, 'monitor-measurements-tab', { x, y: Math.max(0, tab.y - 12), width: Math.min(1600 - x, 1240), height: Math.min(900 - Math.max(0, tab.y - 12), panel.y + panel.height - tab.y + 30) })
  await page.screenshot({ path: 'out/mx-short-after.png' })

  // Part 2: generator off on a straight wire.
  await api('POST', '/api/device/sim-profile', { dut: 'StraightWire' })
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await page.getByRole('button', { name: 'Generator off' }).click()
  await page.waitForTimeout(300)
  const dur2 = page.locator('label', { hasText: 'Duration (min)' }).locator('input')
  await dur2.fill('0.5')
  await dur2.press('Tab')
  await page.waitForTimeout(400)
  await shot(page, 'monitor-settings-off', { x: 246, y: 112, width: 1354, height: 718 })
  await closeFlyout(page)
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(500)
  await page.locator('label', { hasText: 'Right axis' }).locator('select').selectOption({ label: 'Noise density' })
  const opts = await page.locator('label', { hasText: 'Left axis' }).locator('option').allInnerTexts()
  console.log('figures offered with generator off:', opts.join(', '))
  await closeFlyout(page)
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  t0 = Date.now()
  await page.waitForTimeout(8000)
  await waitFinished(page, t0)
  await page.waitForTimeout(1500)
  await page.mouse.move(800, 870)
  console.log('P2 chips', await chips(page))
  const st = await api('GET', '/api/monitor/status')
  console.log('P2 readings', st.pointCount, 'L level', st.points.map((p) => p.left.levelDbv.toFixed(2)).join(' '))
  console.log('P2 L noise', st.points.map((p) => p.left.noiseDbvPerRootHz.toFixed(2)).join(' '))
  await openTab(page, 'Measurements')
  console.log('P2 MEAS', (await page.locator('[data-monitor-measurements]').innerText()).replace(/\s+/g, ' '))
  await page.getByRole('button', { name: /Close results/ }).click().catch(() => {})
  await page.waitForTimeout(500)
  await page.mouse.move(800, 870)
  await shot(page, 'monitor-generator-off', await cardClip(page))
} finally {
  await browser.close()
}
