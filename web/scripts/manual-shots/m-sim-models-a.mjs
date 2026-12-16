// Slew limiter and 12-bit quantiser: figures read off the simulator for the manual pages.
import { writeFileSync } from 'node:fs'
import { begin, setDut, freqSweep, ampSweep, fmt } from './m-sim-models-lib.mjs'

const { browser } = await begin()
const out = {}
try {
  await setDut('SlewRateLimited')
  for (const dbv of [0, -12]) {
    const pts = await freqSweep({ start: 200, end: 20000, steps: 5, dbv })
    out[`slew${dbv}`] = pts.map((p) => ({ f: p.freqHz, thd: p.thdPercent, d3: p.harmonicPercent[1], d2: p.harmonicPercent[0], gain: p.gainDb, gen: p.generatorDbv }))
    console.log(`SLEW ${dbv} dBV`)
    for (const p of pts) console.log(fmt(p.freqHz, 0).padStart(6), 'thd', fmt(p.thdPercent, 4), 'D2', fmt(p.harmonicPercent[0], 4), 'D3', fmt(p.harmonicPercent[1], 3), 'gain', fmt(p.gainDb, 2))
  }
  await setDut('QuantisedOutput')
  const q = await ampSweep({ freq: 1000, startV: 0.001, endV: 0.7, steps: 5 })
  out.quant = q.map((p) => ({ v: Math.pow(10, p.generatorDbv / 20), thd: p.thdPercent, d3: p.harmonicPercent[1], d2: p.harmonicPercent[0], gain: p.gainDb, gen: p.generatorDbv }))
  console.log('QUANT 1 kHz')
  for (const p of out.quant) console.log(fmt(p.v, 5), 'thd', fmt(p.thd, 4), 'D2', fmt(p.d2, 4), 'D3', fmt(p.d3, 3), 'gain', fmt(p.gain, 3))
  const q2 = await ampSweep({ freq: 1002, startV: 0.001, endV: 0.1, steps: 1 })
  out.quant1002 = q2.map((p) => ({ v: Math.pow(10, p.generatorDbv / 20), thd: p.thdPercent }))
  console.log('QUANT 1002', JSON.stringify(out.quant1002))
} finally {
  writeFileSync('out/sim-models-a.json', JSON.stringify(out))
  await browser.close()
}
