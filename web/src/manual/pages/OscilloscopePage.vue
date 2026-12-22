<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// The path one capture takes, from the stream to the chart and the readings.
const captureFlow = `flowchart TD
  A["Analyzer streams samples<br/>all the time"] --> B["Capture buffer<br/>keeps the newest samples"]
  B --> C["Trigger scanner<br/>walks the new samples"]
  C --> D["Trigger found:<br/>cut one record out of the buffer"]
  D --> E["Combine: average or envelope"]
  E --> F["Display path:<br/>subtract the record's mean"]
  F --> G["Chart, readings, cursors, mask"]`

// Which trigger kind to pick for which fault.
const whichTrigger = `flowchart TD
  A["What do you want to catch?"] --> B{"A normal repeating wave?"}
  B -->|Yes| C["Edge"]
  B -->|No| D{"A pulse that is too narrow or too wide?"}
  D -->|Yes| E["Pulse width"]
  D -->|No| F{"The signal leaves or enters a band?"}
  F -->|Yes| G["Window"]
  F -->|No| H{"The signal stops?"}
  H -->|Yes| I["Dropout"]
  H -->|No| J{"A pulse that never reaches the far level?"}
  J -->|Yes| K["Runt"]
  J -->|No| L["Chirp, noise or comb from the generator: Source Stimulus"]`

// What one run mode does with the records.
const runModes = `flowchart TD
  A["Run mode"] --> B["Auto: trigger, or draw anyway after the timeout"]
  A --> C["Normal: trigger, or wait for ever"]
  A --> D["Single: one record, then hold"]
  A --> E["Roll: no trigger, newest window"]`

// Why a reading is not taken from the picture.
const readingFlow = `flowchart TD
  A["Samples of the window on screen"] --> B["Analyzer measures the readings<br/>on the samples at full resolution"]
  A --> C["Chart draws min and max<br/>per pixel column"]
  B --> D["Selected measurements table"]
  C --> E["Picture only"]`

// Everything the displayed trace goes through, in order. The Advanced section derives each step.
const displayChain = `flowchart TD
  A["Samples in volts"] --> B["Mean of the record removed"]
  B --> C["Column slices: min and max per pixel<br/>or raw samples when zoomed in"]
  C --> D["Drawing: lines, sin(x)/x or dots"]
  B --> E["Readings, cursors and math<br/>on the samples themselves"]`
</script>

