/**
 * What a driver needs and what an amplifier gives it.
 *
 * <p>Two of these close a loop with measurements this app already takes: the damping factor is the
 * output-impedance screen's own reading written the other way round, and the array impedance is
 * what the impedance screen will be measuring once the drivers are wired up. The rest are the
 * arithmetic between a datasheet and a room.</p>
 */
import { resonanceCorners } from './electrical'
import type { CalculatorSpec } from './spec'

/**
 * The reference efficiency constant: `SPL(1 W, 1 m) = 112.02 + 10·log10(η)`, η as a fraction.
 *
 * <p>It is the half-space (2π) figure, which is what a sensitivity specification is measured in and
 * what every published efficiency figure assumes. A driver at 0.5 % comes to 89 dB, which is the
 * rule of thumb this constant is the exact form of.</p>
 */
export const EFFICIENCY_REFERENCE_DB = 112.02

export const sensitivityCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'sensitivity = 112.02 + 10·log₁₀(η)',
      'η = 10^((sensitivity − 112.02) / 10)',
      'watts for a level = 10^((level − sensitivity) / 10)',
    ],
    text: 'Sensitivity and efficiency are the same fact written two ways: a driver at half a per cent efficient reads about 89 dB for one watt at one metre. Loudspeakers are extraordinarily inefficient — a 90 dB driver turns about half a per cent of what it is given into sound and the rest into heat — which is why 3 dB more output costs twice the amplifier.',
    source: 'The 112.02 dB constant is the half-space (2π) reference every published sensitivity figure assumes. The same driver measured in free air reads about 3 dB less.',
  },
  fields: [
    {
      id: 'sensitivityDb',
      symbol: 'S', tone: 'orange',
      label: 'Sensitivity',
      unit: 'dB SPL at 1 W / 1 m',
      default: 89,
      step: 'any',
      help: 'As the datasheet quotes it. A figure quoted at 2.83 V into 4 Ω is 3 dB optimistic against this.',
    },
  ],
  results: [
    { id: 'efficiencyPercent', tone: 'orange', label: 'Efficiency', format: 'percent', primary: true },
    { id: 'wattsFor96Db', tone: 'blue', label: 'Watts for 96 dB at 1 m', format: 'si', unit: 'W' },
    { id: 'wattsFor106Db', tone: 'blue', label: 'Watts for 106 dB at 1 m', format: 'si', unit: 'W' },
  ],
  evaluate(values) {
    const efficiency = Math.pow(10, (values.sensitivityDb - EFFICIENCY_REFERENCE_DB) / 10)
    return {
      efficiencyPercent: efficiency * 100,
      wattsFor96Db: Math.pow(10, (96 - values.sensitivityDb) / 10),
      wattsFor106Db: Math.pow(10, (106 - values.sensitivityDb) / 10),
    }
  },
  note: () =>
    'Half-space, which is how a sensitivity figure is measured. A driver in free air reads about 3 dB less.',
}

/**
 * The level a driver reaches, given what is driving it and how far away you are.
 *
 * <p>Sensitivity plus the power in decibels, less the inverse square law — the three terms a
 * specification, an amplifier and a room contribute. Kept as a plain evaluation rather than a
 * relation because the reverse question (how much power for a level) is a card of its own, with
 * headroom on it, and is the question anybody actually asks backwards.</p>
 */
