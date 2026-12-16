<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { impedanceCurves } from '../../sim/curves'
import { FIXTURE, fixtureResistive } from '../../sim/models'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-11 (chirp, 24 kHz span, −20 dBV, 1/48 octave, 2 averages,
// no calibration): 8.00 Ω from 20 Hz to 20 kHz, phase 0.0° everywhere but a 1.4° wobble near
// 100 Hz where the hum sits, median 7.994 Ω, coherence 1.000, drive current 0.93 mA.
// Re-read on 2026-12-16 (see MEASURED below).
const R = FIXTURE.referenceOhms
const load = FIXTURE.resistiveOhms
const z = computed(() => impedanceCurves(fixtureResistive(48_000), R, 10, 22_800))
const dividerDb = 20 * Math.log10(load / (R + load))

const magnitudeSeries = computed<ManualSeries[]>(() => [{ name: '|Z| (Ω)', points: z.value.magnitudeOhms, color: 'left' }])
const phaseSeries = computed<ManualSeries[]>(() => [{ name: 'Phase (°)', points: z.value.phaseDeg, color: 'phase' }])
const markers: ManualMarker[] = [{ y: load, label: `${load} Ω`, color: 'grey', dashed: false }]
</script>

<template>
  <div>
    <h1>Fixture: 8 Ω</h1>

    <p>
      This is a simulated impedance test fixture with a plain <strong>{{ load }} Ω resistor</strong>
      across its terminals. It is not a DUT (device under test, the gear you measure). Use it to
      check the
      <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
      measurement. A correct run reads <strong>{{ load }}.000 Ω at 0.00°</strong> at every
      frequency.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Fixture</td>
          <td>
            A {{ R }} Ω <strong>reference resistor</strong> in series with the load. The generator
            drives the pair.
          </td>
        </tr>
        <tr>
          <td>Impedance (Z)</td>
          <td>How hard a part resists an alternating current. It is measured in ohms (Ω).</td>
        </tr>
        <tr>
          <td>Phase</td>
          <td>
            How far the voltage runs ahead of or behind the current. A pure resistor has 0°.
          </td>
        </tr>
        <tr>
          <td>Reactance</td>
          <td>The part of impedance that coils and capacitors add. A resistor has none.</td>
        </tr>
        <tr>
          <td>Coherence</td>
          <td>A score from 0 to 1. It shows how well the two channels agree. 1.000 is perfect.</td>
        </tr>
        <tr>
          <td>Calibration standards</td>
          <td>
            Open and short test fixtures. They let the app subtract the leads. See
            <button type="button" class="manual-link" @click="showPage('sim-fixture-standards')">
              Fixture: open
            </button>.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>How the fixture is wired</h2>
    <ul>
      <li>The <strong>left</strong> input taps the generator side of the reference resistor.</li>
      <li>The <strong>right</strong> input taps the junction between the two resistors.</li>
      <li>
        This is how a bench fixture is wired. It matches the impedance screen's default, where
        <strong>Reference channel</strong> is Left.
      </li>
      <li>
        No filter sits in the path. A resistive divider (two resistors that split a voltage) has the
        same ratio at every frequency. On the right channel that is {{ dividerDb.toFixed(1) }} dB.
      </li>
    </ul>

    <h2>Why it is here</h2>
    <p>
      This fixture is the impedance measurement's <strong>calibration target</strong>. Its answer
      needs no modelling: a resistor has the same impedance at every frequency and no reactance. The
      <button type="button" class="manual-link" @click="showPage('sim-bandpass')">Bandpass</button>
      model plays the same role for the response screens.
    </p>
    <p>
      The measurement passes through a chirp, a two-channel ratio, an open calibration and a divider
      inversion. Anything that bends the flat line is a fault in one of those steps. The load
      itself cannot cause it.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['|Z|', `${load}.000 Ω at every frequency; the app read 8.00 Ω across the band, median 7.994 Ω`],
        ['Phase', '0.00° everywhere'],
        ['Right channel level', `${dividerDb.toFixed(1)} dB below the left: the divider’s ratio, ${load}/${R + load}`],
        ['Coherence', '1.000 across the band'],
        ['Drive current', '0.93 mA rms at −20 dBV — 0.1 V across 108 Ω'],
        ['With a short calibration applied', '7.88 Ω: the simulated loads have no leads, so subtracting the short standard’s 0.12 Ω takes off resistance that was never there'],
        ['Stepped sine', 'the same 8.000 Ω at every point; chirp and stepped agreeing is the check that the calibration chain is right'],
      ]"
    />

    <h2>Measurements</h2>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
        — the only measurement a fixture is for.
      </li>
      <li>
        <strong>Do not select the fixture on any other screen.</strong> Every other screen reads the
        <em>left</em> input, which carries the generator untouched. The response screens see a
        straight wire. The THD screens see nothing, or the generator's own harmonics if Harmonics is
        ticked. You would measure nothing.
      </li>
    </ul>

    <h2>Impedance</h2>
    <p>
      Pick <strong>Fixture: 8 Ω</strong> from the <strong>DUT</strong> list in the status bar. Then
      open the Impedance measurement. The settings below are the ones the figures on this page were
      read with. They are not the screen's defaults.
    </p>
    <SettingsTable
      :rows="[
        ['Stimulus', 'Chirp sweep'],
        ['Reference resistor (Ω)', `${R}`],
        ['Reference channel', 'Left (generator side)'],
        ['Frequency span', '24000'],
        ['Chirp start (Hz)', '10'],
        ['Drive level', '−20 dBV'],
        ['Resolution', '1.46 Hz'],
        ['Smoothing', '1/48 octave'],
        ['Averages', '2'],
        ['Calibration', 'Open and Short both not captured'],
      ]"
    />
    <p>
      Set <strong>Stimulus</strong> to <strong>Chirp sweep</strong>, then press <strong>Single</strong>
      in the measurement bar. The screen's own defaults are Pink noise at 6 dBV, 10 averages and
      1/3 octave smoothing.
    </p>
    <ManualChart
      :series="magnitudeSeries"
      :markers="markers"
      :x-min="10"
      :x-max="24000"
      :y-min="1"
      :y-max="100"
      y-log
      x-label="Hz"
      y-label="Ω"
      :height="220"
      caption="Expected |Z|: a flat line at 8.000 Ω. Autofit will stretch the noise to fill the plot — on a noise-free simulator run that is a few milliohms of ripple from the bottom of the band."
    />
    <ManualChart
      :series="phaseSeries"
      :x-min="10"
      :x-max="24000"
      :y-min="-90"
      :y-max="90"
      :y-step="45"
      x-label="Hz"
      y-label="Phase (°)"
      :height="180"
      caption="Expected phase: 0.00° across the band. With Hum on, a degree or two of wobble at 50 and 100 Hz is the hum leaking into the quieter channel, not reactance."
    />

    <h2>Four checks to try</h2>
    <p>Each check tests one part of the chain. None of them tests the resistor.</p>
    <ol>
      <li>
        <strong>Flip the reference channel to Right.</strong> The louder channel becomes the "DUT".
        The divider inverts to a <em>negative</em> impedance. The chart shows a flat line at 108 Ω
        with the phase pinned at ±180°. An amber warning under the status line names the other
        channel. A passive load cannot do that, which is how the app knows.
      </li>
      <li>
        <strong>Enter 50 Ω as the reference resistor.</strong> Every reading halves to 4.000 Ω. The
        screen scales by the ratio of what you typed to what the fixture has. The simulator's
        fixture always has {{ R }} Ω.
      </li>
      <li>
        <strong>Run the calibrations.</strong> Capture the open on
        <button type="button" class="manual-link" @click="showPage('sim-fixture-standards')">Fixture: open</button>.
        Capture the short on <em>Fixture: short (leads)</em>. Then measure this fixture with
        <em>Subtract for the leads</em> set to <em>Measured short</em>. It reads 7.88 Ω. That is
        correct arithmetic against an idealised load with no leads to subtract. A real 8 Ω resistor
        on real leads reads 8.00 Ω only <em>after</em> that step.
      </li>
      <li>
        <strong>Switch Stimulus to Stepped sine</strong> and press <strong>Run sweep</strong>. You
        get fifty points, all at 8.000 Ω, in about a minute. Chirp and stepped sine should read the
        same fixture the same way. On a real fixture, a disagreement points to a calibration fault.
      </li>
    </ol>
  </div>
</template>
