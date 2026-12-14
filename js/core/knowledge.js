// 누가 무엇을 아는가 — 화면(본 화면·숙소·접촉·계획)·판정(매복)·정답 공개가 모두 이 함수를 쓴다.
// 두 단계: 거처를 안다(우리가 물안에 있다는 것) ≠ 건널 날을 안다.
//  · 거처를 아는 밀고자 → 매달 감시가 오른다(수색). 매복은 없다.
//  · 날을 아는 밀고자 → 그 밤·그 곳에서 경비가 기다린다.
//  날을 아는 길은 둘뿐이다: ① 그 사람에게 길을 부탁해 그 길로 건넌다(브로커·어부·경비병) ② 그 사람 집에 묵으며 준비를 보게 한다(숙소 주인).
//  거짓 날짜는 흘린 사람이 진짜 날을 알 길이 없으면 반드시 먹힌다(숙소 주인이면 준비를 보니 안 먹힌다).
import { PEOPLE } from './data.js';
import { josa } from './josa.js';

export const LODGING = {
  reed: { id: 'reed', name: '갈대밭 움막', host: null, sub: '돈 0 · 아무도 모른다 · 추운 달엔 기력 −1 · 물안 감시 4 이상이면 둑길 수색에 들킬 수 있다' },
  inn: { id: 'inn', name: '장터 여관방', host: null, sub: '달마다 돈(두 사람에 1) · 따뜻하다 · 들어가는 달 여관 장부에 이름이 남는다(감시 +1) · 석 달 넘게 머물면 감시 +1/달' },
  oki: { id: 'oki', name: '옥이네 헛간', host: 'oki', sub: '달마다 돈 1 · 따뜻하다 · 장터에서 얼굴이 사라진다(감시 −1) · 옥이가 우리를 알고, 헛간에서 우리 준비를 본다 · 석 달 넘게 머물면 감시 +1·값 +1/달' },
  ferry: { id: 'ferry', name: '어부의 그물 창고', host: 'ferry', sub: '돈 0 · 덜 춥다 · 어부가 얼음 상태를 매달 알려 준다 · 어부가 우리를 알고, 준비를 본다 · 석 달 넘게 머물면 감시 +1/달' },
};
export const lodgingName = run => LODGING[run.flags.lodging]?.name || '갈대밭 움막';
export function lodgingAvail(run) {
  const long = run.turn - (run.flags.lodgingTurn ?? run.turn) >= 3;
  return Object.values(LODGING).map(L => {
    let ok = true, why = '';
    if (long && L.id === run.flags.lodging && L.id === 'oki') L = { ...L, sub: L.sub.replace('달마다 돈 1', '달마다 돈 2(석 달 넘게 머물러 값 +1)') };
    if (L.id === 'ferry' && !(run.people.ferry.met > 0)) { ok = false; why = '어부를 한 번 이상 만나야 한다'; }
    if (L.id === 'inn' && run.money < 1 && run.flags.lodging !== 'inn') { ok = false; why = '돈이 없다'; }
    if (L.id === 'oki' && run.money < 1 && run.flags.lodging !== 'oki') { ok = false; why = '돈이 없다'; }
    return { ...L, ok, why };
  });
}
export const hostOf = run => LODGING[run.flags.lodging]?.host || null;

// 거처를 아는 이유 목록(빈 배열이면 모른다)
export function hereWhy(run, pid) {
  const p = run.people[pid], out = [];
  if (hostOf(run) === pid) out.push(`${LODGING[run.flags.lodging].name} 주인`);
  else if (p.wasHost && run.turn - (p.wasHostTurn ?? run.turn) <= 0) out.push('전에 묵었던 집 주인(옮긴 그 달만)');
  if (p.met > 0 && p.lastMet != null && run.turn - p.lastMet <= 1) out.push(`최근 만남 — 얼굴을 안다(만난 뒤 두 달)`);
  if (p.used) out.push('부탁했다');
  if (p.heardSong) out.push('노래로 고향을 알았다');
  if (p.note) out.push('쪽지를 맡겼다');
  return out;
}
// 이 계획의 날을 아는 이유(없으면 null). plan.method로 그 사람 길을 쓰면 그는 날·곳을 정해 준다.
export function dateWhy(run, pid, plan) {
  const svc = plan ? { broker: run.flags.broker, guide: 'ferry', bribe: 'guard' }[plan.method] : null;
  if (svc && svc === pid) return `${PEOPLE[pid].name}의 길로 건넌다 — 날과 곳을 그가 안다`;
  if (hostOf(run) === pid) return `${J(PEOPLE[pid].name)} ${LODGING[run.flags.lodging].name}에서 우리 준비(말린 옥수수·묶은 짐)를 본다 → 날을 짐작할 수 있다`;
  const PA = patrolAskers(run);
  if (plan && PA.has(pid)) return `${J(PEOPLE[pid].name)} ${PA.get(pid) === run.turn ? '이달' : '지난달'} 순찰 시간을 물어 온 사람 — 우리가 곧 건넌다는 걸 짐작한다(물은 달부터 그다음 달까지)`;
  if (plan && run.flags.pathFrom === pid && plan.post === run.flags.pathPost && plan.method !== 'broker') return `${J(PEOPLE[pid].name)} 숨은 길을 알려 준 사람 — 그 길로 가면 그 밤을 짐작한다`;
  return null;
}
const J = w => w + josa(w, '는', '은');
// 순찰 시간을 물은 사람 → 물은 그 달부터 그다음 달까지 '날을 안다'(답을 했든 '모른다'든 — 묻는 것 자체가 곧 건넌다는 뜻).
// 이달 명령으로 물을 사람도 포함한다(계획 화면은 명령이 풀리기 전에 본다) — 계산·수첩 문장·접촉 시트가 모두 이 함수.
export function patrolAskers(run) {
  const out = new Map();
  for (const a of run.patrolAsks || []) if (a.turn <= run.turn && run.turn - a.turn <= 1) out.set(a.pid, Math.max(out.get(a.pid) ?? -1, a.turn));
  if (run.patrol && run.turn >= run.patrol.turn - 1) for (const m of run.members || []) {
    if (m.status !== 'ok' || m.cmd !== 'contact' || !m.arg?.patrol || m.arg.req || m.arg.decoy || m.arg.path) continue;
    const pid = m.arg.pid; if (pid && run.people[pid] && run.people[pid].offended == null) out.set(pid, run.turn);
  }
  return out;
}
export const decoyFresh = (run, p) => p.decoy != null && run.turn - p.decoy <= 1;

