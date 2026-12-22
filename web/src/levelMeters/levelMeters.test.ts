import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { decodeLevelMetersFrame, encodeSetMetersShown, StreamMsgType } from '../streaming/protocol'
import { holdHighest, meterValue, type MeterLevels } from './readings'
import { DBFS_SCALE, dbvToDbu, deflection, describeDbu, formatDb, PPM_SCALES, ppmScale, rmsScale, VU_SCALE } from './scales'
import { defaultLevelMeterSettings, METERS, parseLevelMeterSettings, ppmReferenceDbu, toggleMeter, withPpmScale } from './settings'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

/** A steady sine: every meter's level is the same dBV. */
const sine = (dbv: number, over = false): MeterLevels => ({
  peakDbfs: dbv - 6,
  rmsFastDbv: dbv,
  rmsSlowDbv: dbv,
  vuDbv: dbv,
  ppmTypeIDbv: dbv,
  ppmTypeIIDbv: dbv,
  over,
})
const dbu = (level: number) => 20 * Math.log10(Math.sqrt(0.6)) + level

describe('the scales', () => {
  it('put −3 VU in the middle and +3 VU at the end, even in volts', () => {
    expect(VU_SCALE.fraction(3)).toBe(1)
    expect(VU_SCALE.fraction(-3)).toBeCloseTo(0.501, 3)
    expect(VU_SCALE.fraction(0)).toBeCloseTo(0.708, 3)
  })

  it('read the BBC marks 4 dB apart, 4 at 0 dBu and 6 at +8 dBu', () => {
    const settings = withPpmScale(defaultLevelMeterSettings(), 'bbc')
    const bbc = ppmScale('bbc')
    expect(bbc.format(meterValue('ppm', sine(dbu(0)), settings))).toBe('4.0')
    expect(bbc.format(meterValue('ppm', sine(dbu(8)), settings))).toBe('6.0')
    expect(bbc.marks.map((m) => m.label)).toEqual(['1', '2', '3', '4', '5', '6', '7'])
  })

  it('put 0 on a DIN meter at 1.55 V and TEST on a Nordic one at 0 dBu', () => {
    const din = withPpmScale(defaultLevelMeterSettings(), 'din')
    expect(meterValue('ppm', sine(20 * Math.log10(1.55)), din)).toBeCloseTo(0, 1)
    const nordic = withPpmScale(defaultLevelMeterSettings(), 'nordic')
    expect(meterValue('ppm', sine(dbu(0)), nordic)).toBeCloseTo(0, 6)
  })

  it('draw every mark on the scale, in order, and turn red inside it', () => {
    for (const scale of [VU_SCALE, DBFS_SCALE, rmsScale(0), ...PPM_SCALES]) {
      const at = scale.marks.map((m) => scale.fraction(m.value))
      expect(at).toEqual([...at].sort((a, b) => a - b))
      for (const f of [...at, ...(scale.minor ?? []).map(scale.fraction)]) {
        expect(f).toBeGreaterThanOrEqual(0)
        expect(f).toBeLessThanOrEqual(1)
      }
      if (Number.isFinite(scale.redFrom)) expect(deflection(scale, scale.redFrom)).toBeLessThan(1.0001)
    }
  })

  it('keep the loudest level seen on the RMS scale, and headroom over it', () => {
    for (const level of [-100, -3, 0, 5, 17, 18, 32]) {
      const f = rmsScale(level).fraction(level)
      expect(f).toBeLessThan(0.97)
      if (level > -60) expect(f).toBeGreaterThan(0.2)
    }
  })

  it('hold the needle on the face whatever the level', () => {
    expect(deflection(VU_SCALE, -200)).toBeCloseTo(0, 6)
    expect(deflection(DBFS_SCALE, -200)).toBe(0)
    expect(deflection(VU_SCALE, 40, 0.03)).toBe(1.03)
  })

  it('print a silent input as −∞ and never as −0.0', () => {
    expect(formatDb(-200)).toBe('−∞')
    expect(formatDb(-0.04)).toBe('0.0')
    expect(formatDb(-12.34)).toBe('−12.3')
    expect(describeDbu(4)).toBe('+4 dBu (1.228 V)')
    expect(describeDbu(-10)).toBe('−10 dBu (245 mV)')
  })
})

