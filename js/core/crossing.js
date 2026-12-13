// 건너기: 계획 검증 → 비트 4개(출발·강둑·얼음/물·건너편). 비트마다 판정 근거 줄.
import { POSTS, HAZARD, ICE_WORD, MONTHS, PEOPLE, FEATURES, clamp } from './data.js';
import { trueState, nightLabel, ruleText } from './rules.js';
import { chg, line, alive, at, memberById, J, month } from './game.js';
import { setup, payoff } from './callbacks.js';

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

export function canCross(run, ids) {
  const ms = ids.map(id => memberById(run, id)).filter(Boolean);
  if (!ms.length) return { ok: false, why: '건널 사람을 고르라' };
  if (ms.some(m => m.loc !== 'river')) return { ok: false, why: '물안에 있는 사람만 건널 수 있다' };
  if (ms.some(m => m.hp <= 0)) return { ok: false, why: '기력이 0인 사람은 건널 수 없다' };
  if (ms.every(m => m.traits.includes('child'))) return { ok: false, why: '아이만 보낼 수는 없다' };
  if (ms.some(m => m.traits.includes('carried')) && !ms.some(m => m.stats.str >= 4)) return { ok: false, why: '업어 줄 사람(체력 4 이상)이 함께여야 한다' };
  return { ok: true };
}

// 브로커가 날·곳을 정한다(그는 빈틈 규칙을 안다)
function brokerChoice(run) {
  const nights = run.nights[run.turn];
  const gi = nights.findIndex(n => n.f.includes(run.rules.gap.f) && !n.moon);
  if (gi >= 0) return { night: gi, post: run.rules.gap.p };
  const ci = nights.findIndex(n => !n.moon);
  return { night: ci >= 0 ? ci : 0, post: run.rules.cairn.p };
}

export function startCrossing(run, plan) {
  const p = { ...plan };
  if (p.method === 'broker') Object.assign(p, brokerChoice(run));
  const night = run.nights[run.turn][p.night];
  const svc = { broker: run.flags.broker, guide: 'ferry', bribe: 'guard' }[p.method];
  const ambushSure = svc && run.people[svc]?.informant;
  const ambushMaybe = !ambushSure && run.flags.hidden && run.people.oki.informant;
  const cs = {
    plan: p, night, step: 0, beats: [], pending: null, done: false,
    party: [...p.who], crossed: [], back: [], lost: [], wet: [],
    ambush: ambushSure ? 'sure' : ambushMaybe && run.rng() < 0.5 ? 'maybe' : null, svc,
  };
  // 값 치르기
  const m = methodAvail(run).find(x => x.id === p.method);
  if (m?.price) line(run, { text: `${PEOPLE[m.who].name}에게 지폐 ${m.price}장을 건넸다.`, d: [chg(run, 'money', -m.price)], why: METHODS[p.method].name });
  if (svc) { run.people[svc].told = true; setup(run, 'tip', `${PEOPLE[svc].name}에게 ${nightLabel(run.turn, night)} · ${POSTS[p.post].place}를 말했다`); }
  run.cur.crossing = cs;
  return cs;
}

const avg = (arr, f) => arr.reduce((s, x) => s + f(x), 0) / Math.max(1, arr.length);
const ms = (run, cs) => cs.party.map(id => memberById(run, id));

function beat(cs, b) { cs.beats.push(b); return b; }

