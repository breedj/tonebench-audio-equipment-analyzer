import type { SoundCardOption } from '../api/client'
import { matchHostApis, splitKey } from './cardList'

/**
 * Which single card a stored sound-card document names — and what to say when it names two.
 *
 * <p><b>A sound card is one physical interface.</b> That narrowed on 2026-11-15 (config migration
 * 006, <c>SoundCardEnumerator.OneInterfaceProblem</c>, and the manual's own "two interfaces is a
 * different analyzer, not a mode of this one"), so the dialog offers one card dropdown and the two
 * device lists under it are that card's. Two cards are a <c>Split</c> with a card on each half,
 * which opens a stream per card.</p>
 *
 * <p><b>So why can a stored document still name two?</b> Because the split and the plain sound-card
 * bench share one card document, by design: <c>cardConfigFor</c> writes each half's card into the
 * direction that half uses and leaves the other direction exactly as stored, which is what lets the
 * Sound card analyzer's own bench survive a visit to a split. A split that plays through another
 * card therefore writes <i>its</i> output card beside whatever input card the sound-card bench had,
 * and switching the analyzer back finds a pair naming two interfaces. Reported from the bench
 * 2026-11-26 as the Sound card dialog offering an Input card and an Output card: a MOTU M4 input
 * under WASAPI beside the Topping D50 III the split had been playing through, under ASIO.</p>
 *
 * <p><b>It is reported rather than repaired.</b> Picking one of the two silently would be the
 * discard this dialog stopped making on 2026-11-11, when an output calibration measured an
 * interface nobody had chosen; and the pair cannot be opened at all, so there is no working bench
 * to protect. Nothing is selected, the dialog says which two devices are stored and the reader
 * picks — which is one press, and the only press that can be made without guessing on their
 * behalf.</p>
 *
 * <p>Here rather than in the dialog because nothing in a <c>.vue</c> is testable under this suite's
 * node environment, which is the rule <c>cardList.ts</c>, <c>benchHalves.ts</c> and
 * <c>probeSides.ts</c> beside it already follow.</p>
 */

/** The two cards a stored document names, when they are two. */
export interface StrandedPair {
  /** `hostApi \u0000 interfaceName`, as the card dropdown's values are. */
  inputCardKey: string
  outputCardKey: string
}

/** Which card the one dropdown opens on, and whether what is stored is not one card at all. */
export interface OneCardBench {
  cardKey: string
  stranded: StrandedPair | null
}

/**
 * The card a sound-card bench is, from the cards its two stored devices belong to.
 *
 * <ul>
 *   <li><b>One side only</b> is a one-direction bench — a capture-only ADC or a playback-only DAC —
 *   and that side's card is the card. The other list comes back empty and the dialog says the card
 *   has no device in that direction, which is a statement about the hardware rather than a gap.</li>
 *   <li><b>Both sides, one key</b> is the ordinary bench.</li>
 *   <li><b>One interface under two host APIs</b> is one piece of hardware whose two endpoints were
 *   saved under different drivers. <c>matchHostApis</c> brings them onto an API that carries both;
 *   where there is none, the input's is taken, since both keys name the same interface and the
 *   choice is between two spellings of one card rather than between two cards.</li>
 *   <li><b>Two interfaces</b> is the stranded pair above: nothing is selected and the caller says
 *   so.</li>
 * </ul>
 *
 * <p>The interface comparison is case-insensitive, like every other name comparison here: PortAudio
 * reports a driver's own spelling, and two host APIs need not agree about its case.</p>
 */
export function oneCardBench(
  inputCardKey: string,
  outputCardKey: string,
  inputs: readonly SoundCardOption[],
  outputs: readonly SoundCardOption[],
  advanced = false,
): OneCardBench {
  if (!inputCardKey || !outputCardKey) {
    return { cardKey: inputCardKey || outputCardKey, stranded: null }
  }

  if (inputCardKey === outputCardKey) return { cardKey: inputCardKey, stranded: null }

  const input = splitKey(inputCardKey)
  const output = splitKey(outputCardKey)

  if (input.name.toLowerCase() !== output.name.toLowerCase()) {
    return { cardKey: '', stranded: { inputCardKey, outputCardKey } }
  }

  const matched = matchHostApis(inputCardKey, outputCardKey, inputs, outputs, advanced)
  return {
    cardKey: matched.inputKey === matched.outputKey ? matched.inputKey : inputCardKey,
    stranded: null,
  }
}

/** "MOTU M Series — Windows WASAPI", which is how the card dropdown labels the same card. */
function cardLabel(cardKey: string): string {
  const { hostApi, name } = splitKey(cardKey)
  return `${name} — ${hostApi}`
}

/** A notice in this dialog's own shape: what to do, then why. */
export interface BenchNotice {
  action: string
  detail: string
}

/**
 * What to say above an unselected card dropdown when the stored bench names two interfaces.
 *
 * <p>It names both cards, because which two is the whole of what the reader has lost by this not
 * being selectable; it says what a sound card is, because that is why only one of them can stay;
 * and it names Split, because the bench they built is a real one that this build measures — just
 * under the other analyzer kind. The same three things <c>OneInterfaceProblem</c> says when the
 * pair reaches the device, worded for a dialog that can be acted on rather than for a refusal.</p>
 *
 * <p>Action first and on its own line, which is the calibration notices' rule and for their
 * reason: the detail is two clauses of hardware names, and a reader who has already decided to act
 * should not have to read to the end of them to find out what.</p>
 */
export function strandedBenchNote(stranded: StrandedPair): BenchNotice {
  return {
    action: 'Choose the card to measure with.',
    detail:
      `This bench names two interfaces: ${cardLabel(stranded.inputCardKey)} captures and `
      + `${cardLabel(stranded.outputCardKey)} plays, which is what a split that played through `
      + 'another card leaves behind. A sound card is one interface, so picking one below moves '
      + 'both directions onto it. To measure with both, choose Split as the analyzer — it opens a '
      + 'stream per card, so their two clocks never share a buffer.',
  }
}
