import { describe, expect, it } from 'vitest'
import type { SoundCardOption } from '../api/client'
import { keyOf } from './cardList'
import { oneCardBench, strandedBenchNote } from './oneCardBench'

/**
 * The bench this was reported from, 2026-11-26: a MOTU M4 whose WASAPI endpoints are separate
 * devices, and a Topping D50 III that has an ASIO driver and a WASAPI endpoint under names that do
 * not resemble each other — which is exactly why the app cannot tell they are one card, and why a
 * cross-API pair naming two interfaces has to be reported rather than repaired.
 */
function option(
  partial: Partial<SoundCardOption> & Pick<SoundCardOption, 'hostApi' | 'name'>,
): SoundCardOption {
  const kind =
    partial.hostApiKind
    ?? { ASIO: 'Asio', 'Windows WASAPI': 'Wasapi', MME: 'Mme' }[partial.hostApi]
    ?? 'Other'

  return {
    interfaceName: partial.name,
    hostApiKind: kind,
    maxInputChannels: 2,
    maxOutputChannels: 0,
    isFullDuplex: false,
    trust: 'Trusted',
    preference: { Asio: 0, Wasapi: 4, Mme: 6 }[kind] ?? 7,
    hasControlPanel: kind === 'Asio',
    ...partial,
  }
}

const motuIn = option({
  hostApi: 'Windows WASAPI',
  name: 'In 1-2 (MOTU M Series)',
  interfaceName: 'MOTU M Series',
  maxInputChannels: 2,
})

const motuOut = option({
  hostApi: 'Windows WASAPI',
  name: 'Out 1-2 (MOTU M Series)',
  interfaceName: 'MOTU M Series',
  maxInputChannels: 0,
  maxOutputChannels: 2,
})

const motuAsio = option({
  hostApi: 'ASIO',
  name: 'MOTU M Series',
  maxInputChannels: 8,
  maxOutputChannels: 4,
  isFullDuplex: true,
})

const toppingAsio = option({
  hostApi: 'ASIO',
  name: 'Topping USB Audio Device',
  maxInputChannels: 0,
  maxOutputChannels: 2,
})

const inputs = [motuIn, motuAsio]
const outputs = [motuOut, motuAsio, toppingAsio]

const motuWasapi = keyOf('Windows WASAPI', 'MOTU M Series')
const motuAsioKey = keyOf('ASIO', 'MOTU M Series')
const toppingAsioKey = keyOf('ASIO', 'Topping USB Audio Device')

describe('the card a sound-card bench is', () => {
  it('is the one both directions already name', () => {
    expect(oneCardBench(motuWasapi, motuWasapi, inputs, outputs)).toEqual({
      cardKey: motuWasapi,
      stranded: null,
    })
  })

  it('is the one side a one-direction bench has', () => {
    // A capture-only ADC saves an input name and no output, and a playback-only DAC the reverse.
    // Both are a sound card: one interface, carrying one direction.
    expect(oneCardBench(motuWasapi, '', inputs, outputs).cardKey).toBe(motuWasapi)
    expect(oneCardBench('', toppingAsioKey, inputs, outputs).cardKey).toBe(toppingAsioKey)
    expect(oneCardBench(motuWasapi, '', inputs, outputs).stranded).toBeNull()
  })

  it('is nothing at all when nothing is stored', () => {
    expect(oneCardBench('', '', inputs, outputs)).toEqual({ cardKey: '', stranded: null })
  })

  it('collapses one interface saved under two host APIs onto an API that carries both', () => {
    // One piece of hardware spelled two ways, which is a document artefact rather than a bench:
    // both keys name the MOTU, so there is no second card to lose by choosing.
    const bench = oneCardBench(motuAsioKey, motuWasapi, inputs, outputs)
    expect(bench.stranded).toBeNull()
    expect(bench.cardKey).toBe(motuAsioKey)
  })

  it('keeps the input side where no host API carries both ends of that one interface', () => {
    // matchHostApis answers nothing here, and the fallback is still one card rather than two: it
    // is the same interface either way, so this cannot be the stranded pair.
    const bench = oneCardBench(motuAsioKey, motuWasapi, [motuAsio], [motuOut])
    expect(bench.stranded).toBeNull()
    expect(bench.cardKey).toBe(motuAsioKey)
  })

  it('selects nothing when the two sides are two interfaces', () => {
    // The report: a split that played through the Topping wrote it into this shared document
    // beside the MOTU the sound-card bench captures with. Two interfaces is a Split, not a mode of
    // this analyzer, so nothing here is selectable and the caller says so.
    expect(oneCardBench(motuWasapi, toppingAsioKey, inputs, outputs)).toEqual({
      cardKey: '',
      stranded: { inputCardKey: motuWasapi, outputCardKey: toppingAsioKey },
    })
  })

  it('reads two spellings of one interface as one card, whatever their case', () => {
    const shouty = keyOf('ASIO', 'MOTU M SERIES')
    expect(oneCardBench(shouty, motuWasapi, inputs, outputs).stranded).toBeNull()
  })
})

describe('what it says about a pair it will not select', () => {
  const note = strandedBenchNote({
    inputCardKey: motuWasapi,
    outputCardKey: toppingAsioKey,
  })

  it('names both cards the way the dropdown labels them', () => {
    expect(note.detail).toContain('MOTU M Series — Windows WASAPI')
    expect(note.detail).toContain('Topping USB Audio Device — ASIO')
  })

  it('says which of the two captures and which plays', () => {
    expect(note.detail).toContain('MOTU M Series — Windows WASAPI captures')
    expect(note.detail).toContain('Topping USB Audio Device — ASIO plays')
  })

  it('leads with what to do, and names the analyzer that does measure both', () => {
    expect(note.action).toBe('Choose the card to measure with.')
    expect(note.detail).toContain('Split')
  })
})
