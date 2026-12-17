// The Measurement microphones page: the Mic chip with its popover open, and the library dialog.
// Two example microphones from testbench/microphone, the first assigned to the left input only (the
// usual acoustic bench, so the chip is amber). The bench reset clears the library again.
import { api, launch, shot } from './lib.mjs'
import { setupFft, single } from './state.mjs'

const MIC_DIR = new URL('../../../testbench/microphone/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

const { browser, page } = await launch({ reset: true })
await api('POST', '/api/microphones/import', { path: `${MIC_DIR}example-mic.cal`, name: 'Example mic' })
await api('POST', '/api/microphones/import', { path: `${MIC_DIR}example-mic-phase.cal`, name: 'Example mic, with phase' })
await api('PUT', '/api/microphones/inputs', { enabled: true, left: 'Example mic', right: null })

await setupFft(page)
await single(page)

// 1. The chip, with its popover open: the bottom of the window, full width.
await page.locator('button[aria-label="Microphones"]').first().click()
await page.waitForTimeout(700)
const pop = await page.getByRole('button', { name: 'Manage microphones…' }).boundingBox()
console.log('popover button', JSON.stringify(pop))
const top = Math.max(0, Math.round(pop.y) - 300)
await shot(page, 'ui-microphone-chip', { x: 0, y: top, width: 1600, height: 900 - top })

// 2. The library dialog, at the dialog viewport.
await page.getByRole('button', { name: 'Manage microphones…' }).click()
await page.waitForTimeout(900)
await page.setViewportSize({ width: 1280, height: 800 })
await page.waitForTimeout(900)
await page.mouse.move(1270, 790)
const dlg = await page.locator('dialog[open]').first().boundingBox()
console.log('dialog', JSON.stringify(dlg))
await shot(page, 'ui-microphone-dialog', {
  x: Math.max(0, Math.round(dlg.x + dlg.width / 2 - 515)),
  y: Math.max(0, Math.round(dlg.y) - 20),
  width: 1030,
  height: Math.min(800 - Math.max(0, Math.round(dlg.y) - 20), Math.round(dlg.height + 40)),
})
await page.keyboard.press('Escape')

// Leave no microphone behind for the next capture.
await api('PUT', '/api/microphones/inputs', { enabled: false, left: null, right: null })
for (const name of ['Example mic', 'Example mic, with phase']) await api('DELETE', `/api/microphones?name=${encodeURIComponent(name)}`)
await browser.close()
