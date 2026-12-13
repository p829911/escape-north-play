// 경계 — 여정형 로그라이트 프로토타입. 화면 전환, 인물 고르기, 지도, 사건, 검문, 기억 벽.
import {
  EVENTS, BUS, BUS_HOLD_MS, MAX, RES_LABEL, CLUE_TEXT, SECTIONS,
  newRun, character, whoName, weightsFor, applyDelta, checkFail, travel, learn,
  memoryEntry, busResult, busLastLine, puzzleOutcome, riverDoneLines,
} from './core/journey.js';
import { CHARACTERS } from './core/characters.js';
import { PLANS, planClues, visibleRows, applyPlan } from './core/plans.js';
import { loadMemory, saveMemory, clearMemory } from './core/memory.js';
import { mountPuzzle, clearSeenRules } from './ui/puzzle-screen.js';
import { initAudio, setScene, sfx, setMuted, isMuted, engineLevel, setRain } from './ui/audio.js';

const app = document.getElementById('app');
const fade = document.getElementById('fade');
const MODE_KEY = 'kg_mode';
const PLANS_ON = true; // 계획 레이어(건너기 계획·검문소 앞)
export function getMode() { try { return localStorage.getItem(MODE_KEY) || 'story'; } catch { return 'story'; } }
function setMode(v) { try { localStorage.setItem(MODE_KEY, v); } catch {} }
const hooks = { puzzle: null, plan: null, bus: null };
let run = null;
let cleanup = null;
let screenName = '';
let lastEntry = null;
let pickedChar = null;
const done = new Set();

const art = name => `assets/${name}.jpg`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wait = ms => new Promise(r => setTimeout(r, window.__fast ? Math.min(ms, 30) : ms));
const val = (v, r) => typeof v === 'function' ? v(r) : v;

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
          <button class="btn" data-go="start" type="button">떠날 사람을 고른다</button>
          ${mem.length ? `<button class="btn quiet" data-go="wall" type="button">기억 벽 · ${mem.length}명</button>` : ''}
        </div>
      </div>
      <p class="title-foot">가상의 나라와 인물이다. 여러 실제 증언에서 반복되는 상황만 빌려 왔다.</p>
    </section>`;
    app.querySelector('[data-go=start]').onclick = () => pick();
    const w = app.querySelector('[data-go=wall]'); if (w) w.onclick = () => wall();
  }, { quiet: true });
}

// ---------- 인물 고르기 ----------
function pick() {
  const mem = loadMemory();
  const tried = new Set(mem.map(m => m.char));
  go('pick', () => {
    app.innerHTML = `
    <section class="screen pick" tabindex="-1">
      <header class="pick-head reveal"><h2 style="animation-delay:.05s">누가 떠나는가</h2>
        <p style="animation-delay:.15s">네 사람의 길은 서로 다르다. 같은 강도 다르게 건넌다.</p></header>
      <div class="pick-grid">
        ${CHARACTERS.map((c, i) => `
        <button class="pcard${tried.has(c.id) ? ' tried' : ''}" type="button" data-char="${c.id}" style="animation-delay:${0.15 + i * 0.08}s">
          <span class="pimg" style="background-image:url(${art(c.art)})"></span>
          <span class="pbody">
            <span class="pk">${esc(c.kind)}${i === 0 && !mem.length ? ' <em>처음이라면</em>' : ''}</span>
            <span class="pw">${esc(c.why)}</span>
            <span class="pm"><b>${esc(c.mechTitle)}</b> ${esc(c.mechText)}</span>
          </span>
        </button>`).join('')}
      </div>
      <footer class="pick-foot">
        <div class="mode" role="radiogroup" aria-label="난이도">
          <button type="button" role="radio" data-mode="story" aria-checked="${getMode() === 'story'}">이야기 중심<span>들켜도 한 수 물린다</span></button>
          <button type="button" role="radio" data-mode="normal" aria-checked="${getMode() === 'normal'}">보통<span>들키면 처음 자리에서 다시(온기 −1)</span></button>
        </div>
        <button class="btn quiet" data-go="random" type="button">아무나 — 다음 사람</button>
      </footer>
    </section>`;
    app.querySelectorAll('[data-char]').forEach(b => b.onclick = () => startRun(undefined, b.dataset.char));
    app.querySelector('[data-go=random]').onclick = () => startRun();
    app.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { setMode(b.dataset.mode); app.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-checked', String(x === b))); sfx.ui(); });
  });
}

function startRun(seed, charId) {
  pickedChar = charId || null;
  run = newRun(seed ?? (Date.now() & 0x7fffffff), loadMemory(), charId || null, { plans: PLANS_ON });
  done.clear();
  intro();
}

// ---------- 인물 소개 ----------
function intro() {
  const ch = character(run);
  const clues = Object.entries(run.clues);
  go('intro', () => {
    app.innerHTML = `
    <section class="screen intro" tabindex="-1">
      <div class="art" style="background-image:url(${art(ch.art)})"></div>
      <div class="grain"></div>
      <div class="intro-body reveal">
        <p class="meta" style="animation-delay:.05s">${esc(ch.kind)}</p>
        <h2 class="who" style="animation-delay:.1s">${esc(whoName(run))}</h2>
        ${ch.intro.map((l, i) => `<p class="line" style="animation-delay:${0.35 + i * 0.3}s">${esc(l)}</p>`).join('')}
        <p class="keep" style="animation-delay:1s"><span>지키려는 것</span> ${esc(ch.keep)}</p>
        <p class="mech" style="animation-delay:1.2s">${esc(ch.sub)}</p>
        ${clues.length ? `<div class="notes" style="animation-delay:1.4s">${clues.map(([, c]) => `<p><b>${esc(c.name)}</b>의 말 — ${esc(c.text)}</p>`).join('')}</div>` : ''}
        <div class="menu" style="animation-delay:${clues.length ? 1.7 : 1.5}s"><button class="btn" data-go type="button">집을 나선다</button></div>
      </div>
    </section>`;
    app.querySelector('[data-go]').onclick = () => map();
  });
}

// ---------- 지도 ----------
function available() {
  if (!done.has(run.node)) return [run.node];
  return run.map.nodes[run.node].next;
}

function map() {
  go('map', () => {
    app.innerHTML = `
    <section class="screen map-screen" tabindex="-1">
      <div class="map-bg"></div>
      <header class="map-top">
        <div><span class="name">${esc(whoName(run))}</span><span class="day">${run.day}일째 밤${run.flags.heavy ? ' · 짐이 무겁다' : ''}${run.flags.rain ? ' · 비' : ''}</span></div>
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

