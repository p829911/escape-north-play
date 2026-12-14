// 경비 패턴: 숨은 규칙 생성, 달마다 밤 4개, 관찰 기록, 가설 일관성. DOM 없음.
import { FEATURE_IDS, FEATURES, POSTS, MONTHS, shuffle, pick, clamp } from './data.js';

export const STATE_WORD = {
  empty: '불 꺼짐 · 사람 없음',
  one: '경비 하나',
  two: '경비 둘',
  still: '경비 하나 — 밤새 움직이지 않음',
  patrol: '순찰 하나 — 둑을 걸어 지나감',
  dog: '경비 하나 + 개 — 개가 짖음',
};
export const KIND_NAME = { gap: '빈틈', cairn: '돌탑', surge: '증원', dog: '개' };
export const ALL_KINDS = ['gap', 'cairn', 'surge', 'dog'];

// 규칙 셋: 판마다 네 종류(빈틈·돌탑·증원·개) 중 셋을 뽑는다. 초소·조건은 모두 따로 무작위(tools/dist.mjs로 분포 검사).
//  빈틈(gap): 조건 밤엔 그 초소가 빈다 / 돌탑(cairn): 그 초소 경비는 돌탑, 조건 밤엔 진짜 순찰
//  증원(surge): 조건 밤엔 그 초소 경비가 둘 / 개(dog): 그 초소엔 개가 있다, 조건 밤엔 개를 들여놓는다
// recent: 직전 판 배치 { kinds, posts:{kind:p} } — 같은 규칙 조합·같은 초소 배치가 연달아 나오면 한 번 더 굴린다(가중치 낮춤)
export function makeRulesAvoid(rng, recent) {
  let R = makeRules(rng);
  if (!recent) return R;
  for (let k = 0; k < 2; k++) {
    const sameKinds = recent.kinds && recent.kinds.join() === R.kinds.join();
    const samePost = recent.posts && R.kinds.filter(x => recent.posts[x] === R[x].p).length >= 2;
    if ((sameKinds && rng() < 0.6) || (samePost && rng() < 0.6)) R = makeRules(rng); else break;
  }
  return R;
}
export function makeRules(rng) {
  const kinds = shuffle(rng, ALL_KINDS).slice(0, 3);
  const posts = shuffle(rng, [0, 1, 2]);
  const noCold = FEATURE_IDS.filter(f => f !== 'cold');
  const R = { kinds: ALL_KINDS.filter(k => kinds.includes(k)) };
  const used = [];
  for (const [i, k] of kinds.entries()) {
    let f;
    if (k === 'gap') f = pick(rng, noCold); // 빈틈은 여름에도 오는 조건만(혹한 빈틈이면 5~6월에 고를 게 없었다)
    else f = pick(rng, noCold.filter(x => !used.includes(x))); // 규칙끼리 조건은 겹치지 않는다(수첩에 적힌 규칙)
    used.push(f);
    R[k] = { f, p: posts[i] };
  }
  // 빈틈·증원·개의 조건이 겹치면 다시(한 조건이 두 규칙을 동시에 움직이면 가려낼 수 없다)
  const fs = ['gap', 'cairn', 'surge', 'dog'].filter(k => R[k]).map(k => R[k].f);
  if (new Set(fs).size < fs.length) return makeRules(rng);
  // 여울(1초소)은 여름에 걸어서 건너는 곳 — 증원 초소는 여울에 두지 않는다(5~6월에도 규칙을 푼 사람에게 길이 하나는 있게)
  if (R.surge && R.surge.p === 0) return makeRules(rng);
  R.guardPost = pick(rng, [0, 1, 2]); // 젊은 경비병이 서는 초소
  return R;
}

