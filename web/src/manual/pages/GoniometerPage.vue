<script setup lang="ts">
import GoniometerFigure from '../components/GoniometerFigure.vue'
import ManualShot from '../components/ManualShot.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Goniometer and correlation</h1>
    <p>
      The goniometer shows how loud a stereo signal is in every direction between left, centre and right. It also
      shows whether the two channels work together or cancel. Use it to find a reversed lead, a channel that is
      missing or too quiet, or a recording that will lose sound in mono. It is a tab of the
      <strong>FFT analysis</strong> screen, not a measurement of its own in the New measurement list.
    </p>

    <h2>Switch it on</h2>
    <ol>
      <li>Open an <strong>FFT analysis</strong> measurement, or make one with <strong>New measurement</strong>.</li>
      <li>
        On the chart card, open <strong>View</strong> and turn on <strong>Goniometer</strong>, under
        <strong>Extra views</strong>. It is off in every new measurement.
      </li>
      <li>Open the <strong>Goniometer</strong> tab in the results drawer and press <strong>Run</strong>.</li>
    </ol>
    <p>
      It always reads both inputs, even when only one is switched on under <strong>Analyse</strong> on the FFT panel. It
      moves only while the analyzer runs. The switch and the settings are saved with the measurement; the readings are
      not. You can drag the tab into a window of its own.
    </p>

    <ManualShot
      shot="m-goniometer"
      :width="1260"
      :height="585"
      alt="The Goniometer tab. A filled shape on a round scale with M at the top, R at the right, S at the bottom and L at the left. It is tall towards M and small towards S. Beside it are the Correlation card, at +0.73, and the levels of Left, Right, Mid and Side."
      caption="A made-up stereo signal: a loud centre, a quieter part to the right, and a little wide noise. Most of the shape is in the upper half."
    />

    <h2>Reading the circle</h2>
    <table>
      <thead>
        <tr><th>Direction</th><th>What is there</th></tr>
      </thead>
      <tbody>
        <tr><td>M, at the top</td><td>Sound that is the same on both inputs: mono, the centre of the stereo image.</td></tr>
        <tr><td>L and R</td><td>Sound on the left input alone, or on the right input alone.</td></tr>
        <tr><td>S, at the bottom</td><td>Sound that is the same on both inputs but inverted on one of them. In mono it cancels.</td></tr>
      </tbody>
    </table>
    <p>
      The further out, the louder. The rings carry the level in dBV. The upper half, marked <strong>+</strong>, is where
      the two inputs move the same way. The lower half, marked <strong>−</strong>, is where they move opposite ways.
    </p>
    <ul>
      <li>The <strong>thick line</strong> is the sound now. It falls 80 dB in a second.</li>
      <li>The <strong>filled shape</strong> is where the sound has just been. It falls 20 dB in 1.7 s.</li>
      <li>The <strong>thin outline</strong> is the highest level in each direction since <strong>Run</strong>.</li>
    </ul>

    <h2>What a tone looks like</h2>
    <p>The same tone on both inputs draws a shape you can recognise. The range here is 20 dB.</p>
    <div class="mb-4 flex flex-wrap gap-4">
      <GoniometerFigure :left="0.7071" :right="0.7071" label="A straight line from the centre up to M" caption="Equal on both inputs: a line to M" />
      <GoniometerFigure :left="1" :right="0" label="A straight line from the centre to L" caption="Left input only: a line to L" />
      <GoniometerFigure :left="0.8913" :right="0.4467" label="A straight line between M and L" caption="Left 6 dB louder: a line between M and L" />
      <GoniometerFigure :left="0.7071" :right="0.7071" :phase-deg="60" label="A rounded shape, larger at the top than at the bottom" caption="60° apart: wide, more at the top" />
      <GoniometerFigure :left="0.7071" :right="0.7071" :phase-deg="90" label="A circle" caption="90° apart: a circle" />
      <GoniometerFigure :left="0.7071" :right="0.7071" :phase-deg="180" label="A straight line from the centre down to S" caption="One input inverted: a line to S" />
    </div>
    <p>
      Music fills a shape instead of a line. A good stereo mix leans towards M. A shape that hangs below the L–R line
      means that a lead is reversed, or that the recording has a lot of out-of-phase sound.
    </p>

    <h2>Correlation and levels</h2>
    <table>
      <thead>
        <tr><th>Reading</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Correlation</td>
          <td>
            <strong>+1</strong>: the inputs are the same, though one may be louder. <strong>0</strong>: they have nothing
            in common. <strong>−1</strong>: one is the other inverted. Music is mostly between 0 and +1. A bar that stays
            below 0 is the warning sign.
          </td>
        </tr>
        <tr><td>lowest</td><td>The lowest correlation since <strong>Run</strong>, also marked on the bar.</td></tr>
        <tr><td>Left, Right</td><td>The RMS level of each input.</td></tr>
        <tr><td>Mid</td><td>The RMS level of (L + R) / 2: what you hear in mono.</td></tr>
        <tr><td>Side</td><td>The RMS level of (L − R) / 2: what mono loses.</td></tr>
        <tr><td>Balance</td><td>Which input is louder, and by how much.</td></tr>
      </tbody>
    </table>
    <p>
      These figures are averaged over 0.3 s. All levels are the DUT's: the external gain is taken off and the analysis
      filter is in, as in every other reading on this screen.
    </p>

    <h2>The controls</h2>
    <table>
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr><td>Range</td><td>How many dB there are from the centre to the outer ring: 20, 40, 60 or 80. A small range shows the shape better; a large one shows quiet sound.</td></tr>
        <tr><td>Outer ring</td><td>The level at the outer ring. Left empty (Auto), it is the highest reading rounded up to the next 5 dB.</td></tr>
        <tr><td>Show highest</td><td>Draws or hides the thin outline.</td></tr>
        <tr><td>Reset highest</td><td>Forgets the highest outline and the lowest correlation. <strong>Run</strong> does the same.</td></tr>
      </tbody>
    </table>

    <h2>What to know</h2>
    <ul>
      <li>
        The level in a direction is that of both inputs together. A 0 dBV tone on both inputs therefore reaches
        +3 dBV at M, while the same tone on one input alone reaches 0 dBV.
      </li>
      <li>
        An input with nothing connected carries only noise. The correlation is then about 0. If both inputs pick up the
        same hum, it moves towards +1.
      </li>
      <li>There is no reading in the first half second of a run, while the inputs' own DC offset is measured and taken off.</li>
      <li>
        To see one waveform against the other, use the <strong>X–Y</strong> view of the
        <button type="button" class="manual-link" @click="showPage('oscilloscope')">Oscilloscope</button>. That is the
        classic figure for reading a phase angle.
      </li>
      <li>
        For the levels of each input on a VU or programme scale, see
        <button type="button" class="manual-link" @click="showPage('level-meters')">Level meters</button>.
      </li>
    </ul>
  </div>
</template>
