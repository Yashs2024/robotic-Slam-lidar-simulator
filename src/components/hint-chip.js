// src/components/hint-chip.js — Zero-dependency collapsible guide chip for VectraSim
// Replaces oversized always-open "WHAT TO TRY FIRST" overlays in NEXUS, SLAM, and HIVE.

const STYLE_ID = 'vectrasim-hint-chip-styles';
let instanceCounter = 0;

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .vhc-root {
      --hc-accent: #10b981;
      --hc-accent-soft: rgba(16, 185, 129, 0.16);
      --hc-bg: rgba(13, 19, 29, 0.95);
      --hc-pill-bg: rgba(13, 19, 29, 0.88);
      --hc-pill-hover: rgba(24, 34, 51, 0.96);
      --hc-border: rgba(148, 163, 184, 0.22);
      --hc-border-strong: rgba(148, 163, 184, 0.34);
      --hc-text: #f1f5f9;
      --hc-text-2: #cbd5e1;
      --hc-muted: #8392a6;
      --hc-tip-bg: rgba(20, 29, 43, 0.88);
      --hc-foot-bg: rgba(8, 13, 20, 0.55);
      --hc-shadow: 0 14px 36px rgba(0, 0, 0, 0.52);

      z-index: 55;
      font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
      color: var(--hc-text);
      -webkit-font-smoothing: antialiased;
    }

    body.light-theme .vhc-root,
    body.day-mode .vhc-root {
      --hc-accent: #09674e;
      --hc-accent-soft: rgba(9, 103, 78, 0.12);
      --hc-bg: rgba(255, 255, 255, 0.97);
      --hc-pill-bg: rgba(255, 255, 255, 0.92);
      --hc-pill-hover: #edf2ef;
      --hc-border: #d5ddd9;
      --hc-border-strong: #b6c4be;
      --hc-text: #16211e;
      --hc-text-2: #2e3e38;
      --hc-muted: #4c5e57;
      --hc-tip-bg: #edf2ef;
      --hc-foot-bg: #f8f9f7;
      --hc-shadow: 0 14px 36px rgba(22, 33, 30, 0.16);
    }

    .vhc-root.vhc-pos-top-right {
      position: fixed;
      top: var(--hc-y, 58px);
      right: var(--hc-x, 14px);
    }

    .vhc-root.vhc-pos-bottom-left {
      position: fixed;
      bottom: var(--hc-y, 16px);
      left: var(--hc-x, 14px);
    }

    .vhc-root.vhc-pos-inline {
      position: relative;
      display: inline-flex;
      align-items: center;
    }

    .vhc-root.vhc-local.vhc-pos-top-right,
    .vhc-root.vhc-local.vhc-pos-bottom-left {
      position: absolute;
    }

    .vhc-trigger {
      appearance: none;
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 34px;
      padding: 0 12px 0 9px;
      border-radius: 999px;
      border: 1px solid var(--hc-border);
      background: var(--hc-pill-bg);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      color: var(--hc-text-2);
      font-family: 'Inter', system-ui, sans-serif;
      font-size: 12px;
      font-weight: 500;
      line-height: 1;
      letter-spacing: 0.01em;
      white-space: nowrap;
      cursor: pointer;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.24);
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }

    .vhc-trigger:hover {
      background: var(--hc-pill-hover);
      border-color: var(--hc-border-strong);
      color: var(--hc-text);
    }

    .vhc-trigger[aria-expanded="true"] {
      background: var(--hc-pill-hover);
      border-color: var(--hc-accent);
      color: var(--hc-text);
    }

    .vhc-trigger:focus-visible {
      outline: 2px solid var(--hc-accent);
      outline-offset: 2px;
    }

    .vhc-qmark {
      position: relative;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: var(--hc-accent-soft);
      border: 1px solid var(--hc-accent);
      color: var(--hc-accent);
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 11px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    @keyframes vhc-pulse-ring {
      0% { transform: scale(1); opacity: 0.65; }
      70% { transform: scale(1.65); opacity: 0; }
      100% { transform: scale(1.65); opacity: 0; }
    }

    .vhc-root.is-pulsing .vhc-qmark::after {
      content: '';
      position: absolute;
      inset: -2px;
      border-radius: 50%;
      border: 1.5px solid var(--hc-accent);
      animation: vhc-pulse-ring 2.2s cubic-bezier(0.22, 1, 0.36, 1) infinite;
      pointer-events: none;
    }

    .vhc-popover {
      position: absolute;
      width: 300px;
      max-width: min(300px, calc(100vw - 24px));
      background: var(--hc-bg);
      border: 1px solid var(--hc-border);
      border-radius: 10px;
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      box-shadow: var(--hc-shadow);
      color: var(--hc-text);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transform: translate3d(var(--hc-shift-x, 0px), 6px, 0) scale(0.985);
      transition: opacity 0.16s ease, transform 0.16s ease, visibility 0.16s ease;
      box-sizing: border-box;
      overflow: hidden;
    }

    .vhc-pos-top-right .vhc-popover {
      top: calc(100% + 8px);
      right: 0;
    }

    .vhc-pos-bottom-left .vhc-popover {
      bottom: calc(100% + 8px);
      left: 0;
      transform: translate3d(var(--hc-shift-x, 0px), -6px, 0) scale(0.985);
    }

    .vhc-pos-inline .vhc-popover {
      top: calc(100% + 8px);
      right: 0;
    }

    .vhc-pos-inline.vhc-open-up .vhc-popover {
      top: auto;
      bottom: calc(100% + 8px);
      transform: translate3d(var(--hc-shift-x, 0px), -6px, 0) scale(0.985);
    }

    .vhc-root.is-open .vhc-popover {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      transform: translate3d(var(--hc-shift-x, 0px), 0px, 0) scale(1);
    }

    .vhc-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 12px 10px 14px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.14);
    }

    .vhc-title-group { min-width: 0; }

    .vhc-kicker {
      display: block;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--hc-accent);
      margin-bottom: 2px;
    }

    .vhc-title {
      margin: 0;
      font-family: 'Space Grotesk', 'Inter', sans-serif;
      font-size: 14px;
      font-weight: 600;
      line-height: 1.25;
      letter-spacing: -0.015em;
      color: var(--hc-text);
    }

    .vhc-close {
      appearance: none;
      width: 26px;
      height: 26px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--hc-muted);
      font-size: 17px;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 0.13s ease, color 0.13s ease;
    }

    .vhc-close:hover {
      background: rgba(148, 163, 184, 0.14);
      color: var(--hc-text);
    }

    .vhc-close:focus-visible {
      outline: 2px solid var(--hc-accent);
      outline-offset: 1px;
    }

    .vhc-body {
      padding: 12px 14px;
      max-height: min(calc(100vh - 230px), 520px);
      overflow-y: auto;
      scrollbar-width: thin;
      scrollbar-color: rgba(148, 163, 184, 0.3) transparent;
    }

    .vhc-steps {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 9px;
    }

    .vhc-step {
      display: grid;
      grid-template-columns: 20px minmax(0, 1fr);
      gap: 9px;
      align-items: start;
      font-size: 12.5px;
      line-height: 1.48;
      color: var(--hc-text-2);
    }

    .vhc-step-num {
      width: 20px;
      height: 20px;
      border-radius: 5px;
      background: var(--hc-accent-soft);
      color: var(--hc-accent);
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10.5px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-top: 1px;
      font-variant-numeric: tabular-nums;
    }

    .vhc-step-text strong { color: var(--hc-text); font-weight: 600; }

    .vhc-tip {
      margin-top: 12px;
      padding: 9px 10px;
      border-radius: 7px;
      background: var(--hc-tip-bg);
      border: 1px solid rgba(148, 163, 184, 0.15);
      border-left: 2.5px solid var(--hc-accent);
      font-size: 11.5px;
      line-height: 1.45;
      color: var(--hc-text-2);
    }

    .vhc-tip-label {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--hc-accent);
      margin-right: 6px;
    }

    .vhc-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 14px;
      border-top: 1px solid rgba(148, 163, 184, 0.14);
      background: var(--hc-foot-bg);
      font-size: 11px;
      color: var(--hc-muted);
    }

    .vhc-mute-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      user-select: none;
    }

    .vhc-mute-label input { accent-color: var(--hc-accent); margin: 0; cursor: pointer; }
    .vhc-kbd-hint { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10px; color: var(--hc-muted); }

    @media (max-width: 480px) {
      .vhc-trigger { height: 36px; padding: 0 11px 0 8px; }
      .vhc-root.vhc-pos-top-right { right: var(--hc-x, 10px); }
      .vhc-root.vhc-pos-bottom-left { left: var(--hc-x, 10px); }
    }

    @media (prefers-reduced-motion: reduce) {
      .vhc-root.is-pulsing .vhc-qmark::after { animation: none; }
      .vhc-popover, .vhc-trigger { transition: none; }
    }
  `;
  document.head.appendChild(style);
}

function readStorage(key) {
  if (!key) return { seen: false, suppressPulse: false };
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { seen: false, suppressPulse: false };
    if (raw === '1' || raw === 'true') return { seen: true, suppressPulse: true };
    const parsed = JSON.parse(raw);
    return { seen: Boolean(parsed?.seen), suppressPulse: Boolean(parsed?.suppressPulse) };
  } catch (_) {
    return { seen: false, suppressPulse: false };
  }
}

function writeStorage(key, value) {
  if (!key) return;
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(16, 185, 129, ${alpha})`;
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function mountHintChip({
  storageKey = 'vectrasim_hint_seen',
  title = 'Quick Guide',
  kicker = 'Quick Start',
  label = 'Guide',
  accent = '#10b981',
  steps = [],
  tip = '',
  position = 'top-right',
  container = document.body,
  offset = null
} = {}) {
  injectStyles();

  const mountEl = container || document.body;
  const uid = ++instanceCounter;
  const popoverId = `vhc-dialog-${uid}`;
  const titleId = `vhc-title-${uid}`;

  const validPositions = new Set(['top-right', 'bottom-left', 'inline']);
  const posMode = validPositions.has(position) ? position : 'top-right';

  let persisted = readStorage(storageKey);
  let isOpen = false;

  const root = document.createElement('div');
  root.className = `vhc-root vhc-pos-${posMode}`;
  if (mountEl !== document.body && posMode !== 'inline') root.classList.add('vhc-local');
  root.style.setProperty('--hc-accent', accent);
  root.style.setProperty('--hc-accent-soft', hexToRgba(accent, 0.16));
  if (offset && typeof offset.x === 'number') root.style.setProperty('--hc-x', `${offset.x}px`);
  if (offset && typeof offset.y === 'number') root.style.setProperty('--hc-y', `${offset.y}px`);
  if (!persisted.seen && !persisted.suppressPulse) root.classList.add('is-pulsing');

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'vhc-trigger';
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', popoverId);
  trigger.setAttribute('aria-haspopup', 'dialog');

  const qmark = document.createElement('span');
  qmark.className = 'vhc-qmark';
  qmark.setAttribute('aria-hidden', 'true');
  qmark.textContent = '?';

  const labelEl = document.createElement('span');
  labelEl.textContent = label;
  trigger.append(qmark, labelEl);

  const popover = document.createElement('div');
  popover.id = popoverId;
  popover.className = 'vhc-popover';
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-labelledby', titleId);
  popover.setAttribute('aria-hidden', 'true');

  const head = document.createElement('div');
  head.className = 'vhc-head';

  const titleGroup = document.createElement('div');
  titleGroup.className = 'vhc-title-group';

  const kickerEl = document.createElement('span');
  kickerEl.className = 'vhc-kicker';
  kickerEl.textContent = kicker;

  const titleEl = document.createElement('h2');
  titleEl.id = titleId;
  titleEl.className = 'vhc-title';
  titleEl.textContent = title;
  titleGroup.append(kickerEl, titleEl);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'vhc-close';
  closeBtn.setAttribute('aria-label', 'Close guide');
  closeBtn.innerHTML = '&times;';
  head.append(titleGroup, closeBtn);

  const body = document.createElement('div');
  body.className = 'vhc-body';

  const ol = document.createElement('ol');
  ol.className = 'vhc-steps';

  (Array.isArray(steps) ? steps : []).forEach((step, idx) => {
    const li = document.createElement('li');
    li.className = 'vhc-step';

    const num = document.createElement('span');
    num.className = 'vhc-step-num';
    num.textContent = String(idx + 1);

    const txt = document.createElement('span');
    txt.className = 'vhc-step-text';
    if (step && typeof step === 'object') {
      if (step.title) {
        const strong = document.createElement('strong');
        strong.textContent = `${step.title}: `;
        txt.appendChild(strong);
      }
      txt.appendChild(document.createTextNode(step.text || ''));
    } else {
      txt.textContent = String(step ?? '');
    }

    li.append(num, txt);
    ol.appendChild(li);
  });

  body.appendChild(ol);

  if (tip && String(tip).trim()) {
    const tipBox = document.createElement('div');
    tipBox.className = 'vhc-tip';
    const tipTag = document.createElement('span');
    tipTag.className = 'vhc-tip-label';
    tipTag.textContent = 'Tip';
    tipBox.append(tipTag, document.createTextNode(String(tip)));
    body.appendChild(tipBox);
  }

  const foot = document.createElement('div');
  foot.className = 'vhc-foot';

  const muteLabel = document.createElement('label');
  muteLabel.className = 'vhc-mute-label';

  const muteCheck = document.createElement('input');
  muteCheck.type = 'checkbox';
  muteCheck.checked = persisted.suppressPulse || persisted.seen;

  const muteText = document.createElement('span');
  muteText.textContent = "Don't show pulse";
  muteLabel.append(muteCheck, muteText);

  const escHint = document.createElement('span');
  escHint.className = 'vhc-kbd-hint';
  escHint.textContent = 'ESC to close';

  foot.append(muteLabel, escHint);
  popover.append(head, body, foot);
  root.append(trigger, popover);
  mountEl.appendChild(root);

  function clampPopoverToViewport() {
    root.style.setProperty('--hc-shift-x', '0px');
    root.classList.remove('vhc-open-up');
    const pad = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let rect = popover.getBoundingClientRect();

    if (posMode === 'inline' && rect.bottom > vh - pad) {
      const triggerRect = trigger.getBoundingClientRect();
      if (triggerRect.top > rect.height + pad) {
        root.classList.add('vhc-open-up');
        rect = popover.getBoundingClientRect();
      }
    }

    let shiftX = 0;
    if (rect.left < pad) shiftX = pad - rect.left;
    else if (rect.right > vw - pad) shiftX = (vw - pad) - rect.right;
    if (Math.abs(shiftX) > 0.5) root.style.setProperty('--hc-shift-x', `${shiftX.toFixed(1)}px`);
  }

  function markSeen() {
    persisted = { seen: true, suppressPulse: muteCheck.checked || true };
    muteCheck.checked = true;
    root.classList.remove('is-pulsing');
    writeStorage(storageKey, persisted);
  }

  function open() {
    if (isOpen) return;
    isOpen = true;
    root.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    popover.setAttribute('aria-hidden', 'false');
    markSeen();
    requestAnimationFrame(clampPopoverToViewport);
  }

  function close({ restoreFocus = false } = {}) {
    if (!isOpen) return;
    isOpen = false;
    root.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    popover.setAttribute('aria-hidden', 'true');
    if (restoreFocus) trigger.focus();
  }

  function toggle() {
    if (isOpen) close();
    else open();
  }

  const onTriggerClick = (e) => { e.stopPropagation(); toggle(); };
  const onCloseClick = () => close({ restoreFocus: true });
  const onMuteChange = () => {
    persisted = { seen: persisted.seen, suppressPulse: muteCheck.checked };
    root.classList.toggle('is-pulsing', !persisted.suppressPulse && !persisted.seen);
    writeStorage(storageKey, persisted);
  };
  const onDocPointerDown = (e) => { if (isOpen && !root.contains(e.target)) close(); };
  const onKeyDown = (e) => { if (isOpen && e.key === 'Escape') { e.preventDefault(); close({ restoreFocus: true }); } };
  const onResize = () => { if (isOpen) clampPopoverToViewport(); };

  trigger.addEventListener('click', onTriggerClick);
  closeBtn.addEventListener('click', onCloseClick);
  muteCheck.addEventListener('change', onMuteChange);
  document.addEventListener('pointerdown', onDocPointerDown);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize, { passive: true });

  return {
    el: root,
    open,
    close: () => close(),
    toggle,
    isOpen: () => isOpen,
    destroy() {
      trigger.removeEventListener('click', onTriggerClick);
      closeBtn.removeEventListener('click', onCloseClick);
      muteCheck.removeEventListener('change', onMuteChange);
      document.removeEventListener('pointerdown', onDocPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      if (root.parentNode) root.parentNode.removeChild(root);
    }
  };
}
