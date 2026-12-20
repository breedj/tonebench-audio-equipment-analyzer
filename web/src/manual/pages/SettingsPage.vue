<script setup lang="ts">
import { useManual } from '../useManual'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Configuration and status bar</h1>

    <p>
      This page covers two places that hold the settings of the whole app. The first is the
      <strong>Configuration</strong> dialog. The second is the <strong>status bar</strong> along the
      bottom of the window. Use the status bar to see the state of the analyzer, to set its ranges and
      to spot warnings. For the rest of the window, see
      <button type="button" class="manual-link" @click="showPage('user-interface')">The screen: header, panels, drawer and status bar</button>.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Analyzer</td><td>The thing that plays and records the signal: a QA40x, a sound card, two devices together, or the simulator.</td></tr>
        <tr><td>DUT</td><td>Device under test. The gear you measure.</td></tr>
        <tr>
          <td>Range</td>
          <td>
            A setting of the analyzer's analog front end. The input range sets the loudest signal the
            input accepts. The output range sets the loudest signal the generator plays.
          </td>
        </tr>
        <tr><td>Clipping</td><td>A signal too big for its range. The top of the wave is cut off, which adds distortion.</td></tr>
        <tr><td>dBV</td><td>A level in decibels against 1 volt rms (the steady voltage that carries the same power).</td></tr>
        <tr><td>Generator</td><td>The part of the analyzer that plays the test signal.</td></tr>
        <tr><td>Chunk, block</td><td>A small piece of the sample stream. The analyzer sends chunks over USB. The app joins them into blocks and analyses them.</td></tr>
        <tr><td>Splice</td><td>A hole in the sample stream with the two sides joined. It looks like a burst of noise in the spectrum.</td></tr>
        <tr><td>Hum</td><td>Interference from the mains wiring, at the mains frequency and its multiples.</td></tr>
      </tbody>
    </table>

    <h2>Configuration dialog</h2>
    <p>
      Press the <strong>gear button</strong> at the top right to open it. It is the last of the six
      header buttons. Everything in it is global. It applies to every measurement and every analyzer.
      It is not part of any measurement's saved settings.
    </p>
    <ManualShot
      shot="ui-config-dialog"
      :width="1030"
      :height="661"
      alt="The Configuration dialog on its General tab: Style, Decay surfaces, Date and time format, Panel shortcuts, and three ticked boxes for updates, the welcome page and autosave."
      caption="Configuration ▸ General."
    />
    <p>The dialog has five tabs: <strong>General</strong>, <strong>Chart lines</strong>, <strong>Acquisition</strong>, <strong>Impedance</strong> and <strong>Diagnostics</strong>.</p>
    <p>Two kinds of setting are not in this dialog:</p>
    <ul>
      <li>
        <strong>Settings of one analyzer.</strong> Each analyzer has its own gear on the status bar,
        beside the Analyzer picker. See <strong>QA40x settings</strong> below, and
        <button type="button" class="manual-link" @click="showPage('sound-card')">Using a sound card</button>
        for a card.
      </li>
      <li>
        <strong>The measurement band.</strong> It belongs to one measurement. It sits behind the FFT
        screen's <strong>Metrics</strong> button, beside the tiles it governs. See
        <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
      </li>
    </ul>

    <h3>General tab</h3>
    <table>
      <thead>
        <tr>
          <th>Setting</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Style</td>
          <td>
            Choose <strong>Light</strong>, <strong>Dark</strong> or <strong>Auto</strong>. Auto follows
            the operating system. The charts repaint with it, because they are drawn on a canvas and
            not styled by the page.
          </td>
        </tr>
        <tr>
          <td>Decay surfaces</td>
          <td>
            <p>How the cumulative spectral decay and the burst decay are drawn.</p>
            <ul>
              <li><strong>The 3D surface</strong> can be turned and zoomed freely.</li>
              <li><strong>Always the flat projection</strong> draws the stacked curves instead.</li>
            </ul>
            <p>
              The sonogram is drawn flat either way, because it is a colour map. A report carries
              whichever of the two you pick. Like <em>Style</em>, this choice is kept for this browser.
              It is not kept with the bench's settings. It is a choice about how to look at a chart, not
              about the measurement.
            </p>
          </td>
        </tr>
        <tr>
          <td>Date and time format</td>
          <td>
            <p>
              How a date and time are written wherever the app puts one on paper. That means the
              Screenshot dialog's <strong>Add date</strong> line, and a report's <strong>Taken</strong>
              row and <strong>Generated</strong> line.
            </p>
            <p>
              <strong>System</strong> follows this PC's region settings, as the app always did. The
              fixed formats read the same wherever the document ends up. They are ISO
              (<code>2026-09-20 14:05</code>), day-month-year, month/day/year with AM/PM, and two with
              the month spelt out.
            </p>
            <p>
              Use a fixed format for a report you send abroad. Then the reader does not have to guess
              whether 09/10 is September or October. Each row of the dropdown shows the current time in
              that format.
            </p>
          </td>
        </tr>
        <tr>
          <td>Panel shortcuts</td>
          <td>
            <p>
              The key you hold with a digit, 1 to 9. It opens the buttons of a measurement screen's
              panel rail in order. Choose <strong>Alt</strong> (the default) or <strong>Ctrl</strong>.
              The dropdown reads <em>Alt + 1 … 9</em> or <em>Ctrl + 1 … 9</em>.
            </p>
            <p>
              Alt+digit sits under the hand on most keyboard layouts. That includes layouts whose top
              row types accents and not digits. Ctrl+digit is also the browser's own shortcut to switch
              tab. On Linux, Firefox uses Alt+digit for that too. Pick whichever key your browser
              leaves free.
            </p>
          </td>
        </tr>
        <tr>
          <td>Check for updates</td>
          <td>
            Checks now and then for a newer release and shows a banner. You can dismiss the banner. The
            app never installs anything. The check fails silently on a machine with no internet access.
          </td>
        </tr>
        <tr>
          <td>Show welcome page on startup</td>
          <td>
            <p>
              <strong>Ticked:</strong> the app starts on the welcome screen with its list of recent
              projects.
            </p>
            <p>
              <strong>Unticked:</strong> the app opens the project that was open last time, if that
              file still exists. Otherwise it shows the welcome screen.
            </p>
            <p>The welcome screen has the same setting.</p>
          </td>
        </tr>
        <tr>
          <td>Autosave measurement settings</td>
          <td>
            <p>
              <strong>Ticked</strong> (the default): every change to the selected measurement's
              settings is written into it a moment after you make it. A generator level, an axis range
              and a note all count. You never need to press the measurement's <strong>Save</strong>
              button. Switching measurements never asks about unsaved changes.
            </p>
            <p>
              <strong>Unticked:</strong> changes wait for <strong>Save</strong>, and the red dot says
              so.
            </p>
            <p>
              Either way, <strong>Save as…</strong> still makes a copy. Saving a <em>result</em> is
              always a separate, deliberate step.
            </p>
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Chart lines tab</h3>
    <p>
      This tab sets the colour and line style of each line the charts draw. The lines are grouped by chart. So far
      the lines of the FFT chart, the THD and IMD sweep charts, the frequency response charts, the crosstalk
      chart, the impedance and output impedance charts, the CMRR, input noise, monitor, wow &amp; flutter and pot
      tracking charts, the impulse response's impulse, harmonics, step and decay views, and the oscilloscope
      are here. The decay surfaces are colour maps, so they have no lines here.
    </p>
    <ul>
      <li>
        Each line has two colours: one for the <strong>Light</strong> theme and one for the <strong>Dark</strong>
        theme. Reports and screenshots always use the light colour. Pick one that reads on white paper.
      </li>
      <li>
        <strong>Style</strong> is Solid, Dashed, Dotted or Dash-dot. A stored result's style is not set here. It is
        dashed on the right input and solid on the left, so the column says <em>By channel</em>.
      </li>
      <li>
        On the sweep charts a trace's colour is its quantity's, so a <strong>Stored result</strong> row sets the
        dash that tells that run apart and no colour. Its colour columns say <em>By quantity</em>.
      </li>
      <li>
        Every line on the oscilloscope that comes from a capture is drawn solid, so its Style column says
        <em>Solid</em>. Only the math traces and the residual take a style.
      </li>
      <li>A change takes effect at once, on every chart that is open. There is no Save button.</li>
      <li><strong>Reset</strong> puts one line back to its built-in colour. <strong>Reset all to built-in</strong> does all of them.</li>
    </ul>
    <p>
      One measurement can still draw a line its own way. Click the line's sample on the chart's legend row. That
      choice is saved with the measurement and wins over this tab. See
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
    </p>

    <h3>Acquisition tab</h3>
    <table>
      <thead>
        <tr>
          <th>Setting</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Capture delay (ms)</td>
          <td>
            <p>
              How long the DUT gets to settle after <em>every</em> generator change. The analysis
              window starts filling only after this time. It applies to:
            </p>
            <ul>
              <li>each point of a THD, stepped-sine or stepped-impedance sweep;</li>
              <li>every stimulus change on the FFT screen;</li>
              <li>Run itself.</li>
            </ul>
            <p>
              The delay comes on top of the audio that was already committed to the DAC when you made
              the change. The DAC is the part that plays the tone. The analyzer always throws that audio away. The delay
              costs that many milliseconds per point. The box takes 0 to 10000.
            </p>
            <p>
              Raise it for a DUT that rings or drifts after a tone step. An output transformer or
              coupling capacitors ring for tens of milliseconds. Without a settle time, that ringing
              sits at the front of the first averaged record. It shows as a shelf below the tone in the
              spectrum, and it reads like DC. Around 300 ms clears it on a tube amplifier. Enter 0 to
              switch the delay off.
            </p>
            <p>
              The value is stored with the analyzer's configuration, so every browser tab sees the same
              value. Each saved result records it.
            </p>
          </td>
        </tr>
        <tr>
          <td>Mains frequency</td>
          <td>
            <p>
              The grid frequency where this bench is. Choose <strong>50 Hz</strong> (most of the
              world) or <strong>60 Hz</strong> (North America and parts of Asia).
            </p>
            <p>
              One setting reads it: <em>Exclude mains hum</em> on the FFT screen's Weighting panel. That setting leaves this frequency and every harmonic of it out of four figures: THD+N, SNR,
              the band RMS and the noise density.
            </p>
            <p>
              The setting is here, and not with each measurement, because it belongs to the wall
              socket. Take a project file from a 60 Hz bench to a 50 Hz one. It then re-measures on
              50 Hz. It does not carry the sender's grid. Whether a given measurement excludes the hum
              <em>is</em> stored with that measurement, because it changes what its figures mean.
            </p>
          </td>
        </tr>
        <tr>
          <td>Programmable load</td>
          <td>
            <p>
              Says whether this bench has a <strong>QA451</strong>. It is the switch for the whole
              feature. The choices are:
            </p>
            <ul>
              <li>
                <strong>None</strong>, the default. Most benches have no such device. Nothing about a
                load appears anywhere, and the app never asks the hardware anything.
              </li>
              <li><strong>QA451 / QA451B</strong>, for a real one.</li>
              <li><strong>Simulated</strong>, to try the screens with nothing attached.</li>
            </ul>
            <p>
              Choose a load, and a <strong>Load</strong> box appears at the right-hand end of the status
              bar. The controls sit behind it. See
              <button type="button" class="manual-link" @click="showPage('programmable-load')">The programmable load</button>.
            </p>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The tab also carries a note. The experimental 384 kHz sample rate and the auto-range step-down
      delay used to be here. They are in <strong>QA40x settings</strong> now.
    </p>

    <h3>Impedance tab</h3>
    <ManualShot
      shot="ui-config-impedance"
      :width="1030"
      :height="812"
      alt="The Configuration dialog on its Impedance tab. The Fixture card shows the reference resistor and the calibration drive level. The Stored calibration card shows its reference, the open and short standards, the band and the date it was captured."
      caption="Configuration ▸ Impedance."
    />
    <p>
      This tab holds the bench fixture shared by every impedance measurement. It has two cards,
      <strong>Fixture</strong> and <strong>Stored calibration</strong>. The fixture is stored in the
      app's own configuration database, and not with your measurements. It describes this analyzer and
      these test leads. So it must not travel inside a measurement file that you copy to another
      machine.
    </p>
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Reference resistor (Ω)</td>
          <td>
            <p>
              The series resistor that a new impedance measurement starts from. Enter its
              <em>measured</em> value, because the answer is directly proportional to it. The smallest
              value is 0.1 Ω.
            </p>
            <p>
              <strong>The box is locked while a calibration is stored.</strong> The stored standards are
              only valid at the resistance they were captured through. Clear the calibration first to
              change the resistor.
            </p>
          </td>
        </tr>
        <tr>
          <td>Calibration drive level (dBV)</td>
          <td>
            The level that calibration runs drive at. It is louder than a measurement's level, on
            purpose. A shorted fixture puts the measured channel about 60 dB below the reference
            channel. Both channels share a single input range, and the loud channel sets it.
          </td>
        </tr>
        <tr>
          <td>Stored calibration</td>
          <td>
            <p>
              A pill says <strong>Active</strong> or <strong>None</strong>. With none stored, the card
              says so. Capture an open (ideally also a short) on an impedance measurement. Then press
              <strong>Store as global calibration</strong> there. You capture it on the measurement and not here. That is where the run controls and the live trace are.
            </p>
            <p>With a calibration stored, the card lists:</p>
            <ul>
              <li><strong>Reference:</strong> the resistor value it was captured with.</li>
              <li><strong>Standards:</strong> an <em>open</em> chip, and a <em>short</em> chip if a short was captured.</li>
              <li><strong>Band:</strong> the frequency range it covers.</li>
              <li><strong>Captured:</strong> the date and time.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Clear calibration</td>
          <td>
            Removes the stored standards and unlocks the reference resistor. Measurements that use their
            own calibration are not affected.
          </td>
        </tr>
      </tbody>
    </table>
    <div class="manual-note">
      <p>
        Outside the stored band, the calibration curve is held flat and is not measured. A sweep that
        runs past the band is extrapolating. The measurement panel says so when it does.
      </p>
    </div>

    <h3>Diagnostics tab</h3>
    <ManualShot
      shot="ui-config-diagnostics"
      :width="1030"
      :height="764"
      alt="The Configuration dialog on its Diagnostics tab. It shows Detailed logging ticked, the switches for the oscilloscope capture rate, recording to WAV and capturing suspect records, and the three folder buttons."
      caption="Configuration ▸ Diagnostics. The user name in the folder paths is hidden."
    />
    <p>
      Use this tab when something looks wrong. The app always writes a log. The two switches below it
      write much more, and they stay off until you ask for them.
    </p>
    <p>
      Three of the settings write into folders under the app's own data directory:
    </p>
    <ul>
      <li><code>%LOCALAPPDATA%\Tonebench</code> on Windows;</li>
      <li><code>~/.local/share/Tonebench</code> on Linux;</li>
      <li><code>~/Library/Application Support/Tonebench</code> on macOS.</li>
    </ul>
    <p>
      Each of the three has a button that opens its folder in the file manager. So "send me the files"
      needs no typed path.
    </p>
    <table>
      <thead>
        <tr>
          <th>Setting</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Detailed logging</td>
          <td>
            <p>
              The app always keeps a log, one file per day, in the folder shown under the checkbox. The
              <strong>Open log folder</strong> button opens it.
            </p>
            <p>
              Ticked, the log also records every request the app handles, with its outcome and timing.
              It also records the device layer's own debug lines. That is the record you need to work
              out what went wrong from the file alone.
            </p>
            <p>
              <strong>It is ticked by default.</strong> The faults worth reporting here are
              intermittent. A dropped USB chunk or a stalled transfer pump is noticed <em>after</em> the
              run that showed it. An ordinary log cannot answer for a fault that has already happened.
            </p>
            <p>
              Untick it on a bench that would rather not have a line per request. The setting survives
              a restart either way. When you report a problem, send the day's file from this folder.
            </p>
          </td>
        </tr>
        <tr>
          <td>Show the oscilloscope's capture rate</td>
          <td>
            Puts a badge on the oscilloscope's chart while a run is going. It reads three records per
            second. They are the records the trigger engine committed, the records the run collected,
            and the records that reached the chart. The three fall in that order. Off by default. The log gets the same three
            figures at the end of every oscilloscope run. That happens whether or not the badge is shown.
          </td>
        </tr>
        <tr>
          <td>Record every acquisition to WAV</td>
          <td>
            <p>
              Writes each acquisition, meaning one Run or one whole sweep, as two 32-bit float WAV
              files in volts. A small JSON file names the analyzer, the settings and everything that
              happened during the run.
            </p>
            <ul>
              <li>The <code>-in</code> file is what the analyzer digitized.</li>
              <li>The <code>-out</code> file is the stimulus the generator was asked to play.</li>
            </ul>
            <p>
              The files are float and unnormalised. So an audio editor's own amplitude readout is
              directly comparable to this app's dBV.
            </p>
            <p>
              It is unticked by default. At 192 kHz stereo, each direction grows 1.5 MB per second.
              Each file stops at the cap set in <strong>Stop each file at</strong> (256 MB by default,
              about 2.8 minutes). The log says when a file was cut short. Only the newest ten recordings
              are kept. The folder line has an <strong>Open recordings folder</strong> button.
            </p>
            <p>
              <strong>At 384 kHz that cap is only 83 seconds, so raise it before a long capture.</strong>
              The box takes 16 to 4096 MB.
            </p>
            <p>
              While a recording runs, the tab says <em>Recording now</em> with its name. Afterwards it
              shows <em>Last recording</em>: name, length in seconds, size, and whether it stopped at the
              cap.
            </p>
            <p>
              If the tab reports <em>buffers dropped while writing</em>, that recording's file has a
              splice in it. Audio is missing, with the two sides joined. The figure is for that
              recording alone. The measurement itself is unaffected, because what is recorded is a copy.
            </p>
          </td>
        </tr>
        <tr>
          <td>Capture suspect records (until the app restarts)</td>
          <td>
            <p>
              Logs one row per analysed record to a CSV. It also saves the <em>samples</em> of any
              record that meets one of two tests:
            </p>
            <ul>
              <li>
                its noise floor jumps clear of its own recent baseline. The box
                <strong>Capture when the floor jumps</strong> sets the size of that jump, 6 dB by
                default;
              </li>
              <li>it contains a held-constant span, which is a gap in the generator output.</li>
            </ul>
            <p>
              The waveform tells a splice, a single bad sample and a genuinely noisy DUT apart. In a
              spectrum all three look the same. The tab also shows how many records were observed and
              how many were captured. An <strong>Open diagnostics folder</strong> button opens the
              folder.
            </p>
            <p>
              Unlike the other two, this switch resets when the app restarts. It writes a row for every
              record analysed.
            </p>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="manual-note">
      <p>
        The recording cannot show one thing. The <code>-out</code> file holds what the generator was
        <em>asked</em> to play, and that is always continuous. A gap in what the DAC actually played
        is absent from that file by design. An example is a USB transfer that arrived late. Such a gap shows up in the log as a
        <code>generator output gap</code> line. It also shows in the transfer summary
        at the end of each stream. On the way back in, it shows as a held-constant span, which
        <strong>Capture suspect records</strong> catches.
      </p>
    </div>
    <p>
      The log also carries <code>transfer ran late</code> lines at information level. These are the
      ordinary case, not a fault. A USB transfer arrived a few milliseconds late. The queue of audio
      held ahead of the DAC covered the delay. That queue holds 128 ms. So the generator output was not
      interrupted and nothing was lost. Each line says so in words. Only a
      <code>generator output gap</code> means audio really failed to reach the DAC. Only that is logged
      as a warning.
    </p>

    <h2>QA40x settings</h2>
    <p>
      Press the gear beside the status bar's <strong>Analyzer</strong> picker to open this dialog. It
      is in the same place as the sound card's settings. Its title is <strong>QA40x settings</strong>.
      The simulator shows this dialog too, because it mirrors the QA403's rate limits. Its footer has a
      <strong>Manual</strong> button, which opens this page.
    </p>
    <p>
      Both settings were on Configuration's Acquisition tab until October 2026. They moved here because
      neither is global:
    </p>
    <ul>
      <li>
        The experimental rate is a statement about what <em>this</em> converter does.
      </li>
      <li>
        The step-down delay is a register in this device's own ranger. A sound-card bench has no ranger
        at all. The field used to appear and disappear with the hardware. That is wrong for a dialog
        whose first line says nothing in it depends on the device.
      </li>
    </ul>
    <p>
      Both are stored with the bench and survive a restart. Neither is part of a measurement's saved
      settings.
    </p>
    <p>
      The <strong>Connected analyzer</strong> card at the top lists the open device, its serial number
      and its firmware version. The app reads them once, when it connects the device. The sound card's
      own settings dialog carries the same card. A card has no serial number, so that row is left out.
      What it shows as <strong>Audio library</strong> is the version of PortAudio, the library the app
      uses to reach the card.
    </p>
    <table>
      <thead>
        <tr>
          <th>Setting</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Allow 384 kHz sample rate</td>
          <td>
            <p>
              Adds <strong>384 kHz</strong> to the FFT screen's <strong>Sample rate</strong> list. It
              also adds a 200 kHz entry to that screen's frequency <strong>To</strong> list, because
              the spectrum now reaches 192 kHz. A QA402 ignores this setting. Off by default.
            </p>
            <p>
              It applies <strong>only for an analyzer that is also the generator</strong>. A QA40x that
              is half of a <strong>Split (two devices)</strong> bench offers 384 kHz whether or not
              this is ticked. There, the stimulus comes from the other device. The DAC that this
              setting protects is not in the path.
            </p>
            <div class="manual-warning">
              <p>
                <strong>The generator cannot be used at 384 kHz.</strong> So there is no loopback, no
                THD of your own tone, and no sweep. The sweep screens never offer the rate. Select 384 kHz
                on the FFT screen, and the Generator panel steps aside and says so. It keeps whatever you
                had set up. Both outputs stay silent until you choose a lower rate. Then the stimulus
                comes back exactly as it was.
              </p>
            </div>
            <p>
              <strong>What it is for:</strong> capturing a signal that something <em>else</em> drives.
              Examples are an ultrasonic source, a switching supply's residue and a transmitter. It
              suits anything whose content runs past the 96 kHz that a 192 kHz capture can show.
              Everything the FFT screen measures from an input works normally at this rate. That means
              the spectrum, the spectrogram, the noise figures and the harmonics table.
            </p>
            <p>
              <strong>What it is not for:</strong> anything that needs this analyzer's own generator.
              Drive the DUT from an external generator and measure its output here.
            </p>
            <p>
              <strong>Why the generator is refused.</strong> This was measured on a QA403, and not
              assumed, because QuantAsylum does not document this rate at all.
            </p>
            <ul>
              <li>
                The ADC really does run at 384 kHz. Frames arrive at 382.7 kHz against the 384 kHz asked
                for. The input stage's own 1–20 kHz noise reads within 0.05 dB of its 192 kHz figure.
                Two minutes of capture drops nothing. These are samples from that converter running
                faster. They are not padded or repeated.
              </li>
              <li>
                The DAC does not. A −6 dBV tone comes back at −18.7 dBV with about 44 % distortion. At
                192 kHz, over the same cable, it comes back at −6.6 dBV with 0.0005 %.
              </li>
              <li>
                The near-DC rubbish in that tone cycles the analyzer's own output protection relay. A
                software stop does not clear that. The device needs a power cycle.
              </li>
            </ul>
            <p>
              That is why playing a tone at this rate is refused outright, and not allowed with a
              warning.
            </p>
            <p>
              <strong>The extra reach is real.</strong> It was measured with an external generator
              driving the input:
            </p>
            <ul>
              <li>The analyzer's input path is flat to within about 1.2 dB out to 180 kHz.</li>
              <li>
                It falls through −3 dB at about 189 kHz. That is the ADC's digital brick wall, just
                under the 192 kHz Nyquist (half the sample rate) of this rate. There is no analog corner
                in the way.
              </li>
              <li>
                A loopback says otherwise: 32 dB down at 120 kHz. A loopback includes the generator, and
                its reconstruction filter accounts for almost all of that.
              </li>
            </ul>
            <p>
              So at 384 kHz you really can look at content up to about 180 kHz. That is what this rate
              is for. See
              <button type="button" class="manual-link" @click="showPage('analyzer-specs')">The analyzer’s own figures</button>
              for the three curves side by side. The rate does <em>not</em> buy reach on an ordinary
              measurement, because the generator that drives those cannot go there.
            </p>
            <p>
              <strong>
                A measurement saved at 384 kHz cannot be re-run with this unticked.
              </strong>
              The app refuses it, with a message saying so. It does not quietly measure at another rate.
            </p>
          </td>
        </tr>
        <tr>
          <td>Auto-range step-down delay (ms)</td>
          <td>
            <p>
              How long a peak must stay under-range before the input range steps down to a more
              sensitive setting. The default is 1000 ms.
            </p>
            <ul>
              <li>
                A higher value rides out a signal whose amplitude moves up and down. Two close tones
                beating are an example. The range does not chase every dip.
              </li>
              <li>A lower value reacts faster to a genuinely quieter signal.</li>
            </ul>
            <p>
              The app writes the value into the analyzer's own ranger <em>and</em> stores it with the
              bench. It is applied again to whichever analyzer opens next, after a restart or after you
              switch analyzers. (Until October 2026 it was not stored. It went back to 1000 ms every
              time the app started.)
            </p>
            <p>
              The field shows only while the analyzer has a ranger of its own. A sound card has none.
              On the simulator the app does the ranging, and not a register. There the dialog shows a
              note instead of the field: connect a QA40x to set it.
            </p>
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Status bar</h2>
    <p>
      The status bar runs along the bottom of the window. It is one row. On a narrow window it wraps
      onto more rows, so that nothing goes out of reach. The left part shows the analyzer and what it
      reports about itself. The right part holds what you set on the bench.
    </p>
    <ManualShot
      shot="ui-status-bar"
      :width="1600"
      :height="78"
      alt="The status bar along the bottom: a green connected pill with a Simulated tag, the Analyzer picker, the simulator switches, the DUT picker, Ext. gain, Ranging, Attenuation and the output range with an unbalanced chip."
      caption="The status bar while the simulator is selected."
    />
    <p>
      From left to right, the bar holds these items:
    </p>
    <ul>
      <li>the analyzer pill, the Analyzer picker and its gear;</li>
      <li>the simulator controls, when the simulator is selected;</li>
      <li>the sensors, then the activity and warning badges;</li>
      <li>the <strong>Load</strong> box, when a programmable load is chosen;</li>
      <li>the <strong>Ext. gain</strong> badge;</li>
      <li>the three range items: Ranging, Attenuation and Output range.</li>
    </ul>
    <p> A red line appears under the bar
      when a database is damaged.
    </p>

    <h3>The analyzer</h3>
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th>Means</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Pill: green dot, name, <em>connected</em></td>
          <td>
            An analyzer is open and answering. The name is what the device calls itself, for example a
            QA403. Before the first status read the pill says <em>starting…</em>. Its serial number and
            firmware version are in the <strong>QA40x settings</strong> dialog.
          </td>
        </tr>
        <tr>
          <td>Pill: grey dot, <em>offline</em></td>
          <td>
            <p>
              No device found. The pill shows the name of the analyzer chosen in the picker. The app
              starts fine without a device, so this is a normal state.
            </p>
            <p>Plug a device in, then press <strong>Connect</strong>.</p>
          </td>
        </tr>
        <tr>
          <td>Pill: red dot, <em>removed</em></td>
          <td>
            The QA403 stopped responding. It was unplugged or powered off during the session. Plug it
            back in and press <strong>Connect</strong>. You do not need to restart the app.
          </td>
        </tr>
        <tr>
          <td>Connect</td>
          <td>
            Appears while no device is open. It looks for a QA40x on USB, trying the QA403 first. It
            reads <em>Connecting…</em> while it works. Selecting the QA40x with none attached is not an
            error. The session simply stays disconnected, exactly as when the app starts with nothing
            plugged in. <strong>Connect</strong> picks the device up when you attach one.
          </td>
        </tr>
        <tr>
          <td>Red error pill and <strong>Retry</strong></td>
          <td>
            A request to the app failed. The pill sits beside the analyzer and shows the message. Hover
            to read all of it. While no device is open, the pill carries a <strong>Retry</strong>
            button that does the same as Connect. Only one of the two is on screen at a time.
          </td>
        </tr>
        <tr>
          <td>Simulated</td>
          <td>
            An amber tag. No hardware is in the loop. Signals are synthesized with a known amplitude,
            distortion and noise floor.
          </td>
        </tr>
        <tr>
          <td>Uncalibrated</td>
          <td>
            An amber tag, shown on a connected sound card that has no calibration yet. Levels are then
            dBFS (decibels against digital full scale) and not volts. Ratios such as THD, IMD, crosstalk
            and the response shape stay exact.
          </td>
        </tr>
        <tr>
          <td>Acquiring</td>
          <td>A green tag. A measurement is running.</td>
        </tr>
        <tr>
          <td>Blue tag with a status text</td>
          <td>
            The generator is building its stimulus. That means reading a <code>.wav</code>
            file, resampling it, and filtering it where a filter chain is in the path. It shows a
            percentage where it has one. It goes as soon as the stimulus is ready. A long file takes
            tens of seconds the first time. It is cached afterwards.
          </td>
        </tr>
        <tr>
          <td>Analyzer</td>
          <td>
            <p>
              A dropdown that picks the analyzer: <strong>QA40x</strong> (a real QA403 or QA402 over
              USB, whichever answers), <strong>Sound card</strong>,
              <strong>Split (two devices)</strong> or <strong>Simulator</strong>. This is a live
              switch. It is not a restart. <code>--simulate</code> only picks which one the app
              <em>starts</em> on.
            </p>
            <p>
              Switching brings the current analyzer all the way down before it stands the other up. It
              joins the transfer pump, stops streaming and releases the USB handle, in that order.
              Skipping any of that is what leaves a QA403 needing a power cycle. The generator is
              silenced by the switch either way.
            </p>
            <p>
              <strong>The picker is unavailable while a measurement is running.</strong> Stop the
              measurement first.
            </p>
          </td>
        </tr>
        <tr>
          <td>Gear, beside Analyzer</td>
          <td>
            <p>That analyzer's own settings:</p>
            <ul>
              <li><strong>QA40x settings</strong> under the QA40x and under the simulator;</li>
              <li>
                <strong>Sound card settings</strong> under a sound card, for the card picker and its
                calibration;
              </li>
              <li>
                <strong>Split device settings</strong> under a split. See
                <button type="button" class="manual-link" @click="showPage('split-device')">Two devices as one analyzer</button>.
              </li>
            </ul>
            <p>
              The gear follows the analyzer that is <em>selected</em>, and not the one that is
              connected. So you can make a setting before the hardware is up. Under the QA40x, the
              sample-rate setting decides what the FFT screen offers in the first place.
            </p>
          </td>
        </tr>
        <tr>
          <td>Gen rate</td>
          <td>
            A readout such as <em>44.1 kHz</em>. It appears only on a split bench whose generating half
            is pinned to its own rate. That rate holds whatever the measurement captures at, because
            the two devices have two clocks. Change it in the split device settings. The capture rate
            belongs to the measurement screen.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Sensors</h3>
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th>Means</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Rail voltage, current, temperature</td>
          <td>
            <p>
              Three readings, each with a small glyph. A bolt marks the USB supply rail, in volts. A trace
              marks what the analyzer draws from that rail, in mA. A thermometer marks its internal
              temperature, in °C. They are the analyzer's own housekeeping sensors, read from the unit.
              Nothing here measures anything on the bench. A rail sagging well below 5&nbsp;V points at
              the cable or the port, and not at the DUT.
            </p>
            <p>
              <strong>The temperature turns amber at 45 °C or more.</strong> That is warmer than a
              QA403 normally runs on a bench, where it reads about 25 °C. The analyzer's own noise floor
              moves with it. So take a look before you believe a noise measurement. Nothing in the app
              acts on it.
            </p>
            <p>
              QuantAsylum's own software shows a fourth figure, <strong>ISO Current</strong>, as
              <code>---</code> on a QA403. The register behind it answers a fixed number and not a
              measurement on this model. So the app leaves it out and does not print it.
            </p>
          </td>
        </tr>
        <tr>
          <td>When they refresh</td>
          <td>
            <p>
              Reading them needs the control channel that the samples do not use. They refresh about
              once a second while the analyzer is idle. They are <strong>left alone for the length of an
              acquisition</strong>. During a measurement the row dims and holds the last reading.
            </p>
            <p>
              A QA403 that is offline keeps the row and shows a dash in each place. So nothing on the
              bar moves while a cable is out. An analyzer with no sensors at all shows none. The
              simulator and a sound card are examples. They show only their name.
            </p>
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Simulator controls</h3>
    <p>
      These appear only while the simulator is the selected analyzer. They stay live throughout, on
      purpose. Change the DUT while a live spectrum runs, and you see the difference at once. That is
      the clearest thing the simulator can show.
    </p>
    <div class="manual-warning">
      <p>
        <strong>Do not change a simulator control part-way through a sweep.</strong> You would get a
        result measured under two different conditions.
      </p>
    </div>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Noise</td>
          <td>
            A simulated noise floor: white, with a little 1/f rise, at −150 dBV/√Hz. It starts
            <strong>ticked</strong>. A bench with <em>no</em> noise is not a clean one but an
            impossible one. A stopband bin then comes out exactly zero, with a coherence of 1.0 and a
            meaningless phase. The complex-plane views spend their floors cleaning up after it.
          </td>
        </tr>
        <tr>
          <td>Hum</td>
          <td>
            Simulated mains hum: 50 Hz and two harmonics, each 6 dB down. It starts
            <strong>unticked</strong>. It is a fault to demonstrate, and not a property of a working
            bench.
          </td>
        </tr>
        <tr>
          <td>Harmonics</td>
          <td>
            A fixed stack of harmonics on every generator tone: H2 at −46 dBc, H3 at −60 dBc, then
            12 dB per order. That is 0.51 % THD at any level. It starts <strong>ticked</strong>.
            <strong>It is greyed out under a nonlinear amplifier model</strong>, which drops the stack
            whatever the box says. The tooltip says so.
          </td>
        </tr>
        <tr>
          <td>Crosstalk</td>
          <td>
            Each channel leaks into the other at −70 dB through the audio band. The leak rises 6 dB per
            octave above 6 kHz. That is about −59 dB at 20 kHz sampled at 192 kHz, and −53 dB at 48 kHz.
            It is a capacitive coupling. Off, the channels are perfectly separate.
          </td>
        </tr>
        <tr>
          <td>Zout</td>
          <td>
            The output impedance the simulated amplifier presents. A property of the amplifier, separate
            from the DUT model. The choices are:
            <ul>
              <li><strong>None</strong>, an ideal voltage source (the default);</li>
              <li><strong>0.03 Ω + 1.5 µH</strong>, a solid-state amplifier;</li>
              <li><strong>2 Ω + 0.3 mH</strong>, a tube amplifier.</li>
            </ul> The last two take effect only once a load
            is connected, and then on every measurement.
          </td>
        </tr>
        <tr>
          <td>Load</td>
          <td>
            What hangs on the simulated amplifier's output: <strong>Open</strong>, <strong>8 Ω</strong>
            or <strong>4 Ω</strong>. Change it between the two passes of an output-impedance run, as you
            would swap the resistor on a bench.
          </td>
        </tr>
        <tr>
          <td>In</td>
          <td>
            What is plugged into the simulated input in place of its own generator:
            <ul>
              <li><strong>None</strong>;</li>
              <li><strong>1 kHz</strong>, a −20 dBV sine;</li>
              <li><strong>Pink</strong>, pink noise at −20 dBV;</li>
              <li><strong>Tape 3150</strong>, a 3150 Hz wow and flutter test tone.</li>
            </ul> It is a stand-in for a CD
            player, so that a pass-through has something to pass. It <em>replaces</em> the generator at
            the input and does not add to it. That stops a simulated insert from feeding back into
            itself.
          </td>
        </tr>
        <tr>
          <td>DUT</td>
          <td>
            What the simulator pretends is patched between its generator and its input. The dropdown is
            never hidden. See the models below.
          </td>
        </tr>
        <tr>
          <td>⋯ button</td>
          <td>
            Shows every simulator control, including the ones hidden for the open measurement. Press it
            again to go back.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The bar shows only the controls that the open measurement can read. The rules are:
    </p>
    <ul>
      <li>
        <strong>Noise</strong> and <strong>Hum</strong> are never hidden.
      </li>
      <li>
        <strong>Harmonics</strong> shows on the screens that read harmonic content: FFT analysis, the
        THD and IMD sweeps, the oscilloscope and the monitor.
      </li>
      <li>
        <strong>Crosstalk</strong>, <strong>Zout</strong>, <strong>Load</strong> and <strong>In</strong>
        are hidden while at their no-effect value. They show on the screens that read them, and they
        show as soon as they are switched on. A hidden control that was switched on would leave a divider in the signal path. Nothing on
        screen would name it.
      </li>
      <li>
        With no measurement open, or for a kind the app does not know, every control shows.
      </li>
    </ul>

    <h4>DUT models</h4>
    <p>
      The dropdown has eight groups. Each model has a tooltip. The page
      <button type="button" class="manual-link" @click="showPage('simulator')">The simulator</button>
      gives the settings and the expected result of every measurement against each model.
    </p>
    <table>
      <thead>
        <tr>
          <th>Group</th>
          <th>Models</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Linear — response, no distortion</td>
          <td>Straight wire, Tube amp, Loudspeaker, Bandpass, Marginally stable, Oscillating, Phono stage (RIAA), DSP processor (12 ms).</td>
        </tr>
        <tr>
          <td>Filters — low-pass at 2 kHz, from first order to the four classic 5th-order alignments</td>
          <td>First order LP, Second order LP, Butterworth LP, Chebyshev LP, Bessel LP, Elliptic LP, all at 2 kHz.</td>
        </tr>
        <tr>
          <td>Distorting — for THD and IMD</td>
          <td>
            <ul>
              <li>SE triode</li>
              <li>Class AB (crossover)</li>
              <li>Solid state (clips at −3 dBV)</li>
              <li>Output transformer (saturating)</li>
              <li>Slew limited (2 kHz at 1 V)</li>
              <li>12-bit (undithered)</li>
              <li>Compressor (4:1 above −20 dBV)</li>
              <li>Sample and hold (9.6 kHz)</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Impedance fixtures — for the impedance screen</td>
          <td>Fixture: 8 Ω, Fixture: 6 Ω + 1 mH, Fixture: 47 µF, Fixture: loudspeaker, Fixture: short (leads), Fixture: open.</td>
        </tr>
        <tr>
          <td>Stereo — both channels at once</td>
          <td>Stereo pot (turns itself).</td>
        </tr>
        <tr>
          <td>Over time — for the monitor</td>
          <td>Warming amplifier (τ 60 s).</td>
        </tr>
        <tr>
          <td>Balanced input — for CMRR</td>
          <td>Balanced input, common mode.</td>
        </tr>
      </tbody>
    </table>
    <p>The models in the first and third group, in detail:</p>
    <ul>
      <li>
        <strong>Straight wire</strong> is the default. It has no frequency response and no memory.
        That is fine for a spectrum. It shows nothing at all on the measurements whose whole subject is
        what a device does over <em>time</em>. The impulse response is a single spike. The gated
        magnitude is a straight line. Both decay surfaces are empty.
      </li>
      <li>
        <strong>Tube amp</strong> is a push-pull valve amplifier with an output transformer. It is
        flat through the audio band and rolled off at both ends. The transformer's own resonance sits
        about 4 dB up at 38 kHz. That is above 24 kHz. So it appears in its true place only with the
        frequency span set to 96 kHz. That is the argument for measuring an amplifier at 192 kHz, in
        one picture.
      </li>
      <li>
        <strong>Loudspeaker</strong> is a two-way speaker in a room. It has four features. One is a sealed-box roll-off. One is a cabinet panel resonance at 230 Hz that rings for a long time. One is a cone
        breakup peak at 4.2 kHz. The last is a wall reflection 3 ms behind the direct sound. Use it to demonstrate the impulse-response
        screen. The display gate removes the reflection. The decay surfaces show the two resonances.
      </li>
      <li>
        <strong>Bandpass</strong> is a single second-order bandpass at 1 kHz with a Q of 20. It is 50
        Hz wide, has unity gain at the centre, and has nothing else in the path. It is the one model
        whose decay you can work out on paper. A second-order resonance loses 27.29 / Q dB per period of
        its own centre frequency. Here that is 1.36 dB. Point a burst decay at it, and that is the
        slope it must draw. Measured through the app, it reads 1.369. Use it to check the analysis. Do
        not use it to demonstrate a device.
      </li>
      <li>
        <strong>Marginally stable</strong> is an amplifier that has almost run out of phase margin. It
        is flat, with a single Q-500 resonance at 1 kHz that rings for about a third of a second.
        Nothing about it is unstable. But a thirty-period burst decay falls barely 1.6 dB, so the ridge
        refuses to die. On a magnitude plot it is a peak like any other. That is the whole argument for
        having decay charts.
      </li>
      <li>
        <strong>Oscillating</strong> has gone the rest of the way. Its poles sit outside the unit
        circle, and it sings on its own. It clips against a ±0.5 V rail at about 1010 Hz. It takes a
        second or so to wind up from rest, as a real oscillator does. It is the only model whose
        output is <em>not</em> a response to its input. Sweep deconvolution smears a free-running tone
        across the whole record. Coherence collapses. The output-level probe chases a signal that the
        generator is not producing. Expect every measurement to be wrong. That is the demonstration.
      </li>
      <li>
        <strong>Phono stage (RIAA)</strong> is a phono preamplifier. It has the RIAA playback curve:
        0 dB at 1 kHz, +19.3 dB at 20 Hz and −19.6 dB at 20 kHz. It is the one DUT that is
        <em>not</em> unity across the band. The curve is only recognisable referenced to 1 kHz. A loud
        tone at the bottom of the band comes back nearly ten times larger than it went in. It can
        meet the input range's clip. The frequency-response and stepped-sine screens range for it. The
        spectrum screen does not. Use it for the two Bode screens.
      </li>
      <li>
        <strong>DSP processor (12 ms)</strong> is a digital processor. It has a fourth-order low-pass
        at 20 kHz and 12 ms of latency, which is 576 samples at 48 kHz. It is the only model with a
        real delay. Every other model answers within a sample. So the frequency-response screen's
        <em>removed N sample delay</em> readout was never more than the chirp's arbitrary rotation.
        The impulse response's peak was always at zero. This model puts the impulse 12 ms in.
      </li>
      <li>
        The <strong>filters</strong> are low-pass models at one corner, 2 kHz. The first and second
        order models have an exact answer for a pole-zero fit. The four fifth-order models are the
        classic alignments to compare with each other.
      </li>
    </ul>
    <p>
      The <strong>distorting</strong> models are the <strong>nonlinear amplifiers</strong>. They exist for the two THD sweeps. Every linear model reads
      0.000 % THD. With the status bar's <strong>Harmonics</strong> box ticked, you instead get the
      fixed harmonic stack on the <em>generator</em>. That stack is the same −46 dBc second harmonic at
      1 mV and at 1 V, on both channels. Under it, a THD-vs-amplitude sweep is a flat line whatever
      the DUT.
    </p>
    <p>
      Select any nonlinear model, and the stack switches off whatever the box says. The left channel
      then carries only what the model does to the signal. The right channel is the clean generator
      tap that a real bench has. The box's setting comes back into force when you select a linear model
      again. A nonlinear model also gives the chirp's <em>gate the sweep's harmonic packets</em> option
      something to remove. No linear model can.
    </p>
    <ul>
      <li>
        <strong>SE triode</strong> is a single-ended triode stage. It has a soft, asymmetric transfer
        curve. Its second harmonic climbs exactly 1 dB per dB of drive, and it reads 0.5 % at 1 V peak.
        On a THD-vs-amplitude sweep from 1 mV to 1 V that is a straight line. That is the
        single-ended signature. The answer is on paper: H2 = k2·A/2 and H3 = k3·A²/4, with k2 = 0.01,
        k3 = 0.002 and A the peak drive.
      </li>
      <li>
        <strong>Class AB (crossover)</strong> is an output stage biased a little cold. It has a
        20 mV-wide gain notch at zero, which every half-cycle passes through twice. Its distortion gets
        <em>worse</em> as the level falls. The notch has a fixed width, so a smaller signal spends more
        of its cycle inside it. The distortion peaks at a few percent near −33 dBV. Below that, the whole
        signal fits inside the notch. The stage is then merely linear at reduced gain, and THD falls
        again. The amplitude sweep draws a hump. It has odd harmonics only, and unity gain at any
        ordinary level.
      </li>
      <li>
        <strong>Solid state (clips at −3 dBV)</strong> is nearly distortionless. A cubic term sits at
        about −100 dBc at 1 V. Then it meets a ±1 V supply rail and clips with a short knee. That is the
        classic THD-versus-power plot: a flat floor and then a wall. The knee sits so that the default
        1 mV–1 V amplitude sweep reaches it exactly at its top.
      </li>
      <li>
        <strong>Output transformer (saturating)</strong> has a flat response and a core that saturates.
        The flux, which is the signal integrated below 30 Hz, is limited. So third-harmonic distortion
        rises 18 dB per octave towards the bottom of the band. It is about 3 % at 20 Hz for 1 V peak,
        and gone by 200 Hz. Use it for a THD-vs-<em>frequency</em> sweep. Every transformer-coupled
        amplifier draws this curve in real life.
      </li>
      <li>
        Four more draw a shape of THD curve that the other models cannot:
        <strong>Slew limited (2 kHz at 1 V)</strong>, <strong>12-bit (undithered)</strong>,
        <strong>Compressor (4:1 above −20 dBV)</strong> and <strong>Sample and hold (9.6 kHz)</strong>. Their tooltips and
        <button type="button" class="manual-link" @click="showPage('simulator')">the simulator page</button>
        give the figures.
      </li>
    </ul>
    <p>
      The DUT is on the <strong>left input only</strong>, as you would wire a bench. Left measures the
      device, and right taps the generator as a reference. That keeps the impulse response's
      <em>right input channel</em> reference mode meaningful in simulation. Two groups differ. The
      stereo model sits on both inputs. The <strong>Impedance fixtures</strong> group is described on
      the impedance screen's own page. Every model except the phono stage is unity gain in its
      passband. Switching one on changes the shape of what comes back, and not its level.
    </p>

    <h3>Warning badges</h3>
    <p>
      These appear only when the fault happens. Treat each red badge as a statement that the numbers on
      screen are wrong. Re-run the measurement.
    </p>
    <table>
      <thead>
        <tr>
          <th>Badge</th>
          <th>Means</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>n dropped (red)</td>
          <td>
            <p>
              USB transfers that this PC did not collect in time. Neither this nor the next badge is a
              fault in the analyzer. There are two causes:
            </p>
            <ul>
              <li>
                Other load competes for the CPU. Examples are a build, a test run, other applications
                and several open views of this app. Re-run with the machine otherwise idle.
              </li>
              <li>
                The generator stimulus is too heavy to build in real time. An example is a multitone
                with many hundreds of tones. Re-run with fewer tones.
              </li>
            </ul>
            <p>The log says which cause it was.</p>
          </td>
        </tr>
        <tr>
          <td>n blocks dropped (red)</td>
          <td>
            Blocks of samples that the analyzer delivered and that this PC then could not analyse in
            time. The usual cause is other load on the PC.
          </td>
        </tr>
        <tr>
          <td>What both do to a measurement</td>
          <td>
            <div class="manual-warning">
              <p>
                <strong>Each dropped chunk or block is a hole in the sample stream. It splices the
                record being analysed. It smears tones into skirts and lifts the broadband floor. The
                noise floor, THD+N and SNR are the readings it ruins first. Treat any non-zero count as
                "the numbers on screen are wrong". Re-run the measurement with the machine otherwise
                idle.</strong>
              </p>
            </div>
            <p>
              The log records both counts at the end of every acquisition. It gives seconds of audio
              lost as well as blocks.
            </p>
          </td>
        </tr>
        <tr>
          <td>generator clipped (red)</td>
          <td>
            <p>
              At some point during this run the generator asked for more than the output range could
              deliver. Part of what reached the DUT was clipped. A clipped stimulus carries distortion
              of its own. On the distortion screens, that is the very quantity being plotted.
            </p>
            <p>
              Lower the generator level. Or bypass a filter chain that raises the peak. Or widen the
              output range if you have pinned it. The output range readout itself turns red while a
              clipping stimulus is actually playing.
            </p>
            <p>
              <strong>How long the badge stays depends on what is on screen.</strong> On a live FFT
              display it goes as soon as the stimulus stops clipping. Changing the generator flushes
              the analysis window, so within a record nothing being drawn came from before the change.
              After a <strong>sweep</strong>, or a run you have stopped, it stays until the next run
              starts. A sweep sets a level per point. The loud points can overrun the DAC and be gone
              again long before the curve is finished. The curve on screen is still the one they were
              measured into.
            </p>
          </td>
        </tr>
        <tr>
          <td>input over range (red)</td>
          <td>
            The capture on screen reached the input range's full scale. The analyzer's input may have
            clipped it. A clipped input has distortion of its own, and every harmonic figure would then
            include it. Widen the input range, or set <strong>Ranging</strong> back to Auto, or lower
            the level that reaches the analyzer. A saved result keeps the mark. It matters most under
            Manual ranging and on a sound card, neither of which steps up by itself.
          </td>
        </tr>
        <tr>
          <td>n display dropped (amber)</td>
          <td>
            <p>
              Stream frames dropped on the way to the browser, because a client fell behind. If they
              differ, the badge reads <em>n display / m total dropped</em>.
            </p>
            <p>
              <strong>This one does not make the measurement wrong.</strong> The samples all arrived,
              and anything saved from the run is sound. A tick that loses one of its frames can draw
              torn. That is what the oscilloscope's flicker looks like. It can also leave a chart a
              tick behind the meters.
            </p>
          </td>
        </tr>
        <tr>
          <td>Database damaged</td>
          <td>
            <p>
              A database file failed its integrity check. It was either the project file when it was
              opened, or the configuration database at startup. The app keeps running. The red line
              reads <em>Database damaged:</em> followed by the message. The line underneath says which
              file it is and what is in it.
            </p>
            <p>
              <strong>The configuration database</strong> is <code>tonebench-config.db</code> in the
              app's data folder (see above). It holds your settings, the recent-projects list, and the
              loopback and impedance-fixture calibrations. Your projects are separate files and are not
              affected. The line carries a <strong>Repair</strong> button. Repair does four things:
            </p>
            <ol>
              <li>It copies everything that still reads into a fresh file.</li>
              <li>It keeps the damaged file beside it as <code>corrupt-&lt;date&gt;-tonebench-config.db</code>.</li>
              <li>It checks the result.</li>
              <li>
                It reports how many rows it recovered and how many could not be read. That report stays
                on screen after the red line goes.
              </li>
            </ol>
            <p>
              Nothing is deleted. Then <strong>restart Tonebench</strong>. The settings in use were
              loaded from the damaged file when the app started.
            </p>
            <p>
              <strong>A project file</strong> holds measurements. It has no repair here. Every result
              outside the damaged pages still opens, and new saves usually still work. But a result
              whose data sits on a damaged page does not open.
            </p>
            <div class="manual-warning">
              <p>
                <strong>With a damaged project file, close the project and do not carry on. Keep a
                copy of the file before anything else.</strong>
              </p>
            </div>
            <p>
              You can rebuild it by hand with the same procedure. Copy every readable row into a fresh
              database. Only the damaged rows are lost.
            </p>
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Pass-through badges</h3>
    <p>
      These show while the DAC plays what the input captured, through a filter chain. For the feature
      itself, see
      <button type="button" class="manual-link" @click="showPage('passthrough')">Pass-through</button>.
    </p>
    <table>
      <thead>
        <tr>
          <th>Badge</th>
          <th>Means</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>pass-through n ms (blue)</td>
          <td>
            A pass-through is attached. The figure is its delay. The badge is not a fault. It tells you
            that every level on screen is the source's and not this analyzer's. It also tells you that
            input auto-ranging is held while the pass-through plays. A range step would drain and
            re-prime the DAC queue. The tooltip names the queue in use. If the DAC has clipped, it adds
            the count of clipped samples. Then widen the output range or lower the pass-through gain.
          </td>
        </tr>
        <tr>
          <td>n frames late (red)</td>
          <td>
            The DAC asked for audio that this PC had not supplied yet, and got silence. That is a gap
            in the music, and not a buzz. The usual cause is other load on the CPU. Turn the
            low-latency option off, or re-run with the machine otherwise idle.
          </td>
        </tr>
        <tr>
          <td>n frames dropped (amber)</td>
          <td>
            The pass-through's buffer filled, and frames were thrown away. On an analyzer with one
            clock, that means a stall longer than the buffer. On a split bench with two cards, it means
            their clocks are drifting apart. Nothing in this path corrects that. <strong>The audio will
            keep breaking up.</strong>
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Load</h3>
    <p>
      The <strong>Load</strong> box is the programmable load. It is the only item on this bar that is not
      about the analyzer. It sits at the right-hand end.
      <strong>It is not there at all</strong> unless you have chosen a load in
      Configuration ▸ Acquisition. The box is itself a button. Click it to open the controls.
    </p>
    <table>
      <thead>
        <tr>
          <th>Segment</th>
          <th>Shows</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>Model</td><td>The load's model name.</td></tr>
        <tr><td>Impedance</td><td>The engaged load, <em>Open</em> for none, or <em>?</em> if not yet read back.</td></tr>
        <tr><td>DUT on / DUT off / DUT ?</td><td>The DUT supply, with a green dot when it is on.</td></tr>
        <tr><td>Temperatures</td><td>Both heatsink temperatures in °C, left and right.</td></tr>
        <tr><td>Current</td><td>The DUT current in A, to two decimals.</td></tr>
      </tbody>
    </table>
    <p>
      A load that is not connected shows <em>not available</em> after the model. The border says how
      things stand:
    </p>
    <ul>
      <li><strong>Grey:</strong> nothing engaged.</li>
      <li><strong>Green:</strong> a load across the amplifier.</li>
      <li><strong>Amber:</strong> a hot heatsink, or firmware behind what the vendor's own application expects.</li>
      <li>
        <strong>Red:</strong> not connected, or an over-current has latched. <strong>No command can
        clear a latched over-current. Only unplugging the load's USB cable can.</strong>
      </li>
    </ul>
    <p>
      Full details are in
      <button type="button" class="manual-link" @click="showPage('programmable-load')">The programmable load</button>.
    </p>

    <h3>Ext. gain, ranges and the output connection</h3>
    <ManualShot
      shot="ui-ext-gain-popover"
      :width="1030"
      :height="340"
      alt="The external gain popover opened from the status bar: preset chips 1:1, 10:1 and 100:1, boxes for the left and right gain, and a unit selector."
      caption="The Ext. gain popover. A 10:1 divider is −20 dB."
    />
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th>Means</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Ext. gain</td>
          <td>
            <p>
              The gain of whatever sits between the DUT and each input, such as a divider probe. It is
              always on the bar, on every analyzer. The badge reads <em>L … · R …</em>, with a pencil.
              It is grey at 0, which means nothing is declared and every level is as measured. It is
              <strong>amber, with a dot</strong>, when a gain is declared.
            </p>
            <p>
              Click the badge to open the <strong>External gain</strong> popover. Every level shown is
              then the DUT's, with this gain undone. A 10:1 divider is −20 dB, or ×0.1.
            </p>
            <ul>
              <li>
                <strong>Probe</strong> chips <strong>1:1</strong>, <strong>10:1</strong> and
                <strong>100:1</strong> write the preset to both inputs. The chip in force is lit.
              </li>
              <li><strong>Left</strong> and <strong>Right</strong> boxes set each input on its own.</li>
              <li><strong>Unit</strong> reads the two boxes in <strong>dB</strong> or <strong>×</strong>. The stored value is dB either way.</li>
              <li>A footer says which bench stores the figure: <em>QA40x</em> or <em>Sound card</em>. Each bench keeps its own figure.</li>
            </ul>
            <p>The boxes are disabled while a measurement runs. The popover then says <em>Not while a measurement is running.</em></p>
            <div class="manual-warning">
              <p>
                <strong>A divider that the bench forgets about makes every level read wrong by its
                whole size.</strong> That is why the badge turns amber.
              </p>
            </div>
          </td>
        </tr>
        <tr>
          <td>Ranging</td>
          <td>
            <p>
              Who picks the two analog ranges. It is a dropdown with two choices. A bench with a sound card in it shows no
              Ranging, Attenuation or Output range. A card has one fixed full scale on each side.
            </p>
            <ul>
              <li>
                <strong>Auto</strong> is the default, and what a measurement wants. The input range
                tracks the signal. The output range follows the generator amplitude.
              </li>
              <li>
                <strong>Manual</strong> pins both ranges to what the two dropdowns beside it say.
                Nothing moves them. Not Run, not a stimulus change, not the device's own ranger.
              </li>
            </ul>
            <p>
              The two ranges share one mode. They are the two ends of the same analog path, and the
              reasons to pin either are the same reason.
            </p>
            <div class="manual-warning">
              <p>
                <strong>A measurement run is refused while Ranging is Manual.</strong> Every sweep needs
                to choose its own ranges.
              </p>
            </div>
            <p>
              The setting is not saved. Every launch starts on Auto. An app that came up pinned would
              silently clip or under-range the first thing plugged into it. The dropdown is disabled
              while a measurement is running.
            </p>
          </td>
        </tr>
        <tr>
          <td>Attenuation</td>
          <td>
            <p>
              The input range in use. It is a readout, with an <strong>auto</strong> chip, under Auto.
              It is a dropdown under Manual. It sets both the clipping point and the input-referred
              noise floor.
            </p>
            <p>
              A range that the signal sits closer to full scale on also distorts more. Here is a measurement on a
              QA403 in loopback, with an 8.6 dBV tone. H3 reads −122 dBc on the 12 dBV range. It reads
              −127 dBc on the 18 dBV one. The noise floor goes 1.7 dB the other way, at −144.3
              against −142.6 dBV/√Hz.
            </p>
            <p>
              Auto keeps 5 dB of headroom. For that tone it chooses 18 dBV. QuantAsylum's own software
              keeps about 3 dB and chooses 12 dBV. Neither is wrong, but they do not read the same. So
              <strong>pin the range when you compare this app against another analyzer</strong>, or
              against your own earlier measurement.
            </p>
            <p>
              The clip backstop that can override a chosen range sits 2 dB above that headroom. So a
              steady signal that Auto has parked is never sitting on the boundary. An Attenuation
              readout that steps up during a measurement means the signal genuinely got louder.
            </p>
          </td>
        </tr>
        <tr>
          <td>Output range</td>
          <td>
            <p>
              The output attenuator in use. Again it is a readout under Auto and a dropdown under
              Manual. It is an analog attenuator, and its setting sets the DAC's noise floor. So Auto
              picks the lowest range with enough headroom, and does not park on the widest.
            </p>
            <p>
              That is also why the measured noise floor can step. It happens when you change the generator
              level across one of its boundaries. The attenuator is changing. It is not the DSP.
            </p>
            <div class="manual-warning">
              <p>
                <strong>Pinned, a level that the range cannot carry turns the readout red and adds the
                word clipping.</strong> The DAC is asked for more than full scale, so what reaches the
                DUT is a clipped tone. Nothing else on screen says so. The generator panel still reads
                the level you asked for.
              </p>
            </div>
          </td>
        </tr>
        <tr>
          <td>unbal / bal</td>
          <td>
            <p>
              The chip at the end of the Output range box. It says how the DUT is cabled to the
              generator. Click it to open the <strong>Output connection</strong> popover. It offers
              <strong>Unbalanced</strong> and <strong>Balanced</strong>.
            </p>
            <ul>
              <li>
                <strong>Unbalanced</strong>, the default: the DUT is driven from OUT+. Every generator
                level is the voltage on OUT+.
              </li>
              <li>
                <strong>Balanced:</strong> the DUT is driven from both OUT+ and OUT−. The − connector
                carries the same signal inverted. So the DUT sees twice the voltage, which is 6.02 dB
                more.
              </li>
            </ul>
            <p>
              With Balanced set, every level you type is the voltage between the two legs. The analyzer
              plays half of it on each. So the level box, the Gain tile and every sweep's level axis
              stay true to what the DUT receives. The ceiling rises from +18 to +24 dBV.
            </p>
            <p>
              It is one switch for both channels. It is remembered across restarts and saved with each
              result.
            </p>
            <p>
              <strong>The change is refused while the generator is playing</strong>, because it would
              step the DUT's drive by 6 dB. It is also refused while a measurement runs. The popover
              says which. A sound card has no − outputs and shows no chip.
            </p>
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Keyboard and window</h2>
    <ul>
      <li><strong>Escape</strong> closes any dialog, including this manual.</li>
      <li>
        The app is an ordinary browser tab. You can reload it, bookmark it, and zoom it with the
        browser's own controls. Closing the tab does not stop the server or the device.
      </li>
      <li>
        Closing the console window that you started the app from does shut everything down cleanly.
        <strong>Wait for it. Do not kill the process</strong>, because that is what leaves a QA403
        needing a power cycle.
      </li>
    </ul>
  </div>
</template>
