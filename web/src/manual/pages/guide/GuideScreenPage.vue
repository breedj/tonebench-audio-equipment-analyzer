<script setup lang="ts">
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Finding your way around</h1>

    <p>
      Every measurement screen in the app has the same shape, so once you know one you know all of
      them.
    </p>

    <h2>The four areas</h2>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Where</th>
          <th>What it is</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Far left</td>
          <td>
            The list of your measurements, with <strong>+ New measurement</strong> at the top —
            which opens a card for every kind of measurement there is, grouped, with a sentence on
            each saying what it answers. Click a measurement to switch to it. Nothing starts
            playing when you do.
          </td>
        </tr>
        <tr>
          <td>Left column</td>
          <td>
            <strong>Settings</strong> — what will be measured, and the green button that starts it.
          </td>
        </tr>
        <tr>
          <td>Middle</td>
          <td>The chart, and some numbers above it.</td>
        </tr>
        <tr>
          <td>Right column</td>
          <td>
            <strong>Display</strong> — what gets <em>drawn</em>. Colours, axis ranges, which old
            results to show alongside. Changing anything here is free: it never re-measures and never
            alters what is stored.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      That is the one distinction worth remembering: <strong>left changes the measurement, right
      changes only the picture</strong>. On a narrow window the two columns move below the chart
      instead of beside it, and each can be folded away with the little chevron on its edge to give
      the chart more room.
    </p>

    <h2>The green button</h2>
    <ul>
      <li>
        <strong>Run</strong> — keeps measuring, about twenty times a second, until you press
        <strong>Stop</strong>. This is the one to use while you are adjusting something, because you
        see the effect immediately.
      </li>
      <li>
        <strong>Single</strong> — measures once and stops itself. Use this before saving.
      </li>
      <li>
        <strong>Run sweep</strong> — on the screens that step through a list of frequencies or levels.
        It walks the list once and stops. <strong>Cancel</strong> stops it early, and whatever it
        measured so far stays on screen.
      </li>
    </ul>
    <p>
      <strong>Stop</strong> always silences the generator as well as stopping the measurement.
    </p>
    <p>
      Next to the green button, a coloured dot and a word tell you what is happening:
      <em>Idle</em> before you start, then what it is doing, then <em>Finished</em> — with a
      progress line and a figure or two about the run. Green means it got to the end; red means you
      stopped it or something went wrong. On most screens that sits in a small bar above the chart;
      on <strong>FFT analysis</strong> it is the first thing on the chart's own top row, and the
      progress is the thin coloured line along the top edge of the chart.
    </p>

    <h2>The chart</h2>
    <ul>
      <li>
        <strong>Drag a box</strong> across it to zoom into that region. <strong>Double-click</strong>
        to zoom back out. While you are zoomed, a <strong>Reset zoom</strong> button appears in the
        chart's header — if a curve ever looks cropped, look for that button first.
      </li>
      <li>
        <strong>Move the mouse over it</strong> and the exact frequency and level under the pointer
        are shown.
      </li>
      <li>
        The <strong>expand</strong> button in the top-right corner (four arrows) gives the chart the
        whole window. <strong>Esc</strong> or the same button brings it back.
      </li>
      <li>
        The noise floor is drawn as a <em>band</em>, not a line, because each pixel column covers many
        frequencies and the band shows both the loudest and the quietest. The bottom of the band is
        the true floor.
      </li>
    </ul>

    <h2>The status bar along the bottom</h2>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>What you see</th>
          <th>What it means</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Green dot, a name and <strong>connected</strong></td>
          <td>The analyzer is connected and ready.</td>
        </tr>
        <tr>
          <td><strong>offline</strong> with a Connect button</td>
          <td>No analyzer found. Plug it in and press Connect. This is normal, not a fault.</td>
        </tr>
        <tr>
          <td>Red dot and <strong>removed</strong></td>
          <td>It was unplugged or switched off. Plug it back in and press Connect.</td>
        </tr>
        <tr>
          <td><strong>Analyzer</strong> / <strong>DUT</strong> boxes</td>
          <td>Real hardware or the simulator, and which pretend device the simulator uses.</td>
        </tr>
        <tr>
          <td>
            <strong>Ranging</strong>, <strong>Attenuation</strong> and <strong>Output range</strong>
          </td>
          <td class="manual-wrap">
            Leave Ranging on <strong>Auto</strong> and the other two are readouts: the app chooses
            both for you and it is better at it than you are. <strong>Manual</strong> lets you pick
            them by hand, which is only worth doing when you are comparing a reading against another
            analyzer and need it set up exactly the same way.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Red dots and saving</h2>
    <p>
      A red dot next to a measurement's name means you have changed a setting that is not saved yet.
      <strong>Save</strong> stores the settings back into that measurement; <strong>Save as…</strong>
      makes a new measurement out of them and leaves the original as it was. There is a setting in
      Configuration that saves automatically a moment after every change, and it is on by default, so
      most of the time the dot only flickers.
    </p>
    <p>
      Saving a <em>result</em> — an actual reading — is a separate button, covered in
      <button type="button" class="manual-link" @click="showPage('guide-keeping-results')">
        Keeping your results
      </button>.
    </p>

    <h2>Two buttons worth knowing about</h2>
    <ul>
      <li>
        The <strong>?</strong> at the top of every measurement screen opens the full manual's chapter
        for that screen. It is more detailed than these pages; there is a link at the top of it back
        to the simple version.
      </li>
      <li>
        The <strong>book</strong> button beside Configuration opens this manual anywhere, any time.
      </li>
    </ul>
  </div>
</template>
