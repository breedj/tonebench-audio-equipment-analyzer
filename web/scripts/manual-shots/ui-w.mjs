import { launch, shot } from './lib.mjs'
import { rmSync, mkdirSync } from 'node:fs'
const API = 'http://127.0.0.1:8399'
const post = async (p, body) => (await fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).text()
const dir = 'C:/Users/Public/Tonebench demo'
mkdirSync(dir, { recursive: true })
await post('/api/project/close', {})
for (const f of ['Amplifier tests.tbench', 'Old preamp.tbench']) rmSync(`${dir}/${f}`, { force: true })
await post('/api/project/create', { name: 'Old preamp', notes: null, path: `${dir}/Old preamp.tbench` })
await post('/api/project/close', {})
await post('/api/project/create', { name: 'Amplifier tests', notes: null, path: `${dir}/Amplifier tests.tbench` })
await post('/api/project/open', { path: `${dir}/Bench demo.tbench` })
await post('/api/project/close', {})
rmSync(`${dir}/Old preamp.tbench`, { force: true })
const { browser, page } = await launch({ width: 1280, height: 800 })
await page.goto('http://localhost:5173')
await page.waitForTimeout(4800)
await shot(page, 'ui-welcome', { x: 0, y: 0, width: 1280, height: 800 })
await browser.close()
await post('/api/project/open', { path: `${dir}/Bench demo.tbench` })