// 한 단계 진행. choice는 pending 결정의 답.
export function stepCrossing(run, cs, choice = null) {
  const rng = run.rng;
  const { night, plan } = cs;
  const post = POSTS[plan.post];
  if (cs.done) return cs;
  if (cs.step === 0) {
    const party = ms(run, cs);
    const risk = clamp(0.025 * Math.max(0, run.watch.river - 3) + Math.max(0, party.length - 3) * 0.04, 0, 0.5);
    const ok = rng() >= risk;
    const b = beat(cs, { id: 'depart', art: 'village', title: '출발', text: [`${nightLabel(run.turn, night)}. ${party.map(m => m.name).join(', ')}.`, ok ? '골목은 조용했다. 개도 짖지 않았다.' : '골목 끝에 손전등이 지나갔다. 오늘은 아니다.'], basis: `감시의 눈(물안) ${run.watch.river} · 인원 ${party.length} → 위험 ${Math.round(risk * 100)}%`, ok });
    if (!ok) { finishAbort(run, cs, '출발 전에 돌아섰다', 1); return cs; }
    cs.step = 1; return cs;
  }
  if (cs.step === 1) {
    const party = ms(run, cs);
    let s = trueState(run.rules, night, plan.post);
    let basisRule = s === 'empty' ? `규칙: ${FEATURES[run.rules.gap.f].name}엔 ${post.name}가 빈다` : s === 'cairn' ? `규칙: ${post.name}의 경비는 돌탑` : s === 'two' ? `규칙: ${FEATURES[run.rules.surge.f].name}엔 ${post.name} 경비가 둘` : '평소처럼 경비 하나';
    if (plan.method === 'bribe' && plan.post === run.rules.guardPost && !run.people.guard.informant) { s = 'bribed'; basisRule = '매수한 경비병이 등을 돌렸다'; payoff(run, 'bribe', '그 밤, 젊은 경비병이 강 쪽으로 등을 돌리고 담배에 불을 붙였다'); }
    if (cs.ambush && !choice) {
      cs.pending = { id: 'ambush', prompt: `${post.place} 둑 위에 사람이 너무 많다. 손전등 셋이 이쪽 갈대를 향해 있다.`, options: [{ id: 'back', label: '물러선다', sub: '모두 무사히 돌아간다 · 감시 +2' }, { id: 'go', label: '그대로 간다', sub: '아주 위험하다' }] };
      beat(cs, { id: 'bank', art: 'beat_bank', title: '강둑', text: ['갈대 속에 엎드렸다.', cs.pending.prompt], basis: cs.ambush === 'sure' ? `${PEOPLE[cs.svc].name}에게 말한 날·곳 그대로였다` : '누군가 우리가 떠나는 걸 봤다', ok: false, warn: true });
      return cs;
    }
    if (cs.ambush && choice === 'back') {
      cs.pending = null;
      payoff(run, 'tip', cs.ambush === 'sure' ? `경비들이 기다리고 있었다 — ${PEOPLE[cs.svc].name}에게 한 말 그대로였다` : '경비들이 기다리고 있었다');
      finishAbort(run, cs, '갈대 속을 기어 물러섰다', 2); return cs;
    }
    let base = { empty: 0.03, cairn: 0.03, bribed: 0.02, one: 0.5, two: 0.75 }[s] ?? 0.5;
    const mods = [];
    if (cs.ambush && choice === 'go') { base = 0.75; mods.push('기다리던 경비'); payoff(run, 'tip', `경비들이 기다리고 있었다 — ${cs.svc ? PEOPLE[cs.svc].name + '에게 한 말 그대로였다' : '누군가 보았다'}`); }
    if (night.moon) { base += 0.12; mods.push('보름 순찰 +12%'); }
    if (night.f.includes('snow') && run.items.cloth) { base -= 0.08; mods.push('눈 오는 밤 흰 천 −8%'); payoff(run, 'gear', '눈 오는 밤, 흰 천을 뒤집어쓰고 둑을 기었다'); }
    if (plan.method === 'broker') { base *= 0.5; mods.push('브로커 길 ×0.5'); }
    if (plan.method === 'guide') { base *= 0.85; mods.push('어부가 아는 길 ×0.85'); }
    const calm = avg(party, m => m.stats.calm);
    const calmF = 1.25 - 0.08 * calm;
    const sizeF = 1 + Math.max(0, party.length - 2) * 0.08;
    const risk = clamp(base * calmF * sizeF, 0.01, 0.9);
    cs.bankRisk = risk;
    const caught = rng() < risk;
    cs.pending = null;
    const stateText = { empty: `${post.name}의 불이 꺼져 있었다. 아무도 없었다.`, cairn: `${post.name}에 경비가 서 있었다. 밤새 움직이지 않았다. 돌탑이었다.`, bribed: `${post.name}의 경비가 등을 돌리고 담배를 피웠다.`, one: `${post.name}에 경비 하나. 탐조등이 천천히 돌았다.`, two: `${post.name}에 경비가 둘이었다.` }[s] || '둑 위에 사람이 많았다.';
    const b = beat(cs, { id: 'bank', art: 'beat_bank', title: '강둑', text: [stateText, caught ? '탐조등이 멈췄다. 갈대 위에서.' : '빛이 지나갔다. 갈대를 헤치고 둑을 내려갔다.'], basis: `${basisRule}${mods.length ? ' · ' + mods.join(' · ') : ''} · 침착 평균 ${calm.toFixed(1)} · 인원 ${party.length} → 위험 ${Math.round(risk * 100)}%`, ok: !caught });
    if (caught) {
      for (const m of party) {
        const pTaken = clamp(0.62 - 0.06 * m.stats.calm, 0.25, 0.6);
        if (rng() < pTaken) { m.status = 'lost'; m.lostWhy = `${post.place} 강둑에서`; cs.lost.push(m.id); }
        else cs.back.push(m.id);
      }
      b.text.push(cs.lost.length ? `${cs.lost.map(id => memberById(run, id).name).join(', ')}${josaList(cs.lost.map(id => memberById(run, id).name))} 돌아오지 못했다.` : '모두 흩어져 갈대밭으로 돌아왔다.');
      line(run, { text: `${post.place}에서 들켰다.`, d: [chg(run, 'watch.river', 2)], why: b.basis, tag: 'cross' });
      cs.party = [];
      finish(run, cs); return cs;
    }
    cs.step = 2; return cs;
  }
  if (cs.step === 2) {
    const party = ms(run, cs);
    const m0 = month(run);
    let H = HAZARD[m0.ice][plan.post];
    const icy = ['slush', 'thick', 'soft', 'floe'].includes(m0.ice);
    if (!choice) {
      const light = party.find(m => m.traits.includes('light'));
      const opts = [];
      if (light && party.length > 1) opts.push({ id: 'light', label: `가장 가벼운 ${J(light.name, '가', '이')} 먼저`, sub: `다른 사람 위험 ×0.6 · ${J(light.name, '가', '이')} 먼저 혼자 간다` });
      opts.push(icy ? { id: 'crawl', label: '다 같이 엎드려 기어 간다', sub: '위험 ×0.75 · 모두 기력 −1' } : { id: 'crawl', label: '서로 허리끈을 잡고 간다', sub: '위험 ×0.75 · 모두 기력 −1' });
      opts.push({ id: 'wait', label: icy ? '얼음 소리가 멎을 때까지 기다린다' : '물살이 잦을 때까지 기다린다', sub: `위험 ×0.9 · 강둑 판정을 한 번 더(${Math.round((cs.bankRisk || 0) * 40)}%)` });
      cs.pending = { id: 'ice', prompt: icy ? `${ICE_WORD[m0.ice]}이 운다. 발밑에서 낮은 소리가 길게 번진다.` : `${ICE_WORD[m0.ice]}이 허리까지 찬다. 물살이 다리를 민다.`, options: opts };
      beat(cs, { id: 'ice', art: 'beat_ice', title: icy ? '얼음' : '물', text: [cs.pending.prompt], basis: `${m0.num}월 ${m0.river} · ${post.place} 기본 위험 ${Math.round(H * 100)}%`, ok: true, warn: true });
      return cs;
    }
    cs.pending = null;
    const mods = [`${m0.num}월 ${post.short} ${Math.round(H * 100)}%`];
    if (plan.method === 'guide') { H *= 0.5; mods.push('어부 안내 ×0.5'); }
    if (plan.method === 'broker') { H *= 0.8; mods.push('브로커 ×0.8'); }
    if (run.items.pole) { H *= 0.7; mods.push('장대 ×0.7'); payoff(run, 'gear', '장대를 얼음 위에 가로로 걸쳤다'); }
    let lightFirst = null;
    if (choice === 'light') { lightFirst = party.find(m => m.traits.includes('light')); mods.push(`${lightFirst.name} 먼저 — 나머지 ×0.6`); }
    if (choice === 'crawl') { H *= 0.75; mods.push('함께 ×0.75'); for (const m of party) chg(run, 'hp', -1, m); }
    if (choice === 'wait') {
      H *= 0.9; mods.push('기다림 ×0.9');
      if (rng() < (cs.bankRisk || 0) * 0.4) {
        beat(cs, { id: 'ice2', art: 'beat_ice', title: '기다림', text: ['기다리는 사이 탐조등이 돌아왔다.', '모두 엎드린 채 얼음 위를 기어 되돌아갔다.'], basis: `강둑 위험 ${Math.round(cs.bankRisk * 100)}% × 0.4`, ok: false });
        finishAbort(run, cs, '얼음 위에서 되돌아왔다', 1); return cs;
      }
    }
    const strongAny = party.some(m => m.traits.includes('strong') || m.stats.str >= 4);
    const out = [];
    for (const m of party) {
      let p = H * (1.25 - 0.1 * m.stats.str);
      if (m.traits.includes('light')) p *= 0.7;
      if (m.traits.includes('crutch') && !run.items.pole) p *= 1.5;
      if (m.traits.includes('carried')) p *= strongAny ? 1.1 : 2;
      if (lightFirst && m !== lightFirst) p *= 0.6;
      p = clamp(p, 0.01, 0.9);
      if (rng() < p) {
        const savedBy = run.items.rope ? '밧줄' : party.find(x => x !== m && (x.traits.includes('strong') || x.stats.str >= 4));
        const saveP = run.items.rope ? 0.8 : savedBy ? 0.65 : 0.3;
        if (rng() < saveP) {
          chg(run, 'hp', -2, m); cs.wet.push(m.id);
          out.push(`${J(m.name, '가', '이')} 빠졌다. ${savedBy === '밧줄' ? '밧줄이 팽팽해졌다' : savedBy ? `${J(savedBy.name, '가', '이')} 팔을 잡아 끌어올렸다` : '스스로 얼음 끝을 붙잡았다'}. (위험 ${Math.round(p * 100)}%)`);
          if (savedBy === '밧줄') payoff(run, 'gear', `${J(m.name, '가', '이')} 빠졌을 때 밧줄이 팽팽해졌다`);
        } else {
          cs.back.push(m.id); chg(run, 'hp', -2, m);
          out.push(`${J(m.name, '가', '이')} 빠져 얕은 데로 겨우 기어 돌아갔다. (위험 ${Math.round(p * 100)}%)`);
        }
      }
    }
    cs.party = cs.party.filter(id => !cs.back.includes(id));
    beat(cs, { id: 'ice', art: 'beat_ice', title: icy ? '얼음' : '물', text: [{ light: `${lightFirst?.name}의 작은 등이 먼저 멀어졌다. 건너편에서 손을 흔들었다.`, crawl: '다 같이 엎드려 기었다. 얼음이 볼에 붙었다.', wait: '소리가 멎을 때까지 숨을 셌다.' }[choice], ...(out.length ? out : ['아무도 빠지지 않았다. "강은 생각보다 짧았다."'])], basis: mods.join(' · '), ok: !out.length });
    cs.step = 3; return cs;
  }
  if (cs.step === 3) {
    const party = ms(run, cs);
    const cold = month(run).cold || ['slush', 'cold', 'floe'].includes(month(run).ice);
    for (const m of party) { chg(run, 'hp', -(cold ? 1 : 0) - (cs.wet.includes(m.id) ? 1 : 0), m); m.loc = 'far'; cs.crossed.push(m.id); }
    if (party.length && run.cb.money && !run.cb.money.payText) {
      const at_ = run.flags.moneyAt;
      if (at_ === 'pack' && cs.wet.length) { line(run, { text: '짐 속 지폐가 강물에 젖어 몇 장은 찢어졌다.', d: [chg(run, 'money', -Math.min(2, run.money))], why: '돈을 짐 속에 넣었다' }); payoff(run, 'money', '강을 건너며 짐 속 지폐가 젖어 찢어졌다'); }
      else payoff(run, 'money', at_ === 'seam' ? '건너편 둑에서 솔기를 더듬었다 — 지폐는 그대로였다' : at_ === 'shoe' ? '건너편에서 밑창을 뜯었다 — 젖었지만 그대로였다' : '건너편에서 짐을 풀었다 — 지폐는 그대로였다');
    }
    beat(cs, { id: 'far', art: 'beat_far', title: '건너편', text: party.length ? [`${party.map(m => m.name).join(', ')}. 둑 위로 기어 올라갔다.`, '뒤돌아보았다. 건너온 강이 안개 속에서 보이지 않았다.'] : ['아무도 건너편에 닿지 못했다.'], basis: cold ? '젖은 옷과 추위 — 기력 −1 (빠진 사람 −1 더)' : '', ok: party.length > 0 });
    if (party.length) line(run, { text: `${party.map(m => m.name).join(', ')} — 강을 건넜다.`, d: [], why: `${nightLabel(run.turn, night)} · ${post.place} · ${METHODS[plan.method].name}`, tag: 'cross' });
    finish(run, cs); return cs;
  }
  return cs;
}

