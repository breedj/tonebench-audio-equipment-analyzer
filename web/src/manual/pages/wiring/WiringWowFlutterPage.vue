<script setup lang="ts">
import TapeDeckScene from '../../../wiring/scenes/TapeDeckScene.vue'
import TurntableScene from '../../../wiring/scenes/TurntableScene.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wiring: wow &amp; flutter</h1>

    <p>
      The analyzer drives nothing here. The test tone is on the record or the tape, and the analyzer
      only listens. One channel is enough, because the speed is the same on both. But reading both
      costs nothing. A difference between them points at the pickup or the head, not the drive. See
      <button type="button" class="manual-link" @click="showPage('wow-flutter')">Wow &amp; flutter</button>
      for the measurement itself.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Wow, flutter</td><td>Slow and fast changes in playback speed. They make a steady tone wander in pitch.</td></tr>
        <tr><td>Test record, test tape</td><td>A record or tape that carries a known tone at the right speed.</td></tr>
        <tr><td>Phono stage</td><td>The amplifier stage that boosts a turntable's tiny signal and applies the RIAA curve (the standard record equalization).</td></tr>
        <tr><td>Line level</td><td>The normal signal level between audio devices, far above a turntable cartridge's output.</td></tr>
        <tr><td>Three-head deck</td><td>A tape deck with separate erase, record and playback heads. It can play back while it records.</td></tr>
        <tr><td>Shorting plug</td><td>A plug that shorts an input that you do not use, to hold it quiet.</td></tr>
      </tbody>
    </table>

    <h2>A turntable</h2>
    <TurntableScene />
    <ol>
      <li>
        <strong>Connect the phono stage's outputs to IN L+ and IN R+.</strong> Fit shorting plugs on
        IN L− and IN R−. An amplifier's tape or record output does as well. It is the phono stage's
        output at line level.
      </li>
      <li>
        <strong>Play the 3150 Hz band</strong> of the test record from its start. Set Duration to
        cover it.
      </li>
      <li>
        <strong>Pick the platter's speed under Rotation markers.</strong> The 1× line then names an
        eccentric record or spindle.
      </li>
    </ol>
    <div class="manual-note">
      <p>
        <strong>The RIAA curve does not matter.</strong> The tone is one frequency, and the run does
        not read its level. The phono stage's own hum does not matter either, unless it is loud enough
        to move the tone's zero crossings. The carrier level the run reports should be 40 dB or more
        above the floor.
      </p>
    </div>

    <h2>A tape deck</h2>
    <TapeDeckScene />
    <ul>
      <li>
        <strong>From a test tape:</strong> connect the deck's line outputs to IN L+ and IN R+, with the
        generator off. Set Source to <strong>Record</strong>. A test tape carries a known tone recorded
        at the right speed, so the speed error is the deck's.
      </li>
      <li>
        <strong>Recording and playing at once, on a three-head deck:</strong> connect OUT L+ to the
        deck's line input. Add OUT R+ if you want both tracks. Set Source to <strong>Play tone</strong>.
        Set the deck to record, with monitoring off tape.
        <ul>
          <li>The run then reads the record and the playback drive together.</li>
          <li>
            The speed error is no longer meaningful. The tape is recorded at whatever speed it plays
            back at.
          </li>
        </ul>
      </li>
      <li>
        <strong>The line level</strong> needs an input range that fits it. The analyzer probes for that
        range at the start of the run and holds it.
      </li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>
          Play tone switches the generator on. Connect OUT L+ and OUT R+ only to a line input, never to
          a phono input or a microphone input. Leave Source on Record whenever the outputs are not
          cabled to a deck's line input.
        </strong>
      </p>
    </div>
  </div>
</template>