// 화면용: 지금(또는 이 계획대로라면) 누가 무엇을 아는가
export function knowers(run, plan = null) {
  const here = [], date = [];
  for (const pid of Object.keys(PEOPLE)) {
    if (PEOPLE[pid].region !== 'river') continue;
    const h = hereWhy(run, pid);
    if (h.length) here.push({ pid, name: PEOPLE[pid].name, why: h.join(' · ') });
    const d = dateWhy(run, pid, plan);
    if (d) date.push({ pid, name: PEOPLE[pid].name, why: d, decoyed: decoyFresh(run, run.people[pid]) });
  }
  return { here, date };
}

// 누설 기록으로 좁히기(수첩 도움말의 규칙 그대로 — 봇·검사용): 조용한 달 목록 = 밀고자 아님, 장터에 아무도 안 나간 달에 흘렸는데 남은 후보가 하나면 그 사람
export function leakDeduce(run) {
  const log = run.leakLog || [];
  const cleared = new Set(log.filter(x => !x.leak).flatMap(x => x.knew));
  const informant = new Set(), sus = new Map();
  for (const x of log) if (x.leak) {
    const c = x.knew.filter(p => !cleared.has(p));
    for (const p of c) sus.set(p, (sus.get(p) || 0) + 1);
    if (!x.market && c.length === 1) informant.add(c[0]);
  }
  return { cleared, informant, sus };
}
// 판정용: 이 계획으로 건널 때 새는가. 밀고자이면서 날을 아는 사람 → 매복(그 사람이 길 안내자면 반드시, 숙소 주인이면 거의 반드시).
// 거짓 날짜를 들은 밀고자가 날을 알 길이 없으면 → 반드시 엉뚱한 곳을 지킨다.
export function leakCheck(run, plan, rng) {
  let leak = null, decoyed = null, path = null, decoyFailed = null;
  for (const pid of run.informants) {
    if (PEOPLE[pid].region !== 'river') continue;
    const p = run.people[pid];
    if (p.discredited != null) continue; // 헛걸음으로 신용을 잃은 밀고자: 알려도 아무도 오지 않는다
    const d = dateWhy(run, pid, plan);
    if (d) {
      if (decoyFresh(run, p)) decoyFailed = pid;
      const ch = 1; // 규칙: 밀고자는 날을 알면 반드시 알린다(그래서 날을 알았는데 둑이 조용했다면 그 사람은 밀고자가 아니다)
      if (!leak && rng() < ch) { leak = pid; path = leakPath(run, pid, plan); }
    } else if (decoyFresh(run, p)) {
      // 역이용: 거짓 날짜를 믿은 밀고자는 매복을 그 초소로 보낸다 — 그 초소로 건너면 매복, 다른 곳이면 그 밤 경비가 준다
      if (plan && p.decoyPost === plan.post) { if (!leak) { leak = pid; path = `${J(PEOPLE[pid].name)} 우리가 흘린 그 초소(${['1초소', '2초소', '3초소'][p.decoyPost]})에 경비를 모았다 — 거짓 날짜로 고른 곳으로 우리가 갔다.`; } }
      else decoyed = pid;
    }
  }
  return { leak, decoyed, path, decoyFailed };
}
export function leakPath(run, pid, plan) {
  const svc = plan ? { broker: run.flags.broker, guide: 'ferry', bribe: 'guard' }[plan.method] : null;
  const n = PEOPLE[pid].name;
  if (svc === pid) return `${J(n)} 우리가 부탁한 길의 날과 곳을 군 사무소에 알렸다.`;
  if (patrolAskers(run).has(pid) && !(plan && run.flags.pathFrom === pid && plan.post === run.flags.pathPost) && hostOf(run) !== pid && svc !== pid) return `${J(n)} 순찰 시간을 물어 온 우리가 곧 건널 걸 알고, 그 무렵 둑에 경비를 세웠다.`;
  if (plan && run.flags.pathFrom === pid && plan.post === run.flags.pathPost && hostOf(run) !== pid && svc !== pid) return `${J(n)} 자기가 알려 준 숨은 길에 경비를 세웠다.`;
  if (pid === 'oki') return `옥이는 헛간에서 말린 옥수수와 묶어 둔 짐을 보고 날을 짐작했다.`;
  if (pid === 'ferry') return `어부는 그물 창고에서 우리가 밤마다 신발을 말리는 걸 보고 날을 짐작했다.`;
  return `${J(n)} 우리 준비를 보고 날을 짐작했다.`;
}
