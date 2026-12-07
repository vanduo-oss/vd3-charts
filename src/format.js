// (split from core.js — see git history for the original single-file layout)
// Number/date formatting with `locale` + global formatter override support.

// Shared default number formatting. `|v| >= 1000` uses locale grouping; other
// magnitudes keep the 1.x `toFixed(3)` rendering byte-identical — EXCEPT non-zero
// values below 0.0005, which `toFixed(3)` would collapse to "0" (data loss);
// those fall back to 3 significant digits.
function defaultFormatNumber(value) {
  if (!Number.isFinite(value)) return '';
  if (Math.abs(value) >= 1000) return value.toLocaleString();
  const fixed = Number(value.toFixed(3));
  if (fixed !== 0 || value === 0) return String(fixed);
  return String(Number(value.toPrecision(3)));
}

export function formatNumber(value) {
  return defaultFormatNumber(value);
}

export function formatTick(value, formatter) {
  if (typeof formatter === 'function') return formatter(value);
  if (value instanceof Date) {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(value);
  }
  return formatNumber(Number(value));
}

export function formatCategory(value) {
  return value == null ? '' : String(value);
}

// Legacy 1.x number formatting — kept byte-identical (for every magnitude 1.x
// rendered non-zero) when no `locale` and no global formatter override is set
// (dom-stability goldens depend on it). Sub-milli non-zero values use
// toPrecision(3) so they don't collapse to "0".
function legacyFormatNumber(value) {
  return defaultFormatNumber(value);
}

let globalNumberFormatter = null;

/**
 * Install a global number-formatter override used for ALL Intl-independent
 * number output (ticks, data labels, tooltips, aria-labels, data table).
 * Pass `null` to restore the default. The per-chart `locale` option applies
 * when no global override is installed.
 */
export function setNumberFormatter(fn) {
  globalNumberFormatter = typeof fn === 'function' ? fn : null;
}

/** The installed global number formatter, or `null`. */
export function getNumberFormatter() {
  return globalNumberFormatter;
}

/**
 * Calendar-interval-aware multi-level time tick format (d3-style): coarser
 * intervals show coarser units. `interval` is one of the TIME_INTERVALS names.
 */
export function formatTimeTick(value, interval, locale) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const fmt = (options) => new Intl.DateTimeFormat(locale, options).format(date);
  switch (interval) {
    case 'year':
      return fmt({ year: 'numeric' });
    case 'month':
    case '3month':
      return fmt({ month: 'short', year: 'numeric' });
    case 'week':
    case 'day':
      return fmt({ month: 'short', day: 'numeric' });
    case '12hour':
    case '6hour':
    case '3hour':
    case 'hour':
      return fmt({ hour: 'numeric', minute: '2-digit' });
    case '15minute':
    case '5minute':
    case 'minute':
      return fmt({ hour: 'numeric', minute: '2-digit' });
    default:
      return fmt({ hour: 'numeric', minute: '2-digit', second: '2-digit' });
  }
}

/**
 * Per-chart formatter bundle bound to `options.locale` (and the global
 * override). With neither set, output is byte-identical to 1.x.
 */
export function createFormatter(options = {}) {
  const locale = typeof options.locale === 'string' && options.locale ? options.locale : undefined;
  const number = (value) => {
    if (!Number.isFinite(value)) return '';
    if (globalNumberFormatter) return String(globalNumberFormatter(value));
    if (locale) return new Intl.NumberFormat(locale).format(value);
    return legacyFormatNumber(value);
  };
  const date = (value, dateOptions) =>
    new Intl.DateTimeFormat(locale, dateOptions).format(
      value instanceof Date ? value : new Date(value),
    );
  const tick = (value, formatter) => {
    if (typeof formatter === 'function') return formatter(value);
    if (value instanceof Date) return date(value, { month: 'short', day: 'numeric' });
    return number(Number(value));
  };
  const timeTick = (value, interval) => formatTimeTick(value, interval, locale);
  return { number, date, tick, timeTick, locale };
}

export { legacyFormatNumber };
