// src/slam/LoopClosure.js
// Keyframe scan-matching loop closure + damped SE(2) Gauss-Newton pose-graph optimizer.
// Strictly ground-truth isolated: operates ONLY on (estimatedPose, polar scanHits).
// Scale: 100 px = 1 m.

const TWO_PI = Math.PI * 2;

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= TWO_PI;
  while (r < -Math.PI) r += TWO_PI;
  return r;
}

function relPose(fromPose, toPose) {
  const dx = toPose.x - fromPose.x;
  const dy = toPose.y - fromPose.y;
  const c = Math.cos(fromPose.theta);
  const s = Math.sin(fromPose.theta);
  return {
    dx: c * dx + s * dy,
    dy: -s * dx + c * dy,
    dtheta: wrapAngle(toPose.theta - fromPose.theta)
  };
}

function composePose(basePose, delta) {
  const c = Math.cos(basePose.theta);
  const s = Math.sin(basePose.theta);
  return {
    x: basePose.x + c * delta.dx - s * delta.dy,
    y: basePose.y + s * delta.dx + c * delta.dy,
    theta: wrapAngle(basePose.theta + delta.dtheta)
  };
}

export class LoopClosure {
  constructor(opts = {}) {
    this.enabled = opts.enabled !== false;

    this.minTranslationPx = Number(opts.minTranslationPx ?? 45);
    this.minRotationRad = Number(opts.minRotationRad ?? (25 * Math.PI) / 180);
    this.maxKeyframes = Math.max(20, Math.round(Number(opts.maxKeyframes ?? 240)));

    this.minKeyframeGap = Math.max(3, Math.round(Number(opts.minKeyframeGap ?? 6)));
    this.minLoopPathDistPx = Number(opts.minLoopPathDistPx ?? 260);
    this.searchRadiusPx = Number(opts.searchRadiusPx ?? 145);
    this.cooldownKeyframes = Math.max(1, Math.round(Number(opts.cooldownKeyframes ?? 3)));

    this.maxScanPoints = Math.max(24, Math.round(Number(opts.maxScanPoints ?? 96)));
    this.icpIterations = Math.max(6, Math.round(Number(opts.icpIterations ?? 18)));
    this.minInliers = Math.max(10, Math.round(Number(opts.minInliers ?? 18)));
    this.minInlierRatio = Number(opts.minInlierRatio ?? 0.62);
    this.maxMatchRmsePx = Number(opts.maxMatchRmsePx ?? 6.5);
    this.maxCorrectionDistPx = Number(opts.maxCorrectionDistPx ?? 140);
    this.maxCorrectionYawRad = Number(opts.maxCorrectionYawRad ?? 0.65);

    this.odomWeightPos = Number(opts.odomWeightPos ?? 0.12);
    this.odomWeightAng = Number(opts.odomWeightAng ?? 650);
    this.loopWeightPos = Number(opts.loopWeightPos ?? 1.2);
    this.loopWeightAng = Number(opts.loopWeightAng ?? 6500);
    this.gnIterations = Math.max(2, Math.round(Number(opts.gnIterations ?? 8)));
    this.gnDamping = Number(opts.gnDamping ?? 1e-3);

    this.onLog = typeof opts.onLog === 'function' ? opts.onLog : null;
    this.reset();
  }

  reset() {
    this.keyframes = [];
    this.odomEdges = [];
    this.loopEdges = [];
    this.closureEvents = [];
    this.closureCount = 0;
    this.lastResidual = null;

    this._travelDistPx = 0;
    this._lastAnchorPose = null;
    this._lastClosureKfId = -999;
  }

