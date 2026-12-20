<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// One point of one pass, from the tone going out to the point being kept. The first diamond is the
// "points it could not trust" rule. The second is the floor rule that is special to this measurement.
const pointFlow = `flowchart TD
  A["Play one tone on the aggressor"] --> B["Wait for the tone to settle"]
  B --> C["Capture and average the records"]
  C --> D["Read the tone's bin on both inputs"]
  D --> E{"Was the capture clean?"}
  E -->|No| J["Measure once more, then keep and flag"]
  E -->|Yes| F["Victim minus aggressor, in dB"]
  F --> G{"Victim within 10 dB of its own floor?"}
  G -->|Yes| H["Store the point, marked floor"]
  G -->|No| I["Store the point"]
  H --> K{"More frequencies?"}
  I --> K
  J --> K
  K -->|Yes| A
  K -->|No| L["Pass finished"]`

// Which channel is the aggressor in each Direction, and what each pass reads.
const directionFlow = `flowchart TD
  D["Direction"] --> LR["Left → right"]
  D --> RL["Right → left"]
  D --> B["Both"]
  LR --> P1["One pass: left plays, right is read"]
  RL --> P2["One pass: right plays, left is read"]
  B --> P3["Two passes: left → right, then right → left"]`

// The arithmetic of one point, in the order the Advanced section derives it.
const maths = `flowchart TD
  A["Record x<br/>Hann window w<br/>FFT"] --> B["Tone bin k of each input<br/>Level in dBV"]
  B --> C["C = victim level − aggressor level"]
  C --> D["Clamp at −200 dB"]
  A --> E["Floor F = median of the bins<br/>beside the tone"]
  E --> G["Floor mark: victim level lt F + 10 dB"]
  E --> H["Tone check: aggressor level ge F + 10 dB"]`
</script>

