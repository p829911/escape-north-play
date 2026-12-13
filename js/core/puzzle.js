// 턴제 잠입 퍼즐 규칙 (DOM 없음 — node solver/sim에서도 그대로 사용)
// 좌표: x 오른쪽, y 아래쪽. y=0 이 건너편(목표), 아래가 출발 둑.

export const DIR = {
  N: [0, -1], NE: [1, -1], E: [1, 0], SE: [1, 1],
  S: [0, 1], SW: [-1, 1], W: [-1, 0], NW: [-1, -1],
};

export const TILE = {
  SNOW: '.', ROCK: '#', WATER: '~', ICE: 'I', THIN: 'i', HIDE: 'h', WALL: 'w',
  START: 'S', COMP: 'C', EXIT: 'E', TOWER: 'T', GAP: 'g',
};

// g = 담 밑 틈: 혼자인 가벼운 아이(소년)만 빠져나간다. 나머지에게는 담과 같다.
const BLOCK_MOVE = new Set(['#', '~', 'T']);
const BLOCK_SIGHT = new Set(['#', 'T', 'g']);

// 인물별 퍼즐 메커닉
// squeeze: 담 밑 틈(g)을 지난다(소년) · slow: 한 칸에 두 차례(목발) · noClimb: 담(w)을 넘지 못한다(업은 사람)
// noCarry: 업기 없음(엄마와 딸은 손잡기만) · carried: 등에 누군가를 업고 있다(그림만)
export const MECH_DEFAULT = { squeeze: false, slow: false, noClimb: false, noCarry: false, carried: false };
export const LIGHT_HALF_ANGLE = 25 * Math.PI / 180;

// ---- 보드 준비 ----
export function prepareBoard(def0, opts = {}) {
  // 인물별 변형(같은 규칙, 다른 배치)
  const def = opts.char && def0.variants?.[opts.char] ? { ...def0, ...def0.variants[opts.char] } : def0;
  const grid = def.grid.map(r => r.replace(/\s+/g, ''));
  const H = grid.length, W = grid[0].length;
  const tiles = [];
  let start = null, comp = null;
  for (let y = 0; y < H; y++) {
    tiles.push([]);
    for (let x = 0; x < W; x++) {
      let c = grid[y][x];
      if (c === 'S') { start = { x, y }; c = '.'; }
      else if (c === 'C') { comp = { x, y }; c = '.'; }
      tiles[y].push(c);
    }
  }
  const rain = !!opts.rain;
  const b = {
    id: def.id, def, W, H, tiles, start, compStart: comp,
    rain,
    lights: (def.lights || []).map(l => ({ ...l, range: l.range - (rain ? 1 : 0) })),
    guards: (def.guards || []).map((g, i) => ({ id: 'g' + i, ...g })),
    cairns: (def.cairns || []).map((c, i) => ({ id: 'c' + i, ...c })),
    vision: rain ? 1 : 2,
    noise: rain ? 1 : 2,
    turnLimit: (def.turnLimit || 40) * (opts.mech?.slow ? 2 : 1),
    // 인물: weights[0] = 주인공(+짐), weights[1] = 동행(없으면 null)
    weights: opts.weights || [1, null],
    mech: { ...MECH_DEFAULT, ...(opts.mech || {}) },
  };
  return b;
}

export function tileAt(b, x, y) {
  if (x < 0 || y < 0 || x >= b.W || y >= b.H) return null;
  return b.tiles[y][x];
}

export function guardPos(g, t) {
  const r = g.route[t % g.route.length];
  return { x: r[0], y: r[1], dir: r[2] };
}

