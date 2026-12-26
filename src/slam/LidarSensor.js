// src/slam/LidarSensor.js
// Realistic 2D spinning LiDAR sensor with strict ground-truth isolation (100 px = 1 m).
// Raycasts static walls, dynamic obstacles (segments or oriented boxes), and cylindrical humans.

const TWO_PI = Math.PI * 2;

function createSeededRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= TWO_PI;
  while (r < -Math.PI) r += TWO_PI;
  return r;
}

export class LidarSensor {
  constructor(opts = {}) {
    this.numRays = this._clampInt(opts.numRays ?? 360, 90, 720);
    this.scanHz = this._clampNum(opts.scanHz ?? 10, 5, 20);
    this.minRange = Math.max(1, Number(opts.minRange ?? 12)); // 12 px = 0.12 m blind zone
    this.maxRange = this._clampNum(opts.maxRange ?? 800, 200, 1600);
    this.fovDeg = this._clampNum(opts.fovDeg ?? 360, 30, 360);

    // Gaussian range noise: sigma = sigmaBase + sigmaPerPx * range
    this.sigmaBase = Math.max(0, Number(opts.sigmaBase ?? 1.2));      // px (1.2 cm base)
    this.sigmaPerPx = Math.max(0, Number(opts.sigmaPerPx ?? 0.002));  // +1.2 px at 600 px

    // Grazing-angle dropout + random beam miss rate
    this.grazingCosThreshold = this._clampNum(opts.grazingCosThreshold ?? 0.18, 0, 0.5);
    this.grazingMaxDropProb = this._clampNum(opts.grazingMaxDropProb ?? 0.72, 0, 1);
    this.randomMissRate = this._clampNum(opts.randomMissRate ?? 0.006, 0, 0.25);

    this._seed = opts.seed !== undefined && opts.seed !== null ? (opts.seed >>> 0) : null;
    this._rand = this._seed !== null ? createSeededRng(this._seed) : Math.random;
    this._spareGauss = null;

    this._lastScanTime = -Infinity;
    this.lastScan = [];
    this.scanCount = 0;
  }

  configure(opts = {}) {
    if (opts.numRays !== undefined) this.numRays = this._clampInt(opts.numRays, 90, 720);
    if (opts.scanHz !== undefined) this.scanHz = this._clampNum(opts.scanHz, 5, 20);
    if (opts.minRange !== undefined) this.minRange = Math.max(1, Number(opts.minRange));
    if (opts.maxRange !== undefined) this.maxRange = this._clampNum(opts.maxRange, 200, 1600);
    if (opts.fovDeg !== undefined) this.fovDeg = this._clampNum(opts.fovDeg, 30, 360);
    if (opts.sigmaBase !== undefined) this.sigmaBase = Math.max(0, Number(opts.sigmaBase));
    if (opts.sigmaPerPx !== undefined) this.sigmaPerPx = Math.max(0, Number(opts.sigmaPerPx));
    if (opts.grazingCosThreshold !== undefined) {
      this.grazingCosThreshold = this._clampNum(opts.grazingCosThreshold, 0, 0.5);
    }
    if (opts.grazingMaxDropProb !== undefined) {
      this.grazingMaxDropProb = this._clampNum(opts.grazingMaxDropProb, 0, 1);
    }
    if (opts.randomMissRate !== undefined) {
      this.randomMissRate = this._clampNum(opts.randomMissRate, 0, 0.25);
    }
    if (opts.seed !== undefined) {
      this.setSeed(opts.seed);
    }
  }

  setSeed(seed) {
    this._seed = seed !== null && seed !== undefined ? (seed >>> 0) : null;
    this._rand = this._seed !== null ? createSeededRng(this._seed) : Math.random;
    this._spareGauss = null;
  }

  reset(seed = this._seed) {
    this._lastScanTime = -Infinity;
    this.lastScan = [];
    this.scanCount = 0;
    this.setSeed(seed);
  }

