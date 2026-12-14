// 건넌 뒤: 두 달 장부 대신 한 장면으로 압축한다 — 도착 → 숨을 곳(사람) 고르기 → 버스 준비(돈 쓰기) → 버스 검문 → 엔딩.
// 준비한 것(침착·방언·아이·옷·첫차 정보·숨긴 돈)과 선택이 결과를 정한다. 판정 근거는 요인 문장과 단계(퍼센트 없음).
import { MONTHS, LAST_TURN, PEOPLE, SNOW_GROUND, clamp, isYoung, ageOf } from './data.js';
import { alive, chg, line, J, knowsInfo, monthCount } from './game.js';
import { setup, payoff } from './callbacks.js';
import { factor, basisText, riskWord } from './crossing.js';
import { josa } from './josa.js';
import { relOf } from './loss.js';

const far = run => alive(run).filter(m => m.loc === 'far');
const names = arr => arr.map(m => m.name).join(', ');
const T = run => Math.min(run.turn, LAST_TURN);

export function afterStart(run) {
  const ms = far(run);
  const ct = Math.max(run.crossedTurn ?? T(run), ...ms.map(m => m.crossedTurn ?? 0)); // 그림은 마지막으로 건넌 달의 계절
  const A = run.after = { step: 'arrive', beats: [], done: false, place: null, ticket: false, clothes: run.items.clothes || 0, bribe: false, busTip: knowsInfo(run, 'busTip', ms) };
  const behind = alive(run).filter(m => m.loc !== 'far').concat(run.members.filter(m => m.status === 'stayed'));
  // 따로 건넌 사람들이 다시 만나는 장면(나눠 건넜으면)
  const turns = [...new Set(ms.map(m => m.crossedTurn).filter(x => x != null))].sort((a, b) => a - b);
  const reunite = turns.length > 1 ? (() => { const late = ms.filter(m => m.crossedTurn === turns[turns.length - 1]); const early = ms.filter(m => m.crossedTurn !== turns[turns.length - 1]); return `${names(late)}${josa(late[late.length - 1].name, '가', '이')} ${MONTHS[turns[turns.length - 1]].num}월에야 둑을 넘어왔다. ${names(early)}${josa(early[early.length - 1].name, '는', '은')} 한참 동안 아무 말도 못 하고 손만 잡았다. 손이 얼음장이었다.`; })() : null;
  A.beats.push({ id: 'arrive', art: SNOW_GROUND(ct) ? 'cx_far_winter' : 'cx_far_spring', title: '건너편', text: [
    `${names(ms)}. 강 건너 마을 끝, 아무도 우리를 모른다.`, ...(reunite ? [reunite] : []),
    ...(ms.length && ms.every(m => isYoung(m)) ? [ms.length > 1 ? `어른 없이 건넌 아이들이다. ${J([...ms].sort((a, b) => ageOf(b) - ageOf(a))[0].name, '는', '은')} 동생 손을 한 번도 놓지 않았다. 버스표도 옷도 이제 아이가 정한다.` : `어른 없이 건넌 아이 하나. 버스표도 옷도 이제 ${J(ms[0].name, '가', '이')} 정한다.`] : []),
    behind.length ? `${names(behind)}${josa(behind[behind.length - 1].name, '는', '은')} 아직 강 저편에 있다.` : '돌아갈 길은 없다. 여기서도 말투 하나, 옷 한 벌이 우리를 드러낸다.',
    `가진 돈 지폐 ${run.money}장. 다음 고비는 도시로 가는 버스, 그리고 그 안의 검문이다 — 검문은 표·신분, 옷, 말투를 본다.`,
  ], ok: true });
  // 건넌 뒤 강 저편에서 잃은 사람(남겨 둔 사람이 불려 가는 등): 강가의 '멈춤'이 없었으니 여기서 먼저 멈춘다
  const farLoss = (run.losses || []).filter(l => !/버스|공짜 방|따로 데려가/.test(l.where) && run.crossedTurn != null && l.turn >= run.crossedTurn && !(run.griefChoices || []).some(g => g.turn === l.turn));
  // 나눠 건넌 판: 먼저 건넌 사람들이 지내던 거처를 이어 쓴다(어디에 숨을지 처음처럼 다시 묻지 않는다)
  // 건너편에서 이미 한 달 이상 지낸 무리(한꺼번에 건너 기다린 판 포함)도 같은 곳을 이어 쓴다 — '어디에 숨을까'를 처음처럼 다시 묻지 않는다
  if (run.flags.farHide && turns.length && (turns.length > 1 || turns[0] < run.turn)) {
    const early = turns.length > 1 ? ms.filter(m => m.crossedTurn !== turns[turns.length - 1]) : ms, late = turns.length > 1 ? ms.filter(m => m.crossedTurn === turns[turns.length - 1]) : [];
    const hn = run.flags.farHide === 'shed' ? '옥수수밭 창고' : run.flags.farHide === 'oki' ? '옥이 언니 집' : '벽돌 공장 뒤 셋째 집';
    const span = Math.max(1, (turns.length > 1 ? turns[turns.length - 1] : run.turn) - turns[0]);
    A.place = run.flags.farHide; A.continued = true;
    A.beats.push({ id: 'hide', art: 'cx_shed_dark', title: '숨을 곳 — 이어서', text: [`${hn}. ${names(early)}${josa(early[early.length - 1].name, '가', '이')} ${span === 1 ? '한 달' : `${monthCount(span)}`}을 버틴 곳이다.`, late.length ? `${names(late)}의 자리는 벌써 깔려 있었다. 옥수숫대를 한 겹 더 깔았다.` : '버스를 탈 때까지 그대로 숨는다. 주인에게 줄 값은 이미 치렀다.'], ok: true });
    A.step = 'prep';
  }
  if (farLoss.length) { const nm = [...new Set(farLoss.flatMap(l => l.names))]; A.grief = { names: nm, who: run.members.find(m => m.name === nm[0]), next: 'arrive', where: 'far' }; A.step = 'grief'; A.beats[0].text.push(`강 저편에서 소식이 왔다. ${nm.join(', ')}${josa(nm[nm.length - 1], '는', '은')} ${farLoss[0].where}.`); }
  return A;
}

