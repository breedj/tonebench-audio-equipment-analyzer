/**
 * <p><b>The lines ruled along a 3D surface's cell edges, and which of them are drawn.</b></p>
 *
 * <p>It was one checkbox until 2026-11-01, when Joost asked for two — <em>"one for the frequency
 * mesh lines and one for the time/periods mesh lines. I like to see them separately"</em> — and the
 * two halves really do say different things. The lines running <b>along the frequency axis</b> are
 * one curve per slice: the spectrum at that moment, which is the shape a waterfall is read for. The
 * lines running <b>along the time axis</b> are one rake per frequency column: how that frequency
 * decays. Ruling both at once is a mesh, and on a cumulative spectral decay's twenty-odd thousand
 * cells it is a wash; ruling one is a picture.</p>
 *
 * <p>The 3D chart rules the edges of its cells along whichever of its two floor axes is asked for
 * (see <c>DecayGlScene.setMesh</c>). Which <em>quantity</em> each axis carries is the view's
 * business and is answered by <c>decayMeshAxes</c> in <c>measurements/decay3d.ts</c>, because
 * either floor axis can be the frequency one.</p>
 */

/** Which directions are ruled, and in what ink. Both false is no mesh at all. */
export interface SurfaceMesh {
  /** Rule along the chart's x (across) axis — the edges at constant y. */
  alongX: boolean
  /** Rule along the chart's y (depth) axis — the edges at constant x. */
  alongY: boolean
  /** The ink those lines take; see {@link MESH_LINE_COLOR}. */
  color: string
}

/**
 * <p><b>White, in both themes.</b> A mesh line is drawn on saturated palette colour rather than on
 * the page, so it does not follow the page the way an axis label does — which is the rule
 * <c>DecaySurfaceChart</c>'s filled stack has carried since 2026-10-25, and this is the same ink
 * for the same reason.</p>
 *
 * <p><b>It took until 2026-11-01 to reach the 3D chart</b>, where the mesh had been nailed to the
 * axis ink: the library the chart was then drawn with (vis-graph3d) stroked each cell in its axis
 * colour, so the two could not be told apart. A dark ink is right for a tick
 * label on a light page and wrong for a line on Jet's dark blue floor, which is how it was reported
 * — <em>"black is hard to see on the dark blue"</em>. Drawing the lines ourselves is what separates
 * them, so the labels keep their own ink in either theme and on a light export.</p>
 *
 * <p>What it costs is the top of the <c>Hot</c> ramp and the light end of <c>Grey</c>, where white
 * on near-white is faint. That is true of the flat chart's curves too, and one ink that is right
 * nearly everywhere beats a mesh whose colour changes with the palette.</p>
 */
export const MESH_LINE_COLOR = '#ffffff'
