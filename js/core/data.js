// 정적 데이터: 달력, 지역, 초소, 밤의 특징, 무리 프리셋, 접촉 인물, 물자. DOM 없음.

export function mulberry32(seed) {
  let a = seed >>> 0;
  const f = function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // 이어하기(저장): 난수 상태를 꺼내고 되돌린다
  f.getState = () => a; f.setState = v => { a = v >>> 0; };
  return f;
}
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
export function shuffle(rng, arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---------- 달력 (턴 0 = 10월) ----------
// ice: 강 상태 → 곳별 위험(얼음/물) 표 HAZARD
export const MONTHS = [
  { num: 10, season: '가을', ice: 'cold', cold: false, wage: 1, river: '얼음 없음 · 물이 차다', note: '수확철 — 일하면 임금 +1' },
  { num: 11, season: '첫추위', ice: 'slush', cold: false, wage: 0, river: '살얼음 · 가장 위험', note: '살얼음은 사람을 받치지 못한다' },
  { num: 12, season: '한겨울', ice: 'thick', cold: true, wage: -1, river: '얼음 단단함', note: '얼음은 좋고, 추위는 나쁘다' },
  { num: 1, season: '한겨울', ice: 'thick', cold: true, wage: -1, river: '얼음 단단함', note: '얼음은 좋고, 추위는 나쁘다' },
  { num: 2, season: '늦겨울', ice: 'soft', cold: true, wage: -1, river: '여울부터 얼음이 약해짐', note: '여울 쪽 얼음 밑에서 물소리가 난다' },
  { num: 3, season: '해빙기', ice: 'floe', cold: false, wage: 0, river: '유빙 · 얼음이 운다', note: '밤마다 얼음 깨지는 소리' },
  { num: 4, season: '봄', ice: 'flood', cold: false, wage: 0, river: '불어난 강', note: '눈 녹은 물로 강이 불었다' },
  { num: 5, season: '늦봄', ice: 'wade', cold: false, wage: 0, river: '여울은 걸어서 건널 만함', note: '물이 빠지기 시작했다' },
  { num: 6, season: '장마', ice: 'wade', cold: false, wage: 0, river: '비 오는 밤이 잦다', note: '장마가 시작됐다' },
];
export const LAST_TURN = MONTHS.length - 1; // 6월이 마지막 달
// 강 상태를 그림·문장에 쓰는 세 갈래: 얼음 위 / 녹는 강(유빙·여울물) / 불어난 물
export const RIVER_KIND = { cold: 'water', slush: 'ice', thick: 'ice', soft: 'ice', floe: 'thaw', flood: 'flood', wade: 'water' };
export const SNOW_GROUND = t => [1, 2, 3, 4].includes(t); // 11~2월은 땅에 눈
export const RIVER_GUIDE = '강은 12~1월에 가장 단단하다 · 2월엔 여울부터 약해지고 · 3월 해빙(유빙) · 4월부터 물이 불어난다 · 5~6월 여울은 걸어서 건널 만하다';
export const DEADLINE = '6월이 끝나면 여정도 끝난다';
export const monthsLeft = t => Math.max(0, LAST_TURN - t + 1); // 이번 달 포함
// 나이(역할 문자열의 숫자). 15살 이하는 '아이' 몫으로 센다(솜옷 순서·낯선 어른 수).
export const ageOf = m => +((/(\d+)/.exec(m.role || '') || [])[1] || 30);
export const isYoung = m => m.traits.includes('child') || ageOf(m) <= 15;
export const isElder = m => m.traits.includes('elder');

// 곳(초소)별 얼음/물 위험 [여울, 둔치, 넓은 강폭]
export const HAZARD = {
  cold: [0.22, 0.3, 0.42],
  slush: [0.48, 0.42, 0.36],
  thick: [0.1, 0.06, 0.04],
  soft: [0.36, 0.18, 0.1],
  floe: [0.45, 0.36, 0.3],
  flood: [0.5, 0.46, 0.6],
  wade: [0.08, 0.24, 0.5],
};
export const ICE_WORD = { cold: '찬물', slush: '살얼음', thick: '얼음', soft: '약한 얼음', floe: '유빙', flood: '불어난 물', wade: '여울물' };

// ---------- 지역 ----------
export const REGIONS = {
  home: { id: 'home', name: '솔골', sub: '고향 마을', watchBase: 1, wage: 2, pos: [19, 74], contacts: ['daebok', 'chief'], hide: '광 뒤', art: 'village' },
  river: { id: 'river', name: '물안', sub: '강가 마을', watchBase: 3, wage: 2, pos: [50, 38], contacts: ['han', 'sunduk', 'ferry', 'guard', 'oki'], hide: '갈대밭', art: 'river_night' },
  far: { id: 'far', name: '건너 변두리', sub: '국경 너머 도시 끝', watchBase: 2, wage: 3, pos: [79, 17], contacts: [], hide: '옥수수밭 창고', art: 'city_edge' },
};
export const NEXT_REGION = { home: 'river', river: null, far: null };

// ---------- 초소(곳) ----------
export const POSTS = [
  { id: 0, name: '1초소', place: '버드나무 여울', short: '여울', pos: [30, 21], desc: '강폭이 좁고 얕다. 얼음은 먼저 약해지고, 여름엔 걸어서 건넌다.' },
  { id: 1, name: '2초소', place: '모래 둔치', short: '둔치', pos: [44.5, 19], desc: '모래톱이 넓은 둔치. 강폭은 보통.' },
  { id: 2, name: '3초소', place: '넓은 강폭', short: '넓은 곳', pos: [84, 42], desc: '강폭이 넓다. 한겨울 얼음이 가장 두껍지만 오래 걸어야 하고, 녹으면 물이 깊다.' },
];

// ---------- 밤의 특징 ----------
export const FEATURES = {
  snow: { id: 'snow', name: '눈·비 오는 밤', short: '눈·비', icon: '❄' },
  dark: { id: 'dark', name: '그믐밤', short: '그믐', icon: '●' },
  market: { id: 'market', name: '장날 다음 밤', short: '장날 뒤', icon: '◆' },
  cold: { id: 'cold', name: '몹시 추운 밤', short: '혹한', icon: '▼' },
  bell: { id: 'bell', name: '종이 두 번 울린 밤', short: '종 두 번', icon: '♪' },
};
export const FEATURE_IDS = Object.keys(FEATURES);
// 보름(moon)은 규칙 조건이 아니다. 소문으로 알 수 있는 공개 위험: 순찰조가 둑을 걷는다.

// ---------- 능력치 ----------
export const STATS = [
  { id: 'str', name: '체력', hint: '추위를 버티고, 얼음·물을 건너는 힘' },
  { id: 'eye', name: '눈썰미', hint: '강가를 볼 때 얼마나 정확히, 많이 보는지' },
  { id: 'hand', name: '손재주', hint: '일해서 버는 돈, 물자를 싸게 마련' },
  { id: 'calm', name: '침착', hint: '검문·거짓말에서 들키지 않음, 건널 때 실수 적음' },
  { id: 'talk', name: '말주변', hint: '사람을 만나면 얻는 단서, 흥정' },
];
export const TRAITS = {
  light: { name: '가볍다', desc: '얇은 얼음에서 덜 빠진다. "가장 가벼운 사람 먼저"를 할 수 있다 — 대신 그 사람이 혼자 위험을 진다.' },
  crutch: { name: '목발', desc: '얼음·물에서 위험이 크다. 장대가 있으면 상쇄된다.' },
  elder: { name: '노인', desc: '한겨울 추위에 기력이 더 준다.' },
  child: { name: '아이', desc: '감시의 눈을 덜 끈다. 일은 못 한다.' },
  carried: { name: '업혀야 한다', desc: '건널 때 체력 4 이상인 사람이 함께여야 한다.' },
  strong: { name: '힘이 세다', desc: '물에 빠진 사람을 끌어낸다. 짐 일 임금 +1.' },
  bright: { name: '눈이 밝다', desc: '관찰이 더 정확하다.' },
  accent: { name: '방언이 안 나온다', desc: '접촉·소문 듣기에서 단서 하나 더.' },
  song: { name: '옛 노래', desc: '늙은 어부가 아는 노래를 부른다.' },
};

// ---------- 무리 프리셋 ----------
export const PRESETS = [
  {
    id: 'jeongsun', name: '정순네', line: '엄마와 두 딸, 할머니.', why: '배급이 끊긴 지 석 달. 큰딸이 학교에서 이름을 불렸다.',
    testimony: [3, 4, 17], money: 4, food: 9, diff: '보통', diffWhy: '눈 밝은 관찰자 둘 · 체력 1인 아이와 노인',
    members: [
      { id: 'js', name: '정순', role: '엄마 · 41', art: 'p_mother', stats: { str: 3, eye: 3, hand: 4, calm: 3, talk: 3 }, traits: [], leader: true },
      { id: 'eb', name: '은별', role: '큰딸 · 15', art: 'p_daughter_big', stats: { str: 3, eye: 4, hand: 2, calm: 2, talk: 2 }, traits: ['bright'] },
      { id: 'bm', name: '봄이', role: '작은딸 · 8', art: 'p_daughter_small', stats: { str: 1, eye: 2, hand: 1, calm: 2, talk: 1 }, traits: ['child', 'light'] },
      { id: 'hm', name: '할머니', role: '시어머니 · 72', art: 'p_grandma', stats: { str: 1, eye: 3, hand: 3, calm: 4, talk: 4 }, traits: ['elder', 'song'] },
    ],
  },
  {
    id: 'gicheol', name: '기철 형제', line: '형과 목발 짚은 동생, 역 앞 계단에서 자던 이웃 소년.', why: '"쓸모없는 놈"이라는 말을 들은 날, 형이 같이 가자고 했다. 부모 없이 역 앞에서 자던 동이도 따라나섰다.',
    testimony: [2, 8, 9], money: 3, food: 7, diff: '보통', diffWhy: '눈썰미 5인 동생 · 목발(장대가 필요) · 셋이라 가볍다',
    members: [
      { id: 'gc', name: '기철', role: '형 · 28', art: 'p_brother_big', stats: { str: 5, eye: 2, hand: 3, calm: 3, talk: 2 }, traits: ['strong'], leader: true },
      { id: 'ms', name: '명수', role: '동생 · 22', art: 'p_crutch', stats: { str: 2, eye: 5, hand: 4, calm: 3, talk: 2 }, traits: ['crutch'] },
      { id: 'dy', name: '동이', role: '이웃 소년 · 13', art: 'p_neighbor_boy', stats: { str: 3, eye: 3, hand: 2, calm: 1, talk: 4 }, traits: ['light', 'accent'] },
    ],
  },
  {
    id: 'seokgu', name: '석구네', line: '노모를 모신 아들 부부와 손자.', why: '노모를 혼자 두고 갈 수 없었다. 아이에게 겨울을 하나 더 넘기게 할 수도 없었다.',
    testimony: [2, 13, 14], money: 5, food: 9, diff: '어려움', diffWhy: '업어야 하는 노모 · 관찰은 눈썰미 2~3 · 어른 셋',
    members: [
      { id: 'sg', name: '석구', role: '아들 · 44', art: 'p_son', stats: { str: 4, eye: 2, hand: 4, calm: 3, talk: 2 }, traits: ['strong'], leader: true },
      { id: 'mo', name: '미옥', role: '며느리 · 38', art: 'p_daughter_in_law', stats: { str: 3, eye: 3, hand: 3, calm: 4, talk: 4 }, traits: [] },
      { id: 'nm', name: '노모', role: '어머니 · 79', art: 'p_old_mother', stats: { str: 1, eye: 2, hand: 2, calm: 5, talk: 3 }, traits: ['elder', 'carried', 'song'] },
      { id: 'hd', name: '해든', role: '손자 · 6', art: 'p_grandson', stats: { str: 1, eye: 1, hand: 1, calm: 1, talk: 1 }, traits: ['child', 'light'] },
    ],
  },
];

// ---------- 접촉 인물 ----------
// service: 부탁할 수 있는 일. informant 후보는 chief 제외.
export const PEOPLE = {
  daebok: { id: 'daebok', name: '대복 아저씨', role: '이웃', region: 'home', art: 'c_neighbor',
    profile: '담 하나 사이 옆집. 아이 셋, 늘 웃는 얼굴.', service: 'hens', serviceName: '닭과 집을 맡긴다', plight: '큰아들이 경비국에 불려 가 있었다. 그는 아들을 돌려받으려 이웃의 이름을 팔았다.' },
  chief: { id: 'chief', name: '정 반장', role: '반장', region: 'home', art: 'c_chief',
    profile: '장부를 늘 가슴에 끼고 다닌다. 말이 짧고 엄하다.', service: 'pass', serviceName: '통행증을 부탁한다', plight: '' },
  han: { id: 'han', name: '한 사장', role: '브로커', region: 'river', art: 'c_broker_man',
    profile: '털 깃 가죽점퍼. 담배 끝이 늘 빨갛다. "길은 내가 안다."', service: 'broker', serviceName: '건너는 길을 산다', price: 7, plight: '도박 빚이 군 사무소 사람에게 있었다. 빚 대신 사람을 넘겼다.' },
  sunduk: { id: 'sunduk', name: '순덕 아주머니', role: '장사꾼', region: 'river', art: 'c_broker_woman',
    profile: '장터 국수집. 강 건너와 물건을 주고받는다는 소문.', service: 'broker', serviceName: '건너는 길을 산다', price: 5, plight: '장사 허가가 걸려 있었다. 허가증 한 장이 그녀의 가게였다.' },
  ferry: { id: 'ferry', name: '늙은 어부', role: '어부', region: 'river', art: 'c_ferryman',
    profile: '사십 년 강에서 그물을 걷었다. 얼음이 우는 소리를 듣고 날씨를 맞힌다.', service: 'guide', serviceName: '얼음길 안내를 부탁한다', price: 2, plight: '배와 그물을 지키려면 한 달에 한 번 무언가를 보고해야 했다.' },
  guard: { id: 'guard', name: '젊은 경비병', role: '경비병', region: 'river', art: 'c_guard',
    profile: '스무 살 남짓. 장터에서 담배를 사며 눈을 피한다.', service: 'bribe', serviceName: '그 밤 등을 돌려 달라고 한다', price: 4, plight: '집에 보낼 쌀이 없었다. 상관이 공을 세우면 휴가를 준다고 했다.' },
  oki: { id: 'oki', name: '옥이', role: '달걀 파는 여자', region: 'river', art: 'c_egg_woman',
    profile: '장터 끝에서 삶은 달걀을 판다. 언니가 강 건너에 산다고 한다.', service: 'bus', serviceName: '건너편 버스 사정을 묻는다', price: 0, plight: '언니에게 보내는 편지가 매번 뜯겨 있었다. 편지를 계속 보내려면 대가가 필요했다.' },
};
export const SUSPECTS = ['daebok', 'han', 'sunduk', 'ferry', 'guard', 'oki'];

// ---------- 물자 ----------
export const ITEMS = {
  coat: { id: 'coat', name: '솜옷', cost: 2, desc: '한 사람의 한겨울 추위를 막는다', stack: true },
  cloth: { id: 'cloth', name: '흰 천', cost: 1, desc: '눈 오는 밤 강둑에서 덜 보인다' },
  pole: { id: 'pole', name: '장대', cost: 1, desc: '얼음·물에서 덜 위험하다, 목발의 불리함을 없앤다', handFree: 3 },
  rope: { id: 'rope', name: '밧줄', cost: 1, desc: '빠진 사람을 끌어낸다' },
  food: { id: 'food', name: '식량 3', cost: 2, desc: '무리 식량 +3 (한 달에 인원÷2 먹는다)' },
};
