// src/hive/auction-breakdown.js
// Compact dark-studio auctionBid(task, r) breakdown card for HIVE's POLICY tab.
// Reads real values directly from ../dispatch.js — zero hardcoded scores, zero innerHTML.

import { auctionBid as defaultAuctionBid } from '../dispatch.js';

const STYLE_ID = 'hive-auction-breakdown-styles';
const BOT_COLORS = ['#38bdf8', '#10b981', '#f59e0b', '#a78bfa'];

const TERM_DEFS = [
  { key: 'distance', label: 'Dist', color: '#38bdf8' },
  { key: 'battery',  label: 'Batt', color: '#f59e0b' },
  { key: 'load',     label: 'Load', color: '#a78bfa' },
  { key: 'urgency',  label: 'Urg',  color: '#10b981' }
];

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .hab-card {
      margin: 10px 8px 12px;
      padding: 10px;
      border-radius: 8px;
      background: #0d131d;
      border: 1px solid rgba(148, 163, 184, 0.18);
      color: #f1f5f9;
      font-family: 'Inter', system-ui, sans-serif;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .hab-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding-bottom: 6px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.14);
    }
    .hab-title {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #94a3b8;
    }
    .hab-task-pill {
      flex-shrink: 0;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px;
      font-weight: 600;
      color: #6ee7b7;
      background: rgba(16, 185, 129, 0.14);
      border: 1px solid rgba(16, 185, 129, 0.35);
      border-radius: 999px;
      padding: 2px 7px;
      white-space: nowrap;
    }
    .hab-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px;
      color: #8392a6;
    }
    .hab-leg-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .hab-swatch {
      width: 7px;
      height: 7px;
      border-radius: 2px;
      flex-shrink: 0;
    }
    .hab-rows {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .hab-row {
      padding: 6px 7px;
      border-radius: 6px;
      background: #141d2b;
      border: 1px solid rgba(148, 163, 184, 0.14);
      border-left: 3px solid var(--hab-bot, #38bdf8);
      display: flex;
      flex-direction: column;
      gap: 4px;
      transition: border-color 0.14s ease, background-color 0.14s ease;
    }
    .hab-row.is-winner {
      background: rgba(16, 185, 129, 0.10);
      border-color: rgba(16, 185, 129, 0.55);
      border-left-color: #10b981;
    }
    .hab-row-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10.5px;
      font-variant-numeric: tabular-nums;
    }
    .hab-bot-name {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-weight: 600;
      color: #f1f5f9;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .hab-win-tag {
      font-size: 8.5px;
      font-weight: 700;
      letter-spacing: 0.05em;
      color: #10b981;
      padding: 1px 4px;
      border-radius: 3px;
      background: rgba(16, 185, 129, 0.16);
    }
    .hab-total {
      font-weight: 700;
      color: #e2e8f0;
      flex-shrink: 0;
    }
    .hab-bar-track {
      height: 8px;
      width: 100%;
      border-radius: 4px;
      background: #080d14;
      overflow: hidden;
      display: flex;
      gap: 1px;
    }
    .hab-seg {
      height: 100%;
      min-width: 0;
      transition: width 0.22s ease;
    }
    .hab-terms {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 3px;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9px;
      color: #8392a6;
      font-variant-numeric: tabular-nums;
    }
    .hab-term {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .hab-empty {
      padding: 12px 8px;
      text-align: center;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10.5px;
      color: #64748b;
    }
  `;
  document.head.appendChild(style);
}

function numOrNull(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function safeCallBid(fn, task, robot) {
  try {
    const out = fn(task, robot);
    if (typeof out === 'number' && Number.isFinite(out)) return out;
    if (out && typeof out === 'object') {
      const t = numOrNull(out.total ?? out.bid ?? out.score ?? out.cost);
      if (t !== null) return t;
    }
  } catch (_) {}
  return null;
}

function evaluateRobotBid(fn, task, robot) {
  let raw = null;
  try {
    raw = fn(task, robot);
  } catch (_) {
    return null;
  }

  if (raw && typeof raw === 'object') {
    const src = raw.terms || raw.breakdown || raw;
    const distance = numOrNull(src.distance ?? src.dist ?? src.distTerm ?? src.distanceCost) ?? 0;
    const battery = numOrNull(src.battery ?? src.batt ?? src.batteryPenalty ?? src.battTerm) ?? 0;
    const load = numOrNull(src.load ?? src.queue ?? src.loadTerm ?? src.queuePenalty) ?? 0;
    const urgency = numOrNull(src.urgency ?? src.priority ?? src.urgencyBonus ?? src.priorityBonus) ?? 0;
    const total = numOrNull(raw.total ?? raw.bid ?? raw.score ?? raw.cost) ??
      (distance + battery + load + urgency);
    return { total, distance, battery, load, urgency };
  }

  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const total = raw;

  const rx = numOrNull(robot?.x ?? robot?.gx ?? robot?.col ?? robot?.pos?.x) ?? 0;
  const ry = numOrNull(robot?.y ?? robot?.gy ?? robot?.row ?? robot?.pos?.y) ?? 0;

  const zeroDistTask = {
    ...task,
    x: rx,
    y: ry,
    gx: rx,
    gy: ry,
    col: rx,
    row: ry,
    pickX: rx,
    pickY: ry,
    pickup: task?.pickup ? { ...task.pickup, x: rx, y: ry } : task?.pickup,
    from: task?.from ? { ...task.from, x: rx, y: ry } : task?.from,
    source: task?.source ? { ...task.source, x: rx, y: ry } : task?.source
  };

  const fullBattRobot = {
    ...robot,
    battery: 100,
    batt: 100,
    charge: 100,
    soc: 1.0
  };

  const idleQueueRobot = {
    ...robot,
    tasksCompleted: 0,
    queue: [],
    taskQueue: [],
    tasks: [],
    assignedTasks: [],
    load: 0,
    queueLen: 0,
    carrying: false,
    hasCargo: false,
    cargo: null,
    state: 'IDLE'
  };

  const noUrgencyTask = {
    ...task,
    priority: 0,
    urgency: 0,
    weight: 1,
    rush: false,
    isRush: false,
    urgent: false,
    waitTime: 0,
    age: 0
  };

  const bZeroDist = safeCallBid(fn, zeroDistTask, robot);
  const bFullBatt = safeCallBid(fn, task, fullBattRobot);
  const bIdleQueue = safeCallBid(fn, task, idleQueueRobot);
  const bNoUrgency = safeCallBid(fn, noUrgencyTask, robot);

  const distance = bZeroDist !== null ? total - bZeroDist : 0;
  const battery = bFullBatt !== null ? total - bFullBatt : 0;
  const load = bIdleQueue !== null ? total - bIdleQueue : 0;
  const urgency = bNoUrgency !== null ? total - bNoUrgency : 0;

  return { total, distance, battery, load, urgency };
}

function inferLowerIsBetter(fn, task, sampleRobot) {
  const rx = numOrNull(sampleRobot?.x ?? sampleRobot?.gx ?? 0) ?? 0;
  const ry = numOrNull(sampleRobot?.y ?? sampleRobot?.gy ?? 0) ?? 0;
  const near = safeCallBid(fn, { ...task, x: rx, y: ry, gx: rx, gy: ry, pickX: rx, pickY: ry }, sampleRobot);
  const far = safeCallBid(fn, { ...task, x: rx + 20, y: ry + 20, gx: rx + 20, gy: ry + 20, pickX: rx + 20, pickY: ry + 20 }, sampleRobot);
  if (near !== null && far !== null && Math.abs(far - near) > 1e-6) {
    return far > near;
  }
  return true;
}

function fmtSigned(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) < 0.005) return '0.0';
  return (n > 0 ? '+' : '') + n.toFixed(1);
}

export function createAuctionBreakdown(container, opts = {}) {
  if (!container) throw new Error('createAuctionBreakdown: container element is required.');
  injectStyles();

  const bidFn = typeof opts.auctionBid === 'function' ? opts.auctionBid : defaultAuctionBid;

  const card = document.createElement('section');
  card.className = 'hab-card';
  card.setAttribute('aria-label', 'Live Auction Bid Breakdown');

  const head = document.createElement('div');
  head.className = 'hab-head';
  const titleEl = document.createElement('span');
  titleEl.className = 'hab-title';
  titleEl.textContent = 'Auction Bids';
  const taskPill = document.createElement('span');
  taskPill.className = 'hab-task-pill';
  taskPill.textContent = 'AWAITING TASK';
  head.append(titleEl, taskPill);

  const legend = document.createElement('div');
  legend.className = 'hab-legend';
  TERM_DEFS.forEach((td) => {
    const item = document.createElement('span');
    item.className = 'hab-leg-item';
    const sw = document.createElement('span');
    sw.className = 'hab-swatch';
    sw.style.background = td.color;
    const lbl = document.createElement('span');
    lbl.textContent = td.label;
    item.append(sw, lbl);
    legend.appendChild(item);
  });

  const rowsWrap = document.createElement('div');
  rowsWrap.className = 'hab-rows';

  const emptyEl = document.createElement('div');
  emptyEl.className = 'hab-empty';
  emptyEl.textContent = 'Dispatch an order to inspect live R-01..R-04 bids.';
  rowsWrap.appendChild(emptyEl);

  card.append(head, legend, rowsWrap);
  container.appendChild(card);

  const rowPool = new Map();

  function getOrCreateRow(key, displayName, colorHex) {
    let entry = rowPool.get(key);
    if (entry) {
      entry.nameText.textContent = displayName;
      return entry;
    }

    const row = document.createElement('div');
    row.className = 'hab-row';
    row.style.setProperty('--hab-bot', colorHex);

    const top = document.createElement('div');
    top.className = 'hab-row-top';

    const botWrap = document.createElement('span');
    botWrap.className = 'hab-bot-name';
    const nameText = document.createElement('span');
    nameText.textContent = displayName;
    const winTag = document.createElement('span');
    winTag.className = 'hab-win-tag';
    winTag.textContent = 'WIN';
    winTag.style.display = 'none';
    botWrap.append(nameText, winTag);

    const totalEl = document.createElement('span');
    totalEl.className = 'hab-total';
    top.append(botWrap, totalEl);

    const track = document.createElement('div');
    track.className = 'hab-bar-track';

    const segs = {};
    const termEls = {};
    const termsRow = document.createElement('div');
    termsRow.className = 'hab-terms';

    TERM_DEFS.forEach((td) => {
      const seg = document.createElement('div');
      seg.className = 'hab-seg';
      seg.style.background = td.color;
      seg.style.width = '0%';
      track.appendChild(seg);
      segs[td.key] = seg;

      const tEl = document.createElement('span');
      tEl.className = 'hab-term';
      tEl.textContent = `${td.label} 0`;
      termsRow.appendChild(tEl);
      termEls[td.key] = tEl;
    });

    row.append(top, track, termsRow);
    entry = { row, nameText, winTag, totalEl, segs, termEls };
    rowPool.set(key, entry);
    return entry;
  }

  function update({ task, robots, winnerId = null } = {}) {
    if (!task || !Array.isArray(robots) || robots.length === 0) {
      taskPill.textContent = 'IDLE';
      return;
    }

    const activeBots = robots.slice(0, 4);
    const taskId = task.id ?? task.orderId ?? task.sku ?? 'ORDER';
    taskPill.textContent = `TASK #${String(taskId)}`;

    const evaluated = [];
    for (let i = 0; i < activeBots.length; i++) {
      const r = activeBots[i];
      const bid = evaluateRobotBid(bidFn, task, r);
      if (!bid) continue;
      const key = String(r.id ?? r.shortName ?? `R-0${i + 1}`);
      const label = r.shortName && r.name && r.shortName !== r.name
        ? `${r.name}`
        : String(r.shortName ?? r.name ?? r.id ?? `R-0${i + 1}`);
      const color = typeof r.hex === 'string'
        ? r.hex
        : (typeof r.color === 'string' ? r.color : BOT_COLORS[i % BOT_COLORS.length]);

      evaluated.push({ key, label, color, robot: r, bid });
    }

    if (evaluated.length === 0) return;

    let resolvedWinner = winnerId !== null && winnerId !== undefined ? String(winnerId) : null;
    if (!resolvedWinner) {
      const lowerWins = typeof opts.lowerIsBetter === 'boolean'
        ? opts.lowerIsBetter
        : inferLowerIsBetter(bidFn, task, evaluated[0].robot);
      let best = evaluated[0];
      for (let i = 1; i < evaluated.length; i++) {
        const better = lowerWins
          ? evaluated[i].bid.total < best.bid.total
          : evaluated[i].bid.total > best.bid.total;
        if (better) best = evaluated[i];
      }
      resolvedWinner = best.key;
    }

    let maxBarMag = 0.001;
    evaluated.forEach((ev) => {
      const mag =
        Math.abs(ev.bid.distance) +
        Math.abs(ev.bid.battery) +
        Math.abs(ev.bid.load) +
        Math.abs(ev.bid.urgency);
      if (mag > maxBarMag) maxBarMag = mag;
    });

    if (emptyEl.parentNode) emptyEl.parentNode.removeChild(emptyEl);

    const activeKeys = new Set();
    evaluated.forEach((ev) => {
      activeKeys.add(ev.key);
      const entry = getOrCreateRow(ev.key, ev.label, ev.color);
      const isWin = ev.key === resolvedWinner;

      entry.row.classList.toggle('is-winner', isWin);
      entry.winTag.style.display = isWin ? '' : 'none';
      entry.totalEl.textContent = ev.bid.total.toFixed(2);

      TERM_DEFS.forEach((td) => {
        const val = ev.bid[td.key];
        const pct = Math.min(100, (Math.abs(val) / maxBarMag) * 100);
        entry.segs[td.key].style.width = `${pct.toFixed(1)}%`;
        entry.termEls[td.key].textContent = `${td.label[0]}:${fmtSigned(val)}`;
        entry.termEls[td.key].title = `${td.label}: ${fmtSigned(val)}`;
      });

      if (entry.row.parentNode !== rowsWrap) {
        rowsWrap.appendChild(entry.row);
      }
    });

    rowPool.forEach((entry, key) => {
      if (!activeKeys.has(key) && entry.row.parentNode === rowsWrap) {
        rowsWrap.removeChild(entry.row);
      }
    });
  }

  return {
    el: card,
    update,
    destroy() {
      if (card.parentNode) card.parentNode.removeChild(card);
      rowPool.clear();
    }
  };
}
