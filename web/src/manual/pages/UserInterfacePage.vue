<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualShot from '../components/ManualShot.vue'
import { INTERFACE_ROWS } from '../interfaceTables'

const { showPage } = useManual()

// The checklist at the end of the page, as a decision tree.
const missing = `flowchart TD
  A["Something has gone missing"] --> B{"What is it?"}
  B -->|"A curve is cut off"| C["Press Reset zoom, or open Set axis and choose Fit level"]
  B -->|"A panel is not there"| D["Press its rail button, or Alt and its number. Look in the right column and in a window"]
  B -->|"A drawer tab is not there"| E["Check the View menu. The tab may be switched off or moved to a card"]
  B -->|"The measurement list is grey"| F["A measurement is running. Stop it first"]
  B -->|"Save is grey"| G["Nothing is unsaved, or autosave is on"]`
</script>

<template>
  <div>
    <h1>The screen: header, panels, drawer and status bar</h1>

    <p>
      This page explains how the window works. It covers the menus, the panels, pinning, dragging and the tabs
      under the chart. Every measurement screen uses the same frame. Learn it once and you can use all of them.
    </p>
    <p>
      The screenshots on this page come from the built-in simulator. You can build the same screens yourself.
      <strong>Every figure in this manual opens larger.</strong> Move the pointer over a figure and press the
      button in its corner. Or Tab to the figure and press Enter.
    </p>

    <h2>The screen in one picture</h2>
    <ManualShot
      shot="ui-overview"
      :width="1600"
      :height="900"
      alt="The whole Tonebench window on the FFT screen: header across the top, measurement list on the left, measurement bar, icon rail, spectrum chart, results drawer tabs and the status bar along the bottom."
      caption="The FFT screen after one Single capture, in the simulator."
    />
    <table>
      <thead>
        <tr><th>Area</th><th>What it is</th></tr>
      </thead>
      <tbody>
        <tr><td>Header</td><td>The Project menu and six buttons. It runs along the top.</td></tr>
        <tr><td>Measurement list</td><td>The measurements in this project. It is on the left.</td></tr>
        <tr><td>Measurement bar</td><td>The name of the measurement and its buttons: Run, Save and the rest.</td></tr>
        <tr><td>Icon rail</td><td>A column of buttons that open the settings panels.</td></tr>
        <tr><td>Chart card</td><td>The chart, with a status strip, a toolbar and a legend row above it.</td></tr>
        <tr><td>Results drawer</td><td>Tabs under the chart: readouts, tables, notes and the stored results.</td></tr>
        <tr><td>Status bar</td><td>The analyzer, its ranges and the warnings. It runs along the bottom.</td></tr>
      </tbody>
    </table>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Panel</td><td>A group of settings. Each rail button opens one.</td></tr>
        <tr><td>Fly-out</td><td>A panel that floats over the chart and closes again.</td></tr>
        <tr><td>Pin</td><td>Keep a panel open beside the chart.</td></tr>
        <tr><td>Drawer</td><td>The strip of tabs under the chart.</td></tr>
        <tr><td>Chip</td><td>A small rounded box that shows one reading or one switch.</td></tr>
        <tr><td>Tile</td><td>A large box in the Readouts tab that shows one reading.</td></tr>
        <tr><td>Dock</td><td>Move a tab out of the drawer and put it somewhere else on the screen.</td></tr>
      </tbody>
    </table>

    <h2>The header</h2>
    <ManualShot
      shot="ui-header"
      :width="1600"
      :height="58"
      alt="The header strip: the Tonebench mark, the Project menu button showing the project name, and six coloured icon buttons at the right."
      caption="The header. The Project menu is on the left and six buttons are on the right."
    />
    <p>The six buttons at the right open these, from left to right:</p>
    <table>
      <thead>
        <tr><th>Button</th><th>What it opens</th><th>More</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Calculators</td>
          <td>A set of small calculators for audio work.</td>
          <td><button type="button" class="manual-link" @click="showPage('calculators')">The calculators</button></td>
        </tr>
        <tr>
          <td>Filter designer</td>
          <td>A workspace to build a filter without a measurement open.</td>
          <td><button type="button" class="manual-link" @click="showPage('filter-chain')">Filter patches</button></td>
        </tr>
        <tr>
          <td>Manual</td>
          <td>This manual.</td>
          <td>
            Use the <strong>?</strong> in the measurement bar to open the chapter for the open measurement.
            The two icons in the manual's header move it to a new tab or a new window, for a second monitor.
            The list under each page title jumps to that page's sections.
          </td>
        </tr>
        <tr>
          <td>About</td>
          <td>The version, the build and the open-source libraries.</td>
          <td></td>
        </tr>
        <tr>
          <td>Report an issue</td>
          <td>Six questions and a zip file for a bug report.</td>
          <td><button type="button" class="manual-link" @click="showPage('reporting-issues')">Reporting an issue</button></td>
        </tr>
        <tr>
          <td>Configuration</td>
          <td>Settings that belong to this machine, not to a project.</td>
          <td><button type="button" class="manual-link" @click="showPage('settings')">Configuration and status bar</button></td>
        </tr>
      </tbody>
    </table>

    <h3>The Project menu</h3>
    <ManualShot
      shot="ui-project-menu"
      :width="1030"
      :height="480"
      alt="The Project menu open under the header, listing New, Open, Save, Save As, Properties, Run measurements, Report, Export, Import, Delete and Close."
      caption="The Project menu, with the first item highlighted."
    />
    <p>
      A <strong>project</strong> is one file with the extension <code>.tbench</code>. It holds your measurements
      and their results. The menu has these items:
    </p>
    <ul>
      <li><strong>New…</strong> creates a project file.</li>
      <li><strong>Open…</strong> opens one.</li>
      <li><strong>Save</strong> saves the project. It is grey while there is nothing to save.</li>
      <li><strong>Save As…</strong> saves a copy under a new name.</li>
      <li><strong>Properties…</strong> shows the project's name and notes.</li>
      <li><strong>Run measurements…</strong> opens the run list. See <em>The run list</em> below.</li>
      <li><strong>Report…</strong> makes one PDF for the whole project.</li>
      <li><strong>Export…</strong> and <strong>Import…</strong> move measurements between project files.</li>
      <li><strong>Delete</strong> deletes the project file. The program asks first.</li>
      <li><strong>Close</strong> closes the project and shows the welcome page.</li>
    </ul>
    <p>
      Use the arrow keys, <strong>Home</strong> and <strong>End</strong> to move through the menu. Press
      <strong>Esc</strong> to close it. <strong>Ctrl+S</strong> is Save. Ctrl+N and Ctrl+O are left to the browser.
    </p>
    <p>
      <strong>You cannot open, close or delete a project while a measurement is running.</strong> Stop it first.
      See <button type="button" class="manual-link" @click="showPage('projects')">Projects</button> for the full
      rules.
    </p>

    <h3>The welcome page</h3>
    <ManualShot
      shot="ui-welcome"
      :width="1280"
      :height="800"
      alt="The welcome page: three cards for New project, Open project and Manual, a strip that offers the simple guide, and a list of three recent projects, one marked file not found."
      caption="The welcome page, with three recent projects. The last one's file is gone."
    />
    <ul>
      <li>The three cards are <strong>New project…</strong>, <strong>Open project…</strong> and <strong>Manual</strong>.</li>
      <li>The strip under them opens the simple guide.</li>
      <li>
        <strong>Recent projects</strong> lists the projects you opened last. Click one to open it. The × removes it
        from the list. A project whose file is gone is struck through and says <em>file not found</em>.
      </li>
      <li>
        Untick <strong>Show welcome page on startup</strong> to open the last project at start instead.
      </li>
    </ul>
    <p>
      A splash screen shows for about three seconds when the program starts. Click it or press any key to skip it.
    </p>

    <h3>The manual</h3>
    <ManualShot
      shot="ui-manual-dialog"
      :width="1080"
      :height="785"
      alt="This manual open on the page about the screen: the edition switch at the top right, the contents column on the left, a link to the simple-guide version of the page, and the first figure."
      caption="This manual, open on this page."
    />
    <ul>
      <li>The switch at the top right chooses the <strong>Full manual</strong> or the <strong>Simple guide</strong>.</li>
      <li>The column on the left is the contents. Click a page to open it.</li>
      <li>A link at the top of a page leads to the same subject in the other manual.</li>
      <li>The links at the foot of a page go to the previous and the next page.</li>
      <li>Press <strong>Esc</strong> or the × to close the manual.</li>
    </ul>

    <h2>The measurement list</h2>
    <ManualShot
      shot="ui-sidebar-pinned"
      :width="1030"
      :height="900"
      alt="The pinned measurement list on the left of the window: New measurement, Run list, three measurements with kind icons and a red dot on the open one, and a Trash button counting two items."
      caption="The list, pinned. The red dot says the open measurement has unsaved changes. The trash holds two items."
    />
    <ul>
      <li><strong>Click a measurement to open it.</strong> Opening a measurement never starts anything.</li>
      <li>
        <strong>+ New measurement</strong> opens a picker. It has four sections and offers every kind of measurement.
      </li>
      <li>
        <strong>Drag a row by its grip</strong> (the dots at its left) to put the measurements in a new order. A blue
        line shows where it will land.
      </li>
      <li>A <strong>red dot</strong> means the measurement's settings have changed and are not saved.</li>
      <li>
        The <strong>×</strong> on a row sends the measurement to the <strong>Trash</strong>. Nothing is destroyed. See
        <em>The trash</em> below.
      </li>
      <li>
        <strong>Run list</strong> opens a dialog that runs several measurements in a row.
      </li>
      <li>
        While anything is measuring, the other rows turn grey. You can still click the open one. Press Stop to unlock
        the rest.
      </li>
    </ul>

    <h3>Pinned and unpinned</h3>
    <ManualShot
      shot="ui-sidebar-rail"
      :width="1280"
      :height="560"
      alt="The unpinned measurement list: only a column of icons shows at rest, and the full list floats open over the chart when the pointer reaches it."
      caption="Unpinned, the list is a column of icons. It floats open over the chart when the pointer reaches it."
    />
    <p>
      The pin button at the top of the list keeps it open as a column 15.4 rem wide. <strong>The pin only works when
      the window is at least 1440 px wide.</strong> In a narrower window the list is always the icon column. The pin is
      remembered and comes back when the window is wide again.
    </p>

    <h3>The picker</h3>
    <ManualShot
      shot="ui-new-measurement"
      :width="1030"
      :height="780"
      alt="The New measurement picker over the screen: cards for FFT analysis, THD vs frequency, THD vs amplitude, IMD vs amplitude, Monitor and Input-referred noise, then the start of the next section."
      caption="The picker. Sections: Distortion, Frequency and time response, Impedance and Channels."
    />
    <p>The picker offers 16 kinds of measurement in four sections:</p>
    <ul>
      <li><strong>Distortion:</strong> FFT analysis, THD vs frequency, THD vs amplitude, IMD vs amplitude, Monitor, Input-referred noise.</li>
      <li><strong>Frequency and time response:</strong> Frequency response, Impulse response, Stepped sine response, Wow &amp; flutter, Oscilloscope.</li>
      <li><strong>Impedance:</strong> Impedance, Output impedance and damping factor.</li>
      <li><strong>Channels:</strong> Crosstalk, Common-mode rejection (CMRR), Potentiometer tracking.</li>
    </ul>

    <h3>The trash</h3>
    <ManualShot
      shot="ui-trash"
      :width="1354"
      :height="330"
      alt="The trash view: a box for how many days deleted items are kept, a deleted measurement with Restore and Delete permanently buttons, and a deleted result of a measurement that is not itself deleted."
      caption="The trash. A deleted measurement and a deleted result, each with Restore and Delete permanently."
    />
    <ul>
      <li>Deleting a measurement or a result moves it here. It is not destroyed.</li>
      <li><strong>Restore</strong> brings it back. A restored measurement brings all its results with it.</li>
      <li><strong>Delete permanently</strong> destroys one item. <strong>Empty trash</strong> destroys all of them.</li>
      <li>
        <strong>Keep deleted items for (days)</strong> sets how long items stay. Older ones are destroyed when the
        project is next opened. The setting belongs to this machine, not to the project.
      </li>
    </ul>

    <h2>The measurement bar</h2>
    <ManualShot
      shot="ui-measurement-bar"
      :width="1354"
      :height="56"
      alt="The measurement bar of the FFT screen: the name, Run, Single and Stop buttons, then Save, Save as, Save measurement result, Clear, Screenshot, Report and a question mark."
      caption="The FFT screen's bar."
    />
    <p>The bar has the same shape on every screen. Only the run buttons change with the kind of measurement.</p>
    <ManualShot
      shot="ui-measurement-bar-sweep"
      :width="1354"
      :height="56"
      alt="The measurement bar of a sweep: Run sweep in place of Run and Single, and Save sweep result in place of Save measurement result."
      caption="A sweep's bar: Run sweep, and Save sweep result."
    />
    <ManualShot
      shot="ui-measurement-bar-scope"
      :width="1354"
      :height="56"
      alt="The measurement bar of the oscilloscope: Autoset, Force trigger, Run, Single and Stop, and Save waveform."
      caption="The oscilloscope's bar adds Autoset and Force trigger."
    />
    <table>
      <tbody>
        <tr>
          <td>Name and red dot</td>
          <td>The open measurement. The dot appears while its settings are unsaved.</td>
        </tr>
        <tr>
          <td>Run buttons</td>
          <td>
            <strong>Run</strong>, <strong>Single</strong>, <strong>Stop</strong> and, on sweeps, <strong>Run
            sweep</strong> and <strong>Cancel</strong>. Some measurements show <strong>Continue</strong> while they
            wait for you to change the wiring. The oscilloscope adds <strong>Autoset</strong> and <strong>Force
            trigger</strong>.
          </td>
        </tr>
        <tr>
          <td>Save</td>
          <td>Saves the measurement's settings. It is grey when nothing has changed.</td>
        </tr>
        <tr>
          <td>Save as…</td>
          <td>Saves the settings as a new measurement in this project.</td>
        </tr>
        <tr>
          <td>Save … result</td>
          <td>
            Stores what is on screen as a result. The label names the kind, for example <strong>Save measurement
            result</strong>, <strong>Save sweep result</strong> or <strong>Save waveform</strong>. It is grey while a
            run is going and while there is nothing to store.
          </td>
        </tr>
        <tr>
          <td>Clear</td>
          <td>Empties the chart. It does not touch anything saved.</td>
        </tr>
        <tr>
          <td>Screenshot</td>
          <td>Saves a picture of the chart. The picture is always in the light theme.</td>
        </tr>
        <tr>
          <td>Report…</td>
          <td>Makes a PDF report of the measurement.</td>
        </tr>
        <tr>
          <td>?</td>
          <td>Opens this manual at the chapter for the open measurement.</td>
        </tr>
      </tbody>
    </table>
    <p>
      See <button type="button" class="manual-link" @click="showPage('saving')">Projects, saving and history</button>
      for what is stored.
    </p>

    <h2>The icon rail and its panels</h2>
    <p>
      The rail is the narrow column of buttons beside the chart. It has two groups.
    </p>
    <ul>
      <li><strong>Setup</strong> is at the top. It decides <em>what is measured</em>.</li>
      <li><strong>View</strong> is below it. It decides only <em>what is drawn</em>.</li>
    </ul>
    <p>
      The group matters. Changing something under Setup changes the measurement. Changing something under View
      changes the picture only.
    </p>

    <h3>Opening a panel</h3>
    <ManualShot
      shot="ui-rail-flyout"
      :width="1030"
      :height="790"
      alt="The Generator panel open as a fly-out over the left of the chart, beside the rail, with a pin and a close button in its header and the chart behind it."
      caption="The Generator panel as a fly-out. The chart behind it did not move."
    />
    <ol>
      <li>Press a rail button. Its panel opens over the left of the chart.</li>
      <li>Change what you need. Everything you type is kept when the panel closes.</li>
      <li>
        Close it. Press the same button again, press <strong>Esc</strong>, use the <strong>×</strong>, or click
        anywhere outside the panel.
      </li>
    </ol>
    <ul>
      <li>The chart does not move or resize.</li>
      <li>Pressing another rail button swaps the panel.</li>
      <li>A dialog opened from a panel, such as the stimulus picker, leaves the panel open.</li>
    </ul>

    <h3>Pinning a panel</h3>
    <ManualShot
      shot="ui-rail-pinned"
      :width="1600"
      :height="900"
      alt="The FFT screen with the Generator and FFT settings panels pinned in a column on the left of the chart and the Display panel pinned in a second column on the right, the chart narrowed between them."
      caption="Generator and FFT settings pinned on the left, Display pinned on the right."
    />
    <p>The header of every panel has three buttons:</p>
    <ul>
      <li><strong>Pin</strong> keeps the panel open as a column beside the chart. The chart narrows to make room.</li>
      <li>
        <strong>⇄</strong> (shown on a pinned panel) moves it to a second column on the right of the chart, and back.
      </li>
      <li>
        <strong>Window</strong> opens the panel in a browser window of its own. See <em>Panels in their own
        window</em> below.
      </li>
    </ul>
    <p>When panels are pinned:</p>
    <ul>
      <li>They stack in the order you pinned them.</li>
      <li>Drag a panel by its grip to change the order. Drag it onto the other column to move it there.</li>
      <li>The chevron in a panel's header collapses and opens it.</li>
      <li>Unpin it and it becomes a fly-out again.</li>
      <li>Pressing the rail button of a pinned panel scrolls to it.</li>
    </ul>

    <h3>Panels in their own window</h3>
    <ul>
      <li>The window button opens the panel in a separate browser window. This suits a second monitor.</li>
      <li>It is the same panel. What you change there changes here at once.</li>
      <li>The browser must allow pop-ups for this page. If it does not, a note says so.</li>
      <li>Closing the window puts the panel back in the left column.</li>
      <li>Reloading the page closes the windows. The chart column then offers a <strong>Reopen</strong> button.</li>
      <li>A window follows the measurement that is open. For a measurement without that panel, it says so.</li>
    </ul>

    <h3>Keyboard</h3>
    <p>
      <strong>Alt+1</strong> to <strong>Alt+9</strong> press the rail buttons from top to bottom. The foot of the rail
      shows the range, for example <em>Alt 1–7</em>. If you prefer <strong>Ctrl</strong>, choose it under
      Configuration ▸ General ▸ <strong>Panel shortcuts</strong>.
    </p>

    <h3>What is on the rail of each measurement</h3>
    <p>
      The rail items differ from one measurement to the next. This table is built from the program itself, so it
      is always current.
    </p>
    <table>
      <thead>
        <tr><th>Measurement</th><th>Setup</th><th>View</th></tr>
      </thead>
      <tbody>
        <tr v-for="r in INTERFACE_ROWS" :key="r.id">
          <td>{{ r.kind }}</td>
          <td>{{ r.setup.join(', ') }}</td>
          <td>{{ r.view.join(', ') }}</td>
        </tr>
      </tbody>
    </table>

    <p>
      The program remembers the pins, the columns, the windows and the open drawer tab <strong>per kind of measurement</strong>. It keeps them on this machine. They are not stored in the project file.
    </p>
    <p>
      Hover over the small icon in a panel's header to read what the panel does. The hint is also there for screen
      readers.
    </p>

    <h2>The chart card</h2>
    <ManualShot
      shot="ui-chart-card"
      :width="1240"
      :height="112"
      alt="The three rows above a spectrum: a status strip with Stopped and a progress bar, a toolbar of readout chips with Autofit, Set axis, Reset zoom and View, and a legend row with the L and R channel buttons and a pill for each trace."
      caption="The three rows above the plot, with both stored results ticked in History."
    />
    <p>Three rows sit above every chart.</p>
    <ol>
      <li><strong>The status strip</strong> shows the state (Idle, Acquiring, Stopped), a progress bar and the run settings.</li>
      <li>
        <strong>The toolbar</strong> has the readout chips, then <strong>Autofit</strong>, <strong>Set axis</strong>, the
        zoom buttons and <strong>View</strong>.
      </li>
      <li>
        <strong>The legend row</strong> has the channel buttons and a pill for each trace. It adds a pill for each stored result you have ticked.
      </li>
    </ol>
    <p>
      The FFT page describes every chip and pill. The other screens add or drop a few. The idea is the same
      everywhere. See <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
    </p>

    <h3>Readout chips</h3>
    <ul>
      <li>A chip is one reading, such as <em>L · THD % 0.51170 %</em>.</li>
      <li>The <strong>+</strong> at the end of the row picks which chips appear.</li>
      <li>The <strong>×</strong> on a chip removes it.</li>
      <li>A reading that does not apply to the stimulus shows <code>n/a</code>. Hover it to see why.</li>
    </ul>

    <h3>Set axis</h3>
    <ManualShot
      shot="ui-set-axis"
      :width="1030"
      :height="430"
      alt="The Set axis popover under the toolbar, with Units, Top and Bottom for the level axis, From and To for frequency, three shortcut chips and an Apply button."
      caption="Set axis. You can type 2k5 for 2500 Hz."
    />
    <ul>
      <li>Type a window for each axis, then press <strong>Apply</strong>. All values apply together, or none do.</li>
      <li>A window the wrong way round is refused. The reason shows under the boxes.</li>
      <li>It opens on the window on screen. To keep a zoom, zoom first, then open Set axis and press Apply.</li>
    </ul>

    <h3>The View menu</h3>
    <ManualShot
      shot="ui-view-menu"
      :width="1030"
      :height="520"
      alt="The View menu under the toolbar: switches for thick lines and data points, harmonic markers with dBc and dBV, and the extra views Spectrogram, Oscilloscope, Harmonics and Other peaks, and Autofit when measurement done."
      caption="The View menu of the FFT screen."
    />
    <ul>
      <li>It holds switches for how the chart is drawn.</li>
      <li>On some screens it also decides which extra tabs the drawer has.</li>
      <li>Esc or a click elsewhere closes it.</li>
    </ul>
    <p>
      Set axis, View and the legend row are shortcuts. They change the same settings as the View panels on the rail.
    </p>

    <h3>Zooming</h3>
    <ManualShot
      shot="ui-zoomed"
      :width="1244"
      :height="640"
      alt="A spectrum zoomed to 800 Hz to 5 kHz showing the fundamental and its harmonics as separate lines, with Reset zoom and Back buttons in the toolbar."
      caption="After dragging a box around 500 Hz to 5 kHz. The toolbar gains Back and Reset zoom."
    />
    <ul>
      <li>Drag a box on the plot to zoom both axes.</li>
      <li>A nearly flat drag zooms the frequency axis only. A nearly upright drag zooms the level axis only.</li>
      <li><strong>Back</strong> steps out one zoom. <strong>Reset zoom</strong> or a double-click returns to the full window.</li>
      <li>The expand button at the right of the toolbar makes the chart fill the window. Press Esc to return.</li>
      <li>Drag the small grip at the bottom of the chart to change its height. Double-click it to fit.</li>
      <li>
        A small amber triangle in a corner of the plot means some data lies outside the window you see.
      </li>
      <li>Hover over the plot to read values. Click to pin a reading to that point.</li>
    </ul>
    <p>
      A zoom shows more of the measurement. It does not blow up the picture. See
      <button type="button" class="manual-link" @click="showPage('charts')">Reading the charts</button>.
    </p>

    <h2>The results drawer</h2>
    <ManualShot
      shot="ui-drawer-tabs"
      :width="1354"
      :height="236"
      alt="The results drawer open on History: eight tabs from Readouts to History, a date filter, and two stored results, one with its eye open and a coloured line, each with a menu button."
      caption="The drawer open on History, with all eight FFT tabs on."
    />
    <p>
      The drawer sits under the chart and shows one tab at a time. It opens downward. The chart keeps its size and the
      column scrolls. Press a tab to open the drawer on it. Press the open tab, or the chevron at the right, to
      close it. The app remembers the tab for next time.
    </p>

    <h3>What is in the drawer of each measurement</h3>
    <p>This table is built from the program. An asterisk marks a tab that is only there sometimes.</p>
    <table>
      <thead>
        <tr><th>Measurement</th><th>Tabs, left to right</th></tr>
      </thead>
      <tbody>
        <tr v-for="r in INTERFACE_ROWS" :key="r.id">
          <td>{{ r.kind }}</td>
          <td>{{ r.tabs.map((t) => (r.optionalTabs.includes(t) ? t + '*' : t)).join(', ') }}</td>
        </tr>
      </tbody>
    </table>
    <p>
      The three tabs at the right are always <strong>Annotations</strong>, <strong>Notes</strong> and
      <strong>History</strong>. A green dot on Notes means it holds text.
    </p>

    <h3>History</h3>
    <ManualShot
      shot="ui-history-menu"
      :width="1354"
      :height="326"
      alt="The menu of a History row open above the row, offering Edit, CSV, Report and Delete."
      caption="The ⋯ menu of a History row."
    />
    <p>Each stored result is one row.</p>
    <ul>
      <li>The <strong>eye</strong> draws the result on the chart, or takes it off. The coloured line is its colour.</li>
      <li>Then come its name, its date and a headline reading such as <em>ch0 THD 0.512 %</em>.</li>
      <li>A note icon appears when the result has annotations.</li>
      <li>
        The <strong>⋯</strong> menu has <strong>Edit…</strong>, <strong>CSV</strong>, <strong>Report…</strong> and
        <strong>Delete</strong>. An imported simulation also offers <strong>Re-analyse</strong>.
      </li>
      <li><strong>From</strong> and <strong>To</strong> above the list filter the rows by date.</li>
      <li><strong>Import sim…</strong> brings in a circuit simulation. The count at its right says how many are plotted.</li>
    </ul>

    <h3>Readouts</h3>
    <ManualShot
      shot="ui-readouts-tab"
      :width="1354"
      :height="440"
      alt="The Readouts tab: large tiles for THD+N percent with a bar, RMS volts with a bar, frequency in hertz and SINAD, each tile marked with the channel it reads."
      caption="The Readouts tab, with its default tiles."
    />
    <p>
      The tab shows large tiles, for reading from across the bench. Drag a tile by its title bar to move it. Drag its
      corner to resize it. <strong>Add measurement</strong> adds a tile. See
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button> for the tile
      editor.
    </p>

    <h3>Moving a tab out of the drawer</h3>
    <ManualShot
      shot="ui-dock-map"
      :width="1354"
      :height="720"
      alt="A tab being dragged off the drawer. A small map over the chart lists the places it can go: above the chart, between chart and tabs, in the tabs, below the tabs and in its own window, with the current place marked here now."
      caption="Dragging the Notes tab. The map shows where it can go."
    />
    <ol>
      <li>Drag a tab along the strip to change the order of the tabs.</li>
      <li>Drag it off the strip to see the map of places.</li>
      <li>Drop it on a place. The panel then becomes a card there, and its tab leaves the strip.</li>
    </ol>
    <p>
      While you drag, press the number printed on a row to choose it. Press <strong>W</strong> for its own window.
      Press <strong>Esc</strong> to call the drag off. A card has a grip, a <strong>⋯</strong> menu and a
      <strong>×</strong> that puts it back on the tabs.
    </p>

    <h2>The status bar</h2>
    <ManualShot
      shot="ui-status-bar"
      :width="1600"
      :height="78"
      alt="The status bar along the bottom: a green connected pill with a Simulated tag, the Analyzer picker, the simulator switches, the DUT picker, Ext. gain, Ranging, Attenuation and the output range with an unbalanced chip."
      caption="The status bar while the simulator is selected."
    />
    <table>
      <tbody>
        <tr><td>Pill</td><td>Says <em>connected</em>, <em>offline</em> or <em>removed</em>. A <strong>Connect</strong> or <strong>Retry</strong> button appears when the analyzer is not there.</td></tr>
        <tr><td>Analyzer</td><td>Picks the QA40x, a sound card, a split of two devices, or the simulator. The gear beside it opens that device's settings.</td></tr>
        <tr><td>Simulator controls</td><td>Noise, Hum, Harmonics, Crosstalk, Zout, Load, the test source and the DUT model. They appear only for the simulator.</td></tr>
        <tr><td>Ranging, Attenuation, Output range</td><td>The input and output ranges. <strong>AUTO</strong> means the program picks them. <strong>UNBAL</strong> means the output is unbalanced.</td></tr>
        <tr><td>Ext. gain</td><td>The gain of a probe or divider between the DUT and the analyzer. Click it to change it.</td></tr>
        <tr><td>Warnings</td><td>Red or amber badges for dropped audio, a clipped generator and an input over range.</td></tr>
      </tbody>
    </table>
    <ManualShot
      shot="ui-status-offline"
      :width="1600"
      :height="78"
      alt="The status bar with the QA40x picked and no analyzer attached. A grey pill says QA40x offline, the Analyzer picker shows QA40x, and a Connect button sits beside the gear. The temperature readings show dashes."
      caption="The status bar when you pick the QA40x and nothing is plugged in. Plug the analyzer in and press Connect."
    />
    <ManualShot
      shot="ui-ext-gain-popover"
      :width="1030"
      :height="340"
      alt="The external gain popover opened from the status bar: preset chips 1:1, 10:1 and 100:1, boxes for the left and right gain, and a unit selector."
      caption="The Ext. gain popover. A 10:1 divider is −20 dB."
    />
    <p>
      See <button type="button" class="manual-link" @click="showPage('settings')">Configuration and status bar</button>
      for every item and every warning.
    </p>

    <h2>Dialogs you can open from anywhere</h2>
    <h3>Configuration</h3>
    <ManualShot
      shot="ui-config-dialog"
      :width="1030"
      :height="661"
      alt="The Configuration dialog on its General tab: Style, Decay surfaces, Date and time format, Panel shortcuts, and three ticked boxes for updates, the welcome page and autosave."
      caption="Configuration ▸ General."
    />
    <ul>
      <li><strong>General:</strong> Style (the theme), Decay surfaces, Date and time format and Panel shortcuts. It also has three boxes: Check for updates, Show welcome page on startup and Autosave measurement settings.</li>
      <li><strong>Acquisition:</strong> Capture delay, Mains frequency and the programmable load.</li>
      <li><strong>Impedance:</strong> the fixture and its stored calibration.</li>
      <li><strong>Diagnostics:</strong> logging and recordings.</li>
    </ul>
    <p>
      With <strong>Autosave measurement settings</strong> ticked, settings are saved as you change them. Untick it to
      get the red dot and the Save button.
    </p>

    <h3>The run list</h3>
    <ManualShot
      shot="ui-run-list"
      :width="1030"
      :height="758"
      alt="The Run list dialog: a list of measurements with tick boxes and a wiring button with a small picture for each, the running order, a result name box, and Cancel and Start buttons."
      caption="The run list. Tick the measurements, choose the wiring, and press Start."
    />
    <p>
      The run list runs several measurements one after another and saves each result. Open it from the Project menu or
      from the list. See <button type="button" class="manual-link" @click="showPage('run-list')">Run list</button>.
    </p>

    <p>
      The other dialogs have their own pages: the calculators, the filter designer, reporting an issue and the
      manual. Confirmation dialogs ask before they delete anything or discard unsaved changes.
    </p>

    <h2>Light, dark and auto</h2>
    <p>
      Choose the theme under Configuration ▸ General ▸ <strong>Style</strong>: <strong>Light</strong>,
      <strong>Dark</strong> or <strong>Auto</strong>. Auto follows your computer. The charts repaint at once.
    </p>
    <ManualShot
      shot="ui-dark"
      :width="1600"
      :height="900"
      alt="The same FFT screen as the first picture, in the dark theme: dark panels and a dark chart with the same spectrum."
      caption="The dark theme. This is the only dark picture in the manual."
    />
    <p>
      <strong>Screenshots and reports are always in the light theme</strong>, whatever theme you choose, so they print
      well. Every other picture in this manual is the light theme too.
    </p>

    <h2>Keyboard and pointer</h2>
    <table>
      <thead>
        <tr><th>Do this</th><th>What happens</th></tr>
      </thead>
      <tbody>
        <tr><td>Ctrl+S</td><td>Saves the project.</td></tr>
        <tr><td>Alt+1 … Alt+9</td><td>Opens the rail buttons. Ctrl instead of Alt if you chose it.</td></tr>
        <tr><td>Esc</td><td>Closes a fly-out, a popover, a menu, a dialog or a drag. In an expanded chart it returns to the page.</td></tr>
        <tr><td>Arrow keys, Home, End</td><td>Move through the Project menu and the drawer tabs.</td></tr>
        <tr><td>Drag a box on a chart</td><td>Zooms.</td></tr>
        <tr><td>Double-click a chart</td><td>Resets the zoom.</td></tr>
        <tr><td>Drag a grip, a tab, a tile or a row</td><td>Moves it.</td></tr>
        <tr><td>Arrow keys on a tile</td><td>Move a focused tile one cell.</td></tr>
        <tr><td>Number keys, W, Esc while docking</td><td>Choose a place, choose a window, or cancel.</td></tr>
        <tr><td>Enter on a focused figure in this manual</td><td>Opens it larger.</td></tr>
      </tbody>
    </table>

    <h2>What is remembered, and where</h2>
    <table>
      <thead>
        <tr><th>Kept in</th><th>What</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>The project file</td>
          <td>Measurements, their settings and notes, results, annotations and the run-list selection.</td>
        </tr>
        <tr>
          <td>This machine</td>
          <td>
            Pinned panels, columns, windows, the drawer tab, Readouts tiles, the sidebar pin, recent projects,
            calibrations and Configuration.
          </td>
        </tr>
        <tr>
          <td>This browser</td>
          <td>The theme and the decay-surface choice.</td>
        </tr>
        <tr>
          <td>Nothing</td>
          <td>Peak-hold, the spectrogram's rows and the zoom history. They start again with each run.</td>
        </tr>
      </tbody>
    </table>

    <h2>If something seems to have gone missing</h2>
    <ManualDiagram
      :chart="missing"
      label="A decision tree. A cut-off curve: press Reset zoom. A missing panel: press its rail button and look in the right column and in a window. A missing tab: check the View menu. A grey list: stop the running measurement. A grey Save: nothing is unsaved, or autosave is on."
      caption="Where to look first."
    />
    <p>
      A chart that is empty after you switch measurements is normal. Each measurement keeps its own display, and a
      running measurement belongs to the screen it started on.
    </p>
  </div>
</template>
