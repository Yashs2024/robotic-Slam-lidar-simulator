// src/hive/label-projector.js
// Zero-dependency 3D->2D overlay label manager for HIVE worker caution & SKU tags.
// Safe viewport clamping, sidebar/playback-bar avoidance, smooth distance fade, XSS-safe textContent.

const STYLE_ID = 'hive-label-projector-styles';

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .hlp-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 22;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      -webkit-font-smoothing: antialiased;
    }
    .hlp-tag {
      position: absolute;
      top: 0;
      left: 0;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 8px;
      border-radius: 999px;
      background: rgba(13, 19, 29, 0.88);
      border: 1px solid rgba(148, 163, 184, 0.24);
      color: #e2e8f0;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.03em;
      line-height: 1.2;
      white-space: nowrap;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
      will-change: transform, opacity;
      transition: opacity 0.10s linear;
    }
    .hlp-tag[data-variant="caution"] {
      border-color: rgba(245, 158, 11, 0.55);
      color: #fde68a;
    }
    .hlp-tag[data-variant="sku"] {
      border-color: rgba(56, 189, 248, 0.42);
      color: #bae6fd;
    }
    .hlp-tag[data-variant="dock"] {
      border-color: rgba(16, 185, 129, 0.48);
      color: #a7f3d0;
    }
    .hlp-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #94a3b8;
      flex-shrink: 0;
    }
    .hlp-tag[data-variant="caution"] .hlp-dot { background: #f59e0b; }
    .hlp-tag[data-variant="sku"] .hlp-dot     { background: #38bdf8; }
    .hlp-tag[data-variant="dock"] .hlp-dot    { background: #10b981; }
    .hlp-sub {
      color: #94a3b8;
      font-weight: 500;
    }
  `;
  document.head.appendChild(style);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function projectWorldToNDC(wx, wy, wz, viewEl, projEl) {
  const vx = viewEl[0] * wx + viewEl[4] * wy + viewEl[8] * wz + viewEl[12];
  const vy = viewEl[1] * wx + viewEl[5] * wy + viewEl[9] * wz + viewEl[13];
  const vz = viewEl[2] * wx + viewEl[6] * wy + viewEl[10] * wz + viewEl[14];

  if (vz >= -0.05) {
    return { behind: true, nx: 0, ny: 0, dist: 0 };
  }

  const dist = Math.hypot(vx, vy, vz);
  const cx = projEl[0] * vx + projEl[4] * vy + projEl[8] * vz + projEl[12];
  const cy = projEl[1] * vx + projEl[5] * vy + projEl[9] * vz + projEl[13];
  const cw = projEl[3] * vx + projEl[7] * vy + projEl[11] * vz + projEl[15];

  if (Math.abs(cw) < 1e-6) {
    return { behind: true, nx: 0, ny: 0, dist };
  }

  return {
    behind: false,
    nx: cx / cw,
    ny: cy / cw,
    dist
  };
}

export function createLabelProjector(container, opts = {}) {
  if (!container) throw new Error('createLabelProjector: container element is required.');
  injectStyles();

  const computed = window.getComputedStyle(container).position;
  if (computed === 'static') container.style.position = 'relative';

  const margin = Math.max(6, Number(opts.margin ?? 12));
  const nearFade = Math.max(2, Number(opts.nearFade ?? 26));
  const farCutoff = Math.max(nearFade + 4, Number(opts.farCutoff ?? 48));
  const avoidSelectors = Array.isArray(opts.avoidSelectors)
    ? opts.avoidSelectors
    : ['#topbar', '#left-panel', '#right-panel', '#sidebar-left', '#sidebar-right', '.side-panel', '.spb-anchor', '.kpi-mini-grid'];

  const layer = document.createElement('div');
  layer.className = 'hlp-layer';
  layer.setAttribute('aria-hidden', 'true');
  container.appendChild(layer);

  const items = new Map();
  let cachedBounds = { left: margin, right: 300, top: margin, bottom: 200, width: 320, height: 220 };
  let lastLayoutMeasureMs = 0;

  function measureSafeBounds(force = false) {
    const now = performance.now();
    if (!force && now - lastLayoutMeasureMs < 280) return cachedBounds;
    lastLayoutMeasureMs = now;

    const cRect = container.getBoundingClientRect();
    let left = margin;
    let right = cRect.width - margin;
    let top = margin;
    let bottom = cRect.height - margin;

    for (let i = 0; i < avoidSelectors.length; i++) {
      const nodes = document.querySelectorAll(avoidSelectors[i]);
      for (let j = 0; j < nodes.length; j++) {
        const el = nodes[j];
        if (!el || el === container || el.contains(container)) continue;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) continue;

        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) continue;

        const relL = r.left - cRect.left;
        const relR = r.right - cRect.left;
        const relT = r.top - cRect.top;
        const relB = r.bottom - cRect.top;
        if (relR <= 0 || relL >= cRect.width || relB <= 0 || relT >= cRect.height) continue;

        if (relL <= 12 && relR < cRect.width * 0.48 && r.height > cRect.height * 0.35) {
          left = Math.max(left, relR + margin);
        } else if (relR >= cRect.width - 12 && relL > cRect.width * 0.52 && r.height > cRect.height * 0.35) {
          right = Math.min(right, relL - margin);
        } else if (relT <= 12 && relB < cRect.height * 0.25 && r.width > cRect.width * 0.45) {
          top = Math.max(top, relB + margin);
        } else if (relB >= cRect.height - 80 && relT > cRect.height * 0.65) {
          bottom = Math.min(bottom, relT - margin);
        }
      }
    }

    if (right - left < 90) {
      left = margin;
      right = Math.max(margin + 90, cRect.width - margin);
    }
    if (bottom - top < 60) {
      top = margin;
      bottom = Math.max(margin + 60, cRect.height - margin);
    }

    cachedBounds = {
      left,
      right,
      top,
      bottom,
      width: cRect.width,
      height: cRect.height
    };
    return cachedBounds;
  }

  function upsert(id, { text = '', subtext = '', variant = 'caution', worldPos = null, yOffset = 1.45 } = {}) {
    const key = String(id);
    let entry = items.get(key);

    if (!entry) {
      const el = document.createElement('div');
      el.className = 'hlp-tag';
      el.style.visibility = 'hidden';

      const dot = document.createElement('span');
      dot.className = 'hlp-dot';
      const titleSpan = document.createElement('span');
      const subSpan = document.createElement('span');
      subSpan.className = 'hlp-sub';

      el.append(dot, titleSpan, subSpan);
      layer.appendChild(el);

      entry = {
        id: key,
        el,
        titleSpan,
        subSpan,
        worldPos: { x: 0, y: 0, z: 0 },
        yOffset,
        halfW: 48,
        halfH: 12,
        measured: false
      };
      items.set(key, entry);
    }

    if (entry.el.dataset.variant !== variant) {
      entry.el.dataset.variant = variant;
    }

    const nextText = String(text);
    const nextSub = String(subtext);
    if (entry.titleSpan.textContent !== nextText) {
      entry.titleSpan.textContent = nextText;
      entry.measured = false;
    }
    if (entry.subSpan.textContent !== nextSub) {
      entry.subSpan.textContent = nextSub;
      entry.subSpan.style.display = nextSub ? '' : 'none';
      entry.measured = false;
    }

    entry.yOffset = Number.isFinite(yOffset) ? yOffset : entry.yOffset;
    if (worldPos) {
      entry.worldPos.x = Number(worldPos.x) || 0;
      entry.worldPos.y = Number(worldPos.y) || 0;
      entry.worldPos.z = Number(worldPos.z) || 0;
    }
  }

  function remove(id) {
    const key = String(id);
    const entry = items.get(key);
    if (!entry) return;
    if (entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
    items.delete(key);
  }

  function clear() {
    items.forEach((entry) => {
      if (entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
    });
    items.clear();
  }

  function update(camera) {
    if (!camera || items.size === 0) return;

    camera.updateMatrixWorld();
    const viewEl = camera.matrixWorldInverse.elements;
    const projEl = camera.projectionMatrix.elements;
    const bounds = measureSafeBounds();

    const visibleList = [];

    items.forEach((entry) => {
      if (!entry.measured) {
        const w = entry.el.offsetWidth;
        const h = entry.el.offsetHeight;
        if (w > 0 && h > 0) {
          entry.halfW = w * 0.5;
          entry.halfH = h * 0.5;
          entry.measured = true;
        }
      }

      const proj = projectWorldToNDC(
        entry.worldPos.x,
        entry.worldPos.y + entry.yOffset,
        entry.worldPos.z,
        viewEl,
        projEl
      );

      if (
        proj.behind ||
        proj.dist >= farCutoff ||
        Math.abs(proj.nx) > 1.25 ||
        Math.abs(proj.ny) > 1.25
      ) {
        entry.el.style.visibility = 'hidden';
        entry.el.style.opacity = '0';
        return;
      }

      let distAlpha = 1;
      if (proj.dist > nearFade) {
        const t = clamp((proj.dist - nearFade) / (farCutoff - nearFade), 0, 1);
        distAlpha = 1 - t * t * (3 - 2 * t);
      }

      const edgeMax = Math.max(Math.abs(proj.nx), Math.abs(proj.ny));
      let edgeAlpha = 1;
      if (edgeMax > 0.94) {
        edgeAlpha = clamp(1 - (edgeMax - 0.94) / 0.31, 0, 1);
      }

      const alpha = distAlpha * edgeAlpha;
      if (alpha < 0.03) {
        entry.el.style.visibility = 'hidden';
        entry.el.style.opacity = '0';
        return;
      }

      const rawX = (proj.nx * 0.5 + 0.5) * bounds.width;
      const rawY = (-proj.ny * 0.5 + 0.5) * bounds.height;

      const minX = bounds.left + entry.halfW;
      const maxX = Math.max(minX, bounds.right - entry.halfW);
      const minY = bounds.top + entry.halfH;
      const maxY = Math.max(minY, bounds.bottom - entry.halfH);

      visibleList.push({
        entry,
        x: clamp(rawX, minX, maxX),
        y: clamp(rawY, minY, maxY),
        minY,
        maxY,
        alpha,
        dist: proj.dist
      });
    });

    visibleList.sort((a, b) => a.dist - b.dist);
    for (let i = 0; i < visibleList.length; i++) {
      const a = visibleList[i];
      for (let j = 0; j < i; j++) {
        const b = visibleList[j];
        const overlapX = (a.entry.halfW + b.entry.halfW + 6) - Math.abs(a.x - b.x);
        const overlapY = (a.entry.halfH + b.entry.halfH + 4) - Math.abs(a.y - b.y);
        if (overlapX > 0 && overlapY > 0) {
          const pushUp = a.y <= b.y;
          const nextY = pushUp ? b.y - (a.entry.halfH + b.entry.halfH + 5) : b.y + (a.entry.halfH + b.entry.halfH + 5);
          a.y = clamp(nextY, a.minY, a.maxY);
        }
      }
    }

    for (let i = 0; i < visibleList.length; i++) {
      const v = visibleList[i];
      const tx = v.x - v.entry.halfW;
      const ty = v.y - v.entry.halfH;
      v.entry.el.style.visibility = 'visible';
      v.entry.el.style.opacity = v.alpha.toFixed(2);
      v.entry.el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
    }
  }

  const onResize = () => measureSafeBounds(true);
  window.addEventListener('resize', onResize, { passive: true });

  return {
    upsert,
    remove,
    update,
    clear,
    destroy() {
      window.removeEventListener('resize', onResize);
      clear();
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }
  };
}
