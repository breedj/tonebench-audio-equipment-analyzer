import type { DeviceStatus } from '../api/client'

/**
 * What the status bar's device pill and telemetry group say, and what colour they say it in.
 *
 * Pure, and not inside the component, for the usual reason here: nothing in a `.vue` is testable
 * under the node environment vitest runs in. What is worth pinning is which rows exist in which
 * state — a QA403 that has gone offline keeps its row and shows dashes, where an analyzer that has
 * no sensors at all has no row to dash — and the one threshold below, which is a judgement about
 * the hardware rather than a formatting choice.
 */

/**
 * Above this the board temperature is called out in amber. Not a fault and not the device's own
 * limit: a QA403 sitting on a bench reads about 25 °C, and the vendor's own software shows the
 * figure without ever colouring it. 45 °C is "this is warmer than a QA403 on a bench normally
 * runs" — worth a glance before a noise measurement is believed, since the analyzer's own floor
 * moves with it — rather than "stop". Nothing in the app acts on it.
 */
export const TELEMETRY_WARM_C = 45

/** The dash a reading that cannot be taken shows. An em dash, as the mockup draws it. */
export const TELEMETRY_DASH = '—'

export type TelemetryKey = 'voltage' | 'current' | 'temperature'

export interface TelemetryRow {
  key: TelemetryKey
  /** The caption before the value, or `''` where the glyph alone says it (the three sensors). */
  label: string
  value: string
  /** The whole row in a sentence — the group has no room to explain itself. */
  title: string
  /** The 13 px glyph's `d`, drawn stroked. */
  icon: string
  /** Tailwind text colour for the glyph. */
  iconClass: string
  /** Tailwind classes for the value, so a reading worth noticing can say so on its own. */
  valueClass: string
}

/**
 * The glyphs, from the mockup. Stroked rather than filled, at stroke-width 2.2, so they read at
 * 13 px against the bar's 12 px text.
 */
const ICON = {
  voltage: 'M13 2 4 14h7l-1 8 9-12h-7z',
  current: 'M3 12h4l3-8 4 16 3-8h4',
  temperature: 'M14 14.8V4a2 2 0 1 0-4 0v10.8a4 4 0 1 0 4 0z',
} as const

/** The ordinary value colour — the bar's own text, not the muted caption beside it. */
const VALUE = 'text-neutral-900 dark:text-neutral-100'
const VALUE_WARM = 'font-semibold text-amber-700 dark:text-amber-400'

/**
 * The bar's sensor readings, in the vendor software's order, or an empty array when this analyzer
 * has none to report.
 *
 * **The three sensors are the QA403's own housekeeping** — its USB supply rail, what it draws, and
 * how warm it has become — and an analyzer that does not measure them must not show dashes for
 * something it was never going to answer. A QA403 selected but *offline* keeps the group and dashes
 * it: the group is what the bar's width is laid out around, and one that vanishes the moment a cable
 * is pulled moves every control beside it.
 *
 * The serial number and firmware version were the first two rows here until 2026-12-11, when they
 * moved into the analyzer's own settings dialog (`deviceIdentityRows`): they are read once, at
 * connect, and never change, so they were spending the bar's width on a figure nobody reads twice.
 *
 * Three sensors where the vendor's status bar has four: its ISO Current reads `---` on a QA403, and
 * the register behind it answers a constant (4626, i.e. 0x1212) on this model rather than a
 * current, so there is nothing to show.
 */
export function telemetryRows(status: DeviceStatus | null): TelemetryRow[] {
  if (!status) return []

  // The real analyzer, whether or not it is answering right now. The simulator is deliberately not
  // included although it models a QA403 elsewhere in this bar: it has no sensors, so there is
  // nothing for a dash to stand in for. QA40x, because the kind covers the QA402 as well, whose
  // 0x11/0x12/0x16 sensors are the same three.
  const isQa40x =
    status.deviceKind === 'Hardware'
    || status.splitInputKind === 'Hardware'
    || status.splitOutputKind === 'Hardware'
  const telemetry = status.telemetry

  const rows: TelemetryRow[] = []

  if (telemetry || isQa40x) {
    rows.push({
      key: 'voltage',
      label: '',
      value: telemetry ? `${telemetry.usbVoltageV.toFixed(3)} V` : TELEMETRY_DASH,
      title: 'USB supply voltage',
      icon: ICON.voltage,
      iconClass: 'text-amber-600 dark:text-amber-400',
      valueClass: VALUE,
    })
    rows.push({
      key: 'current',
      label: '',
      value: telemetry ? `${telemetry.usbCurrentMa.toFixed(0)} mA` : TELEMETRY_DASH,
      title: 'USB supply current',
      icon: ICON.current,
      iconClass: 'text-violet-600 dark:text-violet-400',
      valueClass: VALUE,
    })
    const warm = telemetry != null && telemetry.temperatureC >= TELEMETRY_WARM_C
    rows.push({
      key: 'temperature',
      label: '',
      value: telemetry ? `${telemetry.temperatureC.toFixed(1)} °C` : TELEMETRY_DASH,
      title: warm
        ? `Board temperature — above ${TELEMETRY_WARM_C} °C, which is warmer than this analyzer normally runs. Its own noise floor moves with it.`
        : 'Board temperature',
      icon: ICON.temperature,
      iconClass: warm ? 'text-amber-500' : 'text-orange-600 dark:text-orange-400',
      valueClass: warm ? VALUE_WARM : VALUE,
    })
  }

  return rows
}

