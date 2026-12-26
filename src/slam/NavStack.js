// src/slam/NavStack.js
// Real autonomous navigation stack running strictly on estimatedPose, OccupancyMapper costmap,
// and robot-frame polar scanHits (zero ground-truth pose or environment wall leakage).
// Includes: A* / Dijkstra / Theta*, DWA / Pure Pursuit, Yamauchi Frontier Exploration,
// click-and-drag (x, y, theta) goal alignment, and 4-stage Nav2 recovery behaviors.

import {
  COST_FREE,
  COST_INSCRIBED,
  COST_LETHAL,
  COST_UNKNOWN
} from './OccupancyMapper.js';

const TWO_PI = Math.PI * 2;
const SQRT2 = Math.SQRT2;

export const NAV_STATE = {
  IDLE: 'IDLE',
  PLANNING: 'PLANNING',
  NAVIGATING: 'NAVIGATING',
  RECOVERING: 'RECOVERING',
  GOAL_REACHED: 'GOAL_REACHED',
  EXPLORING: 'EXPLORING',
  EXPLORATION_COMPLETE: 'EXPLORATION_COMPLETE'
};

export const RECOVERY_STAGE = {
  NONE: 0,
  CLEAR_COSTMAP: 1,
  SPIN_360: 2,
  BACKUP: 3,
  REPLAN: 4
};

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= TWO_PI;
  while (r < -Math.PI) r += TWO_PI;
  return r;
}

class MinHeap {
  constructor() {
    this._keys = [];
    this._vals = [];
  }

  get size() {
    return this._keys.length;
  }

  push(key, val) {
    const keys = this._keys;
    const vals = this._vals;
    let i = keys.length;
    keys.push(key);
    vals.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      keys[i] = keys[p];
      vals[i] = vals[p];
      i = p;
    }
    keys[i] = key;
    vals[i] = val;
  }

  pop() {
    const keys = this._keys;
    const vals = this._vals;
    const n = keys.length;
    if (n === 0) return -1;
    const topVal = vals[0];
    const lastKey = keys.pop();
    const lastVal = vals.pop();
    const m = n - 1;
    if (m > 0) {
      let i = 0;
      while (true) {
        const l = (i << 1) + 1;
        if (l >= m) break;
        const r = l + 1;
        let smallest = l;
        if (r < m && keys[r] < keys[l]) smallest = r;
        if (lastKey <= keys[smallest]) break;
        keys[i] = keys[smallest];
        vals[i] = vals[smallest];
        i = smallest;
      }
      keys[i] = lastKey;
      vals[i] = lastVal;
    }
    return topVal;
  }
}

const DIRS_8 = [
  { dx: 1, dy: 0, dist: 1, diag: false },
  { dx: -1, dy: 0, dist: 1, diag: false },
  { dx: 0, dy: 1, dist: 1, diag: false },
  { dx: 0, dy: -1, dist: 1, diag: false },
  { dx: 1, dy: 1, dist: SQRT2, diag: true },
  { dx: 1, dy: -1, dist: SQRT2, diag: true },
  { dx: -1, dy: 1, dist: SQRT2, diag: true },
  { dx: -1, dy: -1, dist: SQRT2, diag: true }
];

export class NavStack {
  constructor(opts = {}) {
    this.globalPlanner = opts.globalPlanner ?? 'astar';
    this.localController = opts.localController ?? 'dwa';

    this.costWeight = Number(opts.costWeight ?? 6.5);
    this.unknownPenalty = Number(opts.unknownPenalty ?? 2.2);
    this.losInflationCap = Number(opts.losInflationCap ?? 55);
    this.replanIntervalSec = Number(opts.replanIntervalSec ?? 0.65);

    this.goalPosTolerancePx = Number(opts.goalPosTolerancePx ?? 14);
    this.goalYawToleranceRad = Number(opts.goalYawToleranceRad ?? 0.10);

    this.dwaSimTimeSec = Number(opts.dwaSimTimeSec ?? 1.0);
    this.dwaSimSteps = Math.max(4, Math.round(Number(opts.dwaSimSteps ?? 10)));
    this.dwaWindowDt = Number(opts.dwaWindowDt ?? 0.32);
    this.dwaLinearSamples = Math.max(3, Math.round(Number(opts.dwaLinearSamples ?? 7)));
    this.dwaAngularSamples = Math.max(5, Math.round(Number(opts.dwaAngularSamples ?? 11)));
    this.dwaLookaheadPx = Number(opts.dwaLookaheadPx ?? 65);
    this.dwaSafetyMarginPx = Number(opts.dwaSafetyMarginPx ?? 4);
    this.rotationShimRad = Number(opts.rotationShimRad ?? 1.22);

    this.ppMinLookaheadPx = Number(opts.ppMinLookaheadPx ?? 34);
    this.ppMaxLookaheadPx = Number(opts.ppMaxLookaheadPx ?? 82);
    this.ppLookaheadGain = Number(opts.ppLookaheadGain ?? 0.48);

    this.minFrontierCells = Math.max(2, Math.round(Number(opts.minFrontierCells ?? 3)));
    this.frontierBlacklistRadiusPx = Number(opts.frontierBlacklistRadiusPx ?? 38);
    this.frontierReevalSec = Number(opts.frontierReevalSec ?? 1.4);

    this.progressTimeoutSec = Number(opts.progressTimeoutSec ?? 2.0);
    this.progressMinDistPx = Number(opts.progressMinDistPx ?? 9);
    this.progressMinYawRad = Number(opts.progressMinYawRad ?? 0.22);
    this.blockedTriggerSec = Number(opts.blockedTriggerSec ?? 0.45);
    this.maxRecoveryCycles = Math.max(1, Math.round(Number(opts.maxRecoveryCycles ?? 2)));
    this.clearLocalRadiusPx = Number(opts.clearLocalRadiusPx ?? 120);
    this.backupSpeedPx = Number(opts.backupSpeedPx ?? 36);
    this.backupDurationSec = Number(opts.backupDurationSec ?? 0.85);
    this.spinSpeedRad = Number(opts.spinSpeedRad ?? 1.35);

    this.onLog = typeof opts.onLog === 'function' ? opts.onLog : null;

    this.reset();
  }