  shouldScan(simTimeSec) {
    const period = 1 / this.scanHz;
    return simTimeSec - this._lastScanTime >= period - 1e-6;
  }

  /**
   * Rate-limited scan aligned to scanHz. Returns scanHits array if triggered, else null.
   */
  scanIfReady(truePose, environment, simTimeSec) {
    if (!this.shouldScan(simTimeSec)) return null;
    this._lastScanTime = simTimeSec;
    return this.scan(truePose, environment, simTimeSec);
  }

  /**
   * Casts all beams from truePose against static walls, dynamicObstacles, and dynamicHumans.
   * Output strictly omits world coordinates (x: NaN, y: NaN) to enforce estimator isolation.
   */
  scan(truePose, environment = {}, timestamp = 0) {
    const ox = Number(truePose.x) || 0;
    const oy = Number(truePose.y) || 0;
    const theta = Number(truePose.theta) || 0;

    const staticSegments = this._normalizeSegments(environment?.walls);
    const dynamicSegments = this._normalizeDynamicObstacles(environment?.dynamicObstacles);
    const humans = this._normalizeHumans(environment?.dynamicHumans);

    const n = this.numRays;
    const fovRad = (this.fovDeg * Math.PI) / 180;
    const fullCircle = this.fovDeg >= 359.9;
    const hits = new Array(n);

    for (let i = 0; i < n; i++) {
      const relAngle = fullCircle
        ? wrapAngle(-Math.PI + (i / n) * TWO_PI)
        : -0.5 * fovRad + (n > 1 ? (i / (n - 1)) * fovRad : 0);

      const worldAngle = theta + relAngle;
      const dx = Math.cos(worldAngle);
      const dy = Math.sin(worldAngle);

      let bestDist = Infinity;
      let bestCosInc = 0;
      let bestType = 'none';
      let bestReflectivity = 0;

      // 1. Static walls
      for (let w = 0; w < staticSegments.length; w++) {
        const res = this._intersectRaySegment(ox, oy, dx, dy, staticSegments[w]);
        if (res && res.t < bestDist) {
          bestDist = res.t;
          bestCosInc = res.cosInc;
          bestType = 'wall';
          bestReflectivity = 0.86;
        }
      }

      // 2. Dynamic obstacles (moving walls / doors / boxes)
      for (let d = 0; d < dynamicSegments.length; d++) {
        const res = this._intersectRaySegment(ox, oy, dx, dy, dynamicSegments[d]);
        if (res && res.t < bestDist) {
          bestDist = res.t;
          bestCosInc = res.cosInc;
          bestType = 'dynamic_obstacle';
          bestReflectivity = 0.74;
        }
      }

      // 3. Dynamic humans (cylinders)
      for (let h = 0; h < humans.length; h++) {
        const res = this._intersectRayCircle(ox, oy, dx, dy, humans[h]);
        if (res && res.t < bestDist) {
          bestDist = res.t;
          bestCosInc = res.cosInc;
          bestType = 'human';
          bestReflectivity = 0.56;
        }
      }

      // Evaluate sensor range limits, blind zone, grazing dropout & random misses
      if (!Number.isFinite(bestDist) || bestDist > this.maxRange) {
        hits[i] = {
          hit: false,
          distance: this.maxRange,
          relAngle,
          angle: relAngle,
          intensity: 0,
          type: 'none',
          tooClose: false,
          timestamp,
          x: NaN,
          y: NaN
        };
        continue;
      }

      // Blind zone (< minRange): sensor cannot resolve return cleanly
      if (bestDist < this.minRange) {
        hits[i] = {
          hit: false,
          distance: bestDist,
          relAngle,
          angle: relAngle,
          intensity: 0,
          type: bestType,
          tooClose: true,
          timestamp,
          x: NaN,
          y: NaN
        };
        continue;
      }

      // Grazing-angle dropout + random miss rate
      let dropped = false;
      if (this.randomMissRate > 0 && this._rand() < this.randomMissRate) {
        dropped = true;
      } else if (this.grazingCosThreshold > 0 && bestCosInc < this.grazingCosThreshold) {
        const grazingFrac = 1 - bestCosInc / this.grazingCosThreshold;
        const dropProb = this.grazingMaxDropProb * grazingFrac;
        if (this._rand() < dropProb) {
          dropped = true;
        }
      }

      if (dropped) {
        hits[i] = {
          hit: false,
          distance: this.maxRange,
          relAngle,
          angle: relAngle,
          intensity: 0,
          type: 'none',
          tooClose: false,
          timestamp,
          x: NaN,
          y: NaN
        };
        continue;
      }

      // Apply Box-Muller Gaussian range noise: sigma = sigmaBase + k * range
      const sigma = this.sigmaBase + this.sigmaPerPx * bestDist;
      const noisyDist = sigma > 0
        ? Math.min(this.maxRange, Math.max(this.minRange, bestDist + this._nextGaussian() * sigma))
        : bestDist;

      // Lambertian incidence + distance attenuation intensity (0..255)
      const rangeAtten = 1 / (1 + (noisyDist / 550) ** 2);
      const rawIntensity = 255 * bestReflectivity * (0.28 + 0.72 * bestCosInc) * rangeAtten;
      const intensity = Math.round(Math.max(12, Math.min(255, rawIntensity)));

      hits[i] = {
        hit: true,
        distance: noisyDist,
        relAngle,
        angle: relAngle, // Exact alias required by EKFEstimator.js
        intensity,
        type: bestType,
        tooClose: false,
        timestamp,
        x: NaN, // Never leak world coordinates into estimator/mapper inputs
        y: NaN
      };
    }

    this.lastScan = hits;
    this.scanCount += 1;
    return hits;
  }

