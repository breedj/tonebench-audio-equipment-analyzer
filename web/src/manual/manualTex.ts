import katex from 'katex'

// The one place a manual formula becomes HTML, kept out of ManualMath.vue so a test can reach it —
// nothing in a .vue file is testable under the node environment vitest runs in.
//
// It THROWS on a formula KaTeX cannot read, where KaTeX's own default is to print the source in red
// and carry on. In a manual that is the wrong failure: a formula quietly drawn as source text reads
// as a page the author never looked at, and nothing would say so. `manualMath.test.ts` renders every
// formula in every page through this function, so a typo fails the test run instead.

export function renderTex(tex: string, display: boolean): string {
  return katex.renderToString(tex, {
    displayMode: display,
    // Throw, so that the test finds the typo. The component falls back to the source on a throw.
    throwOnError: true,
    // HTML for the eye plus MathML for a screen reader, which is KaTeX's default and is kept.
    output: 'htmlAndMathml',
    // A formula in a manual has no business running a macro that reaches outside itself.
    trust: false,
    strict: 'error',
  })
}
