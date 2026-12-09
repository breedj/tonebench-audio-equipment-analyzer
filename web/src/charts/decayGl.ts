import * as THREE from 'three'
import type { DecayPointCloud, DecayRgb } from '../measurements/decay3d'
import type { SurfaceMesh } from './surfaceMesh'
import type { DecayAxisPlan, DecayAxisRanges, Vec3 } from './decayGlAxes'

/**
 * <p>The decay surface on WebGL, through three.js — what `DecaySurface3dChart` draws with since
 * 2026-12-09, when it replaced vis-graph3d. That library painted every cell on a 2D canvas in a
 * depth-sorted loop, 50–300 ms a frame at a burst decay's 18 000 cells, so a drag stuttered at a
 * handful of frames a second; here a frame is well under a millisecond of script plus the GPU's
 * own time, and a drag follows the pointer.</p>
 *
 * <p><b>The picture is the old one's, by construction rather than by eye.</b> The geometry is
 * vis-graph3d's: a floor of 1 × 1 whatever the two axes' ranges (keepAspectRatio off), a height of
 * `verticalRatio`, a parallel projection whose visible width is the camera's arm, the arm placed by
 * the library's own `Camera.calculateCameraOrientation`, and the Move sliders' centre being where
 * the box's middle lands. The shading is its `showShadow` term, `(1 + cos θ) / 2` with θ the angle
 * between a cell's normal and the line of sight, one value per cell. The colour of every pixel is
 * the palette at that pixel's own level — interpolated across the cell, which the old chart
 * approximated with one linear gradient a cell — and the grid and axes are drawn <em>under</em>
 * the surface, as the old chart painted them first.</p>
 */

/** The camera, as the panel's three view sliders give it and as a drag moves it. */
export interface DecayGlCamera {
  /** Radians, right round the circle. */
  horizontal: number
  /** Radians, 0 at the horizon to π/2 straight down. */
  vertical: number
  /** The arm, 0.71 to 5: the visible width, so the drawn size goes as its reciprocal. */
  distance: number
}

/** Where the box sits and how tall it is. */
export interface DecayGlLayout {
  /** Where the box's middle lands, as fractions of the canvas width and height from the top left. */
  centerX: number
  centerY: number
  /** The box's height against its 1 × 1 floor (decayVerticalRatio). */
  verticalRatio: number
}

export interface DecayGlInks {
  /** The palette, foot of the scale (0) to the top (1), 0–255 RGB. */
  colourAt: (fraction: number) => DecayRgb
  back: string
  ink: string
  grid: string
}

const VERTEX = /* glsl */ `
  attribute float level;
  varying float vLevel;
  varying float vShade;
  void main() {
    vLevel = level;
    // The cell's normal towards the camera: the camera looks down its own -z, so a face seen
    // head-on has a view-space normal of (0, 0, 1). One value a cell, every vertex of a cell
    // carrying that cell's normal.
    vec3 n = normalize(normalMatrix * normal);
    vShade = (1.0 + n.z) * 0.5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FRAGMENT = /* glsl */ `
  uniform sampler2D lut;
  varying float vLevel;
  varying float vShade;
  void main() {
    vec3 colour = texture2D(lut, vec2(clamp(vLevel, 0.0, 1.0), 0.5)).rgb;
    gl_FragColor = vec4(colour * vShade, 1.0);
  }
