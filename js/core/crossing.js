// 건너기: 계획 검증 → 비트 4개(출발·강둑·얼음/물·건너편). 비트마다 판정 근거 줄.
import { POSTS, HAZARD, ICE_WORD, MONTHS, PEOPLE, FEATURES, SNOW_GROUND, clamp } from './data.js';
import { trueState, nightLabel, ruleText, skyOf, KIND_NAME } from './rules.js';
import { crossArt, riverKind } from './art.js';
import { josa } from './josa.js';
import { chg, line, alive, at, memberById, J, month, registerLoss } from './game.js';
import { setup, payoff } from './callbacks.js';
import { caughtScene } from './loss.js';
import { leakCheck, knowers, dateWhy } from './knowledge.js';
import { clueText } from './people.js';
import { LAST_TURN } from './data.js';

export const METHODS = {
  walk: { id: 'walk', name: '우리끼리 건넌다', sub: '돈 들지 않음 · 날·곳을 내가 정한다' },
  broker: { id: 'broker', name: '브로커 길', sub: '날·곳은 브로커가 정한다 · 강둑 위험 ×0.5' },
  guide: { id: 'guide', name: '어부의 안내', sub: '얼음·물 위험 ×0.5' },
  bribe: { id: 'bribe', name: '매수한 경비병', sub: '그가 서는 초소를 고르면 그 밤 등을 돌린다' },
};

export function methodAvail(run) {
  const out = [{ ...METHODS.walk, ok: true }];
  const b = run.flags.broker;
  if (b) out.push({ ...METHODS.broker, ok: run.money >= PEOPLE[b].price, price: PEOPLE[b].price, who: b, why: `지폐 ${PEOPLE[b].price}장 (${PEOPLE[b].name})` });
  if (run.flags.guide) { const pr = run.flags.songKnown ? 0 : 2; out.push({ ...METHODS.guide, ok: run.money >= pr, price: pr, who: 'ferry', why: pr ? '지폐 2장' : '값 없음(노래)' }); }
  if (run.flags.bribed) out.push({ ...METHODS.bribe, ok: true, price: 0, who: 'guard', why: `${POSTS[run.rules.guardPost].name}에서만` });
  return out;
}

export function canCross(run, ids, method = 'walk') {
  const ms = ids.map(id => memberById(run, id)).filter(Boolean);
  if (!ms.length) return { ok: false, why: '건널 사람을 고르라' };
  if (ms.some(m => m.loc !== 'river')) return { ok: false, why: '물안에 있는 사람만 건널 수 있다' };
  if (ms.some(m => m.hp <= 0)) return { ok: false, why: '기력이 0인 사람은 건널 수 없다' };
  if (ms.every(m => m.traits.includes('child'))) return { ok: false, why: '아이만 보낼 수는 없다' };
  if (run.flags.noCrossTurn === run.turn) return { ok: false, why: '이달은 건너지 않고 기다리기로 했다' };
  const gr = ms.find(m => m.griefTurn === run.turn);
  if (gr) return { ok: false, why: `${J(gr.name, '는', '은')} 이달 기다리겠다고 했다 — 빼고 고르라` };
  if (ms.some(m => m.traits.includes('carried')) && !ms.some(m => m.stats.str >= 4) && !['guide', 'broker'].includes(method)) return { ok: false, why: '업어 줄 사람(체력 4 이상)이 함께이거나, 어부·브로커에게 길을 부탁해야 한다(그들이 업어 준다)' };
  return { ok: true };
}

// 브로커가 날·곳을 정한다(그는 빈틈 규칙을 안다)
function brokerChoice(run) {
  const nights = run.nights[run.turn];
  const R = run.rules;
  const gi = R.gap ? nights.findIndex(n => n.f.includes(R.gap.f) && !n.moon) : -1;
  if (gi >= 0) return { night: gi, post: R.gap.p };
  if (!R.cairn) { const di = R.dog ? nights.findIndex(n => n.f.includes(R.dog.f) && !n.moon) : -1; const free = [0, 1, 2].find(p => p !== R.surge?.p && p !== R.dog?.p) ?? 0; return { night: di >= 0 ? di : 0, post: di >= 0 ? R.dog.p : free }; }
  const ci = nights.findIndex(n => !n.moon);
  const ci2 = nights.findIndex(n => !n.moon && !n.f.includes(R.cairn.f));
  return { night: ci2 >= 0 ? ci2 : ci >= 0 ? ci : 0, post: R.cairn.p };
}

export function startCrossing(run, plan) {
  const p = { ...plan };
  if (p.method === 'broker') Object.assign(p, brokerChoice(run));
  const night = run.nights[run.turn][p.night];
  const svc = { broker: run.flags.broker, guide: 'ferry', bribe: 'guard' }[p.method];
  // 밀고: 날을 아는 밀고자만 매복을 부른다(knowledge.js — 화면의 '계획을 아는 사람'과 같은 함수)
  const L = leakCheck(run, p, run.rng);
  const leak = L.leak, decoyed = L.decoyed;
  // 콜백 복합 결과: 노래로 가까워진 어부가 밀고자였다면, 그 친밀함이 우리 날짜를 새게 했다
  if (leak === 'ferry' && run.flags.songKnown && run.cb.song) payoff(run, 'song', (run.cb.song.payText ? run.cb.song.payText + ' — 그리고 ' : '') + '노래를 이어 부르던 어부가 우리가 건널 밤을 알렸다');
  const cs = {
    plan: p, night, step: 0, beats: [], pending: null, done: false,
    party: [...p.who], start: [...p.who], crossed: [], back: [], lost: [], wet: [],
    ambush: leak ? (svc === leak ? 'sure' : 'leak') : null, svc, leaker: leak, decoyed, leakPath: L.path, decoyFailed: L.decoyFailed, ambushMet: false,
  };
  // 값 치르기
  const m = methodAvail(run).find(x => x.id === p.method);
  if (m?.price) line(run, { text: `${PEOPLE[m.who].name}에게 지폐 ${m.price}장을 건넸다.`, d: [chg(run, 'money', -m.price)], why: METHODS[p.method].name });
  if (run.cb.wait && !run.cb.wait.payText) payoff(run, 'wait', `${MONTHS[run.turn].num}월, 남은 사람들이 다시 강가로 나섰다`);
  if (svc) { run.people[svc].told = true; setup(run, 'tip', `${PEOPLE[svc].name}에게 ${nightLabel(run.turn, night)} · ${POSTS[p.post].place}${josa(POSTS[p.post].place, '를', '을')} 말했다`); }
  // 계획 화면과 같은 셈의 예상(등급 보정 측정용 — tools/sim.mjs)
  try { const pr = planRisk(run, p); cs.pred = pr ? { level: pr.level, total: pr.total, people: pr.people.map(x => ({ id: x.id, f: x.f, level: x.level })) } : null; } catch { cs.pred = null; }
  run.cur.crossing = cs;
  return cs;
}

// 곳별 얼음·물 위험. 돌탑은 사람이 잘 건너지 않는 험한 곳에 세운다 — 돌탑 초소 앞은 물살이 세서 늘 조금 더 나쁘다.
export function hazardAt(run, p, t = run.turn) { return HAZARD[MONTHS[Math.min(t, MONTHS.length - 1)].ice][p] + (p === run.rules.cairn?.p ? 0.12 : 0); }
export function hazWord(h) { return h <= 0.1 ? '좋음' : h <= 0.2 ? '보통' : h <= 0.35 ? '나쁨' : '아주 나쁨'; }
const avg = (arr, f) => arr.reduce((s, x) => s + f(x), 0) / Math.max(1, arr.length);
const ms = (run, cs) => cs.party.map(id => memberById(run, id));
const names = (run, ids) => ids.map(id => memberById(run, id).name);
const listJ = (arr, a, b) => arr.join(', ') + josa(arr[arr.length - 1], a, b);