  update(estimatedPose, scanHits, timestamp = 0) {
    if (!this.enabled || !estimatedPose || !Array.isArray(scanHits) || scanHits.length === 0) {
      return null;
    }

    const pose = {
      x: Number(estimatedPose.x) || 0,
      y: Number(estimatedPose.y) || 0,
      theta: wrapAngle(Number(estimatedPose.theta) || 0)
    };

    if (this._lastAnchorPose) {
      this._travelDistPx += Math.hypot(
        pose.x - this._lastAnchorPose.x,
        pose.y - this._lastAnchorPose.y
      );
    }
    this._lastAnchorPose = { ...pose };

    if (this.keyframes.length > 0) {
      const prevKf = this.keyframes[this.keyframes.length - 1];
      const dist = Math.hypot(pose.x - prevKf.rawPose.x, pose.y - prevKf.rawPose.y);
      const dAng = Math.abs(wrapAngle(pose.theta - prevKf.rawPose.theta));
      if (dist < this.minTranslationPx && dAng < this.minRotationRad) {
        return null;
      }
    }

    if (this.keyframes.length >= this.maxKeyframes) {
      return null;
    }

    const scanLocal = this._extractLocalScan(scanHits);
    if (scanLocal.length < this.minInliers * 2) {
      return null;
    }

    const id = this.keyframes.length;
    const kf = {
      id,
      pose: { ...pose },
      rawPose: { ...pose },
      scanLocal,
      polarDesc: this._buildPolarDescriptor(scanHits),
      compactScan: this._compressScanHits(scanHits),
      travelDistPx: this._travelDistPx,
      timestamp
    };

    if (id > 0) {
      const prevKf = this.keyframes[id - 1];
      const rel = relPose(prevKf.rawPose, kf.rawPose);
      kf.pose = composePose(prevKf.pose, rel);
      this.odomEdges.push({
        from: id - 1,
        to: id,
        dx: rel.dx,
        dy: rel.dy,
        dtheta: rel.dtheta
      });
    }

    this.keyframes.push(kf);

    if (id - this._lastClosureKfId < this.cooldownKeyframes) {
      return null;
    }

    const match = this._findBestLoopCandidate(kf);
    if (!match) return null;

    const beforePose = { ...kf.pose };

    this.loopEdges.push({
      from: match.refKf.id,
      to: kf.id,
      dx: match.rel.dx,
      dy: match.rel.dy,
      dtheta: match.rel.dtheta,
      rmsePx: match.rmsePx,
      inlierRatio: match.inlierRatio,
      timestamp
    });

    const optStats = this.optimizePoseGraph();

    const afterPose = { ...kf.pose };
    const residual = {
      dx: afterPose.x - beforePose.x,
      dy: afterPose.y - beforePose.y,
      dtheta: wrapAngle(afterPose.theta - beforePose.theta)
    };

    this._lastClosureKfId = kf.id;
    this.closureCount += 1;
    this.lastResidual = residual;

    const event = {
      fromId: match.refKf.id,
      toId: kf.id,
      residual,
      beforePose,
      correctedPose: afterPose,
      rmsePx: match.rmsePx,
      inlierRatio: match.inlierRatio,
      iterations: optStats.iterations,
      finalCost: optStats.finalCost,
      timestamp
    };

    this.closureEvents.push(event);
    if (this.closureEvents.length > 50) this.closureEvents.shift();

    this._log(
      'success',
      `Loop closure KF#${kf.id} -> KF#${match.refKf.id} | ` +
        `Δx=${(residual.dx / 100).toFixed(3)}m Δy=${(residual.dy / 100).toFixed(3)}m ` +
        `Δθ=${((residual.dtheta * 180) / Math.PI).toFixed(1)}° (RMSE ${match.rmsePx.toFixed(1)}px)`
    );

    return event;
  }

  rebuildMapFromKeyframes(mapper) {
    if (!mapper || this.keyframes.length === 0) return;
    mapper.reset();
    for (let i = 0; i < this.keyframes.length; i++) {
      const kf = this.keyframes[i];
      if (kf.compactScan && kf.compactScan.length > 0) {
        mapper.updateScan(kf.pose, kf.compactScan);
      }
    }
    mapper.rebuildFullCostmap();
  }

  applyCorrectionToEstimator(ekf, event) {
    if (!ekf || !event || !event.correctedPose) return;
    const { dtheta } = event.residual;
    const bx = event.beforePose.x;
    const by = event.beforePose.y;
    const c = Math.cos(dtheta);
    const s = Math.sin(dtheta);

    ekf.state[0] = event.correctedPose.x;
    ekf.state[1] = event.correctedPose.y;
    ekf.state[2] = event.correctedPose.theta;

    if (Array.isArray(ekf.landmarks)) {
      for (let i = 0; i < ekf.landmarks.length; i++) {
        const lm = ekf.landmarks[i];
        const rx = lm.x - bx;
        const ry = lm.y - by;
        lm.x = event.correctedPose.x + rx * c - ry * s;
        lm.y = event.correctedPose.y + rx * s + ry * c;
      }
    }
  }

