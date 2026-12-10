/**
 * Shared browser visual, geometric, contrast, tooltip, and structural invariant
 * scanner for `@vanduo-oss/vd3-charts` Playwright gates (Tier 1 & Tier 2).
 */

function parseColor(str) {
  if (!str || str === 'none' || str === 'transparent') return null;
  const rgbMatch = str.match(
    /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/i,
  );
  if (rgbMatch) {
    let a = 1;
    if (rgbMatch[4] !== undefined) {
      a = rgbMatch[4].endsWith('%') ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
    }
    if (a <= 0.05) return null;
    return {
      r: parseFloat(rgbMatch[1]),
      g: parseFloat(rgbMatch[2]),
      b: parseFloat(rgbMatch[3]),
      a,
    };
  }
  const srgbMatch = str.match(
    /color\(\s*srgb\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)(?:\s*\/\s*([\d.eE+-]+%?))?\s*\)/i,
  );
  if (srgbMatch) {
    let a = 1;
    if (srgbMatch[4] !== undefined) {
      a = srgbMatch[4].endsWith('%') ? parseFloat(srgbMatch[4]) / 100 : parseFloat(srgbMatch[4]);
    }
    if (a <= 0.05) return null;
    return {
      r: Math.max(0, Math.min(255, parseFloat(srgbMatch[1]) * 255)),
      g: Math.max(0, Math.min(255, parseFloat(srgbMatch[2]) * 255)),
      b: Math.max(0, Math.min(255, parseFloat(srgbMatch[3]) * 255)),
      a,
    };
  }
  return null;
}

