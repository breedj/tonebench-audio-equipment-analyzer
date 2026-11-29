/**
 * Valve operating points, loads and supplies.
 *
 * <p>Nothing on the four reference sites covers any of this, and the one collection that did — MH
 * Audio — is dead and was read from a 2019 archive. So each formula here carries its source in its
 * own remarks rather than resting on "everybody knows", which is the least this section can do for
 * the next reader.</p>
 *
 * <p><b>These are design figures, not measurements.</b> A plate dissipation worked out from a
 * supply voltage assumes the valve is actually sitting where the arithmetic says, which is the thing
 * a meter is for; the card says so where it matters.</p>
 */
import type { Relation } from './solve/relation'
import type { CalculatorSpec } from './spec'

// ---------------------------------------------------------------------------------------------
// Output transformer
// ---------------------------------------------------------------------------------------------

/**
 * A transformer reflects impedance by the <em>square</em> of its turns ratio, which is the whole
 * card: `Zprimary = n²·Zsecondary`.
 *
 * <p>The squaring is what makes a speaker swap matter so much. A transformer designed to show
 * 5 kΩ to the valves with an 8 Ω speaker shows 2.5 kΩ with a 4 Ω one and 10 kΩ with a 16 Ω one —
 * and a push-pull pair run at twice its design load distorts and runs hot rather than simply going
 * quieter.</p>
 */
export const transformerRelation: Relation<string> = {
  id: 'opt-load',
  arity: 2,
  quantities: [
    { key: 'turnsRatio', label: 'Turns ratio', unit: '', positive: true },
    { key: 'primaryOhms', label: 'Primary impedance', unit: 'Ω', positive: true },
    { key: 'secondaryOhms', label: 'Secondary impedance', unit: 'Ω', positive: true },
  ],
  solvers: [
    {
      needs: ['turnsRatio', 'secondaryOhms'],
      formulas: { primaryOhms: 'Za = n² · Zs' },
      solve: (k) => ({ primaryOhms: k.turnsRatio! * k.turnsRatio! * k.secondaryOhms! }),
    },
    {
      needs: ['turnsRatio', 'primaryOhms'],
      formulas: { secondaryOhms: 'Zs = Za / n²' },
      solve: (k) => ({ secondaryOhms: k.primaryOhms! / (k.turnsRatio! * k.turnsRatio!) }),
    },
    {
      needs: ['primaryOhms', 'secondaryOhms'],
      formulas: { turnsRatio: 'n = √(Za / Zs)' },
      solve: (k) => ({ turnsRatio: Math.sqrt(k.primaryOhms! / k.secondaryOhms!) }),
    },
  ],
}

export const transformerCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'Zprimary = n² × Zsecondary',
      'n = √(Zprimary / Zsecondary)',
      'voltage steps down by n',
    ],
    text: 'A transformer reflects impedance by the square of its turns ratio, and that squaring is why a speaker swap matters so much more than it looks like it should. A transformer specified to show 5 kΩ to the valves with an 8 Ω speaker shows 2.5 kΩ with a 4 Ω one and 10 kΩ with a 16 Ω one. Run at half its design load a push-pull pair distorts and runs hot rather than simply going quieter.',
  },
  relation: transformerRelation,
  fields: [
    {
      id: 'turnsRatio',
      symbol: 'n', tone: 'slate',
      label: 'Turns ratio (n : 1)',
      default: Number.NaN,
      step: 'any',
      blankable: true,
      help: 'Primary turns to secondary turns. Clear a box to solve for it.',
    },
    {
      id: 'primaryOhms',
      symbol: 'Za', tone: 'red',
      label: 'Primary impedance',
      unit: 'Ω',
      default: 5000,
      step: 'any',
      blankable: true,
      help: 'The load the valves see, which is what the transformer is specified by.',
    },
    {
      id: 'secondaryOhms',
      symbol: 'Zs', tone: 'blue',
      label: 'Speaker on the secondary',
      unit: 'Ω',
      default: 8,
      step: 'any',
      blankable: true,
    },
  ],
  results: [
    { id: 'withFourOhms', tone: 'red', label: 'Primary with a 4 Ω speaker', format: 'ohms', primary: true },
    { id: 'withEightOhms', tone: 'red', label: 'Primary with an 8 Ω speaker', format: 'ohms' },
    { id: 'withSixteenOhms', tone: 'red', label: 'Primary with a 16 Ω speaker', format: 'ohms' },
    { id: 'voltageRatio', tone: 'slate', label: 'Voltage steps down by', format: 'fixed2', unit: '×' },
  ],
  evaluate(values) {
    const ratio = values.turnsRatio
    if (!Number.isFinite(ratio) || !(ratio > 0)) {
      return { withFourOhms: null, withEightOhms: null, withSixteenOhms: null, voltageRatio: null }
    }
    const squared = ratio * ratio
    return {
      withFourOhms: squared * 4,
      withEightOhms: squared * 8,
      withSixteenOhms: squared * 16,
      voltageRatio: ratio,
    }
  },
  note: () =>
    'Impedance goes as the square of the ratio, so halving the speaker impedance halves the load the valves see.',
}