export function ruleText(rules) {
  const P = k => `${POSTS[rules[k].p].name}(${POSTS[rules[k].p].place})`;
  const out = {};
  if (rules.gap) out.gap = `${FEATURES[rules.gap.f].name}에는 ${P('gap')}가 빈다.`;
  if (rules.cairn) out.cairn = `${P('cairn')}의 경비는 사람이 아니다 — 돌탑이다. 단 ${FEATURES[rules.cairn.f].name}엔 교대 순찰이 그 초소까지 돈다.`;
  if (rules.surge) out.surge = `${FEATURES[rules.surge.f].name}에는 ${P('surge')} 경비가 둘로 는다.`;
  if (rules.dog) out.dog = `${P('dog')}엔 개가 있다 — 단 ${FEATURES[rules.dog.f].name}에는 개를 들여놓는다.`;
  return out;
}

// 그 밤 그 초소의 실제 상태
export function trueState(rules, night, p) {
  if (rules.cairn && p === rules.cairn.p) return night.f.includes(rules.cairn.f) ? 'patrol' : 'cairn';
  if (rules.gap && p === rules.gap.p && night.f.includes(rules.gap.f)) return 'empty';
  if (rules.surge && p === rules.surge.p && night.f.includes(rules.surge.f)) return 'two';
  if (rules.dog && p === rules.dog.p) return night.f.includes(rules.dog.f) ? 'one' : 'dog';
  return 'one';
}
export const watched = s => s === 'one' || s === 'patrol' ? 1 : s === 'two' || s === 'dog' ? 2 : 0; // 실제로 강을 보는 사람 수

function availFeats(turn) {
  const m = MONTHS[turn];
  return FEATURE_IDS.filter(f => f !== 'cold' || m.cold || m.num === 11);
}

// ---------- 달 모양 ----------
// 음력 한 바퀴 29.5일. 턴 t의 d일 = 절대일 t*30+d. base는 판마다 다르다.
// 보름(full) ±1.6일, 그믐(new) 약 3일, 나머지는 반달(half). 보름과 그믐 사이는 늘 약 15일.
export const LUNAR = 29.53;
export function moonPhase(base, turn, day) { return ((turn * 30 + day + base) % LUNAR + LUNAR) % LUNAR; }
export function moonKind(phase) { return phase < 1.5 || phase >= 28 ? 'new' : Math.abs(phase - LUNAR / 2) <= 1.6 ? 'full' : 'half'; }
export const MOON_WORD = { new: '그믐', full: '보름', half: '반달' };
// 하늘(그림용): 눈·비 → 구름(달 없음), 보름 → 달, 그 밖 → 어둠
export const skyOf = night => night.f.includes('snow') ? 'cloud' : night.phase === 'full' ? 'moon' : 'dark';

// 한 달의 밤 4개. 그믐은 달 모양에서 나온다(규칙 조건 'dark'). 빈틈·증원 조건이 든 밤을 하나 이상, 둘 다 없는 밤을 하나 이상 보장한다.
export function makeNights(rng, turn, rules, base = 0) {
  const feats = availFeats(turn).filter(f => f !== 'dark');
  for (let tries = 0; tries < 400; tries++) {
    const days = shuffle(rng, Array.from({ length: 28 }, (_, i) => i + 1)).slice(0, 4).sort((a, b) => a - b);
    const nights = days.map(day => {
      const phase = moonPhase(base, turn, day);
      const kind = moonKind(phase);
      const r = rng();
      const n = r < 0.1 ? 0 : r < 0.55 ? 1 : 2;
      const f = shuffle(rng, feats).slice(0, n);
      if (MONTHS[turn].num === 6 && !f.includes('snow') && rng() < 0.6) f.push('snow'); // 장마: 비 오는 밤이 잦다
      if (kind === 'new') f.push('dark');
      f.sort();
      return { day, f, moon: kind === 'full', phase: kind, turn };
    });
    const cf = ['gap', 'surge', 'dog'].filter(k => rules[k]).map(k => rules[k].f);
    const hasNone = nights.some(n => cf.every(f => !n.f.includes(f)));
    const condOk = cf.every(f => !availFeats(turn).includes(f) || nights.some(n => n.f.includes(f)));
    const rainOk = MONTHS[turn].num !== 6 || nights.filter(n => n.f.includes('snow')).length >= 2;
    if (condOk && hasNone && rainOk) return nights;
  }
  // 조건 밤을 못 만들면(그믐이 달 밖으로 빠진 달) 조건만 보장하고 돌려준다
  return makeNightsLoose(rng, turn, rules, base);
}
function makeNightsLoose(rng, turn, rules, base) {
  const days = shuffle(rng, Array.from({ length: 28 }, (_, i) => i + 1)).slice(0, 4).sort((a, b) => a - b);
  return days.map(day => { const kind = moonKind(moonPhase(base, turn, day)); const f = kind === 'new' ? ['dark'] : []; return { day, f, moon: kind === 'full', phase: kind, turn }; });
}

