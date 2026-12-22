<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// One run, from pressing Run to the finished readings.
const runFlow = `flowchart TD
  A["Press Run"] --> B["Find the input range and hold it"]
  B --> C["Turn the tone on, or leave the generator off"]
  C --> D["Wait one record for the tone to settle"]
  D --> E["Follow the tone's frequency from block to block"]
  E --> F["Analyse the whole run so far, about twice a second"]
  F --> G{"Duration reached, or Stop?"}
  G -->|No| E
  G -->|Yes| H["Analyse once more: the readings you keep"]`

// What turns the sound into a speed signal.
const chainFlow = `flowchart TD
  A["Input stream at 48 kHz"] --> B["Mix the tone down to zero<br/>and keep 600 Hz either side"]
  B --> C["Keep every 16th sample: 3 kHz"]
  C --> D["Phase step between samples<br/>= frequency"]
  D --> E["Low-pass at 300 Hz<br/>and halve the rate: 1.5 kHz"]
  E --> F["Speed deviation, % of the mean"]`

// What the analysis does with that signal.
const analysisFlow = `flowchart TD
  A["Speed deviation"] --> B["Bridge any gaps<br/>and pad the two ends"]
  B --> C["One FFT of the whole record"]
  C --> D["Weighted: CCIR 409-2"]
  C --> E["Unweighted: 0.2 to 200 Hz"]
  C --> F["Drift: low-pass at 0.2 Hz"]
  D --> G["2σ, RMS, peak"]
  E --> H["Peak, RMS"]
  F --> I["Half the swing"]`
</script>