// ---------------------------------------------------------------------------------------------
// Plate dissipation
// ---------------------------------------------------------------------------------------------

/**
 * What the plate is actually dissipating, against what the datasheet allows.
 *
 * <p>Plate volts times plate current, which is the whole formula — and the reason it is a card is
 * the percentage beside it. A valve run at its rated dissipation has no life in it; the figures
 * people actually design to are a proportion of the maximum, and that proportion is the number
 * nobody can do in their head while holding a meter.</p>
 *
 * <p>The screen is counted separately because it dissipates separately: a pentode's screen has its
 * own, much lower, rating and is the thing that fails first when a valve is run hard.</p>
 */
export const plateDissipationCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'plate dissipation = Va × Ia',
      'screen dissipation = Va × Ig2',
      'cathode current = Ia + Ig2',
    ],
    text: 'Plate volts across the valve times the current through it. The voltage wanted is plate to cathode, which is the supply less whatever the cathode sits at — on a cathode-biased stage that is several volts and worth subtracting. The screen is counted separately because it dissipates separately and has its own, much lower, rating: it is usually what fails first when a valve is run hard.',
    source: 'A design figure. What the valve is really doing is a meter reading rather than an arithmetic one.',
  },
  fields: [
    {
      id: 'plateV',
      symbol: 'Va', tone: 'slate',
      label: 'Plate to cathode',
      unit: 'V',
      default: 250,
      step: 'any',
      min: 0,
      help: 'The voltage across the valve itself, which is the supply less whatever the cathode sits at.',
    },
    { id: 'plateMa', symbol: 'Ia', tone: 'orange', label: 'Plate current', unit: 'mA', default: 48, step: 'any', min: 0 },
    {
      id: 'maxPlateW',
      symbol: 'Pmax', tone: 'red',
      label: 'Rated plate dissipation',
      unit: 'W',
      default: 12,
      step: 'any',
      min: 0.1,
      help: 'From the datasheet. An EL84 is 12 W, an EL34 25 W, a 6V6 14 W.',
    },
    {
      id: 'screenMa',
      symbol: 'Ig2', tone: 'blue',
      label: 'Screen current',
      unit: 'mA',
      default: Number.NaN,
      step: 'any',
      min: 0,
      blankable: true,
      help: 'For a pentode. The screen has its own, much lower rating and is what fails first.',
    },
  ],
  results: [
    { id: 'plateW', tone: 'red', label: 'Plate dissipation', format: 'si', unit: 'W', primary: true },
    { id: 'percentOfMax', tone: 'red', label: 'Of the rated maximum', format: 'percent' },
    { id: 'screenW', tone: 'blue', label: 'Screen dissipation', format: 'si', unit: 'W' },
    { id: 'cathodeMa', tone: 'orange', label: 'Total cathode current', format: 'fixed2', unit: 'mA' },
  ],
  evaluate(values) {
    const { plateV, plateMa, maxPlateW, screenMa } = values
    const plateW = plateV * (plateMa / 1000)
    const screen = Number.isFinite(screenMa) ? screenMa : 0
    return {
      plateW,
      percentOfMax: maxPlateW > 0 ? (plateW / maxPlateW) * 100 : null,
      screenW: Number.isFinite(screenMa) ? plateV * (screen / 1000) : null,
      cathodeMa: plateMa + screen,
    }
  },
  note(values) {
    const plateW = values.plateV * (values.plateMa / 1000)
    if (values.maxPlateW > 0 && plateW > values.maxPlateW) {
      return 'Past the rated dissipation. The valve will run red and will not last.'
    }
    if (values.maxPlateW > 0 && plateW > 0.9 * values.maxPlateW) {
      return 'Over ninety per cent of the rating, which is as hard as a valve is usually run.'
    }
    return 'A design figure. What the valve is really doing is a meter reading, not an arithmetic one.'
  },
}

