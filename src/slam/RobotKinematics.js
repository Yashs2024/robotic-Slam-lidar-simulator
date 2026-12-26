// src/slam/RobotKinematics.js
// Continuous-time differential, Ackermann, and holonomic AMR dynamics (100 px = 1 m).
// Enforces bounded linear/angular acceleration, deceleration, and jerk limits,
// wheel-encoder odometry error modeling, collision resolution, and 3D visual telemetry.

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

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= TWO_PI;
  while (r < -Math.PI) r += TWO_PI;
  return r;
}

/**
 * S-curve jerk-limited velocity profiler without overshoot.
 * Guarantees |dv/dt| <= maxAccel (accelerating) / maxDecel (braking) and smooth jerk transitions.
 */
function profileAxis(vel, accel, targetVel, maxAccel, maxDecel, maxJerk, dt) {
  const err = targetVel - vel;
  if (Math.abs(err) < 1e-4 && Math.abs(accel) < 1e-2) {
    return { vel: targetVel, accel: 0 };
  }

  const isBraking = (vel !== 0 && Math.sign(err) !== Math.sign(vel)) || Math.abs(targetVel) < Math.abs(vel);
  const aLim = isBraking ? maxDecel : maxAccel;

  const stopEnvelope = Math.sqrt(2 * maxJerk * Math.abs(err));
  const desiredAccel = clamp(err / dt, -aLim, aLim);
  const cappedMag = Math.min(Math.abs(desiredAccel), stopEnvelope);
  const targetAccel = Math.sign(desiredAccel) * cappedMag;

  const maxDa = maxJerk * dt;
  const nextAccel = clamp(targetAccel, accel - maxDa, accel + maxDa);
  let nextVel = vel + nextAccel * dt;

  if ((err > 0 && nextVel > targetVel) || (err < 0 && nextVel < targetVel)) {
    nextVel = targetVel;
    return { vel: nextVel, accel: (nextVel - vel) / dt };
  }
  return { vel: nextVel, accel: nextAccel };
}

export class RobotKinematics {
  constructor(opts = {}) {
    this.driveModel = opts.driveModel ?? 'differential'; // 'differential' | 'ackermann' | 'holonomic'
    this.fixedDt = 1 / 60;

    // Geometry (100 px = 1 m)
    this.robotRadiusPx = Number(opts.robotRadiusPx ?? 22);
    this.wheelRadiusPx = Number(opts.wheelRadiusPx ?? 14);
    this.trackWidthPx = Number(opts.trackWidthPx ?? 38);
    this.wheelbasePx = Number(opts.wheelbasePx ?? 42);
    this.maxSteerAngle = Number(opts.maxSteerAngle ?? 0.62);
    this.maxSteerRate = Number(opts.maxSteerRate ?? 2.8);

    // Dynamic limits (px/s, px/s^2, px/s^3, rad/s)
    this.maxLinearSpeed = Number(opts.maxLinearSpeed ?? 140);
    this.maxReverseSpeed = Number(opts.maxReverseSpeed ?? 70);
    this.maxLateralSpeed = Number(opts.maxLateralSpeed ?? 100);
    this.maxAngularSpeed = Number(opts.maxAngularSpeed ?? 2.2);
    this.maxLinearAccel = Number(opts.maxLinearAccel ?? 150);
    this.maxLinearDecel = Number(opts.maxLinearDecel ?? 240);
    this.maxLinearJerk = Number(opts.maxLinearJerk ?? 550);
    this.maxAngularAccel = Number(opts.maxAngularAccel ?? 4.2);
    this.maxAngularDecel = Number(opts.maxAngularDecel ?? 6.5);
    this.maxAngularJerk = Number(opts.maxAngularJerk ?? 18.0);

    // Wheel odometry error model
    this.odomParams = {
      scaleBias: Number(opts.scaleBias ?? 0.0),
      wheelRadiusError: Number(opts.wheelRadiusError ?? 0.0),
      slipNoiseStd: Number(opts.slipNoiseStd ?? 0.0),
      angularBias: Number(opts.angularBias ?? 0.0),
      collisionSlipSpike: Number(opts.collisionSlipSpike ?? 0.08)
    };

    this._seed = opts.seed !== undefined && opts.seed !== null ? (opts.seed >>> 0) : null;
    this._rand = this._seed !== null ? createSeededRng(this._seed) : Math.random;
    this._spareGauss = null;

    this.reset(opts.x ?? 150, opts.y ?? 200, opts.theta ?? 0);
  }

