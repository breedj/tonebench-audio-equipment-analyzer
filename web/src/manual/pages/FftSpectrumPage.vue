<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'

const { showPage } = useManual()

// The whole chain, left to right, in the words a beginner would use.
const overview = `flowchart TD
  G["Generator plays a stimulus"] --> D["DUT"]
  D --> I["Analyzer inputs, left and right"]
  I --> R["Capture one record<br/>Apply the window<br/>Run the FFT<br/>Average the records"]
  R --> S["Spectrum on the chart"]
  R --> M["Readings: level, THD, THD+N, SNR, noise"]`

// The Set level button. The two refusals are the ones the text below names.
const setLevel = `flowchart TD
  A["Press Set level"] --> B["Play the staged stimulus"]
  B --> C["Read what the DUT puts out"]
  C --> D{"Within half a decibel of the target?"}
  D -->|Yes| H["Report the level it settled on and what the DUT read"]
  D -->|No| E{"Generator already at its ceiling?"}
  E -->|No| F["Shift every level box"]
  F --> B
  E -->|Yes| G["Stop. Say what was reached against what was asked for"]`

// What to do when a harmonic's frequency turns amber.
const displaced = `flowchart TD
  A["A harmonic's frequency turns amber with a star"] --> B["Open the Other peaks tab"]
  B --> C{"Are the extra lines evenly spaced at a rate of their own?"}
  C -->|Yes| D["Interference, not the DUT. Do not trust those distortion rows"]
  C -->|No| E{"Do the marks grow with the order?"}
  E -->|Yes| F["The fundamental is not coherent with the record. Check that Snap to bin is on"]
  E -->|No| G["One mark alone: usually a neighbouring spur"]`

// The path a sample takes inside the app, with the weighting branch the Advanced section explains.
const pipeline = `flowchart TD
  A["Samples, in volts<br/>Undo the external gain<br/>Analysis filters, if any"] --> B["Window, FFT and averager"]
  B --> F["Unweighted power spectrum"]
  B --> G["Weighted copy"]
  F --> H["Fundamental, harmonics, THD, IMD"]
  G --> I["THD+N, SNR, noise density, band RMS"]
  G --> J["Trace on the chart"]`
</script>

