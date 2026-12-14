<script setup lang="ts">
import WiringDiagram from '../../components/WiringDiagram.vue'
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
    <WiringDiagram
      :terminate="['in-l-', 'in-r-']"
      :height="420"
      alt="The turntable's cartridge into a phono stage; the phono stage's left output to Input L plus and its right output to Input R plus."
      caption="Through a phono stage: the analyzer cannot take a cartridge's millivolts and its RIAA curve directly."
    >
      <template #default="{ cable, path }">
        <!-- The turntable: platter, spindle, tonearm -->
        <circle cx="120" cy="300" r="52" class="w-block" />
        <circle cx="120" cy="300" r="4" class="w-node" />
        <path class="w-thin" :d="path([[195, 245], [185, 315], [150, 330]])" />
        <circle cx="195" cy="245" r="5" class="w-block" />
        <text x="120" y="378" text-anchor="middle" class="w-label">Turntable</text>
        <text x="120" y="394" text-anchor="middle" class="w-note">test record, 3150 Hz</text>

        <!-- The tonearm lead to the phono stage -->
        <path class="w-thin" :d="path([[195, 245], [230, 245], [230, 300], [250, 300]])" />

        <rect x="250" y="270" width="130" height="60" rx="4" class="w-block-fill" />
        <text x="315" y="298" text-anchor="middle" class="w-label">Phono stage</text>
        <text x="315" y="314" text-anchor="middle" class="w-note">or the amplifier's tape out</text>

        <path class="w-cable w-measure" :d="cable('in-l+', 0, [380, 285], { arrive: 'side' })" />
        <path class="w-cable w-measure" :d="cable('in-r+', 0, [380, 318], { arrive: 'side' })" />
        <text x="398" y="278" class="w-note">L</text>
        <text x="398" y="340" class="w-note">R</text>
      </template>
    </WiringDiagram>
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
    <WiringDiagram
      :terminate="['in-l-', 'in-r-']"
      :height="420"
      alt="Output L plus to the tape deck's line input, for a deck that records the tone itself; the deck's left line output to Input L plus and its right line output to Input R plus."
      caption="The line outputs to the inputs; the drive cable only for a three-head deck that records the tone itself."
    >
      <template #default="{ cable }">
        <rect x="250" y="260" width="140" height="80" rx="4" class="w-block-fill" />
        <circle cx="290" cy="290" r="14" class="w-block" />
        <circle cx="350" cy="290" r="14" class="w-block" />
        <text x="320" y="328" text-anchor="middle" class="w-label">Tape deck</text>

        <!-- The drive, for a three-head deck: OUT L+ to the line input -->
        <path class="w-cable w-drive" :d="cable('out-l+', 215, [270, 260])" />
        <text x="190" y="207" class="w-label w-drive">Line in</text>
        <text x="190" y="223" class="w-note">three-head deck only</text>

        <path class="w-cable w-measure" :d="cable('in-l+', 0, [390, 285], { arrive: 'side' })" />
        <path class="w-cable w-measure" :d="cable('in-r+', 0, [390, 318], { arrive: 'side' })" />
        <text x="404" y="278" class="w-note">L</text>
        <text x="404" y="340" class="w-note">R</text>
      </template>
    </WiringDiagram>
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
