// Compressor attack and release, read off the simulator with the oscilloscope's tone burst.
// A 1 kHz burst at 0 dBV, 100 cycles on, then silence of 50 / 150 / 300 / 600 cycles. The first 5 ms
// window of each burst is read as a level; the 800 cycle gap lets the gain recover completely.
import { writeFileSync } from 'node:fs'
import { api } from './lib.mjs'
import { begin, setDut } from './m-sim-models-lib.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const { browser } = await begin()
const out = {}
try {
  await setDut('Compressor', { harmonicsEnabled: false, noiseEnabled: false })
  for (const off of [50, 150, 300, 600]) {
    const on = 100
    const period = (on + off) / 1000
    const rate = 48000
    await api('POST', '/api/oscilloscope/start', {
      sampleRateHz: rate, recordSeconds: Math.min(1, 2.1 * period), preTriggerFraction: 0.05, mode: 'Single', triggerKind: 'Edge', triggerSource: 'ChannelA',
      triggerSlope: 'Rising', triggerLevelV: 0.3, triggerHysteresisV: 0.05, processLeft: true, processRight: false,
      generatorLeft: { enabled: true, kind: 'ToneBurst', tones: [], burst: { freqHz: 1000, levelDbv: 0, cyclesOn: on, cyclesOff: off } },
      generatorRight: { enabled: false, kind: 'Tones', tones: [] }, snapToBin: false,
    })
    await sleep(2000)
    let s
    for (let i = 0; i < 90; i++) { s = await api('GET', '/api/oscilloscope/status'); if (!s.running && (s.recordsTaken ?? 0) > 0) break; await sleep(1000) }
    const head = await api('GET', '/api/oscilloscope/record')
    const rec = await api('GET', `/api/oscilloscope/record?fromS=${head.fromS}&toS=${head.toS}&maxColumns=400000`)
    const ch = rec.channels[0]
    if (!ch.raw) { console.log('not raw', off, ch.dx, ch.samples?.length); }
    // Columns of min/max: the peak of each column is the larger magnitude of the two.
    const pk = ch.raw ? ch.samples.map(Math.abs) : ch.max.map((v, i) => Math.max(Math.abs(v), Math.abs(ch.min[i])))
    const n = pk.length
    const w = Math.max(1, Math.round(0.005 / ch.dx))
    const lev = []
    for (let i = 0; i + w <= n; i += w) {
      let p = 0
      for (let k = i; k < i + w; k++) p = Math.max(p, pk[k])
      lev.push(p > 1e-4 ? 20 * Math.log10(p / Math.SQRT2) : null)
    }
    out[off] = { x0: ch.x0, dx: ch.dx, n, lev }
    console.log('OFF', off, 'x0', ch.x0, 'dx', ch.dx, 'n', n)
    console.log(lev.map((v) => (v === null ? '.' : v.toFixed(2))).join(' '))
  }
} finally {
  writeFileSync('out/sim-models-d.json', JSON.stringify(out))
  await api('POST', '/api/oscilloscope/cancel').catch(() => {})
  await browser.close()
}
