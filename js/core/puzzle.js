// 턴제 잠입 퍼즐 규칙 v4 — '한 판 한 깨달음' (DOM 없음 — node solver/sim에서도 그대로 사용)
// 좌표: x 오른쪽, y 아래쪽. y=0 이 건너편(목표), 아래가 출발 둑.
//
// v4에서 바뀐 것: 경비는 시간표대로만 움직이지 않는다. 소리를 들으면 그쪽으로 걸어가 살피고(유인),
// 짐짝(문짝)은 밀 수 있어 빛·시선을 가리거나 물·얇은 얼음에 빠뜨려 다리가 된다.
// 해법의 핵심은 기다림이 아니라 상호작용이다.

export const DIR = {
  N: [0, -1], NE: [1, -1], E: [1, 0], SE: [1, 1],
  S: [0, 1], SW: [-1, 1], W: [-1, 0], NW: [-1, -1],
};
const D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const D4N = ['N', 'E', 'S', 'W'];

export const TILE = {
  SNOW: '.', ROCK: '#', WATER: '~', ICE: 'I', THIN: 'i', HIDE: 'h', WALL: 'w',
  START: 'S', COMP: 'C', EXIT: 'E', TOWER: 'T', GAP: 'g', PLANK: '=',
};

// g = 담 밑 틈: 혼자인 가벼운 아이(소년)만 빠져나간다.
const BLOCK_MOVE = new Set(['#', '~', 'T']);
const BLOCK_SIGHT = new Set(['#', 'T', 'g']);
const GUARD_WALK = new Set(['.', 'I', 'h', 'w', '=']);   // 경비는 얇은 얼음·물·건너편 둑에 들어가지 않는다
const CRATE_ON = new Set(['.', 'I', 'h', '=', 'E']);
const CRATE_SINK = new Set(['~', 'i']);                  // 짐짝이 빠지면 그 칸은 판자 다리(=)

// 인물별 퍼즐 메커닉
// squeeze: 담 밑 틈(g)을 지난다(소년) · slow: 한 칸에 두 차례(목발) · noClimb: 담(w)을 넘지 못한다(업은 사람)
// carried: 등에 누군가를 업고 있다(그림만) · 동행(딸)은 짐짝을 밀지 못하고 돌을 던지지 못한다
export const MECH_DEFAULT = { squeeze: false, slow: false, noClimb: false, noCarry: true, carried: false };
export const LIGHT_HALF_ANGLE = 25 * Math.PI / 180;
export const LOOK_TURNS = 2;     // 소리 난 자리에 도착해 살피는 차례 수
export const THROW_RANGE = 3;    // 돌을 던질 수 있는 거리(맨해튼)

const gcd = (a, b) => b ? gcd(b, a % b) : a;

