<script setup lang="ts">
import SettingsTable from '../components/SettingsTable.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Monitor (warm-up and drift)</h1>

    <p>
      One stimulus held on for minutes or hours, and a reading taken every few seconds, plotted
      against time: <em>THD against time</em>. It is what a valve amplifier does while its cathodes
      and its bias settle, what a solid-state one does as its output stage heats, and whether a
      figure you are about to quote is the amplifier's or the first two minutes of it. Press Run,
      switch the amplifier on, and watch the curves flatten.
    </p>
    <p>
      Every reading is the same arithmetic as a point of a THD sweep — level, frequency, THD, THD+N,
      SNR, H2 and H3 in dBc, and the noise density — so a figure here and the same figure on the
      sweep screen are the same measurement taken at different times.
    </p>

    <h2>How it measures</h2>
    <ul>
      <li>
        <strong>The stimulus never changes.</strong> The tone is configured once and stays on between
        readings, so the DUT warms up under signal and what moves on the chart is the DUT. With
        <strong>Generator off</strong> nothing is played and each reading is the input's band RMS and
        noise density — hum and noise settling as heaters and supplies do.
      </li>
      <li>
        <strong>The input range is probed once and held.</strong> The noise floor moves with the range,
        so a range that hunted would draw steps in the noise and SNR curves that the DUT did not make.
        Only the clip backstop can step it <em>up</em>, if the DUT gets much louder; that reading is
        retaken on the new range, the step is drawn as a dotted line across the chart and counted in
        the amber line above it, and the noise figures after it are on the wider range.
      </li>
      <li>
        <strong>A reading that broke</strong> — audio lost while it was captured, or a range step
        inside it — is taken again once. If the retake breaks too it is kept and drawn with a ring:
        one doubtful reading in a long run is a fact worth seeing, not a reason to leave a hole.
      </li>
      <li>
        <strong>Readings are on a clock.</strong> The interval is from the start of one reading to the
        start of the next, so a run is a time series with an even spacing. A reading that takes longer
        than the interval — a long record with many averages — is refused before the run starts, and
        the panel's estimate says how long each one takes.
      </li>
      <li>
        <strong>The PC is kept awake.</strong> While a run is going Windows is asked not to sleep, a
        sleeping PC being a two-hour log that silently stopped at twenty minutes. The screen may still
        turn off; only the system is held.
      </li>
      <li>
        <strong>It survives a reload.</strong> The run lives in the analyzer, not in the page, so
        closing the browser tab does not stop it, and reopening the screen picks up every reading.
      </li>
    </ul>

    <h2>Settings</h2>
    <SettingsTable
      :rows="[
        ['Stimulus', 'Tone, or Generator off for hum and noise alone.'],
        ['Tone (Hz)', 'The tone held for the whole run. Default 1 kHz.'],
        ['Level and Unit', 'The generator level, in dBV, V or mV. Default −20 dBV.'],
        ['Play on left / right', 'Which outputs carry the tone.'],
        ['Interval (s)', 'From one reading to the next, 1 s to 10 min. Default 5 s.'],
        ['Duration (min)', 'How long the run lasts, up to 24 hours. Default 30 min; Stop always ends it sooner and keeps what was read.'],
        ['Until stopped', 'No duration: the run goes on until Stop, or until it holds 50 000 readings.'],
        ['Record (points)', 'Each reading’s FFT length. Longer is a finer bin and a lower floor, and a longer reading.'],
        ['Averages', 'Records averaged into each reading — a steadier curve at the cost of capture time.'],
      ]"
    />

    <h2>Reading the chart</h2>
    <p>
      The <strong>Figures</strong> item chooses what the left axis draws and, optionally, a second
      figure on the right axis, and which inputs. The chips above the chart read the left-axis figure
      on the first input drawn:
    </p>
    <SettingsTable
      :headings="['Chip', 'What it says']"
      :rows="[
        ['Now', 'The newest reading.'],
        ['Start', 'The first reading.'],
        ['Drift', 'The newest less the first — how far the figure has moved since Run.'],
        ['Min / max', 'The extremes of the run.'],
        ['Settled ±', 'The time from the first reading to the first one after which every reading stays within the tolerance of the newest — counted only once the figure has stayed in that band for at least as long as it took to get there, and for five readings. Not yet until then.'],
      ]"
    />
    <p>
      <strong>Why it has to hold as long as it took.</strong> Compared with the newest reading alone,
      any drift slower than the tolerance per interval looks settled: a warm-up read every 3 s may move
      only 0.04 dB a reading at first, under a 0.05 dB tolerance, and would read <em>settled 9 s</em>
      twelve seconds into a run that is plainly still climbing. So a settle time is quoted only once
      the run has shown it — a three-minute settle needs about six minutes of run before it appears.
    </p>
    <p>
      Each figure has its own settle tolerance in <strong>Figures</strong> — 0.05 dB for the level,
      0.01 % for THD, 1 dB for the SNR and the harmonics — because one number cannot mean the same
      thing in decibels and in percent. Changing a tolerance re-reads the run on screen; nothing is
      measured again. The <strong>Measurements</strong> tab in the drawer lists every figure on every
      input with its start, end, drift, extremes, settle time and the drift rate over the last five
      minutes — the figure to quote for an amplifier that is warm but still creeping.
    </p>
    <p>
      The time axis reads in seconds, minutes or hours as the run grows. Drag to zoom in on a stretch;
      the <strong>Range</strong> item holds the value axis still when <strong>Fit always</strong> is
      off. Stored runs from History are drawn in their own dash, on the left-axis figure, from their
      own start, so two warm-ups — a cold start and one after a short break — overlay directly.
    </p>

    <div class="manual-note">
      <p>
        <strong>Without hardware</strong>, pick
        <button type="button" class="manual-link" @click="showPage('sim-warming-amplifier')">Warming amplifier (τ 60 s)</button>
        in the simulator's DUT list: it warms up from the moment Run is pressed, so a five-minute run
        shows a known settle time.
      </p>
    </div>
  </div>
</template>