export const splFromPowerCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'level = sensitivity + 10·log₁₀(P) − 20·log₁₀(d)',
    ],
    text: 'Three terms: what the driver gives for one watt at one metre, what the amplifier adds, and what the distance takes away. Power is ten times the logarithm because it is a power; distance is twenty because it is the inverse square law. Ten watts is 10 dB and three metres costs 9.5 dB, so the two very nearly cancel at an ordinary listening position.',
    source: 'Free field. A room holds the level up beyond the critical distance, often by several decibels.',
  },
  fields: [
    { id: 'sensitivityDb', symbol: 'S', tone: 'orange', label: 'Sensitivity', unit: 'dB SPL at 1 W / 1 m', default: 89, step: 'any' },
    { id: 'powerW', symbol: 'P', tone: 'blue', label: 'Power', unit: 'W', default: 10, step: 'any', min: 0 },
    { id: 'distanceM', symbol: 'd', tone: 'pink', label: 'Listening distance', unit: 'm', default: 3, step: 'any', min: 0.01 },
  ],
  results: [
    { id: 'splDb', tone: 'slate', label: 'Level at that distance', format: 'fixed2', unit: 'dB SPL', primary: true },
    { id: 'splAtOneMetreDb', tone: 'orange', label: 'At one metre', format: 'fixed2', unit: 'dB SPL' },
    { id: 'powerGainDb', tone: 'blue', label: 'Gain from the power', format: 'fixed2', unit: 'dB' },
    { id: 'distanceLossDb', tone: 'pink', label: 'Lost to distance', format: 'fixed2', unit: 'dB' },
  ],
  evaluate(values) {
    const { sensitivityDb, powerW, distanceM } = values
    if (!(powerW > 0) || !(distanceM > 0)) {
      return { splDb: null, splAtOneMetreDb: null, powerGainDb: null, distanceLossDb: null }
    }
    const powerGainDb = 10 * Math.log10(powerW)
    const distanceLossDb = -20 * Math.log10(distanceM)
    return {
      splDb: sensitivityDb + powerGainDb + distanceLossDb,
      splAtOneMetreDb: sensitivityDb + powerGainDb,
      powerGainDb,
      distanceLossDb,
    }
  },
  refusal(values) {
    if (!(values.powerW > 0)) return 'Zero watts produces no sound at all — there is no level to report.'
    if (!(values.distanceM > 0)) return 'The distance must be greater than zero.'
    return null
  },
  note: () => 'Free field. A room holds the level up beyond the critical distance, often by several decibels.',
}

/**
 * How much amplifier a target level needs, with headroom on top.
 *
 * <p><b>The headroom is the half that matters and the half that is usually left out.</b> A level
 * quoted as an average needs a peak well above it — ten decibels is the usual allowance for
 * programme material — and ten decibels is <em>ten times the power</em>. An amplifier chosen for the
 * average figure alone clips on every transient.</p>
 */
export const amplifierPowerCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'P = 10^(( target − sensitivity + 20·log₁₀(d) ) / 10)',
      'with headroom: P × 10^(headroom / 10)',
    ],
    text: 'The inverse of the level-from-power card, with the half that is usually left out: headroom. A level quoted as an average needs peaks well above it, and ten decibels — the usual allowance for programme material — is ten times the power. An amplifier chosen for the average figure alone clips on every transient, which is both audible and hard on tweeters.',
  },
  fields: [
    { id: 'sensitivityDb', symbol: 'S', tone: 'orange', label: 'Sensitivity', unit: 'dB SPL at 1 W / 1 m', default: 89, step: 'any' },
    { id: 'targetDb', symbol: 'L', tone: 'slate', label: 'Level wanted', unit: 'dB SPL', default: 95, step: 'any' },
    { id: 'distanceM', symbol: 'd', tone: 'pink', label: 'At a distance of', unit: 'm', default: 3, step: 'any', min: 0.01 },
    {
      id: 'headroomDb',
      symbol: 'H', tone: 'blue',
      label: 'Headroom',
      unit: 'dB',
      default: 10,
      step: 'any',
      min: 0,
      help: 'Peak above the average level. Ten decibels is the usual allowance for programme material, and it is ten times the power.',
    },
  ],
  results: [
    { id: 'withHeadroomW', tone: 'blue', label: 'Amplifier needed', format: 'si', unit: 'W', primary: true },
    { id: 'averageW', tone: 'orange', label: 'For the average level', format: 'si', unit: 'W' },
    { id: 'headroomFactor', tone: 'blue', label: 'Headroom costs', format: 'fixed1', unit: '×' },
  ],
  evaluate(values) {
    const { sensitivityDb, targetDb, distanceM, headroomDb } = values
    if (!(distanceM > 0)) return { withHeadroomW: null, averageW: null, headroomFactor: null }

    // The level one watt gives at this distance, and how far short of the target it falls.
    const oneWattDb = sensitivityDb - 20 * Math.log10(distanceM)
    const averageW = Math.pow(10, (targetDb - oneWattDb) / 10)
    return {
      averageW,
      withHeadroomW: averageW * Math.pow(10, headroomDb / 10),
      headroomFactor: Math.pow(10, headroomDb / 10),
    }
  },
  refusal(values) {
    if (!(values.distanceM > 0)) return 'The distance must be greater than zero.'
    return null
  },
}

