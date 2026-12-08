import { formatHz } from '../response/format'
import { curveOhms } from './readings'
import type { ReadingsSubject } from './readingsTable'
import { addedMassSensitivity, findResonance, type ResonanceReading } from './resonance'

/**
 * The Thiele-Small parameters one impedance sweep cannot give — Mms, Cms, Vas and Bl — from two:
 * the driver in free air, and the same driver with a known mass added to its cone.
 *
 * <p>One sweep fixes fs, the Qs and Re, but fs is set by the moving mass and the suspension
 * compliance <i>together</i> (<c>fs = 1/(2π√(Mms·Cms))</c>), so a heavy cone on a soft suspension and
 * a light one on a stiff suspension draw the same curve. Adding a known mass m changes only Mms, and
 * the drop in fs then separates the two: <c>Mms = m / ((fs/fs′)² − 1)</c>. Everything else follows
 * from the free-air run.</p>
 *
 * <p><b>The two runs are chosen from the curves on the chart</b>, which is what keeps this free of
 * any new storage: the free-air run is the measurement on screen or any checked history item, and so
 * is the loaded one. By default the highest fs is taken as free air and the lowest as loaded, which
 * is right whenever exactly those two are on the chart, because adding mass can only lower fs.</p>
 *
 * <p>The arithmetic is the textbook one and every constant is stated: ρ = 1.204 kg/m³ and
 * c = 343.2 m/s, i.e. dry air at 20 °C. Pure and tested, like the rest of `impedance/`.</p>
 */

/** Air density at 20 °C, kg/m³. */
export const AIR_DENSITY_KG_M3 = 1.204
/** Speed of sound at 20 °C, m/s. */
export const SPEED_OF_SOUND_M_S = 343.2

/**
 * Below this relative drop in fs the result is reported with a warning: at 15 % every 1 % error in
 * either fs is already 7 % in Mms (see {@link addedMassSensitivity}), and it grows without bound as
 * the drop shrinks.
 */
export const MIN_RECOMMENDED_DROP = 0.15

/**
 * Below this the figures are refused outright: at 5 % every 1 % error in fs is already 20 % in Mms,
 * and at 0 % — the same curve picked twice, which is what the simulator's fixed speaker gives — the
 * arithmetic printed a moving mass of 3.8 tonnes beside the warning. A number that large is not a
 * measurement with a caveat, it is no measurement.
 */
export const MIN_USABLE_DROP = 0.05

/** Two runs' Re further apart than this are flagged — the coil warmed, or the setup changed. */
export const RE_MISMATCH_LIMIT = 0.03

/**
 * What the Readings panel's Added mass section is set to: the mass and Sd it stores with the type,
 * and which curve the user named as which run (null for the default pick). The report carries this
 * so a printed block reads the same pair as the screen.
 */
export interface ImpedanceAddedMassInputs {
  massG: number | null
  sdCm2: number | null
  freeId: string | null
  loadedId: string | null
}

/** A curve that can take part: one clean resonance (no second peak), with the reading it gave. */
export interface AddedMassCandidate {
  id: string
  name: string
  run: number
  resonance: ResonanceReading
}

/** Every curve on the chart that has one resonance — the only ones fs can be read from. */
export function addedMassCandidates(subjects: readonly ReadingsSubject[]): AddedMassCandidate[] {
  const out: AddedMassCandidate[] = []
  for (const s of subjects) {
    const r = findResonance(s.trace.freqHz, curveOhms(s.trace))
    if (r && !r.rival) out.push({ id: s.id, name: s.name, run: s.run, resonance: r })
  }
  return out
}

/**
 * The pair to use: the ids asked for where they are still on the chart and differ, otherwise the
 * highest fs as free air and the lowest as loaded. Null with fewer than two candidates.
 */
export function pickAddedMassPair(
  candidates: readonly AddedMassCandidate[],
  freeId: string | null,
  loadedId: string | null,
): { free: AddedMassCandidate; loaded: AddedMassCandidate } | null {
  if (candidates.length < 2) return null
  const byFs = [...candidates].sort((a, b) => b.resonance.fsHz - a.resonance.fsHz)
  const find = (id: string | null) => (id === null ? undefined : candidates.find((c) => c.id === id))

  const askedFree = find(freeId)
  const askedLoaded = find(loadedId)

  // A curve chosen explicitly wins; the other end defaults to the extreme that is not that curve.
  // Asked for the same curve twice, the loaded choice is the one that gives way.
  const free = askedFree ?? byFs.find((c) => c.id !== askedLoaded?.id)!
  const loaded = askedLoaded && askedLoaded.id !== free.id ? askedLoaded : [...byFs].reverse().find((c) => c.id !== free.id)!
  return { free, loaded }
}