  reset() {
    this.state = NAV_STATE.IDLE;
    this.exploring = false;
    this.goal = null;
    this.globalPath = [];
    this.lastRollouts = [];
    this.frontiers = [];
    this.frontierBlacklist = [];
    this.activeFrontier = null;

    this.replanCount = 0;
    this.recoveryCount = 0;
    this.recoveryLog = [];

    this._lastReplanTime = -Infinity;
    this._lastFrontierTime = -Infinity;
    this._blockedAccumSec = 0;
    this._progressAnchor = null;
    this._oscFlipCount = 0;
    this._lastCmdWSign = 0;
    this._lastPathIdx = 0;

    this._recoveryStage = RECOVERY_STAGE.NONE;
    this._recoveryCycles = 0;
    this._recoveryTimer = 0;
    this._recoverySpinAccum = 0;
    this._recoveryLastTheta = 0;
    this._recoveryActive = false;
  }

  setGlobalPlanner(type) {
    if (type === 'astar' || type === 'dijkstra' || type === 'thetastar') {
      this.globalPlanner = type;
      this._lastReplanTime = -Infinity;
    }
  }

  setLocalController(type) {
    if (type === 'dwa' || type === 'pure_pursuit') {
      this.localController = type;
    }
  }

  setGoal(x, y, theta = null) {
    this.exploring = false;
    this.activeFrontier = null;
    this.goal = {
      x: Number(x) || 0,
      y: Number(y) || 0,
      theta: Number.isFinite(theta) ? wrapAngle(Number(theta)) : null
    };
    this.globalPath = [];
    this.lastRollouts = [];
    this.state = NAV_STATE.PLANNING;
    this._lastReplanTime = -Infinity;
    this._resetRecoveryWatchdog();
    this._log('info', `Goal set (${(this.goal.x / 100).toFixed(2)}m, ${(this.goal.y / 100).toFixed(2)}m${this.goal.theta !== null ? `, ${(this.goal.theta * 180 / Math.PI).toFixed(0)}°` : ''})`);
  }

  cancelGoal() {
    this.exploring = false;
    this.goal = null;
    this.globalPath = [];
    this.lastRollouts = [];
    this.activeFrontier = null;
    this.state = NAV_STATE.IDLE;
    this._resetRecoveryWatchdog();
  }

  startExploration() {
    this.exploring = true;
    this.goal = null;
    this.globalPath = [];
    this.lastRollouts = [];
    this.frontierBlacklist = [];
    this.activeFrontier = null;
    this.state = NAV_STATE.EXPLORING;
    this._lastReplanTime = -Infinity;
    this._lastFrontierTime = -Infinity;
    this._resetRecoveryWatchdog();
    this._log('info', 'Autonomous frontier exploration started');
  }

  stopExploration() {
    this.exploring = false;
    this.activeFrontier = null;
    if (this.state === NAV_STATE.EXPLORING || this.state === NAV_STATE.EXPLORATION_COMPLETE) {
      this.goal = null;
      this.globalPath = [];
      this.lastRollouts = [];
      this.state = NAV_STATE.IDLE;
    }
  }

  update({
    estimatedPose,
    currentVel = { vx: 0, vy: 0, w: 0 },
    mapper,
    scanHits = null,
    limits = {},
    simTime = 0,
    dt = 1 / 60
  }) {
    const zeroCmd = { v: 0, vy: 0, w: 0 };
    if (!estimatedPose || !mapper) return zeroCmd;

    if (
      this.state === NAV_STATE.IDLE ||
      this.state === NAV_STATE.GOAL_REACHED ||
      this.state === NAV_STATE.EXPLORATION_COMPLETE
    ) {
      this.lastRollouts = [];
      return zeroCmd;
    }

    const lim = this._resolveLimits(limits, mapper);
    const localScanPts = this._extractLocalScanPoints(scanHits);

    if (this._recoveryActive) {
      return this._stepRecovery(estimatedPose, mapper, localScanPts, lim, simTime, dt);
    }

    if (this.exploring) {
      const needFrontier =
        !this.goal ||
        this.globalPath.length === 0 ||
        simTime - this._lastFrontierTime >= this.frontierReevalSec ||
        this._isActiveFrontierExplored(mapper);

      if (needFrontier) {
        const picked = this.selectNextFrontier(estimatedPose, mapper);
        this._lastFrontierTime = simTime;
        if (picked) {
          this.activeFrontier = picked.frontier;
          this.goal = { x: picked.frontier.x, y: picked.frontier.y, theta: null };
          this.globalPath = picked.path;
          this._lastPathIdx = 0;
          this._lastReplanTime = simTime;
          this.replanCount += 1;
          this.state = NAV_STATE.EXPLORING;
        } else {
          this.goal = null;
          this.globalPath = [];
          this.lastRollouts = [];
          this.activeFrontier = null;
          this.exploring = false;
          this.state = NAV_STATE.EXPLORATION_COMPLETE;
          this._log('success', 'Exploration complete: no reachable frontiers remain');
          return zeroCmd;
        }
      }
    }

    if (!this.goal) {
      this.state = NAV_STATE.IDLE;
      return zeroCmd;
    }

    const distToGoal = Math.hypot(this.goal.x - estimatedPose.x, this.goal.y - estimatedPose.y);
    if (distToGoal <= this.goalPosTolerancePx) {
      if (this.exploring) {
        this.goal = null;
        this.globalPath = [];
        this.activeFrontier = null;
        this._resetRecoveryWatchdog();
        return zeroCmd;
      }

      if (this.goal.theta !== null && lim.driveModel !== 'ackermann') {
        const yawErr = wrapAngle(this.goal.theta - estimatedPose.theta);
        if (Math.abs(yawErr) > this.goalYawToleranceRad) {
          this.state = NAV_STATE.NAVIGATING;
          this.lastRollouts = [];
          const w = clamp(yawErr * 2.4, -lim.maxAngularSpeed * 0.75, lim.maxAngularSpeed * 0.75);
          return { v: 0, vy: 0, w };
        }
      }

      this.state = NAV_STATE.GOAL_REACHED;
      this.globalPath = [];
      this.lastRollouts = [];
      this._resetRecoveryWatchdog();
      this._log('success', 'Goal pose reached');
      return zeroCmd;
    }

    const pathInvalid = this.globalPath.length < 2 || this._isPathBlocked(this.globalPath, mapper, this._lastPathIdx);
    if (pathInvalid || simTime - this._lastReplanTime >= this.replanIntervalSec) {
      this.state = this.exploring ? NAV_STATE.EXPLORING : NAV_STATE.PLANNING;
      const allowUnknown = !this.exploring;
      const newPath = this.planGlobalPath(estimatedPose, this.goal, mapper, { allowUnknown });
      this._lastReplanTime = simTime;
      this.replanCount += 1;

      if (newPath && newPath.length >= 2) {
        this.globalPath = newPath;
        this._lastPathIdx = 0;
        this.state = this.exploring ? NAV_STATE.EXPLORING : NAV_STATE.NAVIGATING;
      } else {
        this.globalPath = [];
        this.lastRollouts = [];
        return this._triggerRecovery('Global planner blocked', estimatedPose, mapper, localScanPts, lim, simTime, dt);
      }
    } else {
      this.state = this.exploring ? NAV_STATE.EXPLORING : NAV_STATE.NAVIGATING;
    }

    const ctrl = this.localController === 'pure_pursuit'
      ? this._computePurePursuit(estimatedPose, currentVel, this.globalPath, this.goal, mapper, localScanPts, lim)
      : this._computeDWA(estimatedPose, currentVel, this.globalPath, this.goal, mapper, localScanPts, lim);

    this.lastRollouts = ctrl.rollouts;

    const stuckReason = this._checkWatchdog(estimatedPose, ctrl.cmd, ctrl.blocked, simTime, dt);
    if (stuckReason) {
      return this._triggerRecovery(stuckReason, estimatedPose, mapper, localScanPts, lim, simTime, dt);
    }

    return ctrl.cmd;
  }