<template>
  <div>
    <h1>Wow &amp; flutter</h1>

    <p>
      This measurement tells you how steadily a turntable or a tape deck turns. A test record or test
      tape carries one steady tone. Every wobble in the playback speed comes back as a wobble in that
      tone's frequency. The measurement follows the tone's frequency from moment to moment. It then
      reads how far, and how fast, the frequency wanders.
    </p>
    <p>It reports three things:</p>
    <ul>
      <li>
        <strong>Wow:</strong> the slow variations, below about 6 Hz. An eccentric record or spindle causes wow. So does a capstan (the shaft that pulls the tape) that is out of round.
      </li>
      <li>
        <strong>Flutter:</strong> the fast variations, from 6 up to 200 Hz. A motor's cogging or an idler causes flutter. So does a pinch
        roller (the rubber wheel that presses the tape on the capstan).
      </li>
      <li>
        <strong>Speed error:</strong> how far the average speed is from where it should be.
      </li>
    </ul>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-wow-flutter')">
        a turntable or a tape deck
      </button>
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Test tone, carrier</td>
          <td>
            The steady tone on the record or tape. It is 3150 Hz in the IEC, DIN and AES standards.
            It is 3000 Hz in NAB and JIS. Engineers call it the <strong>carrier</strong>, because the
            speed wobble rides on it.
          </td>
        </tr>
        <tr>
          <td>Deviation</td>
          <td>
            How far the tone's frequency is from its own average, in percent of that average. This is
            the standards' definition.
          </td>
        </tr>
        <tr>
          <td>Weighting</td>
          <td>
            A filter that makes the reading follow the ear. The ear hears a speed wobble most at
            4 Hz. The weighted reading counts that rate fully and the others less.
          </td>
        </tr>
        <tr>
          <td>RMS</td>
          <td>Root mean square: the steady value that carries the same power as the wobble.</td>
        </tr>
        <tr>
          <td>2σ (two sigma)</td>
          <td>
            A statistic: twice the standard deviation. Here it is read as the level that the
            weighted deviation stays under for 95 % of the run.
          </td>
        </tr>
        <tr>
          <td>Dropout</td>
          <td>A place where the tone fades away, such as a bad spot on the tape or a scratch.</td>
        </tr>
        <tr>
          <td>Spectrum</td>
          <td>
            A chart that splits a signal into the rates it contains. Here the signal is the speed
            wobble. Each line is a rate at which the speed wanders.
          </td>
        </tr>
        <tr>
          <td>dBV</td>
          <td>A level in decibels against 1 volt rms.</td>
        </tr>
      </tbody>
    </table>

    <h2>Quick steps</h2>
    <ol>
      <li>
        <strong>Cable the deck or turntable to an input.</strong> See
        <button type="button" class="manual-link" @click="showPage('wiring-wow-flutter')">Wiring: wow &amp; flutter</button>.
      </li>
      <li>
        <strong>Open the Test tone panel</strong> (press <strong>Tone</strong> in the icon rail, or
        <strong>Alt+1</strong>). Press <strong>3150</strong> or <strong>3000</strong>, to match your
        test record.
      </li>
      <li>Leave <strong>Source</strong> on <strong>Record</strong>. Leave <strong>Duration (s)</strong> at 30.</li>
      <li>Start the test tone on the deck or turntable.</li>
      <li>Press the green <strong>Run</strong> button.</li>
      <li>
        Read the chips above the chart. When the status strip says <strong>Finished</strong>, open the
        <strong>Measurements</strong> tab for every figure.
      </li>
    </ol>

    <ManualDiagram
      :chart="runFlow"
      label="Flowchart of one run: press Run, find and hold the input range, turn the tone on or leave the generator off, wait one record, follow the tone's frequency, analyse the run so far about twice a second, repeat until the duration is reached or Stop is pressed, then analyse once more."
      caption="What happens from Run to the finished readings."
    />

    <h2>What the screen has</h2>
    <p>The screen has five parts:</p>
    <ul>
      <li>
        <strong>The icon rail</strong> at the left. <strong>Setup</strong> holds <strong>Tone</strong>.
        <strong>View</strong> holds <strong>Range</strong> and <strong>Display</strong>. Each opens a
        panel over the chart. <strong>Alt+1</strong> to <strong>Alt+3</strong> open them.
      </li>
      <li>
        <strong>The measurement bar</strong> at the top. Its buttons are <strong>Run</strong>,
        <strong>Stop</strong>, <strong>Save</strong>, <strong>Save as…</strong>,
        <strong>Save wow &amp; flutter result</strong>, <strong>Clear</strong>,
        <strong>Screenshot</strong> and <strong>Report…</strong>.
      </li>
      <li>
        <strong>The chart card.</strong> At its top is the status strip. Below it is a row of readout
        chips and the view controls. Under that is the legend row, then the chart.
      </li>
      <li>
        <strong>The results drawer</strong> under the chart. It has four tabs:
        <strong>Measurements</strong>, <strong>Annotations</strong>, <strong>Notes</strong> and
        <strong>History</strong>.
      </li>
      <li>
                <strong>The status bar</strong> at the bottom. On the simulator its <strong>In</strong> list
        picks what the simulator puts on its input.
      </li>
    </ul>

    <h3>The status strip</h3>
    <p>
      The strip shows the run state (for example Idle, Running or Finished) and a progress bar. At the right it shows three facts about the run: the tone the run reads against, where the tone came from and the input range held. For example: <em>3150 Hz · from the input · range 0 dBV</em>.
    </p>
    <p>The middle one is one of three phrases:</p>
    <ul>
      <li><strong>from the input</strong>: Source is Record.</li>
      <li><strong>played at … dBV</strong>: Source is Play tone.</li>
      <li><strong>file played at … dBV rms</strong>: Source is Play file.</li>
    </ul>

    <h3>The readout chips</h3>
    <p>
      The chips above the chart show five readings of the first input drawn. Their name says which
      row of the Measurements tab they come from.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Chip</th><th>What it shows</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Speed</strong></td><td>The speed error. It is the Measurements row <strong>Speed error</strong>.</td></tr>
        <tr><td><strong>2σ wtd</strong></td><td>The row <strong>Weighted 2σ (AES6)</strong>.</td></tr>
        <tr><td><strong>RMS wtd</strong></td><td>The row <strong>Weighted RMS (JIS)</strong>.</td></tr>
        <tr><td><strong>Unwtd pk</strong></td><td>The row <strong>Unweighted peak</strong>.</td></tr>
        <tr>
          <td><strong>Tone</strong></td>
          <td>
            The tone's average frequency, then its level at the input. For example
            <em>3159.48 Hz · −20.0 dBV</em>. They are the rows <strong>Mean frequency</strong> and
            <strong>Carrier level</strong>.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The chips read the left input when it is drawn, and the right input otherwise. The chip label is
      blue for the left and orange for the right. Before a run the chips show a dash.
    </p>

    <h2>The Test tone panel</h2>
    <p>
      Open it with <strong>Alt+1</strong>, or press <strong>Tone</strong> in the icon rail. It stages a
      run. Nothing happens until you press <strong>Run</strong>.       The controls are locked while a run
      goes. The panel floats over the chart. Press <strong>Esc</strong> or click outside to close it,
      or press its pin to keep it open.
    </p>
    <ManualShot
      shot="wow-flutter-tone-record"
      :width="1600"
      :height="800"
      alt="The Test tone panel open over the chart with Source set to Record. Tone (Hz) 3150 with the 3150 button lit, Duration 30 seconds, Until Stop off, L on and R off."
      caption="The Test tone panel at its defaults: 3150 Hz, Source Record, 30 s, left input."
    />

    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Tone (Hz)</strong></td>
          <td>
            The test tone's nominal frequency. Type a value from 1 to 10 kHz. You can write
            <em>3k15</em> for 3150. The run reads the speed error against this figure.
          </td>
        </tr>
        <tr>
          <td><strong>3150</strong>, <strong>3000</strong></td>
          <td>
            Two buttons that set the box to the two standard tones. 3150 Hz is IEC, DIN, AES6 and
            CCIR. 3000 Hz is NAB and JIS.
          </td>
        </tr>
        <tr>
          <td><strong>Source</strong></td>
          <td>Where the tone comes from. There are three choices, described below.</td>
        </tr>
        <tr>
          <td><strong>File</strong> and <strong>Choose…</strong></td>
          <td>
            Play file only. The .wav file to play. Press <strong>Choose…</strong> to browse for it. The
            run reads the file when you press Run, so you can change it and run again.
          </td>
        </tr>
        <tr>
          <td><strong>Level</strong> (or <strong>Level (rms)</strong>) and <strong>Unit</strong></td>
          <td>
            Play tone and Play file only. The level on both outputs, in dBV, V or mV. For a file it is
            the file's rms level. The default is −10 dBV. It must be at least −60 dBV, and no higher
            than the bench can play.
          </td>
        </tr>
        <tr>
          <td><strong>Duration (s)</strong></td>
          <td>
            How long the run reads. The default is 30 s. The range is 5 s to 10 minutes. The
            standards ask for at least 5 s.
          </td>
        </tr>
        <tr>
          <td><strong>Until Stop</strong></td>
          <td>Read until you press <strong>Stop</strong>, for ten minutes at most. It greys out Duration.</td>
        </tr>
        <tr>
          <td><strong>Read</strong>: <strong>L</strong>, <strong>R</strong></td>
          <td>
            Which inputs read the tone. Both read the same stream. The default is L. You must read
            at least one.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The foot of the panel repeats what the run will do. For example:
      <em>Analysis: 48 kHz · weighting CCIR 409 / IEC 60386 · 30 s</em>. The sample rate is fixed at
      48 kHz. The tone is under 10 kHz and the wobble is under 200 Hz, so a faster rate buys nothing.
    </p>
    <p>
      A red line under the controls says what to fix when a setting cannot run. <strong>Run</strong> stays greyed out until you fix it. The line can say:
    </p>
    <ul>
      <li>The tone must lie between 1 and 10 kHz.</li>
      <li>Read at least one input.</li>
      <li>The duration must lie between 5 s and 10 minutes.</li>
      <li>Choose a .wav file to play.</li>
      <li>The level must be at least −60 dBV, or it is above what the bench can play.</li>
    </ul>

    <h3>Source: Record, Play tone or Play file</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Source</th><th>What it does</th><th>Use it for</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Record</strong></td>
          <td>The generator stays off. The tone comes from a record or tape into the input.</td>
          <td>A turntable, or a deck playing a test tape.</td>
        </tr>
        <tr>
          <td><strong>Play tone</strong></td>
          <td>
            The analyzer plays the tone on both outputs. It snaps the tone onto its own frequency grid.
            3150 Hz plays as 3149.41 Hz. The run reckons the speed error from the tone it played.
          </td>
          <td>
            A three-head deck that records and plays back at once. Also the analyzer's own residual
            in loopback.
          </td>
        </tr>
        <tr>
          <td><strong>Play file</strong></td>
          <td>
            The analyzer plays a .wav file on a loop on both outputs. It uses the first channel of the
            file, like the Arbitrary stimulus on the FFT screen. It does not snap the tone. The
            <strong>Tone (Hz)</strong> box is the carrier that the speed error is read against.
          </td>
          <td>
            A calibration tone with a known deviation, read back in loopback. Or a test-tape transfer
            recorded on a deck.
          </td>
        </tr>
      </tbody>
    </table>
    <ManualShot
      shot="wow-flutter-tone-playfile"
      :width="1600"
      :height="800"
      alt="The Test tone panel with Source set to Play file. A file name is chosen, Level (rms) is minus 10 dBV, Duration 30 seconds."
      caption="Source Play file with a calibration file chosen. A Level (rms) box and a Unit list appear."
    />

    <div class="manual-warning">
      <p>
        <strong>
          Play tone and Play file switch the generator on. Connect OUT L+ and OUT R+ only to a line
          input, never to a phono input or a microphone input. Leave Source on Record whenever the
          outputs are not cabled to a deck's line input.
        </strong>
      </p>
    </div>

    <h2>What the run does</h2>
    <ul>
      <li>
        <strong>It reads the raw stream, not FFT records.</strong> A 0.5 Hz wow needs tens of seconds
        with no seam. So the run follows the tone's frequency block by block, from the stream itself.
      </li>
      <li>
        <strong>It finds the input range once and holds it.</strong> It probes on the input that
        carries the tone. A range step mid-run would put a hole in the stream. The run suppresses
        steps down. A step up, forced by clipping, still happens. The warning line names it.
      </li>
      <li>
        <strong>It leaves out what it cannot trust.</strong> The first 3 seconds are the filters
        settling. The last 0.5 seconds are their tail. A dropout, or a break in the stream, is
        bridged over and left out, together with 1 second either side. The run counts every one.
      </li>
      <li>
        <strong>It needs at least 1 second of what is left.</strong> With less, the figures show a
        dash. The standards ask for 5 seconds of reading.
      </li>
      <li>
        <strong>The readings refresh as the run goes.</strong> The run analyses the whole capture
        again about every half second. <strong>Stop</strong> ends the run early and keeps what was
        read.
      </li>
    </ul>

    <h2>The figures</h2>
    <p>
      Every figure is in percent of the tone's <strong>mean</strong> frequency. That is the standards'
      definition. The speed error alone is against the nominal tone. The Measurements tab shows every
      reading below for the input you choose.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Reading</th><th>What it is</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Weighted 2σ (AES6)</strong></td>
          <td>
            Twice the standard deviation of the weighted deviation, read as the level that 95 % of the
            run stays under. It is the figure of AES6-2008. On one steady sine it is very nearly the
            sine's peak.
          </td>
        </tr>
        <tr>
          <td><strong>Weighted RMS (JIS)</strong></td>
          <td>The RMS of the weighted deviation. JIS and NAB quote it. It is about 0.7 of the 2σ figure on one sine.</td>
        </tr>
        <tr><td><strong>Weighted peak</strong></td><td>The largest weighted excursion of the run, up or down.</td></tr>
        <tr><td><strong>Unweighted peak</strong></td><td>The largest excursion of the deviation over 0.2 to 200 Hz, with no weighting.</td></tr>
        <tr><td><strong>Unweighted RMS</strong></td><td>The RMS of the same unweighted deviation.</td></tr>
        <tr>
          <td><strong>Wow (RMS)</strong></td>
          <td>The RMS of the unweighted deviation from 0.5 to 6 Hz.</td>
        </tr>
        <tr>
          <td><strong>Flutter (RMS)</strong></td>
          <td>The RMS of the unweighted deviation from 6 to 200 Hz.</td>
        </tr>
        <tr>
          <td><strong>Speed error</strong></td>
          <td>
            The average frequency against the nominal tone. Positive means fast. A record pressed off
            speed, or a tape recorded off speed, reads here too. So a test record is the reference.
          </td>
        </tr>
        <tr>
          <td><strong>Drift</strong></td>
          <td>Half the swing of the speed below 0.2 Hz over the run. A belt warming up or a supply sagging causes it.</td>
        </tr>
        <tr><td><strong>Mean frequency</strong></td><td>The tone's average frequency over the analysed span, in Hz.</td></tr>
        <tr><td><strong>Carrier level</strong></td><td>The tone's level at the input, in dBV.</td></tr>
        <tr>
          <td><strong>Analysed</strong></td>
          <td>How much of the run the figures come from, in seconds.</td>
        </tr>
        <tr>
          <td><strong>Dropouts</strong></td>
          <td>How many places the run left out. It counts places where the tone fell 20 dB below its running level. It also counts breaks in the stream.</td>
        </tr>
      </tbody>
    </table>
    <p>
      A figure the run could not read shows a dash. That happens with less than a second of clean
      signal, or with no tone at all. Hover a figure to see a tooltip that says what it is.
    </p>

    <div class="manual-note">
      <p>
        <strong>The DIN / IEC quasi-peak meter reading is not given.</strong> A quasi-peak meter reads
        the weighted deviation with a detector (a circuit that follows the peaks). The detector has
        a set rise and fall. The standard defines them by how the meter answers tone bursts of given
        lengths. Neither a peak-to-peak nor a full-wave detector after this weighting meets that
        table, for any rise and fall. The standard's text on the meter's structure was not to hand.
        So the screen does not quote a figure that would not match a real meter. It quotes AES6's 2σ,
        the reading that replaced it, and the RMS. On a single steady tone the quasi-peak and 2σ
        readings agree closely. They part on a speed that jumps.
      </p>
    </div>

    <h2>The charts</h2>
    <p>
      The <strong>Speed</strong> and <strong>Spectrum</strong> buttons in the toolbar choose the view.
      <strong>Drag</strong> across a chart to zoom. <strong>Double-click</strong> to reset the zoom.
      The toolbar also has <strong>Back</strong> and <strong>Reset</strong> zoom buttons, and
      <strong>Autofit</strong>. A new window from the Range panel replaces any zoom.
    </p>

    <h3>The Speed view</h3>
    <p>
      The Speed view draws the deviation against time. The y axis is the deviation in percent, with
      zero in the middle. The x axis is the time since the run started, in seconds. Each input is a
      band from its lowest to its highest reading in each column. The chart has 1200 columns.
    </p>
    <p>Read it like this:</p>
    <ul>
      <li>A <strong>wow</strong> shows as a slow swell of the whole trace.</li>
      <li>A <strong>flutter</strong> shows as the thickness of the trace: fast wiggles on top of the swell.</li>
      <li>A <strong>dropout</strong> shows as a gap.</li>
      <li>A line that slopes steadily shows drift: a belt warming up, for example.</li>
    </ul>

    <h3>The Spectrum view</h3>
    <p>
      The Spectrum view splits the unweighted deviation into the rates it contains. The x axis is the
      rate of the speed variation, from 0.1 to 200 Hz on a log scale. The y axis is the peak
      deviation at that rate, in percent. Each line is a rate at which the speed wanders. This is the
      chart that names the part at fault.
    </p>
    <p>
      Set <strong>Rotation markers</strong> to the speed of your turntable. The chart then draws the
      rotation rate and its harmonics as dashed lines. They are labelled 1×, 2× and so on up to 8×:
    </p>
    <ul>
      <li>33⅓ rpm turns at 0.556 Hz.</li>
      <li>45 rpm turns at 0.75 Hz.</li>
      <li>78 rpm turns at 1.3 Hz.</li>
    </ul>
    <p>
      A line within 3 % of one of these is named in the Measurements tab. An eccentric record or
      spindle is the 1× line. A warped record is the 2× line. A tape deck's capstan and pinch roller
      turn at rates that its service manual gives. Look for a line at that rate.
    </p>
    <p>
      The <strong>L</strong> and <strong>R</strong> chips in the legend row hide or show an input.
      Stored runs from History are drawn in their own dash, one chip each. Click the small sample at the start
      of a chip to change that line for this measurement only: colour and style for L and R, style only for a
      stored run. The bench's own are set in <button type="button" class="manual-link" @click="showPage('settings')">Configuration ▸ Chart lines</button>.
    </p>

    <h2>The View panels</h2>
    <h3>Range</h3>
    <ManualShot
      shot="wow-flutter-range-panel"
      :width="1600"
      :height="800"
      alt="The Range panel with two sections. Speed range has Fit always on and a plus-or-minus box. Spectrum range has From and To in hertz, Fit always on and a Top box."
      caption="The Range panel: the speed axis, then the spectrum's frequency window and height."
    />
    <table class="manual-wrap">
      <thead>
        <tr><th>Section</th><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td rowspan="2"><strong>Speed range</strong></td>
          <td><strong>Fit always</strong></td>
          <td>Fits the speed axis to the largest excursion, on a 1-2-5 step. Off, the axis holds ± the figure below.</td>
        </tr>
        <tr>
          <td><strong>± (%)</strong></td>
          <td>The axis limit when Fit always is off. The default is 0.2 %. It must be above zero.</td>
        </tr>
        <tr>
          <td rowspan="4"><strong>Spectrum range</strong></td>
          <td><strong>From (Hz)</strong>, <strong>To (Hz)</strong></td>
          <td>
            The frequency window. The defaults are 0.1 and 200 Hz. The boxes go below 1 Hz, because a
            record turns at 0.556 Hz. From must stay below To.
          </td>
        </tr>
        <tr>
          <td><strong>Fit always</strong></td>
          <td>Fits the spectrum's height to its largest line. Off, it holds the figure below.</td>
        </tr>
        <tr>
          <td><strong>Top (%)</strong></td>
          <td>The height when Fit always is off. The default is 0.1 %.</td>
        </tr>
      </tbody>
    </table>

    <h3>Display</h3>
    <ManualShot
      shot="wow-flutter-display-panel"
      :width="1600"
      :height="560"
      alt="The Display panel open over the chart. View is set to Spectrum. Weighted is on, and so are L and R under Channels. Rotation markers is None. Thick lines is off."
      caption="The Display panel."
    />
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>View</strong></td><td>Speed or Spectrum. The same switch is on the chart toolbar.</td></tr>
        <tr>
          <td><strong>Weighted</strong></td>
          <td>
            Draws the speed through the CCIR 409 weighting. That is the deviation that the weighted
            figures are read from. Off, the chart draws the unweighted deviation, 0.2 to 200 Hz. The
            same switch is in the chart's <strong>View ▾</strong> menu as <strong>Weighted (CCIR 409)</strong>.
            It acts on the Speed view only.
          </td>
        </tr>
        <tr><td><strong>Channels</strong>: <strong>L</strong>, <strong>R</strong></td><td>Which inputs the chart draws. They are the L and R chips above the chart too.</td></tr>
        <tr>
          <td><strong>Rotation markers</strong></td>
          <td>None, 33⅓ rpm, 45 rpm or 78 rpm. Marks the rotation rate and its harmonics on the spectrum, and names the lines that sit on them.</td>
        </tr>
        <tr><td><strong>Thick lines</strong></td><td>Draws the traces wider. The same switch is in the <strong>View ▾</strong> menu.</td></tr>
      </tbody>
    </table>
    <p>
      The toolbar's <strong>Autofit</strong> button fits both axes at once and turns Fit always on in
      both sections. The <strong>⤢</strong> button expands the chart.
    </p>

    <h2>The results drawer</h2>
    <h3>Measurements</h3>
    <p>
      This tab has every reading of one input, grouped by what it means. It has three parts, from the
      top down:
    </p>
    <ul>
      <li>
        <strong>The strip.</strong> It holds the facts about the run. They are the input
        (<strong>L</strong> or <strong>R</strong>), the <strong>Test tone</strong> the run read
        against, the <strong>Mean</strong> frequency, the <strong>Carrier</strong> level, the
        <strong>Analysed</strong> time and the number of <strong>dropouts</strong>. The dropouts pill
        is green when there are none, and amber when there are some. At the right the strip says that
        the weighting is CCIR 409 / IEC 60386, and that the quasi-peak reading is not given. When you
        read both inputs, the <strong>L</strong> and <strong>R</strong> buttons in the strip choose
        which input the tab shows.
      </li>
      <li>
        <strong>Four cards.</strong> <strong>Weighted</strong> holds the standard figures. Its big
        number is the AES6 2σ, then the JIS RMS and the weighted peak.
        <strong>Unweighted</strong> holds the unweighted peak and RMS. <strong>Wow vs flutter</strong>
        shows the two RMS values and a bar that splits them. For example <em>59 : 41</em> means that
        the wow is 59 parts and the flutter is 41 parts of the two added together. The words under the
        bar say which one is larger. <strong>Speed</strong> shows the speed error. Under it is the
        plain reading, such as <em>runs fast: 3159.48 Hz for 3150.00 Hz</em>, and a gauge from −1 % to
        +1 %. The drift is below the gauge. Every figure that is a percentage has a bar, and all the
        bars use one scale, 0 to 0.2 %. So you can compare them by eye. The scale grows only when a
        figure is larger than 0.2 %.
      </li>
      <li>
        <strong>Largest lines.</strong> This card draws the spectrum's largest lines on a frequency
        axis from 0.1 to 100 Hz, and lists them beside it. A line under 6 Hz is purple, because it is
        wow. A line from 6 Hz up is pink, because it is flutter. The <strong>resolution</strong> in
        the card's heading is the narrowest rate difference the spectrum can tell apart. A longer run
        gives a finer resolution. Each row of the list has the line's <strong>frequency</strong>, its
        <strong>deviation</strong> in percent and its <strong>period</strong>, which is one over the
        frequency. A note follows when it applies. It says <em>1× rotation</em>, <em>2× rotation</em>
        and so on, when the line is within 3 % of a rotation harmonic. It needs a speed under
        Rotation markers.
      </li>
    </ul>
    <p>
      A line below the resolution cannot be placed exactly, because the run did not last long enough
      to see its period more than about once. The chart hatches the region below the resolution. The
      list marks that line <strong>below resolution</strong>. An amber note explains it. It tells you
      to read the line's frequency and level as rough, and says how long a run would resolve it.
    </p>
    <p>
      Hover a figure to see a tooltip that says what it is. They are the same words as in the table
      under <strong>The figures</strong>.
    </p>
    <p>
      An amber line at the top of the tab is the warning. It says what the run found:
    </p>
    <ul>
      <li>No steady tone arrived on an input.</li>
      <li>The tone sits at the other standard's frequency. It asks if you meant 3000 Hz or 3150 Hz.</li>
      <li>The tone is more than 5 % off the nominal frequency.</li>
      <li>How many dropouts there were and how long they lasted.</li>
      <li>The input range stepped up during the run.</li>
      <li>The generator clipped during a Play tone or Play file run.</li>
    </ul>

    <h3>Annotations, Notes and History</h3>
    <p>
      <strong>Annotations</strong> lists the notes you pin on the chart. <strong>Notes</strong> holds
      free text for the measurement. <strong>History</strong> lists the saved results, one row each. A
      <strong>⋯</strong> menu on each row has Edit, Re-analyse, CSV, Report and Delete. The eye on a
      row draws that result on the chart in its own dash.
    </p>

    <h2>Saving and the report</h2>
    <ul>
      <li>
        <strong>Save wow &amp; flutter result</strong> stores the run. It stores the speed signal
        itself. Opening a stored result analyses that signal again with the same code. So it reads the
        same figures as the run that made it.
      </li>
      <li><strong>Clear</strong> removes the run from the screen. You cannot clear while a run goes.</li>
      <li>
        <strong>Report…</strong> makes a PDF. The wow &amp; flutter chapter holds the settings, the
        warning, the Measurements table and each input's Largest lines table. It uses the same wording
        as the screen. Its settings list shows the weighting as CCIR 409-2 / IEC 60386 / AES6.
      </li>
    </ul>
    <p>
      This measurement has no simulation import. The run reads a real signal, and an LTspice or QSPICE
      file cannot supply one.
    </p>

    <h2>Examples on the simulator</h2>
    <p>
      The examples below use the simulator, so you can repeat them. The simulator's DUT list is not
      involved here. The tone comes from the <strong>In</strong> list in the status bar. For the
      first four examples pick <strong>Tape 3150</strong> there. It is a 3150 Hz tone at −20 dBV from a
      deck that runs 0.3 % fast. It has 0.10 % of wow at 0.556 Hz and 0.05 % of flutter at 9.6 Hz. See
      <button type="button" class="manual-link" @click="showPage('sim-tape-transport')">Tape 3150</button>.
      I left the Test tone panel at its defaults: Source Record, 30 s, left input. I pressed
      <strong>Run</strong> and waited for <strong>Finished</strong>.
    </p>

    <h3>Example 1: the Speed view, weighted</h3>
    <ManualShot
      shot="wow-flutter-speed-weighted"
      :width="1354"
      :height="762"
      alt="The Speed view after a 30 second run. A blue band swells and falls about once every 1.8 seconds with faster wiggles on top. The chips read Speed plus 0.301 percent, 2 sigma weighted 0.067 percent, RMS weighted 0.036 percent, unweighted peak 0.151 percent, Tone 3159.48 hertz at minus 20.0 dBV."
      caption="A 30 s run on Tape 3150. The y axis is the weighted deviation in percent, from −0.1 to +0.1."
    />
    <p>The chips read:</p>
    <ul>
      <li><strong>Speed +0.301 %</strong>: the deck runs 0.3 % fast.</li>
      <li><strong>2σ wtd 0.067 %</strong> and <strong>RMS wtd 0.036 %</strong>: the weighted figures.</li>
      <li><strong>Unwtd pk 0.151 %</strong>: the largest unweighted excursion.</li>
      <li><strong>Tone 3159.48 Hz · −20.0 dBV</strong>: the tone's average frequency and level.</li>
    </ul>
    <p>
      The slow swell is the wow, with one swell every 1.8 s (0.556 Hz). The wiggles on it are the
      flutter at 9.6 Hz. The weighting has cut the wow to about a third of its size. That is why the
      trace stays inside ±0.08 %.
    </p>

    <h3>Example 2: the same run, unweighted</h3>
    <ManualShot
      shot="wow-flutter-speed-unweighted"
      :width="1354"
      :height="762"
      alt="The same run drawn unweighted. The swell is now about twice as tall, reaching plus and minus 0.15 percent. The first two seconds are smaller, because the filters are still settling."
      caption="The same capture with Weighted turned off. The y axis runs to ±0.2 %."
    />
    <p>
      I turned <strong>Weighted</strong> off in the Display panel. The chart redraws from the same
      capture, and the chips do not change. The swell is now the wow at its true size, 0.10 % peak.
      With the flutter on top it reaches ±0.15 %, as the <strong>Unwtd pk</strong> chip says. The
      first seconds are smaller. The 0.2 Hz high-pass filter is still settling there. That is why the
      figures leave out the first 3 seconds.
    </p>

    <h3>Example 3: the Spectrum view with Rotation markers</h3>
    <ManualShot
      shot="wow-flutter-spectrum"
      :width="1354"
      :height="762"
      alt="The Spectrum view on a log frequency axis from 0.1 to 200 hertz. A rounded hump 0.1 percent tall sits on the dashed marker labelled 1x at 0.556 hertz. A narrow spike 0.05 percent tall stands at 9.6 hertz. Dashed markers 2x to 8x are drawn to the right of the hump."
      caption="The Spectrum view with Rotation markers set to 33⅓ rpm."
    />
    <p>
      I switched <strong>View</strong> to Spectrum and set <strong>Rotation markers</strong> to 33⅓ rpm.
      The chart has two lines:
    </p>
    <ul>
      <li>
        A line of <strong>0.100 %</strong> at <strong>0.559 Hz</strong>. It sits on the 1× marker. A
        record that turns at 33⅓ rpm has this wow. It is what an eccentric record or spindle looks
        like.
      </li>
      <li>
        A line of <strong>0.050 %</strong> at <strong>9.60 Hz</strong>. It is flutter. No marker
        covers it. On a real deck, compare it with the rates of the capstan, pinch roller and idler.
      </li>
    </ul>
    <p>
      The wow line is a broad hump, because a 30 s run resolves only about 0.13 Hz. A longer run
      makes it narrower.
    </p>

    <h3>Example 4: the Measurements tab</h3>
    <ManualShot
      shot="wow-flutter-measurements"
      :width="1292"
      :height="521"
      alt="The Measurements tab. A strip shows input L, test tone 3150.00 hertz, mean 3159.48 hertz, carrier minus 20.0 dBV, analysed 26.5 seconds and 0 dropouts. Four cards follow. Weighted: 2 sigma 0.067 percent, RMS 0.036 percent, peak 0.072 percent. Unweighted: peak 0.151 percent, RMS 0.078 percent. Wow vs flutter: wow 0.071 percent, flutter 0.035 percent, a purple and pink bar split 67 to 33. Speed: plus 0.301 percent, runs fast, a gauge, and drift 0.014 percent. Below them the Largest lines card draws two lines on a frequency axis, 0.559 hertz at 0.100 percent in purple and 9.60 hertz at 0.050 percent in pink. A list gives the 0.559 hertz line a period of 1.79 seconds and the note 1 times rotation, and the 9.60 hertz line a period of 104 milliseconds."
      caption="The Measurements tab for the same run, with Rotation markers on 33⅓ rpm."
    />
    <p>Read it with these facts in mind:</p>
    <ul>
      <li>
        <strong>Analysed 26.5 s.</strong> The run lasted 30 s. The run left out the first 3 s and the
        last 0.5 s.
      </li>
      <li>
        <strong>Wow (RMS) 0.071 %</strong> is 0.100 % over √2. <strong>Flutter (RMS) 0.035 %</strong>
        is 0.050 % over √2. So the bar splits them 67 : 33, and the wow dominates.
      </li>
      <li>
        <strong>Weighted RMS 0.036 %</strong> is lower. The weighting is −9.9 dB at 0.556 Hz
        and −1.9 dB at 9.6 Hz. The result is about half the unweighted figure of 0.078 %.
      </li>
      <li>
        <strong>Drift 0.014 %</strong> is not drift. The source has none. It is the wow, seen through
        the skirt of the 0.2 Hz low-pass that drift is read through. A real drift adds to it.
      </li>
      <li><strong>Speed error +0.301 %</strong> against 0.300 % in the source. The wow does not average out
        exactly over a span that is not a whole number of its cycles. That leaves about 0.001 %.</li>
    </ul>

    <h3>Example 5: checking the meter with a calibration file</h3>
    <p>
      The standards calibrate a flutter meter with a 3150 Hz tone that is frequency-modulated by
      ±0.1 % at 4 Hz. The weighting is 0 dB at 4 Hz, so the answer is known. A correct meter reads:
    </p>
    <ul>
      <li>a weighted peak of 0.100 %;</li>
      <li>a 2σ of 0.0997 %, which is the 95th percentile of |cos|;</li>
      <li>a weighted and unweighted RMS of 0.0707 %;</li>
      <li>one spectrum line of 0.100 % at 4 Hz.</li>
    </ul>
    <p>
      To repeat it, make a .wav file with these properties. It must loop without a step. So its length
      must hold a whole number of carrier cycles and a whole number of modulation cycles. 60 s of
      3150 Hz and 4 Hz is one such length.
    </p>
    <ul>
      <li>Sample rate 48 kHz, two channels (the run uses the first).</li>
      <li>Duration 60 s.</li>
      <li>Frequency <ManualMath tex="f(t)=3150\,(1+0.001\cos 2\pi\cdot 4\,t)" /> Hz.</li>
      <li>Peak level −10 dBFS, which plays at −10 dBV rms through the Level (rms) box.</li>
    </ul>
    <p>
      I set <strong>Source</strong> to <strong>Play file</strong>, chose the file and ran 30 s. The
      simulator wired its own generator to its input. That is the default Straight wire, with the
      <strong>In</strong> list on None.
    </p>
    <ManualShot
      shot="wow-flutter-file-spectrum"
      :width="1354"
      :height="762"
      alt="The Spectrum view after a Play file run. One narrow line stands at 4 hertz with a height of 0.1 percent. Nothing else rises above the floor."
      caption="Source Play file with a 3150 Hz tone modulated ±0.1 % at 4 Hz. The spectrum has one line at 4 Hz."
    />
        <p>The chips and the Measurements tab read:</p>
    <ul>
      <li><strong>2σ wtd 0.100 %</strong>, <strong>RMS wtd 0.071 %</strong> and <strong>Unwtd pk 0.100 %</strong>. The weighted peak is 0.100 % too.</li>
      <li><strong>Wow (RMS) 0.071 %</strong> and <strong>Flutter (RMS) 0.000 %</strong>: the 4 Hz is wow, not flutter.</li>
      <li><strong>Speed −0.000 %</strong> and <strong>Tone 3150.00 Hz · −10.0 dBV</strong>. The file is not snapped.</li>
      <li>One line in <strong>Largest lines</strong>: <strong>4.00 Hz, 0.100 %</strong>.</li>
    </ul>
    <p>
      These match the standard's figures to the three decimals the screen shows. The weighting is 0 dB at
      4 Hz, so the weighted and unweighted peaks agree. The exact 2σ is 0.0997 %, which rounds to 0.100 %.
      The yellow banner above the card is the simulator's own hint. It tells you to pick Tape 3150, which
      this example does not need.
    </p>

    <h3>Example 6: the analyzer measuring itself</h3>
    <p>
      I set the status bar's <strong>In</strong> list back to <strong>None</strong>, so the input carries
      the simulator's own generator. In the Test tone panel I set <strong>Source</strong> to <strong>Play tone</strong> at the default −10 dBV and
      ran 30 s. The simulator plays a perfectly steady tone. The run reads:
    </p>
    <ul>
      <li>Speed <strong>+0.000 %</strong>, 2σ <strong>0.000 %</strong>, RMS <strong>0.000 %</strong> and unweighted peak <strong>0.000 %</strong>.</li>
      <li>
        Tone <strong>3149.41 Hz · −10.0 dBV</strong>. The analyzer snapped 3150 Hz to 3149.41 Hz. It reads the speed error against that,
        so the speed error is 0.
      </li>
      <li>The status strip says <em>3149.41 Hz · played at −10.0 dBV · range 0 dBV</em>.</li>
    </ul>
    <p>
      A real QA403 in a balanced loopback, the same run, read a weighted 2σ of 0.000014 % at 48 kHz.
      That is the analyzer's own floor. A deck must be far above it. The simulator shows an exact
      zero, because it has no jitter.
    </p>

    <h3>Example 7: no tone arrives</h3>
    <p>
      I left the status bar's <strong>In</strong> list on <strong>None</strong>. I set the Test tone
      panel to <strong>Record</strong>, which keeps the generator off, and ran 10 s. Nothing carries a tone, so the
      input holds only noise. The run read this:
    </p>
    <ul>
      <li>
        The strip says <strong>Finished</strong>. The amber line above it reads:
        <em>200 dropouts on the left input, 1.8 s in all, left out of the figures.</em>
      </li>
      <li>
        The chips <strong>2σ wtd</strong>, <strong>RMS wtd</strong> and <strong>Unwtd pk</strong> show a
        dash. Too little of the run held a tone for any statistic.
      </li>
      <li>
        The chip <strong>Speed</strong> reads −1.593 %. It is meaningless: the run followed noise. The
        chip <strong>Tone</strong> reads 3099.82 Hz at <strong>−112.6 dBV</strong>. That level is the
        giveaway, because a real tone sits 40 dB or more above the floor.
      </li>
      <li>The Spectrum view is full of random lines from 0.1 to 200 Hz. No marker sits on any of them.</li>
    </ul>
    <p>
      Check the wiring and the deck. Look at the <strong>Carrier level</strong> before you believe any
      figure.
    </p>
    <ManualShot
      shot="wow-flutter-no-tone"
      :width="1354"
      :height="762"
      alt="The Spectrum view after a run with no tone. Many irregular lines between 0.5 and 3 percent fill the whole width of the chart. The chips for 2 sigma, RMS and unweighted peak show dashes. An amber line above the strip reports 200 dropouts."
      caption="Source Record with nothing on the input. The strip and the Measurements tab warn that no tone arrived."
    />

    <h2>Cautions</h2>
    <div class="manual-warning">
      <p>
        <strong>
          After a sample-rate change, a QA403 re-locks its own clock for 15 to 30 seconds. On a
          played tone in loopback, wait half a minute after you change the rate before you measure.
          Otherwise the analyzer measures its own re-lock.
        </strong>
      </p>
    </div>
    <p>
      The re-lock happens in steps of one master-clock cycle, which is 20.3 ns. At 3150 Hz each step
      is a 0.023° phase step. That is a spike in the deviation, far below any transport's wobble. The
      problem only shows when the analyzer measures itself.
    </p>
    <p>Three more cautions:</p>
    <ul>
      <li>
        <strong>The level hardly matters.</strong> It matters only while the tone is well above the
        noise. Look at <strong>Carrier level</strong> in the Measurements tab. It should be 40 dB or
        more above the floor.
      </li>
      <li>
        <strong>Match the tone to the record.</strong> A 3000 Hz test record read as 3150 Hz gives a
        speed error of −4.8 %. The warning line says so.
      </li>
      <li>
        <strong>Cover the whole tone band.</strong> Play the 3150 Hz band of the test record from its
        start. Set Duration to cover it.
      </li>
    </ul>

    <div class="manual-note">
      <p>
        <strong>Without hardware,</strong> pick
        <button type="button" class="manual-link" @click="showPage('sim-tape-transport')">Tape 3150</button>
                in the simulator's <strong>In</strong> list in the status bar. Leave this screen's Source on Record. Run
        for 30 s. You get a deck that runs 0.300 % fast. It has 0.100 % of wow at 0.556 Hz and
        0.050 % of flutter at 9.6 Hz.
      </p>
    </div>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run the
      measurement. The code lives in <code>FrequencyDemodulator</code> and <code>WowFlutter</code>
      in the DSP library.
    </p>

    <ManualDiagram
      :chart="chainFlow"
      label="The demodulator: input stream at 48 kHz, mix the tone to zero and keep 600 Hz either side, keep every 16th sample, take the phase step between samples as the frequency, low-pass at 300 Hz and halve the rate, giving the speed deviation."
      caption="From the input stream to the deviation signal."
    />

    <h3>1. The demodulator: from sound to speed</h3>
    <p>
      Each input is read at the stream's rate <ManualMath tex="f_s" /> (48 kHz). The nominal carrier is
      <ManualMath tex="f_c" />. The first stage is a complex band-pass at the carrier. A Kaiser low-pass
      <ManualMath tex="h[k]" /> has its taps rotated to the carrier. One real-by-complex multiply per
      tap then mixes the signal down to zero and filters it in one step:
    </p>
    <ManualMath display tex="z[m]=\sum_{k=0}^{L-1} h[k]\,x[mD-k]\,e^{-j2\pi f_c\,(mD-k)/f_s}" />
    <p>
      The decimation factor is <ManualMath tex="D=\mathrm{round}(f_s/3000)" />, which is 16 at 48 kHz.
      So the stage output has the rate <ManualMath tex="f_1=f_s/D=3000" /> Hz. The low-pass passes
      ±600 Hz around the carrier: room for a ±10 % speed error and a 200 Hz flutter line on top of it. It
      stops at <ManualMath tex="f_1-600" /> Hz, where the decimation folds back onto the pass edge. The
      stop-band attenuation is <ManualMath tex="A=100" /> dB. The length follows Kaiser's formula, made
      odd so that the delay is a whole number of samples:
    </p>
    <ManualMath display tex="L\approx\frac{A-8}{2.285\,\Delta\omega}+1,\qquad \beta=0.1102\,(A-8.7)" />
    <p>
      Here <ManualMath tex="\Delta\omega" /> is the transition width in radians per sample. The carrier
      phase is kept as a running count of cycles, reduced into [0, 1), so a ten-minute run loses no
      precision.
    </p>
    <p>
      The phase step between two outputs is the frequency offset. The product of one output with the
      conjugate of the previous one has the argument <ManualMath tex="\Delta\varphi" />, and
    </p>
    <ManualMath display tex="\Delta\varphi=\arg\!\big(z[m]\,z^{*}[m-1]\big),\qquad d[m]=\frac{f-f_c}{f_c}=\frac{\Delta\varphi\,f_1}{2\pi f_c}" />
    <p>
      Taking the conjugate product means the step cannot wrap. A step of <ManualMath tex="\pi" /> would
      need an offset of <ManualMath tex="f_1/2" /> = 1.5 kHz. The second stage is a real Kaiser low-pass
      with a 300 Hz pass edge and a 100 dB stop band. It halves the rate to about 1.5 kHz, because the
      standards' band ends at 200 Hz. The output <ManualMath tex="d" /> is <ManualMath tex="f/f_c-1" />.
    </p>
    <p>
      <strong>What is not a reading is NaN, never a held value.</strong> The output is NaN:
    </p>
    <ul>
      <li>while the filters fill at the start;</li>
      <li>after a stream break, until they have filled again;</li>
      <li>
        wherever the carrier's amplitude <ManualMath tex="2|z|" /> falls 20 dB below its own running level.
        That level is a one-pole average with a 0.5 s time constant, and it does not follow a dropout down.
      </li>
    </ul>
    <p>
      The carrier level that the screen shows is that running peak, converted as
      <ManualMath tex="20\log_{10}(\hat{V}/\sqrt 2)" /> dBV. The external input gain (when set) scales only
      this level, and not the deviation.
    </p>

    <ManualDiagram
      :chart="analysisFlow"
      label="The analysis: bridge gaps and pad the ends, take one FFT of the whole record, then filter in the frequency domain three ways. The weighted path gives 2 sigma, RMS and peak. The unweighted path gives peak and RMS. The 0.2 hertz low-pass gives the drift as half the swing."
      caption="From the deviation signal to the readings."
    />

    <h3>2. The mean, the speed error and the spans that count</h3>
    <p>
      Let <ManualMath tex="m" /> be the mean of the valid deviation samples. The analysis then works on the
      deviation about the mean, which is the standards' reference:
    </p>
    <ManualMath display tex="r[n]=\frac{1+d[n]}{1+m}-1,\qquad \text{speed error}=100\,m\ \%,\qquad \bar f=f_c\,(1+m)" />
    <p>
      The speed error is against the nominal carrier. Every other figure is about the mean. A played tone
      uses its snapped frequency as <ManualMath tex="f_c" />. That is why a perfect loopback reads 0 and
      not −0.019 %.
    </p>
    <p>
      The filters need a continuous signal. A gap is bridged by a point reflection from each edge,
      cross-faded with a raised cosine. Value and slope stay continuous at both ends. The bridge is not
      what the deviation did, so no statistic reads it. The statistics are taken only where all of this
      holds:
    </p>
    <ul>
      <li>the time is after the first 3 s from the first reading (the settle);</li>
      <li>the time is before the last 0.5 s (the tail);</li>
      <li>the sample is a real reading, and at least 1 s from every gap on either side.</li>
    </ul>
    <p>
      The sum of those samples is the <strong>Analysed</strong> time. Under 1 s, every statistic is a
      dash. These constants are the app's own choice. The 3 s covers the slowest filter, the 0.2 Hz
      high-pass.
    </p>

    <h3>3. The three filtered signals</h3>
    <p>
      The record from the first reading to the last is padded at each end with its mirror image, faded to
      zero with a raised cosine over at most 10 s. It then has no step and no offset to ring through the
      0.2 Hz filter. One forward FFT <ManualMath tex="R(f)" /> serves all three signals. Each is
      <ManualMath tex="R(f)\,H(f)" /> transformed back, with the DC bin set to zero for the first two:
    </p>
    <ul>
      <li>weighted: <ManualMath tex="H_w(f)" />, below;</li>
      <li>unweighted: <ManualMath tex="H_u(f)=\mathrm{HP}_2(f;0.2)\cdot\mathrm{LP}_2(f;200)" />, two second-order Butterworth sections;</li>
      <li>drift: <ManualMath tex="H_d(f)=\mathrm{LP}_2(f;0.2)" />.</li>
    </ul>
    <p>
      Filtering in the frequency domain over the whole record means the response is the designed one at any
      deviation rate. A bilinear filter at 1.5 kHz would lose half a decibel at 200 Hz. A stored result
      therefore re-weights to the same figures as the run that made it.
    </p>

    <h3>4. The CCIR 409-2 weighting</h3>
    <p>
      CCIR Rec. 409-2 (identical in IEC 60386, DIN 45507 and AES6) gives sixteen points from 0.2 to 200 Hz,
      with 0 dB at 4 Hz. Some of them:
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Frequency</th><th>0.2 Hz</th><th>1 Hz</th><th>2 Hz</th><th>4 Hz</th><th>10 Hz</th><th>20 Hz</th><th>100 Hz</th><th>200 Hz</th></tr>
      </thead>
      <tbody>
        <tr><td>Response</td><td>−30.6 dB</td><td>−4.2 dB</td><td>−0.9 dB</td><td>0 dB</td><td>−2.1 dB</td><td>−5.9 dB</td><td>−17.3 dB</td><td>−23.0 dB</td></tr>
      </tbody>
    </table>
    <p>
      The standard publishes the table, not a prototype. The app therefore fits a rational function to it,
      with <ManualMath tex="s=j2\pi f" />:
    </p>
    <ManualMath display tex="H_w(s)=K\,\frac{s^{3}\,(s+\omega_z)}{(s+\omega_1)(s+\omega_2)(s+\omega_3)\,\big(s^{2}+\tfrac{\omega_p}{Q}\,s+\omega_p^{2}\big)},\qquad |H_w(j2\pi\cdot 4)|=1" />
    <p>
      The zero is at 39.34 Hz. The real poles are at 1.546, 9.023 and 53.31 Hz. The pole pair is at
      0.4418 Hz with <ManualMath tex="Q=0.6786" />. <ManualMath tex="K" /> makes the gain exactly 1 at 4 Hz.
      The fit lies within 0.34 dB of every tabulated point, where the standard allows ±2 dB over most of the
      band.
    </p>

    <h3>5. The statistics</h3>
    <p>
      Let <ManualMath tex="y[n]" /> be a filtered signal and <ManualMath tex="\mathcal{I}" /> the set of
      samples that count, with <ManualMath tex="N_I" /> members. Then
    </p>
    <ManualMath display tex="\mathrm{RMS}=\sqrt{\frac{1}{N_I}\sum_{n\in\mathcal I}y[n]^2},\qquad \mathrm{peak}=\max_{n\in\mathcal I}|y[n]|,\qquad \mathrm{drift}=\tfrac12\Big(\max_{\mathcal I}y_d-\min_{\mathcal I}y_d\Big)" />
    <p>
      The <strong>2σ</strong> figure is AES6's. Instruments take it as the 95th percentile of
      <ManualMath tex="|y|" />, and not as twice the standard deviation. The app sorts the
      <ManualMath tex="|y[n]|" /> values and interpolates linearly between order statistics at the rank
      <ManualMath tex="0.95\,(N_I-1)" />. For a sine of amplitude <ManualMath tex="A" /> the 95th percentile
      is
    </p>
    <ManualMath display tex="A\sin(0.475\pi)=0.99692\,A,\qquad \frac{\mathrm{RMS}}{2\sigma}=\frac{1/\sqrt2}{0.99692}\approx 0.709" />
    <p>
      That is why the weighted RMS is about 0.7 of the 2σ on one steady sine, and why the calibration tone
      reads 0.0997 % where its peak is 0.1000 %.
    </p>
    <p>
      <strong>Wow and flutter</strong> are not read through two brick-wall filters. A brick wall in the
      transform rings whatever edge the record has across the whole of it. A pure 4 Hz deviation read
      0.0008 % of false flutter that way. They come from the Hann-windowed power spectrum of the analysed
      span, with <ManualMath tex="S_2=\sum w[n]^2" /> and <ManualMath tex="N_{\mathrm{FFT}}" /> the padded
      transform length:
    </p>
    <ManualMath display tex="\overline{r^{2}}_{\mathrm{band}}=\frac{2}{N_{\mathrm{FFT}}\,S_2}\sum_{k\in\mathrm{band}}|X_k|^{2},\qquad \text{wow}=\sqrt{\overline{r^{2}}_{0.5\le f\lt 6}},\quad \text{flutter}=\sqrt{\overline{r^{2}}_{6\le f\le 200}}" />

    <h3>6. The spectrum and its lines</h3>
    <p>
      The spectrum is of <ManualMath tex="r" /> from the first reading to the last, unweighted. It uses a
      flat-top window, so a line reads its own amplitude to a hundredth of a decibel wherever it falls
      between bins. In percent:
    </p>
    <ManualMath display tex="a_k=100\cdot\frac{2\,|X_k|}{S_1},\qquad S_1=\sum_n w[n]" />
    <p>
      A line of peak deviation <ManualMath tex="d" /> reads <ManualMath tex="d" /> percent. The chart reduces
      the bins to 600 columns spaced logarithmically from 0.1 to 200 Hz. Each column holds the largest bin
      in it. A column with no bin of its own reads a point between its two neighbours.
    </p>
    <p>
      The <strong>Largest lines</strong> are local maxima over ±3 bins. The app ignores lines under 0.0001 %. It picks the largest first, up to
      eight, with at least 6 bins between any two. A parabola through the peak bin and its two neighbours
      gives the frequency
    </p>
    <ManualMath display tex="f=(k+\delta)\,\Delta f,\qquad \delta=\tfrac12\,\frac{a_{k-1}-a_{k+1}}{a_{k-1}-2a_k+a_{k+1}},\ \ |\delta|\le\tfrac12" />
    <p>
      The resolution in the heading is the window's equivalent noise bandwidth. The 1× to 8× markers sit at
      <ManualMath tex="k\,f_{\mathrm{rot}}" />, with <ManualMath tex="f_{\mathrm{rot}}=\mathrm{rpm}/60" />.
      A line is named <em>k× rotation</em> when <ManualMath tex="|f-k f_{\mathrm{rot}}|\le 0.03\,k f_{\mathrm{rot}}" />
      for a whole <ManualMath tex="k" /> from 1 to 8.
    </p>
    <p>
      The Speed chart reduces the signal to 1200 time columns, with the lowest and highest value of each,
      for the weighted and the unweighted signal.
    </p>

    <h3>7. Why there is no quasi-peak reading</h3>
    <p>
      The DIN / IEC quasi-peak meter is defined by a pulse table: a 10 ms burst reads 21 %, 30 ms reads 62 %,
      60 ms reads 90 % and 100 ms or longer reads 100 %. A 4 Hz band-pass rings for about a quarter of a
      second. So after this weighting the reading cannot be flat from 100 ms upward. The best peak-to-peak
      or full-wave detector that the app tried read a 10 ms burst as 0.18 against 0.21 ± 0.03, and a 200 ms
      one as 1.18 against at most 1.04. The detector's structure has to come from the standard's own text.
      Until then the screen quotes AES6's 2σ and the JIS RMS.
    </p>
  </div>
</template>
