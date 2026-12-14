// 예상 = 판정: 계획 화면의 예상과 실제 판정이 같은 함수(buildFactors)·같은 입력(이달 초 상태 스냅숏)으로 요인 목록을 만든다.
// 판정은 그 목록에 ① 계획 때 모르던 것(숨은 사실: 실제 경비 상태·돌탑 앞 물살·누가 알렸나·거짓 날짜) ② 건너며 고른 것(기어가기·기다리기·먼저 보내기·그래도 간다)
// 만 더하고, 난수를 굴린다. 요인 크기(▲/▲▲)는 '그 줄을 빼면 한 사람이 못 건널 가능성이 얼마나 바뀌나'로 — 계획 모델 기준으로 한 번만 매긴다.
import { POSTS, HAZARD, ICE_WORD, MONTHS, FEATURES, SNOW_GROUND, PEOPLE, clamp } from './data.js';
import { trueState } from './rules.js';
import { knowers } from './knowledge.js';
import { josa } from './josa.js';

export const BASE = { empty: 0.03, cairn: 0.03, bribed: 0.02, dogin: 0.05, one: 0.3, patrol: 0.34, two: 0.55, dog: 0.46 };
export const REF = { bank: 0.08, ice: 0.12 };
export const PATROL = 0.36; // 새 교대 순찰 시간을 모르면 강둑 위험에 더해진다
export const SAVE = { rope: 0.8, strong: 0.65, none: 0.3 };
// 확인 안 된 가설(관찰이 모자라거나 후보 조건이 여럿)은 틀릴 수 있다 — 계획은 그 몫을 셈에 넣는다(sim 실측: 확인 안 된 빈 초소 가설은 여덟 번에 한 번꼴로 틀렸다).
// 틀렸을 때의 실제 상태: 빈 초소 → 경비 하나 · 돌탑 → 진짜 순찰 · 개 들인 밤 → 개
export const HYP_DOUBT = 0.12;
export const CAIRN_OPEN_DOUBT = 0.06;
export const DOUBT_ALT = { empty: 'one', cairn: 'patrol', dogin: 'dog' };
// 보통/위험 경계 0.12: 보통 = 스무~여덟 번에 한 번(v11.1 — 0.15였을 때 '보통' 실측이 문구 범위를 넘었다)
export const RISK_CUT = [0.05, 0.12, 0.3, 0.5];
// ▲▲/▲ 기준은 절대값: 그 줄 하나가 한 사람의 가능성을 스무 번에 한 번꼴(0.05) 이상 바꾸면 '크게', 그 아래(백 번에 한 번 이상)는 '약간' — 달마다 같은 줄이 ▲와 ▲▲를 오가지 않게
export const SIZE_BIG = 0.05;
export const riskWord = p => p < RISK_CUT[0] ? '낮음' : p < RISK_CUT[1] ? '보통' : p < RISK_CUT[2] ? '위험' : p < RISK_CUT[3] ? '매우 위험' : '절망적';
// 빈도 말(퍼센트 대신): 이런 밤 N번이면 한 번꼴
export function freqWord(p) {
  if (p < 0.04) return '스무 번에 한 번도 안 된다';
  if (p < 0.075) return '열다섯 번에 한 번꼴';
  if (p < 0.12) return '열 번에 한 번꼴';
  if (p < 0.175) return '일곱 번에 한 번꼴'; // 0.12~
  if (p < 0.225) return '다섯 번에 한 번꼴';
  if (p < 0.29) return '네 번에 한 번꼴';
  if (p < 0.34) return '세 번에 한 번꼴';
  if (p < 0.4) return '세 번에 한 번이 조금 넘는다';
  if (p < 0.47) return '다섯 번에 두 번꼴';
  if (p < 0.6) return '두 번에 한 번꼴';
  return '거의 매번';
}
const NUMW = ['', '혼자', '둘', '셋', '넷', '다섯'];
export const isStrong = m => m.traits.includes('strong') || m.stats.str >= 4;
export const CAIRN_ROUGH = 0.1;
export function hazardTrue(run, p, t = run.turn) { return HAZARD[MONTHS[Math.min(t, MONTHS.length - 1)].ice][p] + (p === run.rules.cairn?.p ? CAIRN_ROUGH : 0); }
// 이 곳을 돌탑 자리(험한 데)로 아는가 — 겪었거나, 확인됐거나, 가설이거나, 그 곳을 짚은 소문을 들었다
export function roughBelief(run, p) {
  if (run.flags.roughKnown?.[p]) return '겪어 봤다: 돌탑 자리는 험하다';
  if (run.facts?.cairn?.p === p) return '확인된 돌탑 자리 — 험한 데라고 셈했다';
  if (run.hyp.cairn?.p === p) return '내 가설의 돌탑 자리 — 험한 데라고 셈했다(수첩 규칙)';
  if (run.hinted.cairn && run.rules.cairn?.p === p) return '소문: 그쪽은 물살이 세서 사람도 잘 안 건넌다';
  return null;
}
export function hazWord(h) { return h <= 0.1 ? '좋음' : h <= 0.2 ? '보통' : h <= 0.35 ? '나쁨' : '아주 나쁨'; }
// 실제 상태(개를 들여놓는 밤 = 'dogin': 경비도 초소 안 난롯가에 있다)
export function stateTrue(run, night, p) {
  const s = trueState(run.rules, night, p);
  if (s === 'one' && run.rules.dog && run.rules.dog.p === p) return 'dogin';
  return s;
}
export const STATE_LINE = { empty: '빈 초소', cairn: '돌탑(사람이 보지 않는다)', bribed: '등을 돌린 경비', dogin: '개를 들여놓은 밤 — 경비도 초소 안에 있다', one: '경비 하나 — 탐조등이 돈다', patrol: '진짜 순찰이 둑을 걷는다', two: '경비 둘 — 탐조등 둘', dog: '경비와 개' };

