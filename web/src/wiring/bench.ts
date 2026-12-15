/**
 * Which hardware a wiring figure is drawn for.
 *
 * A figure is cables hung off connector coordinates (`wiring.ts`), so the same drawing serves three
 * benches as long as each bench puts its sockets on those coordinates: a QA40x has all eight BNCs, a
 * sound card has its line jacks where the QA40x has its **+** connectors, and a split bench is two
 * boxes, the generating device's outputs on the left and the capturing device's inputs on the right.
 * That is the whole reason a figure needs no second copy per bench.
 *
 * Pure, so it is testable under the node environment the suite runs in.
 */
import type { ConnectorId } from './wiring'

/** One device's drawing. The simulator draws as a QA40x: it stands in for one. */
export type BenchHalf = 'qa40x' | 'soundcard'

export interface Bench {
  /** The device that plays the stimulus. */
  output: BenchHalf
  /** The device that captures. */
  input: BenchHalf
  /** Two devices, drawn as two boxes. False means one device, and then `output === input`. */
  split: boolean
  /**
   * The name printed on the output device's box: its kind ("Sound card", "QA40x"), never the device's
   * own name — a figure is read as how to cable *a* bench, and "MOTU M4" on it reads as a requirement
   * (Joost, 2026-12-15). The device's own name is `deviceName`, said in the line above the figure.
   */
  outputLabel?: string
  /** The name printed on the input device's box (a split bench only). */
  inputLabel?: string
  /** The connected device's own name, for the line above a figure; never drawn on it. */
  deviceName?: string
}

/** What every manual page draws: the QA403 it was written against. */
export const QA40X_BENCH: Bench = { output: 'qa40x', input: 'qa40x', split: false }

/** The kinds `DeviceStatus.deviceKind` and the split halves report. */
type DeviceKind = 'Hardware' | 'Simulated' | 'SoundCard' | 'Split'
type HalfKind = 'Hardware' | 'Simulated' | 'SoundCard'

export interface BenchStatus {
  deviceKind?: DeviceKind | string | null
  productName?: string | null
  splitInputKind?: HalfKind | string | null
  splitOutputKind?: HalfKind | string | null
}

function halfOf(kind: string | null | undefined): BenchHalf {
  return kind === 'SoundCard' ? 'soundcard' : 'qa40x'
}

function halfLabel(half: BenchHalf): string {
  return half === 'soundcard' ? 'Sound card' : 'QA40x'
}

/** The bench a device status describes. An unknown or missing status draws the QA40x. */
export function benchFromStatus(status: BenchStatus | null | undefined): Bench {
  if (!status) return QA40X_BENCH
  if (status.deviceKind === 'Split') {
    const output = halfOf(status.splitOutputKind)
    const input = halfOf(status.splitInputKind)
    return { output, input, split: true, outputLabel: halfLabel(output), inputLabel: halfLabel(input) }
  }
  const half = halfOf(status.deviceKind)
  const name = status.productName?.trim()
  const bench: Bench = { output: half, input: half, split: false, outputLabel: halfLabel(half) }
  if (name) bench.deviceName = name
  return bench
}

/** Which device a connector belongs to on this bench. */
export function deviceOf(bench: Bench, id: ConnectorId): BenchHalf {
  return id.startsWith('out') ? bench.output : bench.input
}

/**
 * Whether the connector exists on this bench. A sound card has no **−** sockets: its line jacks sit
 * where the QA40x has its **+** connectors, and a scene that needs a − (a balanced drive) has to ask.
 */
export function hasConnector(bench: Bench, id: ConnectorId): boolean {
  return deviceOf(bench, id) === 'qa40x' || id.endsWith('+')
}

/**
 * The shorting plugs that apply on this bench: only on a QA40x's own inputs. A sound card's inputs
 * are not left floating the way an unterminated QA40x − input is, and there is nothing to fit one to.
 */
export function plugsFor(bench: Bench, terminate: readonly ConnectorId[]): ConnectorId[] {
  return terminate.filter((id) => deviceOf(bench, id) === 'qa40x')
}

/** A one-line description of the bench, for a heading under a figure. */
export function benchSummary(bench: Bench): string {
  if (bench.split) return `${bench.outputLabel ?? halfLabel(bench.output)} plays, ${bench.inputLabel ?? halfLabel(bench.input)} captures`
  return bench.deviceName ?? bench.outputLabel ?? halfLabel(bench.output)
}
