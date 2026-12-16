<script setup lang="ts">
import LoopbackScene from '../../../wiring/scenes/LoopbackScene.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wiring: loopback</h1>

    <p>
      A loopback connects each output straight back to an input, with no DUT in the path. It measures
      the analyzer itself. That means its own distortion, noise floor, frequency response and
      channel-to-channel crosstalk. Every one of those is the floor under whatever you measure next. So a loopback is the right first move of a session. It is also the right check whenever a
      number looks wrong.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. It is the gear you are measuring.</td></tr>
        <tr>
          <td>Floor</td>
          <td>The smallest signal the analyzer can measure. Noise and distortion set it.</td>
        </tr>
        <tr>
          <td>THD, THD+N, SNR</td>
          <td>
            THD is total harmonic distortion. THD+N adds the noise. SNR is the signal-to-noise ratio.
          </td>
        </tr>
        <tr>
          <td>Crosstalk</td>
          <td>Signal that leaks from one channel into the other.</td>
        </tr>
        <tr>
          <td>Shorting plug</td>
          <td>A BNC terminator that ties a connector's centre pin to its shell.</td>
        </tr>
      </tbody>
    </table>

    <h2>Connect it</h2>
    <ol>
      <li>Connect <strong>OUT L+</strong> to <strong>IN L+</strong> with one BNC cable.</li>
      <li>Connect <strong>OUT R+</strong> to <strong>IN R+</strong> with a second BNC cable.</li>
      <li>
        Fit a shorting plug to <strong>IN L−</strong> and to <strong>IN R−</strong>. Leave the two
        outputs' − connectors empty.
      </li>
    </ol>

    <LoopbackScene />

    <div class="manual-warning">
      <p>
        <strong>Both − inputs keep their plugs. Never fit a plug to an output.</strong>
      </p>
    </div>

    <h2>What it is good for</h2>
    <ul>
      <li>
        <strong>The analyzer's own figures.</strong> On this bench the setup was 1 kHz at −20 dBV, 48 kHz,
        32k Hann and 8 averages. The input range was 0 and the output range −12. It gave THD −118.6 dB left and
        −113.9 dB right, THD+N 0.0015 %, SNR 96.4 dB and noise −159 dBV/√Hz. Yours will differ a
        little. The two channels will differ from each other. That is normal.
      </li>
      <li>
        <strong>Proving a fault is not the DUT.</strong> A floor that stays high in loopback is the
        analyzer, the cables, the plugs or the room.
      </li>
      <li>
        <strong>The impulse screen's loopback calibration.</strong> Capture one here with the DUT out
        of the path. The analyzer's own converters and anti-alias filter then divide out of every later
        impulse measurement. See
        <button type="button" class="manual-link" @click="showPage('impulse-response')">
          Impulse response
        </button>.
      </li>
      <li>
        <strong>A crosstalk floor.</strong> Run a
        <button type="button" class="manual-link" @click="showPage('crosstalk')">crosstalk</button>
        sweep on this wiring. You then measure the analyzer's own channel separation. It is about
        −100 dB at 20 kHz here. No amplifier measurement can show better than that.
      </li>
    </ul>

    <h2>Levels</h2>
    <p>
      There is no DUT gain, so you choose the generator level and the input range. Leave headroom:
    </p>
    <ul>
      <li>Set the input range one step above the level you drive.</li>
      <li>The output range follows the amplitude automatically.</li>
      <li>Driving −20 dBV into a 0 dBV range is a sensible default.</li>
      <li>
        Stay below the 24 dBV input range. That keeps the analyzer on the quiet side of its internal
        attenuator.
      </li>
    </ul>

    <h2>Both − inputs keep their plugs</h2>
    <div class="manual-warning">
      <p>
        <strong>
          Do not run a second cable from OUT L− to IN L− to make a balanced loop.
        </strong>
      </p>
    </div>
    <p>
      Every measurement in this app is single-ended (it uses only the + connector). A loopback measured
      differentially is not the floor under anything you will do next. It is also the wrong floor in the
      flattering direction. A balanced pair rejects common-mode pickup (interference that arrives on both legs together). A single-ended measurement has to live with it.
    </p>

    <h2>If the loopback looks wrong</h2>
    <ul>
      <li>
        <strong>A high, flat, white floor that does not move when you switch the generator off</strong>
        is on the input side. It is almost always a missing or worn shorting plug. See
        <button type="button" class="manual-link" @click="showPage('wiring-basics')">
          Connections and cables
        </button>.
      </li>
      <li>
        <strong>Mains harmonics</strong> are environmental. Look for a transformer nearby, a switching
        supply, LED lighting or the computer's own supply. A laptop on battery is the quickest test.
      </li>
      <li>
        <strong>One channel much worse than the other</strong> is usually a bad plug on that channel's −
        input. It is rarely the analyzer.
      </li>
    </ul>
  </div>
</template>
