/**
 * Volts, amps, ohms and what they do together.
 *
 * <p>Ohm's law is the second of the four Joost named, and it is the archetype of the "any two of N"
 * shape: four quantities, six pairs, and every pair a legitimate question. It is declared as a
 * `Relation` of one-step solvers rather than six closed forms, so `relation.test.ts`'s own
 * completeness audit walks all six pairs from one reference tuple — see `solve/relation.ts`.</p>
 *
 * <p><b>Watch for redundant quantities when adding a relation here.</b> Two quantities that
 * determine each other make a pair that cannot be solved, and the completeness audit will say so:
 * that is why the time constant's relation is R, C and the corner with τ as a <em>result</em>, and
 * not all four. The audit refusing a design is the audit working.</p>
 */
import type { Relation } from './solve/relation'
import type { CalcField, CalculatorSpec, CalcValues } from './spec'

/**
 * V, I, R and P, as six one-step solvers that chain.
 *
 * <p><b>Every quantity is `positive`</b>, and that is a decision rather than an oversight. Signed
 * current is meaningful in a circuit and is not meaningful <em>here</em>: this calculator answers
 * magnitudes, and `V = sqrt(PR)` loses the sign anyway, so a relation that admitted negatives would
 * answer one of its six pairs differently from the other five. A reader wanting a direction knows
 * which way their current runs.</p>
 */
export const ohmsLawRelation: Relation<string> = {
  id: 'ohms-law',
  arity: 2,
  quantities: [
    { key: 'voltageV', label: 'Voltage', unit: 'V', positive: true },
    { key: 'currentA', label: 'Current', unit: 'A', positive: true },
    { key: 'resistanceOhms', label: 'Resistance', unit: 'Ω', positive: true },
    { key: 'powerW', label: 'Power', unit: 'W', positive: true },
  ],
  solvers: [
    {
      // Two lines, each marked on its own: given V and R this step is reached a pass later and
      // adds only P, so marking its resistance line too would claim a figure the reader typed.
      needs: ['voltageV', 'currentA'],
      formulas: { resistanceOhms: 'R = V / I', powerW: 'P = V · I' },
      solve: (k) => ({
        resistanceOhms: k.voltageV! / k.currentA!,
        powerW: k.voltageV! * k.currentA!,
      }),
    },
    {
      needs: ['voltageV', 'resistanceOhms'],
      formulas: { currentA: 'I = V / R' },
      solve: (k) => ({ currentA: k.voltageV! / k.resistanceOhms! }),
    },
    {
      needs: ['currentA', 'resistanceOhms'],
      formulas: { voltageV: 'V = I · R' },
      solve: (k) => ({ voltageV: k.currentA! * k.resistanceOhms! }),
    },
    {
      needs: ['powerW', 'voltageV'],
      formulas: { currentA: 'I = P / V' },
      solve: (k) => ({ currentA: k.powerW! / k.voltageV! }),
    },
    {
      needs: ['powerW', 'currentA'],
      formulas: { voltageV: 'V = P / I' },
      solve: (k) => ({ voltageV: k.powerW! / k.currentA! }),
    },
    {
      needs: ['powerW', 'resistanceOhms'],
      formulas: { voltageV: 'V = √(P · R)' },
      solve: (k) => ({ voltageV: Math.sqrt(k.powerW! * k.resistanceOhms!) }),
    },
  ],
}

