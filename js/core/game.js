// 턴·명령·해결·로그. DOM 없음. 모든 수치 변화는 이유 한 줄과 함께 보고서(run.cur)에 남는다.
import { mulberry32, pick, shuffle, clamp, MONTHS, LAST_TURN, REGIONS, POSTS, FEATURES, PRESETS, PEOPLE, ITEMS, TRAITS, HAZARD, isYoung, isElder, ageOf } from './data.js';
import { makeRules, makeRulesAvoid, makeNights, observe, informativeNight, ruleHint, nightLabel, trueState, STATE_WORD } from './rules.js';
import { makePeople, meet, rumorClue, giftReady, GIFTS, weightedPick, reviveQueues, clueText } from './people.js';
import { setup, payoff } from './callbacks.js';
import { pickEvent, EVENTS } from './events.js';
import { josa } from './josa.js';
import { griefLine, griefAlt, mostAttached } from './loss.js';
import { LODGING, lodgingName, hereWhy, hostOf, knowers } from './knowledge.js';
import { record as recordLeak, pathOfWhy, candText, LEAK_RULE } from './ledger.js';
import { snapMonth, hazardTrue, hazWord } from './risk.js';

export const J = (w, a, b) => w + josa(w, a, b);

// opts.recent: 직전 판 기록(브라우저 localStorage) { informants, kinds, posts, keyHolders, patrolHolders } — 같은 밀고자·배치가 연달아 나올 확률을 낮춘다
export function newRun(presetId, seed = (Math.random() * 1e9) | 0, opts = {}) {
  const rng = mulberry32(seed);
  const P = PRESETS.find(p => p.id === presetId) || PRESETS[0];
  const recent = opts.recent || null;
  const rules = recent ? makeRulesAvoid(rng, recent) : makeRules(rng);
  const { people, informants } = makePeople(rng, P, recent?.informants || []);
  const run = {
    seed, preset: P.id, group: P.name, turn: 0, rng,
    members: P.members.map(m => ({ ...m, stats: { ...m.stats }, traits: [...m.traits], hp: 5, mor: 4, loc: 'home', status: 'ok', cmd: null, arg: null, hp0: 0 })),
    money: P.money, food: P.food, items: { coat: 1, cloth: 0, pole: 0, rope: 0 },
    watch: { home: 1, river: 2, far: 2 }, trust: 3,
    rules, nights: [], records: [], rumors: [], people, informants,
    hyp: { gap: { f: null, p: null, pins: [] }, cairn: { p: null, f: null, pins: [] }, surge: { f: null, p: null, pins: [] }, dog: { p: null, f: null, pins: [] } },
    flags: {}, cb: {}, reports: [], timeline: [], cur: null, pendingEvent: null, eventQueue: [], iceInfo: {},
    plan: null, crossings: [], crossedTurn: null, end: null, recSeq: 1, hinted: {}, seenEvents: [], pass: false,
    stats: { observes: 0, contacts: 0, commands: 0 },
  };
  run.moonBase = rng() * 29.53;
  // 숨은 길: 물안 사람 둘 중 한 명에게서만 들을 수 있다(누구인지는 판마다). 둘 다 밀고자인 판은 없다 — 가려서 물어야 한다.
  // 숙소 주인이 될 수 있는 사람(옥이·어부)은 핵심 정보(숨은 길·새 순찰 시간)를 알 확률이 낮다 — 시험한 숙소 주인 한 명이 모든 걸 풀지 않게
  const HOSTW = x => (['oki', 'ferry'].includes(x) ? 0.3 : 1);
  { const river = ['han', 'sunduk', 'ferry', 'guard', 'oki']; let hs; do { hs = weightedPick(rng, river, 2, HOSTW); } while (hs.every(h => informants.includes(h))); run.keyPath = { post: Math.floor(rng() * 3), holders: hs }; }
  // 교대 체계 변경(12월): 새 순찰 시간은 관찰로 알 수 없다 — 물안 사람에게 들어야 한다(밀고자는 거짓 시간을 준다)
  { const T = ['자정 넘어 한 번, 새벽 네 시에 한 번', '열한 시에 한 번, 새벽 두 시에 한 번', '자정에 한 번, 새벽 세 시 반에 한 번', '열 시 반에 한 번, 새벽 한 시에 한 번']; const s = shuffle(rng, T);
    // 새 순찰 시간을 아는 사람: 물안 사람 중 둘(숙소 주인감은 드물게) — 적어도 하나는 숙소 주인이 될 수 없는 사람, 둘 다 밀고자인 판은 없다
    let ph; do { ph = weightedPick(rng, ['han', 'sunduk', 'ferry', 'guard', 'oki'], 2, HOSTW); } while (ph.every(h => informants.includes(h)) || ph.every(h => ['oki', 'ferry'].includes(h)));
    run.patrol = { turn: 2, truth: s[0], lie: s[1], holders: ph }; }
  for (let t = 0; t <= LAST_TURN; t++) run.nights.push(makeNights(rng, t, rules, run.moonBase));
  run.cur = newReport(run);
  snapMonth(run);
  return run;
}

function newReport(run) { return { turn: run.turn, lines: [], news: [], event: null, eventResult: [], crossing: null }; }

export const alive = run => run.members.filter(m => m.status === 'ok');
// 인물의 단일 진실 상태(위치 모델): 문장·사건 슬롯은 이 상태로만 채운다(consistency가 대조).
// where: home(솔골)|river(물안)|far(건너편) · lodging: 물안 숙소 또는 스스로 남은 집 · status: ok|stayed(스스로 남음)|lost(잡힘·불려 감·내려짐)
// carriedBy: 업어 주는 사람(건너는 밤) · order: 이달 받은 명령(숨기·쉬기면 장터 장면에 나오지 않는다)
export function personState(run, m) {
  const tl = run.timeline[run.timeline.length - 1];
  return { where: m.status === 'stayed' ? (m.stayAt || 'river') : m.loc, lodging: m.status === 'stayed' ? '장터 뒤 과부댁 부엌방' : m.loc === 'river' ? (LODGING[run.flags.lodging]?.name || '갈대밭 움막') : null, status: m.status, carriedBy: null, order: tl && tl.turn === run.turn ? (tl.cmds.find(c => c.who === m.name)?.cmd || 'rest') : (m.cmd || null) };
}
export const at = (run, loc) => alive(run).filter(m => m.loc === loc);
export const memberById = (run, id) => run.members.find(m => m.id === id);
export const month = run => MONTHS[Math.min(run.turn, LAST_TURN)];
export const monthName = t => `${MONTHS[Math.min(t, LAST_TURN)].num}월`;

// ---------- 누가 무엇을 들었나(정보의 주인) ----------
// 콜백·도움의 수혜자는 그 일을 겪었거나 같은 곳에서 전해 들은 사람만. 같은 곳에 있는 무리끼리는 달 끝에 퍼진다(건너편 ↔ 이쪽은 안 퍼진다).
export function learn(run, key, ids) { const o = (run.info = run.info || {})[key] = run.info[key] || []; for (const id of ids) if (!o.includes(id)) o.push(id); }
export const knowsInfo = (run, key, ms) => !!run.info?.[key] && ms.some(m => run.info[key].includes(m.id));
function spreadInfo(run) { for (const o of Object.values(run.info || {})) { const locs = new Set(run.members.filter(m => o.includes(m.id) && m.status === 'ok').map(m => m.loc)); for (const m of alive(run)) if (locs.has(m.loc) && !o.includes(m.id)) o.push(m.id); } }
// ---------- 변화 기록 ----------
const LABEL = { money: '돈', food: '식량', trust: '신뢰' };
export function chg(run, key, amt, who = null) {
  if (!amt) return null;
  let label, b;
  // 실제로 바뀐 만큼만 적는다(이미 0인 감시에 −1을 찍지 않는다)
  if (key === 'money') { b = run.money; run.money = Math.max(0, run.money + amt); amt = run.money - b; label = '돈'; }
  else if (key === 'food') { b = run.food; run.food = Math.max(0, run.food + amt); amt = run.food - b; label = '식량'; }
  else if (key === 'trust') { b = run.trust; run.trust = clamp(run.trust + amt, 0, 5); amt = run.trust - b; label = '신뢰'; }
  else if (key.startsWith('watch.')) {
    const r = key.slice(6);
    b = run.watch[r]; run.watch[r] = clamp(run.watch[r] + amt, 0, 10); amt = run.watch[r] - b; label = `감시의 눈(${REGIONS[r].name})`;
  }
  else if (key.startsWith('item.')) { const i = key.slice(5); b = run.items[i] || 0; run.items[i] = Math.max(0, b + amt); amt = run.items[i] - b; label = ITEMS[i].name; }
  else if (key === 'hp' || key === 'mor') {
    const m = who; if (!m) return null;
    const before = m[key];
    m[key] = clamp(m[key] + amt, 0, 5);
    amt = m[key] - before; if (!amt) return null;
    label = `${m.name} ${key === 'hp' ? '기력' : '사기'}`;
  }
  if (!amt) return null;
  return { key, label, amt };
}
// 한 줄: who(구성원 or null), text(무슨 일), d(변화 배열), why(이유)
export function line(run, { who = null, text, d = [], why = '', tag = '', rule = '' }) {
  const L = { who: who ? who.name : null, art: who ? who.art : null, text, d: d.filter(Boolean), why, tag, ...(rule ? { rule } : {}) };
  // 같은 달 같은 사람의 같은 문장은 한 번만(겹친 상실 등)
  const dup = run.cur.lines.find(x => x.who === L.who && x.text === L.text);
  if (dup) { dup.d.push(...L.d); return dup; }
  run.cur.lines.push(L);
  return L;
}
export function news(run, item) { run.cur.news.push(item); }

// ---------- 명령 목록 ----------
function wageOf(run, m, smuggle = false) {
  let w = REGIONS[m.loc].wage + (m.stats.hand >= 4 ? 1 : 0) + (m.stats.hand <= 1 ? -1 : 0);
  if (m.loc !== 'far') w += month(run).wage;
  if (m.traits.includes('elder')) w -= 1;
  if (smuggle) w = 4 + (m.traits.includes('strong') ? 1 : 0);
  if (m.mor <= 1) w -= 1;
  return Math.max(1, w);
}
export function prepCost(m, item, run = null) {
  const I = ITEMS[item];
  if (item === 'pole' && m.stats.hand >= I.handFree) return 0;
  // 물안 장터에 아는 사람이 하나도 없으면 식량·물자를 비싸게 산다(사람을 만나야 싸게 구한다)
  const stranger = run && m.loc === 'river' && !knowsLocal(run) ? 1 : 0;
  return Math.max(0, I.cost - (m.stats.hand >= 4 ? 1 : 0)) + (item === 'food' || item === 'coat' ? stranger : 0);
}
// 물안에 아는 사람(만난 적 있는 사람)이 있는가
export const knowsLocal = run => ['han', 'sunduk', 'ferry', 'guard', 'oki'].some(p => run.people[p].met > 0);