// ---------- 판정 근거: 퍼센트 대신 요인(▲ 위험을 키움 / ▼ 줄임, 약간·크게)과 단계 ----------
export function factor(t, ratio, stage = null) {
  if (ratio == null || Math.abs(ratio - 1) < 0.02) return { t, dir: 0, ratio: 1, stage };
  return { t, dir: ratio > 1 ? 1 : -1, size: ratio >= 1.45 || ratio <= 0.62 ? '크게' : '약간', ratio, stage };
}
// 단계: 한 사람이 이 밤 건너지 못할 가능성(출발에서 돌아섬·강둑에서 들킴·얼음/물에서 되돌아옴). sim으로 등급별 실제 실패율을 잰다(tools/sim.mjs 보정표).
export const RISK_CUT = [0.05, 0.15, 0.3]; // tools/sim.mjs 보정표로 맞춘 경계(예상 셈은 낙관 쪽으로 치우쳐 경계를 낮췄다)
export function riskWord(p) { return p < RISK_CUT[0] ? '낮음' : p < RISK_CUT[1] ? '보통' : p < RISK_CUT[2] ? '위험' : '매우 위험'; }
// 기본 위험(숨은 기본값)도 요인 줄로: 경비 상태·계절 물/얼음을 '조용한 밤·좋은 얼음' 기준과 견준다
export const REF = { bank: 0.08, ice: 0.12 };
const PAST = { '낮음': '거의 위험하지 않았다', '보통': '조금 위험했다', '위험': '위험했다', '매우 위험': '매우 위험했다' };
// ok: 결과(true 무사 / false 걸림 / null 미정). 단계와 결과가 어긋나면 그대로 말한다("낮은 위험이었지만 —").
export function basisText(factors, p, past = true, ok = null) {
  const fs = factors.map(f => f.dir ? `${f.dir > 0 ? (f.size === '크게' ? '▲▲' : '▲') : (f.size === '크게' ? '▼▼' : '▼')} ${f.t}(위험 ${f.size} ${f.dir > 0 ? '키움' : '줄임'})` : f.t);
  const w = riskWord(p);
  let tail = past ? `종합: ${PAST[w]}` : `종합: ${w}`;
  if (past && ok === false && (w === '낮음' || w === '보통')) tail = `종합: ${w === '낮음' ? '낮은' : '보통'} 위험이었지만 — 운이 나빴다`;
  if (past && ok === true && (w === '위험' || w === '매우 위험')) tail = `종합: ${PAST[w]} — 그래도 넘겼다`;
  return `${fs.join(' · ')} → ${tail}`;
}
// ---------- 판정 함수(계획 화면의 예상과 실제 판정이 같은 함수를 쓴다) ----------
// 출발: 물안 감시와 인원
export function departRisk(run, party) {
  const wr = run.watch.river;
  const p = clamp(0.025 * Math.max(0, wr - 3) + Math.max(0, party.length - 3) * 0.04, 0, 0.5);
  const fs = [];
  if (wr > 3) fs.push({ ...factor(`출발: 물안 감시의 눈 ${wr} — 골목 순찰이 잦다`, 1 + (wr - 3) * 0.25, 'depart'), base: true });
  else fs.push({ t: `출발: 물안 감시의 눈 ${wr} — 골목은 조용한 편`, dir: 0, stage: 'depart' });
  if (party.length > 3) fs.push(factor(`출발: ${party.length}명이 한꺼번에 움직인다`, 1.3, 'depart'));
  return { p, fs };
}
// 강둑: 초소 상태(base) × 보름·흰 천·방법·침착·인원
export function bankCalc(run, plan, night, party, base) {
  const T = run.turn, fs = [];
  const F = factor; const factor_ = (t, r) => F(t, r, 'bank');
  let r = base;
  if (night.moon) { fs.push(factor_('보름 — 달이 밝아 둑 위에서 잘 보인다(늘 그렇다)', (r + 0.12) / r)); r += 0.12; }
  if (night.f.includes('snow')) { if (run.items.cloth) { const nr = Math.max(0.01, r - 0.08); fs.push(factor_(`${snowWord(T)} 오는 밤 흰 천을 뒤집어쓴다`, nr / r)); r = nr; } else fs.push({ t: '눈·비 오는 밤 — 흰 천이 있으면 덜 보인다(없음)', dir: 0, stage: 'bank' }); }
  if (plan.method === 'broker') { fs.push(factor_('브로커가 아는 길', 0.5)); r *= 0.5; }
  if (plan.method === 'guide') { fs.push(factor_('어부가 아는 길', 0.85)); r *= 0.85; }
  const calm = avg(party, m => m.stats.calm);
  const calmF = 1.25 - 0.08 * calm;
  fs.push(calmF >= 0.97 && calmF <= 1.03 ? { t: `침착은 보통(평균 ${calm.toFixed(1)})`, dir: 0, stage: 'bank' } : factor_(calmF < 0.97 ? `침착한 사람이 많다(평균 ${calm.toFixed(1)})` : `침착하지 못한 사람이 섞였다(평균 ${calm.toFixed(1)})`, calmF));
  const sizeF = 1 + Math.max(0, party.length - 2) * 0.08;
  if (sizeF > 1) fs.push(factor_(`${party.length}명이 함께 둑을 기어 내려간다`, sizeF));
  r *= calmF * sizeF;
  return { p: clamp(r, 0.01, 0.9), fs };
}
// 얼음·물: 곳 상태 × 정보·물자·방법
export function iceCalc(run, plan, H0) {
  const fs = [];
  let H = H0;
  const known = run.iceInfo[run.turn] || plan.method === 'guide';
  if (!known) { const h2 = H * 1.3 + 0.04; fs.push(factor('이달 얼음·물 상태를 모른다 — 더듬어 건넌다(어부를 만나면 안다)', h2 / Math.max(0.01, H), 'ice')); H = h2; }
  if (plan.method === 'guide') { H *= 0.5; fs.push(factor('어부가 단단한 길을 짚는다', 0.5, 'ice')); }
  if (plan.method === 'broker') { H *= 0.8; fs.push(factor('브로커가 아는 길', 0.8, 'ice')); }
  if (run.flags.ferryTip) { H *= 0.75; fs.push(factor('어부가 알려 준 물때', 0.75, 'ice')); }
  if (run.items.pole) { H *= 0.7; fs.push(factor('장대', 0.7, 'ice')); }
  return { H, fs, known };
}
// 사람마다 얼음·물 위험(계획 화면과 실제 판정이 같은 함수). o.hp: 판정에 쓰는 기력(건너기 직전)
export function personIce(run, m, H, o = {}) {
  let p = H * (1.25 - 0.1 * m.stats.str);
  const why = [];
  if (m.stats.str <= 2) why.push(`체력 ${m.stats.str}`);
  if (m.traits.includes('light')) p *= 0.7;
  if (m.traits.includes('crutch') && !run.items.pole) { p *= 1.5; why.push(o.onIce ? '목발이 얼음에 미끄러진다' : '목발이 물살에 걸린다'); }
  if (m.traits.includes('carried')) { p *= o.strongAny ? 1.1 : 2; why.push(o.strongAny ? '업혀서 건넌다' : '업어 줄 사람이 없다'); }
  const hp = o.hp ?? m.hp;
  if (hp <= 1) { p *= 1.6; why.push(`기력 ${hp} — 바닥`); } else if (hp <= 2) { p *= 1.25; why.push(`기력 ${hp} — 떨어짐`); }
  if (o.lightFirst && m !== o.lightFirst) p *= 0.6;
  if (o.lightFirst && m === o.lightFirst) { p *= 1.6; why.push('혼자 먼저 시험한다'); }
  return { p: clamp(p, 0.01, 0.9), why };
}
// 특성이 숫자만이 아니게: 물·얼음 장면에 그 사람의 몸이 보이는 한 줄(목발·업힌 노인·작은 아이)
function traitBeats(run, party, onIce, hired, cs) {
  const out = [];
  const strong = party.find(x => x.traits.includes('strong') || x.stats.str >= 4);
  const cr = party.find(x => x.traits.includes('crutch'));
  if (cr) {
    const h = party.find(x => x !== cr && (x.traits.includes('strong') || x.stats.str >= 4));
    out.push(run.items.pole ? `${J(cr.name, '는', '은')} 목발을 등에 묶고 장대로 ${onIce ? '얼음을' : '바닥을'} 짚었다.${h ? ` ${J(h.name, '가', '이')} 한 걸음 뒤에서 허리끈을 쥐었다.` : ''}` : h ? `${cr.name}의 목발 끝이 ${onIce ? '얼음 위에서 자꾸 미끄러졌다' : '바닥을 찾지 못했다'}. ${J(h.name, '가', '이')} 겨드랑이를 받쳐 한 걸음씩 옮겼다.` : `${cr.name}의 목발 끝이 ${onIce ? '얼음 위에서 미끄러졌다' : '바닥을 찾지 못했다'}. 받쳐 줄 사람이 없었다.`);
  }
  const ca = party.find(x => x.traits.includes('carried'));
  if (ca) { const who = hired ? (cs.plan.method === 'guide' ? '어부' : '안내인') : strong && strong !== ca ? strong.name : null; out.push(who ? `${J(who, '가', '이')} ${J(ca.name, '를', '을')} 업었다. 등 위에서 ${J(ca.name, '는', '은')} 숨을 참고 눈을 감았다.` : `${J(ca.name, '를', '을')} 업을 사람이 없어 둘이 양쪽에서 팔을 끼고 끌었다.`); }
  const kid = party.find(x => x.traits.includes('child') && !x.traits.includes('carried'));
  if (kid) { const ad = party.find(x => !x.traits.includes('child') && x !== ca && x !== cr); if (ad) out.push(`${J(kid.name, '는', '은')} ${ad.name}의 손을 한 번도 놓지 않았다.`); }
  const el = party.find(x => x.traits.includes('elder') && !x.traits.includes('carried'));
  if (el) out.push(`${J(el.name, '는', '은')} 한 걸음 디딜 때마다 숨을 골랐다. 아무도 재촉하지 않았다.`);
  return out.slice(0, 2);
}
function beat(cs, b) { b.basis = b.factors ? (b.warn ? '지금 위험: ' + basisText(b.factors, b.p ?? 0, false) : basisText(b.factors, b.p ?? 0)) : (b.basis || ''); cs.beats.push(b); return b; }

