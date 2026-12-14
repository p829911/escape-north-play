// 사건 카드(월말 보고 끝에 한 장). 무리 프리셋별 고유 사건 + 공통 사건. 선택은 표식·물건·관계로 남아 콜백된다.
import { REGIONS, PEOPLE, POSTS, FEATURES, MONTHS, LAST_TURN, isYoung, ageOf, isElder } from './data.js';
import { ruleHint } from './rules.js';
import { chg, line, at, alive, memberById, J, month, setLodging, iceTalk, iceTold, learn, registerLoss } from './game.js';
import { LODGING, lodgingName, lodgingAvail } from './knowledge.js';
import { clueText } from './people.js';
import { riverKind } from './art.js';
import { setup, payoff } from './callbacks.js';
import { josa } from './josa.js';

// 떠나던 밤 닭을 맡기는 것은 대복 아저씨와의 '만남'이다 — 그가 한 말 한 줄이 수첩에 남는다(밀고자면 날을 캐묻는다)
function meetDaebokLeaving(r, m) {
  const p = r.people.daebok; p.met++; p.lastMet = r.turn;
  const c = p.informant ? { kind: 'hard', key: 'askday', text: '닭장을 받으며 어느 쪽으로, 며칟날 가냐고 두 번 물었다.' } : { kind: 'soft', key: 'noask', text: '어디로 가느냐고는 묻지 않았다. "닭은 걱정 마." 그 한마디뿐이었다.' };
  if (p.informant) p.queue = p.queue.filter(q => !(q.kind === 'hard' && /며칟날|날짜/.test(typeof q.tpl === 'function' ? '' : q.text || '')));
  p.clues.push({ ...c, turn: r.turn, by: m ? m.name : '', source: 'meet' });
  r.cur.news.push({ kind: 'clue', pid: 'daebok', text: `대복 아저씨: ${c.text}` });
}

const ITEMS_NAME = { pole: '장대', rope: '밧줄', cloth: '흰 천', coat: '솜옷' };
function lodgeSearchCast(run) {
  const S = run.flags.lodgeSearch; const t = M(run, S.target);
  const host = { oki: '옥이', ferry: '어부' }[S.lodging] || null;
  const spot = { oki: '짚더미', ferry: '그물 더미', inn: '이불장', reed: '갈대 단' }[S.lodging] || '짚더미';
  const ad = at(run, 'river').filter(m => m !== t && ageOf(m) >= 13 && !m.traits.includes('carried')).sort((a, b) => b.stats.calm - a.stats.calm)[0] || null;
  const body = ageOf(t) < 13 ? `${J(t.name, '는', '은')} 눈을 꼭 감았다. 숨소리가 새어 나갈까 봐 제 손으로 입을 막았다.` : (t.traits.includes('carried') || isElder(t)) ? `${J(t.name, '는', '은')} 기침을 삼켰다. 들썩이는 가슴이 ${spot} 너머로 보일 것만 같았다.` : `${J(t.name, '는', '은')} 숨을 죽였다.`;
  return { t, host, spot, ad, body };
}
function lodgeSearchEnd(r, how) {
  const S = r.flags.lodgeSearch; S.done = true; const L = lodgeSearchCast(r); const it = S.item, nm = ITEMS_NAME[it];
  const take = () => { if (r.cb['gear_' + it] && !r.cb['gear_' + it].payText) payoff(r, 'gear_' + it, `수색대가 ${nm}${josa(nm, '를', '을')} 빼앗아 갔다`, false); return chg(r, `item.${it}`, -1); };
  if (how === 'give') { line(r, { text: `${nm}${josa(nm, '를', '을')} 문 앞에 내밀었다. 수색대는 짐 보따리만 뒤지고 ${nm}${josa(nm, '를', '을')} 들고 갔다. ${J(L.t.name, '는', '은')} 끝까지 들키지 않았다.`, d: [take()], why: it === 'coat' ? '이달 입던 솜옷을 내주었다 — 다음 달부터 한 벌 모자란다' : '짐을 내주고 사람을 지켰다', tag: 'betray' }); S.result = 'give'; return; }
  const j = L.ad || L.t; const ok = r.rng() < 0.3 + 0.12 * j.stats.calm;
  if (ok) { line(r, { who: j, text: `손전등이 ${L.spot} 위에서 한 번 멈췄다가 지나갔다. 수색대는 빈손으로 돌아갔다. ${J(L.t.name, '는', '은')} 한참 뒤에야 숨을 내쉬었다.`, why: `${j.name}의 침착 ${j.stats.calm} 판정 — 통했다`, tag: 'betray' }); S.result = 'ok'; return; }
  line(r, { who: L.t, text: `${L.spot}가 들춰졌다. ${J(L.ad ? L.ad.name : L.t.name, '가', '이')} 먼저 몸을 일으켜 손전등 앞을 막았다. 수색대는 ${nm}${josa(nm, '를', '을')} 들고, 얼굴을 한참 들여다보고 갔다. ${J(L.t.name, '는', '은')} 그 밤 내내 떨었다.`, d: [take(), chg(r, 'hp', -1, L.t), chg(r, 'mor', -1, L.t), chg(r, 'watch.river', 1)], why: `${j.name}의 침착 ${j.stats.calm} 판정 — 통하지 않았다`, tag: 'betray' }); S.result = 'seen';
}

const M = (run, id) => { const m = memberById(run, id); return m && m.status === 'ok' ? m : null; };
const has = (run, id) => !!M(run, id);
const anyAt = (run, loc) => at(run, loc).length > 0;
const firstMonthAt = (run, loc) => anyAt(run, loc) && !run.flags['seen_' + loc];
const song = run => alive(run).find(m => m.traits.includes('song'));
export { lodgingName };
const lastMonth = run => run.turn >= LAST_TURN;
const together = (run, a, b) => has(run, a) && has(run, b) && M(run, a).loc === M(run, b).loc;
// 수색 장소는 처음 정해진 곳에 고정(결과 화면에서 감시가 바뀌어도 장소가 바뀌지 않게)
const inspReg = run => run.flags.inspectReg || (run.flags.inspectReg = anyAt(run, 'river') && run.watch.river >= 5 ? 'river' : 'home');
// 이달 그 사람이 받은 명령(숨기·쉬기를 받은 사람은 장터 사건에 나오지 않는다)
export const orderOf = (run, id) => { const tl = run.timeline[run.timeline.length - 1]; const m = memberById(run, id); return tl && tl.turn === run.turn && m ? (tl.cmds.find(c => c.who === m.name)?.cmd || 'rest') : null; };
// 사건의 행동 주체는 한 번 정하면 결과까지 같은 사람(땔감: 지고 내려온 사람이 둘러댄다)
const fwActor = run => M(run, run.flags.fwActor) || (() => { const m = [...at(run, 'home')].sort((a, b) => b.stats.str - a.stats.str)[0]; run.flags.fwActor = m.id; return m; })();
// 스스로 남은 사람은 우리 숙소와 다른 집에 머문다
export const STAY_PLACE = '장터 뒤 과부댁 부엌방';
const stayedAt = (run, loc) => run.members.find(m => m.status === 'stayed' && (m.stayAt || 'river') === loc) || null;
const listName = arr => arr.map(m => m.name).join(', ');
const playKid = run => at(run, 'river').find(m => isYoung(m) && ageOf(m) <= 10);
// 어부의 얼음 이야기는 앞으로 두 달(달 끝에 들은 '이달' 이야기는 쓸모가 없다)
export function ferryTalk(r) {
  const t = r.turn, ok = [t + 1, t + 2].filter(x => x <= LAST_TURN);
  for (const x of ok) iceTold(r, x, 'ferry');
  if (!ok.length) { line(r, { text: '어부가 말했다. "여름이 끝나면 강은 또 다른 강이 돼."', why: '남은 달이 없다' }); return; }
  const tx = ok.map((x, i) => `${MONTHS[x].num}월: ${iceTalk(r, x, true).replace(/^"(다음 달엔|그 뒤엔) /, '"')}`).join(' ');
  line(r, { text: `어부가 말했다. ${tx}`, why: '어부가 본 얼음·물 — 그 달 계획 화면의 얼음 상태가 \'?\'에서 바뀐다 · 어부는 우리 거처를 안다' });
  r.rumors.push({ turn: t, text: `${tx} — 늙은 어부`, kind: 'public' });
}
// 새 순찰 시간을 아는 사람 후보 셋: 아는 둘 + 모르는 하나(누가 아는지는 물어봐야 안다)
export const patrolCands = run => { const H = run.patrol?.holders || []; if (!run.patrol.cands) { const others = ['han', 'sunduk', 'guard', 'oki', 'ferry'].filter(p => !H.includes(p)); const extra = others[(run.seed >>> 5) % others.length]; run.patrol.cands = ['han', 'sunduk', 'ferry', 'guard', 'oki'].filter(p => H.includes(p) || p === extra); } return run.patrol.cands; };
function homeSearchResult(r, how) {
  const H = r.flags.homeSearch; H.done = true; const t = M(r, H.target); const s = how === 'calm' ? t.stats.calm : t.stats.talk;
  const ok = r.rng() < 0.25 + 0.13 * s; const worst = !ok && r.rng() < 0.2;
  const mo = MONTHS[Math.min(r.turn, LAST_TURN)].num;
  if (ok) { H.result = 'safe'; line(r, { who: t, text: how === 'calm' ? `${J(t.name, '는', '은')} 끝까지 "모른다"고만 했다. 새벽에 혼자 걸어서 돌아왔다.` : `${J(t.name, '는', '은')} 장 보러 간 식구 이야기를 천천히 늘어놓았다. 사무소 사람이 하품을 하며 손을 저었다.`, d: [how === 'talk' ? chg(r, 'watch.home', 1) : null, chg(r, 'hp', -1, t)], why: `${how === 'calm' ? '침착' : '말주변'} ${s} 판정 — 통했다 · 밤새 불려 갔다 와서 기력 −1` }); }
  else if (!worst) { H.result = 'back'; line(r, { who: t, text: `${J(t.name, '는', '은')} 사흘 만에 돌아왔다. 손목에 끈 자국이 남아 있었다. 아무 말도 하지 않았다.`, d: [chg(r, 'hp', -2, t), chg(r, 'mor', -1, t), chg(r, 'watch.home', how === 'talk' ? 2 : 1)], why: `${how === 'calm' ? '침착' : '말주변'} ${s} 판정 — 통하지 않았다 · 며칠 붙잡혀 있다 풀려났다` }); }
  else { H.result = 'taken'; t.status = 'lost'; t.lostWhy = '솔골 집이 수색당한 밤 사무소로 불려 가 돌아오지 않았다'; t.lostTurn = r.turn; line(r, { who: t, text: `${J(t.name, '는', '은')} 돌아오지 않았다.`, why: `${how === 'calm' ? '침착' : '말주변'} ${s} 판정 — 통하지 않았다 · 집에 남은 사람이 수색에 걸렸다`, tag: 'lost' }); registerLoss(r, [t], '솔골 집 수색 뒤 사무소로 불려 갔다'); }
  const res = { safe: `${J(t.name, '는', '은')} 버티고 돌아왔다`, back: `${J(t.name, '는', '은')} 불려 갔다가 사흘 만에 돌아왔다`, taken: `${J(t.name, '는', '은')} 불려 가 돌아오지 않았다` }[H.result];
  // 닭 콜백은 대복이 실제로 알린 수색(원장의 '떠남' 누설)일 때만 — 연좌 압박 수색을 대복 탓으로 읽히게 하지 않는다
  if (r.cb.hens && H.cause === 'hens') payoff(r, 'hens', `${mo}월, 솔골 집이 수색당했다 — 떠난 걸 아는 사람은 닭을 맡긴 대복 아저씨뿐이었다 · ${res}`, H.result === 'safe' ? null : false);
  (r.griefChoices = r.griefChoices || []).push({ turn: r.turn, text: `솔골 집이 수색당한 밤, ${res}` });
}
function aloneCkResult(r, how) {
  const A = r.flags.aloneCk; A.done = true; const m = M(r, A.id);
  if (how === 'corn') { A.result = 'corn'; line(r, { who: m, text: `경비가 옥수수를 주머니에 넣고 턱으로 길을 가리켰다. ${J(m.name, '는', '은')} 뒤를 돌아보지 않았다.`, d: [chg(r, 'food', -1), chg(r, 'watch.river', 1)], why: '판정 없이 지났다 — 대신 경비가 얼굴을 기억한다' }); return; }
  const ok = m.stats.calm >= 4 || r.rng() < 0.2 + 0.15 * m.stats.calm;
  A.result = ok ? 'ok' : 'held';
  if (ok) line(r, { who: m, text: isElder(m) ? `"딸네 집이오." ${J(m.name, '는', '은')} 지팡이를 고쳐 짚었다. 경비가 손을 저었다.` : `${J(m.name, '는', '은')} 같은 말만 세 번 했다. 경비가 웃으며 머리를 쓰다듬고 보냈다. 검문소를 지나고 나서야 다리가 떨렸다.`, why: `침착 ${m.stats.calm} 판정 — 통했다` });
  else line(r, { who: m, text: isElder(m) ? `${J(m.name, '는', '은')} 검문소 뒤 창고 앞 의자에 반나절 앉아 있었다. 해 질 녘에야 보내 주었다.` : `${J(m.name, '는', '은')} 검문소 뒤에 반나절 세워져 있었다. 해 질 녘에야 \"다시는 혼자 다니지 마라\"며 보내 주었다.`, d: [chg(r, 'hp', -1, m), chg(r, 'watch.river', 1)], why: `침착 ${m.stats.calm} 판정 — 통하지 않았다 · 혼자 선 ${isElder(m) ? '노인' : '아이'}는 눈에 띈다` });
}
// 재회에서 기다린 사람: 먼저 온 사람 중 어른을 앞세우되, 먼저 온 사람이 아이 하나뿐이면 그 아이
const reunionWaiter = run => { const early = at(run, 'river').filter(m => m.arrivedTurn < run.turn); const fl = early.find(m => m.name === run.flags.firstLeft); return early.find(m => !(isYoung(m) && ageOf(m) <= 10) && m === fl) || early.find(m => !(isYoung(m) && ageOf(m) <= 10)) || fl || early[0]; };
// 이달 잃은 사람 중 18살 아래
const lostMinors = run => run.members.filter(m => m.status === 'lost' && m.lostTurn === run.turn && ageOf(m) < 18 && (run.flags.lossNames || []).includes(m.name));
const childAt = (run, loc) => at(run, loc).some(m => isYoung(m) && ageOf(m) <= 10);

