<script setup lang="ts">
/**
 * Whichever figure a calculator asked for.
 *
 * <p>One dispatcher rather than a figure imported at each call site, so `CalculatorForm` knows
 * nothing about which figures exist — and so `figureBox.test.ts` has one file to read when it
 * checks that every name in `FIGURE_NAMES` has a branch here. That audit is the only thing that
 * catches the fault this component can have: a name with no branch renders <em>nothing</em>, which
 * reads as a calculator that was never given a figure rather than one whose figure is missing.</p>
 */
import ArrayWiringFigure from './ArrayWiringFigure.vue'
import ColourBandsFigure from './ColourBandsFigure.vue'
import CombFigure from './CombFigure.vue'
import CrestFigure from './CrestFigure.vue'
import DividerFigure from './DividerFigure.vue'
import FftBinFigure from './FftBinFigure.vue'
import type { FigureName } from './figureBox'
import InverseSquareFigure from './InverseSquareFigure.vue'
import LPadFigure from './LPadFigure.vue'
import OhmsLawFigure from './OhmsLawFigure.vue'
import OptLoadFigure from './OptLoadFigure.vue'
import QBellFigure from './QBellFigure.vue'
import ReactanceFigure from './ReactanceFigure.vue'

const props = defineProps<{ figure: FigureName }>()
</script>

<template>
  <CrestFigure v-if="props.figure === 'crest'" />
  <OhmsLawFigure v-else-if="props.figure === 'ohms-law'" />
  <DividerFigure v-else-if="props.figure === 'divider'" />
  <ReactanceFigure v-else-if="props.figure === 'reactance'" />
  <QBellFigure v-else-if="props.figure === 'q-bell'" />
  <InverseSquareFigure v-else-if="props.figure === 'inverse-square'" />
  <CombFigure v-else-if="props.figure === 'comb'" />
  <ArrayWiringFigure v-else-if="props.figure === 'array-wiring'" />
  <LPadFigure v-else-if="props.figure === 'l-pad'" />
  <OptLoadFigure v-else-if="props.figure === 'opt-load'" />
  <FftBinFigure v-else-if="props.figure === 'fft-bin'" />
  <ColourBandsFigure v-else-if="props.figure === 'colour-bands'" />
</template>