/** One row of the "Open device" card at the top of the QA40x and sound-card settings dialogs. */
export interface IdentityRow {
  key: 'device' | 'serial' | 'firmware'
  label: string
  value: string
  title: string
}

/**
 * What the open analyzer called itself when it was connected: its name, serial number and firmware.
 * Shown in the analyzer's own settings dialog rather than on the status bar, where it spent the
 * width of two readings on figures that are read once at connect and never change.
 *
 * Empty while nothing is open — the dialog then says so in a sentence rather than dashing three
 * rows. **A sound card has no serial number** (the device reports `—`), so that row is left out
 * rather than printed as a dash beside a real one; and what a sound card reports as its
 * "firmware" is the PortAudio library's version, so it is labelled as that. A split reports both
 * halves in each field, in signal order, and keeps the plain labels.
 */
export function deviceIdentityRows(status: DeviceStatus | null): IdentityRow[] {
  if (!status?.connected) return []
  const rows: IdentityRow[] = [
    { key: 'device', label: 'Device', value: status.productName, title: 'What the open analyzer calls itself' },
  ]
  const serial = status.serialNumber?.trim() ?? ''
  if (serial !== '' && serial !== TELEMETRY_DASH) {
    rows.push({ key: 'serial', label: 'Serial number', value: serial, title: 'Serial number, read from the device when it was opened' })
  }
  const firmware = status.firmwareVersion?.trim() ?? ''
  if (firmware !== '') {
    const library = status.deviceKind === 'SoundCard'
    rows.push({
      key: 'firmware',
      label: library ? 'Audio library' : 'Firmware',
      value: firmware,
      title: library
        ? 'A sound card reports no firmware of its own: this is the version of PortAudio, the library the app reaches it through.'
        : 'Firmware version, read from the device when it was opened',
    })
  }
  return rows
}

/** Connected, selected but not answering, or gone while we were using it. */
export type DeviceTone = 'connected' | 'offline' | 'removed'

export interface DevicePill {
  /** What the device calls itself once it has answered, otherwise what the Analyzer dropdown calls it. */
  name: string
  /** The one word beside it. */
  state: string
  tone: DeviceTone
  title: string
}

/**
 * The pill at the left-hand end: a dot, a name and a word. `kindLabel` is what the Analyzer
 * dropdown calls the *selected* analyzer, used before one has answered — a disconnected QA403 has
 * no `productName` to print, and an empty pill reads as a rendering fault rather than as an
 * offline device.
 */
export function devicePill(status: DeviceStatus | null, kindLabel: string): DevicePill {
  if (!status) {
    return {
      name: kindLabel,
      state: 'starting…',
      tone: 'offline',
      title: 'Waiting for the first status read.',
    }
  }
  if (status.connected) {
    return {
      name: status.productName,
      state: 'connected',
      tone: 'connected',
      title: 'The analyzer is open and answering.',
    }
  }
  if (status.deviceLost) {
    return {
      name: kindLabel,
      state: 'removed',
      tone: 'removed',
      title:
        'The analyzer stopped responding — it was unplugged or powered off. Plug it back in and press Connect.',
    }
  }
  return {
    name: kindLabel,
    state: 'offline',
    tone: 'offline',
    title: 'No analyzer is open. Press Connect to look for one.',
  }
}

/** One class string per tone, kept beside the union so neither can drift. */
export const DEVICE_DOT_CLASS: Record<DeviceTone, string> = {
  connected: 'bg-emerald-500 ring-emerald-100 dark:ring-emerald-900/60',
  offline: 'bg-neutral-400 ring-neutral-200 dark:ring-neutral-700',
  removed: 'bg-red-500 ring-red-100 dark:ring-red-900/60',
}

export interface GeneratorRateReadout {
  text: string
  title: string
}

