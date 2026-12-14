// 턴·명령·해결·로그. DOM 없음. 모든 수치 변화는 이유 한 줄과 함께 보고서(run.cur)에 남는다.
import { mulberry32, pick, shuffle, clamp, MONTHS, LAST_TURN, REGIONS, POSTS, FEATURES, PRESETS, PEOPLE, ITEMS, TRAITS, HAZARD, isYoung, isElder, ageOf } from './data.js';
import { makeRules, makeNights, observe, informativeNight, ruleHint, nightLabel, trueState, STATE_WORD } from './rules.js';
import { makePeople, meet, rumorClue, giftReady, GIFTS } from './people.js';
import { setup, payoff } from './callbacks.js';
import { pickEvent, EVENTS } from './events.js';
import { josa } from './josa.js';
import { griefLine, mostAttached } from './loss.js';
import { LODGING, lodgingName, hereWhy, hostOf, knowers } from './knowledge.js';
import { snapMonth, hazardTrue, hazWord } from './risk.js';

export const J = (w, a, b) => w + josa(w, a, b);

export function newRun(presetId, seed = (Math.random() * 1e9) | 0) {
  const rng = mulberry32(seed);
  const P = PRESETS.find(p => p.id === presetId) || PRESETS[0];
  const rules = makeRules(rng);
  const { people, informants } = makePeople(rng, P);
  const run = {
    seed, preset: P.id, group: P.name, turn: 0, rng,
    members: P.members.map(m => ({ ...m, stats: { ...m.stats }, traits: [...m.traits], hp: 5, mor: 4, loc: 'home', status: 'ok', cmd: null, arg: null, hp0: 0 })),
    money: P.money, food: P.food, items: { coat: 1, cloth: 0, pole: 0, rope: 0 },
    watch: { home: 1, river: 2, far: 2 }, trust: 3,
    rules, nights: [], records: [], rumors: [], people, informants,
    hyp: { gap: { f: null, p: null, pins: [] }, cairn: { p: null, f: null, pins: [] }, surge: { f: null, p: null, pins: [] }, dog: { p: null, f: null, pins: [] } },
    flags: {}, cb: {}, reports: [], timeline: [], cur: null, pendingEvent: null, eventQueue: [], iceInfo: {},
    plan: null, crossings: [], crossedTurn: null, end: null, recSeq: 1, hinted: {}, seenEvents: [], pass: false,
    stats: { observes: 0, contacts: 0, commands: 0 },
  };
  run.moonBase = rng() * 29.53;
  // 숨은 길: 물안 사람 둘 중 한 명에게서만 들을 수 있다(누구인지는 판마다). 둘 다 밀고자인 판은 없다 — 가려서 물어야 한다.
  { const river = ['han', 'sunduk', 'ferry', 'guard', 'oki']; let hs; do { hs = shuffle(rng, river).slice(0, 2); } while (hs.every(h => informants.includes(h))); run.keyPath = { post: Math.floor(rng() * 3), holders: hs }; }
  // 교대 체계 변경(12월): 새 순찰 시간은 관찰로 알 수 없다 — 물안 사람에게 들어야 한다(밀고자는 거짓 시간을 준다)
  { const T = ['자정 넘어 한 번, 새벽 네 시에 한 번', '열한 시에 한 번, 새벽 두 시에 한 번', '자정에 한 번, 새벽 세 시 반에 한 번', '열 시 반에 한 번, 새벽 한 시에 한 번']; const s = shuffle(rng, T); run.patrol = { turn: 2, truth: s[0], lie: s[1] }; }
  for (let t = 0; t <= LAST_TURN; t++) run.nights.push(makeNights(rng, t, rules, run.moonBase));
  run.cur = newReport(run);
  snapMonth(run);
  return run;
}

function newReport(run) { return { turn: run.turn, lines: [], news: [], event: null, eventResult: [], crossing: null }; }

export const alive = run => run.members.filter(m => m.status === 'ok');
// 인물의 단일 진실 상태(위치 모델): 문장·사건 슬롯은 이 상태로만 채운다(consistency가 대조).
// where: home(솔골)|river(물안)|far(건너편) · lodging: 물안 숙소 또는 스스로 남은 집 · status: ok|stayed(스스로 남음)|lost(잡힘·불려 감·내려짐)
// carriedBy: 업어 주는 사람(건너는 밤) · order: 이달 받은 명령(숨기·쉬기면 장터 장면에 나오지 않는다)
export function personState(run, m) {
  const tl = run.timeline[run.timeline.length - 1];
  return { where: m.status === 'stayed' ? (m.stayAt || 'river') : m.loc, lodging: m.status === 'stayed' ? '장터 뒤 과부댁 부엌방' : m.loc === 'river' ? (LODGING[run.flags.lodging]?.name || '갈대밭 움막') : null, status: m.status, carriedBy: null, order: tl && tl.turn === run.turn ? (tl.cmds.find(c => c.who === m.name)?.cmd || 'rest') : (m.cmd || null) };
}
export const at = (run, loc) => alive(run).filter(m => m.loc === loc);
export const memberById = (run, id) => run.members.find(m => m.id === id);
export const month = run => MONTHS[Math.min(run.turn, LAST_TURN)];
export const monthName = t => `${MONTHS[Math.min(t, LAST_TURN)].num}월`;

// ---------- 누가 무엇을 들었나(정보의 주인) ----------
// 콜백·도움의 수혜자는 그 일을 겪었거나 같은 곳에서 전해 들은 사람만. 같은 곳에 있는 무리끼리는 달 끝에 퍼진다(건너편 ↔ 이쪽은 안 퍼진다).
export function learn(run, key, ids) { const o = (run.info = run.info || {})[key] = run.info[key] || []; for (const id of ids) if (!o.includes(id)) o.push(id); }
export const knowsInfo = (run, key, ms) => !!run.info?.[key] && ms.some(m => run.info[key].includes(m.id));
function spreadInfo(run) { for (const o of Object.values(run.info || {})) { const locs = new Set(run.members.filter(m => o.includes(m.id) && m.status === 'ok').map(m => m.loc)); for (const m of alive(run)) if (locs.has(m.loc) && !o.includes(m.id)) o.push(m.id); } }
// ---------- 변화 기록 ----------
const LABEL = { money: '돈', food: '식량', trust: '신뢰' };
export function chg(run, key, amt, who = null) {
  if (!amt) return null;
  let label, b;
  // 실제로 바뀐 만큼만 적는다(이미 0인 감시에 −1을 찍지 않는다)
  if (key === 'money') { b = run.money; run.money = Math.max(0, run.money + amt); amt = run.money - b; label = '돈'; }
  else if (key === 'food') { b = run.food; run.food = Math.max(0, run.food + amt); amt = run.food - b; label = '식량'; }
  else if (key === 'trust') { b = run.trust; run.trust = clamp(run.trust + amt, 0, 5); amt = run.trust - b; label = '신뢰'; }
  else if (key.startsWith('watch.')) {
    const r = key.slice(6);
    b = run.watch[r]; run.watch[r] = clamp(run.watch[r] + amt, 0, 10); amt = run.watch[r] - b; label = `감시의 눈(${REGIONS[r].name})`;
  }
  else if (key.startsWith('item.')) { const i = key.slice(5); b = run.items[i] || 0; run.items[i] = Math.max(0, b + amt); amt = run.items[i] - b; label = ITEMS[i].name; }
  else if (key === 'hp' || key === 'mor') {
    const m = who; if (!m) return null;
    const before = m[key];
    m[key] = clamp(m[key] + amt, 0, 5);
    amt = m[key] - before; if (!amt) return null;
    label = `${m.name} ${key === 'hp' ? '기력' : '사기'}`;
  }
  if (!amt) return null;
  return { key, label, amt };
}
// 한 줄: who(구성원 or null), text(무슨 일), d(변화 배열), why(이유)
export function line(run, { who = null, text, d = [], why = '', tag = '' }) {
  const L = { who: who ? who.name : null, art: who ? who.art : null, text, d: d.filter(Boolean), why, tag };
  // 같은 달 같은 사람의 같은 문장은 한 번만(겹친 상실 등)
  const dup = run.cur.lines.find(x => x.who === L.who && x.text === L.text);
  if (dup) { dup.d.push(...L.d); return dup; }
  run.cur.lines.push(L);
  return L;
}
export function news(run, item) { run.cur.news.push(item); }

// ---------- 명령 목록 ----------
function wageOf(run, m, smuggle = false) {
  let w = REGIONS[m.loc].wage + (m.stats.hand >= 4 ? 1 : 0) + (m.stats.hand <= 1 ? -1 : 0);
  if (m.loc !== 'far') w += month(run).wage;
  if (m.traits.includes('elder')) w -= 1;
  if (smuggle) w = 4 + (m.traits.includes('strong') ? 1 : 0);
  if (m.mor <= 1) w -= 1;
  return Math.max(1, w);
}
export function prepCost(m, item, run = null) {
  const I = ITEMS[item];
  if (item === 'pole' && m.stats.hand >= I.handFree) return 0;
  // 물안 장터에 아는 사람이 하나도 없으면 식량·물자를 비싸게 산다(사람을 만나야 싸게 구한다)
  const stranger = run && m.loc === 'river' && !knowsLocal(run) ? 1 : 0;
  return Math.max(0, I.cost - (m.stats.hand >= 4 ? 1 : 0)) + (item === 'food' || item === 'coat' ? stranger : 0);
}
// 물안에 아는 사람(만난 적 있는 사람)이 있는가
export const knowsLocal = run => ['han', 'sunduk', 'ferry', 'guard', 'oki'].some(p => run.people[p].met > 0);

