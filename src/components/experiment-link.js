// src/components/experiment-link.js
// Zero-dependency experiment deep-linking, clipboard share, and 8s muted WebM recorder
// for VectraSim simulators (NEXUS, SLAM, HIVE). Supports dark studio & NEXUS body.day-mode.

const STYLE_ID = 'vectrasim-exp-link-styles';

const ALLOWLIST = Object.freeze({
  preset: new Set(['corridor_loop', 'office', 'warehouse', 'maze', 'open']),
  demo: new Set(['loop', 'explore', 'replay', 'pick']),
  obj: new Set(['box', 'canister', 'gear']),
  cam: new Set([
    'follow', 'orbit', 'top', 'firstPerson',
    '3q', 'side', 'wrist',
    'chase', 'free', 'sensor', 'fleet', 'amr', 'rack'
  ]),
  strategy: new Set(['nearest', 'battery', 'priority', 'auction']),
  orders: new Set(['normal', 'urgent']),
  speed: new Set([0.5, 1, 2])
});

const CAM_ALIASES = Object.freeze({
  firstperson: 'firstPerson',
  'top-down': 'top',
  topdown: 'top',
  '3/4': '3q',
  threequarter: '3q'
});

const DEFAULT_VALUES = Object.freeze({
  preset: 'open',
  demo: null,
  obj: 'box',
  cam: '3q',
  strategy: 'nearest',
  orders: 'normal',
  speed: 1
});

const PARAM_ORDER = ['preset', 'obj', 'strategy', 'orders', 'demo', 'cam', 'speed'];

function normalizeSingleParam(key, rawValue) {
  if (rawValue === null || rawValue === undefined) return null;
  const str = String(rawValue).trim();
  if (!str) return null;

  if (key === 'speed') {
    const num = Number(str);
    return ALLOWLIST.speed.has(num) ? num : null;
  }

  const lower = str.toLowerCase();
  if (key === 'cam') {
    const mapped = CAM_ALIASES[lower] || (lower === 'firstperson' ? 'firstPerson' : lower);
    return ALLOWLIST.cam.has(mapped) ? mapped : null;
  }

  const allowed = ALLOWLIST[key];
  if (!allowed) return null;
  return allowed.has(lower) ? lower : null;
}

export function parseExperimentParams(search = (typeof window !== 'undefined' ? window.location.search : '')) {
  const out = Object.create(null);
  if (!search || typeof search !== 'string') return {};

  let sp;
  try {
    sp = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  } catch (_) {
    return {};
  }

  for (let i = 0; i < PARAM_ORDER.length; i++) {
    const key = PARAM_ORDER[i];
    if (!sp.has(key)) continue;
    const valid = normalizeSingleParam(key, sp.get(key));
    if (valid !== null) {
      out[key] = valid;
    }
  }

  return { ...out };
}

export function buildExperimentURL(basePath, params = {}, defaults = DEFAULT_VALUES) {
  const mergedDefaults = { ...DEFAULT_VALUES, ...(defaults || {}) };
  const query = new URLSearchParams();

  if (params && typeof params === 'object') {
    for (let i = 0; i < PARAM_ORDER.length; i++) {
      const key = PARAM_ORDER[i];
      if (!Object.prototype.hasOwnProperty.call(params, key)) continue;
      const valid = normalizeSingleParam(key, params[key]);
      if (valid === null) continue;
      if (valid === mergedDefaults[key]) continue;
      query.set(key, String(valid));
    }
  }

  let base = basePath;
  if (!base && typeof window !== 'undefined') {
    base = `${window.location.origin}${window.location.pathname}`;
  }
  base = String(base || '').split('?')[0].split('#')[0];

  const qs = query.toString();
  return qs ? `${base}?${qs}` : base;
}

function injectStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .vel-bar {
      --vel-bg: rgba(13, 19, 29, 0.88);
      --vel-hover: #1c283b;
      --vel-border: rgba(148, 163, 184, 0.22);
      --vel-border-strong: rgba(148, 163, 184, 0.36);
      --vel-text: #cbd5e1;
      --vel-text-strong: #f1f5f9;
      --vel-accent: #10b981;
      --vel-accent-bg: rgba(16, 185, 129, 0.16);
      --vel-danger: #ef4444;
      --vel-danger-bg: rgba(239, 68, 68, 0.16);
      --vel-warn: #f59e0b;

      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
    }

    body.day-mode .vel-bar,
    .vel-bar[data-theme="light"] {
      --vel-bg: rgba(255, 255, 255, 0.90);
      --vel-hover: #edf2ef;
      --vel-border: #d5ddd9;
      --vel-border-strong: #9fb0a8;
      --vel-text: #2e3e38;
      --vel-text-strong: #16211e;
      --vel-accent: #09674e;
      --vel-accent-bg: rgba(9, 103, 78, 0.12);
      --vel-danger: #dc2626;
      --vel-danger-bg: rgba(220, 38, 38, 0.12);
      --vel-warn: #b45309;
    }

    .vel-pill {
      appearance: none;
      height: 30px;
      padding: 0 10px;
      border-radius: 999px;
      border: 1px solid var(--vel-border);
      background: var(--vel-bg);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      color: var(--vel-text);
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10.5px;
      font-weight: 500;
      line-height: 1;
      letter-spacing: 0.01em;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }

    .vel-pill:hover:not(:disabled) {
      background: var(--vel-hover);
      border-color: var(--vel-border-strong);
      color: var(--vel-text-strong);
    }

    .vel-pill:focus-visible {
      outline: 2px solid var(--vel-accent);
      outline-offset: 2px;
    }

    .vel-pill.is-success {
      background: var(--vel-accent-bg);
      border-color: var(--vel-accent);
      color: var(--vel-accent);
    }

    .vel-pill.is-recording {
      background: var(--vel-danger-bg);
      border-color: var(--vel-danger);
      color: var(--vel-danger);
    }

    .vel-pill.is-warn {
      border-color: var(--vel-warn);
      color: var(--vel-warn);
    }

    .vel-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--vel-danger);
      flex-shrink: 0;
    }

    @keyframes vel-blink {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.25; }
    }

    .vel-pill.is-recording .vel-dot {
      animation: vel-blink 0.9s ease-in-out infinite;
    }

    @media (max-width: 768px) {
      .vel-pill {
        height: 30px;
        padding: 0 8px;
        font-size: 10px;
      }
    }
  `;
  document.head.appendChild(style);
}

function createLinkIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p1.setAttribute('d', 'M6.8 9.2a3.2 3.2 0 0 0 4.5 0l1.8-1.8a3.2 3.2 0 0 0-4.5-4.5L7.4 4.1');
  const p2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p2.setAttribute('d', 'M9.2 6.8a3.2 3.2 0 0 0-4.5 0L2.9 8.6a3.2 3.2 0 0 0 4.5 4.5l1.2-1.2');
  svg.append(p1, p2);
  return svg;
}

function pickSupportedWebmMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  if (typeof MediaRecorder.isTypeSupported !== 'function') return 'video/webm';
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm'
  ];
  for (let i = 0; i < candidates.length; i++) {
    try {
      if (MediaRecorder.isTypeSupported(candidates[i])) return candidates[i];
    } catch (_) {}
  }
  return '';
}

async function copyTextSafe(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
}

export function mountShareAndRecordControls(container, {
  getParams = () => ({}),
  getCanvas = () => document.querySelector('canvas'),
  theme = 'dark',
  durationSec = 8,
  filePrefix = '',
  defaults = DEFAULT_VALUES
} = {}) {
  if (!container) throw new Error('mountShareAndRecordControls: container element is required.');
  injectStyles();

  const recDurationSec = Math.max(2, Math.min(30, Math.round(Number(durationSec) || 8)));

  const root = document.createElement('div');
  root.className = 'vel-bar';
  root.dataset.theme = theme === 'light' ? 'light' : 'dark';

  const shareBtn = document.createElement('button');
  shareBtn.type = 'button';
  shareBtn.className = 'vel-pill';
  shareBtn.title = 'Copy shareable experiment link';
  shareBtn.setAttribute('aria-label', 'Copy shareable experiment link');
  const shareLabel = document.createElement('span');
  shareLabel.textContent = 'Share Link';
  shareBtn.append(createLinkIcon(), shareLabel);

  const recBtn = document.createElement('button');
  recBtn.type = 'button';
  recBtn.className = 'vel-pill';
  recBtn.title = `Record a ${recDurationSec}-second muted WebM demo clip`;
  recBtn.setAttribute('aria-label', `Record ${recDurationSec} second WebM clip`);
  const recDot = document.createElement('span');
  recDot.className = 'vel-dot';
  recDot.setAttribute('aria-hidden', 'true');
  const recLabel = document.createElement('span');
  recLabel.textContent = `Record ${recDurationSec}s`;
  recBtn.append(recDot, recLabel);

  root.append(shareBtn, recBtn);
  container.appendChild(root);

  let shareResetTimer = null;
  let recResetTimer = null;
  let countdownInterval = null;
  let autoStopTimer = null;
  let activeRecorder = null;
  let activeStream = null;
  let isRecording = false;

  function flashButton(btn, labelEl, msg, cls, defaultText, ms = 1800) {
    btn.classList.remove('is-success', 'is-warn', 'is-recording');
    if (cls) btn.classList.add(cls);
    labelEl.textContent = msg;
    return setTimeout(() => {
      btn.classList.remove('is-success', 'is-warn');
      labelEl.textContent = defaultText;
    }, ms);
  }

  async function copyShareLink() {
    const params = typeof getParams === 'function' ? (getParams() || {}) : {};
    const url = buildExperimentURL(
      `${window.location.origin}${window.location.pathname}`,
      params,
      defaults
    );

    try {
      const rel = buildExperimentURL(window.location.pathname, params, defaults);
      window.history.replaceState(null, '', rel);
    } catch (_) {}

    const ok = await copyTextSafe(url);
    if (shareResetTimer) clearTimeout(shareResetTimer);
    shareResetTimer = flashButton(
      shareBtn,
      shareLabel,
      ok ? 'Copied' : 'Copy Failed',
      ok ? 'is-success' : 'is-warn',
      'Share Link',
      1800
    );
    return url;
  }

  function cleanupRecordingTimers() {
    if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
    if (autoStopTimer) { clearTimeout(autoStopTimer); autoStopTimer = null; }
    if (activeStream) {
      try { activeStream.getTracks().forEach((t) => t.stop()); } catch (_) {}
      activeStream = null;
    }
    activeRecorder = null;
    isRecording = false;
    recBtn.classList.remove('is-recording');
  }

  function stopRecording() {
    if (!isRecording || !activeRecorder) return;
    try {
      if (activeRecorder.state !== 'inactive') activeRecorder.stop();
    } catch (_) {
      cleanupRecordingTimers();
      recLabel.textContent = `Record ${recDurationSec}s`;
    }
  }

  function startRecording() {
    if (isRecording) {
      stopRecording();
      return;
    }

    const canvas = typeof getCanvas === 'function' ? getCanvas() : null;
    const mime = pickSupportedWebmMime();

    if (!canvas || typeof canvas.captureStream !== 'function' || mime === null) {
      if (recResetTimer) clearTimeout(recResetTimer);
      recBtn.title = 'WebM recording requires MediaRecorder & canvas.captureStream support.';
      recResetTimer = flashButton(
        recBtn,
        recLabel,
        'WebM Unsupported',
        'is-warn',
        `Record ${recDurationSec}s`,
        2600
      );
      return;
    }

    let stream;
    let recorder;
    try {
      stream = canvas.captureStream(30);
      const recOpts = mime ? { mimeType: mime, videoBitsPerSecond: 4_500_000 } : { videoBitsPerSecond: 4_500_000 };
      recorder = new MediaRecorder(stream, recOpts);
    } catch (_) {
      if (stream) {
        try { stream.getTracks().forEach((t) => t.stop()); } catch (__) {}
      }
      if (recResetTimer) clearTimeout(recResetTimer);
      recResetTimer = flashButton(
        recBtn,
        recLabel,
        'Rec Unavailable',
        'is-warn',
        `Record ${recDurationSec}s`,
        2600
      );
      return;
    }

    const chunks = [];
    activeStream = stream;
    activeRecorder = recorder;
    isRecording = true;

    if (recResetTimer) { clearTimeout(recResetTimer); recResetTimer = null; }
    recBtn.classList.remove('is-success', 'is-warn');
    recBtn.classList.add('is-recording');

    let remaining = recDurationSec;
    recLabel.textContent = `Rec ${remaining}s`;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    recorder.onerror = () => {
      cleanupRecordingTimers();
      recResetTimer = flashButton(
        recBtn,
        recLabel,
        'Rec Error',
        'is-warn',
        `Record ${recDurationSec}s`,
        2200
      );
    };

    recorder.onstop = () => {
      const actualMime = recorder.mimeType || mime || 'video/webm';
      cleanupRecordingTimers();

      if (chunks.length > 0) {
        const blob = new Blob(chunks, { type: actualMime });
        const pageSlug = filePrefix ||
          (window.location.pathname.split('/').pop() || 'vectrasim').replace(/\.html$/i, '') ||
          'vectrasim';
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const filename = `${pageSlug}-demo-${stamp}.webm`;

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);

        recResetTimer = flashButton(
          recBtn,
          recLabel,
          'Saved .webm',
          'is-success',
          `Record ${recDurationSec}s`,
          2000
        );
      } else {
        recLabel.textContent = `Record ${recDurationSec}s`;
      }
    };

    try {
      recorder.start(250);
    } catch (_) {
      cleanupRecordingTimers();
      recResetTimer = flashButton(
        recBtn,
        recLabel,
        'Rec Failed',
        'is-warn',
        `Record ${recDurationSec}s`,
        2200
      );
      return;
    }

    countdownInterval = setInterval(() => {
      remaining -= 1;
      if (remaining > 0 && isRecording) {
        recLabel.textContent = `Rec ${remaining}s`;
      }
    }, 1000);

    autoStopTimer = setTimeout(() => stopRecording(), recDurationSec * 1000);
  }

  shareBtn.addEventListener('click', copyShareLink);
  recBtn.addEventListener('click', startRecording);

  return {
    el: root,
    copyShareLink,
    startRecording,
    stopRecording,
    setTheme(next) {
      root.dataset.theme = next === 'light' ? 'light' : 'dark';
    },
    destroy() {
      if (shareResetTimer) clearTimeout(shareResetTimer);
      if (recResetTimer) clearTimeout(recResetTimer);
      stopRecording();
      cleanupRecordingTimers();
      shareBtn.removeEventListener('click', copyShareLink);
      recBtn.removeEventListener('click', startRecording);
      if (root.parentNode) root.parentNode.removeChild(root);
    }
  };
}