function blendOver(fg, bg) {
  const a = Math.max(0, Math.min(1, fg.a ?? 1));
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function luminance({ r, g, b }) {
  const [rs, gs, bs] = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

export function contrastRatio(c1, c2) {
  const l1 = luminance(c1);
  const l2 = luminance(c2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

function getEffectiveBg(el) {
  let cur = el;
  const layers = [];
  while (cur && cur.nodeType === 1) {
    const bg = parseColor(getComputedStyle(cur).backgroundColor);
    if (bg) {
      layers.push(bg);
      if (bg.a >= 0.98) break;
    }
    cur = cur.parentElement;
  }
  let resolved = { r: 255, g: 255, b: 255, a: 1 };
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    resolved = blendOver(layers[i], resolved);
  }
  return resolved;
}

function inferTextRole(textEl) {
  let cur = textEl.parentElement;
  while (cur && cur.tagName && cur.tagName.toLowerCase() !== 'svg') {
    const cls = typeof cur.className === 'string' ? cur.className : cur.className?.baseVal || '';
    if (cls.includes('vd-chart-legend')) return 'legend';
    if (cls.includes('vd-chart-x-axis') || cls.includes('x-axis')) return 'x-axis';
    if (cls.includes('vd-chart-y-axis') || cls.includes('y-axis')) return 'y-axis';
    if (cls.includes('vd-chart-axis')) return 'axis';
    if (cls.includes('vd-chart-data-label') || cls.includes('data-label')) return 'data-label';
    if (cls.includes('vd-chart-annotation')) return 'annotation';
    if (cls.includes('vd-chart-marks')) return 'mark-label';
    cur = cur.parentElement;
  }
  const ownCls = textEl.getAttribute('class') || '';
  if (ownCls.includes('title')) return 'title';
  if (ownCls.includes('label')) return ownCls;
  return 'text';
}

function isOnMarkRole(role) {
  return (
    role === 'data-label' ||
    role === 'mark-label' ||
    (role.includes('label') &&
      !role.includes('axis-label') &&
      !role.includes('center-label') &&
      !role.includes('center-sublabel'))
  );
}

function resolveSurfaceBehindText(textEl, svg, containerBg) {
  const r = textEl.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const stack = document.elementsFromPoint(cx, cy);
  const markTags = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon']);
  for (const hit of stack) {
    if (!hit || hit === textEl || textEl.contains(hit)) continue;
    const tag = hit.tagName ? hit.tagName.toLowerCase() : '';
    if (tag === 'text' || tag === 'tspan') continue;
    const cls = typeof hit.className === 'string' ? hit.className : hit.className?.baseVal || '';
    if (
      cls.includes('vd-chart-tooltip') ||
      cls.includes('vd-chart-crosshair') ||
      cls.includes('vd-chart-focus-ring') ||
      cls.includes('vd-chart-brush-rect')
    ) {
      continue;
    }
    if (hit === svg || !svg.contains(hit)) break;
    if (markTags.has(tag)) {
      const cs = getComputedStyle(hit);
      const fill = parseColor(cs.fill);
      if (!fill) continue;
      const fillOpacity = parseFloat(cs.fillOpacity);
      const opacity = parseFloat(cs.opacity);
      const effA =
        fill.a *
        (Number.isFinite(fillOpacity) ? fillOpacity : 1) *
        (Number.isFinite(opacity) ? opacity : 1);
      if (effA <= 0.1) continue;
      return {
        surface: blendOver({ ...fill, a: effA }, containerBg),
        onMarkShape: true,
      };
    }
  }
  return { surface: containerBg, onMarkShape: false };
}

function round(n) {
  return Math.round(n * 10) / 10;
}

const GEOM_ATTRS = [
  'd',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'width',
  'height',
  'points',
  'transform',
];

function validateSVGString(svgString) {
  const issues = [];
  if (!svgString || !svgString.startsWith('<svg')) {
    issues.push('toSVG() did not start with <svg');
    return issues;
  }
  if (!svgString.includes('xmlns=')) {
    issues.push('toSVG() missing xmlns attribute');
  }
  if (svgString.includes('vd-chart-focus-ring')) {
    issues.push('toSVG() leaked transient .vd-chart-focus-ring');
  }
  if (/\b(?:NaN|Infinity|-Infinity|undefined)\b/.test(svgString)) {
    issues.push('toSVG() contains NaN/Infinity/undefined');
  }
  return issues;
}

/**
 * Inspect all `.vd-chart-root` elements currently mounted in the page.
 * Returns summary counters, per-chart metrics, and actionable violation details.
 */
export function auditPageVisualInvariants(options = {}) {
  const expectedEmptyIds = new Set(options.expectedEmptyIds || []);
  const instancesMap = options.instances || window.__vdInstances || {};
  const checkToSVG = options.checkToSVG !== false;
  const checkA11y = options.checkA11y !== false;

  const docScrollWidth = document.documentElement.scrollWidth;
  const innerWidth = window.innerWidth;
  const horizontalOverflowPx = Math.max(0, docScrollWidth - innerWidth);

  const overflowingElements = [];
  if (horizontalOverflowPx > 1) {
    const candidates = document.querySelectorAll(
      'main *, section, article, .vd-chart-root, svg, table',
    );
    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > innerWidth + 2) {
        const tag = el.tagName.toLowerCase();
        const cls = typeof el.className === 'string' ? el.className : el.className?.baseVal || '';
        const tid = el.getAttribute('data-testid') || '';
        overflowingElements.push({
          selector: `${tag}${tid ? `[data-testid="${tid}"]` : ''}${cls ? '.' + cls.trim().split(/\s+/).slice(0, 2).join('.') : ''}`,
          right: round(r.right),
          overflowPx: round(r.right - innerWidth),
          width: round(r.width),
        });
        if (overflowingElements.length >= 12) break;
      }
    }
  }

  const roots = Array.from(document.querySelectorAll('.vd-chart-root'));
  const violations = [];
  const charts = roots.map((root, idx) => {
    const card =
      root.closest('[data-testid]') ||
      root.closest('article, .demo-card, .stress-card, .theme-panel, .edge-card') ||
      root.parentElement;
    const testId = card?.getAttribute('data-testid') || `chart-${idx + 1}`;
    const chartType = card?.getAttribute('data-chart-type') || '';
    const expectedEmpty =
      card?.getAttribute('data-expected-empty') === 'true' || expectedEmptyIds.has(testId);
    const isZoomed = card?.getAttribute('data-zoomed') === 'true';
    const dataTableOff = card?.getAttribute('data-table-off') === 'true';

    const svg = root.querySelector('svg');
    const canvas = root.querySelector('canvas.vd-chart-canvas');
    const emptyEl = root.querySelector('.vd-chart-empty');
    const onMarkCandidates = [];

    const rootRect = root.getBoundingClientRect();
    const parentRect = root.parentElement ? root.parentElement.getBoundingClientRect() : rootRect;
    const cardRect = card ? card.getBoundingClientRect() : rootRect;
    const svgRect = svg ? svg.getBoundingClientRect() : null;

    const verticalOverflowParentPx = round(Math.max(0, rootRect.height - parentRect.height));
    const verticalOverflowCardPx = round(Math.max(0, rootRect.bottom - cardRect.bottom));
    const hasVisibleTable = Boolean(
      root.querySelector('.vd-chart-data-table:not(.vd-chart-sr-only)'),
    );
    const minHeightInflationPx =
      svgRect && !hasVisibleTable && rootRect.height > svgRect.height + 2
        ? round(rootRect.height - svgRect.height)
        : 0;
    const horizontalOverflowRootVsCardPx = round(Math.max(0, rootRect.right - cardRect.right));
    const horizontalOverflowSvgVsRootPx = svgRect
      ? round(Math.max(0, svgRect.right - rootRect.right))
      : 0;

    // Bad SVG geometry
    const badGeom = [];
    if (svg) {
      for (const el of svg.querySelectorAll('*')) {
        for (const attr of GEOM_ATTRS) {
          const val = el.getAttribute(attr);
          if (val && /\b(?:NaN|Infinity|-Infinity|undefined)\b/.test(val)) {
            badGeom.push({ tag: el.tagName, attr, val: val.slice(0, 60) });
          }
        }
      }
    }

    // Marks & canvas pixel check
    const marksGroup = svg?.querySelector('.vd-chart-marks');
    const svgMarkCount = marksGroup
      ? marksGroup.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon').length
      : svg
        ? svg.querySelectorAll('path, rect, circle, ellipse, polygon').length
        : 0;

    let canvasNonEmpty = 0;
    if (canvas) {
      try {
        const ctx = canvas.getContext('2d');
        if (ctx && canvas.width > 0 && canvas.height > 0) {
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          for (let i = 3; i < img.length; i += 64) {
            if (img[i] > 10) canvasNonEmpty += 1;
          }
        }
      } catch {
        // ignore
      }
    }

    const isBlank = !emptyEl && svgMarkCount === 0 && (!canvas || canvasNonEmpty === 0);
    const unexpectedEmpty = Boolean(emptyEl) && !expectedEmpty;

    // Text boxes, clipping, overlaps, and WCAG contrast (non-mark AND on-mark)
    const bg = getEffectiveBg(root);
    const textBoxes = [];
    const clippedTexts = [];
    const lowContrastNonMark = [];
    const lowContrastOnMark = [];

    if (svg) {
      for (const t of svg.querySelectorAll('text')) {
        const txt = (t.textContent || '').trim();
        if (!txt) continue;
        const cs = getComputedStyle(t);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) {
          continue;
        }
        const r = t.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;

        const role = inferTextRole(t);
        const onMark = isOnMarkRole(role);
        const fillColor = parseColor(cs.fill);
        if (fillColor) {
          if (onMark) {
            onMarkCandidates.push({ el: t, txt, role, fillCss: cs.fill, fillColor });
          } else {
            const fg = blendOver(fillColor, bg);
            const contrast = contrastRatio(fg, bg);
            if (contrast < 3.0) {
              lowContrastNonMark.push({
                text: txt.slice(0, 40),
                role,
                fill: cs.fill,
                bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`,
                contrast,
              });
            }
          }
        }

        textBoxes.push({
          text: txt,
          role,
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        });

        const clipReasons = [];
        if (r.left < rootRect.left - 1.5)
          clipReasons.push(`left-root:${round(rootRect.left - r.left)}px`);
        if (r.right > rootRect.right + 1.5) {
          clipReasons.push(`right-root:${round(r.right - rootRect.right)}px`);
        }
        if (svgRect) {
          if (r.top < svgRect.top - 1.5)
            clipReasons.push(`top-svg:${round(svgRect.top - r.top)}px`);
          if (r.bottom > svgRect.bottom + 1.5) {
            clipReasons.push(`bottom-svg:${round(r.bottom - svgRect.bottom)}px`);
          }
        }
        if (r.right > cardRect.right + 1.5) {
          clipReasons.push(`right-card:${round(r.right - cardRect.right)}px`);
        }
        if (r.left < cardRect.left - 1.5) {
          clipReasons.push(`left-card:${round(cardRect.left - r.left)}px`);
        }
        if (r.bottom > cardRect.bottom + 1.5) {
          clipReasons.push(`bottom-card:${round(r.bottom - cardRect.bottom)}px`);
        }
        if (clipReasons.length > 0) {
          clippedTexts.push({ text: txt.slice(0, 45), role, reasons: clipReasons });
        }
      }
    }

    const overlaps = [];
    for (let i = 0; i < textBoxes.length; i += 1) {
      const a = textBoxes[i];
      for (let j = i + 1; j < textBoxes.length; j += 1) {
        const b = textBoxes[j];
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 1.5 && oy > 1.5) {
          const area = ox * oy;
          const minArea = Math.min(a.width * a.height, b.width * b.height);
          const ratio = minArea > 0 ? area / minArea : 0;
          if (ratio > 0.05) {
            overlaps.push({
              a: a.text.slice(0, 35),
              aRole: a.role,
              b: b.text.slice(0, 35),
              bRole: b.role,
              overlapPx: `${round(ox)}x${round(oy)}`,
              ratio: Number(ratio.toFixed(2)),
            });
          }
        }
      }
    }

    let clippedMarkCount = 0;
    if (marksGroup && svgRect && !isZoomed) {
      for (const m of marksGroup.querySelectorAll('path, rect, circle, ellipse, polygon')) {
        const r = m.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (
          r.left < rootRect.left - 3 ||
          r.right > rootRect.right + 3 ||
          r.top < svgRect.top - 3 ||
          r.bottom > svgRect.bottom + 3
        ) {
          clippedMarkCount += 1;
        }
      }
    }

    // A11y & toSVG structural integrity
    const a11yIssues = [];
    if (checkA11y && !emptyEl && svg) {
      const roleAttr = svg.getAttribute('role') || '';
      const hasRole =
        roleAttr.includes('graphics-document') ||
        roleAttr === 'img' ||
        Boolean(svg.getAttribute('aria-label')) ||
        Boolean(svg.getAttribute('aria-labelledby'));
      if (!hasRole) a11yIssues.push('svg missing graphics-document/img role or aria label');
      if (!dataTableOff && !root.querySelector('table.vd-chart-data-table')) {
        a11yIssues.push('missing .vd-chart-data-table');
      }
    }

    // Evaluate on-mark label contrast after all bounding boxes for this chart are collected
    // so scrolling an off-screen chart into the viewport for elementsFromPoint() never shifts sibling rects.
    for (const item of onMarkCandidates) {
      const r = item.el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (cy < 2 || cy > window.innerHeight - 2 || cx < 2 || cx > window.innerWidth - 2) {
        item.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
      const { surface, onMarkShape } = resolveSurfaceBehindText(item.el, svg, bg);
      const fg = blendOver(item.fillColor, surface);
      const contrast = contrastRatio(fg, surface);
      if (contrast < 3.0) {
        lowContrastOnMark.push({
          text: item.txt.slice(0, 40),
          role: item.role,
          onMarkShape,
          fill: item.fillCss,
          surface: `rgb(${Math.round(surface.r)},${Math.round(surface.g)},${Math.round(surface.b)})`,
          contrast,
        });
      }
    }

    const svgExportIssues = [];
    if (
      checkToSVG &&
      !emptyEl &&
      instancesMap[testId] &&
      typeof instancesMap[testId].toSVG === 'function'
    ) {
      svgExportIssues.push(...validateSVGString(instancesMap[testId].toSVG()));
    }

    const clip = svg?.querySelector('clipPath rect');
    const plotBox = clip
      ? {
          left: Number(clip.getAttribute('x')),
          top: Number(clip.getAttribute('y')),
          width: Number(clip.getAttribute('width')),
          height: Number(clip.getAttribute('height')),
        }
      : null;

    const chartHasOverflow =
      verticalOverflowParentPx > 1.5 ||
      verticalOverflowCardPx > 1.5 ||
      minHeightInflationPx > 2 ||
      horizontalOverflowRootVsCardPx > 1.5 ||
      horizontalOverflowSvgVsRootPx > 1.5;

    if (badGeom.length > 0)
      violations.push({ testId, chartType, kind: 'badGeom', detail: badGeom.slice(0, 3) });
    if (isBlank)
      violations.push({
        testId,
        chartType,
        kind: 'blank',
        detail: { svgMarkCount, canvasNonEmpty },
      });
    if (unexpectedEmpty) {
      violations.push({
        testId,
        chartType,
        kind: 'unexpectedEmpty',
        detail: emptyEl?.textContent?.trim() || '',
      });
    }
    if (overlaps.length > 0)
      violations.push({ testId, chartType, kind: 'textOverlap', detail: overlaps.slice(0, 4) });
    if (clippedTexts.length > 0) {
      violations.push({ testId, chartType, kind: 'clippedText', detail: clippedTexts.slice(0, 4) });
    }
    if (clippedMarkCount > 0) {
      violations.push({ testId, chartType, kind: 'clippedMark', detail: { clippedMarkCount } });
    }
    if (chartHasOverflow) {
      violations.push({
        testId,
        chartType,
        kind: 'containerOverflow',
        detail: {
          verticalOverflowParentPx,
          verticalOverflowCardPx,
          minHeightInflationPx,
          horizontalOverflowRootVsCardPx,
          horizontalOverflowSvgVsRootPx,
        },
      });
    }
    if (lowContrastNonMark.length > 0) {
      violations.push({
        testId,
        chartType,
        kind: 'lowContrastNonMark',
        detail: lowContrastNonMark.slice(0, 4),
      });
    }
    if (lowContrastOnMark.length > 0) {
      violations.push({
        testId,
        chartType,
        kind: 'lowContrastOnMark',
        detail: lowContrastOnMark.slice(0, 4),
      });
    }
    if (a11yIssues.length > 0)
      violations.push({ testId, chartType, kind: 'a11y', detail: a11yIssues });
    if (svgExportIssues.length > 0) {
      violations.push({ testId, chartType, kind: 'toSVG', detail: svgExportIssues });
    }

    return {
      index: idx,
      testId,
      chartType,
      plotBox,
      svgMarkCount,
      canvasNonEmpty,
      isBlank,
      unexpectedEmpty,
      badGeomCount: badGeom.length,
      overlapCount: overlaps.length,
      clippedTextCount: clippedTexts.length,
      clippedMarkCount,
      hasOverflow: chartHasOverflow,
      lowContrastNonMarkCount: lowContrastNonMark.length,
      lowContrastOnMarkCount: lowContrastOnMark.length,
      a11yIssuesCount: a11yIssues.length,
      svgExportIssuesCount: svgExportIssues.length,
    };
  });

  window.scrollTo(0, 0);

  if (horizontalOverflowPx > 1) {
    violations.push({
      testId: 'page',
      chartType: 'viewport',
      kind: 'horizontalPageOverflow',
      detail: { horizontalOverflowPx: round(horizontalOverflowPx), overflowingElements },
    });
  }

  const summary = {
    chartCount: charts.length,
    horizontalPageOverflowPx: round(horizontalOverflowPx),
    chartsWithBadGeom: charts.filter((c) => c.badGeomCount > 0).length,
    blankCharts: charts.filter((c) => c.isBlank).length,
    unexpectedEmptyCharts: charts.filter((c) => c.unexpectedEmpty).length,
    chartsWithTextOverlaps: charts.filter((c) => c.overlapCount > 0).length,
    chartsWithClippedText: charts.filter((c) => c.clippedTextCount > 0).length,
    chartsWithClippedMarks: charts.filter((c) => c.clippedMarkCount > 0).length,
    chartsWithContainerOverflow: charts.filter((c) => c.hasOverflow).length,
    chartsWithLowContrastNonMark: charts.filter((c) => c.lowContrastNonMarkCount > 0).length,
    chartsWithLowContrastOnMark: charts.filter((c) => c.lowContrastOnMarkCount > 0).length,
    chartsWithA11yIssues: charts.filter((c) => c.a11yIssuesCount > 0).length,
    chartsWithToSVGIssues: charts.filter((c) => c.svgExportIssuesCount > 0).length,
    totalViolations: violations.length,
  };

  return { summary, charts, violations };
}

/**
 * Find a hoverable coordinate on a chart card (guaranteed on-mark point or canvas plot center).
 */
export function getHoverTargetForCard(testId) {
  const card = document.querySelector(`[data-testid="${testId}"]`);
  if (!card) return null;
  card.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  const root = card.querySelector('.vd-chart-root');
  if (!root) return null;
  const mark = root.querySelector('.vd-chart-marks [data-vd-mark-key]');
  if (mark) {
    const r = mark.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      const candidates = [
        [r.left + r.width * 0.5, r.top + r.height * 0.5],
        [r.left + r.width * 0.25, r.top + r.height * 0.5],
        [r.left + r.width * 0.75, r.top + r.height * 0.5],
        [r.left + r.width * 0.5, r.top + r.height * 0.25],
        [r.left + r.width * 0.5, r.top + r.height * 0.75],
      ];
      for (const [px, py] of candidates) {
        const hits = document.elementsFromPoint(px, py);
        if (hits.some((el) => el === mark || mark.contains(el))) {
          return { x: px, y: py, mode: 'svg' };
        }
      }
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, mode: 'svg' };
    }
  }
  const canvas = root.querySelector('canvas.vd-chart-canvas');
  const clip = root.querySelector('clipPath rect');
  if (canvas && clip) {
    const svgBox = root.querySelector('svg').getBoundingClientRect();
    const px = Number(clip.getAttribute('x')) + Number(clip.getAttribute('width')) * 0.5;
    const py = Number(clip.getAttribute('y')) + Number(clip.getAttribute('height')) * 0.5;
    return { x: svgBox.left + px, y: svgBox.top + py, mode: 'canvas' };
  }
  return null;
}

/**
 * Verify visible tooltip bounds, horizontal page overflow, and WCAG contrast.
 */
export function inspectActiveTooltip(testId) {
  const card = document.querySelector(`[data-testid="${testId}"]`);
  const root = card?.querySelector('.vd-chart-root');
  const tt = root?.querySelector('.vd-chart-tooltip');
  if (!tt) return { ok: false, reason: 'missing .vd-chart-tooltip' };
  const visible = tt.classList.contains('is-visible');
  const text = (tt.textContent || '').trim();
  if (!visible || !text) {
    return { ok: false, reason: `tooltip not visible (visible=${visible}, text="${text}")` };
  }
  const r = tt.getBoundingClientRect();
  const cs = getComputedStyle(tt);
  const rootBg = getEffectiveBg(root);
  const rawTtBg = parseColor(cs.backgroundColor);
  const ttBg = rawTtBg ? blendOver(rawTtBg, rootBg) : rootBg;
  const rawColor = parseColor(cs.color);
  const fg = rawColor ? blendOver(rawColor, ttBg) : { r: 0, g: 0, b: 0, a: 1 };
  const contrast = contrastRatio(fg, ttBg);
  const hOverflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);

  const issues = [];
  if (r.left < -1) issues.push(`left:${round(r.left)}`);
  if (r.right > window.innerWidth + 1) {
    issues.push(`right:${round(r.right)}>${window.innerWidth}`);
  }
  if (r.top < -1) issues.push(`top:${round(r.top)}`);
  if (hOverflow > 1) issues.push(`pageHorizontalOverflow:${round(hOverflow)}`);
  if (contrast < 3.0) issues.push(`lowContrast:${contrast}`);

  return {
    ok: issues.length === 0,
    issues,
    contrast,
    rect: { left: round(r.left), right: round(r.right), top: round(r.top), width: round(r.width) },
    text: text.slice(0, 60),
  };
}

if (typeof window !== 'undefined') {
  window.__vdVisualAudit = {
    auditPageVisualInvariants,
    getHoverTargetForCard,
    inspectActiveTooltip,
  };
}
