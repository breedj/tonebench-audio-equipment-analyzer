<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../components/ManualChart.vue'
import ManualDiagram from '../components/ManualDiagram.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()

/**
 * Three measurements of this bench's QA403, each in dB relative to its own 1 kHz reading — which is
 * what makes the columns comparable at all. One table feeds the prose table and both charts,
 * deliberately: these are measured figures, and a figure quoted twice is one that can disagree with
 * itself. `null` is a tone that column could not reach, never a measurement that was skipped.
 *
 * `input` is the one that answers the question the other two cannot. The analyzer's own generator
 * was silent and an external generator drove the input directly, so the reading is the INPUT PATH
 * ALONE: four sweeps recorded to WAV at 384 kHz on 2026-10-05, serial 1077527945 firmware 60 —
 * two from one generator (1 kHz upwards, and 50 kHz → 197 kHz) and two from a *second* generator at
 * two further levels, all four agreeing to 0.00–0.02 dB from 110 to 170 kHz over a 10.4 dB spread
 * of level. The second generator is what rules out the source: a sweep measures source × input, and
 * two unrelated sources do not share a roll-off. Quoted to 0.1 dB, well inside that spread.
 *
 * `at192` and `at384` are loopbacks — generator and input in series — measured 2026-10-03 on serial
 * 4039_C589 by Qa40x384kHzHardwareTests.Loopback_At384kHz_ReportsTheAnalogBandwidth.
 */
const BANDWIDTH: readonly { hz: number; input: number | null; at192: number | null; at384: number | null }[] = [
  { hz: 1_000, input: 0.0, at192: 0.0, at384: 0.0 },
  { hz: 20_000, input: 0.0, at192: -0.04, at384: -0.72 },
  { hz: 50_000, input: -0.1, at192: -0.23, at384: -1.42 },
  { hz: 80_000, input: -0.3, at192: -0.58, at384: -2.26 },
  { hz: 90_000, input: -0.4, at192: -1.14, at384: -8.08 },
  { hz: 120_000, input: -0.6, at192: null, at384: -32.01 },
  { hz: 150_000, input: -0.8, at192: null, at384: -31.28 },
  { hz: 180_000, input: -1.2, at192: null, at384: -50.81 },
  { hz: 189_000, input: -3.0, at192: null, at384: null },
]

function legPoints(leg: 'input' | 'at192' | 'at384'): (readonly [number, number])[] {
  return BANDWIDTH.filter((r) => r[leg] !== null).map((r) => [r.hz, r[leg]!] as const)
}

/**
 * The same external sweep captured at both rates, each referenced to its own 50 kHz — which is what
 * separates the analog roll-off from the digital one. At 384 kHz a 90 kHz tone sits at 0.47 of
 * Nyquist and at 192 kHz at 0.94 of it, so a loss that agrees between the columns is fixed in hertz
 * and one that appears only in the 192 kHz column is a fraction of Nyquist.
 *
 * Referenced to 50 kHz rather than 1 kHz because the 192 kHz sweep started at 50 kHz; the analog
 * loss already present there is 0.1 dB, so add that to put these on the table above's basis.
 */
const TWO_RATES: readonly { hz: number; at384: number; at192: number }[] = [
  { hz: 50_000, at384: 0.0, at192: 0.0 },
  { hz: 60_000, at384: -0.04, at192: -0.03 },
  { hz: 70_000, at384: -0.09, at192: -0.08 },
  { hz: 80_000, at384: -0.15, at192: -0.12 },
  { hz: 85_000, at384: -0.18, at192: -0.15 },
  { hz: 90_000, at384: -0.21, at192: -0.22 },
  { hz: 91_000, at384: -0.22, at192: -0.29 },
  { hz: 92_000, at384: -0.22, at192: -0.48 },
  { hz: 93_000, at384: -0.23, at192: -0.88 },
  { hz: 94_000, at384: -0.24, at192: -1.41 },
  { hz: 95_000, at384: -0.24, at192: -2.44 },
  { hz: 95_800, at384: -0.25, at192: -3.0 },
]

const twoRateSeries = computed<ManualSeries[]>(() => [
  {
    name: 'Captured at 384 kHz (Nyquist 192 kHz)',
    points: TWO_RATES.map((r) => [r.hz, r.at384] as const),
    color: 'coherence',
  },
  {
    name: 'Captured at 192 kHz (Nyquist 96 kHz)',
    points: TWO_RATES.map((r) => [r.hz, r.at192] as const),
    color: 'phase',
  },
])

