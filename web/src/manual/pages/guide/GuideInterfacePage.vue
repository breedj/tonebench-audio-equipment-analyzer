<script setup lang="ts">
import ManualShot from '../../components/ManualShot.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Panels, tabs and windows</h1>

    <p>
      This page shows how to move around the screen. Every measurement looks the same, so you only learn it once. It
      is the up-to-date picture of the screen. Some older pages in this guide talk about a left column and a right
      column. The <strong>row of icons</strong> beside the chart replaced them.
    </p>
    <p>
      <strong>Every picture in this guide opens larger.</strong> Move the pointer over it and press the small button
      in its corner.
    </p>

    <h2>A map of the screen</h2>
    <ManualShot
      shot="ui-overview"
      :width="1600"
      :height="900"
      alt="The whole Tonebench window on the FFT screen: top bar, measurement list on the left, row of buttons above the chart, icon column, chart, tabs under the chart and the bar along the bottom."
      caption="The screen after one Single capture."
    />
    <ol>
      <li>The <strong>top bar</strong>: the Project menu and six small icons.</li>
      <li>The <strong>list of measurements</strong>, on the left.</li>
      <li>The <strong>row of buttons</strong> above the chart: the green Run button, Save and the rest.</li>
      <li>The <strong>column of icons</strong> beside the chart. Each opens a panel of settings.</li>
      <li>The <strong>chart</strong>, with a few small number boxes above it.</li>
      <li>The <strong>tabs</strong> under the chart.</li>
      <li>The <strong>bar along the bottom</strong>: the analyzer and its warnings.</li>
    </ol>

    <h2>The top bar</h2>
    <ManualShot
      shot="ui-project-menu"
      :width="1030"
      :height="480"
      alt="The Project menu open under the top bar, listing New, Open, Save, Save As, Properties, Run measurements, Report, Export, Import, Delete and Close."
      caption="The Project menu."
    />
    <p>
      The <strong>Project</strong> menu is where your file lives. A project is one file that holds all your
      measurements and results.
    </p>
    <ul>
      <li><strong>New…</strong> starts a new project file.</li>
      <li><strong>Open…</strong> opens one you made before.</li>
      <li><strong>Save</strong> saves it. You can also press <strong>Ctrl+S</strong>.</li>
      <li><strong>Save As…</strong> makes a copy under a new name.</li>
      <li><strong>Export…</strong> and <strong>Import…</strong> send measurements to someone, or bring some in.</li>
    </ul>
    <p>
      The six small icons at the right are tools. From left to right: calculators, the filter designer, this manual,
      the About box, a bug report and the settings. You can ignore the first two until you need them.
    </p>

    <h2>The list of measurements</h2>
    <ManualShot
      shot="ui-sidebar-pinned"
      :width="1030"
      :height="900"
      alt="The measurement list on the left: a New measurement button, three measurements with a red dot on the open one, and a Trash button showing two."
      caption="The list. The red dot means unsaved changes."
    />
    <ul>
      <li><strong>Click a measurement</strong> to open it. Nothing starts playing.</li>
      <li><strong>+ New measurement</strong> opens a card for every kind of measurement.</li>
      <li><strong>Drag a row</strong> by the dots at its left to change the order.</li>
      <li>The <strong>×</strong> on a row sends it to the <strong>Trash</strong>. You can get it back from there.</li>
      <li>A <strong>red dot</strong> means you changed something and have not saved it yet.</li>
      <li>The <strong>pin</strong> at the top keeps the list open. On a narrow window the list shrinks to icons.</li>
    </ul>

    <h2>The column of icons</h2>
    <ManualShot
      shot="ui-fft-panel"
      :width="1030"
      :height="790"
      alt="The FFT settings panel open beside the column of icons, showing Left and Right switches, Sample rate, FFT size, Window and Averaging."
      caption="Press an icon and its panel opens over the chart."
    />
    <p>
      The icons are in two groups. <strong>Setup</strong> is at the top. It changes <em>what is measured</em>.
      <strong>View</strong> is below it. It changes <em>only the picture</em>.
    </p>
    <ol>
      <li>Press an icon. A panel opens over the chart.</li>
      <li>Change what you need.</li>
      <li>Press <strong>Esc</strong>, or click outside the panel, to close it. Nothing you typed is lost.</li>
    </ol>
    <ul>
      <li>The small <strong>pin</strong> in the panel's header keeps it open beside the chart.</li>
      <li>You can also open the icons from the keyboard. <strong>Alt+1</strong> opens the first one, <strong>Alt+2</strong> the second, and so on.</li>
    </ul>

    <h2>Working the chart</h2>
    <ManualShot
      shot="ui-zoomed"
      :width="1244"
      :height="640"
      alt="A spectrum zoomed in to show the fundamental and its first harmonics, with Reset zoom and Back buttons in the toolbar above the chart."
      caption="After dragging a box on the chart."
    />
    <ul>
      <li><strong>Drag a box</strong> on the chart to zoom in.</li>
      <li><strong>Double-click</strong> the chart, or press <strong>Reset zoom</strong>, to zoom out again.</li>
      <li><strong>Back</strong> goes out one zoom at a time.</li>
      <li>The button with the arrows, at the right above the chart, makes the chart fill the window. Press <strong>Esc</strong> to go back.</li>
      <li><strong>Move the pointer</strong> over the chart to read numbers at that spot.</li>
      <li>The small <strong>+</strong> among the number boxes lets you choose which numbers you see.</li>
      <li><strong>Autofit</strong> fits the chart to what was measured.</li>
    </ul>

    <h2>The tabs under the chart</h2>
    <ManualShot
      shot="ui-drawer-tabs"
      :width="1354"
      :height="236"
      alt="The tabs under the chart, open on History: two stored results, one of them ticked with an eye, and a menu button on each."
      caption="The tabs, open on History."
    />
    <ul>
      <li><strong>Readouts</strong> shows big numbers you can read from across the bench.</li>
      <li>
        <strong>History</strong> lists the results you saved. Click the eye to draw one on the chart. The
        <strong>⋯</strong> button gives you CSV, a report and Delete.
      </li>
      <li><strong>Notes</strong> is for your own comments. A green dot means there is text.</li>
      <li><strong>Annotations</strong> lists the marks you put on the chart.</li>
    </ul>
    <p>
      Click a tab to open the strip. Click it again to close the strip. You can drag a tab away from the strip to put
      it somewhere else. That is optional. It is useful on a second monitor.
    </p>

    <h2>The bar along the bottom</h2>
    <ManualShot
      shot="ui-status-bar"
      :width="1600"
      :height="78"
      alt="The bar along the bottom of the window: a green connected pill, the analyzer box, the DUT box, the Ext. gain badge, Ranging, Attenuation and Output range."
      caption="The bar along the bottom."
    />
    <ul>
      <li>The <strong>green pill</strong> says the analyzer is connected.</li>
      <li><strong>Analyzer</strong> and <strong>DUT</strong> choose the analyzer and, for the simulator, what it pretends to measure.</li>
      <li><strong>Ranging</strong>, <strong>Attenuation</strong> and <strong>Output range</strong> are the input and output ranges. Leave them on <strong>Auto</strong>.</li>
      <li><strong>Ext. gain</strong> is for a probe or divider between your device and the analyzer.</li>
      <li>Red numbers or badges are warnings. See <button type="button" class="manual-link" @click="showPage('guide-problems')">When something looks wrong</button>.</li>
    </ul>

    <h2>Light or dark</h2>
    <p>
      Open <strong>Configuration</strong> (the gear at the far right of the top bar). Choose <strong>Style</strong>:
      <strong>Light</strong>, <strong>Dark</strong> or <strong>Auto</strong>. Auto follows your computer. Screenshots and
      reports are always light, so they print well. The full manual shows what the dark theme looks like.
    </p>

    <h2>If something seems to have vanished</h2>
    <ul>
      <li><strong>A curve is cut off.</strong> Press <strong>Reset zoom</strong>.</li>
      <li><strong>A panel is not there.</strong> Press its icon. It may be pinned on the other side, or in its own window.</li>
      <li><strong>A tab is missing.</strong> Open the <strong>View</strong> menu above the chart. The tab may be switched off.</li>
      <li><strong>The list is grey.</strong> A measurement is running. Press <strong>Stop</strong> first.</li>
      <li><strong>Save is grey.</strong> Nothing is unsaved, or autosave is on.</li>
    </ul>

    <h2>Next</h2>
    <p>
      Read <button type="button" class="manual-link" @click="showPage('guide-keeping-results')">Keeping your results</button>
      to learn how saving works. The full manual goes further on this page, with every menu and every button.
    </p>
  </div>
</template>
