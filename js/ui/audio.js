// WebAudio 합성 사운드. 첫 입력 후 시작한다. 외부 파일 없음.
let ctx = null, master = null, noiseBuf = null;
// ?mute=1 이면 소리 없이 시작(자동 테스트용). 기본 플레이는 소리 켬.
let muted = typeof location !== 'undefined' && /[?&]mute=1(&|$)/.test(location.search);
const beds = {};

export function audioReady() { return !!ctx; }

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended' && !muted) ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  if (muted) { ctx.suspend(); }
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  const len = ctx.sampleRate * 2;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let b0 = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.97 * b0 + 0.03 * w; d[i] = w * 0.6 + b0 * 2.2; }
  startWind();
  startDrone();
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.1);
  if (ctx) { if (m) ctx.suspend(); else ctx.resume(); }
}
export function isMuted() { return muted; }

function noiseSrc(loop = true) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf; s.loop = loop;
  s.playbackRate.value = 0.9 + Math.random() * 0.2;
  return s;
}

function startWind() {
  const src = noiseSrc();
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.7;
  const g = ctx.createGain(); g.gain.value = 0.12;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
  const lg = ctx.createGain(); lg.gain.value = 220;
  lfo.connect(lg).connect(bp.frequency);
  const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11;
  const lg2 = ctx.createGain(); lg2.gain.value = 0.06;
  lfo2.connect(lg2).connect(g.gain);
  src.connect(bp).connect(g).connect(master);
  src.start(); lfo.start(); lfo2.start();
  beds.wind = g;
}

function startDrone() {
  const g = ctx.createGain(); g.gain.value = 0.0;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
  for (const [f, type, v] of [[55, 'sine', 0.5], [82.4, 'triangle', 0.18], [110.3, 'sine', 0.12]]) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const og = ctx.createGain(); og.gain.value = v;
    o.connect(og).connect(lp); o.start();
  }
  lp.connect(g).connect(master);
  g.gain.setTargetAtTime(0.05, ctx.currentTime, 3);
  beds.drone = g;
}

// 장면별 배경 조정
export function setScene(name) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const wind = { title: 0.14, map: 0.08, event: 0.07, puzzle: 0.11, bus: 0.03, final: 0.04, wall: 0.06 }[name] ?? 0.1;
  beds.wind.gain.setTargetAtTime(wind, t, 1.2);
  beds.drone.gain.setTargetAtTime(name === 'final' ? 0.09 : name === 'bus' ? 0.02 : 0.05, t, 1.5);
  if (name !== 'puzzle') { setRain(false); setHum(0); }
  if (name === 'bus') startEngine(); else stopEngine();
}

export function setRain(on) {
  if (!ctx) return;
  if (on && !beds.rain) {
    const src = noiseSrc();
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(hp).connect(lp).connect(g).connect(master); src.start();
    g.gain.setTargetAtTime(0.09, ctx.currentTime, 1.5);
    beds.rain = { src, g };
  } else if (!on && beds.rain) {
    const r = beds.rain; beds.rain = null;
    r.g.gain.setTargetAtTime(0, ctx.currentTime, 0.6);
    setTimeout(() => r.src.stop(), 3000);
  }
}

// 탐조등 모터 헐 (0~1)
export function setHum(level) {
  if (!ctx) return;
  if (!beds.hum) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 58;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 117;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
    const g = ctx.createGain(); g.gain.value = 0;
    o.connect(lp); o2.connect(lp); lp.connect(g).connect(master); o.start(); o2.start();
    beds.hum = { g };
  }
  beds.hum.g.gain.setTargetAtTime(0.035 * level, ctx.currentTime, 0.5);
}

function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}

function burst({ type = 'bandpass', f = 1200, q = 1, peak = 0.3, a = 0.005, d = 0.12, delay = 0, rate = 1 }) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const s = noiseSrc(false); s.playbackRate.value = rate;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = ctx.createGain();
  s.connect(fl).connect(g).connect(master);
  env(g, t, a, peak, d);
  s.start(t, Math.random() * 1.5); s.stop(t + a + d + 0.05);
}

function tone({ f = 440, type = 'sine', peak = 0.1, a = 0.01, d = 0.5, delay = 0, slide = 0 }) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + a + d);
  const g = ctx.createGain();
  o.connect(g).connect(master);
  env(g, t, a, peak, d);
  o.start(t); o.stop(t + a + d + 0.05);
}

