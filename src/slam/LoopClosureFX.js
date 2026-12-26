// src/slam/LoopClosureFX.js
// Foxglove / Cartographer-style loop-closure visual feedback for VectraSim SLAM (Three.js 0.183.1).
// Renders fading amber dashed "before snap" ghost trajectory, pulsing emerald keyframe arc,
// and non-blocking #canvas-area toast pill. Zero ground-truth dependency.

import * as THREE from 'three';

const TOAST_STYLE_ID = 'vectrasim-lc-toast-styles';

function injectToastStyles() {
  if (typeof document === 'undefined' || document.getElementById(TOAST_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = TOAST_STYLE_ID;
  style.textContent = `
    .vlc-toast {
      position: absolute;
      top: 14px;
      left: 50%;
      transform: translate3d(-50%, -8px, 0);
      z-index: 41;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      max-width: min(460px, calc(100% - 28px));
      padding: 7px 12px;
      border-radius: 999px;
      background: rgba(13, 19, 29, 0.92);
      border: 1px solid rgba(16, 185, 129, 0.55);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.48);
      color: #ecfdf5;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.28s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .vlc-toast.is-visible {
      opacity: 1;
      transform: translate3d(-50%, 0, 0);
    }
    .vlc-toast__dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #10b981;
      flex-shrink: 0;
    }
    .vlc-toast__text {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    @media (max-width: 768px) {
      .vlc-toast {
        top: 46px;
        font-size: 10px;
        padding: 6px 10px;
      }
    }
  `;
  document.head.appendChild(style);
}

export function snapshotKeyframeNodes(loopClosure) {
  if (!loopClosure || !Array.isArray(loopClosure.keyframes)) return [];
  return loopClosure.keyframes.map((kf) => ({
    id: kf.id,
    x: kf.pose.x,
    y: kf.pose.y,
    theta: kf.pose.theta
  }));
}

export class LoopClosureFX {
  constructor({
    scene,
    container = null,
    projectPoint = null,
    durationSec = 4.5,
    toastDurationMs = 4000
  } = {}) {
    if (!scene) throw new Error('LoopClosureFX: scene is required.');

    this.scene = scene;
    this.container = container;
    this.projectPoint = typeof projectPoint === 'function' ? projectPoint : null;
    this.durationSec = Math.max(1.0, Number(durationSec) || 4.5);
    this.toastDurationMs = Math.max(1000, Number(toastDurationMs) || 4000);

    this.group = new THREE.Group();
    this.group.name = 'loopClosureFX';
    this.group.visible = false;
    this.scene.add(this.group);

    this._ghostMat = new THREE.LineDashedMaterial({
      color: 0xf59e0b,
      dashSize: 0.14,
      gapSize: 0.08,
      transparent: true,
      opacity: 0.92,
      depthWrite: false
    });
    this._ghostLine = new THREE.Line(new THREE.BufferGeometry(), this._ghostMat);
    this._ghostLine.frustumCulled = false;
    this._ghostLine.renderOrder = 5;
    this.group.add(this._ghostLine);

    this._arcTubeMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.85,
      depthWrite: false
    });
    this._arcTube = new THREE.Mesh(new THREE.BufferGeometry(), this._arcTubeMat);
    this._arcTube.frustumCulled = false;
    this._arcTube.renderOrder = 6;
    this.group.add(this._arcTube);

    this._arcLineMat = new THREE.LineBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0.95,
      depthWrite: false
    });
    this._arcLine = new THREE.Line(new THREE.BufferGeometry(), this._arcLineMat);
    this._arcLine.frustumCulled = false;
    this._arcLine.renderOrder = 7;
    this.group.add(this._arcLine);

    const ringGeo = new THREE.RingGeometry(0.08, 0.13, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this._ringGeo = ringGeo;
    this._ringMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    });
    this._ringFrom = new THREE.Mesh(ringGeo, this._ringMat);
    this._ringTo = new THREE.Mesh(ringGeo, this._ringMat);
    this._ringFrom.renderOrder = 6;
    this._ringTo.renderOrder = 6;
    this.group.add(this._ringFrom, this._ringTo);

    this._toastEl = null;
    this._toastTextEl = null;
    this._toastTimer = null;
    if (this.container && typeof document !== 'undefined') {
      injectToastStyles();
      const computed = window.getComputedStyle(this.container).position;
      if (computed === 'static') this.container.style.position = 'relative';

      const toast = document.createElement('div');
      toast.className = 'vlc-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');

      const dot = document.createElement('span');
      dot.className = 'vlc-toast__dot';
      dot.setAttribute('aria-hidden', 'true');

      const textSpan = document.createElement('span');
      textSpan.className = 'vlc-toast__text';

      toast.append(dot, textSpan);
      this.container.appendChild(toast);
      this._toastEl = toast;
      this._toastTextEl = textSpan;
    }

    this._active = false;
    this._ageSec = 0;
    this._disposed = false;
  }

  _toWorldVec3(pt, yHeight) {
    if (!pt) return new THREE.Vector3(0, yHeight, 0);
    if (this.projectPoint) {
      const w = this.projectPoint(pt);
      return new THREE.Vector3(w.x, yHeight, w.z);
    }
    if (Number.isFinite(pt.z)) {
      return new THREE.Vector3(pt.x, yHeight, pt.z);
    }
    return new THREE.Vector3(pt.x || 0, yHeight, pt.y || 0);
  }

  trigger({
    beforeNodes = [],
    fromPos = null,
    toPos = null,
    deltaBeforeM = 0,
    deltaAfterM = 0,
    label = ''
  } = {}) {
    if (this._disposed) return;

    if (Array.isArray(beforeNodes) && beforeNodes.length >= 2) {
      const ghostPts = beforeNodes.map((n) => this._toWorldVec3(n, 0.145));
      this._ghostLine.geometry.dispose();
      this._ghostLine.geometry = new THREE.BufferGeometry().setFromPoints(ghostPts);
      this._ghostLine.computeLineDistances();
      this._ghostLine.visible = true;
    } else {
      this._ghostLine.visible = false;
    }

    if (fromPos && toPos) {
      const p0 = this._toWorldVec3(fromPos, 0.18);
      const p1 = this._toWorldVec3(toPos, 0.18);
      const span = p0.distanceTo(p1);
      const archH = Math.min(1.65, Math.max(0.42, span * 0.36));
      const pMid = new THREE.Vector3(
        (p0.x + p1.x) * 0.5,
        0.18 + archH,
        (p0.z + p1.z) * 0.5
      );

      const curve = new THREE.QuadraticBezierCurve3(p0, pMid, p1);
      const sampled = curve.getPoints(32);

      this._arcTube.geometry.dispose();
      this._arcTube.geometry = new THREE.TubeGeometry(curve, 28, 0.018, 6, false);
      this._arcTube.visible = true;

      this._arcLine.geometry.dispose();
      this._arcLine.geometry = new THREE.BufferGeometry().setFromPoints(sampled);
      this._arcLine.visible = true;

      this._ringFrom.position.set(p0.x, 0.05, p0.z);
      this._ringTo.position.set(p1.x, 0.05, p1.z);
      this._ringFrom.scale.set(1, 1, 1);
      this._ringTo.scale.set(1, 1, 1);
      this._ringFrom.visible = true;
      this._ringTo.visible = true;
    } else {
      this._arcTube.visible = false;
      this._arcLine.visible = false;
      this._ringFrom.visible = false;
      this._ringTo.visible = false;
    }

    this._active = true;
    this._ageSec = 0;
    this.group.visible = true;
    this._ghostMat.opacity = 0.92;
    this._arcTubeMat.opacity = 0.85;
    this._arcLineMat.opacity = 0.95;
    this._ringMat.opacity = 0.90;

    if (this._toastEl && this._toastTextEl) {
      const tag = label && String(label).trim() ? String(label).trim() : 'Pose Graph Snap';
      const bStr = Number.isFinite(Number(deltaBeforeM)) ? Number(deltaBeforeM).toFixed(2) : '0.00';
      const aStr = Number.isFinite(Number(deltaAfterM)) ? Number(deltaAfterM).toFixed(2) : '0.00';
      this._toastTextEl.textContent = `Loop closed: ${tag} · Δ${bStr}m → ${aStr}m`;
      this._toastEl.classList.add('is-visible');

      if (this._toastTimer) clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => {
        if (this._toastEl) this._toastEl.classList.remove('is-visible');
        this._toastTimer = null;
      }, this.toastDurationMs);
    }
  }

  update(dt = 1 / 60) {
    if (this._disposed || !this._active) return;

    const step = Math.max(0, Math.min(0.1, Number(dt) || 0));
    this._ageSec += step;

    if (this._ageSec >= this.durationSec) {
      this._active = false;
      this.group.visible = false;
      return;
    }

    const progress = this._ageSec / this.durationSec;
    let fade = 1;
    if (progress > 0.60) {
      const t = (progress - 0.60) / 0.40;
      fade = 1 - t * t * (3 - 2 * t);
    }

    this._ghostMat.opacity = 0.92 * fade;

    const pulse = 0.52 + 0.48 * Math.abs(Math.sin(this._ageSec * 6.2));
    this._arcTubeMat.opacity = 0.88 * pulse * fade;
    this._arcLineMat.opacity = 0.96 * fade;

    const ripple = (this._ageSec * 1.15) % 1;
    const scale = 1 + ripple * 2.2;
    this._ringFrom.scale.set(scale, 1, scale);
    this._ringTo.scale.set(scale, 1, scale);
    this._ringMat.opacity = (1 - ripple) * 0.85 * fade;
  }

  clear() {
    this._active = false;
    this._ageSec = 0;
    this.group.visible = false;
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
      this._toastTimer = null;
    }
    if (this._toastEl) this._toastEl.classList.remove('is-visible');
  }

  dispose() {
    if (this._disposed) return;
    this.clear();
    this._disposed = true;

    if (this.group.parent) this.group.parent.remove(this.group);
    this._ghostLine.geometry.dispose();
    this._ghostMat.dispose();
    this._arcTube.geometry.dispose();
    this._arcTubeMat.dispose();
    this._arcLine.geometry.dispose();
    this._arcLineMat.dispose();
    this._ringGeo.dispose();
    this._ringMat.dispose();

    if (this._toastEl && this._toastEl.parentNode) {
      this._toastEl.parentNode.removeChild(this._toastEl);
    }
    this._toastEl = null;
    this._toastTextEl = null;
  }
}

export function createLoopClosureFX(opts) {
  return new LoopClosureFX(opts);
}