export function nightLabel(turn, night) {
  const parts = night.f.map(f => FEATURES[f].short);
  if (night.moon) parts.push(night.f.includes('snow') ? '보름(구름에 가림)' : '보름');
  return `${MONTHS[turn].num}월 ${night.day}일` + (parts.length ? ` · ${parts.join(' · ')}` : ' · 평범한 밤');
}

// 신뢰도 ●●● = 틀리지 않는다, ●●○ = 가끔(약 8번에 1번) 틀린다, ●○○ = 자주(4번에 1번) 틀린다
export function errRate(m) { return [0, 0.25, 0.12, 0][reliability(m)]; }
export function reliability(m) { const e = m.stats.eye + (m.traits.includes('bright') ? 1 : 0); return e >= 4 ? 3 : e >= 3 ? 2 : 1; }
export function postsVisible(m) { return m.stats.eye + (m.traits.includes('bright') ? 1 : 0) >= 3 ? 3 : 2; }

// 관찰 한 건. 사람(m)이 그 달 그 밤을 지켜본다.
export function observe(rng, rules, turn, nightIdx, night, m, recId, pick2 = null) {
  // 눈썰미가 낮아 두 초소만 보는 사람: 볼 두 곳을 고를 수 있다(고르지 않으면 아무 데나)
  let vis = postsVisible(m) === 3 ? [0, 1, 2] : shuffle(rng, [0, 1, 2]).slice(0, 2).sort();
  if (vis.length === 2 && Array.isArray(pick2) && pick2.length === 2) vis = [...pick2].sort();
  const posts = {};
  const truth = {};
  for (const p of vis) {
    const t = trueState(rules, night, p);
    truth[p] = t;
    if (t === 'cairn') {
      const pStill = [0, 0.4, 0.75, 1][reliability(m)];
      posts[p] = rng() < pStill ? 'still' : 'one';
    } else posts[p] = t;
  }
  let wrong = null;
  if (rng() < errRate(m)) {
    const p = pick(rng, vis);
    const s = posts[p];
    posts[p] = s === 'empty' ? 'one' : s === 'two' ? 'one' : s === 'dog' ? 'one' : s === 'still' ? 'one' : s === 'patrol' ? 'still' : (rng() < 0.5 ? 'empty' : 'two');
    wrong = p;
  }
  return { id: recId, turn, nightIdx, day: night.day, f: [...night.f], moon: night.moon, posts, by: m.id, byName: m.name, rel: reliability(m), wrong, truth };
}

// ---------- 가설 ----------
// 기록 하나가 가설과 어긋나는가. kind: gap/surge/cairn
export function recordFits(rec, kind, h) {
  if (h.p == null || (kind !== 'cairn' && h.f == null)) return null;
  const s = rec.posts[h.p];
  if (s == null) return null; // 그 초소를 못 봤다
  if (kind === 'gap') return rec.f.includes(h.f) ? s === 'empty' : s !== 'empty';
  if (kind === 'surge') return rec.f.includes(h.f) ? s === 'two' : s !== 'two';
  if (kind === 'dog') return rec.f.includes(h.f) ? s !== 'dog' : s === 'dog';
  if (kind === 'cairn') {
    // 'one'은 판단 불가(못 알아봄). 조건까지 세운 가설이면 그 조건 밤엔 '순찰'이어야 맞다.
    if (h.f == null) return s === 'still' ? true : (s === 'one' || s === 'patrol') ? null : false;
    if (rec.f.includes(h.f)) return s === 'patrol' ? true : s === 'one' ? null : false;
    return s === 'still' ? true : s === 'one' ? null : false;
  }
  return null;
}

