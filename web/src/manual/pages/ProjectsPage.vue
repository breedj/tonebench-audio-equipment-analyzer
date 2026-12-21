<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// What the Project menu does, grouped the way the menu draws its dividers.
const menuMap = `flowchart TD
  M["Project menu"] --> F["File: New, Open, Save, Save As, Properties"]
  M --> W["Work: Run measurements, Report"]
  M --> T["Transfer: Export, Import, Backups"]
  M --> E["End: Delete, Close"]`

// The choice the Export and Import dialogs offer for each measurement whose name is already taken.
const nameClash = `flowchart TD
  A["A ticked measurement has a name the other project already uses"] --> B{"Which choice is set on its row?"}
  B -->|Keep both| C["Copied under a new name, for example Amp 1 kHz (2)"]
  B -->|Merge into it| D{"Same kind of measurement?"}
  D -->|Yes| E["Its results are added. Settings and notes stay as they were"]
  D -->|No| F["Refused. Choose Keep both or Skip"]
  B -->|Skip| G["Left out"]`
</script>

<template>
  <div>
    <h1>Projects</h1>

    <p>
      A project is a file. It holds the work for one amplifier, one loudspeaker or one investigation. That
      means the measurements you set up, the results you keep and the notes you write. All of it lives in a
      single <code>.tbench</code> file. You name the file and choose where it goes, as you do with a document.
      Copy it, back it up, move it to another computer, or keep it next to the schematic. The file is the
      project.
    </p>
    <p>
      Inside, the file is an ordinary SQLite database (a common single-file database format). Two things are
      <em>not</em> in it, because they describe this bench and not your work. They are the impedance fixture
      calibration and the loopback calibrations of the impulse response. The app keeps them in its own settings
      on this computer. A project file opened on another computer therefore never corrects that computer's
      measurements with this computer's numbers.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Project</td><td>One <code>.tbench</code> file with your measurements, results and notes.</td></tr>
        <tr>
          <td>Measurement</td>
          <td>One entry in the list on the left. It has its own settings. It can have saved results.</td>
        </tr>
        <tr><td>Result</td><td>A saved capture or sweep. Results appear in the History tab.</td></tr>
        <tr>
          <td>Merge</td>
          <td>Add the results of one measurement to a measurement of the same name that already exists.</td>
        </tr>
        <tr>
          <td>Checkpoint</td>
          <td>
            A final tidy-up that writes all pending changes into the one project file.
            Export does it for you.
          </td>
        </tr>
        <tr>
          <td>Network share</td>
          <td>A folder on another computer that you reach over the network (SMB or NFS).</td>
        </tr>
      </tbody>
    </table>

    <h2>The welcome screen</h2>
    <p>
      The app starts on the welcome screen while no project is open.
    </p>
    <ManualShot
      shot="ui-welcome"
      :width="1280"
      :height="800"
      alt="The welcome screen: three cards for New project, Open project and Manual, a strip that offers the simple guide, and a list of three recent projects, one marked file not found."
      caption="The welcome screen with three recent projects. The last one's file is gone."
    />
    <ul>
      <li>
        <strong>New project…</strong> and <strong>Open project…</strong> do what the Project menu items
        <strong>New…</strong> and <strong>Open…</strong> do. They are described below.
      </li>
      <li><strong>Manual</strong> opens this manual at this page.</li>
      <li>
        The strip <strong>New to audio measurement?</strong> has a button <strong>Start the simple guide</strong>.
        It opens the simple guide, the short plain-language edition of this manual. Start there if you have
        never measured audio gear.
      </li>
      <li>
        <strong>Recent projects</strong> lists the ten project files you opened most recently. Each row shows when
        you opened it last. Click a row to open that project.
      </li>
      <li>
        A file that has been moved, renamed or deleted is greyed out and struck through. It says
        <strong>file not found</strong>.
      </li>
      <li>
        The ✕ beside an entry asks what to do. <strong>Remove from list</strong> takes it off the list and leaves
        the file alone. It is the default, so <kbd>Enter</kbd> picks it. <strong>Delete file</strong> deletes the
        project file as well. When automatic backups are on, a copy goes into the backups first, so you can get it
        back from <strong>Project ▸ Backups…</strong>.
      </li>
      <li>
        An entry marked <strong>file not found</strong> is only taken off the list, with no question. A file on a
        drive that is unplugged right now is not gone, so the app never deletes anything for that entry.
      </li>
    </ul>
    <p>
      <strong>Show welcome page on startup</strong> is ticked by default. It is the same setting as on the General
      tab of the
      <button type="button" class="manual-link" @click="showPage('settings')">Configuration</button>
      dialog. Untick it, and the app opens the project that was open last time straight away. If that file no
      longer exists, the app falls back to the welcome screen.
    </p>
    <p>
      The status bar and the Configuration dialog also work on the welcome screen. You can connect the analyzer,
      or choose a simulator, before you open any project.
    </p>

    <h2>The Project menu</h2>
    <p>
      The <strong>Project</strong> button is at the top left of the header. It opens a menu. While a project is
      open, its name appears beside the button and in the browser tab. Items that need an open project are grey
      while there is none. For the other header buttons, see
      <button type="button" class="manual-link" @click="showPage('user-interface')">The user interface</button>.
    </p>
    <ManualShot
      shot="ui-project-menu"
      :width="1030"
      :height="480"
      alt="The Project menu open under the header, listing New, Open, Save, Save As, Properties, Run measurements, Report, Export, Import, Delete and Close."
      caption="The Project menu. Thin lines separate Report, Export and Delete from the items above them."
    />
    <ManualDiagram
      :chart="menuMap"
      label="The Project menu in four groups"
      caption="The menu draws a line above Export… and above Delete. The groups follow those lines."
    />

    <h3>Every item</h3>
    <ul>
      <li>
        <strong>New…</strong> opens the <strong>New project</strong> dialog. See below.
      </li>
      <li>
        <strong>Open…</strong> opens the file dialog. See below.
      </li>
      <li>
        <strong>Save</strong> saves every changed measurement in the project at once. It is grey unless something
        is unsaved. <kbd>Ctrl</kbd>+<kbd>S</kbd> does the same. Results are saved the moment you save them. Save
        is about the measurements' settings and notes. See
        <button type="button" class="manual-link" @click="showPage('saving')">Projects, saving and history</button>.
      </li>
      <li>
        <strong>Save As…</strong> writes the project to a new file and carries on in the copy. The original stays
        exactly as it was. See below.
      </li>
      <li>
        <strong>Properties…</strong> renames the project or edits its description. The welcome screen, the browser
        tab and the title page of a project report show the name. The name of the file does not change.
      </li>
      <li>
        <strong>Run measurements…</strong> opens the run list. The run list runs a selection of this project's
        measurements one after another and saves each result. See
        <button type="button" class="manual-link" @click="showPage('run-list')">Run list</button>.
      </li>
      <li>
        <strong>Report…</strong> makes the PDF report of the whole project. See
        <button type="button" class="manual-link" @click="showPage('saving')">Projects, saving and history</button>.
      </li>
      <li>
        <strong>Export…</strong> writes measurements and their saved results into another project file. Use it to
        send or copy them. See <strong>Sending measurements to someone</strong> below.
      </li>
      <li>
        <strong>Import…</strong> reads another project file. It copies measurements from that file into this
        project.
      </li>
      <li>
        <strong>Backups…</strong> lists the copies the app makes of each project when you open it. You can
        restore one, make one now, or change how many are kept. This item works with no project open too. See
        <strong>Automatic backups</strong> below.
      </li>
      <li>
        <strong>Delete</strong> closes the project and deletes its file. A confirmation names the file first.
        Every measurement and result in it goes too, including anything in its trash. The trash lives inside the
        project file, so deleting the file is not the same as deleting one measurement.
        <strong>The file does not go to a recycle bin.</strong> The project's automatic backups are kept, so the
        confirmation says how many there are. Without any, Delete cannot be undone.
      </li>
      <li>
        <strong>Close</strong> closes the project and returns to the welcome screen.
      </li>
    </ul>
    <p>
      A menu item is also grey while the app is busy with a project request. Wait a moment and try again.
    </p>

    <h3>Using the menu from the keyboard</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Key</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Tab to the Project button, then <kbd>↓</kbd></td>
          <td>Opens the menu on its first item that you can use.</td>
        </tr>
        <tr><td><kbd>↑</kbd> on the Project button</td><td>Opens the menu on its last usable item.</td></tr>
        <tr>
          <td><kbd>↓</kbd> and <kbd>↑</kbd> in the menu</td>
          <td>Move to the next or previous item. Grey items are skipped. The list wraps round at the ends.</td>
        </tr>
        <tr><td><kbd>Home</kbd> and <kbd>End</kbd></td><td>Jump to the first or last usable item.</td></tr>
        <tr><td><kbd>Enter</kbd> or <kbd>Space</kbd></td><td>Runs the highlighted item.</td></tr>
        <tr><td><kbd>Esc</kbd></td><td>Closes the menu and puts focus back on the Project button.</td></tr>
        <tr>
          <td><kbd>Tab</kbd>, or a click anywhere else</td>
          <td>Closes the menu.</td>
        </tr>
        <tr>
          <td><kbd>Ctrl</kbd>+<kbd>S</kbd></td>
          <td>
            Runs <strong>Save</strong> from anywhere in the app. It works only when a project is open and
            something is unsaved.
          </td>
        </tr>
      </tbody>
    </table>
    <div class="manual-note">
      <p>
        <kbd>Ctrl</kbd>+<kbd>N</kbd> and <kbd>Ctrl</kbd>+<kbd>O</kbd> do nothing in the app. Your browser owns
        those keys, and a page can only sometimes take them over. Use the menu instead.
      </p>
    </div>

    <h3>New…</h3>
    <p>The <strong>New project</strong> dialog has three fields.</p>
    <ul>
      <li><strong>Name</strong> is required.</li>
      <li><strong>Description</strong> is optional.</li>
      <li>
        <strong>File location</strong> is where the file goes. It follows the name until you edit it or press
        <strong>Browse…</strong>. The app builds it from its projects folder, then the name as a file name.
      </li>
    </ul>
    <p>
      The projects folder is <code>Documents\Tonebench Projects</code> on Windows. On macOS and Linux it is
      <code>~/Documents/Tonebench Projects</code>. The app creates the folder the first time a project is saved
      into it.
    </p>
    <p>
      The app adds <code>.tbench</code> if you leave it off. If a project file with that name is already in that
      folder, the app asks whether to replace it. <strong>Replace</strong> deletes the old project and every
      measurement in it. When automatic backups are on, a copy of the old file goes into the backups first. The app
      never replaces the project you have open, or a file that is not a Tonebench project. The <strong>Create</strong> button stays grey until the dialog has a name and
      an absolute path (one that starts at a drive or at <code>/</code>). A line beside the buttons says what is
      missing.
    </p>

    <h3>Open…</h3>
    <p>
      <strong>Open…</strong> shows the file dialog, titled <strong>Open project</strong>. It starts in the folder
      you used for projects last time. The first time, that is the projects folder.
    </p>
    <ol>
      <li>
        Use the buttons along the top to jump to a place. On Windows they are <strong>Tonebench Projects</strong>,
        <strong>Documents</strong>, <strong>Home</strong> and each drive. On Linux and macOS you also get
        <strong>/</strong>.
      </li>
      <li>Press <strong>↑</strong> to go up one folder.</li>
      <li>
        Or type or paste a path in the path box. Press <kbd>Enter</kbd>. A folder path lists that folder. A file
        path opens that file.
      </li>
      <li>
        Double-click a project file, or select it and press <strong>Open</strong>.
      </li>
    </ol>
    <p>The list shows project files only.</p>

    <h3>Save As…</h3>
    <p>
      The dialog is titled <strong>Save project as…</strong>. It starts with the current name and description. The
      location starts empty on purpose, because you choose where the copy goes. It cannot be the file you have
      open. The app saves changed measurements first, so the copy is what you see on screen. If a project file is
      already at that location, the app asks before it replaces it, the same as <strong>New…</strong> does.
    </p>
    <p>
      <strong>Include results</strong> is ticked by default. Ticked, the app copies the whole file, stored results
      and all. Unticked, the new file holds the measurements and their settings only. That makes a good template
      for a second unit of the same design.
    </p>

    <h3>Properties…</h3>
    <p>
      The dialog is titled <strong>Project properties</strong>. It has a <strong>Name</strong> and a
      <strong>Description</strong> and no file location.
    </p>

    <h3>When a measurement is running</h3>
    <p>
      New, Open and Close ask first when the open measurement has unsaved changes. Save As saves them first.
      Delete always asks you to confirm. Each of them also tells a running measurement to stop.
    </p>
    <p>
      <strong>You cannot open, create, close or delete a project while a sweep or an acquisition is running. The
      app refuses with a message. Stop the measurement, then try again.</strong>
    </p>

    <h2>Sending measurements to someone</h2>
    <p>
      <strong>Export…</strong> takes the measurements you tick. You can send all of their saved results, some of
      them, or none. It writes them into another project file. That file is an ordinary <code>.tbench</code>
      project. The person who gets it can open it from their own Project menu. They can also import from it into a
      project they already have. There is no separate transfer format to learn.
    </p>
    <p>
      Nothing is left beside the file. The app checkpoints it on the way out, so the one file is complete. It is
      safe to attach to an e-mail.
    </p>

    <h3>Export…</h3>
    <p>The dialog is titled <strong>Export measurements</strong>.</p>
    <ol>
      <li>
        Press <strong>Choose file…</strong> and pick the destination. Later the button reads
        <strong>Change…</strong>.
      </li>
      <li>
        Tick the measurements to send. Each row shows how large it is. The footer shows the total.
        <strong>Select all</strong> and <strong>None</strong> tick or clear everything.
      </li>
      <li>
        Under a measurement, tick the saved results to send. Tick none, and the measurement takes its settings and
        notes alone. That is the same as <strong>Save As…</strong> without results, for one measurement.
      </li>
      <li>Press <strong>Export</strong>. A message says what was copied. Press <strong>Close</strong>.</li>
    </ol>
    <p>
      The destination can be a new file or a file that already exists.
    </p>
    <ul>
      <li>
        A <strong>new</strong> file asks for a project name and a description. They are filled in from the project
        you export from. The dialog says that a new project file will be created.
      </li>
      <li>
        An <strong>existing</strong> file is <em>appended to</em>. It keeps its own name and description. One file
        can collect measurements from several sessions this way. The dialog says how many measurements it already
        holds.
      </li>
    </ul>
    <p>
      <strong>Check the total before you mail the file.</strong> A measurement that holds simulation samples can run
      to hundreds of megabytes. Above 100 MB the dialog warns you. The copy can take a minute. The window will not
      respond while it runs.
    </p>
    <p>
      A measurement from a newer version of Tonebench has a kind this build does not know. Its row says so, and
      you cannot tick it.
    </p>

    <h3>Import…</h3>
    <p>
      <strong>Import…</strong> goes the other way. The dialog is titled <strong>Import measurements</strong>. Press
      <strong>Choose file…</strong> and pick a project file. The dialog lists what is inside without opening it as
      your project. Tick what you want, then press <strong>Import</strong>. The imported measurements appear in the
      sidebar, with their results in History. Nothing that was already there changes.
    </p>
    <p>
      The app only reads the file. It never writes to it. This holds for a read-only file and for a file taken
      straight out of a running app. The app reads such a file through a copy of itself. A file written by an
      older version is brought up to date in that copy. The file you were sent stays exactly as it arrived.
    </p>
    <p>
      <strong>A file written by a newer version is refused.</strong> The message names both versions. That file
      could hold measurements this build does not understand.
    </p>
    <p>
      Neither Export nor Import switches you to another file. Both leave the open project open. This differs from
      <strong>Save As…</strong>. <strong>The app refuses both while a measurement is running.</strong>
    </p>

    <h3>When a name is already taken</h3>
    <p>
      Sometimes an incoming measurement has a name that the other project already uses. Its row then shows
      <strong>name already here</strong> and three choices. The choice is per measurement. Two benches' versions of
      one test want merging. Two unrelated measurements that happen to share a name do not.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Choice</th><th>What happens</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Keep both</strong> (the default)</td>
          <td>
            The measurement comes in under a suffixed name, such as “Amp 1 kHz (2)”. Nothing already there is
            touched.
          </td>
        </tr>
        <tr>
          <td><strong>Merge into it</strong></td>
          <td>
            The incoming results go under the measurement of that name that you already have. Use this when it is
            the same test from another bench. The measurement's own settings and notes stay as they were. Only
            results are added.
          </td>
        </tr>
        <tr><td><strong>Skip</strong></td><td>The app leaves the measurement out.</td></tr>
      </tbody>
    </table>
    <p>
      <strong>A merge is refused when the two measurements are different kinds.</strong> The row says
      <em>cannot merge</em> and names the other kind. Choose Keep both or Skip instead.
    </p>
    <p>
      The Export and Import buttons stay grey, and a line in the footer says why. They wait until you choose a
      file and tick a measurement. They also wait while a merge is refused, or while every ticked measurement is
      set to Skip.
    </p>
    <ManualDiagram
      :chart="nameClash"
      label="The name-clash choices"
      caption="What happens to one ticked measurement whose name the other project already uses."
    />

    <h3>What does not travel with a measurement</h3>
    <p>Two things describe the bench and not the measurement, so they stay behind.</p>
    <ul>
      <li>
        An impulse-response measurement's <strong>loopback calibration</strong> lives in this app's own settings,
        not in the project file. An imported measurement has none selected, and the dialog says so. Pick one before
        you run it again. Its stored results are not affected. They were corrected before they were saved.
      </li>
      <li>
        A <strong>user noise-weighting</strong> curve is referenced by slot. A measurement set up for “User 1” uses
        whatever is in that slot on this computer.
      </li>
    </ul>

    <h2>Automatic backups</h2>
    <p>
      Each time you open a project, the app first copies its file, if the file changed since the last copy. Opening
      an unchanged project again makes no new copy, so the copies you have are all different. The copy is made
      before anything else touches the file. That includes bringing a file from an older version of the app up to
      date, so you can always go back to the file as it was.
    </p>
    <ul>
      <li>
        The copies go in the app's own folder, not next to the project: <code>%LOCALAPPDATA%\Tonebench\backups</code>
        on Windows, <code>~/.local/share/Tonebench/backups</code> on Linux and
        <code>~/Library/Application Support/Tonebench/backups</code> on macOS. Each project has a folder of its own
        there. A project in a synced folder (OneDrive, Nextcloud) therefore does not get its copies uploaded beside
        it.
      </li>
      <li>
        The newest 10 copies of each project are kept. The oldest goes when a new one arrives. You can change the
        number in <strong>Project ▸ Backups…</strong>, from 1 to 100, or switch the copies off there.
      </li>
      <li>
        A file that fails the integrity check when it is opened is not copied. A damaged copy would push a good one
        out of the set, so the earlier copies are kept as they are.
      </li>
      <li>
        Deleting a project does not delete its copies. They are listed under <strong>Projects</strong> in the
        Backups dialog, marked <strong>file gone</strong>.
      </li>
    </ul>

    <h3>The Backups dialog</h3>
    <p>
      <strong>Project ▸ Backups…</strong> shows the open project's copies first, newest at the top, with the date
      and size of each. Copies of other projects are listed below it. Click a project's name to see its copies.
    </p>
    <ul>
      <li>
        <strong>Back up now</strong> copies the open project at once, even if it did not change. Use it before
        something you are not sure about, such as a large import.
      </li>
      <li>
        <strong>Restore…</strong> asks for a new file name, writes the copy there and opens it. The name suggested
        is the project's own name with the copy's date, in the project's own folder. The original project file is
        not touched, and neither is the copy in the backups folder. If the restored file is the one you want to keep,
        close it and swap the files yourself.
      </li>
      <li>
        <strong>Open folder</strong> shows the backups folder in the file manager.
      </li>
    </ul>
    <p>
      A copy cannot be opened from <strong>Open…</strong> directly; the app refuses it and points you to Restore.
      Opened in place, the copy itself would change, and it could later be removed as one of the oldest while it was
      open.
    </p>

    <h2>What can be opened</h2>
    <p>
      You can open any file made by <strong>New…</strong> or <strong>Save As…</strong>, on any computer.
    </p>
    <ul>
      <li>
        A file written by an older version of the app is brought up to date when you open it. So opening is a
        write. A read-only file, or a file on a read-only disc, fails with a message that says so.
      </li>
      <li>
        A file that is not one of this app's databases is refused. The app does not touch it.
      </li>
    </ul>
    <p>
      Project files written before the app was renamed end in <code>.qa403</code> and not <code>.tbench</code>. The
      Open dialog lists both, and both open normally. The app recognises a project file by what is inside it, not
      by its name. Saving keeps a file's own extension, so an existing <code>.qa403</code> project stays as it is.
      Use <strong>Save As…</strong> if you want the new extension.
    </p>
    <p>
      Before projects were one file each, every project lived together in one database. It was called
      <code>qa403.db</code>. It sits in <code>%LOCALAPPDATA%\Qa403</code> on Windows and in
      <code>~/.local/share/Qa403</code> on Linux. That is the folder the app used under its old name. The app
      leaves the file where it is.
    </p>
    <ul>
      <li>
        If it holds a single project, it opens like any other. Type its path into the Open dialog's path box,
        because the list shows project files and not databases. From then on it is a project file with an old
        name.
      </li>
      <li>
        If it holds several projects, the app refuses it with a message that names them. A project file holds one
        project.
      </li>
    </ul>

    <h2>Where to keep the files</h2>
    <div class="manual-warning">
      <p>
        <strong>Keep project files on a local disk, never on a network share.</strong> The app writes a project
        file in SQLite's write-ahead mode. That mode needs shared memory, which network file systems (SMB shares,
        NFS) do not provide reliably. <strong>An ordinary save to a share can corrupt the file.</strong> Work on a
        local copy. Copy it to the share afterwards, or let a sync program do that. Open the file in only one app
        at a time, for the same reason.
      </p>
    </div>
  </div>
</template>