  reset(x = 150, y = 200, theta = 0, seed = this._seed) {
    const th = wrapAngle(Number(theta) || 0);
    this.truePose = { x: Number(x) || 0, y: Number(y) || 0, theta: th };
    this.odomPose = { x: this.truePose.x, y: this.truePose.y, theta: th };

    this.vel = { vx: 0, vy: 0, w: 0 };
    this.accel = { ax: 0, ay: 0, alpha: 0 };
    this.steerAngle = 0;

    this.odomTwist = { v: 0, vx: 0, vy: 0, w: 0 };

    this.wheelAngles = { left: 0, right: 0 };
    this.chassisPitch = 0;
    this._chassisPitchVel = 0;
    this.lidarTurretAngle = 0; // 600 RPM = 20 * pi rad/s
    this.inCollision = false;
    this.totalDistancePx = 0;
    this.simTime = 0;
    this._accumDt = 0;

    this.setSeed(seed);
  }

  setSeed(seed) {
    this._seed = seed !== null && seed !== undefined ? (seed >>> 0) : null;
    this._rand = this._seed !== null ? createSeededRng(this._seed) : Math.random;
    this._spareGauss = null;
  }

  setDriveModel(model) {
    if (model === 'differential' || model === 'ackermann' || model === 'holonomic') {
      this.driveModel = model;
      if (model !== 'holonomic') {
        this.vel.vy = 0;
        this.accel.ay = 0;
      }
      if (model !== 'ackermann') {
        this.steerAngle = 0;
      }
    }
  }

  configureOdometry(params = {}) {
    if (params.scaleBias !== undefined) this.odomParams.scaleBias = Number(params.scaleBias) || 0;
    if (params.wheelRadiusError !== undefined) this.odomParams.wheelRadiusError = Number(params.wheelRadiusError) || 0;
    if (params.slipNoiseStd !== undefined) this.odomParams.slipNoiseStd = Math.max(0, Number(params.slipNoiseStd) || 0);
    if (params.angularBias !== undefined) this.odomParams.angularBias = Number(params.angularBias) || 0;
    if (params.collisionSlipSpike !== undefined) this.odomParams.collisionSlipSpike = Math.max(0, Number(params.collisionSlipSpike) || 0);
  }

  step(cmd = {}, rawDt = 1 / 60, environment = null) {
    const dt = clamp(Number(rawDt) || 0, 0, 0.1);
    if (dt <= 0) {
      return { v: 0, vx: 0, vy: 0, w: 0, dt: 0, ds: 0, dTheta: 0, inCollision: this.inCollision };
    }

    this._accumDt += dt;
    let stepsRun = 0;
    let totalOdomDs = 0;
    let totalOdomDy = 0;
    let totalOdomDTheta = 0;
    let anyCollision = false;

    while (this._accumDt >= this.fixedDt - 1e-7) {
      const sub = this._stepFixed(cmd, this.fixedDt, environment);
      totalOdomDs += sub.ds;
      totalOdomDy += sub.dy;
      totalOdomDTheta += sub.dTheta;
      anyCollision = anyCollision || sub.inCollision;
      this._accumDt -= this.fixedDt;
      stepsRun += 1;
    }

    if (stepsRun === 0 && this._accumDt > 1e-6) {
      const subDt = this._accumDt;
      const sub = this._stepFixed(cmd, subDt, environment);
      totalOdomDs += sub.ds;
      totalOdomDy += sub.dy;
      totalOdomDTheta += sub.dTheta;
      anyCollision = anyCollision || sub.inCollision;
      this._accumDt = 0;
      const effDt = subDt;
      this.odomTwist = {
        v: totalOdomDs / effDt,
        vx: totalOdomDs / effDt,
        vy: totalOdomDy / effDt,
        w: totalOdomDTheta / effDt
      };
      return {
        v: this.odomTwist.v,
        vx: this.odomTwist.vx,
        vy: this.odomTwist.vy,
        w: this.odomTwist.w,
        dt: effDt,
        ds: totalOdomDs,
        dTheta: totalOdomDTheta,
        inCollision: anyCollision
      };
    }

    const effDt = stepsRun * this.fixedDt;
    this.odomTwist = {
      v: totalOdomDs / effDt,
      vx: totalOdomDs / effDt,
      vy: totalOdomDy / effDt,
      w: totalOdomDTheta / effDt
    };

    return {
      v: this.odomTwist.v,
      vx: this.odomTwist.vx,
      vy: this.odomTwist.vy,
      w: this.odomTwist.w,
      dt: effDt,
      ds: totalOdomDs,
      dTheta: totalOdomDTheta,
      inCollision: anyCollision
    };
  }

