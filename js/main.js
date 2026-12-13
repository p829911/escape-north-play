// 경계 — 여정형 로그라이트 프로토타입. 화면 전환, 지도, 사건, 검문, 기억 벽.
import {
  MAP, EVENTS, BUS, BUS_HOLD_MS, MAX, RES_LABEL, CLUE_TEXT,
  newRun, character, weightsFor, applyDelta, checkFail, travel, learn,
  memoryEntry, busResult, puzzleOutcome,
} from './core/journey.js';
import { josa } from './core/josa.js';
import { loadMemory, saveMemory, clearMemory } from './core/memory.js';
import { mountPuzzle } from './ui/puzzle-screen.js';
import { initAudio, setScene, sfx, setMuted, isMuted, engineLevel } from './ui/audio.js';

const app = document.getElementById('app');
const MODE_KEY = 'kg_mode';
export function getMode() { try { return localStorage.getItem(MODE_KEY) || 'story'; } catch { return 'story'; } }
function setMode(v) { try { localStorage.setItem(MODE_KEY, v); } catch {} }
const fade = document.getElementById('fade');
const hooks = { puzzle: null };
let run = null;
let cleanup = null;
let screenName = '';
let lastEntry = null;
const done = new Set();

const art = name => `assets/${name}.jpg`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wait = ms => new Promise(r => setTimeout(r, window.__fast ? Math.min(ms, 30) : ms));
const AGE_KO = { 15: '열다섯', 34: '서른넷', 7: '일곱' };

// ---------- 전환 ----------
let busy = false;
async function go(name, render, { quiet = false } = {}) {
  if (busy) return; busy = true;
  fade.classList.add('on');
  if (!quiet) sfx.paper();
  await wait(480);
  if (cleanup) { cleanup(); cleanup = null; }
  app.innerHTML = '';
  screenName = name;
  setScene(name === 'puzzle' ? 'puzzle' : name);
  cleanup = render() || null;
  app.firstElementChild?.focus?.({ preventScroll: true });
  await wait(60);
  fade.classList.remove('on');
  busy = false;
}

function resHTML() {
  if (!run) return '';
  return `<div class="res" aria-label="자원">${Object.keys(MAX).map(k => {
    const v = run.res[k];
    const pips = Array.from({ length: MAX[k] }, (_, i) => `<i class="pip${i < v ? ' on' : ''}"></i>`).join('');
    return `<span class="r${v <= 1 ? ' low' : ''}" data-res="${k}"><span>${RES_LABEL[k]}</span><span class="pips" aria-label="${v}/${MAX[k]}">${pips}</span></span>`;
  }).join('')}</div>`;
}
function deltaHTML(shown) {
  if (!shown || !shown.length) return '';
  return `<div class="delta">${shown.map(s => `<span class="${s.d < 0 ? 'minus' : ''}">${RES_LABEL[s.k]} ${s.d > 0 ? '+' : '−'}${Math.abs(s.d)}</span>`).join('')}</div>`;
}
function whoName() {
  const ch = character(run);
  return ch.id === 'mother' ? `${run.name}${josa(run.name, '와', '과')} ${run.comp}` : run.name;
}