// ---------- 이달 초 상태(계획과 판정의 공통 입력) ----------
export function snapMonth(run) {
  run.monthStart = { turn: run.turn, watch: { ...run.watch }, items: { ...run.items }, ice: !!run.iceInfo[run.turn], ferryMet: run.people.ferry.met > 0, patrol: run.patrolTold && run.patrolTold.turn < run.turn ? { ...run.patrolTold } : null, claims: (run.patrolAsks || []).filter(a => a.said && a.turn < run.turn).map(a => ({ ...a })), hp: Object.fromEntries(run.members.map(m => [m.id, m.hp])) };
}
// 누설 기록으로 밀고자가 아님이 확정된 사람: 조용한 달(흘림 없음)에 '거처를 아는 사람' 목록에 있었다(밀고자는 안 흘리는 달이 없다 — 수첩 규칙)
import { clearedByLog, clearedEntries, KIND_WORD } from './ledger.js';
export { clearedByLog };
// 계획 화면에서 고를 수 있는 순찰 시간(사람별 마지막 말) — 이달 초까지 들은 것만, 거짓으로 드러난 것은 표시만 하고 고르지 못한다
export function patrolOptions(run) {
  const by = new Map(); for (const c of snap(run).claims || []) by.set(c.pid, c);
  return [...by.values()].map(c => ({ ...c, isFalse: run.patrolKnown?.[c.pid] === 'false', isTrue: run.patrolKnown?.[c.pid] === 'true', mark: run.people[c.pid].mark, cleared: clearedByLog(run, c.pid).length > 0 }));
}
// 계획이 쓰는 순찰 시간: 플레이어가 고른 출처(d.patrolFrom) — 안 골랐으면 수첩 표시가 기본값(믿음·누설로 확정 > 모름 > 의심, 같으면 최근)
export function patrolPick(run, d = null) {
  if (d && d.patrolFrom === 'none') return null;
  const opts = patrolOptions(run).filter(o => !o.isFalse);
  if (d && d.patrolFrom) { const o = opts.find(x => x.pid === d.patrolFrom); if (o) return o; }
  const rank = o => o.isTrue || o.mark === 'trust' || o.cleared ? 0 : o.mark === 'doubt' ? 2 : 1;
  return [...opts].sort((a, b) => rank(a) - rank(b) || b.turn - a.turn)[0] || null;
}
export function snap(run) {
  if (!run.monthStart || run.monthStart.turn !== run.turn) snapMonth(run);
  return run.monthStart;
}

// ---------- 가설의 근거(관찰 건수·신뢰도) ----------
const dots = r => '●'.repeat(r) + '○'.repeat(3 - r);
export function evidence(run, kind, p, f) {
  const recs = run.records.filter(r => {
    const s = r.posts[p]; if (s == null || r.ambush === p) return false;
    if (kind === 'gap') return s === 'empty' && r.f.includes(f);
    if (kind === 'cairn') return s === 'still' && !(f && r.f.includes(f));
    if (kind === 'dogin') return s !== 'dog' && r.f.includes(f);
    return false;
  });
  const rels = recs.map(r => r.confirmed ? 3 : r.rel);
  const FN = c => FEATURES[c].short;
  // 돌탑은 '움직이지 않음' 한 번으로는 의심까지 — 서로 다른 조건의 밤 둘 이상에서 봐야 확인(조건 밤과 대조)
  if (kind === 'cairn') {
    const conds = new Set(recs.map(r => r.f.slice().sort().join('+')));
    const confirmed = recs.some(r => r.confirmed) || conds.size >= 2;
    const need = '서로 다른 조건의 밤 2건에서 \'움직이지 않음\'이면 확인 — 한 건은 의심까지';
    const text = recs.length ? `근거: 관찰 ${recs.length}건 ${rels.map(dots).join(' ')}` : '근거: 관찰 없음 — 짐작';
    return { n: recs.length, rels, confirmed, text, need, recs, cands: [] };
  }
  // 빈틈·개(들여놓는 밤): 조건이 여럿 겹친 밤 한 건으로는 어느 조건 때문인지 모른다 — 후보 조건 중 하나.
  // 다른 조건은 '그 조건만 있고 이 조건은 없는 밤에 이 초소가 평소대로였다'는 기록으로 지워야(교차 확인) 확인이다.
  const normal = r => kind === 'gap' ? r.posts[p] != null && r.posts[p] !== 'empty' : r.posts[p] === 'dog';
  const excluded = c => run.records.some(r2 => r2.f.includes(c) && !r2.f.includes(f) && normal(r2) && (r2.confirmed || r2.rel >= 2));
  let cands = recs.length ? recs.map(r => r.f).reduce((a, b) => a.filter(x => b.includes(x))) : [f];
  cands = cands.filter(c => c === f || !excluded(c));
  const reliable = recs.some(r => r.confirmed) || rels.includes(3) || recs.length >= 2;
  const confirmed = recs.some(r => r.confirmed && r.f.length === 1) || (reliable && cands.length === 1 && cands[0] === f);
  const others = cands.filter(c => c !== f);
  const need = others.length ? `후보 조건 ${cands.length}개(${cands.map(FN).join('·')}) 중 하나 — 아직 확인 안 됨. 교차 확인: ${others.map(FN).join('·')}${others.length > 1 ? ' 중 하나만' : '만'} 있는 밤(${FN(f)} 없이)에 이 초소가 평소대로면 ${FN(f)}로 확인` : '●●● 관찰 한 건 또는 관찰 2건이면 확인';
  const text = recs.length ? `근거: 관찰 ${recs.length}건 ${rels.map(dots).join(' ')}${others.length ? ` · 후보 조건 ${cands.length}개 중 하나` : ''}` : '근거: 관찰 없음 — 짐작';
  return { n: recs.length, rels, confirmed, text, need, recs, cands };
}

