// src/components/diagnostics-drawer.js
// Lightweight, ~5 Hz throttled live math diagnostics drawer (Foxglove / Isaac Sim style).
// Zero dependencies · Zero DOM thrashing · Pauses all DOM work when collapsed · textContent only.

const SVG_NS = 'http://www.w3.org/2000/svg';
const STYLE_ID = 'vectrasim-diagnostics-drawer-styles';
const MOBILE_BP = 768;

function injectStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .vdd-root {
      --vdd-bg: rgba(13, 19, 29, 0.94);
      --vdd-head-bg: rgba(16, 24, 38, 0.96);
      --vdd-cell-bg: #141d2b;
      --vdd-track: #080d14;
      --vdd-border: rgba(148, 163, 184, 0.20);
      --vdd-border-soft: rgba(148, 163, 184, 0.12);
      --vdd-text: #f1f5f9;
      --vdd-text-2: #cbd5e1;
      --vdd-muted: #8392a6;
      --vdd-accent: #10b981;
      --vdd-accent-soft: rgba(16, 185, 129, 0.16);
      --vdd-sky: #38bdf8;
      --vdd-warn: #f59e0b;
      --vdd-danger: #ef4444;
      --vdd-shadow: 0 14px 36px rgba(0, 0, 0, 0.50);

      position: absolute;
      z-index: 38;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      color: var(--vdd-text);
      user-select: none;
      -webkit-user-select: none;
      -webkit-font-smoothing: antialiased;
      pointer-events: auto;
    }

    body.day-mode .vdd-root,
    body.light-theme .vdd-root,
    .vdd-root[data-theme="light"] {
      --vdd-bg: rgba(255, 255, 255, 0.95);
      --vdd-head-bg: rgba(248, 249, 247, 0.98);
      --vdd-cell-bg: #f8f9f7;
      --vdd-track: #e6ece8;
      --vdd-border: #d5ddd9;
      --vdd-border-soft: #e6ece8;
      --vdd-text: #16211e;
      --vdd-text-2: #2e3e38;
      --vdd-muted: #4c5e57;
      --vdd-accent: #09674e;
      --vdd-accent-soft: rgba(9, 103, 78, 0.12);
      --vdd-sky: #0284c7;
      --vdd-warn: #b45309;
      --vdd-danger: #dc2626;
      --vdd-shadow: 0 12px 30px rgba(22, 33, 30, 0.16);
    }

    .vdd-root.vdd-pos-bottom-left  { bottom: var(--vdd-y, 14px); left: var(--vdd-x, 12px); }
    .vdd-root.vdd-pos-bottom-right { bottom: var(--vdd-y, 14px); right: var(--vdd-x, 12px); }
    .vdd-root.vdd-pos-top-right    { top: var(--vdd-y, 56px); right: var(--vdd-x, 12px); }
    .vdd-root.vdd-pos-top-left     { top: var(--vdd-y, 56px); left: var(--vdd-x, 12px); }

    .vdd-pill {
      appearance: none;
      display: none;
      align-items: center;
      gap: 7px;
      height: 30px;
      padding: 0 10px 0 9px;
      border-radius: 999px;
      border: 1px solid var(--vdd-border);
      background: var(--vdd-bg);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.34);
      color: var(--vdd-text-2);
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10.5px;
      font-weight: 500;
      line-height: 1;
      white-space: nowrap;
      cursor: pointer;
      transition: border-color 0.14s ease, color 0.14s ease;
    }

    .vdd-pill:hover {
      border-color: var(--vdd-accent);
      color: var(--vdd-text);
    }

    .vdd-pill:focus-visible,
    .vdd-close:focus-visible {
      outline: 2px solid var(--vdd-accent);
      outline-offset: 2px;
    }

    .vdd-pill-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--vdd-accent);
      flex-shrink: 0;
    }

    .vdd-kbd {
      padding: 1px 5px;
      border-radius: 4px;
      border: 1px solid var(--vdd-border);
      background: var(--vdd-cell-bg);
      color: var(--vdd-muted);
      font-size: 9.5px;
      font-weight: 600;
    }

    .vdd-root.is-collapsed .vdd-pill { display: inline-flex; }
    .vdd-root.is-collapsed .vdd-panel { display: none; }

    .vdd-panel {
      width: 316px;
      max-width: min(316px, calc(100vw - 24px));
      max-height: min(62vh, 450px);
      display: flex;
      flex-direction: column;
      background: var(--vdd-bg);
      border: 1px solid var(--vdd-border);
      border-radius: 10px;
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      box-shadow: var(--vdd-shadow);
      overflow: hidden;
    }

    .vdd-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 10px 9px 12px;
      background: var(--vdd-head-bg);
      border-bottom: 1px solid var(--vdd-border-soft);
      flex-shrink: 0;
    }

    .vdd-head-left {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }

    .vdd-title {
      margin: 0;
      font-family: 'Space Grotesk', 'Inter', sans-serif;
      font-size: 12.5px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--vdd-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .vdd-head-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .vdd-rate {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px;
      color: var(--vdd-muted);
      font-variant-numeric: tabular-nums;
    }

    .vdd-close {
      appearance: none;
      width: 24px;
      height: 24px;
      border-radius: 5px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--vdd-muted);
      font-size: 16px;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }

    .vdd-close:hover {
      background: var(--vdd-cell-bg);
      border-color: var(--vdd-border-soft);
      color: var(--vdd-text);
    }

    .vdd-body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      scrollbar-width: thin;
      scrollbar-color: var(--vdd-border) transparent;
    }

    .vdd-sec {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--vdd-border-soft);
    }

    .vdd-sec:last-child {
      padding-bottom: 0;
      border-bottom: 0;
    }

    .vdd-sec-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .vdd-sec-lbl {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--vdd-muted);
    }

    .vdd-sec-cap {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px;
      color: var(--vdd-muted);
      font-variant-numeric: tabular-nums;
    }

    .vdd-mat-grid {
      display: grid;
      gap: 3px;
      align-items: center;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }

    .vdd-mat-hdr {
      font-size: 9px;
      font-weight: 600;
      color: var(--vdd-muted);
      text-align: center;
      padding: 1px 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .vdd-mat-rhdr {
      font-size: 9px;
      font-weight: 600;
      color: var(--vdd-muted);
      text-align: right;
      padding-right: 4px;
      white-space: nowrap;
    }

    .vdd-mat-cell {
      padding: 4px 3px;
      border-radius: 4px;
      border: 1px solid var(--vdd-border-soft);
      background: var(--vdd-cell-bg);
      color: var(--vdd-text);
      font-size: 9.5px;
      font-weight: 500;
      text-align: right;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: background-color 0.14s ease;
    }

    .vdd-bars {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .vdd-bar-row {
      display: grid;
      grid-template-columns: 62px minmax(0, 1fr) 54px;
      align-items: center;
      gap: 7px;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }

    .vdd-bar-lbl {
      font-size: 10px;
      color: var(--vdd-text-2);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .vdd-bar-svg {
      display: block;
      width: 100%;
      height: 12px;
      overflow: visible;
    }

    .vdd-bar-val {
      font-size: 10px;
      font-weight: 600;
      color: var(--vdd-text);
      text-align: right;
      white-space: nowrap;
    }

    .vdd-kv {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 5px;
    }

    .vdd-kv-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 5px 7px;
      border-radius: 5px;
      background: var(--vdd-cell-bg);
      border: 1px solid var(--vdd-border-soft);
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
      min-width: 0;
    }

    .vdd-kv-row.is-full {
      grid-column: 1 / -1;
    }

    .vdd-kv-k {
      font-size: 9.5px;
      color: var(--vdd-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .vdd-kv-v {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--vdd-text);
      white-space: nowrap;
    }

    .vdd-status-ok     { color: var(--vdd-accent) !important; }
    .vdd-status-warn   { color: var(--vdd-warn) !important; }
    .vdd-status-danger { color: var(--vdd-danger) !important; }
    .vdd-status-sky    { color: var(--vdd-sky) !important; }

    @media (max-width: 768px) {
      .vdd-root.vdd-pos-bottom-left,
      .vdd-root.vdd-pos-bottom-right {
        bottom: var(--vdd-y-mobile, 70px);
      }
      .vdd-kbd {
        display: none;
      }
    }
  `;
  document.head.appendChild(style);
}

function elSvg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function isEditableTarget(el) {
  if (!el || el === document.body) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest && el.closest('[contenteditable="true"]'));
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function defaultFormatNum(v, precision = 3) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs < 1e-6) return '0';
  if (abs >= 1000) return n.toFixed(0);
  if (abs >= 100) return n.toFixed(1);
  if (abs < 1e-3) return n.toExponential(1);
  return n.toFixed(precision);
}

function resolveStatusColor(status, fallback) {
  if (status === 'danger') return 'var(--vdd-danger)';
  if (status === 'warn') return 'var(--vdd-warn)';
  if (status === 'ok') return 'var(--vdd-accent)';
  if (status === 'sky') return 'var(--vdd-sky)';
  return fallback || 'var(--vdd-accent)';
}

function matrixCellBg(val, maxAbs, signed, isLight) {
  const n = Number(val);
  if (!Number.isFinite(n) || maxAbs <= 1e-12) return '';
  const norm = clamp(Math.abs(n) / maxAbs, 0, 1);
  if (norm < 0.03) return '';
  const alpha = (isLight ? 0.07 : 0.09) + norm * (isLight ? 0.24 : 0.34);

  if (!signed) {
    if (norm > 0.78) return `rgba(245, 158, 11, ${alpha.toFixed(3)})`;
    return isLight
      ? `rgba(9, 103, 78, ${alpha.toFixed(3)})`
      : `rgba(16, 185, 129, ${alpha.toFixed(3)})`;
  }

  if (n >= 0) {
    return isLight
      ? `rgba(9, 103, 78, ${alpha.toFixed(3)})`
      : `rgba(16, 185, 129, ${alpha.toFixed(3)})`;
  }
  return isLight
    ? `rgba(2, 132, 199, ${alpha.toFixed(3)})`
    : `rgba(56, 189, 248, ${alpha.toFixed(3)})`;
}

function buildMatrixSection(spec) {
  const secEl = document.createElement('div');
  secEl.className = 'vdd-sec';

  const head = document.createElement('div');
  head.className = 'vdd-sec-head';
  const lbl = document.createElement('span');
  lbl.className = 'vdd-sec-lbl';
  lbl.textContent = spec.label || 'Matrix';
  const cap = document.createElement('span');
  cap.className = 'vdd-sec-cap';
  cap.textContent = spec.caption || '';
  head.append(lbl, cap);

  const grid = document.createElement('div');
  grid.className = 'vdd-mat-grid';
  secEl.append(head, grid);

  let curRows = 0;
  let curCols = 0;
  let cellEls = [];
  let rowHdrEls = [];
  let colHdrEls = [];

  function ensureDims(rows, cols, rowLabels, colLabels) {
    if (rows === curRows && cols === curCols && cellEls.length === rows * cols) {
      if (Array.isArray(rowLabels)) {
        for (let r = 0; r < rows; r++) {
          if (rowHdrEls[r] && rowLabels[r] !== undefined) rowHdrEls[r].textContent = String(rowLabels[r]);
        }
      }
      if (Array.isArray(colLabels)) {
        for (let c = 0; c < cols; c++) {
          if (colHdrEls[c] && colLabels[c] !== undefined) colHdrEls[c].textContent = String(colLabels[c]);
        }
      }
      return;
    }

    curRows = rows;
    curCols = cols;
    cellEls = [];
    rowHdrEls = [];
    colHdrEls = [];
    grid.replaceChildren();

    const hasRowHdrs = Boolean(rowLabels && rowLabels.length);
    const hasColHdrs = Boolean(colLabels && colLabels.length);
    grid.style.gridTemplateColumns = hasRowHdrs
      ? `32px repeat(${cols}, minmax(0, 1fr))`
      : `repeat(${cols}, minmax(0, 1fr))`;

    if (hasColHdrs) {
      if (hasRowHdrs) {
        const corner = document.createElement('span');
        corner.className = 'vdd-mat-hdr';
        grid.appendChild(corner);
      }
      for (let c = 0; c < cols; c++) {
        const h = document.createElement('span');
        h.className = 'vdd-mat-hdr';
        h.textContent = colLabels[c] !== undefined ? String(colLabels[c]) : `c${c}`;
        colHdrEls.push(h);
        grid.appendChild(h);
      }
    }

    for (let r = 0; r < rows; r++) {
      if (hasRowHdrs) {
        const rh = document.createElement('span');
        rh.className = 'vdd-mat-rhdr';
        rh.textContent = rowLabels[r] !== undefined ? String(rowLabels[r]) : `r${r}`;
        rowHdrEls.push(rh);
        grid.appendChild(rh);
      }
      for (let c = 0; c < cols; c++) {
        const cell = document.createElement('span');
        cell.className = 'vdd-mat-cell';
        cell.textContent = '0';
        cellEls.push(cell);
        grid.appendChild(cell);
      }
    }
  }

  ensureDims(
    Math.max(1, Number(spec.rows) || 3),
    Math.max(1, Number(spec.cols) || 3),
    spec.rowLabels || null,
    spec.colLabels || null
  );

  const precision = Number.isFinite(spec.precision) ? spec.precision : 2;
  const signed = spec.signed !== false;
  const fmtFn = typeof spec.format === 'function' ? spec.format : (v) => defaultFormatNum(v, precision);

  return {
    el: secEl,
    update(payload, isLight) {
      if (!payload) return;
      const values = Array.isArray(payload) ? payload : payload.values;
      if (!Array.isArray(values) || values.length === 0 || !Array.isArray(values[0])) return;

      const rows = values.length;
      const cols = values[0].length;
      if (cols === 0) return;

      const rLabels = (!Array.isArray(payload) && payload.rowLabels) ? payload.rowLabels : spec.rowLabels;
      const cLabels = (!Array.isArray(payload) && payload.colLabels) ? payload.colLabels : spec.colLabels;
      ensureDims(rows, cols, rLabels, cLabels);

      if (!Array.isArray(payload) && payload.caption !== undefined) {
        cap.textContent = String(payload.caption);
      }

      let maxAbs = (!Array.isArray(payload) && Number.isFinite(payload.maxAbs))
        ? payload.maxAbs
        : (Number.isFinite(spec.maxAbs) ? spec.maxAbs : 0);

      if (maxAbs <= 0) {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const a = Math.abs(Number(values[r][c]) || 0);
            if (a > maxAbs) maxAbs = a;
          }
        }
      }

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const val = Number(values[r][c]);
          const cell = cellEls[r * cols + c];
          const text = fmtFn(val);
          if (cell.textContent !== text) cell.textContent = text;
          cell.style.backgroundColor = matrixCellBg(val, maxAbs, signed, isLight);
        }
      }
    }
  };
}

function buildBarsSection(spec) {
  const secEl = document.createElement('div');
  secEl.className = 'vdd-sec';

  const head = document.createElement('div');
  head.className = 'vdd-sec-head';
  const lbl = document.createElement('span');
  lbl.className = 'vdd-sec-lbl';
  lbl.textContent = spec.label || 'Meters';
  const cap = document.createElement('span');
  cap.className = 'vdd-sec-cap';
  cap.textContent = spec.caption || '';
  head.append(lbl, cap);

  const list = document.createElement('div');
  list.className = 'vdd-bars';
  secEl.append(head, list);

  const VB_W = 120;
  const VB_H = 12;
  const rowsMap = new Map();

  (Array.isArray(spec.items) ? spec.items : []).forEach((item) => {
    const row = document.createElement('div');
    row.className = 'vdd-bar-row';

    const labelEl = document.createElement('span');
    labelEl.className = 'vdd-bar-lbl';
    labelEl.textContent = item.label || item.key;

    const svg = elSvg('svg', {
      class: 'vdd-bar-svg',
      viewBox: `0 0 ${VB_W} ${VB_H}`,
      preserveAspectRatio: 'none',
      'aria-hidden': 'true'
    });

    const track = elSvg('rect', {
      x: 0, y: 2, width: VB_W, height: 8, rx: 3, fill: 'var(--vdd-track)'
    });
    const fill = elSvg('rect', {
      x: 0, y: 2, width: 0, height: 8, rx: 3, fill: item.color || 'var(--vdd-accent)'
    });
    const tick = elSvg('line', {
      x1: -10, x2: -10, y1: 0, y2: VB_H,
      stroke: 'var(--vdd-warn)', 'stroke-width': 1.6, visibility: 'hidden'
    });

    svg.append(track, fill, tick);

    const valEl = document.createElement('span');
    valEl.className = 'vdd-bar-val';
    valEl.textContent = '0';

    row.append(labelEl, svg, valEl);
    list.appendChild(row);

    rowsMap.set(item.key, { item, labelEl, fill, tick, valEl });
  });

  return {
    el: secEl,
    update(payload) {
      if (!payload || typeof payload !== 'object') return;
      if (payload._caption !== undefined) cap.textContent = String(payload._caption);

      rowsMap.forEach(({ item, labelEl, fill, tick, valEl }, key) => {
        const entry = payload[key];
        if (entry === undefined) return;

        const isObj = entry !== null && typeof entry === 'object';
        const val = Number(isObj ? entry.value : entry);
        const max = Number((isObj && Number.isFinite(entry.max)) ? entry.max : (item.max || 1));
        const threshold = (isObj && Number.isFinite(entry.threshold))
          ? entry.threshold
          : (Number.isFinite(item.threshold) ? item.threshold : null);
        const prec = Number.isFinite(item.precision) ? item.precision : 2;

        if (isObj && entry.label !== undefined && labelEl.textContent !== String(entry.label)) {
          labelEl.textContent = String(entry.label);
        }

        const safeVal = Number.isFinite(val) ? val : 0;
        const frac = max > 1e-9 ? clamp(Math.abs(safeVal) / max, 0, 1) : 0;
        fill.setAttribute('width', (frac * VB_W).toFixed(1));

        if (threshold !== null && max > 1e-9) {
          const tx = clamp(threshold / max, 0, 1) * VB_W;
          tick.setAttribute('x1', tx.toFixed(1));
          tick.setAttribute('x2', tx.toFixed(1));
          tick.setAttribute('visibility', 'visible');
        } else {
          tick.setAttribute('visibility', 'hidden');
        }

        let color = (isObj && entry.color) ? entry.color : (item.color || 'var(--vdd-accent)');
        if (isObj && entry.status) {
          color = resolveStatusColor(entry.status, color);
        } else if (threshold !== null) {
          const breached = item.invertThreshold ? safeVal < threshold : safeVal > threshold;
          const near = item.invertThreshold
            ? safeVal < threshold * 1.45
            : safeVal > threshold * 0.78;
          if (breached) color = 'var(--vdd-danger)';
          else if (near) color = 'var(--vdd-warn)';
        }
        fill.setAttribute('fill', color);

        const display = (isObj && entry.display !== undefined)
          ? String(entry.display)
          : `${Number.isFinite(val) ? defaultFormatNum(val, prec) : '—'}${item.unit ? ` ${item.unit}` : ''}`;
        if (valEl.textContent !== display) valEl.textContent = display;
      });
    }
  };
}

function buildKvSection(spec) {
  const secEl = document.createElement('div');
  secEl.className = 'vdd-sec';

  if (spec.label) {
    const head = document.createElement('div');
    head.className = 'vdd-sec-head';
    const lbl = document.createElement('span');
    lbl.className = 'vdd-sec-lbl';
    lbl.textContent = spec.label;
    head.appendChild(lbl);
    secEl.appendChild(head);
  }

  const grid = document.createElement('div');
  grid.className = 'vdd-kv';
  secEl.appendChild(grid);

  const cells = new Map();
  (Array.isArray(spec.items) ? spec.items : []).forEach((item) => {
    const row = document.createElement('div');
    row.className = 'vdd-kv-row' + (item.fullWidth ? ' is-full' : '');

    const kEl = document.createElement('span');
    kEl.className = 'vdd-kv-k';
    kEl.textContent = item.label || item.key;

    const vEl = document.createElement('span');
    vEl.className = 'vdd-kv-v';
    vEl.textContent = '—';

    row.append(kEl, vEl);
    grid.appendChild(row);
    cells.set(item.key, { item, vEl });
  });

  return {
    el: secEl,
    update(payload) {
      if (!payload || typeof payload !== 'object') return;
      cells.forEach(({ item, vEl }, key) => {
        const entry = payload[key];
        if (entry === undefined) return;
        const isObj = entry !== null && typeof entry === 'object';
        const raw = isObj ? entry.value : entry;
        const status = isObj ? entry.status : null;

        let text;
        if (typeof raw === 'number') {
          const prec = Number.isFinite(item.precision) ? item.precision : 2;
          text = `${defaultFormatNum(raw, prec)}${item.unit ? ` ${item.unit}` : ''}`;
        } else {
          text = String(raw ?? '—');
        }
        if (vEl.textContent !== text) vEl.textContent = text;

        vEl.classList.remove('vdd-status-ok', 'vdd-status-warn', 'vdd-status-danger', 'vdd-status-sky');
        if (status) vEl.classList.add(`vdd-status-${status}`);
      });
    }
  };
}

export function createDiagnosticsDrawer(container, {
  title = 'Diagnostics',
  sections = [],
  collapsed = true,
  hotkey = 'i',
  position = 'bottom-left',
  offset = null,
  updateIntervalMs = 200,
  theme = 'dark'
} = {}) {
  if (!container) throw new Error('createDiagnosticsDrawer: container element is required.');
  injectStyles();

  const computedPos = window.getComputedStyle(container).position;
  if (computedPos === 'static') container.style.position = 'relative';

  const validPos = new Set(['bottom-left', 'bottom-right', 'top-right', 'top-left']);
  const posClass = validPos.has(position) ? position : 'bottom-left';
  const minInterval = Math.max(180, Number(updateIntervalMs) || 200);
  const keyLower = hotkey ? String(hotkey).toLowerCase() : null;

  let isCollapsed = window.innerWidth < MOBILE_BP ? true : Boolean(collapsed);
  let lastMobile = window.innerWidth < MOBILE_BP;
  let lastRenderMs = 0;
  let pendingData = null;
  let disposed = false;

  const root = document.createElement('aside');
  root.className = `vdd-root vdd-pos-${posClass}` + (isCollapsed ? ' is-collapsed' : '');
  root.dataset.theme = theme === 'light' ? 'light' : 'dark';
  root.setAttribute('aria-label', title);
  if (offset && typeof offset.x === 'number') root.style.setProperty('--vdd-x', `${offset.x}px`);
  if (offset && typeof offset.y === 'number') root.style.setProperty('--vdd-y', `${offset.y}px`);

  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'vdd-pill';
  pill.setAttribute('aria-expanded', String(!isCollapsed));
  pill.title = keyLower ? `${title} (${keyLower.toUpperCase()})` : title;

  const pillDot = document.createElement('span');
  pillDot.className = 'vdd-pill-dot';
  pillDot.setAttribute('aria-hidden', 'true');
  const pillText = document.createElement('span');
  pillText.textContent = 'Inspector';
  pill.append(pillDot, pillText);

  if (keyLower) {
    const kbd = document.createElement('kbd');
    kbd.className = 'vdd-kbd';
    kbd.textContent = keyLower.toUpperCase();
    pill.appendChild(kbd);
  }

  const panel = document.createElement('div');
  panel.className = 'vdd-panel';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', title);

  const head = document.createElement('div');
  head.className = 'vdd-head';

  const headLeft = document.createElement('div');
  headLeft.className = 'vdd-head-left';
  const headDot = document.createElement('span');
  headDot.className = 'vdd-pill-dot';
  headDot.setAttribute('aria-hidden', 'true');
  const titleEl = document.createElement('h3');
  titleEl.className = 'vdd-title';
  titleEl.textContent = title;
  headLeft.append(headDot, titleEl);

  const headRight = document.createElement('div');
  headRight.className = 'vdd-head-right';
  const rateEl = document.createElement('span');
  rateEl.className = 'vdd-rate';
  rateEl.textContent = '5 Hz';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'vdd-close';
  closeBtn.setAttribute('aria-label', `Collapse ${title}`);
  closeBtn.textContent = '×';
  headRight.append(rateEl, closeBtn);

  head.append(headLeft, headRight);

  const body = document.createElement('div');
  body.className = 'vdd-body';

  const sectionHandlers = [];
  (Array.isArray(sections) ? sections : []).forEach((spec) => {
    if (!spec || !spec.id) return;
    let handler = null;
    if (spec.type === 'matrix') handler = buildMatrixSection(spec);
    else if (spec.type === 'bars') handler = buildBarsSection(spec);
    else if (spec.type === 'kv') handler = buildKvSection(spec);
    if (handler) {
      body.appendChild(handler.el);
      sectionHandlers.push({ id: spec.id, handler });
    }
  });

  panel.append(head, body);
  root.append(pill, panel);
  container.appendChild(root);

  function flushDOM(data) {
    if (!data || typeof data !== 'object') return;
    const isLight =
      root.dataset.theme === 'light' ||
      document.body.classList.contains('day-mode') ||
      document.body.classList.contains('light-theme');
    for (let i = 0; i < sectionHandlers.length; i++) {
      const { id, handler } = sectionHandlers[i];
      if (data[id] !== undefined) {
        handler.update(data[id], isLight);
      }
    }
  }

  function setCollapsed(next) {
    const val = Boolean(next);
    if (val === isCollapsed) return;
    isCollapsed = val;
    root.classList.toggle('is-collapsed', isCollapsed);
    pill.setAttribute('aria-expanded', String(!isCollapsed));
    if (!isCollapsed && pendingData) {
      lastRenderMs = performance.now();
      flushDOM(pendingData);
    }
  }

  function toggle() {
    setCollapsed(!isCollapsed);
    return !isCollapsed;
  }

  function update(data) {
    if (disposed || !data) return;
    pendingData = data;
    if (isCollapsed) return;

    const now = performance.now();
    if (lastRenderMs > 0 && now - lastRenderMs < minInterval) return;
    lastRenderMs = now;
    flushDOM(data);
  }

  const onPillClick = () => setCollapsed(false);
  const onCloseClick = () => setCollapsed(true);

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;

    if (keyLower && e.key.toLowerCase() === keyLower) {
      e.preventDefault();
      toggle();
    } else if (!isCollapsed && e.key === 'Escape') {
      setCollapsed(true);
    }
  };

  const onResize = () => {
    const mobileNow = window.innerWidth < MOBILE_BP;
    if (mobileNow !== lastMobile) {
      lastMobile = mobileNow;
      if (mobileNow) setCollapsed(true);
    }
  };

  pill.addEventListener('click', onPillClick);
  closeBtn.addEventListener('click', onCloseClick);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize, { passive: true });

  return {
    el: root,
    update,
    toggle,
    setCollapsed,
    isCollapsed: () => isCollapsed,
    destroy() {
      if (disposed) return;
      disposed = true;
      pill.removeEventListener('click', onPillClick);
      closeBtn.removeEventListener('click', onCloseClick);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      pendingData = null;
      if (root.parentNode) root.parentNode.removeChild(root);
    }
  };
}