// 숨을 곳 고르기 — 사람을 만나 얻은 것이 여기서 쓰인다. 공짜 방에는 대가가 있을 수 있다.
export function hideOptions(run) {
  const o = [];
  const egg = run.flags.egg, F = far(run);
  // 그 인연을 겪은(또는 같은 곳에서 전해 들은) 사람이 건너편에 있을 때만
  const addr = knowsInfo(run, 'okiAddr', F), eggK = (egg === 'paid' || egg === 'took') && knowsInfo(run, 'egg', F);
  if (addr || eggK) o.push({ id: 'oki', label: '옥이 언니의 집을 찾아간다', sub: addr ? '옥이가 적어 준 주소 · 마을 끝 불 켜진 문' : '옥이가 말한 언니 · 달걀의 인연' });
  if (run.flags.giftHan && knowsInfo(run, 'giftHan', F)) o.push({ id: 'han', label: '한 사장이 적어 준 집(벽돌 공장 뒤)', sub: '지폐 2장 · 내 이름 대면 묻지 않는다' });
  o.push({ id: 'woman', label: '"방도 일자리도 있다"는 여자를 따라간다', sub: '역 앞에서 먼저 말을 걸어왔다 · 방은 공짜라고 한다' });
  o.push({ id: 'shed', label: '옥수수밭 창고에 숨는다', sub: '아무도 모른다 · 춥고 정보가 없다' });
  return o;
}

export function chooseHide(run, id) {
  const A = run.after, ms = far(run);
  A.place = id;
  const b = { id: 'hide', title: '숨을 곳', text: [], ok: true };
  if (id === 'oki') {
    const egg = knowsInfo(run, 'okiAddr', ms) ? 'addr' : run.flags.egg, inf = run.people.oki.informant;
    b.art = SNOW_GROUND(T(run)) ? 'cx_door_woman' : 'cx_safe_room';
    b.text.push('마을 끝 집 문이 열렸다. 옥이를 닮은 여자가 우리를 오래 보았다.');
    if (run.cb.gift_oki && !run.cb.gift_oki.payText) payoff(run, 'gift_oki', '옥이가 적어 준 주소 — 언니가 문을 열어 주었다');
    if (run.cb.bus_oki && !run.cb.bus_oki.payText) payoff(run, 'bus_oki', '옥이 언니가 첫차 시간을 다시 일러 주었다');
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
    b.art = 'cx_shed_dark';
    const cold = SNOW_GROUND(T(run)) || T(run) === 0;
    b.text.push('판자 틈으로 찬바람이 들었다. 그래도 아무도 오지 않았다.');
    if (cold) { for (const m of ms) chg(run, 'hp', -1, m); b.text.push('밤새 옥수숫대를 덮고 떨었다.'); }
  } else if (id === 'woman') {
    // 인신매매를 암시만 한다(직접 묘사 없음). 선택으로 피할 수 있다.
    b.art = 'cx_room_door';
    b.text.push('방은 따뜻했다. 밥도 나왔다. 그 여자는 우리 이름을 묻지 않았다.');
    b.text.push('밤늦게 문고리를 보았다. 문 안쪽에는 손잡이가 없었다. 높고 작은 창에는 쇠창살이 박혀 있었다.');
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
    { id: 'slip', label: '밤중에 문 경첩을 뜯고 나간다', sub: `짐과 돈 일부를 두고 간다 · ${far(run).length > 1 ? '모두 기력 −1' : `${far(run)[0]?.name || ''} 기력 −1`}` },
    { id: 'stay', label: '아침까지 기다려 본다', sub: young ? `그 여자가 '일할 사람'을 고르러 온다` : '' },
  ];
}
function youngestAdult(run) { return [...far(run)].filter(m => ageOf(m) >= 13).sort((a, b) => ageOf(a) - ageOf(b))[0] || null; }

export function chooseTrap(run, id) {
  const A = run.after, ms = far(run);
  const b = { id: 'trap', art: 'cx_room_door', title: '닫힌 문', text: [], ok: true };
  if (id === 'slip') {
    const lost = Math.ceil(run.money / 2);
    line(run, { text: '문 경첩을 뜯고 나왔다. 짐 보따리 하나와 지폐 몇 장을 두고 왔다.', d: [chg(run, 'money', -lost), ...ms.map(m => chg(run, 'hp', -1, m))], why: '안쪽 손잡이 없는 방 — 공짜 방에는 대가가 있었다' });
    (run.crossMarks = run.crossMarks || []).push({ turn: run.turn, where: '건너편에서', text: `안쪽 손잡이 없는 방의 문 경첩을 뜯고 나왔다 — 짐 하나와 지폐 ${lost}장을 두고 왔다` });
    b.text.push(ms.length > 1 ? '녹슨 경첩 못을 손톱으로 하나씩 뽑았다. 아무도 뒤를 보지 않고 걸었다.' : '녹슨 경첩 못을 손톱으로 하나씩 뽑았다. 뒤를 보지 않고 걸었다.', ms.length > 1 ? '날이 밝자 정류장이 보였다. 아무도 그 집 이야기를 하지 않았다.' : '날이 밝자 정류장이 보였다.');
  } else {
    const y = youngestAdult(run);
    b.ok = false;
    if (y) {
      y.status = 'lost'; y.lostWhy = '"일자리"를 소개받아 따로 갔다 — 그 뒤로 소식이 끊겼다'; y.lostTurn = run.turn;
      b.text.push(`아침에 그 여자가 왔다. 일할 사람은 한 사람이면 된다며 ${J(y.name, '를', '을')} 데려갔다. 문이 다시 닫혔다.`, `한낮이 되어서야 문이 열렸다. "나머지는 가도 돼." ${y.name}의 소식은 거기서 끊겼다.`);
      line(run, { text: `${J(y.name, '는', '은')} 그 집에서 따로 데려가졌다.`, d: far(run).map(m => chg(run, 'mor', -2, m)), why: '안쪽 손잡이 없는 방에서 아침까지 기다렸다 — 공짜 방에는 대가가 있었다', tag: 'lost' });
      run.losses = run.losses || []; run.losses.push({ turn: run.turn, names: [y.name], where: '건너편 공짜 방에서 따로 데려가졌다' });
      A.grief = { who: y, next: 'prep', where: 'room' };
    } else b.text.push('아침에 문이 열렸다. 그 여자는 우리를 훑어보고 고개를 저었다. "쓸 사람이 없네."');
  }
  A.beats.push(b);
  A.step = A.grief && far(run).length ? 'grief' : 'prep';
  return b;
}