`

/** The data's box: what the floor and the height axis span, in the data's own units. */
function rangesOf(cloud: DecayPointCloud, rangeDb: number): DecayAxisRanges {
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity
  for (const p of cloud.points) {
    if (p.x < xMin) xMin = p.x
    if (p.x > xMax) xMax = p.x
    if (p.y < yMin) yMin = p.y
    if (p.y > yMax) yMax = p.y
  }
  return { x: { min: xMin, max: xMax }, y: { min: yMin, max: yMax }, z: { min: -Math.abs(rangeDb), max: 0 } }
}

export class DecayGlScene {
  readonly renderer: THREE.WebGLRenderer
  readonly canvas: HTMLCanvasElement
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 100)
  /** Everything in data space, mapped to the unit box and scaled to `verticalRatio` in z. */
  private readonly content = new THREE.Group()
  private surface: THREE.Mesh | null = null
  private meshLines: THREE.LineSegments | null = null
  private axisLines: THREE.Group | null = null
  private lut: THREE.DataTexture | null = null
  /** For each vertex of the surface, which point of the cloud it is. */
  private vertexPoint: Int32Array = new Int32Array(0)
  private positions: Float32Array = new Float32Array(0)
  private grid: { rows: number; cols: number; index: Int32Array } = { rows: 0, cols: 0, index: new Int32Array(0) }
  private ranges: DecayAxisRanges = { x: { min: 0, max: 1 }, y: { min: 0, max: 1 }, z: { min: -1, max: 0 } }
  private width = 1
  private height = 1
  private view: DecayGlCamera = { horizontal: 1, vertical: 0.5, distance: 1.7 }
  private layout: DecayGlLayout = { centerX: 0.5, centerY: 0.5, verticalRatio: 0.5 }
  private readonly raycaster = new THREE.Raycaster()

  /**
   * @param preserve Keep the drawn frame readable after the call that drew it — for an export,
   *   which copies it onto a 2D canvas. Costs a copy a frame, so the live chart leaves it off.
   */
  constructor(canvas: HTMLCanvasElement, options: { preserve?: boolean; pixelRatio?: number } = {}) {
    this.canvas = canvas
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: options.preserve ?? false })
    this.renderer.setPixelRatio(options.pixelRatio ?? (window.devicePixelRatio || 1))
    this.scene.add(this.content)
  }

  get dataRanges(): DecayAxisRanges {
    return this.ranges
  }

  /** The surface, from the point cloud `decayPoints` builds. An empty cloud draws nothing. */
  setSurface(cloud: DecayPointCloud, rangeDb: number, inks: DecayGlInks): void {
    this.disposeSurface()
    this.renderer.setClearColor(new THREE.Color(inks.back))
    if (cloud.points.length === 0) return
    this.ranges = rangesOf(cloud, rangeDb)

    // Back onto the grid: decayPoints emits rows of the depth axis, holes left out, and every point
    // of a column carries the identical x (it computes each column's coordinate once for exactly
    // this kind of matching), so the coordinates are the index.
    const xs = [...new Set(cloud.points.map((p) => p.x))].sort((a, b) => a - b)
    const ys = [...new Set(cloud.points.map((p) => p.y))].sort((a, b) => a - b)
    const col = new Map(xs.map((x, i) => [x, i]))
    const row = new Map(ys.map((y, i) => [y, i]))
    const cols = xs.length
    const rows = ys.length
    const index = new Int32Array(rows * cols).fill(-1)
    const local = new Float32Array(cloud.points.length * 3)
    const fraction = new Float32Array(cloud.points.length)
    const zSpan = this.ranges.z.max - this.ranges.z.min || 1
    cloud.points.forEach((p, i) => {
      index[row.get(p.y)! * cols + col.get(p.x)!] = i
      const [lx, ly, lz] = this.toLocal([p.x, p.y, p.z])
      local[i * 3] = lx
      local[i * 3 + 1] = ly
      local[i * 3 + 2] = lz
      fraction[i] = (p.z - this.ranges.z.min) / zSpan
    })
    this.grid = { rows, cols, index }
    this.positions = local

    const measured = (r: number, c: number) =>
      index[r * cols + c] >= 0 && index[r * cols + c + 1] >= 0 && index[(r + 1) * cols + c] >= 0 && index[(r + 1) * cols + c + 1] >= 0

    // Six vertices a cell — two triangles — each carrying its cell's normal, so the shading is one
    // value a cell as vis-graph3d's was. A cell is drawn only where all four corners were measured.
    let cells = 0
    for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) if (measured(r, c)) cells++
    const position = new Float32Array(cells * 18)
    const normal = new Float32Array(cells * 18)
    const level = new Float32Array(cells * 6)
    const vertexPoint = new Int32Array(cells * 6)
    let v = 0
    const at = (i: number, out: THREE.Vector3) => out.set(local[i * 3], local[i * 3 + 1], local[i * 3 + 2])
    const p00v = new THREE.Vector3(), p01v = new THREE.Vector3(), p10v = new THREE.Vector3(), p11v = new THREE.Vector3()
    const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3()
    for (let r = 0; r + 1 < rows; r++) {
      for (let c = 0; c + 1 < cols; c++) {
        if (!measured(r, c)) continue
        const p00 = index[r * cols + c], p01 = index[r * cols + c + 1]
        const p10 = index[(r + 1) * cols + c], p11 = index[(r + 1) * cols + c + 1]
        // vis-graph3d's normal: the cross product of the cell's two diagonals, turned to face up.
        a.subVectors(at(p11, p11v), at(p00, p00v))
        b.subVectors(at(p10, p10v), at(p01, p01v))
        n.crossVectors(a, b)
        if (n.z < 0) n.negate()
        n.normalize()
        for (const p of [p00, p01, p11, p00, p11, p10]) {
          position[v * 3] = local[p * 3]
          position[v * 3 + 1] = local[p * 3 + 1]
          position[v * 3 + 2] = local[p * 3 + 2]
          normal[v * 3] = n.x
          normal[v * 3 + 1] = n.y
          normal[v * 3 + 2] = n.z
          level[v] = fraction[p]
          vertexPoint[v] = p
          v++
        }
      }
    }
    this.vertexPoint = vertexPoint

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
    geometry.setAttribute('level', new THREE.BufferAttribute(level, 1))
    this.lut = paletteTexture(inks.colourAt)
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { lut: { value: this.lut } },
      side: THREE.DoubleSide,
      // Pushed back a hair, so the mesh lines drawn along the same cell edges win the depth test.
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
    this.surface = new THREE.Mesh(geometry, material)
    this.surface.frustumCulled = false
    this.content.add(this.surface)
  }

  /** Recolours the surface without rebuilding it — the palette or the theme changed. */
  setPalette(colourAt: DecayGlInks['colourAt'], back: string): void {
    this.renderer.setClearColor(new THREE.Color(back))
    if (!this.surface) return
    const next = paletteTexture(colourAt)
    ;(this.surface.material as THREE.ShaderMaterial).uniforms.lut.value = next
    this.lut?.dispose()
    this.lut = next
  }

  /** The lines ruled along the surface's cell edges, in the directions `decayMeshAxes` chose. */
  setMesh(mesh: SurfaceMesh): void {
    if (this.meshLines) {
      this.content.remove(this.meshLines)
      this.meshLines.geometry.dispose()
      ;(this.meshLines.material as THREE.Material).dispose()
      this.meshLines = null
    }
    const { rows, cols, index } = this.grid
    const local = this.positions
    if ((!mesh.alongX && !mesh.alongY) || rows === 0) return
    const segments: number[] = []
    const push = (i: number, j: number) => {
      segments.push(local[i * 3], local[i * 3 + 1], local[i * 3 + 2], local[j * 3], local[j * 3 + 1], local[j * 3 + 2])
    }
    // A segment only along an edge of a drawn cell, or a line would hang across a hole where
    // nothing was measured.
    const cell = (r: number, c: number) =>
      r >= 0 && c >= 0 && r + 1 < rows && c + 1 < cols &&
      index[r * cols + c] >= 0 && index[r * cols + c + 1] >= 0 && index[(r + 1) * cols + c] >= 0 && index[(r + 1) * cols + c + 1] >= 0
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const here = index[r * cols + c]
        if (here < 0) continue
        if (mesh.alongX && c + 1 < cols && (cell(r, c) || cell(r - 1, c))) push(here, index[r * cols + c + 1])
        if (mesh.alongY && r + 1 < rows && (cell(r, c) || cell(r, c - 1))) push(here, index[(r + 1) * cols + c])
      }
    }
    if (segments.length === 0) return
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(segments, 3))
    this.meshLines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: mesh.color }))
    this.meshLines.frustumCulled = false
    this.meshLines.renderOrder = 1
    this.content.add(this.meshLines)
  }

  /**
   * The floor grid and the axis lines from a plan. Drawn first and without depth, so the surface
   * covers them where it is in front — which is how the old chart painted them.
   */
  setAxisLines(plan: Pick<DecayAxisPlan, 'grid' | 'axes'>, inks: Pick<DecayGlInks, 'ink' | 'grid'>): void {
    if (this.axisLines) {
      this.content.remove(this.axisLines)
      for (const child of this.axisLines.children) {
        const line = child as THREE.LineSegments
        line.geometry.dispose()
        ;(line.material as THREE.Material).dispose()
      }
      this.axisLines = null
    }
    const group = new THREE.Group()
    const build = (segments: [Vec3, Vec3][], colour: string, order: number) => {
      if (segments.length === 0) return
      const flat: number[] = []
      for (const [from, to] of segments) flat.push(...this.toLocal(from), ...this.toLocal(to))
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3))
      const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: colour, depthTest: false, depthWrite: false }))
      line.renderOrder = order
      line.frustumCulled = false
      group.add(line)
    }
    build(plan.grid, inks.grid, -2)
    build(plan.axes, inks.ink, -1)
    this.axisLines = group
    this.content.add(group)
  }

  setCamera(camera: DecayGlCamera): void {
    this.view = camera
    this.applyView()
  }

  setLayout(layout: DecayGlLayout): void {
    this.layout = layout
    this.applyView()
  }

  setSize(width: number, height: number): void {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.renderer.setSize(this.width, this.height, true)
    this.applyView()
  }

  render(): void {
    this.renderer.render(this.scene, this.camera)
  }

  /** A data-space point on the canvas, in CSS pixels from its top left. */
  project(point: Vec3): { x: number; y: number } {
    const v = new THREE.Vector3(...this.toLocal(point))
    this.content.updateMatrixWorld()
    v.applyMatrix4(this.content.matrixWorld).project(this.camera)
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height }
  }

  /**
   * The point of the cloud under a canvas position, or null where the pointer is not over the
   * surface — the corner of the cell it is over that lies closest to where the ray met it, so the
   * readout names a point that was measured rather than an interpolation.
   */
  pick(cssX: number, cssY: number): number | null {
    if (!this.surface) return null
    const ndc = new THREE.Vector2((cssX / this.width) * 2 - 1, 1 - (cssY / this.height) * 2)
    this.content.updateMatrixWorld()
    this.camera.updateMatrixWorld()
    this.raycaster.setFromCamera(ndc, this.camera)
    const hit = this.raycaster.intersectObject(this.surface, false)[0]
    if (!hit || !hit.face) return null
    const local = this.surface.worldToLocal(hit.point.clone())
    const position = this.surface.geometry.getAttribute('position') as THREE.BufferAttribute
    const corner = new THREE.Vector3()
    let best = -1
    let bestDistance = Infinity
    for (const vertex of [hit.face.a, hit.face.b, hit.face.c]) {
      const d = local.distanceToSquared(corner.fromBufferAttribute(position, vertex))
      if (d < bestDistance) {
        bestDistance = d
        best = vertex
      }
    }
    return best >= 0 ? this.vertexPoint[best] : null
  }

  /** Frees the GPU's copies and, for an export's throwaway scene, the context itself. */
  dispose(loseContext = false): void {
    this.disposeSurface()
    this.setMesh({ alongX: false, alongY: false, color: '#ffffff' })
    this.setAxisLines({ grid: [], axes: [] }, { ink: '#000000', grid: '#000000' })
    this.renderer.dispose()
    if (loseContext) this.renderer.forceContextLoss()
  }

  /** Data space to the unit box: each floor axis to −½…½ on its own, the level to −½…½. */
  private toLocal([x, y, z]: Vec3): [number, number, number] {
    const { x: xr, y: yr, z: zr } = this.ranges
    const span = (r: { min: number; max: number }) => r.max - r.min || 1
    const mid = (r: { min: number; max: number }) => (r.max + r.min) / 2
    return [(x - mid(xr)) / span(xr), (y - mid(yr)) / span(yr), (z - mid(zr)) / span(zr)]
  }

  private applyView(): void {
    const { horizontal, vertical, distance } = this.view
    const { centerX, centerY, verticalRatio } = this.layout
    this.content.scale.set(1, 1, verticalRatio)
    // vis-graph3d's Camera.calculateCameraOrientation, about the box's middle, with the screen's up
    // taken in the plane of the line of sight and the vertical — which is what keeps the picture
    // upright straight down, where an up of +z would be parallel to the line of sight.
    const sinV = Math.sin(vertical), cosV = Math.cos(vertical)
    const sinH = Math.sin(horizontal), cosH = Math.cos(horizontal)
    this.camera.position.set(-distance * sinH * cosV, -distance * cosH * cosV, distance * sinV)
    this.camera.up.set(sinV * sinH, sinV * cosH, cosV)
    this.camera.lookAt(0, 0, 0)
    // Parallel projection, the visible width being the arm (the library's dx / armLength × the
    // canvas width, used for both directions), and the box's middle at the Move sliders' centre.
    const worldWidth = distance
    const worldHeight = (distance * this.height) / this.width
    this.camera.left = -centerX * worldWidth
    this.camera.right = (1 - centerX) * worldWidth
    this.camera.top = centerY * worldHeight
    this.camera.bottom = -(1 - centerY) * worldHeight
    this.camera.updateProjectionMatrix()
  }

  private disposeSurface(): void {
    if (this.surface) {
      this.content.remove(this.surface)
      this.surface.geometry.dispose()
      ;(this.surface.material as THREE.Material).dispose()
      this.surface = null
    }
    this.lut?.dispose()
    this.lut = null
    this.vertexPoint = new Int32Array(0)
  }
}

/** The palette as a 256 × 1 texture, sampled by level in the fragment shader. */
function paletteTexture(colourAt: DecayGlInks['colourAt']): THREE.DataTexture {
  const size = 256
  const data = new Uint8Array(size * 4)
  for (let i = 0; i < size; i++) {
    const { r, g, b } = colourAt(i / (size - 1))
    data[i * 4] = Math.round(r)
    data[i * 4 + 1] = Math.round(g)
    data[i * 4 + 2] = Math.round(b)
    data[i * 4 + 3] = 255
  }
  const texture = new THREE.DataTexture(data, size, 1, THREE.RGBAFormat)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.colorSpace = THREE.NoColorSpace
  texture.needsUpdate = true
  return texture
}
