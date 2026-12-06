import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const temporaryDirectories = [];
const packDir = mkdtempSync(path.join(tmpdir(), 'vd3-charts-pack-'));
temporaryDirectories.push(packDir);

function cleanup() {
  for (const directory of temporaryDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
}

const required = [
  'package.json',
  'README.md',
  'SKILL.md',
  'CHANGELOG.md',
  'LICENSE',
  'styles.d.ts',
  'recipes/bar.vue',
  'recipes/pie.vue',
  'recipes/gauge.vue',
  'dist/index.js',
  'dist/index.cjs',
  'dist/index.d.ts',
  'dist/core.js',
  'dist/core.cjs',
  'dist/core.d.ts',
  'dist/vue.js',
  'dist/vue.cjs',
  'dist/vue.d.ts',
  'dist/vd3-charts.css',
  'dist/meta.json',
];
const forbidden = ['openspec/', 'tests/', 'scripts/', 'src/'];

function fail(message) {
  cleanup();
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

let packed;
try {
  const stdout = execFileSync('pnpm', ['pack', '--json', '--pack-destination', packDir], {
    cwd: root,
    encoding: 'utf8',
  });
  const jsonStart = stdout.indexOf('{');
  const arrayStart = stdout.indexOf('[');
  const start =
    jsonStart === -1 ? arrayStart : arrayStart === -1 ? jsonStart : Math.min(jsonStart, arrayStart);
  packed = JSON.parse(stdout.slice(start));
  if (Array.isArray(packed)) packed = packed[0];
} catch (error) {
  fail(error.stderr || error.message);
}

if (!packed || typeof packed !== 'object') {
  fail('pnpm pack did not report a package manifest.');
}

const files = (packed.files || []).map((file) => String(file.path).replace(/^package\//, ''));
const missing = required.filter((file) => !files.includes(file));
if (missing.length) fail(`Packed tarball is missing: ${missing.join(', ')}`);
const leaked = files.filter((file) => forbidden.some((prefix) => file.startsWith(prefix)));
if (leaked.length) fail(`Packed tarball contains internal files: ${leaked.join(', ')}`);
if (packed.name && packed.name !== manifest.name) {
  fail(`Packed name ${packed.name} does not match ${manifest.name}`);
}
if (packed.version && packed.version !== manifest.version) {
  fail(`Packed version ${packed.version} does not match ${manifest.version}`);
}

const filename = packed.filename || files.find((file) => file.endsWith('.tgz'));
if (!filename) fail('pnpm pack produced no tarball.');
const tarball = path.isAbsolute(filename) ? filename : path.join(packDir, path.basename(filename));
const consumer = mkdtempSync(path.join(tmpdir(), 'vd3-charts-consumer-'));
temporaryDirectories.push(consumer);

function installConsumer(directory, packageJson, extraArgs = [], extraEnv = {}) {
  writeFileSync(path.join(directory, 'package.json'), JSON.stringify(packageJson, null, 2));
  execFileSync('pnpm', ['install', '--ignore-workspace', ...extraArgs], {
    cwd: directory,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
}

try {
  installConsumer(consumer, {
    name: 'vd3-charts-esm-consumer',
    private: true,
    type: 'module',
    dependencies: {
      vue: manifest.devDependencies.vue,
      '@vanduo-oss/vd3-charts': `file:${tarball}`,
    },
  });
  const esm = path.join(consumer, 'check.mjs');
  writeFileSync(
    esm,
    [
      "import { VdChart, VdBarChart, BarChart, VD_CHARTS_VERSION } from '@vanduo-oss/vd3-charts';",
      "import { BarChart as CoreBar, scaleLinear as coreScale, registerChartType, createChart, listChartTypes } from '@vanduo-oss/vd3-charts/core';",
      "import { VdChart as SubVueChart, useChart } from '@vanduo-oss/vd3-charts/vue';",
      "if (VdChart == null || VdBarChart == null) throw new Error('Vue export missing');",
      "if (typeof BarChart !== 'function') throw new Error('Core export missing');",
      "if (typeof CoreBar !== 'function' || typeof coreScale !== 'function') throw new Error('./core subpath export missing');",
      "if (typeof registerChartType !== 'function' || typeof createChart !== 'function') throw new Error('./core registry exports missing');",
      "if (!listChartTypes().includes('bar')) throw new Error('./core registry missing built-ins');",
      "if (SubVueChart == null || typeof useChart !== 'function') throw new Error('./vue subpath exports missing');",
      "const coreEsm = import.meta.resolve('@vanduo-oss/vd3-charts/core');",
      "const vueEsm = import.meta.resolve('@vanduo-oss/vd3-charts/vue');",
      "if (!coreEsm.endsWith('/dist/core.js')) throw new Error('./core import condition resolved to ' + coreEsm);",
      "if (!vueEsm.endsWith('/dist/vue.js')) throw new Error('./vue import condition resolved to ' + vueEsm);",
      `if (VD_CHARTS_VERSION !== ${JSON.stringify(manifest.version)}) throw new Error('Version mismatch');`,
    ].join('\n'),
  );
  execFileSync('node', [esm], { cwd: consumer, stdio: 'inherit' });

  const cjsDir = path.join(consumer, 'cjs');
  mkdirSync(cjsDir, { recursive: true });
  installConsumer(cjsDir, {
    name: 'vd3-charts-cjs-consumer',
    private: true,
    dependencies: {
      vue: manifest.devDependencies.vue,
      '@vanduo-oss/vd3-charts': `file:${tarball}`,
    },
  });
  const cjs = path.join(cjsDir, 'check.cjs');
  writeFileSync(
    cjs,
    [
      "const { VdChart, VdBarChart, BarChart, VD_CHARTS_VERSION } = require('@vanduo-oss/vd3-charts');",
      "const core = require('@vanduo-oss/vd3-charts/core');",
      "const vueSub = require('@vanduo-oss/vd3-charts/vue');",
      "if (VdChart == null || VdBarChart == null) throw new Error('Vue export missing');",
      "if (typeof BarChart !== 'function') throw new Error('Core export missing');",
      "if (typeof core.BarChart !== 'function' || typeof core.scaleLinear !== 'function') throw new Error('./core subpath require missing');",
      "if (typeof core.createChart !== 'function' || typeof core.listChartTypes !== 'function') throw new Error('./core registry require missing');",
      "if (vueSub.VdChart == null || typeof vueSub.useChart !== 'function') throw new Error('./vue subpath require missing');",
      `if (VD_CHARTS_VERSION !== ${JSON.stringify(manifest.version)}) throw new Error('Version mismatch');`,
    ].join('\n'),
  );
  execFileSync('node', [cjs], { cwd: cjsDir, stdio: 'inherit' });

  const require = createRequire(path.join(consumer, 'package.json'));
  const css = require.resolve('@vanduo-oss/vd3-charts/css');
  if (!css.endsWith('vd3-charts.css')) fail(`CSS export resolved to ${css}`);
  // Subpath resolution through the exports map (require condition here; the
  // import condition is asserted via import.meta.resolve in the ESM consumer).
  const coreCjs = require.resolve('@vanduo-oss/vd3-charts/core');
  const vueCjs = require.resolve('@vanduo-oss/vd3-charts/vue');
  for (const resolved of [coreCjs, vueCjs]) {
    if (!resolved.includes(`${path.sep}dist${path.sep}`)) {
      fail(`Subpath resolved outside dist: ${resolved}`);
    }
  }
  if (!coreCjs.endsWith('core.cjs')) fail(`./core require resolution wrong: ${coreCjs}`);
  if (!vueCjs.endsWith('vue.cjs')) fail(`./vue require resolution wrong: ${vueCjs}`);

  // Node (no-DOM) smoke of ./core in a consumer WITHOUT vue installed: the
  // core entry must import nothing (no vue, no DOM access) and stay side-effect-free.
  const coreOnlyDir = path.join(consumer, 'core-only');
  mkdirSync(coreOnlyDir, { recursive: true });
  writeFileSync(
    path.join(coreOnlyDir, '.npmrc'),
    ['auto-install-peers=false', 'strict-peer-dependencies=false', 'ignore-scripts=true'].join(
      '\n',
    ),
  );
  installConsumer(
    coreOnlyDir,
    {
      name: 'vd3-charts-core-only-consumer',
      private: true,
      type: 'module',
      dependencies: {
        '@vanduo-oss/vd3-charts': `file:${tarball}`,
      },
    },
    [
      '--config.strict-peer-dependencies=false',
      '--config.auto-install-peers=false',
      '--config.ignore-scripts=true',
    ],
    {
      npm_config_strict_peer_dependencies: 'false',
      npm_config_auto_install_peers: 'false',
      pnpm_config_strict_peer_dependencies: 'false',
      pnpm_config_auto_install_peers: 'false',
    },
  );
  if (existsSync(path.join(coreOnlyDir, 'node_modules', 'vue'))) {
    fail('core-only consumer unexpectedly installed vue');
  }
  const coreOnly = path.join(coreOnlyDir, 'check-core.mjs');
  writeFileSync(
    coreOnly,
    [
      "import { BarChart, scaleLinear, VD_CHARTS_VERSION, registerChartType, unregisterChartType, getChartType, listChartTypes, createChart } from '@vanduo-oss/vd3-charts/core';",
      "if (typeof window !== 'undefined' || typeof document !== 'undefined') throw new Error('DOM global appeared');",
      "if (typeof BarChart !== 'function') throw new Error('BarChart missing');",
      "if (typeof scaleLinear !== 'function') throw new Error('scaleLinear missing');",
      "if (typeof createChart !== 'function') throw new Error('createChart missing');",
      `if (VD_CHARTS_VERSION !== ${JSON.stringify(manifest.version)}) throw new Error('Version mismatch');`,
      "if (!listChartTypes().includes('bar')) throw new Error('built-ins not registered');",
      "registerChartType('smoke', { render() {} });",
      "if (getChartType('smoke') == null) throw new Error('registerChartType broken');",
      "unregisterChartType('smoke');",
      "if (getChartType('smoke') !== undefined) throw new Error('unregisterChartType broken');",
      "if (globalThis.VanduoCharts !== undefined) throw new Error('window.VanduoCharts must stay undefined');",
    ].join('\n'),
  );
  execFileSync('node', [coreOnly], { cwd: coreOnlyDir, stdio: 'inherit' });
} catch (error) {
  fail(error.stderr || error.message);
} finally {
  cleanup();
}

process.stdout.write(
  `${manifest.name}@${manifest.version}: pack contents and ESM/CJS consumers verified.\n`,
);