/**
 * What several drivers come to, wired in series strings and those strings in parallel.
 *
 * <p>Two numbers rather than a wiring picker, because every arrangement a bench actually builds is
 * some number of drivers per string and some number of strings — four in series-parallel is 2 × 2,
 * and two in parallel is 1 × 2. It also means the card answers the arrangement nobody has a name
 * for.</p>
 *
 * <p>The power split is reported because it is the thing that burns drivers: the amplifier's output
 * is shared equally between identical drivers, so a 100 W amplifier into four of them puts 25 W in
 * each — and the <em>impedance</em> it sees is what decides whether it can deliver the 100 W at
 * all.</p>
 */
export const speakerArrayCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'load = Z × (drivers per string) / (strings)',
      'power into each = total / (number of drivers)',
      'level gained = 10·log₁₀(number of drivers)',
    ],
    text: 'Drivers in series add their impedances; strings of them in parallel divide. Four 8 Ω drivers as two series pairs in parallel come back to 8 Ω, which is why that wiring exists. The power is shared equally between identical drivers, but the extra radiating area makes it back up again, so doubling the count is about 3 dB at the same drive. Watch the load: under 2 Ω is below what most amplifiers will drive.',
  },
  fields: [
    { id: 'driverOhms', symbol: 'Z', tone: 'orange', label: 'Each driver', unit: 'Ω', default: 8, step: 'any', min: 0.1 },
    {
      id: 'perString',
      symbol: '×', tone: 'slate',
      label: 'In series, per string',
      default: 1,
      step: 1,
      min: 1,
      max: 32,
      help: 'How many drivers are wired end to end in one string.',
    },
    {
      id: 'strings',
      symbol: '∥', tone: 'slate',
      label: 'Strings in parallel',
      default: 2,
      step: 1,
      min: 1,
      max: 32,
      help: 'How many of those strings are wired across the amplifier.',
    },
  ],
  results: [
    { id: 'loadOhms', tone: 'teal', label: 'Load the amplifier sees', format: 'ohms', primary: true },
    { id: 'driverCount', tone: 'orange', label: 'Drivers in all', format: 'int' },
    { id: 'sharePercent', tone: 'blue', label: 'Power into each driver', format: 'percent' },
    { id: 'arrayGainDb', tone: 'slate', label: 'Level gained over one driver', format: 'fixed2', unit: 'dB' },
  ],
  evaluate(values) {
    const perString = Math.max(1, Math.round(values.perString))
    const strings = Math.max(1, Math.round(values.strings))
    const count = perString * strings
    if (!(values.driverOhms > 0)) {
      return { loadOhms: null, driverCount: count, sharePercent: null, arrayGainDb: null }
    }
    return {
      loadOhms: (values.driverOhms * perString) / strings,
      driverCount: count,
      sharePercent: 100 / count,
      // Identical drivers driven together: the power is shared but the radiating area and the
      // acoustic coupling make it back up again, so doubling the count is 3 dB at constant drive.
      arrayGainDb: 10 * Math.log10(count),
    }
  },
  note(values) {
    const load = (values.driverOhms * Math.max(1, Math.round(values.perString))) / Math.max(1, Math.round(values.strings))
    if (load < 2) {
      return 'Under two ohms is below what most amplifiers will drive. Check the amplifier before wiring this.'
    }
    return null
  },
}

