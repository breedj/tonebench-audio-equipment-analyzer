<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// The whole run: two stepped passes and the pause the user ends with Continue.
const runFlow = `flowchart TD
  A["Press Run sweep<br/>DUT wired as you use it"] --> B["Pass 1: differential<br/>tone at each frequency, gain measured"]
  B --> C["Pause<br/>generator silent<br/>tie hot and cold together"]
  C -->|Continue| D["Pass 2: common mode<br/>same frequencies, drive from OUT+"]
  D --> E["CMRR = gain 1 minus gain 2<br/>at every frequency"]`

// The floor rule: what makes a common-mode point a lower bound.
const boundFlow = `flowchart TD
  A["Common-mode level at the tone's bin"] --> B{"Within 10 dB of the<br/>noise floor beside the tone?"}
  B -->|No| C["A measurement<br/>drawn as a plain point"]
  B -->|Yes| D["A lower bound<br/>ringed, shown as ≥ in the tables,<br/>left out of Worst"]`

// What the Advanced section works out, top to bottom.
const maths = `flowchart TD
  A["Pass 1: level at the tone bin<br/>minus the drive"] --> C["Differential gain Ad"]
  B["Pass 2: level at the tone bin<br/>minus the drive on the tied pair"] --> D["Common-mode gain Acm"]
  C --> E["CMRR = Ad minus Acm"]
  D --> E
  B --> F{"Within 10 dB of the floor?"}
  F -->|Yes| G["Lower bound"]`
</script>