export const ohmsLawCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'V = I × R',
      'P = V × I = I²R = V²/R',
      'V = √(P × R)',
      'dBV = 20·log₁₀(V)',
    ],
    text: 'Four quantities with two relations between them, so any two of them fix the other two. The last line is the one a bench reaches for most often: it is how a wanted power into a known load becomes the voltage to set on the generator — 1 W into 8 Ω is 2.828 V, which is 9.03 dBV.',
    source: 'Magnitudes only. Every quantity here is taken as positive, because √(PR) loses the sign anyway and a signed answer from one pair and not the others would be worse than none.',
  },
  relation: ohmsLawRelation,
  fields: [
    {
      id: 'voltageV',
      symbol: 'V', tone: 'blue',
      label: 'Voltage',
      unit: 'V',
      // Empty, so the calculator opens on the question a bench asks most: this many watts into
      // this load is what voltage (2026-12-21). With a default here as well it opened holding three
      // figures, and typing a power solved for the resistance.
      default: Number.NaN,
      step: 'any',
      blankable: true,
      help: 'Across the resistance. Clear a box to solve for it.',
      units: [
        { label: 'V', fromBase: (v) => v, toBase: (v) => v },
        { label: 'mV', fromBase: (v) => v * 1000, toBase: (v) => v / 1000 },
        { label: 'dBV', fromBase: (v) => (v > 0 ? 20 * Math.log10(v) : Number.NaN), toBase: (dbv) => 10 ** (dbv / 20) },
      ],
    },
    {
      id: 'currentA',
      symbol: 'I', tone: 'orange',
      label: 'Current',
      unit: 'A',
      default: Number.NaN,
      step: 'any',
      blankable: true,
      help: 'Through the resistance, in amps.',
    },
    {
      id: 'resistanceOhms',
      symbol: 'R', tone: 'green',
      label: 'Resistance',
      unit: 'Ω',
      default: 8,
      step: 'any',
      blankable: true,
      help: 'In ohms.',
    },
    {
      id: 'powerW',
      symbol: 'P', tone: 'red',
      label: 'Power',
      unit: 'W',
      default: 1,
      step: 'any',
      blankable: true,
      help: 'Dissipated in the resistance, in watts.',
    },
  ],
  // The boxes are the answer; this is the one reading worth having beside them that no box holds.
  results: [{ id: 'dbv', tone: 'blue', label: 'Voltage as a level', format: 'fixed2', unit: 'dBV' }],
  evaluate(values) {
    const voltage = values.voltageV
    return { dbv: Number.isFinite(voltage) && voltage > 0 ? 20 * Math.log10(voltage) : null }
  },
}

// ---------------------------------------------------------------------------------------------
// Resistors together
// ---------------------------------------------------------------------------------------------

/** How many resistors the series/parallel card offers. */
export const RESISTOR_SLOTS = 6

/**
 * A tone per resistor slot, so the figure can draw each one in its own box's colour.
 *
 * <p>Six slots and six tones, so no two resistors in one set share a colour — which is the whole
 * use of them: the figure draws however many are filled in, and a reader matches a drawn element
 * to the box it came from by its hue. Chosen clear of the other electrical calculators' habits
 * where it was free to be, and starting violet and amber because that is what the design draws.</p>
 */
export const RESISTOR_TONES = Object.freeze([
  'violet',
  'amber',
  'teal',
  'pink',
  'cyan',
  'indigo',
] as const)

/**
 * Which wiring is selected.
 *
 * <p>One predicate rather than two readings of `modeIndex`: the label names a wiring and the
 * arithmetic computes one, and two spellings of that test is how a card comes to say series while
 * computing parallel.</p>
 */
function isParallel(values: CalcValues): boolean {
  return Math.round(values.modeIndex) === 1
}

