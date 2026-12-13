// 기억 벽 저장소. 브라우저는 localStorage, node(sim)는 메모리.
const KEY = 'gyeonggye.memory.v1';
let mem = null;
const hasLS = (() => { try { return typeof localStorage !== 'undefined' && localStorage !== null; } catch { return false; } })();

export function loadMemory() {
  if (hasLS) { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }
  return mem ? [...mem] : [];
}
export function saveMemory(list) {
  const trimmed = list.slice(-40);
  if (hasLS) { try { localStorage.setItem(KEY, JSON.stringify(trimmed)); } catch { /* 저장 불가 */ } }
  else mem = [...trimmed];
}
export function clearMemory() { if (hasLS) localStorage.removeItem(KEY); mem = []; }
