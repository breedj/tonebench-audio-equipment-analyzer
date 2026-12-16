<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { logSpace, magnitudeCurve, phaseCurve } from '../../sim/curves'
import { phonoRiaa } from '../../sim/models'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-11 (24 kHz span, −20 dBV, 1/24-octave smoothing): +19.25 dB
// at 20 Hz, +13.12 at 100 Hz, 0.00 at 1 kHz, −8.28 at 5 kHz, −13.94 at 10 kHz, −19.63 at 20 kHz;
// recovered delay 0.53 samples. The model below agrees to 0.03 dB at every one of them.
const dut = phonoRiaa(48_000)
const dut192 = phonoRiaa(192_000)

/** The analog RIAA curve relative to 1 kHz, for the comparison the model was designed against. */
function analogRiaaDb(freqHz: number): number {
  const t1 = 3180e-6
  const t2 = 318e-6
  const t3 = 75e-6
  const m = (f: number) => {
    const w = 2 * Math.PI * f
    return Math.hypot(1, w * t2) / (Math.hypot(1, w * t1) * Math.hypot(1, w * t3))
  }
  return 20 * Math.log10(m(freqHz) / m(1000))
}

const frSeries = computed<ManualSeries[]>(() => [
  { name: 'Gain (dB)', points: magnitudeCurve(dut, 4.4, 22_800, 400, 24), color: 'gain' },
  { name: 'Analog RIAA', points: logSpace(4.4, 22_800, 200).map((f) => [f, analogRiaaDb(f)] as const), color: 'grey', dashed: true },
  { name: 'Phase (°)', points: phaseCurve(dut, 4.4, 22_800, 400, 0.53), color: 'phase', axis: 'y2' },
])
const frMarkers: ManualMarker[] = [
  { x: 50.05, label: '50 Hz (3180 µs)', color: 'amber' },
  { x: 500.5, label: '500 Hz (318 µs)', color: 'amber' },
  { x: 2122, label: '2122 Hz (75 µs)', color: 'amber' },
]

// The stepped points, at 5 per octave from 20 Hz.
const steppedFreqs = logSpace(20, 20_000, 50)
const steppedSeries = computed<ManualSeries[]>(() => [
  { name: 'Gain (dB)', points: steppedFreqs.map((f) => [f, dut.magnitudeDb(f)] as const), color: 'gain', kind: 'points' },
])

// FFT: a 1 kHz tone at −6 dBV passes at unity; a 20 Hz one comes back +19 dB. Just the two
// fundamentals — with the simulator's Harmonics box unticked there is nothing else.
const fftSeries = computed<ManualSeries[]>(() => [
  { name: '1 kHz tone at −6 dBV', points: [[1000, -6 + dut192.magnitudeDb(1000)]], color: 'left', kind: 'stem' },
  { name: '20 Hz tone at −20 dBV', points: [[20, -20 + dut192.magnitudeDb(20)]], color: 'amber', kind: 'stem' },
])
</script>

