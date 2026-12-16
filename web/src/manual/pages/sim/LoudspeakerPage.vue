<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import ManualDiagram from '../../components/ManualDiagram.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import {
  burstDecaySlice,
  csdSlices,
  gatedMagnitudeCurve,
  impulseCurve,
  magnitudeCurve,
  phaseCurve,
} from '../../sim/curves'
import { LOUDSPEAKER_REFLECTION, loudspeaker } from '../../sim/models'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app against this model on 2026-09-11 (24 kHz span, 1/24-octave smoothing):
// +4.59 dB at 230 Hz, −2.67 at 2 kHz, +7.25 at 4.18 kHz, −0.24 at 8 kHz, +1.24 at 15 kHz, −15.3
// at 22 kHz; recovered delay 0.34 samples. The smoothed curves below agree to within 0.3 dB; the
// unsmoothed response differs by several dB above 5 kHz, and the difference is the reflection's
// comb, which 1/24 octave averages away above the frequency where its band spans a comb period.
const dut = loudspeaker(48_000)
const SMOOTHING = 24
const FR_LOW = 4.4
const FR_HIGH = 22_800

const frSeries = computed<ManualSeries[]>(() => [
  { name: 'Gain, 1/24 octave (dB)', points: magnitudeCurve(dut, FR_LOW, FR_HIGH, 500, SMOOTHING), color: 'gain' },
  { name: 'Gain, unsmoothed', points: magnitudeCurve(dut, 2000, FR_HIGH, 1200), color: 'grey' },
  { name: 'Phase (°)', points: phaseCurve(dut, FR_LOW, FR_HIGH, 500, 0.34), color: 'phase', axis: 'y2' },
])
const frMarkers = computed<ManualMarker[]>(() => [
  { x: 230, label: 'panel 230 Hz', color: 'amber' },
  { x: 4200, label: 'breakup 4.2 kHz', color: 'amber' },
])

const combSpacingHz = 1000 / LOUDSPEAKER_REFLECTION.delayMs

// Impulse: the direct sound, then the wall 3 ms later, inverted and 12 dB down.
const impulseSeries = computed<ManualSeries[]>(() => [
  { name: 'Impulse (relative to peak)', points: impulseCurve(dut, 1, 8), color: 'left' },
])
const impulseMarkers: ManualMarker[] = [{ x: LOUDSPEAKER_REFLECTION.delayMs, label: 'reflection', color: 'amber' }]

// Gated response: a gate that stops short of the wall.
const GATE_PRE_MS = 1
const GATE_POST_MS = 2.5
const gateResolutionHz = 1000 / (GATE_PRE_MS + GATE_POST_MS)
const gatedSeries = computed<ManualSeries[]>(() => [
  { name: `Gated, 1 / 2.5 ms`, points: gatedMagnitudeCurve(dut, GATE_PRE_MS, GATE_POST_MS, 100, FR_HIGH, 300), color: 'left' },
  { name: 'Ungated, 1/24 octave', points: magnitudeCurve(dut, 100, FR_HIGH, 400, SMOOTHING), color: 'grey', dashed: true },
])
const gatedMarkers = computed<ManualMarker[]>(() => [{ x: gateResolutionHz, label: `resolution limit ${gateResolutionHz.toFixed(0)} Hz`, color: 'amber' }])

// CSD: the default 5 ms apodizing window at 48 kHz (256 samples, 0.2 ms rise), five of its slices.
const csd = computed(() => csdSlices(dut, 256, 0.2, [0, 0.5, 1, 2, 3.5], 300, 20_000, 160))
const csdSeries = computed<ManualSeries[]>(() =>
  csd.value.map((s, i) => ({
    name: `${s.timeMs} ms`,
    points: s.points,
    color: (['gain', 'left', 'phase', 'coherence', 'amber'] as const)[i % 5],
  })),
)

