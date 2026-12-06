// Multi-entry esbuild harness for @vanduo-oss/vd3-charts.
//
// Contract: esm + cjs for EACH of the three entries —
//   index (root ".": vue wrappers + core re-exports),
//   core  ("./core": framework-agnostic core, ZERO imports),
//   vue   ("./vue":  vue wrappers only),
// — with `vue` external, es2020 target, sourcemaps, no minify, NO IIFE,
// hand-written .d.ts copied alongside, styles.css copied to
// dist/vd3-charts.css, and meta.json recording every entry.

import * as esbuild from 'esbuild';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');
const srcDir = resolve(rootDir, 'src');

const src = (path) => resolve(srcDir, path);
const dist = (path) => resolve(distDir, path);

// entry name -> source file (package.json `exports` map mirrors these names)
const ENTRIES = {
  index: 'index.js',
  core: 'core.js',
  vue: 'vue.js',
};

const metafiles = [];

function resetDistDirectory() {
  rmSync(distDir, { recursive: true, force: true });
  mkdirSync(distDir, { recursive: true });
}

async function buildEntry(entryName, format) {
  const outfile = `${entryName}.${format === 'esm' ? 'js' : 'cjs'}`;
  const result = await esbuild.build({
    entryPoints: [src(ENTRIES[entryName])],
    outfile: dist(outfile),
    bundle: true,
    format,
    target: ['es2020'],
    sourcemap: true,
    minify: false,
    metafile: true,
    logLevel: 'warning',
    external: ['vue'],
  });
  metafiles.push({ label: `${outfile} [${format}]`, entry: entryName, metafile: result.metafile });
  return result.metafile;
}

function toRel(p) {
  return relative(rootDir, resolve(rootDir, p)).replace(/^\.\//, '');
}

function assertIsolation() {
  for (const { label, entry, metafile } of metafiles) {
    for (const input of Object.keys(metafile.inputs)) {
      const rel = toRel(input);
      if (rel.includes('node_modules')) {
        throw new Error(
          `[isolation] "${label}" bundled a node_modules input (${rel}); vue and all peers must stay external`,
        );
      }
      if (!rel.startsWith('src/')) {
        throw new Error(`[isolation] "${label}" pulled out-of-scope input ${rel} (expected src/)`);
      }
    }
    for (const output of Object.values(metafile.outputs)) {
      const imports = output.imports ?? [];
      if (entry === 'core') {
        // The ./core entry must be importable in Node without vue and without
        // a DOM: it may not import anything at all.
        if (imports.length) {
          throw new Error(
            `[isolation] "${label}" (core entry) has imports (${imports
              .map((imp) => imp.path)
              .join(', ')}); dist/core.* must import nothing at all`,
          );
        }
        continue;
      }
      for (const imp of imports) {
        if (imp.external && imp.path !== 'vue') {
          throw new Error(
            `[isolation] "${label}" externalized ${imp.path}; only vue may be external`,
          );
        }
        if (!imp.external) {
          throw new Error(`[isolation] "${label}" left a non-external import ${imp.path}`);
        }
      }
    }
  }
}

function collectExportTargets(node, out) {
  if (typeof node === 'string') {
    if (node.startsWith('./dist/')) out.add(node);
    return;
  }
  if (node && typeof node === 'object') {
    for (const value of Object.values(node)) collectExportTargets(value, out);
  }
}

function assertExportsExist() {
  const pkg = JSON.parse(readFileSync(resolve(rootDir, 'package.json'), 'utf8'));
  const targets = new Set();
  collectExportTargets(pkg.exports, targets);
  const missing = [];
  for (const target of targets) {
    if (!existsSync(resolve(rootDir, target))) missing.push(target);
  }
  if (missing.length) {
    throw new Error(
      `[exports] ${missing.length} declared export target(s) missing from dist:\n  ${missing.join('\n  ')}`,
    );
  }
  return targets.size;
}

function writeMetafile() {
  // Per-entry metafiles (the esbuild analysis for each entry × format) plus a
  // merged inputs/outputs view for quick scanning.
  const entries = {};
  const merged = { inputs: {}, outputs: {} };
  for (const { label, entry, metafile } of metafiles) {
    const format = label.endsWith('[esm]') ? 'esm' : 'cjs';
    entries[entry] = entries[entry] || {};
    entries[entry][format] = metafile;
    Object.assign(merged.inputs, metafile.inputs);
    Object.assign(merged.outputs, metafile.outputs);
  }
  writeFileSync(dist('meta.json'), JSON.stringify({ entries, ...merged }, null, 2));
}

async function build() {
  resetDistDirectory();

  for (const entryName of Object.keys(ENTRIES)) {
    await buildEntry(entryName, 'esm');
    await buildEntry(entryName, 'cjs');
  }

  for (const decl of ['index.d.ts', 'core.d.ts', 'vue.d.ts']) {
    copyFileSync(src(decl), dist(decl));
  }
  copyFileSync(src('styles.css'), dist('vd3-charts.css'));

  writeMetafile();
  assertIsolation();
  const exportCount = assertExportsExist();

  console.log(
    `Built @vanduo-oss/vd3-charts: ${Object.keys(ENTRIES).join(', ')} × (esm + cjs); ${exportCount} export targets verified; isolation + vue-external checks passed.`,
  );
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
