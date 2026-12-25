// engineering-charts.js — Zero-dependency light-editorial SVG charts for VectraSim
// Design tokens: #ffffff card · #d5ddd9 border · #09674e accent · #16211e ink · #4c5e57 axes

const SVG_NS = 'http://www.w3.org/2000/svg';
const STYLE_ID = 'vectrasim-eng-charts-styles';

const TOKENS = {
  surface: '#ffffff',
  tint: '#edf2ef',
  border: '#d5ddd9',
  grid: '#e4eae7',
  ink: '#16211e',
  muted: '#4c5e57',
  accent: '#09674e',
  accentSoft: 'rgba(9, 103, 78, 0.09)',
  slate: '#586b75',
  runnerUp: '#8ba097',
  threshold: '#9a5b13' // High-contrast warm ochre (>= 5.2:1 on #ffffff)
};

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .vec-card {
      position: relative;
      background: #ffffff;
      border: 1px solid #d5ddd9;
      border-radius: 10px;
      color: #16211e;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      min-width: 0;
    }
    .vec-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px 12px;
      border-bottom: 1px solid #edf2ef;
    }
    .vec-kicker {
      margin: 0 0 3px;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      color: #09674e;
    }
    .vec-title {
      margin: 0;
      font-family: 'Space Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 16px;
      font-weight: 600;
      line-height: 1.25;
      letter-spacing: -0.02em;
      color: #16211e;
    }
    .vec-badge {
      flex-shrink: 0;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: 500;
      color: #4c5e57;
      background: #edf2ef;
      border: 1px solid #d5ddd9;
      border-radius: 999px;
      padding: 3px 9px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .vec-stage {
      position: relative;
      padding: 10px 14px 12px;
    }
    .vec-svg {
      display: block;
      width: 100%;
      height: auto;
      overflow: visible;
    }
    .vec-mono {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }
    .vec-axis-label {
      fill: #4c5e57;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10.5px;
      font-variant-numeric: tabular-nums;
    }
    .vec-axis-caption {
      fill: #4c5e57;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9.5px;
      font-weight: 600;
      letter-spacing: 0.06em;
    }
    .vec-empty {
      padding: 40px 16px;
      text-align: center;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      color: #4c5e57;
    }
    .vec-tooltip {
      position: absolute;
      top: 10px;
      left: 0;
      min-width: 168px;
      padding: 8px 10px;
      background: rgba(255, 255, 255, 0.97);
      border: 1px solid #d5ddd9;
      border-radius: 7px;
      box-shadow: 0 8px 22px -6px rgba(22, 33, 30, 0.18);
      color: #16211e;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.12s ease;
      z-index: 5;
    }
    .vec-tooltip.is-visible {
      opacity: 1;
    }
    .vec-tt-head {
      font-size: 10px;
      font-weight: 600;
      color: #4c5e57;
      padding-bottom: 4px;
      margin-bottom: 5px;
      border-bottom: 1px solid #edf2ef;
      display: flex;
      justify-content: space-between;
      gap: 10px;
    }
    .vec-tt-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      line-height: 1.55;
      color: #4c5e57;
    }
    .vec-tt-row strong {
      color: #16211e;
      font-weight: 600;
    }
    .vec-tt-swatch {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 2px;
      margin-right: 6px;
      vertical-align: -1px;
    }
    .vec-foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 16px;
      padding: 10px 18px 12px;
      background: #f8f9f7;
      border-top: 1px solid #edf2ef;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      color: #4c5e57;
      font-variant-numeric: tabular-nums;
    }
    .vec-foot strong {
      color: #16211e;
      font-weight: 600;
    }
    .vec-bar-fill {
      transform-box: fill-box;
      transform-origin: left center;
      transition: transform 0.65s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.16s ease;
    }
    .vec-bar-row {
      transition: opacity 0.16s ease;
    }
  `;
  document.head.appendChild(style);
}

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = String(text);
  return node;
}

function niceCeiling(maxVal, targetTicks = 4) {
  if (!Number.isFinite(maxVal) || maxVal <= 0) return { step: 0.25, max: 1 };
  const rawStep = maxVal / targetTicks;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  let niceNorm = 1;
  if (norm <= 1) niceNorm = 1;
  else if (norm <= 1.5) niceNorm = 1.5;
  else if (norm <= 2) niceNorm = 2;
  else if (norm <= 2.5) niceNorm = 2.5;
  else if (norm <= 5) niceNorm = 5;
  else niceNorm = 10;
  const step = niceNorm * mag;
  return { step, max: Math.ceil(maxVal / step) * step };
}

function formatError(v) {
  if (!Number.isFinite(v)) return '0';
  if (v === 0) return '0';
  if (Math.abs(v) < 0.01) return v.toFixed(4);
  if (Math.abs(v) < 0.1) return v.toFixed(3);
  return v.toFixed(2);
}

function positionTooltip(tooltipEl, stageEl, svgEl, svgX, vbW, topPx = 10) {
  const stageRect = stageEl.getBoundingClientRect();
  const svgRect = svgEl.getBoundingClientRect();
  const domX = (svgX / vbW) * svgRect.width + (svgRect.left - stageRect.left);
  const ttW = tooltipEl.offsetWidth || 176;
  const placeLeft = domX + 14 + ttW > stageRect.width - 8;
  const x = placeLeft ? Math.max(8, domX - ttW - 14) : domX + 14;
  tooltipEl.style.transform = `translate3d(${x.toFixed(1)}px, ${topPx}px, 0)`;
}

function clearStageContent(stage, tooltip) {
  stage.querySelectorAll('.vec-svg, .vec-empty').forEach((node) => node.remove());
  tooltip.classList.remove('is-visible');
}

function buildCardShell(container, { kicker, title, badge }) {
  injectStyles();
  const card = document.createElement('section');
  card.className = 'vec-card';

  const head = document.createElement('div');
  head.className = 'vec-head';
  head.innerHTML = `
    <div>
      <p class="vec-kicker"></p>
      <h3 class="vec-title"></h3>
    </div>
    <span class="vec-badge"></span>
  `;
  head.querySelector('.vec-kicker').textContent = kicker;
  head.querySelector('.vec-title').textContent = title;
  const badgeEl = head.querySelector('.vec-badge');
  badgeEl.textContent = badge || '';
  if (!badge) badgeEl.style.display = 'none';

  const stage = document.createElement('div');
  stage.className = 'vec-stage';

  const tooltip = document.createElement('div');
  tooltip.className = 'vec-tooltip';
  stage.appendChild(tooltip);

  const foot = document.createElement('div');
  foot.className = 'vec-foot';

  card.append(head, stage, foot);
  container.replaceChildren(card);

  return { card, badgeEl, stage, tooltip, foot };
}

// ============================================================================
// 1. renderIKConvergenceChart(container, iterations, opts)
// ============================================================================
export function renderIKConvergenceChart(container, iterations, opts = {}) {
  if (!container) throw new Error('renderIKConvergenceChart: container is required.');

  const tolerance = Number.isFinite(opts.tolerance) ? opts.tolerance : 0.4;
  const unit = opts.unit ?? 'u';
  const shell = buildCardShell(container, {
    kicker: opts.kicker ?? 'NEXUS · DLS Inverse Kinematics',
    title: opts.title ?? '3D Position Error Convergence',
    badge: opts.badge ?? `tol ${tolerance} ${unit}`
  });

  let svgEl = null;
  let cleanupPointer = null;

  function draw(rawIterations) {
    if (cleanupPointer) { cleanupPointer(); cleanupPointer = null; }
    clearStageContent(shell.stage, shell.tooltip);
    svgEl = null;

    // Normalize real numeric array or [{ iter, error }] array — zero fabricated data
    const pts = Array.isArray(rawIterations)
      ? rawIterations
          .map((item, idx) => {
            if (typeof item === 'number') return { iter: idx, error: item };
            if (item && typeof item === 'object') {
              return {
                iter: Number.isFinite(item.iter) ? item.iter : idx,
                error: Number(item.error ?? item.y ?? item.value)
              };
            }
            return null;
          })
          .filter((p) => p && Number.isFinite(p.iter) && Number.isFinite(p.error) && p.error >= 0)
      : [];

    if (pts.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'vec-empty';
      empty.textContent = 'No IK iteration telemetry provided.';
      shell.stage.insertBefore(empty, shell.tooltip);
      shell.foot.textContent = 'Awaiting solver trace';
      return;
    }

    const VB_W = 560;
    const VB_H = 260;
    const M = { top: 24, right: 24, bottom: 40, left: 52 };
    const PW = VB_W - M.left - M.right;
    const PH = VB_H - M.top - M.bottom;

    const minIter = pts[0].iter;
    const maxIter = Math.max(minIter + 1, pts[pts.length - 1].iter);
    const maxDataErr = Math.max(...pts.map((p) => p.error), tolerance * 1.15);
    const yScaleInfo = niceCeiling(maxDataErr * 1.06, 4);
    const yMax = yScaleInfo.max;

    const xOf = (iter) => M.left + ((iter - minIter) / (maxIter - minIter)) * PW;
    const yOf = (val) => M.top + PH - (val / yMax) * PH;

    const svg = el('svg', {
      class: 'vec-svg',
      viewBox: `0 0 ${VB_W} ${VB_H}`,
      role: 'img',
      'aria-label': 'DLS inverse kinematics 3D position error across iterations'
    });

    // Horizontal Y grid & ticks
    const yTickCount = Math.round(yMax / yScaleInfo.step);
    for (let i = 0; i <= yTickCount; i++) {
      const val = +(i * yScaleInfo.step).toFixed(6);
      const py = yOf(val);
      svg.appendChild(el('line', {
        x1: M.left, x2: M.left + PW, y1: py, y2: py,
        stroke: i === 0 ? TOKENS.border : TOKENS.grid,
        'stroke-width': 1
      }));
      svg.appendChild(el('text', {
        class: 'vec-axis-label',
        x: M.left - 8,
        y: py + 3.5,
        'text-anchor': 'end'
      }, val === 0 ? '0' : (yScaleInfo.step < 1 ? val.toFixed(1) : val.toFixed(0))));
    }

    // Left Y spine
    svg.appendChild(el('line', {
      x1: M.left, x2: M.left, y1: M.top, y2: M.top + PH,
      stroke: TOKENS.border,
      'stroke-width': 1
    }));

    // X-axis ticks (integer iterations)
    const tickStride = pts.length > 12 ? Math.ceil(pts.length / 8) : 1;
    pts.forEach((p, idx) => {
      const isEdge = idx === 0 || idx === pts.length - 1;
      if (!isEdge && idx % tickStride !== 0) return;
      const px = xOf(p.iter);
      svg.appendChild(el('line', {
        x1: px, x2: px, y1: M.top + PH, y2: M.top + PH + 4,
        stroke: TOKENS.muted, 'stroke-width': 1
      }));
      svg.appendChild(el('text', {
        class: 'vec-axis-label',
        x: px, y: M.top + PH + 17,
        'text-anchor': 'middle'
      }, p.iter));
    });

    // Axis captions
    svg.appendChild(el('text', {
      class: 'vec-axis-caption',
      x: M.left, y: M.top - 9
    }, `3D ERROR (${unit})`));

    svg.appendChild(el('text', {
      class: 'vec-axis-caption',
      x: M.left + PW * 0.5,
      y: VB_H - 5,
      'text-anchor': 'middle'
    }, 'DLS ITERATION'));

    // Tolerance threshold horizontal dashed line (e.g., 0.4 u)
    const yTol = yOf(tolerance);
    svg.appendChild(el('line', {
      x1: M.left, x2: M.left + PW, y1: yTol, y2: yTol,
      stroke: TOKENS.threshold,
      'stroke-width': 1.4,
      'stroke-dasharray': '5 4'
    }));

    // Tolerance pill label placed on the left above the dashed line (away from final right callout)
    const tolLabel = `Tol ${tolerance} ${unit}`;
    const tolBoxW = tolLabel.length * 6.6 + 12;
    const tolY = Math.max(M.top + 12, yTol - 6);
    svg.appendChild(el('rect', {
      x: M.left + 8,
      y: tolY - 12,
      width: tolBoxW,
      height: 16,
      rx: 3,
      fill: '#ffffff',
      stroke: '#e8d7be',
      'stroke-width': 1
    }));
    svg.appendChild(el('text', {
      class: 'vec-mono',
      x: M.left + 8 + tolBoxW * 0.5,
      y: tolY - 1,
      'text-anchor': 'middle',
      'font-size': 9.8,
      'font-weight': 600,
      fill: TOKENS.threshold
    }, tolLabel));

    // Subtle area fill under convergence curve
    const lineCoords = pts.map((p) => `${xOf(p.iter).toFixed(2)},${yOf(p.error).toFixed(2)}`);
    const areaD = `M ${xOf(pts[0].iter).toFixed(2)} ${(M.top + PH).toFixed(2)} L ${lineCoords.join(' L ')} L ${xOf(pts[pts.length - 1].iter).toFixed(2)} ${(M.top + PH).toFixed(2)} Z`;
    svg.appendChild(el('path', {
      d: areaD,
      fill: TOKENS.accentSoft
    }));

    // Main convergence curve
    const curveD = `M ${lineCoords.join(' L ')}`;
    const curvePath = el('path', {
      d: curveD,
      fill: 'none',
      stroke: TOKENS.accent,
      'stroke-width': 2.35,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    });
    svg.appendChild(curvePath);

    // Subtle stroke-draw animation
    requestAnimationFrame(() => {
      const len = curvePath.getTotalLength();
      curvePath.style.strokeDasharray = `${len} ${len}`;
      curvePath.style.strokeDashoffset = String(len);
      curvePath.getBoundingClientRect();
      curvePath.style.transition = 'stroke-dashoffset 0.7s cubic-bezier(0.22, 1, 0.36, 1)';
      curvePath.style.strokeDashoffset = '0';
    });

    // Data point markers
    pts.forEach((p, idx) => {
      const isLast = idx === pts.length - 1;
      svg.appendChild(el('circle', {
        cx: xOf(p.iter).toFixed(2),
        cy: yOf(p.error).toFixed(2),
        r: isLast ? 4.6 : 2.8,
        fill: isLast ? TOKENS.accent : '#ffffff',
        stroke: TOKENS.accent,
        'stroke-width': isLast ? 2 : 1.75
      }));
    });

    // Annotated final point callout (dynamically formatted from final real entry)
    const finalPt = pts[pts.length - 1];
    const fx = xOf(finalPt.iter);
    const fy = yOf(finalPt.error);
    const calloutText = `Iter ${finalPt.iter} · ${formatError(finalPt.error)} ${unit}`;
    const boxW = calloutText.length * 6.5 + 16;
    const boxH = 22;
    const boxX = Math.max(M.left + 4, fx - boxW - 10);
    // Avoid overlapping tolerance line, final marker, and iter 6 curve point
    let boxY = fy - 62;
    if (Math.abs(boxY + boxH * 0.5 - yTol) < 18) {
      boxY = yTol - 62;
    }
    boxY = Math.max(M.top + 4, Math.min(M.top + PH - boxH - 4, boxY));

    svg.appendChild(el('path', {
      d: `M ${(boxX + boxW).toFixed(1)} ${(boxY + boxH * 0.65).toFixed(1)} L ${(fx - 4).toFixed(1)} ${(fy - 3).toFixed(1)}`,
      fill: 'none',
      stroke: TOKENS.accent,
      'stroke-width': 1.2,
      'stroke-opacity': 0.75
    }));
    svg.appendChild(el('rect', {
      x: boxX, y: boxY, width: boxW, height: boxH, rx: 5,
      fill: '#edf2ef', stroke: TOKENS.accent, 'stroke-width': 1.2
    }));
    svg.appendChild(el('text', {
      class: 'vec-mono',
      x: boxX + boxW * 0.5,
      y: boxY + 14.5,
      'text-anchor': 'middle',
      'font-size': 10.5,
      'font-weight': 600,
      fill: TOKENS.ink
    }, calloutText));

    // Hover crosshair + snap dot
    const gHover = el('g', { visibility: 'hidden' });
    const vLine = el('line', {
      y1: M.top, y2: M.top + PH,
      stroke: TOKENS.muted, 'stroke-width': 1, 'stroke-dasharray': '3 3'
    });
    const hDot = el('circle', {
      r: 5, fill: TOKENS.accent, stroke: '#ffffff', 'stroke-width': 2
    });
    gHover.append(vLine, hDot);
    svg.appendChild(gHover);

    const hitRect = el('rect', {
      x: M.left, y: M.top, width: PW, height: PH,
      fill: 'transparent', style: 'cursor: crosshair;'
    });
    svg.appendChild(hitRect);

    const onMove = (e) => {
      const r = svg.getBoundingClientRect();
      if (!r.width) return;
      const svgX = ((e.clientX - r.left) / r.width) * VB_W;
      // Snap to nearest real iteration
      let nearest = pts[0];
      let bestDist = Infinity;
      for (const p of pts) {
        const d = Math.abs(xOf(p.iter) - svgX);
        if (d < bestDist) { bestDist = d; nearest = p; }
      }
      const px = xOf(nearest.iter);
      const py = yOf(nearest.error);
      vLine.setAttribute('x1', px.toFixed(2));
      vLine.setAttribute('x2', px.toFixed(2));
      hDot.setAttribute('cx', px.toFixed(2));
      hDot.setAttribute('cy', py.toFixed(2));
      gHover.setAttribute('visibility', 'visible');

      const converged = nearest.error <= tolerance;
      shell.tooltip.innerHTML = `
        <div class="vec-tt-head">
          <span>ITERATION ${nearest.iter}</span>
          <span style="color:${converged ? TOKENS.accent : TOKENS.threshold}">${converged ? 'CONVERGED' : 'SOLVING'}</span>
        </div>
        <div class="vec-tt-row">
          <span><span class="vec-tt-swatch" style="background:${TOKENS.accent}"></span>3D Error</span>
          <strong>${formatError(nearest.error)} ${unit}</strong>
        </div>
        <div class="vec-tt-row">
          <span>Threshold</span>
          <strong>${tolerance} ${unit}</strong>
        </div>
      `;
      shell.tooltip.classList.add('is-visible');
      positionTooltip(shell.tooltip, shell.stage, svg, px, VB_W, 12);
    };

    const onLeave = () => {
      gHover.setAttribute('visibility', 'hidden');
      shell.tooltip.classList.remove('is-visible');
    };

    hitRect.addEventListener('pointermove', onMove);
    hitRect.addEventListener('pointerleave', onLeave);
    cleanupPointer = () => {
      hitRect.removeEventListener('pointermove', onMove);
      hitRect.removeEventListener('pointerleave', onLeave);
    };

    svgEl = svg;
    shell.stage.insertBefore(svg, shell.tooltip);

    // Footer factual summary computed strictly from real input array
    const firstCross = pts.find((p) => p.error <= tolerance);
    const reduction = pts[0].error > 0
      ? ((1 - finalPt.error / pts[0].error) * 100).toFixed(1)
      : '0.0';
    shell.foot.innerHTML = `
      <span>Final: <strong>${formatError(finalPt.error)} ${unit}</strong> (Iter ${finalPt.iter})</span>
      <span>Crossed tol: <strong>${firstCross ? 'Iter ' + firstCross.iter : 'N/A'}</strong> · −${reduction}% err</span>
    `;
  }

  draw(iterations);

  return {
    update(nextIterations) { draw(nextIterations); },
    destroy() {
      if (cleanupPointer) cleanupPointer();
      shell.card.remove();
    }
  };
}

// ============================================================================
// 2. renderDriftReplayChart(container, { distanceM, odomErrorM, ekfErrorM }, opts)
// ============================================================================
export function renderDriftReplayChart(container, data, opts = {}) {
  if (!container) throw new Error('renderDriftReplayChart: container is required.');

  const shell = buildCardShell(container, {
    kicker: opts.kicker ?? 'SLAM · Localization Replay',
    title: opts.title ?? 'Raw Odometry Drift vs. EKF Fused Estimate',
    badge: opts.badge ?? ''
  });

  let svgEl = null;
  let cleanupPointer = null;

  function interpolateAt(xs, ys, x) {
    if (x <= xs[0]) return ys[0];
    const last = xs.length - 1;
    if (x >= xs[last]) return ys[last];
    let lo = 0, hi = last;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid; else hi = mid;
    }
    const span = xs[hi] - xs[lo];
    if (span <= 0) return ys[hi];
    const t = (x - xs[lo]) / span;
    return ys[lo] + t * (ys[hi] - ys[lo]);
  }

  function draw(payload) {
    if (cleanupPointer) { cleanupPointer(); cleanupPointer = null; }
    clearStageContent(shell.stage, shell.tooltip);
    svgEl = null;

    const distanceM = Array.isArray(payload?.distanceM) ? payload.distanceM : [];
    const odomErrorM = Array.isArray(payload?.odomErrorM) ? payload.odomErrorM : [];
    const ekfErrorM = Array.isArray(payload?.ekfErrorM) ? payload.ekfErrorM : [];
    const n = Math.min(distanceM.length, odomErrorM.length, ekfErrorM.length);

    if (n < 2) {
      const empty = document.createElement('div');
      empty.className = 'vec-empty';
      empty.textContent = 'Provide matching distanceM, odomErrorM, and ekfErrorM arrays.';
      shell.stage.insertBefore(empty, shell.tooltip);
      shell.foot.textContent = 'Awaiting localization replay';
      return;
    }

    const xs = distanceM.slice(0, n).map(Number);
    const odoms = odomErrorM.slice(0, n).map(Number);
    const ekfs = ekfErrorM.slice(0, n).map(Number);

    const xMin = xs[0];
    const xMax = Math.max(xMin + 0.1, xs[n - 1]);
    const peakErr = Math.max(...odoms, ...ekfs, 0.05);
    const yInfo = niceCeiling(peakErr * 1.12, 4);
    const yMax = yInfo.max;

    shell.badgeEl.style.display = '';
    shell.badgeEl.textContent = opts.badge || `${xMax.toFixed(1)} m route`;

    const VB_W = 560;
    const VB_H = 260;
    const M = { top: 24, right: 98, bottom: 40, left: 54 };
    const PW = VB_W - M.left - M.right;
    const PH = VB_H - M.top - M.bottom;

    const xOf = (d) => M.left + ((d - xMin) / (xMax - xMin)) * PW;
    const yOf = (e) => M.top + PH - (e / yMax) * PH;

    const svg = el('svg', {
      class: 'vec-svg',
      viewBox: `0 0 ${VB_W} ${VB_H}`,
      role: 'img',
      'aria-label': 'Route distance versus position error comparing raw odometry and EKF estimate'
    });

    // Horizontal Y grid & labels
    const yTicks = Math.round(yMax / yInfo.step);
    for (let i = 0; i <= yTicks; i++) {
      const val = +(i * yInfo.step).toFixed(6);
      const py = yOf(val);
      svg.appendChild(el('line', {
        x1: M.left, x2: M.left + PW, y1: py, y2: py,
        stroke: i === 0 ? TOKENS.border : TOKENS.grid,
        'stroke-width': 1
      }));
      svg.appendChild(el('text', {
        class: 'vec-axis-label',
        x: M.left - 8, y: py + 3.5, 'text-anchor': 'end'
      }, val === 0 ? '0.00' : val.toFixed(2)));
    }

    // Vertical X grid & labels
    const xStepInfo = niceCeiling(xMax - xMin, 6);
    for (let d = xMin; d <= xMax + 1e-6; d += xStepInfo.step) {
      const clamped = Math.min(xMax, d);
      const px = xOf(clamped);
      if (clamped > xMin) {
        svg.appendChild(el('line', {
          x1: px, x2: px, y1: M.top, y2: M.top + PH,
          stroke: TOKENS.grid, 'stroke-width': 1
        }));
      }
      svg.appendChild(el('line', {
        x1: px, x2: px, y1: M.top + PH, y2: M.top + PH + 4,
        stroke: TOKENS.muted, 'stroke-width': 1
      }));
      svg.appendChild(el('text', {
        class: 'vec-axis-label',
        x: px, y: M.top + PH + 17, 'text-anchor': 'middle'
      }, `${clamped.toFixed(1)}m`));
    }

    svg.appendChild(el('line', {
      x1: M.left, x2: M.left, y1: M.top, y2: M.top + PH,
      stroke: TOKENS.border, 'stroke-width': 1
    }));

    svg.appendChild(el('text', {
      class: 'vec-axis-caption',
      x: M.left, y: M.top - 9
    }, 'POSITION ERROR (m)'));

    svg.appendChild(el('text', {
      class: 'vec-axis-caption',
      x: M.left + PW * 0.5, y: VB_H - 5, 'text-anchor': 'middle'
    }, 'ROUTE DISTANCE (m)'));

    // Subtle shaded delta band between raw odometry and EKF fused estimate
    // (kept neutral/emerald depending on signed comparison — never misrepresents transients)
    const upperPts = xs.map((d, i) => `${xOf(d).toFixed(2)},${yOf(odoms[i]).toFixed(2)}`);
    const lowerPts = xs.map((d, i) => `${xOf(d).toFixed(2)},${yOf(ekfs[i]).toFixed(2)}`).reverse();
    svg.appendChild(el('path', {
      d: `M ${upperPts.join(' L ')} L ${lowerPts.join(' L ')} Z`,
      fill: 'rgba(88, 107, 117, 0.08)'
    }));

    // Raw Odometry Drift (dashed slate)
    const odomPath = el('path', {
      d: `M ${upperPts.join(' L ')}`,
      fill: 'none',
      stroke: TOKENS.slate,
      'stroke-width': 2.0,
      'stroke-dasharray': '6 4',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    });
    svg.appendChild(odomPath);

    // EKF Fused Estimate (solid emerald #09674e)
    const ekfPts = xs.map((d, i) => `${xOf(d).toFixed(2)},${yOf(ekfs[i]).toFixed(2)}`);
    const ekfPath = el('path', {
      d: `M ${ekfPts.join(' L ')}`,
      fill: 'none',
      stroke: TOKENS.accent,
      'stroke-width': 2.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    });
    svg.appendChild(ekfPath);

    // End dots & direct right-margin labels (de-collided)
    const endX = xOf(xs[n - 1]);
    const endOdomY = yOf(odoms[n - 1]);
    const endEkfY = yOf(ekfs[n - 1]);

    svg.appendChild(el('circle', {
      cx: endX, cy: endOdomY, r: 3.5, fill: '#ffffff', stroke: TOKENS.slate, 'stroke-width': 2
    }));
    svg.appendChild(el('circle', {
      cx: endX, cy: endEkfY, r: 4.0, fill: TOKENS.accent, stroke: '#ffffff', 'stroke-width': 1.6
    }));

    let lblOdomY = endOdomY;
    let lblEkfY = endEkfY;
    if (Math.abs(lblEkfY - lblOdomY) < 28) {
      const mid = (lblOdomY + lblEkfY) * 0.5;
      lblOdomY = Math.max(M.top + 10, mid - 15);
      lblEkfY = Math.min(M.top + PH - 6, mid + 15);
    }

    const lblX = endX + 10;
    const odomTxt = el('text', { class: 'vec-mono', x: lblX, y: lblOdomY - 2, 'font-size': 10.2, 'font-weight': 600, fill: TOKENS.slate }, 'Raw Odom');
    const odomVal = el('text', { class: 'vec-mono', x: lblX, y: lblOdomY + 11, 'font-size': 10.5, 'font-weight': 700, fill: TOKENS.ink }, `${odoms[n - 1].toFixed(3)} m`);
    const ekfTxt = el('text', { class: 'vec-mono', x: lblX, y: lblEkfY - 2, 'font-size': 10.2, 'font-weight': 600, fill: TOKENS.accent }, 'EKF Fused');
    const ekfVal = el('text', { class: 'vec-mono', x: lblX, y: lblEkfY + 11, 'font-size': 10.5, 'font-weight': 700, fill: TOKENS.ink }, `${ekfs[n - 1].toFixed(3)} m`);
    svg.append(odomTxt, odomVal, ekfTxt, ekfVal);

    // Interactive hover vertical crosshair & dual-value tooltip
    const gHover = el('g', { visibility: 'hidden' });
    const vLine = el('line', {
      y1: M.top, y2: M.top + PH,
      stroke: TOKENS.muted, 'stroke-width': 1, 'stroke-dasharray': '3 3'
    });
    const dotOdom = el('circle', { r: 4.2, fill: '#ffffff', stroke: TOKENS.slate, 'stroke-width': 2 });
    const dotEkf = el('circle', { r: 4.6, fill: TOKENS.accent, stroke: '#ffffff', 'stroke-width': 2 });
    gHover.append(vLine, dotOdom, dotEkf);
    svg.appendChild(gHover);

    const hitRect = el('rect', {
      x: M.left, y: M.top, width: PW, height: PH,
      fill: 'transparent', style: 'cursor: crosshair;'
    });
    svg.appendChild(hitRect);

    const onMove = (e) => {
      const r = svg.getBoundingClientRect();
      if (!r.width) return;
      const svgX = ((e.clientX - r.left) / r.width) * VB_W;
      const frac = Math.max(0, Math.min(1, (svgX - M.left) / PW));
      const d = xMin + frac * (xMax - xMin);
      const oErr = interpolateAt(xs, odoms, d);
      const eErr = interpolateAt(xs, ekfs, d);
      const px = xOf(d);

      vLine.setAttribute('x1', px.toFixed(2));
      vLine.setAttribute('x2', px.toFixed(2));
      dotOdom.setAttribute('cx', px.toFixed(2));
      dotOdom.setAttribute('cy', yOf(oErr).toFixed(2));
      dotEkf.setAttribute('cx', px.toFixed(2));
      dotEkf.setAttribute('cy', yOf(eErr).toFixed(2));
      gHover.setAttribute('visibility', 'visible');

      const deltaM = eErr - oErr;
      const deltaPct = oErr > 0.0005 ? ((oErr - eErr) / oErr) * 100 : 0;
      const deltaText = deltaM <= 0
        ? `−${Math.abs(deltaPct).toFixed(0)}% (−${Math.abs(deltaM).toFixed(3)} m)`
        : `+${Math.abs(deltaM).toFixed(3)} m higher`;
      const deltaColor = deltaM <= 0 ? TOKENS.accent : TOKENS.threshold;
      shell.tooltip.innerHTML = `
        <div class="vec-tt-head">
          <span>DISTANCE</span>
          <span>${d.toFixed(2)} m</span>
        </div>
        <div class="vec-tt-row">
          <span><span class="vec-tt-swatch" style="background:${TOKENS.slate}"></span>Raw Odom</span>
          <strong>${oErr.toFixed(3)} m</strong>
        </div>
        <div class="vec-tt-row">
          <span><span class="vec-tt-swatch" style="background:${TOKENS.accent}"></span>EKF Fused</span>
          <strong>${eErr.toFixed(3)} m</strong>
        </div>
        <div class="vec-tt-row" style="margin-top:3px;padding-top:3px;border-top:1px solid #edf2ef;">
          <span>EKF vs Odom</span>
          <strong style="color:${deltaColor}">${deltaText}</strong>
        </div>
      `;
      shell.tooltip.classList.add('is-visible');
      positionTooltip(shell.tooltip, shell.stage, svg, px, VB_W, 12);
    };

    const onLeave = () => {
      gHover.setAttribute('visibility', 'hidden');
      shell.tooltip.classList.remove('is-visible');
    };

    hitRect.addEventListener('pointermove', onMove);
    hitRect.addEventListener('pointerleave', onLeave);
    cleanupPointer = () => {
      hitRect.removeEventListener('pointermove', onMove);
      hitRect.removeEventListener('pointerleave', onLeave);
    };

    svgEl = svg;
    shell.stage.insertBefore(svg, shell.tooltip);

    const finalOdom = odoms[n - 1];
    const finalEkf = ekfs[n - 1];
    const biasPct = xMax > 0 ? ((finalOdom / xMax) * 100).toFixed(1) : '0.0';
    const cutPct = finalOdom > 0 ? (((finalOdom - finalEkf) / finalOdom) * 100).toFixed(0) : '0';
    const rmseNote = opts.rmseText ? `<span>${opts.rmseText}</span>` : `<span>Raw bias: <strong>${biasPct}%</strong> (${finalOdom.toFixed(3)} m @ ${xMax.toFixed(1)} m)</span>`;
    shell.foot.innerHTML = `
      ${rmseNote}
      <span>EKF @ ${xMax.toFixed(1)} m: <strong>${finalEkf.toFixed(3)} m</strong> (${finalEkf <= finalOdom ? '−' + cutPct : '+' + Math.abs(Number(cutPct))}%)</span>
    `;
  }

  draw(data);

  return {
    update(nextData) { draw(nextData); },
    destroy() {
      if (cleanupPointer) cleanupPointer();
      shell.card.remove();
    }
  };
}

// ============================================================================
// 3. renderHiveBenchmarkChart(container, rows, opts)
// ============================================================================
export function renderHiveBenchmarkChart(container, rows, opts = {}) {
  if (!container) throw new Error('renderHiveBenchmarkChart: container is required.');

  const durationSec = Number.isFinite(opts.durationSec) && opts.durationSec > 0 ? opts.durationSec : 180;
  const seedBadge = opts.badge ?? `seed 42 · ${durationSec} s`;

  const shell = buildCardShell(container, {
    kicker: opts.kicker ?? 'HIVE · Multi-Agent Dispatch Benchmark',
    title: opts.title ?? 'Completed Orders & Throughput by Strategy',
    badge: seedBadge
  });

  let svgEl = null;

  function draw(rawRows) {
    clearStageContent(shell.stage, shell.tooltip);
    svgEl = null;

    const items = Array.isArray(rawRows)
      ? rawRows
          .map((r) => {
            if (!r || typeof r !== 'object') return null;
            const orders = Number(r.orders ?? r.count ?? r.value);
            if (!Number.isFinite(orders) || orders < 0) return null;
            const dur = Number.isFinite(r.durationSec) && r.durationSec > 0 ? r.durationSec : durationSec;
            const rate = Number.isFinite(r.ordersPerMin) ? r.ordersPerMin : orders / (dur / 60);
            return {
              key: String(r.key ?? r.label ?? '').toLowerCase(),
              label: String(r.label ?? r.name ?? 'Strategy'),
              orders,
              rate,
              dur
            };
          })
          .filter(Boolean)
      : [];

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'vec-empty';
      empty.textContent = 'No dispatch benchmark rows provided.';
      shell.stage.insertBefore(empty, shell.tooltip);
      shell.foot.textContent = 'Awaiting benchmark results';
      return;
    }

    const maxOrders = Math.max(...items.map((d) => d.orders), 1);
    const xInfo = niceCeiling(maxOrders * 1.12, 4);
    const xMax = Math.max(maxOrders, xInfo.max);

    const VB_W = 560;
    const ROW_H = 44;
    const M = { top: 20, right: 146, bottom: 34, left: 86 };
    const PW = VB_W - M.left - M.right;
    const PH = items.length * ROW_H;
    const VB_H = M.top + PH + M.bottom;

    const xOf = (val) => M.left + (val / xMax) * PW;

    const svg = el('svg', {
      class: 'vec-svg',
      viewBox: `0 0 ${VB_W} ${VB_H}`,
      role: 'img',
      'aria-label': 'Horizontal comparison chart of HIVE dispatch strategies'
    });

    // Vertical X gridlines & axis ticks
    const tickCount = Math.round(xMax / xInfo.step);
    for (let i = 0; i <= tickCount; i++) {
      const val = Math.round(i * xInfo.step);
      const px = xOf(val);
      svg.appendChild(el('line', {
        x1: px, x2: px, y1: M.top, y2: M.top + PH,
        stroke: i === 0 ? TOKENS.border : TOKENS.grid,
        'stroke-width': 1
      }));
      svg.appendChild(el('text', {
        class: 'vec-axis-label',
        x: px, y: M.top + PH + 16,
        'text-anchor': 'middle'
      }, val));
    }

    svg.appendChild(el('text', {
      class: 'vec-axis-caption',
      x: M.left + PW * 0.5, y: VB_H - 3,
      'text-anchor': 'middle'
    }, 'COMPLETED ORDERS'));

    svg.appendChild(el('text', {
      class: 'vec-axis-caption',
      x: M.left + PW + 10, y: M.top - 6
    }, 'COUNT · RATE'));

    const rowGroups = [];

    items.forEach((item, idx) => {
      const isLeader = item.orders === maxOrders;
      const cy = M.top + idx * ROW_H + ROW_H * 0.5;
      const barH = 22;
      const barY = cy - barH * 0.5;
      const barW = Math.max(2, (item.orders / xMax) * PW);

      const gRow = el('g', { class: 'vec-bar-row', style: 'cursor: default;' });

      // Strategy Y label
      gRow.appendChild(el('text', {
        class: 'vec-mono',
        x: M.left - 10,
        y: cy + 3.5,
        'text-anchor': 'end',
        'font-size': 11.5,
        'font-weight': isLeader ? 700 : 500,
        fill: isLeader ? TOKENS.ink : TOKENS.muted
      }, item.label));

      // Full-width subtle track
      gRow.appendChild(el('rect', {
        x: M.left, y: barY, width: PW, height: barH, rx: 4,
        fill: TOKENS.tint
      }));

      // Animated value bar (leader in #09674e emerald, runners-up in calm sage-slate)
      const fillRect = el('rect', {
        class: 'vec-bar-fill',
        x: M.left,
        y: barY,
        width: barW.toFixed(2),
        height: barH,
        rx: 4,
        fill: isLeader ? TOKENS.accent : TOKENS.runnerUp
      });
      fillRect.style.transform = 'scaleX(0)';
      gRow.appendChild(fillRect);

      // Trigger smooth bar-race entrance
      requestAnimationFrame(() => {
        fillRect.style.transitionDelay = `${idx * 60}ms`;
        fillRect.style.transform = 'scaleX(1)';
      });

      // Subtle inner tie/lead tag on bar when space permits
      if (isLeader && barW > 56) {
        gRow.appendChild(el('text', {
          class: 'vec-mono',
          x: M.left + 9,
          y: cy + 3.5,
          'font-size': 9.5,
          'font-weight': 600,
          fill: '#ffffff',
          'letter-spacing': '0.06em'
        }, 'TOP'));
      }

      // Direct right-side value label: exact count + orders/min
      const valText = el('text', {
        class: 'vec-mono',
        x: M.left + PW + 10,
        y: cy + 3.5,
        'font-size': 11,
        fill: TOKENS.muted
      });
      const countSpan = el('tspan', { 'font-weight': 700, fill: TOKENS.ink }, `${item.orders}`);
      const rateSpan = el('tspan', { fill: isLeader ? TOKENS.accent : TOKENS.muted }, ` · ${item.rate.toFixed(2)}/min`);
      valText.append(countSpan, rateSpan);
      gRow.appendChild(valText);

      // Subtle row focus hover
      gRow.addEventListener('pointerenter', () => {
        rowGroups.forEach((rg) => { rg.style.opacity = rg === gRow ? '1' : '0.48'; });
      });
      gRow.addEventListener('pointerleave', () => {
        rowGroups.forEach((rg) => { rg.style.opacity = '1'; });
      });

      rowGroups.push(gRow);
      svg.appendChild(gRow);
    });

    svgEl = svg;
    shell.stage.insertBefore(svg, shell.tooltip);

    // Footer benchmark readout
    const leaders = items.filter((d) => d.orders === maxOrders);
    const minOrders = Math.min(...items.map((d) => d.orders));
    const delta = maxOrders - minOrders;
    const leadNames = leaders.map((l) => l.label).join(' & ');
    const leadRate = leaders[0].rate.toFixed(2);
    shell.foot.innerHTML = `
      <span>Top: <strong>${leadNames}</strong> (${maxOrders} · ${leadRate} orders/min)</span>
      <span>Spread: <strong>+${delta} orders</strong> (${durationSec}s window)</span>
    `;
  }

  draw(rows);

  return {
    update(nextRows) { draw(nextRows); },
    destroy() { shell.card.remove(); }
  };
}
