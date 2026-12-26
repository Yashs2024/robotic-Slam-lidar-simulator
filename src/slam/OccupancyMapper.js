// src/slam/OccupancyMapper.js
// Bayesian log-odds occupancy grid (Float32Array) + incremental ROS Nav2-style inflated costmap.
// Strictly isolated from ground truth: updates ONLY from (estimatedPose, hit.distance, hit.relAngle).

export const COST_FREE = 0;
export const COST_INSCRIBED = 253;
export const COST_LETHAL = 254;
export const COST_UNKNOWN = 255;

export class OccupancyMapper {
  constructor(opts = {}) {
    this.widthPx = Number(opts.widthPx ?? 1200);
    this.heightPx = Number(opts.heightPx ?? 800);
    this.resolution = Math.max(2, Number(opts.resolution ?? 5)); // 5 px/cell = 5 cm/cell

    this.cols = Math.ceil(this.widthPx / this.resolution);
    this.rows = Math.ceil(this.heightPx / this.resolution);
    this.size = this.cols * this.rows;

    // Bayesian log-odds parameters
    this.lOcc = Number(opts.lOcc ?? 0.90);
    this.lFree = Number(opts.lFree ?? -0.42);
    this.lMin = Number(opts.lMin ?? -4.0);
    this.lMax = Number(opts.lMax ?? 5.0);
    this.occThreshold = Number(opts.occThreshold ?? 0.65);
    this.freeThreshold = Number(opts.freeThreshold ?? -0.35);

    // ROS Nav2 costmap inflation parameters (100 px = 1 m)
    this.robotRadiusPx = Number(opts.robotRadiusPx ?? 22);
    this.inflationRadiusPx = Number(opts.inflationRadiusPx ?? 55);
    this.costScalingFactor = Number(opts.costScalingFactor ?? 0.085);

    this.logOdds = new Float32Array(this.size);
    this.costmap = new Uint8Array(this.size);
    this._lethalMask = new Uint8Array(this.size);
    this._kernel = [];
    this._inflationCells = 0;

    this._rebuildInflationKernel();
    this.reset();
  }

  reset() {
    this.logOdds.fill(0);
    this.costmap.fill(COST_UNKNOWN);
    this._lethalMask.fill(0);
  }

  setInflationParams({ robotRadiusPx, inflationRadiusPx, costScalingFactor } = {}) {
    let changed = false;
    if (robotRadiusPx !== undefined && Number(robotRadiusPx) !== this.robotRadiusPx) {
      this.robotRadiusPx = Math.max(1, Number(robotRadiusPx));
      changed = true;
    }
    if (inflationRadiusPx !== undefined && Number(inflationRadiusPx) !== this.inflationRadiusPx) {
      this.inflationRadiusPx = Math.max(this.robotRadiusPx, Number(inflationRadiusPx));
      changed = true;
    }
    if (costScalingFactor !== undefined && Number(costScalingFactor) !== this.costScalingFactor) {
      this.costScalingFactor = Math.max(0.005, Number(costScalingFactor));
      changed = true;
    }
    if (changed) {
      this._rebuildInflationKernel();
      this.rebuildFullCostmap();
    }
  }

  worldToGrid(wx, wy) {
    return {
      gx: Math.floor(wx / this.resolution),
      gy: Math.floor(wy / this.resolution)
    };
  }

  gridToWorld(gx, gy) {
    return {
      x: (gx + 0.5) * this.resolution,
      y: (gy + 0.5) * this.resolution
    };
  }

  inBounds(gx, gy) {
    return gx >= 0 && gx < this.cols && gy >= 0 && gy < this.rows;
  }

  getOccupancyProbability(gx, gy) {
    if (!this.inBounds(gx, gy)) return 0.5;
    const l = this.logOdds[gy * this.cols + gx];
    return 1 / (1 + Math.exp(-l));
  }

  getCost(gx, gy) {
    if (!this.inBounds(gx, gy)) return COST_LETHAL;
    return this.costmap[gy * this.cols + gx];
  }