// 쉬기 회복량(설명과 실제가 같은 함수): 한겨울 움막 +1, 따뜻한 숙소(여관·헛간·어부 창고)·솔골 집 +2, 땔감을 뺏긴 솔골 집 한겨울 +1
export function restGain(run, m) {
  const cold = month(run).cold;
  if (m.hp <= 0) { const n = alive(run).filter(x => x !== m && x.loc === m.loc && x.cmd !== 'cross').length; return { hp: 2, note: n >= 2 ? '(쓰러진 사람은 가운데 눕혀 모두가 감쌌다)' : n === 1 ? '(곁의 한 사람이 밤새 감쌌다)' : '(혼자 이불을 둘러쓰고 버텼다)' }; }
  if (!cold) return { hp: 2, note: '' };
  if (m.loc === 'river') { const L = run.flags.lodging || 'reed'; return L === 'reed' ? { hp: 1, note: '(한겨울 움막 — 따뜻한 숙소면 +2)' } : { hp: 2, note: `(${LODGING[L].name} — 따뜻하다)` }; }
  if (m.loc === 'home' && run.flags.firewood === 'gave') return { hp: 1, note: '(땔감을 내줘서 집이 춥다)' };
  return { hp: 2, note: '' };
}
// 건너편에서 기다리는 사람 카드 문구(남은 사람이 있을 때만 '기다린다')
export function farNote(run) {
  const behind = alive(run).filter(m => m.loc !== 'far');
  return behind.length ? `강을 건넜다. 건너편 ${farHideName(run)}에서 숨어 ${behind.map(m => m.name).join(', ')}${josa(behind[behind.length - 1].name, '를', '을')} 기다린다 — 카드를 눌러 이달 할 일(숨기·품팔이·둑 신호·소문)을 정한다. 기다리는 달엔 숨은 집 밭일을 거들어 먹는다(강 이쪽 돈은 쓰지 않는다). 모두 건너거나 6월이 끝나면 버스 검문으로 간다. 버스표(11살 이상 1장)·현지 옷(1벌)에 돈이 든다.` : (() => { const st = run.members.filter(m => m.status === 'stayed'); const gone = run.members.filter(m => m.status !== 'ok' && m.status !== 'stayed'); return st.length || gone.length ? `강을 건넜다. 더 건너올 사람이 없다${st.length ? ` — ${st.map(m => m.name).join(', ')}${josa(st[st.length - 1].name, '는', '은')} ${st[0].stayAt === 'home' ? '솔골' : '물안'}에 남았다` : ''}. 이제 버스 검문만 남았다. 버스표(11살 이상 1장)·현지 옷(1벌)에 돈이 든다.` : '강을 건넜다. 남은 사람 없이 모두 건넜다 — 이제 버스 검문만 남았다. 버스표(11살 이상 1장)·현지 옷(1벌)에 돈이 든다.'; })();
}
// ---------- 감시 규칙(문구와 동작이 같은 소스) ----------
export const WATCH = { search: 5, risk: 8, end: 10, riskP: 0.35 };
export const HUSH_MIN = 5, HUSH_COST = 3, SCATTER_MIN = 6, HOME_PRESSURE = 2, HOME_SEARCH_P = 0.4;
export const WATCH_RULE = `감시 ${WATCH.search} 이상: 밤의 수색이 올 수 있다 · ${WATCH.risk} 이상: 처음 닿은 달은 경고만, 그다음 달부터 달말마다 세 번에 한 번꼴로 그 마을의 어른 한 사람이 불려 간다 · ${WATCH.end}: 그달 말 그 마을에 남은 사람 모두가 불려 간다(처음 닿은 달은 경고만)`;
// 감시 등급 말(매달 이달 말 예고에 쓴다) — drift의 동작과 같은 조건
export function watchFate(run, r, v) {
  const warned = run.flags['warn8_' + r] != null && run.flags['warn8_' + r] < run.turn;
  const last = run.turn >= LAST_TURN;
  if (v >= WATCH.end) return warned ? { lv: 'end', text: `${REGIONS[r].name}에 남은 사람 모두가 불려 간다(감시 ${WATCH.end})` } : { lv: 'warn', text: `첫 경고만 — 다음 달 말에도 ${WATCH.end}이면 그 마을에 남은 사람 모두가 불려 간다` };
  if (v >= WATCH.risk) return last ? { lv: 'warn', text: '마지막 달이라 불려 갈 달은 없다 — 출발 때 골목 순찰로 남는다' } : warned ? { lv: 'risk', text: `세 번에 한 번꼴로 어른 한 사람이 불려 간다(감시 ${WATCH.risk} 이상)` } : { lv: 'warn', text: `첫 경고만 — 다음 달부터 ${WATCH.risk} 이상이면 달마다 세 번에 한 번꼴로 한 사람이 불려 간다` };
  if (v >= WATCH.search) return { lv: 'search', text: '밤의 수색이 올 수 있다' };
  return { lv: 'ok', text: '조용한 편이다' };
}
// 이달 명령으로 예상되는 감시 변화(명령 화면 미리보기 — resolve·upkeep·drift와 같은 규칙). 운에 달린 것(누설·수색)은 따로 적는다.
export function watchForecast(run) {
  const out = {};
  for (const r of ['home', 'river']) {
    const here = alive(run).filter(m => m.loc === r);
    const movers = alive(run).filter(m => m.loc === 'home' && m.cmd === 'move');
    if (!here.length && !(r === 'river' && movers.length)) continue;
    const parts = []; const add = (d, t) => { if (d) parts.push({ d, t }); };
    const cmds = here.map(m => ({ m, c: m.cmd || 'rest', a: m.arg }));
    const act = cmds.filter(x => x.c !== 'cross');
    const scat = act.filter(x => x.c === 'scatter');
    if (r === 'river' && scat.length) add(scat.length === act.length && !cmds.some(x => x.c === 'cross') ? -3 : -1, scat.length === act.length && !cmds.some(x => x.c === 'cross') ? '모두 흩어진다' : '일부 흩어진다');
    const calm = act.some(x => x.c === 'rest') || (r === 'river' && run.flags.lodging === 'oki' && here.some(m => m.arrivedTurn !== run.turn));
    if (calm) add(-1, act.some(x => x.c === 'rest') ? '숨기·쉬기' : '헛간');
    if (act.some(x => x.c === 'hush') && run.money >= HUSH_COST) add(-2, '입막음');
    for (const x of act) {
      if (x.c === 'work' && r !== 'home') add(1, `${x.m.name} 일`);
      if (x.c === 'smuggle') add(2, `${x.m.name} 밀수 짐`);
      if (x.c === 'observe') { const e = x.m.stats.eye + (x.m.traits.includes('bright') ? 1 : 0); const ai = x.a && typeof x.a === 'object' ? x.a.night : x.a; const nt = ai != null ? run.nights[run.turn][ai] : null; if (e <= 2 || (e === 3 && nt?.moon)) add(1, `${x.m.name} 관찰(눈에 띔)`); }
      if (x.c === 'contact' && r === 'river' && x.m.stats.calm <= 1) add(x.a?.pid2 ? 2 : 1, `${x.m.name} 접촉(침착 1)`);
    }
    if (r === 'home') {
      const stay = here.filter(m => m.cmd !== 'move');
      const gone = alive(run).filter(m => m.loc !== 'home' || m.cmd === 'move').concat(run.members.filter(m => m.status === 'stayed'));
      if (stay.length && gone.length && run.flags.firstMoveTurn != null) add(HOME_PRESSURE, '떠난 식구 — 연좌 압박');
    }
    if (r === 'river') {
      const nObs = act.filter(x => x.c === 'observe').length, o0 = run.stats.observes;
      if (nObs && Math.floor((o0 + nObs) / 4) > Math.floor(o0 / 4)) add(1, `관찰 ${Math.floor((o0 + nObs) / 4) * 4}번째`);
      if (movers.length && !run.pass) add(1, '물안 도착');
      if (movers.length && !run.pass) for (const mv of movers) if (isYoung(mv) && !movers.some(x => x !== mv && !isYoung(x))) add(1, `${mv.name} 혼자 검문소`);
      const after = here.concat(movers);
      const market = new Set(act.filter(x => ['work', 'smuggle', 'contact', 'rumor'].includes(x.c)).map(x => x.m.id)).size >= 2;
      if (after.filter(m => ageOf(m) >= 13).length >= 3 && market && !(scat.length && scat.length === act.length)) add(1, '낯선 얼굴 셋 이상 + 장터에 둘 이상');
      const L = run.flags.lodging || 'reed';
      if (L !== 'reed' && run.turn - (run.flags.lodgingTurn ?? run.turn) >= 3 && here.some(m => m.arrivedTurn !== run.turn) && !(scat.length && scat.length === act.length)) add(1, `같은 숙소 ${monthCount(run.turn - (run.flags.lodgingTurn ?? run.turn) + 1)}째`);
      if (L === 'inn' && run.flags.innEnter) add(1, '여관 장부');
    }
    const sure = parts.reduce((s, x) => s + x.d, 0);
    const K = r === 'river' ? knowers(run).here : [];
    const stayLong = r === 'river' && run.turn - (run.flags.lodgingTurn ?? run.turn) >= 2 && !(scat.length && scat.length === act.length);
    const homeMaybe = r === 'home' ? [run.flags.hens && !run.flags.hensBetrayDone ? '닭을 맡긴 대복 아저씨가 밀고자라면 집 수색 +3' : '', run.watch.home + sure >= WATCH.search && here.some(m => m.cmd !== 'move') && alive(run).some(m => m.loc !== 'home' || m.cmd === 'move') ? `감시 ${WATCH.search} 이상 — 남은 사람이 있는 집에 수색이 올 수 있다(다섯 번에 두 번꼴)` : ''].filter(Boolean).join(' · ') : '';
    const reedMaybe = r === 'river' && (run.flags.lodging || 'reed') === 'reed' && run.watch.river >= 4 ? '움막 둑길 수색이 오면 +1(다섯 번에 한 번꼴)' : '';
    const scatAll = r === 'river' && scat.length && scat.length === act.length && !cmds.some(x => x.c === 'cross');
    const maybe = r === 'home' ? homeMaybe : scatAll ? '' : [r === 'river' ? (K.length || stayLong ? `누설이 있으면 +1(${K.length ? `거처를 아는 사람 ${K.length}명` : ''}${K.length && stayLong ? ' · ' : ''}${stayLong ? '같은 거처 석 달 이상 — 숨은 밀고자도 안다' : ''} — 밀고자가 있으면 반드시)` : (act.some(x => ['work', 'smuggle', 'contact', 'rumor'].includes(x.c)) ? '장터 눈이 흘리면 +1(가끔)' : '')) : '', reedMaybe].filter(Boolean).join(' · ');
    const v0 = run.watch[r], v1 = clamp(v0 + sure, 0, 10);
    const fate = watchFate(run, r, v1);
    if (fate.lv === 'ok' && maybe) fate.text = `조용한 편이다 — 단 ${maybe}`;
    out[r] = { v0, v1, sure, parts, maybe, fate, fateIfLeak: maybe ? watchFate(run, r, clamp(v1 + (r === 'home' && /\+3/.test(maybe) ? 3 : 1), 0, 10)) : null };
  }
  return out;
}
// ---------- 혼자 움직일 수 없는 사람(업혀야 하는 노인·10살 이하 아이): 이동은 짝과 같은 달에만 ----------
// carried: 업어 줄 사람(체력 4 이상)이 같은 달 함께 가거나 이미 물안에서 검문소로 마중 나온다 · 10살 이하: 어른이 같은 달 함께 간다
export const needsEscort = m => m.traits.includes('carried') || (isYoung(m) && ageOf(m) <= 10);
export function escortFor(run, m) {
  const ok = x => x !== m && x.status === 'ok' && x.loc !== 'far';
  if (m.traits.includes('carried')) return alive(run).filter(x => ok(x) && x.stats.str >= 4 && (x.loc === 'river' || x.cmd === 'move')).sort((a, b) => b.stats.str - a.stats.str)[0] || null;
  if (isYoung(m) && ageOf(m) <= 10) { const c = alive(run).filter(x => ok(x) && x.loc === 'home' && x.cmd === 'move' && !isYoung(x) && !x.traits.includes('carried')); const carrying = x => alive(run).some(y => y.traits.includes('carried') && y.cmd === 'move' && y.loc === 'home' && escortFor(run, y) === x); return c.find(x => !carrying(x)) || c[0] || null; }
  return null;
}
// 짝 없는 이동 명령은 지운다(명령 단계에서 막는다 — 받아 놓고 달 끝에 '떠나지 못했다'로 뒤집지 않는다). 지운 사람 이름을 돌려준다.
export function fixEscorts(run) {
  const out = [];
  for (let k = 0; k < 3; k++) { let ch = false; for (const m of alive(run)) if (m.loc === 'home' && m.cmd === 'move' && needsEscort(m) && !escortFor(run, m)) { m.cmd = null; m.arg = null; out.push(m.name); ch = true; } if (!ch) break; }
  return out;
}
// 'N 달' 우리말 셈(넉 달째로 고정돼 다섯 달째에도 넉 달이던 문제)
export const monthCount = n => `${['', '한', '두', '석', '넉', '다섯', '여섯', '일곱', '여덟'][n] || n} 달`;
// 월말 보고 줄 순서: 큰 일(사람·수색·누설·건너기·감시 ±2 이상)을 늘 위로 — 밤 수색이 접힌 줄에 숨던 문제
export function isBigLine(l) { return ['lost', 'grief', 'cross', 'betray', 'decoy'].includes(l.tag) || l.d.some(d => /감시/.test(d.label || '') && Math.abs(d.amt) >= 2) || /수색|들이닥쳤다|불려 갔다/.test(l.text); }
export function reportOrder(L) { return [...L.filter(isBigLine), ...L.filter(l => !isBigLine(l))]; }
// 이달 말 식량 예고(명령 화면): 먹을 몫과 모자라면 어떻게 되는지 — upkeep과 같은 셈
export function foodForecast(run) {
  const ms = alive(run).filter(m => m.loc !== 'far'); if (!ms.length) return null;
  const need = Math.ceil(ms.length / 2);
  // 이달 들어올 돈(일·밀수)과 나갈 돈(준비)을 함께 셈한다 — 달 말 장보기와 같은 값(자루당 값은 장 보는 사람의 손재주로)
  const income = alive(run).filter(m => m.loc !== 'far' && ['work', 'smuggle'].includes(m.cmd)).reduce((s, m) => s + wageOf(run, m, m.cmd === 'smuggle'), 0);
  const spend = alive(run).filter(m => m.loc !== 'far' && m.cmd === 'prepare' && m.arg).reduce((s, m) => s + prepCost(m, m.arg, run), 0);
  const buyer = ms.find(m => m.loc === 'river') || ms[0]; const price = prepCost(buyer, 'food', run);
  const money = run.money + income - spend;
  const prep = alive(run).filter(m => m.cmd === 'prepare' && m.arg === 'food').length * 3;
  const have = run.food + prep;
  const buys = money >= price ? Math.min(2, Math.floor(money / price)) : 0;
  return { need, have, short: have < need, text: have >= need ? `식량 ${have} → 이달 말 ${need} 먹는다(남는 것 ${have - need})` : `식량 ${have} < 이달 말 먹을 ${need} — 모자란다: ${buys ? `쉬는 사람이 장을 본다(자루당 돈 ${price}${income ? ` · 이달 일해 들어올 돈 +${income} 포함` : ''}, 감시 그대로)` : '돈도 모자라 모두 기력 −1'}` };
}
// 건너편에서 드는 돈(버스표 11살 이상 한 사람에 1 · 현지 옷 한 벌 1) — 계획 화면·월말 보고에 늘 보인다
export function farMoney(run) {
  const ms = run.members.filter(m => m.status === 'ok');
  const tickets = ms.filter(m => !(isYoung(m) && ageOf(m) <= 10)).length, adults = ms.filter(m => ageOf(m) > 10).length;
  const clothes = Math.max(0, adults - (run.items.clothes || 0));
  return { tickets, clothes, money: run.money, short: Math.max(0, tickets - run.money), text: `건너편: 버스표 ${tickets}장(11살 이상 한 사람에 1)${clothes ? ` · 현지 옷 ${clothes}벌(한 벌 1)` : ''} · 지금 돈 ${run.money}${run.money < tickets ? ` — 표값이 ${tickets - run.money} 모자란다(건너편에서 하루 일하면 한 사람에 1)` : run.money < tickets + clothes ? ` — 표는 되고 옷값이 ${tickets + clothes - run.money} 모자란다` : ''}` };
}
export const farHideName = run => run.flags.farHide === 'oki' ? '옥이 언니 집' : run.flags.farHide === 'han' ? '벽돌 공장 뒤 셋째 집' : '옥수수밭 창고';
export function commandsFor(run, m) {
  const out = [];
  const loc = m.loc;
  const child = m.traits.includes('child');
  if (m.loc === 'far') {
    // 건너편에서 기다리는 달: 남은 사람이 있으면 짧은 명령(숨기·품팔이·신호·소문)
    if (!alive(run).some(x => x.loc !== 'far')) return [];
    const RGf = restGain(run, m);
    const o = [{ id: 'rest', label: '숨어 지낸다', sub: `${farHideName(run)}에서 · 기력 +${RGf.hp} · 건너편 단속의 눈 −1 · 사기 +1` }];
    if (!isYoung(m) && !m.traits.includes('carried')) o.push({ id: 'work', label: '건너편에서 품을 판다', sub: `돈 +${wageOf(run, m)} · 건너편 단속의 눈 +1(말투가 들린다)${month(run).cold ? ' · 기력 −1' : ''}` });
    if (!(isYoung(m) && ageOf(m) <= 10) && !m.traits.includes('carried')) o.push({ id: 'signal', label: '밤마다 둑에 나가 신호를 보낸다', sub: '기력 −1 · 다음 달부터 남은 사람이 건너는 밤 강둑 ▼(건너편 손전등 신호)' });
    if (!(isYoung(m) && ageOf(m) <= 10) && !m.traits.includes('carried')) o.push({ id: 'rumor', label: '소문 듣기', sub: '다음 고비(버스 검문) 이야기 · 강 건너 소식' });
    return o;
  }
  const RG = restGain(run, m);
  if (m.hp <= 0) return [{ id: 'rest', label: '숨기·쉬기', sub: `기력이 바닥났다 — 쉬어야 한다 · 기력 +${RG.hp}${RG.note} · 식량이 모자라면 −1` }];
  if (m.griefTurn === run.turn) return [{ id: 'rest', label: '기다린다', sub: `${(m.griefFor || run.flags.lossNames || []).join(', ')}의 소식을 기다린다 — 이달은 다른 명령을 받지 않는다 · 기력 +${RG.hp}${RG.note}` }];
  const small = child && ageOf(m) <= 10; // 10살 이하 아이는 관찰·소문 명령이 없다(숨어 지낸다)
  // 업혀야 하는 사람: 혼자 걸어 나갈 수 없다 — 숨기·쉬기, 업혀서 흩어지기, 업혀서 이동만
  if (m.traits.includes('carried')) {
    const esc = escortFor(run, m);
    out.push({ id: 'rest', label: '숨기·쉬기', sub: `기력 +${RG.hp}${RG.note} · 사기 +1 · 감시 −1 · ${m.name}는 업혀야 한다 — 혼자 걸어 나가는 일(관찰·소문·접촉·일)은 맡기지 않는다` });
    if (loc === 'river' && run.watch.river >= SCATTER_MIN && run.flags.lastScatter !== run.turn - 1) { const c = alive(run).filter(x => x !== m && x.loc === 'river' && x.stats.str >= 4); out.push({ id: 'scatter', label: '업혀서 이웃 마을로 한 달 흩어진다', sub: c.length ? `${c.map(x => x.name).join('·')}${josa(c[c.length - 1].name, '가', '이')} 흩어질 때 업혀 간다(업어 줄 사람이 흩어지지 않으면 대신 숨어 지낸다) · 돈 −1 · 기력 −1` : '업어 줄 사람(체력 4 이상)이 물안에 없다', disabled: !c.length }); }
    if (loc === 'home') out.push({ id: 'move', label: '업혀서 물안으로 이동', sub: esc ? `${J(esc.name, '가', '이')} 업고 간다${esc.loc === 'river' ? '(물안 검문소 앞에서 마중해 업는다)' : ''} · ${run.pass ? '통행증 — 검문소 감시 +0' : '이번 달 도착하는 무리 전체 감시(물안) +1'} · 이동한 달엔 건너기 명단에 들 수 없다` : `업어 줄 사람(체력 4 이상)이 없다 — 그 사람에게 먼저 '물안으로 이동'을 주면 함께 업혀 간다(같은 달에만)`, disabled: !esc });
    return out;
  }
  if (loc === 'river' && !small) out.push({ id: 'observe', label: '강가 관찰', needs: 'night', sub: (() => { const e = m.stats.eye + (m.traits.includes('bright') ? 1 : 0); return `밤 하나를 지켜본다 · 초소 ${e >= 3 ? '셋 다' : '둘'} · 감시 ${e >= 4 ? '+0' : e === 3 ? '+0 (보름이면 +1)' : '+1'}`; })() });
  if (!small) out.push({ id: 'rumor', label: '소문 듣기', sub: loc === 'river' ? '규칙 실마리 또는 사람 단서 — 만난 적 없는 사람 이야기도 들린다 (헛소문 섞임)' : loc === 'far' ? '다음 고비(버스 검문) 이야기' : '강가 사정 · 이웃 이야기' });
  const carried = m.traits.includes('carried');
  if (!child && !carried) out.push({ id: 'work', label: '일', sub: `돈 +${wageOf(run, m)}${m.stats.hand >= 4 ? '(손재주 +1)' : m.stats.hand <= 1 ? '(손재주 −1)' : ''}${m.loc !== 'far' && month(run).wage > 0 ? '(수확철 +1)' : ''}${loc === 'home' ? '' : ' · 감시 +1'}${month(run).cold ? ' · 기력 −1(바깥일)' : ''}` });
  if (loc === 'river' && !child && !m.traits.includes('elder')) out.push({ id: 'smuggle', label: '밀수 짐 나르기', sub: `돈 +${wageOf(run, m, true)} · 감시 +2` });
  if (loc !== 'far' && !child && !carried) out.push({ id: 'prepare', label: '준비', needs: 'item', sub: '물자 하나 (솜옷·흰 천·장대·밧줄·식량) · 건너기에는 다음 달부터 쓴다(건너는 밤은 이달 초 물자로 셈한다)' });
  if (REGIONS[loc].contacts.length && !child) out.push({ id: 'contact', label: '접촉', needs: 'person', sub: `${talkative(m) ? '한 달에 두 사람(말주변) 또는 한 사람에게 단서 둘' : '한 사람 · 단서 하나'} · 만나면 그 사람이 우리 거처를 안다(날은 모른다) · 부탁·흥정 · 수첩에서 '의심'으로 표시한 사람에게 거짓 날짜${loc === 'river' ? ' · 어부를 만나면 다음 달·그다음 달 얼음 상태를 안다' : ''}` });
  out.push({ id: 'rest', label: '숨기·쉬기', sub: `기력 +${RG.hp}${RG.note} · 사기 +1 · 감시 −1(숨기·헛간으로 내려가는 감시는 한 달에 −1까지)${small ? ` · ${ageOf(m)}살 아이는 관찰·소문·일을 맡기지 않는다 — 어른 곁에 숨어 지낸다` : ''}` });
  // 감시가 높을 때의 큰 감소 수단(대가가 있다): 입막음(돈) · 흩어지기(한 달 행동 불가)
  if (loc !== 'far' && !child && run.watch[loc] >= HUSH_MIN) out.push({ id: 'hush', label: '입막음 — 돈을 돌린다', sub: `반장·장터 수다쟁이들에게 담배와 지폐를 돌린다 · 돈 −${HUSH_COST} · 감시(${REGIONS[loc].name}) −2 · 한 달에 한 번${run.money < HUSH_COST ? ` — 돈이 모자란다(가진 돈 ${run.money})` : ''}`, disabled: run.money < HUSH_COST });
  if (loc === 'river' && run.watch.river >= SCATTER_MIN && run.flags.lastScatter !== run.turn - 1) out.push({ id: 'scatter', label: '이웃 마을로 한 달 흩어진다', sub: `물안을 한 달 떠나 품을 팔며 숨는다 · 다음 달엔 다시 흩어질 수 없다 · 이달 다른 명령·건너기 없음 · 돈 −1 · 기력 −1 · 물안에 있는 사람이 모두 흩어지면 감시 −3, 그달은 거처를 아는 사람도 흘릴 것이 없다, 숙소 머문 달 수가 처음부터 · 일부만 흩어지면 감시 −1` });
  if (loc === 'home' && small) { const esc = escortFor(run, m); out.push({ id: 'move', label: '어른 손을 잡고 물안으로 이동', sub: esc ? `${esc.name}의 손을 잡고 간다 · ${run.pass ? '통행증 — 검문소 감시 +0' : '이번 달 도착하는 무리 전체 감시(물안) +1'}` : `${ageOf(m)}살 아이는 혼자 검문소를 지나지 않는다 — 함께 갈 어른에게 먼저 '물안으로 이동'을 준다(같은 달에만)`, disabled: !esc }); }
  else if (loc === 'home') out.push({ id: 'move', label: '물안으로 이동', sub: (run.pass ? '통행증 — 검문소 감시 +0' : '강가 마을로 · 이번 달 도착하는 무리 전체 감시(물안) +1') + ' · 이동한 달엔 건너기 명단에 들 수 없다(다음 달부터) · 물안에 낯선 얼굴(13살 이상) 셋 이상이 머물고 그달 두 사람 이상이 장터에 나가면 감시 +1' });
  return out;
}

