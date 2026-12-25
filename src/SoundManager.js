/**
 * SoundManager.js
 *
 * Zero-file procedural Web Audio feedback for VectraSim simulators:
 *  - Continuous dual-oscillator servo whirr (80–340 Hz, bandpass filtered)
 *  - Pneumatic jaw actuation click (close / open)
 *  - Mass-scaled pallet release thud (4.5–8.0 kg)
 *  - Subtle cycle-complete studio chime & missed-grasp double low tap
 *  - Preserved legacy SLAM cues: playSweepTick, playGoalReached, playCollision, playExplorationComplete
 */

const THROTTLE_MS = {
  sweepTick: 45,
  goalReached: 240,
  collision: 180,
  explorationComplete: 420,
  jawClick: 85,
  palletThud: 140,
  cycleComplete: 280,
  missedGrasp: 220
};

const clamp = (v, min, max) => (v < min ? min : (v > max ? max : v));

function smoothParam(param, target, timeConstant, now) {
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(now);
  } else {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
  }
  param.setTargetAtTime(target, now, timeConstant);
}

export class SoundManager {
  constructor(opts = {}) {
    this._enabled = false;
    this._volume = clamp(opts.volume !== undefined ? Number(opts.volume) : 0.45, 0, 1);
    this._disposed = false;
    this._ctx = null;
    this._masterGain = null;
    this._compressor = null;
    this._noiseBuffer = null;
    this._humOscA = null;
    this._humOscB = null;
    this._humFilter = null;
    this._humGain = null;
    this._lastHumSpeed = -1;
    this._lastPlayed = new Map();

    this._onUserGesture = () => {
      if (this._disposed || !this._enabled) return;
      this._ensureContext();
      if (this._ctx && this._ctx.state === 'suspended') this._ctx.resume().catch(() => {});
      if (this._ctx && this._ctx.state === 'running') this._detachGestureListeners();
    };
    this._gestureAttached = false;
    this._attachGestureListeners();
  }

  // Backwards-compatible getters
  get enabled() { return this._enabled; }
  get ctx() { return this._ctx; }
  get volume() { return this._volume; }

  setEnabled(enabled) {
    if (this._disposed) return false;
    this._enabled = Boolean(enabled);
    if (this._enabled) {
      this._ensureContext();
      if (this._ctx) {
        if (this._ctx.state === 'suspended') this._ctx.resume().catch(() => {});
        smoothParam(this._masterGain.gain, this._volume, 0.025, this._ctx.currentTime);
      }
    } else if (this._ctx) {
      const now = this._ctx.currentTime;
      smoothParam(this._masterGain.gain, 0, 0.03, now);
      if (this._humGain) smoothParam(this._humGain.gain, 0, 0.04, now);
      this._lastHumSpeed = 0;
    }
    return this._enabled;
  }