  /**
   * Separate visualization helper — projects polar scanHits from whichever pose
   * the caller chooses (estimatedPose for SLAM cloud, or truePose for debug rays).
   */
  static projectScanToWorld(pose, scanHits) {
    const ox = pose.x;
    const oy = pose.y;
    const theta = pose.theta;
    const pts = new Array(scanHits.length);

    for (let i = 0; i < scanHits.length; i++) {
      const h = scanHits[i];
      const ang = theta + (h.relAngle ?? h.angle ?? 0);
      pts[i] = {
        hit: h.hit,
        x: ox + h.distance * Math.cos(ang),
        y: oy + h.distance * Math.sin(ang),
        distance: h.distance,
        intensity: h.intensity,
        type: h.type,
        tooClose: Boolean(h.tooClose)
      };
    }
    return pts;
  }

  _nextGaussian() {
    if (this._spareGauss !== null) {
      const val = this._spareGauss;
      this._spareGauss = null;
      return val;
    }
    let u1 = 0;
    while (u1 <= 1e-12) u1 = this._rand();
    const u2 = this._rand();
    const mag = Math.sqrt(-2.0 * Math.log(u1));
    const z0 = mag * Math.cos(TWO_PI * u2);
    const z1 = mag * Math.sin(TWO_PI * u2);
    this._spareGauss = z1;
    return z0;
  }

