# Proposal: v2 performance — delegation, keyed updates, decimation, canvas renderer, streaming, budgets

## Why

The 1.2.1 renderer does a full `target.innerHTML = ''` rebuild per update/resize/
theme frame and attaches ~7 listeners per mark (`core.js:510-539`). 2025–26
measurements put interactive SVG at ~2k marks / 60 fps; vd3-charts degrades well
before that. "Best in category" for a zero-dep SVG-first lib means: stay SVG by
default (a11y/SSR/print advantage), but scale to **100k points interactive on an
opt-in/auto canvas layer with LTTB decimation**, plus a streaming append API and
CI-enforced perf/size budgets.

## What changes

1. **Event delegation.** One pointer/click/keyboard listener set on the marks
   group; marks carry `data-vd-mark-key` (already present) and are resolved via
   `event.target.closest('[data-vd-mark-key]')`. Removes 7×n listeners.
2. **Keyed partial updates.** Render keeps existing mark nodes keyed by mark
   key, updates attributes in place, inserts/removes only the diff. Chrome
   (axes/legend/title) still rebuilt (cheap, few nodes). Focus preservation via
   mark key (existing mechanism) is preserved and tested.
3. **LTTB decimation** for line/area/scatter when in-view points exceed
   `decimation.threshold` (default 2000, `decimation: false` opts out).
   Preserves visual peaks; original data kept for tooltip/table.
4. **Canvas renderer** behind the foundation's renderer interface:
   `renderer: 'svg' | 'canvas' | 'auto'` (default `'svg'`; `'auto'` switches to
   canvas when marks > `autoThreshold` default 2000). Canvas draws only the
   marks layer; axes/legend/tooltip/table stay SVG/DOM (keeps a11y + theming).
   Hit-testing: spatial index (sorted x + grid) → nearest mark within 12px
   feeds the existing tooltip/focus/click model. `prefers-reduced-motion`
   unaffected (canvas draws static frames).
5. **Streaming.** `instance.appendData(rows, { maxPoints? })` /
   `prependData(rows)` — incremental keyed update without full domain recompute
   when only appending (fast path), full recompute otherwise. Ring buffer via
   `maxPoints`.
6. **Budgets.** New `scripts/check-size.mjs` (gzip budgets per dist entry, like
   vd3 core's) wired into `release:check`, and Playwright perf specs
   (10k/100k points: render time + interaction latency budgets, 5-trial median,
   Chromium pinned) in `tests/e2e/perf.spec.ts`.

## Semver impact

Additive within 2.0.0. Default behavior (`renderer:'svg'`, `decimation` on only
above threshold, delegation/keyed updates are internal) is visually identical;
all 191 unit + 7 e2e tests must stay green, plus new perf tests.

## Non-goals

- No WebGL/WebGPU (context-cap + bleeding edge in 2026; renderer interface
  allows a v3 GPU layer). No worker-based rendering. No server-side rasterization
  (consumers can use `toSVG` + their own resvg/Sharp — documented).
- No promise beyond ~1M points even with decimation (LTTB is visual, not raw).
- MAX data size: none enforced beyond memory; decimation handles display.
