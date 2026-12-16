<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualSeries } from '../../components/ManualChart.vue'
import ManualDiagram from '../../components/ManualDiagram.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { noiseFloorDbvPerBin, toneStems } from '../../sim/curves'
import { GENERATOR_HARMONIC_DBC, HUM_HARMONICS, straightWire } from '../../sim/models'
import { useManual } from '../../useManual'

const { showPage } = useManual()

const wire = straightWire(192_000)
const FFT_RATE = 192_000
const FFT_SIZE = 65536
const floorDbv = noiseFloorDbvPerBin(FFT_RATE, FFT_SIZE)

const fftSeries = computed<ManualSeries[]>(() => [
  { name: 'Tone and its harmonics', points: toneStems(wire, 1000, -6, FFT_RATE / 2), color: 'left', kind: 'stem' },
  { name: 'Hum', points: HUM_HARMONICS.map((h) => [h.freqHz, h.dbv] as const), color: 'amber', kind: 'stem' },
  {
    name: 'Noise floor (per bin)',
    points: [
      [5, floorDbv + 6],
      [30, floorDbv + 2],
      [300, floorDbv],
      [FFT_RATE / 2, floorDbv],
    ],
    color: 'grey',
  },
])

const thd = 100 * Math.sqrt(GENERATOR_HARMONIC_DBC.reduce((s, dbc) => s + Math.pow(10, dbc / 10), 0))

// Where the simulator's three boxes act. The stack is added to each generator tone before the DUT;
// hum and noise are added after it, so a DUT's own roll-off never removes them.
const pathFlow = `flowchart TD
  A["Generator tone"] --> B["Harmonics box: adds a harmonic stack to each tone"]
  B --> C["DUT: Straight wire, so nothing changes"]
  C --> D["Hum box: adds 50 Hz mains hum"]
  D --> E["Noise box: adds a noise floor"]
  E --> F["Analyzer input"]`
</script>