/**
 * The rate the generating half is pinned to, for the status bar — or null when there is nothing to
 * say.
 *
 * <p><b>Why this exists at all</b> (asked 2026-11-14, in those words: "how do I see the selected
 * rate when the dialog is closed, nothing reminds me about it"). Every other reader of
 * `generatorRateOverrideHz` uses it to <i>refuse</i> a run or to <i>suppress</i> a warning — the two
 * chirp panels, the impedance panel, the generator-rate notice. Nothing displayed it, so on a bench
 * that was working correctly the app was silent about the single setting that decides what is being
 * measured. The split dialog knows, and closing it took the knowledge with it.</p>
 *
 * <p><b>Only when it is pinned</b>, which is the whole point of showing it. A generator following
 * the capture rate is one clock and one number, and that number is already on the measurement
 * screen's own Sample rate control; a second readout repeating it would be noise on every bench.
 * What is worth a line is precisely the case where the two differ.</p>
 *
 * <p><b>Neutral, never amber.</b> A 44.1 kHz generator against a 192 kHz capture is not a fault —
 * it is the configuration a DAC measurement wants, and the screens that cannot run a chirp on it
 * already say so beside their own Run buttons. Colouring it here would cry wolf over a deliberate
 * setup.</p>
 *
 * <p><b>It does not name the capture rate, and must not.</b> The status bar is global while the
 * capture rate belongs to the measurement: the FFT screen holds its own (its Sample rate control,
 * read through <c>SpectrumConfigPanel.getSampleRateHz</c>), and the response screens derive theirs
 * from the chosen span. A bar that quoted one number would be wrong on most screens and stale on
 * the rest. It says what is true everywhere — the generator is pinned to this — and points at where
 * the other half lives.</p>
 */
export function generatorRateReadout(
  generatorRateOverrideHz: number | null | undefined,
): GeneratorRateReadout | null {
  if (typeof generatorRateOverrideHz !== 'number'
    || !Number.isFinite(generatorRateOverrideHz)
    || generatorRateOverrideHz <= 0) {
    return null
  }

  const text = `${formatRateKhz(generatorRateOverrideHz)} kHz`

  return {
    text,
    title:
      `This bench's generating half is pinned to ${text}, whatever the measurement captures at — `
      + 'they are two clocks. Change it in the split device settings; the capture rate is the '
      + "measurement screen's own.",
  }
}

/** 44100 -> "44.1", 192000 -> "192". Trailing zeros dropped, as every rate label here does. */
function formatRateKhz(hz: number): string {
  return Number((hz / 1000).toFixed(3)).toString()
}

/**
 * Who the "Database damaged" line is about, and what the reader can do about it.
 *
 * <p><b>The message used to end "see the log", which is not an action.</b> The log's own advice is
 * addressed to whoever is working on the code: rebuild the file row by row, see a document that is
 * not shipped. Reported from a real bench on 2026-11-15 as, in the user's words, "how do I actually
 * deal with this message as a user" — and the honest answer was that there was no way to.</p>
 *
 * <p>Two cases, two sets of words, because they are not the same trouble. The <b>configuration</b>
 * file holds settings, the recent-projects list and the loopback and impedance-fixture
 * calibrations — the last of which cannot be recreated without putting the fixture back on the
 * bench — and it can be rebuilt from here. A damaged <b>project</b> file holds measurements, has no
 * repair in this app, and the one thing worth saying is to stop writing to it.</p>
 *
 * <p>Which it is comes from <c>configDatabaseRepairable</c> on the status rather than from reading
 * the sentence, since a parser over prose is no way to decide what to offer.</p>
 */
export interface DatabaseProblemAdvice {
  /** SQLite's own words, as the status carries them. */
  problem: string
  /** What is at stake and what to do, in a sentence. */
  advice: string
  /** Whether to offer the rebuild. */
  canRepair: boolean
}

export function databaseProblemAdvice(status: DeviceStatus | null): DatabaseProblemAdvice | null {
  const problem = status?.databaseProblem
  if (!problem) return null

  return status?.configDatabaseRepairable
    ? {
        problem,
        advice:
          'This file holds your settings, the recent-projects list and the loopback and '
          + 'impedance-fixture calibrations. Your projects are separate files and are not affected. '
          + 'Repair rebuilds it from whatever still reads and keeps the damaged one beside it.',
        canRepair: true,
      }
    : {
        problem,
        advice:
          'This is the open project file, so it holds measurements. Close it rather than carrying '
          + 'on — every save writes into a file that is already wrong — and keep a copy before '
          + 'anything else.',
        canRepair: false,
      }
}