// ---- 보드 준비 ----
// opts: char, weights, mech, rain, shift(교대: shift 경비 빠짐), trib(지류 격자), bribe(매수: bribe 경비 빠짐),
//       alert(순찰 강화: 시야 +1), extraStones(계획에서 챙긴 돌)
export function prepareBoard(def0, opts = {}) {
  const v = (opts.char && def0.variants?.[opts.char]) || {};
  const def = { ...def0, ...v };
  const src = (opts.trib && def.trib) ? def.trib : def.grid;
  const grid = src.map(r => r.replace(/\s+/g, ''));
  const H = grid.length, W = grid[0].length;
  const tiles = [];
  let start = null, comp = null;
  const crates = [], pickups = [];
  for (let y = 0; y < H; y++) {
    tiles.push([]);
    for (let x = 0; x < W; x++) {
      let c = grid[y][x];
      if (c === 'S') { start = { x, y }; c = '.'; }
      else if (c === 'C') { comp = { x, y }; c = '.'; }
      else if (c === 'B') { crates.push({ x, y }); c = '.'; }
      else if (c === 'b') { crates.push({ x, y }); c = 'I'; }
      else if (c === 'o') { pickups.push({ x, y }); c = '.'; }
      tiles[y].push(c);
    }
  }
  const rain = !!opts.rain;
  const guards = (def.guards || [])
    .filter(g => !(opts.shift && g.shift) && !(opts.bribe && g.bribe))
    .map((g, i) => ({ id: 'g' + i, ...g, route: g.route || [[g.x, g.y, g.dir || 'S']] }));
  const lights = (def.lights || []).map(l => ({ ...l, range: l.range - (rain ? 1 : 0) }));
  let L = 1; for (const l of lights) L = L * l.seq.length / gcd(L, l.seq.length);
  const b = {
    id: def.id, def, W, H, tiles, start, compStart: comp,
    rain, shift: !!opts.shift, trib: !!opts.trib, bribe: !!opts.bribe, alert: !!opts.alert,
    lights, L,
    guards,
    cairns: (def.cairns || []).map((c, i) => ({ id: 'c' + i, ...c })),
    crates, pickups,
    stones0: (def.stones || 0) + (opts.extraStones || 0),
    vision: Math.min(2, (rain ? 1 : 2) + (opts.alert ? 1 : 0)),
    noise: def.noise || 2,
    turnLimit: (def.turnLimit || 30) * (opts.mech?.slow ? 2 : 1),
    weights: opts.weights || [1, null],
    mech: { ...MECH_DEFAULT, ...(opts.mech || {}) },
  };
  return b;
}

// 정적 타일(판자 다리 반영은 tileS)
export function tileAt(b, x, y) {
  if (x < 0 || y < 0 || x >= b.W || y >= b.H) return null;
  return b.tiles[y][x];
}
export function tileS(b, s, x, y) {
  const t = tileAt(b, x, y);
  if (t === null) return null;
  if (s && s.cr) for (const c of s.cr) if (c.sunk && c.x === x && c.y === y) return '=';
  return t;
}
export function crateAt(s, x, y) { return s.cr ? s.cr.findIndex(c => !c.sunk && c.x === x && c.y === y) : -1; }
function guardAt(s, x, y) { return s.g.find(g => g.x === x && g.y === y) || null; }
function cairnAt(b, x, y) { return b.cairns.find(c => c.x === x && c.y === y) || null; }

// 하위 호환: 시간표 위치(순찰 경로). v4 화면은 상태(s.g)를 쓴다.
export function guardPos(g, t) {
  const r = g.route[t % g.route.length];
  return { x: r[0], y: r[1], dir: r[2] };
}

function sightBlocked(b, s, x, y) {
  const t = tileAt(b, x, y);
  if (t === null || BLOCK_SIGHT.has(t)) return true;
  return crateAt(s, x, y) >= 0;
}

// 탐조등 칸 (짐짝이 그림자를 만든다)
export function litTiles(b, s) {
  const out = new Set();
  if (!b.lights.length) return { lit: out };
  if (!b._lc) Object.defineProperty(b, '_lc', { value: new Map(), enumerable: false });
  const ck = (s.t % b.L) + '|' + (s.cr || []).filter(c => !c.sunk).map(c => c.x + ',' + c.y).join(';');
  if (b._lc.has(ck)) return b._lc.get(ck);
  for (const l of b.lights) {
    const d = DIR[l.seq[(s.t + (l.phase || 0)) % l.seq.length]];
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
      if (!lineClear(b, s, cx, cy, x + 0.5, y + 0.5, l)) continue;
      out.add(y * b.W + x);
    }
  }
  const res = { lit: out };
  b._lc.set(ck, res);
  return res;
}

function lineClear(b, s, x0, y0, x1, y1, src) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 4);
  for (let i = 1; i < n; i++) {
    const x = Math.floor(x0 + (x1 - x0) * i / n), y = Math.floor(y0 + (y1 - y0) * i / n);
    if (x === src.x && y === src.y) continue;
    if (x === Math.floor(x1) && y === Math.floor(y1)) continue;
    if (tileAt(b, x, y) !== null && sightBlocked(b, s, x, y)) return false;
  }
  return true;
}

