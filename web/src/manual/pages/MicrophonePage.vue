<script setup lang="ts">
import MicrophoneScene from '../../wiring/scenes/MicrophoneScene.vue'
import ManualShot from '../components/ManualShot.vue'
import { useManual } from '../useManual'

/**
 * Measurement microphones: the calibration file, the sensitivity, what is corrected and what is not,
 * and dB SPL. The figures in the examples were measured on the simulator with the example file the
 * repository's bench-files/make_mic_cal.py writes (a fictional 12.6 mV/Pa capsule).
 */
const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Measurement microphones</h1>

    <p>
      A measurement microphone is not flat. Most are within a couple of decibels across the audio band,
      and many are several decibels off at the ends. Measure a loudspeaker through one without a
      correction, and the curve on screen is the loudspeaker <em>and</em> the microphone. The maker
      measures each microphone and ships a <strong>calibration file</strong> with it: its own response,
      frequency by frequency. Tonebench keeps a library of your microphones, and takes the one on each
      input out of every measurement.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Calibration file</td><td>The microphone's own response, as its maker measured it. Usually a <code>.cal</code> or <code>.txt</code> file.</td></tr>
        <tr><td>Correction</td><td>The calibration file turned upside down: what Tonebench adds to a reading so the microphone's own response cancels.</td></tr>
        <tr><td>Sensitivity</td><td>How many millivolts the microphone gives for one pascal of sound pressure, in mV/Pa.</td></tr>
        <tr><td>dB SPL</td><td>Sound pressure level, in decibels above 20 µPa, the quietest sound a young ear can hear.</td></tr>
      </tbody>
    </table>

    <h2>Switch it on</h2>
    <ol>
      <li>
        Open <strong>Configuration ▸ Acquisition</strong> and tick <strong>Microphone correction</strong>.
        Until you do, nothing about microphones appears anywhere, and no measurement is corrected.
      </li>
      <li>
        A <strong>Mic</strong> chip appears on the
        <button type="button" class="manual-link" @click="showPage('settings')">status bar</button>,
        beside Ext. gain. Click it, then <strong>Manage microphones…</strong>.
      </li>
      <li>
        In the library, press <strong>Choose file…</strong>, pick the calibration file, give the
        microphone a name and press <strong>Import</strong>. The curve is drawn small beside its name, so
        a file read wrongly is obvious at once.
      </li>
      <li>
        Type its <strong>sensitivity</strong> with <strong>Edit</strong>, in mV/Pa or as dBV at 1 Pa
        (either box fills the other). Many files carry it in their header, and then it is already there.
      </li>
      <li>Back on the Mic chip, pick the microphone for the input it is plugged into.</li>
    </ol>
    <p>
      The chip shows what is on each input. It is <strong>grey</strong> with no microphone,
      <strong>cyan</strong> with a microphone on both inputs, and <strong>amber</strong> with a
      microphone on one input only (see <a href="#one-input">one microphone, two inputs</a> below).
    </p>
    <ManualShot
      shot="ui-microphone-chip"
      :width="1600"
      :height="423"
      alt="The status bar with the amber Mic chip reading L Example mic, R none, and its popover open above it: a Left input dropdown set to Example mic with its sensitivity of 12.6 mV/Pa under it, a Right input dropdown set to None, and Manage microphones at the foot."
      caption="The Mic chip and its popover: a microphone on the left input, the right left for the electrical reference."
    />
    <ManualShot
      shot="ui-microphone-dialog"
      :width="1030"
      :height="534"
      alt="The Microphones dialog: an Import a calibration file card with a Choose file button, and two microphones, each with a small drawing of its curve, its frequency range and gain span, its sensitivity and serial number, and Edit and Delete buttons."
      caption="The microphone library. Each curve is the microphone's own response; Tonebench applies its mirror image."
    />

    <h2>The calibration file</h2>
    <p>
      Tonebench reads the format Room EQ Wizard (REW) defines, which is what makers ship. Each line is a
      frequency in hertz, the microphone's gain at that frequency in decibels, and optionally a phase
      in degrees, separated by spaces, tabs or commas. Only lines that begin with a number are read;
      everything else is header. Frequencies must rise from line to line, and there must be at least
      two lines.
    </p>
    <pre><code>"Example measurement microphone  SERNO: EX-000123"