  setVolume(vol) {
    if (this._disposed) return;
    this._volume = clamp(Number(vol) || 0, 0, 1);
    if (this._ctx && this._masterGain && this._enabled) {
      smoothParam(this._masterGain.gain, this._volume, 0.02, this._ctx.currentTime);
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._enabled = false;
    this._detachGestureListeners();
    [this._humOscA, this._humOscB].forEach(n => {
      try { n?.stop(); } catch (_) {}
      try { n?.disconnect(); } catch (_) {}
    });
    [this._humFilter, this._humGain, this._masterGain, this._compressor].forEach(n => {
      try { n?.disconnect(); } catch (_) {}
    });
    if (this._ctx && this._ctx.state !== 'closed') this._ctx.close().catch(() => {});
    this._ctx = this._humOscA = this._humOscB = this._humFilter = this._humGain = this._masterGain = this._compressor = this._noiseBuffer = null;
    this._lastPlayed.clear();
  }

  _attachGestureListeners() {
    if (this._gestureAttached) return;
    this._gestureAttached = true;
    window.addEventListener('pointerdown', this._onUserGesture, { passive: true });
    window.addEventListener('keydown', this._onUserGesture, { passive: true });
  }

  _detachGestureListeners() {
    if (!this._gestureAttached) return;
    this._gestureAttached = false;
    window.removeEventListener('pointerdown', this._onUserGesture);
    window.removeEventListener('keydown', this._onUserGesture);
  }

  _ensureContext() {
    if (this._disposed) return null;
    if (this._ctx) return this._ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    this._ctx = ctx;

    this._compressor = ctx.createDynamicsCompressor();
    this._compressor.threshold.setValueAtTime(-14, ctx.currentTime);
    this._compressor.knee.setValueAtTime(14, ctx.currentTime);
    this._compressor.ratio.setValueAtTime(8, ctx.currentTime);
    this._compressor.attack.setValueAtTime(0.003, ctx.currentTime);
    this._compressor.release.setValueAtTime(0.12, ctx.currentTime);

    this._masterGain = ctx.createGain();
    this._masterGain.gain.setValueAtTime(this._enabled ? this._volume : 0, ctx.currentTime);
    this._masterGain.connect(this._compressor);
    this._compressor.connect(ctx.destination);

    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this._noiseBuffer = buf;

    const now = ctx.currentTime;
    this._humOscA = ctx.createOscillator();
    this._humOscA.type = 'sawtooth';
    this._humOscA.frequency.setValueAtTime(80, now);
    this._humOscB = ctx.createOscillator();
    this._humOscB.type = 'triangle';
    this._humOscB.frequency.setValueAtTime(118, now);
    const gA = ctx.createGain(); gA.gain.setValueAtTime(0.45, now);
    const gB = ctx.createGain(); gB.gain.setValueAtTime(0.55, now);
    this._humFilter = ctx.createBiquadFilter();
    this._humFilter.type = 'bandpass';
    this._humFilter.frequency.setValueAtTime(150, now);
    this._humFilter.Q.setValueAtTime(2.3, now);
    this._humGain = ctx.createGain();
    this._humGain.gain.setValueAtTime(0, now);
    this._humOscA.connect(gA); this._humOscB.connect(gB);
    gA.connect(this._humFilter); gB.connect(this._humFilter);
    this._humFilter.connect(this._humGain); this._humGain.connect(this._masterGain);
    this._humOscA.start(now); this._humOscB.start(now);
    return ctx;
  }

  _canPlay(key) {
    if (this._disposed || !this._enabled) return false;
    const ctx = this._ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') { ctx.resume().catch(() => {}); return false; }
    if (ctx.state !== 'running') return false;
    const nowMs = performance.now();
    if (nowMs - (this._lastPlayed.get(key) || 0) < (THROTTLE_MS[key] || 60)) return false;
    this._lastPlayed.set(key, nowMs);
    return true;
  }

  _spawnNoiseBurst({ start, duration, filterType, freq, q = 1.6, gain, attack = 0.003 }) {
    const ctx = this._ctx;
    const src = ctx.createBufferSource(); src.buffer = this._noiseBuffer;
    const filter = ctx.createBiquadFilter(); filter.type = filterType;
    filter.frequency.setValueAtTime(freq, start); filter.Q.setValueAtTime(q, start);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(filter); filter.connect(env); env.connect(this._masterGain);
    src.start(start, Math.random() * 0.5, duration + 0.02);
    src.stop(start + duration + 0.03);
  }

  _spawnTone({ start, duration, type = 'sine', freqStart, freqEnd = null, gain, attack = 0.006, lpFreq = null }) {
    const ctx = this._ctx;
    const osc = ctx.createOscillator(); osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== null && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + duration);
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    if (lpFreq) {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(lpFreq, start);
      osc.connect(lp); lp.connect(env);
    } else {
      osc.connect(env);
    }
    env.connect(this._masterGain);
    osc.start(start);
    osc.stop(start + duration + 0.025);
  }

  updateServoHum(speedNorm) {
    if (this._disposed || !this._ctx || !this._humGain) return;
    const s = (this._enabled && this._ctx.state === 'running') ? clamp(Number(speedNorm) || 0, 0, 1) : 0;
    if (Math.abs(s - this._lastHumSpeed) < 0.004 && (s > 0.005 || this._lastHumSpeed === 0)) return;
    this._lastHumSpeed = s <= 0.005 ? 0 : s;
    const now = this._ctx.currentTime;
    if (this._lastHumSpeed === 0) {
      smoothParam(this._humGain.gain, 0, 0.075, now);
      return;
    }
    smoothParam(this._humOscA.frequency, 80 + this._lastHumSpeed * 155, 0.055, now);
    smoothParam(this._humOscB.frequency, 118 + this._lastHumSpeed * 222, 0.055, now);
    smoothParam(this._humFilter.frequency, 145 + this._lastHumSpeed * 215, 0.06, now);
    smoothParam(this._humGain.gain, 0.012 + Math.pow(this._lastHumSpeed, 0.85) * 0.050, 0.06, now);
  }

