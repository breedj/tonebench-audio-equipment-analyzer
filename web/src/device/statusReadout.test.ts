import { describe, expect, it } from 'vitest'
import type { DeviceStatus } from '../api/client'
import { databaseProblemAdvice, deviceIdentityRows, devicePill, generatorRateReadout, TELEMETRY_DASH, TELEMETRY_WARM_C, telemetryRows, type TelemetryKey } from './statusReadout'

function status(over: Partial<DeviceStatus> = {}): DeviceStatus {
  return {
    connected: true,
    productName: 'QA403',
    serialNumber: '1077527945',
    firmwareVersion: '60',
    deviceKind: 'Hardware',
    deviceLost: false,
    telemetry: { usbVoltageV: 4.93, usbCurrentMa: 850, temperatureC: 25 },
    ...over,
  } as DeviceStatus
}

function keys(s: DeviceStatus | null): TelemetryKey[] {
  return telemetryRows(s).map((row) => row.key)
}

function value(s: DeviceStatus, key: TelemetryKey): string {
  return telemetryRows(s).find((row) => row.key === key)?.value ?? ''
}

describe('telemetryRows', () => {
  it('reads a connected QA403 the way the vendor software does', () => {
    expect(keys(status())).toEqual(['voltage', 'current', 'temperature'])
    expect(value(status(), 'voltage')).toBe('4.930 V')
    expect(value(status(), 'current')).toBe('850 mA')
    expect(value(status(), 'temperature')).toBe('25.0 °C')
  })

  // The row is what the bar's width is laid out around: a group that vanishes when the cable comes
  // out would move every control beside it, so an offline QA403 keeps its row and dashes it.
  it('keeps every row on an offline QA403, with dashes', () => {
    const offline = status({ connected: false, telemetry: null })
    expect(keys(offline)).toEqual(['voltage', 'current', 'temperature'])
    expect(telemetryRows(offline).map((row) => row.value)).toEqual(Array(3).fill(TELEMETRY_DASH))
  })

  // The opposite case, and the reason the two halves are gated separately: an analyzer with no
  // sensors must not dash three readings it was never going to take.
  it('gives an analyzer with no sensors no rows at all', () => {
    const simulator = status({ deviceKind: 'Simulated', productName: 'Simulated QA403', telemetry: null })
    expect(keys(simulator)).toEqual([])

    const card = status({ deviceKind: 'SoundCard', productName: 'MOTU M4', telemetry: null })
    expect(keys(card)).toEqual([])
  })

  // Moved into the settings dialogs 2026-12-11 (Joost): read once at connect, never changing, and
  // spending the bar's width on it. The bar must not grow them back.
  it('carries no serial number or firmware any more', () => {
    for (const row of telemetryRows(status())) {
      expect(row.value).not.toContain('1077527945')
      expect(row.label).not.toMatch(/S\/N|FW/)
    }
  })

  it('shows nothing at all before the first status read, or for a disconnected sound card', () => {
    expect(telemetryRows(null)).toEqual([])
    expect(keys(status({ deviceKind: 'SoundCard', connected: false, telemetry: null }))).toEqual([])
  })

  it('calls out a board running warm, and only on the temperature', () => {
    const warm = status({ telemetry: { usbVoltageV: 4.93, usbCurrentMa: 850, temperatureC: 48.6 } })
    const rows = telemetryRows(warm)
    const temperature = rows.find((row) => row.key === 'temperature')!
    expect(temperature.value).toBe('48.6 °C')
    expect(temperature.valueClass).toContain('amber')
    expect(temperature.title).toContain(String(TELEMETRY_WARM_C))
    expect(rows.filter((row) => row.valueClass.includes('amber'))).toHaveLength(1)
  })

  it('leaves a board exactly at the threshold alone one tenth below it', () => {
    const at = status({ telemetry: { usbVoltageV: 5, usbCurrentMa: 0, temperatureC: TELEMETRY_WARM_C } })
    const below = status({ telemetry: { usbVoltageV: 5, usbCurrentMa: 0, temperatureC: TELEMETRY_WARM_C - 0.1 } })
    expect(telemetryRows(at).find((row) => row.key === 'temperature')!.valueClass).toContain('amber')
    expect(telemetryRows(below).find((row) => row.key === 'temperature')!.valueClass).not.toContain('amber')
  })
})

describe('deviceIdentityRows', () => {
  const rows = (s: DeviceStatus | null) => deviceIdentityRows(s).map((r) => [r.label, r.value])

  it('names a connected QA403, its serial number and its firmware', () => {
    expect(rows(status())).toEqual([
      ['Device', 'QA403'],
      ['Serial number', '1077527945'],
      ['Firmware', '60'],
    ])
  })

  it('says nothing while no analyzer is open', () => {
    expect(deviceIdentityRows(null)).toEqual([])
    expect(deviceIdentityRows(status({ connected: false }))).toEqual([])
  })

  // A sound card reports a dash for its serial and the PortAudio version as its firmware: the dash
  // is not a reading and the version is not the card's, so neither may be printed as if it were.
  it('leaves a sound card’s missing serial out and calls its version the audio library', () => {
    const card = status({
      deviceKind: 'SoundCard',
      productName: 'MOTU M4 (ASIO)',
      serialNumber: TELEMETRY_DASH,
      firmwareVersion: 'PortAudio V19.7.0-devel',
    })
    expect(rows(card)).toEqual([
      ['Device', 'MOTU M4 (ASIO)'],
      ['Audio library', 'PortAudio V19.7.0-devel'],
    ])
  })

  it('keeps both halves of a split in each field', () => {
    const split = status({
      deviceKind: 'Split',
      productName: 'MOTU M4 → QA403',
      serialNumber: 'out — / in 1077527945',
      firmwareVersion: 'out PortAudio V19.7 / in 60',
    })
    expect(rows(split).map(([label]) => label)).toEqual(['Device', 'Serial number', 'Firmware'])
  })
})

