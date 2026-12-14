<script setup lang="ts">
import SettingsTable from '../components/SettingsTable.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Input-referred noise</h1>

    <p>
      How noisy a stage is <em>at its input</em>: its output noise divided by its own gain, frequency by
      frequency. A phono stage is the case it was built for. Its gain rises about 20 dB towards 20 Hz and
      falls about 20 dB towards 20 kHz, so the noise at its output says little about the stage until it is
      divided by that curve — and the FFT screen's <strong>DUT gain</strong> box is one flat figure, which
      cannot do that division.
    </p>
    <p>
      One run has two passes with a pause between them. First a stepped sine measures the gain on each
      input. Then the generator goes silent and the run waits while you unplug it from the DUT and short
      the DUT's input. Continue
      captures one long averaged record of the output noise, and the run divides it by the gain it has
      just measured.
    </p>

    <h2>How it measures</h2>
    <ul>
      <li>
        <strong>The gain pass</strong> is the stepped sine of the
        <button type="button" class="manual-link" @click="showPage('stepped-response')">frequency response (stepped sine)</button>
        at the generator level you set: a tone per point, its level read on each input, the gain being
        that level less the generator's. Drive the stage at its rated input — 5 mV for a moving-magnet
        stage, 0.5 mV for a moving-coil one — so it is measured where it will be used. The level matters
        most at the bottom of the sweep: the RIAA curve has 19.3 dB more gain at 20 Hz than at 1 kHz, so a
        level that is comfortable at 1 kHz can overload the stage at 20 Hz, and a clipped gain is the
        figure the noise is divided by. For a DUT that is not a phono stage, set its own rated input
        instead — −20 dBV for a typical line-level input. Only this pass uses the level: the noise pass
        runs with the generator off. A point whose tone
        does not come back is left out of the curve, and three of them in a row end the run, which is
        what an unplugged DUT looks like.
      </li>
      <li>
        <strong>The pause.</strong> The generator is off, and the banner above the chart says what to do:
        unplug the generator's cable from the DUT's input and short that input at the DUT, or fit the plug
        that presents its source impedance (a resistor of the cartridge's value in a plug, the usual way
        a phono stage is specified). Leave the DUT's output on the analyzer. <strong>Switching the
        generator off is not enough</strong>: its idle output still carries noise — on a QA403 about
        −156.5 dBV/√Hz, a few decibels above the analyzer's own input floor — and the DUT would amplify
        it with its own. <strong>Continue</strong> takes Run's place in the measurement bar.
      </li>
      <li>
        <strong>The noise pass</strong> chooses its input range from the noise itself, hum included, and
        holds it for the whole capture, the noise floor moving with the range. It is one record of the
        length you set, averaged as many times as you set at half-record hops.
      </li>
      <li>
        <strong>The division</strong> is done on columns 1/12 octave wide. Each column's density is the
        <em>power</em> mean of the bins in it, never a mean of decibels, which would read a noise floor
        low. The gain is read at each column's centre, straight in decibels between the measured points
        on a log-frequency axis, and nowhere outside them. The integrated figures divide every bin by the
        gain at its own frequency before they add it up.
      </li>
      <li>
        <strong>The analyzer's floor</strong>, if asked for, is a second pause after the noise: short the
        analyzer's own inputs, Continue, and it captures its floor at the range the noise was read on. A
        column within 6 dB of that floor is the analyzer as much as the DUT; the Measurements tab counts
        them, and the floor is drawn dotted on the chart.
      </li>
    </ul>

    <h2>Settings</h2>
    <h3>Gain</h3>
    <SettingsTable
      :rows="[
        ['Start, End (Hz)', 'The span of the gain pass. Default 20 Hz – 20 kHz. Anything above 95 % of Nyquist is dropped.'],
        ['Steps per octave', 'Points per octave; the gain is interpolated between them. Default 3.'],
        ['Averages per point', 'Records averaged at each point. Default 1.'],
        ['Level and Unit', 'The generator level for the gain pass, in dBV, V or mV. Default −46 dBV, which is 5 mV: a moving-magnet cartridge’s nominal output. Use −66 dBV (0.5 mV) for a moving-coil stage and the DUT’s own rated input for anything else.'],
        ['Left, Right', 'Which inputs are measured. The left output drives the left input and the right the right.'],
      ]"
    />
    <h3>Noise</h3>
    <SettingsTable
      :rows="[
        ['Record (points)', 'The noise record. Longer is a finer bin, so a hum line takes less of the band with it. Default 65536.'],
        ['Averages', 'Records averaged, at half-record hops. The scatter of the density falls as their square root. Default 32.'],
        ['Band from, Band to (Hz)', 'What the integrated figures cover. It has to lie inside the gain pass, the division needing a gain at every frequency it adds up. Default 20 Hz – 20 kHz.'],
        ['Nominal input (mV)', 'The level the S/N is quoted against. Default 5 mV.'],
        ['Exclude mains hum', 'Leaves the mains frequency and its harmonics out of the curve and the integrals, putting back the noise under each line from its own column — so EIN and S/N describe the DUT’s random noise, not its hum. Off, the curve shows every line; the 1 kHz density leaves the line out either way.'],
        ['Measure the analyzer floor too', 'Adds the second pause described above.'],
      ]"
    />

    <h2>The figures</h2>
    <SettingsTable
      :headings="['Reading', 'What it is']"
      :rows="[
        ['Gain at 1 kHz', 'The stage’s gain at 1 kHz, between the stepped points.'],
        ['Input noise', 'The output noise over the band, divided by the gain bin by bin. In µV, dBV and dBu.'],
        ['Input noise (A)', 'The same, A-weighted.'],
        ['Density at 1 kHz', 'The input-referred density in the column holding 1 kHz, in nV/√Hz, always with the mains line left out: 1000 Hz is the 20th harmonic of 50 Hz (and the column holds 1020 Hz on a 60 Hz bench), so on a DUT with hum the column would otherwise read the hum line rather than the noise.'],
        ['Noise resistance', 'The resistor whose own thermal noise at 290 K is that density. A 1 kΩ resistor is 4.0 nV/√Hz; a stage quieter than its cartridge’s resistance is quieter than it needs to be.'],
        ['Output noise', 'The noise at the output over the band, as measured, flat and A-weighted.'],
        ['Through 1 kHz gain', 'The output noise divided by the 1 kHz gain alone. This is how a phono stage’s noise is usually quoted: the RIAA curve is left in, acting as a weighting of its own.'],
        ['S/N re nominal', 'The nominal input over the noise through the 1 kHz gain, flat and A-weighted. The A-weighted one is the figure a datasheet prints.'],
        ['Columns near floor', 'How many columns lie within 6 dB of the analyzer’s floor, when it was captured.'],
      ]"
    />
    <p>
      <strong>Input noise and “through 1 kHz gain” differ, and on a phono stage they differ a lot.</strong>
      Dividing bin by bin removes the RIAA curve, so the low-frequency noise the stage amplifies 20 dB is
      counted at its true input level, and the high-frequency noise it cuts 20 dB is counted at its own
      level too — which is usually higher. Dividing by the 1 kHz gain alone keeps the curve, and is the
      comparable figure across datasheets. Both are honest; quote the one the comparison uses.
    </p>

    <h2>Reading the chart</h2>
    <p>
      The density is drawn per input on the left axis: <strong>Input</strong> or <strong>Output</strong>
      on the card's toolbar, in <strong>nV/√Hz</strong> on a log axis (the datasheet's unit) or in
      <strong>dBV/√Hz</strong>. The gain is dashed on the right axis, with a marker at every measured
      point, and the analyzer's floor is dotted when it was captured. The <strong>Range</strong> item's
      window is held in dBV/√Hz whatever the unit, so switching units keeps the window. Stored runs from
      History are drawn in their own dash.
    </p>

    <h2>Wiring</h2>
    <p>
      The gain pass is wired as any line-level DUT, one channel per output and input — see
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">Wiring: a line-level DUT</button>.
      A phono stage's input is a few millivolts: keep the generator level at the nominal input, not at
      the analyzer's usual −20 dBV, or the stage clips and the gain curve is wrong. At the pause, short
      the stage's input <em>at the stage</em> — a shorting plug, or the source-impedance plug — and leave
      the analyzer's output cable unplugged from it, so the generator's own noise is not in the capture.
    </p>

    <div class="manual-note">
      <p>
        <strong>Without hardware</strong>, pick
        <button type="button" class="manual-link" @click="showPage('sim-phono-riaa')">Phono stage (RIAA)</button>
        in the simulator's DUT list and switch <strong>Noise</strong> on. The simulator adds its noise
        after the DUT on both inputs, so the output densities of the two inputs are identical and the
        input-referred left curve is the right curve with the RIAA curve taken off it: +19.3 dB at 20 Hz,
        −17.2 dB at 15 kHz. The simulator cannot be shorted, so press Continue straight away.
      </p>
    </div>
  </div>
</template>