// ---------------- 버스 준비 → 버스 검문 ----------------
// 검문은 세 가지를 본다: 표·신분(버스표·통행증) / 겉모습(현지 옷) / 말투(침착·방언·연습·옆자리).
// 준비 하나하나가 어느 검사를 막는지 화면에 보이고, 다 갖추면 '낮음'까지 내려간다. 숫자는 보이지 않는다.
const kidOf = m => isYoung(m) && ageOf(m) <= 10;
const hasAccent = m => m.traits.includes('accent');
export function prepState(run) {
  const ms = far(run), A = run.after;
  const n = ms.length;
  const giftWear = wearDefault(run, A.clothes || 0);
  const workers = ms.filter(m => !kidOf(m) && !m.traits.includes('elder') && !m.traits.includes('carried') && m.hp >= 1);
  const tailor = [...ms].filter(m => m.stats.hand >= 4).sort((a, b) => b.stats.hand - a.stats.hand)[0] || null;
  return {
    n, ticket: ms.filter(m => !kidOf(m)).length, money: run.money, people: ms,
    giftWear, // 순덕 아주머니 옷을 입을 사람(침착 낮은 어른 먼저)
    passHave: !!run.pass,
    passBuy: !run.pass && A.place === 'han' ? 3 : null, // 한 사장 쪽지 집주인이 도시 통행증 사본을 판다
    bribe: 2,
    seatPair: seatPair(ms),
    workers, earn: workers.length, // 하루 일하면 일할 수 있는 사람마다 지폐 1
    tailor, // 손재주 4 이상이면 가진 옷을 이쪽 식으로 고친다(공짜)
  };
}
function wearDefault(run, k) { return [...far(run)].filter(m => !kidOf(m)).sort((a, b) => a.stats.calm - b.stats.calm).slice(0, k).map(m => m.id); }
// 침착 낮은(2 이하) 어른 하나를 침착 높은(4 이상) 사람 옆에 앉힌다
function seatPair(ms) {
  const calmOne = [...ms].filter(m => m.stats.calm >= 4).sort((a, b) => b.stats.calm - a.stats.calm)[0];
  const shaky = [...ms].filter(m => m !== calmOne && m.stats.calm <= 2 && !hasAccent(m)).sort((a, b) => a.stats.calm - b.stats.calm)[0];
  return calmOne && shaky ? { calm: calmOne, shaky } : null;
}
// 준비 비용 계산(돈이 모자라면 뒤에서부터 빠진다): 표 → 통행증 → 옷 → 지폐
export function prepCostOf(run, o) {
  const P = prepState(run);
  const earn = o.work ? P.earn : 0;
  let left = run.money + earn; const got = { ticket: false, pass: false, wear: [], bribe: false, earn };
  if (left >= P.ticket) { got.ticket = true; left -= P.ticket; }
  if (o.pass && P.passBuy && left >= P.passBuy) { got.pass = true; left -= P.passBuy; }
  for (const id of o.wear || []) { if (P.giftWear.includes(id)) continue; if (left >= 1) { got.wear.push(id); left -= 1; } }
  if (o.bribe && left >= 2) { got.bribe = true; left -= 2; }
  return { ...got, left, spend: run.money + earn - left };
}

