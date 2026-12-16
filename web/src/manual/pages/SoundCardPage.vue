<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// The order of a first set-up. The diamond is the last check: the status bar says when the card is
// still uncalibrated.
const setupFlow = `flowchart TD
  A["Analyzer: Sound card"] --> B["Press the cogwheel"]
  B --> C["Choose the card in the Sound card list"]
  C --> D["Step 1: Full scale output"]
  D --> E["Step 2: Full scale input"]
  E --> F{"Is the Uncalibrated badge gone?"}
  F -->|Yes| G["Measure: every level is a voltage"]
  F -->|No| D`

// Which route gives the card a known voltage, for each direction.
const routesFlow = `flowchart TD
  A["Which direction?"] --> B["Output"]
  A --> C["Input"]
  B --> D["Voltmeter on the output"]
  B --> E["QA40x input on a split"]
  C --> F["Patch cable from the card's output"]
  C --> G["Generator of known voltage"]
  F --> H["Needs Step 1 first"]
  G --> I["One channel at a time"]`
</script>

<template>
  <div>
    <h1>Using a sound card</h1>

    <p>
      A sound card can be your analyzer instead of a QA403. It is a <em>calibrated</em> instrument,
      not a fallback. After you run the two calibration steps below, every level it reports is a
      voltage. Every measurement in the app then works with it.
    </p>
    <p>
      This page is for anyone who has built an analog front-end around a card. That could be a
      buffer, a divider or an attenuator board.
    </p>

    <p class="manual-callout">
      <strong>Before it can measure anything, it needs calibrating.</strong> Jump straight to
      <a href="#calibration">Calibrating the card</a> if the card is already chosen.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Sound card</td>
          <td>
            One physical audio interface. It can play, record, or do both.
          </td>
        </tr>
        <tr>
          <td>Host API</td>
          <td>
            The driver family the computer uses to reach the card. Windows has ASIO, WASAPI,
            WDM-KS, DirectSound and MME. Linux has ALSA and JACK. macOS has Core Audio.
          </td>
        </tr>
        <tr>
          <td>ASIO</td>
          <td>
            A driver the card's maker supplies. It skips most of the Windows audio system.
          </td>
        </tr>
        <tr>
          <td>WASAPI exclusive</td>
          <td>
            A Windows mode where this app owns the card. The Windows mixer is bypassed.
          </td>
        </tr>
        <tr>
          <td>Mixer</td>
          <td>
            The Windows part that blends every program's sound. It applies the volume slider.
          </td>
        </tr>
        <tr>
          <td>Resample</td>
          <td>Convert sound from one sample rate to another, in software.</td>
        </tr>
        <tr>
          <td>Bit-exact</td>
          <td>The samples reach the converter unchanged.</td>
        </tr>
        <tr>
          <td>Duplex</td>
          <td>Playing and recording at the same time, on one clock.</td>
        </tr>
        <tr>
          <td>Clock</td>
          <td>The crystal that times the converters.</td>
        </tr>
        <tr>
          <td>Full scale</td>
          <td>
            The voltage that equals the largest digital value (0 dBFS). Calibration finds it for each
            side.
          </td>
        </tr>
        <tr>
          <td>dBFS</td>
          <td>Decibels (dB) below digital full scale. It is a level with no voltage in it yet.</td>
        </tr>
        <tr>
          <td>Peak and rms</td>
          <td>
            Peak is the top of the wave. Rms (root mean square) is the steady voltage that carries
            the same power. Peak is rms times √2.
          </td>
        </tr>
        <tr>
          <td>Patch cable</td>
          <td>A cable from an output back to an input of the same card.</td>
        </tr>
        <tr>
          <td>DUT</td>
          <td>Device under test. It is the gear you measure.</td>
        </tr>
        <tr>
          <td>AC-coupled</td>
          <td>A capacitor blocks DC. Very low frequencies fade out.</td>
        </tr>
        <tr>
          <td>Re-clock</td>
          <td>The card changes its own hardware clock to a new sample rate.</td>
        </tr>
        <tr>
          <td>Channel pair</td>
          <td>Two neighbouring channels of a multichannel card, such as 1/2 or 3/4.</td>
        </tr>
      </tbody>
    </table>

    <h2>Quick start</h2>
    <ol>
      <li>
        Set the <strong>Analyzer</strong> dropdown in the status bar to <strong>Sound card</strong>.
      </li>
      <li>Press the cogwheel beside it. The <strong>Sound card</strong> dialog opens.</li>
      <li>
        Pick your interface in the <strong>Sound card</strong> dropdown. Choose ASIO if the list
        offers it.
      </li>
      <li>
        Wait for the line <strong>Selected — the card is open and ready to calibrate.</strong>
      </li>
      <li>
        Run <strong>Full scale output</strong> with a voltmeter. It must be done first.
      </li>
      <li>Run <strong>Full scale input</strong> with a patch cable.</li>
      <li>Check that the <strong>Uncalibrated</strong> badge has left the status bar.</li>
      <li>Close the dialog and measure as usual.</li>
    </ol>

    <ManualDiagram
      :chart="setupFlow"
      label="Flowchart of a sound-card set-up: choose the analyzer, press the cogwheel, choose the card, run the output step, run the input step, then check the Uncalibrated badge."
      caption="The order of a first set-up."
    />

    <h2>Choosing it</h2>
    <p>
      The <strong>Analyzer</strong> dropdown in the status bar lists four analyzers:
      <strong>QA40x</strong>, <strong>Sound card</strong>, <strong>Split (two devices)</strong> and
      <strong>Simulator</strong>. Choose <strong>Sound card</strong>. There is no restart.
    </p>
    <p>
      The dropdown is greyed while a measurement runs. Stop the measurement first.
    </p>
    <ManualShot
      shot="ui-status-bar"
      :width="1600"
      :height="78"
      alt="The status bar along the bottom with the Analyzer picker, the cogwheel beside it, Ext. gain, Ranging, Attenuation and the output range."
      caption="The status bar, shown here with the simulator selected. Choose Sound card in the Analyzer picker. The cogwheel beside it opens the sound-card settings."
    />
    <p>
      A <strong>cogwheel</strong> appears next to the dropdown. It opens the sound-card settings. All
      the work on this page happens there. The cogwheel shows before you have chosen a card,
      because choosing one is the first job.
    </p>

    <h3>What replaces the attenuator controls</h3>
    <p>
      With a sound card selected, three controls leave the status bar:
      <strong>Ranging</strong>, <strong>Attenuation</strong> and <strong>Output range</strong>. They
      have nothing to offer. A card has one fixed full scale on each side. A QA403 has an eight-step
      input ladder and a four-step output one.
    </p>
    <p>
      These three controls also stay hidden on a split bench when either half is a card.
    </p>
    <p>
      The <strong>Ext. gain</strong> badge remains. Every analyzer has it. See
      <button type="button" class="manual-link" @click="showPage('getting-started')">Getting
      started</button> for the control itself.
    </p>
    <ManualShot
      shot="ui-ext-gain-popover"
      :width="1030"
      :height="340"
      alt="The external gain popover opened from the status bar: preset chips 1:1, 10:1 and 100:1, boxes for the left and right gain, and a unit selector."
      caption="The Ext. gain popover. A 10:1 divider is −20 dB."
    />
    <p>
      On this bench the badge is the only thing that describes your signal path. It matters more
      here than on a QA403. A card has no input attenuator to save a measurement. Your front-end is
      the whole of your headroom. A 10:1 divider is <strong>−20 dB</strong>, or
      <strong>×0.1</strong>.
    </p>
    <p class="manual-callout">
      <strong>The card's figures are its own.</strong> The app remembers them apart from the QA403's.
      They are different benches: your card's front-end is not in front of the QA403's BNCs.
      Switching analyzers swaps which pair applies. The popover names the bench it writes to in its
      <strong>Stored with</strong> line. So you always know which one a number landed on.
    </p>
    <p>
      Until both calibration steps have run, the status bar shows an <strong>Uncalibrated</strong>
      badge. Levels are then dBFS, not volts.
    </p>

    <h2>The Sound card dialog</h2>
    <p>
      The dialog is titled <strong>Sound card</strong>. From the top it holds these parts:
    </p>
    <ul>
      <li>A red line, <strong>The audio library would not start</strong>, if the audio library failed to load.</li>
      <li>
        <strong>Connected analyzer</strong>: the card that is open now. A sound card has no serial
        number. Its version line is labelled <strong>Audio library</strong> (the PortAudio version).
      </li>
      <li><strong>Device</strong>: the card, its devices, its rates and two numbers to set.</li>
      <li>
        <strong>Full scale output (mV)</strong>: calibration step 1. It shows only when the card
        plays.
      </li>
      <li>
        <strong>Full scale input (mV)</strong>: calibration step 2. It shows only when the card
        captures.
      </li>
      <li>Two buttons at the foot: <strong>Manual</strong> and <strong>Close</strong>.</li>
    </ul>
    <p>
      Each step has a <strong>?</strong> at the right of its heading. It folds out the same
      instructions in a sentence or two. They are folded away by default. You read them once, when
      you first set up the bench. Everything they say is below in full.
    </p>
    <p>
      An amber notice can appear in the <strong>Device</strong> section. It shows when you changed a card or channel pair since a calibration. It says what to do:
    </p>
    <ul>
      <li><strong>Run both calibration steps.</strong> Nothing is calibrated yet.</li>
      <li><strong>Run the output step.</strong> Or <strong>Run the input step.</strong> One side is not calibrated.</li>
      <li>
        <strong>Run the input step again.</strong> Or the output step. The stored figure was
        measured on other hardware. Levels on that side are wrong by whatever the two differ by.
      </li>
    </ul>
    <p>
      A full scale belongs to one device and one channel pair. The app records which, so it can
      warn you.
    </p>

    <h2>Picking the card</h2>
    <p>
      The <strong>Sound card</strong> dropdown comes first, in the <strong>Input</strong> group. It
      lists <em>cards</em>, not devices. Each line reads like <em>MOTU M Series — ASIO (full duplex)</em>. It gives the interface and its host API. It adds <strong>full duplex</strong> where that applies.
      There is one line for each physical interface. The app lists it under the best host API that
      can drive it.
    </p>
    <p>
      The order is deliberate. The host APIs that reach the hardware come first. The ones that
      resample come last.
    </p>
    <p>
      The list offers only the host APIs that a measurement can be believed through. These are
      ASIO and WASAPI on Windows, ALSA and JACK on Linux, and Core Audio on macOS.
    </p>
    <p>
      Each card appears <em>once</em>. An interface with an ASIO driver is listed as ASIO, not four
      times over. On a typical machine that is the difference between four entries and thirty. One card reached through MME, DirectSound, WASAPI and WDM-KS is four entries for one piece of hardware. Three of them are worse than the fourth.
    </p>
    <div class="manual-warning">
      <p>
        <strong>One kind of device is never offered as an input: a playback endpoint's loopback.</strong>
      </p>
    </div>
    <p>
      Windows creates one beside every playback device, so a program can record what is being played.
      It looks like a recording device: it has input channels and no output channels. It is not one.
      It captures the digital stream on its way to that device. That is after the Windows mixer and
      before the converter. There is no analog input anywhere in it, so it cannot hear what the
      analyzer plays. Offered, it could be chosen as the input for a DAC that has no inputs at all.
    </p>
    <p>
      A card's <em>own</em> hardware loopback is a real input and is still listed. The MOTU's
      internal mix bus is an example.
    </p>
    <p>
      If a stored input is such a loopback, the dialog shows an amber note:
      <strong>Pick the card's own input.</strong> It names the device and says why it was removed from the list.
    </p>

    <h3>The controls in the Device section</h3>
    <table>
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Advanced</strong> (with a count such as <strong>+30</strong>)</td>
          <td>
            A checkbox. It shows the unfiltered list: every host API, one entry per interface in
            each. The count is how many entries it adds.
          </td>
        </tr>
        <tr>
          <td><strong>Refresh</strong></td>
          <td>
            Reads the device list again. A newly plugged ASIO interface needs the app restarted.
            The audio library reads the ASIO list once, at start-up.
          </td>
        </tr>
        <tr>
          <td><strong>Sound card</strong></td>
          <td>
            Picks the interface for both directions. A pick fills the <strong>Input</strong> and
            <strong>Output</strong> rows with that card's own devices.
          </td>
        </tr>
        <tr>
          <td><strong>Control panel</strong></td>
          <td>Shows only for an ASIO card. It raises the driver's own settings. See below.</td>
        </tr>
        <tr>
          <td><strong>Input</strong> and <strong>Output</strong></td>
          <td>
            The device on that side. With one device, the name is shown as plain text. With several,
            it is a dropdown.
          </td>
        </tr>
        <tr>
          <td><strong>Input channels</strong> and <strong>Output channels</strong></td>
          <td>
            Choose a channel pair, such as 1/2 or 3/4. They show only when the device has more than
            one pair.
          </td>
        </tr>
        <tr>
          <td><strong>Sample rates</strong></td>
          <td>
            Read-only. The rates the card accepted. A split shows <strong>Input rates</strong> and
            <strong>Output rates</strong> instead.
          </td>
        </tr>
        <tr>
          <td><strong>Lowest usable frequency</strong></td>
          <td>
            In Hz. The default is 20 Hz. A sweep never starts below it. See
            <em>What a sound card cannot do</em>.
          </td>
        </tr>
        <tr>
          <td><strong>Settle after opening</strong></td>
          <td>
            In ms. The default is 2000 ms. Allowed range: 0 to 10000. See <em>Settle after
            opening</em> below.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A card with no device on one side gets a plain line instead of a row. A playback-only DAC says: <strong>This card has no input — it plays only,</strong> so there is no capture and no input calibration. A capture-only ADC says: <strong>This card has no output — it captures only,</strong> so it generates nothing and has no output calibration.
    </p>
    <p>
      Choosing a card is what fills the <strong>Input</strong> and <strong>Output</strong> lists.
      They offer only that card's own devices. So both directions are guaranteed to be one piece of
      hardware, and therefore <a href="#duplex">one clock</a>. Where the card has one device on a
      side, as an ASIO card does, that side shows its name only. There is nothing to choose.
    </p>

    <h3>The Advanced list</h3>
    <p>
      <strong>Advanced</strong> is for one case. A card has no ASIO driver, and its WASAPI exclusive
      mode is refused. Then WDM-KS is its only honest path.
    </p>
    <p>
      Turn Advanced off again and the selection moves to the same hardware under the better host
      API. It is not cleared. A card already saved under a hidden host API keeps working. The dialog
      then opens with Advanced already on, so the card never seems to vanish.
    </p>
    <p>
      <strong>On a split with a card on each half there is one exception, and it is the only one.</strong>
      An ASIO card is listed <em>twice</em>: once under ASIO and once under WASAPI. The reason is
      that <a href="#two-asio">at most one half of a split may be ASIO</a>. One of the two cards has
      to move. The entry it moves to is the one the single-entry rule would hide.
    </p>
    <p>
      That is not a reason to prefer WASAPI. Pick it for the card you mind least. Leave the better
      converter on ASIO. A card with no ASIO driver is not affected. A bench built from one card is
      not affected either.
    </p>

    <h3>What a host API actually is</h3>
    <p>
      The host APIs are not five different ways to reach a card. They are five depths into the same
      one. Everything below ends at the same WDM driver. What differs is how much of Windows sits in
      between.
    </p>

    <figure class="manual-figure">
      <svg
        viewBox="0 0 540 215"
        role="img"
        aria-label="Five horizontal lanes, one per host API, from the app on the left to the card on the right. MME and DirectSound pass through a shim, the endpoint, the mixer, kernel streaming and the driver. WASAPI shared skips the shim. WASAPI exclusive also skips the mixer. WDM-KS enters at kernel streaming. ASIO goes straight to the vendor driver."
      >
        <!-- column captions -->
        <text x="140" y="20" text-anchor="middle" class="muted">shim</text>
        <text x="205" y="20" text-anchor="middle" class="muted">endpoint</text>
        <text x="300" y="20" text-anchor="middle" class="muted">mixer + APOs</text>
        <text x="390" y="20" text-anchor="middle" class="muted">KS</text>
        <text x="460" y="20" text-anchor="middle" class="muted">driver</text>
        <text x="510" y="20" text-anchor="middle" class="muted">card</text>

        <!-- MME / DirectSound: everything -->
        <text x="108" y="50" text-anchor="end">MME / DirectSound</text>
        <line x1="112" y1="46" x2="117" y2="46" />
        <rect x="117" y="37" width="46" height="18" />
        <line x1="163" y1="46" x2="177" y2="46" />
        <rect x="177" y="37" width="56" height="18" />
        <line x1="233" y1="46" x2="254" y2="46" />
        <rect x="254" y="37" width="92" height="18" />
        <line x1="346" y1="46" x2="373" y2="46" />
        <rect x="373" y="37" width="34" height="18" />
        <line x1="407" y1="46" x2="435" y2="46" />
        <rect x="435" y="37" width="50" height="18" />
        <line x1="485" y1="46" x2="510" y2="46" />
        <circle cx="510" cy="46" r="3.5" class="node" />

        <!-- WASAPI shared: no shim -->
        <text x="108" y="82" text-anchor="end">WASAPI shared</text>
        <line x1="112" y1="78" x2="177" y2="78" />
        <rect x="177" y="69" width="56" height="18" />
        <line x1="233" y1="78" x2="254" y2="78" />
        <rect x="254" y="69" width="92" height="18" />
        <line x1="346" y1="78" x2="373" y2="78" />
        <rect x="373" y="69" width="34" height="18" />
        <line x1="407" y1="78" x2="435" y2="78" />
        <rect x="435" y="69" width="50" height="18" />
        <line x1="485" y1="78" x2="510" y2="78" />
        <circle cx="510" cy="78" r="3.5" class="node" />

        <!-- WASAPI exclusive: the mixer is bypassed -->
        <text x="108" y="114" text-anchor="end">WASAPI exclusive</text>
        <line x1="112" y1="110" x2="177" y2="110" />
        <rect x="177" y="101" width="56" height="18" />
        <line x1="233" y1="110" x2="373" y2="110" />
        <rect x="373" y="101" width="34" height="18" />
        <line x1="407" y1="110" x2="435" y2="110" />
        <rect x="435" y="101" width="50" height="18" />
        <line x1="485" y1="110" x2="510" y2="110" />
        <circle cx="510" cy="110" r="3.5" class="node" />

        <!-- WDM-KS: straight into the filter graph -->
        <text x="108" y="146" text-anchor="end">WDM-KS</text>
        <line x1="112" y1="142" x2="373" y2="142" />
        <rect x="373" y="133" width="34" height="18" />
        <line x1="407" y1="142" x2="435" y2="142" />
        <rect x="435" y="133" width="50" height="18" />
        <line x1="485" y1="142" x2="510" y2="142" />
        <circle cx="510" cy="142" r="3.5" class="node" />

        <!-- ASIO: the vendor's own driver, nothing of the Windows stack -->
        <text x="108" y="178" text-anchor="end">ASIO</text>
        <line x1="112" y1="174" x2="435" y2="174" />
        <rect x="435" y="165" width="50" height="18" />
        <line x1="485" y1="174" x2="510" y2="174" />
        <circle cx="510" cy="174" r="3.5" class="node" />

        <text x="112" y="205" class="muted">A box is a stage the audio passes through; a bare line is one it skips.</text>
      </svg>
      <figcaption>
        The same hardware, five depths in. ASIO's driver is the manufacturer's own rather than the
        WDM one the other four share. That is why it is the only lane that leaves the Windows audio
        stack entirely.
      </figcaption>
    </figure>

    <p>
      That picture is the whole argument. Every stage in it resamples, applies gain, or adds
      something that is not your DUT. So the fewer boxes a lane passes through, the less of Windows
      is in the measurement.
    </p>

    <table>
      <thead>
        <tr>
          <th>Host API</th>
          <th>Resamples?</th>
          <th>Bit-exact</th>
          <th>Latency</th>
          <th>Duplex</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>MME</strong></td>
          <td>yes, always</td>
          <td>no</td>
          <td>50–200 ms</td>
          <td>two independent streams</td>
        </tr>
        <tr>
          <td><strong>DirectSound</strong></td>
          <td>yes, always</td>
          <td>no</td>
          <td>20–60 ms</td>
          <td>two independent streams</td>
        </tr>
        <tr>
          <td><strong>WASAPI shared</strong></td>
          <td>yes, to the mixer's rate</td>
          <td>no</td>
          <td>10–30 ms</td>
          <td>two independent streams</td>
        </tr>
        <tr>
          <td><strong>WASAPI exclusive</strong></td>
          <td>no</td>
          <td>yes</td>
          <td>3–10 ms</td>
          <td>two endpoints, one card's clock</td>
        </tr>
        <tr>
          <td><strong>WDM-KS</strong></td>
          <td>no</td>
          <td>yes</td>
          <td>1–5 ms</td>
          <td>two KS filters, often refused</td>
        </tr>
        <tr>
          <td><strong>ASIO</strong></td>
          <td>no</td>
          <td>yes</td>
          <td>1–3 ms</td>
          <td><strong>one device, one clock</strong></td>
        </tr>
      </tbody>
    </table>

    <h3>What decides it</h3>
    <p>Four things decide it. They are in the order they hurt:</p>
    <ol>
      <li>
        <strong>Hidden resampling.</strong> This is the disqualifier. The three lanes that pass
        through the mixer accept <em>any</em> rate. They resample to whatever the converter really
        runs at. So the rate you think you measured at is not the rate the ADC clocked at. Your
        frequency axis is wrong by an unknown ratio. The resampler's own filter also sits in the
        response you are trying to measure. The tell: these never refuse a rate. A bit-exact path
        refuses the ones the hardware cannot do.
      </li>
      <li>
        <strong>Things in the path that are not your DUT.</strong> The shared mixer applies the
        volume slider. <em>Enhancements</em>, <em>Loudness Equalization</em> and vendor EQ sit
        alongside it. A mixer left at 0.8 gain reads as 1.9 dB of DUT loss.
      </li>
      <li>
        <strong>One clock for capture and playback.</strong> See
        <a href="#duplex">why that matters</a>. Only ASIO guarantees it.
      </li>
      <li>
        <strong>Latency.</strong> This matters least here. Records are seconds long, so a 60 ms
        buffer costs nothing. It is on the list because high latency usually comes with a mixed
        path.
      </li>
    </ol>

    <div class="manual-warning">
      <p>
        <strong>ASIO4ALL is not ASIO.</strong>
      </p>
    </div>
    <p>
      ASIO4ALL is a wrapper. It shows an ASIO interface over WDM-KS. You get the shape of the API
      without the vendor's clocking. If a card offers only ASIO4ALL, treat it as WDM-KS. It is
      supported. Two things surprise people:
    </p>
    <ul>
      <li>
        It appears in the <strong>Sound card</strong> list under its own name,
        <strong>ASIO4ALL v2</strong>, not under the card's name. Look for that, not for the
        interface.
      </li>
      <li>
        It reports no channels at all until the card is ticked in its own control panel. That is the
        same as not being there. Open that panel from any other audio program. Enable the card's
        input and output. Then restart Tonebench.
      </li>
    </ul>

    <h3>Which to pick</h3>
    <table>
      <thead>
        <tr>
          <th>Host API</th>
          <th>Use it?</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>ASIO</strong></td>
          <td>
            Yes. On Windows it is effectively always the right choice. It is the only host API that
            shows a card as one full-duplex device, which a measurement needs. See
            <a href="#duplex">why that matters</a>. It also gives the card's true sample rates and
            the lowest latency. It needs the manufacturer's ASIO driver installed. ASIO exists on
            Windows only.
          </td>
        </tr>
        <tr>
          <td><strong>WASAPI</strong></td>
          <td>
            Yes, for a card with no ASIO driver. Always use exclusive mode, which the app always
            requests. In shared mode Windows pins the card to the mixer's rate and resamples
            silently. On one interface, shared mode offered only 48 kHz. Exclusive gave 44.1, 48,
            96 and 192 kHz. It needs <em>Allow applications to take exclusive control</em> ticked in
            Windows' own sound settings for that device.
          </td>
        </tr>
        <tr>
          <td><strong>WDM-KS</strong></td>
          <td>
            Hidden unless <strong>Advanced</strong> is ticked. Kernel streaming is unmixed and
            honest. It has the lowest latency of the Windows stack. But it does not always allow a duplex stream. Its device names carry no interface name at all (<code>In 1-2 (In 1-2)</code>). So the app cannot tell which input belongs with which output. That is the one guarantee <a href="#duplex">picking the card first</a> exists to
            make. Latency buys nothing on records seconds long, so WASAPI exclusive is preferred
            wherever it works. Use WDM-KS when it does not.
          </td>
        </tr>
        <tr>
          <td><strong>DirectSound</strong>, <strong>MME</strong></td>
          <td>
            No. Both are hidden unless <strong>Advanced</strong> is ticked. Both accept any rate by resampling in software. So the rate they report is not the rate the converter ran at.
            The dialog warns if you pick one: <strong>This host API resamples in software</strong>.
          </td>
        </tr>
        <tr>
          <td><strong>ALSA</strong>, <strong>JACK</strong> (Linux)</td>
          <td>
            Yes. The app trusts both and offers them by default.
          </td>
        </tr>
        <tr>
          <td><strong>Core Audio</strong> (macOS)</td>
          <td>
            It is the only host API on a Mac, so it is offered. It resamples rather than retuning the
            card. The dialog warns about this. Set the card to the rate you measure at in Audio MIDI
            Setup. Otherwise treat the numbers as indicative. Nobody has tried macOS on real
            hardware yet.
          </td>
        </tr>
      </tbody>
    </table>

    <h3 id="duplex">Input and output are one interface</h3>
    <p>
      <strong>A sound card bench is one physical interface.</strong> It can use both directions of
      one card, or only its input, or only its output. That is the rule, not a tip.
    </p>
    <p>
      The reason is the clock. The analyzer plays and records at the same time. The two must run on
      <em>one</em> clock. Two separate cards run on two clocks. The drift between them is not
      reported as a fault. It is reported as DUT response. The frequency-response measurement is
      most exposed. It rests on the played sweep being exactly one period of the analysis record. A
      drifting clock breaks that silently.
    </p>
    <p>
      Under ASIO the whole card is one device, so the question does not arise. Under the other host
      APIs, Windows splits a card into an input device and an output device. You pick both, from
      that one card's own devices. The single <strong>Sound card</strong> dropdown guarantees this.
      There is no second card dropdown. That is the rule, not a simplification. Two interfaces is a
      different analyzer.
    </p>
    <p>
      A pair that names two interfaces can still <em>arrive</em>. It can come from a document saved
      before this rule. It can come from a split that played through another card. That split writes its own half into this same card document. The bench is refused when it is opened. The message
      names the analyzer that does measure it. The dialog opens with no card selected and shows an
      amber note, <strong>Choose the card to measure with.</strong> The note names both stored
      cards. Pick one and both directions follow it.
    </p>
    <p>
      <strong>Two <em>host APIs</em> are refused the same way, even for one card.</strong> A single
      duplex stream cannot span two of them. The audio library turns the combination down before it
      tries a rate. An input under WASAPI against an output under ASIO is refused. It does not matter
      whether they are one interface or two.
    </p>
    <p>
      Where they are one interface, the dialog moves them onto a host API that carries both sides.
      It says nothing. Where that is impossible, pick a host API that both ends offer.
    </p>
    <p>
      Sometimes the names cannot settle it. Then the bench opens and you get a warning:
      <strong>These may not be the same interface.</strong> That happens with WDM-KS. Its device
      names carry no interface name at all: <em>In 1-2 (In 1-2)</em> against <em>Out 1-2 (Out
      1-2)</em>. A correct pairing there looks the same as a wrong one. Refusing would make the
      whole host API unusable on hardware where it is the best choice.
    </p>
    <p class="manual-callout">
      <strong>Two interfaces is a different analyzer, not a mode of this one.</strong> A
      playback-only DAC with a capture-only ADC is a split. Any two cards are a split. Choose
      <strong>Split (two devices)</strong> and put a card on each half. It opens a stream per card,
      so the two clocks never share a buffer. Each may even run at its own sample rate. On that
      bench this same dialog is titled <strong>Split devices</strong>. Its two card dropdowns name
      the <em>devices</em>. The QA40x and the simulator are in the list beside the cards. Both
      halves are chosen in one place. Everything below works as it does here. See
      <button type="button" class="manual-link" @click="showPage('split-device')">Split (two devices)</button>.
    </p>

    <p>
      <strong>A card that carries one direction gets one calibration step.</strong> A playback-only
      DAC has <em>Full scale output</em> and nothing else. A capture-only ADC has
      <em>Full scale input</em> and nothing else. The dialog says so where the card has no device on
      a side. The rates it reports are that one device's. The app probes them as the one stream it
      will open.
    </p>

    <h3 id="two-asio">Two cards cannot both be ASIO</h3>
    <p>
      This used to be a rule about a two-card bench set up here. That bench is now a
      <strong>Split</strong>. The limit has not gone: <strong>at most one half of a split may be an
      ASIO card</strong>. ASIO allows one driver open per process, whatever the sample rate. A pair
      of ASIO cards is refused before a rate is considered.
    </p>
    <p>
      The way out is to move one card to <strong>WASAPI</strong>. This app always opens WASAPI in
      exclusive mode. Leave the better converter on ASIO. It is explained on
      <button type="button" class="manual-link" @click="showPage('split-device')">Split (two devices)</button>.
    </p>
    <p>
      The dialog makes this easy. Take a split with a card on each half. Its two device dropdowns offer each ASIO card's WASAPI entry next to its ASIO one. The move is one pick. You
      do not need <strong>Advanced</strong>.
    </p>
    <p>
      A pair that is still two ASIO cards says so in red. The message names both cards and what to
      do. It has to, because nothing else on the screen can tell. Each card is probed on its own.
      Both answer with a healthy list of rates. Without the message, the first sign of trouble is
      <strong>Connect</strong> failing.
    </p>
    <p>
      While the message is on screen, the settings are not applied. The calibration steps are turned
      off. The analyzer they would measure cannot be opened.
    </p>

    <h3>Channel pairs</h3>
    <p>
      A card with more than two channels on a side offers a <strong>channel pair</strong> dropdown:
      1/2, 3/4, and so on. It is labelled <strong>Input channels</strong> or <strong>Output
      channels</strong>. Under ASIO it selects within the one device. Under WASAPI or WDM-KS the
      pairs are usually separate <em>devices</em>. Pick them in the device lists instead.
    </p>

    <h3>Sample rates</h3>
    <p>
      There is nothing to set. Every time you change the card, device or channel pair, the app
      probes the hardware. It probes in the mode it actually opens the card in. It asks for these
      rates: <strong>44.1, 48, 88.2, 96, 176.4, 192, 384 and 768 kHz</strong>. It keeps the ones the
      card accepts.
    </p>
    <p>
      <strong>One row per stream the bench opens.</strong> One card carrying both directions opens
      one stream. The two devices have to agree. There is one <em>Sample rates</em> row for the
      pairing. A split with a card on each half opens a stream per card. It shows two rows,
      <em>Input rates</em> and <em>Output rates</em>. They need not overlap. The analysis rate is the
      capturing card's. The generator keeps a list of its own.
    </p>
    <p>
      If the two share no rate at all, the dialog says so in amber. The split's own
      <em>Follow the capture rate</em> then has no rate to follow. Give the generator a rate of its
      own.
    </p>
    <p class="manual-callout">
      <strong>The row shows what was <em>accepted</em>, not what the card can do.</strong> The driver
      refused a rate that is missing from the row. A rate outside the list of eight was never asked
      for. Until 2026-11-13 the list stopped at 192 kHz. A USB DAC that goes to 768 then reported “48, 96 and 192 kHz”. That looked like its own ceiling. Hover the row. It says which
      case it is.
    </p>
    <p>
      The eight rates are two families. One is 48 kHz and its doublings. The other is 44.1 kHz and
      its doublings. The difference matters only on a <strong>split</strong> bench. There, the
      generating and capturing halves can be in different families. A chirp or noise run is then
      refused. The tone-based measurements and the stepped sine are not. A single card runs one
      rate at a time and never meets this. The <em>Split (two devices)</em> page has the detail.
    </p>
    <p>
      <strong>The rate a measurement runs at is the measurement's own setting.</strong> It is on that
      measurement's screen, exactly as for the QA403. What the probe does is limit what those
      screens offer. A card that cannot do 192 kHz does not offer it. The frequency-span dropdowns
      drop the spans that would need it. A 96 kHz span needs a 192 kHz rate, because the sweep is
      analysed to Nyquist (half the sample rate).
    </p>
    <p>
      <strong>So the rate dropdown on a measurement screen shows what the card accepted.</strong> The
      dialog has no list of its own besides the read-only row.
    </p>
    <p>
      A card that accepts <em>none</em> of the eight is not half usable. The dialog says so in red,
      and the selection cannot be applied. The message begins <strong>This pairing accepts none of …</strong> It ends with the list of rates the analyzer asks a card about. This is usually a mismatched input and output. It is rarely a card that cannot do any of them.
    </p>

    <h3>Applying the choice</h3>
    <p>
      The device controls take effect as you change them. There is no Apply button. Each control
      is a statement about which hardware is in front of you. It is not something to confirm. A line
      underneath says <strong>Selected — the card is open and ready to calibrate.</strong>
    </p>
    <p>
      Changing the card reopens the device. That is why the ranges and the calibration readings
      refresh with it. The app waits a quarter of a second before it applies a change. Two quick
      changes then reopen the device once.
    </p>
    <p>
      If the settings are refused, a red box says <strong>Nothing here is in effect.</strong> The
      analyzer is still using the card it had before. The calibration steps are turned off. They
      would measure <em>that</em> card while the dialog describes a different one.
    </p>

    <h3>Control panel</h3>
    <p>
      Beside the card dropdown, for an <strong>ASIO</strong> card only, is a
      <strong>Control panel</strong> button. It raises the driver's own settings. These are buffer
      size, clock source and often the sample rate. This app cannot set any of them. It has to live
      with some of them. While the panel is open, the button reads <strong>Panel open…</strong>.
    </p>
    <div class="manual-warning">
      <p>
        <strong>The Control panel is refused while a measurement is running.</strong>
      </p>
    </div>
    <p>
      This is not politeness. The panel is a modal dialog owned by the driver. It holds the one
      thread that every audio call here is made on. That is the thread the transfer loop runs on.
      Raising the panel mid-stream would stop the transfers for as long as it stayed open.
    </p>
    <p class="manual-callout">
      <strong>Not every ASIO driver has a panel.</strong> On a MOTU M4 (measured 2026-09-30) the call
      returns success at once, and nothing appears. That driver keeps its settings in a separate
      application. The app cannot tell that apart from a panel that opened. If the button seems to do
      nothing, your driver is one of those. The app then shows an amber note: <strong>The driver
      accepted it but showed nothing</strong>. Look for the manufacturer's own control application.
    </p>

    <h3>Settle after opening</h3>
    <p>
      A card <strong>re-clocks its hardware</strong> when a stream asks for a rate it is not already
      running at. That is why anything else playing through the same card goes silent at that
      moment. The card stays unsettled for a short while afterwards.
    </p>
    <p>
      <strong>Settle after opening</strong> is how long the app throws away before it analyses
      anything. You pay it only when a stream is really opened. Changing the sample rate opens one.
      An ordinary RUN reuses the stream it already has and costs nothing.
    </p>
    <p>
      The default is <strong>2 seconds</strong>, measured rather than guessed. On a MOTU M4 the transient ran 0.75 s at 48 kHz. It ran 1.24 s at 96 kHz and 1.51 s at 192 kHz. That is 5 records at
      48 kHz and 23 at 192 kHz. So the setting is in milliseconds, not in records. Two seconds
      covers the worst case with a third on top. Lower it if your card settles faster. Raise it if
      the first trace after a rate change still looks wrong.
    </p>
    <p>
      An older version used 3 seconds. A bench that still held exactly 3000 ms was moved to 2000 ms
      once. A figure you typed yourself was left alone.
    </p>
    <p class="manual-callout">
      This is <strong>not</strong> the same as <strong>Capture delay</strong>, and neither replaces
      the other. Settle after opening is the <em>card's</em> clock coming good. It applies only on an
      open. Capture delay is the <em>DUT's</em> settling after a level or frequency step. It applies
      after every generator change. On a valve amplifier it is much the larger of the two. An
      earlier version of this page said Capture delay covered both. It does not.
    </p>

    <h2 id="calibration">Calibrating the card</h2>
    <p>
      Calibration answers one question per side: <strong>how many volts is digital full scale
      worth?</strong> Until you answer it, the app reports levels in <strong>dBFS</strong> and says
      so. The status bar shows an <strong>Uncalibrated</strong> badge.
    </p>
    <p class="manual-callout">
      An uncalibrated card still measures every <em>ratio</em> exactly. That covers THD, IMD,
      crosstalk, the shape of a frequency response, group delay and the bandwidth corners. A
      consistent wrong full-scale constant cancels out of a ratio. What it cannot do is name a
      voltage. Absolute levels, watts, noise density and the output-referred drive modes all need
      the calibration.
    </p>
    <p>
      While the card is uncalibrated, the dialog says the same at its foot. Every ratio is exact. A calibration adds the <strong>absolute</strong> level.
    </p>

    <div class="manual-warning">
      <p>
        <strong>Both calibration steps play a 100 Hz tone out of the card's output. Disconnect an
        amplifier, headphones or speakers before you start.</strong>
      </p>
    </div>
    <p>
      The tone is at most −3 dBFS. A card's full scale can be several volts. The app does not yet know
      how many. A power amplifier connected to that output could be driven hard. Connect only the
      meter or the patch cable.
    </p>

    <ManualDiagram
      :chart="routesFlow"
      label="Flowchart of the calibration routes. Output: a voltmeter on the output, or the QA40x input on a split. Input: a patch cable from the card's own output, which needs step 1 first, or a generator of known voltage, one channel at a time."
      caption="Each direction has two ways to be given a known voltage."
    />

    <h3>Step 1 — Full scale output</h3>
    <p>
      This step needs a voltmeter. Do it first. Step 2 can depend on it.
    </p>
    <p class="manual-callout">
      <strong>On a split, there may be a second route.</strong> The card is the half that
      <em>plays</em>, and a QA40x is the half that <em>captures</em>. The dialog then offers
      <strong>Measured by</strong> above the output level. Its two choices are
      <strong>A voltmeter on the output</strong> and <strong>The QA40x's input, through a
      cable</strong>. The QA40x's input level is a factory figure, so it reads volts. That is the same
      trick step 2 uses in the other direction. It means this step needs no meter at all.
    </p>
    <p class="manual-callout">
      Connect the card's output straight to the analyzer's input, both channels. Press
      <strong>Measure peak output</strong>. It plays the tone, reads it back and stores the figure in
      one press. The <strong>Generate sine</strong> and <strong>Voltmeter reads</strong> steps below
      are then not on screen at all. <strong>Output level</strong> still applies. Put nothing in
      between. An attenuator would be measured as if it were the card. The exception is an attenuator
      declared as the external input gain. On a plain sound-card bench this route does not exist.
      The only other end is the same uncalibrated card.
    </p>
    <ol>
      <li>
        Connect a voltmeter (or a scope) across the <strong>output</strong> channel. Use an AC
        millivolt range.
      </li>
      <li>
        Choose an <strong>Output level</strong>: how far below full scale to play. The choices are
        −3, −6, −9, −12 and −20 dBFS. −6 dBFS is a good default. A quieter level is safer for
        whatever is connected. A louder level reads more accurately on a meter.
      </li>
      <li>
        Press <strong>Generate sine · 100 Hz</strong>. The tone starts and keeps playing. The
        button changes to <strong>Stop tone</strong>. The line <strong>Playing at … dBFS</strong>
        appears. The <strong>Output level</strong> list is locked while the tone plays. You can read
        the meter while it plays.
      </li>
      <li>
        Type what the meter reads into <strong>Voltmeter reads</strong>. Set the unit to
        <strong>mV rms</strong> or <strong>mV peak</strong> to match your meter. Almost every
        multimeter reads rms. A scope cursor usually reads peak.
      </li>
      <li>
        Press <strong>Estimate peak output</strong>. The tone stops. The app stores the figure and
        reopens the card with it.
      </li>
    </ol>
    <div class="manual-warning">
      <p>
        <strong>Choose the right unit, mV rms or mV peak. Getting this wrong puts the whole
        calibration out by 3.01 dB.</strong>
      </p>
    </div>
    <p>
      Why 100 Hz, and not ARTA's 400? The answer here is a figure <em>your meter</em> produces. A
      true-RMS handheld meter is specified to a few hundred hertz at best. Several read low well
      before that. A reading taken higher up can carry the meter's own bandwidth error into the
      stored full scale. The step reads a broadband peak, so the low frequency costs nothing in
      resolution.
    </p>
    <p>
      <strong>Estimate peak output</strong> stays off until the tone plays. The words
      <strong>Start the tone to enable this.</strong> appear beside it. The app works out the full
      scale from the level really played, not from the one in the dropdown. That is why the dropdown
      locks while the tone runs.
    </p>
    <p>
      The <strong>current</strong> figure beside the button is what is stored now. It shows peak and
      rms. The arithmetic is the reading scaled back up by the level played. 1000 mV rms at −6 dBFS
      is 2821.7 mV peak at full scale.
    </p>
    <p>
      On a split with the <strong>Measured by</strong> route, the app reads both channels. It stores
      their <em>mean</em>, because a card has one output full scale, not one per channel. A pair that
      differs by more than 1 dB is reported, not averaged quietly. On one interface that points to a
      cable or a channel pair, not to the card. The message ends <strong>The stored figure is their
      mean.</strong>
    </p>
    <p>
      That route is refused if the capturing half is a sound card. The message reads <strong>Use a
      voltmeter, or put a QA40x on the capturing half.</strong> A card's own input full scale is the
      very thing that is not known yet.
    </p>

    <h3>Step 2 — Full scale input</h3>
    <p>
      The <strong>Known source</strong> dropdown gives two ways to feed the inputs a known voltage:
    </p>
    <ul>
      <li>
        <strong>This card's output, through a patch cable.</strong> This is the default. It does
        both channels in one press.
      </li>
      <li>
        <strong>A generator of known voltage.</strong> It does one channel at a time, because you have
        only one generator to connect. It is the more trustworthy of the two. It does not inherit
        step 1's error.
      </li>
    </ul>

    <h4>With a patch cable (easiest)</h4>
    <ol>
      <li>
        Calibrate the output first. The app refuses this option until you have. The red line says
        <strong>Calibrate the output first</strong>. The exception is a
        <button type="button" class="manual-link" @click="showPage('split-device')">split
        bench</button> whose generator is the QA40x. Its output level is calibrated at the factory.
        There is nothing of this card's to measure first. The dropdown then names that device, for
        example <strong>The QA40x's output, through a patch cable</strong>.
      </li>
      <li>
        Patch <strong>both</strong> outputs straight back to their own inputs. The app measures both
        together, so both need a cable. An input left unconnected reads as silence. The step refuses
        it and names the channel.
      </li>
      <li>Choose <strong>This card's output, through a patch cable</strong>.</li>
      <li>
        Pick a <strong>Play at</strong> level from the same list of five. −6 dBFS is the default. It
        sits well clear of the card's noise floor. It is still 6 dB off clipping. A card's input can be much less sensitive than its output. A quieter level would then measure into the card's own noise.
      </li>
      <li>
        Press <strong>Estimate peak input</strong>. Both outputs play. Both inputs are measured. Both
        figures are stored in one step. A line shows <strong>measured … dBFS</strong>, the louder of
        the two.
      </li>
    </ol>
    <p>
      Both channels together is not only fewer presses. The app measures the two figures under
      identical conditions. So the <strong>Channel difference</strong> between them is meaningful at
      once. That difference is the reading that catches a wiring mistake.
    </p>
    <p>
      The output is calibrated, so the app knows what it is playing in volts. The cables are then a
      source of known voltage. You need no second generator. There is one cost:
      <strong>the figures are linked</strong>. Any error in the output calibration lands directly in
      both of these. A separate generator would be independent of it.
    </p>
    <p class="manual-callout">
      <strong>On a split bench the QA40x can be that source, and then nothing is linked.</strong>
      Select <strong>Split (two devices)</strong> with the QA40x generating and the card capturing.
      Patch its two outputs to the card's two inputs. This step then works with no output
      calibration at all. The QA40x's level is a factory figure, so there is no error of this bench's
      to inherit. That is how a <em>capture-only</em> converter, which has no output to calibrate, is
      calibrated here.
    </p>

    <h4>With a signal generator</h4>
    <ol>
      <li>
        Feed the input from a generator whose output voltage you know. Measure it with the same
        voltmeter, if you can.
      </li>
      <li>
        Choose <strong>A generator of known voltage</strong>. Pick the <strong>Input channel</strong>
        it is connected to: <strong>Left</strong> or <strong>Right</strong>. This is the only route
        that asks, because it is the only one that works one channel at a time.
      </li>
      <li>
        Enter that voltage in <strong>Source voltage</strong>. Set the unit, <strong>mV rms</strong>
        or <strong>mV peak</strong>.
      </li>
      <li>Press <strong>Estimate peak input</strong>.</li>
    </ol>
    <div class="manual-note">
      <p>
        In the current build, the <strong>Estimate peak input</strong> button is drawn only when
        <strong>Known source</strong> is the patch-cable route. With the generator route chosen, the
        button is missing. This is a fault in the dialog. Use the patch cable until it is fixed.
      </p>
    </div>
    <p>
      The app silences its own generator while it measures. Anything it played would be measured
      along with your source. Move the generator to the other channel. Switch <strong>Input
      channel</strong>. Repeat.
    </p>
    <p>
      The step refuses a reading with a message that says what is wrong. See the table at the end of
      this page.
    </p>

    <h3>Reading the two figures</h3>
    <p>
      Every full scale this dialog stores is a <strong>peak</strong> voltage. Each card shows it both
      ways. The large figure is peak. The grey line under it is the same voltage in rms. A voltmeter
      across that jack would read the rms figure. The two differ by √2. A 9232 mV peak input full
      scale is 6528 mV rms. Reading the wrong one puts every later measurement 3 dB out. The
      <strong>current</strong> line in the output step prints both for the same reason.
    </p>
    <p>
      The input step shows two cards, <strong>Left · full scale</strong> and <strong>Right · full
      scale</strong>.
    </p>

    <h3>The level bars</h3>
    <p>
      Two bars in the input step show what each input is hearing, live. The scale runs from −90 to
      0 dBFS, with marks at −90, −60, −30 and 0. That is the range a calibration cares about. The
      clip point is at the top. The card's noise floor is off the bottom. The bars move while a tone
      plays or a measurement runs. While nothing runs, the dialog says <strong>Idle</strong>. The bars move only while a tone plays or a measurement runs.
    </p>
    <p>
      The bars turn <span class="text-red-500">red</span> past −0.5 dBFS. At that level a reading is
      no longer the source's level, and the step refuses it.
    </p>
    <p>
      Watch the bars before you press anything. A bar that stays at the bottom while the tone plays
      means a cable on the wrong channel. That is far quicker to see here than to work out from the
      channel difference afterwards.
    </p>

    <h3>Reading the result</h3>
    <p>
      The two cards show each input's full scale. Once a step has just run, a
      <strong>Channel difference</strong> line shows the gap between the two inputs in dB. A few
      tenths of a dB is two ordinary channels of one card. Several dB is a wiring or channel-pair
      mistake. Check that the cable is on the channel you selected.
    </p>
    <p>
      The app warns when the two inputs differ by more than 3 dB. It warns when the two outputs
      differ by more than 1 dB, on the split route that reads them. The message appears in red at the
      foot of the dialog.
    </p>
    <p>
      Both steps refuse obviously wrong readings. They do not store them:
    </p>
    <ul>
      <li>
        An input within half a dB of full scale is clipping. The level it reports is not the
        source's. The message ends <strong>which is clipping</strong>. Pick a quieter level.
      </li>
      <li>
        An input below −60 dBFS is the card's own noise floor. That usually means nothing is
        connected.
      </li>
    </ul>
    <p>
      The calibration buttons are also turned off while the settings above them are not in effect.
      Then a tone would play on whichever card is still connected.
    </p>

    <h2>What a sound card cannot do</h2>
    <table>
      <thead>
        <tr>
          <th>Difference</th>
          <th>What follows</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>No input attenuator</td>
          <td>
            There is one fixed range. So there is no autoranging and no Attenuation control.
            Headroom is set by your front-end and by the card's own input trim, if it has one. If a
            measurement clips, turn the source or the generator down.
          </td>
        </tr>
        <tr>
          <td>No output attenuator</td>
          <td>
            There is one fixed output full scale. The generator's noise floor does not improve at low
            levels. A QA403's does when it drops to a narrower output range.
          </td>
        </tr>
        <tr>
          <td>AC-coupled at both ends</td>
          <td>
            There is a lowest usable frequency. Set it in the dialog as
            <strong>Lowest usable frequency</strong> (20 Hz by default). A chirp asked to start below
            it is <em>raised</em> to it, and the run says so. This matters. Below that corner the
            card measures its own high-pass and reports it as the DUT's roll-off. Coherence looks
            normal and nothing hints at the problem. A DC-coupled front-end fixes only the input
            side. The card's own output coupling still limits the stimulus.
          </td>
        </tr>
        <tr>
          <td>Rates are the card's</td>
          <td>
            Only those of 44.1, 48, 88.2, 96, 176.4, 192, 384 and 768 kHz that the hardware
            accepts. A card that accepts none of them is refused at connect. It does not half-work.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>If something is wrong</h2>
    <table>
      <thead>
        <tr>
          <th>Symptom</th>
          <th>Likely cause</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>The device list is empty, or says the audio library would not start</td>
          <td>
            There are no audio devices, or the app's audio library failed to load. The dialog prints
            the reason. It does not pretend there are no cards.
          </td>
        </tr>
        <tr>
          <td>The card is not in the list at all</td>
          <td>
            Look under the host API, not the name you expect. A generic driver such as ASIO4ALL is
            listed under <em>its</em> name. The same card appears once per host API. Tick
            <strong>Advanced</strong> to show the host APIs that are normally hidden: DirectSound,
            MME and WDM-KS. A card reachable only through those is worth seeing. A measurement
            through the first two cannot be believed. If it is still missing, the dialog says in
            amber what each host API reported. That separates “no driver answered” from “a driver
            answered and reported no channels”.
          </td>
        </tr>
        <tr>
          <td>“ASIO listed 1 driver, and it reports no input or output channels”</td>
          <td>
            The driver started but could not reach the hardware. It reports that as nothing, not as
            a failure. Either another program is holding the card, or nothing is enabled in the driver's own control panel. ASIO4ALL is one example. Fix it there and restart the
            app.
          </td>
        </tr>
        <tr>
          <td>“ASIO is available but found no devices”</td>
          <td>
            No ASIO driver answered. The message also confirms that the app itself carries ASIO. It
            appears only when the card list is empty. Install the manufacturer's driver and restart
            the app. The app reads the device list once at start-up. A newly installed driver needs a
            restart. The Refresh button is not enough.
          </td>
        </tr>
        <tr>
          <td>The card is listed but will not open</td>
          <td>
            An ASIO device is exclusive. Another program already has it. Close whatever else is
            using it.
          </td>
        </tr>
        <tr>
          <td>“This pairing accepts none of …, which are the rates this analyzer asks a card about”</td>
          <td>
            The two chosen devices cannot agree on a rate the app measures at. Try the card's
            <strong>ASIO</strong> entry instead. It reports what the converter really does, not what
            the mixer will accept. The app says by name when the cause is an ASIO pairing rather than
            a rate.
            <br /><br />
            This is a <em>one-interface</em> bench, so both sides are the same card. Two cards are a
            <button type="button" class="manual-link" @click="showPage('split-device')">split</button>.
            There each card opens on a stream of its own. They need not share a host API at all. The
            only rule is that at most one of them may be ASIO.
          </td>
        </tr>
        <tr>
          <td>“Nothing here is in effect.”</td>
          <td>
            The pairing or card cannot be opened. The reason is in the red line just above. The
            calibration steps are off until you fix it.
          </td>
        </tr>
        <tr>
          <td>“Nothing is arriving on the left input” (or the right)</td>
          <td>
            The step heard nothing. Check the cable on that channel. With a patch cable, both inputs
            are measured together, so both need a cable. With a generator, check it is connected to
            that input and switched on.
          </td>
        </tr>
        <tr>
          <td>“… which is clipping”</td>
          <td>
            The input is at the clip point. Pick a quieter <strong>Play at</strong> level, or turn
            the source down. Then measure again.
          </td>
        </tr>
        <tr>
          <td>Levels look right but are not volts</td>
          <td>Not calibrated yet. The status bar says <strong>Uncalibrated</strong>.</td>
        </tr>
      </tbody>
    </table>

    <p class="manual-see-also">
      See also
      <a href="#" @click.prevent="showPage('wiring-basics')">Wiring basics</a>,
      <a href="#" @click.prevent="showPage('clock-drift')">Clock drift</a>,
      <a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a> and
      <a href="#" @click.prevent="showPage('settings')">Settings</a>.
    </p>
  </div>
</template>
