<script setup lang="ts">
import ManualShot from '../components/ManualShot.vue'
import SettingsTable from '../components/SettingsTable.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()

// The index at the end of the page: every chart or view the app draws, and the page that teaches how
// to read it. The Eye view of the oscilloscope is not offered, so it is not listed.
interface ChartRow {
  chart: string
  where: string
  page: string
  label: string
}

const chartTypes: ChartRow[] = [
  { chart: 'Spectrum: the max line, the Min/max band, Mean and Peak-hold', where: 'FFT analysis', page: 'fft-spectrum', label: 'FFT analysis' },
  { chart: 'Harmonic markers and the weighting curve', where: 'FFT analysis', page: 'fft-spectrum', label: 'FFT analysis' },
  { chart: 'Spectrogram', where: 'FFT analysis, drawer tab', page: 'fft-spectrum', label: 'FFT analysis' },
  { chart: 'Oscilloscope tab and the THD residual', where: 'FFT analysis, drawer tab', page: 'fft-spectrum', label: 'FFT analysis' },
  { chart: 'Readout tiles with a sparkline', where: 'Readouts tab of most screens', page: 'user-interface', label: 'The screen: header, panels, drawer and status bar' },
  { chart: 'Distortion sweep chart (THD, D2 to D6+, Noise, THD+N, SNR, SINAD)', where: 'THD vs frequency', page: 'thd-vs-frequency', label: 'THD vs frequency' },
  { chart: 'Point previews of a sweep (spectrum and waveform)', where: 'Live sweep tab', page: 'thd-vs-frequency', label: 'THD vs frequency' },
  { chart: 'Distortion against level', where: 'THD vs amplitude', page: 'thd-vs-amplitude', label: 'THD vs amplitude' },
  { chart: 'Intermodulation against level', where: 'IMD vs amplitude', page: 'imd-vs-amplitude', label: 'IMD vs amplitude' },
  { chart: 'Bode plot: level or gain, phase, delay, coherence, bandwidth markers, target curve', where: 'Frequency response', page: 'frequency-response', label: 'Frequency response' },
  { chart: 'Bode plot from stepped sine, with data points', where: 'Stepped sine response', page: 'stepped-response', label: 'Stepped sine response' },
  { chart: 'Nyquist', where: 'Frequency response, projection switch', page: 'view-nyquist', label: 'The Nyquist view' },
  { chart: 'Nichols', where: 'Frequency response, projection switch', page: 'view-nichols', label: 'The Nichols view' },
  { chart: 'Poles and zeros', where: 'Frequency response, projection switch', page: 'view-pole-zero', label: 'The pole–zero map' },
  { chart: '|H(s)| surface: Map, Relief, Slice', where: 'Frequency response, projection switch', page: 'view-s-plane', label: 'The |H(s)| surface' },
  { chart: 'Crosstalk, L→R and R→L', where: 'Crosstalk', page: 'crosstalk', label: 'Crosstalk' },
  { chart: 'Output impedance, damping factor and phase', where: 'Output impedance', page: 'output-impedance', label: 'Output impedance and damping factor' },
  { chart: '|Z| and phase, short calibration', where: 'Impedance', page: 'impedance', label: 'Impedance' },
  { chart: 'Complex plane (R against X)', where: 'Impedance', page: 'impedance', label: 'Impedance' },
  { chart: 'Impulse response, in volts or normalised dB', where: 'Impulse response', page: 'impulse-response', label: 'Impulse response' },
  { chart: 'Gated response, Harmonics, Step response, Energy decay (RT60)', where: 'Impulse response', page: 'impulse-response', label: 'Impulse response' },
  { chart: 'Cumulative spectral decay and Burst decay (3D, flat, waterfall, sonogram)', where: 'Impulse response', page: 'impulse-response', label: 'Impulse response' },
  { chart: 'Y-T waveform, X-Y figure, math channels', where: 'Oscilloscope', page: 'oscilloscope', label: 'Oscilloscope' },
  { chart: 'Reading over time: Trend and Distribution', where: 'Oscilloscope, drawer tab', page: 'oscilloscope', label: 'Oscilloscope' },
  { chart: 'Speed deviation and flutter spectrum', where: 'Wow & flutter', page: 'wow-flutter', label: 'Wow & flutter' },
  { chart: 'Tracking error against attenuation', where: 'Potentiometer tracking', page: 'pot-tracking', label: 'Potentiometer tracking' },
  { chart: 'Figure against time', where: 'Monitor', page: 'monitor', label: 'Monitor (warm-up and drift)' },
  { chart: 'Noise density, with gain and analyzer floor', where: 'Input-referred noise', page: 'input-noise', label: 'Input-referred noise' },
  { chart: 'CMRR against frequency, and the two gains', where: 'CMRR', page: 'cmrr', label: 'Common-mode rejection (CMRR)' },
  { chart: 'Drift in ppm against time', where: 'Clock drift dialog', page: 'clock-drift', label: 'Clock drift' },
  { chart: 'Filter response card: Magnitude, Phase, Group delay', where: 'Filter designer', page: 'filter-chain', label: 'Filter patches' },
]
</script>

