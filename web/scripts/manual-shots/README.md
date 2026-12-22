# Capturing the manual's screenshots

Every screenshot in `src/manual/images/` was taken from the running app on the built-in simulator,
by these scripts, so they can be taken again when the screen changes.

## What you need

- The simulator backend on :8399 (`dotnet run --project src/Tonebench.App -- --no-browser --simulate`) and the
  Vite dev server on :5173 (`npm run dev`).
- `playwright-core`, **not** a dependency of the app: `npm install --no-save playwright-core` in this folder's
  parent (it downloads no browser). The scripts drive the installed Microsoft Edge; the path is in `lib.mjs`.
- Windows paths for the demo project (`C:/Users/Public/Tonebench demo`) and for Edge. Change them in
  `lib.mjs` and `seed.mjs` elsewhere.

## How

1. `sh prep.sh` puts the backend in the starting state: external gain 0 dB, no pinned panels, the sidebar pinned, and
   the demo project "Bench demo" with two saved FFT results.
2. Run the script that makes the shot you need (`node ui-b.mjs` ...). Captures go to `out/`, as palette PNGs.
   `node montage.mjs sheet name1 name2` builds one sheet to look at several at once.
3. Copy the ones you want into `src/manual/images/` and declare their size on the page's `<ManualShot>`.
   `manualShot.test.ts` checks the declared size, the 1024 px minimum and that every file is shown.

## Rules the pictures follow

- Light theme only. `ui-dark` is the one dark picture, in the user-interface page.
- At least 1024 px wide: crop a wide region, not a tight one. `lib.mjs` refuses a narrower crop.
- Taken at 1600x900 (1280x800 for dialogs) with the English locale, so dates read the same on every machine.
- Nothing personal in a picture: the demo project lives under `C:/Users/Public`.

## Capture scripts per page (`m-*.mjs`)

Every measurement page has its own capture script(s), named `m-<page>*.mjs`, which write to `out/`; the shots on
the pages are copies of those outputs in `src/manual/images/`. They were written so they can be run again when a
screen changes.

- `lib.mjs` is shared. `launch()` takes a lock (`.lock`, holding the process id) so only one script drives the
  simulator at a time; it waits while another script is running and ignores a lock whose process has gone.
  `launch({ reset: true })` also puts the simulator and the demo project "Bench demo" back in a known state.
  Always `await browser.close()` so the lock is released.
- Some scripts import real LTspice files. The originals are in `docs/ltspice` (outside the repository); the scripts
  expect copies in `C:/Users/Public/Tonebench demo/simulations/` and `amplifier-ac.raw` next to the demo project.
  `Modelled driver.raw` is written by `m-impedance-makeraw.mjs` from a closed-form solution, not by LTspice.
- Never press "Replace global calibration" in a capture: it overwrites the stored calibration.

## The six Measurements tabs of 2026-12-16 (`m-tab-*.mjs`)

`m-tab-cmrr`, `-input-noise`, `-monitor`, `-pot`, `-crosstalk` and `-output-impedance` each take the drawer's
Measurements tab, from the tab bar to the foot of the panel, through `tab-lib.mjs` (which waits for the drawer
to stop moving and crops to the viewport it was launched with: a tall panel needs `launch({ height })`).
`TABS="m-tab-pot m-tab-crosstalk" sh run-tabs.sh` runs a few in turn, about 15 minutes for all six; `DARK=1` on
`m-tab-pot` and `LIMIT_ONLY=1` on `m-tab-output-impedance` are for looking and for one state only. Kill nothing
half way: a run left waiting in the app keeps the demo project open and the next `launch({ reset: true })`
fails with EPERM until it is cancelled (`POST /api/<kind>/cancel`).

## The L and R buttons (`m-lr-buttons.mjs`)

The ten panel pictures that show those buttons, under the manual's own names: `node m-lr-buttons.mjs thd cmrr`
takes some, no arguments all of them (about 5 minutes, `monitor` holding a 2.5-minute run).

## The microphone page (`ui-microphone.mjs`)

Imports the two example files from `testbench/microphone/`, assigns the first to the left input, and takes the Mic
chip with its popover open (`ui-microphone-chip`) and the library dialog (`ui-microphone-dialog`). It deletes both
microphones again at the end, and `resetBench` also clears the library and switches correction off, so no capture
inherits a microphone. Run it from PowerShell if a sandbox refuses the Bash tool a connection to :8399.