const twoRateMarkers: ManualMarker[] = [
  { x: 90_000, label: '0.94 × Nyquist at 192 kHz', color: 'amber' },
  { x: 96_000, label: 'Nyquist at 192 kHz', color: 'grey' },
]

const bandwidthSeries = computed<ManualSeries[]>(() => [
  { name: 'Input alone, driven externally', points: legPoints('input'), color: 'coherence' },
  { name: '192 kHz loopback (generator + input)', points: legPoints('at192'), color: 'left' },
  { name: '384 kHz loopback (through a broken DAC)', points: legPoints('at384'), color: 'right', dashed: true },
])

const wideMarkers: ManualMarker[] = [
  { y: -3, label: '−3 dB', color: 'grey' },
  { x: 96_000, label: '96 kHz', color: 'amber' },
]
const closeMarkers: ManualMarker[] = [
  { y: -1, label: '−1 dB', color: 'grey' },
  { x: 96_000, label: '96 kHz', color: 'amber' },
]

function formatDb(v: number | null, decimals = 2): string {
  return v === null ? '—' : `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(decimals)} dB`
}

function formatTone(hz: number): string {
  return hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`
}

/**
 * The residuals table. Three source labels, so a reader can tell a bench figure from a spec:
 * `Measured` was measured on a real QA403 through this app (the date and serial are in the text
 * above the table); `Spec` is what the device or the protocol declares, which nothing here
 * measured; `App rule` is a choice this app makes. Every figure that was on this page before the
 * rewrite is still here, and the CLAUDE.md figures were added beside them.
 */
const SPECS: readonly (readonly [figure: string, value: string, source: string])[] = [
  ['THD, 1 kHz at −20 dBV, 262144-point Hann, ×7, 96 kHz', '−116.8 dBc left (2026-11-28). A power sum over H2–H12, of which H7, H2 and H3 are 71 %. Right input −113.9 dBc, 2026-09-23 at ×8.', 'Measured'],
  ['Noise density', '−159.4 dBV/√Hz left with the mains excluded (2026-11-28). −158.7 right (2026-09-23). About 11 nV/√Hz.', 'Measured'],
  ['Noise floor, median 200 Hz – 20 kHz', '−161 dBV/√Hz at input range 0, output range −12', 'Measured'],
  ['Two-tone IMD, SMPTE 60 Hz + 7 kHz at −6 dBV', '−110.2 dB relative to the carrier', 'Measured'],
  ['Multitone TD+N, 5 tones/octave at −20 dBV', '−91.0 dB left, −89.0 dB right', 'Measured'],
  ['Crosstalk', '−100.2 dB L→R and −99.8 dB R→L at 20 kHz. −118.6 / −128.0 dB at 1 kHz.', 'Measured'],
  ['Input ranges', '0, 6, 12, 18, 24, 30, 36, 42 dBV full scale', 'Spec'],
  ['Output ranges', '−12, −2, 8, 18 dBV, chosen for you from the generator level', 'Spec'],
  ['Sample rates', '48, 96, 192 kHz, plus 384 kHz (input only, when you enable it)', 'Spec'],
  ['Generator ceiling', '192 kHz. Above it both outputs are held silent.', 'App rule'],
]

/** The noise floor by range: the two attenuators set it. Measured in loopback; see the text. */
const OUTPUT_RANGE_FLOORS: readonly (readonly [range: string, floor: string])[] = [
  ['−12 dBV', '−161.2'],
  ['−2 dBV', '−160.6'],
  ['8 dBV', '−157.1'],
  ['18 dBV', '−149.3'],
]
const INPUT_RANGE_FLOORS: readonly (readonly [range: string, floor: string])[] = [
  ['0 dBV', '−161.1'],
  ['6 dBV', '−157.6'],
  ['12 dBV', '−153.3'],
  ['18 dBV', '−147.9'],
  ['24 dBV', '−126.3'],
]

/** More measured figures of this QA403, each with the date and the serial it was taken on. */
const MORE: readonly (readonly [figure: string, value: string, source: string])[] = [
  ['Input noise with the DAC idle (loopback, no DUT)', '−155.2 dBV/√Hz, flat. −112.0 dBV over 20 Hz – 20 kHz. The FFT screen\'s density tile reads −155.0 and −112.07 on the same bench. 2026-12-14.', 'Measured'],
  ['Input noise with shorting plugs on the inputs', '−160.0 / −159.7 dBV/√Hz. −117.0 dBV over 20 Hz – 20 kHz. So the loopback\'s extra 5 dB is the idle DAC\'s own noise, about −156.5 dBV/√Hz. 2026-12-14.', 'Measured'],
  ['The balanced output setting', 'Does not move that floor. Each leg plays exactly −6.021 dB. Cabled + to + and − to −, unbalanced reads +6.02 dB and balanced reads the asked level to 0.003 dB.', 'Measured'],
  ['Left/right level match', '−0.0049 dB at −20 dBV and −0.0042 dB at −60 dBV.', 'Measured'],
  ['CMRR of the analyzer\'s own inputs, hot and cold tied to one output (2026-12-14)', 'Left 78.0 / 84.5 / 74.8 dB and right 75.4 / 80.4 / 70.0 dB, at 20 Hz / 1 kHz / 20 kHz. The right input is a steady 4 to 5 dB worse.', 'Measured'],
  ['Input coupling', 'AC-coupled, with a corner near 0.2 Hz. A DC step on the input moves the trace for about a second, then it returns.', 'Measured'],
  ['A shorted input reads', 'About −4480 µV on the left input. The channels differ (about −4.7 and −6.8 mV seen on the scope). Nothing corrects it, so no DC figure is the DUT\'s own.', 'Measured'],
  ['Releasing the 24 dB input attenuator', 'On a 30 → 0 dBV change the capture reads −29.91 dBV until 1.05 s after the register write, then −6.001 dBV. Engaging it is immediate. 2026-10-08.', 'Measured'],
  ['Frame rate at 384 kHz', '382.7 kHz arrives against 384 kHz asked for (99.67 %). The 192 kHz control leg reads 99.33 %. Noise within 0.05 dB of the 192 kHz figure. 120 s of capture drops nothing. 2026-10-03.', 'Measured'],
  ['The 384 kHz DAC', 'A −6 dBV 1 kHz tone returns at −18.69 dBV with THD −7.1 dBc (about 44 %), against −6.58 dBV and −106.9 dBc at 192 kHz. Loudest component: −14.9 dBc at 3 Hz. 2026-10-03.', 'Measured'],
  ['USB stream at 192 kS/s stereo', '1.54 MB/s each way. At 384 kS/s it is 3.07 MB/s each way, 6.1 MB/s duplex.', 'Spec (arithmetic)'],
  ['A 120 s capture at 384 kHz', 'Slack floor 106.2 of 128.0 ms. Worst transfer iteration 32.4 ms. No dropped chunks or blocks.', 'Measured'],
  ['The status bar\'s temperature turns warm at', '45 °C. This bench reads about 25 °C. Nothing acts on it: it only says to look before you believe a noise measurement.', 'App rule'],
]

// Where each limit in the signal path lives, as the measurements below place it.
const pathFlow = `flowchart TD
  A["Generator (software)"] --> B["DAC"]
  B --> C["DAC reconstruction filter<br/>Analog. Falls off a cliff above 90 kHz.<br/>This is the whole loopback roll-off."]
  C --> D["Your DUT"]
  D --> E["Input front end<br/>Analog. Flat within about 1.2 dB to 180 kHz."]
  E --> F["ADC"]
  F --> G["ADC decimation filter<br/>Digital. A cliff at 0.94 to 1.0 of Nyquist.<br/>It moves with the sample rate."]
  G --> H["The capture you analyse"]`
</script>

<template>
  <div>
    <h1>The analyzer's own figures</h1>

    <p>
      This page lists the limits of the analyzer itself. Every measurement of a device under test (DUT) sits
      on top of them. Suppose a DUT's figure comes within a few dB of one of these. Then you are reading the
      pair of them, not the DUT.
    </p>
    <p>
      Most numbers on this page were <strong>measured here</strong>. That means measured through this app, on
      a real QA403, and not copied from a datasheet. Each table says which figures are measured and which are
      not. The labels are:
    </p>
    <ul>
      <li><strong>Measured</strong>: measured on a real QA403 through this app. The text gives the date and the serial number.</li>
      <li><strong>Spec</strong>: what the device or its protocol declares. Nothing here measured it.</li>
      <li><strong>App rule</strong>: a choice this app makes, such as a limit that protects the hardware.</li>
    </ul>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DAC, ADC</td><td>Digital-to-analog converter (plays the generator). Analog-to-digital converter (records the input).</td></tr>
        <tr><td>Loopback</td><td>A cable from the analyzer's output to its own input. It measures the generator and the input in series.</td></tr>
        <tr>
          <td>dB, dBV, dBc</td>
          <td>
            A decibel (dB) is a ratio on a log scale. dBV is a level against 1 volt rms. dBc is a level against
            the tone you played, which is called the carrier.
          </td>
        </tr>
        <tr><td>Nyquist</td><td>Half the sample rate. It is the highest frequency a capture can hold.</td></tr>
        <tr>
          <td>Decimation filter</td>
          <td>A digital filter in the ADC that lowers the sample rate. It cuts off just below Nyquist.</td>
        </tr>
        <tr><td>Reconstruction filter</td><td>An analog filter after the DAC that smooths the stair-steps of the output.</td></tr>
        <tr>
          <td>THD, THD+N</td>
          <td>Total harmonic distortion. The same with noise added. See <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>.</td>
        </tr>
        <tr>
          <td>Noise density</td>
          <td>Noise per square root of hertz (dBV/√Hz). It does not depend on the FFT size.</td>
        </tr>
        <tr><td>IMD, TD+N</td><td>Intermodulation distortion. Total distortion plus noise, for a multitone.</td></tr>
        <tr><td>CMRR</td><td>Common-mode rejection ratio: how well an input ignores a signal on both its wires.</td></tr>
        <tr><td>Attenuator</td><td>A circuit that turns the signal down. The input and output ranges are attenuators.</td></tr>
      </tbody>
    </table>

    <h2>Analog bandwidth</h2>
    <p>
      The filters on either side of the converters are analog. Their corners are fixed in <em>hertz</em>.
      They do not move when you change the sample rate. Which one you see depends on how you measure:
    </p>
    <ul>
      <li>
        A <strong>loopback</strong> reads the generator and the input in series. It cannot tell them apart.
      </li>
      <li>
        An <strong>external generator</strong> drives the input while this analyzer's own generator is silent.
        It reads the input path on its own.
      </li>
    </ul>
    <p>
      The table shows both. Each column is relative to its own 1 kHz reading.
      <strong>All three columns are Measured.</strong> The two loopback columns come from 2026-10-03, serial
      4039_C589. The "Input alone" column comes from 2026-10-05, serial 1077527945, firmware 60.
    </p>

    <ManualDiagram
      :chart="pathFlow"
      label="The signal path from the generator to the capture, with where each limit sits: the DAC reconstruction filter after the generator, an analog input front end that is flat, and the ADC's digital decimation filter just below Nyquist."
      caption="Where each limit sits. The sections below measure each one."
    />

    <table>
      <thead>
        <tr>
          <th>Tone</th>
          <th>Input alone</th>
          <th>192 kHz loopback</th>
          <th>384 kHz loopback</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in BANDWIDTH" :key="row.hz">
          <td>{{ formatTone(row.hz) }}</td>
          <td>{{ formatDb(row.input, 1) }}</td>
          <td>{{ formatDb(row.at192) }}</td>
          <td>{{ formatDb(row.at384) }}</td>
        </tr>
      </tbody>
    </table>
    <p>
      A dash means that column could not reach the tone. Either the tone is above a 192 kHz capture's
      Nyquist, or the loopback had already fallen into its noise. A dash is not a skipped measurement.
    </p>

    <ManualChart
      :series="bandwidthSeries"
      :markers="wideMarkers"
      :x-min="900"
      :x-max="200000"
      :y-min="-55"
      :y-max="3"
      x-label="Hz"
      y-label="Relative to 1 kHz (dB)"
      :height="280"
      caption="The same analyzer measured three ways, each curve relative to its own 1 kHz reading. The two loopbacks fall off a cliff above 90 kHz; the input, driven by an external generator with this analyzer's own generator silent, does not. The whole of that cliff therefore belongs to the DAC."
    />

    <ManualChart
      :series="bandwidthSeries"
      :markers="closeMarkers"
      :x-min="900"
      :x-max="200000"
      :y-min="-4"
      :y-max="0.5"
      x-label="Hz"
      y-label="Relative to 1 kHz (dB)"
      :height="240"
      caption="The same three measurements zoomed to the passband. Through the audio band all three agree and all three are flat; they separate above about 40 kHz, where the generator's reconstruction filter starts to roll off and the input does not."
    />

    <h3>The roll-off is the generator's, not the input's</h3>
    <p>
      A loopback measures the DAC and the ADC in series. It cannot say which end lost what. Drive the input
      from an <em>external</em> generator, with this analyzer's own generator silent. That removes the DAC
      from the product. It turns out the DAC was the whole story:
    </p>
    <ul>
      <li>
        <strong>The input path is flat within about 1.2 dB to 180 kHz.</strong> It has no corner anywhere
        near 90 kHz. At 120 kHz it is 0.6 dB down, where the loopback is 32 dB down. The difference, nearly
        31 dB, is the reconstruction filter after the DAC.
      </li>
      <li>
        <strong>What does stop it is the ADC's digital decimation filter, right at Nyquist.</strong> The
        response is still only 1.2 dB down at 180 kHz. Then it falls hard, through −3 dB at about
        <strong>189 kHz</strong>. That is 98 % of the 192 kHz Nyquist of a 384 kHz capture. It is a digital
        brick wall, not an analog corner. It moves with the sample rate and does not stay put. The next
        section separates the two.
      </li>
      <li>
        <strong>It also proves the converter really is clocking at 384 kHz.</strong> A tone at 150 kHz read
        back as a tone at 150 kHz. A device secretly still sampling at 192 kHz would have folded it to
        42 kHz. (The frame rate measuring 382.7 kHz was the first evidence. This is the direct one.)
      </li>
    </ul>

    <div class="manual-note">
      <p>
        <strong>How that was measured.</strong> Four sweeps came from an external generator. They were
        recorded to WAV with <em>Record every acquisition to WAV</em> on, in Configuration. The analyzer's own
        generator was silent at 384 kHz. Two sweeps came from one generator (1 kHz upwards, carrying the 1 kHz
        reference, and 50 kHz to 197 kHz). Two came from a <strong>second, different generator</strong>, at
        two further levels.
      </p>
      <p>
        The second generator is the control. It makes the figures above a measurement of the
        <em>analyzer</em> and not of the generator. A sweep reads the source and the input in series. So a
        droop in one is the same as a droop in the other. That holds until two unrelated sources produce the same droop.
        They do, to <strong>0.00 – 0.02 dB from 110 to 170 kHz</strong>. The knee at 185 and 189 kHz matches to
        within 0.08 dB. Generators do not share a roll-off by coincidence, so the roll-off is the input's.
      </p>
      <p>
        The three levels span <strong>10.4 dB</strong>, and the curve does not move across them. That also
        rules out an input stage that compresses or slews at the top of the band. It would read as exactly
        this kind of droop, but only at the loud end.
      </p>
    </div>

    <h3>Which part is analog and which is digital</h3>
    <p>
      Two things roll the input off, and they behave differently:
    </p>
    <ul>
      <li>An <strong>analog</strong> filter is fixed in hertz. It sits where it sits.</li>
      <li>
        The ADC's <strong>digital</strong> decimation filter is a fraction of Nyquist. So it moves when you
        change the sample rate.
      </li>
    </ul>
    <p>
      Capture the same external sweep at both rates and the two separate. A tone at 90 kHz is 0.47 of Nyquist
      at 384 kHz and 0.94 of it at 192 kHz. In the table, each column is relative to its own 50 kHz. These
      figures are <strong>Measured</strong> (2026-10-05, serial 1077527945).
    </p>

    <table>
      <thead>
        <tr>
          <th>Tone</th>
          <th>Captured at 384 kHz</th>
          <th>Captured at 192 kHz</th>
          <th>Difference</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in TWO_RATES" :key="row.hz">
          <td>{{ formatTone(row.hz) }}</td>
          <td>{{ formatDb(row.at384) }}</td>
          <td>{{ formatDb(row.at192) }}</td>
          <td>{{ formatDb(row.at192 - row.at384) }}</td>
        </tr>
      </tbody>
    </table>

    <ManualChart
      :series="twoRateSeries"
      :markers="twoRateMarkers"
      :x-min="48000"
      :x-max="100000"
      :y-min="-3.5"
      :y-max="0.3"
      x-label="Hz"
      y-label="Relative to 50 kHz (dB)"
      :height="260"
      caption="One sweep, two sample rates, the same real frequencies. The curves lie on top of each other until 90 kHz and then separate completely — so everything up to there is analog, and the cliff after it belongs to the 96 kHz Nyquist of the lower rate alone."
    />

    <p>
      Below <strong>90 kHz the two rates agree to 0.03 dB</strong>. So that gentle droop is fixed in hertz: it
      is analog, and it is there whatever rate you capture at. From 91 kHz the 192 kHz capture dives. The
      384 kHz one carries on gliding. The 192 kHz capture reaches <strong>−3 dB at 95.8 kHz</strong>. That is
      99.8 % of its own Nyquist. That cliff is the decimation filter and nothing else.
    </p>
    <p>
      So the rule is the same for either rate. The input is honest to about
      <strong>0.94 of Nyquist</strong>. That is <strong>90 kHz</strong> when capturing at 192 kHz and
      <strong>180 kHz</strong> at 384 kHz. It falls off a cliff in the last few per cent. The analog part only
      ever costs a decibel or so, and never a corner.
    </p>

    <h3>What it means for a measurement</h3>
    <ul>
      <li>
        <strong>Whenever the QA403 drives the DUT, the pair is what you get.</strong> That covers every
        sweep, chirp, THD and IMD measurement. So the 192 kHz loopback column is the right number. It is flat
        through the audio band, 0.6 dB down at 80 kHz and 1.1 dB at 90 kHz. A sweep to 80 kHz is honest as it
        stands. The range 80 to 96 kHz carries up to a decibel of the analyzer's own roll-off. The exception
        is a run with the right channel as the reference, where it cancels.
      </li>
      <li>
        <strong>When something else drives the DUT, the reach is real.</strong> At 384 kHz the input shows you
        an ultrasonic source out to about 180 kHz, within a decibel. Examples are a switching supply's
        residue or a transmitter. That is the whole point of the
        <button type="button" class="manual-link" @click="showPage('settings')">experimental 384 kHz rate</button>.
        You turn it on with <strong>Allow 384 kHz sample rate</strong> in the QA40x settings. Open them with the gear
        beside the status bar's analyzer picker. It is why that rate is input-only and not merely a wider empty axis.
      </li>
      <li>
        <strong>At 192 kHz a capture is honest to about 90 kHz.</strong> Then it falls off its own cliff:
        1.4 dB down by 94 kHz and 3 dB by 95.8 kHz. Read the top few kilohertz of a 192 kHz spectrum with that
        in mind. It is the decimation filter, not your DUT. The analog front end is not what limits you at
        either rate.
      </li>
    </ul>

    <div class="manual-warning">
      <p>
        <strong>Never play a signal above 192 kHz out of the QA403.</strong>
        <strong>At 384 kHz the DAC makes near-DC content that cycles the QA403's own output protection relay about once a second.</strong>
        <strong>A StreamingStop did not clear it, and the device needed a power cycle.</strong>
        The app protects you: it refuses a generator tone above 192 kHz. It does not clamp the rate. Playing
        a different stimulus from the one you asked for would be its own wrong answer. Silence is always
        allowed.
      </p>
    </div>

    <div class="manual-note">
      <p>
        <strong>Why the loopback frequency response reads flat to 0.01 dB.</strong> A chirp run with
        <em>Right channel is reference</em> on divides one input by the other. Both inputs sit behind the same
        converters and the same analog filters. So the shared path cancels. What is left is the two channels'
        <em>match</em>, not the analyzer's absolute bandwidth. That is a feature. It is also how to measure a
        DUT out to 96 kHz without the roll-off above riding along. See
        <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>.
      </p>
    </div>

    <h2>Residuals, noise and ranges</h2>
    <p>
      These were measured in loopback on serial 1077527945, firmware 60. This is the reference set the bench
      compares against. Most of it dates from 2026-09-23. The THD and noise-density rows carry their own
      dates, because they were re-measured since. Your own unit will differ in the last decibel or two.
      What matters is the order of magnitude. That tells you whether a DUT reading is the DUT.
    </p>
    <p>
      One caution about the THD row. It is the figure most often quoted and the easiest to quote wrongly. A
      harmonic near the noise floor reads <em>high</em>, because its bin carries noise as well as signal. So
      an analyzer's THD residual is only as good as the record length and the averaging behind it. Neither can
      be left out. The 2026-11-28 reading states both. The earlier left-channel reading of −118.6 dBc does not.
      The two differ by 1.8 dB for a reason that has not been established. So the newer, fully specified
      reading is the reference.
    </p>

    <table class="manual-wrap">
      <thead>
        <tr><th>Figure</th><th>Value</th><th>Source</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in SPECS" :key="row[0]">
          <td>{{ row[0] }}</td>
          <td>{{ row[1] }}</td>
          <td>{{ row[2] }}</td>
        </tr>
      </tbody>
    </table>

    <h3>Both attenuators set the noise floor</h3>
    <p>
      The output range moves the floor by about 12 dB across its four settings. The input range moves it
      across a much wider span. So a floor that jumps when you change the generator level is usually the range
      crossing a boundary. Nothing is wrong with the DSP. The simulator cannot show this, because its floor is
      independent of both ranges.
    </p>
    <p>
      These figures are <strong>Measured</strong> in loopback at 48 kHz, with a 32K Hann window. They are the
      median power density from 200 Hz to 20 kHz, in dB relative to 1 V/√Hz. The output ranges were measured
      with the input range at 0. The input ranges were measured with the output range at −12. The floor is
      identical with the generator off. So it is output-stage noise and does not depend on the signal.
    </p>

    <table>
      <thead>
        <tr><th>Output range</th><th>Floor (dB re 1 V/√Hz)</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in OUTPUT_RANGE_FLOORS" :key="row[0]">
          <td>{{ row[0] }}</td>
          <td>{{ row[1] }}</td>
        </tr>
      </tbody>
    </table>

    <table>
      <thead>
        <tr><th>Input range</th><th>Floor (dB re 1 V/√Hz)</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in INPUT_RANGE_FLOORS" :key="row[0]">
          <td>{{ row[0] }}</td>
          <td>{{ row[1] }}</td>
        </tr>
      </tbody>
    </table>

    <p>
      The step from 18 to 24 dBV is a cliff of about 21 dB. It is not another 6 dB step. That rung is a relay, not a
      gain setting. Amplitude at a fixed output range moves the floor by under 1 dB over 30 dB of level. The
      30, 36 and 42 dBV input ranges were not measured. The app chooses the ranges for you. See
      <button type="button" class="manual-link" @click="showPage('settings')">Configuration and status bar</button>.
    </p>

    <h3>More measured figures</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Figure</th><th>Value</th><th>Source</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in MORE" :key="row[0]">
          <td>{{ row[0] }}</td>
          <td>{{ row[1] }}</td>
          <td>{{ row[2] }}</td>
        </tr>
      </tbody>
    </table>
    <p>
      The input is AC-coupled, so a DC reading is the analyzer's own offset and never the DUT's. A sound card
      is AC-coupled too. So no DC figure may be labelled as the DUT's.
    </p>

    <div class="manual-note">
      <p>
        <strong>After changing the sample rate, give it half a minute.</strong> A QA403 re-locks its own clock
        when the rate changes. It does so in discrete 20.3 ns steps of sampling phase for
        <strong>15 to 30 seconds</strong> afterwards. Each step that lands inside an FFT record puts a skirt on
        the tone. So close-in figures are unreliable while it settles. Measured across one such window, THD+N
        read 0.0037 % against 0.0006 % settled. SNR read 88.6 dB against 104.4 dB. THD, the level and the
        broadband floor were untouched.
      </p>
      <p>
        It is the analyzer and not your DUT. Nothing in the app hides it. Averaging dilutes it, and waiting
        removes it.
      </p>
      <p>
        The step is a fixed time, not a fixed number of samples. It is 20.2 to 20.5 ns at 48, 96 and 192 kHz alike.
        One master clock of 49.152 MHz sits behind all three rates, and 1/49.152 MHz is 20.345 ns. The device
        converges by correcting one master-clock cycle at a time.
      </p>
    </div>
  </div>
</template>
