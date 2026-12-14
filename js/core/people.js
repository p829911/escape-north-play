// 밀고자 생성과 인물 단서. 밀고자에게는 풀리지 않는 모순 2개 이상, 무고한 사람에게는 해명되는 의심 하나.
import { PEOPLE, SUSPECTS, shuffle, pick, ageOf } from './data.js';
import { josa } from './josa.js';

const J = (w, a, b) => w + josa(w, a, b);

// 단서 문장: 키마다 변형 여럿(판마다 다른 문장), 인물별 말투. ctx = { n, witness(만난 사람 — 만날 때 채운다), other, price, pid }
const KW = ['', '하나', '둘', '셋', '넷', '다섯']; const KN = ['', '한 명', '두 명', '세 명', '네 명', '다섯 명'];
const V = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const HARD = {
  knows: [c => `우리가 ${KN[c.n]}이라는 걸 먼저 말했다. 아무에게도 말한 적 없다.`, c => `"애까지 ${KW[c.n]}이지?" 우리가 말한 적 없는 숫자였다.`, c => `우리 식구 수를 손가락으로 세어 보였다. ${KW[c.n]}. 누구에게도 말한 적 없다.`],
  knowsDay: [() => '우리가 언제 고향을 떠났는지 날짜까지 안다. 우리는 말한 적 없다.', () => '"솔골에서 온 지 얼마 안 됐지?" 떠난 날을 정확히 짚었다.', () => '고향 반장 이름을 먼저 꺼냈다. 우리는 고향을 말한 적 없다.'],
  asks: [() => '어느 초소 쪽으로, 며칟날 갈 거냐고 두 번 물었다.', () => '"그믐이 좋아, 장날 뒤가 좋아?" 날짜를 떠보듯 되물었다.', () => '헤어질 때 또 물었다. "그래서, 언제?"'],
  shoes: [() => '새 솜신을 신었다. 어디서 났느냐고 물으니 말을 돌렸다.', () => '손목에 새 시계가 있었다. 이 동네에선 살 수 없는 것이다. 묻자 소매를 내렸다.', () => '쌀 한 자루를 지고 가는 걸 봤다. 다들 배급이 끊겼는데.'],
  office: [c => `밤늦게 군 사무소 뒷문으로 들어가는 걸 ${c.witness}${josa(c.witness, '가', '이')} 봤다.`, c => `${J(c.witness, '가', '이')} 군 사무소 담 밑에서 그 사람이 제복과 담배를 나눠 피우는 걸 봤다.`, c => `군 사무소 쪽에서 나오다 ${c.witness}${josa(c.witness, '와', '과')} 눈이 마주치자 길을 돌아갔다.`],
  cheap: { roles: ['broker'], v: [c => `다른 데선 지폐 열 장인데 ${c.price - 3}장만 내라고 한다. 돈은 건너편에서 받겠단다.`, c => `"돈은 나중에 줘." 길값을 먼저 받지 않는 브로커는 처음이다.`] },
  alibi: [c => `장날 밤 집에 있었다는데, ${c.other} 말로는 그 밤 그 사람을 초소 앞 길에서 봤다고 한다.`, c => `"그 밤엔 아팠어." ${J(c.other, '는', '은')} 그 밤 그 사람이 둑길을 걷는 걸 봤다고 했다.`, c => `지난 그믐에 어디 있었느냐고 묻자 두 번 다른 대답을 했다.`],
};
const SOFT = {
  shoes: { text: ['새 신발을 신었다. 이 동네에선 드문 일이다.', '외투 안감이 새것이었다. 이 동네 천이 아니다.'], explain: ['국경 너머 아들이 보내 준 신발이라며 밑창 안쪽 바느질을 보여 줬다. 이 동네 바느질이 아니다.', '강 건너 사는 동생이 보낸 거라며 안감에 수놓은 이름을 보여 줬다.'] },
  money: { roles: ['broker', 'guide', 'bribe'], text: ['처음 만난 자리에서 값 이야기부터 꺼냈다.', '우리 신발부터 훑어봤다. 돈이 있는지 보는 눈이었다.'], explain: ['전에 떼인 적이 있다며 장부를 보여 줬다. 먼저 간 사람들 이름 옆에 작은 동그라미 — "도착".', '돈을 먼저 받는 이유를 말했다. "작년에 길값 안 주고 도망간 사람이 있었어." 장부의 빈칸을 보여 줬다.'] },
  kids: { text: ['아이들 나이를 꼬치꼬치 물었다.', '우리 아이 신발 크기를 오래 봤다.'], explain: ['작년에 딸을 먼저 보냈다고 했다. 우리 아이와 같은 나이였다.', '"우리 애도 저만할 때 건넜어." 품에서 낡은 사진을 꺼냈다.'] },
  office: { text: ['군 사무소에 자주 드나든다.', '경비들과 이름을 부르며 인사하는 사이다.'], explain: ['사무소에 생선과 달걀을 대는 일이라고 했다. 손에서 비린내가 났다.', '"그 사람들한테도 밥은 해 줘야지." 사무소 식당에 반찬을 댄다고 했다.'] },
  quiet: { text: ['우리 이야기를 듣고 아무 말도 하지 않았다. 표정을 읽을 수 없다.', '우리가 말할 때마다 다른 데를 봤다.'], explain: ['다음에 만났을 때 말없이 솜신 한 켤레를 내밀었다. "아이 발 크기를 봐 뒀어."', '다음에 만났을 때 낮게 말했다. "강 얘긴 밖에서 하지 마. 벽이 얇아."'] },
};
const WARM = [
  '헤어질 때 주머니에 언 감자 두 알을 넣어 줬다.',
  '"서두르지 마. 강은 기다려 준다." 그 말뿐이었다.',
  '우리 이름을 묻지 않았다. 묻지 않는 게 예의라는 듯이.',
  '아이 목도리를 고쳐 매 주고 아무 말 없이 돌아섰다.',
  '나가는 길에 문 앞 눈을 쓸어 우리 발자국을 지웠다.',
  '식은 보리밥 한 덩이를 보자기째 두고 갔다.',
  '"얼굴 익히지 마라, 서로 좋을 게 없다." 그러고는 웃었다.',
];

