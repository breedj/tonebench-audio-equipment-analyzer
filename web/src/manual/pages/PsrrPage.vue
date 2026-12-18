<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Power-supply rejection (PSRR)</h1>
    <p>
      Power-supply rejection says how much of the ripple on a supply rail an amplifier keeps off its output.
      Tonebench reads it on the <strong>FFT analysis</strong> screen, from one capture, in a results-drawer tab
      called <strong>Ripple</strong>. It is not a measurement of its own in the New measurement list.
    </p>

    <h2>Switch it on</h2>
    <ol>
      <li>Open an <strong>FFT analysis</strong> measurement, or make one with <strong>New measurement</strong>.</li>
      <li>
        On the chart card, open <strong>View</strong> and turn on <strong>Ripple (PSRR)</strong>, under
        <strong>Extra views</strong>. It is off in every new measurement.
      </li>
      <li>A <strong>Ripple</strong> tab appears in the results drawer under the chart. Open it.</li>
      <li>In the FFT panel, tick both <strong>Left</strong> and <strong>Right</strong>.</li>
      <li>
        Cable the DUT's output to one input and its supply rail, through a probe, to the other. Read the safety
        note below first.
      </li>
      <li>Turn the generator off, or play nothing on the mains lines, and press <strong>Run</strong>.</li>
    </ol>
    <p>
      The switch is saved with the measurement, so a measurement you use for PSRR keeps its tab.
    </p>

    <h2>How it reads</h2>
    <p>
      The Ripple tab reads how much of a supply's ripple an amplifier keeps off its output: its
      <strong>power-supply rejection</strong> (PSRR). It needs no second measurement. One input reads the DUT's
      output, the other reads its supply rail through a probe, and one capture holds both.
    </p>
    <p>
      Both inputs have to be analysed: tick <strong>Left</strong> and <strong>Right</strong> in the FFT panel. Until
      both are, the tab names the one that is missing.
    </p>
    <p>
      Every capture reads the mains lines on both inputs: the mains frequency set in Configuration and its multiples,
      up to the tenth. The tab takes the rail's line over the output's at each one. A full-wave rectifier puts its
      ripple at twice the mains frequency, so on a 50 Hz bench the line that matters is usually 100 Hz.
    </p>
    <table>
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Rail probe on</td>
          <td><strong>Left</strong> or <strong>Right</strong>: which input the probe is on. The other input is the output, named in the chip beside it.</td>
        </tr>
        <tr>
          <td>Probe ratio (N : 1)</td>
          <td>
            The divider between the rail and the input, 10 for a 10:1 probe. The rail's lines are read this much larger
            than the input sees them, and the box shows the dB beside it. Put 1 for a direct connection.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      Both are saved with the measurement, as how the bench was cabled. Changing either re-reads the capture on
      screen; nothing is measured again. At the right of that row a short note says which lines carry ripple. Only
      the even multiples is what a full-wave rectifier gives. Odd multiples as well mean something else is putting
      mains on the rail too, such as a half-wave rectifier, the transformer's field or a ground loop.
    </p>
    <p>Three cards sit under that row:</p>
    <ul>
      <li>
        <strong>PSRR, worst line</strong>: the lowest PSRR of any line with ripple on it, and its frequency. It says
        so when that is also the rail's largest line.
      </li>
      <li><strong>Rail ripple, largest</strong>: the rail's largest line, in dBV and in volts, after the probe ratio.</li>
      <li><strong>Output ripple, largest</strong>: the output's largest line, in dBV and in volts.</li>
    </ul>
    <p>
      The chart draws each line as two bars, the rail in red and the output in blue, with a bracket between them
      giving the PSRR. A pale pair is a line where the rail has no ripple. The table beside it (below it in a
      narrow window) lists the lines with ripple: the rail's level, the output's level and the PSRR, with a bar for
      the PSRR. Turn on <strong>Show lines without ripple</strong> to list every line up to the tenth.
    </p>
    <ul>
      <li>
        <strong>≥ before the figure</strong>: the output's line is within 10 dB of its own noise floor. The PSRR is
        at least that much, and may be better. A longer FFT or more averages lowers the floor.
      </li>
      <li>
        <strong>no ripple</strong>, greyed: the rail has nothing on this line above its floor, so there is nothing to
        reject. A full-wave supply's odd lines usually read this way. These rows are listed only with
        <strong>Show lines without ripple</strong> on; otherwise a line under the table names them.
      </li>
      <li>
        <strong>tone</strong>, greyed: the generator plays a tone, or a harmonic of one, on this line. A 1 kHz tone
        is the twentieth line of a 50 Hz bench, and its harmonics land on others. Take the reading with the
        generator off.
      </li>
    </ul>
    <p>
      The lines are 50 or 60 Hz apart, and the tab needs 32 bins between them. Below that it says so and names the
      bin width it needs. At 48 kHz that is an FFT size of 32768. At 192 kHz it is 131072. The figures are saved with
      every FFT result and printed in its report under <strong>Ripple rejection</strong>.
    </p>
    <div class="manual-note">
      <p>
        <strong>A supply rail can be hundreds of volts.</strong> Never connect one straight to an analyzer input.
        Use a blocking capacitor rated for the rail voltage, followed by a divider. Check the input's own limits in
        the analyzer's documentation before connecting anything. Discharge the capacitor before handling it.
      </p>
      <p>
        If the divider is already entered as the <strong>external input gain</strong> on that input, every level
        the app shows is already the rail's. Then set the probe ratio to 1, or the divider is counted twice.
      </p>
    </div>
    <p>
      To try the tab without a bench, pick the simulator's
      <button type="button" class="manual-link" @click="showPage('sim-supply-ripple')">Supply ripple (probe on the rail)</button>.
      Every figure it should read is on that page.
    </p>

  </div>
</template>
