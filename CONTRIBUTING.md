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

Run `pnpm run release:check` to execute the full local pre-publish gate suite (audit, lint, format, stylelint, unit tests, build, `test:skills`, `test:types`, Playwright e2e, strict OpenSpec validation, and tarball pack smoke) without publishing:

```sh
pnpm run release:check
```

`test:types` and `test:e2e` consume `dist/` — run `pnpm build` first.
Install Chromium once: `pnpm exec playwright install chromium`.

## CI cost

`.github/workflows/ci.yml` runs two jobs: `build-test` (Node 26, `timeout-minutes: 15`, full gate suite including Playwright Chromium and pack smoke) and `node-20` (Node 20.19.0 consumer engine-floor install, unit tests, and build). GitHub bills minutes used, not the timeout.

## OpenSpec

Active changes live in `openspec/changes/`. Archive with
`openspec archive <id> --yes` so deltas merge into `openspec/specs/`.
`openspec/` is not published.

## Release

Bump `package.json` and `VD_CHARTS_VERSION` together. `pnpm release` builds
then publishes; do not publish from a docs-only or incomplete branch. The
hardened `.npmrc` `ignore-scripts=true` skips `prepack`, so the explicit
`release` script is required.
