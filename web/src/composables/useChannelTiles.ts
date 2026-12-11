import { computed, type ComputedRef } from 'vue'
import type { IntermodulationFrame, MetersFrame, MultitoneFrame, NoiseFiguresFrame } from '../streaming/protocol'
import type { GeneratorTone } from '../api/client'
import { channelTiles, stimulusSummary, type MetricTile, type StimulusSummary } from '../metrics'
import { useChartDisplay } from './useChartDisplay'
import { useGeneratorStimulus } from './useGeneratorStimulus'
import { useLoadOhms } from './useLoadOhms'

/** One channel's frames, as the FFT screen hands them to its readouts. */
export interface ChannelTileInputs {
  meters: MetersFrame | null
  generatorTones: GeneratorTone[]
  imd?: IntermodulationFrame | null
  imdUnresolved?: boolean
  noise?: NoiseFiguresFrame | null
  multitone?: MultitoneFrame | null
}

/**
 * Every reading one channel has, from that channel's frames — the one computation behind both the
 * chart toolbar's chips (MetricsPanel.vue) and the Readouts tab's tiles (ReadoutsPanel.vue), so
 * the two cannot disagree about a figure, its n/a, its weighting or its warning.
 *
 * <p>The load and the DUT gain are the shared stores the Generator pane and the unit dropdown
 * write. The stimulus is the <i>staged</i> one, not DeviceStatus's tones: Stop silences those, and
 * a SINGLE capture of a two-tone pair would then go back to printing its meaningless noise figures
 * the moment the generator went quiet (see MetricsPanel.vue's note, which this replaced).</p>
 */
export function useChannelTiles(
  inputs: () => ChannelTileInputs,
  /**
   * The stimulus the readings are judged against, where it is not the FFT screen's staged generator:
   * a sweep plays its own tones, and reading them against the FFT screen's form would put a two-tone
   * caveat on a THD sweep or compare its frequency with a tone nobody is playing. Absent: the staged
   * form, as the FFT screen needs.
   */
  stimulusOverride?: () => StimulusSummary | null,
): ComputedRef<MetricTile[]> {
  const { loadOhms } = useLoadOhms()
  const { dutGainDb } = useChartDisplay()
  const { kind, tones, multitone: multitoneSettings } = useGeneratorStimulus()
  const stimulus = computed(() => (stimulusOverride ? stimulusOverride() : stimulusSummary(kind.value, tones, multitoneSettings)))
  return computed(() => {
    const input = inputs()
    return channelTiles(
      input.meters,
      input.generatorTones,
      loadOhms.value,
      input.imd ?? null,
      input.imdUnresolved ?? false,
      input.noise ?? null,
      dutGainDb.value,
      input.multitone ?? null,
      stimulus.value,
    )
  })
}
