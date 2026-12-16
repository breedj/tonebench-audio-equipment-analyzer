<script setup lang="ts">
import CrosstalkScene from '../../../wiring/scenes/CrosstalkScene.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wiring: crosstalk</h1>

    <p>
      Crosstalk is the signal that leaks from one channel into the other. This page shows how to
      cable it.
    </p>
    <p>
      You drive one channel. This channel is the <em>aggressor</em>. You feed nothing to the other
      channel, and you measure what leaks into it. This channel is the <em>victim</em>.
    </p>
    <p>
      Both channels of the analyzer are in use at the same time. Both amplifier outputs have a
      load. The victim's input is shorted. An open input picks up the aggressor through the air.
      That reads as crosstalk the amplifier does not have.
    </p>

    <CrosstalkScene />

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Aggressor</td><td>The channel you drive with the generator.</td></tr>
        <tr><td>Victim</td><td>The channel you leave undriven. You measure the leak into it.</td></tr>
        <tr><td>Shorting plug</td><td>A BNC plug with the centre pin joined to the shell. It makes a short circuit.</td></tr>
        <tr>
          <td>Noise floor</td>
          <td>The faint hiss every circuit makes, the analyzer included. It limits the lowest crosstalk you can see.</td>
        </tr>
      </tbody>
    </table>

    <h2>The cabling</h2>
    <ol>
      <li>
        <strong>Connect OUT L+ to the amplifier's left input</strong> for a left-to-right
        measurement. Only the driven generator channel plays. The other output stays silent.
      </li>
      <li>
        <strong>Short the victim's input.</strong> Put a shorting plug at the amplifier's right
        input, not at the analyzer. The amplifier's input must see a low source impedance (a low
        resistance feeding it). Every published crosstalk figure assumes this.
      </li>
      <li>
        <strong>Connect both amplifier outputs to the matching analyzer inputs.</strong> Connect the
        left output to IN L+. Connect the right output to IN R+. The analyzer reads both from one
        capture. The result is the difference between them.
      </li>
      <li>
        <strong>Fit a load on both amplifier outputs</strong>, not only the driven one. An unloaded
        output behaves differently.
      </li>
      <li><strong>Fit shorting plugs on IN L− and IN R−.</strong></li>
    </ol>

    <div class="manual-warning">
      <p>
        <strong>
          Always load both outputs. On a valve (tube) amplifier, an unloaded output is a hazard. The
          output transformer needs a load to work safely.
        </strong>
      </p>
    </div>

    <h2>This app does not cross the return cables</h2>
    <p>
      <strong>The measurement pairs each generator output with the input of the same name.</strong>
      <em>Left → right</em> drives OUT L. It reads IN L as the aggressor and IN R as the victim.
      Connect the amplifier's left output to the analyzer's left input, and right to right. Run
      them straight through, exactly as drawn.
    </p>
    <p>
      This is worth stating because the QuantAsylum tutorial crosses them. Its automated test wants
      the amplifier's left output on the analyzer's <em>right</em> input.
    </p>
    <div class="manual-warning">
      <p>
        <strong>
          Do not follow the tutorial's crossed cabling here. You will get a plausible-looking curve
          of the wrong thing.
        </strong>
      </p>
    </div>

    <h3>To measure the other direction</h3>
    <ol>
      <li><strong>Move the drive cable to OUT R+.</strong></li>
      <li><strong>Move the shorting plug to the amplifier's left input.</strong></li>
      <li>Leave the two return cables where they are.</li>
      <li>
        Select <em>Right → left</em>. Or pick <strong>Both</strong>. <strong>Both</strong> runs the
        two passes back to back, once the cabling is right for each.
      </li>
    </ol>
    <div class="manual-warning">
      <p>
        <strong>
          Move the BNC cable, not only the direction setting. With one BNC-to-RCA cable you may be tempted to move that cable to the other amplifier input.
          Do not leave the BNC on OUT L.
          Then <em>Right → left</em> drives an output with nothing on it. And
          <em>Left → right</em> calls the victim the aggressor and reports <em>positive</em>
          crosstalk.
        </strong>
      </p>
    </div>
    <p>
      You can check which analyzer input is on what before you drive anything. Turn the generator
      off. An amplifier output carries mains hum tens of decibels above the analyzer's own floor.
      (Mains hum is the low buzz from the power supply.) A loopback to a silent output sits right down at
      that floor.
    </p>

    <h2>Levels and the floor</h2>
    <p>
      One input range serves both inputs. The app sets it from the <em>aggressor</em>. So the
      victim sits far down that range. The reading's floor is the analyzer's own floor at that
      setting.
    </p>
    <p>
      At −20 dBV of drive with 5 dB of headroom, about −110 dB is the best a loopback can show. On
      this bench a
      <button type="button" class="manual-link" @click="showPage('wiring-loopback')">loopback</button>
      run measured −100 dB at 20 kHz. That is the real floor under any amplifier result.
    </p>
    <p>
      Drive at about the power the figure is quoted at. 1 W into 8 Ω is the usual choice. It is not
      critical.
    </p>
    <p>
      At the bottom of the band, the victim's <em>own</em> hum often sets the floor. The coupling
      does not set it. One real amplifier's right channel hummed 13 dB harder than its left. The two
      directions agreed within 1.5 dB everywhere except 19 Hz. At 19 Hz, the noisier channel as
      victim read 12 dB better than it should have.
    </p>

    <p>
      What the sweep does with all this is on the
      <button type="button" class="manual-link" @click="showPage('crosstalk')">Crosstalk</button>
      page.
    </p>
  </div>
</template>
