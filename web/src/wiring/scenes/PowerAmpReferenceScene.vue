<script setup lang="ts">
/**
 * A power amplifier with the right input as the reference: PowerAmpScene's connection plus the
 * T-piece the reference page draws, teed off at the amplifier's input. What a response or impulse
 * measurement with *Right channel is reference* expects when the DUT is an amplifier with a load.
 * Drawn for the run list's wiring prompt; the manual reaches the same connection by combining the
 * power-amplifier and reference pages.
 */
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, type Bench } from '../bench'

withDefaults(defineProps<{ bench?: Bench; caption?: string }>(), {
  bench: () => QA40X_BENCH,
  caption: "The amplifier's input teed to the right input as the reference; its output loaded and measured.",
})
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-', 'in-r-']"
    :height="400"
    alt="Output L plus drives the amplifier's input through a T-piece whose other leg goes to Input R plus as the reference; the amplifier's plus terminal goes to Input L plus, with the load resistor beyond the tap. Both minus inputs carry shorting plugs."
    :caption="caption"
  >
    <template #default="{ cable, path }">
      <rect x="190" y="270" width="210" height="70" rx="4" class="w-block-fill" />
      <text x="295" y="300" text-anchor="middle" class="w-label">Power amplifier</text>
      <text x="295" y="318" text-anchor="middle" class="w-note">one channel</text>

      <!-- Output terminals, then the load beyond the measurement tap -->
      <path class="w-thin" :d="path([[400, 295], [600, 295]])" />
      <path class="w-thin" :d="path([[400, 325], [600, 325]])" />
      <path class="w-thin" :d="path([[600, 295], [600, 299]])" />
      <path class="w-thin" :d="path([[600, 321], [600, 325]])" />
      <rect x="588" y="299" width="24" height="22" class="w-block" />
      <text x="600" y="345" text-anchor="middle" class="w-note">8 Ω load</text>

      <path class="w-cable w-drive" :d="cable('out-l+', 270, [242, 270])" />
      <path class="w-cable w-reference" :d="cable('in-r+', 245, [242, 245])" />
      <circle cx="242" cy="245" r="3.8" class="w-node" />
      <path class="w-cable w-measure" :d="cable('in-l+', 295, [445, 295])" />
      <circle cx="445" cy="295" r="3.2" class="w-node" />
      <text x="452" y="289" class="w-note">+ terminal — centre conductor</text>

      <!-- The − terminal is the measuring cable's shell, i.e. the analyzer's ground. -->
      <circle cx="530" cy="325" r="3.2" class="w-node" />
      <path class="w-thin" :d="path([[530, 325], [530, 352]])" />
      <path class="w-thin" :d="path([[520, 352], [540, 352]])" />
      <path class="w-thin" :d="path([[524, 357], [536, 357]])" />
      <path class="w-thin" :d="path([[527, 362], [533, 362]])" />
      <text x="452" y="320" class="w-note">− terminal</text>

      <text x="250" y="212" class="w-label w-drive">Drive</text>
      <text x="453" y="212" class="w-label w-measure">Measure</text>
      <text x="258" y="237" class="w-label w-reference">Reference — the T-piece</text>
      <text x="300" y="384" text-anchor="middle" class="w-note">
        The T-piece at the amplifier's input; the crossing at the right is not a junction.
      </text>
    </template>
  </WiringDiagram>
</template>
