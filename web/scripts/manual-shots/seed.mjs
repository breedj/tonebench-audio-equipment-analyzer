// Creates the demo project the screenshots are taken in: "Bench demo", four measurements.
const API = `http://${process.env.SHOTS_HOST ?? '127.0.0.1'}:8399`
const post = async (p, body) => {
  const r = await fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const t = await r.text()
  if (!r.ok) throw new Error(`${p} ${r.status} ${t}`)
  return t ? JSON.parse(t) : null
}
const path = 'C:/Users/Public/Tonebench demo/Bench demo.tbench'
await fetch(API + '/api/project/close', { method: 'POST' })
const recent = await (await fetch(API + '/api/projects/recent')).json()
for (const r of recent) await fetch(API + '/api/projects/recent/remove', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: r.path }) })
try { (await import('node:fs')).rmSync(path, { force: true }); (await import('node:fs')).rmSync(path + '-wal', { force: true }); (await import('node:fs')).rmSync(path + '-shm', { force: true }) } catch {}
const project = await post('/api/project/create', { name: 'Bench demo', notes: null, path })
console.log('project', JSON.stringify(project).slice(0, 200))
const id = project.project.id
for (const [kind, name] of [['FFTSpectrum', 'FFT 1 kHz loopback'], ['ThdVsFrequency', 'THD vs frequency'], ['FrequencyResponse', 'Frequency response'], ['Oscilloscope', 'Scope 1 kHz']]) {
  const t = await post(`/api/projects/${id}/measurement-types`, { kind, name, notes: null, paramsJson: null })
  console.log(kind, JSON.stringify(t))
}