const snowWord = turn => SNOW_GROUND(turn) ? '눈' : '비';
function skyLine(run, night) {
  const sky = skyOf(night);
  if (sky === 'cloud') return SNOW_GROUND(run.turn) ? '눈발이 발자국을 덮어 주었다. 달은 보이지 않았다.' : '빗소리가 발소리를 덮었다. 달은 보이지 않았다.';
  if (sky === 'moon') return '보름달이 골목을 하얗게 비췄다. 그림자가 길었다.';
  if (night.phase === 'new') return '달이 없는 밤이었다. 발밑만 겨우 보였다.';
  return '반달이 구름 사이로 들락거렸다.';
}
// 강 상태 한 줄(얼음/녹는 강/불어난 물/여울물)
function riverPrompt(turn) {
  const ice = MONTHS[turn].ice;
  return {
    cold: '얼음 없는 찬물이 허벅지까지 찬다. 숨이 멎을 것 같다.',
    slush: '살얼음이 발밑에서 휜다. 금이 가는 소리가 가늘게 번진다.',
    thick: '얼음이 운다. 발밑에서 낮은 소리가 길게 번진다.',
    soft: '얼음 밑에서 물소리가 난다. 여울 쪽은 검게 비친다.',
    floe: '녹은 강에 얼음 조각이 떠내려온다. 물이 무릎을 넘는다.',
    flood: '불어난 물이 가슴까지 찬다. 물살이 몸을 민다.',
    wade: '여울물이 허리까지 찬다. 물살이 다리를 민다.',
  }[ice];
}