// 사람마다 검사 세 갈래의 노출을 더해 판정한다. choice: sleep/still/talk/bribe (null이면 '가만히' 기준 미리보기)
export function busRisk(run, prep, choice = null) {
  const A = run.after, ms = far(run);
  const pass = run.pass || prep.pass;
  const wear = new Set(prep.wear || []);
  const pair = prep.seat ? seatPair(ms) : null;
  const acc = ms.find(hasAccent);
  const ch = choice || 'still';
  let ctx = 1;
  const fs = [];
  if (pass) fs.push(factor(prep.ticket ? '통행증과 버스표 — 표·신분 검사를 넘긴다' : run.money > 0 ? '통행증 — 표는 차장에게 내리면서 낸다, 표·신분 검사를 넘긴다' : '통행증 — 표 살 돈은 없었다, 차장이 통행증을 보고 손을 저었다(신분 검사를 넘긴다)', 0.3));
  else if (!prep.ticket) fs.push(factor('버스표가 없다 — 걸어서 다음 정류장, 표 검사에 걸릴 수 있다', 1.5));
  else fs.push(factor(`버스표 ${ms.filter(m => !kidOf(m)).length}장 — 표 검사는 넘긴다(신분은 묻는다)`, 0.8));
  if (A.busTip && prep.practice) { ctx *= 1.3; fs.push(factor('밤새 말투를 연습하느라 첫차(다섯 시 사십 분)를 놓쳤다 — 한낮 버스, 검문이 길다', 1.3)); }
  else if (A.busTip) { ctx *= 0.55; fs.push(factor('붐비는 첫차 — 검문이 짧다', 0.55)); }
  else { ctx *= 1.5; fs.push(factor('버스 시간을 모른다 — 한낮 버스, 검문이 길다(물안·건너편 사람에게 들을 수 있다)', 1.5)); }
  if (run.flags.pathFrom) { const pn = PEOPLE[run.flags.pathFrom].name; if (run.people[run.flags.pathFrom].informant) { ctx *= 1.5; fs.push(factor(`${pn}에게 들은 정류장에 검문이 미리 와 있었다 — 그가 우리 길을 알렸다`, 1.5)); } else { ctx *= 0.3; fs.push(factor(`검문 전 정류장에서 내려 둑길로 돈다 — ${pn}에게 들은 길`, 0.3)); } }
  { const desc = run.informants.filter(pid => run.people[pid].descPassed != null && run.people[pid].discredited == null); if (desc.length) { ctx *= 2; const discAny = Object.keys(run.people).some(pid => run.people[pid].discredited != null); fs.push(factor(discAny ? '물안에서 흘린 또 다른 누군가(아직 신용을 잃지 않은 밀고자)가 우리 인상착의까지 넘겼다 — 검문이 우리를 찾는다' : '물안에서 흘린 누군가가 우리 인상착의까지 넘겼다 — 검문이 우리를 찾는다(그 밀고자를 역이용해 신용을 꺾었다면 버려졌을 것이다)', 2)); } }
  { const disc = Object.keys(run.people).filter(pid => run.people[pid].discredited != null); if (disc.length) { ctx *= 0.4; fs.push(factor(`${disc.map(pid => PEOPLE[pid].name).join(', ')}의 보고가 헛걸음으로 버려졌다 — 검문 명단에 우리 인상착의가 없다`, 0.4)); } }
  if (prep.work) { ctx *= 1.1; fs.push(factor('하루 일하며 얼굴이 알려졌다', 1.1)); }
  if (A.exposed) { ctx *= 1.4; fs.push(factor('묵은 집 주소가 뜯긴 편지에 적혀 있었다', 1.4)); }
  if (ms.length >= 3) { const g = 1 + (ms.length - 2) * 0.05; ctx *= g; fs.push(factor(`${ms.length}명이 한 버스에`, g)); }
  const people = ms.map(m => {
    const kid = kidOf(m);
    let papers = pass ? 0.002 : prep.ticket || kid ? 0.005 : 0.08;
    let look = kid ? 0.004 : wear.has(m.id) ? 0.003 : prep.mend ? 0.008 : 0.05;
    let speech = hasAccent(m) ? 0.006 : 0.045 * (1.6 - 0.2 * m.stats.calm);
    const cover = { papers: pass ? 'ok' : prep.ticket || kid ? 'part' : 'bad', look: kid || wear.has(m.id) ? 'ok' : prep.mend ? 'part' : 'bad', speech: hasAccent(m) ? 'ok' : m.stats.calm >= 4 ? 'part' : 'bad' };
    const why = { papers: pass ? '' : prep.ticket || kid ? (kid ? '무릎에 앉는 아이' : '표는 있지만 신분을 묻는다') : '표가 없다', look: kid ? '' : wear.has(m.id) ? '' : prep.mend ? '고쳐 입은 옷' : '이쪽 옷이 아니다', speech: hasAccent(m) ? '' : m.stats.calm >= 4 ? '침착하지만 말투는 다르다' : `침착 ${m.stats.calm}` };
    if (kid) speech *= 0.5;
    if (!hasAccent(m) && !kid && run.info?.accent?.includes(m.id)) { speech *= 0.6; if (cover.speech === 'bad') cover.speech = 'part'; }
    if (!hasAccent(m) && !kid && prep.practice) { speech *= 0.3; if (cover.speech === 'bad') cover.speech = 'part'; else cover.speech = 'ok'; }
    if (pair && pair.shaky === m) { speech *= 0.6; cover.speech = cover.speech === 'bad' ? 'part' : 'ok'; }
    if (ch === 'sleep') speech *= kid ? 0.2 : 0.4;
    if (ch === 'talk' && acc && m !== acc) speech *= 0.3;
    if (ch === 'bribe') { papers *= 0.2; look *= 0.3; speech *= 0.35; }
    if (ch === 'still' && m.stats.calm <= 2 && !kid) speech *= 1.3;
    // 목발은 눈에 띈다(증언 #11 — 반대로 '병원 가는 길'로 둘러댈 수도 있다)
    if (m.traits.includes('crutch')) { if (ch === 'crutch') { papers *= 0.3; speech *= 0.3; } else { look += 0.02; if (cover.look === 'ok') cover.look = 'part'; why.look = (why.look ? why.look + ' · ' : '') + '목발이 눈에 띈다'; } }
    else if (ch === 'crutch') speech *= 0.7;
    // 업혀 타는 노인은 눈에 띈다(증언 #13·14)
    if (m.traits.includes('carried')) { look += 0.025; if (cover.look === 'ok') cover.look = 'part'; why.look = (why.look ? why.look + ' · ' : '') + (ms.some(x => x !== m && x.stats.str >= 4) ? '업혀서 오른다 — 눈에 띈다' : '업어 줄 사람 없이 부축받아 오른다 — 눈에 띈다'); }
    const p = clamp((papers + look + speech) * ctx, 0.004, 0.8);
    // 말투 칸의 이유: 실제로 이 사람에게 걸린 것만(아이에겐 밤샘 연습이 안 걸린다 · 옆자리는 그 사람에게만)
    if (!hasAccent(m)) { const rs = [run.info?.accent?.includes(m.id) && !kid ? '미리 익힌 말투' : null, prep.practice && !kid ? '밤새 연습' : null, pair && pair.shaky === m ? `${pair.calm.name}${josa(pair.calm.name, '가', '이')} 옆에서 대신 대답` : null, m.stats.calm >= 4 ? '침착' : null].filter(Boolean); if (rs.length && cover.speech !== 'bad') why.speech = rs.join(' + '); }
    return { m, p, level: riskWord(p), cover, why, comp: { papers, look, speech } };
  });
  // 겉모습·말투 요인(누가 막혔고 누가 드러나는지)
  const worn = ms.filter(m => wear.has(m.id));
  const bare = ms.filter(m => !wear.has(m.id) && !kidOf(m));
  if (worn.length) fs.push(factor(`현지 옷: ${names(worn)} — 겉모습을 가린다`, 0.6));
  { const cr = ms.filter(m => m.traits.includes('carried')); if (cr.length) fs.push(factor(`${names(cr)} — 업혀서 버스에 오르면 눈에 띈다`, 1.15)); }
  if (bare.length) fs.push(prep.mend ? factor(`고쳐 입은 옷: ${names(bare)} — 가까이 보면 티가 난다`, 0.85) : factor(`옷이 이쪽 옷이 아니다: ${names(bare)}`, 1 + 0.1 * bare.length));
  if (acc) fs.push(factor(`${J(acc.name, '는', '은')} 방언이 안 나온다 — 말을 받아도 된다`, 0.8));
  if (prep.practice) fs.push(factor('밤새 이쪽 말투를 연습했다 — 짧은 대답은 버틴다', 0.6));
  { const lm = ms.filter(m => run.info?.accent?.includes(m.id)); if (lm.length) fs.push(factor(`물안 장터에서 미리 익힌 건너편 말투: ${names(lm)}`, 0.7)); }
  if (pair) fs.push(factor(`침착한 ${pair.calm.name} 옆에 ${pair.shaky.name} — 대신 대답해 준다`, 0.75));
  const cr = ms.find(m => m.traits.includes('crutch'));
  if (cr && ch !== 'crutch') fs.push(factor(`${cr.name}의 목발이 눈에 띈다 — 제복의 손전등이 오래 머문다`, 1.15));
  const shaky = ms.filter(m => !hasAccent(m) && !kidOf(m) && m.stats.calm <= 2 && !prep.practice && !(pair && pair.shaky === m));
  if (shaky.length) fs.push(factor(`말투가 드러날 수 있다: ${names(shaky)}(침착 낮음)`, 1.3));
  if (choice) {
    const kids = ms.some(kidOf);
    // 자는 척: 아이가 있으면 잘 먹힌다 · 어른만 여럿이 한꺼번에 눈을 감으면 검문원이 깨워서 묻는다(역효과)
    if (ch === 'sleep') { const ad = ms.filter(m => !kidOf(m)).length; fs.push(kids ? factor('자는 척 — 아이가 잠든 자리는 손전등이 빨리 지나간다', 0.5) : ad >= 2 ? factor(`자는 척 — 어른 ${ad}명이 한꺼번에 눈을 감았다: 검문원이 어깨를 흔들어 깨워 묻는다`, 1.2) : factor('자는 척 — 혼자 눈 감은 사람에겐 덜 묻는다', 0.7)); }
    if (ch === 'talk') fs.push(factor('방언이 안 나오는 사람이 먼저 말을 받았다', 0.5));
    if (ch === 'bribe') fs.push(factor(prep.ticket ? '표 사이에 끼운 지폐 — 표·옷을 덜 보고 말도 덜 시킨다' : '접어 내민 지폐 — 표·옷을 덜 보고 말도 덜 시킨다', 0.4));
    if (ch === 'crutch') fs.push(factor(`${cr?.name || ''}의 목발을 앞세워 '병원 가는 길'이라 했다 — 제복이 덜 묻는다`, 0.6));
    if (ch === 'still' && ms.some(m => m.stats.calm <= 2 && !kidOf(m))) fs.push(factor('창밖만 보며 가만히 — 침착 낮은 사람은 굳은 게 보인다', 1.2));
  }
  // 전체 단계는 '누구 하나라도 내려질' 가능성으로 매긴다(사람마다 낮아도 여럿이면 쌓인다)
  const P = 1 - people.reduce((s, x) => s * (1 - x.p), 1);
  return { people, P, level: riskWord(P), factors: fs.filter(f => f.dir || f.t) };
}