export const seriesParallelCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'series:   R = R₁ + R₂ + …',
      'parallel: 1/R = 1/R₁ + 1/R₂ + …',
    ],
    text: 'In series the resistances add; in parallel their reciprocals do, so the result is always smaller than the smallest one in the set. Two equal resistances in parallel are half of one, which is why two 8 Ω drivers across an amplifier present 4 Ω. Unequal values are where the intuition fails: 100 kΩ across 10 kΩ is 9.09 kΩ, dominated almost entirely by the smaller.',
  },
  fields: [
    ...Array.from({ length: RESISTOR_SLOTS }, (_, index): CalcField => ({
      id: `r${index + 1}Ohms`,
      symbol: `R${index + 1}`,
      tone: RESISTOR_TONES[index % RESISTOR_TONES.length],
      label: `R${index + 1}`,
      unit: 'Ω',
      default: index < 2 ? 8 : Number.NaN,
      step: 'any',
      blankable: true,
      help: index < 2 ? 'Leave a box empty to leave that resistor out.' : undefined,
    })),
    {
      id: 'modeIndex',
      label: 'Connected in',
      default: 1,
      options: [
        { value: 0, label: 'Series' },
        { value: 1, label: 'Parallel' },
      ],
    },
  ],
  results: [
    { id: 'equivalentOhms', tone: 'slate', label: 'Equivalent resistance', format: 'ohms', primary: true },
    { id: 'counted', tone: 'slate', label: 'Resistors counted', format: 'int' },
    {
      // The contrast is the content, which is why the label follows the mode rather than naming one
      // wiring: in parallel the other way is series, and in series it is parallel. Named statically
      // it would duplicate the primary answer under a heading that contradicts it.
      id: 'alternativeOhms',
      tone: 'slate',
      label: (values) => (isParallel(values) ? 'If in series instead' : 'If in parallel instead'),
      format: 'ohms',
      help: 'What the same set would come to wired the other way, which is the whole of what the two wirings differ by.',
    },
  ],
  evaluate(values) {
    const resistors = Array.from({ length: RESISTOR_SLOTS }, (_, index) => values[`r${index + 1}Ohms`])
      .filter((ohms) => Number.isFinite(ohms) && ohms > 0)

    if (resistors.length === 0) return { equivalentOhms: null, counted: 0, alternativeOhms: null }

    const series = resistors.reduce((total, ohms) => total + ohms, 0)
    const parallel = 1 / resistors.reduce((total, ohms) => total + 1 / ohms, 0)
    const wantsParallel = isParallel(values)

    return {
      equivalentOhms: wantsParallel ? parallel : series,
      counted: resistors.length,
      alternativeOhms: wantsParallel ? series : parallel,
    }
  },
  refusal(values) {
    const any = Array.from({ length: RESISTOR_SLOTS }, (_, index) => values[`r${index + 1}Ohms`]).some(
      (ohms) => Number.isFinite(ohms) && ohms > 0,
    )
    return any ? null : 'Enter at least one resistance, greater than zero.'
  },
}

// ---------------------------------------------------------------------------------------------
// Voltage divider
// ---------------------------------------------------------------------------------------------

/**
 * Two resistors and whatever is hanging off the middle of them.
 *
 * <p><b>The load is the point of the card.</b> The unloaded ratio is one line of arithmetic nobody
 * needs a calculator for; what catches people is that the thing being driven is in parallel with the
 * lower resistor, so a divider feeding a 10 kΩ input from 100 kΩ resistors is several decibels down
 * on what it was designed for. The card reports both, and the difference between them.</p>
 *
 * <p>A load of zero means nothing is connected rather than a short, which is the reading a blank box
 * wants: a divider with no load is the ordinary case, and an actual short is not a question anybody
 * brings to this.</p>
 */