// 같은 턴의 시야/빛 칸 집합 (key = y*W+x)
export function litTiles(b, t, opts = {}) {
  // opts.cairnsReal: 돌탑을 진짜 경비로 취급(정보 없는 플레이어 시뮬레이션)
  if (!b._vis) Object.defineProperty(b, '_vis', { value: new Map(), enumerable: false });
  const visCache = b._vis;
  const key = t;
  if (!opts.nocache && visCache.has(key)) return visCache.get(key);
  const lit = new Set();      // 탐조등
  const seen = new Set();     // 경비 시야
  for (const l of b.lights) {
    const d = DIR[l.seq[(t + (l.phase || 0)) % l.seq.length]];
    const len = Math.hypot(d[0], d[1]);
    const dx = d[0] / len, dy = d[1] / len;
    const cx = l.x + 0.5, cy = l.y + 0.5;
    for (let y = 0; y < b.H; y++) for (let x = 0; x < b.W; x++) {
      if (x === l.x && y === l.y) continue;
      const vx = x + 0.5 - cx, vy = y + 0.5 - cy;
      const dist = Math.hypot(vx, vy);
      if (dist > l.range + 0.01) continue;
      const cos = (vx * dx + vy * dy) / dist;
      if (cos < Math.cos(LIGHT_HALF_ANGLE)) continue;
      if (!lineClear(b, cx, cy, x + 0.5, y + 0.5, l)) continue;
      lit.add(y * b.W + x);
    }
  }
  const watchers = b.guards.map(g => guardPos(g, t));
  for (const w of watchers) {
    const d = DIR[w.dir];
    for (let i = 1; i <= b.vision; i++) {
      const x = w.x + d[0] * i, y = w.y + d[1] * i;
      const tt = tileAt(b, x, y);
      if (tt === null || BLOCK_SIGHT.has(tt)) break;
      seen.add(y * b.W + x);
    }
  }
  const res = { lit, seen };
  if (!opts.nocache) visCache.set(key, res);
  return res;
}

// 돌탑이 진짜 경비처럼 보는 칸(정체를 모르는 돌탑만)
export function cairnSight(b, s) {
  const out = new Set();
  for (const c of b.cairns) {
    if (s.known[c.id]) continue;
    const d = DIR[c.dir];
    for (let i = 1; i <= b.vision; i++) {
      const x = c.x + d[0] * i, y = c.y + d[1] * i;
      const tt = tileAt(b, x, y);
      if (tt === null || BLOCK_SIGHT.has(tt)) break;
      out.add(y * b.W + x);
    }
  }
  return out;
}

function lineClear(b, x0, y0, x1, y1, src) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 4);
  for (let i = 1; i < n; i++) {
    const x = Math.floor(x0 + (x1 - x0) * i / n), y = Math.floor(y0 + (y1 - y0) * i / n);
    if (x === src.x && y === src.y) continue;
    if (x === Math.floor(x1) && y === Math.floor(y1)) continue;
    const t = tileAt(b, x, y);
    if (t && BLOCK_SIGHT.has(t)) return false;
  }
  return true;
}

// ---- 상태 ----
export function initState(b) {
  const hasComp = b.weights[1] != null && b.compStart;
  return {
    t: 0,
    p: { ...b.start },
    c: hasComp ? { ...b.compStart } : null,
    mode: hasComp ? 'hold' : null,   // 'hold' | 'free' | 'carry'
    active: 'p',
    known: {},                       // 본 실루엣 id → true
    status: 'play',                  // play | caught | fell | win | dawn
    cause: null,
    alert: null,                     // 발각 위치
    moved: null,                     // 마지막 이동 정보(연출용)
  };
}

export function cloneState(s) {
  return {
    ...s, p: { ...s.p }, c: s.c ? { ...s.c } : null, known: { ...s.known },
    alert: s.alert ? { ...s.alert } : null, moved: null,
  };
}

export function persons(s) {
  const out = [{ who: 'p', x: s.p.x, y: s.p.y }];
  if (s.c && s.mode !== 'carry') out.push({ who: 'c', x: s.c.x, y: s.c.y });
  return out;
}

function weightOf(b, s, who) {
  if (who === 'p') return b.weights[0] + (s.mode === 'carry' ? b.weights[1] : 0);
  return b.weights[1];
}

function occupiedByWatcher(b, x, y, t) {
  for (const g of b.guards) { const p = guardPos(g, t); if (p.x === x && p.y === y) return g; }
  for (const c of b.cairns) if (c.x === x && c.y === y) return c;
  return null;
}

export function walkable(b, x, y) {
  const t = tileAt(b, x, y);
  if (t === null || BLOCK_MOVE.has(t)) return false;
  if (t === 'g') return !!b.mech?.squeeze;
  if (t === 'w' && b.mech?.noClimb) return false;
  return true;
}