<template>
  <div>
    <h1>Straight wire</h1>

    <p>
      Straight wire is no device at all. The generator reaches the inputs unaltered. The only
      changes come from the simulator's own <strong>Noise</strong>, <strong>Hum</strong> and
      <strong>Harmonics</strong> boxes. It is the default <strong>DUT</strong> (device under test).
    </p>
    <p>
      It is the simulated version of a loopback cable (a cable from the output to the input). It
      measures the analyzer, not a device.
    </p>

    <h2>What it is for</h2>
    <ul>
      <li><strong>Learning a screen.</strong> The FFT screen is the one to learn on.</li>
      <li>
        <strong>Seeing what "nothing" looks like.</strong> Every flat line, zero phase and single
        spike on this page is the reference. A real DUT is a departure from it.
      </li>
      <li>
        <strong>Checking the analysis.</strong> If a straight wire reads wrong, the fault is in the
        analysis, not in a device.
      </li>
      <li>
        <strong>Acting as the open standard</strong> for the impedance screen. See below.
      </li>
    </ul>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. The thing you patch between the generator and the input.</td></tr>
        <tr><td>Loopback</td><td>A cable that joins an output straight to an input.</td></tr>
        <tr><td>Harmonic</td><td>A tone at exactly 2, 3, 4 … times the frequency you played.</td></tr>
        <tr>
          <td>THD</td>
          <td>Total harmonic distortion. How strong the harmonics are, compared with the tone you played.</td>
        </tr>
        <tr><td>dBc</td><td>A level in decibels (dB) below the tone you played. "−46 dBc" is 46 dB under it.</td></tr>
        <tr><td>Noise floor</td><td>The faint hiss every circuit makes, the analyzer included.</td></tr>
        <tr><td>Hum</td><td>A steady tone from the mains supply, at 50 Hz here.</td></tr>
        <tr><td>Bin</td><td>One narrow slot of the spectrum. Its width is the sample rate divided by the FFT size.</td></tr>
        <tr>
          <td>Coherence</td>
          <td>A score from 0 to 1. It says how much of the output follows the input. 1.000 is a perfect match.</td>
        </tr>
        <tr>
          <td>Snap to bin</td>
          <td>A generator setting. It moves the tone to the centre of the nearest bin, so the tone lands in one bin.</td>
        </tr>
      </tbody>
    </table>

    <h2>Set it up</h2>
    <ol>
      <li>Choose <strong>Simulator</strong> in the <strong>Analyzer</strong> dropdown in the status bar.</li>
      <li>Leave the <strong>DUT</strong> dropdown on <strong>Straight wire</strong>. It is the default.</li>
      <li>Set the three boxes in the status bar to suit the example.</li>
    </ol>
    <p>
      <strong>Noise</strong> and <strong>Harmonics</strong> start ticked. <strong>Hum</strong>
      starts unticked. Each box patches one thing into the path:
    </p>
    <ul>
      <li>
        <strong>Noise</strong> adds a −150 dBV/√Hz white floor. It has a little 1/f rise below 300 Hz.
      </li>
      <li><strong>Hum</strong> adds mains hum at 50 Hz, with two harmonics.</li>
      <li>
        <strong>Harmonics</strong> adds a fixed stack to every generator tone: H2 −46 dBc, H3 −60 dBc.
        Each order above that is 12 dB lower. The stack stands in for a distorting source. It reads
        0.51 % THD at any level.
      </li>
    </ul>
    <ManualDiagram
      :chart="pathFlow"
      label="Flowchart of the simulated signal path: generator tone, harmonic stack, the DUT (a straight wire here), hum, noise, then the analyzer input."
      caption="Where each simulator box acts. The Harmonics stack is added to the tone; hum and noise are added after the DUT."
    />
    <p>
      The linear models on the pages that follow add no distortion of their own. With
      <strong>Harmonics</strong> off they also read 0.000 %. With it on, they read that same 0.51 %,
      bent by their response.
    </p>
    <div class="manual-note">
      <p>
        The <strong>Harmonics</strong> box shows only on screens that can read it. Those are the FFT screen,
        the THD and IMD sweeps, the oscilloscope and the monitor. The <strong>Noise</strong> and
        <strong>Hum</strong> boxes show on every screen. The <strong>⋯</strong> button in the status
        bar reveals every box.
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>Turning Noise off is worth knowing about, rather than worth doing.</strong> With it
        off, the wire carries the generator and nothing else. A tone is one line at exactly the level
        you asked for, with no floor under it. That sounds ideal. It is a bench no instrument could
        ever see.
      </p>
      <p>
        Nothing real is <em>exactly</em> zero, and several analyses here quietly depend on that:
      </p>
      <ul>
        <li>A stopband bin (where the DUT passes nothing) that rounds to zero gets a phase from <code>atan2(0, 0)</code>.</li>
        <li>Coherence reads 1.0, because with no noise every average agrees.</li>
        <li>The magnitude reads −600 dB.</li>
      </ul>
      <p>
        After that, the complex-plane views have to defend themselves with floors, rather than read a
        measurement. Noise off was the default until October 2026. The floors in those views are
        what it cost. Use it to see a measurement's own arithmetic in isolation. Leave it on
        otherwise.
      </p>
    </div>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Gain', '0.00 dB at every frequency, both channels'],
        ['Phase', '0° everywhere; the recovered delay reads 0 samples'],
        ['THD', `0.000 %; with Harmonics ticked, ${thd.toFixed(3)} % at any level and any frequency — the generator’s stack`],
        ['Noise floor', `none; with Noise ticked, about ${floorDbv.toFixed(0)} dBV per bin at 192 kHz / 65536 / Hann, with a little 1/f rise below 300 Hz`],
        ['Hum', 'none; with Hum ticked, −90 dBV at 50 Hz, −96 at 100 Hz, −102 at 150 Hz'],
        ['Impedance', 'an open circuit — a straight wire is also the open calibration standard'],
      ]"
    />

    <h2>What to measure with it</h2>
    <ul>
      <li><a href="#" @click.prevent="showPage('fft-spectrum')">FFT analysis</a> — the one to learn the screen on.</li>
      <li>
        <a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a>,
        <a href="#" @click.prevent="showPage('stepped-response')">stepped sine</a> and
        <a href="#" @click.prevent="showPage('impulse-response')">impulse response</a>. You should
        see a flat line at 0 dB, 0°, and a single spike. That reading says the analysis itself is
        right.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('thd-vs-frequency')">THD vs frequency</a> and
        <a href="#" @click.prevent="showPage('thd-vs-amplitude')">THD vs amplitude</a>. You should see
        a flat line at 0.000 %. Tick <strong>Harmonics</strong> and both are flat at
        {{ thd.toFixed(2) }} % instead, at every level. The stack is a fixed ratio on the generator.
        The four nonlinear models give those two screens a shape to draw.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('impedance')">Impedance</a> — reads as an open. It works
        as the <em>open</em> calibration standard. See the
        <button type="button" class="manual-link" @click="showPage('sim-fixture-standards')">calibration standards</button>
        page for why a dedicated open also exists.
      </li>
    </ul>

    <h2>FFT analysis</h2>
    <p>
      First look at the screen with all three boxes <strong>off</strong>. You see one line at
      −6 dBV and nothing else. That is what "no DUT and no analyzer" looks like. Every other
      reading on these pages is relative to it.
    </p>
    <p>
      The chart below is the same screen with all three boxes <strong>on</strong>. That is the
      picture to learn the FFT screen on.
    </p>
    <SettingsTable
      :rows="[
        ['Stimulus', 'Sine tones, one row: 1000 Hz, −6 dBV, Snap to bin on'],
        ['Left / Right', 'Both'],
        ['Sample rate', '192000'],
        ['FFT size', '65536'],
        ['Window', 'Hann'],
        ['Averaging', 'Linear, 8 spectra'],
        ['Simulator', 'Noise, Hum and Harmonics on'],
      ]"
    />
    <ManualChart
      :series="fftSeries"
      :x-min="5"
      :x-max="96000"
      :y-min="-160"
      :y-max="10"
      x-label="Hz"
      y-label="dBV"
      :height="260"
      caption="Expected spectrum on both channels: the tone at −6 dBV with the generator's stack, hum at 50/100/150 Hz, and the noise floor near −144 dBV per bin. The real chart draws the floor as a band a few dB tall — the min/max spread of each decimated column."
    />
    <p>What you should see in the tiles, on both channels:</p>
    <SettingsTable
      :headings="['Tile', 'Both channels read']"
      :rows="[
        ['Level', '−6.00 dBV at 999.0 Hz — the bin Snap to bin moved the tone to'],
        ['THD', `${thd.toFixed(3)} % (−45.8 dB)`],
        ['THD+N', `${thd.toFixed(3)} % — the floor integrates to −107 dBV over 20 Hz – 20 kHz, 100 dB under the tone`],
        ['SNR', 'about 101 dB'],
        ['Harmonics table', 'H2 −46.0 dBc, H3 −60.0, H4 −72.0, H5 −84.0 … each 12 dB lower until they meet the floor near H9'],
      ]"
    />
    <p>
      Five things worth trying on this screen. Each one shows one part of the analysis, not a DUT:
    </p>
    <ul>
      <li>
        <strong>Untick Noise again, leaving Harmonics on.</strong> The floor drops to whatever the
        arithmetic leaves. That is far below anything a converter could do. The harmonic stack
        stands alone down to H9 at −138 dBV. This is the only way to see the whole stack.
      </li>
      <li>
        <strong>Change the FFT size from 65536 to 8192.</strong> The noise floor rises by 9 dB. The
        tone and its harmonics stay put. A coherent tone lands in one bin at full level, whatever
        the bin width. Noise is spread per hertz. THD does not move. THD+N and SNR barely do,
        because they integrate the band and the bin width cancels.
      </li>
      <li>
        <strong>Switch Snap to bin off and type 1000 Hz.</strong> The tone straddles two bins. Its
        skirts spread under the Hann window, and the Level tile reads a fraction low. Flat Top
        brings the level back, at the cost of resolution. Rectangular makes the skirts worse. This
        is what the snap is for.
      </li>
      <li>
        <strong>Raise the amplitude across −14, −4 and +6 dBV.</strong> Watch the status bar's
        output range step. On real hardware each step moves the noise floor, because the output
        attenuator sets it. The simulator's floor does not follow. That is the one thing about
        ranges it cannot demonstrate.
      </li>
      <li>
        <strong>Add a second tone row.</strong> Use 19 and 20 kHz at −12 dBV each, for an
        intermodulation test. With Harmonics on, the stack is per tone. Besides each tone's
        harmonics, nothing appears at 1 kHz or 39 kHz. The simulated generator does not
        intermodulate. A real DUT that shows products there is producing them itself.
      </li>
    </ul>

    <h2>The other screens</h2>
    <p>
      The chirp (frequency sweep) screen, impulse screen and bandwidth rows should read like this:
    </p>
    <ul>
      <li>
        <strong>Frequency response:</strong> 0.00 dB and 0.0° from one end of the band to the
        other. Coherence is 1.000.
      </li>
      <li>
        <strong>Bandwidth rows:</strong> both corners are clamped (<strong>&lt;</strong> the start,
        <strong>&gt;</strong> the end), because nothing ever falls.
      </li>
      <li>
        <strong>Impulse response:</strong> one sample at t = 0 and nothing else. Both decay surfaces
        are empty.
      </li>
    </ul>
    <p>
      That is the correct picture of nothing. See it once. Then a spike with a tail reads as a DUT,
      not as the analyzer.
    </p>
  </div>
</template>
