export class EKFEstimator {
  constructor() {
    this.enabled = true;
    this.showEllipse = true;
    this.state = [0, 0, 0]; // [x (px), y (px), theta (rad)]
    this.P = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 0.01]
    ];
    this.landmarks = [];
    this.maxLandmarks = 40;

    // Internal gating, numerical floor, and landmark admission state (100 px = 1 m)
    this._chi2Gate2D = 9.21; // 99% chi-square threshold for 2 DOF
    this._minEigenvalue = 1e-7;
    this._stepCount = 0;
    this._pendingCandidates = [];
    this._nextLandmarkId = 1;
  }

  init(x, y, theta = 0) {
    this.state = [Number(x) || 0, Number(y) || 0, this._wrapAngle(Number(theta) || 0)];
    this.P = [
      [0.25, 0, 0],
      [0, 0.25, 0],
      [0, 0, 1e-4]
    ];
    this.landmarks = [];
    this._pendingCandidates = [];
    this._stepCount = 0;
    this._nextLandmarkId = 1;
  }

  predict(forwardSpeed, turnSpeed, dt = 1) {
    if (!this.enabled) return this.state;

    const ds = (Number(forwardSpeed) || 0) * dt;
    const dTheta = (Number(turnSpeed) || 0) * dt;
    const [x, y, theta] = this.state;
    const thetaMid = theta + 0.5 * dTheta;
    const c = Math.cos(thetaMid);
    const s = Math.sin(thetaMid);

    // Midpoint (RK2) unicycle motion model
    this.state[0] = x + ds * c;
    this.state[1] = y + ds * s;
    this.state[2] = this._wrapAngle(theta + dTheta);

    // Motion Jacobian F = ∂f/∂[x, y, theta]
    const F = [
      [1, 0, -ds * s],
      [0, 1, ds * c],
      [0, 0, 1]
    ];

    // Step-size-invariant process noise Q in robot frame rotated to world frame
    const absDs = Math.abs(ds);
    const absDTheta = Math.abs(dTheta);
    const varLong = 0.25 * absDs + 0.015 * ds * ds + 0.15 * absDTheta;
    const varLat = 0.04 * absDs + 0.05 * absDTheta;
    const varHeading = 0.012 * absDTheta + 1.5e-5 * absDs;

    const Q = [
      [c * c * varLong + s * s * varLat, c * s * (varLong - varLat), 0],
      [c * s * (varLong - varLat), s * s * varLong + c * c * varLat, 0],
      [0, 0, varHeading]
    ];

    // P = F * P * F^T + Q
    const FP = this._mul3x3(F, this.P);
    const FPFt = this._mul3x3T(FP, F);
    const Pnext = [
      [FPFt[0][0] + Q[0][0], FPFt[0][1] + Q[0][1], FPFt[0][2] + Q[0][2]],
      [FPFt[1][0] + Q[1][0], FPFt[1][1] + Q[1][1], FPFt[1][2] + Q[1][2]],
      [FPFt[2][0] + Q[2][0], FPFt[2][1] + Q[2][1], FPFt[2][2] + Q[2][2]]
    ];

    this.P = this._regularizeCovariance(Pnext);
    return this.state;
  }

  update(scanHits, environment = null) {
    if (!this.enabled || !Array.isArray(scanHits) || scanHits.length < 6) {
      return this.state;
    }

    // 1. Extract robot-frame line segments & true geometric corners (pure polar: distance, angle)
    const { corners, segments } = this._extractGeometricFeatures(scanHits);

    // 2. Associate corners with stored landmarks via 2-DOF Mahalanobis gating (d^2 < 9.21)
    const matchedLandmarkIdx = new Set();
    const unmatchedCorners = [];
    let matchedCount = 0;

    for (let i = 0; i < corners.length; i++) {
      const feat = corners[i];
      const R = [
        [feat.sigmaR * feat.sigmaR, 0],
        [0, feat.sigmaPhi * feat.sigmaPhi]
      ];

      let bestIdx = -1;
      let bestD2 = this._chi2Gate2D;
      let bestPayload = null;

      for (let j = 0; j < this.landmarks.length; j++) {
        if (matchedLandmarkIdx.has(j)) continue;
        const lm = this.landmarks[j];
        const dx = lm.x - this.state[0];
        const dy = lm.y - this.state[1];
        const q = dx * dx + dy * dy;
        if (q < 1e-4) continue;

        const rHat = Math.sqrt(q);
        const phiHat = this._wrapAngle(Math.atan2(dy, dx) - this.state[2]);
        const v0 = feat.r - rHat;
        const v1 = this._wrapAngle(feat.phi - phiHat);

        // Measurement Jacobian H = ∂(r, phi)/∂[x, y, theta]
        const H = [
          [-dx / rHat, -dy / rHat, 0],
          [dy / q, -dx / q, -1]
        ];

        const evalRes = this._evaluateInnovation2D(H, R, v0, v1);
        if (evalRes && evalRes.d2 < bestD2) {
          bestD2 = evalRes.d2;
          bestIdx = j;
          bestPayload = { H, R, v0, v1, Sinv: evalRes.Sinv };
        }
      }

      if (bestIdx !== -1 && bestPayload) {
        matchedLandmarkIdx.add(bestIdx);
        this.landmarks[bestIdx].seenCount += 1;
        this._applyJosephUpdate2D(
          bestPayload.H,
          bestPayload.R,
          bestPayload.Sinv,
          bestPayload.v0,
          bestPayload.v1
        );
        matchedCount += 1;
      } else {
        unmatchedCorners.push(feat);
      }
    }

    // 3. Optional line-to-wall association fallback if < 2 corners matched and walls exist
    if (matchedCount < 2 && environment) {
      const envWalls = this._collectEnvironmentWalls(environment);
      if (envWalls.length > 0 && segments.length > 0) {
        this._updateFromWallFallback(segments, envWalls);
      }
    }

    // 4. Register genuinely new geometric corners into landmark map (post-update pose)
    this._registerNewLandmarks(unmatchedCorners);
    this._stepCount += 1;

    return this.state;
  }

  getCovarianceEllipse2Sigma() {
    const pxx = Math.max(this._minEigenvalue, this.P[0][0]);
    const pyy = Math.max(this._minEigenvalue, this.P[1][1]);
    const pxy = 0.5 * (this.P[0][1] + this.P[1][0]);

    const trace = pxx + pyy;
    const diff = pxx - pyy;
    const disc = Math.sqrt(diff * diff + 4 * pxy * pxy);
    const lambda1 = Math.max(this._minEigenvalue, 0.5 * (trace + disc));
    const lambda2 = Math.max(this._minEigenvalue, 0.5 * (trace - disc));
    const rx = 2 * Math.sqrt(lambda1);
    const ry = 2 * Math.sqrt(lambda2);
    const angle = 0.5 * Math.atan2(2 * pxy, diff);

    return {
      x: this.state[0],
      y: this.state[1],
      theta: this.state[2],
      rx,
      ry,
      a: rx,
      b: ry,
      semiMajor: rx,
      semiMinor: ry,
      angle,
      uncertaintyRadius: Math.sqrt(rx * ry)
    };
  }

  // =========================================================================
  // PURE ROBOT-FRAME GEOMETRIC FEATURE EXTRACTION (ZERO WORLD COORD LEAKAGE)
  // =========================================================================

  _extractGeometricFeatures(scanHits) {
    const pts = [];
    for (let i = 0; i < scanHits.length; i++) {
      const h = scanHits[i];
      if (!h || !h.hit) continue;
      const r = Number(h.distance);
      // Prefer explicit robot-relative relAngle (set by slam.html Lidar.scan), fallback to angle
      const rawAngle = Number.isFinite(h.relAngle) ? Number(h.relAngle) : Number(h.angle);
      const phi = this._wrapAngle(rawAngle);
      if (!Number.isFinite(r) || !Number.isFinite(phi) || r <= 2) continue;
      pts.push({
        r,
        phi,
        lx: r * Math.cos(phi),
        ly: r * Math.sin(phi)
      });
    }

    if (pts.length < 6) return { corners: [], segments: [] };
    pts.sort((a, b) => a.phi - b.phi);

    const nominalDPhi = (2 * Math.PI) / Math.max(scanHits.length, 36);
    const maxAngGap = Math.max(0.18, nominalDPhi * 2.6);

    const isConnected = (a, b, angGap) => {
      if (angGap > maxAngGap) return false;
      const dist = Math.hypot(b.lx - a.lx, b.ly - a.ly);
      const avgR = 0.5 * (a.r + b.r);
      const maxDist = Math.max(24, avgR * angGap * 3.4);
      return dist <= maxDist;
    };

    // 1. Cluster contiguous points & record sharp range discontinuities
    const clusters = [];
    const jumpEdges = [];
    let current = [pts[0]];

    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const angGap = curr.phi - prev.phi;

      if (isConnected(prev, curr, angGap)) {
        current.push(curr);
      } else {
        if (angGap <= maxAngGap && Math.abs(curr.r - prev.r) > 32) {
          jumpEdges.push(prev.r < curr.r ? { pt: prev, side: 'end' } : { pt: curr, side: 'start' });
        }
        clusters.push({ pts: current, closed: false });
        current = [curr];
      }
    }
    clusters.push({ pts: current, closed: false });

    // Handle 360° wrap-around across -π / +π
    if (clusters.length >= 1) {
      const firstCl = clusters[0];
      const lastCl = clusters[clusters.length - 1];
      const firstPt = firstCl.pts[0];
      const lastPt = lastCl.pts[lastCl.pts.length - 1];
      const wrapGap = (firstPt.phi + 2 * Math.PI) - lastPt.phi;

      if (isConnected(lastPt, firstPt, wrapGap)) {
        if (clusters.length === 1) {
          firstCl.closed = true;
        } else {
          lastCl.pts = lastCl.pts.concat(firstCl.pts);
          clusters.shift();
        }
      } else if (wrapGap <= maxAngGap && Math.abs(firstPt.r - lastPt.r) > 32) {
        jumpEdges.push(lastPt.r < firstPt.r ? { pt: lastPt, side: 'end' } : { pt: firstPt, side: 'start' });
      }
    }

    // 2. Split-and-Merge (IEPF) + Orthogonal Total Least Squares line fitting
    const splitThresh = 3.2; // px perpendicular deviation
    const rawSegments = [];

    for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
      const cl = clusters[cIdx];
      if (cl.pts.length < 3) continue;

      let chains;
      if (cl.closed) {
        let cx = 0;
        let cy = 0;
        for (let i = 0; i < cl.pts.length; i++) {
          cx += cl.pts[i].lx;
          cy += cl.pts[i].ly;
        }
        cx /= cl.pts.length;
        cy /= cl.pts.length;

        let idx0 = 0;
        let maxD0 = -1;
        for (let i = 0; i < cl.pts.length; i++) {
          const d = (cl.pts[i].lx - cx) ** 2 + (cl.pts[i].ly - cy) ** 2;
          if (d > maxD0) {
            maxD0 = d;
            idx0 = i;
          }
        }
        const rotated = cl.pts.slice(idx0).concat(cl.pts.slice(0, idx0));

        let idx1 = Math.floor(rotated.length / 2);
        let maxD1 = -1;
        for (let i = 2; i < rotated.length - 2; i++) {
          const d = (rotated[i].lx - rotated[0].lx) ** 2 + (rotated[i].ly - rotated[0].ly) ** 2;
          if (d > maxD1) {
            maxD1 = d;
            idx1 = i;
          }
        }
        chains = [
          rotated.slice(0, idx1 + 1),
          rotated.slice(idx1).concat([rotated[0]])
        ];
      } else {
        chains = [cl.pts];
      }

      const clusterSegs = [];
      for (let k = 0; k < chains.length; k++) {
        const subChains = this._splitPolyline(chains[k], splitThresh, 3);
        for (let s = 0; s < subChains.length; s++) {
          const seg = this._fitLineTLS(subChains[s]);
          if (seg && seg.length >= 14 && seg.rms <= 4.5) {
            seg.clusterId = cIdx;
            clusterSegs.push(seg);
          }
        }
      }

      const merged = this._mergeCollinearSegments(clusterSegs, cl.closed);
      for (let s = 0; s < merged.length; s++) {
        merged[s].closedCluster = cl.closed;
        rawSegments.push(merged[s]);
      }
    }

    // 3. Extract Type-A Corners: Exact line-line intersections of adjacent wall segments
    const corners = [];
    const byCluster = new Map();
    for (let i = 0; i < rawSegments.length; i++) {
      const seg = rawSegments[i];
      if (!byCluster.has(seg.clusterId)) byCluster.set(seg.clusterId, []);
      byCluster.get(seg.clusterId).push(seg);
    }

    byCluster.forEach((segs) => {
      if (segs.length < 2) return;
      const isClosed = segs[0].closedCluster;
      const pairCount = isClosed ? segs.length : segs.length - 1;

      for (let i = 0; i < pairCount; i++) {
        const s1 = segs[i];
        const s2 = segs[(i + 1) % segs.length];
        const inter = this._intersectSegments(s1, s2);
        if (!inter) continue;

        const r = Math.hypot(inter.x, inter.y);
        if (r < 8) continue;

        const maxCornerGap = Math.max(60, r * 0.24);
        const d1 = Math.hypot(inter.x - s1.end.x, inter.y - s1.end.y);
        const d2 = Math.hypot(inter.x - s2.start.x, inter.y - s2.start.y);
        if (d1 > maxCornerGap || d2 > maxCornerGap) continue;

        const support = Math.min(s1.count, s2.count);
        const sinFactor = Math.max(0.45, inter.sinAngle);
        const sigmaR = (2.2 / Math.sqrt(Math.max(3, support) / 3)) / sinFactor;
        const sigmaPhi = Math.max(0.012, sigmaR / Math.max(40, r));

        corners.push({
          lx: inter.x,
          ly: inter.y,
          r,
          phi: Math.atan2(inter.y, inter.x),
          type: 'intersection',
          sigmaR,
          sigmaPhi
        });
      }
    });

    // 4. Extract Type-B Corners: Sharp range-discontinuity (occlusion) edges on obstacles
    for (let i = 0; i < jumpEdges.length; i++) {
      const je = jumpEdges[i].pt;
      let duplicate = false;
      for (let c = 0; c < corners.length; c++) {
        if (Math.hypot(je.lx - corners[c].lx, je.ly - corners[c].ly) < 22) {
          duplicate = true;
          break;
        }
      }
      if (duplicate) continue;

      let supported = false;
      for (let s = 0; s < rawSegments.length; s++) {
        const seg = rawSegments[s];
        const dEnd = Math.min(
          Math.hypot(je.lx - seg.start.x, je.ly - seg.start.y),
          Math.hypot(je.lx - seg.end.x, je.ly - seg.end.y)
        );
        if (dEnd < 12) {
          supported = true;
          break;
        }
      }
      if (!supported) continue;

      corners.push({
        lx: je.lx,
        ly: je.ly,
        r: je.r,
        phi: je.phi,
        type: 'discontinuity',
        sigmaR: 4.5,
        sigmaPhi: 0.032
      });
    }

    // Deduplicate nearby corners in robot local frame (prefer intersections)
    const deduped = [];
    for (let i = 0; i < corners.length; i++) {
      const c = corners[i];
      let merged = false;
      for (let j = 0; j < deduped.length; j++) {
        if (Math.hypot(c.lx - deduped[j].lx, c.ly - deduped[j].ly) < 16) {
          if (c.sigmaR < deduped[j].sigmaR) deduped[j] = c;
          merged = true;
          break;
        }
      }
      if (!merged) deduped.push(c);
    }

    return { corners: deduped, segments: rawSegments };
  }

  _splitPolyline(chain, thresh, minPts) {
    if (chain.length < minPts) return [];
    const a = chain[0];
    const b = chain[chain.length - 1];
    const dx = b.lx - a.lx;
    const dy = b.ly - a.ly;
    const chord = Math.hypot(dx, dy);

    let maxDist = -1;
    let splitIdx = -1;

    for (let i = 1; i < chain.length - 1; i++) {
      const p = chain[i];
      const d = chord > 1e-6
        ? Math.abs(dy * (p.lx - a.lx) - dx * (p.ly - a.ly)) / chord
        : Math.hypot(p.lx - a.lx, p.ly - a.ly);
      if (d > maxDist) {
        maxDist = d;
        splitIdx = i;
      }
    }

    if (maxDist > thresh && splitIdx > 0 && splitIdx < chain.length - 1) {
      const left = this._splitPolyline(chain.slice(0, splitIdx + 1), thresh, minPts);
      const right = this._splitPolyline(chain.slice(splitIdx), thresh, minPts);
      return left.concat(right);
    }
    return [chain];
  }

  _fitLineTLS(pts) {
    const n = pts.length;
    if (n < 3) return null;

    let mx = 0;
    let my = 0;
    for (let i = 0; i < n; i++) {
      mx += pts[i].lx;
      my += pts[i].ly;
    }
    mx /= n;
    my /= n;

    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      const dx = pts[i].lx - mx;
      const dy = pts[i].ly - my;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }

    const dir = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    let tx = Math.cos(dir);
    let ty = Math.sin(dir);

    const endDx = pts[n - 1].lx - pts[0].lx;
    const endDy = pts[n - 1].ly - pts[0].ly;
    if (endDx * tx + endDy * ty < 0) {
      tx = -tx;
      ty = -ty;
    }

    let nx = -ty;
    let ny = tx;
    let rho = nx * mx + ny * my;
    if (rho < 0) {
      nx = -nx;
      ny = -ny;
      rho = -rho;
    }

    const disc = Math.sqrt((sxx - syy) ** 2 + 4 * sxy * sxy);
    const lambdaMin = Math.max(0, 0.5 * (sxx + syy - disc));
    const rms = Math.sqrt(lambdaMin / n);

    const p0 = pts[0];
    const p1 = pts[n - 1];
    const s0 = (p0.lx - mx) * tx + (p0.ly - my) * ty;
    const s1 = (p1.lx - mx) * tx + (p1.ly - my) * ty;
    const start = { x: mx + s0 * tx, y: my + s0 * ty };
    const end = { x: mx + s1 * tx, y: my + s1 * ty };

    return {
      pts,
      count: n,
      nx,
      ny,
      rho,
      alpha: Math.atan2(ny, nx),
      tx,
      ty,
      start,
      end,
      mid: { x: 0.5 * (start.x + end.x), y: 0.5 * (start.y + end.y) },
      length: Math.hypot(end.x - start.x, end.y - start.y),
      rms
    };
  }

  _mergeCollinearSegments(segs, isClosed) {
    if (segs.length <= 1) return segs;
    const list = segs.slice();

    const canMerge = (a, b) => {
      const cosAng = Math.abs(a.tx * b.tx + a.ty * b.ty);
      if (cosAng < 0.985) return false;
      const gap = Math.hypot(b.start.x - a.end.x, b.start.y - a.end.y);
      if (gap > 36) return false;
      const dLine = Math.abs(a.nx * b.mid.x + a.ny * b.mid.y - a.rho);
      return dLine < 4.5;
    };

    let i = 0;
    while (i < list.length - 1) {
      if (canMerge(list[i], list[i + 1])) {
        const combined = this._fitLineTLS(list[i].pts.concat(list[i + 1].pts));
        if (combined && combined.rms <= 4.5) {
          combined.clusterId = list[i].clusterId;
          list.splice(i, 2, combined);
          continue;
        }
      }
      i += 1;
    }

    if (isClosed && list.length > 1 && canMerge(list[list.length - 1], list[0])) {
      const combined = this._fitLineTLS(list[list.length - 1].pts.concat(list[0].pts));
      if (combined && combined.rms <= 4.5) {
        combined.clusterId = list[0].clusterId;
        list.pop();
        list[0] = combined;
      }
    }

    return list;
  }

  _intersectSegments(s1, s2) {
    const det = s1.nx * s2.ny - s1.ny * s2.nx;
    const sinAngle = Math.abs(det);
    if (sinAngle < 0.35) return null;

    const x = (s1.rho * s2.ny - s2.rho * s1.ny) / det;
    const y = (s1.nx * s2.rho - s2.nx * s1.rho) / det;
    return { x, y, sinAngle };
  }

  // =========================================================================
  // LANDMARK REGISTRATION & OPTIONAL WALL FALLBACK
  // =========================================================================

  _registerNewLandmarks(unmatchedCorners) {
    if (unmatchedCorners.length === 0 || this.landmarks.length >= this.maxLandmarks) return;

    const [x, y, theta] = this.state;
    const c = Math.cos(theta);
    const s = Math.sin(theta);

    const nextPending = [];

    for (let i = 0; i < unmatchedCorners.length; i++) {
      const f = unmatchedCorners[i];
      const wx = x + f.lx * c - f.ly * s;
      const wy = y + f.lx * s + f.ly * c;

      let tooClose = false;
      for (let j = 0; j < this.landmarks.length; j++) {
        if (Math.hypot(wx - this.landmarks[j].x, wy - this.landmarks[j].y) < 35) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      if (this._stepCount === 0 && f.type === 'intersection') {
        if (this.landmarks.length < this.maxLandmarks) {
          this.landmarks.push({
            id: this._nextLandmarkId++,
            x: wx,
            y: wy,
            type: f.type,
            seenCount: 1
          });
        }
        continue;
      }

      let foundCand = null;
      for (let k = 0; k < this._pendingCandidates.length; k++) {
        const cand = this._pendingCandidates[k];
        if (Math.hypot(wx - cand.x, wy - cand.y) < 18) {
          foundCand = cand;
          break;
        }
      }

      if (foundCand) {
        const count = foundCand.count + 1;
        const ax = (foundCand.x * foundCand.count + wx) / count;
        const ay = (foundCand.y * foundCand.count + wy) / count;
        if (count >= 2 && this.landmarks.length < this.maxLandmarks) {
          this.landmarks.push({
            id: this._nextLandmarkId++,
            x: ax,
            y: ay,
            type: f.type,
            seenCount: count
          });
        } else {
          nextPending.push({ x: ax, y: ay, count });
        }
      } else {
        nextPending.push({ x: wx, y: wy, count: 1 });
      }
    }

    this._pendingCandidates = nextPending.slice(0, 24);
  }

  _collectEnvironmentWalls(env) {
    const raw = Array.isArray(env)
      ? env
      : (typeof env.getWalls === 'function'
        ? env.getWalls()
        : (Array.isArray(env.walls) ? env.walls : (Array.isArray(env.segments) ? env.segments : [])));
    const walls = [];
    for (let i = 0; i < raw.length; i++) {
      const w = raw[i];
      if (!w) continue;
      if (Number.isFinite(w.x1) && Number.isFinite(w.y1) && Number.isFinite(w.x2) && Number.isFinite(w.y2)) {
        walls.push({ x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 });
      } else if (w.start && w.end && Number.isFinite(w.start.x) && Number.isFinite(w.end.x)) {
        walls.push({ x1: w.start.x, y1: w.start.y, x2: w.end.x, y2: w.end.y });
      } else if (w.a && w.b && Number.isFinite(w.a.x) && Number.isFinite(w.b.x)) {
        walls.push({ x1: w.a.x, y1: w.a.y, x2: w.b.x, y2: w.b.y });
      }
    }
    return walls;
  }

  _updateFromWallFallback(segments, walls) {
    const R = [
      [3.0 * 3.0, 0],
      [0, 0.025 * 0.025]
    ];

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.length < 35 || seg.count < 4) continue;

      const [x, y, theta] = this.state;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const midWx = x + seg.mid.x * c - seg.mid.y * s;
      const midWy = y + seg.mid.x * s + seg.mid.y * c;

      let bestD2 = this._chi2Gate2D;
      let bestPayload = null;

      for (let j = 0; j < walls.length; j++) {
        const w = walls[j];
        const wdx = w.x2 - w.x1;
        const wdy = w.y2 - w.y1;
        const wLen = Math.hypot(wdx, wdy);
        if (wLen < 1e-4) continue;

        const proj = ((midWx - w.x1) * wdx + (midWy - w.y1) * wdy) / (wLen * wLen);
        if (proj < -0.1 || proj > 1.1) continue;

        let nx = -wdy / wLen;
        let ny = wdx / wLen;
        let rhoHat = (w.x1 - x) * nx + (w.y1 - y) * ny;
        if (rhoHat < 0) {
          nx = -nx;
          ny = -ny;
          rhoHat = -rhoHat;
        }
        const alphaHat = this._wrapAngle(Math.atan2(ny, nx) - theta);

        const v0 = seg.rho - rhoHat;
        const v1 = this._wrapAngle(seg.alpha - alphaHat);

        const H = [
          [-nx, -ny, 0],
          [0, 0, -1]
        ];

        const evalRes = this._evaluateInnovation2D(H, R, v0, v1);
        if (evalRes && evalRes.d2 < bestD2) {
          bestD2 = evalRes.d2;
          bestPayload = { H, R, v0, v1, Sinv: evalRes.Sinv };
        }
      }

      if (bestPayload) {
        this._applyJosephUpdate2D(
          bestPayload.H,
          bestPayload.R,
          bestPayload.Sinv,
          bestPayload.v0,
          bestPayload.v1
        );
      }
    }
  }

  // =========================================================================
  // EKF LINEAR ALGEBRA & JOSEPH-FORM COVARIANCE UPDATE
  // =========================================================================

  _evaluateInnovation2D(H, R, v0, v1) {
    const P = this.P;
    const hp00 = H[0][0] * P[0][0] + H[0][1] * P[1][0] + H[0][2] * P[2][0];
    const hp01 = H[0][0] * P[0][1] + H[0][1] * P[1][1] + H[0][2] * P[2][1];
    const hp02 = H[0][0] * P[0][2] + H[0][1] * P[1][2] + H[0][2] * P[2][2];

    const hp10 = H[1][0] * P[0][0] + H[1][1] * P[1][0] + H[1][2] * P[2][0];
    const hp11 = H[1][0] * P[0][1] + H[1][1] * P[1][1] + H[1][2] * P[2][1];
    const hp12 = H[1][0] * P[0][2] + H[1][1] * P[1][2] + H[1][2] * P[2][2];

    const s00 = hp00 * H[0][0] + hp01 * H[0][1] + hp02 * H[0][2] + R[0][0];
    const s01 = hp00 * H[1][0] + hp01 * H[1][1] + hp02 * H[1][2] + R[0][1];
    const s10 = hp10 * H[0][0] + hp11 * H[0][1] + hp12 * H[0][2] + R[1][0];
    const s11 = hp10 * H[1][0] + hp11 * H[1][1] + hp12 * H[1][2] + R[1][1];

    const det = s00 * s11 - s01 * s10;
    if (!Number.isFinite(det) || det <= 1e-12) return null;

    const invDet = 1 / det;
    const Sinv = [
      [s11 * invDet, -s01 * invDet],
      [-s10 * invDet, s00 * invDet]
    ];

    const d2 =
      v0 * (Sinv[0][0] * v0 + Sinv[0][1] * v1) +
      v1 * (Sinv[1][0] * v0 + Sinv[1][1] * v1);

    if (!Number.isFinite(d2) || d2 < 0) return null;
    return { d2, Sinv };
  }

  _applyJosephUpdate2D(H, R, Sinv, v0, v1) {
    const P = this.P;

    const PHt = [
      [
        P[0][0] * H[0][0] + P[0][1] * H[0][1] + P[0][2] * H[0][2],
        P[0][0] * H[1][0] + P[0][1] * H[1][1] + P[0][2] * H[1][2]
      ],
      [
        P[1][0] * H[0][0] + P[1][1] * H[0][1] + P[1][2] * H[0][2],
        P[1][0] * H[1][0] + P[1][1] * H[1][1] + P[1][2] * H[1][2]
      ],
      [
        P[2][0] * H[0][0] + P[2][1] * H[0][1] + P[2][2] * H[0][2],
        P[2][0] * H[1][0] + P[2][1] * H[1][1] + P[2][2] * H[1][2]
      ]
    ];

    // Kalman gain K = P * H^T * S^-1
    const K = [
      [
        PHt[0][0] * Sinv[0][0] + PHt[0][1] * Sinv[1][0],
        PHt[0][0] * Sinv[0][1] + PHt[0][1] * Sinv[1][1]
      ],
      [
        PHt[1][0] * Sinv[0][0] + PHt[1][1] * Sinv[1][0],
        PHt[1][0] * Sinv[0][1] + PHt[1][1] * Sinv[1][1]
      ],
      [
        PHt[2][0] * Sinv[0][0] + PHt[2][1] * Sinv[1][0],
        PHt[2][0] * Sinv[0][1] + PHt[2][1] * Sinv[1][1]
      ]
    ];

    // State update: x = x + K * v
    this.state[0] += K[0][0] * v0 + K[0][1] * v1;
    this.state[1] += K[1][0] * v0 + K[1][1] * v1;
    this.state[2] = this._wrapAngle(this.state[2] + K[2][0] * v0 + K[2][1] * v1);

    // Joseph-form covariance update: P = (I - K*H) * P * (I - K*H)^T + K * R * K^T
    const IKH = [
      [1 - (K[0][0] * H[0][0] + K[0][1] * H[1][0]), -(K[0][0] * H[0][1] + K[0][1] * H[1][1]), -(K[0][0] * H[0][2] + K[0][1] * H[1][2])],
      [-(K[1][0] * H[0][0] + K[1][1] * H[1][0]), 1 - (K[1][0] * H[0][1] + K[1][1] * H[1][1]), -(K[1][0] * H[0][2] + K[1][1] * H[1][2])],
      [-(K[2][0] * H[0][0] + K[2][1] * H[1][0]), -(K[2][0] * H[0][1] + K[2][1] * H[1][1]), 1 - (K[2][0] * H[0][2] + K[2][1] * H[1][2])]
    ];

    const A = this._mul3x3(IKH, P);
    const APAt = this._mul3x3T(A, IKH);

    const KR = [
      [K[0][0] * R[0][0] + K[0][1] * R[1][0], K[0][0] * R[0][1] + K[0][1] * R[1][1]],
      [K[1][0] * R[0][0] + K[1][1] * R[1][0], K[1][0] * R[0][1] + K[1][1] * R[1][1]],
      [K[2][0] * R[0][0] + K[2][1] * R[1][0], K[2][0] * R[0][1] + K[2][1] * R[1][1]]
    ];

    const Pnext = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0]
    ];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const krkt = KR[i][0] * K[j][0] + KR[i][1] * K[j][1];
        Pnext[i][j] = APAt[i][j] + krkt;
      }
    }

    this.P = this._regularizeCovariance(Pnext);
  }

  _regularizeCovariance(M) {
    // 1. Enforce exact symmetry
    const D = [
      [M[0][0], 0.5 * (M[0][1] + M[1][0]), 0.5 * (M[0][2] + M[2][0])],
      [0.5 * (M[0][1] + M[1][0]), M[1][1], 0.5 * (M[1][2] + M[2][1])],
      [0.5 * (M[0][2] + M[2][0]), 0.5 * (M[1][2] + M[2][1]), M[2][2]]
    ];

    // 2. Jacobi symmetric 3x3 eigendecomposition + positive eigenvalue clamp
    const V = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1]
    ];

    for (let iter = 0; iter < 12; iter++) {
      let p = 0;
      let q = 1;
      let maxOff = Math.abs(D[0][1]);
      if (Math.abs(D[0][2]) > maxOff) { maxOff = Math.abs(D[0][2]); p = 0; q = 2; }
      if (Math.abs(D[1][2]) > maxOff) { maxOff = Math.abs(D[1][2]); p = 1; q = 2; }
      if (maxOff < 1e-12) break;

      const dpp = D[p][p];
      const dqq = D[q][q];
      const dpq = D[p][q];
      const tau = (dqq - dpp) / (2 * dpq);
      const t = (tau >= 0 ? 1 : -1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau));
      const c = 1 / Math.sqrt(1 + t * t);
      const s = t * c;

      D[p][p] = dpp - t * dpq;
      D[q][q] = dqq + t * dpq;
      D[p][q] = 0;
      D[q][p] = 0;

      const r = 3 - p - q;
      const dpr = D[p][r];
      const dqr = D[q][r];
      D[p][r] = D[r][p] = c * dpr - s * dqr;
      D[q][r] = D[r][q] = s * dpr + c * dqr;

      for (let i = 0; i < 3; i++) {
        const vip = V[i][p];
        const viq = V[i][q];
        V[i][p] = c * vip - s * viq;
        V[i][q] = s * vip + c * viq;
      }
    }

    const e0 = Math.max(this._minEigenvalue, D[0][0]);
    const e1 = Math.max(this._minEigenvalue, D[1][1]);
    const e2 = Math.max(this._minEigenvalue, D[2][2]);

    const out = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0]
    ];
    for (let i = 0; i < 3; i++) {
      for (let j = i; j < 3; j++) {
        const val =
          e0 * V[i][0] * V[j][0] +
          e1 * V[i][1] * V[j][1] +
          e2 * V[i][2] * V[j][2];
        out[i][j] = val;
        out[j][i] = val;
      }
    }
    return out;
  }

  _mul3x3(A, B) {
    const out = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0]
    ];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        out[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
      }
    }
    return out;
  }

  _mul3x3T(A, B) {
    const out = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0]
    ];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        out[i][j] = A[i][0] * B[j][0] + A[i][1] * B[j][1] + A[i][2] * B[j][2];
      }
    }
    return out;
  }

  _wrapAngle(a) {
    let r = a;
    while (r > Math.PI) r -= 2 * Math.PI;
    while (r < -Math.PI) r += 2 * Math.PI;
    return r;
  }
}
