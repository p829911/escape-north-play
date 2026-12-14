// 건넌 뒤: 두 달 장부 대신 한 장면으로 압축한다 — 도착 → 숨을 곳(사람) 고르기 → 버스 준비(돈 쓰기) → 버스 검문 → 엔딩.
// 준비한 것(침착·방언·아이·옷·첫차 정보·숨긴 돈)과 선택이 결과를 정한다. 판정 근거는 요인 문장과 단계(퍼센트 없음).
import { MONTHS, LAST_TURN, PEOPLE, SNOW_GROUND, clamp, isYoung, ageOf } from './data.js';
import { alive, chg, line, J } from './game.js';
import { setup, payoff } from './callbacks.js';
import { factor, basisText } from './crossing.js';
import { josa } from './josa.js';

const far = run => alive(run).filter(m => m.loc === 'far');
const names = arr => arr.map(m => m.name).join(', ');
const T = run => Math.min(run.turn, LAST_TURN);

export function afterStart(run) {
  const ms = far(run);
  const ct = run.crossedTurn ?? T(run);
  const A = run.after = { step: 'arrive', beats: [], done: false, place: null, ticket: false, clothes: run.items.clothes || 0, bribe: false, busTip: !!run.flags.busTip };
  const behind = alive(run).filter(m => m.loc !== 'far').concat(run.members.filter(m => m.status === 'stayed'));
  A.beats.push({ id: 'arrive', art: SNOW_GROUND(ct) ? 'cx_far_winter' : 'cx_far_spring', title: '건너편', text: [
    `${names(ms)}. 강 건너 마을 끝, 아무도 우리를 모른다.`,
    behind.length ? `${names(behind)}${josa(behind[behind.length - 1].name, '는', '은')} 아직 강 저편에 있다.` : '돌아갈 길은 없다. 여기서도 말투 하나, 옷 한 벌이 우리를 드러낸다.',
    `가진 돈 지폐 ${run.money}장. 다음 고비는 도시로 가는 버스, 그리고 그 안의 검문이다.`,
  ], ok: true });
  return A;
}

// 숨을 곳 고르기 — 사람을 만나 얻은 것이 여기서 쓰인다. 공짜 방에는 대가가 있을 수 있다.
export function hideOptions(run) {
  const o = [];
  const egg = run.flags.egg;
  if (run.flags.okiAddr || egg === 'paid' || egg === 'took') o.push({ id: 'oki', label: '옥이 언니의 집을 찾아간다', sub: run.flags.okiAddr ? '옥이가 적어 준 주소 · 마을 끝 불 켜진 문' : '옥이가 말한 언니 · 달걀의 인연' });
  if (run.flags.giftHan) o.push({ id: 'han', label: '한 사장이 적어 준 집(벽돌 공장 뒤)', sub: '지폐 2장 · 내 이름 대면 묻지 않는다' });
  o.push({ id: 'woman', label: '"방도 일자리도 있다"는 여자를 따라간다', sub: '역 앞에서 먼저 말을 걸어왔다 · 방은 공짜라고 한다' });
  o.push({ id: 'shed', label: '옥수수밭 창고에 숨는다', sub: '아무도 모른다 · 춥고 정보가 없다' });
  return o;
}

