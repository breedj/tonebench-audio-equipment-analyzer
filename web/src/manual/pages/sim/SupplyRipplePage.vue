<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { SIM_SUPPLY_RIPPLE, simPsrrDb, simRippleRows } from '../../sim/supplyRipple'
import { useManual } from '../../useManual'

const { showPage } = useManual()

const RATE_HZ = 48000

const psrrCurve = computed<ManualSeries[]>(() => [
  {
    name: 'PSRR the model reads',
    points: Array.from({ length: 200 }, (_, i) => {
      const f = 10 * Math.pow(10, (i / 199) * 2.5)
      return [f, simPsrrDb(f, RATE_HZ)] as [number, number]
    }),
    color: 'gain',
  },
])

const markers: ManualMarker[] = [
  { x: SIM_SUPPLY_RIPPLE.decouplingCornerHz, label: 'decoupling corner, 20 Hz', color: 'grey', dashed: true },
  { x: 100, label: '100 Hz, the first ripple line on a 50 Hz bench', color: 'amber', dashed: true },
]

const rows50 = simRippleRows(50, RATE_HZ, 5)
const rows60 = simRippleRows(60, RATE_HZ, 3)
const dbv = (v: number) => `${v.toFixed(1)} dBV`
const db = (v: number) => `${v.toFixed(1)} dB`
</script>