const ACCENT = { boy: '#c27a4a', mother: '#c9906a', crutch: '#a9b98f', elder: '#b9a07a' };

function drawMap(svg, foot) {
  const r = svg.getBoundingClientRect();
  const W = r.width, H = r.height;
  const wide = W > H;
  const padX = wide ? Math.max(W * 0.16, (W - 820) / 2) : 30, padY = 22;
  const X = x => padX + x * (W - padX * 2), Y = y => padY + y * (H - padY * 2);
  const av = available();
  const ns = run.map.nodes;
  const accent = ACCENT[run.char] || '#c27a4a';
  const secOf = id => ns[id].section;
  // 구간 경계(y)
  const ys = { village: [], river: [], city: [] };
  for (const n of Object.values(ns)) ys[n.section].push(n.y);
  const rTop = Math.min(...ys.river), rBot = Math.max(...ys.river);
  const vTop = Math.min(...ys.village);
  let s = `<defs>
    <radialGradient id="glow"><stop offset="0" stop-color="#f2e6c8" stop-opacity=".25"/><stop offset="1" stop-color="#f2e6c8" stop-opacity="0"/></radialGradient>
    <linearGradient id="riverg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#4d5c75" stop-opacity=".18"/><stop offset=".5" stop-color="#4d5c75" stop-opacity=".3"/><stop offset="1" stop-color="#4d5c75" stop-opacity=".18"/></linearGradient>
  </defs>`;
  const toD = pts => pts.map((p, i) => `${i ? 'L' : 'M'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  // 지형: 먼 산(국경 너머 위쪽), 강 띠, 마을 지붕 실루엣
  const ridge = (y0, amp, ph, col) => { const pts = []; for (let x = -10; x <= W + 20; x += 16) pts.push([x, y0 - Math.abs(Math.sin(x * 0.006 + ph)) * amp - Math.sin(x * 0.021 + ph * 2) * amp * 0.25]); return `<path d="${toD([[-10, y0 + 40], ...pts, [W + 20, y0 + 40]])} Z" fill="${col}"/>`; };
  s += ridge(Y(0.06), 34, 0.3, 'rgba(48,62,83,.35)') + ridge(Y(0.1), 22, 1.7, 'rgba(37,48,66,.5)');
  // 도시 변두리: 낮은 건물 실루엣
  for (let i = 0; i < 26; i++) { const x = (i / 25) * W, w = 14 + ((i * 37) % 22), h = 8 + ((i * 53) % 26); s += `<rect x="${x.toFixed(0)}" y="${(Y(0.18) - h).toFixed(0)}" width="${w}" height="${h}" fill="rgba(29,37,49,.55)"/>`; }
  // 강 띠
  const ry0 = Y(rTop - 0.015), ry1 = Y(rBot + 0.015);
  const wavePts = (y, a) => { const pts = []; for (let x = -10; x <= W + 20; x += 20) pts.push([x, y + Math.sin(x * 0.012 + a) * 9 + Math.sin(x * 0.031) * 4]); return pts; };
  const top = wavePts(ry0, 0), bot = wavePts(ry1, 1.3);
  s += `<path d="${toD([...top, ...[...bot].reverse()])} Z" fill="url(#riverg)"/>`;
  s += `<path d="${toD(top)}" stroke="rgba(201,208,216,.25)" fill="none"/><path d="${toD(bot)}" stroke="rgba(201,208,216,.25)" fill="none"/>`;
  for (let k = 1; k < 4; k++) s += `<path d="${toD(wavePts(ry0 + (ry1 - ry0) * k / 4, k))}" stroke="rgba(201,208,216,.12)" stroke-dasharray="2 9" fill="none"/>`;
  // 마을: 지붕 실루엣
  for (let i = 0; i < 14; i++) { const x = W * (0.03 + i * 0.072) + ((i * 29) % 13), y = Y(Math.min(0.995, vTop + 0.03 + ((i * 7) % 5) * 0.012)), w = 18 + (i % 3) * 5; s += `<path d="M ${x} ${y} l ${w / 2} -9 l ${w / 2} 9 Z" fill="rgba(60,72,92,.45)"/><rect x="${x + 2}" y="${y}" width="${w - 4}" height="7" fill="rgba(40,50,66,.5)"/>`; }
  // 구간 이름
  const secY = { village: Y((vTop + 1) / 2), river: Y((rTop + rBot) / 2), city: Y(0.25) };
  for (const sc of SECTIONS) s += `<text class="sec" x="${wide ? padX * 0.35 : 12}" y="${secY[sc.id]}" ${wide ? '' : `transform="rotate(-90 12 ${secY[sc.id]})" text-anchor="middle"`}>${sc.name}</text>`;
  // 길
  const walked = new Set(); for (let i = 1; i < run.visited.length; i++) walked.add(run.visited[i - 1] + '>' + run.visited[i]);
  for (const [id, n] of Object.entries(ns)) for (const to of n.next) {
    const m = ns[to];
    const w = walked.has(id + '>' + to);
    const open = id === run.node && done.has(id) && av.includes(to);
    const st = w ? `stroke="${accent}" stroke-opacity=".85" stroke-width="2"` : open ? 'stroke="rgba(242,230,200,.75)" stroke-dasharray="3 5" stroke-width="1.4"' : 'stroke="rgba(141,150,163,.22)" stroke-dasharray="2 6"';
    const mx = (X(n.x) + X(m.x)) / 2, my = (Y(n.y) + Y(m.y)) / 2;
    s += `<path d="M ${X(n.x)} ${Y(n.y)} Q ${mx + (m.x - n.x) * 8} ${my} ${X(m.x)} ${Y(m.y)}" fill="none" ${st}/>`;
  }
  // 노드
  for (const [id, n] of Object.entries(ns)) {
    const cur = id === run.node;
    const can = av.includes(id);
    const was = run.visited.includes(id);
    const x = X(n.x), y = Y(n.y);
    const ring = can ? '#f2e6c8' : was || cur ? accent : 'rgba(141,150,163,.4)';
    const fill = cur ? '#d6dbe1' : was ? accent : 'rgba(21,27,37,.92)';
    // 모양: 사건 = 원, 퍼즐 = 마름모, 버스 = 네모, 끝 = 작은 점
    let shape;
    if (n.kind === 'river') shape = `<path class="ring" d="M ${x} ${y - 7.5} L ${x + 7.5} ${y} L ${x} ${y + 7.5} L ${x - 7.5} ${y} Z" fill="${fill}" stroke="${ring}" stroke-width="1.3"/>`;
    else if (n.kind === 'plan') shape = `<circle class="ring" cx="${x}" cy="${y}" r="7.5" fill="${fill}" stroke="${ring}" stroke-width="1.3"/><circle cx="${x}" cy="${y}" r="2.6" fill="${ring}"/>`;
    else if (n.kind === 'bus') shape = `<rect class="ring" x="${x - 7}" y="${y - 5}" width="14" height="10" rx="2" fill="${fill}" stroke="${ring}" stroke-width="1.3"/>`;
    else shape = `<circle class="ring" cx="${x}" cy="${y}" r="${n.kind === 'end' ? 4 : 6.5}" fill="${fill}" stroke="${ring}" stroke-width="1.3"/>`;
    const right = n.x <= 0.5;
    const lx = right ? x + 14 : x - 14, anchor = right ? 'start' : 'end';
    const trace = run.trace[id];
    const showLabel = can || cur || was || n.kind !== 'river' || wide;
    s += `<g class="node${can ? ' can' : ''}${was && !cur ? ' was' : ''}" data-node="${id}" ${can ? `tabindex="0" role="button" aria-label="${esc(n.label)}"` : ''}>
      ${can ? `<circle cx="${x}" cy="${y}" r="15" fill="rgba(242,230,200,.08)"><animate attributeName="r" values="11;17;11" dur="2.6s" repeatCount="indefinite"/></circle>` : ''}
      <circle cx="${x}" cy="${y}" r="22" fill="transparent"/>
      ${cur ? `<circle cx="${x}" cy="${y}" r="26" fill="url(#glow)"/>` : ''}
      ${shape}
      ${showLabel ? `<text x="${lx}" y="${y + 4.5}" text-anchor="${anchor}">${esc(n.label)}</text>` : ''}
      ${trace && was && (wide || run.visited.slice(-3).includes(id)) ? `<text class="trace" x="${right ? x - 14 : x + 14}" y="${y + 4}" text-anchor="${right ? 'end' : 'start'}">${esc(trace)}</text>` : ''}
    </g>`;
  }
  // 내 말(현재 위치)
  const c = ns[run.node];
  s += `<g aria-hidden="true"><circle cx="${X(c.x)}" cy="${Y(c.y)}" r="11" fill="none" stroke="${accent}" stroke-width="1.6"/></g>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = s;
  foot.textContent = !done.has(run.node) ? `${c.label}.` : av.length > 1 ? '어느 쪽으로 갈까.' : `다음은 ${ns[av[0]].label}.`;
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
  const n = run.map.nodes[id];
  if (n.kind === 'event') eventScreen(n.event);
  else if (n.kind === 'river') puzzle(n.board);
  else if (n.kind === 'plan') planScreen(n.plan);
  else if (n.kind === 'bus') { if (run.plan.city && run.plan.city.route !== 'bus') { run.trace[run.node] = '타지 않았다'; complete(); } else bus(); }
  else if (n.kind === 'end') { run.over = { kind: 'end' }; final(); }
}

function complete() { done.add(run.node); if (run.over) final(); else map(); }

// ---------- 사건 ----------
function eventScreen(id) {
  const ev = EVENTS[id];
  const choices = val(ev.choices, run);
  go('event', () => {
    const note = ev.note ? ev.note(run) : null;
    const clue = ev.clue ? ev.clue(run) : null;
    const lines = ev.text(run);
    const unique = !!ev.for;
    app.innerHTML = `
    <section class="screen event" tabindex="-1" data-event="${id}">
      <div class="pic"><div class="art" style="background-image:url(${art(val(ev.art, run))})"></div></div>
      <div class="body">
        <div class="reveal" data-main>
          <p class="place" style="animation-delay:.05s">${esc(val(ev.place, run))}${unique ? ` · <span class="own">${esc(run.name)}의 이야기</span>` : ''}</p>
          <h2 style="animation-delay:.12s">${esc(ev.title)}</h2>
          ${lines.map((t, i) => `<p class="t" style="animation-delay:${0.25 + i * 0.25}s">${esc(t)}</p>`).join('')}
          ${clue ? `<p class="clue${note ? ' marked' : ''}" style="animation-delay:${0.3 + lines.length * 0.25}s">${esc(clue)}</p>` : ''}
          ${note ? `<p class="note" style="animation-delay:${0.5 + lines.length * 0.25}s"><b>${esc(note.name)}</b>의 말 — ${esc(note.text)}</p>` : ''}
          <div class="choices" style="animation-delay:${0.6 + lines.length * 0.25}s">
            ${choices.map((c, i) => {
              const ok = !c.req || c.req(run);
              return `<button class="btn" data-choice="${i}" type="button" ${ok ? '' : 'disabled'}>${esc(c.label)}${c.sub ? ` <span class="sub">${esc(c.sub)}</span>` : ''}</button>`;
            }).join('')}
          </div>
        </div>
        <div class="result reveal" data-result hidden></div>
        <div style="margin-top:18px">${resHTML()}</div>
      </div>
    </section>`;
    app.querySelectorAll('[data-choice]').forEach(b => b.onclick = () => choose(choices, +b.dataset.choice));
  });
}

function choose(choices, i) {
  const c = choices[i];
  if (!c || (c.req && !c.req(run))) return false;
  sfx.ui();
  const r = c.effect(run) || {};
  const shown = applyDelta(run, r.delta);
  checkFail(run);
  run.log.push({ node: run.node, choice: c.label });
  run.trace[run.node] = c.label.replace(/^"|"$/g, '').slice(0, 14);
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

// ---------- 건너기 계획 ----------
const SFX_PLAN = { rain: () => { setRain(true); setTimeout(() => setRain(false), 2600); }, bell: () => { sfx.look(); setTimeout(() => sfx.look(), 700); }, caught: () => sfx.caught(), footsteps: () => sfx.footsteps(5, 0.5), engine: () => { engineLevel(0.06); setTimeout(() => engineLevel(0), 2400); } };
function planScreen(id) {
  const P = PLANS[id];
  const c = planClues(run, id);
  const picks = { ...P.defaults(run) };
  go('event', () => {
    const lines = P.lines(run, c);
    app.innerHTML = `
    <section class="screen event plan" tabindex="-1" data-plan="${id}">
      <div class="pic"><div class="art" data-art style="background-image:url(${art(P.art(run))})"></div></div>
      <div class="body">
        <div class="reveal" data-main>
          <p class="place" style="animation-delay:.05s">${esc(P.place)} · 계획</p>
          <h2 style="animation-delay:.12s">${esc(P.title)}</h2>
          ${lines.map((t, i) => `<p class="${i ? 'clue' : 't'}" style="animation-delay:${0.25 + i * 0.22}s">${esc(t)}</p>`).join('')}
          <div class="prows" data-rows style="animation-delay:${0.4 + lines.length * 0.22}s"></div>
          <p class="psum" data-sum></p>
          <div class="choices" style="animation-delay:${0.6 + lines.length * 0.22}s"><button class="btn" data-go type="button">이대로 간다</button></div>
        </div>
        <div class="result reveal" data-result hidden></div>
        <div style="margin-top:18px" data-resbar>${resHTML()}</div>
      </div>
    </section>`;
    const rowsEl = app.querySelector('[data-rows]');
    const sumEl = app.querySelector('[data-sum]');
    const draw = () => {
      const rows = visibleRows(run, id, picks);
      for (const r of rows) if (!r.opts.find(o => o.id === picks[r.id] && o.ok)) picks[r.id] = (r.opts.find(o => o.ok) || r.opts[0]).id;
      rowsEl.innerHTML = rows.map(r => `<div class="prow" data-row="${r.id}"><span class="lab">${esc(r.label)}</span><div class="opts" role="radiogroup" aria-label="${esc(r.label)}">${r.opts.map(o => `<button type="button" class="opt" role="radio" data-opt="${o.id}" aria-checked="${picks[r.id] === o.id}" ${o.ok ? '' : 'disabled'}><b>${esc(o.label)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</button>`).join('')}</div></div>`).join('');
      sumEl.textContent = rows.map(r => r.opts.find(o => o.id === picks[r.id])?.label).filter(Boolean).join(' · ');
      rowsEl.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => { picks[b.closest('[data-row]').dataset.row] = b.dataset.opt; sfx.ui(); draw(); });
    };
    draw();
    app.querySelector('[data-go]').onclick = () => resolvePlan(id, picks);
    hooks.plan = { picks, pick: (row, opt) => { picks[row] = opt; draw(); }, go: () => resolvePlan(id, picks) };
    return () => { hooks.plan = null; };
  });
}

function resolvePlan(id, picks) {
  const main = app.querySelector('[data-main]'); if (!main || main.dataset.done) return;
  main.dataset.done = '1';
  const res = applyPlan(run, id, picks, run.rng);
  const shown = applyDelta(run, res.delta);
  checkFail(run);
  const P = PLANS[id];
  const sumTxt = visibleRows(run, id, picks).map(r => r.opts.find(o => o.id === picks[r.id])?.label).filter(Boolean).join(' · ');
  run.log.push({ node: run.node, choice: sumTxt });
  run.trace[run.node] = sumTxt.slice(0, 16);
  main.querySelector('.choices').remove();
  main.querySelector('[data-rows]').classList.add('locked');
  main.querySelectorAll('[data-opt]').forEach(b => b.disabled = true);
  if (res.art) { const a = app.querySelector('[data-art]'); a.style.backgroundImage = `url(${art(res.art)})`; }
  const r = app.querySelector('[data-result]');
  r.hidden = false;
  const tl = res.text.slice(0, 4);
  r.innerHTML = `${tl.map((t, j) => `<p style="animation-delay:${0.3 + j * 0.9}s">${esc(t)}</p>`).join('')}
    ${res.tags?.length ? `<div class="ptags" style="animation-delay:${0.4 + tl.length * 0.9}s">${res.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
    <div style="animation-delay:${0.5 + tl.length * 0.9}s">${deltaHTML(shown)}</div>
    <div class="choices" style="animation-delay:${0.7 + tl.length * 0.9}s"><button class="btn" data-cont type="button">${run.over ? '…' : id === 'river' ? '얼음으로 내려간다' : '간다'}</button></div>`;
  const rs = app.querySelector('[data-resbar] .res'); if (rs) rs.outerHTML = resHTML();
  sfx.paper();
  (res.sfx || []).forEach((k, i) => setTimeout(() => SFX_PLAN[k]?.(), window.__fast ? 0 : 500 + i * 900));
  r.querySelector('[data-cont]').onclick = () => complete();
  r.scrollIntoView?.({ block: 'nearest' });
}

// ---------- 강 ----------
function puzzle(boardId) {
  const ch = character(run);
  const node = run.map.nodes[run.node];
  go('puzzle', () => {
    const pl = run.plan.river || {};
    const m = mountPuzzle(app, {
      boardId,
      rain: !!(pl.rain ?? run.flags.rain) && node.section === 'river',
      plan: pl,
      weights: weightsFor(run),
      mech: ch.mech || {},
      char: ch.id,
      chars: ch.fig,
      names: { p: run.name, c: run.comp },
      clues: run.clues,
      girlFirst: !!run.flags.girlFirst,
      story: getMode() === 'story',
      attempts: run.attempts[boardId] || 0,
      onHint: () => { run.hints = (run.hints || 0) + 1; },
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
    if (run.map.nodes[run.node]?.last) return riverDone();
    return complete();
  }
  const card = document.createElement('div');
  card.className = 'pz-card';
  const many = (run.attempts[boardId] || 0) >= 2;
  card.innerHTML = `<div class="in reveal">
    <h3>${esc(out.title)}</h3>
    ${out.text.map((t, i) => `<p style="animation-delay:${0.2 + i * 0.4}s">${esc(t)}</p>`).join('')}
    <div style="animation-delay:${0.4 + out.text.length * 0.4}s">${deltaHTML(out.shown)}</div>
    ${!run.over && many ? `<p class="small" style="animation-delay:${0.5 + out.text.length * 0.4}s">다시 건널 때 [힌트]를 눌러 봐. 힌트에는 벌칙이 없다.</p>` : ''}
    <div class="menu" style="animation-delay:${0.6 + out.text.length * 0.4}s">
      <button class="btn" data-retry type="button">${run.over ? '…' : '다시 건넌다'}</button>
    </div></div>`;
  sec.appendChild(card);
  card.querySelector('[data-retry]').onclick = () => run.over ? final() : puzzle(boardId);
}

function riverDone() {
  done.add(run.node);
  const ch = character(run);
  go('event', () => {
    const lines = riverDoneLines(run);
    app.innerHTML = `
    <section class="screen final with-art" tabindex="-1">
      <div class="art" style="background-image:url(${art(ch.scenes[1] || 'city_edge')})"></div>
      <div class="reveal">
        <p class="big" style="animation-delay:.2s">강은 생각보다 짧았다.</p>
        ${lines.map((l, i) => `<p class="t" style="animation-delay:${0.9 + i * 0.6}s">${esc(l)}</p>`).join('')}
        <div class="menu" style="animation-delay:${0.9 + lines.length * 0.6}s"><button class="btn" data-go type="button">걷는다</button></div>
      </div>
    </section>`;
    app.querySelector('[data-go]').onclick = () => map();
  });
}

// ---------- 버스 검문 ----------
function bus() {
  go('bus', () => {
    const note = run.plan.city?.bus?.note || run.clues.bus || (run.flags.busTip ? { name: '우물가 여자', text: '눈 뜨고 있는 사람한테 말을 건다.' } : null);
    const HOLD = BUS_HOLD_MS * (run.plan.city?.bus?.holdMul || 1);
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
    const lines = [...BUS.lines, busLastLine(run)];
    lines.forEach((l, i) => later(400 + i * 1500, () => {
      const p = document.createElement('p'); p.textContent = l; p.className = 'reveal-line';
      p.style.cssText = 'opacity:0;transition:opacity .9s ease'; linesEl.appendChild(p); requestAnimationFrame(() => p.style.opacity = 1);
      if (i === 1) sfx.footsteps(3, 0.6);
    }));
    later(400 + lines.length * 1500 - 600, () => { tempt.hidden = false; sec.classList.add('closed'); sfx.footsteps(6, 0.7, 0.3); engineLevel(0.03); });
    const holdStart = 400 + lines.length * 1500;
    later(holdStart + HOLD * 0.55, () => sfx.footsteps(4, 0.65));
    later(holdStart + HOLD, () => resolve(false));
    function resolve(moved) {
      if (finished) return; finished = true;
      timers.forEach(clearTimeout);
      tempt.remove();
      sec.classList.remove('closed');
      const r = busResult(run, moved);
      if (moved) sfx.caught(); else { engineLevel(0.08); }
      run.trace[run.node] = moved ? '움직였다' : '눈을 감았다';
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
      const lines = [...ch.endLine];
      if (run.char === 'crutch' && run.flags.alone) lines[1] = '다음 정류장에, 먼저 간 형이 서 있었다. 둘 다 아무 말도 하지 않았다.';
      if (run.char === 'mother' && run.flags.scarfGirl) lines.push('주황 목도리는 여전히 딸의 발에 감겨 있었다.');
      app.innerHTML = `
      <section class="screen final with-art" tabindex="-1">
        <div class="art" style="background-image:url(${art(ch.scenes[0] || 'desert_fence')})"></div>
        <div class="reveal">
          <p class="who" style="animation-delay:.1s">${esc(entry.who)} · ${run.day}일째</p>
          <p class="big" style="animation-delay:.4s">${esc(lines[0])}<br>${esc(lines[1])}</p>
          ${lines[2] ? `<p class="t" style="animation-delay:1.1s">${esc(lines[2])}</p>` : ''}
          <p class="t" style="animation-delay:1.4s">긴 길은 다음에.</p>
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
    app.querySelector('[data-go=next]').onclick = () => pick();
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
  get plan() { return hooks.plan; },
  done,
  start: (seed, ch) => startRun(seed, ch),
  title, map, wall, intro, pick,
  node: id => openNode(id),
  jump: board => { const id = Object.keys(run.map.nodes).find(k => run.map.nodes[k].board === board); run.node = id; done.clear(); openNode(id); },
  available: () => available(),
  choose: i => { const ev = EVENTS[run.map.nodes[run.node].event]; return choose(val(ev.choices, run), i); },
  cont: () => { const b = app.querySelector('[data-cont],[data-go],[data-retry]'); if (b) b.click(); return !!b; },
  clearMemory: () => { clearMemory(); clearSeenRules(); },
  mute: () => { setMuted(true); muteBtn.classList.add('off'); },
  setMode: v => setMode(v),
  memory: () => loadMemory(),
};

title();
