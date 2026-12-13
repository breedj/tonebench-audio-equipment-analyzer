<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Potentiometer tracking</h1>

    <p>
      How well the two gangs of a stereo volume control follow each other as it is turned. A tone
      plays on both outputs, both channels come back through the pot, and while you turn the shaft by
      hand the screen plots the difference between the two channels — the <em>tracking error</em>, in
      dB — against how far the pot is turned down. A good pot stays within a decibel down to −60 dB or
      so and wanders further below that, which is where a worn or mismatched one shows up first as a
      balance that shifts with the volume.
    </p>
    <p>
      There is no shaft sensor: the position is read off the signal itself, as the
      <strong>attenuation</strong> — how far below its level at full volume the pot has brought the
      tone. So the curve is error against attenuation, not error against angle, and a pot turned
      quickly or slowly, back and forth, or in two strokes draws the same curve.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-pot-tracking')">
        the wiring diagram
      </button>
    </p>

    <h2>How it measures</h2>
    <ul>
      <li>
        <strong>Each channel is read at the tone's own FFT bin</strong>, not as a broadband level, so
        hum and noise elsewhere in the band do not move the reading. Both channels of a record are
        captured together under the same window, so a pot moving <em>during</em> a record smears the
        attenuation a little and cancels out of the difference.
      </li>
      <li>
        <strong>The input range is held for the whole run</strong>, at whatever full volume needs. A
        range change would put a relay step into the middle of a record; holding it costs nothing
        here, because the pot only ever makes the signal quieter. Only if the pot is turned
        <em>louder</em> than it was at the start does the clip backstop step the range up — and then
        the record across the step is thrown away and the amber line above the chart says so.
      </li>
      <li>
        <strong>A record that broke</strong> — audio lost while it was captured, or the range step
        above — is discarded and counted, never measured again: the pot has moved on, and a retake
        would be a different position.
      </li>
      <li>
        <strong>The floor decides where the curve stops.</strong> Before the tone plays, one silent
        record measures what sits in the tone's own bin with the generator off — a hum harmonic on the
        tone, which the bins beside it cannot show. Every record then compares each channel against
        the larger of that and the floor round the tone. A record where either channel is closer to
        its floor than <strong>Floor margin (dB)</strong> is counted but kept off the curve: near the
        floor the difference of two levels is noise, and it looks exactly like tracking error. At the
        default 30 dB that noise is about 0.2 dB.
      </li>
    </ul>

    <h2>The reference</h2>
    <p>
      An amplifier and the analyzer have a left/right difference of their own — a tenth of a dB, a
      few tenths — which is not the pot's and would otherwise be added to every point. The reference
      is what 0 dB is on each channel, and it is taken out of everything after it.
      <strong>Reference</strong> in the <strong>Tracking</strong> item has three settings:
    </p>
    <table>
      <thead>
        <tr>
          <th>Measured from</th>
          <th>What 0 dB is</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>At Run</td>
          <td>
            Both channels as they are when <strong>Run</strong> is pressed: four records averaged,
            before tracking starts. Turn the pot to full volume first. The default, and right for a pot
            in circuit, where the amplifier around it is part of what has to be taken out. If either
            channel brings back no tone at that moment the run refuses to start and names the channel.
          </td>
        </tr>
        <tr>
          <td>Stored</td>
          <td>
            A reference captured earlier with <strong>Capture reference</strong> — normally with the
            pot bypassed or out of the circuit — and kept with the measurement, as each channel's level
            against the generator. A run can then start with the pot anywhere, and the reference
            survives a change of level. A run set to Stored with nothing stored is refused.
          </td>
        </tr>
        <tr>
          <td>None</td>
          <td>
            No reference: each channel against the generator level. The amplifier's and the
            analyzer's own mismatch is then part of the error, and the curve starts wherever that
            mismatch puts it rather than at 0 dB.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Running it</h2>
    <p>
      <strong>Run</strong> in the bar at the top starts the run and it goes on until
      <strong>Stop</strong>: turn the pot from full volume down to the end stop and back up, as slowly
      as is comfortable — every record is a point, five or so a second at the default speed. A second
      stroke lands on the first and fills in the bins the first went through too fast. Stop keeps
      everything measured; <strong>Save tracking result</strong> stores it, every record with the
      reference it was measured from, and <strong>Clear</strong> empties the chart for a fresh run.
      A run that reaches 20 000 records ends itself and says so.
    </p>

    <h2>Settings</h2>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Tone (Hz)</td>
          <td>The tone on both outputs, snapped to a bin. 1 kHz is where a volume control is normally judged.</td>
        </tr>
        <tr>
          <td>Level, Unit</td>
          <td>
            The generator level, the same on both outputs. Louder reaches further down before the floor
            stops the trace — the input range is held at what full volume needs, so the depth the curve
            reaches is set by the level at the top.
          </td>
        </tr>
        <tr>
          <td>Speed</td>
          <td>
            The record length at 48 kHz. <strong>Fast</strong> (4096 points) gives about ten points a
            second for turning briskly; <strong>Normal</strong> (8192) about five, the default;
            <strong>Deep</strong> (16384) about three, with the floor 3 dB lower so the trace reaches a
            little further down.
          </td>
        </tr>
        <tr>
          <td>Measured from, Capture reference</td>
          <td>The reference, above. The stored figures are shown beside the button, each channel against the generator.</td>
        </tr>
        <tr>
          <td>Floor margin (dB)</td>
          <td>How far above its floor each channel must be for a record to count. Lower reaches further down and lets more noise onto the curve.</td>
        </tr>
        <tr>
          <td>Bin width (dB)</td>
          <td>
            How finely the attenuation axis is divided. Every valid record in a bin is averaged into one
            point; the band round it is their spread.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>What the chart shows</h2>
    <p>
      Attenuation runs from 0 dB at the left to the deepest at the right, error up the side — positive
      where the left channel is the louder. The line is each bin's <strong>mean</strong> error; the
      shaded band round it is the spread of the records in that bin, which is how far the strokes
      disagreed there — backlash and wiper noise, worth seeing and not the gang error a pot is
      specified by. The dashed green lines are the tolerance, drawn down to the depth it applies at,
      and an amber marker shows where the pot is now. The trace stops where the floor stopped it.
    </p>
    <p>
      The card's chips quote both channels' attenuation and the error <strong>now</strong>, the
      largest error inside the tolerance range (<strong>Max</strong>) and the verdict.
      <strong>Autofit</strong> fits the error axis to the curve — never tighter than twice the
      tolerance — and the attenuation axis to where the curve stops. <strong>Set axis</strong> types
      both windows at once, opening on the window on screen, so a drag-zoom followed by
      <strong>Apply</strong> keeps it; From is the left edge and To the deeper right one. The rail's
      <strong>Range</strong> item sets the same windows, <strong>Display</strong> the band, the tolerance
      lines and the line weight, and the card's <strong>View</strong> menu has the same three.
    </p>

    <h2>The tolerance and the verdict</h2>
    <p>
      The <strong>Tolerance</strong> item sets <strong>± (dB)</strong> and <strong>Down to (dB)</strong>
      — by default ±1 dB from 0 down to −60 dB. It is a judgement of the curve rather than a setting
      of the measurement, so changing it after a run re-judges the curve on screen at once, a stored
      result included. Each bin is judged on its mean:
    </p>
    <ul>
      <li><strong>Pass</strong> — every bin from 0 dB down to the depth is inside the tolerance.</li>
      <li><strong>Fail</strong> — at least one bin inside the range is outside it.</li>
      <li>
        <strong>Not reached</strong> — inside so far, but the curve does not get down to the depth:
        turn the pot further, or the floor stopped the trace first. Not a pass, the range it was asked
        to judge not having been measured.
      </li>
    </ul>
    <p>
      The <strong>Measurements</strong> tab in the drawer under the chart has the verdict, the largest
      error and where, how far down the curve reaches, the error at 0, −10 … −60 dB, the record
      counts — on the curve, under the floor margin, thrown away — and the reference. With a stored
      run on the chart it quotes that run beside this one.
    </p>
    <p>
      The <strong>Readouts</strong> tab puts the same figures on large tiles, for reading from the bench
      with a hand on the knob. It opens on the <strong>error the pot is on now</strong>, drawn as a bar
      over ±3 dB with the attenuation under it, then the verdict and the largest error. The tiles of
      the pot's position now — the error, the attenuation and the two levels — read only while the run
      is going, a record left over from before Stop not being where the pot is; one under the floor
      margin is marked rather than hidden. The rest are the curve's, and agree with the Measurements
      tab. <strong>Add measurement</strong> offers the whole list, the error at every attenuation the tab
      quotes included.
    </p>
    <p>
      <strong>The chart's cursor reads the curve onto the tiles.</strong> Stopped, moving the pointer
      over the chart puts the error of the bin under it, and that bin's attenuation, on the Error and
      Attenuation tiles. A click pins the cursor there as a blue line, which then holds while the
      pointer goes to the tiles; a click on the same place releases it. While the run is going only a
      pinned cursor takes the tiles over, so a pointer left resting on the chart cannot freeze the
      figure a hand on the knob is watching. A bin holds the error alone, so at the cursor the two
      levels read n/a rather than a figure from another moment.
    </p>
    <p>
      <strong>Annotations</strong> are notes on the chart — a point or a box — placed from that
      tab and kept with the measurement, as on every other chart; a saved result keeps the ones that
      were on the chart when it was saved, and a report prints them as a numbered table.
    </p>

    <h2>The amber line</h2>
    <p>
      The line above the chart, repeated in the Measurements tab, appears the moment something is
      worth saying and is saved with the result, on the CSV's <code># warning:</code> line and in the report. It says when the input range
      stepped up during the run, when the reference was captured across a break in the audio stream,
      when the generator clipped, and when the run ended itself at 20 000 records.
    </p>

    <h2>Saved results, CSV and report</h2>
    <p>
      A saved result keeps every record, not the curve: opened again it is binned afresh with its own
      reference and bin width, and judged against the tolerance on screen. Stored runs overlay on the
      chart, one dash each, from <strong>History</strong>. The CSV has one row per record — time, both
      levels, both floors, both attenuations, the attenuation and the error, and whether it was valid —
      under <code>#</code> lines carrying the settings, the two reference levels, the floor margin,
      the bin width and any warning. The
      report prints the chart with its annotations, the settings and the Measurements tab, with the
      verdict written out in full. See
      <button type="button" class="manual-link" @click="showPage('saving')">Saving results</button>.
    </p>

    <h2>Against the simulator</h2>
    <p>
      Pick <strong>Stereo pot (turns itself)</strong> in the status bar: a dual-gang pot that turns
      itself down to −96 dB and back every 56 s, starting at full volume, with a tracking error that
      passes 1 dB near −50 dB — so a default run reads <strong>Fail</strong>, and a −20 dBV tone's
      trace stops at about −80 dB. What it should read, and why, is on its own page:
      <button type="button" class="manual-link" @click="showPage('sim-stereo-pot')">Stereo pot (turns itself)</button>.
    </p>

    <div class="manual-note">
      <p>
        A tracking error that stays put when the tone level changes is the pot's. One that moves with
        the tone level is something in the circuit around it, most often a stage near clipping at full
        volume, which the reference has then made part of 0 dB.
      </p>
    </div>
  </div>
</template>