  planGlobalPath(startWorld, goalWorld, mapper, opts = {}) {
    const algo = opts.algorithm ?? this.globalPlanner;
    const allowUnknown = opts.allowUnknown !== false;
    const cols = mapper.cols;
    const rows = mapper.rows;
    const size = mapper.size;

    const sCell = mapper.worldToGrid(startWorld.x, startWorld.y);
    const gCell = mapper.worldToGrid(goalWorld.x, goalWorld.y);
    if (!mapper.inBounds(sCell.gx, sCell.gy) || !mapper.inBounds(gCell.gx, gCell.gy)) {
      return null;
    }

    const startIdx = sCell.gy * cols + sCell.gx;
    const goalIdx = gCell.gy * cols + gCell.gx;

    let targetGx = gCell.gx;
    let targetGy = gCell.gy;
    if (this._isBlockedCell(mapper.costmap[goalIdx], allowUnknown)) {
      const snapped = this._findNearestSafeCell(mapper, gCell.gx, gCell.gy, 5, allowUnknown);
      if (!snapped) return null;
      targetGx = snapped.gx;
      targetGy = snapped.gy;
    }
    const resolvedGoalIdx = targetGy * cols + targetGx;

    if (startIdx === resolvedGoalIdx) {
      return [
        { x: startWorld.x, y: startWorld.y },
        { x: goalWorld.x, y: goalWorld.y }
      ];
    }

    const startCost = mapper.costmap[startIdx];
    const allowEscape = startCost >= COST_INSCRIBED;

    const gScore = new Float32Array(size);
    gScore.fill(Infinity);
    const parent = new Int32Array(size);
    parent.fill(-1);
    const closed = new Uint8Array(size);

    const open = new MinHeap();
    gScore[startIdx] = 0;
    open.push(this._heuristic(sCell.gx, sCell.gy, targetGx, targetGy, algo), startIdx);

    const costmap = mapper.costmap;
    const useTheta = algo === 'thetastar';
    let found = false;

    while (open.size > 0) {
      const currIdx = open.pop();
      if (closed[currIdx]) continue;
      closed[currIdx] = 1;

      if (currIdx === resolvedGoalIdx) {
        found = true;
        break;
      }

      const cx = currIdx % cols;
      const cy = (currIdx - cx) / cols;
      const currG = gScore[currIdx];
      const currCellCost = costmap[currIdx];
      const pIdx = parent[currIdx];

      for (let d = 0; d < 8; d++) {
        const dir = DIRS_8[d];
        const nx = cx + dir.dx;
        const ny = cy + dir.dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;

        const nIdx = ny * cols + nx;
        if (closed[nIdx]) continue;

        const nCost = costmap[nIdx];
        const nBlocked = this._isBlockedCell(nCost, allowUnknown);
        if (nBlocked) {
          if (!(allowEscape && currCellCost >= COST_INSCRIBED && nCost < currCellCost && nCost !== COST_LETHAL)) {
            continue;
          }
        }

        if (dir.diag) {
          const c1 = costmap[cy * cols + nx];
          const c2 = costmap[ny * cols + cx];
          if (this._isBlockedCell(c1, allowUnknown) || this._isBlockedCell(c2, allowUnknown)) {
            continue;
          }
        }

        let newG;
        let chosenParent = currIdx;

        if (useTheta && pIdx !== -1 && !nBlocked) {
          const px = pIdx % cols;
          const py = (pIdx - px) / cols;
          const maxAllowedCost = Math.max(this.losInflationCap, costmap[pIdx], nCost);
          const losCost = this._lineOfSightCost(mapper, px, py, nx, ny, allowUnknown, maxAllowedCost);
          if (losCost !== null) {
            newG = gScore[pIdx] + losCost;
            chosenParent = pIdx;
          } else {
            newG = currG + dir.dist * this._cellTraversalMultiplier(nCost);
          }
        } else {
          newG = currG + dir.dist * this._cellTraversalMultiplier(nCost);
        }

        if (newG < gScore[nIdx] - 1e-6) {
          gScore[nIdx] = newG;
          parent[nIdx] = chosenParent;
          const h = this._heuristic(nx, ny, targetGx, targetGy, algo);
          open.push(newG + h, nIdx);
        }
      }
    }

    if (!found) return null;

    const gridPts = [];
    let cur = resolvedGoalIdx;
    let guard = 0;
    while (cur !== -1 && guard++ < size) {
      const gx = cur % cols;
      const gy = (cur - gx) / cols;
      gridPts.push({ gx, gy });
      if (cur === startIdx) break;
      cur = parent[cur];
    }
    gridPts.reverse();

    const worldPath = gridPts.map((pt) => mapper.gridToWorld(pt.gx, pt.gy));
    worldPath[0] = { x: startWorld.x, y: startWorld.y };
    if (resolvedGoalIdx === goalIdx) {
      worldPath[worldPath.length - 1] = { x: goalWorld.x, y: goalWorld.y };
    }

    return useTheta ? worldPath : this._thinCollinear(worldPath);
  }

