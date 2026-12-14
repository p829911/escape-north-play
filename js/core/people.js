// 밀고자 생성과 인물 단서. 밀고자에게는 풀리지 않는 모순 2개 이상, 무고한 사람에게는 해명되는 의심 하나.
import { PEOPLE, SUSPECTS, shuffle, pick } from './data.js';
import { josa } from './josa.js';

const J = (w, a, b) => w + josa(w, a, b);

// 단서 문장: ctx = { n: 인원, witness: 우리 구성원 이름, other: 다른 용의자 이름, price }
const HARD = {
  knows: { text: c => `우리가 ${c.n}명이라는 걸 먼저 말했다. 아무에게도 말한 적 없다.` },
  knowsDay: { text: c => `우리가 언제 고향을 떠났는지 날짜까지 안다. 우리는 말한 적 없다.` },
  asks: { text: c => '어느 초소 쪽으로, 며칟날 갈 거냐고 두 번 물었다.' },
  shoes: { text: c => '새 솜신을 신었다. 어디서 났느냐고 물으니 말을 돌렸다.' },
  office: { text: c => `밤늦게 군 사무소 뒷문으로 들어가는 걸 ${c.witness}${josa(c.witness, '가', '이')} 봤다.` },
  cheap: { roles: ['broker'], text: c => `다른 데선 지폐 열 장인데 ${c.price - 3}장만 내라고 한다. 돈은 건너편에서 받겠단다.` },
  alibi: { text: c => `장날 밤 집에 있었다는데, ${c.other} 말로는 그 밤 그를 초소 앞 길에서 봤다고 한다.` },
};
const SOFT = {
  shoes: { text: '새 신발을 신었다. 이 동네에선 드문 일이다.', explain: '국경 너머 아들이 보내 준 신발이라며 밑창 안쪽 바느질을 보여 줬다. 이 동네 바느질이 아니다.' },
  money: { roles: ['broker', 'guide', 'bribe'], text: '처음 만난 자리에서 값 이야기부터 꺼냈다.', explain: '전에 떼인 적이 있다며 장부를 보여 줬다. 먼저 간 사람들 이름 옆에 작은 동그라미 — "도착".' },
  kids: { text: '아이들 나이를 꼬치꼬치 물었다.', explain: '작년에 딸을 먼저 보냈다고 했다. 우리 아이와 같은 나이였다.' },
  office: { text: '군 사무소에 자주 드나든다.', explain: '사무소에 생선과 달걀을 대는 일이라고 했다. 손에서 비린내가 났다.' },
  quiet: { text: '우리 이야기를 듣고 아무 말도 하지 않았다. 표정을 읽을 수 없다.', explain: '다음에 만났을 때 말없이 솜신 한 켤레를 내밀었다. "아이 발 크기를 봐 뒀어."' },
};
const WARM = [
  '헤어질 때 주머니에 언 감자 두 알을 넣어 줬다.',
  '"서두르지 마. 강은 기다려 준다." 그 말뿐이었다.',
  '우리 이름을 묻지 않았다. 묻지 않는 게 예의라는 듯이.',
];

export function makePeople(rng, preset) {
  const nInf = rng() < 0.3 ? 2 : 1;
  const informants = shuffle(rng, SUSPECTS).slice(0, nInf);
  const people = {};
  const memberNames = preset.members.filter(m => !m.traits.includes('child')).map(m => m.name);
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
      const ctx = { n: preset.members.length, witness: pick(rng, memberNames), other: PEOPLE[pick(rng, others)].name, price: P.price || 6 };
      p.queue = keys.map(k => ({ kind: 'hard', key: k, text: HARD[k].text(ctx) }));
    } else {
      const pool = Object.entries(SOFT).filter(([, s]) => !s.roles || s.roles.includes(P.service));
      const [k, s] = pick(rng, pool);
      p.queue = [{ kind: 'soft', key: k, text: s.text }, { kind: 'explain', key: k, text: s.explain }, { kind: 'warm', key: 'warm', text: pick(rng, WARM) }];
    }
    people[id] = p;
  }
  return { people, informants };
}

// 만남 한 번: 말주변 4 이상(또는 방언이 안 나온다)이면 단서 둘(한 달에 두 사람을 만나면 한 사람에 하나씩)
export function meet(run, pid, member, nOverride = null) {
  const p = run.people[pid];
  const n = nOverride ?? (member.stats.talk >= 4 || member.traits.includes('accent') ? 2 : 1);
  p.met++;
  const got = [];
  for (let i = 0; i < n && p.queue.length; i++) {
    const c = p.queue.shift();
    const clue = { ...c, turn: run.turn, by: member.name, source: 'meet' };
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
  const clue = { ...c, turn: run.turn, by: '소문', source: 'rumor' };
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
  return !p.informant && !p.gift && GIFTS[pid] && p.clues.some(c => c.kind === 'explain' || c.kind === 'warm');
}
