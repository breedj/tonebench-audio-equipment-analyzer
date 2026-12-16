<script setup lang="ts">
import { useManual } from '../useManual'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Getting started</h1>

    <p>
      This app drives a QuantAsylum QA403 over USB. It also drives the QA402, the QA403's predecessor.
      It does its own signal processing. It stores every result in a project file that you name and
      place yourself.
    </p>
    <p>
      Nothing is uploaded anywhere. Nothing installs itself. The analyzer window is an ordinary browser
      tab. It talks to a server that runs on this machine.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Project</td><td>One <code>.tbench</code> file on disk. It holds your measurements and their results.</td></tr>
        <tr>
          <td>Measurement</td>
          <td>A named, saved setup, such as "1 kHz THD at 1 W". It is not a single reading.</td>
        </tr>
        <tr><td>Type</td><td>One of the 16 kinds of measurement you can create. Each kind has its own chapter.</td></tr>
        <tr><td>DUT</td><td>Device under test. It is the gear you are measuring.</td></tr>
        <tr><td>Generator</td><td>The analyzer's signal source. It plays the test signal into the DUT.</td></tr>
        <tr>
          <td>Range</td>
          <td>How much signal an input or an output of the analyzer can handle. A range is set in dBV.</td>
        </tr>
        <tr><td>dBV</td><td>A level in decibels against 1 volt rms.</td></tr>
      </tbody>
    </table>

    <h2>Starting the app</h2>
    <p>
      The app opens with a splash screen. It shows the name, the version and the build for three seconds.
      The rest of the application starts behind it. The project and the analyzer open the whole time.
    </p>
    <p>
      Click anywhere on the splash, or press any key, to skip it. It is a greeting, not a wait. The same
      figures are in <strong>About</strong> afterwards. Read the build number there when you file an issue.
    </p>
    <p>
      The next page explains the whole window: the header, the panels, the drawer and the status bar. Read
      <button type="button" class="manual-link" @click="showPage('user-interface')">
        The screen: header, panels, drawer and status bar
      </button>
      after this one. This page covers only what you need to run a first measurement.
    </p>

    <h2>The device</h2>
    <p>
      The status bar along the bottom is the whole device story.
      It opens with one pill: a dot, the product name and a word.
    </p>
    <ManualShot
      shot="ui-status-bar"
      :width="1600"
      :height="78"
      alt="The status bar along the bottom: a green connected pill with a Simulated tag, the Analyzer picker, the simulator switches, the DUT picker, Ext. gain, Ranging, Attenuation and the output range with an unbalanced chip."
      caption="The status bar while the simulator is selected."
    />
    <ul>
      <li>
        A green dot and <strong>connected</strong> mean a QA403 is open and ready.
      </li>
      <li>
        A grey dot and <strong>offline</strong> mean no analyzer was found. A <strong>Connect</strong> button
        sits beside the pill. Plug one in and press it. The app starts fine without a device. Arriving in this
        state is normal. It is not a failure.
      </li>
      <li>
        A red dot and <strong>removed</strong> mean someone unplugged the analyzer or powered it off during
        the session. Plug it back in and press <strong>Connect</strong> again.
      </li>
    </ul>
    <p>
      When a request to the analyzer fails, the message appears on the bar next to the pill. It has its own
      <strong>Retry</strong> button where retrying means reopening the device.
    </p>
    <p>
      The <strong>QA402</strong> also works. The app finds it automatically, and the pill names whichever
      model answered. The two share one USB protocol. They use the same registers, the same range ladders
      and the same calibration. QuantAsylum's own software and libraries make no distinction between them
      either.
    </p>
    <p>Two differences matter here:</p>
    <ul>
      <li>The QA402 tops out at 192 kHz. The experimental 384 kHz capture rate is not offered on one.</li>
      <li>Its inputs arrive in the opposite channel order. The app knows this and corrects it.</li>
    </ul>
    <p>
      Far less bench time has gone into the QA402 than into the QA403. An owner has confirmed three things.
      The app finds it and names it correctly. The generator is right. The channels land where they should.
      Nobody has yet compared its absolute level against a reference. If you own one, please
      <button type="button" class="manual-link" @click="showPage('reporting-issues')">report</button>
      what you find.
    </p>
    <p>
      <strong>Simulated</strong> means there is no real hardware in the loop. The app was started with
      <code>--simulate</code>. It synthesizes signals with a known amplitude, distortion and noise floor.
      Everything in this manual works the same way against the simulator. It is the easiest way to learn a
      screen without tying up a bench.
    </p>

    <h2>Projects and measurements</h2>
    <p>
      Work is organised two levels deep. A <strong>project</strong> is a body of work, such as one amplifier
      or one investigation. It is one <code>.tbench</code> file on disk.
    </p>
    <p>
      Inside a project live <strong>measurements</strong>. The sidebar on the left lists them. A measurement
      is not a reading. It is a saved <em>setup</em>, such as "1 kHz THD at 1 W" or "response into 8 Ω". You
      select it, run it, and run it again later under the same conditions.
    </p>
    <ol>
      <li>
        Create a project with <strong>New project…</strong> on the welcome screen. Or open one from its
        recent list. Later, use the <strong>Project</strong> menu at the top left.
      </li>
      <li>
        Press <strong>+ New measurement</strong> in the sidebar and choose a type. The picker groups the
        16 types into four sections. They are <strong>Distortion</strong>,
        <strong>Frequency &amp; time response</strong>, <strong>Impedance</strong> and
        <strong>Channels</strong>. The number of types in a section sits beside its heading. Each type has a
        sentence that says what it answers.
      </li>
      <li>
        Choose a type. The app offers a name, filled in with the type's own. The sidebar shows this name.
        Give it one you will recognise in a month. Use <em>"1 kHz THD at 1 W"</em> rather than
        <em>"THD vs amplitude"</em>.
      </li>
      <li>Set it up, run it, and save the readings you want to keep.</li>
    </ol>
    <p>
      New measurements go to the bottom of the list. To reorder it, drag a measurement by the
      <strong>⠿</strong> grip on the left of its row. Drop it where you want it. A blue line shows where it
      will land. The order is per project. The app saves it as soon as you drop.
    </p>
    <p>
      The sidebar can be <strong>unpinned</strong> with the pin button beside <strong>+ New
      measurement</strong>. Unpinned, it collapses to a column of icons. There is one icon per measurement.
      You can still select each one, and its name shows in a tooltip. The chart gets the width the sidebar
      was using. Move the pointer onto the column to open the full menu over the chart. Move off it to close
      the menu again.
    </p>
    <p>
      Press the pin button again to pin it back. The app remembers whether it is pinned. It keeps this on
      this machine, for every browser tab. A pinned sidebar behaves as the column of icons on a window
      narrower than 1440 px. It comes back as a column when the window is wider again.
    </p>
    <p>
      Beside the chart is a narrow rail of icons. <strong>Setup</strong> panels sit above and
      <strong>View</strong> panels below. Press an icon and its panel floats over the chart. The pin in a
      panel's heading docks it beside the chart. The app keeps your pins for every measurement of that
      <em>kind</em>, on this machine. They are not in the project file.
      <button type="button" class="manual-link" @click="showPage('user-interface')">The screen</button>
      explains the rail in full.
    </p>
    <p>
      A red dot next to a measurement's name means its settings have changed and are not saved.
    </p>
    <ul>
      <li><strong>Save</strong> stores the settings into that measurement.</li>
      <li><strong>Save as…</strong> makes a new measurement from them.</li>
      <li><strong>Project ▸ Save</strong> saves every changed measurement in the project at once.</li>
    </ul>

    <h2>The 16 measurement types</h2>
    <p>
      The picker has four sections. They are listed below in the order the picker shows them. Every type has
      its own chapter here. Follow a name below. Or press the <strong>?</strong> button on the measurement
      screen itself. It lands on the same page.
    </p>
    <ManualShot
      shot="ui-new-measurement"
      :width="1030"
      :height="780"
      alt="The New measurement picker over the screen: cards for FFT analysis, THD vs frequency, THD vs amplitude, IMD vs amplitude, Monitor and Input-referred noise, then the start of the next section."
      caption="The picker. Sections: Distortion, Frequency and time response, Impedance and Channels."
    />

    <h3>Distortion — what the device under test adds to a signal</h3>
    <table>
      <thead>
        <tr>
          <th>Type</th>
          <th>Answers</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>
          </td>
          <td>What is in the signal right now: spectrum, THD, harmonics, hum and noise floor.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>
          </td>
          <td>How distortion changes across the band at one drive level.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>
          </td>
          <td>How distortion changes with level at one frequency. It shows where clipping starts.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('imd-vs-amplitude')">IMD vs amplitude</button>
          </td>
          <td>
            Two-tone intermodulation (SMPTE, DIN or CCIF) against level. This distortion test still works
            past a class-D output filter.
          </td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('monitor')">
              Monitor (warm-up and drift)
            </button>
          </td>
          <td>
            How level, distortion and noise change over minutes or hours. Use it for a valve amplifier
            that warms up or a bias that drifts.
          </td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('input-noise')">
              Input-referred noise
            </button>
          </td>
          <td>
            The noise at a stage's input. The app measures the stage's gain, then its output noise with the
            input shorted, and divides one by the other.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Frequency &amp; time response — what the device does to a signal across the band and over time</h3>
    <table>
      <thead>
        <tr>
          <th>Type</th>
          <th>Answers</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('frequency-response')">
              Frequency response
            </button>
          </td>
          <td>Gain and phase across the band, measured fast with a chirp (a fast sweep of tones).</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('impulse-response')">
              Impulse response
            </button>
          </td>
          <td>
            The same chirp deconvolved to an impulse. It gives a gated (reflection-free) response and
            harmonic distortion against frequency. It is the loudspeaker measurement.
          </td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('stepped-response')">
              Stepped sine response
            </button>
          </td>
          <td>The same curves, one tone at a time. It is slower, but nothing else is playing.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('wow-flutter')">Wow &amp; flutter</button>
          </td>
          <td>
            The speed error of a record or tape that plays a test tone. It reports weighted wow and
            flutter, and the flutter spectrum that names the part turning at fault.
          </td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('oscilloscope')">Oscilloscope</button>
          </td>
          <td>
            The waveform itself against time, triggered on an edge you choose. Use it for clipping,
            crossover, hum, ringing and anything that happens once.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Impedance — what it looks like as a load, or as a source</h3>
    <table>
      <thead>
        <tr>
          <th>Type</th>
          <th>Answers</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
          </td>
          <td>
            Magnitude in ohms and phase against frequency, through a series reference resistor. Use it for
            drivers, crossovers, transformers and an amplifier's own input.
          </td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('output-impedance')">
              Output impedance / damping factor
            </button>
          </td>
          <td>
            What an amplifier looks like <em>as a source</em>. The app measures it by changing the load the
            amplifier drives.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Channels — what one does to the other</h3>
    <table>
      <thead>
        <tr>
          <th>Type</th>
          <th>Answers</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('crosstalk')">Crosstalk</button>
          </td>
          <td>
            How much one channel leaks into the other, in dB against frequency. You can measure one
            direction or both.
          </td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('cmrr')">
              Common-mode rejection (CMRR)
            </button>
          </td>
          <td>
            How well a balanced input rejects a signal that is the same on its hot and cold wires. The
            result is in dB against frequency.
          </td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('pot-tracking')">
              Potentiometer tracking
            </button>
          </td>
          <td>
            How far the two halves of a stereo volume control disagree while you turn it by hand. The
            result is the left-minus-right difference in dB against how far down the control is.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>The header buttons</h2>
    <p>
      Six buttons sit at the top right of the window. They are <strong>Calculators</strong>,
      <strong>Filter designer</strong>, <strong>Manual</strong>, <strong>About</strong>,
      <strong>Report an issue</strong> and <strong>Configuration</strong>.
    </p>
    <ul>
      <li>
        <strong>Manual</strong> opens this manual at its contents.
      </li>
      <li>
        <strong>About</strong> shows the version, the build this was made from, and the open-source
        libraries the application is built on.
      </li>
      <li>
        <strong>Configuration</strong> opens
        <button type="button" class="manual-link" @click="showPage('settings')">Configuration</button>.
      </li>
    </ul>
    <p>
      <button type="button" class="manual-link" @click="showPage('user-interface')">The screen</button>
      describes all six.
    </p>

    <h2>Running a measurement</h2>
    <p>
      Every screen starts a measurement from the same place. It is a green button in the measurement bar
      above the chart, beside the measurement's name.
    </p>
    <ul>
      <li>
        <strong>Run</strong> starts the generator and measures continuously until you press
        <strong>Stop</strong>. On the sweep screens the same slot is <strong>Run sweep</strong>. It walks its
        list of points once and stops on its own.
      </li>
      <li>
        <strong>Single</strong> measures once and stops itself. On the FFT screen you get one settled
        spectrum. On the chirp screen you get one complete pass.
      </li>
      <li>
        <strong>Stop</strong> (or <strong>Cancel</strong> on the sweeps) ends the measurement and silences the
        generator. Whatever was already measured stays on screen.
      </li>
    </ul>
    <p>
      Every chart card has a <strong>status strip</strong> along its top. It shows a coloured dot and a word
      for what the measurement is doing. The words are <em>Idle</em>, what it is working on,
      <em>Finished</em>, <em>Cancelled</em> or <em>Failed</em>. It also shows a progress bar. A summary of
      the run settings sits at its right. Examples are the point reached, the generator level and the
      resolution.
    </p>
    <p>
      On the <strong>FFT analysis</strong> screen the strip shares its card with the readouts and the chart's
      own actions.
      <button type="button" class="manual-link" @click="showPage('user-interface')">The screen</button>
      describes the chart card.
    </p>
    <p>
      Nothing you type reaches the hardware until you press one of those buttons. Selecting a measurement in
      the sidebar loads its settings. It does not start playing anything.
    </p>

    <div class="manual-note">
      <p>
        <strong>The generator drives real equipment. Check the level before you press Run.</strong>
        Take extra care in the output-referred level modes. They raise the generator until the
        <em>device under test</em> reaches the target you asked for.
      </p>
    </div>

    <h2>Ranges are automatic, until you say otherwise</h2>
    <p>
      Two figures sit at the right of the status bar. They are <strong>Attenuation</strong> (the input
      range) and <strong>Output range</strong>. They are readouts while <strong>Ranging</strong> is on
      <strong>Auto</strong>. The app starts on Auto, and every measurement wants it.
    </p>
    <p>
      The input range tracks the signal. The output range comes from the generator amplitude. The output
      range is an analog attenuator. Its setting sets the noise floor of the DAC (the chip that makes the
      output signal). A wide range for a quiet tone would put that noise into every measurement. The app
      never does that.
    </p>
    <p>
      Switch Ranging to <strong>Manual</strong> and both figures become dropdowns. They stay pinned until
      you change them. Do this for one job: comparing a reading against another analyzer, or against an
      earlier measurement of your own.
    </p>
    <p>
      The input range changes what you measure. The analyzer's own distortion rises as its ADC (the chip
      that reads the input) runs closer to full scale. Two programs that choose different ranges for the
      same signal report different harmonics. Both are right.
    </p>
    <div class="manual-warning">
      <p>
        <strong>A measurement run is refused while Manual is selected.</strong> Every sweep has to choose its
        own ranges as it goes. Set Ranging back to <strong>Auto</strong> first.
      </p>
    </div>

    <h2 id="external-gain">External gain — what you put in front of the inputs</h2>
    <p>
      Beside those figures sits <strong>Ext. gain</strong>. It shows a number per input. It is the gain of
      whatever you wired between the device under test and the analyzer. A 10:1 divider is
      <strong>−20 dB</strong>, or <strong>×0.1</strong>. Declaring it is the only way to measure a DUT above
      the analyzer's +32 dBV input ceiling.
    </p>
    <ul>
      <li><strong>Grey means nothing is declared.</strong> Every level is exactly as measured.</li>
      <li>
        <strong>Amber means a correction is being applied.</strong> Watch for this state. A divider the
        bench has forgotten about makes a DUT read 20 dB louder than it is.
      </li>
    </ul>
    <p>
      Click the badge. The pencil on it says it is a button. A small panel opens above the bar. It has a box
      per input and a <strong>dB</strong> / <strong>×</strong> selector. The unit only changes how the
      figures are <em>read</em>. The app stores and records dB with every measurement either way.
    </p>
    <ManualShot
      shot="ui-ext-gain-popover"
      :width="1030"
      :height="340"
      alt="The external gain popover opened from the status bar: preset chips 1:1, 10:1 and 100:1, boxes for the left and right gain, and a unit selector."
      caption="The Ext. gain popover. A 10:1 divider is −20 dB."
    />
    <p>
      The panel's top row holds the <strong>probe</strong> presets: <strong>1:1</strong>,
      <strong>10:1</strong> and <strong>100:1</strong>. They carry the label printed on the hardware. Each
      one writes <em>both</em> inputs at once, because dividers come in pairs. The chip of whatever is in
      force is lit. The panel then says what the bench is set to, not only what it could be.
    </p>
    <div class="manual-warning">
      <p>
        <strong>Get the sign right. A 10:1 divider typed as +20 dB makes every level read twenty decibels
        high, and nothing on screen contradicts it.</strong> That is why the presets exist. For anything else, type the boxes. Examples are an amplifier ahead of the input or a divider on one side only.
      </p>
    </div>
    <p>
      The app divides every sample by the gain as it arrives. So every level it reports is the DUT's
      output, not what reached the analyzer. This covers the spectrum, the metrics and every sweep point. It
      also covers every output-referred target, such as "0 dBV out".
    </p>
    <p>
      Input ranging is the one thing that still follows what the analyzer actually sees. A divider-fed
      input is not parked on a range 20 dB too wide.
    </p>
    <p>
      The gain is per input because a bench fixture rarely puts the divider on both. An impedance or
      frequency-response measurement that references the right channel has the DUT on one side only.
    </p>
    <p class="manual-callout">
      <strong>It belongs to the analyzer, not to the app.</strong> Your sound card's front end is not in
      front of the QA403's BNC sockets. So each analyzer keeps its own figures, and switching analyzers swaps
      them. The panel names which bench it writes to. The control sits on the status bar, not in
      Configuration. It states what is wired up in front of you. It must stay visible while you measure.
    </p>

    <h2>Where to go next</h2>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('user-interface')">
          The screen: header, panels, drawer and status bar
        </button>
        — how the window works. Read it next.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('guide-welcome')">
          The simple guide
        </button>
        — the other manual, in plain language and without the conventions and measured figures. Start there
        if this chapter assumed something you have not met before. Every one of its pages links back here.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('wiring-basics')">
          Connections and cables
        </button>
        — the eight BNC sockets, the shorting plugs, and what happens if you leave one off. Read this before
        the first measurement.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('charts')">Reading the charts</button>
        — cursors, zooming and the display panels. They work the same way everywhere.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>
        — the screen to learn first. Everything else builds on what it shows.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('projects')">Projects</button>
        — project files, the Project menu and the welcome screen.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('saving')">
          Projects, saving and history
        </button>
        — keeping results and comparing them against each other.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('glossary')">Glossary</button>
        — any term on a panel, an axis or a tile that you do not recognise. It gives the convention this
        analyzer uses.
      </li>
    </ul>
  </div>
</template>
