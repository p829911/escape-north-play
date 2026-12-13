// 받침에 따라 조사 고르기: josa('정순', '와', '과') → '과'
export function josa(word, noBatchim, batchim) {
  const c = String(word).charCodeAt(String(word).length - 1);
  if (c < 0xac00 || c > 0xd7a3) return noBatchim;
  return (c - 0xac00) % 28 ? batchim : noBatchim;
}
