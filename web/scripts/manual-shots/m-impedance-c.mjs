// Impedance page, set C: import of an AC simulation ("Modelled driver.raw", made by m-impedance-makeraw.mjs) drawn over
// the simulator's loudspeaker fixture. Needs `node m-impedance-makeraw.mjs` first.
// Run: node m-impedance-c.mjs
import { start, setDut, openRail, closeFlyout, selectBy, single, autofit, strip, shotChart, press, bodyText, openTab, scrollDrawerIntoView, scrollAllTop, shot, OUT } from './m-impedance-lib.mjs'

const { browser, page } = await start({ dut: 'ImpedanceLoudspeaker' })
const log = (...a) => console.log(...a)
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    console.log('STEP FAILED', name, String(e.message).slice(0, 400))
    await page.screenshot({ path: `${OUT}/imp-c-fail-${name}.png` })
  }
}
const DIR = 'C:\\Users\\Public\\Tonebench demo'
try {
  await step('setup', async () => {
    await openRail(page, 'Alt+3')
    await page.getByLabel('Use the global calibration').uncheck({ force: true })
    await page.waitForTimeout(500)
    await page.getByLabel('Subtract for the leads').selectOption({ label: 'Nothing' })
    await closeFlyout(page)
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Smoothing', 'None')
    await closeFlyout(page)
    log('single took', await single(page), 's')
    await autofit(page)
  })
  await step('import', async () => {
    await openTab(page, 'History')
    await page.getByRole('button', { name: /Import sim/ }).first().click()
    await page.waitForTimeout(1200)
    const box = page.locator('dialog[open] input[type="text"], [role=dialog] input[type="text"]').first()
    await box.fill(DIR)
    await box.press('Enter')
    await page.waitForTimeout(1500)
    await page.getByText('Modelled driver.raw', { exact: true }).first().click()
    await page.waitForTimeout(500)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    await page.waitForTimeout(3000)
    await page.screenshot({ path: `${OUT}/imp-c-dialog-full.png` })
    log('dialog:', (await bodyText(page)).slice(0, 1500))
  })
  await step('dialog-shot', async () => {
    const box = await page.evaluate(() => {
      const h = [...document.querySelectorAll('h2')].find((e) => e.textContent.includes('Import simulated impedance'))
      for (let n = h; n; n = n.parentElement) {
        const r = n.getBoundingClientRect()
        if (r.width >= 700 && r.height >= 300) return { x: r.x, y: r.y, width: r.width, height: r.height }
      }
      return null
    })
    log('dialog box', JSON.stringify(box))
    if (box) await shot(page, 'impedance-import-dialog', { x: Math.max(0, box.x - 24), y: Math.max(0, box.y - 24), width: Math.min(1600, box.width + 48), height: Math.min(1100, box.height + 48) }, { minWidth: 800 })
  })
  await step('do-import', async () => {
    await page.getByRole('button', { name: /^Import$/ }).click()
    await page.waitForTimeout(3000)
    await page.screenshot({ path: `${OUT}/imp-c-after-import.png` })
    log('after:', (await bodyText(page)).slice(0, 600))
  })
  await step('show', async () => {
    const eyes = page.getByRole('button', { name: /^Show .* on the chart$/ })
    log('eyes', await eyes.count())
    while (await eyes.count()) {
      await eyes.first().click()
      await page.waitForTimeout(600)
    }
    await autofit(page)
    await page.mouse.move(800, 1090)
    await shotChart(page, 'impedance-import-overlay')
    await page.screenshot({ path: `${OUT}/imp-c-overlay-full.png` })
    await openTab(page, 'Readings')
    await page.locator('label', { hasText: 'Device under test' }).locator('select').first().selectOption({ label: 'Loudspeaker' })
    await page.waitForTimeout(800)
    await scrollDrawerIntoView(page, 'Readings')
    await page.screenshot({ path: `${OUT}/imp-c-readings-full.png` })
    const t = await bodyText(page)
    const i = t.indexOf('Device under test')
    log('READINGS:', t.slice(i, i + 3000))
  })
} finally {
  await setDut('StraightWire').catch(() => {})
  await browser.close()
}