// 구성원을 잃었을 때: 남은 사람마다 반응 한 줄, 가장 가까운 사람은 다음 달 명령을 받지 않는다(기다린다)
export function registerLoss(run, lost, where, witnesses = null) {
  if (!lost.length) return;
  // 같은 달에 두 번 잃으면 이름을 모은다("동이가 없는 첫 밤"에 기철이 빠지지 않게)
  const prev = run.flags.lossTurn === run.turn ? (run.flags.lossNames || []) : [];
  run.flags.lossTurn = run.turn;
  run.flags.lossNames = [...new Set([...prev, ...lost.map(m => m.name)])];
  run.losses = run.losses || [];
  run.losses.push({ turn: run.turn, names: lost.map(m => m.name), where });
  const surv = alive(run);
  if (!surv.length) return;
  // 가장 크게 흔들리는 사람은 잃은 곳에 함께 있던 사람 중에서(멀리 있던 사람이 '그 자리를 다시 지나가지' 않게)
  // 잃은 곳에 있던 사람만 장면 문장을 받는다(건너편에 먼저 간 사람은 이 밤을 모른다 — 나중에 소식으로)
  const lostLoc = lost[0].loc;
  const near = surv.filter(s => s.loc === lostLoc);
  const g = mostAttached(run, near.length ? near : surv, lost);
  const names = lost.map(m => m.name).join(', ');
  near.forEach((s, i) => {
    const already = run.cur.lines.some(l => l.tag === 'grief' && l.who === s.name);
    const ctx = { present: near.length - 1, witness: !!(witnesses && witnesses.includes(s.id)) };
    let gt = already ? `${J(s.name, '는', '은')} 이제 아무 말도 하지 않았다.` : griefLine(run, s, lost, i, ctx);
    // 같은 문장을 두 사람이 받지 않게(신발 한 짝을 둘이 줍던 문제) — 이미 쓴 문장이면 다른 반응으로
    // 첫 낱말(이름+조사)을 떼고 비교한다 — '석구는'/'미옥은'처럼 조사가 달라 같은 문장을 못 알아보던 문제
    const norm = t => String(t).replace(/^\S+\s/, '');
    if (run.cur.lines.some(l => l.tag === 'grief' && norm(l.text) === norm(gt))) gt = griefAlt(run, s, lost, i);
    line(run, { who: s, text: gt, d: [chg(run, 'mor', s === g ? -2 : -1, s)], why: i === 0 ? `${names}${josa(lost[lost.length - 1].name, '는', '은')} 돌아오지 않았다 — ${where}` : '', tag: 'grief' });
  });
  const away = surv.filter(s => s.loc !== lostLoc);
  if (away.length) { (run.pendingNews = run.pendingNews || []).push({ to: away.map(s => s.id), names, turn: run.turn }); line(run, { text: `${away.map(s => s.name).join(', ')}${josa(away[away.length - 1].name, '는', '은')} ${REGIONS[away[0].loc].name}에서 밤새 기다렸다. 아무도 오지 않았다 — 무슨 일인지는 아직 모른다.`, d: away.map(s => chg(run, 'mor', -1, s)), why: '소식은 나중에, 말 없이 닿는다', tag: 'grief' }); }
  g.griefTurn = run.turn + 1;
  g.griefFor = [...run.flags.lossNames];
  run.flags.griever = g.id;
  // 업어 줄 사람을 잃었다: 업혀야 하는 사람의 처지가 장면에 남는다
  for (const c of surv.filter(x => x.traits.includes('carried') && x.loc !== 'far')) if (lost.some(l => l.stats.str >= 4) && !surv.some(x => x !== c && x.stats.str >= 4 && x.loc !== 'far')) { line(run, { who: c, text: `${J(c.name, '는', '은')} 이제 업어 줄 등이 없다. 밤새 ${lost.find(l => l.stats.str >= 4).name}의 빈 자리 쪽으로 돌아누워 있었다.`, why: '업어 줄 사람(체력 4 이상)이 없으면 강을 건널 수 없다 — 어부·브로커에게 길을 부탁하면 그들이 업어 준다', tag: 'grief' }); run.flags.noCarrier = { turn: run.turn, id: c.id }; }
}

export function setCommand(run, mid, cmd, arg = null) {
  const m = memberById(run, mid);
  if (!m || m.status !== 'ok') return;
  if (run.plan && run.plan.who.includes(mid) && cmd !== 'cross') run.plan.who = run.plan.who.filter(x => x !== mid);
  m.cmd = cmd; m.arg = arg;
  // 짝(업어 줄 사람·손잡을 어른)의 이동을 지우면 짝 없는 이동도 지운다 — 화면에 알린다
  const off = fixEscorts(run);
  if (off.length) run.flags.escortCancel = off;
}

// ---------- 달 시작 사건(이달 초 일은 보고 전에) ----------
// 처음 떠나는 달: '떠나던 밤'을 명령 해결 전에 보여 준다(보고 뒤에 '이달 초' 사건이 나오던 순서 문제)
export function preMonthEvent(run) {
  if (run.flags.firstMoveTurn != null || run.flags.leaveDone) return null;
  if (!alive(run).some(m => m.loc === 'home' && m.cmd === 'move')) return null;
  run.flags.firstMoveTurn = run.turn; run.flags.leavePre = run.turn;
  run.cur = newReport(run); run.cur.pre = true;
  run.seenEvents.push('leave'); run.pendingEvent = 'leave'; run.eventQueue = [];
  return EVENTS.leave;
}
// ---------- 월말 해결 ----------
export function endMonth(run) {
  const t = run.turn;
  const pre = run.cur && run.cur.pre && run.cur.turn === t ? run.cur : null;
  run.cur = pre || newReport(run); run.cur.pre = false;
  // 건너편에 닿은 사람은 숨어서 기다린다(명령·식량 없음). 남은 사람이 모두 건너거나 6월이 끝나면 '건넌 뒤' 장면으로.
  fixEscorts(run);
  const behindAny = alive(run).some(m => m.loc !== 'far');
  const acts = alive(run).filter(m => m.loc !== 'far' || behindAny).map(m => ({ m, cmd: m.cmd || 'rest', arg: m.arg }));
  const tl = { turn: t, cmds: acts.map(a => ({ who: a.m.name, cmd: a.cmd, arg: a.arg })), results: [], events: run.preEvents || [] };
  run.preEvents = null;
  run.stats.commands += acts.length;
  // 업혀야 하는 사람은 업어 줄 사람(체력 4 이상)이 같은 달에 가거나 이미 물안에 있어야 이동한다
  const strongThere = m => m.stats.str >= 4 && (m.loc === 'river' || acts.some(a => a.m === m && a.cmd === 'move'));
  for (const a of acts) if (a.cmd === 'move' && a.m.traits.includes('carried') && !alive(run).some(x => x !== a.m && strongThere(x))) {
    a.cmd = 'rest'; a.blocked = true;
    line(run, { who: a.m, text: `${J(a.m.name, '는', '은')} 떠나지 못했다.`, why: '업어 줄 사람(체력 4 이상)이 같은 달에 가지 않았다 — 대신 쉬었다' });
  }
  // 업혀 흩어지기: 업어 줄 사람이 같이 흩어지지 않으면 대신 숨어 지낸다
  for (const a of acts) if (a.cmd === 'scatter' && a.m.traits.includes('carried') && !acts.some(b => b.m !== a.m && b.cmd === 'scatter' && b.m.stats.str >= 4)) { a.cmd = 'rest'; a.blocked = true; line(run, { who: a.m, text: `${J(a.m.name, '는', '은')} 흩어지지 못했다.`, why: '업어 줄 사람(체력 4 이상)이 같이 흩어지지 않았다 — 대신 숨어 지냈다' }); }
  // 1) 명령
  for (const a of acts) if (a.cmd !== 'cross') resolve(run, a.m, a.cmd, a.arg);
  // 흩어지기: 물안에 있던 사람이 모두(건너는 사람 없이) 흩어지면 감시 −3 · 그달은 누설 없음 · 숙소 머문 달 수 처음부터
  { const sc = run.cur.scatter || []; const rv = acts.filter(a => a.m.loc === 'river'); if (sc.length) { const all = rv.length && rv.every(a => a.cmd === 'scatter'); run.cur.scatterAll = all; line(run, { text: all ? '물안의 우리 자리는 한 달 비어 있었다. 이웃들은 "떠났나 보다" 했다.' : '몇이 물안을 한 달 떠났다. 남은 사람이 있어 자리는 비지 않았다.', d: [chg(run, 'watch.river', all ? -3 : -1)], why: all ? '모두 흩어진 달 — 감시 −3 · 거처를 아는 사람도 이달은 흘릴 것이 없다 · 같은 숙소 머문 달 수가 처음부터' : '일부만 흩어졌다 — 감시 −1(모두 흩어지면 −3)' }); if (all) run.flags.lodgingTurn = run.turn; } }
  // 관찰은 쌓인다: 강가를 지켜본 밤이 넷째·여덟째·열두째…가 될 때마다 갈대밭의 그림자가 눈에 띈다(눈썰미와 상관없이 감시 +1)
  const o1 = run.stats.observes, o0 = o1 - acts.filter(a => a.cmd === 'observe').length;
  if (Math.floor(o1 / 4) > Math.floor(o0 / 4)) line(run, { text: '강가 갈대밭에 같은 그림자가 자주 보인다는 말이 돈다.', d: [chg(run, 'watch.river', 1)], why: `지금까지 관찰 ${o1}번 — 넷째·여덟째·열두째 관찰마다 눈썰미와 상관없이 감시 +1` });
  if (acts.some(a => a.cmd === 'move') && !at(run, 'home').length && run.flags.leftHomeTurn == null) run.flags.leftHomeTurn = t;
  run.timeline.push(tl);
  return run.cur;
}
// 2) 건너기는 그 달 안의 한 밤 — endMonth 다음, closeMonth 전에 진행한다(crossing.js)
// 3) 월말 정리: 유지비(식량·추위) → 지역 감시
export function closeMonth(run) {
  run.cur.lodging = run.flags.lodging || 'reed';
  if (run.cur.crossing?.dateRec && !run.cur.crossing.dateRecDone) { run.cur.crossing.dateRecDone = true; recordLeak(run, run.cur.crossing.dateRec); }
  upkeep(run);
  drift(run);
  spreadInfo(run);
  const tl = run.timeline[run.timeline.length - 1];
  if (tl) tl.results = run.cur.lines.map(l => l.text);
  for (const m of alive(run)) { m.cmd = null; m.arg = null; }
  return run.cur;
}