  _stepFixed(cmd, dt, environment) {
    const cmdV = clamp(Number(cmd.v ?? cmd.vx ?? 0) || 0, -this.maxReverseSpeed, this.maxLinearSpeed);
    const cmdVy = this.driveModel === 'holonomic'
      ? clamp(Number(cmd.vy ?? 0) || 0, -this.maxLateralSpeed, this.maxLateralSpeed)
      : 0;
    const cmdW = clamp(Number(cmd.w ?? 0) || 0, -this.maxAngularSpeed, this.maxAngularSpeed);

    const pxRes = profileAxis(
      this.vel.vx,
      this.accel.ax,
      cmdV,
      this.maxLinearAccel,
      this.maxLinearDecel,
      this.maxLinearJerk,
      dt
    );
    this.vel.vx = pxRes.vel;
    this.accel.ax = pxRes.accel;

    if (this.driveModel === 'holonomic') {
      const pyRes = profileAxis(
        this.vel.vy,
        this.accel.ay,
        cmdVy,
        this.maxLinearAccel,
        this.maxLinearDecel,
        this.maxLinearJerk,
        dt
      );
      this.vel.vy = pyRes.vel;
      this.accel.ay = pyRes.accel;

      const pwRes = profileAxis(
        this.vel.w,
        this.accel.alpha,
        cmdW,
        this.maxAngularAccel,
        this.maxAngularDecel,
        this.maxAngularJerk,
        dt
      );
      this.vel.w = pwRes.vel;
      this.accel.alpha = pwRes.accel;
    } else if (this.driveModel === 'ackermann') {
      this.vel.vy = 0;
      this.accel.ay = 0;
      let targetSteer;
      if (Number.isFinite(cmd.steer)) {
        targetSteer = clamp(cmd.steer, -this.maxSteerAngle, this.maxSteerAngle);
      } else {
        const denomV = Math.abs(this.vel.vx) > 8 ? this.vel.vx : (this.vel.vx >= 0 ? 8 : -8);
        targetSteer = clamp(Math.atan2(cmdW * this.wheelbasePx, denomV), -this.maxSteerAngle, this.maxSteerAngle);
      }
      const maxDSteer = this.maxSteerRate * dt;
      this.steerAngle = clamp(targetSteer, this.steerAngle - maxDSteer, this.steerAngle + maxDSteer);
      const nextW = clamp((this.vel.vx / this.wheelbasePx) * Math.tan(this.steerAngle), -this.maxAngularSpeed, this.maxAngularSpeed);
      this.accel.alpha = (nextW - this.vel.w) / dt;
      this.vel.w = nextW;
    } else {
      this.vel.vy = 0;
      this.accel.ay = 0;
      const pwRes = profileAxis(
        this.vel.w,
        this.accel.alpha,
        cmdW,
        this.maxAngularAccel,
        this.maxAngularDecel,
        this.maxAngularJerk,
        dt
      );
      this.vel.w = pwRes.vel;
      this.accel.alpha = pwRes.accel;
    }

    const prevX = this.truePose.x;
    const prevY = this.truePose.y;
    const prevTheta = this.truePose.theta;

    const dThetaIntended = this.vel.w * dt;
    const thetaMid = prevTheta + 0.5 * dThetaIntended;
    const c = Math.cos(thetaMid);
    const s = Math.sin(thetaMid);

    const intendedDx = (this.vel.vx * c - this.vel.vy * s) * dt;
    const intendedDy = (this.vel.vx * s + this.vel.vy * c) * dt;

    this.truePose.x = prevX + intendedDx;
    this.truePose.y = prevY + intendedDy;
    this.truePose.theta = wrapAngle(prevTheta + dThetaIntended);

    this.inCollision = false;
    if (environment) {
      this.inCollision = this._resolveCollisions(environment);
    }

    const actualDx = this.truePose.x - prevX;
    const actualDy = this.truePose.y - prevY;
    const actualDs = actualDx * c + actualDy * s;
    const actualDyLocal = -actualDx * s + actualDy * c;
    const actualDTheta = wrapAngle(this.truePose.theta - prevTheta);
    const stepTravel = Math.hypot(actualDx, actualDy);
    this.totalDistancePx += stepTravel;

    if (this.inCollision) {
      this.vel.vx = actualDs / dt;
      this.vel.vy = this.driveModel === 'holonomic' ? actualDyLocal / dt : 0;
    }

    const { scaleBias, wheelRadiusError, slipNoiseStd, angularBias, collisionSlipSpike } = this.odomParams;

    const encoderV = this.inCollision ? (0.35 * (this.vel.vx) + 0.65 * (intendedDx * c + intendedDy * s) / dt) : (actualDs / dt);
    const dsLTrue = (encoderV - 0.5 * (actualDTheta / dt) * this.trackWidthPx) * dt;
    const dsRTrue = (encoderV + 0.5 * (actualDTheta / dt) * this.trackWidthPx) * dt;

    const scaleL = (1 + scaleBias) * (1 - 0.5 * wheelRadiusError);
    const scaleR = (1 + scaleBias) * (1 + 0.5 * wheelRadiusError);

    const sigmaL = slipNoiseStd > 0 ? slipNoiseStd * Math.sqrt(Math.abs(dsLTrue) / 100) * 100 : 0;
    const sigmaR = slipNoiseStd > 0 ? slipNoiseStd * Math.sqrt(Math.abs(dsRTrue) / 100) * 100 : 0;

    const slipL = sigmaL > 0 ? this._nextGaussian() * sigmaL : 0;
    const slipR = sigmaR > 0 ? this._nextGaussian() * sigmaR : 0;

    let dsLMeas = dsLTrue * scaleL + slipL;
    let dsRMeas = dsRTrue * scaleR + slipR;

    if (this.inCollision && collisionSlipSpike > 0) {
      const spike = this._nextGaussian() * collisionSlipSpike * 10;
      dsLMeas += spike;
      dsRMeas -= spike;
    }

    const odomDs = 0.5 * (dsLMeas + dsRMeas);
    const odomDy = actualDyLocal * (1 + scaleBias);
    const odomDTheta = (dsRMeas - dsLMeas) / this.trackWidthPx + angularBias * (Math.abs(odomDs) / 100);

    const oMid = this.odomPose.theta + 0.5 * odomDTheta;
    this.odomPose.x += odomDs * Math.cos(oMid) - odomDy * Math.sin(oMid);
    this.odomPose.y += odomDs * Math.sin(oMid) + odomDy * Math.cos(oMid);
    this.odomPose.theta = wrapAngle(this.odomPose.theta + odomDTheta);

    this.wheelAngles.left += dsLTrue / this.wheelRadiusPx;
    this.wheelAngles.right += dsRTrue / this.wheelRadiusPx;

    const targetPitch = clamp(-this.accel.ax * 0.00042, -0.065, 0.065);
    const springK = 58.0;
    const damperC = 11.5;
    const pitchAcc = springK * (targetPitch - this.chassisPitch) - damperC * this._chassisPitchVel;
    this._chassisPitchVel += pitchAcc * dt;
    this.chassisPitch += this._chassisPitchVel * dt;

    this.lidarTurretAngle = (this.lidarTurretAngle + 20 * Math.PI * dt) % TWO_PI;
    this.simTime += dt;

    return {
      ds: odomDs,
      dy: odomDy,
      dTheta: odomDTheta,
      inCollision: this.inCollision
    };
  }

