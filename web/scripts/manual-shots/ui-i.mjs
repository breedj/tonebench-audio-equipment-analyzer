import { launch, shot, scrollAllTop } from './lib.mjs'
import { setupFft, single } from './state.mjs'

const API = 'http://127.0.0.1:8399'
// A result and a measurement in the trash, so the Trash button counts two.
await fetch(`${API}/api/measurements/1`, { method: 'DELETE' })
await fetch(`${API}/api/measurement-types/2`, { method: 'DELETE' })

const { browser, page } = await launch()
await setupFft(page)
await single(page)

// Autosave off, so a changed setting stays unsaved and the red dot shows.
await page.getByRole('button', { name: 'Configuration' }).first().click()
await page.waitForTimeout(700)
const auto = page.getByLabel('Autosave measurement settings')
if (await auto.isChecked()) await auto.uncheck()
await page.getByRole('button', { name: 'Close', exact: true }).last().click()
await page.waitForTimeout(500)

await page.keyboard.press('Alt+2')
await page.waitForTimeout(500)
await page.locator('select').filter({ has: page.locator('option', { hasText: '65536' }) }).first().selectOption({ label: '16384' })
await page.keyboard.press('Escape')
await page.waitForTimeout(700)
await page.mouse.move(700, 880)
await scrollAllTop(page)
await shot(page, 'ui-sidebar-pinned', { x: 0, y: 0, width: 1030, height: 900 })

// The trash view.
await page.getByRole('button', { name: /^Trash/ }).first().click()
await page.waitForTimeout(900)
await page.mouse.move(700, 880)
await shot(page, 'ui-trash', { x: 246, y: 56, width: 1354, height: 330 })

// Autosave back on for every later capture.
await page.getByRole('button', { name: 'Configuration' }).first().click()
await page.waitForTimeout(700)
const auto2 = page.getByLabel('Autosave measurement settings')
if (!(await auto2.isChecked())) await auto2.check()
await browser.close()