// Burst decay: the two resonances' own slices, thirty periods deep.
const burstSeries = computed<ManualSeries[]>(() => [
  { name: '230 Hz panel', points: burstDecaySlice(dut, 230, 30), color: 'left' },
  { name: '4.2 kHz breakup', points: burstDecaySlice(dut, 4200, 30), color: 'right' },
  { name: '1 kHz (nothing rings)', points: burstDecaySlice(dut, 1000, 30), color: 'grey', dashed: true },
])
const reflectionPeriodsAt4k2 = (LOUDSPEAKER_REFLECTION.delayMs / 1000) * 4200

// No THD chart: with the simulator's Harmonics box off this linear model reads
// 0.000 % everywhere, and the figures quoted for the box ticked are the generator's stack bent by
// the response above, not a property of the loudspeaker.

// The chain the model puts between the generator and the input: the sections in series, then the
// reflection added to the direct sound.
const chainFlow = `flowchart TD
  A["Generator"] --> B["Sealed box: roll-off below 45 Hz"]
  B --> C["Cabinet panel: 230 Hz resonance"]
  C --> D["Crossover dip at 900 Hz"]
  D --> E["Cone breakup: 4.2 kHz resonance"]
  E --> F["Tweeter roll-off above 19 kHz"]
  F --> G["Add the wall reflection: 3 ms later, inverted, 12 dB down"]
  G --> H["Left input"]`
</script>

