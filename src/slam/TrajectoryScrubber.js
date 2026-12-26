// src/slam/TrajectoryScrubber.js
// Zero-dependency trajectory CSV & live-buffer scrubber for VectraSim SLAM Studio.
// Supports both 8-col and 10-col exportTrajectoryCSV() headers + metricsTracker.samples.
// Renders strictly with textContent (zero innerHTML).

const STYLE_ID = 'vectrasim-traj-scrubber-styles';
const RAD2DEG = 180 / Math.PI;

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .vts-card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px;
      border-radius: 8px;
      background: #0d131d;
      border: 1px solid rgba(148, 163, 184, 0.18);
      color: #f1f5f9;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
    }
    .vts-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .vts-title {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #94a3b8;
    }
    .vts-badge {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(148, 163, 184, 0.12);
      border: 1px solid rgba(148, 163, 184, 0.22);
      color: #94a3b8;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .vts-card.is-scrubbing .vts-badge {
      background: rgba(16, 185, 129, 0.16);
      border-color: rgba(16, 185, 129, 0.50);
      color: #6ee7b7;
    }
    .vts-btn-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }
    .vts-btn {
      appearance: none;
      height: 30px;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid rgba(148, 163, 184, 0.20);
      background: #141d2b;
      color: #cbd5e1;
      font-family: 'Inter', system-ui, sans-serif;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .vts-btn:hover:not(:disabled) {
      background: #1c283b;
      border-color: rgba(148, 163, 184, 0.34);
      color: #f1f5f9;
    }
    .vts-btn:disabled {
      opacity: 0.42;
      cursor: not-allowed;
    }
    .vts-btn--accent {
      background: rgba(16, 185, 129, 0.16);
      border-color: rgba(16, 185, 129, 0.65);
      color: #ecfdf5;
      font-weight: 600;
    }
    .vts-drawer {
      display: none;
      flex-direction: column;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid rgba(148, 163, 184, 0.14);
    }
    .vts-card.is-scrubbing .vts-drawer {
      display: flex;
    }
    .vts-transport {
      display: grid;
      grid-template-columns: 64px minmax(0, 1fr) 54px;
      align-items: center;
      gap: 6px;
    }
    .vts-range {
      width: 100%;
      margin: 0;
      accent-color: #10b981;
      cursor: pointer;
    }
    .vts-time-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10px;
      color: #8392a6;
      font-variant-numeric: tabular-nums;
    }
    .vts-time-row strong {
      color: #f1f5f9;
      font-weight: 600;
    }
    .vts-poses {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10px;
      font-variant-numeric: tabular-nums;
    }
    .vts-pose-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 7px;
      border-radius: 5px;
      background: #080d14;
      border: 1px solid rgba(148, 163, 184, 0.12);
    }
    .vts-tag {
      font-weight: 600;
      font-size: 9.5px;
      letter-spacing: 0.04em;
    }
    .vts-err-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 5px;
    }
    .vts-err-box {
      padding: 5px 7px;
      border-radius: 5px;
      background: #141d2b;
      border: 1px solid rgba(148, 163, 184, 0.14);
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-variant-numeric: tabular-nums;
    }
    .vts-err-lbl {
      display: block;
      font-size: 9px;
      text-transform: uppercase;
      color: #8392a6;
      margin-bottom: 2px;
    }
    .vts-err-val {
      display: block;
      font-size: 12px;
      font-weight: 600;
    }
    .vts-status {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10px;
      color: #8392a6;
      min-height: 14px;
    }
  `;
  document.head.appendChild(style);
}

function normKey(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function parseTrajectoryCSV(csvText, pxPerMeter = 100) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (lines.length < 2) {
    throw new Error('CSV must contain a header row and at least one trajectory sample.');
  }

  const headers = lines[0].split(',').map(normKey);
  const idxOf = (...aliases) => {
    for (const a of aliases) {
      const idx = headers.indexOf(a);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const iT = idxOf('t', 'time', 'timestamp');
  const iTX = idxOf('truex', 'gtx');
  const iTY = idxOf('truey', 'gty');
  const iTTh = idxOf('truetheta', 'trueyaw', 'gttheta');
  const iOX = idxOf('odomx');
  const iOY = idxOf('odomy');
  const iOTh = idxOf('odomtheta', 'odomyaw');
  const iEX = idxOf('ekfx', 'estx');
  const iEY = idxOf('ekfy', 'esty');
  const iETh = idxOf('ekftheta', 'ekfyaw', 'esttheta');

  if (iT === -1 || iTX === -1 || iTY === -1 || iOX === -1 || iOY === -1 || iEX === -1 || iEY === -1) {
    throw new Error('CSV header missing required columns (t, true_x/trueX, odom_x/odomX, ekf_x/ekfX).');
  }

  const frames = [];
  for (let r = 1; r < lines.length; r++) {
    const cols = lines[r].split(',');
    const t = Number(cols[iT]);
    const trueXM = Number(cols[iTX]);
    const trueYM = Number(cols[iTY]);
    const trueTheta = iTTh !== -1 ? Number(cols[iTTh]) : 0;
    const odomXM = Number(cols[iOX]);
    const odomYM = Number(cols[iOY]);
    const odomTheta = iOTh !== -1 && Number.isFinite(Number(cols[iOTh])) ? Number(cols[iOTh]) : null;
    const ekfXM = Number(cols[iEX]);
    const ekfYM = Number(cols[iEY]);
    const ekfTheta = iETh !== -1 && Number.isFinite(Number(cols[iETh])) ? Number(cols[iETh]) : null;

    if (![t, trueXM, trueYM, odomXM, odomYM, ekfXM, ekfYM].every(Number.isFinite)) continue;

    frames.push({
      t,
      trueXM,
      trueYM,
      trueTheta: Number.isFinite(trueTheta) ? trueTheta : 0,
      odomXM,
      odomYM,
      odomTheta,
      ekfXM,
      ekfYM,
      ekfTheta,
      truePx: { x: trueXM * pxPerMeter, y: trueYM * pxPerMeter, theta: Number.isFinite(trueTheta) ? trueTheta : 0 },
      odomPx: { x: odomXM * pxPerMeter, y: odomYM * pxPerMeter, theta: odomTheta ?? 0 },
      ekfPx: { x: ekfXM * pxPerMeter, y: ekfYM * pxPerMeter, theta: ekfTheta ?? 0 },
      odomErrM: Math.hypot(odomXM - trueXM, odomYM - trueYM),
      ekfErrM: Math.hypot(ekfXM - trueXM, ekfYM - trueYM)
    });
  }

  if (frames.length === 0) {
    throw new Error('No valid numeric rows found in trajectory CSV.');
  }
  return frames;
}

function normalizeLiveSamples(samples, pxPerMeter = 100) {
  if (!Array.isArray(samples) || samples.length === 0) return [];
  const out = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (!s) continue;
    const t = Number(s.t);
    const trueXM = Number(s.trueX) / pxPerMeter;
    const trueYM = Number(s.trueY) / pxPerMeter;
    const trueTheta = Number(s.trueTheta) || 0;
    const odomXM = Number(s.odomX) / pxPerMeter;
    const odomYM = Number(s.odomY) / pxPerMeter;
    const odomTheta = Number.isFinite(Number(s.odomTheta)) ? Number(s.odomTheta) : null;
    const ekfXM = Number(s.ekfX) / pxPerMeter;
    const ekfYM = Number(s.ekfY) / pxPerMeter;
    const ekfTheta = Number.isFinite(Number(s.ekfTheta)) ? Number(s.ekfTheta) : null;

    if (![t, trueXM, trueYM, odomXM, odomYM, ekfXM, ekfYM].every(Number.isFinite)) continue;

    out.push({
      t,
      trueXM,
      trueYM,
      trueTheta,
      odomXM,
      odomYM,
      odomTheta,
      ekfXM,
      ekfYM,
      ekfTheta,
      truePx: { x: Number(s.trueX), y: Number(s.trueY), theta: trueTheta },
      odomPx: { x: Number(s.odomX), y: Number(s.odomY), theta: odomTheta ?? 0 },
      ekfPx: { x: Number(s.ekfX), y: Number(s.ekfY), theta: ekfTheta ?? 0 },
      odomErrM: Math.hypot(odomXM - trueXM, odomYM - trueYM),
      ekfErrM: Math.hypot(ekfXM - trueXM, ekfYM - trueYM)
    });
  }
  return out;
}

function fmtPoseText(xM, yM, thetaRad) {
  const thStr = thetaRad !== null && Number.isFinite(thetaRad)
    ? `${(thetaRad * RAD2DEG).toFixed(0)}°`
    : '—';
  return `${xM.toFixed(2)}, ${yM.toFixed(2)}, ${thStr}`;
}

export function createTrajectoryScrubber(container, opts = {}) {
  if (!container) throw new Error('createTrajectoryScrubber: container element is required.');
  injectStyles();

  const pxPerMeter = Number(opts.pxPerMeter ?? 100);
  const getLiveSamples = typeof opts.getLiveSamples === 'function' ? opts.getLiveSamples : () => [];
  const onScrub = typeof opts.onScrub === 'function' ? opts.onScrub : null;
  const onActiveChange = typeof opts.onActiveChange === 'function' ? opts.onActiveChange : null;

  let frames = [];
  let frameIdx = 0;
  let active = false;
  let playing = false;
  let rafId = null;
  let lastTickMs = 0;
  let playSimT = 0;

  const card = document.createElement('section');
  card.className = 'vts-card';
  card.setAttribute('aria-label', 'Trajectory Replay Scrubber');

  const head = document.createElement('div');
  head.className = 'vts-head';
  const titleEl = document.createElement('span');
  titleEl.className = 'vts-title';
  titleEl.textContent = 'Trajectory Scrubber';
  const badgeEl = document.createElement('span');
  badgeEl.className = 'vts-badge';
  badgeEl.textContent = 'LIVE MODE';
  head.append(titleEl, badgeEl);

  const loadRow = document.createElement('div');
  loadRow.className = 'vts-btn-row';

  const btnLive = document.createElement('button');
  btnLive.type = 'button';
  btnLive.className = 'vts-btn';
  btnLive.textContent = 'Load Live Buffer';

  const btnCsv = document.createElement('button');
  btnCsv.type = 'button';
  btnCsv.className = 'vts-btn';
  btnCsv.textContent = 'Load CSV';

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.csv,text/csv';
  fileInput.hidden = true;

  loadRow.append(btnLive, btnCsv, fileInput);

  const statusEl = document.createElement('div');
  statusEl.className = 'vts-status';
  statusEl.textContent = 'Load live samples or exported CSV to scrub frames.';

  const drawer = document.createElement('div');
  drawer.className = 'vts-drawer';

  const transport = document.createElement('div');
  transport.className = 'vts-transport';

  const btnPlay = document.createElement('button');
  btnPlay.type = 'button';
  btnPlay.className = 'vts-btn vts-btn--accent';
  btnPlay.textContent = 'Play';

  const rangeEl = document.createElement('input');
  rangeEl.type = 'range';
  rangeEl.className = 'vts-range';
  rangeEl.min = '0';
  rangeEl.max = '0';
  rangeEl.step = '1';
  rangeEl.value = '0';
  rangeEl.setAttribute('aria-label', 'Scrub trajectory frame');

  const btnClose = document.createElement('button');
  btnClose.type = 'button';
  btnClose.className = 'vts-btn';
  btnClose.textContent = 'Close';
  btnClose.title = 'Exit scrubber and return to live simulation';

  transport.append(btnPlay, rangeEl, btnClose);

  const timeRow = document.createElement('div');
  timeRow.className = 'vts-time-row';
  const timeWrap = document.createElement('span');
  const timeLbl = document.createTextNode('t = ');
  const timeVal = document.createElement('strong');
  timeVal.textContent = '0.00 s';
  timeWrap.append(timeLbl, timeVal);
  const frameVal = document.createElement('span');
  frameVal.textContent = '0 / 0';
  timeRow.append(timeWrap, frameVal);

  const posesWrap = document.createElement('div');
  posesWrap.className = 'vts-poses';

  const makePoseRow = (label, color) => {
    const row = document.createElement('div');
    row.className = 'vts-pose-row';
    const tag = document.createElement('span');
    tag.className = 'vts-tag';
    tag.style.color = color;
    tag.textContent = label;
    const val = document.createElement('span');
    val.textContent = '0.00, 0.00, 0°';
    row.append(tag, val);
    posesWrap.appendChild(row);
    return val;
  };

  const valTrue = makePoseRow('TRUE', '#f1f5f9');
  const valOdom = makePoseRow('ODOM', '#f59e0b');
  const valEkf = makePoseRow('EKF', '#10b981');

  const errGrid = document.createElement('div');
  errGrid.className = 'vts-err-grid';

  const makeErrBox = (label, color) => {
    const box = document.createElement('div');
    box.className = 'vts-err-box';
    const lbl = document.createElement('span');
    lbl.className = 'vts-err-lbl';
    lbl.textContent = label;
    const val = document.createElement('span');
    val.className = 'vts-err-val';
    val.style.color = color;
    val.textContent = '0.0 cm';
    box.append(lbl, val);
    errGrid.appendChild(box);
    return val;
  };

  const errOdomEl = makeErrBox('Odom Err', '#f59e0b');
  const errEkfEl = makeErrBox('EKF Err', '#10b981');

  drawer.append(transport, timeRow, posesWrap, errGrid);
  card.append(head, loadRow, statusEl, drawer);
  container.appendChild(card);

  function stopPlayback() {
    playing = false;
    btnPlay.textContent = 'Play';
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function renderFrame(idx) {
    if (!frames.length) return;
    frameIdx = Math.max(0, Math.min(frames.length - 1, Math.round(idx)));
    const f = frames[frameIdx];

    rangeEl.value = String(frameIdx);
    timeVal.textContent = `${f.t.toFixed(2)} s`;
    frameVal.textContent = `${frameIdx + 1} / ${frames.length}`;

    valTrue.textContent = fmtPoseText(f.trueXM, f.trueYM, f.trueTheta);
    valOdom.textContent = fmtPoseText(f.odomXM, f.odomYM, f.odomTheta);
    valEkf.textContent = fmtPoseText(f.ekfXM, f.ekfYM, f.ekfTheta);

    errOdomEl.textContent = `${(f.odomErrM * 100).toFixed(1)} cm`;
    errEkfEl.textContent = `${(f.ekfErrM * 100).toFixed(1)} cm`;

    if (onScrub) onScrub(f);
  }

  function enterScrub(loadedFrames, sourceLabel) {
    stopPlayback();
    frames = loadedFrames;
    rangeEl.max = String(Math.max(0, frames.length - 1));
    const wasActive = active;
    active = true;
    card.classList.add('is-scrubbing');
    badgeEl.textContent = `SCRUB · ${frames.length}f`;
    statusEl.textContent = `Loaded ${sourceLabel} (${frames[0].t.toFixed(1)}s–${frames[frames.length - 1].t.toFixed(1)}s).`;
    if (!wasActive && onActiveChange) onActiveChange(true);
    renderFrame(frames.length - 1);
  }

  function exitScrub() {
    stopPlayback();
    if (!active) return;
    active = false;
    card.classList.remove('is-scrubbing');
    badgeEl.textContent = 'LIVE MODE';
    statusEl.textContent = 'Returned to live simulation.';
    if (onScrub) onScrub(null);
    if (onActiveChange) onActiveChange(false);
  }

  function stepPlayback(now) {
    if (!playing || !active || frames.length < 2) {
      stopPlayback();
      return;
    }
    const dt = Math.min(0.05, (now - lastTickMs) / 1000);
    lastTickMs = now;
    playSimT += dt;

    while (frameIdx < frames.length - 1 && frames[frameIdx + 1].t <= playSimT) {
      frameIdx += 1;
    }
    renderFrame(frameIdx);

    if (frameIdx >= frames.length - 1) {
      stopPlayback();
      return;
    }
    rafId = requestAnimationFrame(stepPlayback);
  }

  function togglePlay() {
    if (!active || frames.length < 2) return;
    if (playing) {
      stopPlayback();
      return;
    }
    if (frameIdx >= frames.length - 1) {
      frameIdx = 0;
      renderFrame(0);
    }
    playing = true;
    btnPlay.textContent = 'Pause';
    playSimT = frames[frameIdx].t;
    lastTickMs = performance.now();
    rafId = requestAnimationFrame(stepPlayback);
  }

  function loadLiveSamples(rawSamples) {
    const parsed = normalizeLiveSamples(rawSamples, pxPerMeter);
    if (parsed.length === 0) {
      statusEl.textContent = 'Live buffer is empty — drive or run a demo first.';
      return false;
    }
    enterScrub(parsed, 'live buffer');
    return true;
  }

  function loadCSV(csvText, fileName = 'CSV') {
    try {
      const parsed = parseTrajectoryCSV(csvText, pxPerMeter);
      enterScrub(parsed, fileName);
      return true;
    } catch (err) {
      statusEl.textContent = `CSV error: ${err.message}`;
      return false;
    }
  }

  btnLive.addEventListener('click', () => loadLiveSamples(getLiveSamples()));
  btnCsv.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      loadCSV(text, file.name);
    } catch (err) {
      statusEl.textContent = `Read error: ${err.message}`;
    } finally {
      fileInput.value = '';
    }
  });

  btnPlay.addEventListener('click', togglePlay);
  btnClose.addEventListener('click', exitScrub);
  rangeEl.addEventListener('input', () => {
    stopPlayback();
    renderFrame(Number(rangeEl.value));
  });

  return {
    el: card,
    loadCSV,
    loadLiveSamples,
    setFrame: renderFrame,
    exitScrub,
    isActive: () => active,
    destroy() {
      exitScrub();
      if (card.parentNode) card.parentNode.removeChild(card);
    }
  };
}
