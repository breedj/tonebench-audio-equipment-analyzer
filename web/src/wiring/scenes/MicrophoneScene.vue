<script setup lang="ts">
/**
 * A loudspeaker measured with a microphone, the right input as the electrical reference: the usual
 * acoustic bench. PowerAmpReferenceScene's drive and T-piece, with the amplifier driving a loudspeaker
 * and the measured signal coming back from a microphone through its preamplifier (which supplies the
 * phantom power) instead of from the amplifier's terminals. The microphone's correction is assigned
 * to the left input only, which is right here and wrong for impedance, crosstalk and pot tracking --
 * see the manual's microphone page.
 */
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, type Bench } from '../bench'

withDefaults(defineProps<{ bench?: Bench; caption?: string }>(), {
  bench: () => QA40X_BENCH,
  caption: "The amplifier's input teed to the right input as the reference; the loudspeaker heard by a microphone whose preamplifier returns to the left input.",
})
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-', 'in-r-']"
    :height="400"
    alt="Output L plus drives a power amplifier through a T-piece whose other leg goes to Input R plus as the reference. The amplifier drives a loudspeaker. A measurement microphone in front of the loudspeaker feeds a microphone preamplifier, whose output goes to Input L plus. Both minus inputs carry shorting plugs."
    :caption="caption"
  >
    <template #default="{ cable, path }">
      <rect x="190" y="270" width="160" height="70" rx="4" class="w-block-fill" />
      <text x="270" y="300" text-anchor="middle" class="w-label">Power amplifier</text>
      <text x="270" y="318" text-anchor="middle" class="w-note">one channel</text>

      <!-- Amplifier to loudspeaker -->
      <path class="w-thin" :d="path([[350, 295], [380, 295]])" />
      <path class="w-thin" :d="path([[350, 325], [380, 325]])" />
      <rect x="380" y="290" width="14" height="40" class="w-block" />
      <path class="w-block" d="M394 290 L420 272 L420 348 L394 330 Z" />
      <text x="405" y="366" text-anchor="middle" class="w-note">loudspeaker</text>

      <!-- The microphone in front of the cone, into its preamplifier -->
      <path class="w-thin" :d="path([[424, 310], [440, 310]])" stroke-dasharray="3 3" />
      <circle cx="448" cy="310" r="5" class="w-block" />
      <rect x="453" y="303" width="34" height="14" rx="3" class="w-block" />
      <text x="470" y="334" text-anchor="middle" class="w-note">microphone</text>
      <path class="w-thin" :d="path([[487, 310], [535, 310], [535, 302]])" />
      <rect x="470" y="262" width="130" height="40" rx="4" class="w-block-fill" />
      <text x="535" y="280" text-anchor="middle" class="w-label">Mic preamp</text>
      <text x="535" y="295" text-anchor="middle" class="w-note">phantom power</text>

      <path class="w-cable w-drive" :d="cable('out-l+', 270, [242, 270])" />
      <path class="w-cable w-reference" :d="cable('in-r+', 245, [242, 245])" />
      <circle cx="242" cy="245" r="3.8" class="w-node" />
      <path class="w-cable w-measure" :d="cable('in-l+', 282, [470, 282])" />

      <text x="250" y="212" class="w-label w-drive">Drive</text>
      <text x="453" y="212" class="w-label w-measure">Measure</text>
      <text x="258" y="237" class="w-label w-reference">Reference — the T-piece</text>
      <text x="320" y="388" text-anchor="middle" class="w-note">
        The microphone on the left input only; the crossing at the right is not a junction.
      </text>
    </template>
  </WiringDiagram>
</template>