<template>
  <div>
    <h1>Reading the charts</h1>

    <p>
      This page explains what every chart in the app has in common. You learn how to zoom, read a value,
      fit the axes, add a note and compare runs. The page for each measurement explains how to read its own
      chart. The table at the end of this page points to each one.
    </p>
    <p>
      Every measurement screen has the same shape. A narrow rail of icons sits on the left. The chart is
      beside it. A results drawer sits under the chart. The rail's <strong>Setup</strong> buttons decide what
      the app <em>measures</em>. Its <strong>View</strong> buttons decide only what the app <em>draws</em>.
      Changing a View setting is free. It never re-runs a measurement and never changes stored data.
    </p>
    <p>
      A rail button opens its panel over the chart. You can also pin the panel beside the chart. The
      <button type="button" class="manual-link" @click="showPage('user-interface')">screen guide</button>
      shows how. The
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>
      page describes every control of the busiest screen.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Trace</td><td>One curve on a chart.</td></tr>
        <tr><td>Overlay</td><td>A stored result drawn on the same chart as the live one, so you can compare them.</td></tr>
        <tr><td>Window</td><td>The part of an axis you can see, such as 20 Hz to 20 kHz.</td></tr>
        <tr><td>Zoom</td><td>Narrowing the window to look closer.</td></tr>
        <tr><td>Pin</td><td>Freezing a reading at one point, so it stays when the pointer moves.</td></tr>
        <tr>
          <td>Bin</td>
          <td>One narrow slot of an FFT spectrum. A spectrum has far more bins than the screen has pixels.</td>
        </tr>
        <tr>
          <td>Annotation</td>
          <td>A note you draw on a chart. It is saved with the measurement.</td>
        </tr>
        <tr>
          <td>DUT</td>
          <td>Device under test. It is the gear you are measuring.</td>
        </tr>
      </tbody>
    </table>

    <h2>The chart card</h2>
    <ManualShot
      shot="ui-chart-card"
      :width="1240"
      :height="112"
      alt="The three rows above a spectrum: a status strip with Stopped and a progress bar, a toolbar of readout chips with Autofit, Set axis, Reset zoom and View, and a legend row with the L and R channel buttons and a pill for each trace."
      caption="The three rows above the plot."
    />
    <p>Three rows sit above every chart.</p>
    <ul>
      <li><strong>The status strip</strong> shows the state of the run, a progress bar and the run settings.</li>
      <li>
        <strong>The toolbar</strong> has the readout chips, <strong>Autofit</strong>, <strong>Set axis</strong>,
        the zoom buttons and <strong>View</strong>.
      </li>
      <li><strong>The legend row</strong> has the channel buttons and a pill for each trace. It adds a pill for each stored result you tick.</li>
    </ul>
    <p>
      The <strong>View</strong> menu holds switches for how the chart is drawn, such as
      <strong>Thick lines</strong> and <strong>Show data points</strong>. On some screens it also decides which
      extra tabs the drawer has. The legend row, Set axis and View are shortcuts. They change the same
      settings as the View panels on the rail. The
      <button type="button" class="manual-link" @click="showPage('user-interface')">screen guide</button>
      describes the card and has a picture of the View menu.
    </p>
    <p>
      The other screens add or drop a few chips and switches. The idea is the same on every screen.
    </p>

    <h2>Height and expanding</h2>
    <p>
      A chart takes the height of the window. It leaves room for the header, the status bar and the closed
      results strip under it. Scrolled to the top, the whole chart is in view. You can make the window shorter than the
      chart is willing to go. The chart then scrolls instead of squashing.
    </p>
    <ul>
      <li><strong>Drag the small grip at the bottom of the chart</strong> to change its height. Double-click the grip to fit the chart again.</li>
      <li>
        <strong>Press the expand button</strong> in the chart's top-right corner. It shows four arrows to the
        corners. The chart then fills the whole window, with everything else out of the way.
      </li>
      <li>
        <strong>Press the same button again</strong>, which now shows four arrows to the centre, or press
        <strong>Esc</strong>. The chart goes back.
      </li>
    </ul>
    <p>The expanded chart is the same chart. It is still live and still zooms. Nothing is measured again.</p>

    <h2>Zooming</h2>
    <ManualShot
      shot="ui-zoomed"
      :width="1244"
      :height="640"
      alt="A spectrum zoomed to 800 Hz to 5 kHz showing the fundamental and its harmonics as separate lines, with Reset zoom and Back buttons in the toolbar."
      caption="After dragging a box around 500 Hz to 5 kHz. The toolbar gains Back and Reset zoom."
    />
    <p>
      <strong>Drag a box across the plot to zoom into it.</strong> This zooms both axes, on every chart that
      zooms. The shape of the drag decides what zooms:
    </p>
    <ul>
      <li>A drag that stays within about a dozen pixels of vertical zooms the frequency axis only. The level axis keeps its whole window.</li>
      <li>A drag that stays within about a dozen pixels of horizontal zooms the level axis only.</li>
      <li>Any wider drag is a box. It zooms both axes.</li>
    </ul>
    <p>
      <strong>Double-click the plot to zoom back out.</strong> While a chart is zoomed, three buttons appear
      in the toolbar. They are the only visible sign that the axes no longer show the window you set in the
      View panel. If a curve looks cropped, look there first.
    </p>
    <table class="manual-wrap">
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
            <p>Goes out one step, to the window before the last drag.</p>
            <p>Zoom in three times and three presses retrace them.</p>
            <p>The last press lands on the View panel's own window.</p>
            <p>It only appears when there is a step to go back to.</p>
          </td>
        </tr>
        <tr>
          <td>Set axis</td>
          <td>
            <p>Makes the zoom the window. It writes what is on screen into the View panel's own boxes.</p>
            <p>The window then survives the next pass, is saved with the measurement and is what a report draws.</p>
            <p>The popover opens on the window on screen. Edit the boxes and press <strong>Apply</strong>.</p>
            <p>The frequency boxes take whole hertz. A zoom is rounded outward to whole hertz.</p>
          </td>
        </tr>
        <tr>
          <td>Reset zoom</td>
          <td>Goes back to the View panel's window in one press and forgets the steps. A double-click does the same.</td>
        </tr>
      </tbody>
    </table>
    <ManualShot
      shot="ui-set-axis"
      :width="1030"
      :height="430"
      alt="The Set axis popover under the toolbar, with Units, Top and Bottom for the level axis, From and To for frequency, three shortcut chips and an Apply button."
      caption="Set axis. You can type 2k5 for 2500 Hz."
    />
    <p>
      Zooming the spectrum chart does more than scale the picture. The server sends that frequency window
      again at full resolution. A zoomed spectrum therefore resolves more than the overview did. If you zoom
      far enough, you see one FFT bin per column. At that point the min/max band has nothing left to show.
      It works the same on a stopped capture and on a saved result drawn as an overlay.
    </p>
    <p>
      The complex-plane chart of the impedance screen zooms too. Its <strong>Set axis</strong> takes R and X.
      The chart keeps equal scales on both axes, so a resonance circle never stretches into an ellipse.
    </p>

    <p>
      A <strong>Screenshot</strong> keeps the zoom. The PNG shows the window on screen, at a fixed size and
      in the light colour scheme. A report's chart does not keep it. A report draws the View panel's ranges
      and the whole measured span. Two reports of one measurement therefore compare like for like. A report
      taken while zoomed in is still a report of the whole measurement.
    </p>
    <p>
      Taken during a running capture, the full-span curve is the last pass before the zoom, not the newest
      one. Stop first if the difference matters.
    </p>

    <h3>The decay surfaces are different</h3>
    <p>
      The two decay surfaces of the impulse-response screen do not box-zoom. Neither axis is a window you can
      crop. The analysis settings set the frequency span and the depth. The dB range is a field of its own.
    </p>
    <p>
      Instead, <strong>drag to rotate the surface</strong>. This changes the Rotation and Tilt settings. By
      default these two waterfalls are a 3D surface that also zooms with the wheel.
      <strong>Configuration &rarr; General &rarr; Decay surfaces</strong> draws them flat instead. The data,
      palette and dB range stay the same. See the
      <button type="button" class="manual-link" @click="showPage('impulse-response')">impulse response</button>
      page.
    </p>

    <h2>Cursors and readouts</h2>
    <p>
      What the pointer shows depends on the chart. The list below covers every screen. Where a chart offers
      <strong>Pin</strong>, a click freezes the reading at that point. A second click on the pinned line, or
      on the pin button, lets it go.
    </p>
    <ul>
      <li>
        <strong>Spectrum:</strong> the toolbar shows the frequency and level under the pointer. The reading
        snaps to the nearest local peak within a few pixels. Pointing near a harmonic reads the harmonic, not
        the skirt beside it.
      </li>
      <li>
        <strong>Frequency response and crosstalk:</strong> the readout lists the value of every visible trace
        at the frequency under the pointer. Each trace has a coloured dot. <strong>Click</strong> to pin that
        frequency. A dashed line marks it. A <strong>Pinned</strong> note appears and moving the pointer no
        longer changes the readings. On the stepped-sine screen, the previews in the
        <strong>Live sweep</strong> tab are held with the pin. Click a different frequency to move the pin.
        The <strong>@ cursor</strong> tiles of the Readouts tab follow the pointer, or the pin.
      </li>
      <li>
        <strong>Nyquist, Nichols and Poles and zeros:</strong> hover any trace for its values at a frequency.
        Click to pin. On the pole–zero map, hover a root for its frequency, Q and ζ.
      </li>
      <li>
        <strong>Impedance, |Z| and phase:</strong> the legend row doubles as the readout. It shows each
        curve's value at the frequency under the pointer. The <strong>@ cursor</strong> tiles of the Readouts
        tab follow that frequency.
      </li>
      <li>
        <strong>Impedance, complex plane:</strong> hover near the curve. The toolbar shows the frequency, R,
        X and |Z| of the nearest point. It also says <em>inductive</em>, <em>capacitive</em> or
        <em>resistive</em>. With several loci on screen, it also names the one you point at. The pointer must
        be within about 30 pixels of a point.
      </li>
      <li>
        <strong>Output impedance:</strong> the legend row shows each curve's value at the pointer, as on the
        impedance screen.
      </li>
      <li>
        <strong>Distortion sweeps:</strong> moving the pointer selects the measured point nearest to it. Its
        full set of readings appears in the table under the chart. The spectrum and waveform previews in the
        <strong>Live sweep</strong> tab switch to that point's own capture. <strong>Click</strong> to pin the
        point. A dashed line marks it and a <strong>Pinned</strong> badge appears beside the chart's title.
        The pin holds even when the pointer leaves the chart, for example to expand a preview. Click another
        point to move the pin. Each preview has a <strong>Fit all</strong> button. It holds the preview's axis
        still across the switch. One window then covers every point of every sweep on the chart. The spectrum
        gets a 20 dB grid and the waveform gets a round number of volts. The measurement saves both.
      </li>
      <li>
        <strong>Potentiometer tracking:</strong> hovering reads one column of attenuation. <strong>Click</strong>
        to pin it. The Readouts tab shows the readings for the hovered or pinned column.
      </li>
      <li>
        <strong>Impulse response:</strong> the gated response lists its traces' values at the pointer's
        frequency. The impulse, harmonics, step-response and energy-decay charts show no values under the
        pointer. Read their numbers from the drawer's Measurement tab.
      </li>
      <li>
        <strong>Decay surfaces:</strong> rest the pointer on the surface. A readout gives the frequency, the
        time and the level at that point. The time is in milliseconds or in periods, depending on the view.
        The readout stays away while you drag to rotate.
      </li>
      <li>
        <strong>Oscilloscope:</strong> the toolbar has <strong>Time cursors</strong> and
        <strong>Level cursors</strong>. Each places a pair of lines that read the difference between them.
        On the X-Y figure, the card shows the left and right voltage under the pointer.
      </li>
      <li>
        <strong>CMRR, Monitor, Input-referred noise, Wow &amp; flutter and the spectrogram:</strong> these
        charts show no values under the pointer. Read their figures from the drawer tabs of the same screen,
        and use the chart for the shape.
      </li>
    </ul>

    <h2>Axis ranges and Autofit</h2>
    <p>
      Each chart's View panels carry explicit <strong>Top/Bottom</strong> and <strong>From/To</strong> fields.
      Each chart has one <strong>Autofit</strong> button, on the toolbar. It fits <em>every</em> axis at once.
      That covers level, frequency, and the phase and delay axes where the chart draws them. It fits them to
      what is plotted now, including any checked history overlays. Fitting with a comparison on screen frames
      both runs. The frequency axis is fitted first, because the other windows are measured inside it.
    </p>
    <p>
      The FFT screen's level axis also has a <strong>Units</strong> choice. It offers dBV, dBV/√Hz, and
      dBV/√Hz referred to the DUT's input. Switching it refits the range, because every level moves by the
      same constant.
    </p>
    <p>
      <strong>Autofit when measurement done</strong> does the same thing at the end of each run. It is in the
      <strong>View</strong> menu. It starts <em>off</em>. A window you set yourself stays where you put it.
      That is what two runs framed identically need. Turn it on while you explore an unfamiliar DUT, when you
      do not know where the curve will land.
    </p>
    <p>
      The impedance screen's <strong>Autofit each measurement</strong> is the exception and starts on. An
      ohm axis has no sensible default window. A window left over from another DUT can leave a stepped
      sweep drawing off the chart for minutes.
    </p>
    <p>
      <strong>Typing a frequency.</strong> Every box that takes a frequency, on every screen, reads a
      <strong>k</strong> as a thousand. The k can follow the number or replace its decimal point.
      <code>2.5k</code>, <code>2k5</code> and <code>2500</code> are all 2500 Hz. <code>11k.3</code> is 11 300 Hz.
      The box ignores spaces and a trailing <code>Hz</code>. It shows the plain number after you press Enter
      or leave the box. It puts back the old value if it cannot read what you typed. The up and down arrow keys
      still step the value.
    </p>
    <p>
      A chart's <strong>From</strong> and <strong>To</strong> boxes take whole hertz. They refuse a From at or
      above To, with a red line that names the other end. <strong>Set axis</strong> writes a zoom into them,
      rounded out to whole hertz. <strong>Autofit</strong> rounds out to 5, 10, 20, 50 and so on.
    </p>
    <p>
      Small amber <strong>▲</strong> and <strong>▼</strong> triangles in a plot's corners mean a trace
      has values above or below your window. They tell you that a number you look for is off the
      chart, not missing.
    </p>

    <h2>Colours and line styles</h2>
    <ul>
      <li>
        <strong>Left is blue and right is orange</strong> on most charts. That covers the oscilloscope, the
        frequency-response traces, CMRR, Monitor and Input-referred noise. Crosstalk colours its curves by the
        channel that plays: L→R is blue and R→L is orange.
      </li>
      <li>
        <strong>The FFT spectrum is the exception.</strong> The live trace has one colour for both channels.
        The left is solid and the right is dashed. A history overlay has one colour for the whole run, with
        its left solid and its right dashed.
      </li>
      <li>
        <strong>The distortion sweep colours by quantity.</strong> THD, D2, D3 and the others each have their
        own hue. Left and right differ in lightness, width and dash.
      </li>
      <li>
        On the sweep, response, impedance and impulse charts, each overlaid run gets its own dash pattern. The
        legend row shows it and so does the History tab beside the run's name. You can always trace a legend
        entry back to a run.
      </li>
      <li>
        The <strong>solid</strong> line is the curve you are meant to read. That is normally the live
        measurement. Open a stored result from History with nothing measured, or put one in a report without
        the current measurement. The first checked run is then drawn solid at full width. Any further runs are
        dashed behind it. A chart with one curve has nothing to tell it apart from. A lone dashed line is only harder to read.
      </li>
      <li>
        <strong>Thick lines</strong> and <strong>Show data points</strong> are style switches in the
        <strong>View</strong> menu. Data points are worth turning on for stepped measurements. They show where
        readings were taken, not where the line is interpolated. Neither switch appears on the frequency
        response's <strong>Poles/zeros</strong> projection, which draws marks and no curve.
      </li>
    </ul>

    <h2>Min/max, not averages</h2>
    <p>
      A spectrum has far more frequency bins than the screen has pixels. Several bins therefore share each
      column. The app sends the <em>highest and lowest</em> bin in each column and never their mean. A mean
      flattens the noise floor and can erase a narrow harmonic entirely. The line you see is the maximum.
      The <strong>Min/max</strong> switch draws the band down to the minimum alongside it. With that band
      off, the noise floor reads a few dB higher than it really is. The honest picture is the band, not the
      line.
    </p>
    <p>
      On the FFT screen the pair has its own switch, <strong>FFT data</strong>. Unchecking it clears the line
      and the band together. They are the maximum and the minimum of the same columns. It leaves the
      peak-hold curve alone, if that is on.
    </p>

    <h3>Why the band widens towards the top of the spectrum</h3>
    <p>
      On an FFT plot the pale band by the noise floor is thin at the left. It opens into a broad haze at the
      right. This looks like the DUT getting noisier with frequency. It is not. It is an artefact of the
      frequency axis. Nothing about the noise has changed.
    </p>
    <p>
      The columns are spaced <em>logarithmically</em>, to match the axis. The FFT's bins are spaced
      <em>linearly</em>. Each column therefore covers a fixed <em>percentage</em> of its own frequency. That
      is a very different number of bins at the two ends. Take the usual 1600 columns from 10 Hz to 96 kHz.
      A column then spans about 0.58 % of its centre frequency. Take a 131072-point FFT at 192 kHz, where a
      bin is 1.47 Hz. The columns then hold these numbers of bins:
    </p>
    <SettingsTable
      :rows="[
        ['At 100 Hz', 'under one bin per column: min equals max, so there is no band at all'],
        ['At 1 kHz', 'about 4 bins, band about 7 dB tall'],
        ['At 10 kHz', 'about 39 bins, band about 22 dB tall'],
        ['At 20 kHz', 'about 79 bins, band about 25 dB tall'],
        ['At 50 kHz', 'about 196 bins, band about 30 dB tall'],
      ]"
    />
    <p>
      Noise is random from bin to bin. The more bins a column holds, the further apart its loudest and
      quietest bins fall. The band's height is that spread and nothing else. At the left of the plot one
      column is one bin. Min equals max, so the band collapses to the line.
    </p>
    <p>
      The same arithmetic tilts the <em>line</em>. The line is each column's maximum. The largest of many
      random draws is bigger than the largest of a few. A flat noise floor therefore reads as gently rising
      towards the right, even though it is flat. There are two ways not to be fooled:
    </p>
    <ul>
      <li>Read the floor from the body of the band, not from its upper edge.</li>
      <li>
        Read it from the <strong>Noise dBV/√Hz</strong> tile. That tile integrates bins instead of picking
        extremes. It gives the same answer wherever in the band you ask.
      </li>
    </ul>
    <p>
      Widening the span or shortening the FFT puts fewer bins in each column and narrows the band. Zooming in
      does the same, because the columns then spread over a smaller range. None of that changes the
      measurement. It only changes how many bins one pixel summarises.
    </p>

    <h2>Annotations</h2>
    <p>
      An annotation is a note drawn on a chart. Use it to mark what you want a reader, or yourself next
      month, to look at. Most charts take them. A measurement keeps up to 24 notes across all of its charts.
    </p>

    <h3>Which charts take notes</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Screen</th><th>Charts that take notes</th></tr>
      </thead>
      <tbody>
        <tr><td>FFT analysis</td><td>Spectrum, spectrogram (a Rule only), oscilloscope tab</td></tr>
        <tr><td>THD vs frequency, THD vs amplitude, IMD vs amplitude</td><td>The distortion sweep chart</td></tr>
        <tr><td>Frequency response, stepped sine</td><td>Bode, Nyquist, Nichols, Poles and zeros, and the |H(s)| Map</td></tr>
        <tr><td>Impulse response</td><td>Impulse, Gated response, Harmonics, Step response, Energy decay</td></tr>
        <tr><td>Impedance</td><td>The |Z| and phase chart, and the complex plane</td></tr>
        <tr><td>Output impedance, Crosstalk</td><td>The one chart</td></tr>
        <tr><td>Oscilloscope</td><td>The Y-T chart</td></tr>
        <tr><td>Wow &amp; flutter</td><td>Speed deviation and Flutter spectrum</td></tr>
        <tr><td>Pot tracking, Monitor, Input-referred noise, CMRR</td><td>The one chart</td></tr>
      </tbody>
    </table>
    <p>
      Some charts take no notes at all. These are the two <strong>decay surfaces</strong> and the X-Y figure.
      The |H(s)| <strong>Relief</strong> and <strong>Slice</strong> views take none either. Nor do the oscilloscope's
      Trend and Distribution charts. They also include the small previews of a sweep, the filter response
      card and the clock-drift plot. A point on a three-dimensional picture has a height as well as a
      position, and two numbers cannot name that.
    </p>
    <p>
      The <strong>spectrogram</strong> offers only a <strong>Rule</strong>. Its other axis is how long ago a
      row was measured, and that keeps moving. A rule is a dashed line down the plot at one frequency.
    </p>

    <h3>Adding a note</h3>
    <ol>
      <li>Open the <strong>Annotations</strong> tab of the results drawer.</li>
      <li>Pick a style: <strong>Point</strong>, <strong>Box</strong> or <strong>Rule</strong>. The picker only offers the styles the charts on this screen take.</li>
      <li>Press <strong>+ Add on chart</strong>. The button becomes <strong>Cancel</strong> and the charts arm.</li>
      <li>Click the chart to place the note. For a <strong>Box</strong>, drag a rectangle instead.</li>
      <li>Type the note and press Enter.</li>
    </ol>
    <p>
      Press Escape to cancel. A marker you have typed nothing into is removed. The tab also has a
      <strong>Show</strong> switch and a <strong>Remove all</strong> button. <strong>Remove all</strong>
      clears the charts listed in the table.
    </p>
    <ul>
      <li>
        <strong>Point</strong> marks one place. It draws a dot, a short line, and the note in a box. You can
        drag the box clear of the curve.
      </li>
      <li>
        <strong>Box</strong> marks a region. Drag a rectangle. A drag smaller than about a dozen pixels in
        either direction places nothing. The chart stays armed, so a slip of the hand costs nothing.
        Resize a drawn box by its edges and corners. Move it by the small grip inside its top-left corner.
        The grips are small on purpose. Dragging inside a region still zooms the chart, which is usually
        the next thing you want after marking something.
      </li>
      <li><strong>Rule</strong> draws a dashed line down the plot at one value, with the note at the top.</li>
    </ul>
    <p>
      The tab lists the notes in a table. A heading row names each chart once the screen has more than one.
      The table orders the notes as they read across the chart. It numbers them and colours them as the
      labels are. Hover a row to highlight its label. Retype or delete a row there. Drag a label or a box
      edge on the chart and the row follows.
    </p>

    <h3>Notes belong to the chart they were drawn on</h3>
    <p>
      A measurement can have several charts. A frequency response has a Bode plot and four plane views. The
      impulse screen has five charts. Each chart keeps its own set of notes, numbered from 1 on each.
    </p>
    <p>
      A note also remembers what its numbers <em>mean</em>. A note on a distortion sweep's output-watts axis
      is stored in watts. Switch that axis to volts and the note leaves the picture. The app does not redraw
      it at the same number in another unit. Switch back and it returns, untouched. The same happens
      between a frequency response's level and gain views. It also happens between the impulse response's
      volts and dB views. The app never moves or deletes a note because of a display change. It only does
      not draw a note where it would mean nothing. The number boxes in the tab name the unit each note was
      stored in.
    </p>

    <h3>Notes on saved results</h3>
    <p>
      <strong>Every saved result keeps its own set.</strong> Saving a result copies the notes that were on
      the charts into it, frozen. Change the measurement's notes next week and that result still prints what
      it was saved with. A result saved before this existed has none of its own and shows none.
    </p>
    <p>
      A chart can only carry one set legibly. Two things decide which set the charts show:
    </p>
    <ul>
      <li>The <strong>Show</strong> switch in the Annotations tab turns the measurement's own notes on or off.</li>
      <li>The small note icon on every <strong>History</strong> row shows that result's notes.</li>
    </ul>
    <p>
      These are one group. Lighting one darkens the rest. Clicking the lit one puts the charts back to no
      notes at all. The Annotations tab then lists the lit set, and says so above the controls when it is a
      result's.
    </p>
    <ul>
      <li>
        A History row's icon works whether or not the row is ticked for plotting. A note is stored at a
        position, so it draws without its curve.
      </li>
      <li>
        A row with nothing to show has a faint icon, not none. Selecting it is how you add the first note to
        a stored result.
      </li>
      <li>
        Anything you change while a result's set is lit is saved to that result at once. There is no Save to
        press.
      </li>
      <li>
        Pressing <strong>+ Add on chart</strong> while nothing is lit turns the measurement's own notes back
        on first. A note can never land on a list the chart is not drawing.
      </li>
    </ul>
    <p>
      The measurement's own notes are saved with the measurement, so they survive a restart. To correct a
      saved result's notes, open the <strong>⋯</strong> menu on its History row and choose
      <strong>Edit…</strong>. The dialog lists the whole set, grouped by the chart each note was drawn on.
      That helps when the result is not the one on screen.
    </p>
    <p>
      Notes are drawn on screenshots and on the report's charts. The report's <strong>Annotations</strong>
      element prints a numbered table per chart. Its numbers are the labels on the picture.
    </p>

    <h2>Comparing runs</h2>
    <p>
      The <strong>History</strong> tab of the results drawer lists everything saved under the current
      measurement. The eye on a row draws that result on the same chart as the live one. It uses the same
      units and the same window. The row's swatch shows the colour or dash it is drawn in. The app allows
      only a fixed number of results on the chart at once.
    </p>

    <h2>Chart types in this app</h2>
    <p>
      This table lists every chart and view the app draws. Press a page name to learn how to read that chart.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Chart or view</th><th>Where you find it</th><th>How to read it</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in chartTypes" :key="row.chart">
          <td>{{ row.chart }}</td>
          <td>{{ row.where }}</td>
          <td>
            <button type="button" class="manual-link" @click="showPage(row.page)">{{ row.label }}</button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