// 가중 무작위(뒤에서 빼며): 직전 판 밀고자는 가중치를 낮춘다(체감 다양성) — 판을 이어 보면 같은 사람이 연달아 나오는 일이 드물다
export function weightedPick(rng, arr, n, w) { const pool = [...arr], out = []; while (out.length < n && pool.length) { const tot = pool.reduce((s, x) => s + w(x), 0); let r = rng() * tot, i = 0; for (; i < pool.length - 1; i++) { r -= w(pool[i]); if (r <= 0) break; } out.push(pool.splice(i, 1)[0]); } return out; }
export const RECENT_W = 0.25;
export function makePeople(rng, preset, avoid = []) {
  const nInf = rng() < 0.3 ? 2 : 1;
  const informants = avoid && avoid.length ? weightedPick(rng, SUSPECTS, nInf, x => avoid.includes(x) ? RECENT_W : 1) : shuffle(rng, SUSPECTS).slice(0, nInf);
  const people = {};
  // 무고한 사람의 의심 단서는 서로 다른 키(같은 문장 금지)
  const softKeys = shuffle(rng, Object.keys(SOFT));
  const warm = shuffle(rng, WARM);
  let si = 0, wi = 0;
  const usedSoft = new Set(), usedHard = new Set();
  for (const id of Object.keys(PEOPLE)) {
    const P = PEOPLE[id];
    const inf = informants.includes(id);
    const p = { id, met: 0, mark: 'unknown', told: false, used: false, clues: [], informant: inf, queue: [] };
    if (id === 'chief') {
      p.queue = [{ kind: 'soft', key: 'chief', text: '장부에 우리 집 쪽수를 펴 놓고 오래 봤다.' },
        { kind: 'explain', key: 'chief', text: '"배급표는 다음 달에도 내 이름으로 받아 가." 그녀는 장부를 덮었다. 쪽수가 하나 비어 있었다.' }];
    } else if (inf) {
      const pool = Object.entries(HARD).filter(([, h]) => !h.roles || h.roles.includes(P.service));
      const keys = shuffle(rng, pool.map(([k]) => k)).slice(0, 3);
      const others = SUSPECTS.filter(s => s !== id && !informants.includes(s));
      const ctx = { n: preset.members.length, other: PEOPLE[pick(rng, others)].name, price: P.price || 6 };
      // 문장은 만날 때 채운다(목격자 = 그 달 만난 사람)
      p.queue = keys.map(k => { const arr = Array.isArray(HARD[k]) ? HARD[k] : HARD[k].v; let i = Math.floor(rng() * arr.length); for (let t = 0; t < arr.length && usedHard.has(k + i); t++) i = (i + 1) % arr.length; usedHard.add(k + i); return { kind: 'hard', key: k, tpl: arr[i], ti: i, ctx }; });
    } else {
      const pool = softKeys.filter(k => !SOFT[k].roles || SOFT[k].roles.includes(P.service));
      const k = pool.find(x => !usedSoft.has(x)) || pool[si++ % pool.length];
      let vi = Math.floor(rng() * 2);
      if (usedSoft.has(k + vi)) vi = 1 - vi;
      usedSoft.add(k); usedSoft.add(k + vi);
      // 단서 문장은 무리 구성을 따른다('아이들'은 아이가 둘 이상일 때만)
      const young = preset.members.filter(m => +((/(\d+)/.exec(m.role) || [])[1] || 30) <= 15).length;
      const adapt = t => k === 'kids' && young < 2 ? t.replace('아이들 나이를', '우리 중 막내 나이를').replace('우리 아이 신발', '우리 막내 신발').replace('우리 아이와', '우리 막내와') : t;
      const warmT = warm[wi++ % warm.length];
      p.queue = [{ kind: 'soft', key: k, text: adapt(SOFT[k].text[vi]) }, { kind: 'explain', key: k, text: adapt(SOFT[k].explain[vi]) }, { kind: 'warm', key: 'warm', text: young ? warmT : warmT.replace('아이 목도리를', '막내 목도리를') }];
    }
    people[id] = p;
  }
  return { people, informants };
}
// 그 자리에 아이가 없으면 아이 이야기를 하지 않는다(아이들이 먼저 건넌 뒤 할머니 혼자 만난 어부 등)
function noKid(run, member, t) {
  if (!/아이/.test(t)) return t;
  const kidHere = run.members.some(m => m.status === 'ok' && m.loc === member.loc && ageOf(m) < 13);
  return kidHere ? t : t.replace('"아이 발 크기를 봐 뒀어."', '"발 크기를 봐 뒀어. 그 신으론 얼음길 못 가."').replace('아이 목도리를', '목도리를');
}
const fill = (c, witness) => c.tpl ? c.tpl({ ...c.ctx, witness }) : c.text;

