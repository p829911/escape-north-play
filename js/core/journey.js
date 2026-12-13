// 여정 상태·지도·사건 (DOM 없음). 결과는 자원·플래그·단서로만 반영한다.
import { CHARACTERS } from './characters.js';
import { josa } from './josa.js';

export function makeRng(seed) {
  let s = (Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;
  const f = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  for (let i = 0; i < 6; i++) f();
  f.int = n => Math.floor(f() * n);
  f.pick = a => a[Math.floor(f() * a.length)];
  return f;
}

export const MAX = { money: 6, warmth: 6, stamina: 5 };
export const RES_LABEL = { money: '돈', warmth: '온기', stamina: '체력' };

// ---- 지도 ----
// x,y는 0~1 (지도 화면 좌표). kind: event | river | bus | end
export const MAP = {
  sections: [
    { id: 'village', name: '마을', y0: 0.78, y1: 1.0 },
    { id: 'river', name: '강', y0: 0.45, y1: 0.78 },
    { id: 'city', name: '국경 너머', y0: 0.0, y1: 0.45 },
  ],
  nodes: {
    home:   { x: 0.22, y: 0.95, kind: 'event', label: '집', section: 'village', event: 'v_money', next: ['b1'] },
    b1:     { x: 0.36, y: 0.90, kind: 'river', label: '뒷길', section: 'village', board: 'b1', next: ['night'] },
    night:  { x: 0.52, y: 0.86, kind: 'event', label: '떠나기 전 밤', section: 'village', event: 'v_night', next: ['b2'], cost: 0 },
    b2:     { x: 0.68, y: 0.81, kind: 'river', label: '초소 불빛', section: 'village', board: 'b2', next: ['bank'] },
    bank:   { x: 0.76, y: 0.74, kind: 'event', label: '강가', section: 'river', event: 'r_bank', next: ['b3'], cost: 1 },
    b3:     { x: 0.66, y: 0.68, kind: 'river', label: '탐조등', section: 'river', board: 'b3', next: ['b4'] },
    b4:     { x: 0.54, y: 0.64, kind: 'river', label: '갈대', section: 'river', board: 'b4', next: ['b5'] },
    b5:     { x: 0.42, y: 0.60, kind: 'river', label: '얇은 얼음', section: 'river', board: 'b5', next: ['b6'] },
    b6:     { x: 0.30, y: 0.56, kind: 'river', label: '경비', section: 'river', board: 'b6', next: ['b7'] },
    b7:     { x: 0.24, y: 0.51, kind: 'river', label: '담', section: 'river', board: 'b7', next: ['b8'] },
    b8:     { x: 0.32, y: 0.46, kind: 'river', label: '돌탑', section: 'river', board: 'b8', next: ['door'] },
    door:   { x: 0.44, y: 0.37, kind: 'event', label: '불 켜진 문', section: 'city', event: 'c_door', next: ['corn', 'truck'], cost: 1 },
    corn:   { x: 0.26, y: 0.25, kind: 'event', label: '옥수수밭', section: 'city', event: 'c_corn', next: ['bus'], cost: 1 },
    truck:  { x: 0.64, y: 0.24, kind: 'event', label: '트럭', section: 'city', event: 'c_truck', next: ['bus'], cost: 0 },
    bus:    { x: 0.46, y: 0.13, kind: 'bus', label: '버스', section: 'city', next: ['end'], cost: 1 },
    end:    { x: 0.50, y: 0.03, kind: 'end', label: '긴 길', section: 'city', next: [] },
  },
  start: 'home',
};

// ---- 새 판 ----
export function newRun(seed, memory = []) {
  const rng = makeRng(seed);
  const pool = CHARACTERS.filter(c => c.id === 'boy' || c.id === 'mother');
  const ch = pool[rng.int(pool.length)];
  const usedNames = new Set(memory.map(m => m.name));
  const free = ch.names.filter(n => !usedNames.has(n));
  const name = rng.pick(free.length ? free : ch.names);
  const comp = ch.compNames ? rng.pick(ch.compNames) : null;
  const clues = collectClues(memory);
  return {
    seed, char: ch.id, name, comp,
    res: { ...ch.start },
    flags: {},
    learned: [],            // 이번 판에 알게 된 것(기억 벽에 남길 후보)
    clues,                  // 앞사람들이 남긴 말 {key: {name, text}}
    truth: { egg: rng() < 0.5 ? 'kind' : 'danger', truck: rng() < 0.5 ? 'kind' : 'danger' },
    node: MAP.start,
    visited: [MAP.start],
    day: 1,
    log: [],
    over: null,             // {kind:'fail'|'end', cause, text}
    attempts: {},           // 보드별 시도 수
  };
}

export function character(run) { return CHARACTERS.find(c => c.id === run.char); }

export function weightsFor(run) {
  const ch = character(run);
  return [ch.weights[0] + (run.flags.heavy ? 1 : 0), ch.weights[1]];
}

export function applyDelta(run, delta = {}) {
  const shown = [];
  for (const k of Object.keys(delta)) {
    if (!(k in MAX)) continue;
    const before = run.res[k];
    run.res[k] = Math.max(0, Math.min(MAX[k], run.res[k] + delta[k]));
    if (run.res[k] !== before) shown.push({ k, d: run.res[k] - before });
  }
  return shown;
}

export function checkFail(run) {
  if (run.over) return run.over;
  const ch = character(run);
  const two = ch.id === 'mother';
  if (run.res.warmth <= 0) run.over = { kind: 'fail', cause: 'cold', text: two ? '두 사람은 더 걷지 못했다.' : '그는 더 걷지 못했다.' };
  else if (run.res.stamina <= 0) run.over = { kind: 'fail', cause: 'tired', text: two ? '두 사람은 돌아가지 못했다.' : '그는 돌아가지 못했다.' };
  return run.over;
}

export function learn(run, key) { if (!run.learned.includes(key)) run.learned.push(key); }

// 지도 이동: 비용 적용 후 노드 반환
export function travel(run, to) {
  const from = MAP.nodes[run.node];
  if (!from.next.includes(to)) return null;
  run.node = to; run.visited.push(to);
  const n = MAP.nodes[to];
  const cost = n.cost ?? 0;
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
};

export function collectClues(memory) {
  const out = {};
  for (const m of memory) if (m.clue && CLUE_TEXT[m.clue] && !out[m.clue]) out[m.clue] = { name: m.name, text: CLUE_TEXT[m.clue] };
  return out;
}

const PLACE = { home: '집', night: '마을', b1: '마을 뒷길', b2: '마을 끝', bank: '강가', b3: '강', b4: '강', b5: '강', b6: '강', b7: '강', b8: '강', door: '국경 너머', corn: '옥수수밭', truck: '길 위', bus: '버스', end: '긴 길 앞' };

export function memoryEntry(run) {
  const ch = character(run);
  const who = ch.id === 'mother' ? `${run.name}${josa(run.name, '와', '과')} ${run.comp}` : run.name;
  const age = ch.id === 'mother' ? `${ch.age} · ${ch.compAge}` : `${ch.age}`;
  let line;
  if (run.over?.kind === 'end') line = ch.id === 'mother' ? '강을 건넜다. 긴 길 앞에 서 있다.' : '강을 건넜다. 긴 길 앞에 서 있다.';
  else line = `${PLACE[run.node] || '길'}에서 멈췄다.`;
  if (run.flags.letter) line += ' 문틈에 편지를 두고 왔다.';
  // 남길 말: 이번 판에 배운 것 중 아직 벽에 없는 것 우선
  const clue = [...run.learned].reverse()[0] || null;
  return { name: run.name, who, age, line, clue, kind: run.over?.kind || 'fail', seed: run.seed, day: run.day };
}

// ---- 사건 ----
// choice.effect(run, rng) → { text:[...], delta, after? }
// clue: 단서 줄(판단 근거). note: 앞사람의 말.
export const EVENTS = {
  v_money: {
    art: 'village', place: '마을 · 집',
    title: '돈',
    text: run => [
      character(run).id === 'mother' ? '꼬깃한 지폐 몇 장. 딸이 잠든 사이 세어 본다.' : '꼬깃한 지폐 몇 장. 숨길 곳은 많지 않다.',
      '찾는 사람은 늘 같은 곳부터 뒤진다.',
    ],
    testimony: [3, 11],
    choices: [
      { label: '신발 밑창에', effect: run => { run.flags.moneyAt = 'shoe'; return { text: ['밑창을 뜯고 다시 붙였다. 걸을 때마다 종이가 느껴진다.'] }; } },
      { label: '옷 솔기 안에', effect: run => { run.flags.moneyAt = 'seam'; return { text: ['바늘로 한 땀씩. 손이 떨려 두 번 찔렸다.'] }; } },
      { label: '짐 속에', effect: run => { run.flags.moneyAt = 'pack'; return { text: ['꺼내기 쉬운 곳. 잃기도 쉬운 곳.'] }; } },
    ],
  },
  v_night: {
    art: 'village', place: '마을 · 떠나기 전 밤',
    title: '떠나기 전 밤',
    text: run => [
      '문은 소리 없이 열어야 한다.',
      character(run).id === 'mother' ? '딸에게는 할머니 집에 간다고 했다.' : '아무에게도 말하지 않았다.',
    ],
    testimony: [4, 5],
    choices: [
      { label: '문틈에 편지를 둔다', sub: '누군가는 알 것이다', effect: run => { run.flags.letter = true; return { text: ['접은 종이 한 장. 이름은 쓰지 않았다.'] }; } },
      { label: '식량을 더 챙긴다', sub: '짐이 무거워진다', effect: run => { run.flags.heavy = true; return { text: ['옥수수 가루 한 자루. 어깨가 내려앉는다.'], delta: { warmth: +2 } }; } },
      { label: '그냥 나선다', sub: '', effect: () => ({ text: ['뒤를 돌아보지 않았다.'], delta: { stamina: +1 } }) },
    ],
  },
  r_bank: {
    art: 'river_night', place: '강가',
    title: '강가',
    text: () => ['구름이 낮다. 내일 밤엔 비가 올지도 모른다.', '얼음은 아직 단단하다. 오늘 밤도 건널 수는 있다.'],
    testimony: [2, 5, 9],
    note: run => run.clues.rain || run.clues.light,
    choices: [
      { label: '비를 기다린다', sub: '하루 · 온기 −1', effect: run => { run.flags.rain = true; run.day += 1; learn(run, 'rain'); return { text: ['갈대 속에서 하루를 보냈다. 자정 무렵, 가는 비가 내리기 시작했다.', '빛이 빗줄기에 흩어진다.'], delta: { warmth: -1 } }; } },
      { label: '오늘 밤 건넌다', sub: '', effect: run => { run.flags.rain = false; return { text: ['하늘은 맑다. 탐조등이 멀리까지 닿는다.'] }; } },
    ],
  },
  c_door: {
    art: 'stranger_door', place: '국경 너머 · 마을 끝',
    title: '불 켜진 문',
    text: run => [
      '문이 열리고, 낯선 여자가 바구니를 내민다. 삶은 달걀이 열 개 남짓.',
      '알아들을 수 있는 말로, 들어와 몸을 녹이라고 한다.',
    ],
    clue: run => run.truth.egg === 'kind'
      ? '그녀의 손등은 트고 갈라져 있다. 안쪽에서 아이가 기침한다.'
      : '그녀는 몇 살이냐고 두 번 묻는다. 골목 끝에 시동 걸린 트럭이 서 있다.',
    note: run => run.clues.egg,
    testimony: [3, 7],
    choices: [
      { label: '들어가 하룻밤 묵는다', effect: run => {
        if (run.truth.egg === 'kind') return { text: ['따뜻한 바닥. 오랜만에 깊이 잤다.', '아침에 그녀는 길을 하나 알려 주었다.'], delta: { warmth: +2, stamina: +1 } };
        learn(run, 'egg');
        const two = character(run).id === 'mother';
        const lost = run.flags.moneyAt === 'seam' ? 0 : run.flags.moneyAt === 'shoe' ? -1 : -run.res.money;
        const t = [two ? '밤중에 문밖에서 낯선 남자의 목소리가 났다. 방문은 밖에서 잠겨 있었다.' : '밤중에 문밖에서 낯선 남자의 목소리가 났다. 방문은 밖에서 잠겨 있었다.',
          two ? `${run.comp}를 안고 뒷창으로 나왔다. 달걀 바구니는 두고 왔다.` : '뒷창으로 나왔다. 달걀 바구니는 두고 왔다.'];
        if (lost < 0) t.push(run.flags.moneyAt === 'pack' ? '짐 속의 돈은 없었다.' : '신발 한 짝을 두고 나왔다.');
        else t.push('솔기 속 돈은 그대로였다.');
        return { text: t, delta: { stamina: -2, money: lost } };
      } },
      { label: '달걀만 받고 떠난다', effect: () => ({ text: ['달걀은 아직 따뜻했다.', '고향에서는 하나를 셋이 나눠 먹었다.'], delta: { warmth: +1 } }) },
      { label: '고개 숙이고 지나간다', effect: () => ({ text: ['고맙다는 말도 하지 못했다.'], delta: { warmth: -1 } }) },
    ],
  },
  c_corn: {
    art: 'cornfield', place: '국경 너머 · 옥수수밭',
    title: '옥수수밭',
    text: () => ['키 큰 줄기 사이는 밖에서 보이지 않는다.', '밭 끝에 문짝이 떨어진 창고가 있다.'],
    testimony: [5],
    choices: [
      { label: '창고에서 잔다', sub: '온기 −1 · 체력 +2', effect: () => ({ text: ['마른 옥수수를 그대로 씹었다. 창고 지붕에 비가 샜다.', '잠은 깊지 않았지만, 아무도 오지 않았다.'], delta: { warmth: -1, stamina: +2 } }) },
      { label: '밤새 걷는다', sub: '체력 −1', effect: run => { run.day -= 0; return { text: ['멈추면 잠들 것 같았다. 새벽에 큰길이 보였다.'], delta: { stamina: -1 } }; } },
    ],
  },
  c_truck: {
    art: 'city_edge', place: '국경 너머 · 길가',
    title: '트럭',
    text: () => ['도시까지 태워 주겠다는 남자. 짐칸에 사람이 숨을 자리가 있다고 한다.'],
    clue: run => run.truth.truck === 'kind'
      ? '그는 돈은 도착하면 달라고 한다. 운전석에 아이 신발이 놓여 있다.'
      : '그는 돈을 먼저 달라고 한다. 짐칸 문에 바깥 자물쇠가 달려 있다.',
    note: run => run.clues.truck,
    testimony: [4, 7, 16],
    choices: [
      { label: '돈을 내고 탄다', sub: '돈 −2', req: run => run.res.money >= 2, effect: run => {
        if (run.truth.truck === 'kind') return { text: ['짐칸에서 네 시간. 아무도 문을 열지 않았다.', '내려 준 곳은 버스 정류장 앞이었다.'], delta: { money: -2, warmth: +1, stamina: +1 } };
        learn(run, 'truck');
        const two = character(run).id === 'mother';
        return { text: ['짐칸 문이 밖에서 잠겼다. 트럭은 도시를 지나쳐 달렸다.',
          two ? `주유소에서 문이 잠깐 열린 틈에, ${run.comp}의 손을 잡고 뛰었다.` : '주유소에서 문이 잠깐 열린 틈에 뛰었다.',
          '뒤에서 아무도 부르지 않았다.'], delta: { money: -2, stamina: -2 } };
      } },
      { label: '거절하고 걷는다', sub: '온기 −1 · 체력 −1', effect: () => ({ text: ['국도 옆 배수로를 따라 걸었다. 차가 지날 때마다 엎드렸다.'], delta: { warmth: -1, stamina: -1 } }) },
    ],
  },
};

// 버스 검문: 입력 없이 BUS_HOLD_MS를 견디면 통과
export const BUS_HOLD_MS = 9000;
export const BUS = {
  art: 'bus_checkpoint', place: '국경 너머 · 버스',
  lines: ['버스가 선다.', '제복 하나가 올라탄다.', '손전등 빛이 좌석을 하나씩 짚는다.'],
  tempt: ['창밖을 본다', '짐을 끌어안는다'],
  testimony: [4, 11, 13],
};

export function busResult(run, moved) {
  const two = character(run).id === 'mother';
  if (!moved) {
    return { pass: true, text: ['빛이 얼굴 위에 잠깐 머물다 지나간다.', two ? `${run.comp}는 끝까지 눈을 뜨지 않았다.` : '발소리가 멀어진다.', '버스가 다시 움직인다.'] };
  }
  learn(run, 'bus');
  if (run.res.money >= 2) {
    applyDelta(run, { money: -2 });
    return { pass: true, paid: true, text: ['빛이 멈춘다. 그가 당신을 본다.', '접은 지폐를 건넸다. 그는 아무 말 없이 다음 줄로 갔다.'], delta: [{ k: 'money', d: -2 }] };
  }
  run.over = { kind: 'fail', cause: 'bus', text: two ? '두 사람은 돌아가지 못했다.' : '그는 돌아가지 못했다.' };
  return { pass: false, text: ['빛이 멈춘다. 그가 당신을 본다.', '건넬 것이 없었다.'] };
}

// 퍼즐 결과 반영
export function puzzleOutcome(run, boardId, status) {
  run.attempts[boardId] = (run.attempts[boardId] || 0) + 1;
  const two = character(run).id === 'mother';
  if (status === 'win') return { text: [], shown: [] };
  if (status === 'fell') {
    learn(run, 'ice');
    const d = { warmth: -2 };
    if (run.flags.moneyAt === 'shoe' && run.res.money > 0) d.money = -1;
    const shown = applyDelta(run, d);
    checkFail(run);
    return { title: '얼음이 갈라졌다', text: ['물이 가슴까지 차올랐다. 끝이라고 생각한 순간, 발이 바닥에 닿았다.', two ? '젖은 옷으로 처음 둑까지 기어 돌아왔다.' : '젖은 몸으로 처음 둑까지 기어 돌아왔다.'], shown };
  }
  if (status === 'caught' || status === 'dawn') {
    if (boardId === 'b3') learn(run, 'light');
    const shown = applyDelta(run, status === 'dawn' ? { warmth: -1, stamina: -1 } : { stamina: -1 });
    run.day += 1;
    checkFail(run);
    const t = status === 'dawn'
      ? ['동쪽이 밝아 온다. 둑으로 물러나 숨었다.']
      : ['빛이 멈췄다. 누군가 소리쳤지만, 둑 아래 구덩이까지 엎드려 기어갔다.'];
    t.push(run.over ? '' : '하룻밤을 더 기다린다.');
    return { title: status === 'dawn' ? '날이 밝는다' : '들켰다', text: t.filter(Boolean), shown };
  }
  return { text: [], shown: [] };
}