<template>
  <div>
    <h1>Supply ripple (probe on the rail)</h1>

    <p>
      This is an amplifier fed from a full-wave rectified supply. Its output is on the left input. Its supply rail is
      on the right input, through a 10:1 probe. It is there for the FFT screen's
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">Ripple tab</button>, which reads how
      much of the supply's ripple the amplifier keeps off its output. On a real bench that needs an amplifier, a probe
      on its B+ and a blocking capacitor. Here every figure has a closed-form answer.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Rail</td><td>The DC supply the amplifier runs from. Here it is the voltage on the reservoir capacitor.</td></tr>
        <tr><td>Ripple</td><td>The AC left on the rail by the rectifier. A full-wave rectifier makes it at twice the mains frequency.</td></tr>
        <tr><td>Probe</td><td>The divider between the rail and the input. Here it is 10:1, so the input reads the rail 20 dB lower.</td></tr>
        <tr><td>PSRR</td><td>Power-supply rejection ratio: the rail's ripple line over the output's, in dB. Larger is better.</td></tr>
        <tr><td>Decoupling</td><td>The RC filter between the rail and a stage. Above its corner it improves the rejection 6 dB an octave.</td></tr>
      </tbody>
    </table>

    <h2>How to run it</h2>
    <ol>
      <li>Open an <strong>FFT analysis</strong> measurement.</li>
      <li>
        In the status bar, set <strong>DUT</strong> to <strong>Supply ripple (probe on the rail)</strong>. It is under
        <em>Supply — for the Ripple tab</em>.
      </li>
      <li>
        Turn the <strong>generator off</strong>. A tone on a ripple line would read as ripple, and the tab says so
        rather than quote it.
      </li>
      <li>
        In the <strong>FFT</strong> item on the icon rail, tick both <strong>Left</strong> and <strong>Right</strong>.
        A new measurement analyses the left input only, and the tab needs both.
      </li>
      <li>
        Set the <strong>FFT size</strong> to 32768 at 48 kHz, or 131072 at 192 kHz. The lines are 50 or 60 Hz apart,
        and the tab needs 32 bins between them.
      </li>
      <li>In the View menu, turn on <strong>Ripple (PSRR)</strong>. The drawer opens on the Ripple tab.</li>
      <li>Leave <strong>Supply rail on</strong> at <strong>Right</strong> and the <strong>Probe ratio</strong> at 10.</li>
      <li>Press <strong>Run</strong>.</li>
    </ol>
    <p>
      <strong>Pick this model only for this tab.</strong> On any other screen it replaces the right input with the
      probed rail, which reads as a DUT with a hum problem on one channel.
    </p>

    <h2>The rail</h2>
    <p>
      The reservoir capacitor charges at each peak and sags between them, so the rail carries a sawtooth at twice the
      mains frequency. It is {{ SIM_SUPPLY_RIPPLE.railRipplePeakToPeakV }} V peak to peak, a modest valve supply under
      load. Its k-th line is Vpp / (π·k) peak, so each line is 20·log₁₀(k) dB below the first. The model is a sum of its
      first {{ SIM_SUPPLY_RIPPLE.lineCount }} lines, so nothing folds back onto a line the tab reads.
    </p>
    <p>
      The ripple's frequency follows the <strong>mains frequency</strong> set in Configuration. That keeps the
      simulator and the tab on the same grid. The odd lines of that grid — 50, 150, 250 Hz on a 50 Hz bench — carry no
      ripple on the rail, and the tab marks them <em>no ripple</em>.
    </p>

    <h2>The coupling</h2>
    <p>
      The ripple reaches the output {{ -SIM_SUPPLY_RIPPLE.rejectionDb }} dB down, through one first-order section at
      {{ SIM_SUPPLY_RIPPLE.decouplingCornerHz }} Hz: the RC decoupling a valve stage's anode supply has. Above the corner
      the rejection improves 6 dB an octave. The PSRR the tab reads is that coupling, inverted.
    </p>
    <ManualChart
      :series="psrrCurve"
      :markers="markers"
      :x-min="10"
      :x-max="3000"
      :y-min="25"
      :y-max="80"
      x-label="Frequency (Hz)"
      y-label="PSRR (dB)"
      caption="The rejection the model reads at 48 kHz: 30 dB flat, 33 dB at the corner, then 6 dB an octave."
    />

    <h2>What a run should read</h2>
    <p>On a 50 Hz bench at {{ RATE_HZ / 1000 }} kHz, the ripple lines:</p>
    <table>
      <thead>
        <tr><th>Line</th><th>Rail</th><th>At the probe (R)</th><th>Output (L)</th><th>PSRR</th></tr>
      </thead>
      <tbody>
        <tr v-for="r in rows50" :key="r.freqHz">
          <td>{{ r.freqHz }} Hz</td>
          <td>{{ dbv(r.railDbv) }}</td>
          <td>{{ dbv(r.probeDbv) }}</td>
          <td>{{ dbv(r.outputDbv) }}</td>
          <td>{{ db(r.psrrDb) }}</td>
        </tr>
      </tbody>
    </table>
    <p>On a 60 Hz bench:</p>
    <table>
      <thead>
        <tr><th>Line</th><th>Rail</th><th>At the probe (R)</th><th>Output (L)</th><th>PSRR</th></tr>
      </thead>
      <tbody>
        <tr v-for="r in rows60" :key="r.freqHz">
          <td>{{ r.freqHz }} Hz</td>
          <td>{{ dbv(r.railDbv) }}</td>
          <td>{{ dbv(r.probeDbv) }}</td>
          <td>{{ dbv(r.outputDbv) }}</td>
          <td>{{ db(r.psrrDb) }}</td>
        </tr>
      </tbody>
    </table>
    <p>
      The headline above the table is the PSRR at the rail's largest line: 100 Hz on a 50 Hz bench, 120 Hz on a 60 Hz
      one. The <strong>Rail</strong> column of the tab is the probe's reading times the probe ratio, so set the ratio
      wrong and the rail and every PSRR move by the same number of dB.
    </p>

    <h2>Measured against it</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['The app’s own check', 'MainsLinesTests: every even line within 0.1 dB of the closed form, 65536 points at 48 kHz'],
        ['Rail line at 100 Hz', 'within 0.05 dB of the closed form in the same test'],
        ['Odd lines', 'below the floor on the rail, so marked no ripple'],
        ['The tab, 2026-12-18', '131072 points at 192 kHz, generator at 1 kHz: 44.1, 50.0, 53.5, 56.0 and 58.0 dB from 100 to 500 Hz'],
        ['Saved with the result', 'output −51.08 dBV and probe −26.93 dBV at 100 Hz, as the mains rows'],
        ['Probe ratio 1', 'the rail reads −26.9 dBV and the PSRR 24.1 dB, re-read from the same capture'],
      ]"
    />

    <div class="manual-note">
      <p>
        The other knobs still act, on both inputs. <strong>Hum</strong> adds the same mains lines to the output and
        to the probe. On the odd lines that gives the rail something to read where the model has none, and the PSRR
        there is the hum's own 0 dB rather than the supply's. Turn Hum down to read the model alone.
        <strong>Noise</strong> sets where the output's higher lines sink into the floor. Past that point the tab
        quotes a lower bound, written ≥.
      </p>
    </div>
  </div>
</template>
