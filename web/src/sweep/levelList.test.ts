import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, type ThdLevelSequenceStatus, type ThdSweepStatus } from '../api/client'
import { useSweep } from '../composables/useSweep'
import { StreamChannel, StreamMsgType, SweepPhase, type SweepProgressFrame } from '../streaming/protocol'
import { levelListInvalid, levelListPrefix, levelsToRun, MAX_LEVELS, newlySavedPasses, parseFurtherLevels } from './levelList'

const read = (...path: string[]) => readFileSync(resolve(import.meta.dirname, '..', ...path), 'utf8')

function sequence(overrides: Partial<ThdLevelSequenceStatus> = {}): ThdLevelSequenceStatus {
  return {
    running: true,
    pass: 2,
    levels: [0.1, 1, 5],
    levelUnit: 'Watt',
    measurementTypeId: 7,
    savedResultIds: [41],
    error: null,
    ...overrides,
  }
}

describe('the Further levels box', () => {
  it('reads numbers separated by commas, semicolons or spaces, and empty as none', () => {
    expect(parseFurtherLevels('1, 5')).toEqual({ values: [1, 5] })
    expect(parseFurtherLevels(' 0.5;2  10 ')).toEqual({ values: [0.5, 2, 10] })
    expect(parseFurtherLevels('-10,-6')).toEqual({ values: [-10, -6] })
    expect(parseFurtherLevels('')).toEqual({ values: [] })
  })

  it('refuses anything that is not a number rather than dropping it', () => {
    expect(parseFurtherLevels('1, 5W')).toEqual({ error: expect.stringContaining('"5W"') })
  })

  it('runs the Level box first, then the rest, with repeats dropped', () => {
    expect(levelsToRun(0.1, [1, 5])).toEqual([0.1, 1, 5])
    expect(levelsToRun(1, [1, 5, 5])).toEqual([1, 5])
  })

  it('holds at most four levels, the chart showing three history items beside the live pass', () => {
    expect(MAX_LEVELS).toBe(4)
    expect(levelListInvalid(0.1, '1, 2, 5', () => null)).toBeNull()
    expect(levelListInvalid(0.1, '1, 2, 5, 10', () => null)).toContain('At most 4 levels')
  })

  it('asks each further level the Level box’s own question', () => {
    const positive = (v: number) => (v > 0 ? null : 'must be above 0')
    expect(levelListInvalid(1, '5, 0', positive)).toBe('Further level 0: must be above 0')
    expect(levelListInvalid(1, 'x', positive)).toContain('"x"')
  })
})

describe('a list on screen', () => {
  it('names the pass in the progress line while it runs, and nothing otherwise', () => {
    expect(levelListPrefix(sequence(), 'W')).toBe('Level 2 of 3 (1 W) · ')
    expect(levelListPrefix(sequence({ running: false }), 'W')).toBe('')
    expect(levelListPrefix(null, 'W')).toBe('')
  })

  it('checks on each saved pass once, however often the status is read', () => {
    const handled = new Set<number>()
    expect(newlySavedPasses(sequence({ savedResultIds: [41] }), handled)).toEqual([41])
    handled.add(41)
    expect(newlySavedPasses(sequence({ savedResultIds: [41] }), handled)).toEqual([])
    expect(newlySavedPasses(sequence({ savedResultIds: [41, 42] }), handled)).toEqual([42])
    expect(newlySavedPasses(null, handled)).toEqual([])
  })
})

describe('useSweep across the gap between two passes', () => {
  afterEach(() => vi.restoreAllMocks())

  function finished(): SweepProgressFrame {
    return {
      header: { msgType: StreamMsgType.SweepProgress, channel: StreamChannel.Left, flags: 0, seq: 0, x0: 0, dx: 0, nPoints: 0 },
      index: 3,
      total: 3,
      currentX: 0,
      phase: SweepPhase.Finished,
    } as SweepProgressFrame
  }

  function status(running: boolean, list: ThdLevelSequenceStatus | null): ThdSweepStatus {
    return {
      running, phase: 'Finished', index: 3, total: 3, currentFreqHz: 0, generatorAmpDbv: -20, axis: 'Frequency',
      currentAmplitudeVolt: 0, error: null, points: [], thdMethod: 'Conventional', levelSequence: list,
    }
  }

  // A pass finishing is not the run finishing: the list saves it and starts the next, and a client
  // that read the Finished frame as the end would light RUN and release the measurement switch for
  // the length of the save.
  it('stays running when a pass of a running list finishes, and stops when the list says so', async () => {
    const sweep = useSweep()
    vi.spyOn(api, 'getSweepStatus').mockResolvedValue(status(true, sequence()))
    sweep.apply(status(true, sequence()))

    sweep.ingestProgress(finished())
    expect(sweep.running.value).toBe(true)

    sweep.apply(status(false, sequence({ running: false, pass: 3 })))
    sweep.ingestProgress(finished())
    expect(sweep.running.value).toBe(false)
  })

  it('reads a Finished frame as the end of an ordinary run, as before', () => {
    const sweep = useSweep()
    vi.spyOn(api, 'getSweepStatus').mockResolvedValue(status(false, null))
    sweep.apply(status(false, null))
    sweep.ingestProgress(finished())
    expect(sweep.running.value).toBe(false)
  })
})

describe('the list is wired through the panel and the screen', () => {
  it('the panel emits every level, stores the list with its mode and unit, and empties it when either changes', () => {
    const panel = read('components', 'SweepConfigPanel.vue')
    expect(panel).toContain('run: [request: ThdSweepStartRequest, levels: number[]]')
    expect(panel).toContain('}, runLevels.value)')
    expect(panel).toContain('...furtherLevelsParams()')
    expect(panel).toContain("stored.furtherLevelsMode === form.level.mode")
    expect(panel).toContain("if (!restoring) form.furtherLevels = ''")
  })

  it('the screen starts a list with the measurement to save into, and checks each pass on', () => {
    const app = read('App.vue')
    expect(app).toContain('await startLevelSweep({')
    expect(app).toContain('measurementTypeId: typeId')
    expect(app).toContain('chartAnnotations: liveAnnotations.value')
    expect(app).toContain('newlySavedPasses(sequence, handledLevelPasses)')
    expect(app).toContain("await addOverlay(id, 'ThdVsFrequency')")
  })
})