describe('the readings', () => {
  it('read 0 VU at +4 dBu, and follow the reference', () => {
    const settings = defaultLevelMeterSettings()
    expect(meterValue('vu', sine(dbu(4)), settings)).toBeCloseTo(0, 6)
    expect(meterValue('vu', sine(dbu(4)), { ...settings, vuReferenceDbu: -10 })).toBeCloseTo(14, 6)
  })

  it('take the ballistics the scale belongs to', () => {
    const levels = { ...sine(0), ppmTypeIDbv: 1, ppmTypeIIDbv: 2 }
    for (const scale of PPM_SCALES) {
      const settings = { ...withPpmScale(defaultLevelMeterSettings(), scale.id), ppmReferenceDbu: dbvToDbu(0) }
      expect(meterValue('ppm', levels, settings), scale.id).toBeCloseTo(scale.type === 'I' ? 1 : 2, 6)
    }
  })

  it('hold the highest of each level by itself, and an over until it is reset', () => {
    let held = holdHighest(null, sine(-10, true))
    held = holdHighest(held, { ...sine(-20), vuDbv: -5 })
    expect(held.rmsFastDbv).toBe(-10)
    expect(held.vuDbv).toBe(-5)
    expect(held.over).toBe(true)
  })
})

describe('the settings', () => {
  it('survive a round trip through the stored JSON', () => {
    const settings = { ...withPpmScale(toggleMeter(defaultLevelMeterSettings(), 'dbfs'), 'bbc'), rmsTime: 'slow' as const, rmsUnit: 'dbu' as const, vuReferenceDbu: 0, ppmReferenceDbu: -3 }
    expect(parseLevelMeterSettings(JSON.parse(JSON.stringify(settings)))).toEqual(settings)
  })

  it('fall back field by field on a document they cannot read', () => {
    expect(parseLevelMeterSettings(null)).toEqual(defaultLevelMeterSettings())
    expect(parseLevelMeterSettings({ shown: [], ppmScale: 'K-20', vuReferenceDbu: 'x', ppmReferenceDbu: 900, rmsTime: 'slow' })).toEqual({ ...defaultLevelMeterSettings(), rmsTime: 'slow' })
  })

  it('keep at least one meter on screen, in the tab’s own order', () => {
    let settings = defaultLevelMeterSettings()
    for (const meter of METERS) settings = toggleMeter(settings, meter.id)
    expect(settings.shown).toEqual(['ppm'])
    expect(toggleMeter(settings, 'dbfs').shown).toEqual(['dbfs', 'ppm'])
  })

  it('go back to a scale’s own reference level when the scale changes', () => {
    const typed = { ...defaultLevelMeterSettings(), ppmReferenceDbu: -3 }
    expect(ppmReferenceDbu(typed)).toBe(-3)
    expect(ppmReferenceDbu(withPpmScale(typed, 'din'))).toBe(6)
  })
})

describe('the wire', () => {
  it('reads the frame the server writes', () => {
    const buffer = new ArrayBuffer(48)
    const view = new DataView(buffer)
    view.setUint16(0, StreamMsgType.LevelMeters, true)
    ;[-1, -2, -3, -4, -5, -6].forEach((v, i) => view.setFloat32(20 + 4 * i, v, true))
    view.setUint8(44, 1)
    const frame = decodeLevelMetersFrame(buffer)
    expect([frame.peakDbfs, frame.rmsFastDbv, frame.rmsSlowDbv, frame.vuDbv, frame.ppmTypeIDbv, frame.ppmTypeIIDbv]).toEqual([-1, -2, -3, -4, -5, -6])
    expect(frame.over).toBe(true)
  })

  it('says whether the tab is on in two bytes', () => {
    expect([...new Uint8Array(encodeSetMetersShown(true))]).toEqual([3, 1])
    expect([...new Uint8Array(encodeSetMetersShown(false))]).toEqual([3, 0])
  })

  it('asks for the meters only on the FFT screen with the tab on, stores the settings and watches them', () => {
    const app = read('../App.vue')
    expect(app).toContain('() => currentType.value?.kind === FFT_SPECTRUM_KIND && chartShowMeters.value')
    for (const field of ['chartShowMeters: chartShowMeters.value', 'chartMeters: chartLevelMeterSettings.value']) expect(app).toContain(field)
    const display = read('../composables/useChartDisplay.ts')
    expect(display).toContain('dynamicRangeFullScaleDbv, showMeters, levelMeterSettings,')
  })

  it('uses nothing of the main window, the tab being movable into one of its own', () => {
    for (const file of ['LevelMetersPanel', 'LevelNeedle', 'LevelBar']) {
      const code = read(`../components/${file}.vue`)
      expect(code, file).not.toMatch(/\b(document|window)\./)
    }
  })
})