// 경비 시야 칸
export function seenTiles(b, s, opts = {}) {
  const out = new Set();
  const watchers = s.g.map(g => ({ x: g.x, y: g.y, dir: g.dir }));
  if (opts.cairnsReal) for (const c of b.cairns) if (!s.known[c.id]) watchers.push(c);
  for (const w of watchers) {
    const d = DIR[w.dir];
    for (let i = 1; i <= b.vision; i++) {
      const x = w.x + d[0] * i, y = w.y + d[1] * i;
      if (sightBlocked(b, s, x, y)) break;
      out.add(y * b.W + x);
    }
  }
  return out;
}
export function cairnSight(b, s) {
  const out = new Set();
  for (const c of b.cairns) {
    if (s.known[c.id]) continue;
    const d = DIR[c.dir];
    for (let i = 1; i <= b.vision; i++) {
      const x = c.x + d[0] * i, y = c.y + d[1] * i;
      if (sightBlocked(b, s, x, y)) break;
      out.add(y * b.W + x);
    }
  }
  return out;
}

// ---- 상태 ----
export function initState(b) {
  const hasComp = b.weights[1] != null && b.compStart;
  return {
    t: 0,
    p: { ...b.start },
    c: hasComp ? { ...b.compStart } : null,
    mode: hasComp ? (Math.abs(b.start.x - b.compStart.x) + Math.abs(b.start.y - b.compStart.y) <= 1 ? 'hold' : 'free') : null,
    active: 'p',
    known: {},
    g: b.guards.map(g => { const r = g.route[0]; return { id: g.id, x: r[0], y: r[1], dir: r[2], st: 'post', i: 0, tx: -1, ty: -1, w: 0 }; }),
    cr: b.crates.map(c => ({ x: c.x, y: c.y, sunk: false })),
    stones: b.stones0,
    picked: 0,
    status: 'play',                  // play | caught | fell | win | dawn
    cause: null,
    alert: null,
    moved: null,
    ev: null,                        // 이번 행동의 상호작용: push | sink | noise | throw | look | pick
    noise: null,
    heard: [],
  };
}

export function cloneState(s) {
  return {
    ...s, p: { ...s.p }, c: s.c ? { ...s.c } : null, known: { ...s.known },
    g: s.g.map(g => ({ ...g })), cr: s.cr.map(c => ({ ...c })),
    alert: s.alert ? { ...s.alert } : null, moved: null, ev: null, noise: null, heard: [],
  };
}

export function persons(s) {
  const out = [{ who: 'p', x: s.p.x, y: s.p.y }];
  if (s.c) out.push({ who: 'c', x: s.c.x, y: s.c.y });
  return out;
}

function weightOf(b, s, who) { return who === 'p' ? b.weights[0] : b.weights[1]; }

export function walkable(b, x, y, s = null, who = 'p') {
  const t = s ? tileS(b, s, x, y) : tileAt(b, x, y);
  if (t === null || BLOCK_MOVE.has(t)) return false;
  if (t === 'g') return who === 'c' ? b.weights[1] <= 1 : (!!b.mech?.squeeze && b.weights[1] == null);
  if (t === 'w' && b.mech?.noClimb) return false;
  return true;
}

const adj = (a, c) => Math.abs(a.x - c.x) + Math.abs(a.y - c.y) <= 1;
const canPush = (b, who) => who === 'p';
const canThrow = (b, who) => who === 'p';

// 행동 앞에 붙는 동행 설정(solver 매크로): a.who = 움직일 사람, a.hold = 손잡음 여부
function withConfig(b, s, a) {
  if (a.who == null && a.hold == null) return s;
  if (!s.c) return s;
  const n = { ...s };
  if (a.hold != null) {
    if (a.hold && s.mode !== 'hold' && !adj(s.p, s.c)) return null;
    n.mode = a.hold ? 'hold' : 'free';
  }
  if (a.who) n.active = a.who;
  return n;
}

