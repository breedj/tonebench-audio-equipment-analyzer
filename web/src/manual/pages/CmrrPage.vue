<script setup lang="ts">
import SettingsTable from '../components/SettingsTable.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Common-mode rejection (CMRR)</h1>

    <p>
      How well a balanced input ignores what arrives on both of its legs at once. A balanced line
      carries the signal as the difference between hot and cold; hum and interference picked up on
      the way arrive on both alike, and an input that rejects them perfectly passes only the
      difference. CMRR is how much less it passes of what is common than of what is different,
      in decibels, against frequency. Larger is better.
    </p>
    <p>
      The method is IEC 60268-3's, and it needs one re-cabling. One run has two stepped sines with a
      pause between them: the first with the DUT wired as it is used, the second with its hot and
      cold tied together and driven alike. CMRR is the first pass's gain less the second's.
    </p>

    <h2>How it measures</h2>
    <ul>
      <li>
        <strong>The differential pass</strong> is the stepped sine of the
        <button type="button" class="manual-link" @click="showPage('stepped-response')">frequency response (stepped sine)</button>
        at the differential level: a tone per point, the DUT's output read on the input of the same
        side, the gain being that level less the generator's.
      </li>
      <li>
        <strong>The pause.</strong> The generator is off and the banner above the chart says what to
        do: tie the DUT's hot and cold inputs together and drive both from OUT+, leaving the shield and
        ground as they were. <strong>Continue</strong> takes Run sweep's place in the measurement bar.
      </li>
      <li>
        <strong>The common-mode pass</strong> sweeps the same frequencies again at the common-mode
        level, usually louder: a good input rejects 80 dB and more, and the louder the tied pair is
        driven, the further what leaks through sits above the analyzer's floor. It probes its own
        input range, the two passes' gains being 40 to 100 dB apart.
      </li>
      <li>
        <strong>With a balanced output</strong> the tied pair is driven from OUT+ alone, which plays
        6.02 dB below the level asked for — each leg plays half. The run reads that at its start and
        divides by what the pair was really driven at, so a balanced bench reads the same CMRR as an
        unbalanced one. The settings say what the drive was.
      </li>
      <li>
        <strong>A point at the floor is a bound, not a reading.</strong> Where what leaked through sat
        within 10 dB of the analyzer's own floor, the true rejection is at least what is shown: the
        chart rings that point, the tables print it as <strong>≥ 92.1 dB</strong>, and it is left out
        of Worst, which would otherwise quote the analyzer as the DUT's weakest point.
      </li>
      <li>
        <strong>A forgotten re-cabling</strong> reads a CMRR near 0 dB — the second pass measured the
        same thing as the first. A channel whose median CMRR is below 6 dB is named on the warning
        line.
      </li>
    </ul>

    <h2>Settings</h2>
    <SettingsTable
      :rows="[
        ['Start, End (Hz)', 'The span of both passes. Default 20 Hz – 20 kHz. Anything above 95 % of Nyquist is dropped.'],
        ['Steps per octave', 'Points per octave, the same in both passes. Default 3.'],
        ['Averages per point', 'Records averaged at each point. Default 1.'],
        ['Differential level', 'The generator level of the first pass, in dBV, V or mV: the DUT driven as it is used. Default −20 dBV.'],
        ['Common-mode level', 'The generator level of the second pass. Default 0 dBV; louder lifts the residue further above the floor.'],
        ['Left, Right', 'Which of the DUT’s inputs are measured, from the same captures. Default Left.'],
      ]"
    />

    <h2>The figures</h2>
    <SettingsTable
      :headings="['Reading', 'What it is']"
      :rows="[
        ['At 50 Hz (or 60 Hz)', 'The rejection at the mains frequency set in Configuration: the hum a balanced line is there to cancel. The nearest point within a third of an octave.'],
        ['At 1 kHz', 'The figure a datasheet usually quotes.'],
        ['At 10 kHz', 'Where an input’s imbalance in capacitance shows: CMRR falls with frequency on most real inputs.'],
        ['Worst', 'The lowest rejection over the sweep that is a measurement rather than a bound, and where.'],
        ['Bounded points', 'How many points sat at the floor.'],
      ]"
    />

    <h2>Reading the chart</h2>
    <p>
      <strong>CMRR</strong> on the card's toolbar draws the rejection per input; <strong>Gains</strong>
      draws the two gains it is the difference of, the common-mode gain dashed — the view to read when
      a figure looks wrong, since a bad differential pass and a bad common-mode pass look alike as a
      CMRR. The chips quote the first drawn input; the <strong>Measurements</strong> tab both. Stored
      runs from History are drawn in their own dash.
    </p>

    <h2>Wiring</h2>
    <p>
      Both cablings are drawn on
      <button type="button" class="manual-link" @click="showPage('wiring-cmrr')">Wiring: CMRR</button>.
      To measure the analyzer's own input CMRR, run it with no DUT: OUT+ to IN+ and OUT− to IN− for the
      first pass, both inputs from OUT+ for the second.
    </p>

    <div class="manual-note">
      <p>
        <strong>Without hardware</strong>, run the differential pass on <strong>Straight wire</strong>,
        and at the pause pick
        <button type="button" class="manual-link" @click="showPage('sim-common-mode')">Balanced input, common mode</button>
        in the status bar's DUT list — the simulator cannot see a cable, so the re-cabling is a model
        switch, as Load is for output impedance. Then Continue: the CMRR reads 70 dB, 65 dB at 1.5 kHz
        and 35 dB at 20 kHz.
      </p>
    </div>
  </div>
</template>