// 계획 때 보는 이 밤 이 초소(확인된 사실 > 내 가설 > '경비 하나')
export function assumedState(run, night, p, method) {
  const F = run.facts || {}, h = run.hyp, name = POSTS[p].name;
  if (method === 'bribe' && p === run.rules.guardPost) return { state: 'bribed', note: '매수한 경비병이 서는 초소 — 등을 돌린다(그가 믿을 만하다면)', src: 'hyp' };
  if (F.cairn && F.cairn.p === p) {
    if (h.cairn?.p === p && h.cairn.f && night.f.includes(h.cairn.f)) return { state: 'patrol', note: `확인됨: ${name}는 돌탑 · 내 가설: 이 밤엔 순찰이 돈다`, src: 'hyp' };
    return { state: 'cairn', note: `확인됨(건넌 사람이 봤다): ${name} 경비는 돌탑`, src: 'fact', ev: { confirmed: true, text: '근거: 건넌 사람이 직접 봤다', recs: run.records.filter(r => r.posts[p] === 'still' && (r.confirmed || r.rel === 3)) } };
  }
  if (F.gap && F.gap.p === p) {
    const cond = F.gap.fs.length === 1 ? F.gap.fs[0] : (h.gap?.p === p && F.gap.fs.includes(h.gap.f) ? h.gap.f : null);
    if (cond && night.f.includes(cond)) return { state: 'empty', note: `확인됨: ${name}는 ${FEATURES[cond].name}에 빈다${F.gap.fs.length === 1 ? '' : '(조건은 내 가설)'}`, src: F.gap.fs.length === 1 ? 'fact' : 'hyp', ev: { confirmed: true, text: '근거: 건넌 사람이 직접 봤다', recs: run.records.filter(r => r.posts[p] === 'empty') } };
  }
  if (F.dog && F.dog.p === p && !(h.dog?.p === p && h.dog.f && night.f.includes(h.dog.f))) return { state: 'dog', note: `확인됨: ${name}엔 개가 있다`, src: 'fact' };
  if (h.gap?.f && h.gap.p === p && night.f.includes(h.gap.f)) return { state: 'empty', note: `내 가설: 이 밤 ${name}가 빈다`, src: 'hyp', ev: evidence(run, 'gap', p, h.gap.f) };
  if (h.surge?.f && h.surge.p === p && night.f.includes(h.surge.f)) return { state: 'two', note: `내 가설: 이 밤 ${name} 경비가 둘`, src: 'hyp' };
  if (h.dog?.p === p && h.dog.f && night.f.includes(h.dog.f)) return { state: 'dogin', note: `내 가설: 이 밤엔 ${name} 개를 들여놓는다 — 경비도 초소 안에 있다(개 있는 밤보다 덜 위험)`, src: 'hyp', ev: evidence(run, 'dogin', p, h.dog.f) };
  if (h.dog?.p === p) return { state: 'dog', note: `내 가설: ${name}엔 개가 있다${h.dog.f ? '(이 밤은 개를 들여놓는 밤이 아니다)' : ''}`, src: 'hyp' };
  if (h.cairn?.p === p && h.cairn.f && night.f.includes(h.cairn.f)) return { state: 'patrol', note: `내 가설: 이 밤엔 돌탑 초소에도 진짜 순찰이 지나간다`, src: 'hyp' };
  if (h.cairn?.p === p) return { state: 'cairn', note: `내 가설: ${name} 경비는 돌탑${h.cairn.f ? '(이 밤은 순찰 조건이 아니다)' : '(순찰이 도는 밤은 아직 모른다)'}`, src: 'hyp', ev: evidence(run, 'cairn', p, h.cairn.f) };
  if (h.surge?.p === p && h.surge.f) return { state: 'one', note: `내 가설: ${name} 증원은 ${FEATURES[h.surge.f].short} 밤뿐 — 이 밤엔 경비 하나`, src: 'hyp' };
  if (h.gap?.p === p && h.gap.f) return { state: 'one', note: `내 가설: ${name}가 비는 건 ${FEATURES[h.gap.f].short} 밤뿐 — 이 밤엔 경비 하나`, src: 'hyp' };
  return { state: 'one', note: `${name} 경비는 모른다 — 평소처럼 경비 하나로 본다`, src: null };
}
export const leakExp = (run, pid) => { const pp = run.people[pid]; if (pp.discredited != null) return 0; if (pp.mark === 'trust') return 0; if (pp.mark === 'doubt') return 0.9; if (clearedByLog(run, pid).length) return 0; return 0.25; };
const trustNote = (run, pid, wrongWord) => { const pp = run.people[pid], cl = clearedByLog(run, pid); return pp.mark === 'trust' ? ` · 내 판단: 믿음(틀렸다면 ${wrongWord})` : pp.mark === 'doubt' ? ' · 내가 의심하는 사람' : cl.length ? ` · 누설 기록: ${clearedEntries(run, pid).map(x => MONTHS[Math.min(x.turn, MONTHS.length - 1)].num + '월 ' + KIND_WORD[x.kind || 'here']).join('·')}${josa(KIND_WORD[clearedEntries(run, pid).slice(-1)[0]?.kind || 'here'], '를', '을')} 알았는데 조용했다 — 밀고자가 아니다` : ' · 믿을 만한지 모른다'; };