  _heuristic(x0, y0, x1, y1, algo) {
    if (algo === 'dijkstra') return 0;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    if (algo === 'thetastar') {
      return Math.hypot(dx, dy);
    }
    return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
  }

  _isBlockedCell(cost, allowUnknown) {
    if (cost === COST_LETHAL || cost === COST_INSCRIBED) return true;
    if (cost === COST_UNKNOWN) return !allowUnknown;
    return false;
  }

  _cellTraversalMultiplier(cost) {
    if (cost === COST_FREE) return 1.0;
    if (cost === COST_UNKNOWN) return this.unknownPenalty;
    if (cost >= COST_INSCRIBED) return 12.0;
    return 1.0 + this.costWeight * (cost / (COST_INSCRIBED - 1));
  }

  _lineOfSightCost(mapper, x0, y0, x1, y1, allowUnknown, maxAllowedCost) {
    const cols = mapper.cols;
    const costmap = mapper.costmap;
    let x = x0;
    let y = y0;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    let costSum = 0;
    let steps = 0;

    const checkCell = (cx, cy) => {
      const c = costmap[cy * cols + cx];
      if (this._isBlockedCell(c, allowUnknown)) return null;
      if (c !== COST_UNKNOWN && c > maxAllowedCost) return null;
      return c;
    };

    while (true) {
      const c = checkCell(x, y);
      if (c === null) return null;
      costSum += this._cellTraversalMultiplier(c);
      steps += 1;

      if (x === x1 && y === y1) break;
      const e2 = err << 1;
      const moveX = e2 > -dy;
      const moveY = e2 < dx;

      if (moveX && moveY) {
        if (checkCell(x + sx, y) === null || checkCell(x, y + sy) === null) {
          return null;
        }
        err -= dy;
        err += dx;
        x += sx;
        y += sy;
      } else if (moveX) {
        err -= dy;
        x += sx;
      } else if (moveY) {
        err += dx;
        y += sy;
      }
    }

    const avgMult = steps > 0 ? costSum / steps : 1.0;
    return Math.hypot(x1 - x0, y1 - y0) * avgMult;
  }

  _thinCollinear(path) {
    if (path.length <= 2) return path;
    const out = [path[0]];
    for (let i = 1; i < path.length - 1; i++) {
      const prev = out[out.length - 1];
      const curr = path[i];
      const next = path[i + 1];
      const v1x = curr.x - prev.x;
      const v1y = curr.y - prev.y;
      const v2x = next.x - curr.x;
      const v2y = next.y - curr.y;
      const cross = Math.abs(v1x * v2y - v1y * v2x);
      const segLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      if (cross > 1e-3 || segLen >= 25) {
        out.push(curr);
      }
    }
    out.push(path[path.length - 1]);
    return out;
  }

