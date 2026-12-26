// src/slam/MetricsAndExport.js
// Live SLAM metrics (ATE, RPE, Coverage %, Scan Hz, Loop Closures, Replans, Nav State),
// deterministic 3.0 m EKF Replay Benchmark, environment presets (incl. Corridor Loop),
// and ROS-compatible exports (.pgm + .yaml, Map PNG, Trajectory CSV, Environment JSON).

const PX_PER_M = 100;
const TWO_PI = Math.PI * 2;

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= TWO_PI;
  while (r < -Math.PI) r += TWO_PI;
  return r;
}

function relTransform(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const c = Math.cos(a.theta);
  const s = Math.sin(a.theta);
  return {
    dx: c * dx + s * dy,
    dy: -s * dx + c * dy,
    dtheta: wrapAngle(b.theta - a.theta)
  };
}

function makeBoxWalls(x1, y1, x2, y2) {
  return [
    { x1, y1, x2, y2: y1 },
    { x1: x2, y1, x2, y2 },
    { x1: x2, y1: y2, x2: x1, y2 },
    { x1: x1, y1: y2, x2: x1, y2: y1 }
  ];
}

export class MetricsTracker {
  constructor(opts = {}) {
    this.sampleIntervalSec = Number(opts.sampleIntervalSec ?? 0.1);
    this.rpeDeltaSamples = Math.max(1, Math.round(Number(opts.rpeDeltaSamples ?? 10)));
    this.maxSamples = Math.max(100, Math.round(Number(opts.maxSamples ?? 3600)));
    this.reset();
  }

  reset() {
    this.samples = [];
    this._lastSampleT = -Infinity;
    this._scanTimestamps = [];
    this._odomSqErrSum = 0;
    this._ekfSqErrSum = 0;
    this._rpeTransSqSum = 0;
    this._rpeRotSqSum = 0;
    this._rpeCount = 0;
  }

  recordScan(timestampSec) {
    const t = Number(timestampSec);
    if (!Number.isFinite(t)) return;
    this._scanTimestamps.push(t);
    while (this._scanTimestamps.length > 2 && t - this._scanTimestamps[0] > 2.0) {
      this._scanTimestamps.shift();
    }
  }

  getScanHz() {
    const arr = this._scanTimestamps;
    if (arr.length < 2) return 0;
    const span = arr[arr.length - 1] - arr[0];
    if (span <= 1e-4) return 0;
    return (arr.length - 1) / span;
  }

  recordSample({ t, truePose, odomPose, ekfPose, force = false }) {
    if (!truePose || !odomPose || !ekfPose) return false;
    const simT = Number(t) || 0;
    if (!force && simT - this._lastSampleT < this.sampleIntervalSec - 1e-6) {
      return false;
    }
    this._lastSampleT = simT;

    const sample = {
      t: simT,
      trueX: truePose.x,
      trueY: truePose.y,
      trueTheta: wrapAngle(truePose.theta),
      odomX: odomPose.x,
      odomY: odomPose.y,
      odomTheta: wrapAngle(odomPose.theta),
      ekfX: ekfPose.x,
      ekfY: ekfPose.y,
      ekfTheta: wrapAngle(ekfPose.theta)
    };

    const oErrM = Math.hypot(sample.odomX - sample.trueX, sample.odomY - sample.trueY) / PX_PER_M;
    const eErrM = Math.hypot(sample.ekfX - sample.trueX, sample.ekfY - sample.trueY) / PX_PER_M;
    this._odomSqErrSum += oErrM * oErrM;
    this._ekfSqErrSum += eErrM * eErrM;

    const nBefore = this.samples.length;
    this.samples.push(sample);

    const delta = this.rpeDeltaSamples;
    if (nBefore >= delta) {
      const prev = this.samples[nBefore - delta];
      const tRel = relTransform(
        { x: prev.trueX, y: prev.trueY, theta: prev.trueTheta },
        { x: sample.trueX, y: sample.trueY, theta: sample.trueTheta }
      );
      const eRel = relTransform(
        { x: prev.ekfX, y: prev.ekfY, theta: prev.ekfTheta },
        { x: sample.ekfX, y: sample.ekfY, theta: sample.ekfTheta }
      );

      const c = Math.cos(tRel.dtheta);
      const s = Math.sin(tRel.dtheta);
      const exPx = c * (eRel.dx - tRel.dx) + s * (eRel.dy - tRel.dy);
      const eyPx = -s * (eRel.dx - tRel.dx) + c * (eRel.dy - tRel.dy);
      const transErrM = Math.hypot(exPx, eyPx) / PX_PER_M;
      const rotErrRad = Math.abs(wrapAngle(eRel.dtheta - tRel.dtheta));

      this._rpeTransSqSum += transErrM * transErrM;
      this._rpeRotSqSum += rotErrRad * rotErrRad;
      this._rpeCount += 1;
    }

    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }

    return true;
  }

  getSnapshot({ mapper = null, navStack = null, loopClosure = null, ekfEnabled = true } = {}) {
    const n = this.samples.length;
    const ateOdomM = n > 0 ? Math.sqrt(this._odomSqErrSum / n) : 0;
    const ateEkfM = n > 0 ? Math.sqrt(this._ekfSqErrSum / n) : 0;
    const rpeTransM = this._rpeCount > 0 ? Math.sqrt(this._rpeTransSqSum / this._rpeCount) : 0;
    const rpeRotDeg = this._rpeCount > 0
      ? (Math.sqrt(this._rpeRotSqSum / this._rpeCount) * 180) / Math.PI
      : 0;

    const covStats = mapper ? mapper.getCoverageStats() : null;
    const coveragePct = covStats ? covStats.coverageRatio * 100 : 0;

    return {
      ateM: ekfEnabled ? ateEkfM : ateOdomM,
      ateEkfM,
      ateOdomM,
      rpeTransM,
      rpeRotDeg,
      coveragePct,
      scanHz: this.getScanHz(),
      loopClosures: loopClosure ? loopClosure.closureCount : 0,
      replans: navStack ? navStack.replanCount : 0,
      navState: navStack ? navStack.state : 'IDLE',
      sampleCount: n
    };
  }
}

export function runReplayBenchmark({
  EKFEstimator,
  LidarSensor,
  steps = 180,
  numRays = 90,
  encoderBias = 0.05,
  rangeNoiseSigmaPx = 1.0,
  seed = 42
}) {
  const ROOM_W = 600;
  const ROOM_H = 400;
  const env = {
    walls: makeBoxWalls(0, 0, ROOM_W, ROOM_H),
    dynamicObstacles: [],
    dynamicHumans: []
  };

  const lidar = new LidarSensor({
    numRays,
    scanHz: 20,
    minRange: 12,
    maxRange: 1000,
    fovDeg: 360,
    sigmaBase: rangeNoiseSigmaPx,
    sigmaPerPx: 0,
    grazingMaxDropProb: 0,
    randomMissRate: 0,
    seed
  });

  const vTrue = 300 / steps;
  const vOdom = vTrue * (1 + encoderBias);

  const truePose = { x: 150, y: 200, theta: 0 };
  const rawOdom = { x: 150, y: 200, theta: 0 };

  const ekf = new EKFEstimator();
  ekf.init(150, 200, 0);

  const initScan = lidar.scan(truePose, env, 0);
  ekf.update(initScan, null);

  let odomSqSum = 0;
  let ekfSqSum = 0;
  const series = {
    distanceM: [0],
    odomErrorM: [0],
    ekfErrorM: [0]
  };
  const recordStride = Math.max(1, Math.floor(steps / 15));

  for (let step = 1; step <= steps; step++) {
    truePose.x += vTrue;
    rawOdom.x += vOdom;

    ekf.predict(vOdom, 0, 1);
    const scan = lidar.scan(truePose, env, step / 60);
    ekf.update(scan, null);

    const oErrM = Math.hypot(rawOdom.x - truePose.x, rawOdom.y - truePose.y) / PX_PER_M;
    const eErrM = Math.hypot(ekf.state[0] - truePose.x, ekf.state[1] - truePose.y) / PX_PER_M;

    odomSqSum += oErrM * oErrM;
    ekfSqSum += eErrM * eErrM;

    if (step % recordStride === 0 || step === steps) {
      series.distanceM.push(+((step * vTrue) / PX_PER_M).toFixed(2));
      series.odomErrorM.push(+oErrM.toFixed(4));
      series.ekfErrorM.push(+eErrM.toFixed(4));
    }
  }

  const odomRmseM = Math.sqrt(odomSqSum / steps);
  const ekfRmseM = Math.sqrt(ekfSqSum / steps);
  const odomFinalErrM = Math.hypot(rawOdom.x - truePose.x, rawOdom.y - truePose.y) / PX_PER_M;
  const ekfFinalErrM = Math.hypot(ekf.state[0] - truePose.x, ekf.state[1] - truePose.y) / PX_PER_M;
  const reductionPct = odomRmseM > 1e-6 ? (1 - ekfRmseM / odomRmseM) * 100 : 0;

  return {
    seed,
    steps,
    distanceM: 3.0,
    encoderBiasPct: encoderBias * 100,
    odomRmseM,
    ekfRmseM,
    odomFinalErrM,
    ekfFinalErrM,
    reductionPct,
    landmarksLocked: ekf.landmarks.length,
    series,
    summaryText:
      `3.0m Replay (seed ${seed}, +${(encoderBias * 100).toFixed(0)}% bias) — ` +
      `Raw Odom RMSE: ${odomRmseM.toFixed(4)} m | ` +
      `EKF RMSE: ${ekfRmseM.toFixed(4)} m (−${reductionPct.toFixed(1)}%, ${ekf.landmarks.length} corners)`
  };
}