  playJawClick(closing = true) {
    if (!this._canPlay('jawClick')) return false;
    const now = this._ctx.currentTime;
    this._spawnNoiseBurst({ start: now, duration: closing ? 0.028 : 0.038, filterType: 'bandpass', freq: closing ? 2550 : 1850, q: closing ? 2.4 : 1.9, gain: closing ? 0.11 : 0.085, attack: 0.002 });
    this._spawnTone({ start: now + 0.002, duration: closing ? 0.036 : 0.044, type: 'triangle', freqStart: closing ? 285 : 215, freqEnd: closing ? 112 : 92, gain: closing ? 0.14 : 0.105, attack: 0.002, lpFreq: 750 });
    if (closing) this._spawnTone({ start: now + 0.014, duration: 0.018, type: 'sine', freqStart: 1380, freqEnd: 880, gain: 0.038, attack: 0.001 });
    return true;
  }

  playPalletThud(massKg = 8) {
    if (!this._canPlay('palletThud')) return false;
    const now = this._ctx.currentTime;
    const m = clamp((Number(massKg) - 4.5) / 3.5, 0, 1);
    const bodyStartHz = 114 - m * 32, bodyEndHz = 48 - m * 14, bodyGain = 0.17 + m * 0.12;
    this._spawnTone({ start: now, duration: 0.135 + m * 0.070, type: 'sine', freqStart: bodyStartHz, freqEnd: bodyEndHz, gain: bodyGain, attack: 0.003, lpFreq: 240 });
    this._spawnNoiseBurst({ start: now, duration: 0.042 + m * 0.022, filterType: 'bandpass', freq: 360 - m * 110, q: 1.7, gain: 0.095 + m * 0.065, attack: 0.002 });
    this._spawnTone({ start: now + 0.038 + m * 0.014, duration: 0.055, type: 'sine', freqStart: bodyStartHz * 0.88, freqEnd: bodyEndHz * 0.95, gain: bodyGain * 0.24, attack: 0.003, lpFreq: 200 });
    return true;
  }

  playCycleComplete() {
    if (!this._canPlay('cycleComplete')) return false;
    const now = this._ctx.currentTime;
    [
      { freq: 440.0, offset: 0, dur: 0.34, gain: 0.095 },
      { freq: 659.25, offset: 0.115, dur: 0.48, gain: 0.105 }
    ].forEach((n) => {
      this._spawnTone({ start: now + n.offset, duration: n.dur, type: 'sine', freqStart: n.freq, gain: n.gain, attack: 0.010, lpFreq: 2400 });
      this._spawnTone({ start: now + n.offset, duration: n.dur * 0.55, type: 'sine', freqStart: n.freq * 2, gain: n.gain * 0.18, attack: 0.008, lpFreq: 2600 });
    });
    return true;
  }

  playMissedGrasp() {
    if (!this._canPlay('missedGrasp')) return false;
    const now = this._ctx.currentTime;
    [
      { offset: 0, f0: 176, f1: 124, gain: 0.135 },
      { offset: 0.095, f0: 148, f1: 98, gain: 0.110 }
    ].forEach((t) => {
      this._spawnTone({ start: now + t.offset, duration: 0.068, type: 'triangle', freqStart: t.f0, freqEnd: t.f1, gain: t.gain, attack: 0.004, lpFreq: 380 });
      this._spawnNoiseBurst({ start: now + t.offset, duration: 0.022, filterType: 'lowpass', freq: 420, q: 1.0, gain: 0.035, attack: 0.002 });
    });
    return true;
  }

  playSweepTick() {
    if (!this._canPlay('sweepTick')) return false;
    this._spawnTone({ start: this._ctx.currentTime, duration: 0.020, type: 'sine', freqStart: 1480, freqEnd: 1120, gain: 0.036, attack: 0.002 });
    return true;
  }

  playGoalReached() {
    if (!this._canPlay('goalReached')) return false;
    const now = this._ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((f, i) => {
      this._spawnTone({ start: now + i * 0.085, duration: 0.28 + i * 0.06, type: 'sine', freqStart: f, gain: 0.085, attack: 0.008, lpFreq: 2400 });
    });
    return true;
  }

  playCollision() {
    if (!this._canPlay('collision')) return false;
    const now = this._ctx.currentTime;
    this._spawnTone({ start: now, duration: 0.13, type: 'triangle', freqStart: 115, freqEnd: 42, gain: 0.22, attack: 0.003, lpFreq: 260 });
    this._spawnNoiseBurst({ start: now, duration: 0.065, filterType: 'lowpass', freq: 520, q: 1.2, gain: 0.13, attack: 0.002 });
    return true;
  }

  playExplorationComplete() {
    if (!this._canPlay('explorationComplete')) return false;
    const now = this._ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._spawnTone({ start: now + i * 0.10, duration: 0.45 + i * 0.08, type: 'sine', freqStart: f, gain: 0.08, attack: 0.012, lpFreq: 2800 });
    });
    return true;
  }
}
