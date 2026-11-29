/**
 * The column geometry the Harmonics and Other peaks tables share.
 *
 * <p>The two sit one above the other in the chart column and are read against each other — a line
 * in Other peaks is checked against the harmonic it is near — so their columns have to line up.
 * They did not: both tables were <c>w-full</c> with automatic layout, which sizes each column to
 * its own widest cell, and the two have different first columns ("Fundamental" against a rank of
 * 1 to 20). That alone put Frequency at 307 px in one table and 139 px in the other, with Level
 * and dBc out by a hundred pixels each. Reported from a bench 2026-11-29 in those words.</p>
 *
 * <p><b>Here rather than written twice</b>, because written twice is how they came to disagree in
 * the first place and nothing on screen says when they drift again. <c>peakTable.test.ts</c> reads
 * both components and fails if either stops using these.</p>
 */

/**
 * Fixed layout, so the columns are the declared widths rather than the content's.
 *
 * <p>The <c>min-w</c> is what keeps the wrapper's <c>overflow-x-auto</c> meaningful: under
 * <c>table-fixed</c> a column narrower than its content clips or wraps instead of pushing the
 * table wider, so without a floor a narrow rail would break "Fundamental" over two lines rather
 * than offering the scroll it already has.</p>
 */
export const PEAK_TABLE_CLASS = 'w-full min-w-[22rem] table-fixed text-left text-sm'

/**
 * One quarter each.
 *
 * <p>Equal quarters rather than widths fitted to the content: the widest cell in each column is
 * within a few characters of the others ("Fundamental", "12001.5 Hz", "-154.52 dBV", "-148.5 dB"),
 * so fitting them would buy a few pixels and give two numbers to keep in step instead of one. At
 * the narrowest the floor above allows, a quarter is 88 px, which still holds "Fundamental".</p>
 */
export const PEAK_TABLE_COLUMN_CLASS = 'w-1/4'