  getDriftErrorPx() {
    return Math.hypot(this.odomPose.x - this.truePose.x, this.odomPose.y - this.truePose.y);
  }

  _resolveCollisions(environment) {
    const r = this.robotRadiusPx;
    let collided = false;

    const segments = [];
    if (Array.isArray(environment.walls)) {
      for (let i = 0; i < environment.walls.length; i++) {
        const w = environment.walls[i];
        if (w && Number.isFinite(w.x1)) segments.push(w);
        else if (w && w.a && w.b) segments.push({ x1: w.a.x, y1: w.a.y, x2: w.b.x, y2: w.b.y });
        else if (w && w.start && w.end) segments.push({ x1: w.start.x, y1: w.start.y, x2: w.end.x, y2: w.end.y });
      }
    }
    if (Array.isArray(environment.dynamicObstacles)) {
      for (let i = 0; i < environment.dynamicObstacles.length; i++) {
        const ob = environment.dynamicObstacles[i];
        if (!ob || ob.active === false) continue;
        if (Number.isFinite(ob.x1)) {
          segments.push(ob);
        } else if (Number.isFinite(ob.x) && Number.isFinite(ob.w)) {
          const hw = ob.w * 0.5;
          const hh = ob.h * 0.5;
          const ang = Number(ob.angle) || 0;
          const c = Math.cos(ang);
          const s = Math.sin(ang);
          const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([lx, ly]) => ({
            x: ob.x + lx * c - ly * s,
            y: ob.y + lx * s + ly * c
          }));
          for (let k = 0; k < 4; k++) {
            segments.push({ x1: pts[k].x, y1: pts[k].y, x2: pts[(k + 1) % 4].x, y2: pts[(k + 1) % 4].y });
          }
        }
      }
    }