function josaList(names) { return josaOf(names[names.length - 1]); }
function josaOf(w) { const c = w.charCodeAt(w.length - 1); return (c - 0xac00) % 28 ? '은' : '는'; }

function finishAbort(run, cs, why, watch) {
  cs.back.push(...cs.party); cs.party = [];
  beat(cs, { id: 'back', art: cs.beats.length > 1 ? 'beat_bank' : 'village', title: '물러섬', text: [`${why}.`, '모두 물안으로 돌아왔다. 강은 다음 달에도 그 자리에 있다.'], basis: `감시의 눈(물안) +${watch}`, ok: false });
  line(run, { text: `건너기를 접었다: ${why}.`, d: [chg(run, 'watch.river', watch)], why: '강가에서 사람들이 움직였다', tag: 'cross' });
  finish(run, cs);
}
function finish(run, cs) {
  cs.done = true;
  cs.pending = null;
  if (cs.svc && !cs.ambush && run.cb.tip && !run.cb.tip.payText) payoff(run, 'tip', `${PEOPLE[cs.svc].name}에게 한 말은 새지 않았다 — 그 밤 둑은 조용했다`);
  for (const id of cs.back) { const m = memberById(run, id); if (m && m.status === 'ok') m.loc = 'river'; }
  if (cs.crossed.length && run.crossedTurn == null) run.crossedTurn = run.turn;
  run.crossings.push({ turn: run.turn, plan: cs.plan, night: cs.night, crossed: [...cs.crossed], back: [...cs.back], lost: [...cs.lost], ambush: cs.ambush, beats: cs.beats.map(b => ({ id: b.id, title: b.title, basis: b.basis, ok: b.ok })) });
  for (const m of alive(run)) if (m.cmd === 'cross') { m.cmd = null; }
}