export const voltageDividerCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'unloaded: Vout = Vin × R2 / (R1 + R2)',
      'loaded:   R2′ = R2 ∥ RL,  Vout = Vin × R2′ / (R1 + R2′)',
      'output impedance = R1 ∥ R2',
      'attenuation = 20·log₁₀(Vout / Vin)',
    ],
    text: 'The unloaded ratio is the easy half. What catches people is that whatever the divider feeds sits in parallel with the lower resistor, so the real output is lower than the design — and by how much depends on the load against the divider′s own output impedance. A divider feeding an input ten times its own output impedance loses about 0.8 dB; one feeding an equal impedance loses 6 dB.',
  },
  fields: [
    { id: 'inputV', symbol: 'Vin', tone: 'blue', label: 'Input', unit: 'V', default: 10, step: 'any' },
    { id: 'seriesOhms', symbol: 'R1', tone: 'violet', label: 'Series R (top)', unit: 'Ω', default: 9000, step: 'any', min: 0 },
    { id: 'shuntOhms', symbol: 'R2', tone: 'green', label: 'Shunt R (bottom)', unit: 'Ω', default: 1000, step: 'any', min: 0 },
    {
      id: 'loadOhms',
      symbol: 'RL', tone: 'orange',
      label: 'Load on the output',
      unit: 'Ω',
      default: Number.NaN,
      step: 'any',
      min: 0,
      blankable: true,
      help: 'The input impedance of whatever the divider feeds. Leave it empty for the unloaded figure alone.',
    },
  ],
  results: [
    { id: 'outputV', tone: 'teal', label: 'Output', format: 'si', unit: 'V', primary: true },
    { id: 'unloadedV', tone: 'teal', label: 'Unloaded output', format: 'si', unit: 'V' },
    { id: 'attenuationDb', tone: 'violet', label: 'Attenuation', format: 'fixed2', unit: 'dB' },
    { id: 'loadingLossDb', tone: 'orange', label: 'Lost to the load', format: 'fixed2', unit: 'dB' },
    { id: 'outputOhms', tone: 'cyan', label: 'Output impedance', format: 'ohms' },
  ],
  evaluate(values) {
    const { inputV, seriesOhms, shuntOhms, loadOhms } = values
    const total = seriesOhms + shuntOhms
    if (!(total > 0)) {
      return {
        outputV: null,
        unloadedV: null,
        attenuationDb: null,
        loadingLossDb: null,
        outputOhms: null,
      }
    }

    const unloadedV = inputV * (shuntOhms / total)
    const loaded = Number.isFinite(loadOhms) && loadOhms > 0
    // The load sits across the shunt resistor, so the two are in parallel.
    const effectiveShunt = loaded ? 1 / (1 / shuntOhms + 1 / loadOhms) : shuntOhms
    const outputV = inputV * (effectiveShunt / (seriesOhms + effectiveShunt))

    return {
      outputV,
      unloadedV,
      attenuationDb: inputV > 0 && outputV > 0 ? 20 * Math.log10(outputV / inputV) : null,
      loadingLossDb: loaded && unloadedV > 0 && outputV > 0 ? 20 * Math.log10(outputV / unloadedV) : null,
      // What the divider looks like back from its own output: the two resistors in parallel.
      outputOhms: 1 / (1 / Math.max(seriesOhms, 1e-12) + 1 / Math.max(shuntOhms, 1e-12)),
    }
  },
  refusal(values) {
    if (!(values.seriesOhms + values.shuntOhms > 0)) {
      return 'Both resistances are zero, which is a piece of wire rather than a divider.'
    }
    return null
  },
}

// ---------------------------------------------------------------------------------------------
// Reactance and impedance
// ---------------------------------------------------------------------------------------------

/**
 * What a capacitor, an inductor and a resistance in series come to at one frequency.
 *
 * <p>A blank or zero capacitor means <em>no capacitor</em> rather than one of no value, and the same
 * for the inductor. That is the only reading that makes the card usable for the two things it is
 * mostly opened for — a coupling capacitor on its own, a crossover coil on its own — and the other
 * reading (zero farads is an open circuit, infinite reactance) would make the common case refuse.</p>
 */
