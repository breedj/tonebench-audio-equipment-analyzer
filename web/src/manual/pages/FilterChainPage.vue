<script setup lang="ts">
import SettingsTable from '../components/SettingsTable.vue'

/**
 * The filter chain editor. The page exists mostly for one paragraph — what an analysis filter does
 * to a THD figure — because that is the thing a reader can be wrong about without anything on
 * screen contradicting them.
 */
</script>

<template>
  <div>
    <h1>Filter chains</h1>

    <p>
      The <strong>Filter chain</strong> panel on the FFT screen builds a chain of biquad filters and
      draws its response while you drag the sliders. A chain can sit in two places, and they are not
      the same kind of thing:
    </p>

    <ul>
      <li>
        <strong>Generator L</strong> and <strong>Generator R</strong> filter the
        <em>stimulus</em>, before it reaches the DAC. This changes what the DUT is driven with.
      </li>
      <li>
        <strong>Analysis L</strong> and <strong>Analysis R</strong> filter the <em>capture</em>,
        before the FFT. This changes what every reading on the screen is.
      </li>
    </ul>

    <p>
      Both are saved with the measurement, and both are drawn on the same curve: the whole chain in
      violet, and whichever block you have selected on its own in teal.
    </p>

    <h2>No measurement is ever filtered</h2>
    <p>
      A sweep, a frequency response, an impedance or an impulse response measures through neither
      chain, whatever the editor is showing. That is deliberate rather than an omission. A level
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
          'Change with any chain that touches the measurement band, because both integrate the noise over it. A high-pass that removes hum raises the SNR by exactly the hum it removed, which is often the reason to use one.',
        ],
        [
          'The fundamental',
          'A notch on it leaves nothing to measure against: the analyzer finds no fundamental, and every figure derived from one is absent rather than wrong.',
        ],
        [
          'Levels',
          'Peak and RMS are of the filtered trace, so they fall by whatever the chain takes out of the signal.',
        ],
        [
          'The spectrum you save',
          'Is the filtered one, as it is already the weighted one. The chain is stored beside it, so a result always says what it was measured through.',
        ],
      ]"
    />

    <p>
      The rail says so while a chain is live — <em>“every level, THD and noise figure is of the
      filtered trace”</em> — and that line is amber for the same reason the external gain's is: a
      setting nobody remembers switching on is the real hazard here.
    </p>

    <h2>Group delay</h2>
    <p>
      These filters are <strong>causal</strong>, so they delay the signal as well as shaping it, and
      a steep corner delays it by more. On the FFT screen's own readings that does not matter —
      nothing there is measured against a time reference. It does show on the oscilloscope view,
      where the trace sits later than the stimulus by the filter's own group delay, and it would
      matter for any comparison between the two channels, so give both channels the same chain
      unless you mean them to differ.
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

    <h2>What cannot be filtered</h2>
    <p>
      On the generator side, <strong>continuous noise</strong> is refused: a filtered stimulus is
      computed once for one period and played on a loop, and continuous noise has no period. Every
      other stimulus can be filtered — including the periodic noise a measurement composes for
      itself. A corner above 45 % of the sample rate is refused too, with the ceiling named: drop
      the capture rate under a chain built at a higher one and a block can stop being realisable.
    </p>

    <h2>Levels through a generator filter</h2>
    <p>
      The level you set means the level <em>before</em> the filter, so a chain that takes 6 dB out
      of the band leaves the stimulus 6 dB quieter. That is on purpose: restoring the level
      afterwards would make the filter's own response impossible to measure through a loopback,
      which is the first thing anyone does to check it.
    </p>
    <p>
      The output range follows the filtered stimulus's <em>measured</em> peak, which matters in a
      direction that is easy to miss: band-limiting a square <strong>raises</strong> its peak —
      about 9 % for a sharp corner, Gibbs overshoot — so a range taken from the unfiltered level
      would clip the very stimulus the filter was added to clean up.
    </p>
  </div>
</template>