export function choosePrep(run, o = {}) {
  const A = run.after, ms = far(run);
  const P = prepState(run);
  const c = prepCostOf(run, o);
  A.moneyAtPrep = run.money;
  const d = [];
  A.ticket = c.ticket;
  A.pass = c.pass;
  A.wear = [...P.giftWear, ...c.wear];
  A.bribe = c.bribe;
  A.practice = !!o.practice;
  A.seat = !!o.seat && !!P.seatPair;
  A.work = !!o.work && P.earn > 0;
  A.mend = !!o.mend && !!P.tailor;
  if (A.work) { line(run, { text: `${names(P.workers)}${josa(P.workers[P.workers.length - 1].name, '가', '이')} 하루 옥수숫대를 날랐다.`, d: [chg(run, 'money', P.earn), ...P.workers.map(m => chg(run, 'hp', -1, m))], why: '버스 값을 벌었다 — 대신 마을 사람 몇이 우리 얼굴을 보았다' }); }
  if (A.mend) line(run, { who: P.tailor, text: `${J(P.tailor.name, '가', '이')} 밤새 옷깃과 단추를 이쪽 식으로 고쳤다.`, d: [chg(run, 'hp', -1, P.tailor)], why: '손재주 — 가까이 보지 않으면 이쪽 옷 같다' });
  if (c.spend) d.push(chg(run, 'money', -c.spend));
  if (A.practice) for (const m of ms.filter(x => !hasAccent(x) && !kidOf(x))) d.push(chg(run, 'hp', -1, m));
  const parts = [A.ticket ? `버스표 ${P.ticket}장${P.n > P.ticket ? '(아이는 무릎에)' : ''}` : '버스표 없이(걸어서 다음 정류장까지)', A.work ? `하루 일해 지폐 ${P.earn}장` : null, A.mend ? '옷을 이쪽 식으로 고쳐 입음' : null, run.pass ? '정 반장의 통행증' : null, A.pass ? '도시 통행증 사본' : null, A.wear.length ? `현지 옷 ${A.wear.length}벌(${names(ms.filter(m => A.wear.includes(m.id)))})` : null, A.practice ? '밤새 말투 연습' : null, A.seat ? `${J(P.seatPair.shaky.name, '를', '을')} ${P.seatPair.calm.name} 옆에` : null, A.bribe ? '검문 때 쥐여 줄 지폐 2장' : null, o.bribe && !A.bribe ? '검문 지폐는 돈이 모자라 못 챙겼다' : null, (o.wear || []).some(id => !A.wear.includes(id)) ? '옷 몇 벌은 돈이 모자라 못 샀다' : null].filter(Boolean);
  // 숨긴 돈 콜백: 실제 돈의 출처(준비 직전 가진 돈 / 일당)로 문장을 고른다
  if (run.cb.money && !run.cb.money.payOk) {
    const where = { seam: '솔기', shoe: '밑창', pack: '짐 속' }[run.flags.moneyAt] || '숨긴 곳';
    const had = A.moneyAtPrep, tk = P.ticket;
    A.ticketSource = !A.ticket ? 'none' : had >= tk ? 'hidden' : had > 0 ? 'mixed' : 'wage';
    const txt = { none: `${where}의 돈은 이미 다 썼다 — 버스표 없이 다음 정류장까지 걸었다`, hidden: `${where}에서 꺼낸 돈으로 버스표 ${tk}장을 샀다`, mixed: `${where}에 남은 지폐 ${had}장에 하루 일당을 보태 버스표를 샀다`, wage: `${where}${josa(where, '는', '은')} 비어 있었다 — 하루 일당으로 버스표를 샀다` }[A.ticketSource];
    payoff(run, 'money', txt, A.ticketSource === 'hidden' || A.ticketSource === 'mixed');
  }
  if (P.giftWear.length && run.cb.clothes_buy && !run.cb.clothes_buy.payText) payoff(run, 'clothes_buy', '물안에서 사 둔 건너편 옷을 입고 버스에 올랐다', true);
  if (P.giftWear.length && run.cb.gift_sunduk && !run.cb.gift_sunduk.payText) payoff(run, 'gift_sunduk', '순덕 아주머니가 준 옷을 입고 버스에 올랐다');
  if (run.pass && run.cb.chief && !run.cb.chief.payText) payoff(run, 'chief', '정 반장의 통행증을 버스 검문에서 내밀었다');
  line(run, { text: `버스를 준비했다: ${parts.join(' · ')}.`, d, why: `남은 돈 ${c.left}${A.practice ? ' · 밤새 말투를 연습해 지쳤다' : ''}` });
  const R = busRisk(run, A);
  A.beats.push({ id: 'prep', art: 'cx_bus_road', title: '정류장', text: [`${parts.join(', ')}.`, A.busTip ? '첫차는 다섯 시 사십 분. 붐벼서 검문이 짧다고 했다.' : '버스가 언제 붐비는지는 모른다.'], ok: true, basis: `지금 준비로 본 검문 위험: ${R.level}` });
  A.step = 'bus';
}