  getCostAtWorld(wx, wy) {
    const { gx, gy } = this.worldToGrid(wx, wy);
    return this.getCost(gx, gy);
  }

  updateScan(estimatedPose, scanHits) {
    if (!estimatedPose || !Array.isArray(scanHits) || scanHits.length === 0) {
      return null;
    }

    const ox = Number(estimatedPose.x);
    const oy = Number(estimatedPose.y);
    const theta = Number(estimatedPose.theta);
    if (!Number.isFinite(ox) || !Number.isFinite(oy) || !Number.isFinite(theta)) {
      return null;
    }

    const res = this.resolution;
    const maxWx = this.widthPx - 1e-4;
    const maxWy = this.heightPx - 1e-4;

    let minC = this.cols;
    let maxC = -1;
    let minR = this.rows;
    let maxR = -1;

    let lethalMinC = this.cols;
    let lethalMaxC = -1;
    let lethalMinR = this.rows;
    let lethalMaxR = -1;
    let lethalFlipped = false;

    const markDirty = (c, r) => {
      if (c < minC) minC = c;
      if (c > maxC) maxC = c;
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
    };

    const markLethalFlip = (c, r) => {
      lethalFlipped = true;
      if (c < lethalMinC) lethalMinC = c;
      if (c > lethalMaxC) lethalMaxC = c;
      if (r < lethalMinR) lethalMinR = r;
      if (r > lethalMaxR) lethalMaxR = r;
    };

    for (let i = 0; i < scanHits.length; i++) {
      const h = scanHits[i];
      if (!h || h.tooClose) continue;

      const dist = Number(h.distance);
      const relAngle = Number(h.relAngle ?? h.angle);
      if (!Number.isFinite(dist) || !Number.isFinite(relAngle) || dist <= 0) continue;

      const worldAngle = theta + relAngle;
      const ex = ox + dist * Math.cos(worldAngle);
      const ey = oy + dist * Math.sin(worldAngle);

      const clipped = this._clipSegment(ox, oy, ex, ey, 0, 0, maxWx, maxWy);
      if (!clipped) continue;

      const gx0 = Math.floor(clipped.x0 / res);
      const gy0 = Math.floor(clipped.y0 / res);
      const gx1 = Math.floor(clipped.x1 / res);
      const gy1 = Math.floor(clipped.y1 / res);

      const markEndpointOccupied = Boolean(h.hit) && !clipped.clippedEnd;

      let x = gx0;
      let y = gy0;
      const dx = Math.abs(gx1 - gx0);
      const dy = Math.abs(gy1 - gy0);
      const sx = gx0 < gx1 ? 1 : -1;
      const sy = gy0 < gy1 ? 1 : -1;
      let err = dx - dy;

      while (true) {
        const atEnd = x === gx1 && y === gy1;
        if (x >= 0 && x < this.cols && y >= 0 && y < this.rows) {
          const idx = y * this.cols + x;
          const prevLethal = this._lethalMask[idx];
          let nextVal = this.logOdds[idx];

          if (atEnd && markEndpointOccupied) {
            nextVal = Math.min(this.lMax, nextVal + this.lOcc);
          } else if (!atEnd || !markEndpointOccupied) {
            nextVal = Math.max(this.lMin, nextVal + this.lFree);
          }

          this.logOdds[idx] = nextVal;
          const nowLethal = nextVal >= this.occThreshold ? 1 : 0;
          if (nowLethal !== prevLethal) {
            this._lethalMask[idx] = nowLethal;
            markLethalFlip(x, y);
          }
          markDirty(x, y);
        }

        if (atEnd) break;
        const e2 = err << 1;
        if (e2 > -dy) {
          err -= dy;
          x += sx;
        }
        if (e2 < dx) {
          err += dx;
          y += sy;
        }
      }
    }

    if (maxC < minC || maxR < minR) return null;

    let uMinC = minC;
    let uMaxC = maxC;
    let uMinR = minR;
    let uMaxR = maxR;
    if (lethalFlipped) {
      const pad = this._inflationCells;
      uMinC = Math.min(uMinC, lethalMinC - pad);
      uMaxC = Math.max(uMaxC, lethalMaxC + pad);
      uMinR = Math.min(uMinR, lethalMinR - pad);
      uMaxR = Math.max(uMaxR, lethalMaxR + pad);
    }

    uMinC = Math.max(0, uMinC);
    uMaxC = Math.min(this.cols - 1, uMaxC);
    uMinR = Math.max(0, uMinR);
    uMaxR = Math.min(this.rows - 1, uMaxR);

    this._updateCostmapRegion(uMinC, uMinR, uMaxC, uMaxR);
    return { minC: uMinC, minR: uMinR, maxC: uMaxC, maxR: uMaxR };
  }

