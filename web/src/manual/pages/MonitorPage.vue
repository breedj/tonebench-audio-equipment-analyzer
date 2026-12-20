<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// One run, from Run to the end. The two diamonds are the "reading that broke" rule: a bad reading is
// captured once more, then kept and ringed.
const runFlow = `flowchart TD
  A["Run: play the tone, find the input range, hold it"] --> B["Wait for the next tick of the interval clock"]
  B --> C["Capture and average the records"]
  C --> D{"Clean capture?"}
  D -->|Yes| G["Store the reading"]
  D -->|No| E["Capture it once more"]
  E --> F{"Clean now?"}
  F -->|Yes| G
  F -->|No| H["Store it and ring it"]
  G --> I{"Time up, or Stop pressed?"}
  H --> I
  I -->|No| B
  I -->|Yes| J["Run ends: save it or clear it"]`

// The arithmetic, in the order the Advanced section derives it.
const maths = `flowchart TD
  A["Records, window, FFT"] --> B["Figures of one reading<br/>level, frequency, THD, THD+N,<br/>SNR, H2, H3, noise density"]
  B --> C["One series per figure and per input<br/>v against time t"]
  C --> D["Drift: newest minus first"]
  C --> E["Rate: slope over the last 5 minutes"]
  C --> F["Settled: first reading that the rest<br/>stay within the tolerance of the newest"]`
</script>

