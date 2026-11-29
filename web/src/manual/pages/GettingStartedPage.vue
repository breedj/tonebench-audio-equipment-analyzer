<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Getting started</h1>

    <p>
      This app drives a QuantAsylum QA403 — or its predecessor the QA402 — over USB, does its own
      signal processing, and stores every
      result in a project file you name and place yourself. Nothing is uploaded anywhere and nothing
      installs itself; the analyzer window is an ordinary browser tab talking to a server running on
      this machine.
    </p>

    <p>
      Opening it shows the name, the version and the build for three seconds while the rest of the
      application starts behind it. Click anywhere on it, or press any key, to go straight through —
      it is a greeting rather than a wait, and the project and the analyzer are being opened the
      whole time it is up. The same figures are in <strong>About</strong> afterwards, which is where
      to read the build number when filing an issue.
    </p>

    <h2>The device</h2>
    <p>
      The status bar along the bottom is the whole device story, and it opens with one pill: a dot,
      the product name, and a word. A green dot and <strong>connected</strong> mean a QA403 is open
      and ready. A grey dot and <strong>offline</strong>, with a <strong>Connect</strong> button
      beside it, mean none was found — plug one in and press it; the app starts fine without a
      device, so this is a normal state to arrive in rather than a failure. A red dot and
      <strong>removed</strong> mean one was unplugged or powered off mid-session: plug it back in
      and press Connect again. When a request to the analyzer fails, the message appears on the bar
      next to the pill, with its own <strong>Retry</strong> where retrying means reopening the
      device.
    </p>
    <p>
      The <strong>QA402</strong>, the QA403's discontinued predecessor, also works: it is found
      automatically and the pill names whichever model answered. The two share one USB protocol —
      the same registers, the same range ladders, the same calibration — and QuantAsylum's own
      software and libraries make no distinction between them either. Two differences matter here.
      The QA402 tops out at 192 kHz, so the experimental 384 kHz capture rate is not offered on one;
      and its inputs arrive in the opposite channel order, which the app knows about and corrects.
      Far less bench time has gone into the QA402 than into the QA403: an owner has confirmed that it
      is found and named correctly, that the generator is right and that the channels land where they
      should, but absolute level has not yet been compared against a reference. So if you own one,
      please
      <button type="button" class="manual-link" @click="showPage('reporting-issues')">report</button>
      what you find.
    </p>
    <p>
      <strong>Simulated</strong> means there is no real hardware in the loop at all — the app was
      started with <code>--simulate</code> and is synthesizing signals with a known amplitude,
      distortion and noise floor. Everything in this manual works the same way against the
      simulator, which is the easiest way to learn a screen without tying up a bench.
    </p>

    <h2>Projects and measurements</h2>
    <p>
      Work is organised two levels deep. A <strong>project</strong> is a body of work — one
      amplifier, one investigation — and it is one <code>.tbench</code> file on disk. Inside it live
      <strong>measurements</strong>: named,
      configured instruments, listed in the sidebar on the left. A measurement is not a
      reading — it is a saved <em>setup</em>, such as "1 kHz THD at 1 W" or "response into 8 Ω",
      which you select, run, and run again later under the same conditions.
    </p>
    <ol>
      <li>
        Create a project with <strong>New project…</strong> on the welcome screen, or open one from
        its recent list — later, from the <strong>Project</strong> menu at the top left.
      </li>
      <li>
        Press <strong>+ New measurement</strong> in the sidebar and choose a type. The picker
        groups the ten types into four sections — <strong>Distortion</strong>,
        <strong>Frequency &amp; time response</strong>, <strong>Impedance</strong> and
        <strong>Channels</strong> — each with the number of types in it beside the heading, and
        each type with a sentence saying what it answers. Choosing one offers a name, filled in
        with the type's own; it is the name the sidebar will show, so give it the one you will
        recognise in a month — <em>"1 kHz THD at 1 W"</em> rather than <em>"THD vs amplitude"</em>.
      </li>
      <li>Set it up, run it, and save the readings you want to keep.</li>
    </ol>
    <p>
      New measurements are added to the bottom of the list. To reorder it, drag a measurement by
      the <strong>⠿</strong> grip on the left of its row and drop it where you want it — a blue
      line shows where it will land. The order is per project and is saved as soon as you drop.
    </p>
    <p>
      The sidebar can be <strong>unpinned</strong> with the pin button beside
      <strong>+ New measurement</strong>. Unpinned, it collapses to a column of icons — one per
      measurement, still selectable, with the name in a tooltip — and gives the chart the width it
      was using; moving the pointer onto the column opens the full menu over the chart, and moving
      off it closes it again. Pin it back with the same button. Whether it is pinned is remembered
      on this machine, for every browser tab. On a window narrower than 1440 px a pinned sidebar
      behaves as the column of icons anyway, and comes back as a column when the window is wider
      again.
    </p>
    <p>
      The two rails beside the chart fold the same way as the window narrows, each at its own width,
      so the chart keeps as much room as it can instead of a panel dropping below it: the
      <strong>display options</strong> on the right fold below 1280 px, the <strong>settings</strong>
      on the left below 1080 px, and only below 1024 px do all three stack into one column. A fold
      leaves a narrow strip with an arrow on it — press that to open the rail again at any width.
      Opening one the window folded for you lasts until the window changes size; the arrows you
      press on a wide window are remembered.
    </p>
    <p>
      <strong>The panels in either rail can be put in whatever order you like.</strong> Hover a
      panel and a grip appears at the left of its heading; drag it up or down and a line shows
      where it will land. The order is kept for every measurement of that <em>kind</em>, so
      opening another FFT analysis shows the same rail — and it is kept on this machine rather
      than in the project file, because it is how you like the screen rather than anything about
      what was measured. The run buttons and <strong>Autofit</strong> are not panels and stay
      where they are; a panel this build has added that you have never dragged stays beside the
      one above it.
    </p>
    <p>
      A red dot next to a measurement's name means its settings have been changed but not saved.
      <strong>Save</strong> stores the settings into that measurement, <strong>Save as…</strong>
      makes a new measurement from them, and <strong>Project ▸ Save</strong> saves every changed
      measurement in the project at once.
    </p>

    <h2>The ten measurement types</h2>
    <p>
      These are the four sections of the <strong>+ New measurement</strong> picker, in the order it
      lists them. Every type has its own chapter here — follow a name below, or press the
      <strong>?</strong> button on the measurement screen itself, which lands on the same page.
    </p>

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
          <td>What is in the signal right now — spectrum, THD, harmonics, hum, noise floor.</td>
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
          <td>How distortion changes with level at one frequency — where clipping starts.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('imd-vs-amplitude')">IMD vs amplitude</button>
          </td>
          <td>
            Two-tone intermodulation (SMPTE, DIN or CCIF) against level — the distortion test that
            still works past a class-D output filter.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Frequency &amp; time response — what it does to one across the band</h3>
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
          <td>Gain and phase across the band, measured fast with a chirp.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('impulse-response')">
              Impulse response
            </button>
          </td>
          <td>
            The same chirp deconvolved to an impulse, for a gated (reflection-free) response and
            harmonic distortion against frequency — the loudspeaker measurement.
          </td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('stepped-response')">
              Stepped sine response
            </button>
          </td>
          <td>The same curves, one tone at a time — slower, but nothing else is playing.</td>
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
            Magnitude in ohms and phase against frequency, through a series reference resistor —
            drivers, crossovers, transformers, and an amplifier's own input.
          </td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('output-impedance')">
              Output impedance / damping factor
            </button>
          </td>
          <td>
            What an amplifier looks like <em>as a source</em>, measured by changing the load it
            drives.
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
            How much one channel leaks into the other, in dB against frequency, one direction or
            both.
          </td>
        </tr>
      </tbody>
    </table>

    <p>
      Three buttons sit at the top right of the window, in that order: the <strong>book</strong>
      opens this manual at its contents, the <strong>i</strong> opens <strong>About</strong> — the
      version, the build this was made from, and the open-source libraries the application is built
      on — and the <strong>gear</strong> opens
      <button type="button" class="manual-link" @click="showPage('settings')">Configuration</button>.
    </p>

    <h2>Running a measurement</h2>
    <p>
      Every screen starts a measurement from the same place: a green button at the top of the
      settings rail on the left.
    </p>
    <ul>
      <li>
        <strong>Run</strong> starts the generator and measures continuously until you press
        <strong>Stop</strong>. On the two sweep screens the same slot is <strong>Run sweep</strong>,
        which walks its list of points once and stops on its own.
      </li>
      <li>
        <strong>Single</strong> measures once and stops itself — one settled spectrum on the FFT
        screen, one complete pass on the chirp screen.
      </li>
      <li>
        <strong>Stop</strong> (or <strong>Cancel</strong> on the sweeps) ends the measurement and
        silences the generator. Whatever was already measured stays on screen.
      </li>
    </ul>
    <p>
      Beside that button, at the top of the chart column, is the <strong>status bar</strong>: a
      coloured dot and a word for what the measurement is doing — <em>Idle</em>, what it is working
      on, <em>Finished</em>, <em>Cancelled</em> or <em>Failed</em> — a progress track, and the two or
      three figures that run has to report, such as the point it has reached, the generator level and
      the resolution it is measuring at. It is the height of the button beside it, so the settings
      panel and the chart start on the same line.
    </p>
    <p>
      The <strong>FFT analysis</strong> screen says the same things in a different place: it has no
      separate bar, because the state, the readouts and the chart's own actions share one row at the
      top of the chart card, with the progress as a thin line along the card's top edge. The card
      itself is then what lines up with the button.
    </p>
    <p>
      Nothing you type reaches the hardware until you press one of those. Selecting a measurement in
      the sidebar loads its settings; it does not start playing anything.
    </p>

    <div class="manual-note">
      <p>
        The generator drives real equipment. Check the level before pressing Run, especially in the
        output-referred level modes, which raise the generator until the <em>device under test</em>
        reaches the target you asked for.
      </p>
    </div>

    <h2>Ranges are automatic, until you say otherwise</h2>
    <p>
      The two figures at the right of the status bar — <strong>Attenuation</strong> (input range)
      and <strong>Output range</strong> — are readouts while <strong>Ranging</strong> is on
      <strong>Auto</strong>, which is how the app starts and what every measurement wants. The input
      range tracks the signal, and the output range is derived from the generator amplitude, because
      it is an analog attenuator whose setting sets the noise floor of the DAC. Leaving it wide for a
      quiet tone would put that noise into every measurement, so the app never does.
    </p>
    <p>
      Switch Ranging to <strong>Manual</strong> and both become dropdowns, pinned until you change
      them. That is worth doing for one job: comparing a reading against another analyzer, or
      against an earlier measurement of your own. The input range in particular changes what you
      measure — the analyzer's own distortion rises as its ADC runs closer to full scale — so two
      programs that choose different ranges for the same signal report different harmonics and are
      both right. A measurement run is refused while Manual is selected, because every sweep has to
      choose its own ranges as it goes; set Ranging back to Auto first.
    </p>

    <h2 id="external-gain">External gain — what you put in front of the inputs</h2>
    <p>
      Beside those figures sits <strong>Ext. gain</strong>, showing a number per input. It is the
      gain of whatever you have wired between the device under test and the analyzer: a 10:1 divider
      is <strong>−20 dB</strong>, or <strong>×0.1</strong>. Declaring it is how a DUT above the
      analyzer's +32 dBV input ceiling gets measured at all.
    </p>
    <p>
      <strong>Grey means nothing is declared</strong> and every level is exactly as measured.
      <strong>Amber means a correction is being applied</strong> — which is the state worth
      noticing, because a divider the bench has forgotten about reads a DUT 20 dB louder than it is.
      Click the badge — the pencil on it says it is one — and a small panel opens above the bar with a box per
      input and a <strong>dB</strong> / <strong>×</strong> selector. The unit is only how the figures
      are <em>read</em>; what is stored and recorded with every measurement is dB either way.
    </p>
    <p>
      The panel's top row is the <strong>probe</strong> presets — <strong>1:1</strong>,
      <strong>10:1</strong>, <strong>100:1</strong> — labelled the way the hardware is and writing
      <em>both</em> inputs at once, since dividers are fitted in pairs. The chip of whatever is in
      force is lit, so the panel says what the bench is set to rather than only what it could be.
      They are there because the sign is the whole hazard: a 10:1 divider typed as <em>+20 dB</em>
      reads every level twenty decibels high and nothing on screen contradicts it. Type the boxes for
      anything else — an amplifier ahead of the input, or a divider on one side only.
    </p>
    <p>
      Every sample is divided by it as it arrives, so every level the app reports — the spectrum,
      the metrics, every sweep point, and every output-referred target such as "0 dBV out" — is the
      DUT's output rather than what reached the analyzer. Input ranging is the one thing that still
      follows what the analyzer actually sees, so a divider-fed input is not parked on a range 20 dB
      too wide. It is per input because a bench fixture rarely puts the divider on both: an
      impedance or frequency-response measurement that references the right channel has the DUT on
      one side only.
    </p>
    <p class="manual-callout">
      <strong>It belongs to the analyzer, not to the app.</strong> Your sound card's front-end is
      not in front of the QA403's BNCs, so each keeps its own figures and switching analyzers swaps
      them — the panel names which bench it is writing to. This is also why the control is on the
      bar rather than in Configuration: it is a statement about what is wired up in front of you,
      and it has to be visible while you measure rather than filed away in a dialog.
    </p>

    <h2>Where to go next</h2>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('guide-welcome')">
          The simple guide
        </button>
        — the other manual, in plain language and without the conventions and measured figures. If any
        of this chapter assumed something you have not met before, start there instead; every one of
        its pages links back here.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('wiring-basics')">
          Connections and cables
        </button>
        — the eight BNCs, the shorting plugs, and what happens if you leave one off. Read this
        before the first measurement.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('charts')">Reading the charts</button>
        — cursors, zooming and the display panels, which work the same way everywhere.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>
        — the screen to learn first; everything else is built on what it shows.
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
        — any term on a panel, an axis or a tile you do not recognise, with the convention this
        analyzer uses for it.
      </li>
    </ul>
  </div>
</template>