// 이 행동이 가능한가 (UI 하이라이트용)
export function canAct(b, s, a) {
  if (s.status !== 'play') return false;
  if (a.type === 'move') {
    const me = s.active === 'p' ? s.p : s.c;
    const nx = me.x + a.dx, ny = me.y + a.dy;
    if (Math.abs(a.dx) + Math.abs(a.dy) !== 1) return false;
    if (!walkable(b, nx, ny)) return false;
    if (occupiedByWatcher(b, nx, ny, s.t)) return false;
    const other = s.active === 'p' ? s.c : s.p;
    if (other && s.mode !== 'carry' && other.x === nx && other.y === ny) return false;
    return true;
  }
  if (a.type === 'wait') return true;
  if (a.type === 'hold') {
    if (!s.c || s.mode === 'carry') return false;
    if (s.mode === 'hold') return true;
    return Math.abs(s.p.x - s.c.x) + Math.abs(s.p.y - s.c.y) <= 1;
  }
  if (a.type === 'swap') return !!s.c && s.mode !== 'carry';
  if (a.type === 'carry') {
    if (!s.c || b.mech?.noCarry) return false;
    if (s.mode === 'carry') return true;
    if (Math.abs(s.p.x - s.c.x) + Math.abs(s.p.y - s.c.y) > 1) return false;
    return true;
  }
  if (a.type === 'look') {
    const tgt = [...b.guards.map(g => ({ id: g.id, ...guardPos(g, s.t) })), ...b.cairns].find(o => o.id === a.id);
    if (!tgt || s.known[a.id]) return false;
    const me = s.active === 'p' ? s.p : s.c;
    return Math.max(Math.abs(tgt.x - me.x), Math.abs(tgt.y - me.y)) <= 3;
  }
  return false;
}

function detect(b, s, t, opts) {
  const { lit, seen } = litTiles(b, t, opts);
  const cs = opts.cairnsReal ? cairnSight(b, s) : null;
  for (const pr of persons(s)) {
    const tile = tileAt(b, pr.x, pr.y);
    const k = pr.y * b.W + pr.x;
    const g = b.guards.find(g => { const p = guardPos(g, t); return p.x === pr.x && p.y === pr.y; });
    if (g) return { who: pr.who, x: pr.x, y: pr.y, by: g.id, kind: 'guard' };
    if (tile === 'h' || tile === 'E') continue;
    if (lit.has(k)) return { who: pr.who, x: pr.x, y: pr.y, by: 'light', kind: 'light' };
    if (seen.has(k)) return { who: pr.who, x: pr.x, y: pr.y, by: 'guard', kind: 'guard' };
    if (cs && cs.has(k)) return { who: pr.who, x: pr.x, y: pr.y, by: 'cairn', kind: 'guard' };
  }
  return null;
}

function allOut(b, s) {
  return persons(s).every(pr => tileAt(b, pr.x, pr.y) === 'E');
}