// 쉬기 회복량(설명과 실제가 같은 함수): 한겨울 움막 +1, 따뜻한 숙소(여관·헛간·어부 창고)·솔골 집 +2, 땔감을 뺏긴 솔골 집 한겨울 +1
export function restGain(run, m) {
  const cold = month(run).cold;
  if (m.hp <= 0) { const n = alive(run).filter(x => x !== m && x.loc === m.loc && x.cmd !== 'cross').length; return { hp: 2, note: n >= 2 ? '(쓰러진 사람은 가운데 눕혀 모두가 감쌌다)' : n === 1 ? '(곁의 한 사람이 밤새 감쌌다)' : '(혼자 이불을 둘러쓰고 버텼다)' }; }
  if (!cold) return { hp: 2, note: '' };
  if (m.loc === 'river') { const L = run.flags.lodging || 'reed'; return L === 'reed' ? { hp: 1, note: '(한겨울 움막 — 따뜻한 숙소면 +2)' } : { hp: 2, note: `(${LODGING[L].name} — 따뜻하다)` }; }
  if (m.loc === 'home' && run.flags.firewood === 'gave') return { hp: 1, note: '(땔감을 내줘서 집이 춥다)' };
  return { hp: 2, note: '' };
}
// 건너편에서 기다리는 사람 카드 문구(남은 사람이 있을 때만 '기다린다')
export function farNote(run) {
  const behind = alive(run).filter(m => m.loc !== 'far');
  return behind.length ? `강을 건넜다. 건너편에서 숨어 ${behind.map(m => m.name).join(', ')}${josa(behind[behind.length - 1].name, '를', '을')} 기다린다 — 명령 없음. 모두 건너거나 6월이 끝나면 버스 검문으로 간다. 버스표(11살 이상 1장)·현지 옷(1벌)에 돈이 든다.` : (() => { const st = run.members.filter(m => m.status === 'stayed'); const gone = run.members.filter(m => m.status !== 'ok' && m.status !== 'stayed'); return st.length || gone.length ? `강을 건넜다. 더 건너올 사람이 없다${st.length ? ` — ${st.map(m => m.name).join(', ')}${josa(st[st.length - 1].name, '는', '은')} ${st[0].stayAt === 'home' ? '솔골' : '물안'}에 남았다` : ''}. 이제 버스 검문만 남았다. 버스표(11살 이상 1장)·현지 옷(1벌)에 돈이 든다.` : '강을 건넜다. 남은 사람 없이 모두 건넜다 — 이제 버스 검문만 남았다. 버스표(11살 이상 1장)·현지 옷(1벌)에 돈이 든다.'; })();
}
export function commandsFor(run, m) {
  const out = [];
  const loc = m.loc;
  const child = m.traits.includes('child');
  if (m.loc === 'far') return [];
  const RG = restGain(run, m);
  if (m.hp <= 0) return [{ id: 'rest', label: '숨기·쉬기', sub: `기력이 바닥났다 — 쉬어야 한다 · 기력 +${RG.hp}${RG.note} · 식량이 모자라면 −1` }];
  if (m.griefTurn === run.turn) return [{ id: 'rest', label: '기다린다', sub: `${(m.griefFor || run.flags.lossNames || []).join(', ')}의 소식을 기다린다 — 이달은 다른 명령을 받지 않는다 · 기력 +${RG.hp}${RG.note}` }];
  const small = child && ageOf(m) <= 10; // 10살 이하 아이는 관찰·소문 명령이 없다(숨어 지낸다)
  if (loc === 'river' && !small) out.push({ id: 'observe', label: '강가 관찰', needs: 'night', sub: (() => { const e = m.stats.eye + (m.traits.includes('bright') ? 1 : 0); return `밤 하나를 지켜본다 · 초소 ${e >= 3 ? '셋 다' : '둘'} · 감시 ${e >= 4 ? '+0' : e === 3 ? '+0 (보름이면 +1)' : '+1'}`; })() });
  if (!small) out.push({ id: 'rumor', label: '소문 듣기', sub: loc === 'river' ? '규칙 실마리 또는 사람 단서 (헛소문 섞임)' : loc === 'far' ? '다음 고비(버스 검문) 이야기' : '강가 사정 · 이웃 이야기' });
  const carried = m.traits.includes('carried');
  if (!child && !carried) out.push({ id: 'work', label: '일', sub: `돈 +${wageOf(run, m)}${m.stats.hand >= 4 ? '(손재주 +1)' : m.stats.hand <= 1 ? '(손재주 −1)' : ''}${m.loc !== 'far' && month(run).wage > 0 ? '(수확철 +1)' : ''}${loc === 'home' ? '' : ' · 감시 +1'}${month(run).cold ? ' · 기력 −1(바깥일)' : ''}` });
  if (loc === 'river' && !child && !m.traits.includes('elder')) out.push({ id: 'smuggle', label: '밀수 짐 나르기', sub: `돈 +${wageOf(run, m, true)} · 감시 +2` });
  if (loc !== 'far' && !child && !carried) out.push({ id: 'prepare', label: '준비', needs: 'item', sub: '물자 하나 (솜옷·흰 천·장대·밧줄·식량) · 건너기에는 다음 달부터 쓴다(건너는 밤은 이달 초 물자로 셈한다)' });
  if (REGIONS[loc].contacts.length && !child) out.push({ id: 'contact', label: '접촉', needs: 'person', sub: `${talkative(m) ? '한 달에 두 사람(말주변) 또는 한 사람에게 단서 둘' : '한 사람 · 단서 하나'} · 만나면 그 사람이 우리 거처를 안다(날은 모른다) · 부탁·흥정 · 수첩에서 '의심'으로 표시한 사람에게 거짓 날짜${loc === 'river' ? ' · 어부를 만나면 다음 달·그다음 달 얼음 상태를 안다' : ''}` });
  out.push({ id: 'rest', label: '숨기·쉬기', sub: `기력 +${RG.hp}${RG.note} · 사기 +1 · 감시 −1(숨기·헛간으로 내려가는 감시는 한 달에 −1까지)${small ? ` · ${ageOf(m)}살 아이는 관찰·소문·일을 맡기지 않는다 — 어른 곁에 숨어 지낸다` : ''}` });
  if (loc === 'home') out.push({ id: 'move', label: '물안으로 이동', sub: (m.traits.includes('carried') ? '업어 줄 사람(체력 4 이상)이 같은 달에 가거나 이미 물안에 있어야 한다(검문소에서 마중해 업는다) · ' : '') + (run.pass ? '통행증 — 검문소 감시 +0' : '강가 마을로 · 이번 달 도착하는 무리 전체 감시(물안) +1') + ' · 이동한 달엔 건너기 명단에 들 수 없다(다음 달부터) · 물안에 낯선 얼굴(13살 이상) 셋 이상이면 매달 감시 +1' });
  return out;
}

// 구성원을 잃었을 때: 남은 사람마다 반응 한 줄, 가장 가까운 사람은 다음 달 명령을 받지 않는다(기다린다)
export function registerLoss(run, lost, where, witnesses = null) {
  if (!lost.length) return;
  // 같은 달에 두 번 잃으면 이름을 모은다("동이가 없는 첫 밤"에 기철이 빠지지 않게)
  const prev = run.flags.lossTurn === run.turn ? (run.flags.lossNames || []) : [];
  run.flags.lossTurn = run.turn;
  run.flags.lossNames = [...new Set([...prev, ...lost.map(m => m.name)])];
  run.losses = run.losses || [];
  run.losses.push({ turn: run.turn, names: lost.map(m => m.name), where });
  const surv = alive(run);
  if (!surv.length) return;
  // 가장 크게 흔들리는 사람은 잃은 곳에 함께 있던 사람 중에서(멀리 있던 사람이 '그 자리를 다시 지나가지' 않게)
  // 잃은 곳에 있던 사람만 장면 문장을 받는다(건너편에 먼저 간 사람은 이 밤을 모른다 — 나중에 소식으로)
  const lostLoc = lost[0].loc;
  const near = surv.filter(s => s.loc === lostLoc);
  const g = mostAttached(run, near.length ? near : surv, lost);
  const names = lost.map(m => m.name).join(', ');
  near.forEach((s, i) => {
    const already = run.cur.lines.some(l => l.tag === 'grief' && l.who === s.name);
    const ctx = { present: near.length - 1, witness: !!(witnesses && witnesses.includes(s.id)) };
    line(run, { who: s, text: already ? `${J(s.name, '는', '은')} 이제 아무 말도 하지 않았다.` : griefLine(run, s, lost, i, ctx), d: [chg(run, 'mor', s === g ? -2 : -1, s)], why: i === 0 ? `${names}${josa(lost[lost.length - 1].name, '는', '은')} 돌아오지 않았다 — ${where}` : '', tag: 'grief' });
  });
  const away = surv.filter(s => s.loc !== lostLoc);
  if (away.length) { (run.pendingNews = run.pendingNews || []).push({ to: away.map(s => s.id), names, turn: run.turn }); line(run, { text: `${away.map(s => s.name).join(', ')}${josa(away[away.length - 1].name, '는', '은')} ${REGIONS[away[0].loc].name}에서 밤새 기다렸다. 아무도 오지 않았다 — 무슨 일인지는 아직 모른다.`, d: away.map(s => chg(run, 'mor', -1, s)), why: '소식은 나중에, 말 없이 닿는다', tag: 'grief' }); }
  g.griefTurn = run.turn + 1;
  g.griefFor = [...run.flags.lossNames];
  run.flags.griever = g.id;
}

