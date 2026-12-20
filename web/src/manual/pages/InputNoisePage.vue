<script setup lang="ts">
import SettingsTable from '../components/SettingsTable.vue'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()

// The whole run: three passes and the two pauses the user ends with Continue.
const runFlow = `flowchart TD
  A["1. Gain pass<br/>stepped tone, generator on"] --> B["Pause<br/>generator off, DUT input shorted"]
  B -->|Continue| C["2. Noise pass<br/>one long averaged record"]
  C --> D{"Measure the analyzer floor too?"}
  D -->|Yes| E["Second pause<br/>analyzer inputs shorted"]
  E -->|Continue| F["3. Floor pass<br/>same input range"]
  D -->|No| G["Divide the noise by the gain"]
  F --> G
  G --> H["Curves and readings"]`

// What the maths of the Advanced section does, in order.
const mathFlow = `flowchart TD
  A["Gain pass<br/>G at each stepped tone"] --> D["Interpolate G in dB<br/>against log frequency"]
  B["Noise record<br/>power density S per bin"] --> C["Mean S in each<br/>1/12-octave column"]
  C --> E["Column density divided<br/>by the gain power"]
  D --> E
  E --> F["Input-referred curve"]
  B --> G["Bin by bin: S times weighting<br/>divided by gain power, summed"]
  D --> G
  G --> H["Input noise: EIN, flat and A"]`
</script>