export const reactanceCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'Xc = 1 / (2πfC)',
      'Xl = 2πfL',
      'X = Xl − Xc',
      '|Z| = √(R² + X²),   phase = atan2(X, R)',
      'series resonance: f = 1 / (2π√(LC))',
    ],
    text: 'A capacitor′s reactance falls with frequency and an inductor′s rises, and they are of opposite sign, so in series they subtract. Where they cancel exactly the impedance collapses to the series resistance and the phase passes through zero — that is the resonance. The phase is taken with atan2 rather than a plain arctangent so a purely reactive network still answers ±90° instead of dividing by a zero resistance.',
  },
  fields: [
    { id: 'freqHz', symbol: 'f', tone: 'slate', label: 'Frequency', unit: 'Hz', default: 1000, step: 'any', min: 1e-6 },
    {
      id: 'capacitanceUf',
      symbol: 'C', tone: 'blue',
      label: 'Capacitance',
      unit: 'µF',
      default: 1,
      step: 'any',
      min: 0,
      blankable: true,
      help: 'Leave it empty, or zero, for no capacitor at all.',
    },
    {
      id: 'inductanceMh',
      symbol: 'L', tone: 'orange',
      label: 'Inductance',
      unit: 'mH',
      default: Number.NaN,
      step: 'any',
      min: 0,
      blankable: true,
      help: 'Leave it empty, or zero, for no inductor at all.',
    },
    { id: 'resistanceOhms', symbol: 'R', tone: 'green', label: 'Series resistance', unit: 'Ω', default: 0, step: 'any', min: 0 },
  ],
  results: [
    { id: 'magnitudeOhms', tone: 'violet', label: 'Impedance |Z|', format: 'ohms', primary: true },
    { id: 'phaseDeg', tone: 'violet', label: 'Phase', format: 'fixed2', unit: '°' },
    { id: 'xcOhms', tone: 'blue', label: 'Capacitive reactance', format: 'ohms' },
    { id: 'xlOhms', tone: 'orange', label: 'Inductive reactance', format: 'ohms' },
    { id: 'resonanceHz', tone: 'teal', label: 'Series resonance', format: 'hz' },
  ],
  evaluate(values) {
    const { freqHz, resistanceOhms } = values
    const farads = Number.isFinite(values.capacitanceUf) ? values.capacitanceUf * 1e-6 : 0
    const henries = Number.isFinite(values.inductanceMh) ? values.inductanceMh * 1e-3 : 0
    const omega = 2 * Math.PI * freqHz

    const xc = farads > 0 ? 1 / (omega * farads) : 0
    const xl = henries > 0 ? omega * henries : 0
    const reactance = xl - xc
    const magnitude = Math.hypot(resistanceOhms, reactance)

    return {
      magnitudeOhms: magnitude,
      // atan2 rather than atan, so a purely reactive network still answers ±90 rather than dividing
      // by a zero resistance.
      phaseDeg: (Math.atan2(reactance, resistanceOhms) * 180) / Math.PI,
      xcOhms: farads > 0 ? xc : null,
      xlOhms: henries > 0 ? xl : null,
      resonanceHz: farads > 0 && henries > 0 ? 1 / (2 * Math.PI * Math.sqrt(henries * farads)) : null,
    }
  },
  note(values) {
    const hasC = Number.isFinite(values.capacitanceUf) && values.capacitanceUf > 0
    const hasL = Number.isFinite(values.inductanceMh) && values.inductanceMh > 0
    if (!hasC && !hasL) {
      return 'With neither a capacitor nor an inductor this is just the series resistance.'
    }
    return null
  },
  refusal(values) {
    if (!(values.freqHz > 0)) return 'A reactance needs a frequency greater than zero.'
    return null
  },
}

// ---------------------------------------------------------------------------------------------
// Time constant
// ---------------------------------------------------------------------------------------------

/**
 * R, C and the corner they make — and τ as a reading rather than a quantity.
 *
 * <p>τ is <em>not</em> a fourth quantity here, and that is the completeness audit doing its job: τ
 * and the corner determine each other, so a reader filling in those two would leave R and C both
 * unknown and the relation would have a pair it could not solve. With three quantities every pair is
 * answerable, and τ is reported beside them.</p>
 */
