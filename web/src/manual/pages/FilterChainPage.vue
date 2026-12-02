<script setup lang="ts">
import ManualShot from '../components/ManualShot.vue'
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
      The <strong>Filter patch</strong> panel opens a canvas where filter blocks are wired
      together, with the response of the whole patch drawn above it and redrawn while a slider is
      dragged. A patch can sit in six places, in three pairs, and they are not the same kind of
      thing:
    </p>

    <ul>
      <li>
        <strong>Generator L</strong> and <strong>Generator R</strong> filter the
        <em>stimulus</em>, between the generator and the DAC. This changes what the DUT is driven
        with.
      </li>
      <li>
        <strong>Pass-through L</strong> and <strong>Pass-through R</strong> filter what the input
        captured on its way back out of the DAC — the analyzer used as an <em>insert</em>. This is
        the one position that is in the signal path: it changes what reaches the amplifier and no
        reading at all. See <a class="manual-link" href="#" @click.prevent="showPage('passthrough')">Pass-through</a>.
      </li>
      <li>
        <strong>Analysis L</strong> and <strong>Analysis R</strong> filter the <em>capture</em>,
        between the ADC and the FFT. This changes what every reading on the screen is.
      </li>
    </ul>

    <p>
      Each position has its own two terminals, named for what they are: <em>Generator → DAC out</em>,
      <em>ADC in → DAC out</em>, and <em>ADC in → Analysis</em>. Everything is saved with the
      measurement, and both curves are drawn on the same chart: the whole patch in violet, and
      whichever block you have selected on its own in teal.
    </p>

    <p>
      <strong>The FFT screen has all six; the oscilloscope has the two generator positions and
      nothing else.</strong> That is not a simplification — the oscilloscope takes its record
      straight off the stream, before the analysis pipeline, so there is nothing on that screen for
      an analysis patch to filter. Its panel and its canvas therefore offer the generator pair
      alone, and what they buy there is a stimulus whose shape you chose: a square rolled off at a
      stated corner has an edge whose rise time is a figure rather than this analyzer’s own.
    </p>

    <h2>Wiring</h2>
    <SettingsTable
      :rows="[
        [
          'Add a block',
          'Pick a kind from the row above the canvas. It arrives wired ahead of the output: on an empty patch that is source → block → output, on a line it extends the line, and on a split it lands where the branches rejoin.',
        ],
        [
          'Insert into a wire',
          'Press the + at the middle of a wire, then pick a kind. The wire becomes two with the block between them, and everything downstream moves along to make room — a patch you have arranged by hand keeps its arrangement. Press the + again to change your mind.',
        ],
        [
          'Wire two blocks',
          'Drag from a block’s right-hand dot to another block’s left-hand dot. The dot under the pointer turns teal where the wire is allowed and red where it is not, and the reason appears on the canvas while you drag.',
        ],
        ['Move a block', 'Drag the grip at the top of its card. The sliders are not a drag handle.'],
        [
          'Remove a wire',
          'Press the × beside the + at the middle of the wire. Or click the wire, which turns violet, and press Delete. With nothing wired to the output the patch passes the signal through unfiltered — it never goes silent.',
        ],
        [
          'Remove a block',
          'Press the ✕ on its own card. Deleting a block out of the middle of a line joins the two halves back up.',
        ],
        [
          'Undo and redo',
          'The two arrows beside Reset, or Ctrl+Z and Ctrl+Shift+Z (Ctrl+Y). Each position keeps its own history, so Undo only ever takes back what is on screen. A slider dragged across its range is one step, and Reset, a removed block and loading a saved patch can all be undone. Opening another measurement starts the history again.',
        ],
        [
          'Copy to the other channel',
          'Copy to R (or L) puts a copy of this patch on the other channel of the same stage, replacing what is there. The copy is independent: editing one side afterwards leaves the other alone. Undo on the other position takes it back.',
        ],
        [
          'Set a corner on the curve',
          'Select a block with a frequency and its corner appears on the teal curve as a dot. Drag it sideways to tune by eye against the response rather than by typing. It stops at 10 Hz and at the highest corner the sample rate can realise.',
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
      <em>Generator</em> patch changes what the DUT is driven with, a <em>Pass-through</em> patch
      changes what reaches the amplifier, and an <em>Analysis</em> patch changes what every number
      on the screen is. The <strong>Signal path</strong> strip at the top of the dialog is all six,
      as three stages with an <strong>L</strong> and an <strong>R</strong> button in each and a
      chevron between the stages, which is the order the signal goes in. Each keeps its own patch,
      and switching does not carry blocks across.
    </p>

    <p>
      The buttons are the channel badge alone — blue for left and orange for right, the trace
      colours — so the line underneath the strip is where the position is written out in full,
      <em>Generator · Left</em> and the rest, with what it does to the signal beside it. The stage
      that holds the selection is tinted in its own colour and so is its name.
    </p>

    <p>
      <strong>A violet dot beside a channel badge means that position holds a patch</strong>, and
      the key for it sits at the right-hand end of the line under the strip. It is worth a
      glance before every run: a chain left on the channel you are not looking at is applied just
      the same, and switching to each one in turn is the only other way to find out.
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

    <h2>Reading the response</h2>

    <p>
      The card above the canvas draws two curves and never more: the <strong>whole patch</strong> in
      violet, and the <strong>selected block alone</strong> in teal. Every block drawn at once is a
      wash; one alone answers what that block is contributing to what the patch as a whole does.
      <strong>Range</strong> sets the level window, in decibels, and the shaded strip at the
      right-hand end is the part of the band this sample rate cannot reach — it carries the
      figure, because that is the thing you need when a corner you want cannot be set.
    </p>

    <p>
      <strong>Hovering reads the curves.</strong> A dashed line follows the pointer and a card gives
      the frequency, what the patch does there, and what the selected block does there — which
      is how to tell a dip you meant from one that two blocks made between them.
    </p>

    <SettingsTable
      :rows="[
        ['Magnitude', 'Level against frequency, which is what a filter is usually read for.'],
        [
          'Phase',
          'Wrapped into ±180°, which is the whole range the quantity has rather than a window you could choose. A causal filter turns the phase near its corner, and a delay draws a sawtooth that wraps faster and faster as the frequency rises.',
        ],
        [
          'Group delay',
          'How long each frequency is held up, in seconds. It is the slope of the phase, which the wrapped phase view cannot be read for — a 1 ms delay wraps once per kilohertz, so what you see there is the wrapping and not the filter.',
        ],
      ]"
    />

    <p>
      The group-delay axis <strong>fits itself</strong>, where the other two have a window you set
      or no choice at all. That is the quantity rather than a preference: it is microseconds for a
      gentle shelf and tens of milliseconds for a long FIR, and nobody can type the right one for a
      patch they have not drawn yet. Zero is always on it, so a flat delay reads as flat, and it
      holds still while the curve stays well inside it rather than re-scaling on every slider step.
    </p>

    <p>
      <strong>What group delay is for.</strong> A filter that delays every frequency by the same
      amount moves a signal without changing its shape; one whose delay varies across the band
      smears a transient, because the parts of it arrive at different times. Biquads all do the
      second to some degree, most of it near a corner and more of it at a high Q — which is
      the cost of a sharp filter, and the reason <em>Response</em> exists, being the one kind whose
      delay is the same at every frequency.
    </p>

    <h2>Saving a patch and using it again</h2>

    <p>
      A patch you have composed can be saved by name and loaded into any position later, on any
      measurement and in any project. The controls are at the right-hand end of the editor’s
      header: a list to <strong>load</strong> from, <strong>Save as…</strong> to put the patch
      you are editing into it, and <strong>Delete</strong> while the patch you are looking at came
      from an entry. The name in force is shown beside them, and on the rail beside the position it
      belongs to.
    </p>

    <SettingsTable
      :rows="[
        [
          'Load saved…',
          'Replaces the patch at the position you are editing with the saved one. The list goes back to its placeholder straight away, because it is an action rather than a setting — what says which entry a position holds is the name beside it.',
        ],
        [
          'Save as…',
          'Names the patch and stores it. Typing a name that already exists turns the button into Replace. Fifty entries is the limit, and reaching it refuses the save rather than quietly dropping somebody else’s chain to make room.',
        ],
        [
          'Delete',
          'Removes the entry from the library. The patch on screen is left exactly as it is, and so is every measurement that was ever saved with it.',
        ],
      ]"
    />

    <p>
      <strong>The name is a record of where the patch came from, and nothing is ever looked up by
      it.</strong> A measurement stores the whole patch — every block, every wire — and keeps
      the name beside it. So deleting a saved chain, or renaming it, changes nothing about any
      measurement that used it, and a project opened on another bench measures exactly what it
      measured here even though that bench’s library is empty. The name tells you where the
      patch came from; the patch itself is what is applied.
    </p>

    <p>
      <strong>Editing a patch drops the name</strong>, because it has stopped being that entry.
      Moving a block around the canvas does not count — where a block sits is not what the filter
      does — but changing a corner, a Q, a wire or the bypass does. Save it again, under the same
      name or a new one, to put it back.
    </p>

    <p>
      The library belongs to the bench rather than to a project, like the loopback references and
      the impedance fixture. One caveat: an <em>Impulse</em> block remembers its <code>.wav</code>
      by a path relative to the project it was composed in, so loading that entry into a different
      project may not find the file. It says so by name when that happens.
    </p>

    <h2>Composing without a measurement open</h2>

    <p>
      The pink <strong>Filter designer</strong> button in the title bar opens the same editor from
      anywhere — with another measurement on screen, or with no project open at all. It is for
      building a patch and saving it to the library.
    </p>

    <p>
      <strong>It applies to nothing.</strong> It edits a workspace of its own rather than any of the
      four positions, so nothing done there reaches a measurement, the analyzer or the stimulus, and
      the measurement on screen is untouched. That is also why it shows no position strip: there is
      one workspace, and the patch belongs to no position until you save it and load it into one
      from a measurement’s own rail.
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
      The oscilloscope’s own patch is on its <em>generator</em>, so it cannot help a trigger that
      is firing on the wrong thing — and that is the commonest reason anyone goes looking for a
      filter here. The trigger is answered separately, with two switches on the trigger path:
      <button type="button" class="manual-link" @click="showPage('oscilloscope')">
        LF reject and HF reject
      </button>.
    </p>

    <p>
      They are deliberately not a patch and deliberately not on this canvas. What a trigger reject
      is for is making one feature of the signal the loudest thing the <em>scanner</em> sees, which
      a single pole does as well as a steep skirt and with the least delay of any filter of that
      slope — so there is nothing for a chain of blocks to add. They filter nothing that is kept
      either: the record the oscilloscope draws, measures and stores is the one the analyzer
      delivered. A generator patch is the opposite case — it changes the signal itself, which is
      why that one <em>is</em> a canvas and <em>is</em> saved with the measurement.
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
    <p>
      Nine kinds, in the three groups the palette shows them in: <strong>Filters</strong> are the
      four shapes a response is built out of, <strong>Shaping</strong> are the three that take a
      whole curve at once, and <strong>Utility</strong> are the two that are not a shape at all.
      Every one of them is a block on the canvas and wires the same way as any other.
    </p>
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

    <h3>What every card carries</h3>
    <p>
      Whatever the kind, a block card has the same four things along its top: a
      <strong>number</strong>, which is the block's place in the patch and what the response chart's
      teal curve refers to; its <strong>name</strong>; a <strong>power button</strong>, which is
      bypass and is <em>lit when the block is out</em>, with the card dimmed to match; and a
      <strong>✕</strong>, which removes it. The grip above the card is the only part of it that
      drags — the sliders are not a drag handle.
    </p>
    <p>
      <strong>Frequency and Q are logarithmic</strong> sliders, so an octave is the same distance
      along the slider wherever you are and the same distance along the chart; gain is linear in dB,
      with a detent at 0. Every figure beside a slider can also be typed, and what a drag lands on
      is rounded to three significant figures so you can always type it back. Frequency runs from
      10 Hz to 45 % of the sample rate, Q from 0.1 to 20, and a gain slider to ±24 dB.
    </p>

    <h3>Low-pass</h3>
    <ManualShot
      shot="filter-lowpass"
      :height="278"
      alt="A Low-pass block card: a Frequency slider reading 1.00 kHz, and an Order row of six buttons with 2 selected, reading 12 dB per octave."
      caption="A low-pass at its defaults — a corner, and how steeply it falls past it."
    />
    <p>Passes what is below its corner and rolls off what is above.</p>
    <SettingsTable
      :rows="[
        ['Frequency', 'The corner — where the response is 3 dB down, at every order.'],
        [
          'Order',
          'How steeply it falls beyond the corner: 6 dB an octave per order, so the 1 to 8 on offer are 6 to 48 dB an octave. The reading beside the row gives that figure, so the slope rather than the number is what you are choosing.',
        ],
      ]"
    />
    <p>
      <strong>There is no Q</strong>, and that is the alignment rather than a missing control: a
      Butterworth of order <em>n</em> is a particular stack of sections whose Qs are fixed by
      <em>n</em>, and it is the flattest passband any all-pole filter of that order has. An odd
      order carries one real pole, which is why orders 1 and 3 reach their slope a little later than
      the even ones.
    </p>

    <h3>High-pass</h3>
    <ManualShot
      shot="filter-highpass"
      :height="278"
      alt="A High-pass block card: a Frequency slider reading 1.00 kHz, and an Order row of six buttons with 2 selected, reading 12 dB per octave."
      caption="The same two controls as the low-pass, and the same corner — what differs is which side is kept."
    />
    <p>
      The low-pass mirrored: it passes what is above its corner. The two controls mean exactly what
      they do there, and the two in series are a band-pass — a high-pass at the bottom of the band
      and a low-pass at the top, which is how to make one, since there is no band-pass kind.
    </p>
    <p>
      A first-order high-pass is also the honest way to take a standing offset out of a stimulus
      without touching the band: at order 1 its corner can sit a decade below anything being
      measured and still be well past settling by the time the band starts.
    </p>

    <h3>Peaking</h3>
    <ManualShot
      shot="filter-peaking"
      :height="356"
      alt="A Peaking block card: Frequency 1.00 kHz, Q 0.707 and Gain +6.0 dB, each with a slider."
      caption="A peaking block lifts or cuts a band. Three sliders, and the gain is the one that can be negative."
    />
    <p>
      A bell: it lifts or cuts a band and leaves everything well away from it alone. This is the
      tone-control shape, and it is what a graphic equaliser's bands are underneath.
    </p>
    <SettingsTable
      :rows="[
        ['Frequency', 'The centre of the bell, where the gain is exactly the figure you set.'],
        [
          'Q',
          'How wide: higher is narrower. The bandwidth between the half-gain points is the centre frequency divided by Q, so Q 1 is about an octave and a half and Q 4 is about a third of an octave.',
        ],
        [
          'Gain',
          'How far, ±24 dB. Positive lifts, negative cuts — and a cut is not a notch: a bell of −12 dB still passes its own centre frequency, 12 dB down.',
        ],
      ]"
    />

    <h3>Notch</h3>
    <ManualShot
      shot="filter-notch"
      :height="270"
      alt="A Notch block card: Frequency 1.00 kHz and Q 4.00, each with a slider."
      caption="A notch has no gain control — its depth is not a setting."
    />
    <p>
      Removes one frequency and leaves the rest. Mains hum is the usual reason, and the right way to
      set one is to find the offending line on the spectrum first and type its frequency in.
    </p>
    <SettingsTable
      :rows="[
        ['Frequency', 'The frequency removed. At exactly this frequency the response is zero — not “very small”, but zero.'],
        [
          'Q',
          'How narrow, and so how much either side of the notch is taken with it. The default of 4 is about a third of an octave wide; 20 is tight enough to leave a tone a few hertz away almost untouched.',
        ],
      ]"
    />
    <p>
      <strong>There is no depth control</strong>, because the depth is not a setting: the zero sits
      on the unit circle, so the response really is zero there and the only question is how wide the
      skirt around it is. A notch that needs a <em>stated</em> depth is a peaking block with a
      negative gain.
    </p>

    <h3>Graphic EQ</h3>
    <ManualShot
      shot="filter-graphiceq"
      :height="374"
      alt="A Graphic EQ block card: a Bands reading of 10 bands at plus or minus 18 dB, ten upright sliders labelled 31 to 16k, and an Octave / Third / Flat row."
      caption="Ten bands an octave apart. The line the handles make is roughly what the filter does."
    />
    <p>
      The sliders are the response: the line the handles make is roughly what the filter does, which
      is the whole reason a graphic equaliser is laid out this way and why these are upright. Ten
      bands an octave apart start at 31.25 Hz; thirty-one a third of an octave apart start at
      19.7 Hz, so both sets land on the round numbers — 125, 250, 500, 1k, 2k, 4k. Switching between
      them reads the curve you have at each new centre rather than starting again from flat.
    </p>
    <SettingsTable
      :rows="[
        ['A band slider', 'That band’s level, ±18 dB. Drag it, or click a band and type. A band at 0 dB is left out of the filter altogether.'],
        [
          'Octave / Third',
          'Ten bands or thirty-one. The curve is carried across: each new centre takes the level the old curve had there, so the shape survives the switch.',
        ],
        ['Flat', 'Every band back to 0 dB, which is a filter that does nothing at all.'],
      ]"
    />
    <p>
      <strong>A band's own reading is not the gain you set</strong>, and that is the instrument
      rather than a fault: the Q is derived from the spacing so that neighbouring bands
      <em>meet</em>, which means a band two octaves away still pulls on this one. Measured on the
      simulator with bands at +6, −9 and +4.5 dB, the response at each of those centres read 5.65,
      −8.62 and 4.16 dB. One band on its own reaches its gain exactly.
    </p>

    <h3>Response: a curve you draw</h3>
    <ManualShot
      shot="filter-response"
      :height="473"
      alt="A Response block card: a Curve list of four points — 20 Hz at 0.0, 2 kHz at 0.0, 6 kHz at −12.0 and 20 kHz at −12.0 — a plus Point button, a Kernel slider reading 255 taps and 0.66 ms, and a note about linear phase."
      caption="Each row is a point: a frequency and a level. The kernel's length is the one other setting."
    />
    <p>
      Points, each a frequency and a level, joined linearly in dB against log frequency and held flat
      outside the first and last. The kernel is designed from that curve by frequency sampling with
      a symmetric window, so it is <strong>linear phase</strong> — every frequency delayed by the
      same amount, which no arrangement of biquads can give. That delay is half the kernel's length
      and the card prints it in milliseconds: it is the one thing about this kind that reaches past
      itself, since two channels filtered differently are no longer comparable.
    </p>
    <SettingsTable
      :rows="[
        ['A point', 'A frequency and a level in dB. Type either. The ✕ at the end of a row removes that point; the rows stay in frequency order whatever you type.'],
        ['+ Point', 'Adds a point. Two is the fewest that describes anything — one point is a flat response at that level.'],
        [
          'Kernel',
          'How many taps, which is how closely the curve is followed and how long the delay is. The reading gives both, and the line underneath names the delay again in milliseconds because that is the figure that matters to a measurement.',
        ],
      ]"
    />
    <p>
      Longer kernels follow the curve more closely, and what they cannot do is follow it at the
      bottom of the band: a kernel is a time window, so shaping anything below roughly
      <em>rate / taps</em> needs more taps. 255 taps at 48 kS/s is 5.3 ms, which reaches down to
      about 200 Hz. A point above 45 % of the sample rate cannot be reached either, and the card
      says so with the ceiling named.
    </p>

    <h3>Impulse: a response you measured</h3>
    <ManualShot
      shot="filter-convolution"
      :height="429"
      alt="An Impulse block card: a File row with Choose, a Channel dropdown set to Left beside a Normalise checkbox, a Keep slider reading 2048 taps, and a note that the phase is the measured phase."
      caption="Before a file is chosen. Once one is, the card reports what reading it came to."
    />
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
        ['File', 'Choose… opens a browser over the analyzer’s own file system. A path beside the open project is stored relative to it.'],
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

    <h3>Level: how much of a branch arrives</h3>
    <ManualShot
      shot="filter-gain"
      :height="227"
      alt="A Level block card: a Gain slider reading −6.0 dB, and an Invert checkbox with 180 degrees beside it."
      caption="A level and a polarity flip. Invert is what turns a junction's sum into a difference."
    />
    <p>
      On a line a level does nothing a volume control would not. At a
      <strong>junction</strong> it is the other half of the arithmetic: wires that meet are added, so
      a level is what decides the proportions of a blend, and <strong>Invert</strong> is what makes
      the addition a <em>subtraction</em>. Dry minus wet is a notch out of a band-pass, a shelf out
      of a low-pass, and a residual out of a reference — none of which a patch can express without
      something that can flip polarity.
    </p>
    <SettingsTable
      :rows="[
        ['Gain', 'How much, ±24 dB on the slider. A figure typed into the box may go to ±60 dB.'],
        [
          'Invert',
          'Flips the polarity — every frequency 180° round, which is what the reading beside it says. It is a separate control because a level in decibels cannot carry a sign.',
        ],
      ]"
    />
    <p>
      A level of 0 dB that does not invert is unity and costs the chain nothing at all — it is left
      out of the arithmetic entirely rather than multiplied by one.
    </p>

    <h3>Delay: the one block with a flat response</h3>
    <ManualShot
      shot="filter-delay"
      :height="188"
      alt="A Delay block card: a single Delay slider reading 1.00 ms."
      caption="One control, and no magnitude curve to go with it — the Phase view is where a delay shows."
    />
    <p>
      A delay changes no level at any frequency — its magnitude curve is a flat line, which is why
      its tile is drawn in time rather than as a response. What it does show is on the other two
      views: on <strong>Phase</strong>, a sawtooth that wraps faster and faster as the frequency
      rises, which is what a linear phase looks like wrapped into ±180°; and on
      <strong>Group delay</strong>, a flat line at the delay itself, which is the one view that
      reads it as the number you set.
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

    <h3>Bypassing one block, and bypassing the patch</h3>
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
      itself, and an arbitrary <code>.wav</code> of any length the analyzer will play. A corner above
      45 % of the sample rate is refused too, with the ceiling named: drop the capture rate under a
      patch built at a higher one and a block can stop being realisable.
    </p>
    <p>
      <strong>A tone burst can be too long to filter</strong>, which is the one length limit left:
      its two cycle counts run to 100 000 each, and a period of more than about 44 s at 192 kHz (175
      at 48) is refused with its own length named, in seconds as well as samples. An arbitrary
      waveform is not bounded that way — it is filtered from the loop it is already playing, in
      pieces — but it is the one stimulus where filtering costs real time: see <em>Arbitrary
      waveform</em> on the FFT analysis page.
    </p>
    <p>
      <strong>A refusal is shown over the patch</strong> while the editor is open, as a notification
      rather than only on the status bar: the editor is a dialog, and the status bar is behind it.
      Without that, a block switched on under a stimulus that could not take it read as nothing
      happening at all.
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