export function setCommand(run, mid, cmd, arg = null) {
  const m = memberById(run, mid);
  if (!m || m.status !== 'ok') return;
  if (run.plan && run.plan.who.includes(mid) && cmd !== 'cross') run.plan.who = run.plan.who.filter(x => x !== mid);
  m.cmd = cmd; m.arg = arg;
}

// ---------- 달 시작 사건(이달 초 일은 보고 전에) ----------
// 처음 떠나는 달: '떠나던 밤'을 명령 해결 전에 보여 준다(보고 뒤에 '이달 초' 사건이 나오던 순서 문제)
export function preMonthEvent(run) {
  if (run.flags.firstMoveTurn != null || run.flags.leaveDone) return null;
  if (!alive(run).some(m => m.loc === 'home' && m.cmd === 'move')) return null;
  run.flags.firstMoveTurn = run.turn; run.flags.leavePre = run.turn;
  run.cur = newReport(run); run.cur.pre = true;
  run.seenEvents.push('leave'); run.pendingEvent = 'leave'; run.eventQueue = [];
  return EVENTS.leave;
}
// ---------- 월말 해결 ----------
export function endMonth(run) {
  const t = run.turn;
  const pre = run.cur && run.cur.pre && run.cur.turn === t ? run.cur : null;
  run.cur = pre || newReport(run); run.cur.pre = false;
  // 건너편에 닿은 사람은 숨어서 기다린다(명령·식량 없음). 남은 사람이 모두 건너거나 6월이 끝나면 '건넌 뒤' 장면으로.
  const acts = alive(run).filter(m => m.loc !== 'far').map(m => ({ m, cmd: m.cmd || 'rest', arg: m.arg }));
  const tl = { turn: t, cmds: acts.map(a => ({ who: a.m.name, cmd: a.cmd, arg: a.arg })), results: [], events: run.preEvents || [] };
  run.preEvents = null;
  run.stats.commands += acts.length;
  // 업혀야 하는 사람은 업어 줄 사람(체력 4 이상)이 같은 달에 가거나 이미 물안에 있어야 이동한다
  const strongThere = m => m.stats.str >= 4 && (m.loc === 'river' || acts.some(a => a.m === m && a.cmd === 'move'));
  for (const a of acts) if (a.cmd === 'move' && a.m.traits.includes('carried') && !alive(run).some(x => x !== a.m && strongThere(x))) {
    a.cmd = 'rest'; a.blocked = true;
    line(run, { who: a.m, text: `${J(a.m.name, '는', '은')} 떠나지 못했다.`, why: '업어 줄 사람(체력 4 이상)이 같은 달에 가지 않았다 — 대신 쉬었다' });
  }
  // 1) 명령
  for (const a of acts) if (a.cmd !== 'cross') resolve(run, a.m, a.cmd, a.arg);
  // 관찰은 쌓인다: 강가를 지켜본 밤이 넷째·일곱째·열째…가 될 때마다 갈대밭의 그림자가 눈에 띈다(눈썰미와 상관없이 감시 +1)
  const o1 = run.stats.observes, o0 = o1 - acts.filter(a => a.cmd === 'observe').length;
  if (Math.floor(o1 / 3) > Math.floor(o0 / 3)) line(run, { text: '강가 갈대밭에 같은 그림자가 자주 보인다는 말이 돈다.', d: [chg(run, 'watch.river', 1)], why: `지금까지 관찰 ${o1}번 — 셋째·여섯째·아홉째 관찰마다 눈썰미와 상관없이 감시 +1` });
  if (acts.some(a => a.cmd === 'move') && !at(run, 'home').length && run.flags.leftHomeTurn == null) run.flags.leftHomeTurn = t;
  run.timeline.push(tl);
  return run.cur;
}
// 2) 건너기는 그 달 안의 한 밤 — endMonth 다음, closeMonth 전에 진행한다(crossing.js)
// 3) 월말 정리: 유지비(식량·추위) → 지역 감시
export function closeMonth(run) {
  run.cur.lodging = run.flags.lodging || 'reed';
  upkeep(run);
  drift(run);
  spreadInfo(run);
  const tl = run.timeline[run.timeline.length - 1];
  if (tl) tl.results = run.cur.lines.map(l => l.text);
  for (const m of alive(run)) { m.cmd = null; m.arg = null; }
  return run.cur;
}

function resolve(run, m, cmd, arg) {
  const rng = run.rng;
  const loc = m.loc;
  if (cmd === 'rest') {
    const RG = restGain(run, m);
    const dh = chg(run, 'hp', RG.hp, m);
    // 가만히 있어서 내려가는 감시는 지역마다 한 달에 −1까지(숨기·헛간을 다 합쳐서) — 매달 −3으로 감시를 지우던 문제
    run.cur.calm = run.cur.calm || {};
    const dw = run.cur.calm[loc] ? null : chg(run, `watch.${loc}`, -1);
    if (dw) run.cur.calm[loc] = true;
    line(run, { who: m, text: `${J(m.name, '는', '은')} ${loc === 'river' ? lodgingName(run) : REGIONS[loc].hide}에서 숨죽여 지냈다.`, d: [dh, chg(run, 'mor', 1, m), dw], why: [RG.note && dh ? `쉬어서 기력 +${dh.amt}${dh.amt < RG.hp ? '(최대 5)' : ''}${RG.note}` : '', dw ? '움직이지 않으면 사람들 눈에서 멀어진다(가만히 있어 내려가는 감시는 달에 −1까지)' : ''].filter(Boolean).join(' · ') });
    m.restedThisMonth = true;
  } else if (cmd === 'work' || cmd === 'smuggle') {
    const smug = cmd === 'smuggle';
    const w = wageOf(run, m, smug);
    const d = [chg(run, 'money', w)];
    let why = smug ? '밀수 짐은 값이 좋다 — 대신 초소 사람들 눈에 든다' : `${REGIONS[loc].name} 임금 ${REGIONS[loc].wage}` + (m.stats.hand >= 4 ? ' + 손재주' : '') + (loc !== 'far' && month(run).wage > 0 ? ' + 수확철' : loc !== 'far' && month(run).wage < 0 ? ' − 겨울 일거리 적음' : '') + (m.traits.includes('elder') ? ' − 노인' : '') + (m.mor <= 1 ? ' − 사기 낮음' : '');
    if (loc !== 'home') { d.push(chg(run, `watch.${loc}`, smug ? 2 : 1)); why += ' · 얼굴이 알려졌다'; }
    if (month(run).cold) d.push(chg(run, 'hp', -1, m));
    const places = { home: '협동농장', river: smug ? '강가 창고' : '장터', far: '벽돌 공장' };
    line(run, { who: m, text: `${J(m.name, '가', '이')} ${places[loc]}에서 일했다.`, d, why });
  } else if (cmd === 'prepare') {
    const item = arg || 'coat';
    const cost = prepCost(m, item, run);
    if (run.money < cost) { line(run, { who: m, text: `${J(m.name, '는', '은')} ${J(item === 'food' ? '식량' : ITEMS[item].name, '를', '을')} 구하지 못했다.`, why: `돈이 모자랐다(필요 ${cost})` }); return; }
    const d = [chg(run, 'money', -cost)];
    if (item === 'food') d.push(chg(run, 'food', 3)); else d.push(chg(run, `item.${item}`, 1));
    const how = { pole: cost === 0 ? '버드나무를 베어 장대를 깎았다' : '장터에서 장대를 샀다', coat: '헌 솜을 모아 솜옷을 누볐다', cloth: '흰 홑이불을 뜯어 흰 천을 만들었다', rope: '새끼를 꼬고 헌 밧줄을 이어 밧줄을 만들었다', food: '옥수수 가루를 샀다' }[item];
    const dear = m.loc === 'river' && !knowsLocal(run) && (item === 'food' || item === 'coat') ? ' · 물안에 아는 사람이 없어 비싸게 샀다(+1)' : '';
    line(run, { who: m, text: `${J(m.name, '가', '이')} ${how}.`, d, why: (cost === 0 ? '손재주 — 돈 들이지 않고' : m.stats.hand >= 4 ? `손재주 — 값 −1 (${cost})` : `값 ${cost}`) + dear });
    if (item !== 'food') { setup(run, 'gear_' + item, `${m.name}의 ${ITEMS[item].name}`); if (item === 'pole' && !run.cb.gear_pole?.payText) run.flags.poleBy = m.id; }
  } else if (cmd === 'observe') observeCmd(run, m, arg);
  else if (cmd === 'rumor') rumorCmd(run, m);
  else if (cmd === 'contact') contactCmd(run, m, arg);
  else if (cmd === 'move') {
    m.loc = 'river'; m.arrivedTurn = run.turn;
    if (run.flags.firstMoveTurn == null) run.flags.firstMoveTurn = run.turn;
  // 어른 없이 혼자 움직이는 아이(13살 이하)는 검문소에서 눈에 띈다
  if (isYoung(m) && !run.pass && !alive(run).some(x => x !== m && !isYoung(x) && x.cmd === 'move')) line(run, { who: m, text: `${J(m.name, '는', '은')} 혼자 검문소 줄에 섰다. 어른 없이 선 아이를 경비가 오래 보았다. ${J(m.name, '는', '은')} 일러 둔 대로 \"이모 집에 가요\"만 되풀이했다.`, d: [chg(run, 'watch.river', 1)], why: '어른 없이 움직이는 아이는 눈에 띈다 — 검문소에서 감시 +1' });
    if (run.flags.firstArriveTurn == null) { run.flags.firstArriveTurn = run.turn; const K = run.keyPath, tx = `"${POSTS[K.post].name} 둑 아래 갈대 수로로 들어가는 숨은 길이 있대. 그 길을 아는 건 ${PEOPLE[K.holders[0]].name} 아니면 ${PEOPLE[K.holders[1]].name}뿐이라더라." — 검문소 앞 짐꾼`; news(run, { kind: 'rumor', text: tx }); run.rumors.push({ turn: run.turn, text: tx, kind: 'public' }); }
    if (!run.pass) run.arrivals = (run.arrivals || 0) + 1;
    const carrierM = m.traits.includes('carried') ? run.members.filter(x => x !== m && x.status === 'ok' && x.stats.str >= 4 && (x.loc === 'river' || x.cmd === 'move')).sort((a, b) => b.stats.str - a.stats.str)[0] : null;
    line(run, { who: m, text: carrierM ? `${J(m.name, '가', '이')} 물안에 닿았다 — 검문소 앞에서 ${J(carrierM.name, '가', '이')} 업어 들였다.` : `${J(m.name, '가', '이')} 물안에 닿았다.`, why: run.pass ? '통행증이 있어 검문소를 그냥 지났다' : (carrierM ? '업혀야 하는 사람은 업어 줄 사람(체력 4 이상)이 있어야 옮길 수 있다' : '') });
    if (run.pass) payoff(run, 'chief', '정 반장의 통행증으로 검문소를 그냥 지났다');
    const left = at(run, 'home').filter(x => x.cmd !== 'move');
    if (left.length && !run.flags.firstLeft) { run.flags.firstLeft = m.name; setup(run, 'first', `${J(m.name, '가', '이')} 먼저 물안으로 갔다`); }
  }
}

