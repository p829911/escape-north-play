// 퍼즐 화면: 보드 렌더 + 입력 + 되돌리기 + 결과
import { prepareBoard, initState, step, canAct, solve, tileAt } from '../core/puzzle.js';
import { BOARDS } from '../core/boards.js';
import { BoardView } from './board-view.js';
import { sfx, setRain, setHum } from './audio.js';

const ICON = {
  wait: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/></svg>',
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7 5 11l4 4"/><path d="M5 11h9a5 5 0 0 1 0 10h-3"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4h4"/></svg>',
  hold: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M7 14c2.5 2 7.5 2 10 0"/><circle cx="7" cy="8" r="2"/><circle cx="17" cy="9" r="1.6"/></svg>',
  carry: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="10" cy="5" r="2"/><path d="M10 8v7l-2 6M10 15l2 6"/><circle cx="14.5" cy="8.5" r="1.5"/><path d="M13 11l-3 1"/></svg>',
  swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4 4 7l3 3M4 7h13M17 14l3 3-3 3M20 17H7"/></svg>',
};

const HINTS = {
  r1: ['빛이 닿는 칸에 서 있으면 들킨다.', '점선은 다음 차례의 빛. 갈대와 얼음 둔덕 안은 보이지 않는다.'],
  r2: ['가운데 얼음은 얇다. 무게 1까지만 견딘다.', '건너편에 모두 닿으면 끝난다.'],
  r3: ['담은 넘을 때 소리가 난다. 가까운 경비는 듣는다.', '사람처럼 보이는 것을 누르면 살펴본다. 한 차례가 지난다.'],
};

