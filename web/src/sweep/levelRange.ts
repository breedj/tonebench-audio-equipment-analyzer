import type {
  LevelRangeByModeParams,
  OutputLevelRangeRequest,
  StoredOutputLevelRange,
  SweepLevelMode,
  SweepLevelUnit,
} from '../api/client'
import { LEVEL_MODES, isPowerMode, isPowerUnit, levelUnitLabel, levelUnitsFor } from '../measurements/levelMode'
import { levelLadder } from './points'

/**
 * Where a level sweep's ladder ends are given -- at the generator, or at the DUT's output -- and the
 * per-mode memory that keeps the three modes apart. The THD and IMD level sweeps share it.
 *
 * The level-mode module (`measurements/levelMode.ts`) remembers one level per mode; a ladder has
 * two ends, so this is that module's rule in the shape a ladder needs. **The generator mode has no
 * slot here**: its ends are the panel's own generator pair (Start/End in volts), which every level
 * sweep has always had and every stored row carries. The two output modes each keep a start, an end
 * and a unit, so switching from "DUT output power" to "DUT output voltage" and back brings back
 * "10 mW to 2 W" rather than reading one mode's numbers in the other's unit -- the bug the level
 * mode module was written for, one screen along.
 *
 * Server side: `ThdSweepRequest.StartLevelValue` / `ImdSweepRequest.StartLevelValue`,
 * `OutputLevelRange` and `SweepPointEngine.MeasureAtOutputLevelAsync`.
 */

/** The two output modes' remembered ends. Persisted as `params_json`'s `levelRangeByMode`. */
export type LevelRangeByMode = LevelRangeByModeParams

/** A panel's level-range state: the remembered ends plus which mode is selected. */
export interface LevelRangeForm extends LevelRangeByMode {
  mode: SweepLevelMode
}

/** What a new level sweep's output modes start on -- kept in step with MeasurementSaveService.DefaultLevelRangeByMode. */
export const DEFAULT_LEVEL_RANGE_BY_MODE: LevelRangeByMode = {
  outputVoltageStart: 0.01,
  outputVoltageEnd: 10,
  outputVoltageUnit: 'Volt',
  outputPowerStart: 0.01,
  outputPowerEnd: 2,
  outputPowerUnit: 'Watt',
  generatorStopFrom: null,
  outputVoltageStopFrom: null,
  outputPowerStopFrom: null,
}

/** The three modes a level sweep offers -- the same list, and the same labels, as every other level mode. */
export const LEVEL_RANGE_MODES = LEVEL_MODES

export function createLevelRangeForm(overrides: Partial<LevelRangeForm> = {}): LevelRangeForm {
  return { mode: 'GeneratorVoltage', ...DEFAULT_LEVEL_RANGE_BY_MODE, ...overrides }
}

/** Whether the ladder is given at the DUT's output, i.e. each point's generator level is searched for. */
export function isOutputReferred(form: Pick<LevelRangeForm, 'mode'>): boolean {
  return form.mode !== 'GeneratorVoltage'
}

const SLOTS = {
  OutputVoltage: { start: 'outputVoltageStart', end: 'outputVoltageEnd', unit: 'outputVoltageUnit' },
  OutputPower: { start: 'outputPowerStart', end: 'outputPowerEnd', unit: 'outputPowerUnit' },
} as const

/** Where each mode keeps its stop-threshold floor -- every mode, the generator's included. */
const STOP_FROM_SLOTS = {
  GeneratorVoltage: 'generatorStopFrom',
  OutputVoltage: 'outputVoltageStopFrom',
  OutputPower: 'outputPowerStopFrom',
} as const satisfies Record<SweepLevelMode, keyof LevelRangeByMode>

/** The selected output mode's ends and unit, or null in generator mode, whose ends are the panel's own pair. */
export function activeLevelRange(form: LevelRangeForm): { start: number; end: number; unit: SweepLevelUnit } | null {
  if (form.mode === 'GeneratorVoltage') return null
  const slot = SLOTS[form.mode]
  return { start: form[slot.start], end: form[slot.end], unit: form[slot.unit] }
}

export function setLevelRangeStart(form: LevelRangeForm, value: number): void {
  if (form.mode === 'GeneratorVoltage') return
  form[SLOTS[form.mode].start] = value
}

