// WAAPI mark animation (v2 capabilities). `animation: false | { duration?,
// easing?, delay?, stagger? }` — default `false` keeps the 1.x instant render.
// Animations run on opacity/transform only (portable across browsers for SVG
// elements) and are skipped entirely under `prefers-reduced-motion: reduce`.
// DOM is only touched inside functions (Node-safe at import).

export function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Resolved animation config, or `null` when animation is off or reduced motion
 * is requested (both mean: render instantly, never call `animate()`).
 */
export function animationConfig(instance) {
  const a = instance.options?.animation;
  if (a == null || a === false) return null;
  if (prefersReducedMotion()) return null;
  return typeof a === 'object' ? a : {};
}

/** Snapshot current mark rects (keyed by `data-vd-mark-key`) for FLIP tweens. */
export function captureMarkRects(instance) {
  const map = new Map();
  if (!instance.target || typeof instance.target.querySelectorAll !== 'function') return map;
  instance.target.querySelectorAll('[data-vd-mark-key]').forEach((el) => {
    if (typeof el.getBoundingClientRect === 'function') {
      map.set(el.getAttribute('data-vd-mark-key'), el.getBoundingClientRect());
    }
  });
  return map;
}

/**
 * After a render: new marks get an enter animation (rise/fade for bars,
 * fade+scale for points/slices); persisted marks (same key) get a FLIP
 * transform tween from their previous position.
 */
export function applyMarkAnimations(instance, before) {
  const cfg = animationConfig(instance);
  if (!cfg || !before) return;
  const duration = Number(cfg.duration ?? 300);
  const easing = typeof cfg.easing === 'string' ? cfg.easing : 'ease-out';
  const delay = Number(cfg.delay ?? 0);
  const stagger = Number(cfg.stagger ?? 0);
  let i = 0;
  instance.target.querySelectorAll('[data-vd-mark-key]').forEach((el) => {
    if (typeof el.animate !== 'function') return;
    const key = el.getAttribute('data-vd-mark-key');
    const previous = before.get(key);
    const at = delay + i * stagger;
    i += 1;
    if (previous) {
      // Update: FLIP — animate from the old position to the new one.
      const rect = el.getBoundingClientRect();
      const dx = previous.left - rect.left;
      const dy = previous.top - rect.top;
      if (dx || dy) {
        el.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0px, 0px)' }],
          { duration, easing, delay: at, fill: 'both' },
        );
      } else {
        el.animate([{ opacity: 0.4 }, { opacity: 1 }], {
          duration,
          easing,
          delay: at,
          fill: 'both',
        });
      }
    } else {
      // Enter: bars rise + fade; points/slices fade + scale in.
      const isBar = el.tagName === 'rect';
      el.animate(
        [
          { opacity: 0, transform: isBar ? 'translateY(10px)' : 'scale(0.5)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration, easing, delay: at, fill: 'both' },
      );
    }
  });
}