export const EVENTS = {
  // ---------------- 공통: 고향 ----------------
  money: {
    when: run => run.turn <= 1 && anyAt(run, 'home') && !run.flags.moneyAt, w: 5, art: 'ev_lamp_money', title: '돈', place: '솔골 · 집', testimony: [3, 11, 16],
    text: run => [`모아 둔 지폐 ${run.money}장. ${J(alive(run)[0].name, '가', '이')} 등잔 아래서 세어 본다.`, '찾는 사람은 늘 같은 곳부터 뒤진다.'],
    choices: () => [
      { label: '신발 밑창에', sub: '수색 때 반은 지킨다', effect: r => { r.flags.moneyAt = 'shoe'; setup(r, 'money', '돈을 신발 밑창에 숨겼다'); line(r, { text: '밑창을 뜯고 다시 붙였다. 걸을 때마다 종이가 느껴진다.', why: '표식: 돈은 신발 밑창' }); } },
      { label: '옷 솔기 안에', sub: '수색 때 지킨다 · 바느질에 한 달 기력', effect: r => { r.flags.moneyAt = 'seam'; setup(r, 'money', '돈을 옷 솔기에 꿰맸다'); const m = alive(r).find(x => x.stats.hand >= 3) || alive(r)[0]; line(r, { who: m, text: `${J(m.name, '가', '이')} 밤새 한 땀씩 꿰맸다.`, d: [chg(r, 'hp', -1, m)], why: '표식: 돈은 솔기 속 · 밤샘 바느질' }); } },
      { label: '짐 속에', sub: '꺼내 쓰기 쉽다', effect: r => { r.flags.moneyAt = 'pack'; setup(r, 'money', '돈을 짐 속에 넣었다'); line(r, { text: '꺼내기 쉬운 곳. 잃기도 쉬운 곳.', why: '표식: 돈은 짐 속' }); } },
    ],
  },
  // 사람이 숨어 있는 물안 거처의 수색 — 숫자 한 줄이 아니라 그 사람(아이·노인 먼저) 중심의 짧은 장면 + 판정
  lodge_search: {
    must: true, when: run => { const S = run.flags.lodgeSearch; return !!(S && S.turn === run.turn && !S.done && M(run, S.target) && M(run, S.target).loc === 'river'); }, w: 0, art: 'cx_search', title: '수색',
    place: run => `물안 · ${lodgingName(run)} — 이달 말, 밤`, testimony: [5, 11],
    text: run => { const L = lodgeSearchCast(run); return [`문짝이 발길에 열렸다. 손전등 둘이 ${lodgingName(run)} 안을 훑었다.`, L.host ? `${J(L.host, '가', '이')} 문 앞을 막아 섰다. "여긴 나 혼자 쓰는 데요."` : '', `${J(L.t.name, '는', '은')} ${L.spot} 밑에 있었다. ${L.ad ? `${J(L.ad.name, '가', '이')} 그 곁에 엎드려 ${L.t.name}의 등에 손을 얹었다.` : '곁에 아무도 없었다.'}`, L.body].filter(Boolean); },
    choices: run => { const L = lodgeSearchCast(run); const S = run.flags.lodgeSearch; const it = ITEMS_NAME[S.item]; const j = L.ad || L.t; return [
      { label: '숨을 참고 기다린다', sub: `${j.name}의 침착 ${j.stats.calm} 판정 · 통하면 아무것도 잃지 않는다 · 아니면 ${J(L.t.name, '가', '이')} 들킬 뻔한다(${L.t.name} 기력 −1·사기 −1 · 감시 +1)·${it} 빼앗김`, effect: r => lodgeSearchEnd(r, 'hide') },
      { label: `${it}${josa(it, '를', '을')} 먼저 내준다`, sub: `${it} −1 · 수색대는 짐만 뒤지고 간다 — ${J(L.t.name, '는', '은')} 들키지 않는다`, effect: r => lodgeSearchEnd(r, 'give') },
    ]; },
  },
  leave: {
    must: true, when: run => run.flags.firstMoveTurn === run.turn && !run.flags.leaveDone, w: 40, art: 'village', title: '떠나던 밤', place: run => at(run, 'home').some(m => m.cmd !== 'move') ? '솔골 · 문간 — 이달 초, 먼저 떠나는 사람을 배웅하던 밤' : '솔골 · 문간 — 이달 초, 떠나던 밤', testimony: [4, 5],
    text: run => { const goers = alive(run).filter(m => m.loc === 'home' && m.cmd === 'move'); const gone = (goers.length ? goers : at(run, 'river').filter(m => m.arrivedTurn === run.turn)).map(m => m.name); const stay = at(run, 'home').filter(m => !gone.includes(m.name)).map(m => m.name); return [['문은 소리 없이 열어야 했다.', '닭이 울기 전에 나서야 했다. 신발은 문밖에서 신었다.', stay.length ? '아궁이 불은 남는 사람을 위해 그대로 두었다. 재 위에 장작 하나를 더 얹었다.' : '마지막으로 아궁이 불을 껐다. 재가 아직 따뜻했다.'][(run.seed >>> 3) % 3], stay.length ? `${gone.join(', ')}${josa(gone[gone.length - 1] || '', '가', '이')} 먼저 나섰다. ${stay.join(', ')}${josa(stay[stay.length - 1], '는', '은')} 문간까지만 따라 나왔다. 인사는 손짓으로 했다.` : has(run, 'hm') ? '할머니가 부엌 쪽을 오래 돌아봤다.' : has(run, 'nm') ? '노모가 문지방을 손으로 한 번 쓸었다.' : '마당의 닭들이 깨지 않았다.']; },
    choices: run => [
      { label: '문틈에 편지를 둔다', sub: '누군가는 알 것이다', effect: r => { r.flags.leaveDone = true; r.flags.letter = true; setup(r, 'letter', '떠나던 밤 문틈에 편지를 두었다'); line(r, { text: '접은 종이 한 장. 이름은 쓰지 않았다.', why: '표식: 편지' }); } },
      ...(!run.people.daebok.used ? [{ label: '대복 아저씨에게 닭을 맡긴다', sub: '그가 우리가 떠난 걸 안다', effect: r => { r.flags.leaveDone = true; r.people.daebok.used = true; r.people.daebok.told = true; r.flags.hens = true; r.flags.hensTurn = r.turn; { const hm0 = at(r, 'home')[0] || alive(r)[0]; meetDaebokLeaving(r, hm0); } setup(r, 'hens', '떠나던 밤 대복 아저씨에게 닭을 맡겼다'); if (r.people.daebok.informant) r.flags.hensBetray = true; line(r, { text: '담 너머로 닭장을 건넸다. "걱정 말고 가." 대복 아저씨가 웃었다.', d: [chg(r, 'trust', 1)], why: '대복 아저씨와 만남 — 이웃에게 맡겼다 · 그는 이제 우리가 떠난 걸 안다(그달 솔골 소식이 단서)' }); } }] : []),
      { label: '아무것도 남기지 않는다', sub: '아무도 모른다 · 사기 −1(둘)', effect: r => { r.flags.leaveDone = true; line(r, { text: '뒤를 돌아보지 않았다.', d: alive(r).map(m => chg(r, 'mor', -1, m)).slice(0, 2), why: '아무에게도 인사하지 못했다' }); } },
    ],
  },
  chief: {
    when: run => anyAt(run, 'home') && (run.watch.home >= 2 || run.turn === 1) && !run.flags.chiefMet, w: 3, art: 'ev_chief_ledger', title: '반장의 장부', place: '솔골 · 골목', testimony: [1, 11],
    text: () => ['정 반장이 장부를 끼고 골목 끝에 서 있다.', '"요즘 너희 집 굴뚝 연기가 늦게 오르더라."'],
    choices: run => [
      { label: '사정을 털어놓는다', sub: '위험해 보인다', effect: r => { r.flags.chiefMet = true; r.flags.chiefTold = true; setup(r, 'chief', '정 반장에게 사정을 털어놓았다'); line(r, { text: '반장은 끝까지 들었다. 그리고 장부를 덮었다. "나는 아무것도 못 들었다."', d: [chg(r, 'watch.home', -1)], why: '반장은 엄하지만 밀고하지 않는다 — 통행증 부탁이 쉬워졌다' }); } },
      { label: '둘러댄다', sub: '침착 판정', effect: r => { r.flags.chiefMet = true; const m = [...alive(r)].sort((a, b) => b.stats.calm - a.stats.calm)[0]; const ok = m.stats.calm >= 4 || r.rng() < 0.5; line(r, { who: m, text: ok ? `${J(m.name, '가', '이')} 땔감이 젖어서라고 했다. 반장은 고개를 끄덕였다.` : `${J(m.name, '가', '이')} 말을 더듬었다. 반장이 장부에 무언가를 적었다.`, d: ok ? [] : [chg(r, 'watch.home', 2)], why: `침착 ${m.stats.calm}${ok ? (m.stats.calm >= 4 ? ' ≥ 4' : ' · 운') : ' — 들켰다'}` }); } },
    ],
  },
  // 10~11월에도 손에 잡히는 선택: 고향에서 하는 일이 물안에서 돌아온다
  ration: {
    when: run => run.turn <= 1 && anyAt(run, 'home') && !run.flags.ration, w: 6, art: 'cx_depart_thaw', title: '배급소 줄', place: '솔골 · 배급소 앞', testimony: [1, 11],
    text: run => ['배급소 줄이 골목 끝까지 섰다. 반장 부인이 줄을 따라 걸으며 이름을 센다.', `"${alive(run)[0].name}네는 요즘 왜 장마당에 안 나와?"`],
    choices: run => [
      { label: '내일부터 장마당에 나간다고 한다', sub: '돈 +2 · 솔골 감시 +1(얼굴이 보인다)', effect: r => { r.flags.ration = 'market'; line(r, { text: '다음 날 장마당에서 헌 그릇을 팔았다. 반장 부인이 멀리서 고개를 끄덕였다.', d: [chg(r, 'money', 2), chg(r, 'watch.home', 1)], why: '의심을 돈으로 바꿨다 — 대신 얼굴이 자주 보인다' }); } },
      { label: childAt(run, 'home') ? '아이가 아파서라고 둘러댄다' : '몸이 아파서라고 둘러댄다', sub: '침착 판정 · 실패하면 솔골 감시 +2', effect: r => { r.flags.ration = 'lie'; const m = [...at(r, 'home')].sort((a, b) => b.stats.calm - a.stats.calm)[0]; const ok = m.stats.calm >= 4 || r.rng() < 0.55; line(r, { who: m, text: ok ? `${J(m.name, '가', '이')} 기침하는 시늉까지 했다. 반장 부인이 혀를 찼다.` : `${J(m.name, '가', '이')} 말끝을 흐렸다. 반장 부인이 수첩을 꺼냈다.`, d: ok ? [] : [chg(r, 'watch.home', 2)], why: `침착 ${m.stats.calm}${ok ? '' : ' — 말이 흔들렸다'}` }); } },
      { label: '물안 친척에게 쌀을 꾸러 간다고 한다', sub: '순덕 아주머니(물안 국숫집)를 미리 안다 · 그녀가 우리 거처를 안다', effect: r => { r.flags.ration = 'kin'; r.people.sunduk.met = Math.max(1, r.people.sunduk.met); r.people.sunduk.lastMet = r.turn + 1; setup(r, 'kin', '물안 국숫집 순덕 아주머니를 "친척"이라 둘러댔다'); line(r, { text: '반장 부인이 "물안이면 국숫집 순덕이 아냐?" 했다. 고개를 끄덕였다.', why: '물안에 아는 얼굴이 하나 생겼다(장터에서 덜 비싸다) — 그녀가 믿을 만한지는 모른다' }); } },
    ],
  },
  firstsnow: {
    light: true, when: run => run.turn >= 1 && run.turn <= 2 && !run.flags.firstsnow && alive(run).some(m => m.loc !== 'far'), w: 2, art: 'cx_depart_dark', title: '첫눈', place: '첫눈 오는 밤', testimony: [5, 17],
    text: () => ['밤새 눈이 왔다. 지붕도 길도 하얗다.', '눈 오는 밤엔 발자국이 남고, 흰 것은 눈에 묻힌다.'],
    choices: run => [
      { label: '흰 홑이불을 뜯어 둔다', sub: '흰 천 +1', effect: r => { r.flags.firstsnow = true; setup(r, 'gear_cloth', '첫눈 오는 밤 흰 홑이불을 뜯어 흰 천을 만들었다'); line(r, { text: '홑이불 하나가 흰 천 두 장이 됐다.', d: [chg(r, 'item.cloth', 1)], why: '눈 오는 밤 강둑에서 덜 보인다' }); } },
      (() => { const ks0 = alive(run).filter(m => m.loc !== 'far' && (m.traits.includes('child') || m.traits.includes('elder'))); const kids = ks0.filter(m => m.traits.includes('child')); const lab = kids.length ? (ks0.length > kids.length ? '아이와 노인을 일찍 재운다' : kids.length > 1 ? '아이들을 일찍 재운다' : `${J(kids[0].name, '를', '을')} 일찍 재운다`) : ks0.length ? `${J(ks0[0].name, '를', '을')} 일찍 눕힌다` : '일찍 불을 끄고 눕는다';
      return { label: lab, sub: `기력 +1(${ks0.length ? ks0.map(m => m.name).join('·') : '모두'})`, effect: r => { r.flags.firstsnow = true; let ks = alive(r).filter(m => m.loc !== 'far' && (m.traits.includes('child') || m.traits.includes('elder'))); if (!ks.length) ks = alive(r).filter(m => m.loc !== 'far'); line(r, { text: '이불을 겹쳐 덮었다. 눈 오는 소리만 들렸다.', d: ks.map(m => chg(r, 'hp', 1, m)), why: '따뜻한 밤' }); } }; })(),
    ],
  },
  reunion: {
    must: true, when: run => { const f = run.members.find(m => m.name === run.flags.firstLeft); return f && has(run, f.id) && f.loc === 'river' && f.arrivedTurn < run.turn && at(run, 'river').some(m => m !== f && m.arrivedTurn === run.turn) && !run.flags.reunion; }, w: 30, art: run => [1, 2, 3, 4].includes(run.turn) ? 'river_night' : 'cx_bank_water', title: '먼저 간 사람', place: run => { const w = reunionWaiter(run); if (!w) return '물안'; return ['rest', 'cross'].includes(orderOf(run, w.id)) ? `물안 · ${lodgingName(run)} 앞` : '물안 · 장터 끝'; },
    text: run => { const w = reunionWaiter(run); if (!w) return ['먼저 간 사람이 기다리고 있었다.']; const ar = at(run, 'river').filter(m => m.arrivedTurn === run.turn); const an = listName(ar); const hid = ['rest', 'cross'].includes(orderOf(run, w.id)); const small = isYoung(w) && ageOf(w) <= 10;
      const first = small ? `${an}${josa(ar[ar.length - 1].name, '가', '이')} ${lodgingName(run)} 앞에 닿자 ${J(w.name, '가', '이')} 문틈에서 뛰어나와 ${ar[0].name}의 품에 얼굴을 묻었다. 한참을 떨어지지 않았다.` : hid ? `${an}${josa(ar[ar.length - 1].name, '가', '이')} ${lodgingName(run)} 앞에 닿았을 때, ${J(w.name, '는', '은')} 문 뒤에서 기다리고 있었다. 한 달 동안 숨어 지낸 얼굴이 하얬다. 둘은 한참 아무 말도 하지 못하고 손만 잡았다.` : `${an}${josa(ar[ar.length - 1].name, '가', '이')} 검문소를 빠져나오자 장터 끝에 서 있던 ${J(w.name, '가', '이')} 먼저 알아보았다. ${J(w.name, '는', '은')} 뛰어오지 않았다 — 눈에 띄면 안 되니까. 천천히 걸어와 손만 꼭 잡았다.`;
      const k = ar.length; const ww = ['', '하나', '둘', '셋', '넷'][k] || '여럿';
      const adult = small ? at(run, 'river').find(m => m.arrivedTurn < run.turn && !(isYoung(m) && ageOf(m) <= 10)) : w;
      const room = adult ? ({ inn: `"여관 주인한테 말해 뒀어. 창이 강 쪽이야. 자리 ${ww} 더."`, oki: `"옥이네 헛간에 자리 ${ww} 더 만들어 뒀어."`, reed: `"움막을 넓혀 뒀어. 갈대를 한 겹 더 엮었어 — 자리 ${ww} 더."`, ferry: `"어부 할아버지 창고에 자리 ${ww} 더 만들어 뒀어."` }[run.flags.lodging] || '"움막을 넓혀 뒀어."') : null;
      const homeNews = run.flags.homeSearch?.result ? ` 고향 집 일은 아직 아무도 꺼내지 않았다.` : '';
      return [first, room ? `${small ? `${J(adult.name, '가', '이')} 뒤에서 말했다. ` : ''}${room}${homeNews}` : `자리는 ${lodgingName(run)} 구석에 이미 깔려 있었다.${homeNews}`]; },
    choices: run => { const w = reunionWaiter(run) || at(run, 'river')[0]; const ar = at(run, 'river').filter(m => m.arrivedTurn === run.turn); return [
      { label: '고맙다고 한다', sub: '신뢰 +1 · 새로 온 사람이 장터를 거치지 않는다(도착 감시 +1을 되돌린다)', effect: r => { r.flags.reunion = true; { const fm = r.members.find(m => m.name === r.flags.firstLeft); const kid = fm && ageOf(fm) < 13; payoff(r, 'first', kid ? `먼저 간 ${J(r.flags.firstLeft, '가', '이')} 물안에서 기다리고 있었다 — 함께 간 어른이 ${r.flags.lodging === 'reed' ? '움막 자리를 넓혀' : '자리를 마련해'} 두었다` : `먼저 간 ${J(r.flags.firstLeft, '가', '이')} 물안에서 ${r.flags.lodging === 'reed' ? '움막 자리를 넓혀' : '자리를 마련해'} 두었다`); } line(r, { text: r.flags.lodging === 'reed' ? '갈대 틈으로 강이 보였다. 밤마다 초소 불빛이 보였다.' : '강이 보이는 자리. 밤마다 초소 불빛이 보였다.', d: [r.pass ? null : chg(r, 'watch.river', -1), chg(r, 'trust', 1)], why: r.pass ? '먼저 간 사람이 자리를 잡아 두었다' : '먼저 간 사람이 장터 끝에서 기다렸다가 곧장 숙소로 데려갔다 — 새로 온 얼굴이 장터에 머물지 않았다: 이달 도착으로 오른 감시 +1을 되돌린다(가만히 있어 내려가는 −1과는 따로)' }); } },
      { label: `${J(w.name, '와', '과')} 그 밤 서로의 한 달을 이야기한다`, sub: `사기 +1(${w.name}·${ar.map(m => m.name).join('·')}) · 밤늦게까지 소곤거렸다(감시 그대로)`, effect: r => { r.flags.reunion = true; payoff(r, 'first', `먼저 간 ${J(r.flags.firstLeft, '가', '이')} 물안에서 기다리고 있었다 — 그 밤 서로의 한 달을 이야기했다`); const hs = r.flags.homeSearch; line(r, { text: hs?.result ? `고향 집이 뒤져진 밤 이야기가 나왔다. ${hs.result === 'safe' ? '버텨 냈다는 대목에서 모두 숨을 내쉬었다.' : '사흘 동안의 일은 끝내 말하지 않았다.'}` : '물안의 한 달과 솔골의 한 달을 번갈아 이야기했다. 장터 국숫집 김, 검문소 경비의 눈빛, 광 뒤의 추위.', d: [w, ...ar].map(m => chg(r, 'mor', 1, M(r, m.id))), why: '다시 만난 밤' }); } },
    ]; },
  },
  // 남은 사람이 있는 집이 수색당했다 — 그 사람에게 반드시 일이 생긴다(침착·말주변 판정 → 무사 / 돌아옴 / 불려 감)
  home_search: {
    must: true, when: run => run.flags.homeSearch?.turn === run.turn && !run.flags.homeSearch.done && has(run, run.flags.homeSearch.target) && M(run, run.flags.homeSearch.target).loc === 'home', w: 50, art: 'cx_search', title: run => `불려 간 ${memberById(run, run.flags.homeSearch.target)?.name || ''}`, place: '솔골 · 집 — 이달 말', testimony: [11, 4],
    text: run => { const t = memberById(run, run.flags.homeSearch.target); const others = at(run, 'home').filter(m => m !== t); return [`군 사무소 사람들이 광 뒤까지 뒤졌다. 장독 뚜껑까지 열었다.${others.length ? ` ${listName(others)}${josa(others[others.length - 1].name, '는', '은')} 부엌 구석에 서 있었다.` : ''}`, `"식구들 어디 갔어?" ${J(t.name, '는', '은')} 그 밤 사무소로 불려 갔다.`]; },
    choices: run => { const t = memberById(run, run.flags.homeSearch.target); const pc = s => s >= 4 ? '통할 때가 많다' : s >= 3 ? '반반' : '어렵다'; return [
      { label: '모른다고 버틴다', sub: `${t.name} 침착 ${t.stats.calm} 판정(${pc(t.stats.calm)}) — 버티면 무사히 돌아온다 · 못 버티면 며칠 붙잡혀 기력 −2, 드물게 돌아오지 못한다`, effect: r => homeSearchResult(r, 'calm') },
      { label: run.preset === 'jeongsun' && isElder(t) ? '"며느리가 애들 데리고 친정에 갔다"고 둘러댄다' : isElder(t) ? '"아들네가 장 보러 물안에 갔다"고 둘러댄다' : '"식구들은 친척 집에 갔다"고 둘러댄다', sub: `${t.name} 말주변 ${t.stats.talk} 판정(${pc(t.stats.talk)}) — 통하면 감시 +1만 · 안 통하면 거짓말이 들통난다(솔골 감시 +2, 기력 −2, 드물게 돌아오지 못한다)`, effect: r => homeSearchResult(r, 'talk') },
    ]; },
  },
  // 혼자 검문소를 지나는 노인·아이 — 판정과 짧은 장면
  alone_checkpoint: {
    must: true, when: run => run.flags.aloneCk?.turn === run.turn && !run.flags.aloneCk.done && has(run, run.flags.aloneCk.id) && M(run, run.flags.aloneCk.id).loc === 'river', w: 45, art: run => [1, 2, 3, 4].includes(run.turn) ? 'cx_depart_dark' : 'cx_depart_thaw', title: '혼자 선 줄', place: '물안 검문소 — 이달 중', testimony: [8, 14],
    text: run => { const m = memberById(run, run.flags.aloneCk.id); return isElder(m) ? [`${J(m.name, '는', '은')} 혼자 물안 검문소 줄에 섰다. 보따리 하나, 지팡이 하나.`, `경비가 신분증을 오래 들여다보았다. "할머니, 혼자 어딜 가오?"`] : [`${J(m.name, '는', '은')} 혼자 검문소 줄에 섰다. 어른 없이 선 아이를 경비가 오래 보았다.`, '"엄마는? 누구 집에 가니?"']; },
    choices: run => { const m = memberById(run, run.flags.aloneCk.id); return [
      { label: isElder(m) ? '"물안 딸네 집에 가오" — 천천히 대답한다' : '일러 둔 대로 "이모 집에 가요"만 되풀이한다', sub: `${m.name} 침착 ${m.stats.calm} 판정 — 통하면 그냥 지난다 · 안 통하면 반나절 붙잡힌다(기력 −1, 감시 +1)`, effect: r => aloneCkResult(r, 'calm') },
      { label: '보따리를 풀어 말린 옥수수 한 줌을 내민다', sub: '식량 −1 · 판정 없음 · 경비가 얼굴을 기억한다(감시 +1)', need: { food: 1 }, effect: r => aloneCkResult(r, 'corn') },
    ]; },
  },
  // 교대 체계 변경 예고(사람에게 들어야만 넘는 고비)
  shift_news: {
    must: true, when: run => run.patrol && run.turn >= run.patrol.turn - 1 && !run.flags.shiftNews && alive(run).some(m => m.loc !== 'far'), w: 20, art: 'ev_egg_market', title: '교대가 바뀐다', place: run => anyAt(run, 'river') ? '물안 · 장터' : '솔골 · 우물가', testimony: [9, 11],
    text: run => [anyAt(run, 'river') ? '장터에 말이 돈다. 다음 달부터 강가 초소 교대가 통째로 바뀐다고 한다.' : '물안에서 온 소금 장수가 말한다. 다음 달부터 강가 초소 교대가 통째로 바뀐다고.', `둑을 도는 순찰 시간이 새로 정해진다. 밤에 지켜봐서는 알 수 없다 — 날마다 다른 시간에 돌기 때문이다. 아는 사람은 ${patrolCands(run).map(p => PEOPLE[p].name).join(', ')} 중 둘이라고 한다 — 누가 아는지, 누가 바른 시간을 줄지는 물어봐야 안다.`],
    choices: run => [{ label: '수첩에 적는다', sub: `${MONTHS[run.patrol.turn].num}월부터: 새 순찰 시간을 모르면 강둑 위험 ▲▲ · ${patrolCands(run).map(p => PEOPLE[p].name).join('·')} 중 아는 사람에게 [접촉 → 순찰 시간을 묻는다] — 모르는 사람은 모른다고 한다 · 밀고자는 거짓 시간을 주고, 물어본 사람은 우리가 곧 건널 걸 짐작한다`, effect: r => { r.flags.shiftNews = true; r.rumors.push({ turn: r.turn, text: `"${MONTHS[r.patrol.turn].num}월부터 초소 교대가 바뀐다. 새 순찰 시간은 ${patrolCands(r).map(p => PEOPLE[p].name).join(', ')} 중 둘이 안다더라." — 장터 사람들`, kind: 'public' }); line(r, { text: '수첩 맨 뒤에 \'교대 — 누구에게 물을까\'라고 적었다.', why: '새 순찰 시간을 모르면 강둑에서 순찰과 마주칠 수 있다 · 누구에게 묻느냐가 중요하다' }); } }],
  },
  // ---------------- 잃은 뒤 ----------------
  // 사람을 잃은 직후의 멈춤: 결과를 바꾸지 못하는 작은 선택 — 대가가 있고, 결말·돌아보기에 남는다
  loss_wait: {
    must: true, when: run => run.flags.lossTurn === run.turn && alive(run).some(m => m.loc !== 'far') && run.flags.griever && has(run, run.flags.griever), w: 1000, art: 'cx_empty_place', title: '멈춤', place: run => { const n = run.flags.lossNames || []; return `${n.join(', ')}${josa(n[n.length - 1] || '', '가', '이')} 없는 첫 밤`; }, testimony: [4, 11],
    text: run => { const g = M(run, run.flags.griever); const n = (run.flags.lossNames || []).join(', '); const alone = alive(run).filter(m => m.loc !== 'far').length === 1; return alone ? [`${J(g.name, '는', '은')} 혼자 남았다. ${n}의 자리에 깔아 둔 거적이 그대로다.`, '누구에게 물을 수도 없다. 무엇을 할지는 혼자 정해야 한다.'] : [`${J(g.name, '가', '이')} 말한다. "${n}${josa((run.flags.lossNames || ['']).slice(-1)[0], '를', '을')} 기다릴래. 소식이 올지도 몰라."`, `${n}${josa((run.flags.lossNames || ['']).slice(-1)[0], '가', '이')} 돌아올 수 있을지 아무도 모른다.${lostMinors(run).length ? ' 어린 사람은 며칠 조사받고 풀려나기도 한다는 말을 들은 적이 있다 — 그래도 그 밤엔 아무것도 알 수 없었다.' : ''} 아무도 먼저 짐을 싸지 않는다.`]; },
    choices: run => { const g = M(run, run.flags.griever); const out = [];
      const alone = alive(run).filter(m => m.loc !== 'far').length === 1; const many = (run.flags.lossNames || []).length > 1;
      const nm = (run.flags.lossNames || []).join(', ');
      if (lastMonth(run)) out.push({ label: `강가에서 하룻밤 ${nm}의 소식을 기다린다`, sub: `${alone ? g.name : '남은 사람'} 사기 +1 · 기력 −1(밤새 강바람) · 이달이 마지막이라 그다음은 없다`, effect: r => { (r.griefChoices = r.griefChoices || []).push({ turn: r.turn, text: `남은 사람들은 마지막 달 강가에서 ${nm}의 소식을 하룻밤 기다렸다` }); line(r, { text: '밤새 강 쪽만 보았다. 아무도 오지 않았다.', d: alive(r).filter(m => m.loc !== 'far').flatMap(m => [chg(r, 'mor', 1, m), chg(r, 'hp', -1, m)]), why: '기다려도 바뀌는 것은 없었다 — 그래도 기다렸다' }); } });
      if (!lastMonth(run)) out.push({ label: '한 달 기다린다', sub: `다음 달엔 ${alone ? '건너지 않는다' : '아무도 건너지 않는다'}${run.turn === LAST_TURN - 1 ? ' — 다음 달이 마지막 달이다: 기다리면 아무도 건너지 못하고 여정이 끝난다' : ''} · 식량 −1 · ${alone ? g.name : '남은 사람'} 사기 +1`, effect: r => { r.flags.noCrossTurn = r.turn + 1; (r.griefChoices = r.griefChoices || []).push({ turn: r.turn, text: `남은 사람들은 ${(r.flags.lossNames || []).join(', ')}${josa((r.flags.lossNames || ['']).slice(-1)[0], '를', '을')} 한 달 기다렸다` }); setup(r, 'wait', `${(r.flags.lossNames || []).join(', ')}${josa((r.flags.lossNames || ['']).slice(-1)[0], '를', '을')} 한 달 기다리기로 했다`); line(r, { text: '아무도 강 쪽을 보지 않고 한 달을 보내기로 했다.', d: [chg(r, 'food', -1), ...alive(r).filter(m => m.loc !== 'far').map(m => chg(r, 'mor', 1, m))], why: '함께 기다리는 것도 서로를 붙든다 — 그만큼 먹고, 그만큼 늦는다' }); } });
      // 잃은 사람이 어리면: 수소문 — 소식이 닿을지는 모른다(증언 #3: 미성년은 풀려나기도 했다)
      { const kids = lostMinors(run); const src = run.people.ferry.offended == null ? 'ferry' : 'sunduk'; if (kids.length && at(run, 'river').length) out.push({ label: `${PEOPLE[src].name}에게 ${kids.map(m => m.name).join(', ')}의 소식을 수소문한다`, sub: `돈 −1 · ${PEOPLE[src].name}${josa(PEOPLE[src].name, '와', '과')} 만남(그가 우리 거처를 안다) · 소식이 닿을지는 모른다`, need: { money: 1 }, effect: r => { const P = r.people[src]; P.met++; P.lastMet = r.turn; const kn = kids.map(m => m.name).join(', '); (r.griefChoices = r.griefChoices || []).push({ turn: r.turn, text: `${PEOPLE[src].name}에게 ${kn}의 소식을 수소문했다` }); line(r, { text: `${PEOPLE[src].name}${josa(PEOPLE[src].name, '가', '이')} 한참 만에 말했다. "어린 건 며칠 조사받고 고향 쪽으로 보내진다더라. 풀어 주기도 하고." 그 이상은 아무도 몰랐다.`, d: [chg(r, 'money', -1), ...at(r, 'river').map(m => chg(r, 'mor', 1, m))], why: `수소문 — ${kn}의 소식은 아직 모른다 · ${PEOPLE[src].name}는 이제 우리 거처를 안다` }); } }); }
      out.push({ label: `${nm}${josa((run.flags.lossNames || ['']).slice(-1)[0], '를', '을')} 잃은 자리를 다시 지나가 본다`, sub: `${g.name} 혼자 · 감시 +1 · ${g.name} 사기 +1${lastMonth(run) ? '' : ` · ${J(g.name, '는', '은')} 다음 달 한 달 쉰다`}`, effect: r => { const gg = M(r, r.flags.griever); (r.griefChoices = r.griefChoices || []).push({ turn: r.turn, text: `${J(gg.name, '는', '은')} ${(r.flags.lossNames || []).join(', ')}${josa((r.flags.lossNames || ['']).slice(-1)[0], '를', '을')} 잃은 자리를 다시 지나갔다` }); line(r, { who: gg, text: `${J(gg.name, '는', '은')} 해 질 녘 그 자리를 한 번 더 지나갔다. 갈대가 꺾인 자리만 남아 있었다.`, d: [chg(r, 'watch.river', 1), chg(r, 'mor', 1, gg)], why: '아무것도 바뀌지 않았다 — 그래도 가 봐야 했다 · 같은 길을 두 번 걸으면 눈에 띈다' }); } });
      out.push({ label: `${nm}의 자리를 비워 두고 간다`, sub: lastMonth(run) ? '사기 −1 · 남은 날을 그대로 쓴다' : `사기 −1 · 다음 달에도 건널 수 있다(${g.name}도 명령을 받는다)`, effect: r => { const gg = M(r, r.flags.griever); if (gg) gg.griefTurn = null; (r.griefChoices = r.griefChoices || []).push({ turn: r.turn, text: `남은 사람들은 ${(r.flags.lossNames || []).join(', ')}의 자리를 비워 두고 갔다` }); setup(r, 'empty_seat', `${(r.flags.lossNames || []).join(', ')}의 자리를 비워 두었다`); line(r, { text: '거적 한 장을 개어 머리맡에 두었다. 아무도 그 위에 앉지 않았다.', d: alive(r).filter(m => m.loc !== 'far').map(m => chg(r, 'mor', -1, m)), why: '셈하지 않고 넘어가는 밤은 없다' }); } });
      return out; },
  },

  // ---------------- 공통: 물안 ----------------
  lodging: {
    must: true, when: run => run.flags.firstArriveTurn === run.turn && !run.flags.lodgingChosen, w: 40, art: run => { const n = at(run, 'river').filter(m => m.arrivedTurn === run.turn).length; const snow = [1, 2, 3, 4].includes(run.turn); return n <= 1 ? (snow ? 'river_night' : 'cx_bank_empty_water') : (snow ? 'cx_bank_dark' : 'cx_bank_water'); }, title: '물안의 첫 밤', place: '물안 · 장터 뒤', testimony: [5, 1],
    text: run => { const ar = at(run, 'river').filter(m => m.arrivedTurn === run.turn).map(m => m.name); const v = [
      `${ar.join(', ')}${josa(ar[ar.length - 1] || '', '가', '이')} 검문소를 지나 물안에 닿았다. 강가 마을은 장터 냄새와 강바람이 섞여 있다.`,
      `${MONTHS[Math.min(run.turn, LAST_TURN)].num}월 물안. ${run.turn === 0 ? '강은 아직 얼지 않았다. 찬 물소리가 밤새 난다.' : run.turn === 1 ? '강가에 살얼음이 잡혔다. 살얼음 밑으로 물 흐르는 소리가 난다.' : run.turn <= 4 ? '강은 하얗게 얼어 있다. 초소 탐조등이 얼음 위를 쓸고 지나간다.' : '강은 녹아 물소리가 크다. 초소 탐조등이 물 위를 쓸고 지나간다.'}`,
      (() => { const one = ar.length === 1 ? ar[0] : null; return [one ? `장터 끝 달걀 장수가 ${one} 쪽을 한 번 보고 고개를 돌렸다.` : '장터 끝 달걀 장수가 우리 쪽을 한 번 보고 고개를 돌렸다.', one ? `국숫집 김이 골목을 덮었다. 아무도 ${one}의 얼굴을 오래 보지 않았다 — 아직은.` : '국숫집 김이 골목을 덮었다. 아무도 우리 얼굴을 오래 보지 않았다 — 아직은.', one ? `검문소 앞에서 경비가 ${one}의 보따리를 한참 내려다보다 손짓으로 보냈다.` : '검문소 앞에서 경비가 우리 보따리를 한참 내려다보다 손짓으로 보냈다.', one ? `어부들이 그물을 말리다 말고 ${J(one, '를', '을')} 따라 고개를 돌렸다.` : '어부들이 그물을 말리다 말고 우리를 따라 고개를 돌렸다.'][(run.seed >>> 0) % 4]; })(),
    ]; return [...v, '잘 곳을 정해야 한다. 집을 빌리면 따뜻하지만 그 집 주인이 우리를 알고, 준비하는 것까지 본다. 숙소는 본 화면에서 달마다 바꿀 수 있다.']; },
    choices: run => lodgingAvail(run).filter(L => L.id !== 'ferry').map(L => ({ label: L.name, sub: L.sub, effect: r => { r.flags.lodgingChosen = true; setLodging(r, L.id); line(r, { text: { inn: (() => { const w = ['', '하나', '둘', '셋', '넷'][at(r, 'river').length] || '여럿'; return `여관 주인이 장부에 "친척 ${w}"${josa(w, '라고', '이라고')} 적었다.`; })(), oki: '옥이가 짚더미를 치워 자리를 만들었다. "언니도 이렇게 건넜어요."', reed: '갈대를 엮어 바람만 막았다. 강이 바로 앞이다.' }[L.id], why: { inn: '따뜻하지만 이름이 장부에 남는다 — 달마다 여관값', oki: '장터에서 얼굴이 사라진다 — 대신 옥이는 우리가 누군지 알고, 헛간에서 우리 준비를 본다(계획을 아는 사람)', reed: '아무도 모르는 곳 · 대신 추운 달엔 얼어붙는다' }[L.id] }); } })),
  },
  egg: {
    when: run => anyAt(run, 'river') && !run.flags.egg, w: 5, art: 'ev_egg_market', title: '달걀', place: '물안 · 장터 끝', testimony: [3, 7],
    text: run => ['장터 끝에서 옥이가 바구니를 내민다. 삶은 달걀이 열 개 남짓.', childAt(run, 'river') ? '아이가 달걀에서 눈을 떼지 못한다.' : run.flags.lodging === 'oki' ? (at(run, 'river').length > 1 ? '"헛간 손님들, 하나씩 들어요."' : '"하나 들어요. 혼자 드시기엔 많지만."') : '"먼 데서 왔지요. 하나 들어요."', run.flags.lodging === 'oki' ? '헛간 주인인 옥이는 이미 우리를 안다. 달걀값을 치를지는 빚의 문제다.' : run.people.oki.met > 0 ? '옥이는 이미 우리 얼굴을 안다. 달걀값을 치를지는 빚의 문제다.' : '옥이와 말을 섞으면 옥이도 우리 얼굴을 기억한다(거처를 안다).'],
    choices: () => [
      { label: '값을 치르고 받는다', sub: '돈 −1 · 식량 +1 · 옥이와 만남', need: { money: 1 }, effect: r => { r.flags.egg = 'paid'; learn(r, 'egg', at(r, 'river').map(m => m.id)); r.people.oki.met++; r.people.oki.lastMet = r.turn; setup(r, 'egg', '옥이에게 달걀값을 치렀다'); line(r, { text: '옥이가 동전을 받으며 처음으로 웃었다. "언니가 강 건너 살아요."', d: [chg(r, 'money', -1), chg(r, 'food', 1)], why: '표식: 옥이에게 빚이 없다' }); } },
      { label: '고맙다며 그냥 받는다', sub: '식량 +1 · 옥이와 만남', effect: r => { r.flags.egg = 'took'; learn(r, 'egg', at(r, 'river').map(m => m.id)); r.people.oki.met++; r.people.oki.lastMet = r.turn; setup(r, 'egg', '옥이의 달걀을 그냥 받았다'); line(r, { text: '달걀은 아직 따뜻했다.', d: [chg(r, 'food', 1)], why: '표식: 옥이의 달걀' }); } },
      { label: '의심스러워 고개를 돌린다', effect: r => { r.flags.egg = 'refused'; setup(r, 'egg', '옥이의 달걀을 거절했다'); line(r, { text: '옥이가 바구니를 거두었다. 아무 말도 하지 않았다.', why: '표식: 옥이를 믿지 않았다' }); } },
    ],
  },
  inspect: {
    when: run => ['home', 'river'].some(r => anyAt(run, r) && run.watch[r] >= 5) && !run.flags.inspected, w: 7, art: 'cx_search', title: '밤의 수색', place: run => inspReg(run) === 'river' ? `물안 · ${lodgingName(run)}` : '솔골 · 집', testimony: [4, 11],
    text: run => { const rv = inspReg(run) === 'river'; const L = run.flags.lodging || 'reed'; return rv && L === 'reed' ? ['갈대 거적 너머로 손전등 빛이 한 줄 들어왔다.', '"검열이다. 나와서 짐 풀어."'] : rv && L === 'oki' ? ['헛간 문이 덜컹 열렸다. 옥이가 등불 없이 뒤에 서 있었다.', '"검열이다. 짐 풀어."'] : ['밤중에 문을 두드리는 소리. 문틈으로 손전등 빛이 한 줄.', '"검열이다. 짐 풀어."']; },
    choices: run => [
      { label: '가만히 짐을 내민다', sub: '가장 침착한 사람이 나선다(침착 4 이상이면 거의 넘어간다) · 돈 숨긴 곳이 갈린다', effect: r => {
        r.flags.inspected = true;
        const reg = inspReg(r);
        const m = [...at(r, reg)].sort((a, b) => b.stats.calm - a.stats.calm)[0] || alive(r)[0];
        const ok = m.stats.calm >= 4 || r.rng() < 0.25 + 0.1 * m.stats.calm;
        const where = r.flags.moneyAt || 'pack';
        if (ok) {
          const lost = where === 'pack' ? Math.ceil(r.money / 2) : where === 'shoe' ? Math.floor(r.money / 4) : 0;
          payoff(r, 'money', where === 'seam' ? '수색 때 솔기 속 돈은 그대로였다' : where === 'shoe' ? '수색 때 밑창 돈은 조금 잃었다' : '수색 때 짐 속 돈 절반을 빼앗겼다');
          line(r, { who: m, text: `${J(m.name, '가', '이')} 눈을 내리깔고 서 있었다. 그들은 짐만 뒤졌다. ${lost ? `지폐 ${lost}장이 사라졌다.` : '숨긴 돈은 그대로였다.'}`, d: [chg(r, 'money', -lost), chg(r, `watch.${reg}`, -2)], why: `침착 ${m.stats.calm}${m.stats.calm >= 4 ? ' ≥ 4' : ' · 운이 따랐다'} — 수상한 게 없다고 보고 갔다 · 돈은 ${{ pack: '짐 속', shoe: '신발 밑창', seam: '솔기 속' }[where]}` });
        } else {
          const lost = where === 'seam' ? Math.floor(r.money / 4) : where === 'shoe' ? Math.ceil(r.money / 2) : r.money;
          payoff(r, 'money', `수색 때 ${{ pack: '짐 속', shoe: '밑창', seam: '솔기' }[where]}까지 뒤져 돈을 잃었다`);
          line(r, { who: m, text: `${J(m.name, '가', '이')} 대답하다 말을 더듬었다. 그들은 옷 솔기와 신발까지 뜯어 보았다. ${lost ? `지폐 ${lost}장이 사라졌다.` : ''}`, d: [chg(r, 'money', -lost), chg(r, `watch.${reg}`, 1), chg(r, 'hp', -1, m)], why: `침착 ${m.stats.calm} — 말이 흔들려 더 의심을 샀다 · 장부에 이름이 올랐다(감시 +1)` });
        }
      } },
      { label: '지폐 두 장을 쥐여 준다', sub: '돈 −2 · 판정 없음 · 감시 −1', need: { money: 2 }, effect: r => { const reg = inspReg(r); r.flags.inspected = true; line(r, { text: '손전등이 꺼졌다. 발소리가 멀어졌다.', d: [chg(r, 'money', -Math.min(2, r.money)), chg(r, `watch.${reg}`, -1)], why: '돈으로 넘겼다 — 짐은 뒤지지 않았다' }); } },
    ],
  },
  // 노래하는 사람이 업혀야 하는 노인이면 빨래터에 나가지 않는다 — 숙소 안에서 부른 노래를 지나가던 어부가 듣는다
  song: {
    light: true, when: run => song(run) && anyAt(run, 'river') && song(run).loc === 'river' && !run.flags.songAsked, w: 4, art: run => song(run)?.traits.includes('carried') ? 'char_elder' : 'ev_washing_winter', title: '옛 노래', place: run => song(run)?.traits.includes('carried') ? `물안 · ${lodgingName(run)}` : '물안 · 강가 빨래터', testimony: [14],
    text: run => song(run)?.traits.includes('carried') ? [`${lodgingName(run)} 안에서 ${J(song(run).name, '가', '이')} 옛 노래를 낮게 흥얼거린다. 업혀야 하는 몸이라 문밖으로는 나가지 않는다.`, '벽 너머 강가 길로 그물을 지고 가던 늙은 어부가 걸음을 멈췄다.'] : [`빨래터에서 ${J(song(run).name, '가', '이')} 옛 노래를 흥얼거린다.`, '저쪽에서 그물을 깁던 늙은 어부가 손을 멈췄다.'],
    choices: run => [
      { label: at(run, 'river').length > 1 ? '조용히 시킨다' : '노래를 멈춘다', effect: r => { r.flags.songAsked = true; const s = song(r); line(r, { who: s, text: '노래가 뚝 그쳤다.', d: [chg(r, 'mor', -1, s)], why: '조심했다' }); } },
      { label: '그대로 둔다', sub: '어부가 듣는다 · 그가 우리 고향과 얼굴을 알게 된다', effect: r => { r.flags.songAsked = true; r.flags.songKnown = true; const s = song(r); const f = r.people.ferry; f.heardSong = true; setup(r, 'song', `${J(s.name, '가', '이')} ${s.traits.includes('carried') ? lodgingName(r) + ' 안에서' : '빨래터에서'} 옛 노래를 불렀다 — 어부가 우리 고향을 알게 됐다`); line(r, { who: s, text: '어부가 다가와 다음 소절을 낮게 이어 불렀다. "우리 어머니 고향 노래요. 솔골 쪽 사람들이구먼."', d: [chg(r, 'mor', 1, s)], why: '표식: 어부가 노래를 기억한다 — 얼음길 안내 값을 받지 않는다. 대신 그는 우리가 어디서 왔는지 안다(그가 믿을 만한지는 수첩을 보라)' }); } },
    ],
  },
  hometown: {
    light: true, when: run => run.flags.hens && !run.people.daebok.informant && anyAt(run, 'river') && !run.flags.hometown, w: 4, art: 'village', title: '고향 소식', place: '물안 · 장터',
    text: () => ['솔골에서 온 소금 장수가 말을 전한다.', '"대복이네가 너희 닭을 제 닭처럼 키운다더라. 알도 잘 낳는대."'],
    choices: () => [
      { label: '웃으며 소식을 되묻는다', sub: '사기 +1 · 소금 장수가 우리 얼굴을 안다(감시 +1)', effect: r => { r.flags.hometown = true; payoff(r, 'hens', '대복 아저씨는 닭을 지켰다 — 그 소식을 되묻다 소금 장수에게 얼굴이 알려졌다'); line(r, { text: '오랜만에 다 같이 웃었다. 소금 장수가 "솔골 사람들 물안에 있더라고 전할까?" 했다.', d: [...alive(r).filter(m => m.loc !== 'far').map(m => chg(r, 'mor', 1, m)), chg(r, 'watch.river', 1)], why: '맡긴 닭이 무사하다 — 대신 고향 소식을 나른 사람이 이제 우리가 어디 있는지 안다' }); } },
      { label: '모르는 사람인 척한다', sub: '아무도 모른다', effect: r => { r.flags.hometown = true; payoff(r, 'hens', '대복 아저씨는 닭을 지켰다 — 모르는 척 들은 고향 소식'); line(r, { text: '고개만 끄덕이고 돌아섰다. 웃음은 방에 와서야 터졌다.', why: '맡긴 닭이 무사하다 · 소금 장수는 우리를 알아보지 못했다' }); } },
    ],
  },
  icecry: {
    when: run => anyAt(run, 'river') && ['soft', 'floe'].includes(month(run).ice) && !run.flags.icecry && run.people.ferry.lastMet !== run.turn && !(run.iceInfo[run.turn + 1] && (run.turn + 2 > LAST_TURN || run.iceInfo[run.turn + 2])), w: 3, art: 'river_night', title: '얼음이 운다', place: '물안 · 강가', testimony: [3, 17],
    text: () => ['밤마다 강에서 낮은 소리가 길게 번진다.', '여울 쪽부터 얼음이 검게 변했다.'],
    choices: () => [
      { label: '어부에게 어느 쪽이 단단한지 묻는다', sub: '다음 달·그다음 달 얼음·물 상태를 안다(이달은 이미 끝났다) · 어부와 만남', effect: r => { r.flags.icecry = true; r.people.ferry.met++; r.people.ferry.lastMet = r.turn; ferryTalk(r); } },
      { label: '서두르자고 한다', effect: r => { r.flags.icecry = true; line(r, { text: '모두 고개를 끄덕였지만 아무도 먼저 일어서지 않았다.', d: [chg(r, 'trust', -1)], why: '조급함' }); } },
    ],
  },
  bread_boy: {
    when: run => run.flags.bread && has(run, 'dy') && M(run, 'dy').loc === 'river' && !['rest', 'cross'].includes(orderOf(run, 'dy')) && !run.flags.breadBoy, w: 8, art: 'ev_market_boy', title: '역 앞의 아이', place: '물안 · 장터 뒤',
    text: () => ['장터 뒤에서 짐을 나르는 아이가 동이를 알아본다.', '역 앞 계단에서 빵을 쥐고 잠들었던 그 아이.'],
    choices: () => [
      { label: '아는 척한다', sub: '아이가 반가워 큰 소리로 부를 수 있다(감시 +1)', effect: r => {
        r.flags.breadBoy = true;
        const inf = r.informants.find(p => PEOPLE[p].region === 'river');
        payoff(r, 'bread', '빵을 받았던 아이가 귀띔해 주었다 — 반가워 부르는 소리에 장터가 돌아보았다');
        line(r, { text: '"형아!" 아이가 장터 한복판에서 손을 흔들었다. 몇 사람이 돌아보았다.', d: [chg(r, 'watch.river', 1)], why: '도움은 소리를 낸다 — 장터에 낯선 얼굴이 알려졌다' });
        if (inf) { const p = r.people[inf]; const c = { kind: 'hard', key: 'boy', text: `역 앞 아이가 속삭였다: "${PEOPLE[inf].name}, 밤에 군 사무소 사람이랑 술 먹어요."`, turn: r.turn, by: '역 앞 아이', source: 'rumor' }; p.clues.push(c); line(r, { text: '아이가 귓속말을 하고 사라졌다.', why: `${PEOPLE[inf].name}에 대한 단서` }); }
        else line(r, { text: '"여기 사람들은 괜찮아요. 경비만 조심해요." 아이가 사라졌다.', why: '물안의 접촉 인물 중엔 밀고자가 없다는 뜻' });
      } },
      { label: '모른 척 지나간다', sub: '아무도 돌아보지 않는다 · 동이 사기 −1', effect: r => { r.flags.breadBoy = true; payoff(r, 'bread', '빵을 받았던 아이를 물안 장터에서 모른 척 지나쳤다'); const d = M(r, 'dy'); line(r, { who: d, text: '아이가 무언가 말하려다 입을 다물었다. 동이는 끝까지 고개를 돌리지 않았다.', d: d ? [chg(r, 'mor', -1, d)] : [], why: '조용히 지나갔다 — 아이가 무엇을 알았는지는 모른다' }); } },
    ],
  },
  // 조용한 달: 연달아 나오지 않는다 · 건너기·잃음·감시 8이 있던 달엔 나오지 않는다 · 등장하는 아이는 그 장소에 있는 아이
  quiet: {
    light: true, when: run => alive(run).some(m => m.loc !== 'far') && run.flags.quietTurn !== run.turn - 1 && !run.crossings.some(c => c.turn === run.turn) && run.flags.lossTurn !== run.turn && run.watch.river < 8, w: 0.4, art: 'cx_empty_place', title: '조용한 달', place: run => anyAt(run, 'river') ? `물안 · ${lodgingName(run)}` : '솔골 · 방 안',
    text: run => [['아무 일도 없는 달이 제일 길다.', '바람 소리만 났다. 누구도 강 이야기를 꺼내지 않았다.', '하루하루가 같은 모양으로 지나갔다. 그게 고마웠다.'][(run.turn + run.seed) % 3]],
    choices: run => { const loc = anyAt(run, 'river') ? 'river' : 'home'; const far = anyAt(run, 'far'), gone = run.members.some(m => m.status === 'lost' || m.status === 'stayed'); const ks = at(run, loc).filter(m => m.traits.includes('child')); return [
      ...(ks.length && at(run, loc).some(m => !m.traits.includes('child')) ? [{ label: `${ks.map(m => m.name).join(', ')}에게 글자를 가르친다`, sub: '아이 사기 +1', effect: r => { r.flags.quietTurn = r.turn; const kk = at(r, loc).filter(m => m.traits.includes('child')); line(r, { text: '아궁이 재 위에 손가락으로 이름을 썼다.', d: kk.map(m => chg(r, 'mor', 1, m)), why: '조용한 밤' }); } }] : [{ label: far ? '건너편에 있는 사람들 이름을 하나씩 불러 본다' : gone ? '곁에 없는 사람들 이름을 하나씩 불러 본다' : '고향에 두고 온 사람들 이름을 하나씩 불러 본다', sub: '사기 +1', effect: r => { r.flags.quietTurn = r.turn; const ms = alive(r).filter(m => m.loc !== 'far'); line(r, { text: '소리 내지 않고 입 모양으로만 불렀다.', d: ms.map(m => chg(r, 'mor', 1, m)), why: '조용한 밤' }); } }]),
      { label: '헌 옷을 기워 판다', sub: '돈 +1', effect: r => { r.flags.quietTurn = r.turn; line(r, { text: '헌 솜옷 두 벌이 국수 몇 그릇 값이 됐다.', d: [chg(r, 'money', 1)], why: '바느질' }); } },
    ]; },
  },

  // ---------------- 공통: 건너 변두리 ----------------
  left_behind: {
    must: true, when: run => run.crossedTurn != null && anyAt(run, 'river') && anyAt(run, 'far') && !run.flags.leftBehind, w: 25, art: 'river_night', title: '건너편의 불빛', place: '물안 · 강가',
    text: run => { const r = at(run, 'river'); const st = stayedAt(run, 'river'); return [r.length === 1 ? (st ? `${J(r[0].name, '는', '은')} 물안에 남았다. ${lodgingName(run)}에는 ${r[0].name} 하나 — 장터 뒤 부엌방에는 ${st.name}${josa(st.name, '가', '이')} 있다. 같은 마을이다.` : `${J(r[0].name, '는', '은')} 혼자 물안에 남았다. 밤이면 ${r[0].name}의 숨소리만 ${lodgingName(run)}에 찼다.`) : `${r.map(m => m.name).join(', ')}만 물안에 남았다.`, '강 건너 둑 위에서 누군가 손전등을 두 번 깜빡였다. 건너간 사람들이다 — 살아 있다는 뜻 같았다.']; },
    choices: () => [
      { label: '같은 신호로 답한다', sub: '사기 +1 · 감시 +1', effect: r => { r.flags.leftBehind = true; line(r, { text: '두 번 깜빡였다. 저쪽 불빛이 꺼졌다. 살아 있다는 뜻이다.', d: [...at(r, 'river').map(m => chg(r, 'mor', 1, m)), chg(r, 'watch.river', 1)], why: '불빛은 초소에서도 보인다' }); } },
      { label: '답하지 않는다', effect: r => { r.flags.leftBehind = true; line(r, { text: '불빛은 한참 더 깜빡이다 멎었다.', d: at(r, 'river').map(m => chg(r, 'mor', -1, m)), why: '조심했다' }); } },
    ],
  },

  // 같은 물안에 스스로 남은 사람과 다시 만난다 — 다음 달 건너기 명단에 다시 넣을 수 있다
  stay_reunion: {
    must: true, when: run => { const st = stayedAt(run, 'river'); return st && run.crossedTurn != null && at(run, 'river').length >= 1 && !run.flags.stayReunion; }, w: 20, art: 'ev_stay_behind', title: '다시 만난 밤', place: () => `물안 · ${STAY_PLACE}`, testimony: [14, 2],
    text: run => { const st = stayedAt(run, 'river') || M(run, run.flags.stayed?.id); const r = at(run, 'river'); return [`${listName(r)}${josa(r[r.length - 1].name, '가', '이')} 장터 뒤 부엌방 문 앞에 섰다. 안에서 ${st.name}의 기침 소리가 났다.`, `${J(st.name, '는', '은')} 아직 우리가 다 건넌 줄 알고 있다.`]; },
    choices: run => { const st = stayedAt(run, 'river') || M(run, run.flags.stayed?.id) || { name: '' }; return [
      { label: '문을 두드린다', sub: `${st.name}${josa(st.name, '가', '이')} 다시 무리에 든다 · ${lastMonth(run) ? '이달이 마지막이라 함께 건널 날은 없다' : '다음 달 건너기 명단에 넣을 수 있다'} · 식량을 같이 먹는다`, effect: r => { r.flags.stayReunion = 'knock'; const s = stayedAt(r, 'river'); s.status = 'ok'; s.loc = 'river'; s.lostWhy = null; s.arrivedTurn = r.turn; r.flags.stayed.reunited = r.turn; payoff(r, 'promise', `${MONTHS[Math.min(r.turn, LAST_TURN)].num}월, ${J(s.name, '가', '이')} 말없이 이불 한쪽을 들췄다 — 다시 같이 간다`, true); line(r, { who: s, text: `${J(s.name, '는', '은')} 아무것도 묻지 않고 이불 한쪽을 들췄다.`, d: [...at(r, 'river').map(m => chg(r, 'mor', 1, m))], why: `${J(s.name, '는', '은')} 다시 우리 무리다 — 다음 달부터 건너기 명단에 들 수 있다` }); } },
      { label: '문 앞에서 돌아선다', sub: '사기 −1 · 약속은 그대로 남는다', effect: r => { r.flags.stayReunion = 'turned'; const s = stayedAt(r, 'river'); line(r, { text: `문 앞에서 한참 서 있다가 돌아섰다. ${s.name}의 기침 소리가 등 뒤로 따라왔다.`, d: at(r, 'river').map(m => chg(r, 'mor', -1, m)), why: '같이 가자고 하면 또 두고 갈 수도 있다' }); } },
    ]; },
  },
  // 무리가 나뉜 순간, 건너편 쪽의 멈춤(부분 도착 · 이쪽에서 누가 잡힘). 엄마 없이 건넌 아이들은 아이들만의 장면.
  split_far: {
    must: true, when: run => anyAt(run, 'far') && !run.flags['splitFar' + run.turn] && (run.crossings.some(c => c.turn === run.turn && c.crossed.length && (c.back.length || c.lost.length || alive(run).some(m => m.loc !== 'far' && m.status === 'ok'))) || (run.flags.lossTurn === run.turn && run.losses?.some(l => l.turn === run.turn))), w: 900, art: 'cx_empty_place', title: '멈춤 — 건너편', place: () => '건너 변두리 · 옥수수밭 창고',
    text: run => { const f = at(run, 'far'); const kidsOnly = f.every(m => isYoung(m)); const miss = run.members.filter(m => m.loc !== 'far' || m.status !== 'ok').filter(m => m.status !== 'lost' || m.lostTurn === run.turn).map(m => m.name); const big = [...f].sort((a, b) => ageOf(b) - ageOf(a))[0]; const small = f.find(m => m !== big);
      if (kidsOnly && small) return [`${J(big.name, '가', '이')} ${J(small.name, '를', '을')} 품에 안고 창고 구석에 앉았다. ${lastMonth(run) ? '"엄마는 꼭 와."' : '"엄마는 다음 달에 와."'}`, `${J(small.name, '는', '은')} 대답하지 않았다. 둘 다 강 쪽 벽만 보았다.`];
      if (kidsOnly) return [`${J(big.name, '는', '은')} 창고 구석에서 무릎을 안고 앉았다. 강 쪽 벽만 보았다.`];
      return [`${listName(f)}${josa(f[f.length - 1].name, '는', '은')} 창고 틈으로 강 쪽을 보았다.`, `${miss.join(', ')}의 자리가 비어 있다. 아무도 먼저 눕지 않았다.`]; },
    choices: run => { const f = at(run, 'far'); const kidsOnly = f.every(m => isYoung(m)); const big = [...f].sort((a, b) => ageOf(b) - ageOf(a))[0]; return [
      { label: kidsOnly && f.length > 1 ? `${J(big.name, '가', '이')} 엄마 이야기를 해 준다` : (alive(run).filter(m => m.loc !== 'far').length === 1 ? `${alive(run).find(m => m.loc !== 'far').name}의 이름을 불러 본다` : '남은 사람들 이름을 하나씩 불러 본다'), sub: '사기 +1(건너편 모두)', effect: r => { r.flags['splitFar' + r.turn] = true; (r.griefChoices = r.griefChoices || []).push({ turn: r.turn, text: kidsOnly ? `건너편 창고에서 ${big.name}이 동생에게 엄마 이야기를 해 주었다` : '건너편에서 남은 사람들 이름을 하나씩 불러 보았다' }); line(r, { text: kidsOnly ? '엄마가 부르던 노래를 작은 소리로 따라 불렀다.' : '소리 내지 않고 입 모양으로만 불렀다.', d: at(r, 'far').map(m => chg(r, 'mor', 1, m)), why: '나뉜 밤 — 건너편에서' }); } },
      { label: '밤마다 둑에 나가 강 건너 초소 불빛을 지켜본다', sub: `기력 −1(${alive(run).filter(m => m.loc === 'far').length > 1 ? '건너편 모두' : alive(run).find(m => m.loc === 'far')?.name || ''}) · 남은 사람이 건너는 밤, 건너편에서 손전등으로 둑 상황을 알려 준다(강둑 위험 ▼)`, effect: r => { r.flags['splitFar' + r.turn] = true; r.flags.signal = { turn: r.turn }; (r.griefChoices = r.griefChoices || []).push({ turn: r.turn, text: '건너편에서 밤마다 강 건너 초소 불빛을 지켜보았다' }); line(r, { text: '초소 불빛이 꺼지고 켜지는 때를 밤마다 손가락으로 셌다.', d: at(r, 'far').map(m => chg(r, 'hp', -1, m)), why: '나뉜 밤 — 건너편에서 · 남은 사람이 건너는 밤, 건너편 둑에서 손전등 신호를 보낸다(강둑 ▼)' }); } },
    ]; },
  },
  alone_note: {
    when: run => at(run, 'river').length >= 1 && anyAt(run, 'far') && run.flags.leftBehind && !run.flags.aloneNote, w: 6, art: 'river_night', title: '어부 편의 쪽지', place: '물안 · 빨래터',
    text: run => ['늙은 어부가 그물을 걷다 말고 말한다. "건너편에 쪽지 하나쯤은 전해 줄 수 있어."', `쓸 것이라곤 ${at(run, 'river').length === 1 ? at(run, 'river')[0].name + '의' : '우리'} 주머니 속 몽당연필과 어부가 내준 담뱃갑 안쪽뿐이다.`],
    choices: run => [
      { label: '"곧 간다"고 쓴다', sub: '사기 +1 · 어부가 우리 사정을 안다', effect: r => { r.flags.aloneNote = true; r.people.ferry.note = true; line(r, { text: '쪽지는 세 번 접혔다. 어부의 손이 따뜻했다.', d: at(r, 'river').map(m => chg(r, 'mor', 1, m)), why: '어부는 이제 우리 거처를 안다(날은 모른다) — 그가 믿을 만한지는 수첩을 보라' }); } },
      { label: '쓰지 않는다', sub: '아무도 모른다', effect: r => { r.flags.aloneNote = true; line(r, { text: '연필을 도로 주머니에 넣었다.', why: '조심했다' }); } },
    ],
  },

  // ---------------- 정순네 ----------------
  js_lie: {
    when: run => run.preset === 'jeongsun' && run.turn <= 1 && together(run, 'js', 'bm'), w: 6, art: 'char_mother', title: '딸에게 하는 말', place: '솔골 · 집', testimony: [17, 4],
    text: () => ['봄이가 묻는다. "엄마, 우리 어디 가?"', '대답에 따라 아이는 다르게 걷는다.'],
    choices: () => [
      { label: '"할머니 고향에 가."', effect: r => line(r, { who: M(r, 'bm'), text: '봄이는 할머니 고향이 이렇게 먼 줄 몰랐다.', why: '' }) },
      { label: '"숨바꼭질이야. 들키면 지는 거야."', sub: '봄이 침착 +1', effect: r => { const b = M(r, 'bm'); b.stats.calm += 1; r.flags.game = true; line(r, { who: b, text: '봄이 눈이 반짝였다. 숨는 건 잘한다고 했다. 그 말이 가슴에 걸렸다.', d: [{ label: '봄이 침착', amt: 1 }], why: '놀이라고 믿으면 아이는 숨을 참는다' }); } },
      { label: '"멀리 가. 돌아오지 않을 거야."', sub: '신뢰 +1', effect: r => line(r, { who: M(r, 'bm'), text: '봄이는 엄마 얼굴을 한참 보다가 제 신발 끈을 스스로 묶었다.', d: [chg(r, 'trust', 1), chg(r, 'mor', -1, M(r, 'bm'))], why: '진실은 무겁지만 아이를 어른으로 만든다' }) },
    ],
  },
  js_feet: {
    when: run => run.preset === 'jeongsun' && month(run).cold && together(run, 'js', 'bm') && M(run, 'bm').loc !== 'far' && M(run, 'bm').hp <= 4, w: 5, art: 'mother_scene2', title: '언 발', place: run => M(run, 'bm').loc === 'river' ? `물안 · ${lodgingName(run)}` : '솔골 · 방 안', testimony: [4, 3],
    text: () => ['봄이 발이 하얗다. 아프다고 하지 않는다. 그게 더 무섭다.'],
    choices: run => [
      { label: '품에 넣고 비벼 준다', sub: `정순 기력 −1 · 봄이 기력 +${Math.min(2, 5 - M(run, 'bm').hp)}`, effect: r => line(r, { who: M(r, 'js'), text: '발이 천천히 붉어졌다. 아이가 그제야 울었다.', d: [chg(r, 'hp', -1, M(r, 'js')), chg(r, 'hp', 2, M(r, 'bm'))], why: '체온을 나눴다' }) },
      { label: '솜옷을 봄이에게 몰아 준다', sub: '솜옷이 있으면', effect: r => line(r, { who: M(r, 'bm'), text: '봄이가 솜옷 두 벌 속에서 고개만 내밀었다.', d: [chg(r, 'hp', 1, M(r, 'bm')), chg(r, 'mor', -1, M(r, 'js'))], why: r.items.coat ? '솜옷은 노인·아이 먼저' : '솜옷이 없어 덜 됐다' }) },
    ],
  },
  js_grandma: {
    when: run => run.preset === 'jeongsun' && together(run, 'hm', 'js') && M(run, 'hm').loc === 'river' && !lastMonth(run) && !run.flags.hmAsked, w: 4, art: 'ev_grandma_bills', title: '두고 가라', place: run => `물안 · ${lodgingName(run)}`, testimony: [14, 2],
    text: () => ['할머니가 정순의 손을 잡는다. "나는 여기 두고 가라. 늙은 걸음이 너희를 잡는다."', '할머니가 버선 속에서 꼬깃한 지폐를 꺼낸다.'],
    choices: () => [
      { label: '"같이 가요."', sub: '신뢰 +1 · 할머니 사기 +1', effect: r => { r.flags.hmAsked = true; line(r, { who: M(r, 'hm'), text: '할머니는 지폐를 도로 버선에 넣었다. "그럼 내 걸음에 맞춰라."', d: [chg(r, 'trust', 1), chg(r, 'mor', 1, M(r, 'hm'))], why: '같이 간다' }); } },
      { label: '돈을 받고, 꼭 데리러 오겠다고 한다', sub: '돈 +3 · 할머니는 물안에 남는다 · 다음 달 멈춤', effect: r => { r.flags.hmAsked = true; const h = M(r, 'hm'); h.status = 'stayed'; h.lostWhy = `물안 ${STAY_PLACE}에 남았다 — "꼭 데리러 와라"`; h.stayTurn = r.turn; h.stayAt = 'river'; r.flags.stayed = { id: 'hm', name: h.name, turn: r.turn, where: `물안 ${STAY_PLACE}` }; setup(r, 'promise', `${h.name}에게 "꼭 데리러 오겠다"고 했다`); line(r, { who: h, text: `${J(h.name, '를', '을')} ${STAY_PLACE}에 모셔다 드렸다. ${J(h.name, '가', '이')} 봄이 머리를 오래 쓰다듬었다. 그 집 문을 나서며 아무도 뒤를 보지 않았다.`, d: [chg(r, 'money', 3), chg(r, 'trust', -1)], why: `${J(h.name, '는', '은')} 물안에 남는다 — 버선 속 지폐를 우리 손에 쥐여 주었다. "꼭 데리러 와라."` }); } },
    ],
  },

  // ---------------- 기철 형제 ----------------
  gc_bread: {
    when: run => run.preset === 'gicheol' && run.turn <= 1 && has(run, 'dy') && M(run, 'dy').loc === 'home', w: 6, art: 'char_boy', title: '역 앞 계단', place: '솔골 · 역 앞', testimony: [8],
    text: () => ['동이가 자던 역 앞 계단에 아이 셋이 아직 자고 있다.', '동이 주머니에 언 빵이 한 덩이.'],
    choices: () => [
      { label: '빵을 쪼개 두고 간다', sub: '식량 −1', effect: r => { r.flags.bread = true; setup(r, 'bread', '동이가 역 앞 아이에게 빵을 쪼개 주었다'); line(r, { who: M(r, 'dy'), text: '제일 작은 아이 손에 쥐여 주었다. 아이는 깨지 않았다.', d: [chg(r, 'food', -1), chg(r, 'mor', 1, M(r, 'dy'))], why: '표식: 역 앞 아이' }); } },
      { label: '말없이 일어선다', effect: r => line(r, { who: M(r, 'dy'), text: '계단 아래로 내려가며 한 번도 돌아보지 않았다.', why: '' }) },
    ],
  },
  gc_pole: {
    when: run => run.preset === 'gicheol' && has(run, 'ms') && M(run, 'ms').loc === 'river' && !run.flags.msPole && !run.items.pole, w: 5, art: run => together(run, 'ms', 'gc') ? 'crutch_scene1' : 'cx_bank_empty_water', title: '장대', place: '물안 · 버드나무 아래', testimony: [9, 2],
    text: run => ['명수가 버드나무 가지를 오래 본다.', riverKind(run.turn) === 'ice' ? '"목발로는 얼음에서 못 버텨. 장대가 있으면 된다."' : '"목발로는 물살에서 못 버텨. 장대로 바닥을 짚으면 된다."'],
    choices: run => [
      { label: '명수에게 장대를 깎게 한다', sub: '장대 +1 · 명수 기력 −1', effect: r => { r.flags.msPole = true; if (!r.cb.gear_pole?.payText) r.flags.poleBy = 'ms'; setup(r, 'gear_pole', '명수가 버드나무로 장대를 깎았다'); line(r, { who: M(r, 'ms'), text: '밤새 칼질 소리. 아침에 그의 키만 한 장대가 벽에 기대 있었다.', d: [chg(r, 'item.pole', 1), chg(r, 'hp', -1, M(r, 'ms'))], why: '목발의 불리함을 상쇄한다' }); } },
      ...(together(run, 'ms', 'gc') ? [{ label: '"쉬어. 내가 업고 간다." (기철)', sub: '신뢰 +1', effect: r => { r.flags.msPole = true; line(r, { who: M(r, 'gc'), text: '명수가 웃었다. "형 등은 이제 지겹다."', d: [chg(r, 'trust', 1), chg(r, 'hp', 1, M(r, 'ms'))], why: '' }); } }] : [{ label: '오늘은 그냥 둔다', sub: '명수 사기 −1', effect: r => { r.flags.msPole = true; line(r, { who: M(r, 'ms'), text: '명수는 가지를 한참 보다가 돌아섰다.', d: [chg(r, 'mor', -1, M(r, 'ms'))], why: '업어 줄 사람도, 깎을 기운도 없었다' }); } }]),
    ],
  },
  gc_first: {
    when: run => run.preset === 'gicheol' && has(run, 'ms') && has(run, 'gc') && M(run, 'ms').loc === 'river' && M(run, 'gc').loc === 'river' && run.turn >= 3 && !lastMonth(run) && !run.flags.gcFirst, w: 4, art: 'char_crutch', title: '먼저 가라', place: run => `물안 · ${lodgingName(run)}`, testimony: [2],
    text: () => ['명수가 말한다. "형, 나 때문에 다 같이 잡히면 안 돼."', '"형이 먼저 건너. 나는 다음 달에 갈게."'],
    choices: run => [
      { label: '"같이 간다."', sub: '신뢰 +1 · 셋이 같은 밤에 건넌다 — 명수 걸음에 맞춰 강둑에 오래 머문다(강둑 위험 ▲, 무리 전체)', effect: r => { r.flags.gcFirst = 'together'; setup(r, 'together', '기철이 명수에게 "같이 간다"고 했다'); line(r, { who: M(r, 'ms'), text: '명수가 웃었다. "그럴 줄 알았어, 형."', d: [chg(r, 'trust', 1)], why: '명수를 두고 가지 않는다 — 대신 명수 걸음에 맞춰 날을 고른다' }); } },
      { label: '"…알았다. 건너편에서 기다리마."', sub: `명수는 남아 다음 달 혼자 건넌다 — ${at(run, 'river').filter(m => m.id !== 'ms').map(m => m.name).join('·')}${josa(at(run, 'river').filter(m => m.id !== 'ms').slice(-1)[0]?.name || '', '는', '은')} 강둑 ▲가 없어지고, 명수는 혼자라 얼음·물 ▲▲ · 건너기 계획에서 명수는 처음부터 빠진다`, effect: r => { r.flags.gcFirst = 'split'; r.flags.gcFirstTurn = r.turn; setup(r, 'wait_far', '명수가 "형 먼저 가"라고 했다 — 기철은 "건너편에서 기다리마" 했다'); line(r, { who: M(r, 'ms'), text: '기철은 오래 명수 얼굴을 보다가 고개를 끄덕였다.', d: [chg(r, 'trust', -1), chg(r, 'mor', 1, M(r, 'ms'))], why: '셋이 가면 명수 걸음에 맞춰 강둑에 오래 머문다 — 대신 명수는 혼자 건너야 한다(끌어 줄 사람이 없다)' }); } },
    ],
  },
  gc_dongi: {
    light: true, when: run => run.preset === 'gicheol' && has(run, 'dy') && M(run, 'dy').loc === 'river' && !['rest', 'cross'].includes(orderOf(run, 'dy')) && !run.flags.dongi, w: 4, art: 'boy_scene1', title: '동이의 친구', place: '물안 · 장터', testimony: [8, 17],
    text: () => ['동이가 장터에서 젊은 경비병과 딱지를 친다. 방언이 안 나오니 아무도 묻지 않는다.'],
    choices: () => [
      { label: '계속 놀게 둔다', sub: '경비병 단서 · 감시 +1', effect: r => { r.flags.dongi = true; const p = r.people.guard; const c0 = p.queue.shift(); const c = c0 ? { kind: c0.kind, key: c0.key, text: clueText(c0, '동이') } : null; if (c) { p.clues.push({ ...c, turn: r.turn, by: '동이', source: 'meet' }); p.met = Math.max(p.met, 1); p.lastMet = r.turn; } line(r, { who: M(r, 'dy'), text: `동이가 들은 말: "${c ? c.text : '경비병은 별말이 없었다.'}"`, d: [chg(r, 'watch.river', 1)], why: '젊은 경비병에 대한 단서 · 아이가 눈에 띄었다' }); } },
      { label: '불러들인다', effect: r => { r.flags.dongi = true; line(r, { who: M(r, 'dy'), text: '동이가 입을 내밀고 들어왔다.', d: [chg(r, 'mor', -1, M(r, 'dy'))], why: '놀던 걸 빼앗겨 시무룩하다' }); } },
    ],
  },

  // ---------------- 석구네 ----------------
  sg_quilt: {
    when: run => run.preset === 'seokgu' && run.turn <= 1, w: 6, art: 'char_elder', title: '이불 한 채', place: '솔골 · 집', testimony: [14],
    text: () => ['솜이 든 두꺼운 이불과 얇은 홑이불.', '노모를 업으면 손에 들 수 있는 건 하나다.'],
    choices: () => [
      { label: '두꺼운 이불', sub: '솜옷 +1 · 석구 기력 −1', effect: r => line(r, { who: M(r, 'sg'), text: '어머니 몫으로 두꺼운 이불을 묶었다. 업고 떠나는 날 이불째 업을 것이다. 어깨가 벌써 무거웠다.', d: [chg(r, 'item.coat', 1), chg(r, 'hp', -1, M(r, 'sg'))], why: '이불이 솜옷 한 벌 몫' }) },
      { label: '홑이불', sub: '흰 천 +1', effect: r => { setup(r, 'gear_cloth', '석구가 흰 홑이불(흰 천)을 챙겼다'); line(r, { who: M(r, 'nm'), text: '가볍다. 노모가 "나는 안 춥다"고 했다. 거짓말이었다.', d: [chg(r, 'item.cloth', 1)], why: '흰 홑이불은 눈 오는 밤 흰 천이 된다' }); } },
    ],
  },
  sg_rest: {
    when: run => run.preset === 'seokgu' && together(run, 'nm', 'sg') && M(run, 'sg').loc !== 'far' && M(run, 'nm').hp <= 3, w: 5, art: 'elder_scene1', title: '쉬어 가자', place: run => M(run, 'sg').loc === 'river' ? `물안 · ${lodgingName(run)}` : '솔골 · 방 안', testimony: [14],
    text: () => ['노모가 석구 등을 두드린다. "내려 놔라. 좀 쉬어 가자."', '어머니 손이 얼음장이다.'],
    choices: () => [
      { label: '외투 안에 어머니 손을 넣는다', sub: '석구 −1 · 노모 +2', effect: r => line(r, { who: M(r, 'sg'), text: '가슴팍에 닿은 손이 천천히 녹았다.', d: [chg(r, 'hp', -1, M(r, 'sg')), chg(r, 'hp', 2, M(r, 'nm'))], why: '체온을 나눴다' }) },
      { label: '"조금만 더 버텨요."', effect: r => line(r, { who: M(r, 'nm'), text: '노모는 더 말하지 않았다.', d: [chg(r, 'mor', -1, M(r, 'nm'))], why: '쉬자는 말을 들어주지 않았다' }) },
    ],
  },
  sg_cry: {
    when: run => run.preset === 'seokgu' && together(run, 'hd', 'mo') && M(run, 'hd').loc === 'river' && !run.flags.hdCry, w: 5, art: run => ['oki', 'ferry'].includes(run.flags.lodging) ? 'cx_shed_dark' : run.flags.lodging === 'reed' ? 'cx_retreat' : 'cx_safe_room', title: '아이 울음', place: run => `물안 · ${lodgingName(run)}`, testimony: [4, 7],
    text: run => ['해든이가 밤중에 깨서 운다.', run.flags.lodging === 'reed' ? '갈대 너머 둑길에서 발소리가 멎었다. 누가 듣고 있다.' : run.flags.lodging === 'oki' ? '헛간 판자벽이 얇다. 마당 건너 옥이네 안채에서 기침 소리가 멎었다. 듣고 있다.' : run.flags.lodging === 'ferry' ? '그물 창고 판자벽 너머 골목에서 발소리가 멎었다. 듣고 있다.' : '벽이 얇다. 옆방에서 기침 소리가 멎었다. 듣고 있다.'],
    choices: run => [
      { label: '미옥이 안고 자장가를 부른다', sub: '침착 판정', effect: r => { r.flags.hdCry = true; const mo = M(r, 'mo'); const ok = mo && (mo.stats.calm >= 4 || r.rng() < 0.5); line(r, { who: mo || M(r, 'hd'), text: ok ? (r.flags.lodging === 'reed' ? '울음이 잦아들었다. 둑길 발소리가 다시 멀어졌다.' : '울음이 잦아들었다. 옆방 기침이 다시 시작됐다.') : '울음이 쉽게 그치지 않았다.', d: ok ? [] : [chg(r, 'watch.river', 1)], why: mo ? `미옥 침착 ${mo.stats.calm}${ok ? '' : ' — 울음이 밖으로 새어 나갔다'}` : '달랠 사람이 곁에 없었다' }); } },
      { label: run.flags.lodging === 'reed' ? '갈대 거적을 걷고 강바람 소리에 묻는다' : '창을 열고 바람 소리에 묻는다', sub: '해든 기력 −1', effect: r => { r.flags.hdCry = true; line(r, { who: M(r, 'hd'), text: '찬바람에 아이가 놀라 울음을 그쳤다.', d: [chg(r, 'hp', -1, M(r, 'hd'))], why: '찬바람을 맞았다' }); } },
    ],
  },
  sg_back: {
    when: run => run.preset === 'seokgu' && together(run, 'sg', 'nm') && M(run, 'sg').loc !== 'far' && run.turn >= 3 && !run.flags.sgBack, w: 3, art: 'elder_scene2', title: '허리', place: run => M(run, 'sg').loc === 'river' ? `물안 · ${lodgingName(run)}` : '솔골 · 방 안', testimony: [14, 2],
    text: () => ['석구 허리가 칼로 벤 듯 굳었다. 어머니를 업을 수도 내려놓을 수도 없다.'],
    choices: () => [
      { label: '노모가 아들 허리를 주무른다', sub: '석구 +2 · 노모 −1', effect: r => { r.flags.sgBack = true; line(r, { who: M(r, 'nm'), text: '어릴 때 배를 쓸어 주던 손이었다.', d: [chg(r, 'hp', 2, M(r, 'sg')), chg(r, 'hp', -1, M(r, 'nm'))], why: '노모가 기운을 나눠 썼다' }); } },
      { label: '이를 악문다', sub: '석구 −1', effect: r => { r.flags.sgBack = true; line(r, { who: M(r, 'sg'), text: '한 걸음마다 숨을 셋으로 나눠 쉬었다.', d: [chg(r, 'hp', -1, M(r, 'sg'))], why: '굳은 허리로 버텼다' }); } },
    ],
  },

  // ---------------- 스스로 남은 사람(두고 온 사람): 잡힌 사람처럼 멈춤 ----------------
  stay_wait: {
    must: true, when: run => run.flags.stayed && !run.flags.stayWaitDone && run.turn < LAST_TURN && run.turn > run.flags.stayed.turn && run.turn <= run.flags.stayed.turn + 2 && alive(run).some(m => m.loc === 'river'), w: 900, art: 'ev_stay_behind', title: '멈춤', place: run => `${run.flags.stayed.name}${josa(run.flags.stayed.name, '가', '이')} 없는 첫 밤`, testimony: [14, 2],
    text: run => { const n = run.flags.stayed.name; const rv = at(run, 'river'); const kid = rv.find(m => m.traits.includes('child')); return [`${n}의 이불은 개어서 두고 왔다. 같은 물안인데 한 번도 그쪽 길로 가지 않았다.`, kid ? `${J(kid.name, '가', '이')} 자다가 "${n}" 하고 불렀다. 아무도 대답하지 않았다.` : rv.length === 1 ? `${J(rv[0].name, '는', '은')} 밤마다 ${n}의 기침 소리를 들은 것 같았다. 잠자리에는 혼자였다.` : `밤마다 누군가 ${n}의 기침 소리를 들은 것 같다고 했다.`]; },
    choices: run => { const n = run.flags.stayed.name; const rv = at(run, 'river'); const all = rv.length === 1 ? rv[0].name : '모두'; return [
      { label: `${n}${josa(n, '가', '이')} 있는 곳 앞을 한 번 지나가 본다`, sub: `감시 +1 · 사기 +1(${all}) · 들어가지는 않는다`, effect: r => { r.flags.stayWaitDone = true; (r.griefChoices = r.griefChoices || []).push({ turn: r.turn, text: `${n}${josa(n, '가', '이')} 있는 곳 앞을 해 질 녘에 한 번 지나갔다` }); line(r, { text: `해 질 녘 그 문 앞을 지나갔다. 문틈으로 ${n}의 등이 보였다. ${rv.length === 1 ? '부르지 않았다.' : '아무도 부르지 않았다.'}`, d: [chg(r, 'watch.river', 1), ...at(r, 'river').map(m => chg(r, 'mor', 1, m))], why: '같은 길을 두 번 걸으면 눈에 띈다 — 그래도 가 봐야 했다' }); } },
      { label: `${n}에게 지폐 한 장을 남기고 온다`, sub: `돈 −1 · 사기 +1(${all})`, need: { money: 1 }, effect: r => { r.flags.stayWaitDone = true; (r.griefChoices = r.griefChoices || []).push({ turn: r.turn, text: `${n}에게 지폐 한 장을 남기고 왔다` }); line(r, { text: `접은 지폐 한 장을 ${n}의 신발 속에 넣고 나왔다.`, d: [chg(r, 'money', -1), ...at(r, 'river').map(m => chg(r, 'mor', 1, m))], why: `받은 돈의 일부를 돌려주었다 — "꼭 데리러 와라"` }); } },
      { label: '그쪽을 보지 않고 다음 달을 준비한다', sub: `사기 −1(${all})`, effect: r => { r.flags.stayWaitDone = true; (r.griefChoices = r.griefChoices || []).push({ turn: r.turn, text: `${n}${josa(n, '가', '이')} 있는 쪽을 보지 않고 다음 달을 준비했다` }); line(r, { text: rv.length === 1 ? '그 이름을 입에 올리지 않았다.' : '아무도 그 이름을 입에 올리지 않았다.', d: at(r, 'river').map(m => chg(r, 'mor', -1, m)), why: '셈하지 않고 넘어가는 밤은 없다' }); } },
    ]; },
  },

  // ---------------- 초반(고향) 사건 풀 ----------------
  firewood: {
    when: run => run.turn <= 1 && anyAt(run, 'home') && !run.flags.firewood, w: 4, art: 'cx_depart_thaw', title: '땔감', place: '솔골 · 뒷산', testimony: [1, 11],
    text: run => { const m = fwActor(run); return [`${J(m.name, '가', '이')} 뒷산에서 땔감을 지고 내려오다 산림 감독원과 마주쳤다.`, '"요즘 너희 집은 땔감을 왜 이렇게 많이 하냐."']; },
    choices: run => [
      { label: '땔감을 내주고 돌아선다', sub: '아무 일 없다 · 이번 겨울 솔골 집이 춥다(솔골에서 쉬는 사람 기력 회복 −1)', effect: r => { r.flags.firewood = 'gave'; line(r, { text: '지게를 통째로 내려놓았다. 감독원은 아무것도 적지 않았다.', why: '의심 대신 땔감을 잃었다' }); } },
      { label: '"겨울 준비요" 하고 둘러댄다', sub: '침착 판정 · 실패하면 솔골 감시 +1', effect: r => { const m = fwActor(r); r.flags.firewood = 'kept'; const ok = m.stats.calm >= 4 || r.rng() < 0.55; line(r, { who: m, text: ok ? `${J(m.name, '가', '이')} 웃으며 지게를 고쳐 멨다. 감독원은 손을 저었다.` : `${J(m.name, '가', '이')} 대답을 머뭇거렸다. 감독원이 우리 집 쪽을 오래 보았다.`, d: ok ? [] : [chg(r, 'watch.home', 1)], why: `침착 ${m.stats.calm}${ok ? '' : ' — 말이 흔들렸다'}` }); } },
    ],
  },
  neighbor_kid: {
    when: run => run.turn <= 2 && anyAt(run, 'home') && !run.flags.neighborKid, w: 4, art: 'village', title: '옆집 아이', place: '솔골 · 담장 너머', testimony: [4],
    text: () => ['옆집 막내가 담장 위로 고개를 내밀었다. 마루에 묶어 둔 보따리를 보고 있다.', '"어디 가요? 멀리 가요?"'],
    choices: run => [
      { label: '말린 옥수수 한 줌을 쥐여 주며 "장에 가" 한다', sub: '식량 −1 · 아이는 잊는다', need: { food: 1 }, effect: r => { r.flags.neighborKid = 'corn'; line(r, { text: '아이는 옥수수를 입에 넣고 담장 아래로 사라졌다.', d: [chg(r, 'food', -1)], why: '아이 입은 배부르면 닫힌다' }); } },
      { label: '못 들은 척 문을 닫는다', sub: '아이가 집에 가서 말할 수 있다(솔골 감시 +1)', effect: r => { r.flags.neighborKid = 'shut'; line(r, { text: '저녁에 옆집에서 "보따리"라는 말이 들렸다.', d: [chg(r, 'watch.home', 1)], why: '아이는 본 것을 말한다' }); } },
    ],
  },
  photo: {
    when: run => run.turn <= 1 && anyAt(run, 'home') && !run.flags.photo, w: 4, art: 'ev_lamp_money', title: '사진 한 장', place: '솔골 · 방 안', testimony: [16, 3],
    text: () => ['장롱 밑에서 사진첩을 꺼냈다. 가져갈 수 있는 건 한 장뿐이다.', '검문에서 사진이 나오면 어디서 왔는지 드러난다.'],
    choices: run => { const fam = alive(run).filter(m => !/이웃/.test(m.role)); const nb = alive(run).filter(m => /이웃/.test(m.role)); const what = run.preset === 'gicheol' ? '형제가 어릴 때 함께 찍은 사진' : '다 같이 찍은 사진'; return [
      { label: `${what} 한 장을 솜옷 안감에 꿰맨다`, sub: `사기 +1(${fam.length === alive(run).length ? '모두' : fam.map(m => m.name).join('·')}) · 끝에 돌아온다`, effect: r => { r.flags.photo = 'kept'; setup(r, 'photo', `${what} 한 장을 안감에 꿰맸다`); line(r, { text: nb.length ? `사진 속 두 얼굴은 지금보다 둥글었다. ${J(nb[0].name, '는', '은')} 옆에서 들여다보다가 말없이 고개를 돌렸다 — 그 사진에 ${nb[0].name}의 집은 없다.` : '사진 속 얼굴들은 지금보다 둥글었다.', d: fam.map(m => chg(r, 'mor', 1, m)), why: '표식: 안감 속 사진' }); } },
      { label: '아궁이에 태운다', sub: `아무 흔적도 남기지 않는다 · 사기 −1(${fam.slice(0, 2).map(m => m.name).join('·')})`, effect: r => { r.flags.photo = 'burned'; line(r, { text: '사진이 오그라들며 탔다. 아무도 말하지 않았다.', d: fam.slice(0, 2).map(m => chg(r, 'mor', -1, m)), why: '흔적을 지웠다' }); } },
    ]; },
  },
  sell_pot: {
    when: run => run.turn <= 1 && anyAt(run, 'home') && !run.flags.sellPot, w: 3, art: 'cx_depart_thaw', title: '가마솥', place: '솔골 · 장마당', testimony: [11],
    text: () => ['가마솥을 팔면 지폐 석 장. 대신 이웃들은 솥을 파는 집이 무슨 뜻인지 안다.'],
    choices: () => [
      { label: '판다', sub: '돈 +3 · 솔골 감시 +1', effect: r => { r.flags.sellPot = true; line(r, { text: '장마당 끝에서 솥을 넘겼다. 사는 사람이 우리를 한 번 더 보았다.', d: [chg(r, 'money', 3), chg(r, 'watch.home', 1)], why: '솥을 파는 집은 떠나는 집이다' }); } },
      { label: '두고 간다', effect: r => { r.flags.sellPot = 'kept'; line(r, { text: '솥은 부뚜막에 그대로 두었다. 언젠가 누가 밥을 짓겠지.', why: '' }); } },
    ],
  },

  // ---------------- 물안: 기다리는 달에도 할 일 ----------------
  net_mend: {
    when: run => anyAt(run, 'river') && !run.flags.netMend && run.turn >= 1 && !lastMonth(run) && run.people.ferry.lastMet !== run.turn && !(run.iceInfo[run.turn + 1] && (run.turn + 2 > LAST_TURN || run.iceInfo[run.turn + 2])), w: 3, art: 'river_night', title: '찢어진 그물', place: '물안 · 강가', testimony: [3],
    text: () => ['늙은 어부가 찢어진 그물을 무릎에 놓고 손짓한다.', '"손 하나 빌려주면 강 이야기 하나 해 주지."'],
    choices: run => { const m = [...at(run, 'river')].sort((a, b) => b.stats.hand - a.stats.hand)[0]; return [
      { label: `${J(m.name, '가', '이')} 같이 그물을 깁는다`, sub: `${m.name} 기력 −1 · 어부와 만남(${run.flags.lodging === 'ferry' ? '이미 그의 그물 창고에 묵고 있다' : '그가 우리 거처를 안다'}) · 다음 달·그다음 달 얼음·물 상태를 안다`, effect: r => { r.flags.netMend = true; const mm = M(r, m.id); r.people.ferry.met++; r.people.ferry.lastMet = r.turn; chg(r, 'hp', -1, mm); line(r, { who: mm, text: '해 질 때까지 그물을 기웠다.', d: [{ key: 'hp', label: `${mm.name} 기력`, amt: -1 }], why: '어부는 이제 우리가 어디 묵는지 안다' }); ferryTalk(r); } },
      { label: '고개만 숙이고 지나간다', effect: r => { r.flags.netMend = 'no'; line(r, { text: '어부는 다시 그물로 눈을 돌렸다.', why: '' }); } },
    ]; },
  },
  dish_job: {
    when: run => anyAt(run, 'river') && at(run, 'river').some(m => !m.traits.includes('child')) && !run.flags.dishJob, w: 3, art: 'ev_egg_market', title: '국숫집 설거지', place: '물안 · 장터 국숫집', testimony: [11],
    text: () => ['국숫집 앞에 "하루 일손"이라는 말이 돈다. 품삯은 지폐 두 장.'],
    choices: run => { const m = at(run, 'river').filter(x => !x.traits.includes('child')).sort((a, b) => (a.traits.includes('elder') - b.traits.includes('elder')) || b.hp - a.hp)[0]; return [
      { label: `${J(m.name, '가', '이')} 하루 설거지를 한다`, sub: `돈 +2 · ${m.name} 기력 −1 · 감시 +1(얼굴이 알려진다)`, effect: r => { r.flags.dishJob = true; const mm = M(r, m.id); line(r, { who: mm, text: `${J(mm.name, '가', '이')} 손이 불도록 그릇을 씻었다.`, d: [chg(r, 'money', 2), chg(r, 'hp', -1, mm), chg(r, 'watch.river', 1)], why: '돈은 얼굴과 바꾼다' }); } },
      { label: '나서지 않는다', effect: r => { r.flags.dishJob = 'no'; line(r, { text: '다른 사람이 그 일을 가져갔다.', why: '' }); } },
    ]; },
  },
  drunk_guard: {
    when: run => anyAt(run, 'river') && !run.flags.drunkGuard && run.turn >= 2, w: 3, art: 'ev_egg_market', title: '취한 경비병', place: '물안 · 장터 국숫집', testimony: [9],
    text: () => ['장날 밤 국숫집 구석에서 술 취한 경비가 큰 소리로 떠든다.', '"초소 셋 중에 하나는 …" 옆 사람이 그의 입을 막으려 한다.'],
    choices: run => [
      { label: '끝까지 듣는다', sub: '규칙 실마리 하나(참) · 감시 +1(오래 앉아 있었다)', effect: r => { r.flags.drunkGuard = true; const k = r.rules.kinds.find(x => !r.hinted[x]) || r.rules.kinds[0]; r.hinted[k] = true; const tx = `"${ruleHint(r.rng, r.rules, k)}" — 취한 경비`; r.rumors.push({ turn: r.turn, text: tx, kind: 'hint', rule: k, true: true }); line(r, { text: `취한 경비가 흘린 말: ${tx}`, d: [chg(r, 'watch.river', 1)], why: '수첩 › 소문에 적었다 · 오래 앉아 있으면 눈에 띈다' }); } },
      { label: '국수만 먹고 일어선다', effect: r => { r.flags.drunkGuard = 'no'; line(r, { text: '등 뒤로 웃음소리가 오래 따라왔다.', why: '' }); } },
    ],
  },
  bus_talk: {
    when: run => anyAt(run, 'river') && run.turn >= 4 && !run.flags.busTalk && !lastMonth(run), w: 4, art: 'ev_market_boy', title: '건너편 말투', place: '물안 · 장터', testimony: [11, 16],
    text: () => ['장터에 강 건너 말투를 쓰는 소금 장수가 왔다. 건너편 버스 검문 이야기를 한다.', '"그쪽 사람들은 \'네\'를 짧게 해. 그리고 옷깃이 달라."'],
    choices: run => [
      { label: '밤마다 그 말투를 따라 연습한다', sub: '어른 기력 −1 · 건넌 뒤 버스 검문에서 말투 ▼ · 끝에 돌아온다', effect: r => { r.flags.busTalk = 'accent'; r.flags.accentLearned = true; learn(r, 'accent', at(r, 'river').filter(m => !isYoung(m)).map(m => m.id)); setup(r, 'accent', '물안 장터에서 건너편 말투를 미리 익혔다'); line(r, { text: `"네." "친척 집에 가요." ${lodgingName(r)}에서 작은 소리로 백 번.`, d: at(r, 'river').filter(m => !isYoung(m)).map(m => chg(r, 'hp', -1, m)), why: '버스 검문은 말투를 본다' }); } },
      { label: '건너편 옷 한 벌을 산다', sub: '돈 −2 · 건너편 옷 +1(버스 검문에서 겉모습을 가린다)', need: { money: 2 }, effect: r => { r.flags.busTalk = 'clothes'; r.items.clothes = (r.items.clothes || 0) + 1; setup(r, 'clothes_buy', '물안 장터에서 건너편 옷 한 벌을 샀다'); line(r, { text: '옷깃이 다른 누빔 외투. 짐 맨 밑에 넣었다.', d: [chg(r, 'money', -2), { key: 'item.clothes', label: '건너편 옷', amt: 1 }], why: '버스 검문은 옷을 본다' }); } },
      { label: '그냥 듣기만 한다', effect: r => { r.flags.busTalk = 'no'; line(r, { text: '소금 장수는 다음 장으로 떠났다.', why: '' }); } },
    ],
  },
  flood_roof: {
    when: run => anyAt(run, 'river') && ['flood', 'wade'].includes(month(run).ice) && (run.flags.lodging || 'reed') === 'reed' && !run.flags.floodRoof, w: 4, art: 'cx_empty_place', title: '물 찬 움막', place: '물안 · 갈대밭 움막', testimony: [17],
    text: run => [month(run).num === 6 ? '장맛비가 사흘째다. 움막 바닥에 물이 발목까지 찼다.' : '강물이 불어 갈대밭까지 밀려왔다. 움막 바닥이 젖었다.', '짐 보따리가 젖으면 식량부터 상한다.'],
    choices: run => [
      { label: '짐을 높이 매달고 밤새 물을 퍼낸다', sub: `기력 −1(${at(run, 'river').length > 1 ? '모두' : at(run, 'river')[0]?.name || ''}) · 짐은 지킨다`, effect: r => { r.flags.floodRoof = true; line(r, { text: at(r, 'river').length > 1 ? '아무도 눕지 못했다. 아침에 짐은 말라 있었다.' : `${J(at(r, 'river')[0].name, '는', '은')} 밤새 혼자 물을 퍼냈다. 아침에 짐은 말라 있었다.`, d: at(r, 'river').map(m => chg(r, 'hp', -1, m)), why: '몸으로 짐을 지켰다' }); } },
      { label: '그대로 둔다', sub: '식량 −2(젖어서 상했다)', effect: r => { r.flags.floodRoof = 'wet'; line(r, { text: '옥수수 가루 자루가 반쯤 물을 먹었다.', d: [chg(r, 'food', -2)], why: '젖은 식량은 오래 못 간다' }); } },
    ],
  },
  reed_freeze: {
    when: run => anyAt(run, 'river') && month(run).cold && (run.flags.lodging || 'reed') === 'reed' && !run.flags.reedFreeze, w: 4, art: 'cx_empty_place', title: '언 움막', place: '물안 · 갈대밭 움막', testimony: [4, 17],
    text: () => ['밤새 움막 안쪽에 성에가 앉았다. 숨이 하얗게 보인다.', '장터에선 장작 한 단에 지폐 한 장이다.'],
    choices: run => [
      { label: '장작 한 단을 산다', sub: '돈 −1 · 기력 +1(모두)', need: { money: 1 }, effect: r => { r.flags.reedFreeze = true; line(r, { text: '작은 불을 갈대 밖으로 새지 않게 피웠다.', d: [chg(r, 'money', -1), ...at(r, 'river').map(m => chg(r, 'hp', 1, m))], why: '불 하나로 한 주를 버텼다' }); } },
      { label: '서로 등을 붙이고 잔다', sub: '사기 +1(모두)', effect: r => { r.flags.reedFreeze = 'huddle'; line(r, { text: '누가 먼저 잠들었는지 아무도 몰랐다.', d: at(r, 'river').map(m => chg(r, 'mor', 1, m)), why: '체온을 나눴다' }); } },
    ],
  },
  kids_play: {
    light: true, when: run => childAt(run, 'river') && !run.flags.kidsPlay, w: 3, art: 'ev_market_boy', title: '장터 아이들', place: run => { const k = playKid(run); return ['rest', 'cross'].includes(orderOf(run, k.id)) ? `물안 · ${lodgingName(run)} 문틈` : '물안 · 장터 뒤'; }, testimony: [8],
    text: run => { const k = playKid(run); return [['rest', 'cross'].includes(orderOf(run, k.id)) ? `장터 아이들이 공기놀이하는 소리가 들린다. 숨어 지내던 ${J(k.name, '가', '이')} 문틈으로 한참 내다본다.` : `장터 아이들이 공기놀이를 한다. ${J(k.name, '가', '이')} 한참 서서 본다.`]; },
    choices: run => { const k = playKid(run); return [
      { label: '놀게 둔다', sub: `${k.name} 사기 +2 · 감시 +1(낯선 아이가 섞였다)`, effect: r => { r.flags.kidsPlay = true; const kk = M(r, k.id); line(r, { who: kk, text: `${J(kk.name, '가', '이')} 처음으로 소리 내어 웃었다.`, d: [chg(r, 'mor', 2, kk), chg(r, 'watch.river', 1)], why: '아이는 아이들 속에서 숨을 쉰다 — 대신 눈에 띈다' }); } },
      { label: '손을 잡고 데려온다', sub: `${k.name} 사기 −1`, effect: r => { r.flags.kidsPlay = 'no'; const kk = M(r, k.id); line(r, { who: kk, text: `${J(kk.name, '는', '은')} 끝까지 뒤를 돌아보았다.`, d: [chg(r, 'mor', -1, kk)], why: '눈에 띄지 않는 대신 놀지 못했다' }); } },
    ]; },
  },
};
for (const [id, e] of Object.entries(EVENTS)) e.id = id;