<template>
  <div>
    <h1>Oscilloscope</h1>

    <p>
      This screen shows the <strong>waveform</strong> itself, against time. It takes a triggered capture of up
      to one second and draws it as it was sampled.
    </p>
    <p>
      The other screens answer a question about a signal: how much distortion, how flat, how quiet. This
      screen shows you the signal. Use it when the question is <em>what is it doing</em>:
    </p>
    <ul>
      <li>clipping on one half of the wave;</li>
      <li>ringing after an edge;</li>
      <li>a burst of hum once a second;</li>
      <li>a transient that no average survives.</li>
    </ul>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-oscilloscope')">
        the wiring diagram
      </button>
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Record</td>
          <td>One captured stretch of the signal. A record is what the chart draws and the readings measure.</td>
        </tr>
        <tr>
          <td>Trigger</td>
          <td>The rule that decides where a record starts. The moment it fires is time zero, t = 0.</td>
        </tr>
        <tr>
          <td>Pre-trigger</td>
          <td>The part of the record that comes before the trigger. It is shown at negative times.</td>
        </tr>
        <tr>
          <td>Timebase, Time/div</td>
          <td>How much time one horizontal square (a <strong>division</strong>) is worth. The record is ten divisions wide.</td>
        </tr>
        <tr>
          <td>V/div</td>
          <td>How many volts one vertical division is worth. The plot is eight divisions tall.</td>
        </tr>
        <tr>
          <td>Graticule</td>
          <td>The grid of divisions behind the trace. You read a scope by counting its squares.</td>
        </tr>
        <tr>
          <td>Sample</td>
          <td>One measured voltage. At 192 kS/s (192 000 samples per second) a sample arrives every 5.2 µs.</td>
        </tr>
        <tr>
          <td>Nyquist</td>
          <td>Half the sample rate. It is the highest frequency a sampled signal can hold.</td>
        </tr>
        <tr>
          <td>Level</td>
          <td>The voltage the trigger compares the signal with.</td>
        </tr>
        <tr>
          <td>Hysteresis</td>
          <td>A small band round the level. The signal must leave the band before the trigger can fire again. It stops noise from firing the trigger twice.</td>
        </tr>
        <tr>
          <td>Holdoff</td>
          <td>A dead time after each trigger, during which the trigger cannot fire.</td>
        </tr>
        <tr>
          <td>DUT</td>
          <td>Device under test: the gear you measure.</td>
        </tr>
        <tr>
          <td>dBV, rms</td>
          <td>
            dBV is a level in decibels against 1 volt rms. Rms (root mean square) is the steady voltage that
            carries the same power.
          </td>
        </tr>
        <tr>
          <td>Pk-Pk</td>
          <td>Peak to peak: the distance from the highest sample to the lowest.</td>
        </tr>
        <tr>
          <td>Persistence</td>
          <td>Keeping many records on screen at once. The more often the trace passes a spot, the brighter that spot.</td>
        </tr>
        <tr>
          <td>Reference trace</td>
          <td>A stored capture drawn behind the live trace so that you can compare the two.</td>
        </tr>
        <tr>
          <td>Mask</td>
          <td>A band round a reference trace. A record passes if it stays inside the band.</td>
        </tr>
        <tr>
          <td>Lissajous figure</td>
          <td>The shape you get when you plot one signal against another. The X–Y view draws one.</td>
        </tr>
        <tr>
          <td>FFT</td>
          <td>
            A calculation that splits a recording into its frequencies. See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Take a first capture</h2>
    <p>You need a trigger level, a stimulus and the <strong>Run</strong> button. Nothing else is needed.</p>
    <ol>
      <li>Wire the generator output to the left input, as the wiring diagram shows.</li>
      <li>Open <strong>Generator</strong> on the icon rail. Check that the <strong>L</strong> button under <strong>Play on</strong> is lit.</li>
      <li>Open <strong>Trigger</strong>. The defaults are <strong>Auto</strong>, <strong>Left</strong>, <strong>Edge</strong>, <strong>Rising</strong> and a level of 0 V. Keep them.</li>
      <li>Press <strong>Single</strong> in the measurement bar. The analyzer plays the tone and holds one record on screen.</li>
      <li>Press <strong>Autoset</strong>. It frames the trace and sets the timebase to about five cycles. It also puts the trigger level in the middle of the signal.</li>
      <li>Press <strong>Run</strong> to capture again and again. Press <strong>Stop</strong> to end the run.</li>
    </ol>
    <p>
      A new scope measurement starts on a 20 ms record at 192 kS/s with 25 % pre-trigger. The left input is
      captured and the right is not. The generator plays a tone at −6 dBV on the left output. You type 1 kHz, and <strong>Snap to bin</strong> (on by default) moves it to 996.1 Hz.
    </p>

    <h2>What is on this screen</h2>
    <p>
      Here is every function of the screen as a map of the sections below. You touch none of it to take a
      capture. The rest is for when the picture raises a question.
    </p>

    <ManualShot
      shot="oscilloscope-screen"
      :width="1354"
      :height="700"
      alt="The oscilloscope screen after a capture of a 1 kHz tone: the status strip, the toolbar with four step buttons, the legend row with three readings, the zoom bar, the plot and the closed results drawer."
      caption="The screen after a Single capture of the default tone: 1 kHz at −6 dBV through the Straight wire DUT."
    />

    <h3>The icon rail</h3>
    <p>
      The settings are on the <strong>icon rail</strong> at the left of the chart. A panel opens over the
      chart. You can pin it beside the chart, and the chart then makes room. Press <strong>Alt</strong> and a
      digit from 1 to 8 to open a button. (The <strong>Panel shortcuts</strong> setting in Configuration switches Alt to Ctrl.)
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Group</th><th>Item</th><th>What it holds</th></tr>
      </thead>
      <tbody>
        <tr>
          <td rowspan="5">Setup</td>
          <td>Generator</td>
          <td>The stimulus this screen plays. It is kept apart from the FFT screen's generator.</td>
        </tr>
        <tr>
          <td>Acquire</td>
          <td>Sample rate, Time/div, Pre-trigger (%) and the captured channels. The <strong>Record</strong> panel is under it.</td>
        </tr>
        <tr>
          <td>Trigger</td>
          <td>Mode, Records, Source, Kind, Slope, Level, Hysteresis, Holdoff, Trigger coupling and Auto timeout.</td>
        </tr>
        <tr>
          <td>Filters</td>
          <td>A filter patch in the stimulus. It filters what the DUT is driven with.</td>
        </tr>
        <tr>
          <td>Mask</td>
          <td>The pass/fail mask: <strong>Compare against the reference</strong> and its two tolerances.</td>
        </tr>
        <tr>
          <td rowspan="3">View</td>
          <td>Vertical</td>
          <td>V/div and Centre (V), each with an Autoscale button.</td>
        </tr>
        <tr>
          <td>Math</td>
          <td>Math 1 and Math 2, and each math channel's own vertical scale.</td>
        </tr>
        <tr>
          <td>Display</td>
          <td>The view (Y–T or X–Y), Channels, Drawing, Show, Persistence and Cursors.</td>
        </tr>
      </tbody>
    </table>

    <h3>The measurement bar</h3>
    <p>
      The bar above the chart has <strong>Autoset</strong>, <strong>Force trigger</strong>,
      <strong>Run</strong>, <strong>Single</strong> and <strong>Stop</strong> beside the measurement's name.
      After them come <strong>Save</strong>, <strong>Save as…</strong>, <strong>Save waveform</strong>,
      <strong>Clear</strong>, <strong>Screenshot</strong> and <strong>Report…</strong>.
    </p>
    <ManualShot
      shot="ui-measurement-bar-scope"
      :width="1354"
      :height="56"
      alt="The measurement bar of the oscilloscope: Autoset, Force trigger, Run, Single and Stop, and Save waveform."
      caption="The oscilloscope's measurement bar."
    />

    <h3>The chart card</h3>
    <p>Above the plot, the chart card has three rows.</p>
    <ul>
      <li>
        The <strong>status strip</strong> says whether the scope is running. It also shows what the trigger is doing (Armed, Ready, Trig'd, Auto, Scan or Stop). And it shows any flag on the record on screen: averaged, untriggered, the mask verdict. At the right are the time window and the record length.
      </li>
      <li>
        The <strong>toolbar</strong> carries the four knobs you turn most: <strong>Time/div</strong>,
        <strong>V/div</strong>, <strong>Centre (V)</strong> and <strong>Trig level (V)</strong>. Each has a
        <strong>−</strong> and a <strong>+</strong>. Time/div and V/div open the 1-2-5 grid behind the value.
        You type into Centre and Trig level. Centre moves one division a press. The trigger level moves a tenth
        of a division. After the knobs come <strong>Y–T</strong> and <strong>X–Y</strong>, the two cursor buttons, <strong>Autofit</strong>, the zoom buttons and <strong>View</strong>. View holds
        Drawing, the Show switches, Persistence, and the cursors' style and mode.
      </li>
      <li>
        The <strong>legend row</strong> starts with <strong>Show</strong> and the <strong>L</strong> and
        <strong>R</strong> switches. Then come <strong>Math 1</strong> and <strong>Math 2</strong> (click one to
        open the Math panel). Next is a chip for each selected measurement, with its ✕, and a <strong>+</strong>
        to add more. Last is a chip for each stored capture that you ticked in History. A small sample of a line
        sits before L, R, each Math chip and each stored capture. Click it to change that line's colour. See
        <em>Line colours</em> under <em>The chart</em>.
      </li>
    </ul>
    <p>The zoom bar sits under the legend row. The plot comes next, and the results drawer is under it.</p>

    <h3>The results drawer</h3>
    <p>
      The drawer under the chart has five tabs: <strong>Selected measurements</strong>,
      <strong>Reading over time</strong>, <strong>Annotations</strong>, <strong>Notes</strong> and
      <strong>History</strong>. Press a tab to open it. Press it again to close it.
    </p>

    <h3>Everything the screen can do</h3>
    <h4>Acquisition</h4>
    <ul>
      <li>
        <strong>Sample rate:</strong> 48, 96 or 192 kS/s on a QA403. 384 kS/s is possible with the
        experimental setting (input only, so the generator stands down). A sound card offers whatever the card
        offers.
      </li>
      <li>
        <strong>Timebase:</strong> 2 µs/div to 100 ms/div on a 1-2-5 ladder. Step it with
        <strong>−</strong> and <strong>+</strong>, or pick it from the grid behind the value. The record is
        ten divisions of it, so 20 µs to 1 s.
      </li>
      <li><strong>Channels:</strong> capture the left input, the right, or both.</li>
      <li>
        <strong>Run modes:</strong> <strong>Auto</strong> draws something whether or not the trigger fires.
        <strong>Normal</strong> waits for a trigger. <strong>Single</strong> takes one record.
        <strong>Roll</strong> has no trigger and scrolls the newest window past.
      </li>
      <li>
        <strong>Records:</strong> <strong>Normal</strong>, <strong>Average</strong> or <strong>Envelope</strong>. Average takes ×2 to ×256, with records aligned to a fraction of a sample first. Envelope is the band that every record since the reset has stayed inside.
      </li>
      <li><strong>Pre-trigger:</strong> 0 to 100 % of the record. Type it, or drag it on the chart's top edge.</li>
    </ul>
    <h4>Trigger</h4>
    <ul>
      <li>
        <strong>Five kinds:</strong> <strong>Edge</strong>, <strong>Pulse width</strong> (the glitch trigger), <strong>Window</strong> (into or out of a band), <strong>Dropout</strong> (fires when the signal stops) and <strong>Runt</strong> (an edge that stops short).
      </li>
      <li>
        <strong>Source:</strong> either input, or <strong>Stimulus</strong>. Stimulus is the generator's own
        repeat. It has no jitter at all and holds a chirp or periodic noise still.
      </li>
      <li>
        <strong>Level</strong> (with a <strong>50 %</strong> button), <strong>Slope</strong>,
        <strong>Hysteresis</strong> and <strong>Holdoff</strong>. Some kinds add a second level or width bounds.
      </li>
      <li>
        <strong>Trigger state</strong> beside the run dot: Armed, Ready, Trig'd, Stop, Auto or Scan. The capture
        rate is on the chart's own header.
      </li>
    </ul>
    <h4>Views</h4>
    <ul>
      <li><strong>Y–T:</strong> the waveform against time.</li>
      <li>
        <strong>X–Y:</strong> one input against the other, with the phase, the correlation and the amplitude
        ratio under it.
      </li>
      <li>
        <strong>Zoom:</strong> drag a box on the plot, or drive the zoom bar under it. <strong>Back</strong>,
        <strong>Reset zoom</strong> and <strong>Set axis</strong> are the zoom buttons. Zoom far enough and the
        analyzer sends every sample instead of a thinned picture.
      </li>
      <li>
        <strong>Autofit</strong> frames what is drawn, reference traces included. <strong>Autoset</strong> sets
        the timebase from the measured frequency, plus the vertical scale and the trigger level. Each of the
        V/div and Time/div knobs has an <strong>Autoscale</strong> mode.
      </li>
    </ul>
    <h4>How the trace is drawn</h4>
    <ul>
      <li>
        <strong>Lines</strong>, <strong>sin(x)/x</strong> reconstruction, or <strong>Dots</strong>. Dots draws
        nothing the analyzer did not measure.
      </li>
      <li>
        A <strong>min/max band</strong> wherever one column covers more than one sample. Raw samples once the
        window is tight enough for the header to say <em>every sample drawn</em>.
      </li>
      <li><strong>Thick lines</strong>, <strong>Show data points</strong>, and a show/hide switch per channel.</li>
      <li>
        <strong>Persistence:</strong> keep the last 8, 32 or 128 records as a haze, or every one of them. Use the
        channel's own colour or a colour map.
      </li>
    </ul>
    <h4>Derived traces</h4>
    <ul>
      <li>
        <strong>Two math channels:</strong> A − B, A + B, A × B, A ÷ B, −A, dA/dt and ∫A dt. Each has its own
        axis and unit. The result is computed on the samples, not on the drawn columns. You choose the two
        sources for each channel.
      </li>
      <li>
        <strong>Residual:</strong> one sine is fitted to the window and subtracted. What is left is the
        distortion and the noise.
      </li>
      <li>
        <strong>Reference traces:</strong> any stored capture, drawn beside the live one. It is cut to the same
        window and read through the same display path.
      </li>
      <li>
        <strong>Pass/fail mask:</strong> a reference widened by a time and a level tolerance. A running tally
        and a verdict appear on the header.
      </li>
    </ul>
    <h4>Measurements</h4>
    <ul>
      <li>
        <strong>33 readings</strong> in four groups: Vertical (peaks, settled levels, averages, RMS and spread,
        shape), Horizontal (rate, widths, edges, peak times), Miscellaneous (area) and Channel delay. Each is
        taken off whichever trace you point it at.
      </li>
      <li>
        <strong>Statistics</strong> for each reading: count, mean, min, max, peak to peak and standard
        deviation, over the records this screen read.
      </li>
      <li>
        <strong>Trend</strong> and <strong>Distribution</strong> plots of one chosen reading. They separate a
        drift from a jump from an alternation.
      </li>
      <li>
        <strong>Cursors:</strong> a time pair and a level pair. The time pair also limits every reading to the stretch between the cursors. The level pair has a <strong>Track</strong> mode that follows the trace. They read Δt, ΔV
        and the slope between them.
      </li>
    </ul>
    <h4>The generator</h4>
    <ul>
      <li>
        A stimulus staged on this screen and kept apart from the FFT screen's. You can edit it while the run
        goes on. The kinds are tone, square, triangle, sawtooth, pulse, tone burst, DC, noise, multitone and a looped <code>.wav</code> file.
      </li>
    </ul>
    <h4>Keeping a capture</h4>
    <ul>
      <li>
        <strong>Save waveform</strong> stores the record as a result, with its settings and its notes. You can
        reopen it later under any display setting.
      </li>
      <li>
        <strong>Annotations</strong> on the Y–T view (a point, a region or a rule). A <strong>Screenshot</strong>. A <strong>PDF report</strong> that draws the view the measurement was last read in.
      </li>
      <li>
        Two flags on the header, where they apply. <strong>Spliced</strong> marks a damaged record. <strong>Untriggered</strong> marks a record that <strong>Auto</strong> forced because nothing crossed the level.
      </li>
    </ul>

    <h2>There is no trigger socket, and that is an advantage</h2>
    <p>
      A bench scope waits for an event and then starts recording. This analyzer streams all the time and never
      stops. So a capture is a <em>window chosen out of the stream</em>. The samples before the trigger were
      already in hand when it fired.
    </p>
    <p>That has three consequences:</p>
    <ul>
      <li>Pre-trigger costs nothing. <strong>100 %</strong> is a legal setting. A record that is all history is as cheap as one that is all future.</li>
      <li>The trigger is software. You can move it, re-level it and re-arm it on a capture that is already running. Nothing restarts.</li>
      <li>
        A capture is not a continuous recording cut into lengths. Each record is found and taken on its own.
        The stream between one record and the next carries on, and nothing captures it.
      </li>
    </ul>
    <p>
      The trigger is walked over the samples as they arrive. A record is whole once its post-trigger half has
      landed. Only then does the search for the next event begin.
    </p>

    <ManualDiagram
      :chart="captureFlow"
      label="Flowchart of one capture: the analyzer streams samples into the capture buffer, the trigger scanner walks the new samples, a trigger cuts one record out of the buffer, records are combined, the display path subtracts the mean, and the chart and readings are drawn."
      caption="How one record gets from the stream to the chart."
    />


    <h3>How often the picture changes</h3>
    <p>
      Samples arrive a <strong>block</strong> at a time. The capture advances once per block. So the analyzer
      finishes <strong>at most one record per block</strong>. The block is not a setting on this screen. It
      belongs to the device.
    </p>
    <ul>
      <li>
        On a <strong>QA403</strong>, the oscilloscope asks for blocks of a fixed <em>time</em>, about 21 ms.
        The number of frames follows the sample rate. The ceiling is the same at every rate up to 192 kS/s.
      </li>
      <li>
        A <strong>sound card</strong> delivers a fixed 1024 frames at every rate. Its block gets shorter as the
        rate rises.
      </li>
    </ul>

    <figure class="manual-figure">
      <svg viewBox="0 0 520 176" role="img" aria-label="A timeline in three rows. The top row is the continuous stream, divided into blocks of about 21 milliseconds. The middle row shows three triggered records taken out of it, each shorter than the spacing between them, with shaded pre-trigger history before each trigger and unrecorded stream in the gaps between them. The bottom row shows that only one of the three records reaches the chart.">
        <!-- The block grid, drawn again across the records row so a record is visibly not aligned
             to it. Two segments rather than one full-height line: the band between them carries
             the labels, and a guide through them strikes the words out. -->
        <line x1="138" y1="20" x2="138" y2="40" class="dashed tap" />
        <line x1="226" y1="20" x2="226" y2="40" class="dashed tap" />
        <line x1="314" y1="20" x2="314" y2="40" class="dashed tap" />
        <line x1="402" y1="20" x2="402" y2="40" class="dashed tap" />
        <line x1="138" y1="98" x2="138" y2="128" class="dashed tap" />
        <line x1="226" y1="98" x2="226" y2="128" class="dashed tap" />
        <line x1="314" y1="98" x2="314" y2="128" class="dashed tap" />
        <line x1="402" y1="98" x2="402" y2="128" class="dashed tap" />
        <!-- The stream -->
        <text x="50" y="12" class="muted">One continuous stream, delivered a block at a time</text>
        <rect x="50" y="20" width="440" height="20" />
        <line x1="50" y1="52" x2="138" y2="52" class="tap" />
        <line x1="50" y1="48" x2="50" y2="56" class="tap" />
        <line x1="138" y1="48" x2="138" y2="56" class="tap" />
        <text x="144" y="56" class="muted">one block &mdash; 21.3 ms on a QA403, 4096 frames at 192 kS/s</text>
        <!-- The records -->
        <text x="50" y="78" class="muted">A record is a triggered window out of it &mdash; 3840 frames for 20 ms</text>
        <text x="90" y="94" text-anchor="middle" class="muted">trigger</text>
        <text x="191" y="94" text-anchor="middle" class="muted">not captured</text>
        <line x1="191" y1="98" x2="191" y2="112" class="dashed tap" />
        <line x1="152" y1="112" x2="230" y2="112" class="dashed tap" />
        <rect x="70" y="100" width="20" height="26" fill="currentColor" fill-opacity="0.12" stroke="none" />
        <rect x="230" y="100" width="20" height="26" fill="currentColor" fill-opacity="0.12" stroke="none" />
        <rect x="330" y="100" width="20" height="26" fill="currentColor" fill-opacity="0.12" stroke="none" />
        <rect x="70" y="100" width="82" height="26" />
        <rect x="230" y="100" width="82" height="26" />
        <rect x="330" y="100" width="82" height="26" />
        <line x1="90" y1="96" x2="90" y2="130" />
        <line x1="250" y1="96" x2="250" y2="130" />
        <line x1="350" y1="96" x2="350" y2="130" />
        <!-- What reaches the chart -->
        <text x="271" y="142" text-anchor="middle" class="muted">replaced</text>
        <text x="371" y="142" text-anchor="middle" class="muted">replaced</text>
        <line x1="111" y1="130" x2="111" y2="148" />
        <line x1="107" y1="143" x2="111" y2="148" />
        <line x1="115" y1="143" x2="111" y2="148" />
        <rect x="70" y="150" width="82" height="18" />
        <text x="160" y="163" class="muted">one record on the chart, up to about thirty a second</text>
      </svg>
      <figcaption>
        The trigger is found as the samples go past, so the shaded pre-trigger history was already in hand
        when it fired. A record straddles the block grid freely. But no more than one of them can be finished
        per block.
      </figcaption>
    </figure>

    <p>This table gives the ceiling on records per second:</p>
    <table>
      <thead>
        <tr>
          <th>Sample rate</th>
          <th>QA403</th>
          <th>Sound card &mdash; 1024 frames</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>48 kS/s</td><td>1024 frames, 21.3 ms &mdash; 47 records a second</td><td>21.3 ms &mdash; 47 a second</td></tr>
        <tr><td>96 kS/s</td><td>2048 frames, 21.3 ms &mdash; 47 a second</td><td>10.7 ms &mdash; 94 a second</td></tr>
        <tr><td>192 kS/s</td><td>4096 frames, 21.3 ms &mdash; 47 a second</td><td>5.3 ms &mdash; 188 a second</td></tr>
        <tr><td>384 kS/s</td><td>4096 frames, 10.7 ms &mdash; 94 a second</td><td>&mdash;</td></tr>
      </tbody>
    </table>
    <p>
      One exception on a QA403: something may already be playing at that sample rate when you press Run. It
      may be a pass-through, or a generator left on from another screen. The oscilloscope then joins that
      stream as it is, with 4096-frame blocks, instead of interrupting the output to reopen it. At 48 kS/s that
      gives 12 records a second until the output stops.
    </p>
    <p>
      These figures are ceilings, not rates. The sound-card column is a ceiling that nothing downstream keeps
      up with. The run looks for a finished record every 10 ms. So it cannot collect more than about a hundred a
      second, however fast the trigger fires. Past that, the engine replaces a record before anyone collects
      it. A record that nobody collects is neither counted nor averaged. You can only reach this on a sound card
      at a high rate with a record of a few milliseconds.
    </p>
    <p>
      So on a QA403 the sample rate does not change how often the picture updates. Whether you reach the
      ceiling depends on the record length:
    </p>
    <ul>
      <li>A record shorter than a block usually finishes inside the block its trigger landed in.</li>
      <li>A 20 ms record on a QA403 is nearly a whole block long. It takes one or two blocks.</li>
      <li>
        A <strong>500 ms</strong> record is about twenty-three blocks long. The time it takes to fill governs,
        not the block. You get roughly 400 ms between records, two or three a second. The chart then collects
        every one of them.
      </li>
    </ul>
    <p>
      At that length the gaps in the figure close up and <em>invert</em>. The next trigger comes about 400 ms
      after the last one. But the record it starts reaches 125 ms back for its pre-trigger history. So it
      begins before the previous record ended, and consecutive captures <strong>overlap</strong>. Dead time is
      what you get when the record is short against the block. It is not a rule.
    </p>
    <p>
      The analyzer keeps only one finished record at a time. A new one replaces whatever nobody collected. The chart asks for the next one as soon as it has drawn the last. That is about <strong>thirty a second</strong>.
      So at a short record, some of what is captured is replaced before anybody sees it.
    </p>
    <ul>
      <li>The <strong>record</strong> count under the chart is what the run <em>collected</em>.</li>
      <li>The trace in front of you is the last one that was asked for.</li>
      <li>
        Nothing keeps the ones in between. The capture buffer holds about twice the record length, so there is
        no history to scroll back into.
      </li>
      <li>
        Catch a one-off event by arming <strong>Single</strong>. Do not watch a running trace go by.
        <strong>Roll</strong> is the one exception: it has no trigger, and the record is the newest window.
      </li>
    </ul>
    <p>
      You do not have to take these figures on trust. Open Configuration ▸ Diagnostics and tick
      <strong>Show the oscilloscope's capture rate</strong>. A badge on the chart then reads three figures per
      second while a run is going: committed, collected and drawn. Its tooltip gives the breakdown and the
      counts behind them.
    </p>
    <ul>
      <li>The setting is off by default.</li>
      <li>It costs no extra requests. The figures ride on polls that already happen.</li>
      <li>The same three figures go to the log at the end of every run. The badge need not be on.</li>
      <li>The last of the three, <em>drawn</em>, decides how fast <strong>Persistence</strong> builds a picture. The haze accumulates once per record drawn.</li>
    </ul>

    <h2>Acquisition</h2>
    <p>
      <strong>Every control here is live.</strong> You set up a scope while it runs. Change the record length,
      the pre-trigger or the channel pair, and the new setting reaches the capture in flight. Nothing stops.
      You lose only the records already accumulated.
    </p>
    <p>
      The <strong>Sample rate</strong> is the one exception. It re-clocks the analyzer, and that cannot happen
      to a capture already under way. So a new sample rate stops the run and starts it again for you.
    </p>
    <p>
      Either way, the persistence picture, the averaging or envelope, and the measurement statistics start
      again. Records taken under two settings are not one population.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Sample rate</td>
          <td>
            The capture rate. It sets the finest detail you can see. A sample comes every 5.2 µs at 192 kS/s and every 20.8 µs at 48 kS/s. It cannot be handed to a capture that is already running, because it
            re-clocks the analyzer. A change stops and restarts the run in the background.
          </td>
        </tr>
        <tr>
          <td>Time/div</td>
          <td>
            <p>
              The timebase: 2&nbsp;µs/div to 100&nbsp;ms/div in 1-2-5 steps. The tile has a
              <strong>−</strong> and a <strong>+</strong> beside it. One press is one step. Hover a button to
              see the step it will give.
            </p>
            <p>
              Press the figure itself to see the whole ladder at once. It is laid out as decades down and ×1
              ×2 ×5 across. You can see there that nothing lies below 2&nbsp;µs or above 100&nbsp;ms. With the
              grid open, the mouse wheel and the ← → keys step the value. Esc closes the grid.
            </p>
            <p>
              The plot is ten divisions wide, so the record is ten times this figure. The badge quotes the
              record and its sample count, because the timebase costs memory. The longest record is one
              second. For longer captures, use the stream recorder (Configuration ▸ Diagnostics).
            </p>
            <p>
              <strong>The zoom is a second look, not the timebase.</strong> Drag a box on the plot. The
              per-division readout above it then follows what is <em>drawn</em>, not what was captured.
              <strong>Back</strong> and <strong>Reset zoom</strong> sit beside it. Stepping the timebase
              <em>ends</em> such a zoom and draws the new record whole. A window from the earlier capture
              would be a different stretch of a different capture.
            </p>
            <p>
              <strong>Autoscale</strong>, the button at the right of the tile, is a <em>toggle</em>. Press it
              and the timebase becomes five cycles of whatever frequency the record measured. Left on, it keeps
              it there as the frequency changes. It lights while it is on. See
              <a href="#scope-autoscale">Autoscale</a> below.
            </p>
          </td>
        </tr>
        <tr>
          <td>Pre-trigger (%)</td>
          <td>
            How much of the record sits before the trigger: 0 to 100. You can also <strong>drag the amber T
            along the top of the plot</strong>. That is the same setting by eye, and it lands on whole
            percentages. The axis is measured from the trigger, so t&nbsp;=&nbsp;0 never moves. The drag moves
            the record under it.
          </td>
        </tr>
        <tr>
          <td>Channels</td>
          <td>
            Which inputs the analyzer captures: <strong>L</strong>, <strong>R</strong> or both. It works like a
            scope's CH1 and CH2 buttons. An input that is not captured is not drawn, not measured and not saved.
            Display decides whether a <em>captured</em> channel is drawn.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>The Record panel</h3>
    <p>
      The <strong>Record</strong> panel sits under Acquisition in the same flyout. It shows what a capture is,
      not what it reads. It has two halves, and they are shown apart because they often differ.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Half</th><th>Rows</th><th>What it tells you</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Next capture</td>
          <td>Record, Sampled at, Capture</td>
          <td>
            What your settings add up to. <strong>Record</strong> is the length and the sample count.
            <strong>Sampled at</strong> is the rate and one sample interval.
            <strong>Capture</strong> is the time one capture takes end to end, with the settle counted. The
            example in the picture reads 20.00 ms, 3,840 samples, 192 kS/s, 5.21 µs and 320.0 ms.
          </td>
        </tr>
        <tr>
          <td>On screen</td>
          <td>Record, Sampled at, Pre-trigger, Timebase</td>
          <td>
            The record that was actually taken. It shows the length, the rate, how much sits before the trigger, and the timebase of the window on screen. Before the first capture it says
            <em>Nothing captured yet</em>.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      Change the rate or the timebase without running again. The first half moves, and the second stays where
      it was. That is the point of showing both.
    </p>

    <h2>The generator</h2>
    <p>
      This screen has its own generator, the rail's <strong>Generator</strong> item. It is staged and saved
      with the measurement. It does not depend on the FFT screen's generator.
    </p>
    <ul>
      <li>Press <strong>Run</strong> or <strong>Single</strong> and the stimulus goes out with the capture.</li>
      <li>Change it while the scope runs and the change reaches the device without interrupting anything.</li>
      <li><strong>Stop</strong> silences it.</li>
      <li>
        It plays only while the capture does. A control that you touch while the scope is stopped stages what
        the next run will play. <strong>Play on</strong> is one of those controls. This differs from the FFT
        screen, where the generator is a live control in its own right.
      </li>
    </ul>
    <p>
      <strong>Stimulus</strong> is a button that shows the chosen kind's figure and name. It opens a dialog of
      all the kinds. Each has a figure, a name and a line about what it is for. There are ten, in four groups:
    </p>
    <ul>
      <li>
        <strong>Tones:</strong> one tone or several, and a <strong>tone burst</strong>. A burst is a tone
        switched on and off in whole cycles. Use it for what an amplifier does with a signal that
        <em>starts</em>.
      </li>
      <li><strong>Broadband:</strong> a multitone comb and white noise.</li>
      <li>
        <strong>Waveforms:</strong> square, triangle, <strong>sawtooth</strong> and <strong>pulse</strong>. The
        <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button> page
        describes the square and the triangle. The sawtooth is the only shape here with even harmonics of its
        own. The pulse is a square with a duty you choose.
      </li>
      <li>
        <strong>Steady &amp; file:</strong> a signed <strong>DC level</strong>, and
        <strong>Arbitrary (.wav)</strong>. The second is a file played on a loop. It is resampled to the
        analyzer's own rate and set to the level you choose.
      </li>
    </ul>
    <p>
      Picking a kind changes the panel under the button. A tone asks for a frequency. A burst asks for cycles
      on and off. <strong>Play on</strong> is the same two-segment L/R control that the Display and Acquisition
      panels use. Ten names in a dropdown are read. Ten figures are scanned. The groups follow what a stimulus is <em>for</em>. That is why the burst sits with the tones and not with the waveforms.
    </p>
    <div class="manual-note">
      <p>
        <strong>Two of the app's stimuli are deliberately not offered here.</strong>
        <em>Off</em> is not a stimulus. The <strong>Play on</strong> pair is the on/off control. A second way to say "silent" would be two controls that disagree. The <em>chirp</em> is hidden, not removed. A
        measurement saved with one still opens on it and still plays it. The chirp is the frequency-response
        measurements' own stimulus, where a screen knows what to do with the result.
      </p>
    </div>
    <p>
      The panel also shows the <strong>IMD preset</strong> and <strong>Snap to bin</strong> controls of the
      shared generator panel. They matter on the FFT screen. See
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
    </p>
    <h3>Level mode and Set level</h3>
    <p>
      <strong>Level mode</strong> works as it does on the
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button> screen.
    </p>
    <ul>
      <li>On <strong>Generator voltage</strong>, you type the level yourself.</li>
      <li>
        On <strong>DUT output voltage</strong> or <strong>DUT output power</strong>, you name what you want out of
        the DUT. Press <strong>Set level</strong>. It plays the stimulus, reads the input and corrects the level
        boxes until the DUT gives what you asked for.
      </li>
      <li>
        A power target has a <strong>Load</strong> box under it. This load belongs to the scope measurement alone.
        It only turns the watts into volts. It is saved with the measurement.
      </li>
      <li>
        One tone is read at the tone itself. Any other stimulus, such as a square, is read as the RMS of
        everything the capture holds, from 10 Hz to just under half the sample rate. That is the same signal the
        <strong>RMS</strong> reading measures.
      </li>
      <li>Set level cannot run while the scope runs. Press <strong>Stop</strong> first.</li>
    </ul>

    <h3>Filters</h3>
    <p>
      The <strong>Filters</strong> item holds one <strong>Filter patch</strong>. It has two rows,
      <strong>Generator L</strong> and <strong>Generator R</strong>. Each shows a summary of the blocks in that
      channel's stimulus. Two buttons sit below the rows:
    </p>
    <ul>
      <li><strong>Edit filter patch</strong> opens the filter editor.</li>
      <li><strong>Bypass all</strong> lights up and turns every block off without deleting it.</li>
    </ul>
    <p>
      A line under the rows counts the blocks in the stimulus and says that the DUT is driven through them. It
      reads <em>Nothing filtered.</em> when the patch is empty.
    </p>
    <ul>
      <li>
        This screen offers only the <strong>stimulus</strong> end of the patch. The capture is taken before the
        analysis pipeline, so an analysis patch here would filter nothing.
      </li>
      <li>
        The stimulus filter works on the kinds that repeat exactly: tones, a comb, DC, the waveforms and an
        arbitrary file. It refuses continuous noise and a tone burst, which have no whole-frame repeat.
      </li>
      <li>
        A filter changes what the DUT is driven with. It does not change the record. The stored samples are
        always the capture as it arrived.
      </li>
    </ul>
    <p>
      See <button type="button" class="manual-link" @click="showPage('filter-chain')">Filter patches</button>
      for the editor and the blocks.
    </p>

    <h2>Trigger</h2>
    <p>
      <strong>Mode</strong>, <strong>Records</strong>, <strong>Source</strong>, <strong>Kind</strong>,
      <strong>Slope</strong> and <strong>Condition</strong> are lists. Each option is drawn as a small figure of what it does. The button shows the figure of the option you chose. Five words are parsed. Five
      pictures are scanned. Every row also says what it finds while the list is open, which is when you are
      choosing.
    </p>
    <p>
      Open a list with a click or with ↑ and ↓. Move with the arrow keys. Choose with Enter. Leave with Escape.
    </p>

    <ManualDiagram
      :chart="runModes"
      label="The four run modes: Auto triggers or draws anyway after the timeout, Normal triggers or waits for ever, Single takes one record and holds it, Roll has no trigger and shows the newest window."
      caption="The four run modes."
    />

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Mode</td>
          <td>
            <ul>
              <li>
                <strong>Auto</strong> draws a record anyway if nothing crosses the level within the timeout.
                It marks that record <em>Untriggered</em>. This stops a level you set wrongly from looking like
                a dead input.
              </li>
              <li><strong>Normal</strong> waits as long as it takes. It shows nothing until something qualifies.</li>
              <li><strong>Single</strong> catches one record and holds it.</li>
              <li><strong>Roll</strong> has no trigger at all. See <strong>Roll</strong> below.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Records</td>
          <td>
            What the analyzer does with each record after the first: <strong>Normal</strong>,
            <strong>Average</strong> or <strong>Envelope</strong>. See <strong>Averaging and envelope</strong>
            below. The list is disabled under Single and Roll. They produce nothing to combine.
          </td>
        </tr>
        <tr>
          <td>Average over</td>
          <td>
            How many records the mean covers: 2 to 256. It appears only under <strong>Average</strong>. The
            note under the control says how long that many records take to settle.
          </td>
        </tr>
        <tr>
          <td>Source</td>
          <td>
            Which channel the trigger watches: <strong>Left</strong> or <strong>Right</strong>. Or
            <strong>Stimulus</strong>, which watches no channel and fires on the generator's own repeat. See
            <strong>The stimulus trigger</strong> below. A channel source must be one of the captured channels.
          </td>
        </tr>
        <tr>
          <td>Kind</td>
          <td>
            <strong>Edge</strong>, <strong>Pulse width</strong>, <strong>Window</strong>,
            <strong>Dropout</strong> or <strong>Runt</strong>: what the analyzer looks for. See
            <strong>The advanced triggers</strong> below. Edge is what a scope does unless you say otherwise.
            The control is hidden while the source is Stimulus.
          </td>
        </tr>
        <tr>
          <td>Slope</td>
          <td>
            <strong>Rising</strong>, <strong>Falling</strong> or <strong>Either</strong>. What it selects
            depends on the kind:
            <ul>
              <li>On an edge trigger it is the direction through the level.</li>
              <li>
                On a pulse-width trigger it decides which stretch is the pulse. Rising measures the stretch
                <em>above</em> the level.
              </li>
              <li>On a window trigger it chooses between entering and leaving the band.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Level (V)</td>
          <td>
            <p>
              The threshold. Normally you set it by <strong>dragging the dashed line</strong> on the chart. The
              box is for a figure you already know.
            </p>
            <ul>
              <li><strong>0 V</strong> puts the level on ground. It needs nothing to have been captured.</li>
              <li>
                <strong>50 %</strong> puts the level half way between the extremes of the record on screen.
                It uses the trigger source's own extremes, not both channels'. A level between two traces is a
                level on neither.
              </li>
            </ul>
            <p>
              The figure is in the analyzer's own volts. <strong>The dashed line may sit a few millivolts away
              from it on the axis.</strong> That is deliberate. The trigger compares the input as the analyzer
              delivers it. That includes the input's own standing offset: about −4.6&nbsp;mV on a QA403's left
              input and −6.6&nbsp;mV on its right. The trace is drawn with that offset removed (see
              <em>The signal path</em>). So the line is drawn where the trigger really fires against the trace.
            </p>
            <p>
              A level that you drag, or set with <strong>50 %</strong> or Autoset, is converted back before it
              goes in the box. So 50 % on a small symmetric tone reads about −4.6&nbsp;mV in the box, not 0.
              With <strong>LF reject</strong> on, the trigger no longer sees the offset and the line sits on the
              figure. On a signal of a volt you cannot see any of this. On a signal of ten millivolts it is half
              the waveform.
            </p>
          </td>
        </tr>
        <tr>
          <td>Second level / Second threshold (V)</td>
          <td>
            The other of the two voltages that the window and runt triggers need. The order does not matter.
            The chart and the capture both sort the pair. Both kinds draw the band between them. The box is
            called <strong>Second level (V)</strong> on a window trigger and <strong>Second threshold
            (V)</strong> on a runt trigger. It appears only on those two kinds.
          </td>
        </tr>
        <tr>
          <td>No edge within (ms)</td>
          <td>
            The dropout trigger's timeout: how long an absence of qualifying edges must last. It is in
            milliseconds, because this kind is for a signal that <em>stops</em>, not for a glitch. It appears
            only on that kind.
          </td>
        </tr>
        <tr>
          <td>Condition, Width (µs)</td>
          <td>
            The pulse-width trigger's condition: <strong>Shorter than</strong>, <strong>Longer than</strong> or
            <strong>Between</strong>. The width or widths come with it. Under Between the boxes read
            <strong>From (µs)</strong> and <strong>To (µs)</strong>. They are in microseconds because that is
            the scale this control is for. They appear only on that kind.
          </td>
        </tr>
        <tr>
          <td>Hysteresis (V)</td>
          <td>
            The noise-reject band, drawn as a faint band round the line. The signal must leave the band on the
            far side before the trigger can fire again. Raise it when a noisy signal fires several times per
            edge and the trace will not stand still.
          </td>
        </tr>
        <tr>
          <td>Holdoff (ms)</td>
          <td>How long after a capture the trigger refuses to fire again. Use it for a waveform with several qualifying edges per cycle.</td>
        </tr>
        <tr>
          <td>LF reject</td>
          <td>
            A high-pass filter <strong>on the trigger path only</strong>, with its corner in the box beside it.
            It takes mains hum and a drifting baseline out of what the trigger sees. The trigger then fires on
            the signal, not on what the signal sits on. The default is 100 Hz. That is above the mains, not on
            it. A one-pole corner at 50 Hz only halves a 50 Hz hum.
          </td>
        </tr>
        <tr>
          <td>HF reject</td>
          <td>
            A low-pass filter on the trigger path only. It takes hiss and switching noise out. A slow waveform then triggers once a cycle, not on every noise excursion through the level. The default is
            20 kHz, so nothing you are looking at is cut.
          </td>
        </tr>
        <tr>
          <td>Auto timeout (ms)</td>
          <td>How long <strong>Auto</strong> waits before it takes a record anyway. The default is 500 ms. It appears only in Auto mode.</td>
        </tr>
      </tbody>
    </table>

    <p>
      <strong>Every control takes effect where you turn it.</strong> A scope is set up while it runs. Nothing
      here needs a stop and a start. The settings reach the capture in flight within one record. The only
      exception is the sample rate, which re-clocks the analyzer and so restarts the run.
    </p>

    <h3>Which trigger kind do I pick?</h3>
    <ManualDiagram
      :chart="whichTrigger"
      label="A decision chart: a normal repeating wave uses Edge, a pulse of the wrong width uses Pulse width, a signal leaving or entering a band uses Window, a signal that stops uses Dropout, a pulse that never reaches the far level uses Runt, and a chirp, noise or comb from the generator uses Source Stimulus."
      caption="Pick the trigger kind by the fault you want to catch."
    />

    <h2>Trigger coupling</h2>
    <p>
      <strong>These two switches never filter the record.</strong> They change only what the
      <em>scanner</em> sees. A filter on the trace cannot do that. Quieting the picture leaves the trigger scanning the raw samples. A signal that rides on hum still fires on the hum. Every bench scope answers
      this with two switches on the trigger path, and so does this one. The samples that are kept, measured,
      drawn and stored are the ones the analyzer delivered, hum and all.
    </p>
    <p>
      <strong>What hum does to a trigger is worth knowing, because the obvious picture is wrong.</strong> Hum
      does not make the trigger fire at the hum's rate. The last crossing before any moment is almost always the
      fast component's, so the trigger lands on your signal either way. What hum does is move <em>where</em> on
      the signal's cycle that crossing falls. The sum crosses the level where <em>signal = level − hum</em>, and
      the hum has moved by the next record. That is the complaint: the trace will not stand still.
    </p>
    <p>
      <strong>Both filters are first order, and that is fixed.</strong> A single pole gives 6 dB an octave. It has the least group delay that any causal filter of that slope can have. A trigger reject has no use for a sharp
      skirt. It exists to make one feature the loudest thing the scanner sees. A gentle slope does that as well as a steep one.
    </p>
    <p>
      <strong>A reject moves the trigger point, and the panel says by how much.</strong> A causal filter delays
      the signal. The crossing the scanner finds is later than the one in the samples. The delay is
      <em>1/(2&#960;f<sub>c</sub>)</em> at the far side of the corner, and it falls toward zero on the other
      side. On a repeating waveform that is a fixed offset and harmless. The trace stands still, just not quite
      where an unfiltered trigger would have put it. <strong>On a single shot t = 0 moves.</strong>
    </p>
    <ul>
      <li>An LF reject at 100 Hz moves the trigger point by 1.59 ms at worst.</li>
      <li>An HF reject at 20 kHz moves it by 8 µs.</li>
      <li>Watch the figure when you set a reject close to the signal.</li>
    </ul>
    <p>
      <strong>Use a reject together with hysteresis, not instead of it.</strong> A reject answers a
      <em>frequency</em>. Hysteresis answers a <em>level</em>. A one-pole reject leaves a residue that can still
      cross the level where the signal passes through it.
    </p>
    <ul>
      <li>
        Test: a 100 Hz signal under 0.9 V of 40 kHz noise. An HF reject at 1 kHz leaves 23 mV. That is enough
        to trigger on the falling edge as well as the rising one. You see a trace that flips between two
        positions.
      </li>
      <li>A hysteresis past the residue removes it. Hysteresis alone cannot touch the 0.9 V it started from.</li>
    </ul>
    <p>
      Switching both on leaves a band for the trigger to see. The LF corner must be below the HF one. The other
      way round passes nothing in between, so the app refuses it. The <strong>Stimulus</strong> source reads no
      samples at all. The coupling does nothing under it. The panel says so, and it keeps the setting for when
      you switch the source back.
    </p>
    <p>
      <strong>These two switches are the whole of this screen's trigger filtering.</strong> That is on purpose.
      The
      <button type="button" class="manual-link" @click="showPage('filter-chain')">filter patches</button>
      change what a reading is <em>of</em>. Here the question is what the trigger fires on. A single pole
      answers that with the least delay of any filter of that slope. A chain of blocks would buy a sharper
      corner and pay for it in exactly the quantity that matters.
    </p>

    <h2>The advanced triggers</h2>
    <p>
      An edge trigger fires on <em>every</em> crossing. A fault that happens once in a thousand cycles is one trace in a thousand. It is never on screen when you look. The other four kinds select the fault
      itself.
    </p>

    <h3>Pulse width — the glitch trigger</h3>
    <p>
      A pulse is a stretch on one side of the level. With <strong>Slope</strong> set to Rising, the pulse is the
      stretch <em>above</em> the level. It is measured from the crossing up to the crossing back down. Set a
      width condition and the analyzer fires on a pulse that meets it, and on nothing else.
    </p>
    <ul>
      <li>A crossover notch is a pulse far narrower than the half-cycle round it.</li>
      <li>An output that has latched is a pulse far wider.</li>
      <li>A level alone cannot pick out either one.</li>
    </ul>
    <p>
      <strong>Both crossings are interpolated.</strong> A width is measured to a fraction of a sample, not to
      the nearest one. At 192 kS/s a sample is 5.2 µs. On a 50 µs glitch that would be a tenth of the figure.
    </p>
    <p>
      No interpolation can show a pulse narrower than one sample. No such pulse exists in any record. So a
      <strong>Shorter than</strong> condition below the sample interval is refused, not left to never fire.
      Raise the sample rate in that case.
    </p>
    <p>
      <strong>When it fires depends on which bound you set. That is deliberate.</strong>
    </p>
    <ul>
      <li>
        With an upper bound (&ldquo;shorter than 50 µs&rdquo;), the width is not known until the pulse ends. So
        it fires on the pulse's <em>trailing</em> edge.
      </li>
      <li>
        With a lower bound alone (&ldquo;longer than 50 µs&rdquo;), it fires as soon as the pulse has lasted
        that long. It does not wait for an end. A level that has stuck never produces an end, and that is the
        fault the condition is for.
      </li>
      <li>With 100&nbsp;% pre-trigger, the record then shows what led up to the event.</li>
    </ul>

    <h3>Window — in and out of a band</h3>
    <p>
      Two levels make a band. The trigger fires when the signal <strong>enters</strong> it (Slope Rising),
      <strong>leaves</strong> it (Falling) or does either (Either). Use it for something that is supposed to
      stay put. Set the band round a bias point or a rail, trigger on leaving, and the capture shows the moment
      it misbehaved.
    </p>
    <p>
      The band is drawn on the chart between the two lines, in the trigger source's own colour. It does for this kind what the hysteresis band does for an edge trigger. It gives you something to aim the two numbers at.
      A level off the vertical window is clamped to the edge and drawn solid, not dashed, as a single level is.
    </p>
    <p>
      <strong>A signal that jumps clean through the band in one sample does not fire.</strong> Each sample is
      either inside or outside, and only a transition counts. A step from below the band to above it goes from
      outside to outside. Nothing was ever seen inside. That is the honest answer. A band narrower than one
      sample's worth of slew cannot be seen to have been entered. So a very tight band simply never fires. It
      does not fire on every edge.
    </p>

    <h3>Dropout — the trigger that waits for nothing</h3>
    <p>
      Every other trigger waits for something to happen. This one fires when a qualifying edge has
      <em>not</em> happened for as long as you set. That is what an intermittent fault looks like:
    </p>
    <ul>
      <li>an amplifier that mutes for a tenth of a second;</li>
      <li>an oscillator that drops out;</li>
      <li>a connection that goes open.</li>
    </ul>
    <p>
      None of these produces an event to trigger on. With 100 % pre-trigger the record is the signal right up to
      the moment it stopped.
    </p>
    <ul>
      <li>
        <strong>Slope</strong> decides what counts as a sign of life. <strong>Either</strong> means a crossing in
        any direction.
      </li>
      <li>
        Raise the <strong>hysteresis</strong> first. A signal that sits on the level crosses it constantly on its
        own noise. Without hysteresis a dead input looks alive, and the trigger never fires at all.
      </li>
      <li>
        The clock counts from the <em>first sample of the run</em> as well as from each edge. An input that is
        already dead fires after one timeout. It does not wait for ever.
      </li>
      <li>A signal that stays dead goes on firing once a timeout. That keeps something on screen.</li>
    </ul>
    <p>
      <strong>It also fires on a hole in the stream.</strong> Recognise this before you read it as a DUT fault.
      A dropped USB chunk or a starved DAC is a stretch of recording with no edges in it. The record says which it
      was. A capture that spans a drop is marked <strong>Spliced</strong>, on the chart and in the saved measurement. A hole and a dead amplifier look identical in a waveform.
    </p>

    <h3>Runt — an edge that did not make it</h3>
    <p>
      A runt is a pulse that crosses one threshold and fails to reach the other. One example is a stage that cannot quite swing to the rail on one cycle in a thousand. Another is a supply that sags under a transient. Set the
      two thresholds either side of where a good pulse goes. <strong>Rising</strong> then catches a pulse up that
      never reaches the upper threshold. It fires on the way back down, where &ldquo;it never got there&rdquo;
      becomes known.
    </p>
    <p>
      Neither a level nor a width can pick out a runt. It is exactly as wide as a good pulse, and it crosses
      exactly the same lower threshold. That is the whole reason the kind exists.
    </p>
    <p>
      At audio bandwidth it is the most marginal of the five kinds. The same fault usually reads better as
      distortion against level on a THD sweep. It earns its keep on a switching or logic waveform. It also helps wherever one cycle in a thousand is the question.
    </p>

    <h2>The stimulus trigger</h2>
    <p>
      This analyzer composes the stimulus. So it knows the stimulus's phase exactly. It does not have to infer
      it from the signal coming back. <strong>Source ▸ Stimulus</strong> turns that into a trigger. It fires on
      the generator's own repeat: no level, no slope, no kind and no jitter. No bench oscilloscope has it,
      because none of them generates what you measure.
    </p>
    <p>
      <strong>It is for a stimulus with no edge to find.</strong> A chirp, a periodic-noise sequence and a
      multitone comb have no feature that an edge trigger can lock to. They draw as a wash that redraws
      differently every capture. Triggered on the stimulus, they stand perfectly still.
    </p>
    <ul>
      <li>That makes a transient visible in one of them.</li>
      <li>It makes <strong>Average</strong> worth something on them. Averaging needs sample i of every record to be the same point on the waveform.</li>
      <li>On a square or a triangle it is still worth having. The trigger point is exact, not interpolated, so no sub-sample residue is left over.</li>
    </ul>
    <p>
      It needs a stimulus whose repeat is a whole number of samples. A <strong>square</strong> and a
      <strong>triangle</strong> are built that way, and this screen's own generator offers them. A chirp
      qualifies too. It is what the frequency-response and impulse measurements play.
    </p>
    <ul>
      <li>
        A plain tone is refused, on purpose. Its period is the sample rate over its frequency. That is a whole
        number of samples only for frequencies nobody types. Rounding it would walk the trace sideways by a
        fraction of a sample each cycle. A tone has a clean crossing to trigger on instead.
      </li>
      <li>
        Noise is refused for another reason. The noise this panel stages runs continuously and does not repeat.
        There is nothing to lock to.
      </li>
    </ul>
    <p>
      <strong>It is not absolute phase.</strong> Between the generator writing a sample and the ADC returning it lie the output queue, the DUT and the analog path. This app does not measure that delay. So t&nbsp;=&nbsp;0
      is a consistent point of the stimulus, offset by an unknown constant. It is not the stimulus's own zero
      crossing. Consistent is all a stable trace needs. For an absolute figure, measure the delay. That is what
      the frequency response's group delay reading is for.
    </p>

    <h2>The trigger state</h2>
    <p>
      The bar above the chart has a word for what the analyzer is doing. Every other screen has a progress track
      there. A scope's run does not progress. Auto and Normal go round the same loop for as long as you leave
      them. So the six states a bench scope prints in the corner of its screen are worth more:
    </p>
    <table>
      <thead>
        <tr><th>State</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Armed</td>
          <td>
            Collecting the samples that go <em>before</em> the trigger. Nothing can trigger it yet. A crossing
            now would have no pre-trigger history behind it.
          </td>
        </tr>
        <tr><td>Ready</td><td>The pre-trigger is filled, and the scope waits for a trigger.</td></tr>
        <tr><td>Trig’d</td><td>A trigger fired. The samples after it are still arriving.</td></tr>
        <tr>
          <td>Auto</td>
          <td>
            Auto mode is drawing <em>without</em> a trigger, because none arrived inside the timeout. It is
            amber, because the trace on screen is not of a triggered event. Check the level, the slope and the
            source.
          </td>
        </tr>
        <tr><td>Scan</td><td>Roll: there is no trigger at all, and the newest window slides across.</td></tr>
        <tr><td>Stop</td><td>Not acquiring. Whatever was captured last is on screen.</td></tr>
      </tbody>
    </table>
    <p>
      The coloured dot beside the word still belongs to the <em>run</em>. It says whether the run is working,
      has finished, was stopped or failed. The badge belongs to the trigger.
    </p>
    <ul>
      <li>A steady alternation of <strong>Ready</strong> and <strong>Trig’d</strong> is a scope doing its job.</li>
      <li>A badge stuck on <strong>Armed</strong> means the record is longer than the analyzer has managed to collect.</li>
      <li>A badge stuck on <strong>Auto</strong> means nothing crosses your level.</li>
    </ul>

    <h2>Autoset</h2>
    <p>
      <strong>Autoset</strong> is in the measurement bar before the run buttons. One press makes an unknown
      signal readable and standing still. It does four things:
    </p>
    <ol>
      <li>It fits the vertical scale to the measured extremes.</li>
      <li>It sets the <strong>timebase</strong> to about five of the signal's own cycles.</li>
      <li>It sets the trigger level to the middle of the signal.</li>
      <li>It shows the whole of the record it has just asked for.</li>
    </ol>
    <p>
      Autoset is a horizontal control. It is not a chooser of windows. Five cycles of 20 Hz is 250 ms. A 20 ms
      capture does not hold that at any zoom. So the record is what changes.
    </p>
    <p>
      The timebase is <em>about</em> five cycles, because it lands on a 1-2-5 rung. Five cycles of 600 Hz is
      8.3 ms. That is 0.83 ms a division, and the nearest rung is 1 ms. So the record holds six. The two tiles'
      own <strong>Autoscale</strong> toggles each do one half of this, and they keep doing it. Autoset is the
      one press that does both and sets the trigger with them.
    </p>
    <div class="manual-note">
      <p>
        <strong>It is not Autofit.</strong> Autofit is on the chart card's toolbar. It frames the
        <em>record</em>, the whole of it across. That is right for looking at a capture. It is wrong for looking
        at a waveform. A 20 ms record of a 1 kHz tone drawn whole is twenty cycles in a few hundred pixels. You
        cannot read the shape of one.
      </p>
      <p>
        Autoset reads the record on screen, so capture something first. The button is disabled until there is a
        record. Every figure it uses is measured. The extremes, the frequency and the midpoint are the same ones that the readings and the 50 % button use.
      </p>
    </div>
    <p>
      With no frequency measured (noise, DC, silence) the timebase is left alone. The vertical scale and the
      trigger level are still set.
    </p>
    <p>
      Autoset measures the <strong>whole record</strong>, whatever stretch the chart is zoomed to. So do the
      trigger's <strong>50 %</strong> button and the Time/div tile's Autoscale. Zoomed in on one edge, the middle of the signal is still the middle of the whole signal. It is not the middle of the edge on screen. Only the vertical fits go by
      what is drawn: Autofit and V/div Autoscale. Framing what is drawn is their whole job.
    </p>

    <h2 id="scope-force-trigger">Force trigger</h2>
    <p>
      <strong>Force trigger</strong>, beside Autoset, captures a record <em>now</em>, without waiting for a
      trigger. Use it when <strong>Normal</strong> or <strong>Single</strong> is armed on a level that nothing
      crosses. The status reads Ready and the chart stays empty. You have no trace to read a better level from.
    </p>
    <p>
      One press puts a record on screen. It is flagged <strong>Untriggered</strong>, because nothing lined it
      up. The run then goes on waiting, exactly as before. From there, <strong>50 %</strong> or Autoset can set
      the level from the signal that is really there.
    </p>
    <ul>
      <li>It is Auto's timeout, given once, on request.</li>
      <li>The record it makes is treated as one of Auto's. An Average or an Envelope leaves it out. The Autoscale toggles ignore it.</li>
      <li>The button is live only while a triggered run is going. A stopped scope has nothing to force, and Roll has no trigger at all.</li>
      <li>Pressed while a record is already being captured, it does nothing. The record that was on its way is the one you get.</li>
    </ul>

    <h2 id="scope-autoscale">Autoscale</h2>
    <p>
      Each of the two knobs, <strong>V/div</strong> under Vertical and <strong>Time/div</strong> under Acquire,
      has an <strong>Autoscale</strong> button at its right-hand end. It is a <em>toggle</em>, not a press. It
      lights while it is on, and while it is on the knob follows the signal. Turn it on and it fits at once.
      Turn it off and the setting stays where the last fit left it.
    </p>
    <table class="manual-table">
      <thead>
        <tr>
          <th>Knob</th>
          <th>What it keeps</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>V/div</td>
          <td>
            The whole of what is drawn inside the graticule, filling no more than nine tenths of its height. The
            references count, since they are on the chart too. The Centre is written to match. It is Autofit's
            vertical half, applied on every record instead of once.
          </td>
        </tr>
        <tr>
          <td>Time/div</td>
          <td>
            About five cycles of the measured frequency. This one changes the <em>record</em>, so it re-tunes
            the capture as it moves.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Neither knob moves on every record. That is deliberate.</strong> Both settings are rungs of a 1-2-5
      ladder. Suppose the knob re-derived the right rung on every capture. A signal near a boundary would flip
      between two rungs for as long as you left it. On the vertical that redraws the graticule several times a
      second. On the horizontal it throws away the record in flight each time.
    </p>
    <p>
      So each knob is left alone while the picture is still good. For V/div that means the trace fills between about a third and nine tenths of the height. For Time/div it means the record holds between about two and a half and ten cycles. Outside that range
      the knob is fitted. A fit always lands well inside the range, so it cannot start again at once.
    </p>
    <p>
      <strong>A frequency that drops a long way is searched for.</strong> The analyzer measures the frequency
      from the record. A record shorter than one cycle cannot measure one. A tone that falls by more than about a
      factor of three in one step lands there. The timebase then widens one rung per capture until something is
      measurable, and then it fits. Example: a 600&nbsp;Hz tone on a 10&nbsp;ms record jumps to 60&nbsp;Hz. The timebase takes about three quarters of a second to settle at five cycles. You can see the search. One press of the button
      stops it.
    </p>
    <div class="manual-note">
      <p>
        <strong>Nothing to measure, nothing to follow.</strong> Neither knob acts on a record that
        <strong>Auto</strong> forced. The badge over the chart reads <em>Auto</em> then. That means nothing
        crossed the trigger level. A dead input is not silent. It is the front end's own noise, and the
        frequency reading finds a different answer on every record. Without this rule the timebase chased it to
        the bottom of the ladder. The press itself is unconditional, so one press still frames a noise floor.
      </p>
      <p>
        A signal that <em>does</em> trigger and has no period walks the timebase to the longest record there is,
        and stops. Examples are noise above your trigger level and a lone pulse. That is the honest end of "five
        cycles of the measured signal" where there are no cycles.
      </p>
      <p>
        While a knob is on, the next record undoes any turn you make by hand. That is what the mode means. Turn
        it off to drive the knob yourself.
      </p>
    </div>

    <h2>Averaging and envelope</h2>
    <p>
      <strong>Records</strong> decides what happens to each capture after the first. The two modes beyond Normal
      answer opposite questions.
    </p>

    <table>
      <thead>
        <tr><th>Mode</th><th>What it answers</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Normal</td>
          <td>Each record replaces the one before it. This is what a scope does.</td>
        </tr>
        <tr>
          <td>Average</td>
          <td>
            <em>What does this signal look like with the noise taken out?</em> The result is the mean of the
            last N records, sample position by sample position. The uncorrelated part falls as
            <strong>√N</strong> while the signal stays. That is 12 dB of noise floor at 16 records and 24 dB at
            256. The badge on the chart counts up while it fills.
          </td>
        </tr>
        <tr>
          <td>Envelope</td>
          <td>
            <em>How much does it move?</em> The result is the band that every sample position has swept since
            the run started. A signal that repeats exactly draws as a line. Jitter, drift, modulation and a
            fault that happens once in a hundred cycles all draw as a band.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Averaging needs a trigger that stands still</h3>
    <p>
      <strong>This is the one thing that can go wrong silently.</strong> Averaging works because sample
      <em>i</em> of every record is the same point on the same repeating signal. That is true only as far as the
      trigger puts it there. Average records that are <em>not</em> aligned and you low-pass the signal itself.
      The trace comes out smaller and rounder, and that reads as quieter.
    </p>
    <p>The analyzer cannot tell those two apart. So you must check:</p>
    <ol>
      <li>Get the trigger steady first. Raise <strong>Hysteresis</strong> until the trace stands still under Normal.</li>
      <li>If the <em>amplitude</em> fell when you turned averaging on, treat it as a trigger problem, not a measurement.</li>
    </ol>
    <p>Two more consequences:</p>
    <ul>
      <li>A record marked <strong>Spliced</strong> is left out, not combined. Two non-adjacent pieces of the stream are not the same point on the waveform as the rest of the average.</li>
      <li>Anything that changes <em>what</em> is combined starts the accumulation again. That means the mode, the count, the record length, the pre-trigger position, a Clear, or a new run.</li>
    </ul>

    <h3>Records are aligned between samples before they are combined</h3>
    <p>
      The trigger is interpolated. The analyzer reports where the crossing really was, to a fraction of a sample.
      But a record has to <em>start</em> on a whole sample. So every capture ends up with its trigger a different
      fraction of a sample from its own first frame. One record does not care. Combining records does. The
      symptom does not point at the cause. A residual offset spread over half a sample attenuates a sinusoid. The loss is <strong>0.9 dB at a quarter of the sample rate and 3.6 dB at 0.95 of Nyquist</strong>. That reads as a
      <em>smaller</em> waveform, not as a misaligned one.
    </p>
    <p>
      So each record after the first is read across onto the first one's fractional grid. It uses the same
      windowed-sinc reconstruction as the <strong>sin(x)/x</strong> drawing. Test: a 60 kHz tone at 192 kS/s has
      three and a bit samples a period. Averaging sixteen records costs <strong>0.013 dB</strong> of amplitude.
      Without the alignment it would cost 1.44 dB.
    </p>
    <ul>
      <li>The <strong>first</strong> record of an accumulation is used exactly as captured. A single capture is never interpolated. Its figures are readings of the samples themselves.</li>
      <li>The correction leaves a small error in the sixteen samples at each <em>end</em> of an averaged record. There is no signal outside to read there. Keep an edge that you are timing away from the very edges of the window.</li>
    </ul>
    <p>
      <strong>This is the useful half of equivalent-time sampling. The other half would buy nothing here.</strong>
      A bench scope interleaves records taken at different fractional offsets. That synthesises a sample rate
      above its own. It works because the scope's sampler is slower than its front end. On this analyzer the
      band limit <em>is</em> the ADC's own decimation filter, applied before the samples exist. The samples
      already determine everything that lies between them. Nothing above Nyquist is left to recover.
      Interleaving would add noise averaging that plain averaging already gives, and no information at all.
    </p>
    <p>
      Measured: a record read between its samples agrees with a record taken at that offset. The two differ by under 1 % of full scale at 3.2 samples a period. That is the reconstruction's own residue that close to Nyquist.
    </p>

    <h3>An envelope is not a waveform</h3>
    <p>
      An envelope is two outlines. Only the questions about a band have answers: <strong>Max</strong>,
      <strong>Min</strong> and <strong>Pk-Pk</strong>. Every other reading is <em>absent</em>, not computed.
    </p>
    <ul>
      <li>A mean or an RMS of an outline is arithmetic on something that was never a signal.</li>
      <li>A period or a duty cycle would be a reading of the accumulation, not of the DUT.</li>
      <li>A rise time between two outlines is the jitter and the edge added together.</li>
    </ul>
    <p>
      For the same reason the <strong>math channels</strong>, the <strong>X–Y figure</strong> and the
      <strong>residual</strong> are absent on an envelope.
    </p>
    <p>
      The envelope keeps the worst case, not the last N records. You read it for &ldquo;how far does this ever
      move&rdquo;. A bound that quietly forgot a bad record three captures ago would answer a different question
      every time you looked. <strong>Clear</strong> starts the band again.
    </p>
    <p>
      Neither mode is offered under <strong>Single</strong>, which holds one record and has nothing to combine it
      with. Neither is offered under <strong>Roll</strong>. Roll's windows overlap by all but one roll step.
      Averaging them would low-pass the signal. An envelope of them would be the same band drawn N times.
    </p>

    <h3>Two modes a bench scope has that this one does not need</h3>
    <ul>
      <li>
        <strong>Peak detect</strong> is already how every record works here. The capture keeps every sample.
        The chart draws the minimum and the maximum of each display column. Nothing wider than one sample can hide between pixels. There is nothing to switch on. Zoom in until the header reads
        <em>every sample drawn</em> and you are looking at the samples themselves.
      </li>
      <li>
        <strong>High resolution</strong> averages adjacent samples to trade bandwidth for vertical detail.
        An in-path low-pass would do that, and there you could see its corner and its slope. It would not be
        hidden behind a single button. That filter has been taken out for now. See
        <strong>The signal path</strong> below.
      </li>
    </ul>

    <h2>Roll</h2>
    <p>
      <strong>Roll draws the newest samples as they arrive, with no trigger.</strong> What is on screen is
      always the last <em>record length</em> of the stream. So <strong>t&nbsp;=&nbsp;0 is now</strong>, and the
      whole record sits to its left. The axis runs from −<em>record</em>&nbsp;to&nbsp;0 and does not straddle a
      trigger. Entering or leaving Roll moves the time window onto the new axis. A window from the other side of
      that switch could hold no samples at all.
    </p>
    <p>
      Use Roll for signals that a trigger cannot help with. Examples are a drifting bias, a thermal effect, a supply that sags over seconds, or a slow sweep by hand. These have a period comparable with the record, or no period
      at all. Set a long record (up to a second) and watch it scroll.
    </p>
    <p>No trigger means four things. All four show on screen:</p>
    <ul>
      <li>The chart carries a <strong>Rolling</strong> badge.</li>
      <li>
        <strong>No trigger line and no trigger marker are drawn.</strong> The level, the slope and the hysteresis
        had no part in where this window starts. A line across the trace would be read as something it is not.
        Those controls are disabled in the Trigger panel while Roll is selected.
      </li>
      <li>There is no <em>Untriggered</em> flag, since nothing was meant to trigger.</li>
      <li>A saved Roll capture reopens with t&nbsp;=&nbsp;0 at its right-hand edge, which is where it was.</li>
    </ul>
    <p>
      The window is built <strong>when it is asked for</strong>, not committed on a clock. A rolling display
      costs only what the screen reads. A drop in the stream shortens the history available for a moment. It does
      not splice two pieces together. A rolled record is never marked spliced, because a window that would cross
      a break is refused.
    </p>

    <h2>The chart</h2>
    <p>
      Time runs across the chart, and <strong>zero is the trigger</strong>. Anything before it is negative. The
      decay surfaces use the same convention. The dashed vertical line marks t = 0. The dashed horizontal line is
      the trigger level, with its grab handle at the right-hand edge. When the level is off the top or bottom of the window, the handle becomes an arrow. The arrow points the way the level went. It does not disappear.
    </p>
    <p>
      The scope draws the left input in <strong>blue</strong> and the right input in <strong>orange</strong>. The legend row's <strong>L</strong> and <strong>R</strong> switches use the same colours. Math 1 is violet and Math 2
      is dashed pink. Reference traces are teal and olive. These are the built-in colours; you can change them.
    </p>

    <h3>Line colours</h3>
    <p>
      Click the small sample before a chip on the legend row to change that line for this measurement only.
    </p>
    <ul>
      <li>
        <strong>L</strong> and <strong>R</strong>: colour only. A trace you captured is always drawn solid. A dash
        beats against the sample grid and seems to shimmer as the window moves.
      </li>
      <li><strong>Math 1</strong> and <strong>Math 2</strong>: colour and style.</li>
      <li>
        The <strong>Residual</strong> chip appears while the THD residual is drawn. It has a sample for each input:
        colour and style.
      </li>
      <li>
        A stored capture: colour only, the same for both of its inputs. Without one, its left input is teal and its
        right input olive, a little paler for each capture after the first.
      </li>
      <li>
        <strong>Reset</strong> puts the line back to the bench's own, set in Configuration &#9656;
        <strong>Chart lines</strong>, in the <em>Oscilloscope</em> group. That group also holds the mask and the
        X–Y figure.
      </li>
      <li>
        The zoom bar, the Math and measurement pickers, History, reports and screenshots use the same colours. The
        eye view keeps its own blue and orange until you choose a colour for L or R.
      </li>
    </ul>

    <h3>The zoom bar</h3>
    <p>
      <strong>The zoom bar</strong> across the top of the chart is the whole record, drawn small. A box on it
      shows which part of the record the chart below is looking at. It works like this:
    </p>
    <ul>
      <li>Drag the box to move the window.</li>
      <li>Drag either edge of the box to resize it.</li>
      <li>Click anywhere on the bar to jump there. The span stays the same.</li>
    </ul>
    <p>
      The dashed amber line on the bar is the trigger. So the bar says where you are in the record. That holds even when the chart shows a tenth of a millisecond of it. The bar has the whole width of the chart. The record's own
      timebase and the window's length are on the chart's status line a few pixels below. So the bar spends its
      width on the picture.
    </p>
    <p>
      The box and the chart are <strong>one window</strong>. Dragging the box, dragging the plot and pressing
      Back all move the same thing. So the bar always shows where the chart really is.
    </p>
    <p>
      <strong>Drag to zoom, double-click to reset.</strong> A zoom is not only a magnification. The window is
      sent to the analyzer. The analyzer cuts the record to it. Once the window holds no more samples than the chart has columns, the analyzer sends <strong>every sample</strong>. Until then it sends a min/max summary. The header says which one you are looking at. <em>Every sample drawn</em> is what makes an edge or
      a rise time believable. Zoomed out, each column carries both extremes of what it spans. So nothing narrower
      than a column can hide.
    </p>
    <ul>
      <li><strong>Back</strong> steps out one zoom at a time.</li>
      <li><strong>Set axis</strong> writes the window into the Vertical item's boxes.</li>
      <li><strong>Reset zoom</strong> goes all the way out.</li>
    </ul>

    <h3>Vertical</h3>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>V/div and Centre (V)</td>
          <td>
            <p>
              A scope's vertical pair, not a top and a bottom. The window is eight divisions of a round
              figure, centred where you put it. You read a graticule by counting squares. That works only if a
              square is a round number.
            </p>
            <p>
              Two tiles, each with <strong>−</strong> and <strong>+</strong>, like the timebase. V/div steps the
              ladder. Press the figure to open the same kind of grid. <strong>Centre</strong> has no ladder. Its
              buttons move it <em>one division</em> at a time, whatever the V/div is. You can also type a figure
              straight into it.
            </p>
            <p>
              The ladder runs from 10 µV/div to 50 V/div. The bottom is under the analyzer's own noise floor,
              which is the point of having it.
            </p>
          </td>
        </tr>
        <tr>
          <td>Autoscale (V/div)</td>
          <td>
            The button at the right of the tile. It is a <em>toggle</em>. Pressed, it fits the vertical to the whole of what is drawn, checked history items included. It centres the window on that. That is
            Autofit's vertical half on its own. Left on, it keeps doing so as the signal changes, and it lights
            while it is on. See <a href="#scope-autoscale">Autoscale</a>.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Display</h3>
    <p>
      The <strong>Display</strong> item holds four sections: <strong>View</strong>, <strong>Display</strong>,
      <strong>Persistence</strong> and <strong>Cursors</strong>. <strong>Time window</strong> appears under View
      only in the X–Y view.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>View: Y–T, X–Y</td>
          <td>
            Which picture the chart draws: <strong>Y–T</strong> (the waveforms against time) or
            <strong>X–Y</strong> (one input against the other). Each has a small figure of the picture it
            draws. The chosen one is in colour and the other is grey. See <strong>The X–Y view</strong> below.
          </td>
        </tr>
        <tr>
          <td>Channels (L / R)</td>
          <td>
            Which captured inputs are drawn, each in its own trace colour while it is. An input that is not being
            captured is still shown, greyed out, and says where to turn it on.
          </td>
        </tr>
        <tr>
          <td>Drawing</td>
          <td>
            How one sample is joined to the next: <strong>Lines</strong>, <strong>sin(x)/x</strong> or
            <strong>Dots</strong>. See <strong>How the trace is drawn</strong> below. The last two need the
            samples themselves. They apply only where the window is tight enough for the header to read
            <em>every sample drawn</em>. Where it is not, the chosen button is <strong>dimmed</strong> and says
            so on hover. The trace is lines until you zoom in far enough.
          </td>
        </tr>
        <tr>
          <td>Show</td>
          <td>
            <p>Four buttons. Each is lit when it is on:</p>
            <ul>
              <li><strong>Trigger level</strong> draws the level line and its hysteresis band over the trace, with the grip that drags it.</li>
              <li><strong>Residual</strong> draws each channel again with its fitted fundamental taken out. See <strong>The residual</strong> below.</li>
              <li><strong>Thick lines</strong> draws a heavier trace. It is on by default.</li>
              <li><strong>Show data points</strong> puts a marker on every captured sample. It is drawn only where the window is tight enough for the chart to hold real samples. A marker on a min/max column would mark the column.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Persistence</td>
          <td>
            How many records the chart keeps. See <strong>Persistence</strong> below. Off draws each record over
            the last. Anything else keeps a history behind it.
          </td>
        </tr>
        <tr>
          <td>Cursors</td>
          <td>
            Two pairs of measuring lines. See <strong>Cursors</strong> below. Switching a pair on places it a quarter and three quarters across the window. So there is always something to grab.
          </td>
        </tr>
        <tr>
          <td>Autofit</td>
          <td>
            It is on the chart card's toolbar. It fits both axes to what is on screen. The time window becomes
            the whole record. The V/div and the centre fit the visible traces, checked history items included. A
            stored capture taller than the live one is framed, not left running off the top. It is a press and
            never automatic. For the other way to frame an unknown signal, see <strong>Autoset</strong>.
          </td>
        </tr>
      </tbody>
    </table>

    <div class="manual-note">
      <p>
        <strong>The Display panel uses buttons, not tick boxes.</strong> Six labelled rows is the tallest way to
        put six settings on a rail whose problem is height. Each button is lit when it is on and recessed when it
        is off. So the state does not depend on telling two colours apart. Hover a button to see its name and what
        it does.
      </p>
      <p>
        <strong>The same goes for the panels.</strong> What a panel is for is on its round icon. Hover the icon and
        the sentence that used to sit under the controls appears. What a panel says about <em>right now</em>
        stays where you can see it: a warning, a count, a pass/fail tally.
      </p>
    </div>

    <h2>How the trace is drawn</h2>
    <p>
      <strong>Lines</strong> is what a scope has always drawn. It is exact wherever there are plenty of samples a
      cycle. Near the top of the band it stops being true. The analyzer's own filter limits the band of a
      sampled waveform. Between any two samples there is exactly one signal that it could have been. That signal
      is not the straight line.
    </p>
    <p>
      At 48 kS/s a 1 kHz tone has 48 samples a period, and the difference is invisible. A 20 kHz tone has 2.4.
      The samples land on a different part of every cycle. Lines between them draw a jagged shape whose peak
      wanders from cycle to cycle. That looks like amplitude modulation or a dirty generator. It is neither.
    </p>
    <p>
      <strong>sin(x)/x</strong> draws the band-limited waveform instead. Measured on a tone at 2.37 samples a
      period, straight lines are out by about a third of full scale. The reconstruction is out by under one per
      cent.
    </p>
    <p>
      <strong>Dots</strong> draws the samples and nothing joining them. It is the honest picture when you want to
      know where the samples fell. It can never show something that the analyzer did not measure.
    </p>
    <div class="manual-note">
      <p>
        <strong>It is reconstruction, not resolution.</strong> sin(x)/x adds no information. It draws the one
        waveform that fits the samples <em>and</em> the band limit the hardware already imposes. It is right
        because that band limit is real: the ADC cannot pass anything above Nyquist. It would be as wrong as the straight lines, in a different direction, for a signal that broke the limit.
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>Both need the samples, and a wide window has none.</strong> Past a couple of samples a column,
        the analyzer sends both extremes of each column instead of the samples. Which values fell where inside one
        column is exactly what that leaves out. So on a wide window both modes fall back to lines, and the rail
        says so. Zoom in until the chart header reads <em>every sample drawn</em>.
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>What happens at the ends of the window.</strong> The reconstruction sums sixteen samples either
        side of every point it draws. At the edge of what is on screen it would have nothing to reach into. So
        the analyzer sends a margin of real samples beyond the window, and the chart never draws them. That makes
        the ends of a zoomed window as exact as its middle.
      </p>
      <p>
        At the <em>record's</em> own ends there genuinely is nothing outside. The reconstruction falls back to
        what it can see. The residual error there is largest on a signal near the top of the band. That is also where you are most likely to use this mode. If an end looks wrong, widen the capture, not the window.
      </p>
    </div>

    <h2>The signal path</h2>
    <p>
      The analyzer applies one step to the whole record before anything is drawn, measured or combined. <strong>It subtracts the record's own mean, per channel</strong>. So the picture and every figure beside it
      are of the same waveform. The trace sits on zero however much standing offset the input carries.
    </p>
    <div class="manual-note">
      <p>
        <strong>There is no AC/DC control, because the hardware has only one of them.</strong> Both the QA403 and
        a sound card block DC in hardware, with a corner near 0.2 Hz. So what reaches a capture is never the DUT's
        DC. It is the front end's own standing offset: about −4.5 mV on the left input, and different on the two
        channels. A <strong>DC</strong> setting could only ever show you that. It would read as a DUT offset and
        it is not one. So it was taken out on 27 November 2026. A measurement saved while the control existed
        reopens with the mean subtracted, whichever way it was stored.
      </p>
      <p>
        <strong>It is the mean and not a high-pass, and that is the more correct operation here.</strong> What is
        removed is a constant. Subtracting the mean removes a constant <em>exactly</em>. There is no corner to choose and no settling. Nothing rings at the start of the record, where the pre-trigger is read. It is
        the <em>record's</em> mean, not the window's. So scrolling along the record does not move the trace up and
        down.
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>The in-path filter has been taken out for now.</strong> A low-pass, high-pass, band-pass and notch
        used to sit here. They were removed on 18 November 2026, to be rebuilt properly later. The arithmetic was
        not the problem. The filter ran forward and then backward so that it added no delay. In the middle of a
        record it was exact. The ends were not. Filtering a sample needs signal on <em>both</em> sides of it. A
        record has none outside itself. Something had to stand in for the missing signal. It left the first and last period of the corner wrong by up to a third of full scale. On a tone sitting on the corner, the first millisecond
        overshot the settled amplitude by 69&nbsp;%.
      </p>
      <p>
        Bounding that error is not the same as removing it. Removing it means filtering the record <em>in
        context</em>, with a margin of real samples either side. That is a change to how a capture is taken.
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>Every reading is of the trace on screen. What is stored is not.</strong> Every level figure is of
        the trace with the mean taken off. The figures are of what is on screen, which is the only honest
        arrangement. The samples in a saved result are always the capture as it arrived. A stored capture keeps whatever offset its front end had. A later build can read it a different way.
      </p>
    </div>

    <ManualDiagram
      :chart="displayChain"
      label="Flowchart of the display path: samples in volts, the record's mean removed, then column slices or raw samples and the chosen drawing; readings, cursors and math are taken on the samples themselves."
      caption="What a sample goes through before you see it."
    />

    <h2>The X–Y view</h2>
    <p>
      <strong>View ▸ X–Y</strong> throws the time axis away and plots the left input against the right. The same
      picture has three names: a goniometer, a vectorscope and a Lissajous figure. Two channels become a
      <em>shape</em>, not two traces. You read the shape at a glance. On a time axis the same information is
      &ldquo;two traces that look similar&rdquo;. For the round display that audio engineers use, with a
      correlation meter, see
      <button type="button" class="manual-link" @click="showPage('goniometer')">Goniometer and correlation</button>.
    </p>
    <table>
      <thead>
        <tr>
          <th>What you see</th>
          <th>What it means</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>A straight line up to the right, at 45°</td>
          <td>A matched pair, in phase. The dashed diagonals are drawn for exactly this comparison.</td>
        </tr>
        <tr>
          <td>A straight line at some other angle</td>
          <td>In phase, but one channel is louder. The <strong>Right / left</strong> row says by how much.</td>
        </tr>
        <tr>
          <td>A straight line up to the <em>left</em></td>
          <td>Out of phase: one lead is inverted, or the pair is wired the wrong way round. Correlation reads −1.</td>
        </tr>
        <tr>
          <td>A circle</td>
          <td>A quarter period apart: 90°, which is what a single reactance does.</td>
        </tr>
        <tr>
          <td>An ellipse</td>
          <td>Everything in between. The fatter it is, the nearer 90°.</td>
        </tr>
        <tr>
          <td>A loop with a kink, or a bowtie</td>
          <td>A nonlinearity between the two: a crossover region, a clipping stage, a magnetic hysteresis loop.</td>
        </tr>
        <tr>
          <td>A fuzzy cloud</td>
          <td>The two are unrelated, or one of them is noise.</td>
        </tr>
      </tbody>
    </table>
    <p>
      Three readings travel with the figure. They appear in the <strong>Selected measurements</strong> table
      under <strong>Channel delay</strong>:
    </p>
    <ul>
      <li>
        <strong>Correlation</strong> is Pearson's r over the pairs drawn. It is +1 when the two move together. It is 0 when they are unrelated or a quarter period apart. It is −1 when they are mirror images. It is the one
        figure here that is always meaningful.
      </li>
      <li>
        <strong>Phase</strong> is how far the right input lags the left. It is <em>signed</em>. The figure is
        quoted only when both channels carry one common tone. On two different tones the figure is a knot, and no
        single number is its phase.
      </li>
      <li><strong>R/L ratio</strong> is the amplitude ratio: the right input's AC RMS over the left's.</li>
    </ul>
    <div class="manual-note">
      <p>
        <strong>Both axes take the same V/div, and the plot is square.</strong> The first reading anyone takes
        off this picture is whether the line sits at 45°. Different scales on the two axes would tilt it by an
        amount that no axis label reveals. A matched pair would read as a mismatched one. So the
        <strong>Vertical</strong> section's V/div sets both axes, over eight divisions. The centre offset does
        not apply here.
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>Turn Persistence on.</strong> A single record's figure is a thin loop. You read a goniometer as
        a <em>density</em>. That makes a wandering phase, an intermittent channel or a once-in-a-while glitch
        visible at all. See <strong>Persistence</strong> below. It works the same way here, and this is where it
        earns the most.
      </p>
    </div>
    <p>
      The figure is drawn from <strong>pairs of samples</strong>. That is why it has its own sample count.
      Everywhere else this screen can summarise a wide window as both extremes of each column. Here it cannot. A
      column's minimum and maximum say that the two channels each reached those levels somewhere in that stretch.
      They throw away which value of one went with which of the other. That pairing is the whole of what this picture is.
    </p>
    <ul>
      <li>A long window is drawn from its <em>first</em> 8192 pairs, and the panel says so. Narrow the window to move the stretch.</li>
      <li>
        Taking every n-th pair instead would cover the whole window. It is the way that lies. A stride near a
        whole number of periods collapses an ellipse onto a line. You would read a phase error as a matched pair.
      </li>
    </ul>
    <p>
      The <strong>Time window</strong> section's <strong>From</strong> and <strong>To</strong> boxes choose which
      stretch of the record the figure is drawn from. The zoom bar is hidden here. It navigates a time axis, and
      this picture has none. There is no drag-to-zoom either. So those two boxes are the only control, and this is
      the only view that shows them. Switching to X–Y ends any zoom that the waveform view held. So the boxes and
      the picture always agree. The trigger line, the cursors and the notes belong to the waveform view. They come
      back with it.
    </p>
    <p>
      The X–Y view needs both inputs. If only one is captured, the panel says <em>Nothing to draw: an X–Y figure
      needs both inputs</em>. Tick both under Acquire ▸ Channels.
    </p>

    <h2>Cursors</h2>
    <p>
      Two pairs of measuring lines. Switch them on with the <strong>Time cursors</strong> and <strong>Level cursors</strong> buttons. They sit under Display and on the chart's toolbar.
      Drag them by the <strong>lettered grips on the chart</strong>: time along the bottom edge, level down the
      left. The number boxes beside each pair are the precise fallback. Switching a pair on places it a quarter and three quarters across the window. So it is never stacked where you cannot find it.
    </p>
    <p>
      The <strong>B</strong> box takes either a position or a <strong>span from A</strong>. The small
      <strong>abs</strong> / <strong>Δ</strong> button beside its label switches it, and the label follows. You
      place a pair either to mark two <em>places</em> or to mark one <em>interval</em>. In the second case the
      figure you have in mind is the interval. Typing 400 µs beats working out what 400 µs after −65 µs comes to.
      Only the box changes. B is always an absolute position underneath, so nothing else needs to know which way
      you typed it.
    </p>
    <p>
      <strong>Mode</strong> decides whether the level pair is placed by hand or follows the trace. It is the
      difference between measuring against a level you already know and measuring what the signal did.
    </p>
    <ul>
      <li>
        <strong>Manual:</strong> the two pairs are independent, and you drag each where you want it. Use it to
        measure against a rail, a threshold or a specified limit. There the whole point is that the line does
        <em>not</em> move with the trace.
      </li>
      <li>
        <strong>Track:</strong> you drag only the time cursors. The level cursors go wherever the trace is at those two times. A <strong>small square is drawn where each one sits</strong>. ΔV is then what the signal did between A and B. ΔV/Δt is its average slope over that stretch. Nothing needs lining up by eye.
        <ul>
          <li>
            <strong>Follows</strong> picks which trace. With two on screen the reading means nothing until it
            says which one it is of. The one you measure is often not the first in the list.
          </li>
          <li>
            The level grips go away, because the levels are a reading here, not a setting. The level button
            still draws their two lines, and the figures are printed whether or not you draw them.
          </li>
          <li>
            If the followed trace is off the chart, the reading becomes <em>absent</em>. The panel says
            <em>Nothing to follow: that trace is not on the chart</em>.
          </li>
        </ul>
      </li>
    </ul>
    <p><strong>Style</strong> decides where the figures are written. The two answers are the ones a bench scope offers:</p>
    <ul>
      <li>
        <strong>Fixed:</strong> every reading in one box on the plot, which you can <strong>drag
        anywhere</strong>. It gives you one place to look. It covers the trace only if you put it there. Where
        you leave it is forgotten when you close the app. The choice of style is not.
      </li>
      <li>
        <strong>Following:</strong> each line carries its own value, with a double-headed arrow between the pair
        that carries the difference. The figures are where the lines are, at the cost of text that moves as you
        drag. <strong>The arrows and their figures are red</strong>, in neither cursor's own colour. An arrow is
        a reading of the <em>span</em>, not of either line. In the lines' colour the two readings would read as
        one. An arrow is drawn only when both of its cursors are on screen. One pinned to the edge would read as
        a measurement to the edge.
      </li>
    </ul>
    <p>The readings are:</p>
    <ul>
      <li>
        <strong>Time cursors</strong> read where each one sits (<strong>Time A</strong>, <strong>Time B</strong>) and the time between them (<strong>Δt</strong>). They also read <strong>1/Δt</strong>. 1/Δt is the frequency of whatever
        you have put them a cycle apart on. That is a different claim from the measured
        <strong>Frequency</strong> in the table. That one is taken between crossings of the settled middle. If the
        two agree, that is a check. If they disagree, that is itself a reading.
      </li>
      <li>
        <strong>Level cursors</strong> read each level (<strong>Level A</strong>, <strong>Level B</strong>) and
        <strong>ΔV</strong>. They do not limit anything. A pair of levels names no stretch of the record.
      </li>
      <li>
        With <strong>both</strong> pairs on there is one more reading: <strong>ΔV/Δt</strong>, the level
        difference over the time between the cursors. Put them either side of the straight part of an edge and it
        is a slew rate. Put them anywhere else and it is the average slope of whatever lies between them. That
        is a different claim. It is written with the denominator scaled, 20.3 V/ms and not 20 300 V/s, the way a
        datasheet quotes one.
      </li>
    </ul>
    <p>
      <strong>While the time pair is on, the readings under the chart cover only the stretch between the cursors</strong>. They do not cover the whole window. The table says so above them. The window travels to the
      analyzer and the analyzer measures those samples afresh. Limiting the readings to the drawn picture would
      read the min/max columns. That would not be a measurement. A pair with no span, or one dragged entirely off
      the record, limits nothing. The panel goes back to the window's own figures. It does not quote them under a
      heading that says otherwise.
    </p>
    <p>
      Cursors belong to the session, not to the measurement. They are not saved with it. They do not come back
      when you reopen it. They are not in a report. A note you want to keep is an <strong>annotation</strong>.
      See <button type="button" class="manual-link" @click="showPage('charts')">Charts</button>.
    </p>

    <h2>Measurements</h2>
    <p>
      Pick readings with the <strong>+</strong> in the <strong>Selected measurements</strong> table under the
      chart, or with the <strong>+</strong> in the legend row. Read them in that table. The dialog is titled
      <strong>Add or remove measurements</strong>. A new measurement starts with three readings: <strong>Pk-Pk</strong>,
      <strong>RMS</strong> and <strong>Freq</strong>.
    </p>
    <p>
      <strong>The analyzer measures every reading. The picture is not read.</strong> Max, Min and Pk-Pk would
      survive the drawing, because both extremes of every column are kept. Nothing else would. An average of
      column maxima is an average of the envelope. A rise time read off a column pair is a reading of the column
      width. So the analyzer takes the whole set on the samples themselves, at full resolution, over the window on
      screen.
    </p>
    <ManualDiagram
      :chart="readingFlow"
      label="Flowchart: the samples of the window go to the analyzer, which measures the readings on them. Readings are not taken from the drawn columns."
      caption="Where a reading comes from."
    />

    <h3>The dialog</h3>
    <p>
      Pick readings from a figure of each. The four tabs are <strong>Vertical</strong> (how tall),
      <strong>Horizontal</strong> (how long), <strong>Miscellaneous</strong> and <strong>Channel delay</strong>.
      Each tab has headings of its own. <em>Peaks</em>, <em>Levels</em>, <em>Averages</em>, <em>RMS &amp;
      spread</em> and <em>Shape</em> are on the first tab. A heading says what its members have in common. That
      usually tells two near-identical names apart: <em>Top</em> and <em>Base</em> are settled levels, while
      <em>Max</em> and <em>Min</em> are extremes.
    </p>
    <p>
      <strong>Source</strong>, at the top of the dialog, says which trace you are ticking tiles for. It is the left input, the right input, or either math channel. Tick a reading, switch the source, and tick it again. It then
      appears once for each source. The ✕ beside a row in the table takes off <em>that</em> row, so the same
      measurement on the other input stays.
    </p>
    <p>
      The Channel delay group is the exception. It has no source to choose. A phase, a skew or a correlation is
      not a reading either channel has on its own. So it has one row.
    </p>
    <div class="manual-note">
      <p>
        <strong>A selection outlives a capture.</strong> You can ask for a reading on a trace that this
        measurement is not reading. An example is the right input when only the left is ticked, or a math channel
        with no operation chosen. The reading then has no row until the trace exists. The dialog says so and does
        not refuse. Otherwise you could not set up a measurement before making it.
      </p>
      <p>
        Readings chosen before this control existed are shown on <em>every</em> trace. That is what they always
        meant. They stay that way until you use the dialog again.
      </p>
    </div>

    <h3>The 33 readings</h3>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Reading</th>
          <th>What it is</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Max, Min, Pk-Pk</td>
          <td>The extremes of the window, and the distance between them.</td>
        </tr>
        <tr>
          <td>Mean, RMS, AC RMS</td>
          <td>
            The average of the samples. The true RMS, with the mean included. The RMS about the mean. On a
            signal that rides on an offset, AC RMS is the figure to quote.
          </td>
        </tr>
        <tr>
          <td>Crest</td>
          <td>Peak over true RMS. It is 1.41 for a sine, 1.00 for a square, and higher for anything peaky.</td>
        </tr>
        <tr>
          <td>Top, Base, Amplitude</td>
          <td>
            The two <em>settled</em> levels, taken from a histogram of the samples. They do not come from the
            maximum and the minimum. That is the whole difference between a rise time that is right and one that
            reads fast. A square that overshoots reaches well past the level it settles at. The edge is timed
            between the settled pair. Amplitude is top less base.
          </td>
        </tr>
        <tr>
          <td>Freq, Period, +Width, −Width, +Duty, −Duty</td>
          <td>Measured between crossings of the middle of the top and base. They are interpolated between samples.</td>
        </tr>
        <tr>
          <td>Rise, Fall</td>
          <td>10 % to 90 % of the first clean edge, against the settled pair. See the floor below.</td>
        </tr>
        <tr>
          <td>Rise slew, Fall slew</td>
          <td>
            <p>
              The same edge as a rate: <strong>0.8 × amplitude ÷ the edge time</strong>. That is the classical
              10–90 % slew rate. It is eight tenths because that is the part of the swing a 10–90 % time spans.
              It is written with the denominator scaled, 2.400 V/µs and not 2.4 MV/s, the way a datasheet quotes
              one.
            </p>
            <p>
              The falling edge is given as a <strong>magnitude</strong>, so the two compare directly. An amplifier
              whose two differ has an asymmetric output stage.
            </p>
            <p>
              Both share the floor below, and it bites them harder than it bites Rise and Fall. A rate read off
              the analyzer's own edge is the analyzer's. They are offered for the captured inputs only. A slew
              rate of a derivative would be V/s².
            </p>
          </td>
        </tr>
        <tr>
          <td>Overshoot, Preshoot</td>
          <td>How far past the top, and below the base, the record goes, as a percentage of the amplitude.</td>
        </tr>
        <tr>
          <td>Cycle mean, Cycle RMS, Cycle stdev</td>
          <td>
            <p>
              The same three levels over <em>one period</em> instead of over the window. They are often the
              right ones. A timebase almost never leaves a whole number of cycles on screen. The part-cycle
              biases the whole-window RMS of a periodic signal:
            </p>
            <ul>
              <li>by up to 0.4 % with ten cycles in view;</li>
              <li>by 1.9 % with two;</li>
              <li>by 3.6 % with one.</li>
            </ul>
            <p>
              The worst case is an eighth of a cycle past a whole number. The bias is exactly nothing at a whole
              number, and a quarter past it. On a <em>transient</em> the reverse holds. The window's own figure
              is the one that means something. That is why both are reported.
            </p>
          </td>
        </tr>
        <tr>
          <td>Time@max, Time@min</td>
          <td>
            When the extremes fell, on the chart's own axis. The time is negative anywhere in the pre-trigger. It
            is the <em>first</em> such sample, so a clipped flat top says where the clipping began.
          </td>
        </tr>
        <tr>
          <td>Area, Cycle area</td>
          <td>The integral of the window, and of one period, in volt-seconds.</td>
        </tr>
        <tr>
          <td>Phase, Skew, Correlation, R/L ratio</td>
          <td>
            The Channel delay group. See the table below.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>A reading that the waveform does not have is left out.</strong> A period needs two crossings. An
      edge needs two settled levels. A record with one level (DC, silence, structureless noise) has neither. So
      the list is simply shorter. The analyzer does not try to decide whether a waveform &ldquo;has&rdquo; a top.
      A sine's samples really do pile up at the peaks. So no test separates it from a square. Every bench
      instrument quotes a top and a base for a sine anyway.
    </p>
    <p>
      <strong>The floor under Rise and Fall:</strong> nothing faster than about 4 µs on an edge this analyzer
      produced is the DUT. See <strong>What it cannot show you</strong> at the end of the page.
    </p>

    <div class="manual-note">
      <p>
        <strong>The inputs are AC-coupled</strong>, on the QA403 and on every sound card. A DC offset applied to an
        input moves the trace for about a second and then it returns. So <strong>Mean</strong> on a quiet input is the analyzer's own residual offset. It is a few millivolts, it differs on each channel, and nobody corrects it.
        It is not the DUT's DC. Measure DC with a multimeter.
      </p>
    </div>

    <h3>Channel delay</h3>
    <table>
      <thead>
        <tr>
          <th>Reading</th>
          <th>What it is</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Phase</td>
          <td>
            How far the right input lags the left. It comes from the argument of each channel's own single-bin
            transform. It is absent in three cases. The two channels may disagree about their frequency. Either may be silent. Or one number may not be this figure's phase.
          </td>
        </tr>
        <tr>
          <td>Skew</td>
          <td>
            That same lag written as a time. It is the phase divided by the frequency, not a second measurement.
            So it is defined exactly where the phase is. It carries the same ambiguity beyond half a period.
          </td>
        </tr>
        <tr>
          <td>Correlation, R/L ratio</td>
          <td>
            Pearson's r over the pair, and the right input's AC RMS over the left's. The correlation is the one
            figure here that is always meaningful.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>The Selected measurements table</h3>
    <p>
      The <strong>Selected measurements</strong> tab of the drawer shows the readings you are watching, large
      enough to read at a glance. Its header has three buttons and a count:
    </p>
    <ul>
      <li>The <strong>+</strong> opens the picker.</li>
      <li>The bar-chart button turns the <strong>statistics</strong> columns on and off.</li>
      <li>
        The circular arrow is <strong>Clear statistics</strong>. It clears what the statistics have accumulated and starts counting again. It does not take any rows off the table. The ✕ beside a row does that.
      </li>
      <li>The count beside the buttons is the number of records the statistics cover.</li>
    </ul>
    <p>
      Each row has a figure, the trace and the reading's name (for example <em>L · Pk-Pk</em>), and its value. When
      the time cursors are on, a teal line above the table says <em>Between the cursors</em>. When nothing is
      chosen the table says <em>Nothing chosen. Press + above to put a reading here.</em>
    </p>

    <h3>Statistics</h3>
    <p>
      Statistics are <strong>on</strong> for a new measurement. Each row then gains six columns: <strong>Mean</strong>, <strong>Min</strong>, <strong>Max</strong>, <strong>Pk-Pk</strong> (how far it has wandered), <strong>Stdev</strong> (standard deviation) and <strong>Count</strong>. What a single reading says is
      what this capture was. What a column of readings says is whether the DUT is steady. A peak-to-peak of 306 mV
      every record is one amplifier. A peak-to-peak of 306 mV on average that wanders over 3 mV is another. Nothing
      on a per-record display tells them apart.
    </p>
    <div class="manual-note">
      <p>
        <strong>Count is records this screen read, not records the run committed.</strong> The screen fetches a
        record when the run's own counter moves. So every record counted is a distinct capture. But a run commits
        faster than a browser polls, and the ones in between are never fetched. Every figure beside the count is
        of those same records.
      </p>
      <p>
        The count starts again on its own whenever a reading stops meaning the same thing. That happens when you change a capture setting, the stretch of the record being measured, the cursors, or either math channel's operation. A mean over two
        settings is a mean of two different measurements, and the figure would not say so.
      </p>
    </div>
    <p>
      A reading that the waveform has not got shows a <strong>dash</strong> here. The panel above leaves it out
      altogether. The difference is that here somebody asked for it. In a list nobody chose, a short list is
      honest. In a fixed set of rows that you picked, a blank reads as something that failed to arrive.
    </p>
    <p>
      The chosen measurements, and whether statistics are kept, are saved with the measurement and printed in a
      report. What they have <em>averaged to</em> is not. That is a history of a run, not of the capture. So a
      reopened result shows its chosen rows and no statistics.
    </p>

    <h3>Reading over time</h3>
    <p>
      The <strong>Reading over time</strong> tab plots one of the chosen readings against the records it came
      from. Pick the <strong>Reading</strong> from the dropdown. It offers exactly the rows the table shows. Then
      pick the <strong>Plot</strong>:
    </p>
    <table>
      <thead>
        <tr><th>Plot</th><th>What it shows</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Trend</td>
          <td>
            Each record's reading against the record it came from, with the mean dashed and ±1σ shaded. It
            shows drift, a step, and a once-an-hour glitch.
          </td>
        </tr>
        <tr>
          <td>Distribution</td>
          <td>
            How often each value came up. A bell is noise. Two groups with a gap between them are something
            switching. A long tail on one side is a reading that is usually fine and occasionally much worse.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Why this tab exists.</strong> Mean, Min, Max, Pk-Pk and Stdev are <em>order-free and
      shape-free</em>. Four different cases give the same five figures:
    </p>
    <ul>
      <li>a reading that drifted steadily across a run;</li>
      <li>one that sat still and jumped once;</li>
      <li>one that alternates between two values every record;</li>
      <li>a bell, and two clusters a long way apart whose mean no record ever read.</li>
    </ul>
    <p>Those are four different faults, and each of them is one glance at a plot.</p>
    <div class="manual-note">
      <p>
        <strong>The axis is labelled against its own middle.</strong> Every reading on this screen is written to
        four significant figures. That is right for a reading. It is useless for an axis fitted to a spread. A
        peak-to-peak of 1.419 V that wanders over 44 µV would have three ticks that all read <code>1.419 V</code>.
        So the middle tick is the value, and the others are signed offsets from it: <code>1.419 V</code> with
        <code>+43.67 µV</code> above and <code>−43.67 µV</code> below.
      </p>
      <p>
        A record that the measurement had no reading on is a <strong>gap in the trend</strong>. It is never a
        zero and never joined across. A frequency that keeps losing its second crossing is exactly what this tab
        is for. The distribution leaves those records out, because it has no place on a value axis to put them.
      </p>
    </div>
    <p>
      The plot keeps the newest <strong>1024</strong> readings. The statistics beside it go on counting every
      record read, and the caption says so when the two differ. Which reading is plotted, and which of the two
      pictures is drawn, are saved with the measurement. What the plot has <em>accumulated</em> is not. That is a
      history of a run, not of a capture. The app throws it away whenever a capture setting makes the records stop
      being comparable.
    </p>

    <h2 id="scope-math">The math channels</h2>
    <p>
      <strong>Math 1</strong> and <strong>Math 2</strong> each draw one more trace, computed from the captured
      waveforms. Press either button under Math (or either chip in the legend row). A dialog opens with the
      operations as figures, and <strong>Source A</strong> and <strong>Source B</strong> under them. So
      <em>which</em> inputs the expression reads is up to you. The button and the axis then write the sockets, not
      A and B: <em>L − R</em>, <em>R − L</em>, <em>dR/dt</em>.
    </p>
    <ul>
      <li>The tiles sit under two headings: <strong>Two traces</strong> (A − B, A + B, A × B, A ÷ B) and <strong>One trace</strong> (−A, dA/dt, ∫A dt). That also tells you when Source B does anything.</li>
      <li>Each figure draws the operands faintly in their own inks. It draws the <em>result</em> over them, in the colour that channel will use. So what comes out of A × B is a picture, not a sign.</li>
      <li>The footer writes the whole expression out.</li>
      <li>Nothing is applied until you press <strong>Apply</strong>. <strong>Turn off</strong> is how a channel goes away.</li>
    </ul>
    <p>
      <strong>An operand can be a number instead of an input.</strong> On a Two traces operation, pick
      <strong>Number</strong> under Source A or Source B and type it in the box that appears. The button, the axis and
      the footer then write the number: <em>L × 2</em>, <em>L − 0.5</em>, <em>1 ÷ R</em>. Only one operand can be a
      number, and only on a Two traces operation: −A of a number would be a flat line. What the number means
      depends on the operation, and a line under the box says which:
    </p>
    <ul>
      <li><strong>A − B and A + B:</strong> it is in volts, an offset. L − 0.5 moves the trace down by half a volt.</li>
      <li><strong>A × B:</strong> it is a plain factor, and the trace stays in volts. L × 10 is L scaled up ten times, the way you would undo a 10:1 probe, not volts squared.</li>
      <li><strong>A ÷ number:</strong> also a plain number, and the trace stays in volts. L ÷ 0.1 reads the current through a 0.1 Ω shunt, in amps although the axis says V.</li>
      <li><strong>Number ÷ B:</strong> the number is in volts, so the trace is a ratio, as A ÷ B is. Like A ÷ B, it rails at ±1000 each time B crosses zero.</li>
    </ul>
    <p>
      Each derived trace has <strong>its own axis on the right</strong>. That is not a nicety. A differential reading is often a thousandth of what it came from. An example is the millivolts of difference between two ten-volt signals. On the waveforms' own axis that is a flat line on zero. Several operations are not in volts at all,
      and the axis says which unit it is in. Math 1 is violet and Math 2 is <strong>dashed</strong> pink. Neither is
      a shade of an input's, because a derived trace belongs to neither. The dash tells the two apart in a
      black-and-white report. Both channels on cost 144&nbsp;px of plot width to the two axes. That is the price of
      asking for two.
    </p>
    <p>
      <strong>Each has its own vertical scale.</strong> While a math channel is drawing, the Math panel carries the same pair as the Vertical panel. That is a <strong>per-division</strong> stepper and a <strong>centre</strong>.
      They are written in that operation's own unit: 10.00&nbsp;V/ms for a derivative, a bare number for a ratio,
      V² for a product. Eight divisions make the window. So you count a derived trace in squares exactly as you
      count a waveform.
    </p>
    <p>
      Its <strong>Autoscale</strong> works like V/div's and is <strong>on</strong> to begin with, because this
      axis ranged itself before the control existed. Left on, it keeps the trace framed while the signal changes.
      It <em>holds</em> while the picture is still good, and does not re-derive on every record. A scale that
      re-ranges continuously makes a wobbly trace hard to read and the graticule uncountable. Turn it off to pin the
      scale where it is.
    </p>
    <div class="manual-note">
      <p>
        The centre matters more here than on the volts axis. A difference and a derivative sit near zero. But
        <strong>A ÷ B</strong> sits at one, and <strong>A × B</strong> sits on its own DC term. A product of two
        tones has one. On either of those, the centre is what brings the trace onto the window at all. The buttons
        move it one division at a time.
      </p>
      <p>
        The pair shows only while that channel has something to draw. An axis labelled for a quantity that nothing
        draws would say nothing, and its Autoscale would have nothing to follow.
      </p>
    </div>
    <table>
      <thead>
        <tr>
          <th>Operation</th>
          <th>Unit</th>
          <th>What it is for</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>A − B</td>
          <td>V</td>
          <td>
            A <strong>software differential probe</strong>, and the one most of this exists for. It shows what is across a transformer winding, a bridged output, a current shunt or a ground loop. Neither end need be at ground. There is no second entry for B − A. A differential reading has a sign, and swapping the
            two sources sets it.
          </td>
        </tr>
        <tr>
          <td>A + B</td>
          <td>V</td>
          <td>Twice the common-mode part of a differential pair. Also the sum of a push-pull stage's two halves.</td>
        </tr>
        <tr>
          <td>A × B</td>
          <td>V²</td>
          <td>
            Instantaneous power, where one channel measures a voltage and the other the current through a shunt.
            Divide by the shunt's ohms to read watts. The trace itself is in V², because this screen does not
            know that one of your inputs is a current.
          </td>
        </tr>
        <tr>
          <td>A ÷ B</td>
          <td>—</td>
          <td>
            A ratio, <strong>railed at ±1000</strong>. It is meaningful only where B is a settled level. Against
            two AC waveforms the denominator passes through zero every cycle, and the trace rails there. The panel
            counts the rails and reports them. For a transfer function, use the frequency-response measurement.
          </td>
        </tr>
        <tr>
          <td>−A</td>
          <td>V</td>
          <td>One input inverted. Use it to compare an inverting stage with its own input.</td>
        </tr>
        <tr>
          <td>dA/dt</td>
          <td>V/s</td>
          <td>
            The slope. It is a <strong>slew-rate trace</strong>, written in V/µs at anything a real amplifier
            does. Read the caveat below before you quote a figure off it.
          </td>
        </tr>
        <tr>
          <td>∫A dt</td>
          <td>V·s</td>
          <td>
            The running integral, which is a flux or a charge. The window's mean is removed first. So the trace
            starts at zero and is the AC part's integral, not an absolute one.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The three one-operand entries read <strong>Source A</strong> alone. Source B is dimmed while one of them is
      chosen, with a line that says it does nothing here. It is dimmed, not disabled. It is still set where you
      want it when you go back to a two-input entry. The <strong>Selected measurements</strong> table gives each derived trace the same readings that every waveform gets. They are peak to peak, RMS, period, rise time and the rest. Each is written in the trace's own unit. Peak to peak of L − R is exactly what a differential probe is for.
    </p>
    <div class="manual-note">
      <p>
        <strong>A derivative is honest about the analyzer, not about the DUT.</strong> Differentiation lifts the
        top of the band by 6 dB per octave. At 192 kS/s that is some 73 dB over 20 Hz. So on a quiet signal the
        trace is a picture of the quantisation noise, not of the waveform.
      </p>
      <p>
        The fastest edge this analyzer can produce rises in about 4 µs against a 5.2 µs sample interval. So a slope that you read off a fast edge is <em>its</em> slew rate. The exception is a DUT slower than roughly 1 V/µs. For a
        real figure, drive the DUT and the right input from the same generator and compare. Or use the
        power-bandwidth method on <strong>THD vs frequency</strong>, where slew limiting reads as distortion that
        climbs as roughly f².
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>The derived waveform is computed on the samples, never on what is drawn.</strong> Where a window
        is wide, the chart draws both extremes of each column and not every sample. The difference of two
        <em>envelopes</em> is not the envelope of a difference. The two extremes need not even fall at the same
        instant.
      </p>
      <p>
        Test: a pair of 1 V sines a millivolt apart. Subtracting the envelopes gives a flat −1 mV. The real
        difference is a 3 kHz sine of ±1 mV. The envelope result has the wrong sign, the wrong shape and no
        minimum at all. So the analyzer runs the whole operation on the window's own samples, and the figures
        beside it are measurements of that.
      </p>
    </div>
    <p>
      An operation that needs an input the measurement is not capturing draws nothing and says which input it
      needs. It names the socket you chose, not the operand. It does not compute against silence and label the
      result L − R. Tick the input under <strong>Acquire ▸ Channels</strong>.
    </p>
    <p>
      A measurement saved before there were two channels reopens with its stored operation on Math&nbsp;1. Source&nbsp;A is the left input and Source&nbsp;B is the right input. That is what A and B meant then. A measurement saved as <em>B − A</em>, <em>−B</em>, <em>dB/dt</em> or <em>∫B dt</em> comes back as the same trace. It sits under its own entry, with the two sources swapped.
    </p>

    <h2>Reference traces</h2>
    <p>
      Tick a stored result in <strong>History</strong> and the chart draws it behind the live trace, in a shade of
      its own. That is a reference. You can tick up to three at once, which is the overlay limit everywhere in this
      app. Use it for the comparison that a scope is mostly used for. That is the amplifier before a change against the amplifier after it. Or it is one channel's capture against the other's.
    </p>
    <p>
      <strong>The analyzer cuts a reference to the same window as the live trace, every time the window
      moves.</strong> That is what makes the two comparable. Take a stored capture at its own full length and a live trace zoomed to 1 ms. Laid over each other, they would be two pictures of different stretches of time. Zoom in and the
      references come back cut to the zoom. Drag the zoom bar and they follow it. They go through the same
      <strong>signal path</strong> as the live trace. Each has its own record's mean taken off. So a reference and
      the trace it is compared with are read the same way.
    </p>
    <p>
      The chart lays out both records <em>against the trigger</em>. So t = 0 is t = 0 on both, however much
      pre-trigger each was taken with. Where a reference was taken at a different sample rate, its samples are
      placed by time and not one-for-one. A 48 kS/s capture drawn beside a 192 kS/s one keeps its real timebase.
      Where a reference does not reach as far as the window does, it stops. The trace has a gap there. It does not
      show a flat line along zero.
    </p>
    <p>
      <strong>A reference draws only the inputs that this measurement captures.</strong> A stored capture may hold
      both channels while this measurement holds a single input. Drawing its right channel beside a left-only live trace puts a trace on the chart with nothing to compare it with. You could not take it off again. The <strong>Right</strong> box that would do it is disabled while the measurement is not capturing that input. So the chart cuts a reference to the same channels as the live trace. Capture both inputs and both
      of its channels come back.
    </p>
    <table>
      <thead>
        <tr><th>What it shows</th><th>Reading</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Its own colours</td>
          <td>
            <strong>Teal</strong> for the left input and <strong>olive</strong> for the right. These are never
            the live trace's blue and orange. That is the whole of how you tell a stored capture from the one being
            measured. A reference of a left-only measurement draws one trace.
          </td>
        </tr>
        <tr>
          <td>Lighter, run by run</td>
          <td>
            A second and a third reference are the same two colours lifted toward white. The hues have run out at
            that point. Three references make six traces. Six colours nobody can name are worse than one family
            that reads as &ldquo;the stored ones&rdquo;.
          </td>
        </tr>
        <tr>
          <td>Drawn behind, and solid</td>
          <td>
            The live trace is painted over it. It is solid, like everything on this chart that is drawn from a
            capture. A dash on a waveform beats against the sample grid. A dashed trace shimmers as the window
            moves and breaks up exactly where it is dense.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>What a reference does not do</h3>
    <ul>
      <li>
        <strong>Nothing is measured off it.</strong> The readings under the chart, the cursors' limited figures, the
        math channels and the residual are all of the <em>live</em> record. A reference is a picture.
      </li>
      <li>
        Selecting a stored capture in History does not load it as the record. This screen only ever reads the
        capture that it took itself. A stored capture's samples are all in its CSV export. You can work out any
        figure that the panel does not give from that.
      </li>
      <li>
        Ticking a result does not change the picture's own history either. The persistence haze is a history of the
        live display. A reference is drawn as a line and never accumulated into it. Neither the sample markers nor
        the min/max band of a second and third reference are drawn. One band is a reading. Three over each other
        are a wash.
      </li>
      <li>
        References belong to the measurement that is open. Unticking is how they go away. Opening another
        measurement clears them. That is the rule on every screen here: a measurement's chart draws its own
        results.
      </li>
    </ul>

    <h2 id="scope-import">Importing a simulation as a reference</h2>
    <p>
      A reference can come from a circuit simulator. <strong>Import sim…</strong> in the History header reads an LTspice or QSpice <code>.tran</code> run (a transient run: voltage against time). It stores the run as a waveform in History. Tick it there and the chart draws it under the live trace. The importer puts t&nbsp;=&nbsp;0 where
      this screen's trigger would fire on the simulated waveform. So the simulated stage lines up with the capture
      of the real one.
    </p>
    <p>
      The import keeps the simulator's own rate. It does not thin the samples. It cannot be re-analysed, and the
      screen measures nothing off it. It is a picture to compare with. See
      <button type="button" class="manual-link" @click="showPage('simulation-import')">Importing a simulation</button>
      for the other screens that take a simulation.
    </p>

    <h3>What you need to simulate</h3>
    <ol>
      <li>
        <strong>In LTspice,</strong> add the directive <code>.options plotwinsize=0</code>. It makes LTspice write
        the samples uncompressed. Add a transient run with a maximum step, for example
        <code>.tran 0 30m 10m 1u</code>. That runs for 30 ms, saves from 10 ms on, and never steps by more than
        1 µs.
      </li>
      <li>
        <strong>In QSpice,</strong> use <code>.tran 0 30m 0 1u</code>. Spell the maximum step out. QSpice writes
        no start offset, and it numbers the times from 0.
      </li>
      <li>You need only a few periods of the signal. Start the saved part after the circuit has settled.</li>
      <li>Save the node you want as the left channel. Save a second node if you want a right channel.</li>
      <li>
        Run it. LTspice writes <code>name.raw</code> and QSpice writes <code>name.qraw</code>. Do not use the
        <code>.op.raw</code> file.
      </li>
      <li>
        You may add <code>.step</code>. Each step is stored as its own waveform, named after the step. LTspice's
        <code>.log</code> file beside the <code>.raw</code> names the steps. QSpice has no log, so its steps are
        called &ldquo;step N of M&rdquo;.
      </li>
    </ol>
    <div class="manual-warning">
      <p>
        <strong>The importer reads binary files only.</strong> A <code>.raw</code> file that stores its data as text (the <code>Values:</code> form) is refused. So is a Fast Access (transposed) file. So are CSV
        and text exports from the waveform viewer. Run the simulation again so that the simulator writes a binary
        <code>.raw</code>. It also refuses an AC, operating-point, FFT, <code>.dc</code>, <code>.noise</code> or
        <code>.tf</code> run. This import reads a transient run only.
      </p>
    </div>

    <h3>The import dialog</h3>
    <p>
      Press <strong>Import sim…</strong> in the History header. A file browser opens. It filters for
      <code>.raw</code> and <code>.qraw</code>. Pick the file. The <strong>Import simulated waveform</strong> dialog then shows what is in the file. It lists the run, the saved span, the timestep, the storage rate and the traces.
    </p>
    <ManualShot
      shot="oscilloscope-import-dialog"
      :width="1120"
      :height="664"
      alt="The Import simulated waveform dialog over the oscilloscope screen. It names the file, a transient run saved from 5.00 to 50.00 ms with a 1.00 microsecond timestep and 140 traces. Left channel is V(out), Right channel is none, Start is 5, Stop is 50 and Level offset is 0. The note says 44,999 samples per channel at 1000.0 kHz."
      caption="The dialog after you pick the transient run of a push-pull EL84 amplifier. The left channel is V(out). The file saved 5 to 50 ms, so Start is 5 ms."
    />
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr><td>Left channel</td><td>The trace stored as the left channel. Each name shows its unit.</td></tr>
        <tr><td>Right channel</td><td>The trace stored as the right channel, or <strong>— none —</strong>.</td></tr>
        <tr>
          <td>Start (ms)</td>
          <td>Where the stored part begins. Skip the start-up transient. The importer searches for the trigger from here.</td>
        </tr>
        <tr>
          <td>Stop (ms)</td>
          <td>Where the stored part ends. The dialog tells you the longest stretch the rate allows.</td>
        </tr>
        <tr>
          <td>Level offset (dB)</td>
          <td>
            Use it if the bench sees this node through a divider or a pad. The offset is applied to the stored
            samples. It cannot be changed later.
          </td>
        </tr>
        <tr><td>Name</td><td>The result's name in History.</td></tr>
        <tr><td>Runs to import</td><td>Appears for a stepped run. All steps are ticked at first.</td></tr>
      </tbody>
    </table>
    <p>The dialog also tells you how many samples the window holds, and where t = 0 will go. These rules apply:</p>
    <ul>
      <li>
        The importer re-grids the samples to a uniform step. It uses the simulator's median step, rounded to nine
        significant figures. It does not thin them. The DC level is kept.
      </li>
      <li>
        t = 0 is the first edge crossing of the trace at this screen's trigger level and slope. The importer first
        subtracts the trace's mean for this search. It uses the level and hysteresis that you set on the chart. It
        reads the slope from the stored measurement. The grid is shifted so that the crossing lands exactly on a
        sample.
      </li>
      <li>
        If the level is never crossed, the importer uses the trace's own 50 % level. If that fails too, t = 0 goes
        at the start of the window. It writes each fallback as a warning.
      </li>
      <li>
        A trigger kind other than Edge is used as an edge. A Math or Stimulus source uses the left trace. A right
        trace that is missing uses the left trace.
      </li>
      <li>A window may hold at most 4 194 304 samples per channel. A longer one is refused. The message tells you the longest Stop time.</li>
      <li>
        A current trace is in amps, but the scope draws it on its volts axis as if it were volts. The dialog
        warns you.
      </li>
    </ul>
    <p>
      Nothing is ticked automatically after an import. The new row appears in History with a <strong>sim</strong>
      chip. Tick its eye to draw it.
    </p>
    <ManualShot
      shot="oscilloscope-import-result"
      :width="1340"
      :height="900"
      alt="The oscilloscope screen after the import and a press of Autofit. A blue live sine of about 0.7 volts peak runs across the window. A teal simulated sine of about 4.1 volts peak starts at minus 0.5 milliseconds and runs to 15 milliseconds, with a rising crossing on the trigger line at 0. The History tab lists one row, with the sim chip."
      caption="The imported waveform (teal) under the live trace (blue). t = 0 is the trigger line. The amplifier's output is about six times larger than the simulator's live trace, so Autofit widens the vertical scale."
    />

    <h2>The pass/fail mask</h2>
    <p>
      Tick <strong>Compare against the reference</strong> in the Mask panel. The app then judges every record
      against a band built from the reference on the chart. The chart says <strong>Mask pass</strong> or
      <strong>Mask fail</strong> for each record. Its tooltip says how many columns left the band and by how much.
      The panel counts the run: <em>n passed, n failed — of the records this screen read</em>.
    </p>
    <p>
      The band is a <strong>filled orange area</strong> round the reference. It has a solid edge at the top and the bottom. It is the stretch of level that a record may be in. Drawn as an area, the question &ldquo;is
      the trace inside it&rdquo; is answered by looking. You do not have to follow two lines.
    </p>
    <p>
      The band is built from the <strong>first</strong> checked history item. That is why there is no reference to
      pick here. Nothing is stored that could go stale when you delete a result. Nothing could name a different run after an import. Tick the golden run and the panel names it: <em>Against …</em>. With the mask on and no
      item ticked, the panel says <em>Tick a history item to compare against</em>.
    </p>
    <table>
      <thead>
        <tr><th>Tolerance</th><th>What it allows</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Level (V)</td>
          <td>How far above and below the reference the trace may go, in volts. The default is 0.05 V.</td>
        </tr>
        <tr>
          <td>Time</td>
          <td>
            How far early or late the trace may be. This opens the band to the whole height of whatever the
            reference does within that time. So an <em>edge</em> may move, and does not only sit at a different
            level. The default is zero.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Why the band is a dilation and not two offset copies.</strong> A DUT whose output is a millivolt low
      everywhere fails a ±1 mV level tolerance. A DUT whose output is identical but arrives 2 µs late fails it far
      harder. Near an edge, a couple of microseconds is most of the amplitude. So at each column the band has a lower edge and an upper edge. The lower edge is the lowest level the reference reaches within ±Δt, less ΔV. The upper edge is the highest level it reaches in that same stretch, plus ΔV. On a flat stretch that is simply ±ΔV. On an edge it opens to the whole height of
      the edge.
    </p>
    <div class="manual-note">
      <p>
        <strong>The app judges both outlines of a wide window</strong>, not just the line that is drawn. Where the
        window is wide, the analyzer sends a min and a max per column. A spike that lives inside one column is
        exactly what a mask is pointed at.
      </p>
      <p>
        A column that the reference has nothing to say about has <strong>no band</strong> and is not judged. That is
        a column outside the stored capture's own stretch. A record where nothing could be judged is neither a pass
        nor a failure. That is why the count beside the verdict is of columns and not of the whole window.
      </p>
    </div>
    <p>
      The tolerances are saved with the measurement. That is right, because they are a specification. The count is
      not saved. It is a history of a run, like the statistics. It starts again whenever the measurement, the band
      or the reference changes. A count that spans two tolerances is a count of two different tests. It counts the
      records this screen read, as the statistics do.
    </p>

    <h2>Persistence</h2>
    <p>
      Set <strong>Keep</strong> to anything but Off. The chart then stops drawing each record over the last and
      starts <strong>accumulating</strong> them. How often the trace passes through a pixel decides how that pixel
      is painted. A steady waveform burns in bright. Jitter, noise and a once-in-a-while glitch show as a haze round
      it.
    </p>
    <p>
      <strong>In the Y–T view the measured traces themselves are not drawn while persistence is on.</strong>
      Nothing is lost by that. The newest record has just added one to every cell it passed through. The decay has not touched it yet. So it is already the brightest thing in the picture. Under
      <strong>Colour map</strong> it is the top of the palette. Under the channel's own colour it is at full
      opacity.
    </p>
    <ul>
      <li>
        Drawn as a line on top as well, the trace covered the warm middle of the haze. It was part of that haze. That is what
        it did until 27 November 2026. It was the <em>band</em> between each column's extremes that covered most of
        it, not the line.
      </li>
      <li>
        The <em>derived</em> traces are still drawn: the residual, the two math channels, the references and the
        mask. Each of them says something that the haze does not, and none of them is accumulated into it.
      </li>
      <li>The <strong>X–Y</strong> view keeps its own locus. It is stroked faintly, not filled, so it does not hide what is under it.</li>
    </ul>
    <p>
      <strong>This is the one display here that answers a question the ordinary trace cannot.</strong> A glitch one
      record in fifty is invisible on a chart that redraws each record over the last. It is unmistakable on one that
      keeps them. That is what <strong>∞</strong> is for. Set it, leave the scope running in Normal or Auto, and come
      back later.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Keep</td>
          <td>
            How many records are kept: <strong>Off</strong>, <strong>8</strong>, <strong>32</strong>,
            <strong>128</strong> or <strong>∞</strong> (all of them). It is a <em>record count</em>, not a time.
            Records arrive at a rate set by the record length, the trigger and the DUT. Two seconds is anywhere
            between one record and two hundred. The buttons are labelled with the count. Hover one for the whole
            phrase.
          </td>
        </tr>
        <tr>
          <td>Colour</td>
          <td>
            <strong>Channel's colour</strong> paints the haze in each trace's own hue. It is brighter the more often
            the trace goes there. This is the classic analog-scope picture. <strong>Colour map</strong> grades it
            instead. It is cold where the trace rarely goes and hot where it often does. That is how a
            digital-phosphor scope draws it.
          </td>
        </tr>
        <tr>
          <td>Map</td>
          <td>Which colour map, when it is one. It is the same three that the decay surfaces use, so a colour means one thing throughout.</td>
        </tr>
        <tr>
          <td>Clear persistence</td>
          <td>
            Throws away what has been accumulated and starts again from the next record. Use it when you have changed something about the DUT. The old picture is then no longer the one you want to read. It clears the
            goniometer's picture too. So switching view does not bring an old one back.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The colour, the map and Clear persistence appear only while something is being kept. The View menu on the
      chart's toolbar has the same Keep buttons and a <strong>Clear</strong> link.
    </p>
    <div class="manual-note">
      <p>
        <strong>The app throws the picture away whenever a pixel would stop meaning the same thing.</strong> Zoom,
        change the V/div or the centre, resize the window, or open another measurement. The accumulated history goes.
        Every count in it was a claim about a different part of the signal. The same goes for anything that changes what the records <em>are</em>. That means the timebase, the sample rate, the trigger and the averaging.
      </p>
      <p>
        That last group is thrown away <em>twice</em>. The first time is as the window moves. The second time is
        when the first record of the new length arrives. For the second or so that a retune takes, the analyzer is
        still delivering the previous record. The picture starts again from the next record, which is a second or
        two at most. It is not saved with the measurement, and not in a report. What is kept is a history of a
        <em>display</em>, not of a capture. The setting is what is stored.
      </p>
      <p>
        <strong>Left</strong> and <strong>Right</strong> take a channel's haze away with its trace and leave the
        other channel's where it is. A picture of a channel can never be left behind on a chart that no longer
        draws it.
      </p>
    </div>

    <h2>The residual</h2>
    <p>
      Press the <strong>Residual</strong> button under Display ▸ Show (or the switch in the toolbar's View menu).
      Each drawn channel gets a second, dashed trace: the window with <strong>one fitted sine subtracted</strong>.
      What is left is the distortion, the noise and anything else the fundamental does not explain. It is the same
      view that the FFT screen's waveform panel offers, on a window that you can set.
    </p>
    <p>
      The fit is least-squares with four parameters. So the <strong>DC term goes with the tone</strong>, and the
      <strong>frequency is refined, not taken</strong>. That second part is what makes it work at all. A tone that
      is not a whole number of samples per period drifts in phase across the record. Subtracting a sine at the
      nearest round frequency leaves a residual that is the drift, not the DUT. That is half a cycle's worth of
      drift, at the fundamental's own size.
    </p>
    <p>
      <strong>Wind the V/div down to see it.</strong> The residual is as small as the distortion is. A clean
      amplifier's residual is a thousandth of its output. At the trace's own V/div that is a flat line along the
      centre. The ladder reaches 10 µV/div for exactly this. The waveform goes off the screen while you look. That
      is the normal way to read a residual.
    </p>
    <p>
      The residual is a picture of how big the distortion is, and of its shape. For a THD figure in percent, use
      the <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button> screen.
      The residual's size against the fundamental's is a THD+N figure <em>over this window</em>. It is simply
      everything the fit did not explain. It is not the FFT screen's figure, which integrates a measurement
      bandwidth.
    </p>
    <div class="manual-note">
      <p>
        <strong>A window with no fundamental has none to remove</strong>, and nothing is drawn. No period measured
        means no sine to fit. A fit started from a guess would subtract an invented tone and call the difference
        distortion. Zoom in past about one cycle and the residual disappears for exactly that reason. Zoom back out
        and it returns.
      </p>
    </div>

    <h2>History, saving and exporting</h2>
    <p>
      <strong>Save waveform</strong> is in the measurement bar. It stores the record on screen as a result in
      <strong>History</strong>. It stores <em>every sample of it</em>, not the decimated trace the chart draws. It
      is grey while the scope runs and while there is no record.
    </p>
    <ul>
      <li>
        <strong>Save</strong>, beside it, stores the <em>settings</em>: a measurement you can run again. It is grey
        when nothing has changed.
      </li>
      <li>A saved waveform can be ticked as a reference behind a live one.</li>
      <li>It exports every sample as CSV, from the row's <strong>⋯</strong> menu in History.</li>
      <li>It carries its own notes.</li>
      <li>It is not loaded back as the record.</li>
    </ul>
    <p>
      <strong>Clear</strong> throws the captured record away and leaves the settings alone. It deletes nothing from
      History. <strong>Screenshot</strong> is the chart as a PNG in the light colour scheme, whichever view is
      showing. <strong>Report…</strong> is the same picture with the settings, notes and readings, as a PDF. The
      <button type="button" class="manual-link" @click="showPage('saving')">Saving</button> page has the details.
    </p>

    <h2>Two flags on the header</h2>
    <ul>
      <li>
        <strong>Untriggered:</strong> Auto's timeout took this record. Nothing crossed the level, so the trace is
        aligned to nothing. Drag the line onto the trace, or lower the level.
      </li>
      <li>
        <strong>Spliced:</strong> a chunk or block was dropped while this record was filling. Two non-adjacent
        pieces of the stream sit side by side in it. An edge in the middle may be the splice and not the signal.
        See
        <button type="button" class="manual-link" @click="showPage('reporting-issues')">
          Reporting a problem
        </button>.
      </li>
    </ul>

    <h2>What it cannot show you</h2>
    <div class="manual-warning">
      <p>
        <strong>Nothing faster than about 4 µs on an edge that this analyzer produced.</strong>
      </p>
    </div>
    <p>
      The DAC's reconstruction filter has its corner near 86 kHz. So the fastest edge it can make rises in about
      4 µs. At 192 kS/s a sample arrives every 5.2 µs, so that edge is about one sample wide. A rise time that you read off it is the analyzer's own. The exception is a DUT slower than roughly 1 V/µs at the test amplitude.
    </p>
    <p>
      For a real slew-rate figure, drive a tone and watch distortion climb with frequency at constant amplitude on
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
        THD vs frequency
      </button>. Where it takes off, it bounds the slew rate at 2·π·f·V<sub>peak</sub>.
    </p>

    <h2>Against the simulator</h2>
    <p>
      Every DUT model is in the path. So the scope is the quickest way to see what each one does. Pick a model in
      the status bar, play a tone from this screen's own generator, and press <strong>Single</strong>. See
      <button type="button" class="manual-link" @click="showPage('simulator')">Simulator</button>.
    </p>
    <ul>
      <li><strong>SE triode</strong> clips one half of a sine before the other. See <button type="button" class="manual-link" @click="showPage('sim-triode')">SE triode</button>.</li>
      <li><strong>Class AB</strong> has its crossover notch at the zero crossings. See <button type="button" class="manual-link" @click="showPage('sim-class-ab')">Class AB</button>.</li>
      <li><strong>Oscillating</strong> sings on its own with the generator off. See <button type="button" class="manual-link" @click="showPage('sim-oscillating')">Oscillating</button>.</li>
    </ul>


    <h2>Examples from the simulator</h2>
    <p>
      Every example below comes from the built-in simulator, so you can repeat it. The simulator starts with the
      <strong>Straight wire</strong> DUT, <strong>Noise</strong> on, <strong>Hum</strong> off and
      <strong>Harmonics</strong> on. Each example names the DUT, the stimulus and the settings that differ from the
      defaults. Pick the DUT in the status bar. The simulator's noise is random. So the last digit of a noisy reading
      changes from run to run.
    </p>
    <p>
      The defaults for a new scope measurement are: 192 kS/s, a 20 ms record, 25 % pre-trigger, Auto mode, an Edge
      trigger on the left input, rising, at 0 V, no hysteresis, and the left input captured. Every example uses
      them unless it says otherwise.
    </p>

    <h3>Example 1: a tone, and what the readings say</h3>
    <ul>
      <li><strong>DUT:</strong> Straight wire.</li>
      <li><strong>Generator:</strong> one tone, 1 kHz at −6 dBV on the left output. <strong>Snap to bin</strong> is off.</li>
      <li><strong>Changed settings:</strong> V/div 0.2 V. Readings: Pk-Pk, RMS, Freq and Period on the left input.</li>
      <li><strong>Run:</strong> press <strong>Single</strong> for the picture. Press <strong>Run</strong> for three seconds for the table.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-screen"
      :width="1354"
      :height="700"
      alt="A 1 kHz sine, blue, filling six of the eight vertical divisions, with twenty cycles across the 20 ms record. The legend row shows four readings."
      caption="Example 1: the default tone after a Single capture."
    />
    <p>How to read it:</p>
    <ul>
      <li>
        The trace is a clean sine, 1.419 V from peak to peak. A tone of −6 dBV is 0.501 V rms, and a sine's peak to
        peak is 2√2 times its rms. The readings agree: <strong>Pk-Pk 1.419 V</strong>,
        <strong>RMS 501.2 mV</strong>, <strong>Freq 1000.0 Hz</strong>, <strong>Period 1.000 ms</strong>.
      </li>
      <li>The dashed vertical line is t = 0, the trigger. A rising edge through 0 V crosses it. The trace crosses zero going up exactly there.</li>
      <li>The amber <strong>T</strong> on the top edge is the pre-trigger grip. The blue <strong>T</strong> at the right is the level grip.</li>
      <li>The zoom bar above the plot shows the whole record. Its box fills the bar, because the window is the whole record.</li>
      <li>The strip reads <em>Finished</em>, the window, the sample count and the rate.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-table"
      :width="1354"
      :height="420"
      alt="The Selected measurements tab. Four rows, Pk-Pk, RMS, Freq and Period of the left input, each with its value, mean, min, max, peak to peak, standard deviation and a count of 76."
      caption="Example 1: the Selected measurements tab after a three-second Run. The count is the records the screen read."
    />
    <p>
      After three seconds, the table counted about 76 records. The mean, min and max of each reading agree to four
      figures. That means the DUT is steady. The <strong>Pk-Pk</strong> column is the spread of each reading across
      records. The Pk-Pk reading wandered by about 63 µV in 1.419 V, and the Stdev was about 13 µV. That is the
      analyzer's noise. The count and the last digits change from run to run.
    </p>

    <h3>Example 2: a level that nothing crosses</h3>
    <ul>
      <li><strong>DUT:</strong> Straight wire. <strong>Generator:</strong> as Example 1.</li>
      <li><strong>Changed settings:</strong> Trigger level 1.5 V, which is above the 0.71 V peak. V/div 0.2 V.</li>
      <li><strong>Run:</strong> press <strong>Run</strong> for two seconds, then <strong>Stop</strong>.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-untriggered"
      :width="1354"
      :height="700"
      alt="The same sine as before, with an amber Untriggered badge in the status strip. The trigger level, 1.5 V, is above the top of the plot, so its grip is an arrow at the right edge and its line is drawn along the top edge."
      caption="Example 2: Auto mode draws a record anyway, and marks it Untriggered."
    />
    <p>
      Auto waited for the timeout (500 ms) and took a record anyway. The amber <strong>Untriggered</strong> badge says
      the trace is aligned to nothing. The level is off the top of the window. So the grip is an arrow that points up
      and the line is clamped to the top edge. Drag the arrow down onto the trace, or press <strong>50 %</strong>.
      In <strong>Normal</strong> or <strong>Single</strong> mode, this setting would show nothing at all. You would
      press <strong>Force trigger</strong> to get a record to aim the level with.
    </p>

    <h3>Example 3: clipping on one half-wave</h3>
    
      <ul>
      <li><strong>DUT:</strong> SE triode. See <button type="button" class="manual-link" @click="showPage('sim-triode')">SE triode</button>.</li>
      <li><strong>Generator:</strong> 1 kHz at +10 dBV on the left output.</li>
      <li>
        <strong>Changed settings:</strong> V/div 1 V. <strong>LF reject</strong> on at 100 Hz. Without it, a Single
        capture at a level of 0 V waited for ever on this bench. Readings: Max, Min and Pk-Pk.
      </li>
    </ul>
    <ManualShot
      shot="oscilloscope-triode"
      :width="1354"
      :height="700"
      alt="A 1 kHz wave of about 7.7 volts peak to peak. Both tops are flattened against a limit, the upper one slightly higher than the lower one."
      caption="Example 3: the SE triode at +10 dBV. Both half-waves flatten against the rail."
    />
    <p>
      The tone asks for 14 V peak to peak. The DUT gives 7.744 V: <strong>Max 3.940 V</strong> and
      <strong>Min −3.804 V</strong>. Both half-waves flatten against a limit, and the two limits are not equal. The
      difference is the second harmonic that a single-ended stage adds. At +6 dBV the same DUT reads
      Max 2.817 V and Min −2.737 V. There the waves are still round, and only the 80 mV difference shows the
      asymmetry. At +18 dBV the wave is nearly a square, 3.897 V against −3.848 V. This is the picture behind a
      THD figure that climbs at high level.
    </p>

    <h3>Example 4: the residual of a crossover distortion</h3>
    <ul>
      <li><strong>DUT:</strong> Class AB (crossover). See <button type="button" class="manual-link" @click="showPage('sim-class-ab')">Class AB</button>.</li>
      <li><strong>Generator:</strong> 1 kHz at −30 dBV on the left output.</li>
      <li>
        <strong>Changed settings:</strong> <strong>LF reject</strong> on at 100 Hz, so that the DUT's own offset does not
        stop the trigger. <strong>Residual</strong> on under Display ▸ Show. V/div 20 mV first, then 2 mV.
      </li>
    </ul>
    <ManualShot
      shot="oscilloscope-classab"
      :width="1354"
      :height="700"
      alt="A sine of 88 millivolts peak to peak at 20 millivolts per division. A second, dashed trace of the residual lies almost flat along the middle."
      caption="Example 4 at 20 mV/div. The residual, dashed, is flat on this scale."
    />
    <p>
      At 20 mV/div the trace looks like a clean sine, 88.02 mV peak to peak, 30.42 mV rms. The dashed residual hugs
      the zero line. Wind the V/div down to see it.
    </p>
    <ManualShot
      shot="oscilloscope-residual"
      :width="1354"
      :height="700"
      alt="The same record at 2 millivolts per division. The sine runs off the top and bottom of the plot as tall vertical strokes. The dashed light-blue residual is a small wave of about one millivolt with two bumps for each cycle of the tone."
      caption="Example 4 at 2 mV/div. The raw trace is off the screen. The residual shows two bumps a cycle."
    />
    <p>
      At 2 mV/div the tone goes off the screen. That is the normal way to read a residual. What stays in view is
      what the fitted sine did not explain. It is about 2 mV peak to peak, with <strong>two bumps for every cycle
      of the tone</strong>. The crossover happens twice a cycle, once at each zero crossing. A clean amplifier would
      leave a thin flat line here. The <button type="button" class="manual-link" @click="showPage('sim-class-ab')">Class AB</button>
      page gives this model's distortion against level.
    </p>

    <h3>Example 5: X–Y of a phase shift</h3>
    <ul>
      <li><strong>DUT:</strong> First order LP (2 kHz). The left input is the DUT's output. The right input is the generator's right output, the reference.</li>
      <li><strong>Generator:</strong> 2 kHz at −6 dBV on <em>both</em> outputs.</li>
      <li><strong>Changed settings:</strong> capture both inputs (L and R). View <strong>X–Y</strong>. V/div 0.2 V. Readings: Phase, Skew, Correlation, R/L ratio.</li>
    </ul>
    
    <ManualShot
      shot="oscilloscope-xy"
      :width="1354"
      :height="700"
      alt="A tilted ellipse in a square plot. The horizontal axis is the left input and the vertical axis is the right input. Dashed diagonals cross at the centre. Four readings sit in the legend row, and a note at the top right says r equals plus 0.707, mostly in phase."
      caption="Example 5: the left input (X) against the right input (Y), 45° apart."
    />
    <p>
      The figure is an ellipse that leans up to the right. That says the two inputs are related and not in step.
      The ellipse is taller than it is wide. So the right input, the reference, is the louder one. The readings
      confirm it:
    </p>
    <ul>
      <li><strong>Phase −45.00°.</strong> The filter lags the reference by 45°, which is what a first-order filter does at its corner. The sign is the app's own: Phase is how far the right input lags the left. The right input leads, so the figure is negative.</li>
      <li><strong>Skew −62.50 µs.</strong> That is −45° ÷ 360° ÷ 2000 Hz.</li>
      <li><strong>Correlation 0.7071.</strong> For two sines of one frequency, r is the cosine of the phase: cos 45° = 0.7071.</li>
      <li><strong>R/L ratio 1.414.</strong> The right input's AC RMS over the left's. It is the reciprocal of the filter's gain at the corner, 1 ÷ 0.707.</li>
    </ul>
    <p>
      The strip at the top right says <em>r = +0.707 · mostly in phase</em>. The row's name in the table is
      <em>L → R</em>, because these readings belong to the pair and not to one input.
    </p>

    <h3>Example 6: math channel A − B</h3>
    <ul>
      <li><strong>DUT:</strong> First order LP (2 kHz). <strong>Generator:</strong> 2 kHz at −6 dBV on both outputs.</li>
      <li><strong>Changed settings:</strong> capture both inputs. <strong>Math 1</strong> = A − B, Source A Left, Source B Right. Readings: Pk-Pk of Left, Right and Math 1.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-math"
      :width="1354"
      :height="700"
      alt="A blue wave, the left input, and a larger orange wave, the right input. A violet wave, Math 1, runs across the middle on its own axis at the right. The legend row shows three Pk-Pk readings."
      caption="Example 6: L − R on its own axis. The three readings are Left, Right and L − R."
    />
    <p>
      The right input is the reference, 1.419 V peak to peak. The left input is the filter's output: 1.003 V peak to
      peak, which is 0.707 of the reference, with a 45° lag. The violet trace is <strong>L − R</strong>: what the filter
      took away. It has its own axis at the right, labelled <em>L − R (V)</em>. Its Pk-Pk is 1.002 V. A phasor sum
      explains the number. The reference has peak 0.7075 V. The left has the same amplitude times
      0.707 at −45°. The difference is 0.7075 × |1 − 0.707 e<sup>−j45°</sup>| = 0.7075 × 0.707 = 0.50 V. Peak to peak
      is 1.00 V. The reading agrees.
    </p>

    <h3>Example 7: averaging a quiet signal</h3>
    <ul>
      <li><strong>DUT:</strong> Straight wire.</li>
      <li><strong>Generator:</strong> 1 kHz at −80 dBV (100 µV rms) on the left output.</li>
      <li>
        <strong>Changed settings:</strong> V/div 50 µV. Trigger hysteresis 50 µV, so noise cannot fire the trigger
        twice on one edge. Readings: Pk-Pk, AC RMS and Freq. <strong>Records</strong> = Normal, then Average over 64.
      </li>
    </ul>
    <ManualShot
      shot="oscilloscope-normal"
      :width="1354"
      :height="700"
      alt="A 1 kHz sine of 100 microvolts rms with visible noise on every cycle. A pale blue band about the zero line shows the hysteresis."
      caption="Example 7, Normal: one record. The noise puts a fringe on every cycle."
    />
    <ManualShot
      shot="oscilloscope-average"
      :width="1354"
      :height="700"
      alt="The same tone after averaging 64 records. The status strip shows the badge Averaged ×64. The wave is smooth."
      caption="Example 7, Average ×64. The noise is gone and the signal is the same size."
    />
    <p>
      One record shows the tone with the simulator's noise on top. The Pk-Pk reading is 365.3 µV and the AC RMS is
      101.4 µV. Note that the AC RMS is the tone's 100 µV plus a little noise. The <em>Freq</em> reading is wrong on
      a single noisy record (it can read tens of kilohertz) because noise adds extra zero crossings.
    </p>
    <p>
      After the average over 64 records, the badge reads <strong>Averaged ×64</strong>. The trace is smooth. Pk-Pk
      falls to 290.3 µV, which is the tone's own 283 µV plus a few microvolts. AC RMS reads 99.63 µV, and
      <em>Freq</em> reads 1000.0 Hz. Sixty-four records lower the noise by √64 = 8, which is 18 dB. The trace
      stays the same size because the hysteresis kept the trigger steady. With no hysteresis the trace would come out
      smaller and rounder. See <strong>Averaging needs a trigger that stands still</strong> above.
    </p>

    <h3>Example 8: Roll mode with a tone burst</h3>
    <ul>
      <li><strong>DUT:</strong> Straight wire.</li>
      <li><strong>Generator:</strong> a <strong>tone burst</strong>, 1 kHz at −20 dBV, 5 cycles on and 20 cycles off. That is one burst every 25 ms.</li>
      <li><strong>Changed settings:</strong> Mode <strong>Roll</strong>. Time/div 20 ms, so the record is 200 ms. V/div 50 mV. Readings: Pk-Pk and RMS.</li>
      <li><strong>Run:</strong> press <strong>Run</strong> for three seconds, then <strong>Stop</strong>.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-roll"
      :width="1354"
      :height="700"
      alt="Eight bursts of five sine cycles each across a 200 millisecond window that runs from minus 200 to 0 milliseconds. The status strip has an amber Rolling badge. The trigger level box is greyed out."
      caption="Example 8: Roll. The newest 200 ms, with t = 0 at the right-hand edge."
    />
    <p>
      The window shows the newest 200 ms of the stream, eight bursts. The amber <strong>Rolling</strong> badge is on,
      and the trigger level box is greyed out. There is no trigger line. The axis runs from −200 ms to 0, and t = 0 is
      <em>now</em>. While you watch, the bursts move to the left.
    </p>
    <p>
      The readings are of the whole 200 ms. <strong>Pk-Pk</strong> is 282.9 mV, twice the 141 mV peak of a −20 dBV
      tone. <strong>RMS</strong> is 44.72 mV. That is lower than the 100 mV rms of the tone, because the tone is on
      for only 5 of every 25 cycles: 100 mV × √(5/25) = 44.7 mV.
    </p>

    <h3>Example 9: a pass/fail mask</h3>
    <ul>
      <li><strong>Reference:</strong> DUT Straight wire, 1 kHz at −30 dBV. Press <strong>Single</strong>, then <strong>Save waveform</strong> and name it <em>Straight wire, clean</em>. Tick its eye in the History tab.</li>
      <li><strong>Mask panel:</strong> <strong>Compare against the reference</strong> on. Level 0.002 V. Time 0.</li>
      <li><strong>Then:</strong> change the DUT to <strong>Class AB (crossover)</strong> and press <strong>Single</strong> again.</li>
      <li><strong>Other settings:</strong> V/div 20 mV. Mode Single.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-mask"
      :width="1354"
      :height="700"
      alt="A live blue sine over a teal reference sine of the same size. A thin orange band follows the reference, and its edge shows beyond the live trace at the peaks. The status strip has a red Mask fail badge. A chip with the reference's name sits in the legend row."
      caption="Example 9: the Class AB record against a ±2 mV mask round the clean Straight wire reference."
    />
    <ManualShot
      shot="oscilloscope-mask-panel"
      :width="1100"
      :height="760"
      alt="The Mask panel: the switch Compare against the reference is on, the reference is named, Level is 0.002 and Time is 0. A red line says 1 passed, 1 failed, of the records this screen read."
      caption="The Mask panel after the two records."
    />
    <p>
      The two sines are almost the same size. The reference peaks at 44.7 mV, and the Class AB record reads
      88.04 mV peak to peak. But the crossover distortion moves the tops and the zero crossings by a few millivolts.
      A ±2 mV mask catches that. The status strip says <strong>Mask fail</strong>. The panel counts the records it judged: one passed and one failed.
    </p>

    <h3>Example 10: a dropout trigger</h3>
    <ul>
      <li><strong>DUT:</strong> Straight wire. <strong>Generator:</strong> the burst of Example 8, 1 kHz at −20 dBV, 5 cycles on, 20 off.</li>
      <li>
        <strong>Trigger:</strong> Kind <strong>Dropout</strong>, Slope <strong>Either</strong>, Level 0 V, Hysteresis 0.02 V,
        <strong>No edge within (ms)</strong> 8. Mode Single.
      </li>
      <li><strong>Acquire:</strong> Time/div 4 ms (a 40 ms record), Pre-trigger 75 %. V/div 50 mV.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-dropout"
      :width="1354"
      :height="700"
      alt="Five cycles of a sine from about minus 13 to minus 8 milliseconds, then a flat line. The trigger marker at t equals 0 sits 8 milliseconds after the last cycle. A pale band round zero shows the 20 millivolt hysteresis."
      caption="Example 10: the dropout trigger fires 8 ms after the burst ends."
    />
    <p>
      The record holds the last cycles before the signal stopped, and t = 0 sits 8 ms after the last edge. That is the
      timeout you set. The hysteresis band (the pale stripe round zero) is wider than the DUT's noise. Without it, the
      noise would cross the level during the silence, and the trigger would never fire.
    </p>

    <h3>Example 11: a window trigger</h3>
    <ul>
      <li><strong>DUT:</strong> Straight wire. <strong>Generator:</strong> 1 kHz at −6 dBV.</li>
      <li>
        <strong>Trigger:</strong> Kind <strong>Window</strong>, Slope <strong>Falling</strong> (leaving the band),
        Level 0.5 V and <strong>Second level (V)</strong> −0.5 V. Mode Single. V/div 0.2 V.
      </li>
    </ul>
    <ManualShot
      shot="oscilloscope-window"
      :width="1354"
      :height="700"
      alt="A sine of 0.71 volt peak with a pale blue band between two dashed lines at plus and minus 0.5 volt. The trigger marker at t equals 0 sits where the trace leaves the band."
      caption="Example 11: the band between the two levels is drawn on the chart."
    />
    <p>
      The sine peaks at 0.71 V, above the ±0.5 V band. So every cycle leaves the band twice. The trigger fires on the
      first sample outside it, and t = 0 sits at that moment. If the band were wider than the peak, the signal
      would never leave it and the trigger would never fire.
    </p>

    <h3>Example 12: a pulse-width trigger</h3>
    <ul>
      <li><strong>DUT:</strong> Straight wire.</li>
      <li><strong>Generator:</strong> the <strong>Pulse</strong> waveform, 500 Hz, duty 10 %, −20 dBV. A pulse lasts 200 µs every 2 ms.</li>
      <li>
        <strong>Trigger:</strong> Kind <strong>Pulse width</strong>, Slope <strong>Rising</strong>, Level 0 V, Condition
        <strong>Shorter than</strong>, Width 300 µs. Mode Single.
      </li>
      <li><strong>Acquire:</strong> Time/div 1 ms. V/div 50 mV. Readings: Freq, +Width, −Width and +Duty.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-pulse"
      :width="1354"
      :height="700"
      alt="A train of narrow pulses, one every 2 milliseconds, each about 0.2 milliseconds wide. The trigger marker at t equals 0 sits on the falling edge of one pulse. A dashed trigger line crosses the plot at about plus 80 millivolts."
      caption="Example 12: the glitch trigger fires on the trailing edge of a pulse shorter than 300 µs."
    />
    <p>
      Each positive stretch is about 200 µs long, so it qualifies as <em>shorter than 300 µs</em>. t = 0 sits on the
      <strong>trailing</strong> edge, where the width became known. The readings agree with the setting:
      <strong>+Width 197.9 µs</strong>, <strong>−Width 1.802 ms</strong>, <strong>+Duty 9.896 %</strong> and
      <strong>Freq 500.0 Hz</strong>. Set Slope to <strong>Falling</strong> and the pulse becomes the stretch below
      the level, 1.8 ms long. It no longer qualifies, so the trigger never fires.
    </p>
    <p>
      One detail is worth noticing. The dashed trigger line sits at +80 mV, but you set the level to 0 V. The record's
      mean is −80 mV for a 10 % pulse. The display subtracts it. The line is drawn at the level less the removed
      mean: 0 − (−80 mV) = +80 mV. See <strong>The signal path</strong>.
    </p>
    <ManualShot
      shot="oscilloscope-trigger-panel"
      :width="1100"
      :height="760"
      alt="The Trigger panel on a Pulse width kind: Mode Single, Records Normal but greyed out, Source Left, Kind Pulse width, Slope Rising, Level 0 with the 0 V and 50 % buttons, Condition Shorter than and Width 300 microseconds."
      caption="The Trigger panel for Example 12. The Condition and Width boxes appear only on the Pulse width kind."
    />

    <h3>Example 13: rise time, overshoot and the settled levels</h3>
    <ul>
      <li><strong>DUT:</strong> Butterworth LP (2 kHz). See <button type="button" class="manual-link" @click="showPage('sim-butterworth')">Butterworth</button>.</li>
      <li><strong>Generator:</strong> the <strong>Square</strong> waveform, 500 Hz, −20 dBV.</li>
      <li>
        <strong>Acquire:</strong> Time/div 400 µs (a 4 ms record), Pre-trigger 10 %. V/div 50 mV. Mode Single.
        Readings: Top, Base, Amplitude, Overshoot, Freq, Rise, Rise slew and Fall.
      </li>
    </ul>
    <ManualShot
      shot="oscilloscope-rise"
      :width="1354"
      :height="700"
      alt="Two periods of a filtered square wave. Each rising edge overshoots, rings a little, and settles flat. Eight readings are in the legend row."
      caption="Example 13: a 500 Hz square through the Butterworth filter."
    />
    <p>The readings:</p>
    <ul>
      <li><strong>Top 102.4 mV</strong> and <strong>Base −102.4 mV</strong>: the settled levels. The window's maximum is higher, because of the overshoot.</li>
      <li><strong>Amplitude 204.7 mV</strong>: top less base.</li>
      <li><strong>Overshoot 11.18 %</strong>: how far past the top the trace goes, as a share of the amplitude.</li>
      <li><strong>Rise 209.2 µs</strong> and <strong>Fall 209.2 µs</strong>: the 10 % to 90 % times between the settled levels.</li>
      <li>
        <strong>Rise slew 782.9 V/s</strong>. That is 0.8 × 204.7 mV ÷ 209.2 µs. It is the filter's own slope. It is
        far slower than the analyzer's 4 µs floor, so you may trust it.
      </li>
    </ul>

    <h3>Example 14: cursors on an edge</h3>
    <ul>
      <li><strong>DUT, generator:</strong> as Example 13.</li>
      <li><strong>Acquire:</strong> Time/div 100 µs (a 1 ms record), Pre-trigger 50 %. V/div 50 mV. Mode Single.</li>
      <li><strong>Display:</strong> Time cursors and Level cursors on. Cursors <strong>Style Following</strong>, <strong>Mode Track</strong>. Readings: Amplitude and Rise.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-cursors"
      :width="1354"
      :height="700"
      alt="One rising edge. A teal cursor A at minus 0.25 milliseconds and B at plus 0.25 milliseconds, each with a small square on the trace. Red arrows between them show delta V of 227.11 millivolts, delta t of 500 microseconds, 1 over delta t of 2.000 kilohertz and delta V over delta t of 454.2 volts per second."
      caption="Example 14: both cursor pairs in Track mode, Following style."
    />
    <p>
      The level cursors follow the trace. At −0.25 ms the trace is at −107.45 mV, and at +0.25 ms it is at 119.67 mV.
      The red readings are the span: <strong>ΔV 227.11 mV</strong>, <strong>Δt 500.0 µs</strong>,
      <strong>1/Δt 2.000 kHz</strong> and <strong>ΔV/Δt 454.2 V/s</strong>. The last is 227.11 mV ÷ 500 µs. It is an
      average slope over the stretch. It is lower than the Rise slew of Example 13, because the cursors span the flat
      tails as well as the steep part.
    </p>
    <p>
      The readings in the legend row are now of the stretch <em>between the cursors</em>. They also differ from Example 13 for a second reason. This window holds one edge, so the histogram finds different settled levels. Here
      <strong>Amplitude</strong> reads 227.0 mV and <strong>Rise</strong> reads 237.3 µs. A reading depends on the
      stretch it is measured over.
    </p>
    <ManualShot
      shot="oscilloscope-display-panel"
      :width="1100"
      :height="760"
      alt="The Display panel open over the chart: View with Y–T and X–Y, Display with Channels, Drawing and four Show buttons, Persistence with Off, 8, 32, 128 and infinity, and Cursors with Style Fixed or Following and Mode Manual or Track."
      caption="The Display panel with Cursors Style on Following and Mode on Track."
    />

    <h3>Example 15: lines, sin(x)/x and dots near the top of the band</h3>
    <ul>
      <li><strong>DUT:</strong> Straight wire. <strong>Generator:</strong> 60 kHz at −6 dBV. At 192 kS/s that is 3.2 samples a period.</li>
      <li><strong>Acquire:</strong> a 0.5 ms record (Time/div 50 µs). V/div 0.2 V. Mode Single. Run three times, with Drawing set to Lines, sin(x)/x and Dots.</li>
    </ul>
    
    <ManualShot
      shot="oscilloscope-lines"
      :width="1354"
      :height="700"
      alt="A 60 kHz wave drawn with straight lines between samples. The peaks and valleys are jagged, and their heights differ from cycle to cycle."
      caption="Example 15, Lines: straight lines between 3.2 samples a period."
    />
    <ManualShot
      shot="oscilloscope-sinc"
      :width="1354"
      :height="700"
      alt="The same kind of record drawn with sin(x)/x. Every peak reaches the same height and the wave is smooth."
      caption="Example 15, sin(x)/x: the band-limited wave that fits the samples."
    />
    <ManualShot
      shot="oscilloscope-dots"
      :width="1354"
      :height="700"
      alt="The same record drawn as 96 separate dots, with nothing joining them."
      caption="Example 15, Dots: only what the analyzer measured."
    />
    <p>
      The record has 96 samples, and the strip says <em>every sample drawn</em>. That is why the last two modes work.
      With Lines, the peaks and valleys wander from cycle to cycle. A reader could take that for amplitude modulation or
      a dirty generator. It is neither: the samples fall on a different part of each cycle. With sin(x)/x, every peak
      reaches the same height. <strong>Pk-Pk reads 1.419 V</strong> in all three, because the analyzer measures
      the samples, not the drawing. With Dots, you see where each sample fell. Nothing joins them.
    </p>
    <p>
      One more number: <strong>Freq reads 61.29 kHz</strong>, though the generator plays 60 kHz. With 3.2 samples a
      period, the straight-line interpolation of each crossing is off by about 2 %. The reading is
      the analyzer's, not the DUT's. A lower tone reads closer.
    </p>

    <h3>Example 16: the math dialog</h3>
    <ManualShot
      shot="oscilloscope-math-dialog"
      :width="1400"
      :height="900"
      alt="The Math 1 dialog: two traces, A − B, A + B, A × B and A ÷ B; one trace, −A, dA/dt and the integral of A; the Source A choice L or R, Source B dimmed because it is not used; the result line Math 1 = Off and the buttons Turn off, Cancel and Apply."
      caption="The Math 1 dialog. Pick a tile, then the sources. Nothing is applied until you press Apply."
    />
    <p>
      Press <strong>Math 1</strong> in the Math panel. The dialog shows the seven operations as figures. The result
      line says <em>Math 1 = Off</em> until you pick a tile. Source B is dimmed while a one-trace operation is chosen.
    </p>

    <h3>Example 17: persistence shows what the trigger does</h3>
    <ul>
      <li><strong>DUT:</strong> Straight wire. <strong>Generator:</strong> 1 kHz at −80 dBV (100 µV rms), so the noise is easy to see.</li>
      <li>
        <strong>Changed settings:</strong> V/div 50 µV. Trigger hysteresis <strong>0 V</strong>. Records Normal.
        Persistence <strong>Keep 128</strong>, <strong>Channel's colour</strong>. Mode Auto.
      </li>
      <li><strong>Run:</strong> press <strong>Run</strong> for eight seconds, then <strong>Stop</strong>.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-haze"
      :width="1354"
      :height="700"
      alt="A 1 kHz sine of 100 microvolts rms drawn as a pale blue haze. The haze is darkest along the middle of each stroke and has two groups of sine waves that cross each other."
      caption="Example 17: Keep 128 in the channel's colour. A steady waveform burns in. The spread is the noise and the trigger."
    />
    <ManualShot
      shot="oscilloscope-colourmap"
      :width="1354"
      :height="700"
      alt="The same record drawn on the Jet colour map. The most visited pixels are red and yellow, then green and cyan, and the rarest are dark blue."
      caption="Example 17 with Colour = Colour map (Jet): hot where the trace goes often, cold where it rarely goes."
    />
    <p>
      The haze is thicker at the peaks and valleys than on the slopes. A noisy trace spends its time there. Look also at the haze near the zero crossings. It is not one stroke but a crossing of two groups of waves. With no hysteresis, the noise at the zero crossing moves the point where the trigger fires. The records then land in more than one place. A single record never shows this. Persistence does. A hysteresis above the noise, as in Example 7, is the fix to try. The colour map shows the same data as a heat map.
    </p>

    <h3>Example 18: an envelope</h3>
    <ul>
      <li><strong>Settings:</strong> as Example 7, but Records = <strong>Envelope</strong>. Reading: Pk-Pk.</li>
      <li><strong>Run:</strong> press <strong>Run</strong> for five seconds, then <strong>Stop</strong>.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-envelope"
      :width="1354"
      :height="700"
      alt="A filled band round a 1 kHz sine. The band is wide at the peaks and valleys. The status strip shows an Envelope badge and the words envelope of 64 records."
      caption="Example 18: the band that 64 records have swept."
    />
    <p>
      The badge says <strong>Envelope ×64</strong>, and the strip says <em>envelope of 64 records</em>. The trace is
      a band: the highest and the lowest value that each sample position reached. The only reading left is
      Max, Min and <strong>Pk-Pk</strong>. Here Pk-Pk is 402.0 µV, the whole height of the band. It is wider than the
      tone's own 283 µV. The extra is the noise and the trigger's jitter.
    </p>

    <h3>Example 19: the stimulus trigger</h3>
    <ul>
      <li><strong>DUT:</strong> Straight wire. <strong>Generator:</strong> the <strong>Square</strong> waveform, 1 kHz, −20 dBV.</li>
      <li><strong>Trigger:</strong> Source <strong>Stimulus</strong>. The Kind, Slope and Level controls disappear. Mode Normal.</li>
      <li><strong>Other settings:</strong> V/div 50 mV. Readings: Top, Base and Freq.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-stimulus"
      :width="1354"
      :height="700"
      alt="A clean square wave of 1 kHz, 100 millivolts high and low, across the 20 millisecond record. The trigger marker is at t equals 0."
      caption="Example 19: a square wave triggered on the generator's own repeat."
    />
    <p>
      The trace stands perfectly still, with no level and no slope to set. <strong>Top 100.00 mV</strong>,
      <strong>Base −100.00 mV</strong> and <strong>Freq 1000.0 Hz</strong> are exact. The trigger point is a frame
      index, so nothing is interpolated. t = 0 is a consistent point of the stimulus, not an absolute one. The delay
      from the generator to the input shifts it by an unknown constant.
    </p>

    <h3>Example 20: reading over time</h3>
        <ul>
      <li><strong>Settings:</strong> as Example 7 with Records = Normal. Reading: AC RMS of the left input.</li>
      <li><strong>Run:</strong> press <strong>Run</strong> for nine seconds, then <strong>Stop</strong>. Open the <strong>Reading over time</strong> tab.</li>
    </ul>
    <ManualShot
      shot="oscilloscope-trend"
      :width="1354"
      :height="540"
      alt="The Reading over time tab on the Trend plot. A jagged line of 256 readings wanders about a dashed mean line at 101.2 microvolts inside a shaded band. The axis ticks read plus and minus 1.893 microvolts round the middle value."
      caption="Example 20, Trend: the AC RMS of each of 256 records."
    />
    <ManualShot
      shot="oscilloscope-distribution"
      :width="1354"
      :height="540"
      alt="The same 256 readings as a histogram of 16 bins. The bars rise to a peak in the middle and fall away on both sides, like a bell."
      caption="Example 20, Distribution: how often each value came up."
    />
    <p>
      The trend wanders by a few microvolts round a mean of <strong>101.2 µV</strong>, with no drift and no step. The
      vertical axis is labelled against its own middle. The middle tick is the value, and the others are the signed
      offsets <em>+1.893 µV</em> and <em>−1.893 µV</em>. The distribution is a bell. That is what noise looks like.
      Two clusters with a gap between them would mean something switching. Compare this with the Pk-Pk and Stdev columns
      of the table. They give the same spread as one number, and they cannot say whether it is a bell.
    </p>


    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section follows one record from the stream to the screen. It takes every formula from the analyzer's
      code (<code>Tonebench.Dsp</code> and the scope engine). Where a convention is the app's own, it says so.
      Symbols: <ManualMath tex="f_s" /> is the sample rate, <ManualMath tex="x_k" /> is sample <ManualMath tex="k" />
      in volts, <ManualMath tex="L" /> is the trigger level and <ManualMath tex="H" /> is the hysteresis.
    </p>

    <h3>1. Record geometry and the time axis</h3>
    <p>
      The record length is <ManualMath tex="N" /> frames and the pre-trigger length is <ManualMath tex="P" /> frames.
      They come from the record time <ManualMath tex="T_\mathrm{rec}" /> (ten times the Time/div) and the
      pre-trigger fraction <ManualMath tex="p" />:
    </p>
    <ManualMath display tex="N=\max\bigl(2,\operatorname{round}(T_\mathrm{rec}\,f_s)\bigr),\qquad P=\operatorname{clamp}\bigl(\operatorname{round}(p\,N),\,0,\,N\bigr)" />
    <p>
      In Roll mode <ManualMath tex="P=N" />, so the whole record sits before t = 0. The trigger gives a position
      <ManualMath tex="x_t=k+\varphi" />: a whole sample <ManualMath tex="k" /> and a fraction
      <ManualMath tex="\varphi" />. The record starts at <ManualMath tex="s=\operatorname{round}(x_t)-P" />. The
      app keeps the fraction. Sample <ManualMath tex="i" /> of the record sits at:
    </p>
    <ManualMath display tex="t_i=\frac{s+i-x_t}{f_s},\qquad i=0,\dots,N-1" />
    <p>
      So t = 0 is the interpolated trigger, not the nearest sample. The capture buffer holds
      <ManualMath tex="2N+B" /> frames, where <ManualMath tex="B" /> is the largest block that the device has
      delivered. The extra block matters. At <ManualMath tex="2N" /> alone, a 4 ms record at 192 kS/s is shorter
      than one 4096-frame block. The oldest samples of the block would be gone before the trigger could use them.
      The engine stores each sample as a 32-bit float. So a reading on screen equals the same reading after a
      reload.
    </p>
    <p>
      An <strong>Auto</strong> record that no trigger produced is placed so that it ends at the newest sample.
      The engine moves it sixteen samples earlier where the history allows. Its trigger position is arithmetic,
      <ManualMath tex="x_t=s+P" />. It is marked <em>forced</em> and never folded into an average.
    </p>

    <h3>2. How each trigger scans</h3>
    <p>
      Every scanner runs over the samples as they arrive, one block at a time. It remembers its state between
      blocks. A scan that restarted each block would lose a crossing that straddles two blocks.
    </p>
    <h4>Edge</h4>
    <p>
      A rising edge trigger arms when a sample is at or below <ManualMath tex="L-H" />. It fires on the first pair of
      samples with <ManualMath tex="x_k\lt L\le x_{k+1}" /> while armed. A falling trigger is the mirror: it arms at
      or above <ManualMath tex="L+H" /> and fires on <ManualMath tex="x_k\gt L\ge x_{k+1}" />. The fraction comes
      from linear interpolation between the two samples that straddle the level:
    </p>
    <ManualMath display tex="\varphi=\operatorname{clamp}\!\left(\frac{L-x_k}{x_{k+1}-x_k},\,0,\,1\right),\qquad x_t=k+\varphi" />
    <p>
      The scanner tests the arm state as it stood after the previous sample. It does that before this sample can
      arm anything. If it did it in the other order, one sample could arm and fire at once, and the hysteresis band
      would be no band. Two equal samples cannot be interpolated. The fraction is then 0. After a hit the scanner
      ignores crossings for <ManualMath tex="\operatorname{round}(T_h f_s)" /> frames, where
      <ManualMath tex="T_h" /> is the holdoff. A resume after a re-arm keeps that holdoff. A break in the stream
      clears it. Across a break the sample index has advanced by fewer frames than the wall clock.
    </p>
    <h4>Pulse width</h4>
    <p>
      For Slope Rising, a pulse is the stretch above <ManualMath tex="L" />. The scanner interpolates both
      crossings of <ManualMath tex="L" /> and measures the width <ManualMath tex="W=(x_\text{end}-x_\text{start})/f_s" />.
      The three conditions map onto two bounds <ManualMath tex="W_\mathrm{lo}" /> and
      <ManualMath tex="W_\mathrm{hi}" />:
    </p>
    <table>
      <thead>
        <tr><th>Condition</th><th><ManualMath tex="W_\mathrm{lo}" /></th><th><ManualMath tex="W_\mathrm{hi}" /></th><th>Fires</th></tr>
      </thead>
      <tbody>
        <tr><td>Shorter than <ManualMath tex="T" /></td><td>0</td><td><ManualMath tex="T" /></td><td>on the trailing crossing</td></tr>
        <tr><td>Between <ManualMath tex="T_1" /> and <ManualMath tex="T_2" /></td><td><ManualMath tex="T_1" /></td><td><ManualMath tex="T_2" /></td><td>on the trailing crossing</td></tr>
        <tr><td>Longer than <ManualMath tex="T" /></td><td><ManualMath tex="T" /></td><td>no bound</td><td>as soon as the pulse has lasted <ManualMath tex="T" /></td></tr>
      </tbody>
    </table>
    <p>
      A pulse qualifies if <ManualMath tex="W_\mathrm{lo}\le W\le W_\mathrm{hi}" />. The "no bound" is stored as an
      absent value. It is never a large number. A large number would quietly stop firing on a pulse that never
      ends. Under Either, both polarities advance over every sample before a hit is returned. A positive pulse's
      trailing crossing is the negative pulse's leading one. Returning early would lose the second pulse.
    </p>
    <h4>Window and runt</h4>
    <p>
      The window trigger sorts its two levels into a lower bound and an upper bound. It classifies each sample as
      inside or outside the band and fires on a transition. A jump from below to above is outside to outside, so
      nothing fires. The runt trigger also sorts its two thresholds. They must differ. For Rising, a runt enters at
      the lower threshold, never reaches the upper one, and returns through the lower one. It fires on the return.
    </p>
    <h4>Dropout and stimulus</h4>
    <p>
      The dropout trigger counts frames since the last qualifying edge, or since the first sample it saw. It fires
      when the count reaches <ManualMath tex="\operatorname{round}(T_d f_s)" /> and then restarts the count. Its
      position is the sample's own position, with fraction 1. The stimulus trigger fires on every frame whose
      absolute index is a multiple of the stimulus period <ManualMath tex="M" />:
    </p>
    <ManualMath display tex="\text{fire at index } n \iff n \bmod M = 0" />
    <p>
      The fraction is exactly 0. The anchor is the absolute frame clock, not the first scanned sample. So the trace
      keeps its phase across re-arms and breaks.
    </p>
    <h4>Trigger coupling and the 50 % button</h4>
    <p>
      The reject filters are first-order biquad sections. They run on a copy that only the scanner reads. The worst
      case shift of the trigger point is the group delay at DC:
    </p>
    <ManualMath display tex="\tau_\mathrm{worst}=\frac{[\text{LF on}]}{2\pi f_\mathrm{LF}}+\frac{[\text{HF on}]}{2\pi f_\mathrm{HF}}" />
    <p>
      The bracket is 1 when that leg is on and 0 when it is off. At 100 Hz the LF leg gives 1.59 ms. At 20 kHz the
      HF leg gives 7.96 µs. The 50 % button sets the level to the midpoint of the extremes, not to the mean:
      <ManualMath tex="L=(x_{\max}+x_{\min})/2" />. An uneven duty cycle moves the mean away from the middle of the
      swing. A trigger on the mean would fire on one edge of each cycle only.
    </p>

    <h3>3. Combining records</h3>
    <p>
      <strong>Average</strong> keeps a ring of the last <ManualMath tex="N_a" /> records. Each output sample is the
      mean over the ring, position by position. If the ring holds <ManualMath tex="n=\min(\text{taken},N_a)" />
      records:
    </p>
    <ManualMath display tex="\bar x_i=\frac1n\sum_{r=1}^{n}x_i^{(r)}" />
    <p>
      Noise that is uncorrelated between records falls as <ManualMath tex="1/\sqrt{n}" />. That is
      <ManualMath tex="20\log_{10}\sqrt{n}" /> dB: 12.0 dB at 16 records and 24.1 dB at 256. The count is limited
      to 2 to 256. The app keeps a ring, not a running sum, so the figure for <ManualMath tex="n" /> records can be
      stated exactly.
    </p>
    <p>
      <strong>Envelope</strong> keeps two arrays that start as copies of the first record. Each new record updates
      them with a maximum and a minimum at every position:
    </p>
    <ManualMath display tex="h_i\leftarrow\max(h_i,x_i),\qquad l_i\leftarrow\min(l_i,x_i)" />
    <p>
      A record whose length or channel count differs from the accumulation restarts it. Moving the trigger also
      restarts it, because position <ManualMath tex="i" /> is measured from the trigger. An envelope never forgets.
    </p>
    <h4>Alignment between samples</h4>
    <p>
      The first record of an accumulation sets a fractional grid, the trigger's offset
      <ManualMath tex="g" />. Each later record has offset <ManualMath tex="x_t-s" />. The aligner computes the
      shift <ManualMath tex="\delta=(x_t-s)-g" />. It leaves the record alone if <ManualMath tex="\lvert\delta\rvert\gt 1" />
      (the geometry changed) or <ManualMath tex="\lvert\delta\rvert\lt 0.001" /> (negligible). Otherwise it
      resamples each channel at fractional positions:
    </p>
    <ManualMath display tex="y_i=\frac{\sum_k w(i+\delta-k)\,x_k}{\sum_k w(i+\delta-k)},\qquad w(u)=\operatorname{sinc}(u)\operatorname{sinc}\!\left(\frac{u}{16}\right),\ \lvert u\rvert\lt16" />
    <p>
      Here <ManualMath tex="\operatorname{sinc}(u)=\sin(\pi u)/(\pi u)" />. This is a Lanczos kernel with 16 lobes
      on each side, which makes 32 taps. The ends of the record repeat their edge sample. A record has no outside,
      and zeros there would be a step. The sum is divided by the sum of the weights. That keeps a constant stretch
      at exactly its own level. If the offsets are spread uniformly over one sample, the amplitude of a sinusoid
      at <ManualMath tex="f" /> falls by <ManualMath tex="\operatorname{sinc}(f/f_s)" />. At a quarter of the
      sample rate that factor is 0.90, which is −0.9 dB. The text above quotes 3.6 dB at 0.95 of Nyquist, the
      figure that the analyzer's tests use.
    </p>

    <h3>4. The display path</h3>
    <p>
      Before anything is drawn, the analyzer subtracts each channel's own mean over the whole record:
    </p>
    <ManualMath display tex="\tilde x_i=x_i-\mu,\qquad \mu=\frac1N\sum_{i=0}^{N-1}x_i" />
    <p>
      The record keeps <ManualMath tex="\mu" /> as the removed mean. The trigger compares the samples <em>as
      delivered</em>. So the chart draws the trigger line, the hysteresis band and both window bounds at
      <ManualMath tex="L-\mu" />. A level that you drag, or set with 50 % or Autoset, is converted back by adding
      <ManualMath tex="\mu" />. With LF reject on, the scanner's copy has no standing offset. The line is then
      drawn at <ManualMath tex="L" />. Under the Math and Stimulus sources, and in Roll, the offset is zero. On a
      QA403 <ManualMath tex="\mu" /> is about −4.5 mV on the left input.
    </p>
    <p>
      The analyzer then cuts the record to the window that the chart asks for. It uses
      <ManualMath tex="C" /> columns, with <ManualMath tex="C=1600" /> by default. If the window holds at most
      <ManualMath tex="2C" /> samples, it sends the samples themselves. Otherwise it sends the minimum and the
      maximum of each column. The chart plots the maximum as the line and joins the two outlines.
    </p>
    <h4>sin(x)/x drawing</h4>
    <p>
      The chart upsamples a raw slice by a factor of 8. Each output point is a sum over the 16 samples either side:
    </p>
    <ManualMath display tex="y(t)=\sum_{k}x_k\,w(t-k),\qquad w(u)=\operatorname{sinc}(u)\operatorname{sinc}\!\left(\frac{u}{16}\right)" />
    <p>
      That is the same kernel as the aligner, with 8 phases between two samples. The analyzer sends sixteen real
      samples beyond each end of a zoomed window, so the window's ends are exact. A record keeps sixteen samples of
      context either side of itself. The chart never draws them. Where the stream has no such context, the
      reconstruction falls back to what it can see.
    </p>

    <h3>5. The readings</h3>
    <p>
      Each reading is measured on the window's samples at full resolution. For <ManualMath tex="n" /> samples
      <ManualMath tex="x_1\dots x_n" />:
    </p>
    <ManualMath display tex="\mu=\frac1n\sum x_i,\quad \text{RMS}=\sqrt{\frac1n\sum x_i^2},\quad \text{AC RMS}=\sqrt{\frac1n\sum(x_i-\mu)^2}" />
    <p>
      The AC RMS uses a second pass about the mean. It never uses <ManualMath tex="\overline{x^2}-\mu^2" />. That
      one-pass form loses all its digits when the offset is large against the signal. The crest factor is
      <ManualMath tex="\max(\lvert x_{\max}\rvert,\lvert x_{\min}\rvert)/\text{RMS}" />. The area is
      <ManualMath tex="\mu\cdot n/f_s" /> in volt-seconds. Time@max is the window start plus
      <ManualMath tex="i_{\max}/f_s" /> for the first sample that reaches the maximum.
    </p>
    <h4>Top and Base</h4>
    <p>
      The analyzer builds a 256-bin histogram of the samples between the minimum and the maximum. It searches the
      lower half and the upper half of the bins on their own. In each half it finds the window of three bins that
      holds the most samples. Base and Top are the mean of the samples inside the lower and the upper window. The
      two halves are searched separately because a pulse with a 10 % duty cycle has its fullest window at the
      base. A search over everything would find that one twice.
    </p>
    <ManualMath display tex="A=\text{Top}-\text{Base},\qquad \text{mid}=\text{Base}+\frac A2,\qquad L_{10}=\text{Base}+0.1A,\quad L_{90}=\text{Base}+0.9A" />
    <p>
      If <ManualMath tex="A" /> is less than a tenth of the full range, Top and Base are absent. Silence, DC and
      structureless noise then have no edge readings.
    </p>
    <h4>Timing</h4>
    <p>
      Every crossing of a threshold is interpolated linearly between its two samples. The period is the distance
      between the first two rising crossings of the middle level:
    </p>
    <ManualMath display tex="T=\frac{r_2-r_1}{f_s},\qquad f=\frac1T,\qquad W_+=\frac{c_1-r_1}{f_s},\qquad W_-=T-W_+,\qquad D_\pm=\frac{W_\pm}{T}\cdot100\,\%" />
    <p>
      Here <ManualMath tex="r_1,r_2" /> are the first two rising crossings of the middle level, in samples, and
      <ManualMath tex="c_1" /> is the first falling crossing after <ManualMath tex="r_1" />. The rise time is the
      time from the 10 % crossing to the 90 % crossing of the first clean rising edge. The scan abandons an attempt
      if the trace turns back below the 10 % level before it reaches 90 %. A ring that pokes through 10 % and falls
      away does not start an edge. The fall time is the mirror image. The slew rates are:
    </p>
    <ManualMath display tex="\text{slew}=\frac{0.8\,A}{t_{10\to90}}" />
    <p>
      The 0.8 is the part of the swing that a 10–90 % time spans. The overshoot is
      <ManualMath tex="\max(x_i-\text{Top})/A\cdot100\,\%" /> over the record. The preshoot is
      <ManualMath tex="\max(\text{Base}-x_i)/A\cdot100\,\%" />.
    </p>
    <h4>One period</h4>
    <p>
      The cycle readings use the samples from the first to the second rising crossing, rounded to whole samples.
      The cycle's mean, RMS and stdev are the same formulas over those <ManualMath tex="m" /> samples. The cycle
      area is <ManualMath tex="\sum x_i/f_s" />. A part-cycle in the window biases a whole-window RMS because the
      part-cycle is weighted like the whole ones. At one cycle in view the bias reaches 3.6 %.
    </p>
    <h4>Statistics</h4>
    <p>
      The mean and the standard deviation across records use Welford's recurrence. For the
      <ManualMath tex="k" />-th reading <ManualMath tex="v_k" />:
    </p>
    <ManualMath display tex="\mu_k=\mu_{k-1}+\frac{v_k-\mu_{k-1}}{k},\qquad M_k=M_{k-1}+(v_k-\mu_{k-1})(v_k-\mu_k),\qquad s_k=\sqrt{\frac{M_k}{k}}" />
    <p>
      The browser runs this recurrence, one record at a time, because the records are not kept. It keeps a small
      spread on a large value from vanishing into rounding. A mean of 306.864 mV with a spread of 757 µV would
      lose the spread in a one-pass sum of squares. The divisor is <ManualMath tex="k" />, not
      <ManualMath tex="k-1" />. So Stdev is the population figure. That is the app's own convention. Remember it
      when you compare the figure with another instrument.
    </p>

    <h3>6. The X–Y figure and the channel readings</h3>
    <p>
      The figure is built from the first 8192 pairs <ManualMath tex="(a_n,b_n)" /> of the window. Correlation is
      Pearson's r about each channel's own mean:
    </p>
    <ManualMath display tex="r=\frac{\sum(a_n-\bar a)(b_n-\bar b)}{n\,\sigma_a\sigma_b},\qquad \text{R/L ratio}=\frac{\sigma_b}{\sigma_a}" />
    <p>
      The phase uses one bin of the discrete Fourier transform at the common frequency
      <ManualMath tex="\bar f=(f_a+f_b)/2" />, with <ManualMath tex="\omega=2\pi\bar f/f_s" />:
    </p>
    <ManualMath display tex="A_\omega=\sum_n(a_n-\bar a)e^{-j\omega n},\qquad \varphi=\arg A_\omega-\arg B_\omega\ \ (\text{wrapped to }(-180^\circ,180^\circ]),\qquad \text{Skew}=\frac{\varphi}{360^\circ\,\bar f}" />
    <p>
      With this sign convention a positive phase means that the right input lags the left. The analyzer withholds
      the phase unless four conditions hold:
    </p>
    <ul>
      <li>both channels measured a frequency;</li>
      <li>the two frequencies agree to within 2 % of the larger;</li>
      <li>neither channel is silent: the quieter channel's deviation is at least 0.1 % of the louder's;</li>
      <li>the common frequency is at most 0.45 of the sample rate.</li>
    </ul>
    <p>
      The correlation survives all four absences. A stride through the pairs, taking every n-th, would be cheaper
      and wrong. A stride near a whole number of periods collapses an ellipse onto a line.
    </p>

    <h3>7. Math channels</h3>
    <p>
      The analyzer computes each operation on the samples of the window, with the sources chosen per channel:
    </p>
    <ManualMath display tex="a_i-b_i,\quad a_i+b_i,\quad a_ib_i,\quad \frac{a_i}{b_i},\quad -a_i" />
    <p>
      The ratio is clamped to the range <ManualMath tex="[-1000,1000]" />. A zero denominator gives +1000 or −1000
      by the sign of the numerator, or 0 for 0/0. The analyzer counts the clamped samples and reports them. The
      derivative is a central difference inside the window and a one-sided difference at its two ends:
    </p>
    <ManualMath display tex="\left.\frac{dx}{dt}\right|_i=\frac{x_{i+1}-x_{i-1}}{2}\,f_s,\qquad \left.\frac{dx}{dt}\right|_0=(x_1-x_0)f_s" />
    <p>
      The integral subtracts the window's mean first. It then uses the trapezoid rule, starting from 0:
    </p>
    <ManualMath display tex="I_0=0,\qquad I_i=I_{i-1}+\frac{(x_{i-1}-\mu)+(x_i-\mu)}{2f_s}" />
    <p>
      The units are V, V², a bare ratio, V/s and V·s. The unit travels with the trace, and the axis and the
      readings are written in it. The analyzer never computes a math channel on the drawn columns. The difference
      of two envelopes is not the envelope of a difference.
    </p>

    <h3>8. The mask</h3>
    <p>
      The mask runs in the browser, on the display columns. For a reference outline <ManualMath tex="r_i" />, a level
      tolerance <ManualMath tex="\Delta V" /> and a time tolerance <ManualMath tex="\Delta t" />, with column
      spacing <ManualMath tex="d_x" /> and <ManualMath tex="h=\operatorname{round}(\Delta t/d_x)" />:
    </p>
    <ManualMath display tex="U_i=\max_{\lvert j-i\rvert\le h}r_j+\Delta V,\qquad L_i=\min_{\lvert j-i\rvert\le h}r_j-\Delta V" />
    <p>
      A column fails if the live outline leaves <ManualMath tex="[L_i,U_i]" /> there. The analyzer judges both the
      upper and the lower outline of a decimated window. A column where the reference has no value has no band and
      is not judged. The worst excess is the largest distance outside the band. A record is a failure if one column
      fails. The panel's tally counts records, and the chart's verdict counts columns. The verdict is taken before
      the sin(x)/x reconstruction, whose own overshoot would read as the DUT's.
    </p>

    <h3>9. Persistence</h3>
    <p>
      The accumulator is a grid of counters, one for each pixel of the plot. Before each record is added, every
      counter is multiplied by a decay factor. Each pixel a record passes through then gains 1. For a setting of
      <ManualMath tex="N_p" /> records the factor is:
    </p>
    <ManualMath display tex="d=\left(\frac1{255}\right)^{1/N_p}" />
    <p>
      That makes a pixel hit once fall to one step of a 256-level ramp after <ManualMath tex="N_p" /> records. A
      half-life would leave a third of the brightness at <ManualMath tex="N_p" />. The setting would then read as
      about three times longer than it says. Infinite has <ManualMath tex="d=1" />. The intensity of a pixel is its
      count over the largest count, <ManualMath tex="I=c/c_{\max}" />. The opacity is:
    </p>
    <ManualMath display tex="\alpha=\sqrt{I}\ \ (\text{channel colour}),\qquad \alpha=\min(1,\,I/0.2)\ \ (\text{colour map})" />
    <p>
      The square root is the gamma that makes the haze visible when one record dominates the picture. A colour map
      also picks its colour from <ManualMath tex="I" />. The grid is thrown away whenever the plot size, an axis
      window, the open measurement, the drawn channels, the trace colour, or a capture setting changes.
    </p>

    <h3>10. The residual</h3>
    <p>
      The analyzer fits four parameters to a stretch of the window. They are the amplitude, the phase, the offset and
      the frequency:
    </p>
    <ManualMath display tex="y_n\approx A\cos(\omega n+\phi)+C,\qquad r_n=y_n-\bigl[A\cos(\omega n+\phi)+C\bigr]" />
    <p>
      The seed for <ManualMath tex="\omega" /> is the window's own measured frequency. With no frequency, there is
      no fit and no residual. A Gauss–Newton loop refines <ManualMath tex="\omega" />. Each step changes
      <ManualMath tex="\omega" /> by at most one FFT bin, <ManualMath tex="2\pi/n" /> radians per sample, and the
      loop stops after 8 steps or when the relative step is 10<sup>−10</sup>. The fit window is at least four
      periods, bounded to between 8192 and 32768 frames, and centred on the window. It is bounded because the fit
      costs one pass per iteration. It would take 2.65 s over a record of 1 048 576 points. The subtraction covers
      the whole window. The worst error would sit at both ends. A centred fit halves it.
    </p>

    <h3>11. Rates</h3>
    <p>
      The block length for the scope is the smallest power of two, from 1024 frames up to 4096, that is at least
      20 ms:
    </p>
    <ManualMath display tex="B(f_s)=\min\bigl(4096,\ 1024\cdot2^{m}\bigr)\ \text{with the smallest } m\ge0 \text{ for which } B\ge 0.020\,f_s" />
    <p>
      That gives 1024 frames at 44.1 and 48 kS/s, 2048 at 88.2 and 96 kS/s, and 4096 from 176.4 kS/s up. At
      384 kS/s the block stays at 4096 frames, which is 10.7 ms. The engine commits at most one record per block.
      So the ceiling on records per second is <ManualMath tex="f_s/B" />. That is 46.9 a second at 48, 96 and
      192 kS/s on a QA403.
    </p>

  </div>
</template>