export const sfx = {
  step(surface = 'snow') {
    if (surface === 'ice' || surface === 'thin') {
      burst({ type: 'highpass', f: 2600, peak: 0.16, d: 0.05 });
      tone({ f: 1900 + Math.random() * 300, type: 'sine', peak: 0.015, d: 0.25 });
      if (surface === 'thin') sfx.creak();
    } else {
      burst({ type: 'bandpass', f: 1100 + Math.random() * 500, q: 0.9, peak: 0.22, a: 0.01, d: 0.09 });
      burst({ type: 'bandpass', f: 2600, q: 1.5, peak: 0.08, d: 0.06, delay: 0.035 });
    }
  },
  creak() {
    tone({ f: 180, type: 'sawtooth', peak: 0.02, a: 0.08, d: 0.4, slide: 0.7 });
    burst({ type: 'bandpass', f: 3200, q: 6, peak: 0.05, d: 0.04, delay: 0.12 });
  },
  crack() {
    for (let i = 0; i < 6; i++) burst({ type: 'bandpass', f: 1800 + Math.random() * 2000, q: 3, peak: 0.35, d: 0.05, delay: i * 0.06 + Math.random() * 0.03 });
    burst({ type: 'lowpass', f: 300, peak: 0.5, a: 0.02, d: 0.9, delay: 0.35 });
  },
  wait() { tone({ f: 330, peak: 0.012, a: 0.2, d: 0.6 }); },
  turn() { burst({ type: 'lowpass', f: 140, peak: 0.08, d: 0.25 }); }, // 탐조등 회전 덜컥
  wall() {
    for (let i = 0; i < 4; i++) burst({ type: 'bandpass', f: 600 + Math.random() * 900, q: 2, peak: 0.3, d: 0.07, delay: i * 0.09 });
  },
  paper() {
    burst({ type: 'highpass', f: 2200, peak: 0.12, a: 0.06, d: 0.22 });
    burst({ type: 'bandpass', f: 4200, q: 1, peak: 0.05, a: 0.02, d: 0.1, delay: 0.18 });
  },
  ui() { burst({ type: 'bandpass', f: 3000, q: 3, peak: 0.04, d: 0.03 }); },
  caught() {
    if (!ctx) return;
    const t = ctx.currentTime;
    beds.wind.gain.setTargetAtTime(0.01, t, 0.05);
    tone({ f: 46, type: 'sine', peak: 0.6, a: 0.005, d: 1.6 });
    tone({ f: 2950, type: 'sine', peak: 0.025, a: 0.4, d: 3.2 });
  },
  win() {
    tone({ f: 220, type: 'sine', peak: 0.05, a: 0.6, d: 2.4 });
    tone({ f: 329.6, type: 'sine', peak: 0.035, a: 0.9, d: 2.4, delay: 0.3 });
  },
  look() { tone({ f: 660, type: 'sine', peak: 0.02, a: 0.1, d: 0.6, slide: 0.98 }); },
  footsteps(n = 1, gap = 0.55, start = 0) {
    for (let i = 0; i < n; i++) {
      burst({ type: 'lowpass', f: 380, peak: 0.25, a: 0.004, d: 0.12, delay: start + i * gap });
      burst({ type: 'bandpass', f: 1400, q: 2, peak: 0.04, d: 0.05, delay: start + i * gap + 0.01 });
    }
  },
};

let engine = null;
function startEngine() {
  if (engine || !ctx) return;
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 38;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 7.5;
  const lg = ctx.createGain(); lg.gain.value = 3; lfo.connect(lg).connect(o.frequency);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
  const g = ctx.createGain(); g.gain.value = 0;
  o.connect(lp).connect(g).connect(master); o.start(); lfo.start();
  g.gain.setTargetAtTime(0.07, ctx.currentTime, 1);
  engine = { o, lfo, g };
}
function stopEngine() {
  if (!engine) return;
  const e = engine; engine = null;
  e.g.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
  setTimeout(() => { e.o.stop(); e.lfo.stop(); }, 2500);
}
export function engineLevel(v) { if (engine) engine.g.gain.setTargetAtTime(v, ctx.currentTime, 0.4); }
