import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Every report chart's props are checked against the component they are handed to (2026-12-21).
 * They were `Record<string, unknown>`, so the oscilloscope chart gained three required props the
 * report never passed, and its report failed with "d.mathAxes is undefined". The check itself is
 * the type checker's -- run as `vue-tsc -b`, which `npm run build` does -- so what this pins is that
 * the signature keeps asking it, and that no call opts out with a cast.
 */
describe('renderChartPng props are typed from the component', () => {
  const dir = import.meta.dirname
  const renderChart = readFileSync(resolve(dir, 'renderChart.ts'), 'utf8')
  const render = readFileSync(resolve(dir, 'render.ts'), 'utf8')

  it('takes ChartProps<C>, not a loose record', () => {
    const signature = renderChart.slice(renderChart.indexOf('export async function renderChartPng'))
    expect(signature).toMatch(/^export async function renderChartPng<C extends /)
    expect(signature.slice(0, signature.indexOf('): Promise<Blob>'))).toMatch(/component: C,\s*props: ChartProps<C>,/)
  })

  it('is never called with its props or its component cast away', () => {
    const calls = render.split('renderChartPng(').slice(1).map((call) => call.slice(0, call.indexOf('options')))
    expect(calls.length).toBeGreaterThan(20)
    for (const call of calls) expect(call).not.toMatch(/\bas (never|unknown|any)\b|as Record<string, unknown>/)
  })
})