  getPoseGraphRenderData() {
    const nodes = this.keyframes.map((kf) => ({
      id: kf.id,
      x: kf.pose.x,
      y: kf.pose.y,
      theta: kf.pose.theta
    }));

    const odomSegments = this.odomEdges.map((e) => ({
      from: this.keyframes[e.from].pose,
      to: this.keyframes[e.to].pose
    }));

    const loopSegments = this.loopEdges.map((e) => ({
      fromId: e.from,
      toId: e.to,
      from: this.keyframes[e.from].pose,
      to: this.keyframes[e.to].pose,
      rmsePx: e.rmsePx
    }));

    return { nodes, odomSegments, loopSegments };
  }

  _findBestLoopCandidate(currKf) {
    const candidates = [];
    const rSqMax = this.searchRadiusPx * this.searchRadiusPx;

    for (let i = 0; i <= currKf.id - this.minKeyframeGap; i++) {
      const refKf = this.keyframes[i];
      if (currKf.travelDistPx - refKf.travelDistPx < this.minLoopPathDistPx) continue;

      const dx = currKf.pose.x - refKf.pose.x;
      const dy = currKf.pose.y - refKf.pose.y;
      const dSq = dx * dx + dy * dy;
      if (dSq > rSqMax) continue;

      const corr = this._correlatePolarDescriptors(refKf.polarDesc, currKf.polarDesc);
      candidates.push({ refKf, distSq: dSq, descScore: corr.score, descYaw: corr.yaw });
    }

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => (a.distSq / rSqMax - a.descScore * 0.45) - (b.distSq / rSqMax - b.descScore * 0.45));

    const maxToTest = Math.min(4, candidates.length);
    let bestMatch = null;

    for (let c = 0; c < maxToTest; c++) {
      const cand = candidates[c];
      const priorRel = relPose(cand.refKf.pose, currKf.pose);

      const yawSeeds = [priorRel.dtheta];
      const descYawDiff = Math.abs(wrapAngle(cand.descYaw - priorRel.dtheta));
      if (descYawDiff > 0.08 && descYawDiff < this.maxCorrectionYawRad) {
        yawSeeds.push(cand.descYaw);
      }

      for (let s = 0; s < yawSeeds.length; s++) {
        const res = this._runICP2D(cand.refKf.scanLocal, currKf.scanLocal, {
          dx: priorRel.dx,
          dy: priorRel.dy,
          dtheta: yawSeeds[s]
        });

        if (!res) continue;

        const corrDist = Math.hypot(res.rel.dx - priorRel.dx, res.rel.dy - priorRel.dy);
        const corrYaw = Math.abs(wrapAngle(res.rel.dtheta - priorRel.dtheta));
        if (corrDist > this.maxCorrectionDistPx || corrYaw > this.maxCorrectionYawRad) {
          continue;
        }

        if (
          res.inliers >= this.minInliers &&
          res.inlierRatio >= this.minInlierRatio &&
          res.rmsePx <= this.maxMatchRmsePx
        ) {
          if (!bestMatch || res.rmsePx < bestMatch.rmsePx) {
            bestMatch = {
              refKf: cand.refKf,
              rel: res.rel,
              rmsePx: res.rmsePx,
              inliers: res.inliers,
              inlierRatio: res.inlierRatio
            };
          }
        }
      }
    }