  _findNearestSafeCell(mapper, gx, gy, maxRadiusCells, allowUnknown) {
    let best = null;
    let bestDistSq = Infinity;
    for (let r = 1; r <= maxRadiusCells; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = gx + dx;
          const ny = gy + dy;
          if (!mapper.inBounds(nx, ny)) continue;
          const cost = mapper.getCost(nx, ny);
          if (!this._isBlockedCell(cost, allowUnknown)) {
            const dSq = dx * dx + dy * dy;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              best = { gx: nx, gy: ny };
            }
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  _isPathBlocked(path, mapper, fromIdx = 0) {
    const start = Math.max(0, Math.min(fromIdx, path.length - 1));
    const stepPx = Math.max(2, mapper.resolution * 0.75);
    for (let i = start; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.ceil(len / stepPx));
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        const cost = mapper.getCostAtWorld(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
        if (cost === COST_LETHAL || cost === COST_INSCRIBED) {
          return true;
        }
      }
    }
    return false;
  }

  _computeDWA(pose, currentVel, path, goal, mapper, localScanPts, lim) {
    const targetInfo = this._samplePathLookahead(pose, path, this.dwaLookaheadPx);
    this._lastPathIdx = targetInfo.closestIdx;
    const target = targetInfo.point;

    const distToGoal = Math.hypot(goal.x - pose.x, goal.y - pose.y);
    const distNowToTarget = Math.hypot(target.x - pose.x, target.y - pose.y);
    const headingToTarget = wrapAngle(Math.atan2(target.y - pose.y, target.x - pose.x) - pose.theta);

    const goalSpeedCap = distToGoal < 55
      ? clamp(distToGoal * 2.1, 20, lim.maxLinearSpeed)
      : lim.maxLinearSpeed;

    const needPivot = lim.driveModel !== 'ackermann' && Math.abs(headingToTarget) > this.rotationShimRad;

    const wDt = this.dwaWindowDt;
    const curV = Number(currentVel.vx) || 0;
    const curW = Number(currentVel.w) || 0;

    let vMin = Math.max(0, curV - lim.maxLinearDecel * wDt);
    let vMax = Math.min(goalSpeedCap, curV + lim.maxLinearAccel * wDt);
    if (needPivot) {
      vMin = 0;
      vMax = Math.min(vMax, 12);
    }
    if (lim.driveModel === 'ackermann') {
      vMin = Math.max(16, vMin);
      vMax = Math.max(vMin, vMax);
    }

    const wMin = Math.max(-lim.maxAngularSpeed, curW - lim.maxAngularDecel * wDt);
    const wMax = Math.min(lim.maxAngularSpeed, curW + lim.maxAngularAccel * wDt);

    const vSamples = this._linspace(vMin, vMax, needPivot ? 2 : this.dwaLinearSamples);
    if (lim.driveModel !== 'ackermann' && vMin <= 15 && !vSamples.includes(0)) {
      vSamples.unshift(0);
    }
    const wSamples = this._linspace(wMin, wMax, this.dwaAngularSamples);
    if (wMin < 0 && wMax > 0 && !wSamples.some((w) => Math.abs(w) < 0.04)) {
      wSamples.push(0);
    }

    const simSteps = this.dwaSimSteps;
    const stepDt = this.dwaSimTimeSec / simSteps;
    const maxStepDist = Math.max(10, goalSpeedCap * this.dwaSimTimeSec);
    const robotRadius = lim.robotRadiusPx;
    const safetyR = robotRadius + this.dwaSafetyMarginPx;
    const safetyRSq = safetyR * safetyR;

    let bestScore = -Infinity;
    let bestCmd = { v: 0, vy: 0, w: 0 };
    let bestArcIdx = -1;
    const rollouts = [];

    for (let vi = 0; vi < vSamples.length; vi++) {
      const v = vSamples[vi];
      for (let wi = 0; wi < wSamples.length; wi++) {
        let w = wSamples[wi];
        if (lim.driveModel === 'ackermann') {
          const maxAckW = (Math.abs(v) / lim.wheelbasePx) * Math.tan(lim.maxSteerAngle);
          if (Math.abs(w) > maxAckW + 0.05) continue;
          w = clamp(w, -maxAckW, maxAckW);
        }

        if (Math.abs(v) < 1e-2 && Math.abs(w) < 0.04) continue;

        let px = pose.x;
        let py = pose.y;
        let pth = pose.theta;
        let lpx = 0;
        let lpy = 0;
        let lth = 0;

        let valid = true;
        let maxCost = 0;
        let minScanClear = 120;
        const points = [{ x: px, y: py }];

        for (let s = 0; s < simSteps; s++) {
          const midW = pth + 0.5 * w * stepDt;
          px += v * Math.cos(midW) * stepDt;
          py += v * Math.sin(midW) * stepDt;
          pth = wrapAngle(pth + w * stepDt);

          const midL = lth + 0.5 * w * stepDt;
          lpx += v * Math.cos(midL) * stepDt;
          lpy += v * Math.sin(midL) * stepDt;
          lth = wrapAngle(lth + w * stepDt);

          points.push({ x: px, y: py });

          const cost = mapper.getCostAtWorld(px, py);
          if (cost === COST_LETHAL || cost === COST_INSCRIBED) {
            const curCost = mapper.getCostAtWorld(pose.x, pose.y);
            if (!(curCost >= COST_INSCRIBED && cost < curCost && cost !== COST_LETHAL)) {
              valid = false;
              break;
            }
          }
          if (cost !== COST_UNKNOWN && cost > maxCost) {
            maxCost = cost;
          }

          if (localScanPts.length > 0 && v > 1) {
            for (let k = 0; k < localScanPts.length; k++) {
              const sp = localScanPts[k];
              const dSq = (lpx - sp.lx) ** 2 + (lpy - sp.ly) ** 2;
              if (dSq < safetyRSq) {
                if (dSq < robotRadius * robotRadius || dSq < sp.rSq - 1.0) {
                  valid = false;
                  break;
                }
              }
              const clear = Math.sqrt(dSq) - robotRadius;
              if (clear < minScanClear) minScanClear = clear;
            }
            if (!valid) break;
          }
        }

        let score = -Infinity;
        if (valid) {
          const endDistToTarget = Math.hypot(target.x - px, target.y - py);
          const progress = (distNowToTarget - endDistToTarget) / maxStepDist;
          const pathDist = this._distanceToPathWindow(px, py, path, targetInfo.closestIdx);
          const endHeadingErr = wrapAngle(Math.atan2(target.y - py, target.x - px) - pth);
          const headingScore = Math.cos(endHeadingErr);
          const costClearance = 1 - maxCost / COST_INSCRIBED;
          const scanClearance = clamp(minScanClear / 60, 0, 1);
          const velScore = v / Math.max(1, goalSpeedCap);

          score =
            2.7 * progress -
            0.032 * pathDist +
            1.25 * headingScore +
            1.35 * costClearance +
            0.55 * scanClearance +
            0.40 * velScore;

          if (score > bestScore) {
            bestScore = score;
            bestCmd = { v, vy: 0, w };
            bestArcIdx = rollouts.length;
          }
        }

        rollouts.push({ points, score, valid, best: false });
      }
    }

    if (bestArcIdx >= 0) {
      rollouts[bestArcIdx].best = true;
      return { cmd: bestCmd, blocked: false, rollouts };
    }

    return { cmd: { v: 0, vy: 0, w: 0 }, blocked: true, rollouts };
  }

  _computePurePursuit(pose, currentVel, path, goal, mapper, localScanPts, lim) {
    const curV = Math.abs(Number(currentVel.vx) || 0);
    const ld = clamp(this.ppMinLookaheadPx + this.ppLookaheadGain * curV, this.ppMinLookaheadPx, this.ppMaxLookaheadPx);

    const targetInfo = this._samplePathLookahead(pose, path, ld);
    this._lastPathIdx = targetInfo.closestIdx;
    const target = targetInfo.point;

    const dx = target.x - pose.x;
    const dy = target.y - pose.y;
    const dist = Math.hypot(dx, dy);
    const c = Math.cos(pose.theta);
    const s = Math.sin(pose.theta);
    const lx = dx * c + dy * s;
    const ly = -dx * s + dy * c;

    const headingErr = Math.atan2(ly, lx);
    const distToGoal = Math.hypot(goal.x - pose.x, goal.y - pose.y);
    const goalSpeedCap = distToGoal < 55
      ? clamp(distToGoal * 2.1, 20, lim.maxLinearSpeed)
      : lim.maxLinearSpeed;

    let cmdV;
    let cmdW;

    if (lim.driveModel !== 'ackermann' && (lx < 4 || Math.abs(headingErr) > this.rotationShimRad)) {
      cmdV = 0;
      cmdW = clamp(headingErr * 2.2, -lim.maxAngularSpeed * 0.8, lim.maxAngularSpeed * 0.8);
    } else {
      const ldEff = Math.max(12, dist);
      const kappa = (2 * ly) / (ldEff * ldEff);
      const curvScale = 1 / (1 + Math.abs(kappa) * 52);
      cmdV = clamp(goalSpeedCap * curvScale, 20, goalSpeedCap);
      cmdW = clamp(cmdV * kappa, -lim.maxAngularSpeed, lim.maxAngularSpeed);
      if (lim.driveModel === 'ackermann') {
        const maxAckW = (cmdV / lim.wheelbasePx) * Math.tan(lim.maxSteerAngle);
        cmdW = clamp(cmdW, -maxAckW, maxAckW);
      }
    }

    const simSteps = 8;
    const stepDt = 0.09;
    let px = pose.x;
    let py = pose.y;
    let pth = pose.theta;
    let lpx = 0;
    let lpy = 0;
    let lth = 0;
    let valid = true;
    const points = [{ x: px, y: py }];
    const safetyRSq = (lim.robotRadiusPx + this.dwaSafetyMarginPx) ** 2;

    for (let i = 0; i < simSteps; i++) {
      const midW = pth + 0.5 * cmdW * stepDt;
      px += cmdV * Math.cos(midW) * stepDt;
      py += cmdV * Math.sin(midW) * stepDt;
      pth = wrapAngle(pth + cmdW * stepDt);

      const midL = lth + 0.5 * cmdW * stepDt;
      lpx += cmdV * Math.cos(midL) * stepDt;
      lpy += cmdV * Math.sin(midL) * stepDt;
      lth = wrapAngle(lth + cmdW * stepDt);

      points.push({ x: px, y: py });

      const cost = mapper.getCostAtWorld(px, py);
      if (cost === COST_LETHAL || cost === COST_INSCRIBED) {
        valid = false;
        break;
      }

      if (localScanPts.length > 0 && cmdV > 1) {
        for (let k = 0; k < localScanPts.length; k++) {
          const sp = localScanPts[k];
          const dSq = (lpx - sp.lx) ** 2 + (lpy - sp.ly) ** 2;
          if (dSq < safetyRSq && (dSq < lim.robotRadiusPx ** 2 || dSq < sp.rSq - 1.0)) {
            valid = false;
            break;
          }
        }
        if (!valid) break;
      }
    }

    const rollouts = [{ points, score: valid ? 1 : -1, valid, best: valid }];
    if (!valid) {
      return { cmd: { v: 0, vy: 0, w: 0 }, blocked: true, rollouts };
    }
    return { cmd: { v: cmdV, vy: 0, w: cmdW }, blocked: false, rollouts };
  }

  _samplePathLookahead(pose, path, lookaheadPx) {
    let closestIdx = 0;
    let bestDistSq = Infinity;
    const searchStart = Math.max(0, this._lastPathIdx - 2);
    const searchEnd = Math.min(path.length - 1, this._lastPathIdx + 12);

    for (let i = searchStart; i <= searchEnd; i++) {
      const dSq = (path[i].x - pose.x) ** 2 + (path[i].y - pose.y) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        closestIdx = i;
      }
    }
    if (bestDistSq > 140 * 140) {
      for (let i = 0; i < path.length; i++) {
        const dSq = (path[i].x - pose.x) ** 2 + (path[i].y - pose.y) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          closestIdx = i;
        }
      }
    }