    const humans = Array.isArray(environment.dynamicHumans) ? environment.dynamicHumans : [];

    for (let pass = 0; pass < 3; pass++) {
      let passHit = false;

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const sx = seg.x2 - seg.x1;
        const sy = seg.y2 - seg.y1;
        const lenSq = sx * sx + sy * sy;
        if (lenSq < 1e-8) continue;

        const t = clamp(((this.truePose.x - seg.x1) * sx + (this.truePose.y - seg.y1) * sy) / lenSq, 0, 1);
        const cx = seg.x1 + t * sx;
        const cy = seg.y1 + t * sy;
        const dx = this.truePose.x - cx;
        const dy = this.truePose.y - cy;
        const distSq = dx * dx + dy * dy;

        if (distSq < r * r) {
          const dist = Math.sqrt(distSq);
          if (dist > 1e-6) {
            const push = r - dist;
            this.truePose.x += (dx / dist) * push;
            this.truePose.y += (dy / dist) * push;
          } else {
            const invL = 1 / Math.sqrt(lenSq);
            this.truePose.x += -sy * invL * r;
            this.truePose.y += sx * invL * r;
          }
          collided = true;
          passHit = true;
        }
      }

      for (let i = 0; i < humans.length; i++) {
        const h = humans[i];
        if (!h || h.active === false) continue;
        const hr = Number(h.radius ?? h.r) || 0;
        if (hr <= 0) continue;
        const minDist = r + hr;
        const dx = this.truePose.x - h.x;
        const dy = this.truePose.y - h.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          if (dist > 1e-6) {
            const push = minDist - dist;
            this.truePose.x += (dx / dist) * push;
            this.truePose.y += (dy / dist) * push;
          } else {
            this.truePose.x += minDist;
          }
          collided = true;
          passHit = true;
        }
      }

      if (!passHit) break;
    }

    return collided;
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
    this._spareGauss = mag * Math.sin(TWO_PI * u2);
    return mag * Math.cos(TWO_PI * u2);
  }
}