<template>
  <div>
    <h1>Monitor (warm-up and drift)</h1>

    <p>
      This measurement holds one tone on for minutes or hours. Every few seconds it takes a reading. It
      then plots the readings against time. The main plot is <em>THD against time</em>. Level, noise and
      other figures can be plotted against time as well.
    </p>
    <p>
      Use it to watch an amplifier warm up. A valve amplifier settles as its cathodes and its bias settle.
      A solid-state amplifier settles as its output stage heats. The plot shows whether a figure you are
      about to quote is the amplifier's, or only its first two minutes. Press Run, switch the amplifier
      on, and watch the curves flatten.
    </p>
    <p>
      Every reading uses the same arithmetic as one point of a
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD sweep</button>.
      A reading holds the level, the frequency, THD, THD+N, SNR, H2 and H3 in dBc, and the noise
      density. So a figure here and the same figure on the sweep screen are the same measurement, taken at
      different times.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">
        a line-level DUT
      </button>
      ·
      <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
        a power amplifier
      </button>
    </p>

    <div class="manual-warning">
      <p>
        <strong>The tone stays on for the whole run.</strong> A run can last up to 24 hours, or longer with
        <strong>Until stopped</strong>. Choose a level that is safe for the DUT, and for anything connected
        to its output, for that long. Stop silences the generator.
      </p>
    </div>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test: the gear you measure.</td></tr>
        <tr><td>Tone</td><td>A pure sine wave at one frequency.</td></tr>
        <tr>
          <td>Reading</td>
          <td>
            One set of figures, taken from a freshly captured record. A run is a list of readings, one every
            interval.
          </td>
        </tr>
        <tr><td>Interval</td><td>The time from the start of one reading to the start of the next.</td></tr>
        <tr>
          <td>Record, FFT</td>
          <td>
            A record is one captured stretch of signal. An FFT is a calculation that splits it into the
            frequencies it contains. A longer record gives narrower bins (slots) and a lower noise floor.
            See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
        <tr><td>Average</td><td>Several records combined into one reading. The curve is steadier, but the reading takes longer.</td></tr>
        <tr><td>THD</td><td>Total harmonic distortion: the extra tones the DUT adds at 2, 3, 4 … times the tone.</td></tr>
        <tr><td>H2, H3</td><td>The second and third harmonic, in dBc (decibels against the tone).</td></tr>
        <tr><td>THD+N</td><td>THD plus the noise in the measurement band.</td></tr>
        <tr><td>SNR</td><td>Signal-to-noise ratio: the tone against everything else in the band except its harmonics.</td></tr>
        <tr>
          <td>dB, dBV</td>
          <td>
            A decibel (dB) is a ratio on a log scale. dBV is a level in dB against 1 volt rms. Rms (root mean
            square) is the steady voltage that carries the same power.
          </td>
        </tr>
        <tr><td>Noise density</td><td>The noise power in each hertz of bandwidth, in dBV/√Hz.</td></tr>
        <tr><td>Input range</td><td>The analyzer's input sensitivity setting. It sets the analyzer's own noise floor.</td></tr>
        <tr><td>Drift</td><td>How far a figure has moved: the newest reading less the first.</td></tr>
        <tr>
          <td>Tolerance</td>
          <td>How near its final value a figure must stay to count as settled. Each figure has its own.</td>
        </tr>
        <tr><td>Settled</td><td>The time the DUT took to come within the tolerance of its final value for good.</td></tr>
      </tbody>
    </table>

    <h2>Running it</h2>
    <ol>
      <li>Wire the DUT. Use the wiring links at the top of this page.</li>
      <li>Open <strong>Monitor</strong> in the icon rail on the left of the screen.</li>
      <li>
        Choose the <strong>Stimulus</strong>: <strong>Tone</strong>, or <strong>Generator off</strong>. For a
        tone, type the <strong>Tone (Hz)</strong> and the <strong>Level</strong>. Pick the
        <strong>Unit</strong>. Tick <strong>Play on left</strong>, <strong>Play on right</strong> or both.
      </li>
      <li>
        Set the <strong>Interval (s)</strong>. Then set the <strong>Duration (min)</strong>, or switch on
        <strong>Until stopped</strong>.
      </li>
      <li>
        Leave <strong>Record (points)</strong> and <strong>Averages</strong> at their defaults at first. Read
        the line at the foot of the panel. It says how many readings the run takes.
      </li>
      <li>Start with the DUT cold if you want to see it warm up.</li>
      <li>Press <strong>Run</strong> in the bar above the chart. Switch the DUT on.</li>
      <li>
        Watch the chips above the chart. Press <strong>Stop</strong> if you want to end the run early. Every
        reading taken stays on screen.
      </li>
      <li>Press <strong>Save monitor result</strong> to keep the run.</li>
    </ol>

    <h2>How it measures</h2>
    <ManualDiagram
      :chart="runFlow"
      label="Flowchart of one run: play the tone and hold the input range, wait for the next tick, capture and average, check the capture, retake once if it was bad, then store the reading or store it with a ring, and repeat until time is up or Stop is pressed."
      caption="What happens during a run."
    />
    <ul>
      <li>
        <strong>The stimulus never changes.</strong> The tone is set once and stays on between readings. So
        the DUT warms up under signal, and what moves on the chart is the DUT. With
        <strong>Generator off</strong> nothing is played. Each reading is then the input's band RMS and its
        noise density. That shows hum and noise settling, as heaters and supplies do.
      </li>
      <li>
        <strong>The input range is found once and held.</strong> The noise floor moves with the range. A
        range that hunted would draw steps in the noise and SNR curves that the DUT did not make.
        <ul>
          <li>Only the clip backstop can step the range <em>up</em>. It does so if the DUT gets much louder.</li>
          <li>That reading is taken again on the new range.</li>
          <li>The step is drawn as a dotted line across the chart, labelled with the new range.</li>
          <li>The step is counted in the amber line above the chart.</li>
          <li>The noise figures after the step are on the wider range, and read higher for it.</li>
        </ul>
      </li>
      <li>
        <strong>A reading that broke is taken again, once.</strong> A reading breaks if audio was lost while
        it was captured, or if the range stepped inside it. If the retake breaks too, the run keeps the
        reading and draws a ring round it. One doubtful reading in a long run is a fact worth seeing. It is
        not a reason to leave a hole.
      </li>
      <li>
        <strong>Readings are on a clock.</strong> The interval runs from the start of one reading to the
        start of the next. So a run is a time series with even spacing. Each reading is stamped with the time
        it started.
        <ul>
          <li>A reading that runs longer than the interval makes the next one start on the following tick.</li>
          <li>
            A reading that takes longer than the interval <em>by its settings</em> is refused before the run
            starts. A long record with many averages does this. The panel says how long each reading takes.
          </li>
        </ul>
      </li>
      <li>
        <strong>The PC is kept awake on Windows.</strong> While a run is going, Windows is asked not to sleep.
        A sleeping PC would give you a two-hour log that silently stopped at twenty minutes. The screen may
        still turn off. Only the system is held.
      </li>
      <li>
        <strong>On Linux and macOS nothing holds the PC awake.</strong> Switch off sleep yourself before a
        long run.
      </li>
      <li>
        <strong>It survives a reload.</strong> The run lives in the analyzer, not in the page. Closing the
        browser tab does not stop it. Reopening the screen picks up every reading.
      </li>
      <li>
        <strong>It reads both inputs.</strong> Every reading holds the figures of the left input and of the
        right input. Without a DUT on the right input, the right input is a handy control.
      </li>
      <li>
        <strong>A run ends itself at 50 000 readings.</strong> That is 69 hours at the default interval.
        A note in the amber line says so.
      </li>
    </ul>

    <h2>The screen</h2>
    <ul>
      <li>
        The <strong>icon rail</strong> (the strip of icons at the left edge of the chart) holds the
        settings. <strong>Monitor</strong> is under Setup. <strong>Figures</strong>, <strong>Range</strong>
        and <strong>Display</strong> are under View. Each panel opens over the chart. It closes with
        <strong>Esc</strong> or a click elsewhere. You can also pin it beside the chart.
      </li>
      <li>
        The <strong>measurement bar</strong> above the chart holds <strong>Run</strong>,
        <strong>Stop</strong>, <strong>Save monitor result</strong> and <strong>Clear</strong>.
      </li>
      <li>
        The <strong>chart card</strong> has three rows above the plot: the status strip, the toolbar and the
        legend row. See below.
      </li>
      <li>
        The <strong>results drawer</strong> is under the chart. Its tabs are <strong>Measurements</strong>,
        <strong>Annotations</strong>, <strong>Notes</strong> and <strong>History</strong>.
      </li>
      <li>
        An <strong>amber line</strong> above the chart shows the run's warnings. A <strong>red line</strong>
        shows an error, such as a run that failed.
      </li>
    </ul>

    <h3>The buttons</h3>
    <table class="manual-wrap">
      <tbody>
        <tr>
          <td>Run</td>
          <td>Holds the stimulus on and takes a reading every interval, for as long as the run is set to last.</td>
        </tr>
        <tr>
          <td>Stop</td>
          <td>Stops the run and silences the generator. Every reading taken stays on screen to be saved.</td>
        </tr>
        <tr>
          <td>Save monitor result</td>
          <td>
            Saves the run on screen as a new result: every reading, both inputs, and the range each was
            taken on. It is disabled while a run goes and when nothing is on screen.
          </td>
        </tr>
        <tr>
          <td>Clear</td>
          <td>
            Clears the readings on screen. Stop the run first. It does not delete anything saved to History,
            and it leaves the settings alone.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>The three rows above the chart</h3>
    <table class="manual-wrap">
      <tbody>
        <tr>
          <td>Status strip</td>
          <td>
            <ul>
              <li>The state: <strong>Setting up · input range</strong>, <strong>Monitoring</strong>, <strong>Finished</strong>, <strong>Cancelled</strong>, <strong>Failed</strong> or <strong>Idle</strong>.</li>
              <li>While it monitors, it says how many readings it has and how far it is. An example is "14 readings, 1:05 of 2:30".</li>
              <li>A bar shows how far the run is. A run set to <strong>Until stopped</strong> has a pulsing bar instead.</li>
              <li>
                At the right is the run-settings string. It names the tone, the level, the interval, the duration and
                the held input range. An example is "1000 Hz · −20.0 dBV · every 5 s · for 2:30 · range 0 dBV".
              </li>
              <li>A run that you stop after it has taken readings shows <strong>Finished</strong>. A run stopped before the first reading shows <strong>Cancelled</strong>.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Toolbar</td>
          <td>
            <ul>
              <li>The chips: the figure now, its start, its drift, its extremes and its settle time.</li>
              <li>The <strong>Figure on the chart</strong> dropdown, which sets the figure on the left axis.</li>
              <li><strong>Autofit</strong>, the zoom buttons, <strong>View</strong> and full screen.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Legend row</td>
          <td>
            <ul>
              <li><strong>L</strong> (blue) and <strong>R</strong> (orange) switch the inputs on and off.</li>
              <li>A chip names the figure on the left axis (solid line). Another names the figure on the right axis (dashed line), if there is one.</li>
              <li>Click the small sample at the start of a chip to change that line for this measurement only. The right-axis figure and a stored run keep their input's colour and change their style only. The bench's own are set in <button type="button" class="manual-link" @click="showPage('settings')">Configuration ▸ Chart lines</button>.</li>
              <li>A chip for each stored run, in its own dash. Click it to hide or show the run.</li>
              <li>At the right is a reminder. A ring is a reading that broke twice. A dotted line is a range step. A drag zooms.</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <p>These rows are shortcuts to the same settings as the panels. The two always agree.</p>

    <h2>Settings</h2>
    <h3>Monitor</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Stimulus</td>
          <td>
            <ul>
              <li><strong>Tone</strong>: one tone held on for the whole run. The DUT warms up under signal, and every figure is read.</li>
              <li><strong>Generator off</strong>: nothing is played. The run reads the input's band RMS and noise density, for hum and noise settling.</li>
              <li>The tone controls below vanish when the generator is off.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Tone (Hz)</td>
          <td>
            <p>The tone played for the whole run. The default is 1000 Hz.</p>
            <ul>
              <li>It must lie between 20 Hz and 20 kHz.</li>
              <li>The analyzer snaps it to the nearest bin. The Frequency figure shows the frequency that plays.</li>
              <li>A very low tone with a short record is refused. The message tells you to use a longer record or a higher tone.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Level and Unit</td>
          <td>
            <p>The generator level, in dBV, V or mV. The default is −20 dBV. The level is held for the whole run.</p>
            <ul>
              <li>It must be at least −80 dBV.</li>
              <li>It must not be above what this bench's generator can play. The message names that ceiling.</li>
              <li>There is no level mode. The run holds the stimulus constant, so that what moves is the DUT.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Play on left / Play on right</td>
          <td>Which outputs carry the tone. Play it on at least one.</td>
        </tr>
        <tr>
          <td>Interval (s)</td>
          <td>
            <p>The time from one reading to the next. It runs from 1 s to 10 minutes. The default is 5 s.</p>
            <ul>
              <li>It must be at least as long as one reading takes.</li>
              <li>A reading takes <em>Averages</em> × <em>Record</em> ÷ 48 000 seconds.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Duration (min)</td>
          <td>
            <p>How long the run lasts. It can be up to 24 hours (1440 minutes). The default is 30 minutes.</p>
            <ul>
              <li>It must hold at least one interval.</li>
              <li>Stop always ends a run sooner and keeps what was read.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Until stopped</td>
          <td>No duration. The run goes on until you press Stop, or until it holds 50 000 readings. The Duration box is then disabled.</td>
        </tr>
        <tr>
          <td>Record (points)</td>
          <td>
            <p>Each reading's FFT length: 8192, 16384, 32768 or 65536 points. The default is 32768.</p>
            <ul>
              <li>Longer gives a finer bin and a lower noise floor.</li>
              <li>Longer also makes a reading take longer.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Averages</td>
          <td>
            <p>The records averaged into each reading, from 1 to 64. The default is 4.</p>
            <ul>
              <li>More averages give a steadier curve.</li>
              <li>More averages also take more capture time.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Footer line</td>
          <td>
            It reads, for example, "Analysis: 48 kHz · 361 readings over 30:00 — a reading every 5 s, each
            2.7 s of audio". The analysis always runs at 48 kHz. Every figure a monitor reads is inside the
            audio band.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      While a run goes, every control in the Monitor panel is locked. A reason in red appears under the
      controls if the settings are refused, and Run is then disabled.
    </p>

    <h3>Figures, Range and Display</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Item and control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Figures · Left axis</td>
          <td>The figure the chart draws on its left axis. The same choice is in the toolbar's <strong>Figure on the chart</strong> dropdown.</td>
        </tr>
        <tr>
          <td>Figures · Right axis</td>
          <td>
            An optional second figure on the right axis, drawn dashed. <strong>None</strong> turns it off.
            Only the run being measured draws it. Stored runs draw the left-axis figure only.
          </td>
        </tr>
        <tr>
          <td>Figures · Left input / Right input</td>
          <td>Which inputs the chart draws. Both are read in every run.</td>
        </tr>
        <tr>
          <td>Figures · Settled within ± (unit) · figure</td>
          <td>
            The settle tolerance of each figure. A change re-reads the run on screen. Nothing is measured
            again. See <em>Settled</em> below.
          </td>
        </tr>
        <tr>
          <td>Range · Fit always</td>
          <td>Fits the value axis to the curves on every reading. Off, the axis holds Top and Bottom.</td>
        </tr>
        <tr>
          <td>Range · Top, Bottom</td>
          <td>
            The held value axis. The panel is titled after the figure, for example "Level range (dBV)". The
            boxes are disabled while Fit always is on. Top must stay above Bottom.
          </td>
        </tr>
        <tr>
          <td>Display · Reading markers</td>
          <td>A marker on every reading, as well as the line between them. It is on by default.</td>
        </tr>
        <tr>
          <td>Display · Thick lines</td>
          <td>Draws the lines thicker. It is on by default. <strong>View</strong> on the card has the same two switches.</td>
        </tr>
        <tr>
          <td>Autofit (toolbar)</td>
          <td>Fits the value axis to the curves, and keeps fitting it as readings arrive. It switches <strong>Fit always</strong> on.</td>
        </tr>
      </tbody>
    </table>
    <p>
      With the generator off, only two figures exist: <strong>Level</strong> and
      <strong>Noise density</strong>. The panel offers only those two for a run with no tone. It follows the
      readings on screen, so a tone run still on screen keeps the full list. Press <strong>Clear</strong> to
      reset it.
    </p>

    <h2>Reading the chart</h2>
    <h3>The figures you can plot</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Figure</th><th>Unit</th><th>What it shows</th><th>Default tolerance</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Level</td><td>dBV</td>
          <td>The tone's level. With the generator off, the RMS of the band. A gain that drifts as the DUT warms up.</td>
          <td>0.05 dB</td>
        </tr>
        <tr>
          <td>Frequency</td><td>Hz</td>
          <td>The tone's measured frequency. It shows the analyzer's clock against the generator's, or a DUT that resamples.</td>
          <td>0.05 Hz</td>
        </tr>
        <tr><td>THD</td><td>%</td><td>Total harmonic distortion of the tone.</td><td>0.01 %</td></tr>
        <tr><td>THD+N</td><td>%</td><td>Total harmonic distortion plus noise over the measurement band.</td><td>0.01 %</td></tr>
        <tr><td>SNR</td><td>dB</td><td>The tone against everything else in the band but its harmonics.</td><td>1 dB</td></tr>
        <tr><td>H2</td><td>dBc</td><td>The second harmonic against the tone. The bias of a valve stage settling shows here first.</td><td>1 dB</td></tr>
        <tr><td>H3</td><td>dBc</td><td>The third harmonic against the tone.</td><td>1 dB</td></tr>
        <tr>
          <td>Noise density</td><td>dBV/√Hz</td>
          <td>The noise density over the measurement band. It shows hum and noise settling as heaters and supplies do.</td>
          <td>1 dB</td>
        </tr>
      </tbody>
    </table>
    <p>
      A drift and a tolerance are <em>differences</em>, so they carry the unit of a difference. Two dBV
      levels subtracted give a ratio, so a drift in level is in dB. THD and THD+N differences stay in
      percent. That is why each figure has its own tolerance. One number cannot mean the same thing in
      decibels and in percent.
    </p>

    <h3>The chips</h3>
    <p>
      The chips above the chart read the left-axis figure. They read it on the first input drawn. That is the left
      input if it is drawn and has the figure, otherwise the right.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Chip</th><th>What it says</th></tr>
      </thead>
      <tbody>
        <tr><td>"Figure" now</td><td>The newest reading.</td></tr>
        <tr><td>Start</td><td>The first reading.</td></tr>
        <tr><td>Drift</td><td>The newest less the first: how far the figure has moved since Run. It carries the unit of a difference.</td></tr>
        <tr><td>Min / max</td><td>The lowest and highest readings of the run.</td></tr>
        <tr>
          <td>Settled ±</td>
          <td>
            The time the figure took to come within the tolerance of the newest reading for good. It counts only once the figure has stayed in that band for five readings. It must also have stayed
            there at least as long as it took to get there. It reads <em>not yet</em> until then.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Settled, and why it has to hold</h3>
    <p>
      <strong>Why it has to hold as long as it took.</strong> Suppose you compare each reading with the
      newest reading alone. Any drift slower than the tolerance per interval then looks settled. A warm-up
      read every 3 s may move only 0.04 dB a reading at first. That is under a 0.05 dB tolerance. It would
      read <em>settled 9 s</em> twelve seconds into a run that is plainly still climbing.
    </p>
    <p>
      So the app quotes a settle time only once the run has shown it. A three-minute settle needs about six
      minutes of run before it appears.
    </p>
    <p>
      Each figure has its own tolerance in <strong>Figures</strong>: 0.05 dB for the level, 0.01 % for THD,
      1 dB for the SNR and the harmonics. Changing a tolerance re-reads the run on screen. Nothing is
      measured again.
    </p>
    <p>
      A figure that sits at the analyzer's floor wobbles by several dB. It may read <em>not yet</em>. It may
      also settle by luck. Do not trust the settle time of such a figure. The H2 of a clean input is an
      example.
    </p>

    <h3>The Measurements tab</h3>
    <p>
      The <strong>Measurements</strong> tab in the drawer answers the question first: has it settled? Then it lists every
      figure on every input. A figure that the run does not hold has no row.
    </p>
    <ul>
      <li>
        <strong>The settled line.</strong> One box per input, for example <em>L 3 / 8 settled · still moving: Level, THD, THD+N,
        H2, H3</em>. It is amber while any figure is still moving and green when all are settled.
      </li>
      <li>
        At its right: <strong>Readings</strong> and the time they cover, <strong>Range steps</strong> and <strong>Retaken</strong> for a live
        run, and the number that are suspect. <strong>Both / L / R</strong> hides one input. <strong>Tolerances…</strong> opens the
        Figures item, where each tolerance is set.
      </li>
      <li>
        A row with a figure still settling has a faint amber tint. Its drift and rate are amber too. A drift that rounds to
        nothing is a grey <strong>0</strong>, never −0.000.
      </li>
    </ul>
    <table class="manual-wrap">
      <thead>
        <tr><th>Column</th><th>What it says</th></tr>
      </thead>
      <tbody>
        <tr><td>Figure</td><td>The figure's name, once for its L and R rows. Hover for its description.</td></tr>
        <tr><td>L, R badge</td><td>The input: <strong>L</strong> (blue) for left, <strong>R</strong> (orange) for right.</td></tr>
        <tr><td>Now</td><td>The newest reading.</td></tr>
        <tr>
          <td>Readings</td>
          <td>
            A small line of the run's readings of this figure. Its scale is never finer than twice the tolerance. A figure that
            has settled therefore draws flat, and a real climb draws as one.
          </td>
        </tr>
        <tr><td>Start</td><td>The first reading.</td></tr>
        <tr><td>Drift</td><td>The newest less the first, with an arrow, in the unit of a difference.</td></tr>
        <tr>
          <td>Rate</td>
          <td>
            The drift rate over the last five minutes of the run, as a least-squares slope. It is the figure
            to quote for an amplifier that is warm but still creeping.
          </td>
        </tr>
        <tr><td>Min … max</td><td>The extremes of the run. A dash when they are the same.</td></tr>
        <tr>
          <td>Settled</td>
          <td>
            A green <strong>settled</strong> or an amber <strong>settling</strong> chip, with the tolerance beside it. The chart's chip
            gives the time, for example "30 s", and <em>not yet</em> until the run has shown it.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The table reads the live run. When nothing is live, it reads the first stored run that you ticked in
      History.
    </p>

    <h3>The chart itself</h3>
    <ul>
      <li>
        <strong>The time axis</strong> reads in seconds, then minutes, then hours as the run grows. It
        changes to minutes at 3 minutes and to hours at 3 hours. It is never narrower than one interval.
      </li>
      <li>
        <strong>The value axis</strong> fits itself unless you set it with the <strong>Range</strong> item.
        The fitted window has a tenth of spare room at each end. It is never smaller than about what a
        reader calls no change: The spans are 0.1 dB for the level and 0.1 Hz for the frequency. They are 0.01 % for THD and THD+N,
        and 2 dB for the SNR, the harmonics and the noise.
      </li>
      <li>
        <strong>Two axes.</strong> The left axis holds the chosen figure. The right axis holds the optional
        second figure, drawn dashed.
      </li>
      <li>
        <strong>A ring</strong> marks a reading that broke twice. <strong>A dotted line</strong> marks a
        range step. It is labelled with the new range, for example "range 6 dBV".
      </li>
      <li>
        <strong>Reading markers</strong> put a dot on every reading. They are drawn on the live run only.
      </li>
      <li>
        <strong>Drag to zoom</strong> on a stretch. The zoom buttons go back one zoom, or back to the whole
        run. A double-click resets the zoom too.
      </li>
      <li>
        <strong>There is no value readout under the pointer.</strong> Read the figures from the chips and
        from the Measurements tab.
      </li>
      <li>
        <strong>Annotations</strong> work as on the other charts. The tab is
        <strong>Annotations</strong>. A note on the time axis keeps its time in seconds.
      </li>
    </ul>

    <h3>Stored runs and History</h3>
    <ul>
      <li>
        <strong>History</strong> has one row per stored run. The eye on a row draws that run on the chart.
      </li>
      <li>
        A stored run is drawn in its own dash, on the left-axis figure, from its own start. So two warm-ups
        overlay directly. An example is a cold start and a start after a short break.
      </li>
      <li>While a live run is on screen, a stored run is drawn a little fainter. It has no reading markers.</li>
      <li>A chip for each stored run in the legend row hides or shows it.</li>
      <li>
        The right axis is drawn for the live run only. Stored runs draw the left-axis figure only, as more
        curves than that cannot be told apart.
      </li>
    </ul>

    <h2>Example measurements</h2>
    <p>
      These examples use the simulator. You can repeat every one of them. Without hardware, pick
      <button type="button" class="manual-link" @click="showPage('sim-warming-amplifier')">Warming amplifier (τ 60 s)</button>
      in the status bar's DUT list. It is under <em>Over time — for the monitor</em>. It warms up from the moment
      Run is pressed, so a short run shows a known settle time.
    </p>

    <h3>Example 1: a warm-up, 2½ minutes long</h3>
    <p>Start the simulator in its default state. Then make these settings.</p>
    <table class="manual-wrap">
      <thead><tr><th>Control</th><th>Setting</th></tr></thead>
      <tbody>
        <tr><td>DUT (status bar)</td><td>Warming amplifier (τ 60 s)</td></tr>
        <tr><td>Stimulus, Tone (Hz), Level</td><td>Tone, 1000 Hz, −20 dBV (the defaults)</td></tr>
        <tr><td>Play on left, Play on right</td><td>Both on (the defaults)</td></tr>
        <tr><td>Interval (s)</td><td>5 (the default)</td></tr>
        <tr><td>Duration (min)</td><td>2.5 (the default is 30)</td></tr>
        <tr><td>Record (points), Averages</td><td>32768, 4 (the defaults)</td></tr>
      </tbody>
    </table>
    <p>
      The footer line then reads "31 readings over 2:30". The run takes 31 readings at 5 s apart. That
      is 150 s, and it takes a little over 2½ minutes with the set-up.
    </p>
    <ManualShot
      shot="monitor-settings"
      :width="1354"
      :height="718"
      alt="The Monitor panel open over the empty chart, with Tone, 1000 Hz, level −20 dBV, interval 5 s, duration 2.5 minutes, record 32768 points and 4 averages."
      caption="The Monitor panel with the settings of example 1."
    />

    <h4>While it runs</h4>
    <ManualShot
      shot="monitor-midrun"
      :width="1240"
      :height="630"
      alt="The chart card at 1:05 of a 2:30 run. The level of the left input, in blue, rises from −20.934 dBV to −20.317 dBV. The right input, in orange, is flat at −20.000 dBV. The Settled chip reads not yet."
      caption="Example 1 at 1:05: 14 readings."
    />
    <ul>
      <li>
        The status strip reads <strong>Monitoring</strong>, "14 readings, 1:05 of 2:30". The bar is about
        half full.
      </li>
      <li>
        The blue left input starts at −20.934 dBV. The DUT starts 1 dB low and closes on its final gain. The
        first reading comes about 4 s after the warm-up began. The analyzer finds the input range first.
      </li>
      <li>
        <strong>Drift</strong> is +0.617 dB so far. The orange right input is a straight wire, so it stays at
        −20.000 dBV. It is your control: nothing in the analyzer moves.
      </li>
      <li>
        <strong>Settled ±0.05</strong> reads <em>not yet</em>. This is right: the level is still climbing.
      </li>
    </ul>

    <h4>The finished run</h4>
    <ManualShot
      shot="monitor-warmup-tol005"
      :width="1240"
      :height="630"
      alt="The finished run. The blue level curve rises from −20.934 dBV and flattens near −20.08 dBV after 150 seconds. The Settled chip reads not yet."
      caption="Example 1 at the end: 31 readings over 2:30, with the default tolerance of 0.05 dB."
    />
    <ul>
      <li>
        The level rose from −20.934 dBV to −20.076 dBV. The <strong>Drift</strong> is +0.858 dB. This
        matches the simulator's law. The gain starts 1 dB low. It closes on its final value with a time
        constant of 60 s.
      </li>
      <li>
        <strong>Settled ±0.05</strong> still reads <em>not yet</em>. The level needs about 120 s to come
        within 0.05 dB of its end. The run must then hold there as long again. That needs a run of about
        240 s. This one is 150 s.
      </li>
    </ul>

    <h4>Reading it with another tolerance</h4>
    <p>
      Open <strong>Figures</strong> and type 0.5 in <strong>Settled within ± (dB) · Level</strong>. Press
      Tab. Nothing is measured again. The chip reads the same run with the new tolerance.
    </p>
    <ManualShot
      shot="monitor-figures-tol"
      :width="1354"
      :height="718"
      alt="The Figures panel open. The left axis is Level, the right axis is None, and both inputs are on. The Level tolerance box holds 0.5 and the others hold their defaults."
      caption="The Figures panel with a level tolerance of 0.5 dB."
    />
    <ManualShot
      shot="monitor-warmup-tol05"
      :width="1240"
      :height="630"
      alt="The same run with the tolerance at 0.5 dB. The Settled chip reads 30 seconds, in green."
      caption="The same readings with a tolerance of 0.5 dB."
    />
    <ul>
      <li>With ±0.5 dB the chip reads <strong>30 s</strong>, in green. The level was within 0.5 dB of its end after 30 s, and stayed there.</li>
      <li>
        ±0.2 dB sits on the edge of the rule. The level was within 0.2 dB from 75 s. The run must then last
        twice that, 150 s. This run is exactly 150 s, so a few milliseconds decide, and the chip can read
        either way.
      </li>
      <li>With the default ±0.05 dB you need a run of about 4 minutes. A six-minute run shows the settle time clearly.</li>
    </ul>

    <h4>THD against time</h4>
    <p>
      Choose <strong>THD</strong> in the <strong>Figure on the chart</strong> dropdown.
    </p>
    <ManualShot
      shot="monitor-thd"
      :width="1240"
      :height="630"
      alt="THD against time. The blue left-input curve falls from 1.88 percent to 0.34 percent over 150 seconds. The orange right input is flat at nearly zero."
      caption="Example 1, THD against time."
    />
    <ul>
      <li>THD of the left input falls from 1.8813 % to 0.3376 %. The <strong>Drift</strong> chip reads −1.5437 %.</li>
      <li>The simulated stage has only a second harmonic. So THD follows H2: −34.51 dBc at the start and −49.43 dBc at the end.</li>
      <li>The right input reads about 0.0001 % throughout. It is the control.</li>
      <li>The <strong>Settled ±0.01</strong> chip reads <em>not yet</em>. THD has not settled to within 0.01 %.</li>
    </ul>

    <h3>Example 2: the Measurements tab</h3>
    <p>
      This is a 1-minute run with the same settings except <strong>Duration (min)</strong> set to 1. Open the
      <strong>Measurements</strong> tab in the drawer.
    </p>
    <ManualShot
      shot="monitor-measurements-tab"
      :width="1292"
      :height="824"
      alt="The Measurements tab. Two boxes read L 3 of 8 settled and R 6 of 8 settled. Below is a table with an L and an R row for each figure: level, frequency, THD, THD+N, SNR, H2, H3 and noise density, each with its value now, a small line of the readings, start, drift, rate, extremes and a settled or settling chip."
      caption="The Measurements tab after a 1-minute run."
    />
    <p>The top line reads "Readings 13 over 1:00 · Range steps 0 · Retaken 0". Read the rows like this.</p>
    <ul>
      <li>
        <strong>The two boxes.</strong> The left input has 3 of 8 figures settled and names the ones still moving: Level, THD,
        THD+N, H2 and H3. The right input has 6 of 8, with H2 and H3 still moving.
      </li>
      <li>
        <strong>Level, L</strong> went from −20.934 dBV to −20.345 dBV. The drift is ↑0.589 dB. The rate over
        the last five minutes is ↑0.586 dB per minute. The run is shorter than five minutes, so the rate
        covers the whole run. It is still climbing, so the chip reads <strong>settling</strong>. The line climbs.
      </li>
      <li>
        <strong>Level, R</strong> is the control. It stays at −20.000 dBV with no drift: a grey <strong>0</strong>. A steady figure
        has settled, and its line is flat. The min … max column has nothing to say, so it reads the same figure twice.
      </li>
      <li><strong>THD, L</strong> fell from 1.8813 % to 0.8204 %. The drift is ↓1.0609 %.</li>
      <li><strong>H2, L</strong> fell from −34.51 dBc to −41.72 dBc. That is ↓7.21 dB, and the rate is 7.25 dB per minute.</li>
      <li>
        <strong>Noise density</strong> hardly moved: −146.59 dBV/√Hz to −146.62 dBV/√Hz. It is settled. The analyzer's own
        noise does not warm up.
      </li>
      <li>
        <strong>H2, R</strong> and <strong>H3</strong> sit at the analyzer's floor, near −134 dBc. They
        wobble by several dB from reading to reading, and their lines show it. Do not trust a settle time on a figure
        at the floor.
      </li>
    </ul>

    <h3>Example 3: the generator off</h3>
    <p>
      This example shows a run with no tone. It watches the noise of an input. Make these settings. The tone controls vanish when you choose Generator off.
    </p>
    <table class="manual-wrap">
      <thead><tr><th>Control</th><th>Setting</th></tr></thead>
      <tbody>
        <tr><td>DUT (status bar)</td><td>Straight wire</td></tr>
        <tr><td>Stimulus</td><td>Generator off</td></tr>
        <tr><td>Interval (s), Duration (min)</td><td>5, 0.5</td></tr>
        <tr><td>Right axis (Figures)</td><td>Noise density</td></tr>
      </tbody>
    </table>
    <ManualShot
      shot="monitor-generator-off"
      :width="1240"
      :height="630"
      alt="Level and noise density against time for 30 seconds with the generator off. The level, on the left axis, wobbles between −103.56 and −103.46 dBV. The noise density, dashed on the right axis, is flat near −146.7 dBV per root hertz."
      caption="A run with the generator off: 7 readings over 30 s."
    />
    <ul>
      <li>
        <strong>Level</strong> is now the RMS of the whole measurement band. It reads −103.457 dBV at the
        end, and its readings lie between −103.556 dBV and −103.457 dBV.
      </li>
      <li>
        The two inputs read alike, so the orange line hides the blue one. The right axis holds the
        <strong>Noise density</strong>: −146.74 dBV/√Hz to −146.63 dBV/√Hz.
      </li>
      <li>
        The level looks jagged, but the left axis spans only 0.1 dB. That is the smallest window the
        chart fits. The noise density axis spans at least 2 dB, so it looks flat.
      </li>
      <li>
        The <strong>Level</strong> chip reads <em>not yet</em>. The level wobbles by about 0.1 dB, which is
        more than its 0.05 dB tolerance. The noise density settles at 0 s with its 1 dB tolerance.
      </li>
      <li>
        A real DUT that hums or hisses while its heaters warm would show a drift here. These are the
        analyzer's own noise on a straight wire, so there is none.
      </li>
    </ul>

    <h3>Example 4: a second figure on the right axis</h3>
    <p>
      Use the 1-minute run of example 2. Open <strong>Figures</strong>. Set <strong>Right axis</strong> to
      H2, and switch <strong>Right input</strong> off.
    </p>
    <ManualShot
      shot="monitor-rightaxis-rebuilt"
      :width="1240"
      :height="630"
      alt="Level on the left axis rises from −20.934 to −20.345 dBV. H2, dashed on the right axis, falls from −34.5 to −41.7 dBc. Only the left input is drawn."
      caption="Level on the left axis and H2, dashed, on the right axis."
    />
    <ul>
      <li>The solid blue line is the level of the left input, read on the left axis. It rises as the gain warms up.</li>
      <li>The dashed blue line is the H2 of the same input, read on the right axis. It falls as the bias settles.</li>
      <li>The two curves cross on the picture. Read each line against its own axis.</li>
      <li>The legend chips say "Level · left axis" and "H2 · right axis".</li>
    </ul>
    <div class="manual-note">
      <p>
        <strong>The right axis can keep the scale it had when the chart was last built.</strong> While a run
        goes, the dashed line may then leave the plot. Switch an input off and on again in Figures. The
        chart is rebuilt and the right axis fits the readings.
      </p>
    </div>

    <h3>Example 5: two warm-ups on one chart</h3>
    <p>
      Pick the Warming amplifier again. Every Run restarts its warm-up from cold. So you can compare two
      drive levels on the same DUT.
    </p>
    <ol>
      <li>
        Set <strong>Duration (min)</strong> to 0.75 and leave the rest at the defaults. That is 45 s and 10
        readings. The tone is 1000 Hz at −20 dBV.
      </li>
      <li>Press <strong>Run</strong>. When it has finished, press <strong>Save monitor result</strong>. Name it <em>Drive −20 dBV</em>.</li>
      <li>Set <strong>Level</strong> to −10 and press <strong>Run</strong> again. Wait for the end.</li>
      <li>Open the <strong>History</strong> tab and tick the eye on the stored run.</li>
      <li>Choose <strong>THD</strong> in the <strong>Figure on the chart</strong> dropdown. Switch <strong>Right input</strong> off in Figures.</li>
    </ol>
    <ManualShot
      shot="monitor-stored-overlay"
      :width="1240"
      :height="630"
      alt="THD against time for the left input. The live run at −10 dBV is a solid line falling from 5.9 percent to 3.2 percent. The stored run at −20 dBV is a dashed line falling from 1.9 percent to 1.0 percent. The legend row has a chip named Drive −20 dBV."
      caption="The live run at −10 dBV, solid, over the stored run at −20 dBV, dashed."
    />
    <ul>
      <li>
        The <strong>solid</strong> line is the live run at −10 dBV. Its THD falls from 5.9491 % to 3.1523 %.
        The chips read this run: <strong>Drift</strong> is −2.7968 %.
      </li>
      <li>
        The <strong>dashed</strong> line is the stored run at −20 dBV. Its THD falls from 1.881 % to 0.997 %.
        The legend chip <strong>Drive −20 dBV</strong> carries the same dash.
      </li>
      <li>
        Both start cold at time zero, so the curves line up. The warm-up is the same. Only the size is
        different. The second harmonic of this stage rises one-for-one with the level. So 10 dB more drive
        gives about 3.16 times the THD.
      </li>
      <li>Click the chip to hide the stored run. Click it again to bring it back.</li>
    </ul>

    <h2>Saving, History and reports</h2>
    <ul>
      <li>
        <strong>Save monitor result</strong> saves the run on screen. Every reading is stored, for both
        inputs, with the range each was taken on. A run that you stopped is a finished run for saving.
      </li>
      <li>A saved result also keeps the settings and the held input range. It keeps the range steps, the retaken readings and the warning line too.</li>
      <li>The <strong>History</strong> tab lists saved runs. Tick the eye on a row to draw it on the chart.</li>
      <li>
        <strong>Report…</strong> in the measurement bar makes a report. It holds the chart, a Settings
        table, the Measurements table and the run's warnings. The report quotes the same figures against the
        same tolerances as the screen.
      </li>
      <li>
        Saving is refused while a run goes. Stop the run first. Saving is also refused if nothing is on
        screen.
      </li>
      <li>
        This screen has no <strong>Import sim…</strong> button. A simulation cannot be imported into a
        monitor run.
      </li>
    </ul>

    <h2>Trouble</h2>
    <ul>
      <li>
        <strong>"One reading takes … s to capture, longer than the … s interval."</strong> Lengthen the
        interval. Or take fewer averages, or a shorter record.
      </li>
      <li>
        <strong>The amber line says the input range stepped up.</strong> The DUT got much louder during the
        run. The noise figures after that reading read higher. Start the run again with the DUT at its final
        level if you need clean noise figures.
      </li>
      <li>
        <strong>A ring on a reading.</strong> That reading broke twice. Audio was lost or the range stepped
        inside it. Do not lean on its figures.
      </li>
      <li>
        <strong>You cannot switch to another measurement while the run goes.</strong> Stop the run first. A
        page reload during a run reopens the run's own measurement.
      </li>
      <li>
        <strong>The settle time reads not yet.</strong> The run has not yet shown it. Run longer, or widen the
        tolerance in Figures.
      </li>
    </ul>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run a monitor. The
      figures themselves come from the same analysis as the THD sweep and the FFT screen.
    </p>

    <ManualDiagram
      :chart="maths"
      label="From records to the readings of a run: each reading gives the figures of one input; each figure forms a series against time; from the series come the drift, the drift rate and the settle time."
      caption="How a run's figures are made."
    />

    <h3>1. One reading</h3>
    <p>
      A reading is <ManualMath tex="M" /> averaged records of <ManualMath tex="N" /> points each, taken at
      <ManualMath tex="f_s=48\,000" /> Hz with a Hann window. It is a fresh capture: the buffer is emptied
      and refilled before the reading, except for the very first one, which follows the settle of the
      generator that was just configured. The capture takes
    </p>
    <ManualMath display tex="T_r=\frac{M\,N}{f_s}\ \ [\mathrm{s}]" />
    <p>
      With <ManualMath tex="M=4" /> and <ManualMath tex="N=32\,768" /> this is
      <ManualMath tex="2.73" /> s. A run is refused if <ManualMath tex="T_r\gt\Delta" />, with
      <ManualMath tex="\Delta" /> the interval. The tone is snapped onto a bin, so it plays at
      <ManualMath tex="f=k\,f_s/N" />. In example 1 the bin is <ManualMath tex="k=683" />, and the
      frequency reads <ManualMath tex="1000.488" /> Hz.
    </p>
    <p>
      The figures are those of the THD sweep. Write <ManualMath tex="V_1" /> for the fundamental and
      <ManualMath tex="V_n" /> for harmonic <ManualMath tex="n" />, each found by the peak search, the
      power-summed skirt and the noise-floor subtraction explained on the
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>
      page.
    </p>
    <ManualMath display tex="L=20\log_{10}V_1\ [\mathrm{dBV}],\qquad H_n=20\log_{10}\frac{V_n}{V_1}\ [\mathrm{dBc}],\qquad \mathrm{THD}=100\,\frac{\sqrt{\sum_{n=2}^{H}V_n^{2}}}{V_1}\ [\%]" />
    <p>
      THD+N, SNR and the noise density are the FFT screen's own figures. With the generator off there is no
      tone. The <em>Level</em> figure is then the RMS of the measurement band, and only that figure and the
      noise density are read.
    </p>

    <h3>2. The clock</h3>
    <p>
      Reading <ManualMath tex="k" /> is due at <ManualMath tex="t_k=k\,\Delta" /> on the run's own stopwatch,
      which starts after the input range has been found. A duration <ManualMath tex="D" /> allows
    </p>
    <ManualMath display tex="n=\left\lfloor \frac{D}{\Delta}\right\rfloor+1" />
    <p>
      readings, and the last is due at <ManualMath tex="t=D" />. The timestamp stored with a reading is the
      moment its capture <em>started</em>. If a reading ends after the next tick is due, the run does not
      catch up with back-to-back readings. The next one waits for the next tick after now:
    </p>
    <ManualMath display tex="k_{\mathrm{next}}=\max\!\Big(k+1,\ \Big\lceil \frac{t_{\mathrm{now}}}{\Delta}\Big\rceil\Big)" />
    <p>
      The run keeps at most 50 000 readings, which is <ManualMath tex="50\,000\times 5\ \mathrm{s}\approx 69" />
      hours at the default interval.
    </p>

    <h3>3. Drift and its rate</h3>
    <p>
      For one figure of one input, let the readings be <ManualMath tex="(t_i,\,v_i)" />, with
      <ManualMath tex="i=0,\dots,n-1" />. The drift is the newest less the first. Because it is a difference
      of two readings, it is in the unit of a difference: dB for the level, the SNR, the harmonics and the
      noise density.
    </p>
    <ManualMath display tex="\mathrm{drift}=v_{n-1}-v_0,\qquad \mathrm{drift}_L=20\log_{10}\frac{V_{1,\,n-1}}{V_{1,\,0}}\ \ [\mathrm{dB}]" />
    <p>
      The rate is the least-squares slope over the readings of the last 300 seconds of the run, in units per
      minute. It is absent with fewer than two readings in that window.
    </p>
    <ManualMath display tex="m=60\;\frac{\sum_i (t_i-\bar t)(v_i-\bar v)}{\sum_i (t_i-\bar t)^{2}}\qquad\text{over } t_i\ge t_{n-1}-300\ \mathrm{s}" />

    <h3>4. The settle time</h3>
    <p>
      Let <ManualMath tex="\varepsilon" /> be the tolerance. Walk back from the newest reading, and let
      <ManualMath tex="f" /> be the first reading after which every reading is within
      <ManualMath tex="\varepsilon" /> of the newest:
    </p>
    <ManualMath display tex="f=\min\{\,j:\ |v_i-v_{n-1}|\le\varepsilon\ \text{ for every } i\ge j\,\}" />
    <p>
      The time it took is <ManualMath tex="t_f-t_0" />. The time the figure has held is
      <ManualMath tex="t_{n-1}-t_f" />. The settle time is reported only when the hold is at least as long as
      the time it took, and the held stretch has at least five readings:
    </p>
    <ManualMath display tex="S=\begin{cases}t_f-t_0 &amp; \text{if } n-f\ge 5\ \text{ and }\ t_{n-1}-t_f\ \ge\ t_f-t_0\\[2pt] \text{not yet} &amp; \text{otherwise}\end{cases}" />
    <p>
      Both rules are the app's own. Without the hold, a slow drift would pass for settled. With the five
      readings, a short flat stretch at the end would too.
    </p>
    <p>
      <strong>What this means for an exponential approach.</strong> The simulator's warming amplifier follows
      <ManualMath tex="g(t)=G\,e^{-t/\tau}" />, with <ManualMath tex="G=-1" /> dB and
      <ManualMath tex="\tau=60" /> s, relative to its final gain. Measure time <ManualMath tex="t" /> from the
      start of the warm-up. A reading <ManualMath tex="t_j" /> is within <ManualMath tex="\varepsilon" /> of
      the newest at <ManualMath tex="t_n" /> when
    </p>
    <ManualMath display tex="|G|\left(e^{-t_j/\tau}-e^{-t_n/\tau}\right)\le\varepsilon\ \Longleftrightarrow\ t_j\ \ge\ t_f=\tau\,\ln\frac{1}{\varepsilon/|G|+e^{-t_n/\tau}}" />
    <p>
      The hold rule needs <ManualMath tex="t_n-t_f\ge t_f-t_0" />. With <ManualMath tex="t_0" /> close to zero,
      that is <ManualMath tex="t_n\gtrsim 2\,t_f" />: the run must last about twice the settle time. For
      <ManualMath tex="\varepsilon=0.05" /> dB, and a long run, <ManualMath tex="t_f\to\tau\ln(|G|/\varepsilon)=60\ln 20=180" />
      s, so about six minutes of run.
    </p>
    <p>
      In example 1 the first reading is taken about 4.1 s after the warm-up began. At
      <ManualMath tex="t_n=154" /> s, <ManualMath tex="\varepsilon=0.5" /> dB gives
      <ManualMath tex="t_f=33" /> s from the start of the warm-up, which is 29 s after the first reading.
      The first reading on the 5 s clock that is in the band is the one at 30 s, as the chip says.
      With <ManualMath tex="\varepsilon=0.2" /> dB, <ManualMath tex="t_f=77" /> s, so the reading at 75 s is the
      first in the band. The hold must then equal 75 s, which is the whole run less that reading. The run is
      150 s long, so the rule sits on its edge.
    </p>

    <h3>5. The simulator's law, for checking</h3>
    <p>
      The warming amplifier's second harmonic also follows <ManualMath tex="\tau" />. At the −20 dBV
      reference level it is
    </p>
    <ManualMath display tex="p(t)=0.2\,\%+1.8\,\%\;e^{-t/\tau}\quad\Longrightarrow\quad H_2=20\log_{10}\frac{p(t)}{100}\ \mathrm{dBc}" />
    <p>
      At <ManualMath tex="t=4.1" /> s this is <ManualMath tex="1.88\,\%" /> and <ManualMath tex="-34.51" /> dBc.
      At <ManualMath tex="t=154" /> s it is <ManualMath tex="0.338\,\%" /> and <ManualMath tex="-49.4" /> dBc. These
      are the readings of example 1. THD equals <ManualMath tex="p" /> here, as the stage has no other
      harmonic.
    </p>

    <h3>6. The value axis</h3>
    <p>
      The fitted window is the extent of the curves, widened to a minimum span <ManualMath tex="s_{\min}" /> and
      padded with a tenth at each end. With extent <ManualMath tex="[a,b]" /> and
      <ManualMath tex="s=\max(b-a,\ s_{\min})" />, the window is
    </p>
    <ManualMath display tex="\left[\frac{a+b}{2}-0.6\,s,\ \ \frac{a+b}{2}+0.6\,s\right]" />
    <p>
      The minimum spans are 0.1 dB (level), 0.1 Hz (frequency), 0.01 % (THD, THD+N) and 2 dB (SNR, H2, H3,
      noise density). A steady level would otherwise fill the plot with its own noise.
    </p>
  </div>
</template>
