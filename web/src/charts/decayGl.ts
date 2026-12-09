import * as THREE from 'three'
import type { DecayPointCloud } from '../measurements/decay3d'
import type { SurfaceMesh } from './surfaceMesh'

/**
 * PROTOTYPE (2026-12-09, branch prototype/three-decay-3d): the decay surface drawn with three.js on
 * WebGL, to measure whether a GPU renderer makes the 3D view fast enough to drag. Not wired to
 * anything but `DecaySurfaceGlChart`, which App.vue mounts in place of the vis-graph3d chart only
 * when `localStorage['tb.decayGl'] === '1'`.
 *
 * <p><b>The geometry mirrors vis-graph3d's</b> so the two can be compared side by side: a floor of
 * 1 × 1 (keepAspectRatio off), a height of `verticalRatio`, a parallel projection whose visible
 * width is the camera's arm length, and the arm placed by the same formula as the library's
 * <c>Camera.calculateCameraOrientation</c>. The Move sliders' centre is where the box's middle
 * lands on the canvas, as the library's <c>xCenter</c>/<c>yCenter</c> do.</p>
 *
 * <p><b>The colour is exact by construction</b>: each vertex carries its level as a fraction of
 * the scale, and the fragment shader looks the colour up in a 256-entry texture of the palette —
 * so every pixel is the colour of its own level, which the vis-graph3d chart approximates with a
 * gradient per cell.</p>
 *
 * <p>Not in the prototype: axis tick labels, the hover readout and the colour key.</p>
 */

export interface DecayGlView {
  /** Camera angles in radians, as decayCameraAngles gives them. */
  horizontal: number
  vertical: number
  /** The arm length, as decayCameraDistance gives it. */
  distance: number
  /** Where the box's middle lands, as fractions of the canvas width and height from the top left. */
  centerX: number
  centerY: number
  /** The box's height against its 1 × 1 floor (decayVerticalRatio). */
  verticalRatio: number
}

export interface DecayGlColours {
  /** 256 colours, 0-255 RGB, foot of the scale first. */
  lut: (fraction: number) => { r: number; g: number; b: number }
  back: string
  ink: string
  grid: string
  mesh: string
}

const VERTEX = /* glsl */ `
  attribute float level;
  varying float vLevel;
  void main() {
    vLevel = level;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FRAGMENT = /* glsl */ `
  uniform sampler2D lut;
  varying float vLevel;
  void main() {
    gl_FragColor = texture2D(lut, vec2(clamp(vLevel, 0.0, 1.0), 0.5));
  }