// ---------- 요인 목록(계획·판정 공통) ----------
// view: { truth: false } 계획 / { truth: true, choice, push, leaker, decoyed } 판정
export function buildFactors(run, d, view = {}) {
  const S = snap(run);
  const night = run.nights[run.turn][d.night], p = d.post, post = POSTS[p];
  const party = d.who.map(id => run.members.find(m => m.id === id)).filter(Boolean);
  const n = party.length;
  const m0 = MONTHS[Math.min(run.turn, MONTHS.length - 1)];
  const onIce = ['slush', 'thick', 'soft'].includes(m0.ice);
  const hired = ['guide', 'broker'].includes(d.method);
  const items = S.items;
  const F = [];
  const add = f => { F.push({ cat: 'seen', ...f }); };
  // 1) 출발
  const wr = S.watch.river;
  add(wr > 3 ? { key: 'dep.watch', stage: 'depart', add: 0.025 * (wr - 3), t: `출발: 이달 초 물안 감시의 눈 ${wr} — 골목 순찰이 잦다` } : { key: 'dep.watch', stage: 'depart', add: 0, t: `출발: 이달 초 물안 감시의 눈 ${wr} — 골목은 조용한 편` });
  if (n > 3) add({ key: 'dep.size', stage: 'depart', add: 0.04 * (n - 3), t: `출발: ${n}명이 한꺼번에 움직인다` });
  // 2) 강둑
  const A = assumedState(run, night, p, d.method);
  let st = A.state, stText = A.note, stSrc = A.src, ev = A.ev;
  // '관찰로 확인한 밤과 같은 조건'은 이 밤과 같은 조건의 밤을 실제로 본 기록이 있을 때만(돌탑: 조건이 똑같은 밤 · 빈틈·개: 그 조건이 든 밤)
  // '같은 조건' ▼는 이 밤과 조건이 똑같은 밤(조건 집합이 같다)을 이 초소에서 본 기록이 있을 때만 — 겹치는 조건 하나로는 붙지 않는다
  const sameRec = ev && ev.recs ? ev.recs.find(r => r.f.slice().sort().join() === night.f.slice().sort().join()) : null;
  const confirm = !!(ev && ev.confirmed && sameRec && ['empty', 'cairn', 'dogin'].includes(st));
  // 틀릴 몫: 확인 안 된 가설(여덟 번에 한 번꼴) · 돌탑인데 순찰이 도는 밤 조건을 아직 모름(열다섯 번에 한 번꼴 — sim 실측)
  const unconf = stSrc === 'hyp' && ev && !ev.confirmed && DOUBT_ALT[st];
  const cairnOpen = !unconf && st === 'cairn' && !run.hyp.cairn?.f;
  const doubt = unconf ? HYP_DOUBT : cairnOpen ? CAIRN_OPEN_DOUBT : 0;
  const planBase = doubt ? BASE[st] * (1 - doubt) + BASE[DOUBT_ALT[st]] * doubt : BASE[st];
  const doubtT = unconf ? '아직 확인 안 된 가설 — 여덟 번에 한 번꼴로 틀린다고 셈했다' : cairnOpen ? '돌탑에도 진짜 순찰이 지나가는 밤이 있다 — 그 조건을 몰라 열다섯 번에 한 번꼴로 마주친다고 셈했다' : '';
  add({ key: 'bank.base', stage: 'bank', base: planBase, ref: BASE.one, t: `강둑 기본: ${stText}${ev && ev.text ? ` (${ev.text})` : ''}${doubt ? ` · ${doubtT}` : ''}`, hyp: stSrc === 'hyp', fact: stSrc === 'fact', doubt });
  if (confirm) add({ key: 'bank.confirm', stage: 'bank', mul: 0.45, t: `관찰로 본 밤과 조건이 똑같다(관찰 #${sameRec.id} · ${night.f.length ? night.f.map(x => FEATURES[x].short).join('·') : '조건 없음'}) — 옆 초소 탐조등이 도는 길까지 안다` });
  if (view.truth) {
    let ts = stateTrue(run, night, p);
    if (d.method === 'bribe' && p === run.rules.guardPost && !run.people.guard.informant) ts = 'bribed';
    if (ts !== st) {
      F.push({ key: 'bank.base', stage: 'bank', base: BASE[ts], ref: BASE.one, cat: 'hidden', t: `그 밤 ${post.name}: ${STATE_LINE[ts]} — 계획은 '${STATE_LINE[st]}'로 셈했다` });
      if (confirm) F.push({ key: 'bank.confirm', stage: 'bank', mul: 1, cat: 'hidden', t: '관찰로 본 밤과 달랐다 — 아는 길이 소용없었다' });
    } else if (doubt) F.push({ key: 'bank.base', stage: 'bank', base: BASE[ts], ref: BASE.one, cat: 'hidden', t: `그 밤 ${post.name}: ${STATE_LINE[ts]} — ${unconf ? '확인 안 된 가설이 맞았다' : '순찰은 지나가지 않았다'}(계획은 틀릴 몫까지 셈했다)` });
  }
  if (night.moon) add({ key: 'bank.moon', stage: 'bank', addB: 0.12, t: '보름 — 달이 밝아 둑 위에서 잘 보인다(늘 그렇다)' });
  if (night.f.includes('snow')) add(items.cloth ? { key: 'bank.cloth', stage: 'bank', addB: -0.08, t: `${SNOW_GROUND(run.turn) ? '눈' : '비'} 오는 밤 흰 천을 뒤집어쓴다` } : { key: 'bank.cloth', stage: 'bank', addB: 0, t: '눈·비 오는 밤 — 흰 천이 있으면 덜 보인다(없음)' });
  if (d.method === 'broker') add({ key: 'bank.method', stage: 'bank', mul: 0.5, t: '브로커가 아는 길' });
  if (d.method === 'guide') add({ key: 'bank.method', stage: 'bank', mul: 0.85, t: '어부가 아는 길' });
  const calm = party.reduce((a, m) => a + m.stats.calm, 0) / Math.max(1, n);
  const calmF = 1.25 - 0.08 * calm;
  const low = party.filter(m => m.stats.calm <= 1).map(m => `${m.name}(침착 ${m.stats.calm})`);
  add({ key: 'bank.calm', stage: 'bank', mul: calmF, t: calmF < 0.97 ? `침착한 사람이 많다(평균 ${calm.toFixed(1)})` : calmF > 1.03 ? `침착하지 못한 사람이 섞였다(평균 ${calm.toFixed(1)}${low.length ? ` · 약한 고리: ${low.join(', ')}` : ''})` : `침착은 보통(평균 ${calm.toFixed(1)})` });
  if (run.flags.pathFrom && run.flags.pathPost === p && d.method !== 'broker') add({ key: 'bank.path', stage: 'bank', mul: 0.5, t: `숨은 길: 둑 아래 갈대 수로(${PEOPLE[run.flags.pathFrom].name}에게 들었다)` });
  // 교대 체계 변경 뒤: 새 순찰 시간(사람에게서만 듣는다 · 밀고자는 거짓 시간)
  if (run.patrol && run.turn >= run.patrol.turn) {
    const PT = patrolPick(run, d);
    const nOpt = patrolOptions(run).length;
    if (hired) add({ key: 'bank.patrol', stage: 'bank', addB: 0, t: `새 교대 순찰 시간 — ${d.method === 'guide' ? '어부' : '브로커'}가 안다` });
    else if (!PT) add({ key: 'bank.patrol', stage: 'bank', addB: PATROL, t: nOpt ? `새 교대 순찰 시간 — ${d.patrolFrom === 'none' ? '들은 말을 아무것도 믿지 않고' : '들은 시간이 모두 거짓으로 드러나'} 모를 때처럼 내려간다(관찰로는 알 수 없다)` : `새 교대 순찰 시간을 모른다 — ${MONTHS[run.patrol.turn].num}월에 바뀐 순찰이 언제 둑을 지나는지 모른 채 내려간다(관찰로는 알 수 없다 · 물안 사람에게 물어야 안다)` });
    else {
      const pp = run.people[PT.pid], nm = PEOPLE[PT.pid].name, L = PT.isTrue ? 0 : leakExp(run, PT.pid);
      add({ key: 'bank.patrol', stage: 'bank', addB: PATROL * L, t: `새 교대 순찰 시간: ${nm}에게 들은 말을 쓴다(${MONTHS[PT.turn].num}월 · "${PT.said}") — 그 틈에 내려간다${PT.isTrue ? ' · 지난번 건넌 밤 맞았던 시간' : trustNote(run, PT.pid, '거짓 시간').replace(' · 내가 의심하는 사람', ' · 내가 의심하는 사람 — 거짓 시간일 수 있다').replace(' · 믿을 만한지 모른다', ' · 믿을 만한지 모른다(밀고자라면 거짓 시간)')}${nOpt > 1 ? ' · 다른 사람 말도 들었다(계획 화면에서 고른다)' : ''}`, leak: true, trust: pp.mark === 'trust', patrolF: true });
      if (view.truth) { const real = pp.informant ? PATROL : 0; if (Math.abs(real - PATROL * L) > 1e-9) F.push({ key: 'bank.patrol', stage: 'bank', addB: real, cat: 'hidden', t: real ? `${J(nm, '가', '이')} 알려 준 순찰 시간은 거짓이었다 — 그 시간에 순찰이 둑을 걸었다` : `${J(nm, '가', '이')} 알려 준 순찰 시간은 맞았다` }); }
    }
  }
  // 목발 걸음: 함께 가면 무리 전체가 강둑에 오래 머문다(장대는 물·얼음의 불리만 없앤다) — 증언 #2 「먼저 가라」
  { const cr = party.find(m => m.traits.includes('crutch')); if (cr) add(n > 1 ? { key: 'bank.crutch', stage: 'bank', mul: 1.35, t: `${cr.name}의 목발 걸음에 맞춘다 — ${n === 2 ? '둘이' : '무리 전체가'} 강둑에 오래 머문다(장대로는 줄지 않는다)` } : { key: 'bank.crutch', stage: 'bank', mul: 1.15, t: `${cr.name}: 목발로 둑을 내려간다 — 느리다` }); }
  if (run.flags.signal && run.turn > run.flags.signal.turn && run.members.some(m => m.status === 'ok' && m.loc === 'far')) add({ key: 'bank.signal', stage: 'bank', mul: 0.8, t: `건너편에서 먼저 건넌 사람들이 손전등으로 둑 상황을 알려 준다(${MONTHS[Math.min(run.flags.signal.turn, MONTHS.length - 1)].num}월부터 지켜본 초소 불빛)` });
  if (n > 2) add({ key: 'bank.size', stage: 'bank', mul: 1 + (n - 2) * 0.08, t: `${n}명이 함께 둑을 기어 내려간다` });
  // 날을 아는 사람(계획: 믿음/의심/모름으로 기대값 · 판정: 실제로 알렸나)
  const K = knowers(run, d);
  for (const k of K.date) {
    const pp = run.people[k.pid];
    const L = leakExp(run, k.pid);
    const t = `날을 아는 사람: ${k.name} — ${k.why}${trustNote(run, k.pid, '매복')}`;
    add({ key: 'bank.leak.' + k.pid, stage: 'bank', blend: L, t, leak: true, trust: pp.mark === 'trust' });
    if (view.truth) {
      const real = view.leaker === k.pid ? 1 : 0;
      if (real !== L) F.push({ key: 'bank.leak.' + k.pid, stage: 'bank', blend: real, cat: 'hidden', t: real ? `${J(k.name, '가', '이')} 날을 알렸다 — 경비들이 기다렸다` : `${J(k.name, '는', '은')} 날을 알았지만 아무에게도 알리지 않았다` });
    }
  }
  // 역이용: 거짓 날짜를 흘린 사람(이달·다음 달)이 이 계획의 진짜 날을 모르면 — 밀고자라면 매복은 그가 들은 초소로 간다
  for (const pid of Object.keys(run.people)) {
    const pp = run.people[pid];
    if (PEOPLE[pid].region !== 'river' || pp.decoy == null || run.turn - pp.decoy > 1) continue;
    const nm = PEOPLE[pid].name, dp = POSTS[pp.decoyPost ?? 0].name, L = leakExp(run, pid);
    if (K.date.some(k => k.pid === pid)) { add({ key: 'bank.decoy.' + pid, stage: 'bank', mul: 1, t: `역이용 안 먹힌다: ${nm}에게 '${dp}'라고 흘렸지만 그는 이 계획의 진짜 날을 안다` }); continue; }
    if (p === pp.decoyPost) { add({ key: 'bank.decoy.' + pid, stage: 'bank', blend: L * 0.8, t: `거짓 날짜로 흘린 바로 그 곳(${dp})이다 — ${nm}${josa(nm, '가', '이')} 밀고자라면 매복이 여기 있다${pp.mark === 'doubt' ? ' · 내가 의심하는 사람' : ''}`, leak: true }); if (view.truth) { const real = pp.informant ? 0.8 : 0; if (Math.abs(real - L * 0.8) > 1e-9) F.push({ key: 'bank.decoy.' + pid, stage: 'bank', blend: real, cat: 'hidden', t: real ? `${nm}${josa(nm, '는', '은')} 밀고자였다 — 흘린 그 초소에 경비가 모여 있었다` : `${nm}${josa(nm, '는', '은')} 밀고자가 아니었다 — 거짓말은 아무 데도 가지 않았다` }); } continue; }
    add({ key: 'bank.decoy.' + pid, stage: 'bank', mul: 1 - 0.6 * L, t: `역이용: 매복이 ${dp}로 간다 — ${nm}에게 '${dp}로 간다'고 흘렸다${pp.mark === 'doubt' ? '(내가 의심하는 사람 — 밀고자라면 이 밤 이 곳 경비가 준다)' : '(밀고자라면 이 밤 이 곳 경비가 준다 · 의심 표시가 없어 기대는 작게)'}`, decoyF: true });
    if (view.truth) { const real = pp.informant ? 0.3 : 1; if (Math.abs(real - (1 - 0.6 * L)) > 1e-9) F.push({ key: 'bank.decoy.' + pid, stage: 'bank', mul: real, cat: 'hidden', t: pp.informant ? `${nm}${josa(nm, '는', '은')} 밀고자였다 — 매복은 ${dp}에 가 있었다, 이 둑의 경비가 줄었다` : `${nm}${josa(nm, '는', '은')} 밀고자가 아니었다 — 경비는 평소대로였다` }); }
  }
  // 역이용이 맞았다: 헛걸음 뒤로 군 사무소는 그 밀고자의 말을 버렸다 — 둑 경비가 느슨하다(남은 달 내내)
  { const disc = Object.keys(run.people).filter(pid => run.people[pid].discredited != null && run.people[pid].discredited < run.turn); if (disc.length) add({ key: 'bank.lax', stage: 'bank', mul: 0.5, t: `헛걸음 뒤 둑 경비가 느슨하다 — ${disc.map(pid => PEOPLE[pid].name).join(', ')}의 거짓 날짜에 속은 뒤로 군 사무소가 강가 보고를 덜 믿는다` }); }
  if (view.push) F.push({ key: 'bank.push', stage: 'bank', mul: 1.3, cat: 'choice', t: '출발 때 골목의 손전등을 무릅쓰고 나왔다' });
  // 3) 얼음·물
  const known = S.ice || d.method === 'guide';
  // 돌탑 자리는 험하다(수첩 규칙): 돌탑 가설·소문·겪은 일로 알면 계획에 넣는다
  const roughB = roughBelief(run, p);
  const H0 = known ? hazardTrue(run, p) : HAZARD[m0.ice][p] + (roughB ? CAIRN_ROUGH : 0);
  const TD = (run.iceTold || {})[run.turn];
  const src = d.method === 'guide' ? '어부가 안내하며 짚는다' : TD ? (TD.src === 'lodging' ? `어부의 그물 창고에서 들었다(${MONTHS[TD.turn].num}월)` : `어부가 말함(${MONTHS[TD.turn].num}월)${run.people.ferry.mark === 'trust' ? '' : ' — 어부가 밀고자여도 얼음 이야기는 참이다(밀고자는 날을 흘린다)'}`) : '';
  const rough = p === run.rules.cairn?.p;
  add({ key: 'ice.base', stage: 'ice', base: H0, ref: REF.ice, t: `${onIce ? '얼음' : '물'} 기본: ${m0.num}월 ${ICE_WORD[m0.ice]} · ${post.short} — ${known ? `${hazWord(H0)} · ${src}` : `계절로 짐작: ${hazWord(H0)}${roughB ? ` · ${roughB}` : ''}`}` });
  if (view.truth && !known && Math.abs(hazardTrue(run, p) - H0) > 1e-9) {
    const hv = hazardTrue(run, p);
    const clue = run.hinted.cairn ? '단서가 있었다: 소문 "그쪽은 물살이 세서 사람도 잘 안 건넌다"' : run.records.some(r => r.posts[p] === 'still') ? '단서가 있었다: 관찰 기록의 "밤새 움직이지 않음" — 돌탑 자리는 험하다(수첩 › 가설)' : '이번 판엔 들은 단서가 없었다';
    F.push({ key: 'ice.base', stage: 'ice', base: hv, ref: REF.ice, cat: 'hidden', t: hv > H0 ? `${post.short} ${onIce ? '빙판이 짐작보다 고르지 않았다' : '물살이 짐작보다 셌다'} — 돌탑을 세운 곳은 사람이 잘 안 건너는 험한 데다(실제 ${hazWord(hv)} · ${clue})` : `${post.short}는 돌탑 자리가 아니었다 — 짐작보다 ${onIce ? '얼음이 고르다' : '물살이 순하다'}(실제 ${hazWord(hv)})` });
  }
  if (!known) add({ key: 'ice.unknown', stage: 'ice', mul: 1.3, addH: 0.04, t: `이달 얼음·물 상태를 모른다 — 더듬어 건넌다(${S.ferryMet ? '어부를 만났지만 이달 얘기는 듣지 못했다' : '어부를 만나면 안다'})` });
  if (d.method === 'guide') add({ key: 'ice.guide', stage: 'ice', mul: 0.5, t: '어부가 단단한 길을 짚는다' });
  if (d.method === 'broker') add({ key: 'ice.broker', stage: 'ice', mul: 0.8, t: '브로커가 아는 길' });
  if (run.flags.ferryTip) add({ key: 'ice.tip', stage: 'ice', mul: 0.75, t: '어부가 알려 준 물때' });
  if (run.flags.pathFrom && run.flags.pathPost === p && d.method !== 'broker') add({ key: 'ice.path', stage: 'ice', mul: 0.8, t: '숨은 길: 수로 끝 얕은 데로 나간다' });
  if (items.pole) add({ key: 'ice.pole', stage: 'ice', mul: 0.7, t: '장대' });
  // 건너며 고를 것: 계획은 '기어간다/허리끈'으로 셈한다
  const ch = view.truth ? (view.choice || 'crawl') : 'crawl';
  const chT = { crawl: onIce ? (n > 1 ? '다 같이 엎드려 기어간다(기력 −1)' : '엎드려 기어간다(기력 −1)') : (n > 1 ? '서로 허리끈을 잡고 간다(기력 −1)' : '물살을 비스듬히 받으며 천천히 간다(기력 −1)'), wait: onIce ? '얼음 소리가 멎기를 기다린다' : '물살이 잦기를 기다린다', light: '가장 가벼운 사람이 앞에서 얼음을 짚는다(뒤에서 허리끈을 잡는다)' }[ch];
  F.push({ key: 'ice.choice', stage: 'ice', mul: ch === 'crawl' ? 0.75 : ch === 'wait' ? 0.9 : 1, cat: 'choice', t: view.truth ? `건너며 고른 것: ${chT}` : `건너며 고를 것: ${chT}로 셈했다(다른 걸 고르면 달라진다)`, choice: ch });
  // 사람마다(그 사람의 몸 — 체력·목발·업힘·기력)
  const hpOf = m => S.hp[m.id] ?? m.hp;
  const lightM = ch === 'light' ? party.find(m => m.traits.includes('light')) : null;
  for (const m of party) {
    if (m.traits.includes('light')) F.push({ key: `p.${m.id}.light`, stage: 'ice', who: m.id, mul: 0.7, cat: 'seen', t: `${m.name}: 가볍다`, quiet: true });
    if (m.traits.includes('crutch') && !items.pole) add({ key: `p.${m.id}.crutch`, stage: 'ice', who: m.id, mul: 1.5, t: `${m.name}: 목발이 ${onIce ? '얼음에 미끄러진다' : '물살에 걸린다'}(장대가 있으면 없어진다)` });
    if (m.traits.includes('carried')) { const carrier = hired || party.some(x => x !== m && isStrong(x)); add({ key: `p.${m.id}.carried`, stage: 'ice', who: m.id, mul: carrier ? 1.6 : 2.4, t: carrier ? `${m.name}: 업혀서 건넌다 — ${onIce ? '두 사람 무게가 한 발에 실린다' : '물살에 등에서 미끄러질 수 있다'}` : `${m.name}: 업어 줄 사람이 없다` }); }
    const hp = hpOf(m);
    if (hp <= 2) add({ key: `p.${m.id}.tired`, stage: 'ice', who: m.id, mul: hp <= 1 ? 1.6 : 1.25, t: `${m.name}: 기력 ${hp} — ${hp <= 1 ? '바닥' : '떨어짐'}(따뜻한 숙소·쉬기로 회복)` });
    if (lightM) F.push({ key: `p.${m.id}.first`, stage: 'ice', who: m.id, mul: m === lightM ? 1.6 : 0.6, cat: 'choice', t: m === lightM ? `${m.name}: 혼자 먼저 시험했다` : `${m.name}: 먼저 낸 길을 따라갔다` });
  }
  // 빠지면 끌어낼 사람(자기 자신은 자기를 끌어내지 못한다)
  const saves = {}; let helperTxt = null;
  for (const m of party) {
    const other = party.find(x => x !== m && isStrong(x));
    saves[m.id] = items.rope ? SAVE.rope : (other || hired) ? SAVE.strong : SAVE.none;
  }
  if (items.rope) helperTxt = '빠지면 끌어낼 밧줄이 있다';
  else if (hired) helperTxt = `빠지면 ${d.method === 'guide' ? '어부' : '안내인'}가 끌어낸다`;
  else { const strong = party.filter(isStrong); if (n >= 2 && strong.length) helperTxt = `빠지면 끌어낼 힘센 사람: ${strong.map(m => m.name).join(', ')}${strong.length === 1 ? `(${strong[0].name} 자신이 빠지면 끌어 줄 사람이 없다)` : ''}`; }
  add({ key: 'ice.save', stage: 'ice', saves, t: helperTxt || (n === 1 ? '빠지면 끌어낼 밧줄도 없다' : '빠지면 끌어 줄 힘센 사람도 밧줄도 없다') });
  // 혼자 건너기: 끌어 줄 사람이 없다 — 체력 약한 사람·목발·노인은 더(물에서 특히)
  if (n === 1 && !hired) { const m = party[0], weak = m.stats.str <= 2 || m.traits.includes('crutch') || m.traits.includes('elder'); add({ key: `p.${m.id}.alone`, stage: 'ice', who: m.id, mul: weak ? (onIce ? 1.6 : 1.9) : 1.3, addP: weak ? (onIce ? 0.07 : 0.1) : 0.05, t: `${m.name}: 혼자다 — 발을 헛디디면 붙잡아 줄 손이 없다${weak ? `(체력 ${m.stats.str}${m.traits.includes('crutch') ? '·목발' : ''} — ${onIce ? '얼음' : '물살'}에서 더 위험)` : ''}` }); }
  return { F, party, night, post, onIce, hired, known, assumed: A, K };
}

