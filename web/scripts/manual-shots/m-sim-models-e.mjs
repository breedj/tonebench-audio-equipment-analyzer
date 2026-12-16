// Slew limiter at exact test frequencies, and at the screen's default level.
import { writeFileSync } from 'node:fs'
import { begin, setDut, freqSweep, ampSweep, fmt } from './m-sim-models-lib.mjs'

const { browser } = await begin()
const out = {}
try {
  await setDut('SlewRateLimited')
  for (const f of [1000, 2000, 4000, 8000]) {
    const pts = await ampSweep({ freq: f, startV: 0.99, endV: 1.0, steps: 1 })
    const p = pts[pts.length - 1]
    out[f] = { f: p.freqHz, gen: p.generatorDbv, thd: p.thdPercent, d2: p.harmonicPercent[0], d3: p.harmonicPercent[1], gain: p.gainDb }
    console.log('SLEWFIX', JSON.stringify(out[f]))
  }
  const pts = await freqSweep({ start: 5000, end: 20000, steps: 3, dbv: -20 })
  out.m20 = pts.map((p) => ({ f: p.freqHz, thd: p.thdPercent, gain: p.gainDb }))
  for (const p of out.m20) console.log('SLEW-20', fmt(p.f, 0).padStart(6), 'thd', fmt(p.thd, 4), 'gain', fmt(p.gain, 2))
} finally {
  writeFileSync('out/sim-models-e.json', JSON.stringify(out))
  await browser.close()
}
