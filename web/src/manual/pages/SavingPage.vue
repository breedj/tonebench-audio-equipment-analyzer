<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// How the three things that can be saved sit inside each other, and where a deleted one goes.
const saveFlow = `flowchart TD
  A["Project: one .tbench file"] --> B["Measurement: a named setup"]
  B --> C["Press Run or Single"]
  C --> D["A reading is on screen"]
  D --> E["Press a Save ... result button"]
  E --> F["The result is stored in History"]
  F --> G["Delete moves it to the Trash"]`
</script>

<template>
  <div>
    <h1>Projects, saving and history</h1>

    <p>
      Tonebench can save three different things. Two of them use the word "save", so they are easy to
      confuse. This chapter keeps them apart. It also covers the History list, the trash, screenshots
      and reports.
    </p>
    <table>
      <thead>
        <tr>
          <th>What</th>
          <th>Is</th>
          <th>Saved by</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Project</td>
          <td>A <code>.tbench</code> file. It holds a list of measurements and their results.</td>
          <td>Project ▸ Save, Save As…</td>
        </tr>
        <tr>
          <td>Measurement</td>
          <td>A named, configured instrument. It holds settings, not readings.</td>
          <td>Save, Save as…</td>
        </tr>
        <tr>
          <td>Result</td>
          <td>One actual reading. It is the data on screen, with the settings that produced it.</td>
          <td>The Save … result button. Its name depends on the screen.</td>
        </tr>
      </tbody>
    </table>

    <ManualDiagram
      :chart="saveFlow"
      label="From project to stored result"
      caption="A project holds measurements. A run gives a reading. A Save … result button turns the reading into a result."
    />

    <p>
      The window has a fixed frame: sidebar, measurement bar, rail, chart and drawer. The page
      <button type="button" class="manual-link" @click="showPage('user-interface')">The screen</button>
      explains the frame. This chapter uses its words.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Project</td><td>One file on your disk. It holds all your measurements and results.</td></tr>
        <tr><td>Measurement</td><td>A named setup of one kind. Examples: FFT analysis, THD vs frequency.</td></tr>
        <tr><td>Result</td><td>One stored reading. It belongs to the measurement it was taken under.</td></tr>
        <tr><td>DUT</td><td>Device under test. It is the gear you measure.</td></tr>
        <tr>
          <td>Results drawer</td>
          <td>The strip of tabs under the chart. History and Notes are tabs in it.</td>
        </tr>
        <tr>
          <td>Overlay</td>
          <td>A stored result drawn on the chart beside the live reading, in the same units and window.</td>
        </tr>
        <tr>
          <td>THD</td>
          <td>Total harmonic distortion. It is the distortion that the DUT adds to a pure tone.</td>
        </tr>
        <tr>
          <td>Trash</td>
          <td>Where deleted measurements and results wait until you put them back, or until they expire.</td>
        </tr>
      </tbody>
    </table>

    <h2>Projects</h2>
    <p>
      A project is one file. You open, create and close it from the <strong>Project</strong> menu at
      the top left. The chapter
      <button type="button" class="manual-link" @click="showPage('projects')">Projects</button>
      covers the menu, the welcome screen and where the files go. Two of its items belong here:
    </p>
    <ul>
      <li>
        <strong>Save</strong> (or <kbd>Ctrl</kbd>+<kbd>S</kbd>) saves every changed measurement in the
        project at once. It is enabled only when something is unsaved.
      </li>
      <li>
        <strong>Save As…</strong> writes the project to a new file, with or without its results. You
        continue in the new file. The original stays untouched. Use it to start a variant of a setup
        you want to keep.
      </li>
    </ul>
    <p>
      <strong>Export…</strong> and <strong>Import…</strong> move <em>part</em> of a project between
      files. You pick measurements and the results under them. They are written into another
      <code>.tbench</code> file. That file is an ordinary project, so you can open it or import from
      it.
    </p>
    <p>
      This is how you send a measurement to somebody else, and how theirs comes back in beside yours.
      The
      <button type="button" class="manual-link" @click="showPage('projects')">Projects</button>
      chapter has the whole story. It covers what happens to a name already in use. It also names the
      two things that do not travel with a measurement.
    </p>

    <h2>Measurements</h2>
    <ManualShot
      shot="ui-sidebar-pinned"
      :width="1030"
      :height="900"
      alt="The sidebar pinned open beside the FFT screen. It lists three measurements, with a red dot on the open one. A Trash row with a count of 2 sits at the bottom."
      caption="The measurement list. The red dot marks unsaved settings. Trash is at the bottom."
    />
    <p>The sidebar lists the measurements in the current project.</p>
    <ul>
      <li>
        <strong>+ New measurement</strong> asks for a type, then a name. The types come in four
        sections, from Distortion through Channels.
      </li>
      <li>
        A <strong>✕</strong> appears when you hover over a row. It deletes that measurement and every
        result ever saved under it.
      </li>
      <li>
        The ✕ asks first. It names how many stored results would go.
      </li>
      <li>
        Nothing is destroyed. The measurement and its results go to the <strong>Trash</strong> (below).
        You can put them back there.
      </li>
      <li>
        A <strong>red dot</strong> means unsaved settings. It shows on the measurement's name in the
        measurement bar, and beside the name in the sidebar.
      </li>
    </ul>

    <h3>Save and Save as…</h3>
    <p>These two buttons are in the measurement bar. They store settings, never readings.</p>
    <ul>
      <li><strong>Save</strong> writes the current settings into the selected measurement.</li>
      <li>
        <strong>Save as…</strong> creates a new measurement from the current settings. The current
        measurement reverts to its own last-saved settings. Experimenting never costs you the original.
      </li>
      <li>
        <strong>Autosave measurement settings</strong> is ticked by default. Find it in Configuration ▸
        General. With it ticked, Save happens by itself a moment after every change. The red dot then
        only flickers.
      </li>
    </ul>

    <h3>Switching to another measurement</h3>
    <p>
      The sidebar refuses a switch while something is running. Its rows go grey. The way on is the
      screen's own <strong>Stop</strong> or <strong>Cancel</strong>. This is on purpose. A switch
      would stop the run. A sweep twenty minutes into its grid must not die from a stray click.
    </p>
    <p>With nothing running, selecting another measurement does four things:</p>
    <ol>
      <li>It silences the generator.</li>
      <li>It restores that measurement's own settings.</li>
      <li>It puts back whatever <em>that</em> measurement last measured. It never shows what the one you came from did.</li>
      <li>It draws the results you had ticked on that measurement's chart again.</li>
    </ol>
    <p>
      A measurement's own last run stays. Go to something else and come back. Your sweep, or your
      spectrum, is still there. Two FFT measurements keep their captures apart, so you can switch
      between them to compare. <strong>Save measurement result</strong> on each one writes the capture
      on its own screen.
    </p>
    <p>
      Nothing you ever saved is thrown away by a switch. A run you want to keep goes into History
      first.
    </p>
    <div class="manual-note">
      <p>
        Two things are not kept across a switch, on either screen: the spectrogram's rows and the
        peak-hold trace. Both are a running history of a continuous display, not a capture. Nothing
        stored can redraw them, so they start again when you come back.
      </p>
      <p>
        Reloading the page is a harder reset. The app keeps these captures in memory. After a reload,
        only the measurement that was open still has its own. The others are empty until you run them
        again.
      </p>
    </div>

    <h2>Notes</h2>
    <p>
      <strong>Notes</strong> is a tab of the results drawer, under the chart. Every measurement screen
      has it. A <strong>green dot</strong> on the tab means it holds text. The other tabs vary a
      little by screen, and the page
      <button type="button" class="manual-link" @click="showPage('user-interface')">The screen</button>
      lists them.
    </p>
    <ul>
      <li>
        The Notes tab is free text about the measurement itself. Write the DUT, the wiring, and what
        to look for.
      </li>
      <li>
        The Save and Save as… buttons store it with the measurement. Typing in it marks the
        measurement unsaved, like any setting.
      </li>
      <li>
        When you save a result, the Save dialog starts with a copy of these notes. Keep them or edit
        them for that result.
      </li>
      <li>A report's Description prints both: the notes on the measurement and the notes on the result.</li>
    </ul>

    <h2>Results</h2>
    <p>
      The result button is in the measurement bar. Its name says what the screen produces. It asks for
      a name and notes. The notes start as a copy of the measurement's Notes tab.
    </p>
    <table>
      <thead>
        <tr><th>Screen</th><th>Button</th></tr>
      </thead>
      <tbody>
        <tr><td>FFT analysis</td><td><strong>Save measurement result</strong></td></tr>
        <tr><td>THD vs frequency, THD vs amplitude, IMD vs amplitude</td><td><strong>Save sweep result</strong></td></tr>
        <tr><td>Frequency response, stepped sine</td><td><strong>Save response result</strong></td></tr>
        <tr><td>Crosstalk</td><td><strong>Save crosstalk result</strong></td></tr>
        <tr><td>Impedance</td><td><strong>Save impedance result</strong></td></tr>
        <tr><td>Output impedance</td><td><strong>Save output impedance result</strong></td></tr>
        <tr><td>Potentiometer tracking</td><td><strong>Save tracking result</strong></td></tr>
        <tr><td>Monitor</td><td><strong>Save monitor result</strong></td></tr>
        <tr><td>Input-referred noise</td><td><strong>Save noise result</strong></td></tr>
        <tr><td>Wow &amp; flutter</td><td><strong>Save wow &amp; flutter result</strong></td></tr>
        <tr><td>CMRR</td><td><strong>Save CMRR result</strong></td></tr>
        <tr><td>Impulse response</td><td><strong>Save impulse result</strong></td></tr>
        <tr><td>Oscilloscope</td><td><strong>Save waveform</strong></td></tr>
      </tbody>
    </table>
    <p>
      Stop the measurement first. The Save … result buttons are disabled while one is running. What
      gets stored is what is on screen. A cancelled sweep can be saved. So can a response run that you
      stopped after its first pass.
    </p>
    <p>
      <strong>Clear</strong> sits next to the result button. It empties the display: the chart, the
      previews and the meters. It does not touch anything already saved. It does not change the
      settings.
    </p>

    <h2>History</h2>
    <p>
      Every result belongs to the measurement it was taken under. The <strong>History</strong> tab of
      the results drawer lists them under that measurement's chart. The newest result comes first.
      The number on the tab says how many results there are.
    </p>
    <ManualShot
      shot="ui-drawer-tabs"
      :width="1354"
      :height="236"
      alt="The results drawer with the History tab open. Above two result rows are the From and To date boxes. At the right of the strip are the Import sim button and the count 1/2."
      caption="The History tab. Two results. The first is shown on the chart, in orange. Import sim… and the count 1/2 are at the right of the strip."
    />

    <h3>One row, from left to right</h3>
    <p>Each row is one stored result.</p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Part</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Eye</strong></td>
          <td>
            Press it to draw the result on the chart, beside the live reading. The eye is blue when the
            result is drawn. It is crossed out when the result is hidden. Press it again to hide it.
          </td>
        </tr>
        <tr>
          <td>Colour line</td>
          <td>
            The colour or dash the chart uses for this result. It lets you trace a curve back to a
            name. It is empty while the result is hidden.
          </td>
        </tr>
        <tr>
          <td>Name</td>
          <td>
            The name you gave it. Its notes follow the name in grey. Hover over it to read the full
            notes.
          </td>
        </tr>
        <tr>
          <td><strong>SIM</strong> chip</td>
          <td>
            A violet chip. It means the result was imported from an LTspice simulation. It was not
            measured. See
            <button type="button" class="manual-link" @click="showPage('simulation-import')">Importing a simulation</button>.
          </td>
        </tr>
        <tr>
          <td><strong>SUSPECT</strong> chip</td>
          <td>
            An amber chip. It means the capture behind this result cannot be fully trusted. Hover over
            it to read why. The reasons are listed in the next section.
          </td>
        </tr>
        <tr>
          <td>Date</td>
          <td>When the result was saved, in your computer's date and time format.</td>
        </tr>
        <tr>
          <td>Headline</td>
          <td>
            The THD of the result, one entry per channel. An example is <code>ch0 THD 0.512 %</code>.
            Channel 0 is the left input. A result with no THD figure shows nothing here.
          </td>
        </tr>
        <tr>
          <td>Note icon</td>
          <td>
            A small speech bubble. It lights up when this result's own annotations are drawn on the
            charts. It is faint when the result has none. Hover over it for the count. Press it to
            show the annotations. On a result with none, pressing it lets you add the first.
          </td>
        </tr>
        <tr>
          <td><strong>⋯</strong></td>
          <td>The row's menu. See the next table.</td>
        </tr>
      </tbody>
    </table>

    <h3>The ⋯ menu</h3>
    <ManualShot
      shot="ui-history-menu"
      :width="1354"
      :height="326"
      alt="The menu of a History row, open. It lists Edit, CSV, Report, and a red Delete below a line."
      caption="The ⋯ menu of one row. A measured FFT result offers Edit…, CSV, Report… and Delete."
    />
    <table class="manual-wrap">
      <thead>
        <tr><th>Item</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Edit…</strong></td><td>Opens a dialog where you rename the result or change its notes.</td></tr>
        <tr>
          <td><strong>Re-analyse…</strong></td>
          <td>
            Shown only for an imported simulation, and not for a sweep or a waveform. It rebuilds the
            result from the samples or curves stored with it. You can change the window, FFT size,
            level offset, start time or band. A response run lets you change the band, the bandwidth
            reference or the level offset. An impedance result is turned over, rebuilt from the curve
            stored with it.
          </td>
        </tr>
        <tr>
          <td><strong>CSV</strong></td>
          <td>Downloads the result as a text table that a spreadsheet can open.</td>
        </tr>
        <tr>
          <td><strong>CSV — impulse</strong>, <strong>CSV — curves</strong>, <strong>CSV — harmonics</strong></td>
          <td>
            The impulse response screen offers these three in place of one CSV. Its three data sets
            do not fit in one table.
            <ul>
              <li><strong>CSV — impulse</strong>: the impulse response itself, one row per sample, at full resolution.</li>
              <li><strong>CSV — curves</strong>: the gated magnitude, phase and coherence against frequency.</li>
              <li><strong>CSV — harmonics</strong>: the harmonic-distortion curves against fundamental frequency.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td><strong>Report…</strong></td>
          <td>Opens the Report dialog for this stored result. See "Screenshots and reports" below.</td>
        </tr>
        <tr>
          <td><strong>Delete</strong></td>
          <td>
            Press it once. The menu then asks <em>Move "name" to the trash?</em> with
            <strong>Move to trash</strong> and <strong>Cancel</strong>. Press Move to trash to confirm.
            The result goes to the Trash, not away.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      Esc, a click outside, or a scroll closes the menu. The arrow keys move between its items.
    </p>

    <h3>The strip and the filter</h3>
    <ul>
      <li>
        <strong>From</strong> and <strong>To</strong> are date boxes above the list. They filter the
        list by date. The <strong>To</strong> day is included.
      </li>
      <li>
        <strong>Import sim…</strong> sits at the right of the tab strip. It loads a simulation
        (a <code>.raw</code> or <code>.qraw</code> file) as a trace on this chart. Only some screens offer it: FFT analysis, the frequency response, the
        impedance, THD vs frequency, THD vs amplitude and the oscilloscope.
      </li>
      <li>
        The count at its right reads like <code>1/2</code>. It means one of two results is plotted.
        Hover over it for the words: "n of m history items plotted".
      </li>
      <li>
        When a measurement holds both measured results and imported simulations, the list gets two
        headings: <strong>Measurements</strong> and <strong>Simulations</strong>. With only one kind,
        there are no headings.
      </li>
      <li>
        A list with no results says "No measurements saved yet."
      </li>
    </ul>

    <h3>What suspect means</h3>
    <p>
      A <strong>SUSPECT</strong> result is one the app could not fully trust. The result is still
      stored, and nothing about the DUT is implied. Hover over the chip to read the reasons. The app
      uses these wordings:
    </p>
    <ul>
      <li>Audio was lost while the acquisition ran.</li>
      <li>The generator clipped.</li>
      <li>The input reached its range's full scale and may have clipped.</li>
      <li>It was stopped before every average was taken.</li>
      <li>The tone dropped out part-way through the record. This one is only checked on a Single of one tone.</li>
    </ul>
    <p>
      On a sweep the chip reads differently. It says some points were retaken and still not
      trustworthy. The sweep's chart rings those points one by one. A stepped measurement can also give
      "no tone found above the noise floor". Sweeps and stepped measurements also check that the tone
      did not drop out part-way through a point's record.
    </p>

    <h3>Which results a chart draws</h3>
    <p>
      A measurement's chart draws its own results and no others. Move to another measurement. The
      results drawn on this one are put aside. Come back, and they are drawn again. A reload of the
      page clears this.
    </p>
    <p>
      An eye draws the result in the same units and window as the live reading. The app limits how
      many traces one chart plots. Past that limit the eye is disabled. It never drops a trace
      without telling you.
    </p>

    <h2>The trash</h2>
    <p>
      Deleting a measurement or a saved result moves it to the trash. It is not destroyed.
    </p>
    <ul>
      <li>
        <strong>Trash</strong> (with a trash-can icon) is at the bottom of the measurement list. A count sits beside it when
        it holds anything.
      </li>
      <li>It opens in place of the measurement screen.</li>
      <li><strong>Close</strong> returns you to the measurement you were on, exactly as you left it.</li>
    </ul>
    <ManualShot
      shot="ui-trash"
      :width="1354"
      :height="330"
      alt="The Trash view. A retention box reads 14 days. A deleted THD vs frequency measurement has Restore and Delete permanently buttons. Below it, a greyed FFT heading reads not deleted, only the results below are, with one deleted result."
      caption="The Trash. One deleted measurement, and one deleted result under a measurement that is still in use."
    />

    <h3>How the list is laid out</h3>
    <p>The list has two levels.</p>
    <ul>
      <li>
        A deleted <em>measurement</em> is a block of its own. <strong>Restore</strong> brings it back
        with every result that was stored under it. The row says how many.
      </li>
      <li>Deleted <em>results</em> are listed under their measurement, indented.</li>
      <li>
        When that measurement is still in use, it appears as a greyed heading. The heading reads
        <em>not deleted — only the results below are</em>. You never deleted that measurement, so it
        has no Restore button of its own.
      </li>
    </ul>

    <h3>Rules for restoring</h3>
    <ul>
      <li>
        A result can be restored only while its measurement exists. If you deleted both, restore the
        measurement first. The result's own Restore then becomes available.
      </li>
      <li>
        A result put back under a deleted measurement would stay hidden anyway. The history list shows
        nothing from a measurement in the trash.
      </li>
      <li>
        A result you deleted on its own is <em>not</em> brought back when you restore its
        measurement. You deleted that one deliberately and separately. It stays where you put it.
      </li>
      <li>
        One restore can be refused. You may have deleted a measurement and then made a new one with
        the same name. The two cannot both exist, and the view says so instead of offering Restore.
        Rename either one and the Restore button comes back.
      </li>
    </ul>

    <h3>Destroying things for good</h3>
    <div class="manual-warning">
      <p>
        <strong>Delete permanently</strong> on any row, and <strong>Empty trash</strong> in the header,
        really destroy things. They are the two buttons in the app that cannot be undone. Both say so
        before they act.
      </p>
    </div>
    <p>Everything else in the trash goes by itself.</p>
    <ul>
      <li>
        <strong>Keep deleted items for (days)</strong> sets how long the trash holds an item. The
        default is 14 days. The least you can set is one day.
      </li>
      <li>The clear-out runs when a project is opened.</li>
      <li>
        That setting belongs to this bench, not to the project. It is the same whichever project you
        open.
      </li>
      <li>
        The trash itself lives inside the project file. Each project has its own. Deleting a project
        file takes its trash with it.
      </li>
    </ul>

    <h2>Screenshots and reports</h2>
    <p>
      Two exports sit in the measurement bar, next to the save buttons. A third is in the Project menu
      at the top of the window.
    </p>

    <h3>Screenshot</h3>
    <p>
      <strong>Screenshot</strong> makes a PNG of the chart on screen, after a short dialog.
    </p>
    <ul>
      <li>It is always in the light colour scheme, whatever the window and the theme are doing.</li>
      <li>
        It shows the window on screen, zoom included. It has the measurement's name and a legend above
        the plot, and units on the axes.
      </li>
      <li>
        Every view and projection exports. That covers:</li>
      <li>the spectrum and the distortion sweep;</li>
      <li>the Bode, Nyquist and Nichols responses;</li>
      <li>the impulse screen's five views;</li>
      <li>the impedance curve and its locus.
      </li>
      <li>The history items drawn on the chart come along.</li>
      <li>
        A drawn history item is enough on its own. Press <strong>Clear</strong> to take the live trace
        off the chart. The button stays available for a picture of the stored run by itself.
      </li>
      <li>The button is greyed out only when the chart really has nothing on it.</li>
    </ul>
    <p>The dialog's answers are remembered for the next screenshot.</p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Setting</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Title</strong></td>
          <td>
            Printed centred above the chart. Leave it empty for none. The box opens holding the
            measurement's name, which you can type over.
          </td>
        </tr>
        <tr>
          <td><strong>Save text</strong></td>
          <td>
            Keeps what you type for the next screenshot <em>of that same measurement</em>. A series of
            charts of one DUT then needs the caption once. Every other measurement still opens on its
            own name. Renaming a measurement drops a caption that no longer describes it.
          </td>
        </tr>
        <tr>
          <td><strong>Add date</strong></td>
          <td>
            Prints the date and time at the bottom right. The format is set in Configuration ▸ General ▸
            <strong>Date and time format</strong>.
          </td>
        </tr>
        <tr>
          <td><strong>Image size</strong></td>
          <td>
            From Smallest (500 pixels wide) to XXX Large (2000), in steps of 250. The size covers the
            whole picture, title and date included. A series of screenshots then lines up in a
            document. The chart is drawn at that size, not scaled. A small picture has large labels
            beside its plot. A large one has fine labels.
          </td>
        </tr>
        <tr>
          <td><strong>Aspect ratio</strong></td>
          <td>3 : 2 or 2 : 1.</td>
        </tr>
        <tr>
          <td><strong>Destination</strong></td>
          <td>
            Copy to clipboard, Save to file, or both. A file is a download, named after the
            measurement. The clipboard copy needs the browser window to be the active one.
          </td>
        </tr>
        <tr>
          <td><strong>Colours</strong></td>
          <td>
            <strong>Colour</strong> or <strong>Black and white</strong>. Black and white is for a
            monochrome printer. Every hue becomes its grey. The line styles that tell a history overlay
            from a live curve are kept.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Report…</h3>
    <p>
      <strong>Report…</strong> makes a PDF of the measurement that is open. It is disabled while
      anything is measuring. Two places open it:
    </p>
    <ul>
      <li>
        The measurement bar's <strong>Report…</strong> button. The current measurement starts ticked,
        and so do the history items drawn on the chart. The report shows the chart on screen.
      </li>
      <li>
        The <strong>Report…</strong> item in a History row's ⋯ menu. That one result starts ticked.
      </li>
    </ul>
    <p>
      The dialog lists the measurement's stored results. It also lists the <strong>current
      measurement</strong>, which is the one on screen and not saved, when there is one. Tick the
      ones to include.
    </p>

    <h4>One chart or many</h4>
    <p>With several measurements ticked, you choose how they share a chart:</p>
    <ul>
      <li>
        <strong>one chart with every measurement</strong>. The first is the main curve. The rest are
        history overlays. Each measurement's notes, settings and readings follow beneath, in the same
        order.
      </li>
      <li><strong>a chart per measurement</strong>. Each one has its own notes.</li>
    </ul>

    <h4>Charts: which views go in</h4>
    <p>
      A kind with several views or projections has a checkbox per view under <strong>Charts</strong>.
      Every ticked view goes in. These kinds are:
    </p>
    <ul>
      <li>the response: Bode, Nyquist and Nichols;</li>
      <li>the impulse screen: impulse, response, harmonics and two decays;</li>
      <li>the impedance: Bode and Nyquist.</li>
    </ul>
    <p>
      A view that draws one measurement at a time is drawn once per measurement, even in a combined
      report. These views are the impulse, the harmonics, the decays and the impedance locus.
    </p>

    <h4>Elements: what goes in</h4>
    <p>
      Then you choose the elements: the chart, the description, the settings it ran with, and its
      readings. The description is the notes on the result and on the measurement. The readings depend
      on the kind.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Kind</th><th>Readings in the report</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Response, crosstalk, damping factor</td>
          <td>The Measurements panel.</td>
        </tr>
        <tr>
          <td>The three sweeps: THD vs frequency, THD vs amplitude, IMD vs amplitude</td>
          <td>
            The worst and best figure per channel, and where they sit. Then every point in the chart's
            own metrics table, in the unit the display panel is set to.
          </td>
        </tr>
        <tr>
          <td>Impedance</td>
          <td>
            <p>Three separate boxes:</p>
            <ul>
              <li><strong>Measurements</strong>: the peak, minimum and median |Z|.</li>
              <li>
                <strong>Component values</strong>: the fit for whatever the <strong>Device under
                test</strong> dropdown says is on the fixture. A capacitor gives C, ESR and ESL. An
                inductor gives L and DCR. A loudspeaker gives its Thiele-Small numbers. The caveats
                are the same as the readout panel's.
              </li>
              <li>
                <strong>Equivalent circuit</strong>: the series R and X at the frequency set in the
                readout's <strong>Equivalent circuit at</strong> box. It also gives the inductance or
                capacitance that reactance makes.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Impulse response</td>
          <td>
            <p>
              Its <strong>Measurement</strong> block. It gives the peak, the gate and what the gate resolves.
              It also gives the record, the reference, the records taken, the generator level and the
              removed DUT delay.
            </p>
            <p>
              When harmonics were extracted: each order's level at 100 Hz, 1 kHz and 10 kHz. It also
              gives the frequency up to which each level stays valid.
            </p>
          </td>
        </tr>
        <tr>
          <td>FFT analysis</td>
          <td>
            <ul>
              <li><strong>Metrics</strong>: the readouts you chose with the + on the chart's header strip.</li>
              <li><strong>Harmonics table</strong>.</li>
              <li>
                <strong>Other peaks table</strong>: the strongest lines that are neither the
                fundamental nor a harmonic. It is the one element that names interference for what it
                is. Tick it on any report that asks whether a distortion figure is really distortion.
              </li>
              <li>
                <strong>Annotations</strong>: drawn on the chart as a numbered table. The numbers are
                the labels on the chart image. A result prints the annotations it was saved with.
              </li>
              <li><strong>Oscilloscope</strong> and <strong>Spectrogram</strong>, under the spectrum.</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="manual-note">
      <p>
        Other peaks, the oscilloscope and the spectrogram exist only for the measurement on screen. A
        stored result keeps no peak list, no waveform and no history. The spectrogram also needs the
        display panel to show it.
      </p>
    </div>

    <h4>Defaults and memory</h4>
    <ul>
      <li>
        Until you choose, a report has the current measurement ticked. It has every element but the
        settings, and a chart per measurement.
      </li>
      <li>
        <strong>Charts in black and white</strong> renders every chart in greys, for a monochrome
        printer. It is one setting for every kind.
      </li>
      <li>
        Views, layout and elements are remembered per kind. The next report of the same kind comes out
        the same way.
      </li>
      <li>Which results are ticked is not remembered.</li>
    </ul>

    <h3>Project ▸ Report…</h3>
    <p>
      <strong>Project ▸ Report…</strong> makes one PDF of the whole project. It contains, in order:
    </p>
    <ol>
      <li>A title page with the project's notes.</li>
      <li>A contents list.</li>
      <li>
        The measurements, in the sidebar's order. A stored result gets one chapter each. So does the
        current measurement of the screen that is open, when something has been measured.
      </li>
      <li>
        For a measurement with no result at all, a chapter of its <strong>notes and settings</strong>.
        The report then describes the whole project.
      </li>
    </ol>
    <p>
      Everything is ticked to begin with. Untick what should stay out. Each chapter includes whatever
      its kind's Report dialog last chose, views and elements. Where that dialog has never been used,
      the chapter takes the defaults. The black-and-white setting is the same one the Report dialog
      shows.
    </p>
    <p>
      The charts in a report come from the same code as the charts on screen. They are drawn at the
      report's fixed size, with the display panel's view and axis ranges. For a stored result, those
      are the view and ranges last saved with its measurement.
    </p>
    <p>
      A stored impulse response's decay surfaces are analysed again from its stored impulse, with the
      analysis settings saved with it. The numbers in a report are the ones the panels show, formatted
      the same way.
    </p>

    <h2>A workflow that works</h2>
    <ol>
      <li>Make a project for the amplifier.</li>
      <li>
        Make the measurements you intend to repeat. Examples are "1 kHz THD at 1 W" and "response into
        8 Ω". Save each one once its settings are right.
      </li>
      <li>Run each one. Save a result named for the state of the DUT, such as "stock" or "after recap".</li>
      <li>
        After a change, run the same measurements again. Save results with new names. Press the eye on
        both in the History tab. You see the difference on one chart.
      </li>
    </ol>
    <p>
      A result stores the settings that produced it. A comparison months later is still answerable.
      The stored parameters say exactly what was asked of the DUT.
    </p>
  </div>
</template>
