// Compressor: the law, the envelope ripple and the two IMD standards, read off the simulator.
import { writeFileSync } from 'node:fs'
import { begin, setDut, freqSweep, ampSweep, imdSweep, fmt } from './m-sim-models-lib.mjs'

const { browser } = await begin()
const out = {}
try {
  await setDut('Compressor')
  const law = await ampSweep({ freq: 1000, startV: 0.01, endV: 2, steps: 2 })
  out.law = law.map((p) => ({ inDbv: p.generatorDbv, outDbv: p.generatorDbv + p.gainDb, gain: p.gainDb, thd: p.thdPercent }))
  console.log('LAW')
  for (const p of out.law) console.log(fmt(p.inDbv, 2), '->', fmt(p.outDbv, 3), 'gain', fmt(p.gain, 3), 'thd', fmt(p.thd, 5))

  const rip = await freqSweep({ start: 25, end: 1000, steps: 2, dbv: 0 })
  out.ripple = rip.map((p) => ({ f: p.freqHz, thd: p.thdPercent, d2: p.harmonicPercent[0], d3: p.harmonicPercent[1], gain: p.gainDb }))
  console.log('RIPPLE')
  for (const p of out.ripple) console.log(fmt(p.f, 1).padStart(8), 'thd', fmt(p.thd, 4), 'D2', fmt(p.d2, 4), 'D3', fmt(p.d3, 4), 'gain', fmt(p.gain, 2))

  out.imd = {}
  for (const preset of ['Smpte', 'Din', 'Ccif']) {
    const pts = await imdSweep(preset, { startV: 0.5, endV: 1, steps: 1 })
    out.imd[preset] = pts.map((p) => ({ sinEq: p.generatorSineEquivalentDbv, imd: p.imdPercent, orders: p.orderPercent.slice(0, 4) }))
    console.log('IMD', preset, JSON.stringify(out.imd[preset]))
  }
} finally {
  writeFileSync('out/sim-models-b.json', JSON.stringify(out))
  await browser.close()
}