function resolve(run, m, cmd, arg) {
  const rng = run.rng;
  const loc = m.loc;
  if (cmd === 'rest') {
    const RG = restGain(run, m);
    const dh = chg(run, 'hp', RG.hp, m);
    // 가만히 있어서 내려가는 감시는 지역마다 한 달에 −1까지(숨기·헛간을 다 합쳐서) — 매달 −3으로 감시를 지우던 문제
    run.cur.calm = run.cur.calm || {};
    const dw = run.cur.calm[loc] ? null : chg(run, `watch.${loc}`, -1);
    if (dw) run.cur.calm[loc] = true;
    line(run, { who: m, text: loc === 'far' ? farRestLine(run, m) : `${J(m.name, '는', '은')} ${loc === 'river' ? lodgingName(run) : REGIONS[loc].hide}에서 숨죽여 지냈다.`, d: [dh, chg(run, 'mor', 1, m), dw], why: [RG.note && dh ? `쉬어서 기력 +${dh.amt}${dh.amt < RG.hp ? '(최대 5)' : ''}${RG.note}` : '', dw ? '움직이지 않으면 사람들 눈에서 멀어진다(가만히 있어 내려가는 감시는 달에 −1까지)' : ''].filter(Boolean).join(' · ') });
    m.restedThisMonth = true;
  } else if (cmd === 'work' || cmd === 'smuggle') {
    const smug = cmd === 'smuggle';
    const w = wageOf(run, m, smug);
    const d = [chg(run, 'money', w)];
    let why = smug ? '밀수 짐은 값이 좋다 — 대신 초소 사람들 눈에 든다' : `${REGIONS[loc].name} 임금 ${REGIONS[loc].wage}` + (m.stats.hand >= 4 ? ' + 손재주' : '') + (loc !== 'far' && month(run).wage > 0 ? ' + 수확철' : loc !== 'far' && month(run).wage < 0 ? ' − 겨울 일거리 적음' : '') + (m.traits.includes('elder') ? ' − 노인' : '') + (m.mor <= 1 ? ' − 사기 낮음' : '');
    if (loc !== 'home') { d.push(chg(run, `watch.${loc}`, smug ? 2 : 1)); why += ' · 얼굴이 알려졌다'; }
    if (month(run).cold) d.push(chg(run, 'hp', -1, m));
    const places = { home: '협동농장', river: smug ? '강가 창고' : '장터', far: '벽돌 공장' };
    line(run, { who: m, text: `${J(m.name, '가', '이')} ${places[loc]}에서 일했다.`, d, why });
  } else if (cmd === 'prepare') {
    const item = arg || 'coat';
    const cost = prepCost(m, item, run);
    if (run.money < cost) { line(run, { who: m, text: `${J(m.name, '는', '은')} ${J(item === 'food' ? '식량' : ITEMS[item].name, '를', '을')} 구하지 못했다.`, why: `돈이 모자랐다(필요 ${cost})` }); return; }
    const d = [chg(run, 'money', -cost)];
    if (item === 'food') d.push(chg(run, 'food', 3)); else d.push(chg(run, `item.${item}`, 1));
    const how = { pole: cost === 0 ? '버드나무를 베어 장대를 깎았다' : '장터에서 장대를 샀다', coat: '헌 솜을 모아 솜옷을 누볐다', cloth: '흰 홑이불을 뜯어 흰 천을 만들었다', rope: '새끼를 꼬고 헌 밧줄을 이어 밧줄을 만들었다', food: '옥수수 가루를 샀다' }[item];
    const dear = m.loc === 'river' && !knowsLocal(run) && (item === 'food' || item === 'coat') ? ' · 물안에 아는 사람이 없어 비싸게 샀다(+1)' : '';
    line(run, { who: m, text: `${J(m.name, '가', '이')} ${how}.`, d, why: (cost === 0 ? '손재주 — 돈 들이지 않고' : m.stats.hand >= 4 ? `손재주 — 값 −1 (${cost})` : `값 ${cost}`) + dear });
    if (item !== 'food') { setup(run, 'gear_' + item, `${m.name}의 ${ITEMS[item].name}`); if (item === 'pole' && !run.cb.gear_pole?.payText) run.flags.poleBy = m.id; }
  } else if (cmd === 'observe') observeCmd(run, m, arg);
  else if (cmd === 'signal') {
    run.flags.signal = run.flags.signal || { turn: run.turn };
    line(run, { who: m, text: `${J(m.name, '는', '은')} 밤마다 건너편 둑 버드나무 밑에 엎드려 ${['강 건너 초소 불빛이 꺼지고 켜지는 때를 손가락으로 셌다', '손전등을 두 번 깜빡이고 오래 기다렸다', '물안 쪽 둑길을 지나는 순찰 불빛을 세었다'][(run.turn + m.name.length) % 3]}.`, d: [chg(run, 'hp', -1, m)], why: '남은 사람이 건너는 밤, 건너편 둑에서 손전등 신호로 둑 상황을 알려 준다(강둑 ▼ — 다음 달부터)' });
  }
  else if (cmd === 'hush') {
    run.cur.hush = run.cur.hush || {};
    if (run.cur.hush[loc]) { line(run, { who: m, text: `${J(m.name, '는', '은')} 이미 돈을 돌린 집들을 피해 조용히 지냈다.`, why: '입막음은 한 달에 한 번 — 대신 쉬었다' }); m.restedThisMonth = true; return; }
    if (run.money < HUSH_COST) { line(run, { who: m, text: `${J(m.name, '는', '은')} 돌릴 돈이 없었다.`, why: `입막음에는 돈 ${HUSH_COST}이 든다` }); return; }
    run.cur.hush[loc] = true;
    line(run, { who: m, text: loc === 'river' ? `${J(m.name, '가', '이')} 장터 반장과 국숫집 단골들에게 담배와 지폐를 돌렸다. "먼 친척이 잠깐 들른 것뿐이오."` : `${J(m.name, '가', '이')} 인민반 반장 부인과 우물가 사람들에게 담배와 지폐를 돌렸다.`, d: [chg(run, 'money', -HUSH_COST), chg(run, `watch.${loc}`, -2)], why: `입막음 — 돈 ${HUSH_COST}으로 감시 −2(한 달에 한 번) · 받은 사람들은 이제 우리 사정을 짐작한다` });
  } else if (cmd === 'scatter') {
    run.flags.lastScatter = run.turn; // 두 달 잇따라 흩어질 수는 없다(돌아와 다시 자리를 잡아야 한다 — '모두 흩어지기'가 늘 정답이던 문제)
    run.cur.scatter = run.cur.scatter || [];
    run.cur.scatter.push(m.id);
    line(run, { who: m, text: `${J(m.name, '는', '은')} ${['아랫마을 벽돌 굽는 집', '강 하류 염전 마을', '윗마을 감자 창고'][(run.turn + m.name.length) % 3]}에서 한 달 품을 팔며 숨었다.`, d: [chg(run, 'money', -1), chg(run, 'hp', -1, m)], why: '흩어진 한 달 — 물안 사람들 눈에서 사라진다(감시는 달 끝에 셈한다)' });
  }
  else if (cmd === 'rumor') rumorCmd(run, m);
  else if (cmd === 'contact') contactCmd(run, m, arg);
  else if (cmd === 'move') {
    m.loc = 'river'; m.arrivedTurn = run.turn;
    if (run.flags.firstMoveTurn == null) run.flags.firstMoveTurn = run.turn;
  // 어른 없이 혼자 움직이는 아이(13살 이하)는 검문소에서 눈에 띈다
  // 혼자 검문소를 지나는 노인·아이: 판정이 있는 한 장면(월말 보고 뒤 '혼자 선 줄')
  if ((isYoung(m) || isElder(m)) && !run.pass && !alive(run).some(x => x !== m && x.cmd === 'move' && (isElder(m) || !isYoung(x)))) run.flags.aloneCk = { turn: run.turn, id: m.id };
    if (run.flags.firstArriveTurn == null) { run.flags.firstArriveTurn = run.turn; const K = run.keyPath, tx = `"${POSTS[K.post].name} 둑 아래 갈대 수로로 들어가는 숨은 길이 있대. 그 길을 아는 건 ${PEOPLE[K.holders[0]].name} 아니면 ${PEOPLE[K.holders[1]].name}뿐이라더라." — 검문소 앞 짐꾼`; news(run, { kind: 'rumor', text: tx }); run.rumors.push({ turn: run.turn, text: tx, kind: 'public' }); }
    if (!run.pass) run.arrivals = (run.arrivals || 0) + 1;
    const carrierM = m.traits.includes('carried') ? run.members.filter(x => x !== m && x.status === 'ok' && x.stats.str >= 4 && (x.loc === 'river' || x.cmd === 'move')).sort((a, b) => b.stats.str - a.stats.str)[0] : null;
    line(run, { who: m, text: carrierM ? `${J(m.name, '가', '이')} 물안에 닿았다 — 검문소 앞에서 ${J(carrierM.name, '가', '이')} 업어 들였다.` : `${J(m.name, '가', '이')} 물안에 닿았다.`, why: run.pass ? '통행증이 있어 검문소를 그냥 지났다' : (carrierM ? '업혀야 하는 사람은 업어 줄 사람(체력 4 이상)이 있어야 옮길 수 있다' : '') });
    if (run.pass) payoff(run, 'chief', '정 반장의 통행증으로 검문소를 그냥 지났다');
    const left = at(run, 'home').filter(x => x.cmd !== 'move');
    if (left.length && !run.flags.firstLeft) { run.flags.firstLeft = m.name; setup(run, 'first', `${J(m.name, '가', '이')} 먼저 물안으로 갔다`); }
  }
}

// 건너편에서 숨어 지내는 달의 한 줄(달마다 다르게 · 혼자/여럿)
function farRestLine(run, m) {
  const f = alive(run).filter(x => x.loc === 'far'), behind = alive(run).filter(x => x.loc !== 'far');
  const bn = behind.map(x => x.name).join(', '), hide = farHideName(run), one = f.length === 1;
  const pool = [
    `${J(m.name, '는', '은')} ${hide}에서 낮에는 숨고 밤에만 물을 길었다.`,
    `${J(m.name, '는', '은')} ${hide} 판자 틈으로 강 쪽을 보며 ${bn}의 이름을 속으로 불렀다.`,
    one ? `${J(m.name, '는', '은')} ${hide}에서 혼자 옥수숫대를 깔고 잤다. 발소리가 날 때마다 숨을 참았다.` : `${J(m.name, '는', '은')} ${hide}에서 ${(() => { const o = alive(run).filter(x => x.loc === 'far' && x !== m); return o.length ? o.map(x => x.name).join(', ') + josa(o[o.length - 1].name, '와', '과') : '옥수숫대 더미와'; })()} 등을 붙이고 잤다. 발소리가 날 때마다 서로 손을 잡았다.`,
    `${J(m.name, '는', '은')} ${hide} 주인 아낙이 두고 간 식은 감자를 먹었다.`,
    isYoung(m) && ageOf(m) <= 10 ? `${J(m.name, '는', '은')} ${hide} 구석에서 손가락으로 흙바닥에 집을 그렸다.` : `${J(m.name, '는', '은')} 장날마다 ${hide} 밖 길에서 물안 말투가 들리는지 귀를 기울였다.`,
  ];
  return pool[(run.turn * 3 + f.indexOf(m) + (run.seed >>> 2)) % pool.length];
}
function observeCmd(run, m, arg) {
  const nights = run.nights[run.turn];
  const nightIdx = arg && typeof arg === 'object' ? arg.night : arg;
  const ni = nightIdx == null ? informativeNight(run.records, nights, run.rules.kinds) : nightIdx;
  const rec = observe(run.rng, run.rules, run.turn, ni, nights[ni], m, run.recSeq++, arg && typeof arg === 'object' ? arg.posts : null);
  run.records.push(rec);
  run.stats.observes++;
  const eye = m.stats.eye + (m.traits.includes('bright') ? 1 : 0);
  const spotted = eye <= 2 || (eye === 3 && nights[ni].moon);
  const d = [spotted ? chg(run, 'watch.river', 1) : null];
  const seen = Object.entries(rec.posts).map(([p, s]) => `${POSTS[p].name} ${STATE_WORD[s]}`).join(' / ');
  line(run, { who: m, text: `${J(m.name, '가', '이')} ${J(nightLabel(run.turn, nights[ni]), '를', '을')} 갈대 속에서 지켜봤다.`, d, why: spotted ? (eye <= 2 ? '눈썰미 2 이하 — 갈대 밖으로 머리를 내밀었다' : '보름 순찰조가 둑을 지나갔다') : '눈썰미가 좋아 들키지 않았다', tag: 'record' });
  news(run, { kind: 'record', id: rec.id, text: `관찰 기록 #${rec.id}: ${seen}`, rel: rec.rel, moon: rec.moon });
}

