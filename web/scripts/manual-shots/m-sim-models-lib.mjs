// Helpers for the simulator-model manual measurements (m-sim-models-*.mjs): read figures off the
// simulator through the sweep endpoints, with no pictures. READ README.md FIRST.
import { launch, api } from './lib.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function begin() {
  const bench = await launch({ reset: false })
  await api('PUT', '/api/config/external-gain', { leftDb: 0, rightDb: 0, unit: 'Db' })
    try { await api('POST', '/api/device/ranging', { mode: 'Auto' }) } catch {}
  // Anything still running now is another script's leftover: this one holds the lock.
  for (const p of ['/api/oscilloscope/cancel', '/api/sweep/cancel', '/api/imd-sweep/cancel', '/api/impedance/cancel', '/api/frequency-response/cancel', '/api/monitor/cancel']) await api('POST', p).catch(() => {})
  await sleep(1500)
  return bench
}

export async function setDut(dut, extra = {}) {
  await api('POST', '/api/device/sim-profile', {
    noiseEnabled: true, humEnabled: false, harmonicsEnabled: true, dut, crosstalkEnabled: false,
    outputStage: 'None', load: 'Open', externalSource: 'None', ...extra,
  })
}

async function waitDone(statusPath, maxMs) {
  const t0 = Date.now()
  await sleep(1500)
  for (;;) {
    const s = await api('GET', statusPath)
    if (!s.running) return s
    if (Date.now() - t0 > maxMs) throw new Error('timeout ' + statusPath)
    await sleep(1000)
  }
}

const base = { loadOhms: 8, processLeft: true, processRight: false, measureNoiseFloor: false, measurementLoFreqHz: 20, measurementHiFreqHz: 20000 }

/** THD vs frequency. level in dBV. */
export async function freqSweep({ start, end, steps = 5, dbv, adaptive = true, averages = 4, fft = 131072, rate = 192000 }) {
  await api('POST', '/api/sweep/thd-vs-frequency/start', {
    ...base, startFreqHz: start, endFreqHz: end, stepsPerOctave: steps, levelMode: 'GeneratorVoltage', levelValue: dbv, levelUnit: 'Dbv',
    fftSize: fft, window: 'Hann', averageCount: averages, sampleRateHz: rate, adaptiveResolution: adaptive, thdMethod: 'Conventional',
  })
  const s = await waitDone('/api/sweep/status', 400000)
  if (s.phase !== 'Finished') throw new Error('sweep ' + s.phase + ' ' + s.error)
  return s.points.filter((p) => p.channel === 0)
}

/** THD vs amplitude at one frequency; start/end are volts RMS. */
export async function ampSweep({ freq = 1000, startV, endV, steps = 5, averages = 4 }) {
  await api('POST', '/api/sweep/thd-vs-amplitude/start', {
    ...base, fixedFreqHz: freq, startAmplitudeVolt: startV, endAmplitudeVolt: endV, stepsPerOctave: steps, averageCount: averages,
    levelMode: 'GeneratorVoltage',
  })
  const s = await waitDone('/api/sweep/status', 400000)
  if (s.phase !== 'Finished') throw new Error('sweep ' + s.phase + ' ' + s.error)
  return s.points.filter((p) => p.channel === 0)
}

export const IMD = {
  Smpte: { preset: 'Smpte', toneLowHz: 60, toneHighHz: 7000, lowToHighRatio: 4, method: 'Smpte', maxOrder: 5 },
  Din: { preset: 'Din', toneLowHz: 250, toneHighHz: 8000, lowToHighRatio: 4, method: 'Smpte', maxOrder: 5 },
  Ccif: { preset: 'CcifItu', toneLowHz: 19000, toneHighHz: 20000, lowToHighRatio: 1, method: 'Ccif', maxOrder: 3 },
}

export async function imdSweep(preset, { startV, endV, steps = 1, averages = 4 }) {
  await api('POST', '/api/imd-sweep/start', {
    ...base, ...IMD[preset], startLevelVolt: startV, endLevelVolt: endV, stepsPerOctave: steps, averageCount: averages,
    levelMode: 'GeneratorVoltage', fftSize: 131072, window: 'Hann', sampleRateHz: 192000, maxProductFreqHz: null,
  })
  const s = await waitDone('/api/imd-sweep/status', 300000)
  if (s.phase !== 'Finished') throw new Error('imd ' + s.phase + ' ' + s.error)
  return s.points.filter((p) => p.channel === 0)
}

export const fmt = (n, d = 3) => (n === null || n === undefined ? 'null' : Number(n).toFixed(d))