export function busOptions(run) {
  const ms = far(run), A = run.after;
  const o = [{ id: 'sleep', label: '자는 척한다', sub: '아이가 잠든 자리는 덜 본다 · 어른만 여럿이 다 같이 자면 오히려 깨워서 묻는다' }, { id: 'still', label: '창밖을 보며 가만히 있는다', sub: '침착한 사람이 많을수록 좋다 · 침착 낮은 사람은 굳는다' }];
  const acc = ms.find(hasAccent);
  if (acc) o.push({ id: 'talk', label: `${J(acc.name, '가', '이')} 먼저 말을 건다`, sub: '방언이 안 나온다 — 나머지는 고개만 끄덕인다(말투 검사를 막는다)' });
  if (A.bribe) o.push({ id: 'bribe', label: A.ticket ? '접은 지폐를 표 사이에 끼워 내민다' : '접은 지폐를 내민다', sub: '준비해 둔 지폐 2장 — 표·옷을 덜 보고 말도 덜 시킨다' });
  const cr = ms.find(m => m.traits.includes('crutch'));
  if (cr) o.push({ id: 'crutch', label: `${J(cr.name, '가', '이')} 목발을 앞세워 "병원 가는 길"이라고 한다`, sub: `${cr.name}에게는 덜 묻는다 · 다른 사람에게서도 눈을 돌린다 — 목발이 눈에 띄는 걸 거꾸로 쓴다` });
  // 선택지마다 실제 판정과 같은 함수로 예상 — 등급이 같아도 '가만히'보다 얼마나 바뀌는지 표시
  const base = busRisk(run, A, 'still').P;
  for (const x of o) { const P2 = busRisk(run, A, x.id).P; x.level = riskWord(P2); const r = P2 / Math.max(1e-6, base); x.rel = x.id === 'still' ? '기준' : r <= 0.6 ? '가만히보다 ▼▼' : r <= 0.9 ? '가만히보다 ▼' : r >= 1.6 ? '가만히보다 ▲▲' : r >= 1.1 ? '가만히보다 ▲' : '가만히와 비슷'; }
  return o;
}

// 버스 검문 — 사람마다 판정, 요인 문장 + 단계
export function chooseBus(run, id) {
  const A = run.after, ms = far(run), rng = run.rng;
  const R = busRisk(run, A, id);
  const caught = [];
  for (const x of R.people) if (rng() < x.p) caught.push(x.m);
  const fs = R.factors;
  const b = { id: 'bus', art: 'bus_checkpoint', title: '버스 검문', text: [], factors: fs, ok: !caught.length };
  b.text.push({ sleep: '눈을 감았다. 손전등 빛이 눈꺼풀 위를 지나갔다.', still: `창밖만 보았다. ${SNOW_GROUND(T(run)) ? '언 들판이' : T(run) >= 7 ? '물 고인 논이' : '빈 들판이'} 끝없이 지나갔다.`, talk: `제복이 묻자 ${J(ms.find(hasAccent)?.name || '', '가', '이')} 웃으며 대답했다. 나머지는 고개만 끄덕였다.`, bribe: A.ticket ? '표 사이의 지폐가 사라졌다. 제복은 다음 줄로 넘어갔다.' : '내민 지폐가 사라졌다. 제복은 다음 줄로 넘어갔다.', crutch: `${ms.find(m => m.traits.includes('crutch'))?.name || ''}의 목발을 보고 제복이 잠깐 머뭇거렸다. "병원 가는 길이에요." 제복은 고개를 돌렸다.` }[id]);
  if (run.info?.accent && ms.some(m => run.info.accent.includes(m.id)) && run.cb.accent && !run.cb.accent.payOk && id === 'talk') payoff(run, 'accent', caught.length ? '물안에서 익힌 말투도 모두를 지켜 주지는 못했다' : '물안에서 익힌 "네" 한마디로 검문을 넘겼다', !caught.length);
  else if (run.info?.accent && run.cb.accent && !run.cb.accent.payOk && id !== 'talk') payoff(run, 'accent', `물안에서 익힌 말투는 쓰지 않았다 — 그 검문은 ${({ sleep: '자는 척으로', still: '창밖만 보며', bribe: '지폐로', crutch: '목발 핑계로' })[id] || '다른 수로'} 넘겼다`, null);
  if (A.busTip && run.cb.bus_oki && !run.cb.bus_oki.payOk) payoff(run, 'bus_oki', '옥이가 말한 첫차(다섯 시 사십 분)를 탔다 — 붐벼서 검문이 짧았다', true);
  if (id === 'crutch' && run.cb.together && !run.cb.together.payOk) payoff(run, 'together', '버스에서도 명수의 목발이 무리를 지켰다', true);
  if (A.pass || run.pass) b.text.push('통행증을 본 제복은 표를 다시 보지 않았다.');
  if (!caught.length) b.text.push('제복이 버스에서 내렸다. 버스가 다시 움직였다. 아무도 숨을 내쉬지 못했다, 한참 동안.');
  else {
    for (const m of caught) { m.status = 'lost'; m.lostWhy = '버스 검문에서 내려졌다'; m.lostTurn = run.turn; }
    const left = far(run);
    const kid = caught.find(kidOf);
    const guardian = kid ? guardianOf(run, kid, left) : null;
    b.text.push(`${names(caught)}${josa(caught[caught.length - 1].name, '는', '은')} 버스에서 내려졌다. ${kid && guardian ? `제복이 ${kid.name}의 손목을 잡고 있다. 버스는 아직 서 있다.` : left.length ? '버스가 다시 움직였다.' : '버스는 빈 자리를 싣고 떠났다.'}`);
    if (kid && guardian) A.kidCase = { kid: kid.id, guardian: guardian.id };
    // 업어 주던 사람이 내려졌다: 업혀야 하는 사람의 처지를 함께 적는다
    { const rider = left.find(x => x.traits.includes('carried')); const carrierGone = caught.find(x => x.stats.str >= 4); if (rider && carrierGone && !left.some(x => x !== rider && x.stats.str >= 4)) { const helper = left.find(x => x !== rider && !kidOf(x)); b.text.push(`${J(rider.name, '는', '은')} ${carrierGone.name}의 등에서 내려져 ${helper ? `${helper.name}의 어깨에 기대` : '혼자'} 창가에 앉았다. 이제 업어 줄 등이 없다.`); A.riderLeft = { rider: rider.id, helper: helper?.id || null, carrier: carrierGone.name }; } }
    // 원인: 잡힌 사람에게서 막지 못한 검사
    const W = { papers: { bad: '표가 없었다', part: '표는 있었지만 신분을 물었다' }, look: { bad: '옷이 눈에 띄었다', part: '고쳐 입은 옷이 가까이서 티가 났다' }, speech: { bad: '말투가 드러났다', part: '짧은 대답에서 말투가 조금 샜다' } };
    // 고른 전술까지 반영한 실제 몫이 큰 검사부터(말을 안 하는 전술을 골랐으면 말투가 앞에 오지 않는다)
    const why = caught.map(m => { const x = R.people.find(y => y.m === m); const mx = Math.max(x.comp.papers, x.comp.look, x.comp.speech); const open = ['papers', 'look', 'speech'].filter(k => W[k][x.cover[k]] && x.comp[k] >= mx * 0.35).sort((a2, b2) => x.comp[b2] - x.comp[a2]).map(k => W[k][x.cover[k]] + (k === 'look' && /목발/.test(x.why.look) ? '(목발이 눈에 띄었다)' : '')); return `${m.name}(고른 행동으로 셈한 이 사람 예상 ${x.level}): ${open.join(', ') || '막을 수 있는 건 다 막았다 — 운이 나빴다'}`; });
    b.cause = `검문에 걸렸다 — ${why.join(' · ')}`;
    A.grief = { who: caught[0], names: caught.map(m => m.name), next: 'done', where: 'bus' };
    line(run, { text: `버스 검문: ${names(caught)} 내려졌다.`, d: [], why: b.cause, tag: 'lost' });
    run.losses = run.losses || []; run.losses.push({ turn: run.turn, names: caught.map(m => m.name), where: '도시로 가는 버스 검문에서 내려졌다' });
  }
  b.basis = basisText(fs, R.P, true, !caught.length) + (caught.length ? ` · ${b.cause}` : '');
  A.beats.push(b);
  if (A.kidCase) A.step = 'kid';
  else if (caught.length && far(run).length) { A.step = 'grief'; } else { A.step = 'done'; A.done = true; }
  A.passed = far(run).map(m => m.id);
  run.end = { kind: far(run).length ? 'arrived' : 'lost' };
  if (run.flags.letter) payoff(run, 'letter', '여정 끝 — 문틈의 편지는 누군가 읽었을 것이다', null, Math.min(LAST_TURN, Math.max(0, run.turn - 1)));
  if (run.cb.empty_seat && !run.cb.empty_seat.payText) payoff(run, 'empty_seat', '버스에서도 그 자리는 비워 두었다');
  return b;
}

