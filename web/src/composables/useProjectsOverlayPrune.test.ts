import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type MeasurementDetail, type MeasurementType, type Project, type ProjectSession } from '../api/client'
import { useMeasurements } from './useMeasurements'
import { useProjects } from './useProjects'

const amp: Project = { id: 1, name: 'GM70 amp', notes: null, createdUtc: '2026-10-17T10:00:00Z' }

function type(id: number, name: string): MeasurementType {
  return { id, projectId: 1, kind: 'ThdVsFrequency', name, notes: null, paramsJson: '{}', sortOrder: id, createdUtc: '' }
}

function detail(resultId: number, measurementTypeId: number): MeasurementDetail {
  return {
    resultId,
    measurementTypeId,
    projectName: amp.name,
    measurementTypeName: `m${measurementTypeId}`,
    kind: 'ThdVsFrequency',
    name: `run ${resultId}`,
    notes: null,
    timestampUtc: '',
    paramsJson: '{}',
    sampleRateHz: 192000,
    fftSize: 131072,
    channels: 1,
  } as unknown as MeasurementDetail
}

/**
 * A checked history item outlives a measurement *switch* on purpose — that is the comparison the
 * overlay list is most useful for. It must not outlive the measurement itself: delete a
 * measurement with one of its results checked on, make a new one of the same kind, and the old
 * result was still being drawn, with no History row to uncheck it from (reported 2026-10-17).
 */
