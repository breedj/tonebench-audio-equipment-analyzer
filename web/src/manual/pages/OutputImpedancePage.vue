<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// The whole run, from the button to the damping factor. The pause in the middle is the part that is yours.
const runFlow = `flowchart TD
  A["Press Run sweep"] --> B["First pass: measure the gain into Load 1"]
  B --> C["The generator goes silent"]
  C --> D["You swap Load 1 for Load 2"]
  D --> E["You press Continue"]
  E --> F["Second pass: same grid, same level, same input range"]
  F --> G["Solve Zout at every frequency"]
  G --> H["Damping factor = nominal / Zout"]`

// The circuit the whole measurement rests on.
const dividerFlow = `flowchart LR
  S["Ideal source Vo"] --> Z["Output impedance Zout"]
  Z --> L["Load R"]
  L --> V["Output voltage Vout"]`

// The arithmetic of one frequency, in the order the Advanced section derives it.
const maths = `flowchart TD
  A["Pass 1: gain G1 into R1"] --> C["Ratio q = G2 / G1"]
  B["Pass 2: gain G2 into R2"] --> C
  C --> D["Zout = R1 R2 (q - 1) / (R2 - R1 q)"]
  D --> E["DF = nominal / |Zout|"]
  D --> F["Below the resolution? Quote a bound"]`
</script>