// 한 단계 진행. choice는 pending 결정의 답.
const BASE = { empty: 0.03, cairn: 0.03, bribed: 0.02, one: 0.3, patrol: 0.34, two: 0.55, dog: 0.46 };
const BASE_WORD = { empty: '빈 초소', cairn: '돌탑(사람이 보지 않는다)', bribed: '등을 돌린 경비', one: '경비 하나 — 탐조등이 돈다', patrol: '진짜 순찰이 둑을 걷는다', two: '경비 둘 — 탐조등 둘', dog: '경비와 개' };
export { BASE };
export function stepCrossing(run, cs, choice = null) {
  const rng = run.rng;
  const { night, plan } = cs;
  const post = POSTS[plan.post];
  const T = run.turn;
  const art = (b, outcome) => crossArt({ turn: T, night, beat: b, outcome, n: cs.party.length, rope: !!run.items.rope });
  if (cs.done) return cs;
  if (cs.step === 0) {
    const party = ms(run, cs);
    const D = departRisk(run, party);
    if (choice === 'back') { finishAbort(run, cs, '출발 전에 돌아섰다', cs.departWhy, 1); return cs; }
    if (choice === 'go') { cs.pending = null; cs.departPush = true; cs.step = 1; return cs; }
    const ok = rng() >= D.p;
    const why = !ok ? (run.watch.river > 3 && (party.length <= 3 || rng() < 0.6) ? `골목 끝에 손전등이 지나갔다 — 물안 감시의 눈이 ${run.watch.river}이라 순찰이 잦았다` : `${party.length}명이 한꺼번에 움직이자 개가 짖었다`) : '';
    cs.departWhy = why;
    const b = beat(cs, { id: 'depart', art: art('depart'), title: '출발', text: [`${nightLabel(T, night)}. ${party.map(m => m.name).join(', ')}.`, skyLine(run, night), ok ? '골목은 조용했다. 개도 짖지 않았다.' : `${why}.`], factors: D.fs, p: D.p, ok, tags: { sky: skyOf(night), n: party.length } });
    b.basis = basisText(D.fs, D.p, true, ok);
    if (!ok) { cs.pending = { id: 'depart', prompt: why, options: [{ id: 'back', label: '오늘은 돌아선다', sub: '감시 +1 · 강은 그대로다' }, { id: 'go', label: '그래도 간다', sub: '강둑에서 더 위험하다(손전등이 아직 골목에 있다)' }] }; return cs; }
    cs.step = 1; return cs;
  }
  if (cs.step === 1) {
    const party = ms(run, cs);
    let s = trueState(run.rules, night, plan.post);
    cs.state = s;
    let ruleLine = stateRuleLine(run, s, post);
    if (plan.method === 'bribe' && plan.post === run.rules.guardPost && !run.people.guard.informant) { s = 'bribed'; ruleLine = '매수한 경비병이 등을 돌렸다'; payoff(run, 'bribe', '그 밤, 젊은 경비병이 강 쪽으로 등을 돌리고 담배에 불을 붙였다'); }
    const ambushBasis = () => `${cs.leakPath || '누군가 계획을 알렸다'} (계획을 아는 사람: ${PEOPLE[cs.leaker].name} — ${dateWhy(run, cs.leaker, plan) || ''})`;
    if (cs.ambush && !choice) {
      cs.ambushMet = true;
      const slow = [...party].sort((a, b) => a.stats.calm - b.stats.calm)[0];
      cs.pending = { id: 'ambush', prompt: `${post.place} 둑 위에 사람이 너무 많다. 손전등 셋이 이쪽 갈대를 향해 있다.`, options: [{ id: 'back', label: '물러선다', sub: `감시 +2 · 가장 늦게 기는 ${slow.name}(침착 ${slow.stats.calm})이 걸릴 수 있다(${slow.stats.calm <= 2 ? '조금' : '드물게'})` }, { id: 'go', label: '그대로 간다', sub: '매우 위험하다 — 경비들이 이 둑을 보고 있다' }] };
      beat(cs, { id: 'bank', art: art('bank', 'lit'), title: '강둑', text: ['갈대 속에 엎드렸다.', cs.pending.prompt], basis: `경비들이 이 밤 이곳을 알고 기다린다 — ${ambushBasis()}`, ok: false, warn: true, tags: { lit: true } });
      return cs;
    }
    if (cs.ambush && choice === 'back') {
      cs.pending = null;
      payoff(run, 'tip', cs.ambush === 'sure' ? `경비들이 기다리고 있었다 — ${PEOPLE[cs.svc].name}에게 한 말 그대로였다` : '경비들이 기다리고 있었다');
      const slow = [...party].sort((a, b) => a.stats.calm - b.stats.calm)[0];
      if (party.length && rng() < 0.16 - 0.03 * slow.stats.calm) {
        slow.status = 'lost'; slow.lostWhy = `${post.place} 갈대밭에서 물러서다 붙잡혔다`; slow.lostTurn = T; cs.lost.push(slow.id); cs.party = cs.party.filter(id => id !== slow.id);
        cs.retreatLost = slow.id;
      }
      const cause = `둑 위에서 경비들이 기다리고 있었다 — ${ambushBasis()}${cs.retreatLost ? ` · ${slow.name}(침착 ${slow.stats.calm})이 가장 늦게 기었다` : ''}`;
      if (cs.retreatLost) lossBeat(run, cs, `${MONTHS[T].num}월 ${night.day}일 ${post.place} 갈대밭에서 물러서다 붙잡혔다`, cause);
      finishAbort(run, cs, cs.retreatLost ? `갈대 속을 기어 물러섰다. ${J(slow.name, '는', '은')} 손전등에 걸려 돌아오지 못했다` : '갈대 속을 기어 물러섰다', cause, 2); return cs;
    }
    let base = BASE[s] ?? 0.5;
    const factors = [factor(`강둑 기본: ${ruleLine}`, base / REF.bank, 'bank')];
    if (cs.ambush && choice === 'go') { factors.push(factor('경비들이 기다리고 있었다 — ' + (cs.leakPath || '누군가 계획을 알렸다'), 0.8 / base)); base = 0.8; payoff(run, 'tip', `경비들이 기다리고 있었다 — ${cs.svc ? PEOPLE[cs.svc].name + '에게 한 말 그대로였다' : '누군가 보았다'}`); }
    if (cs.decoyed) { factors.push(factor(`경비들이 엉뚱한 밤·곳을 지켰다 — ${PEOPLE[cs.decoyed].name}에게 흘린 거짓 날짜`, 0.6)); base *= 0.6; payoff(run, 'decoy', `${PEOPLE[cs.decoyed].name}에게 흘린 거짓 날짜 — 그 밤 경비들은 다른 곳에 있었다`); }
    if (cs.departPush) { factors.push(factor('출발 때 골목의 손전등을 무릅쓰고 나왔다', 1.3)); base = Math.min(0.9, base * 1.3); }
    const B = bankCalc(run, plan, night, party, base);
    factors.push(...B.fs);
    if (night.f.includes('snow') && run.items.cloth) payoff(run, 'gear_cloth', `${snowWord(T)} 오는 밤, ${listJ(party.map(m => m.name), '가', '이')} 흰 천을 뒤집어쓰고 둑을 기었다`);
    const risk = B.p;
    cs.bankRisk = risk;
    const caught = rng() < risk;
    cs.pending = null;
    const darkPost = ['empty', 'cairn', 'bribed'].includes(s);
    const lit = ['one', 'two', 'patrol', 'dog'].includes(s);
    const stateText = { empty: `${post.name}에 불이 꺼져 있었다. 아무도 없었다.`, cairn: `${post.name} 둑 위에 경비가 서 있었다. 밤새 움직이지 않았다. 돌탑이었다.`, bribed: `${post.name}의 경비가 등을 돌리고 담배를 피웠다.`, one: `${post.name}에 경비 하나. 탐조등이 천천히 돌았다.`, patrol: `${post.name} 쪽 탐조등이 켜져 있었다. 돌탑 옆으로 순찰 하나가 둑을 걸어왔다. 진짜 사람이었다.`, two: `${post.name}에 경비가 둘이었다. 탐조등이 둘.`, dog: `${post.name}에 경비 하나, 그리고 개가 있었다. 개가 바람 쪽으로 코를 들었다.` }[s] || '둑 위에 사람이 많았다.';
    const b = beat(cs, { id: 'bank', art: art('bank', lit ? 'lit' : ''), title: '강둑', text: [stateText, caught ? (darkPost ? '얼음 위에서 미끄러지는 소리가 났다. 옆 초소 탐조등이 이쪽으로 돌았다.' : s === 'dog' ? '개가 짖기 시작했다. 탐조등이 갈대 위에서 멈췄다.' : '탐조등이 갈대 위에서 멈췄다.') : lit ? '빛이 지나간 틈에 갈대를 헤치고 둑을 내려갔다.' : '갈대를 헤치고 둑을 내려갔다.'], factors, p: risk, ok: !caught, tags: { sky: skyOf(night), lit, dark: s === 'empty', n: party.length } });
    b.basis = basisText(factors, risk, true, !caught);
    if (caught) {
      for (const m of party) {
        const pTaken = clamp(0.62 - 0.06 * m.stats.calm, 0.25, 0.6);
        if (rng() < pTaken) { m.status = 'lost'; m.lostWhy = `${post.place} 강둑에서 붙잡혔다`; m.lostTurn = T; cs.lost.push(m.id); }
        else cs.back.push(m.id);
      }
      // 한 밤에 잃는 사람 상한: 둘 이상이면 적어도 한 사람은 빠져나온다(가장 침착한 사람)
      const cap = Math.max(1, Math.floor(party.length / 2));
      while (cs.lost.length > cap) { const keep = cs.lost.map(id => memberById(run, id)).sort((a, b) => b.stats.calm - a.stats.calm)[0]; keep.status = 'ok'; keep.lostWhy = null; keep.lostTurn = null; cs.lost = cs.lost.filter(id => id !== keep.id); cs.back.push(keep.id); }
      const ln = names(run, cs.lost), bn = names(run, cs.back);
      b.text.push(ln.length ? `${listJ(ln, '는', '은')} 돌아오지 못했다.${bn.length ? ` ${listJ(bn, '는', '은')} 갈대밭으로 ${bn.length > 1 ? '흩어져 ' : '기어 '}돌아왔다.` : ''}` : party.length > 1 ? '모두 흩어져 갈대밭으로 돌아왔다.' : `${J(party[0].name, '는', '은')} 갈대밭으로 기어 돌아왔다.`);
      b.cause = cs.ambush ? `둑 위에서 경비들이 기다리고 있었다 — ${cs.leakPath || '누군가 계획을 알렸다'} · ${ruleLine}` : darkPost ? `초소는 ${s === 'empty' ? '비어 있었지만' : '돌탑이었지만'} 남은 위험(${night.moon ? '보름달 · ' : ''}침착·인원)에 걸렸다 — 옆 초소 탐조등` : `탐조등에 걸렸다 — ${ruleLine}${night.moon ? ' · 보름' : ''}`;
      const who = party.map(m => `${m.name}(침착 ${m.stats.calm}) ${cs.lost.includes(m.id) ? '붙잡힘' : '빠져나옴'}`).join(' · ');
      b.text.push(party.length > 1 ? `누가 빠져나올지는 침착이 갈랐다(침착이 높을수록 덜 잡힌다 · 한 밤에 절반 넘게 잡히지는 않는다): ${who}.` : `혼자였다. 탐조등을 피할 다른 그림자가 없었다(침착 ${party[0].stats.calm}).`);
      line(run, { text: `${post.place} 강둑에서 들켰다.${ln.length ? ` ${listJ(ln, '는', '은')} 돌아오지 못했다.` : ''}`, d: [chg(run, 'watch.river', 2)], why: `${b.cause} · ${who} · 들킨 밤이라 강가 경계가 세졌다`, tag: ln.length ? 'lost' : 'cross' });
      cs.party = [];
      if (cs.lost.length) lossBeat(run, cs, `${MONTHS[T].num}월 ${night.day}일 ${post.place} 강둑에서 붙잡혔다`, b.basis);
      finish(run, cs); return cs;
    }
    cs.step = 2; return cs;
  }
  if (cs.step === 2) {
    const party = ms(run, cs);
    const m0 = month(run);
    const rk = riverKind(T);
    const onIce = rk === 'ice';
    const H0 = hazardAt(run, plan.post);
    const one = party.length === 1;
    const light = party.find(m => m.traits.includes('light'));
    if (!choice) {
      const opts = [];
      if (light && !one) opts.push({ id: 'light', label: `가장 가벼운 ${J(light.name, '가', '이')} 먼저`, sub: `${J(light.name, '가', '이')} 혼자 먼저 ${onIce ? '얼음을 시험한다' : '얕은 데를 찾는다'} — ${light.name}의 위험 ▲▲(혼자 시험한다) · 나머지 ▼` });
      opts.push(onIce ? { id: 'crawl', label: one ? '엎드려 기어 간다' : '다 같이 엎드려 기어 간다', sub: '덜 위험하다 · 기력 −1' } : { id: 'crawl', label: one ? '물살을 비스듬히 받으며 천천히 간다' : '서로 허리끈을 잡고 간다', sub: '덜 위험하다 · 기력 −1' });
      const guarded = ['one', 'two', 'patrol', 'dog'].includes(trueState(run.rules, night, plan.post)) && !(plan.method === 'bribe' && plan.post === run.rules.guardPost);
      opts.push({ id: 'wait', label: onIce ? '얼음 소리가 멎을 때까지 기다린다' : '물살이 잦을 때까지 기다린다', sub: guarded ? '조금 덜 위험하다 · 그동안 이 초소 경비의 탐조등이 돌아올 수 있다' : '조금 덜 위험하다 · 오래 머무는 만큼 춥다(기력 −1)' });
      cs.pending = { id: 'ice', prompt: riverPrompt(T), options: opts };
      const ib = beat(cs, { id: 'ice', art: art('ice'), title: onIce ? '얼음' : '물', text: [cs.pending.prompt], p: H0, ok: true, warn: true, tags: { river: rk, sky: skyOf(night), n: party.length } });
      ib.basis = `지금 ${onIce ? '얼음' : '물'}: ${m0.num}월 ${m0.river} · ${post.short} — ${run.iceInfo[T] || plan.method === 'guide' ? hazWord(H0) : '? 모른다(어부를 만나지 않았다)'}`;
      return cs;
    }
    cs.pending = null;
    const I = iceCalc(run, plan, H0);
    let H = I.H;
    const factors = [factor(`${onIce ? '얼음' : '물'} 기본: ${m0.num}월 ${ICE_WORD[m0.ice]} · ${post.short} — ${hazWord(H0)}`, H0 / REF.ice, 'ice'), ...I.fs];
    let lightFirst = null;
    if (choice === 'light') { lightFirst = light; factors.push(factor(`${J(light.name, '가', '이')} 먼저 길을 냈다 — 나머지는 덜 위험`, 0.6)); factors.push(factor(`${J(light.name, '는', '은')} 혼자 시험했다`, 1.6)); }
    const guarded = ['one', 'two', 'patrol', 'dog'].includes(trueState(run.rules, night, plan.post)) && !(plan.method === 'bribe' && plan.post === run.rules.guardPost);
    if (choice === 'crawl') { H *= 0.75; factors.push(factor(onIce ? (one ? '엎드려 무게를 나눴다(기력 −1)' : '다 같이 엎드려 무게를 나눴다(기력 −1)') : (one ? '물살을 비스듬히 받았다(기력 −1)' : '서로 허리끈을 잡았다(기력 −1)'), 0.75, 'ice')); }
    if (choice === 'wait') {
      H *= 0.9; factors.push(factor('소리가 멎기를 기다렸다', 0.9));
      if (guarded && rng() < (cs.bankRisk || 0) * 0.4) {
        const why = `기다리는 사이 ${post.name}의 탐조등이 돌아왔다 — 그 초소엔 경비가 있었다`;
        beat(cs, { id: 'ice2', art: art('bank', 'lit'), title: '기다림', text: ['기다리는 사이 탐조등이 돌아왔다.', onIce ? (one ? '엎드린 채 얼음 위를 기어 되돌아갔다.' : '모두 엎드린 채 얼음 위를 기어 되돌아갔다.') : (one ? '물을 거슬러 이쪽 기슭으로 되돌아갔다.' : '모두 물을 거슬러 이쪽 기슭으로 되돌아갔다.')], basis: why, ok: false, tags: { lit: true } });
        finishAbort(run, cs, onIce ? '얼음 위에서 되돌아왔다' : '물속에서 되돌아왔다', why, 1); return cs;
      }
    }
    const hired = ['guide', 'broker'].includes(cs.plan.method);
    const strongAny = hired || party.some(m => m.traits.includes('strong') || m.stats.str >= 4);
    if (party.some(m => m.traits.includes('carried'))) factors.push(factor(hired ? `${cs.plan.method === 'guide' ? '어부' : '안내인'}가 업었다` : strongAny ? '업힌 사람이 있다' : '업어 줄 힘센 사람이 없다', strongAny ? 1.1 : 2, 'ice'));
    const out = [];
    let sumP = 0;
    const per = [];
    { const helper = run.items.rope ? '밧줄' : party.find(m => m.traits.includes('strong') || m.stats.str >= 4)?.name; factors.push(factor(helper ? `빠지면 끌어낼 ${helper === '밧줄' ? '밧줄이 있다' : `힘센 사람: ${helper}`}` : '빠지면 끌어 줄 사람도 밧줄도 없다', helper ? (1 - (run.items.rope ? SAVE.rope : SAVE.strong)) / (1 - SAVE.none) : 1.15, 'ice')); }
    // 사람마다: 체력·특성·기력(건너기 직전 기력 — 기어가기·기다리기의 기력 소모는 판정 뒤에 든다)
    for (const m of party) {
      const P = personIce(run, m, H, { onIce, strongAny, lightFirst });
      const p = P.p; const why = P.why;
      const sv = saveOf(run, m, party, hired);
      sumP += p * (1 - sv);
      per.push(`${m.name} ${riskWord(p * (1 - sv))}${why.length ? `(${why.join('·')})` : ''}`);
      if (rng() < p) {
        const cause = why.length ? why.join(', ') : `${ICE_WORD[m0.ice]} 자체가 ${hazWord(hazardAt(run, plan.post))}${plan.post === run.rules.cairn?.p ? '(돌탑 앞은 물살이 세다)' : ''}`;
        const savedBy = run.items.rope ? '밧줄' : party.find(x => x !== m && (x.traits.includes('strong') || x.stats.str >= 4)) || (hired ? { name: cs.plan.method === 'guide' ? '어부' : '안내인' } : null);
        const saveP = run.items.rope ? 0.8 : savedBy ? 0.65 : 0.3;
        const fell = onIce ? '빠졌다' : '물살에 휩쓸렸다';
        const crutchFell = m.traits.includes('crutch') ? (onIce ? `${m.name}의 목발이 얼음 위에서 미끄러졌다. ` : `${m.name}의 목발이 물살에 걸렸다. `) : '';
        if (rng() < saveP) {
          chg(run, 'hp', -2, m); cs.wet.push(m.id);
          out.push(`${crutchFell}${J(m.name, '가', '이')} ${fell}(${cause}). ${savedBy === '밧줄' ? '밧줄이 팽팽해졌다' : savedBy ? (crutchFell ? `${J(savedBy.name, '가', '이')} 허리끈을 놓지 않고 ${J(m.name, '를', '을')} 끌어냈다. 둘 다 숨이 끊길 듯 기침했다` : `${J(savedBy.name, '가', '이')} 팔을 잡아 끌어올렸다`) : (onIce ? '스스로 얼음 끝을 붙잡았다' : '스스로 바닥을 딛고 일어섰다')}.`);
          if (savedBy === '밧줄') payoff(run, 'gear_rope', `${J(m.name, '가', '이')} ${fell} 때 밧줄이 팽팽해졌다`, true);
          if (savedBy && savedBy !== '밧줄') (cs.saves = cs.saves || []).push({ who: m.name, by: savedBy.name });
        } else {
          cs.back.push(m.id); chg(run, 'hp', -2, m);
          out.push(`${crutchFell}${J(m.name, '가', '이')} ${fell}(${cause}). ${onIce ? '얕은 데로 겨우 기어 이쪽 기슭으로 돌아갔다' : '물살에 밀려 이쪽 기슭으로 돌아갔다'}${savedBy ? '' : ' — 끌어 줄 사람도 밧줄도 없었다'}.`);
        }
      }
    }
    // 기어가기·기다리기의 기력 소모는 판정 뒤에(판정은 건너기 직전 몸 상태로 한다 — 계획 화면과 같다)
    if (choice === 'crawl' || (choice === 'wait' && !guarded)) for (const m of party) chg(run, 'hp', -1, m);
    cs.party = cs.party.filter(id => !cs.back.includes(id));
    const made = cs.party.map(id => memberById(run, id).name);
    // 콜백은 실제 결과를 본 뒤에: 건넌 사람이 있으면 '건넜다', 없으면 '그래도 물살이 더 셌다'
    if (run.flags.ferryTip) payoff(run, 'gift_ferry', made.length ? `어부가 알려 준 물때에 맞춰 ${listJ(made, '가', '이')} 건넜다` : '어부가 알려 준 물때에 나섰지만 — 그 밤은 물살이 더 셌다', made.length > 0);
    if (run.items.pole) payoff(run, 'gear_pole', made.length ? `${onIce ? '장대를 얼음 위에 가로로 걸치고' : '장대로 물 깊이를 짚으며'} ${listJ(made, '가', '이')} 건넜다` : `장대로 ${onIce ? '얼음을' : '바닥을'} 짚었지만 — 그 밤은 ${onIce ? '얼음이' : '물살이'} 더 셌다`, made.length > 0);
    if (run.items.rope && !run.cb.gear_rope?.payOk) payoff(run, 'gear_rope', made.length ? `건너는 밤 밧줄로 서로를 묶었다 — ${listJ(made, '가', '이')} 건넜다` : '밧줄로 서로를 묶었지만 — 그 밤은 아무도 건너지 못했다', made.length > 0);
    // 가장 가벼운 아이를 먼저 보낸 대가: 무사해도 남는다(증언 #3 — 남겨질까 봐의 공포)
    if (lightFirst) {
      const par = party.filter(x => x !== lightFirst).sort((a, b) => b.stats.calm - a.stats.calm)[0];
      chg(run, 'mor', -1, lightFirst); if (par) chg(run, 'mor', -1, par); chg(run, 'trust', -1);
      cs.lightCost = `${lightFirst.name}의 작은 뒷모습이 얼음 위에서 멀어지는 동안 아무도 숨을 쉬지 못했다.${par ? ` ${J(par.name, '는', '은')} 그 뒷모습을 오래 잊지 못했다.` : ''}`;
      run.flags.lightFirst = { turn: T, name: lightFirst.name };
      setup(run, 'light_first', `${J(lightFirst.name, '를', '을')} 먼저 얼음 위로 보냈다`);
      payoff(run, 'light_first', `${J(lightFirst.name, '는', '은')} 무사했다 — 그 뒷모습은 남았다`);
    }
    const head = { light: `${lightFirst?.name}의 작은 뒷모습이 먼저 멀어졌다.${cs.back.includes(lightFirst?.id) ? '' : ' 건너편에서 손을 흔들었다.'}`, crawl: onIce ? (one ? `${J(party[0].name, '는', '은')} 엎드려 기었다. 얼음이 볼에 붙었다.` : '다 같이 엎드려 기었다. 얼음이 볼에 붙었다.') : (one ? (party[0].traits.includes('carried') ? `${J(party[0].name, '는', '은')} 업힌 채 물살 소리를 들었다. 업은 등이 한 걸음씩 옮겼다.` : `${J(party[0].name, '는', '은')} 물살을 비스듬히 받으며 한 걸음씩 옮겼다.`) : '서로 허리끈을 잡고 한 걸음씩 옮겼다. 물이 옷 속으로 스몄다.'), wait: onIce ? '얼음 소리가 멎을 때까지 숨을 셌다.' : '물살이 잦을 때까지 숨을 셌다.' }[choice];
    const calmLine = onIce ? (one ? '빠지지 않았다.' : '아무도 빠지지 않았다.') : (one ? '휩쓸리지 않았다.' : '아무도 휩쓸리지 않았다.');
    const pAvg = sumP / Math.max(1, party.length);
    const bb = beat(cs, { id: 'ice', art: crossArt({ turn: T, night, beat: 'ice', outcome: choice, n: party.length, rope: !!run.items.rope }), title: onIce ? '얼음' : '물', text: [head, ...traitBeats(run, party, onIce, hired, cs), ...(out.length ? out : [calmLine]), ...(cs.lightCost ? [cs.lightCost] : [])], factors, p: pAvg, ok: !out.length, tags: { river: rk, sky: skyOf(night), n: party.length } });
    bb.basis = basisText(factors, pAvg, true, !out.length) + (party.length > 1 ? ` · 사람마다: ${per.join(' · ')}` : '');
    cs.step = 3; return cs;
  }
  if (cs.step === 3) {
    const party = ms(run, cs);
    const cold = month(run).cold || ['slush', 'cold', 'floe'].includes(month(run).ice);
    for (const m of party) { chg(run, 'hp', -(cold ? 1 : 0) - (cs.wet.includes(m.id) ? 1 : 0), m); m.loc = 'far'; cs.crossed.push(m.id); }
    if (party.length && run.cb.money && !run.cb.money.payText) {
      const at_ = run.flags.moneyAt;
      if (at_ === 'pack' && cs.wet.length) { line(run, { text: '짐 속 지폐가 강물에 젖어 몇 장은 찢어졌다.', d: [chg(run, 'money', -Math.min(2, run.money))], why: '돈을 짐 속에 넣었다 · 누군가 물에 빠졌다' }); payoff(run, 'money', '강을 건너며 짐 속 지폐가 젖어 찢어졌다'); }
    }
    if (!party.length) {
      beat(cs, { id: 'back', art: 'cx_retreat', title: '이쪽 기슭', text: ['아무도 건너편에 닿지 못했다.', `${listJ(names(run, cs.back), '는', '은')} 젖은 채 갈대밭으로 돌아왔다.`], basis: '모두 물·얼음에서 되돌아왔다 — 위 판정 근거', ok: false });
      line(run, { text: '아무도 건너편에 닿지 못했다.', d: [], why: '얼음·물에서 모두 되돌아왔다', tag: 'cross' });
      finish(run, cs); return cs;
    }
    // 몸에 남는 대가: 무사히 건너도 강은 무언가를 가져간다(동상·짐)
    const marks = [];
    const harsh = (cs.bankRisk || 0) >= 0.2 || ['slush', 'thick', 'soft', 'floe', 'flood'].includes(month(run).ice);
    if (harsh) {
      const frail = [...party].sort((a, b) => a.stats.str - b.stats.str || a.hp - b.hp)[0];
      if (riverKind(T) === 'ice' || month(run).cold) { if (frail.stats.str > 1) frail.stats.str -= 1; frail.frost = true; marks.push(`${frail.name}의 발가락 두 개가 검게 변했다. 동상 — 체력 −1, 오래 갈 것이다.`); }
      else { const it = ['cloth', 'pole', 'coat'].find(k => run.items[k] > 0); if (it) { run.items[it]--; { const nm = { cloth: '흰 천', pole: '장대', rope: '밧줄', coat: '솜옷' }[it]; marks.push(`${J(nm, '를', '을')} 강에 두고 왔다.`); } } else marks.push('신발 한 짝이 물살에 벗겨졌다. 맨발로 둑을 올랐다.'); }
    }
    run.crossMarks = (run.crossMarks || []).concat(marks.map(t => ({ turn: T, text: t })));
    const bn = names(run, cs.back);
    const wetUp = riverKind(T) !== 'ice' ? '젖은 몸으로 ' : '';
    const wetN = cs.wet.length;
    beat(cs, { id: 'far', art: art('far'), title: '건너편', text: [`${party.map(m => m.name).join(', ')}. ${wetUp}둑 위로 기어 올라갔다.`, ...marks, bn.length ? `뒤돌아보았다. 이쪽 기슭으로 돌아간 ${bn.join(', ')}의 모습은 안개에 묻혀 보이지 않았다.` : '뒤돌아보았다. 건너온 강이 안개 속에서 보이지 않았다.'], basis: cold ? `${wetN ? '젖은 옷과 추위' : '얼어붙은 옷과 추위'} — 기력 −1${wetN ? ' (물에 빠진 사람은 −1 더)' : ''}` : (wetN ? '물에 빠진 사람은 기력 −1' : ''), ok: true, tags: { n: party.length } });
    line(run, { text: `${party.map(m => m.name).join(', ')} — 강을 건넜다.`, d: [], why: `${nightLabel(T, night)} · ${post.place} · ${METHODS[plan.method].name}${marks.length ? ' · ' + marks.join(' ') : ''}`, tag: 'cross' });
    if (bn.length) line(run, { text: `${listJ(bn, '는', '은')} 물에서 되돌아와 물안에 남았다.`, why: '얼음·물 판정 — 건너기 화면의 근거 줄', tag: 'cross' });
    finish(run, cs); return cs;
  }
  return cs;
}
function stateRuleLine(run, s, post) {
  const R = run.rules;
  return s === 'empty' ? `${post.name} 빔 — 규칙: ${FEATURES[R.gap.f].name}엔 ${post.name}가 빈다` : s === 'cairn' ? `${post.name} 경비는 돌탑 — 사람이 보지 않는다` : s === 'patrol' ? `${post.name}는 돌탑이지만 — 규칙: ${FEATURES[R.cairn.f].name}엔 교대 순찰이 그 둑까지 돈다` : s === 'two' ? `${post.name} 경비 둘 — 규칙: ${FEATURES[R.surge.f].name}엔 ${post.name} 경비가 둘` : s === 'dog' ? `${post.name}에 개 — 규칙: ${FEATURES[R.dog.f].name}이 아니면 ${post.name}엔 개가 있다` : `${post.name} 경비 하나(평소)`;
}