  clearLocalRegion(wx, wy, radiusPx) {
    const rCells = Math.ceil(radiusPx / this.resolution);
    const { gx, gy } = this.worldToGrid(wx, wy);
    const c0 = Math.max(0, gx - rCells);
    const c1 = Math.min(this.cols - 1, gx + rCells);
    const r0 = Math.max(0, gy - rCells);
    const r1 = Math.min(this.rows - 1, gy + rCells);
    const rSq = radiusPx * radiusPx;

    for (let r = r0; r <= r1; r++) {
      const wyCell = (r + 0.5) * this.resolution;
      for (let c = c0; c <= c1; c++) {
        const wxCell = (c + 0.5) * this.resolution;
        if ((wxCell - wx) ** 2 + (wyCell - wy) ** 2 <= rSq) {
          const idx = r * this.cols + c;
          if (this.logOdds[idx] > 0) {
            this.logOdds[idx] = 0;
            this._lethalMask[idx] = 0;
          }
        }
      }
    }

    const pad = this._inflationCells;
    this._updateCostmapRegion(
      Math.max(0, c0 - pad),
      Math.max(0, r0 - pad),
      Math.min(this.cols - 1, c1 + pad),
      Math.min(this.rows - 1, r1 + pad)
    );
  }

  rebuildFullCostmap() {
    for (let i = 0; i < this.size; i++) {
      this._lethalMask[i] = this.logOdds[i] >= this.occThreshold ? 1 : 0;
    }
    this._updateCostmapRegion(0, 0, this.cols - 1, this.rows - 1);
  }

  _rebuildInflationKernel() {
    const res = this.resolution;
    const radCells = Math.ceil(this.inflationRadiusPx / res);
    this._inflationCells = radCells;
    const kernel = [];

    for (let dy = -radCells; dy <= radCells; dy++) {
      for (let dx = -radCells; dx <= radCells; dx++) {
        if (dx === 0 && dy === 0) continue;
        const distPx = Math.hypot(dx, dy) * res;
        if (distPx > this.inflationRadiusPx) continue;

        let cost;
        if (distPx <= this.robotRadiusPx) {
          cost = COST_INSCRIBED;
        } else {
          const decay = Math.exp(-this.costScalingFactor * (distPx - this.robotRadiusPx));
          cost = Math.max(1, Math.min(COST_INSCRIBED - 1, Math.round((COST_INSCRIBED - 1) * decay)));
        }
        kernel.push({ dx, dy, cost });
      }
    }
    this._kernel = kernel;
  }

  _updateCostmapRegion(minC, minR, maxC, maxR) {
    const cols = this.cols;

    for (let r = minR; r <= maxR; r++) {
      const rowOff = r * cols;
      for (let c = minC; c <= maxC; c++) {
        const idx = rowOff + c;
        if (this._lethalMask[idx]) {
          this.costmap[idx] = COST_LETHAL;
        } else if (this.logOdds[idx] <= this.freeThreshold) {
          this.costmap[idx] = COST_FREE;
        } else {
          this.costmap[idx] = COST_UNKNOWN;
        }
      }
    }

    const pad = this._inflationCells;
    const sMinC = Math.max(0, minC - pad);
    const sMaxC = Math.min(cols - 1, maxC + pad);
    const sMinR = Math.max(0, minR - pad);
    const sMaxR = Math.min(this.rows - 1, maxR + pad);
    const kernel = this._kernel;
    const kLen = kernel.length;

    for (let sr = sMinR; sr <= sMaxR; sr++) {
      const sRowOff = sr * cols;
      for (let sc = sMinC; sc <= sMaxC; sc++) {
        if (!this._lethalMask[sRowOff + sc]) continue;

        for (let k = 0; k < kLen; k++) {
          const entry = kernel[k];
          const tc = sc + entry.dx;
          const tr = sr + entry.dy;
          if (tc < minC || tc > maxC || tr < minR || tr > maxR) continue;
          const tIdx = tr * cols + tc;
          const cur = this.costmap[tIdx];
          if (cur === COST_LETHAL) continue;
          if (cur === COST_UNKNOWN || entry.cost > cur) {
            this.costmap[tIdx] = entry.cost;
          }
        }
      }
    }
  }