// 한 행동 적용 → 새 상태 (불변)
export function step(b, s0, a, opts = {}) {
  if (!canAct(b, s0, a)) return null;
  const s = cloneState(s0);
  // 턴을 쓰지 않는 행동
  if (a.type === 'hold') { s.mode = s.mode === 'hold' ? 'free' : 'hold'; return s; }
  if (a.type === 'swap') { s.active = s.active === 'p' ? 'c' : 'p'; return s; }

  let noiseAt = null;
  if (a.type === 'move') {
    const lead = s.active;
    const me = s[lead];
    const from = { x: me.x, y: me.y };
    me.x += a.dx; me.y += a.dy;
    s.moved = { who: lead, from, to: { x: me.x, y: me.y } };
    if (s.mode === 'carry') { s.c.x = me.x; s.c.y = me.y; }
    else if (s.mode === 'hold') {
      const fol = lead === 'p' ? 'c' : 'p';
      s.moved.follow = { who: fol, from: { ...s[fol] }, to: { ...from } };
      s[fol].x = from.x; s[fol].y = from.y;
    }
    // 얇은 얼음
    for (const pr of persons(s)) {
      if (tileAt(b, pr.x, pr.y) === 'i' && weightOf(b, s, pr.who) > 1) {
        s.status = 'fell'; s.cause = 'ice'; s.alert = { x: pr.x, y: pr.y, who: pr.who };
        return s;
      }
    }
    if (tileAt(b, me.x, me.y) === 'w') noiseAt = { x: me.x, y: me.y };
    if (allOut(b, s)) { s.status = 'win'; s.t += 1; return s; }
  } else if (a.type === 'carry') {
    if (s.mode === 'carry') { s.mode = 'hold'; s.active = 'p'; }
    else { s.mode = 'carry'; s.active = 'p'; s.c.x = s.p.x; s.c.y = s.p.y; }
    for (const pr of persons(s)) {
      if (tileAt(b, pr.x, pr.y) === 'i' && weightOf(b, s, pr.who) > 1) {
        s.status = 'fell'; s.cause = 'ice'; s.alert = { x: pr.x, y: pr.y, who: pr.who }; return s;
      }
    }
  } else if (a.type === 'look') {
    s.known[a.id] = true;
  }
  // 1차 판정: 지금 세계
  let d = detect(b, s, s.t, opts);
  if (d) { s.status = 'caught'; s.cause = d.kind; s.alert = d; return s; }
  // 소리
  if (noiseAt) {
    const hearers = [...b.guards.map(g => ({ id: g.id, ...guardPos(g, s.t) }))];
    if (opts.cairnsReal) hearers.push(...b.cairns.filter(c => !s.known[c.id]));
    for (const g of hearers) {
      if (Math.abs(g.x - noiseAt.x) + Math.abs(g.y - noiseAt.y) <= b.noise) {
        s.status = 'caught'; s.cause = 'noise'; s.alert = { ...noiseAt, by: g.id, kind: 'noise' };
        return s;
      }
    }
  }
  // 세계 진행 (목발: 한 칸 옮기는 데 두 차례)
  const ticks = a.type === 'move' && b.mech?.slow ? 2 : 1;
  for (let i = 0; i < ticks; i++) {
    s.t += 1;
    d = detect(b, s, s.t, opts);
    if (d) { s.status = 'caught'; s.cause = d.kind; s.alert = d; return s; }
  }
  if (s.t >= b.turnLimit) { s.status = 'dawn'; s.cause = 'dawn'; }
  return s;
}

export const MOVES = [
  { type: 'move', dx: 0, dy: -1 }, { type: 'move', dx: 1, dy: 0 },
  { type: 'move', dx: 0, dy: 1 }, { type: 'move', dx: -1, dy: 0 },
];

// ---- BFS solver ----
export function stateKey(b, s) {
  const c = s.c ? (s.c.y * b.W + s.c.x) : 0;
  const m = s.mode === 'hold' ? 1 : s.mode === 'free' ? 2 : s.mode === 'carry' ? 3 : 0;
  let km = 0; b.cairns.forEach((cn, i) => { if (s.known[cn.id]) km |= 1 << i; });
  return (((((s.t * 1024 + (s.p.y * b.W + s.p.x)) * 1024 + c) * 4 + m) * 2 + (s.active === 'p' ? 0 : 1)) * 4 + km);
}

export function actionsFor(b, s0, opts = {}) {
  const acts = [...MOVES, { type: 'wait' }];
  if (s0.c) { acts.push({ type: 'hold' }, { type: 'swap' }); if (!b.mech?.noCarry) acts.push({ type: 'carry' }); }
  if (opts.cairnsReal && opts.allowLook) for (const c of b.cairns) acts.push({ type: 'look', id: c.id });
  return acts;
}