// 잃는 순간은 따로 된 장면으로: 남은 사람 시점, 퍼센트 없음, 묘사 절제. 판정 근거도 붙인다.
function lossBeat(run, cs, where, basis = '') {
  const lost = cs.lost.map(id => memberById(run, id));
  const viewer = cs.back.map(id => memberById(run, id)).find(m => m && m.status === 'ok') || alive(run).find(m => m.loc === 'river') || null;
  cs.beats.push({ id: 'caught', art: crossArt({ turn: run.turn, night: cs.night, beat: 'caught' }), title: '놓친 손', text: caughtScene(run, lost, viewer, where), basis: basis || where, ok: false, cause: where, tags: { lit: true } });
  registerLoss(run, lost, where);
}
function finishAbort(run, cs, what, cause, watch) {
  const ids = [...cs.party];
  cs.back.push(...cs.party); cs.party = [];
  cs.pending = null;
  const last = run.turn >= LAST_TURN;
  if (ids.length) beat(cs, { id: 'back', art: 'cx_retreat', title: '물러섬', text: [`${what}.`, `왜: ${cause}.`, `${listJ(names(run, ids), '는', '은')} 물안으로 돌아왔다.${last ? ' 그리고 이달이 마지막이었다.' : ' 강은 다음 달에도 그 자리에 있다.'}`], basis: `물러선 까닭 — ${cause} · 강가 경계 +${watch}`, ok: false, cause });
  line(run, { text: `건너기를 접었다: ${what}.`, d: [chg(run, 'watch.river', watch)], why: `${cause} · 움직임이 눈에 띄어 강가 감시가 올랐다`, tag: 'cross' });
  finish(run, cs);
}
function finish(run, cs) {
  cs.done = true;
  cs.pending = null;
  if (cs.svc && !cs.ambush && run.cb.tip && !run.cb.tip.payText) payoff(run, 'tip', `${PEOPLE[cs.svc].name}에게 한 말은 새지 않았다 — 그 밤 둑은 조용했다`);
  for (const id of cs.back) { const m = memberById(run, id); if (m && m.status === 'ok') m.loc = 'river'; }
  if (cs.crossed.length && run.crossedTurn == null) run.crossedTurn = run.turn;
  if (cs.crossed.length) for (const id of cs.crossed) memberById(run, id).crossedTurn = run.turn;
  // 날을 알았는데 둑이 조용했다 → 그 사람은 밀고자가 아니다(밀고자는 날을 알면 반드시 알린다 — knowledge.js 누설 규칙)
  if (cs.beats.some(b => b.id === 'bank' && !b.warn) && !cs.ambushMet) for (const k of knowers(run, cs.plan).date) { run.cleared = run.cleared || {}; if (!run.cleared[k.pid]) run.cleared[k.pid] = { turn: run.turn, why: `${MONTHS[run.turn].num}월 날을 알았는데 둑이 조용했다` }; }
  run.crossings.push({ turn: run.turn, gear: { pole: run.items.pole || 0, rope: run.items.rope || 0, cloth: run.items.cloth || 0 }, ferryTip: !!run.flags.ferryTip, state: cs.state || null, pred: cs.pred || null, plan: cs.plan, night: cs.night, start: [...cs.start], crossed: [...cs.crossed], back: [...cs.back], lost: [...cs.lost], ambush: cs.ambushMet ? cs.ambush : null, leaker: cs.ambushMet ? cs.leaker : null, leakPath: cs.ambushMet ? cs.leakPath : null, decoyed: cs.beats.some(b => b.id === 'bank' && !b.warn) ? cs.decoyed : null, reachedBank: cs.beats.some(b => b.id === 'bank'), beats: cs.beats.map(b => ({ id: b.id, title: b.title, basis: b.basis, ok: b.ok, art: b.art, text: b.text, tags: b.tags, cause: b.cause })) });
  for (const m of alive(run)) if (m.cmd === 'cross') { m.cmd = null; }
  run.plan = null;
}