export function setLevelRangeEnd(form: LevelRangeForm, value: number): void {
  if (form.mode === 'GeneratorVoltage') return
  form[SLOTS[form.mode].end] = value
}

/** A unit the mode has no business in is ignored -- the dropdown cannot offer one, but a stored file can carry one. */
export function setLevelRangeUnit(form: LevelRangeForm, unit: SweepLevelUnit): void {
  if (form.mode === 'GeneratorVoltage') return
  if (!levelUnitsFor(form.mode).some((u) => u.value === unit)) return
  form[SLOTS[form.mode].unit] = unit
}

/**
 * Restores a stored level sweep's mode and ends, in place: the per-mode memory first, field by
 * field, then the active pair the run used overlaid onto the selected mode's slot -- the order
 * `applyStoredLevel` uses and for its reason. A row written before 2026-12-04 has none of these and
 * leaves the form at generator mode, which is what every such sweep was.
 */
export function applyStoredLevelRange(form: LevelRangeForm, stored: StoredOutputLevelRange): void {
  if (stored.levelMode && LEVEL_RANGE_MODES.some((m) => m.value === stored.levelMode)) form.mode = stored.levelMode

  const by = stored.levelRangeByMode
  if (by) {
    for (const mode of ['OutputVoltage', 'OutputPower'] as const) {
      const slot = SLOTS[mode]
      const start = by[slot.start]
      const end = by[slot.end]
      const unit = by[slot.unit]
      if (typeof start === 'number' && Number.isFinite(start)) form[slot.start] = start
      if (typeof end === 'number' && Number.isFinite(end)) form[slot.end] = end
      if (typeof unit === 'string' && levelUnitsFor(mode).some((u) => u.value === unit)) form[slot.unit] = unit
    }
  }

  if (by) {
    for (const key of Object.values(STOP_FROM_SLOTS)) {
      const value = by[key]
      if (value === null || (typeof value === 'number' && Number.isFinite(value))) form[key] = value
    }
  }
  // The floor the run used is overlaid onto the selected mode's slot, like the ends. A null there
  // means the threshold was off or tested every point, and the remembered floor is left alone.
  if (typeof stored.stopFromLevel === 'number' && Number.isFinite(stored.stopFromLevel)) setStopFrom(form, stored.stopFromLevel)

  if (form.mode !== 'GeneratorVoltage') {
    if (typeof stored.startLevelValue === 'number' && Number.isFinite(stored.startLevelValue)) setLevelRangeStart(form, stored.startLevelValue)
    if (typeof stored.endLevelValue === 'number' && Number.isFinite(stored.endLevelValue)) setLevelRangeEnd(form, stored.endLevelValue)
    if (stored.levelUnit) setLevelRangeUnit(form, stored.levelUnit)
  }
}

/**
 * The two fields the panel writes itself rather than through this module: the floor only while the
 * threshold is armed, which this module cannot see, and the rest, which is not a level at all.
 */
type RunOnlyFields = 'stopFromLevel' | 'restSeconds'

/** The fields a type's `params_json` stores: the mode, the active ends and the memory of both output modes. */
export function storedLevelRangeOf(form: LevelRangeForm): Required<Omit<StoredOutputLevelRange, RunOnlyFields>> {
  const active = activeLevelRange(form)
  return {
    levelMode: form.mode,
    levelUnit: active?.unit ?? 'Volt',
    startLevelValue: active?.start ?? 0,
    endLevelValue: active?.end ?? 0,
    levelRangeByMode: {
      outputVoltageStart: form.outputVoltageStart,
      outputVoltageEnd: form.outputVoltageEnd,
      outputVoltageUnit: form.outputVoltageUnit,
      outputPowerStart: form.outputPowerStart,
      outputPowerEnd: form.outputPowerEnd,
      outputPowerUnit: form.outputPowerUnit,
      generatorStopFrom: form.generatorStopFrom ?? null,
      outputVoltageStopFrom: form.outputVoltageStopFrom ?? null,
      outputPowerStopFrom: form.outputPowerStopFrom ?? null,
    },
  }
}