export function chooseHide(run, id) {
  const A = run.after, ms = far(run);
  A.place = id;
  const b = { id: 'hide', title: '숨을 곳', text: [], ok: true };
  if (id === 'oki') {
    const egg = run.flags.egg, inf = run.people.oki.informant;
    b.art = 'stranger_door';
    b.text.push('마을 끝 집 문이 열렸다. 옥이를 닮은 여자가 우리를 오래 보았다.');
    if (egg === 'paid') {
      b.text.push('"동생 편지에 당신들 얘기가 있었어요. 달걀값을 치른 사람들." 아랫목을 내주었다.');
      for (const m of ms) chg(run, 'hp', 2, m);
      A.busTip = true;
      payoff(run, 'egg', '옥이 언니가 아랫목을 내주고 버스 시간을 적어 주었다');
    } else if (egg === 'took') {
      b.text.push('"동생이 달걀을 준 사람들이죠." 하룻밤은 재워 주겠다고 했다. "그 이상은 이웃이 알아요."');
      for (const m of ms) chg(run, 'hp', 1, m);
      payoff(run, 'egg', '옥이 언니가 하룻밤만 재워 주었다 — 그 이상은 이웃이 안다');
    } else {
      b.text.push('"동생이 주소를 줬다고요." 그녀는 잠깐 망설이다 문을 열었다. 버스 시간표를 말없이 가리켰다.');
      A.busTip = true;
      payoff(run, 'gift_oki', '옥이가 적어 준 주소 — 언니가 문을 열어 주었다');
    }
    if (inf) {
      b.text.push('그녀가 덧붙였다. "동생 편지는 늘 뜯겨서 와요. 누가 읽는지 몰라요. 여기 오래 있지 마요."');
      A.exposed = true;
    }
  } else if (id === 'han') {
    b.art = 'cx_safe_room';
    line(run, { text: '벽돌 공장 뒤 셋째 집에 지폐 두 장을 냈다.', d: [chg(run, 'money', -Math.min(2, run.money))], why: '한 사장이 적어 준 집' });
    b.text.push('한 사장 이름을 대자 집주인은 아무것도 묻지 않았다. 따뜻한 방, 그리고 첫차 시간.');
    for (const m of ms) chg(run, 'hp', 1, m);
    A.busTip = true;
    payoff(run, 'gift_han', '한 사장의 쪽지 — 벽돌 공장 뒤 집은 아무것도 묻지 않았다');
  } else if (id === 'shed') {
    b.art = 'cornfield';
    const cold = SNOW_GROUND(T(run)) || T(run) === 0;
    b.text.push('창고 지붕이 샜다. 그래도 아무도 오지 않았다.');
    if (cold) { for (const m of ms) chg(run, 'hp', -1, m); b.text.push('밤새 옥수숫대를 덮고 떨었다.'); }
  } else if (id === 'woman') {
    // 인신매매를 암시만 한다(직접 묘사 없음). 선택으로 피할 수 있다.
    b.art = 'cx_room_door';
    b.text.push('방은 따뜻했다. 밥도 나왔다. 그 여자는 우리 이름을 묻지 않았다.');
    b.text.push('밤늦게 문고리를 보았다. 문 안쪽에는 손잡이가 없었다. 창은 높고 작았다.');
    b.ok = false;
    A.trap = true;
  }
  A.beats.push(b);
  A.step = A.trap ? 'trap' : 'prep';
  return b;
}

export function trapOptions(run) {
  const young = youngestAdult(run);
  return [
    { id: 'slip', label: '밤중에 창을 뜯고 나간다', sub: '짐과 돈 일부를 두고 간다 · 모두 기력 −1' },
    { id: 'stay', label: '아침까지 기다려 본다', sub: young ? `그 여자가 '일할 사람'을 고르러 온다` : '' },
  ];
}
function youngestAdult(run) { return [...far(run)].filter(m => ageOf(m) >= 13).sort((a, b) => ageOf(a) - ageOf(b))[0] || null; }

export function chooseTrap(run, id) {
  const A = run.after, ms = far(run);
  const b = { id: 'trap', art: 'cx_room_door', title: '닫힌 문', text: [], ok: true };
  if (id === 'slip') {
    const lost = Math.ceil(run.money / 2);
    line(run, { text: '창틀을 뜯고 나왔다. 짐 보따리 하나와 지폐 몇 장을 두고 왔다.', d: [chg(run, 'money', -lost), ...ms.map(m => chg(run, 'hp', -1, m))], why: '안쪽 손잡이 없는 방 — 공짜 방에는 대가가 있었다' });
    b.text.push('창틀 못을 손톱으로 하나씩 뽑았다. 아무도 뒤를 보지 않고 걸었다.', '날이 밝자 정류장이 보였다. 아무도 그 집 이야기를 하지 않았다.');
  } else {
    const y = youngestAdult(run);
    b.ok = false;
    if (y) {
      y.status = 'lost'; y.lostWhy = '"일자리"를 소개받아 따로 갔다 — 그 뒤로 소식이 끊겼다'; y.lostTurn = run.turn;
      b.text.push(`아침에 그 여자가 왔다. 일할 사람은 한 사람이면 된다며 ${J(y.name, '를', '을')} 데려갔다. 문이 다시 닫혔다.`, `한낮이 되어서야 문이 열렸다. "나머지는 가도 돼." ${y.name}의 소식은 거기서 끊겼다.`);
      line(run, { text: `${J(y.name, '는', '은')} 그 집에서 따로 데려가졌다.`, d: far(run).map(m => chg(run, 'mor', -2, m)), why: '안쪽 손잡이 없는 방에서 아침까지 기다렸다 — 공짜 방에는 대가가 있었다', tag: 'lost' });
      run.losses = run.losses || []; run.losses.push({ turn: run.turn, names: [y.name], where: '건너편 공짜 방에서 따로 데려가졌다' });
    } else b.text.push('아침에 문이 열렸다. 그 여자는 우리를 훑어보고 고개를 저었다. "쓸 사람이 없네."');
  }
  A.beats.push(b);
  A.step = 'prep';
  return b;
}

