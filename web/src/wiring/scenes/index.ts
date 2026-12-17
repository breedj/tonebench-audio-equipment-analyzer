/**
 * The figure for each wiring setup (setups.ts), and the figure for a pause that re-cables.
 *
 * Kept apart from setups.ts because it imports components, which the node test environment cannot
 * load; `setups.test.ts` reads this file as text to hold the two in step.
 */
import type { Component } from 'vue'
import type { WiringSetupId } from '../setups'
import CmrrCommonModeScene from './CmrrCommonModeScene.vue'
import CmrrDifferentialScene from './CmrrDifferentialScene.vue'
import CrosstalkScene from './CrosstalkScene.vue'
import ImpedanceFixtureScene from './ImpedanceFixtureScene.vue'
import LineLevelScene from './LineLevelScene.vue'
import LoopbackScene from './LoopbackScene.vue'
import MicrophoneScene from './MicrophoneScene.vue'
import OutputImpedanceScene from './OutputImpedanceScene.vue'
import PowerAmpReferenceScene from './PowerAmpReferenceScene.vue'
import PowerAmpScene from './PowerAmpScene.vue'
import ReferenceTeeScene from './ReferenceTeeScene.vue'
import TapeDeckScene from './TapeDeckScene.vue'
import TurntableScene from './TurntableScene.vue'

export const SETUP_SCENES: Record<Exclude<WiringSetupId, 'custom'>, Component> = {
  'loopback': LoopbackScene,
  'line-level': LineLevelScene,
  'line-level-ref': ReferenceTeeScene,
  'power-amp': PowerAmpScene,
  'power-amp-ref': PowerAmpReferenceScene,
  'microphone': MicrophoneScene,
  'stereo': CrosstalkScene,
  'impedance-fixture': ImpedanceFixtureScene,
  'output-impedance': OutputImpedanceScene,
  'cmrr': CmrrDifferentialScene,
  'turntable': TurntableScene,
  'tape-deck': TapeDeckScene,
}

/** A setup whose measurement re-cables at its pause, and what the bench looks like after it. */
export const PAUSE_SCENES: Partial<Record<WiringSetupId, Component>> = {
  cmrr: CmrrCommonModeScene,
}
