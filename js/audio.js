import * as THREE from 'three';

/** Adaptive spatial Web Audio synthesizer with velocity-reactive engine rumble. */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.filterNode = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.muted = false;
    this.initialized = false;
    this.arpStep = 0;
    this.arpTimer = 0;
    this.isBoss = false;
    this.isEscape = false;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.78;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.24;
      this.filterNode = this.ctx.createBiquadFilter();
      this.filterNode.type = 'lowpass';
      this.filterNode.frequency.value = 420;
      this.filterNode.connect(this.musicGain);
      this.musicGain.connect(this.masterGain);

      [55.0, 82.41, 110.0].forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = idx === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.value = freq;
        g.gain.value = idx === 0 ? 0.26 : 0.14;
        osc.connect(g);
        g.connect(this.filterNode);
        osc.start();
      });

      // Continuous velocity-reactive ion thruster hum
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 150;
      this.engineFilter.Q.value = 2.2;
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 46;
      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc1.start();

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 93;
      this.engineOsc2.connect(this.engineFilter);
      this.engineOsc2.start();

      this.initialized = true;
    } catch {
      // Graceful fallback if audio context blocked
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  connectPan(node, pan = 0) {
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = THREE.MathUtils.clamp(pan, -0.9, 0.9);
      node.connect(panner);
      panner.connect(this.sfxGain);
    } else {
      node.connect(this.sfxGain);
    }
  }

  setEngineIdle() {
    if (!this.initialized || !this.engineGain || !this.ctx) return;
    this.engineGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.08);
  }

  updateAdaptive(dt, speedRatio, isBoosting, isBoss, isEscape, flightActive = true) {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    if (this.engineGain) {
      if (!flightActive || this.muted) {
        this.engineGain.gain.setTargetAtTime(0.0, now, 0.08);
      } else {
        const boostVal = isBoosting ? 1 : 0;
        const baseFreq = 46 + speedRatio * 24 + boostVal * 34;
        this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.08);
        this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.02, now, 0.08);
        this.engineFilter.frequency.setTargetAtTime(140 + speedRatio * 220 + boostVal * 520, now, 0.09);
        this.engineGain.gain.setTargetAtTime(0.045 + speedRatio * 0.05 + boostVal * 0.075, now, 0.08);
      }
    }

    if (this.muted || !flightActive) return;

    this.isBoss = isBoss;
    this.isEscape = isEscape;
    const boostRatio = isBoosting ? 1 : 0;
    const targetFreq = 360 + boostRatio * 680 + (isBoss ? 260 : 0) + (isEscape ? 420 : 0);
    this.filterNode.frequency.setTargetAtTime(targetFreq, now, 0.15);

    const stepInterval = isEscape ? 0.17 : isBoss ? 0.22 : 0.34;
    this.arpTimer += dt;
    if (this.arpTimer >= stepInterval) {
      this.arpTimer = 0;
      const scale = isEscape ? [110, 130.8, 164.8, 220, 196, 164.8] : isBoss ? [110, 116.5, 164.8, 174.6] : [110, 164.8, 220, 246.9, 164.8, 196];
      const freq = scale[this.arpStep++ % scale.length];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = isBoss || isEscape ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + stepInterval * 0.9);
      osc.connect(g);
      g.connect(this.filterNode);
      osc.start(now);
      osc.stop(now + stepInterval);
    }
  }

  playLaser(pan = 0, pitch = 1.0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(140 * pitch, now + 0.11);
    g.gain.setValueAtTime(0.14, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g); this.connectPan(g, pan);
    osc.start(now); osc.stop(now + 0.13);
  }

  playEnemyShot(pan = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.16);
    g.gain.setValueAtTime(0.09, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g); this.connectPan(g, pan);
    osc.start(now); osc.stop(now + 0.18);
  }

  playMissile(pan = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.22);
    g.gain.setValueAtTime(0.16, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g); this.connectPan(g, pan);
    osc.start(now); osc.stop(now + 0.27);
  }

  playLockBeep(count = 1) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(780 + count * 140, now);
    g.gain.setValueAtTime(0.12, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g); g.connect(this.sfxGain);
    osc.start(now); osc.stop(now + 0.09);
  }

  playExplosion(scale = 1.0, pan = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = Math.min(0.95, 0.28 + scale * 0.18);
    const bufSize = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 1.5);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const flt = this.ctx.createBiquadFilter(); flt.type = 'lowpass';
    flt.frequency.setValueAtTime(950, now); flt.frequency.exponentialRampToValueAtTime(80, now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.42, 0.18 * scale), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(flt); flt.connect(g); this.connectPan(g, pan);
    src.start(now);
  }

  playPickup(type = 'crystal') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = type === 'crystal' ? [523.25, 659.25, 783.99] : [440, 587.3, 880];
    notes.forEach((f, i) => {
      const t = now + i * 0.045;
      const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
      osc.type = 'sine'; osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.11, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g); g.connect(this.sfxGain); osc.start(t); osc.stop(t + 0.18);
    });
  }

  playGraze(pan = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, now); osc.frequency.exponentialRampToValueAtTime(1480, now + 0.1);
    g.gain.setValueAtTime(0.13, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g); this.connectPan(g, pan); osc.start(now); osc.stop(now + 0.13);
  }

  playDeflect(pan = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1240, now); osc.frequency.exponentialRampToValueAtTime(520, now + 0.16);
    g.gain.setValueAtTime(0.18, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g); this.connectPan(g, pan); osc.start(now); osc.stop(now + 0.19);
  }

  playShieldHit() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now); osc.frequency.exponentialRampToValueAtTime(90, now + 0.22);
    g.gain.setValueAtTime(0.24, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g); g.connect(this.sfxGain); osc.start(now); osc.stop(now + 0.25);
  }

  playBoost() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, now); osc.frequency.exponentialRampToValueAtTime(260, now + 0.28);
    g.gain.setValueAtTime(0.14, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(g); g.connect(this.sfxGain); osc.start(now); osc.stop(now + 0.35);
  }

  playWarp() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now); osc.frequency.exponentialRampToValueAtTime(880, now + 1.1);
    g.gain.setValueAtTime(0.22, now); g.gain.exponentialRampToValueAtTime(0.001, now + 1.3);
    osc.connect(g); g.connect(this.sfxGain); osc.start(now); osc.stop(now + 1.35);
  }

  playVictory() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [261.6, 329.6, 392.0, 523.25, 659.25].forEach((freq, i) => {
      const t = now + i * 0.11;
      const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(g); g.connect(this.sfxGain); osc.start(t); osc.stop(t + 0.58);
    });
  }

  playDefeat() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [330, 261.6, 196, 120].forEach((freq, i) => {
      const t = now + i * 0.17;
      const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
      osc.type = 'sawtooth'; osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g); g.connect(this.sfxGain); osc.start(t); osc.stop(t + 0.45);
    });
  }
}
