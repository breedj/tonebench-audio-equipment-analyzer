// The demo bench state ("S0") every screenshot starts from.
import { openApp, selectMeasurement } from './lib.mjs'

export async function closeFlyout(page) {
  await page.keyboard.press('Escape')
  await page.waitForTimeout(450)
}

/** Waits until a running capture has finished (the status strip leaves Acquiring / Single capture). */
export async function waitIdle(page, ms = 20000) {
  const start = Date.now()
  await page.waitForTimeout(600)
  while (Date.now() - start < ms) {
    const t = await page.locator('body').innerText()
    if (!/Acquiring|Single capture/.test(t)) return
    await page.waitForTimeout(250)
  }
  throw new Error('capture did not finish')
}

async function setSelect(page, optionText, label) {
  await page.locator('select').filter({ has: page.locator('option', { hasText: optionText }) }).first().selectOption({ label })
}

/**
 * The FFT screen as the manual's examples have it: one 1 kHz tone at -20 dBV on the left output,
 * 48 kHz, 32768 points, Hann, 8 linear averages. Leaves every panel closed.
 */
export async function setupFft(page) {
  // Panels pinned or moved by an earlier capture would change every picture after it.
  await fetch(`http://${process.env.SHOTS_HOST ?? '127.0.0.1'}:8399/api/config/rail-pins`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"kinds":{}}' })
  await openApp(page)
  await selectMeasurement(page, 'FFT 1 kHz loopback')
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(600)
  const level = page.locator('input[placeholder="Level"]').first()
  await level.fill('-20')
  await level.press('Tab')
  await closeFlyout(page)
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  await setSelect(page, '48000 Hz', '48000 Hz')
  await setSelect(page, '32768', '32768')
  await page.waitForTimeout(300)
  await closeFlyout(page)
}

/** Press Single and wait for the held spectrum. */
export async function single(page) {
  await page.getByRole('button', { name: 'Single', exact: true }).click()
  await waitIdle(page)
  await page.waitForTimeout(700)
}

/** Saves the spectrum on screen as a result with the given name. */
export async function saveResult(page, name) {
  await page.getByRole('button', { name: /Save measurement result/ }).click()
  await page.waitForTimeout(700)
  const box = page.locator('dialog[open] input[type="text"]').first()
  await box.fill(name)
  await page.locator('dialog[open]').getByRole('button', { name: /^Save$/ }).click()
  await page.waitForTimeout(900)
}

/** Opens the results drawer on a tab, whatever state the drawer was left in (a click toggles it). */
export async function openTab(page, name) {
  const tab = page.getByRole('tab', { name: new RegExp(name) }).first()
  const selected = (await tab.getAttribute('aria-selected')) === 'true'
  const open = await page.getByRole('button', { name: 'Close results' }).isVisible().catch(() => false)
  if (!(selected && open)) await tab.click()
  await page.waitForTimeout(700)
}

/** Ticks every stored result's eye in the History tab. */
export async function showAllHistory(page) {
  const eyes = page.getByRole('button', { name: /^Show .* on the chart$/ })
  while (await eyes.count()) {
    await eyes.first().click()
    await page.waitForTimeout(500)
  }
  await page.waitForTimeout(700)
}