<template>
  <div>
    <h1>Input-referred noise</h1>

    <p>
      This measurement tells you how noisy a stage is <em>at its input</em>. It takes the noise at the
      output and divides it by the stage's own gain, frequency by frequency.
    </p>
    <p>
      A phono stage is the case it was built for. Its gain rises about 20 dB towards 20 Hz and falls
      about 20 dB towards 20 kHz. The noise at its output says little until you divide it by that curve.
      The FFT screen's <strong>DUT gain</strong> box holds one flat figure, so it cannot do that division.
    </p>
    <p>One run has two passes with a pause between them:</p>
    <ol>
      <li>A stepped sine (a tone that moves up the band in steps) measures the gain on each input.</li>
      <li>The generator goes silent. The run waits while you unplug it from the DUT and short the DUT's input.</li>
      <li>You press <strong>Continue</strong>. The analyzer captures one long averaged record of the output noise.</li>
      <li>The run divides that noise by the gain it measured in the first pass.</li>
    </ol>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">
        a line-level DUT
      </button>
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test: the stage you measure, here usually a phono preamplifier.</td></tr>
        <tr>
          <td>Input-referred</td>
          <td>A figure as if the noise came in at the DUT's input. You get it by dividing the output noise by the gain.</td>
        </tr>
        <tr>
          <td>EIN</td>
          <td>Equivalent input noise: the noise at the input that would produce the noise you see at the output.</td>
        </tr>
        <tr>
          <td>Noise density</td>
          <td>
            Noise per unit of bandwidth, in <strong>nV/√Hz</strong> (nanovolts per square root of a hertz)
            or <strong>dBV/√Hz</strong>. It does not depend on how wide a band you look at.
          </td>
        </tr>
        <tr>
          <td>dBV, dBu</td>
          <td>
            Levels in decibels. dBV is against 1 V rms. dBu is against 0.7746 V rms. So dBu is dBV plus 2.2 dB.
            Rms (root mean square) is the steady voltage that carries the same power.
          </td>
        </tr>
        <tr>
          <td>Gain</td>
          <td>How much bigger the output is than the input, in dB. A gain of +20 dB is ten times the voltage.</td>
        </tr>
        <tr><td>RIAA curve</td><td>The standard playback curve of a phono stage: lots of bass gain, little treble gain.</td></tr>
        <tr>
          <td>Moving magnet, moving coil</td>
          <td>Two kinds of phono cartridge. A moving magnet gives about 5 mV at 1 kHz. A moving coil gives about 0.5 mV.</td>
        </tr>
        <tr>
          <td>A-weighting</td>
          <td>A filter that treats noise the way the ear does: it cuts the deep bass and the top treble.</td>
        </tr>
        <tr>
          <td>Octave</td>
          <td>A doubling of frequency. 1/12 octave is a narrow slice: twelve of them make one doubling.</td>
        </tr>
        <tr>
          <td>FFT, bin, record</td>
          <td>
            An FFT splits a recording into the frequencies it contains. A bin is one narrow slot of that
            result. A record is one captured stretch of signal. See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
        <tr>
          <td>Hum</td>
          <td>Interference from the mains wiring at the mains frequency (50 or 60 Hz) and its multiples.</td>
        </tr>
        <tr>
          <td>Thermal noise</td>
          <td>The hiss every resistor makes just by being warm. A bigger resistance makes more of it.</td>
        </tr>
        <tr>
          <td>Analyzer floor</td>
          <td>The noise the analyzer itself adds. You cannot measure a DUT that is quieter than this.</td>
        </tr>
      </tbody>
    </table>

    <h2>Quick steps</h2>
    <ol>
      <li>
        Wire the DUT as a line-level DUT. Connect the analyzer's output to the DUT's input, and the DUT's output
        to the analyzer's input. Use the left channel for one channel, or both.
      </li>
      <li>
        Open the <strong>Gain</strong> item on the icon rail. Set the <strong>Level</strong> to the DUT's rated
        input: −46 dBV (5 mV) for a moving-magnet stage, −66 dBV (0.5 mV) for a moving-coil stage.
      </li>
      <li>Open the <strong>Noise</strong> item. Leave the defaults, or pick the band and the nominal input.</li>
      <li>Press the green <strong>Run</strong> button in the measurement bar. The gain pass runs by itself.</li>
      <li>
        When the amber banner appears, <strong>unplug the generator's cable from the DUT's input</strong>.
        Short that input at the DUT. Leave the DUT's output on the analyzer.
      </li>
      <li>Press <strong>Continue</strong>. It takes Run's place in the bar and pulses. Wait for the noise pass.</li>
      <li>
        If you switched on <strong>Measure the analyzer floor too</strong>, a second banner appears. Short the
        analyzer's own inputs and press <strong>Continue</strong> again.
      </li>
      <li>
        Read the three chips above the chart. Open the <strong>Measurements</strong> tab for every figure.
        Press <strong>Save noise result</strong> to keep the run.
      </li>
    </ol>

    <ManualDiagram
      :chart="runFlow"
      label="Flowchart of one run: the gain pass, a pause that ends with Continue, the noise pass, an optional second pause and floor pass, then the division that gives the curves and readings."
      caption="The three passes and the two pauses. Only the first pause is always there."
    />

    <h2>How it measures</h2>
    <h3>The gain pass</h3>
    <p>
      The gain pass is the stepped sine of the
      <button type="button" class="manual-link" @click="showPage('stepped-response')">frequency response (stepped sine)</button>
      at the generator level you set. It plays one tone per point and reads that tone's level on each input.
      The gain is that level less the generator's level.
    </p>
    <ul>
      <li>
        <strong>Drive the stage at its rated input.</strong> Use 5 mV for a moving-magnet stage and 0.5 mV for
        a moving-coil stage. Then you measure it where it will be used.
      </li>
      <li>
        <strong>Mind the bottom of the sweep.</strong> The RIAA curve has 19.3 dB more gain at 20 Hz than at
        1 kHz. A level that is fine at 1 kHz can overload the stage at 20 Hz.
        <strong>A clipped gain is the figure the noise is divided by, so a clipped gain spoils the result.</strong>
      </li>
      <li>
        For a DUT that is not a phono stage, set its own rated input instead. −20 dBV suits a typical
        line-level input.
      </li>
      <li>Only this pass uses the level. The noise pass runs with the generator off.</li>
      <li>
        A point whose tone does not come back is left out of the curve. The run looks for the tone on the
        first input you measure. It stops when three or more points have no tone <em>and</em> they outnumber
        the points that had one. That is what an unplugged DUT looks like.
      </li>
    </ul>

    <h3>The pause</h3>
    <p>
      The generator goes off. A banner above the chart says what to do. Do one of these two things:
    </p>
    <ul>
      <li>Unplug the generator's cable from the DUT's input and short that input <em>at the DUT</em>.</li>
      <li>
        Or fit the plug that presents the source impedance. That is a resistor of the cartridge's value in a
        plug, the usual way a phono stage is specified.
      </li>
    </ul>
    <p>Leave the DUT's output on the analyzer. <strong>Continue</strong> takes Run's place in the measurement bar.</p>
    <div class="manual-warning">
      <p>
        <strong>
          Switching the generator off is not enough. Its idle output still carries noise, about
          −156.5 dBV/√Hz on a QA403. That is a few decibels above the analyzer's own input floor. The DUT
          would amplify that noise along with its own.
        </strong>
      </p>
    </div>

    <h3>The noise pass</h3>
    <p>
      The analyzer picks its input range from the noise itself, hum included. It holds that range for the
      whole capture, because the noise floor moves with the range.
    </p>
    <p>
      The capture is one record of the length you set, averaged as many times as you set. The averages
      overlap by half a record (half-record hops).
    </p>

    <h3>The division</h3>
    <ul>
      <li>
        The division is done on columns 1/12 octave wide. Each column's density is the <em>power</em> mean of
        the bins in it. It is never a mean of decibels, which reads a noise floor low.
      </li>
      <li>
        The gain is read at each column's centre. Between the measured points it runs straight in decibels
        against a log-frequency axis. It is never extended beyond the first or last measured point.
      </li>
      <li>
        The integrated figures divide every bin by the gain at that bin's own frequency before they add up.
      </li>
    </ul>

    <h3>The analyzer's floor</h3>
    <p>
      This is optional. It is a second pause after the noise pass. Short the analyzer's own inputs and press
      Continue. The analyzer captures its own floor at the range the noise was read on.
    </p>
    <ul>
      <li>A column within <strong>6 dB</strong> of that floor is the analyzer as much as the DUT.</li>
      <li>The Measurements tab counts those columns, in <strong>Columns near floor</strong>.</li>
      <li>The chart draws the floor dotted.</li>
    </ul>

    <h2>The screen</h2>
    <p>
      The settings are on the <strong>icon rail</strong>, down the left side of the chart. Each icon opens a
      panel over the chart. Press Alt+1 to Alt+4 to open them in order. Press Esc to close one.
    </p>
        <SettingsTable
      :headings="['Item (group)', 'What it holds']"
      :rows="[
        ['Gain (Setup)', 'The gain pass: its band, steps, averages, level and inputs.'],
        ['Noise (Setup)', 'The noise pass and what the integrated figures are quoted over.'],
        ['Range (View)', 'The frequency window and the density axis.'],
        ['Display (View)', 'Which density, its unit, and which curves and inputs are drawn.'],
      ]"
    />

    <h3>The measurement bar</h3>
    <SettingsTable
      :headings="['Button', 'What it does']"
      :rows="[
        ['Run', 'Starts the run: the gain pass, then the first pause. It is dimmed while a run goes, or while a setting is invalid.'],
        ['Continue', 'Takes Run’s place and pulses while the run waits at a pause. Press it when the input is shorted.'],
        ['Stop', 'Stops the run and silences the generator. A run stopped before the noise is solved has no noise result to keep. Its gain points stay on screen.'],
        ['Save noise result', 'Stores the run in the project. See Saving, below.'],
        ['Screenshot, Report…', 'Work as on every screen. The report chapter is described under Saving, below.'],
        ['Clear', 'Clears the curves on screen. Stop the run first. It does not delete anything saved in History and keeps your settings.'],
      ]"
    />

    <h3>Gain settings</h3>
    <SettingsTable
      :rows="[
        ['Start (Hz), End (Hz)', 'The span of the gain pass. Default 20 Hz – 20 kHz. Anything above 95 % of Nyquist (half the sample rate) is dropped.'],
        ['Steps per octave', 'Points per octave, from 1 to 48. The gain is interpolated between them. Default 3.'],
        ['Averages per point', 'Records averaged at each point, from 1 to 64. Default 1.'],
        ['Level and Unit', 'The generator level for the gain pass, in dBV, V or mV. Default −46 dBV, which is 5 mV: a moving-magnet cartridge’s nominal output. Use −66 dBV (0.5 mV) for a moving-coil stage. Use the DUT’s own rated input for anything else.'],
        ['Left, Right', 'Switches for the inputs that are measured. The left output drives the left input and the right output drives the right input. Switch on at least one.'],
      ]"
    />
    <p>
      The panel's footer reads, for example, <em>Analysis: 48 kHz · 30 points, about 24 s</em>. It is the
      number of gain points and an estimate of how long the gain pass takes. The analysis rate is fixed at
      48 kHz. The record length adapts to the frequency: a low tone gets a longer record.
    </p>
    <p>
      Each tone moves to the centre of its nearest FFT bin. So the first and last points can sit a little off
      <strong>Start</strong> and <strong>End</strong>. See the end of the examples.
    </p>

    <h3>Noise settings</h3>
    <SettingsTable
      :rows="[
        ['Record (points)', 'The noise record: 16384, 32768, 65536, 131072 or 262144 points. Longer means a finer bin, so a hum line takes less of the band with it. Default 65536.'],
        ['Averages', 'Records averaged, from 1 to 256, at half-record hops. The scatter of the density falls as the square root of the count. Default 32.'],
        ['Band from, Band to (Hz)', 'What the integrated figures cover. It has to lie inside the gain points, because the division needs a gain at every frequency it adds up. Keep both edges a little inside them (see Example 8). Default 20 Hz – 20 kHz.'],
        ['Nominal input (mV)', 'The level the S/N is quoted against. Default 5 mV.'],
        ['Exclude mains hum', 'Leaves the mains frequency and its harmonics out of the curve and the integrals, and puts back the noise under each line from its own column. So EIN and S/N describe the DUT’s random noise, not its hum. Off, the curve shows every line. The 1 kHz density leaves the line out either way.'],
        ['Measure the analyzer floor too', 'Adds the second pause described above.'],
      ]"
    />
    <p>
      The footer reads, for example, <em>Noise: 23 s</em>, or <em>Noise: 23 s, twice</em> when the floor is
      on. Set the mains frequency (50 or 60 Hz) once, in
      <button type="button" class="manual-link" @click="showPage('settings')">Configuration</button>.
      The default is 50 Hz. The run stores whether it left the hum out, and the mains frequency it used.
    </p>
    <p>
      If a setting is wrong, a red line appears under the Gain panel. The Run button shows the reason as its
      tooltip. The most common one: the noise band reaches outside the gain pass.
    </p>

    <h3>Range and Display (the View items)</h3>
    <SettingsTable
      :headings="['Control', 'What it does']"
      :rows="[
        ['Frequency range: From, To', 'The frequency window of the chart, in whole hertz. Type 2.5k for 2500 Hz.'],
        ['Density range (dBV/√Hz): Fit always', 'On, the density axis fits the curves. Off, it holds Top and Bottom.'],
        ['Top, Bottom', 'The density window in dBV/√Hz, whatever unit the chart uses: −160 is 10 nV/√Hz and −180 is 1 nV/√Hz. Dimmed while Fit always is on. A figure on the wrong side of the other edge is refused.'],
        ['Display: Density', 'Input-referred (the noise divided by the gain) or Output (as measured at the DUT’s output). The chart’s toolbar calls them Input and Output.'],
        ['Display: Unit', 'nV/√Hz, linear volts on a log axis, as a datasheet quotes it. Or dBV/√Hz, decibels on a linear axis.'],
        ['Left input, Right input', 'Which inputs are drawn. Left is blue and right is orange.'],
        ['Gain', 'Draws the gain the density was divided by, dashed, on the right axis.'],
        ['Analyzer floor', 'Draws the analyzer’s own floor, dotted, where the run captured it.'],
        ['Thick lines', 'Draws the density curves two pixels wide instead of one.'],
      ]"
    />
    <p>
      The density window is held in dBV/√Hz whatever the unit. So switching the unit keeps the window.
    </p>

    <h3>Above the chart</h3>
    <ul>
      <li>
        <strong>The status strip</strong> shows the run's state and a progress bar. At the right it shows the drive,
        the ranges and the band. For example: <em>−46.0 dBV · gain range 0 dBV · noise range 0 dBV · 20 Hz – 20 kHz</em>.
        The bar fills to half over the gain pass. It sits at three quarters during the noise pass.
      </li>
      <li>
        <strong>The three chips</strong> read the first input that is drawn. They quote the same figures as
        the Measurements tab (table below).
      </li>
      <li>
        <strong>The toolbar</strong> holds the <strong>Input</strong> / <strong>Output</strong> switch and the
        <strong>nV/√Hz</strong> / <strong>dBV/√Hz</strong> switch. It also holds <strong>Autofit</strong>, the
        zoom buttons (Back and Reset), <strong>View ▾</strong> and the expand button.
      </li>
      <li>
        <strong>View ▾</strong> holds <strong>Gain (right axis)</strong>, <strong>Analyzer floor</strong> and
        <strong>Thick lines</strong>.
      </li>
      <li>
        <strong>The legend row</strong> has the L and R chips. Next is the density curve, named <em>Input noise</em>
        or <em>Output noise</em> (left axis). Then come <strong>Gain</strong> (right axis) and, once the run
        captured it, <strong>Analyzer floor</strong>. A chip per stored run follows. Click a chip to show or hide that curve.
        Click the small sample at the start of a chip to change that line for this measurement only. The gain and a
        stored run keep their input's colour and change their style only. The bench's own are set in <button type="button" class="manual-link" @click="showPage('settings')">Configuration ▸ Chart lines</button>.
      </li>
    </ul>
    <p>
      The chart has no cursor readout. Read the figures from the chips and the Measurements tab. Drag on the
      chart to zoom. Double-click, or press Reset, to go back to the Range window.
    </p>

    <h2>The figures</h2>
    <p>
      The <strong>Measurements</strong> tab lists every reading for each input, in one panel per input side by side. The
      gain at 1 kHz is in each panel's header. The rows are grouped: <strong>At the output</strong> (as measured),
      <strong>Referred to the input</strong> (output ÷ gain) and <strong>S/N</strong>. The three chips above the chart show
      three of them for the first drawn input.
    </p>
    <ul>
      <li>
        <strong>Units.</strong> The switch at the top right picks <strong>V</strong>, <strong>dBV</strong>, <strong>dBu</strong> or
        <strong>All</strong>. Under All, each level is in volts with its dBV and dBu beside it. A density is nV, µV or mV per root
        hertz and a noise resistance goes up to TΩ. It is a view only: nothing is stored.
      </li>
      <li>
        <strong>An amber banner</strong>, <em>At the analyzer’s floor: these are upper bounds</em>, leads the tab when any
        density column lies within 6 dB of the analyzer’s own floor. Every figure the floor set then carries a <strong>≤</strong>, so a
        limit is never read as a measurement. S/N, which follows from them, carries a <strong>≥</strong>. Each panel header counts its own
        columns at the floor. <strong>Show floor on chart</strong> draws the floor, when it is not drawn already.
      </li>
      <li>
        <strong>A red note</strong> appears above the input figures of an input whose gain at 1 kHz is under −20 dB. It says by how
        much dividing by that gain multiplies the output noise, and asks whether the DUT is connected and passing signal. Those
        figures are red.
      </li>
      <li>
        <strong>An input at 0 dB gain</strong> whose output noise equals the other input’s is called the reference input. Its panel says
        it reads the analyzer’s own floor, as expected when Right is the reference input.
      </li>
    </ul>
    <SettingsTable
      :headings="['Chip', 'Same as this row']"
      :rows="[
        ['EIN (A)', 'Input noise (A), shown in µV or mV.'],
        ['1 kHz', 'Density at 1 kHz.'],
        ['S/N (A)', 'S/N re nominal (A), where nominal is your Nominal input.'],
      ]"
    />
    <SettingsTable
      :headings="['Reading', 'What it is']"
      :rows="[
        ['Gain at 1 kHz', 'The stage’s gain at 1 kHz, between the stepped points.'],
        ['Input noise', 'The output noise over the band, divided by the gain bin by bin. In µV, dBV and dBu.'],
        ['Input noise (A)', 'The same, A-weighted.'],
        ['Density at 1 kHz', 'The input-referred density in the column that holds 1 kHz, in nV/√Hz. It always leaves the mains line out. 1000 Hz is the 20th harmonic of 50 Hz, and the column holds 1020 Hz on a 60 Hz bench. Without that, a DUT with hum would read the hum line, not the noise.'],
        ['Noise resistance', 'The resistor whose own thermal noise at 290 K is that density. A 1 kΩ resistor is 4.0 nV/√Hz. A stage quieter than its cartridge’s resistance is quieter than it needs to be.'],
        ['Output noise', 'The noise at the output over the band, as measured. Flat.'],
        ['Output noise (A)', 'The same, A-weighted.'],
        ['Through 1 kHz gain', 'The output noise divided by the 1 kHz gain alone. A phono stage’s noise is usually quoted this way. The RIAA curve stays in and acts as a weighting of its own.'],
        ['S/N re 5 mV', 'The nominal input over the noise through the 1 kHz gain, flat. The label shows your Nominal input.'],
        ['S/N re 5 mV (A)', 'The same, A-weighted. This is the figure a datasheet prints.'],
        ['Columns near floor', 'How many columns lie within 6 dB of the analyzer’s floor. A dash when the floor was not captured.'],
      ]"
    />
    <p>
      A dash in any cell means the run has no such figure. The band reading is the one in Noise settings. A
      stored run quotes the band and nominal input it was taken with.
    </p>
    <p>
      <strong>Input noise and “through 1 kHz gain” differ, and on a phono stage they differ a lot.</strong>
      Dividing bin by bin removes the RIAA curve. So the noise the stage amplifies 20 dB at low frequency is
      counted at its true input level. The noise it cuts 20 dB at high frequency is counted at its own level
      too, which is usually higher. Dividing by the 1 kHz gain alone keeps the curve. That is the figure you
      can compare across datasheets. Both are honest. Quote the one your comparison uses.
    </p>

    <h2>Reading the chart</h2>
    <p>
      The density is drawn per input on the left axis. Choose <strong>Input</strong> or <strong>Output</strong>
      on the card's toolbar. Choose nV/√Hz on a log axis (the datasheet's unit) or dBV/√Hz.
    </p>
    <p>
      The gain is dashed on the right axis, with a dot at every measured point. The analyzer's floor is dotted
      when it was captured. Stored runs from History are drawn in their own dash.
    </p>
    <h3>What a good curve looks like</h3>
    <ul>
      <li>
        <strong>A smooth, flat curve.</strong> White noise has the same density at every frequency. A low
        density, flat from the bass to the treble, is a quiet stage.
      </li>
      <li>
        <strong>A rise towards the bass.</strong> That is 1/f noise (noise that grows as frequency falls).
        The frequency where it meets the flat part is the 1/f corner. A lower corner is better.
      </li>
      <li>
        <strong>Sharp spikes at 50, 100, 150 Hz and on up.</strong> Those are hum lines. They are
        interference, not the DUT's random noise. Switch on <strong>Exclude mains hum</strong> to leave them
        out of the figures.
      </li>
      <li>
        <strong>A curve that follows the dotted floor.</strong> There you are looking at the analyzer, not
        the DUT. The integrated figures are upper bounds.
      </li>
      <li>
        <strong>Scatter between neighbouring columns.</strong> Raise the <strong>Averages</strong>. The
        scatter falls with the square root of the count.
      </li>
    </ul>
    <h3>What the gain curve tells you</h3>
    <p>
      The input-referred curve is only as good as the gain. Look at the dashed gain line first. It should be
      smooth. A gain that sags where you expect it flat is a stage that clipped during the gain pass. A gap
      is a point whose tone did not come back.
    </p>

    <h2>Examples on the simulator</h2>
    <p>
      Every picture below comes from the built-in simulator, so you can repeat it without hardware. The
      setup for the first four examples:
    </p>
    <ol>
      <li>In the status bar, pick <strong>Phono stage (RIAA)</strong> as the <strong>DUT</strong>.</li>
      <li>Leave <strong>Noise</strong> on and <strong>Hum</strong> off. These are the simulator's defaults.</li>
      <li>Leave every setting of the measurement at its default.</li>
      <li>Press <strong>Run</strong>. At the pause, press <strong>Continue</strong> at once. The simulator cannot be shorted.</li>
    </ol>
    <p>
      The simulator puts its DUT on the <strong>left</strong> channel only. The right channel is a plain wire
      with 0 dB gain. It also adds its noise <em>after</em> the DUT, the same noise on both channels. So the
      right channel shows the noise on its own. The left channel shows the same noise divided by the RIAA gain.
      The simulator's noise is white noise plus 1/f noise (it grows towards the bass).
      A random noise draw changes the third digit of any figure, so quoted figures are rounded.
    </p>

    <h3>Example 1: the gain pass and the pause</h3>
    <ManualShot
      shot="input-noise-pause"
      :width="1354"
      :height="762"
      alt="Input noise screen at the pause: an amber banner above the chart, Continue and Stop in the measurement bar, and the measured gain drawn as two dashed lines."
      caption="The first pause. The gain pass is done. The generator is silent and the run waits for Continue."
    />
    <ul>
      <li>
        <strong>The banner</strong> tells you to unplug the generator and short the DUT's input. The status
        strip reads <em>Waiting short the DUT's input</em>, and the bar sits at half.
      </li>
      <li>
        <strong>Continue</strong> (pulsing) has taken Run's place. The same bar still holds <strong>Stop</strong>.
      </li>
      <li>
        <strong>The blue dashed line</strong> is the left input's gain, on the right axis. It has a dot at each of
        the 30 stepped points. It is +19.3 dB at 20 Hz, 0 dB at 1 kHz and −19.6 dB at 20 kHz. That is the RIAA
        curve. It took about 30 s here.
      </li>
      <li><strong>The orange dashed line</strong> is the right input's gain. It is flat at 0 dB, because the right channel is a plain wire.</li>
      <li>The chips still read a dash and the density axis is empty. The noise has not been captured yet.</li>
    </ul>
    <p>
      How to judge it: the gain line must be smooth and have a dot at every step. A sag, a flat top or a gap
      would warn you that the stage clipped or lost the tone. Fix that before you press Continue, because the
      noise is divided by this line.
    </p>

    <h3>Example 2: the finished run</h3>
    <ManualShot
      shot="input-noise-result"
      :width="1354"
      :height="762"
      alt="The finished run. Two solid density curves, blue for the left input and orange for the right, in nV per root hertz on a log axis, with the two dashed gain lines behind them."
      caption="The finished run at the default settings, in nV/√Hz. The three chips read the left input."
    />
    <ul>
      <li>
        <strong>The chips</strong> read, for the left input, <em>EIN (A) 18.8 µV</em>,
        <em>1 kHz 62 nV/√Hz</em> and <em>S/N (A) 59.5 dB</em>.
      </li>
      <li>
        <strong>The orange solid line</strong> (right input) is the noise as it came out, because that channel's
        gain is 0 dB. It is about 300 nV/√Hz at 20 Hz and falls to about 40 nV/√Hz at 20 kHz.
      </li>
      <li>
        <strong>The blue solid line</strong> (left input) is the same noise divided by the RIAA gain. At 20 Hz
        the stage has 19.3 dB of gain, so the line drops to about 33 nV/√Hz. At 20 kHz the stage has
        −19.6 dB, so the line rises to about 360 nV/√Hz.
      </li>
      <li>
        <strong>The two lines cross near 1 kHz</strong>, at about 62 nV/√Hz. The gain is 0 dB there, so dividing
        by it changes nothing.
      </li>
    </ul>
    <p>
      The lesson: <strong>where a stage has little gain, noise added after it looks large at the input.</strong>
      Here the simulator adds all of its noise after the stage. A real stage makes most of its noise inside, so
      its curve looks different. The method is the same.
    </p>

    <h3>Example 3: the noise as it came out</h3>
    <ManualShot
      shot="input-noise-output"
      :width="1354"
      :height="762"
      alt="The same run with the Output density chosen. One solid orange curve falling from about 300 nV per root hertz at 20 hertz to about 40 at 20 kilohertz, with the two dashed gain lines."
      caption="The same run, with Density set to Output."
    />
    <p>
      Press <strong>Output</strong> in the toolbar. The chart now draws the noise at the DUT's output, with no
      division. The left and right curves lie on top of each other, so you see only the orange one. The
      simulator adds the same noise to both. A real DUT usually makes two slightly different curves.
    </p>
    <p>
      The bend in the curve is the 1/f noise meeting the white noise floor at a few hundred hertz. The curve is
      flat above that. The chips and the Measurements tab do not change when you switch to Output.
    </p>

    <h3>Example 4: the same curve in dBV/√Hz</h3>
    <ManualShot
      shot="input-noise-dbv"
      :width="1354"
      :height="762"
      alt="The input-referred density in dBV per root hertz on a linear axis. The blue left curve runs from about minus 150 at the bass to about minus 129 at 20 kilohertz."
      caption="Density set to Input-referred and Unit set to dBV/√Hz."
    />
    <p>
      Press <strong>dBV/√Hz</strong>. The axis is now linear and in decibels. The blue curve now reads −150 dBV/√Hz
      at 100 Hz, −144 dBV/√Hz at 1 kHz and −129 dBV/√Hz at 20 kHz. To convert, use
      <ManualMath tex="e_n=10^{L/20}\cdot10^{9}" /> nV/√Hz. So −144 dBV/√Hz is 63 nV/√Hz, which is the 1 kHz
      chip. Use <strong>Autofit</strong>, or the Range item, if the curves leave the window.
    </p>

    <h3>Example 5: the Measurements tab</h3>
    <ManualShot
      shot="input-noise-measurements"
      :width="1292"
      :height="676"
      alt="The Measurements tab with a panel for the left input and one for the right. Each has the gain at 1 kHz in its header, then At the output, Referred to the input and S/N rows with values in microvolts, dBV and dBu. The right panel notes that it reads the analyzer own floor."
      caption="Every reading of the run, left and right."
    />
    <p>The most useful thing here is how the two panels differ:</p>
    <ul>
      <li>
        <strong>Input noise</strong> is 32.1 µV (−89.9 dBV) on the left and 6.70 µV (−103.5 dBV) on the right.
        The stage adds the same noise on both. The left figure is bigger because it divides every bin by its
        own gain. The treble, where the gain is −19 dB, counts nearly ten times bigger.
      </li>
      <li>
        <strong>Through 1 kHz gain</strong> is 6.70 µV on both, since the gain at 1 kHz is 0.00 dB. This is the
        figure to compare across phono-stage datasheets.
      </li>
      <li>
        <strong>S/N re 5 mV</strong> is 57.5 dB on both inputs, and the A-weighted figure is 59.5 dB. These use
        the 1 kHz gain.
      </li>
      <li>
        <strong>Density at 1 kHz</strong> is about 62 nV/√Hz and <strong>Noise resistance</strong> about
        240 kΩ. That is the value of a resistor that makes the same hiss.
      </li>
      <li>
        The right panel says it <strong>reads the analyzer’s own floor</strong>. The simulator’s phono stage is on the left only,
        so the right input has 0 dB gain and the same output noise. That is the case this note is for.
      </li>
      <li>There is no banner and there are no ≤ marks. This run did not capture the analyzer floor.</li>
    </ul>

    <h3>Example 6: the two settings panels</h3>
    <ManualShot
      shot="input-noise-gain-panel"
      :width="1600"
      :height="430"
      alt="The Gain panel open over the chart: Start, End, Steps per octave, Averages per point, Level, Unit and the Left and Right switches. The footer reads Analysis: 48 kHz, 30 points, about 24 s."
      caption="The Gain item (Alt+1) at its defaults. The footer is the estimate for the gain pass."
    />
    <ManualShot
      shot="input-noise-noise-panel"
      :width="1600"
      :height="430"
      alt="The Noise panel open over the chart: Record, Averages, Band from, Band to, Nominal input, and the Exclude mains hum and Measure the analyzer floor too switches. The footer reads Noise: 23 s."
      caption="The Noise item (Alt+2) at its defaults. Both switches are off. The footer is the length of the noise pass."
    />

    <h3>Example 7: a saved run in History</h3>
    <ManualShot
      shot="input-noise-history"
      :width="1354"
      :height="762"
      alt="The History tab open with one stored run, with its eye, name, date, note icon and a menu button."
      caption="Press Save noise result. The run appears as one row in the History tab."
    />
    <p>
      Press <strong>Save noise result</strong>, type a name, and press <strong>Save</strong>. The History tab
      shows one row. Press the eye to draw the stored run on the chart, in its own dash. There is no headline
      figure in the row. The <strong>⋯</strong> menu holds Edit, CSV, Report and Delete.
    </p>

    <h3>Example 8: mains hum, left in and left out</h3>
    <p>
      This example uses a shorter run, so it is quick to repeat. It shows what hum does to the curve and to the
      figures. Change these settings from the defaults:
    </p>
    <ul>
      <li>In the status bar, switch <strong>Hum</strong> on. The simulator adds a 50 Hz hum and two harmonics, each 6 dB down.</li>
      <li>Gain: <strong>Start (Hz)</strong> 30, <strong>End (Hz)</strong> 3000, <strong>Steps per octave</strong> 2. That is 14 points.</li>
      <li>Noise: <strong>Averages</strong> 16, <strong>Band from (Hz)</strong> 40, <strong>Band to (Hz)</strong> 2500.</li>
      <li>Run it once with <strong>Exclude mains hum</strong> off. Run it again with it on. The mains frequency is the default 50 Hz.</li>
    </ul>
    <ManualShot
      shot="input-noise-hum"
      :width="1354"
      :height="762"
      alt="The density curves with three tall spikes at 50, 100 and 150 hertz on both inputs, the orange spikes taller than the blue ones."
      caption="Hum on, Exclude mains hum off. Three hum lines stand out of the noise."
    />
    <ManualShot
      shot="input-noise-hum-excluded"
      :width="1354"
      :height="762"
      alt="The same run with Exclude mains hum on. The spikes are gone and the curves are smooth."
      caption="The same bench with Exclude mains hum on. The lines are gone."
    />
    <ul>
      <li>
        <strong>The spikes</strong> sit at 50, 100 and 150 Hz. On the right input the three lines read about
        18 µV/√Hz, 6.5 µV/√Hz and 2.7 µV/√Hz. The noise beside them is 150 to 300 nV/√Hz. On the left
        input they are smaller, because the stage's gain divides them (+17 dB at 50 Hz).
      </li>
      <li>
        <strong>The hum is interference, not noise.</strong> It is why this measurement has an Exclude mains hum
        switch.
      </li>
      <li>
        <strong>With the lines left out,</strong> the Output noise falls from about −88.8 dBV (36 µV) to
        −109.0 dBV (3.6 µV). The left Input noise falls from −103.1 dBV (7.0 µV) to −109.9 dBV (3.2 µV). The S/N
        re 5 mV (flat) rises from 42.7 dB to 63.0 dB.
      </li>
      <li>
        <strong>The A-weighted figures hardly move.</strong> A-weighting already cuts 50 Hz by about 30 dB. The
        EIN (A) chip reads 3.41 µV with the hum in and 3.34 µV with it out. S/N (A) reads 62.2 dB and 64.8 dB.
        So A-weighted figures hide hum that the flat figures show.
      </li>
      <li>
        <strong>The 1 kHz chip does not change.</strong> It reads 61 nV/√Hz and 65 nV/√Hz. That is noise scatter,
        not hum, because the 1 kHz density leaves the mains line out whatever the switch says.
      </li>
      <li>
        <strong>A few columns have no density.</strong> Here the columns at 50 Hz and 100 Hz have none, because
        every bin in them is a hum line. The chart joins the curve across each gap.
      </li>
    </ul>

    <h3>Example 9: the analyzer's own floor</h3>
    <p>
      Hum off again, with the shortened settings of Example 8. Switch on <strong>Measure the analyzer floor
      too</strong>. The Noise panel's footer now reads <em>Noise: 12 s, twice</em>.
    </p>
    <ManualShot
      shot="input-noise-floor-panel"
      :width="1600"
      :height="430"
      alt="The Noise panel with Averages 16, Band from 40, Band to 2500 and the Measure the analyzer floor too switch on. The footer reads Noise 12 s, twice."
      caption="The Noise item with the floor switched on."
    />
    <ManualShot
      shot="input-noise-floor-pause"
      :width="1354"
      :height="762"
      alt="The second pause: a banner reading Short the analyzer's inputs, the status strip reading Waiting short the analyzer's inputs, and Continue in the measurement bar."
      caption="The second pause. The noise pass is done. Now short the analyzer's own inputs."
    />
    <p>
      After the first Continue the run captures the DUT's noise. A second banner then asks you to short the
      analyzer's own inputs: take the DUT away and fit shorting plugs. Press <strong>Continue</strong> again.
      The simulator cannot be shorted, so its floor capture holds the same noise as the DUT capture. The picture
      shows what a DUT that is no quieter than the analyzer looks like.
    </p>
    <ManualShot
      shot="input-noise-floor"
      :width="1354"
      :height="762"
      alt="The finished run with a dotted grey Analyzer floor line lying on top of the orange right-input curve, and an amber warning line above the chart."
      caption="The finished run. The dotted floor lies on top of the noise, and a warning counts the columns."
    />
    <ul>
      <li>
        <strong>The dotted grey line</strong> is the analyzer floor. A chip named <em>Analyzer floor · left axis</em>
        has appeared in the legend row.
      </li>
      <li>
        <strong>The floor lies on the noise.</strong> The simulator adds its noise after the stage. It cannot be
        shorted. So the floor capture holds the same noise as the DUT capture. Every column is within 6 dB of the
        floor.
      </li>
      <li>
        <strong>The warning line</strong> above the chart reads: <em>160 density columns lie within 6 dB of the
        analyzer's own floor: there the DUT's noise is no more than what is drawn, and the integrated figures
        are upper bounds.</em> The 160 is 80 columns on each of the two inputs.
      </li>
      <li>
        <strong>Columns near floor</strong> in the Measurements tab reads 80 for each input.
      </li>
    </ul>
    <p>
      On a real bench a good DUT is far above the floor. The floor line sits well below the noise curve.
      Where the two meet, trust the floor and not the DUT.
    </p>
    <p>
      With the default settings (20 Hz – 20 kHz) and the floor measured too, the Measurements tab leads with the amber banner.
      It counts 242 columns, 121 per input. Every noise figure carries a <strong>≤</strong> and every S/N a
      <strong>≥</strong>.
    </p>
    <ManualShot
      shot="input-noise-measurements-floor"
      :width="1292"
      :height="755"
      alt="The Measurements tab of a run with the analyzer floor measured. An amber banner reads At the analyzer floor: these are upper bounds. Each panel header says 121 columns at floor. Every noise figure carries a less-than-or-equal sign and every S/N a greater-than-or-equal sign."
      caption="The same bench with the floor measured. The banner leads, and every figure the floor set is marked as a limit."
    />

    <h3>Reading a gain pass that starts and stops inside your band</h3>
    <p>
      Each tone of the gain pass moves to the centre of the nearest FFT bin. So the first and last gain points
      can sit a little above or below your <strong>Start</strong> and <strong>End</strong>. In Example 8 the pass was set
      to 30 Hz – 3 kHz. Its 14 points ran from 30.8 Hz to 2976.6 Hz. The default pass
      (20 Hz – 20 kHz) ran from 19.0 Hz to 20.0156 kHz.
    </p>
    <p>
      <strong>If Input noise and EIN (A) show a dash, the band reaches beyond the first or last gain point.</strong>
      The division needs a gain at every frequency it adds up. Bring <strong>Band from</strong> and
      <strong>Band to</strong> a little inside the gain pass. In Example 8, band edges of 30 Hz and 3 kHz gave a
      dash. Edges of 40 Hz and 2.5 kHz gave figures.</p>

    <h2>Saving, reports and the History tab</h2>
    <p>
      Press <strong>Save noise result</strong> after the run finishes. It stores both inputs' gains, output
      densities, input-referred densities and, where captured, the floor. It also stores the readings, the band
      and nominal input they were quoted over, and the run's warning. Saving is refused while a run goes.
    </p>
    <ul>
      <li>
        <strong>The drawer tabs</strong> are Measurements, Annotations, Notes and History. Notes is a tab, not a
        box under the chart. Annotations work as on every chart: see
        <button type="button" class="manual-link" @click="showPage('charts')">Charts</button>.
      </li>
      <li>
        <strong>History</strong> lists the stored runs, one row each, with an eye that draws the run, a swatch and a
        name. A <strong>⋯</strong> menu holds Edit, CSV, Report and Delete. This kind has no headline figure, so
        that column is empty.
      </li>
      <li>
        A stored run is drawn in its own dash, and only on this screen. Its floor is not drawn, because only the
        live run keeps one on the chart.
      </li>
      <li>
        With no live run, the chips and the Measurements tab read the first stored run you drew. A line above
        the table names it. It quotes its own band and nominal input.
      </li>
      <li>
        <strong>The CSV</strong> has one row per density column. It starts with <code>freq_hz</code>. Then each
        input has <code>gain_db</code>, <code>output_dbv_per_root_hz</code>, <code>input_dbv_per_root_hz</code>
        and, when captured, <code>floor_dbv_per_root_hz</code>. The gain is interpolated to the column centre. Comment
        lines at the top hold the run's settings and readings.
      </li>
      <li>
        <strong>The report</strong> chapter has the chart, a Description, a Settings table and the Measurements table. They use the same words as the screen. The Settings rows are the gain pass, level, inputs, noise record, band, nominal input, mains, held range and floor. It also prints the run's warning.
      </li>
    </ul>
    <p>
      In a <button type="button" class="manual-link" @click="showPage('run-list')">run list</button> this
      measurement re-cables at its pause, so it runs last in its group. The list then asks you to put the
      bench back.
    </p>
    <p>This measurement has no <strong>Import sim…</strong> button. A simulation file cannot supply a gain pass and a noise capture.</p>

    <h2>Wiring</h2>
    <p>
      The gain pass is wired as any line-level DUT, one channel per output and input. See
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">Wiring: a line-level DUT</button>.
    </p>
    <ul>
      <li>
        A phono stage's input is a few millivolts. Keep the generator level at the nominal input, not at the
        analyzer's usual −20 dBV.
      </li>
      <li>
        At the pause, short the stage's input <em>at the stage</em>. Use a shorting plug, or the
        source-impedance plug.
      </li>
      <li>Unplug the analyzer's output cable from the stage, so the generator's own noise is not in the capture.</li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>
          A level meant for a line input, such as −20 dBV, clips a phono stage and spoils the gain curve. The
          gain curve then spoils every figure that divides by it.
        </strong>
      </p>
    </div>

    <div class="manual-note">
      <p>
        <strong>Without hardware</strong>, pick
        <button type="button" class="manual-link" @click="showPage('sim-phono-riaa')">Phono stage (RIAA)</button>
        in the simulator's DUT list and switch <strong>Noise</strong> on. The simulator adds its noise after the
        DUT. The gain pass then reads the RIAA curve. It is +19.3 dB at 20 Hz, 0 dB at 1 kHz and −17.2 dB at
        15 kHz. The simulator cannot be shorted, so press Continue straight away. Examples 1 to 9 above show
        what you will see.
      </p>
    </div>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run the measurement.
      Every formula below is the one the analyzer evaluates. Where a convention is this app's own, the text
      says so.
    </p>

    <ManualDiagram
      :chart="mathFlow"
      label="The arithmetic: the gain pass gives the gain at the stepped tones, interpolated in dB against log frequency. The noise record gives a power density per bin. The density is averaged in 1/12-octave columns and divided by the gain power to give the input-referred curve. Bin by bin, the density is weighted, divided by the gain power and summed to give the input noise."
      caption="The calculation, from the two captures to the curve and the figures."
    />

    <h3>1. The gain at each stepped tone</h3>
    <p>
      Each gain-pass point plays one tone at the generator level <ManualMath tex="L_{\mathrm{gen}}" /> (dBV).
      The analyzer reads the tone's level <ManualMath tex="L_i" /> (dBV) at its bin in a Hann-windowed record,
      as the stepped response does. The gain at tone frequency <ManualMath tex="f_i" /> is
    </p>
    <ManualMath display tex="G_i = L_i - L_{\mathrm{gen}}\quad[\mathrm{dB}]" />
    <p>
      A point whose tone was not found has no <ManualMath tex="G_i" />. The tone test compares the tone's bin
      with the median of the bins beside its main lobe and wants 10 dB of difference.
    </p>
    <p>
      Between two measured points the gain is interpolated linearly in dB against the logarithm of frequency.
      For <ManualMath tex="f_i\le f\le f_{i+1}" />:
    </p>
    <ManualMath display tex="G(f)=G_i+\left(G_{i+1}-G_i\right)\frac{\ln(f/f_i)}{\ln(f_{i+1}/f_i)}" />
    <p>
      Outside <ManualMath tex="[f_1,f_n]" />, or where a neighbouring point is missing, <ManualMath tex="G(f)" />
      does not exist. A column or a bin with no gain has no input-referred figure. The app never extrapolates.
      On a phono stage's 6 dB-per-octave slopes an extrapolation would be wrong by the octave.
    </p>

    <h3>2. From the noise record to a power density</h3>
    <p>
      The noise pass is one record of <ManualMath tex="N" /> points (Hann window), averaged
      <ManualMath tex="M" /> times at half-record hops. With the window sums
      <ManualMath tex="S_1=\sum w[n]" /> and <ManualMath tex="S_2=\sum w[n]^2" />, the pipeline stores an
      averaged amplitude trace in dBV, <ManualMath tex="L_k" />, for each bin <ManualMath tex="k" />. Bin
      spacing is <ManualMath tex="\Delta f=f_s/N" />. The solver turns that trace back into a power density:
    </p>
    <ManualMath display tex="A_k^{2}=2\cdot 10^{L_k/10},\qquad S_k=\frac{A_k^{2}\,S_1^{2}}{2\,f_s\,S_2}=\frac{V_{\mathrm{rms},k}^{2}}{\mathrm{ENBW}}\ \ [\mathrm{V^2/Hz}],\qquad \mathrm{ENBW}=\frac{f_s S_2}{S_1^{2}}" />
    <p>
      The two end bins (DC and Nyquist) get half of this. <strong>The factor 2 in <ManualMath tex="A_k^2" /> is
      the one people forget.</strong> The pipeline's amplitude power is the <em>peak</em> amplitude squared,
      which is twice the rms power that "dBV" names. Feeding <ManualMath tex="10^{L_k/10}" /> straight into the
      conversion reads every density
    </p>
    <ManualMath display tex="10\log_{10}2=3.01\ \mathrm{dB}" />
    <p>too low. This is the same normalisation as the FFT screen's noise density, so the two screens agree.</p>
    <p>
      Averaging <ManualMath tex="M" /> records tames the scatter. One record's bin of noise is exponentially
      distributed (chi-square with two degrees of freedom), so its standard deviation equals its mean. A mean
      of <ManualMath tex="M" /> independent records has a relative spread of
      <ManualMath tex="1/\sqrt M" />. Records that overlap by half are not fully independent, so the real
      improvement is a little smaller. A column of <ManualMath tex="n" /> bins then averages further.
    </p>

    <h3>3. Columns: power means, never decibel means</h3>
    <p>
      The curve is drawn in columns one twelfth of an octave wide. From the first gain point
      <ManualMath tex="f_{\mathrm{lo}}" /> to the last one <ManualMath tex="f_{\mathrm{hi}}" /> (capped at
      the end you asked for, or at 95 % of Nyquist if that is lower), there are
    </p>
    <ManualMath display tex="C=\left\lceil 12\log_2\frac{f_{\mathrm{hi}}}{f_{\mathrm{lo}}}\right\rceil\ \text{columns},\qquad e_j=f_{\mathrm{lo}}\left(\frac{f_{\mathrm{hi}}}{f_{\mathrm{lo}}}\right)^{j/C},\qquad c_j=\sqrt{e_j\,e_{j+1}}" />
    <p>
      The edges are <ManualMath tex="e_j" /> and the centres <ManualMath tex="c_j" />. The last edge lands
      exactly on <ManualMath tex="f_{\mathrm{hi}}" />. A column's output density is the mean of the power
      densities of the bins inside it, leaving out any bin the mains notch covers:
    </p>
    <ManualMath display tex="D_j^{\mathrm{out}}=\frac{1}{n_j}\sum_{k\in\text{column }j,\ k\ \text{not notched}} S_k" />
    <p>
      A column narrower than one bin takes the bin that holds its centre. A column whose every bin is notched has
      no density. Bin 0 is never used.
    </p>
    <p>
      A mean of the <em>decibel</em> values would be wrong. For an exponentially distributed bin the mean of
      <ManualMath tex="10\log_{10}x" /> sits below <ManualMath tex="10\log_{10}\bar x" /> by
    </p>
    <ManualMath display tex="\frac{10\,\gamma}{\ln 10}=2.51\ \mathrm{dB}\qquad(\gamma=0.5772\ \text{Euler's constant})" />
    <p>
      So a decibel mean reads a noise floor about 2.5 dB low. That is why every mean here is taken on power.
    </p>

    <h3>4. Referring the curve to the input</h3>
    <p>The input-referred density of column <ManualMath tex="j" /> divides the output density by the gain's <em>power</em> at the column's centre:</p>
    <ManualMath display tex="D_j^{\mathrm{in}}=\frac{D_j^{\mathrm{out}}}{10^{\,G(c_j)/10}}" />
    <p>The chart plots it as</p>
    <ManualMath display tex="L_j=10\log_{10}D_j\ \ [\mathrm{dBV/\sqrt{Hz}}],\qquad e_n=10^{L_j/20}\cdot 10^{9}\ \ [\mathrm{nV/\sqrt{Hz}}]" />
    <p>
      The Output trace is <ManualMath tex="D_j^{\mathrm{out}}" /> with no division. The floor, when captured, is
      the same column mean taken over the floor record and drawn on the left axis. It is not divided by anything.
    </p>

    <h3>5. The integrated figures</h3>
    <p>
      The band readings do <em>not</em> use the columns. They add up every bin of the band
      <ManualMath tex="[f_a,f_b]" />, dividing each bin by the gain at that bin's own frequency. With
      <ManualMath tex="k_{\mathrm{lo}}=\max(1,\lceil f_a/\Delta f\rceil)" /> and
      <ManualMath tex="k_{\mathrm{hi}}=\lfloor f_b/\Delta f\rfloor" />:
    </p>
    <ManualMath display tex="P=\sum_{k=k_{\mathrm{lo}}}^{k_{\mathrm{hi}}}\tilde S_k\;10^{\,w(f_k)/10}\;10^{-G(f_k)/10}\;\Delta f\ \ [\mathrm{V^2}]" />
    <p>
      Here <ManualMath tex="w(f)" /> is the weighting in dB: 0 for flat, or the IEC 61672-1 A curve, which is
      0 dB at 1 kHz. Drop the <ManualMath tex="G" /> factor for the output figures. If any bin of the band has no
      gain, there is no input-referred integral at all. The level is
    </p>
    <ManualMath display tex="L_P = 10\log_{10}P\ \ [\mathrm{dBV}],\qquad L_{\mathrm{dBu}}=L_P+20\log_{10}\frac{1}{0.7746}=L_P+2.22\ \mathrm{dB}" />
    <p>
      <ManualMath tex="\tilde S_k" /> is <ManualMath tex="S_k" /> except at a notched bin. A notched bin
      contributes the output density of <em>its own column</em> instead:
      <ManualMath tex="\tilde S_k=D_j^{\mathrm{out}}" />. That adds back only the broadband noise the notch
      cut out from under the hum line. Scaling the whole band by bins-over-bins-included would be wrong for any
      curve that is not flat. The FFT screen's noise integrals follow the same rule.
    </p>

    <h3>6. The readings</h3>
    <p>
      <strong>Input noise</strong> is <ManualMath tex="L_P" /> of the referred integral, flat and A-weighted.
      <strong>Output noise</strong> is <ManualMath tex="L_P" /> of the integral with no gain division.
      <strong>Through 1 kHz gain</strong> divides the output noise by the single 1 kHz gain, and
      <strong>S/N</strong> is the nominal input over that:
    </p>
    <ManualMath display tex="Q=L_{P}^{\mathrm{out}}-G(1\,\mathrm{kHz}),\qquad \mathrm{S/N}=20\log_{10}\frac{V_{\mathrm{nom}}}{1\,\mathrm{V}}-Q" />
    <p>
      with <ManualMath tex="V_{\mathrm{nom}}" /> the Nominal input in volts (5 mV by default). Both are given
      flat and A-weighted. That use of the single 1 kHz gain is the datasheet convention for a phono stage. It is
      this app's choice to print it beside the bin-by-bin figure.
    </p>
    <p>
      <strong>Density at 1 kHz</strong> is the input-referred density of the one column with
      <ManualMath tex="e_j\le 1000\lt e_{j+1}" />, divided by the gain at that column's centre, not at 1 kHz.
      It always leaves the mains lines out, whatever Exclude mains hum says. A column the notch would empty
      keeps its lines. This is the app's own rule: a spot density is a figure about the DUT's random noise.
    </p>
    <p>
      <strong>Noise resistance</strong> is the resistor whose Johnson (thermal) noise equals that density. With
      Boltzmann's constant <ManualMath tex="k_B=1.380649\times10^{-23}\ \mathrm{J/K}" /> and the reference
      temperature <ManualMath tex="T=290\ \mathrm{K}" />:
    </p>
    <ManualMath display tex="e_n=\sqrt{4k_BTR}\quad\Longleftrightarrow\quad R=\frac{e_n^{2}}{4k_BT}" />
    <p>
      So a 1 kΩ resistor is 4.00 nV/√Hz, and 1 nV/√Hz is 62.4 Ω.
    </p>
    <p>
      <strong>Columns near floor</strong> counts the columns where both densities exist and the floor density
      <ManualMath tex="F_j" /> is above zero and
    </p>
    <ManualMath display tex="10\log_{10}\frac{D_j^{\mathrm{out}}}{F_j}\;\lt\;6\ \mathrm{dB}" />
    <p>
      The 6 dB limit is this app's convention. It means the floor is at least a quarter of what you read, so
      taking the floor away would lower that column by at least 1.25 dB. The test uses the output densities,
      because the floor is an output-side quantity. When the count is above zero, the run's warning says the
      integrated figures are upper bounds.
    </p>

    <h3>7. Run timing, range and rate</h3>
    <p>The noise pass takes</p>
    <ManualMath display tex="T=\left(1+\frac{M-1}{2}\right)\frac{N}{f_s}" />
    <p>
      seconds. With the defaults (<ManualMath tex="M=32" />, <ManualMath tex="N=65536" />,
      <ManualMath tex="f_s=48\ \mathrm{kHz}" />) that is 22.5 s. The whole run uses one sample rate, so the
      stream is never reopened between the passes. A QA403 re-locks its clock for 15 to 30 s after a rate
      change, and that would put a phase step in the capture.
    </p>
    <p>
      The gain pass ranges each point from a prediction. The noise pass probes its input range from the widest
      setting, using the peak of what comes back, then <em>holds</em> that range with step-down off. Step-up
      stays on as a clip backstop. If it fires, the capture is retaken at the new range and a note says the
      analyzer's own floor there is higher. The floor pass reuses the noise pass's range, so both are read on
      the same analyzer.
    </p>

    <h3>8. The RIAA check</h3>
    <p>
      The simulator's phono stage is the RIAA playback curve from its three time constants, normalised to unity
      at 1 kHz:
    </p>
    <ManualMath display tex="\left|H(f)\right|\propto\frac{\sqrt{1+(\omega\tau_2)^2}}{\sqrt{1+(\omega\tau_1)^2}\,\sqrt{1+(\omega\tau_3)^2}},\quad \tau_1=3180\ \mu\mathrm{s},\ \tau_2=318\ \mu\mathrm{s},\ \tau_3=75\ \mu\mathrm{s}" />
    <p>
      This is +19.27 dB at 20 Hz and −17.16 dB at 15 kHz, against 1 kHz. The simulator adds the same noise after
      the stage on both inputs, and its right channel is a plain wire. So the left curve minus the right curve
      must equal the negative of that gain. In Example 2 the left curve lies 19.3 dB below the right one at 20 Hz
      and 17.2 dB above it at 15 kHz. That is how the whole chain is checked.
    </p>
  </div>
</template>