<template>
  <div>
    <h1>FFT analysis</h1>

    <p>
      This screen turns one capture into a <strong>spectrum</strong>. A spectrum shows how much signal sits
      at each frequency. Use it to answer one question: what is actually in this signal?
    </p>
    <p>It shows you:</p>
    <ul>
      <li>the fundamental (the tone you play) and its harmonics (its whole-number multiples);</li>
      <li>mains hum;</li>
      <li>intermodulation products (the extra tones that appear when two tones mix in the DUT);</li>
      <li>the broadband noise floor (the faint hiss across the whole band);</li>
      <li>the summary numbers worked out from all of that: THD, THD+N, SNR, RMS level and output power.</li>
    </ul>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">
        a line-level DUT
      </button>
      ·
      <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
        a power amplifier
      </button>
      ·
      <button type="button" class="manual-link" @click="showPage('wiring-loopback')">
        loopback
      </button>
    </p>
    <p>
      Reach for this screen first when something is wrong and you do not yet know what. The three sweep
      screens each reduce a whole capture to one number per point. This screen shows the capture itself.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. It is the gear you are measuring.</td></tr>
        <tr><td>Stimulus</td><td>The signal the generator plays into the DUT.</td></tr>
        <tr>
          <td>FFT</td>
          <td>
            Fast Fourier Transform. A calculation that splits a recording into the frequencies it contains.
          </td>
        </tr>
        <tr><td>Record</td><td>One captured stretch of signal that is turned into one spectrum.</td></tr>
        <tr>
          <td>Bin</td>
          <td>One narrow slot of the spectrum. Its width is the sample rate divided by the FFT size.</td>
        </tr>
        <tr>
          <td>Window</td>
          <td>A taper that fades each record in and out before the FFT. It keeps the spectrum tidy.</td>
        </tr>
        <tr>
          <td>Coherent</td>
          <td>A tone is coherent when a whole number of its cycles fits exactly in the record.</td>
        </tr>
        <tr>
          <td>Fundamental, harmonic</td>
          <td>
            The fundamental is the main tone. A harmonic is a tone at 2, 3, 4 … times its frequency.
          </td>
        </tr>
        <tr>
          <td>THD, THD+N, SNR</td>
          <td>
            THD is total harmonic distortion: the harmonics added together, against the fundamental. THD+N
            adds the noise. SNR is the signal-to-noise ratio.
          </td>
        </tr>
        <tr>
          <td>Noise floor</td>
          <td>The faint hiss every circuit makes, the analyzer included.</td>
        </tr>
        <tr>
          <td>Averaging</td>
          <td>Combining several records. It smooths the noise on the chart.</td>
        </tr>
        <tr>
          <td>dBV, dBc</td>
          <td>
            dBV is a level in decibels against 1 volt rms. Rms (root mean square) is the steady voltage that carries the same power. dBc is a level in decibels against the fundamental.
          </td>
        </tr>
        <tr>
          <td>Nyquist</td>
          <td>Half the sample rate. It is the highest frequency the analyzer can capture.</td>
        </tr>
        <tr>
          <td>AC-coupled</td>
          <td>The input blocks steady (DC) voltage. It passes only changing voltage.</td>
        </tr>
        <tr>
          <td>Crest factor</td>
          <td>How far the peaks of a signal rise above its rms level.</td>
        </tr>
      </tbody>
    </table>

    <h2>How it works, in one picture</h2>
    <ManualDiagram
      :chart="overview"
      label="The generator plays a stimulus into the DUT. The analyzer inputs capture one record. The record is windowed, transformed by the FFT and averaged. The result is the spectrum on the chart and the readings."
      caption="From the generator to the numbers on screen."
    />

    <h2>Quick start</h2>
    <ol>
      <li>Wire the DUT. Use the wiring links at the top of this page.</li>
      <li>
        Open <strong>Generator</strong> in the icon rail. Choose a <strong>Stimulus</strong>, such as
        <strong>Sine tones</strong>. Set its frequency and level.
      </li>
      <li>Leave <strong>Snap to bin</strong> on for distortion work.</li>
      <li>
        Open <strong>FFT</strong>. Set the <strong>Sample rate</strong>, <strong>FFT size</strong>,
        <strong>Window</strong> and <strong>Averaging</strong>.
      </li>
      <li>
        Press <strong>Run</strong> to measure continuously. Press <strong>Single</strong> to take one settled
        spectrum.
      </li>
      <li>Read the spectrum, the readout chips and the tables in the results drawer.</li>
      <li>Press <strong>Stop</strong>. This silences both generator channels.</li>
      <li>To keep the result, press <strong>Save measurement result</strong> while stopped.</li>
    </ol>

    <h2>What it measures</h2>
    <p>
      The analyzer plays a stimulus of your choosing. It captures both inputs continuously. It transforms one
      record at a time.
    </p>
    <ul>
      <li><strong>Distortion figures</strong> are referred to the fundamental you asked the generator for.</li>
      <li>
        <strong>Noise-based figures</strong> are THD+N, SNR, the noise floor, the band RMS and the noise
        density. The analyzer adds them up over the <strong>Bandwidth</strong> that you choose.
      </li>
      <li>
        You choose the Bandwidth behind the <strong>+</strong> on the chart's toolbar. The Bandwidth also keeps
        DC out of the sum.
      </li>
      <li>
        You can also pass the noise through a <strong>Weighting</strong> curve: A, C, ITU-R 468, CCIR/ARM, RIAA
        or your own table.
      </li>
    </ul>
    <p>
      A weighting changes what "noise" means, and nothing else. The fundamental, the harmonics, THD, gain and
      peak are always measured flat. THD+N and SNR keep the unweighted fundamental as their reference.
    </p>
    <ul>
      <li>Levels are in <strong>dBV</strong> throughout. 0 dBV is 1 V rms.</li>
      <li>
        Watts appear wherever you have entered a load. They are worked out from the measured voltage and that
        load.
      </li>
      <li>
        With an <strong>Ext. gain</strong> declared on the status bar, every level is the DUT's output. That is
        what reached the analyzer through the divider, corrected by that gain. The badge turns amber to say so.
      </li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>The app does not know what your amplifier is really driving. A wrong load figure makes every
        power reading wrong.</strong>
      </p>
    </div>

    <h2>The panel rail</h2>
    <p>
      This screen keeps its settings on a narrow <strong>rail</strong> left of the chart. It does not use two
      columns beside the chart. The chart therefore has the window's full width. The rail has two groups.
    </p>
    <ul>
      <li>
        <strong>Setup</strong> decides what is measured: <strong>Generator</strong>, <strong>FFT</strong>,
        <strong>Weighting</strong> and <strong>Filters</strong>.
      </li>
      <li>
        <strong>View</strong> decides only what is drawn: <strong>Level</strong>, <strong>Freq.</strong> and
        <strong>Display</strong>.
      </li>
    </ul>
    <p>
      Annotations, Notes and History are in the results drawer under the chart. See <em>The results
      drawer</em> below.
    </p>
    <table>
      <tbody>
        <tr>
          <td>Press an item</td>
          <td>
            <p>It opens its panel as a <em>fly-out</em> over the left of the chart. The chart does not move or resize.</p>
            <ul>
              <li>
                To close the fly-out, press the item again, press <strong>Esc</strong> or use its <strong>×</strong>. You can also click anywhere outside the panel.
              </li>
              <li>Opening another item swaps the fly-out.</li>
              <li>A dialog opened from the panel, such as the stimulus picker, leaves the panel open.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Pin</td>
          <td>
            <ul>
              <li>
                The pin in a panel's header docks the panel in a column beside the rail. The chart narrows to
                make room.
              </li>
              <li>
                You can pin several panels. They stack in the order you pinned them. Drag one by its grip to
                reorder them.
              </li>
              <li>Each pinned panel collapses with its chevron, like any other.</li>
              <li>Unpinning turns the panel back into the fly-out.</li>
              <li>Pressing the item of a pinned panel scrolls to it.</li>
              <li>
                The app remembers which panels are pinned, and in what order, for every FFT measurement on this
                machine.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Right side and windows</td>
          <td>
            <ul>
              <li>
                A pinned panel's <strong>⇄</strong> button moves it to a second column on the right of the
                chart, and back. Dragging it by its grip onto a panel in the other column does the same.
              </li>
              <li>
                Generator, FFT, Weighting, Level, Freq. and Display also have a <strong>window</strong> button.
                It puts the panel in a browser window of its own, for a second monitor. In that window, the same
                button brings the panel back.
              </li>
              <li>It is the same panel either way. What you change there is changed here.</li>
              <li>Closing the window puts the panel back in the left column.</li>
              <li>A reload closes the window. The chart column then offers <strong>Reopen</strong>.</li>
              <li>The side and the window are remembered with the pins.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Alt+1 … Alt+9</td>
          <td>
            They open the rail's items in order, top to bottom. That is the same as pressing them. The key held
            with the digit is <strong>Alt</strong>. If Configuration ▸ General ▸
            <strong>Panel shortcuts</strong> says <strong>Ctrl</strong>, use Ctrl instead. The rail's foot and
            each button's tooltip show whichever is in force.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A closed or floating panel keeps everything typed into it. Closing a fly-out hides it. It throws nothing
      away.
    </p>
    <p>
      The View group's panels have shortcuts on the chart itself. <strong>Set axis</strong> and
      <strong>View</strong> are on its toolbar. The trace switches are on its legend row. See <em>The chart
      card</em> below. They change the same settings as the panels. It does not matter which you use.
    </p>

    <h2>Running it</h2>
    <p>
      <strong>Run</strong>, <strong>Single</strong> and <strong>Stop</strong> are in the bar above the chart.
      They sit right after the measurement's name and before Save.
    </p>
    <table>
      <tbody>
        <tr>
          <td>Run</td>
          <td>
            Starts the generator and measures continuously. It updates about twenty times a second until you
            press Stop.
          </td>
        </tr>
        <tr>
          <td>Single</td>
          <td>
            <ul>
              <li>
                Captures one settled spectrum and stops by itself. It takes the configured number of averages. If
                averaging is off, or the count is 1, it takes one record.
              </li>
              <li>This is what you want before saving a result.</li>
              <li>It measures exactly what RUN measures, capture delay included.</li>
              <li>
                Each average after the first waits for half a record of new signal. Eight averages therefore take
                four and a half records. They do not take eight records' worth of nearly the same samples.
              </li>
              <li>
                At 65536 points that is about 1.9 s at 192 kHz and 6.5 s at 48 kHz, capture delay included.
              </li>
              <li>
                The FFT settings panel shows that figure as <strong>SINGLE ≈ …</strong> before you press the
                button. The status strip counts down while it runs.
              </li>
              <li>RUN is not paced that way. It redraws as fast as the display allows.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Stop</td>
          <td>Ends acquisition and silences both generator channels.</td>
        </tr>
      </tbody>
    </table>
    <p>
      Edits made while a measurement is running are applied live. You can walk the generator level up and watch
      the harmonics grow, without stopping.
    </p>

    <h2>Generator panel</h2>
    <p>
      Left and right play the <em>same</em> stimulus. The two buttons at the top, <strong>L</strong> and
      <strong>R</strong>, only decide which outputs are driven.
    </p>
    <ul>
      <li>
        The <strong>Load</strong>, in ohms, is what the power figures divide by. The app saves it with the
        measurement. Two measurements of the same amplifier, one into 4 Ω and one into 8 Ω, each keep their own.
      </li>
      <li>
        Every other screen shares this field while it is on screen. A sweep that you open next shows whatever
        the last measurement set. It then shows its own once it is selected.
      </li>
      <li>
        The DUT's own gain is not set here. It lives under the <strong>Units</strong> dropdown in the display
        panel. See <em>Display panel</em> below.
      </li>
    </ul>
    <p>
      Some sample rates can be captured but not played. On a QA403, 384 kHz is one of them, if you have enabled
      it in Configuration ▸ Acquisition. At such a rate the whole Generator panel steps aside and says so.
    </p>
    <ul>
      <li>Nothing is lost. The stimulus you set up is still there.</li>
      <li>It comes back the moment you choose a lower rate.</li>
      <li>Both outputs stay silent meanwhile. That is what that rate is for.</li>
    </ul>

    <h3>Level mode and Set level</h3>
    <p><strong>Level mode</strong> is how the generator level is arrived at.</p>
    <ul>
      <li>On <strong>Generator voltage</strong>, you type the level yourself. This is what the screen has always done.</li>
      <li>
        <strong>DUT output voltage</strong> and <strong>DUT output power</strong> name what you want <em>out of
        the DUT</em> instead. The <strong>Set level</strong> button beside them works out the generator level
        that gets there.
      </li>
    </ul>
    <p>
      <strong>Set level</strong> plays your stimulus and reads what comes back. It corrects the level and repeats
      until it lands within half a decibel.
    </p>

    <ManualDiagram
      :chart="setLevel"
      label="Flowchart of the Set level button: play the stimulus, read the DUT output, and stop if it is within half a decibel. If not, either shift every level box and play again, or, when the generator is already at its ceiling, stop and report."
      caption="What the Set level button does."
    />

    <h4>Why it is a button</h4>
    <ul>
      <li>
        On the sweep screens, an output-referred level is solved inside the run. A sweep owns the generator from
        start to finish.
      </li>
      <li>
        Here the generator is live. It follows every edit you make. The mode on its own therefore changes
        nothing.
      </li>
      <li>
        Pressing <strong>Set level</strong> is what moves the level boxes. Afterwards they show the real level
        going out.
      </li>
      <li>The stimulus on screen is always what is being played. You can always see what the button did.</li>
      <li>
        If you change the tone frequency afterwards, the settled level no longer applies. A DUT's gain varies with
        frequency. Press the button again.
      </li>
    </ul>

    <h4>What counts as "the DUT's output"</h4>
    <p>It depends on the stimulus. The line under the button says which it is.</p>
    <ul>
      <li>A <em>single</em> sine tone is measured at that tone.</li>
      <li>
        Everything else is measured as the <strong>RMS of the whole measurement band</strong>. That covers two
        tones, a multitone comb, noise, any of the shapes, a burst and a .wav. You can check that figure against a
        meter. It also counts the DUT's own hum and noise, so a hum-heavy DUT ends up driven slightly soft.
      </li>
      <li>
        A <strong>DC level</strong> cannot be set this way at all, and the button says so. Both analyzer inputs
        are AC-coupled. A DC reading is the analyzer's own offset and never the DUT's.
      </li>
      <li>A pass-through cannot be set this way either. It plays no stimulus of its own.</li>
    </ul>

    <h4>Two refusals to recognise</h4>
    <ul>
      <li>
        <strong>The DUT comes back short.</strong> Suppose the DUT comes back more than a decibel or two short, with the generator already at its ceiling. The run then stops. It says what it reached against what was asked for.
        That is a DUT that is off, muted, or patched to the wrong socket. The alternative would be a perfectly
        plausible measurement of the analyzer's own noise floor.
      </li>
      <li>
        <strong>The target is too low.</strong> If the generator would have to go below −40 dBV, the DUT has too
        much gain for this to work. Set the level at the DUT's <em>input</em> instead, on <strong>Generator
        voltage</strong>. Turning the DUT's own gain down does not help. The limit falls with the target. It does
        not follow the DUT.
      </li>
    </ul>
    <div class="manual-note">
      <p>
        <strong>Setting the level needs the analyzer to itself.</strong> It is refused while a measurement is
        running, because it plays its own stimulus and takes the input range over. Press Stop first. A power
        target also needs the <strong>Load</strong> above to be right. Watts into 4 Ω and into 8 Ω are different
        voltages.
      </p>
    </div>

    <h3>Generator controls</h3>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Level mode</td>
          <td>
            <ul>
              <li><strong>Generator voltage:</strong> you type the generator level, as before.</li>
              <li>
                <strong>DUT output voltage</strong> or <strong>DUT output power</strong>: you type what you want
                out of the DUT. <strong>Set level</strong> solves for the generator level that reaches it.
              </li>
              <li>The app saves the mode and its target with the measurement.</li>
              <li>
                Each mode remembers its own figure and unit. Switching between modes never reinterprets the
                previous mode's number.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Set level</td>
          <td>
            <ul>
              <li>
                Plays the staged stimulus and reads what the DUT puts out. It shifts every level box until it
                reaches the target.
              </li>
              <li>It then reports the level it settled on and what the DUT actually read.</li>
              <li>
                It is greyed out, with the reason on its tooltip, while a measurement is running. It is also
                greyed for a stimulus that has no level to measure.
              </li>
              <li>
                While a measurement runs, the line under it keeps showing the last result, which is the level
                being played. It does not show the reason.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Stimulus</td>
          <td>
            <ul>
              <li><strong>Sine tones:</strong> one or more tones, each with its own frequency and level.</li>
              <li><strong>Multitone:</strong> a comb of tones across 5 Hz–20 kHz.</li>
              <li><strong>White noise:</strong> flat noise at a set level.</li>
              <li>
                <strong>Square</strong>, <strong>Triangle</strong>, <strong>Sawtooth</strong> and
                <strong>Pulse</strong>: one hard-switched waveform at a set frequency and level. Use them for
                looking at edges rather than at a spectrum. See <em>The shapes</em> below.
              </li>
              <li>
                <strong>Tone burst:</strong> a sine gated on for a few cycles and off for a few more. It shows an
                amplifier's recovery, rail sag and thermal behaviour.
              </li>
              <li><strong>DC level:</strong> a constant voltage, for offset and bias checks.</li>
              <li><strong>Arbitrary (.wav):</strong> a file played on a loop, for everything the rest cannot describe.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>IMD preset</td>
          <td>
            <p>
              For <strong>Sine tones</strong> only. It is a button that carries the chosen test's own
              <strong>FFT footprint</strong>. It opens a picker of all the tests.
            </p>
            <ul>
              <li>
                Five of the six tests are two sine tones. A name cannot tell them apart. What separates them is
                <em>where in the band</em> they put their energy and their products. A picture of the spectrum
                shows exactly that.
              </li>
              <li>
                The tests sit in three groups, by method:
                <ul>
                  <li>
                    <strong>Modulation:</strong> <strong>SMPTE 60 Hz + 7 kHz</strong> and
                    <strong>DIN 250 Hz + 8 kHz</strong>. Both are 4:1. A low tone modulates a high one. The analyzer reads the sidebands around the high tone. Sidebands are the new tones either side of it.
                  </li>
                  <li>
                    <strong>Twin tone:</strong> <strong>CCIF/ITU-R 19 + 20 kHz</strong> and
                    <strong>CCIF 18.5 + 19.5 kHz</strong>. Both are 1:1. Two close equal tones make a difference
                    product that lands far down the band.
                  </li>
                  <li>
                    <strong>Transient:</strong> <strong>DIM 3.15 kHz square + 15 kHz</strong>. Its low tone is
                    not a sine. See <em>The DIM test</em> below.
                  </li>
                </ul>
              </li>
              <li>
                A preset sets both tones up from one <strong>Level</strong>. That is the
                <em>sine-equivalent</em> level: the level of a single sine whose peak equals the pair's peak. A 4:1
                pair sits 1.94 and 13.98 dB below it. A 1:1 pair sits 6.02 dB below it.
              </li>
              <li>
                Picking a preset also turns the IMD reading on. It adds the <strong>IMD %</strong> and
                <strong>IMD dB</strong> chips.
              </li>
              <li>
                <strong>Custom</strong> frees the tone rows again. Any two tones still get a reading.
              </li>
              <li>
                <strong>Clear</strong>, beside the caption, is the way back out. It gives one 1 kHz tone at −6 dBV,
                which is where the panel starts.
              </li>
              <li>
                Clear leaves the IMD method and the chips alone. With one tone there is no reading to take, so
                there is nothing to tidy away. It is greyed when there is nothing to clear.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>IMD method, Max order</td>
          <td>
            <p>
              Shown whenever exactly two tones are staged, and whenever <strong>IMD analysis</strong> is Manual.
            </p>
            <ul>
              <li>
                <strong>SMPTE / DIN</strong> counts the sidebands f2 ± n·f1, relative to the HF (high-frequency)
                carrier.
              </li>
              <li>
                <strong>CCIF / ITU-R</strong> counts the difference products |m·f1 − n·f2|, relative to the RMS
                sum of both tones.
              </li>
              <li>
                <strong>Max order</strong> is the highest product order counted. The defaults are SMPTE 5 and
                CCIF 3.
              </li>
            </ul>
            <p>
              <strong>The method changes which bins are measured and what they are measured against. It never
              changes the trace.</strong> That is why it can look inert. The spectrum is the same capture either
              way. The answer is in the <em>Intermodulation</em> table, in the results drawer's Harmonics tab. It is also in the <em>IMD %</em> and <em>IMD dB</em> chips.
            </p>
            <ul>
              <li>
                <strong>Worked example, DIM's own 3.15 + 15 kHz:</strong> SMPTE counts <strong>eight</strong>
                products against the 15 kHz sine. They are 2.4, 5.55, 8.7, 11.85, 18.15, 21.3, 24.45 and
                27.6 kHz.
              </li>
              <li>
                CCIF at its own default order counts <strong>three</strong>: 8.7, 11.85 and 26.85 kHz. It counts
                them against the RMS sum of both tones. On a DIM pair, that sum sits 12.9 dB above that sine.
              </li>
              <li>
                Only two frequencies are in both lists. The product they share reads 12.9 dB apart purely
                because the reference moved.
              </li>
              <li>
                <strong>Measured example:</strong> one capture of the simulator's Class AB crossover model at
                −6 dBV. The same record reads <strong>0.0121 % (−78.3 dB) as SMPTE and 0.0017 % (−95.3 dB) as
                CCIF</strong>.
              </li>
              <li>
                Picking a method also resets <strong>Max order</strong> to that method's own default. So the
                number of products moves as well as the reference.
              </li>
              <li>
                Neither convention is more correct than the other. A figure quoted without its method means
                nothing. See
                <button type="button" class="manual-link" @click="showPage('imd-vs-amplitude')">IMD vs amplitude</button>
                for them in full.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>IMD analysis, f1, f2</td>
          <td>
            <p>Where the two measured frequencies come from.</p>
            <ul>
              <li>
                <strong>Auto</strong> is the default. It derives them from the stimulus. Exactly two sine tones
                make a reading. Anything else switches it off: one tone, three tones, a square or noise. An
                intermodulation figure against a stimulus that is not two tones is usually meaningless.
              </li>
              <li>
                <strong>Manual</strong> measures at <strong>f1</strong> and <strong>f2</strong>, whatever the
                generator is playing.
              </li>
              <li>
                You need Manual for two cases. One is the DIM preset, whose stimulus is six tones. The other is a
                pair summed <em>outside</em> the app, whose stimulus the app cannot see at all.
              </li>
              <li>Picking a preset sets all of this for you.</li>
              <li>
                Switching to Manual with nothing pinned yet fills the pair in. It uses the preset in force, or a
                two-tone stimulus, which is what Auto was measuring a moment earlier.
              </li>
              <li>
                <strong>Clear</strong> puts the mode and the pair back to Auto and empty. A pinned pair left
                behind would go on reading an intermodulation figure off a single tone.
              </li>
              <li>
                <strong>Auto never hides this dropdown.</strong> It is the only way back to Manual. It stays on
                screen whatever the stimulus is, even where the method and the order beside it do not.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Tone rows</td>
          <td>
            <ul>
              <li>Each row has a frequency in Hz and a level.</li>
              <li><strong>+ Tone</strong> adds another. The bin icon removes one.</li>
              <li>The rows are read-only while a preset is active.</li>
              <li>Two tones is the usual intermodulation test.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Level unit</td>
          <td>
            <ul>
              <li>
                The dropdown beside each level box is <strong>dBV</strong>, <strong>V</strong> or
                <strong>mV</strong>. It sets what every level on the panel is typed in. That covers the tone rows,
                the preset's sine-equivalent level, the multitone comb's total RMS and the noise level.
              </li>
              <li>It is one choice for all of them. The app saves it with the measurement.</li>
              <li>
                <strong>Rolloff per octave</strong> stays in dB. It is a ratio, not a level.
              </li>
              <li>
                It is a display choice only. The generator is always told dBV. Switching units never changes what
                is playing.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Snap to bin</td>
          <td>
            <ul>
              <li>
                A lit icon button under the tones. Its icon shows two bin edges, the tone between them, and
                arrows that push the tone to the centre.
              </li>
              <li>
                It moves each tone to the nearest exact FFT bin. The tone then lands on one bin, with no leakage
                into its neighbours.
              </li>
              <li>
                <strong>It is on by default</strong> for a new measurement. Leave it on for distortion work.
              </li>
              <li>
                The frequency you typed stays in the field. The grey figure beneath it is what is really playing.
                That figure depends on the FFT size.
              </li>
              <li>
                It works on sine tones and on the multitone comb (tone by tone). Noise and the chirp have nothing
                to snap. A square or triangle has its own rounding instead (see below).
              </li>
              <li>Switching to a stimulus that can snap turns it back on.</li>
              <li>Selecting a saved measurement restores whatever that one was saved with.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Frequency, Level (rms), Duty (%)</td>
          <td>
            <p>These are the controls for the four shapes.</p>
            <ul>
              <li>
                The level is the waveform's <em>rms</em>, like every other stimulus here. One level therefore
                means different peaks. A square's and a pulse's peak equal their rms. A triangle's and a
                sawtooth's peak is 1.73 times it. A sine's is 1.41 times it.
              </li>
              <li>
                <strong>Duty</strong> belongs to the pulse alone. It is how much of each cycle sits at the top.
                At 50 % a pulse is exactly a square.
              </li>
              <li>
                The grey lines beneath report what is really playing. They give the frequency after rounding, the samples per cycle, and how many harmonics fit below Nyquist. For a pulse they add the width and the DC.
                They also give the peak volts, and the levels that an ideal shape's first harmonics sit at. Use
                those to compare the Harmonics table against.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Cycles on, Cycles off, Carrier level</td>
          <td>
            <p>For the tone burst only.</p>
            <ul>
              <li>
                The burst is whole cycles of carrier, then whole cycles of silence, repeating. They are whole
                cycles so that both edges of the gate fall on a zero crossing of the carrier. There is then no step
                to ring on.
              </li>
              <li>
                <strong>Carrier level</strong> is the level <em>while the burst plays</em>. It is not the
                stimulus's average. A burst and a continuous tone at the same setting drive the DUT to the same
                amplitude. That comparison is the test.
              </li>
              <li>
                The lines beneath give the repetition rate and the overall rms. Set the oscilloscope's timebase
                from the repetition rate. The overall rms is lower by the square root of the duty.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Level (V)</td>
          <td>
            <p>For the DC level only.</p>
            <ul>
              <li>
                It is the one level on this panel that is in volts and not dBV. A DC level has a sign, and dBV
                cannot carry one.
              </li>
              <li>
                Nothing in this app reads it back. Both analyzer inputs are AC-coupled. Measure it at the DUT with
                a meter.
              </li>
              <li>A sound card's output is AC-coupled too. It will not pass DC at all.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>File, Channel, Level (rms)</td>
          <td>
            <p>For the arbitrary stimulus only.</p>
            <ul>
              <li>
                <strong>Choose…</strong> picks a <code>.wav</code> on the machine that the analyzer runs on. It
                is not an upload. A browser cannot do that, and it would be megabytes on every change.
              </li>
              <li>
                <strong>Channel</strong> takes one channel of a multi-channel file, or mixes them. One channel is
                the default, because summing is the choice that can be silently wrong.
              </li>
              <li>
                The level is the loop's rms, like everything else here. Swapping files does not change how hard
                the DUT is driven.
              </li>
              <li>The grey lines appear once the file has been read. That happens when you press Run.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Tones per octave, Total RMS level, Rolloff per octave</td>
          <td>
            <p>For the multitone only.</p>
            <ul>
              <li>
                They set the density of the comb, its total level, and a tilt in dB per octave. The tilt lets you
                test with a spectrum shaped more like programme material.
              </li>
              <li>
                Mind the crest factor. The comb's tones add in phase. 60 tones at −20 dBV total peak near 1.5 V.
              </li>
            </ul>
            <div class="manual-warning">
              <p>
                <strong>Keep the total low enough that the peaks stay clear of the analyzer's range and the DUT's
                rails. Otherwise the TD+N reading is your own clipping.</strong>
              </p>
            </div>
          </td>
        </tr>
      </tbody>
    </table>

    <h2>The shapes</h2>
    <p>
      The shapes are transient tests, not spectral ones. A square's edge excites everything at once. Overshoot,
      ringing, tilt and asymmetry on the oscilloscope say in one glance what a frequency sweep says in a minute.
    </p>
    <ul>
      <li><strong>A flat top with a clean corner:</strong> a wide, well-damped amplifier.</li>
      <li><strong>A rounded corner:</strong> a limited high end.</li>
      <li>
        <strong>A few cycles of ringing on the step:</strong> a resonance. The period of the ringing is where the
        resonance is.
      </li>
      <li><strong>A sagging top:</strong> a limited low end.</li>
      <li>
        <strong>Different behaviour on the rising and falling edges:</strong> an asymmetry in the output stage.
      </li>
    </ul>
    <p>
      A triangle has the same odd harmonics, falling away far faster: 1/n² instead of 1/n. It asks much less of
      the high end. It is the gentler probe when the square's own edge is what you keep measuring.
    </p>

    <h3>The sawtooth has even harmonics</h3>
    <p>
      A square and a triangle are symmetric about the half cycle. The second half is the first upside down. That
      symmetry kills every even harmonic. Neither shape can tell you anything about a DUT's second-order behaviour. There is no H2 in the stimulus to distort.
    </p>
    <p>
      A sawtooth is not symmetric that way, so it carries every harmonic, falling as 1/n: −6.0 dBc at H2, −9.5 at
      H3, −12.0 at H4. Reach for it on a single-ended stage, where the second-order term is most of the character.
    </p>

    <h3>The pulse is a square with a width</h3>
    <p>
      At 50 % a pulse <em>is</em> a square. Narrow it, and the DUT gets time to come to rest between edges. That
      is what you want for rise time, overshoot and settling. A square asks for the next edge half a period later. A slow recovery and a slow edge are then hard to tell apart. Two things follow from the width.
    </p>
    <ul>
      <li>
        <strong>Nulls in the spectrum.</strong> Its spectrum gains nulls (empty harmonics) at every 1/duty-th
        harmonic. A quarter-duty pulse has no H4, H8 or H12. That is a quick confirmation that the width is what
        you set.
      </li>
      <li>
        <strong>DC.</strong> The waveform swings between the same two levels at any width. At a 25 % duty it sits
        at −0.5 of peak on average. At 10 % it sits at −0.8.
      </li>
    </ul>
    <p>
      Nothing in this app reads that DC back, because both inputs are AC-coupled. <strong>But the DUT feels
      it.</strong> The level, the peak and the output range do <em>not</em> move with the duty. That is what makes
      the control safe to turn.
    </p>

    <h3>The frequency is rounded, on purpose</h3>
    <ul>
      <li>
        One cycle is built from a whole, even number of samples. That keeps the waveform exactly periodic.
      </li>
      <li>
        Every harmonic above Nyquist then folds back onto an odd harmonic of the fundamental. It does not land at
        some unrelated frequency. The spectrum holds the shape's own lines and nothing else.
      </li>
      <li>
        The cost is that only a sample period is available. 1 kHz is exact at every rate. 10 kHz at 192 kHz
        becomes 9.6 kHz (20 samples a cycle). At 48 kHz it becomes 12 kHz (4 samples).
      </li>
      <li>The panel says what it settled on.</li>
      <li>
        The ceiling is a quarter of the sample rate. There a cycle is four samples, and a square has become a
        sine.
      </li>
    </ul>

    <h3>The harmonics are known</h3>
    <p>
      That is what makes the reading useful. Whatever your DUT does to the ideal levels is its own high-frequency
      response, read straight off the harmonics table.
    </p>
    <ul>
      <li><strong>Square:</strong> odd harmonics only, each 1/n of the fundamental. H3 −9.5 dBc, H5 −14.0, H7 −16.9.</li>
      <li><strong>Triangle:</strong> 1/n². H3 −19.1, H5 −28.0, H7 −33.8.</li>
      <li><strong>Sawtooth:</strong> 1/n at every harmonic. −6.0, −9.5, −12.0.</li>
      <li><strong>Pulse:</strong> the ladder moves with its width. The panel prints the first three it actually has.</li>
    </ul>
    <p>Two caveats:</p>
    <ul>
      <li>
        The folding lifts the top of the series slightly. It adds 0.17 dB by H7 at 20 samples a cycle, and more as
        the harmonic approaches Nyquist. Compare the lower harmonics, not the last ones.
      </li>
      <li>
        THD+N, SNR, N+D, N−D and the noise chips read <code>n/a</code>. The stimulus <em>is</em> harmonics. An
        ideal square reads THD+N around 48 % and SNR around 6 dB, however clean the amplifier is. A triangle reads
        12 %. A sawtooth reads 80 %. These figures are a little less in a narrower measurement bandwidth, which
        leaves the top of the series out.
      </li>
    </ul>
    <p>
      The <strong>THD</strong> chip is a different sum again. It counts only the harmonics the analyzer tracks, a
      dozen by default. It reads lower still, around 44 % on an ideal square. Compare the harmonics line by line.
      Do not read one number.
    </p>

    <h3>A square cannot measure slew rate here</h3>
    <p>
      <strong>Slew rate</strong> is how fast the output voltage can change. The stimulus edge is not a perfect
      step.
    </p>
    <ul>
      <li>
        The DAC's own reconstruction filter rolls off above about 86 kHz. The fastest edge the analyzer can produce
        therefore rises in roughly 4 µs.
      </li>
      <li>At 192 kHz, the captured record carries one sample every 5.2 µs. The edge is about one sample wide on screen.</li>
      <li>
        A rise time you read off it is the analyzer's, not the DUT's. That holds unless the DUT is slower than
        about 1 V/µs at the amplitude you are driving.
      </li>
      <li>The 384 kHz input rate would halve the sampling interval. But the generator cannot be used there at all.</li>
      <li>
        Any overshoot and ringing on the first cycle of the step is partly the reconstruction filter's too.
      </li>
    </ul>
    <p>
      The honest way to run this test is to loop the generator straight into the <strong>right</strong> input. The DUT drives the left input at the same time. The right trace is then the stimulus as it really leaves the analyzer. The
      difference between the two traces is the amplifier.
    </p>
    <p>
      For slew rate, use
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
        THD vs frequency
      </button>
      instead, at the full output level you care about.
    </p>
    <ul>
      <li>
        Slew limiting shows up as distortion that climbs steeply with frequency at constant amplitude. It rises
        roughly as f² once it starts.
      </li>
      <li>
        The frequency where it takes off bounds the slew rate at 2·π·f·V<sub>peak</sub>.
      </li>
      <li>
        That is the classical power-bandwidth measurement. It is a real number from this analyzer, not a reading of
        its own DAC.
      </li>
    </ul>

    <h2>Tone burst</h2>
    <p>
      A steady tone tells you what an amplifier does once it has settled. A burst tells you what it does on the way
      there and on the way back. Several faults live there that no steady-state measurement can see:
    </p>
    <ul>
      <li>a power supply whose rails sag under a few cycles of load and recover between bursts;</li>
      <li>a thermal shift in the bias that follows the envelope;</li>
      <li>a protection circuit that engages and lets go;</li>
      <li>recovery from clipping: how long the output takes to come back after it has been driven into the rails.</li>
    </ul>

    <h3>Set it in cycles, read it on the oscilloscope</h3>
    <ul>
      <li>
        Set the burst in cycles, not milliseconds. The gate has to open and close on a whole cycle. The carrier
        starts at zero and rises. At a whole number of cycles, both edges of the gate fall on a zero crossing. The
        burst then has no step of its own to ring on.
      </li>
      <li>
        The panel converts that to a repetition rate. Set the scope's timebase from it. Or pick
        <strong>Stimulus</strong> as the trigger source on the oscilloscope screen. That locks to the generator's
        own repeat and needs no level at all.
      </li>
    </ul>

    <h3>The level is the carrier's, and there are three numbers</h3>
    <ul>
      <li>
        What you type is the level that the carrier reaches while it is playing. A burst and a continuous tone at
        the same setting drive the DUT to the same amplitude. The comparison between the two is the measurement.
      </li>
      <li>
        The stimulus's <em>overall</em> rms is lower by the square root of the duty. For 5 cycles on and 20 off,
        the duty is a fifth, which is 7 dB down. The panel says so.
      </li>
      <li>
        The <em>carrier line</em> in a spectrum is lower again, by the duty itself. For that same burst it is 14 dB
        down. The gating moves the rest of the energy into sidebands. They sit at multiples of the repetition rate, either side of the carrier.
      </li>
      <li>
        Those sidebands are the burst, not a fault. That is why THD+N, SNR and the noise chips read
        <code>n/a</code> on this stimulus too.
      </li>
    </ul>

    <h2>DC level</h2>
    <p>
      A DC level is a constant voltage, in volts and signed. Use it for offset and bias checks. It can show what a coupling capacitor is blocking. It can show what sits across an output before anything is connected to it. It can show whether a bias supply is where it should be.
    </p>
    <div class="manual-note">
      <p>
        <strong>You cannot read it back through the analyzer.</strong> Both inputs are AC-coupled, with a corner
        near 0.2 Hz. A DC level applied to one moves the trace for about a second. Then the trace returns to where it was. What is left is the front end's own offset, a few millivolts. That is not the DUT's. Measure DC at the
        DUT with a meter.
      </p>
      <p>
        <strong>A sound card cannot play DC at all.</strong> Its output is AC-coupled in hardware. The level decays
        to nothing within a second of being set, with nothing on screen to say why.
      </p>
    </div>

    <h2>Arbitrary waveform</h2>
    <p>
      An arbitrary waveform is a <code>.wav</code> file played on a loop. It could be a recorded transient, a
      measured impulse, a piece of programme material, or a waveform built somewhere else. It is the stimulus for
      everything the other kinds cannot describe.
    </p>
    <p>
      A recorded waveform may have no clean crossing to trigger on at all. It is the one stimulus that most wants
      the oscilloscope's <strong>Stimulus</strong> trigger. That trigger locks to the generator's own repeat and
      needs no level.
    </p>

    <h3>File formats it accepts</h3>
    <ul>
      <li>Uncompressed PCM or float, at any rate and any channel count.</li>
      <li>8-, 16-, 24- or 32-bit PCM, and 32- or 64-bit float.</li>
      <li>
        Mono or multi-channel, with or without the <code>WAVE_FORMAT_EXTENSIBLE</code> wrapper that most 24-bit
        files from a DAW use.
      </li>
    </ul>
    <p>
      <strong>Anything compressed is refused by name.</strong> That covers ADPCM, A-law and an MP3 in a WAV
      container. The app does not guess. Such a file's header parses perfectly, and its data is not samples. Read
      as if it were, it would play a plausible waveform that is not the one in the file.
    </p>

    <h3>The file is read when you press Run</h3>
    <ul>
      <li>The measurement does not store the file. It keeps the path.</li>
      <li>
        You can edit a waveform in place and re-run it without touching the app. A project does not quietly carry
        a year-old copy of a file that has since changed.
      </li>
      <li>
        <strong>A measurement whose file has moved cannot be run.</strong> It says which file it could not find.
        It still opens, so the path is on screen to be corrected.
      </li>
    </ul>

    <h3>Keep waveforms with the project</h3>
    <ul>
      <li>
        The path is relative when the waveform lives with the project: in the project's own folder, or under it.
      </li>
      <li>
        Keep your waveforms there, and the whole folder is portable. Copy it to another machine or another drive,
        and the measurements still find their files.
      </li>
      <li>
        A waveform kept somewhere else is stored by its full path. That is right for a shared library of test
        signals. Be aware of it when you send a project to somebody else.
      </li>
      <li>
        If a relative file cannot be found, the message names both what the measurement stores and where it
        looked.
      </li>
    </ul>

    <h3>Resampling and looping</h3>
    <ul>
      <li>The file is resampled to the analyzer's rate and looped.</li>
      <li>
        The loop is a whole number of samples. That keeps the stimulus exactly periodic. Every line of whatever is
        in the file lands on a multiple of the loop rate. The spectrum holds the file's own content and nothing
        the playback added.
      </li>
      <li>A 44.1 kHz file at 192 kHz is the same waveform over a longer loop. The panel reports both lengths.</li>
      <li>The resampling is circular, so there is no artefact at the joint.</li>
      <li>
        If the file's last sample does not run into its first, there is a step there once per loop. That step is
        the file's. Sometimes it is the point, because a step is a stimulus. Where it is not, use a file whose ends
        match, or one holding a whole number of cycles.
      </li>
    </ul>

    <h3>Long files</h3>
    <ul>
      <li>
        <strong>A long file is cut to the longest loop the analyzer will build, and the panel says so.</strong>
      </li>
      <li>That is five minutes at 192 kHz, ten at 96 and twenty at 48.</li>
      <li>
        The limit is a number of samples, not a length of time, because samples are what it costs. The whole loop
        is held in memory for as long as the file is selected. The generator reads it one sample at a time while the
        stream is running. There is nowhere in that path to read from a disk.
      </li>
      <li>
        What plays is the opening stretch of the file. To use a different part, cut the excerpt you want before
        choosing it.
      </li>
      <li>
        <strong>A long file takes a noticeable moment to load. A file already at the analyzer's rate takes
        none.</strong>
      </li>
      <li>
        The resampling is a windowed sinc (a high-quality interpolation) with a couple of hundred taps per output
        sample. A five-minute loop built from a 48 kHz file takes about ten seconds the first time you play it. That happens once per file and rate. After that it is cached.
      </li>
      <li>
        A file whose rate already matches the one you are measuring at skips that step entirely. For a long loop,
        convert the file to the analyzer's rate first.
      </li>
      <li>
        The status bar says so while it happens. It shows, for example, <em>Reading amp.wav · 42 %</em>, in blue beside the drop counters. It appears only where there is really a wait. A cached waveform, and every other stimulus
        here, report nothing and show nothing. Without it, pressing Run on a long file looked exactly like a wedged app. That lasted as long as the build took. Then the file suddenly played.
      </li>
    </ul>

    <h3>A filter chain on a loop</h3>
    <ul>
      <li>
        A filter chain can be applied to an arbitrary waveform. That is a second pass over the loop.
      </li>
      <li>
        The filtered stimulus is computed once and played from its own table, like every other periodic kind. But
        here the period is the whole file. A 4½-minute loop at 192 kHz is some 50 million samples through the chain.
        It makes another table that size in memory.
      </li>
      <li>
        It is reported the same way (<em>Filtering the stimulus</em>). It happens again whenever the chain changes.
        The editor's sliders wait for the drag to settle before the stimulus is rebuilt.
      </li>
      <li>For iterating on a filter, a short loop is a great deal more comfortable than a long one.</li>
    </ul>

    <h3>Level and crest factor</h3>
    <ul>
      <li>The level is the loop's rms. The crest factor is measured.</li>
      <li>
        Every other stimulus here has a crest factor the app knows in advance. A file's has to be read off the
        samples, and it is. The panel shows it. The output range is chosen from it.
      </li>
      <li>
        That matters. Programme material runs 10–15 dB where a sine is 3. A range picked for a sine would clip it.
        A range picked for music would bury a sine in DAC noise.
      </li>
      <li>Because the level is an rms, two files at one setting deliver the same power into the same load.</li>
    </ul>
    <p>
      THD+N, SNR and the noise chips read <code>n/a</code> here, as they do for the shapes and the burst. The
      analyzer takes the loudest line as the fundamental and counts the rest as noise and distortion. On a file that
      describes nothing in particular. Read it on the oscilloscope screen.
    </p>

    <h2>The DIM test</h2>
    <p>
      <strong>DIM</strong> stands for dynamic intermodulation. It is defined in IEC 60268-3, and it is the test
      that Matti Otala argued for. It drives the DUT with a <strong>3.15 kHz square plus a 15 kHz sine</strong> at
      4:1. It reads the products at 15 kHz ± n × 3.15 kHz.
    </p>
    <p>
      The square's edges ask the amplifier for slew rate. The two gentle sines of an SMPTE or CCIF test never do that. That is the whole point. It is a transient test wearing an intermodulation test's clothes.
    </p>
    <p>
      Picking it from the <strong>Transient</strong> group sets everything up. That means the tone list, the method,
      the order, and <strong>IMD analysis</strong> set to Manual at 3.15 and 15 kHz. Four things about it are worth
      knowing.
    </p>
    <ul>
      <li>
        <strong>The square is built as a tone list.</strong> It does not use the square-wave stimulus. Its own odd
        harmonics are at 3.15, 9.45, 15.75, 22.05 and 28.35 kHz. Each is a quarter-cycle behind the others. That is
        what makes them a square instead of a spike train with the same spectrum. Stopping at 28.35 kHz is the band
        limit the standard itself puts on the square. The tone rows show all six, read-only. The
        <strong>Level</strong> box above them is still the sine-equivalent level of the whole thing.
      </li>
      <li>
        <strong>It needs 96 kHz or more.</strong> The highest product sits at 27.6 kHz. At a 48 kHz sample rate that
        is above Nyquist and was never sampled at all. The figure would quietly be the sum of five products rather
        than eight. The panel says so in amber when that is the case, and names what is missing.
      </li>
      <li>
        <strong>Three of its products fall outside the default measurement band.</strong> The preset handles that
        with a product limit of 30 kHz. On the default 20 Hz – 20 kHz band, three products would be left out of the sum. They are the products at 21.3, 24.45 and 27.6 kHz. They would not be counted as zero. If you set a pair by hand instead, the amber line
        names the bandwidth to raise.
      </li>
      <li>
        <strong>The conventions here are stated, not certified.</strong> This app reads DIM by the SMPTE rule: the
        products are referred to the 15 kHz sine. It splits the level so that the square's peak is four times the
        sine's. Those are the conventions the figures are taken under. If you compare against a published DIM
        number, check which edition of the standard it was measured to first. <strong>This is not a
        conformance-tested implementation.</strong>
      </li>
    </ul>
    <p>
      Do you already sum a square and a sine in a box of your own? Then you do not need the preset at all. Set
      <strong>IMD analysis</strong> to Manual with f1 3150 and f2 15000. The product table then fills in against
      whatever reaches the input.
    </p>

    <h2>FFT settings panel</h2>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Analyse, L / R</td>
          <td>
            Which inputs are analysed and drawn. A lit button is on. The ADC (analog-to-digital converter) always samples both.
            This decides what is analysed. Processing one channel instead of two costs half the work.
          </td>
        </tr>
        <tr>
          <td>Sample rate</td>
          <td>
            <ul>
              <li>
                It sets the top of the analysed band to half of the sample rate. 48 kHz reaches 24 kHz. 192 kHz
                reaches 96 kHz.
              </li>
              <li>Take a higher rate when you need to see high-order harmonics of a high fundamental.</li>
              <li>
                Take a lower rate when you do not. The record then covers more time for the same number of points.
              </li>
              <li>
                The experimental 384 kHz appears here once you enable it in Configuration ▸ Acquisition. It also
                always appears on a split bench whose capturing half is a QA40x or the simulator.
              </li>
              <li>
                384 kHz is capture-only on a single device. Picking it takes the Generator panel out of service for
                as long as it is selected.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>FFT size</td>
          <td>
            <ul>
              <li>
                The number of points per record. Bin width is the sample rate divided by the FFT size.
              </li>
              <li>
                A bigger FFT resolves finer detail. It can separate hum sidebands from a tone, or reach down to a
                few hertz. It takes proportionally longer per record.
              </li>
              <li>65536 at 192 kHz is about 0.34 s and 2.9 Hz per bin.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Window</td>
          <td>
            <p>How each record is tapered before transforming.</p>
            <ul>
              <li><strong>Hann</strong> is the sensible default.</li>
              <li>
                <strong>Blackman-Harris</strong>, <strong>Kaiser 5</strong> and <strong>Kaiser 7</strong> are
                three rungs of the same trade. Each widens the main lobe a little further, to push the skirts a long
                way down. Use them when a small harmonic sits close to a large fundamental.
              </li>
              <li>
                <strong>Flat Top</strong> gives the most accurate amplitude for a tone that is not on an exact bin.
              </li>
              <li>
                <strong>Rectangular</strong> is only correct when the tone is exactly coherent. Snap to bin
                arranges that.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Averaging</td>
          <td>
            <ul>
              <li><strong>Off</strong> shows each record raw.</li>
              <li><strong>Linear</strong> averages a fixed number of records, and then holds.</li>
              <li>
                <strong>Exponential</strong> averages continuously with the given time constant. The display keeps
                tracking a changing signal.
              </li>
              <li>Averaging lowers the visible noise floor. It does not change the level of a steady tone.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Averages</td>
          <td>
            Beside Averaging, once it is on. It is how many records a Linear average takes before it holds. For an
            Exponential average it is the time constant, in records.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>The windows compared</h3>
    <p>The table lists the windows in order of the trade between narrow and low-leakage.</p>
    <ul>
      <li>
        <em>Noise bandwidth</em> is how many bins wide a single bin really is. It is both the resolution cost and
        the factor that a noise reading is divided by.
      </li>
      <li><em>Skirt suppression</em> is how far the highest sidelobe sits below the tone.</li>
      <li>
        The Kaiser numbers are the <em>α</em> of the classic Kaiser–Bessel family, with β = πα. That is the same
        naming ARTA uses. It is not the bare β that scipy and MATLAB take. Read that way, it would mean something
        much weaker.
      </li>
    </ul>
    <table>
      <thead>
        <tr>
          <th>Window</th>
          <th>Noise bandwidth</th>
          <th>Skirt suppression</th>
          <th>Use it for</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Rectangular</td>
          <td>1.00 bins</td>
          <td>13 dB</td>
          <td>A record that already holds whole cycles, such as a snapped tone or a periodic chirp.</td>
        </tr>
        <tr>
          <td>Hamming</td>
          <td>1.36 bins</td>
          <td>43 dB</td>
          <td>Resolving two tones close together, when nothing far below them matters.</td>
        </tr>
        <tr>
          <td>Hann</td>
          <td>1.50 bins</td>
          <td>32 dB</td>
          <td>The default, and the right answer for noise.</td>
        </tr>
        <tr>
          <td>Blackman-Harris</td>
          <td>2.00 bins</td>
          <td>92 dB</td>
          <td>A harmonic close to a large fundamental.</td>
        </tr>
        <tr>
          <td>Kaiser 5</td>
          <td>2.28 bins</td>
          <td>120 dB</td>
          <td>Distortion measurement where the skirts of the fundamental would otherwise sit above the harmonics.</td>
        </tr>
        <tr>
          <td>Kaiser 7</td>
          <td>2.68 bins</td>
          <td>171 dB</td>
          <td>The same, down to the floor of a 24-bit converter. Nothing here resolves better than this, and nothing needs to.</td>
        </tr>
        <tr>
          <td>Flat Top</td>
          <td>3.77 bins</td>
          <td>93 dB</td>
          <td>Reading a tone's amplitude when it is not on an exact bin. Use it for calibration, not distortion.</td>
        </tr>
      </tbody>
    </table>
    <p>One caveat on the two Kaiser windows:</p>
    <ul>
      <li>A harmonic's amplitude is summed over a fixed ±3 bins.</li>
      <li>A Kaiser's main lobe is wider than that. It is about ±5 bins at α = 5, and ±7 at α = 7.</li>
      <li>
        The energy left outside is small: 0.00004 dB and 0.002 dB. It does not change a reading.
      </li>
      <li>
        It is the reason to reach for Kaiser 7 for <em>separation</em> rather than for absolute level.
      </li>
    </ul>

    <h2>Weighting panel</h2>
    <p>
      It sits below FFT settings. It is separate on purpose. The FFT size, window and averaging decide how a record
      is <em>transformed</em>. This panel decides what the numbers read from it <em>mean</em>.
    </p>
    <ul>
      <li>It applies live, like the FFT settings. The app saves it with the measurement.</li>
      <li>
        The measurement band is the other half. It lives behind the <strong>+</strong> on the chart's toolbar, with
        the readouts it governs. See <em>Readout chips</em> below.
      </li>
    </ul>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Weighting</td>
          <td>
            <p>
              <strong>None</strong>, or a curve applied to the noise figures and the displayed spectrum:
            </p>
            <ul>
              <li><strong>A</strong> and <strong>C</strong> (IEC 61672).</li>
              <li><strong>ITU-R 468</strong>, the broadcast noise curve, with +12.2 dB at 6.3 kHz.</li>
              <li>
                <strong>CCIR/ARM</strong>, which is 468 re-zeroed to 0 dB at 2 kHz (the Dolby convention). It is
                5.6 dB more than 468 everywhere.
              </li>
              <li>
                <strong>RIAA playback</strong> and <strong>RIAA record</strong>. The record curve is the inverse.
                Weighting a phono stage's output by the record curve reports its noise as a flat chain would.
              </li>
            </ul>
            <p>
              Every curve is 0 dB at 1 kHz, except CCIR/ARM. Weighted readouts carry a small amber tag naming the
              curve. The chart's status strip shows the same name beside the run state.
            </p>
          </td>
        </tr>
        <tr>
          <td>User 1, User 2</td>
          <td>
            <p>Two slots for your own weighting tables. You load each from a text file.</p>
            <ul>
              <li>
                The file has one <code>frequency, dB</code> pair per line. It uses the QA40x's format. A
                <em>positive</em> value is attenuation, and a negative one is gain. The tutorial's ITU-R 468 file
                says <code>6300, -12.2</code> for the curve's peak.
              </li>
              <li>
                Comma or whitespace separated. The app ignores blank lines, a header line and lines that start with
                <code>#</code>.
              </li>
              <li>
                Values are interpolated linearly in dB over log frequency. They are held constant outside the table.
              </li>
              <li>
                The <strong>…</strong> button picks a <code>.txt</code> file with the in-app file dialog.
                <strong>✕</strong> clears the slot.
              </li>
              <li>
                The tables live in the configuration database. They survive a restart. Every project shares them.
              </li>
              <li>
                Ticking a slot combines it with the standard curve. The two multiply. A ticked slot with no table
                weighs nothing.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Exclude mains hum</td>
          <td>
            <ul>
              <li>
                It leaves the mains fundamental and <em>every</em> harmonic of it out of some figures. Those are <strong>THD+N</strong>, <strong>SNR</strong>, <strong>RMS dBV(bw)</strong> and the two noise densities. A hum peak you cannot get rid of then stops dominating the figure you are trying to
                quote.
              </li>
              <li>
                The frequency is the one set in Configuration ▸ Acquisition ▸ <strong>Mains frequency</strong>. It is
                a property of the wall socket, not of the measurement. It is named on the checkbox, so it is on
                screen.
              </li>
              <li>It is off by default.</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>

    <h3>What excluding the hum does and does not do</h3>
    <h4>When to reach for it</h4>
    <p>
      You have done what can be done about the hum. You floated the bench, ran the laptop on battery, and shielded
      or shortened the leads. A line still sits above the floor you are trying to quote. Then the figure you want
      is the DUT's noise, and the hum is the room.
    </p>
    <p>Signs that it is worth ticking:</p>
    <ul>
      <li>a visible line at the mains frequency and its multiples;</li>
      <li>noise figures that get better when you unplug things, rather than when you change the DUT.</li>
    </ul>

    <h4>When not to</h4>
    <ul>
      <li>
        If the hum is what you are chasing, leave it in. A ground loop, a failing supply, or a heater running into a
        cathode would all show up as hum. Then the hum is the measurement.
      </li>
      <li>
        Leave it in for any number you will compare against someone else's, unless they excluded it as well.
      </li>
      <li>
        There is no point ticking it for a figure the hum was not setting anyway. On a bench whose lines sit a long
        way under the floor, it moves the figures by hundredths. That is the honest answer, not a disappointment.
      </li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>Say that you did it.</strong> Excluding hum is ordinary practice and perfectly defensible, as long as
        you say so. <strong>A hum-excluded THD+N is not a THD+N.</strong> Every chip it applies to carries a
        <strong>hum excl.</strong> tag. A report prints the same tag on those rows. The figure then cannot leave the
        app claiming to be the standard one. Put it in the datasheet the same way.
      </p>
    </div>

    <h4>What it changes, and what it does not</h4>
    <ul>
      <li>
        <strong>The hum is still measured.</strong> Only the integrals change. The trace still draws it. The
        <strong>Other peaks</strong> table still lists it. THD, the harmonics, gain, peak and RMS are untouched. You
        can see what you have chosen to leave out. That is the whole reason the exclusion is safe to offer.
      </li>
      <li>
        <strong>The two kinds of figure pay differently.</strong> Know which one you are quoting.
        <ul>
          <li>
            The <strong>noise density</strong> is a mean over the bins that were included. Excluding the hum costs
            nothing at all. What comes back is the density of the floor the hum was sitting on.
          </li>
          <li>
            The <strong>band RMS</strong>, <strong>THD+N</strong> and <strong>SNR</strong> are total power over the
            band. Removing bins also removes the broadband noise that was sitting underneath them. There are a great
            many such bins. At 1.46 Hz bins, 50 Hz lines eleven bins wide take about <strong>a third of the whole
            band</strong>. The half-octave notch around the fundamental takes only 1.7 %.
          </li>
          <li>
            Left at that, the band RMS would read some <strong>1.7 dB low</strong>. So the analyzer puts the missing noise back. It uses the density it has just measured on the bins that were kept.
          </li>
          <li>
            That is why the exclusion costs the band figures almost nothing in practice. It is also why the density
            is the figure to prefer when you have a choice.
          </li>
        </ul>
      </li>
      <li>
        <strong>The tone you are measuring is never removed</strong>, however exactly it lands on a mains line. On a
        50 Hz bench that is the usual case, not a curiosity. 100, 200, 500 Hz, 1, 2, 5 and 10 kHz are all multiples
        of 50. A 1 kHz tone is the twentieth mains harmonic. The analyzer spares the measured fundamental and the
        whole of its lobe. <strong>RMS dBV(bw)</strong> still carries it. The noise figures are unchanged by that,
        because they take the fundamental out by their own notch in any case.
      </li>
      <li>
        <strong>Ticking it does not need a new measurement.</strong> The figures for the capture on screen are
        worked out again from the record you already have. The chips and the <strong>hum excl.</strong> tag change
        the moment you tick the box, with the analyzer stopped. The same is true of <strong>Weighting</strong> and of
        the two <strong>Bandwidth</strong> boxes.
      </li>
      <li>
        <strong>Each line is removed with its own width, which follows the window.</strong> The width is ±5 bins
        under Hann and ±7 under Kaiser 7. Two consequences follow:
        <ul>
          <li>
            A <strong>rectangular</strong> window spreads a line across the whole band, instead of confining it to a
            lobe. There is little left in the bins being excluded. The panel says so. Hann or better is the answer.
          </li>
          <li>
            At a <strong>short FFT</strong>, the harmonics end up closer together than one line's own width. There is
            then nothing to exclude. The analyzer refuses, rather than deleting the whole band. The panel tells you to
            use a longer record.
          </li>
        </ul>
      </li>
      <li>At 1.46 Hz bins (131072 points at 192 kHz), 50 Hz lines are 34 bins apart. That is comfortable.</li>
    </ul>

    <h2>Filter patch panel</h2>
    <p>
      The panel has four lines, one per position. Each says what that patch comes to. A button opens the canvas.
    </p>
    <ul>
      <li>
        <strong>The summary is the point of the panel.</strong> A filter nobody remembers switching on is this
        feature's one real hazard. The rail says in amber how many blocks are in the path and which side they are on.
        It says <em>Nothing filtered</em> when there are none.
      </li>
      <li>
        Every position gets a line, whether or not it holds anything. You can see that three of the four are empty.
        You do not have to infer it from their absence.
      </li>
      <li>
        When both sides are live, the <strong>analysis</strong> line is the one shown. It is the one you could
        otherwise be wrong about. Every level, THD, SNR and noise figure on this screen is then a figure of the
        filtered trace. It is not a figure of what the analyzer captured.
      </li>
      <li>
        A block counts only if something reaches the output. A patch with its last wire pulled reads as nothing
        filtered.
      </li>
    </ul>
    <p>
      <button type="button" class="manual-link" @click="showPage('filter-chain')">
        Filter patches
      </button>
      is the whole of it. It covers the canvas, the blocks, what a junction does, and what an analysis filter does
      to a distortion figure.
    </p>

    <h2>What the views show</h2>

    <h3>The chart card</h3>
    <p>
      This screen has no separate status bar. Three rows sit at the top of the chart card, above the plot.
    </p>
    <table>
      <thead>
        <tr><th>Row</th><th>What it holds</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Status strip</td>
          <td>
            <ul>
              <li>
                A coloured dot and a word: <strong>Idle</strong>, <strong>Acquiring</strong>,
                <strong>Single capture</strong> or <strong>Stopped</strong>.
              </li>
              <li>
                How far the averaging has got, for example <em>7/8 avg</em>. The averaging mode and the record
                length are on its tooltip.
              </li>
              <li>The weighting tag, if a curve is in force.</li>
              <li>A thin progress bar. It is blue while a capture runs and green once there is a spectrum.</li>
              <li>
                At the right, in mono type, are the record length, the bin width and the sample rate. The next RUN will use them.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Toolbar</td>
          <td>
            The readout chips on the left (see below). On the right: <strong>Autofit</strong>,
            <strong>Set axis</strong>, the zoom buttons while zoomed, <strong>View</strong> and expand.
          </td>
        </tr>
        <tr>
          <td>Legend row</td>
          <td>
            <ul>
              <li>
                <strong>SHOW</strong>, then <strong>L</strong> and <strong>R</strong>. Then a pill for each trace
                the chart can draw: <strong>FFT data</strong>, <strong>Min/max</strong>, <strong>Mean</strong> and
                <strong>Peak-hold</strong>. Each shows the line it is drawn in. There is also a pill for each stored
                result ticked in History.
              </li>
              <li>Press a pill to show or hide that trace.</li>
              <li>While Peak-hold is on, the ↺ beside it resets it.</li>
              <li>A channel that the FFT panel does not process is greyed out.</li>
              <li>
                At the far right, in grey: the unit and the frequency window. While the pointer is over the plot,
                the cursor's reading takes its place.
              </li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>

    <h4>Set axis</h4>
    <p>
      <strong>Set axis</strong> opens a small form. It has the level <strong>Units</strong>,
      <strong>Top</strong> and <strong>Bottom</strong>, and the frequency <strong>From</strong> and
      <strong>To</strong>.
    </p>
    <ol>
      <li>
        Type a frequency as <code>50000</code>, <code>50 000</code> or <code>50k</code>.
      </li>
      <li>
        Press <strong>Apply</strong> (or Enter). It sets all four values together, or none. A window the wrong way
        round is refused, with the reason under the boxes.
      </li>
    </ol>
    <ul>
      <li>
        It opens on the window on screen. To keep a zoom, zoom first. Then press Set axis and Apply.
      </li>
      <li>
        The chips under the frequency boxes do three things. They fill in 20 Hz – 20 kHz. They fit the frequency axis
        to the whole capture. They fit the level axis.
      </li>
      <li>Changing the unit applies at once and refits the level window, as it does in the Level panel.</li>
    </ul>

    <h4>View</h4>
    <p><strong>View</strong> is a menu of switches:</p>
    <ul>
      <li><strong>Thick lines</strong> and <strong>Show data points</strong>.</li>
      <li>
        <strong>Harmonic markers</strong>, with dBc or dBV for their labels. Also <strong>Weighting curve</strong>.
      </li>
      <li>
        Whether the <strong>Spectrogram</strong>, <strong>Oscilloscope</strong>, <strong>Harmonics</strong>,
        <strong>Other peaks</strong>, <strong>Ripple (PSRR)</strong>, <strong>Dynamic range (AES17)</strong>,
        <strong>Meters</strong> and <strong>Goniometer</strong> have a tab in the results drawer. Turning one
        on opens the drawer on it.
      </li>
      <li><strong>Autofit when measurement done</strong>.</li>
    </ul>
    <p>
      Esc or a click elsewhere closes the menu. A rail panel that is open stays open.
    </p>
    <p>
      Set axis, View and the legend row are shortcuts to the rail's Level, Freq. and Display panels. A change in one
      shows in the other at once.
    </p>

    <h3>Line colours</h3>
    <p>
      Each pill on the legend row starts with a small sample of its line. <strong>FFT data</strong> and
      <strong>Mean</strong> have two, left and right. Click a sample to change that line's colour or style. Click
      the pill's name to show or hide the line, as before.
    </p>
    <ul>
      <li>The change is saved with this measurement only. Other measurements keep their own colours.</li>
      <li>A stored result gets a colour only. Its right input is always dashed, so you can tell L from R.</li>
      <li>
        <strong>Reset</strong> puts the line back to the bench's colour. The bench's colours are set in
        Configuration ▸ <strong>Chart lines</strong>.
      </li>
      <li>Reports and screenshots draw the lines in the colours you chose.</li>
    </ul>

    <h3>The results drawer</h3>
    <p>
      Everything that used to be listed under the chart is in a drawer at the foot of the chart column. It shows one
      tab at a time.
    </p>
    <ul>
      <li>
        The drawer opens downward. The chart keeps its size. The column grows a scrollbar on the right to reach the
        drawer.
      </li>
      <li>
        Open, it is as tall as what the tab holds. A short list of annotations is a short drawer. The oscilloscope
        takes its chart's height.
      </li>
      <li>
        It is never taller than the window. A longer list scrolls inside it. There is nothing to drag.
      </li>
      <li>Closed, the drawer is just its strip of tabs. The whole screen fits without scrolling.</li>
    </ul>
    <table>
      <thead>
        <tr><th>Tab</th><th>What it holds</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Readouts</td>
          <td>
            Large tiles of the readings, for reading from across the bench. See <em>The Readouts tab</em> below. It
            is always offered, and it is the first tab.
          </td>
        </tr>
        <tr>
          <td>Spectrogram, Oscilloscope, Harmonics, Other peaks</td>
          <td>
            <ul>
              <li>
                The four extra views. Each is a tab only while the View menu (or the Display panel) has it on.
              </li>
              <li>
                A view that is turned off keeps what it collected. The spectrogram's history is still there when it
                comes back.
              </li>
              <li>
                Harmonics also carries the IMD products table. While a Multitone comb plays, it carries the Multitone
                table too. See <em>The Harmonics tab</em> below.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Ripple</td>
          <td>
            Power-supply rejection read off the mains lines of an output and a supply rail. A tab only while the View
            menu has <strong>Ripple (PSRR)</strong> on. See
            <button type="button" class="manual-link" @click="showPage('psrr')">Power-supply rejection (PSRR)</button>.
          </td>
        </tr>
        <tr>
          <td>Meters</td>
          <td>
            Live level meters on the inputs: dBFS, dBV, VU and programme (PPM). A tab only while the View menu has
            <strong>Meters</strong> on. See
            <button type="button" class="manual-link" @click="showPage('level-meters')">Level meters</button>.
          </td>
        </tr>
        <tr>
          <td>Goniometer</td>
          <td>
            The stereo picture: how loud the sound is between left, mono, right and out of phase, with the correlation
            of the two inputs. A tab only while the View menu has <strong>Goniometer</strong> on. See
            <button type="button" class="manual-link" @click="showPage('goniometer')">Goniometer and correlation</button>.
          </td>
        </tr>
        <tr>
          <td>Dynamic range</td>
          <td>
            AES17 dynamic range, read off the THD+N of a tone 60 dB below full scale. A tab only while the View
            menu has <strong>Dynamic range (AES17)</strong> on. See
            <button type="button" class="manual-link" @click="showPage('dynamic-range')">Dynamic range (AES17)</button>.
          </td>
        </tr>
        <tr>
          <td>Annotations</td>
          <td>
            <ul>
              <li>
                One table of every note on the charts on screen. It shows the note's number, <strong>Name</strong>,
                <strong>Kind</strong>, where it is, and the channel it was read off. A point has one figure for its
                place. A box has two. You can retype every figure.
              </li>
              <li>
                In a row above the table: the style, <strong>+ Add on chart</strong>, <strong>Show</strong> and <strong>Remove all</strong>. The styles are <strong>Point</strong> and <strong>Box</strong>, plus <strong>Rule</strong> while the spectrogram is on.
              </li>
              <li>
                Hovering a row rings its label on the chart. Hovering a label lights its row.
              </li>
              <li>The number on the tab is how many notes are on the charts.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Notes</td>
          <td>The measurement's notes. A green dot on the tab means there is text.</td>
        </tr>
        <tr>
          <td>History</td>
          <td>
            <p>The stored results, one row each.</p>
            <ul>
              <li>
                The <strong>eye</strong> at the left draws the result on the chart, or takes it off.
              </li>
              <li>The line beside it is the colour the result is drawn in.</li>
              <li>Then come its name, date and THD, and its own annotations.</li>
              <li>
                A <strong>⋯</strong> menu has Edit, Re-analyse (an imported simulation only), CSV, Report and Delete.
                Delete asks once more and moves the result to the trash.
              </li>
              <li>
                <strong>From</strong> and <strong>To</strong> above the list filter it by date.
                <strong>Import sim…</strong> and the plotted count are at the right of the strip.
              </li>
              <li>The number on the tab is how many results there are.</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <table>
      <tbody>
        <tr>
          <td>Open or close</td>
          <td>
            Press a tab to open the drawer on it. Press the open tab, or the chevron at the right, to close it to its
            strip. Closed, it remembers the tab for next time.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The tab, and whether the drawer is open, are remembered for every FFT measurement. They are kept in the app's
      own settings, not in the project file. Pinned panels work the same way.
    </p>

    <h3>Moving a tab out of the drawer</h3>
    <p>
      <strong>To reorder the tabs,</strong> drag a tab along the strip. A blue mark shows where it will land. The
      order is remembered for every FFT measurement.
    </p>
    <p>
      <strong>To move a tab elsewhere,</strong> drag it off the strip. A small map of the page appears, in page
      order:
    </p>
    <ol>
      <li><strong>Above the chart</strong></li>
      <li>The chart itself (a fixed block, not a target)</li>
      <li><strong>Between chart and tabs</strong></li>
      <li><strong>In the tabs</strong></li>
      <li><strong>Below the tabs</strong></li>
      <li><strong>Own window</strong>, below a line</li>
    </ol>
    <ul>
      <li>Where the panel is now shows in green as <em>here now</em>.</li>
      <li>The row under the pointer grows and says what dropping there will do.</li>
      <li>
        Drop on a row. Or, while still dragging, press the number printed on it. Press <strong>W</strong> for its own window. Press <strong>Esc</strong> to call the drag off.
      </li>
      <li>
        Dropped on a place in the chart column, the panel becomes a card of its own there. Its tab leaves the strip.
      </li>
      <li>
        A card has a grip to drag it again. Drag it onto the strip to bring it back at that place.
      </li>
      <li>A card has a <strong>⋯</strong> menu with the same places, and <strong>×</strong> to put it back on the tabs.</li>
      <li>
        A panel that is moved keeps everything in it: a note half typed, an open dialog, the spectrogram's history.
      </li>
      <li>
        A card above the chart takes its height from the chart, down to the chart's smallest. A card below it leaves
        the chart as it is. The column scrolls.
      </li>
    </ul>
    <p>
      These panels can also go into <strong>a window of their own</strong>: Readouts, Meters, Goniometer, the Spectrogram, the Oscilloscope, Harmonics, Other peaks, Ripple, Dynamic range, Annotations, Notes and History. Use a window for a second monitor.
    </p>
    <ul>
      <li>
        Do one of three things. Drop on that target. Drag the tab off the edge of the page. Or choose it from the card's ⋯ menu.
      </li>
      <li>The browser has to allow pop-ups for the page. If it does not, the strip says so.</li>
      <li>
        The window is part of this page, not a second copy of the app. It shows the measurement that is open. Open a measurement that has no such panel, and the window says so. It says so until you come back to one that does.
      </li>
      <li>Closing the window puts the panel back on the tabs.</li>
      <li>
        Reloading or closing the main window closes its windows too. After a reload the strip offers
        <strong>Reopen</strong>, one window per click. That is all a browser allows.
      </li>
      <li>
        A chart in a window fills it and follows it as you resize it. Dragging to zoom, and <strong>Esc</strong>, work
        there as they do on the page.
      </li>
      <li>
        Switching the view off in the View menu empties its window, with a line saying why. It stays empty until you
        switch the view on again.
      </li>
      <li>
        On a monitor whose display scaling differs from the main window's, a chart is drawn at the main window's
        sharpness. It is the right size, and a little soft if the second monitor's scaling is higher.
      </li>
      <li>Where each panel is, is remembered for every FFT measurement on this bench, like the drawer's tab.</li>
    </ul>

    <h3>The Readouts tab</h3>
    <p>
      The readings, set large, for a bench where the screen is a step away. Use it to watch a THD+N figure while you turn a bias trimmer. Use it to watch a level while you set a gain.
    </p>
    <ul>
      <li>
        Each tile is one reading from the same list the readout chips offer. It is on one input, at a size you
        choose.
      </li>
      <li>
        Every figure is the chip's own. It shows the same <em>n/a</em> on a two-tone stimulus. It uses the same weighting and band. It gives the same amber warning when the fundamental is not the tone you are playing.
      </li>
      <li>A tile's figure and bar are green on the left input and orange on the right.</li>
      <li>
        A tile's coloured left edge is the reading's own colour. It is the one its curve and chip have on the sweep
        chart: THD dark, THD+N violet, a frequency cyan, a level orange. You can match a tile to its line.
      </li>
    </ul>
    <table>
      <tbody>
        <tr>
          <td>Add measurement</td>
          <td>
            <p>It is at the right of the tab strip. Pick:</p>
            <ul>
              <li>the <strong>Reading</strong> and the <strong>Input</strong>;</li>
              <li>
                an optional <strong>Second line</strong>, printed small under the figure. A percentage suggests its dB
                figure. A voltage suggests its dBV;
              </li>
              <li>whether it shows a <strong>bar</strong>, and its <strong>Bottom</strong> and <strong>Top</strong>;</li>
              <li>its <strong>Width</strong> in twelfths of the row, and its <strong>Height</strong> in rows.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>The bar</td>
          <td>
            A bar shows a level. A percentage is drawn at its dB figure. THD+N 0.001 % fills a −140 … 0 dB bar to −100.
            Readings that are not levels have no bar. A frequency, a note and a power are examples. A figure off either
            end pins the bar to that end.
          </td>
        </tr>
        <tr>
          <td>Sparkline</td>
          <td>
            <ul>
              <li>
                <strong>Show a sparkline</strong>, in a tile's settings, draws a small line of the reading. The line sits between the tile's second line and its bar. It has its own scale.
              </li>
              <li>
                A level or percentage is drawn at its dB figure. A frequency is on a log scale. The line is never stretched far. A reading that is steady to a hundredth of a dB does not read as a swing.
              </li>
              <li>
                On this screen it is the last half minute of readings, with the ring on the newest. On a sweep it is
                one dot per sweep point, with the ring on the point the tile is reading.
              </li>
              <li>A reading that was n/a leaves a gap.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>⚙ and ×</td>
          <td>On a tile, shown when the pointer is over it. Edit the tile, or remove it.</td>
        </tr>
        <tr>
          <td>Move and resize</td>
          <td>
            <ul>
              <li>
                Drag a tile by its title bar, or by the dots at its top left. That puts it anywhere on the grid. It snaps
                to whole columns and rows. A gap beside it is kept, so the tiles can stand in one column however wide
                the window is.
              </li>
              <li>A tile it lands on is pushed down, never sideways. Esc during the drag puts everything back.</li>
              <li>With the dots focused, the arrow keys move the tile one cell.</li>
              <li>
                Drag its bottom right corner to make it wider or taller, in whole columns and rows. The figure grows
                with the tile.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>A narrow panel</td>
          <td>
            <ul>
              <li>
                A column is 100 px wide. A tile keeps its size whatever the width of the panel or its window.
              </li>
              <li>
                When the arrangement no longer fits, the tiles are drawn one after another along the rows. Each is at
                its own size. A tile moves down to the next row where one does not fit. Widen the panel, and the
                arrangement comes back.
              </li>
              <li>Moving or resizing a tile while it is narrow keeps the arrangement you see.</li>
              <li>A tile wider than the whole panel is drawn as wide as the panel.</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A new FFT measurement opens on four tiles: THD+N % and the RMS level with bars, the frequency and SINAD. The
      app keeps the tiles for every FFT measurement on this bench, with the pinned panels. It does not keep them in
      the project file. Remove them all, and the tab offers to put the default tiles back.
    </p>

    <h3>The Harmonics tab</h3>
    <p>
      One card per input, side by side where there is room. Each card has its input's colour down its left edge.
    </p>
    <ul>
      <li>
        <strong>The header</strong> gives the fundamental's frequency and level, then the THD over the orders listed,
        in % and in dB. Beside it a short line names the largest harmonic and the orders that sit at the noise floor.
        The THD is greyed when every harmonic is at the floor: it is then the noise around those frequencies, not
        distortion.
      </li>
      <li>
        <strong>The bar chart</strong> draws each order in dBc. A bar in the input's colour is a harmonic measured
        above the noise. A grey bar is at the noise floor: its level is the noise under it, and the true harmonic may
        be lower. An amber hatched bar was measured away from its own frequency.
      </li>
      <li>
        <strong>The table</strong> lists the fundamental and each order, with its frequency, level and a small bar.
        Click a column heading to sort by it. Rows at the noise floor are greyed.
      </li>
    </ul>
    <p>
      A harmonic is <em>at the noise floor</em> when its level is no higher than the noise the analyzer took away
      around it. It is <em>away from its own frequency</em> when the peak found sits a bin or more off n times the
      fundamental. Its frequency is then amber, with the distance under it. When two or more orders are off, the
      header's THD reads <strong>unreliable</strong>. An amber note under the header says how far off they are and
      points at the Other peaks tab. A comb of lines at a fixed spacing that is not the tone's, such as interference
      near a round kilohertz, lands on the harmonic bins this way.
    </p>
    <table>
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>dBc / dBV / %</td>
          <td>
            The unit of the last column: each order against the fundamental, its own level, or as a percentage of the
            fundamental. Saved with the measurement.
          </td>
        </tr>
        <tr>
          <td>Copy</td>
          <td>Copies both cards' tables as tab-separated text, to paste into a spreadsheet.</td>
        </tr>
        <tr>
          <td>CSV</td>
          <td>Saves the same table as a CSV file.</td>
        </tr>
      </tbody>
    </table>

    <h3>The Other peaks tab</h3>
    <p>
      Laid out like the Harmonics tab, so the two read against each other: one card per input, with its colour down
      the left edge.
    </p>
    <ul>
      <li>
        <strong>The header</strong> gives the fundamental every dBc is measured against, the largest other peak, and
        the <strong>SFDR</strong>: spurious-free dynamic range, the fundamental over the largest line in the spectrum,
        harmonics included. When that line is a harmonic, the header says so. A short line counts the peaks of each
        kind.
      </li>
      <li>
        <strong>The chart</strong> draws each peak as a stem on a log frequency axis, in dBc, with the fundamental as
        a dashed line.
      </li>
      <li>
        <strong>The table</strong> lists the peaks with their rank, frequency, level and a small bar. Under the
        frequency it says what the peak lies on. Click a column heading to sort by it. <code>#</code> stays the
        peak's rank in the strongest-first list.
      </li>
    </ul>
    <p>Each peak is coloured by what it lies on. The first of these that fits wins:</p>
    <table>
      <thead>
        <tr><th>Colour</th><th>What it lies on</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Violet</td>
          <td>
            A whole multiple of the mains frequency set in Configuration, up to the 40th: <code>3 × 50 Hz</code>. The
            match allows two bins or 0.2 % of the line, the grid itself drifting.
          </td>
        </tr>
        <tr>
          <td>Slate</td>
          <td>A harmonic of the tone above the orders the Harmonics tab lists: <code>H13</code>.</td>
        </tr>
        <tr>
          <td>Teal</td>
          <td>
            The tone or its second or third harmonic, plus or minus one to three mains multiples: <code>f0 + 100 Hz</code>.
            Hum modulating the signal puts lines here.
          </td>
        </tr>
        <tr>
          <td>The input's own colour</td>
          <td>None of those. These are the ones to look into.</td>
        </tr>
      </tbody>
    </table>
    <p>
      The match is on frequency alone, so it says where a line lies, not what caused it. Around a round tone, a
      mains sideband can land on the mains grid itself: 950 and 1050 Hz around 1 kHz on a 50 Hz bench. Those read as
      mains. Test at 997 Hz to keep the two apart.
    </p>
    <p>
      On an input with no tone on it, the "fundamental" is only the noise bin the search landed on. The card then
      says <strong>dBc is against noise, not a tone</strong>, leaves the SFDR out, and widens the chart upwards for
      the lines above 0 dBc.
    </p>
    <table>
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Show top</td>
          <td>How many of the strongest peaks each card lists. Both cards share it.</td>
        </tr>
        <tr>
          <td>dBc / dBV / %</td>
          <td>The unit of the last column. It is the Harmonics tab's switch, so the two tables are always in one unit.</td>
        </tr>
        <tr>
          <td>Copy, CSV</td>
          <td>The rows of both cards, with what each peak lies on, as tab-separated text or a CSV file.</td>
        </tr>
      </tbody>
    </table>

    <h3>Readout chips</h3>
    <p>
      The chips are on the toolbar. First comes one violet <strong>Gen</strong> chip that summarises what the
      generator is playing. Then come the selected readings for each processed channel.
    </p>
    <ul>
      <li>
        The <strong>+</strong> at the end of the row chooses which chips appear. It carries the measurement
        <strong>Bandwidth</strong> with them. The ✕ on a chip removes it.
      </li>
      <li>
        A chip is one line. A summary of several, such as the Gen chip with more than one tone, shows its first line. It adds a <em>+n</em>. The whole of it is on the chip's tooltip.
      </li>
      <li>
        Pick more readings than the row can hold, and they continue on a second row beneath. The chart gives up the
        height for it. Folding a rail, or a wider window, brings them back onto one row.
      </li>
      <li>
        The choices include:</li><li>level in several conventions: <code>dBV</code>, <code>dBu</code>, <code>Vrms</code> and watts;</li><li>distortion as a percentage or in dB;</li><li>THD+N, SNR, peak and RMS;</li><li>the measured fundamental frequency and its nearest musical note;</li><li>gain relative to the generator.
      </li>
      <li>
        <strong>IMD %</strong> and <strong>IMD dB</strong> read while an intermodulation analysis is configured. That
        means two sine tones under <strong>IMD analysis</strong> Auto, or any stimulus at all under Manual. No reading
        is not a reading, so otherwise the chips are simply absent.
      </li>
      <li>
        <strong>TD+N %</strong> and <strong>TD+N dB</strong> likewise appear only while a Multitone comb plays. That
        is total distortion plus noise: everything found between the comb's tones, over the comb's own RMS. See the
        Multitone table below.
      </li>
    </ul>

    <h4>SINAD</h4>
    <p>
      <strong>SINAD dB</strong> is THD+N turned over: <code>−20·log10(THD+N)</code>. It is signal over noise and
      distortion, counting upward. 0.1 % THD+N reads 60 dB.
    </p>
    <ul>
      <li>It is the same integral as THD+N. It carries the same weighting tag.</li>
      <li>It reads <code>n/a</code> wherever THD+N does.</li>
      <li>It is the same arithmetic as the SINAD unit on the THD sweep screens.</li>
    </ul>

    <h4>The three noise chips</h4>
    <ul>
      <li>
        <strong>RMS dBV(bw)</strong> is the RMS of everything inside the measurement band. The plain
        <strong>RMS dBV</strong> is the whole record, in the time domain, with no band and no weighting.
      </li>
      <li>
        <strong>Noise dBV/√Hz</strong> is the noise density. It is the mean over the band, with the fundamental's
        notch and the harmonics taken out. It reads the same at every FFT size. A −150 dBV/√Hz floor over
        20 Hz – 20 kHz is −107 dBV of noise.
      </li>
      <li>
        <strong>Noise in nV/√Hz</strong> is the same density referred to the DUT's input, through the DUT gain in the
        display panel. −150 dBV/√Hz is 31.6 nV/√Hz at 0 dB. It is 3.16 nV/√Hz through 20 dB.
      </li>
      <li>All three exist with the generator off, when there is no fundamental to report.</li>
      <li>
        When a weighting is selected, the chips it applies to carry an amber tag. The tag names the weighting, such as <code>A</code>, <code>468</code> or <code>A+U1</code>. Those chips are THD+N, SINAD, N+D, N-D, SNR and these three.
      </li>
      <li>
        The fundamental, THD, gain, peak and RMS chips never carry the tag. Nothing weights them.
      </li>
    </ul>

    <h4>Bandwidth</h4>
    <p>
      <strong>Bandwidth</strong>, in the same dialog, is the band that all of those figures are integrated over. It
      also keeps DC out of the sum.
    </p>
    <ul>
      <li>
        The choices are <strong>20 Hz – 20 kHz</strong>, <strong>20 Hz – 80 kHz</strong> or <strong>Custom</strong>. 80 kHz is only meaningful at 192 kHz, where Nyquist is 96 kHz. Custom shows two boxes for the edges. They read 20 Hz
        and 20 kHz until you change them.
      </li>
      <li>
        The upper edge also bounds which harmonics count toward THD, and which intermodulation products are "in
        band". So 80 kHz counts more of both.
      </li>
      <li>
        It is the open measurement's own setting. It is saved and restored with the measurement, not with the bench.
        It applies when you press <strong>Apply</strong>.
      </li>
      <li>
        Its lower edge is held a few bins clear of DC. A window spreads the input's DC offset across its own main
        lobe. A band that reached into it would report that offset as noise. At 4096 points and 192 kHz that floor is
        about 235 Hz. A short record cannot give you a band that starts at 20 Hz, however you set it.
      </li>
      <li>
        Every chip it governs carries the band on its tooltip. That is the band that figure was actually read with.
        It is not necessarily the one the dialog shows now.
      </li>
      <li>A report states the band once per channel.</li>
    </ul>
    <p>A band can also hold nothing to integrate. Two examples:</p>
    <ul>
      <li>a Custom band that lies wholly inside the fundamental's notch;</li>
      <li>a band above Nyquist at the sample rate in use, such as 30 – 40 kHz at 48 kHz.</li>
    </ul>
    <p>
      THD+N, SNR and the other noise chips then read <code>n/a</code>, with that reason on the tooltip. They do not
      read an SNR of +∞. A saved result simply has no row for them.
    </p>

    <h4>When the chips read n/a</h4>
    <p>
      Those same chips read <code>n/a</code> in two more cases:
    </p>
    <ul>
      <li>
        The stimulus is more than one tone. That covers an IMD preset, any Sine tones stimulus with two or more tones,
        and a Multitone comb.
      </li>
      <li>The stimulus is a square or a triangle. Its own harmonic series fills the noise band.</li>
    </ul>
    <p>
      Every one of these figures is defined against a single fundamental. The loudest tone is treated as the signal.
      Everything else in the band is treated as noise and distortion. Play a second tone, and the figure is still
      arithmetically correct and completely meaningless.
    </p>
    <ul>
      <li>
        SMPTE's 7 kHz tone sits 12.04 dB under its 60 Hz one. That reads as THD+N 399.8 % and SNR −12.04 dB on a
        perfectly healthy analyzer.
      </li>
      <li>Hovering an <code>n/a</code> chip says why.</li>
      <li>
        THD, the harmonics table, the IMD figure and its products table are unaffected. They keep their numbers. They
        are what a two-tone test is for. TD+N is the multitone equivalent.
      </li>
      <li>
        A report of such a measurement prints <code>n/a</code> for the same rows. It gives the reason once per
        channel.
      </li>
    </ul>

    <h3>Spectrum</h3>
    <p>
      The spectrum plots level against frequency. The frequency axis is logarithmic. Blue is the left channel and
      red is the right.
    </p>
    <ul>
      <li>Harmonic markers label the fundamental and its harmonics.</li>
      <li>
        With <strong>Min/max</strong> on, each screen column is drawn as a band between the loudest and the quietest
        bin it covers. See
        <button type="button" class="manual-link" @click="showPage('charts')">Reading the charts</button>.
        That page explains why the band, and not the line above it, is the true noise floor. It also explains a pale haze. The band opens out into that haze towards the right of the plot. The noise itself has not changed.
      </li>
      <li>
        <strong>Peak-hold</strong> keeps the highest level seen per bin since it was last reset. It is how you catch
        an intermittent spur.
      </li>
    </ul>

    <h4>Mean — the curve to publish a noise figure from</h4>
    <p>
      The solid trace is each column's <em>loudest</em> bin. That is the right choice for finding a spur. It is the
      wrong choice for reading a noise floor.
    </p>
    <ul>
      <li>
        The maximum of a few hundred random bins sits above their average. The drawn floor therefore reads
        <strong>2 to 4 dB worse</strong> than the <strong>Noise dBV/√Hz</strong> chip reports for the same capture.
      </li>
      <li>The gap is larger towards the right of the plot, where one column covers more bins.</li>
      <li>Nothing is wrong with either number. They answer different questions.</li>
    </ul>
    <p>
      <strong>Mean</strong> draws the other answer. Each column's bins are averaged in power. That is the level the
      density figure reports.
    </p>
    <ul>
      <li>
        Switch to the <strong>dBV/√Hz</strong> unit, and the mean curve lands <em>on</em> that chip's value.
      </li>
      <li>In plain dBV, it sits the window's noise bandwidth above it.</li>
      <li>
        It is the curve to put in a datasheet. It is what a published analyser graph, drawn as a single row of
        pixels, is showing.
      </li>
    </ul>

    <h5>When to turn Mean on</h5>
    <p>
      Turn it on whenever the picture is about the <em>floor</em>:
    </p>
    <ul>
      <li>quoting a noise figure;</li>
      <li>putting a graph in a datasheet or a report;</li>
      <li>
        comparing a trace against one published by somebody else. Reading the maxima would make your DUT look
        several decibels worse than it is.
      </li>
    </ul>
    <p>
      Point to this curve when a reader asks why the drawn floor and the <strong>Noise dBV/√Hz</strong> chip disagree. They never did. They were two statistics of one capture. Now both are on the screen.
    </p>

    <h5>When to leave Mean off</h5>
    <p>
      Leave it off whenever the picture is about something <em>standing out of</em> the floor:
    </p>
    <ul>
      <li>hunting a spur;</li>
      <li>reading a harmonic;</li>
      <li>checking whether an interferer is still there.</li>
    </ul>
    <p>
      The mean is the wrong tool for that. While it is on, the max line dims rather than disappearing. A mean erases
      a single-bin spur into the floor around it, which is exactly what the maximum is kept for.
    </p>
    <div class="manual-note">
      <p>
        <strong>The fundamental and every harmonic read lower on the mean than on the max.</strong> That is
        arithmetic, not a fault. Read tone and harmonic levels off the solid line, the harmonics table or the
        cursor.
      </p>
    </div>

    <h5>Why the mean reads lower</h5>
    <ul>
      <li>One drawn column stands for a <em>run of bins</em>. At the right-hand end of a log axis, that is tens of bins.</li>
      <li>
        A tone is not spread across that run. It lives in its own main lobe, three or four bins wide. Every other bin
        in the column holds noise.
      </li>
      <li>The maximum reports the loudest bin. That <em>is</em> the tone.</li>
      <li>
        The mean adds all the bins up and divides by how many there are. The tone's power is shared out over the
        whole column. A quantity divided by <em>N</em> reads <strong>10·log₁₀(N)</strong> lower.
      </li>
      <li>With 33 bins in the column, the tone reads some 15 dB under its own peak.</li>
      <li>
        Nothing has been lost. The tone has been averaged with its neighbours. That is exactly what you want for a
        floor, and exactly what you do not want for a tone.
      </li>
    </ul>
    <p>
      Zoom in until each column is one bin, and the two curves meet. There is then nothing left to average. That is
      also the quickest way to check that a harmonic the mean flattened is really there.
    </p>

    <h5>The cost grows across the plot</h5>
    <p>This part catches people out.</p>
    <ul>
      <li>
        The dilution follows the number of bins in the column. On a log frequency axis, a column at the right-hand end covers tens of times more bins. That is against a column at the left.
      </li>
      <li>
        A 1 kHz tone's mean sits a couple of decibels under its peak, and still looks like a tone.
      </li>
      <li>
        That tone's third, fifth and seventh harmonics are the same few bins wide. But they sit in columns many times wider. They are pressed down towards the floor. They can disappear into it, although they stand clearly
        on the max trace.
      </li>
      <li>
        Mains hum and other low-frequency spurs survive on the mean, for the same reason in reverse. Down there a
        column is barely wider than a bin.
      </li>
      <li>
        The two curves do not disagree about whether a harmonic is present. Only the solid one answers that question.
      </li>
    </ul>
    <p>The size of the effect, if you are reading a picture rather than a number:</p>
    <ul>
      <li>
        A spur confined to its own main lobe loses roughly ten times the logarithm of <em>bins per column</em>.
      </li>
      <li>
        At 262144 points and 192 kHz, a column near 5 kHz covers about 33 bins. A lobe covers three or four. That is some 15 dB.
      </li>
      <li>
        A harmonic 25 dB above the floor still lifts the mean by about 10 dB. One 15 dB above it is gone.
      </li>
      <li>The same spur at 100 Hz, where the column is a single bin, is untouched.</li>
      <li>Zooming in shrinks the column and brings the spur back.</li>
    </ul>

    <h5>Mean on a history item</h5>
    <ul>
      <li>
        A history item gets the same band, <em>when it is the only one ticked</em>. It is drawn in its own run
        colour.
      </li>
      <li>
        That is the case where it matters. A saved run is otherwise plotted as its column maxima alone. That puts its
        noise floor several dB above where the live trace's band sits for the very same measurement. Comparing one
        against the other would read as a change in the DUT. It would really be an artefact of how the picture is
        drawn.
      </li>
      <li>
        Tick a second history item, and every overlay goes back to its line. Four bands over each other is not a
        picture anyone can read.
      </li>
    </ul>

    <h4>FFT data and Peak-hold</h4>
    <ul>
      <li>
        <strong>FFT data</strong> is the live capture. It is the trace and the min/max band under it. They are the
        same data.
      </li>
      <li>
        Uncheck FFT data once peak-hold has caught what you were waiting for. Unchecking it clears
        <strong>Min/max</strong> with it. It leaves the peak-hold curve on its own. That curve is the worst case so far. Nothing is redrawn over the top of it twenty times a second.
      </li>
      <li>Peak-hold keeps collecting while the trace is hidden.</li>
      <li><strong>Reset peak-hold</strong> starts it again.</li>
      <li>Ticking FFT data back on brings the band back with it.</li>
    </ul>

    <h4>Harmonic markers</h4>
    <ul>
      <li>
        <strong>Harmonic markers</strong> are the vertical lines at the fundamental and each harmonic. Each is
        labelled with that order's level.
      </li>
      <li>
        Unticking it leaves the trace clean. At the low end of a log axis, the first few orders land within a few pixels of one another. Over a dense trace or a two-channel capture, the lines can hide more than they
        point at.
      </li>
      <li>
        The <strong>Harmonics</strong> tab of the results drawer reads the same figures either way. So does a report.
      </li>
      <li>
        It does not affect the gap markers that a multitone stimulus draws. They belong to the multitone table, not to
        any one fundamental.
      </li>
    </ul>
    <p>The <strong>dBc / dBV</strong> toggle under it picks which of the harmonics table's two columns the labels print.</p>
    <ul>
      <li>
        <strong>dBc</strong> is each order's level relative to the fundamental. It is the figure a distortion number
        is quoted in, and what the markers have always shown.
      </li>
      <li>
        <strong>dBV</strong> is its own absolute level. Read it when the question is whether H3 is above the noise floor beside it. Use dBc when the question is how large it is against the tone.
      </li>
      <li>
        The lines do not move. Only the text does. A dBV label needs a fundamental to have been measured.
      </li>
      <li>The app saves the choice with the measurement.</li>
      <li>
        The label stays in dBV under the density units above, exactly as the harmonics table does. A harmonic is a
        tone, and it has a level, not a density.
      </li>
    </ul>

    <h4>Weighting on the trace</h4>
    <ul>
      <li>
        With a weighting selected, the trace itself is weighted. The A curve's roll-off below 1 kHz is visible on a
        flat noise floor.
      </li>
      <li>
        An amber <strong>A-weighted</strong> tag sits beside the chart's title. It could also read
        <strong>ITU-R 468</strong>, <strong>User 1 (name)</strong> and so on. A weighted trace is never mistaken for
        a flat one.
      </li>
      <li>
        The harmonic markers are still placed at the harmonics' unweighted levels. On a weighted trace they can sit
        off the line by the curve's value at that frequency.
      </li>
      <li>
        Peak-hold and the spectrogram are cleared whenever the weighting or the unit changes. Their history would
        otherwise mix two scales.
      </li>
      <li>
        <strong>Weighting curve</strong> in the Display panel draws the curve in effect as a dashed amber line. That is
        the standard curve combined with any ticked user table. The line shows the curve's shape, not a level. A
        weighting is a gain. The line is hung with its 0 dB mark 20 dB below the top of the level range. It is labelled at the left edge. Raise or lower the range's Top to move it.
      </li>
      <li>Nothing is drawn while the weighting is None.</li>
      <li>
        A saved result's report never draws the curve. The curve is whatever is selected now. It is not what the
        result was captured under.
      </li>
    </ul>

    <h3>Spectrogram</h3>
    <p>
      The spectrogram stacks the last several seconds of spectra downward in time. Level is shown as colour.
    </p>
    <ul>
      <li>
        It shows one channel at a time, chosen with the L/R buttons. The colour axis is already spent on level.
      </li>
      <li><strong>Auto levels</strong> tracks the colour range to what is on screen.</li>
      <li>
        Turn Auto levels off to pin the two dBV bounds. Then you can compare two recordings.
      </li>
      <li>
        It is the quickest way to see something that comes and goes. Examples are hum that drifts, a burst of noise, or an oscillation that starts only under drive.
      </li>
    </ul>

    <h3>Oscilloscope</h3>
    <p>
      The oscilloscope shows the captured waveform, triggered on a zero crossing of the left channel. It shows the
      number of generator periods you ask for.
    </p>
    <ul>
      <li>Both channels are drawn from the same instant. A phase difference between them is real.</li>
      <li>
        If the captured record is too short for the requested number of periods, it shows fewer and says so.
      </li>
      <li>
        <strong>Residual</strong> shows the same window with the fundamental removed. The analyzer fits a sine to the
        end of the captured record. It fits frequency, amplitude, phase and offset. The frequency is refined, so an
        unsnapped tone cancels too. It subtracts the sine. That leaves the DUT's distortion in the time domain.
      </li>
      <li>
        <strong>Crossover distortion</strong> shows as spikes at the zero crossings. <strong>A soft clip</strong> shows
        as bumps at the peaks. <strong>A harmonic residue</strong> shows as a periodic ripple. You can count its order
        against the raw trace.
      </li>
      <li>
        The trigger still comes from the raw left channel. The residual lines up with the waveform it came from.
      </li>
      <li>
        The axis autoscales to the residual. That is typically tens of dB below the tone.
      </li>
      <li>
        It needs a fundamental. With a multitone or noise stimulus, the box says so and shows nothing.
      </li>
      <li>
        The app saves the setting with the measurement type. It follows the FFT screen's report.
      </li>
    </ul>
    <p>
      The fit is the most expensive thing the analyzer does for each update. It is only done while the oscilloscope is on screen. That can be in this window or in any other window open on the app.
    </p>
    <ul>
      <li>Hide the oscilloscope with the box ticked, and the fit stops.</li>
      <li>Show it again during a run, and the residual is back on the next update.</li>
      <li>
        Show it again <em>after</em> stopping, and the capture on screen has no residual. The box then says
        <em>not computed while hidden</em>. Running again brings it back.
      </li>
    </ul>

    <h3>Harmonics, Intermodulation and Other peaks</h3>
    <ul>
      <li>
        <strong>Harmonics</strong> lists the fundamental and each harmonic. It gives the frequency, the level in dBV,
        and the level relative to the fundamental in dBc. How each level is arrived at is set out under
        <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
          THD vs frequency
        </button>.
        That covers the peak search, the skirt sum, the noise-floor subtraction and how they combine into the THD
        chips.
      </li>
      <li>
        <strong>Intermodulation</strong> appears next to it while two sine tones are staged. It lists both tones. It
        then lists every counted product, labelled IM2, IM3 … with its combination, for example f2 − 2·f1. For each
        product it gives the frequency, the level, and dBc against the method's reference. Underneath it shows the IMD
        total, each order's figure, the pair's sine-equivalent level and its true RMS.
      </li>
      <li>
        If the FFT is too small to separate the tones, the Intermodulation table says so instead of showing a number.
        The tones need to be at least 8 bins apart.
      </li>
      <li>
        <strong>Other peaks</strong> lists everything that is neither of those, largest first, as many as you ask
        for. It covers mains hum and its harmonics, intermodulation products and spurs. See <em>The Other peaks
        tab</em> above.
      </li>
    </ul>
    <p>A peak in Other peaks is a local maximum of the spectrum. Each one claims the window's main lobe around it.</p>
    <ul>
      <li>A single spur is one line, whatever the window.</li>
      <li>
        Flat Top and Kaiser 7 have lobes several bins wide. Under them, a single spur used to come back as the spur and its own shoulders. The slope just past a harmonic could be listed as a peak of its own. It no longer does.
      </li>
    </ul>
    <p>The tables follow these rules:</p>
    <ul>
      <li>
        Harmonics and Intermodulation both need a single fundamental to refer to. Neither appears for Multitone or
        White noise.
      </li>
      <li>
        A square or triangle keeps both. Those shapes have one unmistakable fundamental. The harmonics table against
        their known series is most of what the measurement is for.
      </li>
      <li>
        Both tables open with the panel and share one column layout. You can read a line in Other peaks straight
        across against the harmonic above it.
      </li>
      <li>
        Both are drawn per channel, and only for the channels that the legend row's <strong>L</strong> and
        <strong>R</strong> show. With one channel, the single column sits in the middle of the page. There is no empty
        card for the channel you are not measuring.
      </li>
    </ul>

    <h3>The Ripple, Dynamic range, Meters and Goniometer tabs</h3>
    <p>
      Four more tabs. The first two read figures off the same capture, and the last two show the inputs live. All are
      off until you switch them on in the chart's
      <strong>View</strong> menu, under <strong>Extra views</strong>. Each has a chapter of its own:
    </p>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('psrr')">Power-supply rejection (PSRR)</button>:
        the <strong>Ripple (PSRR)</strong> switch.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('dynamic-range')">Dynamic range (AES17)</button>:
        the <strong>Dynamic range (AES17)</strong> switch.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('level-meters')">Level meters (dBFS, dBV, VU, PPM)</button>:
        the <strong>Meters</strong> switch.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('goniometer')">Goniometer and correlation</button>:
        the <strong>Goniometer</strong> switch.
      </li>
    </ul>

    <h3>When a harmonic is not where it should be</h3>
    <p>
      The Frequency column of the Harmonics table is where the peak was <em>found</em>. It is not the frequency the
      order should be at. The analyzer searches a couple of bins either side of each harmonic. It reports the
      strongest line it finds there.
    </p>
    <ul>
      <li>Normally the two are the same, and the column reads as confirmation.</li>
      <li>
        When they differ, the row's frequency turns amber and gains a <strong>*</strong>. Hovering it gives the
        arithmetic. A line under the table names every order affected.
      </li>
    </ul>

    <ManualDiagram
      :chart="displaced"
      label="Flowchart for an amber harmonic frequency: open Other peaks. If the extra lines are evenly spaced at a rate of their own, it is interference and not the DUT. Otherwise, if the marks grow with the order, the fundamental is not coherent with the record. A single mark alone is usually a neighbouring spur."
      caption="How to tell the causes apart."
    />

    <p><strong>A mark means one of two things. Tell them apart.</strong></p>
    <ol>
      <li>
        <strong>The fundamental is not coherent with the record.</strong> Each harmonic then drifts by its own order
        times the fundamental's error. The marks grow with order.
      </li>
      <li>
        <strong>Something that is not a harmonic sits near those frequencies,</strong> and the search has locked onto
        it instead. The distortion figures taken from those rows are not distortion at all.
      </li>
    </ol>
    <p>
      <strong>Other peaks</strong> separates them. Look at the extra lines. If they are evenly spaced at a rate of their own, they are interference, not the DUT. Harmonics would sit at multiples of your tone.
    </p>
    <ul>
      <li>
        <strong>The difference is always a whole number of bins.</strong> Both frequencies are multiples of the bin
        size. There is no tolerance to argue about. The hover reads "1 bin away" or "2 bins away" exactly. Two bins is
        as far as it can go, because that is how wide the search is.
      </li>
      <li>
        <strong>A harmonic that is only noise is not marked.</strong> The analyzer puts such a peak back on its expected
        bin. It does not let the search pick the loudest of several noise bins. A mark therefore means a line that was
        really there.
      </li>
      <li>
        <strong>One mark on its own gets no note. That is deliberate.</strong> A single displaced order is usually the
        search finding a neighbouring spur. A sentence every time would be furniture. From two marked orders in one
        reading, the note appears. Two is a pattern, and a pattern is what a comb of interference looks like.
      </li>
    </ul>

    <h4>A case worth knowing</h4>
    <p>It is easy to meet and hard to see.</p>
    <ul>
      <li>
        Take a USB DAC that damages one sample per USB frame. It puts a comb of lines at exactly 1 kHz intervals into everything it plays.
      </li>
      <li>
        Test at a round 1 kHz. Those lines then land within a bin or two of every harmonic of your tone. The Harmonics
        table then reports a flat row of distortion out to 19 kHz that is nothing of the kind.
      </li>
      <li>
        <strong>Test a little off a round kilohertz, for example 1234.5 Hz rather than 1000.</strong> That separates the
        two in one measurement. Interference clocked to something else stays where it was. The harmonics move with the
        tone.
      </li>
    </ul>

    <h3>When the fundamental itself is not the tone you are playing</h3>
    <p>
      This is the same question one level up. It is marked the same way.
    </p>
    <p>
      The analyzer does not take the fundamental from the generator. It looks for <em>the loudest thing in the
      spectrum above 200 Hz</em>. For a tone below 200 Hz, it looks above half the tone being played, whichever is
      lower. It calls that peak the fundamental.
    </p>
    <ul>
      <li>
        That is the right default. The analyzer also has to measure signals it did not produce. Examples are a noise floor with the generator off, a CD player, someone else's DAC, and an oscillating DUT.
      </li>
      <li>A measured frequency that is free to disagree with the one you asked for is a useful fault detector.</li>
    </ul>
    <p>
      But the analyzer can pick the wrong peak. Look at the <strong>Freq Hz</strong> reading. Suppose it is more than about a per cent from the frequency the generator is set to. It then turns amber and gains a <strong>*</strong>. Hovering it
      names both frequencies. Three things cause it:
    </p>
    <ul>
      <li>mains hum beating a very quiet signal;</li>
      <li>a strong interferer;</li>
      <li>
        a fundamental that has been removed ahead of the analyzer, by an external notch filter or a distortion
        magnifier.
      </li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>It matters more than it looks.</strong> Everything else on the screen is referred to that peak. The
        harmonics are counted at multiples of it. <strong>A wrong fundamental does not merely make one reading wrong.
        It makes the whole table a measurement of something else.</strong> A displaced harmonic is a row to distrust.
        A displaced fundamental is a screen to distrust.
      </p>
    </div>
    <ul>
      <li>
        <strong>Snap to bin does not trigger it, and neither does a split bench's clock offset.</strong> A "1 kHz" tone
        really is played and measured at 999.02 Hz at many settings. That is a tenth of a per cent, nowhere near the
        allowance.
      </li>
      <li>
        The mark is for peaks that are a long way off, not near misses. The allowance is one per cent of the
        frequency, or two bins where that is wider. That keeps a coarse FFT from marking a tone that is merely rounded
        to the nearest bin.
      </li>
      <li>
        <strong>It only appears for a single plain sine.</strong> Every other stimulus leaves it off. There is nothing
        unambiguous to compare against. A two-tone pair has two candidates. A multitone comb has none. A chirp, noise or
        DC has no fundamental at all.
      </li>
      <li>
        It is checked against the generator settings on screen, not against what the generator is doing at this
        instant. The mark survives <strong>Stop</strong>. That is when you are reading the capture, and so when you
        most need it.
      </li>
    </ul>

    <h3>Sorting the tables</h3>
    <ol>
      <li>
        Click a column heading: Frequency, Level or dBc. The first click puts the loudest first on the two level
        columns, and the lowest frequency first on Frequency.
      </li>
      <li>Click the same heading again to reverse it.</li>
      <li>
        Click it a third time to return the table to its own natural order. The harmonics return to order. The peaks
        return to the strongest-first ranking that the <strong>Show top</strong> count selects on.
      </li>
    </ol>
    <ul>
      <li>
        That ranking is what the <strong>#</strong> column keeps printing, however the rows are arranged. You can still
        identify a peak after a sort.
      </li>
      <li>
        The two tables sort independently. Each sort applies to both channels at once. The app saves both with the
        measurement.
      </li>
    </ul>

    <h3>The Multitone table</h3>
    <p>
      <strong>Multitone</strong> takes the Harmonics table's place while a Multitone comb plays. Set every tone's own bins aside. Whatever is left <em>between</em> adjacent tones is the DUT's distortion products plus the noise floor. The table reads it per gap.
    </p>
    <ul>
      <li>
        There is one row per tone. It gives the tone's level. Then it gives the highest line between that tone and the
        next: its frequency, its level, and its dBr.
      </li>
      <li>
        <strong>dBr</strong> is relative to the comb's total RMS, √ΣV². It is the same reference for every row and for
        the total.
      </li>
      <li>The last column is the gap's D+N: the RMS of everything in the gap.</li>
      <li>
        Underneath, <strong>TD+N</strong> is the power sum of every resolved gap over the comb, in percent and dB. It
        also says how many gaps were resolved.
      </li>
      <li>The chart marks each resolved gap's highest line with a tick and its dBr.</li>
      <li>
        A gap whose two tones sit closer than 8 bins at the current FFT size reads <em>unresolved</em>. Nothing between
        them can be separated from their own window lobes.
      </li>
      <li>
        At 5 tones per octave, the bottom of the comb is under 1 Hz apart. No practical FFT resolves that. The low rows
        merge and are reported as such. A larger FFT resolves lower.
      </li>
      <li>
        Nothing below the first tone or above the last is counted. The analysis band's upper limit bounds the gaps, as
        it does for THD+N.
      </li>
      <li>
        The tones are measured like harmonics: skirt-summed and floor-subtracted. The highest line in a gap is measured
        the same way, with its skirt kept inside the gap. The gap's D+N is the plain integral. It is distortion
        <em>plus noise</em> by definition.
      </li>
      <li>
        <strong>Keep Snap to bin on.</strong> The comb is snapped tone by tone. An unsnapped comb reads its own window
        sidelobes in every gap as if they were distortion. That is about −60 dBr under Hann on a straight wire.
      </li>
      <li>The app saves the table with the result. A report prints it.</li>
    </ul>

    <h2>Display panel</h2>
    <p>
      <strong>Level range</strong> and <strong>Frequency range</strong> set the spectrum's window. On the rail they
      are <strong>Level</strong> and <strong>Freq.</strong>
    </p>
    <table>
      <tbody>
        <tr>
          <td>Autofit</td>
          <td>
            <p>One <strong>Autofit</strong>, on the chart's toolbar, fits both axes.</p>
            <ul>
              <li>The frequency axis goes from 10 Hz to just past Nyquist for the current sample rate.</li>
              <li>
                The level axis goes to the highest and lowest point plotted, with 10 dB of headroom.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>From (Hz), To (Hz)</td>
          <td>
            <ul>
              <li>
                You type them in whole hertz, so any window can be set. Examples: 5 to 10 kHz for a tweeter's
                breakup, or 37 to 250 Hz around a hum.
              </li>
              <li><code>2k5</code> reads as 2500.</li>
              <li>
                A From at or above To is refused, with a red line naming the other end. The boxes keep what they had.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Units</td>
          <td>
            <p>It picks what the level axis reads.</p>
            <ul>
              <li><strong>dBV</strong> is the level per bin.</li>
              <li>
                <strong>dBV/√Hz</strong> is a noise density. It is the bin's power spread over the window's
                equivalent noise bandwidth: dBV − 10·log₁₀ ENBW. That is about −6.4 dB for Hann at 65536 points and
                192 kHz. A noise floor then sits at the same height whatever the FFT size. A tone has no density, so
                it reads lower on a coarser grid.
              </li>
              <li>
                <strong>dBV/√Hz (input-referred)</strong> is the same, less the DUT gain.
              </li>
              <li>Switching units refits the range.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>DUT gain</td>
          <td>
            <ul>
              <li>
                Picking the input-referred unit reveals a <strong>DUT gain</strong> field under the dropdown. It is
                the DUT's gain in dB from its own input to the analyzer's input. A preamp's output floor then reads
                as the noise at its input.
              </li>
              <li>
                It also divides the <strong>Noise in nV/√Hz</strong> chip. So the field stays visible once it is
                non-zero, even if the axis is switched back to dBV. A hidden field always means 0 dB. Nothing on screen
                is changed by a value you cannot see.
              </li>
              <li>Leave it at 0 for a loopback.</li>
              <li>The app saves it with the measurement. The load is different.</li>
              <li>
                It is not the same as the <strong>Ext. gain</strong> on the status bar. Ext. gain describes an
                attenuator or probe <em>between</em> the DUT's output and the analyzer. It corrects every measured
                level.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>History overlays</td>
          <td>
            A history overlay converts with its own window. Two results taken at different FFT sizes therefore
            compare correctly on the density axis.
          </td>
        </tr>
        <tr>
          <td>The rail's Display panel</td>
          <td>
            <p>
              It holds the switches. In the rail, a checkbox is drawn as an on/off switch. The chart's View menu and
              legend row also reach them.
            </p>
            <ul>
              <li><strong>Thick lines</strong>.</li>
              <li><strong>Show data points</strong>.</li>
              <li><strong>Autofit when measurement done</strong>. It is off unless you turn it on.</li>
              <li>The <strong>Channels</strong> row.</li>
              <li>
                The FFT data, Min/max, <strong>Mean</strong>, Peak-hold, Harmonic markers and Weighting curve toggles.
              </li>
              <li>
                Four switches. They give the Spectrogram, Oscilloscope, Harmonics and Other peaks a tab in the results drawer. They can also take it away.
              </li>
            </ul>
            <p>
              A new measurement starts with the Oscilloscope and Harmonics on, and the Spectrogram and Other peaks off.
              Turn them on where you want them. The app saves the choice with the measurement. A view turned off is only
              hidden. What it showed is still there when you turn it back on.
            </p>
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Annotations</h2>
    <p>
      Notes drawn on a chart work the same way everywhere in the app. The
      <button type="button" class="manual-link" @click="showPage('charts')">Charts</button> page describes them: the
      styles, the per-chart lists, and what a saved result keeps. Three things are this screen's own.
    </p>
    <ol>
      <li>
        <strong>A click on the spectrum snaps to the nearest peak.</strong> Clicking near the third harmonic marks
        exactly it. The note records the level that the cursor readout was showing at that moment. No other chart
        snaps. A box's edges never do. They are where you put them.
      </li>
      <li>
        <strong>This screen has up to three charts, and each keeps its own notes.</strong> The results drawer's
        <strong>Annotations</strong> tab lists them in one table. The spectrum's come first. While those views are on,
        the <strong>Spectrogram</strong>'s and the <strong>Oscilloscope</strong>'s come under their own headings.
        <ul>
          <li>
            <strong>+ Add on chart</strong> arms all three. The next click places the note on whichever chart it lands
            on. For a Box, drag instead.
          </li>
          <li>The spectrogram takes only a <strong>Rule</strong>: a line down the plot at one frequency.</li>
          <li>
            The oscilloscope takes points and regions. It refits its axes to every incoming frame. A note there is
            worth more on a saved capture than on a live one.
          </li>
        </ul>
      </li>
      <li>
        <strong>Older measurements may carry a dashed rule down the plot at one frequency on the spectrum itself.</strong>
        Those are still drawn, listed, editable and printed. The spectrum's own style picker simply no longer offers to
        add new ones.
      </li>
    </ol>

    <h2>Zooming</h2>
    <p>
      There is one exception to everything below. While the Annotations tab has armed the chart for a
      <strong>Box</strong>, a drag draws a region instead of zooming.
    </p>
    <ul>
      <li>
        Press <strong>Cancel</strong> (where <strong>+ Add on chart</strong> was) or Escape, and dragging zooms again.
      </li>
      <li>
        Nothing else about annotations touches the zoom. With the chart unarmed, or armed for a Point, a drag zooms
        exactly as it always did.
      </li>
    </ul>
    <ul>
      <li>Drag a rectangle across the spectrum to zoom both axes.</li>
      <li>A drag that is nearly flat zooms the frequency axis alone.</li>
      <li>A drag that is nearly upright zooms the level axis alone.</li>
      <li>
        Double-click, or press <strong>Reset zoom</strong> on the chart's toolbar, to go back to the full span.
      </li>
      <li>To type a window instead, use <strong>Set axis</strong>.</li>
    </ul>
    <p>
      <strong>A zoom resolves more of the measurement. It does not magnify the picture.</strong>
    </p>
    <ul>
      <li>
        The analysis keeps every bin: all 32 769 of them at a 65 536-point FFT. The chart only ever draws about 1600
        columns of it. Each column stands for however many bins fell inside it.
      </li>
      <li>
        That is what the <strong>Min/max</strong> band shows. It is widest at the top of the band, where a log axis puts
        hundreds of bins in one column.
      </li>
      <li>Zoom in, and the same 1600 columns are spread over the smaller range. The band narrows into separate points.</li>
      <li>Keep going and you reach one bin per column. The band disappears, and what is left is the raw FFT.</li>
    </ul>
    <p>Zooming works in three more cases:</p>
    <ul>
      <li>
        On a capture that is <strong>stopped</strong>, as well as a running one. The full trace is kept after Stop.
      </li>
      <li>
        On a saved result drawn from the History list. Its stored spectrum is re-read at the window you zoom to.
      </li>
      <li>
        After reloading the page. The stopped capture comes back with its readings. You can leave a measurement on
        screen, reopen the app later and go on zooming into it.
      </li>
    </ul>
    <p>Only the oscilloscope stays empty until the next RUN. No time-domain samples are kept.</p>

    <h2>Saving a result</h2>
    <ol>
      <li>Stop acquisition first.</li>
      <li>
        Press <strong>Save measurement result</strong>. What is on screen is what gets stored. It is stored together
        with the metrics, the settings that produced it, and a preview.
      </li>
    </ol>
    <p><strong>Clear</strong> empties the chart, scope and meters. It does not touch anything saved.</p>

    <h3>Which settings are stored</h3>
    <p>
      The settings stored are the ones the capture was <em>taken</em> with. They are not the bench as it is when you
      press Save.
    </p>
    <ul>
      <li>
        STOP silences the generator and closes the stream. A save that read the bench afterwards would record a silent generator. It would record the output range that a silent generator gets. It would record the default sample rate.
      </li>
      <li>
        A result taken at 48 kHz would then be reported as 192 kHz, with its bins labelled that way.
      </li>
      <li>
        So the app stamps these on the capture as it is analysed. They are the sample rate, FFT size and averaging. They are also the generator and its filter, both ranges and the drop counters. The app saves them from there.
      </li>
      <li>
        The load, the averages actually taken and the Other peaks are stored too. A report of the result prints the
        same power figures and the same tables as the screen.
      </li>
    </ul>

    <h3>Results that are marked suspect</h3>
    <p>The app <strong>marks</strong> a capture that cannot be fully trusted when it is saved. The reasons are:</p>
    <ul>
      <li>it had dropped audio while it filled;</li>
      <li>a generator clipped;</li>
      <li>there were fewer averages than were asked for;</li>
      <li>an input reached its range's full scale.</li>
    </ul>
    <ul>
      <li>
        The history list shows a <strong>suspect</strong> chip on such a result. The reasons are on its tooltip.
      </li>
      <li>The CSV carries them in its header.</li>
      <li>The report prints them as a line of their own.</li>
      <li>The capture is kept as it is. The mark says what to doubt about it.</li>
    </ul>

    <div class="manual-warning">
      <p>
        <strong>If the status bar shows dropped chunks or blocks, the noise floor and THD+N on screen are not
        trustworthy.</strong> A dropped chunk splices the sample stream. That smears tones and lifts the floor.
        <strong>Re-run the measurement. Do not read through it.</strong>
      </p>
    </div>
    <div class="manual-warning">
      <p>
        <strong>A red "input over range" badge appears in the status bar. It means the capture came within half a decibel of full scale. That is the full scale of the input range.</strong> The analyzer's own input may have clipped it. <strong>The
        distortion of a clipped input lands on exactly the harmonics being measured.</strong>
      </p>
      <ul>
        <li>It is judged on the capture, not the live signal. It stays while you read a stopped capture.</li>
        <li>It goes with the next capture that fits.</li>
        <li>
          With Ranging on Auto, a QA40x steps the range up and throws that record away. You see the badge mostly under
          Manual ranging, and on a sound card, which has no range to step.
        </li>
        <li>It sits beside the <strong>generator clipped</strong> badge, which is about the output side.</li>
      </ul>
    </div>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to use the screen. The same
      peak-search and distortion arithmetic is derived in full, with its constants, in the Advanced section of
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>.
    </p>

    <h3>1. The processing path</h3>
    <ManualDiagram
      :chart="pipeline"
      label="Samples in volts have the external gain undone, pass through any analysis filters, then the window and FFT, then the averager. The averaged power spectrum splits into an unweighted copy, used for the fundamental, harmonics, THD and IMD, and a weighted copy, used for THD+N, SNR, noise density, band RMS and the trace on the chart."
      caption="The order matters. Weighting comes after the averager, and only the noise integrals read the weighted copy."
    />
    <ul>
      <li>
        The external input gain is multiplied into every sample first. Everything downstream is then the DUT's level.
      </li>
      <li>
        An analysis filter chain, if there is one, is applied at the same place. It changes what the readings
        <em>are</em>, not just how they look.
      </li>
      <li>
        Weighting comes after the averagers. Both are linear in power per bin, so they commute (the order does not change
        the answer). The averager history stays flat, and a weighting toggle lands on the next tick.
      </li>
    </ul>

    <h3>2. Records, bins and windows</h3>
    <p>
      A record holds <ManualMath tex="N" /> samples at sample rate <ManualMath tex="f_s" />. The FFT size is
      <ManualMath tex="N" />. The record time and the bin width are
    </p>
    <ManualMath display tex="T=\frac{N}{f_s},\qquad \Delta f=\frac{f_s}{N}=\frac1T,\qquad f_{\mathrm{Nyquist}}=\frac{f_s}{2}" />
    <p>
      For example, <ManualMath tex="N=65536" /> at <ManualMath tex="f_s=192\,\mathrm{kHz}" /> gives
      <ManualMath tex="T=0.341\ \mathrm{s}" /> and <ManualMath tex="\Delta f=2.93\ \mathrm{Hz}" />. The bin that a
      frequency <ManualMath tex="f" /> falls in is <ManualMath tex="k=\operatorname{round}(f/\Delta f)" />.
    </p>
    <p>
      A window <ManualMath tex="w[n]" /> multiplies the record before the transform. Two sums describe any window, and
      every normalisation uses them:
    </p>
    <ManualMath display tex="S_1=\sum_{n=0}^{N-1} w[n],\qquad S_2=\sum_{n=0}^{N-1} w[n]^2,\qquad X_k=\sum_{n=0}^{N-1} w[n]\,x[n]\,e^{-j2\pi kn/N}" />
    <p>The equivalent noise bandwidth (ENBW) is the width of the rectangle that passes as much noise as one bin does:</p>
    <ManualMath display tex="\mathrm{ENBW}_{\mathrm{Hz}}=\frac{f_s\,S_2}{S_1^{2}},\qquad \mathrm{ENBW}_{\mathrm{bins}}=\frac{N\,S_2}{S_1^{2}}" />
    <p>
      A rectangular window has <ManualMath tex="\mathrm{ENBW}_{\mathrm{bins}}=1" />. Hann has exactly
      <ManualMath tex="1.5" />. These are the "noise bandwidth" figures in the windows table above.
    </p>
    <p>
      <strong>Kaiser windows.</strong> The names "Kaiser 5" and "Kaiser 7" give <ManualMath tex="\alpha" />. The
      window's shape parameter is <ManualMath tex="\beta=\pi\alpha" />, so Kaiser 7 has
      <ManualMath tex="\beta=7\pi" />.
    </p>
    <ManualMath display tex="w[n]=\frac{I_0\!\big(\beta\sqrt{1-x^{2}}\big)}{I_0(\beta)},\qquad x\ \text{running from}\ -1\ \text{to}\ +1\ \text{across the record}" />
    <p>
      <ManualMath tex="I_0" /> is the modified Bessel function of the first kind. Read as the bare
      <ManualMath tex="\beta=5" />, "Kaiser 5" would be a far weaker window: 1.359 bins wide at −37 dB. The
      <ManualMath tex="\pi\alpha" /> reading gives 2.283 bins at −120 dB, and 2.685 bins at −171 dB for Kaiser 7.
    </p>
    <p>
      <strong>The DC guard.</strong> A window spreads whatever sits at DC across its own main lobe. A measurement band
      therefore may not start closer to DC than
    </p>
    <ManualMath display tex="k_{\min}=\operatorname{round}\!\big(2\,\mathrm{ENBW}_{\mathrm{bins}}\big)+2" />
    <p>
      bins. This is 4 for Rectangular, 5 for Hamming and Hann, 6 for Blackman-Harris, 7 for Kaiser 5 and Kaiser 7, and 10
      for Flat Top. At 4096 points and 192 kHz the bins are 46.9 Hz wide, so Hann's 5 bins put the band's lower edge at
      about 235 Hz.
    </p>

    <h3>3. Two normalisations, never mixed</h3>
    <p>
      A coherent tone lands on one bin. Its peak amplitude and rms level come from the amplitude normalisation:
    </p>
    <ManualMath display tex="A=\frac{2\,|X_k|}{S_1},\qquad V_{\mathrm{rms}}=\frac{A}{\sqrt2},\qquad L_{\mathrm{dBV}}=20\log_{10}V_{\mathrm{rms}}" />
    <p>
      Noise, and any sum over several bins, comes from the power spectral density (PSD) normalisation:
    </p>
    <ManualMath display tex="S_{xx}(f_k)=\frac{2\,|X_k|^{2}}{f_s\,S_2}\quad[\mathrm{V^2/Hz}],\qquad \sum_k S_{xx}(f_k)\,\Delta f=\overline{x^{2}}" />
    <p>
      The right-hand identity is Parseval's theorem. The summed density, times the bin width, equals the mean square of
      the record, which is its variance. A golden test in the analysis code holds it to within 0.1 %.
    </p>
    <p>
      <strong>A worked check.</strong> A 1 kHz tone of 1.0 V peak, on a bin, gives
      <ManualMath tex="V_{\mathrm{rms}}=1/\sqrt2=0.7071\ \mathrm{V}" />, which is
      <ManualMath tex="20\log_{10}0.7071=-3.01\ \mathrm{dBV}" />. Every window must agree on this.
    </p>
    <p>
      Every stored trace records which normalisation produced it, together with <ManualMath tex="S_1" />,
      <ManualMath tex="S_2" /> and the ENBW.
    </p>

    <h3>4. Coherent tones and Snap to bin</h3>
    <p>
      A tone is coherent when a whole number of its cycles fits in the record. Then all its energy lands on one bin, and a
      rectangular window is exact. Snap to bin moves the tone to the nearest such frequency:
    </p>
    <ManualMath display tex="f_{\mathrm{snap}}=\frac{f_s}{N}\,\operatorname{round}\!\Big(\frac{f\,N}{f_s}\Big)" />
    <p>
      The frequency you typed stays in the field. The grey figure beneath it is <ManualMath tex="f_{\mathrm{snap}}" />.
      A tone that is not coherent leaks into its neighbours, and the window decides how far. That is why the skirt of a
      harmonic is summed over several bins.
    </p>

    <h3>5. Averaging</h3>
    <p>
      The averager works on a power-like quantity. It never averages dB values, which would bias the mean. With
      <ManualMath tex="S_i" /> the spectrum of record <ManualMath tex="i" /> and <ManualMath tex="M" /> the Averages
      setting:
    </p>
    <ManualMath display tex="\textbf{Linear:}\ \ \bar S=\frac1M\sum_{i=n-M+1}^{n} S_i\qquad\textbf{Exponential:}\ \ \bar S_n=\bar S_{n-1}+\alpha\,(S_n-\bar S_{n-1}),\ \ \alpha=\frac{2}{M+1}" />
    <p>
      Averaging does not change the mean level of a steady tone. It lowers the scatter of a noise bin. For a noise bin,
      the relative standard deviation of the averaged power falls as <ManualMath tex="1/\sqrt M" />. The visible floor
      settles toward the mean.
    </p>
    <p>
      <strong>Pacing a Single capture.</strong> Each average after the first waits for a fraction
      <ManualMath tex="h=\tfrac12" /> of a record of new signal. So <ManualMath tex="M" /> averages cost
    </p>
    <ManualMath display tex="T_{\mathrm{single}}\approx\big[\,1+(M-1)\,h\,\big]\,T+t_{\mathrm{delay}}" />
    <p>
      With <ManualMath tex="M=8" /> and <ManualMath tex="h=\tfrac12" /> that is <ManualMath tex="1+7\times 0.5=4.5" />
      records. At 65536 points and 48 kHz, <ManualMath tex="T=1.365\ \mathrm{s}" />, so about
      <ManualMath tex="6.1\ \mathrm{s}" /> plus the capture delay <ManualMath tex="t_{\mathrm{delay}}" />. That gives the
      6.5 s quoted above.
    </p>

    <h3>6. Levels and units</h3>
    <ManualMath display tex="L_{\mathrm{dBu}}=L_{\mathrm{dBV}}+2.218,\qquad P=\frac{V_{\mathrm{rms}}^{2}}{R_{\mathrm{load}}},\qquad L_{\mathrm{dBc}}=20\log_{10}\frac{V_n}{V_1}" />
    <p>
      0 dBu is 0.7746 V rms, which is why dBu reads 2.218 dB above dBV. Power needs the load, which is why a wrong load
      makes every power reading wrong. In the output-power level mode the target voltage is
      <ManualMath tex="V_{\mathrm{rms}}=\sqrt{P\,R_{\mathrm{load}}}" />.
    </p>
    <p>
      <strong>Set level.</strong> The generator level that reaches a target <ManualMath tex="T_{\mathrm{dBV}}" /> is found
      by measuring the DUT's gain and correcting. With <ManualMath tex="L_k" /> the generator level and
      <ManualMath tex="M_k" /> the DUT's measured output on pass <ManualMath tex="k" />:
    </p>
    <ManualMath display tex="G_k=M_k-L_k,\qquad L_{k+1}=T_{\mathrm{dBV}}-G_k,\qquad\text{stop when}\ \ |M_k-T_{\mathrm{dBV}}|\le 0.5\ \mathrm{dB}" />
    <p>
      Every level box is shifted by the same offset, so the stimulus is scaled and not replaced. The shape, the tone
      spacing and the crest factor survive. An IMD pair keeps the ratio its standard names.
    </p>

    <h3>7. Noise density, band RMS and the noise chips</h3>
    <p>
      Let <ManualMath tex="B" /> be the set of bins in the measurement band. The RMS of everything in the band follows
      from Parseval. The noise density is the mean PSD over the bins that the SNR exclusions leave in:
    </p>
    <ManualMath display tex="V_{\mathrm{band}}=\sqrt{\sum_{k\in B} S_{xx}(f_k)\,\Delta f},\qquad \hat N=\frac{1}{|B'|}\sum_{k\in B'} S_{xx}(f_k)\quad[\mathrm{V^2/Hz}]" />
    <p>
      <ManualMath tex="B'" /> is <ManualMath tex="B" /> without the fundamental's half-octave notch and without each
      harmonic's lobe. The density in decibels, and its input-referred forms, are
    </p>
    <ManualMath display tex="L_{\mathrm{dBV/\sqrt{Hz}}}=10\log_{10}\hat N,\qquad L_{\mathrm{dBV/\sqrt{Hz}}}\big|_{\text{a bin}}=L_{\mathrm{dBV}}-10\log_{10}\mathrm{ENBW}_{\mathrm{Hz}}" />
    <ManualMath display tex="e_n=10^{(L_{\mathrm{dBV/\sqrt{Hz}}}-G_{\mathrm{DUT}})/20}\quad[\mathrm{V/\sqrt{Hz}}]" />
    <p>Three worked checks, all from this page:</p>
    <ul>
      <li>
        Hann at 65536 points and 192 kHz has <ManualMath tex="\mathrm{ENBW}=1.5\times 2.93=4.39\ \mathrm{Hz}" />. That is
        <ManualMath tex="10\log_{10}4.39=6.4" /> dB, the "about −6.4 dB" in the Display panel.
      </li>
      <li>
        A flat floor of −150 dBV/√Hz over 20 Hz – 20 kHz integrates to
        <ManualMath tex="-150+10\log_{10}(19\,980)=-107\ \mathrm{dBV}" />.
      </li>
      <li>
        −150 dBV/√Hz is <ManualMath tex="10^{-150/20}=31.6\ \mathrm{nV/\sqrt{Hz}}" /> at 0 dB gain. Through 20 dB of gain
        it is 3.16 nV/√Hz.
      </li>
    </ul>

    <h3>8. THD, THD+N, SNR and SINAD</h3>
    <p>
      With <ManualMath tex="V_n" /> the measured level of harmonic <ManualMath tex="n" /> (the fundamental is
      <ManualMath tex="n=1" />), and <ManualMath tex="\mathcal N" /> the fundamental's notch from
      <ManualMath tex="f_1\,2^{-1/2}" /> to <ManualMath tex="f_1\,2^{+1/2}" />:
    </p>
    <ManualMath display tex="\mathrm{THD}=\frac{\sqrt{\sum_{n=2}^{H}V_n^{2}}}{V_1},\qquad \mathrm{THD{+}N}=\frac{\sqrt{\sum_{k\in B\setminus\mathcal N}S_{xx}(f_k)\,\Delta f}}{V_1}" />
    <ManualMath display tex="\mathrm{SNR}=\frac{V_1}{\sqrt{\sum_{k\in B\setminus(\mathcal N\cup\mathcal H)}S_{xx}(f_k)\,\Delta f}},\qquad \mathrm{SINAD_{dB}}=-20\log_{10}(\mathrm{THD{+}N})" />
    <p>
      <ManualMath tex="\mathcal H" /> is the ±3-bin lobe of each harmonic. THD+N notches the fundamental's bins out of
      the PSD sum. It does not subtract <ManualMath tex="V_1^2" />. A subtraction can go negative from rounding and hide
      bugs. A notch only ever removes bins that are really there. N+D is the numerator of THD+N in volts. N−D is the
      numerator of 1/SNR.
    </p>
    <p>
      <strong>Why these read n/a for more than one tone.</strong> Every one of these treats one tone as the signal.
      Every other line in the band is counted as noise and distortion. In SMPTE's pair the 7 kHz tone sits 12.04 dB
      under the 60 Hz one. If the 7 kHz tone is taken as the signal, the louder 60 Hz tone is counted as noise:
    </p>
    <ManualMath display tex="\frac{V_{60}}{V_{7000}}=10^{12.04/20}\approx 4\ \Rightarrow\ \mathrm{THD{+}N}\approx 400\,\%\ \ (\text{the bench read }399.8\,\%),\qquad \mathrm{SNR}=-12.04\ \mathrm{dB}" />
    <p>
      The arithmetic is right and the number is meaningless on a healthy analyzer, so the chips read <code>n/a</code>.
    </p>

    <h3>9. Weighting</h3>
    <p>
      A weighting is a gain curve <ManualMath tex="W(f)" />. It is applied as a power gain to a copy of the averaged PSD.
      Only the noise integrals read the copy. The fundamental, the harmonics, THD and IMD stay on the unweighted PSD.
    </p>
    <ManualMath display tex="S^{w}_{xx}(f_k)=|W(f_k)|^{2}\,S_{xx}(f_k),\qquad \mathrm{THD{+}N}_{w}=\frac{\sqrt{\sum_{k\in B\setminus\mathcal N}S^{w}_{xx}(f_k)\,\Delta f}}{V_1}" />
    <p>
      The reference <ManualMath tex="V_1" /> stays unweighted. That is the QA40x's convention, and it is why every
      standard curve is 0 dB at 1 kHz. For reference, the A weighting of IEC 61672 is
    </p>
    <ManualMath display tex="R_A(f)=\frac{12194^{2}\,f^{4}}{(f^{2}+20.6^{2})\,\sqrt{(f^{2}+107.7^{2})(f^{2}+737.9^{2})}\,(f^{2}+12194^{2})},\qquad A(f)=20\log_{10}R_A(f)+2.00\ \mathrm{dB}" />
    <p>
      A user table holds <ManualMath tex="(f_i,\,a_i)" /> pairs, where a positive <ManualMath tex="a_i" /> is attenuation. Its
      gain is <ManualMath tex="-a_i" /> dB. It is interpolated linearly in dB over <ManualMath tex="\log f" /> and held
      constant outside the table. A ticked slot multiplies with the standard curve, which means adding in dB.
    </p>

    <h3>10. Excluding mains hum</h3>
    <p>
      The mains lines are at <ManualMath tex="f_m,\,2f_m,\,3f_m,\dots" />. Each line is removed with a half-width equal to
      the DC guard, <ManualMath tex="k_{\min}" /> from section 2: ±5 bins under Hann and ±7 under Kaiser 7. The test is
      done in constant time from the arithmetic, never from a list of ranges.
    </p>
    <p>
      The two kinds of figure need different arithmetic to survive the exclusion. With <ManualMath tex="E" /> the
      excluded set and <ManualMath tex="\hat N_{\mathrm{inc}}" /> the mean density over the bins that were kept:
    </p>
    <ManualMath display tex="V_{\mathrm{band}}^{2}=\sum_{k\in B\setminus E}S_{xx}(f_k)\,\Delta f\;+\;\hat N_{\mathrm{inc}}\,|E|\,\Delta f,\qquad \hat N=\hat N_{\mathrm{inc}}\ \ \text{(unbiased by the exclusion)}" />
    <p>
      The density is a mean, so the excluded bins leave the numerator and the denominator together. It costs nothing. The
      band RMS is a total, so removing bins also removes the noise under them. The second term puts it back. At 1.46 Hz
      bins, 50 Hz lines eleven bins wide, up to 20 kHz, are about 400 lines × 11 bins, which is a third of the band. Left
      empty, the band RMS would read <ManualMath tex="10\log_{10}(0.68)=-1.7\ \mathrm{dB}" /> low.
    </p>
    <p>
      Scaling the integral by bins over included bins looks equivalent and is not. It inflates anything that is not flat.
      A 0.0707 V tone read 0.0800 V with 22 % of the bins excluded. Filling with the noise density leaves the tone's power
      exactly where it was.
    </p>
    <p>
      The measured fundamental is never excluded, even where it lands on a mains line. On a 50 Hz bench a 1 kHz tone is the
      20th harmonic, 0.34 of a bin from that line. Excluding it read a −6 dBV tone at −100.6 dBV, a 94 dB error.
    </p>

    <h3>11. The Mean trace</h3>
    <p>
      One drawn column covers <ManualMath tex="N_c" /> bins. The max trace draws the largest of them. The Mean trace draws
      the power mean, converted to a level afterwards:
    </p>
    <ManualMath display tex="P_{\mathrm{col}}=\frac1{N_c}\sum_{k\in\text{column}}S_{xx}(f_k),\qquad \text{a tone in one lobe reads}\ \ 10\log_{10}N_c\ \ \text{lower}" />
    <p>
      With <ManualMath tex="N_c=33" /> that is <ManualMath tex="10\log_{10}33=15.2\ \mathrm{dB}" />. The mean is a power
      mean on purpose. It is the only average that lands at the true noise level. For exponentially distributed noise bins,
      the maximum of a few hundred sits above their mean, which is why the drawn floor reads 2 to 4 dB worse than the
      density chip.
    </p>

    <h3>12. Intermodulation</h3>
    <p>
      Both tones and every product are measured with the same peak search, skirt sum and floor subtraction as THD. The
      products are formed from the <em>located</em> tone bins, in whole bins, so a snapped tone never puts a product
      between bins. A product outside the band limit is left out, never counted as zero.
    </p>
    <p><strong>SMPTE / DIN</strong> reads the sidebands of the high tone <ManualMath tex="f_2" />, against that tone:</p>
    <ManualMath display tex="\mathrm{IMD}_{\mathrm{SMPTE}}=\frac{\sqrt{\sum_{n=1}^{n_{\max}}\big(V_{f_2-nf_1}^{2}+V_{f_2+nf_1}^{2}\big)}}{V_{f_2}}" />
    <p><strong>CCIF / ITU-R</strong> reads the difference products, against the RMS sum of both tones:</p>
    <ManualMath display tex="\mathrm{IMD}_{\mathrm{CCIF}}=\frac{\sqrt{\sum_{m+n\le n_{\max}}V_{|mf_1-nf_2|}^{2}}}{\sqrt{V_{f_1}^{2}+V_{f_2}^{2}}}" />
    <p>
      The defaults are <ManualMath tex="n_{\max}=5" /> for SMPTE and <ManualMath tex="n_{\max}=3" /> for CCIF. Check it on
      DIM's 3.15 + 15 kHz. SMPTE gives <ManualMath tex="15\pm 3.15\,n" /> for <ManualMath tex="n=1\dots4" />: 11.85, 18.15,
      8.7, 21.3, 5.55, 24.45, 2.4 and 27.6 kHz. That is the eight products. (For <ManualMath tex="n=5" />, 15 − 15.75 is
      below zero and 30.75 kHz is above the preset's 30 kHz limit.) CCIF at order 3 gives
      <ManualMath tex="|3.15-15|=11.85" />, <ManualMath tex="|2\times3.15-15|=8.7" /> and
      <ManualMath tex="|3.15-2\times15|=26.85" /> kHz. That is the three products.
    </p>
    <p>
      <strong>Levels are sine-equivalent.</strong> Two tones of amplitudes <ManualMath tex="A_1" /> and
      <ManualMath tex="A_2" /> peak at <ManualMath tex="A_1+A_2" />. The sine-equivalent level
      <ManualMath tex="A" /> is the single sine with that same peak. A preset splits it by its ratio:
    </p>
    <ManualMath display tex="4{:}1:\ \ A_1=0.8A,\ A_2=0.2A\ \ (-1.94\ \mathrm{dB},\ -13.98\ \mathrm{dB});\qquad 1{:}1:\ \ A_1=A_2=0.5A\ \ (-6.02\ \mathrm{dB})" />
    <p>
      The CCIF reference is the RMS sum of both tones, because that is what the QA403 tutorial computes by hand. Other
      analyzers reference one tone (+3 dB on the figure) or the arithmetic sum (−3 dB). Tones closer than 8 bins return no
      number. At that spacing a sideband's skirt sits inside the carrier's own window lobe, and the window would be read as
      IMD.
    </p>

    <h3>13. The multitone figure</h3>
    <p>
      With the comb's own bins set aside, each gap <ManualMath tex="g" /> between adjacent tones holds distortion plus
      noise. The reference is the comb's total RMS, and TD+N is the power sum of every resolved gap:
    </p>
    <ManualMath display tex="V_{\mathrm{comb}}=\sqrt{\sum_i V_i^{2}},\qquad D{+}N_g=\sqrt{\sum_{k\in g}S_{xx}(f_k)\,\Delta f},\qquad \mathrm{TD{+}N}=\frac{\sqrt{\sum_{g\ \mathrm{resolved}}D{+}N_g^{2}}}{V_{\mathrm{comb}}}" />
    <p>
      The tones add in phase, so the comb's peak can be as large as the sum of its tone amplitudes. For
      <ManualMath tex="N_t" /> equal tones the crest factor can reach
    </p>
    <ManualMath display tex="\frac{V_{\mathrm{peak}}}{V_{\mathrm{rms}}}=\sqrt{2N_t}\ \ ,\qquad\text{for example}\ \ 24\ \text{tones at}\ -6\ \mathrm{dBV}:\ \ 0.501\times\sqrt{48}=3.47\ \mathrm{V}" />
    <p>
      That is why a loud comb clips the simulated ADC and reads TD+N of −22.8 dB on both channels. It is crest factor, not
      a bug.
    </p>

    <h3>14. The shapes, the burst and the slew limit</h3>
    <p>
      <strong>Period.</strong> A square or triangle is built from a whole, even number of samples
      <ManualMath tex="M" /> per cycle, so the played frequency is
    </p>
    <ManualMath display tex="M=2\,\operatorname{round}\!\Big(\frac{f_s}{2f}\Big),\qquad f_{\mathrm{played}}=\frac{f_s}{M},\qquad f_{\max}=\frac{f_s}{4}\ \ (M=4)" />
    <p>
      For 10 kHz at 192 kHz, <ManualMath tex="M=2\operatorname{round}(9.6)=20" />, so 9.6 kHz. At 48 kHz,
      <ManualMath tex="M=2\operatorname{round}(2.4)=4" />, so 12 kHz. An odd <ManualMath tex="M" /> would put the extra
      sample on one half and add a DC offset and even harmonics to a waveform that should have neither. An exactly periodic
      sampled sequence folds every harmonic above Nyquist back onto an odd harmonic of the same fundamental.
    </p>
    <p><strong>Harmonic ladders.</strong> With <ManualMath tex="n" /> the harmonic number, relative to the fundamental:</p>
    <ManualMath display tex="\text{square (odd }n\text{)}:\ \frac1n,\quad \text{triangle (odd }n\text{)}:\ \frac1{n^{2}},\quad \text{sawtooth (all }n\text{)}:\ \frac1n,\quad \text{pulse, duty }d:\ \frac{|\sin(n\pi d)|}{n\,|\sin(\pi d)|}" />
    <p>
      In dBc, <ManualMath tex="20\log_{10}(1/3)=-9.5" /> for the square's H3, and
      <ManualMath tex="20\log_{10}(1/9)=-19.1" /> for the triangle's H3. A pulse has a null wherever
      <ManualMath tex="n\,d" /> is a whole number. A quarter-duty pulse has no H4, H8 or H12. The THD of the ideal shapes,
      summing every harmonic, is
    </p>
    <ManualMath display tex="\text{square}:\ \sqrt{\tfrac{\pi^{2}}8-1}=48.3\,\%,\qquad \text{triangle}:\ \sqrt{\tfrac{\pi^{4}}{96}-1}=12.1\,\%,\qquad \text{sawtooth}:\ \sqrt{\tfrac{\pi^{2}}6-1}=80.3\,\%" />
    <p>
      These are the "around 48 %", 12 % and 80 % quoted earlier. The panel's THD chip sums only a dozen harmonics, so it
      reads lower, around 44 % for the square.
    </p>
    <p>
      <strong>Crest factors and DC.</strong> The level is the rms. The peak is the rms times the crest factor: 1 for a
      square or pulse, <ManualMath tex="\sqrt3=1.73" /> for a triangle or sawtooth, <ManualMath tex="\sqrt2=1.41" /> for a
      sine. A bipolar pulse of duty <ManualMath tex="d" /> has a mean of
    </p>
    <ManualMath display tex="\overline{v}=(2d-1)\,V_{\mathrm{peak}}\ \ \Rightarrow\ \ d=25\,\%:\ -0.5\,V_{\mathrm{peak}},\qquad d=10\,\%:\ -0.8\,V_{\mathrm{peak}}" />
    <p>
      <strong>Tone burst.</strong> With <ManualMath tex="c_{\mathrm{on}}" /> cycles on and
      <ManualMath tex="c_{\mathrm{off}}" /> off, the duty and the rates are
    </p>
    <ManualMath display tex="D=\frac{c_{\mathrm{on}}}{c_{\mathrm{on}}+c_{\mathrm{off}}},\qquad f_{\mathrm{rep}}=\frac{f}{c_{\mathrm{on}}+c_{\mathrm{off}}},\qquad V_{\mathrm{rms,\,overall}}=V_{\mathrm{carrier}}\sqrt D,\qquad \text{carrier line}=20\log_{10}D" />
    <p>
      For 5 cycles on and 20 off, <ManualMath tex="D=0.2" />. The overall rms is
      <ManualMath tex="10\log_{10}0.2=-7\ \mathrm{dB}" /> and the carrier line is
      <ManualMath tex="20\log_{10}0.2=-14\ \mathrm{dB}" />, with the rest of the energy in sidebands at multiples of
      <ManualMath tex="f_{\mathrm{rep}}" />.
    </p>
    <p>
      <strong>Slew rate.</strong> The steepest slope of a sine of peak <ManualMath tex="V_{\mathrm{peak}}" /> and frequency
      <ManualMath tex="f" /> is
    </p>
    <ManualMath display tex="\left.\frac{dv}{dt}\right|_{\max}=2\pi f\,V_{\mathrm{peak}}" />
    <p>
      A slew-limited DUT stops following a sine once this exceeds its slew rate. The frequency where distortion takes off
      at a given amplitude therefore bounds the slew rate. That is the power-bandwidth measurement. A square's own edge is
      limited by the DAC's 86 kHz corner, a rise time of about 4 µs, against a sample interval of
      <ManualMath tex="1/192\,000=5.2\ \mu\mathrm{s}" />.
    </p>

    <h3>15. Finding the fundamental, and when it disagrees</h3>
    <p>
      The search for the fundamental starts at a floor frequency, so that hum is not mistaken for the tone. The floor is
      lowered under a tone that is below it:
    </p>
    <ManualMath display tex="f_{\mathrm{search,\,min}}=\min\!\Big(200\ \mathrm{Hz},\ \frac{f_{\mathrm{tone}}}{2}\Big)" />
    <p>
      The Freq Hz tile is marked when the measured frequency disagrees with the generator's by more than an allowance that
      is generous on purpose:
    </p>
    <ManualMath display tex="|f_{\mathrm{measured}}-f_{\mathrm{generator}}|\ \gt\ \max\!\big(0.01\,f_{\mathrm{generator}},\ 2\,\Delta f\big)" />
    <p>
      The two-bin floor matters. Half a bin of legitimate rounding is 2.3 % of a coarse FFT's bin.
    </p>
    <p>
      A harmonic's frequency is marked when the located peak is not where the order should be. Both are multiples of the bin
      size, so the difference is a whole number of bins, at most the search width:
    </p>
    <ManualMath display tex="\hat k_n-n\,k_1\in\{\pm1,\pm2\}\ \ \Rightarrow\ \ \text{mark}" />
    <p>
      <strong>The USB-frame comb.</strong> A DAC that damages one sample per 1 ms USB frame puts lines at
      <ManualMath tex="j\times 999.98\ \mathrm{Hz}" />. Against a tone at 999.02 Hz, a line sits 0.62 bins from H2 and 1.88
      bins from H6 at 2.93 Hz bins, inside the search window. The distortion rows then read a flat comb. A tone moved off a
      round kilohertz, such as 1234.5 Hz, separates the two. The comb stays at multiples of 999.98 Hz. The harmonics move
      with the tone.
    </p>

    <h3>16. The oscilloscope residual</h3>
    <p>
      The residual removes the fundamental in the time domain. A sine is fitted to the end of the record by least squares,
      with the frequency refined so that an unsnapped tone also cancels:
    </p>
    <ManualMath display tex="x[n]\approx a\cos(2\pi f n/f_s)+b\sin(2\pi f n/f_s)+c,\qquad r[n]=x[n]-\big(a\cos(\cdot)+b\sin(\cdot)+c\big)" />
    <p>
      The amplitude is <ManualMath tex="\sqrt{a^{2}+b^{2}}" /> and the offset is <ManualMath tex="c" />. Without the
      frequency refinement, a tone half a bin off drifts by <ManualMath tex="\pi" /> radians over the record. The residual
      would then be a fundamental-sized error. The fit is bounded to the end of the record. That is better than fitting the
      whole record. It tracks slow wander where the subtraction happens.
    </p>

    <h3>17. Decimation: what the chart draws</h3>
    <p>
      Decimation is a display step and nothing else. The stored spectrum holds all
      <ManualMath tex="N/2+1" /> bins at 0.01 dB. The chart draws about 1600 columns, each the minimum and maximum of the
      bins it covers. A zoom spends the same 1600 columns on the window, until one column holds one bin and the band
      collapses to the raw FFT.
    </p>
  </div>
</template>