export const evArt = (ev, run) => typeof ev.art === 'function' ? ev.art(run) : ev.art;
// 그 달에 꼭 나와야 하는 사건(떠나던 밤·물안의 첫 밤·먼저 간 사람·멈춤)은 제때 모두 나온다(최대 셋). 없으면 하나를 뽑는다.
const MUST_ORDER = ['lodge_search', 'home_search', 'loss_wait', 'split_far', 'stay_wait', 'left_behind', 'stay_reunion', 'leave', 'lodging', 'alone_checkpoint', 'reunion', 'shift_news'];
export function pickEvent(run) {
  // 사람을 잃은 달과 그다음 달엔 가벼운 사건(노래·웃음·글자 놀이)을 내지 않는다
  // 수색(물안 거처·솔골 집)이 있던 달과 그다음 달도 같다 — 무거운 일 직후 가벼운 사건을 내지 않는다
  const recent = t => t != null && run.turn - t <= 1;
  const heavy = recent(run.flags.lossTurn) || recent(run.flags.lodgeSearch?.turn) || recent(run.flags.homeSearch?.turn);
  const can = e => { try { return e.when(run); } catch { return false; } };
  if (!alive(run).some(m => m.loc !== 'far')) return [];
  const must = MUST_ORDER.map(id => EVENTS[id]).filter(e => !run.seenEvents.includes(e.id) || e.id === 'loss_wait' || e.id === 'lodge_search' || e.id === 'home_search').filter(can).slice(0, 3);
  if (must.length) return must;
  // 마지막 달엔 여정이 끝난 뒤라 결과가 남지 않는 사건(장터·달걀…)을 내지 않는다 — 멈춤 장면만
  if (run.turn >= LAST_TURN) return [];
  // 물안 사람이 모두 흩어진 달엔 물안 사건을 내지 않는다(흩어진 마을에 있다)
  const placeOf = e => { try { return typeof e.place === 'function' ? e.place(run) : e.place || ''; } catch { return ''; } };
  const scat = !!run.cur?.scatterAll;
  const pool = Object.values(EVENTS).filter(e => !e.must).filter(e => !run.seenEvents.includes(e.id) || e.id === 'quiet').filter(e => !(heavy && e.light)).filter(can).filter(e => !scat || !/^물안/.test(placeOf(e)));
  if (!pool.length) return [];
  const tot = pool.reduce((s, e) => s + e.w, 0);
  let r = run.rng() * tot;
  for (const e of pool) { r -= e.w; if (r <= 0) return [e]; }
  return [pool[pool.length - 1]];
}
