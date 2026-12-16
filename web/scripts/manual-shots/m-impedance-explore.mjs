// Exploration only: the Impedance screen against the simulator's 8 ohm fixture, every flyout once.
import { start, openRail, closeFlyout, single, strip, bodyText, OUT } from './m-impedance-lib.mjs'

const { browser, page } = await start({ dut: 'ImpedanceResistive' })
const log = (...a) => console.log(...a)
try {
  for (const [key, name] of [['Alt+1', 'stimulus'], ['Alt+2', 'fixture'], ['Alt+3', 'calibrate'], ['Alt+4', 'advanced'], ['Alt+5', 'range'], ['Alt+6', 'display']]) {
    await openRail(page, key)
    await page.screenshot({ path: `${OUT}/imp-x-${name}.png` })
    await closeFlyout(page)
  }
  log('single took', await single(page), 's')
  log('strip:', await strip(page))
  await page.screenshot({ path: `${OUT}/imp-x-after-single.png` })
  const t = await bodyText(page)
  const i = t.indexOf('Readings')
  log(t.slice(i, i + 1500))
} finally {
  await browser.close()
}