// 만남 한 번: 말주변 4 이상(또는 방언이 안 나온다)이면 단서 둘(한 달에 두 사람을 만나면 한 사람에 하나씩)
export function meet(run, pid, member, nOverride = null) {
  const p = run.people[pid];
  const n = nOverride ?? (member.stats.talk >= 4 || member.traits.includes('accent') ? 2 : 1);
  p.met++;
  p.lastMet = run.turn;
  const got = [];
  for (let i = 0; i < n && p.queue.length; i++) {
    const c = p.queue.shift();
    const clue = { kind: c.kind, key: c.key, text: noKid(run, member, fill(c, member.name)), turn: run.turn, by: member.name, source: 'meet' };
    p.clues.push(clue);
    got.push(clue);
  }
  if (!got.length) {
    const c = { kind: 'none', text: p.informant ? '이번엔 별말이 없었다. 우리가 떠나는 날짜만 다시 물었다.' : '새로 알게 된 것은 없었다.', turn: run.turn, by: member.name, source: 'meet' };
    if (p.informant && !p.clues.some(x => x.key === 'asks2')) { c.kind = 'hard'; c.key = 'asks2'; }
    p.clues.push(c); got.push(c);
  }
  return got;
}

// 소문으로 단서 하나(누가 한 말인지 붙는다)
export function rumorClue(run, rng) {
  const cands = Object.values(run.people).filter(p => p.id !== 'chief' && p.queue.length && p.queue[0].kind !== 'explain' && p.queue[0].kind !== 'warm');
  if (!cands.length) return null;
  const p = pick(rng, cands);
  const c = p.queue.shift();
  const clue = { kind: c.kind, key: c.key, text: fill(c, '장터 사람'), turn: run.turn, by: '소문', source: 'rumor' };
  p.clues.push(clue);
  return { pid: p.id, clue };
}