  getCoverageStats() {
    let freeCells = 0;
    let occupiedCells = 0;
    for (let i = 0; i < this.size; i++) {
      const l = this.logOdds[i];
      if (l >= this.occThreshold) occupiedCells += 1;
      else if (l <= this.freeThreshold) freeCells += 1;
    }
    const knownCells = freeCells + occupiedCells;
    return {
      knownCells,
      freeCells,
      occupiedCells,
      totalCells: this.size,
      coverageRatio: knownCells / this.size
    };
  }

  extractOccupiedVoxelCenters() {
    const out = [];
    const res = this.resolution;
    for (let r = 0; r < this.rows; r++) {
      const wy = (r + 0.5) * res;
      const rowOff = r * this.cols;
      for (let c = 0; c < this.cols; c++) {
        const l = this.logOdds[rowOff + c];
        if (l >= this.occThreshold) {
          out.push((c + 0.5) * res, wy, 1 / (1 + Math.exp(-l)));
        }
      }
    }
    return new Float32Array(out);
  }

  renderToRGBA(rgba, layers = {}) {
    const showOccupancy = layers.occupancy !== false;
    const showCostmap = Boolean(layers.costmap);
    const showUnknownFog = layers.unknownFog !== false;

    for (let i = 0; i < this.size; i++) {
      const p4 = i << 2;
      const l = this.logOdds[i];
      const cost = this.costmap[i];

      let r = 10;
      let g = 16;
      let b = 26;
      let a = showUnknownFog ? 215 : 0;

      if (showOccupancy) {
        if (l >= this.occThreshold) {
          r = 226; g = 238; b = 248; a = 255;
        } else if (l <= this.freeThreshold) {
          r = 22; g = 33; b = 48; a = 200;
        }
      }

      if (showCostmap && cost !== COST_UNKNOWN && cost !== COST_FREE) {
        if (cost === COST_LETHAL) {
          r = 239; g = 68; b = 68; a = 245;
        } else if (cost === COST_INSCRIBED) {
          r = 245; g = 158; b = 11; a = 205;
        } else {
          const t = cost / (COST_INSCRIBED - 1);
          r = Math.round(16 + t * (245 - 16));
          g = Math.round(185 + t * (158 - 185));
          b = Math.round(129 + t * (11 - 129));
          a = Math.round(45 + t * 145);
        }
      }

      rgba[p4] = r;
      rgba[p4 + 1] = g;
      rgba[p4 + 2] = b;
      rgba[p4 + 3] = a;
    }
    return rgba;
  }

  _clipSegment(x0, y0, x1, y1, minX, minY, maxX, maxY) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    let t0 = 0;
    let t1 = 1;

    const p = [-dx, dx, -dy, dy];
    const q = [x0 - minX, maxX - x0, y0 - minY, maxY - y0];

    for (let i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-12) {
        if (q[i] < 0) return null;
      } else {
        const t = q[i] / p[i];
        if (p[i] < 0) {
          if (t > t1) return null;
          if (t > t0) t0 = t;
        } else {
          if (t < t0) return null;
          if (t < t1) t1 = t;
        }
      }
    }

    return {
      x0: x0 + t0 * dx,
      y0: y0 + t0 * dy,
      x1: x0 + t1 * dx,
      y1: y0 + t1 * dy,
      clippedEnd: t1 < 1 - 1e-7
    };
  }
}