<template>
  <div>
    <h1>Output impedance and damping factor</h1>

    <p>
      This measurement finds an amplifier's output impedance at every frequency. It also gives the
      <strong>damping factor</strong> that goes with it. It measures the amplifier's gain twice, with a
      stepped sine, into two different loads. The two gains differ a little. That difference tells you
      how much of the output the amplifier loses inside itself.
    </p>
    <p>
      This is the QuantAsylum tutorial's <em>PWR Output Impedance</em> test. The run pauses in the
      middle. You swap the load by hand, then press <strong>Continue</strong>.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-output-impedance')">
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
          <td>Output impedance (Zout)</td>
          <td>
            How much the amplifier's output resists current. Think of a small resistor hidden inside the
            amplifier, in series with its output. It is measured in ohms (Ω). Milliohms (mΩ) are
            thousandths of an ohm.
          </td>
        </tr>
        <tr>
          <td>Damping factor (DF)</td>
          <td>
            The nominal load divided by Zout. A high figure means the amplifier grips the loudspeaker
            firmly. A damping factor of 286 into 8 Ω means a Zout of 28 mΩ.
          </td>
        </tr>
        <tr>
          <td>Nominal impedance</td>
          <td>
            The load the damping factor is quoted against. Specification sheets always use 8 Ω.
          </td>
        </tr>
        <tr>
          <td>Load</td>
          <td>A resistor on the amplifier's output. It stands in for a loudspeaker.</td>
        </tr>
        <tr>
          <td>Pass</td>
          <td>One walk through all the frequencies. This measurement makes two passes, one per load.</td>
        </tr>
        <tr>
          <td>Gain</td>
          <td>Output level divided by input level. Here it is given in dB. A pass gives one gain per frequency.</td>
        </tr>
        <tr>
          <td>Stepped sine</td>
          <td>A test that plays one pure tone at a time. It steps the tone up through the frequencies.</td>
        </tr>
        <tr>
          <td>Magnitude and phase</td>
          <td>
            Magnitude is the size of a signal. Phase says how far the signal is shifted in time, in degrees.
            Together they make a <strong>complex</strong> value.
          </td>
        </tr>
        <tr>
          <td>Reactive, inductive</td>
          <td>
            A reactive impedance comes from a coil or a capacitor, not from resistance. A coil is
            inductive. Its phase is positive.
          </td>
        </tr>
        <tr>
          <td>Input range</td>
          <td>The analyzer's input setting, in dBV. It must fit the loudest signal.</td>
        </tr>
        <tr>
          <td>Resolution</td>
          <td>
            The smallest Zout this run can tell from zero. It depends on your two loads.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>What it measures</h2>
    <p>
      An amplifier acts like a perfect source with a small resistance in series with its output. The
      load and that resistance form a voltage divider. A heavier load takes more current. The amplifier
      then loses a little more of its voltage inside itself.
    </p>

    <ManualDiagram
      :chart="dividerFlow"
      label="An ideal source feeds the output impedance Zout in series, then the load R. The output voltage appears across the load."
      caption="The model behind the measurement."
    />

    <p>
      The analyzer measures the gain into the first load, then into the second. Each gain is a
      divider ratio. Two gains and two known loads are enough to solve for Zout. Call the load
      resistors R<sub>1</sub> and R<sub>2</sub>. Call the gains G<sub>1</sub> and G<sub>2</sub>. Let
      <ManualMath tex="q=G_2/G_1" />. Then:
    </p>
    <ManualMath display tex="Z_{out}=\frac{R_1\,R_2\,(q-1)}{R_2-R_1\,q},\qquad \mathrm{DF}=\frac{Z_{nominal}}{|Z_{out}|}" />
    <p>The Advanced section at the end of the page derives this.</p>
    <p>The default second load is 4 Ω after 8 Ω. That is a deliberate choice.</p>
    <div class="manual-warning">
      <p>
        <strong>
          Do not run an amplifier with an output transformer with no load across its secondary. That is
          how tube (valve) amplifiers are killed. So the default second pass is a second resistor. The
          open second pass is a separate checkbox. Use it only for amplifiers that can take it.
        </strong>
      </p>
    </div>
    <p>
      With the second pass open, the result is the tutorial's formula
      <ManualMath tex="Z_{out}=R_1\,(V_{open}/V_{loaded}-1)" />.
    </p>
    <p>What to expect:</p>
    <ul>
      <li>A good solid-state amplifier reads tens of milliohms. Its damping factor is in the hundreds at low frequencies.</li>
      <li>The damping factor falls toward 20 kHz, as the amplifier's output coil takes over.</li>
      <li>A tube amplifier reads an ohm or a few. Its damping factor is in single figures.</li>
    </ul>

    <h2>Quick steps</h2>
    <ol>
      <li>
        Wire the amplifier as on the
        <button type="button" class="manual-link" @click="showPage('wiring-output-impedance')">wiring page</button>.
        Put Load 1 on its output.
      </li>
      <li>Open <strong>Sweep</strong> on the icon rail. Check <strong>Load 1 (Ω)</strong> and <strong>Load 2 (Ω)</strong> against your resistors.</li>
      <li>Press <strong>Run sweep</strong>. The first pass runs.</li>
      <li>
        Wait for the amber banner above the chart. Swap Load 1 for Load 2. Leave the amplifier on.
      </li>
      <li>Press <strong>Continue</strong>. The second pass runs.</li>
      <li>Read the chips above the chart. Open the <strong>Measurements</strong> tab for the full figures.</li>
    </ol>

    <ManualDiagram
      :chart="runFlow"
      label="Press Run sweep. First pass into Load 1. The generator goes silent. You swap the load and press Continue. Second pass at the same level and range. Solve Zout, then the damping factor."
      caption="The whole run. The pause in the middle is the only part that waits for you."
    />

    <div class="manual-warning">
      <p>
        <strong>
          The power target is defined into Load 1. At the same generator level, a lighter Load 2 draws
          more current. For example, 1 W into 8 Ω becomes about 2 W into 4 Ω. Keep the level inside
          what the amplifier can deliver into the smaller load. An open second pass draws no current.
        </strong>
      </p>
    </div>

    <h2>Wiring it</h2>
    <ul>
      <li>
        <strong>Connect the left output to the amplifier's input, and the amplifier's output to the
        left input.</strong> This is the ordinary single-channel arrangement. It is single-ended, with a
        shorting plug on IN L− as always.
      </li>
      <li>
        Above 40 V rms, use an external divider, as on every amplifier measurement.
      </li>
      <li>
        <strong>Both load resistors must be non-inductive. Put them within a few tens of centimetres of
        the output terminals.</strong> One microhenry of lead inductance is 0.13 Ω at 20 kHz. That is
        more than a good amplifier's whole output impedance there. A wirewound resistor is worse,
        unless it is a non-inductive type.
      </li>
      <li>
        Type their exact values into <strong>Load 1 (Ω)</strong> and <strong>Load 2 (Ω)</strong>.
      </li>
      <li>
        <strong>For the complex method,</strong> also loop the right output to the right input. Then tick
        <strong>Right channel is reference</strong>. Both passes then measure each gain with its phase.
        Zout comes out as a resistance and a reactance.
      </li>
    </ul>

    <h2>The screen</h2>
    <p>The measurement has three groups of controls.</p>
    <ul>
      <li>
        <strong>The icon rail,</strong> at the left. <strong>Sweep</strong> is in the Setup group.
        <strong>Range</strong> and <strong>Display</strong> are in the View group. Each opens a panel
        over the chart. Press <kbd>Alt</kbd>+<kbd>1</kbd>, <kbd>2</kbd> or <kbd>3</kbd> to open them.
      </li>
      <li>
        <strong>The measurement bar,</strong> beside the measurement's name. It holds
        <strong>Run sweep</strong> and <strong>Stop</strong>. During the pause, <strong>Continue</strong>
        takes the place of Run sweep. The bar also holds <strong>Save</strong>, <strong>Save as…</strong>,
        <strong>Save output impedance result</strong>, <strong>Clear</strong>, <strong>Screenshot</strong>
        and <strong>Report…</strong>.
      </li>
      <li>
        <strong>The chart card.</strong> Above the plot are a status strip, a toolbar with the readout
        chips, and a legend row. Below it is the results drawer with four tabs:
        <strong>Measurements</strong>, <strong>Annotations</strong>, <strong>Notes</strong> and
        <strong>History</strong>.
      </li>
    </ul>

    <h2>Sweep settings</h2>
    <p>
      These are in the <strong>Sweep</strong> panel. The panel is locked while a run is going.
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
          <td>Start (Hz)</td>
          <td>
            The lowest frequency. The sweep steps upward from here. The default is 20 Hz. It must be a
            few bins above zero. The panel tells you the lowest allowed value.
          </td>
        </tr>
        <tr>
          <td>End (Hz)</td>
          <td>
            The highest frequency. The default is 20000 Hz. The analyzer drops anything above 98 % of
            Nyquist (half the sample rate). The panel warns you when that cuts the run short.
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>
            How many points you get per octave. The default is 3, as in the tutorial. Every point is
            its own capture, and the run makes two passes. Read the time estimate first.
          </td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>
            How many records the analyzer averages before it keeps a point. The default is 1. More
            averages cost time in proportion. Raise it for a very high damping factor, where the two
            gains differ by hundredths of a decibel.
          </td>
        </tr>
        <tr>
          <td>Level mode</td>
          <td>
            <p>Three choices:</p>
            <ul>
              <li><strong>Generator voltage</strong> holds the drive constant.</li>
              <li><strong>DUT output voltage</strong> probes at 1 kHz first, in the first pass. It solves for the generator level that gives your target at the amplifier's output, into Load 1.</li>
              <li><strong>DUT output power</strong> does the same for a power target. It is the default.</li>
            </ul>
            <p>
              The second pass reuses the level found in the first. The tutorial measures at 1 W into 8 Ω
              (2.83 V). The app refuses a generator level above what your bench can play, before the run
              starts.
            </p>
          </td>
        </tr>
        <tr>
          <td>Level / Power, Unit</td>
          <td>
            The target and its unit. The label reads <strong>Power</strong> in the power mode and
            <strong>Level</strong> otherwise. The power mode offers W and mW. The voltage modes offer dBV,
            V and mV. Each mode remembers its own figure and unit.
          </td>
        </tr>
        <tr>
          <td>Load 1 (Ω)</td>
          <td>
            The resistor on the output for the first pass. It is R<sub>1</sub> in the solution. A power
            target converts through it. The FFT screen's power readouts share this box, because it is the
            same resistor.
          </td>
        </tr>
        <tr>
          <td>Load 2 (Ω)</td>
          <td>
            The resistor for the second pass. It is R<sub>2</sub>. Use any value that differs from Load 1.
            4 Ω after 8 Ω is the usual pair. The further apart the loads are, the bigger the gain
            difference, and the less noise matters. The box is greyed out when the second pass is open.
          </td>
        </tr>
        <tr>
          <td>Second pass open (no load) — not for tube amplifiers</td>
          <td>
            Takes the second pass with nothing on the output. This is the tutorial's arrangement. It
            gives the biggest possible gain difference.
            <strong>Never use it on a tube amplifier.</strong> Its output transformer needs a load
            whenever there is signal on it.
          </td>
        </tr>
        <tr>
          <td>Nominal (Ω)</td>
          <td>
            The load the damping factor is quoted against: DF = nominal / |Zout|. Specification sheets
            use 8 Ω whatever tap the amplifier was measured on. Leave it at 8 unless you want the figure
            for a particular tap.
          </td>
        </tr>
        <tr>
          <td>Right channel is reference</td>
          <td>
            Loops the right output to the right input. Both gains then carry their phase, and Zout
            comes out with its phase. See <em>Magnitude or complex</em> below.
          </td>
        </tr>
        <tr>
          <td>Adaptive resolution</td>
          <td>
            On by default. It sizes the FFT for each point. It also picks the sample rate from the top
            of the frequency range. The analyzer reads only the tone bin, so a 20 kHz run needs
            48 kHz rather than 192 kHz. Turn it off for a fixed record: 192 kHz and 131072 points where
            your bench has 192 kHz. Otherwise you get the same 1.465 Hz bin at a rate your bench does have.
          </td>
        </tr>
      </tbody>
    </table>
    <p>Under the controls, the panel shows what it is about to do:</p>
    <ul>
      <li>
        The <strong>Analysis</strong> line gives the sample rate, the FFT size and the bin width.
        Under adaptive resolution it gives the range of sizes.
      </li>
      <li>
        Two badges give <strong>≈ N points × 2</strong> and the estimated time. The estimate covers both
        passes and the one probe before the first. Your load change is not in it.
      </li>
      <li>The line <em>…plus however long the load change takes</em> reminds you of that.</li>
      <li>
        When End is too high, an amber line says <em>Above … Hz is beyond Nyquist — the sweep will
        stop there.</em>
      </li>
      <li>
        A red line explains why <strong>Run sweep</strong> is greyed out. Hover over the button to see
        the same text.
      </li>
    </ul>
    <p>The red line appears for any of these reasons:</p>
    <ul>
      <li>End is not above Start.</li>
      <li>Start is below the lowest frequency the record can read.</li>
      <li>The run has fewer than two points.</li>
      <li>Load 1 is not above 0 Ω.</li>
      <li>Load 2 is not above 0 Ω, and the second pass is not open.</li>
      <li>The two loads are equal. Two equal loads say nothing about Zout.</li>
      <li>Nominal is not above 0 Ω.</li>
      <li>The level is invalid, or above what the generator can play.</li>
    </ul>

    <h2>Running it</h2>
    <ol>
      <li>
        <strong>Press Run sweep.</strong> If the level mode is an output mode, the analyzer probes at
        1 kHz first. It then picks the input range. Then the first pass walks the grid once.
      </li>
      <li>
        <strong>Wait for the banner.</strong> The generator goes silent. An amber banner appears above the
        chart. It names your loads. For example: <em>Replace the 8.000 Ω load on the amplifier's output with
        the 4.000 Ω one</em>. With an open second pass it says <em>Disconnect the 8.000 Ω load</em>.
        <strong>Continue</strong> takes Run sweep's place in the bar and pulses. The status strip reads
        <em>First pass done · change the load, then press CONTINUE</em>.
      </li>
      <li>
        <strong>Swap the load. Leave the amplifier on, and everything else as it is.</strong>
      </li>
      <li>
        <strong>Press Continue.</strong> The second pass walks the same grid at the same generator
        level. The curve appears point by point, as each pair completes.
      </li>
    </ol>
    <p>
      The status strip names where the run is. It shows these words in turn:
    </p>
        <ul>
      <li><em>Determining generator level</em> (output modes only).</li>
      <li><em>Determining input range</em>.</li>
      <li><em>First load · point n of m</em>.</li>
      <li><em>Second load · point n of m</em>.</li>
      <li><em>Finished · N points, both passes</em>.</li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>
          During the pause, do not change anything else. Do not switch the amplifier off and on. A warm
          amplifier and a cold one have different output impedances. Do not touch the input range.
        </strong>
      </p>
    </div>
    <p>
      <strong>Stop</strong> ends the run at any time. It also silences the generator.
    </p>
    <ul>
      <li>Stopped during the first pass or the wait, it keeps nothing. One pass has no Zout in it.</li>
      <li>Stopped during the second pass, it keeps the pairs measured so far.</li>
    </ul>
    <p>
      While a run is going, the app refuses to switch to another measurement. The run holds the analyzer
      and the input range, including during the wait for Continue.
    </p>

    <h3>One input range for both passes</h3>
    <p>
      The two passes share one input range. The analyzer picks it in the first pass. It adds 6 dB of
      headroom for the second pass, where a lighter load raises the level. The range is then held.
    </p>
    <p>
      The reason is the size of the signal. A damping factor of 286 is a gain difference of 0.03 dB. A
      range step between the passes would add about a tenth of a decibel of error. That reads as three
      times the whole answer.
    </p>
    <p>
      The step-up safeguard stays on. It guards the input against clipping. If it does fire, the amber
      line names the points read at different ranges. Do not trust those points.
    </p>

    <h3>A break in the audio stream</h3>
    <p>
      The analyzer checks every point for audio lost while it was captured. A lost transfer splices the
      record. That leaves every figure looking plausible.
    </p>
    <ul>
      <li>A point that broke is measured again, once. This costs nothing when nothing breaks.</li>
      <li>If the retake breaks too, the app keeps the point. The amber line under the chart names it.</li>
    </ul>

    <h3>A tone that is not there</h3>
    <p>
      The analyzer also checks that the tone came back on the left input, the amplifier's loaded output.
      The tone's bin must stand 10 dB clear of the bins beside it. With no tone, both passes read the
      noise floor. A Zout solved from their difference is then noise that looks like a measurement.
    </p>
    <ul>
      <li>A point with no tone is measured once more. The amber line names it.</li>
      <li>
        Once three points have had no tone, and they outnumber the points that had one, the run stops.
        It says so.
      </li>
    </ul>

    <h3>Below what the measurement can resolve</h3>
    <p>
      Zout comes from the difference between two nearly equal gains. That is about a millidecibel per
      milliohm. A difference under <strong>0.005 dB</strong> is noise, not a reading.
    </p>
    <ul>
      <li>
        What that difference solves to, for your two loads, is the smallest Zout the run can tell from
        zero. For 8 Ω then 4 Ω it is <strong>4.61 mΩ</strong>. That is a damping factor of
        <strong>1736</strong> against 8 Ω.
      </li>
      <li>
        A point that solves below it is quoted as a bound: <strong>&lt; 4.61 mΩ</strong> and
        <strong>&gt; 1736</strong>. This holds in the chips, the Measurements tab and the report.
        The amber line counts these points.
      </li>
      <li>
        An excellent solid-state amplifier can fall below it everywhere. That is the right answer. Its
        damping factor is too high for this method to put a number on.
      </li>
      <li>
        A point can also solve to an impedance no source can have. That means the output read as if
        nothing were driving it. It gets its own sentence. It points to a dead or disconnected output,
        not a stiff one.
      </li>
    </ul>

    <h3>The amber line</h3>
    <p>
      The amber line sits above the chart. It appears the moment something is worth saying. For
      example, the resolution count grows during the second pass. The line shows before the curve exists.
    </p>
    <p>The line can say any of these things:</p>
    <ul>
      <li>The input range differed between the two passes at some points.</li>
      <li>Some points solved below the resolution.</li>
      <li>Some points solved to no impedance a source can have.</li>
      <li>Some magnitude-only points are as large as the load, so they are not to be trusted.</li>
      <li>Some points were kept flagged after a retake.</li>
      <li>The output-level probe could not reach the level you asked for.</li>
      <li>The generator clipped.</li>
    </ul>
    <p>
      The app saves the line with the result. It appears on the CSV's <code># warning:</code> line and
      in the report.
    </p>

    <h3>How long it takes</h3>
    <p>
      The estimate under the settings covers both passes and the probe before the first. The chart's
      status strip shows a time left, such as <em>about 2 min left</em>. It is measured from the points as
      they land.
    </p>
    <ul>
      <li>While the run waits for Continue, the strip shows no time.</li>
      <li>The timing starts again when the second pass does.</li>
      <li>So the minutes you spend changing the load are never taken for slow points.</li>
    </ul>

    <h2>What the chart shows</h2>
    <p>
      The chart plots <strong>Zout in ohms against frequency</strong>. It is the impedance chart, with a
      logarithmic ohm scale by default. The default window runs from 10 mΩ to 10 Ω and from 10 Hz to
      50 kHz. That fits a solid-state amplifier's milliohms and a tube amplifier's ohms together.
    </p>
    <p>
      There is one curve. The damping factor is <code>nominal / |Z|</code>, so it is the same
      measurement read the other way up. The <strong>damping-factor axis</strong> on the right labels
      round damping factors at the impedance each one matches. It works like a chart that carries °C on
      one side and °F on the other.
    </p>
    <ul>
      <li>Read ohms on the left and damping factor on the right.</li>
      <li>
        The ohm window and <strong>Autofit</strong> drive both axes.
      </li>
      <li>
        Move the cursor over the plot. The readout gives the pair together, such as
        <em>28.0 mΩ · DF 286</em>.
      </li>
      <li>
        Drag a box to zoom. Double-click to reset. <strong>Back</strong> steps to the last window.
      </li>
      <li>
        The chart's status strip and legend row show <em>No output impedance measured yet. Press Run
        sweep.</em> until the second pass has two points.
      </li>
    </ul>

    <h3>The readout chips</h3>
    <p>
      Three chips sit on the toolbar. They read off the curve, with the same arithmetic as the
      Measurements tab and the report.
    </p>
    <table class="manual-wrap">
      <thead><tr><th>Chip</th><th>What it shows</th></tr></thead>
      <tbody>
        <tr>
          <td>The frequency (about 1 kHz)</td>
          <td>
            Zout and the damping factor at the measured point nearest 1 kHz. The chip's label is that
            point's own frequency. Specifications quote this figure.
          </td>
        </tr>
        <tr>
          <td>Worst</td>
          <td>
            The highest impedance on the curve, which is the lowest damping factor. The chip also gives
            the frequency where it falls.
          </td>
        </tr>
        <tr>
          <td>Median</td>
          <td>The middle value of |Zout| over the whole curve.</td>
        </tr>
      </tbody>
    </table>
    <p>
      A point below the resolution shows as a bound, such as <strong>&lt; 4.61 mΩ</strong> and
      <strong>DF &gt; 1736</strong>. Before the second pass is measured, the chips show a short hint. It reads
      <em>Zout and the damping factor appear here once the second pass has measured.</em>
    </p>

    <h3>The toolbar and the legend row</h3>
    <table class="manual-wrap">
      <thead><tr><th>Control</th><th>What it does</th></tr></thead>
      <tbody>
        <tr>
          <td>Autofit</td>
          <td>
            Fits the frequency window to the measured band. It then fits the ohm and phase axes to the
            curves inside it. This covers the live run and every checked result. The damping-factor axis
            follows the ohm axis, because it is that window inverted.
          </td>
        </tr>
        <tr>
          <td>Set axis</td>
          <td>
            Opens a box to type the frequency window and the Zout window. It opens on the window now on
            screen. Zoom first, then <strong>Apply</strong>, to keep a zoom.
          </td>
        </tr>
        <tr>
          <td>Back, Reset</td>
          <td>Zoom buttons. Reset returns to the window set in the Range item.</td>
        </tr>
        <tr>
          <td>View</td>
          <td>
            <p>A menu with three groups:</p>
            <ul>
              <li><strong>Zout scale</strong>: <strong>Linear</strong> or <strong>Log</strong>. Log fits milliohms and ohms in one window, and mirrors the damping-factor axis. Linear reads a flat Zout as flat.</li>
              <li><strong>Thick lines</strong> and <strong>Show data points</strong>.</li>
              <li><strong>Autofit when measurement done</strong>.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Expand</td>
          <td>Makes the chart card fill the window.</td>
        </tr>
        <tr>
          <td>|Zout|</td>
          <td>
            A chip in the legend row, there once something is measured. Its sample sets the colour and style of
            the Zout curve for this measurement. The impedance screen shares these lines; see
            <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>, <em>Line colours</em>.
          </td>
        </tr>
        <tr>
          <td>DF axis</td>
          <td>A chip in the legend row. It draws or hides the damping-factor axis.</td>
        </tr>
        <tr>
          <td>Phase</td>
          <td>
            A chip in the legend row. It draws or hides the phase of Zout. It appears only for a
            referenced run. The curve is violet; the sample at the start of the chip changes it.
          </td>
        </tr>
        <tr>
          <td>Stored results</td>
          <td>
            One chip per stored output-impedance result. Each carries the dash it is drawn with; click
            that sample to give the result a style of its own. Click the name to show or hide that result.
            <strong>History</strong> in the drawer adds and removes them.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>The Range and Display items</h3>
    <p>These items on the icon rail set the same things as the toolbar, and a few more.</p>
    <table class="manual-wrap">
      <thead><tr><th>Control</th><th>What it does</th></tr></thead>
      <tbody>
        <tr>
          <td>Impedance axis: Scale</td>
          <td>
            <strong>Linear</strong> or <strong>Logarithmic</strong>. Log is the one scale that fits a
            solid-state amplifier's milliohms and a tube amplifier's ohms in one window.
          </td>
        </tr>
        <tr>
          <td>Bottom (Ω), Top (Ω)</td>
          <td>
            The ohm window. A log axis cannot reach zero, so the floor is 0.0001 Ω. A linear axis can
            start at 0. The two ends are held apart. The damping-factor axis follows this window.
          </td>
        </tr>
        <tr>
          <td>Show damping factor</td>
          <td>Draws the damping factor on a right-hand axis that mirrors the ohm axis. It is on by default.</td>
        </tr>
        <tr>
          <td>Show phase</td>
          <td>
            Draws the phase of Zout. Positive phase is inductive, such as an output coil. Near zero is
            resistive. The box is greyed out unless the run had <strong>Right channel is reference</strong>.
            It is off by default.
          </td>
        </tr>
        <tr>
          <td>Phase axis: Bottom (°), Top (°)</td>
          <td>
            The phase window, −90° to 90° by default. This section shows only while the phase is drawn.
            The two ends stay at least a small span apart. Your phase can then sit in one quadrant, such
            as +90° for a coil.
          </td>
        </tr>
        <tr>
          <td>Frequency range (Hz): From, To</td>
          <td>The frequency window. Type whole hertz. A From at or above To is refused.</td>
        </tr>
        <tr>
          <td>Display: Autofit when measurement done</td>
          <td>Fits all windows when a run ends. It is off by default.</td>
        </tr>
        <tr>
          <td>Display: Thick lines, Show data points</td>
          <td>The line style. Both are on by default.</td>
        </tr>
      </tbody>
    </table>
    <p>
      A <strong>stored</strong> run keeps its own nominal load and its own reference setting. Check it in
      <strong>History</strong>. The damping-factor axis and the <strong>Show phase</strong> box then
      describe that run, not whatever you measured last. A stored referenced run offers its phase even
      with nothing on the bench.
    </p>

    <h2>The Measurements tab</h2>
    <p>Open the <strong>Measurements</strong> tab of the results drawer. It leads with the result in words.</p>
    <ul>
      <li>
        <strong>The banner.</strong> When every point is below the resolution it is green and reads <em>Too low to measure — below
        this setup’s resolution</em>. It says the two passes differed by less than 0.005 dB at every point, and that the results are
        limits, not readings. Otherwise it is grey and gives Zout and the damping factor at 1 kHz, with the worst point and the median.
      </li>
      <li>
        <strong>Two large cards.</strong> <strong>Output impedance</strong> and <strong>Damping factor</strong>, at the point nearest
        1 kHz. A limit is marked <strong>&lt;</strong> and <strong>&gt;</strong>. The card says whether Zout is a magnitude that assumes
        Zout in phase with the load, or complex.
      </li>
      <li>
        <strong>Same limit at…</strong> When every quoted reading is below the resolution they are all the same figure. The tab says
        so in one line: 19.0 Hz, 902 Hz, 20.0 kHz, worst, median. Otherwise it gives a small table instead: <strong>Zout and DF</strong> at
        the points nearest <strong>20 Hz, 1 kHz and 20 kHz</strong>, <strong>Worst</strong> with the frequency it falls at, and
        <strong>Median</strong>.
      </li>
      <li>
        <strong>The log scale.</strong> From 1 mΩ to 10 Ω, with the damping factor each tick stands for under it. For a limit it hatches
        the region under the limit and says <em>true Zout is here</em>. For a reading it draws the range of the quoted points and rings
        the one at 1 kHz.
      </li>
      <li>
        <strong>How it was measured.</strong> <strong>Loads</strong>: your two loads, or <em>open</em>. <strong>Gain at 1 kHz</strong>: the
        two gains the 1 kHz reading came from, in dB, and whether they are identical or by how much they differ. <strong>Generator</strong>:
        the level both passes ran at, in dBV. <strong>Input range</strong>: the range both passes were read at. <strong>Model</strong>:
        <em>magnitude only</em>, which assumes Zout in phase with the load, or <em>complex</em> with the reference on.
      </li>
      <li>
        <strong>Series equivalent at</strong> the top of the band, for a referenced run. It gives the
        series resistance R and, when the phase is inductive, the inductance L. An output coil reads here.
      </li>
      <li>
        <strong>The limit, with its working.</strong> For a limit the card shows the formula and what it gives, and the lever that
        lowers it: more contrast between the loads, or more averaging to resolve a smaller gain step.
      </li>
    </ul>
    <p>
      A point below the resolution reads as a bound, as described above. The amber line above the chart is not printed again in the tab
      when the banner already says it. If every point read zero, the tab says so. It tells you the simulator's <strong>Zout</strong>
      box is at <em>None</em>.
    </p>
    <p>
      A saved result keeps the Zout curve and both gain passes. It exports as CSV, with Zout in ohms and
      the gains in dB. It overlays on the chart like any other result. It is reported with this table.
    </p>

    <h2>Examples from the simulator</h2>
    <p>
      You can repeat every example here without hardware. The figures below were read off the simulator.
      A random noise draw can change the last digit.
    </p>
    <p>For all of them, start from the simulator's default state:</p>
    <ul>
      <li>The <strong>DUT</strong> box is <strong>Straight wire</strong>.</li>
      <li>Noise is on. Hum is off. Harmonics are on.</li>
      <li>Add an <strong>Output impedance</strong> measurement. Leave every setting at its default.</li>
    </ul>

    <h3>Example 1: a solid-state output, magnitude only</h3>
    <p>
      In the status bar, set <strong>Zout</strong> to <strong>0.03 Ω + 1.5 µH</strong> and
      <strong>Load</strong> to <strong>8 Ω</strong>. Press <strong>Run sweep</strong>.
    </p>
    <p>
      The sweep has 30 points per pass, at 3 steps per octave from 20 Hz to 20 kHz. The sample rate is
      48 kHz. The panel estimates about 1 minute 5 seconds. The first pass took about 33 seconds.
      The whole run took 67 seconds, with no wait for you.
    </p>
    <ManualShot
      shot="output-impedance-panel"
      :width="1600"
      :height="900"
      alt="The Sweep panel floating over the Output impedance screen at its defaults: Start 20, End 20000, 3 steps per octave, Level mode DUT output power at 1 W, Load 1 of 8 ohm, Load 2 of 4 ohm, Nominal 8 ohm."
      caption="The Sweep panel at its defaults. Press Alt+1 to open it. The estimate and Analysis line are at its foot."
    />
    <p>
      When the first pass ends, the run pauses. At that moment, set the status bar's <strong>Load</strong>
      to <strong>4 Ω</strong>, then press <strong>Continue</strong>. On a real bench, you would swap the
      resistor.
    </p>
    <ManualShot
      shot="output-impedance-pause"
      :width="1354"
      :height="762"
      alt="The Output impedance screen at the pause. An amber banner above the chart asks you to replace the 8 ohm load with the 4 ohm one. A pulsing Continue button and a red Stop button sit in the measurement bar. The chart is empty."
      caption="The pause. The generator is silent. Continue has taken the place of Run sweep. The chart stays empty, because one pass has no Zout in it."
    />
    <ManualShot
      shot="output-impedance-magnitude"
      :width="1354"
      :height="762"
      alt="The finished run. A flat black Zout curve near 28 milliohm from 20 hertz to a few kilohertz, rising to about 82 milliohm at 20 kilohertz. The damping-factor axis is on the right."
      caption="The finished run. Zout is flat at 28.0 mΩ, then rises above 5 kHz."
    />
    <p>How to read it:</p>
    <ul>
      <li>
        The chips read <strong>902.3 Hz: 28.0 mΩ, DF 286</strong>, <strong>Worst 82.2 mΩ, DF 97.3
        at 20.0 kHz</strong> and <strong>Median 28.0 mΩ</strong>. The nearest point to 1 kHz is 902.3 Hz,
        so that is the chip's label.
      </li>
      <li>
        The flat part is the amplifier's 0.028 Ω of resistance. It gives a damping factor of 286 into 8 Ω.
        That matches the model.
      </li>
      <li>
        The rise at the top is the output coil. Magnitude only, it reads only 82.2 mΩ at 20 kHz. The
        coil's own reactance at 20 kHz is 0.19 Ω. Example 2 shows why the two differ.
      </li>
      <li>There is no amber line. Every point is above the 4.61 mΩ resolution.</li>
    </ul>
    <ManualShot
      shot="output-impedance-measurements"
      :width="1292"
      :height="649"
      alt="The Measurements tab open under the chart. A grey banner reads Output impedance 28.0 milliohm at 902 hertz, damping factor 286. Two large cards give 28.0 milliohm and 286. A table lists 19.0 hertz, 902 hertz and 20.0 kilohertz, then Worst and Median, each with Zout and DF. A log scale shows the range. A card on the right gives the loads, the two gains at 1 kHz, the generator level, the input range and the model."
      caption="The Measurements tab for the same run."
    />
    <p>The lower lines give the run facts:</p>
    <ul>
      <li><strong>Loads 8 Ω · 4 Ω</strong>, two passes.</li>
      <li>
        <strong>Gain at 1 kHz: −0.03 dB · −0.06 dB</strong>, which differ by 0.030 dB. Check it. A 28 mΩ source into 8 Ω gives
        20 log<sub>10</sub>(8 / 8.028) = −0.030 dB.
      </li>
      <li><strong>Generator 9.06 dBV</strong>, which is 1 W into 8 Ω (9.03 dBV) after the probe.</li>
      <li><strong>Input range 24 dBV</strong>, held for both passes.</li>
    </ul>

    <h3>Example 2: the same amplifier, with the reference</h3>
    <p>
      Set <strong>Load</strong> back to <strong>8 Ω</strong>. Open <strong>Sweep</strong>. Tick
      <strong>Right channel is reference</strong>. Run again, and swap to 4 Ω at the pause. In the legend
      row, press <strong>Phase</strong> to draw the phase.
    </p>
    <ManualShot
      shot="output-impedance-referenced"
      :width="1354"
      :height="762"
      alt="The finished referenced run. The black Zout curve is flat near 28 milliohm and rises to about 540 milliohm at 20 kilohertz. A dashed violet phase curve rises from 0 degrees to nearly 90 degrees."
      caption="Same amplifier, referenced. The coil now shows, and the phase rises toward +90°."
    />
    <ul>
      <li>
        The chips read <strong>902.3 Hz: 29.3 mΩ, DF 273</strong> and <strong>Worst 540.3 mΩ, DF 14.8
        at 20.0 kHz</strong>. The median is 28.6 mΩ.
      </li>
      <li>
        At 20 kHz the referenced run reads <strong>540.3 mΩ</strong>. The magnitude-only run read 82.2 mΩ.
        <strong>Only the reference shows the coil.</strong>
      </li>
      <li>
        The phase rises from about 0° to nearly +90° (87° at 20 kHz). A positive phase means the
        impedance is inductive.
      </li>
      <li>
        The Measurements tab quotes <strong>Series equivalent at 20.0 kHz: R 28.0 mΩ · L 4.29 µH</strong>.
        The resistance is the 0.028 Ω of the model. The coil is larger than the model's 1.5 µH. See the
        note below.
      </li>
      <li>At 902 Hz the two methods differ by 1.3 mΩ. That is inside the 4.61 mΩ resolution.</li>
    </ul>
    <ManualShot
      shot="output-impedance-referenced-measurements"
      :width="1292"
      :height="649"
      alt="The Measurements tab of the referenced run. A grey banner reads Output impedance 29.3 milliohm at 902 hertz, damping factor 273. The note under the first card reads complex, right channel is the reference. The table shows 540.3 milliohm at 20 kilohertz. The right card adds a Series at 20.0 kHz row, R 28.0 milliohm, L 4.29 microhenry, and the model reads complex."
      caption="The Measurements tab of the referenced run. It adds the series equivalent and names the method."
    />
    <div class="manual-note">
      <p>
        The coil reads 4.29 µH, not 1.5 µH, because of the simulator. Its filters are not pre-warped. At
        a 48 kHz sample rate, the top of the band leans on the sample rate. At 192 kHz the coil reads
        0.19 Ω at 20 kHz, the analog figure. Real hardware does not behave this way.
      </p>
    </div>

    <h3>Example 3: a tube amplifier, magnitude only and referenced</h3>
    <p>
      Set <strong>Zout</strong> to <strong>2 Ω + 0.3 mH</strong> and <strong>Load</strong> to
      <strong>8 Ω</strong>. Open <strong>Sweep</strong> and set <strong>Steps per octave</strong> to 2. This
      gives 20 points per pass. Swap to 4 Ω at the pause. Press <strong>Autofit</strong> after each run.
    </p>
    <ManualShot
      shot="output-impedance-tube-magnitude"
      :width="1354"
      :height="762"
      alt="A magnitude-only run on the tube amplifier model. An amber line above the chart warns that Zout solved to 4 ohm or more. The curve is flat near 2 ohm, then climbs steeply to about 1.5 kilohm at 20 kilohertz."
      caption="Tube amplifier, magnitude only, after Autofit. The curve runs away above about 2 kHz."
    />
    <ManualShot
      shot="output-impedance-tube-referenced"
      :width="1354"
      :height="762"
      alt="The same tube amplifier measured with the reference. The Zout curve is flat near 2 ohm and rises to about 108 ohm at 20 kilohertz. The window is 2 to 200 ohm. A dashed phase curve rises from 0 to nearly 90 degrees."
      caption="The same amplifier, referenced. The curve is smooth, and the phase shows an inductance."
    />
    <p>The two runs read the same amplifier. Compare them:</p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Reading</th><th>Magnitude only</th><th>Referenced</th></tr>
      </thead>
      <tbody>
        <tr><td>19.0 Hz</td><td>2.000 Ω (DF 4.00)</td><td>2.000 Ω (DF 4.00)</td></tr>
        <tr><td>1.09 kHz</td><td>2.562 Ω (DF 3.12)</td><td>2.870 Ω (DF 2.79)</td></tr>
        <tr><td>Worst, at 20.0 kHz</td><td>1457.7 Ω (DF 0.01)</td><td>107.9 Ω (DF 0.07)</td></tr>
        <tr><td>Median</td><td>2.202 Ω</td><td>2.346 Ω</td></tr>
        <tr><td>Series equivalent at 20 kHz</td><td>not available</td><td>R 1.999 Ω · L 858.16 µH</td></tr>
      </tbody>
    </table>
    <ul>
      <li>At low frequencies both read the transformer's 2 Ω. The damping factor is 4.</li>
      <li>
        The magnitude-only run reads 1457.7 Ω at 20 kHz. The referenced run reads 107.9 Ω. The
        magnitude-only figure is wrong. This is the run-away described under <em>Magnitude or complex</em>.
      </li>
      <li>
        <strong>The amber line warns you.</strong> It names the points where Zout reached 4 Ω, the smaller
        load: 2.27 kHz, 3.23 kHz, 4.64 kHz, 6.7 kHz, 9.7 kHz, 13.92 kHz and one more. It tells you to turn
        on <strong>Right channel is reference</strong>.
      </li>
      <li>
        The referenced run carries no amber line. The ratio is complex, so the solve is exact.
      </li>
      <li>
        The generator is 11.12 dBV in both runs. That is the level that puts 1 W into 8 Ω behind a
        2 Ω source. The gains at 1 kHz are −2.118 dB and −4.005 dB.
      </li>
      <li>
        The referenced 107.9 Ω at 20 kHz exceeds the 37.8 Ω of the analog 2 Ω + 0.3 mH model. The cause
        is the same simulator effect as in Example 2.
      </li>
    </ul>

    <h3>Example 4: an ideal source</h3>
    <p>
      Set <strong>Zout</strong> to <strong>None</strong> and <strong>Load</strong> to <strong>8 Ω</strong>.
      Run, and swap to 4 Ω at the pause. This run used 2 steps per octave. The amplifier has no output
      impedance, so the load makes no difference.
    </p>
    <ManualShot
      shot="output-impedance-none"
      :width="1354"
      :height="762"
      alt="A finished run with Zout set to None. The chart is empty. The three chips read less than 4.6 milliohm, with a damping factor above 1736. An amber line above the chart explains the resolution."
      caption="An ideal source. Every point is below the resolution, so the chart has no curve."
    />
    <ul>
      <li>
        The chips read <strong>&lt; 4.6 mΩ</strong> with <strong>DF &gt; 1736</strong>. Each reading is a
        bound, not a figure.
      </li>
      <li>
        The amber line reads: <em>At every point the two passes' gains differed by less than 0.005 dB,
        the finest difference this measurement resolves…</em>
      </li>
      <li>The two gains at 1 kHz are −0.000 dB and 0.000 dB. The generator is 9.03 dBV.</li>
      <li>
        The simulator's own hint above the amber line says that Zout is None. That is correct, not broken.
      </li>
    </ul>
    <p>The Measurements tab says the same thing in its own way.</p>
    <ManualShot
      shot="output-impedance-measurements-limit"
      :width="1292"
      :height="497"
      alt="The Measurements tab of the ideal-source run. A green banner reads Too low to measure, below this setup resolution. The Output impedance card reads less than 4.61 milliohm and the Damping factor card more than 1736. A line reads Same limit at 19.0 hertz, 902 hertz, 20.0 kilohertz, worst, median. A log scale hatches the region under the 4.61 milliohm resolution limit and says true Zout is here. A card gives the formula for the limit."
      caption="An ideal source on the Measurements tab. The banner leads. The five identical rows are one line. The scale shows where the true value lies."
    />
    <ul>
      <li>The banner says the 8 Ω and 4 Ω passes differed by less than 0.005 dB at every point. The amber line above the chart is not repeated in the tab.</li>
      <li>The two cards read <strong>&lt; 4.61 mΩ</strong> and <strong>&gt; 1736</strong>. The tab gives the limit to three figures.</li>
      <li>The hatched region on the scale is where the true Zout must be.</li>
      <li>
        The <strong>Limit</strong> line gives the formula and the lever. For 8 Ω then 2 Ω, the same 0.005 dB step solves to about
        1.54 mΩ, so more contrast between the loads lowers the limit.
      </li>
    </ul>

    <h3>The other panels</h3>
    <p>
      The <strong>Range</strong> panel holds the three axis windows. The
      <strong>Display</strong> panel holds the line style. The toolbar's <strong>View</strong> menu holds
      the same switches.
    </p>
    <ManualShot
      shot="output-impedance-range"
      :width="1600"
      :height="900"
      alt="The Range panel floating over a finished referenced run. It shows the Impedance axis section with Scale, Bottom and Top in ohms, and the Show damping factor and Show phase switches. Below are the Phase axis and Frequency range sections."
      caption="The Range panel (Alt+2) with a phase drawn. The Phase axis section shows only while the phase is on."
    />
    <ManualShot
      shot="output-impedance-view-menu"
      :width="1354"
      :height="500"
      alt="The View menu open on the chart toolbar. It has an Axis group with the Zout scale switch, a Lines group with Thick lines and Show data points, and the Autofit when measurement done switch."
      caption="The toolbar's View menu."
    />

    <h2>Magnitude or complex</h2>
    <p>
      The <strong>Right channel is reference</strong> box chooses between two methods. Each has a cost.
    </p>
    <h3>Magnitude only (the box is off)</h3>
    <p>
      Each pass reads the tone's <em>level</em> on the left input. The ratio between the passes is a
      ratio of levels. This is the figure the QA40x software reports. It assumes Zout is in phase with the
      load. A reactive Zout is therefore read wrong.
    </p>
    <ul>
      <li>
        <strong>While Zout is small against the loads, it reads low.</strong> An output coil's
        reactance is at right angles to the load. So <code>|1 + Zout/R|</code> barely moves. The
        tutorial's own BC-1 shows this. Its automated test read 0.066 Ω at 20 kHz. Its 1.5 µH coil
        computes to 0.19 Ω. Its author noted this as "a bit higher than measured by this test".
      </li>
      <li>
        <strong>Once Zout is comparable with the loads, it reads high.</strong> With two loads it runs
        away. The arithmetic that turns the two gains into an impedance divides by a number heading for
        zero.
      </li>
      <li>
        A tube amplifier's output transformer is the usual case. Take 2 Ω behind 0.3 mH of leakage
        inductance, measured into 8 Ω then 4 Ω. It reads 2.47 Ω at 1 kHz against a true 2.75. It reads
        47 Ω at 10 kHz against 19, and 180 Ω at 20 kHz against 38.
      </li>
      <li>With an open second pass, a reactive Zout only ever reads low.</li>
    </ul>
    <p>
      The app flags this. Wherever a magnitude-only run's Zout reaches the smaller load, the amber line
      names those points. It says which way they are off. You cannot correct them afterwards. A ratio of
      levels does not say how much of Zout is reactive.
    </p>
    <h3>Complex (the box is on)</h3>
    <p>
      The right output is looped to the right input in both passes. Each gain is measured as a complex
      value, with its phase. The ratio is then complex, and Zout comes out with its phase.
    </p>
    <ul>
      <li>The coil is recovered at its true size.</li>
      <li>The Measurements tab quotes the series R and L at the top of the band.</li>
      <li>The method costs one cable.</li>
      <li>Both methods agree on a resistive Zout.</li>
    </ul>
    <div class="manual-note">
      <p>
        Use the complex method for any solid-state amplifier. Use it for a tube amplifier too, if you
        want to trust the result at 10 kHz or above.
      </p>
    </div>

    <h2>Why there is no stimulus choice here</h2>
    <p>
      The
      <button type="button" class="manual-link" @click="showPage('impedance')">impedance</button>
      screen offers a chirp and pink noise beside its stepped sine. This screen deliberately does not.
      Both were built here and measured on a real amplifier on 2026-10-28. They were removed again.
      They are not wrong. They are weak in the place that matters.
    </p>
    <p>
      <strong>This measurement is a difference between two nearly equal gains.</strong> Take 8 Ω then
      4 Ω and an amplifier of about 0.9 Ω. The two passes differ by only 0.84 dB. That is roughly
      <strong>a millidecibel of gain error per milliohm</strong>. A tenth of a decibel is 0.125 Ω.
    </p>
    <ul>
      <li>A stepped sine puts the whole drive into one bin at a time.</li>
      <li>A chirp or a noise sequence spreads the same energy over some sixteen thousand bins.</li>
      <li>That is about <strong>40 dB less signal per measured point</strong>.</li>
      <li>Averaging and smoothing win back a good deal of that. They do not win back forty decibels.</li>
    </ul>
    <p>
      Measured on a push-pull EL84 at 1 W, as the column-to-column spread inside each band:
    </p>
    <table class="manual-table">
      <thead>
        <tr><th>Band</th><th>Chirp</th><th>Pink noise</th><th>Stepped sine</th></tr>
      </thead>
      <tbody>
        <tr><td>20 – 50 Hz</td><td>&plusmn; 0.281 &Omega;</td><td>&plusmn; 0.604 &Omega;</td><td><strong>&plusmn; 0.007 &Omega;</strong></td></tr>
        <tr><td>50 – 200 Hz</td><td>&plusmn; 0.071</td><td>&plusmn; 0.313</td><td><strong>&plusmn; 0.001</strong></td></tr>
        <tr><td>200 Hz – 1 kHz</td><td>&plusmn; 0.013</td><td>&plusmn; 0.078</td><td><strong>&plusmn; 0.001</strong></td></tr>
        <tr><td>1 – 5 kHz</td><td>&plusmn; 0.008</td><td>&plusmn; 0.027</td><td>&plusmn; 0.048</td></tr>
      </tbody>
    </table>
    <p>
      All three agreed on the <em>answer</em>. The underlying gain step came out within 1.4 % on every
      one. So the broadband pair measured correctly. It only scattered.
    </p>
    <p>
      The scatter falls where it hurts most. <strong>Damping factor is read for what an amplifier does at
      the bottom of the band.</strong> That is exactly where a broadband stimulus is weakest and the
      stepped sine is near-perfect. Above a kilohertz the chirp is actually the tighter of the two. That
      is of no use to anybody. So the stepped sine is the only stimulus offered. Its cost is honest: two
      sweeps of a minute or more, with a load change by hand in between.
    </p>
    <div class="manual-note">
      <p>
        One thing the removed pair taught is worth keeping. <strong>Coherence cannot warn you about
        this.</strong> Both passes of a broadband run reported a coherence of 0.99999. The impedance
        solved from their difference was visibly wrong. Each <em>gain</em> really was measured that well.
        Their <em>difference</em> is what is delicate. The same holds for the stepped sine. So the check
        worth making is to run it twice, not to trust any single quality figure.
      </p>
    </div>

    <h2>Against the simulator</h2>
    <p>
      The simulator's amplifier is an ideal source until you set the status bar's <strong>Zout</strong>
      box. The <strong>Zout</strong> and <strong>Load</strong> boxes are always shown on this screen.
    </p>
    <ul>
      <li>
        <strong>None</strong> is an ideal source. The load makes no difference.
      </li>
      <li>
        <strong>0.03 Ω + 1.5 µH</strong> is a solid-state output. It is the tutorial's BC-1. The damping
        factor is 286 at low frequencies. Its coil dominates at 20 kHz.
      </li>
      <li>
        <strong>2 Ω + 0.3 mH</strong> is a tube amplifier's transformer leakage. The damping factor is 4.
      </li>
    </ul>
    <p>
      Zout is separate from the <strong>DUT</strong> box. A DUT model is the amplifier's open-circuit
      response. It has no output impedance of its own. So the two compose. Pick the DUT for the frequency
      response you want to see. Pick Zout for the damping factor.
    </p>
    <ol>
      <li>Set <strong>Load</strong> to 8 Ω.</li>
      <li>Press <strong>Run sweep</strong>.</li>
      <li>When the banner appears, set <strong>Load</strong> to 4 Ω, or to <em>Open</em> for the open method.</li>
      <li>Press <strong>Continue</strong>. This is the same swap a real bench needs.</li>
    </ol>
    <p>
      With Zout at <em>None</em>, the amplifier has no output impedance at all. The run reads exactly
      that. You get nothing on the chart and dashes in the panel. That is correct, not broken.
    </p>
    <p>
      The simulator's output stage is a divider applied after the DUT model and before the crosstalk and
      the noise. With Zout at None or Load at Open, it does nothing at all. While both are set, it is part
      of the simulated amplifier. Every other measurement sees it too. See
      <button type="button" class="manual-link" @click="showPage('simulator')">Simulator</button>.
    </p>
    <p>
      The coil reads larger than its analog 0.19 Ω at 48 kHz. The simulator's filters are not pre-warped,
      so the top of the band leans on the sample rate. At 192 kHz it lands on 0.19 Ω.
    </p>

    <div class="manual-note">
      <p>
        This is the load-step method: two loads, or a load and an open circuit. The other way to measure
        an output impedance is to drive the output backwards. You feed it through a resistor from a
        second source, with the amplifier's input shorted. That is the
        <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
        measurement with a 100 Ω reference resistor. It needs no pause.
      </p>
    </div>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run the measurement.
      The formulas are the ones in <code>OutputImpedanceMath</code> and <code>OutputImpedanceRunner</code>.
    </p>

    <ManualDiagram
      :chart="maths"
      label="The arithmetic at one frequency: the gain into each load, their ratio q, the solved Zout, then the damping factor, and the check against the resolution."
      caption="The calculation behind one frequency, from the top down."
    />

    <h3>1. The model: a source behind an impedance</h3>
    <p>
      The amplifier is an ideal voltage source <ManualMath tex="V_o" /> in series with a complex output
      impedance <ManualMath tex="Z" />. A load <ManualMath tex="R" /> across it forms a divider. The gain
      from the open-circuit voltage to the voltage at the terminals is
    </p>
    <ManualMath display tex="G=\frac{V_{out}}{V_o}=\frac{R}{R+Z}" />
    <p>
      The runner measures this gain into <ManualMath tex="R_1" /> (Load 1) and then into
      <ManualMath tex="R_2" /> (Load 2). The generator level is the same in both passes, so
      <ManualMath tex="V_o" /> cancels from their ratio. Call it <ManualMath tex="q=G_2/G_1" />.
    </p>

    <h3>2. Solving for Zout</h3>
    <p>With <ManualMath tex="G_1=R_1/(R_1+Z)" /> and <ManualMath tex="G_2=R_2/(R_2+Z)" /> the ratio is</p>
    <ManualMath display tex="q=\frac{R_2\,(R_1+Z)}{R_1\,(R_2+Z)}" />
    <p>Solving that for <ManualMath tex="Z" /> gives the formula the app uses at every frequency:</p>
    <ManualMath display tex="Z_{out}=\frac{R_1R_2\,(q-1)}{R_2-R_1\,q}" />
    <p>
      With the second pass open, <ManualMath tex="R_2\to\infty" />. The expression reduces to the
      tutorial's formula, since <ManualMath tex="q=(R_1+Z)/R_1" />:
    </p>
    <ManualMath display tex="Z_{out}=R_1\,(q-1)" />
    <p>
      For a resistive <ManualMath tex="Z" /> the denominator equals
      <ManualMath tex="R_2\,(R_2-R_1)/(R_2+Z)" />. It has the sign of <ManualMath tex="R_2-R_1" /> and never
      reaches zero. Noise can still push a measured <ManualMath tex="q" /> to the wrong side, on a very high
      damping factor. A denominator at zero or on the wrong side is then clamped. The same applies to any
      result that is not finite or is above the ceiling of <ManualMath tex="10^{9}\ \Omega" />. All of
      them return <ManualMath tex="10^{9}\ \Omega" /> rather than a negative or infinite resistance.
    </p>

    <h3>3. Where q comes from</h3>
    <p>
      At each frequency the runner reads the left input's level at the tone bin,
      <ManualMath tex="L_{\mathrm{dBV}}" />. The tone is snapped to a bin and the record is Hann-windowed,
      as on every stepped sweep. Only the tone bin is read.
    </p>
    <ul>
      <li>
        <strong>Magnitude only.</strong> The gain is the level against the generator level, and
        <ManualMath tex="q" /> is real:
      </li>
    </ul>
    <ManualMath display tex="G_{\mathrm{dB}}=L_{\mathrm{dBV}}-A_{\mathrm{gen}},\qquad q=10^{(G_{2,\mathrm{dB}}-G_{1,\mathrm{dB}})/20}" />
    <ul>
      <li>
        <strong>Complex.</strong> Both generator channels play the same tone. The gain is the left level
        against the right one, and the phase is the argument of the left-to-right ratio of the bin's
        complex value. The app unwraps the phase across each pass. Both gains are relative to the same
        reference tap, so the record's arbitrary start cancels out of each:
      </li>
    </ul>
    <ManualMath display tex="G_{\mathrm{dB}}=L_{\mathrm{dBV}}-R_{\mathrm{dBV}},\qquad \varphi=\arg\frac{X_L}{X_R},\qquad q=10^{(G_{2,\mathrm{dB}}-G_{1,\mathrm{dB}})/20}\,e^{\,j(\varphi_2-\varphi_1)}" />
    <p>
      Magnitude only, the solved impedance is real by construction. The app floors it at zero:
      <ManualMath tex="Z_{out}=\max\!\big(0,\ \operatorname{Re}Z\big)" />. Noise can put the two readings a hair
      the wrong way round, and a negative resistance is not something this method can report.
    </p>

    <h3>4. Damping factor</h3>
    <ManualMath display tex="\mathrm{DF}=\frac{R_{nom}}{|Z_{out}|}" />
    <p>
      <ManualMath tex="R_{nom}" /> is the <strong>Nominal (Ω)</strong> box. The app shows no damping
      factor where <ManualMath tex="|Z_{out}|\le 1\ \mu\Omega" />, the impedance of an ideal source. The
      stored curve is in dB re 1 Ω, <ManualMath tex="20\log_{10}\max(|Z|,\,10^{-9})" />. So zero is
      floored at −180 dB.
    </p>

    <h3>5. Resolution: why 4.61 mΩ</h3>
    <p>
      For small <ManualMath tex="Z" /> a load <ManualMath tex="R" /> gives
      <ManualMath tex="G\approx 1-Z/R" />. In decibels the two passes then differ by
    </p>
    <ManualMath display tex="\Delta G_{\mathrm{dB}}\approx 8.686\,Z\left(\frac{1}{R_1}-\frac{1}{R_2}\right)" />
    <p>
      For 8 Ω then 4 Ω that is about 1.09 dB per ohm, or a millidecibel per milliohm. The app takes
      0.005 dB as the smallest gain difference it claims to resolve. The resolution is the Zout that this
      step solves to, for your two loads:
    </p>
    <ManualMath display tex="Z_{res}=\left|Z_{out}(q_{res})\right|,\qquad q_{res}=\begin{cases}10^{-0.005/20}&amp;R_2\lt R_1\\[2pt] 10^{+0.005/20}&amp;\text{otherwise}\end{cases}" />
    <p>
      The step goes the way a real source moves the level: down into a heavier load, up into a lighter or
      open one. For 8 Ω then 4 Ω the value is 4.61 mΩ, and the damping factor is 8 / 0.00461, about 1736.
      With an open second pass it also comes to 4.61 mΩ. A point with
      <ManualMath tex="|Z_{out}|\lt Z_{res}" /> is quoted as <strong>&lt; Z<sub>res</sub></strong>. Its damping
      factor is quoted as <strong>&gt; R<sub>nom</sub> / Z<sub>res</sub></strong>. A point at
      <ManualMath tex="10^{9}\ \Omega" /> is counted separately, as no impedance a source can have. The 0.005 dB
      figure is the app's own choice.
    </p>

    <h3>6. Magnitude only, and a reactive Zout</h3>
    <p>
      A ratio of levels cannot tell resistance from reactance. Write <ManualMath tex="Z=r+jX" />. The level
      sees <ManualMath tex="|R+Z|" />. For an open second pass and <ManualMath tex="X\ll R_1" />, to second
      order,
    </p>
    <ManualMath display tex="Z_{est}=R_1\left(\frac{|R_1+Z|}{R_1}-1\right)\approx r+\frac{X^{2}}{2R_1}" />
    <p>
      The reactance enters only as <ManualMath tex="X^{2}/2R_1" />. An output coil of 0.19 Ω at 20 kHz
      contributes about 2 mΩ. So it reads low while it is small against the loads. This expansion is the
      manual's own working. The runner does not compute it.
    </p>
    <p>
      With two loads the error changes sign. The solve's denominator,
      <ManualMath tex="R_2-R_1q" />, heads for zero as <ManualMath tex="|Z|" /> grows. For a resistive
      <ManualMath tex="Z" /> it is <ManualMath tex="R_2(R_2-R_1)/(R_2+Z)" />, which is already half its
      low-<ManualMath tex="Z" /> value when <ManualMath tex="Z=R_2" />. So the runner flags every
      magnitude-only point whose solved <ManualMath tex="|Z_{out}|" /> reaches
    </p>
    <ManualMath display tex="Z_{lim}=\begin{cases}\min(R_1,R_2)&amp;\text{two loads}\\ R_1&amp;\text{open second pass}\end{cases}" />
    <p>
      A referenced run solves the complex ratio and is exact there, so it is never flagged. The
      simulator's own check against a closed form is
      <ManualMath tex="Z_{out}=R_L\,(1/H-1)" />, with <ManualMath tex="H" /> the sampled divider's response.
      It is the divider's impedance at the run's sample rate, not the analog figure.
    </p>

    <h3>7. One input range, with 6 dB of headroom</h3>
    <p>
      Into a lighter load the level rises. For an open second pass,
      <ManualMath tex="G_2/G_1=(R_1+Z)/R_1\le 2" /> while <ManualMath tex="Z\le R_1" />, that is while the
      damping factor against <ManualMath tex="R_1" /> is at least 1. So the runner picks the input range
      from the first pass's probed peak plus <strong>6 dB</strong> (a factor of two). It then holds the range
      and suppresses step-down. Step-up stays live as the clip backstop. A step between the passes moves
      the measured ratio by an error comparable to the signal, which is why the range is held.
    </p>

    <h3>8. The level targets</h3>
    <p>
      A voltage target in dBV is <ManualMath tex="20\log_{10}V" />. A power target converts through
      Load 1, with the voltages in rms:
    </p>
    <ManualMath display tex="V=\sqrt{P\,R_1},\qquad 1\ \mathrm{W}\ \text{into}\ 8\ \Omega:\ V=2.83\ \mathrm{V}\ (9.03\ \mathrm{dBV})" />
    <p>
      In the two output modes the first pass probes the loaded output at 1 kHz and solves for the generator
      level that reaches the target. The second pass reuses that level. The ratio is the measurement, so the
      drive must not move.
    </p>

    <h3>9. The readings</h3>
    <ul>
      <li>
        The <strong>20 Hz, 1 kHz and 20 kHz</strong> points are the measured points nearest each target in
        log frequency: the index <ManualMath tex="i" /> that minimises <ManualMath tex="|\ln f_i-\ln f_{target}|" />.
      </li>
      <li><strong>Worst</strong> is the largest <ManualMath tex="|Z_{out}|" /> on the curve. <strong>Median</strong> is the median of <ManualMath tex="|Z_{out}|" /> over all points.</li>
      <li>
        <strong>Series equivalent</strong>, at the last point of a referenced run, with phase
        <ManualMath tex="\varphi" /> and frequency <ManualMath tex="f" />:
      </li>
    </ul>
    <ManualMath display tex="R=|Z|\cos\varphi,\qquad X=|Z|\sin\varphi,\qquad L=\frac{X}{2\pi f}\ \ (X\gt 0)" />

    <h3>10. Why only a stepped sine</h3>
    <p>
      The signal in <ManualMath tex="\Delta G" /> is about a millidecibel per milliohm. A stepped sine puts
      the whole drive into one bin. A chirp or a noise sequence spreads the same energy over some sixteen
      thousand bins:
    </p>
    <ManualMath display tex="10\log_{10}(16\,000)\approx 42\ \mathrm{dB}" />
    <p>
      That is the "about 40 dB less signal per measured point" in the table above. The pair was measured
      on an EL84 amplifier and agreed on the answer to 1.4 %. Below 1 kHz it scattered by 13 to over 300 times more
      than the stepped sine, where the damping factor is read.
    </p>
  </div>
</template>