const HOME_RUMORS = [
  { key: 'moon', text: '"보름엔 순찰조가 둑을 걸어 다닌다더라." — 우물가 이야기', public: true },
  { key: 'slush', text: '"십일월 살얼음은 개도 안 받친다." — 대장간 노인', public: true },
  { key: 'stranger', text: '"물안에선 낯선 얼굴이 사흘이면 소문난다. 장터에 오래 서 있지 마라." — 장사꾼', public: true },
  { key: 'gear', text: '"얼음 갈라지면 장대를 가로로 걸쳐라. 장대가 사람을 살린다." — 소달구지꾼', public: true },
];
// 한 사람에 대한 장터 소문 하나(그 사람 단서 줄에서 — 해명·따뜻한 단서는 직접 만나야 듣는다)
export function rumorAbout(run, pid, by = null) {
  const p = run.people[pid]; const i = p.queue.findIndex(c => c.kind !== 'explain' && c.kind !== 'warm'); if (i < 0) return null;
  const c = p.queue.splice(i, 1)[0]; const clue = { kind: c.kind, key: c.key, text: clueText(c, by || '장터 사람'), turn: run.turn, by: by ? `${by}의 말` : '장터 소문', source: 'rumor' };
  p.clues.push(clue); news(run, { kind: 'clue', pid, text: `${PEOPLE[pid].name}에 대한 ${by ? `${by}의 말` : '장터 소문'}: ${clue.text}` }); return clue;
}
function rumorCmd(run, m) {
  const rng = run.rng;
  const extra = m.traits.includes('accent') || m.stats.talk >= 4;
  const tries = extra ? 2 : 1;
  for (let k = 0; k < tries; k++) {
    if (m.loc === 'home') {
      // 같은 소문은 두 번 나오지 않는다(들은 건 다 들었으면 '새로 들은 이야기는 없었다')
      const r = HOME_RUMORS.find(h => !run.hinted[h.key]);
      if (r && rng() < 0.65) { run.hinted[r.key] = true; run.rumors.push({ turn: run.turn, text: r.text, kind: 'public' }); news(run, { kind: 'rumor', text: r.text }); }
      else { const c = rumorClue(run, rng); if (c && PEOPLE[c.pid].region === 'home') news(run, { kind: 'clue', pid: c.pid, text: `${PEOPLE[c.pid].name}: ${c.clue.text}` }); else if (r) { run.hinted[r.key] = true; run.rumors.push({ turn: run.turn, text: r.text, kind: 'public' }); news(run, { kind: 'rumor', text: r.text }); } else news(run, { kind: 'rumor', text: '새로 들은 이야기는 없었다.' }); }
    } else if (m.loc === 'river') {
      const r = rng();
      if (r < 0.45) {
        const kinds = run.rules.kinds.filter(x => !run.hinted[x]);
        if (!kinds.length) { const c = rumorClue(run, rng); if (c) news(run, { kind: 'clue', pid: c.pid, text: `${PEOPLE[c.pid].name}에 대한 소문: ${c.clue.text}` }); else news(run, { kind: 'rumor', text: '새로 들은 이야기는 없었다.' }); continue; }
        const kind = pick(rng, kinds);
        run.hinted[kind] = true;
        const innocents = ['han', 'sunduk', 'ferry', 'guard', 'oki'].filter(p => !run.people[p].informant);
        const src = rng() < 0.5 && innocents.length ? PEOPLE[pick(rng, innocents)].name : '장터 사람들';
        const text = `"${ruleHint(rng, run.rules, kind)}" — ${src}`;
        run.rumors.push({ turn: run.turn, text, kind: 'hint', rule: kind, true: true });
        news(run, { kind: 'rumor', text });
      } else if (r < 0.75) {
        // 인물 단서 풀: 만난 적 없는 물안 사람 이야기를 먼저(못 만나는 사람도 소문으로는 들린다)
        const unmet = ['han', 'sunduk', 'ferry', 'guard', 'oki'].filter(x => !(run.people[x].met > 0) && run.people[x].queue.some(c => c.kind !== 'explain' && c.kind !== 'warm'));
        if (unmet.length && rng() < 0.6) { rumorAbout(run, pick(rng, unmet)); continue; }
        const c = rumorClue(run, rng);
        if (c) news(run, { kind: 'clue', pid: c.pid, text: `${PEOPLE[c.pid].name}에 대한 소문: ${c.clue.text}` });
        else news(run, { kind: 'rumor', text: '새로 들은 이야기는 없었다.' });
      } else {
        // 헛소문 — 밀고자가 퍼뜨린 경우가 많다
        const infRiver = run.informants.filter(p => PEOPLE[p].region === 'river');
        const fromInf = infRiver.length && rng() < 0.7;
        if (rng() < 0.25) { const tx = '"도시로 가는 첫차는 붐벼서 검문이 짧다더라." — 장터 사람들'; run.flags.busTip = true; learn(run, 'busTip', [m.id]); news(run, { kind: 'rumor', text: tx }); if (!run.rumors.some(x => x.text === tx)) run.rumors.push({ turn: run.turn, text: tx, kind: 'public' }); continue; }
        const fs = Object.keys(FEATURES).filter(f => f !== run.rules.gap?.f);
        const ps = [0, 1, 2].filter(p => p !== run.rules.gap?.p);
        const f = pick(rng, fs), p = pick(rng, ps);
        const src = fromInf ? PEOPLE[pick(rng, infRiver)].name : '장터 사람들';
        const text = `"${FEATURES[f].name}엔 ${POSTS[p].name}(${POSTS[p].place})가 빈대." — ${src}`;
        run.rumors.push({ turn: run.turn, text, kind: 'hint', rule: 'gap', true: false, f, p, from: fromInf ? src : null });
        news(run, { kind: 'rumor', text });
      }
    } else {
      const lines = ['"도시로 가는 버스엔 중간에 사람이 올라탄다. 눈 뜬 사람에게 말을 건다."', '"첫차는 붐벼서 검문이 짧다더라."', '"말투가 다르면 말하지 마라. 고개만 끄덕여."'];
      const tx = lines[(run.turn + k) % lines.length];
      run.flags.busTip = true; learn(run, 'busTip', [m.id]);
      news(run, { kind: 'rumor', text: tx });
      if (!run.rumors.some(x => x.text === tx)) run.rumors.push({ turn: run.turn, text: tx, kind: 'public' });
    }
  }
  line(run, { who: m, text: `${J(m.name, '가', '이')} ${m.loc === 'river' ? '장터 국숫집' : m.loc === 'home' ? '우물가' : '공장 식당'}에서 귀를 열어 두었다.`, why: extra ? `${m.traits.includes('accent') ? '방언이 안 나와' : '말주변이 좋아'} 이야기 둘` : '', tag: 'rumor' });
}