// 이 행동이 가능한가
export function canAct(b, s0, a, opts = {}) {
  if (s0.status !== 'play') return false;
  const s = withConfig(b, s0, a);
  if (!s) return false;
  const who = s.active;
  const me = who === 'p' ? s.p : s.c;
  const other = who === 'p' ? s.c : s.p;
  if (a.type === 'move') {
    if (Math.abs(a.dx) + Math.abs(a.dy) !== 1) return false;
    const nx = me.x + a.dx, ny = me.y + a.dy;
    if (guardAt(s, nx, ny) || cairnAt(b, nx, ny)) return false;
    if (other && other.x === nx && other.y === ny) return false;
    const ci = crateAt(s, nx, ny);
    if (ci >= 0) {
      if (opts.noInteract || !canPush(b, who)) return false;
      const bx = nx + a.dx, by = ny + a.dy;
      const bt = tileS(b, s, bx, by);
      if (bt === null || (!CRATE_ON.has(bt) && !CRATE_SINK.has(bt))) return false;
      if (crateAt(s, bx, by) >= 0 || guardAt(s, bx, by) || cairnAt(b, bx, by)) return false;
      if ((s.p.x === bx && s.p.y === by) || (s.c && s.c.x === bx && s.c.y === by)) return false;
    }
    if (!walkable(b, nx, ny, s, who)) return false;
    // 손잡고 끌려오는 사람도 앞사람이 있던 칸에 들어갈 수 있어야 한다(엄마는 담 밑 틈을 못 지난다)
    if (s.mode === 'hold' && other && !walkable(b, me.x, me.y, s, who === 'p' ? 'c' : 'p')) return false;
    if (opts.noInteract && tileS(b, s, nx, ny) === 'w') return false;
    return true;
  }
  if (a.type === 'wait') return true;
  if (a.type === 'throw') {
    if (opts.noInteract || s.stones <= 0 || !canThrow(b, who)) return false;
    const d = Math.abs(a.x - me.x) + Math.abs(a.y - me.y);
    if (d < 1 || d > THROW_RANGE) return false;
    const t = tileAt(b, a.x, a.y);
    return t !== null && t !== '#' && t !== 'T';
  }
  if (a.type === 'hold') {
    if (!s.c) return false;
    if (s.mode === 'hold') return true;
    return adj(s.p, s.c);
  }
  if (a.type === 'swap') return !!s.c;
  if (a.type === 'look') {
    if (opts.noInteract) return false;
    const tgt = b.cairns.find(o => o.id === a.id);   // 살피기는 돌탑(사람처럼 보이는 것)만
    if (!tgt || s.known[a.id]) return false;
    return Math.max(Math.abs(tgt.x - me.x), Math.abs(tgt.y - me.y)) <= 3;
  }
  return false;
}

function detect(b, s, opts) {
  const { lit } = litTiles(b, s);
  const seen = seenTiles(b, s, opts);
  for (const pr of persons(s)) {
    const tile = tileS(b, s, pr.x, pr.y);
    const k = pr.y * b.W + pr.x;
    const g = guardAt(s, pr.x, pr.y);
    if (g) return { who: pr.who, x: pr.x, y: pr.y, by: g.id, kind: 'guard' };
    if (tile === 'h' || tile === 'E') continue;
    if (lit.has(k)) return { who: pr.who, x: pr.x, y: pr.y, by: 'light', kind: 'light' };
    if (seen.has(k)) return { who: pr.who, x: pr.x, y: pr.y, by: 'guard', kind: 'guard' };
  }
  return null;
}

function allOut(b, s) {
  return persons(s).every(pr => tileAt(b, pr.x, pr.y) === 'E');
}