// 버스 준비: 돈을 어디에 쓸까(버스표는 사람마다 1장, 현지 옷 2장, 검문 때 쥐여 줄 돈 2장)
export function prepState(run) {
  const n = far(run).length;
  return { n, ticket: n, clothes: 2, bribe: 2, money: run.money };
}
export function choosePrep(run, { ticket = true, clothes = false, bribe = false }) {
  const A = run.after, ms = far(run);
  const P = prepState(run);
  const d = [];
  let left = run.money;
  A.ticket = ticket && left >= P.ticket; if (A.ticket) left -= P.ticket;
  const buyClothes = clothes && left >= 2; if (buyClothes) { left -= 2; A.clothes += 1; }
  A.bribe = bribe && left >= 2; if (A.bribe) left -= 2;
  const spend = run.money - left;
  if (spend) d.push(chg(run, 'money', -spend));
  const parts = [A.ticket ? `버스표 ${P.ticket}장` : '버스표 없이(걸어서 다음 정류장까지)', buyClothes ? '현지 옷 한 벌' : null, A.bribe ? '검문 때 쥐여 줄 지폐 2장' : null].filter(Boolean);
  if (run.cb.money && !run.cb.money.payText) payoff(run, 'money', run.flags.moneyAt === 'seam' ? '솔기에서 꺼낸 돈으로 버스표를 샀다' : run.flags.moneyAt === 'shoe' ? '밑창에서 꺼낸 돈으로 버스표를 샀다' : '짐 속 돈으로 버스표를 샀다');
  if (A.clothes && run.cb.gift_sunduk && !run.cb.gift_sunduk.payText) payoff(run, 'gift_sunduk', '순덕 아주머니가 준 옷을 입고 버스에 올랐다');
  line(run, { text: `버스를 준비했다: ${parts.join(' · ')}.`, d, why: `남은 돈 ${left}` });
  A.beats.push({ id: 'prep', art: 'cx_bus_road', title: '정류장', text: [`${parts.join(', ')}.`, A.busTip ? '첫차는 다섯 시 사십 분. 붐벼서 검문이 짧다고 했다.' : '버스가 언제 붐비는지는 모른다.'], ok: true });
  A.step = 'bus';
}

export function busOptions(run) {
  const ms = far(run);
  const o = [{ id: 'sleep', label: '자는 척한다', sub: '눈 감은 사람에겐 덜 묻는다 · 아이가 있으면 더' }, { id: 'still', label: '창밖을 보며 가만히 있는다', sub: '침착한 사람이 많을수록 좋다' }];
  const acc = ms.find(m => m.traits.includes('accent'));
  if (acc) o.push({ id: 'talk', label: `${J(acc.name, '가', '이')} 먼저 말을 건다`, sub: '방언이 안 나온다 — 나머지는 고개만 끄덕인다' });
  if (run.after.bribe) o.push({ id: 'bribe', label: '접은 지폐를 표 사이에 끼워 내민다', sub: '준비해 둔 지폐 2장' });
  return o;
}

