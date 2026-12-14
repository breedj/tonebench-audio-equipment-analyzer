/**
 * Which measurement produced the live state each screen is showing.
 *
 * <p>A measurement's *settings* are per type and restored on selection (params_json, see
 * useProjects' `selectType`), and each kind's *runner* has its own store (see the header of
 * useFrequencyResponse.ts). What had no owner at all is the state a run leaves behind on screen,
 * and one of those is shared by every measurement in the app: the live FFT display — the spectrum,
 * the meters, the harmonics, the oscilloscope, the IMD/multitone tables, and the retained snapshot
 * on the server that <b>Save measurement result</b> reads. Every runner drives the same
 * `SpectrumPipeline`, so every run writes it, whatever kind it is.</p>
 *
 * <p>So a stepped-sine sweep left its last point's spectrum on the FFT analysis screen of an
 * unrelated FFT measurement: selecting that measurement re-applied its settings and its axis
 * ranges, and then drew the sweep's record inside them. Reported 2026-09-27. Worse than it looks,
 * because the server's retained snapshot goes with it — <b>Save</b> on that screen would have
 * stored the sweep's capture as the FFT measurement's result.</p>
 *
 * <p>The fix is an owner per live store rather than a blanket clear on every switch: a blanket clear
 * would throw away a five-minute sweep the moment its own measurement was clicked away from and
 * back, which is the far more common thing to do. A store is touched only when the measurement now
 * on screen is not the one that filled it.</p>
 *
 * <p><b>Touched, not discarded — every store is now <i>parked</i> under the measurement it belongs
 * to and handed back on return.</b> Discarding was the first answer and it was half right: the two
 * must not show each other's run, but throwing the first one's away to achieve that is the same
 * loss by another route, reported twice (the FFT display 2026-10-16, the sweeps 2026-10-17). The
 * FFT display is parked in App.vue's own `fftDisplays`; all eight runners are parked on the
 * <i>server</i>, because Save reads the runner and not the browser — see RunParking and
 * ThdSweepRunner.SwitchOwner. What is left here is the bookkeeping that decides when a switch has
 * to happen at all, plus the clear path, which no store reaches today and which a store added
 * later with no park of its own still gets.</p>
 *
 * <p>Pure, and therefore tested — nothing in App.vue is.</p>
 */

/**
 * The live stores a run fills. One per server-side runner, plus `fft` for the shared live display.
 *
 * <p>Only the FFT analysis screen *reads* `fft`, but every measurement *writes* it — one
 * `SpectrumPipeline`, one set of frames — which is why {@link claimLive} always takes it, including
 * for the kinds that never show it. (The sweep screens' own FFT and oscilloscope previews are not
 * this: they are drawn from each sweep point's stored preview, see SweepFftPreviewChart.)</p>
 */
export type LiveStore =
  | 'fft'
  | 'sweep'
  | 'imdSweep'
  | 'chirp'
  | 'stepped'
  | 'crosstalk'
  | 'impedance'
  | 'impulse'
  | 'outputImpedance'
  | 'scope'
  | 'potTracking'
  | 'monitor'
  | 'inputNoise'
  | 'cmrr'
  | 'wowFlutter'

/**
 * A project as the first half of an owner key: <b>which project file</b>, not which row.
 *
 * <p>The project <i>id</i> cannot do this job and quietly looked as though it could. A `.tbench`
 * holds exactly one `project` row and `project.id` is a plain `INTEGER PRIMARY KEY`, so in every
 * file ever created by this app it is <b>1</b> — which made "1:1" the first measurement of *every*
 * project. Measured 2026-10-18: run a chirp in project A's first measurement, open project B,
 * select its first measurement, and A's run came back and <b>saved into B</b>. That is precisely
 * the fault the owner key exists to stop, arriving through the key itself. (useProjects'
 * `refreshSession` had already met this: it compares the path as well as the id to decide whether
 * the project changed.)</p>
 *
 * <p><b>`createdUtc` rather than the path</b>, and that is a choice about what "the same project"
 * means. **Save As with results** is `BackupDatabase` plus a name/notes update
 * (`ProjectSessionService.SaveAsAsync`), so the `project` row — `created_utc` and all — survives
 * into the copy: the same measurements under the same ids, which should keep the runs they have on
 * screen, and with a path for a key they would not. Save As <i>without</i> results writes a fresh
 * row and fresh type ids, so it is a different project here too, which is what it is. Two projects
 * created in the same millisecond would collide — `TonebenchTimestamp` is `.fff` — and the only
 * consequence is the behaviour of the day before this, so it is not worth a stronger identity than
 * the data already carries.</p>
 */
export function projectOwnerKey(project: { id: number; createdUtc: string } | null | undefined): string | null {
  return project ? `${project.id}@${project.createdUtc}` : null
}

/**
 * Who a store's contents belong to: the project and the measurement type together, never the type
 * id alone. Type ids are per project (`measurement_type.id` is per `.tbench` file), so the first
 * measurement of every project is id 1 — and an owner recorded as "1" would make the previous
 * project's spectrum look like the new project's own, which is the one case this whole module
 * exists to stop.
 *
 * <p>The project half is {@link projectOwnerKey}'s string and not the row id, for the reason given
 * there. Nothing parses what comes out: the server holds it as an opaque label (see
 * `RunOwnerRequest`) and this module only ever compares two of them.</p>
 */
