import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MEASUREMENT_KINDS } from '../measurements/kinds'
import { QA40X_BENCH, benchFromStatus } from './bench'
import { WIRING_SETUPS, proposalParams, proposeSetup, wiringInstruction, wiringSetup } from './setups'

describe('the setups table', () => {
  it('has a figure in scenes/index.ts for every drawn setup, and none for an undrawn one', () => {
    const text = readFileSync(new URL('./scenes/index.ts', import.meta.url), 'utf8')
    const block = text.slice(text.indexOf('SETUP_SCENES'), text.indexOf('PAUSE_SCENES'))
    for (const setup of WIRING_SETUPS) {
      expect(block.includes(`'${setup.id}':`), setup.id).toBe(setup.drawn)
    }
  })

  it('gives every setup an instruction on every bench, with plugs only where a QA40x input is', () => {
    const card = benchFromStatus({ deviceKind: 'SoundCard' })
    for (const setup of WIRING_SETUPS) {
      expect(wiringInstruction(setup.id, QA40X_BENCH).length).toBeGreaterThan(10)
      expect(wiringInstruction(setup.id, card)).not.toMatch(/Shorting plugs/)
    }
    expect(wiringInstruction('line-level', QA40X_BENCH)).toMatch(/Shorting plugs/)
  })
})

describe('proposeSetup', () => {
  it('proposes a setup the table knows for every kind', () => {
    for (const { kind } of MEASUREMENT_KINDS) {
      expect(() => wiringSetup(proposeSetup(kind, {}))).not.toThrow()
    }
  })

  it('gives the kinds with a fixture of their own that fixture', () => {
    expect(proposeSetup('Impedance', {})).toBe('impedance-fixture')
    expect(proposeSetup('Crosstalk', {})).toBe('stereo')
    expect(proposeSetup('OutputImpedance', {})).toBe('output-impedance')
    expect(proposeSetup('Cmrr', {})).toBe('cmrr')
  })

  it('reads a power target as an amplifier with a load, and the reference channel as a T-piece', () => {
    expect(proposeSetup('ThdVsFrequency', { levelMode: 'GeneratorVoltage' })).toBe('line-level')
    expect(proposeSetup('ThdVsFrequency', { levelMode: 'OutputPower' })).toBe('power-amp')
    expect(proposeSetup('FrequencyResponse', { rightChannelIsReference: true })).toBe('line-level-ref')
    expect(proposeSetup('SteppedResponse', { levelMode: 'OutputPower', rightChannelIsReference: true })).toBe('power-amp-ref')
    expect(proposeSetup('ImpulseResponse', { referenceMode: 'RightChannel' })).toBe('line-level-ref')
    expect(proposeSetup('ImpulseResponse', { referenceMode: 'StoredLoopback' })).toBe('line-level')
  })

  it('reads wow and flutter from where its tone comes from', () => {
    expect(proposeSetup('WowFlutter', { source: 'Record' })).toBe('turntable')
    expect(proposeSetup('WowFlutter', { source: 'PlayTone' })).toBe('tape-deck')
    expect(proposeSetup('WowFlutter', { source: 'PlayFile' })).toBe('loopback')
  })

  it('treats unreadable params as none', () => {
    expect(proposalParams('not json')).toEqual({})
    expect(proposalParams(null)).toEqual({})
    expect(proposalParams('{"levelMode":"OutputPower"}')).toEqual({ levelMode: 'OutputPower' })
  })
})
