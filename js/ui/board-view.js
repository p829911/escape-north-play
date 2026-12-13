// 퍼즐 보드 Canvas 렌더러: 원근 디오라마, 눈·안개·빛. 로직은 core/puzzle.js.
import { litTiles, seenTiles, tileAt, tileS, crateAt, DIR, canAct, step, walkable, THROW_RANGE } from '../core/puzzle.js';

const P = {
  bg0: '#1a2230', bg1: '#0f141c',
  snow: [96, 108, 126], snowFar: [84, 96, 114],
  ice: [60, 76, 98], thin: [78, 96, 120], water: [17, 24, 35],
  rock: '#232a36', rockLit: '#3a4556', rockCap: '#b5bfcb',
  earth0: '#1d2430', earth1: '#0d1118',
  fig: '#0e1219', rim: 'rgba(170,186,206,0.32)',
  light: [242, 230, 200], cool: [196, 212, 232],
  accent: '#c27a4a',
};

const ease = k => 1 - Math.pow(1 - k, 3);
const lerp = (a, b, k) => a + (b - a) * k;
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
function hash(x, y, s = 0) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function angOf(d) { const v = DIR[d]; return Math.atan2(v[1], v[0]); }
function angLerp(a, b, k) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; }

export class BoardView {
  constructor(canvas, board, opts = {}) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.b = board;
    this.chars = opts.chars || { p: 'boy', c: null };
    this.insets = { top: 70, bottom: 110 };
    this.pitch = 0.8; this.dist = 15;
    this.state = null; this.prev = null; this.t0 = 0; this.dur = 280;
    this.hover = null;
    this.inspect = null;        // 터치로 살펴보는 칸 {x,y,until}
    this.hintNext = null;       // 힌트 2단계: 다음 한 수 {x,y} 또는 {act}
    this.hintPath = null;       // 힌트 3단계: 경로 [{x,y,wait}]
    this.theme = board.def?.theme || 'river';
    this.flakes = []; this.puffs = []; this.lookFx = [];
    this.knownAt = {};
    this.time = 0;
    this.alertT = 0;
    this.grain = makeGrain();
    this.lightCv = document.createElement('canvas');
    this.resize();
  }

  // ---- 투영 ----
  proj(X, Y, Z) {
    const p = this.pitch, D = this.dist;
    const vx = X, vy = Y - D * Math.sin(p), vz = Z - D * Math.cos(p);
    const zc = -vy * Math.sin(p) - vz * Math.cos(p);
    const yc = vy * Math.cos(p) - vz * Math.sin(p);
    return [this.ox + (vx / zc) * this.S, this.oy - (yc / zc) * this.S, zc];
  }
  wx(x) { return x + 0.5 - this.b.W / 2; }
  wz(y) { return y + 0.5 - this.b.H / 2; }
  tp(x, y, h = 0) { return this.proj(this.wx(x), h, this.wz(y)); }
  quad(x, y, inset = 0, h = 0) {
    const X = this.wx(x), Z = this.wz(y), r = 0.5 - inset;
    return [this.proj(X - r, h, Z - r), this.proj(X + r, h, Z - r), this.proj(X + r, h, Z + r), this.proj(X - r, h, Z + r)];
  }
  tileW(x, y) { const a = this.tp(x - 0.5, y), b = this.tp(x + 0.5, y); return Math.abs(b[0] - a[0]); }

  resize() {
    const r = this.cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr; this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.cv.width = Math.round(this.w * dpr); this.cv.height = Math.round(this.h * dpr);
    // 세로 화면은 더 내려다봐서 판을 키운다
    const portrait = this.h > this.w * 1.15;
    this.pitch = portrait ? 1.02 : 0.8;
    this.figScale = portrait ? 1.45 : 1.18;
    // 맞추기: 일단 S=1, o=0으로 경계 계산
    this.S = 1; this.ox = 0; this.oy = 0;
    const { W, H } = this.b;
    const pts = [];
    for (const [X, Z] of [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]]) { pts.push(this.proj(X, 0, Z)); pts.push(this.proj(X, -0.7, Z)); }
    pts.push(this.proj(0, 1.6, -H / 2));
    for (const l of this.b.lights) { pts.push(this.proj(this.wx(l.x) + 0.6, 2.5, this.wz(l.y))); pts.push(this.proj(this.wx(l.x) - 0.6, 2.5, this.wz(l.y))); }
    const minx = Math.min(...pts.map(p => p[0])), maxx = Math.max(...pts.map(p => p[0]));
    const miny = Math.min(...pts.map(p => p[1])), maxy = Math.max(...pts.map(p => p[1]));
    const wide = this.w > this.h * 1.1;
    const top = this.insets.top + (wide ? 10 : 18), bottom = this.insets.bottom + 4;
    const side = wide ? this.w * 0.2 : 6;
    const rw = this.w - side * 2, rh = this.h - top - bottom;
    this.S = Math.min(rw / (maxx - minx), rh / (maxy - miny));
    this.ox = side + (rw - (maxx - minx) * this.S) / 2 - minx * this.S;
    this.oy = top + (rh - (maxy - miny) * this.S) / 2 - miny * this.S;
    this.lightCv.width = Math.round(this.w / 2); this.lightCv.height = Math.round(this.h / 2);
    this.buildStatic();
    if (!this.flakes.length) this.seedFlakes();
  }

  seedFlakes() {
    const n = this.b.rain ? 220 : 140;
    this.flakes = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, s: Math.random() }));
  }

  // ---- 정적 레이어: 배경, 판, 타일 ----
  buildStatic() {
    const c = document.createElement('canvas');
    c.width = this.cv.width; c.height = this.cv.height;
    const g = c.getContext('2d');
    g.scale(this.dpr, this.dpr);
    const { W, H } = this.b;
    // 하늘·원경
    const bg = g.createLinearGradient(0, 0, 0, this.h);
    bg.addColorStop(0, '#243045'); bg.addColorStop(0.45, '#1a2332'); bg.addColorStop(1, '#0c1017');
    g.fillStyle = bg; g.fillRect(0, 0, this.w, this.h);
    const farY = this.proj(0, 0, -H / 2)[1];
    const u = this.tileW(Math.floor(W / 2), 0);
    // 먼 산 능선 (안개 속)
    [['#273246', 1.6, 0.3], ['#222c3d', 1.05, 1.7]].forEach(([col, hgt, ph]) => {
      g.beginPath(); g.moveTo(0, farY);
      for (let x = 0; x <= this.w + 24; x += 24) {
        const n = Math.sin(x * 0.004 + ph) * 0.5 + Math.sin(x * 0.011 + ph * 2) * 0.3 + Math.sin(x * 0.029 + ph) * 0.2;
        g.lineTo(x, farY - u * hgt * 1.6 * (0.7 + n * 0.45));
      }
      g.lineTo(this.w, farY); g.closePath(); g.fillStyle = col; g.fill();
    });
    // 건너편 숲 실루엣
    for (let layer = 0; layer < 2; layer++) {
      g.fillStyle = layer ? '#18202c' : '#1f2938';
      const step = u * (layer ? 0.32 : 0.42);
      const by = farY - (layer ? 0 : u * 0.25);
      let x = -20, i = 0;
      while (x < this.w + 20) {
        const h = u * (layer ? 0.75 : 1.1) * (0.55 + hash(i, layer, 9) * 0.7);
        const w2 = step * (0.45 + hash(i, layer, 4) * 0.25);
        g.beginPath(); g.moveTo(x - w2, by); g.lineTo(x, by - h); g.lineTo(x + w2, by); g.closePath(); g.fill();
        x += step * (0.55 + hash(i, layer, 3) * 0.6); i++;
      }
      const fg2 = g.createLinearGradient(0, by - u * 1.6, 0, by);
      fg2.addColorStop(0, 'rgba(48,62,83,0)'); fg2.addColorStop(1, `rgba(48,62,83,${layer ? 0.3 : 0.55})`);
      g.fillStyle = fg2; g.fillRect(0, by - u * 1.6, this.w, u * 1.6);
    }
    // 판 그림자
    const c0 = this.proj(0, -0.7, H / 2);
    g.save(); g.filter = 'blur(18px)'; g.fillStyle = 'rgba(0,0,0,0.55)';
    g.beginPath(); g.ellipse(c0[0], c0[1] + 8, (this.tp(W, H)[0] - this.tp(-1, H)[0]) * 0.55, 18, 0, 0, Math.PI * 2); g.fill(); g.restore();
    // 판 앞면 (흙층)
    const fl = this.proj(-W / 2, 0, H / 2), fr = this.proj(W / 2, 0, H / 2);
    const bl = this.proj(-W / 2, -0.7, H / 2), br = this.proj(W / 2, -0.7, H / 2);
    const eg = g.createLinearGradient(0, fl[1], 0, bl[1]);
    eg.addColorStop(0, '#2a3342'); eg.addColorStop(0.12, P.earth0); eg.addColorStop(1, P.earth1);
    g.fillStyle = eg; g.beginPath(); g.moveTo(fl[0], fl[1]); g.lineTo(fr[0], fr[1]); g.lineTo(br[0], br[1]); g.lineTo(bl[0], bl[1]); g.closePath(); g.fill();
    // 흙층 줄무늬
    g.strokeStyle = 'rgba(255,255,255,0.035)'; g.lineWidth = 1;
    for (let i = 1; i < 6; i++) { const k = i / 6; g.beginPath(); for (let x = 0; x <= 40; x++) { const X = -W / 2 + W * x / 40; const p = this.proj(X, -0.7 * k + Math.sin(x * 0.9 + i) * 0.02, H / 2); x ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.stroke(); }
    // 물이 있는 줄은 앞면에 물 단면
    for (let x = 0; x < W; x++) if ('~'.includes(this.b.tiles[H - 1][x])) { /* 출발 둑엔 물 없음 */ }
    // 타일
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) this.drawTile(g, x, y);
    // 둑 가장자리: 땅-얼음 경계에 눈 턱
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) this.drawEdges(g, x, y);
    // 판 윗면 명암: 먼 쪽은 안개로 밝게, 가까운 쪽은 어둡게, 왼쪽에서 달빛
    {
      const tl = this.proj(-W / 2, 0, -H / 2), tr = this.proj(W / 2, 0, -H / 2);
      g.save();
      g.beginPath(); g.moveTo(tl[0], tl[1]); g.lineTo(tr[0], tr[1]); g.lineTo(fr[0], fr[1]); g.lineTo(fl[0], fl[1]); g.closePath(); g.clip();
      const vg = g.createLinearGradient(0, tl[1], 0, fl[1]);
      vg.addColorStop(0, 'rgba(120,138,165,0.12)'); vg.addColorStop(0.5, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(8,11,17,0.14)');
      g.fillStyle = vg; g.fillRect(0, 0, this.w, this.h);
      const hg = g.createLinearGradient(fl[0], 0, fr[0], 0);
      hg.addColorStop(0, 'rgba(150,165,190,0.06)'); hg.addColorStop(1, 'rgba(8,11,17,0.18)');
      g.fillStyle = hg; g.fillRect(0, 0, this.w, this.h);
      // 얼룩 질감
      for (let i = 0; i < 70; i++) {
        const X = (hash(i, 1, 2) - 0.5) * W, Z = (hash(i, 3, 4) - 0.5) * H;
        const p = this.proj(X, 0, Z), r = this.tileW(3, 4) * (0.5 + hash(i, 5, 6) * 1.3);
        const rg = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
        const light = hash(i, 7, 8) > 0.5;
        rg.addColorStop(0, light ? 'rgba(200,215,235,0.05)' : 'rgba(10,14,22,0.06)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg; g.beginPath(); g.ellipse(p[0], p[1], r, r * 0.55, 0, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    // 노드 (Hitman GO식 길 표시)
    g.lineCap = 'round';
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!this.walk(x, y)) continue;
      const a = this.tp(x, y, 0.01);
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        if (!this.walk(x + dx, y + dy)) continue;
        const b2 = this.tp(x + dx, y + dy, 0.01);
        g.strokeStyle = 'rgba(225,232,240,0.07)'; g.lineWidth = Math.max(1, this.tileW(x, y) * 0.025);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b2[0], b2[1]); g.stroke();
      }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!this.walk(x, y)) continue;
      const a = this.tp(x, y, 0.01), tw = this.tileW(x, y);
      g.fillStyle = 'rgba(12,16,24,0.22)';
      g.beginPath(); g.ellipse(a[0], a[1], tw * 0.085, tw * 0.05, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(225,232,240,0.16)'; g.lineWidth = 1;
      g.beginPath(); g.ellipse(a[0], a[1], tw * 0.085, tw * 0.05, 0, 0, Math.PI * 2); g.stroke();
    }
    // 앞면 위 눈 턱
    g.strokeStyle = 'rgba(200,210,222,0.55)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(fl[0], fl[1]); g.lineTo(fr[0], fr[1]); g.stroke();
    this.staticCv = c;
  }

  walk(x, y) { return walkable(this.b, x, y); }

  drawTile(g, x, y) {
    const t = this.b.tiles[y][x];
    const q = this.quad(x, y);
    const r = hash(x, y);
    let col;
    const far = y === 0;
    if (t === '~') col = P.water;
    else if (t === 'I' || (t === 'h' && this.isRiver(x, y))) col = P.ice;
    else if (t === 'i') col = P.thin;
    else col = far ? P.snowFar : P.snow;
    const v = (r - 0.5) * 10;
    const shade = 1 - y / this.b.H * 0.0 - (this.b.H - 1 - y) * 0.018;
    const c = [col[0] * shade + v, col[1] * shade + v, col[2] * shade + v];
    g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
    if (t === '~') {
      const gr = g.createLinearGradient(q[0][0], q[0][1], q[2][0], q[2][1]);
      gr.addColorStop(0, rgb([c[0] - 4, c[1] - 2, c[2] + 4])); gr.addColorStop(1, rgb([c[0] + 6, c[1] + 8, c[2] + 12]));
      g.fillStyle = gr;
    } else g.fillStyle = rgb(c);
    g.fill();
    // 이음새를 감추는 같은 색 선
    g.strokeStyle = g.fillStyle; g.lineWidth = 1; g.stroke();
    const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2, tw = this.tileW(x, y);
    g.save(); g.clip();
    if (t === '.' || t === 'S' || t === 'C' || t === 'E' || (t === 'h' && !this.isRiver(x, y)) || t === 'w' || t === '#' || t === 'T') {
      // 눈 결
      for (let i = 0; i < 14; i++) {
        const px = cx + (hash(x, y, i) - 0.5) * tw, py = cy + (hash(x, y, i + 40) - 0.5) * tw * 0.6;
        g.fillStyle = hash(x, y, i + 9) > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(20,28,40,0.06)';
        g.beginPath(); g.ellipse(px, py, tw * (0.05 + hash(x, y, i + 3) * 0.12), tw * 0.02, 0, 0, Math.PI * 2); g.fill();
      }
    }
    if (t === 'I' || t === 'i' || (t === 'h' && this.isRiver(x, y))) {
      // 얼음 결: 비스듬한 밝은 줄
      g.strokeStyle = t === 'i' ? 'rgba(235,242,250,0.45)' : 'rgba(210,225,240,0.13)';
      g.lineWidth = t === 'i' ? 0.9 : 1;
      const n = t === 'i' ? 6 : 3;
      for (let i = 0; i < n; i++) {
        const sx = cx + (hash(x, y, i) - 0.5) * tw, sy = cy + (hash(x, y, i + 7) - 0.5) * tw * 0.6;
        g.beginPath(); g.moveTo(sx, sy);
        let px = sx, py = sy;
        for (let k = 0; k < 3; k++) { px += (hash(x, y, i * 5 + k) - 0.3) * tw * 0.3; py += (hash(x, y, i * 3 + k + 50) - 0.5) * tw * 0.15; g.lineTo(px, py); }
        g.stroke();
      }
      if (t === 'i') {
        // 얇은 얼음 아래 비치는 물
        for (let i = 0; i < 3; i++) {
          g.fillStyle = 'rgba(30,42,60,0.35)';
          g.beginPath(); g.ellipse(cx + (hash(x, y, i + 20) - 0.5) * tw * 0.7, cy + (hash(x, y, i + 30) - 0.5) * tw * 0.35, tw * 0.16, tw * 0.06, hash(x, y, i) * 2, 0, Math.PI * 2); g.fill();
        }
      }
    }
    g.restore();
  }

  isRiver(x, y) { return y > 0 && y < this.b.H - 1 && 'Ii~'.includes(this.b.tiles[y][x] === 'h' ? (this.b.tiles[y][x - 1] || this.b.tiles[y][x + 1] || '.') : this.b.tiles[y][x]); }

  drawEdges(g, x, y) {
    const land = t => t && '.hSCEw#T'.includes(t) && !(t === 'h');
    const t = this.b.tiles[y][x];
    const isLand = land(t) || (t === 'h' && !this.isRiver(x, y));
    if (!isLand) return;
    for (const [dx, dy, a, b2] of [[0, -1, 0, 1], [0, 1, 3, 2], [-1, 0, 0, 3], [1, 0, 1, 2]]) {
      const n = tileAt(this.b, x + dx, y + dy);
      if (!n || !'Ii~'.includes(n) && !(n === 'h' && this.isRiver(x + dx, y + dy))) continue;
      const q = this.quad(x, y);
      const p1 = q[a], p2 = q[b2];
      // 얼음 쪽으로 드리운 그림자
      const qn = this.quad(x + dx, y + dy);
      g.save();
      g.beginPath(); qn.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.clip();
      g.strokeStyle = 'rgba(10,14,20,0.35)'; g.lineWidth = this.tileW(x, y) * 0.12; g.filter = 'blur(3px)';
      g.beginPath(); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.stroke();
      g.restore();
      // 눈 턱
      g.strokeStyle = 'rgba(210,220,232,0.5)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(p1[0], p1[1]);
      const steps = 6;
      for (let i = 1; i <= steps; i++) { const k = i / steps; g.lineTo(lerp(p1[0], p2[0], k) + (hash(x, y, i) - 0.5) * 2, lerp(p1[1], p2[1], k) + (hash(x, y, i + 9) - 0.5) * 1.5); }
      g.stroke();
    }
  }

  // ---- 상태 ----
  setState(s, { animate = true } = {}) {
    this.prev = animate && this.state ? this.state : s;
    this.state = s;
    this.t0 = performance.now();
    if (s.status === 'caught' || s.status === 'fell') this.alertT = performance.now();
    for (const id of Object.keys(s.known)) if (!this.knownAt[id]) this.knownAt[id] = performance.now();
  }

  // 사람 위치(보간)
  personPos(who, k) {
    const s = this.state, pv = this.prev;
    const a = pv[who] || s[who], b = s[who];
    if (!a || !b) return null;
    return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) };
  }

  guardPosK(g, k) {
    const b = g, a = (this.prev.g || []).find(x => x.id === g.id) || g;
    const far = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1;
    return { x: far ? b.x : lerp(a.x, b.x, k), y: far ? b.y : lerp(a.y, b.y, k), dir: k < 0.5 ? a.dir : b.dir };
  }
  crateK(i, k) {
    const b = this.state.cr[i], a = (this.prev.cr || [])[i] || b;
    return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), sunk: b.sunk, sinking: b.sunk && !a.sunk };
  }

  // ---- 프레임 ----
  frame(now) {
    if (!this.state) return;
    const dt = Math.min(50, now - (this.last || now)); this.last = now; this.time += dt / 1000;
    const g = this.ctx;
    const k = ease(Math.min(1, (now - this.t0) / this.dur));
    this.k = k;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.drawImage(this.staticCv, 0, 0, this.w, this.h);
    this.drawWater(g);
    this.drawSweeps(g, k);
    this.drawLights(g, k);
    this.drawVision(g, k);
    this.drawPatrols(g, k);
    this.drawHintPath(g);
    this.drawTargets(g);
    this.drawObjects(g, k);
    this.drawBeams(g, k);
    this.drawParticles(g, dt);
    this.drawNoise(g, now);
    this.drawAlert(g, now);
    this.drawFog(g);
    this.drawCounters(g, k);
    this.drawInspect(g, now);
  }

  drawWater(g) {
    const { W, H } = this.b;
    g.save(); g.lineCap = 'round';
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (this.b.tiles[y][x] !== '~') continue;
      const tw = this.tileW(x, y);
      for (let i = 0; i < 3; i++) {
        const ph = this.time * 0.6 + hash(x, y, i) * 6;
        const fx = (ph % 1);
        const p = this.proj(this.wx(x) - 0.45 + fx * 0.8, 0.01, this.wz(y) - 0.3 + i * 0.3);
        g.strokeStyle = `rgba(150,170,195,${0.16 * Math.sin(fx * Math.PI)})`; g.lineWidth = 1;
        g.beginPath(); g.moveTo(p[0] - tw * 0.08, p[1]); g.lineTo(p[0] + tw * 0.08, p[1]); g.stroke();
      }
    }
    g.restore();
  }

  litAt(st) { return litTiles(this.b, typeof st === 'number' ? { ...this.state, t: st } : st); }

  drawLights(g, k) {
    if (!this.b.lights.length) return;
    const lc = this.lightCv, lg = lc.getContext('2d');
    lg.setTransform(0.5, 0, 0, 0.5, 0, 0);
    lg.clearRect(0, 0, this.w, this.h);
    const sets = this.prev !== this.state ? [[this.prev, 1 - k], [this.state, k]] : [[this.state, 1]];
    // 빛 웅덩이: 칸 마스크(가림 반영) 위에 탑에서 멀어질수록 엷어지는 둥근 빛
    for (const [st, a] of sets) {
      if (a <= 0.01) continue;
      const t = st.t;
      const { lit } = this.litAt(st);
      lg.globalCompositeOperation = 'source-over';
      for (const key of lit) {
        const x = key % this.b.W, y = (key / this.b.W) | 0;
        // 원뿔 안 위치에 따라 밝기: 축 가까이·탑 가까이가 밝다 → 둥근 빛 웅덩이
        let inten = 0;
        for (const l of this.b.lights) {
          const d = DIR[l.seq[(t + (l.phase || 0)) % l.seq.length]];
          const vx = x - l.x, vy = y - l.y, dist = Math.hypot(vx, vy) || 1;
          const cos = (vx * d[0] + vy * d[1]) / (dist * Math.hypot(d[0], d[1]));
          const ang = Math.acos(Math.max(-1, Math.min(1, cos))) / 0.44;
          inten = Math.max(inten, (1 - 0.55 * Math.min(1, ang)) * (1 - 0.45 * Math.min(1, dist / (l.range + 0.5))));
        }
        lg.fillStyle = rgb([240, 232, 210], a * inten);
        const q = this.quad(x, y, -0.12);
        lg.beginPath(); q.forEach((p, i) => i ? lg.lineTo(p[0], p[1]) : lg.moveTo(p[0], p[1])); lg.closePath(); lg.fill();
      }
    }
    g.save();
    g.globalCompositeOperation = 'lighter';
    const bl = Math.min(1.4, this.S / 80);
    g.globalAlpha = this.b.rain ? 0.5 : 0.58;
    g.filter = `blur(${Math.round((this.b.rain ? 18 : 14) * bl)}px)`;
    g.drawImage(lc, 0, 0, this.w, this.h);
    g.filter = `blur(${Math.round(6 * bl)}px)`; g.globalAlpha = 0.16;
    g.drawImage(lc, 0, 0, this.w, this.h);
    g.restore();
    // 위험 칸은 엷은 실선 테두리로 분명하게
    if (this.state.status === 'play' || this.state.status === 'caught') {
      const { lit } = this.litAt(this.state);
      g.save(); g.lineWidth = 1; g.strokeStyle = rgb(P.light, 0.42 * k);
      for (const key of lit) {
        const x = key % this.b.W, y = (key / this.b.W) | 0;
        if (!this.walk(x, y)) continue;
        const q = this.quad(x, y, 0.07, 0.01);
        g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.stroke();
      }
      g.restore();
    }
    // 다음 차례 빛: 흐린 빛(고스트) + 점선
    if (this.state.status === 'play' && k > 0.6) {
      const ka = (k - 0.6) / 0.4;
      const cur = this.litAt(this.state).lit;
      const nx = this.litAt(this.state.t + 1).lit;
      g.save();
      for (const key of nx) {
        const x = key % this.b.W, y = (key / this.b.W) | 0;
        if (!this.walk(x, y)) continue;
        const q = this.quad(x, y, 0.12, 0.01);
        if (!cur.has(key)) { g.fillStyle = rgb(P.light, 0.11 * ka); g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); }
        g.setLineDash([3, 4]); g.lineWidth = 1.1; g.strokeStyle = rgb(P.light, 0.5 * ka);
        g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.stroke();
      }
      g.restore();
    }
  }

  // 탐조등이 도는 길: 바닥의 얕은 호 + 방향 눈금 + 다음 방향 화살표
  drawSweeps(g, k) {
    for (const l of this.b.lights) {
      if (l.seq.length < 2) continue;
      const X = this.wx(l.x), Z = this.wz(l.y);
      const angs = [...new Set(l.seq)].map(d => angOf(d));
      // 호 범위: 순서대로 이어진 각을 펼쳐서 최소~최대
      let base = angOf(l.seq[0]); const un = l.seq.map(d => { let a = angOf(d); while (a - base > Math.PI) a -= 2 * Math.PI; while (a - base < -Math.PI) a += 2 * Math.PI; return a; });
      const a0 = Math.min(...un), a1 = Math.max(...un);
      const R = 1.15;
      const pt = (a, r = R) => this.proj(X + Math.cos(a) * r, 0.02, Z + Math.sin(a) * r);
      g.save(); g.lineCap = 'round';
      g.strokeStyle = rgb(P.light, 0.22); g.lineWidth = Math.max(1.5, this.tileW(Math.max(0, Math.min(this.b.W - 1, l.x)), l.y) * 0.035);
      g.beginPath(); for (let i = 0; i <= 24; i++) { const p = pt(a0 + (a1 - a0) * i / 24); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.stroke();
      // 눈금
      const t = this.state.t, ph = l.phase || 0;
      const curD = l.seq[(t + ph) % l.seq.length], nxtD = l.seq[(t + 1 + ph) % l.seq.length];
      for (const a of angs) {
        const p = pt(a);
        const isCur = Math.abs(angLerp(a, angOf(curD), 1) - a) < 1e-6 && angOf(curD) === a;
        g.fillStyle = rgb(P.light, isCur ? 0.95 : 0.35);
        g.beginPath(); g.arc(p[0], p[1], isCur ? 3.2 : 2.2, 0, Math.PI * 2); g.fill();
      }
      // 다음 방향 화살표
      if (curD !== nxtD && this.state.status === 'play') {
        let ca = angOf(curD), na = angOf(nxtD); while (na - ca > Math.PI) na -= 2 * Math.PI; while (na - ca < -Math.PI) na += 2 * Math.PI;
        const r2 = R + 0.28;
        g.strokeStyle = rgb(P.light, 0.75); g.lineWidth = 1.6;
        g.beginPath(); for (let i = 0; i <= 12; i++) { const p = pt(ca + (na - ca) * (0.15 + 0.7 * i / 12), r2); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.stroke();
        const tip = pt(ca + (na - ca) * 0.85, r2), back = pt(ca + (na - ca) * 0.62, r2);
        const ang = Math.atan2(tip[1] - back[1], tip[0] - back[0]);
        g.fillStyle = rgb(P.light, 0.85);
        g.beginPath(); g.moveTo(tip[0] + Math.cos(ang) * 5, tip[1] + Math.sin(ang) * 5); g.lineTo(tip[0] + Math.cos(ang + 2.5) * 6, tip[1] + Math.sin(ang + 2.5) * 6); g.lineTo(tip[0] + Math.cos(ang - 2.5) * 6, tip[1] + Math.sin(ang - 2.5) * 6); g.closePath(); g.fill();
      }
      g.restore();
    }
  }

  // 주기 카운터: 탑 아래 점 n개 중 지금 위치, 경비 머리 위 교대 점
  drawCounters(g, k) {
    g.save();
    for (const l of this.b.lights) {
      if (l.seq.length < 2) continue;
      const base = this.proj(this.wx(l.x), -0.35, this.wz(l.y) + 0.55);
      const n = l.seq.length, cur = (this.state.t + (l.phase || 0)) % n;
      const gap = 9, x0 = base[0] - (n - 1) * gap / 2;
      g.fillStyle = 'rgba(12,16,24,0.6)';
      roundRect(g, x0 - 8, base[1] - 7, (n - 1) * gap + 16, 14, 7); g.fill();
      for (let i = 0; i < n; i++) {
        g.beginPath(); g.arc(x0 + i * gap, base[1], i === cur ? 3.2 : 2.2, 0, Math.PI * 2);
        if (i === cur) { g.fillStyle = rgb(P.light, 0.95); g.fill(); }
        else { g.strokeStyle = rgb(P.light, i === (cur + 1) % n ? 0.75 : 0.4); g.lineWidth = 1; g.stroke(); }
      }
    }
    g.restore();
  }

  // 경비: 순찰길(옅은 점선) + 다음 자리 화살표 / 소리를 듣고 가는 중이면 그 자리 표시 + 살피는 남은 차례
  drawPatrols(g, k) {
    if (!this.state.g.length) return;
    g.save(); g.lineCap = 'round';
    const W0 = this.state.status === 'play' && k >= 0.9;
    for (const gs of this.state.g) {
      const gd = this.b.guards.find(d => d.id === gs.id);
      if (gd.route.length > 1) {
        const seen = new Set(); const pts = [];
        for (const r of gd.route) { const key = r[0] + ',' + r[1]; if (!seen.has(key)) { seen.add(key); pts.push(r); } }
        g.setLineDash([2, 6]); g.strokeStyle = 'rgba(196,212,232,0.28)'; g.lineWidth = 1.4;
        g.beginPath(); pts.forEach((r, i) => { const p = this.tp(r[0], r[1], 0.02); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.stroke();
        g.setLineDash([]);
      }
      // 제자리(초소): 발밑에 작은 사각 표식
      if (gs.st !== 'post') {
        const [px, py] = gd.route[gs.i];
        const pp = this.tp(px, py, 0.02), tw = this.tileW(px, py);
        g.strokeStyle = 'rgba(196,212,232,0.35)'; g.lineWidth = 1; g.setLineDash([2, 3]);
        g.beginPath(); g.ellipse(pp[0], pp[1], tw * 0.2, tw * 0.11, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      }
      if (!W0) continue;
      const head = this.tp(gs.x, gs.y, 1.3 * (this.figScale || 1) + 0.22);
      if (gs.st === 'go') {
        // 소리 난 곳으로 가는 중: 머리 위 '?' + 목적지 점선
        const tp = this.tp(gs.tx, gs.ty, 0.03), a = this.tp(gs.x, gs.y, 0.03);
        g.setLineDash([3, 5]); g.strokeStyle = 'rgba(233,180,140,0.7)'; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(tp[0], tp[1]); g.stroke(); g.setLineDash([]);
        this.mark(g, head[0], head[1], '?');
      } else if (gs.st === 'look') {
        this.mark(g, head[0], head[1], '?');
        for (let i = 0; i < gs.w; i++) { g.fillStyle = 'rgba(233,180,140,0.85)'; g.beginPath(); g.arc(head[0] + (i - (gs.w - 1) / 2) * 7, head[1] - 13, 2.2, 0, Math.PI * 2); g.fill(); }
      } else if (gs.st === 'back') {
        this.mark(g, head[0], head[1], '…');
      } else if (gd.route.length > 1) {
        const nx = gd.route[(gs.i + 1) % gd.route.length];
        if (nx[0] !== gs.x || nx[1] !== gs.y) {
          const a = this.tp(gs.x, gs.y, 0.02), b2 = this.tp(nx[0], nx[1], 0.02);
          const mx = a[0] + (b2[0] - a[0]) * 0.72, my = a[1] + (b2[1] - a[1]) * 0.72;
          const ang = Math.atan2(b2[1] - a[1], b2[0] - a[0]);
          g.fillStyle = 'rgba(196,212,232,0.8)';
          g.beginPath(); g.moveTo(mx + Math.cos(ang) * 7, my + Math.sin(ang) * 7); g.lineTo(mx + Math.cos(ang + 2.4) * 7, my + Math.sin(ang + 2.4) * 7); g.lineTo(mx + Math.cos(ang - 2.4) * 7, my + Math.sin(ang - 2.4) * 7); g.closePath(); g.fill();
        }
      }
    }
    g.restore();
  }

  mark(g, x, y, ch) {
    g.save();
    g.fillStyle = 'rgba(12,16,24,0.75)'; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(233,180,140,0.8)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#efc4a3'; g.font = '600 11px "Noto Sans KR", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(ch, x, y + 0.5);
    g.restore();
  }

  // 칸 이름(살펴보기): 계산된 위험 대신 규칙만 말한다
  tileName(x, y) {
    const t = tileS(this.b, this.state, x, y);
    if (crateAt(this.state, x, y) >= 0) return '문짝 · 밀 수 있다 · 빛과 눈을 가린다';
    return { '.': '눈 덮인 둑', I: '두꺼운 얼음', i: '얇은 얼음 · 무게 1까지', h: '갈대 · 안에 있으면 보이지 않는다', w: '낮은 담 · 넘으면 소리가 난다', '~': '물', '=': '문짝 다리', E: '건너편', g: '담 밑 틈' }[t] || '';
  }

  drawInspect(g, now) {
    const tgt = this.hover || (this.inspect && now < this.inspect.until ? this.inspect : null);
    if (!tgt || this.state.status !== 'play' || this.k < 0.9 || this.throwMode) return;
    if (tileAt(this.b, tgt.x, tgt.y) === null) return;
    const label = this.tileName(tgt.x, tgt.y);
    if (!label) return;
    const p = this.tp(tgt.x, tgt.y, 0.02), tw = this.tileW(tgt.x, tgt.y);
    g.save();
    const q = this.quad(tgt.x, tgt.y, 0.04, 0.01);
    g.strokeStyle = 'rgba(236,240,244,0.55)'; g.lineWidth = 1.2; g.beginPath(); q.forEach((pp, i) => i ? g.lineTo(pp[0], pp[1]) : g.moveTo(pp[0], pp[1])); g.closePath(); g.stroke();
    g.font = '500 12px "Noto Sans KR", sans-serif';
    const tw2 = g.measureText(label).width + 20;
    let bx = p[0] - tw2 / 2, by = p[1] - tw * 0.55 - 34;
    bx = Math.max(8, Math.min(this.w - tw2 - 8, bx)); by = Math.max(8, by);
    g.fillStyle = 'rgba(12,16,24,0.86)'; roundRect(g, bx, by, tw2, 26, 6); g.fill();
    g.strokeStyle = 'rgba(141,150,163,0.35)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#d6dbe1'; g.textBaseline = 'middle'; g.fillText(label, bx + 10, by + 13.5);
    g.restore();
  }

  // 힌트 3단계: 해법 점선, 2단계: 다음 한 수
  drawHintPath(g) {
    if (this.state.status !== 'play') return;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
    if (this.hintPath && this.hintPath.length) {
      g.save(); g.lineCap = 'round';
      this.hintPath.forEach((seg, si) => {
        g.setLineDash([4, 6]);
        g.strokeStyle = si ? 'rgba(242,230,200,0.75)' : 'rgba(214,140,92,0.9)'; g.lineWidth = 2.2;
        g.beginPath(); seg.forEach((pt, i) => { const p = this.tp(pt.x, pt.y, 0.03); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.stroke();
        g.setLineDash([]);
        const end = seg[seg.length - 1], pe = this.tp(end.x, end.y, 0.03);
        g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(pe[0], pe[1], 3.5, 0, Math.PI * 2); g.fill();
        g.font = '600 11px "Noto Sans KR", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        for (const pt of seg) {
          if (!pt.wait) continue;
          const p = this.tp(pt.x, pt.y, 0.03);
          g.fillStyle = si ? 'rgba(242,230,200,0.95)' : 'rgba(214,140,92,0.95)'; g.beginPath(); g.arc(p[0] + 12, p[1] - 12, 9, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#10141b'; g.fillText(`${pt.wait}`, p[0] + 12, p[1] - 11.5);
        }
      });
      g.restore();
    }
    if (this.hintNext && this.hintNext.x != null) {
      const p = this.tp(this.hintNext.x, this.hintNext.y, 0.02), tw = this.tileW(this.hintNext.x, this.hintNext.y);
      g.save(); g.strokeStyle = `rgba(194,122,74,${0.55 + pulse * 0.4})`; g.lineWidth = 2.2;
      g.beginPath(); g.ellipse(p[0], p[1], tw * (0.26 + pulse * 0.04), tw * (0.15 + pulse * 0.02), 0, 0, Math.PI * 2); g.stroke(); g.restore();
    }
  }

  visionTiles(st, includeUnknownCairns = true) {
    return seenTiles(this.b, st || this.state, { cairnsReal: includeUnknownCairns });
  }

  drawVision(g, k) {
    const cur = this.visionTiles(this.state);
    g.save();
    for (const key of cur) {
      const x = key % this.b.W, y = (key / this.b.W) | 0;
      const q = this.quad(x, y, 0.06, 0.01);
      g.fillStyle = rgb(P.cool, 0.13 * k + 0.02);
      g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
      g.strokeStyle = rgb(P.cool, 0.35 * k); g.lineWidth = 1; g.stroke();
    }
    g.restore();
  }

  // 갈 수 있는 칸 표시
  targets() {
    const s = this.state; if (!s || s.status !== 'play') return [];
    const me = s.active === 'p' ? s.p : s.c;
    const out = [];
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) if (canAct(this.b, s, { type: 'move', dx, dy })) out.push({ x: me.x + dx, y: me.y + dy, dx, dy });
    return out;
  }

  drawTargets(g) {
    if (this.k < 0.9) return;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 3);
    if (this.throwMode) { this.drawThrow(g, pulse); return; }
    for (const t of this.targets()) {
      const p = this.tp(t.x, t.y, 0.02), tw = this.tileW(t.x, t.y);
      const hov = this.hover && this.hover.x === t.x && this.hover.y === t.y;
      if (crateAt(this.state, t.x, t.y) >= 0) {
        // 문짝을 미는 방향 화살표
        const a = this.tp(t.x, t.y, 0.05), b2 = this.tp(t.x + t.dx, t.y + t.dy, 0.05);
        const ang = Math.atan2(b2[1] - a[1], b2[0] - a[0]);
        const mx = a[0] + (b2[0] - a[0]) * 0.55, my = a[1] + (b2[1] - a[1]) * 0.55;
        g.save(); g.strokeStyle = `rgba(236,240,244,${hov ? 0.95 : 0.5 + pulse * 0.3})`; g.lineWidth = 2; g.lineCap = 'round';
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(mx, my); g.stroke();
        g.beginPath(); g.moveTo(mx + Math.cos(ang) * 6, my + Math.sin(ang) * 6); g.lineTo(mx + Math.cos(ang + 2.5) * 6, my + Math.sin(ang + 2.5) * 6); g.moveTo(mx + Math.cos(ang) * 6, my + Math.sin(ang) * 6); g.lineTo(mx + Math.cos(ang - 2.5) * 6, my + Math.sin(ang - 2.5) * 6); g.stroke();
        g.restore();
        continue;
      }
      g.fillStyle = `rgba(236,240,244,${hov ? 0.95 : 0.55 + pulse * 0.3})`;
      g.beginPath(); g.ellipse(p[0], p[1], tw * 0.085, tw * 0.05, 0, 0, Math.PI * 2); g.fill();
      if (hov) { g.strokeStyle = 'rgba(236,240,244,0.5)'; g.lineWidth = 1; g.beginPath(); g.ellipse(p[0], p[1], tw * 0.2, tw * 0.12, 0, 0, Math.PI * 2); g.stroke(); }
      // 담: 소리가 닿는 범위
      if (tileS(this.b, this.state, t.x, t.y) === 'w') this.drawEar(g, t.x, t.y, hov ? 0.55 : 0.2);
    }
  }

  // 소리가 닿는 범위(맨해튼 반경)
  drawEar(g, x, y, a) {
    const r = this.b.noise;
    g.save(); g.setLineDash([2, 5]); g.strokeStyle = `rgba(233,180,140,${a})`; g.lineWidth = 1.2;
    const pts = [[x, y - r - 0.5], [x + r + 0.5, y], [x, y + r + 0.5], [x - r - 0.5, y]].map(([X, Y]) => this.proj(this.wx(X), 0.02, this.wz(Y)));
    g.beginPath(); pts.forEach((p2, i) => i ? g.lineTo(p2[0], p2[1]) : g.moveTo(p2[0], p2[1])); g.closePath(); g.stroke();
    g.restore();
  }

  throwTargets() {
    const s = this.state; const me = s.active === 'p' ? s.p : s.c; const out = [];
    for (let y = 0; y < this.b.H; y++) for (let x = 0; x < this.b.W; x++) if (canAct(this.b, s, { type: 'throw', x, y })) out.push({ x, y });
    return out;
  }

  drawThrow(g, pulse) {
    const hv = this.hover;
    for (const t of this.throwTargets()) {
      const p = this.tp(t.x, t.y, 0.02), tw = this.tileW(t.x, t.y);
      const on = hv && hv.x === t.x && hv.y === t.y;
      g.strokeStyle = `rgba(233,180,140,${on ? 0.95 : 0.35 + pulse * 0.2})`; g.lineWidth = on ? 2 : 1.2;
      g.beginPath(); g.ellipse(p[0], p[1], tw * 0.14, tw * 0.08, 0, 0, Math.PI * 2); g.stroke();
    }
    if (hv && this.throwTargets().some(t => t.x === hv.x && t.y === hv.y)) this.drawEar(g, hv.x, hv.y, 0.7);
  }

  // ---- 물체·인물 (뒤에서 앞으로) ----
  drawObjects(g, k) {
    const items = [];
    const { W, H } = this.b;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = this.b.tiles[y][x];
      if (t === '#') items.push({ z: y, f: () => this.theme === 'village' ? this.drawHouse(g, x, y) : this.drawRock(g, x, y) });
      else if (t === 'g') items.push({ z: y + 0.05, f: () => this.drawGap(g, x, y) });
      else if (t === 'w') items.push({ z: y + 0.05, f: () => this.drawWall(g, x, y) });
      else if (t === 'T') items.push({ z: y, f: () => this.drawTower(g, x, y, k) });
      else if (t === 'h') items.push({ z: y + 0.3, f: () => this.drawHide(g, x, y) });
    }
    // 판 바깥에 선 탐조등 탑
    for (const l of this.b.lights) if (tileAt(this.b, l.x, l.y) === null) items.push({ z: l.y, f: () => { this.drawLedge(g, l.x, l.y); this.drawTower(g, l.x, l.y, k); } });
    const lit = this.litAt(this.state).lit;
    this.state.g.forEach((gd, gi) => {
      const p = this.guardPosK(gd, k);
      // 같은 칸에 선 경비는 살짝 비켜 그린다(둘이 한 사람처럼 보이지 않게)
      const mates = this.state.g.filter(o => o.x === gd.x && o.y === gd.y);
      if (mates.length > 1) { const j = mates.indexOf(gd); p.x += (j - (mates.length - 1) / 2) * 0.34; p.y -= 0.12 * j; }
      items.push({ z: p.y + 0.1, f: () => this.drawFigure(g, p.x, p.y, 'guard', { dir: p.dir, breathe: true, id: gd.id }) });
    });
    // 문짝(짐짝)·문짝 다리·돌
    this.state.cr.forEach((c, i) => {
      const p = this.crateK(i, k);
      if (c.sunk && !p.sinking) items.push({ z: c.y - 0.45, f: () => this.drawPlank(g, c.x, c.y, 1) });
      else if (p.sinking) items.push({ z: c.y - 0.45, f: () => { this.drawPlank(g, c.x, c.y, k); if (k < 1) { g.save(); g.globalAlpha = 1 - k; this.drawCrate(g, p.x, p.y, -0.3 * k); g.restore(); } } });
      else items.push({ z: p.y + 0.08, f: () => this.drawCrate(g, p.x, p.y, 0) });
    });
    this.b.pickups.forEach((pk, i) => { if (!(this.state.picked & (1 << i))) items.push({ z: pk.y - 0.2, f: () => this.drawStone(g, pk.x, pk.y) }); });
    for (const c of this.b.cairns) {
      items.push({ z: c.y + 0.1, f: () => this.drawCairn(g, c) });
    }
    const s = this.state;
    const pp = this.personPos('p', k);
    const kindP = this.chars.p;
    if (s.c && s.mode !== 'carry') {
      const cp = this.personPos('c', k);
      items.push({ z: cp.y + 0.12, f: () => this.drawFigure(g, cp.x, cp.y, this.chars.c, { active: s.active === 'c', dual: true, lit: lit.has(s.c.y * W + s.c.x), hidden: this.b.tiles[s.c.y][s.c.x] === 'h' }) });
    }
    items.push({ z: pp.y + 0.12, f: () => this.drawFigure(g, pp.x, pp.y, kindP, { active: s.active === 'p' && !!s.c, dual: !!s.c, carry: s.mode === 'carry', lit: lit.has(s.p.y * W + s.p.x), hidden: this.b.tiles[s.p.y][s.p.x] === 'h', accent: true }) });
    // 손잡기 선
    if (s.c && s.mode === 'hold') {
      const cp = this.personPos('c', k);
      items.push({ z: Math.max(pp.y, cp.y) + 0.13, f: () => this.drawHands(g, pp, cp) });
    }
    items.sort((a, b) => a.z - b.z);
    for (const it of items) it.f();
  }

  // 문짝: 눕혀 세운 낡은 나무 문 (빛과 눈을 가린다)
  drawCrate(g, x, y, sink = 0) {
    this.shadow(g, x, y, 0.5);
    const X = this.wx(x), Z = this.wz(y), w = 0.4, d = 0.12, hh = 0.62 + sink;
    const front = [this.proj(X - w, sink, Z + d), this.proj(X + w, sink, Z + d), this.proj(X + w, hh, Z + d), this.proj(X - w, hh, Z + d)];
    const top = [this.proj(X - w, hh, Z + d), this.proj(X + w, hh, Z + d), this.proj(X + w, hh, Z - d), this.proj(X - w, hh, Z - d)];
    const side = [this.proj(X + w, sink, Z + d), this.proj(X + w, sink, Z - d), this.proj(X + w, hh, Z - d), this.proj(X + w, hh, Z + d)];
    g.fillStyle = '#211a14'; poly(g, side); g.fill();
    const gr = g.createLinearGradient(0, front[2][1], 0, front[0][1]);
    gr.addColorStop(0, '#5a4a3a'); gr.addColorStop(1, '#2e251d');
    g.fillStyle = gr; poly(g, front); g.fill();
    // 판자 줄
    g.strokeStyle = 'rgba(14,10,8,0.55)'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) { const a = this.proj(X - w + 2 * w * i / 4, sink, Z + d + 0.001), b2 = this.proj(X - w + 2 * w * i / 4, hh, Z + d + 0.001); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b2[0], b2[1]); g.stroke(); }
    // 가로 띠
    for (const hy of [0.18, 0.46]) { const a = this.proj(X - w, sink + hy * (hh - sink) / 0.62, Z + d + 0.002), b2 = this.proj(X + w, sink + hy * (hh - sink) / 0.62, Z + d + 0.002); g.strokeStyle = 'rgba(20,15,10,0.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b2[0], b2[1]); g.stroke(); }
    g.fillStyle = '#c9d0d8'; g.globalAlpha *= 0.8; poly(g, top); g.fill(); g.globalAlpha /= 0.8;
  }

  // 물·얇은 얼음에 빠뜨린 문짝 = 판자 다리
  drawPlank(g, x, y, k = 1) {
    const X = this.wx(x), Z = this.wz(y), w = 0.46 * Math.min(1, k * 1.2), d = 0.4;
    const q = [this.proj(X - w, 0.015, Z - d), this.proj(X + w, 0.015, Z - d), this.proj(X + w, 0.015, Z + d), this.proj(X - w, 0.015, Z + d)];
    g.save(); g.globalAlpha *= Math.min(1, k * 1.5);
    g.fillStyle = '#3d3229'; poly(g, q); g.fill();
    g.strokeStyle = 'rgba(14,10,8,0.6)'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) { const a = this.proj(X - w, 0.016, Z - d + 2 * d * i / 4), b2 = this.proj(X + w, 0.016, Z - d + 2 * d * i / 4); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b2[0], b2[1]); g.stroke(); }
    g.strokeStyle = 'rgba(200,210,222,0.25)'; poly(g, q); g.stroke();
    g.restore();
  }

  drawStone(g, x, y) {
    const p = this.tp(x, y, 0.01), tw = this.tileW(x, y);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.5);
    g.save();
    g.strokeStyle = `rgba(233,180,140,${0.25 + pulse * 0.25})`; g.lineWidth = 1;
    g.beginPath(); g.ellipse(p[0], p[1], tw * 0.18, tw * 0.1, 0, 0, Math.PI * 2); g.stroke();
    for (const [ox, oy, r] of [[-0.05, 0, 0.06], [0.05, 0.01, 0.045], [0, -0.02, 0.04]]) {
      g.fillStyle = '#566173'; g.beginPath(); g.ellipse(p[0] + ox * tw, p[1] + oy * tw - r * tw * 0.4, r * tw, r * tw * 0.65, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(200,210,222,0.5)'; g.beginPath(); g.ellipse(p[0] + ox * tw - r * tw * 0.2, p[1] + oy * tw - r * tw * 0.75, r * tw * 0.5, r * tw * 0.22, 0, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }

  // 소리: 퍼져 나가는 고리
  drawNoise(g, now) {
    const s = this.state;
    if (!s.noise || this.prev === s) return;
    const e = (now - this.t0) / 1100;
    if (e > 1) return;
    const p = this.tp(s.noise.x, s.noise.y, 0.03), tw = this.tileW(s.noise.x, s.noise.y);
    g.save();
    for (let i = 0; i < 3; i++) {
      const k = Math.max(0, Math.min(1, e * 1.4 - i * 0.18));
      if (k <= 0 || k >= 1) continue;
      g.strokeStyle = `rgba(233,180,140,${0.7 * (1 - k)})`; g.lineWidth = 1.6;
      g.beginPath(); g.ellipse(p[0], p[1], tw * (0.15 + k * (this.b.noise + 0.5)), tw * (0.08 + k * (this.b.noise + 0.5)) * 0.55, 0, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
  }

  drawHands(g, a, b) {
    const pa = this.proj(this.wx(a.x), 0.28, this.wz(a.y)), pb = this.proj(this.wx(b.x), 0.2, this.wz(b.y));
    g.strokeStyle = 'rgba(194,122,74,0.55)'; g.lineWidth = 1.2; g.setLineDash([]);
    const mx = (pa[0] + pb[0]) / 2, my = (pa[1] + pb[1]) / 2 + 6;
    g.beginPath(); g.moveTo(pa[0], pa[1]); g.quadraticCurveTo(mx, my, pb[0], pb[1]); g.stroke();
  }

  shadow(g, x, y, r) {
    const p = this.tp(x, y, 0.005), tw = this.tileW(x, y);
    const gr = g.createRadialGradient(p[0] + tw * 0.06, p[1], 0, p[0] + tw * 0.06, p[1], tw * r);
    gr.addColorStop(0, 'rgba(8,11,16,0.55)'); gr.addColorStop(1, 'rgba(8,11,16,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(p[0] + tw * 0.06, p[1], tw * r, tw * r * 0.45, 0, 0, Math.PI * 2); g.fill();
  }

  drawRock(g, x, y) {
    this.shadow(g, x, y, 0.62);
    const base = this.tp(x, y), tw = this.tileW(x, y);
    const h = tw * (0.48 + hash(x, y, 5) * 0.2);
    const n = 8, pts = [];
    for (let i = 0; i < n; i++) {
      const a = Math.PI + (i / (n - 1)) * Math.PI;
      const rr = 0.42 + hash(x, y, i) * 0.12;
      pts.push([base[0] + Math.cos(a) * tw * rr, base[1] + Math.sin(a) * h * (0.75 + hash(x, y, i + 3) * 0.3)]);
    }
    g.beginPath(); g.moveTo(base[0] - tw * 0.46, base[1] + tw * 0.06);
    pts.forEach(p => g.lineTo(p[0], p[1])); g.lineTo(base[0] + tw * 0.46, base[1] + tw * 0.06); g.closePath();
    const gr = g.createLinearGradient(base[0] - tw * 0.4, base[1] - h, base[0] + tw * 0.4, base[1]);
    gr.addColorStop(0, P.rockLit); gr.addColorStop(0.45, P.rock); gr.addColorStop(1, '#161b23');
    g.fillStyle = gr; g.fill();
    // 면 나눔
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(pts[3][0], pts[3][1]); g.lineTo(base[0] + tw * 0.05, base[1] + tw * 0.04); g.stroke();
    // 눈 모자
    g.fillStyle = P.rockCap;
    g.beginPath(); g.moveTo(pts[1][0], pts[1][1]);
    for (let i = 2; i < n - 1; i++) g.lineTo(pts[i][0], pts[i][1]);
    for (let i = n - 2; i >= 1; i--) g.lineTo(pts[i][0] + (hash(x, y, i + 11) - 0.5) * 3, pts[i][1] + h * (0.12 + hash(x, y, i + 13) * 0.1));
    g.closePath(); g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1;
  }

  // 마을 보드의 # = 낮은 흙벽 집(슬레이트 지붕)
  drawHouse(g, x, y) {
    this.shadow(g, x, y, 0.7);
    const X = this.wx(x), Z = this.wz(y), hh = 0.3, d = 0.36, w = 0.4;
    const front = [this.proj(X - w, 0, Z + d), this.proj(X + w, 0, Z + d), this.proj(X + w, hh, Z + d), this.proj(X - w, hh, Z + d)];
    const side = [this.proj(X + w, 0, Z + d), this.proj(X + w, 0, Z - d), this.proj(X + w, hh, Z - d), this.proj(X + w, hh, Z + d)];
    const gr = g.createLinearGradient(0, front[2][1], 0, front[0][1]);
    gr.addColorStop(0, '#4b5260'); gr.addColorStop(1, '#2b313c');
    g.fillStyle = '#1b2029'; poly(g, side); g.fill();
    g.fillStyle = gr; poly(g, front); g.fill();
    // 지붕: 박공
    const r = 0.07, ph = hh + 0.22;
    const roofF = [this.proj(X - w - r, hh - 0.02, Z + d + r), this.proj(X + w + r, hh - 0.02, Z + d + r), this.proj(X + w + r, ph, Z), this.proj(X - w - r, ph, Z)];
    const roofB = [this.proj(X - w - r, ph, Z), this.proj(X + w + r, ph, Z), this.proj(X + w + r, hh - 0.02, Z - d - r), this.proj(X - w - r, hh - 0.02, Z - d - r)];
    g.fillStyle = '#20262f'; poly(g, roofB); g.fill();
    const rg = g.createLinearGradient(0, roofF[2][1], 0, roofF[0][1]);
    rg.addColorStop(0, '#9aa5b3'); rg.addColorStop(0.35, '#58616e'); rg.addColorStop(1, '#323944');
    g.fillStyle = rg; poly(g, roofF); g.fill();
    // 창 하나(따뜻한 빛이 꺼진 창)
    const w0 = this.proj(X - 0.1, 0.08, Z + d + 0.001), w1 = this.proj(X + 0.1, 0.2, Z + d + 0.001);
    g.fillStyle = hash(x, y, 77) > 0.7 ? 'rgba(242,230,200,0.28)' : 'rgba(12,16,22,0.6)';
    g.fillRect(w0[0], w1[1], w1[0] - w0[0], w0[1] - w1[1]);
    // 굴뚝 연기
    if (hash(x, y, 5) > 0.55) {
      const c = this.proj(X + 0.25, ph + 0.05, Z - 0.1);
      for (let i = 0; i < 3; i++) { const t = (this.time * 0.25 + i / 3) % 1; g.fillStyle = `rgba(190,200,212,${0.12 * (1 - t)})`; g.beginPath(); g.arc(c[0] + t * 10, c[1] - t * 30, 3 + t * 8, 0, Math.PI * 2); g.fill(); }
    }
  }

  // 담 밑 틈(g): 낮은 판자 울타리 + 아래 어두운 틈
  drawGap(g, x, y) {
    const X = this.wx(x), Z = this.wz(y), hh = 0.42;
    const f = [this.proj(X - 0.5, 0, Z), this.proj(X + 0.5, 0, Z), this.proj(X + 0.5, hh, Z), this.proj(X - 0.5, hh, Z)];
    g.fillStyle = '#2a3039'; poly(g, f); g.fill();
    g.strokeStyle = 'rgba(10,14,20,0.6)'; g.lineWidth = 1;
    for (let i = 1; i < 6; i++) { const a = this.proj(X - 0.5 + i / 6, 0, Z), b2 = this.proj(X - 0.5 + i / 6, hh, Z); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b2[0], b2[1]); g.stroke(); }
    const h0 = this.proj(X - 0.18, 0, Z + 0.001), h1 = this.proj(X + 0.18, 0.17, Z + 0.001);
    g.fillStyle = '#07090d'; g.beginPath(); g.ellipse((h0[0] + h1[0]) / 2, h0[1], (h1[0] - h0[0]) / 2, h0[1] - h1[1], 0, Math.PI, 0); g.fill();
  }

  drawWall(g, x, y) {
    const X = this.wx(x), Z = this.wz(y), hh = 0.36, d = 0.16;
    const f = [this.proj(X - 0.5, 0, Z + d), this.proj(X + 0.5, 0, Z + d), this.proj(X + 0.5, hh, Z + d), this.proj(X - 0.5, hh, Z + d)];
    const top = [this.proj(X - 0.5, hh, Z + d), this.proj(X + 0.5, hh, Z + d), this.proj(X + 0.5, hh, Z - d), this.proj(X - 0.5, hh, Z - d)];
    const sh = [this.proj(X - 0.5, 0, Z + d), this.proj(X + 0.5, 0, Z + d), this.proj(X + 0.55, 0, Z + d + 0.25), this.proj(X - 0.45, 0, Z + d + 0.25)];
    g.fillStyle = 'rgba(8,11,16,0.35)'; poly(g, sh); g.fill();
    const gr = g.createLinearGradient(0, f[2][1], 0, f[0][1]);
    gr.addColorStop(0, '#3a4353'); gr.addColorStop(1, '#232a35');
    g.fillStyle = gr; poly(g, f); g.fill();
    // 돌 줄눈
    g.strokeStyle = 'rgba(10,14,20,0.45)'; g.lineWidth = 1;
    for (let r = 1; r < 3; r++) {
      const a = this.proj(X - 0.5, hh * r / 3, Z + d), b2 = this.proj(X + 0.5, hh * r / 3, Z + d);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b2[0], b2[1]); g.stroke();
      for (let i = 0; i < 4; i++) {
        const xx = X - 0.5 + (i + (r % 2) * 0.5 + hash(x, r, i) * 0.2) / 4;
        if (xx > X + 0.48) continue;
        const p1 = this.proj(xx, hh * (r - 1) / 3, Z + d), p2 = this.proj(xx, hh * r / 3, Z + d);
        g.beginPath(); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.stroke();
      }
    }
    g.fillStyle = '#7f8a99'; poly(g, top); g.fill();
    g.strokeStyle = 'rgba(200,210,222,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(top[3][0], top[3][1]); g.lineTo(top[2][0], top[2][1]); g.stroke();
  }

  drawTower(g, x, y, k) {
    const X = this.wx(x), Z = this.wz(y), H = 1.9;
    g.lineCap = 'butt';
    this.shadow(g, x, y, 0.5);
    g.strokeStyle = '#141922'; g.lineWidth = Math.max(1.5, this.tileW(x, y) * 0.04);
    const legs = [[-0.28, -0.28], [0.28, -0.28], [0.28, 0.28], [-0.28, 0.28]];
    for (const [dx, dz] of legs) {
      const a = this.proj(X + dx, 0, Z + dz), b2 = this.proj(X + dx * 0.45, H, Z + dz * 0.45);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b2[0], b2[1]); g.stroke();
    }
    g.lineWidth = 1;
    for (const hh of [0.6, 1.2]) {
      const s = 1 - hh / H * 0.55;
      const pts = legs.map(([dx, dz]) => this.proj(X + dx * s, hh, Z + dz * s));
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.lineTo(pts[2][0], pts[2][1]); g.moveTo(pts[1][0], pts[1][1]); g.lineTo(pts[3][0], pts[3][1]); g.stroke();
    }
    // 감시 칸: 앞면·윗면이 있는 작은 상자
    const box = (x0, x1, z0, z1, y0, y1) => ({
      front: [this.proj(X + x0, y0, Z + z1), this.proj(X + x1, y0, Z + z1), this.proj(X + x1, y1, Z + z1), this.proj(X + x0, y1, Z + z1)],
      top: [this.proj(X + x0, y1, Z + z0), this.proj(X + x1, y1, Z + z0), this.proj(X + x1, y1, Z + z1), this.proj(X + x0, y1, Z + z1)],
    });
    const cab = box(-0.26, 0.26, -0.26, 0.26, H, H + 0.36);
    g.fillStyle = '#161b24'; poly(g, cab.front); g.fill();
    g.fillStyle = '#1e2530'; poly(g, cab.top); g.fill();
    const roof = box(-0.33, 0.33, -0.33, 0.33, H + 0.36, H + 0.44);
    g.fillStyle = '#222a35'; poly(g, roof.front); g.fill();
    g.fillStyle = '#5d6878'; poly(g, roof.top); g.fill();
    // 창 (따뜻한 빛 한 줄)
    const w0 = this.proj(X - 0.18, H + 0.14, Z + 0.261), w1 = this.proj(X + 0.18, H + 0.26, Z + 0.261);
    g.fillStyle = 'rgba(242,230,200,0.35)'; g.fillRect(w0[0], w1[1], w1[0] - w0[0], w0[1] - w1[1]);
    // 램프
    const l = this.b.lights.find(l => l.x === x && l.y === y);
    if (l) {
      const a = this.lampAngle(l, k);
      const lp = this.proj(X + Math.cos(a) * 0.3, H + 0.2, Z + Math.sin(a) * 0.3);
      const r = this.tileW(x, y) * 0.32;
      g.save(); g.globalCompositeOperation = 'lighter';
      const gr = g.createRadialGradient(lp[0], lp[1], 0, lp[0], lp[1], r);
      gr.addColorStop(0, rgb(P.light, 0.9)); gr.addColorStop(0.12, rgb(P.light, 0.45)); gr.addColorStop(1, rgb(P.light, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(lp[0], lp[1], r, 0, Math.PI * 2); g.fill(); g.restore();
    }
  }

  drawLedge(g, x, y) {
    const X = this.wx(x), Z = this.wz(y);
    const top = [this.proj(X - 0.5, 0, Z - 0.55), this.proj(X + 0.45, 0, Z - 0.45), this.proj(X + 0.4, 0, Z + 0.5), this.proj(X - 0.5, 0, Z + 0.55)];
    const front = [top[3], top[2], this.proj(X + 0.4, -0.7, Z + 0.5), this.proj(X - 0.5, -0.7, Z + 0.55)];
    const side = [top[1], top[2], front[2], this.proj(X + 0.45, -0.7, Z - 0.45)];
    g.fillStyle = '#121720'; poly(g, side); g.fill();
    g.fillStyle = '#181e28'; poly(g, front); g.fill();
    g.fillStyle = rgb(P.snow); poly(g, top); g.fill();
  }

  lampAngle(l, k) {
    const a0 = angOf(l.seq[(this.prev.t + (l.phase || 0)) % l.seq.length]);
    const a1 = angOf(l.seq[(this.state.t + (l.phase || 0)) % l.seq.length]);
    if (this.state.status === 'caught' && this.state.alert && this.state.alert.kind === 'light') {
      const al = this.state.alert; return Math.atan2(al.y - l.y, al.x - l.x);
    }
    return angLerp(a0, a1, k);
  }

  drawBeams(g, k) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const l of this.b.lights) {
      const a = this.lampAngle(l, k);
      const X = this.wx(l.x), Z = this.wz(l.y);
      const lamp = this.proj(X + Math.cos(a) * 0.3, 2.1, Z + Math.sin(a) * 0.3);
      const R = l.range;
      const half = 0.43;
      const e1 = this.proj(X + Math.cos(a - half) * R, 0, Z + Math.sin(a - half) * R);
      const e2 = this.proj(X + Math.cos(a + half) * R, 0, Z + Math.sin(a + half) * R);
      const mid = this.proj(X + Math.cos(a) * R, 0, Z + Math.sin(a) * R);
      const gr = g.createLinearGradient(lamp[0], lamp[1], mid[0], mid[1]);
      const base = this.b.rain ? 0.2 : 0.13;
      gr.addColorStop(0, rgb(P.light, base)); gr.addColorStop(0.6, rgb(P.light, base * 0.35)); gr.addColorStop(1, rgb(P.light, 0));
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(lamp[0], lamp[1]); g.lineTo(e1[0], e1[1]); g.lineTo(e2[0], e2[1]); g.closePath(); g.fill();
    }
    g.restore();
  }

  drawHide(g, x, y) {
    const river = this.isRiver(x, y);
    const base = this.tp(x, y), tw = this.tileW(x, y);
    if (river) {
      // 얼음 둔덕: 깨진 얼음 판 몇 장
      for (let i = 0; i < 5; i++) {
        const ox = (hash(x, y, i) - 0.5) * tw * 0.7, oy = (hash(x, y, i + 5) - 0.5) * tw * 0.25;
        const w = tw * (0.16 + hash(x, y, i + 2) * 0.14), h = tw * (0.14 + hash(x, y, i + 4) * 0.2);
        const tilt = (hash(x, y, i + 8) - 0.5) * 0.9;
        g.save(); g.translate(base[0] + ox, base[1] + oy); g.rotate(tilt);
        const gr = g.createLinearGradient(0, -h, 0, 0); gr.addColorStop(0, 'rgba(206,220,236,0.92)'); gr.addColorStop(1, 'rgba(110,130,156,0.92)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(-w * 0.35, -h); g.lineTo(w * 0.4, -h * 0.85); g.lineTo(w / 2, 0); g.closePath(); g.fill();
        g.restore();
      }
      return;
    }
    // 갈대: 밑동 그늘 + 휘어진 줄기 묶음 + 이삭
    g.fillStyle = 'rgba(14,18,26,0.45)';
    g.beginPath(); g.ellipse(base[0], base[1] + tw * 0.02, tw * 0.42, tw * 0.13, 0, 0, Math.PI * 2); g.fill();
    g.lineCap = 'round';
    const clumps = 4;
    for (let c = 0; c < clumps; c++) {
      const cx = base[0] + (hash(x, y, c + 90) - 0.5) * tw * 0.62;
      const cy = base[1] + (hash(x, y, c + 95) - 0.5) * tw * 0.22;
      const lean = (hash(x, y, c + 99) - 0.5) * 0.5;
      const n = 9;
      for (let i = 0; i < n; i++) {
        const r1 = hash(x, y, c * 31 + i);
        const h = tw * (0.5 + r1 * 0.55) * (c % 2 ? 0.85 : 1);
        const spread = (i / (n - 1) - 0.5) * 0.9 + lean;
        const sway = Math.sin(this.time * 1.1 + c + i * 0.3) * tw * 0.025;
        const tx = cx + spread * h * 0.45 + sway, ty = cy - h;
        const mx = cx + spread * h * 0.12, my = cy - h * 0.55;
        const tone = 30 + hash(x, y, c * 7 + i) * 26;
        g.strokeStyle = `rgb(${tone},${tone + 7},${tone + 18})`;
        g.lineWidth = Math.max(0.8, tw * (0.012 + r1 * 0.01));
        g.beginPath(); g.moveTo(cx + (r1 - 0.5) * tw * 0.04, cy); g.quadraticCurveTo(mx, my, tx, ty); g.stroke();
        if (r1 > 0.62) {
          g.strokeStyle = `rgb(${tone + 40},${tone + 44},${tone + 50})`;
          g.lineWidth = Math.max(1.6, tw * 0.03);
          g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + spread * tw * 0.03, ty - tw * 0.08); g.stroke();
        }
      }
    }
  }

  drawShrub(g, x, y) {
    const base = this.tp(x, y - 0.42), tw = this.tileW(x, y);
    for (let i = 0; i < 5; i++) {
      const bx = base[0] + (hash(x, y, i) - 0.5) * tw * 0.8, r = tw * (0.08 + hash(x, y, i + 5) * 0.08);
      g.fillStyle = '#1b222d';
      g.beginPath(); g.ellipse(bx, base[1] - r * 0.6, r * 1.2, r, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(170,182,198,0.35)';
      g.beginPath(); g.ellipse(bx - r * 0.2, base[1] - r * 1.3, r * 0.8, r * 0.3, 0, 0, Math.PI * 2); g.fill();
    }
  }

  drawCairn(g, c) {
    const known = this.state.known[c.id];
    const kt = known ? Math.min(1, (performance.now() - (this.knownAt[c.id] || 0)) / 700) : 0;
    if (kt < 1) { g.save(); g.globalAlpha = 1 - kt; this.drawFigure(g, c.x, c.y, 'guard', { dir: c.dir, breathe: false }); g.restore(); }
    if (kt > 0) {
      g.save(); g.globalAlpha = kt;
      this.shadow(g, c.x, c.y, 0.35);
      const base = this.tp(c.x, c.y), tw = this.tileW(c.x, c.y);
      const stones = [[0.2, 0.13], [0.16, 0.12], [0.13, 0.1], [0.1, 0.09], [0.07, 0.08]];
      let yy = base[1];
      stones.forEach(([rx, ry], i) => {
        const w = tw * rx, h = tw * ry; yy -= h * 0.85;
        const gr = g.createLinearGradient(base[0] - w, yy - h, base[0] + w, yy + h);
        gr.addColorStop(0, '#4a5465'); gr.addColorStop(1, '#1c222c');
        g.fillStyle = gr; g.beginPath(); g.ellipse(base[0] + (hash(c.x, c.y, i) - 0.5) * tw * 0.05, yy, w, h, (hash(c.x, i, 3) - 0.5) * 0.3, 0, Math.PI * 2); g.fill();
        yy -= h * 0.6;
      });
      g.fillStyle = 'rgba(190,200,212,0.8)'; g.beginPath(); g.ellipse(base[0], yy + tw * 0.02, tw * 0.05, tw * 0.025, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  }

  // 얼굴 없는 실루엣
  drawFigure(g, x, y, kind, o = {}) {
    const H = ({ guard: 1.3, boy: 1.0, mother: 1.12, girl: 0.72, crutch: 1.12, elder: 1.12 }[kind] || 1) * (this.figScale || 1);
    const foot = this.proj(this.wx(x), 0, this.wz(y));
    const head = this.proj(this.wx(x), H, this.wz(y));
    const hp = foot[1] - head[1];
    this.shadow(g, x, y, kind === 'girl' ? 0.24 : 0.34);
    if (o.accent || o.active) {
      // 내 말: 발밑 고리(주황) — 판 위에서 바로 찾게
      const tw = this.tileW(x, y);
      const on = o.active || !o.dual;
      g.strokeStyle = on ? 'rgba(214,140,92,0.9)' : 'rgba(242,230,200,0.3)'; g.lineWidth = on ? 1.8 : 1;
      g.beginPath(); g.ellipse(foot[0], foot[1], tw * 0.3, tw * 0.165, 0, 0, Math.PI * 2); g.stroke();
    }
    g.save();
    g.translate(foot[0], foot[1]);
    const breath = o.breathe ? Math.sin(this.time * 2.2 + (o.id ? o.id.charCodeAt(1) : 0)) : 0;
    g.scale(hp, hp * (1 + breath * 0.012));
    if (o.breathe) g.rotate(breath * 0.012);
    if (o.hidden) g.globalAlpha *= 0.82;
    const path = figurePath(kind, o);
    g.fillStyle = P.fig;
    g.fill(path);
    g.lineWidth = 1.2 / hp; g.strokeStyle = P.rim; g.stroke(path);
    if (o.lit) { g.fillStyle = rgb(P.light, 0.32); g.fill(path); }
    if (kind === 'crutch') {
      // 목발
      g.strokeStyle = '#5b4a3a'; g.lineWidth = 0.035; g.lineCap = 'round';
      g.beginPath(); g.moveTo(0.2, -0.62); g.lineTo(0.27, 0.0); g.stroke();
      g.beginPath(); g.moveTo(0.14, -0.62); g.lineTo(0.26, -0.62); g.stroke();
    }
    if (kind === 'elder' || o.carryOld) {
      const cp = figurePath('old', {});
      g.save(); g.translate(0.02, -0.5); g.scale(0.72, 0.72); g.fillStyle = P.fig; g.fill(cp); g.strokeStyle = P.rim; g.lineWidth = 1.2 / hp / 0.72; g.stroke(cp); g.restore();
    }
    if (o.carry) {
      const cp = figurePath('girl', {});
      g.save(); g.translate(0.11, -0.42); g.scale(0.62, 0.62); g.fillStyle = P.fig; g.fill(cp); g.strokeStyle = P.rim; g.lineWidth = 1.2 / hp / 0.62; g.stroke(cp); g.restore();
    }
    if (o.accent && kind !== 'guard') {
      // 목도리 한 점
      g.fillStyle = P.accent;
      const sy = kind === 'girl' ? -0.74 : kind === 'mother' ? -0.77 : kind === 'elder' ? -0.79 : -0.76;
      g.beginPath(); g.ellipse(0, sy, 0.085, 0.03, 0, 0, Math.PI * 2); g.fill();
      const fl = Math.sin(this.time * 4) * 0.02;
      g.beginPath(); g.moveTo(0.03, sy); g.quadraticCurveTo(0.09, sy + 0.06, 0.12 + fl, sy + 0.14); g.lineTo(0.08 + fl, sy + 0.14); g.quadraticCurveTo(0.05, sy + 0.06, 0.0, sy + 0.01); g.fill();
    }
    g.restore();
    // 입김
    if (o.breathe && Math.random() < 0.012) this.puffs.push({ x: head[0] + (o.dir && o.dir.includes('W') ? -hp * 0.08 : hp * 0.08), y: head[1] + hp * 0.13, r: hp * 0.04, life: 0 });
  }

  drawParticles(g, dt) {
    // 입김
    g.save();
    this.puffs = this.puffs.filter(p => p.life < 1);
    for (const p of this.puffs) {
      p.life += dt / 1600; p.y -= dt * 0.012; p.x += dt * 0.006; p.r += dt * 0.006;
      g.fillStyle = `rgba(220,228,238,${0.22 * (1 - p.life)})`;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
    }
    // 눈 / 비
    const rain = this.b.rain;
    g.lineCap = 'round';
    for (const f of this.flakes) {
      if (rain) {
        f.y += dt * 0.0016 * (0.6 + f.z); f.x -= dt * 0.00012;
        if (f.y > 1) { f.y -= 1.05; f.x = Math.random(); }
        if (f.x < 0) f.x += 1;
        const x = f.x * this.w, y = f.y * this.h, l = 10 + f.z * 14;
        g.strokeStyle = `rgba(180,195,215,${0.12 + f.z * 0.18})`; g.lineWidth = 0.8 + f.z * 0.4;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x - l * 0.12, y + l); g.stroke();
      } else {
        f.y += dt * 0.00005 * (0.5 + f.z * 1.4);
        f.x += Math.sin(this.time * 0.7 + f.s * 10) * 0.00006 * dt;
        if (f.y > 1) { f.y -= 1.02; f.x = Math.random(); }
        const x = ((f.x % 1) + 1) % 1 * this.w, y = f.y * this.h;
        g.fillStyle = `rgba(225,232,240,${0.25 + f.z * 0.45})`;
        g.beginPath(); g.arc(x, y, 0.6 + f.z * 1.5, 0, Math.PI * 2); g.fill();
      }
    }
    g.restore();
  }

  drawFog(g) {
    const t = this.time;
    g.save();
    const farY = this.proj(0, 0, -this.b.H / 2)[1];
    for (let i = 0; i < 3; i++) {
      const y = farY + (i - 1) * this.tileW(3, 0) * 1.2 + Math.sin(t * 0.1 + i) * 8;
      const gr = g.createLinearGradient(0, y - 50, 0, y + 50);
      gr.addColorStop(0, 'rgba(78,94,120,0)'); gr.addColorStop(0.5, `rgba(78,94,120,${0.1 - i * 0.025})`); gr.addColorStop(1, 'rgba(78,94,120,0)');
      g.fillStyle = gr; g.fillRect(0, y - 50, this.w, 100);
    }
    // 비네트
    const vg = g.createRadialGradient(this.w / 2, this.h * 0.48, Math.min(this.w, this.h) * 0.35, this.w / 2, this.h * 0.5, Math.max(this.w, this.h) * 0.78);
    vg.addColorStop(0, 'rgba(8,10,15,0)'); vg.addColorStop(1, 'rgba(8,10,15,0.72)');
    g.fillStyle = vg; g.fillRect(0, 0, this.w, this.h);
    // 그레인
    g.globalAlpha = 0.05; g.globalCompositeOperation = 'overlay';
    g.fillStyle = g.createPattern(this.grain, 'repeat');
    g.translate((Math.random() * 64) | 0, (Math.random() * 64) | 0);
    g.fillRect(-64, -64, this.w + 64, this.h + 64);
    g.restore();
  }

  drawAlert(g, now) {
    const s = this.state;
    if (!s.alert || (s.status !== 'caught' && s.status !== 'fell')) return;
    const e = Math.min(1, (now - this.alertT) / 900);
    const p = this.tp(s.alert.x, s.alert.y, 0.4);
    const r = this.tileW(s.alert.x, s.alert.y);
    g.save();
    const vg = g.createRadialGradient(p[0], p[1], r * 0.6, p[0], p[1], Math.max(this.w, this.h) * 0.7);
    vg.addColorStop(0, 'rgba(6,8,12,0)'); vg.addColorStop(0.25, `rgba(6,8,12,${0.55 * e})`); vg.addColorStop(1, `rgba(6,8,12,${0.85 * e})`);
    g.fillStyle = vg; g.fillRect(0, 0, this.w, this.h);
    if (s.status === 'caught') {
      g.globalCompositeOperation = 'lighter';
      const gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 1.4);
      gr.addColorStop(0, rgb(P.light, 0.55 * e)); gr.addColorStop(1, rgb(P.light, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(p[0], p[1], r * 1.4, 0, Math.PI * 2); g.fill();
    } else {
      g.strokeStyle = `rgba(220,232,245,${0.6 * (1 - e)})`; g.lineWidth = 1.5;
      g.beginPath(); g.ellipse(p[0], p[1] + r * 0.3, r * (0.2 + e * 0.8), r * (0.1 + e * 0.4), 0, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
  }

  // ---- 입력 ----
  hit(px, py, prefer = null) {
    // 지금 누를 수 있는 칸(이동·던지기 목표)이 먼저 — 키 큰 실루엣이 뒤 칸을 가려도 누를 수 있게
    if (prefer) for (const t of prefer) if (inPoly(px, py, this.quad(t.x, t.y))) return { x: t.x, y: t.y };
    // 실루엣
    const s = this.state;
    const figs = [...s.g, ...this.b.cairns];
    for (const f of figs) {
      const foot = this.tp(f.x, f.y), head = this.tp(f.x, f.y, 1.3 * (this.figScale || 1));
      const w = this.tileW(f.x, f.y) * 0.3;
      if (px > foot[0] - w && px < foot[0] + w && py > head[1] && py < foot[1] + 4) return { fig: f.id, x: f.x, y: f.y };
    }
    for (let y = 0; y < this.b.H; y++) for (let x = 0; x < this.b.W; x++) {
      if (inPoly(px, py, this.quad(x, y))) return { x, y };
    }
    return null;
  }
}

function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function poly(g, pts) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); }
function inPoly(x, y, q) {
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    if (((q[i][1] > y) !== (q[j][1] > y)) && (x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0])) c = !c;
  }
  return c;
}

function makeGrain() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const im = g.createImageData(128, 128);
  for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}

// 단위 높이 1, 발 원점, 위가 −y
const pathCache = {};
function figurePath(kind) {
  if (pathCache[kind]) return pathCache[kind];
  const p = new Path2D();
  if (kind === 'guard') {
    p.ellipse(0, -0.86, 0.068, 0.075, 0, 0, Math.PI * 2);
    // 모자
    p.moveTo(-0.12, -0.905); p.quadraticCurveTo(0, -0.93, 0.12, -0.905); p.lineTo(0.1, -0.89); p.lineTo(-0.1, -0.89); p.closePath();
    p.moveTo(-0.075, -0.91); p.lineTo(-0.065, -0.985); p.quadraticCurveTo(0, -1.0, 0.07, -0.985); p.lineTo(0.078, -0.91); p.closePath();
    // 외투
    p.moveTo(-0.05, -0.79);
    p.bezierCurveTo(-0.15, -0.78, -0.19, -0.74, -0.19, -0.62);
    p.lineTo(-0.2, -0.36); p.lineTo(-0.17, -0.2); p.lineTo(0.17, -0.2); p.lineTo(0.2, -0.36); p.lineTo(0.19, -0.62);
    p.bezierCurveTo(0.19, -0.74, 0.15, -0.78, 0.05, -0.79); p.closePath();
    p.rect(-0.1, -0.22, 0.07, 0.22); p.rect(0.03, -0.22, 0.07, 0.22);
  } else if (kind === 'boy') {
    p.ellipse(0, -0.86, 0.075, 0.08, 0, 0, Math.PI * 2);
    p.moveTo(-0.085, -0.86); p.quadraticCurveTo(-0.09, -0.97, 0, -0.97); p.quadraticCurveTo(0.09, -0.97, 0.085, -0.86); p.lineTo(0.09, -0.8); p.lineTo(-0.09, -0.8); p.closePath();
    p.moveTo(-0.04, -0.78);
    p.bezierCurveTo(-0.13, -0.77, -0.16, -0.72, -0.16, -0.6);
    p.lineTo(-0.17, -0.42); p.lineTo(0.17, -0.42); p.lineTo(0.16, -0.6);
    p.bezierCurveTo(0.16, -0.72, 0.13, -0.77, 0.04, -0.78); p.closePath();
    p.moveTo(-0.11, -0.44); p.lineTo(-0.03, -0.44); p.lineTo(-0.035, 0); p.lineTo(-0.1, 0); p.closePath();
    p.moveTo(0.03, -0.44); p.lineTo(0.11, -0.44); p.lineTo(0.1, 0); p.lineTo(0.035, 0); p.closePath();
  } else if (kind === 'mother') {
    p.ellipse(0, -0.86, 0.07, 0.078, 0, 0, Math.PI * 2);
    // 머릿수건
    p.moveTo(-0.09, -0.85); p.quadraticCurveTo(-0.09, -0.97, 0, -0.97); p.quadraticCurveTo(0.09, -0.97, 0.09, -0.85); p.lineTo(0.11, -0.74); p.lineTo(-0.11, -0.74); p.closePath();
    p.moveTo(-0.05, -0.77);
    p.bezierCurveTo(-0.14, -0.76, -0.17, -0.7, -0.17, -0.58);
    p.lineTo(-0.21, -0.1); p.lineTo(0.21, -0.1); p.lineTo(0.17, -0.58);
    p.bezierCurveTo(0.17, -0.7, 0.14, -0.76, 0.05, -0.77); p.closePath();
    p.rect(-0.08, -0.12, 0.06, 0.12); p.rect(0.02, -0.12, 0.06, 0.12);
  } else if (kind === 'crutch' || kind === 'elder') {
    p.ellipse(0, -0.86, 0.072, 0.08, 0, 0, Math.PI * 2);
    p.moveTo(-0.085, -0.86); p.quadraticCurveTo(-0.09, -0.97, 0, -0.97); p.quadraticCurveTo(0.09, -0.97, 0.085, -0.86); p.lineTo(0.09, -0.8); p.lineTo(-0.09, -0.8); p.closePath();
    p.moveTo(-0.045, -0.78);
    p.bezierCurveTo(-0.15, -0.77, -0.18, -0.72, -0.18, -0.6);
    p.lineTo(-0.18, -0.4); p.lineTo(0.18, -0.4); p.lineTo(0.18, -0.6);
    p.bezierCurveTo(0.18, -0.72, 0.15, -0.77, 0.045, -0.78); p.closePath();
    if (kind === 'crutch') { p.moveTo(-0.12, -0.42); p.lineTo(-0.03, -0.42); p.lineTo(-0.04, 0); p.lineTo(-0.11, 0); p.closePath(); p.moveTo(0.03, -0.42); p.lineTo(0.11, -0.42); p.lineTo(0.09, -0.2); p.lineTo(0.04, -0.2); p.closePath(); }
    else { p.moveTo(-0.12, -0.42); p.lineTo(-0.03, -0.42); p.lineTo(-0.05, 0); p.lineTo(-0.12, 0); p.closePath(); p.moveTo(0.03, -0.42); p.lineTo(0.12, -0.42); p.lineTo(0.12, 0); p.lineTo(0.05, 0); p.closePath(); }
  } else if (kind === 'old') {
    // 업힌 노모: 둥근 등 + 머릿수건
    p.ellipse(-0.02, -0.92, 0.075, 0.08, 0, 0, Math.PI * 2);
    p.moveTo(-0.1, -0.9); p.quadraticCurveTo(-0.08, -1.02, 0.0, -1.01); p.quadraticCurveTo(0.09, -1.0, 0.07, -0.86); p.closePath();
    p.moveTo(-0.1, -0.84); p.bezierCurveTo(-0.22, -0.8, -0.24, -0.62, -0.2, -0.46); p.lineTo(0.14, -0.46); p.bezierCurveTo(0.16, -0.66, 0.08, -0.82, -0.1, -0.84); p.closePath();
  } else if (kind === 'girl') {
    p.ellipse(0, -0.82, 0.12, 0.13, 0, 0, Math.PI * 2);
    p.moveTo(-0.06, -0.7);
    p.bezierCurveTo(-0.2, -0.68, -0.22, -0.55, -0.22, -0.42);
    p.lineTo(-0.2, -0.24); p.lineTo(0.2, -0.24); p.lineTo(0.22, -0.42);
    p.bezierCurveTo(0.22, -0.55, 0.2, -0.68, 0.06, -0.7); p.closePath();
    p.rect(-0.12, -0.26, 0.09, 0.26); p.rect(0.03, -0.26, 0.09, 0.26);
  }
  pathCache[kind] = p;
  return p;
}