export function mountPuzzle(root, { boardId, rain, weights, chars, names, clues = {}, onEnd, onLearn, hooks }) {
  const def = BOARDS.find(b => b.id === boardId);
  const b = prepareBoard(def, { rain, weights });
  let s = initState(b);
  if (boardId === 'r3' && clues.cairn) for (const c of b.cairns) s.known[c.id] = true;
  const history = [];

  root.innerHTML = `
    <section class="screen puzzle" aria-label="${def.name}">
      <canvas aria-label="강 퍼즐 보드"></canvas>
      <header class="pz-top">
        <div>
          <div class="ttl serif">${def.name}</div>
          <div class="sub" data-who></div>
        </div>
        <div class="clock" data-clock></div>
      </header>
      <div class="pz-foot">
      <p class="pz-hint" data-hint></p>
      <nav class="pz-bar" aria-label="행동">
        <button class="tool" data-act="wait" type="button">${ICON.wait}<span>기다리기</span></button>
        ${weights[1] != null ? `
        <button class="tool" data-act="hold" type="button">${ICON.hold}<span data-holdlabel>손 놓기</span></button>
        <button class="tool" data-act="swap" type="button">${ICON.swap}<span>바꾸기</span></button>
        <button class="tool" data-act="carry" type="button">${ICON.carry}<span data-carrylabel>업기</span></button>` : ''}
        <button class="tool" data-act="undo" type="button">${ICON.undo}<span>되돌리기</span></button>
        <button class="tool" data-act="reset" type="button">${ICON.reset}<span>처음부터</span></button>
      </nav>
      </div>
    </section>`;
  const sec = root.querySelector('.puzzle');
  const cv = sec.querySelector('canvas');
  const view = new BoardView(cv, b, { chars });
  const hintEl = sec.querySelector('[data-hint]');
  const clockEl = sec.querySelector('[data-clock]');
  const whoEl = sec.querySelector('[data-who]');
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

  // 힌트: 첫 보드는 차례로, 앞사람 말이 있으면 먼저
  const hintLines = [...(HINTS[boardId] || [])];
  if (rain) hintLines.unshift('비. 빛이 짧아지고, 경비는 한 칸만 본다.');
  const clueKey = { r1: 'light', r2: 'ice', r3: 'cairn' }[boardId];
  if (clues[clueKey]) hintLines.unshift(`${clues[clueKey].name}의 말 — ${clues[clueKey].text}`);
  let hintIdx = 0;
  const showHint = () => { hintEl.textContent = hintLines[hintIdx] || ''; };
  showHint();

  const ui = () => {
    const left = b.turnLimit - s.t;
    clockEl.innerHTML = `새벽까지 <b>${left}</b>`;
    const w = s.active === 'p' ? (weights[0] + (s.mode === 'carry' ? weights[1] : 0)) : weights[1];
    const nm = s.active === 'p' ? names.p : names.c;
    whoEl.textContent = `${nm} · 무게 ${w}${rain ? ' · 비' : ''}`;
    for (const btn of sec.querySelectorAll('[data-act]')) {
      const a = btn.dataset.act;
      let ok = s.status === 'play';
      if (a === 'undo') ok = history.length > 0 && s.status === 'play';
      else if (a === 'reset') ok = s.status === 'play' && history.length > 0;
      else if (a !== 'wait') ok = ok && canAct(b, s, { type: a });
      btn.disabled = !ok;
      if (a === 'hold') btn.classList.toggle('on', s.mode === 'hold');
      if (a === 'carry') btn.classList.toggle('on', s.mode === 'carry');
    }
    const hl = sec.querySelector('[data-holdlabel]'); if (hl) hl.textContent = s.mode === 'hold' ? '손 놓기' : '손잡기';
    const cl = sec.querySelector('[data-carrylabel]'); if (cl) cl.textContent = s.mode === 'carry' ? '내리기' : '업기';
  };
  ui();

  let ended = false;
  function act(a) {
    if (ended || s.status !== 'play') return false;
    if (a.type === 'undo') {
      if (!history.length) return false;
      s = history.pop(); view.setState(s, { animate: false }); ui(); sfx.ui(); return true;
    }
    if (a.type === 'reset') {
      if (!history.length) return false;
      s = history[0]; history.length = 0; view.setState(s, { animate: false }); ui(); sfx.paper(); return true;
    }
    const n = step(b, s, a);
    if (!n) return false;
    history.push(s);
    const prevT = s.t;
    s = n;
    view.setState(s);
    // 소리
    if (a.type === 'move') {
      const me = s.moved?.to || s.p;
      const t = tileAt(b, me.x, me.y);
      sfx.step(t === 'I' ? 'ice' : t === 'i' ? 'thin' : 'snow');
      if (t === 'w') sfx.wall();
    } else if (a.type === 'wait') sfx.wait();
    else if (a.type === 'look') {
      sfx.look();
      const isCairn = b.cairns.some(c => c.id === a.id);
      hintEl.textContent = isCairn ? '숨을 쉬지 않는다. 돌을 쌓은 탑이다.' : '입김이 오른다. 사람이다.';
      if (isCairn) onLearn && onLearn('cairn');
    }
    if (s.t !== prevT && b.lights.length) setTimeout(() => sfx.turn(), 120);
    if (a.type !== 'look' && hintIdx < hintLines.length - 1 && history.length >= 3 + hintIdx * 3) { hintIdx++; showHint(); }
    ui();
    if (s.status !== 'play') finish();
    return true;
  }

  function finish() {
    ended = true;
    const st = s.status;
    if (st === 'win') { sfx.win(); setTimeout(() => onEnd(st, s), 900); return; }
    if (st === 'fell') sfx.crack(); else sfx.caught();
    setHum(0);
    hintEl.textContent = st === 'fell' ? '' : '';
    setTimeout(() => onEnd(st, s), st === 'fell' ? 1500 : 1900);
  }

  // 입력
  const pt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointermove', e => { const h = view.hit(...pt(e)); view.hover = h && !h.fig ? h : null; cv.style.cursor = h && (h.fig || view.targets().some(t => t.x === h.x && t.y === h.y)) ? 'pointer' : 'default'; });
  cv.addEventListener('pointerleave', () => { view.hover = null; });
  cv.addEventListener('pointerup', e => {
    const h = view.hit(...pt(e));
    if (!h) return;
    if (h.fig && canAct(b, s, { type: 'look', id: h.fig })) { act({ type: 'look', id: h.fig }); return; }
    if (h.fig) { hintEl.textContent = '너무 멀다. 세 칸 안에서만 살필 수 있다.'; return; }
    const me = s.active === 'p' ? s.p : s.c;
    // 다른 사람을 누르면 바꾸기
    const other = s.active === 'p' ? s.c : s.p;
    if (other && s.mode !== 'carry' && other.x === h.x && other.y === h.y) { act({ type: 'swap' }); return; }
    const dx = h.x - me.x, dy = h.y - me.y;
    if (Math.abs(dx) + Math.abs(dy) === 1) act({ type: 'move', dx, dy });
  });
  const onKey = e => {
    const k = e.key.toLowerCase();
    const map = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
    if (map[k]) { e.preventDefault(); act({ type: 'move', dx: map[k][0], dy: map[k][1] }); }
    else if (k === ' ' || k === '.') { e.preventDefault(); act({ type: 'wait' }); }
    else if (k === 'z' || k === 'backspace') act({ type: 'undo' });
    else if (k === 'r') act({ type: 'reset' });
    else if (k === 'tab' && s.c) { e.preventDefault(); act({ type: 'swap' }); }
    else if (k === 'h') act({ type: 'hold' });
    else if (k === 'c') act({ type: 'carry' });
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
    act,
    solve: (opts) => solve(b, opts),
    // 테스트: 해법대로 자동 진행
    async autoSolve(delay = 120) {
      const r = solve(b); if (!r.ok) return false;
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