describe('devicePill', () => {
  it('names the device itself once it has answered', () => {
    expect(devicePill(status(), 'QA403')).toMatchObject({ name: 'QA403', state: 'connected', tone: 'connected' })
  })

  // An empty pill reads as a rendering fault rather than as an offline device, and a disconnected
  // analyzer has no productName to print.
  it('falls back to the dropdown’s name for an analyzer that has not answered', () => {
    expect(devicePill(status({ connected: false, productName: '' }), 'Sound card')).toMatchObject({
      name: 'Sound card',
      state: 'offline',
      tone: 'offline',
    })
    expect(devicePill(null, 'QA403').name).toBe('QA403')
  })

  it('distinguishes never-attached from unplugged-while-we-were-using-it', () => {
    expect(devicePill(status({ connected: false }), 'QA403').tone).toBe('offline')
    expect(devicePill(status({ connected: false, deviceLost: true }), 'QA403')).toMatchObject({
      state: 'removed',
      tone: 'removed',
    })
  })
})

/**
 * Asked for 2026-11-14 in those words: "how do I see the selected rate when the dialog is closed,
 * nothing reminds me about it". Every other reader of the pinned generator rate uses it to refuse a
 * run or to suppress a warning, so a correctly configured split said nothing at all about the one
 * setting that decides what is being measured.
 */
describe('generatorRateReadout', () => {
  it('names the pinned rate, in the units the rest of the app uses', () => {
    expect(generatorRateReadout(44100)?.text).toBe('44.1 kHz')
    expect(generatorRateReadout(48000)?.text).toBe('48 kHz')
    expect(generatorRateReadout(176400)?.text).toBe('176.4 kHz')
  })

  /**
   * The case this must not fire on, which is every bench that is not a split and every split whose
   * generator follows. One clock is one number, and that number is already on the measurement
   * screen's Sample rate control — repeating it here would be noise on every bench in the field.
   */
  it('says nothing when the generator follows the capture rate', () => {
    for (const pinned of [0, null, undefined, Number.NaN, -1]) {
      expect(generatorRateReadout(pinned)).toBeNull()
    }
  })

  it('says there are two clocks, and where the other one is set', () => {
    const r = generatorRateReadout(44100)
    expect(r?.title).toContain('44.1 kHz')
    expect(r?.title).toContain('two clocks')
    expect(r?.title).toContain('split device settings')
  })

  /**
   * It must not quote a capture rate. The bar is global and the capture rate belongs to the
   * measurement — the FFT screen holds its own and the response screens derive theirs from a span —
   * so a number here would be wrong on most screens and stale on the rest. Pinned at 44.1 kHz it
   * would be very easy to write "192 kHz" into this sentence and be right on exactly one screen.
   */
  it('quotes no capture rate, because the bar cannot know one', () => {
    const title = generatorRateReadout(44100)!.title
    for (const rate of ['192 kHz', '96 kHz', '48 kHz', '384 kHz']) {
      expect(title, `names a capture rate it cannot know: ${rate}`).not.toContain(rate)
    }
  })
})

/**
 * The "Database damaged" line, which until 2026-11-15 ended "see the log" and offered nothing a
 * user could do -- reported from a bench in exactly those terms. Two files, two sets of words, and
 * only one of them has a repair in this app.
 */
describe('databaseProblemAdvice', () => {
  it('says nothing while both files are sound', () => {
    expect(databaseProblemAdvice(status())).toBeNull()
    expect(databaseProblemAdvice(null)).toBeNull()
  })

  it('offers the rebuild on the configuration file, and says what is in it', () => {
    const advice = databaseProblemAdvice(status({
      databaseProblem: 'configuration database is damaged (Rowid 17 out of order)',
      configDatabaseRepairable: true,
    }))!

    expect(advice.canRepair).toBe(true)
    expect(advice.problem).toContain('Rowid 17 out of order')
    expect(advice.advice).toContain('calibrations')
    // The first thing anyone wants to know, and it is the half the old message never said.
    expect(advice.advice).toContain('projects are separate files')
  })

  it('offers no rebuild on a project file, and says to stop writing to it', () => {
    const advice = databaseProblemAdvice(status({
      databaseProblem: 'project file is damaged (page 9 never used)',
      configDatabaseRepairable: false,
    }))!

    expect(advice.canRepair).toBe(false)
    expect(advice.advice).toContain('Close it')
    expect(advice.advice).not.toContain('Repair')
  })

  /**
   * Which file it is comes from the flag, never from reading the sentence: the two messages are
   * prose, and a parser over prose is no way to decide what to offer.
   */
  it('reads the flag rather than the message', () => {
    const worded = 'configuration database is damaged (something)'
    expect(databaseProblemAdvice(status({ databaseProblem: worded, configDatabaseRepairable: false }))!.canRepair)
      .toBe(false)
  })
})
