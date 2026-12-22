<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// One point of the sweep. The level search is only on the path in the two DUT output modes.
const pointFlow = `flowchart TD
  A["Take the next level on the ladder"] --> B{"Level mode?"}
  B -->|"Generator voltage"| D["Play the tone at that level"]
  B -->|"DUT output voltage or power"| C["Search for the generator level<br/>that gives the target"]
  C --> D
  D --> E["Set the input range, wait,<br/>capture and average"]
  E --> F{"Was the capture clean?"}
  F -->|"Yes"| G["Store the point"]
  F -->|"No"| H["Measure once more,<br/>then keep it and flag it"]
  H --> G`

// The level search of one point in an output mode: at most three captures.
const searchFlow = `flowchart TD
  A["Start from the gain<br/>the last point measured"] --> B["Capture and read the output level"]
  B --> C{"Within 0.2 dB of the target?"}
  C -->|"Yes"| D["Keep the point"]
  C -->|"No"| E{"Third capture already?"}
  E -->|"Yes"| F["Keep it as it is.<br/>Its x value is the level measured"]
  E -->|"No"| G["Correct the generator level<br/>with the slope just measured"]
  G --> B`
</script>

<template>
  <div>
    <h1>THD vs amplitude</h1>

    <p>
      This measurement plays one tone at one frequency. It steps the level of that tone from quiet to
      loud. At every level it measures the distortion. It then plots distortion against level.
    </p>
    <p>
      <strong>THD</strong> (total harmonic distortion) is the distortion that the gear you measure
      adds. That gear is the DUT (device under test). It adds extra tones called
      <strong>harmonics</strong>, at exactly 2, 3, 4 … times the frequency you played.
    </p>
    <p>The plot answers three questions about an amplifier:</p>
    <ul>
      <li><strong>Where is the clipping knee?</strong> The knee is the level where the trace turns sharply upward.</li>
      <li>
        <strong>How much power can it give at a chosen distortion?</strong> Read across from 1 %, the
        classic figure, to the output-power axis.
      </li>
      <li>
        <strong>Does distortion fall or rise with level?</strong> A falling trace is limited by noise or
        by crossover distortion. A rising trace is genuine nonlinearity.
      </li>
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
    </p>

    <p>
      This page shares its screen, chart and readings with
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
        THD vs frequency
      </button>.
      That page explains how one tone and its harmonics are measured. It also explains what each trace
      and each reading means. This page does not repeat that. It describes what is different on the
      level axis.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Tone</td><td>A pure sine wave at one frequency.</td></tr>
        <tr><td>Fundamental</td><td>The tone you play. Its harmonics sit at whole-number multiples of it.</td></tr>
        <tr>
          <td>Level ladder</td>
          <td>The list of levels the sweep steps through, from <strong>Start</strong> to <strong>End</strong>.</td>
        </tr>
        <tr>
          <td>Octave</td>
          <td>A doubling. One octave of voltage is 6 dB. One octave of power is 3 dB.</td>
        </tr>
        <tr>
          <td>dBV, rms</td>
          <td>
            dBV is a level in decibels against 1 volt rms. Rms (root mean square) is the steady voltage
            that carries the same power. Every voltage on this page is rms.
          </td>
        </tr>
        <tr>
          <td>Knee</td>
          <td>The level where a clipping amplifier stops being clean and the THD trace turns up steeply.</td>
        </tr>
        <tr>
          <td>Noise floor</td>
          <td>The faint hiss every circuit makes, the analyzer included. It sets the lowest distortion you can measure.</td>
        </tr>
        <tr>
          <td>THD+N</td>
          <td>Distortion <em>and</em> noise together, as a share of the fundamental.</td>
        </tr>
        <tr>
          <td>SNR</td>
          <td>The fundamental over the noise alone, with the distortion taken out.</td>
        </tr>
        <tr>
          <td>SINAD</td>
          <td>Signal over noise and distortion, in dB. It is THD+N turned over, so higher is better.</td>
        </tr>
        <tr>
          <td>Input range</td>
          <td>
            The analyzer's own input attenuator setting. Its noise floor depends on it. The sweep sets it
            for you.
          </td>
        </tr>
        <tr>
          <td>Load</td>
          <td>The resistor the amplifier drives. The chart's power figures are worked out from it.</td>
        </tr>
      </tbody>
    </table>

    <h2>What it measures</h2>
    <p>
      At each level the generator plays one tone. The analyzer waits for the tone to settle. Then it
      analyses one capture for the fundamental and its harmonics.
    </p>

    <ManualDiagram
      :chart="pointFlow"
      label="Flowchart of one sweep point: take the next level, search for the generator level in the two output modes, play the tone, set the range, capture, check the capture, retake once if it was bad, then store the point."
      caption="What happens at every level of the sweep."
    />

    <p>
      Each point stores the same figures as a point of the frequency sweep:
    </p>
    <ul>
      <li>the total harmonic distortion (<strong>THD</strong>);</li>
      <li>the harmonics <strong>D2</strong> through <strong>D5</strong>, and <strong>D6+</strong> for everything above;</li>
      <li><strong>THD+N</strong> and <strong>SNR</strong>;</li>
      <li>the measured fundamental level and the gain;</li>
      <li>the output power into the <strong>Load (Ω)</strong>;</li>
      <li>the residual measured with the generator off, if you asked for it.</li>
    </ul>
    <p>
      The sweep stores all of this for every point. So you can read the chart again in percent, in dB or
      as SINAD. You can also inspect the spectrum and the waveform behind any point.
    </p>

    <h3>SINAD against output level</h3>
    <p>
      The same run can be read the other way up. Pick <strong>SINAD</strong> under <strong>Units</strong>.
      The chart then draws <code>−20·log10(THD+N)</code> in dB. Upward is better. Nothing extra is
      measured. SINAD is worked out from each point's THD+N. It is also a column of the readings table,
      of a report's table and of the CSV (<code>sinad_db</code>).
    </p>

    <h2>Running it</h2>
    <h3>Steps</h3>
    <ol>
      <li>Wire the DUT. Use the wiring links at the top of this page.</li>
      <li>Open <strong>Sweep</strong> in the icon rail on the left of the chart. It is under Setup.</li>
      <li>Type the <strong>Frequency (Hz)</strong>. Use 1 kHz for a figure you can compare.</li>
      <li>
        Choose a <strong>Level mode</strong>. Type the <strong>Start</strong> and <strong>End</strong> of the
        ladder.
      </li>
      <li>Type the <strong>Load (Ω)</strong>. The power axis needs it.</li>
      <li>Under <strong>Analyse</strong>, switch on <strong>L</strong>, <strong>R</strong> or both.</li>
      <li>
        Set <strong>Ranging</strong> to <strong>Auto</strong> in the status bar. The sweep refuses to start
        while Ranging is Manual.
      </li>
      <li>Press <strong>Run sweep</strong> in the bar above the chart.</li>
      <li>Watch the progress. Press <strong>Cancel</strong> if you want to stop early.</li>
      <li>Read the chart. Click it to pin a point.</li>
      <li>Press <strong>Save sweep result</strong> to keep it. A cancelled sweep can be saved too.</li>
    </ol>

    <div class="manual-warning">
      <p>
        <strong>The sweep drives the DUT up to the End level.</strong>
        <strong>Check that the End level is safe for the DUT and for whatever its output is connected to.</strong>
        <strong>In an output mode the generator rises until the DUT delivers the target, up to the generator's ceiling.</strong>
      </p>
    </div>

    <h3>The buttons</h3>
    <table>
      <tbody>
        <tr>
          <td>Run sweep</td>
          <td>Walks the levels once and stops on its own.</td>
        </tr>
        <tr>
          <td>Cancel</td>
          <td>Stops the sweep early and keeps the points measured so far.</td>
        </tr>
        <tr>
          <td>Clear</td>
          <td>
            Discards the points on screen. It is disabled while a sweep runs, so a stray click cannot
            throw away a long measurement.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A sweep armed with <strong>Stop when THD exceeds</strong> ends itself at the first point over that
      figure. It keeps that point and says so in amber in the status strip above the chart.
    </p>

    <h3>How long is left</h3>
    <ul>
      <li>
        After two points have been measured, the status strip adds how long is left, for example "about 2
        min left". It is worked out from how long the points so far have actually taken.
      </li>
      <li>
        The estimate under the settings is the same figure, worked out before the run. It counts the
        points and the rests between them.
      </li>
      <li>
        It also counts what a run spends outside its points. That is a noise floor for every input range
        the levels are predicted to use. In an output mode it is also the level search before the first
        point.
      </li>
    </ul>

    <h2>How the screen is laid out</h2>
    <p>The screen is laid out like the FFT screen's.</p>
    <ul>
      <li>
        The <strong>icon rail</strong> (the strip of icons at the left edge of the chart) holds the settings.
        <strong>Sweep</strong> is under Setup. <strong>Level</strong>, <strong>Voltage</strong> and
        <strong>Display</strong> are under View.
      </li>
      <li>
        Each panel opens over the chart. It closes with <strong>Esc</strong> or a click elsewhere. You can
        also pin it beside the chart with its pin.
      </li>
      <li>
        <strong>Run sweep</strong> and <strong>Cancel</strong> are in the bar above the chart, right after
        the measurement's name.
      </li>
      <li>
        The <strong>results drawer</strong> is under the chart. Its tabs are <strong>Live sweep</strong>,
        <strong>Noise modulation</strong>, <strong>Readouts</strong>, <strong>Annotations</strong>,
        <strong>Notes</strong> and <strong>History</strong>.
      </li>
    </ul>

    <h3>The three rows above the chart</h3>
    <table>
      <tbody>
        <tr>
          <td>Top row</td>
          <td>
            The run: its state, the point being measured, a progress bar and how long is left. On the
            right it shows the time left and the generator level, for example <code>gen −12.34 dBV</code>.
          </td>
        </tr>
        <tr>
          <td>Second row</td>
          <td>
            <ul>
              <li>
                <strong>THD</strong>, <strong>THD+N</strong> and <strong>SINAD</strong> at the selected
                point. Each ends with where it sits on the x axis, for example <code>@ 1.91 V</code>.
              </li>
              <li>
                <strong>Max</strong>, the maximum output of the sweep, for example
                <code>Max 395 mW @ 1 % THD+N</code>. See "Maximum output" below.
              </li>
              <li>
                The <strong>%</strong> / <strong>dB</strong> / <strong>SINAD</strong> /
                <strong>Gain dev.</strong> switch.
              </li>
              <li><strong>Autofit</strong> and <strong>Set axis</strong>.</li>
              <li>The zoom buttons.</li>
              <li>
                <strong>View</strong>, with thick lines, data points, Autofit when measurement done and the
                maximum output switch.
              </li>
              <li>Full screen.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Third row</td>
          <td>
            After <strong>Show</strong> come <strong>L</strong> and <strong>R</strong>. Then come a chip per
            trace, in its line colour, and a chip per stored result, in its dash. Each chip starts with a sample of
            its line, which changes its colour or style. See <em>Line colours</em> on
            <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The selected point is the one being measured while the sweep runs. Afterwards it is the one under the
      cursor, or the one you pinned. These rows are shortcuts to the same settings as the Display panel. The
      two always agree. With two channels, each chip starts with <strong>L</strong> or <strong>R</strong>.
    </p>
    <p>
      An amber <strong>▲</strong> or <strong>▼</strong> in the corner of the plot means a trace has
      values off the window. Use <strong>Autofit</strong> to bring them into view.
    </p>

    <h2>Sweep settings</h2>
    <p>
      Open <strong>Sweep</strong> in the icon rail. Every box is disabled while a sweep runs. Defaults are
      for a new measurement.
    </p>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Frequency (Hz)</td>
          <td>
            <p>The one frequency every point is measured at. The default is 1000.</p>
            <ul>
              <li>Use 1 kHz for a comparable number.</li>
              <li>Use a low frequency, near the bottom of the band, where an output transformer saturates first.</li>
              <li>
                The lowest frequency is five bins of the analysis, 7.3 Hz. Below that the fundamental
                overlaps its own second harmonic.
              </li>
              <li>The highest is 98 % of Nyquist (half the sample rate), 94 kHz at 192 kHz.</li>
              <li>The sweep moves the tone onto the nearest exact FFT bin and plays that.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Level mode</td>
          <td>
            <p>Where the ladder's two ends are given. There are three choices.</p>
            <ul>
              <li><strong>Generator voltage</strong> steps the drive itself. It is the default.</li>
              <li>
                <strong>DUT output voltage</strong> and <strong>DUT output power</strong> step the level at the
                DUT's <em>output</em>. An example is "10 mW to 2 W into 8 Ω", the way a datasheet draws
                THD against power.
              </li>
              <li>In the two output modes the sweep searches the generator level of every point.</li>
            </ul>
            <p>
              See <em>Sweeping at the DUT's output</em> below.
            </p>
          </td>
        </tr>
        <tr>
          <td>Start (V) / End (V)</td>
          <td>
            <p>In generator mode, the generator voltage range. The sweep steps upward from Start.</p>
            <ul>
              <li>The defaults are 0.001 V and 1 V.</li>
              <li>Start must be at least 1 mV.</li>
              <li>
                End may not exceed the bench's top output range. That is 7.9 V on a QA403. A red line
                under the boxes says so if it is too high.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Start / End and Unit (output modes)</td>
          <td>
            <p>
              The DUT-output range. In output-voltage mode the unit is <strong>dBV</strong>, <strong>V</strong>
              or <strong>mV</strong>. In output-power mode the boxes are called <strong>Start power</strong>
              and <strong>End power</strong>. The unit is <strong>W</strong> or <strong>mW</strong>.
            </p>
            <ul>
              <li>The generator ceiling does not apply here. What bounds the run is what the DUT can reach.</li>
              <li>
                Each output mode keeps its own pair and its own unit. Switching mode brings back what that
                mode was last set to.
              </li>
              <li>
                A new measurement starts on 0.01 V to 10 V in voltage mode. In power mode it starts on 0.01 W to 2 W.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>
            <p>
              Points per doubling of the quantity the ends are in. The default is 5. The range is 1 to 48.
            </p>
            <ul>
              <li>In the voltage modes it is per doubling of voltage, 6 dB a step.</li>
              <li>In output-power mode it is per doubling of <em>power</em>, 3 dB a step.</li>
              <li>Raise it to resolve the knee finely. The estimate underneath updates as you type.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>
            How many records are averaged before a point is recorded. The default is 4. The range is 1 to 64.
            More averages lower each reading's own noise. They cost time in proportion.
          </td>
        </tr>
        <tr>
          <td>Load (Ω)</td>
          <td>
            The amplifier's load. It is always needed here, because the chart's output-power axis is worked
            out from it. Every other screen's power figures share it. It must be above 0.
          </td>
        </tr>
        <tr>
          <td>Analyse: L, R</td>
          <td>Which inputs are analysed at each point. Left is on by default.</td>
        </tr>
        <tr>
          <td>Bandwidth</td>
          <td>
            <p>
              The band this sweep's noise figures are read over: the <strong>noise floor</strong>,
              <strong>THD+N</strong> and <strong>SNR</strong> traces, and nothing else. Choose
              <strong>20 Hz &ndash; 20 kHz</strong>, <strong>20 Hz &ndash; 80 kHz</strong> or
              <strong>Custom</strong>. Custom shows two boxes for the edges.
            </p>
            <ul>
              <li>
                It does <em>not</em> bound the harmonics, unlike the same control on the FFT screen. A sweep
                measures those up to Nyquist. Bounded at 20 kHz, every harmonic of a tone above about 7 kHz would be out of band. THD would then read exactly zero.
              </li>
              <li>So THD, D2&ndash;D5 and D6+ do not move when you widen it. The three band figures do.</li>
              <li>
                A harmonic stops counting toward THD+N once it leaves the band. This sweep holds one
                frequency, so that is a fixed offset, not a step. Above 10 kHz the second harmonic is out
                of the 20 kHz band. Above 6.7 kHz the third is out. Widen the band to 20 Hz &ndash; 80 kHz
                to keep them in.
              </li>
              <li>
                The lower edge is held clear of DC. A window spreads the input's DC offset over its own main lobe. So a band cannot start closer than a few bins from 0 Hz. At this sweep's
                1.465 Hz bins that costs nothing. 20 Hz is bin 14 of the 131072-point FFT.
              </li>
              <li>
                It is this sweep's own setting. It is saved and restored with the measurement. Before
                2026-10-14 a sweep used whatever band the FFT screen had been left on. No stored result could
                say which.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Measure noise floor first</td>
          <td>
            <p>
              On by default. It captures a generator-off record for each pair of input and output range the sweep uses. That
              gives the residual that the distortion traces sit above. See the note under
              <em>Zooming</em> on why there can be more than one.
            </p>
          </td>
        </tr>
        <tr>
          <td>Stop when THD exceeds … %</td>
          <td>
            <p>
              Ends the sweep as soon as a measured channel reads more than this THD. Off by default. The
              box holds 1 % until you change it, and it may not be 0.
            </p>
            <ul>
              <li>
                The point that crossed the threshold is kept. It is the one that says where the amplifier gave
                up. So the DUT is driven one step past the figure.
              </li>
              <li>The threshold is saved with the measurement type and with every result.</li>
              <li>A single flagged point does not trip it. Two flagged points in a row do.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Only from level</td>
          <td>
            <p>
              Shown while the threshold is armed. The threshold is tested only from this level up. The level is in the quantity of the sweep's own ends. That is generator volts in generator mode, and the output unit in the two output modes.
            </p>
            <ul>
              <li>
                The points below it are measured and kept as usual. They cannot end the sweep.
              </li>
              <li>
                Why: at the bottom of a wide sweep the THD figure is limited by noise. It can read high long
                before the DUT is anywhere near giving up. That would stop the run on its first point.
              </li>
              <li>Each level mode keeps its own floor. Empty tests every point.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Rest between points (s)</td>
          <td>
            <p>
              Seconds the generator is <em>silenced</em> before every point after the first. An amplifier and
              its load can then cool between levels. The default is 0, which is no rest. The most is 600.
            </p>
            <ul>
              <li>It is worth it on a power sweep into a dummy load, where the top points are hard work.</li>
              <li>The status line reads <strong>Resting</strong> meanwhile.</li>
              <li>
                The capture delay still applies after the rest, as after any change of stimulus. The estimate
                includes the rests.
              </li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The foot of the panel states the analysis: <code>Analysis: 192 kHz · 131072 points · 1.465 Hz per bin</code>.
      It also shows two badges: <strong>≈ N points</strong> and the time the whole sweep will take. A red line
      above the badges says why a run cannot start, for example a missing load.
    </p>
    <p>
      There is no resolution choice on this screen. Every point is analysed at a fixed 192 kHz and 131072
      points. A bench without 192 kHz uses the same 1.465 Hz bin width at a rate it has. The harmonic analysis
      needs the fundamental several bins up. One frequency does not benefit from adapting anything. For the
      same reason there is no <strong>THD method</strong> choice. The method is always Conventional, because
      there is no frequency response to normalize against.
    </p>

    <h2>Sweeping at the DUT's output</h2>
    <p>
      In the two output modes each point's generator level is found on the measured output. So the x value
      of every point is a level the DUT really delivered. This is how "THD at 1 W into 8 Ω" becomes possible.
    </p>

    <h3>Before the first point</h3>
    <ol>
      <li>
        The sweep probes once, at the sweep's own frequency. It starts at <strong>−40 dBV</strong> and
        corrects upward. A DUT of unknown gain is therefore never hit with the full output while its gain is
        being found.
      </li>
      <li>
        The input range is predicted from the first target. Then it is <em>measured</em>, starting from the
        least sensitive range, as on the frequency sweep. If the DUT needs a wider range than predicted, the
        level search is repeated on it.
      </li>
      <li>
        A DUT may have so much gain that the first target needs the generator below <strong>1 mV</strong>. The run is then
        refused before anything is played. The message names the lever: set the level at the DUT's input
        instead.
      </li>
    </ol>

    <h3>At every point</h3>
    <ManualDiagram
      :chart="searchFlow"
      label="Flowchart of the level search of one point: start from the last gain, capture, stop if within 0.2 dB, otherwise correct the generator level with the measured slope and capture again, up to three captures."
      caption="The level search of one point."
    />
    <ul>
      <li>Every point starts from the gain the previous point measured.</li>
      <li>
        If it lands more than <strong>0.2 dB</strong> from its target, it is measured again. The generator
        level is corrected first. A point takes <strong>three</strong> captures at most.
      </li>
      <li>
        The correction follows how much the output actually moved for the last change of drive. It does not
        use the gain alone. Near the clip an amplifier's output barely moves however hard it is driven.
        Correcting on gain would keep a point labelled 8 W that measured 3.6 W.
      </li>
      <li>
        So points well below the knee take one capture. Points at and past it take two or three. The estimate
        allows for this.
      </li>
      <li>
        A point still off its target after three captures is kept. Its x value is the level that was
        measured.
      </li>
    </ul>

    <h3>Where the sweep ends</h3>
    <ul>
      <li>
        The sweep ends at the <strong>generator ceiling</strong>. That is the top output range, 18 dBV on a QA403.
      </li>
      <li>
        Say the DUT comes back within 80 % of a target there. The point is kept at the level it reached. The
        sweep stops after it and says so in amber. The 80 % is judged in the target's own quantity: 0.97 dB
        short for a power, 1.94 dB for a voltage.
      </li>
      <li>
        Short of 80 % the point is <strong>not kept</strong>. It is not the level asked for. The amber line
        says how far the DUT got.
      </li>
      <li>A second point at the same ceiling is never kept. It would repeat the first.</li>
    </ul>
    <p>
      The mode, the ends and the unit are saved with the measurement and with every result. The report's
      settings table names the level as DUT output.
    </p>

    <h2>Points it could not trust</h2>
    <p>After every point the sweep checks how the point was captured. It checks four things:</p>
    <ol>
      <li>No audio was lost while the record filled.</li>
      <li>The record can only hold the tone just played.</li>
      <li>The fundamental it found is that tone.</li>
      <li>The tone held steady for the whole record.</li>
    </ol>
    <p>
      The fourth check catches a dropout that no counter sees. A sound card can play a millisecond of
      silence in place of the tone and then carry on as if nothing happened. One such dropout reads THD
      ten to twenty times too high, on both inputs at once. The check follows the tone's level through
      the record. A dip of more than a fifth counts as a dropout. It needs a dropout of about one
      period of the tone to see it, so at low frequencies it only catches the longer ones.
    </p>
    <p>
      <strong>A point that fails is measured again, once.</strong> This costs nothing on an ordinary run. If it
      fails again, the sweep keeps the point and <strong>flags</strong> it:
    </p>
    <ul>
      <li>an amber ring on the chart;</li>
      <li>a star beside the channel in the readings, with the reason underneath;</li>
      <li>a <code>suspect</code> column in the CSV;</li>
      <li>a footnote in a report.</li>
    </ul>
    <p>
      The flagged point's figures are what was measured. The flag says not to lean on them.
    </p>
    <ul>
      <li>A point with no reading at all is not drawn. The line under the chart says how many there were.</li>
      <li>A channel with nothing connected costs one retake for the whole sweep, not one per point.</li>
      <li>A DUT whose level moves within every record costs one retake for the whole sweep too.</li>
      <li>A single flagged point does not trip the stop threshold. Two in a row do.</li>
    </ul>

    <h2>Reading the screen</h2>

    <h3>The Live sweep tab</h3>
    <p>
      It shows the full set of readings at the selected point, and the spectrum and waveform of that point.
      It is the same as on the frequency sweep. See
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>
      for how to pin a point and what <strong>Fit all</strong> does. These are the columns on this page:
    </p>
    <table>
      <thead>
        <tr><th>Column</th><th>What it shows</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Output voltage, Output power or Input voltage</td>
          <td>The point's place on the chart's x axis. It is named after the axis you chose.</td>
        </tr>
        <tr>
          <td>Generator</td>
          <td>
            The level the point was actually played at, in volts and dBV. In an output mode the sweep solved
            for it. This column is left out on the <strong>Input voltage</strong> axis, where the x column
            already is the generator level.
          </td>
        </tr>
        <tr>
          <td>THD, D2 … D6+</td>
          <td>The distortion figures, in the unit chosen. They are on a second line.</td>
        </tr>
        <tr>
          <td>Magnitude</td>
          <td>The gain at this point, in dB: the measured fundamental less the generator level.</td>
        </tr>
        <tr>
          <td>Power</td>
          <td>The output power into the load, in mW, with the load named beside it, for example <code>mW (8 Ω)</code>.</td>
        </tr>
        <tr>
          <td>Noise floor</td>
          <td>The generator-off residual of the input and output range this point was captured on.</td>
        </tr>
        <tr>
          <td>THD+N, SNR, SINAD</td>
          <td>The band figures. SNR and SINAD are always in dB, counting upward.</td>
        </tr>
      </tbody>
    </table>
    <p>
      A stored run names its own load beside the power. A 4 Ω run is never read against an 8 Ω label.
    </p>
    <p>
      The spectrum and waveform previews earn their keep here. At the knee they show the waveform flattening.
      That is the difference between a real clipping measurement and a number that merely got large.
    </p>

    <h3>Maximum output</h3>
    <p>
      The sweep reads the highest output the DUT gives before its distortion passes a limit you set. That is
      the figure an amplifier's power rating means, for example <em>8 W at 1 % THD+N</em>. You do not have
      to read it off the chart by eye.
    </p>
    <ul>
      <li>
        It is shown in three places: the <strong>Max</strong> chip on the chart's second row, a diamond on
        the chart where the trace crosses the limit, and a table at the top of the
        <strong>Live sweep</strong> tab.
      </li>
      <li>
        The table has a row for each channel of each run on the chart, stored results included. Each row
        gives the <strong>Power</strong> into the load, the <strong>Output</strong> voltage and the
        <strong>Drive</strong>: the generator level that produced it, which is the input sensitivity for
        that output.
      </li>
      <li>
        The diamond is filled for the live sweep, with the power written beside it and a dotted line down to
        the axis. A stored run's diamond is hollow.
      </li>
      <li>
        The point is worked out between the two measured points either side of the limit. Fewer steps per
        octave still give a figure, but a less exact one.
      </li>
    </ul>
    <p>Three things can happen:</p>
    <table>
      <tbody>
        <tr>
          <td>A figure</td>
          <td>The trace crossed the limit. This is the maximum output.</td>
        </tr>
        <tr>
          <td>A figure after <code>≥</code></td>
          <td>
            The sweep ended before the limit was reached, for example <code>≥ 1.25 W</code>. The DUT can give
            at least this much. Raise the sweep's end level to find the real figure.
          </td>
        </tr>
        <tr>
          <td><code>—</code></td>
          <td>
            The distortion never got below the limit, so there is nothing to read. Usually the limit is lower
            than the noise: at low level THD+N is the analyzer's noise, not the DUT's distortion.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The search starts at the cleanest point and looks upward from there. So the high THD+N at the bottom of
      a sweep, which is only noise, is never taken for the limit. An amber <code>*</code> on a row means the
      figure is a lower bound, or that a point either side of it was flagged.
    </p>

    <h3>Gain linearity</h3>
    <p>
      <strong>Gain dev.</strong> on the units switch draws how far the DUT's gain moves as the level
      rises, in dB. It is the <strong>Magnitude</strong> trace measured from a reference, on an axis of its
      own, so that a change of a tenth of a dB is easy to see.
    </p>
    <ul>
      <li>
        <strong>0 dB is the DUT's small-signal gain</strong>: the gain most of the sweep agrees on. In
        detail, it is the middle value of the largest group of points whose gains are within 0.1 dB of
        each other. That is the flat stretch between the noisy bottom of the sweep and the knee.
      </li>
      <li>
        Each channel and each stored run is measured from its own reference. So two runs are compared by
        their shape, not by their gain. The <strong>Magnitude</strong> trace on the dB axis still shows the
        gain itself.
      </li>
      <li>
        A DUT that compresses drops below 0 dB at the knee. A compressor drops at its threshold. A
        converter with a low-level error moves away from 0 dB at the bottom of the sweep.
      </li>
      <li>
        The maximum output diamond sits on this trace too. Its height is how much the gain had fallen
        when the distortion reached the limit. A report prints this figure as
        <strong>Gain change at max output</strong>.
      </li>
      <li>
        The chip on the chart's second row reads the deviation at the selected point, for example
        <code>Gain dev. -0.87 dB @ 2.83 V</code>.
      </li>
      <li>
        The readings table stays in percent on this axis, as it does on SINAD. Nothing extra is measured:
        the figure comes from the gain each point already has.
      </li>
    </ul>

    <h3>The Noise modulation tab</h3>
    <p>
      <strong>Noise modulation</strong> is a noise floor that moves with the signal. An undithered converter
      does it, because its error follows the waveform. So does a class-B stage around its crossover, or a
      compander that lifts the floor behind a loud note. A plain noise measurement with no signal cannot see
      it.
    </p>
    <p>
      This tab reads it off the sweep you already ran. At every level the noise is read in each
      one-third-octave band from 20 Hz to 20 kHz. The tone and every harmonic of it are cut out first, so the
      DUT's ordinary distortion is not counted. A band whose noise changes with the level is noise
      modulation.
    </p>
    <table>
      <thead>
        <tr><th>Column</th><th>What it shows</th></tr>
      </thead>
      <tbody>
        <tr><td>Band (Hz)</td><td>The band's centre: 20, 25, 31.5 … 20k.</td></tr>
        <tr>
          <td>Lowest, Highest (dBV)</td>
          <td>The quietest and the loudest the band read across the levels. Hover over one to see the output level it was read at.</td>
        </tr>
        <tr><td>Spread (dB)</td><td>Highest less lowest: how far the band moved.</td></tr>
        <tr>
          <td>Scatter (dB)</td>
          <td>
            How far the band would move from noise alone, across this many levels. A narrow band holds only a
            few FFT bins, so it scatters a lot. A spread at or below the scatter is not a finding, and its row is
            grey.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The line above the table gives the largest spread that is above its scatter, and its band. With none,
      it says so.
    </p>
    <ul>
      <li>
        <strong>Use a low tone.</strong> 41 Hz is usual. Its harmonics are close together, so the cuts are
        small and most bands stay clear. The band the tone itself is in has no reading.
      </li>
      <li>
        <strong>Hold the input range.</strong> The analyzer's own floor steps with its input range. The tab
        compares only the levels on the range most of them used, and says how many it left out. Set
        <strong>Ranging</strong> to <strong>Manual</strong> on the range that suits the top level to use every
        level.
      </li>
      <li>Flagged points are left out too.</li>
      <li>
        The bands arrive with the finished run, not point by point. While a sweep runs the tab says so.
      </li>
      <li>
        A stored result drawn on the chart gets its own block, under the live run's. A report prints the line
        and the bands above the scatter, under <strong>Noise modulation</strong>.
      </li>
    </ul>
    <p>
      On the simulator, a 41 Hz sweep from 3 mV to 1 V reads no modulation through the
      <strong>Straight wire</strong>. Through the <strong>12-bit (undithered)</strong> model it reads about
      17 dB, rising toward the top bands.
    </p>

    <h3>The Readouts tab</h3>
    <ul>
      <li>
        It is the FFT screen's tab of large tiles. See
        <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>,
        "The Readouts tab".
      </li>
      <li>It opens on four tiles: <strong>THD %</strong>, <strong>THD+N %</strong>, <strong>Freq Hz</strong> and <strong>RMS Volts</strong>.</li>
      <li>
        While the sweep runs, the tiles read the record being measured. Afterwards they follow the chart's
        cursor, or the point you pinned.
      </li>
      <li>Each tile has a sparkline (a tiny line chart) across the sweep's points.</li>
    </ul>

    <h3>The History tab</h3>
    <p>
      <strong>History</strong> has one row per stored result. The eye on a row draws that result on the chart,
      in its own dash. See
      <button type="button" class="manual-link" @click="showPage('saving')">Saving results</button>.
      The row's headline reads like <code>ch0 THD 0.123 %</code>. A <strong>SIM</strong> chip marks an
      imported simulation. A <strong>SUSPECT</strong> chip marks a result with flagged points. Its tooltip
      gives the reasons. The <strong>⋯</strong> menu of each row has Edit, CSV, Report and Delete.
    </p>
    <p>
      A stored sweep is only drawn on the screen of its own kind. A THD-vs-frequency result never appears on
      this chart.
    </p>

    <h2>Display panel</h2>
    <p>
      The Display panel is the frequency sweep's, plus one control it does not have, the <strong>X axis</strong>.
      It is in the <strong>Voltage</strong> item of the rail.
    </p>
    <table>
      <tbody>
        <tr>
          <td>Units</td>
          <td>
            <strong>%</strong>, <strong>dB</strong>, <strong>SINAD</strong> or <strong>Gain dev.</strong> It is
            the same switch as on the chart's second row. See
            <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>
            for the first three, and "Gain linearity" above for the fourth, which only this screen has. Under
            <strong>Gain dev.</strong> the Level item's range is a window in dB of deviation, +1 to −3 dB for a
            new measurement, set in tenths of a dB. <strong>Autofit</strong> fits it to the half-dB, with a little room at
            each end, and always keeps 0 dB inside it.
          </td>
        </tr>
        <tr>
          <td>Autofit when measurement done</td>
          <td>Off unless you tick it. A window you set then stays where you put it.</td>
        </tr>
        <tr>
          <td>Channels</td>
          <td><strong>L</strong> and <strong>R</strong>: which channels are drawn.</td>
        </tr>
        <tr>
          <td>Graph data</td>
          <td>
            <ul>
              <li>
                Chooses the traces: THD, D2, D3, D4, D5, D6+, <strong>Noise floor</strong>,
                <strong>THD+N</strong> and <strong>SNR</strong>.
              </li>
              <li>
                A new measurement draws THD, D2 and D3. The rest are off, so the chart stays readable.
              </li>
              <li>
                On the dB unit only, it also offers <strong>Magnitude</strong>. That is the DUT's gain at
                each level. On this screen it shows compression: the gain falls past the knee.
              </li>
              <li>Under SINAD the list shows the one row SINAD.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Maximum output</td>
          <td>
            <ul>
              <li><strong>Show maximum output</strong>: on by default.</li>
              <li><strong>At (%)</strong>: the limit, 1 % by default. Any figure from 0.001 to 100.</li>
              <li>
                <strong>Of</strong>: <strong>THD+N</strong> (the default, and what most power ratings use) or
                <strong>THD</strong>. THD leaves the noise out, so it reaches a low limit at a lower level.
              </li>
              <li>See "Maximum output" above. It is saved with the measurement and printed in a report.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Style</td>
          <td><strong>Thick lines</strong> (on by default) and <strong>Show data points</strong>.</td>
        </tr>
      </tbody>
    </table>

    <h3>The X axis</h3>
    <p>The chart's x axis has three choices. All three are views of the same measurement.</p>
    <table>
      <thead>
        <tr><th>X axis</th><th>What it plots</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Output voltage</td>
          <td>The fundamental the analyzer measured: the voltage at the DUT's output. It is the default.</td>
        </tr>
        <tr>
          <td>Output power</td>
          <td>
            That voltage into the <strong>Load (Ω)</strong>, as watts. It is the axis to quote a rated power
            from.
          </td>
        </tr>
        <tr>
          <td>Input voltage</td>
          <td>
            The generator voltage that drove the DUT. Use it to compare against a source's own limits, or when
            the DUT's gain is what you study. Both channels then share one x value.
          </td>
        </tr>
      </tbody>
    </table>
    <ul>
      <li>
        The first two are measurements. So each channel puts its points at the levels the DUT really
        delivered. The third is a setting. It lands exactly on the ladder.
      </li>
      <li>
        The title of the item and its <strong>From</strong> and <strong>To</strong> boxes follow the axis. An example is
        <strong>Output power range (W)</strong>. Each axis remembers its own window while the
        measurement is open.
      </li>
      <li>The defaults are 0.001 to 10 V for the two voltages and 0.000001 to 100 W for power.</li>
      <li>
        <strong>From</strong> may not be more than <strong>To</strong> divided by 1.5. A window narrower than
        that is not a chart.
      </li>
      <li>Saving keeps the selected axis' window. The other two open on their defaults.</li>
      <li>Changing the x axis drops a pinned point. The point's x value is no longer the same place.</li>
    </ul>

    <h3>The Level item</h3>
    <p>
      <strong>Level</strong> opens the vertical window. It is titled <strong>Distortion range (%)</strong>,
      <strong>dB range</strong> or <strong>SINAD range</strong>, after the unit. Each remembers its own window.
    </p>
    <ul>
      <li>In percent, <strong>Top</strong> is 100, 10 or 1 %. <strong>Bottom</strong> runs from 0.1 % down to 0.000001 %.</li>
      <li>The defaults are 10 % at the top and 0.00001 % at the bottom.</li>
      <li>In dB the defaults are 20 dB at the top and −160 dB at the bottom. SINAD runs 120 dB to 0 dB.</li>
    </ul>

    <h2>Zooming</h2>
    <ul>
      <li>Drag a box to zoom both axes. Zooming into the knee is the usual move. It is a small part of a sweep that spans several decades of level.</li>
      <li>
        Double-click, or press <strong>Reset zoom</strong>, to return to the window that the Level and Voltage
        items name.
      </li>
      <li><strong>Back</strong> steps out one zoom at a time.</li>
      <li>
        <strong>Set axis</strong> opens on the window on screen. <strong>Apply</strong> writes it into the
        panels, so it is kept with the measurement.
      </li>
    </ul>

    <div class="manual-note">
      <p>
        The analyzer's own noise floor depends on its input range. It differs by about 35 dB between the
        quietest range and the 24 dBV range on a QA403. So the noise trace is measured on the range each point
        was captured on.
      </p>
      <p>
        The first point on a new range is followed by a generator-off capture of that range's floor. That is
        why a sweep pauses briefly where the range steps up. It is also why the trace steps there too. That
        step is the analyzer, not the DUT. It used to be one capture before the sweep, which read low at the
        top of a wide sweep. The same is true where the output range steps up, around −4 and +6 dBV on a
        QA403.
      </p>
    </div>

    <h2>Reading it</h2>
    <p>
      The frequency sweep's reading hints do not carry over. A level sweep has its own shapes. These are the
      ones you will meet. The simulator has a DUT for each one. Its pages hold the exact figures.
    </p>
    <ul>
      <li>
        <strong>A flat floor, then a wall.</strong> Distortion is tiny until the knee. Then it climbs within a
        fraction of a volt. This is clipping. The rated power is where the trace crosses 1 %, which the
        <strong>Max</strong> chip reads for you. The waveform
        preview at the knee shows the flat tops. See
        <button type="button" class="manual-link" @click="showPage('sim-solid-state')">Solid state</button>.
      </li>
      <li>
        <strong>A hump that falls as the level rises.</strong> Distortion is <em>worst</em> at low level and
        better at full power. That is crossover distortion. See
        <button type="button" class="manual-link" @click="showPage('sim-class-ab')">Class AB</button>.
      </li>
      <li>
        <strong>A straight rising line.</strong> D2 rises 1 dB for every 1 dB of drive. That is the soft,
        smooth distortion of a single-ended stage. See
        <button type="button" class="manual-link" @click="showPage('sim-triode')">SE triode</button>.
      </li>
      <li>
        <strong>A THD+N trace that falls as the level rises, along a straight line.</strong> At low level the
        distortion is below the analyzer's noise. THD+N then just follows the noise. It falls 1 dB for every
        1 dB of level. The same noise is a smaller share of a bigger signal. You are measuring the analyzer, not the DUT. Look at
        where the THD+N trace meets the <strong>Noise floor</strong>.
      </li>
      <li>
        <strong>Gain that falls past the knee.</strong> Switch the units to <strong>Gain dev.</strong>, or turn
        on <strong>Magnitude</strong> in dB. A DUT that compresses loses gain where it clips.
      </li>
      <li>
        <strong>A gain that is flat and then bends.</strong> A compressor holds its gain up to a threshold. Above
        it the gain falls, and the Magnitude trace shows that bend. See
        <button type="button" class="manual-link" @click="showPage('sim-compressor')">Compressor</button>.
      </li>
    </ul>

    <h2>Examples from the simulator</h2>
    <p>
      These examples use the built-in simulator, so you can repeat every one of them. Put the status bar on
      <strong>Analyzer: Simulator</strong>. Leave <strong>Noise</strong> on and <strong>Hum</strong> off. Choose
      the <strong>DUT</strong> named in each example. Add a <strong>THD vs amplitude</strong> measurement.
    </p>
    <p>
      Every example changes two settings from the defaults, to keep the run short:
      <strong>Steps per octave</strong> is 3 and <strong>Averages per point</strong> is 1. Everything else is
      the default: <strong>Frequency (Hz)</strong> is 1000. <strong>Generator voltage</strong> runs from 0.001 V to 1 V. <strong>Load (Ω)</strong> is 8. Only <strong>L</strong> is on. <strong>Measure noise floor first</strong> is on.
      That is 30 points and takes about 37 seconds.
    </p>
    <p>
      The low-level figures depend on the noise the simulator draws. They change in the third digit from run
      to run. The curves keep their shape.
    </p>

    <h3>The Sweep panel</h3>
    <ManualShot
      shot="thd-amp-panel"
      :width="1030"
      :height="880"
      alt="The Sweep panel open over the chart. Frequency 1000 Hz, Generator voltage, Start 0.001 V, End 1 V, 3 steps per octave, 1 average per point, load 8 ohm, L on and R off, with the estimate of 30 points and 37 seconds."
      caption="The Sweep panel with the two changed settings. The foot shows 30 points and 37 s."
    />
    <p>
      Open it with <strong>Alt+1</strong>, or press <strong>Sweep</strong> in the icon rail. The badges at the
      foot show the estimate: <strong>≈ 30 points</strong> and <strong>≈ 37 s</strong>. The run took 35
      seconds. Press <strong>Run sweep</strong> to start.
    </p>

    <h3>A clipping amplifier: a floor, then a wall</h3>
    <ManualShot
      shot="thd-amp-clip"
      :width="1354"
      :height="1034"
      alt="THD against output voltage for the solid-state DUT. THD+N falls in a straight line from about 1 percent at 1 millivolt. THD sits near 0.001 percent, then climbs almost vertically at 0.7 volt. A dashed line marks the pinned point at 757 millivolts."
      caption="Solid state (clips at −3 dBV). THD, D2 and D3 are the defaults. Noise and THD+N are switched on."
    />
    <p>
      <strong>DUT: Solid state (clips at −3 dBV).</strong> I switched on <strong>Noise</strong> and
      <strong>THD+N</strong> in the legend row above the plot. Then I clicked the chart at about 0.75 V to pin
      a point.
    </p>
    <ul>
      <li>
        <strong>The wall.</strong> At 621 mV THD is 0.00078 %. At 757 mV it is 4.31 %. The knee sits between
        those two points. At the top point, 1 V from the generator, the output is 818 mV and THD is 13.4 %.
      </li>
      <li>
        <strong>The floor.</strong> Below the knee THD stays between 0.0001 % and 0.03 %. It is jagged
        because it is mostly the analyzer's noise, not distortion.
      </li>
      <li>
        <strong>The noise-limited slope.</strong> THD+N is 0.900 % at 1 mV. It falls in a straight line to
        0.00163 % at 621 mV. That is 54.8 dB lower for 55.9 dB more level: about 1 dB per dB. The teal
        <strong>Noise</strong> trace runs parallel. The DUT adds nothing here. You are reading the analyzer.
      </li>
      <li>
        <strong>The kind of distortion.</strong> At the pinned point D3 is 3.42 % and D5 is 2.32 %, and D2 is
        0.000003 %. The clipper is symmetric, so only odd harmonics appear.
      </li>
      <li>
        <strong>The gain.</strong> The Magnitude column reads −0.35 dB at the pinned point and −1.74 dB at
        the top. Before the knee it reads 0.00 dB.
      </li>
    </ul>
    <p>
      The three chips above the plot read the pinned point: <strong>THD 4.31 %</strong>,
      <strong>THD+N 4.32 %</strong> and <strong>SINAD 27.3 dB</strong>, each <code>@ 757 mV</code>. To quote a
      rated power, read where THD crosses 1 %. That is between 621 mV and the pinned point.
    </p>

    <h3>The same run against power, as SINAD</h3>
    <ManualShot
      shot="thd-amp-sinad"
      :width="1354"
      :height="1034"
      alt="SINAD in dB against output power for the same run. The trace rises steadily to about 96 dB near 48 milliwatts, then falls almost vertically to 17.5 dB at 83.7 milliwatts."
      caption="The same data: X axis Output power, units SINAD."
    />
    <p>
      Nothing was measured again. I opened the <strong>Voltage</strong> item (Alt+3) and set
      <strong>X axis</strong> to <strong>Output power</strong>. Then I pressed <strong>SINAD</strong> in the
      <strong>%</strong> / <strong>dB</strong> / <strong>SINAD</strong> switch.
    </p>
    <ul>
      <li>
        SINAD climbs from 40.9 dB at 1 mV to 95.8 dB at 48 mW. That is the noise-limited slope turned over.
        Higher is better.
      </li>
      <li>
        Past the knee SINAD collapses. The last chip reads <code>SINAD 17.5 dB @ 83.7 mW</code> and
        <strong>THD 13.38 %</strong>. The run ends at 83.7 mW, because the generator tops out at 1 V.
      </li>
      <li>
        The default power window runs from 0.000001 W to 100 W. The data fill only the middle. Press
        <strong>Autofit</strong> to frame them.
      </li>
    </ul>

    <h3>Crossover distortion: worst at low level</h3>
    <ManualShot
      shot="thd-amp-classab"
      :width="1354"
      :height="964"
      alt="THD against output voltage for the Class AB DUT. THD and D3 rise to a hump of about 3.4 percent near 27 millivolts, then fall in a straight line to 0.0015 percent at 1 volt. THD+N lies above them at the left and at the right."
      caption="Class AB (crossover). The opposite of a clipping curve."
    />
    <p>
      <strong>DUT: Class AB (crossover).</strong> Same settings, with Noise and THD+N switched on.
    </p>
    <ul>
      <li>
        <strong>A hump.</strong> THD is 0.033 % at the bottom, rises to <strong>3.45 %</strong> at an output of
        26.6 mV, and then falls. At 1 V it is <strong>0.00152 %</strong>. At full power the amplifier measures
        beautifully. At low level it does not.
      </li>
      <li>
        <strong>The cause.</strong> A fixed notch of gain around zero costs a small signal a larger share of
        its cycle. Below the peak the whole signal fits inside the notch, where the stage is merely linear at
        reduced gain.
      </li>
      <li>
        <strong>The gain shows it.</strong> Magnitude reads −1.93 dB at the bottom. It rises to 0.00 dB by about
        117 mV.
      </li>
      <li>
        <strong>THD+N.</strong> At the far left THD+N (1.15 %) is far above THD, because noise dominates. From
        about 10 mV to 100 mV the two are nearly the same. At the right THD+N is above THD again. It is 0.00395 %
        against 0.00152 %, because the noise floor now exceeds the distortion. That is a SINAD of 88.0 dB at 1 V.
      </li>
      <li>D3 follows THD all the way. D2 is zero. The notch is symmetric.</li>
    </ul>
    <p>
      See
      <button type="button" class="manual-link" @click="showPage('sim-class-ab')">Class AB</button>
      for the model.
    </p>

    <h3>Soft distortion: a straight rising line</h3>
    <ManualShot
      shot="thd-amp-triode"
      :width="1354"
      :height="1034"
      alt="THD against output voltage for the SE triode DUT. THD and D2 rise in a straight line from about 0.008 percent at 10 millivolts to 0.72 percent at 1 volt. D3 rises more steeply, reaching 0.1 percent at 1 volt. THD+N falls and meets them near 0.1 volt."
      caption="SE triode. D2 and THD overlap above 0.1 V."
    />
    <p>
      <strong>DUT: SE triode.</strong> Same settings, with Noise and THD+N switched on.
    </p>
    <ul>
      <li>
        <strong>No knee.</strong> Distortion rises all the way to the top. At the last point (997 mV)
        THD is <strong>0.716 %</strong>, THD+N 0.716 % and SINAD 42.9 dB.
      </li>
      <li>
        <strong>D2 dominates.</strong> It is 0.709 % of the 0.716 %. A single-ended stage makes mostly
        second harmonic.
      </li>
      <li>
        <strong>The slopes.</strong> From 117 mV to 997 mV the level rises 18.6 dB. D2 rises from 0.0830 % to
        0.709 %, which is 18.6 dB. That is 1 dB per dB. D3 rises from 0.00131 % to 0.100 %, which is 37.7 dB.
        That is 2 dB per dB.
      </li>
      <li>
        <strong>Where it meets the noise.</strong> THD+N falls with level and THD rises. They meet near 0.1 V.
        Below that you measure noise. Above it you measure distortion.
      </li>
    </ul>
    <p>
      See
      <button type="button" class="manual-link" @click="showPage('sim-triode')">SE triode</button>
      for the model.
    </p>

    <h3>Sweeping at the DUT's output</h3>
    <ManualShot
      shot="thd-amp-output-power"
      :width="1354"
      :height="1060"
      alt="THD against output power for the solid-state DUT, with an amber message above the chart saying the DUT reached only 101 milliwatts of the 156 milliwatts asked for. THD is low up to about 60 milliwatts, then climbs steeply to 41 percent at 101 milliwatts."
      caption="DUT output power, 5 mW to 200 mW into 8 Ω, drawn against output power. The amber line is the stop message."
    />
    <p>
      <strong>DUT: Solid state (clips at −3 dBV).</strong> In <strong>Sweep</strong>, set
      <strong>Level mode</strong> to <strong>DUT output power</strong> and <strong>Unit</strong> to
      <strong>mW</strong>. Type <strong>Start power</strong> 5 and <strong>End power</strong> 200. After the
      run, open <strong>Voltage</strong>, set <strong>X axis</strong> to <strong>Output power</strong> and press
      <strong>Autofit</strong>. It took 30 seconds.
    </p>
    <ul>
      <li>
        <strong>The points sit where you asked.</strong> The first point is 5.00 mW. The ladder then climbs in
        steps of about 1 dB. THD is 0.00018 % at 5 mW and 0.00093 % at 58.5 mW. Below the knee each point takes one
        capture.
      </li>
      <li>
        <strong>The search near the knee.</strong> Past 58.5 mW the output barely follows the drive, so the search
        takes extra captures per point. THD is 4.81 % at 72.5 mW, 21.2 % at 91.2 mW and 41.4 % at 100.8 mW.
      </li>
      <li>
        <strong>The generator climbs to get there.</strong> It plays −3.3 dBV at 58.5 mW. It needs +15.5 dBV for
        100.8 mW, where the Magnitude column reads −16.38 dB.
      </li>
      <li>
        <strong>The stop.</strong> The sweep ended on the 15th of 16 targets. The amber line says the DUT reached only 101 mW of the 156 mW asked
        for (64.6 %). The generator was at its 18 dBV ceiling. That is short of 80 %, so that point is not kept. The chart shows 14 points.
      </li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>The generator went up to +15.5 dBV, almost 6 V rms, to drive this DUT.</strong>
        <strong>A real amplifier driven that hard is at risk. Set the End level to what the DUT can take.</strong>
      </p>
    </div>

    <h3>Stop when THD exceeds</h3>
    <ManualShot
      shot="thd-amp-stop"
      :width="1354"
      :height="1060"
      alt="The solid-state THD run, ending at 757 millivolts, with an amber line above the chart saying the sweep stopped at 0.788 volts rms because THD of 4.305 percent exceeded 1 percent."
      caption="Stop when THD exceeds 1 %. The sweep keeps the point that crossed."
    />
    <p>
      <strong>DUT: Solid state (clips at −3 dBV).</strong> Switch on <strong>Stop when THD exceeds</strong> and
      leave the box at 1 %. Leave <strong>Only from level</strong> empty.
    </p>
    <ul>
      <li>
        The sweep ended after point 29 of 30. The amber line reads <em>Stopped at 0.788 Vrms: THD 4.305 % on L
        exceeded 1 %.</em>
      </li>
      <li>
        The 0.788 V is the <em>generator</em> level of that point, which was −2.07 dBV. The point's own output
        is 757 mV. The chart shows 29 points.
      </li>
      <li>
        The point that crossed the threshold is kept. The top level, 1 V, was never played. The DUT was driven
        one step past 1 %.
      </li>
    </ul>

    <h3>Only from level</h3>
    <ManualShot
      shot="thd-amp-from"
      :width="1354"
      :height="962"
      alt="The Class AB run, all 30 points, finished with no stop message. THD rises to a hump of about 3.4 percent near 27 millivolts and then falls to 0.0015 percent at 1 volt."
      caption="Class AB with Stop when THD exceeds 1 % and Only from level 0.1 V. No stop."
    />
    <p>
      <strong>DUT: Class AB (crossover).</strong> Switch on <strong>Stop when THD exceeds</strong> and leave it at
      1 %. Type <strong>0.1</strong> in <strong>Only from level</strong>. The unit beside the box is V.
    </p>
    <ul>
      <li>
        The sweep ran all 30 points and finished. There is no amber stop line.
      </li>
      <li>
        THD is over 1 % at low level on this DUT. Without the floor the sweep would have stopped at the point
        played at 10.8 mV. There THD reads 1.46 %.
      </li>
      <li>
        From 0.1 V up the worst THD is 0.553 %. So the threshold is never tripped. The hump is a property of
        crossover distortion, not a sign that the amplifier gave up.
      </li>
    </ul>

    <h3>The results drawer</h3>
    <ManualShot
      shot="thd-amp-drawer"
      :width="1354"
      :height="295"
      alt="The Live sweep tab. A table of readings for the point at 757 millivolts, with the spectrum and the waveform of that point on the right. The waveform has flat tops."
      caption="Live sweep, with the point at 757 mV pinned (solid-state run)."
    />
    <p>
      I pinned the point by clicking the chart at about 0.75 V. Then I opened <strong>Live sweep</strong>. The
      column scrolls down to the drawer.
    </p>
    <ul>
      <li>
        <strong>The table.</strong> Output voltage 757 mV. Generator 788 mV (−2.07 dBV). Magnitude −0.35 dB. Power
        71.6 mW (8 Ω). Noise floor 0.000010 %. THD+N 4.32 %. SNR 48.58 dB. SINAD 27.29 dB. On a second line:
        THD 4.31 %, D2 0.000003 %, D3 3.42 %, D4 0.000003 %, D5 2.32 % and D6+ 1.20 %.
      </li>
      <li>
        <strong>The spectrum.</strong> A tall line at 1 kHz, then lines at 3, 5, 7 kHz and up. Only the odd
        harmonics are there. That is the clipping signature.
      </li>
      <li>
        <strong>The waveform.</strong> The sine has flat tops at about 1 V peak. It is clipped. This is why the
        number is believable and not just large.
      </li>
    </ul>

    <h3>The Readouts tab</h3>
    <ManualShot
      shot="thd-amp-readouts"
      :width="1354"
      :height="516"
      alt="The Readouts tab with four large tiles at the pinned point: THD % 4.30518, THD+N % 4.32126, Freq Hz 1000.488 and RMS Volts 757.1 millivolts. Each has a sparkline across the sweep."
      caption="Readouts at the pinned point. Each tile has a sparkline across the sweep."
    />
    <p>
      The line above the tiles says <em>At the pinned point · 757 mV</em>. The tiles read
      these four figures:
    </p>
    <ul>
      <li><strong>THD %</strong> 4.30518 % (−27.32 dB).</li>
      <li><strong>THD+N %</strong> 4.32126 % (−27.29 dB).</li>
      <li><strong>Freq Hz</strong> 1000.488.</li>
      <li><strong>RMS Volts</strong> 757.1 mVrms (−2.42 dBV), marked "the fundamental".</li>
    </ul>
    <p> The ringed dot on each sparkline is the pinned point. The frequency is not exactly 1000 Hz
      because the sweep moves the tone onto an exact FFT bin.
    </p>

    <h2>Importing a simulation</h2>
    <p>
      A circuit simulator can stand in for the analyzer. Use LTspice or QSPICE (a free circuit simulator).
      The History tab has an <strong>Import sim…</strong> button for this screen. See
      <button type="button" class="manual-link" @click="showPage('simulation-import')">Importing a simulation</button>
      for the full steps. What this screen needs:
    </p>
    <ol>
      <li>
        Run a <code>.tran</code> (time-domain) simulation. Step the source's amplitude. For example
        <code>.step oct param amplitude 1m 500m 5</code>, with the source written as
        <code>SINE(0 {amplitude} 1k)</code>. Add <code>.param freq 1k</code>.
      </li>
      <li>Save the output node and the source node: <code>.save V(in) V(out)</code>.</li>
      <li>Press <strong>Import sim…</strong> in the History tab and choose the raw file.</li>
      <li>
        In the dialog, pick the output as the <strong>Left channel</strong> trace. Pick the source node in the
        <strong>Drive node</strong> box. It then becomes the <strong>Input voltage</strong> axis. It is not a
        second channel.
      </li>
      <li>Type the <strong>Load (Ω)</strong> on this screen first. The power axis needs it.</li>
    </ol>
    <ul>
      <li>Each run becomes one point at the level it measured. The result is one sweep, with a <strong>SIM</strong> chip.</li>
      <li>The levels must span at least 1 dB. Runs that all sit at one level are refused. Import them on FFT analysis instead.</li>
      <li>A sweep keeps each point's spectrum, so you can still click a point to see it.</li>
      <li>
        <strong>Re-analyse</strong> is not offered. A sweep stores figures, not samples. Import again to change
        the window.
      </li>
    </ul>

    <p>
      For the frequency axis at one level, see
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
        THD vs frequency
      </button>.
      For intermodulation against level, see
      <button type="button" class="manual-link" @click="showPage('imd-vs-amplitude')">
        IMD vs amplitude
      </button>.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run the sweep. How a
      tone is found and how its skirt is summed are set out in the Advanced section of
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>.
      The same code measures every point here. This section adds what the level axis changes.
    </p>

    <h3>1. The level ladder</h3>
    <p>
      The ladder is spaced evenly in log level. With ends <ManualMath tex="q_0" /> and
      <ManualMath tex="q_1" /> and <ManualMath tex="s" /> steps per octave, the number of octaves is
      <ManualMath tex="O=\max\big(1,\log_2(q_1/q_0)\big)" />. The number of steps is
      <ManualMath tex="N=\max\big(2,\lfloor sO\rfloor\big)" />. The points are
    </p>
    <ManualMath display tex="q_i=\min\!\Big(q_1,\ q_0\,2^{\,iO/N}\Big),\qquad i=0,1,\dots,N" />
    <p>
      The end is always a point. The spacing is slightly under <ManualMath tex="1/s" /> octave when the span
      is not a whole number of steps. Repeated values are removed. A span shorter than one octave would
      otherwise measure the end level several times. For 1 mV to 1 V at 5 steps per octave,
      <ManualMath tex="N=49" />, so there are 50 points.
    </p>
    <p>
      The quantity <ManualMath tex="q" /> is volts in the voltage modes and watts in the power mode. A
      doubling of <ManualMath tex="q" /> is 6.02 dB in volts and 3.01 dB in power. A level typed in dBV or mV
      is first turned into volts:
    </p>
    <ManualMath display tex="q=10^{L_{\mathrm{dBV}}/20},\qquad q=\frac{x_{\mathrm{mV}}}{1000}" />
    <p>
      A power target <ManualMath tex="P" /> into a load <ManualMath tex="R" /> becomes a voltage target
      <ManualMath tex="V=\sqrt{PR}" />, which is <ManualMath tex="L=20\log_{10}V" /> in dBV.
    </p>

    <h3>2. The level, and what is measured at each point</h3>
    <p>
      The generator plays one tone whose rms level is <ManualMath tex="L_{\mathrm{gen}}" /> dBV. Here the
      level is just that tone's rms. The sine-equivalent level of the IMD sweep, the sine with the same peak as
      a tone pair, reduces to it for one tone. The tone itself is moved onto an exact FFT bin first, so it
      leaks nothing onto the harmonic bins.
    </p>
    <p>
      The analysis finds the fundamental voltage <ManualMath tex="V_1" /> as in the frequency sweep. Three
      quantities are then worked out for the point. They are the gain, the power and the noise figure:
    </p>
    <ManualMath display tex="G=20\log_{10}V_1-L_{\mathrm{gen}}\ [\mathrm{dB}],\qquad P=\frac{V_1^{2}}{R}\ [\mathrm W],\qquad \text{noise}\ [\%]=100\,\frac{\bar V_{\mathrm{noise}}}{V_1}" />
    <p>
      The gain <ManualMath tex="G" /> is the Magnitude column. The power is the Power column and the
      <strong>Output power</strong> axis. <ManualMath tex="V_1" /> is the measured fundamental, not the
      generator setting. Output voltage on the x axis is <ManualMath tex="V_1" /> itself. The noise trace uses
      the generator-off record of the same input and output range.
    </p>

    <h3>3. THD, THD+N, SNR and SINAD</h3>
    <p>
      Let <ManualMath tex="V_n" /> be harmonic <ManualMath tex="n" />, found and floor-corrected as in the
      frequency sweep, up to Nyquist. Then
    </p>
    <ManualMath display tex="D_n=\frac{V_n}{V_1},\qquad \mathrm{THD}=\frac{\sqrt{\sum_{n=2}^{H}V_n^{2}}}{V_1},\qquad \mathrm{THD}^{2}=D_2^{2}+D_3^{2}+D_4^{2}+D_5^{2}+D_{6+}^{2}" />
    <p>
      THD+N integrates the power density <ManualMath tex="S_{xx}" /> over the measurement band
      <ManualMath tex="B" />, leaving out the fundamental's notch <ManualMath tex="\mathcal N" />. The notch
      runs half an octave either side of the fundamental. SNR also leaves out the ±3 bins around each
      harmonic, <ManualMath tex="\mathcal H" />:
    </p>
    <ManualMath display tex="\mathrm{THD{+}N}=\frac{\sqrt{\sum_{k\in B\setminus\mathcal N}S_{xx}(f_k)\,\Delta f}}{V_1},\qquad \mathrm{SNR_{dB}}=20\log_{10}\frac{V_1}{\sqrt{\sum_{k\in B\setminus(\mathcal N\cup\mathcal H)}S_{xx}(f_k)\,\Delta f}}" />
    <ManualMath display tex="\mathrm{SINAD_{dB}}=-20\log_{10}(\mathrm{THD{+}N})" />
    <p>
      Percent is <ManualMath tex="100\,D" />. The dB unit is <ManualMath tex="20\log_{10}D+G" />, with
      <ManualMath tex="G" /> the point's own gain. So on this screen the dB traces are gain-compensated, as on
      the frequency sweep.
    </p>
    <p>
      <strong>Why a noise-limited trace falls at 1 dB per dB.</strong> When the harmonics are below the floor,
      THD+N is almost only noise. With a fixed noise voltage <ManualMath tex="V_{N}" />:
    </p>
    <ManualMath display tex="\mathrm{THD{+}N}\approx\frac{V_N}{V_1},\qquad 20\log_{10}\mathrm{THD{+}N}=20\log_{10}V_N-20\log_{10}V_1" />
    <p>
      A rise of 1 dB in <ManualMath tex="V_1" /> lowers THD+N by 1 dB. On a log-log chart that is a straight line
      of slope −1. A real harmonic of a nonlinearity of order <ManualMath tex="m" /> grows as
      <ManualMath tex="V_1^{m-1}" /> against the fundamental. So D2 of a square-law stage rises 1 dB per dB, and
      D3 of a cubic stage rises 2 dB per dB. That is what makes the soft-distortion DUTs and the noise-limited
      region look so different.
    </p>

    <h3>4. The noise floor per input range</h3>
    <p>
      The residual trace is the mean of the per-bin rms amplitudes across the band, taken with the generator
      off, as a share of the point's fundamental:
    </p>
    <ManualMath display tex="V_k=\frac{\sqrt 2\,|X_k|}{S_1},\qquad \bar V_{\mathrm{noise}}=\frac{1}{|B|}\sum_{k\in B}V_k" />
    <p>
      The floor depends on the analyzer's input range. It also depends on the output range, because the
      DAC's own noise reaches the input. In loopback the 18 dBV output range reads about 12 dB above the
      −12 dBV one, with the generator off. So the sweep measures one floor per pair of ranges it uses. The
      generator-off capture keeps the output range the point played on. Silence alone would drop to the
      smallest output range, and until December 2026 every floor was taken there, so a loud point read
      too little noise.
      A floor is measured only once the device can no longer walk its range down. A generator-off capture is
      the one thing that makes a self-ranging device step to its most sensitive range, and no point runs at
      that floor. So on a QA403 the floor of each range is taken after the first point that lands on it. The
      range is then known and already in force, so the capture needs no range write. On a device with no ranger
      of its own, such as the simulator or a sound card, the first floor is taken before the first point. A
      point whose range has no floor yet gets no noise figure. It never gets another range's.
    </p>
    <p>
      The input range of each point is predicted from the previous point. A step of
      <ManualMath tex="\Delta L" /> dB of drive is assumed to move the output peak by the same amount. The range
      is then the larger of that prediction and the largest range already used, so it only ever moves up on the
      level axis.
    </p>
    <ManualMath display tex="\hat P_i=P_{i-1}+\big(L_i-L_{i-1}\big),\qquad R_i=\max\!\big(\operatorname{range}(\hat P_i),\ R_{i-1}\big)" />
    <p>
      Here <ManualMath tex="P" /> is the measured peak, <ManualMath tex="L" /> the generator level and
      <ManualMath tex="R" /> the input range. If the device's own ranger steps up during a capture, that is the
      prediction being low. The sweep then learns it, so the next point does not predict its way back down.
    </p>

    <h3>5. The output-referred level search</h3>
    <p>
      In the two output modes the target is <ManualMath tex="L_T" /> in dBV. A point's first guess is the
      target less the gain the previous point measured, held under the generator ceiling:
    </p>
    <ManualMath display tex="L_0=\min\!\big(L_T-G_{\mathrm{prev}},\ L_{\mathrm{max}}\big)" />
    <p>
      Each capture measures the output level <ManualMath tex="L_{\mathrm{out}}" /> at the played level
      <ManualMath tex="L_p" />. The error is <ManualMath tex="e=L_T-L_{\mathrm{out}}" />. The point is
      accepted when <ManualMath tex="|e|\le 0.2\ \mathrm{dB}" />. Otherwise the next guess is corrected by the
      slope the last two captures showed:
    </p>
    <ManualMath display tex="m=\operatorname{clamp}\!\Big(\frac{L_{\mathrm{out},k}-L_{\mathrm{out},k-1}}{L_{p,k}-L_{p,k-1}},\ 0.1,\ 2\Big),\qquad L_{k+1}=\min\!\Big(L_{p,k}+\frac{e}{m},\ L_{\mathrm{max}}\Big)" />
    <p>
      The first correction has no second capture to measure a slope from. It assumes <ManualMath tex="m=1" />,
      a linear DUT. A slope under 0.1 means the DUT is saturated: a tenth of a dB out for each dB in. The step
      then reaches the ceiling, where the reach rule decides. A slope above 2 is clamped. Otherwise a noisy
      pair of readings would read as a DUT that expands, and the step would shrink to nothing. The point is
      taken after at most three captures, the first and two corrections.
    </p>
    <p>
      <strong>The tolerance only decides how evenly the points are spaced.</strong> The x value a point is
      plotted at is the level that was measured. The 0.2 dB is tighter than the 0.5 dB of the level probe
      before the sweep, because a miss here is a visibly uneven ladder.
    </p>
    <p>
      The generator is at the ceiling when <ManualMath tex="L_p\ge L_{\mathrm{max}}" /> and <ManualMath tex="e\gt 0" />.
      The DUT counts as having reached the target if it is within 80 % of it, in the target's own quantity:
    </p>
    <ManualMath display tex="\Delta_V=-20\log_{10}0.8=1.94\ \mathrm{dB},\qquad \Delta_P=-10\log_{10}0.8=0.97\ \mathrm{dB}" />
    <p>
      The generator ceiling is the top output range less any headroom the stimulus needs, 0 for one tone. The
      lowest level a search will play is 1 mV, <ManualMath tex="-60\ \mathrm{dBV}" />.
    </p>

    <h3>6. Frequency, resolution and ranging</h3>
    <p>
      The tone's lowest frequency is five bins of the analysis. At 192 kHz with 131072 points the bin is
      <ManualMath tex="\Delta f=192\,000/131\,072=1.465" /> Hz, so
    </p>
    <ManualMath display tex="f_{\min}=5\,\Delta f=7.32\ \mathrm{Hz},\qquad f_{\max}=0.98\,\frac{f_s}{2}" />
    <p>
      The window is Hann. Every point is analysed at one fixed resolution, so the noise floor and the harmonic
      skirts are identical at every level.
    </p>
    <p>
      The stop threshold is tested on the ladder's own rung. In an output mode that is the target, not the level
      the search landed on. Below the floor in <strong>Only from level</strong> a point is kept and not tested.
    </p>

    <h3>7. When a point is retaken</h3>
    <p>
      A point is judged on four things. First, no received chunk or assembled block was dropped while the
      record filled. Second, the capture did not complete on less audio than its own stimulus could have
      delivered. Third, the fundamental found is the tone played, within 1 % or two bins. Fourth, the tone's
      level held steady: the record is mixed down by the tone's frequency and averaged over whole periods,
      at least half a millisecond, and no stretch may stray from the median level by more than a fifth.
      A point that fails any one is retaken once. A retake replaces the point. It never adds to it.
    </p>
  </div>
</template>
