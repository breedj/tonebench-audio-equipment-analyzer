/**
 * The generator output connection, client half. See `Tonebench.Device.OutputConnection` for the
 * whole of it: a QA40x output is a +/− pair, and with the connection set to balanced every level
 * means the voltage between the two legs, which each carry half of it — 6.02 dB more than OUT+ alone.
 *
 * The output range ladder the device reports is the register's, i.e. single-ended. Every panel's
 * level ceiling is the top of that ladder, so on a balanced output the ladder a *level* is judged
 * against is the reported one moved up by that 6.02 dB — which is all this module does. The
 * server's own ceiling (`DeviceSessionService.MaxGeneratorDbv`) is the same figure, so a panel
 * refuses exactly what a run would.
 */

/** How far a balanced output's ceiling sits above the single-ended one: 20·log10(2). */
export const BALANCED_GAIN_DB = 20 * Math.log10(2)

/**
 * The output ladder as a generator *level* is judged against it: the device's own ladder,
 * single-ended, or that ladder 6.02 dB higher on a balanced output. Passes null and undefined
 * through, which the ceiling checks read as "not known".
 */
export function generatorLevelRangesDbv(
  outputRangesDbv: readonly number[] | null | undefined,
  balanced: boolean,
): number[] | null | undefined {
  if (!outputRangesDbv) return outputRangesDbv as null | undefined
  return balanced ? outputRangesDbv.map((dbv) => dbv + BALANCED_GAIN_DB) : [...outputRangesDbv]
}

/** The status bar chip's text and its tooltip, one place so the two cannot disagree. */
export function outputConnectionLabel(balanced: boolean): { chip: string; title: string } {
  return balanced
    ? {
        chip: 'bal',
        title:
          'Balanced output: every generator level is the voltage between OUT+ and OUT−, each leg carrying half of it. Click to change.',
      }
    : {
        chip: 'unbal',
        title:
          'Unbalanced output: every generator level is the voltage on OUT+ alone. A DUT driven from both OUT+ and OUT− sees 6.02 dB more — set Balanced for that wiring. Click to change.',
      }
}
