// Zero-dependency inline SVG chart for HIVE dispatch strategy comparison.
const SVG_NS = 'http://www.w3.org/2000/svg';
const STYLE_ID = 'hive-dispatch-chart-styles';

export const DEFAULT_STRATEGIES = [
  { key: 'nearest',  label: 'Nearest',  color: '#38bdf8' },
  { key: 'battery',  label: 'Battery',  color: '#10b981' },
  { key: 'priority', label: 'Priority', color: '#f59e0b' },
  { key: 'auction',  label: 'Auction',  color: '#a78bfa' }
];

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .hdc-card {
      position: relative;
      background: rgba(11, 17, 29, 0.92);
      border: 1px solid rgba(148, 163, 184, 0.22);
      border-radius: 10px;
      backdrop-filter: blur(10px);
      color: #e2e8f0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-variant-numeric: tabular-nums;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.48);
      overflow: hidden;
      user-select: none;
      margin: 12px 0;
    }
    .hdc-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px 8px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.14);
      flex-wrap: wrap;
    }
    .hdc-title-wrap { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
    .hdc-title { font-size: 11.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #f1f5f9; }
    .hdc-subtitle { font-size: 10px; color: #64748b; }
    .hdc-seed {
      font-size: 10px; font-weight: 600; letter-spacing: 0.06em; color: #94a3b8;
      background: rgba(30, 41, 59, 0.72); border: 1px solid rgba(148, 163, 184, 0.20);
      border-radius: 999px; padding: 2px 8px; white-space: nowrap;
    }
    .hdc-stage { position: relative; padding: 6px 8px 2px; }
    .hdc-svg { display: block; width: 100%; height: auto; overflow: visible; }
    .hdc-grid-line { stroke: rgba(148, 163, 184, 0.11); stroke-width: 1; }
    .hdc-axis-line { stroke: rgba(148, 163, 184, 0.28); stroke-width: 1; }
    .hdc-tick-text { fill: #64748b; font-size: 10px; font-family: inherit; }
    .hdc-axis-caption { fill: #475569; font-size: 9.5px; letter-spacing: 0.06em; font-family: inherit; }
    .hdc-series-path { fill: none; stroke-linecap: round; stroke-linejoin: round; transition: opacity 0.2s ease, stroke-width 0.2s ease; }
    .hdc-leader { fill: none; stroke-width: 1; stroke-opacity: 0.45; transition: opacity 0.2s ease; }
    .hdc-end-label { font-size: 10.5px; font-weight: 600; font-family: inherit; dominant-baseline: central; transition: opacity 0.2s ease; }
    .hdc-end-val { font-weight: 700; fill: #f8fafc; }
    .hdc-crosshair { stroke: rgba(226, 232, 240, 0.42); stroke-width: 1; stroke-dasharray: 3 3; pointer-events: none; }
    .hdc-hover-dot { stroke: #0b111d; stroke-width: 1.75; pointer-events: none; }
    .hdc-tooltip {
      position: absolute; top: 10px; left: 0; min-width: 154px; padding: 8px 10px;
      background: rgba(11, 17, 29, 0.96); border: 1px solid rgba(148, 163, 184, 0.30);
      border-radius: 7px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
      pointer-events: none; opacity: 0; transition: opacity 0.12s ease; z-index: 4;
    }
    .hdc-tooltip.visible { opacity: 1; }
    .hdc-tt-time {
      font-size: 10px; font-weight: 700; color: #94a3b8; letter-spacing: 0.05em;
      padding-bottom: 5px; margin-bottom: 5px; border-bottom: 1px solid rgba(148, 163, 184, 0.16);
      display: flex; justify-content: space-between;
    }
    .hdc-tt-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 11px; line-height: 1.55; color: #cbd5e1; }
    .hdc-tt-name { display: inline-flex; align-items: center; gap: 6px; }
    .hdc-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
    .hdc-tt-val { font-weight: 700; color: #f8fafc; }
    .hdc-footer {
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px;
      padding: 8px 12px 10px; border-top: 1px solid rgba(148, 163, 184, 0.14); background: rgba(15, 23, 42, 0.45);
    }
    @media (max-width: 520px) { .hdc-footer { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .hdc-stat {
      display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; border-radius: 6px;
      background: rgba(15, 23, 42, 0.62); border: 1px solid rgba(148, 163, 184, 0.14);
      transition: border-color 0.2s ease, background 0.2s ease, opacity 0.2s ease;
    }
    .hdc-stat.is-best { background: rgba(30, 41, 59, 0.85); border-color: var(--hdc-c, #38bdf8); }
    .hdc-stat.is-dim { opacity: 0.56; }
    .hdc-stat-head { display: flex; align-items: center; justify-content: space-between; gap: 4px; font-size: 10px; color: #94a3b8; }
    .hdc-stat-rate { font-size: 13px; font-weight: 700; color: #f8fafc; }
    .hdc-stat-unit { font-size: 9.5px; color: #64748b; margin-left: 2px; }
    .hdc-stat-sub { font-size: 9.5px; color: #64748b; }
  `;
  document.head.appendChild(style);
}

const elSvg = (tag, attrs = {}) => {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};

function normalizePoints(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const pts = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const t = Array.isArray(item) ? Number(item[0]) : Number(item?.t ?? item?.time ?? 0);
    const y = Array.isArray(item) ? Number(item[1]) : Number(item?.y ?? item?.value ?? item?.completed ?? 0);
    if (Number.isFinite(t) && Number.isFinite(y)) pts.push({ t: Math.max(0, t), y: Math.max(0, y) });
  }
  pts.sort((a, b) => a.t - b.t);
  return pts;
}

function sampleAtTime(pts, t, stepLine) {
  if (!pts.length) return 0;
  if (t <= pts[0].t) return pts[0].y;
  if (t >= pts[pts.length - 1].t) return pts[pts.length - 1].y;
  let lo = 0, hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].t <= t) lo = mid; else hi = mid - 1;
  }
  if (stepLine) return pts[lo].y;
  const p0 = pts[lo], p1 = pts[lo + 1];
  return p0.y + ((t - p0.t) / Math.max(1e-6, p1.t - p0.t)) * (p1.y - p0.y);
}

function decollideLabels(items, minY, maxY, minGap = 16) {
  if (items.length <= 1) return items;
  items.sort((a, b) => (a.rawY - b.rawY) || (a.order - b.order));
  items.forEach((it) => { it.y = Math.max(minY, Math.min(maxY, it.rawY)); });
  for (let iter = 0; iter < 14; iter++) {
    let moved = false;
    for (let i = 1; i < items.length; i++) {
      const overlap = minGap - (items[i].y - items[i - 1].y);
      if (overlap > 0.05) { items[i - 1].y -= overlap * 0.5; items[i].y += overlap * 0.5; moved = true; }
    }
    if (items[0].y < minY) items[0].y = minY;
    for (let i = 1; i < items.length; i++) if (items[i].y < items[i - 1].y + minGap) items[i].y = items[i - 1].y + minGap;
    const last = items[items.length - 1];
    if (last.y > maxY) {
      last.y = maxY;
      for (let i = items.length - 2; i >= 0; i--) if (items[i].y > items[i + 1].y - minGap) items[i].y = items[i + 1].y - minGap;
    }
    if (!moved) break;
  }
  return items;
}

export function createDispatchChart(container, opts = {}) {
  injectStyles();
  const config = {
    title: opts.title ?? 'Dispatch Strategy Throughput',
    subtitle: opts.subtitle ?? 'Completed orders (0–180s)',
    seedLabel: opts.seedLabel ?? 'SEED 42 • 180s',
    maxTime: Number(opts.maxTime) || 180,
    stepLine: opts.stepLine !== false,
    animateInitial: opts.animate !== false,
    strategies: opts.strategies ?? DEFAULT_STRATEGIES
  };

  const VB_W = 640, VB_H = 264;
  const M = { top: 16, right: 112, bottom: 32, left: 42 };
  const PLOT_W = VB_W - M.left - M.right;
  const PLOT_H = VB_H - M.top - M.bottom;

  let seriesData = {};
  let highlightKeys = new Set();
  let currentYMax = 40;
  let hasDrawnOnce = false;
  let hoverTime = null;

  const card = document.createElement('div');
  card.className = 'hdc-card';

  const header = document.createElement('div');
  header.className = 'hdc-header';
  header.innerHTML = `<div class="hdc-title-wrap"><span class="hdc-title"></span><span class="hdc-subtitle"></span></div><span class="hdc-seed"></span>`;
  header.querySelector('.hdc-title').textContent = config.title;
  header.querySelector('.hdc-subtitle').textContent = config.subtitle;
  const seedBadgeEl = header.querySelector('.hdc-seed');
  seedBadgeEl.textContent = config.seedLabel;
  card.appendChild(header);

  const stage = document.createElement('div');
  stage.className = 'hdc-stage';

  const svg = elSvg('svg', { class: 'hdc-svg', viewBox: `0 0 ${VB_W} ${VB_H}` });
  const defs = elSvg('defs');
  const glowId = 'hdc-glow-' + Math.random().toString(36).slice(2, 8);
  const filter = elSvg('filter', { id: glowId, x: '-20%', y: '-20%', width: '140%', height: '140%' });
  filter.appendChild(elSvg('feGaussianBlur', { stdDeviation: '2.2', result: 'blur' }));
  const merge = elSvg('feMerge');
  merge.append(elSvg('feMergeNode', { in: 'blur' }), elSvg('feMergeNode', { in: 'SourceGraphic' }));
  filter.appendChild(merge);
  defs.appendChild(filter);
  svg.appendChild(defs);

  const gGrid = elSvg('g'), gAxes = elSvg('g'), gSeries = elSvg('g'), gLabels = elSvg('g');
  const gHover = elSvg('g', { visibility: 'hidden' });
  svg.append(gGrid, gAxes, gSeries, gLabels, gHover);

  const strategyEls = new Map();
  config.strategies.forEach((st) => {
    const path = elSvg('path', { class: 'hdc-series-path', stroke: st.color, 'stroke-width': '2.1' });
    const endDot = elSvg('circle', { r: '3.2', fill: st.color, stroke: '#0b111d', 'stroke-width': '1.4', visibility: 'hidden' });
    const leader = elSvg('path', { class: 'hdc-leader', stroke: st.color, visibility: 'hidden' });
    const labelText = elSvg('text', { class: 'hdc-end-label', fill: st.color, visibility: 'hidden' });
    const hoverDot = elSvg('circle', { class: 'hdc-hover-dot', r: '4', fill: st.color });
    gSeries.append(path, endDot);
    gLabels.append(leader, labelText);
    gHover.appendChild(hoverDot);
    strategyEls.set(st.key, { st, path, endDot, leader, labelText, hoverDot });
  });

  const crosshairLine = elSvg('line', { class: 'hdc-crosshair', y1: M.top, y2: M.top + PLOT_H });
  gHover.insertBefore(crosshairLine, gHover.firstChild);

  const hitRect = elSvg('rect', { x: M.left, y: M.top, width: PLOT_W, height: PLOT_H, fill: 'transparent', style: 'cursor:crosshair;' });
  svg.appendChild(hitRect);
  stage.appendChild(svg);

  const tooltipEl = document.createElement('div');
  tooltipEl.className = 'hdc-tooltip';
  stage.appendChild(tooltipEl);
  card.appendChild(stage);

  const footer = document.createElement('div');
  footer.className = 'hdc-footer';
  const footerCells = new Map();
  config.strategies.forEach((st) => {
    const cell = document.createElement('div');
    cell.className = 'hdc-stat';
    cell.style.setProperty('--hdc-c', st.color);
    cell.innerHTML = `
      <div class="hdc-stat-head">
        <span style="display:inline-flex;align-items:center;gap:5px;"><span class="hdc-dot" style="background:${st.color};"></span><span>${st.label}</span></span>
        <span class="hdc-stat-badge"></span>
      </div>
      <div><span class="hdc-stat-rate">0.00</span><span class="hdc-stat-unit">ord/min</span></div>
      <div class="hdc-stat-sub">0 orders</div>
    `;
    footer.appendChild(cell);
    footerCells.set(st.key, {
      cell,
      rateEl: cell.querySelector('.hdc-stat-rate'),
      subEl: cell.querySelector('.hdc-stat-sub'),
      badgeEl: cell.querySelector('.hdc-stat-badge')
    });
  });
  card.appendChild(footer);
  container.appendChild(card);

  const xScale = (t) => M.left + (Math.max(0, Math.min(config.maxTime, t)) / config.maxTime) * PLOT_W;
  const yScale = (v) => M.top + PLOT_H - (Math.max(0, Math.min(currentYMax, v)) / currentYMax) * PLOT_H;

  function renderAxes() {
    gGrid.replaceChildren();
    gAxes.replaceChildren();
    for (let i = 0; i <= 4; i++) {
      const val = (currentYMax / 4) * i;
      const py = yScale(val);
      gGrid.appendChild(elSvg('line', { class: i === 0 ? 'hdc-axis-line' : 'hdc-grid-line', x1: M.left, x2: M.left + PLOT_W, y1: py, y2: py }));
      const t = elSvg('text', { class: 'hdc-tick-text', x: M.left - 8, y: py + 3.5, 'text-anchor': 'end' });
      t.textContent = String(Math.round(val));
      gAxes.appendChild(t);
    }
    [0, 30, 60, 90, 120, 150, 180].forEach((sec, idx) => {
      if (sec > config.maxTime) return;
      const px = xScale(sec);
      if (idx > 0) gGrid.appendChild(elSvg('line', { class: 'hdc-grid-line', x1: px, x2: px, y1: M.top, y2: M.top + PLOT_H }));
      gAxes.appendChild(elSvg('line', { class: 'hdc-axis-line', x1: px, x2: px, y1: M.top + PLOT_H, y2: M.top + PLOT_H + 4 }));
      const lbl = elSvg('text', { class: 'hdc-tick-text', x: px, y: M.top + PLOT_H + 17, 'text-anchor': 'middle' });
      lbl.textContent = `${sec}s`;
      gAxes.appendChild(lbl);
    });
    gAxes.appendChild(elSvg('line', { class: 'hdc-axis-line', x1: M.left, x2: M.left, y1: M.top, y2: M.top + PLOT_H }));
    const yCap = elSvg('text', { class: 'hdc-axis-caption', x: M.left + 4, y: M.top - 5 });
    yCap.textContent = 'ORDERS';
    gAxes.appendChild(yCap);
  }

  function buildPathD(pts) {
    if (!pts.length) return '';
    let d = `M ${xScale(pts[0].t).toFixed(2)} ${yScale(pts[0].y).toFixed(2)}`;
    for (let i = 1; i < pts.length; i++) {
      const px = xScale(pts[i].t).toFixed(2), py = yScale(pts[i].y).toFixed(2);
      d += config.stepLine ? ` H ${px} V ${py}` : ` L ${px} ${py}`;
    }
    return d;
  }

  function applyHighlightStyles() {
    const hasHl = highlightKeys.size > 0;
    config.strategies.forEach((st) => {
      const els = strategyEls.get(st.key);
      const isBest = highlightKeys.has(st.key);
      const op = (!hasHl || isBest) ? '1' : '0.36';
      els.path.setAttribute('stroke-width', isBest ? '2.85' : '2.0');
      els.path.style.opacity = op;
      if (isBest) els.path.setAttribute('filter', `url(#${glowId})`);
      else els.path.removeAttribute('filter');
      els.endDot.style.opacity = op;
      els.endDot.setAttribute('r', isBest ? '3.8' : '3.0');
      els.leader.style.opacity = op;
      els.labelText.style.opacity = op;
      const fc = footerCells.get(st.key);
      fc.cell.classList.toggle('is-best', isBest);
      fc.cell.classList.toggle('is-dim', hasHl && !isBest);
      fc.badgeEl.textContent = isBest ? 'BEST' : '';
      fc.badgeEl.style.color = isBest ? st.color : '';
      fc.badgeEl.style.fontWeight = '700';
    });
  }

  function renderAll(shouldAnimate) {
    let maxVal = 0, maxTSeen = 0;
    config.strategies.forEach((st) => {
      (seriesData[st.key] || []).forEach((p) => {
        if (p.y > maxVal) maxVal = p.y;
        if (p.t > maxTSeen) maxTSeen = p.t;
      });
    });
    const step = maxVal <= 20 ? 5 : 10;
    currentYMax = Math.max(step * 2, Math.ceil((maxVal * 1.08) / step) * step);
    renderAxes();

    const labelCandidates = [];
    config.strategies.forEach((st, idx) => {
      const els = strategyEls.get(st.key);
      const pts = seriesData[st.key] || [];
      const fc = footerCells.get(st.key);
      if (!pts.length) return;

      els.path.setAttribute('d', buildPathD(pts));
      if (shouldAnimate) {
        const len = els.path.getTotalLength();
        els.path.style.transition = 'none';
        els.path.style.strokeDasharray = `${len} ${len}`;
        els.path.style.strokeDashoffset = String(len);
        els.path.getBoundingClientRect();
        els.path.style.transition = `stroke-dashoffset 0.72s cubic-bezier(0.22, 1, 0.36, 1) ${idx * 55}ms, opacity 0.2s ease, stroke-width 0.2s ease`;
        els.path.style.strokeDashoffset = '0';
      } else {
        els.path.style.transition = 'opacity 0.2s ease, stroke-width 0.2s ease';
        els.path.style.strokeDasharray = 'none';
        els.path.style.strokeDashoffset = '0';
      }

      const last = pts[pts.length - 1];
      const ex = xScale(last.t), ey = yScale(last.y);
      els.endDot.setAttribute('cx', ex.toFixed(2));
      els.endDot.setAttribute('cy', ey.toFixed(2));
      els.endDot.setAttribute('visibility', 'visible');

      labelCandidates.push({ key: st.key, order: idx, label: st.label, val: last.y, ex, rawY: ey, y: ey });

      const tEnd = last.t > 0 ? last.t : (maxTSeen || config.maxTime);
      fc.rateEl.textContent = (last.y / Math.max(1 / 60, tEnd / 60)).toFixed(2);
      fc.subEl.textContent = `${Math.round(last.y)} orders @ ${Math.round(tEnd)}s`;
    });

    decollideLabels(labelCandidates, M.top + 8, M.top + PLOT_H - 6, 16);
    const labelX = M.left + PLOT_W + 15;
    labelCandidates.forEach((item) => {
      const els = strategyEls.get(item.key);
      if (Math.abs(item.y - item.rawY) > 1.2 || item.ex < M.left + PLOT_W - 2) {
        const elbowX = Math.min(labelX - 4, item.ex + 6);
        els.leader.setAttribute('d', `M ${(item.ex + 3).toFixed(1)} ${item.rawY.toFixed(1)} L ${elbowX.toFixed(1)} ${item.rawY.toFixed(1)} L ${(labelX - 3).toFixed(1)} ${item.y.toFixed(1)}`);
        els.leader.setAttribute('visibility', 'visible');
      } else {
        els.leader.setAttribute('visibility', 'hidden');
      }
      els.labelText.setAttribute('x', labelX.toFixed(1));
      els.labelText.setAttribute('y', item.y.toFixed(1));
      els.labelText.setAttribute('visibility', 'visible');
      els.labelText.replaceChildren();
      const n = elSvg('tspan'); n.textContent = `${item.label} `;
      const v = elSvg('tspan', { class: 'hdc-end-val' }); v.textContent = String(Math.round(item.val));
      els.labelText.append(n, v);
    });

    applyHighlightStyles();
    if (hoverTime !== null) updateHoverVisuals(hoverTime);
  }

  function updateHoverVisuals(t) {
    const ct = Math.max(0, Math.min(config.maxTime, t));
    const px = xScale(ct);
    crosshairLine.setAttribute('x1', px.toFixed(2));
    crosshairLine.setAttribute('x2', px.toFixed(2));
    gHover.setAttribute('visibility', 'visible');

    const rows = config.strategies.map((st) => {
      const pts = seriesData[st.key] || [];
      const val = sampleAtTime(pts, ct, config.stepLine);
      const els = strategyEls.get(st.key);
      els.hoverDot.setAttribute('cx', px.toFixed(2));
      els.hoverDot.setAttribute('cy', yScale(val).toFixed(2));
      return { st, val };
    }).sort((a, b) => b.val - a.val);

    tooltipEl.innerHTML = `
      <div class="hdc-tt-time"><span>TIME</span><span>${ct.toFixed(1)} s</span></div>
      ${rows.map(({ st, val }) => `
        <div class="hdc-tt-row">
          <span class="hdc-tt-name"><span class="hdc-dot" style="background:${st.color};"></span><span>${st.label}</span></span>
          <span class="hdc-tt-val">${Math.round(val)}</span>
        </div>
      `).join('')}
    `;
    tooltipEl.classList.add('visible');

    const stageRect = stage.getBoundingClientRect();
    const svgRect = svg.getBoundingClientRect();
    const pxDom = (px / VB_W) * svgRect.width + (svgRect.left - stageRect.left);
    const ttW = tooltipEl.offsetWidth || 160;
    const tx = (pxDom + 14 + ttW > stageRect.width - 8) ? Math.max(8, pxDom - ttW - 14) : pxDom + 14;
    tooltipEl.style.transform = `translate3d(${tx.toFixed(1)}px, 6px, 0)`;
  }

  const hideHover = () => { hoverTime = null; gHover.setAttribute('visibility', 'hidden'); tooltipEl.classList.remove('visible'); };
  const onMove = (e) => {
    const r = svg.getBoundingClientRect();
    const norm = (((e.clientX - r.left) / r.width) * VB_W - M.left) / PLOT_W;
    if (norm < 0 || norm > 1) return hideHover();
    hoverTime = norm * config.maxTime;
    updateHoverVisuals(hoverTime);
  };

  hitRect.addEventListener('pointermove', onMove);
  hitRect.addEventListener('pointerleave', hideHover);
  renderAxes();

  return {
    updateSeries(seriesMap, updateOpts = {}) {
      const next = {};
      config.strategies.forEach((st) => {
        const raw = seriesMap[st.key] ?? seriesMap[st.label];
        if (raw !== undefined) next[st.key] = normalizePoints(raw);
      });
      seriesData = next;
      const shouldAnimate = updateOpts.animate === true || (!hasDrawnOnce && config.animateInitial);
      hasDrawnOnce = true;
      renderAll(shouldAnimate);
    },
    setHighlights(bestKey) {
      highlightKeys.clear();
      if (Array.isArray(bestKey) || bestKey instanceof Set) bestKey.forEach(k => k && highlightKeys.add(String(k).toLowerCase()));
      else if (typeof bestKey === 'string' && bestKey) highlightKeys.add(bestKey.toLowerCase());
      applyHighlightStyles();
    },
    setSeedLabel(text) { seedBadgeEl.textContent = String(text ?? ''); },
    destroy() {
      hitRect.removeEventListener('pointermove', onMove);
      hitRect.removeEventListener('pointerleave', hideHover);
      if (card.parentNode) card.parentNode.removeChild(card);
    }
  };
}