<template>
  <div>
    <h1>Phono stage (RIAA)</h1>

    <p>
      This model is a phono preamplifier. It follows the RIAA playback curve (the standard
      equalization for vinyl records), built from three time constants: 3180, 318 and 75 µs. The
      curve is set to unity at 1 kHz. It reads <strong>+19.3 dB at 20 Hz</strong> and
      <strong>−19.6 dB at 20 kHz</strong>. That is 40 dB of tilt across the band.
    </p>
    <p>
      Every phono stage is specified against this curve. That is why the model is unity at 1 kHz. Every other DUT here is unity across its whole passband. Set up this way, you can recognise the curve at once.
    </p>
    <p>
      This is the <strong>one DUT with gain</strong>. A tone at the bottom of the band comes back
      nearly ten times larger than it went in. The frequency-response and stepped-sine screens
      range their input for it. The FFT screen does not. A loud low tone through this model hits
      the simulated ADC's clip, just as it would on the hardware.
    </p>
    <p>
      Use it for the two Bode screens. Use it also to see what a 40 dB tilt does to a THD sweep.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. In the simulator it is the model you pick in the status bar.</td></tr>
        <tr><td>RIAA</td><td>The standard bass boost and treble cut that vinyl playback undoes.</td></tr>
        <tr><td>Time constant</td><td>A number in microseconds (µs) that sets where the curve bends. The three here are 3180, 318 and 75 µs.</td></tr>
        <tr><td>Unity</td><td>A gain of 0 dB. The output is as large as the input.</td></tr>
        <tr><td>Bode plot</td><td>A chart of gain and phase against frequency.</td></tr>
        <tr><td>Phase</td><td>How far the output wave is shifted against the input, in degrees.</td></tr>
        <tr><td>Input range</td><td>The analyzer's input setting. It must be wide enough for the loudest signal. The status bar shows it as Attenuation.</td></tr>
        <tr><td>Clip</td><td>The ADC (analog-to-digital converter) runs out of room, so the wave tops go flat.</td></tr>
        <tr><td>Harmonics</td><td>A status-bar box. It adds a fixed stack of distortion tones to every generator tone. It starts ticked.</td></tr>
        <tr><td>dBc</td><td>A level in dB below the fundamental (the tone you play).</td></tr>
      </tbody>
    </table>

    <h2>Pick the model</h2>
    <ol>
      <li>In the status bar, set the analyzer to <strong>Simulator</strong>.</li>
      <li>Open the <strong>DUT</strong> list. Choose <strong>Phono stage (RIAA)</strong> in the group <em>Linear — response, no distortion</em>.</li>
      <li>Leave <strong>Noise</strong> ticked. Leave <strong>Hum</strong> unticked.</li>
    </ol>
    <p>
      The <strong>Harmonics</strong> box shows only on screens that read distortion: FFT analysis,
      the two THD sweeps, IMD vs amplitude, the oscilloscope and the Monitor.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['20 Hz', `${dut.magnitudeDb(20).toFixed(2)} dB (analog: ${analogRiaaDb(20).toFixed(2)})`],
        ['100 Hz', `${dut.magnitudeDb(100).toFixed(2)} dB`],
        ['1 kHz', '0.00 dB by definition'],
        ['10 kHz', `${dut.magnitudeDb(10_000).toFixed(2)} dB (analog: ${analogRiaaDb(10_000).toFixed(2)})`],
        ['20 kHz', `${dut.magnitudeDb(20_000).toFixed(2)} dB (analog: ${analogRiaaDb(20_000).toFixed(2)}). The model is solved to hit this figure at every sample rate.`],
        ['Phase', 'About −20° at 20 Hz, −55° near 100 Hz, −45° at 1 kHz. It rises back through 0° above 10 kHz.'],
        ['Bandwidth rows', 'Meaningless. There is no passband. See below.'],
        ['THD, Harmonics unticked', '0.000 %'],
        ['THD, Harmonics ticked (the default)', 'The generator’s stack, tilted. D2 reads 2.6 dB low at 1 kHz, because the second harmonic is attenuated relative to its fundamental. D3 reads 4.7 dB low.'],
        ['THD, frequency normalized, Harmonics ticked', 'The stack’s own figures come back: nD2 −46 dBc (0.50 %) and nD3 −60 dBc (0.10 %), flat across the band. The tilt cancels once each harmonic is divided by the fundamental at its own frequency.'],
      ]"
    />

    <h2>Measurements</h2>
    <ul>
      <li><button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>: the one this model is for.</li>
      <li><button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>: the same curve. This screen also shows the input ranging work point by point.</li>
      <li><button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>: a low tone comes back large. It is the one model whose left and right channels read different levels at a low tone.</li>
      <li>
        <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>:
        zero with Harmonics unticked. With it ticked, the stack is read through a 6 dB per octave tilt.
        D2 reads about 2.6 dB low and D3 about 4.7 dB low at 1 kHz. They read lower still the further up the slope the fundamental sits.
        Set <strong>THD method</strong> to <strong>Frequency normalized</strong> and the tilt cancels.
        Then nD2 reads the stack’s own −46 dBc and nD3 its −60 dBc, flat from end to end.
        This model is the cleanest demonstration of what that method is for.
      </li>
      <li><button type="button" class="manual-link" @click="showPage('impulse-response')">Impulse response</button>: a spike with a long low-frequency tail. The gated response repeats the curve above the gate's limit.</li>
      <li><button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>: not applicable.</li>
    </ul>

    <h2>Frequency response</h2>
    <p>Run the chirp measurement with these settings.</p>
    <SettingsTable
      :rows="[
        ['Set generator by', 'Input voltage, −20 dBV. Do not use output voltage: with 40 dB of tilt there is no one output level to aim at.'],
        ['Frequency span (Hz)', '24000'],
        ['Chirp start (Hz)', '2'],
        ['Resolution (Hz)', '1.46'],
        ['Right channel is reference', 'On'],
        ['Smoothing', '1/24 octave'],
        ['Averages', '1'],
        ['Display', 'Gain (dB), Top +25, Bottom −25'],
      ]"
    />
    <ManualChart
      :series="frSeries"
      :markers="frMarkers"
      :x-min="4"
      :x-max="24000"
      :y-min="-25"
      :y-max="25"
      :y2-min="-90"
      :y2-max="90"
      :y2-step="45"
      x-label="Hz"
      y-label="Gain (dB)"
      y2-label="Phase (°)"
      :height="280"
      caption="Expected Bode plot: the RIAA playback curve with its three corners marked, the analog curve dashed underneath it (they differ by less than 0.35 dB anywhere at 48 kHz), and the phase with the recovered half-sample of delay removed."
    />
    <p>
      The curve should sit on the dashed analog one. At a 24 kHz span it stays within a third of a
      decibel. At 48 or 96 kHz it stays within a hundredth. The model reads the analog figure at
      20 kHz at every sample rate. A textbook bilinear design does not: it reads −28 dB at 48 kHz.
    </p>
    <p>Four points on this screen need explaining.</p>
    <ul>
      <li>
        <strong>The bandwidth rows describe nothing.</strong> The passband median over
        200 Hz – 2 kHz lands at about −0.3 dB, near 1 kHz. The ±1 dB row then finds a
        band one bin wide, somewhere between 600 and 800 Hz. The −3 dB row reads "&lt; 4.4 Hz – 2.3 kHz".
        The lower corner is clamped, because the response never falls below the reference going down.
        Every figure is a correct search of a curve that has no passband.
      </li>
      <li>
        <strong>Quote a phono stage's accuracy as deviation from RIAA instead.</strong>
        Open the <strong>Display</strong> item of the icon rail. Set <strong>Target curve</strong> to
        <strong>RIAA playback</strong>. At 48 kHz the model reads flat to 0.00 dB up to a few kilohertz.
        It reads −0.23 dB at 10 kHz and <strong>−0.34 dB at 15 kHz</strong>. It is back to
        +0.01 dB at 20 kHz. That is the model's own matched-z departure from the analog curve:
        the 0.35 dB the dashed line shows. It passes a ±0.5 dB tolerance.
      </li>
      <li>
        <strong>The input range follows the peak, not the tone.</strong> The runner starts on its
        widest range. It settles on the one that fits the chirp's loudest return. That is the bottom of the band, +19 dB up. The status bar's Attenuation therefore reads higher than it
        does for a unity DUT at the same drive.
      </li>
      <li>
        <strong>Do not set the generator by output voltage here.</strong> The probe would set the
        drive for the median gain, which is roughly the gain at 1 kHz. The bottom of the band
        would then arrive 9× larger than the level you asked for.
      </li>
    </ul>

    <h2>Stepped sine response</h2>
    <p>Run the stepped measurement with these settings.</p>
    <SettingsTable
      :rows="[
        ['Start / End (Hz)', '20 / 20000'],
        ['Steps per octave', '5'],
        ['Level mode', 'Generator voltage, −20 dBV'],
        ['Right channel is reference', 'On'],
        ['Averages per point', '1'],
        ['Adaptive resolution', 'On'],
      ]"
    />
    <ManualChart
      :series="steppedSeries"
      :x-min="15"
      :x-max="25000"
      :y-min="-25"
      :y-max="25"
      x-label="Hz"
      y-label="Gain (dB)"
      :height="220"
      caption="Expected stepped response: the same curve at 50 points, from +19.3 dB at 20 Hz to −19.6 dB at 20 kHz."
    />
    <p>
      Watch the status bar during the run. The input range steps down as the sweep climbs the
      curve. Each point is predicted from the last one. A stage whose output falls 6 dB per octave
      needs a more sensitive range every few points. This is the screen where you can see the
      ranging happen. The chirp does it once, before the record.
    </p>

    <h2>FFT analysis</h2>
    <p>Run the FFT screen twice. Untick <strong>Harmonics</strong> first, so the chart shows only the two fundamentals.</p>
    <SettingsTable
      :rows="[
        ['Stimulus', 'Sine tones: 1000 Hz at −6 dBV, then a second run with 20 Hz at −20 dBV'],
        ['Left / Right', 'Both'],
        ['Sample rate / FFT size / Window', '192000 / 65536 / Hann'],
        ['Averaging', 'Linear, 8 spectra'],
      ]"
    />
    <ManualChart
      :series="fftSeries"
      :x-min="5"
      :x-max="96000"
      :y-min="-120"
      :y-max="10"
      x-label="Hz"
      y-label="dBV"
      :height="240"
      caption="Expected left-channel tones: 1 kHz at −6 dBV, passed at unity, and a 20 Hz tone sent at −20 dBV coming back at −0.7 dBV. With the Harmonics box ticked each tone would also carry the generator's stack, tilted by the curve's slope at each harmonic's own frequency."
    />
    <p>
      At 1 kHz the left and right <em>levels</em> agree. Unity is unity.
    </p>
    <p>
      Tick <strong>Harmonics</strong> and the harmonics tables disagree. The left channel reads H2
      at −48.6 dBc and H3 at −64.7 dBc. The right reads −46 and −60. Each harmonic is attenuated
      by the curve's slope at its own frequency.
    </p>
    <div class="manual-warning">
      <p>
        <strong>Take care with the 20 Hz tone.</strong> Sent at −20 dBV it comes back at −0.7 dBV.
        Sent at −6 dBV it would come back at +13 dBV. That is 4.5 V rms, past the simulated ADC's
        clip on the range the FFT screen sits on. The readout chips would then report distortion
        that comes entirely from the analyzer. A real phono stage does exactly this to an unwary
        bench at 20 Hz.
      </p>
    </div>
  </div>
</template>
