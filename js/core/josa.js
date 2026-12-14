// 받침에 따라 조사 고르기: josa('정순', '와', '과') → '과'
export function josa(word, noBatchim, batchim) {
  const w = String(word), c = w.charCodeAt(w.length - 1);
  // 숫자로 끝나면 읽는 소리로: 0영 1일 3삼 6육 7칠 8팔 → 받침 있음 · 2이 4사 5오 9구 → 없음 ('4라', '3이라')
  if (/[0-9]$/.test(w)) return '013678'.includes(w[w.length - 1]) ? batchim : noBatchim; // 10·100·1000(십·백·천)도 받침
  if (c < 0xac00 || c > 0xd7a3) return noBatchim;
  return (c - 0xac00) % 28 ? batchim : noBatchim;
}
