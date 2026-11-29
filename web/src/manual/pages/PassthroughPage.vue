<script setup lang="ts">
import SettingsTable from '../components/SettingsTable.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()

/**
 * The analyzer used as an insert. The page exists for three paragraphs a reader can be wrong about
 * with nothing on screen contradicting them: that the delay is the DAC queue and not a fault, that
 * autoranging is held so every level is fixed for the length of it, and that nothing here is a
 * measurement.
 */
</script>

<template>
  <div>
    <h1>Pass-through</h1>

    <p>
      <strong>Pass-through</strong> plays what the analyzer’s own input just captured back out of
      its output, through a filter chain of your own — the analyzer used as an insert rather than as
      an instrument. A CD player into the input, the output into an amplifier, and whatever you wire
      on the canvas in between.
    </p>

    <p>
      It is a <strong>stimulus</strong>, chosen in the Generator panel like a tone or a chirp, and
      it is the only one with no level of its own: what comes out is what went in. The one thing to
      set is how much louder or quieter, and the chain that shapes it is the
      <strong>Pass-through</strong> position in
      <a class="manual-link" href="#" @click.prevent="showPage('filter-chain')">Filter patches</a>.
    </p>

    <h2>What it costs</h2>

    <SettingsTable
      :rows="[
        [
          'Delay',
          'Everything the analyzer plays is already committed to its DAC some way ahead of real time — 128 ms on a QA403 — and that queue is what keeps a late USB transfer from being a hole in the music. A pass-through cannot come out sooner than the queue is deep, so that is its delay, plus one block of the analysis stream. The status bar shows the figure.',
        ],
        [
          'Low latency',
          'Shortens the queue to about 20 ms, and says so: the pump stalls measured on this analyzer reach 125 ms, so what the margin buys is exactly what you are giving up. Use it for playing along to something; leave it off for listening. It is a setting of this bench rather than of the measurement, so it is not saved with one.',
        ],
        [
          'Input autoranging',
          'Held for as long as a pass-through plays, and the status bar says so. A range step drains and re-primes the DAC queue — a gap of over a tenth of a second — and on the 24 dB rung the attenuator relay takes about a second more to settle. Set the input range before you start, with the signal playing, so it is right for the whole session.',
        ],
        [
          'Output range',
          'Derived from the input range’s full scale, the pass-through gain and the chain’s own peak gain together, so a chain with a resonance is allowed for before the first sample rather than discovered by clipping. It is a bound rather than a measurement, so the range it picks is wide and cannot clip.',
        ],
      ]"
    />

    <h2>What it is not</h2>

    <p>
      <strong>No measurement is ever a pass-through.</strong> Every sweep, response, impedance and
      impulse run builds its own stimulus, so none of them plays one — and the app refuses to start
      a pass-through while a measurement is running rather than letting one silently replace the
      other. What a pass-through changes is what reaches the amplifier; it changes no reading.
    </p>

    <p>
      <strong>Nothing here measures the chain.</strong> The response drawn above the canvas is the
      filter’s own arithmetic, not a measurement of it. To measure what the insert really does,
      point a frequency-response measurement at the analyzer’s output with the pass-through
      playing — which is the same thing you would do to a hardware insert.
    </p>

    <h2>Another program as the source</h2>

    <p>
      The honest answer today is analogue, and it may well be the better one: play Spotify (or
      anything else) out of the PC’s own sound card, into the analyzer’s input, and let the
      pass-through take it from there. Everything between the two is analogue, so there is no second
      clock and nothing to resample — the only cost is one extra conversion each way.
    </p>

    <p>
      Tonebench cannot present itself as an audio output device for other programs to play into:
      that is an audio driver, which needs an administrator install and a signing identity, and this
      app installs per user with neither. A virtual cable does the same job —
      <strong>VB-CABLE</strong> on Windows, <strong>BlackHole</strong> on macOS,
      <code>module-null-sink</code> on Linux — and lands the audio on a capture device the analyzer
      can already see.
    </p>

    <h2>On the simulator</h2>

    <p>
      The status bar’s <strong>In</strong> box stands in for whatever is plugged into the input: a
      1 kHz tone or pink noise at −20 dBV. It <em>replaces</em> the simulator’s own generator at the
      input rather than adding to it, which is what stops a simulated insert feeding its own output
      back into itself. Pick one, choose Pass-through, add a filter block, and the spectrum shows
      what the chain is doing.
    </p>
  </div>
</template>
