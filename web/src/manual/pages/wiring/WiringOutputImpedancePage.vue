<script setup lang="ts">
import OutputImpedanceScene from '../../../wiring/scenes/OutputImpedanceScene.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wiring: output impedance</h1>

    <p>
      Output impedance is how much an amplifier's output resists current. The app finds it in two
      steps. It measures the amplifier's gain into two different loads. Then it solves for the
      source resistance that explains the difference.
    </p>
    <p>
      The wiring is the
      <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
        power amplifier
      </button>
      arrangement with one addition. You swap the load part way through. The run stops and waits for
      you.
    </p>

    <div class="manual-warning">
      <p>
        <strong>
          This test drives the amplifier into two load resistors. Make sure each load resistor can
          take the power. Keep the level inside what the amplifier delivers into the smaller load.
        </strong>
      </p>
    </div>

    <OutputImpedanceScene />

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Load</td><td>A resistor on the amplifier output. It stands in for a loudspeaker.</td></tr>
        <tr>
          <td>Kelvin connection</td>
          <td>
            A way to tap the voltage straight at the terminals. Current in the wiring then cannot
            add error.
          </td>
        </tr>
        <tr>
          <td>Non-inductive</td>
          <td>A resistor built so it adds almost no inductance (a coil-like effect).</td>
        </tr>
        <tr>
          <td>Reactance</td>
          <td>The part of an impedance that comes from coils and capacitors rather than resistance.</td>
        </tr>
        <tr><td>Magnitude</td><td>The size of a signal, without its phase (its timing).</td></tr>
      </tbody>
    </table>

    <h2>The cabling</h2>
    <ol>
      <li>
        <strong>Connect OUT L+ to the amplifier's input.</strong> Connect the amplifier's
        <strong>+</strong> terminal to <strong>IN L+</strong>. Put the same cable's shell on the
        amplifier's <strong>−</strong> terminal. This is one coaxial cable, as on every other
        measurement.
      </li>
      <li>
        <strong>Take the measuring cable from the terminals themselves.</strong> Fit the load on
        top of it. This is a Kelvin connection. Here it is not an extra refinement. The whole
        answer is the difference between two gains a few hundredths of a decibel apart. Any
        resistance between the tap and the terminal adds straight onto the result. That includes
        the shell's end of it. Clamp the connector's ground at the terminal, not somewhere along
        the load's lead.
      </li>
      <li>
        <strong>Use non-inductive load resistors, within a few tens of centimetres.</strong> One
        microhenry reads as 0.13 Ω at 20 kHz. On a decent amplifier that is more than the whole
        answer. Enter their <em>measured</em> values in <strong>Load 1</strong> and
        <strong>Load 2</strong>.
      </li>
      <li>
        <strong>Loop OUT R+ to IN R+</strong> for the complex method. Tick
        <strong>Right channel is reference</strong>. Then the app measures each gain with its phase.
        The result separates into a resistance and a reactance.
      </li>
      <li>
        <strong>Fit shorting plugs on IN L− and IN R−.</strong> The app reads both inputs
        single-ended. Only their + connectors carry a cable.
      </li>
    </ol>

    <h2>Two loads, not an open circuit</h2>
    <p>
      The QuantAsylum tutorial measures the second pass with the output <em>open</em>. That gives
      the cleanest arithmetic. This app does not do that by default.
    </p>
    <div class="manual-warning">
      <p>
        <strong>
          Do not take the second pass open on a valve (tube) amplifier. An output transformer driven
          into an open secondary can arc over. That can destroy it.
        </strong>
      </p>
    </div>
    <p>
      The app therefore defaults to <strong>8 Ω then 4 Ω</strong>. An open second load is an explicit
      checkbox. You must tick it yourself. Its label is <strong>Second pass open (no load) — not
      for tube amplifiers</strong>.
    </p>
    <p>
      The two loads must differ. Equal loads make the denominator zero, so the app refuses them.
    </p>
    <div class="manual-warning">
      <p>
        <strong>
          The power target is defined into Load 1. At the same generator level, a lighter Load 2
          draws more current. 1 W into 8 Ω becomes about 2 W into 4 Ω. Keep the level inside what
          the amplifier will deliver into the smaller load.
        </strong>
      </p>
    </div>

    <h2>The pause</h2>
    <p>
      The run measures every point into Load 1. Then it goes silent and waits, with a banner on
      screen.
    </p>
    <ol>
      <li><strong>Swap the load.</strong> Leave the amplifier on. Leave everything else exactly as it is.</li>
      <li><strong>Press Continue.</strong></li>
    </ol>
    <p>
      The second pass reuses the input range and the drive level from the first. This is deliberate.
      A range step between the passes would put about 0.1 dB of gain error into the measurement. The
      whole signal is only 0.03 dB. The error would read as three times the real answer.
    </p>
    <div class="manual-warning">
      <p>
        <strong>
          During the pause, do not change anything else. Do not switch the amplifier off and on. A
          warm amplifier and a cold one have different output impedances.
        </strong>
      </p>
    </div>

    <h2>Why the reference loop matters here</h2>
    <p>
      Without the loop, the measurement has only magnitudes. A reactive output impedance hides in
      those. An output coil of j0.19 Ω into 8 Ω moves the level by 0.03 dB. It reads as 0.03 Ω, a
      sixth of what it is.
    </p>
    <p>
      With the right channel as reference, each gain carries its phase. The ratio is complex, and the
      coil comes back.
    </p>
    <ul>
      <li>
        <strong>Valve amplifier:</strong> the output impedance is an ohm or more and mostly
        resistive at low frequencies. There the magnitude-only method is usually good enough.
        <strong>At the top of the band the output transformer's inductance matters, and the
        magnitude-only method can read far too high.</strong> Use the reference loop for the
        whole band.
      </li>
      <li>
        <strong>Solid-state amplifier at the top of the band:</strong> the magnitude-only method is
        not good enough. Use the reference loop.
      </li>
    </ul>

    <p>
      The
      <button type="button" class="manual-link" @click="showPage('output-impedance')">
        Output impedance and damping factor
      </button>
      page explains the two passes. It also shows how to read the result.
    </p>
  </div>
</template>
