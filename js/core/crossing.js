// 건너기: 계획 검증 → 비트 4개(출발·강둑·얼음/물·건너편). 비트마다 판정 근거 줄.
import { POSTS, HAZARD, ICE_WORD, MONTHS, PEOPLE, FEATURES, SNOW_GROUND, clamp, ageOf } from './data.js';
import { relOf } from './loss.js';
import { STATE_WORD, trueState, nightLabel, ruleText, skyOf, KIND_NAME, moonPhase } from './rules.js';
import { crossArt, riverKind } from './art.js';
import { josa } from './josa.js';
import { news, chg, line, alive, at, memberById, J, month, registerLoss } from './game.js';
import { setup, payoff } from './callbacks.js';
import { caughtScene } from './loss.js';
import { leakCheck, knowers, dateWhy, hostOf as LODGING_HOST } from './knowledge.js';
import { leakedEver, knewEverLog, informantStory, record as recordLeak } from './ledger.js';
import { clueText } from './people.js';
import { LAST_TURN } from './data.js';
import { patrolPick, planModel, truthModel, evalFactors, buildFactors, assumedState, BASE, REF, RISK_CUT, riskWord, freqWord, hazardTrue, hazWord, stateTrue, STATE_LINE, factorLine, snap, isStrong, PATROL } from './risk.js';
export { BASE, REF, RISK_CUT, riskWord, hazWord, freqWord };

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
  if (ms.some(m => (snap(run).hp[m.id] ?? m.hp) <= 0)) return { ok: false, why: '기력이 0인 사람은 건널 수 없다(이달 초 기력)' };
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
  cs.items = { ...snap(run).items };
  try { const pr = p.method === 'broker' ? planRisk(run, p) : planRisk(run, p); cs.pred = pr ? { level: pr.level, total: pr.total, any: pr.any, sig: pr.sig, state: pr.state, hyp: pr.hyp, fact: pr.fact, conf: !!(pr.ev && pr.ev.confirmed), D: pr.stages[0].p, B: pr.stages[1].p, anyLevel: pr.anyLevel, people: pr.people.map(x => ({ id: x.id, f: x.f, level: x.level })) } : null; } catch (e) { cs.pred = null; }
  run.cur.crossing = cs;
  return cs;
}

export const hazardAt = (run, p, t = run.turn) => hazardTrue(run, p, t);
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
const PAST = { '낮음': '거의 위험하지 않았다', '보통': '조금 위험했다', '위험': '위험했다', '매우 위험': '매우 위험했다', '절망적': '절망적이었다' };
// ok: 결과(true 무사 / false 걸림 / null 미정). 단계와 결과가 어긋나면 그대로 말한다("낮은 위험이었지만 —").
export const BASIS_SEP = ' ¦ '; // 근거 줄 구분(줄 안의 ' · '나 괄호와 섞이지 않게)
// 근거 한 줄 더하기(종합 꼬리 ' → …' 앞에)
export function addBasis(basis, item) { if (!item) return basis; const k = basis.lastIndexOf(' → '); return k >= 0 ? `${basis.slice(0, k)}${BASIS_SEP}${item} → ${basis.slice(k + 3)}` : `${basis}${BASIS_SEP}${item}`; }
export function basisText(factors, p, past = true, ok = null) {
  const fs = factors.map(f => factorLine(f));
  const w = riskWord(p);
  let tail = past ? `종합: ${PAST[w]}` : `종합: ${w}`;
  if (past && ok === false && (w === '낮음' || w === '보통')) tail = `종합: ${w === '낮음' ? '낮은' : '보통'} 위험이었지만 — 운이 나빴다`;
  if (past && ok === true && (w === '위험' || w === '매우 위험' || w === '절망적')) tail = `종합: ${PAST[w]} — 그래도 넘겼다`;
  return `${fs.join(BASIS_SEP)} → ${tail}`;
}
// 특성이 숫자만이 아니게: 물·얼음 장면에 그 사람의 몸이 보이는 한 줄(목발·업힌 노인·작은 아이)
function traitBeats(run, party, onIce, hired, cs) {
  const out = [];
  const cr = party.find(x => x.traits.includes('crutch'));
  if (cr) {
    const h = party.find(x => x !== cr && (x.traits.includes('strong') || x.stats.str >= 4));
    out.push(cs.items.pole ? `${J(cr.name, '는', '은')} 목발을 등에 묶고 장대로 ${onIce ? '얼음을' : '바닥을'} 짚었다.${h ? ` ${J(h.name, '가', '이')} 한 걸음 뒤에서 허리끈을 쥐었다.` : ''}` : h ? `${cr.name}의 목발 끝이 ${onIce ? '얼음 위에서 자꾸 미끄러졌다' : '바닥을 찾지 못했다'}. ${J(h.name, '가', '이')} 겨드랑이를 받쳐 한 걸음씩 옮겼다.` : `${cr.name}의 목발 끝이 ${onIce ? '얼음 위에서 미끄러졌다' : '바닥을 찾지 못했다'}. 받쳐 줄 사람이 없었다.`);
  }
  const ca = party.find(x => x.traits.includes('carried'));
  if (ca) { const strong = party.find(x => x !== ca && isStrong(x)); const who = hired ? (cs.plan.method === 'guide' ? '어부' : '안내인') : strong ? strong.name : null; out.push(who ? `${J(who, '가', '이')} ${J(ca.name, '를', '을')} 업었다. 등 위에서 ${J(ca.name, '는', '은')} 숨을 참고 눈을 감았다.` : `${J(ca.name, '를', '을')} 업을 사람이 없어 둘이 양쪽에서 팔을 끼고 끌었다.`); }
  const kid = party.find(x => x.traits.includes('child') && !x.traits.includes('carried'));
  const wk = !onIce && !hired && party.length > 1 ? waterKids(party).find(([k]) => k === kid) : null;
  if (kid && wk) out.push(`${J(kid.name, '는', '은')} ${wk[1].name}의 등에 업혀 목을 꼭 끌어안았다. 물은 ${wk[1].name}의 가슴께에서 갈라졌다.`);
  else if (kid) { const carrierM = ca && !hired ? party.find(x => x !== ca && isStrong(x)) : null; const ad = party.find(x => !x.traits.includes('child') && x !== ca && x !== cr && x !== carrierM); if (ad) out.push(`${J(kid.name, '는', '은')} ${ad.name}의 손을 한 번도 놓지 않았다.`); else if (carrierM) out.push(`${J(kid.name, '는', '은')} ${carrierM.name}의 허리끈을 쥐고 바짝 따라왔다 — 손은 노모를 받치느라 비어 있지 않았다.`.replace('노모', ca.name)); }
  const el = party.find(x => x.traits.includes('elder') && !x.traits.includes('carried'));
  if (el) out.push(`${J(el.name, '는', '은')} 한 걸음 디딜 때마다 숨을 골랐다.${party.length > 1 || hired ? ' 아무도 재촉하지 않았다.' : ' 재촉할 사람도, 기다려 줄 사람도 없었다.'}`);
  return out.slice(0, 2);
}
function beat(cs, b) { b.basis = b.factors ? (b.warn ? '지금 위험: ' + basisText(b.factors, b.p ?? 0, false) : basisText(b.factors, b.p ?? 0)) : (b.basis || ''); cs.beats.push(b); return b; }