<template>
  <div>
    <h1>Loudspeaker</h1>

    <p>
      Loudspeaker is a two-way speaker in a room. It is a chain of the things a loudspeaker
      measurement has to cope with:
    </p>
    <ul>
      <li>a sealed-box roll-off below <strong>45 Hz</strong>;</li>
      <li>a cabinet panel resonance at <strong>230 Hz</strong> (Q 20, +4 dB) that rings long after the signal has gone;</li>
      <li>the crossover's dip at 900 Hz;</li>
      <li>the cone's first breakup mode at <strong>4.2 kHz</strong> (Q 12, +6 dB);</li>
      <li>a tweeter roll-off above 19 kHz;</li>
      <li>and a <strong>wall reflection 3 ms</strong> behind the direct sound, inverted and 12 dB down.</li>
    </ul>
    <ManualDiagram
      :chart="chainFlow"
      label="Flowchart of the loudspeaker model: generator, sealed-box roll-off, panel resonance, crossover dip, cone breakup, tweeter roll-off, then the wall reflection added, then the left input."
      caption="What the model does to the generator's signal, in order."
    />

    <h2>What it is for</h2>
    <p>
      It is the model for the <strong>impulse response screen</strong>. The reflection is what the
      display gate exists to remove. The two resonances are what the decay surfaces exist to show.
    </p>
    <p>
      On the frequency response screen, the same reflection appears as a comb across the whole band.
      The teeth are {{ combSpacingHz.toFixed(0) }} Hz apart. So no single frequency of this model
      reads its own section's gain. The model is linear, so it has no distortion of its own.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Impulse response</td><td>What the DUT does to one sudden click. It shows how the DUT rings.</td></tr>
        <tr><td>Gate</td><td>A window cut around the impulse. It keeps the direct sound and drops later echoes.</td></tr>
        <tr><td>Gated response</td><td>The frequency response worked out from the gated impulse only.</td></tr>
        <tr><td>Resolution limit</td><td>The lowest frequency a gate of a given length can describe.</td></tr>
        <tr><td>Comb</td><td>A regular row of peaks and dips. An echo makes it.</td></tr>
        <tr><td>Q</td><td>How sharp a resonance is. A high Q is narrow and rings long.</td></tr>
        <tr><td>Breakup</td><td>The speaker cone stops moving as one piece and flexes. It makes a peak.</td></tr>
        <tr>
          <td>CSD</td>
          <td>
            Cumulative spectral decay. A surface of spectra, each cut a little later after the
            impulse. It shows what keeps ringing.
          </td>
        </tr>
        <tr>
          <td>Burst decay</td>
          <td>A decay surface counted in periods of each frequency, not in milliseconds.</td>
        </tr>
        <tr>
          <td>Smoothing</td>
          <td>Averages the trace over a fraction of an octave. 1/24 octave is a narrow average.</td>
        </tr>
      </tbody>
    </table>

    <h2>Set it up</h2>
    <ol>
      <li>Choose <strong>Simulator</strong> in the <strong>Analyzer</strong> dropdown in the status bar.</li>
      <li>Choose <strong>Loudspeaker</strong> in the <strong>DUT</strong> dropdown, in the group <strong>Linear — response, no distortion</strong>.</li>
      <li>Leave <strong>Noise</strong> ticked. Leave <strong>Hum</strong> unticked.</li>
    </ol>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Peak', '+7.2 dB at 4.18 kHz (1/24-octave smoothed); the panel reads +4.6 dB at 230 Hz'],
        ['Reflection comb', `${combSpacingHz.toFixed(0)} Hz spacing, ±2.2 dB unsmoothed, averaging to +0.26 dB under 1/24-octave smoothing above about 5 kHz`],
        ['Impulse', 'the direct spike at t = 0, an inverted copy 12 dB down at 3 ms'],
        ['Burst decay', 'the panel loses 1.1 dB per period of 230 Hz; the breakup 1.6 dB per period of 4.2 kHz until the reflection arrives'],
        ['THD', '0.000 % with Harmonics unticked; with Harmonics ticked (the default), the generator’s 0.51 % bent by the response at the resonances'],
        ['DUT delay', 'about 0.3 samples'],
      ]"
    />

    <h2>What to measure with it</h2>
    <ul>
      <li>
        <a href="#" @click.prevent="showPage('impulse-response')">Impulse response</a> — the one it
        is for: the gate, the gated response and both decay surfaces.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a> — the
        ungated picture, comb and all.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('stepped-response')">Stepped sine response</a> — the
        same curve. Each point lands somewhere on the comb.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('thd-vs-frequency')">THD vs frequency</a> — zero. With
        Harmonics ticked, it shows the generator's stack bent by the response.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('fft-spectrum')">FFT analysis</a> and
        <a href="#" @click.prevent="showPage('thd-vs-amplitude')">THD vs amplitude</a> — as the
        <button type="button" class="manual-link" @click="showPage('sim-tube-amp')">Tube amp</button>.
        Use this model's gain at the tone's frequency in place of that one's.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('impedance')">Impedance</a> — not applicable. The
        <button type="button" class="manual-link" @click="showPage('sim-fixture-loudspeaker')">loudspeaker fixture</button>
        is the impedance model.
      </li>
    </ul>

    <h2>Frequency response</h2>
    <SettingsTable
      :rows="[
        ['Set generator by', 'DUT output voltage, 0 dBV'],
        ['Signal', 'Sweep (chirp)'],
        ['Frequency span (Hz)', '24000'],
        ['Chirp start (Hz)', '2'],
        ['Resolution (Hz)', '1.46'],
        ['Right channel is reference', 'On'],
        ['Smoothing', '1/24 octave'],
        ['Averages', '1'],
        ['Bandwidth reference', 'Passband median, 200 – 2000 Hz'],
      ]"
    />
    <ol>
      <li>Choose the settings above.</li>
      <li>Press <strong>Single</strong> in the measurement bar.</li>
    </ol>
    <ManualChart
      :series="frSeries"
      :markers="frMarkers"
      :x-min="4"
      :x-max="24000"
      :y-min="-24"
      :y-max="12"
      :y2-min="-180"
      :y2-max="180"
      :y2-step="90"
      x-label="Hz"
      y-label="Gain (dB)"
      y2-label="Phase (°)"
      :height="280"
      caption="Expected Bode plot at 1/24-octave smoothing (black), with the unsmoothed response above 2 kHz in grey to show the comb the smoothing removes, and phase with the recovered delay taken out."
    />
    <p>Three things to notice:</p>
    <ul>
      <li>
        <strong>The smoothing is doing real work here.</strong> Below about 3 kHz, the 1/24-octave
        band is narrower than the comb's {{ combSpacingHz.toFixed(0) }} Hz. The trace still wobbles
        with it. Above that, the band spans a whole tooth, and the comb averages to a steady
        +0.26 dB. Set Smoothing to None and the comb is drawn tooth by tooth to 22 kHz.
      </li>
      <li>
        <strong>The bandwidth rows are nonsense, correctly.</strong> The passband median over
        200 Hz – 2 kHz lands at −1.2 dB. The response swings from +4.6 to −2.7 dB across that band.
        The ±1 dB row finds a band a bin wide around 630 Hz. The −3 dB row reads 37 Hz – 666 Hz. The
        screen has no way to know a loudspeaker has no passband. You do.
      </li>
      <li>
        <strong>The peak the panel reports is the breakup, not the panel.</strong> It reads +7.2 dB
        at 4.18 kHz, against +4.6 dB at 230 Hz. The 230 Hz section's own +4 dB reads higher than its
        coefficient, because a comb tooth sits on it. That is the loudspeaker's answer to "why does
        no section read its own gain".
      </li>
    </ul>

    <h2>Impulse response</h2>
    <SettingsTable
      :rows="[
        ['Set generator by', 'DUT output voltage, 0 dBV'],
        ['Signal', 'Sweep (chirp). New impulse measurements start on Pink PN, which has no harmonic curves.'],
        ['Frequency span (Hz)', '24000'],
        ['Divide by', 'None (the generated sweep)'],
        ['Gate: Before (ms) / After (ms)', '1 / 2.5'],
        ['Gate window', 'Hann'],
        ['Extract harmonic distortion', 'On, up to 5'],
        ['Display', 'Impulse response with Normalised (dB re peak) off, so volts; then Gated response, Cumulative spectral decay and Burst decay in turn'],
      ]"
    />
    <ol>
      <li>Choose the settings above.</li>
      <li>Press <strong>Single</strong>. This screen has no Run button.</li>
      <li>Pick each view in the chart card's toolbar, one after the other.</li>
    </ol>
    <ManualChart
      :series="impulseSeries"
      :markers="impulseMarkers"
      :x-log="false"
      :x-min="-1"
      :x-max="8"
      :y-min="-0.6"
      :y-max="1.05"
      x-label="ms"
      y-label="relative to peak"
      :height="220"
      caption="Expected impulse response: the direct sound at t = 0, ringing briefly at 4.2 kHz, then the wall's inverted copy at 3 ms, 12 dB down and ringing the same way. The 230 Hz panel is the slow undulation underneath both."
    />
    <p>
      The gate above is 1 ms before and 2.5 ms after. It stops just short of the reflection. That
      is the whole reason for choosing it.
    </p>
    <p>
      The <strong>Gate</strong> panel prints how far a reflection can travel and still fall inside
      the window. Sound covers about 34 cm per millisecond. So 3 ms is about a metre of extra path.
      The panel also prints the price: a resolution limit of
      <strong>{{ gateResolutionHz.toFixed(0) }} Hz</strong>. Below it, the gated response describes
      the window, not the loudspeaker.
    </p>

    <h3>Gated response</h3>
    <ManualChart
      :series="gatedSeries"
      :markers="gatedMarkers"
      :x-min="100"
      :x-max="24000"
      :y-min="-24"
      :y-max="12"
      x-label="Hz"
      y-label="Gain (dB)"
      :height="240"
      caption="Expected gated response (blue) against the ungated, smoothed chirp (dashed): the comb is gone, the breakup peak is broadened and lowered by the 286 Hz resolution, and below the limit the curve says nothing about the loudspeaker — the 230 Hz panel has vanished, not because it is not there."
    />
    <p>
      This is the anechoic measurement (a measurement with no echoes) made in a room. The comb has
      gone, because its cause never reached the window. It cost two things:
    </p>
    <ul>
      <li>Everything below {{ gateResolutionHz.toFixed(0) }} Hz.</li>
      <li>
        Some of the breakup's height. A Q-12 peak is 350 Hz wide, and a 286 Hz window cannot quite
        resolve it. It reads about +3.8 dB rather than +6.5.
      </li>
    </ul>
    <p>
      Widen <em>After</em> past 3 ms. The reflection comes back into the window. The comb reappears,
      tooth by tooth, at exactly {{ combSpacingHz.toFixed(0) }} Hz spacing.
    </p>

    <h3>Cumulative spectral decay</h3>
    <p>
      The settings are in the <strong>Decay</strong> item of the icon rail (View group), under
      <strong>Decay analysis</strong>. The default window is 256 samples, which is 5 ms at 48 kHz.
      At a 96000 Hz span the same 256 samples are only 1.33 ms, and resolve 750 Hz.
    </p>
    <ManualChart
      :series="csdSeries"
      :x-min="300"
      :x-max="20000"
      :y-min="-50"
      :y-max="2"
      x-label="Hz"
      y-label="dB"
      :height="260"
      caption="Five slices of the expected CSD under the default 5 ms window (0.2 ms rise) at 48 kHz: the front slice is the response; the breakup at 4.2 kHz outlives everything around it; at 3.5 ms the reflection arrives and lifts the whole slice again."
    />
    <p>The screen draws forty of these as a waterfall. Read it for what survives:</p>
    <ul>
      <li>The broadband response falls away within a millisecond.</li>
      <li>The 4.2 kHz ridge stays.</li>
      <li>At 3 ms the reflection re-excites the whole band. A second impulse reads as a second front on the surface.</li>
      <li>
        The 230 Hz panel is <em>not</em> visible here. That is the CSD's resolution trade. A 5 ms
        window resolves 187 Hz, which cannot separate a 230 Hz ridge from the response around it.
      </li>
    </ul>
    <p>
      To see the panel, lengthen the window. The cost is that it blurs the decay over the window's
      own length. Or use the burst decay, which is built for exactly this.
    </p>

    <h3>Burst decay</h3>
    <p>
      In the <strong>Decay</strong> item, set <strong>Max periods</strong> to 30. Set
      <strong>Time-frequency resolution</strong> to <strong>1/3 octave</strong>. Older projects
      call this "Prefer frequency".
    </p>
    <ManualChart
      :series="burstSeries"
      :x-log="false"
      :x-min="0"
      :x-max="30"
      :y-min="-60"
      :y-max="2"
      x-label="periods"
      y-label="dB"
      :height="240"
      caption="Expected burst decay at three frequencies (Prefer frequency, 30 periods): the panel decays 1.1 dB per period of 230 Hz; the breakup 1.6 dB per period of 4.2 kHz until the reflection re-excites it 12.6 periods in; 1 kHz is the analysis wavelet alone and drops away at once."
    />
    <p>
      Each frequency is normalised to its own maximum and counted in its own periods. That is what
      lets you compare a 230 Hz ring with a 4.2 kHz ring at all. In milliseconds, the panel's decay
      would look eighteen times slower.
    </p>
    <p>Two features that are not defects:</p>
    <ul>
      <li>
        The maximum sits a period or two in. A symmetric wavelet centred on the impulse sees only
        half of a causal ring (a ring that follows its cause). So the wavelet has to open up.
      </li>
      <li>
        The 4.2 kHz curve <em>rises</em> again at {{ reflectionPeriodsAt4k2.toFixed(1) }} periods.
        That is the 3 ms reflection arriving in the breakup's band.
      </li>
    </ul>
    <p>
      The panel's slope is 27.29 / Q for the section's pole Q of 25. A +4 dB peaking section at Q 20
      has its poles at Q 25. That is 1.1 dB per period.
    </p>

    <h2>THD vs frequency</h2>
    <p>
      With Harmonics unticked, this reads <strong>0.000 %</strong> across the band. The model is
      linear.
    </p>
    <p>
      Tick the simulator's <strong>Harmonics</strong> box. Run the sweep from 20 Hz to 20 kHz at
      −20 dBV, five steps per octave. It draws the generator's 0.51 % stack. The response treats each harmonic
      differently from its fundamental. The response's shape folds onto itself. You should see this:
    </p>
    <ul>
      <li>THD reads <em>high</em> at 115 Hz, because its H2 lands on the 230 Hz panel.</li>
      <li>It reads low at 230 Hz itself.</li>
      <li>It reads high again at 2.1 kHz, because its H2 lands on the breakup.</li>
      <li>It climbs at the bottom, where the fundamental rolls off faster than its harmonics.</li>
    </ul>
    <p>
      None of this is distortion in the loudspeaker. The right channel taps the generator. It reads a
      flat 0.51 % throughout. Only a nonlinear model can make the two channels differ.
    </p>
  </div>
</template>
