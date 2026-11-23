<script setup lang="ts">
import SettingsTable from '../components/SettingsTable.vue'

/**
 * The filter patch editor. The page exists mostly for two paragraphs — what an analysis filter does
 * to a THD figure, and that a junction sums — because those are the two things a reader can be
 * wrong about without anything on screen contradicting them.
 */
</script>

<template>
  <div>
    <h1>Filter patches</h1>

    <p>
      The <strong>Filter patch</strong> panel on the FFT screen opens a canvas where filter blocks
      are wired together, with the response of the whole patch drawn above it and redrawn while a
      slider is dragged. A patch can sit in four places, and they are not the same kind of thing:
    </p>

    <ul>
      <li>
        <strong>Generator L</strong> and <strong>Generator R</strong> filter the
        <em>stimulus</em>, between the generator and the DAC. This changes what the DUT is driven
        with.
      </li>
      <li>
        <strong>Analysis L</strong> and <strong>Analysis R</strong> filter the <em>capture</em>,
        between the ADC and the FFT. This changes what every reading on the screen is.
      </li>
    </ul>

    <p>
      Each position has its own two terminals, named for what they are: <em>Generator → DAC out</em>
      on one side, <em>ADC in → Analysis</em> on the other. Everything is saved with the
      measurement, and both curves are drawn on the same chart: the whole patch in violet, and
      whichever block you have selected on its own in teal.
    </p>

    <h2>Wiring</h2>
    <SettingsTable
      :rows="[
        [
          'Add a block',
          'Pick a kind from the row above the canvas. It arrives wired ahead of the output: on an empty patch that is source → block → output, on a line it extends the line, and on a split it lands where the branches rejoin.',
        ],
        [
          'Wire two blocks',
          'Drag from a block’s right-hand dot to another block’s left-hand dot. The dot under the pointer turns teal where the wire is allowed and red where it is not, and the reason appears on the canvas while you drag.',
        ],
        ['Move a block', 'Drag the grip at the top of its card. The sliders are not a drag handle.'],
        [
          'Remove a wire or a block',
          'Click it and press Delete. A block can also be removed with the ✕ on its own card. Deleting a block out of the middle of a line joins the two halves back up.',
        ],
        [
          'Find your way around',
          'Drag the background to pan, scroll to zoom, and the buttons at the bottom right zoom and frame the whole patch.',
        ],
      ]"
    />

    <h2>A junction sums</h2>
    <p>
      Several wires out of one output is a <strong>split</strong>; several wires into one input is a
      <strong>sum</strong>. That is why there is no Sum block and no Split block — every block on the
      canvas is a filter, and the wiring does the rest. A crossover is a low-pass and a high-pass
      side by side with both outputs wired to the same place; a dry/wet blend is a wire straight
      across from the source to the output, beside the filtered path.
    </p>
    <p>
      <strong>The one thing to know in advance is that summing adds.</strong> Two parallel branches
      that each pass the signal through come to <strong>+6 dB</strong>, not 0 — that is arithmetic
      rather than a fault, and the curve shows it the moment the second wire lands. There is no gain
      block yet to trim one back with.
    </p>
    <p>
      Three things are refused, and each is refused as you drag rather than after: a wire that would
      make a <strong>loop</strong> (these filters have no feedback path), a <strong>second wire
      between the same two blocks</strong> (a drag that landed twice would double that branch), and
      a block wired to <strong>itself</strong>.
    </p>
    <p>
      <strong>Nothing wired to the output is pass-through, not silence.</strong> Pull the last wire
      and the signal goes through untouched, with every block still on the canvas; the panel in the
      rail says <em>Nothing wired to the output</em> rather than naming a filter. A block that is
      not wired to the source contributes nothing, which is the ordinary state while a patch is
      being built.
    </p>

    <h2>No measurement is ever filtered</h2>
    <p>
      A sweep, a frequency response, an impedance or an impulse response measures through neither
      patch, whatever the editor is showing. That is deliberate rather than an omission. A level
      probe that read a filtered level would drive the DUT harder than you asked for; a chirp played
      through a filter and deconvolved against an unfiltered reference would report the filter's own
      response as the DUT's; and a THD sweep measured through a low-pass would show the filter
      rolling off and call it the amplifier.
    </p>
    <p>
      The filters are a <strong>live-screen</strong> tool: for listening to what a block does, for
      taking hum out of a trace you are reading, and for building a stimulus the DUT could not
      otherwise be given.
    </p>

    <h2>What an analysis filter does to the numbers</h2>
    <p>
      This is the part worth reading twice. Every figure the FFT screen reports is computed from
      what reaches the analyzer, so a filter on the analysis path changes the figures themselves —
      not the DUT, and not the trace's honesty, but what the numbers are <em>of</em>.
    </p>

    <SettingsTable
      :rows="[
        [
          'THD',
          'Reads low through a low-pass. The harmonics are above the fundamental, so each one is attenuated more than the one below it — a 2 kHz corner takes H3 down further than H2 and both further than the fundamental.',
        ],
        [
          'THD+N and SNR',
          'Change with any patch that touches the measurement band, because both integrate the noise over it. A high-pass that removes hum raises the SNR by exactly the hum it removed, which is often the reason to use one.',
        ],
        [
          'The fundamental',
          'A notch on it leaves nothing to measure against: the analyzer finds no fundamental, and every figure derived from one is absent rather than wrong.',
        ],
        [
          'Levels',
          'Peak and RMS are of the filtered trace, so they fall by whatever the patch takes out of the signal — or rise, where two branches sum.',
        ],
        [
          'The spectrum you save',
          'Is the filtered one, as it is already the weighted one. The patch is stored beside it, so a result always says what it was measured through.',
        ],
      ]"
    />

    <p>
      The rail says so while a patch is live — <em>“every level, THD and noise figure is of the
      filtered trace”</em> — and that line is amber for the same reason the external gain's is: a
      setting nobody remembers switching on is the real hazard here.
    </p>

    <h2>Group delay</h2>
    <p>
      These filters are <strong>causal</strong>, so they delay the signal as well as shaping it, and
      a steep corner delays it by more. On the FFT screen's own readings that does not matter —
      nothing there is measured against a time reference. It does show on the oscilloscope view,
      where the trace sits later than the stimulus by the patch's own group delay, and it would
      matter for any comparison between the two channels, so give both channels the same patch
      unless you mean them to differ.
    </p>
    <p>
      It also matters <em>inside</em> a patch: two branches that rejoin do so with whatever delay
      each of them added, so a split through filters of different steepness sums two signals that
      are no longer aligned. That is what a crossover does, and it is the reason a crossover's sum
      is not flat unless the two halves were designed to add.
    </p>

    <h2>The blocks</h2>
    <SettingsTable
      :rows="[
        [
          'Low-pass, High-pass',
          'Butterworth, 1 to 8th order: 6 dB an octave per order, −3 dB at the corner at every order. No Q, because the section Qs of an order-n Butterworth are fixed by the alignment.',
        ],
        ['Peaking', 'Lifts or cuts a band around its frequency. Q sets how wide, gain how far — a tone control.'],
        ['Notch', 'Removes one frequency and leaves the rest. A high Q is a narrow notch; 50 or 60 Hz is the usual reason.'],
      ]"
    />

    <p>
      Frequency and Q are set on <strong>logarithmic</strong> sliders, so every octave is the same
      distance along them and the same distance along the chart; gain is linear in dB. Every figure
      can also be typed, and what a drag lands on is rounded to three significant figures so you can
      always type it back.
    </p>
    <p>
      A block can be <strong>bypassed</strong> on its own, and the whole patch with
      <strong>Bypass all</strong>. The two are different on a canvas: a bypassed block still passes
      its input through — it has to, or bypassing one in the middle of a line would break the line —
      so a patch whose blocks are all bypassed is still a patch, and two bypassed branches still sum
      to +6 dB. Bypass all is what takes the whole thing out of the path.
    </p>

    <h2>What cannot be filtered</h2>
    <p>
      On the generator side, <strong>continuous noise</strong> is refused: a filtered stimulus is
      computed once for one period and played on a loop, and continuous noise has no period. Every
      other stimulus can be filtered — including the periodic noise a measurement composes for
      itself. A corner above 45 % of the sample rate is refused too, with the ceiling named: drop
      the capture rate under a patch built at a higher one and a block can stop being realisable.
    </p>

    <h2>Levels through a generator patch</h2>
    <p>
      The level you set means the level <em>before</em> the patch, so one that takes 6 dB out of the
      band leaves the stimulus 6 dB quieter — and one that sums two branches leaves it louder. That
      is on purpose: restoring the level afterwards would make the patch's own response impossible
      to measure through a loopback, which is the first thing anyone does to check it.
    </p>
    <p>
      The output range follows the filtered stimulus's <em>measured</em> peak, which matters in a
      direction that is easy to miss: band-limiting a square <strong>raises</strong> its peak —
      about 9 % for a sharp corner, Gibbs overshoot — so a range taken from the unfiltered level
      would clip the very stimulus the filter was added to clean up.
    </p>
  </div>
</template>