// ---- 경비 움직임 ----
// 소리 난 자리(또는 가장 가까이 갈 수 있는 칸)까지 최단 길로 한 칸
function guardBFS(b, s, g) {
  const W = b.W, N = W * b.H;
  const prev = new Int32Array(N).fill(-2);
  const dist = new Int32Array(N).fill(-1);
  const q = [g.y * W + g.x];
  prev[q[0]] = -1; dist[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const k = q[h], x = k % W, y = (k / W) | 0;
    for (const [dx, dy] of D4) {
      const nx = x + dx, ny = y + dy;
      const t = tileS(b, s, nx, ny);
      if (t === null || !GUARD_WALK.has(t)) continue;
      if (crateAt(s, nx, ny) >= 0 || cairnAt(b, nx, ny)) continue;
      const nk = ny * W + nx;
      if (prev[nk] !== -2) continue;
      prev[nk] = k; dist[nk] = dist[k] + 1; q.push(nk);
    }
  }
  return { prev, dist, reach: q };
}

function moveToward(b, s, g, tx, ty) {
  const { prev, dist, reach } = guardBFS(b, s, g);
  const W = b.W;
  let dest = ty * W + tx;
  if (tx < 0 || ty < 0 || tx >= W || ty >= b.H || dist[dest] < 0) {
    let best = null, bs = 1e9;
    for (const k of reach) {
      const x = k % W, y = (k / W) | 0;
      const sc = (Math.abs(x - tx) + Math.abs(y - ty)) * 100 + dist[k];
      if (sc < bs) { bs = sc; best = k; }
    }
    dest = best;
  }
  const here = g.y * W + g.x;
  if (dest === here) return true;
  let k = dest;
  while (prev[k] !== here) k = prev[k];
  const nx = k % W, ny = (k / W) | 0;
  g.dir = D4N[D4.findIndex(([dx, dy]) => dx === nx - g.x && dy === ny - g.y)];
  g.x = nx; g.y = ny;
  return k === dest;
}

function faceToward(g, tx, ty) {
  const dx = tx - g.x, dy = ty - g.y;
  if (!dx && !dy) return;
  g.dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'S' : 'N');
}

function advanceGuard(b, s, g) {
  const def = b.guards.find(d => d.id === g.id);
  const r = def.route;
  if (g.st === 'post') {
    g.i = (g.i + 1) % r.length;
    [g.x, g.y, g.dir] = r[g.i];
  } else if (g.st === 'go') {
    const arrived = moveToward(b, s, g, g.tx, g.ty);
    if (arrived) { g.st = 'look'; g.w = LOOK_TURNS; if (g.x !== g.tx || g.y !== g.ty) faceToward(g, g.tx, g.ty); }
  } else if (g.st === 'look') {
    g.w -= 1;
    if (g.w <= 0) { g.st = 'back'; g.tx = -1; g.ty = -1; }
  } else if (g.st === 'back') {
    const [px, py, pd] = r[g.i];
    const arrived = moveToward(b, s, g, px, py);
    if (arrived) { g.st = 'post'; g.dir = pd; }
  }
}

// 소리: 반경 안 경비가 그 자리로 간다
function makeNoise(b, s, x, y, opts) {
  s.noise = { x, y };
  for (const g of s.g) {
    if (Math.abs(g.x - x) + Math.abs(g.y - y) <= b.noise) {
      g.st = 'go'; g.tx = x; g.ty = y; g.w = 0;
      s.heard.push(g.id);
    }
  }
}

