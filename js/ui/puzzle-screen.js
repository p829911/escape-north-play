// 퍼즐 화면: 보드 렌더 + 입력 + 되돌리기 + 규칙 카드 + 단계별 힌트 + 이야기 모드
import { prepareBoard, initState, step, canAct, solve, tileAt } from '../core/puzzle.js';
import { BOARDS, RULES } from '../core/boards.js';
import { BoardView } from './board-view.js';
import { sfx, setRain, setHum } from './audio.js';
import { josa } from '../core/josa.js';

const I = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const ICON = {
  wait: I('<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>'),
  undo: I('<path d="M9 7 5 11l4 4"/><path d="M5 11h9a5 5 0 0 1 0 10h-3"/>'),
  reset: I('<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4h4"/>'),
  hold: I('<path d="M7 14c2.5 2 7.5 2 10 0"/><circle cx="7" cy="8" r="2"/><circle cx="17" cy="9" r="1.6"/>'),
  swap: I('<path d="M7 4 4 7l3 3M4 7h13M17 14l3 3-3 3M20 17H7"/>'),
  hint: I('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>'),
};
// 규칙 카드 아이콘(그림 한 장으로 규칙을 말한다)
export const RULE_ICON = {
  move: I('<circle cx="12" cy="17" r="2.2" fill="currentColor"/><path d="M12 14V5M8.5 8.5 12 5l3.5 3.5"/>'),
  light: I('<path d="M4 6h3v3H4z"/><path d="M7 7.5 20 4v11L7 9" opacity=".8"/><path d="M8 20h12" stroke-dasharray="2 2"/>'),
  sweep: I('<circle cx="5" cy="18" r="1.6" fill="currentColor"/><path d="M5 18 17 9M5 18l14-1" opacity=".5"/><path d="M11 6a12 12 0 0 1 9 9"/><path d="m18.6 12.6 1.4 2.6 2.2-1.9"/>'),
  reed: I('<path d="M7 21c0-6 1-11 3-16M12 21c0-7 0-12 .5-17M17 21c0-5-1-10-3-15"/><path d="M4 21h16"/>'),
  ice: I('<path d="M3 12h18M7 12l2-3 2 4 2-5 2 4"/><path d="M5 16h14" opacity=".5"/>'),
  guard: I('<circle cx="8" cy="6" r="2"/><path d="M6 21v-8l2-4 2 4v8"/><path d="M11 10h9M11 13h7" stroke-dasharray="2 2"/>'),
  wall: I('<path d="M3 15h18v5H3zM3 15l2-3h14l2 3"/><path d="M17 6c1.5 1 1.5 3 0 4M19.5 4c2.5 2 2.5 6 0 8" opacity=".7"/>'),
  cairn: I('<ellipse cx="12" cy="19" rx="5" ry="2"/><ellipse cx="12" cy="15" rx="4" ry="1.8"/><ellipse cx="12" cy="11.4" rx="3" ry="1.6"/><ellipse cx="12" cy="8.2" rx="2" ry="1.3"/><path d="M18 5l3-2M18 7h3" opacity=".6"/>'),
  rain: I('<path d="M7 4 5 9M12 3l-2 6M17 4l-2 5M9 12l-2 5M14 12l-2 5M19 11l-2 5"/>'),
  gap: I('<path d="M3 17h18M3 7h18M5 7v10M19 7v10"/><path d="M9 17a3 3 0 0 1 6 0" fill="currentColor" opacity=".6"/>'),
  hand: ICON.hold.replace('<svg', '<svg'),
  crutch: I('<circle cx="10" cy="4.5" r="2"/><path d="M10 7v7l-2 7M10 14l1 4"/><path d="M15 9l1.5 12M14 9h3"/>'),
  carry: I('<circle cx="10" cy="5" r="2"/><path d="M10 8v7l-2 6M10 15l2 6"/><circle cx="14.5" cy="7.5" r="1.6"/><path d="M13 10.5c2 0 3 1.5 3 3.5"/>'),
};

const SEEN_KEY = 'kg_rules_seen';
const seenRules = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')); } catch { return new Set(); } };
const markSeen = id => { const s = seenRules(); s.add(id); try { localStorage.setItem(SEEN_KEY, JSON.stringify([...s])); } catch {} };
export function clearSeenRules() { try { localStorage.removeItem(SEEN_KEY); } catch {} }

const CHAR_RULE = { boy: 'squeeze', mother: 'hand', crutch: 'slow', elder: 'carried' };

