// 그림 고르기: 상황 태그(하늘·강·인원·결과·계절)로 그림을 고르고, 그림마다 무엇이 그려져 있는지 적어 둔다.
// tools/consistency.mjs가 이 표로 '글·상태와 그림이 어긋나는지'를 검사한다.
// moon: 하늘에 달이 보이는가 / lit: 탐조등·불 켜진 초소 / river: 그림 속 강(ice·thaw·water·flood·none·any)
// people: 그림 속 사람 수(0 = 없음, 'vague' = 수를 셀 수 없음, 숫자 = 정확히 그만큼) / snow: 땅에 눈 / lantern: 등불 든 사람
import { MONTHS, RIVER_KIND, SNOW_GROUND } from './data.js';
import { skyOf } from './rules.js';

export const ART = {
  cx_depart_dark: { moon: false, lit: false, river: 'none', people: 0, snow: true, fall: 'snow' },
  cx_depart_still: { moon: false, lit: false, river: 'none', people: 0, snow: true },
  cx_depart_moon: { moon: true, lit: false, river: 'none', people: 0, snow: true },
  cx_depart_thaw: { moon: false, lit: false, river: 'none', people: 0, snow: false },
  cx_bank_dark: { moon: false, lit: false, river: 'ice', people: 'many', snow: true },
  cx_bank_moon: { moon: true, lit: false, river: 'ice', people: 'many', snow: true },
  cx_bank_water: { moon: false, lit: false, river: 'water', people: 'many', snow: false },
  cx_bank_empty_dark: { moon: false, lit: false, river: 'ice', people: 0, snow: true },
  cx_bank_empty_moon: { moon: true, lit: false, river: 'ice', people: 0, snow: true },
  cx_bank_empty_water: { moon: false, lit: false, river: 'water', people: 0, snow: false },
  cx_bank_light: { moon: false, lit: true, river: 'any', people: 0, snow: 'any' },
  cx_ice_hands: { moon: false, lit: false, river: 'ice', people: 'vague', snow: true, fall: 'snow' },
  cx_ice_moon: { moon: true, lit: false, river: 'ice', people: 0, snow: true },
  cx_ice_dark: { moon: false, lit: false, river: 'ice', people: 0, snow: true, fall: 'snow' },
  cx_ice_dawn: { moon: false, lit: false, river: 'ice', people: 0, snow: true },
  cx_water_shallow: { moon: false, lit: false, river: 'thaw', people: 2, snow: false },
  cx_water_thaw: { moon: false, lit: false, river: 'thaw', people: 0, snow: false },
  cx_water_summer: { moon: false, lit: false, river: 'water', people: 0, snow: false },
  cx_water_summer_rain: { moon: false, lit: false, river: 'water', people: 0, snow: false, fall: 'rain' },
  cx_water_flood: { moon: false, lit: false, river: 'flood', people: 'vague', snow: false, fall: 'rain', rope: true },
  cx_flood_rain: { moon: false, lit: false, river: 'flood', people: 'vague', snow: false, fall: 'rain' },
  cx_flood_dry: { moon: false, lit: false, river: 'flood', people: 'vague', snow: false },
  cx_safe_room: { moon: false, lit: false, river: 'none', people: 0, snow: 'any' },
  cx_far_winter: { moon: false, lit: false, river: 'ice', people: 0, snow: true },
  cx_far_spring: { moon: false, lit: false, river: 'water', people: 0, snow: false },
  cx_retreat: { moon: false, lit: false, river: 'any', people: 0, snow: 'any' },
  cx_caught_hand: { moon: false, lit: true, river: 'water', people: 'vague', snow: false },
  cx_caught_ice: { moon: false, lit: true, river: 'ice', people: 'vague', snow: true },
  cx_empty_place: { moon: false, lit: false, river: 'none', people: 0, snow: 'any' },
  cx_search: { moon: false, lit: true, river: 'none', people: 'vague', snow: 'any' },
  cx_room_door: { moon: false, lit: false, river: 'none', people: 0, snow: 'any' },
  cx_bus_road: { moon: false, lit: false, river: 'none', people: 0, snow: 'any' },
  bus_checkpoint: { moon: false, lit: true, river: 'none', people: 'vague', snow: 'any' },
  stranger_door: { moon: false, lit: false, river: 'none', people: 2, snow: 'any' },
  village: { moon: true, lit: false, river: 'none', people: 'vague', snow: true },
  river_night: { moon: false, lit: true, river: 'ice', people: 1, snow: true },
  city_edge: { moon: false, lit: false, river: 'water', people: 1, snow: false },
  end_jeongsun: { moon: false, lit: false, river: 'none', people: 4, snow: false },
  end_gicheol: { moon: false, lit: false, river: 'none', people: 3, snow: false },
  end_seokgu: { moon: false, lit: false, river: 'none', people: 4, snow: false },
  cornfield: { moon: true, lit: false, river: 'none', people: 1, snow: false },
  memorial: { moon: false, lit: false, river: 'none', people: 0, snow: true },
  boy_scene1: { moon: false, lit: true, river: 'ice', people: 1, snow: true },
  boy_scene2: { moon: false, lit: false, river: 'none', people: 'vague', snow: false },
  crutch_scene1: { moon: false, lit: false, river: 'water', people: 2, snow: false },
  crutch_scene2: { moon: false, lit: false, river: 'water', people: 2, snow: false },
  elder_scene1: { moon: false, lit: false, river: 'none', people: 1, snow: true },
  elder_scene2: { moon: false, lit: false, river: 'none', people: 2, snow: 'any' },
  mother_scene1: { moon: false, lit: false, river: 'ice', people: 2, snow: true },
  mother_scene2: { moon: false, lit: false, river: 'none', people: 2, snow: 'any' },
  char_mother: { moon: false, lit: false, river: 'none', people: 'vague', snow: 'any' },
  char_boy: { moon: false, lit: false, river: 'none', people: 'vague', snow: 'any' },
  char_crutch: { moon: false, lit: false, river: 'none', people: 'vague', snow: 'any' },
  char_elder: { moon: false, lit: false, river: 'none', people: 'vague', snow: 'any' },
  ev_lamp_money: { moon: false, lit: false, river: 'none', people: 1, snow: 'any' },
  ev_chief_ledger: { moon: false, lit: false, river: 'none', people: 'vague', snow: true },
  ev_egg_market: { moon: false, lit: false, river: 'any', people: 'vague', snow: 'any' },
  ev_market_boy: { moon: false, lit: false, river: 'any', people: 'vague', snow: 'any' },
  ev_grandma_bills: { moon: false, lit: false, river: 'none', people: 'vague', snow: 'any' },
  ev_stay_behind: { moon: false, lit: false, river: 'none', people: 1, snow: 'any' },
  cx_shed_dark: { moon: false, lit: false, river: 'none', people: 'vague', snow: 'any' },
  cx_door_woman: { moon: false, lit: false, river: 'none', people: 'vague', snow: true },
  ev_washing_winter: { moon: false, lit: false, river: 'ice', people: 2, snow: true },
  ev_washing_spring: { moon: false, lit: false, river: 'water', people: 2, snow: false },
  desert_fence: { moon: false, lit: false, river: 'none', people: 3, snow: false },
};