export function exportTrajectoryCSV(samples) {
  const lines = ['t,true_x,true_y,true_theta,odom_x,odom_y,ekf_x,ekf_y'];
  if (Array.isArray(samples)) {
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      lines.push(
        [
          s.t.toFixed(3),
          (s.trueX / PX_PER_M).toFixed(4),
          (s.trueY / PX_PER_M).toFixed(4),
          s.trueTheta.toFixed(4),
          (s.odomX / PX_PER_M).toFixed(4),
          (s.odomY / PX_PER_M).toFixed(4),
          (s.ekfX / PX_PER_M).toFixed(4),
          (s.ekfY / PX_PER_M).toFixed(4)
        ].join(',')
      );
    }
  }
  return {
    filename: 'vectrasim_trajectory.csv',
    mimeType: 'text/csv;charset=utf-8',
    text: lines.join('\n') + '\n'
  };
}

export function exportRosMapPGM(mapper, opts = {}) {
  const baseName = String(opts.baseName ?? 'vectrasim_map').replace(/[^a-zA-Z0-9_-]/g, '_');
  const cols = mapper.cols;
  const rows = mapper.rows;
  const resolutionM = mapper.resolution / PX_PER_M;

  const headerStr = `P5\n# VectraSim ROS 2 Occupancy Grid\n${cols} ${rows}\n255\n`;
  const headerBytes = new Uint8Array(headerStr.length);
  for (let i = 0; i < headerStr.length; i++) {
    headerBytes[i] = headerStr.charCodeAt(i) & 0xff;
  }

  const pgmBytes = new Uint8Array(headerBytes.length + cols * rows);
  pgmBytes.set(headerBytes, 0);

  let offset = headerBytes.length;
  for (let r = rows - 1; r >= 0; r--) {
    const rowOff = r * cols;
    for (let c = 0; c < cols; c++) {
      const l = mapper.logOdds[rowOff + c];
      let val = 205;
      if (l >= mapper.occThreshold) val = 0;
      else if (l <= mapper.freeThreshold) val = 254;
      pgmBytes[offset++] = val;
    }
  }

  const pgmFilename = `${baseName}.pgm`;
  const yamlFilename = `${baseName}.yaml`;
  const yamlText = [
    `image: ${pgmFilename}`,
    `mode: trinary`,
    `resolution: ${resolutionM.toFixed(4)}`,
    `origin: [0.000, 0.000, 0.000]`,
    `negate: 0`,
    `occupied_thresh: 0.65`,
    `free_thresh: 0.196`,
    ``
  ].join('\n');

  return {
    pgmFilename,
    pgmBytes,
    pgmMimeType: 'image/x-portable-graymap',
    yamlFilename,
    yamlText,
    yamlMimeType: 'text/yaml;charset=utf-8'
  };
}

export function exportMapPNG(mapper, layers = { occupancy: true, costmap: true, unknownFog: true }, filename = 'vectrasim_map.png') {
  const rgba = new Uint8ClampedArray(mapper.size * 4);
  mapper.renderToRGBA(rgba, layers);

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = mapper.cols;
    canvas.height = mapper.rows;
    const ctx = canvas.getContext('2d');
    const imgData = new ImageData(rgba, mapper.cols, mapper.rows);
    ctx.putImageData(imgData, 0, 0);
    return {
      filename,
      mimeType: 'image/png',
      width: mapper.cols,
      height: mapper.rows,
      dataUrl: canvas.toDataURL('image/png'),
      rgba
    };
  }

  return {
    filename,
    mimeType: 'image/png',
    width: mapper.cols,
    height: mapper.rows,
    dataUrl: null,
    rgba
  };
}

