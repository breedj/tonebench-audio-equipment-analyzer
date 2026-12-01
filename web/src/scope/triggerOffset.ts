/**
 * Where a trigger level sits against the trace on screen, which is not where its number says.
 *
 * <p><b>The trigger and the picture are in two frames.</b> The analyzer's scanner compares the
 * samples as the input delivered them, standing offset and all. The chart draws the record with
 * its own mean removed, because both inputs are AC-coupled and what is left of DC is the front
 * end's offset rather than anything the DUT did. So a level of 0 V fires where the drawn trace
 * reads <em>minus the removed mean</em>, and a line drawn at 0 V is in the wrong place by exactly
 * that much.</p>
 *
 * <p>Measured on a QA403 on 2026-12-01, 1 kHz in loopback, eight records each: the trace crossed
 * the trigger instant <b>4.57 mV</b> above the drawn level on the left input and <b>6.56 mV</b> on
 * the right, the same at 5 mV of level and at −46, −40 and −20 dBV of tone, with a spread of 2 µV.
 * Against a −46 dBV tone that is two thirds of its amplitude, and the 50 % button inherited the
 * same error in the other direction: it put the level in the middle of the <em>drawn</em> trace,
 * which is not the middle of the signal the trigger sees.</p>
 *
 * <p><b>The Level box stays in the analyzer's volts</b>, which is what the scanner compares and
 * what is stored and sent. What changes is the two conversions between that figure and the
 * picture: the line is drawn at <code>level − offset</code>, and a level read <em>off</em> the
 * picture — a drag, 50 %, Autoset — has the offset added back.</p>
 */
import type { ScopeRecordResponse, ScopeTriggerSource } from '../api/client'
import { triggerChannel } from './triggerSpec'

/**
 * The volts to add to a level read off the drawn trace to get the level the trigger compares —
 * the mean the display path removed from the trigger's own channel — or 0 where the two frames
 * are already one.
 *
 * <p>They are one in four cases, and each is 0 for its own reason rather than by default:</p>
 * <ul>
 *   <li><b>No record, or a record that does not say</b> — nothing has been removed from anything,
 *       and a stored response written before the figure existed draws its line where it always
 *       did.</li>
 *   <li><b>A rolling record</b>, which no trigger placed.</li>
 *   <li><b>The Math and Stimulus sources.</b> The stimulus trigger reads no level at all, and a
 *       math channel is not one input with one offset: the mean of <code>A × B</code> is not a
 *       function of the two means.</li>
 *   <li><b>LF reject on.</b> The scanner then reads a high-passed copy, which has no standing
 *       offset left in it, so the trigger and the picture already agree — and taking the mean off
 *       a second time would move the line by exactly the error this exists to remove.</li>
 * </ul>
 *
 * <p>It is the <b>whole record's</b> mean, so it does not change as a window is scrolled along the
 * record, and the zoomed slice and the overview of one capture carry the same figure.</p>
 */
export function triggerLevelOffsetV(
  record: ScopeRecordResponse | null | undefined,
  source: ScopeTriggerSource,
  lfReject: boolean,
): number {
  if (!record || record.rolled === true) return 0
  if (source !== 'ChannelA' && source !== 'ChannelB') return 0
  if (lfReject) return 0

  const channel = triggerChannel(source)
  const removed = record.channels.find((slice) => slice.channel === channel)?.removedMeanV
  return typeof removed === 'number' && Number.isFinite(removed) ? removed : 0
}

/** A trigger level, as a height on the drawn trace's own axis. */
export function levelOnTrace(levelV: number, offsetV: number): number {
  return levelV - finiteOrZero(offsetV)
}

/** A height read off the drawn trace's axis, as the trigger level that fires there. */
export function levelFromTrace(tracedV: number, offsetV: number): number {
  return tracedV + finiteOrZero(offsetV)
}

function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0
}
