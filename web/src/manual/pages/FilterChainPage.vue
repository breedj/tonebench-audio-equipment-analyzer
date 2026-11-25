<script setup lang="ts">
import SettingsTable from '../components/SettingsTable.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()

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

    <h2>Setting one up</h2>

    <p>
      Start on the <strong>position</strong>, because it decides what the patch is for: a
      <em>Generator</em> patch changes what the DUT is driven with, and an <em>Analysis</em> patch
      changes what every number on the screen is. The four tabs at the top of the dialog are those
      positions, and each keeps its own patch — switching tabs does not carry blocks across.
    </p>

    <p>
      Then pick a kind from the palette, which the table above says arrives already wired — so a
      one-block patch takes one press and no dragging. Drag its frequency slider and the violet
      curve follows while you drag; the teal curve is that one block on its own, which is how you
      tell what it is contributing from what the patch as a whole is doing. The figure beside each
      slider is editable, so a corner you already know can be typed rather than hunted for.
    </p>

    <p>
      <strong>Nothing is applied until the analyzer next configures itself</strong>, which is the
      next Run, or the next change to the generator while it is running. The rail’s summary is
      what says whether a patch is in the path right now.
    </p>

    <p>
      <strong>Bypass all</strong> takes the whole patch out in one press and leaves it composed, so
      a reading can be taken with and without the filter without pulling wires. A single block’s
      own bypass button does the same for that block — the curve redraws with it out, so you can
      see what it was worth. <strong>Reset</strong> empties the position’s patch.
    </p>

    <p>
      <strong>The patch is only a patch at a stated sample rate</strong>, which is why the response
      card names the rate it is drawn at: a corner above 45 % of it cannot be realised, and the
      whole curve moves when the rate does. Build a patch at 192 kHz, drop the capture rate to
      48 kHz, and a block near the top of the band can stop being realisable — which is refused
      by name, with the ceiling given.
    </p>

    <h2>Checking that the patch is the curve</h2>

    <p>
      Worth doing once, because it is the only check that proves the drawn response is the filter
      the analyzer actually applies rather than a picture beside it. Put a patch on
      <strong>Generator L</strong> — a low-pass at 2 kHz is a good first one — join the
      generator output to the left input with a cable, and run a
      <button type="button" class="manual-link" @click="showPage('frequency-response')">
        frequency response
      </button>. The measured curve is the patch’s own response, because the loopback itself is
      flat: —3 dB at the corner, 6 dB an octave per order beyond it. That it comes out of the
      measurement at all is the point — the stimulus really was filtered on its way to the DAC.
    </p>

    <p>
      For an <strong>analysis</strong> patch the equivalent is a single tone: a notch at 1 kHz
      against a 1 kHz tone drops the level on the spectrum by the notch’s own depth, while the
      generator and the cable are untouched. Note the two cannot be checked against each other at
      once — a generator patch and an analysis patch in series is the product of the two, and
      neither curve on the dialog shows that.
    </p>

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

    <h2>The oscilloscope’s trigger has its own</h2>

    <p>
      A patch is the FFT screen’s, so it cannot help an oscilloscope trigger that is firing on
      the wrong thing — and that is the commonest reason anyone goes looking for a filter here.
      The oscilloscope answers it on its own screen, with two switches on the trigger path:
      <button type="button" class="manual-link" @click="showPage('oscilloscope')">
        LF reject and HF reject
      </button>.
    </p>

    <p>
      They are deliberately not a patch and deliberately not on this canvas. What a trigger reject
      is for is making one feature of the signal the loudest thing the <em>scanner</em> sees, which
      a single pole does as well as a steep skirt and with the least delay of any filter of that
      slope — so there is nothing for a chain of blocks to add. And like a patch on this canvas
      they filter nothing that is kept: the record the oscilloscope draws, measures and stores is
      the one the analyzer delivered.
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
        [
          'Graphic EQ',
          'A level per band, at centres an octave or a third of an octave apart — ten or thirty-one of them. Peaking sections underneath, so it is minimum phase and costs nothing more than the same thing built by hand; what it saves is the ten cards that would be.',
        ],
        [
          'Response',
          'A curve drawn as points, realised as a linear-phase FIR. The only kind that delays every frequency by the same amount. Longer kernels follow the curve more closely and delay by more — the delay is half the kernel, and the card prints it.',
        ],
        [
          'Impulse',
          'A measured impulse response from a .wav file, convolved with the signal: a cabinet, a crossover, a transducer, a headphone correction. Its phase is the measured phase, not linear.',
        ],
        [
          'Level',
          'A level, and optionally a polarity flip. On a line it is just a volume control; at a junction it is how much of a branch arrives, and Invert is what turns the sum into a difference.',
        ],
        [
          'Delay',
          'A pure delay, flat at every frequency. Align a reference leg against a DUT that has latency, or sum a delayed branch with a dry one to make a comb.',
        ],
      ]"
    />

    <h2>Level: how much of a branch arrives</h2>
    <p>
      On a line a level does nothing a volume control would not. At a
      <strong>junction</strong> it is the other half of the arithmetic: wires that meet are added, so
      a level is what decides the proportions of a blend, and <strong>Invert</strong> is what makes
      the addition a <em>subtraction</em>. Dry minus wet is a notch out of a band-pass, a shelf out
      of a low-pass, and a residual out of a reference — none of which a patch can express without
      something that can flip polarity.
    </p>
    <p>
      The slider runs to ±24 dB, which is more than a blend ever wants (a branch 24 dB down is 6 %
      of the sum). A figure typed into the box may go to ±60 dB. A level of 0 dB that does not
      invert is unity and costs the chain nothing at all.
    </p>

    <h2>Delay: the one block with a flat response</h2>
    <p>
      A delay changes no level at any frequency — its magnitude curve is a flat line, which is why
      its tile is drawn in time rather than as a response. What it does show is on the
      <strong>Phase</strong> view: a sawtooth that wraps faster and faster as the frequency rises,
      which is what a linear phase looks like wrapped into ±180°.
    </p>
    <p>Three things it is for:</p>
    <ul>
      <li>
        <strong>Aligning a reference leg</strong> against a DUT that has real latency, so the
        measured phase is the DUT's own rather than its transport delay.
      </li>
      <li>
        <strong>Making a comb</strong>, by summing a delayed branch with a dry one: the nulls land
        at odd multiples of 1/(2τ) and the peaks, at +6 dB, at multiples of 1/τ.
      </li>
      <li>
        <strong>Giving the group-delay reading a known figure</strong> to be checked against.
      </li>
    </ul>
    <p>
      It is set in <strong>seconds</strong> rather than samples, so a stored patch is the same
      filter whichever rate it is replayed at, and the longest is 100 ms. The box takes a bare
      number as microseconds; <code>1.5 ms</code>, <code>250 µs</code> and <code>0.01 s</code> are
      all read as written.
    </p>
    <p>
      <strong>Below about sixteen samples the delay is rounded to a whole one</strong>, and the card
      says what was applied. That is a property of interpolation rather than a shortcut: reading a
      value <em>between</em> two samples needs a kernel centred on it, and a kernel centred on a
      point less than its own half-length from the present would have to reach into the future.
      Sixteen samples is 83 µs at 192 kS/s and 333 µs at 48 — so the rounding costs at most half a
      sample, and only at the very short end. Above it the delay is exact to a thousandth of a
      sample, which is what makes it usable for alignment: half a sample is 19° of phase at 20 kHz.
    </p>

    <h2>Graphic EQ</h2>
    <p>
      The sliders are the response: the line the handles make is roughly what the filter does, which
      is the whole reason a graphic equaliser is laid out this way and why these are upright. Ten
      bands an octave apart start at 31.25 Hz; thirty-one a third of an octave apart start at
      19.7 Hz, so both sets land on the round numbers — 125, 250, 500, 1k, 2k, 4k. Switching between
      them reads the curve you have at each new centre rather than starting again from flat.
    </p>
    <p>
      <strong>A band's own reading is not the gain you set</strong>, and that is the instrument
      rather than a fault: the Q is derived from the spacing so that neighbouring bands
      <em>meet</em>, which means a band two octaves away still pulls on this one. Measured on the
      simulator with bands at +6, \u22129 and +4.5 dB, the response at each of those centres read 5.65,
      \u22128.62 and 4.16 dB. One band on its own reaches its gain exactly. A band at 0 dB is left out
      of the cascade altogether, so a flat equaliser really does nothing at all.
    </p>

    <h2>Response: a curve you draw</h2>
    <p>
      Points, each a frequency and a level, joined linearly in dB against log frequency and held flat
      outside the first and last. The kernel is designed from that curve by frequency sampling with
      a symmetric window, so it is <strong>linear phase</strong> — every frequency delayed by the
      same amount, which no arrangement of biquads can give. That delay is half the kernel's length
      and the card prints it in milliseconds: it is the one thing about this kind that reaches past
      itself, since two channels filtered differently are no longer comparable.
    </p>
    <p>
      Longer kernels follow the curve more closely, and what they cannot do is follow it at the
      bottom of the band: a kernel is a time window, so shaping anything below roughly
      <em>rate / taps</em> needs more taps. 255 taps at 48 kS/s is 5.3 ms, which reaches down to
      about 200 Hz.
    </p>

    <h2>Impulse: a response you measured</h2>
    <p>
      A <code>.wav</code> on the analyzer's own machine — a file rather than an upload, because the
      browser cannot read one and a kernel posted on every reconfigure would be tens of kilobytes a
      request. A file that lives beside the project is stored relative to it, so copying the project
      folder to another machine keeps the filter working.
    </p>
    <p>
      <strong>Its phase is whatever was measured</strong>, which is the whole difference from
      Response beside it. The card reports what reading the file came to, and each line of that is
      something the settings cannot say: the rate it was resampled from, whether the tap limit cut
      the response short, what normalising took off, and how far into the kernel the response
      actually starts.
    </p>
    <SettingsTable
      :rows="[
        ['Channel', 'Which channel of the file is the impulse response. Right falls back to the only channel of a mono file rather than refusing.'],
        [
          'Normalise',
          'Scales the kernel so its loudest frequency from 10 Hz up sits at 0 dB — so the filter only ever takes away. Below 10 Hz it may be above unity: the scaling never looks there, neither input can read it, and a kernel’s gain there is usually a trimming artefact.',
        ],
        [
          'Keep',
          'How much of the response to keep, 16 to 8192 taps. Past the limit it is truncated and faded out over the last sixteenth — a hard cut leaves a step whose own spectrum is ripple across the whole band, which would be ours rather than the file’s.',
        ],
      ]"
    />
    <p>
      <strong>Leading silence is kept, and the card says how much there is.</strong> A measured
      response usually begins with whatever delay the measurement had in it, and that delay is part
      of what was measured — trimming it here would quietly change the filter's phase, and on a
      two-channel measurement it would change the two channels by different amounts. The cost is
      that the silence spends taps from the limit, so <em>Onset</em> is worth a glance: a response
      whose peak sits a millisecond in is one to trim in an editor first.
    </p>
    <p>
      It is not a reverb convolver, and 8192 taps is where that is said: 43 ms at 192 kS/s is a
      cabinet, a crossover or a transducer, and is not a room. A file longer than that is used as
      far as the limit and the card says it was truncated.
    </p>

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
    <p>
      An <strong>Impulse</strong> block whose file cannot be read is refused by name rather than
      quietly passing the signal through, which is the one answer that would be worse: a block doing
      nothing draws the same flat curve as one working on a flat response, and the curve cannot say
      which. On the generator that refusal stops the run; on the analysis path, where an exception
      would stop the stream, the block passes through and says so on its card and in the log.
      <strong>Silencing the generator always works</strong>, even with a chain whose file has gone —
      Stop and every measurement switch disable both channels, and those must never fail.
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
