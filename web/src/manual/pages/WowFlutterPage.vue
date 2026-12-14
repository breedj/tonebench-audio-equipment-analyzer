<script setup lang="ts">
import SettingsTable from '../components/SettingsTable.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wow &amp; flutter</h1>

    <p>
      How steadily a turntable or a tape deck turns. A test record or tape carries one steady tone —
      3150 Hz in the IEC, DIN and AES standards, 3000 Hz in NAB and JIS — and every wobble in the
      speed it is played at comes back as a wobble in that tone's frequency. The measurement follows
      the tone's frequency from moment to moment and reads how far, and how fast, it wanders:
      <strong>wow</strong> for the slow variations (an eccentric record or spindle, a capstan out of
      round, below about 6 Hz), <strong>flutter</strong> for the fast ones (a motor's cogging, a
      pinch roller, an idler, up to 200 Hz), and the <strong>speed error</strong> — how far the
      average is from where it should be.
    </p>

    <h2>How it measures</h2>
    <ul>
      <li>
        <strong>The raw stream, not FFT records.</strong> The tone is mixed down to zero, filtered to
        ±600 Hz around it and decimated to about 1.5 kHz; the step in its phase from one sample to the
        next is its frequency. Every figure on this screen is the deviation of that frequency from its
        own average, in % of that average — the standards' definition. The speed error alone is against
        the nominal tone.
      </li>
      <li>
        <strong>The weighting</strong> is CCIR 409-2's, which IEC 60386, DIN 45507 and AES6 share: a
        peak at 4 Hz, where the ear hears a speed variation most, falling about 6 dB an octave either
        side and faster below 0.5 Hz. It is fitted to the standard's sixteen tabulated points within
        0.34 dB, and applied over the whole run at once rather than as a running filter.
      </li>
      <li>
        <strong>What is left out.</strong> The first 3 s are the filters settling — the 0.2 Hz high-pass
        above all — and the last 0.5 s their tail. A dropout, where the tone falls 20 dB below its
        running level, or a break in the stream, is bridged and left out with a second either side,
        and counted. The figures need at least a second of what remains; the standards ask for five
        seconds of reading.
      </li>
      <li>
        <strong>The range is probed once and held</strong>, on the input carrying the tone, the way the
        Monitor holds it: the tone's level does not change, and a range step mid-run would put a hole
        in the stream. A step forced by clipping is named on the warning line.
      </li>
      <li>
        <strong>Readings refresh as the run goes</strong>, the whole capture analysed again every second
        or so. Stop ends the run early and keeps what was read.
      </li>
    </ul>

    <h2>Settings</h2>
    <SettingsTable
      :rows="[
        ['Tone (Hz)', 'The test tone’s nominal frequency: 3150 (IEC, DIN, AES6) or 3000 (NAB, JIS), the two buttons beside it. Anything from 1 to 10 kHz. The speed error is read against it.'],
        ['Source', 'Record: the generator stays off and the tone comes from a record or tape. Play tone: the analyzer plays it on both outputs, for a three-head deck recording and playing back at once, or to read the analyzer’s own residual in loopback. A played tone is snapped onto the analyzer’s bin grid (3150 Hz plays as 3149.41 Hz), and the speed error is reckoned from what was played. Play file: the analyzer plays a .wav on a loop on both outputs (its first channel), as the FFT screen’s Arbitrary stimulus does — a calibration tone with a known deviation, read back in loopback, or a test-tape transfer recorded on a deck. A file is not snapped: the Tone box is the carrier the speed error is read against.'],
        ['File', 'Play file only: the .wav, read when Run is pressed, so it can be changed and run again.'],
        ['Level', 'Play tone and Play file: the level, in dBV, V or mV — a tone’s, or the file’s rms. Default −10 dBV.'],
        ['Duration (s)', 'How long the run reads. Default 30 s, which resolves a 33⅓ rpm record’s once-a-turn wow as a line of its own; 5 s to 10 minutes. Until Stop reads until stopped, ten minutes at most.'],
        ['Left, Right', 'Which inputs read the tone, from the same stream. Default Left.'],
      ]"
    />

    <h2>The figures</h2>
    <SettingsTable
      :headings="['Reading', 'What it is']"
      :rows="[
        ['Weighted 2σ (AES6)', 'Twice the standard deviation of the weighted deviation, read as the level 95 % of it stays under: AES6-2008’s figure. On a single steady sine it is very nearly the sine’s peak.'],
        ['Weighted RMS (JIS)', 'The weighted deviation’s RMS: what JIS and NAB quote, about 0.7 of the 2σ figure on a single sine.'],
        ['Weighted peak', 'The largest weighted excursion of the run.'],
        ['Unweighted peak, RMS', 'The same over 0.2–200 Hz with no weighting.'],
        ['Wow, Flutter (RMS)', 'The unweighted deviation split at 6 Hz: 0.5–6 Hz and 6–200 Hz.'],
        ['Speed error', 'The average frequency against the nominal tone, positive fast. A record pressed or a tape recorded off speed reads here too, so a test record is the reference.'],
        ['Drift', 'Half the swing of the speed below 0.2 Hz over the run: a belt warming, a supply sagging.'],
        ['Analysed, Dropouts', 'How much of the run the figures come from, and how many places were left out.'],
      ]"
    />

    <div class="manual-note">
      <p>
        <strong>The DIN / IEC quasi-peak meter reading is not given.</strong> That meter's figure is the
        weighted deviation read by a detector with a particular rise and fall, defined by how it answers
        tone bursts of given lengths. Neither a peak-to-peak nor a full-wave detector after this
        weighting meets that table for any rise and fall, and the standard's description of the meter
        was not to hand, so rather than quote a figure that would not match a real meter the screen
        quotes AES6's 2σ — the reading that replaced it — and the RMS. On a single steady tone the
        quasi-peak and 2σ readings agree closely; they part on a speed that jumps.
      </p>
    </div>

    <h2>Reading the charts</h2>
    <p>
      <strong>Speed</strong> draws the deviation against time, each input a band from its lowest to its
      highest reading per column, weighted or not (the card's View menu and the Display item). A wow
      shows as a slow swell, flutter as the band's thickness, a dropout as a gap.
      <strong>Spectrum</strong> draws the spectrum of the unweighted deviation, each line the peak
      deviation at one rate: that is the chart that names the part at fault. With a speed picked under
      <strong>Rotation markers</strong> the turntable's rotation rate and its harmonics are drawn on it
      — 0.556 Hz at 33⅓ rpm — and a line on one is named in the Measurements tab: an eccentric record or
      spindle is the 1× line, a warped record the 2×. A tape deck's capstan and pinch roller turn at
      rates its service manual gives. Stored runs from History are drawn in their own dash.
    </p>

    <h2>Wiring</h2>
    <p>
      See <button type="button" class="manual-link" @click="showPage('wiring-wow-flutter')">Wiring: wow &amp; flutter</button>:
      a turntable through its phono stage, a tape deck from its line output. The level does not matter
      to the reading as long as the tone is well above the noise.
    </p>
    <p>
      <strong>On a QA403</strong> a sample-rate change makes the analyzer re-lock its own clock for
      15–30 s with steps of one master-clock cycle, 20.3 ns. At 3150 Hz each is a 0.023° phase step,
      a spike in the deviation far below any transport's — but on a played tone in loopback, which is
      the analyzer measuring itself, wait half a minute after changing the rate.
    </p>

    <p>
      <strong>Checking the meter.</strong> The standards calibrate a flutter meter with a 3150 Hz tone
      frequency-modulated by ±0.1 % at 4 Hz, where the weighting is 0 dB. Played with
      <strong>Play file</strong> through a loopback it must read a weighted peak of 0.100 %, a 2σ of
      0.0997 % (the 95th percentile of |cos|), a weighted and unweighted RMS of 0.0707 %, and one
      spectrum line of 0.100 % at 4 Hz. The file has to loop without a step: a whole number of carrier
      and of modulation cycles, 60 s of 3150 Hz and 4 Hz being one such length.
    </p>

    <div class="manual-note">
      <p>
        <strong>Without hardware</strong>, pick
        <button type="button" class="manual-link" @click="showPage('sim-tape-transport')">Tape 3150</button>
        under Source in the status bar, leave this screen's Source on Record and run for 30 s: a deck
        running 0.300 % fast with 0.100 % of wow at 0.556 Hz and 0.050 % of flutter at 9.6 Hz.
      </p>
    </div>
  </div>
</template>