    let accum = 0;
    for (let i = closestIdx; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (accum + segLen >= lookaheadPx && segLen > 1e-6) {
        const rem = lookaheadPx - accum;
        const t = clamp(rem / segLen, 0, 1);
        return {
          closestIdx,
          point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
        };
      }
      accum += segLen;
    }

    return {
      closestIdx,
      point: path[path.length - 1]
    };
  }

  _distanceToPathWindow(px, py, path, closestIdx) {
    const start = Math.max(0, closestIdx - 1);
    const end = Math.min(path.length - 2, closestIdx + 8);
    let best = Infinity;
    for (let i = start; i <= end; i++) {
      const a = path[i];
      const b = path[i + 1];
      const sx = b.x - a.x;
      const sy = b.y - a.y;
      const lenSq = sx * sx + sy * sy;
      let d;
      if (lenSq < 1e-6) {
        d = Math.hypot(px - a.x, py - a.y);
      } else {
        const t = clamp(((px - a.x) * sx + (py - a.y) * sy) / lenSq, 0, 1);
        d = Math.hypot(px - (a.x + t * sx), py - (a.y + t * sy));
      }
      if (d < best) best = d;
    }
    return Number.isFinite(best) ? best : 0;
  }

  detectFrontiers(mapper) {
    const cols = mapper.cols;
    const rows = mapper.rows;
    const costmap = mapper.costmap;
    const logOdds = mapper.logOdds;
    const freeThresh = mapper.freeThreshold;

    const isFrontier = new Uint8Array(mapper.size);
    const frontierCells = [];

    for (let r = 1; r < rows - 1; r++) {
      const rowOff = r * cols;
      for (let c = 1; c < cols - 1; c++) {
        const idx = rowOff + c;
        if (logOdds[idx] > freeThresh) continue;
        if (costmap[idx] >= COST_INSCRIBED || costmap[idx] === COST_UNKNOWN) continue;

        if (
          costmap[idx - 1] === COST_UNKNOWN ||
          costmap[idx + 1] === COST_UNKNOWN ||
          costmap[idx - cols] === COST_UNKNOWN ||
          costmap[idx + cols] === COST_UNKNOWN
        ) {
          isFrontier[idx] = 1;
          frontierCells.push(idx);
        }
      }
    }

    const visited = new Uint8Array(mapper.size);
    const clusters = [];

    for (let i = 0; i < frontierCells.length; i++) {
      const seed = frontierCells[i];
      if (visited[seed]) continue;

      const queue = [seed];
      visited[seed] = 1;
      const members = [];

      for (let q = 0; q < queue.length; q++) {
        const cur = queue[q];
        const cx = cur % cols;
        const cy = (cur - cx) / cols;
        members.push({ gx: cx, gy: cy });

        for (let d = 0; d < 8; d++) {
          const nx = cx + DIRS_8[d].dx;
          const ny = cy + DIRS_8[d].dy;
          if (nx <= 0 || nx >= cols - 1 || ny <= 0 || ny >= rows - 1) continue;
          const nIdx = ny * cols + nx;
          if (!visited[nIdx] && isFrontier[nIdx]) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }

      if (members.length < this.minFrontierCells) continue;

      let sumX = 0;
      let sumY = 0;
      for (let m = 0; m < members.length; m++) {
        sumX += members[m].gx;
        sumY += members[m].gy;
      }
      const meanGx = sumX / members.length;
      const meanGy = sumY / members.length;

      let bestCell = members[0];
      let bestMetric = Infinity;
      for (let m = 0; m < members.length; m++) {
        const mc = members[m];
        const cCost = costmap[mc.gy * cols + mc.gx];
        const metric = Math.hypot(mc.gx - meanGx, mc.gy - meanGy) + (cCost / 253) * 4;
        if (metric < bestMetric) {
          bestMetric = metric;
          bestCell = mc;
        }
      }

      const worldPt = mapper.gridToWorld(bestCell.gx, bestCell.gy);
      clusters.push({
        gx: bestCell.gx,
        gy: bestCell.gy,
        x: worldPt.x,
        y: worldPt.y,
        size: members.length,
        infoGain: members.length
      });
    }

    this.frontiers = clusters;
    return clusters;
  }

  selectNextFrontier(estimatedPose, mapper) {
    const clusters = this.detectFrontiers(mapper);
    if (clusters.length === 0) return null;

    const scored = [];
    for (let i = 0; i < clusters.length; i++) {
      const f = clusters[i];
      if (this._isBlacklisted(f.x, f.y)) continue;

      const distPx = Math.hypot(f.x - estimatedPose.x, f.y - estimatedPose.y);
      if (distPx < this.goalPosTolerancePx * 0.9) continue;

      const score = (f.infoGain * 14) / (distPx + 45);
      scored.push({ frontier: f, score });
    }

    scored.sort((a, b) => b.score - a.score);

    for (let i = 0; i < scored.length; i++) {
      const f = scored[i].frontier;
      const path = this.planGlobalPath(estimatedPose, f, mapper, { allowUnknown: false });
      if (path && path.length >= 2) {
        return { frontier: f, path, score: scored[i].score };
      }
      this.blacklistFrontier(f.x, f.y, 'Unreachable from current map');
    }

    return null;
  }

  blacklistFrontier(x, y, reason = 'Unreachable') {
    if (!this._isBlacklisted(x, y)) {
      this.frontierBlacklist.push({ x, y, reason });
    }
  }

  _isBlacklisted(x, y) {
    const rSq = this.frontierBlacklistRadiusPx * this.frontierBlacklistRadiusPx;
    for (let i = 0; i < this.frontierBlacklist.length; i++) {
      const b = this.frontierBlacklist[i];
      if ((b.x - x) ** 2 + (b.y - y) ** 2 <= rSq) return true;
    }
    return false;
  }

  _isActiveFrontierExplored(mapper) {
    if (!this.activeFrontier) return false;
    const { gx, gy } = mapper.worldToGrid(this.activeFrontier.x, this.activeFrontier.y);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (mapper.inBounds(gx + dx, gy + dy) && mapper.getCost(gx + dx, gy + dy) === COST_UNKNOWN) {
          return false;
        }
      }
    }
    return true;
  }

  _checkWatchdog(pose, cmd, blocked, simTime, dt) {
    if (blocked) {
      this._blockedAccumSec += dt;
      if (this._blockedAccumSec >= this.blockedTriggerSec) {
        this._blockedAccumSec = 0;
        return 'Local planner blocked';
      }
    } else {
      this._blockedAccumSec = Math.max(0, this._blockedAccumSec - dt * 2);
    }

    if (!this._progressAnchor) {
      this._progressAnchor = { x: pose.x, y: pose.y, theta: pose.theta, time: simTime };
      return null;
    }

    const moved = Math.hypot(pose.x - this._progressAnchor.x, pose.y - this._progressAnchor.y);
    const turned = Math.abs(wrapAngle(pose.theta - this._progressAnchor.theta));

    const wSign = Math.abs(cmd.w) > 0.25 ? Math.sign(cmd.w) : 0;
    if (wSign !== 0 && this._lastCmdWSign !== 0 && wSign !== this._lastCmdWSign && moved < this.progressMinDistPx) {
      this._oscFlipCount += 1;
    }
    if (wSign !== 0) this._lastCmdWSign = wSign;

    if (moved >= 30) {
      this._recoveryStage = RECOVERY_STAGE.NONE;
      this._recoveryCycles = 0;
    }

    if (moved >= this.progressMinDistPx || turned >= this.progressMinYawRad) {
      this._progressAnchor = { x: pose.x, y: pose.y, theta: pose.theta, time: simTime };
      this._oscFlipCount = 0;
      return null;
    }

    if (this._oscFlipCount >= 6) {
      this._oscFlipCount = 0;
      return 'Oscillation detected';
    }

    if (simTime - this._progressAnchor.time >= this.progressTimeoutSec) {
      this._progressAnchor = { x: pose.x, y: pose.y, theta: pose.theta, time: simTime };
      return 'Progress watchdog timeout';
    }

    return null;
  }

  _triggerRecovery(reason, pose, mapper, localScanPts, lim, simTime, dt) {
    this._recoveryStage += 1;
    if (this._recoveryStage > RECOVERY_STAGE.REPLAN) {
      this._recoveryCycles += 1;
      if (this._recoveryCycles >= this.maxRecoveryCycles) {
        if (this.exploring && this.goal) {
          this.blacklistFrontier(this.goal.x, this.goal.y, 'Recovery exhausted');
          this.goal = null;
          this.activeFrontier = null;
          this.globalPath = [];
          this._resetRecoveryWatchdog();
          this._log('warn', 'Frontier blacklisted after recovery cycle; picking next frontier');
          return { v: 0, vy: 0, w: 0 };
        }
        this._log('error', `Navigation aborted after ${this.maxRecoveryCycles} recovery cycles (${reason})`);
        this.cancelGoal();
        return { v: 0, vy: 0, w: 0 };
      }
      this._recoveryStage = RECOVERY_STAGE.CLEAR_COSTMAP;
    }

    this.recoveryCount += 1;
    this._recoveryActive = true;
    this._recoveryTimer = 0;
    this._recoverySpinAccum = 0;
    this._recoveryLastTheta = pose.theta;
    this.state = NAV_STATE.RECOVERING;
    this.lastRollouts = [];

    const stageNames = ['', 'CLEAR_COSTMAP', 'SPIN_360', 'BACKUP', 'REPLAN'];
    const action = stageNames[this._recoveryStage] || 'REPLAN';
    this.recoveryLog.push({ time: simTime, stage: this._recoveryStage, action, reason });
    if (this.recoveryLog.length > 40) this.recoveryLog.shift();
    this._log('warn', `Recovery #${this._recoveryStage} (${action}): ${reason}`);

    return this._stepRecovery(pose, mapper, localScanPts, lim, simTime, dt);
  }

  _stepRecovery(pose, mapper, localScanPts, lim, simTime, dt) {
    this._recoveryTimer += dt;
    this.state = NAV_STATE.RECOVERING;

    if (this._recoveryStage === RECOVERY_STAGE.CLEAR_COSTMAP) {
      mapper.clearLocalRegion(pose.x, pose.y, this.clearLocalRadiusPx);
      this._finishRecoveryStage(pose, mapper, simTime);
      return { v: 0, vy: 0, w: 0 };
    }

    if (this._recoveryStage === RECOVERY_STAGE.SPIN_360) {
      if (lim.driveModel === 'ackermann') {
        this._finishRecoveryStage(pose, mapper, simTime);
        return { v: 0, vy: 0, w: 0 };
      }
      const dTheta = Math.abs(wrapAngle(pose.theta - this._recoveryLastTheta));
      this._recoverySpinAccum += dTheta;
      this._recoveryLastTheta = pose.theta;

      if (this._recoverySpinAccum >= TWO_PI - 0.12 || this._recoveryTimer >= 6.5) {
        this._finishRecoveryStage(pose, mapper, simTime);
        return { v: 0, vy: 0, w: 0 };
      }
      const w = Math.min(this.spinSpeedRad, lim.maxAngularSpeed * 0.75);
      return { v: 0, vy: 0, w };
    }

    if (this._recoveryStage === RECOVERY_STAGE.BACKUP) {
      let rearBlocked = false;
      const rearMinDist = lim.robotRadiusPx + 10;
      for (let i = 0; i < localScanPts.length; i++) {
        const sp = localScanPts[i];
        if (sp.lx < 0 && Math.abs(sp.ly) <= lim.robotRadiusPx * 0.9 && sp.r < rearMinDist) {
          rearBlocked = true;
          break;
        }
      }

      if (rearBlocked || this._recoveryTimer >= this.backupDurationSec) {
        this._finishRecoveryStage(pose, mapper, simTime);
        return { v: 0, vy: 0, w: 0 };
      }
      const vBack = -Math.min(this.backupSpeedPx, lim.maxReverseSpeed);
      return { v: vBack, vy: 0, w: 0 };
    }

    mapper.clearLocalRegion(pose.x, pose.y, this.clearLocalRadiusPx * 1.35);
    this._finishRecoveryStage(pose, mapper, simTime);
    return { v: 0, vy: 0, w: 0 };
  }

  _finishRecoveryStage(pose, mapper, simTime) {
    this._recoveryActive = false;
    this._blockedAccumSec = 0;
    this._progressAnchor = { x: pose.x, y: pose.y, theta: pose.theta, time: simTime };
    this._lastReplanTime = -Infinity;

    if (this.goal) {
      const path = this.planGlobalPath(pose, this.goal, mapper, { allowUnknown: !this.exploring });
      this.replanCount += 1;
      if (path && path.length >= 2) {
        this.globalPath = path;
        this._lastPathIdx = 0;
        this._lastReplanTime = simTime;
      } else {
        this.globalPath = [];
      }
    }
    this.state = this.exploring ? NAV_STATE.EXPLORING : NAV_STATE.NAVIGATING;
  }

  _resetRecoveryWatchdog() {
    this._blockedAccumSec = 0;
    this._progressAnchor = null;
    this._oscFlipCount = 0;
    this._lastCmdWSign = 0;
    this._recoveryStage = RECOVERY_STAGE.NONE;
    this._recoveryCycles = 0;
    this._recoveryActive = false;
  }

  _resolveLimits(limits, mapper) {
    return {
      driveModel: limits.driveModel ?? 'differential',
      robotRadiusPx: Number(limits.robotRadiusPx ?? mapper.robotRadiusPx ?? 22),
      wheelbasePx: Number(limits.wheelbasePx ?? 42),
      maxSteerAngle: Number(limits.maxSteerAngle ?? 0.62),
      maxLinearSpeed: Number(limits.maxLinearSpeed ?? 140),
      maxReverseSpeed: Number(limits.maxReverseSpeed ?? 70),
      maxAngularSpeed: Number(limits.maxAngularSpeed ?? 2.2),
      maxLinearAccel: Number(limits.maxLinearAccel ?? 150),
      maxLinearDecel: Number(limits.maxLinearDecel ?? 240),
      maxAngularAccel: Number(limits.maxAngularAccel ?? 4.2),
      maxAngularDecel: Number(limits.maxAngularDecel ?? 6.5)
    };
  }

  _extractLocalScanPoints(scanHits) {
    if (!Array.isArray(scanHits) || scanHits.length === 0) return [];
    const stride = Math.max(1, Math.floor(scanHits.length / 90));
    const out = [];
    for (let i = 0; i < scanHits.length; i += stride) {
      const h = scanHits[i];
      if (!h || !h.hit || h.tooClose) continue;
      const r = Number(h.distance);
      if (!Number.isFinite(r) || r <= 1 || r > 180) continue;
      const phi = Number(h.relAngle ?? h.angle);
      if (!Number.isFinite(phi)) continue;
      out.push({
        lx: r * Math.cos(phi),
        ly: r * Math.sin(phi),
        r,
        rSq: r * r
      });
    }
    return out;
  }

  _linspace(lo, hi, count) {
    if (count <= 1 || Math.abs(hi - lo) < 1e-6) return [lo];
    const out = new Array(count);
    const step = (hi - lo) / (count - 1);
    for (let i = 0; i < count; i++) out[i] = lo + i * step;
    return out;
  }

  _log(level, message) {
    if (this.onLog) this.onLog(level, message);
  }
}
