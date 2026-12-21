<script setup lang="ts">
/**
 * Whichever figure a calculator asked for, handed that calculator's own figures.
 *
 * <p>One dispatcher rather than a figure imported at each call site, so `CalculatorForm` knows
 * nothing about which figures exist — and so `figureBox.test.ts` has one file to read when it
 * checks that every name in `FIGURE_BOXES` has a branch here. That audit is the only thing that
 * catches the fault this component can have: a name with no branch renders <em>nothing</em>, which
 * reads as a calculator that was never given a figure rather than one whose figure is missing.</p>
 *
 * <p><b>Every figure takes the same pair</b> (`FigureProps`: the values and the answers), which is
 * what lets this hand them on without knowing which figure it is handing them to — and what lets a
 * figure that has not taken its design yet sit in the same list, declaring the pair and reading
 * neither.</p>
 */
import ArrayWiringFigure from './ArrayWiringFigure.vue'
import BitDepthFigure from './BitDepthFigure.vue'
import CableFigure from './CableFigure.vue'
import ColourBandsFigure from './ColourBandsFigure.vue'
import AmplifierPowerFigure from './AmplifierPowerFigure.vue'
import AlignmentLevelFigure from './AlignmentLevelFigure.vue'
import CombFigure from './CombFigure.vue'
import CathodeBiasFigure from './CathodeBiasFigure.vue'
import DelayDistanceFigure from './DelayDistanceFigure.vue'
import CrestFigure from './CrestFigure.vue'
import DampingFactorFigure from './DampingFactorFigure.vue'
import DividerFigure from './DividerFigure.vue'
import FftBinFigure from './FftBinFigure.vue'
import FilamentDropperFigure from './FilamentDropperFigure.vue'
import type { FigureName, FigureProps } from './figureBox'
import InverseSquareFigure from './InverseSquareFigure.vue'
import LPadFigure from './LPadFigure.vue'
import MicHeadroomFigure from './MicHeadroomFigure.vue'
import MicSensitivityFigure from './MicSensitivityFigure.vue'
import OhmsLawFigure from './OhmsLawFigure.vue'
import NyquistFigure from './NyquistFigure.vue'
import OptLoadFigure from './OptLoadFigure.vue'
import PlateDissipationFigure from './PlateDissipationFigure.vue'
import PsuRippleFigure from './PsuRippleFigure.vue'
import RectifierFigure from './RectifierFigure.vue'
import LcFilterFigure from './LcFilterFigure.vue'
import QBellFigure from './QBellFigure.vue'
import RcFilterFigure from './RcFilterFigure.vue'
import RatioScalesFigure from './RatioScalesFigure.vue'
import ReactanceFigure from './ReactanceFigure.vue'
import ResistorsTogetherFigure from './ResistorsTogetherFigure.vue'
import SensitivityFigure from './SensitivityFigure.vue'
import SpeedOfSoundFigure from './SpeedOfSoundFigure.vue'
import SplFromPowerFigure from './SplFromPowerFigure.vue'
import ThdSpectrumFigure from './ThdSpectrumFigure.vue'
import TimeConstantFigure from './TimeConstantFigure.vue'
import WavelengthFigure from './WavelengthFigure.vue'

const props = defineProps<FigureProps & { figure: FigureName }>()
</script>

<template>
  <CrestFigure
    v-if="props.figure === 'crest'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <RatioScalesFigure
    v-else-if="props.figure === 'ratio-scales'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <ThdSpectrumFigure
    v-else-if="props.figure === 'thd-spectrum'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <OhmsLawFigure
    v-else-if="props.figure === 'ohms-law'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <DividerFigure
    v-else-if="props.figure === 'divider'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <ReactanceFigure
    v-else-if="props.figure === 'reactance'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <QBellFigure
    v-else-if="props.figure === 'q-bell'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <ResistorsTogetherFigure
    v-else-if="props.figure === 'resistors-together'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <TimeConstantFigure
    v-else-if="props.figure === 'time-constant'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <RcFilterFigure
    v-else-if="props.figure === 'rc-filter'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <LcFilterFigure
    v-else-if="props.figure === 'lc-filter'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <InverseSquareFigure
    v-else-if="props.figure === 'inverse-square'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <WavelengthFigure
    v-else-if="props.figure === 'wavelength'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <SpeedOfSoundFigure
    v-else-if="props.figure === 'speed-of-sound'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <DelayDistanceFigure
    v-else-if="props.figure === 'delay-distance'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <CombFigure
    v-else-if="props.figure === 'comb'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <SensitivityFigure
    v-else-if="props.figure === 'sensitivity'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <SplFromPowerFigure
    v-else-if="props.figure === 'spl-from-power'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <AmplifierPowerFigure
    v-else-if="props.figure === 'amplifier-power'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <DampingFactorFigure
    v-else-if="props.figure === 'damping-factor'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <ArrayWiringFigure
    v-else-if="props.figure === 'array-wiring'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <LPadFigure
    v-else-if="props.figure === 'l-pad'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <OptLoadFigure
    v-else-if="props.figure === 'opt-load'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <PlateDissipationFigure
    v-else-if="props.figure === 'plate-dissipation'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <CathodeBiasFigure
    v-else-if="props.figure === 'cathode-bias'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <RectifierFigure
    v-else-if="props.figure === 'rectifier'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <PsuRippleFigure
    v-else-if="props.figure === 'psu-ripple'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <FilamentDropperFigure
    v-else-if="props.figure === 'filament-dropper'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <FftBinFigure
    v-else-if="props.figure === 'fft-bin'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <NyquistFigure
    v-else-if="props.figure === 'nyquist'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <BitDepthFigure
    v-else-if="props.figure === 'bit-depth'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <AlignmentLevelFigure
    v-else-if="props.figure === 'alignment-level'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <MicSensitivityFigure
    v-else-if="props.figure === 'mic-sensitivity'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <MicHeadroomFigure
    v-else-if="props.figure === 'mic-headroom'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <CableFigure
    v-else-if="props.figure === 'cable'"
    :values="props.values"
    :outputs="props.outputs"
  />
  <ColourBandsFigure
    v-else-if="props.figure === 'colour-bands'"
    :values="props.values"
    :outputs="props.outputs"
  />
</template>
