<script setup lang="ts">
import ManualDiagram from '../components/ManualDiagram.vue'
import SettingsTable from '../components/SettingsTable.vue'
import { useManual } from '../useManual'

/**
 * The QA451 as this app drives it. The figures marked "measured" were measured on a real QA451B
 * through this app's own driver — see docs/qa451-protocol.md, which carries the runs behind each
 * one. The figures marked "manual" come from QuantAsylum's own QA451 manual and product sheet.
 */
const { showPage } = useManual()

// How the driver applies one load or power command. The kick comes BEFORE the command: the order
// is the whole point (see docs/qa451-protocol.md, "The LED kick is the host-liveness signal").
const commandFlow = `flowchart TD
  A["You press a button"] --> B["Send the LED kick"]
  B --> C["Send the command"]
  C --> D["Wait 300 ms<br/>(1.5 s for DUT power)"]
  D --> E["Read the relays back"]
  E --> F{"Did the relays<br/>do what you asked?"}
  F -->|Yes| G["Show the hardware's answer"]
  F -->|No| H["Try once more"]
  H --> I{"Did it take now?"}
  I -->|Yes| G
  I -->|No| J["Show an error that says<br/>the load did not engage"]`
</script>

<template>
  <div>
    <h1>The programmable load</h1>

    <p>
      A <strong>QuantAsylum QA451</strong> (or QA451B) is a second instrument. It switches a 4 Ω or 8 Ω
      resistive load across an amplifier's output. It can also switch the amplifier's own supply on and
      off, and it measures the current the amplifier draws.
    </p>
    <p>
      It works with any analyzer: a QA403, a sound card or the simulator. It has nothing to do with the
      <strong>Load</strong> knob that the simulator shows. That knob sits on the simulated amplifier's
      output.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test: the amplifier you measure.</td></tr>
        <tr><td>Load</td><td>A resistor an amplifier drives. A real speaker stands in for it when you listen.</td></tr>
        <tr><td>Relay</td><td>A switch that a small current operates. The QA451 uses relays to connect the loads.</td></tr>
        <tr>
          <td>Soft start</td>
          <td>A slow switch-on. The supply first connects through a resistor, so the surge of current stays small.</td>
        </tr>
        <tr>
          <td>Latch</td>
          <td>A fault that stays until you remove power. A latched fault does not clear when you press a button.</td>
        </tr>
        <tr><td>HID</td><td>Human interface device: the standard USB class that keyboards and mice use. The QA451 talks this way.</td></tr>
        <tr><td>DC</td><td>Direct current: a steady voltage that does not swing up and down like audio.</td></tr>
        <tr><td>Class D</td><td>A switching amplifier. Many idle at half their supply voltage on the output.</td></tr>
      </tbody>
    </table>

    <h2>Switch it on</h2>
    <p>
      Nothing about the load appears until you say the bench has one. Most benches do not. Follow these
      steps:
    </p>
    <ol>
      <li>Open <strong>Configuration ▸ Acquisition</strong>: the <strong>Configuration</strong> dialog, then its <strong>Acquisition</strong> tab.</li>
      <li>Set <strong>Programmable load</strong> to the choice that fits your bench.</li>
    </ol>

    <SettingsTable
      :rows="[
        ['None', 'The default. There is no box on the status bar and no dialog. The app never asks the hardware anything.'],
        ['QA451 / QA451B', 'A real one on USB. It needs no driver on Windows. On Linux it needs the udev rule the app installs (see The hardware, below).'],
        ['Simulated', 'A synthetic load with no hardware attached. Use it to try the screens. It is the only way to see the fault warnings, because 60 °C and 15 A are not conditions to arrange on purpose.'],
      ]"
      :headings="['Setting', 'What it means']"
    />

    <p>
      Once you choose one, a box appears at the right-hand end of the
      <button type="button" class="manual-link" @click="showPage('settings')">status bar</button>. It shows:
    </p>
    <ul>
      <li>the model;</li>
      <li>the engaged load;</li>
      <li>the state of the DUT supply;</li>
      <li>the two readings (heatsink temperatures and DUT current).</li>
    </ul>
    <p>
      The box <em>is</em> the button. Click it to open the <strong>Programmable load</strong> dialog.
    </p>
    <p>
      The box has four colours. Grey means idle. Green means a load is engaged. Amber means a warning, such as
      hot or old firmware. Red means a fault, or a load that is not connected. Hover over it for the whole
      state in a sentence.
    </p>

    <div class="manual-note">
      <p>
        When the app starts, it connects to the load and resets it to <strong>no load, DUT power off</strong>.
        When the app shuts down, it puts the load in that same safe state. A missing load never stops the
        app from starting.
      </p>
    </div>

    <h2>The controls</h2>
    <p>The dialog has these controls:</p>

    <SettingsTable
      :rows="[
        ['Open / 4 Ω / 8 Ω', 'Which load is across the amplifier. Open presents about 10 kΩ. It is not an open circuit. The measurement path through the QA451 still works with no load engaged.'],
        ['DUT power', 'The amplifier\'s own supply, through the load\'s high-side switch. Closing it runs a soft start: 10 Ω in series for about a second. The button takes a second and a half to answer. It answers when the supply is actually up.'],
        ['Safe state', 'No load, DUT power off. Leave the bench in this state.'],
        ['Connect', 'Shown when the selected load is not answering. It is also the way back after a latched fault, once you have unplugged the USB cable and plugged it in again.'],
      ]"
    />

    <p>
      The controls grey out while a measurement runs. The dialog says why: <em>A measurement is running —
      stop it before changing the load.</em> A sweep assumes one load for all its points. A change halfway
      would leave a curve whose two halves met different loading.
    </p>

    <p>
      The dialog always shows the <strong>hardware's answer</strong>. It reads the relays back after each
      command. It never shows the button you pressed. This matters on this device. The QA451 can accept a
      command and decline to apply it. A screen that showed your intention would be worse than no screen.
    </p>

    <h3>How one command is applied</h3>
    <ManualDiagram
      :chart="commandFlow"
      label="Flowchart of one load command: send the LED kick, send the command, wait, read the relays back, retry once if they did not change, then show the hardware's answer or an error."
      caption="Each load or power command, as the driver sends it."
    />
    <p>
      The order matters. The QA451 applies a new command only if it has just been told the host is alive.
      The <strong>LED kick</strong> carries that message. Sent the other way round, a kick cancels the
      command. This was measured on a QA451B. After 60 to 90 seconds of silence, a command with no kick in
      front of it was refused every time. With one kick in front, it took effect at the first try.
    </p>

    <h2>The readings, and what they are worth</h2>
    <ul>
      <li>
        <strong>Heatsink temperatures</strong> (one per channel) are <strong>whole degrees</strong>. That
        is the resolution the device reports. It is not a rounding this app chose.
      </li>
      <li>
        <strong>DUT current</strong> is coarse. Every value this bench's QA451B has ever reported is a
        multiple of about <strong>48.5 mA</strong> (measured). One reading is good to roughly ±50 mA, and
        two decimals is all it can mean. Against a supply reading 105 mA, it reported 0.097 A.
        <strong>Average several readings for anything quantitative.</strong>
      </li>
      <li>
        The current register lags the switch. Measure from a switch that has settled, not in the first
        moments after closing it.
      </li>
    </ul>

    <h2>Protection, faults and firmware</h2>
    <p>The device protects itself and tells you:</p>
    <ul>
      <li>
        Above <strong>60 °C</strong> or below <strong>5 °C</strong>, it disconnects its loads and waits
        (manual). Both front-panel load lights flash when the limit is reached.
      </li>
      <li>
        An over-current trip <strong>latches</strong>: no command clears it. The manual puts the limit at
        more than 15 A for more than 2 ms. <strong>The only remedy is to unplug its USB cable and plug it
        back in</strong>, then press <strong>Connect</strong>. The box turns red and says exactly that.
      </li>
      <li>
        Firmware below what QuantAsylum's own application expects is reported and nothing more. The app
        expects firmware 32 on a QA451 and 39 on a QA451B. <strong>Tonebench never flashes a QA451.</strong>
        QuantAsylum's release notes warn that an unrequested reflash can brick one. Use their application
        if you really want an update.
      </li>
    </ul>

    <h2>Wiring</h2>
    <ul>
      <li>Connect the amplifier's outputs to <strong>L+ / L−</strong> and <strong>R+ / R−</strong>.</li>
      <li>Connect a single-ended amplifier's negative terminals to the DUT ground.</li>
      <li>
        The supply switch is the separate two-pin connector. Connect the bench supply's positive to
        <strong>S+</strong>. Connect <strong>S−</strong> out to the amplifier.
      </li>
      <li>
        The BNC outputs carry attenuated, filtered copies of the load inputs for the analyzer. See the
        <button type="button" class="manual-link" @click="showPage('wiring-basics')">wiring pages</button>
        for the front-panel figures.
      </li>
    </ul>

    <div class="manual-warning">
      <p>
        <strong>Never connect or disconnect an amplifier's supply while the DUT Power LED is on.</strong>
        <strong>On a large amplifier the charge redistribution can be hundreds of amps.</strong>
      </p>
    </div>
    <div class="manual-warning">
      <p>
        <strong>The loads expect audio, not DC.</strong>
        <strong>Keep the average power through them around 5 to 10 W.</strong>
        <strong>The 200 W figure is a 220 ms burst rating, not a continuous one.</strong>
        The temperature sensor sits 2 to 3 mm from the resistor and lags behind it. So never exceed 200 W,
        even briefly (manual).
      </p>
    </div>

    <p>
      Each channel has eight resistors. An 8 Ω load uses four of them and a 4 Ω load uses all eight. So
      <strong>8 Ω has half the power handling of 4 Ω</strong> (manual).
    </p>

    <div class="manual-note">
      <p>
        One behaviour is confusing enough to know in advance. With <strong>DC present on a load
        input</strong>, the device can refuse relay control altogether. Nothing in its status says why. It
        recovers by itself when the DC goes away. A Class D amplifier idling at half its supply rail does
        exactly this. If the controls report that the load did not engage, check for DC first.
      </p>
      <p>
        This was observed on a bench, but the cause is not fully established. The missing LED kick
        explains part of it.
      </p>
    </div>

    <p>
      A supply that current-limits instead of holding its voltage up can also get the soft start declined.
      The device then answers with the switch open and no fault shown. A resistor in the sense path
      (47 Ω in the test) avoids this.
    </p>

    <h2>The hardware</h2>
    <p>This table is for the curious, and for anyone setting up a Linux machine.</p>
    <SettingsTable
      :headings="['Item', 'Value']"
      :rows="[
        ['USB identity (measured)', 'vendor 0x16C0, product 0x4E35. A QA403 is 0x4E39: a different transport.'],
        ['Transport (measured)', 'USB HID, not libusb. Windows uses hid.dll and needs no driver. Linux uses /dev/hidraw. macOS is not supported: it would need a third transport.'],
        ['Linux access', 'The udev rules file the .deb and the tar.gz install has a line for the load: it gives the plugdev group access to its /dev/hidraw node. Add yourself to plugdev and log in again, as for the analyzer. Without that rule /dev/hidraw belongs to root and the load will not open.'],
        ['Framing (measured)', 'Every transfer is a 64-byte report. Report ID 0x3F is the only valid one. The device sends nothing unless asked.'],
        ['Relay settle', '300 ms after a load command, before the read-back.'],
        ['DUT power settle', '1.5 s. The close takes about 1.2 s (measured). The device may not answer during it.'],
        ['Poll', 'About once a second. Each poll sends the LED kick, then reads temperatures, status and current.'],
        ['Required firmware', '32 for a QA451, 39 for a QA451B.'],
        ['Relay behaviour (measured)', 'The two load relays exclude each other. Engaging 4 Ω releases 8 Ω by itself.'],
      ]"
    />

    <h2>What a saved measurement records</h2>
    <p>
      Saving a result stores the load that was engaged, with the rest of its settings. A stored sweep can
      then say what it was measured into. It is a record only. Applying a measurement type never switches
      a relay.
    </p>
    <div class="manual-note">
      <p>
        The sweep panels' own <strong>Load (Ω)</strong> box is a different thing. It is the figure the app
        uses to turn volts into watts. It can disagree with the load actually engaged. Check it when a
        power figure looks wrong by 3 dB.
      </p>
    </div>
  </div>
</template>