export function allHyps(kind) {
  if (kind === 'cairn') { const out = []; for (const f of FEATURE_IDS) for (const p of [0, 1, 2]) out.push({ f, p }); return out; }
  const out = [];
  for (const f of FEATURE_IDS) for (const p of [0, 1, 2]) out.push({ f, p });
  return out;
}

// 기록들과 가장 잘 맞는 가설(추리 봇·충분성 검사용). 신뢰도 가중 어긋남 최소 + 뒷받침 최대.
export function bestHyp(records, kind) {
  let best = null, ties = 0;
  for (const h of allHyps(kind)) {
    let miss = 0, sup = 0;
    for (const r of records) {
      const fit = recordFits(r, kind, h);
      if (fit === false) miss += r.rel;
      else if (fit === true && (kind === 'cairn' || kind === 'dog' ? true : r.f.includes(h.f))) sup += (kind === 'cairn' || kind === 'dog') && r.f.includes(h.f) ? 1.2 : 1;
    }
    const score = sup - miss * 1.6;
    if (!best || score > best.score) { best = { h, score, sup, miss }; ties = 0; } else if (score === best.score) ties++;
  }
  return { ...best, ties };
}

// 완벽한 기록이라면 남는 가설 수(충분성 검사)
export function consistentCount(records, kind) {
  return allHyps(kind).filter(h => records.every(r => recordFits(r, kind, h) !== false) && records.some(r => recordFits(r, kind, h) === true && r.f.includes(h.f)) && (kind !== 'cairn' && kind !== 'dog' || records.some(r => recordFits(r, kind, h) === true && !r.f.includes(h.f)))).length;
}

// 정보가 가장 많은 밤(봇·'맡긴다' 기본값): 아직 남은 빈틈·증원 가설을 가장 많이 가르는 밤
export function informativeNight(records, nights, kinds = ['gap', 'surge', 'dog']) {
  let best = 0, bestScore = -1;
  nights.forEach((n, i) => {
    let score = 0;
    for (const kind of kinds.filter(k => k !== 'cairn')) {
      const alive = allHyps(kind).filter(h => records.every(r => recordFits(r, kind, h) !== false));
      const yes = alive.filter(h => n.f.includes(h.f)).length;
      score += Math.min(yes, alive.length - yes) + (yes ? 0.5 : 0);
    }
    if (records.some(r => r.turn === n.turn && r.day === n.day)) score -= 5;
    if (score > bestScore) { bestScore = score; best = i; }
  });
  return best;
}

// 소문: 규칙의 절반짜리 실마리(참) 또는 헛소문
export function ruleHint(rng, rules, kind) {
  if (kind === 'gap') return `${FEATURES[rules.gap.f].name}엔 경비들이 초소 하나를 비운다더라. 어느 초소인지는 모른다.`;
  if (kind === 'cairn') return `${POSTS[rules.cairn.p].place} 쪽 경비가 장터에 내려오는 걸 본 사람이 없다더라. 그쪽은 물살이 세서 사람도 잘 안 건넌다고. 그래도 어떤 밤엔 그 둑에도 순찰이 돈다더라.`;
  if (kind === 'surge') return `${FEATURES[rules.surge.f].name}엔 어딘가 경비가 늘어난다더라.`;
  if (kind === 'dog') return `어느 초소엔 밤마다 개가 짖는다더라. 그런데 어떤 밤엔 조용하대.`;
  return '';
}
export function falseHint(rng, rules) {
  const fs = FEATURE_IDS.filter(f => f !== rules.gap?.f);
  const ps = [0, 1, 2].filter(p => p !== rules.gap?.p);
  return { f: pick(rng, fs), p: pick(rng, ps), text: null };
}
