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
      Nothing is driven: the test tone is on the record or the tape, and the analyzer only listens. One
      channel is enough — the speed is the same on both — but reading both costs nothing, and a
      difference between them points at the pickup or the head rather than the drive. See
      <button type="button" class="manual-link" @click="showPage('wow-flutter')">Wow &amp; flutter</button>
      for the measurement itself.
    </p>

    <h2>A turntable</h2>
    <TurntableScene />
    <ul>
      <li>
        <strong>The phono stage's outputs to IN L+ and IN R+</strong>, shorting plugs on IN L− and IN R−.
        An amplifier's tape or record output does as well: it is the phono stage's output at line level.
      </li>
      <li>
        <strong>The RIAA curve does not matter</strong>: the tone is one frequency, and its level is not
        what is read. Nor does the phono stage's own hum, unless it is loud enough to move the tone's
        zero crossings — the carrier level the run reports should be 40 dB and more above the floor.
      </li>
      <li>
        <strong>Play the 3150 Hz band</strong> of the test record from its start, and set Duration to
        cover it. Pick the platter's speed under Rotation markers, and the 1× line names an eccentric
        record or spindle.
      </li>
    </ul>

    <h2>A tape deck</h2>
    <TapeDeckScene />
    <ul>
      <li>
        <strong>From a test tape</strong>: the deck's line outputs to IN L+ and IN R+, the generator off —
        Source <strong>Record</strong>. A test tape carries a known tone recorded at the right speed, so
        the speed error is the deck's.
      </li>
      <li>
        <strong>Recording and playing at once</strong>, on a three-head deck: OUT L+ (and OUT R+ if both
        tracks are wanted) to its line input, Source <strong>Play tone</strong>, the deck recording with
        monitoring off tape. What is read is the record and the playback drive together, and the speed
        error is no longer meaningful — the tape is recorded at whatever speed it plays back at.
      </li>
      <li>
        <strong>The line level</strong> wants the input range the run probes for it; the analyzer does
        that at the start of the run and holds it.
      </li>
    </ul>
  </div>
</template>