// 일부만 건넌 달: 건넌 사람이 본 것만 공개한다(그 밤 그 초소). 나머지 규칙·밀고자는 판이 끝날 때.
// 확인된 것은 수첩 기록(확인됨)과 run.facts(계획 계산에서 가설 대신 사실)로 남는다.
export function partialReveal(run, c) {
  const st = c.state; const p = c.plan.post; const post = POSTS[p];
  if (!st || c.plan.method === 'broker' && st == null) return null;
  run.facts = run.facts || {};
  const fs = [...c.night.f];
  const seen = { empty: 'empty', cairn: 'still', patrol: 'patrol', two: 'two', dog: 'dog', one: 'one', bribed: 'one' }[st];
  const who = c.crossed.map(id => memberById(run, id).name);
  const rec = { id: run.recSeq++, turn: c.turn, nightIdx: run.nights[c.turn].indexOf(c.night), day: c.night.day, f: fs, moon: c.night.moon, posts: { [p]: seen }, by: 'cross', byName: who.join('·'), rel: 3, wrong: null, truth: { [p]: st }, confirmed: true };
  run.records.push(rec);
  let fact;
  if (st === 'empty') { run.facts.gap = { p, fs }; fact = `${post.name}(${post.place})는 그 밤 비어 있었다 — 빈틈 초소는 ${post.name}다. 조건은 그 밤 조건(${fs.map(f => FEATURES[f].short).join(', ') || '없음'}) 중 하나.`; }
  else if (st === 'cairn') { run.facts.cairn = { p }; fact = `${post.name}(${post.place})의 경비는 가까이서 보니 돌탑이었다.`; }
  else if (st === 'patrol') { run.facts.cairn = { p, fs }; fact = `${post.name}(${post.place})의 경비는 돌탑이었다 — 그 밤엔 진짜 순찰이 둑을 걸었다.`; }
  else if (st === 'two') { run.facts.surge = { p, fs }; fact = `${post.name}(${post.place})엔 그 밤 경비가 둘이었다 — 증원 초소는 ${post.name}다.`; }
  else if (st === 'dog') { run.facts.dog = { p }; fact = `${post.name}(${post.place})엔 개가 있었다.`; }
  else fact = `${post.name}(${post.place})엔 그 밤 경비 하나가 서 있었다.`;
  return { who, fact, rec };
}