  _normalizeSegments(raw) {
    if (!Array.isArray(raw) || raw.length === 0) return [];
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const w = raw[i];
      if (!w) continue;
      if (Number.isFinite(w.x1) && Number.isFinite(w.y1) && Number.isFinite(w.x2) && Number.isFinite(w.y2)) {
        out.push(w);
      } else if (w.a && w.b && Number.isFinite(w.a.x) && Number.isFinite(w.b.x)) {
        out.push({ x1: w.a.x, y1: w.a.y, x2: w.b.x, y2: w.b.y });
      } else if (w.start && w.end && Number.isFinite(w.start.x) && Number.isFinite(w.end.x)) {
        out.push({ x1: w.start.x, y1: w.start.y, x2: w.end.x, y2: w.end.y });
      }
    }
    return out;
  }

  _normalizeDynamicObstacles(raw) {
    if (!Array.isArray(raw) || raw.length === 0) return [];
    const segs = [];
    for (let i = 0; i < raw.length; i++) {
      const ob = raw[i];
      if (!ob || ob.active === false) continue;
      if (Number.isFinite(ob.x1) && Number.isFinite(ob.y1) && Number.isFinite(ob.x2) && Number.isFinite(ob.y2)) {
        segs.push(ob);
      } else if (Number.isFinite(ob.x) && Number.isFinite(ob.y) && Number.isFinite(ob.w) && Number.isFinite(ob.h)) {
        const hw = ob.w * 0.5;
        const hh = ob.h * 0.5;
        const ang = Number(ob.angle) || 0;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const corners = [
          [-hw, -hh],
          [hw, -hh],
          [hw, hh],
          [-hw, hh]
        ].map(([lx, ly]) => ({
          x: ob.x + lx * c - ly * s,
          y: ob.y + lx * s + ly * c
        }));
        for (let k = 0; k < 4; k++) {
          const p0 = corners[k];
          const p1 = corners[(k + 1) % 4];
          segs.push({ x1: p0.x, y1: p0.y, x2: p1.x, y2: p1.y });
        }
      }
    }
    return segs;
  }

  _normalizeHumans(raw) {
    if (!Array.isArray(raw) || raw.length === 0) return [];
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const h = raw[i];
      if (!h || h.active === false) continue;
      const r = Number(h.radius ?? h.r);
      if (Number.isFinite(h.x) && Number.isFinite(h.y) && Number.isFinite(r) && r > 0) {
        out.push({ x: h.x, y: h.y, radius: r });
      }
    }
    return out;
  }

  _intersectRaySegment(ox, oy, dx, dy, seg) {
    const sx = seg.x2 - seg.x1;
    const sy = seg.y2 - seg.y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-9) return null;

    const qpx = seg.x1 - ox;
    const qpy = seg.y1 - oy;
    const t = (qpx * sy - qpy * sx) / denom;
    if (t <= 0) return null;

    const u = (qpx * dy - qpy * dx) / denom;
    if (u < 0 || u > 1) return null;

    const len = Math.hypot(sx, sy);
    if (len < 1e-9) return null;

    let nx = -sy / len;
    let ny = sx / len;
    const dot = dx * nx + dy * ny;
    if (dot > 0) {
      nx = -nx;
      ny = -ny;
    }
    const cosInc = Math.max(0, Math.min(1, -(dx * nx + dy * ny)));
    return { t, cosInc };
  }

  _intersectRayCircle(ox, oy, dx, dy, circle) {
    const lx = ox - circle.x;
    const ly = oy - circle.y;
    const b = dx * lx + dy * ly;
    const c = lx * lx + ly * ly - circle.radius * circle.radius;

    if (c <= 0) {
      return { t: 0.01, cosInc: 1 };
    }
    const disc = b * b - c;
    if (disc < 0) return null;

    const t = -b - Math.sqrt(disc);
    if (t <= 0) return null;

    const hx = ox + t * dx;
    const hy = oy + t * dy;
    const nx = (hx - circle.x) / circle.radius;
    const ny = (hy - circle.y) / circle.radius;
    const cosInc = Math.max(0, Math.min(1, -(dx * nx + dy * ny)));
    return { t, cosInc };
  }

  _clampNum(v, lo, hi) {
    const n = Number(v);
    if (!Number.isFinite(n)) return lo;
    return n < lo ? lo : (n > hi ? hi : n);
  }

  _clampInt(v, lo, hi) {
    return Math.round(this._clampNum(v, lo, hi));
  }
}