export const talkative = m => m.stats.talk >= 4 || m.traits.includes('accent');
// 접촉 한 번에 누구에게 무엇을 묻는가 — 카드 표시(main.js argLabel)와 실제 해결(contactCmd)이 같은 소스.
// 부탁·순찰 시간·숨은 길·거짓 날짜는 첫 사람에게만. 둘째 사람(말주변)은 만나서 단서 하나.
export const ASK_NAME = { req: '부탁', patrol: '순찰 시간', path: '숨은 길', decoy: '거짓 날짜' };
export function contactAsks(arg) {
  const pid = arg?.pid || arg; if (!pid) return [];
  const ask = arg?.req ? 'req' : arg?.decoy ? 'decoy' : arg?.path ? 'path' : arg?.patrol ? 'patrol' : null;
  const out = [{ pid, ask }];
  if (arg?.pid2 && arg.pid2 !== pid) out.push({ pid: arg.pid2, ask: null });
  return out;
}
// 순찰 시간 주장: 실제로 값을 말한 사람만(모른다고 한 사람은 주장이 아니다) — 모순 판정은 값이 있는 쌍끼리만
export const patrolClaims = (run, beforeTurn = Infinity) => (run.patrolAsks || []).filter(a => a.said && a.turn < beforeTurn);
function contactCmd(run, m, arg) {
  const pid = arg?.pid || arg;
  const req = arg?.req || null;
  const pid2 = talkative(m) && arg?.pid2 && arg.pid2 !== pid ? arg.pid2 : null;
  const asks = contactAsks(pid2 ? arg : { ...(typeof arg === 'object' ? arg : { pid }), pid2: null });
  for (const [k, id] of [[0, pid], [1, pid2]]) {
    if (!id) continue;
    const ask = asks[k]?.ask || null;
    const P = PEOPLE[id];
    const p = run.people[id];
    run.stats.contacts++;
    const got = meet(run, id, m, pid2 ? 1 : null);
    const d = [];
    let why = '';
    for (const c of got) news(run, { kind: 'clue', pid: id, text: `${P.name}: ${c.text}` });
    if (P.region === 'river' && m.stats.calm <= 1) { d.push(chg(run, 'watch.river', 1)); why = '침착하지 못해 말이 길어졌다'; }
    if (ask === 'decoy') {
      p.decoy = run.turn; p.decoyPost = arg.dpost ?? (run.rules.guardPost + 1) % 3; p.decoyDone = false; p.decoyDay = arg.dday != null ? run.nights[run.turn + 1]?.[arg.dday]?.day ?? null : null;
      setup(run, 'decoy', `${P.name}에게 "${POSTS[p.decoyPost].name}로 간다"는 거짓 날짜를 흘렸다`);
      const hostWarn = hostOf(run) === id ? ` — 단 ${J(P.name, '는', '은')} 숙소 주인이라 우리 준비를 직접 본다: 숙소를 옮기지 않으면 거짓 날짜가 먹히지 않는다` : '';
      line(run, { who: m, text: `${J(m.name, '가', '이')} ${P.name}에게 "다음 달 ${p.decoyDay ? `${p.decoyDay}일 밤에` : '그믐에'} ${POSTS[p.decoyPost].name}(${POSTS[p.decoyPost].place}) 쪽으로 간다"고 흘렸다.`, d, why: `역이용: ${J(P.name, '가', '이')} 밀고자라면 이달·다음 달 매복은 ${POSTS[p.decoyPost].name}로 간다 — 그 밖의 초소로 건너면 그 밤 경비가 준다(▼▼) · 그 거짓 밤이 지나면 군 사무소는 그의 말을 버린다(감시 −3 · 남은 달 둑 경비 느슨 · 버스 검문 명단에서 우리가 빠짐) · 밀고자가 아니라면 거짓말을 눈치채고 마음을 닫는다(도움·정보를 잃는다)${hostWarn}`, tag: 'contact' });
    } else line(run, { who: m, text: `${J(m.name, '가', '이')} ${J(P.name, '를', '을')} 만났다.`, d, why: why || (pid2 ? '말주변 — 한 달에 두 사람' : got.length > 1 ? '말주변 — 단서 둘' : ''), tag: 'contact' });
    if (id === 'ferry') { const t = run.turn; const ok = [t + 1, t + 2].filter(x => x <= LAST_TURN); for (const x of ok) iceTold(run, x, 'ferry'); if (ok.length) { const tx = `${ok.map(x => `${MONTHS[x].num}월: ${iceTalk(run, x, true).replace(/^"(다음 달엔|그 뒤엔) /, '"')}`).join(' ')} — 늙은 어부(앞으로 두 달)`; news(run, { kind: 'rumor', text: tx }); run.rumors.push({ turn: t, text: tx, kind: 'public' }); } if (run.flags.songKnown && run.cb.song && !run.cb.song.payText) payoff(run, 'song', '어부가 그 노래를 기억하고 있었다 — "솔골 사람들"이라며 얼음 이야기를 해 주었다'); }
    if (ask === 'path' && p.offended == null && run.keyPath?.holders.includes(id) && !run.flags.pathFrom) {
      run.flags.pathFrom = id; run.flags.pathPost = run.keyPath.post; p.told = true;
      const P2 = POSTS[run.keyPath.post];
      line(run, { who: m, text: `${J(P.name, '가', '이')} 낮게 말했다. "${P2.name} 둑 아래, 갈대가 꺾인 데로 들어가면 수로가 있어. 탐조등이 거기까진 안 닿아. 건너가면 버스는 둘째 정류장에서 내려 — 검문은 셋째에서 해."`, why: `숨은 길: ${P2.name}(${P2.place})로 건너면 강둑·물 위험 ▼, 건너편 버스 검문 ▼ — 대신 ${J(P.name, '는', '은')} 우리 길을 안다(밀고자라면 그 길과 정류장에 경비를 세운다)`, tag: 'contact' });
      news(run, { kind: 'clue', pid: id, text: `${P.name}: ${P2.name} 둑 아래 숨은 길(갈대 수로)을 알려 주었다` });
    }
    if ((ask === 'patrol' || ask === 'path') && p.offended != null) {
      line(run, { who: m, text: `${J(P.name, '는', '은')} 우리 쪽을 보지도 않았다. "할 말 없소."`, why: `거짓 날짜를 눈치챈 뒤로 ${J(P.name, '는', '은')} 마음을 닫았다`, tag: 'contact' });
    } else if (ask === 'patrol' && run.patrol && run.turn >= run.patrol.turn - 1 && run.patrol.holders && !run.patrol.holders.includes(id)) {
      (run.patrolAsks = run.patrolAsks || []).push({ pid: id, turn: run.turn, said: null });
      line(run, { who: m, text: `${J(P.name, '가', '이')} 고개를 저었다. "${id === 'oki' ? '나는 달걀 파는 사람이에요. 초소 일은 몰라요.' : id === 'ferry' ? '나는 강만 봐. 사람 다니는 시간은 몰라.' : '그건 나도 몰라. 초소 사람들하고 밥 먹는 사이가 아니라서.'}"`, why: `${J(P.name, '는', '은')} 새 순찰 시간을 모른다 — 아는 사람은 따로 있다(수첩 › 소문의 '교대' 줄) · 그래도 물어 온 걸로 우리가 곧 건넌다는 걸 짐작한다(물은 이달과 다음 달엔 날을 아는 사람)`, tag: 'contact' });
      news(run, { kind: 'clue', pid: id, text: `${P.name}: 새 순찰 시간은 모른다고 했다` });
    } else if (ask === 'patrol' && run.patrol && run.turn >= run.patrol.turn - 1) {
      const said = p.informant ? run.patrol.lie : run.patrol.truth;
      run.patrolTold = { pid: id, turn: run.turn, said }; p.told = true;
      (run.patrolAsks = run.patrolAsks || []).push({ pid: id, turn: run.turn, said });
      line(run, { who: m, text: `${J(P.name, '가', '이')} 목소리를 낮췄다. "새 교대는 둑 순찰이 ${said}${josa(said, '야', '이야')}."`, why: `새 교대 순찰 시간 — 다음 달 건너기 계획부터 쓴다 · ${J(P.name, '는', '은')} 우리가 곧 건넌다는 걸 짐작한다(물은 달과 그다음 달엔 날을 아는 사람 — 밀고자라면 거짓 시간을 주고 그 밤을 알린다)`, tag: 'contact' });
      const tx = `"교대 순찰: ${said}" — ${P.name}(${MONTHS[run.turn].num}월)`; run.rumors.push({ turn: run.turn, text: tx, kind: 'patrol', pid: id, said }); news(run, { kind: 'rumor', text: tx });
      // 값을 말한 사람끼리만 비교한다(모른다고 한 사람은 비교하지 않는다) — 같은 상대와는 한 번만
      for (const o of [...new Set(patrolClaims(run).filter(a => a.pid !== id && a.said !== said).map(a => a.pid))]) news(run, { kind: 'clue', pid: id, text: `${P.name}${josa(P.name, '와', '과')} ${PEOPLE[o].name}의 순찰 시간이 다르다 — 둘 중 하나는 거짓이다` });
      for (const o of [...new Set(patrolClaims(run).filter(a => a.pid !== id && a.said === said).map(a => a.pid))]) news(run, { kind: 'clue', pid: id, text: `${P.name}${josa(P.name, '와', '과')} ${PEOPLE[o].name}의 순찰 시간이 같다` });
    }
    // 다른 사람 입으로: 물안 사람을 만나면 가끔 우리가 만나지 않은 물안 사람 이야기를 한다(못 만나는 사람에게도 단서가 닿는 길)
    if (P.region === 'river' && run.rng() < 0.35) { const un = ['han', 'sunduk', 'ferry', 'guard', 'oki'].filter(x => x !== id && !(run.people[x].met > 0) && run.people[x].queue.some(c => c.kind !== 'explain' && c.kind !== 'warm')); if (un.length) rumorAbout(run, un[Math.floor(run.rng() * un.length)], P.name); }
    if (giftReady(run, id)) giveGift(run, m, id);
    if (ask === 'req') requestService(run, m, id);
  }
}
// 믿을 만한 사람의 도움(의심이 풀린 사람을 만나면 한 번)
function giveGift(run, m, pid) {
  const p = run.people[pid], G = GIFTS[pid];
  p.gift = run.turn;
  const d = [];
  let text = G.text; if (pid === 'ferry' && !['slush', 'thick', 'soft'].includes(MONTHS[Math.min(run.turn, LAST_TURN)].ice)) text = '늙은 어부가 강을 보며 말했다. "이제 얼음은 없어. 물은 바람 잘 때, 새벽 물때에 건너. 여울 돌은 이끼 없는 쪽을 디뎌." — 어느 곳에서 건너든 덜 위험하다.';
  let why = `${PEOPLE[pid].name}의 도움 — 도움을 줬다고 믿을 만한 사람이라는 뜻은 아니다(수첩의 단서를 보라)`;
  if (p.informant) p.told = true;
  if (pid === 'daebok') d.push(chg(run, 'food', 2));
  if (pid === 'han') { run.flags.giftHan = true; learn(run, 'giftHan', [m.id]); }
  if (pid === 'sunduk') { run.items.clothes = (run.items.clothes || 0) + 1; d.push({ key: 'item.clothes', label: '건너편 옷', amt: 1 }); }
  if (pid === 'ferry') run.flags.ferryTip = true;
  if (pid === 'oki') { run.flags.okiAddr = true; learn(run, 'okiAddr', [m.id]); }
  if (pid === 'guard') {
    const r = run.rules;
    const tip = r.surge ? `${FEATURES[r.surge.f].name}엔 ${POSTS[r.surge.p].name}(${POSTS[r.surge.p].place})에 둘이 서.` : r.dog ? `${POSTS[r.dog.p].name}(${POSTS[r.dog.p].place}) 개는 ${FEATURES[r.dog.f].name}엔 안에 들여놔.` : `${FEATURES[r.gap.f].name}엔 ${POSTS[r.gap.p].name}가 비어.`;
    const tip2 = r.cairn ? ` 교대 순찰은 ${FEATURES[r.cairn.f].name}에 ${POSTS[r.cairn.p].name} 둑까지 돌고.` : '';
    text = `젊은 경비병이 담배를 받으며 낮게 말했다. "${tip}${tip2}"`;
    run.rumors.push({ turn: run.turn, text: `"${tip}${tip2}" — 젊은 경비병(교대 시간)`, kind: 'hint', rule: r.surge ? 'surge' : r.dog ? 'dog' : 'gap', true: true });
    run.flags.guardTip = true;
  }
  setup(run, 'gift_' + pid, `${PEOPLE[pid].name}: ${G.name}`);
  news(run, { kind: 'clue', pid, text: `${PEOPLE[pid].name}의 도움 — ${G.name}` });
  line(run, { who: m, text, d, why, tag: 'gift' });
  if (pid === 'daebok' || pid === 'guard') payoff(run, 'gift_' + pid, pid === 'guard' ? '교대 시간을 수첩에 적었다 — 증원과 순찰 규칙' : '언 감자로 한 달을 났다');
}

// 부탁(서비스): 상대가 우리 사정을 알게 된다(told)
export function serviceAvail(run, pid) {
  const P = PEOPLE[pid], p = run.people[pid];
  if (pid === 'chief') {
    const best = [...run.members].filter(m => m.status === 'ok' && m.loc === 'home').map(m => ({ m, s: m.stats.talk + m.stats.calm + (run.flags.chiefTold ? 2 : 0) })).sort((a, b) => b.s - a.s)[0];
    const cond = `말주변 + 침착 ≥ 7이면 된다${run.flags.chiefTold ? '(사정을 털어놓아 +2)' : ' · 반장에게 사정을 털어놓으면 +2'}${best ? ` · 지금 가장 높은 사람: ${best.m.name} ${best.s}` : ''}`;
    if (run.pass) return { ok: false, why: '통행증을 받았다' };
    if (p.used && !(p.passFailed && run.flags.chiefTold && !p.passRetry)) return { ok: false, why: p.passFailed ? '한 번 거절당했다 — 사정을 털어놓으면 한 번 더 부탁할 수 있다' : '이미 부탁했다' };
    return { ok: true, price: 0, cond };
  }
  if (p.used) return { ok: false, why: '이미 부탁했다' };
  const price = (pid === 'ferry' && run.flags.songKnown) ? 0 : (P.price || 0);
  if (['bribe'].includes(P.service) && run.money < price) return { ok: false, why: `돈 ${price} 필요`, price };
  return { ok: true, price, payNow: ['bribe'].includes(P.service), later: ['broker', 'guide'].includes(P.service) };
}
function requestService(run, m, pid) {
  const P = PEOPLE[pid], p = run.people[pid];
  const av = serviceAvail(run, pid);
  if (!av.ok) { line(run, { who: m, text: `${P.name}에게 부탁하지 못했다.`, why: av.why }); return; }
  p.used = true; p.told = true;
  const d = [];
  if (P.service === 'hens') {
    run.flags.hens = true; run.flags.hensTurn = run.turn;
    setup(run, 'hens', '대복 아저씨에게 닭과 집을 맡겼다');
    if (p.informant) { run.flags.hensBetray = true; }
    line(run, { who: m, text: '대복 아저씨에게 닭 다섯 마리와 열쇠를 맡겼다. "걱정 마." 그가 웃었다.', why: '떠난다는 걸 그가 알게 됐다' });
  } else if (P.service === 'pass') {
    const score = m.stats.talk + m.stats.calm + (run.flags.chiefTold ? 2 : 0);
    if (score >= 7) { run.pass = true; d.push(chg(run, 'watch.home', -1)); setup(run, 'chief', '정 반장에게 통행증을 부탁했다'); line(run, { who: m, text: '정 반장이 아무것도 묻지 않고 통행증에 도장을 찍었다.', d, why: `말주변 ${m.stats.talk} + 침착 ${m.stats.calm}${run.flags.chiefTold ? ' + 사정을 털어놓았다' : ''} ≥ 7` }); }
    else { if (p.passFailed) p.passRetry = true; p.passFailed = true; d.push(chg(run, 'watch.home', 2)); line(run, { who: m, text: '정 반장이 장부에 무언가를 적었다. "다음에 와."', d, why: `말주변 ${m.stats.talk} + 침착 ${m.stats.calm} < 7 — 말이 막혔다` }); }
  } else if (P.service === 'broker') {
    run.flags.broker = pid;
    line(run, { who: m, text: `${P.name}${josa(P.name, '와', '과')} 길값을 정했다: 지폐 ${P.price}장, 건너는 달에.`, why: `${J(P.name, '는', '은')} 이제 우리가 건너려 한다는 걸 안다` });
  } else if (P.service === 'guide') {
    run.flags.guide = true;
    line(run, { who: m, text: `늙은 어부가 얼음길을 안내하기로 했다.${run.flags.songKnown ? ' 값은 받지 않겠다고 했다.' : ''}`, why: run.flags.songKnown ? '옛 노래를 알아본 그가 값을 받지 않았다' : '건너는 달에 지폐 2장' });
    if (run.flags.songKnown) payoff(run, 'song', '어부가 노래를 기억하고 값을 받지 않았다');
  } else if (P.service === 'bribe') {
    d.push(chg(run, 'money', -av.price));
    run.flags.bribed = true;
    setup(run, 'bribe', '젊은 경비병에게 돈을 쥐여 줬다');
    line(run, { who: m, text: `젊은 경비병이 지폐를 받았다. "나는 ${POSTS[run.rules.guardPost].name}에 선다. 그 밤만 말해."`, d, why: `${POSTS[run.rules.guardPost].name}(${POSTS[run.rules.guardPost].place})을 고르면 그가 등을 돌린다` });
    run.flags.guardPostKnown = true;
  } else if (P.service === 'bus') {
    run.flags.busTip = true; learn(run, 'busTip', [m.id]);
    setup(run, 'bus_oki', '옥이에게 건너편 버스 사정을 물었다');
    line(run, { who: m, text: '옥이가 목소리를 낮췄다. "언니 말이, 첫차는 다섯 시 사십 분. 붐벼서 검문이 짧대요."', why: '옥이는 이제 우리가 강을 건너려 한다는 걸 안다(날은 모른다)' });
  }
}

function upkeep(run) {
  // 건너편에서 기다리는 사람들: 먹을 것은 돈으로(남은 사람이 있는 달만 — 다 건너면 건넌 뒤 장면으로 넘어간다)
  // 건너편에서 기다리는 사람들: 강 이쪽 지갑을 쓰지 않는다(연락도 못 하는 사이) — 숨은 집 주인의 밭일을 거들고 먹는다
  { const fm = alive(run).filter(m => m.loc === 'far' && m.crossedTurn !== run.turn); if (fm.length && alive(run).some(m => m.loc !== 'far')) line(run, { text: `건너편: ${fm.map(m => m.name).join(', ')}${josa(fm[fm.length - 1].name, '는', '은')} ${farHideName(run)} 주인 아낙의 밭일을 거들고 옥수수 가루를 얻었다.`, why: '건너편에서 기다리는 달의 먹을 것 — 강 이쪽 돈은 건드리지 않는다(돈은 강 이쪽에 있다 · 다시 만나면 합친다)' }); }
  const ms = alive(run).filter(m => m.loc !== 'far');
  if (!ms.length) return;
  const need = Math.ceil(ms.length / 2);
  // 식량이 모자라면 쉬는 사람이라도 장에는 간다(돈이 있으면 자동으로 산다 — 기력 0·식량 0의 악순환을 끊는다)
  if (run.food < need) {
    const buyer = ms.find(m => m.loc === 'river') || ms[0];
    const price = prepCost(buyer, 'food', run);
    let bought = 0;
    while (run.food + bought * 3 < need && run.money >= price * (bought + 1)) bought++;
    if (bought) line(run, { text: `식량이 모자라 장에서 옥수수 가루 ${bought === 1 ? '한 자루' : '두 자루'}를 샀다.`, d: [chg(run, 'money', -price * bought), chg(run, 'food', 3 * bought)], why: `한 달 식량 ${need}인데 ${run.food - 3 * bought}뿐 — 쉬는 사람도 장은 본다(자루당 ${price})` });
  }
  const had = run.food;
  const d = [chg(run, 'food', -Math.min(need, had))];
  line(run, { text: `무리가 한 달을 먹었다.`, d, why: `${ms.length}명 → 식량 ${need}${had < need ? ` (남은 것 ${had}뿐)` : ''}` });
  if (had < need) {
    const dd = ms.map(m => chg(run, 'hp', -1, m));
    line(run, { text: '식량이 떨어졌다. 모두 허기진 채 잠들었다.', d: dd, why: `식량 ${had} < 필요 ${need}` });
  }
  // 물안 숙소: 값·따뜻함·누가 아는가
  const rv = ms.filter(m => m.loc === 'river' && m.arrivedTurn !== run.turn && !(run.cur.scatter || []).includes(m.id)); // 이달 말에 닿은 사람은 숙소 정산을 다음 달부터(숙소는 첫 밤에 고른다)
  if (rv.length) {
    let L = run.flags.lodging || 'reed';
    const cost = L === 'inn' ? Math.ceil(rv.length / 2) : L === 'oki' ? 1 : 0;
    if (cost && run.money < cost) { line(run, { text: `${LODGING[L].name} 값을 낼 돈이 없어 갈대밭 움막으로 옮겼다.`, why: `돈 ${run.money} < ${cost}` }); setLodging(run, 'reed'); L = 'reed'; }
    else if (cost) line(run, { text: `${LODGING[L].name}에서 한 달을 지냈다.`, d: [chg(run, 'money', -cost), L === 'oki' && !run.cur.calm?.river ? ((run.cur.calm = run.cur.calm || {}).river = true, chg(run, 'watch.river', -1)) : null, L === 'inn' && run.flags.innEnter ? chg(run, 'watch.river', 1) : null], why: L === 'inn' ? `여관값(두 사람에 1)${run.flags.innEnter ? ' · 여관 장부에 이름이 올랐다' : ''}` : '헛간 값 · 장터에서 얼굴이 사라졌다 — 대신 옥이가 우리 준비를 본다' });
    run.flags.innEnter = false;
    // 오래 머문 값: 같은 곳에 석 달이 넘으면 이웃 눈이 쌓인다(헛간은 주인 부담 — 값이 오른다). 숙소를 옮기면 처음부터.
    const stayM = run.turn - (run.flags.lodgingTurn ?? run.turn);
    if (stayM >= 3 && L !== 'reed' && rv.some(m => m.arrivedTurn !== run.turn)) {
      const cw = monthCount(stayM + 1) + '째';
      const tx = { reed: '움막 앞 갈대에 사람 다닌 길이 났다.', oki: `헛간에 ${cw} — 옥이가 "이웃들이 묻기 시작했어요" 하며 헛간값을 하나 더 받았다.`, inn: `여관에 ${cw} — 주인이 장부를 다시 넘겨 보았다.`, ferry: `그물 창고에 ${cw} — 어부의 이웃들이 창고 불빛을 입에 올린다.` }[L];
      line(run, { text: tx, d: [chg(run, 'watch.river', 1), L === 'oki' ? chg(run, 'money', -1) : null], why: `같은 곳에 ${stayM + 1}달째 — 석 달이 넘으면 이웃 눈이 쌓인다(달마다 감시 +1${L === 'oki' ? ' · 헛간값 +1' : ''}) · 숙소를 옮기면 처음부터` });
    }
    if (L === 'reed') {
      const coldR = month(run).cold || month(run).num === 11;
      const outside = rv.filter(m => !m.restedThisMonth);
      if (coldR && outside.length) line(run, { text: '갈대밭 움막은 바람만 겨우 막았다.', d: outside.map(m => chg(run, 'hp', -1, m)), why: `추운 달 움막 — 아무도 모르는 대신 춥다 · 쉬지 않고 움직인 사람(${outside.map(m => m.name).join(', ')})은 몸이 녹지 않았다${rv.some(m => m.restedThisMonth) ? '(쉰 사람은 서로 붙어 버텼다)' : ''}` });
      if (run.watch.river >= 4 && run.rng() < 0.2) line(run, { text: '둑길 수색대가 움막 가까이 갈대를 헤집고 지나갔다.', d: [chg(run, 'watch.river', 1)], why: `물안 감시 ${run.watch.river} ≥ 4 — 움막은 수색에 드러난다` });
    }
    if (L === 'ferry' && run.turn + 1 <= LAST_TURN) { iceTold(run, run.turn + 1, 'lodging'); if (run.flags.songKnown && run.cb.song && !run.cb.song.payText) payoff(run, 'song', '그 노래를 기억한 어부가 그물 창고에서 다음 달 얼음·물 이야기를 해 주었다'); }
  }
  if (month(run).cold) {
    let coats = run.items.coat;
    // 지붕 밑(여관·헛간)에 있는 사람은 솜옷이 없어도 버틴다. 솔골 집도 지붕 밑이지만 땔감이 없다.
    const indoor = m => m.loc === 'river' && ['inn', 'oki'].includes(run.flags.lodging);
    // 솜옷 순서: 노인 → 15살 이하 → 나머지(같으면 나이 많은 순)
    const rank = m => (isElder(m) ? 2 : isYoung(m) ? 1 : 0);
    const order = [...ms].filter(m => m.loc !== 'far' && !indoor(m)).sort((a, b) => rank(b) - rank(a) || (rank(a) === 1 ? ageOf(a) - ageOf(b) : ageOf(b) - ageOf(a)));
    const cold = [], warm = [];
    for (const m of order) {
      if (coats > 0) { coats--; warm.push(m); continue; }
      if (m.restedThisMonth) continue;
      cold.push(m);
    }
    if (cold.length) {
      const dd = cold.flatMap(m => [chg(run, 'hp', isElder(m) ? -2 : -1, m)]);
      const tag = m => isElder(m) ? '노인' : isYoung(m) ? `${ageOf(m)}살` : '어른';
      line(run, { text: `솜옷이 모자랐다: ${cold.map(m => m.name).join(', ')}.`, d: dd, why: `한겨울 · 솜옷 ${run.items.coat}벌은 노인 → 어린 아이부터 15살까지 → 어른 순으로 나눴다${warm.length ? ` (입은 사람: ${warm.map(m => `${m.name}(${tag(m)})`).join(', ')})` : ''} · 노인은 −2 · 이달 쉰 사람은 버텼다` });
    }
    if (warm.length && run.cb.gear_coat && !run.cb.gear_coat.payText) payoff(run, 'gear_coat', `한겨울 ${warm.map(m => m.name).join(', ')}${J(warm[warm.length - 1].name, '가', '이').slice(-1)} 솜옷으로 버텼다`);
  }
  for (const m of ms) {
    if (m.hp <= 0) { m.hp0++; m.hp0max = Math.max(m.hp0max || 0, m.hp0); const d2 = alive(run).filter(x => x !== m && x.loc === m.loc).map(x => chg(run, 'mor', -1, x)); /* 곁에 있는 사람만 */ line(run, { who: m, text: `${J(m.name, '가', '이')} 일어나지 못했다.`, d: d2, why: '기력 0 — 다음 달엔 쉬어야 한다' }); }
    else m.hp0 = 0;
    m.restedThisMonth = false;
  }
}

// 숙소 바꾸기(본 화면·첫 밤 사건). 전 주인은 '전에 묵었던 집 주인'으로 우리 거처를 계속 안다.
// 같은 달 안에서 눌러 보기만 하고 되돌리면 아무 일도 없던 것으로(묵지 않은 집 주인은 '전에 묵었던 집 주인'이 아니다).
export function setLodging(run, id) {
  const old = run.flags.lodging;
  if (old === id) return;
  const T = run.flags.lodgeTry;
  if (T && T.turn === run.turn) {
    // 이달 이미 바꿨다: 이달 고른 집 주인에게 준 '만남'을 되돌리고, 원래 숙소로 돌아가면 기록도 원래대로
    if (T.newHost) { run.people[T.newHost].met = T.newHostMet; run.people[T.newHost].lastMet = T.newHostLast; }
    if (T.oldHost && T.from === id) run.people[T.oldHost].wasHost = T.oldWas;
    if (T.from === id) { run.flags.lodging = id; run.flags.lodgingTurn = T.fromTurn; run.flags.innEnter = T.innEnter; run.flags.lodgeTry = null; return; }
  }
  const oh = LODGING[old]?.host;
  const h = LODGING[id].host;
  const tr = T && T.turn === run.turn ? T : { turn: run.turn, from: old, fromTurn: run.flags.lodgingTurn, oldHost: oh, oldWas: oh ? run.people[oh].wasHost : null, innEnter: run.flags.innEnter };
  tr.newHost = h; tr.newHostMet = h ? run.people[h].met : null; tr.newHostLast = h ? run.people[h].lastMet : null;
  run.flags.lodgeTry = tr;
  if (oh && !(T && T.turn === run.turn)) { run.people[oh].wasHost = true; run.people[oh].wasHostTurn = run.turn; }
  run.flags.lodging = id;
  run.flags.lodgingTurn = run.turn;
  if (h) run.people[h].met = Math.max(1, run.people[h].met);
  if (id === 'inn') run.flags.innEnter = true;
}
// 어부가 말하는 얼음 상태(이달 기준, 가장 버티는 곳과 가장 나쁜 곳)
// next: 다음 달 이야기면 '다음 달엔'. 다 나쁘면 '어디나 나쁘지만 그나마' — 계획 화면의 말(hazWord)과 같은 기준.
// 계획 화면과 같은 값(hazardTrue·hazWord) — 어부 말과 계획 화면의 얼음 표시가 어긋나지 않게
const HZW = hazWord;
export function iceTold(run, t, src) { (run.iceTold = run.iceTold || {})[t] = { src, turn: run.turn, words: [0, 1, 2].map(p => hazWord(hazardTrue(run, p, Math.min(t, LAST_TURN)))) }; run.iceInfo[t] = true; }
export function iceTalk(run, t, next = false) {
  const T = Math.min(t, LAST_TURN);
  const hz = [0, 1, 2].map(p => ({ p, h: hazardTrue(run, p, T) }));
  const best = [...hz].sort((a, b) => a.h - b.h)[0], worst = [...hz].sort((a, b) => b.h - a.h)[0];
  const when = next ? (t > LAST_TURN ? '그 뒤엔' : '다음 달엔') : '이달은';
  if (['좋음', '보통'].includes(HZW(worst.h))) return `"${when} 어디나 괜찮아(${HZW(worst.h)} 이상). 그중 ${POSTS[best.p].place} 쪽이 제일 단단하고, ${POSTS[worst.p].place} 쪽이 조금 덜해."`;
  if (HZW(best.h) === '나쁨' || HZW(best.h) === '아주 나쁨') return `"${when} 어디나 나빠. 그나마 ${POSTS[best.p].place} 쪽이 덜하고(${HZW(best.h)}), ${POSTS[worst.p].place} 쪽은 가지 마(${HZW(worst.h)})."`;
  return `"${when} ${POSTS[best.p].place} 쪽이 제일 낫고(${HZW(best.h)}), ${POSTS[worst.p].place} 쪽이 제일 나빠(${HZW(worst.h)})."`;
}

// 집 수색 때 불려 가는 사람: 노인 먼저, 다음은 어른(13살 이상) — 어른이 집에 있으면 아이를 데려가지 않는다(어른은 앞에 나서 막는다)
function homeTarget(hm) { return [...hm].sort((a, b) => (isElder(b) - isElder(a)) || ((ageOf(b) >= 13) - (ageOf(a) >= 13)) || ageOf(b) - ageOf(a))[0]; }
function drift(run) {
  if (run.arrivals) {
    line(run, { text: `물안 검문소를 ${run.arrivals}명이 지났다.`, d: [chg(run, 'watch.river', 1)], why: '도착 +1 — 통행증 없이 낯선 얼굴이 들어온 달(인원과 상관없이 한 번)' });
    run.arrivals = 0;
  }
  // 낯선 얼굴(13살 이상) 셋 이상이 물안에 있고, 그달 두 사람 이상이 장터에 얼굴을 내밀었으면(일·밀수·접촉·소문 듣기) 소문이 난다
  const strangers = at(run, 'river').filter(m => ageOf(m) >= 13).length;
  const tl = run.timeline[run.timeline.length - 1];
  const seen = tl && tl.turn === run.turn ? tl.cmds.filter(c => ['work', 'smuggle', 'contact', 'rumor'].includes(c.cmd) && at(run, 'river').some(m => m.name === c.who)).map(c => c.who) : [];
  if (strangers >= 3 && new Set(seen).size >= 2) line(run, { text: '물안 사람들이 낯선 얼굴들을 입에 올리기 시작했다.', d: [chg(run, 'watch.river', 1)], why: `물안에 낯선 얼굴(13살 이상) ${strangers}명 · 이달 장터에 나간 사람: ${[...new Set(seen)].join(', ')} — 셋 이상이 머물며 그달 두 사람 이상이 장터에 얼굴을 내밀면 소문이 난다` });
  // 우리를 아는 밀고자가 물안에 있으면 매달 감시가 오른다(누구인지는 말하지 않는다 — 언제부터 올랐는지가 단서)
  // 누설 규칙(수첩 도움말과 같다): 밀고자는 우리 거처를 아는 달에는 반드시 흘린다. 거처를 모르면 흘릴 수 없다.
  // 그래서 흘린 달엔 그 달 '거처를 아는 사람' 중 누군가가, 조용한 달엔 그 달 거처를 알던 사람은 밀고자가 아니다.
  if (at(run, 'river').length && run.cur.scatterAll) {
    recordLeak(run, { turn: run.turn, kind: 'here', knew: [], leak: false, market: false, anon: false, scatter: true });
  } else if (at(run, 'river').length) {
    // 헛걸음으로 신용을 잃은 밀고자는 흘려도 아무도 오지 않는다 — 누설 목록에서 뺀다(조용한 달의 소거 규칙이 어긋나지 않게)
    const discK = knowers(run).here.filter(k => run.people[k.pid].discredited != null);
    const K = knowers(run).here.filter(k => run.people[k.pid].discredited == null);
    const list = K.map(k => k.name).join(', ');
    const talkers = run.informants.filter(p => PEOPLE[p].region === 'river' && hereWhy(run, p).length && run.people[p].discredited == null);
    // 장터 눈(이름 모를 이웃): 이달 누가 장터에 얼굴을 내밀었거나 여관에 묵었으면 가끔 흘린다 — 그래서 목록이 한 사람이어도 답이 아니다
    const market = seen.length > 0 || run.flags.lodging === 'inn';
    // 같은 거처에 석 달째: 만난 적 없는 밀고자도 장터 소문으로 거처를 알아낸다(장터 눈으로 적힌다) — 피하기만 해서는 끝까지 못 숨는다
    const stayLong = run.turn - (run.flags.lodgingTurn ?? run.turn) >= 2 && at(run, 'river').some(m => m.arrivedTurn !== run.turn);
    // 같은 거처에 석 달 넘게: 만난 적 없는 밀고자도 장터 소문으로 거처를 알아낸다 → 아는 달엔 반드시 흘린다(다른 사람이 함께 흘려도 — 원장에 그대로 남는다)
    const hidden = stayLong ? run.informants.filter(p => PEOPLE[p].region === 'river' && !hereWhy(run, p).length && run.people[p].discredited == null) : [];
    const eye = !talkers.length && market && run.rng() < 0.3; // 장터 눈(이름 모를 이웃)
    const leakNow = talkers.length > 0 || hidden.length > 0 || eye;
    const anon = !talkers.length && (eye || hidden.length > 0);
    // 원장(ledger.js): 이름이 보이는 후보·이유·실제로 흘린 사람과 경로 — 보고·수첩·돌아보기·버스가 모두 여기서 읽는다
    const paths = {}; for (const p of talkers) paths[p] = pathOfWhy(hereWhy(run, p)[0]); for (const p of hidden) paths[p] = 'rumor';
    const E = recordLeak(run, { turn: run.turn, kind: 'here', knew: K.map(k => k.pid), knowWhy: Object.fromEntries(K.map(k => [k.pid, k.why])), leak: leakNow, market: market || stayLong, eyePossible: market, stayLong, anon, eye, who: [...talkers, ...hidden], paths, hidden: [...hidden] });
    // 밀고자가 흘린 말엔 우리 인상착의가 섞인다 — 건너편 버스 검문까지 간다(그 밀고자가 신용을 잃으면 버려진다)
    for (const p of E.who) run.people[p].descPassed = run.people[p].descPassed ?? run.turn;
    // 만나지 않은 밀고자에게도 단서가 닿는 길: 장터 소문으로 흘린 달엔 절반쯤 그 사람 이야기가 장터에 돈다(같은 달 만난 적 없는 다른 물안 사람 이야기도 하나 — 이름만으로 답이 되지 않게)
    for (const hp of hidden) if (run.rng() < 0.5) { rumorAbout(run, hp); const others = ['han', 'sunduk', 'ferry', 'guard', 'oki'].filter(x => x !== hp && !hidden.includes(x) && !(run.people[x].met > 0) && run.people[x].queue.length); if (others.length) rumorAbout(run, others[Math.floor(run.rng() * others.length)]); }
    if (leakNow) {
      line(run, { text: '누군가 우리 이야기를 군 사무소 쪽에 흘렸다.', d: [chg(run, 'watch.river', 1)], why: `후보: ${candText(E, {})}`, rule: LEAK_RULE, tag: 'betray' });
      const it = ['pole', 'rope', 'cloth', 'coat'].find(k => run.items[k] > 0);
      const seize = it && run.rng() < 0.4;
      // 사람이 숨어 있는 거처의 수색은 숫자 한 줄이 아니라 그 사람 중심의 짧은 장면으로(사건 lodge_search)
      if (seize) { const rv = at(run, 'river'); const tg = [...rv].sort((a, b) => (b.traits.includes('carried') - a.traits.includes('carried')) || (isElder(b) - isElder(a)) || ((ageOf(a) < 13 ? ageOf(a) : 99) - (ageOf(b) < 13 ? ageOf(b) : 99)) || a.stats.calm - b.stats.calm)[0]; run.flags.lodgeSearch = { turn: run.turn, item: it, target: tg.id, lodging: run.flags.lodging || 'reed', done: false }; line(run, { text: `수색대가 ${lodgingName(run)}${josa(lodgingName(run), '를', '을')} 뒤지러 왔다 — ${tg.name}${josa(tg.name, '가', '이')} 안에 있었다.`, why: '흘린 거처로 수색대가 왔다(위 누설 줄) — 이어지는 장면', tag: 'betray' }); }
    } else if (K.length) {
      line(run, { text: '이달은 장터에 우리 이야기가 돌지 않았다.', why: `이달 거처를 알던 사람: ${list} — 아무 일 없었다(수첩의 누설 규칙과 맞춰 보라)${discK.length ? ` · ${discK.map(k => k.name).join(', ')}${josa(discK[discK.length - 1].name, '는', '은')} 신용을 잃어 셈하지 않는다` : ''}`, tag: 'quietleak' });
    }
  }
  // 역이용의 끝: 거짓 날짜(다음 달 그믐)가 지나면 — 밀고자였다면 헛걸음으로 신용을 잃고(감시 −2, 이후 흘려도 감시·매복 없음), 아니었다면 거짓말을 눈치챈다(신뢰 −1, 도움·정보를 잃는다)
  for (const pid of Object.keys(run.people)) {
    const pp = run.people[pid];
    if (pp.decoy == null || pp.decoyDone || (run.turn < pp.decoy + 1 && run.turn < LAST_TURN && alive(run).some(m => m.loc !== 'far'))) continue; // 모두 건넌 달이면 거짓 밤을 기다리지 않고 정리(그 뒤 일은 건넌 뒤 장면에서)
    pp.decoyDone = true;
    const nm = PEOPLE[pid].name, dp = POSTS[pp.decoyPost ?? 0];
    if (pp.informant && hostOf(run) !== pid) {
      pp.discredited = run.turn;
      line(run, { text: `${dp.name}(${dp.place}) 둑에서 ${pp.decoyDay ? `${pp.decoyDay}일` : '그믐'} 밤 경비들이 밤새 헛걸음했다는 말이 장터에 돈다.`, d: [chg(run, 'watch.river', run.cur.scatterAll ? -1 : -3)], why: `${run.cur.scatterAll ? '(같은 달 모두 흩어져 −3을 이미 받았다 — 헛걸음 몫은 −1만) · ' : ''}${nm}에게 흘린 거짓 날짜가 군 사무소까지 갔다 — 아무도 오지 않은 밤 뒤로 군 사무소는 ${nm}의 말을 믿지 않는다: 이제 ${J(nm, '가', '이')} 흘려도 감시도 매복도 없다 · 남은 달 둑 경비가 느슨하다(강둑 ▼) · 건너편 검문 명단에서도 우리 인상착의가 빠진다(버스 ▼) · 역이용이 맞았다`, tag: 'decoy' });
      payoff(run, 'decoy', `${dp.name} 둑에서 경비들이 헛걸음했다 — ${J(nm, '는', '은')} 신용을 잃었다`, true);
    } else if (!pp.informant) {
      pp.offended = run.turn;
      line(run, { text: `${J(nm, '는', '은')} 우리가 한 말이 거짓이었다는 걸 알아챘다. 다음에 장터에서 마주쳤을 때 눈을 피했다.`, d: [chg(run, 'trust', -1)], why: `${nm}에게 흘린 거짓 날짜는 아무 데로도 가지 않았다(${dp.name} 둑은 평소대로였다) — 의심이 틀렸다: ${J(nm, '는', '은')} 이제 도움·순찰 시간·숨은 길을 주지 않는다`, tag: 'decoy' });
      payoff(run, 'decoy', `${J(nm, '는', '은')} 거짓말을 눈치채고 마음을 닫았다`, false);
    } else pp.decoyDone = true;
  }
  // 떠난 식구가 있는 집(연좌 압박 — 증언 #11): 남은 사람이 있는 한 달마다 솔골 감시 +2(숨기·쉬기 −1과 따로), 5 이상이면 집 수색이 올 수 있다
  { const hm = at(run, 'home'); const gone = alive(run).filter(m => m.loc !== 'home').concat(run.members.filter(m => m.status === 'stayed')); if (hm.length && gone.length && run.flags.firstMoveTurn != null && run.turn > run.flags.firstMoveTurn) {
    line(run, { text: `솔골에서 우리 집 식구 수가 줄었다는 말이 돈다 — 배급 명단에 ${gone.length === 1 ? '한 사람' : `${gone.length}명`}이 비었다.`, d: [chg(run, 'watch.home', HOME_PRESSURE)], why: `떠난 식구가 있는 집에 남은 사람(${hm.map(m => m.name).join(', ')}) — 연좌 압박: 달마다 솔골 감시 +${HOME_PRESSURE}(숨기·쉬기 −1, 입막음 −2로 늦출 수 있다) · ${WATCH.search} 이상이면 집 수색이 올 수 있다 · 남은 사람이 물안으로 오면 끝난다`, tag: 'betray' });
    if (run.watch.home >= WATCH.search && !(run.flags.homeSearch && (!run.flags.homeSearch.done || run.turn - run.flags.homeSearch.turn < 3)) && !(run.flags.hensBetray && !run.flags.hensBetrayDone) && run.rng() < HOME_SEARCH_P) {
      run.flags.homeSearch = { turn: run.turn, cause: 'pressure', ids: hm.map(m => m.id), target: homeTarget(hm).id };
      line(run, { text: `밤중에 군 사무소 사람들이 솔골 집에 들이닥쳤다. 집에는 ${hm.map(m => m.name).join(', ')}${josa(hm[hm.length - 1].name, '가', '이')} 있었다.`, d: [chg(run, 'watch.home', 1)], why: `연좌 압박(밀고가 아니다) — 솔골 감시 ${run.watch.home} ≥ ${WATCH.search}: 식구가 빈 집을 뒤지러 왔다(이어지는 장면)`, tag: 'betray' });
    }
  } }
  // 원장: 떠난 걸 아는 사람(닭을 맡긴 대복) — 그 달에 흘렸나(밀고) / 조용했나(밀고자가 아니다). 연좌 압박 수색과 따로 적는다.
  if (run.flags.hens && run.flags.hensTurn === run.turn && !run.flags.hensLogged) {
    run.flags.hensLogged = true;
    const bet = !!run.flags.hensBetray;
    recordLeak(run, { turn: run.turn, kind: 'gone', knew: ['daebok'], knowWhy: { daebok: '닭을 맡겼다' }, leak: bet, who: bet ? ['daebok'] : [], paths: bet ? { daebok: 'depart' } : {}, market: false });
    if (!bet) line(run, { text: '이달 솔골에서 우리가 떠났다는 말은 돌지 않았다.', why: '우리가 떠난 걸 아는 사람: 대복 아저씨(닭을 맡겼다) — 아무 일 없었다(수첩의 누설 규칙과 맞춰 보라)', tag: 'quietleak' });
  }
  if (run.flags.hensBetray && !run.flags.hensBetrayDone) {
    run.flags.hensBetrayDone = true;
    const hm = at(run, 'home');
    if (hm.length) { run.flags.homeSearch = { turn: run.turn, cause: 'hens', ids: hm.map(m => m.id), target: homeTarget(hm).id }; line(run, { text: `밤중에 군 사무소 사람들이 솔골 집에 들이닥쳤다. 집에는 ${hm.map(m => m.name).join(', ')}${josa(hm[hm.length - 1].name, '가', '이')} 있었다.`, d: [chg(run, 'watch.home', 3), chg(run, 'watch.river', 1)], why: '밀고 — 누군가 우리가 떠난 걸 알렸다(후보: 닭을 맡긴 대복 아저씨 — 떠난 걸 아는 사람은 그뿐이었다) · 연좌 압박과는 따로 · 남은 사람이 있는 집이 수색당했다(이어지는 장면)', tag: 'betray' }); }
    else { line(run, { text: '고향 쪽에서 소식이 왔다: 반장이 아닌 다른 사람들이 우리 집을 뒤졌다고.', d: [chg(run, 'watch.home', 3), chg(run, 'watch.river', 1)], why: '밀고 — 누군가 우리가 떠난 걸 알렸다(후보: 닭을 맡긴 대복 아저씨 — 떠난 걸 아는 사람은 그뿐이었다)', tag: 'betray' }); if (run.cb.hens) payoff(run, 'hens', `${MONTHS[Math.min(run.turn, LAST_TURN)].num}월, 빈 솔골 집이 뒤져졌다 — 우리가 떠난 걸 아는 사람은 닭을 맡긴 대복 아저씨뿐이었다`, false); }
  }
  // 감시 8 이상: 한 사람이 불려 갈 위험. 처음 8에 닿은 달은 경고만(대응할 한 달), 이미 사람을 잃은 달에는 더 잃지 않는다.
  for (const r of ['home', 'river']) {
    const here = at(run, r).filter(m => !m.traits.includes('child'));
    if (!here.length) continue;
    const warnKey = 'warn8_' + r;
    if (run.watch[r] >= WATCH.risk && run.flags[warnKey] == null) {
      run.flags[warnKey] = run.turn;
      line(run, { text: `${REGIONS[r].name}에서 반장들이 집집을 세기 시작했다.`, why: run.turn >= LAST_TURN ? `감시의 눈 ${run.watch[r]} — 마지막 달이라 더 불려 갈 달은 없다. 대신 이 감시는 출발 때 골목 순찰로 남는다` : `감시의 눈 ${run.watch[r]} — 경고(첫 달이라 이번엔 아무도 불려 가지 않았다): ${run.watch[r] >= WATCH.end ? `다음 달 말에도 ${WATCH.end}이면 ${REGIONS[r].name}에 남은 사람 모두가 불려 간다 — 이번 달이 마지막 기회다` : `다음 달부터 달말에 ${WATCH.risk} 이상이면 세 번에 한 번꼴로 어른 한 사람이 불려 가고, ${WATCH.end}이면 남은 사람 모두가 불려 간다`}. 낮추는 법: 숨기·쉬기(−1) · 입막음(돈 ${HUSH_COST}, −2) · 모두 이웃 마을로 흩어지기(물안, −3) — 또는 건넌다`, tag: 'betray' });
      continue;
    }
    if (run.flags.lossTurn === run.turn && run.watch[r] < 10) continue;
    if (run.watch[r] >= 10) {
      const gone = at(run, r);
      for (const m of gone) { m.status = 'lost'; m.lostWhy = `${REGIONS[r].name}의 감시가 끝까지 찼다`; m.lostTurn = run.turn; }
      line(run, { text: `${REGIONS[r].name}의 문이 밤중에 두드려졌다. 그 뒤로 그곳에 있던 사람들 소식은 없다.`, why: `감시의 눈 ${run.watch[r]}/10 — 규칙: ${WATCH.end}이면 그달 말 그 마을에 남은 사람 모두(경고는 ${MONTHS[run.flags[warnKey]].num}월에 있었다)`, tag: 'lost' });
      registerLoss(run, gone, `${REGIONS[r].name}의 감시가 끝까지 찼다`);
    } else if (run.watch[r] >= WATCH.risk && run.rng() < WATCH.riskP) {
      const m = pick(run.rng, here);
      m.status = 'lost'; m.lostWhy = `${REGIONS[r].name}에서 불려 갔다`; m.lostTurn = run.turn;
      line(run, { text: `${J(m.name, '가', '이')} 불려 갔다. 돌아오지 않았다.`, why: `감시의 눈 ${run.watch[r]} ≥ ${WATCH.risk} — 규칙: 경고 다음 달부터 달말마다 세 번에 한 번꼴로 어른 한 사람`, tag: 'lost' });
      registerLoss(run, [m], `${REGIONS[r].name}에서 불려 갔다`);
    }
  }
}

// 사건 고르기(월말 보고 끝에)
export function rollEvent(run) {
  const evs = pickEvent(run);
  run.eventQueue = evs.slice(1).map(e => e.id);
  for (const e of evs) run.seenEvents.push(e.id);
  run.pendingEvent = evs[0] ? evs[0].id : null;
  return evs[0] || null;
}
export function applyEventChoice(run, idx) {
  const ev = EVENTS[run.pendingEvent];
  if (!ev) return [];
  const ch = ev.choices(run)[idx];
  if (!ch || !choiceOk(run, ch)) return [];
  const before = run.cur.lines.length;
  ch.effect(run);
  const title = typeof ev.title === 'function' ? ev.title(run) : ev.title;
  if (run.cur.pre) (run.preEvents = run.preEvents || []).push({ id: ev.id, title, choice: ch.label });
  else run.timeline[run.timeline.length - 1]?.events.push({ id: ev.id, title, choice: ch.label });
  // 선택지에 적힌 사기 +가 이미 가득해 결과에 안 보이면 그렇다고 적는다
  if (/사기 \+/.test(ch.sub || '') && !run.cur.lines.slice(before).some(l => l.d.some(d => /사기/.test(d.label || '') && d.amt > 0))) { const last = run.cur.lines[run.cur.lines.length - 1]; if (last && last !== run.cur.lines[before - 1]) last.why = (last.why ? last.why + ' · ' : '') + '사기는 이미 가득 차 있었다(5)'; }
  run.pendingEvent = run.eventQueue?.length ? run.eventQueue.shift() : null;
  return run.cur.lines.slice(before);
}

// 사건 선택지의 조건(돈·식량) — 모자라면 화면에서 막는다
export function choiceOk(run, ch) { const n = ch.need || {}; return (n.money == null || run.money >= n.money) && (n.food == null || run.food >= n.food); }
// 다음 달로
export function nextMonth(run) {
  run.turn++;
  for (const m of alive(run)) if (m.cmd === 'cross') { m.cmd = null; }
  run.plan = null;
  checkEnd(run);
  snapMonth(run);
}
export function checkEnd(run) {
  if (run.end) return run.end;
  const all = alive(run), far = all.filter(m => m.loc === 'far');
  if (!all.length) run.end = { kind: 'lost' };
  else if (far.length && (far.length === all.length || run.turn > LAST_TURN)) run.end = { kind: 'after' }; // 건넌 뒤 장면(버스 검문)이 남았다
  else if (run.turn > LAST_TURN) run.end = { kind: 'summer' };
  const lastPlayed = Math.min(LAST_TURN, Math.max(0, run.turn - 1));
  if (run.end && run.end.kind !== 'after' && run.flags.letter) payoff(run, 'letter', '여정 끝 — 문틈의 편지는 누군가 읽었을 것이다', null, lastPlayed);
  if (run.end && run.end.kind !== 'after' && run.cb.empty_seat && !run.cb.empty_seat.payText) payoff(run, 'empty_seat', '끝까지 그 자리에는 아무도 앉지 않았다', null, lastPlayed);
  return run.end;
}

// 가설과 밤·곳 비교(계획 화면 표시용)
export function hypMarks(run, night, p) {
  const h = run.hyp, out = [];
  if (h.gap.f && h.gap.p === p && night.f.includes(h.gap.f)) out.push({ kind: 'gap', text: '내 가설: 빈다' });
  if (h.cairn.p === p) out.push(h.cairn.f && night.f.includes(h.cairn.f) ? { kind: 'surge', text: '내 가설: 돌탑이지만 이 밤엔 순찰' } : { kind: 'cairn', text: '내 가설: 돌탑' });
  if (h.surge.f && h.surge.p === p && night.f.includes(h.surge.f)) out.push({ kind: 'surge', text: '내 가설: 둘' });
  if (h.dog?.p === p) out.push(h.dog.f && night.f.includes(h.dog.f) ? { kind: 'cairn', text: '내 가설: 이 밤엔 개를 들여놓는다' } : { kind: 'surge', text: '내 가설: 개가 있다' });
  return out;
}
export { nightLabel, trueState, STATE_WORD };

// ---------- 이어하기(자동 저장) ----------
// 달 시작·월말 사건 전에 저장한다. 난수 상태와 단서 틀(함수)은 따로 되살린다.
export function serializeRun(run) {
  const curIsLast = run.reports.length > 0 && run.reports[run.reports.length - 1] === run.cur;
  return JSON.stringify({ v: 1, rngState: run.rng.getState(), curIsLast, run: { ...run, rng: null } });
}
export function deserializeRun(str) {
  const o = JSON.parse(str);
  if (!o || o.v !== 1) return null;
  const run = o.run;
  run.rng = mulberry32(0); run.rng.setState(o.rngState);
  if (o.curIsLast && run.reports.length) run.cur = run.reports[run.reports.length - 1];
  reviveQueues(run);
  return run;
}

// 여정의 끝 한 줄 — 붙잡힌 사람·불려 간 사람도 살아 있다(산 사람에서 빼지 않는다)
export function endStateLine(run) {
  const lost = run.members.filter(m => m.status === 'lost'), stayed = run.members.filter(m => m.status === 'stayed');
  if (!lost.length && !stayed.length) return '모두 강을 건넜다.';
  const parts = [];
  if (stayed.length) parts.push(`${J(stayed.map(m => m.name).join(', '), '는', '은')} 스스로 남았다`);
  if (lost.length) parts.push(`${J(lost.map(m => m.name).join(', '), '는', '은')} 붙잡혀 갔다 — 소식은 아직 없다`);
  return `남은 사람은 모두 결말이 났다. 건넌 사람은 건너편에 있고, ${parts.join(' · ')}.`;
}
