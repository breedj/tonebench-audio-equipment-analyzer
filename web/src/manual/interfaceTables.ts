// The two tables on the user-interface page — which rail buttons and which drawer tabs each
// measurement has — built from the code that builds the screens, not typed.
//
// They change whenever a panel moves, and nothing fails when a hand-written copy is left behind.
// `interfaceTables.test.ts` checks that every measurement kind has a row, so a new kind cannot
// reach the manual without one.
import { MEASUREMENT_KINDS } from '../measurements/kinds'
import { CMRR_DRAWER_TABS, CMRR_RAIL_ITEMS } from '../layout/cmrrRailItems'
import { CROSSTALK_DRAWER_TABS, CROSSTALK_RAIL_ITEMS } from '../layout/crosstalkRailItems'
import { FFT_RAIL_ITEMS, fftDrawerTabs } from '../layout/fftRailItems'
import { IMPEDANCE_RAIL_ITEMS, impedanceDrawerTabs } from '../layout/impedanceRailItems'
import { IMPULSE_RAIL_ITEMS, impulseDrawerTabs } from '../layout/impulseRailItems'
import { INPUT_NOISE_DRAWER_TABS, INPUT_NOISE_RAIL_ITEMS } from '../layout/inputNoiseRailItems'
import { MONITOR_DRAWER_TABS, MONITOR_RAIL_ITEMS } from '../layout/monitorRailItems'
import { OUTPUT_IMPEDANCE_DRAWER_TABS, OUTPUT_IMPEDANCE_RAIL_ITEMS } from '../layout/outputImpedanceRailItems'
import { POT_TRACKING_DRAWER_TABS, POT_TRACKING_RAIL_ITEMS } from '../layout/potTrackingRailItems'
import { RESPONSE_RAIL_ITEMS, responseDrawerTabs } from '../layout/responseRailItems'
import { SCOPE_RAIL_ITEMS, scopeDrawerTabs } from '../layout/scopeRailItems'
import { sweepDrawerTabs, sweepRailItems } from '../layout/sweepRailItems'
import { WOW_FLUTTER_DRAWER_TABS, WOW_FLUTTER_RAIL_ITEMS } from '../layout/wowFlutterRailItems'
import type { RailItemSpec } from '../layout/iconRail'
import type { DrawerTabSpec } from '../layout/resultsDrawer'

export interface InterfaceRow {
  /** The measurement's own name, as the picker spells it. */
  kind: string
  /** The Setup group of the rail, top to bottom. */
  setup: string[]
  /** The View group of the rail, top to bottom. */
  view: string[]
  /** The drawer's tabs, left to right. */
  tabs: string[]
  /** The tabs that are only there while a switch is on, or on a run that needs them. */
  optionalTabs: string[]
}

function labels(items: readonly RailItemSpec[], group: 'setup' | 'view'): string[] {
  return items.filter((i) => i.group === group).map((i) => i.label)
}

/** Every tab a drawer can show, and which of those a screen shows only some of the time. */
function tabLists(all: readonly DrawerTabSpec[], some: readonly DrawerTabSpec[]) {
  const always = new Set(some.filter((t) => !t.hidden).map((t) => t.id))
  return {
    tabs: all.filter((t) => !t.hidden).map((t) => t.label),
    optionalTabs: all.filter((t) => !t.hidden && !always.has(t.id)).map((t) => t.label),
  }
}

function row(
  kind: string,
  rail: readonly RailItemSpec[],
  all: readonly DrawerTabSpec[],
  some: readonly DrawerTabSpec[] = all,
): InterfaceRow {
  return { kind, setup: labels(rail, 'setup'), view: labels(rail, 'view'), ...tabLists(all, some) }
}

const KIND_LABEL = new Map(MEASUREMENT_KINDS.map((k) => [k.kind, k.label]))
const name = (kind: string) => KIND_LABEL.get(kind) ?? kind

const fftAll = fftDrawerTabs({ spectrogram: true, oscilloscope: true, harmonics: true, otherPeaks: true, ripple: true, dynamicRange: true, meters: true, goniometer: true })
const fftSome = fftDrawerTabs({ spectrogram: false, oscilloscope: false, harmonics: false, otherPeaks: false, ripple: false, dynamicRange: false, meters: false, goniometer: false })
const responseAll = (stepped: boolean) => responseDrawerTabs({ stepped, fitted: true })
const responseSome = (stepped: boolean) => responseDrawerTabs({ stepped, fitted: false })

/** One row per measurement kind, in the picker's own order. */
export const INTERFACE_ROWS: readonly (InterfaceRow & { id: string })[] = [
  { id: 'FFTSpectrum', ...row(name('FFTSpectrum'), FFT_RAIL_ITEMS, fftAll, fftSome) },
  { id: 'ThdVsFrequency', ...row(name('ThdVsFrequency'), sweepRailItems(true), sweepDrawerTabs()) },
  { id: 'ThdVsAmplitude', ...row(name('ThdVsAmplitude'), sweepRailItems(false), sweepDrawerTabs(true)) },
  { id: 'ImdVsAmplitude', ...row(name('ImdVsAmplitude'), sweepRailItems(false), sweepDrawerTabs()) },
  { id: 'Monitor', ...row(name('Monitor'), MONITOR_RAIL_ITEMS, MONITOR_DRAWER_TABS) },
  { id: 'InputNoise', ...row(name('InputNoise'), INPUT_NOISE_RAIL_ITEMS, INPUT_NOISE_DRAWER_TABS) },
  { id: 'FrequencyResponse', ...row(name('FrequencyResponse'), RESPONSE_RAIL_ITEMS, responseAll(false), responseSome(false)) },
  { id: 'ImpulseResponse', ...row(name('ImpulseResponse'), IMPULSE_RAIL_ITEMS, impulseDrawerTabs()) },
  { id: 'SteppedResponse', ...row(name('SteppedResponse'), RESPONSE_RAIL_ITEMS, responseAll(true), responseSome(true)) },
  { id: 'WowFlutter', ...row(name('WowFlutter'), WOW_FLUTTER_RAIL_ITEMS, WOW_FLUTTER_DRAWER_TABS) },
  { id: 'Oscilloscope', ...row(name('Oscilloscope'), SCOPE_RAIL_ITEMS, scopeDrawerTabs()) },
  { id: 'Impedance', ...row(name('Impedance'), IMPEDANCE_RAIL_ITEMS, impedanceDrawerTabs()) },
  { id: 'OutputImpedance', ...row(name('OutputImpedance'), OUTPUT_IMPEDANCE_RAIL_ITEMS, OUTPUT_IMPEDANCE_DRAWER_TABS) },
  { id: 'Crosstalk', ...row(name('Crosstalk'), CROSSTALK_RAIL_ITEMS, CROSSTALK_DRAWER_TABS) },
  { id: 'Cmrr', ...row(name('Cmrr'), CMRR_RAIL_ITEMS, CMRR_DRAWER_TABS) },
  { id: 'PotTracking', ...row(name('PotTracking'), POT_TRACKING_RAIL_ITEMS, POT_TRACKING_DRAWER_TABS) },
]