Sensitivity 12.6 mV/Pa
10.00     -6.257
20.00     -1.522
1000.0     0.000
9122.8     3.466
20480     -0.261</code></pre>
    <p>
      <strong>The gain column is the microphone's response, not the correction.</strong> A microphone
      that reads 3.5 dB high at 9 kHz has +3.5 there, and Tonebench reads 3.5 dB <em>less</em> at
      9 kHz. Between two lines the gain is drawn straight on a log frequency axis; below the first line
      and above the last it is held at that line's value. The phase column, where there is one, is
      applied too, so a corrected impulse response is corrected in time as well as in level.
    </p>
    <p>
      A serial number in the header (<code>SERNO</code>, <code>S/N</code>, <code>Serial</code>) and a
      sensitivity written in mV/Pa are picked up on import. REW's own
      <code>Sensitivity -36.0 dBFS</code> line is shown as a hint only: it depends on the interface gain
      it was taken at, so it means nothing on another bench. mV/Pa belongs to the microphone itself.
    </p>

    <h2>What is corrected, and what is not</h2>
    <p>
      The correction is applied where every frequency-domain reading is made, so it reaches every
      measurement: the FFT screen and its readings, every sweep, the frequency, impulse and impedance
      responses, and everything read from them. A few readings come from the waveform itself, and a
      frequency-by-frequency correction cannot reach them:
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Not corrected</th><th>Why</th></tr>
      </thead>
      <tbody>
        <tr><td>Peak and total RMS on the FFT screen</td><td>Read from the samples before any spectrum is taken.</td></tr>
        <tr><td>The oscilloscope and its readings</td><td>A waveform, drawn as it arrived.</td></tr>
        <tr><td>The THD residual</td><td>A fit to the waveform.</td></tr>
        <tr><td>Stream recordings</td><td>Recorded as digitized; the recording's notes name the microphone.</td></tr>
        <tr><td>Wow &amp; flutter</td><td>Reads a frequency, which a level correction does not change.</td></tr>
        <tr><td>Pass-through</td><td>A microphone's correction is never played back out.</td></tr>
      </tbody>
    </table>
    <p>
      Every saved result records the microphone on each input and its sensitivity, so you can always
      tell how it was measured. Changing a microphone later never changes a saved result: the stored
      curve is already corrected.
    </p>

    <h2>dB SPL</h2>
    <p>
      With a sensitivity, a level in volts becomes a sound pressure. A microphone of
      <em>S</em> mV/Pa gives <em>S</em>/1000 volts for one pascal, and one pascal is
      <strong>93.98 dB SPL</strong> (not the 94 a calibrator is sold at; Tonebench reads hundredths). So
    </p>
    <p class="text-center"><em>SPL</em> = <em>L</em><sub>dBV</sub> + 93.98 − 20·log<sub>10</sub>(<em>S</em> / 1000)</p>
    <p>
      For example, 10 mV (−40 dBV) from a 10 mV/Pa microphone is 93.98 dB SPL. A level 0.01 dBV from
      the example microphone above, at 12.6 mV/Pa, reads 131.98 dB SPL.
    </p>
    <ul>
      <li>
        <strong>On the FFT screen</strong>, pick <strong>dB SPL</strong> under Units (in the Level panel or
        in Set axis). It is offered while microphone correction is on.
      </li>
      <li>
        <strong>On the frequency-response screens</strong>, pick it under
        <strong>Display ▸ Level unit</strong>, which appears on the <strong>FR (dBV)</strong> view. It is
        not offered on the Gain view: a gain is one input divided by the other, a ratio, and a ratio has
        no sound pressure. So for an acoustic measurement in dB SPL, read the microphone's own input on
        the FR view, not the Gain.
      </li>
    </ul>
    <p>
      Each input is converted with its own microphone. An input with no sensitivity is not drawn in
      dB SPL, and the chart's legend says so. The readings beside the chart (the tiles and the
      Measurements tab) stay in dBV, as they do under the density units. Switching the unit moves the
      level window with it, so the curve stays in view. A saved result is converted with the
      sensitivity it recorded, so a microphone re-calibrated later does not move an old result.
    </p>

    <h2 id="one-input">One microphone, two inputs</h2>
    <p>
      The usual acoustic bench has the microphone on the <strong>left</strong> input and the generator's
      own output on the <strong>right</strong>, as an electrical reference. On the frequency and impulse
      response screens that is exactly right.
    </p>
    <MicrophoneScene />
    <p>
      Three measurements compare the two inputs directly, and there a microphone on one input and not the
      other (or two different microphones) goes straight into the answer:
    </p>
    <ul>
      <li><strong>Impedance</strong> divides one input by the other.</li>
      <li><strong>Crosstalk</strong> subtracts one input's level from the other's.</li>
      <li><strong>Potentiometer tracking</strong> with no reference reads left minus right.</li>
    </ul>
    <p>
      Tonebench does not refuse them. It says so on the run's warning line, which is on screen and is
      saved with the result, in its CSV and in its report. The cure is to switch microphone correction
      off for these measurements. Output impedance and CMRR are not affected: each compares two runs on
      the same input, where the correction cancels.
    </p>
    <div class="manual-note">
      <strong>Impedance calibration.</strong> An impedance fixture has no microphone in it. A
      calibration standard (open, short or load) captured with microphone correction on is stored with
      the correction in it, and every impedance measured against that standard inherits it. The capture
      warns you; switch correction off and capture the standard again.
    </div>
  </div>
</template>