// 강 상태(그림·문장 공통). 3월 유빙은 '녹는 강', 10월 찬물·5~6월 여울물은 '물', 4월은 '불어난 물'.
export const riverKind = turn => RIVER_KIND[MONTHS[turn].ice];
export const icy = turn => riverKind(turn) === 'ice';

// 계절에 맞는 사건 그림(눈 그림을 봄·가을에 쓰지 않는다)
const SEASON_SWAP = { ev_washing_winter: 'ev_washing_spring', cx_bank_empty_dark: 'cx_bank_empty_water', ev_chief_ledger: 'cx_depart_thaw', village: 'cx_depart_thaw', river_night: 'cx_bank_water', memorial: 'cx_retreat', boy_scene1: 'boy_scene2', elder_scene1: 'elder_scene2', mother_scene1: 'mother_scene2' };
// 본 화면 배경: 11~2월 눈 덮인 지도 · 10월·3월 늦가을/이른 봄(잔설) · 4~6월 눈 없는 초여름 — 계절과 그림 일치
export const MAP_ART = { map_region: { snow: true }, map_region_spring: { snow: 'any' }, map_region_summer: { snow: false } };
export const mapArt = t => (t >= 1 && t <= 4 ? 'map_region' : t >= 6 ? 'map_region_summer' : 'map_region_spring');
const WINTER_SWAP = { ev_washing_spring: 'ev_washing_winter', cx_bank_empty_water: 'cx_bank_empty_dark', crutch_scene1: 'cx_bank_dark', boy_scene2: 'cx_depart_dark', cx_bank_water: 'cx_bank_dark', cx_depart_thaw: 'cx_depart_dark', city_edge: 'cx_far_winter' };
export function seasonArt(name, turn) {
  const a = ART[name];
  if (a && a.snow === true && !SNOW_GROUND(turn) && SEASON_SWAP[name]) return SEASON_SWAP[name];
  if (a && a.snow === false && SNOW_GROUND(turn) && WINTER_SWAP[name]) return WINTER_SWAP[name];
  return name;
}

