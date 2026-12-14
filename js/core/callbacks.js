// 콜백 쌍: 심은 선택(setup) → 돌아오는 곳(payoff). 돌아보기에서 선으로 잇는다.
import { LAST_TURN } from './data.js';
export const CALLBACKS = {
  letter: { name: '문틈의 편지' },
  egg: { name: '옥이의 달걀' },
  tip: { name: '건너는 날을 말해 준 사람' },
  hens: { name: '대복 아저씨의 닭' },
  money: { name: '숨긴 돈' },
  bread: { name: '역 앞 아이의 빵' },
  bribe: { name: '경비병의 등' },
  gear_coat: { name: '솜옷' },
  gear_cloth: { name: '흰 천' },
  gear_pole: { name: '장대' },
  gear_rope: { name: '밧줄' },
  first: { name: '먼저 간 사람' },
  song: { name: '옛 노래' },
  chief: { name: '반장의 장부' },
  decoy: { name: '거짓 날짜' },
  wait: { name: '기다림' },
  gift_daebok: { name: '대복 아저씨의 감자' },
  gift_han: { name: '한 사장의 쪽지' },
  gift_sunduk: { name: '순덕 아주머니의 옷' },
  gift_ferry: { name: '어부의 물때' },
  gift_guard: { name: '경비병의 교대 시간' },
  gift_oki: { name: '옥이 언니의 주소' },
  light_first: { name: '먼저 보낸 아이' },
  empty_seat: { name: '비워 둔 자리' },
  kin: { name: '"물안 친척"' },
  bus_oki: { name: '첫차 시간' },
  promise: { name: '"꼭 데리러 오겠다"' },
  together: { name: '"같이 간다"' },
  wait_far: { name: '"건너편에서 기다리마"' },
  photo: { name: '안감 속 사진' },
  accent: { name: '건너편 말투' },
  clothes_buy: { name: '물안에서 산 건너편 옷' },
};

export function setup(run, id, text) {
  if (!run.cb[id]) run.cb[id] = { id, setupTurn: run.turn, setupText: text, payTurn: null, payText: null };
  else if (!run.cb[id].payText) { run.cb[id].setupText = text; run.cb[id].setupTurn = run.turn; }
}
// ok: 이 회수가 성공(true)·실패(false)·중립(null)인가. 이미 성공으로 돌아온 콜백을 나중의 실패가 덮지 않는다.
// 콜백 문장은 실제 결과(건넌 사람·돈의 출처·판정에 쓰인 요인)를 확인한 뒤에만 부른다 — consistency가 로그와 대조한다.
export function payoff(run, id, text, ok = null, turn = null) {
  const c = run.cb[id];
  if (!c) return false;
  if (c.payOk === true && ok === false) return false;
  // 건넌 뒤(버스·도착) 단계에서 돌아온 것은 달 대신 '건넌 뒤'로 적는다 — 끝난 판에 없는 달이 찍히지 않게
  const after = turn == null && (run.after || run.end);
  c.payAfter = !!after;
  c.payTurn = turn ?? (after ? Math.min(LAST_TURN, Math.max(0, run.turn - 1, ...run.crossings.map(x => x.turn))) : run.turn); c.payText = text; c.payOk = ok;
  return true;
}
export function cbList(run) {
  return Object.values(run.cb).map(c => ({ ...c, name: CALLBACKS[c.id]?.name || c.id }));
}