function observeCmd(run, m, nightIdx) {
  const nights = run.nights[run.turn];
  const ni = nightIdx == null ? informativeNight(run.records, nights, run.rules.kinds) : nightIdx;
  const rec = observe(run.rng, run.rules, run.turn, ni, nights[ni], m, run.recSeq++);
  run.records.push(rec);
  run.stats.observes++;
  const eye = m.stats.eye + (m.traits.includes('bright') ? 1 : 0);
  const spotted = eye <= 2 || (eye === 3 && nights[ni].moon);
  const d = [spotted ? chg(run, 'watch.river', 1) : null];
  const seen = Object.entries(rec.posts).map(([p, s]) => `${POSTS[p].name} ${STATE_WORD[s]}`).join(' / ');
  line(run, { who: m, text: `${J(m.name, '가', '이')} ${J(nightLabel(run.turn, nights[ni]), '를', '을')} 갈대 속에서 지켜봤다.`, d, why: spotted ? (eye <= 2 ? '눈썰미 2 이하 — 갈대 밖으로 머리를 내밀었다' : '보름 순찰조가 둑을 지나갔다') : '눈썰미가 좋아 들키지 않았다', tag: 'record' });
  news(run, { kind: 'record', id: rec.id, text: `관찰 기록 #${rec.id}: ${seen}`, rel: rec.rel, moon: rec.moon });
}

const HOME_RUMORS = [
  { key: 'moon', text: '"보름엔 순찰조가 둑을 걸어 다닌다더라." — 우물가 이야기', public: true },
  { key: 'slush', text: '"십일월 살얼음은 개도 안 받친다." — 대장간 노인', public: true },
  { key: 'stranger', text: '"물안에선 낯선 얼굴이 사흘이면 소문난다. 장터에 오래 서 있지 마라." — 장사꾼', public: true },
  { key: 'gear', text: '"얼음 갈라지면 장대를 가로로 걸쳐라. 장대가 사람을 살린다." — 소달구지꾼', public: true },
];
function rumorCmd(run, m) {
  const rng = run.rng;
  const extra = m.traits.includes('accent') || m.stats.talk >= 4;
  const tries = extra ? 2 : 1;
  for (let k = 0; k < tries; k++) {
    if (m.loc === 'home') {
      // 같은 소문은 두 번 나오지 않는다(들은 건 다 들었으면 '새로 들은 이야기는 없었다')
      const r = HOME_RUMORS.find(h => !run.hinted[h.key]);
      if (r && rng() < 0.65) { run.hinted[r.key] = true; run.rumors.push({ turn: run.turn, text: r.text, kind: 'public' }); news(run, { kind: 'rumor', text: r.text }); }
      else { const c = rumorClue(run, rng); if (c && PEOPLE[c.pid].region === 'home') news(run, { kind: 'clue', pid: c.pid, text: `${PEOPLE[c.pid].name}: ${c.clue.text}` }); else if (r) { run.hinted[r.key] = true; run.rumors.push({ turn: run.turn, text: r.text, kind: 'public' }); news(run, { kind: 'rumor', text: r.text }); } else news(run, { kind: 'rumor', text: '새로 들은 이야기는 없었다.' }); }
    } else if (m.loc === 'river') {
      const r = rng();
      if (r < 0.45) {
        const kinds = run.rules.kinds.filter(x => !run.hinted[x]);
        if (!kinds.length) { const c = rumorClue(run, rng); if (c) news(run, { kind: 'clue', pid: c.pid, text: `${PEOPLE[c.pid].name}에 대한 소문: ${c.clue.text}` }); else news(run, { kind: 'rumor', text: '새로 들은 이야기는 없었다.' }); continue; }
        const kind = pick(rng, kinds);
        run.hinted[kind] = true;
        const innocents = ['han', 'sunduk', 'ferry', 'guard', 'oki'].filter(p => !run.people[p].informant);
        const src = rng() < 0.5 && innocents.length ? PEOPLE[pick(rng, innocents)].name : '장터 사람들';
        const text = `"${ruleHint(rng, run.rules, kind)}" — ${src}`;
        run.rumors.push({ turn: run.turn, text, kind: 'hint', rule: kind, true: true });
        news(run, { kind: 'rumor', text });
      } else if (r < 0.75) {
        const c = rumorClue(run, rng);
        if (c) news(run, { kind: 'clue', pid: c.pid, text: `${PEOPLE[c.pid].name}에 대한 소문: ${c.clue.text}` });
        else news(run, { kind: 'rumor', text: '새로 들은 이야기는 없었다.' });
      } else {
        // 헛소문 — 밀고자가 퍼뜨린 경우가 많다
        const infRiver = run.informants.filter(p => PEOPLE[p].region === 'river');
        const fromInf = infRiver.length && rng() < 0.7;
        if (rng() < 0.25) { const tx = '"도시로 가는 첫차는 붐벼서 검문이 짧다더라." — 장터 사람들'; run.flags.busTip = true; learn(run, 'busTip', [m.id]); news(run, { kind: 'rumor', text: tx }); if (!run.rumors.some(x => x.text === tx)) run.rumors.push({ turn: run.turn, text: tx, kind: 'public' }); continue; }
        const fs = Object.keys(FEATURES).filter(f => f !== run.rules.gap?.f);
        const ps = [0, 1, 2].filter(p => p !== run.rules.gap?.p);
        const f = pick(rng, fs), p = pick(rng, ps);
        const src = fromInf ? PEOPLE[pick(rng, infRiver)].name : '장터 사람들';
        const text = `"${FEATURES[f].name}엔 ${POSTS[p].name}(${POSTS[p].place})가 빈대." — ${src}`;
        run.rumors.push({ turn: run.turn, text, kind: 'hint', rule: 'gap', true: false, f, p, from: fromInf ? src : null });
        news(run, { kind: 'rumor', text });
      }
    } else {
      const lines = ['"도시로 가는 버스엔 중간에 사람이 올라탄다. 눈 뜬 사람에게 말을 건다."', '"첫차는 붐벼서 검문이 짧다더라."', '"말투가 다르면 말하지 마라. 고개만 끄덕여."'];
      const tx = lines[(run.turn + k) % lines.length];
      run.flags.busTip = true; learn(run, 'busTip', [m.id]);
      news(run, { kind: 'rumor', text: tx });
      if (!run.rumors.some(x => x.text === tx)) run.rumors.push({ turn: run.turn, text: tx, kind: 'public' });
    }
  }
  line(run, { who: m, text: `${J(m.name, '가', '이')} ${m.loc === 'river' ? '장터 국숫집' : m.loc === 'home' ? '우물가' : '공장 식당'}에서 귀를 열어 두었다.`, why: extra ? `${m.traits.includes('accent') ? '방언이 안 나와' : '말주변이 좋아'} 이야기 둘` : '', tag: 'rumor' });
}