// ---------- 타이틀 ----------
function title() {
  const mem = loadMemory();
  go('title', () => {
    app.innerHTML = `
    <section class="screen title" tabindex="-1">
      <div class="art" style="background-image:url(${art('river_night')})"></div>
      <div class="grain"></div>
      <div class="title-wrap reveal">
        <h1 style="animation-delay:.1s">경계</h1>
        <p class="tag" style="animation-delay:.35s">강 건너 불빛까지, 한 사람의 길.</p>
        <div class="menu" style="animation-delay:.6s">
          <button class="btn" data-go="start" type="button">떠난다</button>
          <div class="mode" role="radiogroup" aria-label="난이도">
            <button type="button" role="radio" data-mode="story" aria-checked="${getMode() === 'story'}">이야기 중심<span>들켜도 한 수 물린다</span></button>
            <button type="button" role="radio" data-mode="normal" aria-checked="${getMode() === 'normal'}">보통<span>들키면 하룻밤을 더 숨는다</span></button>
          </div>
          ${mem.length ? `<button class="btn quiet" data-go="wall" type="button">기억 벽 · ${mem.length}명</button>` : ''}
        </div>
      </div>
      <p class="title-foot">가상의 나라와 인물이다. 여러 실제 증언에서 반복되는 상황만 빌려 왔다.</p>
    </section>`;
    app.querySelector('[data-go=start]').onclick = () => startRun();
    app.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { setMode(b.dataset.mode); app.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-checked', String(x === b))); sfx.ui(); });
    const w = app.querySelector('[data-go=wall]'); if (w) w.onclick = () => wall();
  }, { quiet: true });
}

function startRun(seed) {
  run = newRun(seed ?? (Date.now() & 0x7fffffff), loadMemory());
  done.clear();
  intro();
}

// ---------- 인물 ----------
function intro() {
  const ch = character(run);
  const clues = Object.entries(run.clues);
  go('intro', () => {
    app.innerHTML = `
    <section class="screen intro" tabindex="-1">
      <div class="art" style="background-image:url(${art('village')});opacity:.75"></div>
      <div class="grain"></div>
      <div class="intro-body reveal">
        <h2 class="who" style="animation-delay:.1s">${esc(whoName())}</h2>
        <p class="meta" style="animation-delay:.25s">${esc(ch.sub)}</p>
        ${ch.intro.map((l, i) => `<p class="line" style="animation-delay:${0.45 + i * 0.35}s">${esc(l)}</p>`).join('')}
        ${clues.length ? `<div class="notes" style="animation-delay:1.3s">${clues.map(([, c]) => `<p><b>${esc(c.name)}</b>의 말 — ${esc(c.text)}</p>`).join('')}</div>` : ''}
        <div class="menu" style="animation-delay:${clues.length ? 1.6 : 1.3}s"><button class="btn" data-go type="button">집을 나선다</button></div>
      </div>
    </section>`;
    app.querySelector('[data-go]').onclick = () => map();
  });
}

// ---------- 지도 ----------
function available() {
  if (!done.has(run.node)) return [run.node];
  return MAP.nodes[run.node].next;
}

function map() {
  go('map', () => {
    app.innerHTML = `
    <section class="screen map-screen" tabindex="-1">
      <div class="map-bg"></div>
      <header class="map-top">
        <div><span class="name">${esc(whoName())}</span><span class="day">${run.day}일째 밤${run.flags.heavy ? ' · 짐이 무겁다' : ''}</span></div>
        ${resHTML()}
      </header>
      <svg class="map-svg" role="group" aria-label="지도"></svg>
      <p class="map-foot serif" data-foot></p>
    </section>`;
    const svg = app.querySelector('.map-svg');
    const foot = app.querySelector('[data-foot]');
    const draw = () => drawMap(svg, foot);
    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  });
}

function drawMap(svg, foot) {
  const r = svg.getBoundingClientRect();
  const W = r.width, H = r.height;
  const wide = W > H;
  const padX = wide ? Math.max(W * 0.18, (W - 760) / 2) : 34, padY = 26;
  const X = x => padX + x * (W - padX * 2), Y = y => padY + y * (H - padY * 2);
  const av = available();
  const ns = MAP.nodes;
  let s = '<defs><radialGradient id="glow"><stop offset="0" stop-color="#f2e6c8" stop-opacity=".22"/><stop offset="1" stop-color="#f2e6c8" stop-opacity="0"/></radialGradient></defs>';
  // 강 띠
  const ry0 = Y(0.47), ry1 = Y(0.68);
  const wavePts = (y, a) => { const pts = []; for (let x = -10; x <= W + 20; x += 20) pts.push([x, y + Math.sin(x * 0.012 + a) * 10 + Math.sin(x * 0.031) * 4]); return pts; };
  const toD = pts => pts.map((p, i) => `${i ? 'L' : 'M'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const top = wavePts(ry0, 0), bot = wavePts(ry1, 1.3), mid = wavePts((ry0 + ry1) / 2, 0.6);
  s += `<path d="${toD([...top, ...bot.reverse()])} Z" fill="rgba(77,92,117,.22)"/>`;
  s += `<path d="${toD(top)}" stroke="rgba(201,208,216,.22)" fill="none"/>`;
  s += `<path d="${toD(bot.reverse())}" stroke="rgba(201,208,216,.22)" fill="none"/>`;
  s += `<path d="${toD(mid)}" stroke="rgba(201,208,216,.28)" stroke-dasharray="2 7" fill="none"/>`;
  // 구간 이름
  const secY = { village: Y(0.9), river: Y(0.575), city: Y(0.2) };
  for (const sc of MAP.sections) s += `<text class="sec" x="${wide ? padX * 0.4 : 12}" y="${secY[sc.id]}" ${wide ? '' : `transform="rotate(-90 12 ${secY[sc.id]})" text-anchor="middle"`}>${sc.name}</text>`;
  // 길
  const visitedPairs = new Set();
  for (let i = 1; i < run.visited.length; i++) visitedPairs.add(run.visited[i - 1] + '>' + run.visited[i]);
  for (const [id, n] of Object.entries(ns)) for (const to of n.next) {
    const m = ns[to];
    const walked = visitedPairs.has(id + '>' + to);
    const open = id === run.node && done.has(id) && av.includes(to);
    const st = walked ? 'stroke="rgba(214,219,225,.75)" stroke-width="1.5"' : open ? 'stroke="rgba(242,230,200,.7)" stroke-dasharray="3 5" stroke-width="1.3"' : 'stroke="rgba(141,150,163,.25)" stroke-dasharray="2 6"';
    const mx = (X(n.x) + X(m.x)) / 2 + (m.y - n.y) * 18, my = (Y(n.y) + Y(m.y)) / 2;
    s += `<path d="M ${X(n.x)} ${Y(n.y)} Q ${mx} ${my} ${X(m.x)} ${Y(m.y)}" fill="none" ${st}/>`;
  }
  // 노드
  for (const [id, n] of Object.entries(ns)) {
    const cur = id === run.node;
    const can = av.includes(id);
    const was = run.visited.includes(id);
    const x = X(n.x), y = Y(n.y);
    const icon = n.kind === 'river' ? `<path d="M ${x - 4} ${y} q 2 -2 4 0 t 4 0" stroke="${can ? '#f2e6c8' : 'rgba(214,219,225,.6)'}" fill="none" stroke-width="1"/>` : '';
    const fill = cur ? '#d6dbe1' : was ? 'rgba(141,150,163,.6)' : 'rgba(21,27,37,.9)';
    const ring = can ? '#f2e6c8' : was || cur ? 'rgba(214,219,225,.7)' : 'rgba(141,150,163,.4)';
    const lx = n.x > 0.55 ? x + 14 : x - 14, anchor = n.x > 0.55 ? 'start' : 'end';
    s += `<g class="node${can ? ' can' : ''}" data-node="${id}" ${can ? `tabindex="0" role="button" aria-label="${n.label}"` : ''}>
      ${can ? `<circle cx="${x}" cy="${y}" r="15" fill="rgba(242,230,200,.07)"><animate attributeName="r" values="11;17;11" dur="2.6s" repeatCount="indefinite"/></circle>` : ''}
      <circle cx="${x}" cy="${y}" r="22" fill="transparent"/>
      ${cur ? `<circle cx="${x}" cy="${y}" r="26" fill="url(#glow)"/><circle cx="${x}" cy="${y}" r="11" fill="none" stroke="#c27a4a" stroke-width="1.2"/>` : ''}
      <circle class="ring" cx="${x}" cy="${y}" r="${n.kind === 'end' ? 4 : 6.5}" fill="${fill}" stroke="${ring}" stroke-width="1.2"/>
      ${cur && !done.has(id) ? '' : icon}
      <text x="${lx}" y="${y + 4.5}" text-anchor="${anchor}">${n.label}</text>
    </g>`;
  }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = s;
  const cur = ns[run.node];
  foot.textContent = !done.has(run.node) ? `${cur.label}.` : av.length > 1 ? '어느 쪽으로 갈까.' : `다음은 ${ns[av[0]].label}.`;
  svg.querySelectorAll('.node.can').forEach(el => {
    const f = () => openNode(el.dataset.node);
    el.addEventListener('click', f);
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } });
  });
}

function openNode(id) {
  if (id !== run.node) {
    const r = travel(run, id);
    if (!r) return;
    if (run.over) return final();
  }
  const n = MAP.nodes[id];
  if (n.kind === 'event') eventScreen(n.event);
  else if (n.kind === 'river') puzzle(n.board);
  else if (n.kind === 'bus') bus();
  else if (n.kind === 'end') { run.over = { kind: 'end' }; final(); }
}

function complete() { done.add(run.node); if (run.over) final(); else map(); }

// ---------- 사건 ----------
function eventScreen(id) {
  const ev = EVENTS[id];
  go('event', () => {
    const note = ev.note ? ev.note(run) : null;
    const clue = ev.clue ? ev.clue(run) : null;
    app.innerHTML = `
    <section class="screen event" tabindex="-1">
      <div class="pic"><div class="art" style="background-image:url(${art(ev.art)})"></div></div>
      <div class="body">
        <div class="reveal" data-main>
          <p class="place" style="animation-delay:.05s">${esc(ev.place)}</p>
          <h2 style="animation-delay:.12s">${esc(ev.title)}</h2>
          ${ev.text(run).map((t, i) => `<p class="t" style="animation-delay:${0.25 + i * 0.25}s">${esc(t)}</p>`).join('')}
          ${clue ? `<p class="clue${note ? ' marked' : ''}" style="animation-delay:${0.3 + ev.text(run).length * 0.25}s">${esc(clue)}</p>` : ''}
          ${note ? `<p class="note" style="animation-delay:${0.5 + ev.text(run).length * 0.25}s"><b>${esc(note.name)}</b>의 말 — ${esc(note.text)}</p>` : ''}
          <div class="choices" style="animation-delay:${0.6 + ev.text(run).length * 0.25}s">
            ${ev.choices.map((c, i) => {
              const ok = !c.req || c.req(run);
              return `<button class="btn" data-choice="${i}" type="button" ${ok ? '' : 'disabled'}>${esc(c.label)}${c.sub ? ` <span class="sub">${esc(c.sub)}</span>` : ''}</button>`;
            }).join('')}
          </div>
        </div>
        <div class="result reveal" data-result hidden></div>
        <div style="margin-top:18px">${resHTML()}</div>
      </div>
    </section>`;
    app.querySelectorAll('[data-choice]').forEach(b => b.onclick = () => choose(ev, +b.dataset.choice));
  });
}

function choose(ev, i) {
  const c = ev.choices[i];
  if (!c || (c.req && !c.req(run))) return false;
  sfx.ui();
  const r = c.effect(run) || {};
  const shown = applyDelta(run, r.delta);
  checkFail(run);
  run.log.push({ node: run.node, choice: c.label });
  const main = app.querySelector('[data-main]');
  main.querySelector('.choices').remove();
  const res = app.querySelector('[data-result]');
  res.hidden = false;
  res.innerHTML = `${(r.text || []).map((t, j) => `<p style="animation-delay:${j * 0.35}s">${esc(t)}</p>`).join('')}
    <div style="animation-delay:${(r.text || []).length * 0.35}s">${deltaHTML(shown)}</div>
    <div class="choices" style="animation-delay:${(r.text || []).length * 0.35 + 0.2}s"><button class="btn" data-cont type="button">${run.over ? '…' : '계속'}</button></div>`;
  const rs = app.querySelector('.res'); if (rs) rs.outerHTML = resHTML();
  res.querySelector('[data-cont]').onclick = () => complete();
  sfx.paper();
  return true;
}

// ---------- 강 ----------
function puzzle(boardId) {
  const ch = character(run);
  go('puzzle', () => {
    const sec = MAP.nodes[run.node]?.section;
    const m = mountPuzzle(app, {
      boardId,
      rain: !!run.flags.rain && sec === 'river',
      weights: weightsFor(run),
      mech: ch.mech || {},
      char: ch.id,
      chars: ch.fig || { p: 'boy', c: null },
      names: { p: run.name, c: run.comp },
      clues: run.clues,
      story: getMode() === 'story',
      attempts: run.attempts[boardId] || 0,
      onHint: lvl => { run.hints = (run.hints || 0) + 1; },
      hooks,
      onLearn: k => learn(run, k),
      onEnd: (status) => puzzleEnd(boardId, status),
    });
    return () => m.destroy();
  });
}

function puzzleEnd(boardId, status) {
  const out = puzzleOutcome(run, boardId, status);
  const sec = app.querySelector('.puzzle');
  if (status === 'win') {
    if (boardId === 'b8') return riverDone();
    return complete();
  }
  const card = document.createElement('div');
  card.className = 'pz-card';
  card.innerHTML = `<div class="in reveal">
    <h3>${esc(out.title)}</h3>
    ${out.text.map((t, i) => `<p style="animation-delay:${0.2 + i * 0.4}s">${esc(t)}</p>`).join('')}
    <div style="animation-delay:${0.4 + out.text.length * 0.4}s">${deltaHTML(out.shown)}</div>
    <div class="menu" style="animation-delay:${0.6 + out.text.length * 0.4}s">
      <button class="btn" data-retry type="button">${run.over ? '…' : '다시 건넌다'}</button>
    </div></div>`;
  sec.appendChild(card);
  card.querySelector('[data-retry]').onclick = () => run.over ? final() : puzzle(boardId);
}

function riverDone() {
  done.add(run.node);
  go('event', () => {
    app.innerHTML = `
    <section class="screen final with-art" tabindex="-1">
      <div class="art" style="background-image:url(${art('city_edge')})"></div>
      <div class="reveal">
        <p class="big" style="animation-delay:.2s">강은 생각보다 짧았다.</p>
        <p class="t" style="animation-delay:.9s">돌아보니 건너편 초소에서 사람들이 나오고 있었다.</p>
        <p class="t" style="animation-delay:1.5s">${character(run).id === 'mother' ? `${esc(run.comp)}의 발이 얼어 감각이 없다.` : '발이 얼어 감각이 없다.'}</p>
        <div class="menu" style="animation-delay:2.1s"><button class="btn" data-go type="button">걷는다</button></div>
      </div>
    </section>`;
    app.querySelector('[data-go]').onclick = () => map();
  });
}

// ---------- 버스 검문 ----------
function bus() {
  go('bus', () => {
    const note = run.clues.bus;
    app.innerHTML = `
    <section class="screen bus" tabindex="-1">
      <div class="art" style="background-image:url(${art(BUS.art)})"></div>
      <div class="grain"></div>
      <div class="bus-body">
        <div data-lines></div>
        ${note ? `<p class="note" style="font-size:13px;color:var(--muted);margin-top:14px"><b style="color:var(--text);font-weight:500">${esc(note.name)}</b>의 말 — ${esc(note.text)}</p>` : ''}
        <div class="tempt" data-tempt hidden>${BUS.tempt.map((t, i) => `<button class="btn" data-move="${i}" type="button">${esc(t)}</button>`).join('')}</div>
        <div data-result class="reveal"></div>
      </div>
    </section>`;
    const sec = app.querySelector('.bus');
    const linesEl = app.querySelector('[data-lines]');
    const tempt = app.querySelector('[data-tempt]');
    let finished = false;
    const timers = [];
    const later = (ms, f) => timers.push(setTimeout(f, window.__fast ? ms / 30 : ms));
    const lines = [...BUS.lines, character(run).id === 'mother' ? `${run.comp}의 손을 쥔다. 숨을 고른다.` : '숨을 고른다.'];
    lines.forEach((l, i) => later(400 + i * 1500, () => {
      const p = document.createElement('p'); p.textContent = l; p.className = 'reveal-line';
      p.style.cssText = 'opacity:0;transition:opacity .9s ease'; linesEl.appendChild(p); requestAnimationFrame(() => p.style.opacity = 1);
      if (i === 1) sfx.footsteps(3, 0.6);
    }));
    later(400 + lines.length * 1500 - 600, () => { tempt.hidden = false; sec.classList.add('closed'); sfx.footsteps(6, 0.7, 0.3); engineLevel(0.03); });
    const holdStart = 400 + lines.length * 1500;
    later(holdStart + BUS_HOLD_MS * 0.55, () => sfx.footsteps(4, 0.65));
    later(holdStart + BUS_HOLD_MS, () => resolve(false));
    function resolve(moved) {
      if (finished) return; finished = true;
      timers.forEach(clearTimeout);
      tempt.remove();
      sec.classList.remove('closed');
      const r = busResult(run, moved);
      if (moved) sfx.caught(); else { engineLevel(0.08); }
      const res = app.querySelector('[data-result]');
      res.innerHTML = `${r.text.map((t, i) => `<p style="animation-delay:${0.2 + i * 0.5}s">${esc(t)}</p>`).join('')}
        <div style="animation-delay:${0.3 + r.text.length * 0.5}s">${deltaHTML(r.delta)}</div>
        <div class="menu" style="animation-delay:${0.5 + r.text.length * 0.5}s;margin-top:16px"><button class="btn" data-cont type="button">${run.over ? '…' : '내린다'}</button></div>`;
      res.querySelector('[data-cont]').onclick = () => complete();
    }
    tempt.querySelectorAll('[data-move]').forEach(b => b.onclick = () => resolve(true));
    const onKey = e => { if (!finished && !tempt.hidden && e.key !== 'Tab') resolve(true); };
    window.addEventListener('keydown', onKey);
    hooks.bus = { move: () => resolve(true), skip: () => resolve(false) };
    return () => { timers.forEach(clearTimeout); window.removeEventListener('keydown', onKey); hooks.bus = null; };
  });
}

// ---------- 끝 ----------
function final() {
  const ch = character(run);
  const entry = memoryEntry(run);
  const mem = loadMemory();
  mem.push(entry); saveMemory(mem);
  lastEntry = entry;
  const end = run.over?.kind === 'end';
  go('final', () => {
    if (end) {
      app.innerHTML = `
      <section class="screen final with-art" tabindex="-1">
        <div class="art" style="background-image:url(${art('desert_fence')})"></div>
        <div class="reveal">
          <p class="who" style="animation-delay:.1s">${esc(entry.who)} · ${run.day}일째</p>
          <p class="big" style="animation-delay:.4s">버스는 북쪽으로 달렸다.<br>그 너머에 긴 길이 있다.</p>
          <p class="t" style="animation-delay:1.3s">긴 길은 다음에.</p>
          <p class="t" style="animation-delay:1.7s;color:var(--muted);font-family:var(--sans);font-size:13px">프로토타입은 여기까지다. 사막의 철조망, 남쪽 강의 밤배, 도착은 다음 판에.</p>
          <div class="menu" style="animation-delay:2.2s"><button class="btn" data-go type="button">기억 벽</button></div>
        </div>
      </section>`;
    } else {
      app.innerHTML = `
      <section class="screen final" tabindex="-1">
        <div class="reveal">
          <p class="big" style="animation-delay:.6s">${esc(run.over.text)}</p>
          <p class="who" style="animation-delay:1.6s">${esc(entry.who)} · ${esc(entry.line)}</p>
          <div class="menu" style="animation-delay:2.4s"><button class="btn" data-go type="button">기억 벽</button></div>
        </div>
      </section>`;
    }
    app.querySelector('[data-go]').onclick = () => wall();
  });
}

function wall() {
  const mem = loadMemory();
  go('wall', () => {
    const list = [...mem].reverse();
    app.innerHTML = `
    <section class="screen wall" tabindex="-1">
      <div class="art" style="background-image:url(${art('memorial')})"></div>
      <header class="wall-head">
        <h2>기억 벽</h2>
        <p>${mem.length ? `${mem.length}명이 이 길에 있었다. 남긴 말은 다음 사람이 안고 간다.` : '아직 아무도 없다.'}</p>
      </header>
      <div class="notes-grid">
        ${list.map((m, i) => {
          const rot = ((m.seed % 7) - 3) * 0.6;
          const isNew = lastEntry && m.seed === lastEntry.seed && i === 0;
          return `<article class="note-card${isNew ? ' new' : ''}" style="--r:${rot}deg">
            <div><span class="n">${esc(m.who)}</span><span class="a">${esc(m.age)}</span></div>
            <p class="l">${esc(m.line)}</p>
            ${m.clue && CLUE_TEXT[m.clue] ? `<p class="c">${esc(CLUE_TEXT[m.clue])}</p>` : ''}
          </article>`;
        }).join('')}
      </div>
      <footer class="wall-foot">
        <button class="btn" data-go="next" type="button">다음 사람</button>
        <button class="btn quiet" data-go="title" type="button">처음으로</button>
      </footer>
    </section>`;
    app.querySelector('[data-go=next]').onclick = () => startRun();
    app.querySelector('[data-go=title]').onclick = () => title();
    lastEntry = null;
  });
}

// ---------- 시작 ----------
const unlock = () => { initAudio(); };
window.addEventListener('pointerdown', unlock, { once: false });
window.addEventListener('keydown', unlock, { once: false });
const muteBtn = document.getElementById('mute');
if (isMuted()) muteBtn.classList.add('off');
muteBtn.onclick = () => { initAudio(); setMuted(!isMuted()); muteBtn.classList.toggle('off', isMuted()); muteBtn.setAttribute('aria-label', isMuted() ? '소리 켜기' : '소리 끄기'); };

// 테스트 훅
window.__g = {
  get run() { return run; },
  get screen() { return screenName; },
  get busy() { return busy; },
  get puzzle() { return hooks.puzzle; },
  get bus() { return hooks.bus; },
  done,
  start: seed => startRun(seed),
  title, map, wall, intro,
  node: id => openNode(id),
  available: () => available(),
  choose: i => { const ev = EVENTS[MAP.nodes[run.node].event]; return choose(ev, i); },
  cont: () => { const b = app.querySelector('[data-cont],[data-go],[data-retry]'); if (b) b.click(); return !!b; },
  clearMemory: () => clearMemory(),
  mute: () => { setMuted(true); muteBtn.classList.add('off'); },
  setMode: v => setMode(v),
  memory: () => loadMemory(),
};

title();
