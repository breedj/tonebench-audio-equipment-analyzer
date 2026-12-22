<script setup lang="ts">
import ManualShot from '../components/ManualShot.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Level meters (dBFS, dBV, VU, PPM)</h1>
    <p>
      The <strong>FFT analysis</strong> screen has live level meters for both inputs, in a results-drawer tab called
      <strong>Meters</strong>. They are for lining up a level, checking headroom, and watching music or speech. It is
      not a measurement of its own in the New measurement list.
    </p>

    <h2>Switch it on</h2>
    <ol>
      <li>Open an <strong>FFT analysis</strong> measurement, or make one with <strong>New measurement</strong>.</li>
      <li>
        On the chart card, open <strong>View</strong> and turn on <strong>Meters</strong>, under
        <strong>Extra views</strong>. It is off in every new measurement.
      </li>
      <li>Open the <strong>Meters</strong> tab in the results drawer and press <strong>Run</strong>.</li>
    </ol>
    <p>
      There is a meter for each input switched on under <strong>Analyse</strong> on the FFT panel. The meters move only
      while the analyzer runs. The switch and the settings are saved with the measurement; the readings are not. Drag
      the tab into a window of its own to keep the meters on a second monitor.
    </p>

    <ManualShot
      shot="m-level-meters"
      :width="1260"
      :height="578"
      alt="The Meters tab with four cards. The dBFS and dBV cards show a bar for each input, the VU and Programme cards a needle for each input. Both VU needles stand on 0 and both programme needles on +4."
      caption="A +4 dBu tone on both inputs: 0 on the VU meter, and +4 on the EBU programme meter."
    />

    <h2>The four meters</h2>
    <table>
      <thead>
        <tr><th>Meter</th><th>What it reads</th><th>Use it for</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>dBFS</td>
          <td>
            The highest sample, against the largest number the analyzer's converter can give. 0 dBFS is clipping. The
            top of the card says how many dBV that is on the input range in use.
          </td>
          <td>Checking that the analyzer's own input is not overloaded.</td>
        </tr>
        <tr>
          <td>dBV</td>
          <td>The true RMS level at the DUT, in dBV or dBu.</td>
          <td>Reading a level.</td>
        </tr>
        <tr>
          <td>VU</td>
          <td>
            The average level, on the classic needle. It takes 300 ms to reach a new level and as long to fall back.
          </td>
          <td>Lining up tape recorders and older studio equipment. It follows loudness, not peaks.</td>
        </tr>
        <tr>
          <td>Programme</td>
          <td>
            The programme meter, or PPM. It rises in about 10 ms and falls slowly, so short peaks stay readable. Peaks
            shorter than that read low, as on the real meter.
          </td>
          <td>Watching the peaks of music and speech, the way broadcasters do.</td>
        </tr>
      </tbody>
    </table>
    <p>
      On a steady sine the dBV, VU and programme meters agree. On music they do not: the programme meter reads
      several dB above the VU meter, because it catches the peaks that the VU meter averages out.
    </p>
    <p>
      dBV, VU and Programme read the DUT's level: the external gain is taken off and the analysis filter is in, as in
      every other reading on this screen. dBFS reads the analyzer's own input, before both.
    </p>

    <h2>The controls</h2>
    <table>
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>dBFS, dBV, VU, Programme</td>
          <td>Show or hide each meter. One always stays on.</td>
        </tr>
        <tr>
          <td>Fast, Slow</td>
          <td>How long the RMS level is averaged: 125 ms or 1 s. Use Slow for a level that will not stand still.</td>
        </tr>
        <tr>
          <td>dBV, dBu</td>
          <td>The unit of the RMS level. 0 dBV is 1 V. 0 dBu is 0.775 V, so a level is 2.2 dB higher in dBu.</td>
        </tr>
        <tr>
          <td>0 VU at</td>
          <td>
            The level that puts the VU needle on 0. The usual value is +4 dBu (1.228 V). Home equipment is often lined
            up on −7.8 dBu (−10 dBV) instead.
          </td>
        </tr>
        <tr>
          <td>BBC, EBU, DIN, Nordic</td>
          <td>The programme meter's scale. See the table below.</td>
        </tr>
        <tr>
          <td>TEST at, 0 dB at, mark 4 at</td>
          <td>
            The level at that scale's reference mark. It starts at the standard's own level, and goes back to it when
            you choose another scale.
          </td>
        </tr>
        <tr>
          <td>Reset highest</td>
          <td>Forgets the highest readings and the OVER mark. <strong>Run</strong> does the same.</td>
        </tr>
      </tbody>
    </table>
    <p>
      The number after <strong>max</strong>, and the mark on each scale, are the highest reading since then.
      <strong>OVER</strong> on the dBFS card means that a sample reached full scale, so the input clipped. When
      <strong>Ranging</strong> is on Auto the analyzer then moves to a wider range by itself, and 0 dBFS becomes a higher
      level.
    </p>

    <h2>The programme meter's scales</h2>
    <table>
      <thead>
        <tr><th>Scale</th><th>Reference mark</th><th>Permitted maximum</th><th>Type</th></tr>
      </thead>
      <tbody>
        <tr><td>BBC</td><td>4 = 0 dBu. One mark is 4 dB.</td><td>6 (+8 dBu)</td><td>II</td></tr>
        <tr><td>EBU</td><td>TEST = 0 dBu</td><td>+9 dB</td><td>II</td></tr>
        <tr><td>DIN</td><td>0 dB = +6 dBu (1.55 V)</td><td>0 dB</td><td>I</td></tr>
        <tr><td>Nordic</td><td>TEST = 0 dBu</td><td>+9 dB</td><td>I</td></tr>
      </tbody>
    </table>
    <p>
      The type is the one in IEC 60268-10. Type I reacts faster, with a 5 ms integration time against 10 ms for type
      II, so it reads a very short peak higher. Type I falls 20 dB in 1.7 s and type II falls 24 dB in 2.8 s.
    </p>

    <h2>What to know</h2>
    <ul>
      <li>
        These are meters to work by, not calibrated instruments. For a figure to write down, use the
        <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button> readouts.
      </li>
      <li>
        The dBFS meter reads samples. The real waveform can rise a little higher between two samples, so leave a few dB
        of headroom.
      </li>
      <li>There is no loudness meter (LUFS), and no DC reading: the meters leave out any DC on the input.</li>
      <li>A change of input range interrupts the signal for a moment, and the needles dip.</li>
    </ul>
  </div>
</template>
