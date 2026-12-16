<script setup lang="ts">
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualShot from '../components/ManualShot.vue'

// What happens between pressing the bug button and having a file to send.
const overview = `flowchart TD
  A["Press the bug button<br/>while the fault is on screen"] --> B["Answer the questions<br/>at least one"]
  B --> C["Tick what else goes in"]
  C --> D["Press Build report"]
  D --> E["One zip is written<br/>to a folder on this computer"]
  E --> F["Press Download or Open folder"]
  F --> G["You attach the zip to a mail<br/>or you do not"]`
</script>

<template>
  <div>
    <h1>Reporting an issue</h1>

    <p>
      The bug button is at the top right of the window, between <strong>About</strong> and
      <strong>Configuration</strong> (the gear). It asks six questions. Then it writes one
      <code>.zip</code> file. The zip holds your answers and everything about this bench that someone
      would otherwise have to ask you for later:
    </p>
    <ul>
      <li>the chart that was on screen;</li>
      <li>the application log;</li>
      <li>every setting;</li>
      <li>every calibration.</li>
    </ul>
    <p>Send that one file and the first three rounds of questions are already answered.</p>

    <div class="manual-note">
      <p>
        <strong>Nothing is sent anywhere.</strong> The analyzer has no uploader. It writes the zip into a
        folder on this computer. It shows you the file name and offers <strong>Download</strong> and
        <strong>Open folder</strong>. You decide whether to attach the zip to a mail. Think before you
        do: the report holds your own calibrations and the paths of your project files.
      </p>
    </div>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Zip</td><td>One file that packs many files together. Every mail program and file manager can open it.</td></tr>
        <tr>
          <td>Log</td>
          <td>A text file where the app writes down what it did and what went wrong. There is one file per day.</td>
        </tr>
        <tr>
          <td>Calibration</td>
          <td>A stored figure that tells the app how this bench reads. Examples are a sound-card level and a fixture check.</td>
        </tr>
        <tr>
          <td>Acquisition</td>
          <td>One run of the analyzer: from the moment it starts streaming to the moment it stops.</td>
        </tr>
        <tr>
          <td>WAV</td>
          <td>A plain audio file. The app writes it in volts, so any audio editor shows the same levels the app does.</td>
        </tr>
        <tr>
          <td>Diagnostic capture</td>
          <td>The samples of one record that looked suspect. The app saves them while you have that option switched on.</td>
        </tr>
        <tr>
          <td>Intermittent</td>
          <td>A fault that comes and goes. It does not happen every time.</td>
        </tr>
      </tbody>
    </table>

    <ManualDiagram
      :chart="overview"
      label="From the bug button to a zip file"
      caption="Everything stays on your computer until you attach the zip yourself."
    />

    <h2>Press it while the fault is on screen</h2>
    <p>This is the one thing worth knowing about the button. Most of what it collects is live state:</p>
    <ul>
      <li>what the generator is playing;</li>
      <li>which input range is set;</li>
      <li>how many samples were dropped during this acquisition;</li>
      <li>what the chart shows now.</li>
    </ul>
    <p>
      None of that exists once you stop the measurement and switch screens. So the button is
      deliberately <em>not</em> refused while a measurement runs. It only reads. Pressing it mid-run is
      usually the best moment.
    </p>

    <h2>Fill in the report</h2>
    <ManualShot
      shot="ui-report-issue"
      :width="1030"
      :height="778"
      alt="The Report an issue dialog. It numbers the questions: What happened, What did you expect instead, What were you doing step by step, and Every time or now and then. The Build report button is greyed until one question has an answer."
      caption="The Report an issue dialog."
    />
    <ol>
      <li>Press the bug button. The <strong>Report an issue</strong> dialog opens.</li>
      <li>Answer the questions. Answer what you can. Anything is better than nothing.</li>
      <li>Tick or untick the boxes under <strong>What else goes in</strong>.</li>
      <li>Press <strong>Build report</strong>.</li>
      <li>
        Press <strong>Download</strong> to save the zip where your browser saves files. Press
        <strong>Open folder</strong> to see the zip where the app wrote it.
      </li>
    </ol>
    <p>
      <strong>Build report</strong> is greyed out until at least one box has text in it. Until then the
      footer says <strong>Answer at least one question first.</strong> After the build, the dialog
      replaces <strong>Build report</strong> with <strong>Download</strong> and adds
      <strong>Open folder</strong>. <strong>Close</strong> leaves the dialog.
    </p>

    <h2>The questions</h2>
    <p>
      The numbers of the first three questions are coloured. Those three are the most useful. The other
      three are grey. Each box starts with a grey example to show what a good answer looks like.
    </p>
    <table>
      <thead>
        <tr>
          <th>Question</th>
          <th>Why it is asked</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="manual-wrap">What happened?</td>
          <td>Write the reading, the message or the behaviour you saw. A number is worth more than an adjective.</td>
        </tr>
        <tr>
          <td class="manual-wrap">What did you expect instead?</td>
          <td>
            This question separates a fault from a setting that does something other than you thought.
            Both are worth fixing. One is fixed in the code and the other in this manual. A single
            "describe the problem" box reliably collects only the first half.
          </td>
        </tr>
        <tr>
          <td class="manual-wrap">What were you doing, step by step, so it can be repeated here?</td>
          <td>
            Write a list that someone can follow on another bench. Every fault in this analyzer that
            was fixed quickly could be reproduced somewhere else.
          </td>
        </tr>
        <tr>
          <td class="manual-wrap">Every time, or now and then?</td>
          <td>
            "Now and then" is not a vague answer. It is the most useful single fact about a fault. It points at a timing problem rather than at arithmetic. Examples are a dropped sample and a
            garbage-collection pause (the program freezing briefly to tidy its memory). Say so if the fault is
            intermittent, and say what makes it more likely.
          </td>
        </tr>
        <tr>
          <td class="manual-wrap">What is connected — the analyzer, the equipment under test, the cables and loads?</td>
          <td>
            Name the analyzer, the equipment under test, the cables and the loads. Two of the longest
            diagnoses on this bench had simple causes. One was an unterminated − input. The other was a
            second browser tab open on the same analyzer.
          </td>
        </tr>
        <tr>
          <td class="manual-wrap">Anything else? Leave your name or e-mail if you would like a reply.</td>
          <td>Write whatever did not fit above. Add your name or e-mail if you want a reply.</td>
        </tr>
      </tbody>
    </table>
    <p>
      A box you leave empty is still listed in the report as <em>(not answered)</em>. That tells the
      reader the question was asked.
    </p>

    <h2>What else goes in</h2>
    <p>
      The second card of the dialog has five rows. Each row shows what it will add. A running estimate of
      the zip's size sits at the top right of the card. Under the rows, the dialog repeats it as
      <strong>About … before compression</strong>. The estimate is on the high side on purpose. The
      defaults are right for almost every report. The one choice worth thinking about is the recorded
      audio.
    </p>
    <table>
      <thead>
        <tr>
          <th>Row</th>
          <th>What it adds</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="manual-wrap">Log</td>
          <td>
            <p>
              The application log, one file per day. A dropdown sets how far back to go. Choose <strong>none</strong>,
              <strong>today only</strong>, or the last 2, 3, 7 or 14 days. The default is
              <strong>last 2 days</strong>. The row counts the files it will add.
            </p>
            <ul>
              <li>Today's file covers what you just saw.</li>
              <li>Pick 2 if you noticed the fault the day after.</li>
              <li>Pick more if you only now realised the fault had been going on for a while.</li>
              <li>Today's file is still open and being written. The app copies it anyway, on purpose.</li>
            </ul>
            <p>
              If <strong>Configuration ▸ Diagnostics ▸ Detailed logging</strong> is off, an amber line
              says so. The log then holds less than it could.
            </p>
          </td>
        </tr>
        <tr>
          <td class="manual-wrap">Screenshot of the chart</td>
          <td>
            The chart on screen, exported exactly as the <strong>Screenshot</strong> button would export
            it, at the zoom shown. The app takes the picture again when you press
            <strong>Build report</strong>. The zip then holds what was on screen at that moment. The box is
            greyed out when there is no chart or nothing is drawn yet. The row then says
            <em>no chart on this screen</em>.
          </td>
        </tr>
        <tr>
          <td class="manual-wrap">Diagnostic captures</td>
          <td>
            The per-record captures that the app wrote while you had
            <strong>Configuration ▸ Diagnostics ▸ Capture suspect records</strong> switched on. The row
            says <em>none recorded</em> when there are none. These captures are the only thing that tells
            a gap in the samples from a genuinely noisy amplifier. In the spectrum the two look
            identical. This box is ticked by default.
          </td>
        </tr>
        <tr>
          <td class="manual-wrap">Recorded audio (newest acquisition)</td>
          <td>
            <p>
              The WAV pair of the <strong>newest acquisition</strong>. One file holds what was sent to
              the output. The other holds what came back in. Both are in volts.
            </p>
            <ul>
              <li>It is off by default.</li>
              <li>
                The row shows the size in amber. This one choice can turn a 300 kB report into one of several
                hundred megabytes.
              </li>
              <li>
                The box is greyed out until a recording exists. The row says <em>not armed</em> or
                <em>armed, nothing yet</em>. Switch on
                <strong>Configuration ▸ Diagnostics ▸ Record every acquisition to WAV</strong> and run the
                measurement again.
              </li>
              <li>
                Tick it when the wrong stimulus might have been played. One example is a sweep point that
                reads the previous point's frequency. Another is a level that is not what you asked for.
              </li>
              <li>
                Only the newest set goes in. Older ones stay in the recordings folder. The app keeps the
                newest ten there by default.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td class="manual-wrap">Settings and calibrations</td>
          <td>
            Every stored setting, including this bench's sound-card, loopback and impedance-fixture
            calibrations. The row says <em>your bench's own figures</em>. This box is ticked by default. It
            almost always explains a reading that is wrong by the same number of decibels everywhere.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>What is in the zip</h2>
    <p>The file is called <code>tonebench-issue-</code> followed by the date and time, then <code>.zip</code>.</p>
    <table>
      <thead>
        <tr>
          <th>File</th>
          <th>What it holds</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><code>report.md</code></td>
          <td>
            <p>Your answers, under their questions. Above them is a plain summary of the bench:</p>
            <ul>
              <li>the version and the operating system;</li>
              <li>which analyzer;</li>
              <li>the sample rate, the record length and the window;</li>
              <li>both ranges;</li>
              <li>the capture delay and the drop counters.</li>
            </ul>
            <p>
              It also lists what went into the zip and what you left out. You can read it without any
              tool.
            </p>
          </td>
        </tr>
        <tr>
          <td><code>report.json</code></td>
          <td>
            <p>
              The same content, readable by a program. It adds everything the summary leaves out: the full
              device status and every stored setting. It also adds what the browser knows and the analyzer
              does not:
            </p>
            <ul>
              <li>which browser, and how big the window is;</li>
              <li>which measurement and which view were on screen;</li>
              <li>the stimulus set in the panels, even if you never ran it.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td><code>settings.json</code></td>
          <td>The stored settings on their own, for reading without the rest. It is there when you ticked <strong>Settings and calibrations</strong>.</td>
        </tr>
        <tr>
          <td><code>screenshot.png</code></td>
          <td>The chart. It is there when you ticked <strong>Screenshot of the chart</strong>.</td>
        </tr>
        <tr>
          <td><code>logs/</code>, <code>diagnostics/</code>, <code>recordings/</code></td>
          <td>Whatever the other rows asked for.</td>
        </tr>
      </tbody>
    </table>
    <p>
      After the build, the dialog shows the file name, its size and its full path. It lists what went in
      and anything it could not read, such as a file that another program has open. <strong>One missing
      attachment never stops a report.</strong> The dialog says so and keeps the rest.
    </p>

    <h2>Where the zip lives</h2>
    <p>
      The zip is in an <code>issue-reports</code> folder next to the logs. <strong>Open folder</strong>
      opens it. The folder is:
    </p>
    <ul>
      <li><code>%LOCALAPPDATA%\Tonebench\issue-reports</code> on Windows;</li>
      <li><code>~/.local/share/Tonebench/issue-reports</code> on Linux;</li>
      <li><code>~/Library/Application Support/Tonebench/issue-reports</code> on macOS.</li>
    </ul>
    <p>
      The app keeps the <strong>newest five</strong> zips. When it builds a new one it deletes the older
      ones. They are only copies of files that still exist, and chasing one fault tends to produce
      several reports.
    </p>

    <h2>If the dialog shows a red message</h2>
    <p>The dialog names what it was trying to do. Three messages are worth knowing:</p>
    <ul>
      <li>
        The words "the Tonebench app is not answering". The message starts with what the dialog was doing:
        <strong>Could not read what can go into a report</strong>, <strong>Could not write the
        report</strong> or <strong>Could not open the reports folder</strong>. The app was probably closed,
        restarted or rebuilt while this page stayed open. Start the app again and reload the page.
      </li>
      <li>
        A message that carries the words from the app itself, with an error number. Keep that text. A
        developer needs it.
      </li>
      <li>A message that says the app refused the request. The app also gives its reason after the colon.</li>
    </ul>

    <h2>If you would rather do it by hand</h2>
    <p>Nothing here is magic. You can find every piece yourself:</p>
    <ul>
      <li>
        <strong>Configuration ▸ Diagnostics</strong> has an <strong>Open log folder</strong> button, an
        <strong>Open recordings folder</strong> button and an <strong>Open diagnostics folder</strong>
        button.
      </li>
      <li>The <strong>Screenshot</strong> button saves the chart.</li>
    </ul>
    <p>
      The report button exists for two reasons. Collecting the files by hand takes ten minutes. And the
      live state cannot be collected by hand at all once the moment has passed. That state is what was
      playing, which range was set and how many samples were dropped.
    </p>
  </div>
</template>