export interface AddedMassResult {
  /** Moving mass including the air load, kg. */
  mmsKg: number
  /** Suspension compliance, m/N. */
  cmsMPerN: number
  /** Equivalent compliance volume, m³. Null without Sd. */
  vasM3: number | null
  /** Force factor, T·m. Null when the free-air run has no Qes (its skirts were not both measured). */
  blTm: number | null
  /** The relative drop in fs, 0.25 for 40 → 30 Hz. */
  drop: number
  /** Per-cent of Mms per per-cent of error in either fs. */
  sensitivity: number
  /** What the reader should know about this result — said, never silently dropped. */
  notes: string[]
}

/** Why there is no result: one sentence the panel prints in place of the figures. */
export interface AddedMassRefusal {
  refusal: string
}

/**
 * Mms, Cms, Vas and Bl from a free-air and a mass-loaded resonance.
 *
 * <p>Refuses rather than computes where the answer would be nonsense: no mass, or a loaded fs that
 * is not below the free one (which is a mass that was not on, or the runs picked the wrong way
 * round). A negative Mms is not a measurement.</p>
 */
export function addedMassParameters(
  free: ResonanceReading,
  loaded: ResonanceReading,
  addedMassG: number | null,
  sdCm2: number | null,
): AddedMassResult | AddedMassRefusal {
  if (addedMassG === null || !Number.isFinite(addedMassG) || addedMassG <= 0) {
    return { refusal: 'Enter the added mass, weighed to 0.1 g, to work out Mms, Cms, Vas and Bl.' }
  }
  if (!(loaded.fsHz < free.fsHz)) {
    return {
      refusal:
        `The mass-loaded run's fs (${formatHz(loaded.fsHz)}) is not below the free-air run's ` +
        `(${formatHz(free.fsHz)}). Adding mass can only lower fs: swap the two runs, or check the mass was on.`,
    }
  }

  const drop = 1 - loaded.fsHz / free.fsHz
  if (drop < MIN_USABLE_DROP) {
    return {
      refusal:
        `fs moved by only ${(drop * 100).toFixed(1)} % (${formatHz(free.fsHz)} → ${formatHz(loaded.fsHz)}), ` +
        'too little to separate mass from compliance. Check that the two runs are the free-air one and ' +
        'the loaded one, and add more mass: aim for a 25–50 % drop.',
    }
  }

  const k2 = (free.fsHz / loaded.fsHz) ** 2
  const mmsKg = addedMassG / 1000 / (k2 - 1)
  const omega = 2 * Math.PI * free.fsHz
  const cmsMPerN = 1 / (omega * omega * mmsKg)

  const sdM2 = sdCm2 !== null && Number.isFinite(sdCm2) && sdCm2 > 0 ? sdCm2 / 1e4 : null
  const vasM3 = sdM2 === null ? null : AIR_DENSITY_KG_M3 * SPEED_OF_SOUND_M_S ** 2 * sdM2 * sdM2 * cmsMPerN

  const blTm = free.qes !== null && free.qes > 0 ? Math.sqrt((omega * mmsKg * free.reOhms) / free.qes) : null

  const sensitivity = addedMassSensitivity(free.fsHz, loaded.fsHz)

  const notes: string[] = []
  if (drop < MIN_RECOMMENDED_DROP) {
    notes.push(
      `fs dropped by only ${(drop * 100).toFixed(1)} %, so every 1 % error in either fs is ` +
        `${sensitivity.toFixed(1)} % in Mms and in everything after it. Add more mass: aim for a 25–50 % drop.`,
    )
  }
  const reMismatch = Math.abs(loaded.reOhms / free.reOhms - 1)
  if (reMismatch > RE_MISMATCH_LIMIT) {
    notes.push(
      `Re differs by ${(reMismatch * 100).toFixed(1)} % between the two runs. The coil warmed, or the ` +
        'runs were measured differently; the method assumes nothing but the mass changed.',
    )
  }
  if (sdM2 === null) notes.push('Enter Sd, the cone area, for Vas.')
  if (blTm === null) notes.push("No Bl: the free-air run has no Qes, its sweep not reaching both skirts of the resonance.")

  return { mmsKg, cmsMPerN, vasM3, blTm, drop, sensitivity, notes }
}

export function isRefusal(r: AddedMassResult | AddedMassRefusal): r is AddedMassRefusal {
  return 'refusal' in r
}

/** Sd from the cone's effective diameter — measured to the middle of the surround on each side. */
export function sdFromDiameterCm(diameterCm: number): number {
  return Math.PI * (diameterCm / 2) ** 2
}

/** The figures as the panel and the manual quote them: g, mm/N, litres, T·m. */
export function formatAddedMass(r: AddedMassResult): { mms: string; cms: string; vas: string; bl: string } {
  return {
    mms: `${(r.mmsKg * 1000).toFixed(2)} g`,
    cms: `${(r.cmsMPerN * 1000).toFixed(3)} mm/N`,
    vas: r.vasM3 === null ? '—' : `${(r.vasM3 * 1000).toFixed(r.vasM3 * 1000 < 10 ? 2 : 1)} L`,
    bl: r.blTm === null ? '—' : `${r.blTm.toFixed(2)} T·m`,
  }
}
