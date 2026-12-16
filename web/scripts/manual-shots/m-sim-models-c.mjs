// Sample and hold, and the two impedance fixtures, read off the simulator.
import { writeFileSync } from 'node:fs'
import { api } from './lib.mjs'
import { begin, setDut, freqSweep, ampSweep, fmt } from './m-sim-models-lib.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const { browser } = await begin()
const out = {}

async function impedance(dut, over) {
  await setDut(dut)
  const req = {
    method: 'ReferenceResistor', stimulus: 'Chirp', referenceOhms: 100, rightChannelIsReference: false, frequencySpanHz: 24000, resolutionMultiplier: 1,
    levelValue: -20, levelUnit: 'Dbv', smoothingDenominator: 48, averageCount: 2, continuous: false, calibrationLevelValue: 0, chirpStartHz: 10,
    calTarget: 'None', cableMode: 'None', fixedCableOhms: 0, fixedCableMillihenry: 0, analyzerInputOhms: null, applySweepGate: false,
    openCal: null, shortCal: null, calibrationStimulus: 'Chirp', startFreqHz: 20, endFreqHz: 20000, stepsPerOctave: 5, adaptiveResolution: true,
    noiseCutoffHz: 5, ...over,
  }
  await api('POST', '/api/impedance/start', req)
  await sleep(1500)
  let s
  for (let i = 0; i < 300; i++) { s = await api('GET', '/api/impedance/status'); if (!s.running) break; await sleep(1000) }
  const t = s.traces.find((x) => x.kind === 'Impedance')
  const at = (f) => {
    let b = 0
    for (let i = 0; i < t.freqHz.length; i++) if (Math.abs(Math.log(t.freqHz[i] / f)) < Math.abs(Math.log(t.freqHz[b] / f))) b = i
    return { f: t.freqHz[b], ohms: Math.pow(10, t.magnitudeMinDbOhms[b] / 20), ohmsMax: Math.pow(10, t.magnitudeMaxDbOhms[b] / 20), deg: t.phaseDeg[b], coh: t.coherence[b] }
  }
  return { phase: s.phase, error: s.error, warning: s.warning, median: s.medianOhms, current: s.driveCurrentAmps, gen: s.generatorAmpDbv, stim: s.stimulus, at: [20, 100, 955, 1000, 5000, 10000, 20000].map(at) }
}

try {
  await setDut('SampleAndHold')
  out.sh = {}
  for (const f of [1000, 1200, 2000, 3000]) {
    const p = (await ampSweep({ freq: f, startV: 0.28, endV: 0.36, steps: 1 }))[0]
    out.sh[f] = { f: p.freqHz, gen: p.generatorDbv, gain: p.gainDb, thd: p.thdPercent, thdN: p.thdNPercent, d: p.harmonicPercent }
    console.log('SH', f, JSON.stringify(out.sh[f]))
  }
  const sw = await freqSweep({ start: 200, end: 5500, steps: 3, dbv: -10 })
  out.shSweep = sw.map((p) => ({ f: p.freqHz, thd: p.thdPercent, thdN: p.thdNPercent, gain: p.gainDb }))
  for (const p of out.shSweep) console.log('SHSW', fmt(p.f, 0).padStart(6), 'thd', fmt(p.thd, 3), 'thd+n', fmt(p.thdN, 3), 'gain', fmt(p.gain, 2))

  out.fix = {}
  for (const dut of ['ImpedanceResistive', 'ImpedanceReactive']) {
    out.fix[dut + ' old'] = await impedance(dut, {})
    console.log(dut, 'chirp -20 dBV 1/48 x2', JSON.stringify(out.fix[dut + ' old']))
    out.fix[dut + ' default'] = await impedance(dut, { stimulus: 'PinkNoise', levelValue: 6, smoothingDenominator: 3, averageCount: 10 })
    console.log(dut, 'pink 6 dBV 1/3 x10', JSON.stringify(out.fix[dut + ' default']))
  }
} finally {
  writeFileSync('out/sim-models-c.json', JSON.stringify(out))
  await browser.close()
}