// 요인 목록 → 단계별 가능성. skip: 뺄 요인 key 집합(크기 셈), over: key → 대신 쓸 요인(숨은 사실·고른 것)
export function evalFactors(M, skip = new Set(), layer = ['seen', 'choice']) {
  const fs = pickLayer(M.F, layer).filter(f => !skip.has(f.key) || f.base != null);
  const on = f => !skip.has(f.key);
  let D = 0; for (const f of fs) if (f.stage === 'depart' && on(f)) D += f.add || 0;
  D = clamp(D, 0, 0.5);
  const bb = fs.find(f => f.stage === 'bank' && f.base != null);
  let B = bb ? (on(bb) ? bb.base : bb.ref) : REF.bank;
  for (const f of fs) if (f.stage === 'bank' && on(f) && f.addB) B += f.addB;
  B = Math.max(0.01, B);
  for (const f of fs) if (f.stage === 'bank' && on(f) && f.mul != null) B *= f.mul;
  B = clamp(B, 0.01, 0.9);
  // 매복(날을 아는 밀고자)은 언제나 위험을 키운다 — 이미 0.8을 넘는 밤에도 낮추지 않는다(부호 뒤집힘 방지)
  for (const f of fs) if (f.stage === 'bank' && on(f) && f.blend) B = B + (Math.max(0.8, Math.min(0.9, B + 0.08)) - B) * f.blend;
  B = clamp(B, 0.01, 0.9);
  const ib = fs.find(f => f.stage === 'ice' && f.base != null);
  let H = ib ? (on(ib) ? ib.base : ib.ref) : REF.ice;
  let addH = 0;
  for (const f of fs) if (f.stage === 'ice' && on(f) && !f.who) { if (f.mul != null) H *= f.mul; if (f.addH) addH += f.addH; }
  H += addH;
  const sv = fs.find(f => f.key === 'ice.save');
  const people = M.party.map(m => {
    let p = H * (1.25 - 0.1 * m.stats.str);
    for (const f of fs) if (f.who === m.id && on(f) && f.mul != null) p *= f.mul;
    for (const f of fs) if (f.who === m.id && on(f) && f.addP) p += f.addP;
    p = clamp(p, 0.01, 0.9);
    const s = sv && on(sv) ? sv.saves[m.id] : SAVE.none;
    const ice = p * (1 - s);
    return { m, id: m.id, name: m.name, pIce: p, save: s, ice, f: 1 - (1 - D) * (1 - B) * (1 - ice) };
  });
  const total = people.reduce((a, x) => a + x.f, 0) / Math.max(1, people.length);
  const any = 1 - (1 - D) * (1 - B) * people.reduce((a, x) => a * (1 - x.ice), 1);
  const iceMean = people.reduce((a, x) => a + x.ice, 0) / Math.max(1, people.length);
  return { D, B, H, people, total, any, iceMean };
}
// 같은 key가 여러 겹이면 뒤 겹(판정 쪽 숨은 사실·고른 것)이 앞을 덮는다
function pickLayer(F, layer) {
  const out = new Map();
  for (const f of F) if (layer.includes(f.cat)) out.set(f.key, f);
  return [...out.values()];
}
// 요인 크기: 계획 모델(보이는 것 + 계획이 가정한 고를 것)에서 그 줄을 빼면 한 사람의 가능성이 얼마나 바뀌나
export function sizeFactors(M) {
  const L = ['seen', 'choice'];
  const planF = pickLayer(M.F.filter(f => f.cat !== 'hidden' && !(f.cat === 'choice' && M.truthChoice)), L);
  const PM = { ...M, F: planF };
  const base = evalFactors(PM, new Set(), L);
  for (const f of planF) {
    const w = evalFactors(PM, new Set([f.key]), L);
    // 출발·강둑 줄(사람과 무관한 줄)은 그 단계 가능성 차이로 잰다 — 사람을 빼고 넣어도 그 줄의 ▲/▲▲가 바뀌지 않게(고정 기준)
    const delta = !f.who && f.stage === 'depart' ? base.D - w.D : !f.who && f.stage === 'bank' ? base.B - w.B : base.total - w.total;
    f.delta = delta;
    if (Math.abs(delta) < 0.01) { f.dir = 0; f.small = true; f.size = null; }
    else { f.dir = delta > 0 ? 1 : -1; f.size = Math.abs(delta) >= SIZE_BIG ? '크게' : '약간'; }
  }
  return { planF, base };
}
// 계획 화면용 결과
export function planModel(run, d) {
  const M = buildFactors(run, d, {});
  const { planF, base } = sizeFactors(M);
  return { M, factors: planF, E: base };
}
// 판정용: 계획 요인(크기 그대로) + 숨은 사실 + 고른 것. 실제 가능성은 모든 겹을 합친 것.
export function truthModel(run, d, view) {
  const plan = planModel(run, d);
  const M = buildFactors(run, d, { ...view, truth: true });
  const real = evalFactors(M, new Set(), ['seen', 'hidden', 'choice']);
  // 숨은 사실·고른 것의 크기: 계획 셈에서 하나씩 바꿔 넣으면 얼마나 바뀌나(차례로)
  const extra = M.F.filter(f => f.cat === 'hidden' || (f.cat === 'choice' && f.choice !== 'crawl' && f.key === 'ice.choice') || (f.cat === 'choice' && f.key !== 'ice.choice'));
  let cur = M.F.filter(f => f.cat === 'seen').concat(plan.M.F.filter(f => f.key === 'ice.choice'));
  let prev = evalFactors({ ...M, F: cur }, new Set(), ['seen', 'choice']).total;
  for (const f of extra) {
    cur = cur.concat([{ ...f, cat: f.cat === 'hidden' ? 'seen2' : 'choice' }]);
    const now = evalFactors({ ...M, F: cur.map(x => x.cat === 'seen2' ? { ...x } : x) }, new Set(), ['seen', 'seen2', 'choice']).total;
    const delta = now - prev; prev = now;
    f.delta = delta;
    if (Math.abs(delta) < 0.01) { f.dir = 0; f.size = null; } else { f.dir = delta > 0 ? 1 : -1; f.size = Math.abs(delta) >= SIZE_BIG ? '크게' : '약간'; }
  }
  for (const f of extra) if (f.cat === 'choice' && f.key !== 'ice.choice') f.chosen = true;
  // 내가 고른 것은 크기가 작아도 방향은 적는다('그래도 간다'에 ▲가 빠지던 문제)
  for (const f of extra) if (f.cat === 'choice' && !f.dir && f.mul != null && Math.abs(f.mul - 1) > 0.02) { f.dir = f.mul > 1 ? 1 : -1; f.size = '약간'; }
  return { plan, M, real, hidden: extra.filter(f => f.cat === 'hidden'), chosen: extra.filter(f => f.cat === 'choice') };
}
const J = (w, a, b) => w + josa(w, a, b);
// 부호 기준(계획 화면에 그대로 적는다): 이 줄이 없을 때 — 강둑은 '경비 하나(평소)', 날을 아는 사람·물자·선택은 '없을 때'
export const SIGN_BASIS = '▲▼는 그 줄이 없을 때보다 위험을 키우나 줄이나 — 강둑 기준은 \'경비 하나가 서 있는 평소 밤\', 나머지는 그 요인이 없을 때';
export const markOf = f => f.dir ? (f.dir > 0 ? (f.size === '크게' ? '▲▲' : '▲') : (f.size === '크게' ? '▼▼' : '▼')) : '·';
// 크기 꼬리말: 들은 순찰 시간처럼 '알아낸 것인데 남은 위험'인 줄은 '키움'이 아니라 '남은 위험'으로 읽히게
export const sizeTail = f => !f.dir ? '' : f.patrolF && f.dir > 0 ? `(남은 위험 ${f.size === '크게' ? '큼' : '작음'} — 들은 시간이 맞는지 몰라서 · 모를 때보다는 낮다)` : `(위험 ${f.size} ${f.dir > 0 ? '키움' : '줄임'})`;
export const factorLine = f => `${f.dir ? markOf(f) + ' ' : ''}${f.chosen ? '내 선택: ' : ''}${f.t}${sizeTail(f)}`;
export { NUMW };
