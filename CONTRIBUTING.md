# Contributing to vd3-charts

## Branch and remote actions

Start a `dev-vXXX` branch from freshly fetched `origin/main`. Keep work and
commits local until the user and agent are satisfied with local QA. Push, PR,
merge, publish, and deploy require explicit authorization. Do not edit `main`.

## Setup

Requires **Node 26** (CI) and **pnpm 10**. Consumers of the compiled package
only need **Node >= 20.19**.

```sh
pnpm install
```

## Gates

Two-tier QA gate layout:

- **Tier 1 (GitHub CI / fast crucial-core):** `pnpm run ci:check` runs audit, ESLint, Prettier check, Stylelint, Vitest unit suite, `pnpm build`, gzip budgets (`check-size`), `test:skills`, `test:types`, Playwright `test:e2e` (built-dist core + crucial 16-type Vue visual & `REG-01..04` lifecycle invariants), strict OpenSpec validation, and tarball `pack-smoke`.
- **Tier 2a (Full local pre-publish gate):** `pnpm run release:check` runs everything in `ci:check` **plus** `pnpm run test:stress:full` (exhaustive Desktop `1440×900`, Mobile `375×812`, Narrow `320×568` × Light/Dark matrix, dense 20-chart Extreme 4-col reactivity, two-way legend toggle, tooltip bounds/WCAG contrast, and `toSVG()` sweep, writing PNG screenshots + JSON + `SUMMARY.md` to `test-results/stress-audit/`) without publishing.
- **Tier 2b (Targeted local dev slice):** filter stress checks by chart type, section, viewport, or theme during development:

```sh
pnpm run test:stress -- --type=pie
pnpm run test:stress -- --type=funnel,gauge --viewport=narrow --theme=dark
pnpm run test:stress:full
pnpm run release:check
```

`test:types`, `test:e2e`, and `test:stress*` consume `dist/` — run `pnpm build` first.
Install Chromium once: `pnpm exec playwright install chromium`.

## CI cost

`.github/workflows/ci.yml` runs two jobs: `build-test` (Node 26, `timeout-minutes: 15`, runs `pnpm run ci:check` including Playwright Chromium and pack smoke) and `node-20` (Node 20.19.0 consumer engine-floor install, unit tests, and build). GitHub bills minutes used, not the timeout.

## OpenSpec

Active changes live in `openspec/changes/`. Archive with
`openspec archive <id> --yes` so deltas merge into `openspec/specs/`.
`openspec/` is not published.

## Release

Bump `package.json` and `VD_CHARTS_VERSION` together. `pnpm release` builds
then publishes; do not publish from a docs-only or incomplete branch. The
hardened `.npmrc` `ignore-scripts=true` skips `prepack`, so the explicit
`release` script is required.