// 한 행동 적용 → 새 상태 (불변)
export function step(b, s0, a, opts = {}) {
  if (!canAct(b, s0, a, opts)) return null;
  const s = cloneState(withConfig(b, s0, a));
  // 턴을 쓰지 않는 행동
  if (a.type === 'hold') { s.mode = s.mode === 'hold' ? 'free' : 'hold'; return s; }
  if (a.type === 'swap') { s.active = s.active === 'p' ? 'c' : 'p'; return s; }

  let noiseAt = null;
  if (a.type === 'move') {
    const lead = s.active;
    const me = s[lead];
    const from = { x: me.x, y: me.y };
    const nx = me.x + a.dx, ny = me.y + a.dy;
    const ci = crateAt(s, nx, ny);
    if (ci >= 0) {
      const c = s.cr[ci];
      c.x += a.dx; c.y += a.dy;
      const bt = tileS(b, s, c.x, c.y);
      if (CRATE_SINK.has(bt)) { c.sunk = true; s.ev = 'sink'; } else s.ev = 'push';
      s.pushed = { from: { x: nx, y: ny }, to: { x: c.x, y: c.y }, sunk: c.sunk };
    }
    me.x = nx; me.y = ny;
    s.moved = { who: lead, from, to: { x: me.x, y: me.y } };
    if (s.mode === 'hold' && s.c) {
      const fol = lead === 'p' ? 'c' : 'p';
      s.moved.follow = { who: fol, from: { ...s[fol] }, to: { ...from } };
      s[fol].x = from.x; s[fol].y = from.y;
    }
    // 돌 줍기
    b.pickups.forEach((pk, i) => {
      if (s.picked & (1 << i)) return;
      for (const pr of persons(s)) if (pr.x === pk.x && pr.y === pk.y) { s.picked |= 1 << i; s.stones += 1; s.ev = s.ev || 'pick'; }
    });
    // 얇은 얼음
    for (const pr of persons(s)) {
      if (tileS(b, s, pr.x, pr.y) === 'i' && weightOf(b, s, pr.who) > 1) {
        s.status = 'fell'; s.cause = 'ice'; s.alert = { x: pr.x, y: pr.y, who: pr.who };
        return s;
      }
    }
    if (tileS(b, s, me.x, me.y) === 'w') { noiseAt = { x: me.x, y: me.y }; s.ev = 'noise'; }
    if (allOut(b, s)) { s.status = 'win'; s.t += 1; return s; }
  } else if (a.type === 'throw') {
    s.stones -= 1;
    noiseAt = { x: a.x, y: a.y };
    s.ev = 'throw';
  } else if (a.type === 'look') {
    s.known[a.id] = true;
    s.ev = 'look';
  }
  // 1차 판정: 지금 세계
  let d = detect(b, s, opts);
  if (d) { s.status = 'caught'; s.cause = d.kind; s.alert = d; return s; }
  // 소리 → 경비가 그쪽으로
  if (noiseAt) makeNoise(b, s, noiseAt.x, noiseAt.y, opts);
  // 세계 진행 (목발: 한 칸 옮기는 데 두 차례)
  const ticks = a.type === 'move' && b.mech?.slow ? 2 : 1;
  for (let i = 0; i < ticks; i++) {
    s.t += 1;
    for (const g of s.g) advanceGuard(b, s, g);
    d = detect(b, s, opts);
    if (d) { s.status = 'caught'; s.cause = d.kind; s.alert = d; return s; }
  }
  if (s.t >= b.turnLimit) { s.status = 'dawn'; s.cause = 'dawn'; }
  return s;
}

export const MOVES = [
  { type: 'move', dx: 0, dy: -1 }, { type: 'move', dx: 1, dy: 0 },
  { type: 'move', dx: 0, dy: 1 }, { type: 'move', dx: -1, dy: 0 },
];

// ---- solver ----
export function stateKey(b, s) {
  let km = 0; b.cairns.forEach((cn, i) => { if (s.known[cn.id]) km |= 1 << i; });
  return (b.L > 1 ? s.t % b.L : 0) + '|' + s.p.x + ',' + s.p.y + '|' + (s.c ? s.c.x + ',' + s.c.y + s.mode[0] + s.active : '') + '|' +
    s.g.map(g => g.x + ',' + g.y + g.dir + g.st[0] + g.i + ',' + g.tx + ',' + g.ty + ',' + g.w).join(';') + '|' +
    s.cr.map(c => c.x + ',' + c.y + (c.sunk ? 's' : '')).join(';') + '|' + s.stones + '|' + s.picked + '|' + km;
}

function throwTargets(b, s, me) {
  const out = [];
  for (let y = 0; y < b.H; y++) for (let x = 0; x < b.W; x++) {
    const d = Math.abs(x - me.x) + Math.abs(y - me.y);
    if (d >= 1 && d <= THROW_RANGE) out.push({ type: 'throw', x, y });
  }
  return out;
}

