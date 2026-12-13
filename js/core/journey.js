// 여정 상태·지도·결과 (DOM 없음). 사건 데이터는 events.js, 인물은 characters.js.
import { CHARACTERS, charById } from './characters.js';
import { EVENTS, ARC, COMMON_CITY, learnKey } from './events.js';
import { josa } from './josa.js';

export { EVENTS };

export function makeRng(seed) {
  let s = (Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;
  const f = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  for (let i = 0; i < 6; i++) f();
  f.int = n => Math.floor(f() * n);
  f.pick = a => a[Math.floor(f() * a.length)];
  f.shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  return f;
}

export const MAX = { money: 6, warmth: 6, stamina: 5 };
export const RES_LABEL = { money: '돈', warmth: '온기', stamina: '체력' };

export const SECTIONS = [
  { id: 'village', name: '마을' },
  { id: 'river', name: '강' },
  { id: 'city', name: '국경 너머' },
];

const BOARD_LABEL = { r1: '초소', r2: '얼음 틈' };

// ---- 지도 만들기: 인물 아크 + 공통 사건을 층으로 쌓는다. 갈림은 두 노드 중 하나를 고른다. ----
// opts.puzzles=false 이면 퍼즐 칸 없이 이야기(사건·검문)만으로 지도를 만든다 — 퍼즐 구조가 바뀌어도 이야기 층은 그대로 쓴다.
// opts.boards 로 퍼즐 칸 목록을 바꿀 수 있다. v4: 퍼즐은 강 한 곳(두 판)에만. opts.plans=false 면 계획 칸 없이.
export const DEFAULT_BOARDS = { village: [], river: ['r1', 'r2'] };
export function buildMap(charId, rng, opts = {}) {
  const arc = ARC[charId];
  const withPz = opts.puzzles !== false;
  const BV = withPz ? (opts.boards?.village || DEFAULT_BOARDS.village) : [];
  const BR = withPz ? (opts.boards?.river || DEFAULT_BOARDS.river) : [];
  const L = [];
  const ev = (id, cost = 0) => ({ kind: 'event', event: id, label: EVENTS[id].title, cost });
  const pz = id => ({ kind: 'river', board: id, label: BOARD_LABEL[id] || id, cost: 0, last: id === BR[BR.length - 1] });
    // 마을
  L.push({ sec: 'village', nodes: [ev('v_money')] });
  for (const b of BV.slice(0, 1)) L.push({ sec: 'village', nodes: [pz(b)] });
  L.push({ sec: 'village', nodes: rng.shuffle([ev(arc.village), ev('v_neighbor')]) });
  L.push({ sec: 'village', nodes: [ev('v_night')] });
  for (const b of BV.slice(1)) L.push({ sec: 'village', nodes: [pz(b)] });
  // 강
  const withPlan = opts.plans !== false;
  if (withPlan) L.push({ sec: 'river', nodes: [{ kind: 'plan', plan: 'river', label: '건너기 계획', cost: 0 }] });
  else L.push({ sec: 'river', nodes: [ev(arc.bank, 1)] });
  for (const b of BR.slice(0, 1)) L.push({ sec: 'river', nodes: [pz(b)] });
  L.push({ sec: 'river', nodes: [ev(arc.riverMid)] });
  for (const b of BR.slice(1)) L.push({ sec: 'river', nodes: [pz(b)] });
  L.push({ sec: 'river', nodes: [ev(arc.riverAfter)], afterRiver: true });
  // 국경 너머: 문 → (갈림 두 층 + 고유 하나) 무작위 순서 → 버스
  L.push({ sec: 'city', nodes: [ev('c_door', 1)] });
  const uniq = rng.shuffle(arc.city).slice(0, 2);
  const commons = rng.shuffle(COMMON_CITY);
  const mid = rng.shuffle([
    { sec: 'city', nodes: rng.shuffle([ev('c_corn', 0), ev('c_truck', 0)]) },
    { sec: 'city', nodes: rng.shuffle([ev(uniq[0], 0), ev(commons[0], 0)]) },
    { sec: 'city', nodes: [ev(uniq[1] || commons[1], 0)] },
  ]);
  L.push(...mid);
  if (withPlan) L.push({ sec: 'city', nodes: [{ kind: 'plan', plan: 'city', label: '검문소 앞', cost: 0 }] });
  L.push({ sec: 'city', nodes: [{ kind: 'bus', label: '버스', cost: 1 }] });
  L.push({ sec: 'city', nodes: [{ kind: 'end', label: '긴 길', cost: 0 }] });

  // 좌표: 아래(마을)에서 위(국경 너머)로 굽이치는 길
  const nodes = {}; const n = L.length;
  const ids = L.map((layer, i) => layer.nodes.map((nd, j) => `n${i}_${j}`));
  L.forEach((layer, i) => {
    const y = 0.965 - i * (0.94 / (n - 1));
    const cx = 0.5 + 0.22 * Math.sin(i * 0.62 + 0.4);
    layer.nodes.forEach((nd, j) => {
      const off = layer.nodes.length > 1 ? (j === 0 ? -0.15 : 0.15) : 0;
      nodes[ids[i][j]] = { ...nd, id: ids[i][j], x: Math.max(0.08, Math.min(0.92, cx + off)), y, section: layer.sec, layer: i, afterRiver: !!layer.afterRiver, next: i + 1 < n ? ids[i + 1] : [] };
    });
  });
  return { nodes, start: ids[0][0], layers: n };
}

// ---- 새 판 ----
export function newRun(seed, memory = [], charId = null, mapOpts = {}) {
  const rng = makeRng(seed);
  const ch = charId ? charById(charId) : CHARACTERS[rng.int(CHARACTERS.length)];
  const usedNames = new Set(memory.map(m => m.name));
  const free = ch.names.filter(n => !usedNames.has(n));
  const name = rng.pick(free.length ? free : ch.names);
  const comp = ch.compNames ? rng.pick(ch.compNames) : null;
  const clues = collectClues(memory);
  const map = buildMap(ch.id, rng, mapOpts);
  const run = {
    seed, char: ch.id, name, comp,
    res: { ...ch.start },
    flags: {},
    learned: [],
    clues,
    truth: { egg: rng() < 0.5 ? 'kind' : 'danger', truck: rng() < 0.5 ? 'kind' : 'danger' },
    map,
    node: map.start,
    visited: [map.start],
    trace: {},              // 노드 → 고른 선택(지도 흔적)
    day: 1,
    log: [],
    over: null,
    attempts: {},
    hints: 0,
    plan: {},               // 계획 레이어 결과: plan.river = 퍼즐 조건, plan.city = 이동 방법
  };
  const er = makeRng(seed * 31 + 7);
  Object.defineProperty(run, 'rng', { value: er, enumerable: false });
  return run;
}

export function character(run) { return charById(run.char); }
export function isTwo(run) { return run.char !== 'boy'; }

export function whoName(run) {
  const ch = character(run);
  if (ch.id === 'mother') return `${run.name}${josa(run.name, '와', '과')} ${run.comp}`;
  if (ch.id === 'crutch') return `${run.name}${josa(run.name, '와', '과')} 형 ${run.comp}`;
  if (ch.id === 'elder') return `${run.name}${josa(run.name, '와', '과')} 어머니`;
  return run.name;
}

export function weightsFor(run) {
  const ch = character(run);
  return [ch.weights[0] + (run.flags.heavy ? 1 : 0), ch.weights[1]];
}

export function applyDelta(run, delta = {}) {
  const shown = [];
  for (const k of Object.keys(delta || {})) {
    if (!(k in MAX)) continue;
    const before = run.res[k];
    run.res[k] = Math.max(0, Math.min(MAX[k], run.res[k] + delta[k]));
    if (run.res[k] !== before) shown.push({ k, d: run.res[k] - before });
  }
  return shown;
}

export function checkFail(run) {
  if (run.over) return run.over;
  const who = character(run).failName;
  if (run.res.warmth <= 0) run.over = { kind: 'fail', cause: 'cold', text: `${who} 더 걷지 못했다.` };
  else if (run.res.stamina <= 0) run.over = { kind: 'fail', cause: 'tired', text: `${who} 돌아가지 못했다.` };
  return run.over;
}

export function learn(run, key) { learnKey(run, key); }

export function travel(run, to) {
  const from = run.map.nodes[run.node];
  if (!from.next.includes(to)) return null;
  run.node = to; run.visited.push(to);
  const n = run.map.nodes[to];
  // 계획에서 버스를 타지 않기로 했으면 버스 칸은 지나가기만 한다(밤길 비용 없음)
  const cost = n.kind === 'bus' && run.plan?.city && run.plan.city.route !== 'bus' ? 0 : (n.cost ?? 0);
  const shown = cost ? applyDelta(run, { warmth: -cost }) : [];
  checkFail(run);
  return { node: n, shown };
}

// ---- 기억 벽 ----
export const CLUE_TEXT = {
  cairn: '저 돌탑은 사람이 아니다.',
  egg: '달걀을 주는 손을 다 믿지는 마라.',
  truck: '돈을 먼저 달라는 사람은 믿지 마라.',
  bus: '검문 때는 눈을 감고 가만히 있어라.',
  ice: '가장 가벼운 사람이 먼저 간다.',
  light: '빛은 같은 순서로 돈다.',
  rain: '비 오는 밤이 낫다.',
  lure: '돌 하나에 경비 둘이 돌아본다.',
  door: '문짝 뒤는 어둡다.',
  guide: '돈을 먼저 다 달라는 안내인은 믿지 마라.',
  shift: '자정 종이 울리면 초소가 빈다.',
};

export function collectClues(memory) {
  const out = {};
  for (const m of memory) if (m.clue && CLUE_TEXT[m.clue] && !out[m.clue]) out[m.clue] = { name: m.name, text: CLUE_TEXT[m.clue] };
  return out;
}

export function placeOf(run) {
  const n = run.map.nodes[run.node];
  if (!n) return '길';
  if (n.kind === 'river') return n.section === 'village' ? '마을 끝' : '강';
  if (n.kind === 'plan') return n.plan === 'city' ? '검문소 앞' : '강가';
  if (n.kind === 'bus') return '버스';
  if (n.kind === 'end') return '긴 길 앞';
  return { village: '마을', river: '강가', city: '국경 너머' }[n.section] || '길';
}

export function memoryEntry(run) {
  const ch = character(run);
  const who = whoName(run);
  const age = ch.compAge ? `${ch.age} · ${ch.compAge}` : `${ch.age}`;
  let line;
  if (run.over?.kind === 'end') line = run.char === 'crutch' && run.flags.alone ? '강을 건넜다. 형이 먼저 간 길 앞에 서 있다.' : '강을 건넜다. 긴 길 앞에 서 있다.';
  else line = `${placeOf(run)}에서 멈췄다.`;
  if (run.flags.letter) line += ' 문틈에 편지를 두고 왔다.';
  const clue = [...run.learned].reverse()[0] || null;
  return { name: run.name, who, age, char: run.char, line, clue, kind: run.over?.kind || 'fail', seed: run.seed, day: run.day };
}

// ---- 버스 검문: 입력 없이 BUS_HOLD_MS를 견디면 통과 ----
export const BUS_HOLD_MS = 9000;
export const BUS = {
  art: 'bus_checkpoint', place: '국경 너머 · 버스',
  lines: ['버스가 선다.', '제복 하나가 올라탄다.', '손전등 빛이 좌석을 하나씩 짚는다.'],
  tempt: ['창밖을 본다', '짐을 끌어안는다'],
  testimony: [4, 11, 13],
};
export function busLastLine(run) {
  return {
    boy: '숨을 고른다. 자는 척, 자는 척.',
    mother: run.flags.game ? `${run.comp}에게 속삭인다. "숨바꼭질."` : `${run.comp}의 손을 쥔다. 숨을 고른다.`,
    crutch: run.flags.alone ? '목발을 좌석 밑으로 민다. 형은 앞 버스에 있다.' : '목발을 좌석 밑으로 민다. 형과 다른 줄에 앉았다.',
    elder: '어머니가 어깨에 기대 눈을 감는다. 따라 감는다.',
  }[run.char];
}

export function busResult(run, moved) {
  const fail = character(run).failName;
  if (!moved) {
    return { pass: true, text: ['빛이 얼굴 위에 잠깐 머물다 지나간다.', {
      boy: '발소리가 멀어진다.',
      mother: `${run.comp}는 끝까지 눈을 뜨지 않았다.`,
      crutch: '빛이 목발 끝에서 한 번 멈췄다가, 지나간다.',
      elder: '어머니의 숨소리가 버스 엔진보다 크게 들렸다.',
    }[run.char], '버스가 다시 움직인다.'] };
  }
  learnKey(run, 'bus');
  if (run.res.money >= 2) {
    applyDelta(run, { money: -2 });
    return { pass: true, paid: true, text: ['빛이 멈춘다. 그가 당신을 본다.', '접은 지폐를 건넸다. 그는 아무 말 없이 다음 줄로 갔다.'], delta: [{ k: 'money', d: -2 }] };
  }
  run.over = { kind: 'fail', cause: 'bus', text: `${fail} 돌아가지 못했다.` };
  return { pass: false, text: ['빛이 멈춘다. 그가 당신을 본다.', '건넬 것이 없었다.'] };
}

// ---- 퍼즐 결과 (보통 모드에서 들켰을 때만 값이 든다) ----
// v4: 보통 모드 벌칙을 '판 처음부터 + 작은 손실(온기 −1)'로 완화(체력은 건드리지 않는다).
export function puzzleOutcome(run, boardId, status) {
  run.attempts[boardId] = (run.attempts[boardId] || 0) + 1;
  if (status === 'win') return { text: [], shown: [] };
  if (status === 'fell') {
    learnKey(run, 'ice');
    const d = { warmth: -1 };
    if (run.flags.moneyAt === 'shoe' && run.res.money > 0) d.money = -1;
    const shown = applyDelta(run, d);
    checkFail(run);
    return { title: '얼음이 갈라졌다', text: ['물이 가슴까지 차올랐다. 끝이라고 생각한 순간, 발이 바닥에 닿았다.', {
      boy: '젖은 몸으로 처음 둑까지 기어 돌아왔다.', mother: `${run.comp}를 머리 위로 들고 둑까지 걸었다.`,
      crutch: '형이 목발 끝을 내밀었다. 그걸 잡고 둑까지 기어 나왔다.', elder: '어머니를 등에서 놓치지 않으려고 이를 악물었다. 둑까지 돌아왔다.' }[run.char]], shown };
  }
  if (status === 'caught' || status === 'dawn') {
    learnKey(run, boardId === 'r2' ? 'door' : 'lure');
    const shown = applyDelta(run, { warmth: -1 });
    checkFail(run);
    const t = status === 'dawn'
      ? ['동쪽이 밝아 온다. 둑으로 물러나 숨었다.']
      : ['누군가 소리쳤다. 둑 아래 구덩이까지 엎드려 기어갔다.'];
    t.push(run.over ? '' : '숨이 가라앉기를 기다려 처음 자리에서 다시.');
    return { title: status === 'dawn' ? '날이 밝는다' : '들켰다', text: t.filter(Boolean), shown };
  }
  return { text: [], shown: [] };
}

// 강을 다 건넌 뒤의 한 장면(인물별)
export function riverDoneLines(run) {
  return {
    boy: ['돌아보니 건너편 초소에서 사람들이 나오고 있었다.', '발이 얼어 감각이 없다.'],
    mother: ['돌아보니 건너편 초소에서 사람들이 나오고 있었다.', `${run.comp}가 "다 왔어?" 하고 묻는다. 아직이라고 하지 못했다.`],
    crutch: ['돌아보니 건너편 초소에서 사람들이 나오고 있었다.', '형의 젖은 등이 달빛에 김을 올린다.'],
    elder: ['돌아보니 건너편 초소에서 사람들이 나오고 있었다.', '어머니가 등에서 "다리 아프지?" 하고 묻는다.'],
  }[run.char];
}
