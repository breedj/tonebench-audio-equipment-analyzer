import { start, openRail, selectBy, fillBy, single, press, closeFlyout, openTab } from './m-pz-lib.mjs'
const { browser, page } = await start({ dut: 'ButterworthLowPass' })
try {
  await openRail(page, 'Alt+1')
  await selectBy(page, 'Span (Hz)', '24000')
  await fillBy(page, 'Averages', 4)
  await closeFlyout(page)
  console.log('single', await single(page))
  await press(page, 'P/Z', 'radio')
  await openRail(page, 'Alt+3')
  await page.screenshot({ path: 'out/pz-e6-range.png' })
  await closeFlyout(page)
  await page.locator('[aria-label="Surface"]').count().then((n) => console.log('surface groups', n))
  await press(page, '|H(s)|', 'radio')
  console.log(await page.locator('[aria-label="Surface"]').first().evaluate((e) => e.outerHTML.slice(0, 600)))
} finally { await browser.close() }