// opts.from: 시작 상태(힌트용), opts.cairnsReal: 정체 모르는 돌탑을 진짜로 취급
export function solve(b, opts = {}) {
  const s0 = opts.from ? cloneState(opts.from) : initState(b);
  const acts = actionsFor(b, s0, opts);
  const seen = new Map();
  const q = [s0];
  seen.set(stateKey(b, s0), null);
  let head = 0, expanded = 0;
  while (head < q.length) {
    const s = q[head++];
    expanded++;
    for (const a of acts) {
      const n = step(b, s, a, opts);
      if (!n) continue;
      if (n.status === 'win') {
        const path = [a];
        let k = stateKey(b, s);
        while (seen.get(k)) { const e = seen.get(k); path.unshift(e.a); k = e.prev; }
        return { ok: true, path, turns: n.t - s0.t, endT: n.t, expanded };
      }
      if (n.status !== 'play') continue;
      const k = stateKey(b, n);
      if (seen.has(k)) continue;
      seen.set(k, { prev: stateKey(b, s), a });
      q.push(n);
    }
  }
  return { ok: false, expanded };
}

// 해법 경로를 따라가며 각 차례의 위치(힌트 점선용)
export function tracePath(b, s0, path, opts = {}) {
  let s = cloneState(s0);
  const out = [{ p: { ...s.p }, c: s.c ? { ...s.c } : null, a: null, t: s.t }];
  for (const a of path) { s = step(b, s, a, opts); if (!s) break; out.push({ p: { ...s.p }, c: s.c ? { ...s.c } : null, a, t: s.t, active: s.active, mode: s.mode }); }
  return out;
}

// 난이도 지표: 최단 턴, 기다림 수, 판단 비트(최단 경로 위 각 차례에서 '살아남아 풀 수 있는' 행동의 비율로 계산한 정보량),
// 평균 선택지(안전하게 둘 수 있는 행동 수)
export function analyze(b, opts = {}) {
  const s0 = initState(b);
  const acts = actionsFor(b, s0, opts);
  const idx = new Map(); const states = []; const edges = [];
  const add = s => { const k = stateKey(b, s); if (idx.has(k)) return idx.get(k); const i = states.length; idx.set(k, i); states.push(s); edges.push(null); return i; };
  add(s0);
  const winIdx = -1;
  for (let h = 0; h < states.length; h++) {
    const s = states[h]; const e = [];
    for (const a of acts) {
      const n = step(b, s, a, opts);
      if (!n) continue;
      if (n.status === 'win') { e.push({ a, to: winIdx }); continue; }
      if (n.status !== 'play') { e.push({ a, to: null }); continue; }
      e.push({ a, to: add(n) });
    }
    edges[h] = e;
    if (states.length > 3e6) break;
  }
  // 거꾸로: 이길 수 있는 상태
  const can = new Uint8Array(states.length);
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = states.length - 1; i >= 0; i--) {
      if (can[i]) continue;
      if (edges[i] && edges[i].some(e => e.to === winIdx || (e.to != null && e.to >= 0 && can[e.to]))) { can[i] = 1; changed = true; }
    }
  }
  const r = solve(b, opts);
  if (!r.ok) return { ok: false };
  let s = s0, bits = 0, safeSum = 0, legalSum = 0, steps = 0, traps = 0;
  for (const a of r.path) {
    const i = idx.get(stateKey(b, s));
    const e = edges[i] || [];
    // 턴을 쓰지 않는 행동(손·바꾸기)은 제외하고 센다
    const real = e.filter(x => !['hold', 'swap'].includes(x.a.type));
    if (real.length) {
      const good = real.filter(x => x.to === winIdx || (x.to != null && x.to >= 0 && can[x.to])).length;
      const safe = real.filter(x => x.to !== null).length;
      bits += Math.log2(real.length / Math.max(1, good));
      traps += real.length - safe;
      safeSum += safe; legalSum += real.length; steps++;
    }
    s = step(b, s, a, opts);
  }
  return {
    ok: true, turns: r.turns, actions: r.path.length,
    waits: r.path.filter(a => a.type === 'wait').length,
    bits: +bits.toFixed(2), traps, avgSafe: +(safeSum / Math.max(1, steps)).toFixed(2), avgLegal: +(legalSum / Math.max(1, steps)).toFixed(2),
    states: states.length, path: r.path,
  };
}

export function actLabel(a) {
  if (a.type === 'move') return a.dy === -1 ? '↑' : a.dy === 1 ? '↓' : a.dx === 1 ? '→' : '←';
  return { wait: '·', hold: '손', swap: '⇄', carry: '업', look: '봄' }[a.type] || a.type;
}