// 지금 수첩만 보고 판단할 수 있는가: 풀리지 않은 모순 2개 = 밀고자, 해명된 의심 = 무고
export function verdictFromClues(p) {
  const hard = p.clues.filter(c => c.kind === 'hard').length;
  const explained = p.clues.some(c => c.kind === 'explain' || c.kind === 'warm');
  if (hard >= 2) return 'informant';
  if (explained) return 'clear';
  return 'unknown';
}

export function personName(pid) { return PEOPLE[pid].name; }
export const clueText = (c, who = '누군가') => fill(c, who);
export { J };

// 믿을 만한 사람(밀고자가 아님 — 의심이 풀린 뒤)을 다시 만나면 한 번 받는 도움. 안 만나면 얻을 수 없다.
export const GIFTS = {
  daebok: { name: '언 감자 한 자루', text: '대복 아저씨가 광에서 언 감자 한 자루를 내왔다. "가는 길에 먹어."' },
  han: { name: '건너편 숨을 곳', text: '한 사장이 담배를 비벼 끄며 종이쪽을 내밀었다. "건너가면 벽돌 공장 뒤 셋째 집. 내 이름 대."' },
  sunduk: { name: '건너편 옷 한 벌', text: '순덕 아주머니가 보따리를 풀었다. 건너편 사람들이 입는 누빔 외투 한 벌. "말투는 못 바꿔도 옷은 바꿀 수 있지."' },
  ferry: { name: '얼음과 물때', text: '늙은 어부가 강을 보며 말했다. "얼음은 새벽 두 시가 제일 단단해. 물은 바람 잘 때 건너." — 어느 곳에서 건너든 덜 위험하다.' },
  guard: { name: '교대 시간', text: null },
  oki: { name: '언니 집', text: '옥이가 달걀 바구니 밑에서 쪽지를 꺼냈다. "언니 집이에요. 마을 끝, 불 켜진 문."' },
};
export function giftReady(run, pid) {
  const p = run.people[pid];
  // 밀고자도 겉으로는 돕는다(감자·옷·주소) — 도움은 무고의 증거가 아니다. 단서가 어긋나는지로 가린다.
  if (p.gift != null || !GIFTS[pid] || p.offended != null) return false;
  if (p.informant) return ['daebok', 'sunduk', 'oki'].includes(pid) && p.met >= 2;
  return p.clues.some(c => c.kind === 'explain' || c.kind === 'warm');
}

// 이어하기: JSON으로 저장하면 단서 틀(함수)이 빠진다 — 키·번호로 되살린다
export function reviveQueues(run) {
  for (const p of Object.values(run.people)) for (const c of p.queue || []) if (c.kind === 'hard' && c.ti != null && HARD[c.key]) { const arr = Array.isArray(HARD[c.key]) ? HARD[c.key] : HARD[c.key].v; c.tpl = arr[c.ti]; }
}