// solver 행동(매크로): 동행 판에서는 '누가·손잡음' 설정 + 한 차례 행동을 한 수로 센다
export function actionsFor(b, s, opts = {}) {
  const base = (st) => {
    const me = st.active === 'p' ? st.p : st.c;
    const acts = [...MOVES, { type: 'wait' }];
    if (st.stones > 0 && !opts.noInteract) acts.push(...throwTargets(b, st, me));
    if (opts.cairnsReal && opts.allowLook) for (const c of b.cairns) acts.push({ type: 'look', id: c.id });
    return acts;
  };
  if (!s.c) return base(s);
  const out = [];
  for (const who of ['p', 'c']) for (const hold of [true, false]) {
    const cs = withConfig(b, s, { who, hold });
    if (!cs) continue;
    for (const a of base(cs)) out.push({ ...a, who, hold });
  }
  return out;
}

// opts.from: 시작 상태(힌트용), opts.cairnsReal: 정체 모르는 돌탑을 진짜로 취급, opts.noInteract: 상호작용 금지
export function solve(b, opts = {}) {
  const s0 = opts.from ? cloneState(opts.from) : initState(b);
  const seen = new Map();
  const q = [s0];
  seen.set(stateKey(b, s0), null);
  let head = 0, expanded = 0;
  const cap = opts.cap || 400000;
  while (head < q.length) {
    const s = q[head++];
    if (++expanded > cap) break;
    for (const a of actionsFor(b, s, opts)) {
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

// 해법 경로를 따라가며 각 차례의 위치
export function tracePath(b, s0, path, opts = {}) {
  let s = cloneState(s0);
  const out = [{ s, a: null }];
  for (const a of path) { s = step(b, s, a, opts); if (!s) break; out.push({ s, a }); }
  return out;
}

export const INTERACT = new Set(['push', 'sink', 'noise', 'throw', 'look']);

// 재미 지표: 최단 수, 상호작용 수, 기다림 비율, 최단 해법 개수, 상호작용 없이 풀리는가, 탐욕 경로 실패, 판단 비트
export function analyze(b, opts = {}) {
  const s0 = initState(b);
  const idx = new Map(); const states = []; const depth = []; const edges = [];
  const add = (s, d) => { const k = stateKey(b, s); if (idx.has(k)) return idx.get(k); const i = states.length; idx.set(k, i); states.push(s); depth.push(d); edges.push(null); return i; };
  add(s0, 0);
  const WIN = -1;
  let opt = Infinity;
  for (let h = 0; h < states.length; h++) {
    const s = states[h]; const e = []; const seenTo = new Set();
    if (depth[h] > opt + 1) { edges[h] = []; continue; }
    for (const a of actionsFor(b, s, opts)) {
      const n = step(b, s, a, opts);
      if (!n) continue;
      let to;
      if (n.status === 'win') { to = WIN; opt = Math.min(opt, depth[h] + 1); }
      else if (n.status !== 'play') to = null;
      else to = add(n, depth[h] + 1);
      const ek = to === null ? 'x' + e.length : String(to);
      if (seenTo.has(ek)) continue;
      seenTo.add(ek);
      e.push({ a, to, ev: n.ev });
    }
    edges[h] = e;
    if (states.length > 600000) break;
  }
  if (opt === Infinity) return { ok: false, states: states.length };
  // 이길 수 있는 상태(거꾸로)
  const can = new Uint8Array(states.length);
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = states.length - 1; i >= 0; i--) {
      if (can[i] || !edges[i]) continue;
      if (edges[i].some(e => e.to === WIN || (e.to != null && e.to >= 0 && can[e.to]))) { can[i] = 1; changed = true; }
    }
  }
  // 최단 해법 개수(층별 경로 수), 최단+1 해법 개수
  const cnt = new Float64Array(states.length); cnt[0] = 1;
  let nOpt = 0, nOpt1 = 0;
  const order = [...states.keys()].sort((a, c) => depth[a] - depth[c]);
  for (const i of order) {
    if (!cnt[i]) continue;
    for (const e of edges[i] || []) {
      if (e.to === WIN) { if (depth[i] + 1 === opt) nOpt += cnt[i]; else if (depth[i] + 1 === opt + 1) nOpt1 += cnt[i]; }
      else if (e.to != null && e.to >= 0 && depth[e.to] === depth[i] + 1) cnt[e.to] += cnt[i];
    }
  }
  const r = solve(b, opts);
  // 판단 비트: 최단 경로 위 각 차례에서 log2(행동 수 / 여전히 풀 수 있는 행동 수)
  let s = s0, bits = 0, traps = 0, legalSum = 0, steps = 0;
  const evs = [];
  for (const a of r.path) {
    const i = idx.get(stateKey(b, s));
    const e = edges[i] || [];
    if (e.length) {
      const good = e.filter(x => x.to === WIN || (x.to != null && x.to >= 0 && can[x.to])).length;
      bits += Math.log2(e.length / Math.max(1, good));
      traps += e.filter(x => x.to === null).length;
      legalSum += e.length; steps++;
    }
    s = step(b, s, a, opts);
    evs.push(s.ev);
  }
  const ni = solve(b, { ...opts, noInteract: true });
  return {
    ok: true, turns: r.turns, actions: r.path.length,
    waits: r.path.filter(a => a.type === 'wait').length,
    interacts: evs.filter(e => INTERACT.has(e)).length,
    evs,
    nOpt, nOpt1,
    noInteract: ni.ok ? ni.path.length : null,
    greedy: greedyFails(b, opts),
    bits: +bits.toFixed(2), traps, avgLegal: +(legalSum / Math.max(1, steps)).toFixed(2),
    states: states.length, path: r.path,
  };
}

// 탐욕 경로: 위협·짐짝을 무시하고 목표 줄까지 가장 짧은 길로 곧장(기다림·상호작용 없이) 가면 실패해야 한다
export function greedyFails(b, opts = {}) {
  let s = initState(b);
  for (let guard = 0; guard < 40 && s.status === 'play'; guard++) {
    const who = s.c ? (tileAt(b, s.p.x, s.p.y) === 'E' ? 'c' : 'p') : 'p';
    if (s.c) { s = { ...s, active: who, mode: 'free' }; }
    const me = s[who];
    // 지형만 보는 BFS(짐짝은 막힘, 담은 지나감)
    const W = b.W, prev = new Map(), q = [me.y * W + me.x]; prev.set(q[0], -1);
    let goal = -1;
    for (let h = 0; h < q.length; h++) {
      const k = q[h], x = k % W, y = (k / W) | 0;
      if (tileAt(b, x, y) === 'E') { goal = k; break; }
      for (const [dx, dy] of D4) {
        const nx = x + dx, ny = y + dy, nk = ny * W + nx;
        if (prev.has(nk) || !walkable(b, nx, ny, s, who) || crateAt(s, nx, ny) >= 0) continue;
        if (tileS(b, s, nx, ny) === 'i' && (who === 'p' ? b.weights[0] : b.weights[1]) > 1) continue;
        prev.set(nk, k); q.push(nk);
      }
    }
    if (goal < 0) return true;
    let k = goal; while (prev.get(k) !== me.y * W + me.x) k = prev.get(k);
    const nx = k % W, ny = (k / W) | 0;
    const n = step(b, s, { type: 'move', dx: nx - me.x, dy: ny - me.y }, opts);
    if (!n) return true;   // 경비가 길을 막고 있다
    s = n;
  }
  return s.status !== 'win';
}

export function actLabel(a) {
  const w = a.who === 'c' ? 'ㄷ' : '';
  if (a.type === 'move') return w + (a.dy === -1 ? '↑' : a.dy === 1 ? '↓' : a.dx === 1 ? '→' : '←');
  if (a.type === 'throw') return `돌(${a.x},${a.y})`;
  return w + ({ wait: '·', hold: '손', swap: '⇄', look: '봄' }[a.type] || a.type);
}