export function liveOwnerKey(projectKey: string | null, typeId: number | null): string | null {
  return projectKey === null || typeId === null ? null : `${projectKey}:${typeId}`
}

/**
 * The measurement type an owner key names, when the key is of `projectKey`'s project; null for any
 * other project's key or one that is not a key. The project half holds colons of its own (a
 * timestamp), so the type is what follows the project key, never what follows the last colon alone.
 */
export function typeIdOfOwner(owner: string | null | undefined, projectKey: string | null): number | null {
  if (!owner || projectKey === null || !owner.startsWith(`${projectKey}:`)) return null
  const rest = owner.slice(projectKey.length + 1)
  return /^\d+$/.test(rest) ? Number(rest) : null
}

/** Owner key per store, or absent for a store nothing has filled since the app started. */
export type LiveOwners = Partial<Record<LiveStore, string>>

/**
 * The store a kind's screen reads beyond the shared live display, or null for a kind that has no
 * runner of its own (FFT analysis, whose whole result <i>is</i> the live display).
 *
 * <p>Keyed on the same `kind` strings as `measurements/kinds.ts`; a new kind with a new runner needs
 * an arm here, or its screen keeps adopting whatever the previous measurement of its kind
 * measured.</p>
 */
export function liveStoreForKind(kind: string | null | undefined): LiveStore | null {
  switch (kind) {
    case 'ThdVsFrequency':
    case 'ThdVsAmplitude':
      return 'sweep'
    case 'ImdVsAmplitude':
      return 'imdSweep'
    case 'FrequencyResponse':
      return 'chirp'
    case 'SteppedResponse':
      return 'stepped'
    case 'Crosstalk':
      return 'crosstalk'
    case 'Impedance':
      return 'impedance'
    case 'ImpulseResponse':
      return 'impulse'
    case 'OutputImpedance':
      return 'outputImpedance'
    case 'Oscilloscope':
      return 'scope'
    case 'PotTracking':
      return 'potTracking'
    case 'Monitor':
      return 'monitor'
    case 'InputNoise':
      return 'inputNoise'
    case 'Cmrr':
      return 'cmrr'
    case 'WowFlutter':
      return 'wowFlutter'
    default:
      return null
  }
}

/**
 * The one store a kind's screen actually <i>draws</i> from: its own runner's, or — for FFT analysis,
 * whose result is the live display itself — `fft`.
 *
 * <p>Distinct from {@link liveStoreForKind}, and the distinction is the difference between reading
 * and writing. A stepped sweep <b>writes</b> the live display (claimLive takes `fft` for it) but
 * never shows it, so switching *to* a sweep screen must not discard it: run an FFT capture, glance
 * at a sweep's settings, come back — and clearing on the way out would have thrown the capture away
 * for a screen that could not have shown it. Measured 2026-09-27; that is exactly what the first cut
 * of this did.</p>
 */
export function liveScreenStore(kind: string | null | undefined): LiveStore {
  return liveStoreForKind(kind) ?? 'fft'
}

/**
 * Records that `owner` has just started a run into `store`. Takes `fft` as well, always, because the
 * run overwrites the live display whether its own screen shows it or not — which is also why a kind
 * with no runner of its own passes null and still claims something.
 *
 * <p>A null `owner` (no measurement open — nothing to save and nothing to switch away from) leaves
 * the map alone rather than stamping an owner no later switch can match.</p>
 */
export function claimLive(owners: LiveOwners, store: LiveStore | null, owner: string | null): LiveOwners {
  if (owner === null) return owners
  const next: LiveOwners = { ...owners, fft: owner }
  if (store !== null) next[store] = owner
  return next
}

/**
 * Of `stores`, the ones holding another measurement's state — what has to be discarded before
 * `owner`'s screen reads them.
 *
 * <p>A store with no owner is never foreign, and that is what keeps a reload mid-run re-attaching:
 * the run belongs to the server, this map does not survive the page, and an unowned store is adopted
 * exactly as it was before this existed.</p>
 */
export function foreignLiveStores(
  owners: LiveOwners,
  owner: string | null,
  stores: readonly (LiveStore | null)[],
): LiveStore[] {
  const out: LiveStore[] = []
  for (const store of stores) {
    if (store === null || out.includes(store)) continue
    const held = owners[store]
    if (held !== undefined && held !== owner) out.push(store)
  }
  return out
}

/**
 * Forgets every store held by one of `destroyed` — measurements that have stopped existing, which
 * today means a permanent delete from the trash.
 *
 * <p>By owner rather than by store, which is the difference from {@link releaseLive}: there a
 * known store is released whoever holds it, and here a known owner is released from whichever
 * stores hold it. A destroyed measurement may be in any of them, or in none.</p>
 */
export function releaseOwners(owners: LiveOwners, destroyed: readonly string[]): LiveOwners {
  const gone = new Set(destroyed)
  const next: LiveOwners = {}
  for (const [store, owner] of Object.entries(owners) as [LiveStore, string][]) {
    if (!gone.has(owner)) next[store] = owner
  }
  return next
}

/** Forgets the owners of the stores just discarded, so the next switch does not discard them twice. */
export function releaseLive(owners: LiveOwners, stores: readonly LiveStore[]): LiveOwners {
  if (stores.length === 0) return owners
  const next = { ...owners }
  for (const store of stores) delete next[store]
  return next
}