export const timeConstantRelation: Relation<string> = {
  id: 'time-constant',
  arity: 2,
  quantities: [
    { key: 'resistanceOhms', label: 'Resistance', unit: 'Ω', positive: true },
    { key: 'capacitanceUf', label: 'Capacitance', unit: 'µF', positive: true },
    { key: 'cornerHz', label: 'Corner frequency', unit: 'Hz', positive: true },
  ],
  solvers: [
    {
      // Written in farads, as the relation is: the 1e-6 below is the box's own unit rather than part
      // of the arithmetic, and the caption beside it says µF.
      needs: ['resistanceOhms', 'capacitanceUf'],
      formulas: { cornerHz: 'fc = 1 / (2π · R · C)' },
      solve: (k) => ({ cornerHz: 1 / (2 * Math.PI * k.resistanceOhms! * k.capacitanceUf! * 1e-6) }),
    },
    {
      needs: ['resistanceOhms', 'cornerHz'],
      formulas: { capacitanceUf: 'C = 1 / (2π · R · fc)' },
      solve: (k) => ({ capacitanceUf: 1e6 / (2 * Math.PI * k.resistanceOhms! * k.cornerHz!) }),
    },
    {
      needs: ['capacitanceUf', 'cornerHz'],
      formulas: { resistanceOhms: 'R = 1 / (2π · C · fc)' },
      solve: (k) => ({ resistanceOhms: 1 / (2 * Math.PI * k.capacitanceUf! * 1e-6 * k.cornerHz!) }),
    },
  ],
}

export const timeConstantCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'τ = R × C',
      'corner frequency f = 1 / (2πRC)',
      '10 % to 90 % rise = ln(9) × τ ≈ 2.2 τ',
      'same corner as an RL: L = R / (2πf)',
    ],
    text: 'One resistor and one capacitor make one pole: 6 dB per octave past the corner, where the output is 3.01 dB down and shifted 45°. The time constant and the corner are two ways of saying the same thing — one in the time domain and one in frequency — which is why only two of the three quantities here can be independent.',
    source: 'The 2.2 is ln(9), the time a single exponential takes to go from a tenth to nine tenths of its final value.',
  },
  relation: timeConstantRelation,
  fields: [
    {
      id: 'resistanceOhms',
      symbol: 'R', tone: 'violet',
      label: 'Resistance',
      unit: 'Ω',
      default: 100000,
      step: 'any',
      blankable: true,
      help: 'Clear a box to solve for it. For a coupling capacitor this is the next stage’s grid resistor.',
    },
    { id: 'capacitanceUf', symbol: 'C', tone: 'blue', label: 'Capacitance', unit: 'µF', default: 0.1, step: 'any', blankable: true },
    { id: 'cornerHz', symbol: 'fc', tone: 'teal', label: 'Corner frequency', unit: 'Hz', default: Number.NaN, step: 'any', blankable: true },
  ],
  results: [
    { id: 'tauS', tone: 'violet', label: 'Time constant τ', format: 'si', unit: 's', primary: true },
    { id: 'riseTimeS', tone: 'amber', label: '10 % to 90 % rise', format: 'si', unit: 's' },
    { id: 'inductanceH', tone: 'orange', label: 'Same corner as an RL', format: 'henries' },
  ],
  evaluate(values) {
    const { resistanceOhms, capacitanceUf, cornerHz } = values
    const tau =
      Number.isFinite(resistanceOhms) && Number.isFinite(capacitanceUf)
        ? resistanceOhms * capacitanceUf * 1e-6
        : null
    return {
      tauS: tau,
      // The classic 2.2·RC: ln(9) of a single pole's exponential.
      riseTimeS: tau === null ? null : Math.log(9) * tau,
      // In henries rather than millihenries: an audio corner on an ordinary resistance wants
      // whole henries, and `formatInductance` is the app's own scaling for them.
      inductanceH:
        Number.isFinite(resistanceOhms) && Number.isFinite(cornerHz) && cornerHz > 0
          ? resistanceOhms / (2 * Math.PI * cornerHz)
          : null,
    }
  },
  note: () =>
    'One pole: 6 dB per octave past the corner, where the output is 3.01 dB down and 45° shifted.',
}

// ---------------------------------------------------------------------------------------------
// Q and bandwidth
// ---------------------------------------------------------------------------------------------

/**
 * A resonance's Q against the bandwidth it occupies, and where its corners fall.
 *
 * <p>The corners are <b>not</b> f₀ ± BW/2, which is the arithmetic everybody does in their head and
 * is wrong: a resonance is symmetric in log frequency, not in hertz, so the two corners are
 * `f₀·(√(1 + 1/4Q²) ± 1/2Q)` and their <em>geometric</em> mean is f₀. At Q 0.7 the error in the
 * naive form is most of an octave.</p>
 */
