<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Dynamic range (AES17)</h1>
    <p>
      Tonebench reads AES17 dynamic range on the <strong>FFT analysis</strong> screen, from one capture, in a
      results-drawer tab called <strong>Dynamic range</strong>. It is not a measurement of its own in the New
      measurement list.
    </p>

    <h2>Switch it on</h2>
    <ol>
      <li>Open an <strong>FFT analysis</strong> measurement, or make one with <strong>New measurement</strong>.</li>
      <li>
        On the chart card, open <strong>View</strong> and turn on <strong>Dynamic range (AES17)</strong>, under
        <strong>Extra views</strong>. It is off in every new measurement.
      </li>
      <li>A <strong>Dynamic range</strong> tab appears in the results drawer under the chart. Open it.</li>
      <li>Set the DUT's full scale in the tab, then play a 997 Hz tone 60 dB below it and press <strong>Run</strong>.</li>
    </ol>
    <p>
      The switch and the full scale are saved with the measurement. For the noise modulation reading of
      THD vs amplitude, see
      <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>.
    </p>

    <h2>How it reads</h2>
    <p>
      The Dynamic range tab gives the <strong>dynamic range</strong> the way the AES17 standard measures it. Play
      a tone 60 dB below the DUT's full scale. Take the tone out and measure what is left, noise and distortion.
      Full scale over that residual is the dynamic range. At −60 dB the distortion is far below the noise, so it is
      a noise figure. Unlike a signal-to-noise ratio taken with no signal, it catches a DUT whose noise rises when
      a signal is present, or a noise gate that shuts on silence.
    </p>
    <p>
      Nothing new is measured. The residual is the tone times the THD+N on screen, so it is read under the
      weighting and band set in the <strong>Bandwidth &amp; weighting</strong> panel. AES17 reads 20 Hz to 20 kHz,
      usually A-weighted, with a 997 Hz tone.
    </p>
    <table>
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Full scale (dBV)</td>
          <td>
            The DUT's full-scale output: a DAC's level at 0 dB FS, or an amplifier's rated output. 2 Vrms is
            6.02 dBV. The box shows the same level in volts beside it. Saved with the measurement.
          </td>
        </tr>
        <tr>
          <td>Use the tone as full scale</td>
          <td>Takes the tone on screen as full scale. Play the DUT at full scale, press it, then turn the generator down 60 dB.</td>
        </tr>
      </tbody>
    </table>
    <p>
      The right of the top row says how the figure is read: the tone AES17 asks for, and the weighting in force.
    </p>
    <p>
      Each input with a tone gets a card: the dynamic range, the residual in dBV, and where the tone sits against
      full scale. The unit names the weighting: <code>dB A</code> under A-weighting, plain <code>dB</code> without
      one. An input with no tone on it gets a dashed card that says so, and no figure.
    </p>
    <h3>When the tone is in the wrong place</h3>
    <p>
      If the tone is more than 1 dB from −60 dB FS, an orange box above the cards says where it is and draws it on a
      scale beside the −60 dB FS the standard asks for. The cards still give their figures, marked
      <strong>not per AES17</strong>, with the range greyed and the tone in red.
    </p>
    <ul>
      <li>
        A tone near full scale (above −20 dB FS) puts the DUT's distortion into the residual. The card then says the
        figure is a THD+N reading rather than the noise-limited range AES17 means.
      </li>
      <li>A quieter tone reads the same noise against a smaller tone, so the range reads low.</li>
    </ul>
    <table>
      <thead>
        <tr><th>Button</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Lower the generator by N dB (or Raise)</td>
          <td>
            Moves every level the generator plays by N dB, so the tone lands on −60 dB FS. It is the same step as
            <strong>Set level</strong> on the Generator panel, and it is written to the generator straight away.
            Offered only for a stimulus that can be moved this way.
          </td>
        </tr>
        <tr>
          <td>Keep as is</td>
          <td>Hides the box for this tone. It comes back when the tone moves by more than 1 dB.</td>
        </tr>
      </tbody>
    </table>
    <p>Two more conditions get an amber line under the cards:</p>
    <ul>
      <li><strong>A band other than 20 Hz – 20 kHz</strong>: an amber line names the band in force.</li>
      <li>
        <strong>Exclude mains hum on</strong>: an amber line says AES17 does not allow it. Hum is part of the
        residual.
      </li>
    </ul>
    <p>
      Changing the full scale re-reads the capture on screen. A report prints the figures under
      <strong>Dynamic range (AES17)</strong> once a full scale is set.
    </p>

  </div>
</template>
