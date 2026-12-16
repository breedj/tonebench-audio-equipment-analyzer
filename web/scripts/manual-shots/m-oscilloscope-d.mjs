// The Oscilloscope page's drawing example: a 60 kHz tone at 192 kS/s (3.2 samples a period) as Lines, sin(x)/x and Dots.
// Its own script so that no cursor from an earlier example is on the chart. Runs about 1 minute.
import { launch, openApp } from './lib.mjs'
import { addScope, toneChannel, offChannel, selectMeasurement, single, shot, scrollAllTop, CARD, park, strip, legend } from './m-oscilloscope-lib.mjs'

const { browser, page, ids } = await launch({ reset: true })
const log = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
try {
  const high = { mode: 'Single', recordSeconds: 0.0005, generator: { left: toneChannel(60000, -6), right: offChannel(), snapToBin: false }, chartVoltsPerDivision: 0.2, chartMeasurements: ['pkpk:ch0', 'freq:ch0'], accumulation: 'Normal' }
  await addScope(ids.projectId, 'Lines', { ...high, chartDrawing: 'Linear' })
  await addScope(ids.projectId, 'Sinc', { ...high, chartDrawing: 'Sinc' })
  await addScope(ids.projectId, 'Dots', { ...high, chartDrawing: 'Dots' })
  await openApp(page)
  for (const name of ['Lines', 'Sinc', 'Dots']) {
    await selectMeasurement(page, name)
    await single(page, 2500)
    await scrollAllTop(page)
    await park(page)
    await shot(page, 'oscilloscope-' + name.toLowerCase(), CARD)
    log('  strip:', await strip(page))
    log('  readings:', await legend(page))
  }
} finally {
  await browser.close()
}
