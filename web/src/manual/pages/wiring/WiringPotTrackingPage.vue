<script setup lang="ts">
import WiringDiagram from '../../components/WiringDiagram.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wiring: potentiometer tracking</h1>

    <p>
      Both generator outputs play the same tone and both inputs read it back, each through one gang
      of the pot. Left to left and right to right, straight through, as in a
      <button type="button" class="manual-link" @click="showPage('wiring-loopback')">loopback</button>
      — the pot is simply what sits in the two loops. There are two ways to do it: the pot on its own,
      out of the equipment, or the pot left where it is, measured through the amplifier around it.
    </p>

    <h2>The pot on its own</h2>
    <WiringDiagram
      :terminate="['in-l-', 'in-r-']"
      :height="450"
      alt="Output L plus to the top of gang A, its wiper to Input L plus; Output R plus to the top of gang B, its wiper to Input R plus. The bottom of each track goes to ground."
      caption="Each generator output drives the top of its gang; each wiper goes to the input of the same name."
    >
      <template #default="{ cable, path }">
        <!-- Gang A: the left channel -->
        <path class="w-cable w-drive" :d="cable('out-l+', 190, [200, 215])" />
        <text x="205" y="182" class="w-label w-drive">Drive L</text>
        <rect x="192" y="215" width="16" height="80" class="w-block" />
        <text x="184" y="250" text-anchor="end" class="w-label">Gang A</text>
        <text x="184" y="266" text-anchor="end" class="w-note">left</text>
        <path class="w-thin" :d="path([[240, 255], [212, 255]])" />
        <polygon points="209,255 217,251 217,259" class="w-node" />
        <path class="w-cable w-measure" :d="cable('in-l+', 0, [240, 255], { arrive: 'side' })" />
        <text x="250" y="248" class="w-note">wiper</text>
        <path class="w-thin" :d="path([[200, 295], [200, 322]])" />
        <path class="w-thin" :d="path([[190, 322], [210, 322]])" />
        <path class="w-thin" :d="path([[194, 327], [206, 327]])" />
        <path class="w-thin" :d="path([[197, 332], [203, 332]])" />

        <!-- Gang B: the right channel -->
        <path class="w-cable w-drive" :d="cable('out-r+', 300, [374, 300])" />
        <text x="382" y="205" class="w-label w-drive">Drive R</text>
        <rect x="366" y="300" width="16" height="80" class="w-block" />
        <text x="358" y="335" text-anchor="end" class="w-label">Gang B</text>
        <text x="358" y="351" text-anchor="end" class="w-note">right</text>
        <path class="w-thin" :d="path([[408, 340], [386, 340]])" />
        <polygon points="383,340 391,336 391,344" class="w-node" />
        <path class="w-cable w-measure" :d="cable('in-r+', 0, [408, 340], { arrive: 'side' })" />
        <text x="418" y="333" class="w-note">wiper</text>
        <path class="w-thin" :d="path([[374, 380], [374, 402]])" />
        <path class="w-thin" :d="path([[364, 402], [384, 402]])" />
        <path class="w-thin" :d="path([[368, 407], [380, 407]])" />
        <path class="w-thin" :d="path([[371, 412], [377, 412]])" />

        <text x="320" y="440" text-anchor="middle" class="w-note">
          The bottom of each track to the cable shields. The cables cross; they do not connect.
        </text>
      </template>
    </WiringDiagram>

    <ul>
      <li>
        <strong>OUT L+ to one end of gang A, OUT R+ to the same end of gang B.</strong> The end that is
        the input in the equipment — the top of the track, full volume with the shaft fully clockwise.
      </li>
      <li>
        <strong>Each wiper to the input of the same name</strong>: gang A's to IN L+, gang B's to
        IN R+. Swap them and the measurement still runs; it just reads right minus left.
      </li>
      <li>
        <strong>The other end of each track to ground</strong> — the shells of the BNC cables. A track
        left floating reads full volume at every position.
      </li>
      <li><strong>Shorting plugs on IN L− and IN R−.</strong></li>
    </ul>
    <p>
      The analyzer's input is 100 kΩ, which loads each wiper the way the next stage in the equipment
      would. It bends the law a little — most where the wiper is half way along the track — and bends
      both gangs alike, so the difference between them, which is the measurement, is not moved.
    </p>

    <h2>The pot in circuit</h2>
    <WiringDiagram
      :terminate="['in-l-', 'in-r-']"
      :height="460"
      alt="Output L plus to the amplifier's left input and Output R plus to its right input; the left output, loaded, returns to Input L plus and the right output, loaded, to Input R plus."
      caption="Through the amplifier: both inputs driven, both outputs loaded and measured."
    >
      <template #default="{ cable, path }">
        <rect x="270" y="245" width="160" height="90" rx="4" class="w-block-fill" />
        <path class="w-thin" :d="path([[350, 245], [350, 335]])" />
        <text x="310" y="284" text-anchor="middle" class="w-label">Left</text>
        <text x="390" y="284" text-anchor="middle" class="w-label">Right</text>
        <text x="310" y="302" text-anchor="middle" class="w-note">volume</text>
        <text x="390" y="302" text-anchor="middle" class="w-note">volume</text>

        <!-- Both inputs driven -->
        <path class="w-cable w-drive" :d="cable('out-l+', 215, [300, 245])" />
        <path class="w-cable w-drive" :d="cable('out-r+', 245, [374, 245])" />
        <text x="250" y="207" class="w-label w-drive">Drive</text>

        <!-- The left output, loaded and measured -->
        <path class="w-thin" :d="path([[310, 335], [310, 375]])" />
        <path class="w-cable w-measure" :d="cable('in-l+', 375, [310, 375])" />
        <circle cx="310" cy="375" r="3.2" class="w-node" />
        <path class="w-thin" :d="path([[310, 375], [250, 375], [250, 385]])" />
        <rect x="238" y="385" width="24" height="26" class="w-block" />
        <path class="w-thin" :d="path([[250, 411], [250, 422]])" />
        <path class="w-thin" :d="path([[240, 422], [260, 422]])" />
        <path class="w-thin" :d="path([[244, 427], [256, 427]])" />
        <path class="w-thin" :d="path([[247, 432], [253, 432]])" />
        <text x="232" y="402" text-anchor="end" class="w-note">8 Ω</text>

        <!-- The right output, loaded and measured -->
        <path class="w-thin" :d="path([[430, 300], [500, 300]])" />
        <path class="w-cable w-measure" :d="cable('in-r+', 0, [500, 300], { arrive: 'side' })" />
        <circle cx="500" cy="300" r="3.2" class="w-node" />
        <path class="w-thin" :d="path([[500, 300], [500, 320]])" />
        <rect x="488" y="320" width="24" height="26" class="w-block" />
        <path class="w-thin" :d="path([[500, 346], [500, 358]])" />
        <path class="w-thin" :d="path([[490, 358], [510, 358]])" />
        <path class="w-thin" :d="path([[494, 363], [506, 363]])" />
        <path class="w-thin" :d="path([[497, 368], [503, 368]])" />
        <text x="482" y="337" text-anchor="end" class="w-note">8 Ω</text>

        <text x="320" y="452" text-anchor="middle" class="w-note">
          Load both outputs at the rated impedance — a preamplifier needs no load.
        </text>
      </template>
    </WiringDiagram>

    <ul>
      <li>
        <strong>Both generator outputs to the matching amplifier inputs</strong>, and both amplifier
        outputs back to the inputs of the same name.
      </li>
      <li>
        <strong>Load both outputs</strong> on a power amplifier, at the rated impedance. On a valve
        amplifier an unloaded output is a hazard, not just a different measurement. Past about 40 V of
        output the analyzer needs a divider — see
        <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">a power amplifier</button>.
      </li>
      <li>
        <strong>Turn the volume to full before pressing Run</strong> if the reference is taken at the
        start of the run: the amplifier's own left/right difference is then measured once and taken
        out of every point, so what is left is the pot's.
      </li>
    </ul>

    <h2>Level</h2>
    <p>
      The tone sets how far down the trace can follow before the floor stops it, and the input range
      is held for the whole run at whatever full volume needs — so the louder the tone at full volume,
      the further down the pot can be read. How far is the analyzer's floor at that range: against
      the simulator a −20 dBV tone stops at about −80 dB, and the
      <strong>Measurements</strong> tab says where any run stopped. On an amplifier, set a level that
      gives its rated output at full volume and no more: the reference is taken there, and a stage
      that is clipping at full volume makes it a reference of the clipping.
    </p>

    <p>
      What the measurement does with all this is on the
      <button type="button" class="manual-link" @click="showPage('pot-tracking')">Potentiometer tracking</button>
      page.
    </p>
  </div>
</template>