// ---------------------------------------------------------------------------------------------
// Cathode bias
// ---------------------------------------------------------------------------------------------

/**
 * The cathode resistor that biases a valve, and the bypass capacitor that keeps it from degenerating
 * the signal.
 *
 * <p>`Rk = Vk / Ik`, with Ik the <em>cathode</em> current — plate plus screen, not plate alone. On a
 * pentode run hard the screen can be several milliamps, and leaving it out biases the valve hotter
 * than intended, which is the mistake this card exists to prevent.</p>
 *
 * <p>The bypass capacitor is sized against the resistor it is across, so its corner is `1/(2πRkC)`.
 * Left unbypassed the resistor is local feedback, which is sometimes exactly what is wanted — the
 * card reports the corner rather than insisting on one.</p>
 */
export const cathodeBiasCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'Rk = Vbias / Ik,   where Ik = Ia + Ig2',
      'Pk = Vbias × Ik',
      'bypass corner = 1 / (2π Rk C)',
    ],
    text: 'The cathode resistor lifts the cathode above the grid, which biases the valve. The current through it is the cathode current — plate plus screen, not plate alone — and leaving the screen out picks a resistor about ten per cent too high, which biases the valve cold. The bypass capacitor works against that resistor, so its corner needs to be well below the lowest frequency of interest; left unbypassed the resistor is local feedback, which lowers the gain and the distortion with it.',
  },
  fields: [
    {
      id: 'biasV',
      symbol: 'Vk', tone: 'violet',
      label: 'Bias wanted',
      unit: 'V',
      default: 12,
      step: 'any',
      min: 0,
      help: 'The grid-to-cathode voltage, as a magnitude. The cathode sits this far above the grid.',
    },
    { id: 'plateMa', symbol: 'Ia', tone: 'orange', label: 'Plate current', unit: 'mA', default: 48, step: 'any', min: 0 },
    {
      id: 'screenMa',
      symbol: 'Ig2', tone: 'orange',
      label: 'Screen current',
      unit: 'mA',
      default: 5,
      step: 'any',
      min: 0,
      help: 'Counts toward the cathode current too. Leave it at zero for a triode.',
    },
    {
      id: 'bypassUf',
      symbol: 'Ck', tone: 'blue',
      label: 'Bypass capacitor',
      unit: 'µF',
      default: 100,
      step: 'any',
      min: 0,
      blankable: true,
      help: 'Leave it empty for an unbypassed cathode, which is local feedback rather than a fault.',
    },
  ],
  results: [
    { id: 'cathodeOhms', tone: 'red', label: 'Cathode resistor', format: 'ohms', primary: true },
    { id: 'cathodeW', tone: 'red', label: 'It dissipates', format: 'si', unit: 'W' },
    { id: 'ratedW', tone: 'amber', label: 'Rate it at least', format: 'si', unit: 'W' },
    { id: 'bypassCornerHz', tone: 'blue', label: 'Bypass corner', format: 'hz' },
  ],
  evaluate(values) {
    const { biasV, plateMa, screenMa, bypassUf } = values
    const cathodeA = (plateMa + screenMa) / 1000
    if (!(cathodeA > 0)) {
      return { cathodeOhms: null, cathodeW: null, ratedW: null, bypassCornerHz: null }
    }
    const ohms = biasV / cathodeA
    const watts = biasV * cathodeA
    return {
      cathodeOhms: ohms,
      cathodeW: watts,
      // Twice the dissipation is the usual derating for a part that runs hot and lives for years.
      ratedW: watts * 2,
      bypassCornerHz:
        Number.isFinite(bypassUf) && bypassUf > 0 && ohms > 0
          ? 1 / (2 * Math.PI * ohms * bypassUf * 1e-6)
          : null,
    }
  },
  refusal(values) {
    if (!(values.plateMa + values.screenMa > 0)) {
      return 'With no cathode current there is nothing to bias — the resistor would drop no voltage.'
    }
    return null
  },
  note(values) {
    if (!Number.isFinite(values.bypassUf) || values.bypassUf === 0) {
      return 'Unbypassed: the cathode resistor is local feedback, which lowers the gain and the distortion with it.'
    }
    return null
  },
}

