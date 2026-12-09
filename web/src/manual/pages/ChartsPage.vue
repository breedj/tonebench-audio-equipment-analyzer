<script setup lang="ts">
import SettingsTable from '../components/SettingsTable.vue'
</script>

<template>
  <div>
    <h1>Reading the charts</h1>

    <p>
      Every measurement screen has the same three-column shape: settings on the left, the chart in
      the middle, display options on the right. On a window narrower than 1280 px the display
      options move under the chart so it keeps its width, and narrower than 1024 px the three
      stack into one column. The settings rail decides what is
      <em>measured</em>; the display rail decides only what is <em>drawn</em>, so changing anything
      there is free — it never re-runs a measurement and never alters stored data.
    </p>
    <p>
      Each rail has a thin strip on its chart-side edge with a chevron: press it to fold the rail
      away to that edge and give the chart the width, press the strip again to bring it back.
      Whether each rail is folded is remembered on this machine, for every browser tab, like the
      sidebar's pin. The display rail folds only where it is a column, from 1280 px up.
    </p>
    <p>
      The <strong>FFT analysis</strong> screen is laid out differently. It is the first screen in
      the new layout, which the others will follow one at a time. Both columns are replaced by one
      narrow rail of icons whose panels float over the chart or are pinned beside it; that page
      describes how.
    </p>

    <h2>Height and expanding</h2>
    <p>
      A chart takes the height of the window less the header and the status bar, so scrolled to
      the top it is in view completely; on the FFT screen it also leaves room for one line of the
      metrics above it, however many lines they wrap to. The window can be made shorter than a
      chart is willing to go, at which point the chart scrolls rather than squashes.
    </p>
    <p>
      The <strong>expand</strong> button in a chart's top-right corner — four arrows to the corners
      — spreads that chart over the whole window, with everything else out of the way. The same
      button, now four arrows to the centre, or <strong>Esc</strong> brings it back. The chart is
      the same one, still live, still zoomable; nothing is re-measured.
    </p>

    <h2>Zooming</h2>
    <p>
      <strong>Drag a box across the plot to zoom into it</strong> — both axes, on every chart that
      zooms. A drag that stays within about a dozen pixels of vertical is read as a frequency-only
      zoom and keeps the whole level axis, and one within a dozen pixels of horizontal zooms the
      level axis alone; anything wider than that is a box and zooms both.
    </p>
    <p>
      <strong>Double-click the plot to zoom back out.</strong> While a chart is zoomed, three
      buttons appear in its header, and they are the only visible sign that the axes are no longer
      the window the display rail names — so if a curve looks cropped, look there first.
    </p>
    <table>
      <thead>
        <tr>
          <th>Button</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Back</td>
          <td>
            One step out: the window before the last drag. Zoom in three times and three presses
            retrace them, the last landing back at the display rail's own window. Only there when
            there is a step to go back to.
          </td>
        </tr>
        <tr>
          <td>Set axis</td>
          <td>
            Makes the zoom the window: it writes what is on screen into the display rail's own
            boxes, so it survives the next pass, is saved with the measurement and is what a report
            draws. The two Bode screens set their frequency boxes to the nearest offered values
            <em>outward</em>, those being dropdowns; every other screen takes the window exactly.
          </td>
        </tr>
        <tr>
          <td>Reset zoom</td>
          <td>Back to the display rail's window in one press, forgetting the steps — the same thing a double-click does.</td>
        </tr>
      </tbody>
    </table>
    <p>
      Zooming the spectrum chart does more than scale the picture: the server re-sends that
      frequency window at full resolution, so a zoomed spectrum genuinely resolves more than the
      overview did — down to one FFT bin per column if you zoom far enough, at which point the
      min/max band has nothing left to show. It works the same on a stopped capture and on a saved
      result drawn as an overlay, not only on a running one.
    </p>

    <p>
      A <strong>Screenshot</strong> keeps the zoom: the PNG shows the window on screen, at a fixed
      size and in the light colour scheme. A report's chart does not — it is drawn with the display
      panel's ranges, and of the whole measured span rather than the zoom window, so two reports of
      one measurement compare like for like and a report taken while zoomed in is still a report of
      the measurement. (Taken during a running capture, that full-span curve is the last pass before
      the zoom rather than the newest one; stop first if the difference matters.)
    </p>

    <h3>The decay surfaces are different</h3>
    <p>
      The two decay surfaces on the impulse-response screen do not box-zoom, because neither axis is
      a window you can crop: the frequency span and the depth come from the analysis settings, and
      the dB range is a field of its own. Instead they are <strong>dragged to rotate</strong>, which
      writes the Rotation and Tilt fields in the display rail.
    </p>
    <p>
      By default those two waterfalls are drawn as a 3D surface that also zooms with the wheel.
      <strong>Configuration &rarr; General &rarr; Decay surfaces</strong> draws them flat instead,
      with the same data, palette and dB range &mdash; see the impulse-response page.
    </p>

    <h2>Cursors and readouts</h2>
    <ul>
      <li>
        <strong>Spectrum:</strong> the header shows the frequency and level under the pointer,
        snapped to the nearest local peak within a few pixels — so pointing near a harmonic reads
        the harmonic, not the skirt beside it. This is the one chart that can also be
        <em>annotated</em>: labels placed on it by clicking, which are saved with the measurement and
        drawn on screenshots and in the report. See the FFT spectrum page.
      </li>
      <li>
        <strong>Frequency response:</strong> the header lists the value of every visible trace at
        the frequency under the pointer, with a coloured dot per trace. <strong>Clicking</strong>
        pins that frequency: a dashed line marks it, a <strong>Pinned</strong> badge appears beside
        the readings, and moving the pointer no longer changes them. On the stepped-sine screen the
        FFT and oscilloscope previews in the left rail are held with it. Click a different frequency
        to move the pin, and click the pinned line again, or the badge, to release it.
      </li>
      <li>
        <strong>Nyquist / Nichols:</strong> the header shows frequency, magnitude, phase and the
        real and imaginary parts at the nearest point on the curve.
      </li>
      <li>
        <strong>Distortion sweeps:</strong> moving the cursor selects the measured point nearest to
        it. Its full set of readings appears in the table under the chart, and the FFT and
        oscilloscope previews in the left rail switch to that point's own capture.
        <strong>Clicking</strong> pins that point: a dashed amber line marks it, a
        <strong>Pinned</strong> badge appears beside the chart's title, and moving the pointer —
        including off the chart entirely, to expand one of the previews — no longer changes what is
        shown. Click a different point to move the pin, and click the pinned line again, or the
        badge, to release it. Each of those
        previews has a <strong>Fit all</strong> button that holds its axis still across the switch
        — one window covering every point of every sweep on the chart, a 20 dB grid for the
        spectrum and a round number of volts for the waveform — and both are saved with the
        measurement.
      </li>
    </ul>

    <h2>Axis ranges and Autofit</h2>
    <p>
      Each chart's display rail carries explicit <strong>Top/Bottom</strong> and
      <strong>From/To</strong> fields, and one <strong>Autofit</strong> button for the whole chart,
      in the first range section. It fits <em>every</em> axis at once — level, frequency, and the
      phase and delay axes where those are drawn — to what is currently plotted, including any
      history overlays that are checked on, so fitting with a comparison visible frames both runs.
      The frequency axis is fitted first, since the other windows are measured inside it. The FFT
      screen's level range also
      has a <strong>Units</strong> choice (dBV, dBV/√Hz, or dBV/√Hz referred to the DUT's input);
      switching it refits the range, since every level moves by the same constant.
    </p>
    <p>
      <strong>Autofit when measurement done</strong> does the same thing automatically at the end of
      each run. It starts <em>off</em>: a window you set yourself stays where you put it, which is
      what two runs framed identically needs. Tick it while exploring an unfamiliar DUT, where not
      knowing where the curve will land is the whole problem. The impedance screen's
      <strong>Autofit each measurement</strong> is the exception and starts on — an ohm axis has no
      sensible default window, so a window left over from another DUT can leave a stepped sweep
      drawing off the chart for minutes.
    </p>
    <p>
      <strong>Typing a frequency.</strong> Every box that takes a frequency, on every screen, reads a
      <strong>k</strong> as a thousand, either after the number or in place of its decimal point:
      <code>2.5k</code>, <code>2k5</code> and <code>2500</code> are all 2500 Hz, and
      <code>11k.3</code> is 11 300 Hz. Spaces and a trailing <code>Hz</code> are ignored. The box
      shows the plain number once you press Enter or leave it, and puts back what was there if it
      cannot read what you typed. The up and down arrow keys still step the value. A chart's own
      <strong>From</strong> and <strong>To</strong> take whole hertz and refuse a From at or above
      To with a red line naming the other end; <strong>Set axis</strong> writes a zoom into them
      rounded out to whole hertz, while <strong>Autofit</strong> rounds out to 5, 10, 20, 50 …
    </p>
    <p>
      Small amber <strong>▲</strong> and <strong>▼</strong> triangles in the corners of a plot mean a
      visible trace has values above or below the window on screen. They are the cue that a number
      you are looking for is off the chart rather than missing.
    </p>

    <h2>Colours and line styles</h2>
    <ul>
      <li>The <strong>left</strong> channel is blue, the <strong>right</strong> channel is red.</li>
      <li>
        On the spectrum chart, a history overlay gets one colour for the whole run — its left
        channel solid, its right channel dashed.
      </li>
      <li>
        On the sweep, response, impedance and impulse charts, each overlaid run gets its own dash
        pattern, shown in the legend under the chart and beside its name in the History checklist, so
        a legend entry can always be traced back to a run.
      </li>
      <li>
        The <strong>solid</strong> line is the curve you are meant to read, which is normally the
        live measurement. Open a stored result from History with nothing measured — or put one in a
        report without the current measurement — and the first checked run is drawn solid instead, at
        full width, with any further ones dashed behind it. A chart showing a single curve has
        nothing to tell that curve apart from, and a lone dashed line is only harder to read.
      </li>
      <li>
        <strong>Thick lines</strong> and <strong>Show data points</strong> are per-chart style
        toggles. Data points are worth turning on for stepped measurements, where they show where
        readings were actually taken rather than interpolated. Neither appears on the frequency
        response's <strong>Poles/zeros</strong> projection, which draws marks and no curve.
      </li>
    </ul>

    <h2>Min/max, not averages</h2>
    <p>
      A spectrum has far more frequency bins than the screen has pixels, so several bins share each
      column. The app sends the <em>highest and lowest</em> bin in each column, never their mean: a
      mean flattens the noise floor and can erase a narrow harmonic entirely. The line you see is
      the maximum; the <strong>Min/max</strong> checkbox draws the band down to the minimum
      alongside it. With that band off, the noise floor reads a few dB higher than it really is —
      the honest picture is the band, not the line. On the FFT screen the pair has a checkbox of its
      own, <strong>FFT data</strong>: unchecking it clears the line and the band together — they are
      the maximum and the minimum of the same columns — and leaves the peak-hold curve, if that is
      on, by itself.
    </p>

    <h3>Why the band widens towards the top of the spectrum</h3>
    <p>
      On an FFT plot the pale band hugging the noise floor is thin at the left and opens out into a
      broad haze at the right, which looks like the DUT getting noisier with frequency. It is not.
      It is an artefact of the frequency axis, and nothing about the noise has changed.
    </p>
    <p>
      The columns are spaced <em>logarithmically</em>, to match the axis. The FFT's bins are spaced
      <em>linearly</em>. So each column covers a fixed <em>percentage</em> of its own frequency, and
      that is a wildly different number of bins at the two ends. With the usual 1600 columns from
      10 Hz to 96 kHz, a column spans about 0.58 % of its centre frequency — and at a 131072-point
      FFT at 192 kHz, where a bin is 1.47 Hz:
    </p>
    <SettingsTable
      :rows="[
        ['At 100 Hz', 'under one bin per column — min equals max, so no band at all'],
        ['At 1 kHz', 'about 4 bins, band about 7 dB tall'],
        ['At 10 kHz', 'about 39 bins, band about 22 dB tall'],
        ['At 20 kHz', 'about 79 bins, band about 25 dB tall'],
        ['At 50 kHz', 'about 196 bins, band about 30 dB tall'],
      ]"
    />
    <p>
      Noise is random bin to bin, so the more bins a column holds, the further apart its loudest and
      quietest are bound to fall — the band's height is that spread, and nothing else. At the left of
      the plot one column is one bin, min equals max, and the band collapses to the line.
    </p>
    <p>
      The same arithmetic tilts the <em>line</em>, because the line is each column's maximum and the
      largest of many random draws is bigger than the largest of a few. A flat noise floor therefore
      reads as gently rising towards the right even though it is flat. Two ways not to be fooled:
      read the floor from the body of the band rather than its upper edge, or read it from the
      <strong>Noise dBV/√Hz</strong> tile, which integrates bins instead of picking extremes and so
      gives the same answer wherever in the band you ask.
    </p>
    <p>
      Widening the span or shortening the FFT puts fewer bins in each column and narrows the band;
      zooming in does the same, because the columns are then spread over a smaller range. None of
      that changes the measurement — only how many bins are being summarised per pixel.
    </p>

    <h2>Annotations</h2>
    <p>
      A note drawn on a chart itself, for the thing you want a reader — or yourself next month — to
      look at. Every chart in the app takes them: the spectrum, the spectrogram, the oscilloscope,
      the Bode plots, the distortion sweeps, the impedance curve and its locus, the impulse response
      and its harmonics, and the Nyquist, Nichols, pole–zero and |H(s)| heat-map planes.
    </p>
    <p>
      Pick a style in the <strong>Annotations</strong> panel and press <strong>Add</strong>: the
      chart arms, and the next click on it places the note. Type it and press Enter; Escape leaves a
      marker you have typed nothing into out altogether. <strong>Point</strong> marks one place — a
      dot, a short line, and the note in a box you can drag clear of the curve.
      <strong>Box</strong> marks a region: arm it and <em>drag a rectangle</em> rather than clicking.
      A drag smaller than about a dozen pixels in either direction places nothing and leaves the
      chart armed, so a slip of the hand costs nothing. A drawn box is resized by its edges and
      corners and moved by the small grip inside its top-left; the grips are small on purpose,
      because dragging inside a region still zooms the chart, which is usually the next thing you
      want after marking something.
    </p>
    <p>
      <strong>Notes belong to the chart they were drawn on.</strong> A measurement with several
      charts — a frequency response has a Bode plot and four plane views, the impulse screen has
      five — keeps a separate set for each, numbered from 1 on each, and the panel shows the one you
      are looking at and says how many are on the others. Switching the projection switches the
      list with it.
    </p>
    <p>
      They also remember what their numbers <em>mean</em>. A note on a distortion sweep's output-watts
      axis is stored in watts, so switching that axis to volts takes it off the picture rather than
      redrawing it at the same number in another unit — switch back and it returns, untouched. The
      same happens between a frequency response's level and gain views, and between the impulse
      response's volts and dB views. Nothing is ever moved or deleted by a display change; it is only
      not drawn where it would not mean anything. The panel's number boxes name the unit each note
      was stored in.
    </p>
    <p>
      The panel lists them in the order they read across the chart, numbered and coloured the way the
      labels are, and each row can be retyped or deleted. <strong>Remove all</strong> clears that
      chart. One measurement carries up to 24 notes across all of its charts.
    </p>
    <p>
      <strong>Every saved result keeps its own set.</strong> Saving a result copies the notes that
      were on the charts into it, frozen: change the measurement's notes next week and that result
      still prints what it was saved with. A result saved before this was true has none of its own,
      and shows none.
    </p>
    <p>
      So there is usually more than one set to look at, and a chart can only carry one legibly.
      The small note icon decides which — one in each <strong>Annotations</strong> panel's header for
      the measurement's own, and one on every <strong>History</strong> row for that result's. They
      are one group: lighting any of them darkens the rest, and clicking the lit one puts the charts
      back to no notes at all. The panel then lists whichever set is lit, and says so above the
      controls when it is a result's.
    </p>
    <p>
      A history row's icon works whether or not the row is ticked for plotting — a note is stored at
      a frequency and a level, so it draws perfectly well without its curve — and a row with nothing
      to show has a faint icon rather than none, because selecting it is how you add the first note
      to a stored result. Anything you change while a result's set is lit is saved to that result
      straight away; there is no Save to press. Pressing <strong>Add</strong> while nothing is lit
      turns the measurement's own back on first, so a note can never be placed onto a list the chart
      is not drawing.
    </p>
    <p>
      The measurement's own notes are saved with the measurement, so they survive a restart. A saved
      result's can also be corrected from <strong>Edit</strong> on its history row, which lists the
      whole set grouped by the chart each note was drawn on — useful when the result is not the one
      on screen. Notes are drawn on screenshots and on the report's charts, and the report's
      <strong>Annotations</strong> element prints a numbered table per chart, whose numbers are the
      labels on the picture.
    </p>
    <p>
      Two charts are exceptions worth knowing. The <strong>spectrogram</strong> offers only a rule
      down the plot at one frequency, because its other axis is how long ago a row was measured and
      that keeps moving. The <strong>decay surfaces</strong> take no notes at all, and the |H(s)|
      <strong>relief</strong> and <strong>slice</strong> views do not draw them either: a point on a
      three-dimensional picture has a height as well as a position, which two numbers cannot name.
    </p>

    <h2>Comparing runs</h2>
    <p>
      The <strong>History</strong> checklist in the display rail (right of the chart, or under it on
      a narrow window) lists everything saved under the
      current measurement. Ticking a result draws it on the same chart as the live one, in the same
      units and the same window. Up to a fixed number of results can be plotted at once; the counter
      in the checklist header says how many of that budget are in use.
    </p>
  </div>
</template>
