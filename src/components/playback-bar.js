// Reusable frosted floating transport & camera bar for VectraSim simulators.
const STYLE_ID = 'sim-playback-bar-styles';
const SPEEDS = [0.5, 1, 2];

const ICONS = {
  play: `<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M4.2 2.7a.7.7 0 0 1 1.05-.6l8.1 5.3a.7.7 0 0 1 0 1.2l-8.1 5.3a.7.7 0 0 1-1.05-.6V2.7Z"/></svg>`,
  pause: `<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="3.5" y="2.5" width="3.2" height="11" rx="1"/><rect x="9.3" y="2.5" width="3.2" height="11" rx="1"/></svg>`,
  reset: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.8 6.8A5.5 5.5 0 1 1 4.1 11.7"/><path d="M2.5 3.3v3.7h3.7"/></svg>`,
  camera: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.8" y="4.2" width="8.6" height="7.6" rx="1.6"/><path d="M10.4 6.8 14.2 4.8v6.4l-3.8-2"/></svg>`,
  chevron: `<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.5 10 3.5-3.5L11.5 10"/></svg>`,
  volumeOn: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 6.2h2.6l3.4-2.8v9.2L4.8 9.8H2.2a.7.7 0 0 1-.7-.7V6.9a.7.7 0 0 1 .7-.7Z"/><path d="M10.8 5.5a3.5 3.5 0 0 1 0 5"/><path d="M12.7 3.7a6 6 0 0 1 0 8.6"/></svg>`,
  volumeOff: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 6.2h2.6l3.4-2.8v9.2L4.8 9.8H2.2a.7.7 0 0 1-.7-.7V6.9a.7.7 0 0 1 .7-.7Z"/><path d="m11 6 3.5 4M14.5 6 11 10"/></svg>`,
  check: `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 8.5 3 3 6-6.5"/></svg>`
};

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .spb-anchor {
      position: fixed; left: 50%; bottom: var(--spb-bottom, 34px); transform: translateX(-50%);
      z-index: 600; max-width: calc(100% - 12px);
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-variant-numeric: tabular-nums; user-select: none;
    }
    .spb-anchor.spb-local { position: absolute; }
    .spb-anchor[data-theme="dark"] {
      --spb-bg: rgba(11, 17, 29, 0.88); --spb-popover-bg: rgba(11, 17, 29, 0.96);
      --spb-border: rgba(148, 163, 184, 0.24); --spb-divider: rgba(148, 163, 184, 0.18);
      --spb-text: #e2e8f0; --spb-muted: #94a3b8; --spb-hover: rgba(51, 65, 85, 0.72);
      --spb-seg-bg: rgba(15, 23, 42, 0.78); --spb-seg-active-bg: rgba(56, 189, 248, 0.22);
      --spb-seg-active-border: rgba(56, 189, 248, 0.72); --spb-seg-active-text: #e0f2fe;
      --spb-accent: #38bdf8; --spb-accent-bg: rgba(14, 165, 233, 0.22); --spb-accent-text: #e0f2fe;
      --spb-kbd-bg: rgba(30, 41, 59, 0.95); --spb-kbd-border: rgba(148, 163, 184, 0.30);
      --spb-shadow: 0 10px 30px rgba(0, 0, 0, 0.50), inset 0 1px 0 rgba(255, 255, 255, 0.06);
    }
    .spb-anchor[data-theme="light"] {
      --spb-bg: rgba(255, 255, 255, 0.88); --spb-popover-bg: rgba(255, 255, 255, 0.97);
      --spb-border: rgba(15, 23, 42, 0.14); --spb-divider: rgba(15, 23, 42, 0.12);
      --spb-text: #0f172a; --spb-muted: #64748b; --spb-hover: rgba(15, 23, 42, 0.07);
      --spb-seg-bg: rgba(241, 245, 249, 0.92); --spb-seg-active-bg: #ffffff;
      --spb-seg-active-border: rgba(9, 103, 78, 0.55); --spb-seg-active-text: #09674e;
      --spb-accent: #09674e; --spb-accent-bg: rgba(9, 103, 78, 0.12); --spb-accent-text: #09674e;
      --spb-kbd-bg: #f1f5f9; --spb-kbd-border: rgba(15, 23, 42, 0.16);
      --spb-shadow: 0 10px 28px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.85);
    }
    .spb-pill {
      height: 44px; display: inline-flex; align-items: center; gap: 6px; padding: 0 7px;
      border-radius: 999px; background: var(--spb-bg); border: 1px solid var(--spb-border);
      backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
      box-shadow: var(--spb-shadow); color: var(--spb-text); max-width: 100%;
    }
    .spb-sep { width: 1px; height: 20px; background: var(--spb-divider); flex-shrink: 0; }
    .spb-btn {
      appearance: none; border: 1px solid transparent; background: transparent; color: var(--spb-text);
      height: 30px; min-width: 30px; padding: 0 8px; border-radius: 999px;
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      font-family: inherit; font-size: 11.5px; font-weight: 600; line-height: 1;
      cursor: pointer; white-space: nowrap; flex-shrink: 0;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease, transform 0.1s ease;
    }
    .spb-btn:hover { background: var(--spb-hover); }
    .spb-btn:active { transform: scale(0.96); }
    .spb-play-btn {
      padding: 0 11px 0 9px; background: var(--spb-accent-bg);
      border-color: var(--spb-seg-active-border); color: var(--spb-accent-text);
    }
    .spb-icon-btn { width: 30px; padding: 0; color: var(--spb-muted); }
    .spb-icon-btn:hover, .spb-icon-btn.is-active { color: var(--spb-text); }
    .spb-icon-btn.is-open { background: var(--spb-accent-bg); border-color: var(--spb-seg-active-border); color: var(--spb-accent-text); }
    @keyframes spb-spin-ccw { from { transform: rotate(0deg); } to { transform: rotate(-360deg); } }
    .spb-spin svg { animation: spb-spin-ccw 0.36s cubic-bezier(0.22, 1, 0.36, 1); }
    .spb-speed-group {
      display: inline-flex; align-items: center; gap: 2px; padding: 2px; height: 30px;
      border-radius: 999px; background: var(--spb-seg-bg); border: 1px solid var(--spb-divider); flex-shrink: 0;
    }
    .spb-speed-btn {
      appearance: none; border: 1px solid transparent; background: transparent; color: var(--spb-muted);
      height: 24px; padding: 0 7px; border-radius: 999px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; font-weight: 600; cursor: pointer;
    }
    .spb-speed-btn:hover { color: var(--spb-text); }
    .spb-speed-btn.is-active {
      background: var(--spb-seg-active-bg); border-color: var(--spb-seg-active-border); color: var(--spb-seg-active-text);
    }
    .spb-cam-wrap { position: relative; display: inline-flex; align-items: center; min-width: 0; }
    .spb-cam-btn { max-width: 146px; padding: 0 8px; background: var(--spb-seg-bg); border-color: var(--spb-divider); }
    .spb-cam-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 98px; }
    .spb-cam-caret { display: inline-flex; color: var(--spb-muted); transition: transform 0.16s ease; }
    .spb-cam-btn.is-open .spb-cam-caret { transform: rotate(180deg); }
    .spb-popover {
      position: absolute; bottom: calc(100% + 10px); background: var(--spb-popover-bg);
      border: 1px solid var(--spb-border); border-radius: 12px; backdrop-filter: blur(16px);
      box-shadow: var(--spb-shadow); color: var(--spb-text); opacity: 0; visibility: hidden;
      transform: translateY(6px) scale(0.98); transition: opacity 0.15s ease, transform 0.15s ease, visibility 0.15s ease; z-index: 620;
    }
    .spb-popover.is-open { opacity: 1; visibility: visible; transform: translateY(0) scale(1); }
    .spb-cam-menu { left: 50%; transform: translate(-50%, 6px) scale(0.98); min-width: 158px; padding: 5px; }
    .spb-cam-menu.is-open { transform: translate(-50%, 0) scale(1); }
    .spb-cam-item {
      appearance: none; width: 100%; border: none; background: transparent; color: var(--spb-text);
      padding: 7px 9px; border-radius: 8px; display: flex; align-items: center; justify-content: space-between;
      gap: 10px; font-family: inherit; font-size: 12px; font-weight: 500; cursor: pointer; text-align: left;
    }
    .spb-cam-item:hover { background: var(--spb-hover); }
    .spb-cam-item.is-active { background: var(--spb-accent-bg); color: var(--spb-accent-text); font-weight: 600; }
    .spb-cam-check { opacity: 0; display: inline-flex; color: var(--spb-accent); }
    .spb-cam-item.is-active .spb-cam-check { opacity: 1; }
    .spb-help-pop { right: 0; width: 264px; max-width: calc(100vw - 24px); padding: 11px 12px 10px; }
    .spb-help-head {
      display: flex; align-items: center; justify-content: space-between; padding-bottom: 7px; margin-bottom: 7px;
      border-bottom: 1px solid var(--spb-divider); font-size: 10.5px; font-weight: 700;
      letter-spacing: 0.08em; text-transform: uppercase; color: var(--spb-muted);
    }
    .spb-help-close { appearance: none; border: none; background: transparent; color: var(--spb-muted); font-size: 14px; cursor: pointer; padding: 2px 4px; border-radius: 4px; }
    .spb-shortcut-list { display: flex; flex-direction: column; gap: 6px; }
    .spb-shortcut-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 11.5px; }
    .spb-kbd {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; font-weight: 700;
      padding: 2px 6px; border-radius: 5px; background: var(--spb-kbd-bg); border: 1px solid var(--spb-kbd-border);
    }
    @media (max-width: 520px) {
      .spb-pill { gap: 3px; padding: 0 5px; }
      .spb-sep { display: none; }
      .spb-play-btn { width: 30px; padding: 0; }
      .spb-play-text { display: none; }
      .spb-speed-btn { padding: 0 5.5px; font-size: 10.5px; }
      .spb-cam-btn { padding: 0 6px; max-width: 102px; }
      .spb-cam-label { max-width: 58px; font-size: 11px; }
      .spb-icon-btn { width: 28px; min-width: 28px; }
    }
  `;
  document.head.appendChild(style);
}

function isEditableTarget(el) {
  if (!el || el === document.body) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function createPlaybackBar(container, config = {}) {
  injectStyles();
  const cameras = Array.isArray(config.cameras) ? config.cameras : [];
  const shortcuts = Array.isArray(config.shortcuts) && config.shortcuts.length ? config.shortcuts : [
    { key: 'Space', action: 'Play / Pause' },
    { key: 'R', action: 'Reset simulation' },
    { key: '?', action: 'Toggle shortcuts' }
  ];

  let playing = Boolean(config.initialPlaying);
  let speed = SPEEDS.includes(Number(config.initialSpeed)) ? Number(config.initialSpeed) : 1;
  let muted = config.initialMuted !== undefined ? Boolean(config.initialMuted) : true;
  let activeCamera = config.initialCamera ?? (cameras[0] ? cameras[0].id : null);
  let theme = config.theme === 'light' ? 'light' : 'dark';
  let camMenuOpen = false, helpOpen = false;

  const anchor = document.createElement('div');
  anchor.className = 'spb-anchor' + (container === document.body ? '' : ' spb-local');
  anchor.dataset.theme = theme;
  if (typeof config.bottomOffset === 'number') anchor.style.setProperty('--spb-bottom', `${config.bottomOffset}px`);

  const pill = document.createElement('div');
  pill.className = 'spb-pill';

  const playBtn = document.createElement('button');
  playBtn.type = 'button'; playBtn.className = 'spb-btn spb-play-btn';
  playBtn.setAttribute('aria-label', 'Play or pause simulation');
  const playIconSpan = document.createElement('span'); playIconSpan.style.display = 'inline-flex';
  const playLabelSpan = document.createElement('span'); playLabelSpan.className = 'spb-play-text';
  playBtn.append(playIconSpan, playLabelSpan);
  pill.appendChild(playBtn);

  const speedGroup = document.createElement('div');
  speedGroup.className = 'spb-speed-group';
  const speedButtons = new Map();
  SPEEDS.forEach((val) => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'spb-speed-btn'; btn.textContent = `${val}x`;
    btn.addEventListener('click', () => {
      if (speed === val) return;
      renderSpeed(val);
      config.onSpeedChange?.(speed);
    });
    speedGroup.appendChild(btn);
    speedButtons.set(val, btn);
  });
  if (config.hideSpeed) speedGroup.style.display = 'none';
  pill.appendChild(speedGroup);

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button'; resetBtn.className = 'spb-btn spb-icon-btn'; resetBtn.innerHTML = ICONS.reset;
  resetBtn.setAttribute('aria-label', 'Reset simulation');
  pill.appendChild(resetBtn);

  let camBtn = null, camLabelEl = null, camMenu = null;
  const camItems = new Map();
  if (cameras.length) {
    const sep1 = document.createElement('span'); sep1.className = 'spb-sep'; pill.appendChild(sep1);
    const camWrap = document.createElement('div'); camWrap.className = 'spb-cam-wrap';
    camBtn = document.createElement('button'); camBtn.type = 'button'; camBtn.className = 'spb-btn spb-cam-btn';
    camBtn.innerHTML = `<span style="display:inline-flex">${ICONS.camera}</span><span class="spb-cam-label"></span><span class="spb-cam-caret">${ICONS.chevron}</span>`;
    camLabelEl = camBtn.querySelector('.spb-cam-label');
    camMenu = document.createElement('div'); camMenu.className = 'spb-popover spb-cam-menu';
    cameras.forEach((cam) => {
      const item = document.createElement('button'); item.type = 'button'; item.className = 'spb-cam-item';
      item.innerHTML = `<span></span><span class="spb-cam-check">${ICONS.check}</span>`;
      item.querySelector('span').textContent = cam.label;
      item.addEventListener('click', () => {
        const changed = activeCamera !== cam.id;
        renderCamera(cam.id);
        setCamMenuOpen(false);
        if (changed) config.onCameraChange?.(activeCamera);
      });
      camMenu.appendChild(item);
      camItems.set(cam.id, item);
    });
    camBtn.addEventListener('click', (e) => { e.stopPropagation(); setHelpOpen(false); setCamMenuOpen(!camMenuOpen); });
    camWrap.append(camBtn, camMenu);
    pill.appendChild(camWrap);
  }

  const sep2 = document.createElement('span'); sep2.className = 'spb-sep'; pill.appendChild(sep2);

  const muteBtn = document.createElement('button');
  muteBtn.type = 'button'; muteBtn.className = 'spb-btn spb-icon-btn';
  muteBtn.setAttribute('aria-label', 'Toggle audio mute');
  pill.appendChild(muteBtn);

  const helpBtn = document.createElement('button');
  helpBtn.type = 'button'; helpBtn.className = 'spb-btn spb-icon-btn'; helpBtn.textContent = '?';
  helpBtn.setAttribute('aria-label', 'Keyboard shortcuts');
  helpBtn.style.fontFamily = 'ui-monospace, monospace'; helpBtn.style.fontWeight = '700';
  pill.appendChild(helpBtn);

  const helpPop = document.createElement('div'); helpPop.className = 'spb-popover spb-help-pop';
  const helpHead = document.createElement('div'); helpHead.className = 'spb-help-head';
  helpHead.innerHTML = `<span>Keyboard Shortcuts</span><button type="button" class="spb-help-close">&times;</button>`;
  helpHead.querySelector('.spb-help-close').addEventListener('click', () => setHelpOpen(false));
  const list = document.createElement('div'); list.className = 'spb-shortcut-list';
  shortcuts.forEach((sc) => {
    const r = document.createElement('div'); r.className = 'spb-shortcut-row';
    r.innerHTML = `<span></span><kbd class="spb-kbd"></kbd>`;
    r.querySelector('span').textContent = sc.action;
    r.querySelector('kbd').textContent = sc.key;
    list.appendChild(r);
  });
  helpPop.append(helpHead, list);
  anchor.append(pill, helpPop);
  container.appendChild(anchor);

  const renderPlaying = (v) => { playing = Boolean(v); playIconSpan.innerHTML = playing ? ICONS.pause : ICONS.play; playLabelSpan.textContent = playing ? 'Pause' : 'Play'; };
  const renderSpeed = (v) => { const n = Number(v); if (!SPEEDS.includes(n)) return; speed = n; speedButtons.forEach((b, k) => b.classList.toggle('is-active', k === speed)); };
  const renderCamera = (id) => { const m = cameras.find(c => c.id === id); if (!m) return; activeCamera = m.id; if (camLabelEl) camLabelEl.textContent = m.label; camItems.forEach((el, k) => el.classList.toggle('is-active', k === activeCamera)); };
  const renderMuted = (v) => { muted = Boolean(v); muteBtn.innerHTML = muted ? ICONS.volumeOff : ICONS.volumeOn; muteBtn.classList.toggle('is-active', !muted); };
  const setCamMenuOpen = (o) => { if (!camMenu) return; camMenuOpen = Boolean(o); camMenu.classList.toggle('is-open', camMenuOpen); camBtn.classList.toggle('is-open', camMenuOpen); };
  const setHelpOpen = (o) => { helpOpen = Boolean(o); helpPop.classList.toggle('is-open', helpOpen); helpBtn.classList.toggle('is-open', helpOpen); };

  const triggerPlay = () => { renderPlaying(!playing); config.onPlayToggle?.(playing); };
  const triggerReset = () => { resetBtn.classList.remove('spb-spin'); void resetBtn.offsetWidth; resetBtn.classList.add('spb-spin'); config.onReset?.(); };

  playBtn.addEventListener('click', triggerPlay);
  resetBtn.addEventListener('click', triggerReset);
  muteBtn.addEventListener('click', () => { renderMuted(!muted); config.onMuteToggle?.(muted); });
  helpBtn.addEventListener('click', (e) => { e.stopPropagation(); setCamMenuOpen(false); setHelpOpen(!helpOpen); });

  const onDocClick = (e) => { if (!anchor.contains(e.target)) { setCamMenuOpen(false); setHelpOpen(false); } };
  const onKeyDown = (e) => {
    if (config.enableKeyboard === false || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
    if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); triggerPlay(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); triggerReset(); }
    else if (e.key === '?') { e.preventDefault(); setCamMenuOpen(false); setHelpOpen(!helpOpen); }
    else if (e.key === 'Escape') { setCamMenuOpen(false); setHelpOpen(false); }
  };

  document.addEventListener('click', onDocClick);
  window.addEventListener('keydown', onKeyDown);

  renderPlaying(playing); renderSpeed(speed); renderCamera(activeCamera); renderMuted(muted);

  return {
    setPlaying: renderPlaying,
    setSpeed: renderSpeed,
    setCamera: renderCamera,
    setMuted: renderMuted,
    setTheme(t) { theme = t === 'light' ? 'light' : 'dark'; anchor.dataset.theme = theme; },
    destroy() {
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
      anchor.remove();
    }
  };
}
