<script setup lang="ts">
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()

/**
 * The filter patch editor. The page exists mostly for two paragraphs — what an analysis filter does
 * to a THD figure, and that a junction sums — because those are the two things a reader can be
 * wrong about without anything on screen contradicting them.
 */

// The three places a patch can sit, and what each one changes.
const positions = `flowchart TD
  A["Generator"] --> B["Generator patch<br/>changes what the DUT is driven with"]
  B --> C["DAC out, to the DUT"]
  D["ADC in, from the DUT"] --> E["Pass-through patch<br/>changes what reaches the amplifier"]
  E --> F["DAC out, to the amplifier"]
  D --> G["Analysis patch<br/>changes what every reading is"]
  G --> H["FFT and the readings"]`

// A split and a sum: the wiring does the work, so there is no block for it.
const junction = `flowchart TD
  S["Source"] --> L["Low-pass"]
  S --> H["High-pass"]
  L --> O["Output<br/>the two arrivals are added"]
  H --> O`

// The order in which the editor computes the curve of a patch.
const maths = `flowchart TD
  A["Each block becomes biquad sections,<br/>a kernel or a delay"] --> B["Each section has a complex response<br/>at every frequency on the chart"]
  B --> C["Nodes are taken in order, source first"]
  C --> D["A node's input is the sum of the wires arriving at it"]
  D --> E["The output is the sum of the wires arriving at it"]
  E --> F["Magnitude, wrapped phase,<br/>group delay from the complex ratio"]`
</script>