/**
 * The selected mode's floor for the stop threshold: the threshold is tested only at points whose
 * ladder level is at or above it, in the ladder's own quantity -- generator volts in generator
 * mode, the output mode's unit otherwise. Null is "every point", which is what a sweep always did.
 */
export function activeStopFrom(form: LevelRangeForm): number | null {
  return form[STOP_FROM_SLOTS[form.mode]] ?? null
}

export function setStopFrom(form: LevelRangeForm, value: number | null): void {
  form[STOP_FROM_SLOTS[form.mode]] = value
}

/** The unit the floor is typed in: volts at the generator (sine-equivalent on the IMD screen), the output mode's own otherwise. */
export function stopFromUnitLabel(form: LevelRangeForm): string {
  const active = activeLevelRange(form)
  return active ? levelUnitLabel(active.unit) : 'V'
}

/** Why the floor cannot be run, or null -- the server's `OutputLevelRange.ValidateStopFromAndRest`. */
export function stopFromInvalid(form: LevelRangeForm): string | null {
  const floor = activeStopFrom(form)
  if (floor === null) return null
  const inDbv = activeLevelRange(form)?.unit === 'Dbv'
  if (!Number.isFinite(floor) || (!inDbv && !(floor > 0))) return 'The level the stop threshold applies from must be above 0.'
  return null
}

/** The longest rest between points the server takes -- OutputLevelRange.MaxRestSeconds. */
export const MAX_REST_SECONDS = 600

/** Why a rest cannot be run, or null. */
export function restInvalid(restSeconds: number): string | null {
  if (!Number.isFinite(restSeconds) || restSeconds < 0 || restSeconds > MAX_REST_SECONDS)
    return `The rest between points must be between 0 and ${MAX_REST_SECONDS} s.`
  return null
}

/** The time the rests add to a run: one before every point after the first. */
export function restSecondsTotal(restSeconds: number, pointCount: number): number {
  return restSeconds > 0 && Number.isFinite(restSeconds) ? restSeconds * Math.max(0, pointCount - 1) : 0
}

/** What a start request carries. Generator mode sends only the mode, its ends being the request's own generator pair. */
export function levelRangeRequestOf(form: LevelRangeForm): Omit<OutputLevelRangeRequest, RunOnlyFields> {
  const active = activeLevelRange(form)
  if (!active) return { levelMode: 'GeneratorVoltage' }
  return { levelMode: form.mode, levelUnit: active.unit, startLevelValue: active.start, endLevelValue: active.end }
}

/**
 * A level as the quantity its ladder is spaced in: watts for a power, volts for every voltage unit
 * -- so a ladder typed in dBV or mV comes out the same as one typed in V. Mirrors
 * `OutputLevelRange.Quantity`.
 */
export function levelQuantity(unit: SweepLevelUnit, value: number): number {
  switch (unit) {
    case 'Dbv':
      return Math.pow(10, value / 20)
    case 'MilliVolt':
    case 'MilliWatt':
      return value / 1000
    case 'Volt':
    case 'Watt':
      return value
  }
}

/** The targets the run will step, in the unit's own quantity -- the server's ladder, for the point count. */
export function outputLadder(form: LevelRangeForm, stepsPerOctave: number): number[] {
  const active = activeLevelRange(form)
  if (!active || levelRangeInvalid(form, 1) !== null) return []
  return levelLadder(levelQuantity(active.unit, active.start), levelQuantity(active.unit, active.end), Math.max(1, stepsPerOctave))
}

/**
 * Why the staged output-referred range cannot be run, or null -- the server's
 * `OutputLevelRange.Validate`, and null in generator mode, whose own checks are the panel's.
 */
export function levelRangeInvalid(form: LevelRangeForm, loadOhms: number): string | null {
  const active = activeLevelRange(form)
  if (!active) return null
  const { start, end, unit } = active
  if (isPowerMode(form.mode) !== isPowerUnit(unit)) return `${levelUnitLabel(unit)} is not a unit of this level mode.`
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'The start and end levels must be numbers.'
  if (unit !== 'Dbv' && !(start > 0)) return `The start level must be above 0 ${levelUnitLabel(unit)}.`
  if (!(end > start)) return 'The end level must be above the start level.'
  if (!(loadOhms > 0)) return 'An output-referred level needs a load above 0 Ω.'
  return null
}