const snowWord = turn => SNOW_GROUND(turn) ? '눈' : '비';
// 달 모양 말은 날짜의 실제 위상에서(그믐 사흘 전에 '반달'이라 하지 않게)
export function moonWord(run, night) {
  const ph = moonPhase(run.moonBase, night.turn ?? run.turn, night.day);
  return ph < 5 ? '초승달' : ph < 10.5 ? '반달' : ph < 14.8 ? '차오르는 달' : ph < 20 ? '기우는 달' : ph < 24.5 ? '반달' : '가는 그믐달';
}
function skyLine(run, night) {
  const sky = skyOf(night);
  if (sky === 'cloud') return SNOW_GROUND(run.turn) ? '눈발이 발자국을 덮어 주었다. 달은 보이지 않았다.' : '빗소리가 발소리를 덮었다. 달은 보이지 않았다.';
  if (sky === 'moon') return '보름달이 골목을 하얗게 비췄다. 그림자가 길었다.';
  if (night.phase === 'new') return '달이 없는 밤이었다. 발밑만 겨우 보였다.';
  return `${moonWord(run, night)}이 구름 사이로 들락거렸다.`;
}
// 강 상태 한 줄(얼음/녹는 강/불어난 물/여울물)
function riverPrompt(turn, post = 0) {
  const ice = MONTHS[turn].ice;
  if (ice === 'soft' && post !== 0) return post === 2 ? '얼음 밑에서 물소리가 난다. 넓은 강 한가운데가 검게 비친다 — 아직 멀다.' : '얼음 밑에서 물소리가 난다. 둔치 앞 얼음이 군데군데 검다.';
  if (ice === 'wade' && post !== 0) return '여울이 아닌 곳이라 물이 가슴께까지 찬다. 물살이 몸을 민다.';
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

// 한 단계 진행. choice는 pending 결정의 답. 판정 확률은 truthModel(계획과 같은 요인 + 숨은 사실 + 고른 것) 하나에서만 나온다.
function evalChoice(run, d, cs, ch) {
  const P = planModel(run, d);
  const M = buildFactors(run, d, { truth: true, choice: ch, push: cs.departPush });
  const F = P.factors.filter(f => f.key !== 'ice.choice').concat(M.F.filter(f => f.cat === 'choice'));
  return evalFactors({ ...P.M, F }, new Set(), ['seen', 'choice']);
}
const viewOf = (cs, extra = {}) => ({ push: !!cs.departPush, leaker: cs.ambushGo ? cs.leaker : null, decoyed: cs.decoyed, choice: cs.iceChoice || null, ...extra });
// 13살 미만 아이는 강둑에서 보호자와 묶여 판정된다(손을 잡고 간다) — 업힌 노인처럼 '같이 간다'
const GUARD_ORDER = ['엄마', '아빠', '할머니', '언니', '형'];
export function escortOf(run, party, m) {
  if (ageOf(m) >= 13 || m.traits.includes('carried')) return null;
  const c = party.filter(x => x !== m && ageOf(x) >= 13 && !x.traits.includes('carried'));
  if (!c.length) return null;
  const carrying = x => party.some(y => y.traits.includes('carried') && carrierOf(party, y) === x);
  return [...c].sort((a, b) => (carrying(a) - carrying(b)) || ((GUARD_ORDER.indexOf(relOf(run, m, a)) + 99) % 99 - (GUARD_ORDER.indexOf(relOf(run, m, b)) + 99) % 99) || b.stats.calm - a.stats.calm)[0];
}
// 물에서 13살 미만 아이는 업는다 — 업힌 노인을 업은 사람은 빼고, 힘센 어른부터
export function waterKids(party) {
  const busy = new Set(party.filter(x => x.traits.includes('carried')).map(x => carrierOf(party, x)).filter(Boolean));
  const kids = party.filter(x => ageOf(x) < 13 && !x.traits.includes('carried'));
  const free = party.filter(x => ageOf(x) >= 13 && !x.traits.includes('carried') && !busy.has(x)).sort((a, b) => b.stats.str - a.stats.str);
  return kids.map((k, i) => [k, free[i]]).filter(([, a]) => a);
}
const carrierOf = (party, m) => m.traits.includes('carried') ? [...party].filter(x => x !== m && isStrong(x)).sort((a, b) => b.stats.str - a.stats.str)[0] || null : null;
export function stepCrossing(run, cs, choice = null) {
  const rng = run.rng;
  const { night, plan } = cs;
  const post = POSTS[plan.post];
  const T = run.turn;
  const items = cs.items;
  const art = (b, outcome) => crossArt({ turn: T, night, beat: b, outcome, n: cs.party.length, rope: !!items.rope });
  const d = { ...plan, who: [...cs.start] };
  if (cs.done) return cs;
  if (cs.step === 0) {
    const party = ms(run, cs);
    if (choice === 'back') { finishAbort(run, cs, '출발 전에 돌아섰다', cs.departWhy, 1); return cs; }
    if (choice === 'go') { cs.pending = null; cs.departPush = true; cs.step = 1; return cs; }
    const TM = truthModel(run, d, viewOf(cs));
    const ok = rng() >= TM.real.D;
    const wr = snap(run).watch.river;
    const why = !ok ? (wr > 3 && (party.length <= 3 || rng() < 0.6) ? `골목 끝에 손전등이 지나갔다 — 물안 감시의 눈이 ${wr}${josa(String(wr), '라', '이라')} 순찰이 잦았다` : `${party.length}명이 한꺼번에 움직이자 개가 짖었다`) : '';
    cs.departWhy = why;
    beat(cs, { id: 'depart', art: art('depart'), title: '출발', text: [`${nightLabel(T, night)}. ${party.map(m => m.name).join(', ')}.`, skyLine(run, night), ok ? '골목은 조용했다. 개도 짖지 않았다.' : `${why}.`], basis: stageBasis(TM, 'depart', ok), ok, tags: { sky: skyOf(night), n: party.length } });
    if (!ok) { cs.pending = { id: 'depart', prompt: why, options: [{ id: 'back', label: '오늘은 돌아선다', sub: '감시 +1 · 강은 그대로다' }, { id: 'go', label: '그래도 간다', sub: '강둑에서 더 위험하다(손전등이 아직 골목에 있다)' }] }; return cs; }
    cs.step = 1; return cs;
  }
  if (cs.step === 1 && cs.pending?.id === 'hand') {
    // 아이 손: 플레이어가 고른다 — 놓으면 아이만 붙잡히고, 끝까지 잡으면 둘이 함께 붙잡힌다
    const H = cs.handCase, kid = memberById(run, H.kid), es = memberById(run, H.escort);
    cs.pending = null;
    const take = x => { x.status = 'lost'; x.lostWhy = `${POSTS[plan.post].place} 강둑에서 붙잡혔다`; x.lostTurn = T; cs.lost.push(x.id); cs.back = cs.back.filter(id => id !== x.id); };
    take(kid);
    if (choice === 'let') { cs.handChoice = 'let'; cs.caughtBeat.text.push(`${J(es.name, '는', '은')} 손을 놓았다. ${J(kid.name, '를', '을')} 등 뒤 갈대 속으로 밀어 넣으려던 손이었다 — 손전등이 먼저 ${kid.name}에게 닿았다.`); (run.griefChoices = run.griefChoices || []).push({ turn: T, text: `${J(es.name, '는', '은')} 강둑에서 ${kid.name}의 손을 놓았다` }); }
    else { cs.handChoice = 'hold'; take(es); for (const y of ms(run, cs).filter(x => x.status === 'ok' && carrierOf(ms(run, cs), x) === es)) take(y); cs.caughtBeat.text.push(`${J(es.name, '는', '은')} 끝까지 ${kid.name}의 손을 놓지 않았다. 둘은 함께 둑 위로 끌려 올라갔다.`); (run.griefChoices = run.griefChoices || []).push({ turn: T, text: `${J(es.name, '는', '은')} 강둑에서 끝까지 ${kid.name}의 손을 놓지 않았다 — 둘은 함께 붙잡혔다` }); }
    finishCaught(run, cs); return cs;
  }
  if (cs.step === 1) {
    const party = ms(run, cs);
    // 원장: 강둑에 닿은 밤 — 건널 날을 아는 사람(신용 잃은 밀고자 제외)이 있었으면 매복 여부를 그대로 남긴다(카드의 누설 기록·'둑이 조용했다' 소거)
    if (!cs.dateLogged) {
      cs.dateLogged = true;
      const DK = knowers(run, plan).date.filter(k => run.people[k.pid].discredited == null);
      const knew = DK.map(k => k.pid); const knowWhy = Object.fromEntries(DK.map(k => [k.pid, k.why.split(' — ')[0]]));
      if (cs.ambush && cs.leaker && !knew.includes(cs.leaker)) { knew.push(cs.leaker); knowWhy[cs.leaker] = '거짓 날짜로 흘린 그 초소'; }
      // 원장에는 달 말에 넣는다(건너는 도중 계획 근거 문장이 바뀌지 않게 — game.js closeMonth)
      if (knew.length) cs.dateRec = ({ turn: run.turn, kind: 'date', day: night.day, post: plan.post, knew, knowWhy, leak: !!cs.ambush, who: cs.ambush && cs.leaker ? [cs.leaker] : [], paths: cs.ambush && cs.leaker ? { [cs.leaker]: 'date' } : {} });
    }
    let s = stateTrue(run, night, plan.post);
    if (plan.method === 'bribe' && plan.post === run.rules.guardPost && !run.people.guard.informant) { s = 'bribed'; payoff(run, 'bribe', '그 밤, 젊은 경비병이 강 쪽으로 등을 돌리고 담배에 불을 붙였다'); }
    cs.state = s;
    const ruleLine = s === 'bribed' ? '매수한 경비병이 등을 돌렸다' : stateRuleLine(run, s, post);
    const ambushBasis = () => `${cs.leakPath || '누군가 계획을 알렸다'} (계획을 아는 사람: ${PEOPLE[cs.leaker].name} — ${dateWhy(run, cs.leaker, plan) || ''})`;
    if (cs.ambush && !choice) {
      cs.ambushMet = true;
      const slow = [...party].sort((a, b) => a.stats.calm - b.stats.calm)[0];
      cs.pending = { id: 'ambush', prompt: `${post.place} 둑 위에 사람이 너무 많다. 손전등 셋이 이쪽 갈대를 향해 있다.`, options: [{ id: 'back', label: '물러선다', sub: `감시 +2 · 가장 늦게 기는 ${slow.name}(침착 ${slow.stats.calm})이 걸릴 수 있다(${slow.stats.calm <= 2 ? '조금' : '드물게'})` }, { id: 'go', label: '그대로 간다', sub: '매우 위험하다 — 경비들이 이 둑을 보고 있다' }] };
      beat(cs, { id: 'bank', art: art('bank', 'lit'), title: '강둑', text: ['갈대 속에 엎드렸다.', cs.pending.prompt], basis: `계획 때 모르던 것: 경비들이 이 밤 이곳을 알고 기다린다 — ${ambushBasis()}`, ok: false, warn: true, tags: { lit: true } });
      return cs;
    }
    if (cs.ambush && choice === 'back') {
      cs.pending = null;
      payoff(run, 'tip', cs.ambush === 'sure' ? `경비들이 기다리고 있었다 — ${PEOPLE[cs.svc].name}에게 한 말 그대로였다` : '경비들이 기다리고 있었다');
      const slow = [...party].filter(x => !carrierOf(party, x) && !escortOf(run, party, x)).sort((a, b) => a.stats.calm - b.stats.calm)[0] || party[0];
      if (party.length && rng() < 0.16 - 0.03 * slow.stats.calm) {
        const gone = [slow, ...party.filter(x => carrierOf(party, x) === slow || escortOf(run, party, x) === slow)];
        for (const g of gone) { g.status = 'lost'; g.lostWhy = `${post.place} 갈대밭에서 물러서다 붙잡혔다`; g.lostTurn = T; cs.lost.push(g.id); }
        cs.party = cs.party.filter(id => !cs.lost.includes(id));
        cs.retreatLost = slow.id;
      }
      const cause = `둑 위에서 경비들이 기다리고 있었다 — ${ambushBasis()}${cs.retreatLost ? ` · ${slow.name}(침착 ${slow.stats.calm})이 가장 늦게 기었다` : ''}`;
      if (cs.retreatLost) lossBeat(run, cs, `${MONTHS[T].num}월 ${night.day}일 ${post.place} 갈대밭에서 물러서다 붙잡혔다`, cause);
      finishAbort(run, cs, cs.retreatLost ? `갈대 속을 기어 물러섰다. ${listJ(cs.lost.map(id => memberById(run, id).name), '는', '은')} 손전등에 걸려 돌아오지 못했다` : '갈대 속을 기어 물러섰다', cause, 2); return cs;
    }
    if (cs.ambush && choice === 'go') { cs.ambushGo = true; payoff(run, 'tip', `경비들이 기다리고 있었다 — ${cs.svc ? PEOPLE[cs.svc].name + '에게 한 말 그대로였다' : '누군가 보았다'}`); }
    if (cs.decoyed) payoff(run, 'decoy', `${PEOPLE[cs.decoyed].name}에게 흘린 거짓 날짜 — 그 밤 경비들은 다른 곳에 있었다`);
    if (night.f.includes('snow') && items.cloth) payoff(run, 'gear_cloth', `${snowWord(T)} 오는 밤, ${listJ(party.map(m => m.name), '가', '이')} 흰 천을 뒤집어쓰고 둑을 기었다`);
    const TM = truthModel(run, d, viewOf(cs));
    const risk = TM.real.B;
    cs.bankRisk = risk;
    const caught = rng() < risk;
    cs.pending = null;
    const onIceB = riverKind(T) === 'ice';
    const darkPost = ['empty', 'cairn', 'bribed'].includes(s);
    const lit = ['one', 'two', 'patrol', 'dog', 'dogin'].includes(s);
    const stateText = { empty: `${post.name}에 불이 꺼져 있었다. 아무도 없었다.`, cairn: `${post.name} 둑 위에 경비가 서 있었다. 밤새 움직이지 않았다. 돌탑이었다.`, bribed: `${post.name}의 경비가 등을 돌리고 담배를 피웠다.`, one: `${post.name}에 경비 하나. 탐조등이 천천히 돌았다.`, dogin: `${post.name} 개집이 비어 있었다. 경비도 초소 안 난롯가에 있었다. 탐조등만 가끔 돌았다.`, patrol: `${post.name} 쪽 탐조등이 켜져 있었다. 돌탑 옆으로 순찰 하나가 둑을 걸어왔다. 진짜 사람이었다.`, two: `${post.name}에 경비가 둘이었다. 탐조등이 둘.`, dog: `${post.name}에 경비 하나, 그리고 개가 있었다. 개가 바람 쪽으로 코를 들었다.` }[s] || '둑 위에 사람이 많았다.';
    const slip = onIceB ? '얼음 위에서 미끄러지는 소리가 났다.' : '물가 자갈이 발밑에서 소리를 냈다.';
    const onPath = run.flags.pathFrom && run.flags.pathPost === cs.plan.post && cs.plan.method !== 'broker';
    const b = beat(cs, { id: 'bank', art: art('bank', lit ? 'lit' : ''), title: '강둑', text: [stateText, onPath && !caught ? (lit ? '갈대가 꺾인 데로 들어가 수로를 따라 기었다. 탐조등 빛은 수로 둑에 걸려 머리 위로 넘어갔다 — 들은 그대로였다.' : '갈대가 꺾인 데로 들어가 수로를 따라 둑을 내려갔다.') : caught ? (darkPost ? `${slip} 옆 초소 탐조등이 이쪽으로 돌았다.` : s === 'dog' ? '개가 짖기 시작했다. 탐조등이 갈대 위에서 멈췄다.' : '탐조등이 갈대 위에서 멈췄다.') : lit ? '빛이 지나간 틈에 갈대를 헤치고 둑을 내려갔다.' : '갈대를 헤치고 둑을 내려갔다.'], basis: stageBasis(TM, 'bank', !caught), ok: !caught, tags: { sky: skyOf(night), lit, dark: s === 'empty', n: party.length } });
    if (caught) {
      // 업힌 사람은 업은 사람과, 13살 미만 아이는 손잡은 보호자와 운명을 같이한다(혼자 갈대밭으로 달아날 수 없다)
      const tied = m => carrierOf(party, m) || escortOf(run, party, m);
      const free = party.filter(m => !tied(m));
      for (const m of free) {
        const pTaken = clamp(0.62 - 0.06 * m.stats.calm, 0.25, 0.6);
        if (rng() < pTaken) { m.status = 'lost'; m.lostWhy = `${post.place} 강둑에서 붙잡혔다`; m.lostTurn = T; cs.lost.push(m.id); } else cs.back.push(m.id);
      }
      const cap = Math.max(1, Math.floor(free.length / 2));
      while (cs.lost.length > cap) { const keep = cs.lost.map(id => memberById(run, id)).sort((a, b) => b.stats.calm - a.stats.calm)[0]; keep.status = 'ok'; keep.lostWhy = null; keep.lostTurn = null; cs.lost = cs.lost.filter(id => id !== keep.id); cs.back.push(keep.id); }
      for (const m of party.filter(x => carrierOf(party, x))) { const c = carrierOf(party, m); if (cs.lost.includes(c.id)) { m.status = 'lost'; m.lostWhy = `${post.place} 강둑에서 붙잡혔다 — 업혀 있던 등과 함께`; m.lostTurn = T; cs.lost.push(m.id); } else cs.back.push(m.id); }
      b.cause = cs.ambushGo ? `둑 위에서 경비들이 기다리고 있었다 — ${cs.leakPath || '누군가 계획을 알렸다'} · ${ruleLine}` : darkPost ? `초소는 ${s === 'empty' ? '비어 있었지만' : s === 'cairn' ? '돌탑이었지만' : '등을 돌렸지만'} 남은 위험(${night.moon ? '보름달 · ' : ''}침착·인원)에 걸렸다 — 옆 초소 탐조등` : `탐조등에 걸렸다 — ${ruleLine}${night.moon ? ' · 보름' : ''}`;
      cs.caughtBeat = b;
      // 아이: 보호자가 붙잡히면 함께 · 보호자가 빠져나와도 손전등이 아이에게 멈출 수 있다 — 그때만 플레이어가 고른다(손을 놓는다 / 끝까지 잡는다)
      for (const k of party.filter(x => escortOf(run, party, x))) {
        const e = escortOf(run, party, k);
        if (cs.lost.includes(e.id)) { k.status = 'lost'; k.lostWhy = `${post.place} 강둑에서 붙잡혔다 — ${e.name}의 손을 잡은 채`; k.lostTurn = T; cs.lost.push(k.id); }
        else if (!cs.handCase && rng() < 0.3) { cs.back.push(k.id); cs.handCase = { kid: k.id, escort: e.id }; }
        else cs.back.push(k.id);
      }
      if (cs.handCase) {
        const kid = memberById(run, cs.handCase.kid), es = memberById(run, cs.handCase.escort);
        b.text.push(`손전등이 ${kid.name} 쪽에서 멈췄다. ${es.name}의 손에 ${kid.name}의 작은 손이 걸려 있다.`);
        cs.pending = { id: 'hand', prompt: `${kid.name}의 손`, options: [{ id: 'hold', label: '끝까지 잡는다', sub: `${es.name}도 함께 붙잡힌다 — 둘은 함께 있다` }, { id: 'let', label: '손을 놓는다', sub: `${es.name}는 갈대 속으로 빠져나온다 — ${kid.name}는 붙잡힌다(아이는 풀려나기도 한다지만, 그 밤엔 아무것도 알 수 없다)` }] };
        return cs;
      }
      finishCaught(run, cs); return cs;
    }
    cs.step = 2; return cs;
  }
  if (cs.step === 2) {
    const party = ms(run, cs);
    const m0 = month(run);
    const rk = riverKind(T);
    const onIce = rk === 'ice';
    const one = party.length === 1;
    const light = party.find(m => m.traits.includes('light'));
    const guarded = ['one', 'two', 'patrol', 'dog', 'dogin'].includes(cs.state);
    if (!choice) {
      // 고를 것마다 같은 셈으로 미리 보여 준다
      // 고를 것마다 같은 셈 — 평균 등급에 '누가 위험을 지는지'(가장 위험한 사람)를 붙인다: 셋이 같은 등급이어도 갈림이 보이게
      const lvl = ch => { const E = evalChoice(run, d, cs, ch); const top = [...E.people].sort((a, b) => b.ice - a.ice)[0]; return `얼음·물 ${riskWord(E.iceMean)}${party.length > 1 && top ? ` · 가장 위험: ${top.name}(${riskWord(top.ice)})` : ''}`; };
      const opts = [];
      // '가장 가벼운 사람 먼저'는 얼음에서만(증언 #3) — 13살 미만이면 어른이 뒤에서 허리끈을 잡은 채로만. 물(여울·불어난 물)에서는 아이를 업거나 안는다.
      if (light && !one && onIce) { const kidL = ageOf(light) < 13; const holder = kidL ? party.filter(x => x !== light && ageOf(x) >= 13 && !x.traits.includes('carried')).sort((a, b) => b.stats.str - a.stats.str)[0] : null; if (!kidL || holder) opts.push({ id: 'light', label: kidL ? `가장 가벼운 ${J(light.name, '가', '이')} 앞에서 얼음을 짚는다 — ${J(holder.name, '가', '이')} 뒤에서 허리끈을 잡는다` : `가장 가벼운 ${J(light.name, '가', '이')} 먼저`, sub: `${J(light.name, '가', '이')} ${kidL ? '앞에서' : '혼자 먼저'} 얼음을 시험한다 — ${light.name}의 위험 ▲▲ · 나머지 ▼ · 무사해도 마음에 남는다 · 예상 ${lvl('light')}` }); }
      const ride = party.find(x => carrierOf(party, x));
      opts.push(onIce ? { id: 'crawl', label: one ? '엎드려 기어 간다' : ride ? `${J(carrierOf(party, ride).name, '는', '은')} ${J(ride.name, '를', '을')} 업은 채 몸을 낮춰 걷고, ${party.length > 2 ? '나머지는 엎드려 기어 간다' : '한 발씩 얼음을 짚는다'}` : '다 같이 엎드려 기어 간다', sub: `계획대로 · 덜 위험하다 · 기력 −1 · 예상 ${lvl('crawl')}` } : { id: 'crawl', label: one ? '물살을 비스듬히 받으며 천천히 간다' : waterKids(party).length ? `${waterKids(party).map(([k, a]) => `${J(a.name, '가', '이')} ${J(k.name, '를', '을')} 업고`).join(', ')}, 서로 허리끈을 잡고 간다` : '서로 허리끈을 잡고 간다', sub: `계획대로 · 덜 위험하다 · 기력 −1 · 예상 ${lvl('crawl')}` });
      opts.push({ id: 'wait', label: onIce ? '얼음 소리가 멎을 때까지 기다린다' : '물살이 잦을 때까지 기다린다', sub: (guarded ? '조금 덜 위험하다 · 그동안 이 초소 경비의 탐조등이 돌아올 수 있다' : '조금 덜 위험하다 · 오래 머무는 만큼 춥다(기력 −1)') + ` · 예상 ${lvl('wait')}` });
      cs.pending = { id: 'ice', prompt: riverPrompt(T, cs.plan.post), options: opts };
      const ib = beat(cs, { id: 'ice', art: art('ice'), title: onIce ? '얼음' : '물', text: [cs.pending.prompt], ok: true, warn: true, tags: { river: rk, sky: skyOf(night), n: party.length } });
      ib.basis = `지금 ${onIce ? '얼음' : '물'}: ${m0.num}월 ${m0.river} · ${post.short} — ${snap(run).ice || plan.method === 'guide' ? hazWord(hazardTrue(run, plan.post)) : `? 모른다(${snap(run).ferryMet ? '어부를 만났지만 이달 얘기는 듣지 못했다' : '어부를 만나지 않았다'})`}`;
      return cs;
    }
    cs.pending = null;
    cs.iceChoice = choice;
    if (choice === 'wait' && guarded && rng() < (cs.bankRisk || 0) * 0.4) {
      const why = `기다리는 사이 ${post.name}의 탐조등이 돌아왔다 — 그 초소엔 경비가 있었다`;
      beat(cs, { id: 'ice2', art: art('bank', 'lit'), title: '기다림', text: ['기다리는 사이 탐조등이 돌아왔다.', onIce ? (one ? '엎드린 채 얼음 위를 기어 되돌아갔다.' : '모두 엎드린 채 얼음 위를 기어 되돌아갔다.') : (one ? '물을 거슬러 이쪽 기슭으로 되돌아갔다.' : '모두 물을 거슬러 이쪽 기슭으로 되돌아갔다.')], basis: `건너며 고른 것: 기다렸다 — ${why}`, ok: false, tags: { lit: true } });
      finishAbort(run, cs, onIce ? '얼음 위에서 되돌아왔다' : '물속에서 되돌아왔다', why, 1); return cs;
    }
    const TM = truthModel(run, d, viewOf(cs));
    const lightFirst = choice === 'light' ? light : null;
    const hired = ['guide', 'broker'].includes(plan.method);
    const out = [];
    const fell = onIce ? '빠졌다' : '물살에 휩쓸렸다', fellWhen = onIce ? '빠졌을' : '물살에 휩쓸렸을';
    // 업은 사람을 먼저 판정한다 — 업은 사람이 빠지면 등에 업힌 사람도 같이 물에 잠긴다(따로 굴리지 않는다)
    const riderDone = new Set();
    const order = [...TM.real.people].sort((a, b) => (memberById(run, a.id).traits.includes('carried') ? 1 : 0) - (memberById(run, b.id).traits.includes('carried') ? 1 : 0));
    for (const P of order) {
      const m = memberById(run, P.id);
      if (!cs.party.includes(m.id) || riderDone.has(m.id)) continue;
      if (rng() >= P.pIce) continue;
      const rider = party.find(x => x !== m && carrierOf(party, x) === m && cs.party.includes(x.id));
      if (rider) riderDone.add(rider.id);
      const riderT = rider ? ` 등에 업힌 ${rider.name}도 함께 ${onIce ? '얼음물에' : '물에'} 잠겼다.` : '';
      const why = TM.plan.factors.filter(f => f.who === m.id && !f.quiet).map(f => f.t.replace(/^[^:]+: /, ''));
      const cause = why.length ? why.join(', ') : `${ICE_WORD[m0.ice]} 자체가 ${hazWord(hazardTrue(run, plan.post))}${plan.post === run.rules.cairn?.p ? (onIce ? '(돌탑 자리는 빙판이 고르지 않다)' : '(돌탑 자리는 물살이 세다)') : ''}`;
      const carrier = carrierOf(party, m);
      const savedBy = items.rope ? '밧줄' : party.find(x => x !== m && isStrong(x)) || (hired ? { name: plan.method === 'guide' ? '어부' : '안내인' } : null);
      const crutchFell = m.traits.includes('crutch') ? (onIce ? `${m.name}의 목발이 얼음 위에서 미끄러졌다. ` : `${m.name}의 목발이 물살에 걸렸다. `) : '';
      const backFell = carrier ? `${J(m.name, '가', '이')} ${carrier.name}의 등에서 미끄러졌다. ` : '';
      if (rng() < P.save) {
        chg(run, 'hp', -2, m); cs.wet.push(m.id);
        if (rider) { chg(run, 'hp', -2, rider); cs.wet.push(rider.id); }
        out.push(`${crutchFell}${backFell}${J(m.name, '가', '이')} ${fell}(${cause}).${riderT} ${rider && savedBy && savedBy !== '밧줄' ? `${J(savedBy.name, '가', '이')} 두 사람을 한꺼번에 끌어올렸다. ${J(rider.name, '는', '은')} ${m.name}의 목을 끝내 놓지 않았다` : savedBy === '밧줄' ? '밧줄이 팽팽해졌다' : savedBy ? (crutchFell ? `${J(savedBy.name, '가', '이')} 허리끈을 놓지 않고 ${J(m.name, '를', '을')} 끌어냈다. 둘 다 숨이 끊길 듯 기침했다` : `${J(savedBy.name, '가', '이')} 팔을 잡아 끌어올렸다`) : (onIce ? '스스로 얼음 끝을 붙잡았다' : '스스로 바닥을 딛고 일어섰다')}.`);
        if (savedBy === '밧줄') payoff(run, 'gear_rope', `${J(m.name, '가', '이')} ${fellWhen} 때 밧줄이 팽팽해졌다${rider ? ` — 등에 업힌 ${rider.name}까지` : ''}`, true);
        if (savedBy && savedBy !== '밧줄') (cs.saves = cs.saves || []).push({ who: m.name, by: savedBy.name });
      } else {
        cs.back.push(m.id); chg(run, 'hp', -2, m);
        if (rider) chg(run, 'hp', -2, rider);
        out.push(`${crutchFell}${backFell}${J(m.name, '가', '이')} ${fell}(${cause}).${riderT} ${onIce ? '얕은 데로 겨우 기어 이쪽 기슭으로 돌아갔다' : '물살에 밀려 이쪽 기슭으로 돌아갔다'}${savedBy ? '' : ' — 끌어 줄 사람도 밧줄도 없었다'}.`);
      }
    }
    // 업은 사람이 되돌아가면 업힌 사람도 함께 되돌아간다
    for (const m of party) { const c = carrierOf(party, m); if (c && cs.back.includes(c.id) && !cs.back.includes(m.id)) { cs.back.push(m.id); out.push(`${J(m.name, '는', '은')} ${c.name}의 등에 업힌 채 함께 이쪽 기슭으로 돌아갔다.`); } }
    if (choice === 'crawl' || (choice === 'wait' && !guarded)) for (const m of party) chg(run, 'hp', -1, m);
    cs.party = cs.party.filter(id => !cs.back.includes(id));
    const made = cs.party.map(id => memberById(run, id).name);
    if (run.flags.ferryTip) { const TD = run.iceTold?.[T]; const worst = TD && ['나쁨', '아주 나쁨'].includes(TD.words[plan.post]); payoff(run, 'gift_ferry', worst ? `어부가 알려 준 ${onIce ? '시간(새벽 두 시)' : '물때'}에 나섰다 — 곳은 어부가 ${TD.words[plan.post]}이라던 ${post.place}였다` : made.length ? `어부가 알려 준 물때에 맞춰 ${listJ(made, '가', '이')} 건넜다` : `어부가 알려 준 물때에 나섰지만 — 그 밤은 ${onIce ? '얼음이' : '물살이'} 더 셌다`, worst ? null : made.length > 0); }
    if (plan.post === run.rules.cairn?.p) (run.flags.roughKnown = run.flags.roughKnown || {})[plan.post] = true; // 겪어 본 험한 자리는 다음 계획에 들어간다
    if (items.pole) {
      // 장대의 공은 장대를 쥔 사람에게(깎은 사람이 함께 갔으면 그 사람 — 그가 밀려났으면 그대로 말한다)
      const pb = memberById(run, run.flags.poleBy), pIn = pb && party.includes(pb);
      const how = onIce ? '장대를 얼음 위에 가로로 걸치고' : '장대로 물 깊이를 짚으며';
      if (pIn && cs.back.includes(pb.id)) payoff(run, 'gear_pole', `${J(pb.name, '는', '은')} 장대로 ${onIce ? '얼음을' : '바닥을'} 짚었지만 — ${onIce ? '얼음이' : '물살이'} 더 셌다${made.length ? ` (${listJ(made, '는', '은')} 건넜다)` : ''}`, false);
      else if (pIn) payoff(run, 'gear_pole', `${how} ${J(pb.name, '가', '이')} 건넜다${made.length > 1 ? ` — ${made.filter(x => x !== pb.name).join(', ')}도 뒤따랐다` : ''}`, true);
      else payoff(run, 'gear_pole', made.length ? `${pb ? `${pb.name}의 장대 — ` : ''}${how} ${listJ(made, '가', '이')} 건넜다` : `장대로 ${onIce ? '얼음을' : '바닥을'} 짚었지만 — 그 밤은 ${onIce ? '얼음이' : '물살이'} 더 셌다`, made.length > 0);
    }
    if (items.rope && !run.cb.gear_rope?.payOk) payoff(run, 'gear_rope', made.length ? `건너는 밤 밧줄로 서로를 묶었다 — ${listJ(made, '가', '이')} 건넜다` : '밧줄로 서로를 묶었지만 — 그 밤은 아무도 건너지 못했다', made.length > 0);
    if (lightFirst) {
      const par = party.filter(x => x !== lightFirst).sort((a, b) => b.stats.calm - a.stats.calm)[0];
      chg(run, 'mor', -1, lightFirst); if (par) chg(run, 'mor', -1, par); chg(run, 'trust', -1);
      cs.lightCost = `${lightFirst.name}의 작은 뒷모습이 ${onIce ? '얼음' : '물'} 위에서 멀어지는 동안 아무도 숨을 쉬지 못했다.${par ? ` ${J(par.name, '는', '은')} 그 뒷모습을 오래 잊지 못했다.` : ''}`;
      run.flags.lightFirst = { turn: T, name: lightFirst.name };
      setup(run, 'light_first', `${J(lightFirst.name, '를', '을')} 먼저 ${onIce ? '얼음' : '물'} 위로 보냈다`);
      payoff(run, 'light_first', cs.back.includes(lightFirst.id) ? `${J(lightFirst.name, '는', '은')} 돌아왔다 — 그 뒷모습은 남았다` : `${J(lightFirst.name, '는', '은')} 무사했다 — 그 뒷모습은 남았다`);
    }
    const carried = party.find(x => carrierOf(party, x));
    const head = { light: `${lightFirst?.name}의 작은 뒷모습이 먼저 멀어졌다.${cs.back.includes(lightFirst?.id) ? '' : ' 건너편에서 손을 흔들었다.'}`, crawl: onIce ? (one ? `${J(party[0].name, '는', '은')} 엎드려 기었다. 얼음이 볼에 붙었다.` : '다 같이 엎드려 기었다. 얼음이 볼에 붙었다.') : (one ? `${J(party[0].name, '는', '은')} 물살을 비스듬히 받으며 한 걸음씩 옮겼다.` : (carried && party.length === 2 ? `${J(carrierOf(party, carried).name, '가', '이')} ${J(carried.name, '를', '을')} 업고 한 걸음씩 옮겼다. 물이 옷 속으로 스몄다.` : waterKids(party).length ? `${waterKids(party).map(([k, a]) => `${J(a.name, '가', '이')} ${J(k.name, '를', '을')} 업었다`).join('. ')}. 서로 허리끈을 잡고 한 걸음씩 옮겼다. 물이 옷 속으로 스몄다.` : '서로 허리끈을 잡고 한 걸음씩 옮겼다. 물이 옷 속으로 스몄다.')), wait: onIce ? '얼음 소리가 멎을 때까지 숨을 셌다.' : '물살이 잦을 때까지 숨을 셌다.' }[choice];
    const calmLine = onIce ? (one ? '빠지지 않았다.' : '아무도 빠지지 않았다.') : (one ? '휩쓸리지 않았다.' : '아무도 휩쓸리지 않았다.');
    const bb = beat(cs, { id: 'ice', art: crossArt({ turn: T, night, beat: 'ice', outcome: choice, n: party.length, rope: !!items.rope }), title: onIce ? '얼음' : '물', text: [head, ...traitBeats(run, party, onIce, hired, cs), ...(out.length ? out : [calmLine]), ...(cs.lightCost ? [cs.lightCost] : [])], ok: !out.length, tags: { river: rk, sky: skyOf(night), n: party.length } });
    bb.basis = addBasis(stageBasis(TM, 'ice', !out.length), party.length > 1 ? `사람마다(얼음·물 단계만): ${TM.real.people.map(x => `${x.name} ${riskWord(x.ice)}`).join(' · ')}` : '');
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
      line(run, { text: `아무도 건너편에 닿지 못했다. ${listJ(names(run, cs.back), '는', '은')} 젖은 채 갈대밭으로 돌아왔다.`, d: [], why: '얼음·물에서 모두 되돌아왔다', tag: 'cross' });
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
// 강둑에서 걸린 밤의 정리(아이 손 선택이 있으면 그 뒤에): 결과 문장 · 판정 근거(침착 표는 본문이 아니라 근거 칸) · 보고 줄 · 잃은 장면
function finishCaught(run, cs) {
  const b = cs.caughtBeat, T = run.turn, post = POSTS[cs.plan.post], night = cs.night;
  const party = cs.start.map(id => memberById(run, id));
  cs.back = [...new Set(cs.back)].filter(id => !cs.lost.includes(id));
  const ln = names(run, cs.lost), bn = names(run, cs.back);
  b.text.push(ln.length ? `${listJ(ln, '는', '은')} 돌아오지 못했다.${bn.length ? ` ${listJ(bn, '는', '은')} 갈대밭으로 ${bn.length > 1 ? '흩어져 ' : '기어 '}돌아왔다.` : ''}` : party.length > 1 ? '모두 흩어져 갈대밭으로 돌아왔다.' : `${J(party[0].name, '는', '은')} 갈대밭으로 기어 돌아왔다.`);
  const tiedLine = party.filter(x => carrierOf(party, x) || escortOf(run, party, x)).map(x => carrierOf(party, x) ? `${J(x.name, '는', '은')} ${carrierOf(party, x).name}의 등에 업혀 있었다` : `${J(x.name, '는', '은')} ${escortOf(run, party, x).name}의 손을 잡고 있었다`);
  const who = party.filter(m => !carrierOf(party, m) && !escortOf(run, party, m)).map(m => `${m.name}(침착 ${m.stats.calm}) ${cs.lost.includes(m.id) ? '붙잡힘' : '빠져나옴'}`).join(' · ');
  const detail = party.length > 1 ? `누가 빠져나왔나(침착이 높을수록 덜 잡힌다 · 한 밤에 절반 넘게 잡히지는 않는다): ${who}${tiedLine.length ? ` · ${tiedLine.join(' · ')} — 함께 판정${cs.handChoice ? (cs.handChoice === 'let' ? ' · 손을 놓았다(내 선택)' : ' · 끝까지 잡았다(내 선택)') : ''}` : ''}` : `혼자였다 — 탐조등을 피할 다른 그림자가 없었다(침착 ${party[0].stats.calm})`;
  b.basis = addBasis(b.basis, detail);
  line(run, { text: `${post.place} 강둑에서 들켰다.${ln.length ? ` ${listJ(ln, '는', '은')} 돌아오지 못했다.` : ''}${bn.length ? ` ${listJ(bn, '는', '은')} 갈대밭으로 돌아왔다.` : ''}`, d: [chg(run, 'watch.river', 2)], why: `${b.cause} · ${who}${tiedLine.length ? ' · ' + tiedLine.join(' · ') : ''} · 들킨 밤이라 강가 경계가 세졌다`, tag: ln.length ? 'lost' : 'cross' });
  cs.party = [];
  if (cs.lost.length) lossBeat(run, cs, `${MONTHS[T].num}월 ${night.day}일 ${post.place} 강둑에서 붙잡혔다`, b.basis);
  finish(run, cs);
}
function stateRuleLine(run, s, post) {
  const R = run.rules;
  return s === 'empty' ? `${post.name} 빔 — 규칙: ${FEATURES[R.gap.f].name}엔 ${post.name}가 빈다` : s === 'cairn' ? `${post.name} 경비는 돌탑 — 사람이 보지 않는다` : s === 'patrol' ? `${post.name}는 돌탑이지만 — 규칙: ${FEATURES[R.cairn.f].name}엔 교대 순찰이 그 둑까지 돈다` : s === 'two' ? `${post.name} 경비 둘 — 규칙: ${FEATURES[R.surge.f].name}엔 ${post.name} 경비가 둘` : s === 'dog' ? `${post.name}에 개 — 규칙: ${FEATURES[R.dog.f].name}이 아니면 ${post.name}엔 개가 있다` : `${post.name} 경비 하나(평소)`;
}

// 잃는 순간은 따로 된 장면으로: 남은 사람 시점, 퍼센트 없음, 묘사 절제. 판정 근거도 붙인다.
function lossBeat(run, cs, where, basis = '') {
  const lost = cs.lost.map(id => memberById(run, id));
  const witness = cs.back.map(id => memberById(run, id)).find(m => m && m.status === 'ok') || null;
  const waiter = witness ? null : alive(run).find(m => m.loc === 'river') || null;
  cs.beats.push({ id: 'caught', art: crossArt({ turn: run.turn, night: cs.night, beat: 'caught' }), title: witness ? '놓친 손' : '돌아오지 않은 밤', text: caughtScene(run, lost, witness, where, waiter), basis: basis || where, ok: false, cause: where, tags: { lit: true } });
  registerLoss(run, lost, where, cs.start);
}
function finishAbort(run, cs, what, cause, watch) {
  const ids = [...cs.party];
  cs.back.push(...cs.party); cs.party = [];
  cs.pending = null;
  const last = run.turn >= LAST_TURN;
  if (ids.length) beat(cs, { id: 'back', art: 'cx_retreat', title: '물러섬', text: [`${what}.`, `왜: ${cause}.`, `${listJ(names(run, ids), '는', '은')} 물안으로 돌아왔다.${last ? ' 그리고 이달이 마지막이었다.' : ' 강은 다음 달에도 그 자리에 있다.'}`], basis: `물러선 까닭 — ${cause} · 강가 경계 +${watch}`, ok: false, cause });
  line(run, { text: `건너기를 접었다(${ids.map(id => memberById(run, id).name).join(', ')}): ${what}.`, d: [chg(run, 'watch.river', watch)], why: `${cause} · 움직임이 눈에 띄어 강가 감시가 올랐다`, tag: 'cross' });
  finish(run, cs);
}
function finish(run, cs) {
  // 쓴 순찰 시간이 맞았는지는 둑에 내려가 보면 안다 — 다음 계획부터 거짓으로 드러난 시간은 고르지 못한다
  { const PT = run.patrol && run.turn >= run.patrol.turn && !['guide', 'broker'].includes(cs.plan.method) && cs.beats.some(b => b.id === 'bank' && !b.warn) ? patrolPick(run, { ...cs.plan, who: [...cs.start] }) : null; if (PT) (run.patrolKnown = run.patrolKnown || {})[PT.pid] = run.people[PT.pid].informant ? 'false' : 'true'; }
  // 매복이 간 밤: 그 초소를 같은 밤 지켜본 기록은 '불 꺼짐'으로 보였어도 경비가 갈대 속에 숨어 있었다 — 표시하고 가설 근거에서 뺀다
  if (cs.ambush) for (const r of run.records.filter(x => x.turn === run.turn && x.day === cs.night.day && x.posts[cs.plan.post] != null && !x.ambush)) { r.ambush = cs.plan.post; if (run.cur) news(run, { kind: 'record', id: r.id, text: `관찰 기록 #${r.id}: 그 밤 ${POSTS[cs.plan.post].name}는 ${STATE_WORD[r.posts[cs.plan.post]] || '그렇게 보였지만'} — 매복이 갈대 속에 숨어 있던 밤이다(가설 근거에서 뺀다)` }); }
  // 아무도 못 건넌 밤이라도 둑에서 직접 본 초소 상태는 관찰 기록으로 남긴다(매복 밤은 빼고) — '목숨 걸고 본 밤을 수첩이 모른다'
  if (cs.state && !cs.crossed.length && !cs.ambush && cs.plan.method !== 'broker' && !cs.bankRec) {
    const seen = { empty: 'empty', cairn: 'still', patrol: 'patrol', two: 'two', dog: 'dog', one: 'one', bribed: 'one', dogin: 'one' }[cs.state];
    if (seen) { cs.bankRec = true; const nm = cs.start.map(id => memberById(run, id)?.name).filter(Boolean).join('·'); run.records.push({ id: run.recSeq++, turn: run.turn, nightIdx: run.nights[run.turn].indexOf(cs.night), day: cs.night.day, f: [...cs.night.f], moon: cs.night.moon, posts: { [cs.plan.post]: seen }, by: 'bank', byName: `${nm}(건너다 둑에서 본 밤)`, rel: 3, wrong: null, truth: { [cs.plan.post]: cs.state } }); if (run.cur) news(run, { kind: 'rumor', text: `관찰 기록에 남았다: ${MONTHS[run.turn].num}월 ${cs.night.day}일 ${POSTS[cs.plan.post].name} — 둑에서 직접 본 것` }); }
  }
  cs.done = true;
  cs.pending = null;
  if (cs.svc && !cs.ambush && run.cb.tip && !run.cb.tip.payText) payoff(run, 'tip', `${PEOPLE[cs.svc].name}에게 한 말은 새지 않았다 — 그 밤 둑은 조용했다`);
  for (const id of cs.back) { const m = memberById(run, id); if (m && m.status === 'ok') m.loc = 'river'; }
  if (cs.crossed.length && run.crossedTurn == null) run.crossedTurn = run.turn;
  // 나눠 건넌 판: 먼저 건넌 사람들의 거처(건너편에서 기다리는 달 · 재회 뒤에도 이어 쓴다)
  if (cs.crossed.length && alive(run).some(m => m.loc !== 'far' && !cs.crossed.includes(m.id))) run.flags.farHide = run.flags.farHide || 'shed';
  if (cs.crossed.length) for (const id of cs.crossed) memberById(run, id).crossedTurn = run.turn;
  // 날을 알았는데 둑이 조용했던 사람: 기록만 남긴다(소거는 플레이어가 — 'Confirmed' 자동 표시 없음)
  if (cs.beats.some(b => b.id === 'bank' && !b.warn) && !cs.ambushMet) { const kd = knowers(run, cs.plan).date; if (kd.length) (run.quietDates = run.quietDates || []).push({ turn: run.turn, names: kd.map(k => k.name) }); }
  run.crossings.push({ turn: run.turn, gear: { pole: cs.items?.pole || 0, rope: cs.items?.rope || 0, cloth: cs.items?.cloth || 0 }, ferryTip: !!run.flags.ferryTip, state: cs.state || null, pred: cs.pred || null, plan: cs.plan, night: cs.night, start: [...cs.start], crossed: [...cs.crossed], back: [...cs.back], lost: [...cs.lost], ambush: cs.ambushMet ? cs.ambush : null, leaker: cs.ambushMet ? cs.leaker : null, leakPath: cs.ambushMet ? cs.leakPath : null, decoyed: cs.beats.some(b => b.id === 'bank' && !b.warn) ? cs.decoyed : null, reachedBank: cs.beats.some(b => b.id === 'bank'), beats: cs.beats.map(b => ({ id: b.id, title: b.title, basis: b.basis, ok: b.ok, warn: !!b.warn, art: b.art, text: b.text, tags: b.tags, cause: b.cause })) });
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
  const rules = run.rules.kinds.map(k => { const x = h[k] || {}, T = run.rules[k]; const full = x.p != null && (k === 'cairn' || x.f != null); const partial = !full && x.p != null ? `${POSTS[x.p].name}${{ gap: '가 빈다', surge: ' 경비가 둘', dog: '엔 개', cairn: '의 경비는 돌탑' }[k]} · 조건은 비워 둠` : null; return { kind: k, truth: rt[k], mine: full ? mineText[k](x) : partial, right: full && x.p === T.p && x.f === T.f, half: x.p === T.p && x.f !== T.f, blankF: x.f == null }; });
  const people = Object.values(run.people).map(p => {
    const hard = p.clues.filter(c => c.kind === 'hard');
    return { id: p.id, name: PEOPLE[p.id].name, informant: p.informant, mark: p.mark, met: p.met, told: p.told, key: p.informant ? (hard[0]?.text || ((p.queue.find(c => c.kind === 'hard') ? clueText(p.queue.find(c => c.kind === 'hard')) : '') + (p.clues.some(c => c.source === 'meet') || p.met > 0 ? (p.wasHost || LODGING_HOST(run) === p.id ? ' (숙소 주인으로 곁에 있었지만 마주 앉아 캐묻지 않아 듣지 못한 단서)' : ' (만났지만 그 이야기까지는 듣지 못한 단서)') : ' (만나지 않아 듣지 못한 단서)'))) : (p.clues.find(c => c.kind === 'explain')?.text || ''), plight: p.informant ? PEOPLE[p.id].plight : '', right: p.mark === 'unknown' ? null : (p.mark === 'doubt') === p.informant };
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
  // 같은 걸 다른 데서 이미 얻었으면 '놓친 것'이 아니다(교대 시간을 옥이·순덕에게 들었으면 경비병은 빼고, 얼음 상태를 들었으면 어부는 뺀다)
  const gotElsewhere = pid => (pid === 'guard' && run.patrolTold && run.patrolTold.pid !== 'guard') || (pid === 'ferry' && Object.keys(run.iceInfo || {}).length > 0) || (pid === 'oki' && run.flags.farHide === 'oki');
  for (const p of R.people) if (p.id !== 'chief' && !p.informant && !metAny(run, p.id) && PEOPLE[p.id].region === 'river' && !gotElsewhere(p.id)) missed.push({ pid: p.id, text: `${p.name}${josa(p.name, '를', '을')} 한 번도 만나지 않았다 — 밀고자가 아니었다. 만났다면 ${GIFT_HINT[p.id] || '도움을 받았을지도 모른다'}.` });
  if (run.records.length < 3) missed.push({ text: `관찰 기록이 ${run.records.length}건뿐이었다. 같은 밤 특징을 비교하려면 서너 건이 필요하다.` });
  for (const r of R.rules) if (!r.mine) missed.push({ text: `${KIND_NAME[r.kind]} 규칙은 가설로 세우지 않았다: ${r.truth}` });
  return missed;
}
const GIFT_HINT = { han: '건너편 숨을 곳을 얻었을 것이다', sunduk: '건너편 옷 한 벌을 얻었을 것이다', ferry: '얼음·물 상태를 알았을 것이다', guard: '교대 시간을 들었을 것이다', oki: '언니 집 주소를 얻었을 것이다' };
export function journeyAvoided(run) {
  const R = reveal(run);
  // 실제로 아무것도 알지 못한 밀고자만 '피한 것' — 원장(ledger.js)에 한 번도 '알았다'·'흘렸다'로 나오지 않고, 만남·부탁·맡김·숙소·노래·쪽지도 없던 사람
  const knewEver = pid => { const pp = run.people[pid]; return metAny(run, pid) || pp.told || pp.used || pp.wasHost || pp.heardSong || pp.note || run.crossings.some(c => c.leaker === pid) || knewEverLog(run, pid); };
  return R.people.filter(p => p.informant && !knewEver(p.id)).map(p => ({ pid: p.id, text: `${p.name}${josa(p.name, '를', '을')} 한 번도 만나지 않았다 — ${p.name}${josa(p.name, '가', '이')} 밀고자였다. 우리 거처도 날도 몰랐으니 흘릴 것도 없었다(원장에 한 번도 나오지 않는다).` }));
}
export { leakedEver };
// 돌아보기 '피하지 못한 것': 만나지 않고도(장터 소문·떠나던 밤) 흘린 밀고자 — 원장에서만
export function journeyHiddenLeaks(run) {
  const out = [];
  for (const pid of run.informants) {
    const L = (run.leakLog || []).filter(x => (x.who || []).includes(pid) && ['rumor', 'depart'].includes(x.paths?.[pid]));
    if (!L.length) continue;
    const nm = PEOPLE[pid].name, met = metAny(run, pid);
    const st = informantStory(run, pid).parts;
    out.push({ pid, text: `${nm}${josa(nm, '는', '은')} ${met ? '우리를 만난 적이 있다' : '한 번도 만나지 않았지만'} — ${st.join(' · ')}. ${nm}${josa(nm, '가', '이')} 밀고자였다.` });
  }
  return out;
}

// ---------- 계획 화면: 고르기 전에 보는 예상 위험(말·단계·빈도, 퍼센트 없음) ----------
// risk.js의 planModel — 실제 판정(truthModel)과 같은 함수·같은 입력(이달 초 상태). 판정은 여기에 숨은 사실·고른 것만 더한다.
export function factAt(run, night, p) { const A = assumedState(run, night, p, null); return A.src ? { state: A.state, text: A.note, mixed: A.src === 'hyp' } : null; }
const personWhy = (P, id) => P.factors.filter(f => f.who === id && !f.quiet).map(f => f.t.replace(/^[^:]+: /, ''));
export function planRisk(run, d) {
  if (d.night == null || d.post == null) return null;
  const party = d.who.map(id => memberById(run, id)).filter(Boolean);
  if (!party.length) return null;
  const P = planModel(run, d);
  const E = P.E;
  const rows = P.factors.filter(f => !f.quiet && !f.who).concat(P.factors.filter(f => f.who && !f.quiet && f.dir));
  const A = P.M.assumed;
  const out = { level: riskWord(E.total), total: E.total, any: E.any, anyLevel: riskWord(E.any), freq: freqWord(E.total), anyFreq: freqWord(E.any), n: party.length,
    stages: [{ name: '출발', p: E.D }, { name: '강둑', p: E.B }, { name: '얼음·물', p: E.iceMean }].map(x => ({ ...x, word: riskWord(x.p) })),
    factors: rows, state: A.state, hyp: A.src === 'hyp', fact: A.src === 'fact', knowers: P.M.K, iceKnown: P.M.known, ev: A.ev || null,
    people: E.people.map(x => ({ name: x.name, id: x.id, level: riskWord(x.f), f: x.f, why: personWhy(P, x.id) })).sort((a, b) => b.f - a.f),
    sig: P.factors.map(f => `${f.key}|${f.dir || 0}|${f.size || ''}|${f.t}`) };
  if (A.src === 'hyp' && ['empty', 'cairn', 'bribed', 'dogin'].includes(A.state)) {
    const F2 = P.factors.map(f => f.key === 'bank.base' ? { ...f, base: BASE.one } : f.key === 'bank.confirm' ? { ...f, mul: 1 } : f);
    out.ifWrong = riskWord(evalFactors({ ...P.M, F: F2 }).total);
    // 확인 안 된 가설: 예상(틀릴 몫 포함)과 함께 '가설이 맞다면'도 보여 준다
    const bb = P.factors.find(f => f.key === 'bank.base');
    if (bb && bb.doubt) out.ifRight = riskWord(evalFactors({ ...P.M, F: P.factors.map(f => f.key === 'bank.base' ? { ...f, base: BASE[A.state] } : f) }).total);
  }
  if (P.factors.some(f => f.trust)) out.ifTrustWrong = riskWord(evalFactors({ ...P.M, F: P.factors.map(f => f.trust ? (f.patrolF ? { ...f, addB: PATROL * 0.9 } : { ...f, blend: 0.9 }) : f) }).total);
  return out;
}
// 판정 근거 한 단계: 계획 때 본 요인(크기 그대로) · 건너며 고른 것 · 계획 때 모르던 것 → 종합(계획 예상 → 실제)
const stageP = (E, st) => st === 'depart' ? E.D : st === 'bank' ? E.B : E.iceMean;
export function stageBasis(TM, stage, ok, past = true) {
  const seen = TM.plan.factors.filter(f => f.stage === stage && !f.quiet && (!f.who || f.dir));
  const cho = TM.chosen.filter(f => f.stage === stage);
  const hid = TM.hidden.filter(f => f.stage === stage);
  const pw = riskWord(stageP(TM.plan.E, stage)), rp = stageP(TM.real, stage), rw = riskWord(rp);
  const same = TM.chosen.every(f => f.key !== 'ice.choice');
  // 내가 고른 것(그래도 간다·기다린다)이 맨 앞 — 계획 기준 줄('기어간다로 셈했다')은 고른 게 다르면 빼고 고른 것만 적는다
  const items = [...cho.map(f => factorLine(f)),
    ...seen.filter(f => !(f.key === 'ice.choice' && !same)).map(f => f.key === 'ice.choice' ? factorLine({ ...f, t: f.t.replace('건너며 고를 것:', '건너며 고른 것:').replace('로 셈했다(다른 걸 고르면 달라진다)', '(계획대로)') }) : factorLine(f)),
    ...hid.map(f => `계획 때 모르던 것: ${factorLine(f)}`)];
  let t = items.join(BASIS_SEP);
  let tail = `종합: 계획 때 예상 ${pw}${rw !== pw ? ` → 실제 ${rw}` : ''}`;
  if (past && ok === false && (rw === '낮음' || rw === '보통')) tail += ` — 운이 나빴다(이런 밤 ${freqWord(rp)})`;
  else if (past && ok === true && (rw === '위험' || rw === '매우 위험' || rw === '절망적')) tail += ' — 그래도 넘겼다';
  return `${t} → ${tail}`;
}
