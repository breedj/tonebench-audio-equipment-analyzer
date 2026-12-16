// The Monitor page's main example: the simulator's Warming amplifier (tau 60 s) watched for 2.5 minutes.
//
//   Tone 1 kHz, -20 dBV on both outputs, Interval 5 s, Duration 2.5 min, Record 32768 points, 4 averages
//   (the panel's defaults except the duration). Left axis Level, both inputs drawn, no right axis. Run takes about 2.5 minutes: start this script in the background.
import { launch, api, addMeasurement, openApp, selectMeasurement, shot } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

const { browser, page, ids } = await launch({ reset: true })
try {
  await addMeasurement(ids.projectId, 'Monitor', 'Warm-up monitor')
  await api('POST', '/api/device/sim-profile', { dut: 'WarmingAmplifier' })
  await openApp(page)
  await selectMeasurement(page, 'Warm-up monitor')
  await page.mouse.move(800, 870)

  // The settings panel, as the example sets it.
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await page.locator('label', { hasText: 'Duration (min)' }).locator('input').fill('2.5')
  await page.locator('label', { hasText: 'Duration (min)' }).locator('input').press('Tab')
  await page.waitForTimeout(500)
  await shot(page, 'monitor-settings', { x: 246, y: 112, width: 1354, height: 718 })
  await closeFlyout(page)

  // The figures panel, as it opens.
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(700)
  await page.waitForTimeout(400)
  await shot(page, 'monitor-figures', { x: 246, y: 112, width: 1354, height: 718 })
  await closeFlyout(page)

  await page.getByRole('button', { name: 'Run', exact: true }).click()
  const t0 = Date.now()
  await page.mouse.move(800, 870)
  await page.waitForTimeout(72000)
  const chipsMid = await page.locator('[data-monitor-readouts]').innerText()
  console.log('MID chips:', chipsMid.replace(/\s+/g, ' '))
  console.log('MID strip:', (await page.locator('[data-chart-status-strip]').first().innerText()).replace(/\s+/g, ' '))
  const strip = await page.locator('[data-chart-status-strip]').first().boundingBox()
  const plot = await page.locator('[data-monitor-plot]').boundingBox()
  const cardClip = { x: strip.x, y: strip.y, width: strip.width, height: plot.y + plot.height - strip.y + 14 }
  console.log('card', JSON.stringify(cardClip))
  await shot(page, 'monitor-midrun', cardClip)

  // Wait for the end.
  for (;;) {
    const t = await page.locator('body').innerText()
    if (/Finished/.test(t)) break
    if (Date.now() - t0 > 240000) throw new Error('run did not finish')
    await page.waitForTimeout(1000)
  }
  await page.waitForTimeout(1500)
  console.log('run took', ((Date.now() - t0) / 1000).toFixed(0), 's')
  await page.mouse.move(800, 870)
  console.log('END chips:', (await page.locator('[data-monitor-readouts]').innerText()).replace(/\s+/g, ' '))
  console.log('END strip:', (await page.locator('[data-chart-status-strip]').first().innerText()).replace(/\s+/g, ' '))
  const st = await api('GET', '/api/monitor/status')
  console.log('readings', st.pointCount, 'range steps', st.rangeSteps, 'retaken', st.discardedReadings, 'elapsed', st.elapsedS.toFixed(1), 'rangeDbv', st.inputRangeDbv)
  console.log('first', JSON.stringify(st.points[0]))
  console.log('last', JSON.stringify(st.points[st.points.length - 1]))
  console.log('times', st.points.map((p) => p.elapsedS.toFixed(1)).join(' '))
  console.log('L level', st.points.map((p) => p.left.levelDbv.toFixed(3)).join(' '))
  console.log('L h2', st.points.map((p) => p.left.h2Dbc.toFixed(2)).join(' '))
  console.log('L thd', st.points.map((p) => p.left.thdPercent.toFixed(4)).join(' '))
  console.log('R level', st.points.map((p) => p.right.levelDbv.toFixed(3)).join(' '))

  await shot(page, 'monitor-warmup-tol005', cardClip)

  // The tolerance 0.2 dB, then 0.5 dB: the same readings, read again.
  for (const tol of ['0.2', '0.5']) {
    await page.keyboard.press('Alt+2')
    await page.waitForTimeout(600)
    const box = page.getByLabel('Settle tolerance, Level')
    await box.fill(tol)
    await box.press('Tab')
    await page.waitForTimeout(500)
    if (tol === '0.5') await shot(page, 'monitor-figures-tol', { x: 246, y: 112, width: 1354, height: 718 })
    await closeFlyout(page)
    await page.mouse.move(800, 870)
    await page.waitForTimeout(400)
    console.log(`TOL ${tol} chips:`, (await page.locator('[data-monitor-readouts]').innerText()).replace(/\s+/g, ' '))
    await shot(page, `monitor-warmup-tol${tol.replace('.', '')}`, cardClip)
  }

  // The Measurements tab.
  await openTab(page, 'Measurements')
  await page.mouse.move(800, 870)
  console.log('MEASUREMENTS:', (await page.locator('[data-monitor-measurements]').innerText()).replace(/\s+/g, ' '))
  const drawer = await page.locator('[data-monitor-measurements]').boundingBox()
  console.log('drawer', JSON.stringify(drawer))
  await page.screenshot({ path: 'out/mx-after-drawer.png' })

  // THD on the left axis, both inputs drawn, no right axis.
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  await closeFlyout(page)
  await page.getByLabel('Figure on the chart').selectOption({ label: 'THD' })
  await page.waitForTimeout(600)
  await page.mouse.move(800, 870)
  console.log('THD chips:', (await page.locator('[data-monitor-readouts]').innerText()).replace(/\s+/g, ' '))
  await shot(page, 'monitor-thd', cardClip)
  await page.screenshot({ path: 'out/mx-after-thd.png' })
} finally {
  await browser.close()
}