export function mountPuzzle(root, { boardId, rain, weights, mech = {}, char = 'boy', chars, names, clues = {}, girlFirst = false, story = false, attempts = 0, onEnd, onLearn, onHint, hooks }) {
  const def = BOARDS.find(b => b.id === boardId);
  const b = prepareBoard(def, { rain, weights, mech, char });
  b.def = def;
  let s = initState(b);
  if (b.cairns.length && clues.cairn) for (const c of b.cairns) s.known[c.id] = true;
  const history = [];
  const two = weights[1] != null;
  let fails = attempts;

  // 이 보드에 있는 규칙(칩) — 새 규칙이 맨 앞
  const rules = [def.rule];
  if (b.lights.length && def.rule !== 'fixedLight' && def.rule !== 'rotLight') rules.push(b.lights.some(l => l.seq.length > 1) ? 'rotLight' : 'fixedLight');
  if (def.grid.some(r => r.includes('h')) && def.rule !== 'hide') rules.push('hide');
  if (def.grid.some(r => r.includes('i')) && def.rule !== 'thin') rules.push('thin');
  if (b.guards.length && def.rule !== 'guard') rules.push('guard');
  if (def.grid.some(r => r.includes('w')) && def.rule !== 'wall') rules.push('wall');
  if (def.grid.some(r => r.includes('g')) && mech.squeeze) rules.push('squeeze');
  if (rain) rules.push('rain');
  const charRule = CHAR_RULE[char];
  if (charRule && !rules.includes(charRule)) rules.push(charRule);
  const uniq = [...new Set(rules)].filter(r => RULES[r]);

  root.innerHTML = `
    <section class="screen puzzle" aria-label="${def.name}">
      <canvas aria-label="강 퍼즐 보드"></canvas>
      <header class="pz-top">
        <div>
          <div class="ttl serif">${def.name}</div>
          <div class="sub" data-who></div>
          <div class="chips" data-chips>${uniq.map(r => `<button class="chip" type="button" data-rule="${r}" aria-label="규칙: ${RULES[r].title}" title="${RULES[r].title}">${RULE_ICON[RULES[r].icon] || ''}<span>${RULES[r].title}</span></button>`).join('')}</div>
        </div>
        <div class="clock" data-clock></div>
      </header>
      <div class="pz-foot">
      <p class="pz-hint" data-hint></p>
      <nav class="pz-bar" aria-label="행동">
        <button class="tool" data-act="wait" type="button">${ICON.wait}<span>기다리기</span></button>
        ${two ? `
        <button class="tool" data-act="hold" type="button">${ICON.hold}<span data-holdlabel>손 놓기</span></button>
        <button class="tool" data-act="swap" type="button">${ICON.swap}<span>바꾸기</span></button>` : ''}
        <button class="tool" data-act="undo" type="button">${ICON.undo}<span>되돌리기</span></button>
        <button class="tool" data-act="reset" type="button">${ICON.reset}<span>처음부터</span></button>
        <button class="tool hint-btn" data-act="hint" type="button">${ICON.hint}<span data-hintlabel>힌트</span></button>
      </nav>
      </div>
    </section>`;
  const sec = root.querySelector('.puzzle');
  const cv = sec.querySelector('canvas');
  const view = new BoardView(cv, b, { chars });
  const hintEl = sec.querySelector('[data-hint]');
  const clockEl = sec.querySelector('[data-clock]');
  const whoEl = sec.querySelector('[data-who]');
  const hintBtn = sec.querySelector('[data-act=hint]');
  const layout = () => {
    const top = sec.querySelector('.pz-top').getBoundingClientRect().height;
    const bot = sec.querySelector('.pz-foot').getBoundingClientRect().height;
    view.insets = { top, bottom: bot };
    view.resize();
  };
  layout();
  view.setState(s, { animate: false });
  setRain(rain);
  setHum(b.lights.length ? 1 : 0);

  // ---- 기본 안내 줄 ----
  const baseLines = [...(def.hint || [])].slice(0, 1);
  const clueKey = { rotLight: 'light', thin: 'ice', cairn: 'cairn' }[def.rule];
  if (clueKey && clues[clueKey]) baseLines.unshift(`${clues[clueKey].name}의 말 — ${clues[clueKey].text}`);
  if (girlFirst && def.rule === 'thin') baseLines.unshift(`${names.c}를 먼저 보내기로 했다. [손 놓기] 뒤 [바꾸기]로 딸을 움직인다.`);
  const setLine = (t, tone = '') => { hintEl.textContent = t; hintEl.dataset.tone = tone; };
  setLine(baseLines[0] || '');

  // ---- 규칙 카드 ----
  let cardOpen = false;
  function ruleCard(id, then) {
    const r = RULES[id]; if (!r) { then && then(); return; }
    cardOpen = true;
    const c = document.createElement('div');
    c.className = 'rule-card';
    c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', r.title);
    c.innerHTML = `<div class="in"><div class="ic">${RULE_ICON[r.icon] || ''}</div><div class="tx"><p class="k">새 규칙</p><h3>${r.title}</h3><p>${r.text}</p></div><button class="btn" type="button" data-ok>알겠다</button></div>`;
    sec.appendChild(c);
    const ok = c.querySelector('[data-ok]');
    ok.focus({ preventScroll: true });
    const close = () => { markSeen(id); c.classList.add('out'); setTimeout(() => c.remove(), 250); cardOpen = false; then && then(); };
    ok.onclick = close;
    c.addEventListener('click', e => { if (e.target === c) close(); });
  }
  sec.querySelector('[data-chips]').addEventListener('click', e => { const ch = e.target.closest('[data-rule]'); if (ch && !cardOpen) ruleCard(ch.dataset.rule); });
  const seen = seenRules();
  const queue = uniq.filter(r => !seen.has(r));
  const nextCard = () => { const r = queue.shift(); if (r) ruleCard(r, nextCard); };
  if (!window.__noCards) setTimeout(nextCard, window.__fast ? 0 : 450);

  // ---- 힌트 ----
  let hintLevel = 0, plan = null;
  function computePlan() {
    let r = solve(b, { from: s, cairnsReal: true, allowLook: true });
    if (!r.ok) r = solve(b, { from: s });
    return r.ok ? r : null;
  }
  function buildPath(r) {
    // 사람별 점선. 기다림은 그 자리에 숫자.
    let st = s; const segs = { p: [{ x: s.p.x, y: s.p.y, wait: 0 }], c: s.c ? [{ x: s.c.x, y: s.c.y, wait: 0 }] : [] };
    let last = s.active;
    for (const a of r.path) {
      const n = step(b, st, a, { cairnsReal: true }) || step(b, st, a);
      if (!n) break;
      if (a.type === 'move') {
        const who = st.active; last = who;
        segs[who].push({ x: n[who].x, y: n[who].y, wait: 0 });
        if (n.c && st.mode === 'hold') { const f = who === 'p' ? 'c' : 'p'; segs[f].push({ x: n[f].x, y: n[f].y, wait: 0 }); }
      } else if (a.type === 'wait' || a.type === 'look') { const sg = segs[last]; sg[sg.length - 1].wait++; }
      else if (a.type === 'swap') last = n.active;
      st = n;
    }
    return [segs.p, segs.c].filter(x => x.length > 1 || x.some(p => p.wait));
  }
  const ACT_TEXT = { wait: '[기다리기]', hold: '[손잡기/놓기]', swap: '[바꾸기]', look: '살펴보기(사람처럼 보이는 것을 누른다)' };
  function refreshHint() {
    view.hintNext = null; view.hintPath = null;
    sec.querySelectorAll('.tool.glow').forEach(t => t.classList.remove('glow'));
    if (hintLevel < 2 || s.status !== 'play') return;
    plan = computePlan();
    if (!plan) { setLine('여기서는 길이 없다. [되돌리기]로 몇 수 물러나 봐.', 'hint'); return; }
    const a = plan.path[0];
    if (a.type === 'move') {
      const me = s.active === 'p' ? s.p : s.c;
      view.hintNext = { x: me.x + a.dx, y: me.y + a.dy };
      if (hintLevel === 2) setLine('다음 한 수: 주황 고리가 있는 칸.', 'hint');
    } else if (a.type === 'look') {
      const c = b.cairns.find(c => c.id === a.id); view.hintNext = { x: c.x, y: c.y };
      if (hintLevel === 2) setLine('다음 한 수: 주황 고리 쪽 실루엣을 눌러 살펴본다.', 'hint');
    } else {
      const btn = sec.querySelector(`[data-act=${a.type}]`); if (btn) btn.classList.add('glow');
      if (hintLevel === 2) setLine(`다음 한 수: ${ACT_TEXT[a.type] || a.type}.`, 'hint');
    }
    if (hintLevel >= 3) {
      view.hintPath = buildPath(plan);
      setLine(`주황 점선이 건너는 길이다(${plan.turns}차례). 동그라미 숫자는 그 자리에서 기다리는 차례 수.`, 'hint');
    }
  }
  const HINT_LABEL = ['힌트', '다음 한 수', '길 보기', '길 보기'];
  function nextHint() {
    if (s.status !== 'play') return;
    hintLevel = Math.min(3, hintLevel + 1);
    hintBtn.classList.remove('pulse');
    onHint && onHint(hintLevel);
    if (hintLevel === 1) setLine((def.hint || [''])[0] + (def.hint?.[1] ? ' ' + def.hint[1] : ''), 'hint');
    refreshHint();
    sec.querySelector('[data-hintlabel]').textContent = HINT_LABEL[hintLevel] || '힌트';
    sfx.ui();
  }
  if (fails >= 2) { hintBtn.classList.add('pulse'); setLine('막히면 [힌트]. 벌칙은 없다.', 'hint'); }

  const ui = () => {
    const left = b.turnLimit - s.t;
    clockEl.innerHTML = `새벽까지 <b>${left}</b>`;
    const w = s.active === 'p' ? (weights[0] + (s.mode === 'carry' ? weights[1] : 0)) : weights[1];
    const nm = s.active === 'p' ? names.p : names.c;
    whoEl.textContent = `${two ? `${nm}${josa(nm, '가', '이')} 움직인다${s.mode === 'hold' ? ' (손잡음)' : ''}` : nm} · 무게 ${w}${mech.slow ? ' · 한 칸 = 두 차례' : ''}${rain ? ' · 비' : ''}`;
    for (const btn of sec.querySelectorAll('[data-act]')) {
      const a = btn.dataset.act;
      let ok = s.status === 'play';
      if (a === 'undo') ok = history.length > 0 && s.status === 'play';
      else if (a === 'reset') ok = s.status === 'play' && history.length > 0;
      else if (a === 'hint') ok = s.status === 'play';
      else if (a !== 'wait') ok = ok && canAct(b, s, { type: a });
      btn.disabled = !ok;
      if (a === 'hold') btn.classList.toggle('on', s.mode === 'hold');
    }
    const hl = sec.querySelector('[data-holdlabel]'); if (hl) hl.textContent = s.mode === 'hold' ? '손 놓기' : '손잡기';
  };
  ui();

  let ended = false;
  function act(a) {
    if (ended || s.status !== 'play' || cardOpen) return false;
    if (a.type === 'hint') { nextHint(); return true; }
    if (a.type === 'undo') {
      if (!history.length) return false;
      s = history.pop(); view.setState(s, { animate: false }); ui(); refreshHint(); sfx.ui(); return true;
    }
    if (a.type === 'reset') {
      if (!history.length) return false;
      s = history[0]; history.length = 0; view.setState(s, { animate: false }); ui(); refreshHint(); sfx.paper(); return true;
    }
    const n = step(b, s, a);
    if (!n) return false;
    history.push(s);
    const prevT = s.t;
    s = n;
    view.setState(s);
    if (a.type === 'move') {
      const me = s.moved?.to || s.p;
      const t = tileAt(b, me.x, me.y);
      sfx.step(t === 'I' ? 'ice' : t === 'i' ? 'thin' : 'snow');
      if (t === 'w') sfx.wall();
    } else if (a.type === 'wait') sfx.wait();
    else if (a.type === 'look') {
      sfx.look();
      const isCairn = b.cairns.some(c => c.id === a.id);
      setLine(isCairn ? '숨을 쉬지 않는다. 돌을 쌓은 탑이다.' : '입김이 오른다. 사람이다.');
      if (isCairn) onLearn && onLearn('cairn');
    }
    if (s.t !== prevT && b.lights.length) setTimeout(() => sfx.turn(), 120);
    if (hintLevel === 0 && a.type !== 'look' && history.length === 4 && def.hint?.[1]) setLine(def.hint[1]);
    ui();
    refreshHint();
    if (s.status !== 'play') finish();
    return true;
  }

  function finish() {
    ended = true;
    const st = s.status;
    view.hintNext = null; view.hintPath = null;
    if (st === 'win') { sfx.win(); setTimeout(() => onEnd(st, s), window.__fast ? 50 : 900); return; }
    if (st === 'fell') sfx.crack(); else sfx.caught();
    fails++;
    if (st === 'caught' && s.cause === 'light') onLearn && onLearn('light');
    if (st === 'fell') onLearn && onLearn('ice');
    if (story) { setTimeout(storyCard, window.__fast ? 50 : 1300); return; }
    setHum(0);
    setLine('');
    setTimeout(() => onEnd(st, s), window.__fast ? 50 : (st === 'fell' ? 1500 : 1900));
  }

  // 이야기 모드: 들켜도 한 수 물린다(벌칙 없음)
  function storyCard() {
    const st = s.status;
    const why = st === 'fell' ? '얼음이 갈라졌다.' : s.cause === 'noise' ? '담 소리를 들었다.' : s.cause === 'light' ? '빛에 들어섰다.' : '경비의 눈에 들어섰다.';
    const c = document.createElement('div');
    c.className = 'pz-card soft';
    c.innerHTML = `<div class="in reveal"><h3>${st === 'fell' ? '얼음이 갈라졌다' : '들켰다'}</h3><p>${why} 이야기 모드라 한 수 물릴 수 있다.</p>
      <div class="menu"><button class="btn" data-back type="button">한 수 되돌린다</button><button class="btn quiet" data-hint2 type="button">힌트를 보고 되돌린다</button><button class="btn quiet" data-restart type="button">처음부터</button></div></div>`;
    sec.appendChild(c);
    const back = (lvl) => { c.remove(); s = history.pop() || s; ended = false; view.setState(s, { animate: false }); setHum(b.lights.length ? 1 : 0); if (lvl) { hintLevel = Math.max(hintLevel, lvl) - 1; nextHint(); } ui(); refreshHint(); };
    c.querySelector('[data-back]').onclick = () => back(0);
    c.querySelector('[data-hint2]').onclick = () => back(2);
    c.querySelector('[data-restart]').onclick = () => { c.remove(); s = history[0] || s; history.length = 0; ended = false; view.setState(s, { animate: false }); setHum(b.lights.length ? 1 : 0); ui(); refreshHint(); };
    c.querySelector('[data-back]').focus({ preventScroll: true });
    if (fails >= 2) hintBtn.classList.add('pulse');
  }

  // 입력
  const pt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const h = view.hit(...pt(e)); view.hover = h && !h.fig ? h : null; cv.style.cursor = h && (h.fig || view.targets().some(t => t.x === h.x && t.y === h.y)) ? 'pointer' : 'default'; });
  cv.addEventListener('pointerleave', () => { view.hover = null; });
  cv.addEventListener('pointerup', e => {
    if (cardOpen) return;
    const h = view.hit(...pt(e));
    if (!h) return;
    if (h.fig && canAct(b, s, { type: 'look', id: h.fig })) { act({ type: 'look', id: h.fig }); return; }
    if (h.fig) { setLine('너무 멀다. 세 칸 안에서만 살필 수 있다.'); return; }
    const me = s.active === 'p' ? s.p : s.c;
    const other = s.active === 'p' ? s.c : s.p;
    if (other && s.mode !== 'carry' && other.x === h.x && other.y === h.y) { act({ type: 'swap' }); return; }
    const dx = h.x - me.x, dy = h.y - me.y;
    if (Math.abs(dx) + Math.abs(dy) === 1) { act({ type: 'move', dx, dy }); return; }
    // 인접하지 않은 칸을 누르면: 그 칸이 언제 위험한지 보여 준다(터치용 살펴보기)
    view.inspect = { x: h.x, y: h.y, until: performance.now() + 2600 };
  });
  const onKey = e => {
    if (cardOpen) return;
    const k = e.key.toLowerCase();
    const map = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
    if (map[k]) { e.preventDefault(); act({ type: 'move', dx: map[k][0], dy: map[k][1] }); }
    else if (k === ' ' || k === '.') { e.preventDefault(); act({ type: 'wait' }); }
    else if (k === 'z' || k === 'backspace') act({ type: 'undo' });
    else if (k === 'r') act({ type: 'reset' });
    else if (k === 'tab' && s.c) { e.preventDefault(); act({ type: 'swap' }); }
    else if (k === 'h' && s.c) act({ type: 'hold' });
    else if (k === '?' || k === '/') act({ type: 'hint' });
  };
  window.addEventListener('keydown', onKey);
  sec.querySelector('.pz-bar').addEventListener('click', e => {
    const btn = e.target.closest('[data-act]'); if (!btn || btn.disabled) return;
    act({ type: btn.dataset.act });
  });
  const onResize = () => layout();
  window.addEventListener('resize', onResize);

  let raf = 0;
  const loop = now => { if (!window.__frozen) view.frame(now); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);

  const api = {
    board: b,
    get state() { return s; },
    get hintLevel() { return hintLevel; },
    get cardOpen() { return cardOpen; },
    closeCards() { sec.querySelectorAll('.rule-card [data-ok]').forEach(b => b.click()); queue.length = 0; },
    act,
    solve: (opts) => solve(b, opts),
    async autoSolve(delay = 120) {
      const r = solve(b, { from: s }); if (!r.ok) return false;
      for (const a of r.path) { act(a); await new Promise(res => setTimeout(res, delay)); }
      return true;
    },
    view,
  };
  if (hooks) hooks.puzzle = api;
  return {
    api,
    destroy() { cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey); window.removeEventListener('resize', onResize); setRain(false); setHum(0); if (hooks) hooks.puzzle = null; },
  };
}