/**
 * Damping factor, and what an output impedance costs in level.
 *
 * <p>The companion of the app's own output-impedance measurement, read the other way round: that
 * screen measures Zout and reports DF, and this one is for a published DF that has to be turned
 * back into an impedance before it means anything.</p>
 *
 * <p>The level loss is the figure worth having beside it, because a damping factor on its own sounds
 * like a quality rating and is really a divider: DF 20 is 0.41 dB lost into the load, DF 5 is
 * 1.58 dB, and the number only gets interesting under about ten.</p>
 */
export const dampingFactorCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'damping factor = Zload / Zout',
      'level lost = 20·log₁₀( Zload / (Zout + Zload) )',
    ],
    text: 'A damping factor sounds like a quality rating and is really a divider: the amplifier′s own output impedance is in series with the speaker, so some of the voltage is dropped across it. DF 20 costs 0.41 dB and DF 5 costs 1.58 dB, so the number only becomes interesting below about ten. The figure that matters more is the swing: because the level follows the load, a driver whose impedance runs from 4 to 8 Ω has its response shaped by that same divider.',
    source: 'The app′s own output-impedance measurement reports Zout directly; this card is for turning a published damping factor back into one.',
  },
  fields: [
    { id: 'loadOhms', symbol: 'RL', tone: 'blue', label: 'Load impedance', unit: 'Ω', default: 8, step: 'any', min: 0.1 },
    {
      id: 'outputOhms',
      symbol: 'Zo', tone: 'red',
      label: 'Output impedance',
      unit: 'Ω',
      default: 0.9,
      step: 'any',
      min: 0,
      help: 'The amplifier’s own source impedance, as the output-impedance measurement reports it.',
    },
  ],
  results: [
    { id: 'dampingFactor', tone: 'slate', label: 'Damping factor', format: 'fixed2', primary: true },
    { id: 'lossDb', tone: 'red', label: 'Level lost into the load', format: 'fixed3', unit: 'dB' },
    { id: 'swingDb', tone: 'blue', label: 'Swing over a 4 to 8 Ω range', format: 'fixed3', unit: 'dB' },
  ],
  evaluate(values) {
    const { loadOhms, outputOhms } = values
    if (!(loadOhms > 0)) return { dampingFactor: null, lossDb: null, swingDb: null }

    const lossAt = (ohms: number) => 20 * Math.log10(ohms / (outputOhms + ohms))
    return {
      dampingFactor: outputOhms > 0 ? loadOhms / outputOhms : null,
      lossDb: lossAt(loadOhms),
      // What a driver's own impedance curve does to the response: the level follows the load, so a
      // speaker swinging 4 to 8 ohms swings this much through a source impedance.
      swingDb: lossAt(8) - lossAt(4),
    }
  },
  note(values) {
    if (values.outputOhms === 0) {
      return 'An output impedance of zero is an infinite damping factor — a perfect voltage source, which nothing is.'
    }
    return null
  },
}

/**
 * An L-pad: two resistors that attenuate a driver while leaving the amplifier the load it expects.
 *
 * <p>That second half is what makes it an L-pad rather than a volume control. A plain series
 * resistor attenuates and <em>raises</em> what the amplifier sees; these two are sized so the pair
 * presents the same impedance as the driver alone, which is also why both have to change together
 * when the attenuation does.</p>
 *
 * <p>Both resistors carry real power and the series one carries most of it, which is the part people
 * get wrong: a 6 dB pad on a 50 W tweeter feed is a resistor dissipating tens of watts, not a
 * quarter-watt part.</p>
 */