// 버스 검문 — 사람마다 판정, 요인 문장 + 단계
export function chooseBus(run, id) {
  const A = run.after, ms = far(run), rng = run.rng;
  const fs = [];
  let base = 0.15;
  if (!A.ticket) { fs.push(factor('버스표 없이 걸어서 다음 정류장까지', 1.5)); base *= 1.5; }
  if (A.busTip) { fs.push(factor('붐비는 첫차라 검문이 짧았다', 0.7)); base *= 0.7; }
  if (A.exposed) { fs.push(factor('묵은 집 주소가 뜯긴 편지에 적혀 있었다', 1.3)); base *= 1.3; }
  if (ms.length >= 3) { fs.push(factor(`${ms.length}명이 한 버스에`, 1 + (ms.length - 2) * 0.1)); base *= 1 + (ms.length - 2) * 0.1; }
  const kids = ms.filter(m => isYoung(m) && ageOf(m) <= 10);
  if (id === 'sleep') { const f = kids.length ? 0.7 : 0.85; fs.push(factor(kids.length ? '아이가 잠든 자리는 손전등이 빨리 지나갔다' : '눈 감은 사람에겐 덜 묻는다', f)); base *= f; }
  if (id === 'talk') { fs.push(factor('방언이 안 나오는 사람이 먼저 말을 받았다', 0.55)); base *= 0.55; }
  if (id === 'bribe') { fs.push(factor('표 사이에 끼운 지폐', 0.6)); base *= 0.6; }
  const out = [];
  let caught = [];
  const clothesFor = new Set([...ms].sort((a, b) => a.stats.calm - b.stats.calm).slice(0, A.clothes).map(m => m.id));
  if (A.clothes) fs.push({ t: `현지 옷을 입은 사람: ${ms.filter(m => clothesFor.has(m.id)).map(m => m.name).join(', ')}`, dir: -1, size: '약간' });
  const calm = ms.reduce((s, m) => s + m.stats.calm, 0) / ms.length;
  { const cf = 1.25 - 0.08 * calm; fs.push(factor(cf < 0.97 ? `침착한 사람이 많다(평균 ${calm.toFixed(1)})` : cf > 1.03 ? `침착하지 못한 사람이 섞였다(평균 ${calm.toFixed(1)})` : `침착은 보통(평균 ${calm.toFixed(1)})`, cf)); }
  let sumP = 0;
  for (const m of ms) {
    let p = base * (1.25 - 0.08 * m.stats.calm);
    if (clothesFor.has(m.id)) p *= 0.65;
    if (m.traits.includes('accent')) p *= 0.6;
    if (isYoung(m) && ageOf(m) <= 10) p *= 0.6;
    if (id === 'still' && m.stats.calm <= 2) p *= 1.15;
    p = clamp(p, 0.03, 0.8);
    sumP += p;
    if (rng() < p) caught.push(m);
  }
  const P = sumP / Math.max(1, ms.length);
  const b = { id: 'bus', art: 'bus_checkpoint', title: '버스 검문', text: [], factors: fs, ok: !caught.length };
  b.text.push({ sleep: '눈을 감았다. 손전등 빛이 눈꺼풀 위를 지나갔다.', still: '창밖만 보았다. 언 들판이 끝없이 지나갔다.', talk: `제복이 묻자 ${J(ms.find(m => m.traits.includes('accent'))?.name || '', '가', '이')} 웃으며 대답했다. 나머지는 고개만 끄덕였다.`, bribe: '표 사이의 지폐가 사라졌다. 제복은 다음 줄로 넘어갔다.' }[id]);
  if (!caught.length) b.text.push('제복이 버스에서 내렸다. 버스가 다시 움직였다. 아무도 숨을 내쉬지 못했다, 한참 동안.');
  else {
    for (const m of caught) { m.status = 'lost'; m.lostWhy = '버스 검문에서 내려졌다'; m.lostTurn = run.turn; }
    const left = far(run);
    b.text.push(`${names(caught)}${josa(caught[caught.length - 1].name, '는', '은')} 버스에서 내려졌다. ${left.length ? `${names(left)}${josa(left[left.length - 1].name, '는', '은')} 창에 이마를 대고, 멀어지는 정류장을 끝까지 보았다.` : '버스는 빈 자리를 싣고 떠났다.'}`);
    b.cause = `검문에 걸렸다 — ${fs.filter(f => f.dir > 0).map(f => f.t).join(' · ') || '말투가 드러났다'}`;
    line(run, { text: `버스 검문: ${names(caught)} 내려졌다.`, d: [], why: b.cause, tag: 'lost' });
    run.losses = run.losses || []; run.losses.push({ turn: run.turn, names: caught.map(m => m.name), where: '도시로 가는 버스 검문에서 내려졌다' });
  }
  b.basis = basisText(fs, P);
  A.beats.push(b);
  A.step = 'done'; A.done = true;
  A.passed = far(run).map(m => m.id);
  run.end = { kind: far(run).length ? 'arrived' : 'lost' };
  if (run.flags.letter) payoff(run, 'letter', '여정 끝 — 문틈의 편지는 누군가 읽었을 것이다');
  return b;
}