export const talkative = m => m.stats.talk >= 4 || m.traits.includes('accent');
function contactCmd(run, m, arg) {
  const pid = arg?.pid || arg;
  const req = arg?.req || null;
  const pid2 = talkative(m) && arg?.pid2 && arg.pid2 !== pid ? arg.pid2 : null;
  for (const [k, id] of [[0, pid], [1, pid2]]) {
    if (!id) continue;
    const P = PEOPLE[id];
    const p = run.people[id];
    run.stats.contacts++;
    const got = meet(run, id, m, pid2 ? 1 : null);
    const d = [];
    let why = '';
    for (const c of got) news(run, { kind: 'clue', pid: id, text: `${P.name}: ${c.text}` });
    if (P.region === 'river' && m.stats.calm <= 1) { d.push(chg(run, 'watch.river', 1)); why = '침착하지 못해 말이 길어졌다'; }
    if (k === 0 && arg?.decoy) {
      p.decoy = run.turn;
      setup(run, 'decoy', `${P.name}에게 거짓 날짜를 흘렸다`);
      const hostWarn = hostOf(run) === id ? ` — 단 ${J(P.name, '는', '은')} 숙소 주인이라 우리 준비를 직접 본다: 숙소를 옮기지 않으면 거짓 날짜가 먹히지 않는다` : '';
      line(run, { who: m, text: `${J(m.name, '가', '이')} ${P.name}에게 "다음 달 그믐에 ${POSTS[(run.rules.guardPost + 1) % 3].name} 쪽으로 간다"고 흘렸다.`, d, why: `${J(P.name, '가', '이')} 밀고자이고 진짜 날을 알 길이 없다면, 이달·다음 달 건너는 밤에 경비는 엉뚱한 곳을 지킨다 — 아니라면 아무 일도 없다${hostWarn}`, tag: 'contact' });
    } else line(run, { who: m, text: `${J(m.name, '가', '이')} ${J(P.name, '를', '을')} 만났다.`, d, why: why || (pid2 ? '말주변 — 한 달에 두 사람' : got.length > 1 ? '말주변 — 단서 둘' : ''), tag: 'contact' });
    if (id === 'ferry') { const t = run.turn; const ok = [t + 1, t + 2].filter(x => x <= LAST_TURN); for (const x of ok) iceTold(run, x, 'ferry'); if (ok.length) { const tx = `${ok.map(x => `${MONTHS[x].num}월: ${iceTalk(run, x, true).replace(/^"(다음 달엔|그 뒤엔) /, '"')}`).join(' ')} — 늙은 어부(앞으로 두 달)`; news(run, { kind: 'rumor', text: tx }); run.rumors.push({ turn: t, text: tx, kind: 'public' }); } if (run.flags.songKnown && run.cb.song && !run.cb.song.payText) payoff(run, 'song', '어부가 그 노래를 기억하고 있었다 — "솔골 사람들"이라며 얼음 이야기를 해 주었다'); }
    if (k === 0 && arg?.path && run.keyPath?.holders.includes(id) && !run.flags.pathFrom) {
      run.flags.pathFrom = id; run.flags.pathPost = run.keyPath.post; p.told = true;
      const P2 = POSTS[run.keyPath.post];
      line(run, { who: m, text: `${J(P.name, '가', '이')} 낮게 말했다. "${P2.name} 둑 아래, 갈대가 꺾인 데로 들어가면 수로가 있어. 탐조등이 거기까진 안 닿아. 건너가면 버스는 둘째 정류장에서 내려 — 검문은 셋째에서 해."`, why: `숨은 길: ${P2.name}(${P2.place})로 건너면 강둑·물 위험 ▼, 건너편 버스 검문 ▼ — 대신 ${J(P.name, '는', '은')} 우리 길을 안다(밀고자라면 그 길과 정류장에 경비를 세운다)`, tag: 'contact' });
      news(run, { kind: 'clue', pid: id, text: `${P.name}: ${P2.name} 둑 아래 숨은 길(갈대 수로)을 알려 주었다` });
    }
    if (k === 0 && arg?.patrol && run.patrol && run.turn >= run.patrol.turn - 1) {
      const said = p.informant ? run.patrol.lie : run.patrol.truth;
      run.patrolTold = { pid: id, turn: run.turn, said }; p.told = true;
      (run.patrolAsks = run.patrolAsks || []).push({ pid: id, turn: run.turn, said });
      line(run, { who: m, text: `${J(P.name, '가', '이')} 목소리를 낮췄다. "새 교대는 둑 순찰이 ${said}야."`, why: `새 교대 순찰 시간 — 다음 달 건너기 계획부터 쓴다 · ${J(P.name, '는', '은')} 우리가 곧 건넌다는 걸 짐작한다(물은 달과 그다음 달엔 날을 아는 사람 — 밀고자라면 거짓 시간을 주고 그 밤을 알린다)`, tag: 'contact' });
      const tx = `"교대 순찰: ${said}" — ${P.name}(${MONTHS[run.turn].num}월)`; run.rumors.push({ turn: run.turn, text: tx, kind: 'patrol', pid: id, said }); news(run, { kind: 'rumor', text: tx });
      const other = run.patrolAsks.find(a => a.pid !== id && a.said !== said);
      if (other) news(run, { kind: 'clue', pid: id, text: `${P.name}${josa(P.name, '와', '과')} ${PEOPLE[other.pid].name}의 순찰 시간이 다르다 — 둘 중 하나는 거짓이다` });
    }
    if (giftReady(run, id)) giveGift(run, m, id);
    if (k === 0 && req) requestService(run, m, id);
  }
}
// 믿을 만한 사람의 도움(의심이 풀린 사람을 만나면 한 번)
function giveGift(run, m, pid) {
  const p = run.people[pid], G = GIFTS[pid];
  p.gift = run.turn;
  const d = [];
  let text = G.text, why = `${PEOPLE[pid].name}의 도움 — 도움을 줬다고 믿을 만한 사람이라는 뜻은 아니다(수첩의 단서를 보라)`;
  if (p.informant) p.told = true;
  if (pid === 'daebok') d.push(chg(run, 'food', 2));
  if (pid === 'han') { run.flags.giftHan = true; learn(run, 'giftHan', [m.id]); }
  if (pid === 'sunduk') { run.items.clothes = (run.items.clothes || 0) + 1; d.push({ key: 'item.clothes', label: '건너편 옷', amt: 1 }); }
  if (pid === 'ferry') run.flags.ferryTip = true;
  if (pid === 'oki') { run.flags.okiAddr = true; learn(run, 'okiAddr', [m.id]); }
  if (pid === 'guard') {
    const r = run.rules;
    const tip = r.surge ? `${FEATURES[r.surge.f].name}엔 ${POSTS[r.surge.p].name}(${POSTS[r.surge.p].place})에 둘이 서.` : r.dog ? `${POSTS[r.dog.p].name}(${POSTS[r.dog.p].place}) 개는 ${FEATURES[r.dog.f].name}엔 안에 들여놔.` : `${FEATURES[r.gap.f].name}엔 ${POSTS[r.gap.p].name}가 비어.`;
    const tip2 = r.cairn ? ` 교대 순찰은 ${FEATURES[r.cairn.f].name}에 ${POSTS[r.cairn.p].name} 둑까지 돌고.` : '';
    text = `젊은 경비병이 담배를 받으며 낮게 말했다. "${tip}${tip2}"`;
    run.rumors.push({ turn: run.turn, text: `"${tip}${tip2}" — 젊은 경비병(교대 시간)`, kind: 'hint', rule: r.surge ? 'surge' : r.dog ? 'dog' : 'gap', true: true });
    run.flags.guardTip = true;
  }
  setup(run, 'gift_' + pid, `${PEOPLE[pid].name}: ${G.name}`);
  news(run, { kind: 'clue', pid, text: `${PEOPLE[pid].name}의 도움 — ${G.name}` });
  line(run, { who: m, text, d, why, tag: 'gift' });
  if (pid === 'daebok' || pid === 'guard') payoff(run, 'gift_' + pid, pid === 'guard' ? '교대 시간을 수첩에 적었다 — 증원과 순찰 규칙' : '언 감자로 한 달을 났다');
}

// 부탁(서비스): 상대가 우리 사정을 알게 된다(told)
export function serviceAvail(run, pid) {
  const P = PEOPLE[pid], p = run.people[pid];
  if (pid === 'chief') {
    const best = [...run.members].filter(m => m.status === 'ok' && m.loc === 'home').map(m => ({ m, s: m.stats.talk + m.stats.calm + (run.flags.chiefTold ? 2 : 0) })).sort((a, b) => b.s - a.s)[0];
    const cond = `말주변 + 침착 ≥ 7이면 된다${run.flags.chiefTold ? '(사정을 털어놓아 +2)' : ' · 반장에게 사정을 털어놓으면 +2'}${best ? ` · 지금 가장 높은 사람: ${best.m.name} ${best.s}` : ''}`;
    if (run.pass) return { ok: false, why: '통행증을 받았다' };
    if (p.used && !(p.passFailed && run.flags.chiefTold && !p.passRetry)) return { ok: false, why: p.passFailed ? '한 번 거절당했다 — 사정을 털어놓으면 한 번 더 부탁할 수 있다' : '이미 부탁했다' };
    return { ok: true, price: 0, cond };
  }
  if (p.used) return { ok: false, why: '이미 부탁했다' };
  const price = (pid === 'ferry' && run.flags.songKnown) ? 0 : (P.price || 0);
  if (['bribe'].includes(P.service) && run.money < price) return { ok: false, why: `돈 ${price} 필요`, price };
  return { ok: true, price, payNow: ['bribe'].includes(P.service), later: ['broker', 'guide'].includes(P.service) };
}
function requestService(run, m, pid) {
  const P = PEOPLE[pid], p = run.people[pid];
  const av = serviceAvail(run, pid);
  if (!av.ok) { line(run, { who: m, text: `${P.name}에게 부탁하지 못했다.`, why: av.why }); return; }
  p.used = true; p.told = true;
  const d = [];
  if (P.service === 'hens') {
    run.flags.hens = true;
    setup(run, 'hens', '대복 아저씨에게 닭과 집을 맡겼다');
    if (p.informant) { run.flags.hensBetray = true; }
    line(run, { who: m, text: '대복 아저씨에게 닭 다섯 마리와 열쇠를 맡겼다. "걱정 마." 그가 웃었다.', why: '떠난다는 걸 그가 알게 됐다' });
  } else if (P.service === 'pass') {
    const score = m.stats.talk + m.stats.calm + (run.flags.chiefTold ? 2 : 0);
    if (score >= 7) { run.pass = true; d.push(chg(run, 'watch.home', -1)); setup(run, 'chief', '정 반장에게 통행증을 부탁했다'); line(run, { who: m, text: '정 반장이 아무것도 묻지 않고 통행증에 도장을 찍었다.', d, why: `말주변 ${m.stats.talk} + 침착 ${m.stats.calm}${run.flags.chiefTold ? ' + 사정을 털어놓았다' : ''} ≥ 7` }); }
    else { if (p.passFailed) p.passRetry = true; p.passFailed = true; d.push(chg(run, 'watch.home', 2)); line(run, { who: m, text: '정 반장이 장부에 무언가를 적었다. "다음에 와."', d, why: `말주변 ${m.stats.talk} + 침착 ${m.stats.calm} < 7 — 말이 막혔다` }); }
  } else if (P.service === 'broker') {
    run.flags.broker = pid;
    line(run, { who: m, text: `${P.name}${josa(P.name, '와', '과')} 길값을 정했다: 지폐 ${P.price}장, 건너는 달에.`, why: `${J(P.name, '는', '은')} 이제 우리가 건너려 한다는 걸 안다` });
  } else if (P.service === 'guide') {
    run.flags.guide = true;
    line(run, { who: m, text: `늙은 어부가 얼음길을 안내하기로 했다.${run.flags.songKnown ? ' 값은 받지 않겠다고 했다.' : ''}`, why: run.flags.songKnown ? '옛 노래를 알아본 그가 값을 받지 않았다' : '건너는 달에 지폐 2장' });
    if (run.flags.songKnown) payoff(run, 'song', '어부가 노래를 기억하고 값을 받지 않았다');
  } else if (P.service === 'bribe') {
    d.push(chg(run, 'money', -av.price));
    run.flags.bribed = true;
    setup(run, 'bribe', '젊은 경비병에게 돈을 쥐여 줬다');
    line(run, { who: m, text: `젊은 경비병이 지폐를 받았다. "나는 ${POSTS[run.rules.guardPost].name}에 선다. 그 밤만 말해."`, d, why: `${POSTS[run.rules.guardPost].name}(${POSTS[run.rules.guardPost].place})을 고르면 그가 등을 돌린다` });
    run.flags.guardPostKnown = true;
  } else if (P.service === 'bus') {
    run.flags.busTip = true; learn(run, 'busTip', [m.id]);
    setup(run, 'bus_oki', '옥이에게 건너편 버스 사정을 물었다');
    line(run, { who: m, text: '옥이가 목소리를 낮췄다. "언니 말이, 첫차는 다섯 시 사십 분. 붐벼서 검문이 짧대요."', why: '옥이는 이제 우리가 강을 건너려 한다는 걸 안다(날은 모른다)' });
  }
}

function upkeep(run) {
  const ms = alive(run).filter(m => m.loc !== 'far');
  if (!ms.length) return;
  const need = Math.ceil(ms.length / 2);
  // 식량이 모자라면 쉬는 사람이라도 장에는 간다(돈이 있으면 자동으로 산다 — 기력 0·식량 0의 악순환을 끊는다)
  if (run.food < need) {
    const buyer = ms.find(m => m.loc === 'river') || ms[0];
    const price = prepCost(buyer, 'food', run);
    let bought = 0;
    while (run.food + bought * 3 < need && run.money >= price * (bought + 1)) bought++;
    if (bought) line(run, { text: `식량이 모자라 장에서 옥수수 가루 ${bought === 1 ? '한 자루' : '두 자루'}를 샀다.`, d: [chg(run, 'money', -price * bought), chg(run, 'food', 3 * bought)], why: `한 달 식량 ${need}인데 ${run.food - 3 * bought}뿐 — 쉬는 사람도 장은 본다(자루당 ${price})` });
  }
  const had = run.food;
  const d = [chg(run, 'food', -Math.min(need, had))];
  line(run, { text: `무리가 한 달을 먹었다.`, d, why: `${ms.length}명 → 식량 ${need}${had < need ? ` (남은 것 ${had}뿐)` : ''}` });
  if (had < need) {
    const dd = ms.map(m => chg(run, 'hp', -1, m));
    line(run, { text: '식량이 떨어졌다. 모두 허기진 채 잠들었다.', d: dd, why: `식량 ${had} < 필요 ${need}` });
  }
  // 물안 숙소: 값·따뜻함·누가 아는가
  const rv = ms.filter(m => m.loc === 'river' && m.arrivedTurn !== run.turn); // 이달 말에 닿은 사람은 숙소 정산을 다음 달부터(숙소는 첫 밤에 고른다)
  if (rv.length) {
    let L = run.flags.lodging || 'reed';
    const cost = L === 'inn' ? Math.ceil(rv.length / 2) : L === 'oki' ? 1 : 0;
    if (cost && run.money < cost) { line(run, { text: `${LODGING[L].name} 값을 낼 돈이 없어 갈대밭 움막으로 옮겼다.`, why: `돈 ${run.money} < ${cost}` }); setLodging(run, 'reed'); L = 'reed'; }
    else if (cost) line(run, { text: `${LODGING[L].name}에서 한 달을 지냈다.`, d: [chg(run, 'money', -cost), L === 'oki' && !run.cur.calm?.river ? ((run.cur.calm = run.cur.calm || {}).river = true, chg(run, 'watch.river', -1)) : null, L === 'inn' && run.flags.innEnter ? chg(run, 'watch.river', 1) : null], why: L === 'inn' ? `여관값(두 사람에 1)${run.flags.innEnter ? ' · 여관 장부에 이름이 올랐다' : ''}` : '헛간 값 · 장터에서 얼굴이 사라졌다 — 대신 옥이가 우리 준비를 본다' });
    run.flags.innEnter = false;
    // 오래 머문 값: 같은 곳에 석 달이 넘으면 이웃 눈이 쌓인다(헛간은 주인 부담 — 값이 오른다). 숙소를 옮기면 처음부터.
    const stayM = run.turn - (run.flags.lodgingTurn ?? run.turn);
    if (stayM >= 3 && L !== 'reed' && rv.some(m => m.arrivedTurn !== run.turn)) {
      const tx = { reed: '움막 앞 갈대에 사람 다닌 길이 났다.', oki: '헛간에 넉 달째 — 옥이가 "이웃들이 묻기 시작했어요" 하며 헛간값을 하나 더 받았다.', inn: '여관에 넉 달째 — 주인이 장부를 다시 넘겨 보았다.', ferry: '그물 창고에 넉 달째 — 어부의 이웃들이 창고 불빛을 입에 올린다.' }[L];
      line(run, { text: tx, d: [chg(run, 'watch.river', 1), L === 'oki' ? chg(run, 'money', -1) : null], why: `같은 곳에 ${stayM + 1}달째 — 석 달이 넘으면 이웃 눈이 쌓인다(달마다 감시 +1${L === 'oki' ? ' · 헛간값 +1' : ''}) · 숙소를 옮기면 처음부터` });
    }
    if (L === 'reed') {
      const coldR = month(run).cold || month(run).num === 11;
      const outside = rv.filter(m => !m.restedThisMonth);
      if (coldR && outside.length) line(run, { text: '갈대밭 움막은 바람만 겨우 막았다.', d: outside.map(m => chg(run, 'hp', -1, m)), why: `추운 달 움막 — 아무도 모르는 대신 춥다 · 쉬지 않고 움직인 사람(${outside.map(m => m.name).join(', ')})은 몸이 녹지 않았다${rv.some(m => m.restedThisMonth) ? '(쉰 사람은 서로 붙어 버텼다)' : ''}` });
      if (run.watch.river >= 4 && run.rng() < 0.35) line(run, { text: '둑길 수색대가 움막 가까이 갈대를 헤집고 지나갔다.', d: [chg(run, 'watch.river', 1)], why: `물안 감시 ${run.watch.river} ≥ 4 — 움막은 수색에 드러난다` });
    }
    if (L === 'ferry' && run.turn + 1 <= LAST_TURN) iceTold(run, run.turn + 1, 'lodging');
  }
  if (month(run).cold) {
    let coats = run.items.coat;
    // 지붕 밑(여관·헛간)에 있는 사람은 솜옷이 없어도 버틴다. 솔골 집도 지붕 밑이지만 땔감이 없다.
    const indoor = m => m.loc === 'river' && ['inn', 'oki'].includes(run.flags.lodging);
    // 솜옷 순서: 노인 → 15살 이하 → 나머지(같으면 나이 많은 순)
    const rank = m => (isElder(m) ? 2 : isYoung(m) ? 1 : 0);
    const order = [...ms].filter(m => m.loc !== 'far' && !indoor(m)).sort((a, b) => rank(b) - rank(a) || (rank(a) === 1 ? ageOf(a) - ageOf(b) : ageOf(b) - ageOf(a)));
    const cold = [], warm = [];
    for (const m of order) {
      if (coats > 0) { coats--; warm.push(m); continue; }
      if (m.restedThisMonth) continue;
      cold.push(m);
    }
    if (cold.length) {
      const dd = cold.flatMap(m => [chg(run, 'hp', isElder(m) ? -2 : -1, m)]);
      const tag = m => isElder(m) ? '노인' : isYoung(m) ? `${ageOf(m)}살` : '어른';
      line(run, { text: `솜옷이 모자랐다: ${cold.map(m => m.name).join(', ')}.`, d: dd, why: `한겨울 · 솜옷 ${run.items.coat}벌은 노인 → 어린 아이부터 15살까지 → 어른 순으로 나눴다${warm.length ? ` (입은 사람: ${warm.map(m => `${m.name}(${tag(m)})`).join(', ')})` : ''} · 노인은 −2 · 이달 쉰 사람은 버텼다` });
    }
    if (warm.length && run.cb.gear_coat && !run.cb.gear_coat.payText) payoff(run, 'gear_coat', `한겨울 ${warm.map(m => m.name).join(', ')}${J(warm[warm.length - 1].name, '가', '이').slice(-1)} 솜옷으로 버텼다`);
  }
  for (const m of ms) {
    if (m.hp <= 0) { m.hp0++; m.hp0max = Math.max(m.hp0max || 0, m.hp0); const d2 = alive(run).filter(x => x !== m && x.loc === m.loc).map(x => chg(run, 'mor', -1, x)); /* 곁에 있는 사람만 */ line(run, { who: m, text: `${J(m.name, '가', '이')} 일어나지 못했다.`, d: d2, why: '기력 0 — 다음 달엔 쉬어야 한다' }); }
    else m.hp0 = 0;
    m.restedThisMonth = false;
  }
}

// 숙소 바꾸기(본 화면·첫 밤 사건). 전 주인은 '전에 묵었던 집 주인'으로 우리 거처를 계속 안다.
// 같은 달 안에서 눌러 보기만 하고 되돌리면 아무 일도 없던 것으로(묵지 않은 집 주인은 '전에 묵었던 집 주인'이 아니다).
export function setLodging(run, id) {
  const old = run.flags.lodging;
  if (old === id) return;
  const T = run.flags.lodgeTry;
  if (T && T.turn === run.turn) {
    // 이달 이미 바꿨다: 이달 고른 집 주인에게 준 '만남'을 되돌리고, 원래 숙소로 돌아가면 기록도 원래대로
    if (T.newHost) { run.people[T.newHost].met = T.newHostMet; run.people[T.newHost].lastMet = T.newHostLast; }
    if (T.oldHost && T.from === id) run.people[T.oldHost].wasHost = T.oldWas;
    if (T.from === id) { run.flags.lodging = id; run.flags.lodgingTurn = T.fromTurn; run.flags.innEnter = T.innEnter; run.flags.lodgeTry = null; return; }
  }
  const oh = LODGING[old]?.host;
  const h = LODGING[id].host;
  const tr = T && T.turn === run.turn ? T : { turn: run.turn, from: old, fromTurn: run.flags.lodgingTurn, oldHost: oh, oldWas: oh ? run.people[oh].wasHost : null, innEnter: run.flags.innEnter };
  tr.newHost = h; tr.newHostMet = h ? run.people[h].met : null; tr.newHostLast = h ? run.people[h].lastMet : null;
  run.flags.lodgeTry = tr;
  if (oh && !(T && T.turn === run.turn)) { run.people[oh].wasHost = true; run.people[oh].wasHostTurn = run.turn; }
  run.flags.lodging = id;
  run.flags.lodgingTurn = run.turn;
  if (h) run.people[h].met = Math.max(1, run.people[h].met);
  if (id === 'inn') run.flags.innEnter = true;
}
// 어부가 말하는 얼음 상태(이달 기준, 가장 버티는 곳과 가장 나쁜 곳)
// next: 다음 달 이야기면 '다음 달엔'. 다 나쁘면 '어디나 나쁘지만 그나마' — 계획 화면의 말(hazWord)과 같은 기준.
// 계획 화면과 같은 값(hazardTrue·hazWord) — 어부 말과 계획 화면의 얼음 표시가 어긋나지 않게
const HZW = hazWord;
export function iceTold(run, t, src) { (run.iceTold = run.iceTold || {})[t] = { src, turn: run.turn, words: [0, 1, 2].map(p => hazWord(hazardTrue(run, p, Math.min(t, LAST_TURN)))) }; run.iceInfo[t] = true; }
export function iceTalk(run, t, next = false) {
  const T = Math.min(t, LAST_TURN);
  const hz = [0, 1, 2].map(p => ({ p, h: hazardTrue(run, p, T) }));
  const best = [...hz].sort((a, b) => a.h - b.h)[0], worst = [...hz].sort((a, b) => b.h - a.h)[0];
  const when = next ? (t > LAST_TURN ? '그 뒤엔' : '다음 달엔') : '이달은';
  if (['좋음', '보통'].includes(HZW(worst.h))) return `"${when} 어디나 괜찮아(${HZW(worst.h)} 이상). 그중 ${POSTS[best.p].place} 쪽이 제일 단단하고, ${POSTS[worst.p].place} 쪽이 조금 덜해."`;
  if (HZW(best.h) === '나쁨' || HZW(best.h) === '아주 나쁨') return `"${when} 어디나 나빠. 그나마 ${POSTS[best.p].place} 쪽이 덜하고(${HZW(best.h)}), ${POSTS[worst.p].place} 쪽은 가지 마(${HZW(worst.h)})."`;
  return `"${when} ${POSTS[best.p].place} 쪽이 제일 낫고(${HZW(best.h)}), ${POSTS[worst.p].place} 쪽이 제일 나빠(${HZW(worst.h)})."`;
}

function drift(run) {
  if (run.arrivals) {
    line(run, { text: `물안 검문소를 ${run.arrivals}명이 지났다.`, d: [chg(run, 'watch.river', 1)], why: '도착 +1 — 통행증 없이 낯선 얼굴이 들어온 달(인원과 상관없이 한 번)' });
    run.arrivals = 0;
  }
  // 낯선 얼굴(13살 이상) 셋 이상이 물안에 있고, 그달 누군가 장터에 얼굴을 내밀었으면(일·밀수·접촉·소문 듣기) 소문이 난다
  const strangers = at(run, 'river').filter(m => ageOf(m) >= 13).length;
  const tl = run.timeline[run.timeline.length - 1];
  const seen = tl && tl.turn === run.turn ? tl.cmds.filter(c => ['work', 'smuggle', 'contact', 'rumor'].includes(c.cmd) && at(run, 'river').some(m => m.name === c.who)).map(c => c.who) : [];
  if (strangers >= 3 && seen.length) line(run, { text: '물안 사람들이 낯선 얼굴들을 입에 올리기 시작했다.', d: [chg(run, 'watch.river', 1)], why: `물안에 낯선 얼굴(13살 이상) ${strangers}명 · 이달 장터에 나간 사람: ${[...new Set(seen)].join(', ')} — 셋 이상이 머물며 장터에 얼굴을 내밀면 소문이 난다` });
  // 우리를 아는 밀고자가 물안에 있으면 매달 감시가 오른다(누구인지는 말하지 않는다 — 언제부터 올랐는지가 단서)
  // 누설 규칙(수첩 도움말과 같다): 밀고자는 우리 거처를 아는 달에는 반드시 흘린다. 거처를 모르면 흘릴 수 없다.
  // 그래서 흘린 달엔 그 달 '거처를 아는 사람' 중 누군가가, 조용한 달엔 그 달 거처를 알던 사람은 밀고자가 아니다.
  if (at(run, 'river').length) {
    const K = knowers(run).here;
    const list = K.map(k => k.name).join(', ');
    const talkers = run.informants.filter(p => PEOPLE[p].region === 'river' && hereWhy(run, p).length);
    // 장터 눈(이름 모를 이웃): 이달 누가 장터에 얼굴을 내밀었거나 여관에 묵었으면 가끔 흘린다 — 그래서 목록이 한 사람이어도 답이 아니다
    const market = seen.length > 0 || run.flags.lodging === 'inn';
    const anon = !talkers.length && market && run.rng() < 0.3;
    const list2 = (K.length ? list : '') + (market ? `${K.length ? ' · 그리고 ' : ''}장터 눈(이달 장터에 나간 사람·여관 손님을 본 이웃 — 누군지 모름)` : '');
    (run.leakLog = run.leakLog || []).push({ turn: run.turn, knew: K.map(k => k.pid), leak: talkers.length > 0 || anon, market, anon });
    if (talkers.length || anon) {
      line(run, { text: '장터에서 누군가 우리 이야기를 군 사무소 쪽에 흘렸다는 말이 돈다.', d: [chg(run, 'watch.river', 1)], why: `이달 우리 거처를 아는 사람: ${list2} — 이 중 누군가다. 누설 규칙: 밀고자는 거처를 아는 달엔 반드시 흘린다 · 장터에 나간 달엔 장터 눈도 흘릴 수 있다`, tag: 'betray' });
      const it = ['pole', 'rope', 'cloth', 'coat'].find(k => run.items[k] > 0);
      const seize = it && run.rng() < 0.4;
      if (seize && run.cb['gear_' + it] && !run.cb['gear_' + it].payText) payoff(run, 'gear_' + it, `수색대가 ${ITEMS[it].name}${josa(ITEMS[it].name, '를', '을')} 빼앗아 갔다`, false);
      if (seize) line(run, { text: `수색대가 ${lodgingName(run)}${josa(lodgingName(run), '를', '을')} 뒤져 ${ITEMS[it].name}${josa(ITEMS[it].name, '를', '을')} 가져갔다.`, d: [chg(run, `item.${it}`, -1)], why: `흘린 거처로 수색대가 왔다 — 이달 거처를 아는 사람(${list2}) 중 누군가`, tag: 'betray' });
    } else if (K.length) {
      line(run, { text: '이달은 장터에 우리 이야기가 돌지 않았다.', why: `이달 거처를 알던 사람: ${list} — 아무 일 없었다(수첩의 누설 규칙과 맞춰 보라)`, tag: 'quietleak' });
    }
  }
  if (run.flags.hensBetray && !run.flags.hensBetrayDone) {
    run.flags.hensBetrayDone = true;
    line(run, { text: '고향 쪽에서 소식이 왔다: 반장이 아닌 다른 사람들이 우리 집을 뒤졌다고.', d: [chg(run, 'watch.home', 3), chg(run, 'watch.river', 1)], why: '누군가 우리가 떠난 걸 알렸다', tag: 'betray' });
  }
  // 감시 8 이상: 한 사람이 불려 갈 위험. 처음 8에 닿은 달은 경고만(대응할 한 달), 이미 사람을 잃은 달에는 더 잃지 않는다.
  for (const r of ['home', 'river']) {
    const here = at(run, r).filter(m => !m.traits.includes('child'));
    if (!here.length) continue;
    const warnKey = 'warn8_' + r;
    if (run.watch[r] >= 8 && run.flags[warnKey] == null) {
      run.flags[warnKey] = run.turn;
      line(run, { text: `${REGIONS[r].name}에서 반장들이 집집을 세기 시작했다.`, why: run.turn >= LAST_TURN ? `감시의 눈 ${run.watch[r]} — 마지막 달이라 더 불려 갈 달은 없다. 대신 이 감시는 출발 때 골목 순찰로 남는다` : `감시의 눈 ${run.watch[r]} — 경고: 다음 달부터 8 이상이면 매달 한 사람이 불려 갈 수 있다. 숨기·쉬기로 낮추거나(달에 −1) 자리를 옮겨라`, tag: 'betray' });
      continue;
    }
    if (run.flags.lossTurn === run.turn && run.watch[r] < 10) continue;
    if (run.watch[r] >= 10) {
      const gone = at(run, r);
      for (const m of gone) { m.status = 'lost'; m.lostWhy = `${REGIONS[r].name}의 감시가 끝까지 찼다`; m.lostTurn = run.turn; }
      line(run, { text: `${REGIONS[r].name}의 문이 밤중에 두드려졌다. 그 뒤로 그곳에 있던 사람들 소식은 없다.`, why: `감시의 눈 ${run.watch[r]}/10`, tag: 'lost' });
      registerLoss(run, gone, `${REGIONS[r].name}의 감시가 끝까지 찼다`);
    } else if (run.watch[r] >= 8 && run.rng() < 0.35) {
      const m = pick(run.rng, here);
      m.status = 'lost'; m.lostWhy = `${REGIONS[r].name}에서 불려 갔다`; m.lostTurn = run.turn;
      line(run, { text: `${J(m.name, '가', '이')} 불려 갔다. 돌아오지 않았다.`, why: `감시의 눈 ${run.watch[r]} ≥ 8 — 매달 위험`, tag: 'lost' });
      registerLoss(run, [m], `${REGIONS[r].name}에서 불려 갔다`);
    }
  }
}

// 사건 고르기(월말 보고 끝에)
export function rollEvent(run) {
  const evs = pickEvent(run);
  run.eventQueue = evs.slice(1).map(e => e.id);
  for (const e of evs) run.seenEvents.push(e.id);
  run.pendingEvent = evs[0] ? evs[0].id : null;
  return evs[0] || null;
}
export function applyEventChoice(run, idx) {
  const ev = EVENTS[run.pendingEvent];
  if (!ev) return [];
  const ch = ev.choices(run)[idx];
  if (!ch || !choiceOk(run, ch)) return [];
  const before = run.cur.lines.length;
  ch.effect(run);
  if (run.cur.pre) (run.preEvents = run.preEvents || []).push({ id: ev.id, title: ev.title, choice: ch.label });
  else run.timeline[run.timeline.length - 1]?.events.push({ id: ev.id, title: ev.title, choice: ch.label });
  // 선택지에 적힌 사기 +가 이미 가득해 결과에 안 보이면 그렇다고 적는다
  if (/사기 \+/.test(ch.sub || '') && !run.cur.lines.slice(before).some(l => l.d.some(d => /사기/.test(d.label || '') && d.amt > 0))) { const last = run.cur.lines[run.cur.lines.length - 1]; if (last && last !== run.cur.lines[before - 1]) last.why = (last.why ? last.why + ' · ' : '') + '사기는 이미 가득 차 있었다(5)'; }
  run.pendingEvent = run.eventQueue?.length ? run.eventQueue.shift() : null;
  return run.cur.lines.slice(before);
}

// 사건 선택지의 조건(돈·식량) — 모자라면 화면에서 막는다
export function choiceOk(run, ch) { const n = ch.need || {}; return (n.money == null || run.money >= n.money) && (n.food == null || run.food >= n.food); }
// 다음 달로
export function nextMonth(run) {
  run.turn++;
  for (const m of alive(run)) if (m.cmd === 'cross') { m.cmd = null; }
  run.plan = null;
  checkEnd(run);
  snapMonth(run);
}
export function checkEnd(run) {
  if (run.end) return run.end;
  const all = alive(run), far = all.filter(m => m.loc === 'far');
  if (!all.length) run.end = { kind: 'lost' };
  else if (far.length && (far.length === all.length || run.turn > LAST_TURN)) run.end = { kind: 'after' }; // 건넌 뒤 장면(버스 검문)이 남았다
  else if (run.turn > LAST_TURN) run.end = { kind: 'summer' };
  const lastPlayed = Math.min(LAST_TURN, Math.max(0, run.turn - 1));
  if (run.end && run.end.kind !== 'after' && run.flags.letter) payoff(run, 'letter', '여정 끝 — 문틈의 편지는 누군가 읽었을 것이다', null, lastPlayed);
  if (run.end && run.end.kind !== 'after' && run.cb.empty_seat && !run.cb.empty_seat.payText) payoff(run, 'empty_seat', '끝까지 그 자리에는 아무도 앉지 않았다', null, lastPlayed);
  return run.end;
}

// 가설과 밤·곳 비교(계획 화면 표시용)
export function hypMarks(run, night, p) {
  const h = run.hyp, out = [];
  if (h.gap.f && h.gap.p === p && night.f.includes(h.gap.f)) out.push({ kind: 'gap', text: '내 가설: 빈다' });
  if (h.cairn.p === p) out.push(h.cairn.f && night.f.includes(h.cairn.f) ? { kind: 'surge', text: '내 가설: 돌탑이지만 이 밤엔 순찰' } : { kind: 'cairn', text: '내 가설: 돌탑' });
  if (h.surge.f && h.surge.p === p && night.f.includes(h.surge.f)) out.push({ kind: 'surge', text: '내 가설: 둘' });
  if (h.dog?.p === p) out.push(h.dog.f && night.f.includes(h.dog.f) ? { kind: 'cairn', text: '내 가설: 이 밤엔 개를 들여놓는다' } : { kind: 'surge', text: '내 가설: 개가 있다' });
  return out;
}
export { nightLabel, trueState, STATE_WORD };