<template>
  <div>
    <h1>Filter patches</h1>

    <p>
      A <strong>filter patch</strong> is a set of filter blocks wired together on a canvas. This is where you
      build one. The response of the whole patch is drawn above the canvas. It redraws while you drag a
      slider.
    </p>
    <p>
      A patch can sit in six places, in three pairs. The three kinds of place are not the same kind of thing.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Patch</td>
          <td>The blocks and the wires between them. A patch can be one block or a dozen.</td>
        </tr>
        <tr>
          <td>Block</td>
          <td>One filter on the canvas. Each block is a card.</td>
        </tr>
        <tr>
          <td>Position</td>
          <td>A place where a patch sits in the signal path. There are six.</td>
        </tr>
        <tr>
          <td>Stimulus</td>
          <td>The signal the generator plays into the DUT (device under test, the gear you measure).</td>
        </tr>
        <tr>
          <td>DAC, ADC</td>
          <td>
            The DAC (digital-to-analog converter) is the output. The ADC (analog-to-digital converter) is the
            input.
          </td>
        </tr>
        <tr>
          <td>Insert</td>
          <td>The analyzer wired into the middle of a signal path. See Pass-through.</td>
        </tr>
        <tr>
          <td>Corner</td>
          <td>The frequency where a filter starts to act. A low-pass is 3 dB down at its corner.</td>
        </tr>
        <tr>
          <td>Order</td>
          <td>How steeply a filter falls beyond its corner. Each order adds 6 dB per octave.</td>
        </tr>
        <tr>
          <td>Octave</td>
          <td>A doubling of frequency.</td>
        </tr>
        <tr>
          <td>Q</td>
          <td>How narrow a bell or a notch is. A higher Q is narrower.</td>
        </tr>
        <tr>
          <td>Phase, group delay</td>
          <td>
            Phase is how far a filter shifts a wave, in degrees. Group delay is how long each frequency is held
            up, in seconds.
          </td>
        </tr>
        <tr>
          <td>Bypass</td>
          <td>Switch a block, or a whole patch, out of the path while keeping it on the canvas.</td>
        </tr>
        <tr>
          <td>Junction</td>
          <td>A point where several wires meet at one input or leave one output.</td>
        </tr>
        <tr>
          <td>Kernel, tap</td>
          <td>
            A kernel is a list of numbers that a filter multiplies the signal by. Each number is a tap.
          </td>
        </tr>
        <tr>
          <td>THD, THD+N, SNR</td>
          <td>
            THD is total harmonic distortion. THD+N adds the noise. SNR is the signal-to-noise ratio.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Open the editor</h2>
    <ManualShot
      shot="ui-filters-panel"
      :width="1100"
      :height="700"
      alt="The Filters panel open over the FFT screen. It lists Generator L and R, Pass-through L and R and Analysis L and R, all marked No filter, with an Edit filter patch button and a Bypass all button."
      caption="The Filters panel on the FFT screen."
    />
    <ol>
      <li>
        On the FFT analysis screen or the oscilloscope, open <strong>Filters</strong> in the icon rail. It is
        in the Setup group.
      </li>
      <li>
        The <strong>Filter patch</strong> panel opens. Press <strong>Edit filter patch</strong>. A large
        dialog opens.
      </li>
      <li>Press <strong>Done</strong> when you are finished.</li>
    </ol>
    <p>
      The panel keeps one line for each position, whether it holds anything or not. Each line shows the saved
      name, if there is one, and a summary of the patch. Under the lines, one note says what is live.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Note under the lines</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>… block(s) on the analysis path: every level, THD and noise figure is of the filtered trace. (amber)</td>
          <td>An analysis patch is live. This note wins when more than one kind is live.</td>
        </tr>
        <tr>
          <td>… block(s) in the pass-through. What reaches the amplifier is filtered. (amber)</td>
          <td>A pass-through patch is live.</td>
        </tr>
        <tr>
          <td>… block(s) in the stimulus. The DUT is driven through it. (amber)</td>
          <td>A generator patch is live.</td>
        </tr>
        <tr>
          <td>Nothing filtered.</td>
          <td>No block is in the path.</td>
        </tr>
        <tr>
          <td>This measurement stores a filter block this build does not know … (red)</td>
          <td>
            <strong>A newer version of the app wrote a block this version cannot draw or apply. Saving writes
            the patch without it.</strong>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      Next to <strong>Edit filter patch</strong> sits <strong>Bypass all</strong>. It switches every patch on
      the screen out of the path at once, and keeps every block and wire. It is lit when everything is out.
      Press it again to put every patch back. It is disabled while nothing is composed.
    </p>
    <p>
      There is a second way in. The pink <strong>Filter designer</strong> button in the header opens the same
      editor from any screen. See <em>Composing without a measurement open</em> below.
    </p>
    <ManualShot
      shot="ui-header"
      :width="1600"
      :height="58"
      alt="The app header. Six small icons sit at the right. The second from the left is a pink filter response. It is the Filter designer button."
      caption="The Filter designer is the pink icon, second of the six header icons."
    />

    <h2>Where a patch can sit</h2>
    <ManualDiagram
      :chart="positions"
      label="The generator feeds the generator patch, then the DAC out to the DUT. The ADC in, from the DUT, feeds two patches. The pass-through patch goes on to the DAC out to the amplifier. The analysis patch goes on to the FFT and the readings."
      caption="The three places a patch can sit, and what each one changes."
    />
    <ul>
      <li>
        <strong>Generator L</strong> and <strong>Generator R</strong> filter the <em>stimulus</em>. They sit
        between the generator and the DAC. <strong>This changes what the DUT is driven with.</strong>
      </li>
      <li>
        <strong>Pass-through L</strong> and <strong>Pass-through R</strong> filter what the input captured on
        its way back out of the DAC. That is the analyzer used as an <em>insert</em>. This is the one position
        that is in the signal path. It changes what reaches the amplifier, and it changes no reading at all.
        See <a class="manual-link" href="#" @click.prevent="showPage('passthrough')">Pass-through</a>.
      </li>
      <li>
        <strong>Analysis L</strong> and <strong>Analysis R</strong> filter the <em>capture</em>. They sit
        between the ADC and the FFT. <strong>This changes what every reading on the screen is.</strong>
      </li>
    </ul>
    <p>
      Each position has its own two terminals, named for what they are: <em>Generator → DAC out</em>,
      <em>ADC in → DAC out</em> and <em>ADC in → Analysis</em>. The editor saves everything with the
      measurement. It draws two curves on the same chart. The whole patch is violet. The block you have
      selected, on its own, is teal.
    </p>

    <p>
      <strong>The FFT screen has all six positions. The oscilloscope has the two generator positions and
      nothing else.</strong> That is not a simplification. The oscilloscope takes its record straight off the
      stream, before the analysis pipeline. An analysis patch would have nothing to filter there.
    </p>
    <p>
      The oscilloscope's panel and canvas therefore offer the generator pair alone. What they buy you there is
      a stimulus whose shape you chose. A square wave rolled off at a stated corner has an edge whose rise
      time is a figure you set. It is not this analyzer's own.
    </p>

    <h2>The dialog</h2>
    <ManualShot
      shot="ui-filter-dialog"
      :width="1280"
      :height="878"
      alt="The Filter patch dialog with the Generator left output selected and one Low-pass block at 1 kHz, 12 dB per octave. The response card shows the whole patch falling above 1 kHz. The patch canvas shows Generator, the Low-pass block and DAC out wired in line."
      caption="The Filter patch dialog with one low-pass block on the generator."
    />
    <p>
      The dialog is titled <strong>Filter patch</strong>, or <strong>Filter designer</strong> when opened from
      the header. From top to bottom it holds the following.
    </p>
    <ul>
      <li>
        The <strong>Signal path</strong> strip, with the saved-patch controls at its right. The Filter
        designer has no strip.
      </li>
      <li>One line that names the position and says what it does to the signal.</li>
      <li>
        The <strong>Response</strong> card: the curves, the <strong>Range</strong> boxes and the
        <strong>Magnitude</strong> / <strong>Phase</strong> / <strong>Group delay</strong> switch.
      </li>
      <li>
        The <strong>Patch</strong> card: the palette of nine block kinds, <strong>Bypass all</strong> and the
        canvas. Beside the title it prints <em>Preview at … kS/s · corners up to … kHz</em>.
      </li>
      <li>
        The footer holds the signal path as a row of pills and one note about the position. It also holds
        these buttons: <strong>Undo</strong>, <strong>Redo</strong>, <strong>Copy to R</strong> (or L),
        <strong>Reset</strong> and <strong>Done</strong>.
      </li>
    </ul>

    <h2>Setting one up</h2>

    <p>
      Start with the <strong>position</strong>. It decides what the patch is for.
    </p>
    <ul>
      <li>A <em>Generator</em> patch changes what the DUT is driven with.</li>
      <li>A <em>Pass-through</em> patch changes what reaches the amplifier.</li>
      <li>An <em>Analysis</em> patch changes what every number on the screen is.</li>
    </ul>
    <p>
      The <strong>Signal path</strong> strip at the top of the dialog shows all six. It is three stages, in the
      order the signal goes: Generator, Pass-through, Analysis. Each stage has an <strong>L</strong> and an
      <strong>R</strong> button. A chevron sits between the stages. Each position keeps its own patch.
      Switching does not carry blocks across.
    </p>
    <p>
      The buttons show only the channel badge. Left is blue and right is orange, the trace colours. The line
      under the strip writes the position out in full, such as <em>Generator · Left</em>. It also says what
      the position does to the signal. The stage that holds the selection is tinted in its own colour, and so
      is its name.
    </p>

    <p>
      <strong>A violet dot beside a channel badge means that position holds a patch.</strong> The key for the
      dot, <em>has a patch</em>, sits at the right-hand end of the line under the strip.
    </p>
    <p>
      Glance at the dots before every run. A patch left on the channel you are not looking at is applied just
      the same. Switching to each position in turn is the only other way to find out.
    </p>

    <p>
      Then pick a kind from the palette. It arrives already wired, so a one-block patch takes one press and no
      dragging. Drag its frequency slider. The violet curve follows while you drag. The teal curve is that one
      block on its own. That is how you tell what it contributes from what the patch as a whole does.
    </p>
    <p>
      The figure beside each slider is editable. If you already know a corner, type it. You do not have to
      hunt for it.
    </p>

    <p>
      <strong>An edit reaches the analyzer about a quarter of a second after you stop dragging.</strong> The
      app waits for the drag to settle. It sends only the value you land on.
    </p>
    <ul>
      <li>
        A <strong>generator</strong> patch changes the stimulus as it plays. A block you switch on while a
        tone is playing is heard at once.
      </li>
      <li>
        A <strong>pass-through</strong> or <strong>analysis</strong> patch is held ready even while nothing
        runs. The next Run uses it.
      </li>
    </ul>
    <p>The rail's summary says whether a patch is in the path right now.</p>

    <p>
      <strong>Bypass all</strong> takes the whole patch out in one press and leaves it composed. You can then
      take a reading with and without the filter, without pulling any wires. A block's own bypass button does
      the same for that block. The curve redraws with the block out, so you see what it was worth.
    </p>
    <p><strong>Reset</strong> empties the position's patch.</p>

    <p>
      <strong>A patch is only a patch at a stated sample rate.</strong> That is why the Patch card names the
      rate it is drawn at. A corner above 45 % of the rate cannot be realised, and the whole curve moves when
      the rate does.
    </p>
    <p>
      Build a patch at 192 kHz, then drop the capture rate to 48 kHz. A block near the top of the band can
      stop being realisable. The app refuses it by name, and it gives the ceiling.
    </p>

    <h2>Wiring</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>To do this</th><th>Do this</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Add a block</td>
          <td>
            <p>Pick a kind from the row above the canvas. It arrives wired ahead of the output.</p>
            <ul>
              <li>On an empty patch: source → block → output.</li>
              <li>On a line: it extends the line.</li>
              <li>On a split: it lands where the branches rejoin.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Insert into a wire</td>
          <td>
            <ol>
              <li>Press the <strong>+</strong> at the middle of a wire.</li>
              <li>Pick a kind.</li>
            </ol>
            <p>
              The wire becomes two, with the block between them. Everything downstream moves along to make
              room. A patch you arranged by hand keeps its arrangement. Press the + again to change your mind.
            </p>
          </td>
        </tr>
        <tr>
          <td>Wire two blocks</td>
          <td>
            <p>
              Drag from a block's right-hand dot to another block's left-hand dot. The dot under the pointer
              turns teal where the wire is allowed. It turns red where it is not. The reason appears on the
              canvas while you drag.
            </p>
            <p>
              You can also wire from the keyboard. Press <kbd>Tab</kbd> to reach the card's
              <strong>Wire this block…</strong> list. It offers <em>Feed it from the source</em> and <em>Its output to</em> each
              other block.
            </p>
          </td>
        </tr>
        <tr>
          <td>Move a block</td>
          <td>
            Drag the grip at the top of its card. The sliders are not a drag handle. You can also focus the
            grip and use the arrow keys.
          </td>
        </tr>
        <tr>
          <td>Remove a wire</td>
          <td>
            <p>
              Press the <strong>×</strong> beside the + at the middle of the wire. Or click the wire, which
              turns violet, and press <strong>Delete</strong>.
            </p>
            <p>
              With nothing wired to the output, the patch passes the signal through unfiltered. It never goes
              silent.
            </p>
          </td>
        </tr>
        <tr>
          <td>Remove a block</td>
          <td>
            Press the <strong>✕</strong> on its own card. Deleting a block out of the middle of a line joins
            the two halves back up.
          </td>
        </tr>
        <tr>
          <td>Undo and redo</td>
          <td>
            <p>
              Use the two arrows in the footer. Or press <kbd>Ctrl</kbd>+<kbd>Z</kbd> to undo and
              <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> to redo. <kbd>Ctrl</kbd>+<kbd>Y</kbd> also redoes.
              The keys do nothing while you type in a box.
            </p>
            <ul>
              <li>Each position keeps its own history. Undo only takes back what is on screen.</li>
              <li>A slider dragged across its range is one step.</li>
              <li>Reset, a removed block and loading a saved patch can all be undone.</li>
              <li>Opening another measurement starts the history again.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Copy to the other channel</td>
          <td>
            <p>
              <strong>Copy to R</strong> (or <strong>L</strong>) puts a copy of this patch on the other
              channel of the same stage. It replaces what is there.
            </p>
            <p>
              The copy is independent. Editing one side afterwards leaves the other alone. Undo on the other
              position takes it back.
            </p>
          </td>
        </tr>
        <tr>
          <td>Set a corner on the curve</td>
          <td>
            <p>
              Select a block that has a frequency. Its corner appears on the teal curve as a dot. Drag it
              sideways to tune by eye against the response. It stops at 10 Hz and at the highest corner the
              sample rate can realise.
            </p>
            <p>
              You can also focus the dot. An arrow key moves it a twelfth of an octave. <kbd>Page Up</kbd> and
              <kbd>Page Down</kbd> move it an octave. <kbd>Home</kbd> goes to 10 Hz. <kbd>End</kbd> goes to
              the ceiling.
            </p>
          </td>
        </tr>
        <tr>
          <td>Find your way around</td>
          <td>
            Drag the background to pan. Scroll to zoom. The buttons at the bottom right zoom out, zoom in and
            frame the whole patch.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Reading the response</h2>

    <p>
      The card above the canvas draws two curves and never more. The <strong>whole patch</strong> is violet.
      The <strong>selected block alone</strong> is teal.
    </p>
    <p>
      Every block drawn at once would be a wash. One block alone answers a clear question: what is it adding
      to what the patch does?
    </p>
    <p>
      <strong>Range</strong> sets the level window, in decibels. Type the top and the bottom. Each box takes
      −200 to 200 in steps of 5. The Range boxes show on the magnitude view only. The editor does not store
      them.
    </p>
    <p>
      The shaded strip at the right-hand end is the part of the band this sample rate cannot reach. It carries
      the figure. You need it when a corner you want cannot be set.
    </p>

    <p>
      <strong>Hovering reads the curves.</strong> A dashed line follows the pointer. A card gives the
      frequency, what the patch does there and what the selected block does there. That is how you tell a dip
      you meant from one that two blocks made between them.
    </p>

    <table class="manual-wrap">
      <thead>
        <tr><th>View</th><th>What it shows</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Magnitude</td>
          <td>Level against frequency. This is what you usually read a filter for.</td>
        </tr>
        <tr>
          <td>Phase</td>
          <td>
            <p>
              The phase wrapped into ±180°. That is the whole range the quantity has. It is not a window you
              could choose.
            </p>
            <p>
              A causal filter turns the phase near its corner. A delay draws a sawtooth that wraps faster and
              faster as the frequency rises.
            </p>
          </td>
        </tr>
        <tr>
          <td>Group delay</td>
          <td>
            <p>How long each frequency is held up, in seconds. It is the slope of the phase.</p>
            <p>
              You cannot read the slope off the wrapped phase view. A 1 ms delay wraps once per kilohertz. You
              would see the wrapping, not the filter.
            </p>
          </td>
        </tr>
      </tbody>
    </table>

    <p>
      The group-delay axis <strong>fits itself</strong>. The other two views have a window you set, or no
      choice at all. The reason is the quantity itself. The delay is microseconds for a gentle shelf and tens
      of milliseconds for a long FIR (finite impulse response filter). Nobody can type the right window for a
      patch they have not drawn yet.
    </p>
    <p>
      Zero is always on the axis, so a flat delay reads as flat. The axis holds still while the curve stays
      well inside it. It does not rescale on every slider step.
    </p>

    <p>
      <strong>What group delay is for.</strong> A filter that delays every frequency by the same amount moves
      a signal without changing its shape. A filter whose delay varies across the band smears a transient,
      because the parts of it arrive at different times.
    </p>
    <p>
      Biquads (the small filter sections most blocks are built from) all vary their delay to some degree. Most
      of it is near a corner, and more of it at a high Q. That is the cost of a sharp filter. It is also the
      reason the <em>Response</em> block exists. It is the one kind whose delay is the same at every
      frequency.
    </p>

    <h2>Saving a patch and using it again</h2>

    <p>
      You can save a patch by name and load it into any position later. It works on any measurement and in
      any project.
    </p>
    <p>
      The controls are at the right-hand end of the strip. There is a list to <strong>load</strong> from.
      <strong>Save as…</strong> puts the patch you are editing into the library. <strong>Delete</strong> shows
      while the patch you are looking at came from an entry.
    </p>
    <p>
      The name in force shows beside them, and on the rail beside the position it belongs to.
    </p>

    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Load saved…</td>
          <td>
            <p>
              Replaces the patch at the position you are editing with the saved one. With an empty library the
              list reads <em>No saved patches</em>.
            </p>
            <p>
              The list goes back to its placeholder straight away. It is an action, not a setting. The name
              beside it says which entry a position holds.
            </p>
            <p>
              An entry this version cannot read shows in the list as <em>(cannot be read)</em>, and you cannot
              load it. The library keeps it as it is.
            </p>
          </td>
        </tr>
        <tr>
          <td>Save as…</td>
          <td>
            <p>
              Press it, type a name of up to 60 characters and press <strong>Save</strong>. Typing a name that
              already exists turns the button into <strong>Replace</strong>. <strong>Cancel</strong> backs out.
            </p>
            <p>
              The library holds fifty entries. Reaching the limit refuses the save. The app does not quietly
              drop somebody else's patch to make room.
            </p>
            <p>The button is disabled while the patch is empty.</p>
          </td>
        </tr>
        <tr>
          <td>Delete</td>
          <td>
            <p>
              Removes the entry from the library. The patch on screen stays exactly as it is. So does every
              measurement that was ever saved with it.
            </p>
            <p>
              A message offers <strong>Undo</strong> for eight seconds. It saves the entry back as it was.
            </p>
          </td>
        </tr>
      </tbody>
    </table>

    <p>
      <strong>The name is a record of where the patch came from. Nothing is ever looked up by it.</strong> A
      measurement stores the whole patch, every block and every wire. It keeps the name beside it.
    </p>
    <p>
      So deleting or renaming a saved patch changes nothing about any measurement that used it. A project
      opened on another bench measures exactly what it measured here, even though that bench's library is
      empty. The name tells you where the patch came from. The patch itself is what is applied.
    </p>

    <p>
      <strong>Editing a patch drops the name</strong>, because it has stopped being that entry. Moving a block
      around the canvas does not count. Where a block sits is not what the filter does. Changing a corner, a
      Q, a wire or the bypass does count. Save the patch again, under the same name or a new one, to put the
      name back.
    </p>

    <p>
      The library belongs to the bench, not to a project. The loopback references and the impedance fixture
      work the same way.
    </p>
    <p>
      There is one caveat. An <em>Impulse</em> block remembers its <code>.wav</code> by a path relative to the
      project it was composed in. Loading that entry into a different project may not find the file. The app
      says so by name when that happens.
    </p>

    <h2>Composing without a measurement open</h2>

    <p>
      The pink <strong>Filter designer</strong> button in the title bar opens the same editor from anywhere.
      You can use it with another measurement on screen, or with no project open at all. It is for building a
      patch and saving it to the library.
    </p>

    <p>
      <strong>It applies to nothing.</strong> It edits a workspace of its own. It does not edit any of the six
      positions. Nothing done there reaches a measurement, the analyzer or the stimulus. The measurement on
      screen is untouched.
    </p>
    <p>
      That is also why the designer shows no position strip. There is one workspace. The patch belongs to no
      position until you save it and load it into one from a measurement's own panel. The line under the title
      says <em>Composing only</em>, and the footer says <em>Applied to nothing</em>.
    </p>

    <h2>Checking that the patch is the curve</h2>

    <p>
      Do this once. It proves that the drawn response is the filter the analyzer really applies. It is not just
      a picture beside it.
    </p>
    <ol>
      <li>
        Put a patch on <strong>Generator L</strong>. A low-pass at 2 kHz is a good first one.
      </li>
      <li>Join the generator output to the left input with a cable.</li>
      <li>
        Run a
        <button type="button" class="manual-link" @click="showPage('frequency-response')">
          frequency response
        </button>.
      </li>
    </ol>
    <p>
      The measured curve is the patch's own response, because the loopback itself is flat. You see −3 dB at the
      corner and 6 dB an octave per order beyond it. That it comes out of the measurement at all is the point.
      The stimulus really was filtered on its way to the DAC.
    </p>

    <p>
      For an <strong>analysis</strong> patch, the equivalent check uses a single tone. Put a notch at 1 kHz
      against a 1 kHz tone. The level on the spectrum drops by the notch's own depth. The generator and the cable are
      untouched.
    </p>
    <p>
      You cannot check the two against each other at once. A generator patch and an analysis patch in series
      give the product of the two. Neither curve in the dialog shows that.
    </p>

    <h2>A junction sums</h2>
    <p>
      Several wires out of one output are a <strong>split</strong>. Several wires into one input are a
      <strong>sum</strong>. That is why there is no Sum block and no Split block. Every block on the canvas is
      a filter, and the wiring does the rest.
    </p>
    <ManualDiagram
      :chart="junction"
      label="The source feeds a low-pass and a high-pass. Both outputs are wired to the same output, where the two arrivals are added."
      caption="A crossover. Two filters side by side, both wired to the same place."
    />
    <ul>
      <li>
        A crossover is a low-pass and a high-pass side by side, with both outputs wired to the same place.
      </li>
      <li>
        A dry/wet blend is a wire straight across from the source to the output, beside the filtered path.
      </li>
    </ul>
    <p>
      <strong>The one thing to know in advance is that summing adds.</strong> Two parallel branches that each
      pass the signal through come to <strong>+6 dB</strong>, not 0 dB. That is arithmetic, not a fault. The
      curve shows it the moment the second wire lands. Use a <em>Level</em> block to trim a branch back.
    </p>
    <p>
      The editor refuses three things as you drag, not after.
    </p>
    <ul>
      <li>
        A wire that would make a <strong>loop</strong>. These filters have no feedback path.
      </li>
      <li>
        A <strong>second wire between the same two blocks</strong>. A drag that landed twice would double that
        branch.
      </li>
      <li>A block wired to <strong>itself</strong>.</li>
    </ul>
    <p>
      <strong>Nothing wired to the output is pass-through, not silence.</strong> Pull the last wire and the
      signal goes through untouched. Every block stays on the canvas. The panel in the rail says <em>Nothing
      wired to the output</em> instead of naming a filter.
    </p>
    <p>
      A block that is not wired to the source contributes nothing. That is the ordinary state while you build
      a patch.
    </p>

    <h2>No measurement is ever filtered</h2>
    <p>
      A sweep, a frequency response, an impedance or an impulse response measures through neither patch. That
      is true whatever the editor shows. It is deliberate, not an omission. Three things would go wrong.
    </p>
    <ul>
      <li>A level probe that read a filtered level would drive the DUT harder than you asked for.</li>
      <li>
        A chirp played through a filter is deconvolved against an unfiltered reference. It would report the
        filter's own response as the DUT's.
      </li>
      <li>
        A THD sweep measured through a low-pass would show the filter rolling off. It would call that the
        amplifier.
      </li>
    </ul>
    <p>
      The filters are a <strong>live-screen</strong> tool. Use them to listen to what a block does. Use them to
      take hum out of a trace you are reading. Use them to build a stimulus the DUT could not otherwise be
      given.
    </p>

    <h2>The oscilloscope's trigger has its own</h2>

    <p>
      The oscilloscope's own patch is on its <em>generator</em>. It cannot help a trigger that is firing on
      the wrong thing. That is the commonest reason anyone goes looking for a filter here.
    </p>
    <p>
      The trigger has two switches of its own on the trigger path:
      <button type="button" class="manual-link" @click="showPage('oscilloscope')">
        LF reject and HF reject
      </button>.
    </p>

    <p>
      They are deliberately not a patch, and deliberately not on this canvas. A trigger reject makes one
      feature of the signal the loudest thing the <em>scanner</em> sees. A single pole does that as well as a
      steep skirt. It has the least delay of any filter of that slope. A chain of blocks would add nothing.
    </p>
    <p>
      They filter nothing that is kept. The record the oscilloscope draws, measures and stores is the one the
      analyzer delivered.
    </p>
    <p>
      A generator patch is the opposite case. It changes the signal itself. That is why it <em>is</em> a
      canvas and <em>is</em> saved with the measurement.
    </p>

    <h2>What an analysis filter does to the numbers</h2>
    <p>
      <strong>This is the part worth reading twice.</strong> Every figure the FFT screen reports comes from
      what reaches the analyzer. A filter on the analysis path therefore changes the figures themselves. It
      does not change the DUT. It does not make the trace dishonest. It changes what the numbers are
      <em>of</em>.
    </p>

    <table class="manual-wrap">
      <thead>
        <tr><th>Figure</th><th>What a filter does to it</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>THD</td>
          <td>
            <p>It reads low through a low-pass.</p>
            <p>
              The harmonics sit above the fundamental. A low-pass attenuates each one more than the one
              below it. A 2 kHz corner takes H3 down further than H2. It takes both down further than the
              fundamental.
            </p>
          </td>
        </tr>
        <tr>
          <td>THD+N and SNR</td>
          <td>
            <p>
              They change with any patch that touches the measurement band. Both integrate the noise over it.
            </p>
            <p>
              A high-pass that removes hum raises the SNR by exactly the hum it removed. That is often the
              reason to use one.
            </p>
          </td>
        </tr>
        <tr>
          <td>The fundamental</td>
          <td>
            A notch on it leaves nothing to measure against. The analyzer finds no fundamental. Every figure
            derived from one is absent. It is not wrong.
          </td>
        </tr>
        <tr>
          <td>Levels</td>
          <td>
            Peak and RMS are of the filtered trace. They fall by whatever the patch takes out of the signal.
            They rise where two branches sum.
          </td>
        </tr>
        <tr>
          <td>The spectrum you save</td>
          <td>
            It is the filtered one, as it is already the weighted one. The patch is stored beside it. A result
            always says what it was measured through.
          </td>
        </tr>
      </tbody>
    </table>

    <div class="manual-warning">
      <p>
        <strong>A forgotten filter on the analysis path changes every level, THD and noise figure. They
        become the filtered trace's, not the DUT's.</strong>
      </p>
    </div>
    <p>
      The rail says so while a patch is live: <em>"every level, THD and noise figure is of the filtered
      trace"</em>. That line is amber for the same reason the external gain's is. A setting nobody remembers
      switching on is the real hazard here.
    </p>

    <h2>Group delay</h2>
    <p>
      These filters are <strong>causal</strong>. They delay the signal as well as shaping it. A steep corner
      delays it by more.
    </p>
    <p>
      On the FFT screen's own readings this does not matter. Nothing there is measured against a time
      reference. It does show on the oscilloscope view. There the trace sits later than the stimulus by the
      patch's own group delay.
    </p>
    <p>
      It would also matter for any comparison between the two channels. Give both channels the same patch,
      unless you mean them to differ.
    </p>
    <p>
      It matters <em>inside</em> a patch too. Two branches that rejoin do so with whatever delay each of them
      added. A split through filters of different steepness sums two signals that are no longer aligned.
    </p>
    <p>
      That is what a crossover does. It is the reason a crossover's sum is not flat unless the two halves were
      designed to add.
    </p>

    <h2>The blocks</h2>
    <p>
      There are nine kinds, in the three groups the palette shows them in.
    </p>
    <ul>
      <li><strong>Filters</strong> are the four shapes a response is built out of.</li>
      <li><strong>Shaping</strong> are the three that take a whole curve at once.</li>
      <li><strong>Utility</strong> are the two that are not a shape at all.</li>
    </ul>
    <p>Every kind is a block on the canvas. Every kind wires the same way.</p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Block</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Low-pass, High-pass</td>
          <td>
            <p>
              A Butterworth filter. The orders offered are 1, 2, 3, 4, 6 and 8. It falls 6 dB an octave per
              order. It is −3 dB at the corner at every order.
            </p>
            <p>There is no Q. The alignment fixes the section Qs of an order-n Butterworth.</p>
          </td>
        </tr>
        <tr>
          <td>Peaking</td>
          <td>Lifts or cuts a band around its frequency. Q sets how wide. Gain sets how far. It is a tone control.</td>
        </tr>
        <tr>
          <td>Notch</td>
          <td>Removes one frequency and leaves the rest. A high Q is a narrow notch. 50 or 60 Hz is the usual reason.</td>
        </tr>
        <tr>
          <td>Graphic EQ</td>
          <td>
            <p>
              A level per band. The band centres are an octave or a third of an octave apart. That gives ten or
              thirty-one bands.
            </p>
            <p>
              Peaking sections sit underneath. It is minimum phase. It costs nothing more than the same thing
              built by hand. What it saves is the ten cards that would otherwise be.
            </p>
          </td>
        </tr>
        <tr>
          <td>Response</td>
          <td>
            <p>A curve you draw as points, realised as a linear-phase FIR.</p>
            <p>
              It is the only kind that delays every frequency by the same amount. Longer kernels follow the
              curve more closely and delay by more. The delay is half the kernel. The card prints it.
            </p>
          </td>
        </tr>
        <tr>
          <td>Impulse</td>
          <td>
            A measured impulse response from a .wav file, convolved with the signal. Use it for a cabinet, a
            crossover, a transducer or a headphone correction. Its phase is the measured phase, not linear.
          </td>
        </tr>
        <tr>
          <td>Level</td>
          <td>
            A level, and optionally a polarity flip. On a line it is just a volume control. At a junction it is
            how much of a branch arrives. <strong>Invert</strong> turns the sum into a difference.
          </td>
        </tr>
        <tr>
          <td>Delay</td>
          <td>
            A pure delay, flat at every frequency. Use it to align a reference leg against a DUT that has
            latency. Or sum a delayed branch with a dry one to make a comb.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>What every card carries</h3>
    <p>Whatever the kind, a block card has the same four things along its top.</p>
    <ul>
      <li>
        A <strong>number</strong>. It is the block's place in the patch. The response chart's teal curve
        refers to it.
      </li>
      <li>Its <strong>name</strong>.</li>
      <li>
        A <strong>power button</strong>. It is bypass. <strong>It is lit when the block is out</strong>, and
        the card is dimmed to match.
      </li>
      <li>A <strong>✕</strong>, which removes the block.</li>
    </ul>
    <p>
      The grip above the card is the only part of it that drags. The sliders are not a drag handle.
    </p>
    <p>
      <strong>Frequency and Q are logarithmic</strong> sliders. An octave is the same distance along the slider
      wherever you are. It is also the same distance along the chart. Gain is linear in dB, with a detent at 0.
    </p>
    <p>
      You can also type every figure beside a slider. A drag lands on a figure rounded to three significant
      figures, so you can always type it back. Frequency runs from 10 Hz to 45 % of the sample rate. Q runs
      from 0.1 to 20. A gain slider runs to ±24 dB.
    </p>

    <h3>Low-pass</h3>
    <ManualShot
      shot="filter-lowpass"
      :height="278"
      alt="A Low-pass block card: a Frequency slider reading 1.00 kHz, and an Order row of six buttons with 2 selected, reading 12 dB per octave."
      caption="A low-pass at its defaults — a corner, and how steeply it falls past it."
    />
    <p>It passes what is below its corner and rolls off what is above.</p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Frequency</td>
          <td>The corner. The response is 3 dB down here, at every order.</td>
        </tr>
        <tr>
          <td>Order</td>
          <td>
            <p>
              How steeply it falls beyond the corner. Each order adds 6 dB an octave. The orders on offer are
              1, 2, 3, 4, 6 and 8. They give 6, 12, 18, 24, 36 and 48 dB an octave.
            </p>
            <p>
              The reading beside the row gives that figure. You choose the slope, not just a number.
            </p>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>There is no Q.</strong> That is the alignment, not a missing control. A Butterworth of order
      <em>n</em> is a particular stack of sections. Their Qs are fixed by <em>n</em>. It is the flattest
      passband any all-pole filter of that order has.
    </p>
    <p>
      An odd order carries one real pole. That is why orders 1 and 3 reach their slope a little later than the
      even ones.
    </p>

    <h3>High-pass</h3>
    <ManualShot
      shot="filter-highpass"
      :height="278"
      alt="A High-pass block card: a Frequency slider reading 1.00 kHz, and an Order row of six buttons with 2 selected, reading 12 dB per octave."
      caption="The same two controls as the low-pass, and the same corner — what differs is which side is kept."
    />
    <p>
      The low-pass mirrored. It passes what is above its corner. The two controls mean exactly what they do on
      the low-pass.
    </p>
    <p>
      A high-pass and a low-pass in series make a band-pass. Put the high-pass at the bottom of the band and
      the low-pass at the top. That is how you make one, because there is no band-pass kind.
    </p>
    <p>
      A first-order high-pass is also the honest way to take a standing offset out of a stimulus. It leaves
      the band alone. At order 1 its corner can sit a decade below anything you measure. It is still well
      past settling by the time the band starts.
    </p>

    <h3>Peaking</h3>
    <ManualShot
      shot="filter-peaking"
      :height="356"
      alt="A Peaking block card: Frequency 1.00 kHz, Q 0.707 and Gain +6.0 dB, each with a slider."
      caption="A peaking block lifts or cuts a band. Three sliders, and the gain is the one that can be negative."
    />
    <p>
      A bell. It lifts or cuts a band and leaves everything well away from it alone. This is the tone-control
      shape. A graphic equaliser's bands are this shape underneath.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Frequency</td>
          <td>The centre of the bell. The gain here is exactly the figure you set.</td>
        </tr>
        <tr>
          <td>Q</td>
          <td>
            How wide. Higher is narrower. The bandwidth between the half-gain points is the centre frequency
            divided by Q. Q 1 is about an octave and a half. Q 4 is about a third of an octave.
          </td>
        </tr>
        <tr>
          <td>Gain</td>
          <td>
            How far, ±24 dB. Positive lifts. Negative cuts. A cut is not a notch. A bell of −12 dB still passes
            its own centre frequency, 12 dB down.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Notch</h3>
    <ManualShot
      shot="filter-notch"
      :height="270"
      alt="A Notch block card: Frequency 1.00 kHz and Q 4.00, each with a slider."
      caption="A notch has no gain control — its depth is not a setting."
    />
    <p>
      Removes one frequency and leaves the rest. Mains hum is the usual reason. To set one, find the offending
      line on the spectrum first. Then type its frequency in.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Frequency</td>
          <td>The frequency removed. At exactly this frequency the response is zero. It is not "very small". It is zero.</td>
        </tr>
        <tr>
          <td>Q</td>
          <td>
            How narrow, and so how much either side of the notch is taken with it. The default of 4 is about a
            third of an octave wide. 20 is tight enough to leave a tone a few hertz away almost untouched.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>There is no depth control</strong>, because the depth is not a setting. The zero sits on the unit
      circle (the edge of the stable region of the filter maths). The response really is zero there. The only
      question is how wide the skirt around it is.
    </p>
    <p>
      A notch that needs a <em>stated</em> depth is a peaking block with a negative gain.
    </p>

    <h3>Graphic EQ</h3>
    <ManualShot
      shot="filter-graphiceq"
      :height="374"
      alt="A Graphic EQ block card: a Bands reading of 10 bands at plus or minus 18 dB, ten upright sliders labelled 31 to 16k, and an Octave / Third / Flat row."
      caption="Ten bands an octave apart. The line the handles make is roughly what the filter does."
    />
    <p>
      The sliders are the response. The line the handles make is roughly what the filter does. That is the
      whole reason a graphic equaliser is laid out this way, and why these sliders are upright.
    </p>
    <ul>
      <li>
        Ten bands an octave apart start at 31.25 Hz.
      </li>
      <li>
        Thirty-one bands a third of an octave apart start at 19.7 Hz.
      </li>
    </ul>
    <p>
      Both sets land on the round numbers: 125, 250, 500, 1k, 2k, 4k. Switching between them reads the curve
      you have at each new centre. It does not start again from flat.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>A band slider</td>
          <td>That band's level, ±18 dB. Drag it, or click a band and type. A band at 0 dB is left out of the filter altogether.</td>
        </tr>
        <tr>
          <td>Octave / Third</td>
          <td>
            Ten bands or thirty-one. The curve is carried across. Each new centre takes the level the old
            curve had there, so the shape survives the switch.
          </td>
        </tr>
        <tr>
          <td>Flat</td>
          <td>Every band back to 0 dB. That is a filter that does nothing at all.</td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>A band's own reading is not the gain you set.</strong> That is the instrument, not a fault. The
      Q is derived from the spacing so that neighbouring bands <em>meet</em>. A band two octaves away still
      pulls on this one.
    </p>
    <p>
      On the simulator, bands set to +6, −9 and +4.5 dB measured 5.65, −8.62 and 4.16 dB at their centres. One band on its own reaches its gain exactly.
    </p>

    <h3>Response: a curve you draw</h3>
    <ManualShot
      shot="filter-response"
      :height="473"
      alt="A Response block card: a Curve list of four points — 20 Hz at 0.0, 2 kHz at 0.0, 6 kHz at −12.0 and 20 kHz at −12.0 — a plus Point button, a Kernel slider reading 255 taps and 0.66 ms, and a note about linear phase."
      caption="Each row is a point: a frequency and a level. The kernel's length is the one other setting."
    />
    <p>
      You enter points, each a frequency and a level. The curve joins them linearly in dB against log
      frequency. It stays flat outside the first and last point.
    </p>
    <p>
      The editor designs the kernel from that curve by frequency sampling, with a symmetric window. The kernel
      is therefore <strong>linear phase</strong>. Every frequency is delayed by the same amount. No
      arrangement of biquads can give that.
    </p>
    <p>
      The delay is half the kernel's length. The card prints it in milliseconds. That is the one thing about
      this kind that reaches past itself. Two channels filtered differently are no longer comparable.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>A point</td>
          <td>A frequency and a level in dB. Type either. The ✕ at the end of a row removes that point. The rows stay in frequency order whatever you type.</td>
        </tr>
        <tr>
          <td>+ Point</td>
          <td>Adds a point. Two is the fewest that describes anything. One point is a flat response at that level.</td>
        </tr>
        <tr>
          <td>Kernel</td>
          <td>
            <p>
              How many taps, from 15 to 4095. More taps follow the curve more closely and give a longer delay.
            </p>
            <p>
              The reading gives both. The line underneath names the delay again in milliseconds. That is the
              figure that matters to a measurement.
            </p>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      Longer kernels follow the curve more closely. What they cannot do is follow it at the bottom of the band.
      A kernel is a time window. Shaping anything below roughly <em>rate / taps</em> needs more taps.
    </p>
    <p>
      255 taps at 48 kS/s is 5.3 ms. That reaches down to about 200 Hz.
    </p>
    <p>
      A point above 45 % of the sample rate cannot be reached either. The card says so and names the ceiling.
    </p>

    <h3>Impulse: a response you measured</h3>
    <ManualShot
      shot="filter-convolution"
      :height="429"
      alt="An Impulse block card: a File row with Choose, a Channel dropdown set to Left beside a Normalise checkbox, a Keep slider reading 2048 taps, and a note that the phase is the measured phase."
      caption="Before a file is chosen. Once one is, the card reports what reading it came to."
    />
    <p>
      The file is a <code>.wav</code> on the analyzer's own machine. It is a file, not an upload. The browser
      cannot read one. A kernel posted on every reconfigure would be tens of kilobytes a request.
    </p>
    <p>
      A file that lives beside the project is stored relative to it. Copying the project folder to another
      machine keeps the filter working.
    </p>
    <p>
      <strong>Its phase is whatever was measured.</strong> That is the whole difference from the Response block
      beside it. The card reports what reading the file came to. Each line of that is something the settings
      cannot say.
    </p>
    <ul>
      <li>The rate it was resampled from.</li>
      <li>Whether the tap limit cut the response short.</li>
      <li>What normalising took off.</li>
      <li>How far into the kernel the response actually starts.</li>
    </ul>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>File</td>
          <td>Choose… opens a browser over the analyzer's own file system. A path beside the open project is stored relative to it.</td>
        </tr>
        <tr>
          <td>Channel</td>
          <td>Which channel of the file is the impulse response. Right falls back to the only channel of a mono file. It does not refuse.</td>
        </tr>
        <tr>
          <td>Normalise</td>
          <td>
            <p>
              Scales the kernel so its loudest frequency from 10 Hz up sits at 0 dB. The filter then only ever
              takes away.
            </p>
            <p>
              Below 10 Hz the gain may be above unity. The scaling never looks there. Neither input can read
              it. A kernel's gain there is usually a trimming artefact.
            </p>
          </td>
        </tr>
        <tr>
          <td>Keep</td>
          <td>
            <p>
              How much of the response to keep, 16 to 8192 taps. The default is 2048.
            </p>
            <p>
              Past the limit the response is cut and faded out over the last sixteenth. A hard cut leaves a
              step. That step's own spectrum is ripple across the whole band. The ripple would be ours, not the
              file's.
            </p>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Leading silence is kept, and the card says how much there is.</strong> A measured response
      usually begins with whatever delay the measurement had in it. That delay is part of what was measured.
    </p>
    <p>
      Trimming it here would quietly change the filter's phase. On a two-channel measurement it would change
      the two channels by different amounts.
    </p>
    <p>
      The cost is that the silence spends taps from the limit. So <em>Onset</em> is worth a glance. A response
      whose peak sits a millisecond in is one to trim in an editor first.
    </p>
    <p>
      It is not a reverb convolver, and 8192 taps is where that is said. 43 ms at 192 kS/s is a cabinet, a
      crossover or a transducer. It is not a room. A file longer than that is used as far as the limit. The
      card says it was truncated.
    </p>

    <h3>Level: how much of a branch arrives</h3>
    <ManualShot
      shot="filter-gain"
      :height="227"
      alt="A Level block card: a Gain slider reading −6.0 dB, and an Invert checkbox with 180 degrees beside it."
      caption="A level and a polarity flip. Invert is what turns a junction's sum into a difference."
    />
    <p>
      On a line a level does nothing a volume control would not do. At a <strong>junction</strong> it is the
      other half of the arithmetic. Wires that meet are added. A level decides the proportions of a blend.
      <strong>Invert</strong> makes the addition a <em>subtraction</em>.
    </p>
    <p>
      Dry minus wet is a notch out of a band-pass. It is a shelf out of a low-pass. It is a residual out of a
      reference. A patch cannot express any of these without something that can flip polarity.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Gain</td>
          <td>How much, ±24 dB on the slider. A figure typed into the box may go to ±60 dB.</td>
        </tr>
        <tr>
          <td>Invert</td>
          <td>
            Flips the polarity. Every frequency turns 180°, which is what the reading beside it says. It is a
            separate control because a level in decibels cannot carry a sign.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A level of 0 dB that does not invert is unity. It costs the chain nothing at all. The arithmetic leaves
      it out entirely instead of multiplying by one.
    </p>

    <h3>Delay: the one block with a flat response</h3>
    <ManualShot
      shot="filter-delay"
      :height="188"
      alt="A Delay block card: a single Delay slider reading 1.00 ms."
      caption="One control, and no magnitude curve to go with it — the Phase view is where a delay shows."
    />
    <p>
      A delay changes no level at any frequency. Its magnitude curve is a flat line. That is why its tile is
      drawn in time, not as a response. It shows on the other two views.
    </p>
    <ul>
      <li>
        On <strong>Phase</strong> it is a sawtooth that wraps faster and faster as the frequency rises. That
        is what a linear phase looks like wrapped into ±180°.
      </li>
      <li>
        On <strong>Group delay</strong> it is a flat line at the delay itself. That is the one view that reads
        it as the number you set.
      </li>
    </ul>
    <p>Three things it is for:</p>
    <ul>
      <li>
        <strong>Aligning a reference leg</strong> against a DUT that has real latency. The measured phase is
        then the DUT's own, not its transport delay.
      </li>
      <li>
        <strong>Making a comb</strong>, by summing a delayed branch with a dry one. The nulls land at odd
        multiples of 1/(2τ). The peaks, at +6 dB, land at multiples of 1/τ.
      </li>
      <li>
        <strong>Giving the group-delay reading a known figure</strong> to be checked against.
      </li>
    </ul>
    <p>
      You set it in <strong>seconds</strong>, not samples. A stored patch is then the same filter at whatever
      rate it is replayed. The longest delay is 100 ms.
    </p>
    <p>
      The box takes a bare number as microseconds. <code>1.5 ms</code>, <code>250 µs</code> and
      <code>0.01 s</code> are all read as written.
    </p>
    <p>
      <strong>Below about sixteen samples the delay is rounded to a whole one</strong>, and the card says what
      was applied. That is a property of interpolation, not a shortcut.
    </p>
    <p>
      Reading a value <em>between</em> two samples needs a kernel centred on it. A kernel centred closer to the present than its own half-length would have to reach into the future.
    </p>
    <p>
      Sixteen samples is 83 µs at 192 kS/s and 333 µs at 48 kS/s. The rounding costs at most half a sample,
      and only at the very short end. Above it the delay is exact to a thousandth of a sample. That is what
      makes it usable for alignment. Half a sample is 19° of phase at 20 kHz.
    </p>

    <h3>Bypassing one block, and bypassing the patch</h3>
    <p>
      You can <strong>bypass</strong> a block on its own. <strong>Bypass all</strong> bypasses the whole patch.
      The two are different on a canvas.
    </p>
    <p>
      A bypassed block still passes its input through. It has to. Otherwise bypassing one in the middle of a
      line would break the line. A patch whose blocks are all bypassed is still a patch. Two bypassed branches
      still sum to +6 dB. Bypass all is what takes the whole thing out of the path.
    </p>

    <h2>What cannot be filtered</h2>
    <p>
      On the generator side, <strong>continuous noise</strong> is refused. The editor computes a filtered
      stimulus once for one period and plays it on a loop. Continuous noise has no period.
    </p>
    <p>
      Every other stimulus can be filtered. That includes the periodic noise a measurement composes for itself. It also includes an arbitrary <code>.wav</code> of any length the analyzer will play.
    </p>
    <p>
      A corner above 45 % of the sample rate is refused too, and the ceiling is named. Drop the capture rate
      under a patch built at a higher one, and a block can stop being realisable.
    </p>
    <p>
      <strong>A tone burst can be too long to filter.</strong> That is the one length limit left. Its two cycle
      counts run to 100 000 each. A period of more than about 44 s at 192 kHz (175 s at 48 kHz) is refused. The
      refusal names the length, in seconds as well as samples.
    </p>
    <p>
      An arbitrary waveform has no such bound. The editor filters it from the loop it is already playing, in
      pieces. It is the one stimulus where filtering costs real time. See <em>Arbitrary waveform</em> on the
      FFT analysis page.
    </p>
    <p>
      <strong>A refusal shows over the patch</strong> while the editor is open. It appears as a notification,
      not only on the status bar. The editor is a dialog, and the status bar is behind it. Without the
      notification, a block that the stimulus could not take looked like nothing was happening at all.
    </p>
    <p>
      An <strong>Impulse</strong> block whose file cannot be read is refused by name. The app does not quietly
      pass the signal through. That would be the worse answer. A block doing nothing draws the same flat curve
      as one working on a flat response. The curve cannot say which.
    </p>
    <ul>
      <li>On the generator, that refusal stops the run.</li>
      <li>
        On the analysis path an exception would stop the stream. There the block passes the signal through and
        says so on its card and in the log.
      </li>
    </ul>
    <p>
      <strong>Silencing the generator always works</strong>, even with a patch whose file has gone. Stop and
      every measurement switch disable both channels. Those must never fail.
    </p>

    <h2>Levels through a generator patch</h2>
    <p>
      The level you set means the level <em>before</em> the patch. A patch that takes 6 dB out of the band
      leaves the stimulus 6 dB quieter. A patch that sums two branches leaves it louder.
    </p>
    <p>
      That is on purpose. Restoring the level afterwards would make the patch's own response impossible to
      measure through a loopback. A loopback is the first thing anyone does to check it.
    </p>
    <p>
      The output range follows the filtered stimulus's <em>measured</em> peak. This matters in a direction that
      is easy to miss. Band-limiting a square wave <strong>raises</strong> its peak. A sharp corner raises it
      by about 9 %. That is Gibbs overshoot (ringing at a sharp edge). A range taken from the unfiltered level
      would clip the very stimulus the filter was added to clean up.
    </p>

    <h2 class="manual-advanced">Advanced: how the filters are computed</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to use the editor.
    </p>

    <ManualDiagram
      :chart="maths"
      label="Each block becomes sections, a kernel or a delay. Each has a complex response at every frequency on the chart. The nodes are taken in order, the source first. A node's input is the sum of the wires arriving at it. The output is the sum of the wires arriving at it. The result is the magnitude, the wrapped phase and the group delay from the complex ratio."
      caption="How the editor computes the curve of a patch."
    />

    <h3>1. Biquad sections</h3>
    <p>
      Most blocks are built from second-order sections (biquads) at sample rate <ManualMath tex="f_s" />. A
      section has the transfer function
    </p>
    <ManualMath display tex="H(z)=\frac{b_0+b_1z^{-1}+b_2z^{-2}}{1+a_1z^{-1}+a_2z^{-2}}" />
    <p>
      The response at frequency <ManualMath tex="f" /> is this evaluated at
      <ManualMath tex="z=e^{j\omega}" /> with <ManualMath tex="\omega=2\pi f/f_s" />. A cascade multiplies its
      sections' responses. The coefficients below are the ones in the code. The code divides every coefficient by the leading denominator term, so that term is 1. The
      forms below are shown before that division. A bypassed block has no sections, so its response is 1.
    </p>
    <p>
      A corner is realisable when <ManualMath tex="0\lt\omega_0\lt\pi" />. The editor and the analyzer both
      limit it to <ManualMath tex="0.45\,f_s" />. Above that the bilinear transform's warping is severe, and
      the sampled filter is no longer the one you drew. With
      <ManualMath tex="\omega_0=2\pi f_0/f_s" /> and <ManualMath tex="\alpha=\sin\omega_0/(2Q)" />, the forms
      are the Audio EQ Cookbook's.
    </p>
    <p>A peaking block, with <ManualMath tex="A=10^{G/40}" /> for a gain of <ManualMath tex="G" /> dB, is</p>
    <ManualMath display tex="H(z)=\frac{(1+\alpha A)-2\cos\omega_0\,z^{-1}+(1-\alpha A)z^{-2}}{(1+\alpha/A)-2\cos\omega_0\,z^{-1}+(1-\alpha/A)z^{-2}}" />
    <p>
      The numerator and denominator each carry <ManualMath tex="A" /> once. The response at
      <ManualMath tex="f_0" /> is therefore exactly <ManualMath tex="A^2=10^{G/20}" />, whatever
      <ManualMath tex="Q" /> is. A notch is
    </p>
    <ManualMath display tex="H(z)=\frac{1-2\cos\omega_0\,z^{-1}+z^{-2}}{(1+\alpha)-2\cos\omega_0\,z^{-1}+(1-\alpha)z^{-2}}" />
    <p>
      Its zeros sit on the unit circle, so the response is exactly zero at <ManualMath tex="f_0" />. Depth is
      not a setting.
    </p>
    <p>A level block is one section with only a <ManualMath tex="b_0" />:</p>
    <ManualMath display tex="b_0=\pm\,10^{G/20}" />
    <p>
      The sign is negative when <strong>Invert</strong> is on. A level of 0 dB without inversion is no section
      at all.
    </p>

    <h3>2. Butterworth low-pass and high-pass</h3>
    <p>
      An order-<ManualMath tex="n" /> Butterworth is <ManualMath tex="\lfloor n/2\rfloor" /> second-order
      sections plus, for an odd order, one first-order section. The section Qs are
    </p>
    <ManualMath display tex="Q_k=\frac{1}{2\sin\!\left(\dfrac{(2k+1)\pi}{2n}\right)},\qquad k=0,1,\dots,\lfloor n/2\rfloor-1" />
    <p>
      The low-pass section, with <ManualMath tex="a_0=1+\alpha" />, has
      <ManualMath tex="b_0=b_2=\tfrac{1-\cos\omega_0}{2a_0}" />, <ManualMath tex="b_1=\tfrac{1-\cos\omega_0}{a_0}" />,
      <ManualMath tex="a_1=\tfrac{-2\cos\omega_0}{a_0}" /> and <ManualMath tex="a_2=\tfrac{1-\alpha}{a_0}" />. The
      high-pass has <ManualMath tex="b_0=b_2=\tfrac{1+\cos\omega_0}{2a_0}" /> and
      <ManualMath tex="b_1=-\tfrac{1+\cos\omega_0}{a_0}" />, with the same denominator.
    </p>
    <p>
      The odd order's single pole uses the bilinear transform with <ManualMath tex="K=\tan(\omega_0/2)" />. The
      Cookbook has no first-order forms, so this is the one piece of arithmetic that is not its own. For the
      low-pass, <ManualMath tex="b_0=b_1=\tfrac{K}{1+K}" /> and <ManualMath tex="a_1=\tfrac{K-1}{1+K}" />. For the
      high-pass, <ManualMath tex="b_0=\tfrac{1}{1+K}" />, <ManualMath tex="b_1=-\tfrac{1}{1+K}" /> and the same
      <ManualMath tex="a_1" />.
    </p>
    <p>
      The Q ladder is sine-based. A cosine-based ladder gives the same numbers for an even order. At order 3 it
      reads −7.8 dB at its own corner. A Butterworth is −3.01 dB at its corner at every order. Measured on the
      bench, orders 1 to 6 at their corner and an octave above agree to 0.0002 dB.
    </p>

    <h3>3. Graphic EQ</h3>
    <p>
      The band centres are <ManualMath tex="f_i=f_{\mathrm{start}}\,2^{\,i/m}" />, where
      <ManualMath tex="m=1" /> for octave spacing and <ManualMath tex="m=3" /> for thirds, and
      <ManualMath tex="f_{\mathrm{start}}" /> is 31.25 Hz by default. Each band is a peaking section. Its Q
      comes from the spacing, not from a stored value, so that neighbouring bands meet:
    </p>
    <ManualMath display tex="r=2^{1/m},\qquad Q=\frac{\sqrt r}{r-1}" />
    <p>
      That gives <ManualMath tex="Q\approx1.414" /> for octaves and <ManualMath tex="Q\approx4.32" /> for
      thirds. A band at exactly 0 dB is left out, which is exact and not an approximation. A band's gain is
      limited to ±18 dB.
    </p>

    <h3>4. Response: a linear-phase FIR</h3>
    <p>
      The target gain <ManualMath tex="g(f)" /> in dB is linear in <ManualMath tex="\ln f" /> between the
      points. It is held at the first or last point's level outside them. With
      <ManualMath tex="N" /> taps (odd, 15 to 4095), the code samples a zero-phase magnitude
    </p>
    <ManualMath display tex="|H(f_k)|=10^{\,g(f_k)/20}" />
    <p>
      on an FFT grid whose size is a power of two at least <ManualMath tex="2N" />. It takes the inverse
      transform. It keeps <ManualMath tex="N" /> samples centred on index 0. It multiplies them by a Hann taper
      </p>
    <ManualMath display tex="w[i]=\tfrac12\!\left(1-\cos\frac{2\pi i}{N-1}\right)" />
    <p>
      The kernel is symmetric, so its phase is linear. Every frequency is delayed by the same amount, which
      is the figure the card prints:
    </p>
    <ManualMath display tex="D=\frac{N-1}{2}\ \text{samples}=\frac{N-1}{2f_s}\ \text{seconds}" />
    <p>
      The kernel is a time window of length <ManualMath tex="N/f_s" />. Shaping below about
      <ManualMath tex="f_s/N" /> needs more taps. Convolution is overlap-save and block-oriented. It adds no
      latency of its own beyond <ManualMath tex="D" />.
    </p>
    <p>
      An <strong>Impulse</strong> block uses the same convolver with a kernel read from the file. The kernel
      has 16 to 8192 taps. The kernel is resampled to the analyzer's rate and optionally normalises it. A
      resampled kernel's gain scales with the rate, because a kernel is not a waveform.
    </p>

    <h3>5. Delay</h3>
    <p>
      An ideal delay of <ManualMath tex="\tau" /> seconds has <ManualMath tex="H(f)=e^{-j2\pi f\tau}" />. The
      block reads a ring of past samples at <ManualMath tex="D=\tau f_s" /> samples. It splits <ManualMath tex="D" />
      into a whole part and a fraction. The fraction goes through a 32-tap Lanczos-windowed sinc, with
      <ManualMath tex="a=16" />:
    </p>
    <ManualMath display tex="L(x)=\frac{a\,\sin(\pi x)\,\sin(\pi x/a)}{\pi^{2}x^{2}},\qquad |x|\lt a" />
    <p>
      The 32 weights are normalised to sum to 1. The kernel reaches 16 samples ahead of the point it reads. A
      delay under 16 samples therefore cannot carry a fraction without reaching into the future. It is
      rounded to the nearest whole sample, an error of at most half a sample. The card and the curve both use
      the delay that is really applied. The longest delay is 100 ms.
    </p>
    <p>
      Two branches of unity, one of them delayed by <ManualMath tex="\tau" />, sum to
    </p>
    <ManualMath display tex="H(f)=1+e^{-j2\pi f\tau},\qquad |H(f)|=2\left|\cos(\pi f\tau)\right|" />
    <p>
      The peaks are +6.02 dB at <ManualMath tex="f=n/\tau" />. The nulls fall at
      <ManualMath tex="f=(2n-1)/(2\tau)" />.
    </p>

    <h3>6. Patches: junctions sum</h3>
    <p>
      A patch is a graph. The editor treats the source as having response 1, and each block
      <ManualMath tex="i" /> as having its own response <ManualMath tex="G_i(f)" />. It takes the nodes in
      topological order, so every node comes after everything that feeds it. For each node
    </p>
    <ManualMath display tex="H_i(f)=G_i(f)\sum_{j\to i}H_j(f),\qquad H_{\mathrm{out}}(f)=\sum_{j\to\mathrm{out}}H_j(f)" />
    <p>
      The sum runs over the wires arriving at the node. This is exact for a linear time-invariant network. It
      is linear in the number of wires. Listing every path through the patch would be exponential. A patch with
      no wire into the output has <ManualMath tex="H_{\mathrm{out}}=1" />, which is pass-through. A loop has no
      such response, so the editor refuses a wire that would make one.
    </p>
    <p>
      Two parallel unity branches give <ManualMath tex="H_{\mathrm{out}}=2" />, which is
      <ManualMath tex="20\log_{10}2=6.02" /> dB. That is the +6 dB the page warns about. A bypassed node is
      <ManualMath tex="G_i=1" />. It passes its input through, as a wire would.
    </p>
    <p>
      Realising a patch at run time is the same graph, a block of samples at a time. Each node's input block is
      the sum of what arrives. Blocks are used and not single samples, because a convolver that buffered would
      put one branch of a junction behind the other. A patch with a split has no cascade, so it has no single
      list of sections.
    </p>

    <h3>7. Phase and group delay</h3>
    <p>
      The phase is the argument of <ManualMath tex="H" />, wrapped into
      <ManualMath tex="(-180^\circ,180^\circ]" />:
    </p>
    <ManualMath display tex="\varphi(f)=\arg H(f)=\operatorname{atan2}\!\big(\operatorname{Im}H,\operatorname{Re}H\big)" />
    <p>
      Group delay is <ManualMath tex="\tau_g=-\,d\varphi/d\omega" />. The wrapped phase has a sawtooth slope
      whatever the filter does, so the editor does not differentiate it. It takes two points a small relative
      step either side, <ManualMath tex="f_\pm=f\,(1\pm10^{-4})" />. The argument of their ratio has no wrap in
      it, because it is the small angle itself:
    </p>
    <ManualMath display tex="\tau_g(f)\approx-\,\frac{\arg\!\big[H(f_+)\,\overline{H(f_-)}\big]}{2\pi\,(f_+-f_-)}" />
    <p>
      The step is relative because the axis spans four decades. A fixed 1 Hz step would be a tenth of the band
      at 10 Hz and rounding noise at 100 kHz. Where the response is zero, as at a notch, the delay is infinite.
      The editor leaves such points out of the axis fit.
    </p>
    <p>
      The patch's response is drawn from the same arithmetic as the analyzer's, but the browser has its own
      implementation, because a server round trip per slider step is not available. A committed fixture, written
      from the server's code and read by the browser's tests, pins the two to <ManualMath tex="10^{-9}" /> dB. Anything
      structural that differs fails the test.
    </p>
  </div>
</template>