// 건너기 비트 그림. ctx = { turn, night, beat, outcome, n, rope }
export function crossArt(ctx) {
  const { turn, night, beat, outcome, n, rope } = ctx;
  const sky = skyOf(night);
  const rk = riverKind(turn);
  const snow = SNOW_GROUND(turn);
  if (beat === 'depart') return !snow ? 'cx_depart_thaw' : sky === 'moon' ? 'cx_depart_moon' : sky === 'cloud' ? 'cx_depart_dark' : 'cx_depart_still';
  if (beat === 'bank') {
    if (outcome === 'lit') return 'cx_bank_light';
    const e = n != null && n < 3 ? '_empty' : ''; // 둘 이하면 사람 없는 갈대 구도(그림 속 인원 3~4)
    if (rk !== 'ice') return `cx_bank${e}_water`;
    return sky === 'moon' ? `cx_bank${e}_moon` : `cx_bank${e}_dark`;
  }
  if (beat === 'ice') {
    if (rk === 'flood') return sky === 'cloud' ? (rope ? 'cx_water_flood' : 'cx_flood_rain') : 'cx_flood_dry';
    if (rk === 'thaw') return n === 2 ? 'cx_water_shallow' : 'cx_water_thaw';
    if (rk === 'water') return sky === 'cloud' ? 'cx_water_summer_rain' : 'cx_water_summer';
    if (sky === 'moon') return 'cx_ice_moon';
    if (sky === 'cloud') return outcome === 'crawl' ? 'cx_ice_hands' : 'cx_ice_dark';
    return 'cx_ice_dawn';
  }
  if (beat === 'far') return snow ? 'cx_far_winter' : 'cx_far_spring';
  if (beat === 'caught') return rk === 'ice' ? 'cx_caught_ice' : 'cx_caught_hand';
  return 'cx_retreat';
}

// 검사용: 이 그림이 이 상황에 맞는가 → 어긋난 점 목록
export function artProblems(name, ctx) {
  const a = ART[name];
  if (!a) return [`그림 태그 없음: ${name}`];
  const out = [];
  const sky = ctx.night ? skyOf(ctx.night) : null;
  if (a.moon && sky && sky !== 'moon') out.push(`${name}: 달이 그려져 있는데 하늘은 ${sky}`);
  if (a.lantern) out.push(`${name}: 몰래 건너는 장면에 등불`);
  if (a.fall && ctx.night && !ctx.night.f.includes('snow')) out.push(`${name}: ${a.fall === 'snow' ? '눈' : '비'}이 내리는 그림인데 맑은 밤`);
  if (a.fall && ctx.turn != null && ctx.night && (a.fall === 'snow') !== SNOW_GROUND(ctx.turn)) out.push(`${name}: ${a.fall} 그림인데 ${MONTHS[ctx.turn].num}월`);
  if (a.rope && ctx.rope === false) out.push(`${name}: 밧줄 그림인데 밧줄이 없다`);
  if (ctx.turn != null) {
    const rk = riverKind(ctx.turn);
    if (a.river !== 'any' && a.river !== 'none' && ctx.needRiver) {
      const wet = x => ['water', 'thaw', 'flood'].includes(x);
      const ok = a.river === rk || (!ctx.strictRiver && wet(a.river) && wet(rk)) || (a.river === 'water' && rk === 'thaw') || (a.river === 'thaw' && rk === 'water');
      if (!ok) out.push(`${name}: 그림 강 ${a.river} / 실제 ${rk}`);
    }
    if (a.snow === true && !SNOW_GROUND(ctx.turn)) out.push(`${name}: 눈 그림인데 ${MONTHS[ctx.turn].num}월`);
    if (a.snow === false && SNOW_GROUND(ctx.turn)) out.push(`${name}: 눈 없는 그림인데 ${MONTHS[ctx.turn].num}월`);
  }
  if (typeof a.people === 'number' && a.people > 0 && ctx.n != null && a.people !== ctx.n) out.push(`${name}: 그림 ${a.people}명 / 실제 ${ctx.n}명`);
  if (a.people === 'many' && ctx.n != null && ctx.n < 3) out.push(`${name}: 그림 3명 이상 / 실제 ${ctx.n}명`);
  if (ctx.dark && a.lit) out.push(`${name}: 글은 '불 꺼짐'인데 그림은 불이 켜져 있다`);
  return out;
}

// 엔딩 그림: 그림 속 사람 수가 닿은 사람 수와 같을 때만 사람이 그려진 그림 — 아니면 사람 없는 버스 길(정순네 셋이 닿았는데 혼자 선 남자가 나오던 문제)
export function endArt(run, arrived) {
  const n = arrived.length;
  if (n >= 2 && !run.members.some(m => m.status === 'lost' || m.status === 'stayed')) return `end_${run.preset}`;
  if (n === 1) return 'city_edge';
  return 'cx_bus_road';
}