describe('useProjects: overlays of a measurement that is gone', () => {
  beforeEach(async () => {
    vi.restoreAllMocks()
    vi.spyOn(api, 'getProjectSession').mockResolvedValue({ open: true, path: 'C:\\P\\amp.tbench', project: amp } satisfies ProjectSession)
    vi.spyOn(api, 'listRecentProjects').mockResolvedValue([])
    await useProjects().refreshSession()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('are dropped when its type stops being in the project, and the others are kept', async () => {
    const measurements = useMeasurements()
    measurements.overlays.value = [
      { id: 10, detail: detail(10, 7), visible: true } as never,
      { id: 11, detail: detail(11, 8), visible: true } as never,
      { id: 12, detail: detail(12, 7), visible: false } as never,
    ]

    vi.spyOn(api, 'listMeasurementTypes').mockResolvedValue([type(8, 'still here')])
    await useProjects().loadTypes(1)

    expect(measurements.overlays.value.map((o) => o.id)).toEqual([11])
  })

  it('leaves the list object alone when nothing is dropped, so no chart redraws for free', async () => {
    const measurements = useMeasurements()
    measurements.overlays.value = [{ id: 11, detail: detail(11, 8), visible: true } as never]
    // Read back rather than kept: a ref hands out a reactive proxy, not the array that went in.
    const before = measurements.overlays.value

    vi.spyOn(api, 'listMeasurementTypes').mockResolvedValue([type(8, 'still here')])
    await useProjects().loadTypes(1)

    expect(measurements.overlays.value).toBe(before)
  })
})

/**
 * And a checked history item is not drawn on another measurement's screen either, as of 2026-10-30.
 * It used to, deliberately — one measurement's stored run drawn under another's is a real
 * comparison — but the item carried over could not be taken off again on any screen but the FFT
 * one, which is the trap `measurements/overlayScope.ts` records three earlier answers to. Joost
 * met it twice in a day on the impulse screen and called it: each measurement shows only its own.
 * Since 2026-12-06 the selection is parked with its measurement rather than thrown away, and comes
 * back when that measurement is opened again.
 */
describe('useProjects: overlays when the open measurement changes', () => {
  beforeEach(async () => {
    vi.restoreAllMocks()
    vi.spyOn(api, 'getProjectSession').mockResolvedValue({ open: true, path: 'C:\\P\\amp.tbench', project: amp } satisfies ProjectSession)
    vi.spyOn(api, 'listRecentProjects').mockResolvedValue([])
    vi.spyOn(api, 'listMeasurementTypes').mockResolvedValue([type(7, 'one'), type(8, 'two')])
    vi.spyOn(api, 'cancelRuns').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'stopAcquisition').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'setGenerator').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'applyMeasurementType').mockResolvedValue({ spectrum: null, generator: null, acquisition: null } as never)

    const projects = useProjects()
    projects.setRunActive(false)
    await projects.refreshSession()
    await projects.loadTypes(1)
    await projects.selectType(7)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('are all unchecked, whichever measurement they came from', async () => {
    const measurements = useMeasurements()
    measurements.overlays.value = [
      { id: 10, detail: detail(10, 7), visible: true } as never,
      { id: 11, detail: detail(11, 8), visible: false } as never,
    ]

    await useProjects().selectType(8)

    // Not the prune's doing: both of these belong to a measurement that is still there.
    expect(measurements.overlays.value).toEqual([])
  })

  it('survive re-selecting the measurement that is already open, which changes nothing', async () => {
    const measurements = useMeasurements()
    measurements.overlays.value = [{ id: 10, detail: detail(10, 7), visible: true } as never]

    await useProjects().selectType(7)

    // Unchecking what the user has just ticked would be the worst reading of a click on the row
    // they are already on.
    expect(measurements.overlays.value.map((o) => o.id)).toEqual([10])
  })

  it('are cleared by a create too, since creating one ends in selecting it', async () => {
    const measurements = useMeasurements()
    measurements.overlays.value = [{ id: 10, detail: detail(10, 7), visible: true } as never]

    vi.spyOn(api, 'createMeasurementType').mockResolvedValue({ id: 9 })
    vi.spyOn(api, 'listMeasurementTypes').mockResolvedValue([type(7, 'one'), type(8, 'two'), type(9, 'new')])
    const projects = useProjects()
    const id = await projects.createMeasurementType(1, { kind: 'ThdVsFrequency', name: 'new', notes: null })
    await projects.selectType(id)

    expect(measurements.overlays.value).toEqual([])
  })
})

describe('useProjects: a measurement gets its own checked items back on return', () => {
  beforeEach(async () => {
    vi.restoreAllMocks()
    vi.spyOn(api, 'getProjectSession').mockResolvedValue({ open: true, path: 'C:\\P\\amp.tbench', project: amp } satisfies ProjectSession)
    vi.spyOn(api, 'listRecentProjects').mockResolvedValue([])
    vi.spyOn(api, 'listMeasurementTypes').mockResolvedValue([type(7, 'one'), type(8, 'two')])
    vi.spyOn(api, 'cancelRuns').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'stopAcquisition').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'setGenerator').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'applyMeasurementType').mockResolvedValue({ spectrum: null, generator: null, acquisition: null } as never)
    // What ticking a result fetches: its detail, and for a sweep its points.
    vi.spyOn(api, 'getMeasurement').mockImplementation(async (id: number) => detail(id, id < 20 ? 7 : 8))
    vi.spyOn(api, 'getStoredSweep').mockResolvedValue({ points: [] } as never)

    const projects = useProjects()
    projects.setRunActive(false)
    await projects.refreshSession()
    await projects.loadTypes(1)
    await projects.selectType(7)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** Lets the un-awaited restore finish: one fetch chain per item. */
  async function settle() {
    for (let i = 0; i < 20; i++) await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  it('restores the checked items, in the order they were checked, and only the checked ones', async () => {
    const measurements = useMeasurements()
    measurements.overlays.value = [
      { id: 12, detail: detail(12, 7), visible: true } as never,
      { id: 10, detail: detail(10, 7), visible: true } as never,
      { id: 11, detail: detail(11, 7), visible: false } as never,
    ]

    await useProjects().selectType(8)
    await settle()
    expect(measurements.overlays.value).toEqual([])

    await useProjects().selectType(7)
    await settle()
    // The order is each run's dash and tint, so it has to come back as it was.
    expect(measurements.overlays.value.map((o) => [o.id, o.visible])).toEqual([[12, true], [10, true]])
  })

  it('keeps each measurement’s selection apart', async () => {
    const measurements = useMeasurements()
    measurements.overlays.value = [{ id: 10, detail: detail(10, 7), visible: true } as never]
    await useProjects().selectType(8)
    await settle()
    measurements.overlays.value = [{ id: 20, detail: detail(20, 8), visible: true } as never]

    await useProjects().selectType(7)
    await settle()
    expect(measurements.overlays.value.map((o) => o.id)).toEqual([10])

    await useProjects().selectType(8)
    await settle()
    expect(measurements.overlays.value.map((o) => o.id)).toEqual([20])
  })

  it('skips a result that can no longer be fetched rather than failing the rest', async () => {
    const measurements = useMeasurements()
    measurements.overlays.value = [
      { id: 10, detail: detail(10, 7), visible: true } as never,
      { id: 13, detail: detail(13, 7), visible: true } as never,
    ]
    await useProjects().selectType(8)
    await settle()

    vi.spyOn(api, 'getMeasurement').mockImplementation(async (id: number) => {
      if (id === 10) throw new Error('404')
      return detail(id, 7)
    })
    await useProjects().selectType(7)
    await settle()
    expect(measurements.overlays.value.map((o) => o.id)).toEqual([13])
  })

  it('forgets a parked selection when its measurement is gone, or a new one with the same id would inherit it', async () => {
    const measurements = useMeasurements()
    measurements.overlays.value = [{ id: 10, detail: detail(10, 7), visible: true } as never]
    await useProjects().selectType(8)
    await settle()

    vi.spyOn(api, 'listMeasurementTypes').mockResolvedValue([type(8, 'two')])
    await useProjects().loadTypes(1)
    vi.spyOn(api, 'listMeasurementTypes').mockResolvedValue([type(7, 'reused id'), type(8, 'two')])
    await useProjects().loadTypes(1)

    await useProjects().selectType(7)
    await settle()
    expect(measurements.overlays.value).toEqual([])
  })

  it('forgets every parked selection when the project changes, type ids being per project', async () => {
    const measurements = useMeasurements()
    measurements.overlays.value = [{ id: 10, detail: detail(10, 7), visible: true } as never]
    await useProjects().selectType(8)
    await settle()

    const other: Project = { ...amp, id: 2, name: 'other' }
    vi.spyOn(api, 'getProjectSession').mockResolvedValue({ open: true, path: 'C:\\P\\other.tbench', project: other } satisfies ProjectSession)
    await useProjects().refreshSession()
    await useProjects().selectType(7)
    await settle()
    expect(measurements.overlays.value).toEqual([])
  })

  it('parks the rest of a restore that a second switch interrupts, and takes back what landed late', async () => {
    const measurements = useMeasurements()
    measurements.overlays.value = [
      { id: 10, detail: detail(10, 7), visible: true } as never,
      { id: 12, detail: detail(12, 7), visible: true } as never,
    ]
    await useProjects().selectType(8)
    await settle()

    // The first fetch of the restore is held until after the user has moved on again.
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => (release = resolve))
    vi.spyOn(api, 'getMeasurement').mockImplementation(async (id: number) => {
      if (id === 10) await gate
      return detail(id, id < 20 ? 7 : 8)
    })
    const back = useProjects().selectType(7)
    await back
    await useProjects().selectType(8)
    release()
    await settle()
    // Nothing of measurement 7's on measurement 8's screen…
    expect(measurements.overlays.value).toEqual([])

    // …and the whole of it back on 7's.
    await useProjects().selectType(7)
    await settle()
    expect(measurements.overlays.value.map((o) => o.id)).toEqual([10, 12])
  })
})
