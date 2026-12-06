// Chart-type plugin registry + instance lifecycle hook emitter.
//
// Framework-agnostic and DOM-free: this module never touches `window`/`document`
// and never imports `vue`, so it is safe to load in Node (the `./core` subpath
// bundles it). The registry is module-global, so Vue components and core
// factories share one namespace.
//
// Resolution order (pinned by tests): plugin registry first, then the six
// built-ins registered at core module load, then `undefined` (the caller falls
// back to `BarChart`, preserving 1.x behavior for unknown `type` values).

/** Lifecycle events a chart instance emits to `on()` listeners. */
export const CHART_LIFECYCLE_HOOKS = ['beforeRender', 'afterRender', 'beforeUpdate', 'destroy'];

const builtins = new Map();
const plugins = new Map();

function normalizeKind(kind) {
  if (typeof kind !== 'string' || !kind.trim()) {
    throw new TypeError(`Chart type kind must be a non-empty string, got ${String(kind)}`);
  }
  return kind.trim();
}

function validateDefinition(definition) {
  if (definition == null || typeof definition !== 'object') {
    throw new TypeError('Chart type definition must be an object `{ defaults?, render }`');
  }
  if (typeof definition.render !== 'function') {
    throw new TypeError('Chart type definition requires a `render(instance, ctx)` function');
  }
  return definition;
}

/**
 * Register a built-in chart type. Called by the core at module load so `type`
 * resolution is uniform; built-ins are the fallback layer underneath plugins
 * and cannot be removed via `unregisterChartType`.
 * @internal
 */
export function registerBuiltinChartType(kind, definition) {
  builtins.set(normalizeKind(kind), validateDefinition(definition));
}

/**
 * Register (or override) a chart type plugin.
 * @param {string} kind e.g. `'gauge'`
 * @param {{ defaults?: Record<string, unknown>, render: (instance: object, ctx?: unknown) => void }} definition
 * @returns {() => boolean} disposer that unregisters this plugin registration
 */
export function registerChartType(kind, definition) {
  const key = normalizeKind(kind);
  plugins.set(key, validateDefinition(definition));
  return () => unregisterChartType(key);
}

/**
 * Remove a plugin registration. Built-ins stay registered (they are the
 * fallback layer). Returns `true` when a plugin entry was removed.
 */
export function unregisterChartType(kind) {
  if (typeof kind !== 'string') return false;
  return plugins.delete(kind.trim());
}

/**
 * Resolve a chart type: plugin registry hit first, then a built-in, then
 * `undefined` (callers fall back to `BarChart` for unknown types — 1.x behavior).
 */
export function getChartType(kind) {
  if (typeof kind !== 'string') return undefined;
  const key = kind.trim();
  return plugins.get(key) ?? builtins.get(key);
}

/** All known chart type kinds (built-ins first, then plugin-only kinds). */
export function listChartTypes() {
  const keys = [...builtins.keys()];
  for (const key of plugins.keys()) {
    if (!builtins.has(key)) keys.push(key);
  }
  return keys;
}

/**
 * Create the `on`/`off`/`emit` emitter backing `ChartInstance` lifecycle hooks.
 * Hook listeners receive the chart instance. A throwing listener is isolated:
 * it is reported via `console.warn` and never breaks the render or the other
 * listeners.
 */
export function createHookEmitter() {
  const listeners = new Map();

  function off(event, fn) {
    const list = listeners.get(event);
    if (!list) return false;
    const index = list.indexOf(fn);
    if (index < 0) return false;
    list.splice(index, 1);
    if (!list.length) listeners.delete(event);
    return true;
  }

  return {
    on(event, fn) {
      if (!CHART_LIFECYCLE_HOOKS.includes(event)) {
        throw new Error(
          `Unknown chart lifecycle hook ${JSON.stringify(event)}; expected one of ${CHART_LIFECYCLE_HOOKS.join(', ')}`,
        );
      }
      if (typeof fn !== 'function') {
        throw new TypeError(`Hook listener for ${JSON.stringify(event)} must be a function`);
      }
      const list = listeners.get(event) ?? [];
      list.push(fn);
      listeners.set(event, list);
      return () => off(event, fn);
    },
    off,
    emit(event, payload) {
      const list = listeners.get(event);
      if (!list || !list.length) return;
      for (const fn of [...list]) {
        try {
          fn(payload);
        } catch (error) {
          console.warn(`[vd3-charts] "${event}" hook threw; continuing.`, error);
        }
      }
    },
    listenerCount(event) {
      return listeners.get(event)?.length ?? 0;
    },
  };
}
