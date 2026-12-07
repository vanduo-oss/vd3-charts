// (split from core.js — see git history for the original single-file layout)
// Theme token resolution + categorical palettes.

import { hasWindow, isElement } from './util.js';

const DEFAULT_COLORS = [
  '#5c7cfa',
  '#228be6',
  '#40c057',
  '#fab005',
  '#fa5252',
  '#12b886',
  '#be4bdb',
  '#fd7e14',
];

/** Okabe–Ito colorblind-safe categorical palette. */
const COLORBLIND_COLORS = [
  '#E69F00',
  '#56B4E9',
  '#009E73',
  '#F0E442',
  '#0072B2',
  '#D55E00',
  '#CC79A7',
  '#999999',
];

/**
 * Resolve the categorical palette for a `palette` option:
 * `'colorblind'` → Okabe–Ito, an array → used per index (wrapping),
 * `'default'`/undefined → the default palette.
 */
export function resolvePalette(palette) {
  if (Array.isArray(palette) && palette.length) return palette.map(String);
  if (palette === 'colorblind') return COLORBLIND_COLORS.slice();
  return DEFAULT_COLORS.slice();
}

export { DEFAULT_COLORS, COLORBLIND_COLORS };

function readToken(style, names, fallback) {
  for (const name of names) {
    const value = style.getPropertyValue(name).trim();
    if (value) return value;
  }
  return fallback;
}

export function resolveTheme(target, overrides = {}, palette) {
  if (!hasWindow()) {
    return {
      fontFamily: 'inherit',
      textColor: '#1a1d20',
      mutedTextColor: '#868e96',
      gridColor: '#e9ecef',
      axisColor: '#ced4da',
      backgroundColor: '#ffffff',
      colors: DEFAULT_COLORS.slice(),
      ...overrides,
    };
  }

  const styleTarget = isElement(target) ? target : document.documentElement;
  const style = getComputedStyle(styleTarget);
  const rootStyle = getComputedStyle(document.documentElement);
  const tokenStyle = {
    getPropertyValue(name) {
      return style.getPropertyValue(name) || rootStyle.getPropertyValue(name);
    },
  };

  const colorEntries = DEFAULT_COLORS.map((fallback, index) => {
    const fromCss = readToken(
      tokenStyle,
      [
        `--vd-chart-${index + 1}`,
        index === 0 ? '--vd-color-primary' : '',
        index === 1 ? '--vd-color-info' : '',
        index === 2 ? '--vd-color-success' : '',
        index === 3 ? '--vd-color-warning' : '',
        index === 4 ? '--vd-color-error' : '',
        index === 0 ? '--color-primary' : '',
        index === 1 ? '--color-info' : '',
        index === 2 ? '--color-success' : '',
      ].filter(Boolean),
      null,
    );
    return { fromCss, value: fromCss || fallback };
  });
  let colors = colorEntries.map((entry) => entry.value);
  if (palette != null && palette !== 'default') {
    // An explicit `palette` option wins over CSS-derived slot values (the
    // package stylesheet always defines :root --vd-chart-N, which previously
    // made every palette prop a silent no-op), and custom arrays keep their
    // full length instead of being truncated at DEFAULT_COLORS' 8 slots.
    colors = resolvePalette(palette);
  }

  return {
    fontFamily: readToken(tokenStyle, ['--vd-font-family-base'], 'inherit'),
    textColor: readToken(tokenStyle, ['--vd-text-primary', '--text-primary'], '#1a1d20'),
    mutedTextColor: readToken(tokenStyle, ['--vd-text-muted', '--text-muted'], '#868e96'),
    gridColor: readToken(
      tokenStyle,
      ['--vd-border-color-light', '--border-color-light', '--vd-border-color'],
      '#e9ecef',
    ),
    axisColor: readToken(tokenStyle, ['--vd-border-color', '--border-color'], '#ced4da'),
    backgroundColor: readToken(tokenStyle, ['--vd-bg-primary', '--bg-primary'], '#ffffff'),
    ...overrides,
    colors: overrides.colors || colors,
  };
}

/**
 * Resolve theme tokens, then apply a `palette` option. An explicit `palette`
 * (`'colorblind'` or an array, full length preserved) wins over CSS-derived
 * `--vd-chart-N` slot values; with no `palette` option the token cascade is
 * used as-is. An explicit `theme.colors` override wins over everything.
 */
export function resolveThemeWithPalette(target, overrides = {}, palette) {
  return resolveTheme(target, overrides, palette);
}