    return bestMatch;
  }

  _runICP2D(refPts, srcPts, initRel) {
    const nRef = refPts.length >> 1;
    const nSrc = srcPts.length >> 1;
    if (nRef < this.minInliers || nSrc < this.minInliers) return null;

    // Step 1: Build chamfer distance score grid over refPts (10 px cell, exact 2D obstacle band)
    const CELL = 10;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let j = 0; j < nRef; j++) {
      const rx = refPts[j * 2];
      const ry = refPts[j * 2 + 1];
      if (rx < minX) minX = rx;
      if (rx > maxX) maxX = rx;
      if (ry < minY) minY = ry;
      if (ry > maxY) maxY = ry;
    }
    const PAD = 30;
    const ox = minX - PAD;
    const oy = minY - PAD;
    const gw = Math.max(4, Math.ceil((maxX + PAD - ox) / CELL) + 1);
    const gh = Math.max(4, Math.ceil((maxY + PAD - oy) / CELL) + 1);
    const grid = new Uint8Array(gw * gh);

    // Stamp smooth 3-ring chamfer score (0..255) around each reference scan point
    const KERNEL = [
      [0, 0, 255],
      [1, 0, 170], [-1, 0, 170], [0, 1, 170], [0, -1, 170],
      [1, 1, 120], [1, -1, 120], [-1, 1, 120], [-1, -1, 120],
      [2, 0, 65], [-2, 0, 65], [0, 2, 65], [0, -2, 65]
    ];
    for (let j = 0; j < nRef; j++) {
      const gx = Math.floor((refPts[j * 2] - ox) / CELL);
      const gy = Math.floor((refPts[j * 2 + 1] - oy) / CELL);
      for (let k = 0; k < KERNEL.length; k++) {
        const nx = gx + KERNEL[k][0];
        const ny = gy + KERNEL[k][1];
        if (nx < 0 || nx >= gw || ny < 0 || ny >= gh) continue;
        const idx = ny * gw + nx;
        if (KERNEL[k][2] > grid[idx]) grid[idx] = KERNEL[k][2];
      }
    }

    const scorePose = (tx, ty, th, stride) => {
      const c = Math.cos(th);
      const s = Math.sin(th);
      let sum = 0;
      for (let i = 0; i < nSrc; i += stride) {
        const sx = srcPts[i * 2];
        const sy = srcPts[i * 2 + 1];
        const gx = Math.floor((c * sx - s * sy + tx - ox) / CELL);
        const gy = Math.floor((s * sx + c * sy + ty - oy) / CELL);
        if (gx >= 0 && gx < gw && gy >= 0 && gy < gh) {
          sum += grid[gy * gw + gx];
        }
      }
      return sum;
    };

    // Step 2: Coarse-to-fine Cartographer-style correlative search around initRel
    let bestTx = initRel.dx;
    let bestTy = initRel.dy;
    let bestTh = wrapAngle(initRel.dtheta);
    let bestScore = -1;
    const coarseStride = Math.max(1, Math.floor(nSrc / 32));
    const yawSpan = Math.min(0.55, this.maxCorrectionYawRad);

    for (let dyaw = -yawSpan; dyaw <= yawSpan + 1e-6; dyaw += 0.07) {
      const th = wrapAngle(initRel.dtheta + dyaw);
      for (let dtx = -90; dtx <= 90; dtx += 18) {
        const tx = initRel.dx + dtx;
        for (let dty = -90; dty <= 90; dty += 18) {
          const ty = initRel.dy + dty;
          const sc = scorePose(tx, ty, th, coarseStride);
          if (sc > bestScore) {
            bestScore = sc;
            bestTx = tx;
            bestTy = ty;
            bestTh = th;
          }
        }
      }
    }

    const medStride = Math.max(1, Math.floor(nSrc / 48));
    const cTx = bestTx;
    const cTy = bestTy;
    const cTh = bestTh;
    for (let dyaw = -0.08; dyaw <= 0.081; dyaw += 0.02) {
      const th = wrapAngle(cTh + dyaw);
      for (let dtx = -18; dtx <= 18; dtx += 6) {
        const tx = cTx + dtx;
        for (let dty = -18; dty <= 18; dty += 6) {
          const ty = cTy + dty;
          const sc = scorePose(tx, ty, th, medStride);
          if (sc > bestScore) {
            bestScore = sc;
            bestTx = tx;
            bestTy = ty;
            bestTh = th;
          }
        }
      }
    }

    // Step 3: Estimate unit surface normals on refPts for Point-to-Line SE(2) ICP refinement
    const refNx = new Float32Array(nRef);
    const refNy = new Float32Array(nRef);
    const hasNormal = new Uint8Array(nRef);
    for (let j = 0; j < nRef; j++) {
      const jp = (j - 1 + nRef) % nRef;
      const jn = (j + 1) % nRef;
      const ax = refPts[j * 2] - refPts[jp * 2];
      const ay = refPts[j * 2 + 1] - refPts[jp * 2 + 1];
      const bx = refPts[jn * 2] - refPts[j * 2];
      const by = refPts[jn * 2 + 1] - refPts[j * 2 + 1];
      const lenA = Math.hypot(ax, ay);
      const lenB = Math.hypot(bx, by);
      let vx = 0;
      let vy = 0;
      if (lenA > 1 && lenA < 55 && lenB > 1 && lenB < 55) {
        vx = ax / lenA + bx / lenB;
        vy = ay / lenA + by / lenB;
      } else if (lenA > 1 && lenA < 55) {
        vx = ax; vy = ay;
      } else if (lenB > 1 && lenB < 55) {
        vx = bx; vy = by;
      }
      const vLen = Math.hypot(vx, vy);
      if (vLen > 1e-4) {
        refNx[j] = -vy / vLen;
        refNy[j] = vx / vLen;
        hasNormal[j] = 1;
      }
    }

    let tx = bestTx;
    let ty = bestTy;
    let th = bestTh;

    for (let iter = 0; iter < this.icpIterations; iter++) {
      const gatePx = Math.max(18, 36 - iter * 1.5);
      const gateSq = gatePx * gatePx;
      const c = Math.cos(th);
      const s = Math.sin(th);

      // Accumulate 3x3 Gauss-Newton normal equations H*delta = -g
      let h00 = 1e-2, h01 = 0, h02 = 0;
      let h11 = 1e-2, h12 = 0, h22 = 1e1;
      let g0 = 0, g1 = 0, g2 = 0;
      let inliers = 0;

      for (let i = 0; i < nSrc; i++) {
        const sx = srcPts[i * 2];
        const sy = srcPts[i * 2 + 1];
        const rx = c * sx - s * sy;
        const ry = s * sx + c * sy;
        const px = rx + tx;
        const py = ry + ty;

        let bestDSq = gateSq;
        let bestJ = -1;
        for (let j = 0; j < nRef; j++) {
          const dSq = (px - refPts[j * 2]) ** 2 + (py - refPts[j * 2 + 1]) ** 2;
          if (dSq < bestDSq) {
            bestDSq = dSq;
            bestJ = j;
          }
        }
        if (bestJ < 0) continue;

        const qx = refPts[bestJ * 2];
        const qy = refPts[bestJ * 2 + 1];
        const ex = px - qx;
        const ey = py - qy;

        if (hasNormal[bestJ]) {
          const nx = refNx[bestJ];
          const ny = refNy[bestJ];
          const r = nx * ex + ny * ey;
          if (Math.abs(r) > gatePx * 0.65) continue;
          const jt = -nx * ry + ny * rx;
          const w = 1 / (1 + (r / 6) ** 2); // Cauchy robust weight
          h00 += w * nx * nx; h01 += w * nx * ny; h02 += w * nx * jt;
          h11 += w * ny * ny; h12 += w * ny * jt;
          h22 += w * jt * jt;
          g0 += w * nx * r; g1 += w * ny * r; g2 += w * jt * r;
          inliers += 1;
        }
      }

      if (inliers < this.minInliers) break;

      // Solve symmetric 3x3 system via Cholesky/Gaussian elimination
      const det =
        h00 * (h11 * h22 - h12 * h12) -
        h01 * (h01 * h22 - h12 * h02) +
        h02 * (h01 * h12 - h11 * h02);
      if (Math.abs(det) < 1e-9) break;

      const invDet = 1 / det;
      const dtx = -invDet * (
        g0 * (h11 * h22 - h12 * h12) -
        g1 * (h01 * h22 - h12 * h02) +
        g2 * (h01 * h12 - h11 * h02)
      );
      const dty = -invDet * (
        -g0 * (h01 * h22 - h02 * h12) +
        g1 * (h00 * h22 - h02 * h02) -
        g2 * (h00 * h12 - h01 * h02)
      );
      const dth = -invDet * (
        g0 * (h01 * h12 - h02 * h11) -
        g1 * (h00 * h12 - h02 * h01) +
        g2 * (h00 * h11 - h01 * h01)
      );

      // Clamp step magnitude for stability
      const stepT = Math.hypot(dtx, dty);
      const scaleT = stepT > 12 ? 12 / stepT : 1;
      const clampedDth = Math.max(-0.08, Math.min(0.08, dth));

      tx += dtx * scaleT;
      ty += dty * scaleT;
      th = wrapAngle(th + clampedDth);

      if (iter >= 3 && stepT < 0.04 && Math.abs(clampedDth) < 5e-4) break;
    }

    // Step 4: Verify alignment strictly with perpendicular point-to-line error (immune to sparse ray spacing)
    const cf = Math.cos(th);
    const sf = Math.sin(th);
    const verifyGateSq = 36 * 36;
    let finalInliers = 0;
    let finalSqSum = 0;

    for (let i = 0; i < nSrc; i++) {
      const sx = srcPts[i * 2];
      const sy = srcPts[i * 2 + 1];
      const px = cf * sx - sf * sy + tx;
      const py = sf * sx + cf * sy + ty;

      let bestDSq = verifyGateSq;
      let bestJ = -1;
      for (let j = 0; j < nRef; j++) {
        const dSq = (px - refPts[j * 2]) ** 2 + (py - refPts[j * 2 + 1]) ** 2;
        if (dSq < bestDSq) {
          bestDSq = dSq;
          bestJ = j;
        }
      }
      if (bestJ >= 0 && hasNormal[bestJ]) {
        const perp = (px - refPts[bestJ * 2]) * refNx[bestJ] + (py - refPts[bestJ * 2 + 1]) * refNy[bestJ];
        if (Math.abs(perp) <= 12) {
          finalInliers += 1;
          finalSqSum += perp * perp;
        }
      }
    }

    if (finalInliers < this.minInliers) return null;

    return {
      rel: { dx: tx, dy: ty, dtheta: th },
      inliers: finalInliers,
      inlierRatio: finalInliers / nSrc,
      rmsePx: Math.sqrt(finalSqSum / finalInliers)
    };
  }

  optimizePoseGraph() {
    const n = this.keyframes.length;
    if (n <= 1 || this.loopEdges.length === 0) {
      return { iterations: 0, finalCost: 0 };
    }

    const edges = [];
    for (let i = 0; i < this.odomEdges.length; i++) {
      const e = this.odomEdges[i];
      edges.push({
        i: e.from,
        j: e.to,
        dx: e.dx,
        dy: e.dy,
        dtheta: e.dtheta,
        wPos: this.odomWeightPos,
        wAng: this.odomWeightAng
      });
    }
    for (let i = 0; i < this.loopEdges.length; i++) {
      const e = this.loopEdges[i];
      edges.push({
        i: e.from,
        j: e.to,
        dx: e.dx,
        dy: e.dy,
        dtheta: e.dtheta,
        wPos: this.loopWeightPos,
        wAng: this.loopWeightAng
      });
    }

    const dim = n * 3;
    const b = new Float64Array(dim);
    const diag = new Float64Array(dim);
    const edgeCache = new Array(edges.length);

    let finalCost = 0;
    let itersRun = 0;

    for (let gn = 0; gn < this.gnIterations; gn++) {
      b.fill(0);
      diag.fill(0);
      let cost = 0;

      for (let k = 0; k < edges.length; k++) {
        const e = edges[k];
        const pi = this.keyframes[e.i].pose;
        const pj = this.keyframes[e.j].pose;

        const c = Math.cos(pi.theta);
        const s = Math.sin(pi.theta);
        const ddx = pj.x - pi.x;
        const ddy = pj.y - pi.y;

        const predX = c * ddx + s * ddy;
        const predY = -s * ddx + c * ddy;
        const predTh = wrapAngle(pj.theta - pi.theta);

        const ex = predX - e.dx;
        const ey = predY - e.dy;
        const eth = wrapAngle(predTh - e.dtheta);

        cost += e.wPos * (ex * ex + ey * ey) + e.wAng * eth * eth;

        const a02 = predY;
        const a12 = -predX;

        edgeCache[k] = {
          i: e.i,
          j: e.j,
          c,
          s,
          a02,
          a12,
          wPos: e.wPos,
          wAng: e.wAng
        };

        const wex = e.wPos * ex;
        const wey = e.wPos * ey;
        const weth = e.wAng * eth;

        if (e.i > 0) {
          const io = e.i * 3;
          b[io] += -c * wex + s * wey;
          b[io + 1] += -s * wex - c * wey;
          b[io + 2] += a02 * wex + a12 * wey - weth;

          diag[io] += e.wPos;
          diag[io + 1] += e.wPos;
          diag[io + 2] += e.wPos * (a02 * a02 + a12 * a12) + e.wAng;
        }

        if (e.j > 0) {
          const jo = e.j * 3;
          b[jo] += c * wex - s * wey;
          b[jo + 1] += s * wex + c * wey;
          b[jo + 2] += weth;

          diag[jo] += e.wPos;
          diag[jo + 1] += e.wPos;
          diag[jo + 2] += e.wAng;
        }
      }

      finalCost = cost;
      itersRun = gn + 1;

      const delta = this._solvePCG(edgeCache, b, diag, dim, Math.min(80, dim * 2));

      let maxStep = 0;
      for (let i = 1; i < n; i++) {
        const io = i * 3;
        const dx = delta[io];
        const dy = delta[io + 1];
        const dth = delta[io + 2];
        const kf = this.keyframes[i];
        kf.pose.x += dx;
        kf.pose.y += dy;
        kf.pose.theta = wrapAngle(kf.pose.theta + dth);

        const mag = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dth) * 50);
        if (mag > maxStep) maxStep = mag;
      }

      if (maxStep < 1e-3) break;
    }

    return { iterations: itersRun, finalCost };
  }

  _solvePCG(edgeCache, b, diag, dim, maxIters) {
    const x = new Float64Array(dim);
    const r = new Float64Array(dim);
    const z = new Float64Array(dim);
    const p = new Float64Array(dim);
    const Ap = new Float64Array(dim);
    const invDiag = new Float64Array(dim);
    const damping = this.gnDamping;

    let rzOld = 0;
    for (let k = 3; k < dim; k++) {
      r[k] = -b[k];
      invDiag[k] = 1 / Math.max(1e-6, diag[k] + damping);
      z[k] = invDiag[k] * r[k];
      p[k] = z[k];
      rzOld += r[k] * z[k];
    }

    if (rzOld < 1e-12) return x;

    for (let iter = 0; iter < maxIters; iter++) {
      Ap.fill(0);
      for (let k = 3; k < dim; k++) {
        Ap[k] = damping * p[k];
      }

      for (let eIdx = 0; eIdx < edgeCache.length; eIdx++) {
        const ec = edgeCache[eIdx];
        const io = ec.i * 3;
        const jo = ec.j * 3;

        const pix = ec.i > 0 ? p[io] : 0;
        const piy = ec.i > 0 ? p[io + 1] : 0;
        const pit = ec.i > 0 ? p[io + 2] : 0;
        const pjx = ec.j > 0 ? p[jo] : 0;
        const pjy = ec.j > 0 ? p[jo + 1] : 0;
        const pjt = ec.j > 0 ? p[jo + 2] : 0;

        const u0 = -ec.c * pix - ec.s * piy + ec.a02 * pit + ec.c * pjx + ec.s * pjy;
        const u1 = ec.s * pix - ec.c * piy + ec.a12 * pit - ec.s * pjx + ec.c * pjy;
        const u2 = -pit + pjt;

        const wu0 = ec.wPos * u0;
        const wu1 = ec.wPos * u1;
        const wu2 = ec.wAng * u2;

        if (ec.i > 0) {
          Ap[io] += -ec.c * wu0 + ec.s * wu1;
          Ap[io + 1] += -ec.s * wu0 - ec.c * wu1;
          Ap[io + 2] += ec.a02 * wu0 + ec.a12 * wu1 - wu2;
        }
        if (ec.j > 0) {
          Ap[jo] += ec.c * wu0 - ec.s * wu1;
          Ap[jo + 1] += ec.s * wu0 + ec.c * wu1;
          Ap[jo + 2] += wu2;
        }
      }

      let pAp = 0;
      for (let k = 3; k < dim; k++) pAp += p[k] * Ap[k];
      if (pAp <= 1e-12) break;

      const alpha = rzOld / pAp;
      let rzNew = 0;
      for (let k = 3; k < dim; k++) {
        x[k] += alpha * p[k];
        r[k] -= alpha * Ap[k];
        z[k] = invDiag[k] * r[k];
        rzNew += r[k] * z[k];
      }

      if (rzNew < 1e-10) break;

      const beta = rzNew / rzOld;
      for (let k = 3; k < dim; k++) {
        p[k] = z[k] + beta * p[k];
      }
      rzOld = rzNew;
    }

    return x;
  }

  _extractLocalScan(scanHits) {
    const valid = [];
    for (let i = 0; i < scanHits.length; i++) {
      const h = scanHits[i];
      if (!h || !h.hit || h.tooClose) continue;
      const r = Number(h.distance);
      const phi = Number(h.relAngle ?? h.angle);
      if (!Number.isFinite(r) || !Number.isFinite(phi) || r <= 2) continue;
      valid.push({ r, phi });
    }

    const stride = Math.max(1, Math.floor(valid.length / this.maxScanPoints));
    const coords = [];
    for (let i = 0; i < valid.length; i += stride) {
      const p = valid[i];
      coords.push(p.r * Math.cos(p.phi), p.r * Math.sin(p.phi));
    }
    return new Float32Array(coords);
  }

  _buildPolarDescriptor(scanHits) {
    const bins = 72;
    const sum = new Float32Array(bins);
    const cnt = new Uint16Array(bins);

    for (let i = 0; i < scanHits.length; i++) {
      const h = scanHits[i];
      if (!h || !h.hit || h.tooClose) continue;
      const r = Number(h.distance);
      const phi = wrapAngle(Number(h.relAngle ?? h.angle));
      if (!Number.isFinite(r) || !Number.isFinite(phi)) continue;
      const norm = (phi + Math.PI) / TWO_PI;
      const b = Math.min(bins - 1, Math.max(0, Math.floor(norm * bins)));
      sum[b] += r;
      cnt[b] += 1;
    }

    const desc = new Float32Array(bins);
    for (let b = 0; b < bins; b++) {
      desc[b] = cnt[b] > 0 ? sum[b] / cnt[b] : 0;
    }
    return desc;
  }

  _correlatePolarDescriptors(descRef, descCurr) {
    const bins = descRef.length;
    let bestScore = -1;
    let bestShift = 0;

    for (let shift = 0; shift < bins; shift++) {
      let dot = 0;
      let nA = 0;
      let nB = 0;
      for (let i = 0; i < bins; i++) {
        const a = descRef[i];
        const b = descCurr[(i - shift + bins) % bins];
        if (a > 0 && b > 0) {
          dot += a * b;
          nA += a * a;
          nB += b * b;
        }
      }
      if (nA > 1e-4 && nB > 1e-4) {
        const score = dot / Math.sqrt(nA * nB);
        if (score > bestScore) {
          bestScore = score;
          bestShift = shift;
        }
      }
    }

    const yaw = wrapAngle((bestShift / bins) * TWO_PI);
    return { score: Math.max(0, bestScore), yaw };
  }

  _compressScanHits(scanHits) {
    const stride = Math.max(1, Math.floor(scanHits.length / 180));
    const out = [];
    for (let i = 0; i < scanHits.length; i += stride) {
      const h = scanHits[i];
      if (!h || h.tooClose) continue;
      out.push({
        hit: Boolean(h.hit),
        distance: Number(h.distance),
        relAngle: Number(h.relAngle ?? h.angle),
        angle: Number(h.relAngle ?? h.angle)
      });
    }
    return out;
  }

  _log(level, message) {
    if (this.onLog) this.onLog(level, message);
  }
}