<template>
  <div>
    <h1>Common-mode rejection (CMRR)</h1>

    <p>
      This measurement shows how well a balanced input ignores a signal that arrives on both of its wires
      at once. Hum and interference arrive that way. A good input rejects them and passes only the
      difference between its two wires.
    </p>
    <p>
      <strong>CMRR</strong> is how much less the input passes of what is common than of what is different.
      It is given in decibels, against frequency. A larger number is better.
    </p>
    <p>
      The measurement needs one re-cabling. One run has two stepped sines with a pause between them:
    </p>
    <ol>
      <li>The first pass drives the DUT wired the way you use it.</li>
      <li>You tie its hot and cold inputs together and drive them alike.</li>
      <li>The second pass measures what leaks through.</li>
    </ol>
    <p>CMRR is the first pass's gain minus the second pass's gain.</p>
    <div class="manual-note">
      <p>
        <strong>One run shows the best case.</strong> Hot and cold are tied together, so both see the same
        source impedance. Real sources are not that equal. IEC 60268-3 (the standard for amplifiers in sound
        systems) has asked for a 10 Ω imbalance in the source since its third edition, in 2000. You can do that
        test with two runs and one resistor. See <strong>The 10 Ω imbalance test</strong> on the
        <button type="button" class="manual-link" @click="showPage('wiring-cmrr')">wiring page</button>.
      </p>
    </div>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-cmrr')">
        Wiring: CMRR
      </button>
      (both cablings are drawn there)
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Balanced input</td>
          <td>An input with two signal wires, <strong>hot</strong> and <strong>cold</strong>. It reads the difference between them.</td>
        </tr>
        <tr><td>Differential</td><td>A signal that drives hot and cold in opposite directions. This is the wanted signal.</td></tr>
        <tr><td>Common mode</td><td>A signal that drives hot and cold the same way. A good input rejects it.</td></tr>
        <tr>
          <td>Gain</td>
          <td>The output level minus the input level, in dB. Here it is the DUT's output read on the analyzer, minus what drove the DUT.</td>
        </tr>
        <tr>
          <td>dB, dBV</td>
          <td>
            A decibel (dB) is a ratio on a log scale. dBV is a level in dB against 1 volt rms. Rms (root mean
            square) is the steady voltage that carries the same power.
          </td>
        </tr>
        <tr>
          <td>Stepped sine</td>
          <td>
            One tone at a time, stepped up the band. See
            <button type="button" class="manual-link" @click="showPage('stepped-response')">Frequency response (stepped sine)</button>.
          </td>
        </tr>
        <tr><td>Noise floor</td><td>The faint hiss every circuit makes, the analyzer included. Its level sets the smallest signal you can read.</td></tr>
        <tr>
          <td>Lower bound</td>
          <td>A figure that means "at least this". A reading that sits on the noise floor gives only a bound on the rejection.</td>
        </tr>
        <tr><td>Input range</td><td>The largest signal the analyzer input accepts, in dBV. The analyzer picks one by itself in Auto.</td></tr>
        <tr><td>Nyquist</td><td>Half the sample rate. It is the highest frequency the analyzer can capture.</td></tr>
      </tbody>
    </table>

    <h2>What the run does</h2>
    <ManualDiagram
      :chart="runFlow"
      label="Flowchart of a CMRR run: press Run sweep, the differential pass, a pause in which you tie hot and cold together, press Continue, the common-mode pass, then CMRR as the first gain minus the second."
      caption="One run: two passes and a pause."
    />
    <ul>
      <li>
        <strong>The differential pass</strong> is the stepped sine of the
        <button type="button" class="manual-link" @click="showPage('stepped-response')">frequency response (stepped sine)</button>.
        The generator plays one tone per point at the <strong>Differential level</strong>. The analyzer reads
        the DUT's output on the input of the same side. The gain is that level minus the generator's level.
      </li>
      <li>
        <strong>The pause.</strong> The generator goes silent. A banner above the chart tells you what to do.
        Tie the DUT's hot and cold inputs together. Drive both from OUT+. Leave the shield and ground as they
        were. <strong>Continue</strong> takes <strong>Run sweep</strong>'s place in the measurement bar.
      </li>
      <li>
        <strong>The common-mode pass</strong> sweeps the same frequencies again at the
        <strong>Common-mode level</strong>. That level is usually louder. A good input rejects 80 dB and more.
        The louder the tied pair, the further what leaks through sits above the analyzer's floor.
      </li>
      <li>
        <strong>Each pass probes its own input range.</strong> The two passes' gains are 40 to 100 dB apart. One
        range cannot suit both.
      </li>
      <li>
        <strong>Both passes use the same frequencies.</strong> CMRR is the difference of the two gains at each
        frequency. Nothing else is calculated.
      </li>
    </ul>

    <h2>How to measure</h2>
    <ol>
      <li>
        Press <strong>New measurement</strong> and choose <strong>Common-mode rejection (CMRR)</strong>. It is in
        the <strong>Channels</strong> section of the picker.
      </li>
      <li>Wire the DUT for the first pass. Follow the first figure on the wiring page.</li>
      <li>
        Open the <strong>Sweep</strong> item on the icon rail. Set the frequencies, the two levels and the
        input to measure. The next section explains every control.
      </li>
      <li>Press <strong>Run sweep</strong> in the measurement bar. The differential pass runs.</li>
      <li>Wait for the amber banner. The status strip says <strong>Waiting · tie hot and cold together</strong>.</li>
      <li>Re-cable the DUT for the second pass. Follow the second figure on the wiring page.</li>
      <li>Press <strong>Continue</strong>. The common-mode pass runs.</li>
      <li>When the strip says <strong>Finished</strong>, read the chips and the chart.</li>
      <li>Press <strong>Save CMRR result</strong> to keep the run.</li>
    </ol>
    <div class="manual-warning">
      <p>
        <strong>
          Tie hot and cold together only for the second pass. Do it while the generator is silent, during the
          pause. Press Continue only when the cabling is finished.
        </strong>
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>Stop</strong> ends the run and silences the generator. A run stopped before the common-mode pass
        has nothing to keep. A run stopped part way through that pass keeps what was measured.
      </p>
    </div>

    <h2>The screen</h2>
    <p>
      The CMRR screen follows the layout described in
      <button type="button" class="manual-link" @click="showPage('user-interface')">The user interface</button>.
      It has four parts.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Part</th><th>What it holds</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Measurement bar</td>
          <td>
            <strong>Run sweep</strong> (or <strong>Continue</strong> during the pause), <strong>Stop</strong>,
            <strong>Save CMRR result</strong> and <strong>Clear</strong>.
          </td>
        </tr>
        <tr>
          <td>Icon rail</td>
          <td>
            Three items. <strong>Sweep</strong> is under Setup. <strong>Range</strong> and <strong>Display</strong>
            are under View. Press Alt+1, Alt+2 or Alt+3 to open them (Configuration can switch the key to Ctrl).
          </td>
        </tr>
        <tr>
          <td>Chart card</td>
          <td>A status strip, a toolbar with the reading chips, a legend row and the chart.</td>
        </tr>
        <tr>
          <td>Results drawer</td>
          <td>Four tabs: <strong>Measurements</strong>, <strong>Annotations</strong>, <strong>Notes</strong> and <strong>History</strong>.</td>
        </tr>
      </tbody>
    </table>

    <h3>Measurement bar</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Button</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Run sweep</td>
          <td>
            Starts the run. It is greyed while a run is going, or while the Sweep item shows a red message.
          </td>
        </tr>
        <tr>
          <td>Continue</td>
          <td>Replaces Run sweep during the pause. It pulses. Press it when the DUT is re-cabled.</td>
        </tr>
        <tr>
          <td>Stop</td>
          <td>Stops the run and silences the generator. It is greyed when no run is going.</td>
        </tr>
        <tr>
          <td>Save CMRR result</td>
          <td>
            Saves the run on screen as a result. It keeps both passes' gains for each input, and which points
            were at the floor. It is greyed while a run is going or when nothing is measured.
          </td>
        </tr>
        <tr>
          <td>Clear</td>
          <td>
            Clears the curves on screen. Stop the run first. It does not delete anything saved to History, and
            it leaves the settings alone.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Every control</h2>

    <h3>Sweep</h3>
    <p>
      One section, <strong>Sweep</strong>. The hint on its header icon repeats the method. Every box is greyed
      while a run is going.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Start (Hz)</td>
          <td>The lowest frequency of both passes. Default 20 Hz. It must be above 0 Hz and below End.</td>
        </tr>
        <tr>
          <td>End (Hz)</td>
          <td>
            The highest frequency of both passes. Default 20 kHz. Anything above 95 % of Nyquist is dropped
            (22.8 kHz at 48 kHz).
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>Points per octave, the same in both passes. Default 3. Use a whole number from 1 to 48.</td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>Records averaged at each point. Default 1. Use a whole number from 1 to 64.</td>
        </tr>
        <tr>
          <td>Differential level</td>
          <td>
            The generator level of the first pass: the DUT driven as it is used. Default −20 dBV. Beside it,
            <strong>Unit</strong> picks dBV, V or mV.
          </td>
        </tr>
        <tr>
          <td>Common-mode level</td>
          <td>
            The generator level of the second pass. Default 0 dBV. A louder level lifts what leaks through
            further above the floor. <strong>Unit</strong> picks dBV, V or mV.
          </td>
        </tr>
        <tr>
          <td>Measure: L, R</td>
          <td>
            Which of the DUT's inputs you measure, from the same captures. Default L. L reads the
            analyzer's left input. R reads the right input.
          </td>
        </tr>
      </tbody>
    </table>
    <p>The two Start and End boxes accept <strong>2.5k</strong> for 2500 Hz, like every frequency box in the app.</p>

    <h4>The line at the foot of the panel</h4>
    <p>
      It reads <strong>Analysis: 48 kHz · n points a pass, about t for both</strong>. The estimate counts both
      passes and a range probe before each. It shows seconds below 90 s and minutes above. It does not include
      the time you spend re-cabling.
    </p>

    <h4>Messages that stop Run sweep</h4>
    <p>A red line under the controls says why Run sweep is greyed. The bar's tooltip repeats it.</p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Message</th><th>What to fix</th></tr>
      </thead>
      <tbody>
        <tr><td>The sweep must run upwards from above 0 Hz.</td><td>Make Start positive and End larger than Start.</td></tr>
        <tr><td>Steps per octave must be a whole number from 1 to 48.</td><td>Type a whole number in range.</td></tr>
        <tr><td>Measure at least one input.</td><td>Switch on L, R or both.</td></tr>
        <tr><td>The differential level must be a positive voltage.</td><td>In V or mV the level must be above zero.</td></tr>
        <tr><td>The common-mode level must be a positive voltage.</td><td>The same, for the second level.</td></tr>
        <tr>
          <td>A level is above the N dBV this bench can play.</td>
          <td>Lower the louder level. N is the highest output range of the analyzer, balanced or not.</td>
        </tr>
        <tr><td>Averages per point must be a whole number from 1 to 64.</td><td>Type a whole number in range.</td></tr>
      </tbody>
    </table>
    <p>
      The analyzer also refuses a start frequency that is too low to read at the record length it needs. It then
      names the frequency. Start higher.
    </p>

    <h3>The balanced output note</h3>
    <p>
      When the status bar's output chip says <strong>bal</strong>, a note appears under the two levels.
      It reads <strong>The output is balanced, so the tied pair is driven from OUT+ alone at x dBV</strong>. It ends
      with <strong>the run divides by that</strong>. See the next section.
    </p>

    <h2>The balanced output</h2>
    <p>
      With a balanced output, each level you set is the voltage between OUT+ and OUT−. Each leg plays half.
      In the second pass you drive the tied pair from OUT+ alone. OUT+ plays 6.02 dB below the level you asked for.
    </p>
    <p>
      The run reads the output connection when it starts. It divides the common-mode pass by what the tied pair
      was really driven at. A balanced bench therefore reads the same CMRR as an unbalanced one. The output
      connection cannot change during a run.
    </p>
    <ul>
      <li>The note under the levels shows that drive as it will be.</li>
      <li>The status strip shows it as <strong>cm x dBV (OUT+)</strong> beside the run.</li>
      <li>The Measurements tab prints it at the right of its top line.</li>
      <li>The saved result records it, so a stored common-mode gain says what it is a gain from.</li>
    </ul>

    <h3>Range</h3>
    <p>
      The <strong>Range</strong> item has two sections. It sets the window of the chart. A new window from
      Range replaces any zoom.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Frequency range: From, To</td>
          <td>The frequency window, in whole hertz. Default 20 Hz to 20 kHz. From must stay below To.</td>
        </tr>
        <tr>
          <td>dB range: Fit always</td>
          <td>
            On by default. The dB axis fits the curves, in steps of 10 dB with a margin. With nothing to draw it
            shows 0 to 120 dB (CMRR) or −120 to +20 dB (Gains). Turn it off to hold Top and Bottom.
          </td>
        </tr>
        <tr>
          <td>dB range: Top, Bottom</td>
          <td>The held window. Defaults 120 and 0. They are greyed while Fit always is on. Top must stay above Bottom.</td>
        </tr>
      </tbody>
    </table>

    <h3>Display</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Trace: CMRR, Gains</td>
          <td>
            <strong>CMRR</strong> draws the rejection. <strong>Gains</strong> draws the two gains it is the
            difference of. The common-mode gain is dashed.
          </td>
        </tr>
        <tr><td>Channels: L, R</td><td>Draw each input's curve. Both are on by default. A curve you did not measure has nothing to draw.</td></tr>
        <tr><td>Thick lines</td><td>Draws 2 px lines instead of 1 px. On by default.</td></tr>
      </tbody>
    </table>
    <p>
      The chart card's toolbar and legend repeat these switches. They are shortcuts to the same settings, so
      the two places never disagree.
    </p>

    <h2>The chart card</h2>
    <h3>Status strip</h3>
    <p>The thin strip at the top of the card shows the state of the run.</p>
    <ul>
      <li>
        A dot and a word. The word is one of these: <strong>Differential · point n of m</strong>,
        <strong>Common mode · point n of m</strong>, <strong>Waiting · tie hot and cold together</strong>,
        <strong>Finished</strong>, <strong>Cancelled</strong>, <strong>Failed</strong> or <strong>Idle</strong>.
        During an input-range probe the word reads <strong>Differential · input range</strong> or
        <strong>Common mode · input range</strong>.
      </li>
      <li>
        The count m covers both passes together. The progress bar sits at one half during the pause.
      </li>
      <li>
        Before any run, the strip says <strong>Nothing measured yet.</strong>
      </li>
      <li>
        On the right, in a small mono font: the drives and the input range each pass held. For example
        <strong>diff −20.0 dBV · cm 0.0 dBV · diff range 6 dBV · cm range 6 dBV</strong>. A balanced output adds
        <strong>(OUT+)</strong> after the cm figure.
      </li>
    </ul>

    <h3>Toolbar</h3>
    <ul>
      <li>
        <strong>Reading chips.</strong> Four chips quote the first input that is drawn: <strong>50 Hz</strong> (or
        <strong>60 Hz</strong>), <strong>1 kHz</strong>, <strong>10 kHz</strong> and <strong>Worst</strong>. The
        mains chip follows the <strong>Mains frequency</strong> in
        <button type="button" class="manual-link" @click="showPage('settings')">Configuration</button>.
        The chips take the colour of that input: blue for left, orange for right.
      </li>
      <li><strong>Trace</strong> switch: <strong>CMRR</strong> or <strong>Gains</strong>.</li>
      <li><strong>Autofit</strong> fits the dB axis to the curves, and resets the zoom.</li>
      <li>
        Zoom buttons. <strong>Back</strong> returns to the previous zoom. <strong>Reset zoom</strong> returns to the
        window set in the Range item.
      </li>
      <li><strong>View ▾</strong> holds <strong>Thick lines</strong>.</li>
      <li>The expand button makes the chart fill the window.</li>
    </ul>
    <p>Drag across the chart to zoom. Double-click it to reset the zoom.</p>

    <h3>Legend row</h3>
    <ul>
      <li><strong>L</strong> and <strong>R</strong> chips switch the two inputs on and off. Blue is left. Orange is right.</li>
      <li>In the Gains view, a <strong>Common-mode gain</strong> chip names the dashed line.</li>
      <li>
        One chip per stored run you ticked in History. Its dash shows how that run is drawn. Press it to hide or
        show the run.
      </li>
      <li>
        Each chip starts with a small sample of its line. Click it to change that line for this measurement only:
        colour and style for L and R, style only for the common-mode gain and a stored run, which keep their
        input's colour. <strong>Reset</strong> goes back to the bench's own, set in <button type="button" class="manual-link" @click="showPage('settings')">Configuration ▸ Chart lines</button>.
      </li>
      <li>
        On the right, a hint. In the CMRR view it reads <strong>Ringed: at the floor, CMRR at least this ·
        drag to zoom</strong>. In the Gains view it reads <strong>Common-mode gain dashed · drag to zoom</strong>.
      </li>
    </ul>

    <h2>How to read the result</h2>
    <h3>The readings</h3>
    <p>The chips and the Measurements tab quote the same figures, in the same words, and so does a report.</p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Reading</th><th>What it is</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>At 50 Hz (or 60 Hz)</td>
          <td>
            The rejection at the mains frequency set in Configuration. This is the hum a balanced line is there
            to cancel. The nearest point within a third of an octave.
          </td>
        </tr>
        <tr><td>At 1 kHz</td><td>The figure a datasheet usually quotes.</td></tr>
        <tr>
          <td>At 10 kHz</td>
          <td>Where an input's imbalance in capacitance shows. CMRR falls with frequency on most real inputs.</td>
        </tr>
        <tr>
          <td>Worst</td>
          <td>The lowest rejection over the sweep that is a measurement and not a bound, and the frequency where it fell.</td>
        </tr>
        <tr><td>Bounded points</td><td>How many points sat at the floor. The chips do not show this row.</td></tr>
      </tbody>
    </table>
    <p>
      A reading shows a dash (—) in two cases. The run may have no point within a third of an octave of that
      frequency. Or the point may have no reading. A figure with a <strong>≥</strong> before it is a lower bound.
    </p>

    <h3>The Measurements tab</h3>
    <p>
      The tab leads with the verdict, then the figures. One input shows at a time. When both were measured, an
      <strong>L</strong> and an <strong>R</strong> button at the left of the top line pick which one. Blue is left. Orange
      is right.
    </p>
    <ul>
      <li>
        <strong>A valid run</strong> shows a green <strong>Valid run</strong> pill and how far apart the two steps were, for
        example <em>differential and common-mode steps differ by 35–70 dB</em>.
      </li>
      <li>
        <strong>A run that measured no rejection</strong> opens with a red banner instead: <strong>No common-mode rejection
        measured on the left input</strong>. It says what that most likely means, lists three things to check, and offers
        <strong>Run the sweep again</strong> and <strong>Show the wiring</strong>. The readings stay below it, greyed. They are
        kept, not hidden, because they are what the check is about. See Example 7. The three tick boxes are yours to tick off.
        Nothing reads them back.
      </li>
      <li>
        <strong>Five cards.</strong> <strong>At 50 Hz</strong> (or 60 Hz), <strong>At 1 kHz</strong> and <strong>At 10 kHz</strong> are
        the readings from the table above, each with a bar. <strong>Worst</strong> is red. <strong>Floor-limited points</strong>
        counts the bounds and says where they are. The bars share one scale, 100 dB, or the next 20 dB above your best reading.
        So you can compare them by eye.
      </li>
      <li>
        Under <strong>Worst</strong> is where it is and, when the curve falls, how fast: <em>at 20 kHz · falls ~8 dB/oct above
        1.14 kHz</em>. The knee is the first frequency past the best reading where the rejection is 3 dB lower.
      </li>
      <li>
        A figure with a <strong>≥</strong> before it is a lower bound. Its card says so: <em>floor-limited: rejection is at
        least this</em>.
      </li>
      <li>
        <strong>The small plot</strong> draws CMRR against frequency. A triangle marks a lower bound. A ring marks the worst
        point. It shows where the spot values come from.
      </li>
      <li>
        At the right of the top line: <strong>Common mode driven at x dBV on the tied pair</strong>. For a balanced output it
        adds <strong>(OUT+ of a balanced output)</strong>. That is the voltage the common-mode pass really drove, after the
        6.02 dB correction.
      </li>
      <li>When the curves are a stored run and not the live one, its name appears above the strip. The run's warning, if it has one, appears in amber.</li>
      <li>Hover a card for its description. Before a run the tab says <strong>Nothing measured yet. Press Run sweep.</strong></li>
    </ul>
    <p>
      With no live run, the chips and the tab read the first stored run you ticked in History. The run's own curves
      take priority when both exist.
    </p>

    <h3>The chart</h3>
    <ul>
      <li>
        <strong>CMRR view.</strong> One curve per input. A live curve has a dot at each point. A ring around a dot
        marks a lower bound. The line passes through the ring. It shows what the run could see, and the DUT rejects
        at least that well.
      </li>
      <li>
        <strong>Gains view.</strong> Two curves per input: the differential gain, solid, and the common-mode gain,
        dashed. Use this view when a figure looks wrong. A bad first pass and a bad second pass look alike as a CMRR.
      </li>
      <li>
        Stored runs from History are drawn in their own dash, with no dots. They are a little paler when a live curve
        is on screen.
      </li>
    </ul>
    <p>
      A real input's CMRR is highest at low frequency and falls as frequency rises. The two legs of the input stop
      matching in capacitance. A flat curve near 0 dB is a different matter. See the warnings below.
    </p>

    <h3>The floor rule: a point at the floor is a bound, not a reading</h3>
    <ManualDiagram
      :chart="boundFlow"
      label="Flowchart: the common-mode reading is compared with the noise floor beside the tone. If it is within 10 dB of that floor it is a lower bound, ringed, shown with a greater-or-equal sign and left out of Worst. If not, it is a measurement."
      caption="How the run decides that a point is a bound."
    />
    <p>
            <strong>A point at the floor is a bound, not a reading.</strong> A good input leaves almost nothing at the tone. Sometimes what leaked through sits within 10 dB of the
      analyzer's own floor. The true rejection is then at least what is shown. The reading is part tone and part
      floor.
    </p>
    <ul>
      <li>The chart rings the point.</li>
      <li>The tables print it as <strong>≥ 92.1 dB</strong>, for example.</li>
      <li>
        <strong>Worst</strong> leaves it out. Otherwise Worst would quote the analyzer as the DUT's weakest point.
      </li>
      <li>The Bounded points row counts it.</li>
      <li>
        The run's warning names up to six of the frequencies, and says how many more. It reads, for example:
        <strong>On the left input, the common-mode points at 20, 25.2 … read within 10 dB of the input's own floor.
        So the CMRR there is at least what is shown.</strong>
      </li>
    </ul>
    <p>
      To read a bounded point as a measurement, drive the tied pair louder. Raise the
      <strong>Common-mode level</strong>. Every decibel of drive is a decibel more of rejection you can read above
      the floor.
    </p>
    <p>
      The differential pass has no such mark. It uses a different check, described under the warnings.
    </p>

    <h2>Warnings and failures</h2>
    <p>
      A run's warning line appears in amber above the chart while the run goes on. The Measurements tab, the saved
      result, the CSV and the report keep it. A red line shows an error instead. On the Measurements tab the
      first row below, the one about re-cabling, is said by a red banner, so it is not printed a second time.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>You see</th><th>What it means and what to do</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <strong>The left input's CMRR is about x dB across the sweep, which is what the same wiring driven
            twice reads: were the DUT's hot and cold tied together before Continue?</strong>
          </td>
          <td>
            The second pass measured the same thing as the first. This is a forgotten re-cabling. The median CMRR of
            that input is below 6 dB. The same wiring reads 0 dB with an unbalanced output and −6 dB with a balanced
            one. The warning appears when the run ends. Re-cable and run again.
          </td>
        </tr>
        <tr>
          <td>
            <strong>On the left input, the common-mode points at … read within 10 dB of the input's own floor</strong>
          </td>
          <td>Lower bounds. See the floor rule above. Raise the Common-mode level.</td>
        </tr>
        <tr>
          <td>
            <strong>In the differential pass, the points at … were retaken and are still not trustworthy</strong>
            (with a reason)
          </td>
          <td>
            A dropped block, a capture that was too short or a tone that is not the one played. The run measured
            the point twice and kept it. Run again if it matters. The common-mode pass reports its own list the
            same way.
          </td>
        </tr>
        <tr>
          <td>
            <strong>In the differential pass, no tone was found above the noise floor on the left input at …</strong>
          </td>
          <td>
            The differential pass could not find its tone, ten decibels above the floor beside it. Is the DUT
            connected and switched on?
          </td>
        </tr>
        <tr>
          <td><strong>No tone was found above the noise floor on the left input at the first n points (…). Is the DUT connected and switched on?</strong></td>
          <td>
            The run <strong>stops</strong> and shows this as a red error. It stops once three points have no tone
            and they outnumber the points that had one.
          </td>
        </tr>
        <tr>
          <td>A note about the generator clipping</td>
          <td>
            The generator clipped at some point. The levels are above what the output range can play. Lower the
            louder level.
          </td>
        </tr>
        <tr>
          <td>A red error with a longer message</td>
          <td>The run failed, for example because the device was lost. Read the message, fix the cause and run again.</td>
        </tr>
      </tbody>
    </table>
    <p>
      The common-mode pass does not judge its tone. A reading with no tone is the good case there, and no fault.
      The tone check applies to the first input you measure, Left when both are on.
    </p>

    <div class="manual-warning">
      <p>
        <strong>
          Do not change the balanced or unbalanced setting during a run. The analyzer refuses it. Switch it before
          you press Run sweep.
        </strong>
      </p>
    </div>

    <h2>Examples from the simulator</h2>
    <p>
      Every example below comes from the built-in simulator, so you can repeat it. Start from the simulator's
      default state: <strong>Straight wire</strong>, Noise on, Hum off. Add a CMRR measurement. Leave every setting
      at its default unless the example says otherwise. Noise is random, so a figure can change in its last digit
      when you repeat a run.
    </p>

    <h3>Example 1: the Sweep panel</h3>
    <ManualShot
      shot="cmrr-sweep-panel"
      :width="1600"
      :height="640"
      alt="The Sweep panel open over the chart. Start 20, End 20000, Steps per octave 3, Averages per point 1, Differential level −20 dBV, Common-mode level 0 dBV, L on and R off. The foot reads Analysis: 48 kHz, 30 points a pass, about 48 s for both."
      caption="The Sweep panel at its defaults. Press Alt+1 to open it."
    />
    <ul>
      <li>The grid runs 20 Hz to 20 kHz at 3 points per octave.</li>
      <li>
        The foot of the panel reads <strong>Analysis: 48 kHz · 30 points a pass, about 48 s for both</strong>.
        The first point is at 19.0 Hz. The run snaps each tone onto the centre of an FFT bin.
      </li>
      <li>Only <strong>L</strong> is on. The simulator's DUT models sit on the left input.</li>
    </ul>

    <h3>Example 2: the pause</h3>
    <ManualShot
      shot="cmrr-pause"
      :width="1354"
      :height="762"
      alt="The CMRR screen at the pause. The Continue button is pulsing in the measurement bar beside a red Stop. An amber banner above the chart says to tie the hot and cold inputs together. The chart, in the Gains view, shows one flat blue line at 0 dB."
      caption="The first pass is done. The run waits for you to press Continue."
    />
    <p>
      <strong>Settings:</strong> defaults, with the <strong>Gains</strong> view chosen in the toolbar. The first
      pass took about 32 s.
    </p>
    <ul>
      <li>The status strip reads <strong>Waiting · tie hot and cold together</strong>, with the bar at one half.</li>
      <li>
        The right of the strip reads <strong>diff −20.0 dBV · cm 0.0 dBV · diff range 0 dBV</strong>. The first
        pass held the 0 dBV input range. The second pass has not started, so it shows no range yet.
      </li>
      <li>
        The blue line is the differential gain. On <strong>Straight wire</strong> it is 0.00 dB at every point.
        That is what a balanced input with unity gain does to a differential signal.
      </li>
      <li>The four chips show dashes, because there is no CMRR until the second pass.</li>
      <li>
        <strong>Save CMRR result</strong> and <strong>Clear</strong> are greyed. <strong>Stop</strong> is red.
      </li>
    </ul>
    <p>
      To go on, open the DUT list in the status bar. Under <em>Balanced input — for CMRR</em>, pick
      <strong>Balanced input, common mode</strong>. Then press <strong>Continue</strong>.
    </p>

    <h3>Example 3: the two gains</h3>
    <ManualShot
      shot="cmrr-gains"
      :width="1354"
      :height="762"
      alt="The finished run in the Gains view. A solid blue line at 0 dB, and a dashed blue line that starts near minus 70 dB at 20 hertz and rises to about minus 35 dB at 20 kilohertz."
      caption="The Gains view after the second pass. The dashed line is the common-mode gain."
    />
    <ul>
      <li>The solid line is the differential gain, 0 dB. The dashed line is the common-mode gain.</li>
      <li>
        The common-mode gain is −70.0 dB at low frequencies. It rises 6 dB per octave above 1 kHz: −65.0 dB at
        1.46 kHz (about 1.5 kHz) and −35.2 dB at 20 kHz.
      </li>
      <li>
        The status strip now reads <strong>Finished</strong>. It shows both input ranges, <strong>diff range
        0 dBV · cm range 0 dBV</strong>. The second pass took about 34 s.
      </li>
      <li>The chips already show the CMRR. They do not depend on the view.</li>
    </ul>

    <h3>Example 4: the CMRR</h3>
    <ManualShot
      shot="cmrr-result"
      :width="1354"
      :height="762"
      alt="The same run in the CMRR view. One blue curve that is flat at 70 dB from 20 hertz to about 200 hertz, then falls to about 35 dB at 20 kilohertz. The chips read 50 Hz 70.0 dB, 1 kHz 67.4 dB, 10 kHz 48.9 dB and Worst 35.2 dB at 20 kHz."
      caption="The CMRR view of the same run. CMRR is the solid line minus the dashed line of the last picture."
    />
    <p>Press <strong>CMRR</strong> in the toolbar's Trace switch to get this view. The figures:</p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Chip</th><th>Reads</th><th>Taken from the point at</th></tr>
      </thead>
      <tbody>
        <tr><td>50 Hz</td><td>70.0 dB</td><td>51.3 Hz</td></tr>
        <tr><td>1 kHz</td><td>67.4 dB</td><td>902 Hz</td></tr>
        <tr><td>10 kHz</td><td>48.9 dB</td><td>9.80 kHz</td></tr>
        <tr><td>Worst</td><td>35.2 dB · 20 kHz</td><td>the lowest point, which is the last</td></tr>
      </tbody>
    </table>
    <ul>
      <li>
        <strong>A chip quotes the nearest point.</strong> The grid has no point at 1 kHz, so the 1 kHz chip reads the
        point at 902 Hz. A point at 1.46 kHz reads 65.0 dB. Raise <strong>Steps per octave</strong> to land closer.
      </li>
      <li>The curve is flat at 70 dB, then falls as the frequency rises. A real input does the same.</li>
      <li>
        No point has a ring. The 0 dBV common-mode drive keeps the leak well above the floor. This run has
        <strong>0</strong> bounded points.
      </li>
    </ul>

    <h3>Example 5: the Measurements tab</h3>
    <ManualShot
      shot="cmrr-measurements"
      :width="1292"
      :height="267"
      alt="The Measurements tab open. A green Valid run pill, then five cards: At 50 Hz 70.0 dB, At 1 kHz 67.4 dB, At 10 kHz 48.9 dB, Worst 35.2 dB at 20 kHz in red, and Floor-limited points 0. A small plot of CMRR against frequency falls from 70 dB to 35 dB with a ring at 20 kHz."
      caption="The Measurements tab of the same run."
    />
    <ul>
      <li>
        The pill reads <strong>Valid run</strong> and <em>differential and common-mode steps differ by 35–70 dB</em>.
      </li>
      <li>
        The cards hold the chips' figures, plus <strong>Floor-limited points</strong>, which is <strong>0</strong>.
        <strong>Worst</strong> reads <strong>35.2 dB</strong> at 20 kHz. The note under it says the curve falls about
        8 dB an octave above 1.14 kHz.
      </li>
      <li>
        The top line ends with <strong>Common mode driven at 0.0 dBV on the tied pair.</strong> The output is unbalanced, so
        the tied pair carries the whole level. There is no OUT+ note.
      </li>
      <li>There is no L and R button, because only Left was measured.</li>
    </ul>

    <h3>Example 6: the saved result</h3>
    <ManualShot
      shot="cmrr-history"
      :width="1354"
      :height="158"
      alt="The History tab open with one row, Simulator CMRR, defaults, with its date, a note icon and a menu button."
      caption="The History tab after Save CMRR result, with the name Simulator CMRR, defaults."
    />
    <p>
      Press <strong>Save CMRR result</strong>, type a name and press <strong>Save</strong>. The row appears in
      History. Press its eye to draw it on the chart. It stores the two gains and the floor marks. CMRR is worked
      out again whenever it is shown.
    </p>

    <h3>Example 7: a forgotten re-cabling</h3>
    <ManualShot
      shot="cmrr-not-recabled"
      :width="1354"
      :height="762"
      alt="A finished run with a flat blue line at 0 dB. The chips read 0.0 dB. A warning above the chart says the left input's CMRR is about 0 dB and asks whether hot and cold were tied together."
      caption="Continue was pressed without changing the DUT. Both passes measured the same thing."
    />
    <p>
      <strong>Settings:</strong> <strong>Steps per octave</strong> 2 (20 points a pass). At the pause, press
      <strong>Continue</strong> and leave the DUT on <strong>Straight wire</strong>.
    </p>
    <ul>
      <li>CMRR is 0.0 dB at every point. The chips read 0.0 dB, 0.0 dB, 0.0 dB and Worst 0.0 dB · 19 Hz. A figure that rounds to nothing prints as 0.0, never −0.0.</li>
      <li>
        The amber warning is the one quoted under <strong>Warnings and failures</strong>. It asks whether the hot and
        cold were tied together before Continue.
      </li>
      <li>
        The status strip shows <strong>diff range 0 dBV · cm range 6 dBV</strong>. The second pass played 0 dBV through
        the unchanged DUT, so it needed a wider range.
      </li>
    </ul>
    <p>A real input never reads a flat 0 dB. Re-cable and run again.</p>
    <ManualShot
      shot="cmrr-measurements-invalid"
      :width="1292"
      :height="387"
      alt="The Measurements tab of the same run. A red banner reads No common-mode rejection measured on the left input, with a check list and the buttons Run the sweep again and Show the wiring. Below it the five cards read 0.0 dB, greyed, and the plot shows a red line at 0 dB."
      caption="The Measurements tab of the same run. The banner says what to do. The readings stay, greyed."
    />
    <ul>
      <li>
        The banner is red and leads the tab. Its sentence is the amber warning above the chart, with what to do about it:
        tie hot and cold together, drive the tied pair against ground, then press Continue.
      </li>
      <li>
        <strong>Run the sweep again</strong> starts the whole sweep from the Sweep settings: both steps, with the pause between
        them. There is no way to run only the second step. <strong>Show the wiring</strong> opens this page.
      </li>
      <li>The cards are greyed and <strong>Worst</strong> says <em>not meaningful while all points are ≈ 0</em>. The plot draws the line at 0 dB.</li>
    </ul>

    <h3>Example 8: points at the floor</h3>
    <ManualShot
      shot="cmrr-floor-60"
      :width="1354"
      :height="762"
      alt="A CMRR curve with a wobbling line between about 35 and 74 dB. Most points on the left carry a ring. The chips read 50 Hz at least 69.0 dB, 1 kHz at least 66.6 dB, 10 kHz 50.0 dB and Worst 35.1 dB at 20 kHz. An amber warning lists the points at the floor."
      caption="A quieter common-mode drive. Twelve of the twenty points are bounds, drawn with a ring."
    />
    <p>
      <strong>Settings:</strong> <strong>Steps per octave</strong> 2, <strong>Common-mode level</strong> −60 dBV.
      Everything else is at its default.
    </p>
    <ul>
      <li>
        At −60 dBV the leak of a 70 dB input is about −130 dBV at low frequencies. That is close to the analyzer's
        floor. Twelve of the 20 points sit within 10 dB of it, and carry a ring.
      </li>
      <li>
        The chips read <strong>≥ 69.0 dB</strong> at 50 Hz and <strong>≥ 66.6 dB</strong> at 1 kHz. The true values
        are at least that good. The 10 kHz chip reads <strong>50.0 dB</strong> with no <strong>≥</strong>. That point
        is a measurement.
      </li>
      <li>
        <strong>Worst</strong> reads 35.1 dB at 20 kHz. It skips the ringed points. The lowest points are the unringed
        ones at the top of the band.
      </li>
      <li>
        The curve wobbles by several decibels between ringed points. It follows the noise on the floor, not the DUT.
        Do not read these points as measurements.
      </li>
      <li>
        The warning lists six frequencies (27.8, 42.5, 60.1, 86.4, 124.5 and 177.2 Hz) and says <strong>and 6
        more</strong>.
      </li>
    </ul>

    <ManualShot
      shot="cmrr-floor-80"
      :width="1354"
      :height="762"
      alt="A CMRR curve that wanders between about 41 and 65 dB, with a ring on every point except the last two. The chips read 50 Hz at least 49.6 dB, 1 kHz at least 48.7 dB, 10 kHz at least 57.3 dB and Worst 35.2 dB at 20 kHz."
      caption="Common-mode level −80 dBV. Eighteen of the twenty points are bounds."
    />
    <p>
      With <strong>Common-mode level</strong> −80 dBV, the drive is too quiet for most of the band. Eighteen points
      are bounds. Only the last two, at 13.9 kHz and 20 kHz, are measurements. The warning ends with
      <strong>and 12 more</strong>. The fix is the one in the floor rule: raise the common-mode level.
    </p>

    <h3>Example 9: a balanced output</h3>
    <ManualShot
      shot="cmrr-balanced-panel"
      :width="1600"
      :height="640"
      alt="The Sweep panel with a note under the levels: The output is balanced, so the tied pair is driven from OUT+ alone at −6.0 dBV; the run divides by that. The foot reads 20 points a pass, about 32 s for both."
      caption="The Sweep panel with the output set to balanced."
    />
    <p>
      <strong>Settings:</strong> in the status bar, set the output connection chip to <strong>bal</strong>. Set
      <strong>Steps per octave</strong> to 2. Common-mode level stays at 0 dBV.
    </p>
    <ul>
      <li>
        The note shows the drive: 0 dBV asked for, so −6.0 dBV on the tied pair (0 − 6.02 dB).
      </li>
      <li>
        After the run, the status strip reads <strong>cm −6.0 dBV (OUT+)</strong>. The top line of the Measurements tab reads
        <strong>Common mode driven at −6.0 dBV on the tied pair (OUT+ of a balanced output).</strong>
      </li>
    </ul>
    <ManualShot
      shot="cmrr-balanced"
      :width="1354"
      :height="762"
      alt="The finished balanced run in the CMRR view. The curve is flat at 64 dB at low frequencies and falls to about 29 dB at 20 kilohertz. The status strip reads cm minus 6.0 dBV (OUT+)."
      caption="The balanced run on the simulator reads 6 dB lower than the unbalanced one."
    />
    <div class="manual-note">
      <p>
        <strong>This is a simulator effect.</strong> The chips read 64.0 dB, 60.6 dB, 42.9 dB and Worst 29.2 dB.
        That is 6.0 dB below Example 4. The simulated DUT does not see OUT+ play half the level. The run's
        6.02 dB correction then has nothing to cancel. On a real bench OUT+ really plays half, and a balanced bench reads
        the same CMRR as an unbalanced one.
      </p>
    </div>

    <h2>Saving, exporting and reporting</h2>
    <ul>
      <li>
        <strong>Save CMRR result</strong> stores a result in the measurement. See
        <button type="button" class="manual-link" @click="showPage('saving')">Saving, exporting and reports</button>.
        <strong>Only the two gains are stored</strong>, for each input, with a mark for every point at the floor.
        CMRR itself is never stored. It is always the difference of the two gains, worked out when it is shown.
      </li>
      <li>
        The result's settings keep these:
        <ul>
          <li>the sweep and both levels;</li>
          <li>what the tied pair was driven at, and whether the output was balanced;</li>
          <li>the input ranges of both passes;</li>
          <li>the run's warning.</li>
        </ul>
      </li>
      <li>
        <strong>Annotations</strong> are notes you place on the chart. Press the style you want in the tab, then
        click the chart. Each result keeps its own set.
      </li>
      <li>
        <strong>Notes</strong> holds free text for the measurement and for the result.
      </li>
      <li>
        <strong>History</strong> lists the saved results. Each row has an eye that draws it on the chart. It also
        has a <strong>⋯</strong> menu with the row's actions, such as Edit, the CSV link, Report and Delete.
      </li>
      <li>
        The <strong>CSV</strong> has one row per frequency. Each input has four columns:
        <strong>differential_gain_db</strong>, <strong>common_mode_gain_db</strong>, <strong>cmrr_db</strong> and
        <strong>cmrr_lower_bound</strong>. The last is 1 for a bound and 0 for a measurement. It is empty where
        there is no common-mode reading.
      </li>
      <li>
        The <strong>report</strong> offers the Chart, Description, Settings, Annotations and Measurements elements.
        The chart is drawn in the light scheme with the display settings you chose. The Measurements element is the
        table above, and a paragraph that explains CMRR and the ≥ mark.
      </li>
      <li>
        The <strong>Run measurements…</strong> list in the Project menu can run a CMRR measurement in a sequence. It
        proposes the wiring <strong>Balanced input (CMRR)</strong>. It pauses for the re-cabling and shows a
        <strong>Continue</strong> button. See <button type="button" class="manual-link" @click="showPage('run-list')">Run measurements</button>.
      </li>
    </ul>
    <p>
      Simulation import (the <strong>Import sim…</strong> button in History) is not offered for this measurement.
    </p>

    <h2>Measuring without hardware</h2>
    <div class="manual-note">
      <p>
        <strong>Without hardware</strong>, run the differential pass on
        <button type="button" class="manual-link" @click="showPage('sim-straight-wire')">Straight wire</button>.
        At the pause, open the DUT list in the status bar. Under <em>Balanced input — for CMRR</em>, pick
        <button type="button" class="manual-link" @click="showPage('sim-common-mode')">Balanced input, common mode</button>.
        The simulator cannot see a cable.
        The re-cabling is therefore a model switch, as Load is for output impedance. Then press Continue.
      </p>
    </div>

    <h2>To analyse the analyzer itself</h2>
    <p>
      Run it with no DUT. For the first pass, connect OUT+ to IN+ and OUT− to IN−. For the second pass, drive both
      inputs from OUT+. See
      <button type="button" class="manual-link" @click="showPage('wiring-cmrr')">Wiring: CMRR</button>.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run the measurement.
    </p>

    <ManualDiagram
      :chart="maths"
      label="The arithmetic: the differential gain is the pass 1 level at the tone bin minus the drive. The common-mode gain is the pass 2 level minus the drive on the tied pair. CMRR is the first minus the second. A pass 2 reading within 10 dB of the floor is a lower bound."
      caption="The calculation, from the two passes to CMRR."
    />

    <h3>1. The method</h3>
    <p>
      The common-mode rejection ratio of a balanced input is the ratio of its gain for a differential signal to
      its gain for a common-mode signal. In decibels:
    </p>
    <ManualMath display tex="\mathrm{CMRR}(f)=20\log_{10}\frac{|A_d(f)|}{|A_{cm}(f)|}=G_d(f)-G_{cm}(f)\ \ [\mathrm{dB}]" />
    <p>
      Here <ManualMath tex="A_d" /> and <ManualMath tex="A_{cm}" /> are the voltage gains of the two passes, and
      <ManualMath tex="G_d" /> and <ManualMath tex="G_{cm}" /> the same gains in decibels. Larger is better.
    </p>
    <p>
      <strong>Nothing stores the CMRR.</strong> A run stores <ManualMath tex="G_d" />,
      <ManualMath tex="G_{cm}" /> and a floor mark per point. The one subtraction is made wherever a figure is
      shown: the chart, the chips, the tab, the CSV and the report. That is one convention in the app's code, so
      screen and paper cannot quote a figure two ways.
    </p>

    <h3>2. One gain</h3>
    <p>
      Each pass is the stepped sine of the frequency response, run once per point. The frequency is snapped onto the
      centre of an FFT bin, so the tone is coherent. A Hann window <ManualMath tex="w[n]" /> multiplies the record.
      With window sum <ManualMath tex="S_1=\sum_n w[n]" />, the tone's amplitude and level are
    </p>
    <ManualMath display tex="A=\frac{2\,|X_k|}{S_1},\qquad V_{\mathrm{rms}}=\frac{A}{\sqrt 2},\qquad L=20\log_{10}V_{\mathrm{rms}}\ \ [\mathrm{dBV}]" />
    <p>
      The level is read at the bin where the tone was put. The app does not use a peak search here. A peak search
      could lock onto mains hum or an oscillation of the DUT, and the wrong bin would look like a result. The FFT
      length follows the frequency (adaptive resolution), so a low point has the resolution it needs.
    </p>
    <p>
      If <ManualMath tex="L_d" /> is the level read in the first pass, <ManualMath tex="V_d" /> the generator level
      of that pass (the Differential level, in dBV), and <ManualMath tex="L_{cm}" /> and
      <ManualMath tex="V_{cm}" /> the same for the second pass, then
    </p>
    <ManualMath display tex="G_d=L_d-V_d,\qquad G_{cm}=L_{cm}-D_{cm}" />
    <p>
      <ManualMath tex="D_{cm}" /> is the voltage that the tied pair really saw. It is not always
      <ManualMath tex="V_{cm}" />, as the next step shows. When you measure both inputs, they come from the same
      capture.
    </p>

    <h3>3. The drive correction</h3>
    <p>
      A level in this app means the voltage between OUT+ and OUT− on a balanced output. Each leg plays half of it,
      so OUT+ alone carries half the level, which is a factor of two. The leg scale is
      <ManualMath tex="1/2" /> and the offset is <ManualMath tex="20\log_{10}2" />.
    </p>
    <ManualMath display tex="D_{cm}=V_{cm}-\begin{cases}20\log_{10}2=6.0206\ \mathrm{dB}&amp;\text{balanced output}\\[2pt]0&amp;\text{unbalanced output}\end{cases}" />
    <p>
      The differential pass needs no correction. The two legs together carry the whole level, and that is the
      differential voltage. The run reads the connection once at the start, and the setting cannot change during a
      run. Without the correction, a balanced bench would read its CMRR
      <ManualMath tex="6.02\ \mathrm{dB}" /> too high.
    </p>
    <p>
      The same wiring driven twice gives <ManualMath tex="\mathrm{CMRR}=0" /> dB unbalanced and
      <ManualMath tex="-6.02" /> dB balanced. That is why the app flags a median CMRR below
      <ManualMath tex="6\ \mathrm{dB}" /> as a probable missed re-cabling. The 6 dB is the app's own threshold.
    </p>

    <h3>4. The floor rule</h3>
    <p>
      The common-mode pass looks for something that, on a good input, is barely there. The run therefore asks if the
      reading is the DUT's leakage, or the analyzer's floor. Let <ManualMath tex="\tilde F" /> be the median level,
      in dBV, of the bins around the tone: 32 bins on each side, beyond the window's main lobe, with bin 0 left out.
      A point is a lower bound when
    </p>
    <ManualMath display tex="L_{cm}\ \lt\ \tilde F+10\ \mathrm{dB}" />
    <p>
      A reading of digital silence, minus infinity, counts as the floor. A floor that cannot be judged because fewer
      than 8 bins remain does not mark the point. Ten decibels is the app's own margin. Within that margin the
      floor's power is at least a tenth of what was read. The reading is then the floor plus whatever leaked through,
      so the true rejection is at least
    </p>
    <ManualMath display tex="\mathrm{CMRR}\ \ge\ G_d-G_{cm}" />
    <p>
      Six decibels was tried first for crosstalk, which uses the same rule. A single record's noise bin clears its
      own median by 6 dB about one point in sixteen. At 10 dB that is about one in a thousand.
      A margin can only make the mark more cautious. It cannot make it false, since the mark claims only "no better
      than this reading".
    </p>
    <p>
      <strong>Worst</strong> is
      <ManualMath tex="\min_f \mathrm{CMRR}(f)" /> over the points that are not bounds, and the frequency where it
      falls. If every point is a bound, Worst is a dash.
    </p>

    <h3>5. The differential pass's tone check</h3>
    <p>
      The differential pass must find its own tone. The tone's bin must stand at least 10 dB above the floor beside
      it (the same median as above). A miss is retaken once. A run stops when three or more points had no tone and
      they outnumber the points that had one. In the common-mode pass the tone check is switched off. A missing tone
      there is the answer, and the point is judged by the floor rule instead.
    </p>

    <h3>6. Range, settle and order</h3>
    <ul>
      <li>
        <strong>Each pass probes its own input range</strong>, from the widest rung, at its own generator level. The
        two gains differ by 40 to 100 dB. A range left from the first pass would read the second pass's residue deep
        in the floor of a range sized for a signal a thousand times louder. Output impedance holds one range for both
        its passes instead, because its answer is the difference of two nearly equal gains.
      </li>
      <li>
        The status strip shows the widest range each pass reached.
      </li>
      <li>
        Both passes run at one sample rate, so the stream is not reopened in the pause. The rate follows the End
        frequency. The generator is silenced for the whole pause.
      </li>
      <li>
        Every stimulus change discards the audio still in flight to the DAC, plus the
        <strong>Capture delay</strong> from Configuration. A record that begins before the tone has settled is
        therefore never measured.
      </li>
      <li>
        A point whose capture was spoiled is retaken once, and then kept and flagged. The warning line lists it by
        pass.
      </li>
    </ul>

    <h3>7. Limits of the figure</h3>
    <p>
      CMRR is limited by the analyzer's own inputs as well as by the DUT. With the hot and cold of an analyzer input
      tied and driven from one output, the analyzer's own balance sets what you read. That is what the run with no DUT
      measures. A figure within 10 dB of the floor is a bound. The measured CMRR depends on the source impedance
      each leg sees, and on how the shield is connected, so keep the shield and ground as they were between passes.
    </p>
    <p>
      <strong>Source imbalance sets a limit of its own.</strong> Each leg of an input has an impedance to ground,
      its common-mode impedance <ManualMath tex="Z_{cm}" />. Extra resistance <ManualMath tex="\Delta R" /> in one
      leg forms a voltage divider with it. The two legs then no longer carry the same voltage, and the input
      passes the difference as signal. When <ManualMath tex="\Delta R" /> is much smaller than
      <ManualMath tex="Z_{cm}" />, the best CMRR left is about:
    </p>
    <ManualMath display tex="\mathrm{CMRR}_{\max}\approx 20\log_{10}\frac{|Z_{cm}|}{\Delta R}\ \ [\mathrm{dB}]" />
    <p>
      With 10 Ω, that is about 60 dB for an input of 10 kΩ per leg, and about 120 dB for one of 10 MΩ. A run with hot
      and cold simply tied together does not show this limit.
    </p>
  </div>
</template>