export function triggerDownload(content, filename, mimeType = 'application/octet-stream') {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function triggerDataUrlDownload(dataUrl, filename) {
  if (typeof document === 'undefined' || !dataUrl) return false;
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return true;
}

export const ENVIRONMENT_PRESETS = {
  open: {
    id: 'open',
    name: 'Open Room',
    description: 'Clean 6m x 4m calibration bay for EKF & replay testing.',
    widthPx: 600,
    heightPx: 400,
    startPose: { x: 150, y: 200, theta: 0 },
    walls: [
      ...makeBoxWalls(20, 20, 580, 380)
    ],
    dynamicObstacles: [],
    dynamicHumans: []
  },

  office: {
    id: 'office',
    name: 'Office Suite',
    description: 'Multi-room office floorplan with doorways, partitions, and walking staff.',
    widthPx: 900,
    heightPx: 600,
    startPose: { x: 130, y: 300, theta: 0 },
    walls: [
      ...makeBoxWalls(20, 20, 880, 580),
      { x1: 310, y1: 20, x2: 310, y2: 225 },
      { x1: 310, y1: 355, x2: 310, y2: 580 },
      { x1: 600, y1: 20, x2: 600, y2: 140 },
      { x1: 600, y1: 255, x2: 600, y2: 375 },
      { x1: 600, y1: 485, x2: 600, y2: 580 },
      { x1: 600, y1: 310, x2: 880, y2: 310 },
      ...makeBoxWalls(410, 250, 505, 340)
    ],
    dynamicObstacles: [
      { id: 'door-1', x: 310, y: 290, w: 12, h: 90, angle: 0, active: false }
    ],
    dynamicHumans: [
      { id: 'human-1', x: 455, y: 140, radius: 15, vx: 32, vy: 0, minX: 355, maxX: 555, active: true }
    ]
  },

  warehouse: {
    id: 'warehouse',
    name: 'Warehouse Aisles',
    description: '10m x 6.8m high-bay racking aisles with pallet staging and cross-aisle traffic.',
    widthPx: 1000,
    heightPx: 680,
    startPose: { x: 120, y: 340, theta: 0 },
    walls: [
      ...makeBoxWalls(20, 20, 980, 660),
      ...makeBoxWalls(240, 120, 440, 210),
      ...makeBoxWalls(240, 470, 440, 560),
      ...makeBoxWalls(560, 120, 760, 210),
      ...makeBoxWalls(560, 470, 760, 560),
      ...makeBoxWalls(480, 310, 520, 370)
    ],
    dynamicObstacles: [
      { id: 'cart-1', x: 860, y: 340, w: 46, h: 32, angle: 0, active: true }
    ],
    dynamicHumans: [
      { id: 'worker-1', x: 500, y: 150, radius: 16, vx: 0, vy: 34, minY: 95, maxY: 270, active: true }
    ]
  },

  maze: {
    id: 'maze',
    name: 'Exploration Maze',
    description: 'Branching corridors designed for Yamauchi frontier exploration & recovery tests.',
    widthPx: 840,
    heightPx: 600,
    startPose: { x: 100, y: 100, theta: 0 },
    walls: [
      ...makeBoxWalls(20, 20, 820, 580),
      { x1: 20, y1: 190, x2: 240, y2: 190 },
      { x1: 240, y1: 190, x2: 240, y2: 430 },
      { x1: 380, y1: 20, x2: 380, y2: 320 },
      { x1: 380, y1: 450, x2: 380, y2: 580 },
      { x1: 530, y1: 150, x2: 530, y2: 460 },
      { x1: 530, y1: 150, x2: 700, y2: 150 },
      { x1: 680, y1: 300, x2: 820, y2: 300 },
      { x1: 530, y1: 460, x2: 700, y2: 460 }
    ],
    dynamicObstacles: [],
    dynamicHumans: []
  },

  corridor_loop: {
    id: 'corridor_loop',
    name: 'Corridor Loop',
    description: 'Closed 8.6m x 6.2m racetrack with asymmetric alcoves engineered to trigger loop closure.',
    widthPx: 860,
    heightPx: 620,
    startPose: { x: 160, y: 110, theta: 0 },
    loopWaypoints: [
      { x: 710, y: 110 },
      { x: 750, y: 310 },
      { x: 710, y: 510 },
      { x: 160, y: 510 },
      { x: 110, y: 310 },
      { x: 170, y: 110 }
    ],
    walls: [
      { x1: 20, y1: 20, x2: 280, y2: 20 },
      { x1: 280, y1: 20, x2: 280, y2: 58 },
      { x1: 280, y1: 58, x2: 360, y2: 58 },
      { x1: 360, y1: 58, x2: 360, y2: 20 },
      { x1: 360, y1: 20, x2: 840, y2: 20 },
      { x1: 840, y1: 20, x2: 840, y2: 600 },
      { x1: 840, y1: 600, x2: 560, y2: 600 },
      { x1: 560, y1: 600, x2: 560, y2: 558 },
      { x1: 560, y1: 558, x2: 470, y2: 558 },
      { x1: 470, y1: 558, x2: 470, y2: 600 },
      { x1: 470, y1: 600, x2: 20, y2: 600 },
      { x1: 20, y1: 600, x2: 20, y2: 20 },

      { x1: 200, y1: 195, x2: 500, y2: 195 },
      { x1: 500, y1: 195, x2: 500, y2: 235 },
      { x1: 500, y1: 235, x2: 660, y2: 235 },
      { x1: 660, y1: 235, x2: 660, y2: 425 },
      { x1: 660, y1: 425, x2: 260, y2: 425 },
      { x1: 260, y1: 425, x2: 260, y2: 375 },
      { x1: 260, y1: 375, x2: 200, y2: 375 },
      { x1: 200, y1: 375, x2: 200, y2: 195 },

      ...makeBoxWalls(65, 62, 102, 100)
    ],
    dynamicObstacles: [],
    dynamicHumans: []
  }
};

export function getEnvironmentPreset(id) {
  const key = ENVIRONMENT_PRESETS[id] ? id : 'corridor_loop';
  return JSON.parse(JSON.stringify(ENVIRONMENT_PRESETS[key]));
}

export function listEnvironmentPresets() {
  return Object.values(ENVIRONMENT_PRESETS).map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    widthPx: p.widthPx,
    heightPx: p.heightPx
  }));
}