<template>
  <div>
    <h1>Crosstalk</h1>

    <p>
      <strong>Crosstalk</strong> is the signal that leaks from one channel into the other. This
      measurement plays a tone on one channel. It then reads how much of that tone turns up on the
      other channel. It repeats this at many frequencies and plots the result in dB against
      frequency.
    </p>
    <p>
      The channel you drive is the <strong>aggressor</strong>. The channel you leave silent is the
      <strong>victim</strong>. Whatever appears at the victim's output is the crosstalk. The chart
      quotes it relative to the aggressor's own output at the same frequency.
    </p>
    <p>
      A good stereo amplifier reads <strong>−70 dB or better</strong> through the midband. It gets
      worse towards the top of the band. There, capacitive coupling between the channels rises
      <strong>6 dB per octave</strong>.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-crosstalk')">
        the wiring diagram
      </button>
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Aggressor</td><td>The channel you drive with the generator.</td></tr>
        <tr><td>Victim</td><td>The channel you leave undriven. You measure the leak into it.</td></tr>
        <tr><td>Crosstalk</td><td>The victim's level minus the aggressor's level, in dB. A lower figure is better.</td></tr>
        <tr>
          <td>dB, dBV</td>
          <td>
            A decibel (dB) is a ratio on a log scale. dBV is a level in dB against 1 volt rms. Rms
            (root mean square) is the steady voltage that carries the same power.
          </td>
        </tr>
        <tr><td>Tone</td><td>A pure sine wave at one frequency.</td></tr>
        <tr>
          <td>FFT</td>
          <td>
            A calculation that splits a recording into the frequencies it contains. The result is a
            <strong>spectrum</strong>. See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
        <tr><td>Bin</td><td>One narrow slot of the spectrum. Its width is the sample rate divided by the FFT size.</td></tr>
        <tr><td>Record</td><td>One captured stretch of signal that is turned into one spectrum.</td></tr>
        <tr><td>Noise floor</td><td>The faint hiss every circuit makes, the analyzer included. It limits the lowest crosstalk you can see.</td></tr>
        <tr><td>Octave</td><td>A doubling of frequency. 20 Hz to 40 Hz is one octave.</td></tr>
        <tr><td>Nyquist</td><td>Half the sample rate. It is the highest frequency the analyzer can capture.</td></tr>
        <tr><td>Shorting plug</td><td>A BNC plug with the centre pin joined to the shell. It makes a short circuit.</td></tr>
        <tr>
          <td>Capacitive coupling</td>
          <td>Leakage through the tiny capacitance between neighbouring wires and tracks. It grows with frequency.</td>
        </tr>
      </tbody>
    </table>

    <h2>What it measures</h2>
    <p>At every frequency of the sweep, the app does the following:</p>
    <ol>
      <li>It plays one tone on the aggressor's generator output. The other output stays silent.</li>
      <li>It waits for the tone to settle.</li>
      <li>It captures both inputs at once and finds the tone's bin on each.</li>
      <li>It subtracts the aggressor's level from the victim's level. The answer is the crosstalk, in dB.</li>
    </ol>

    <ManualDiagram
      :chart="pointFlow"
      label="Flowchart of one sweep point: play a tone, wait, capture, read both inputs, check the capture, retake once if it was bad, then work out the crosstalk, test whether the victim is at its own floor, and store the point."
      caption="What happens at every frequency of one pass."
    />

    <p>
      Both inputs always come from one capture. So the figure does not depend on the generator
      level or on the amplifier's gain. Neither channel may clip.
    </p>

    <h3>Direction</h3>
    <p>
      The <strong>Direction</strong> setting decides which channel plays. <strong>Both</strong> runs
      two passes in one measurement. Crosstalk is rarely the same in both directions, so both
      curves land on one chart.
    </p>

    <ManualDiagram
      :chart="directionFlow"
      label="The Direction setting. Left to right plays the left channel and reads the right. Right to left plays the right channel and reads the left. Both runs the left pass first and then the right pass."
      caption="Which channel plays in each Direction."
    />

    <h2>Wiring it</h2>
    <p>
      The wiring diagram has the full cabling. These are the points that decide the result:
    </p>
    <ul>
      <li>
        <strong>Drive the aggressor from the matching generator output.</strong> Use the left output
        for the left channel, or the right output for the right channel. Only the driven channel's
        generator plays.
      </li>
      <li>
        <strong>Short the victim's input.</strong> An open input picks up the aggressor through the
        air and the cables. It then reads as crosstalk the amplifier does not have. A shorting plug
        is the honest condition. Published figures assume it.
      </li>
      <li>
        <strong>Load both outputs</strong> at the rated impedance.
      </li>
      <li>
        <strong>Take both amplifier outputs back to the matching analyzer inputs.</strong> Connect
        left to left, and right to right. The app always reads both inputs.
      </li>
    </ul>
    <p>
      One input range serves both inputs, and the aggressor's level sets it. So the victim sits far
      down that range. The noise floor of the reading is then the analyzer's own floor at that range
      and level. At −20 dBV of drive and 5 dB of headroom, roughly −110 dB is the best a loopback
      can show.
    </p>

    <div class="manual-warning">
      <p>
        <strong>
          Always load both outputs. On a valve (tube) amplifier, an unloaded output is a hazard to
          the output transformer.
        </strong>
      </p>
    </div>

    <h2>Running it</h2>
    <h3>Steps</h3>
    <ol>
      <li>Wire the amplifier. Use the wiring link at the top of this page.</li>
      <li>Open <strong>Sweep</strong> in the icon rail at the left of the screen. Its panel is titled <strong>Crosstalk sweep</strong>.</li>
      <li>Set <strong>Start (Hz)</strong>, <strong>End (Hz)</strong> and <strong>Steps per octave</strong>.</li>
      <li>Choose a <strong>Direction</strong>. Use <strong>Both</strong> for a first look.</li>
      <li>Choose a <strong>Level mode</strong>. Type the <strong>Level</strong>, or the <strong>Power</strong> in the power mode.</li>
      <li>In an output mode, type the <strong>Load (Ω)</strong>.</li>
      <li>Read the two badges at the foot of the panel: the number of points and the time. Change the settings if the time is too long.</li>
      <li>Press <strong>Run sweep</strong> in the bar above the chart.</li>
      <li>Press <strong>Autofit</strong> on the chart when the run has finished.</li>
      <li>Save the result with <strong>Save crosstalk result</strong>.</li>
    </ol>

    <h3>The buttons</h3>
    <table>
      <tbody>
        <tr>
          <td>Run sweep</td>
          <td>
            Walks the points once for each direction chosen, and stops on its own. There is no
            repeat mode. Nobody wants a run of minutes looping.
          </td>
        </tr>
        <tr>
          <td>Stop</td>
          <td>
            Ends the run early and silences the generator. It keeps every completed direction and
            the part of the current one.
          </td>
        </tr>
                <tr>
          <td>Save crosstalk result</td>
          <td>Saves the curves on screen as a new result. It is greyed out while a run is going or nothing is measured.</td>
        </tr>
        <tr>
          <td>Clear</td>
          <td>
            Clears the curves on screen. It is greyed out while a run is going. It deletes nothing
            saved to History, and it leaves the settings alone.
          </td>
        </tr>
        <tr>
          <td>Screenshot, Report…</td>
          <td>The same buttons as on every screen. See Saving results.</td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Run sweep</strong> is greyed out while the panel shows a red message. The message says
      what to change. For example, it names a start frequency that is too low.
    </p>

    <h3>How the screen is laid out</h3>
    <ul>
      <li>
        The <strong>icon rail</strong> (the strip of icons at the left edge) holds the settings.
        <strong>Sweep</strong> is under Setup. <strong>Range</strong> and <strong>Display</strong>
        are under View.
      </li>
      <li>
        Each panel opens over the chart. It closes with <strong>Esc</strong> or a click elsewhere.
        You can pin it beside the chart with its pin.
      </li>
      <li>
        <strong>Run sweep</strong> and <strong>Stop</strong> are in the bar above the chart, right
        after the measurement's name.
      </li>
      <li>
        The <strong>results drawer</strong> is under the chart. Its tabs are
        <strong>Measurements</strong>, <strong>Annotations</strong>, <strong>Notes</strong> and
        <strong>History</strong>. There is no Live sweep tab on this measurement.
      </li>
      <li>
        <strong>History</strong> has one row per stored result. The eye on a row draws that result
        on the chart.
      </li>
    </ul>
    <p>The chart card has three rows above the plot:</p>
    <table>
      <tbody>
        <tr>
          <td>Status strip</td>
          <td>
            A dot and a word for the state of the run, such as Idle, Finished or Cancelled. Then a
            thin progress bar. At the right it shows the time left and the generator level in use,
            for example <em>gen −20.00 dBV</em>. Once a run is going the time left reads, for
            example, "about 2 min left".
          </td>
        </tr>
        <tr>
          <td>Toolbar</td>
          <td>
            The readout chips at the left. At the right: <strong>Autofit</strong>,
            <strong>Set axis</strong>, the zoom buttons, <strong>View</strong> and the expand
            button.
          </td>
        </tr>
        <tr>
          <td>Legend row</td>
          <td>
            The word <strong>Traces</strong>, a chip for each direction on the chart, and a chip for
            each stored result. Each chip starts with a sample of its line. Click it to change the line
            for this measurement: a direction's colour and style, or a stored result's dash. At the right it
            says "Click to pin · drag to zoom".
          </td>
        </tr>
      </tbody>
    </table>

    <h3>A break in the audio stream</h3>
    <p>
      Every point is checked for audio lost while it was captured. A lost transfer splices the
      record and leaves every figure looking normal. A point that broke is measured again, once.
      That costs nothing when nothing breaks. If the retake breaks too, the point is kept. The
      amber line under the chart then names it. So a curve with a point you should not lean on
      tells you which one.
    </p>

    <h3>A tone that is not there</h3>
    <p>
      Every point also checks that the tone came back on the <strong>driven</strong> channel. Its
      bin has to stand <strong>10 dB</strong> above the bins beside it.
    </p>
    <ul>
      <li>
        <strong>A quiet victim is the measurement.</strong> It is never judged by this check.
      </li>
      <li>
        A silent aggressor means the amplifier channel is not connected or not on. A run read
        against it would be two floors divided by each other.
      </li>
      <li>A point with no tone is measured once more, then named on the amber line.</li>
      <li>
        Once three points have had no tone, and they outnumber the points that had one, the run
        stops. It says which input and which frequencies.
      </li>
      <li>
        It is not simply "the first three". An unplugged input still carries hum. A test point on a
        mains harmonic would read that hum as the tone.
      </li>
    </ul>

    <h3>How long it takes</h3>
    <p>
      <strong>Both</strong> is two passes over the grid. The estimate under the settings counts
      both. It also counts the range probe before the first pass. The second pass starts from the
      first pass's probe. In an output-referred mode it counts a level probe for each direction. The two channels need not have the same gain.
    </p>
    <p>
      The status strip's "about 2 min left" is measured from the points as they land. It covers
      both passes. With <strong>Adaptive resolution</strong> on, each point is weighed by its own
      record length. The bottom of the band is far slower than the top.
    </p>

    <h3>Points read at the floor</h3>
    <p>
      A good amplifier's crosstalk is often below the analyzer's own floor across much of the
      band. A point read there is the floor, not the amplifier.
    </p>
    <ul>
      <li>
        A point is a floor point when its victim reading is within <strong>10 dB</strong>
        of the floor around the tone.
      </li>
      <li>The curve keeps the value. The chart draws no special mark on the line.</li>
      <li>
        The toolbar chips, the Measurements tab and the report print the figure as
        <strong>≤ −112.0 dB (floor)</strong>. The crosstalk is no worse than that, and may be much
        better.
      </li>
      <li><strong>Worst</strong> is taken only from the points above the floor.</li>
      <li>The amber line says which points they are.</li>
    </ul>
    <p>
      One thing the mark cannot tell apart: a hum line on the victim at a test frequency. It sits
      above the floor, so it reads as crosstalk.
    </p>

    <h3>The amber line</h3>
    <p>
      The line under the chart appears the moment something is worth saying. It does not wait for
      the end of the run. It is saved with the result. So it is on the CSV's
      <code># warning:</code> line and in the report too. Under <strong>Both</strong>, each sentence
      names its direction. Besides the points above, it says two more things:
    </p>
    <ul>
      <li>An output-level probe could not reach the level you asked for.</li>
      <li>The generator clipped at some point of the run.</li>
    </ul>

    <h2>Crosstalk sweep settings</h2>
    <p>
      These controls are in the <strong>Sweep</strong> item of the icon rail. Press
      <strong>Alt+1</strong> to open the first item. The modifier key is a setting.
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
          <td>Start (Hz) / End (Hz)</td>
          <td>
            <p>The frequency range, stepped upward.</p>
            <ul>
              <li>You can type 2.5k for 2500 Hz.</li>
              <li>End must be above Start. A figure that crosses the other end is put back, with a red note.</li>
              <li>Anything above 98 % of Nyquist is dropped. The panel warns when that will cut the run short.</li>
              <li>
                Start must be at least <strong>3 bins</strong> up. Below that, a level cannot be
                read. The panel says the lowest figure.
              </li>
              <li>
                At the standard record length that is 4.4 Hz. Ask for a lower Start and the run
                raises the longest record to 2.73 s by itself. The limit then falls to 1.1 Hz.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>
            The point density, from 1 to 48. Every point is its own capture, so this is the biggest
            cost of the measurement. Read the estimate under the settings first.
          </td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>
            How many records are averaged before a point is recorded. More averages lower the noise
            of every reading. They cost time in proportion. The most is 20. Raise it when the
            victim reads close to the noise floor.
          </td>
        </tr>
        <tr>
          <td>Direction</td>
          <td>
            <ul>
              <li>
                <strong>Both (L→R, then R→L)</strong> runs two passes in one measurement. The left
                drives first, then the right. Both curves go on the chart.
              </li>
              <li><strong>Left → right</strong> drives the left channel. The right input shows the crosstalk.</li>
              <li><strong>Right → left</strong> drives the right channel. The left input shows the crosstalk.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Level mode</td>
          <td>
            <ul>
              <li><strong>Generator voltage</strong> holds the drive constant.</li>
              <li>
                <strong>DUT output voltage</strong> and <strong>DUT output power</strong> probe at 1
                kHz first. They solve for the generator level that reaches your target at the
                <em>driven</em> channel's output.
              </li>
              <li>
                Under Both, each pass solves its own level. Each pass then drives its own channel to
                the same target, so the two curves are comparable.
              </li>
              <li>The tutorial figure is taken at about 1 W.</li>
              <li>A generator level above what your bench can play is refused before the run starts.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Level / Power, Unit</td>
          <td>
            The target. Use dBV, V or mV. In the power mode, use watts (W) or milliwatts (mW). Each
            level mode remembers its own figure <em>and</em> its own unit. Switching mode brings
            back what that mode was last set to. The default is −20 dBV.
          </td>
        </tr>
        <tr>
          <td>Load (Ω)</td>
          <td>
            Shown in the two output modes. It turns watts into a target voltage. It is the same box
            that the power readings on other screens use.
          </td>
        </tr>
        <tr>
          <td>Adaptive resolution</td>
          <td>
            <ul>
              <li>
                It sizes the FFT per point, and picks the sample rate from the top of the range.
                This measurement reads only the tone, with no harmonics. So a 20 kHz run needs 48
                kHz instead of 192 kHz.
              </li>
              <li>
                Turn it off for a fixed record: 192 kHz and 131072 points where your bench has 192
                kHz. Otherwise it is the same 1.465 Hz bin at a rate your bench has.
              </li>
              <li>The line under the settings states what will be used.</li>
              <li>It is on by default.</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>

    <h3>The foot of the panel</h3>
    <ul>
      <li>
        <strong>Analysis:</strong> the sample rate, the FFT sizes and the bin widths. With adaptive
        resolution on, the largest size is at the bottom of the sweep. The smallest is at the top.
      </li>
      <li>
        <strong>≈ n points × 2</strong> is the number of frequencies per pass, times the passes.
      </li>
      <li><strong>≈ time</strong> is the whole sweep.</li>
      <li>
        An amber line appears when End is too high. It says the sweep will stop at the highest
        frequency it can reach.
      </li>
    </ul>

    <h3>Setting the level by output</h3>
    <p>
      In an output mode, the number you type is what should come <em>out</em> of the driven
      channel. The run first finds the generator level that gives it. It does this in the same way
      as the stepped sine response, on the <strong>aggressor</strong> input. The victim is 60 to 90
      dB down and would trip the probe's silence guard.
    </p>
    <ul>
      <li>
        <strong>Under Both, it solves once per direction.</strong> The two channels of an amplifier
        need not have the same gain.
      </li>
      <li>
        The run stops with a message in two cases. No signal comes back. Or the generator reaches
        its ceiling and the DUT is still short of 80 % of the target.
      </li>
      <li>
        The generator level used is on the status strip, and in the
        <strong>Measurements</strong> tab. See below.
      </li>
    </ul>
    <p>
      See <button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine</button>
      for the full rules of the level probe and the input range. They are the same here.
    </p>

    <h2>What the chart shows</h2>
    <p>
      One curve per direction, in dB, against frequency. The vertical axis is titled
      <strong>Crosstalk (dB)</strong>.
    </p>
    <ul>
      <li><strong>L→R</strong> is blue. <strong>R→L</strong> is orange.</li>
      <li>The numbers are negative. The better figure is lower on the chart.</li>
      <li>
        There is no phase, no coherence and no bandwidth reading. A crosstalk curve has none of
        those to offer.
      </li>
      <li>
        <strong>Thick lines</strong> and <strong>Show data points</strong> are both on in a new
        measurement. The dots are the measured points.
      </li>
    </ul>
    <p>
      A new measurement opens on a window of <strong>0 dB down to −120 dB</strong>. The frequency
      window is <strong>10 Hz to 100 kHz</strong>.
    </p>

    <h3>The toolbar chips</h3>
    <p>There are two chips for each direction on the chart:</p>
    <ul>
      <li>
        <strong>L→R</strong> (or R→L) with <em>at 1.00 kHz</em>. It is the measured point nearest
        1 kHz. That is the figure a specification sheet gives.
      </li>
      <li>
        <strong>L→R worst</strong> with a frequency. It is the highest point on the curve that is
        not the victim's floor.
      </li>
    </ul>
    <p>
      A chip reads <strong>≤ … dB (floor)</strong> when its point is a floor point. Before a run,
      the toolbar says "The 1 kHz and worst figures appear here once a sweep has run."
    </p>

    <h3>The Measurements tab</h3>
    <p>
      The <strong>Measurements</strong> tab of the results drawer leads with the conclusion, then has one card for each
      direction measured.
    </p>
    <ul>
      <li>
        <strong>The banner.</strong> When every reading is a floor point it is green and reads <em>No crosstalk found above the
        analyzer’s floor</em>. It says the true crosstalk is at or below the values shown, and that channel separation is at least
        so many dB everywhere measured. When some point is above the floor it is grey and names the worst figure and where it is. The
        <strong>Generator</strong> level, the aggressor's drive, is at its right. In an output-referred mode under <strong>Both</strong>,
        each direction solves its own level, and the figure there is the <em>most recent</em> pass's. A saved result records both.
      </li>
      <li>
        <strong>L → R and R → L.</strong> Each card has source and destination badges and a caption, <em>L driven, leakage read on
        R</em>.
      </li>
      <li>
        <strong>The headline</strong> is the worst point above the floor and the frequency it is at, with the separation under it.
        When every point is at the floor it is the <strong>highest bound</strong>, marked <strong>≤</strong>, and its separation is
        <strong>≥</strong>. It is not called “worst”, because a floor figure says what the analyzer can see, not what the DUT leaks.
      </li>
      <li>
        <strong>The listed points</strong> are the low end of the band, the point nearest 1 kHz and the high end, each once. A
        floor point carries the <strong>≤</strong> mark. When a direction measured no point near 1 kHz, or only two points, an amber note says so.
      </li>
      <li>
        <strong>The small plot</strong> draws the whole curve. A downward triangle is a floor point: the true value is lower. A circle
        is a measured point. A ring names the worst one. The grey band at the top is the level no point reached.
      </li>
    </ul>

    <h3>Stored results</h3>
    <p>
      Stored results draw on the chart like any other: one pair for each result, in its own dash, and in the
      colour of the channel that drove. The eye on a History row, or its chip in the legend row, shows or hides
      it. With nothing measured live, the first stored result is drawn solid, being the one you are reading.
      A saved crosstalk result exports and reports the way a response does. See
      <button type="button" class="manual-link" @click="showPage('saving')">Saving results</button>.
    </p>
    <ul>
      <li>
        A CSV has <code>freq_hz</code>, then for each direction <code>xtalk_l2r_min_db</code> and
        <code>xtalk_l2r_max_db</code> (or <code>xtalk_r2l_…</code>). The phase and coherence
        columns that follow are part of every response CSV. Ignore them here.
      </li>
      <li>
        The report's Measurements table has the columns Direction, At 1 kHz, Worst, Low end and
        High end. It prints one line under the table that says what (floor) means.
      </li>
      <li>
        The report's Settings list gives the sweep, the steps, the direction and the level. It
        also gives the resolution, the averages, the input range and the generator level of each
        direction.
      </li>
    </ul>

    <h2>Range and Display panels</h2>
    <table>
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Crosstalk range (dB): Bottom, Top</td>
          <td>
            <ul>
              <li>The vertical window. <strong>Bottom</strong> comes first, then <strong>Top</strong>. This is the one panel with that order. Crosstalk is read as "how far down".</li>
              <li>The boxes go from <strong>−200 dB to +200 dB</strong>. The step is 5 dB. The window must be at least 10 dB tall.</li>
              <li>
                The window reaches +200 dB because a crosstalk figure is a measured difference. It
                is normally negative. But an aggressor that is not driving, or a reversed
                Direction, can read +27 to +60 dB.
              </li>
              <li>A number outside the limits is pulled back to the nearest one.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Frequency range (Hz): From, To</td>
          <td>The horizontal window. Type whole hertz. You can type 2.5k. From must stay below To.</td>
        </tr>
        <tr>
          <td>Autofit when measurement done</td>
          <td>Fits both windows as a run ends. It is off in a new measurement. A chart that refits itself moves the window out from under you.</td>
        </tr>
        <tr>
          <td>Style: Thick lines, Show data points</td>
          <td>The line weight, and a dot at each measured point.</td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Autofit</strong> is on the chart's toolbar. It fits both windows to every crosstalk
      curve on the chart, stored results included. The frequency window goes to the measured span.
      The dB window goes to the curves inside it. It leaves 2 dB to spare and rounds out to 5 dB.
      It is at least 10 dB tall.
    </p>
    <p>
      <strong>Set axis</strong> types both windows at once. It opens on the window on screen. So
      zoom first and press Apply to keep the zoom. The frequency boxes round to whole hertz.
    </p>
    <p>
      The <strong>View</strong> menu holds the same line style toggles and
      <strong>Autofit when measurement done</strong> as the Display panel. They are one setting,
      not two copies.
    </p>

    <h3>Zooming</h3>
    <ul>
      <li>Drag a box to zoom, as on every response chart.</li>
      <li>Use the <strong>Back</strong> button to step back through your zooms.</li>
      <li>Double-click, or press <strong>Reset zoom</strong>, to return to the window the Range panel names.</li>
      <li>A click that does not drag pins the cursor at that frequency.</li>
    </ul>

    <h2>Examples you can repeat on the simulator</h2>
    <p>
      Every example below uses the built-in simulator, so you can get the same figures. Choose
      <strong>Simulator</strong> as the analyzer. Set the <strong>DUT</strong> to
      <strong>Straight wire</strong>. Noise is on, hum is off and the harmonic stack is on. Those
      are the simulator's defaults. Add a measurement of the kind <strong>Crosstalk</strong>. Leave
      every setting that is not named at its default. The last digit of a figure can change from run
      to run, because the simulator's noise is random.
    </p>
    <p>
      The simulator's channels are perfectly separate until you tick <strong>Crosstalk</strong> in the
      status bar. Ticked, each channel leaks into the other. The coupling is the same in both
      directions. It is −70 dB through the audio band. It rises 6 dB per octave above 6 kHz, like a
      capacitive coupling. See
      <button type="button" class="manual-link" @click="showPage('simulator')">Simulator</button>.
    </p>

    <h3>Example 1: both directions</h3>
    <p>
      Tick <strong>Crosstalk</strong> in the status bar. Open <strong>Sweep</strong> in the icon rail and
      change one setting:
    </p>
    <ul>
      <li><strong>Steps per octave:</strong> 3 (the default is 5).</li>
    </ul>
    <p>
      The rest stays at the default. That is 20 Hz to 20 kHz and <strong>Both</strong>. The level is
      <strong>Generator voltage</strong> at −20 dBV. It is 1 average per point, and
      <strong>Adaptive resolution</strong> is on.
    </p>

    <ManualShot
      shot="crosstalk-panel"
      :width="1600"
      :height="900"
      alt="The Crosstalk sweep panel open over an empty chart. Start 20, End 20000, Steps per octave 3, Averages per point 1, Direction Both, Level mode Generator voltage, Level minus 20 dBV, Adaptive resolution on. The foot of the panel reads Analysis 48 kHz, 32768 to 1024 points, 1.465 to 46.88 Hz per bin, about 30 points times 2 and about 1 minute 4 seconds. The Crosstalk box in the status bar is ticked."
      caption="The settings of example 1. Read the foot of the panel: 30 points × 2 and about 1 m 4 s."
    />

    <p>What the foot of the panel says:</p>
    <ul>
      <li><strong>48 kHz.</strong> Adaptive resolution picked the lowest rate that holds a 20 kHz tone.</li>
      <li><strong>32768–1024 points.</strong> The record is long at 20 Hz and short at 20 kHz.</li>
      <li><strong>1.465–46.88 Hz per bin.</strong> The bin width at the two ends of the sweep.</li>
      <li><strong>≈ 30 points × 2, ≈ 1 m 4 s.</strong> Thirty points in each of two passes. The run took 60.5 s.</li>
    </ul>

    <p>
      Press <strong>Run sweep</strong>. When it has finished, press <strong>Autofit</strong>.
    </p>

    <ManualShot
      shot="crosstalk-both"
      :width="1354"
      :height="842"
      alt="The crosstalk chart after a Both run. A blue L to R curve and an orange R to L curve lie on top of each other. Both are flat at minus 70 dB from 19 Hz to about 1 kHz, then climb to minus 53.2 dB at 20 kHz. The toolbar chips read L to R minus 69.9 dB at 902.3 Hz, L to R worst minus 53.2 dB at 20.0 kHz, and the same two for R to L. The status strip reads Finished, Point 60 of 60, gen minus 20.00 dBV."
      caption="Example 1: both directions, 60 points. Blue is L→R, orange is R→L."
    />

    <p>How to read it:</p>
    <ul>
      <li>
        <strong>The two curves lie on top of each other.</strong> The simulator couples both
        directions alike. A real amplifier rarely does.
      </li>
      <li>
        <strong>The curve is flat at −70 dB</strong> from 19 Hz to about 1 kHz. The points read
        −70.0 to −69.9 dB.
      </li>
      <li>
        <strong>Above about 2 kHz it climbs.</strong> It reads −69.3 dB at 2.4 kHz and −66.8 dB at 6.0 kHz.
        It reads −63.5 dB at 9.8 kHz and −57.9 dB at 15.8 kHz. At 20 kHz it reads
        <strong>−53.2 dB</strong>. That is the capacitive coupling.
      </li>
      <li>
        <strong>The 20 kHz figure depends on the sample rate.</strong> The simulator's filters are not
        pre-warped. Adaptive resolution chose 48 kHz here. Example 4 shows 192 kHz.
      </li>
      <li>
        <strong>The first point is 19.04 Hz, not 20 Hz.</strong> Every tone is moved to the nearest
        coherent bin. The bins are 1.465 Hz apart at that record length.
      </li>
      <li>
        <strong>The "1 kHz" chip says "at 902.3 Hz".</strong> It reads the measured point nearest 1
        kHz. With 3 steps per octave, that point is at 902.3 Hz. It reads −69.9 dB.
      </li>
      <li>
        <strong>The worst point is the last one.</strong> It reads −53.2 dB at 20.0 kHz. The
        status strip says <em>gen −20.00 dBV</em>. That is the generator level of both passes.
      </li>
    </ul>

    <h3>Example 2: the floor</h3>
    <p>
      Untick <strong>Crosstalk</strong> in the status bar, and leave Noise ticked. In the
      <strong>Sweep</strong> panel, set <strong>Direction</strong> to <strong>Left → right</strong>.
      Keep 3 steps per octave. Press <strong>Run sweep</strong> and then <strong>Autofit</strong>.
    </p>
    <p>
      An amber banner appears above the chart: <em>Simulator: the simulator's channels are perfectly isolated
      until Crosstalk is on in the status bar</em>. It has a <strong>More</strong> button.
    </p>

    <ManualShot
      shot="crosstalk-floor"
      :width="1354"
      :height="842"
      alt="The crosstalk chart for a run with Crosstalk off and Noise on. A single blue L to R curve wanders between minus 102 and minus 128 dB with no trend. An amber simulator banner sits above the chart, and an orange line below it says the points at 19 Hz, 24.9 Hz and others read within 10 dB of the right input's own floor, so the crosstalk there is no more than shown. The toolbar chips read L to R at most minus 119.1 dB (floor) at 902.3 Hz and L to R worst at most minus 102.1 dB (floor) at 6.05 kHz."
      caption="Example 2: no coupling, Noise on. Every point is the analyzer's own floor."
    />

    <ul>
      <li>
        <strong>The curve is the analyzer's own noise.</strong> It wanders between about −102 and −128 dB. It has
        no trend. There is no crosstalk to measure. The simulator has none.
      </li>
      <li>
        <strong>Every one of the 30 points is a floor point.</strong> The orange line under the banner names
        them: "The points at 19 Hz, 24.9 Hz, 30.8 Hz, 39.6 Hz, 51.3 Hz, 65.9 Hz and 24 more read
        within 10 dB of the right input's own floor, so the crosstalk there is no more than shown."
        It says <em>right</em> because the right input is the victim.
      </li>
      <li>
        <strong>Both chips read "≤ … (floor)".</strong> The first is ≤ −119.1 dB (floor) at 902.3 Hz.
      </li>
      <li>
        <strong>The chart draws no special mark on these points.</strong> The marks are in the chips, the
        Measurements tab and the amber line.
      </li>
    </ul>

    <p>Open the <strong>Measurements</strong> tab and scroll the drawer into view:</p>

    <ManualShot
      shot="crosstalk-floor-drawer"
      :width="1292"
      :height="433"
      alt="The lower part of the screen. The wandering blue curve fills the chart. Below it the Measurements tab is open. A green banner reads No crosstalk found above the analyzer floor, with Generator minus 20.00 dBV at its right. Two cards follow, L to R and R to L. Each has a large highest bound, marked at-most, and three listed points."
      caption="Example 2: the Measurements tab. Every figure carries the ≤ mark."
    />

    <ul>
      <li>
        <strong>The banner is green.</strong> Every point is a floor point, so the tab says so first: <em>Channel separation is at
        least 100.9 dB everywhere measured</em>. That is the weaker of the two directions.
      </li>
      <li>
        <strong>The headline is the highest bound.</strong> L → R reads <strong>≤ −102.7 dB</strong> at 3.23 kHz. R → L reads
        <strong>≤ −100.9 dB</strong> at 3.70 kHz. The noise draw is random, so your figures will differ.
      </li>
      <li>
        <strong>The listed points</strong> for L → R read ≤ −127.6 dB at 19.04 Hz, ≤ −111.2 dB at 1.04 kHz and ≤ −107.5 dB at
        20.0 kHz.
      </li>
      <li>
        <strong>Read "≤ −102.7 dB" as "no worse than −102.7 dB".</strong> The crosstalk may be far better. The triangles in the
        plots point down for the same reason.
      </li>
    </ul>

    <h3>Example 3: no noise at all</h3>
    <p>
      Untick <strong>Noise</strong> in the status bar as well. Run the same sweep again, and press
      <strong>Autofit</strong>.
    </p>

    <ManualShot
      shot="crosstalk-silence"
      :width="1354"
      :height="842"
      alt="The crosstalk chart for a run with Crosstalk and Noise both off. A flat blue L to R line lies along the bottom of the chart at minus 200 dB, on a vertical axis from minus 190 to minus 200. The toolbar chips read L to R at most minus 200.0 dB (floor) at 902.3 Hz and L to R worst at most minus 200.0 dB (floor) at 19.04 Hz."
      caption="Example 3: Crosstalk off and Noise off. Every point reads the −200 dB floor."
    />

    <ul>
      <li>
        <strong>The victim carries exact digital silence.</strong> Its level would be thousands of dB down. The
        app clamps every point at <strong>−200 dB</strong>.
      </li>
      <li>
        <strong>The curve is a flat line at −200 dB.</strong> The window is 10 dB tall, −190 to −200, because
        Autofit never makes a window narrower than that.
      </li>
      <li>
        <strong>Every point is still a floor point.</strong> A reading of digital silence is the floor. The
        chips read ≤ −200.0 dB (floor).
      </li>
      <li>
        <strong>A real analyzer never reads this.</strong> Its own floor is about 100 dB above −200 dB. This
        example only shows where the clamp sits.
      </li>
    </ul>

    <h3>Example 4: a stored result, and the sample rate</h3>
    <p>
      Tick <strong>Crosstalk</strong> and <strong>Noise</strong> again. Keep <strong>Left → right</strong> and 3
      steps per octave. This example saves one run and draws a second run over it.
    </p>
    <ol>
      <li>Press <strong>Run sweep</strong>. Adaptive resolution is on, so the run uses 48 kHz. It took 29.6 s.</li>
      <li>Press <strong>Save crosstalk result</strong>. Type the name <em>L to R, 48 kHz</em> and press <strong>Save</strong>.</li>
      <li>
        Open <strong>Sweep</strong> and untick <strong>Adaptive resolution</strong>. The foot of the panel now
        reads <em>Analysis: 192 kHz · 131072 points · 1.465 Hz per bin</em>.
      </li>
      <li>Press <strong>Run sweep</strong> again. It took 52.3 s.</li>
      <li>Open the <strong>History</strong> tab. Press the eye on the row you saved. Press <strong>Autofit</strong>.</li>
    </ol>

    <ManualShot
      shot="crosstalk-overlay"
      :width="1354"
      :height="842"
      alt="The crosstalk chart with two blue curves. Both are flat at minus 70 dB up to about 2 kHz. The thin lighter curve is the stored 48 kHz run. It climbs to minus 53.2 dB at 20 kHz. The thicker darker curve is the live 192 kHz run. It climbs to minus 59.4 dB at 20 kHz. The legend row shows L to R and a chip named L to R, 48 kHz. The chips read L to R minus 69.9 dB at 903.8 Hz and L to R worst minus 59.4 dB at 20.0 kHz."
      caption="Example 4: the live 192 kHz run over the stored 48 kHz run."
    />

    <ul>
      <li>
        <strong>The live run is the bold curve.</strong> The stored run is the lighter one, in its own
        dash. The legend row has a chip for it. The eye on the chip shows or hides it.
      </li>
      <li>
        <strong>Both curves are the same up to about 2 kHz.</strong> They read −70 dB. The chips read
        −69.9 dB at 903.8 Hz for the live run. The stored run read −70.0 dB at 902.3 Hz.
      </li>
      <li>
        <strong>They part above that.</strong> At 20 kHz the 48 kHz run reads <strong>−53.2 dB</strong>. The
        192 kHz run reads <strong>−59.4 dB</strong>. The simulator's coupling filter is not pre-warped. At the
        lower sample rate its top end leans upward.
      </li>
      <li>
        <strong>The lesson is general.</strong> A crosstalk figure near the top of the band depends on the
        sample rate of a simulator. A real amplifier's coupling does not. Use the same settings when you
        compare two runs.
      </li>
      <li>
        <strong>Press Autofit after you show a stored result.</strong> Autofit fits every crosstalk curve on
        the chart. A stored curve that is outside the window is cut off until you do.
      </li>
    </ul>

    <h2>Reading it</h2>
    <ul>
      <li>
        <strong>A flat curve with a rise at the top is the normal shape.</strong> The rise is
        capacitive coupling. It climbs 6 dB per octave.
      </li>
      <li>
        <strong>The two directions should agree.</strong> Real amplifiers can differ a little.
        A big difference points at one channel, a cable or a hum source.
      </li>
      <li>
        <strong>A flat line at the bottom is the floor.</strong> Look for the
        <strong>≤ … (floor)</strong> marks. They mean the amplifier is better than the figure.
      </li>
      <li>
        <strong>The noisier channel can flatter the other.</strong> At the bottom of the band, the
        victim's own hum often sets the floor. The coupling does not.
      </li>
      <li>
        <strong>A positive figure is a wiring fault.</strong> Check that the drive cable is on the
        output you chose with <strong>Direction</strong>.
      </li>
    </ul>

    <div class="manual-note">
      <p>
        Crosstalk is a ratio of two outputs. So it is independent of gain and of the drive level as
        long as neither channel clips. Suppose the victim's curve tracks the aggressor's harmonics. That is a climb at the top that
        follows the drive level. Then the coupling is being measured through distortion. The level
        is too high.
      </p>
    </div>

    <h2>Importing a simulation</h2>
    <p>
      Crosstalk has no <strong>Import simulation…</strong> button. Only seven screens take a
      simulation file. To compare with a model, use a measurement of the amplifier model on the
      frequency-response screen instead.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run the sweep.
    </p>

    <ManualDiagram
      :chart="maths"
      label="The arithmetic of one point: a Hann-windowed record and FFT, the tone bin of each input as a level in dBV, the crosstalk as victim minus aggressor clamped at minus 200 dB, and the floor taken as the median of the bins beside the tone, which feeds the floor mark and the tone check."
      caption="The calculation behind one point."
    />

    <h3>1. The grid and the tone</h3>
    <p>
      The run is the stepped sine response with one generator output muted. It uses the same grid,
      the same coherent bins and the same level probe. For the grid, with <ManualMath tex="s" />
      steps per octave and <ManualMath tex="\Omega=\max\!\big(1,\log_2(f_{\mathrm{end}}/f_{\mathrm{start}})\big)" /> octaves,
      the app plans <ManualMath tex="M=\max(2,\lfloor s\,\Omega\rfloor)" /> steps:
    </p>
    <ManualMath display tex="f_i=\min\!\Big(f_{\mathrm{start}}\,2^{\,i\,\Omega/M},\ f_{\mathrm{end}}\Big),\qquad i=0,1,\dots,M" />
    <p>
      Points above <ManualMath tex="0.98\,f_s/2" /> are dropped. Each frequency is snapped to a coherent bin, so
      that the tone falls exactly on bin <ManualMath tex="k" /> of a record of <ManualMath tex="N" /> samples:
    </p>
    <ManualMath display tex="f=k\,\frac{f_s}{N},\qquad \gcd(k,N)=1" />
    <p>
      Under adaptive resolution, <ManualMath tex="N" /> holds about 64 cycles of the tone, rounded up to a power of two and
      clamped. This measurement needs no harmonics. So the sample rate is the lowest on your bench's ladder with
      <ManualMath tex="0.98\,f_s/2\ge f_{\mathrm{end}}" />, where a THD sweep would ask for five harmonics to fit. The lowest start is
      three bins up: <ManualMath tex="f_{\mathrm{start}}\ge 3\,f_s/N_{\max}" />.
    </p>

    <h3>2. The level of the tone on each input</h3>
    <p>
      Each record is multiplied by a Hann window <ManualMath tex="w[n]" /> and transformed:
    </p>
    <ManualMath display tex="X_k=\sum_{n=0}^{N-1}w[n]\,x[n]\,e^{-j2\pi kn/N},\qquad S_1=\sum_n w[n]" />
    <p>
      For a coherent tone of peak amplitude <ManualMath tex="A" />, one bin holds the whole tone. The level is in the
      app's peak-over-√2 dBV convention:
    </p>
    <ManualMath display tex="A=\frac{2\,|X_k|}{S_1},\qquad V_{\mathrm{rms}}=\frac{A}{\sqrt 2},\qquad L=20\log_{10}V_{\mathrm{rms}}\ \ [\mathrm{dBV}]" />
    <p>
      The bin read is the bin the grid planned. It is never the peak the analyzer happened to find. With
      <ManualMath tex="n" /> averages, the app averages the power spectra of the records, then converts the mean to a level. Each average starts half a
      record after the one before.
    </p>
    <p>
      Both inputs come from the same tick of the pipeline, so bin <ManualMath tex="k" /> means the same instant in both. Let
      <ManualMath tex="L_a" /> be the level on the aggressor's input and <ManualMath tex="L_v" /> the level on the victim's input.
    </p>

    <h3>3. The crosstalk figure</h3>
    <p>
      The crosstalk of a point is the difference of the two levels. That is the ratio of the two voltages, in dB:
    </p>
    <ManualMath display tex="C=\max\!\big(-200,\ L_v-L_a\big)=\max\!\Big(-200,\ 20\log_{10}\frac{V_v}{V_a}\Big)\ \ [\mathrm{dB}]" />
    <p>
      The floor of −200 dB is the app's own convention. A victim that carries exact digital silence, as the simulator does with
      Noise off, reads thousands of dB down. That is not a measurement of anything. −200 dB is below what any converter
      can report, so the clamp loses nothing real. A real analyzer's floor is about 100 dB above it.
    </p>
    <p>
      The difference is independent of the generator level and of the amplifier's gain, because both inputs carry the same gain. It is a
      ratio of two outputs. The curve has no phase. The phase of a crosstalk path is not a figure anyone quotes, so none is stored. Its
      phase column is zero.
    </p>
    <p>
      The chips and the Measurements tab read the curve like this. <strong>At 1 kHz</strong> is the point nearest 1 kHz in log
      frequency:
    </p>
    <ManualMath display tex="i_{1\mathrm{k}}=\arg\min_i\,\big|\ln f_i-\ln 1000\big|" />
    <p>
      <strong>Worst</strong> is the largest <ManualMath tex="C_i" /> over the points that are not floor points. If every point is a floor point,
      it is the largest of all, and it is marked. The low end and the high end are the first and the last point.
    </p>

    <h3>4. The floor rule</h3>
    <p>
      The record holds the victim's noise as well as its crosstalk. In the tone's bin the two add in power, if they are uncorrelated:
    </p>
    <ManualMath display tex="P_{\mathrm{read}}=P_{\mathrm{xtalk}}+P_{\mathrm{noise}}" />
    <p>
      So a reading near the noise is an upper bound on the crosstalk. The app estimates the floor <ManualMath tex="F" /> around the tone. Let
      <ManualMath tex="b" /> be the tone's bin, <ManualMath tex="h=\lceil 2\,\mathrm{ENBW}\rceil" /> the half-width in bins that the
      window's main lobe claims (3 for Hann, whose ENBW is 1.5), and <ManualMath tex="\ell_k" /> the level of bin <ManualMath tex="k" /> in dBV. Then
    </p>
    <ManualMath display tex="F=\operatorname{median}\{\ell_k:\ h\lt|k-b|\le h+32,\ k\ge 1\}" />
    <p>
      The median of the 32 bins on each side, outside the lobe, is used so that a hum line or a harmonic inside the span cannot lift the
      floor. Bin 0 is left out. On an AC-coupled input it is the front end's own offset. A point is a floor point when
    </p>
    <ManualMath display tex="L_v\ \lt\ F+10\ \mathrm{dB}" />
    <p>
      Within 10 dB, the floor's own power is at least about a tenth of what was read. The figure is the floor plus whatever crosstalk
      there is. A reading of digital silence is a floor point. A point whose floor cannot be judged is not marked.
    </p>
    <p>
      The 10 dB is the app's own choice, and it was six at first. In a bin that holds noise only, the power is spread so that the chance
      of it exceeding <ManualMath tex="g" /> times the median is <ManualMath tex="2^{-g}" />. At 6 dB, <ManualMath tex="g\approx 4" />, so one point in
      sixteen cleared the margin by chance, and a victim that heard nothing but its floor left points unmarked at random. At 10 dB,
      <ManualMath tex="g=10" /> and the chance is about one in a thousand. A wider margin cannot make a mark false. The mark claims only
      that the crosstalk is no more than shown.
    </p>
    <p>
      The lowest crosstalk a point can show is set by the same floor and by the aggressor's level:
    </p>
    <ManualMath display tex="C_{\min}\ \approx\ F-L_a" />
    <p>
      The floor <ManualMath tex="F" /> moves with the input range, by about 35 dB across the whole ladder. The range follows the aggressor, so a
      louder drive lowers <ManualMath tex="C_{\min}" /> only until the range steps up.
    </p>

    <h3>5. The tone check</h3>
    <p>
      The check uses the same median <ManualMath tex="F" />, on the <em>aggressor's</em> spectrum. It never judges the victim:
    </p>
    <ManualMath display tex="\text{tone present}\iff L_a\ \ge\ F+10\ \mathrm{dB}" />
    <p>
      A bin of digital silence is no tone. The test passes where it cannot judge, for example with fewer than eight bins. A check that
      cannot be made must not stop a run. A point with no tone is retaken once and not again while the tone stays missing. The run stops when
      three points have had no tone and they outnumber the points that had one. It is this rule, and not "the first three", because an
      unplugged input still carries hum.
    </p>

    <h3>6. The input range and the level</h3>
    <p>
      One range serves both inputs, and the louder input decides it. For an expected RMS-referenced peak <ManualMath tex="P" /> in dBV, the selector takes
      the smallest range <ManualMath tex="R" /> with
    </p>
    <ManualMath display tex="R\ \ge\ P+5\ \mathrm{dB}" />
    <p>
      The prediction for each point is the last measured peak plus the change in generator level. Ranging only moves up through the run, as
      a ratchet. The peak is the aggressor's, which is 60 to 90 dB above the victim.
    </p>
    <p>
      In an output mode, a power target <ManualMath tex="P_t" /> into a load <ManualMath tex="R_L" /> becomes a voltage target first:
    </p>
    <ManualMath display tex="V_{\mathrm{rms}}=\sqrt{P_t\,R_L},\qquad L_{\mathrm{target}}=20\log_{10}V_{\mathrm{rms}}" />
    <p>
      The probe plays 1 kHz from −40 dBV and corrects the generator by the error, up to five passes, until it is within 0.5 dB. It reads the
      aggressor input. It runs once per pass, so a Both run solves two levels. The second pass starts its range from the first pass's probe when the generator level is the
      same. That is a seed only. The other channel's gain is its own, so the per-point prediction re-ranges from the first point's peak.
    </p>

    <h3>7. The record that is thrown away, and a retake</h3>
    <p>
      A stimulus change flushes the pipeline. The record armed by the change is thrown away, because it still holds part of the old tone.
      A point is judged on three things. No received chunk or assembled block was dropped while the record filled. The capture did not
      finish on less audio than its own flush asked for. And the tone is present. A point that fails any of these is measured once more.
      A retake replaces the point and never adds to it.
    </p>

    <h3>8. The simulator's coupling</h3>
    <p>
      With <strong>Crosstalk</strong> ticked in the status bar, the simulator adds a filtered copy of each channel's output to the other
      channel. The copy is taken <em>after</em> the DUT and <em>before</em> hum and noise. So the victim carries a copy of the aggressor's output,
      and the coupling is not a noise source. One analog zero at <ManualMath tex="f_z=6\ \mathrm{kHz}" /> gives the rise, and a pole at
      <ManualMath tex="f_p=60\ \mathrm{kHz}" /> keeps the model proper:
    </p>
    <ManualMath display tex="H(s)=10^{-70/20}\,\frac{1+s/\omega_z}{1+s/\omega_p},\qquad |H(f)|_{\mathrm{dB}}\approx -70+10\log_{10}\!\Big(1+\big(\tfrac{f}{f_z}\big)^2\Big)-10\log_{10}\!\Big(1+\big(\tfrac{f}{f_p}\big)^2\Big)" />
    <p>
      The analog formula gives −69.9 dB at 1 kHz and −59.6 dB at 20 kHz. The model was designed to the shape of the QuantAsylum tutorial's
      amplifier. It reads −69 dB low, −64 dB at 1 kHz and −51 dB at 20 kHz. The filter is mapped to the sampled domain by a bilinear
      transform that is <strong>not</strong> pre-warped. So the top of the band depends on the sample rate. The sampled response is what the
      tests check, and the figures in the examples below are measured.
    </p>
  </div>
</template>