export const qBandwidthRelation: Relation<string> = {
  id: 'q-bandwidth',
  arity: 2,
  quantities: [
    { key: 'centreHz', label: 'Centre frequency', unit: 'Hz', positive: true },
    { key: 'q', label: 'Q', unit: '', positive: true },
    { key: 'bandwidthHz', label: 'Bandwidth', unit: 'Hz', positive: true },
  ],
  solvers: [
    {
      needs: ['centreHz', 'q'],
      formulas: { bandwidthHz: 'BW = f₀ / Q' },
      solve: (k) => ({ bandwidthHz: k.centreHz! / k.q! }),
    },
    {
      needs: ['centreHz', 'bandwidthHz'],
      formulas: { q: 'Q = f₀ / BW' },
      solve: (k) => ({ q: k.centreHz! / k.bandwidthHz! }),
    },
    {
      needs: ['q', 'bandwidthHz'],
      formulas: { centreHz: 'f₀ = Q · BW' },
      solve: (k) => ({ centreHz: k.q! * k.bandwidthHz! }),
    },
  ],
}

/** The two −3 dB corners of a resonance, which are symmetric in log frequency and not in hertz. */
export function resonanceCorners(centreHz: number, q: number): { lowerHz: number; upperHz: number } {
  const half = 1 / (2 * q)
  const root = Math.sqrt(1 + half * half)
  return { lowerHz: centreHz * (root - half), upperHz: centreHz * (root + half) }
}

export const qBandwidthCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'Q = f₀ / bandwidth',
      'f₁, f₂ = f₀ × ( √(1 + 1/4Q²) ∓ 1/2Q )',
      'f₀ = √(f₁ × f₂)',
      'bandwidth in octaves = log₂(f₂ / f₁)',
    ],
    text: 'Q is the centre frequency divided by the width between the two −3 dB corners. The corners themselves are not the centre plus and minus half the bandwidth, which is the arithmetic everyone does in their head: a resonance is symmetric in log frequency, so the centre is the geometric mean of the corners rather than their average. At Q 2 the difference is about 30 Hz at a kilohertz, and at low Q it is most of an octave.',
  },
  relation: qBandwidthRelation,
  fields: [
    {
      id: 'centreHz',
      symbol: 'f₀', tone: 'violet',
      label: 'Centre frequency',
      unit: 'Hz',
      default: 1000,
      step: 'any',
      blankable: true,
      help: 'Clear a box to solve for it.',
    },
    { id: 'q', symbol: 'Q', tone: 'slate', label: 'Q', default: 2, step: 'any', blankable: true },
    { id: 'bandwidthHz', symbol: 'BW', tone: 'teal', label: 'Bandwidth', unit: 'Hz', default: Number.NaN, step: 'any', blankable: true },
  ],
  results: [
    { id: 'lowerHz', tone: 'amber', label: 'Lower corner f₁', format: 'hz', primary: true },
    { id: 'upperHz', tone: 'amber', label: 'Upper corner f₂', format: 'hz' },
    { id: 'octaves', tone: 'teal', label: 'Bandwidth', format: 'fixed3', unit: 'octaves' },
    { id: 'dampingRatio', tone: 'slate', label: 'Damping ratio ζ', format: 'fixed3' },
  ],
  evaluate(values) {
    const { centreHz, q } = values
    if (!(centreHz > 0) || !(q > 0)) {
      return { lowerHz: null, upperHz: null, octaves: null, dampingRatio: null }
    }
    const { lowerHz, upperHz } = resonanceCorners(centreHz, q)
    return {
      lowerHz,
      upperHz,
      octaves: Math.log2(upperHz / lowerHz),
      dampingRatio: 1 / (2 * q),
    }
  },
  note: () =>
    'The corners are symmetric in log frequency, so their geometric mean is the centre — not their average.',
}