export function exportEnvironmentJSON(env) {
  const payload = {
    schema: 'vectrasim-env/v1',
    id: String(env.id ?? 'custom'),
    name: String(env.name ?? 'Custom Environment'),
    widthPx: Number(env.widthPx ?? 800),
    heightPx: Number(env.heightPx ?? 600),
    startPose: {
      x: Number(env.startPose?.x ?? 150),
      y: Number(env.startPose?.y ?? 200),
      theta: Number(env.startPose?.theta ?? 0)
    },
    walls: Array.isArray(env.walls)
      ? env.walls.map((w) => ({
          x1: Number(w.x1),
          y1: Number(w.y1),
          x2: Number(w.x2),
          y2: Number(w.y2)
        }))
      : [],
    dynamicObstacles: Array.isArray(env.dynamicObstacles) ? env.dynamicObstacles : [],
    dynamicHumans: Array.isArray(env.dynamicHumans) ? env.dynamicHumans : [],
    loopWaypoints: Array.isArray(env.loopWaypoints) ? env.loopWaypoints : []
  };

  return {
    filename: `vectrasim_${payload.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`,
    mimeType: 'application/json;charset=utf-8',
    text: JSON.stringify(payload, null, 2) + '\n'
  };
}

export function importEnvironmentJSON(jsonText) {
  const parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid environment JSON: root must be an object.');
  }
  if (!Array.isArray(parsed.walls) || parsed.walls.length < 3) {
    throw new Error('Invalid environment JSON: must contain at least 3 wall segments.');
  }

  const widthPx = Number(parsed.widthPx);
  const heightPx = Number(parsed.heightPx);
  if (!Number.isFinite(widthPx) || widthPx < 200 || !Number.isFinite(heightPx) || heightPx < 200) {
    throw new Error('Invalid environment JSON: widthPx and heightPx must be >= 200.');
  }

  const walls = [];
  for (let i = 0; i < parsed.walls.length; i++) {
    const w = parsed.walls[i];
    if (!w || !Number.isFinite(w.x1) || !Number.isFinite(w.y1) || !Number.isFinite(w.x2) || !Number.isFinite(w.y2)) {
      throw new Error(`Invalid wall segment at index ${i}.`);
    }
    walls.push({ x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 });
  }

  const sp = parsed.startPose || {};
  return {
    id: String(parsed.id ?? 'custom'),
    name: String(parsed.name ?? 'Imported Map'),
    description: String(parsed.description ?? 'Imported custom JSON environment'),
    widthPx,
    heightPx,
    startPose: {
      x: Number.isFinite(sp.x) ? sp.x : widthPx * 0.25,
      y: Number.isFinite(sp.y) ? sp.y : heightPx * 0.5,
      theta: Number.isFinite(sp.theta) ? wrapAngle(sp.theta) : 0
    },
    walls,
    dynamicObstacles: Array.isArray(parsed.dynamicObstacles) ? parsed.dynamicObstacles : [],
    dynamicHumans: Array.isArray(parsed.dynamicHumans) ? parsed.dynamicHumans : [],
    loopWaypoints: Array.isArray(parsed.loopWaypoints) ? parsed.loopWaypoints : []
  };
}
