// Renderer interface + registry for chart instances.
//
// A renderer draws the *marks* of a chart into a layer mounted on the instance.
// The interface (pinned by unit tests with a fake renderer):
//
//   {
//     name: string,
//     mount(instance, layerGroup) -> layerGroup | null,   // create/return the layer
//     render(instance, marks),                            // draw the marks
//     hitTest(instance, x, y) -> { element, key } | null, // pointer hit testing
//     destroy(instance),                                  // release renderer resources
//   }
//
// Chrome (axes / legend / annotations / accessibility metadata / data table)
// stays SVG in the core for every renderer; only mark drawing is delegated.
// Only the `'svg'` renderer ships in this change — `'canvas'` / `'auto'` plug
// into the same interface later (2026-12-06-v2-performance).
//
// DOM-free at module load: safe to import in Node (bundled into `./core`).

const renderers = new Map();

function validateRenderer(renderer) {
  if (renderer == null || typeof renderer !== 'object') {
    throw new TypeError('Renderer must be an object `{ name, render, ... }`');
  }
  if (typeof renderer.name !== 'string' || !renderer.name.trim()) {
    throw new TypeError('Renderer requires a non-empty string `name`');
  }
  if (typeof renderer.render !== 'function') {
    throw new TypeError(
      `Renderer "${renderer.name}" requires a \`render(instance, marks)\` function`,
    );
  }
  return renderer;
}

/**
 * Register a renderer. Re-registering the same name overrides it.
 * @returns {() => boolean} disposer that unregisters this renderer
 */
export function registerRenderer(renderer) {
  const validated = validateRenderer(renderer);
  renderers.set(validated.name, validated);
  return () => unregisterRenderer(validated.name);
}

/** Remove a renderer registration (never removes the built-in `'svg'`). */
export function unregisterRenderer(name) {
  if (typeof name !== 'string') return false;
  if (name === svgRenderer.name) return false;
  return renderers.delete(name);
}

/** Look up a renderer by name. */
export function getRenderer(name) {
  if (typeof name !== 'string') return undefined;
  return renderers.get(name);
}

/** All registered renderer names. */
export function listRenderers() {
  return [...renderers.keys()];
}

/**
 * The default renderer. The 1.x SVG implementation is extracted unchanged
 * behind this interface: `render` delegates to the chart type's draw function,
 * which paints shell + chrome + marks + data table exactly as in 1.x.
 */
export const svgRenderer = {
  name: 'svg',
  mount(instance, layerGroup) {
    if (layerGroup) return layerGroup;
    const target = instance?.target;
    if (target && typeof target.querySelector === 'function') {
      return target.querySelector('g.vd-chart-marks');
    }
    return null;
  },
  render(instance, marks) {
    instance.drawChart(instance);
    return marks;
  },
  hitTest(instance, x, y) {
    if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') {
      return null;
    }
    const element = document.elementFromPoint(x, y);
    if (!element) return null;
    const target = instance?.target;
    if (target && typeof target.contains === 'function' && !target.contains(element)) {
      return null;
    }
    const mark =
      typeof element.closest === 'function' ? element.closest('[data-vd-mark-key]') : null;
    return {
      element: mark ?? element,
      key: mark ? mark.getAttribute('data-vd-mark-key') : null,
    };
  },
  destroy() {
    // The SVG renderer owns no resources beyond the DOM the core shell rebuilds.
  },
};

registerRenderer(svgRenderer);

/**
 * Resolve a renderer name to a registered renderer, falling back to `'svg'`
 * (with a `console.warn`) for unknown names — mirroring the chart-type
 * `BarChart` fallback for unknown `type` values.
 */
export function resolveRenderer(name) {
  if (name == null || name === '') return svgRenderer;
  const found = getRenderer(name);
  if (found) return found;
  console.warn(
    `[vd3-charts] unknown renderer ${JSON.stringify(name)}; falling back to "svg". Registered: ${listRenderers().join(', ')}`,
  );
  return svgRenderer;
}