// ---------------- 버스에서 아이만 내려질 때: 보호자가 같이 내릴지 ----------------
const GUARD_REL = ['엄마', '아빠', '할머니', '형', '언니'];
function guardianOf(run, kid, left) {
  const cand = left.filter(m => !kidOf(m)).map(m => ({ m, r: relOf(run, kid, m) })).filter(x => GUARD_REL.includes(x.r)).sort((a, b) => GUARD_REL.indexOf(a.r) - GUARD_REL.indexOf(b.r));
  return cand[0]?.m || left.filter(m => !kidOf(m))[0] || null;
}
export function kidOptions(run) {
  const K = run.after?.kidCase; if (!K) return [];
  const kid = run.members.find(m => m.id === K.kid), g = run.members.find(m => m.id === K.guardian);
  return [
    { id: 'with', label: `${J(g.name, '가', '이')} ${J(kid.name, '를', '을')} 안고 같이 내린다`, sub: `아이를 혼자 두지 않는다 · ${g.name}도 버스에서 내린다 — 둘은 함께 강 건너로 보내질 수 있다` },
    { id: 'stay', label: `내리지 않는다 — ${kid.name}의 이름을 부르지 않는다`, sub: `나머지가 산다 · ${J(kid.name, '는', '은')} 혼자 검문소에 남는다` },
  ];
}
export function chooseKid(run, id) {
  const A = run.after, K = A.kidCase;
  const kid = run.members.find(m => m.id === K.kid), g = run.members.find(m => m.id === K.guardian);
  const b = { id: 'kid', art: 'bus_checkpoint', title: '버스 문 앞', text: [], ok: false };
  if (id === 'with') {
    g.status = 'lost'; g.lostWhy = `${kid.name}${josa(kid.name, '와', '과')} 함께 버스에서 내렸다 — 둘은 함께 있다`; g.lostTurn = run.turn;
    b.text.push(`${J(g.name, '가', '이')} 일어섰다. 아무 말 없이 ${J(kid.name, '를', '을')} 받아 안고 버스에서 내렸다.`, `창밖에서 ${J(g.name, '는', '은')} 한 번도 뒤를 보지 않았다. ${kid.name}의 손이 ${g.name}의 목을 감고 있었다.`);
    line(run, { text: `${J(g.name, '는', '은')} ${J(kid.name, '를', '을')} 안고 같이 내렸다.`, d: far(run).map(m => chg(run, 'mor', -1, m)), why: '아이를 혼자 두지 않았다 — 대신 둘을 잃었다', tag: 'lost' });
    run.losses.push({ turn: run.turn, names: [g.name], where: `${J(kid.name, '를', '을')} 혼자 두지 않으려고 같이 버스에서 내렸다` });
    A.grief = { who: kid, names: [kid.name, g.name], next: 'done', where: 'bus' };
    run.flags.kidWith = { kid: kid.name, g: g.name };
  } else {
    b.text.push(`아무도 일어서지 않았다. 버스가 움직였다. ${J(kid.name, '는', '은')} 제복 옆에서 버스를 보고 있었다.`);
    A.grief = { who: kid, names: [kid.name], next: 'done', where: 'bus' };
    run.flags.kidAlone = kid.name;
  }
  b.basis = '결과를 바꾸는 선택이다 — 누구를 지키고 누구를 잃을지';
  A.beats.push(b);
  A.kidCase = null;
  A.passed = far(run).map(m => m.id);
  run.end = { kind: far(run).length ? 'arrived' : 'lost' };
  A.step = far(run).length ? 'grief' : 'done'; if (A.step === 'done') A.done = true;
  return b;
}

