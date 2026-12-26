// src/components/ekf-hud.js — Zero-dependency live EKF telemetry HUD for slam.html
// Foxglove / Isaac Sim dark studio aesthetic · ~5 Hz throttled updates · zero DOM thrashing

const SVG_NS = 'http://www.w3.org/2000/svg';
const STYLE_ID = 'vectrasim-ekf-hud-styles';
const MOBILE_BP = 768;

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .ekf-hud {
      position: absolute;
      z-index: 35;
      font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
      color: #f1f5f9;
      user-select: none;
      -webkit-user-select: none;
      -webkit-font-smoothing: antialiased;
      pointer-events: auto;
    }
    .ekf-hud.ekf-pos-top-left {
      top: var(--ekf-y, 12px);
      left: var(--ekf-x, 12px);
    }
    .ekf-hud.ekf-pos-bottom-left {
      bottom: var(--ekf-y, 16px);
      left: var(--ekf-x, 12px);
    }

    /* Collapsed 1-Line Pill */
    .ekf-pill {
      appearance: none;
      display: none;
      align-items: center;
      gap: 7px;
      height: 32px;
      padding: 0 11px 0 9px;
      border-radius: 999px;
      border: 1px solid rgba(148, 163, 184, 0.22);
      background: rgba(13, 19, 29, 0.90);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.38);
      color: #f1f5f9;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      cursor: pointer;
      transition: border-color 0.14s ease, background-color 0.14s ease;
    }
    .ekf-pill:hover {
      background: rgba(20, 29, 43, 0.95);
      border-color: rgba(148, 163, 184, 0.36);
    }
    .ekf-pill:focus-visible,
    .ekf-toggle:focus-visible {
      outline: 2px solid #10b981;
      outline-offset: 1px;
    }
    .ekf-hud.is-collapsed .ekf-pill {
      display: inline-flex;
    }
    .ekf-hud.is-collapsed .ekf-card {
      display: none;
    }

    /* Status Indicator Dot */
    .ekf-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #10b981;
      flex-shrink: 0;
      transition: background-color 0.16s ease;
    }
    .ekf-hud.is-disabled .ekf-dot {
      background: #64748b;
    }
    .ekf-pill-sep {
      color: #64748b;
    }
    .ekf-pill-ekf {
      color: #10b981;
      font-weight: 600;
    }
    .ekf-hud.is-disabled .ekf-pill-ekf {
      color: #94a3b8;
    }
    .ekf-pill-sig {
      color: #38bdf8;
    }

    /* Expanded Compact Card (248px) */
    .ekf-card {
      width: 248px;
      max-width: calc(100vw - 24px);
      background: rgba(13, 19, 29, 0.90);
      border: 1px solid rgba(148, 163, 184, 0.20);
      border-radius: 9px;
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
      overflow: hidden;
    }

    .ekf-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 8px 8px 7px 10px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.14);
    }
    .ekf-head-left {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .ekf-title {
      font-family: 'Space Grotesk', 'Inter', sans-serif;
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.02em;
      color: #f1f5f9;
      white-space: nowrap;
    }
    .ekf-head-right {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .ekf-corners-badge {
      padding: 2px 6px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.14);
      border: 1px solid rgba(16, 185, 129, 0.35);
      color: #6ee7b7;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .ekf-hud.is-disabled .ekf-corners-badge {
      background: rgba(100, 116, 139, 0.18);
      border-color: rgba(148, 163, 184, 0.28);
      color: #94a3b8;
    }
    .ekf-toggle {
      appearance: none;
      width: 22px;
      height: 22px;
      padding: 0;
      border: 1px solid transparent;
      border-radius: 5px;
      background: transparent;
      color: #8392a6;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background-color 0.13s ease, color 0.13s ease;
    }
    .ekf-toggle:hover {
      background: rgba(148, 163, 184, 0.14);
      color: #f1f5f9;
    }

    /* Metric Grid */
    .ekf-metrics {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 5px;
      padding: 8px 10px 6px;
    }
    .ekf-metric {
      background: rgba(20, 29, 43, 0.85);
      border: 1px solid rgba(148, 163, 184, 0.13);
      border-radius: 6px;
      padding: 5px 6px;
      min-width: 0;
    }
    .ekf-m-lbl {
      display: flex;
      align-items: center;
      gap: 4px;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 8.5px;
      font-weight: 500;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      color: #8392a6;
      white-space: nowrap;
      margin-bottom: 2px;
    }
    .ekf-swatch {
      width: 6px;
      height: 2px;
      border-radius: 1px;
      flex-shrink: 0;
    }
    .ekf-m-val {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 12px;
      font-weight: 600;
      line-height: 1.2;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ekf-v-odom { color: #94a3b8; }
    .ekf-v-ekf  { color: #10b981; }
    .ekf-v-sig  { color: #38bdf8; }
    .ekf-hud.is-disabled .ekf-v-ekf { color: #64748b; }

    /* Sparkline Section */
    .ekf-spark-wrap {
      padding: 2px 10px 8px;
    }
    .ekf-spark-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9px;
      color: #64748b;
      margin-bottom: 3px;
      font-variant-numeric: tabular-nums;
    }
    .ekf-spark-svg {
      display: block;
      width: 100%;
      height: 50px;
      background: rgba(8, 13, 20, 0.65);
      border: 1px solid rgba(148, 163, 184, 0.13);
      border-radius: 5px;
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

function fmtCm(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return '0.0';
  return n >= 100 ? n.toFixed(0) : n.toFixed(1);
}

function niceYMax(peak) {
  if (!Number.isFinite(peak) || peak <= 2) return 2;
  const padded = peak * 1.18;
  if (padded <= 5) return 5;
  if (padded <= 10) return 10;
  if (padded <= 20) return Math.ceil(padded / 5) * 5;
  if (padded <= 50) return Math.ceil(padded / 10) * 10;
  return Math.ceil(padded / 25) * 25;
}

/**
 * Creates a floating, collapsible EKF telemetry HUD inside `#canvas-area`.
 *
 * @param {HTMLElement} container - Target viewport container (e.g. #canvas-area)
 * @param {object} [opts]
 * @param {'top-left'|'bottom-left'} [opts.position='top-left'] - Dock corner (clear of playback bar & joystick)
 * @param {{x?:number, y?:number}} [opts.offset] - Optional px corner inset
 * @param {number} [opts.maxSamples=60] - Sparkline history length
 * @param {number} [opts.updateIntervalMs=200] - Throttle interval (~5 Hz default)
 * @param {boolean} [opts.initialCollapsed] - Force initial collapsed state (defaults to auto < 768px)
 */
export function createEkfHud(container, opts = {}) {
  if (!container) throw new Error('createEkfHud: container element is required.');
  injectStyles();

  // Ensure container is positioned so absolute docking stays inside #canvas-area
  const computedPos = window.getComputedStyle(container).position;
  if (computedPos === 'static') {
    container.style.position = 'relative';
  }

  const position = opts.position === 'bottom-left' ? 'bottom-left' : 'top-left';
  const maxSamples = Math.max(10, Number(opts.maxSamples) || 60);
  const updateIntervalMs = Math.max(50, Number(opts.updateIntervalMs) || 200);

  let isCollapsed = opts.initialCollapsed !== undefined
    ? Boolean(opts.initialCollapsed)
    : window.innerWidth < MOBILE_BP;
  let lastMobileState = window.innerWidth < MOBILE_BP;
  let lastRenderMs = 0;
  let lastEnabled = true;

  const odomHistory = [];
  const ekfHistory = [];

  // Root Element
  const root = document.createElement('aside');
  root.className = `ekf-hud ekf-pos-${position}` + (isCollapsed ? ' is-collapsed' : '');
  root.setAttribute('aria-label', 'EKF Localization Telemetry');
  if (opts.offset && typeof opts.offset.x === 'number') {
    root.style.setProperty('--ekf-x', `${opts.offset.x}px`);
  }
  if (opts.offset && typeof opts.offset.y === 'number') {
    root.style.setProperty('--ekf-y', `${opts.offset.y}px`);
  }

  // 1. Collapsed 1-Line Pill: "EKF · 0.3 cm ± 1.0 cm"
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'ekf-pill';
  pill.title = 'Expand EKF telemetry';
  pill.setAttribute('aria-expanded', String(!isCollapsed));

  const pillDot = document.createElement('span');
  pillDot.className = 'ekf-dot';
  const pillTag = document.createElement('span');
  pillTag.textContent = 'EKF';
  const pillSep = document.createElement('span');
  pillSep.className = 'ekf-pill-sep';
  pillSep.textContent = '·';
  const pillEkfVal = document.createElement('span');
  pillEkfVal.className = 'ekf-pill-ekf';
  pillEkfVal.textContent = '0.0 cm';
  const pillSigVal = document.createElement('span');
  pillSigVal.className = 'ekf-pill-sig';
  pillSigVal.textContent = '± 0.0 cm';

  pill.append(pillDot, pillTag, pillSep, pillEkfVal, pillSigVal);

  // 2. Expanded Compact Card (248px)
  const card = document.createElement('div');
  card.className = 'ekf-card';

  const head = document.createElement('div');
  head.className = 'ekf-head';

  const headLeft = document.createElement('div');
  headLeft.className = 'ekf-head-left';
  const cardDot = document.createElement('span');
  cardDot.className = 'ekf-dot';
  const titleEl = document.createElement('span');
  titleEl.className = 'ekf-title';
  titleEl.textContent = 'EKF Estimator';
  headLeft.append(cardDot, titleEl);

  const headRight = document.createElement('div');
  headRight.className = 'ekf-head-right';
  const cornersBadge = document.createElement('span');
  cornersBadge.className = 'ekf-corners-badge';
  cornersBadge.textContent = '0 corners';

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'ekf-toggle';
  collapseBtn.title = 'Collapse to pill';
  collapseBtn.setAttribute('aria-label', 'Collapse EKF HUD');
  collapseBtn.innerHTML = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3.5 8h9"/></svg>`;

  headRight.append(cornersBadge, collapseBtn);
  head.append(headLeft, headRight);

  // Metric Cells (Raw Odom, EKF Fused, 2σ Uncertainty)
  const metrics = document.createElement('div');
  metrics.className = 'ekf-metrics';

  const makeMetricCell = (labelText, swatchColor, valClass, initVal) => {
    const cell = document.createElement('div');
    cell.className = 'ekf-metric';
    const lbl = document.createElement('div');
    lbl.className = 'ekf-m-lbl';
    const sw = document.createElement('span');
    sw.className = 'ekf-swatch';
    sw.style.background = swatchColor;
    lbl.append(sw, document.createTextNode(labelText));
    const val = document.createElement('div');
    val.className = `ekf-m-val ${valClass}`;
    val.textContent = initVal;
    cell.append(lbl, val);
    return { cell, val };
  };

  const mOdom = makeMetricCell('Odom', '#94a3b8', 'ekf-v-odom', '0.0 cm');
  const mEkf  = makeMetricCell('EKF',  '#10b981', 'ekf-v-ekf',  '0.0 cm');
  const mSig  = makeMetricCell('2σ',   '#38bdf8', 'ekf-v-sig',  '±0.0');
  metrics.append(mOdom.cell, mEkf.cell, mSig.cell);

  // Dual-Line Inline SVG Sparkline (fixed DOM nodes — zero thrashing)
  const sparkWrap = document.createElement('div');
  sparkWrap.className = 'ekf-spark-wrap';

  const sparkHead = document.createElement('div');
  sparkHead.className = 'ekf-spark-head';
  const sparkTitle = document.createElement('span');
  sparkTitle.textContent = `DRIFT vs EKF (${maxSamples}f)`;
  const sparkScaleEl = document.createElement('span');
  sparkScaleEl.textContent = 'max 2 cm';
  sparkHead.append(sparkTitle, sparkScaleEl);

  const VB_W = 226;
  const VB_H = 50;
  const PAD_T = 5;
  const PAD_B = 5;
  const PAD_L = 4;
  const PAD_R = 6;
  const PLOT_W = VB_W - PAD_L - PAD_R;
  const PLOT_H = VB_H - PAD_T - PAD_B;

  const svg = elSvg('svg', {
    class: 'ekf-spark-svg',
    viewBox: `0 0 ${VB_W} ${VB_H}`,
    preserveAspectRatio: 'none',
    role: 'img',
    'aria-label': 'Raw odometry error versus EKF fused error sparkline'
  });

  // Subtle horizontal guide lines
  svg.append(
    elSvg('line', {
      x1: PAD_L, x2: VB_W - PAD_R, y1: PAD_T + PLOT_H * 0.5, y2: PAD_T + PLOT_H * 0.5,
      stroke: 'rgba(148, 163, 184, 0.14)', 'stroke-width': 1, 'stroke-dasharray': '2 3'
    }),
    elSvg('line', {
      x1: PAD_L, x2: VB_W - PAD_R, y1: PAD_T + PLOT_H, y2: PAD_T + PLOT_H,
      stroke: 'rgba(148, 163, 184, 0.22)', 'stroke-width': 1
    })
  );

  const areaEkfPath = elSvg('path', {
    d: '',
    fill: 'rgba(16, 185, 129, 0.12)'
  });
  const odomPath = elSvg('path', {
    d: '',
    fill: 'none',
    stroke: '#94a3b8',
    'stroke-width': 1.4,
    'stroke-dasharray': '3 2.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round'
  });
  const ekfPath = elSvg('path', {
    d: '',
    fill: 'none',
    stroke: '#10b981',
    'stroke-width': 1.85,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round'
  });
  const odomEndDot = elSvg('circle', {
    r: 2.2, cx: -10, cy: -10, fill: '#94a3b8'
  });
  const ekfEndDot = elSvg('circle', {
    r: 2.6, cx: -10, cy: -10, fill: '#10b981', stroke: '#080d14', 'stroke-width': 1
  });

  svg.append(areaEkfPath, odomPath, ekfPath, odomEndDot, ekfEndDot);
  sparkWrap.append(sparkHead, svg);

  card.append(head, metrics, sparkWrap);
  root.append(pill, card);
  container.appendChild(root);

  function setCollapsed(collapsed) {
    isCollapsed = Boolean(collapsed);
    root.classList.toggle('is-collapsed', isCollapsed);
    pill.setAttribute('aria-expanded', String(!isCollapsed));
  }

  function renderSparkline() {
    const n = odomHistory.length;
    if (n === 0) {
      odomPath.setAttribute('d', '');
      ekfPath.setAttribute('d', '');
      areaEkfPath.setAttribute('d', '');
      odomEndDot.setAttribute('cx', '-10');
      ekfEndDot.setAttribute('cx', '-10');
      sparkScaleEl.textContent = 'max 2 cm';
      return;
    }

    let peak = 0;
    for (let i = 0; i < n; i++) {
      if (odomHistory[i] > peak) peak = odomHistory[i];
      if (ekfHistory[i] > peak) peak = ekfHistory[i];
    }
    const yMax = niceYMax(peak);
    sparkScaleEl.textContent = `max ${yMax} cm`;

    const denom = Math.max(1, maxSamples - 1);
    const startIdx = maxSamples - n;
    let dOdom = '';
    let dEkf = '';
    let firstX = 0;
    let lastX = 0;
    let lastYOdom = 0;
    let lastYEkf = 0;

    for (let i = 0; i < n; i++) {
      const x = PAD_L + ((startIdx + i) / denom) * PLOT_W;
      const yO = PAD_T + PLOT_H - (Math.min(yMax, odomHistory[i]) / yMax) * PLOT_H;
      const yE = PAD_T + PLOT_H - (Math.min(yMax, ekfHistory[i]) / yMax) * PLOT_H;
      const cmd = i === 0 ? 'M' : 'L';
      dOdom += `${cmd}${x.toFixed(1)},${yO.toFixed(1)}`;
      dEkf += `${cmd}${x.toFixed(1)},${yE.toFixed(1)}`;
      if (i === 0) firstX = x;
      lastX = x;
      lastYOdom = yO;
      lastYEkf = yE;
    }

    const baseY = (PAD_T + PLOT_H).toFixed(1);
    odomPath.setAttribute('d', dOdom);
    ekfPath.setAttribute('d', dEkf);
    areaEkfPath.setAttribute('d', `${dEkf}L${lastX.toFixed(1)},${baseY}L${firstX.toFixed(1)},${baseY}Z`);

    odomEndDot.setAttribute('cx', lastX.toFixed(1));
    odomEndDot.setAttribute('cy', lastYOdom.toFixed(1));
    ekfEndDot.setAttribute('cx', lastX.toFixed(1));
    ekfEndDot.setAttribute('cy', lastYEkf.toFixed(1));
  }

  // Event listeners
  const onExpand = () => setCollapsed(false);
  const onCollapse = () => setCollapsed(true);
  const onResize = () => {
    const isMobileNow = window.innerWidth < MOBILE_BP;
    if (isMobileNow !== lastMobileState) {
      lastMobileState = isMobileNow;
      if (isMobileNow) setCollapsed(true);
    }
  };

  pill.addEventListener('click', onExpand);
  collapseBtn.addEventListener('click', onCollapse);
  window.addEventListener('resize', onResize, { passive: true });

  return {
    update({ odomErrCm = 0, ekfErrCm = 0, sigma2Cm = 0, landmarkCount = 0, enabled = true } = {}) {
      const now = performance.now();
      const en = Boolean(enabled);
      const stateChanged = en !== lastEnabled;

      // Throttle to ~5 Hz unless first render or EKF enabled state toggled
      if (!stateChanged && lastRenderMs > 0 && now - lastRenderMs < updateIntervalMs) {
        return;
      }
      lastRenderMs = now;
      lastEnabled = en;

      const odomVal = Math.max(0, Number(odomErrCm) || 0);
      const ekfVal = Math.max(0, Number(ekfErrCm) || 0);
      const sigVal = Math.max(0, Number(sigma2Cm) || 0);
      const count = Math.max(0, Math.round(Number(landmarkCount) || 0));

      root.classList.toggle('is-disabled', !en);

      // Update collapsed 1-line pill
      if (en) {
        pillEkfVal.textContent = `${fmtCm(ekfVal)} cm`;
        pillSigVal.textContent = `± ${fmtCm(sigVal)} cm`;
        pillSigVal.style.display = '';
      } else {
        pillEkfVal.textContent = 'OFF';
        pillSigVal.style.display = 'none';
      }

      // Update expanded metric cells
      mOdom.val.textContent = `${fmtCm(odomVal)} cm`;
      mEkf.val.textContent = en ? `${fmtCm(ekfVal)} cm` : 'OFF';
      mSig.val.textContent = en ? `±${fmtCm(sigVal)}` : '—';
      cornersBadge.textContent = en
        ? `${count} ${count === 1 ? 'corner' : 'corners'}`
        : 'BYPASSED';

      // Push sample to fixed-length buffers & redraw pre-allocated SVG paths
      odomHistory.push(odomVal);
      ekfHistory.push(en ? ekfVal : odomVal);
      if (odomHistory.length > maxSamples) {
        odomHistory.shift();
        ekfHistory.shift();
      }
      renderSparkline();
    },

    reset() {
      odomHistory.length = 0;
      ekfHistory.length = 0;
      lastRenderMs = 0;
      pillEkfVal.textContent = '0.0 cm';
      pillSigVal.textContent = '± 0.0 cm';
      mOdom.val.textContent = '0.0 cm';
      mEkf.val.textContent = '0.0 cm';
      mSig.val.textContent = '±0.0';
      cornersBadge.textContent = '0 corners';
      renderSparkline();
    },

    setCollapsed,

    isCollapsed: () => isCollapsed,

    destroy() {
      pill.removeEventListener('click', onExpand);
      collapseBtn.removeEventListener('click', onCollapse);
      window.removeEventListener('resize', onResize);
      if (root.parentNode) root.parentNode.removeChild(root);
    }
  };
}
