// 지식·누설 원장 — 누가 언제 무엇을 알았고(거처·떠남·건널 날), 실제로 흘렸나(경로 포함).
// 월말 보고의 누설 줄·수첩 카드의 누설 기록·누설로 밀고자 아님 확정·돌아보기 '피한 것/피하지 못한 것'·버스 '인상착의' 줄이
// 모두 run.leakLog(이 원장) 하나에서만 만들어진다. 기록은 game.js(drift: 거처·떠남)와 crossing.js(강둑: 날)가 남긴다.
//  entry = { turn, kind: 'here'|'gone'|'date', knew:[pid] (이름이 보이는 후보), knowWhy:{pid:이유}, leak, who:[실제로 흘린 밀고자],
//            paths:{pid:'meet'|'lodging'|'request'|'song'|'note'|'rumor'|'depart'|'date'}, market(이름 모를 후보가 있었나), stayLong, eye, scatter, day, post }
import { PEOPLE, MONTHS, LAST_TURN, POSTS } from './data.js';
import { josa } from './josa.js';

const mo = t => MONTHS[Math.min(t, LAST_TURN)].num + '월';
const Jn = (w, a = '는', b = '은') => w + josa(w, a, b);
export const KIND_WORD = { here: '거처', gone: '우리가 떠난 것', date: '건널 날' };
export const PATH_WORD = { meet: '만남', lodging: '숙소 주인', request: '부탁', song: '노래', note: '쪽지', rumor: '장터 소문', depart: '떠나던 밤', date: '건널 날' };
export const ledger = run => run.leakLog || (run.leakLog = []);
export function pathOfWhy(why = '') {
  if (/주인/.test(why)) return 'lodging';
  if (/부탁/.test(why)) return 'request';
  if (/노래/.test(why)) return 'song';
  if (/쪽지/.test(why)) return 'note';
  return 'meet';
}
export function record(run, e) { const x = { knew: [], knowWhy: {}, leak: false, who: [], paths: {}, market: false, ...e }; ledger(run).push(x); return x; }

// 조용한 달(흘림 없음)에 알던 사람 = 밀고자가 아니다(밀고자는 아는 달엔 반드시 흘린다 — 수첩 규칙)
export const clearedByLog = (run, pid) => ledger(run).filter(x => !x.leak && !x.scatter && (x.knew || []).includes(pid)).map(x => x.turn);
export const clearedEntries = (run, pid) => ledger(run).filter(x => !x.leak && !x.scatter && (x.knew || []).includes(pid));
export const leakedEver = (run, pid) => ledger(run).some(x => (x.who || []).includes(pid));
export const knewEverLog = (run, pid) => ledger(run).some(x => (x.knew || []).includes(pid) || (x.who || []).includes(pid));

// 월말 보고 누설 줄(짧게) — 후보 한 줄 + 규칙은 접기
export const LEAK_RULE = '밀고자는 우리 거처를 아는 달엔 반드시 흘린다 · 장터에 나간 달(일·접촉·소문·밀수)이나 여관에 묵은 달엔 이름 모를 \'장터 눈\'도 가끔 흘린다 · 같은 거처에 석 달 이상 머물면 만난 적 없는 밀고자도 장터 소문으로 거처를 알아내 흘린다(숙소를 옮기거나 흩어지면 처음부터) · 조용한 달에 거처를 알던 사람은 밀고자가 아니다 · 밀고자가 흘린 말엔 우리 인상착의도 섞인다 — 건너편 버스 검문 ▲(그가 신용을 잃으면 버려진다)';
export function candText(e, names) {
  const c = [...(e.knew || []).map(p => names[p] || PEOPLE[p].name)];
  if (e.eyePossible) c.push('장터 눈');
  if (e.stayLong) c.push('장터 소문(같은 거처 석 달 이상)');
  return c.join(' · ');
}

// 수첩 카드의 '누설 기록' 줄(이 사람이 원장에 나온 달)
export function cardLines(run, pid) {
  const out = [];
  for (const x of ledger(run)) {
    if (!(x.knew || []).includes(pid) || x.scatter) continue;
    const w = KIND_WORD[x.kind || 'here'];
    const via = x.knowWhy?.[pid] ? `(${x.knowWhy[pid]})` : '';
    if (x.kind === 'date') {
      const when = `${mo(x.turn)} ${x.day}일 ${POSTS[x.post]?.name || ''}`;
      out.push(x.leak ? { bad: true, text: `${when} 매복 — 그 밤 건널 날을 아는 사람: ${x.knew.map(p => PEOPLE[p].name).join('·')}${x.knew.length > 1 ? ' 중 누군가' : ''}${via}` }
        : { ok: true, text: `${when} 건널 날을 알았는데 둑이 조용했다${via} — 밀고자가 아니다` });
    } else if (x.leak) out.push({ bad: true, text: `${mo(x.turn)} ${w}${josa(w, '를', '을')} 알던 달에 흘림이 있었다${via} — 후보: ${candText(x, {})}` });
    else out.push({ ok: true, text: `${mo(x.turn)} ${w}${josa(w, '를', '을')} 알았는데 조용했다${via} — 밀고자가 아니다` });
  }
  return out;
}

// 돌아보기(정답 공개 뒤): 밀고자마다 원장에 남은 실제 누설
export function informantStory(run, pid) {
  const L = ledger(run).filter(x => (x.who || []).includes(pid));
  const by = k => L.filter(x => (x.paths?.[pid] || (x.kind === 'date' ? 'date' : 'meet')) === k);
  const parts = [];
  const rumor = by('rumor'); if (rumor.length) parts.push(`같은 거처에 석 달 이상 머문 사이 장터 소문으로 거처를 알아내 ${rumor.map(x => mo(x.turn)).join('·')}에 흘렸다`);
  const dep = by('depart'); if (dep.length) parts.push(`떠나던 밤 닭을 맡은 ${mo(dep[0].turn)}, 우리가 떠난 걸 알렸다`);
  const kn = L.filter(x => x.kind !== 'date' && !['rumor', 'depart'].includes(x.paths?.[pid])); if (kn.length) parts.push(`우리 거처를 알던 ${kn.map(x => mo(x.turn)).join('·')}에 흘렸다(${[...new Set(kn.map(x => PATH_WORD[x.paths?.[pid]] || '만남'))].join('·')})`);
  const dt = by('date'); if (dt.length) parts.push(`${dt.map(x => `${mo(x.turn)} ${x.day}일`).join('·')} 건널 날을 알고 둑에 경비를 세웠다`);
  return { parts, months: L.map(x => x.turn) };
}