// 정답 공개
export function reveal(run) {
  const rt = ruleText(run.rules);
  const h = run.hyp;
  const rules = [
    { kind: 'gap', truth: rt.gap, mine: h.gap.f != null && h.gap.p != null ? `${FEATURES[h.gap.f].name}에는 ${POSTS[h.gap.p].name}가 빈다` : null, right: h.gap.f === run.rules.gap.f && h.gap.p === run.rules.gap.p },
    { kind: 'cairn', truth: rt.cairn, mine: h.cairn.p != null ? `${POSTS[h.cairn.p].name}의 경비는 사람이 아니다` : null, right: h.cairn.p === run.rules.cairn.p },
    { kind: 'surge', truth: rt.surge, mine: h.surge.f != null && h.surge.p != null ? `${FEATURES[h.surge.f].name}에는 ${POSTS[h.surge.p].name} 경비가 둘` : null, right: h.surge.f === run.rules.surge.f && h.surge.p === run.rules.surge.p },
  ];
  const people = Object.values(run.people).filter(p => p.id !== 'chief').map(p => {
    const hard = p.clues.filter(c => c.kind === 'hard');
    return { id: p.id, name: PEOPLE[p.id].name, informant: p.informant, mark: p.mark, met: p.met, told: p.told, key: p.informant ? (hard[0]?.text || ((p.queue.find(c => c.kind === 'hard')?.text || '') + ' (만나지 않아 듣지 못한 단서)')) : (p.clues.find(c => c.kind === 'explain')?.text || ''), plight: p.informant ? PEOPLE[p.id].plight : '', right: p.mark === 'unknown' ? null : (p.mark === 'doubt') === p.informant };
  });
  const wrongRecs = run.records.filter(r => r.wrong != null).map(r => ({ id: r.id, by: r.byName, post: POSTS[r.wrong].name }));
  const falseRumors = run.rumors.filter(r => r.kind === 'hint' && r.true === false);
  return { rules, people, wrongRecs, falseRumors };
}
