// 콜백 쌍: 심은 선택(setup) → 돌아오는 곳(payoff). 돌아보기에서 선으로 잇는다.
export const CALLBACKS = {
  letter: { name: '문틈의 편지' },
  egg: { name: '옥이의 달걀' },
  tip: { name: '흘린 말' },
  hens: { name: '대복 아저씨의 닭' },
  money: { name: '숨긴 돈' },
  bread: { name: '역 앞 아이의 빵' },
  bribe: { name: '경비병의 등' },
  gear_coat: { name: '솜옷' },
  gear_cloth: { name: '흰 천' },
  gear_pole: { name: '장대' },
  gear_rope: { name: '밧줄' },
  first: { name: '먼저 가라' },
  song: { name: '옛 노래' },
  chief: { name: '반장의 장부' },
};

export function setup(run, id, text) {
  if (!run.cb[id]) run.cb[id] = { id, setupTurn: run.turn, setupText: text, payTurn: null, payText: null };
  else if (!run.cb[id].payText) { run.cb[id].setupText = text; run.cb[id].setupTurn = run.turn; }
}
export function payoff(run, id, text) {
  const c = run.cb[id];
  if (!c) return false;
  c.payTurn = run.turn; c.payText = text;
  return true;
}
export function cbList(run) {
  return Object.values(run.cb).map(c => ({ ...c, name: CALLBACKS[c.id]?.name || c.id }));
}