// ---------------- 멈춤: 잃은 직후, 다음 준비 전에 ----------------
// 결과를 바꾸지 못하는 작은 선택. 대가가 있고 엔딩에 남는다.
export function griefOptions(run) {
  const G = run.after.grief; if (!G) return [];
  const nm = G.names ? G.names.join(', ') : G.who.name;
  const ALL = far(run).length > 1 ? '모두' : (far(run)[0]?.name || '');
  if (G.where === 'far') return [
    { id: 'wait', label: `강 쪽을 향해 하룻밤 등불을 켜 둔다`, sub: `${ALL === '모두' ? '모두 사기 +1' : `사기 +1(${ALL})`} · 마을 사람들 눈에 띈다(버스 검문 위험 ▲)` },
    { id: 'pass', label: `${nm}의 이름을 한 번씩 불러 본다`, sub: `사기 −1(${ALL}) · 아무것도 바뀌지 않는다` },
    { id: 'empty', label: `${nm}의 자리를 비워 두고 정류장으로 간다`, sub: '사기 −1 · 버스표 한 장 몫을 접어 둔다' },
  ];
  if (G.where === 'room') return [
    { id: 'wait', label: '하루 더 그 집 근처에서 기다린다', sub: '모두 기력 −1 · 마을 사람들 눈에 띈다(버스 검문 위험 ▲)' },
    { id: 'pass', label: '그 집 앞을 한 번 더 지나간다', sub: '한 사람 기력 −1 · 문은 열리지 않을 것이다' },
    { id: 'empty', label: `${nm}의 자리를 비워 두고 정류장으로 간다`, sub: '사기 −1 · 버스표 한 장을 접어 주머니에 넣는다' },
  ];
  return [
    { id: 'wait', label: '다음 정류장에서 내려 되돌아가 본다', sub: '모두 기력 −1 · 아무것도 바꾸지 못한다' },
    { id: 'pass', label: '창에 이마를 대고 끝까지 본다', sub: '사기 −1' },
    { id: 'empty', label: `${nm}의 자리를 비워 둔 채 간다`, sub: '옆자리에 아무도 앉히지 않는다' },
  ];
}
export function chooseGrief(run, id) {
  const A = run.after, G = A.grief, ms = far(run);
  const nm = G.names ? G.names.join(', ') : G.who.name;
  const b = { id: 'grief', art: G.where === 'room' || G.where === 'far' ? 'cx_empty_place' : 'cx_bus_road', title: '멈춤', text: [], ok: true };
  if (G.where === 'far') {
    if (id === 'wait') { A.exposed = true; for (const m of ms) chg(run, 'mor', 1, m); b.text.push('창가에 작은 등불을 밤새 켜 두었다. 강 저편에서는 아무 불빛도 답하지 않았다.'); }
    else if (id === 'pass') { for (const m of ms) chg(run, 'mor', -1, m); b.text.push(`${nm}. 한 사람씩 낮게 불렀다. 대답은 없었다.`); }
    else { for (const m of ms) chg(run, 'mor', -1, m); b.text.push(`${nm}의 몫으로 지폐 한 장을 접어 주머니 깊이 넣었다.`); }
    run.afterGrief = { where: 'far', names: nm, choice: id, text: b.text[0] };
    (run.griefChoices = run.griefChoices || []).push({ turn: Math.max(0, run.turn - 1), far: true, text: `건너편에서 ${nm}의 소식을 듣고 — ${b.text[0].replace(/\.$/, '')}` });
    b.basis = '결과는 바뀌지 않는다 — 그래도 셈하지 않고 넘어갈 수는 없었다';
    A.beats.push(b); A.grief = null; A.step = A.continued ? 'prep' : 'arrive';
    return b;
  }
  if (id === 'wait') {
    for (const m of ms) chg(run, 'hp', -1, m);
    if (G.where === 'room') { A.exposed = true; b.text.push('하루를 더 그 골목 끝에서 보냈다. 문은 한 번도 열리지 않았다.', '저녁에 이웃 여자가 우리를 오래 보고 지나갔다.'); }
    else if (A.riderLeft) { const rd = ms.find(x => x.id === A.riderLeft.rider), hp = ms.find(x => x.id === A.riderLeft.helper); b.text.push(hp ? `다음 정류장에서 내렸다. ${J(hp.name, '는', '은')} ${J(rd.name, '를', '을')} 정류장 의자에 앉혀 두고 혼자 왔던 길을 되짚어 걸었다. 검문소 앞에는 아무도 없었다.` : `다음 정류장에서 내렸다. ${J(rd.name, '는', '은')} 정류장 의자에 앉아 해가 질 때까지 왔던 길 쪽만 보았다.`, hp ? `해가 질 무렵 돌아와 ${rd.name}의 팔을 어깨에 걸고, 마지막 버스에 올랐다.` : '마지막 버스가 왔을 때 차장이 내려와 팔을 받쳐 태워 주었다.'); }
    else b.text.push('다음 정류장에서 내려 왔던 길을 걸었다. 검문소 앞에는 아무도 없었다.', '해가 질 때까지 길가에 서 있다가, 마지막 버스를 탔다.');
  } else if (id === 'pass') {
    const m = [...ms].sort((a, b) => b.stats.str - a.stats.str)[0];
    if (G.where === 'room') { chg(run, 'hp', -1, m); b.text.push(`${J(m.name, '가', '이')} 혼자 그 집 앞을 한 번 더 지나갔다. 높은 창에 불이 꺼져 있었다.`); }
    else { for (const x of ms) chg(run, 'mor', -1, x); b.text.push('정류장이 점이 될 때까지 아무도 창에서 이마를 떼지 않았다.'); }
  } else {
    for (const x of ms) chg(run, 'mor', -1, x);
    b.text.push(G.where === 'room' ? `${nm}의 버스표 한 장을 접어 주머니에 넣었다. 아무도 그 표를 쓰자고 하지 않았다.` : `${nm}의 자리는 끝까지 비어 있었다. 아무도 그 자리에 짐을 올리지 않았다.`);
  }
  run.afterGrief = { where: G.where, names: nm, choice: id, text: b.text[0] };
  b.basis = '결과는 바뀌지 않는다 — 그래도 셈하지 않고 넘어갈 수는 없었다';
  A.beats.push(b);
  A.grief = null;
  if (G.next === 'done') { A.step = 'done'; A.done = true; } else A.step = G.next;
  return b;
}