// ---------------------------------------------------------------------------------------------
// Power supply smoothing
// ---------------------------------------------------------------------------------------------

/**
 * How much ripple a reservoir capacitor leaves on the supply.
 *
 * <p>The standard approximation `Vpp = I / (f · C)`, which treats the capacitor as discharging at
 * constant current between refills. It is pessimistic by ten or twenty per cent on a real supply —
 * the capacitor is only discharging for most of the cycle, not all of it — and that is the right
 * direction for a figure somebody is going to design around.</p>
 *
 * <p><b>The ripple frequency is twice the mains on a full-wave rectifier and equal to it on a
 * half-wave one</b>, which is a factor of two in the answer and the commonest thing to get wrong.
 * In Europe that is 100 Hz and 50 Hz respectively.</p>
 */
export const psuRippleCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'ripple frequency = mains × 2 (full wave) or × 1 (half wave)',
      'Vpp = I / (f × C)',
      'Vrms ≈ Vpp / (2√3)',
    ],
    text: 'The reservoir capacitor is refilled once per ripple cycle and discharges into the load between refills, so the ripple is the charge drawn divided by the capacitance. Doubling the capacitor halves the ripple. The ripple frequency is twice the mains on a full-wave rectifier and equal to it on a half-wave one — in Europe 100 Hz and 50 Hz — which is a factor of two in the answer and the commonest thing to get wrong.',
    source: 'A constant-current approximation, so it reads ten or twenty per cent high. That is the safe direction to design a supply in.',
  },
  fields: [
    { id: 'loadMa', symbol: 'I', tone: 'orange', label: 'Load current', unit: 'mA', default: 100, step: 'any', min: 0 },
    { id: 'capacitanceUf', symbol: 'C', tone: 'blue', label: 'Reservoir capacitor', unit: 'µF', default: 47, step: 'any', min: 0.1 },
    { id: 'mainsHz', symbol: 'f', tone: 'slate', label: 'Mains frequency', unit: 'Hz', default: 50, step: 'any', min: 1 },
    {
      id: 'rectifierIndex',
      label: 'Rectifier',
      default: 0,
      options: [
        { value: 0, label: 'Full wave (ripple at twice the mains)' },
        { value: 1, label: 'Half wave (ripple at the mains frequency)' },
      ],
    },
  ],
  results: [
    { id: 'ripplePp', tone: 'violet', label: 'Ripple, peak to peak', format: 'si', unit: 'V', primary: true },
    { id: 'rippleRms', tone: 'violet', label: 'Ripple, rms', format: 'si', unit: 'V' },
    { id: 'rippleHz', tone: 'blue', label: 'At a frequency of', format: 'hz' },
    { id: 'forHalfTheRippleUf', tone: 'blue', label: 'For half this ripple', format: 'fixed1', unit: 'µF' },
  ],
  evaluate(values) {
    const { loadMa, capacitanceUf, mainsHz } = values
    const rippleHz = mainsHz * (Math.round(values.rectifierIndex) === 1 ? 1 : 2)
    if (!(capacitanceUf > 0) || !(rippleHz > 0)) {
      return { ripplePp: null, rippleRms: null, rippleHz: null, forHalfTheRippleUf: null }
    }
    const ripplePp = loadMa / 1000 / (rippleHz * capacitanceUf * 1e-6)
    return {
      ripplePp,
      // A sawtooth's rms is its peak-to-peak over two root three.
      rippleRms: ripplePp / (2 * Math.sqrt(3)),
      rippleHz,
      forHalfTheRippleUf: capacitanceUf * 2,
    }
  },
  note: () =>
    'A constant-current approximation, so it reads ten or twenty per cent high — which is the safe direction to design in.',
}

