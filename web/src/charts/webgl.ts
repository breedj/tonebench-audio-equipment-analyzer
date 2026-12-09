/**
 * <p>Kept apart from `decayGl.ts` so that asking the question does not load three.js: App.vue and
 * the report ask it whether or not a 3D chart is ever drawn.</p>
 */
let webglAnswer: boolean | null = null

/**
 * Whether this browser can draw the 3D surface. Asked once and remembered: a context is created,
 * checked and given back. Where the answer is no, the app draws the flat projection instead — a
 * missing WebGL is settled here, at the question, and never drawn as a plausible picture of nothing.
 */
export function webglAvailable(): boolean {
  if (webglAnswer !== null) return webglAnswer
  try {
    const canvas = document.createElement('canvas')
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null
    webglAnswer = gl !== null
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    webglAnswer = false
  }
  return webglAnswer
}