`

export class DecayGlScene {
  readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 100)
  /** The surface, the mesh lines and the box, scaled together by `verticalRatio` in z. */
  private readonly content = new THREE.Group()
  private surface: THREE.Mesh | null = null
  private lines: THREE.LineSegments | null = null
  private box: THREE.LineSegments | null = null
  private lutTexture: THREE.DataTexture | null = null
  private width = 1
  private height = 1
  private view: DecayGlView = { horizontal: 0, vertical: 0.4, distance: 1.7, centerX: 0.5, centerY: 0.5, verticalRatio: 0.3 }

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false })
    this.renderer.setPixelRatio(window.devicePixelRatio || 1)
    this.camera.up.set(0, 0, 1)
    this.scene.add(this.content)
  }

  /** Builds the surface from the same point cloud the vis-graph3d chart is handed. */
  setSurface(cloud: DecayPointCloud, rangeDb: number, colours: DecayGlColours, mesh: SurfaceMesh): void {
    this.clearContent()
    this.renderer.setClearColor(new THREE.Color(colours.back))

    // Back onto a grid: decayPoints emits row-major with holes left out, and every point of a
    // column carries the identical x (and of a row the identical y), so the coordinates index it.
    const xs = [...new Set(cloud.points.map((p) => p.x))].sort((a, b) => a - b)
    const ys = [...new Set(cloud.points.map((p) => p.y))].sort((a, b) => a - b)
    const col = new Map(xs.map((x, i) => [x, i]))
    const row = new Map(ys.map((y, i) => [y, i]))
    const cols = xs.length
    const rows = ys.length
    if (cols < 2 || rows < 2) return

    const xMin = xs[0], xSpan = xs[cols - 1] - xs[0] || 1
    const yMin = ys[0], ySpan = ys[rows - 1] - ys[0] || 1
    const floor = -Math.abs(rangeDb)
    const span = Math.abs(rangeDb) || 1

    const index = new Int32Array(rows * cols).fill(-1)
    const positions = new Float32Array(cloud.points.length * 3)
    const levels = new Float32Array(cloud.points.length)
    cloud.points.forEach((p, i) => {
      const c = col.get(p.x)!
      const r = row.get(p.y)!
      index[r * cols + c] = i
      positions[i * 3] = (p.x - xMin) / xSpan - 0.5
      positions[i * 3 + 1] = (p.y - yMin) / ySpan - 0.5
      const fraction = (Math.min(0, Math.max(floor, p.z)) - floor) / span
      positions[i * 3 + 2] = fraction - 0.5 // scaled to the box's height by the group
      levels[i] = fraction
    })

    // Two triangles per cell whose four corners were all measured.
    const triangles: number[] = []
    for (let r = 0; r + 1 < rows; r++) {
      for (let c = 0; c + 1 < cols; c++) {
        const a = index[r * cols + c], b = index[r * cols + c + 1]
        const d = index[(r + 1) * cols + c], e = index[(r + 1) * cols + c + 1]
        if (a < 0 || b < 0 || d < 0 || e < 0) continue
        triangles.push(a, b, e, a, e, d)
      }
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('level', new THREE.BufferAttribute(levels, 1))
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(triangles), 1))

    this.lutTexture = paletteTexture(colours.lut)
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { lut: { value: this.lutTexture } },
      side: THREE.DoubleSide,
      // Pushed back a hair so the mesh lines drawn on the same cells win the depth test.
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
    this.surface = new THREE.Mesh(geometry, material)
    this.content.add(this.surface)

    // The mesh: segments between neighbouring measured points along the chosen direction(s).
    const segments: number[] = []
    const push = (i: number, j: number) => {
      segments.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2])
      segments.push(positions[j * 3], positions[j * 3 + 1], positions[j * 3 + 2])
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const here = index[r * cols + c]
        if (here < 0) continue
        if (mesh.alongX && c + 1 < cols && index[r * cols + c + 1] >= 0) push(here, index[r * cols + c + 1])
        if (mesh.alongY && r + 1 < rows && index[(r + 1) * cols + c] >= 0) push(here, index[(r + 1) * cols + c])
      }
    }
    if (segments.length > 0) {
      const lineGeometry = new THREE.BufferGeometry()
      lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(segments, 3))
      this.lines = new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ color: colours.mesh }))
      this.content.add(this.lines)
    }

    this.box = boxLines(colours.ink, colours.grid)
    this.content.add(this.box)
    this.applyView()
  }

  setView(view: DecayGlView): void {
    this.view = view
    this.applyView()
  }

  setSize(width: number, height: number): void {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.renderer.setSize(this.width, this.height, true)
    this.applyView()
  }

  /** Draws one frame and returns the CPU time it took to submit, in ms. */
  render(): number {
    const started = performance.now()
    this.renderer.render(this.scene, this.camera)
    return performance.now() - started
  }

  /** Draws one frame and waits for the GPU to finish it — for measuring, never for normal use. */
  renderAndFinish(): number {
    const started = performance.now()
    this.renderer.render(this.scene, this.camera)
    this.renderer.getContext().finish()
    return performance.now() - started
  }

  dispose(): void {
    this.clearContent()
    this.renderer.dispose()
  }

  private applyView(): void {
    const { horizontal, vertical, distance, centerX, centerY, verticalRatio } = this.view
    this.content.scale.set(1, 1, verticalRatio)
    // vis-graph3d's Camera.calculateCameraOrientation, about the box's middle.
    this.camera.position.set(
      -distance * Math.sin(horizontal) * Math.cos(vertical),
      -distance * Math.cos(horizontal) * Math.cos(vertical),
      distance * Math.sin(vertical),
    )
    this.camera.lookAt(0, 0, 0)
    // Parallel projection: the visible width is the arm length (the library's dx / armLength ×
    // canvas width), and the box's middle lands at the Move sliders' centre.
    const worldWidth = distance
    const worldHeight = (distance * this.height) / this.width
    this.camera.left = -centerX * worldWidth
    this.camera.right = (1 - centerX) * worldWidth
    this.camera.top = centerY * worldHeight
    this.camera.bottom = -(1 - centerY) * worldHeight
    this.camera.updateProjectionMatrix()
  }

  private clearContent(): void {
    for (const child of [...this.content.children]) {
      this.content.remove(child)
      const object = child as THREE.Mesh
      object.geometry?.dispose()
      const material = object.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(material)) material.forEach((m) => m.dispose())
      else material?.dispose()
    }
    this.lutTexture?.dispose()
    this.lutTexture = null
    this.surface = null
    this.lines = null
    this.box = null
  }
}

/** The palette as a 256 × 1 texture, sampled by level in the fragment shader. */
function paletteTexture(lut: DecayGlColours['lut']): THREE.DataTexture {
  const size = 256
  const data = new Uint8Array(size * 4)
  for (let i = 0; i < size; i++) {
    const { r, g, b } = lut(i / (size - 1))
    data[i * 4] = r
    data[i * 4 + 1] = g
    data[i * 4 + 2] = b
    data[i * 4 + 3] = 255
  }
  const texture = new THREE.DataTexture(data, size, 1, THREE.RGBAFormat)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.colorSpace = THREE.NoColorSpace
  texture.needsUpdate = true
  return texture
}

/** The box's twelve edges plus a floor grid of nine lines each way, in the group's unit box. */
function boxLines(ink: string, grid: string): THREE.LineSegments {
  const p: number[] = []
  const lo = -0.5, hi = 0.5
  const edge = (a: number[], b: number[]) => p.push(...a, ...b)
  for (const z of [lo, hi]) {
    edge([lo, lo, z], [hi, lo, z]); edge([hi, lo, z], [hi, hi, z]); edge([hi, hi, z], [lo, hi, z]); edge([lo, hi, z], [lo, lo, z])
  }
  for (const [x, y] of [[lo, lo], [hi, lo], [hi, hi], [lo, hi]]) edge([x, y, lo], [x, y, hi])
  const box = new THREE.BufferGeometry()
  box.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  const lines = new THREE.LineSegments(box, new THREE.LineBasicMaterial({ color: ink }))
  const g: number[] = []
  for (let i = 1; i < 10; i++) {
    const t = lo + i / 10
    g.push(t, lo, lo, t, hi, lo, lo, t, lo, hi, t, lo)
  }
  const gridGeometry = new THREE.BufferGeometry()
  gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(g, 3))
  lines.add(new THREE.LineSegments(gridGeometry, new THREE.LineBasicMaterial({ color: grid })))
  return lines
}
