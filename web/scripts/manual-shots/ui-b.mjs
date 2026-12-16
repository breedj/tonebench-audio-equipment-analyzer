import { launch, shot, scrollTopOf, cardBox } from './lib.mjs'
import { setupFft, single, closeFlyout, openTab, showAllHistory } from './state.mjs'

const { browser, page } = await launch()
await setupFft(page)
await single(page)
// Park the pointer away from everything.
await page.mouse.move(800, 860)

// F1: the whole screen.
await shot(page, 'ui-overview', { x: 0, y: 0, width: 1600, height: 900 })
// F2: the header strip.
await shot(page, 'ui-header', { x: 0, y: 0, width: 1600, height: 58 })
// F8: the measurement bar.
await shot(page, 'ui-measurement-bar', { x: 246, y: 58, width: 1354, height: 56 })
// F21: the status bar.
await shot(page, 'ui-status-bar', { x: 0, y: 822, width: 1600, height: 78 })

// F13: the chart card's three rows, with the cursor on the 2 kHz harmonic.
await openTab(page, 'History')
await showAllHistory(page)
await scrollTopOf(page, 'Stopped')
const card = await cardBox(page, 'Stopped')
console.log('card', JSON.stringify(card))
await page.mouse.move(card.x + 520, card.y + 280)
await page.waitForTimeout(400)
await shot(page, 'ui-chart-card', { x: card.x, y: card.y, width: card.width, height: 112 })

// F14: Set axis.
await page.mouse.move(800, 860)
await page.getByRole('button', { name: /Set axis/ }).first().click()
await page.waitForTimeout(500)
await shot(page, 'ui-set-axis', { x: 560, y: 124, width: 1030, height: 430 })
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// F15: the View menu.
await page.getByRole('button', { name: /^View$/ }).first().click()
await page.waitForTimeout(500)
await shot(page, 'ui-view-menu', { x: 560, y: 124, width: 1030, height: 520 })
await page.keyboard.press('Escape')
await browser.close()