// ---------------------------------------------------------------------------------------------
// Filament dropping resistor
// ---------------------------------------------------------------------------------------------

/**
 * The series resistor that runs a heater from a supply higher than it wants.
 *
 * <p>Plain Ohm's law, and a card of its own for the dissipation: the resistor carries the whole
 * heater current, so dropping a few volts at an amp is several watts in a part that has to live
 * inside a hot chassis for years. Twice the computed dissipation is the usual rating, and even that
 * wants air round it.</p>
 */
export const filamentCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'R = (Vsupply − Vheater) / Iheater',
      'P = (Vsupply − Vheater) × Iheater',
    ],
    text: 'Plain Ohm′s law on the voltage that has to be got rid of. It is a card of its own because of the dissipation: the resistor carries the whole heater current, so dropping 6.3 V at 0.76 A is nearly five watts in a part that has to live inside a hot chassis for the life of the amplifier. Rate it at twice the computed figure and give it air.',
  },
  fields: [
    { id: 'supplyV', symbol: 'Vs', tone: 'slate', label: 'Supply', unit: 'V', default: 12.6, step: 'any', min: 0 },
    { id: 'heaterV', symbol: 'Vh', tone: 'amber', label: 'Heater wants', unit: 'V', default: 6.3, step: 'any', min: 0 },
    {
      id: 'heaterA',
      symbol: 'Ih', tone: 'orange',
      label: 'Heater current',
      unit: 'A',
      default: 0.76,
      step: 'any',
      min: 0.001,
      help: 'From the datasheet, times however many valves share the resistor. An EL84 is 0.76 A.',
    },
  ],
  results: [
    { id: 'droppingOhms', tone: 'red', label: 'Dropping resistor', format: 'ohms', primary: true },
    { id: 'dissipationW', tone: 'red', label: 'It dissipates', format: 'si', unit: 'W' },
    { id: 'ratedW', tone: 'amber', label: 'Rate it at least', format: 'si', unit: 'W' },
    { id: 'droppedV', tone: 'slate', label: 'Voltage across it', format: 'fixed2', unit: 'V' },
  ],
  evaluate(values) {
    const { supplyV, heaterV, heaterA } = values
    const dropped = supplyV - heaterV
    if (!(heaterA > 0) || dropped < 0) {
      return { droppingOhms: null, dissipationW: null, ratedW: null, droppedV: null }
    }
    const watts = dropped * heaterA
    return {
      droppingOhms: dropped / heaterA,
      dissipationW: watts,
      ratedW: watts * 2,
      droppedV: dropped,
    }
  },
  refusal(values) {
    if (values.supplyV < values.heaterV) {
      return 'The supply is below what the heater wants, so no series resistor will do it.'
    }
    return null
  },
  note: () =>
    'The resistor runs hot and runs for the life of the amplifier. Rate it at twice the dissipation and give it air.',
}
