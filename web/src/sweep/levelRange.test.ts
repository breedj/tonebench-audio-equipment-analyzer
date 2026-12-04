import { describe, expect, it } from 'vitest'
import {
  activeLevelRange,
  applyStoredLevelRange,
  createLevelRangeForm,
  DEFAULT_LEVEL_RANGE_BY_MODE,
  levelQuantity,
  levelRangeInvalid,
  levelRangeRequestOf,
  outputLadder,
  setLevelRangeEnd,
  setLevelRangeStart,
  setLevelRangeUnit,
  storedLevelRangeOf,
} from './levelRange'
import { levelLadder } from './points'

describe('level sweep ranges', () => {
  it('keeps each output mode its own ends and unit, so switching mode never reads one in the other', () => {
    const form = createLevelRangeForm({ mode: 'OutputPower' })
    setLevelRangeStart(form, 0.02)
    setLevelRangeEnd(form, 5)
    setLevelRangeUnit(form, 'MilliWatt')

    form.mode = 'OutputVoltage'
    expect(activeLevelRange(form)).toEqual({
      start: DEFAULT_LEVEL_RANGE_BY_MODE.outputVoltageStart,
      end: DEFAULT_LEVEL_RANGE_BY_MODE.outputVoltageEnd,
      unit: 'Volt',
    })
    // A power unit cannot land in the voltage slot.
    setLevelRangeUnit(form, 'Watt')
    expect(activeLevelRange(form)?.unit).toBe('Volt')

    form.mode = 'OutputPower'
    expect(activeLevelRange(form)).toEqual({ start: 0.02, end: 5, unit: 'MilliWatt' })
  })

  it('has no slot for the generator mode, whose ends are the panel’s own pair', () => {
    const form = createLevelRangeForm()
    expect(activeLevelRange(form)).toBeNull()
    expect(levelRangeRequestOf(form)).toEqual({ levelMode: 'GeneratorVoltage' })
    expect(levelRangeInvalid(form, 0)).toBeNull()
    expect(outputLadder(form, 5)).toEqual([])
  })

  it('restores the memory first and the active pair over the selected mode, like applyStoredLevel', () => {
    const form = createLevelRangeForm()
    applyStoredLevelRange(form, {
      levelMode: 'OutputPower',
      levelUnit: 'Watt',
      startLevelValue: 0.05,
      endLevelValue: 1,
      levelRangeByMode: {
        outputVoltageStart: 0.1,
        outputVoltageEnd: 3,
        outputVoltageUnit: 'MilliVolt',
        outputPowerStart: 9,
        outputPowerEnd: 9,
        outputPowerUnit: 'MilliWatt',
      },
    })
    expect(form.mode).toBe('OutputPower')
    expect(activeLevelRange(form)).toEqual({ start: 0.05, end: 1, unit: 'Watt' })
    expect(form.outputVoltageUnit).toBe('MilliVolt')
    expect(form.outputVoltageEnd).toBe(3)
  })

  it('leaves a row written before the mode existed at the generator', () => {
    const form = createLevelRangeForm()
    applyStoredLevelRange(form, {})
    expect(form.mode).toBe('GeneratorVoltage')
  })

  it('round-trips through what a type stores', () => {
    const form = createLevelRangeForm({ mode: 'OutputVoltage', outputVoltageStart: -20, outputVoltageEnd: 6, outputVoltageUnit: 'Dbv' })
    const back = createLevelRangeForm()
    applyStoredLevelRange(back, storedLevelRangeOf(form))
    expect(back).toEqual(form)
    expect(levelRangeRequestOf(form)).toEqual({ levelMode: 'OutputVoltage', levelUnit: 'Dbv', startLevelValue: -20, endLevelValue: 6 })
  })

  it('spaces the ladder per octave of the unit’s own quantity, whatever voltage unit it was typed in', () => {
    const watts = createLevelRangeForm({ mode: 'OutputPower', outputPowerStart: 10, outputPowerEnd: 2000, outputPowerUnit: 'MilliWatt' })
    expect(outputLadder(watts, 1)).toEqual(levelLadder(0.01, 2, 1))

    const dbv = createLevelRangeForm({ mode: 'OutputVoltage', outputVoltageStart: -20, outputVoltageEnd: 0, outputVoltageUnit: 'Dbv' })
    const volts = createLevelRangeForm({ mode: 'OutputVoltage', outputVoltageStart: 0.1, outputVoltageEnd: 1, outputVoltageUnit: 'Volt' })
    expect(outputLadder(dbv, 3).map((v) => v.toFixed(9))).toEqual(outputLadder(volts, 3).map((v) => v.toFixed(9)))
    expect(levelQuantity('MilliVolt', 250)).toBe(0.25)
  })

  it('refuses what the server refuses, naming the unit on screen', () => {
    const form = createLevelRangeForm({ mode: 'OutputPower', outputPowerStart: 0, outputPowerEnd: 1, outputPowerUnit: 'MilliWatt' })
    expect(levelRangeInvalid(form, 8)).toBe('The start level must be above 0 mW.')
    setLevelRangeStart(form, 2)
    expect(levelRangeInvalid(form, 8)).toBe('The end level must be above the start level.')
    setLevelRangeEnd(form, 20)
    expect(levelRangeInvalid(form, 0)).toBe('An output-referred level needs a load above 0 Ω.')
    expect(levelRangeInvalid(form, 8)).toBeNull()

    // A dBV start may be negative; its order still has to be right.
    const dbv = createLevelRangeForm({ mode: 'OutputVoltage', outputVoltageStart: -20, outputVoltageEnd: -26, outputVoltageUnit: 'Dbv' })
    expect(levelRangeInvalid(dbv, 8)).toBe('The end level must be above the start level.')
  })
})