// 정답 공개
export function reveal(run) {
  const rt = ruleText(run.rules);
  const h = run.hyp;
  const mineText = { gap: x => `${FEATURES[x.f].name}에는 ${POSTS[x.p].name}가 빈다`, cairn: x => `${POSTS[x.p].name}의 경비는 돌탑${x.f ? ` · ${FEATURES[x.f].name}엔 순찰` : ''}`, surge: x => `${FEATURES[x.f].name}에는 ${POSTS[x.p].name} 경비가 둘`, dog: x => `${POSTS[x.p].name}엔 개 · ${FEATURES[x.f].name}엔 들여놓는다` };
  const rules = run.rules.kinds.map(k => { const x = h[k] || {}, T = run.rules[k]; const full = x.p != null && (k === 'cairn' || x.f != null); return { kind: k, truth: rt[k], mine: full ? mineText[k](x) : null, right: x.p === T.p && x.f === T.f, half: (k === 'cairn' || k === 'dog') && x.p === T.p && x.f !== T.f, blankF: x.f == null }; });
  const people = Object.values(run.people).map(p => {
    const hard = p.clues.filter(c => c.kind === 'hard');
    return { id: p.id, name: PEOPLE[p.id].name, informant: p.informant, mark: p.mark, met: p.met, told: p.told, key: p.informant ? (hard[0]?.text || ((p.queue.find(c => c.kind === 'hard') ? clueText(p.queue.find(c => c.kind === 'hard')) : '') + ' (만나지 않아 듣지 못한 단서)')) : (p.clues.find(c => c.kind === 'explain')?.text || ''), plight: p.informant ? PEOPLE[p.id].plight : '', right: p.mark === 'unknown' ? null : (p.mark === 'doubt') === p.informant };
  });
  const leaks = run.crossings.filter(c => c.leaker || c.decoyed).map(c => ({ turn: c.turn, pid: c.leaker || c.decoyed, decoy: !c.leaker && !!c.decoyed, text: c.leaker ? `${MONTHS[c.turn].num}월 ${c.night.day}일 둑에서 경비들이 기다린 건 ${PEOPLE[c.leaker].name}${josa(PEOPLE[c.leaker].name, '가', '이')} 알렸기 때문이다. 어떻게: ${c.leakPath || ''}` : `${MONTHS[c.turn].num}월, ${PEOPLE[c.decoyed].name}에게 흘린 거짓 날짜 덕에 경비들이 엉뚱한 곳을 지켰다 — 그는 진짜 날을 알 길이 없었다.` }));
  const wrongRecs = run.records.filter(r => r.wrong != null).map(r => ({ id: r.id, by: r.byName, post: POSTS[r.wrong].name }));
  const falseRumors = run.rumors.filter(r => r.kind === 'hint' && r.true === false);
  return { rules, people, wrongRecs, falseRumors, leaks };
}

// 돌아보기 '놓친 것' — 만남 기록(만남 수·사건으로 만난 것 포함)을 그대로 따른다
export function metAny(run, pid) { const p = run.people[pid]; return p.met > 0 || p.clues.some(c => c.source === 'meet'); }
export function journeyMissed(run) {
  const R = reveal(run);
  const missed = [];
  // 밀고자를 안 만난 건 '놓친 것'이 아니다 — 돌아보기의 '피한 것'으로(journeyAvoided)
  for (const p of R.people) if (p.id !== 'chief' && !p.informant && !metAny(run, p.id) && PEOPLE[p.id].region === 'river') missed.push({ pid: p.id, text: `${p.name}${josa(p.name, '를', '을')} 한 번도 만나지 않았다 — 밀고자가 아니었다. 만났다면 ${GIFT_HINT[p.id] || '도움을 받았을지도 모른다'}.` });
  if (run.records.length < 3) missed.push({ text: `관찰 기록이 ${run.records.length}건뿐이었다. 같은 밤 특징을 비교하려면 서너 건이 필요하다.` });
  for (const r of R.rules) if (!r.mine) missed.push({ text: `${KIND_NAME[r.kind]} 규칙은 가설로 세우지 않았다: ${r.truth}` });
  return missed;
}
const GIFT_HINT = { han: '건너편 숨을 곳을 얻었을 것이다', sunduk: '건너편 옷 한 벌을 얻었을 것이다', ferry: '얼음·물 상태를 알았을 것이다', guard: '교대 시간을 들었을 것이다', oki: '언니 집 주소를 얻었을 것이다' };
export function journeyAvoided(run) {
  const R = reveal(run);
  return R.people.filter(p => p.informant && !metAny(run, p.id)).map(p => ({ pid: p.id, text: `${p.name}${josa(p.name, '를', '을')} 한 번도 만나지 않았다 — 그가 밀고자였다. 우리 거처를 몰랐으니 흘릴 것도 없었다.` }));
}