export const lPadCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'k = 10^(−attenuation / 20)',
      'series R = Z × (1 − k)',
      'shunt R  = Z × k / (1 − k)',
      'the pair presents Z again: R_series + (R_shunt ∥ Z) = Z',
    ],
    text: 'Two resistors sized so the driver is attenuated while the amplifier — and the crossover above it — still see the impedance they were designed for. That second condition is what makes it an L-pad rather than a plain series resistor, which attenuates and raises the load at the same time. Both resistors carry real power and the series one carries most of it: 6 dB off a 50 W feed is a resistor dissipating over 20 W, not a quarter-watt part.',
  },
  fields: [
    { id: 'loadOhms', symbol: 'Z', tone: 'orange', label: 'Driver impedance', unit: 'Ω', default: 8, step: 'any', min: 0.1 },
    {
      id: 'attenuationDb',
      symbol: 'A', tone: 'slate',
      label: 'Attenuation',
      unit: 'dB',
      default: 3,
      step: 'any',
      min: 0,
      max: 40,
      help: 'How far down the driver should be. Three to six decibels is the usual tweeter trim.',
    },
    {
      id: 'inputW',
      symbol: 'P', tone: 'blue',
      label: 'Power into the pad',
      unit: 'W',
      default: 50,
      step: 'any',
      min: 0,
      help: 'So the two resistors can be rated. They carry real power, and the series one carries most of it.',
    },
  ],
  results: [
    { id: 'seriesOhms', tone: 'violet', label: 'Series resistor Rs', format: 'ohms', primary: true },
    { id: 'shuntOhms', tone: 'green', label: 'Shunt resistor Rp', format: 'ohms' },
    { id: 'seriesW', tone: 'violet', label: 'Series resistor dissipates', format: 'si', unit: 'W' },
    { id: 'shuntW', tone: 'green', label: 'Shunt resistor dissipates', format: 'si', unit: 'W' },
    {
      id: 'driverW',
      tone: 'orange',
      label: 'Driver receives',
      format: 'si',
      unit: 'W',
      help: 'The attenuation in power terms: the input power times 10^(−A/10). The three powers add up to what went in.',
    },
    { id: 'presentedOhms', tone: 'teal', label: 'Impedance the amplifier sees', format: 'ohms' },
  ],
  evaluate(values) {
    const { loadOhms, attenuationDb, inputW } = values
    if (!(loadOhms > 0) || !(attenuationDb >= 0)) {
      return {
        seriesOhms: null,
        shuntOhms: null,
        seriesW: null,
        shuntW: null,
        driverW: null,
        presentedOhms: null,
      }
    }

    // The voltage the driver is to keep, as a fraction of what arrives.
    const keep = Math.pow(10, -attenuationDb / 20)
    if (keep >= 1) {
      // No attenuation at all: no pad, rather than a zero-ohm series and an infinite shunt.
      return {
        seriesOhms: 0,
        shuntOhms: null,
        seriesW: 0,
        shuntW: 0,
        driverW: inputW,
        presentedOhms: loadOhms,
      }
    }

    const seriesOhms = loadOhms * (1 - keep)
    const shuntOhms = (loadOhms * keep) / (1 - keep)

    // The pad presents the load impedance, so the current through the series resistor is set by it.
    const totalCurrentSquared = inputW > 0 ? inputW / loadOhms : 0
    const shuntParallelLoad = (shuntOhms * loadOhms) / (shuntOhms + loadOhms)
    const seriesW = totalCurrentSquared * seriesOhms
    const shuntW = totalCurrentSquared * shuntParallelLoad * (shuntParallelLoad / shuntOhms)
    // Read the same way as the shunt's, off the voltage across the parallel pair, rather than as
    // what is left of the input: the three powers then agree because the arithmetic is right, and a
    // test can say so. Computed by subtraction it would agree by construction and say nothing.
    const driverW = totalCurrentSquared * shuntParallelLoad * (shuntParallelLoad / loadOhms)

    return {
      seriesOhms,
      shuntOhms,
      seriesW,
      shuntW,
      driverW,
      presentedOhms: seriesOhms + shuntParallelLoad,
    }
  },
  note(values) {
    if (values.attenuationDb === 0) return 'No attenuation means no pad: the driver connects straight through.'
    return null
  },
}

/** Re-exported so the catalogue's one import of this module covers the resonance helper too. */
export { resonanceCorners }