// ---------- 계획 화면: 고르기 전에 보는 예상 위험(말과 단계, 퍼센트 없음) ----------
// 실제 판정과 같은 함수(departRisk·bankCalc·iceCalc·personIce)를 쓴다. 경비는 확인된 사실 > 내 가설 > '경비 하나'로, 얼음 상태를 모르면 계절 짐작을 쓴다.
// 등급은 '한 사람이 이 밤 건너지 못할 가능성'(사람마다, 평균)이고, 숨은 기본값(경비 상태·계절 물)도 요인 줄로 보인다.
// 요인 줄의 크기(▲ 약간 / ▲▲ 크게)는 그 줄을 빼면 등급의 셈이 얼마나 바뀌는지로 매긴다 — 등급과 근거가 같은 소스.
const SAVE = { rope: 0.8, strong: 0.65, none: 0.3 };
const saveOf = (run, m, party, hired) => run.items.rope ? SAVE.rope : (hired || party.some(x => x !== m && (x.traits.includes('strong') || x.stats.str >= 4))) ? SAVE.strong : SAVE.none;
// 확인된 사실(건넌 사람이 본 초소) → 이 밤 이 초소 상태
export function factAt(run, night, p) {
  const F = run.facts || {}, h = run.hyp, name = POSTS[p].name;
  if (F.cairn && F.cairn.p === p) {
    const hypPatrol = h.cairn?.p === p && h.cairn.f && night.f.includes(h.cairn.f);
    if (hypPatrol) return { state: 'patrol', text: `확인됨: ${name}는 돌탑 · 내 가설: 이 밤엔 순찰이 돈다`, mixed: true };
    return { state: 'cairn', text: `확인됨(건넌 사람이 봤다): ${name} 경비는 돌탑${h.cairn?.p === p && h.cairn.f ? '' : ' — 순찰이 도는 밤은 아직 모른다'}` };
  }
  if (F.gap && F.gap.p === p) {
    const cond = F.gap.fs.length === 1 ? F.gap.fs[0] : (h.gap?.p === p && F.gap.fs.includes(h.gap.f) ? h.gap.f : null);
    if (cond && night.f.includes(cond)) return { state: 'empty', text: `확인됨: ${name}는 ${FEATURES[cond].name}에 빈다${F.gap.fs.length === 1 ? '' : '(조건은 내 가설)'}`, mixed: F.gap.fs.length > 1 };
  }
  if (F.dog && F.dog.p === p && !(h.dog?.p === p && h.dog.f && night.f.includes(h.dog.f))) return { state: 'dog', text: `확인됨: ${name}엔 개가 있다` };
  return null;
}
export function planRisk(run, d) {
  const nights = run.nights[run.turn];
  if (d.night == null || d.post == null) return null;
  const night = nights[d.night], p = d.post, post = POSTS[p];
  const party = d.who.map(id => memberById(run, id)).filter(Boolean);
  if (!party.length) return null;
  const m0 = month(run);
  const h = run.hyp;
  const onIce = riverKind(run.turn) === 'ice';
  const hired = ['guide', 'broker'].includes(d.method);
  // 1) 출발
  const D = departRisk(run, party);
  // 2) 강둑 — 확인된 사실 > 내 가설
  let assume = 'one', note = null, src = null;
  const fact = factAt(run, night, p);
  if (d.method === 'bribe' && p === run.rules.guardPost) { assume = 'bribed'; note = '매수한 경비병이 서는 초소 — 등을 돌린다(그가 믿을 만하다면)'; src = 'hyp'; }
  else if (fact) { assume = fact.state; note = fact.text; src = fact.mixed ? 'hyp' : 'fact'; }
  else if (h.gap?.f && h.gap.p === p && night.f.includes(h.gap.f)) { assume = 'empty'; note = `내 가설: 이 밤 ${post.name}가 빈다`; src = 'hyp'; }
  else if (h.surge?.f && h.surge.p === p && night.f.includes(h.surge.f)) { assume = 'two'; note = `내 가설: 이 밤 ${post.name} 경비가 둘`; src = 'hyp'; }
  else if (h.dog?.p === p && !(h.dog.f && night.f.includes(h.dog.f))) { assume = 'dog'; note = `내 가설: ${post.name}엔 개가 있다${h.dog.f ? '(이 밤은 개를 들여놓는 밤이 아니다)' : ''}`; src = 'hyp'; }
  else if (h.cairn?.p === p && !(h.cairn.f && night.f.includes(h.cairn.f))) { assume = 'cairn'; note = `내 가설: ${post.name} 경비는 돌탑${h.cairn.f ? '(이 밤은 순찰 조건이 아니다)' : '(순찰이 도는 밤은 아직 모른다)'}`; src = 'hyp'; }
  else if (h.cairn?.p === p && h.cairn.f && night.f.includes(h.cairn.f)) { assume = 'patrol'; note = `내 가설: 이 밤엔 돌탑 초소에도 진짜 순찰이 지나간다`; src = 'hyp'; }
  const base = BASE[assume];
  const rows = [];
  rows.push(...D.fs);
  rows.push({ ...factor(`강둑 기본: ${note || `${post.name} 경비는 모른다 — 평소처럼 경비 하나로 본다`}`, base / REF.bank, 'bank'), hyp: src === 'hyp', fact: src === 'fact' });
  const B = bankCalc(run, d, night, party, base);
  rows.push(...B.fs);
  // 날을 아는 사람: 확인됨(밀고자 아님) / 내 판단 '믿음' / '의심' / 모름. 믿음은 '내 판단 기준' — 틀렸을 수 있다.
  const K = knowers(run, d);
  const leakOf = (pid, trustAsWrong = false) => { const pp = run.people[pid]; if (run.cleared?.[pid]) return 0; if (pp.mark === 'trust') return trustAsWrong ? 0.9 : 0; if (pp.mark === 'doubt') return 0.9; return 0.25; };
  const bankWith = leakFn => { let b = B.p; for (const k of K.date) b = b + (0.8 - b) * leakFn(k.pid); return clamp(b, 0.01, 0.9); };
  let Bp = bankWith(pid => leakOf(pid));
  for (const k of K.date) {
    const pp = run.people[k.pid], c = run.cleared?.[k.pid];
    const t = `날을 아는 사람: ${k.name} — ${k.why}${c ? ` · 확인됨: ${c.why}(밀고자 아님)` : pp.mark === 'trust' ? ' · 내 판단: 믿음(틀렸다면 매복 — 아래 \'믿음이 틀리면\')' : pp.mark === 'doubt' ? ' · 내가 의심하는 사람' : ' · 믿을 만한지 모른다'}`;
    const l = leakOf(k.pid);
    rows.push(l ? { ...factor(t, (B.p + (0.8 - B.p) * l) / B.p, 'bank'), leak: true } : { t, dir: 0, stage: 'bank', leak: true, trust: pp.mark === 'trust' && !c, fact: !!c });
  }
  // 3) 얼음·물
  const known = run.iceInfo[run.turn] || d.method === 'guide';
  const H0 = known ? hazardAt(run, p) : HAZARD[m0.ice][p];
  rows.push(factor(`${onIce ? '얼음' : '물'} 기본: ${m0.num}월 ${ICE_WORD[m0.ice]} · ${post.short} — ${known ? hazWord(H0) : `계절로 짐작: ${hazWord(H0)} (어부에게 들어야 확실)`}`, H0 / REF.ice, 'ice'));
  const I = iceCalc(run, d, H0);
  rows.push(...I.fs);
  const H = I.H * 0.75;
  rows.push(factor(onIce ? '얼음 위에선 엎드려 긴다고 보고(기력 −1)' : '물에선 서로 허리끈을 잡는다고 보고(기력 −1)', 0.75, 'ice'));
  const strongAny = hired || party.some(m => m.traits.includes('strong') || m.stats.str >= 4);
  if (party.some(m => m.traits.includes('carried'))) rows.push(factor(hired ? '안내인이 업는다' : strongAny ? '업힌 사람이 있다' : '업어 줄 힘센 사람이 없다', strongAny ? 1.1 : 2, 'ice'));
  const helper = run.items.rope ? '밧줄' : party.find(m => m.traits.includes('strong') || m.stats.str >= 4)?.name;
  rows.push(factor(helper ? `빠지면 끌어낼 ${helper === '밧줄' ? '밧줄이 있다' : `힘센 사람: ${helper}`}` : '빠지면 끌어 줄 사람도 밧줄도 없다', helper ? (1 - (run.items.rope ? SAVE.rope : SAVE.strong)) / (1 - SAVE.none) : 1.15, 'ice'));
  // 사람마다
  const calc = (Dp, Bp_, scaleIce = 1, noTired = false) => party.map(m => { const P = personIce(run, m, H * scaleIce, { onIce, strongAny, hp: noTired ? 5 : m.hp }); const ice = clamp(P.p, 0.01, 0.9) * (1 - saveOf(run, m, party, hired)); return { m, f: 1 - (1 - Dp) * (1 - Bp_) * (1 - ice), ice, why: P.why }; });
  const people = calc(D.p, Bp);
  const tired = party.filter(m => m.hp <= 2);
  if (tired.length) rows.push({ t: `기력이 떨어진 사람: ${tired.map(m => `${m.name}(기력 ${m.hp})`).join(', ')} — 얼음·물에서 더 위험(따뜻한 숙소·쉬기로 회복)`, stage: 'ice', ratio: 1.25, tired: true });
  const mean = arr => arr.reduce((a, x) => a + x.f, 0) / arr.length;
  const total = mean(people);
  // 요인 크기 = 그 줄을 빼면 셈이 얼마나 바뀌는가
  for (const r of rows) {
    if (!r.ratio || r.ratio === 1) continue;
    const without = r.tired ? mean(calc(D.p, Bp, 1, true)) : r.stage === 'depart' ? mean(calc(clamp(r.base ? 0 : D.p / r.ratio, 0, 0.9), Bp)) : r.stage === 'bank' ? mean(calc(D.p, clamp(Bp / r.ratio, 0.01, 0.9))) : mean(calc(D.p, Bp, 1 / r.ratio));
    const delta = total - without;
    r.delta = delta;
    if (Math.abs(delta) < 0.01) { r.dir = 0; r.small = true; }
    else { r.dir = delta > 0 ? 1 : -1; r.size = Math.abs(delta) >= Math.max(0.05, 0.18 * total) ? '크게' : '약간'; }
  }
  const iceMean = people.reduce((a, x) => a + x.ice, 0) / people.length;
  const stages = [{ name: '출발', p: D.p }, { name: '강둑', p: Bp }, { name: '얼음·물', p: iceMean }].map(x => ({ ...x, word: riskWord(x.p) }));
  const out = { level: riskWord(total), total, stages, factors: rows, hyp: src === 'hyp', fact: src === 'fact', knowers: K, iceKnown: known,
    people: people.map(x => ({ name: x.m.name, id: x.m.id, level: riskWord(x.f), f: x.f, why: x.why })).sort((a, b) => b.f - a.f) };
  if (src === 'hyp' && ['empty', 'cairn', 'bribed'].includes(assume)) {
    const B2 = bankCalc(run, d, night, party, BASE.one);
    let b2 = B2.p; for (const k of K.date) b2 = b2 + (0.8 - b2) * leakOf(k.pid);
    out.ifWrong = riskWord(mean(calc(D.p, b2)));
  }
  if (K.date.some(k => run.people[k.pid].mark === 'trust' && !run.cleared?.[k.pid])) out.ifTrustWrong = riskWord(mean(calc(D.p, bankWith(pid => leakOf(pid, true)))));
  return out;
}
